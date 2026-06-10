const { validationResult, body } = require('express-validator');

// ── Handle Validation Errors ───────────────────────────────────────────────────
const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array().map(e => ({ field: e.path, message: e.msg })),
    });
  }
  next();
};

// ── Auth Validators ────────────────────────────────────────────────────────────
const registerValidator = [
  body('full_name').trim().notEmpty().withMessage('Full name is required').isLength({ min: 2, max: 150 }),
  body('email').trim().isEmail().withMessage('Valid email is required').normalizeEmail(),
  body('phone').optional().trim().isLength({ max: 20 }),
  body('password')
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/).withMessage('Password must contain uppercase, lowercase, and number'),
  handleValidation,
];

const loginValidator = [
  body('email').trim().isEmail().withMessage('Valid email required').normalizeEmail(),
  body('password').notEmpty().withMessage('Password required'),
  handleValidation,
];

const changePasswordValidator = [
  body('current_password').notEmpty().withMessage('Current password required'),
  body('new_password')
    .isLength({ min: 8 }).withMessage('New password must be at least 8 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/).withMessage('Password must contain uppercase, lowercase, and number'),
  handleValidation,
];

// ── Deposit Validators ─────────────────────────────────────────────────────────
const depositValidator = [
  body('amount')
    .isFloat({ min: 0.01 }).withMessage('Amount must be a positive number'),
  body('currency').optional().isIn(['USD', 'EUR', 'GBP', 'NGN']).withMessage('Invalid currency'),
  handleValidation,
];

// ── Withdrawal Validators ──────────────────────────────────────────────────────
const withdrawalValidator = [
  body('amount').isFloat({ min: 0.01 }).withMessage('Amount must be a positive number'),
  body('payment_method').isIn(['bank_transfer', 'paypal', 'crypto', 'mobile_money']).withMessage('Invalid payment method'),
  body('account_details').notEmpty().withMessage('Account details required'),
  handleValidation,
];

// ── Profile Validators ─────────────────────────────────────────────────────────
const profileValidator = [
  body('full_name').optional().trim().isLength({ min: 2, max: 150 }),
  body('phone').optional().trim().isLength({ max: 20 }),
  handleValidation,
];

module.exports = {
  registerValidator,
  loginValidator,
  changePasswordValidator,
  depositValidator,
  withdrawalValidator,
  profileValidator,
};
