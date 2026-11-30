import { Router } from 'express';
import { google } from 'googleapis';
import { pool } from '../db/pool.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { decryptSecret, encryptSecret } from '../utils/crypto.js';
import { logActivity } from '../utils/activity.js';

const router = Router();

function getOAuthClient() {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return null;
  }
  return new google.auth.OAuth2(
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET,
    env.GOOGLE_REDIRECT_URI
  );
}

router.get('/google/auth-url', requireAuth, (req, res) => {
  const websiteId = Number(req.query.websiteId);
  const service = String(req.query.service || 'both'); // gsc | ga4 | both
  if (!websiteId) {
    res.status(400).json({ error: 'websiteId is required.' });
    return;
  }

  const client = getOAuthClient();
  if (!client) {
    res.status(400).json({
      error: 'Google OAuth is not configured on the server. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.',
    });
    return;
  }

  const scopes = ['https://www.googleapis.com/auth/userinfo.email'];
  if (service === 'gsc' || service === 'both') {
    scopes.push('https://www.googleapis.com/auth/webmasters.readonly');
  }
  if (service === 'ga4' || service === 'both') {
    scopes.push('https://www.googleapis.com/auth/analytics.readonly');
  }

  const state = Buffer.from(JSON.stringify({ websiteId, userId: req.user!.id, service })).toString('base64url');
  const url = client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: scopes,
    state,
  });

  res.json({ url });
});

router.get('/google/callback', async (req, res) => {
  try {
    const code = String(req.query.code || '');
    const stateRaw = String(req.query.state || '');
    const client = getOAuthClient();
    if (!code || !stateRaw || !client) {
      res.redirect(`${env.FRONTEND_URL}/analytics?error=oauth_invalid`);
      return;
    }

    const state = JSON.parse(Buffer.from(stateRaw, 'base64url').toString('utf8'));
    const { tokens } = await client.getToken(code);
    client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: 'v2', auth: client });
    const userInfo = await oauth2.userinfo.get();
    const googleEmail = userInfo.data.email || null;

    const accessEnc = encryptSecret(tokens.access_token || '');
    const refreshEnc = tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null;
    const expiresAt = tokens.expiry_date ? new Date(tokens.expiry_date) : null;

    if (state.service === 'gsc' || state.service === 'both') {
      await pool.query(
        `INSERT INTO search_console_connections (website_id, connected_by, google_email, access_token_enc, refresh_token_enc, token_expires_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE google_email = VALUES(google_email), access_token_enc = VALUES(access_token_enc), refresh_token_enc = COALESCE(VALUES(refresh_token_enc), refresh_token_enc), token_expires_at = VALUES(token_expires_at)`,
        [state.websiteId, state.userId, googleEmail, accessEnc, refreshEnc, expiresAt]
      );
    }

    if (state.service === 'ga4' || state.service === 'both') {
      await pool.query(
        `INSERT INTO analytics_connections (website_id, connected_by, google_email, access_token_enc, refresh_token_enc, token_expires_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE google_email = VALUES(google_email), access_token_enc = VALUES(access_token_enc), refresh_token_enc = COALESCE(VALUES(refresh_token_enc), refresh_token_enc), token_expires_at = VALUES(token_expires_at)`,
        [state.websiteId, state.userId, googleEmail, accessEnc, refreshEnc, expiresAt]
      );
    }

    await logActivity({
      userId: state.userId,
      websiteId: state.websiteId,
      action: 'integration.google_connected',
      entityType: 'integration',
      details: { service: state.service, googleEmail },
    });

    res.redirect(`${env.FRONTEND_URL}/analytics?websiteId=${state.websiteId}&connected=true`);
  } catch (err) {
    console.error('[Google OAuth] Callback error:', err);
    res.redirect(`${env.FRONTEND_URL}/analytics?error=oauth_failed`);
  }
});

router.use(requireAuth);

router.get('/:websiteId/metrics', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [gscConn] = await pool.query<any[]>(
      `SELECT id, google_email, property_url, last_synced_at FROM search_console_connections WHERE website_id = ? LIMIT 1`,
      [websiteId]
    );
    const [ga4Conn] = await pool.query<any[]>(
      `SELECT id, google_email, ga4_property_id, last_synced_at FROM analytics_connections WHERE website_id = ? LIMIT 1`,
      [websiteId]
    );
    const [gscMetrics] = await pool.query<any[]>(
      `SELECT * FROM search_console_metrics WHERE website_id = ? ORDER BY metric_date ASC LIMIT 90`,
      [websiteId]
    );
    const [ga4Metrics] = await pool.query<any[]>(
      `SELECT * FROM analytics_metrics WHERE website_id = ? ORDER BY metric_date ASC LIMIT 90`,
      [websiteId]
    );

    res.json({
      googleOAuthConfigured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      connections: {
        gsc: gscConn[0] || null,
        ga4: ga4Conn[0] || null,
      },
      gscMetrics,
      ga4Metrics,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load analytics metrics.' });
  }
});

router.post('/:websiteId/gsc/property', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const propertyUrl = String(req.body?.propertyUrl || '').trim();
    if (!propertyUrl) {
      res.status(400).json({ error: 'propertyUrl is required.' });
      return;
    }
    await pool.query(
      `UPDATE search_console_connections SET property_url = ? WHERE website_id = ?`,
      [propertyUrl, websiteId]
    );
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to save GSC property.' });
  }
});

router.post('/:websiteId/gsc/sync', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const [rows] = await pool.query<any[]>(
      `SELECT * FROM search_console_connections WHERE website_id = ? LIMIT 1`,
      [websiteId]
    );
    if (!rows.length || !rows[0].property_url) {
      res.status(400).json({ error: 'Connect Google Search Console and select a property URL first.' });
      return;
    }
    const client = getOAuthClient();
    if (!client) {
      res.status(400).json({ error: 'Google OAuth credentials not configured.' });
      return;
    }

    client.setCredentials({
      access_token: decryptSecret(rows[0].access_token_enc),
      refresh_token: rows[0].refresh_token_enc ? decryptSecret(rows[0].refresh_token_enc) : undefined,
    });

    const searchconsole = google.searchconsole({ version: 'v1', auth: client });
    const endDate = new Date().toISOString().slice(0, 10);
    const startDate = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

    const resp = await searchconsole.searchanalytics.query({
      siteUrl: rows[0].property_url,
      requestBody: {
        startDate,
        endDate,
        dimensions: ['date'],
      },
    });

    const dailyRows = resp.data.rows || [];
    for (const r of dailyRows) {
      const dateStr = r.keys?.[0];
      if (!dateStr) continue;
      await pool.query(
        `INSERT INTO search_console_metrics (website_id, metric_date, clicks, impressions, ctr, avg_position)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE clicks = VALUES(clicks), impressions = VALUES(impressions), ctr = VALUES(ctr), avg_position = VALUES(avg_position)`,
        [websiteId, dateStr, Math.round(r.clicks || 0), Math.round(r.impressions || 0), r.ctr || 0, r.position || 0]
      );
    }

    await pool.query(`UPDATE search_console_connections SET last_synced_at = NOW() WHERE website_id = ?`, [websiteId]);
    res.json({ syncedDays: dailyRows.length });
  } catch (err) {
    console.error('[GSC Sync] Error:', err);
    res.status(500).json({ error: (err as Error).message || 'Failed to sync Search Console data.' });
  }
});

router.post('/:websiteId/ga4/property', async (req, res) => {
  try {
    const websiteId = Number(req.params.websiteId);
    const ga4PropertyId = String(req.body?.ga4PropertyId || '').trim();
    if (!ga4PropertyId) {
      res.status(400).json({ error: 'ga4PropertyId is required.' });
      return;
    }
    await pool.query(
      `UPDATE analytics_connections SET ga4_property_id = ? WHERE website_id = ?`,
      [ga4PropertyId, websiteId]
    );
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to save GA4 property ID.' });
  }
});

export default router;
