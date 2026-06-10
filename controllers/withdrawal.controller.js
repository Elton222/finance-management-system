const { pool } = require('../config/database');
const { getPagination, paginatedResponse } = require('../utils/helpers');

// ── Create Withdrawal Request ──────────────────────────────────────────────────
exports.createWithdrawal = async (req, res, next) => {
  try {
    const { amount, currency = 'USD', payment_method, account_details } = req.body;
    const uid = req.user.id;
    const amt = parseFloat(amount);

    const [settings] = await pool.execute(
      "SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('min_withdrawal','max_withdrawal')"
    );
    const cfg = Object.fromEntries(settings.map(s => [s.setting_key, parseFloat(s.setting_value)]));

    if (amt < (cfg.min_withdrawal || 20)) {
      return res.status(400).json({ success: false, message: `Minimum withdrawal is $${cfg.min_withdrawal || 20}.` });
    }
    if (amt > (cfg.max_withdrawal || 10000)) {
      return res.status(400).json({ success: false, message: `Maximum withdrawal is $${cfg.max_withdrawal || 10000}.` });
    }

    // Check balance
    const [[user]] = await pool.execute('SELECT balance FROM users WHERE id = ?', [uid]);
    if (user.balance < amt) {
      return res.status(400).json({ success: false, message: 'Insufficient balance.' });
    }

    const details = typeof account_details === 'string' ? account_details : JSON.stringify(account_details);

    const [result] = await pool.execute(
      'INSERT INTO withdrawals (user_id, amount, currency, payment_method, account_details) VALUES (?, ?, ?, ?, ?)',
      [uid, amt, currency, payment_method, details]
    );

    await pool.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [uid, 'Withdrawal Submitted', `Your withdrawal of $${amt.toFixed(2)} is being reviewed.`, 'info']
    );

    res.status(201).json({
      success: true,
      message: 'Withdrawal request submitted.',
      data: { id: result.insertId, amount: amt, currency, status: 'pending' },
    });
  } catch (err) { next(err); }
};

// ── Get User Withdrawals ───────────────────────────────────────────────────────
exports.getWithdrawals = async (req, res, next) => {
  try {
    const uid = req.user.id;
    const { page, limit, offset } = getPagination(req.query);
    const { status } = req.query;

    let where = 'WHERE user_id = ?';
    const params = [uid];
    if (status) { where += ' AND status = ?'; params.push(status); }

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM withdrawals ${where}`, params
    );
    const [rows] = await pool.execute(
      `SELECT * FROM withdrawals ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, ...paginatedResponse(rows, total, page, limit) });
  } catch (err) { next(err); }
};

// ── Get Single Withdrawal ──────────────────────────────────────────────────────
exports.getWithdrawal = async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM withdrawals WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Withdrawal not found.' });
    res.json({ success: true, data: rows[0] });
  } catch (err) { next(err); }
};
