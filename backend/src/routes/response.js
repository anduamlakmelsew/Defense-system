'use strict';

const router = require('express').Router();
const db     = require('../config/db');
const { requireAuth, requireAdmin } = require('../middlewares/auth');
const { manualTrigger, loadThresholds } = require('../services/response/incidentResponseEngine');

// GET /api/response/thresholds
router.get('/thresholds', requireAuth, async (req, res) => {
  try {
    const { rows } = await db.query(`SELECT * FROM response_thresholds ORDER BY id`);
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT /api/response/thresholds/:id  (admin only)
router.put('/thresholds/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { threshold, enabled } = req.body;
    await db.query(
      `UPDATE response_thresholds SET threshold = COALESCE($1, threshold), enabled = COALESCE($2, enabled) WHERE id = $3`,
      [threshold, enabled, id]
    );
    await loadThresholds(); // reload cache
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/response/reload-thresholds  (admin only)
router.post('/reload-thresholds', requireAuth, requireAdmin, async (req, res) => {
  await loadThresholds();
  res.json({ success: true });
});

// POST /api/response/trigger  (admin only)
router.post('/trigger', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { campaign_id, action } = req.body;
    if (!campaign_id || !action) return res.status(400).json({ error: 'campaign_id and action required' });
    if (!['block_ips', 'create_incident'].includes(action)) {
      return res.status(400).json({ error: 'Invalid action' });
    }
    await manualTrigger(campaign_id, action, req.user.username);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/response/history
router.get('/history', requireAuth, async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT * FROM incident_responses ORDER BY created_at DESC LIMIT 100`
    );
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
