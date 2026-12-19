import dotenv from 'dotenv';
import db from '../src/config/db.js';
import { getStats } from '../src/controllers/adminController.js';
import { runRentalMaintenance } from '../src/services/rentalWorker.js';

dotenv.config();

if (!process.env.DB_NAME || process.env.DB_NAME.toLowerCase() === 'studystay') {
  throw new Error('اضبط DB_NAME على قاعدة اختبار مؤقتة غير studystay قبل تشغيل الاختبار.');
}

const userEmailPattern = 'testreminders_%@example.invalid';
const propertyTitlePattern = 'testreminders_%';
const users = {};
const properties = {};
const rentals = {};
let failedError;

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const createUser = async (key, role, {
  verified = true,
  suspended = false,
  emailNotifications = true,
} = {}) => {
  const email = `testreminders_${key}_${Date.now()}@example.invalid`;
  const [result] = await db.query(
    `INSERT INTO users
     (name, email, role, phone, email_verified, is_suspended, email_notifications)
     VALUES (?, ?, ?, '01000000000', ?, ?, ?)`,
    [`test_reminders_${key}`, email, role, verified ? 1 : 0, suspended ? 1 : 0, emailNotifications ? 1 : 0]
  );
  users[key] = { id: Number(result.insertId), email };
  return users[key];
};

const createProperty = async (key, owner, {
  availabilityStatus = 'available',
  needsUpdateDaysAgo,
} = {}) => {
  const [result] = await db.query(
    `INSERT INTO properties
     (owner_id, title, description, city, address, rent, approval_status,
      rental_type, total_units, availability_status, needs_update_at)
     VALUES (?, ?, 'test reminder property', 'القاهرة', 'عنوان اختبار', 1500,
             'approved', 'per_bed', 10, ?, NULL)`,
    [owner.id, `testreminders_${key}`, availabilityStatus]
  );
  const propertyId = Number(result.insertId);
  properties[key] = propertyId;
  if (needsUpdateDaysAgo !== undefined) {
    await db.query(
      `UPDATE properties
       SET needs_update_at = DATE_SUB(NOW(), INTERVAL ? DAY)
       WHERE id = ?`,
      [needsUpdateDaysAgo, propertyId]
    );
  }
  return propertyId;
};

const createRental = async (key, owner, propertyId, student, {
  source = 'platform',
  status = 'active',
  tenantStatus = 'accepted',
} = {}) => {
  const [result] = await db.query(
    `INSERT INTO rentals
     (property_id, owner_id, source, status, units_used, start_date, end_date, expires_at)
     VALUES (?, ?, ?, ?, 1, DATE_SUB(CURDATE(), INTERVAL 30 DAY),
             DATE_ADD(CURDATE(), INTERVAL 30 DAY),
             IF(? = 'pending', DATE_ADD(NOW(), INTERVAL 7 DAY), NULL))`,
    [propertyId, owner.id, source, status, status]
  );
  const rentalId = Number(result.insertId);
  rentals[key] = rentalId;
  if (student) {
    await db.query(
      'INSERT INTO rental_tenants (rental_id, student_id, status, responded_at) VALUES (?, ?, ?, NULL)',
      [rentalId, student.id, tenantStatus]
    );
  }
  return rentalId;
};

const setEndOffset = async (rentalId, offsetDays) => {
  await db.query(
    'UPDATE rentals SET end_date = DATE_ADD(CURDATE(), INTERVAL ? DAY) WHERE id = ?',
    [offsetDays, rentalId]
  );
};

const setPastEnd = async (rentalId) => {
  await db.query(
    'UPDATE rentals SET end_date = DATE_SUB(CURDATE(), INTERVAL 1 DAY) WHERE id = ?',
    [rentalId]
  );
};

const setCreatedAge = async (rentalId, daysAgo, expiresInDays) => {
  await db.query(
    `UPDATE rentals
     SET created_at = DATE_SUB(NOW(), INTERVAL ? DAY),
         expires_at = DATE_ADD(NOW(), INTERVAL ? DAY)
     WHERE id = ?`,
    [daysAgo, expiresInDays, rentalId]
  );
};

const setEndedAge = async (rentalId, daysAgo) => {
  await db.query(
    `UPDATE rentals
     SET end_date = DATE_SUB(CURDATE(), INTERVAL ? DAY),
         review_window_ends_at = DATE_ADD(
           DATE_SUB(CURDATE(), INTERVAL ? DAY), INTERVAL 30 DAY
         )
     WHERE id = ?`,
    [daysAgo, daysAgo, rentalId]
  );
};

const addReview = async (rentalId, reviewer, reviewee, direction) => {
  await db.query(
    `INSERT INTO rental_reviews (rental_id, reviewer_id, reviewee_id, direction, rating, status)
     VALUES (?, ?, ?, ?, 5, 'visible')`,
    [rentalId, reviewer.id, reviewee.id, direction]
  );
};

const countReminders = async ({ rentalId = null, propertyId = null, kind, userId }) => {
  const [[row]] = await db.query(
    `SELECT COUNT(*) AS count FROM rental_reminders
     WHERE rental_id <=> ? AND property_id <=> ? AND kind = ? AND user_id = ?`,
    [rentalId, propertyId, kind, userId]
  );
  return Number(row.count);
};

const countNotifications = async (userId, title) => {
  const [[row]] = await db.query(
    'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND title = ?',
    [userId, title]
  );
  return Number(row.count);
};

const emailEvent = (kind, subjectId, userId) => `rental_reminder:${kind}:${subjectId}:${userId}`;

const assertEmailSkip = async (userId, eventKey, reason) => {
  const [[row]] = await db.query(
    'SELECT status, last_error FROM email_queue WHERE user_id = ? AND event_key = ?',
    [userId, eventKey]
  );
  assert(row?.status === 'skipped' && row.last_error === reason,
    `لم يتم تخطي البريد بالسبب ${reason}: ${JSON.stringify(row)}`);
};

const makeStatsResponse = () => ({
  statusCode: 200,
  data: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(data) {
    this.data = data;
    return this;
  },
});

const cleanup = async () => {
  const [testUsers] = await db.query('SELECT id FROM users WHERE email LIKE ?', [userEmailPattern]);
  const userIds = testUsers.map(({ id }) => Number(id));
  const [testProperties] = await db.query('SELECT id FROM properties WHERE title LIKE ?', [propertyTitlePattern]);
  const propertyIds = testProperties.map(({ id }) => Number(id));
  let rentalIds = [];
  if (propertyIds.length) {
    const [rows] = await db.query('SELECT id FROM rentals WHERE property_id IN (?)', [propertyIds]);
    rentalIds = rows.map(({ id }) => Number(id));
  }

  if (rentalIds.length) {
    await db.query('DELETE FROM rental_reminders WHERE rental_id IN (?)', [rentalIds]);
    await db.query('DELETE FROM rentals WHERE id IN (?)', [rentalIds]);
  }
  if (propertyIds.length) {
    await db.query('DELETE FROM rental_reminders WHERE property_id IN (?)', [propertyIds]);
    await db.query('DELETE FROM properties WHERE id IN (?)', [propertyIds]);
  }
  if (userIds.length) {
    await db.query('DELETE FROM email_queue WHERE user_id IN (?)', [userIds]);
    await db.query('DELETE FROM notifications WHERE user_id IN (?)', [userIds]);
    await db.query('DELETE FROM users WHERE id IN (?)', [userIds]);
  }

  const [[remaining]] = await db.query(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE email LIKE ?) AS users,
       (SELECT COUNT(*) FROM properties WHERE title LIKE ?) AS properties,
       (SELECT COUNT(*) FROM rental_reminders WHERE user_id IN (
         SELECT id FROM users WHERE email LIKE ?
       )) AS reminders,
       (SELECT COUNT(*) FROM notifications WHERE user_id IN (
         SELECT id FROM users WHERE email LIKE ?
       )) AS notifications,
       (SELECT COUNT(*) FROM email_queue WHERE user_id IN (
         SELECT id FROM users WHERE email LIKE ?
       )) AS email_queue`,
    [userEmailPattern, propertyTitlePattern, userEmailPattern, userEmailPattern, userEmailPattern]
  );
  assert(Object.values(remaining).every((count) => Number(count) === 0),
    `بقيت بيانات اختبارية: ${JSON.stringify(remaining)}`);
  return remaining;
};

try {
  await cleanup();

  users.owner = await createUser('owner', 'owner');
  users.student = await createUser('student', 'student');
  users.suspended_owner = await createUser('suspended_owner', 'owner', { suspended: true });
  users.unverified_student = await createUser('unverified_student', 'student', { verified: false });
  users.email_off_student = await createUser('email_off_student', 'student', { emailNotifications: false });
  users.capped_student = await createUser('capped_student', 'student');
  users.pending_student = await createUser('pending_student', 'student');
  users.responded_student = await createUser('responded_student', 'student');
  users.review_7_student = await createUser('review_7_student', 'student');
  users.review_25_student = await createUser('review_25_student', 'student');
  users.expired_review_student = await createUser('expired_review_student', 'student');

  const endingProperty = await createProperty('ending', users.owner);
  const endingRental = await createRental('ending', users.owner, endingProperty, users.student);
  await setEndOffset(endingRental, 8);
  await runRentalMaintenance();
  assert(await countReminders({
    rentalId: endingRental, kind: 'rental_ending_soon', userId: users.owner.id,
  }) === 0, 'أُرسل تذكير انتهاء قبل اليوم السابع');
  assert(await countReminders({
    rentalId: endingRental, kind: 'rental_ending_soon', userId: users.student.id,
  }) === 0, 'أُرسل تذكير انتهاء للطالب قبل اليوم السابع');

  await setEndOffset(endingRental, 7);
  for (let index = 0; index < 5; index += 1) await runRentalMaintenance();
  await Promise.all([runRentalMaintenance(), runRentalMaintenance()]);
  for (const user of [users.owner, users.student]) {
    assert(await countReminders({
      rentalId: endingRental, kind: 'rental_ending_soon', userId: user.id,
    }) === 1, 'تكرر تذكير انتهاء الإيجار');
    assert(await countNotifications(user.id, 'الإيجار يقترب من نهايته') === 1,
      'لم ينشأ إشعار داخلي واحد لتذكير انتهاء الإيجار');
    const [[email]] = await db.query(
      'SELECT COUNT(*) AS count FROM email_queue WHERE user_id = ? AND event_key = ?',
      [user.id, emailEvent('rental_ending_soon', endingRental, user.id)]
    );
    assert(Number(email.count) === 1, 'لم يُسجل بريد واحد بمفتاح حدث ثابت');
  }

  const suspendedProperty = await createProperty('suspended', users.suspended_owner);
  const suspendedRental = await createRental(
    'suspended', users.suspended_owner, suspendedProperty, users.unverified_student
  );
  await setEndOffset(suspendedRental, 7);

  const emailOffProperty = await createProperty('email_off', users.owner);
  const emailOffRental = await createRental(
    'email_off', users.owner, emailOffProperty, users.email_off_student
  );
  await setEndOffset(emailOffRental, 7);

  const cappedProperty = await createProperty('capped', users.owner);
  const cappedRental = await createRental('capped', users.owner, cappedProperty, users.capped_student);
  await setEndOffset(cappedRental, 7);
  for (let index = 0; index < 10; index += 1) {
    await db.query(
      `INSERT INTO email_queue
       (user_id, to_email, event_key, template, payload, status, send_after, sent_at)
       VALUES (?, ?, ?, 'review_reminder', '{}', 'sent', NOW(), NOW())`,
      [users.capped_student.id, users.capped_student.email, `testreminders_daily_cap_${index}_${users.capped_student.id}`]
    );
  }

  const externalProperty = await createProperty('external', users.owner);
  const externalRental = await createRental(
    'external', users.owner, externalProperty, users.student, { source: 'external' }
  );
  await setEndOffset(externalRental, 7);

  const pastEndProperty = await createProperty('past_end', users.owner);
  const pastEndRental = await createRental('past_end', users.owner, pastEndProperty, users.student);
  await setPastEnd(pastEndRental);

  await runRentalMaintenance();
  for (const [rentalId, user, reason] of [
    [suspendedRental, users.suspended_owner, 'USER_SUSPENDED'],
    [suspendedRental, users.unverified_student, 'EMAIL_NOT_VERIFIED'],
    [emailOffRental, users.email_off_student, 'EMAIL_NOTIFICATIONS_DISABLED'],
    [cappedRental, users.capped_student, 'DAILY_EMAIL_LIMIT'],
  ]) {
    const kind = 'rental_ending_soon';
    assert(await countReminders({ rentalId, kind, userId: user.id }) === 1,
      'لم يُحفظ تذكير الحساب المقيد مرة واحدة');
    assert(await countNotifications(user.id, 'الإيجار يقترب من نهايته') >= 1,
      'لم يُنشأ الإشعار الداخلي للحساب المقيد');
    await assertEmailSkip(user.id, emailEvent(kind, rentalId, user.id), reason);
  }
  assert(await countReminders({
    rentalId: externalRental, kind: 'rental_ending_soon', userId: users.owner.id,
  }) === 0, 'أُرسل تذكير انتهاء لإيجار خارجي');
  assert(await countReminders({
    rentalId: pastEndRental, kind: 'rental_ending_soon', userId: users.owner.id,
  }) === 0, 'أُرسل تذكير انتهاء لإيجار انتهى بالفعل');
  const [[pastEndState]] = await db.query('SELECT status FROM rentals WHERE id = ?', [pastEndRental]);
  assert(pastEndState.status === 'ended', 'لم ينه العامل الإيجار الذي انتهى بالفعل');

  const pendingProperty = await createProperty('pending', users.owner);
  const pendingRental = await createRental(
    'pending', users.owner, pendingProperty, users.pending_student,
    { status: 'pending', tenantStatus: 'pending' }
  );
  await setCreatedAge(pendingRental, 4, 2);

  const respondedProperty = await createProperty('responded', users.owner);
  const respondedRental = await createRental(
    'responded', users.owner, respondedProperty, users.responded_student,
    { status: 'pending', tenantStatus: 'accepted' }
  );
  await setCreatedAge(respondedRental, 4, 2);

  const endedPendingProperty = await createProperty('ended_pending', users.owner);
  const endedPendingRental = await createRental(
    'ended_pending', users.owner, endedPendingProperty, users.pending_student,
    { status: 'ended', tenantStatus: 'pending' }
  );
  await setCreatedAge(endedPendingRental, 4, 2);

  await runRentalMaintenance();
  for (let index = 0; index < 5; index += 1) await runRentalMaintenance();
  assert(await countReminders({
    rentalId: pendingRental, kind: 'rental_pending_3d', userId: users.pending_student.id,
  }) === 1, 'لم يُرسل تذكير الطلب المعلق بعد ثلاثة أيام مرة واحدة');
  assert(await countNotifications(users.pending_student.id, 'تذكير بطلب الإيجار') === 1,
    'لم ينشأ إشعار داخلي واحد للطلب المعلق');
  assert(await countReminders({
    rentalId: respondedRental, kind: 'rental_pending_3d', userId: users.responded_student.id,
  }) === 0, 'أُرسل تذكير رغم رد الطالب');
  assert(await countReminders({
    rentalId: endedPendingRental, kind: 'rental_pending_3d', userId: users.pending_student.id,
  }) === 0, 'أُرسل تذكير لطلب انتهى');

  const review7Property = await createProperty('review_7', users.owner);
  const review7Rental = await createRental(
    'review_7', users.owner, review7Property, users.review_7_student, { status: 'ended' }
  );
  await setEndedAge(review7Rental, 7);
  await addReview(review7Rental, users.owner, users.review_7_student, 'owner_to_student');

  const review25Property = await createProperty('review_25', users.owner);
  const review25Rental = await createRental(
    'review_25', users.owner, review25Property, users.review_25_student, { status: 'ended' }
  );
  await setEndedAge(review25Rental, 25);
  await addReview(review25Rental, users.review_25_student, users.owner, 'student_to_owner');

  const expiredReviewProperty = await createProperty('review_expired', users.owner);
  const expiredReviewRental = await createRental(
    'review_expired', users.owner, expiredReviewProperty, users.expired_review_student, { status: 'ended' }
  );
  await setEndedAge(expiredReviewRental, 31);

  await runRentalMaintenance();
  assert(await countReminders({
    rentalId: review7Rental, kind: 'review_reminder_7d', userId: users.review_7_student.id,
  }) === 1, 'لم يصل تذكير اليوم السابع للطرف الذي لم يقيّم');
  assert(await countReminders({
    rentalId: review7Rental, kind: 'review_reminder_7d', userId: users.owner.id,
  }) === 0, 'وصل تذكير اليوم السابع لطرف سبق أن قيّم');
  assert(await countReminders({
    rentalId: review25Rental, kind: 'review_reminder_25d', userId: users.owner.id,
  }) === 1, 'لم يصل تذكير اليوم الخامس والعشرين للطرف الذي لم يقيّم');
  assert(await countReminders({
    rentalId: review25Rental, kind: 'review_reminder_25d', userId: users.review_25_student.id,
  }) === 0, 'وصل تذكير اليوم الخامس والعشرين لطرف سبق أن قيّم');
  assert(await countReminders({
    rentalId: expiredReviewRental, kind: 'review_reminder_25d', userId: users.owner.id,
  }) === 0, 'أُرسل تذكير بعد انتهاء نافذة التقييم');
  assert(await countReminders({
    rentalId: expiredReviewRental, kind: 'review_reminder_25d', userId: users.expired_review_student.id,
  }) === 0, 'أُرسل تذكير للطالب بعد انتهاء نافذة التقييم');
  assert(await countReminders({
    rentalId: expiredReviewRental, kind: 'reviews_revealed', userId: users.owner.id,
  }) === 1, 'لم يُسجل كشف التقييمات مرة واحدة');
  for (const user of [users.owner, users.expired_review_student]) {
    assert(await countNotifications(user.id, 'ظهرت التقييمات') === 1,
      'تكرر إشعار كشف التقييمات بعد انتهاء المهلة');
  }

  const needsUpdateProperty = await createProperty('needs_update', users.owner, {
    availabilityStatus: 'needs_update',
    needsUpdateDaysAgo: 6,
  });
  await runRentalMaintenance();
  assert(await countReminders({
    propertyId: needsUpdateProperty, kind: 'property_needs_update_7d', userId: users.owner.id,
  }) === 0, 'أُرسل تذكير العقار قبل مرور سبعة أيام');
  await db.query(
    'UPDATE properties SET needs_update_at = DATE_SUB(NOW(), INTERVAL 7 DAY) WHERE id = ?',
    [needsUpdateProperty]
  );
  for (let index = 0; index < 5; index += 1) await runRentalMaintenance();
  await Promise.all([runRentalMaintenance(), runRentalMaintenance()]);
  assert(await countReminders({
    propertyId: needsUpdateProperty, kind: 'property_needs_update_7d', userId: users.owner.id,
  }) === 1, 'تكرر تذكير العقار بعد سبعة أيام');

  await db.query(
    'UPDATE properties SET needs_update_at = DATE_SUB(NOW(), INTERVAL 21 DAY) WHERE id = ?',
    [needsUpdateProperty]
  );
  await runRentalMaintenance();
  for (let index = 0; index < 5; index += 1) await runRentalMaintenance();
  assert(await countReminders({
    propertyId: needsUpdateProperty, kind: 'property_needs_update_21d', userId: users.owner.id,
  }) === 1, 'لم يُرسل تذكير اليوم الحادي والعشرين مرة واحدة');
  assert(await countReminders({
    propertyId: needsUpdateProperty, kind: 'property_needs_update_7d', userId: users.owner.id,
  }) === 1, 'كرر العامل تذكير اليوم السابع عند اليوم الحادي والعشرين');

  const expiredProperty = await createProperty('expired_request', users.owner);
  const expiredRental = await createRental(
    'expired_request', users.owner, expiredProperty, users.pending_student,
    { status: 'pending', tenantStatus: 'pending' }
  );
  await setCreatedAge(expiredRental, 5, -1);
  for (let index = 0; index < 5; index += 1) await runRentalMaintenance();
  await Promise.all([runRentalMaintenance(), runRentalMaintenance()]);
  const [[expiredState]] = await db.query('SELECT status FROM rentals WHERE id = ?', [expiredRental]);
  assert(expiredState.status === 'expired', 'لم تنته صلاحية الطلب في دورة العامل');
  for (const user of [users.owner, users.pending_student]) {
    assert(await countNotifications(user.id, 'انتهت صلاحية اقتراح الإيجار') === 1,
      'تكرر إشعار انتهاء الطلب');
    const [[email]] = await db.query(
      'SELECT COUNT(*) AS count FROM email_queue WHERE user_id = ? AND event_key = ?',
      [user.id, `rental_expired:${expiredRental}:${user.id}`]
    );
    assert(Number(email.count) === 1, 'تكرر بريد انتهاء الطلب');
  }
  assert(await countReminders({
    rentalId: expiredRental, kind: 'rental_pending_3d', userId: users.pending_student.id,
  }) === 0, 'أُرسل تذكير رد على طلب انتهت صلاحيته');

  const statsResponse = makeStatsResponse();
  await getStats({}, statsResponse);
  assert(statsResponse.statusCode === 200, 'فشل تحميل إحصائيات الأدمن');
  assert(Number(statsResponse.data.rentals.ending_in_7_days) === 4,
    'عدد الإيجارات التي تنتهي خلال سبعة أيام غير صحيح');
  assert(Number(statsResponse.data.rentals.pending_reviews) === 4,
    'عدد التقييمات المعلقة في إحصائيات الأدمن غير صحيح');
  assert(Number(statsResponse.data.rentals.needs_update_over_7_days) === 1,
    'عدد العقارات التي تحتاج تحديثًا لأكثر من سبعة أيام غير صحيح');

  await runRentalMaintenance();
  for (const [rentalId, kind, user] of [
    [endingRental, 'rental_ending_soon', users.owner],
    [pendingRental, 'rental_pending_3d', users.pending_student],
    [review7Rental, 'review_reminder_7d', users.review_7_student],
    [review25Rental, 'review_reminder_25d', users.owner],
  ]) {
    assert(await countReminders({ rentalId, kind, userId: user.id }) === 1,
      `تكرر التذكير ${kind} بعد دورات إضافية`);
  }
  for (const user of [users.owner, users.expired_review_student]) {
    assert(await countNotifications(user.id, 'ظهرت التقييمات') === 1,
      'تكرر إشعار كشف التقييمات بعد دورة عامل إضافية');
  }

  console.log('test-reminders.js: جميع اختبارات التذكيرات نجحت.');
} catch (error) {
  failedError = error;
} finally {
  try {
    const remaining = await cleanup();
    console.log(`تنظيف test-reminders: ${JSON.stringify(remaining)}`);
  } catch (error) {
    failedError ||= error;
  }
  await db.end();
}

if (failedError) {
  console.error(failedError instanceof Error ? failedError.message : 'فشل اختبار التذكيرات.');
  process.exitCode = 1;
}
