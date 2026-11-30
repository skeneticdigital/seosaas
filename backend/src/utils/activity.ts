import { pool } from '../db/pool.js';

export async function logActivity(params: {
  userId?: number | null;
  websiteId?: number | null;
  action: string;
  entityType?: string;
  entityId?: number | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO activity_logs (user_id, website_id, action, entity_type, entity_id, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        params.userId ?? null,
        params.websiteId ?? null,
        params.action,
        params.entityType ?? null,
        params.entityId ?? null,
        params.details ? JSON.stringify(params.details) : null,
        params.ipAddress ?? null,
      ]
    );
  } catch (err) {
    console.error('[ActivityLog] Failed to write log:', (err as Error).message);
  }
}
