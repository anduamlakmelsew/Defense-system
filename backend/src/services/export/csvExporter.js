'use strict';

/**
 * csvExporter.js
 * Generates CSV exports for campaigns and agent trends.
 * Pure Node.js — no external library required.
 */

const db = require('../../config/db');

function escapeCell(val) {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildCsv(headers, rows) {
  const lines = [headers.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map(h => escapeCell(row[h])).join(','));
  }
  return lines.join('\r\n');
}

// ── GET /api/export/campaigns ─────────────────────────────────────────────────
async function exportCampaigns(req, res) {
  try {
    const { from, to, status, severity } = req.query;
    const params = [];
    const conds  = [];

    if (from)     { params.push(new Date(from)); conds.push(`start_time >= $${params.length}`); }
    if (to)       { params.push(new Date(to));   conds.push(`start_time <= $${params.length}`); }
    if (status)   { params.push(status);         conds.push(`status = $${params.length}`); }
    if (severity) { params.push(severity);       conds.push(`top_severity = $${params.length}`); }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const { rows } = await db.query(`
      SELECT id, start_time, end_time, total_alerts,
             critical_count, high_count, medium_count, low_count,
             array_to_string(agents, '|') AS agents,
             array_to_string(ips, '|')    AS ips,
             array_to_string(attack_types, '|') AS attack_types,
             top_severity, status, risk_score
      FROM campaigns ${where}
      ORDER BY start_time DESC
    `, params);

    const headers = [
      'id','start_time','end_time','total_alerts',
      'critical_count','high_count','medium_count','low_count',
      'agents','ips','attack_types','top_severity','status','risk_score',
    ];

    const csv = buildCsv(headers, rows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="campaigns-${Date.now()}.csv"`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/export/alerts ────────────────────────────────────────────────────
async function exportAlerts(req, res) {
  try {
    const { from, to, agent_id, attack_type, severity, campaign_id } = req.query;
    const params = [];
    const conds  = [];

    if (from)        { params.push(new Date(from)); conds.push(`timestamp >= $${params.length}`); }
    if (to)          { params.push(new Date(to));   conds.push(`timestamp <= $${params.length}`); }
    if (agent_id)    { params.push(agent_id);       conds.push(`agent_id = $${params.length}`); }
    if (attack_type) { params.push(attack_type);    conds.push(`attack_type = $${params.length}`); }
    if (severity)    { params.push(severity);       conds.push(`severity = $${params.length}`); }
    if (campaign_id) { params.push(campaign_id);    conds.push(`campaign_id = $${params.length}`); }

    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';

    const { rows } = await db.query(`
      SELECT id, agent_id, attack_type, severity, ip_address,
             description, timestamp, acknowledged, campaign_id, risk_score
      FROM alerts ${where}
      ORDER BY timestamp DESC
      LIMIT 10000
    `, params);

    // Redact raw_log and full IPs for analyst role
    const isAdmin = req.user?.role === 'admin';
    const data = rows.map(r => ({
      ...r,
      ip_address: isAdmin ? r.ip_address : maskIp(r.ip_address),
    }));

    const headers = [
      'id','agent_id','attack_type','severity','ip_address',
      'description','timestamp','acknowledged','campaign_id','risk_score',
    ];

    const csv = buildCsv(headers, data);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="alerts-${Date.now()}.csv"`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// ── GET /api/export/agent-trends ──────────────────────────────────────────────
async function exportAgentTrends(req, res) {
  try {
    const hours = Math.min(parseInt(req.query.hours || '24', 10), 720);

    const { rows } = await db.query(`
      SELECT
        a.agent_id,
        aa.hostname,
        aa.role,
        date_trunc('hour', a.timestamp) AS hour,
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE a.severity = 'critical') AS critical,
        COUNT(*) FILTER (WHERE a.severity = 'high')     AS high,
        COUNT(*) FILTER (WHERE a.severity = 'medium')   AS medium,
        COUNT(*) FILTER (WHERE a.severity = 'low')      AS low
      FROM alerts a
      LEFT JOIN agent_activity aa USING (agent_id)
      WHERE a.timestamp > NOW() - ($1 || ' hours')::INTERVAL
      GROUP BY a.agent_id, aa.hostname, aa.role, hour
      ORDER BY a.agent_id, hour
    `, [hours]);

    const headers = ['agent_id','hostname','role','hour','total','critical','high','medium','low'];
    const csv = buildCsv(headers, rows);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="agent-trends-${Date.now()}.csv"`);
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

function maskIp(ip) {
  if (!ip) return ip;
  const parts = ip.split('.');
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  return ip;
}

module.exports = { exportCampaigns, exportAlerts, exportAgentTrends };
