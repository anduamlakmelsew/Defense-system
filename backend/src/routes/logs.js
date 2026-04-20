const router = require('express').Router();
const { ingestLogs, getLogs, searchLogs } = require('../controllers/logsController');

router.post('/ingest', ingestLogs);
router.get('/', getLogs);
router.get('/search', searchLogs);

module.exports = router;
