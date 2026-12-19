import db from '../src/config/db.js';
import { notify } from '../src/services/notifyService.js';
import { runEmailWorker } from '../src/services/emailWorker.js';
import { emailTemplates, renderEmailTemplate } from '../src/services/emailTemplates.js';

if (!process.env.DB_NAME || process.env.DB_NAME.toLowerCase() === 'studystay') {
  throw new Error('اضبط DB_NAME على قاعدة اختبار مؤقتة غير studystay قبل تشغيل الاختبار.');
}

const prefix = 'test_notify_';
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const cleanup = async () => {
  await db.query('DELETE FROM users WHERE email LIKE ?', [`${prefix}%`]);
};

const queueFor = async (userId) => {
  const [rows] = await db.query('SELECT * FROM email_queue WHERE user_id = ? ORDER BY id', [userId]);
  return rows;
};

try {
  await cleanup();
  const [verifiedResult] = await db.query(
    `INSERT INTO users (name, email, role, phone, verification_status, email_verified, token_version, email_notifications)
     VALUES (?, ?, 'student', ?, 'verified', 1, 0, 1)`,
    ['Test Notify Verified', `${prefix}verified@example.invalid`, '01000000000']
  );
  const [unverifiedResult] = await db.query(
    `INSERT INTO users (name, email, role, phone, verification_status, email_verified, token_version, email_notifications)
     VALUES (?, ?, 'student', ?, 'pending', 0, 0, 1)`,
    ['Test Notify Unverified', `${prefix}unverified@example.invalid`, '01000000001']
  );
  const [suspendedResult] = await db.query(
    `INSERT INTO users (name, email, role, phone, verification_status, email_verified, token_version, is_suspended, email_notifications)
     VALUES (?, ?, 'student', ?, 'verified', 1, 0, 1, 1)`,
    ['Test Notify Suspended', `${prefix}suspended@example.invalid`, '01000000002']
  );
  const [optOutResult] = await db.query(
    `INSERT INTO users (name, email, role, phone, verification_status, email_verified, token_version, email_notifications)
     VALUES (?, ?, 'student', ?, 'verified', 1, 0, 0)`,
    ['Test Notify Optout', `${prefix}optout@example.invalid`, '01000000003']
  );
  const verifiedId = verifiedResult.insertId;
  const unverifiedId = unverifiedResult.insertId;
  const suspendedId = suspendedResult.insertId;
  const optOutId = optOutResult.insertId;

  await notify(verifiedId, {
    type: 'property_approved',
    title: 'تم الاعتماد',
    body: 'تم اعتماد العقار.',
    channels: ['in_app', 'email'],
    critical: true,
    eventKey: 'test-critical-once',
    data: { propertyTitle: 'عنوان تجريبي', link: '/properties/1' },
  });
  await notify(verifiedId, {
    type: 'property_approved',
    title: 'تم الاعتماد',
    body: 'تم اعتماد العقار.',
    channels: ['in_app', 'email'],
    critical: true,
    eventKey: 'test-critical-once',
    data: { propertyTitle: 'عنوان تجريبي', link: '/properties/1' },
  });
  const initialQueue = await queueFor(verifiedId);
  assert(initialQueue.length === 1, 'eventKey لم يمنع التكرار');

  let sent = 0;
  await runEmailWorker({ send: async () => { sent += 1; } });
  const sentQueue = await queueFor(verifiedId);
  assert(sent === 1 && sentQueue[0].status === 'sent', 'فشل إرسال البريد من العامل');

  await notify(unverifiedId, {
    type: 'property_approved', title: 'اعتماد', body: 'اعتماد',
    channels: ['email'], critical: true, eventKey: 'test-unverified',
  });
  await notify(suspendedId, {
    type: 'property_approved', title: 'اعتماد', body: 'اعتماد',
    channels: ['email'], critical: true, eventKey: 'test-suspended',
  });
  await notify(optOutId, {
    type: 'review_reminder', title: 'تذكير', body: 'تذكير',
    channels: ['email'], eventKey: 'test-optout',
  });
  await notify(optOutId, {
    type: 'review_reminder', title: 'تذكير', body: 'تذكير',
    channels: ['email'], critical: true, eventKey: 'test-optout-critical',
  });
  assert((await queueFor(unverifiedId))[0].status === 'skipped', 'غير المتحقق لم يتم تخطيه');
  assert((await queueFor(suspendedId))[0].status === 'skipped', 'المعلق لم يتم تخطيه');
  const optOutQueue = await queueFor(optOutId);
  assert(optOutQueue.some((row) => row.status === 'skipped') && optOutQueue.some((row) => row.status === 'pending'), 'إعداد الإيميلات أو الحرج غير صحيح');

  for (let index = 0; index < 10; index += 1) {
    await db.query(
      `INSERT INTO email_queue (user_id, to_email, event_key, template, payload, status, send_after)
       VALUES (?, ?, ?, 'review_reminder', '{}', 'sent', NOW())`,
      [verifiedId, `${prefix}verified@example.invalid`, `test-daily-${index}`]
    );
  }
  await notify(verifiedId, {
    type: 'review_reminder', title: 'تذكير', body: 'تذكير',
    channels: ['email'], eventKey: 'test-daily-limit',
  });
  assert((await queueFor(verifiedId)).some((row) => row.event_key === 'test-daily-limit' && row.status === 'skipped'), 'السقف اليومي لم يعمل');

  await notify(verifiedId, {
    type: 'review_reminder', title: 'فشل', body: 'فشل',
    channels: ['email'], critical: true, eventKey: 'test-retry',
  });
  const failingSend = async () => { throw new Error('MOCK_SMTP_FAILURE'); };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await db.query("UPDATE email_queue SET send_after = NOW() WHERE event_key = 'test-retry'");
    await runEmailWorker({ send: failingSend });
  }
  const [[failed]] = await db.query("SELECT status, attempts FROM email_queue WHERE event_key = 'test-retry'");
  assert(failed.status === 'failed' && Number(failed.attempts) === 3, 'إعادة المحاولة لم تنتهِ بالحالة failed');

  await db.query(
    "UPDATE email_queue SET send_after = DATE_ADD(NOW(), INTERVAL 1 DAY) WHERE user_id = ? AND status = 'pending'",
    [optOutId]
  );
  await notify(verifiedId, {
    type: 'review_reminder', title: 'تزامن', body: 'تزامن',
    channels: ['email'], critical: true, eventKey: 'test-concurrent',
  });
  let concurrentSends = 0;
  await Promise.all([
    runEmailWorker({ send: async () => { concurrentSends += 1; } }),
    runEmailWorker({ send: async () => { concurrentSends += 1; } }),
  ]);
  assert(concurrentSends === 1, 'العامل أرسل نفس البريد مرتين بالتزامن');

  for (const [name, template] of Object.entries(emailTemplates)) {
    const rendered = template({ propertyTitle: '<script>alert(1)</script>', link: '/profile', phone: '01000000000' });
    assert(rendered.subject && rendered.html && rendered.text, `قالب ناقص: ${name}`);
    assert(!rendered.html.includes('<script>'), `القالب غير آمن: ${name}`);
    assert(!rendered.html.includes('01000000000'), `القالب يحتوي هاتفاً: ${name}`);
  }
  assert(renderEmailTemplate('property_approved', { propertyTitle: '<script>alert(1)</script>' }).html.includes('&lt;script&gt;'), 'فشل escape');

  const counts = {};
  for (const table of ['users', 'email_queue', 'notifications']) {
    const [[row]] = await db.query(`SELECT COUNT(*) AS count FROM ${table} WHERE ${table === 'users' ? 'email LIKE ?' : table === 'email_queue' ? 'user_id IN (SELECT id FROM users WHERE email LIKE ?)' : 'user_id IN (SELECT id FROM users WHERE email LIKE ?)'}`, [`${prefix}%`]);
    counts[table] = Number(row.count);
  }
  console.log(JSON.stringify({ status: 'passed', sent_once: sent, skipped_unverified: true, skipped_suspended: true, daily_limit: true, retry_attempts: 3, concurrent_sends: concurrentSends, counts }));
} finally {
  await cleanup();
  await db.end();
}
