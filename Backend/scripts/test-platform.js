// اختبار تكاملي شامل لمنصة حُجرة. يعمل على قاعدة مؤقتة فقط (يرفض studystay/hugrah).
// الاستخدام: NODE_ENV=test CLOUDINARY_MOCK_UPLOADS=true DB_NAME=hugrah_test node scripts/test-platform.js
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';

const dbName = (process.env.DB_NAME || '').toLowerCase();
if (!dbName || ['studystay', 'hugrah'].includes(dbName)) {
  console.error('ارفض تشغيل الاختبار على قاعدة بيانات حقيقية. مرر DB_NAME لقاعدة مؤقتة.');
  process.exit(1);
}
process.env.NODE_ENV = 'test';
process.env.CLOUDINARY_MOCK_UPLOADS = 'true';
process.env.DISABLE_RENTAL_WORKER = 'true';

const { default: db } = await import('../src/config/db.js');
await import('../src/server.js');
const BASE = `http://127.0.0.1:${process.env.PORT || 5055}/api/v1`;

let passed = 0;
const failures = [];
const check = (name, condition, extra = '') => {
  if (condition) { passed += 1; } else { failures.push(`${name} ${extra}`); console.log(`  ✗ ${name} ${extra}`); }
};

const api = async (method, path, { token, json, form } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) body = form;
  const response = await fetch(`${BASE}${path}`, { method, headers, body });
  let data = null;
  try { data = await response.json(); } catch { /* no body */ }
  const payload = data && typeof data === 'object' && 'data' in data && !Array.isArray(data) ? data.data : data;
  return { status: response.status, data: payload, raw: data };
};

const png = (seed) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(24), Buffer.from(String(seed))]);
const propertyForm = (overrides = {}, imageCount = 3) => {
  const form = new FormData();
  const fields = {
    title: 'شقة قريبة من جامعة القاهرة', description: 'شقة مفروشة هادئة قريبة من الجامعة ومناسبة للطلاب',
    city: 'الجيزة', address: 'شارع الجامعة، الجيزة', latitude: '30.0300', longitude: '31.2150',
    rent: '3000', rooms: '3', bathrooms: '2', halls: '1', size: '120', rental_type: 'whole', total_units: '1',
    gender_policy: 'any', features: JSON.stringify(['واي فاي', 'مكيف']), ...overrides,
  };
  Object.entries(fields).forEach(([key, value]) => { if (value !== null) form.append(key, value); });
  for (let index = 0; index < imageCount; index += 1) {
    form.append('images', new Blob([png(`${Date.now()}-${index}-${Math.random()}`)], { type: 'image/png' }), `img${index}.png`);
  }
  return form;
};

const tokenFor = (user) => jwt.sign({ id: user.id, email: user.email, role: user.role, token_version: user.token_version || 0 }, process.env.JWT_SECRET, { expiresIn: '1h' });
const rows = async (sql, params = []) => (await db.query(sql, params))[0];
const uniq = crypto.randomBytes(3).toString('hex');
const tomorrow = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

const register = async (role, label, extra = {}) => {
  const email = `${label}-${uniq}@example.com`;
  const response = await api('POST', '/auth/register', { json: { name: `${label} test`, email, password: 'Passw0rd!x', phone: '01012345678', role, ...extra } });
  return { email, ...response };
};

try {
  console.log('— الحسابات وكلمات المرور');
  const weak = await register('student', 'weak', {}).then(() => api('POST', '/auth/register', { json: { name: 'ضعيف', email: `w-${uniq}@example.com`, password: 'abcdefgh', phone: '01012345678', role: 'student' } }));
  check('رفض كلمة مرور بلا أرقام', weak.status === 400, JSON.stringify(weak.raw).slice(0, 100));

  const ownerReg = await register('owner', 'owner');
  const s1Reg = await register('student', 'stu1', { university_id: 2, gender: 'male' });
  const s2Reg = await register('student', 'stu2', { university_id: 2 });
  const s3Reg = await register('student', 'unverified');
  check('تسجيل مالك', ownerReg.status === 200 && ownerReg.data?.token, JSON.stringify(ownerReg.raw).slice(0, 120));
  check('تسجيل طالب', s1Reg.status === 200);
  const ids = {};
  for (const [key, reg] of Object.entries({ owner: ownerReg, s1: s1Reg, s2: s2Reg, s3: s3Reg })) {
    ids[key] = reg.data.user.id;
  }
  await db.query('UPDATE users SET email_verified = 1 WHERE id IN (?, ?, ?)', [ids.owner, ids.s1, ids.s2]);
  const adminEmail = 'admin@example.com';
  const [adminInsert] = await db.query("INSERT INTO users (name, email, role, email_verified) VALUES ('أدمن', ?, 'admin', 1)", [adminEmail]);
  const admin = { id: adminInsert.insertId, email: adminEmail, role: 'admin' };
  const T = {
    owner: tokenFor({ id: ids.owner, email: ownerReg.email, role: 'owner' }),
    s1: tokenFor({ id: ids.s1, email: s1Reg.email, role: 'student' }),
    s2: tokenFor({ id: ids.s2, email: s2Reg.email, role: 'student' }),
    s3: tokenFor({ id: ids.s3, email: s3Reg.email, role: 'student' }),
    admin: tokenFor(admin),
  };

  console.log('— نشر العقار والموقع والمسافة');
  const noCoords = await api('POST', '/properties/with-images', { token: T.owner, form: propertyForm({ latitude: null, longitude: null }) });
  check('رفض عقار بدون موقع', noCoords.status === 400, JSON.stringify(noCoords.raw).slice(0, 100));
  const farAway = await api('POST', '/properties/with-images', { token: T.owner, form: propertyForm({ latitude: '31.2001', longitude: '29.9187' }) });
  check('رفض عقار بعيد عن كل الجامعات (الإسكندرية)', farAway.status === 400 && /كم/.test(farAway.raw?.error?.message || ''), JSON.stringify(farAway.raw).slice(0, 140));
  const fewImages = await api('POST', '/properties/with-images', { token: T.owner, form: propertyForm({}, 2) });
  check('رفض أقل من 3 صور', fewImages.status === 400);
  const created = await api('POST', '/properties/with-images', { token: T.owner, form: propertyForm() });
  check('إنشاء عقار بالموقع', created.status === 201 && created.data?.propertyId, JSON.stringify(created.raw).slice(0, 160));
  const propertyId = created.data.propertyId;
  check('تحديد جامعة القاهرة تلقائيًا', Number(created.data.university_id) === 2, `uni=${created.data.university_id}`);
  check('حساب المسافة بالكم', created.data.distance_km > 0 && created.data.distance_km < 3, `d=${created.data.distance_km}`);

  const hiddenFromStudent = await api('GET', `/properties?university_id=2`, { token: T.s1 });
  check('العقار المعلق لا يظهر للطالب', Array.isArray(hiddenFromStudent.data) && !hiddenFromStudent.data.some((item) => item.id === propertyId));
  check('تفاصيل العقار المعلق 404 للطالب', (await api('GET', `/properties/${propertyId}`, { token: T.s1 })).status === 404);

  const approve = await api('POST', `/admin/properties/${propertyId}/approve`, { token: T.admin });
  check('اعتماد العقار', approve.status === 200);
  const reject = await api('POST', `/admin/properties/${propertyId}/reject`, { token: T.admin, json: {} });
  check('الرفض يتطلب سببًا', reject.status === 400);

  const search = await api('GET', `/properties?university_id=2&sort=distance`, { token: T.s1 });
  const found = Array.isArray(search.data) ? search.data.find((item) => item.id === propertyId) : null;
  check('البحث بالجامعة والمسافة', Boolean(found) && found.distance_km > 0, JSON.stringify(search.raw).slice(0, 120));
  check('قائمة البحث لا تكشف بيانات التواصل', found && !('owner_phone' in found) && !('owner_email' in found));
  const helwan = await api('GET', `/properties?university_id=3&max_distance_km=5`, { token: T.s1 });
  check('نطاق المسافة يستبعد جامعة بعيدة', Array.isArray(helwan.data) && !helwan.data.some((item) => item.id === propertyId));
  check('ترقيم الصفحات في البحث', search.raw?.meta?.total >= 1 || search.raw?.pagination?.total >= 1 || Boolean(search.raw?.meta), JSON.stringify(Object.keys(search.raw || {})));

  const detail = await api('GET', `/properties/${propertyId}`, { token: T.s1 });
  check('تفاصيل العقار تحوي الجامعات القريبة', detail.data?.nearby_universities?.length === 5);
  check('الطالب الموثق يرى هاتف المالك', Boolean(detail.data?.owner_phone));
  const detailUnverified = await api('GET', `/properties/${propertyId}`, { token: T.s3 });
  check('غير الموثق لا يرى هاتف المالك', detailUnverified.status === 200 && !detailUnverified.data?.owner_phone);
  const detailGuest = await api('GET', `/properties/${propertyId}`);
  check('الزائر لا يرى هاتف المالك', detailGuest.status === 200 && !detailGuest.data?.owner_phone);

  console.log('— التعديل بعد الاعتماد');
  const lightEdit = await api('PUT', `/properties/${propertyId}`, { token: T.owner, json: { rent: 3200 } });
  check('تعديل السعر فوري بدون مراجعة', lightEdit.status === 200 && lightEdit.data?.sent_to_review === false, JSON.stringify(lightEdit.raw).slice(0, 120));
  const stillPublic = await api('GET', `/properties/${propertyId}`, { token: T.s1 });
  check('العقار ما زال ظاهرًا بعد تعديل خفيف', stillPublic.status === 200);
  const heavyEdit = await api('PUT', `/properties/${propertyId}`, { token: T.owner, json: { title: 'عنوان جديد للعقار' } });
  check('تعديل العنوان يعيد للمراجعة', heavyEdit.status === 200 && heavyEdit.data?.sent_to_review === true);
  check('العقار يختفي حتى إعادة الاعتماد', (await api('GET', `/properties/${propertyId}`, { token: T.s1 })).status === 404);
  await api('POST', `/admin/properties/${propertyId}/approve`, { token: T.admin });
  const moved = await api('PUT', `/properties/${propertyId}`, { token: T.owner, json: { latitude: 31.2001, longitude: 29.9187 } });
  check('رفض نقل العقار بعيدًا عن الجامعات', moved.status === 400);

  console.log('— المفضلة والخصوصية');
  const fav = await api('POST', `/favorites/property/${propertyId}`, { token: T.s1 });
  check('حفظ عقار في المفضلة', fav.status === 201);
  const favs = await api('GET', '/favorites/properties', { token: T.s1 });
  check('قائمة المفضلة', Array.isArray(favs.data) && favs.data.some((item) => item.id === propertyId && item.is_available));
  const post = await api('POST', '/posts', { token: T.s1, json: { post_type: 'need_room', university_id: 2, city: 'الجيزة', budget: 2500, description: 'مجموعة من ثلاثة طلاب تبحث عن شقة', group_size: 3, show_phone: false } });
  check('نشر منشور بحجم مجموعة', post.status === 201, JSON.stringify(post.raw).slice(0, 120));
  const postId = post.data.postId;
  await api('POST', `/favorites/post/${postId}`, { token: T.owner });
  const ownerFavPosts = await api('GET', '/favorites/posts', { token: T.owner });
  check('مفضلة المنشورات لا تسرّب هاتف الطالب', Array.isArray(ownerFavPosts.data) && ownerFavPosts.data.length === 1 && ownerFavPosts.data[0].student_phone === null);
  const feed = await api('GET', '/posts?university_id=2', { token: T.owner });
  check('المالك يرى المنشور بدون هاتف', Array.isArray(feed.data) && feed.data[0]?.student_phone === null && feed.data[0]?.group_size === 3 && feed.data[0]?.is_favorite === true);

  console.log('— الشات والحظر');
  const noContext = await api('POST', '/chats/conversations', { token: T.s1, json: { user1_id: ids.s1, user2_id: ids.owner } });
  check('رفض محادثة بلا سياق', noContext.status === 400);
  const ownerOwner = await api('POST', '/chats/conversations', { token: T.s1, json: { user1_id: ids.s1, user2_id: admin.id, post_id: postId } });
  check('رفض محادثة مع الأدمن', ownerOwner.status === 403);
  const wrongProp = await api('POST', '/chats/conversations', { token: T.s1, json: { user1_id: ids.s1, user2_id: ids.s2, property_id: propertyId } });
  check('رفض سياق عقار لا يخص الطرفين', wrongProp.status === 400);
  const conv = await api('POST', '/chats/conversations', { token: T.owner, json: { user1_id: ids.owner, user2_id: ids.s1, post_id: postId } });
  check('المالك يبدأ محادثة من منشور طالب', conv.status === 201);
  const convId = conv.data.id;
  const msg = await api('POST', '/chats', { token: T.s1, json: { conversation_id: convId, message: 'مرحبا' } });
  check('إرسال رسالة', msg.status === 201);
  await api('POST', '/chats', { token: T.s1, json: { conversation_id: convId, message: 'رسالة ثانية' } });
  const notes = await rows("SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND type = 'message'", [ids.owner]);
  check('إشعار واحد لكل محادثة', Number(notes[0].c) === 1, `count=${notes[0].c}`);
  const block = await api('POST', `/chats/block/${ids.owner}`, { token: T.s1 });
  check('حظر مستخدم', block.status === 201);
  const blockedSend = await api('POST', '/chats', { token: T.owner, json: { conversation_id: convId, message: 'هل ما زلت هنا؟' } });
  check('المحظور لا يستطيع المراسلة', blockedSend.status === 403);
  await api('DELETE', `/chats/block/${ids.owner}`, { token: T.s1 });
  check('إلغاء الحظر يعيد المراسلة', (await api('POST', '/chats', { token: T.owner, json: { conversation_id: convId, message: 'عدنا' } })).status === 201);

  console.log('— طلب الإيجار');
  const reqDates = { property_id: propertyId, start_date: tomorrow(1), end_date: tomorrow(120) };
  const request = await api('POST', '/rentals/requests', { token: T.s1, json: reqDates });
  check('الطالب يرسل طلب إيجار', request.status === 201, JSON.stringify(request.raw).slice(0, 140));
  const dupRequest = await api('POST', '/rentals/requests', { token: T.s1, json: reqDates });
  check('رفض طلب مكرر', dupRequest.status === 409);
  const unverifiedRequest = await api('POST', '/rentals/requests', { token: T.s3, json: reqDates });
  check('غير الموثق لا يطلب', unverifiedRequest.status === 403);
  const incoming = await api('GET', '/rentals/requests/incoming', { token: T.owner });
  check('المالك يرى الطلبات الواردة', Array.isArray(incoming.data) && incoming.data.length === 1 && incoming.data[0].status === 'pending');
  const strangerRespond = await api('POST', `/rentals/requests/${request.data.request_id}/respond`, { token: T.s2, json: { approve: true } });
  check('غير المالك لا يرد على الطلب', strangerRespond.status === 404 || strangerRespond.status === 403);
  await db.query("UPDATE properties SET gender_policy = 'female' WHERE id = ?", [propertyId]);
  const genderReq = await api('POST', '/rentals/requests', { token: T.s2, json: reqDates });
  check('سياسة الجنس تمنع الطلب', genderReq.status === 400 && genderReq.data?.code === 'GENDER_REQUIRED' || genderReq.status === 400);
  await db.query("UPDATE properties SET gender_policy = 'any' WHERE id = ?", [propertyId]);
  const approveReq = await api('POST', `/rentals/requests/${request.data.request_id}/respond`, { token: T.owner, json: { approve: true } });
  check('المالك يوافق على الطلب', approveReq.status === 200 && approveReq.data?.status === 'approved', JSON.stringify(approveReq.raw).slice(0, 120));
  const propAfter = await rows('SELECT availability_status FROM properties WHERE id = ?', [propertyId]);
  check('العقار الكامل يصبح مؤجرًا', propAfter[0].availability_status === 'rented');
  const mine = await api('GET', '/rentals/mine', { token: T.s1 });
  const rental = Array.isArray(mine.data) ? mine.data[0] : null;
  check('الإيجار نشط وبه السعر', rental?.status === 'active' && Number(rental?.rent_amount) === 3200, JSON.stringify(rental || {}).slice(0, 140));
  const rentalId = rental.id;

  console.log('— التمديد والإنهاء المبكر');
  const ext = await api('POST', `/rentals/${rentalId}/extensions`, { token: T.owner, json: { new_end_date: tomorrow(200) } });
  check('المالك يقترح تمديدًا', ext.status === 201, JSON.stringify(ext.raw).slice(0, 120));
  const selfAccept = await api('POST', `/rentals/extensions/${ext.data.extension_id}/respond`, { token: T.owner, json: { accept: true } });
  check('المقترح لا يوافق على اقتراحه', selfAccept.status === 400);
  const extAccept = await api('POST', `/rentals/extensions/${ext.data.extension_id}/respond`, { token: T.s1, json: { accept: true } });
  check('الطالب يقبل التمديد', extAccept.status === 200 && extAccept.data?.status === 'accepted');
  const afterExt = await rows('SELECT end_date FROM rentals WHERE id = ?', [rentalId]);
  check('تاريخ النهاية تغيّر', new Date(afterExt[0].end_date).toISOString().slice(0, 10) === tomorrow(200));
  const detailRental = await api('GET', `/rentals/${rentalId}`, { token: T.s1 });
  check('تفاصيل الإيجار', detailRental.status === 200 && Number(detailRental.data?.rent_amount) === 3200);
  const noReason = await api('POST', `/rentals/${rentalId}/end-early`, { token: T.s1, json: {} });
  check('الإنهاء المبكر يتطلب سببًا', noReason.status === 400);
  const strangerEnd = await api('POST', `/rentals/${rentalId}/end-early`, { token: T.s2, json: { reason: 'تجربة' } });
  check('غير الأطراف لا ينهي الإيجار', strangerEnd.status === 403);
  const end = await api('POST', `/rentals/${rentalId}/end-early`, { token: T.s1, json: { reason: 'انتقلت لمدينة أخرى' } });
  check('الطالب ينهي الإيجار مبكرًا', end.status === 200, JSON.stringify(end.raw).slice(0, 120));
  const afterEnd = await rows('SELECT status, ended_by FROM rentals WHERE id = ?', [rentalId]);
  check('حالة الإيجار منتهي', afterEnd[0].status === 'ended' && Number(afterEnd[0].ended_by) === ids.s1);
  const propEnd = await rows('SELECT availability_status FROM properties WHERE id = ?', [propertyId]);
  check('العقار يحتاج تحديثًا بعد آخر إيجار', propEnd[0].availability_status === 'needs_update');
  const editNeedsUpdate = await api('PUT', `/properties/${propertyId}`, { token: T.owner, json: { rent: 3300 } });
  check('عقار يحتاج تحديثًا يُمنع تعديله الخفيف', editNeedsUpdate.status === 400);

  console.log('— الحذف الآمن');
  const delProp = await api('DELETE', `/properties/${propertyId}`, { token: T.owner });
  check('حذف عقار له سجل إيجارات = أرشفة', delProp.status === 200 && delProp.data?.mode === 'archived', JSON.stringify(delProp.raw).slice(0, 100));
  const archived = await rows('SELECT deleted_at FROM properties WHERE id = ?', [propertyId]);
  check('الأرشفة تحفظ السجل', archived.length === 1 && archived[0].deleted_at);
  check('العقار المؤرشف لا يظهر', (await api('GET', `/properties/${propertyId}`, { token: T.s1 })).status === 404);
  const rentalsKept = await rows('SELECT id FROM rentals WHERE id = ?', [rentalId]);
  check('سجل الإيجار باقٍ بعد الأرشفة', rentalsKept.length === 1);
  const created2 = await api('POST', '/properties/with-images', { token: T.owner, form: propertyForm({ latitude: '30.0750', longitude: '31.2800', title: 'عقار قرب عين شمس' }) });
  check('عقار قرب عين شمس يُسند لجامعة عين شمس', created2.status === 201 && Number(created2.data.university_id) === 4, JSON.stringify(created2.raw).slice(0, 100));
  const delFresh = await api('DELETE', `/properties/${created2.data.propertyId}`, { token: T.owner });
  check('حذف عقار بلا سجل = حذف فعلي', delFresh.data?.mode === 'deleted');

  console.log('— المنشورات والأدمن');
  const hide = await api('POST', `/admin/posts/${postId}/hide`, { token: T.admin, json: {} });
  check('إخفاء المنشور يتطلب سببًا', hide.status === 400);
  const hide2 = await api('POST', `/admin/posts/${postId}/hide`, { token: T.admin, json: { reason: 'محتوى غير مناسب' } });
  check('إخفاء المنشور بسبب', hide2.status === 200);
  const reopen = await api('PUT', `/posts/${postId}`, { token: T.s1, json: { status: 'active' } });
  check('الطالب لا يستطيع إعادة فتح منشور أخفته الإدارة', reopen.status === 403);
  const adminConv = await api('GET', `/admin/conversations/${convId}/messages`, { token: T.admin });
  check('قراءة المحادثة تتطلب سببًا', adminConv.status === 400);
  const adminConv2 = await api('GET', `/admin/conversations/${convId}/messages?reason=${encodeURIComponent('مراجعة بلاغ احتيال')}`, { token: T.admin });
  check('قراءة المحادثة بسبب', adminConv2.status === 200 && Array.isArray(adminConv2.data));
  const audit = await api('GET', '/admin/audit-log', { token: T.admin });
  check('سجل الإجراءات يحوي قراءة المحادثة', Array.isArray(audit.data) && audit.data.some((row) => row.action === 'read_conversation'));
  const suspendNoReason = await api('POST', `/admin/users/${ids.s2}/suspend`, { token: T.admin, json: {} });
  check('التعليق يتطلب سببًا', suspendNoReason.status === 400);
  const nonAdmin = await api('GET', '/admin/stats', { token: T.s1 });
  check('الطالب لا يدخل لوحة الأدمن', nonAdmin.status === 403);
  const stats = await api('GET', '/admin/stats', { token: T.admin });
  check('إحصائيات الأدمن', stats.status === 200 && stats.data?.by_university?.length === 5);

  console.log('— البلاغات');
  const [rentalReview] = await db.query(
    "INSERT INTO rental_reviews (rental_id, reviewer_id, reviewee_id, direction, rating, comment, status, revealed_at) VALUES (?, ?, ?, 'student_to_owner', 1, 'تعليق مسيء', 'visible', NOW())",
    [rentalId, ids.s1, ids.owner]
  );
  const report = await api('POST', '/reports', { token: T.owner, json: { target_type: 'review', target_id: rentalReview.insertId, review_type: 'rental', reason: 'inappropriate' } });
  check('بلاغ على تقييم', report.status === 201, JSON.stringify(report.raw).slice(0, 100));
  const reports = await api('GET', '/admin/reports?status=pending', { token: T.admin });
  const reportRow = Array.isArray(reports.data) ? reports.data.find((item) => item.target_type === 'review') : null;
  const removeReview = await api('POST', `/admin/reports/${reportRow?.id}/review`, { token: T.admin, json: { action: 'remove_target' } });
  check('إزالة تقييم من البلاغ تعمل (كانت 500)', removeReview.status === 200, JSON.stringify(removeReview.raw).slice(0, 120));
  const selfReport = await api('POST', '/reports', { token: T.owner, json: { target_type: 'user', target_id: ids.owner, reason: 'spam' } });
  check('لا يمكن الإبلاغ عن النفس', selfReport.status === 400);
  const userReport = await api('POST', '/reports', { token: T.s2, json: { target_type: 'user', target_id: ids.owner, reason: 'scam', details: 'اختبار' } });
  check('بلاغ على مستخدم', userReport.status === 201);

  console.log('— الحساب والتوثيق');
  const wrongCurrent = await api('POST', '/auth/change-password', { token: T.s2, json: { current_password: 'wrong', new_password: 'NewPassw0rd' } });
  check('رفض كلمة المرور الحالية الخاطئة', wrongCurrent.status === 400);
  const changed = await api('POST', '/auth/change-password', { token: T.s2, json: { current_password: 'Passw0rd!x', new_password: 'NewPassw0rd' } });
  check('تغيير كلمة المرور', changed.status === 200 && changed.data?.token);
  const oldToken = await api('GET', '/auth/me', { token: T.s2 });
  check('الجلسة القديمة تنتهي بعد تغيير كلمة المرور', oldToken.status === 401);
  const newLogin = await api('POST', '/auth/login', { json: { email: s2Reg.email, password: 'NewPassw0rd' } });
  check('الدخول بكلمة المرور الجديدة', newLogin.status === 200);
  const badLogin = await api('POST', '/auth/login', { json: { email: s2Reg.email, password: 'nope-nope1' } });
  check('الدخول الخاطئ يرجع رسالة واضحة', badLogin.status === 401 && /غير صحيحة/.test(badLogin.raw?.error?.message || ''));
  const verifReq = await api('POST', '/auth/request-verification', { token: T.owner, json: { note: 'أملك ثلاث شقق في الجيزة وأديرها منذ سنتين' } });
  check('طلب توثيق مالك', verifReq.status === 200);
  const verifDecide = await api('POST', `/admin/users/${ids.owner}/verification`, { token: T.admin, json: { decision: 'verified', note: 'تم التحقق هاتفيًا' } });
  check('الأدمن يوثّق المالك', verifDecide.status === 200);
  const me = await api('GET', '/auth/me', { token: T.owner });
  check('حالة التوثيق في الحساب', me.data?.verification_status === 'verified');
  const delNoConfirm = await api('POST', '/auth/delete-account', { token: T.s3, json: { confirmation: 'خطأ' } });
  check('حذف الحساب يتطلب عبارة التأكيد', delNoConfirm.status === 400);
  const delBlocked = await api('POST', '/auth/delete-account', { token: T.s3, json: { confirmation: 'حذف حسابي', password: 'Passw0rd!x' } });
  check('حذف حساب بلا إيجارات', delBlocked.status === 200, JSON.stringify(delBlocked.raw).slice(0, 100));
  const anonymized = await rows('SELECT name, phone, email, deleted_at FROM users WHERE id = ?', [ids.s3]);
  check('إخفاء هوية الحساب المحذوف', anonymized[0].name === 'مستخدم محذوف' && anonymized[0].phone === null && anonymized[0].deleted_at && anonymized[0].email.endsWith('@deleted.invalid'));

  console.log('— الجامعات');
  const universities = await api('GET', '/universities');
  check('الجامعات تحوي الإحداثيات', Array.isArray(universities.data) && universities.data.length === 5 && universities.data.every((u) => typeof u.latitude === 'number'));
} catch (error) {
  failures.push(`استثناء غير متوقع: ${error.stack}`);
  console.error(error);
}

console.log(`\nنجح ${passed} اختبارًا، وفشل ${failures.length}.`);
failures.forEach((failure) => console.log(` - ${failure}`));
await db.end();
process.exit(failures.length ? 1 : 0);
