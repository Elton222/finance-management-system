const { pool } = require('../config/database');
const { generateTxRef, getPagination, paginatedResponse, escapeLike } = require('../utils/helpers');
const { sendDepositStatus, sendWithdrawalStatus } = require('../services/email.service');

// ── AUDIT LOG HELPER ───────────────────────────────────────────────────────────
const audit = async (adminId, action, description, targetType = null, targetId = null, ip = null) => {
  await pool.execute(
    'INSERT INTO audit_logs (admin_id, action, description, target_type, target_id, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
    [adminId, action, description, targetType, targetId, ip]
  );
};

// ── ANALYTICS DASHBOARD ────────────────────────────────────────────────────────
exports.getAnalytics = async (req, res, next) => {
  try {
    const [[totals]] = await pool.execute(`
      SELECT
        (SELECT COUNT(*) FROM users) AS total_users,
        (SELECT COUNT(*) FROM users WHERE status = 'active') AS active_users,
        (SELECT COUNT(*) FROM users WHERE status = 'pending') AS pending_users,
        (SELECT COUNT(*) FROM users WHERE status = 'suspended') AS suspended_users,
        (SELECT COALESCE(SUM(balance),0) FROM users) AS total_balance,
        (SELECT COUNT(*) FROM deposits WHERE status = 'pending') AS pending_deposits,
        (SELECT COUNT(*) FROM withdrawals WHERE status = 'pending') AS pending_withdrawals,
        (SELECT COALESCE(SUM(amount),0) FROM deposits WHERE status = 'approved') AS total_deposited,
        (SELECT COALESCE(SUM(amount),0) FROM withdrawals WHERE status = 'approved') AS total_withdrawn,
        (SELECT COUNT(*) FROM transactions) AS total_transactions
    `);

    const [monthlyActivity] = await pool.execute(`
      SELECT
        DATE_FORMAT(created_at,'%Y-%m') AS month,
        SUM(CASE WHEN type='deposit' THEN amount ELSE 0 END) AS deposits,
        SUM(CASE WHEN type='withdrawal' THEN amount ELSE 0 END) AS withdrawals,
        COUNT(*) AS tx_count
      FROM transactions
      WHERE created_at >= DATE_SUB(NOW(), INTERVAL 12 MONTH)
      GROUP BY month ORDER BY month ASC
    `);

    const [newUsers] = await pool.execute(`
      SELECT DATE_FORMAT(created_at,'%Y-%m') AS month, COUNT(*) AS count
      FROM users WHERE created_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY month ORDER BY month ASC
    `);

    const [topUsers] = await pool.execute(`
      SELECT u.id, u.full_name, u.account_number, u.balance,
        COUNT(t.id) AS tx_count
      FROM users u
      LEFT JOIN transactions t ON t.user_id = u.id
      GROUP BY u.id ORDER BY u.balance DESC LIMIT 10
    `);

    res.json({ success: true, data: { totals, monthly_activity: monthlyActivity, new_users: newUsers, top_users: topUsers } });
  } catch (err) { next(err); }
};

// ── USER MANAGEMENT ────────────────────────────────────────────────────────────
exports.getUsers = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { status, search } = req.query;

    let where = 'WHERE 1=1';
    const params = [];
    if (status) { where += ' AND status = ?'; params.push(status); }
    if (search) {
      where += ' AND (full_name LIKE ? OR email LIKE ? OR account_number LIKE ?)';
      const s = `%${escapeLike(search)}%`;
      params.push(s, s, s);
    }

    const [[{ total }]] = await pool.execute(`SELECT COUNT(*) AS total FROM users ${where}`, params);
    const [rows] = await pool.execute(
      `SELECT id, account_number, full_name, email, phone, balance, currency, status, profile_picture, created_at
       FROM users ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, ...paginatedResponse(rows, total, page, limit) });
  } catch (err) { next(err); }
};

exports.getUser = async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, account_number, full_name, email, phone, balance, currency, status, profile_picture, created_at FROM users WHERE id = ?',
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'User not found.' });

    const [transactions] = await pool.execute(
      'SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 10',
      [req.params.id]
    );

    res.json({ success: true, data: { ...rows[0], recent_transactions: transactions } });
  } catch (err) { next(err); }
};

exports.updateUser = async (req, res, next) => {
  try {
    const { status, balance, full_name, phone } = req.body;
    const uid = req.params.id;

    const [existing] = await pool.execute('SELECT * FROM users WHERE id = ?', [uid]);
    if (!existing.length) return res.status(404).json({ success: false, message: 'User not found.' });

    const fields = [], values = [];
    if (status) { fields.push('status = ?'); values.push(status); }
    if (balance !== undefined) { fields.push('balance = ?'); values.push(parseFloat(balance)); }
    if (full_name) { fields.push('full_name = ?'); values.push(full_name); }
    if (phone !== undefined) { fields.push('phone = ?'); values.push(phone); }

    if (!fields.length) return res.status(400).json({ success: false, message: 'Nothing to update.' });

    values.push(uid);
    await pool.execute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);

    // Notify user if status changed
    if (status && status !== existing[0].status) {
      const msg = status === 'active' ? 'Your account has been activated.' :
                  status === 'suspended' ? 'Your account has been suspended. Contact support.' :
                  'Your account status has been updated.';
      await pool.execute(
        'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
        [uid, 'Account Status Update', msg, status === 'active' ? 'success' : 'warning']
      );
    }

    await audit(req.admin.id, 'UPDATE_USER', `Updated user #${uid}`, 'user', parseInt(uid), req.ip);

    res.json({ success: true, message: 'User updated successfully.' });
  } catch (err) { next(err); }
};

exports.deleteUser = async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT id FROM users WHERE id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'User not found.' });

    await pool.execute('DELETE FROM users WHERE id = ?', [req.params.id]);
    await audit(req.admin.id, 'DELETE_USER', `Deleted user #${req.params.id}`, 'user', parseInt(req.params.id), req.ip);

    res.json({ success: true, message: 'User deleted.' });
  } catch (err) { next(err); }
};

// ── DEPOSIT MANAGEMENT ─────────────────────────────────────────────────────────
exports.getDeposits = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { status, search } = req.query;

    let where = 'WHERE 1=1';
    const params = [];
    if (status) { where += ' AND d.status = ?'; params.push(status); }
    if (search) {
      where += ' AND (u.full_name LIKE ? OR u.account_number LIKE ?)';
      const s = `%${escapeLike(search)}%`;
      params.push(s, s);
    }

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM deposits d JOIN users u ON u.id = d.user_id ${where}`, params
    );
    const [rows] = await pool.execute(
      `SELECT d.*, u.full_name, u.account_number, u.email
       FROM deposits d JOIN users u ON u.id = d.user_id
       ${where} ORDER BY d.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, ...paginatedResponse(rows, total, page, limit) });
  } catch (err) { next(err); }
};

exports.approveDeposit = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { id } = req.params;
    const { admin_note = '' } = req.body;

    const [[deposit]] = await conn.execute(
      'SELECT d.*, u.email, u.full_name FROM deposits d JOIN users u ON u.id = d.user_id WHERE d.id = ?', [id]
    );
    if (!deposit) { await conn.rollback(); return res.status(404).json({ success: false, message: 'Deposit not found.' }); }
    if (deposit.status !== 'pending') { await conn.rollback(); return res.status(400).json({ success: false, message: 'Deposit already processed.' }); }

    // Update deposit
    await conn.execute(
      'UPDATE deposits SET status = "approved", approved_by = ?, admin_note = ? WHERE id = ?',
      [req.admin.id, admin_note, id]
    );

    // Update balance
    const [[user]] = await conn.execute('SELECT balance FROM users WHERE id = ? FOR UPDATE', [deposit.user_id]);
    const newBalance = parseFloat(user.balance) + parseFloat(deposit.amount);
    await conn.execute('UPDATE users SET balance = ? WHERE id = ?', [newBalance, deposit.user_id]);

    // Record transaction
    const ref = generateTxRef();
    await conn.execute(
      'INSERT INTO transactions (transaction_reference, user_id, type, amount, currency, balance_before, balance_after, description, related_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [ref, deposit.user_id, 'deposit', deposit.amount, deposit.currency, user.balance, newBalance, 'Deposit approved', parseInt(id)]
    );

    // Notify user
    await conn.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [deposit.user_id, 'Deposit Approved', `Your deposit of $${parseFloat(deposit.amount).toFixed(2)} has been approved.`, 'success']
    );

    await conn.commit();

    await audit(req.admin.id, 'APPROVE_DEPOSIT', `Approved deposit #${id} ($${deposit.amount})`, 'deposit', parseInt(id), req.ip);
    sendDepositStatus(deposit.email, deposit.full_name, deposit.amount, 'approved', admin_note).catch(console.error);

    res.json({ success: true, message: 'Deposit approved and balance updated.' });
  } catch (err) { await conn.rollback(); next(err); }
  finally { conn.release(); }
};

exports.rejectDeposit = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { admin_note = '' } = req.body;

    const [[deposit]] = await pool.execute(
      'SELECT d.*, u.email, u.full_name FROM deposits d JOIN users u ON u.id = d.user_id WHERE d.id = ?', [id]
    );
    if (!deposit) return res.status(404).json({ success: false, message: 'Deposit not found.' });
    if (deposit.status !== 'pending') return res.status(400).json({ success: false, message: 'Already processed.' });

    await pool.execute('UPDATE deposits SET status = "rejected", approved_by = ?, admin_note = ? WHERE id = ?', [req.admin.id, admin_note, id]);
    await pool.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [deposit.user_id, 'Deposit Rejected', `Your deposit of $${parseFloat(deposit.amount).toFixed(2)} was rejected. ${admin_note}`, 'error']
    );

    await audit(req.admin.id, 'REJECT_DEPOSIT', `Rejected deposit #${id}`, 'deposit', parseInt(id), req.ip);
    sendDepositStatus(deposit.email, deposit.full_name, deposit.amount, 'rejected', admin_note).catch(console.error);

    res.json({ success: true, message: 'Deposit rejected.' });
  } catch (err) { next(err); }
};

// ── WITHDRAWAL MANAGEMENT ──────────────────────────────────────────────────────
exports.getWithdrawals = async (req, res, next) => {
  try {
    const { page, limit, offset } = getPagination(req.query);
    const { status } = req.query;

    let where = 'WHERE 1=1';
    const params = [];
    if (status) { where += ' AND w.status = ?'; params.push(status); }

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM withdrawals w JOIN users u ON u.id = w.user_id ${where}`, params
    );
    const [rows] = await pool.execute(
      `SELECT w.*, u.full_name, u.account_number, u.email
       FROM withdrawals w JOIN users u ON u.id = w.user_id
       ${where} ORDER BY w.created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, ...paginatedResponse(rows, total, page, limit) });
  } catch (err) { next(err); }
};

exports.approveWithdrawal = async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const { id } = req.params;
    const { admin_note = '' } = req.body;

    const [[w]] = await conn.execute(
      'SELECT w.*, u.email, u.full_name, u.balance FROM withdrawals w JOIN users u ON u.id = w.user_id WHERE w.id = ?', [id]
    );
    if (!w) { await conn.rollback(); return res.status(404).json({ success: false, message: 'Withdrawal not found.' }); }
    if (w.status !== 'pending') { await conn.rollback(); return res.status(400).json({ success: false, message: 'Already processed.' }); }
    if (parseFloat(w.balance) < parseFloat(w.amount)) {
      await conn.rollback();
      return res.status(400).json({ success: false, message: 'User has insufficient balance.' });
    }

    await conn.execute('UPDATE withdrawals SET status = "approved", approved_by = ?, admin_note = ? WHERE id = ?', [req.admin.id, admin_note, id]);

    const [[user]] = await conn.execute('SELECT balance FROM users WHERE id = ? FOR UPDATE', [w.user_id]);
    const newBalance = parseFloat(user.balance) - parseFloat(w.amount);
    await conn.execute('UPDATE users SET balance = ? WHERE id = ?', [newBalance, w.user_id]);

    const ref = generateTxRef();
    await conn.execute(
      'INSERT INTO transactions (transaction_reference, user_id, type, amount, currency, balance_before, balance_after, description, related_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [ref, w.user_id, 'withdrawal', w.amount, w.currency, user.balance, newBalance, 'Withdrawal approved', parseInt(id)]
    );

    await conn.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [w.user_id, 'Withdrawal Approved', `Your withdrawal of $${parseFloat(w.amount).toFixed(2)} has been approved.`, 'success']
    );

    await conn.commit();
    await audit(req.admin.id, 'APPROVE_WITHDRAWAL', `Approved withdrawal #${id}`, 'withdrawal', parseInt(id), req.ip);
    sendWithdrawalStatus(w.email, w.full_name, w.amount, 'approved', admin_note).catch(console.error);

    res.json({ success: true, message: 'Withdrawal approved and balance deducted.' });
  } catch (err) { await conn.rollback(); next(err); }
  finally { conn.release(); }
};

exports.rejectWithdrawal = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { admin_note = '' } = req.body;

    const [[w]] = await pool.execute(
      'SELECT w.*, u.email, u.full_name FROM withdrawals w JOIN users u ON u.id = w.user_id WHERE w.id = ?', [id]
    );
    if (!w) return res.status(404).json({ success: false, message: 'Withdrawal not found.' });
    if (w.status !== 'pending') return res.status(400).json({ success: false, message: 'Already processed.' });

    await pool.execute('UPDATE withdrawals SET status = "rejected", approved_by = ?, admin_note = ? WHERE id = ?', [req.admin.id, admin_note, id]);
    await pool.execute(
      'INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)',
      [w.user_id, 'Withdrawal Rejected', `Your withdrawal of $${parseFloat(w.amount).toFixed(2)} was rejected. ${admin_note}`, 'error']
    );

    await audit(req.admin.id, 'REJECT_WITHDRAWAL', `Rejected withdrawal #${id}`, 'withdrawal', parseInt(id), req.ip);
    sendWithdrawalStatus(w.email, w.full_name, w.amount, 'rejected', admin_note).catch(console.error);

    res.json({ success: true, message: 'Withdrawal rejected.' });
  } catch (err) { next(err); }
};

// ── REPORTS ────────────────────────────────────────────────────────────────────
exports.getReports = async (req, res, next) => {
  try {
    const { from_date, to_date, type } = req.query;

    let where = 'WHERE 1=1';
    const params = [];
    if (from_date) { where += ' AND DATE(t.created_at) >= ?'; params.push(from_date); }
    if (to_date) { where += ' AND DATE(t.created_at) <= ?'; params.push(to_date); }
    if (type) { where += ' AND t.type = ?'; params.push(type); }

    const [transactions] = await pool.execute(
      `SELECT t.*, u.full_name, u.account_number
       FROM transactions t JOIN users u ON u.id = t.user_id
       ${where} ORDER BY t.created_at DESC LIMIT 500`,
      params
    );

    const [[summary]] = await pool.execute(
      `SELECT
         COUNT(*) AS total_count,
         COALESCE(SUM(CASE WHEN type='deposit' THEN amount END),0) AS total_deposits,
         COALESCE(SUM(CASE WHEN type='withdrawal' THEN amount END),0) AS total_withdrawals,
         COALESCE(SUM(amount),0) AS total_volume
       FROM transactions t ${where}`,
      params
    );

    const [auditLogs] = await pool.execute(
      `SELECT al.*, a.name AS admin_name FROM audit_logs al
       JOIN admins a ON a.id = al.admin_id
       ORDER BY al.created_at DESC LIMIT 100`
    );

    res.json({ success: true, data: { transactions, summary, audit_logs: auditLogs } });
  } catch (err) { next(err); }
};

// ── SETTINGS ───────────────────────────────────────────────────────────────────
exports.getSettings = async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT setting_key, setting_value FROM system_settings');
    const settings = Object.fromEntries(rows.map(r => [r.setting_key, r.setting_value]));
    res.json({ success: true, data: settings });
  } catch (err) { next(err); }
};

exports.updateSettings = async (req, res, next) => {
  try {
    const updates = req.body;
    for (const [key, value] of Object.entries(updates)) {
      await pool.execute(
        'INSERT INTO system_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = ?',
        [key, String(value), String(value)]
      );
    }
    await audit(req.admin.id, 'UPDATE_SETTINGS', 'Updated system settings', null, null, req.ip);
    res.json({ success: true, message: 'Settings updated.' });
  } catch (err) { next(err); }
};

// ── EXCHANGE RATES ─────────────────────────────────────────────────────────────
exports.getExchangeRates = async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM exchange_rates');
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};
