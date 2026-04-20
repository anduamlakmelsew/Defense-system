'use strict';

/**
 * campaignsController.js
 *
 * GET /api/campaigns          — all campaigns (filterable, paginated)
 * GET /api/campaigns/:id      — single campaign + its alerts
 * GET /api/campaigns/:id/alerts
 */

const db = require('../config/db');

function safeInt(val, def, min = 0, max = Infinity) {
  const n = parseInt(val, 10);
  if (isNaN(n)) return def;
  return Math.min(Math.max(n, min), max);
}

// ── GET /api/campaigns ────────────────────────────────────────────────────────
/**
 * Query params:
 *   status      'active' | 'closed'
 *   agent_id    filter campaigns involving this agent
 *   severity    filter by top_severity
 *   from        ISO date lower bound on start_time
 *   to          ISO date upper bound on start_time
 *   limit       default 50, max 200
 *   offset      default 0
 *
 * Response:
 *   { data: Campaign[], total: number, limit: number, offset: number }
 */
async function getCampaigns(req, res) {
  try {
    const { status, agent_id, severity, from, to, limit = '50', offset = '0' } = req.query;

    const params     = [];
    const conditions = [];

    if (status) {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }
    if (severity) {
      params.push(severity);
      conditions.push(`top_severity = $${params.length}`);
    }
    if (agent_id) {
      params.push(agent_id);
      conditions.push(`$${params.length} = ANY(agents)`);
    }
    if (from) {
      params.push(new Date(from));
      conditions.push(`start_time >= $${params.length}`);
    }
    if (to) {
      params.push(new Date(to));
      conditions.push(`start_time <= $${params.length}`);
    }

    const where      = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const safeLimit  = Math.min(Math.max(parseInt(limit,  10) || 50,  1), 200);
    const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

    const countResult = await db.query(
      `SELECT COUNT(*) FROM campaigns ${where}`, params
    );
    const total = parseInt(countResult.rows[0].count, 10);

    const limitIdx  = params.length + 1;
    const offsetIdx = params.length + 2;
    params.push(safeLimit, safeOffset);

    const dataResult = await db.query(`
      SELECT
        id            AS campaign_id,
        start_time,
        end_time,
        total_alerts,
        critical_count,
        high_count,
        medium_count,
        low_count,
        agents,
        ips,
        attack_types,
        top_severity,
        status,
        updated_at
      FROM campaigns ${where}
      ORDER BY start_time DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `, params);

    // Shape each row into the documented API format
    const data = dataResult.rows.map(r => ({
      campaign_id:    r.campaign_id,
      start_time:     r.start_time,
      end_time:       r.end_time,
      total_alerts:   parseInt(r.total_alerts),
      severity_counts: {
        critical: parseInt(r.critical_count),
        high:     parseInt(r.high_count),
        medium:   parseInt(r.medium_count),
        low:      parseInt(r.low_count),
      },
      agents:       r.agents,
      ips:          r.ips,
      attack_types: r.attack_types,
      top_severity: r.top_severity,
      status:       r.status,
      updated_at:   r.updated_at,
    }));

    res.json({ data, total, limit: safeLimit, offset: safeOffset });
  } catch (err) {
    console.error('getCampaigns error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/campaigns/:id ────────────────────────────────────────────────────
async function getCampaignById(req, res) {
  try {
    const { id } = req.params;

    const [campResult, alertsResult] = await Promise.all([
      db.query(`
        SELECT
          id AS campaign_id, start_time, end_time, total_alerts,
          critical_count, high_count, medium_count, low_count,
          agents, ips, attack_types, top_severity, status, updated_at
        FROM campaigns WHERE id = $1
      `, [id]),
      db.query(`
        SELECT * FROM alerts WHERE campaign_id = $1
        ORDER BY timestamp DESC LIMIT 200
      `, [id]),
    ]);

    if (campResult.rows.length === 0) {
      return res.status(404).json({ error: `Campaign "${id}" not found` });
    }

    const r = campResult.rows[0];
    res.json({
      campaign: {
        campaign_id:    r.campaign_id,
        start_time:     r.start_time,
        end_time:       r.end_time,
        total_alerts:   parseInt(r.total_alerts),
        severity_counts: {
          critical: parseInt(r.critical_count),
          high:     parseInt(r.high_count),
          medium:   parseInt(r.medium_count),
          low:      parseInt(r.low_count),
        },
        agents:       r.agents,
        ips:          r.ips,
        attack_types: r.attack_types,
        top_severity: r.top_severity,
        status:       r.status,
        updated_at:   r.updated_at,
      },
      alerts: alertsResult.rows,
    });
  } catch (err) {
    console.error('getCampaignById error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/campaigns/stats ──────────────────────────────────────────────────
async function getCampaignStats(req, res) {
  try {
    const [totals, bySeverity, byStatus, recent] = await Promise.all([
      db.query(`SELECT COUNT(*) AS total, SUM(total_alerts) AS total_alerts FROM campaigns`),
      db.query(`
        SELECT top_severity, COUNT(*) AS count
        FROM campaigns GROUP BY top_severity
        ORDER BY CASE top_severity WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END
      `),
      db.query(`SELECT status, COUNT(*) AS count FROM campaigns GROUP BY status`),
      db.query(`
        SELECT id AS campaign_id, start_time, end_time, total_alerts, top_severity, status
        FROM campaigns ORDER BY start_time DESC LIMIT 5
      `),
    ]);

    res.json({
      total_campaigns:  parseInt(totals.rows[0].total),
      total_alerts:     parseInt(totals.rows[0].total_alerts || 0),
      by_severity:      bySeverity.rows.map(r => ({ ...r, count: parseInt(r.count) })),
      by_status:        byStatus.rows.map(r => ({ ...r, count: parseInt(r.count) })),
      recent_campaigns: recent.rows,
    });
  } catch (err) {
    console.error('getCampaignStats error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

module.exports = { getCampaigns, getCampaignById, getCampaignStats };
