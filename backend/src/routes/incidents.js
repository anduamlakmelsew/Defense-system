const router = require('express').Router();
const { 
  getIncidents, 
  createIncident, 
  getIncident, 
  updateIncident, 
  deleteIncident, 
  resolveIncident 
} = require('../controllers/incidentsController');

router.get('/', getIncidents);
router.post('/', createIncident);
router.get('/:id', getIncident);
router.patch('/:id', updateIncident);
router.delete('/:id', deleteIncident);
router.patch('/:id/resolve', resolveIncident); // Legacy endpoint

module.exports = router;
