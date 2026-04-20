'use strict';

const router = require('express').Router();
const { login, me, listUsers, createUser, deleteUser, authHealth } = require('../controllers/authController');
const { requireAuth, requireAdmin } = require('../middlewares/auth');

router.post('/login',        login);
router.get('/health',        authHealth);
router.get('/me',            requireAuth, me);
router.get('/users',         requireAuth, requireAdmin, listUsers);
router.post('/users',        requireAuth, requireAdmin, createUser);
router.delete('/users/:id',  requireAuth, requireAdmin, deleteUser);

module.exports = router;
