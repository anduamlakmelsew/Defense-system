const router = require('express').Router();
const { getBlockedIps, addBlockedIp, unblockIp } = require('../controllers/blockedIpsController');

router.get('/', getBlockedIps);
router.post('/', addBlockedIp);
router.delete('/:id', unblockIp);

module.exports = router;
