import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import db from '../src/config/db.js';
import { runRentalMaintenance } from '../src/services/rentalWorker.js';

dotenv.config();

if (!process.env.DB_NAME || process.env.DB_NAME.toLowerCase() === 'studystay') {
  throw new Error('اضبط DB_NAME على قاعدة اختبار مؤقتة غير studystay قبل تشغيل الاختبار.');
}
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET غير مضبوط للاختبار.');
}

const port = Number(process.env.TEST_PORT || 5079);
const baseUrl = `http://127.0.0.1:${port}/api/v1`;
let serverProcess;
const users = {};
const properties = {};

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const request = async (path, options = {}) => {
  const headers = {
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
  };
  if (!(options.body instanceof FormData) && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body instanceof FormData ? options.body : options.body === undefined ? undefined : JSON.stringify(options.body),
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
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'test',
      DISABLE_RENTAL_WORKER: 'true',
      CLOUDINARY_MOCK_UPLOADS: 'true',
      CLOUDINARY_MOCK_FAIL_UPLOAD_AT: '2',
    },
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
  const email = `test_republish_${key}@example.invalid`;
  const [[university]] = await db.query('SELECT id FROM universities ORDER BY id LIMIT 1');
  const [result] = await db.query(
    `INSERT INTO users (name, email, role, phone, university_id, email_verified, token_version)
     VALUES (?, ?, ?, ?, ?, ?, 0)`,
    [`test_${key}`, email, role, '01000000000', university?.id || null, verified ? 1 : 0]
  );
  users[key] = { id: Number(result.insertId), email, role, token_version: 0 };
  users[key].token = tokenFor(users[key]);
};

const imageBuffer = (marker) => Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0, 0, 0, 0, marker, 1, 2, 3,
]);

const createProperty = async (key, owner, {
  approvalStatus = 'approved',
  availabilityStatus = 'needs_update',
  republishCount = 0,
} = {}) => {
  const [result] = await db.query(
    `INSERT INTO properties
     (owner_id, title, description, city, address, university_id, rent, rooms, bathrooms,
      halls, size, type, occupancy, image, features, approval_status, rental_type,
      total_units, availability_status, republish_count)
     VALUES (?, ?, 'وصف قديم للعقار للاختبار', 'القاهرة', 'عنوان الاختبار', 1, 2000, 2, 1,
       0, 100, 'شقة كاملة', 'متاح', 'https://example.invalid/old.jpg', ?, ?, 'whole', 1, ?, ?)`,
    [
      owner.id, `test_republish_${key}`, JSON.stringify(['wifi', 'security']),
      approvalStatus, availabilityStatus, republishCount,
    ]
  );
  const id = Number(result.insertId);
  properties[key] = id;
  for (let index = 0; index < 3; index += 1) {
    const buffer = imageBuffer(20 + index);
    await db.query(
      `INSERT INTO property_images (property_id, image_url, public_id, image_hash)
       VALUES (?, ?, ?, ?)`,
      [
        id,
        `https://res.cloudinary.com/test/image/upload/old-${key}-${index}`,
        `test/old-${key}-${index}`,
        createHash('sha256').update(buffer).digest('hex'),
      ]
    );
  }
  return id;
};

const formFor = (files, overrides = {}) => {
  const form = new FormData();
  const fields = {
    title: 'عنوان محدث للعقار',
    description: 'وصف محدث طويل للعقار مناسب لإعادة النشر',
    city: 'القاهرة',
    address: 'عنوان جديد للاختبار',
    latitude: '29.9625',
    longitude: '31.2590',
    rent: '2500',
    rooms: '3',
    bathrooms: '2',
    halls: '1',
    size: '120',
    type: 'شقة كاملة',
    occupancy: 'متاح',
    features: JSON.stringify(['wifi', 'elevator']),
    rental_type: 'whole',
    total_units: '1',
    confirm_reviewed: 'true',
    ...overrides,
  };
  Object.entries(fields).forEach(([key, value]) => form.append(key, value));
  files.forEach(({ buffer, filename }) => form.append('images', new Blob([buffer], { type: 'image/png' }), filename));
  return form;
};

const cleanup = async () => {
  const [testUsers] = await db.query("SELECT id FROM users WHERE email LIKE 'test_republish_%@example.invalid'");
  const userIds = testUsers.map(({ id }) => Number(id));
  const [testProperties] = await db.query("SELECT id FROM properties WHERE title LIKE 'test_republish_%'");
  const propertyIds = testProperties.map(({ id }) => Number(id));
  if (propertyIds.length) {
    const [rentals] = await db.query('SELECT id FROM rentals WHERE property_id IN (?)', [propertyIds]);
    const rentalIds = rentals.map(({ id }) => Number(id));
    if (rentalIds.length) {
      await db.query('DELETE FROM rental_reviews WHERE rental_id IN (?)', [rentalIds]);
      await db.query('DELETE FROM rental_tenants WHERE rental_id IN (?)', [rentalIds]);
      await db.query('DELETE FROM rentals WHERE id IN (?)', [rentalIds]);
    }
    await db.query('DELETE FROM favorites WHERE property_id IN (?)', [propertyIds]);
    await db.query('DELETE FROM property_images WHERE property_id IN (?)', [propertyIds]);
    await db.query('DELETE FROM properties WHERE id IN (?)', [propertyIds]);
  }
  if (userIds.length) {
    await db.query('DELETE FROM notifications WHERE user_id IN (?)', [userIds]);
    await db.query('DELETE FROM email_queue WHERE user_id IN (?)', [userIds]);
    await db.query('DELETE FROM users WHERE id IN (?)', [userIds]);
  }
  const [[remaining]] = await db.query(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE email LIKE 'test_republish_%@example.invalid') AS users,
       (SELECT COUNT(*) FROM properties WHERE title LIKE 'test_republish_%') AS properties,
       (SELECT COUNT(*) FROM property_images WHERE property_id IN
         (SELECT id FROM properties WHERE title LIKE 'test_republish_%')) AS images,
       (SELECT COUNT(*) FROM rentals WHERE property_id IN
         (SELECT id FROM properties WHERE title LIKE 'test_republish_%')) AS rentals,
       (SELECT COUNT(*) FROM notifications WHERE user_id IN
         (SELECT id FROM users WHERE email LIKE 'test_republish_%@example.invalid')) AS notifications,
       (SELECT COUNT(*) FROM email_queue WHERE user_id IN
         (SELECT id FROM users WHERE email LIKE 'test_republish_%@example.invalid')) AS email_events`
  );
  assert(Object.values(remaining).every((count) => Number(count) === 0), `بقيت بيانات إعادة نشر اختبارية: ${JSON.stringify(remaining)}`);
  return remaining;
};

const createMultipartFiles = (startMarker, count = 3) => Array.from({ length: count }, (_, index) => ({
  filename: `republish-${startMarker}-${index + 1}.png`,
  buffer: imageBuffer(startMarker + index),
}));

try {
  await cleanup();
  await createUser('owner', 'owner');
  await createUser('other_owner', 'owner');
  await createUser('unverified_owner', 'owner', false);
  await createUser('student', 'student');
  await createUser('admin', 'admin');
  await createProperty('eligible', users.owner);
  await createProperty('wrong_state', users.owner, { availabilityStatus: 'available' });
  await createProperty('other_owner', users.owner);
  await createProperty('unverified', users.unverified_owner);

  await startServer();

  const files = createMultipartFiles(80);
  let response;
  response = await request(`/properties/${properties.eligible}/resume`, {
    method: 'POST', token: users.owner.token, body: {},
  });
  assert(response.status === 400, 'العقار needs_update استطاع استئنافه دون إعادة نشر');
  response = await request(`/properties/${properties.eligible}/rent-external`, {
    method: 'POST',
    token: users.owner.token,
    body: { units_used: 1 },
  });
  assert(response.status === 400, 'سُجل تأجير خارجي لعقار needs_update');

  response = await request(`/properties/${properties.wrong_state}/republish`, {
    method: 'POST', token: users.owner.token, body: formFor(files),
  });
  assert(response.status === 400, 'قُبلت إعادة النشر لعقار ليس needs_update');

  response = await request(`/properties/${properties.eligible}/republish`, {
    method: 'POST', token: users.other_owner.token, body: formFor(files),
  });
  assert(response.status === 403, 'مالك آخر استطاع إعادة نشر العقار');

  response = await request(`/properties/${properties.unverified}/republish`, {
    method: 'POST', token: users.unverified_owner.token, body: formFor(files),
  });
  assert(response.status === 403 && response.body.error?.code === 'EMAIL_NOT_VERIFIED', 'الحساب غير المتحقق استطاع إعادة النشر');

  response = await request(`/properties/${properties.eligible}/republish`, {
    method: 'POST', token: users.owner.token, body: formFor(files.slice(0, 2)),
  });
  assert(response.status === 400, 'قُبل أقل من ثلاث صور');

  response = await request(`/properties/${properties.eligible}/republish`, {
    method: 'POST', token: users.owner.token, body: formFor(createMultipartFiles(100, 9)),
  });
  assert(response.status === 400, 'قُبلت أكثر من ثماني صور');

  response = await request(`/properties/${properties.eligible}/republish`, {
    method: 'POST', token: users.owner.token,
    body: formFor(files, { confirm_reviewed: 'false' }),
  });
  assert(response.status === 400 && response.body.error?.message.includes('أكد مراجعة بيانات العقار'),
    'قُبلت إعادة النشر بدون تأكيد المراجعة');

  const archivedDuplicate = imageBuffer(20);
  response = await request(`/properties/${properties.eligible}/republish`, {
    method: 'POST', token: users.owner.token,
    body: formFor([{ filename: 'duplicate.png', buffer: archivedDuplicate }, ...createMultipartFiles(110, 2)]),
  });
  assert(response.status === 400 && response.body.error?.message.includes('duplicate.png'), 'لم يُرفض hash مطابق للأرشيف مع تحديد الصورة');

  response = await request(`/properties/${properties.eligible}/republish`, {
    method: 'POST', token: users.owner.token, body: formFor(createMultipartFiles(120)),
  });
  assert(response.status === 500, 'تعذر إعادة إنتاج فشل الرفع في منتصف العملية');
  let [[state]] = await db.query(
    `SELECT approval_status, availability_status, rent, republish_count
     FROM properties WHERE id = ?`,
    [properties.eligible]
  );
  let [[imageCounts]] = await db.query(
    `SELECT SUM(archived_at IS NULL) AS current_count, SUM(archived_at IS NOT NULL) AS archived_count
     FROM property_images WHERE property_id = ?`,
    [properties.eligible]
  );
  assert(state.approval_status === 'approved' && state.availability_status === 'needs_update'
    && Number(state.rent) === 2000 && Number(state.republish_count) === 0,
  'فشل الرفع غيّر بيانات العقار أو حالته');
  assert(Number(imageCounts.current_count) === 3 && Number(imageCounts.archived_count) === 0,
    'فشل الرفع ترك صورًا يتيمة أو أرشف الصور الحالية');

  response = await request(`/properties/${properties.eligible}/republish`, {
    method: 'POST', token: users.owner.token, body: formFor(createMultipartFiles(140)),
  });
  assert(response.status === 202, `فشلت إعادة النشر الصحيحة: ${response.body.error?.message || response.status}`);
  [[state]] = await db.query(
    `SELECT approval_status, availability_status, rent, description, republish_count, republish_snapshot
     FROM properties WHERE id = ?`,
    [properties.eligible]
  );
  [[imageCounts]] = await db.query(
    `SELECT SUM(archived_at IS NULL) AS current_count, SUM(archived_at IS NOT NULL) AS archived_count
     FROM property_images WHERE property_id = ?`,
    [properties.eligible]
  );
  const snapshot = typeof state.republish_snapshot === 'string'
    ? JSON.parse(state.republish_snapshot)
    : state.republish_snapshot;
  assert(state.approval_status === 'pending' && state.availability_status === 'needs_update'
    && Number(state.rent) === 2500 && Number(state.republish_count) === 1,
  'حالة العقار بعد إعادة النشر غير صحيحة');
  assert(Number(snapshot.rent) === 2000 && snapshot.description === 'وصف قديم للعقار للاختبار',
    'لم تحفظ لقطة البيانات السابقة');
  assert(Number(imageCounts.current_count) === 3 && Number(imageCounts.archived_count) === 4,
    `الصور الحالية أو المؤرشفة غير صحيحة بعد إعادة النشر: ${JSON.stringify(imageCounts)}`);

  response = await request(`/admin/properties?status=pending`, { token: users.admin.token });
  const adminListItem = response.data.find((item) => item.id === properties.eligible);
  assert(adminListItem?.is_republish && adminListItem.republish_source === 'republish',
    'قائمة الأدمن لا تميز إعادة النشر');
  const adminDetails = await request(`/admin/properties/${properties.eligible}`, { token: users.admin.token });
  assert(adminDetails.status === 200 && adminDetails.data.current_images.length === 3
    && adminDetails.data.archived_images.length === 4
    && adminDetails.data.archived_images.some((image) => image.image_url === 'https://example.invalid/old.jpg')
    && Number(adminDetails.data.republish_snapshot.rent) === 2000,
  `تفاصيل الأدمن غير صحيحة: ${JSON.stringify({
    status: adminDetails.status,
    current: adminDetails.data.current_images?.length,
    archived: adminDetails.data.archived_images?.length,
    snapshot: adminDetails.data.republish_snapshot,
  })}`);

  const publicSearchWhilePending = await request('/properties', { token: users.student.token });
  assert(!publicSearchWhilePending.data.some((item) => item.id === properties.eligible),
    'ظهر العقار للطلاب قبل اعتماد إعادة النشر');

  const [[rejectionBaseline]] = await db.query(
    "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND title = 'تم رفض عقارك'",
    [users.owner.id]
  );
  response = await request(`/admin/properties/${properties.eligible}/reject`, {
    method: 'POST', token: users.admin.token, body: { reason: 'صور غير واضحة' },
  });
  assert(response.status === 200, 'فشل رفض إعادة النشر');
  [[state]] = await db.query('SELECT approval_status, rejection_reason FROM properties WHERE id = ?', [properties.eligible]);
  assert(state.approval_status === 'rejected' && state.rejection_reason === 'صور غير واضحة',
    'لم يُحفظ سبب الرفض');
  const [[rejectionCount]] = await db.query(
    "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND title = 'تم رفض عقارك'",
    [users.owner.id]
  );
  assert(Number(rejectionCount.count) === Number(rejectionBaseline.count) + 1,
    'لم يصل إشعار رفض العقار للمالك');

  response = await request(`/properties/${properties.eligible}/republish`, {
    method: 'POST', token: users.owner.token, body: formFor(createMultipartFiles(160)),
  });
  assert(response.status === 202, 'لم يتمكن المالك من إعادة الإرسال بعد الرفض');
  [[state]] = await db.query(
    'SELECT approval_status, republish_count, republish_snapshot FROM properties WHERE id = ?',
    [properties.eligible]
  );
  const retrySnapshot = typeof state.republish_snapshot === 'string'
    ? JSON.parse(state.republish_snapshot)
    : state.republish_snapshot;
  [[imageCounts]] = await db.query(
    `SELECT SUM(archived_at IS NULL) AS current_count, SUM(archived_at IS NOT NULL) AS archived_count
     FROM property_images WHERE property_id = ?`,
    [properties.eligible]
  );
  assert(state.approval_status === 'pending' && Number(state.republish_count) === 2
    && Number(retrySnapshot.rent) === 2500, 'إعادة الإرسال لم تلتقط النسخة السابقة أو لم تزد العداد');
  assert(Number(imageCounts.current_count) === 3 && Number(imageCounts.archived_count) === 4,
    'إعادة الإرسال بعد الرفض أثرت على الأرشيف أو عدد الصور الجديدة');

  await db.query(
    `UPDATE properties SET availability_status = 'available' WHERE id = ?`,
    [properties.eligible]
  );
  const [rentalResult] = await db.query(
    `INSERT INTO rentals (property_id, owner_id, source, status, units_used, start_date, end_date)
     VALUES (?, ?, 'external', 'active', 1, '2020-01-01', '2020-01-02')`,
    [properties.eligible, users.owner.id]
  );
  await db.query(
    `INSERT INTO rental_tenants (rental_id, student_id, status, responded_at)
     VALUES (?, ?, 'accepted', NOW())`,
    [rentalResult.insertId, users.student.id]
  );
  await runRentalMaintenance();
  [[state]] = await db.query(
    'SELECT approval_status, availability_status FROM properties WHERE id = ?',
    [properties.eligible]
  );
  assert(state.approval_status === 'pending' && state.availability_status === 'available',
    'عامل الإيجارات غيّر حالة عقار إعادة النشر المعلّق');

  const currentImage = (await db.query(
    'SELECT id, image_url, public_id, image_hash FROM property_images WHERE property_id = ? AND archived_at IS NULL ORDER BY id LIMIT 1',
    [properties.eligible]
  ))[0][0];
  await db.query('DELETE FROM property_images WHERE id = ?', [currentImage.id]);
  response = await request(`/admin/properties/${properties.eligible}/approve`, {
    method: 'POST', token: users.admin.token,
  });
  assert(response.status === 400, 'اعتمد الأدمن عقار إعادة نشر بأقل من ثلاث صور');
  await db.query(
    `INSERT INTO property_images (id, property_id, image_url, public_id, image_hash)
     VALUES (?, ?, ?, ?, ?)`,
    [currentImage.id, properties.eligible, currentImage.image_url, currentImage.public_id, currentImage.image_hash]
  );

  const [[notificationBaseline]] = await db.query(
    "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND title = 'تمت الموافقة على عقارك'",
    [users.owner.id]
  );
  response = await request(`/admin/properties/${properties.eligible}/approve`, {
    method: 'POST', token: users.admin.token,
  });
  assert(response.status === 200, 'فشل اعتماد إعادة النشر');
  [[state]] = await db.query('SELECT approval_status, availability_status FROM properties WHERE id = ?', [properties.eligible]);
  assert(state.approval_status === 'approved' && state.availability_status === 'available',
    'الاعتماد لم يُعد العقار إلى available');
  const [[notificationCount]] = await db.query(
    "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND title = 'تمت الموافقة على عقارك'",
    [users.owner.id]
  );
  assert(Number(notificationCount.count) === Number(notificationBaseline.count) + 1,
    'لم يصل إشعار اعتماد العقار للمالك');

  const publicProperty = await request(`/properties/${properties.eligible}`, { token: users.student.token });
  assert(publicProperty.status === 200 && publicProperty.data.images.length === 3,
    'الصور المؤرشفة ظهرت في تفاصيل العقار العامة');
  assert(!JSON.stringify(publicProperty.body).includes('old-eligible-')
    && !JSON.stringify(publicProperty.body).includes('https://example.invalid/old.jpg'),
    'تسربت صورة مؤرشفة في تفاصيل العقار العامة');
  const publicListing = await request('/properties', { token: users.student.token });
  assert(publicListing.data.some((item) => item.id === properties.eligible),
    'العقار المعتمد لا يظهر في البحث');

  assert((await request(`/favorites/property/${properties.eligible}`, {
    method: 'POST', token: users.student.token,
  })).status === 201, 'تعذر حفظ العقار في المفضلة');
  const favorites = await request('/favorites/properties', { token: users.student.token });
  assert(favorites.data.find((item) => item.id === properties.eligible)?.main_image === currentImage.image_url,
    'المفضلة تعرض صورة مؤرشفة أو صورة غير حالية');

  const mine = await request('/rentals/mine?limit=20', { token: users.owner.token });
  const rentalRecord = mine.data.find((item) => item.property_id === properties.eligible);
  assert(rentalRecord?.property_main_image === currentImage.image_url,
    'سجل الإيجارات يعرض صورة مؤرشفة');

  const [[currentHashRows]] = await db.query(
    `SELECT COUNT(*) AS duplicate_hashes FROM property_images current
     JOIN property_images archived ON archived.property_id = current.property_id
       AND archived.archived_at IS NOT NULL AND archived.image_hash = current.image_hash
     WHERE current.property_id = ? AND current.archived_at IS NULL`,
    [properties.eligible]
  );
  assert(Number(currentHashRows.duplicate_hashes) === 0, 'توجد صورة حالية تطابق صورة في الأرشيف');

  const creationForm = formFor(createMultipartFiles(210));
  creationForm.set('title', 'إنشاء مع صور اختبارية');
  const createdProperty = await request('/properties/with-images', {
    method: 'POST', token: users.owner.token, body: creationForm,
  });
  assert(createdProperty.status === 201, 'فشل إنشاء عقار مع صور مرفوعة');
  properties.created = Number(createdProperty.data.propertyId);
  await db.query('UPDATE properties SET title = ? WHERE id = ?', [`test_republish_created_${properties.created}`, properties.created]);
  const [createdImages] = await db.query(
    'SELECT image_hash FROM property_images WHERE property_id = ? AND archived_at IS NULL ORDER BY id',
    [properties.created]
  );
  assert(createdImages.length === 3 && createdImages.every((image, index) =>
    image.image_hash === createHash('sha256').update(imageBuffer(210 + index)).digest('hex')),
  'إنشاء العقار لم يخزن SHA-256 لكل صورة');

  await createProperty('upload_hash', users.owner, { availabilityStatus: 'available' });
  const uploadedFile = createMultipartFiles(230, 1)[0];
  response = await request(`/properties/${properties.upload_hash}/images`, {
    method: 'POST',
    token: users.owner.token,
    body: formFor([uploadedFile]),
  });
  assert(response.status === 201, 'فشل رفع صورة إضافية للعقار');
  const [[uploadedImage]] = await db.query(
    'SELECT image_hash FROM property_images WHERE property_id = ? AND image_hash IS NOT NULL ORDER BY id DESC LIMIT 1',
    [properties.upload_hash]
  );
  assert(uploadedImage.image_hash === createHash('sha256').update(uploadedFile.buffer).digest('hex'),
    'مسار رفع الصور لا يخزن SHA-256 للصورة');

  console.log('test-republish.js: جميع اختبارات إعادة النشر نجحت.');
} finally {
  stopServer();
  try {
    const remaining = await cleanup();
    console.log(`تنظيف test-republish: ${JSON.stringify(remaining)}`);
  } finally {
    await db.end();
  }
}
