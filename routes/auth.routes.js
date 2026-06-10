// auth.routes.js
const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/auth.controller');
const { protect } = require('../middleware/auth.middleware');
const { registerValidator, loginValidator, changePasswordValidator } = require('../middleware/validation.middleware');

router.post('/register', registerValidator, ctrl.register);
router.post('/login', loginValidator, ctrl.login);
router.post('/admin/login', loginValidator, ctrl.adminLogin);
router.post('/logout', (req, res) => res.json({ success: true, message: 'Logged out.' }));
router.post('/forgot-password', ctrl.forgotPassword);
router.post('/reset-password', ctrl.resetPassword);
router.post('/change-password', protect, changePasswordValidator, ctrl.changePassword);

module.exports = router;
