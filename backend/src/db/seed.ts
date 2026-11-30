import bcrypt from 'bcryptjs';
import { pool } from './pool.js';
import { env } from '../config/env.js';

async function seed() {
  console.log('[Seed] Seeding roles and initial Super Admin account...');

  await pool.query(
    `INSERT IGNORE INTO roles (name, description) VALUES
      ('super_admin', 'Full system access, user management, integrations, and AI configuration'),
      ('seo_manager', 'Manage assigned client websites, audits, tasks, leads, and reports')`
  );

  const [roleRows] = await pool.query<any[]>(
    `SELECT id FROM roles WHERE name = 'super_admin' LIMIT 1`
  );
  if (!roleRows.length) {
    throw new Error('Failed to create or find super_admin role');
  }
  const superAdminRoleId = roleRows[0].id;

  const [existing] = await pool.query<any[]>(
    `SELECT id FROM users WHERE email = ? LIMIT 1`,
    [env.ADMIN_EMAIL]
  );

  const hash = await bcrypt.hash(env.ADMIN_PASSWORD, 12);
  if (existing.length === 0) {
    await pool.query(
      `INSERT INTO users (role_id, full_name, email, password_hash, is_active)
       VALUES (?, ?, ?, ?, 1)`,
      [superAdminRoleId, env.ADMIN_NAME, env.ADMIN_EMAIL, hash]
    );
    console.log(`[Seed] Created Super Admin: ${env.ADMIN_EMAIL}`);
  } else {
    await pool.query(
      `UPDATE users SET password_hash = ?, is_active = 1 WHERE id = ?`,
      [hash, existing[0].id]
    );
    console.log(`[Seed] Updated Super Admin password: ${env.ADMIN_EMAIL}`);
  }

  await pool.query(
    `INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES
      ('ai_model', ?),
      ('crawler_max_pages', ?),
      ('crawler_delay_ms', ?)`,
    [env.OPENAI_MODEL, String(env.CRAWLER_MAX_PAGES), String(env.CRAWLER_DELAY_MS)]
  );

  console.log('[Seed] Done.');
  await pool.end();
}

seed().catch((err) => {
  console.error('[Seed] Error:', err);
  process.exit(1);
});
