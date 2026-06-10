const crypto = require('crypto');

// ── Generate Account Number ────────────────────────────────────────────────────
const generateAccountNumber = () => {
  const num = Math.floor(1000000000 + Math.random() * 9000000000);
  return `ACC${num}`;
};

// ── Generate Transaction Reference ────────────────────────────────────────────
const generateTxRef = () => {
  const year = new Date().getFullYear();
  const seq = Math.floor(1000 + Math.random() * 9000);
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `TXN-${year}-${seq}-${rand}`;
};

// ── Generate Reset Token ───────────────────────────────────────────────────────
const generateResetToken = () => {
  return crypto.randomBytes(32).toString('hex');
};

// ── Format Currency ────────────────────────────────────────────────────────────
const formatCurrency = (amount, currency = 'USD') => {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
};

// ── Paginate ───────────────────────────────────────────────────────────────────
const getPagination = (query) => {
  const page = Math.max(1, parseInt(query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit) || 20));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
};

const paginatedResponse = (data, total, page, limit) => ({
  data,
  pagination: {
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
    hasNext: page * limit < total,
    hasPrev: page > 1,
  },
});

// ── Sanitize SQL LIKE ──────────────────────────────────────────────────────────
const escapeLike = (str) => str.replace(/[%_\\]/g, '\\$&');

module.exports = {
  generateAccountNumber,
  generateTxRef,
  generateResetToken,
  formatCurrency,
  getPagination,
  paginatedResponse,
  escapeLike,
};
