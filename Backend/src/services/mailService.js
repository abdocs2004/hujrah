import nodemailer from 'nodemailer';

const isConfigured = () => Boolean(
  process.env.SMTP_HOST
  && process.env.SMTP_PORT
  && process.env.SMTP_USER
  && process.env.SMTP_PASS
  && process.env.MAIL_FROM
);

const getTransporter = () => {
  if (!isConfigured()) {
    throw new Error('إعدادات SMTP غير مكتملة في بيئة الخادم');
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
};

const template = (title, code, expiry) => `
<!doctype html><html lang="ar" dir="rtl"><body style="font-family:Arial;background:#f8f8fc;padding:32px;color:#202033">
<div style="max-width:560px;margin:auto;background:#fff;border-radius:16px;padding:32px">
<h1 style="color:#4f46e5">حُجرة Hugrah</h1><h2>${title}</h2>
<p>استخدم الكود التالي لإكمال العملية:</p>
<div style="font-size:32px;letter-spacing:10px;font-weight:bold;text-align:center;padding:20px;background:#f1f1fb">${code}</div>
<p>صلاحية الكود ${expiry} دقائق. لا تشارك هذا الكود مع أي شخص.</p>
</div></body></html>`;

export const sendMail = async ({ to, subject, html, text }) => {
  const transporter = getTransporter();
  return transporter.sendMail({ from: process.env.MAIL_FROM, to, subject, html, text });
};

export const sendVerificationEmail = (to, code) => sendMail({
  to,
  subject: 'تفعيل بريدك الإلكتروني - حُجرة',
  html: template('تفعيل البريد الإلكتروني', code, 10),
});

export const sendPasswordResetEmail = (to, code) => sendMail({
  to,
  subject: 'استعادة كلمة المرور - حُجرة',
  html: template('استعادة كلمة المرور', code, 10),
});

export const smtpConfigured = isConfigured;
