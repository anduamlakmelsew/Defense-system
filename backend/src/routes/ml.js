'use strict';

const router = require('express').Router();
const { requireAuth } = require('../middlewares/auth');
const { getRiskScores } = require('../services/ml/riskScorer');

router.get('/risk', requireAuth, getRiskScores);

module.exports = router;
