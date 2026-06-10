const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/withdrawal.controller');
const { protect } = require('../middleware/auth.middleware');
const { withdrawalValidator } = require('../middleware/validation.middleware');

router.use(protect);
router.post('/', withdrawalValidator, ctrl.createWithdrawal);
router.get('/', ctrl.getWithdrawals);
router.get('/:id', ctrl.getWithdrawal);

module.exports = router;
