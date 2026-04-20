'use strict';

/**
 * campaignCorrelator.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Real-time alert correlation engine.
 *
 * STRATEGY
 * ─────────
 * An alert belongs to an existing campaign if, within the last WINDOW_MS:
 *   • Same ip_address  (attacker IP matches), OR
 *   • Same agent_id + same attack_type  (same host, same attack pattern)
 *
 * If no matching campaign exists, a new one is created.
 * Campaigns are "closed" automatically when no new alert arrives within
 * CLOSE_AFTER_MS of their last alert.
 *
 * CONCURRENCY
 * ────────────
 * All state is in-memory (Map). DB writes are fire-and-forget so they never
 * block the detection pipeline. The in-memory state is the source of truth
 * for real-time; the DB is the source of truth for historical queries.
 *
 * CONFIGURATION (env vars)
 * ─────────────────────────
 *   CAMPAIGN_WINDOW_MIN   Correlation window in minutes  (default: 10)
 *   CAMPAIGN_CLOSE_MIN    Inactivity before closing (min) (default: 15)
 * ─────────────────────────────────────────────────────────────────────────────
 */

const db      = require('../../config/db');
const { getIO } = require('../../websocket/socketServer');

// Lazy-require to avoid circular deps
let _responseEngine = null;
let _riskScorer     = null;
function getResponseEngine() {
  if (!_responseEngine) _responseEngine = require('../response/incidentResponseEngine');
  return _responseEngine;
}
function getRiskScorer() {
  if (!_riskScorer) _riskScorer = require('../ml/riskScorer');
  return _riskScorer;
}

const WINDOW_MS      = parseInt(process.env.CAMPAIGN_WINDOW_MIN  || '10', 10) * 60_000;
const CLOSE_AFTER_MS = parseInt(process.env.CAMPAIGN_CLOSE_MIN   || '15', 10) * 60_000;

// ── In-memory campaign store ──────────────────────────────────────────────────
// Map<campaign_id, CampaignState>
const campaigns = new Map();

// ── Debouncing for DB writes ──────────────────────────────────────────────────
// Prevent excessive DB writes by batching campaign updates
const pendingPersists = new Map(); // campaign_id → timeout
const PERSIST_DEBOUNCE_MS = 2000;  // Wait 2s before persisting updates

// Batch alert linking
const pendingAlertLinks = [];
const ALERT_LINK_BATCH_SIZE = 20;
const ALERT_LINK_TIMEOUT = 1000;
let alertLinkTimer = null;

/**
 * @typedef {object} CampaignState
 * @property {string}   id
 * @property {Date}     startTime
 * @property {Date}     lastAlertTime
 * @property {number}   totalAlerts
 * @property {object}   severityCounts  { critical, high, medium, low }
 * @property {Set}      agents
 * @property {Set}      ips
 * @property {Set}      attackTypes
 * @property {string}   status          'active' | 'closed'
 * @property {NodeJS.Timeout|null} closeTimer
 */

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeId() {
  return `camp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function topSeverity(counts) {
  for (const s of ['critical', 'high', 'medium', 'low']) {
    if (counts[s] > 0) return s;
  }
  return 'low';
}

/** Persist (upsert) a campaign to the DB — debounced */
async function persistCampaign(c, immediate = false) {
  if (immediate) {
    // Immediate persist (for campaign creation or closure)
    await persistCampaignImmediate(c);
    return;
  }
  
  // Debounce updates - only persist after 2s of no changes
  if (pendingPersists.has(c.id)) {
    clearTimeout(pendingPersists.get(c.id));
  }
  
  const timeout = setTimeout(async () => {
    pendingPersists.delete(c.id);
    await persistCampaignImmediate(c);
  }, PERSIST_DEBOUNCE_MS);
  
  pendingPersists.set(c.id, timeout);
}

/** Immediate campaign persist */
async function persistCampaignImmediate(c) {
  try {
    await db.query(`
      INSERT INTO campaigns
        (id, start_time, end_time, total_alerts,
         critical_count, high_count, medium_count, low_count,
         agents, ips, attack_types, top_severity, status, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW())
      ON CONFLICT (id) DO UPDATE SET
        end_time       = EXCLUDED.end_time,
        total_alerts   = EXCLUDED.total_alerts,
        critical_count = EXCLUDED.critical_count,
        high_count     = EXCLUDED.high_count,
        medium_count   = EXCLUDED.medium_count,
        low_count      = EXCLUDED.low_count,
        agents         = EXCLUDED.agents,
        ips            = EXCLUDED.ips,
        attack_types   = EXCLUDED.attack_types,
        top_severity   = EXCLUDED.top_severity,
        status         = EXCLUDED.status,
        updated_at     = NOW()
    `, [
      c.id,
      c.startTime,
      c.lastAlertTime,
      c.totalAlerts,
      c.severityCounts.critical,
      c.severityCounts.high,
      c.severityCounts.medium,
      c.severityCounts.low,
      [...c.agents],
      [...c.ips],
      [...c.attackTypes],
      topSeverity(c.severityCounts),
      c.status,
    ]);
  } catch (err) {
    console.error('⚠️  Campaign persist error:', err.message);
  }
}

/** Link an alert to a campaign in the DB — batched */
async function linkAlertToCampaign(alertId, campaignId) {
  pendingAlertLinks.push({ alertId, campaignId });
  
  // Process batch if full
  if (pendingAlertLinks.length >= ALERT_LINK_BATCH_SIZE) {
    await processAlertLinkBatch();
  } else if (!alertLinkTimer) {
    // Schedule batch processing
    alertLinkTimer = setTimeout(processAlertLinkBatch, ALERT_LINK_TIMEOUT);
  }
}

/** Process batched alert links */
async function processAlertLinkBatch() {
  if (pendingAlertLinks.length === 0) return;
  
  // Clear timer
  if (alertLinkTimer) {
    clearTimeout(alertLinkTimer);
    alertLinkTimer = null;
  }
  
  // Get current batch
  const batch = pendingAlertLinks.splice(0, ALERT_LINK_BATCH_SIZE);
  
  try {
    // Batch update using CASE statement
    const alertIds = batch.map(b => b.alertId);
    const caseStatements = batch.map((b, i) => 
      `WHEN id = $${i * 2 + 1} THEN $${i * 2 + 2}`
    ).join(' ');
    
    const params = batch.flatMap(b => [b.alertId, b.campaignId]);
    
    await db.query(`
      UPDATE alerts 
      SET campaign_id = CASE ${caseStatements} END
      WHERE id = ANY($${params.length + 1})
    `, [...params, alertIds]);
    
  } catch (err) {
    console.error('⚠️  Batch alert link error:', err.message);
    
    // Fallback: individual updates
    for (const { alertId, campaignId } of batch) {
      try {
        await db.query(
          `UPDATE alerts SET campaign_id = $1 WHERE id = $2`,
          [campaignId, alertId]
        );
      } catch (individualErr) {
        console.error(`⚠️  Individual alert link failed for ${alertId}:`, individualErr.message);
      }
    }
  }
  
  // Process remaining if queue not empty
  if (pendingAlertLinks.length > 0) {
    setImmediate(processAlertLinkBatch);
  }
}

/** Emit campaign update via Socket.IO */
function emitCampaignUpdate(c, eventName = 'campaign_update') {
  try {
    getIO().emit(eventName, serializeCampaign(c));
  } catch { /* Socket not ready */ }
}

/** Convert in-memory campaign to wire format */
function serializeCampaign(c) {
  return {
    campaign_id:      c.id,
    start_time:       c.startTime.toISOString(),
    end_time:         c.lastAlertTime.toISOString(),
    total_alerts:     c.totalAlerts,
    severity_counts:  { ...c.severityCounts },
    agents:           [...c.agents],
    ips:              [...c.ips],
    attack_types:     [...c.attackTypes],
    top_severity:     topSeverity(c.severityCounts),
    status:           c.status,
  };
}

// ── Core: correlate a new alert ───────────────────────────────────────────────

/**
 * Correlate an alert into an existing or new campaign.
 * Called by alertEmitter after every alert is built.
 *
 * @param {object} alert  — { id, agent_id, attack_type, ip_address, severity, timestamp }
 * @returns {string}      — campaign_id assigned to this alert
 */
function correlate(alert) {
  const now = new Date(alert.timestamp);
  let matched = null;

  // Search active campaigns for a match within the time window
  for (const [, c] of campaigns) {
    if (c.status !== 'active') continue;
    const age = now - c.lastAlertTime;
    if (age > WINDOW_MS) continue;

    const ipMatch     = alert.ip_address && c.ips.has(alert.ip_address);
    const agentMatch  = c.agents.has(alert.agent_id) && c.attackTypes.has(alert.attack_type);

    if (ipMatch || agentMatch) {
      matched = c;
      break;
    }
  }

  if (matched) {
    // Update existing campaign
    matched.lastAlertTime = now;
    matched.totalAlerts++;
    matched.severityCounts[alert.severity] = (matched.severityCounts[alert.severity] || 0) + 1;
    if (alert.agent_id)    matched.agents.add(alert.agent_id);
    if (alert.ip_address)  matched.ips.add(alert.ip_address);
    matched.attackTypes.add(alert.attack_type);

    // Reset the auto-close timer
    clearTimeout(matched.closeTimer);
    matched.closeTimer = setTimeout(() => closeCampaign(matched.id), CLOSE_AFTER_MS);

    // Debounced DB persist (waits 2s for more updates)
    persistCampaign(matched, false);
    linkAlertToCampaign(alert.id, matched.id);
    emitCampaignUpdate(matched, 'campaign_update');

    // Evaluate thresholds + update risk score (non-blocking, throttled)
    const serialized = serializeCampaign(matched);
    // Only evaluate every 5th alert to reduce load
    if (matched.totalAlerts % 5 === 0) {
      getResponseEngine().evaluate(serialized).catch(() => {});
      getRiskScorer().scoreAndPersist(serialized).catch(() => {});
    }

    return matched.id;
  }

  // Create new campaign
  const c = {
    id:            makeId(),
    startTime:     now,
    lastAlertTime: now,
    totalAlerts:   1,
    severityCounts: { critical: 0, high: 0, medium: 0, low: 0 },
    agents:        new Set(alert.agent_id    ? [alert.agent_id]   : []),
    ips:           new Set(alert.ip_address  ? [alert.ip_address] : []),
    attackTypes:   new Set([alert.attack_type]),
    status:        'active',
    closeTimer:    null,
  };
  c.severityCounts[alert.severity] = 1;
  c.closeTimer = setTimeout(() => closeCampaign(c.id), CLOSE_AFTER_MS);

  campaigns.set(c.id, c);
  // Immediate persist for new campaigns
  persistCampaign(c, true);
  linkAlertToCampaign(alert.id, c.id);
  emitCampaignUpdate(c, 'campaign_new');

  // Evaluate thresholds + initial risk score (non-blocking)
  const serialized = serializeCampaign(c);
  getResponseEngine().evaluate(serialized).catch(() => {});
  getRiskScorer().scoreAndPersist(serialized).catch(() => {});

  return c.id;
}

/** Mark a campaign as closed */
function closeCampaign(campaignId) {
  const c = campaigns.get(campaignId);
  if (!c || c.status === 'closed') return;
  c.status = 'closed';
  clearTimeout(c.closeTimer);
  
  // Flush any pending persist immediately
  if (pendingPersists.has(c.id)) {
    clearTimeout(pendingPersists.get(c.id));
    pendingPersists.delete(c.id);
  }
  
  // Immediate persist for campaign closure
  persistCampaign(c, true);
  emitCampaignUpdate(c, 'campaign_closed');
  console.log(`📁 Campaign closed: ${campaignId} (${c.totalAlerts} alerts)`);
}

/**
 * Retrospective correlation — run on server startup to correlate
 * historical alerts that have no campaign_id yet.
 * Processes alerts in chronological order using the same logic.
 */
async function correlateHistorical() {
  try {
    const { rows } = await db.query(`
      SELECT id, agent_id, attack_type, ip_address, severity, timestamp
      FROM alerts
      WHERE campaign_id IS NULL
      ORDER BY timestamp ASC
      LIMIT 10000
    `);

    if (rows.length === 0) return;
    console.log(`🔄 Correlating ${rows.length} historical alerts…`);

    for (const row of rows) {
      correlate({
        id:          row.id,
        agent_id:    row.agent_id,
        attack_type: row.attack_type,
        ip_address:  row.ip_address,
        severity:    row.severity,
        timestamp:   row.timestamp,
      });
    }

    console.log(`✅ Historical correlation complete — ${campaigns.size} campaigns`);
  } catch (err) {
    console.error('Historical correlation error:', err.message);
  }
}

/** Return all in-memory campaigns as serialized objects */
function getAllCampaigns() {
  return [...campaigns.values()].map(serializeCampaign);
}

module.exports = { correlate, correlateHistorical, getAllCampaigns, serializeCampaign };
