const nodemailer = require('nodemailer');

const createTransporter = () =>
  nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

const from = process.env.EMAIL_FROM || 'FinanceApp <noreply@financeapp.com>';

// ── Send Password Reset Email ──────────────────────────────────────────────────
const sendPasswordReset = async (email, name, token) => {
  const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${token}`;
  const transporter = createTransporter();

  await transporter.sendMail({
    from,
    to: email,
    subject: 'Password Reset Request – FinanceApp',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#f9f9f9;border-radius:10px;overflow:hidden">
        <div style="background:#1a1f36;padding:32px;text-align:center">
          <h1 style="color:#fff;margin:0;font-size:24px">FinanceApp</h1>
        </div>
        <div style="padding:40px;background:#fff">
          <h2 style="color:#1a1f36">Hello, ${name}</h2>
          <p style="color:#555;line-height:1.6">We received a request to reset your password. Click the button below to create a new password. This link expires in <strong>1 hour</strong>.</p>
          <div style="text-align:center;margin:32px 0">
            <a href="${resetUrl}" style="background:#3b82f6;color:#fff;padding:14px 32px;text-decoration:none;border-radius:8px;font-size:16px;font-weight:bold">Reset Password</a>
          </div>
          <p style="color:#888;font-size:13px">If you didn't request this, please ignore this email. Your password won't change.</p>
          <p style="color:#888;font-size:12px;word-break:break-all">Or copy this link: ${resetUrl}</p>
        </div>
        <div style="background:#f0f0f0;padding:16px;text-align:center;color:#888;font-size:12px">
          © ${new Date().getFullYear()} FinanceApp. All rights reserved.
        </div>
      </div>
    `,
  });
};

// ── Send Deposit Status Email ──────────────────────────────────────────────────
const sendDepositStatus = async (email, name, amount, status, note = '') => {
  const transporter = createTransporter();
  const isApproved = status === 'approved';

  await transporter.sendMail({
    from,
    to: email,
    subject: `Deposit ${isApproved ? 'Approved' : 'Rejected'} – FinanceApp`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
        <div style="background:#1a1f36;padding:24px;text-align:center">
          <h1 style="color:#fff;margin:0">FinanceApp</h1>
        </div>
        <div style="padding:32px;background:#fff">
          <h2 style="color:#1a1f36">Hello, ${name}</h2>
          <p>Your deposit request of <strong>$${parseFloat(amount).toFixed(2)}</strong> has been <strong style="color:${isApproved ? '#22c55e' : '#ef4444'}">${status.toUpperCase()}</strong>.</p>
          ${note ? `<p style="background:#f8f8f8;padding:12px;border-radius:6px;color:#555">${note}</p>` : ''}
          <p style="color:#888;font-size:13px">Log in to your account to view your updated balance.</p>
        </div>
      </div>
    `,
  });
};

// ── Send Withdrawal Status Email ───────────────────────────────────────────────
const sendWithdrawalStatus = async (email, name, amount, status, note = '') => {
  const transporter = createTransporter();
  const isApproved = status === 'approved';

  await transporter.sendMail({
    from,
    to: email,
    subject: `Withdrawal ${isApproved ? 'Approved' : 'Rejected'} – FinanceApp`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
        <div style="background:#1a1f36;padding:24px;text-align:center">
          <h1 style="color:#fff;margin:0">FinanceApp</h1>
        </div>
        <div style="padding:32px;background:#fff">
          <h2 style="color:#1a1f36">Hello, ${name}</h2>
          <p>Your withdrawal request of <strong>$${parseFloat(amount).toFixed(2)}</strong> has been <strong style="color:${isApproved ? '#22c55e' : '#ef4444'}">${status.toUpperCase()}</strong>.</p>
          ${note ? `<p style="background:#f8f8f8;padding:12px;border-radius:6px;color:#555">${note}</p>` : ''}
        </div>
      </div>
    `,
  });
};

// ── Send Welcome Email ─────────────────────────────────────────────────────────
const sendWelcome = async (email, name, accountNumber) => {
  const transporter = createTransporter();

  await transporter.sendMail({
    from,
    to: email,
    subject: 'Welcome to FinanceApp!',
    html: `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
        <div style="background:#1a1f36;padding:24px;text-align:center">
          <h1 style="color:#fff;margin:0">FinanceApp</h1>
        </div>
        <div style="padding:32px;background:#fff">
          <h2>Welcome, ${name}! 🎉</h2>
          <p>Your account has been created successfully.</p>
          <p><strong>Account Number:</strong> <code style="background:#f0f0f0;padding:4px 8px;border-radius:4px">${accountNumber}</code></p>
          <p style="color:#888">Your account is active and ready to use. Log in with your email and password.</p>
          <a href="${process.env.FRONTEND_URL}/login" style="background:#3b82f6;color:#fff;padding:12px 28px;text-decoration:none;border-radius:6px;display:inline-block;margin-top:16px">Login to Dashboard</a>
        </div>
      </div>
    `,
  });
};

module.exports = { sendPasswordReset, sendDepositStatus, sendWithdrawalStatus, sendWelcome };
