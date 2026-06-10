const { pool } = require('../config/database');
const { getPagination, paginatedResponse } = require('../utils/helpers');

// ── Create Deposit Request ─────────────────────────────────────────────────────
exports.createDeposit = async (req, res, next) => {
  try {
    const { amount, currency = 'USD' } = req.body;
    const uid = req.user.id;

    const [settings] = await pool.execute(
      "SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('min_deposit','max_deposit')"
    );
    const cfg = Object.fromEntries(settings.map(s => [s.setting_key, parseFloat(s.setting_value)]));
    const amt = parseFloat(amount);

    if (amt < (cfg.min_deposit || 10)) {
      return res.status(400).json({ success: false, message: `Minimum deposit is $${cfg.min_deposit || 10}.` });
    }
    if (amt > (cfg.max_deposit || 50000)) {
      return res.status(400).json({ success: false, message: `Maximum deposit is $${cfg.max_deposit || 50000}.` });
    }

    const proof_file = req.file ? `/uploads/proofs/${req.file.filename}` : null;

    const [result] = await pool.execute(
      'INSERT INTO deposits (user_id, amount, currency, proof_file) VALUES (?, ?, ?, ?)',
      [uid, amt, currency, proof_file]
    );

    // Notification
    await pool.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [uid, 'Deposit Submitted', `Your deposit of $${amt.toFixed(2)} is being reviewed.`, 'info']
    );

    res.status(201).json({
      success: true,
      message: 'Deposit request submitted successfully.',
      data: { id: result.insertId, amount: amt, currency, status: 'pending' },
    });
  } catch (err) { next(err); }
};

// ── Get User Deposits ──────────────────────────────────────────────────────────
exports.getDeposits = async (req, res, next) => {
  try {
    const uid = req.user.id;
    const { page, limit, offset } = getPagination(req.query);
    const { status } = req.query;

    let where = 'WHERE user_id = ?';
    const params = [uid];
    if (status) { where += ' AND status = ?'; params.push(status); }

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM deposits ${where}`, params
    );
    const [rows] = await pool.execute(
      `SELECT * FROM deposits ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, ...paginatedResponse(rows, total, page, limit) });
  } catch (err) { next(err); }
};

// ── Get Single Deposit ─────────────────────────────────────────────────────────
exports.getDeposit = async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM deposits WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Deposit not found.' });
    res.json({ success: true, data: rows[0] });
  } catch (err) { next(err); }
};
