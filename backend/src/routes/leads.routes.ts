import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { logActivity } from '../utils/activity.js';

const router = Router();
router.use(requireAuth);

const leadSchema = z.object({
  websiteId: z.number().int().positive(),
  leadName: z.string().min(2).max(160),
  contactInfo: z.string().min(3).max(255),
  source: z.enum([
    'Organic Google Search',
    'Google Business Profile',
    'Direct',
    'Referral',
    'Paid Advertising',
    'Other',
  ]),
  landingPage: z.string().optional().default(''),
  leadDate: z.string().min(8),
  leadStatus: z.enum(['New', 'Contacted', 'Qualified', 'Converted', 'Lost']).optional().default('New'),
  keyword: z.string().optional().default(''),
  attributionMethod: z.string().optional().default('Manual / Form Attribution'),
  notes: z.string().optional().default(''),
});

router.get('/', async (req, res) => {
  try {
    const websiteId = req.query.websiteId ? Number(req.query.websiteId) : null;
    const whereClause = websiteId ? 'WHERE l.website_id = ?' : '';
    const params = websiteId ? [websiteId] : [];

    const [leads] = await pool.query<any[]>(
      `SELECT l.*, w.name AS website_name
       FROM leads l
       JOIN websites w ON w.id = l.website_id
       ${whereClause}
       ORDER BY l.lead_date DESC, l.created_at DESC`,
      params
    );

    const totalLeads = leads.length;
    const organicLeads = leads.filter(
      (l) => l.source === 'Organic Google Search' || l.source === 'Google Business Profile'
    ).length;
    const convertedLeads = leads.filter((l) => l.lead_status === 'Converted').length;

    const sourceBreakdown: Record<string, number> = {};
    const landingPageCounts: Record<string, number> = {};
    for (const l of leads) {
      sourceBreakdown[l.source] = (sourceBreakdown[l.source] || 0) + 1;
      if (l.landing_page) {
        landingPageCounts[l.landing_page] = (landingPageCounts[l.landing_page] || 0) + 1;
      }
    }

    const topLandingPages = Object.entries(landingPageCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([page, count]) => ({ page, count }));

    res.json({
      leads,
      summary: {
        totalLeads,
        organicLeads,
        convertedLeads,
        conversionRate: totalLeads > 0 ? Number(((convertedLeads / totalLeads) * 100).toFixed(1)) : 0,
        sourceBreakdown: Object.entries(sourceBreakdown).map(([source, count]) => ({ source, count })),
        topLandingPages,
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to load leads.' });
  }
});

router.post('/', async (req, res) => {
  try {
    const parsed = leadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid lead data.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const [result] = await pool.query<any>(
      `INSERT INTO leads (website_id, lead_name, contact_info, source, landing_page, lead_date, lead_status, keyword, attribution_method, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.websiteId,
        d.leadName,
        d.contactInfo,
        d.source,
        d.landingPage || null,
        d.leadDate,
        d.leadStatus,
        d.keyword || null,
        d.attributionMethod,
        d.notes || null,
        req.user!.id,
      ]
    );

    await logActivity({
      userId: req.user!.id,
      websiteId: d.websiteId,
      action: 'lead.created',
      entityType: 'lead',
      entityId: result.insertId,
      details: { source: d.source },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: result.insertId });
  } catch {
    res.status(500).json({ error: 'Failed to record lead.' });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { leadStatus, notes } = req.body || {};
    await pool.query(
      `UPDATE leads SET lead_status = COALESCE(?, lead_status), notes = COALESCE(?, notes) WHERE id = ?`,
      [leadStatus || null, notes ?? null, id]
    );
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to update lead.' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    await pool.query(`DELETE FROM leads WHERE id = ?`, [Number(req.params.id)]);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete lead.' });
  }
});

export default router;
