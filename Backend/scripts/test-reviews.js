import { spawn } from 'node:child_process';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import db from '../src/config/db.js';
import { runRentalMaintenance } from '../src/services/rentalWorker.js';

dotenv.config();

if (!process.env.DB_NAME || process.env.DB_NAME.toLowerCase() === 'studystay') {
  throw new Error('اضبط DB_NAME على قاعدة اختبار مؤقتة غير studystay قبل تشغيل الاختبار.');
}

const port = Number(process.env.TEST_PORT || 5077);
const baseUrl = `http://127.0.0.1:${port}/api/v1`;
let serverProcess;
const users = {};
const properties = {};
const rentals = {};
const reviewIds = {};
let universityId;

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
  const email = `test_review_${key}@example.invalid`;
  const [result] = await db.query(
    `INSERT INTO users (name, email, role, phone, university_id, email_verified, token_version)
     VALUES (?, ?, ?, ?, ?, ?, 0)`,
    [`test_${key}`, email, role, '01000000000', universityId, verified ? 1 : 0]
  );
  users[key] = { id: Number(result.insertId), email, role, token_version: 0 };
  users[key].token = tokenFor(users[key]);
};

const createProperty = async (key, rentalType = 'per_bed', totalUnits = 3) => {
  const [result] = await db.query(
    `INSERT INTO properties
     (owner_id, title, description, city, address, university_id, rent, rooms, image,
      approval_status, rental_type, total_units, availability_status)
     VALUES (?, ?, 'test review property description', 'القاهرة', 'test review address', ?, 2000, 2,
       'https://example.invalid/review.jpg', 'approved', ?, ?, 'available')`,
    [users.owner.id, `test_review_${key}`, universityId, rentalType, totalUnits]
  );
  properties[key] = Number(result.insertId);
  return properties[key];
};

const createRental = async (key, propertyId, student, {
  source = 'platform',
  status = 'ended',
  unitsUsed = 1,
  endDate = '2025-01-01',
  deadline = '2035-01-31 23:59:59',
} = {}) => {
  const [result] = await db.query(
    `INSERT INTO rentals
     (property_id, owner_id, source, status, units_used, start_date, end_date,
      expires_at, review_window_ends_at)
     VALUES (?, ?, ?, ?, ?, '2024-01-01', ?, NULL, ?)`,
    [propertyId, users.owner.id, source, status, unitsUsed, endDate, source === 'platform' ? deadline : null]
  );
  rentals[key] = Number(result.insertId);
  await db.query(
    "INSERT INTO rental_tenants (rental_id, student_id, status, responded_at) VALUES (?, ?, 'accepted', NOW())",
    [rentals[key], student.id]
  );
  return rentals[key];
};

const cleanup = async () => {
  const [testUsers] = await db.query("SELECT id FROM users WHERE email LIKE 'test_review_%@example.invalid'");
  const userIds = testUsers.map(({ id }) => Number(id));
  if (userIds.length) {
    const [testProperties] = await db.query("SELECT id FROM properties WHERE title LIKE 'test_review_%'");
    const propertyIds = testProperties.map(({ id }) => Number(id));
    if (propertyIds.length) {
      const [rentalRows] = await db.query('SELECT id FROM rentals WHERE property_id IN (?)', [propertyIds]);
      const rentalIds = rentalRows.map(({ id }) => Number(id));
      if (rentalIds.length) {
        await db.query('DELETE FROM rental_reviews WHERE rental_id IN (?)', [rentalIds]);
        await db.query('DELETE FROM rental_tenants WHERE rental_id IN (?)', [rentalIds]);
        await db.query('DELETE FROM rentals WHERE id IN (?)', [rentalIds]);
      }
      await db.query('DELETE FROM property_images WHERE property_id IN (?)', [propertyIds]);
      await db.query('DELETE FROM properties WHERE id IN (?)', [propertyIds]);
    }
    await db.query('DELETE FROM reports WHERE reporter_id IN (?)', [userIds]);
    await db.query('DELETE FROM reviews WHERE student_id IN (?) OR owner_id IN (?)', [userIds, userIds]);
    await db.query('DELETE FROM email_queue WHERE user_id IN (?)', [userIds]);
    await db.query('DELETE FROM notifications WHERE user_id IN (?)', [userIds]);
    await db.query('DELETE FROM users WHERE id IN (?)', [userIds]);
  }

  const [[remaining]] = await db.query(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE email LIKE 'test_review_%@example.invalid') AS users,
       (SELECT COUNT(*) FROM properties WHERE title LIKE 'test_review_%') AS properties,
       (SELECT COUNT(*) FROM rentals WHERE id IN (SELECT id FROM rentals WHERE property_id IN
         (SELECT id FROM properties WHERE title LIKE 'test_review_%'))) AS rentals,
       (SELECT COUNT(*) FROM rental_reviews WHERE rental_id IN
         (SELECT id FROM rentals WHERE property_id IN
           (SELECT id FROM properties WHERE title LIKE 'test_review_%'))) AS rental_reviews,
       (SELECT COUNT(*) FROM reviews WHERE student_id IN
         (SELECT id FROM users WHERE email LIKE 'test_review_%@example.invalid')) AS legacy_reviews,
       (SELECT COUNT(*) FROM reports WHERE reporter_id IN (?)) AS review_reports`,
    [userIds.length ? userIds : [0]]
  );
  assert(Object.values(remaining).every((count) => Number(count) === 0), `بقيت بيانات تقييم اختبارية: ${JSON.stringify(remaining)}`);
  return remaining;
};

const expectStatus = (response, expected, message) => {
  assert(response.status === expected, `${message}: expected ${expected}, got ${response.status}`);
};

try {
  await cleanup();
  const [[university]] = await db.query('SELECT id FROM universities ORDER BY id LIMIT 1');
  assert(university, 'قاعدة الاختبار لا تحتوي جامعة');
  universityId = Number(university.id);

  await createUser('owner', 'owner');
  await createUser('student_a', 'student');
  await createUser('student_b', 'student');
  await createUser('student_c', 'student');
  await createUser('stranger', 'student');
  await createUser('admin', 'admin');
  await createUser('unverified', 'student', false);

  await createProperty('per_bed');
  await createProperty('whole', 'whole', 1);
  await createProperty('expired', 'whole', 1);
  await createProperty('worker', 'whole', 1);
  await createRental('student_a_ended', properties.per_bed, users.student_a, { endDate: '2025-01-01' });
  await createRental('student_b_active', properties.per_bed, users.student_b, {
    status: 'active',
    endDate: '2035-01-01',
    deadline: null,
  });
  await createRental('student_c_active', properties.per_bed, users.student_c, {
    status: 'active',
    endDate: '2035-01-01',
    deadline: null,
  });
  await createRental('pending', properties.whole, users.student_a, {
    status: 'pending',
    endDate: '2035-01-01',
    deadline: null,
  });
  await createRental('external', properties.whole, users.student_a, {
    source: 'external',
    status: 'ended',
    deadline: null,
  });
  await createRental('expired_window', properties.expired, users.student_b);
  await createRental('worker_ending', properties.worker, users.student_c, {
    status: 'active',
    endDate: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
    deadline: null,
  });

  await startServer();

  let response = await request(`/rentals/${rentals.pending}/reviews`, {
    method: 'POST', token: users.student_a.token, body: { rating: 5 },
  });
  expectStatus(response, 400, 'التقييم قبل انتهاء الإيجار');

  response = await request(`/rentals/${rentals.external}/reviews`, {
    method: 'POST', token: users.student_a.token, body: { rating: 5 },
  });
  expectStatus(response, 400, 'التقييم الخارجي');

  response = await request(`/rentals/${rentals.student_a_ended}/reviews`, {
    method: 'POST', token: users.stranger.token, body: { rating: 5 },
  });
  expectStatus(response, 403, 'مستخدم غير مشارك');

  response = await request(`/rentals/${rentals.student_a_ended}/reviews`, {
    method: 'POST', token: users.unverified.token, body: { rating: 5 },
  });
  expectStatus(response, 403, 'مستخدم غير متحقق');
  assert(response.body.error?.code === 'EMAIL_NOT_VERIFIED', 'رمز رفض البريد غير المتحقق غير صحيح');

  response = await request(`/rentals/${rentals.student_a_ended}/reviews`, {
    method: 'POST', token: users.student_a.token, body: { rating: 6 },
  });
  expectStatus(response, 400, 'تقييم خارج النطاق');

  response = await request(`/rentals/${rentals.student_a_ended}/reviews`, {
    method: 'POST',
    token: users.student_a.token,
    body: { rating: 4, comment: '<script>alert(1)</script> تجربة جيدة' },
  });
  expectStatus(response, 201, 'التقييم الأول');
  reviewIds.student_a = Number(response.data.review.id);
  assert(response.data.review.status === 'hidden' && response.data.revealed === false, 'التقييم الأول لم يظل مخفيًا');

  const ownerStatus = await request(`/rentals/${rentals.student_a_ended}/reviews-status`, { token: users.owner.token });
  expectStatus(ownerStatus, 200, 'حالة التقييم للمالك');
  assert(ownerStatus.data.my_review === null, 'تسرب تقييم الطالب إلى المالك قبل الكشف');
  assert(ownerStatus.data.pending_reviewers.includes('المالك'), 'حالة التقييم لم توضح أن المالك لم يقيّم');

  const hiddenOwnerReviews = await request(`/users/${users.owner.id}/reviews`);
  expectStatus(hiddenOwnerReviews, 200, 'قائمة تقييمات المالك قبل الكشف');
  assert(!hiddenOwnerReviews.data.reviews.some((review) => review.id === String(reviewIds.student_a)), 'ظهر تقييم مخفي للعامة');
  for (const student of [users.student_b, users.student_c]) {
    const activeStatus = await request(`/rentals/${student === users.student_b ? rentals.student_b_active : rentals.student_c_active}/reviews-status`, {
      token: student.token,
    });
    expectStatus(activeStatus, 200, 'حالة إيجار نشط مستقل');
    assert(activeStatus.data.eligible === false && activeStatus.data.my_review === null, 'تقييم إيجار واحد أثّر على إيجار آخر');
  }

  response = await request(`/rentals/${rentals.student_a_ended}/reviews`, {
    method: 'POST', token: users.student_a.token, body: { rating: 4 },
  });
  expectStatus(response, 409, 'تكرار تقييم الطرف');

  response = await request(`/rentals/${rentals.student_a_ended}/reviews`, {
    method: 'POST', token: users.owner.token, body: { rating: 3, comment: 'تجربة إيجار جيدة' },
  });
  expectStatus(response, 201, 'تقييم الطرف الثاني');
  reviewIds.owner = Number(response.data.review.id);
  assert(response.data.revealed === true, 'لم يتم كشف التقييمين بعد إرسال الثاني');

  let propertyReviews = await request(`/properties/${properties.per_bed}/reviews?page=1&limit=20`);
  expectStatus(propertyReviews, 200, 'قائمة تقييمات العقار');
  assert(propertyReviews.data.reviews.length === 1, 'لم يظهر تقييم الطالب للمالك بعد الكشف');
  assert(propertyReviews.body.meta?.total === 1, 'بيانات pagination غير موجودة');
  assert(!JSON.stringify(propertyReviews.body).match(/01000000000|@example\.invalid|owner_email|owner_phone/i), 'تسرب هاتف أو بريد إلكتروني في التقييمات');

  const studentReviews = await request(`/users/${users.student_a.id}/reviews`, { token: users.student_a.token });
  expectStatus(studentReviews, 200, 'قائمة تقييمات الطالب المسجل');
  assert(studentReviews.data.reviews.some((review) => review.direction === 'owner_to_student'), 'لم يظهر تقييم المالك للطالب');
  response = await request(`/users/${users.student_a.id}/reviews`);
  expectStatus(response, 401, 'قائمة تقييمات الطالب للزائر');

  const endWindowReview = await request(`/rentals/${rentals.expired_window}/reviews`, {
    method: 'POST', token: users.student_b.token, body: { rating: 2, comment: 'تقييم قبل انتهاء المهلة' },
  });
  expectStatus(endWindowReview, 201, 'تقييم قبل انتهاء نافذة التقييم');
  reviewIds.student_b = Number(endWindowReview.data.review.id);
  await db.query('UPDATE rentals SET review_window_ends_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = ?', [rentals.expired_window]);
  const [[baselineRevealNotifications]] = await db.query(
    "SELECT COUNT(*) AS count FROM notifications WHERE user_id IN (?, ?) AND title = 'ظهرت التقييمات'",
    [users.owner.id, users.student_b.id]
  );
  const [[baselineEndNotifications]] = await db.query(
    "SELECT COUNT(*) AS count FROM notifications WHERE user_id IN (?, ?) AND title = 'انتهى الإيجار، أضف تقييمك'",
    [users.owner.id, users.student_c.id]
  );
  await Promise.all([runRentalMaintenance(), runRentalMaintenance()]);
  const [[expiredRental]] = await db.query('SELECT reviews_revealed_at FROM rentals WHERE id = ?', [rentals.expired_window]);
  assert(expiredRental.reviews_revealed_at, 'العامل لم يكشف التقييم بعد انتهاء المهلة');
  response = await request(`/rentals/${rentals.expired_window}/reviews`, {
    method: 'POST', token: users.owner.token, body: { rating: 5 },
  });
  expectStatus(response, 400, 'التقييم بعد انتهاء المهلة');
  const [[revealNotifications]] = await db.query(
    `SELECT COUNT(*) AS count FROM notifications
     WHERE user_id IN (?, ?) AND title = 'ظهرت التقييمات'`,
    [users.owner.id, users.student_b.id]
  );
  assert(Number(revealNotifications.count) - Number(baselineRevealNotifications.count) === 2, 'الإشعارات تكررت عند تشغيل العامل بالتزامن');
  const [[revealEmails]] = await db.query(
    "SELECT COUNT(*) AS count FROM email_queue WHERE event_key LIKE ?",
    [`rental_reviews_revealed:${rentals.expired_window}:%`]
  );
  assert(Number(revealEmails.count) === 2, 'رسائل البريد الخاصة بالكشف تكررت أو لم تُسجل');
  const [[workerEndedRental]] = await db.query(
    'SELECT status, review_window_ends_at FROM rentals WHERE id = ?',
    [rentals.worker_ending]
  );
  assert(workerEndedRental.status === 'ended' && workerEndedRental.review_window_ends_at, 'العامل لم يحدد مهلة التقييم عند إنهاء الإيجار');
  const [[endNotifications]] = await db.query(
    `SELECT COUNT(*) AS count FROM notifications
     WHERE user_id IN (?, ?) AND title = 'انتهى الإيجار، أضف تقييمك'`,
    [users.owner.id, users.student_c.id]
  );
  const [[endingRentalState]] = await db.query(
    'SELECT status, end_date, review_window_ends_at FROM rentals WHERE id = ?',
    [rentals.worker_ending]
  );
  assert(
    Number(endNotifications.count) - Number(baselineEndNotifications.count) === 2,
    `إشعار فتح التقييم لم يصل للطرفين مرة واحدة (count=${endNotifications.count}, state=${JSON.stringify(endingRentalState)})`
  );
  const [[endEmails]] = await db.query(
    "SELECT COUNT(*) AS count FROM email_queue WHERE event_key LIKE ?",
    [`rental_ended_review_open:${rentals.worker_ending}:%`]
  );
  assert(Number(endEmails.count) === 2, 'رسائل البريد عند انتهاء الإيجار غير سليمة');
  const expiredRevealedReviews = await request(`/properties/${properties.expired}/reviews`);
  assert(
    expiredRevealedReviews.data.reviews.some((review) => review.id === String(reviewIds.student_b)),
    'التقييم لم يظهر بعد انتهاء نافذته'
  );
  assert(expiredRevealedReviews.data.averageRating === 2, 'المتوسط قبل إخفاء التقييم غير صحيح');

  const [legacyInsert] = await db.query(
    'INSERT INTO reviews (student_id, owner_id, property_id, rating, comment) VALUES (?, ?, ?, 5, ?)',
    [users.student_c.id, users.owner.id, properties.per_bed, 'تقييم قديم محفوظ']
  );
  const legacyReviews = await request(`/properties/${properties.per_bed}/reviews`);
  assert(legacyReviews.data.reviews.some((review) => review.review_type === 'legacy' && review.id === String(legacyInsert.insertId)), 'التقييم القديم لم يظهر كـ legacy');

  response = await request('/reports', {
    method: 'POST',
    token: users.student_a.token,
    body: {
      target_type: 'review',
      target_id: Number(legacyInsert.insertId),
      review_type: 'legacy',
      reason: 'inappropriate',
      details: 'بلاغ تقييم قديم',
    },
  });
  expectStatus(response, 201, 'إنشاء بلاغ تقييم قديم');
  const [[legacyReport]] = await db.query(
    'SELECT id FROM reports WHERE target_key = ?',
    [`review:legacy:${legacyInsert.insertId}`]
  );
  assert(legacyReport, 'لم يُحفظ بلاغ التقييم القديم بنوعه الصحيح');
  const adminLegacyReport = await request('/admin/reports?target_type=review', { token: users.admin.token });
  assert(
    adminLegacyReport.data.some((report) => report.id === legacyReport.id
      && report.review_comment === 'تقييم قديم محفوظ'
      && report.review_author_name === 'test_student_c'),
    'تفاصيل بلاغ التقييم القديم لا تظهر في لوحة البلاغات'
  );
  response = await request(`/admin/reports/${legacyReport.id}/review`, {
    method: 'POST',
    token: users.admin.token,
    body: { action: 'remove_target' },
  });
  expectStatus(response, 200, 'إخفاء تقييم قديم من البلاغ');
  const legacyRemoved = await request(`/properties/${properties.per_bed}/reviews`);
  assert(
    !legacyRemoved.data.reviews.some((review) => review.review_type === 'legacy'),
    'ظل التقييم القديم ظاهرًا بعد إخفائه من البلاغ'
  );
  response = await request(`/admin/reviews/${legacyInsert.insertId}/remove`, {
    method: 'POST',
    token: users.admin.token,
    body: { review_type: 'legacy' },
  });
  expectStatus(response, 200, 'إخفاء تقييم قديم من شاشة إدارة التقييمات');

  response = await request('/reviews', { method: 'POST', body: {} });
  expectStatus(response, 410, 'إيقاف POST القديم');

  response = await request('/reports', {
    method: 'POST',
    token: users.student_c.token,
    body: { target_type: 'review', target_id: reviewIds.student_a, reason: 'inappropriate', details: 'بلاغ اختبار' },
  });
  expectStatus(response, 201, 'إنشاء بلاغ تقييم');
  const [[report]] = await db.query('SELECT id FROM reports WHERE target_key = ?', [`review:${reviewIds.student_a}`]);
  assert(report, 'لم يُحفظ بلاغ التقييم');

  response = await request(`/admin/reviews/${reviewIds.student_b}/remove`, {
    method: 'POST', token: users.admin.token,
  });
  expectStatus(response, 200, 'إخفاء التقييم بواسطة الأدمن');
  const removed = await request(`/properties/${properties.expired}/reviews`);
  assert(!removed.data.reviews.some((review) => review.id === String(reviewIds.student_b)), 'ظهر التقييم المحذوف');
  assert(removed.data.totalReviews === 0 && removed.data.averageRating === 0, 'التقييم المحذوف بقي في المتوسط أو العدد');

  const propertyReviewsAfterRemoval = await request(`/properties/${properties.per_bed}/reviews`);
  assert(propertyReviewsAfterRemoval.data.reviews.length === 1, 'التقييم الظاهر لم يبقَ بعد إخفاء التقييم legacy');
  assert(propertyReviewsAfterRemoval.data.averageRating === 4, 'المتوسط لا يستثني تقييم legacy المخفي');
  const removedAdminReviews = await request(`/admin/reviews?status=removed`, { token: users.admin.token });
  assert(removedAdminReviews.data.some((review) => review.id === reviewIds.student_b), 'قائمة الأدمن لا تعرض التقييم المحذوف');
  assert(
    removedAdminReviews.data.some((review) => review.review_type === 'legacy' && review.id === Number(legacyInsert.insertId)),
    'قائمة الأدمن لا تعرض التقييم legacy المخفي'
  );

  const reviewResponseWithoutSensitiveData = JSON.stringify([
    hiddenOwnerReviews.body,
    ownerStatus.body,
    studentReviews.body,
    propertyReviewsAfterRemoval.body,
  ]);
  assert(!reviewResponseWithoutSensitiveData.match(/01000000000|@example\.invalid|owner_email|owner_phone/i), 'تسرب بيانات شخصية من endpoints التقييم');

  const [remainingTestRentals] = await db.query(
    'SELECT id, status FROM rentals WHERE id IN (?, ?, ?) ORDER BY id',
    [rentals.student_b_active, rentals.student_c_active, rentals.student_a_ended]
  );
  assert(remainingTestRentals.length === 3 && remainingTestRentals.filter((rental) => rental.status === 'active').length === 2, 'تقييم إيجار واحد أثّر على الإيجارات الأخرى في per_bed');

  console.log('test-reviews.js: جميع اختبارات التقييم نجحت.');
} finally {
  stopServer();
  try {
    const remaining = await cleanup();
    console.log(`تنظيف test-reviews: ${JSON.stringify(remaining)}`);
  } finally {
    await db.end();
  }
}
