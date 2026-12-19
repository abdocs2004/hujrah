import { spawn } from 'node:child_process';
import jwt from 'jsonwebtoken';
import db from '../src/config/db.js';

const port = Number(process.env.TEST_PORT || 5018);
const baseUrl = process.env.TEST_BASE_URL || `http://127.0.0.1:${port}/api/v1`;
const testPrefix = 'test_phase7_';
const legacyFixtureEmail = 'test_community_legacy_fixture@example.invalid';
const users = {};
let serverProcess;

if (!process.env.DB_NAME || process.env.DB_NAME.toLowerCase() === 'studystay') {
  throw new Error('اضبط DB_NAME على قاعدة اختبار مؤقتة غير studystay قبل تشغيل الاختبار.');
}

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const bodyText = (body) => JSON.stringify(body);

const request = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body, text: bodyText(body) };
};

const createToken = (user) => jwt.sign(
  { id: user.id, email: user.email, role: user.role, token_version: user.token_version },
  process.env.JWT_SECRET
);

const getCounts = async () => {
  const counts = {};
  for (const table of ['users', 'posts', 'reports', 'notifications', 'conversations', 'messages', 'favorites']) {
    const [[row]] = await db.query(`SELECT COUNT(*) AS count FROM ${table} WHERE ${table === 'users' ? 'email LIKE ?' : table === 'posts' ? 'description LIKE ?' : table === 'reports' ? 'details LIKE ?' : table === 'notifications' ? 'body LIKE ?' : table === 'conversations' ? 'id IN (SELECT id FROM conversations WHERE user1_id IN (SELECT id FROM users WHERE email LIKE ?) OR user2_id IN (SELECT id FROM users WHERE email LIKE ?))' : table === 'messages' ? 'sender_id IN (SELECT id FROM users WHERE email LIKE ?) OR receiver_id IN (SELECT id FROM users WHERE email LIKE ?)' : 'user_id IN (SELECT id FROM users WHERE email LIKE ?)'}`, table === 'users' ? [`${testPrefix}%`] : table === 'posts' ? [`${testPrefix}%`] : table === 'reports' ? [`${testPrefix}%`] : table === 'notifications' ? [`%${testPrefix}%`] : table === 'conversations' ? [`${testPrefix}%`, `${testPrefix}%`] : table === 'messages' ? [`${testPrefix}%`, `${testPrefix}%`] : [`${testPrefix}%`]);
    counts[table] = Number(row.count);
  }
  return counts;
};

const cleanup = async () => {
  const [rows] = await db.query('SELECT id FROM users WHERE email LIKE ?', [`${testPrefix}%`]);
  const ids = rows.map((row) => row.id);
  if (ids.length) {
    const placeholders = ids.map(() => '?').join(',');
    await db.query(`DELETE FROM reports WHERE reporter_id IN (${placeholders}) OR reported_user_id IN (${placeholders})`, [...ids, ...ids]);
    await db.query(`DELETE FROM notifications WHERE user_id IN (${placeholders})`, ids);
    await db.query(`DELETE FROM favorites WHERE user_id IN (${placeholders})`, ids);
    await db.query(`DELETE FROM messages WHERE sender_id IN (${placeholders}) OR receiver_id IN (${placeholders})`, [...ids, ...ids]);
    await db.query(`DELETE FROM conversations WHERE user1_id IN (${placeholders}) OR user2_id IN (${placeholders})`, [...ids, ...ids]);
    await db.query(`DELETE FROM posts WHERE student_id IN (${placeholders})`, ids);
    await db.query(`DELETE FROM users WHERE id IN (${placeholders})`, ids);
  }
};

const createLegacyFixture = async () => {
  await db.query('DELETE FROM users WHERE email = ?', [legacyFixtureEmail]);
  const [[university]] = await db.query('SELECT id FROM universities ORDER BY id LIMIT 1');
  const [userResult] = await db.query(
    `INSERT INTO users (name, email, role, phone, verification_status, email_verified, token_version)
     VALUES ('Legacy fixture', ?, 'student', '01000000000', 'verified', 1, 0)`,
    [legacyFixtureEmail]
  );
  await db.query(
    `INSERT INTO posts (student_id, post_type, description, city, budget, university_id)
     VALUES (?, 'need_room', 'legacy community compatibility fixture', 'test_city', 1000, ?)`,
    [userResult.insertId, university.id]
  );
};

const cleanupLegacyFixture = async () => {
  await db.query('DELETE FROM users WHERE email = ?', [legacyFixtureEmail]);
};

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

const createUsers = async () => {
  const definitions = [
    ['studentA', 'طالب A', 'student', 1],
    ['studentB', 'طالب B', 'student', 1],
    ['studentC', 'طالب C', 'student', 1],
    ['studentD', 'طالب D', 'student', 1],
    ['ownerO', 'مالك O', 'owner', 1],
    ['adminX', 'أدمن X', 'admin', 1],
    ['unverifiedU', 'مستخدم U', 'student', 0],
  ];
  for (const [key, name, role, emailVerified] of definitions) {
    const email = `${testPrefix}${key}@example.invalid`;
    const [result] = await db.query(
      `INSERT INTO users (name, email, role, phone, verification_status, email_verified, token_version)
       VALUES (?, ?, ?, ?, 'verified', ?, 0)`,
      [name, email, role, '01000000000', emailVerified]
    );
    const user = { id: result.insertId, name, email, role, email_verified: emailVerified, token_version: 0 };
    users[key] = { ...user, token: createToken(user) };
  }
};

const postPayload = (overrides = {}) => ({
  post_type: 'need_room',
  university_id: 1,
  city: 'test_city',
  preferred_area: 'test_area',
  budget: 1200,
  rooms: 1,
  bathrooms: 1,
  area: 50,
  description: 'test_phase7 community post description',
  show_phone: false,
  ...overrides,
});

const run = async () => {
  const [[university]] = await db.query('SELECT id FROM universities ORDER BY id LIMIT 1');
  assert(university, 'لا توجد جامعة اختبارية');
  const [[legacyPost]] = await db.query("SELECT id, post_type, status FROM posts WHERE description NOT LIKE 'test_phase7%' ORDER BY id LIMIT 1");
  assert(legacyPost, 'لا يوجد منشور قديم للتحقق من التوافق');
  const before = await getCounts();
  await cleanup();
  await createUsers();
  const afterSetup = await getCounts();

  const have = await request('/posts', { method: 'POST', token: users.studentA.token, body: postPayload({ post_type: 'have_room', spots_available: 2, show_phone: true, university_id: university.id }) });
  assert(have.status === 201, 'فشل نشر have_room');
  const firstPostId = have.body.data?.postId;
  const need = await request('/posts', { method: 'POST', token: users.studentA.token, body: postPayload({ post_type: 'need_room', university_id: university.id }) });
  assert(need.status === 201, 'فشل نشر need_room');
  const secondPostId = need.body.data?.postId;
  const third = await request('/posts', { method: 'POST', token: users.studentA.token, body: postPayload({ description: 'test_phase7 third active post', university_id: university.id }) });
  assert(third.status === 201, 'فشل نشر المنشور الثالث');
  const fourth = await request('/posts', { method: 'POST', token: users.studentA.token, body: postPayload({ description: 'test_phase7 fourth rejected post', university_id: university.id }) });
  assert(fourth.status === 409, 'لم يعمل حد المنشورات النشطة');
  assert((await request('/posts', { method: 'POST', token: users.ownerO.token, body: postPayload() })).status === 403, 'المالك استطاع النشر');
  assert((await request('/posts', { method: 'POST', token: users.unverifiedU.token, body: postPayload() })).body.error?.code === 'EMAIL_NOT_VERIFIED', 'المستخدم غير المتحقق لم يُرفض بالرمز الصحيح');
  const missingUniversity = await request('/posts', { method: 'POST', token: users.studentB.token, body: { ...postPayload(), university_id: undefined } });
  assert(missingUniversity.status === 400, `النشر بدون جامعة لم يُرفض (${missingUniversity.status})`);

  const feed = await request('/posts?limit=50', { token: users.studentB.token });
  assert(feed.status === 200 && !feed.text.includes('@example.invalid'), 'تسريب بريد في feed');
  assert(feed.body.data.some((post) => post.id === firstPostId && post.student_phone === '01000000000'), 'رقم show_phone لم يظهر');
  assert(feed.body.data.some((post) => post.id === secondPostId && post.student_phone === null), 'رقم الهاتف ظهر رغم إخفائه');
  assert((await request('/posts', {})).status === 401, 'feed قبل زائرًا غير مسجل');
  for (const query of [`university_id=${university.id}`, 'post_type=have_room', 'budget_min=1000', 'budget_max=1300', 'city=test_city', 'q=community']) {
    assert((await request(`/posts?${query}`, { token: users.studentB.token })).status === 200, `فشل فلتر ${query}`);
  }
  const page = await request('/posts?page=1&limit=1', { token: users.studentB.token });
  assert(page.body.meta?.limit === 1 && page.body.meta?.totalPages >= 1, 'pagination غير صحيح');

  const bUpdate = await request(`/posts/${firstPostId}`, { method: 'PUT', token: users.studentB.token, body: { city: 'test_other_city' } });
  assert(bUpdate.status === 403, `B عدّل منشور A (${bUpdate.status})`);
  const ownerDelete = await request(`/posts/${firstPostId}`, { method: 'DELETE', token: users.ownerO.token });
  assert(ownerDelete.status === 403, `O حذف منشور A (${ownerDelete.status})`);
  assert((await request(`/posts/${secondPostId}/close`, { method: 'PATCH', token: users.studentA.token })).status === 200, 'إغلاق المنشور فشل');
  assert(!(await request('/posts?limit=50', { token: users.studentB.token })).body.data.some((post) => post.id === secondPostId), 'المنشور المغلق ظهر في feed');
  assert((await request(`/posts/${third.body.data.postId}`, { method: 'PUT', token: users.adminX.token, body: { city: 'test_admin_city' } })).status === 200, 'الأدمن لم يعدّل المنشور');
  assert((await request(`/posts/${third.body.data.postId}`, { method: 'DELETE', token: users.adminX.token })).status === 200, 'الأدمن لم يحذف المنشور');

  assert((await request('/favorites/post/' + firstPostId, { method: 'POST', token: users.studentA.token })).status === 201, 'الطالب لم يضف المفضلة');
  assert((await request('/favorites/post/' + firstPostId, { method: 'DELETE', token: users.studentA.token })).status === 200, 'الطالب لم يحذف المفضلة');
  assert((await request('/favorites/post/' + firstPostId, { method: 'POST', token: users.ownerO.token })).status === 201, 'المالك لم يضف المفضلة');
  assert((await request('/favorites/post/' + firstPostId, { method: 'DELETE', token: users.ownerO.token })).status === 200, 'المالك لم يحذف المفضلة');

  const [[ownerNotificationsBefore]] = await db.query('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ?', [users.studentA.id]);
  const [[adminNotificationsBefore]] = await db.query('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ?', [users.adminX.id]);
  assert((await request('/reports', { method: 'POST', token: users.studentA.token, body: { target_type: 'post', target_id: firstPostId, reason: 'other' } })).status === 400, 'الإبلاغ عن النفس لم يُرفض');
  assert((await request('/reports', { method: 'POST', token: users.studentB.token, body: { target_type: 'post', target_id: firstPostId, reason: 'invalid' } })).status === 400, 'سبب البلاغ غير الصالح قُبل');
  assert((await request('/reports', { method: 'POST', token: users.studentB.token, body: { target_type: 'post', target_id: firstPostId, reason: 'spam', details: `${testPrefix}report` } })).status === 201, 'البلاغ الأول فشل');
  assert((await request('/reports', { method: 'POST', token: users.studentB.token, body: { target_type: 'post', target_id: firstPostId, reason: 'spam', details: `${testPrefix}report` } })).status === 409, 'البلاغ المكرر قُبل');
  assert((await request('/reports', { method: 'POST', token: users.studentC.token, body: { target_type: 'post', target_id: firstPostId, reason: 'fake', details: `${testPrefix}report` } })).status === 201, 'البلاغ الثاني فشل');
  assert((await request('/reports', { method: 'POST', token: users.studentD.token, body: { target_type: 'post', target_id: firstPostId, reason: 'scam', details: `${testPrefix}report` } })).status === 201, 'البلاغ الثالث فشل');
  const [[hidden]] = await db.query('SELECT status FROM posts WHERE id = ?', [firstPostId]);
  assert(hidden.status === 'hidden', 'المنشور لم يختف بعد ثلاثة بلاغات');
  assert(!(await request('/posts?limit=50', { token: users.studentB.token })).body.data.some((post) => post.id === firstPostId), 'المنشور المخفي ظهر في feed');
  const [[ownerNotificationsAfter]] = await db.query('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ?', [users.studentA.id]);
  const [[adminNotificationsAfter]] = await db.query('SELECT COUNT(*) AS count FROM notifications WHERE user_id = ?', [users.adminX.id]);
  assert(Number(ownerNotificationsAfter.count) > Number(ownerNotificationsBefore.count) && Number(adminNotificationsAfter.count) > Number(adminNotificationsBefore.count), 'إشعارات البلاغ لم تصل');

  const bPostResponse = await request('/posts', { method: 'POST', token: users.studentB.token, body: postPayload({ description: 'test_phase7 B report target' }) });
  assert(bPostResponse.status === 201, 'فشل منشور B');
  const bPostId = bPostResponse.body.data.postId;
  const dismissReport = await request('/reports', { method: 'POST', token: users.studentA.token, body: { target_type: 'post', target_id: bPostId, reason: 'other', details: `${testPrefix}dismiss` } });
  assert(dismissReport.status === 201, 'بلاغ dismiss فشل');
  const [[dismissRow]] = await db.query('SELECT id FROM reports WHERE target_key = ?', [`post:${bPostId}`]);
  assert((await request(`/admin/reports/${dismissRow.id}/review`, { method: 'POST', token: users.adminX.token, body: { action: 'dismiss' } })).status === 200, 'dismiss فشل');
  const [[dismissed]] = await db.query('SELECT status FROM reports WHERE id = ?', [dismissRow.id]);
  assert(dismissed.status === 'dismissed', 'dismiss لم يغيّر الحالة');
  const removeReport = await request('/reports', { method: 'POST', token: users.studentC.token, body: { target_type: 'post', target_id: bPostId, reason: 'fake', details: `${testPrefix}remove` } });
  assert(removeReport.status === 201, 'بلاغ remove فشل');
  const [[removeRow]] = await db.query('SELECT id FROM reports WHERE target_key = ? AND reporter_id = ?', [`post:${bPostId}`, users.studentC.id]);
  assert((await request(`/admin/reports/${removeRow.id}/review`, { method: 'POST', token: users.adminX.token, body: { action: 'remove_target' } })).status === 200, 'remove_target فشل');
  const [[removedPost]] = await db.query('SELECT status FROM posts WHERE id = ?', [bPostId]);
  assert(removedPost.status === 'hidden', 'remove_target لم يخف المنشور');
  const userReport = await request('/reports', { method: 'POST', token: users.studentA.token, body: { target_type: 'user', target_id: users.unverifiedU.id, reason: 'inappropriate', details: `${testPrefix}suspend` } });
  assert(userReport.status === 201, 'بلاغ suspend فشل');
  const [[userReportRow]] = await db.query('SELECT id FROM reports WHERE target_key = ?', [`user:${users.unverifiedU.id}`]);
  assert((await request(`/admin/reports/${userReportRow.id}/review`, { method: 'POST', token: users.adminX.token, body: { action: 'suspend_user' } })).status === 200, 'suspend_user فشل');
  assert((await request('/auth/me', { token: users.unverifiedU.token })).status === 403, 'الحساب المعلق لم يُرفض');

  const conversation = await request('/chats/conversations', { method: 'POST', token: users.studentB.token, body: { user1_id: users.studentB.id, user2_id: users.studentA.id, post_id: bPostId } });
  assert(conversation.status === 201, 'إنشاء محادثة B-A فشل');
  const duplicateConversation = await request('/chats/conversations', { method: 'POST', token: users.studentA.token, body: { user1_id: users.studentA.id, user2_id: users.studentB.id, post_id: bPostId } });
  assert(duplicateConversation.status === 200 && duplicateConversation.body.data.id === conversation.body.data.id, 'تكرار المحادثة أنشأ سجلًا جديدًا');
  assert((await request('/chats/conversations', { method: 'POST', token: users.studentA.token, body: { user1_id: users.studentA.id, user2_id: users.studentA.id, post_id: bPostId } })).status === 400, 'المحادثة مع النفس قُبلت');
  const ownerConv = await request('/chats/conversations', { method: 'POST', token: users.ownerO.token, body: { user1_id: users.ownerO.id, user2_id: users.studentA.id, post_id: firstPostId } });
  // المنشور هنا لم يعد نشطًا (أُغلق/أُخفي سابقًا) فيُرفض فتح محادثة جديدة بخصوصه من طرف آخر
  assert(ownerConv.status === 400, `يجب رفض محادثة على منشور غير نشط: ${ownerConv.status} ${JSON.stringify(ownerConv.body)}`);

  const oldFeed = await request('/posts?limit=50', { token: users.studentB.token });
  if (legacyPost.status === 'active') {
    assert(oldFeed.body.data.some((post) => post.id === legacyPost.id), 'المنشور القديم لم يظهر');
  }
  const [[legacyAfter]] = await db.query('SELECT post_type FROM posts WHERE id = ?', [legacyPost.id]);
  assert(legacyAfter.post_type === 'need_room', 'المنشور القديم لم يحصل على post_type الصحيح');
  console.log(JSON.stringify({ status: 'passed', before, afterSetup, legacyPostId: legacyPost.id }, null, 2));
};

try {
  await cleanup();
  await createLegacyFixture();
  await startServer();
  await run();
} catch (error) {
  console.error('COMMUNITY_TEST_FAILED:', error.message);
  process.exitCode = 1;
} finally {
  await cleanup().catch((error) => console.error('COMMUNITY_TEST_CLEANUP_FAILED:', error.message));
  await cleanupLegacyFixture().catch((error) => console.error('COMMUNITY_TEST_FIXTURE_CLEANUP_FAILED:', error.message));
  stopServer();
  await db.end();
}
