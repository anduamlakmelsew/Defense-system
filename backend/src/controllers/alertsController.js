'use strict';

/**
 * alertsController.js
 *
 * GET   /api/alerts              — filterable, paginated list
 * PATCH /api/alerts/:id/acknowledge
 *
 * Response shape for GET:
 *   { data: Alert[], total: number, limit: number, offset: number }
 */

const db = require('../config/db');

// ── GET /api/alerts ───────────────────────────────────────────────────────────
/**
 * Query params:
 *   agent_id      exact match
 *   attack_type   exact match
 *   severity      exact match  (critical|high|medium|low)
 *   ip_address    exact match
 *   from          ISO 8601 lower bound (inclusive)
 *   to            ISO 8601 upper bound (inclusive)
 *   acknowledged  "true" | "false"
 *   limit         page size, default 50, max 500
 *   offset        skip N rows, default 0
 */
async function getAlerts(req, res) {
  try {
    const {
      agent_id, attack_type, severity, ip_address,
      from, to, acknowledged,
      limit  = '50',
      offset = '0',
    } = req.query;

    const params     = [];
    const conditions = [];

    if (agent_id) {
      params.push(agent_id);
      conditions.push(`agent_id = $${params.length}`);
    }
    if (attack_type) {
      params.push(attack_type);
      conditions.push(`attack_type = $${params.length}`);
    }
    if (severity) {
      params.push(severity);
      conditions.push(`severity = $${params.length}`);
    }
    if (ip_address) {
      params.push(ip_address);
      conditions.push(`ip_address = $${params.length}`);
    }
    if (from) {
      params.push(new Date(from));
      conditions.push(`timestamp >= $${params.length}`);
    }
    if (to) {
      params.push(new Date(to));
      conditions.push(`timestamp <= $${params.length}`);
    }
    if (acknowledged !== undefined) {
      params.push(acknowledged === 'true');
      conditions.push(`acknowledged = $${params.length}`);
    }

    const where      = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const safeLimit  = Math.min(Math.max(parseInt(limit,  10) || 50,  1), 500);
    const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

    // Total count for pagination metadata (reuse same params, no limit/offset yet)
    const countResult = await db.query(
      `SELECT COUNT(*) FROM alerts ${where}`,
      params
    );
    const total = parseInt(countResult.rows[0].count, 10);

    // Fetch the page — push limit/offset AFTER the count query
    const limitIdx  = params.length + 1;
    const offsetIdx = params.length + 2;
    params.push(safeLimit, safeOffset);

    const dataResult = await db.query(
      `SELECT * FROM alerts ${where}
       ORDER BY timestamp DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params
    );

    res.json({
      data:   dataResult.rows,
      total,
      limit:  safeLimit,
      offset: safeOffset,
    });
  } catch (err) {
    console.error('getAlerts error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

// ── PATCH /api/alerts/:id/acknowledge ────────────────────────────────────────
async function acknowledgeAlert(req, res) {
  try {
    const { id } = req.params;
    const result = await db.query(
      `UPDATE alerts SET acknowledged = TRUE WHERE id = $1 RETURNING id`,
      [id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: `Alert "${id}" not found` });
    }
    res.json({ success: true, id });
  } catch (err) {
    console.error('acknowledgeAlert error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/alerts/search ───────────────────────────────────────────────────
/**
 * Full-text search across alerts with advanced filtering
 * 
 * Query params:
 * - q: search query (searches description, attack_type, ip_address)
 * - from/to: date range
 * - severity: filter by severity
 * - agent_id: filter by agent
 * - attack_type: filter by attack type
 * - country: filter by country
 * - min_threat_score: minimum threat score
 * - limit/offset: pagination
 */
async function searchAlerts(req, res) {
  try {
    const {
      q, from, to, severity, agent_id, attack_type, country, min_threat_score,
      limit = '100', offset = '0'
    } = req.query;

    const params = [];
    const conditions = [];

    // Full-text search
    if (q && q.trim().length >= 2) {
      params.push(q.trim());
      conditions.push(`(
        description ILIKE '%' || $${params.length} || '%' OR
        attack_type ILIKE '%' || $${params.length} || '%' OR
        ip_address ILIKE '%' || $${params.length} || '%' OR
        agent_id ILIKE '%' || $${params.length} || '%'
      )`);
    }

    // Date range
    if (from) {
      params.push(new Date(from));
      conditions.push(`timestamp >= $${params.length}`);
    }
    if (to) {
      params.push(new Date(to));
      conditions.push(`timestamp <= $${params.length}`);
    }

    // Filters
    if (severity) {
      params.push(severity);
      conditions.push(`severity = $${params.length}`);
    }
    if (agent_id) {
      params.push(agent_id);
      conditions.push(`agent_id = $${params.length}`);
    }
    if (attack_type) {
      params.push(attack_type);
      conditions.push(`attack_type = $${params.length}`);
    }
    if (country) {
      params.push(country);
      conditions.push(`country = $${params.length}`);
    }
    if (min_threat_score) {
      params.push(parseFloat(min_threat_score));
      conditions.push(`threat_score >= $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 1000);
    const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

    // Get total count
    const countResult = await db.query(
      `SELECT COUNT(*) FROM alerts ${where}`,
      params
    );
    const total = parseInt(countResult.rows[0].count, 10);

    // Get data
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;
    params.push(safeLimit, safeOffset);

    const dataResult = await db.query(`
      SELECT 
        id, agent_id, attack_type, severity, ip_address, description, 
        timestamp, acknowledged, campaign_id, risk_score, country, threat_score
      FROM alerts ${where}
      ORDER BY timestamp DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `, params);

    res.json({
      data: dataResult.rows,
      total,
      limit: safeLimit,
      offset: safeOffset,
      query: q || null
    });

  } catch (error) {
    console.error('Search alerts error:', error.message);
    res.status(500).json({ error: error.message });
  }
}

module.exports = { getAlerts, acknowledgeAlert, searchAlerts };
