'use strict';

/**
 * responseService.js
 *
 * Handles automated responses triggered by the log-ingestion pipeline
 * (POST /api/logs). This path is separate from the simulation path —
 * the simulation uses alertEmitter directly.
 *
 * Responsibilities:
 *   1. Persist alert to DB (with generated id)
 *   2. Upsert agent_activity counters
 *   3. Create incident record
 *   4. Auto-block IP for high-risk attack types
 *   5. Emit new_alert via Socket.IO
 */

const db       = require('../../config/db');
const { getIO } = require('../../websocket/socketServer');

const AUTO_BLOCK_TYPES = new Set([
  'ssh_brute_force', 'dos_flood', 'sqli', 'xss', 'path_traversal',
]);

// ── handleAlert ───────────────────────────────────────────────────────────────

async function handleAlert(alert) {
  // Generate a string id consistent with alertEmitter's format
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  // 1. Persist alert
  const alertResult = await db.query(
    `INSERT INTO alerts (id, agent_id, attack_type, severity, ip_address, description, raw_log)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO NOTHING
     RETURNING *`,
    [id, alert.agent_id, alert.attack_type, alert.severity,
     alert.ip_address || null, alert.description, alert.raw_log || null]
  );
  const savedAlert = alertResult.rows[0];
  if (!savedAlert) return null; // conflict — already exists

  // 2. Upsert agent_activity
  await db.query(`
    INSERT INTO agent_activity
      (agent_id, total_alerts, critical_count, high_count, medium_count, low_count, first_seen, last_seen)
    VALUES ($1, 1,
      CASE WHEN $2 = 'critical' THEN 1 ELSE 0 END,
      CASE WHEN $2 = 'high'     THEN 1 ELSE 0 END,
      CASE WHEN $2 = 'medium'   THEN 1 ELSE 0 END,
      CASE WHEN $2 = 'low'      THEN 1 ELSE 0 END,
      NOW(), NOW()
    )
    ON CONFLICT (agent_id) DO UPDATE SET
      total_alerts   = agent_activity.total_alerts + 1,
      critical_count = agent_activity.critical_count + CASE WHEN $2 = 'critical' THEN 1 ELSE 0 END,
      high_count     = agent_activity.high_count     + CASE WHEN $2 = 'high'     THEN 1 ELSE 0 END,
      medium_count   = agent_activity.medium_count   + CASE WHEN $2 = 'medium'   THEN 1 ELSE 0 END,
      low_count      = agent_activity.low_count      + CASE WHEN $2 = 'low'      THEN 1 ELSE 0 END,
      last_seen      = NOW()
  `, [alert.agent_id, alert.severity]);

  // 3. Create incident record
  const incidentResult = await db.query(
    `INSERT INTO incidents (alert_id, agent_id, attack_type, ip_address, description, response_action)
     VALUES ($1, $2, $3, $4, $5, 'logged') RETURNING *`,
    [savedAlert.id, alert.agent_id, alert.attack_type,
     alert.ip_address || null, alert.description]
  );
  const incident = incidentResult.rows[0];

  // 4. Auto-block IP
  let blocked = false;
  if (alert.ip_address && AUTO_BLOCK_TYPES.has(alert.attack_type)) {
    blocked = await blockIp(alert.ip_address, alert.attack_type);
    if (blocked) {
      await db.query(
        `UPDATE incidents SET response_action = 'ip_blocked' WHERE id = $1`,
        [incident.id]
      );
    }
  }

  // 5. Emit via Socket.IO
  try {
    getIO().emit('new_alert', { ...savedAlert, blocked, incident_id: incident.id });
  } catch { /* Socket not yet ready */ }

  return savedAlert;
}

// ── blockIp ───────────────────────────────────────────────────────────────────

async function blockIp(ip, reason) {
  try {
    const existing = await db.query(
      `SELECT id FROM blocked_ips WHERE ip_address = $1 AND active = TRUE`,
      [ip]
    );
    if (existing.rows.length > 0) return false;

    await db.query(
      `INSERT INTO blocked_ips (ip_address, reason)
       VALUES ($1, $2)
       ON CONFLICT (ip_address) DO UPDATE SET active = TRUE, reason = $2, blocked_at = NOW()`,
      [ip, `Auto-blocked: ${reason}`]
    );

    console.log(`🚫 IP blocked: ${ip}  (${reason})`);

    try {
      getIO().emit('ip_blocked', { ip, reason, timestamp: new Date() });
    } catch { /* Socket not ready */ }

    return true;
  } catch (err) {
    console.error('blockIp error:', err.message);
    return false;
  }
}

module.exports = { handleAlert, blockIp };
