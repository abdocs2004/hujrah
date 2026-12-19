import crypto from 'node:crypto';
import db from '../config/db.js';
import { sendPasswordResetEmail, sendVerificationEmail } from './mailService.js';

const expiryMinutes = 10;
const hashCode = (code) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(code).digest('hex');
const codesEqual = (stored, supplied) => {
  const left = Buffer.from(stored, 'hex');
  const right = Buffer.from(hashCode(supplied), 'hex');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

export const issueOtp = async (user, purpose, payload = null) => {
  const code = String(crypto.randomInt(100000, 1000000));
  await db.query('UPDATE email_otps SET used_at = NOW() WHERE user_id = ? AND purpose = ? AND used_at IS NULL', [user.id, purpose]);
  await db.query(
    'INSERT INTO email_otps (user_id, purpose, code_hash, expires_at, payload) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE), ?)',
    [user.id, purpose, hashCode(code), payload]
  );
  if (purpose === 'verify_email') await sendVerificationEmail(user.email, code);
  else if (purpose === 'change_email') await sendVerificationEmail(payload, code);
  else await sendPasswordResetEmail(user.email, code);
};

export const consumeOtp = async (userId, purpose, code) => {
  const [rows] = await db.query(
    'SELECT * FROM email_otps WHERE user_id = ? AND purpose = ? AND used_at IS NULL ORDER BY id DESC LIMIT 1',
    [userId, purpose]
  );
  const otp = rows[0];
  if (!otp || new Date(otp.expires_at) < new Date() || otp.attempts >= 5) return false;
  if (!codesEqual(otp.code_hash, code)) {
    await db.query('UPDATE email_otps SET attempts = attempts + 1, used_at = IF(attempts + 1 >= 5, NOW(), used_at) WHERE id = ?', [otp.id]);
    return false;
  }
  await db.query('UPDATE email_otps SET used_at = NOW() WHERE id = ?', [otp.id]);
  return otp;
};
