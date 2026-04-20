'use strict';

const router = require('express').Router();
const { requireAuth } = require('../middlewares/auth');
const { exportCampaigns, exportAlerts, exportAgentTrends } = require('../services/export/csvExporter');

router.get('/campaigns',    requireAuth, exportCampaigns);
router.get('/alerts',       requireAuth, exportAlerts);
router.get('/agent-trends', requireAuth, exportAgentTrends);

module.exports = router;
