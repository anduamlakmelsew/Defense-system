'use strict';

/**
 * incidentResponseEngine.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Automated incident response triggered when campaigns cross configurable
 * thresholds. Called by campaignCorrelator on every campaign update.
 *
 * Actions:
 *   block_ips       — insert all campaign IPs into blocked_ips
 *   create_incident — create an incident record in the DB
 *   emit_alert      — emit a high-priority Socket.IO event to the dashboard
 *
 * Thresholds are loaded from the response_thresholds table at startup and
 * cached in memory. Admin can reload via POST /api/response/reload-thresholds.
 * ─────────────────────────────────────────────────────────────────────────────
 */

const db       = require('../../config/db');
const { getIO } = require('../../websocket/socketServer');

// In-memory threshold cache
let thresholds = [];

// Track which campaigns have already triggered each threshold (avoid re-firing)
// Map<campaign_id, Set<threshold_name>>
const fired = new Map();

// ── Load thresholds from DB ───────────────────────────────────────────────────

async function loadThresholds() {
  try {
    const { rows } = await db.query(
      `SELECT name, condition, threshold, action FROM response_thresholds WHERE enabled = TRUE`
    );
    thresholds = rows;
    console.log(`🔧 Loaded ${thresholds.length} response thresholds`);
  } catch (err) {
    console.error('Failed to load thresholds:', err.message);
  }
}

// ── Evaluate a campaign against all thresholds ────────────────────────────────

/**
 * @param {object} campaign — serialized campaign from correlator
 */
async function evaluate(campaign) {
  if (!thresholds.length) return;

  const sc = campaign.severity_counts || {};
  const values = {
    critical_count: sc.critical || 0,
    high_count:     sc.high     || 0,
    medium_count:   sc.medium   || 0,
    total_alerts:   campaign.total_alerts || 0,
  };

  if (!fired.has(campaign.campaign_id)) fired.set(campaign.campaign_id, new Set());
  const alreadyFired = fired.get(campaign.campaign_id);

  for (const t of thresholds) {
    const key = t.name;
    if (alreadyFired.has(key)) continue;
    if ((values[t.condition] || 0) < t.threshold) continue;

    // Threshold crossed — execute action
    alreadyFired.add(key);
    console.log(`⚡ Response triggered: [${t.name}] → ${t.action} for campaign ${campaign.campaign_id}`);

    await executeAction(t.action, campaign, t.name);
  }
}

async function executeAction(action, campaign, triggerName) {
  try {
    // 1. Log the response
    await db.query(`
      INSERT INTO incident_responses (campaign_id, trigger_type, action, details)
      VALUES ($1, $2, $3, $4)
    `, [
      campaign.campaign_id,
      triggerName,
      action,
      JSON.stringify({ campaign_id: campaign.campaign_id, ips: campaign.ips, agents: campaign.agents }),
    ]);

    // 2. Mark campaign as having triggered auto-response
    await db.query(
      `UPDATE campaigns SET auto_response = TRUE WHERE id = $1`,
      [campaign.campaign_id]
    );

    // 3. Execute the specific action
    if (action === 'block_ips') {
      await blockCampaignIps(campaign);
    } else if (action === 'create_incident') {
      await createIncident(campaign, triggerName);
    }

    // 4. Always emit a response event to the dashboard
    try {
      getIO().emit('incident_response', {
        campaign_id:  campaign.campaign_id,
        trigger:      triggerName,
        action,
        ips:          campaign.ips,
        agents:       campaign.agents,
        timestamp:    new Date().toISOString(),
      });
    } catch { /* Socket not ready */ }

  } catch (err) {
    console.error(`Response action error [${action}]:`, err.message);
  }
}

async function blockCampaignIps(campaign) {
  const ips = (campaign.ips || []).filter(Boolean);
  if (ips.length === 0) return;
  
  try {
    // Batch insert all IPs at once
    const values = ips.map((_, i) => 
      `($${i * 3 + 1}, $${i * 3 + 2}, $${i * 3 + 3})`
    ).join(', ');
    
    const params = ips.flatMap(ip => [
      ip,
      `Auto-blocked: campaign ${campaign.campaign_id} (${campaign.top_severity})`,
      'auto'
    ]);
    
    await db.query(`
      INSERT INTO blocked_ips (ip_address, reason, blocked_by)
      VALUES ${values}
      ON CONFLICT (ip_address) DO UPDATE SET 
        active = TRUE, 
        reason = EXCLUDED.reason, 
        blocked_at = NOW(),
        block_count = blocked_ips.block_count + 1
    `, params);
    
    console.log(`🚫 Auto-blocked ${ips.length} IPs from campaign ${campaign.campaign_id}`);
    try { getIO().emit('ip_blocked', { ips, campaign_id: campaign.campaign_id }); } catch {}
    
  } catch (err) {
    console.error(`⚠️  Block IPs error:`, err.message);
  }
}

async function createIncident(campaign, triggerName) {
  try {
    await db.query(`
      INSERT INTO incidents (campaign_id, agent_id, attack_type, ip_address, description, response_action, severity, title)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [
      campaign.campaign_id,
      (campaign.agents || [])[0] || 'unknown',
      (campaign.attack_types || [])[0] || 'unknown',
      (campaign.ips || [])[0] || null,
      `Auto-incident: campaign ${campaign.campaign_id} triggered threshold "${triggerName}" ` +
        `(${campaign.total_alerts} alerts, top severity: ${campaign.top_severity})`,
      'auto_response',
      campaign.top_severity || 'medium',
      `Campaign ${campaign.campaign_id} - ${triggerName}`
    ]);
    console.log(`📋 Created incident for campaign ${campaign.campaign_id}`);
  } catch (err) {
    console.error(`⚠️  Create incident error:`, err.message);
  }
}

// ── Manual trigger (admin only) ───────────────────────────────────────────────

async function manualTrigger(campaignId, action, triggeredBy) {
  const { rows } = await db.query(
    `SELECT id AS campaign_id, agents, ips, attack_types, top_severity, total_alerts,
            critical_count, high_count, medium_count, low_count
     FROM campaigns WHERE id = $1`,
    [campaignId]
  );
  if (!rows.length) throw new Error(`Campaign ${campaignId} not found`);

  const campaign = {
    ...rows[0],
    severity_counts: {
      critical: rows[0].critical_count,
      high:     rows[0].high_count,
      medium:   rows[0].medium_count,
      low:      rows[0].low_count,
    },
  };

  await db.query(`
    INSERT INTO incident_responses (campaign_id, trigger_type, action, details, triggered_by)
    VALUES ($1, 'manual', $2, $3, $4)
  `, [campaignId, action, JSON.stringify({ campaign_id: campaignId }), triggeredBy]);

  if (action === 'block_ips')       await blockCampaignIps(campaign);
  if (action === 'create_incident') await createIncident(campaign, 'manual');

  try {
    getIO().emit('incident_response', {
      campaign_id: campaignId, trigger: 'manual', action,
      ips: campaign.ips, agents: campaign.agents, timestamp: new Date().toISOString(),
    });
  } catch {}
}

module.exports = { loadThresholds, evaluate, manualTrigger };
