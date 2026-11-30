import { Router } from 'express';
import * as cheerio from 'cheerio';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { validatePublicUrl } from '../utils/ssrf.js';
import {
  askAiSeoSpecialist,
  generateLongTermRoadmap,
  generateOnPageSuggestion,
} from '../services/aiSpecialist.service.js';
import { logActivity } from '../utils/activity.js';

const router = Router();
router.use(requireAuth);

// --- AUDIT ISSUES ---
router.get('/:websiteId/issues', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [rows] = await pool.query<any[]>(
      `SELECT * FROM seo_issues WHERE website_id = ? ORDER BY FIELD(severity, 'Critical', 'High', 'Medium', 'Low'), created_at DESC`,
      [websiteId]
    );
    res.json({ issues: rows });
  } catch {
    res.status(500).json({ error: 'Failed to load SEO issues.' });
  }
});

router.patch('/issues/:issueId', async (req, res) => {
  try {
    const issueId = Number(req.params.issueId);
    const { status, verificationStatus } = req.body || {};
    const updates: string[] = [];
    const params: any[] = [];

    if (['Pending', 'In Progress', 'Completed'].includes(status)) {
      updates.push('status = ?');
      params.push(status);
    }
    if (['Unverified', 'Verified', 'Failed'].includes(verificationStatus)) {
      updates.push('verification_status = ?');
      params.push(verificationStatus);
      if (verificationStatus === 'Verified') {
        updates.push('verified_at = NOW()');
      }
    }
    if (!updates.length) {
      res.status(400).json({ error: 'No valid fields to update.' });
      return;
    }
    params.push(issueId);
    await pool.query(`UPDATE seo_issues SET ${updates.join(', ')} WHERE id = ?`, params);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to update issue.' });
  }
});

// --- ON-PAGE SEO ---
router.get('/:websiteId/pages', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [rows] = await pool.query<any[]>(
      `SELECT * FROM website_pages WHERE website_id = ? ORDER BY FIELD(page_type, 'homepage', 'service', 'about', 'contact', 'blog', 'other'), id ASC`,
      [websiteId]
    );
    res.json({ pages: rows });
  } catch {
    res.status(500).json({ error: 'Failed to load website pages.' });
  }
});

router.post('/:websiteId/pages/:pageId/optimize', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const pageId = Number(req.params.pageId);
    const [[website]] = await pool.query<any[]>(`SELECT * FROM websites WHERE id = ?`, [websiteId]);
    const [[page]] = await pool.query<any[]>(
      `SELECT * FROM website_pages WHERE id = ? AND website_id = ?`,
      [pageId, websiteId]
    );
    if (!website || !page) {
      res.status(404).json({ error: 'Website or page not found.' });
      return;
    }

    const result = await generateOnPageSuggestion(website, page, req.user!.id);
    const d = result.data;

    await pool.query(
      `UPDATE website_pages
       SET recommended_title = ?, recommended_meta_description = ?, primary_keyword = ?, secondary_keywords_json = ?, ai_onpage_json = ?
       WHERE id = ?`,
      [
        d.recommended_title,
        d.recommended_meta_description,
        d.primary_keyword,
        JSON.stringify(d.secondary_keywords || []),
        JSON.stringify(d),
        pageId,
      ]
    );

    res.json({ optimization: d, modelUsed: result.modelUsed });
  } catch (err) {
    console.error('[OnPage] Optimize error:', err);
    res.status(500).json({ error: 'Failed to generate on-page recommendations.' });
  }
});

// --- TASKS & DAY 1 PLAN ---
router.get('/:websiteId/tasks', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [rows] = await pool.query<any[]>(
      `SELECT * FROM seo_tasks WHERE website_id = ? ORDER BY FIELD(status, 'In Progress', 'Pending', 'Completed'), FIELD(priority, 'Critical', 'High', 'Medium', 'Low'), id ASC`,
      [websiteId]
    );
    res.json({ tasks: rows });
  } catch {
    res.status(500).json({ error: 'Failed to load tasks.' });
  }
});

router.post('/:websiteId/tasks', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const { title, description, priority, phase, estimatedTime, implementationGuide, platformInstructions, verificationMethod, dueDate } = req.body || {};
    if (!title) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    const [result] = await pool.query<any>(
      `INSERT INTO seo_tasks (website_id, assigned_to, phase, title, description, priority, estimated_time, implementation_guide, platform_instructions, verification_method, due_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        websiteId,
        req.user!.id,
        phase || 'custom',
        title,
        description || '',
        priority || 'Medium',
        estimatedTime || '30 mins',
        implementationGuide || '',
        platformInstructions || '',
        verificationMethod || '',
        dueDate || null,
      ]
    );
    res.status(201).json({ id: result.insertId });
  } catch {
    res.status(500).json({ error: 'Failed to create task.' });
  }
});

router.patch('/tasks/:taskId', async (req, res) => {
  try {
    const taskId = Number(req.params.taskId);
    const { status, verify } = req.body || {};
    const updates: string[] = [];
    const params: any[] = [];

    if (['Pending', 'In Progress', 'Completed'].includes(status)) {
      updates.push('status = ?');
      params.push(status);
      if (status === 'Completed') {
        updates.push('completed_at = NOW()');
      }
    }
    if (verify === true) {
      updates.push('verified_at = NOW()');
    }
    if (!updates.length) {
      res.status(400).json({ error: 'No valid update fields.' });
      return;
    }
    params.push(taskId);
    await pool.query(`UPDATE seo_tasks SET ${updates.join(', ')} WHERE id = ?`, params);

    await logActivity({
      userId: req.user!.id,
      action: 'task.updated',
      entityType: 'seo_task',
      entityId: taskId,
      details: { status, verify },
      ipAddress: req.ip,
    });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to update task.' });
  }
});

// --- LONG-TERM ROADMAP ---
router.get('/:websiteId/roadmap', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [rows] = await pool.query<any[]>(
      `SELECT * FROM seo_roadmaps WHERE website_id = ? ORDER BY created_at DESC LIMIT 1`,
      [websiteId]
    );
    res.json({ roadmap: rows[0] || null });
  } catch {
    res.status(500).json({ error: 'Failed to load roadmap.' });
  }
});

router.post('/:websiteId/roadmap/regenerate', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [[website]] = await pool.query<any[]>(`SELECT * FROM websites WHERE id = ?`, [websiteId]);
    if (!website) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }
    const [techRows] = await pool.query<any[]>(
      `SELECT * FROM website_technology WHERE website_id = ? ORDER BY detected_at DESC LIMIT 1`,
      [websiteId]
    );
    const result = await generateLongTermRoadmap(website, techRows[0] || null, website.health_score, req.user!.id);
    await pool.query(
      `INSERT INTO seo_roadmaps (website_id, duration_months, roadmap_json, generated_by) VALUES (?, 12, ?, ?)`,
      [websiteId, JSON.stringify(result.data), result.modelUsed]
    );
    res.json({ roadmap: result.data, modelUsed: result.modelUsed });
  } catch {
    res.status(500).json({ error: 'Failed to regenerate roadmap.' });
  }
});

// --- LOCAL SEO ---
router.get('/:websiteId/local-seo', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [[website]] = await pool.query<any[]>(`SELECT * FROM websites WHERE id = ?`, [websiteId]);
    if (!website) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    const services = (website.primary_services || website.business_category)
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean);
    const city = website.target_city;
    const country = website.target_country;

    const localKeywords = {
      primaryLocal: [`${website.business_category} ${city}`, `${website.business_name} ${city}`],
      cityBased: services.map((s: string) => `${s} in ${city}`),
      serviceLocation: services.map((s: string) => `best ${s} ${city} ${country}`),
      nearMeOpportunities: services.map((s: string) => `${s} near me`),
      localContentIdeas: [
        `Complete Guide to Choosing a ${website.business_category} in ${city}`,
        `Top Questions ${city} Clients Ask About ${services[0] || website.business_category}`,
        `${city} Case Study: How ${website.business_name} Helped a Local Client`,
      ],
    };

    const localBusinessSchema = {
      '@context': 'https://schema.org',
      '@type': 'LocalBusiness',
      name: website.business_name,
      url: website.url,
      telephone: website.contact_info || 'ADD_PHONE_NUMBER',
      address: {
        '@type': 'PostalAddress',
        streetAddress: website.business_address || 'ADD_STREET_ADDRESS',
        addressLocality: city,
        addressCountry: country,
      },
      areaServed: city,
    };

    const gbpChecklist = [
      { step: 'Business Name Consistency', detail: `Ensure GBP name is exactly "${website.business_name}" without keyword stuffing.` },
      { step: 'Primary & Secondary Categories', detail: `Set primary category to "${website.business_category}" and add relevant service subcategories.` },
      { step: 'NAP Consistency', detail: `Match Address ("${website.business_address || 'Not set'}") and Contact ("${website.contact_info || 'Not set'}") identically across Website Footer, GBP, and Directories.` },
      { step: 'Services & Business Description', detail: `Add all core services (${services.join(', ')}) and a 750-char keyword-natural description.` },
      { step: 'Photos & Weekly Updates', detail: 'Upload authentic office/team/work photos and publish weekly GBP posts.' },
      { step: 'Review Generation & Response Strategy', detail: 'Request reviews from satisfied clients and reply to every review within 48 hours mentioning service + city naturally.' },
    ];

    res.json({
      nap: {
        businessName: website.business_name,
        address: website.business_address,
        contact: website.contact_info,
        websiteUrl: website.url,
        city,
        country,
      },
      gbpApiStatus: 'Manual guidance mode (Google Business Profile API requires approved GBP API project access; never claims changes were made automatically).',
      gbpChecklist,
      localKeywords,
      localBusinessSchema,
      directoryOpportunities: [
        'Google Business Profile',
        'Bing Places for Business',
        'Apple Business Connect',
        'Yelp / Trustpilot / Clutch (industry dependent)',
        `Local ${city} Chamber of Commerce & Regional Business Directories`,
      ],
    });
  } catch {
    res.status(500).json({ error: 'Failed to load Local SEO data.' });
  }
});

// --- AI SEO SPECIALIST ---
router.post('/:websiteId/ai-specialist', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const question = String(req.body?.question || '').trim();
    if (!question) {
      res.status(400).json({ error: 'Please enter a question or SEO task.' });
      return;
    }

    const [[website]] = await pool.query<any[]>(`SELECT * FROM websites WHERE id = ?`, [websiteId]);
    if (!website) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }
    const [techRows] = await pool.query<any[]>(
      `SELECT * FROM website_technology WHERE website_id = ? ORDER BY detected_at DESC LIMIT 1`,
      [websiteId]
    );
    const [issues] = await pool.query<any[]>(
      `SELECT * FROM seo_issues WHERE website_id = ? AND status != 'Completed' ORDER BY FIELD(severity, 'Critical', 'High', 'Medium', 'Low') LIMIT 10`,
      [websiteId]
    );
    const [tasks] = await pool.query<any[]>(
      `SELECT * FROM seo_tasks WHERE website_id = ? ORDER BY id DESC LIMIT 10`,
      [websiteId]
    );

    const result = await askAiSeoSpecialist({
      website,
      tech: techRows[0] || null,
      question,
      issues,
      tasks,
      userId: req.user!.id,
    });

    res.json({ answer: result.data, modelUsed: result.modelUsed });
  } catch (err) {
    console.error('[AI Specialist] Error:', err);
    res.status(500).json({ error: 'AI SEO Specialist failed to respond.' });
  }
});

router.get('/:websiteId/ai-history', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [rows] = await pool.query<any[]>(
      `SELECT id, analysis_type, prompt_summary, response_json, model_used, tokens_used, created_at
       FROM ai_analysis_history WHERE website_id = ? ORDER BY created_at DESC LIMIT 20`,
      [websiteId]
    );
    res.json({ history: rows });
  } catch {
    res.status(500).json({ error: 'Failed to load AI history.' });
  }
});

// --- COMPETITOR ANALYSIS ---
router.get('/:websiteId/competitors', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [rows] = await pool.query<any[]>(
      `SELECT * FROM competitors WHERE website_id = ? ORDER BY created_at DESC`,
      [websiteId]
    );
    res.json({ competitors: rows });
  } catch {
    res.status(500).json({ error: 'Failed to load competitors.' });
  }
});

router.post('/:websiteId/competitors', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const { name, url } = req.body || {};
    if (!name || !url) {
      res.status(400).json({ error: 'Competitor name and URL are required.' });
      return;
    }

    let validUrl: URL;
    try {
      validUrl = await validatePublicUrl(url);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }

    // Crawl publicly accessible homepage metadata & headings
    let analysis: any = {
      note: 'Analysis based strictly on publicly accessible HTML. Private Search Console or Analytics data is never accessed.',
      title: '',
      metaDescription: '',
      h1: '',
      h2Topics: [] as string[],
      hasSchema: false,
      wordCount: 0,
    };

    try {
      const resp = await fetch(validUrl.toString(), {
        signal: AbortSignal.timeout(10000),
        headers: { 'User-Agent': 'SkeneticSEOIntelligenceBot/1.0' },
      });
      const html = await resp.text();
      const $ = cheerio.load(html);
      analysis.title = $('title').first().text().trim();
      analysis.metaDescription = $('meta[name="description"]').attr('content')?.trim() || '';
      analysis.h1 = $('h1').first().text().trim();
      analysis.h2Topics = $('h2').map((_, el) => $(el).text().trim()).get().filter(Boolean).slice(0, 12);
      analysis.hasSchema = $('script[type="application/ld+json"]').length > 0;
      const bodyText = $('body').clone().find('script,style').remove().end().text().replace(/\s+/g, ' ').trim();
      analysis.wordCount = bodyText ? bodyText.split(' ').length : 0;
    } catch (crawlErr) {
      analysis.crawlWarning = `Could not fetch competitor HTML: ${(crawlErr as Error).message}`;
    }

    const keywordGaps = analysis.h2Topics.slice(0, 6).map((topic: string) => ({
      topic,
      opportunity: 'Review if your website has a dedicated section or service page covering this topic.',
      source: 'Public competitor H2 structure',
    }));

    const [insertRes] = await pool.query<any>(
      `INSERT INTO competitors (website_id, name, url, analysis_json, keyword_gaps_json, last_analyzed_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [websiteId, name.trim(), validUrl.toString(), JSON.stringify(analysis), JSON.stringify(keywordGaps)]
    );

    res.status(201).json({ id: insertRes.insertId, analysis, keywordGaps });
  } catch {
    res.status(500).json({ error: 'Failed to analyze competitor.' });
  }
});

router.delete('/competitors/:compId', async (req, res) => {
  try {
    await pool.query(`DELETE FROM competitors WHERE id = ?`, [Number(req.params.compId)]);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete competitor.' });
  }
});

export default router;
