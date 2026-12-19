import { spawn } from 'node:child_process';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import db from '../src/config/db.js';

dotenv.config();

if (!process.env.DB_NAME || process.env.DB_NAME.toLowerCase() === 'studystay') {
  throw new Error('اضبط DB_NAME على قاعدة اختبار مؤقتة غير studystay قبل تشغيل الاختبار.');
}

const port = Number(process.env.TEST_PORT || 5071);
const baseUrl = `http://127.0.0.1:${port}/api/v1`;
const fcmToken = 'test_phase8_device_token';
const testEmails = ['test_phase8_admin@example.invalid', 'test_phase8_user@example.invalid'];
let serverProcess;

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return { status: response.status, body: await response.json().catch(() => ({})) };
};

const tokenFor = (user) => jwt.sign(
  { id: user.id, email: user.email, role: user.role, token_version: user.token_version },
  process.env.JWT_SECRET
);

const startServer = async () => {
  serverProcess = spawn(process.execPath, ['src/server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error('لم يبدأ السيرفر على المنفذ الاختباري');
};

const stopServer = () => {
  if (serverProcess && !serverProcess.killed) serverProcess.kill('SIGTERM');
};

try {
  await db.query('DELETE FROM device_tokens WHERE fcm_token = ?', [fcmToken]);
  await db.query('DELETE FROM users WHERE email IN (?)', [testEmails]);
  const [adminResult] = await db.query(
    `INSERT INTO users (name, email, role, verification_status, email_verified, token_version)
     VALUES ('test_phase8_admin', ?, 'admin', 'verified', 1, 0)`,
    [testEmails[0]]
  );
  const [userResult] = await db.query(
    `INSERT INTO users (name, email, role, verification_status, email_verified, token_version)
     VALUES ('test_phase8_user', ?, 'student', 'verified', 1, 0)`,
    [testEmails[1]]
  );
  const admin = { id: adminResult.insertId, email: testEmails[0], role: 'admin', token_version: 0 };
  const other = { id: userResult.insertId, email: testEmails[1], role: 'student', token_version: 0 };
  await db.query('DELETE FROM device_tokens WHERE fcm_token = ?', [fcmToken]);
  await startServer();

  const adminToken = tokenFor(admin);
  const otherToken = tokenFor(other);
  const stats = await request('/admin/stats', { token: adminToken });
  assert(stats.status === 200, 'إحصائيات الأدمن لم ترجع 200');
  assert(stats.body.data?.reports && stats.body.data?.messages, 'إحصائيات الأدمن ناقصة');

  const registerFirst = await request('/devices', {
    method: 'POST',
    token: adminToken,
    body: { fcm_token: fcmToken, device_type: 'android' },
  });
  assert(registerFirst.status === 201, 'فشل تسجيل الجهاز للمستخدم الأول');

  const transfer = await request('/devices', {
    method: 'POST',
    token: otherToken,
    body: { fcm_token: fcmToken, device_type: 'ios' },
  });
  assert(transfer.status === 201, 'فشل نقل رمز الجهاز للمستخدم الثاني');

  const oldOwnerDelete = await request(`/devices/${encodeURIComponent(fcmToken)}`, {
    method: 'DELETE',
    token: adminToken,
  });
  assert(oldOwnerDelete.status === 404, 'تم حذف رمز جهاز لا يخص المستخدم');

  const newOwnerDelete = await request(`/devices/${encodeURIComponent(fcmToken)}`, {
    method: 'DELETE',
    token: otherToken,
  });
  assert(newOwnerDelete.status === 200, 'فشل حذف رمز الجهاز من مالكه الحالي');

  const [[remaining]] = await db.query('SELECT COUNT(*) AS count FROM device_tokens WHERE fcm_token = ?', [fcmToken]);
  assert(Number(remaining.count) === 0, 'بقي رمز الاختبار في قاعدة البيانات');
  console.log(JSON.stringify({ status: 'passed', stats: 200, device_upsert: 201, idor_delete: 404, device_delete: 200 }));
} finally {
  stopServer();
  await db.query('DELETE FROM device_tokens WHERE fcm_token = ?', [fcmToken]);
  await db.query('DELETE FROM users WHERE email IN (?)', [testEmails]);
  const [[remainingUsers]] = await db.query('SELECT COUNT(*) AS count FROM users WHERE email IN (?)', [testEmails]);
  const [[remainingDevices]] = await db.query('SELECT COUNT(*) AS count FROM device_tokens WHERE fcm_token = ?', [fcmToken]);
  console.log(JSON.stringify({
    cleanup: {
      users: Number(remainingUsers.count),
      device_tokens: Number(remainingDevices.count),
    },
  }));
  await db.end();
}
