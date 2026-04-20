const router = require('express').Router();
const {
  getStats,
  getTimeline,
  getStatsByAgent,
  getStatsByType,
  getStatsBySeverity,
  getTopIps,
} = require('../controllers/statsController');

router.get('/',             getStats);
router.get('/timeline',     getTimeline);
router.get('/by-agent',     getStatsByAgent);
router.get('/by-type',      getStatsByType);
router.get('/by-severity',  getStatsBySeverity);
router.get('/top-ips',      getTopIps);

module.exports = router;
