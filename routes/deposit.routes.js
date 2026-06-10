// deposit.routes.js
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/deposit.controller');
const { protect } = require('../middleware/auth.middleware');
const { uploadProof } = require('../middleware/upload.middleware');
const { depositValidator } = require('../middleware/validation.middleware');

router.use(protect);
router.post('/', uploadProof, depositValidator, ctrl.createDeposit);
router.get('/', ctrl.getDeposits);
router.get('/:id', ctrl.getDeposit);

module.exports = router;
