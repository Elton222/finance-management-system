const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/database');
const { generateAccountNumber, generateResetToken } = require('../utils/helpers');
const { sendPasswordReset, sendWelcome } = require('../services/email.service');

const ROUNDS = parseInt(process.env.BCRYPT_ROUNDS) || 12;

// ── Register ───────────────────────────────────────────────────────────────────
exports.register = async (req, res, next) => {
  try {
    const { full_name, email, phone, password } = req.body;

    // Check duplicate
    const [existing] = await pool.execute('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length) {
      return res.status(409).json({ success: false, message: 'Email already registered.' });
    }

    // Generate unique account number
    let account_number;
    let unique = false;
    while (!unique) {
      account_number = generateAccountNumber();
      const [chk] = await pool.execute('SELECT id FROM users WHERE account_number = ?', [account_number]);
      if (!chk.length) unique = true;
    }

    const hashed = await bcrypt.hash(password, ROUNDS);

    const [result] = await pool.execute(
      'INSERT INTO users (account_number, full_name, email, phone, password, status) VALUES (?, ?, ?, ?, ?, ?)',
      [account_number, full_name, email, phone || null, hashed, 'active']
    );

    // Notifications
    await pool.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [result.insertId, 'Welcome to FinanceApp!', 'Your account has been created and activated. You can now log in.', 'success']
    );

    // Send welcome email (non-blocking)
    sendWelcome(email, full_name, account_number).catch(console.error);

    res.status(201).json({
      success: true,
      message: 'Registration successful. Your account is active.',
      data: { account_number },
    });
  } catch (err) {
    next(err);
  }
};

// ── Login ──────────────────────────────────────────────────────────────────────
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
    if (!rows.length) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const user = rows[0];
    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    if (user.status !== 'active') {
      const message = user.status === 'pending'
        ? 'Account pending activation. Please wait for approval.'
        : user.status === 'suspended'
          ? 'Account suspended. Contact support.'
          : 'Account not active. Contact support.';

      return res.status(403).json({ success: false, message });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: 'user' },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    const { password: _p, reset_token: _r, reset_token_expiry: _e, ...userData } = user;

    res.json({
      success: true,
      message: 'Login successful.',
      data: { token, user: userData },
    });
  } catch (err) {
    next(err);
  }
};

// ── Admin Login ────────────────────────────────────────────────────────────────
exports.adminLogin = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const [rows] = await pool.execute('SELECT * FROM admins WHERE email = ? AND is_active = 1', [email]);
    if (!rows.length) {
      return res.status(401).json({ success: false, message: 'Invalid credentials.' });
    }

    const admin = rows[0];
    const match = await bcrypt.compare(password, admin.password);
    if (!match) {
      return res.status(401).json({ success: false, message: 'Invalid credentials.' });
    }

    const token = jwt.sign(
      { id: admin.id, email: admin.email, role: admin.role },
      process.env.JWT_ADMIN_SECRET,
      { expiresIn: process.env.JWT_ADMIN_EXPIRES_IN || '12h' }
    );

    const { password: _p, ...adminData } = admin;

    res.json({
      success: true,
      message: 'Admin login successful.',
      data: { token, admin: adminData },
    });
  } catch (err) {
    next(err);
  }
};

// ── Forgot Password ────────────────────────────────────────────────────────────
exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;

    const [rows] = await pool.execute('SELECT id, full_name FROM users WHERE email = ?', [email]);

    // Always return 200 to prevent email enumeration
    if (!rows.length) {
      return res.json({ success: true, message: 'If that email exists, a reset link has been sent.' });
    }

    const user = rows[0];
    const token = generateResetToken();
    const expiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await pool.execute(
      'UPDATE users SET reset_token = ?, reset_token_expiry = ? WHERE id = ?',
      [token, expiry, user.id]
    );

    sendPasswordReset(email, user.full_name, token).catch(console.error);

    res.json({ success: true, message: 'If that email exists, a reset link has been sent.' });
  } catch (err) {
    next(err);
  }
};

// ── Reset Password ─────────────────────────────────────────────────────────────
exports.resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body;

    const [rows] = await pool.execute(
      'SELECT id FROM users WHERE reset_token = ? AND reset_token_expiry > NOW()',
      [token]
    );

    if (!rows.length) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
    }

    const hashed = await bcrypt.hash(password, ROUNDS);
    await pool.execute(
      'UPDATE users SET password = ?, reset_token = NULL, reset_token_expiry = NULL WHERE id = ?',
      [hashed, rows[0].id]
    );

    res.json({ success: true, message: 'Password reset successful. Please login.' });
  } catch (err) {
    next(err);
  }
};

// ── Change Password ────────────────────────────────────────────────────────────
exports.changePassword = async (req, res, next) => {
  try {
    const { current_password, new_password } = req.body;

    const [rows] = await pool.execute('SELECT password FROM users WHERE id = ?', [req.user.id]);
    const match = await bcrypt.compare(current_password, rows[0].password);
    if (!match) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    const hashed = await bcrypt.hash(new_password, ROUNDS);
    await pool.execute('UPDATE users SET password = ? WHERE id = ?', [hashed, req.user.id]);

    res.json({ success: true, message: 'Password changed successfully.' });
  } catch (err) {
    next(err);
  }
};
