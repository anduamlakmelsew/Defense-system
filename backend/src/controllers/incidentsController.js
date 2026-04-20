'use strict';

/**
 * incidentsController.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Incident management endpoints for the SIEM platform.
 * 
 * Endpoints:
 * - GET /api/incidents - List incidents with filtering
 * - POST /api/incidents - Create new incident
 * - GET /api/incidents/:id - Get incident details
 * - PATCH /api/incidents/:id - Update incident
 * - DELETE /api/incidents/:id - Delete incident (admin only)
 * ─────────────────────────────────────────────────────────────────────────────
 */

const db = require('../config/db');
const { getIO } = require('../websocket/socketServer');

// ── GET /api/incidents ────────────────────────────────────────────────────────
/**
 * List incidents with filtering and pagination
 * 
 * Query params:
 * - status: open, investigating, resolved, closed
 * - severity: low, medium, high, critical
 * - assigned_to: username
 * - campaign_id: filter by campaign
 * - from/to: date range
 * - limit/offset: pagination
 */
async function getIncidents(req, res) {
  try {
    const {
      status, severity, assigned_to, campaign_id, from, to,
      limit = '50', offset = '0'
    } = req.query;

    const params = [];
    const conditions = [];

    if (status) {
      params.push(status);
      conditions.push(`i.status = $${params.length}`);
    }
    if (severity) {
      params.push(severity);
      conditions.push(`i.severity = $${params.length}`);
    }
    if (assigned_to) {
      params.push(assigned_to);
      conditions.push(`i.assigned_to = $${params.length}`);
    }
    if (campaign_id) {
      params.push(campaign_id);
      conditions.push(`i.campaign_id = $${params.length}`);
    }
    if (from) {
      params.push(new Date(from));
      conditions.push(`i.created_at >= $${params.length}`);
    }
    if (to) {
      params.push(new Date(to));
      conditions.push(`i.created_at <= $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
    const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

    // Get total count
    const countResult = await db.query(
      `SELECT COUNT(*) FROM incidents i ${where}`,
      params
    );
    const total = parseInt(countResult.rows[0].count, 10);

    // Get data with campaign info
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;
    params.push(safeLimit, safeOffset);

    const dataResult = await db.query(`
      SELECT 
        i.id, i.campaign_id, i.status, i.severity, i.assigned_to,
        i.title, i.description, i.notes, i.resolved,
        i.created_at, i.updated_at, i.resolved_at,
        c.total_alerts, c.top_severity as campaign_severity,
        c.agents, c.ips, c.attack_types
      FROM incidents i
      LEFT JOIN campaigns c ON i.campaign_id = c.id
      ${where}
      ORDER BY i.created_at DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `, params);

    res.json({
      data: dataResult.rows,
      total,
      limit: safeLimit,
      offset: safeOffset
    });

  } catch (error) {
    console.error('Get incidents error:', error.message);
    res.status(500).json({ error: error.message });
  }
}

// ── POST /api/incidents ───────────────────────────────────────────────────────
/**
 * Create new incident
 * 
 * Body: {
 *   campaign_id?: string,
 *   title: string,
 *   description?: string,
 *   severity: 'low'|'medium'|'high'|'critical',
 *   assigned_to?: string
 * }
 */
async function createIncident(req, res) {
  try {
    const { campaign_id, title, description, severity = 'medium', assigned_to } = req.body;

    if (!title || title.trim().length === 0) {
      return res.status(400).json({ error: 'Title is required' });
    }

    if (!['low', 'medium', 'high', 'critical'].includes(severity)) {
      return res.status(400).json({ error: 'Invalid severity level' });
    }

    // Validate campaign exists if provided
    if (campaign_id) {
      const campaignCheck = await db.query(
        'SELECT id FROM campaigns WHERE id = $1',
        [campaign_id]
      );
      if (campaignCheck.rows.length === 0) {
        return res.status(400).json({ error: 'Campaign not found' });
      }
    }

    const result = await db.query(`
      INSERT INTO incidents (campaign_id, title, description, severity, assigned_to)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `, [campaign_id, title.trim(), description?.trim(), severity, assigned_to?.trim()]);

    const incident = result.rows[0];

    // Emit real-time update
    getIO().emit('incident_created', incident);

    res.status(201).json(incident);

  } catch (error) {
    console.error('Create incident error:', error.message);
    res.status(500).json({ error: error.message });
  }
}

// ── GET /api/incidents/:id ────────────────────────────────────────────────────
/**
 * Get incident details with related campaign and alerts
 */
async function getIncident(req, res) {
  try {
    const { id } = req.params;

    const result = await db.query(`
      SELECT 
        i.*,
        c.total_alerts, c.top_severity as campaign_severity,
        c.agents, c.ips, c.attack_types, c.start_time as campaign_start,
        c.status as campaign_status
      FROM incidents i
      LEFT JOIN campaigns c ON i.campaign_id = c.id
      WHERE i.id = $1
    `, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Incident not found' });
    }

    const incident = result.rows[0];

    // Get related alerts if campaign exists
    if (incident.campaign_id) {
      const alertsResult = await db.query(`
        SELECT id, attack_type, severity, ip_address, description, timestamp
        FROM alerts 
        WHERE campaign_id = $1 
        ORDER BY timestamp DESC
        LIMIT 50
      `, [incident.campaign_id]);
      
      incident.related_alerts = alertsResult.rows;
    }

    res.json(incident);

  } catch (error) {
    console.error('Get incident error:', error.message);
    res.status(500).json({ error: error.message });
  }
}

// ── PATCH /api/incidents/:id ──────────────────────────────────────────────────
/**
 * Update incident
 * 
 * Body: {
 *   status?: 'open'|'investigating'|'resolved'|'closed',
 *   severity?: 'low'|'medium'|'high'|'critical',
 *   assigned_to?: string,
 *   title?: string,
 *   description?: string,
 *   notes?: string
 * }
 */
async function updateIncident(req, res) {
  try {
    const { id } = req.params;
    const { status, severity, assigned_to, title, description, notes } = req.body;

    const updates = [];
    const params = [id];

    if (status !== undefined) {
      if (!['open', 'investigating', 'resolved', 'closed'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
      }
      params.push(status);
      updates.push(`status = $${params.length}`);
      
      // Set resolved flag and timestamp
      if (status === 'resolved' || status === 'closed') {
        updates.push(`resolved = TRUE`);
        updates.push(`resolved_at = NOW()`);
      } else {
        updates.push(`resolved = FALSE`);
        updates.push(`resolved_at = NULL`);
      }
    }

    if (severity !== undefined) {
      if (!['low', 'medium', 'high', 'critical'].includes(severity)) {
        return res.status(400).json({ error: 'Invalid severity' });
      }
      params.push(severity);
      updates.push(`severity = $${params.length}`);
    }

    if (assigned_to !== undefined) {
      params.push(assigned_to?.trim() || null);
      updates.push(`assigned_to = $${params.length}`);
    }

    if (title !== undefined) {
      if (!title.trim()) {
        return res.status(400).json({ error: 'Title cannot be empty' });
      }
      params.push(title.trim());
      updates.push(`title = $${params.length}`);
    }

    if (description !== undefined) {
      params.push(description?.trim() || null);
      updates.push(`description = $${params.length}`);
    }

    if (notes !== undefined) {
      params.push(notes?.trim() || null);
      updates.push(`notes = $${params.length}`);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    updates.push('updated_at = NOW()');

    const result = await db.query(`
      UPDATE incidents 
      SET ${updates.join(', ')}
      WHERE id = $1
      RETURNING *
    `, params);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Incident not found' });
    }

    const incident = result.rows[0];

    // Emit real-time update
    getIO().emit('incident_updated', incident);

    res.json(incident);

  } catch (error) {
    console.error('Update incident error:', error.message);
    res.status(500).json({ error: error.message });
  }
}

// ── DELETE /api/incidents/:id ─────────────────────────────────────────────────
/**
 * Delete incident (admin only)
 */
async function deleteIncident(req, res) {
  try {
    const { id } = req.params;

    const result = await db.query(
      'DELETE FROM incidents WHERE id = $1 RETURNING id',
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Incident not found' });
    }

    // Emit real-time update
    getIO().emit('incident_deleted', { id: parseInt(id, 10) });

    res.json({ success: true, id: parseInt(id, 10) });

  } catch (error) {
    console.error('Delete incident error:', error.message);
    res.status(500).json({ error: error.message });
  }
}

// Legacy function for backward compatibility
async function resolveIncident(req, res) {
  try {
    const { id } = req.params;
    const result = await db.query(
      `UPDATE incidents SET status = 'resolved', resolved = TRUE, resolved_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Incident not found' });
    
    const incident = result.rows[0];
    getIO().emit('incident_updated', incident);
    
    res.json({ success: true, incident });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  getIncidents,
  createIncident,
  getIncident,
  updateIncident,
  deleteIncident,
  resolveIncident
};