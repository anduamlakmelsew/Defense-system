'use strict';

/**
 * alertEmitter.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Central utility that:
 *   1. Builds a normalised alert object
 *   2. Persists it to the `alerts` table  (fire-and-forget)
 *   3. Upserts `agent_activity` counters  (fire-and-forget)
 *   4. Runs campaign correlation          (fire-and-forget)
 *   5. Emits `new_alert` via Socket.IO
 *
 * Alert schema:
 *   id          VARCHAR  — "<timestamp_ms>-<random6>"
 *   attack_type VARCHAR  — snake_case identifier
 *   ip_address  VARCHAR  — attacker source IP or null
 *   severity    VARCHAR  — 'critical' | 'high' | 'medium' | 'low'
 *   timestamp   Date
 *   description TEXT
 *   agent_id    VARCHAR
 *   raw_log     TEXT
 *   campaign_id VARCHAR  — assigned by correlator (may be null briefly)
 * ─────────────────────────────────────────────────────────────────────────────
 */

const { getIO }    = require('../websocket/socketServer');
const db           = require('../config/db');

// Lazy-require to avoid circular dependency at module load time
let _correlator = null;
function getCorrelator() {
  if (!_correlator) _correlator = require('../services/correlation/campaignCorrelator');
  return _correlator;
}

// Alert persistence queue for batching
const alertQueue = [];
const BATCH_SIZE = 10;
const BATCH_TIMEOUT = 1000; // 1 second
let batchTimer = null;

// ── SQL ───────────────────────────────────────────────────────────────────────

const INSERT_ALERT = `
  INSERT INTO alerts
    (id, agent_id, attack_type, severity, ip_address, description, raw_log, timestamp)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  ON CONFLICT (id) DO NOTHING
`;

const UPSERT_AGENT = `
  INSERT INTO agent_activity
    (agent_id, hostname, ip_address, role,
     total_alerts, critical_count, high_count, medium_count, low_count,
     first_seen, last_seen)
  VALUES ($1, $2, $3, $4, 1,
    CASE WHEN $5 = 'critical' THEN 1 ELSE 0 END,
    CASE WHEN $5 = 'high'     THEN 1 ELSE 0 END,
    CASE WHEN $5 = 'medium'   THEN 1 ELSE 0 END,
    CASE WHEN $5 = 'low'      THEN 1 ELSE 0 END,
    NOW(), NOW()
  )
  ON CONFLICT (agent_id) DO UPDATE SET
    total_alerts   = agent_activity.total_alerts + 1,
    critical_count = agent_activity.critical_count + CASE WHEN $5 = 'critical' THEN 1 ELSE 0 END,
    high_count     = agent_activity.high_count     + CASE WHEN $5 = 'high'     THEN 1 ELSE 0 END,
    medium_count   = agent_activity.medium_count   + CASE WHEN $5 = 'medium'   THEN 1 ELSE 0 END,
    low_count      = agent_activity.low_count      + CASE WHEN $5 = 'low'      THEN 1 ELSE 0 END,
    hostname       = COALESCE(NULLIF($2, ''), agent_activity.hostname),
    ip_address     = COALESCE(NULLIF($3, ''), agent_activity.ip_address),
    role           = COALESCE(NULLIF($4, ''), agent_activity.role),
    last_seen      = NOW()
`;

// ── Core ──────────────────────────────────────────────────────────────────────

function buildAlert(data) {
  return {
    id:          `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    attack_type: data.attack_type,
    ip_address:  data.ip_address  || null,
    severity:    data.severity    || 'medium',
    timestamp:   new Date(),
    description: data.description,
    agent_id:    data.agent_id    || 'unknown',
    raw_log:     data.raw_log     || null,
    campaign_id: null,
    // Internal agent metadata — stripped before Socket.IO emission
    _hostname:   data.hostname    || '',
    _agentIp:    data.agent_ip    || '',
    _role:       data.role        || '',
  };
}

async function persistAlert(alert) {
  // Add to batch queue instead of immediate persistence
  alertQueue.push(alert);
  
  // Process batch if it's full
  if (alertQueue.length >= BATCH_SIZE) {
    await processBatch();
  } else if (!batchTimer) {
    // Schedule batch processing
    batchTimer = setTimeout(processBatch, BATCH_TIMEOUT);
  }
}

async function processBatch() {
  if (alertQueue.length === 0) return;
  
  // Clear timer
  if (batchTimer) {
    clearTimeout(batchTimer);
    batchTimer = null;
  }
  
  // Get current batch
  const batch = alertQueue.splice(0, BATCH_SIZE);
  
  try {
    // Use transaction for batch insert
    await db.transaction(async (client) => {
      // Batch insert alerts
      const alertValues = [];
      const alertParams = [];
      
      for (let i = 0; i < batch.length; i++) {
        const alert = batch[i];
        const baseIndex = i * 8;
        
        alertValues.push(`($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8})`);
        alertParams.push(
          alert.id, alert.agent_id, alert.attack_type, alert.severity,
          alert.ip_address, alert.description, alert.raw_log, alert.timestamp
        );
      }
      
      const batchInsertAlert = `
        INSERT INTO alerts
          (id, agent_id, attack_type, severity, ip_address, description, raw_log, timestamp)
        VALUES ${alertValues.join(', ')}
        ON CONFLICT (id) DO NOTHING
      `;
      
      await client.query(batchInsertAlert, alertParams);
      
      // Batch upsert agent activity
      for (const alert of batch) {
        await client.query(UPSERT_AGENT, [
          alert.agent_id, alert._hostname, alert._agentIp, alert._role, alert.severity,
        ]);
      }
    });
    
    console.log(`✅ Persisted batch of ${batch.length} alerts`);
    
  } catch (err) {
    console.error('❌ Batch persist error:', err.message);
    
    // Fallback: try individual inserts for failed batch
    for (const alert of batch) {
      try {
        await db.query(INSERT_ALERT, [
          alert.id, alert.agent_id, alert.attack_type, alert.severity,
          alert.ip_address, alert.description, alert.raw_log, alert.timestamp,
        ]);
        await db.query(UPSERT_AGENT, [
          alert.agent_id, alert._hostname, alert._agentIp, alert._role, alert.severity,
        ]);
      } catch (individualErr) {
        console.error(`⚠️  Individual alert persist failed for ${alert.id}:`, individualErr.message);
      }
    }
  }
  
  // Process remaining alerts if queue is not empty
  if (alertQueue.length > 0) {
    setImmediate(processBatch);
  }
}

/**
 * Build, persist, correlate, and emit a single alert.
 *
 * @param {object} data       — alert fields
 * @param {object} agentMeta  — optional { hostname, agent_ip, role }
 * @returns {object}          — the built alert (synchronous)
 */
function emitAlert(data, agentMeta = {}) {
  const alert = buildAlert({ ...data, ...agentMeta });

  // 1. Persist to DB (non-blocking)
  persistAlert(alert);

  // 2. Campaign correlation (non-blocking, assigns campaign_id in DB)
  try {
    const campaignId = getCorrelator().correlate(alert);
    alert.campaign_id = campaignId;
  } catch (err) {
    console.error('⚠️  Correlation error:', err.message);
  }

  // 3. Emit via Socket.IO
  try {
    const { _hostname, _agentIp, _role, ...payload } = alert;
    getIO().emit('new_alert', payload);
  } catch { /* Socket not ready */ }

  console.log(`🚨 [${alert.severity.toUpperCase()}] [${alert.agent_id}] ${alert.attack_type} — ${alert.description}`);

  return alert;
}

module.exports = { emitAlert, buildAlert, persistAlert, processBatch };

// Graceful shutdown - process remaining alerts
process.on('SIGINT', async () => {
  if (alertQueue.length > 0) {
    console.log(`🔄 Processing ${alertQueue.length} remaining alerts before shutdown...`);
    await processBatch();
  }
});

process.on('SIGTERM', async () => {
  if (alertQueue.length > 0) {
    console.log(`🔄 Processing ${alertQueue.length} remaining alerts before shutdown...`);
    await processBatch();
  }
});
