const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/user.controller');
const { protect } = require('../middleware/auth.middleware');
const { uploadAvatar } = require('../middleware/upload.middleware');
const { profileValidator } = require('../middleware/validation.middleware');

router.use(protect);
router.get('/profile', ctrl.getProfile);
router.put('/profile', uploadAvatar, profileValidator, ctrl.updateProfile);
router.get('/dashboard', ctrl.getDashboard);

module.exports = router;
