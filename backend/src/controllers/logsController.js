'use strict';

/**
 * logsController.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles log ingestion from agents and provides log query capabilities.
 * 
 * Endpoints:
 * - POST /api/logs/ingest - Accept logs from agents (single or batch)
 * - GET /api/logs - Query stored logs with filtering
 * - GET /api/logs/search - Full-text search across logs
 * ─────────────────────────────────────────────────────────────────────────────
 */

const db = require('../config/db');
const { analyze } = require('../services/detection/detectionEngine');
const { enrichLog } = require('../services/enrichment/logEnricher');
const { parseLog } = require('../services/parser/logParser');

// ── POST /api/logs/ingest ─────────────────────────────────────────────────────
/**
 * Accept logs from agents. Supports both single log and batch ingestion.
 * 
 * Body formats:
 * Single log: { agent_id, source, raw_log, timestamp?, ip_address? }
 * Batch: { logs: [log1, log2, ...] }
 */
async function ingestLogs(req, res) {
  try {
    let logs = [];
    
    // Handle both single log and batch formats
    if (req.body.logs && Array.isArray(req.body.logs)) {
      logs = req.body.logs;
    } else if (req.body.agent_id && req.body.raw_log) {
      logs = [req.body];
    } else {
      return res.status(400).json({ 
        error: 'Invalid format. Expected single log or { logs: [...] }' 
      });
    }

    if (logs.length === 0) {
      return res.status(400).json({ error: 'No logs provided' });
    }

    if (logs.length > 1000) {
      return res.status(400).json({ error: 'Batch too large. Max 1000 logs per request' });
    }

    const results = {
      ingested: 0,
      alerts_generated: 0,
      errors: []
    };

    // Process each log
    for (const logData of logs) {
      try {
        await processLog(logData, results);
      } catch (error) {
        results.errors.push({
          log: logData,
          error: error.message
        });
      }
    }

    res.json({
      success: true,
      ...results
    });

  } catch (error) {
    console.error('Log ingestion error:', error.message);
    res.status(500).json({ error: error.message });
  }
}

async function processLog(logData, results) {
  // Validate required fields
  if (!logData.agent_id || !logData.raw_log) {
    throw new Error('Missing required fields: agent_id, raw_log');
  }

  // Parse the raw log using the log parser
  const parsedLog = parseLog(logData.source || 'unknown', logData.raw_log);
  if (!parsedLog) {
    throw new Error('Failed to parse log');
  }

  // Normalize log entry with parsed data
  const normalizedLog = {
    agent_id: logData.agent_id,
    source: logData.source || 'unknown',
    raw_log: logData.raw_log,
    ip_address: logData.ip_address || parsedLog.ip || null,
    timestamp: logData.timestamp ? new Date(logData.timestamp) : (parsedLog.timestamp || new Date()),
    // Include parsed log data for detection engine
    ...parsedLog
  };

  // Enrich log with GeoIP and threat intelligence
  const enrichedLog = await enrichLog(normalizedLog);

  // Use debounced query for high-frequency log inserts
  const logKey = `log-insert-${enrichedLog.agent_id}`;
  await db.debouncedQuery(logKey, `
    INSERT INTO logs (agent_id, source, raw_log, ip_address, timestamp, country, threat_score)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
  `, [
    enrichedLog.agent_id,
    enrichedLog.source,
    enrichedLog.raw_log,
    enrichedLog.ip_address,
    enrichedLog.timestamp,
    enrichedLog.country || null,
    enrichedLog.threat_score || 0
  ], 50); // 50ms debounce

  results.ingested++;

  // Run through detection engine with parsed log data
  const alerts = analyze(enrichedLog, enrichedLog.agent_id);
  results.alerts_generated += alerts.length;

  // Log processing for debugging
  if (process.env.NODE_ENV === 'development') {
    console.log(`📝 Processed log from ${enrichedLog.agent_id}: ${enrichedLog.source} - ${alerts.length} alerts`);
  }
}

// ── GET /api/logs ─────────────────────────────────────────────────────────────
/**
 * Query logs with filtering and pagination.
 * 
 * Query params:
 * - agent_id: Filter by agent
 * - source: Filter by log source (auth.log, syslog, etc.)
 * - ip_address: Filter by IP
 * - from/to: Date range
 * - limit/offset: Pagination
 */
async function getLogs(req, res) {
  try {
    const {
      agent_id, source, ip_address, from, to,
      limit = '100', offset = '0'
    } = req.query;

    const params = [];
    const conditions = [];

    if (agent_id) {
      params.push(agent_id);
      conditions.push(`agent_id = $${params.length}`);
    }
    if (source) {
      params.push(source);
      conditions.push(`source = $${params.length}`);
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

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 1000);
    const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

    // Get total count
    const countResult = await db.query(
      `SELECT COUNT(*) FROM logs ${where}`,
      params
    );
    const total = parseInt(countResult.rows[0].count, 10);

    // Get data
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;
    params.push(safeLimit, safeOffset);

    const dataResult = await db.query(`
      SELECT id, agent_id, source, raw_log, ip_address, timestamp, country, threat_score, created_at
      FROM logs ${where}
      ORDER BY timestamp DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `, params);

    res.json({
      data: dataResult.rows,
      total,
      limit: safeLimit,
      offset: safeOffset
    });

  } catch (error) {
    console.error('Get logs error:', error.message);
    res.status(500).json({ error: error.message });
  }
}

// ── GET /api/logs/search ──────────────────────────────────────────────────────
/**
 * Full-text search across logs
 */
async function searchLogs(req, res) {
  try {
    const { q, from, to, limit = '100', offset = '0' } = req.query;

    if (!q || q.trim().length < 2) {
      return res.status(400).json({ error: 'Search query must be at least 2 characters' });
    }

    const params = [q.trim()];
    const conditions = [`raw_log ILIKE '%' || $1 || '%'`];

    if (from) {
      params.push(new Date(from));
      conditions.push(`timestamp >= $${params.length}`);
    }
    if (to) {
      params.push(new Date(to));
      conditions.push(`timestamp <= $${params.length}`);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 1000);
    const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

    // Get total count
    const countResult = await db.query(
      `SELECT COUNT(*) FROM logs ${where}`,
      params
    );
    const total = parseInt(countResult.rows[0].count, 10);

    // Get data with highlighting
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;
    params.push(safeLimit, safeOffset);

    const dataResult = await db.query(`
      SELECT 
        id, agent_id, source, raw_log, ip_address, timestamp, country, threat_score,
        ts_headline('english', raw_log, plainto_tsquery($1)) as highlighted_log
      FROM logs ${where}
      ORDER BY timestamp DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `, params);

    res.json({
      data: dataResult.rows,
      total,
      limit: safeLimit,
      offset: safeOffset,
      query: q
    });

  } catch (error) {
    console.error('Search logs error:', error.message);
    res.status(500).json({ error: error.message });
  }
}

module.exports = {
  ingestLogs,
  getLogs,
  searchLogs
};