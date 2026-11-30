import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { env } from '../config/env.js';
import {
  AuthUser,
  clearAuthCookies,
  requireAuth,
  setAuthCookies,
  signAccessToken,
  signRefreshToken,
} from '../middleware/auth.js';
import { logActivity } from '../utils/activity.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

router.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }

    const { email, password } = parsed.data;
    const [rows] = await pool.query<any[]>(
      `SELECT u.id, u.full_name, u.email, u.password_hash, u.is_active, r.name AS role_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.email = ? LIMIT 1`,
      [email.toLowerCase().trim()]
    );

    if (!rows.length) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const userRow = rows[0];
    if (!userRow.is_active) {
      res.status(403).json({ error: 'Account is disabled. Contact Super Admin.' });
      return;
    }

    const valid = await bcrypt.compare(password, userRow.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const authUser: AuthUser = {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      role: userRow.role_name,
    };

    const accessToken = signAccessToken(authUser);
    const refreshToken = signRefreshToken(authUser);
    const refreshHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

    await pool.query(
      `UPDATE users SET last_login_at = NOW(), refresh_token_hash = ? WHERE id = ?`,
      [refreshHash, userRow.id]
    );

    setAuthCookies(res, accessToken, refreshToken);
    await logActivity({
      userId: userRow.id,
      action: 'user.login',
      entityType: 'user',
      entityId: userRow.id,
      ipAddress: req.ip,
    });

    res.json({ user: authUser });
  } catch (err) {
    console.error('[Auth] Login error:', err);
    res.status(500).json({ error: 'Authentication service error.' });
  }
});

router.post('/refresh', async (req, res) => {
  try {
    const refreshToken = req.cookies?.skenetic_refresh;
    if (!refreshToken) {
      res.status(401).json({ error: 'No refresh token present.' });
      return;
    }

    const decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as { id: number };
    const refreshHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

    const [rows] = await pool.query<any[]>(
      `SELECT u.id, u.full_name, u.email, u.is_active, u.refresh_token_hash, r.name AS role_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       WHERE u.id = ? LIMIT 1`,
      [decoded.id]
    );

    if (!rows.length || !rows[0].is_active || rows[0].refresh_token_hash !== refreshHash) {
      clearAuthCookies(res);
      res.status(401).json({ error: 'Invalid refresh session.' });
      return;
    }

    const authUser: AuthUser = {
      id: rows[0].id,
      email: rows[0].email,
      fullName: rows[0].full_name,
      role: rows[0].role_name,
    };

    const newAccess = signAccessToken(authUser);
    const newRefresh = signRefreshToken(authUser);
    const newHash = crypto.createHash('sha256').update(newRefresh).digest('hex');

    await pool.query(`UPDATE users SET refresh_token_hash = ? WHERE id = ?`, [newHash, authUser.id]);
    setAuthCookies(res, newAccess, newRefresh);

    res.json({ user: authUser });
  } catch {
    clearAuthCookies(res);
    res.status(401).json({ error: 'Refresh token expired or invalid.' });
  }
});

router.post('/logout', requireAuth, async (req, res) => {
  try {
    await pool.query(`UPDATE users SET refresh_token_hash = NULL WHERE id = ?`, [req.user!.id]);
    await logActivity({
      userId: req.user!.id,
      action: 'user.logout',
      entityType: 'user',
      entityId: req.user!.id,
      ipAddress: req.ip,
    });
  } catch {
    // ignore
  }
  clearAuthCookies(res);
  res.json({ success: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.post('/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!email) {
      res.status(400).json({ error: 'Email is required.' });
      return;
    }

    const [rows] = await pool.query<any[]>(
      `SELECT id, email FROM users WHERE email = ? AND is_active = 1 LIMIT 1`,
      [email]
    );

    if (rows.length) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      await pool.query(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`,
        [rows[0].id, tokenHash, expiresAt]
      );

      await logActivity({
        userId: rows[0].id,
        action: 'user.password_reset_requested',
        entityType: 'user',
        entityId: rows[0].id,
        ipAddress: req.ip,
      });

      // In development without SMTP configured, log token to server console for admin recovery
      if (env.NODE_ENV !== 'production') {
        console.log(`[Auth] Password reset token for ${email}: ${rawToken}`);
      }
    }

    res.json({
      message:
        'If this authorized account exists, a password reset token has been generated. Contact your Super Admin or check server logs in local mode.',
    });
  } catch (err) {
    console.error('[Auth] Forgot password error:', err);
    res.status(500).json({ error: 'Failed to process password reset request.' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const schema = z.object({
      token: z.string().min(10),
      newPassword: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid reset token and password (min 8 chars) required.' });
      return;
    }

    const tokenHash = crypto.createHash('sha256').update(parsed.data.token).digest('hex');
    const [rows] = await pool.query<any[]>(
      `SELECT id, user_id FROM password_reset_tokens
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()
       LIMIT 1`,
      [tokenHash]
    );

    if (!rows.length) {
      res.status(400).json({ error: 'Reset token is invalid or expired.' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await pool.query(`UPDATE users SET password_hash = ?, refresh_token_hash = NULL WHERE id = ?`, [
      passwordHash,
      rows[0].user_id,
    ]);
    await pool.query(`UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ?`, [rows[0].id]);

    res.json({ message: 'Password updated successfully. You may now sign in.' });
  } catch (err) {
    console.error('[Auth] Reset password error:', err);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
});

export default router;
