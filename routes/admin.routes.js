const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/admin.controller');
const { adminProtect, requireRole } = require('../middleware/auth.middleware');

router.use(adminProtect);

// Analytics & Dashboard
router.get('/analytics', ctrl.getAnalytics);

// Users
router.get('/users', ctrl.getUsers);
router.get('/users/:id', ctrl.getUser);
router.put('/users/:id', ctrl.updateUser);
router.delete('/users/:id', requireRole('super_admin'), ctrl.deleteUser);

// Deposits
router.get('/deposits', ctrl.getDeposits);
router.put('/deposits/:id/approve', ctrl.approveDeposit);
router.put('/deposits/:id/reject', ctrl.rejectDeposit);

// Withdrawals
router.get('/withdrawals', ctrl.getWithdrawals);
router.put('/withdrawals/:id/approve', ctrl.approveWithdrawal);
router.put('/withdrawals/:id/reject', ctrl.rejectWithdrawal);

// Reports
router.get('/reports', ctrl.getReports);

// Settings
router.get('/settings', ctrl.getSettings);
router.put('/settings', requireRole('super_admin', 'admin'), ctrl.updateSettings);

// Exchange Rates
router.get('/exchange-rates', ctrl.getExchangeRates);

module.exports = router;
