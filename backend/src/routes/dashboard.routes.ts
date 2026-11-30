import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/overview', async (_req, res) => {
  try {
    const [[siteStats]] = await pool.query<any[]>(`
      SELECT
        COUNT(*) AS total_websites,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_projects,
        SUM(CASE WHEN status = 'under_audit' THEN 1 ELSE 0 END) AS websites_under_audit,
        ROUND(AVG(health_score), 0) AS avg_health_score
      FROM websites
      WHERE status != 'archived'
    `);

    const [[taskStats]] = await pool.query<any[]>(`
      SELECT
        SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_tasks,
        SUM(CASE WHEN status != 'Completed' THEN 1 ELSE 0 END) AS pending_tasks
      FROM seo_tasks
    `);

    const [[gscStats]] = await pool.query<any[]>(`
      SELECT
        COALESCE(SUM(clicks), 0) AS total_clicks,
        COALESCE(SUM(impressions), 0) AS total_impressions,
        ROUND(AVG(NULLIF(avg_position, 0)), 1) AS avg_position
      FROM search_console_metrics
      WHERE metric_date >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)
    `);

    const [[leadStats]] = await pool.query<any[]>(`
      SELECT
        COUNT(*) AS total_leads,
        SUM(CASE WHEN source IN ('Organic Google Search', 'Google Business Profile') THEN 1 ELSE 0 END) AS organic_leads
      FROM leads
    `);

    const [monthlyProgress] = await pool.query<any[]>(`
      SELECT
        DATE_FORMAT(metric_date, '%Y-%m') AS month,
        SUM(clicks) AS clicks,
        SUM(impressions) AS impressions,
        ROUND(AVG(NULLIF(avg_position, 0)), 1) AS avg_position
      FROM search_console_metrics
      GROUP BY DATE_FORMAT(metric_date, '%Y-%m')
      ORDER BY month ASC
      LIMIT 12
    `);

    const [topKeywords] = await pool.query<any[]>(`
      SELECT k.id, k.keyword, k.current_position, k.previous_position, k.clicks, k.impressions, k.data_source, w.name AS website_name
      FROM keywords k
      JOIN websites w ON w.id = k.website_id
      ORDER BY k.clicks DESC, k.impressions DESC
      LIMIT 10
    `);

    const [upcomingTasks] = await pool.query<any[]>(`
      SELECT t.id, t.title, t.priority, t.status, t.phase, t.due_date, w.id AS website_id, w.name AS website_name
      FROM seo_tasks t
      JOIN websites w ON w.id = t.website_id
      WHERE t.status != 'Completed'
      ORDER BY FIELD(t.priority, 'Critical', 'High', 'Medium', 'Low'), t.created_at DESC
      LIMIT 8
    `);

    const [recentActivities] = await pool.query<any[]>(`
      SELECT l.id, l.action, l.entity_type, l.created_at, u.full_name AS user_name, w.name AS website_name
      FROM activity_logs l
      LEFT JOIN users u ON u.id = l.user_id
      LEFT JOIN websites w ON w.id = l.website_id
      ORDER BY l.created_at DESC
      LIMIT 10
    `);

    const [attentionWebsites] = await pool.query<any[]>(`
      SELECT w.id, w.name, w.url, w.health_score, w.status,
        (SELECT COUNT(*) FROM seo_issues i WHERE i.website_id = w.id AND i.severity IN ('Critical', 'High') AND i.status != 'Completed') AS urgent_issues
      FROM websites w
      WHERE w.status != 'archived'
      HAVING urgent_issues > 0 OR w.health_score IS NULL OR w.health_score < 70
      ORDER BY urgent_issues DESC, w.health_score ASC
      LIMIT 6
    `);

    res.json({
      kpis: {
        totalWebsites: Number(siteStats?.total_websites || 0),
        activeProjects: Number(siteStats?.active_projects || 0),
        websitesUnderAudit: Number(siteStats?.websites_under_audit || 0),
        completedTasks: Number(taskStats?.completed_tasks || 0),
        pendingTasks: Number(taskStats?.pending_tasks || 0),
        totalOrganicClicks: Number(gscStats?.total_clicks || 0),
        totalImpressions: Number(gscStats?.total_impressions || 0),
        avgSearchPosition: gscStats?.avg_position ? Number(gscStats.avg_position) : null,
        totalLeads: Number(leadStats?.total_leads || 0),
        organicLeads: Number(leadStats?.organic_leads || 0),
        avgHealthScore: siteStats?.avg_health_score ? Number(siteStats.avg_health_score) : null,
      },
      monthlyProgress,
      topKeywords,
      upcomingTasks,
      recentActivities,
      attentionWebsites,
    });
  } catch (err) {
    console.error('[Dashboard] Overview error:', err);
    res.status(500).json({ error: 'Failed to load dashboard overview.' });
  }
});

export default router;
