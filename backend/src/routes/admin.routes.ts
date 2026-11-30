import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { logActivity } from '../utils/activity.js';
import { env } from '../config/env.js';

const router = Router();

router.use(requireAuth, requireRole('super_admin'));

router.get('/users', async (_req, res) => {
  try {
    const [rows] = await pool.query<any[]>(
      `SELECT u.id, u.full_name, u.email, u.is_active, u.last_login_at, u.created_at, r.name AS role
       FROM users u
       JOIN roles r ON u.role_id = r.id
       ORDER BY u.created_at DESC`
    );
    res.json({ users: rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

router.post('/users', async (req, res) => {
  try {
    const schema = z.object({
      fullName: z.string().min(2).max(120),
      email: z.string().email(),
      password: z.string().min(8),
      role: z.enum(['super_admin', 'seo_manager']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid user payload.', details: parsed.error.flatten() });
      return;
    }

    const { fullName, email, password, role } = parsed.data;
    const [roleRows] = await pool.query<any[]>(`SELECT id FROM roles WHERE name = ? LIMIT 1`, [role]);
    if (!roleRows.length) {
      res.status(400).json({ error: 'Role not found.' });
      return;
    }

    const hash = await bcrypt.hash(password, 12);
    const [result] = await pool.query<any>(
      `INSERT INTO users (role_id, full_name, email, password_hash, is_active) VALUES (?, ?, ?, ?, 1)`,
      [roleRows[0].id, fullName.trim(), email.toLowerCase().trim(), hash]
    );

    await logActivity({
      userId: req.user!.id,
      action: 'admin.create_user',
      entityType: 'user',
      entityId: result.insertId,
      details: { email, role },
      ipAddress: req.ip,
    });

    res.status(201).json({ id: result.insertId, fullName, email, role });
  } catch (err: any) {
    if (err?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create user.' });
  }
});

router.patch('/users/:id/status', async (req, res) => {
  try {
    const userId = Number(req.params.id);
    const isActive = Boolean(req.body?.isActive);
    if (userId === req.user!.id && !isActive) {
      res.status(400).json({ error: 'You cannot deactivate your own Super Admin account.' });
      return;
    }
    await pool.query(`UPDATE users SET is_active = ? WHERE id = ?`, [isActive ? 1 : 0, userId]);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to update user status.' });
  }
});

router.get('/overview', async (_req, res) => {
  try {
    const [[aiUsage]] = await pool.query<any[]>(
      `SELECT COUNT(*) AS total_calls, COALESCE(SUM(tokens_used), 0) AS total_tokens FROM ai_analysis_history`
    );
    const [audits] = await pool.query<any[]>(
      `SELECT a.id, a.website_id, w.name AS website_name, a.status, a.pages_crawled, a.health_score, a.started_at, a.completed_at
       FROM seo_audits a
       JOIN websites w ON w.id = a.website_id
       ORDER BY a.started_at DESC LIMIT 25`
    );
    const [logs] = await pool.query<any[]>(
      `SELECT l.id, l.action, l.entity_type, l.entity_id, l.details_json, l.created_at, u.email AS user_email
       FROM activity_logs l
       LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.created_at DESC LIMIT 50`
    );
    const [settings] = await pool.query<any[]>(`SELECT setting_key, setting_value FROM app_settings`);

    res.json({
      aiUsage,
      integrations: {
        openaiConfigured: Boolean(env.OPENAI_API_KEY),
        googleOAuthConfigured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
        pageSpeedConfigured: Boolean(env.PAGESPEED_API_KEY),
      },
      recentAudits: audits,
      activityLogs: logs,
      settings: Object.fromEntries(settings.map((s) => [s.setting_key, s.setting_value])),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

router.put('/settings', async (req, res) => {
  try {
    const allowed = ['ai_model', 'crawler_max_pages', 'crawler_delay_ms'];
    for (const key of allowed) {
      if (req.body?.[key] !== undefined) {
        await pool.query(
          `INSERT INTO app_settings (setting_key, setting_value, updated_by)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
          [key, String(req.body[key]), req.user!.id]
        );
      }
    }
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

router.get('/backup', async (req, res) => {
  try {
    const [websites] = await pool.query(`SELECT * FROM websites`);
    const [tasks] = await pool.query(`SELECT * FROM seo_tasks`);
    const [leads] = await pool.query(`SELECT * FROM leads`);
    const [keywords] = await pool.query(`SELECT * FROM keywords`);

    await logActivity({
      userId: req.user!.id,
      action: 'admin.export_backup',
      entityType: 'system',
      ipAddress: req.ip,
    });

    res.setHeader('Content-Disposition', `attachment; filename="skenetic-seo-backup-${Date.now()}.json"`);
    res.json({
      exportedAt: new Date().toISOString(),
      brand: 'Skenetic Digital SEO Intelligence',
      data: { websites, tasks, leads, keywords },
    });
  } catch {
    res.status(500).json({ error: 'Failed to generate backup.' });
  }
});

export default router;
