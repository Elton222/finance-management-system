const { pool } = require('../config/database');
const path = require('path');
const fs = require('fs');

// ── Get Profile ────────────────────────────────────────────────────────────────
exports.getProfile = async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, account_number, full_name, email, phone, balance, currency, profile_picture, status, created_at FROM users WHERE id = ?',
      [req.user.id]
    );
    res.json({ success: true, data: rows[0] });
  } catch (err) { next(err); }
};

// ── Update Profile ─────────────────────────────────────────────────────────────
exports.updateProfile = async (req, res, next) => {
  try {
    const { full_name, phone } = req.body;
    let profile_picture = undefined;

    if (req.file) {
      profile_picture = `/uploads/avatars/${req.file.filename}`;
      // Delete old avatar
      const [old] = await pool.execute('SELECT profile_picture FROM users WHERE id = ?', [req.user.id]);
      if (old[0]?.profile_picture) {
        const oldPath = path.join(__dirname, '..', old[0].profile_picture);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }
    }

    const fields = [];
    const values = [];
    if (full_name) { fields.push('full_name = ?'); values.push(full_name); }
    if (phone !== undefined) { fields.push('phone = ?'); values.push(phone); }
    if (profile_picture) { fields.push('profile_picture = ?'); values.push(profile_picture); }

    if (!fields.length) {
      return res.status(400).json({ success: false, message: 'Nothing to update.' });
    }

    values.push(req.user.id);
    await pool.execute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);

    const [updated] = await pool.execute(
      'SELECT id, account_number, full_name, email, phone, balance, profile_picture, status FROM users WHERE id = ?',
      [req.user.id]
    );

    res.json({ success: true, message: 'Profile updated.', data: updated[0] });
  } catch (err) { next(err); }
};

// ── Get Dashboard ──────────────────────────────────────────────────────────────
exports.getDashboard = async (req, res, next) => {
  try {
    const uid = req.user.id;

    const [[user]] = await pool.execute(
      'SELECT id, account_number, full_name, balance, currency, status FROM users WHERE id = ?', [uid]
    );

    const [[stats]] = await pool.execute(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'deposit' THEN amount END), 0) AS total_deposits,
        COALESCE(SUM(CASE WHEN type = 'withdrawal' THEN amount END), 0) AS total_withdrawals,
        COUNT(*) AS total_transactions
      FROM transactions WHERE user_id = ?
    `, [uid]);

    const [[pendingDeposits]] = await pool.execute(
      'SELECT COUNT(*) AS count FROM deposits WHERE user_id = ? AND status = "pending"', [uid]
    );
    const [[pendingWithdrawals]] = await pool.execute(
      'SELECT COUNT(*) AS count FROM withdrawals WHERE user_id = ? AND status = "pending"', [uid]
    );
    const [[unreadNotifs]] = await pool.execute(
      'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0', [uid]
    );

    // Last 5 transactions
    const [recentTx] = await pool.execute(
      'SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 5', [uid]
    );

    // Monthly chart data (last 6 months)
    const [chartData] = await pool.execute(`
      SELECT
        DATE_FORMAT(created_at, '%Y-%m') AS month,
        SUM(CASE WHEN type = 'deposit' THEN amount ELSE 0 END) AS deposits,
        SUM(CASE WHEN type = 'withdrawal' THEN amount ELSE 0 END) AS withdrawals
      FROM transactions
      WHERE user_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY month ORDER BY month ASC
    `, [uid]);

    res.json({
      success: true,
      data: {
        user,
        stats: {
          ...stats,
          pending_deposits: pendingDeposits.count,
          pending_withdrawals: pendingWithdrawals.count,
          unread_notifications: unreadNotifs.count,
        },
        recent_transactions: recentTx,
        chart_data: chartData,
      },
    });
  } catch (err) { next(err); }
};
