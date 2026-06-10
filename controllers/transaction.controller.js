const { pool } = require('../config/database');
const { getPagination, paginatedResponse, escapeLike } = require('../utils/helpers');

// ── TRANSACTIONS ───────────────────────────────────────────────────────────────
exports.getTransactions = async (req, res, next) => {
  try {
    const uid = req.user.id;
    const { page, limit, offset } = getPagination(req.query);
    const { type, search, from_date, to_date } = req.query;

    let where = 'WHERE user_id = ?';
    const params = [uid];

    if (type) { where += ' AND type = ?'; params.push(type); }
    if (search) {
      where += ' AND (transaction_reference LIKE ? OR description LIKE ?)';
      const s = `%${escapeLike(search)}%`;
      params.push(s, s);
    }
    if (from_date) { where += ' AND DATE(created_at) >= ?'; params.push(from_date); }
    if (to_date) { where += ' AND DATE(created_at) <= ?'; params.push(to_date); }

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM transactions ${where}`, params
    );
    const [rows] = await pool.execute(
      `SELECT * FROM transactions ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({ success: true, ...paginatedResponse(rows, total, page, limit) });
  } catch (err) { next(err); }
};

exports.getTransaction = async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM transactions WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, message: 'Transaction not found.' });
    res.json({ success: true, data: rows[0] });
  } catch (err) { next(err); }
};

// ── NOTIFICATIONS ──────────────────────────────────────────────────────────────
exports.getNotifications = async (req, res, next) => {
  try {
    const uid = req.user.id;
    const { page, limit, offset } = getPagination(req.query);

    const [[{ total }]] = await pool.execute(
      'SELECT COUNT(*) AS total FROM notifications WHERE user_id = ?', [uid]
    );
    const [rows] = await pool.execute(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
      [uid, limit, offset]
    );
    const [[{ unread }]] = await pool.execute(
      'SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0', [uid]
    );

    res.json({ success: true, unread_count: unread, ...paginatedResponse(rows, total, page, limit) });
  } catch (err) { next(err); }
};

exports.markNotificationRead = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (id === 'all') {
      await pool.execute('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
      return res.json({ success: true, message: 'All notifications marked as read.' });
    }
    await pool.execute(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    );
    res.json({ success: true, message: 'Notification marked as read.' });
  } catch (err) { next(err); }
};
