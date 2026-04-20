const router = require('express').Router();
const { getAlerts, acknowledgeAlert, searchAlerts } = require('../controllers/alertsController');
const { getStats } = require('../controllers/statsController');

// GET /api/alerts/stats  — must be registered BEFORE /:id to avoid route conflict
router.get('/stats', getStats);
router.get('/search', searchAlerts);

router.get('/',                  getAlerts);
router.patch('/:id/acknowledge', acknowledgeAlert);

module.exports = router;
