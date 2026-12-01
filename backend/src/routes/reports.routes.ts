import { Router } from 'express';
import PDFDocumentPkg from 'pdfkit';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { generateNextMonthStrategy } from '../services/aiSpecialist.service.js';

const PDFDocument = (PDFDocumentPkg as any).default ?? PDFDocumentPkg;

const router = Router();
router.use(requireAuth);

router.get('/:websiteId/monthly', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [rows] = await pool.query<any[]>(
      `SELECT * FROM monthly_reports WHERE website_id = ? ORDER BY report_month DESC`,
      [websiteId]
    );
    res.json({ reports: rows });
  } catch {
    res.status(500).json({ error: 'Failed to load monthly reports.' });
  }
});

router.post('/:websiteId/monthly/generate', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const reportMonth = String(req.body?.reportMonth || new Date().toISOString().slice(0, 7)); // YYYY-MM

    const [[website]] = await pool.query<any[]>(`SELECT * FROM websites WHERE id = ?`, [websiteId]);
    if (!website) {
      res.status(404).json({ error: 'Website not found.' });
      return;
    }

    const [[gscCurrent]] = await pool.query<any[]>(
      `SELECT COUNT(*) AS days, COALESCE(SUM(clicks), 0) AS clicks, COALESCE(SUM(impressions), 0) AS impressions,
              ROUND(AVG(ctr), 4) AS avg_ctr, ROUND(AVG(NULLIF(avg_position, 0)), 2) AS avg_position
       FROM search_console_metrics
       WHERE website_id = ? AND DATE_FORMAT(metric_date, '%Y-%m') = ?`,
      [websiteId, reportMonth]
    );

    const [[ga4Current]] = await pool.query<any[]>(
      `SELECT COUNT(*) AS days, COALESCE(SUM(organic_sessions), 0) AS organic_sessions, COALESCE(SUM(key_events), 0) AS key_events
       FROM analytics_metrics
       WHERE website_id = ? AND DATE_FORMAT(metric_date, '%Y-%m') = ?`,
      [websiteId, reportMonth]
    );

    const [[leadCurrent]] = await pool.query<any[]>(
      `SELECT COUNT(*) AS total_leads,
              SUM(CASE WHEN source IN ('Organic Google Search', 'Google Business Profile') THEN 1 ELSE 0 END) AS organic_leads
       FROM leads
       WHERE website_id = ? AND DATE_FORMAT(lead_date, '%Y-%m') = ?`,
      [websiteId, reportMonth]
    );

    const [[taskStats]] = await pool.query<any[]>(
      `SELECT SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed,
              SUM(CASE WHEN status != 'Completed' THEN 1 ELSE 0 END) AS pending
       FROM seo_tasks WHERE website_id = ?`,
      [websiteId]
    );

    const [openIssues] = await pool.query<any[]>(
      `SELECT issue_name, severity, page_url FROM seo_issues WHERE website_id = ? AND status != 'Completed' ORDER BY FIELD(severity, 'Critical', 'High', 'Medium', 'Low') LIMIT 10`,
      [websiteId]
    );

    const [competitors] = await pool.query<any[]>(
      `SELECT name, url FROM competitors WHERE website_id = ?`,
      [websiteId]
    );

    const hasGscData = Number(gscCurrent?.days || 0) > 0;
    const hasGa4Data = Number(ga4Current?.days || 0) > 0;

    const reportData = {
      reportMonth,
      websiteName: website.name,
      websiteUrl: website.url,
      healthScore: website.health_score,
      dataAvailability: {
        searchConsole: hasGscData ? 'Connected & synced' : 'Insufficient data — connect & sync Google Search Console',
        analytics4: hasGa4Data ? 'Connected & synced' : 'Insufficient data — connect & sync Google Analytics 4',
      },
      metrics: {
        organicClicks: hasGscData ? Number(gscCurrent.clicks) : null,
        impressions: hasGscData ? Number(gscCurrent.impressions) : null,
        avgCtr: hasGscData ? Number(gscCurrent.avg_ctr) : null,
        avgPosition: hasGscData ? Number(gscCurrent.avg_position) : null,
        organicSessions: hasGa4Data ? Number(ga4Current.organic_sessions) : null,
        totalLeads: Number(leadCurrent?.total_leads || 0),
        organicLeads: Number(leadCurrent?.organic_leads || 0),
      },
      tasks: {
        completed: Number(taskStats?.completed || 0),
        pending: Number(taskStats?.pending || 0),
      },
      remainingTechnicalIssues: openIssues,
      competitorsTracked: competitors.length,
    };

    const nextStrategy = await generateNextMonthStrategy(website, reportData, req.user!.id);

    await pool.query(
      `INSERT INTO monthly_reports (website_id, report_month, report_json, next_month_strategy_json, generated_by)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE report_json = VALUES(report_json), next_month_strategy_json = VALUES(next_month_strategy_json), generated_by = VALUES(generated_by)`,
      [websiteId, reportMonth, JSON.stringify(reportData), JSON.stringify(nextStrategy.data), req.user!.id]
    );

    res.json({ report: reportData, nextMonthStrategy: nextStrategy.data });
  } catch (err) {
    console.error('[Reports] Monthly generate error:', err);
    res.status(500).json({ error: 'Failed to generate monthly report.' });
  }
});

// Branded Skenetic Digital PDF Report Export
router.get('/:websiteId/pdf', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const reportType = String(req.query.type || 'audit'); // audit | day1 | onpage | local | monthly | roadmap | competitor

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
      `SELECT * FROM seo_issues WHERE website_id = ? ORDER BY FIELD(severity, 'Critical', 'High', 'Medium', 'Low') LIMIT 25`,
      [websiteId]
    );
    const [tasks] = await pool.query<any[]>(
      `SELECT * FROM seo_tasks WHERE website_id = ? ORDER BY id ASC LIMIT 25`,
      [websiteId]
    );

    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="Skenetic-Digital-${reportType}-report-${website.normalized_domain}.pdf"`
    );
    doc.pipe(res);

    // Header Banner
    doc.rect(0, 0, doc.page.width, 85).fill('#0f172a');
    doc.fillColor('#ffffff').fontSize(18).text('SKENETIC DIGITAL SEO INTELLIGENCE', 50, 25);
    doc.fontSize(10).fillColor('#94a3b8').text(`Private Client SEO Report — ${reportType.toUpperCase()}`, 50, 50);
    doc.text(`Generated: ${new Date().toISOString().slice(0, 10)}`, 400, 50, { align: 'right' });

    doc.moveDown(3);
    doc.fillColor('#0f172a').fontSize(14).text(website.business_name, 50, 105);
    doc.fontSize(10).fillColor('#475569').text(`Website: ${website.url}`);
    doc.text(`Category: ${website.business_category} | Target Market: ${website.target_city}, ${website.target_country}`);
    doc.text(`SEO Health Score: ${website.health_score ?? 'Not yet audited'}/100`);

    if (techRows[0]) {
      doc.moveDown(1);
      doc.fillColor('#0f172a').fontSize(12).text('Detected Technology Stack');
      doc.fontSize(10).fillColor('#334155')
        .text(`Platform: ${techRows[0].detected_platform} (Confidence: ${techRows[0].platform_confidence})`)
        .text(`Frontend: ${techRows[0].frontend_tech} (${techRows[0].frontend_status})`)
        .text(`Backend: ${techRows[0].backend_tech} (${techRows[0].backend_status})`)
        .text(`Database: ${techRows[0].database_tech} (${techRows[0].database_status})`);
    }

    doc.moveDown(1);
    doc.fillColor('#0f172a').fontSize(12).text(`SEO Issues Summary (${issues.length} shown)`);
    doc.fontSize(9).fillColor('#334155');
    for (const i of issues.slice(0, 15)) {
      doc.text(`• [${i.severity}] ${i.issue_name} — ${i.page_url} (${i.status})`);
    }

    doc.moveDown(1);
    doc.fillColor('#0f172a').fontSize(12).text(`Action Plan Tasks (${tasks.length} shown)`);
    doc.fontSize(9).fillColor('#334155');
    for (const t of tasks.slice(0, 15)) {
      doc.text(`• [${t.priority}] ${t.title} — Status: ${t.status}`);
    }

    doc.moveDown(2);
    doc.fontSize(8).fillColor('#64748b').text(
      'Confidential — Prepared exclusively by Skenetic Digital SEO Intelligence. Metrics reflect actual crawled/connected data only.',
      { align: 'center' }
    );

    doc.end();
  } catch (err) {
    console.error('[Reports] PDF error:', err);
    res.status(500).json({ error: 'Failed to generate PDF report.' });
  }
});

export default router;
