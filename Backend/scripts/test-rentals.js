import { spawn } from 'node:child_process';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import db from '../src/config/db.js';
import { runRentalMaintenance } from '../src/services/rentalWorker.js';

dotenv.config();

if (!process.env.DB_NAME || process.env.DB_NAME.toLowerCase() === 'studystay') {
  throw new Error('اضبط DB_NAME على قاعدة اختبار مؤقتة غير studystay قبل تشغيل الاختبار.');
}

const port = Number(process.env.TEST_PORT || 5074);
const baseUrl = `http://127.0.0.1:${port}/api/v1`;
let serverProcess;
const users = {};
const properties = {};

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
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body, data: body.data ?? body };
};

const tokenFor = (user) => jwt.sign(
  { id: user.id, email: user.email, role: user.role, token_version: user.token_version },
  process.env.JWT_SECRET
);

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

const createUser = async (key, role, verified = true) => {
  const email = `test_rental_${key}@example.invalid`;
  const [[university]] = await db.query('SELECT id FROM universities ORDER BY id LIMIT 1');
  const [result] = await db.query(
    `INSERT INTO users (name, email, role, phone, university_id, email_verified, token_version)
     VALUES (?, ?, ?, ?, ?, ?, 0)`,
    [`test_${key}`, email, role, '01000000000', university?.id || null, verified ? 1 : 0]
  );
  users[key] = { id: Number(result.insertId), email, role, token_version: 0 };
  users[key].token = tokenFor(users[key]);
};

const createProperty = async (key, ownerId, rentalType, totalUnits, approvalStatus = 'approved') => {
  const [result] = await db.query(
    `INSERT INTO properties
     (owner_id, title, description, city, address, university_id, rent, rooms, image,
      approval_status, rental_type, total_units, availability_status)
     VALUES (?, ?, 'test rental property', 'القاهرة', 'test address', 1, 2000, 2, 'https://example.invalid/test.jpg', ?, ?, ?, 'available')`,
    [ownerId, `test_${key}`, approvalStatus, rentalType, totalUnits]
  );
  properties[key] = Number(result.insertId);
  return properties[key];
};

const createConversation = async (ownerId, studentId, propertyId, withStudentMessage = true) => {
  const [result] = await db.query(
    `INSERT INTO conversations (user1_id, user2_id, property_id, property_context_id, post_context_id)
     VALUES (?, ?, ?, ?, 0)`,
    [Math.min(ownerId, studentId), Math.max(ownerId, studentId), propertyId, propertyId]
  );
  if (withStudentMessage) {
    await db.query(
      `INSERT INTO messages (sender_id, receiver_id, message, conversation_id)
       VALUES (?, ?, 'test rental message', ?)`,
      [studentId, ownerId, result.insertId]
    );
  }
};

const rentalBody = (propertyId, studentIds, overrides = {}) => ({
  property_id: propertyId,
  student_ids: studentIds,
  start_date: new Date().toISOString().slice(0, 10),
  end_date: `${new Date().getUTCFullYear() + 1}-01-01`,
  ...overrides,
});

const cleanup = async () => {
  const [testUsers] = await db.query("SELECT id FROM users WHERE email LIKE 'test_rental_%@example.invalid'");
  const userIds = testUsers.map((user) => Number(user.id));
  if (userIds.length) {
    const [testProperties] = await db.query('SELECT id FROM properties WHERE owner_id IN (?)', [userIds]);
    const propertyIds = testProperties.map((property) => Number(property.id));
    if (propertyIds.length) {
      const [rentalRows] = await db.query('SELECT id FROM rentals WHERE property_id IN (?)', [propertyIds]);
      const rentalIds = rentalRows.map((rental) => Number(rental.id));
      if (rentalIds.length) {
        const eventKeys = rentalIds.flatMap((id) => [
          `rental_proposed:${id}:${users.student_a?.id}`,
          `rental_proposed:${id}:${users.student_b?.id}`,
          `rental_proposed:${id}:${users.student_c?.id}`,
          `rental_proposed:${id}:${users.student_d?.id}`,
          `rental_proposed:${id}:${users.student_e?.id}`,
          `rental_accepted:${id}`,
          `rental_rejected:${id}`,
          `rental_expired:${id}:${users.owner_o?.id}`,
        ]);
        await db.query('DELETE FROM email_queue WHERE user_id IN (?) OR event_key IN (?)', [userIds, eventKeys]);
        await db.query('DELETE FROM rental_tenants WHERE rental_id IN (?)', [rentalIds]);
        await db.query('DELETE FROM rentals WHERE id IN (?)', [rentalIds]);
      }
      await db.query('DELETE FROM properties WHERE id IN (?)', [propertyIds]);
    }
    await db.query('DELETE FROM notifications WHERE user_id IN (?)', [userIds]);
    await db.query(
      'DELETE FROM messages WHERE sender_id IN (?) OR receiver_id IN (?) OR conversation_id IN (SELECT id FROM conversations WHERE user1_id IN (?) OR user2_id IN (?))',
      [userIds, userIds, userIds, userIds]
    );
    await db.query('DELETE FROM conversations WHERE user1_id IN (?) OR user2_id IN (?)', [userIds, userIds]);
    await db.query('DELETE FROM users WHERE id IN (?)', [userIds]);
  }

  const [[remaining]] = await db.query(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE email LIKE 'test_rental_%@example.invalid') AS users,
       (SELECT COUNT(*) FROM properties WHERE title LIKE 'test_%') AS properties,
       (SELECT COUNT(*) FROM rentals WHERE property_id IN (SELECT id FROM properties WHERE title LIKE 'test_%')) AS rentals,
       (SELECT COUNT(*) FROM rental_tenants WHERE rental_id IN (SELECT id FROM rentals WHERE property_id IN (SELECT id FROM properties WHERE title LIKE 'test_%'))) AS tenants,
       (SELECT COUNT(*) FROM email_queue WHERE event_key LIKE 'rental_%') AS rental_email_events`
  );
  assert(Object.values(remaining).every((count) => Number(count) === 0), `بقيت بيانات إيجار اختبارية: ${JSON.stringify(remaining)}`);
  return remaining;
};

try {
  await cleanup();
  for (const [key, role, verified] of [
    ['owner_o', 'owner', true],
    ['owner_o2', 'owner', true],
    ['student_a', 'student', true],
    ['student_b', 'student', true],
    ['student_c', 'student', true],
    ['student_d', 'student', true],
    ['student_e', 'student', true],
    ['admin_x', 'admin', true],
    ['owner_u', 'owner', false],
  ]) await createUser(key, role, verified);

  const o = users.owner_o;
  const a = users.student_a;
  const b = users.student_b;
  const c = users.student_c;
  const d = users.student_d;
  const e = users.student_e;
  const o2 = users.owner_o2;

  await createProperty('whole', o.id, 'whole', 1);
  await createProperty('whole_reject', o.id, 'whole', 1);
  await createProperty('race', o.id, 'per_bed', 1);
  await createProperty('four_beds', o.id, 'per_bed', 4);
  await createProperty('atomic', o.id, 'per_bed', 2);
  await createProperty('visibility', o.id, 'per_bed', 3);
  await createProperty('external', o.id, 'per_bed', 1);
  await createProperty('worker_active', o.id, 'whole', 1);
  await createProperty('worker_pending', o.id, 'whole', 1);
  await createProperty('unapproved', o.id, 'whole', 1, 'pending');
  await createProperty('cancel', o.id, 'whole', 1);
  await createProperty('paused_full', o.id, 'per_bed', 1);

  for (const student of [a, b, d]) await createConversation(o.id, student.id, properties.whole);
  await createConversation(o.id, b.id, properties.whole_reject);
  for (const student of [a, b, d]) await createConversation(o.id, student.id, properties.race);
  for (const student of [a, b, c, d, e]) {
    await createConversation(o.id, student.id, properties.four_beds, student.id !== c.id);
  }
  await createConversation(o.id, a.id, properties.atomic);
  for (const student of [a, b, c, d]) await createConversation(o.id, student.id, properties.visibility);
  await createConversation(o.id, a.id, properties.external);
  await createConversation(o.id, a.id, properties.worker_active);
  await createConversation(o.id, a.id, properties.worker_pending);
  await createConversation(o.id, a.id, properties.cancel);
  await createConversation(o.id, a.id, properties.paused_full);

  await startServer();

  const candidates = await request(`/properties/${properties.four_beds}/rental-candidates`, { token: o.token });
  assert(candidates.status === 200 && candidates.data.some((item) => item.id === c.id), 'لم يظهر طالب لديه محادثة بلا رسائل كمرشح');
  const candidateC = candidates.data.find((item) => item.id === c.id);
  assert(candidateC.university_name !== undefined, 'اسم الجامعة غير موجود في المرشحين');
  assert(!JSON.stringify(candidates.body).match(/phone|email/i), 'تسريب بيانات المرشحين');

  let response = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.whole, [a.id, b.id]) });
  assert(response.status === 400 && response.body.error.message === 'الإيجار الكامل يتطلب اختيار طالب واحد فقط', 'whole قبل أكثر من طالب أو لم يرجع رسالة عربية');
  response = await request('/rentals', { method: 'POST', token: o2.token, body: rentalBody(properties.whole, [a.id]) });
  assert(response.status === 403, 'مالك آخر استطاع إنشاء إيجار');
  response = await request('/rentals', { method: 'POST', token: users.owner_u.token, body: rentalBody(properties.whole, [a.id]) });
  assert(response.status === 403 && response.body.error?.code === 'EMAIL_NOT_VERIFIED', 'الحساب غير المتحقق لم يُرفض');
  response = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.whole, [o.id]) });
  assert(response.status === 400, 'المالك استطاع تأجير نفسه');
  response = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.whole, [a.id], { end_date: '2024-01-01' }) });
  assert(response.status === 400, 'تاريخ النهاية غير الصالح قُبل');
  response = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.whole, [a.id], { end_date: '2055-01-01' }) });
  assert(response.status === 400, 'المدة الأطول من 24 شهراً قُبلت');
  response = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.unapproved, [a.id]) });
  assert(response.status === 400, 'عقار غير معتمد قُبل');

  assert((await request(`/favorites/property/${properties.whole}`, { method: 'POST', token: a.token })).status === 201, 'تعذر حفظ العقار في المفضلة قبل التأجير');
  response = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.whole, [a.id]) });
  assert(response.status === 201 && response.data.rental_ids.length === 1, 'فشل إنشاء whole بطالب واحد');
  const wholeRentalId = response.data.rental_ids[0];
  assert((await request(`/rentals/${wholeRentalId}/respond`, { method: 'POST', token: a.token, body: { accept: true } })).status === 200, 'فشل قبول whole');
  const [[wholeProperty]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.whole]);
  assert(wholeProperty.availability_status === 'rented', 'whole المقبول لم يحجب العقار');
  for (const student of [a, b, c, d]) {
    assert((await request('/properties', { token: student.token })).data.every((item) => item.id !== properties.whole), 'whole المؤجر ظهر في بحث طالب');
  }
  const wholeDirectForTenant = await request(`/properties/${properties.whole}`, { token: a.token });
  assert(wholeDirectForTenant.status === 200 && wholeDirectForTenant.data.my_rental?.id === wholeRentalId, 'الطالب المستأجر لم يصل لتفاصيل إيجاره من رابط العقار');
  const wholeDirectForOutsider = await request(`/properties/${properties.whole}`, { token: c.token });
  assert(wholeDirectForOutsider.status === 200 && wholeDirectForOutsider.data.availability_status === 'rented', 'الرابط المباشر لعقار rented لم يعرض حالة عدم الإتاحة');
  assert(!('owner_phone' in wholeDirectForOutsider.data) && !('owner_email' in wholeDirectForOutsider.data), 'تفاصيل العقار المؤجر سربت بيانات تواصل لغير الأطراف');
  const favoriteWhole = await request('/favorites/properties', { token: a.token });
  assert(favoriteWhole.data.some((item) => item.id === properties.whole && item.availability_status === 'rented'), 'المفضلة أخفت العقار المؤجر أو لم تعرض حالته');
  const blockedNewConversation = await request('/chats/conversations', {
    method: 'POST',
    token: c.token,
    body: {
      user1_id: Math.min(o.id, c.id),
      user2_id: Math.max(o.id, c.id),
      property_id: properties.whole,
    },
  });
  assert(
    blockedNewConversation.status === 400
      && (blockedNewConversation.body.message || blockedNewConversation.body.error?.message || '').includes('مؤجر'),
    `لم يُمنع إنشاء محادثة جديدة مع عقار مؤجر: ${blockedNewConversation.status} ${JSON.stringify(blockedNewConversation.body)}`
  );
  const existingConversation = await request('/chats/conversations', {
    method: 'POST',
    token: a.token,
    body: {
      user1_id: Math.min(o.id, a.id),
      user2_id: Math.max(o.id, a.id),
      property_id: properties.whole,
    },
  });
  assert(existingConversation.status === 200, 'لم تبق المحادثة القائمة قابلة للفتح بعد التأجير');
  const ownerProperties = await request('/properties/owner/me', { token: o.token });
  const ownerWhole = ownerProperties.data.find((item) => item.id === properties.whole);
  assert(ownerWhole?.availability_status === 'rented' && ownerWhole.current_rentals?.[0]?.end_date, 'المالك لا يرى rented وتواريخ الإيجار الحالي');

  const pausedPending = await request('/rentals', {
    method: 'POST',
    token: o.token,
    body: rentalBody(properties.paused_full, [a.id]),
  });
  assert(pausedPending.status === 201, 'فشل إنشاء طلب العقار الذي سيتوقف مؤقتًا');
  const pausedRentalId = pausedPending.data.rental_ids[0];
  assert((await request(`/properties/${properties.paused_full}/pause`, { method: 'POST', token: o.token })).status === 200, 'فشل إيقاف العقار مؤقتًا قبل اكتمال القبول');
  assert((await request(`/rentals/${pausedRentalId}/respond`, { method: 'POST', token: a.token, body: { accept: true } })).status === 200, 'فشل قبول طلب العقار المتوقف');
  const [[pausedFullStatus]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.paused_full]);
  assert(pausedFullStatus.availability_status === 'rented', 'بقي العقار المتوقف paused بعد استهلاك آخر وحدة');

  const rejectResponse = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.whole_reject, [b.id]) });
  assert(rejectResponse.status === 201, `فشل إنشاء الإيجار المرفوض: ${JSON.stringify(rejectResponse.body)}`);
  const rejectedId = rejectResponse.data.rental_ids[0];
  assert((await request(`/rentals/${rejectedId}/respond`, { method: 'POST', token: b.token, body: { accept: false } })).status === 200, 'فشل رفض الإيجار');
  const [[rejectedRental]] = await db.query('SELECT status FROM rentals WHERE id = ?', [rejectedId]);
  const [[rejectedProperty]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.whole_reject]);
  assert(rejectedRental.status === 'rejected' && rejectedProperty.availability_status === 'available', 'الرفض لم يحرر الوحدات أو يعِد العقار للمتاح');
  assert((await request('/properties', { token: b.token })).data.some((item) => item.id === properties.whole_reject), 'لم يعد العقار للبحث بعد رفض الطلب');
  const [[rejectedEmail]] = await db.query('SELECT COUNT(*) AS count FROM email_queue WHERE event_key = ?', [`rental_rejected:${rejectedId}`]);
  assert(Number(rejectedEmail.count) === 1, 'لم يسجل إشعار رفض المالك في طابور البريد');

  const atomicResponse = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.atomic, [a.id, e.id]) });
  assert(atomicResponse.status === 400, 'تم قبول القائمة الذرية التي تضم طالباً بلا محادثة');
  const [[atomicRows]] = await db.query('SELECT COUNT(*) AS count, COALESCE(SUM(units_used), 0) AS units FROM rentals WHERE property_id = ?', [properties.atomic]);
  assert(Number(atomicRows.count) === 0 && Number(atomicRows.units) === 0, 'فشل التحقق الذري ترك إيجارات أو حجز وحدات');

  const firstVisibilityRental = await request('/rentals', {
    method: 'POST',
    token: o.token,
    body: rentalBody(properties.visibility, [a.id]),
  });
  assert(firstVisibilityRental.status === 201, 'فشل إنشاء إيجار per_bed الأول');
  const firstVisibilityRentalId = firstVisibilityRental.data.rental_ids[0];
  assert(!(await request('/properties', { token: a.token })).data.some((item) => item.id === properties.visibility), 'ظهر العقار للطالب A وهو صاحب طلب pending');
  const bSearchAfterFirstPending = await request('/properties', { token: b.token });
  assert(Number(bSearchAfterFirstPending.data.find((item) => item.id === properties.visibility)?.available_units) === 2, 'الطالب B لا يرى متبقي 2 بعد طلب A');
  assert((await request(`/rentals/${firstVisibilityRentalId}/respond`, {
    method: 'POST',
    token: a.token,
    body: { accept: true },
  })).status === 200, 'فشل قبول إيجار الطالب A');
  assert(!(await request('/properties', { token: a.token })).data.some((item) => item.id === properties.visibility), 'ظهر العقار للطالب A بعد تفعيل إيجاره');
  assert(Number((await request('/properties', { token: c.token })).data.find((item) => item.id === properties.visibility)?.available_units) === 2, 'الطالب C لا يرى متبقي 2 بعد تفعيل إيجار A');

  const bVisibilityRental = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.visibility, [b.id]) });
  const cVisibilityRental = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.visibility, [c.id]) });
  assert(bVisibilityRental.status === 201 && cVisibilityRental.status === 201, 'فشل إنشاء إيجاري B وC');
  for (const [student, result] of [[b, bVisibilityRental], [c, cVisibilityRental]]) {
    assert((await request(`/rentals/${result.data.rental_ids[0]}/respond`, {
      method: 'POST',
      token: student.token,
      body: { accept: true },
    })).status === 200, `فشل قبول إيجار ${student === b ? 'B' : 'C'}`);
  }
  const [[visibilityStatus]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.visibility]);
  assert(visibilityStatus.availability_status === 'rented', 'عقار per_bed لم يتحول إلى rented بعد نفاد وحداته');
  for (const student of [a, b, c, d, e]) {
    assert(!(await request('/properties', { token: student.token })).data.some((item) => item.id === properties.visibility), 'عقار per_bed المكتمل ظهر في بحث طالب');
  }
  const ownerVisibility = (await request('/properties', { token: o.token })).data.find((item) => item.id === properties.visibility);
  assert(ownerVisibility?.availability_status === 'rented', 'المالك لا يرى العقار المكتمل');
  const ownerVisibilityRentals = await request('/rentals/mine', { token: o.token });
  assert(ownerVisibilityRentals.data.filter((item) => item.property_id === properties.visibility && item.status === 'active').length === 3, 'إيجارات المالك لا تعرض الطلاب الثلاثة للعقار');
  const directVisibility = await request(`/properties/${properties.visibility}`, { token: d.token });
  assert(directVisibility.status === 200 && directVisibility.data.availability_status === 'rented', 'الرابط المباشر للعقار المكتمل لا يعرض حالة عدم الإتاحة');
  const blockedVisibilityChat = await request('/chats/conversations', {
    method: 'POST',
    token: e.token,
    body: {
      user1_id: Math.min(o.id, e.id),
      user2_id: Math.max(o.id, e.id),
      property_id: properties.visibility,
    },
  });
  assert(
    blockedVisibilityChat.status === 400
      && (blockedVisibilityChat.body.message || blockedVisibilityChat.body.error?.message || '').includes('مؤجر'),
    `سُمح بإنشاء محادثة جديدة مع العقار المكتمل: ${blockedVisibilityChat.status} ${JSON.stringify(blockedVisibilityChat.body)}`
  );

  const fiveStudents = [a, b, c, d, e];
  response = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.four_beds, fiveStudents.map((student) => student.id)) });
  assert(response.status === 400 && response.body.error.message === 'عدد الطلاب يتجاوز الوحدات المتاحة حالياً', 'لم يُرفض طلب خمسة طلاب على أربع وحدات');
  response = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.four_beds, [a.id, b.id, c.id]) });
  assert(response.status === 201 && response.data.rental_ids.length === 3, 'اختيار ثلاثة طلاب لم ينشئ ثلاثة إيجارات مستقلة');
  const threeRentalIds = response.data.rental_ids;
  const [[afterThree]] = await db.query(
    `SELECT p.availability_status, p.total_units - COALESCE(SUM(CASE WHEN r.status IN ('pending', 'active') THEN r.units_used ELSE 0 END), 0) AS available_units
     FROM properties p LEFT JOIN rentals r ON r.property_id = p.id WHERE p.id = ? GROUP BY p.id`,
    [properties.four_beds]
  );
  assert(afterThree.availability_status === 'available' && Number(afterThree.available_units) === 1, 'لم تبق وحدة واحدة بعد ثلاثة إيجارات فردية معلقة');
  assert((await request('/properties', { token: d.token })).data.some((item) => item.id === properties.four_beds), 'العقار اختفى قبل نفاد الوحدات');

  for (let index = 0; index < threeRentalIds.length; index += 1) {
    const student = [a, b, c][index];
    assert((await request(`/rentals/${threeRentalIds[index]}/respond`, { method: 'POST', token: student.token, body: { accept: true } })).status === 200, `فشل قبول الإيجار الفردي ${index + 1}`);
  }
  response = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.four_beds, [d.id]) });
  assert(response.status === 201 && response.data.rental_ids.length === 1, 'فشل تأجير الوحدة الأخيرة');
  const lastRentalId = response.data.rental_ids[0];
  const [[fullPendingProperty]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.four_beds]);
  assert(fullPendingProperty.availability_status === 'rented', 'العقار لم يتوقف عن البحث عندما حجز pending كل الوحدات');
  assert((await request('/properties', { token: e.token })).data.every((item) => item.id !== properties.four_beds), 'العقار بقي في البحث بعد حجز آخر وحدة');
  assert((await request(`/rentals/${lastRentalId}/respond`, { method: 'POST', token: d.token, body: { accept: true } })).status === 200, 'فشل قبول الوحدة الأخيرة');

  const raceResults = await Promise.all([a, b, d].map((student) => request('/rentals', {
    method: 'POST', token: o.token, body: rentalBody(properties.race, [student.id]),
  })));
  const raceWinners = raceResults.filter((item) => item.status === 201).length;
  assert(raceWinners === 1, `سباق آخر وحدة لم يسمح بفائز واحد فقط: ${raceResults.map((item) => item.status).join(',')}`);
  const [[raceAvailability]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.race]);
  assert(raceAvailability.availability_status === 'rented', 'العقار في اختبار السباق لم يصبح rented');

  const cancelResponse = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.cancel, [a.id]) });
  assert(cancelResponse.status === 201, 'فشل إنشاء طلب الإلغاء');
  assert((await request(`/rentals/${cancelResponse.data.rental_id}/cancel`, { method: 'POST', token: o.token })).status === 200, 'فشل إلغاء pending');
  const [[cancelledProperty]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.cancel]);
  assert(cancelledProperty.availability_status === 'available', 'إلغاء pending لم يحرر الوحدة');
  assert((await request('/properties', { token: a.token })).data.some((item) => item.id === properties.cancel), 'لم يعد العقار للبحث بعد إلغاء الطلب');

  const external = await request(`/properties/${properties.external}/rent-external`, {
    method: 'POST', token: o.token, body: { units_used: 1 },
  });
  assert(external.status === 201, 'فشل التأجير الخارجي');
  const [[externalTenants]] = await db.query('SELECT COUNT(*) AS count FROM rental_tenants WHERE rental_id = ?', [external.data.rental_id]);
  const [[externalHidden]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.external]);
  assert(Number(externalTenants.count) === 0 && externalHidden.availability_status === 'rented', 'التأجير الخارجي لم يخف العقار أو أنشأ tenants');
  assert((await request(`/rentals/${external.data.rental_id}/end-external`, { method: 'POST', token: o.token })).status === 200, 'فشل إنهاء التأجير الخارجي');
  const [[externalProperty]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.external]);
  assert(externalProperty.availability_status === 'available', 'إنهاء التأجير الخارجي لم يفتح الوحدات');

  const workerPending = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.worker_pending, [a.id]) });
  assert(workerPending.status === 201 && Array.isArray(workerPending.data.rental_ids), `فشل إنشاء طلب العامل المعلق: ${JSON.stringify(workerPending.body)}`);
  const workerPendingId = workerPending.data.rental_ids[0];
  await db.query('UPDATE rentals SET expires_at = DATE_SUB(NOW(), INTERVAL 1 DAY) WHERE id = ?', [workerPendingId]);
  await runRentalMaintenance();
  const [[expired]] = await db.query('SELECT status FROM rentals WHERE id = ?', [workerPendingId]);
  const [[workerPendingProperty]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.worker_pending]);
  assert(expired.status === 'expired' && workerPendingProperty.availability_status === 'available', 'pending المنتهي لم يصبح expired أو لم يحرر الوحدة');

  const activeForWorker = await request('/rentals', { method: 'POST', token: o.token, body: rentalBody(properties.worker_active, [a.id]) });
  assert(activeForWorker.status === 201 && Array.isArray(activeForWorker.data.rental_ids), `فشل إنشاء الإيجار النشط للعامل: ${JSON.stringify(activeForWorker.body)}`);
  const activeId = activeForWorker.data.rental_ids[0];
  await request(`/rentals/${activeId}/respond`, { method: 'POST', token: a.token, body: { accept: true } });
  assert((await request(`/properties/${properties.worker_active}/pause`, { method: 'POST', token: o.token })).status === 200, 'فشل إيقاف عقار إيجاره سينتهي بواسطة العامل');
  await db.query('UPDATE rentals SET end_date = DATE_SUB(CURDATE(), INTERVAL 1 DAY) WHERE id = ?', [activeId]);
  const originalQuery = db.query.bind(db);
  let pendingWorkerScans = 0;
  db.query = (...args) => {
    if (typeof args[0] === 'string' && args[0].includes("WHERE r.status = 'pending' AND r.expires_at <= NOW()")) {
      pendingWorkerScans += 1;
    }
    return originalQuery(...args);
  };
  await Promise.all([runRentalMaintenance(), runRentalMaintenance()]);
  db.query = originalQuery;
  assert(pendingWorkerScans === 1, `عامل الإيجارات بدأ دورات متداخلة (${pendingWorkerScans} فحوصات pending)`);
  const [[ended]] = await db.query('SELECT status FROM rentals WHERE id = ?', [activeId]);
  const [[needsUpdate]] = await db.query('SELECT availability_status FROM properties WHERE id = ?', [properties.worker_active]);
  assert(ended.status === 'ended' && needsUpdate.availability_status === 'needs_update', 'worker لم ينْهِ الإيجار أو يضع needs_update');
  assert((await request('/properties', { token: a.token })).data.every((item) => item.id !== properties.worker_active), 'العقار المنتهي مع needs_update ظهر في البحث');
  const [[needsUpdateEmail]] = await db.query('SELECT COUNT(*) AS count FROM email_queue WHERE event_key = ?', [`property_needs_update:${properties.worker_active}`]);
  assert(Number(needsUpdateEmail.count) === 1, 'worker كرر إشعار needs_update');

  const mine = await request('/rentals/mine', { token: a.token });
  assert(!JSON.stringify(mine.body).match(/phone|email/i), 'رد rentals/mine يحتوي phone أو email');
  const aRentalRows = mine.data;
  const aWholeRental = aRentalRows.find((rental) => rental.id === wholeRentalId);
  assert(aWholeRental?.property_main_image && aWholeRental.property_address && aWholeRental.rental_type === 'whole'
    && aWholeRental.owner_name === 'test_owner_o' && aWholeRental.other_party_name === 'test_owner_o'
    && aWholeRental.conversation_id,
  'GET /rentals/mine ينقصه بيانات العقار أو الطرف الآخر أو المحادثة');
  const ownerRentalRows = (await request('/rentals/mine', { token: o.token })).data;
  const ownerWholeRental = ownerRentalRows.find((rental) => rental.id === wholeRentalId);
  assert(ownerWholeRental?.student_name === 'test_student_a' && ownerWholeRental.student_university
    && ownerWholeRental.other_party_name === 'test_student_a',
  'GET /rentals/mine للمالك ينقصه اسم الطالب أو جامعته');
  assert(!JSON.stringify(ownerRentalRows).match(/phone|email/i), 'رد إيجارات المالك يحتوي phone أو email');
  const wholeDetails = await request(`/rentals/${wholeRentalId}`, { token: a.token });
  assert(wholeDetails.status === 200 && wholeDetails.data.property_main_image && wholeDetails.data.rental_type === 'whole'
    && wholeDetails.data.property_address && wholeDetails.data.other_party_name === 'test_owner_o'
    && wholeDetails.data.tenants[0]?.student_name === 'test_student_a',
  'GET /rentals/:id ينقصه تفاصيل العقار أو الطرف الآخر');
  assert(!JSON.stringify(wholeDetails.body).match(/phone|email/i), 'رد rentals/:id يحتوي phone أو email');
  const detail = await request(`/rentals/${lastRentalId}`, { token: e.token });
  assert(detail.status === 403, 'IDOR في تفاصيل الإيجار');
  assert((await request(`/rentals/${lastRentalId}`, { token: users.admin_x.token })).status === 200, 'الأدمن لا يستطيع عرض الإيجار');
  assert((await request('/admin/rentals', { token: users.admin_x.token })).status === 200, 'قائمة إيجارات الأدمن فشلت');

  const cleanupResult = await cleanup();
  console.log(JSON.stringify({
    status: 'passed',
    whole_multiple_rejected: true,
    per_bed_three_rentals: threeRentalIds.length,
    final_unit_rented: true,
    atomic_failure_rolled_back: true,
    race_winners: raceWinners,
    worker_expiry_and_end: true,
    worker_overlap_prevented: pendingWorkerScans === 1,
    cleanup: cleanupResult,
  }));
} catch (error) {
  console.error(`Rental test failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  try { await cleanup(); } catch (cleanupError) { console.error(`Rental cleanup failed: ${cleanupError.message}`); }
  process.exitCode = 1;
} finally {
  stopServer();
  await db.end();
}
