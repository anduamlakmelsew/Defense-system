const router = require('express').Router();
const { getCampaigns, getCampaignById, getCampaignStats } = require('../controllers/campaignsController');

router.get('/stats', getCampaignStats);   // before /:id
router.get('/',      getCampaigns);
router.get('/:id',   getCampaignById);

module.exports = router;
