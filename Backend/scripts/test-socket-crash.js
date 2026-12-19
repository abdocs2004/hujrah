import { spawn } from 'node:child_process';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import { io } from 'socket.io-client';
import db from '../src/config/db.js';

dotenv.config();

if (!process.env.DB_NAME || process.env.DB_NAME.toLowerCase() === 'studystay') {
  throw new Error('اضبط DB_NAME على قاعدة اختبار مؤقتة غير studystay قبل تشغيل الاختبار.');
}

const port = Number(process.env.TEST_PORT || 5059);
const emailPrefix = `test_socket_crash_${process.pid}_`;
let serverProcess;
let socket;
let userId;
let ownerId;
let conversationId;

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const startServer = async () => {
  serverProcess = spawn(process.execPath, ['src/server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test', DISABLE_RENTAL_WORKER: 'true' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw new Error('لم يبدأ السيرفر على المنفذ الاختباري');
};

const stopServer = () => {
  if (serverProcess && !serverProcess.killed) serverProcess.kill('SIGTERM');
};

const createFixture = async () => {
  const [users] = await db.query(
    `INSERT INTO users (name, email, role, verification_status, email_verified, token_version)
     VALUES ('test_socket_crash_student', ?, 'student', 'verified', 1, 0),
            ('test_socket_crash_owner', ?, 'owner', 'verified', 1, 0)`,
    [`${emailPrefix}student@example.invalid`, `${emailPrefix}owner@example.invalid`]
  );
  userId = Number(users.insertId);
  const [[owner]] = await db.query(
    'SELECT id FROM users WHERE email = ?',
    [`${emailPrefix}owner@example.invalid`]
  );
  ownerId = Number(owner.id);
  const [conversations] = await db.query(
    `INSERT INTO conversations (user1_id, user2_id, property_context_id, post_context_id)
     VALUES (?, ?, 0, 0)`,
    [userId, ownerId]
  );
  conversationId = Number(conversations.insertId);
  const [[user]] = await db.query(
    'SELECT id, email, role, token_version FROM users WHERE id = ?',
    [userId]
  );
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, token_version: user.token_version },
    process.env.JWT_SECRET
  );
};

const withAck = (event, payload) => new Promise((resolve) => {
  socket.timeout(3000).emit(event, payload, (timeoutError, response) => {
    resolve({ timeout: Boolean(timeoutError), response });
  });
});

try {
  const token = await createFixture();
  await startServer();

  socket = io(`http://127.0.0.1:${port}`, {
    path: '/socket.io',
    auth: { token },
    timeout: 3000,
  });

  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });

  socket.emit('join_conversation', { conversation_id: conversationId });
  socket.emit('send_message', { conversation_id: 'invalid' });
  socket.emit('mark_read', { conversation_id: 999999 });

  const joinResult = await withAck('join_conversation', { conversation_id: conversationId });
  const sendResult = await withAck('send_message', { conversation_id: 'invalid' });
  const markResult = await withAck('mark_read', { conversation_id: 999999 });
  assert(joinResult.response?.success === true, 'المحادثة المصرح بها لم تنضم');
  assert(sendResult.response?.success === false, 'الرسالة غير الصالحة لم تُرفض بأمان');
  assert(markResult.response?.success === false, 'تحديث القراءة غير المصرح به لم يُرفض بأمان');

  console.log(JSON.stringify({
    status: 'passed',
    no_callback_events_sent: true,
    join_with_callback: joinResult,
    send_invalid_with_callback: sendResult,
    mark_invalid_with_callback: markResult,
  }));
} finally {
  socket?.close();
  stopServer();
  const [fixtureUsers] = await db.query(
    'SELECT id FROM users WHERE email LIKE ?',
    [`${emailPrefix}%`]
  );
  const fixtureIds = fixtureUsers.map((user) => Number(user.id));
  if (fixtureIds.length) {
    await db.query(
      `DELETE FROM messages WHERE sender_id IN (?) OR receiver_id IN (?)
       OR conversation_id IN (SELECT id FROM conversations WHERE user1_id IN (?) OR user2_id IN (?))`,
      [fixtureIds, fixtureIds, fixtureIds, fixtureIds]
    );
    await db.query('DELETE FROM conversations WHERE user1_id IN (?) OR user2_id IN (?)', [fixtureIds, fixtureIds]);
    await db.query('DELETE FROM users WHERE id IN (?)', [fixtureIds]);
  }
  const [[remaining]] = await db.query(
    `SELECT COUNT(*) AS count FROM users WHERE email LIKE ?`,
    [`${emailPrefix}%`]
  );
  assert(Number(remaining.count) === 0, 'بقيت بيانات مستخدم اختبارية');
  await db.end();
}
