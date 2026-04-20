'use strict';

/**
 * statsController.js
 *
 * GET /api/stats              — dashboard summary counters
 * GET /api/stats/timeline     — alert frequency bucketed by hour or day
 * GET /api/stats/by-agent     — per-agent counts for a time window
 * GET /api/stats/by-type      — per-attack-type counts
 * GET /api/stats/by-severity  — per-severity counts
 * GET /api/stats/top-ips      — most active attacker IPs
 */

const db = require('../config/db');

// ── Helpers ───────────────────────────────────────────────────────────────────

function safeInt(val, def, min = 0, max = Infinity) {
  const n = parseInt(val, 10);
  if (isNaN(n)) return def;
  return Math.min(Math.max(n, min), max);
}

function intRows(rows, ...keys) {
  return rows.map(r => {
    const out = { ...r };
    for (const k of keys) if (out[k] !== undefined) out[k] = parseInt(out[k], 10);
    return out;
  });
}

// ── GET /api/stats ────────────────────────────────────────────────────────────
async function getStats(req, res) {
  try {
    const [
      alertCount, logCount, blockedCount, openIncidents,
      agentCount, recentRate, campaignCount, byType, bySeverity,
    ] = await Promise.all([
      db.query(`SELECT COUNT(*) AS count FROM alerts`),
      db.query(`SELECT COUNT(*) AS count FROM logs`),
      db.query(`SELECT COUNT(*) AS count FROM blocked_ips WHERE active = TRUE`),
      db.query(`SELECT COUNT(*) AS count FROM incidents WHERE resolved = FALSE`),
      db.query(`SELECT COUNT(*) AS count FROM agent_activity`),
      db.query(`SELECT COUNT(*) AS count FROM alerts WHERE timestamp > NOW() - INTERVAL '60 minutes'`),
      db.query(`SELECT COUNT(*) AS count FROM campaigns WHERE status = 'active'`),
      db.query(`SELECT attack_type, COUNT(*) AS count FROM alerts GROUP BY attack_type ORDER BY count DESC`),
      db.query(`SELECT severity, COUNT(*) AS count FROM alerts GROUP BY severity`),
    ]);

    res.json({
      total_alerts:       parseInt(alertCount.rows[0].count,    10),
      total_logs:         parseInt(logCount.rows[0].count,      10),
      blocked_ips:        parseInt(blockedCount.rows[0].count,  10),
      open_incidents:     parseInt(openIncidents.rows[0].count, 10),
      active_agents:      parseInt(agentCount.rows[0].count,    10),
      alerts_last_hour:   parseInt(recentRate.rows[0].count,    10),
      active_campaigns:   parseInt(campaignCount.rows[0].count, 10),
      alerts_by_type:     intRows(byType.rows,     'count'),
      alerts_by_severity: intRows(bySeverity.rows, 'count'),
    });
  } catch (err) {
    console.error('getStats error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/stats/timeline ───────────────────────────────────────────────────
async function getTimeline(req, res) {
  try {
    const hours  = safeInt(req.query.hours, 24, 1, 720);
    const bucket = req.query.bucket === 'day' ? 'day' : 'hour';
    const { agent_id, attack_type } = req.query;

    // $1 = hours (for interval), $2 = bucket (for date_trunc)
    const params     = [hours, bucket];
    const conditions = [`timestamp > NOW() - ($1 || ' hours')::INTERVAL`];

    if (agent_id) {
      params.push(agent_id);
      conditions.push(`agent_id = $${params.length}`);
    }
    if (attack_type) {
      params.push(attack_type);
      conditions.push(`attack_type = $${params.length}`);
    }

    const result = await db.query(`
      SELECT
        date_trunc($2, timestamp) AS bucket,
        attack_type,
        severity,
        COUNT(*) AS count
      FROM alerts
      WHERE ${conditions.join(' AND ')}
      GROUP BY bucket, attack_type, severity
      ORDER BY bucket ASC
    `, params);

    res.json(intRows(result.rows, 'count'));
  } catch (err) {
    console.error('getTimeline error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/stats/by-agent ───────────────────────────────────────────────────
async function getStatsByAgent(req, res) {
  try {
    const hours = safeInt(req.query.hours, 24, 1, 720);

    const result = await db.query(`
      SELECT
        a.agent_id,
        aa.hostname,
        aa.role,
        aa.ip_address                                    AS host_ip,
        COUNT(*)                                         AS total,
        COUNT(*) FILTER (WHERE a.severity = 'critical') AS critical,
        COUNT(*) FILTER (WHERE a.severity = 'high')     AS high,
        COUNT(*) FILTER (WHERE a.severity = 'medium')   AS medium,
        COUNT(*) FILTER (WHERE a.severity = 'low')      AS low,
        MAX(a.timestamp)                                 AS last_alert
      FROM alerts a
      LEFT JOIN agent_activity aa USING (agent_id)
      WHERE a.timestamp > NOW() - ($1 || ' hours')::INTERVAL
      GROUP BY a.agent_id, aa.hostname, aa.role, aa.ip_address
      ORDER BY total DESC
    `, [hours]);

    res.json(intRows(result.rows, 'total', 'critical', 'high', 'medium', 'low'));
  } catch (err) {
    console.error('getStatsByAgent error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/stats/by-type ────────────────────────────────────────────────────
async function getStatsByType(req, res) {
  try {
    const hours  = safeInt(req.query.hours, 24, 1, 720);
    const params = [hours];
    const conds  = [`timestamp > NOW() - ($1 || ' hours')::INTERVAL`];

    if (req.query.agent_id) {
      params.push(req.query.agent_id);
      conds.push(`agent_id = $${params.length}`);
    }

    const result = await db.query(`
      SELECT
        attack_type,
        COUNT(*)                                              AS total,
        COUNT(*) FILTER (WHERE severity = 'critical')        AS critical,
        COUNT(*) FILTER (WHERE severity = 'high')            AS high,
        COUNT(DISTINCT ip_address)                           AS unique_ips,
        COUNT(DISTINCT agent_id)                             AS affected_agents,
        MAX(timestamp)                                       AS last_seen
      FROM alerts
      WHERE ${conds.join(' AND ')}
      GROUP BY attack_type
      ORDER BY total DESC
    `, params);

    res.json(intRows(result.rows, 'total', 'critical', 'high', 'unique_ips', 'affected_agents'));
  } catch (err) {
    console.error('getStatsByType error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/stats/by-severity ────────────────────────────────────────────────
async function getStatsBySeverity(req, res) {
  try {
    const hours = safeInt(req.query.hours, 24, 1, 720);

    const result = await db.query(`
      SELECT
        severity,
        COUNT(*)                 AS total,
        COUNT(DISTINCT agent_id) AS agents_affected
      FROM alerts
      WHERE timestamp > NOW() - ($1 || ' hours')::INTERVAL
      GROUP BY severity
      ORDER BY CASE severity
        WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END
    `, [hours]);

    res.json(intRows(result.rows, 'total', 'agents_affected'));
  } catch (err) {
    console.error('getStatsBySeverity error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/stats/top-ips ────────────────────────────────────────────────────
async function getTopIps(req, res) {
  try {
    const hours = safeInt(req.query.hours, 24, 1, 720);
    const limit = safeInt(req.query.limit, 10, 1, 100);

    const result = await db.query(`
      SELECT
        ip_address,
        COUNT(*)                                              AS total_alerts,
        COUNT(DISTINCT attack_type)                          AS attack_types,
        COUNT(DISTINCT agent_id)                             AS targets,
        COUNT(*) FILTER (WHERE severity = 'critical')        AS critical,
        MAX(timestamp)                                       AS last_seen,
        EXISTS (
          SELECT 1 FROM blocked_ips b
          WHERE b.ip_address = alerts.ip_address AND b.active = TRUE
        ) AS is_blocked
      FROM alerts
      WHERE ip_address IS NOT NULL
        AND timestamp > NOW() - ($1 || ' hours')::INTERVAL
      GROUP BY ip_address
      ORDER BY total_alerts DESC
      LIMIT $2
    `, [hours, limit]);

    res.json(intRows(result.rows, 'total_alerts', 'attack_types', 'targets', 'critical'));
  } catch (err) {
    console.error('getTopIps error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

module.exports = { getStats, getTimeline, getStatsByAgent, getStatsByType, getStatsBySeverity, getTopIps };
