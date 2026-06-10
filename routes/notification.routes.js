const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/transaction.controller');
const { protect } = require('../middleware/auth.middleware');

router.use(protect);
router.get('/', ctrl.getNotifications);
router.put('/:id/read', ctrl.markNotificationRead);

module.exports = router;
