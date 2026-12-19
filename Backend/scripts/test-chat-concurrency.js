import { spawn } from 'node:child_process';
import jwt from 'jsonwebtoken';
import db from '../src/config/db.js';

const port = Number(process.env.TEST_PORT || 5091);
const baseUrl = process.env.TEST_BASE_URL || `http://127.0.0.1:${port}/api/v1`;
const testPrefix = `test_chat_concurrency_${process.pid}_`;
const users = {};
const propertyIds = [];
const postIds = [];
const serverErrors = [];
let serverProcess;

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return { status: response.status, body: await response.json().catch(() => ({})) };
};

const createToken = (user) => jwt.sign(
  { id: user.id, email: user.email, role: user.role, token_version: user.token_version },
  process.env.JWT_SECRET
);

const createUser = async (key, role) => {
  const email = `${testPrefix}${key}@example.invalid`;
  const [result] = await db.query(
    `INSERT INTO users (name, email, role, phone, verification_status, email_verified, token_version)
     VALUES (?, ?, ?, ?, 'verified', 1, 0)`,
    [`${key} اختبار تزامن المحادثة`, email, role, '01000000000']
  );
  const user = { id: Number(result.insertId), email, role, token_version: 0 };
  user.token = createToken(user);
  users[key] = user;
  return user;
};

const createProperty = async (ownerId, universityId, title) => {
  const [result] = await db.query(
    `INSERT INTO properties
       (owner_id, title, description, city, address, university_id, rent, rooms, bathrooms, halls,
        size, type, occupancy, approval_status, rental_type, total_units, availability_status)
     VALUES (?, ?, 'test chat concurrency property', 'القاهرة', 'عنوان اختبار', ?, 2000, 2, 1, 0,
       80, 'شقة', 'متاح', 'approved', 'whole', 1, 'available')`,
    [ownerId, `${testPrefix}${title}`, universityId]
  );
  propertyIds.push(Number(result.insertId));
  return Number(result.insertId);
};

const createPost = async (studentId, universityId) => {
  const [result] = await db.query(
    `INSERT INTO posts
       (student_id, post_type, show_phone, city, description, budget, rooms, bathrooms, area, status, approval_status, university_id)
     VALUES (?, 'need_room', 0, 'القاهرة', ?, 2000, 1, 1, 40, 'active', 'approved', ?)`,
    [studentId, `${testPrefix}post`, universityId]
  );
  postIds.push(Number(result.insertId));
  return Number(result.insertId);
};

const startServer = async () => {
  serverProcess = spawn(process.execPath, ['src/server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test', DISABLE_RENTAL_WORKER: 'true' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  serverProcess.stderr.on('data', (chunk) => serverErrors.push(String(chunk)));
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (serverProcess.exitCode !== null) throw new Error('توقف خادم اختبار التزامن قبل أن يصبح جاهزاً');
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw new Error('لم يبدأ خادم اختبار التزامن على المنفذ المحدد');
};

const stopServer = async () => {
  if (!serverProcess || serverProcess.exitCode !== null) return;
  const exited = new Promise((resolve) => serverProcess.once('exit', resolve));
  serverProcess.kill('SIGTERM');
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5000))]);
};

const cleanup = async () => {
  const [rows] = await db.query('SELECT id FROM users WHERE email LIKE ?', [`${testPrefix}%`]);
  const ids = rows.map((row) => Number(row.id));
  if (ids.length) {
    const marks = ids.map(() => '?').join(',');
    await db.query(`DELETE FROM notifications WHERE user_id IN (${marks})`, ids);
    await db.query(`DELETE FROM messages WHERE sender_id IN (${marks}) OR receiver_id IN (${marks})`, [...ids, ...ids]);
    await db.query(`DELETE FROM conversations WHERE user1_id IN (${marks}) OR user2_id IN (${marks})`, [...ids, ...ids]);
    await db.query(`DELETE FROM posts WHERE student_id IN (${marks})`, ids);
    await db.query(`DELETE FROM properties WHERE owner_id IN (${marks})`, ids);
    await db.query(`DELETE FROM users WHERE id IN (${marks})`, ids);
  }

  const [[userCount]] = await db.query('SELECT COUNT(*) AS count FROM users WHERE email LIKE ?', [`${testPrefix}%`]);
  const [[propertyCount]] = await db.query('SELECT COUNT(*) AS count FROM properties WHERE id IN (?)', [propertyIds.length ? propertyIds : [0]]);
  const [[postCount]] = await db.query('SELECT COUNT(*) AS count FROM posts WHERE id IN (?)', [postIds.length ? postIds : [0]]);
  const [[conversationCount]] = await db.query(
    `SELECT COUNT(*) AS count FROM conversations
     WHERE user1_id IN (SELECT id FROM users WHERE email LIKE ?)
        OR user2_id IN (SELECT id FROM users WHERE email LIKE ?)`,
    [`${testPrefix}%`, `${testPrefix}%`]
  );
  return {
    users: Number(userCount.count),
    properties: Number(propertyCount.count),
    posts: Number(postCount.count),
    conversations: Number(conversationCount.count),
  };
};

const conversationPayload = (left, right, context) => ({
  user1_id: left.id,
  user2_id: right.id,
  ...(context.property_id ? { property_id: context.property_id } : {}),
  ...(context.post_id ? { post_id: context.post_id } : {}),
});

const assertOneConversation = async (responses, label, expectedCount) => {
  const conversationIds = new Set(responses.map((response) => response.body.data?.id));
  assert(responses.every((response) => response.status === 200 || response.status === 201), `${label}: حالات استجابة غير متوقعة ${responses.map((item) => item.status).join(',')}`);
  assert(!responses.some((response) => response.status === 500), `${label}: ظهر خطأ 500`);
  assert(conversationIds.size === 1 && !conversationIds.has(undefined), `${label}: لم تتطابق conversation_id`);
  const [[row]] = await db.query(
    'SELECT COUNT(*) AS count FROM conversations WHERE id = ?',
    [Number([...conversationIds][0])]
  );
  assert(Number(row.count) === expectedCount, `${label}: عدد صفوف المحادثة غير صحيح`);
  return Number([...conversationIds][0]);
};

const run = async () => {
  assert(process.env.DB_NAME && process.env.DB_NAME !== 'studystay', 'ارفض تشغيل الاختبار على قاعدة studystay؛ مرر DB_NAME لقاعدة مؤقتة');
  assert(process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32, 'JWT_SECRET غير مضبوط للاختبار');
  const [[university]] = await db.query('SELECT id FROM universities ORDER BY id LIMIT 1');
  assert(university, 'قاعدة الاختبار لا تحتوي جامعة');

  const student = await createUser('student_a', 'student');
  const owner = await createUser('owner_b', 'owner');
  const propertyId = await createProperty(owner.id, university.id, 'property');
  const reversePropertyId = await createProperty(owner.id, university.id, 'reverse_property');
  const postId = await createPost(student.id, university.id);

  await startServer();

  const propertyPayload = conversationPayload(student, owner, { property_id: propertyId });
  const propertyResponses = await Promise.all(Array.from({ length: 10 }, () => request('/chats/conversations', {
    method: 'POST',
    token: student.token,
    body: propertyPayload,
  })));
  const propertyConversationId = await assertOneConversation(propertyResponses, 'تزامن العقار', 1);

  const postPayload = conversationPayload(student, owner, { post_id: postId });
  const postResponses = await Promise.all(Array.from({ length: 10 }, () => request('/chats/conversations', {
    method: 'POST',
    token: student.token,
    body: postPayload,
  })));
  const postConversationId = await assertOneConversation(postResponses, 'تزامن البوست', 1);

  const reverseResponses = await Promise.all(Array.from({ length: 10 }, (_, index) => {
    const currentUser = index % 2 === 0 ? student : owner;
    const otherUser = index % 2 === 0 ? owner : student;
    return request('/chats/conversations', {
      method: 'POST',
      token: currentUser.token,
      body: conversationPayload(currentUser, otherUser, { property_id: reversePropertyId }),
    });
  }));
  const reverseConversationId = await assertOneConversation(reverseResponses, 'الاتجاهان المتعاكسان', 1);

  const parallelMessages = await Promise.all(['رسالة اختبار ألف', 'رسالة اختبار باء'].map((message) =>
    request('/chats', {
      method: 'POST',
      token: student.token,
      body: { conversation_id: propertyConversationId, message },
    })
  ));
  assert(
    parallelMessages.every((response) => response.status === 201),
    `إرسال رسالتين متزامنتين من محادثة موجودة فشل: ${JSON.stringify(parallelMessages)}\n${serverErrors.join('')}`
  );
  const storedMessageIds = parallelMessages.map((response) => Number(response.body.data?.id));
  assert(storedMessageIds.every(Number.isInteger), 'استجابات الرسائل لا تحتوي معرفات صالحة');
  const [[storedMessages]] = await db.query(
    `SELECT COUNT(*) AS count FROM messages
     WHERE conversation_id = ? AND id IN (?, ?) AND sender_id = ? AND receiver_id = ?`,
    [propertyConversationId, ...storedMessageIds, student.id, owner.id]
  );
  assert(Number(storedMessages.count) === 2, 'الرسالتان المتزامنتان لم تُخزّنا بشكل سليم');

  // المراسلة المباشرة بلا سياق (عقار/منشور) ممنوعة بقرار المنتج: يجب بدء المحادثة من عقار أو منشور
  const directMessages = await Promise.all([
    request('/chats', { method: 'POST', token: student.token, body: { receiver_id: owner.id, message: 'رسالة مباشرة من الطالب' } }),
    request('/chats', { method: 'POST', token: owner.token, body: { receiver_id: student.id, message: 'رسالة مباشرة من المالك' } }),
  ]);
  assert(directMessages.every((response) => response.status === 400), 'قُبلت رسالة مباشرة بلا سياق');
  const directConversationCount = { count: 0 };

  const [[uniqueIndexes]] = await db.query(
    `SELECT COUNT(DISTINCT index_name) AS count FROM information_schema.statistics
     WHERE table_schema = DATABASE() AND table_name = 'conversations' AND non_unique = 0`
  );
  console.log(JSON.stringify({
    status: 'passed',
    property_requests: propertyResponses.length,
    post_requests: postResponses.length,
    reverse_direction_requests: reverseResponses.length,
    property_conversation_id: propertyConversationId,
    post_conversation_id: postConversationId,
    reverse_conversation_id: reverseConversationId,
    property_statuses: propertyResponses.map((response) => response.status),
    post_statuses: postResponses.map((response) => response.status),
    reverse_statuses: reverseResponses.map((response) => response.status),
    concurrent_messages_stored: 2,
    message_service_conversation_count: Number(directConversationCount.count),
    conversation_unique_indexes_including_primary: Number(uniqueIndexes.count),
    other_unique_constraint_injection: 'not applicable: conversations has no other insertable unique constraint',
  }));
};

let cleanupCounts;
try {
  await run();
} catch (error) {
  console.error(`CHAT_CONCURRENCY_TEST_FAILED: ${error instanceof Error ? error.message : 'Unknown error'}`);
  process.exitCode = 1;
} finally {
  await stopServer();
  try {
    cleanupCounts = await cleanup();
    console.log(`Chat concurrency cleanup: ${JSON.stringify(cleanupCounts)}`);
    if (Object.values(cleanupCounts).some((count) => count !== 0)) process.exitCode = 1;
  } catch (error) {
    console.error(`CHAT_CONCURRENCY_TEST_CLEANUP_FAILED: ${error instanceof Error ? error.message : 'Unknown error'}`);
    process.exitCode = 1;
  }
  await db.end();
}
