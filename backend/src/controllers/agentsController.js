/**
 * agentsController.js
 * GET /api/agents        — all agent activity rows
 * GET /api/agents/:id    — single agent detail + recent alerts
 */

'use strict';

const db = require('../config/db');

/**
 * GET /api/agents
 * Returns all rows from agent_activity, sorted by last_seen desc.
 */
async function getAgents(req, res) {
  try {
    const result = await db.query(`
      SELECT
        agent_id,
        hostname,
        ip_address,
        role,
        total_alerts,
        critical_count,
        high_count,
        medium_count,
        low_count,
        first_seen,
        last_seen
      FROM agent_activity
      ORDER BY last_seen DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('getAgents error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

/**
 * GET /api/agents/:id
 * Returns agent metadata + last 50 alerts for that agent.
 */
async function getAgentById(req, res) {
  try {
    const { id } = req.params;

    const [agentResult, alertsResult, typeBreakdown] = await Promise.all([
      db.query(
        `SELECT * FROM agent_activity WHERE agent_id = $1`,
        [id]
      ),
      db.query(
        `SELECT * FROM alerts WHERE agent_id = $1 ORDER BY timestamp DESC LIMIT 50`,
        [id]
      ),
      db.query(
        `SELECT attack_type, COUNT(*) AS count
         FROM alerts WHERE agent_id = $1
         GROUP BY attack_type ORDER BY count DESC`,
        [id]
      ),
    ]);

    if (agentResult.rows.length === 0) {
      return res.status(404).json({ error: `Agent "${id}" not found` });
    }

    res.json({
      agent:          agentResult.rows[0],
      recent_alerts:  alertsResult.rows,
      attack_breakdown: typeBreakdown.rows,
    });
  } catch (err) {
    console.error('getAgentById error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

module.exports = { getAgents, getAgentById };
