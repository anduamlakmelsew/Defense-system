const router = require('express').Router();
const { getAgents, getAgentById } = require('../controllers/agentsController');

router.get('/',    getAgents);
router.get('/:id', getAgentById);

module.exports = router;
