import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { validatePublicUrl } from '../utils/ssrf.js';
import { detectWebsiteTechnology } from '../services/techDetector.service.js';
import { runSeoAuditCrawl } from '../services/crawler.service.js';
import {
  buildPlatformGuide,
  generateDay1ActionPlan,
  generateLongTermRoadmap,
} from '../services/aiSpecialist.service.js';
import { logActivity } from '../utils/activity.js';

const router = Router();
router.use(requireAuth);

const createWebsiteSchema = z.object({
  name: z.string().min(2).max(160),
  url: z.string().min(4).max(500),
  businessName: z.string().min(2).max(180),
  businessCategory: z.string().min(2).max(140),
  targetCountry: z.string().min(2).max(100),
  targetCity: z.string().min(2).max(120),
  businessAddress: z.string().optional().default(''),
  primaryServices: z.string().optional().default(''),
  targetAudience: z.string().optional().default(''),
  contactInfo: z.string().optional().default(''),
  targetKeywords: z.string().optional().default(''),
});

router.get('/', async (_req, res) => {
  try {
    const [rows] = await pool.query<any[]>(`
      SELECT w.*,
        (SELECT t.detected_platform FROM website_technology t WHERE t.website_id = w.id ORDER BY t.detected_at DESC LIMIT 1) AS detected_platform,
        (SELECT t.platform_confidence FROM website_technology t WHERE t.website_id = w.id ORDER BY t.detected_at DESC LIMIT 1) AS platform_confidence,
        (SELECT t.frontend_tech FROM website_technology t WHERE t.website_id = w.id ORDER BY t.detected_at DESC LIMIT 1) AS frontend_tech,
        (SELECT COUNT(*) FROM seo_issues i WHERE i.website_id = w.id AND i.status != 'Completed') AS open_issues,
        (SELECT COUNT(*) FROM seo_tasks st WHERE st.website_id = w.id AND st.status != 'Completed') AS pending_tasks
      FROM websites w
      WHERE w.status != 'archived'
      ORDER BY w.created_at DESC
    `);
    res.json({ websites: rows });
  } catch (err) {
    console.error('[Websites] List error:', err);
    res.status(500).json({ error: 'Failed to load websites.' });
  }
});

router.post('/', async (req, res) => {
  try {
    const parsed = createWebsiteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid website details.', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    let validUrl: URL;
    try {
      validUrl = await validatePublicUrl(data.url);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }

    const [insertRes] = await pool.query<any>(
      `INSERT INTO websites
        (created_by, name, url, normalized_domain, business_name, business_category, target_country, target_city, business_address, primary_services, target_audience, contact_info, target_keywords, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'under_audit')`,
      [
        req.user!.id,
        data.name.trim(),
        validUrl.toString(),
        validUrl.hostname.toLowerCase(),
        data.businessName.trim(),
        data.businessCategory.trim(),
        data.targetCountry.trim(),
        data.targetCity.trim(),
        data.businessAddress,
        data.primaryServices,
        data.targetAudience,
        data.contactInfo,
        data.targetKeywords,
      ]
    );

    const websiteId = insertRes.insertId;

    // Seed target keywords if provided
    if (data.targetKeywords) {
      const kws = data.targetKeywords
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 30);
      for (const kw of kws) {
        await pool.query(
          `INSERT INTO keywords (website_id, keyword, keyword_type, data_source) VALUES (?, ?, 'primary', 'manual')`,
          [websiteId, kw]
        );
      }
    }

    // 1. Technology Detection
    let techRow: any = null;
    try {
      const tech = await detectWebsiteTechnology(validUrl);
      await pool.query(
        `INSERT INTO website_technology
          (website_id, detected_platform, platform_confidence, frontend_tech, frontend_status, backend_tech, backend_status, database_tech, database_status, server_info, detected_plugins, evidence_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          websiteId,
          tech.detectedPlatform,
          tech.platformConfidence,
          tech.frontendTech,
          tech.frontendStatus,
          tech.backendTech,
          tech.backendStatus,
          tech.databaseTech,
          tech.databaseStatus,
          tech.serverInfo,
          JSON.stringify(tech.detectedPlugins),
          JSON.stringify(tech.evidence),
        ]
      );
      techRow = {
        detected_platform: tech.detectedPlatform,
        frontend_tech: tech.frontendTech,
        detected_plugins: tech.detectedPlugins,
      };
    } catch (techErr) {
      console.error('[Websites] Tech detection warning:', (techErr as Error).message);
    }

    // 2. Initial SEO Audit Crawl (capped at 10 pages for fast onboarding; full re-audit supports up to 25)
    let auditIssues: any[] = [];
    let healthScore: number | null = null;
    try {
      const [auditInsert] = await pool.query<any>(
        `INSERT INTO seo_audits (website_id, triggered_by, status) VALUES (?, ?, 'running')`,
        [websiteId, req.user!.id]
      );
      const auditId = auditInsert.insertId;

      const crawl = await runSeoAuditCrawl(
        validUrl,
        techRow?.detected_platform || 'Custom-coded website',
        techRow?.frontend_tech || 'HTML/CSS/JavaScript',
        techRow?.detected_plugins || [],
        10
      );

      for (const p of crawl.pages) {
        await pool.query(
          `INSERT INTO website_pages
            (website_id, url, page_type, http_status, title, meta_description, h1_text, headings_json, word_count, images_total, images_missing_alt, internal_links_count, external_links_count, canonical_url, has_og_tags, has_schema, schema_types_json, load_time_ms, is_indexable, last_crawled_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          [
            websiteId,
            p.url,
            p.pageType,
            p.httpStatus,
            p.title,
            p.metaDescription,
            p.h1Text,
            JSON.stringify(p.headings),
            p.wordCount,
            p.imagesTotal,
            p.imagesMissingAlt,
            p.internalLinksCount,
            p.externalLinksCount,
            p.canonicalUrl,
            p.hasOgTags ? 1 : 0,
            p.hasSchema ? 1 : 0,
            JSON.stringify(p.schemaTypes),
            p.loadTimeMs,
            p.isIndexable ? 1 : 0,
          ]
        );
      }

      for (const issue of crawl.issues) {
        await pool.query(
          `INSERT INTO seo_issues
            (audit_id, website_id, page_url, category, issue_name, severity, why_it_matters, recommended_solution, implementation_instructions)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            auditId,
            websiteId,
            issue.pageUrl,
            issue.category,
            issue.issueName,
            issue.severity,
            issue.whyItMatters,
            issue.recommendedSolution,
            issue.implementationInstructions,
          ]
        );
      }

      healthScore = crawl.healthScore;
      auditIssues = crawl.issues.map((i) => ({
        severity: i.severity,
        issue_name: i.issueName,
        page_url: i.pageUrl,
        why_it_matters: i.whyItMatters,
        recommended_solution: i.recommendedSolution,
        implementation_instructions: i.implementationInstructions,
      }));

      await pool.query(
        `UPDATE seo_audits SET status = 'completed', pages_crawled = ?, health_score = ?, critical_count = ?, high_count = ?, medium_count = ?, low_count = ?, has_https = ?, has_robots_txt = ?, has_xml_sitemap = ?, summary_json = ?, completed_at = NOW()
         WHERE id = ?`,
        [
          crawl.summary.pagesCrawled,
          crawl.healthScore,
          crawl.summary.critical,
          crawl.summary.high,
          crawl.summary.medium,
          crawl.summary.low,
          crawl.hasHttps ? 1 : 0,
          crawl.hasRobotsTxt ? 1 : 0,
          crawl.hasXmlSitemap ? 1 : 0,
          JSON.stringify(crawl.summary),
          auditId,
        ]
      );

      await pool.query(
        `UPDATE websites SET status = 'active', health_score = ?, last_audited_at = NOW() WHERE id = ?`,
        [crawl.healthScore, websiteId]
      );
    } catch (crawlErr) {
      console.error('[Websites] Initial crawl error:', (crawlErr as Error).message);
    }

    // 3. Generate Day 1 Action Plan & 12-Month Roadmap
    const [[websiteRow]] = await pool.query<any[]>(`SELECT * FROM websites WHERE id = ?`, [websiteId]);
    const day1 = await generateDay1ActionPlan(websiteRow, techRow, auditIssues, req.user!.id);
    for (const t of day1.data.tasks || []) {
      await pool.query(
        `INSERT INTO seo_tasks (website_id, assigned_to, phase, title, description, priority, estimated_time, implementation_guide, platform_instructions, verification_method)
         VALUES (?, ?, 'day1', ?, ?, ?, ?, ?, ?, ?)`,
        [
          websiteId,
          req.user!.id,
          t.title,
          t.description,
          ['Critical', 'High', 'Medium', 'Low'].includes(t.priority) ? t.priority : 'High',
          t.estimated_time || '30 mins',
          t.implementation_guide || '',
          t.platform_instructions || '',
          t.verification_method || '',
        ]
      );
    }

    const roadmap = await generateLongTermRoadmap(websiteRow, techRow, healthScore, req.user!.id);
    await pool.query(
      `INSERT INTO seo_roadmaps (website_id, duration_months, roadmap_json, generated_by) VALUES (?, 12, ?, ?)`,
      [websiteId, JSON.stringify(roadmap.data), roadmap.modelUsed]
    );

    await logActivity({
      userId: req.user!.id,
      websiteId,
      action: 'website.created_and_audited',
      entityType: 'website',
      entityId: websiteId,
      details: { url: validUrl.toString(), healthScore },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: websiteId, website: websiteRow, healthScore });
  } catch (err) {
    console.error('[Websites] Create error:', err);
    res.status(500).json({ error: 'Failed to add and analyze website.' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [websites] = await pool.query<any[]>(`SELECT * FROM websites WHERE id = ? LIMIT 1`, [id]);
    if (!websites.length) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }
    const website = websites[0];

    const [techRows] = await pool.query<any[]>(
      `SELECT * FROM website_technology WHERE website_id = ? ORDER BY detected_at DESC LIMIT 1`,
      [id]
    );
    const [audits] = await pool.query<any[]>(
      `SELECT * FROM seo_audits WHERE website_id = ? ORDER BY started_at DESC LIMIT 5`,
      [id]
    );
    const [gscConn] = await pool.query<any[]>(
      `SELECT id, google_email, property_url, last_synced_at FROM search_console_connections WHERE website_id = ? LIMIT 1`,
      [id]
    );
    const [ga4Conn] = await pool.query<any[]>(
      `SELECT id, google_email, ga4_property_id, last_synced_at FROM analytics_connections WHERE website_id = ? LIMIT 1`,
      [id]
    );

    const technology = techRows[0] || null;
    const platformGuide = buildPlatformGuide(website, technology);

    res.json({
      website,
      technology,
      platformGuide,
      latestAudit: audits[0] || null,
      auditHistory: audits,
      integrations: {
        searchConsole: gscConn[0] || null,
        analytics4: ga4Conn[0] || null,
      },
    });
  } catch (err) {
    console.error('[Websites] Get error:', err);
    res.status(500).json({ error: 'Failed to load website details.' });
  }
});

router.post('/:id/audit', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [websites] = await pool.query<any[]>(`SELECT * FROM websites WHERE id = ? LIMIT 1`, [id]);
    if (!websites.length) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }
    const website = websites[0];
    const validUrl = await validatePublicUrl(website.url);

    const tech = await detectWebsiteTechnology(validUrl);
    await pool.query(
      `INSERT INTO website_technology
        (website_id, detected_platform, platform_confidence, frontend_tech, frontend_status, backend_tech, backend_status, database_tech, database_status, server_info, detected_plugins, evidence_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        tech.detectedPlatform,
        tech.platformConfidence,
        tech.frontendTech,
        tech.frontendStatus,
        tech.backendTech,
        tech.backendStatus,
        tech.databaseTech,
        tech.databaseStatus,
        tech.serverInfo,
        JSON.stringify(tech.detectedPlugins),
        JSON.stringify(tech.evidence),
      ]
    );

    const [auditInsert] = await pool.query<any>(
      `INSERT INTO seo_audits (website_id, triggered_by, status) VALUES (?, ?, 'running')`,
      [id, req.user!.id]
    );
    const auditId = auditInsert.insertId;

    const crawl = await runSeoAuditCrawl(
      validUrl,
      tech.detectedPlatform,
      tech.frontendTech,
      tech.detectedPlugins
    );

    await pool.query(`DELETE FROM website_pages WHERE website_id = ?`, [id]);
    for (const p of crawl.pages) {
      await pool.query(
        `INSERT INTO website_pages
          (website_id, url, page_type, http_status, title, meta_description, h1_text, headings_json, word_count, images_total, images_missing_alt, internal_links_count, external_links_count, canonical_url, has_og_tags, has_schema, schema_types_json, load_time_ms, is_indexable, last_crawled_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          id,
          p.url,
          p.pageType,
          p.httpStatus,
          p.title,
          p.metaDescription,
          p.h1Text,
          JSON.stringify(p.headings),
          p.wordCount,
          p.imagesTotal,
          p.imagesMissingAlt,
          p.internalLinksCount,
          p.externalLinksCount,
          p.canonicalUrl,
          p.hasOgTags ? 1 : 0,
          p.hasSchema ? 1 : 0,
          JSON.stringify(p.schemaTypes),
          p.loadTimeMs,
          p.isIndexable ? 1 : 0,
        ]
      );
    }

    for (const issue of crawl.issues) {
      await pool.query(
        `INSERT INTO seo_issues
          (audit_id, website_id, page_url, category, issue_name, severity, why_it_matters, recommended_solution, implementation_instructions)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          auditId,
          id,
          issue.pageUrl,
          issue.category,
          issue.issueName,
          issue.severity,
          issue.whyItMatters,
          issue.recommendedSolution,
          issue.implementationInstructions,
        ]
      );
    }

    await pool.query(
      `UPDATE seo_audits SET status = 'completed', pages_crawled = ?, health_score = ?, critical_count = ?, high_count = ?, medium_count = ?, low_count = ?, has_https = ?, has_robots_txt = ?, has_xml_sitemap = ?, summary_json = ?, completed_at = NOW()
       WHERE id = ?`,
      [
        crawl.summary.pagesCrawled,
        crawl.healthScore,
        crawl.summary.critical,
        crawl.summary.high,
        crawl.summary.medium,
        crawl.summary.low,
        crawl.hasHttps ? 1 : 0,
        crawl.hasRobotsTxt ? 1 : 0,
        crawl.hasXmlSitemap ? 1 : 0,
        JSON.stringify(crawl.summary),
        auditId,
      ]
    );

    await pool.query(
      `UPDATE websites SET status = 'active', health_score = ?, last_audited_at = NOW() WHERE id = ?`,
      [crawl.healthScore, id]
    );

    await logActivity({
      userId: req.user!.id,
      websiteId: id,
      action: 'website.audit_completed',
      entityType: 'seo_audit',
      entityId: auditId,
      details: crawl.summary,
      ipAddress: req.ip,
    });

    res.json({ auditId, healthScore: crawl.healthScore, summary: crawl.summary, technology: tech });
  } catch (err) {
    console.error('[Websites] Re-audit error:', err);
    res.status(500).json({ error: (err as Error).message || 'Failed to run SEO audit.' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    await pool.query(`DELETE FROM websites WHERE id = ?`, [id]);
    await logActivity({
      userId: req.user!.id,
      action: 'website.deleted',
      entityType: 'website',
      entityId: id,
      ipAddress: req.ip,
    });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete website.' });
  }
});

export default router;
