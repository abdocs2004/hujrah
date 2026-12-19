// بيانات تجريبية للتطوير والعرض. تعمل على قاعدة مؤقتة فقط وتستخدم رفعًا وهميًا للصور.
// الاستخدام: NODE_ENV=test CLOUDINARY_MOCK_UPLOADS=true DB_NAME=hugrah_demo node scripts/seed-demo.js [--out file.json]
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import fs from 'node:fs';

const dbName = (process.env.DB_NAME || '').toLowerCase();
if (!dbName || ['studystay', 'hugrah'].includes(dbName)) { console.error('ارفض التشغيل على قاعدة حقيقية.'); process.exit(1); }
process.env.NODE_ENV = 'test';
process.env.CLOUDINARY_MOCK_UPLOADS = 'true';
process.env.DISABLE_RENTAL_WORKER = 'true';

const { default: db } = await import('../src/config/db.js');
const { default: bcrypt } = await import('bcryptjs');
await import('../src/server.js');
const BASE = `http://127.0.0.1:${process.env.PORT || 5055}/api/v1`;
const PASSWORD = 'Demo12345';

const api = async (method, path, { token, json, form } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) body = form;
  const response = await fetch(`${BASE}${path}`, { method, headers, body });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${JSON.stringify(data)}`);
  return data && 'data' in data ? data.data : data;
};
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(40)]);
const propertyForm = (fields, count = 4) => {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => form.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v)));
  for (let i = 0; i < count; i += 1) form.append('images', new Blob([png()], { type: 'image/png' }), `p${i}.png`);
  return form;
};
const tokenOf = (user) => jwt.sign({ id: user.id, email: user.email, role: user.role, token_version: 0 }, process.env.JWT_SECRET, { expiresIn: '12h' });
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const mkUser = async (name, email, role, extra = {}) => {
  const hash = await bcrypt.hash(PASSWORD, 10);
  const [r] = await db.query(
    "INSERT INTO users (name, email, password, role, phone, email_verified, university_id, gender, bio) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)",
    [name, email, hash, role, '01012345678', extra.university_id ?? null, extra.gender ?? null, extra.bio ?? null]
  );
  const user = { id: r.insertId, name, email, role };
  return { ...user, token: tokenOf(user) };
};

const admin = await mkUser('مدير المنصة', 'admin@hugra.test', 'admin');
const owner1 = await mkUser('أحمد المالك', 'owner1@hugra.test', 'owner');
const owner2 = await mkUser('منى العقارات', 'owner2@hugra.test', 'owner');
const s1 = await mkUser('سارة الطالبة', 'student1@hugra.test', 'student', { university_id: 2, gender: 'female', bio: 'طالبة هندسة، هادئة وملتزمة' });
const s2 = await mkUser('كريم الطالب', 'student2@hugra.test', 'student', { university_id: 4, gender: 'male' });
const s3 = await mkUser('ياسمين', 'student3@hugra.test', 'student', { university_id: 1, gender: 'female' });

const base = { halls: 1, bathrooms: 1, features: ['wifi', 'ac', 'furnished'], gender_policy: 'any' };
const specs = [
  { owner: owner1, title: 'شقة مفروشة قرب بوابة جامعة القاهرة', description: 'شقة هادئة بالدور الثالث مع أسانسير، قريبة من المترو والجامعة.', city: 'الجيزة', address: 'شارع الجامعة، الجيزة', latitude: 30.0285, longitude: 31.2130, rent: 4500, rooms: 3, size: 120, rental_type: 'whole', total_units: 1 },
  { owner: owner1, title: 'سكن طلاب بالسرير بجوار عين شمس', description: 'غرف مشتركة نظيفة وإنترنت سريع ومطبخ مجهز، مخصص للطلاب.', city: 'القاهرة', address: 'العباسية، شارع الخليفة المأمون', latitude: 30.0715, longitude: 31.2790, rent: 1500, rooms: 3, size: 140, rental_type: 'per_bed', total_units: 6, gender_policy: 'male' },
  { owner: owner2, title: 'غرف للطالبات في المعادي', description: 'سكن آمن للطالبات مع حارس وأسانسير ومواصلات قريبة من مودرن أكاديمي.', city: 'القاهرة', address: 'المعادي، شارع 9', latitude: 29.9625, longitude: 31.2590, rent: 2200, rooms: 4, size: 160, rental_type: 'per_room', total_units: 4, gender_policy: 'female' },
  { owner: owner2, title: 'شقة قريبة من جامعة حلوان', description: 'شقة واسعة بجوار محطة المترو، مناسبة لمجموعة أصدقاء.', city: 'القاهرة', address: 'عين حلوان', latitude: 29.8680, longitude: 31.3200, rent: 3000, rooms: 3, size: 110, rental_type: 'whole', total_units: 1 },
  { owner: owner1, title: 'شقة قيد المراجعة بالأزهر', description: 'شقة جديدة لم تُعتمد بعد من الإدارة للاختبار.', city: 'القاهرة', address: 'مدينة نصر', latitude: 30.0620, longitude: 31.3300, rent: 2800, rooms: 2, size: 90, rental_type: 'whole', total_units: 1 },
];
const props = [];
for (const [index, spec] of specs.entries()) {
  const { owner, ...fields } = spec;
  const created = await api('POST', '/properties/with-images', { token: owner.token, form: propertyForm({ ...base, ...fields }, 4 + (index % 3)) });
  props.push({ id: created.propertyId, owner });
  if (index < 4) await api('POST', `/admin/properties/${created.propertyId}/approve`, { token: admin.token });
}

await api('POST', '/posts', { token: s1.token, json: { post_type: 'need_room', university_id: 2, city: 'الجيزة', budget: 2500, group_size: 3, rooms: 2, bathrooms: 1, description: 'ثلاث طالبات هندسة نبحث عن شقة قريبة من الجامعة', gender_preference: 'female', show_phone: false } });
await api('POST', '/posts', { token: s2.token, json: { post_type: 'have_room', university_id: 4, city: 'القاهرة', budget: 1800, spots_available: 2, rooms: 3, bathrooms: 1, description: 'عندي سريران فاضيان في شقة بالعباسية، الجو هادئ', gender_preference: 'male', show_phone: true } });

const conv = await api('POST', '/chats/conversations', { token: s1.token, json: { user1_id: s1.id, user2_id: owner1.id, property_id: props[0].id } });
await api('POST', '/chats', { token: s1.token, json: { conversation_id: conv.id, message: 'السلام عليكم، هل الشقة ما زالت متاحة؟' } });
await api('POST', '/chats', { token: owner1.token, json: { conversation_id: conv.id, message: 'وعليكم السلام، نعم متاحة. تفضلي بالمعاينة.' } });

const req1 = await api('POST', '/rentals/requests', { token: s2.token, json: { property_id: props[1].id, start_date: day(5), end_date: day(160), message: 'أريد سريرًا من أول الشهر' } });
await api('POST', `/rentals/requests/${req1.request_id}/respond`, { token: owner1.token, json: { approve: true } });
await api('POST', '/rentals/requests', { token: s1.token, json: { property_id: props[3].id, start_date: day(10), end_date: day(200), message: 'مهتمة بالسكن' } }).catch(() => null);
const mine = await api('GET', '/rentals/mine', { token: s2.token });
await api('POST', `/rentals/${mine[0].id}/extensions`, { token: owner1.token, json: { new_end_date: day(260) } });
await api('POST', '/favorites/property/' + props[0].id, { token: s1.token });
await api('POST', '/auth/request-verification', { token: owner2.token, json: { note: 'أملك عدة عقارات في المعادي وأديرها منذ سنوات' } });
await api('POST', '/reports', { token: s3.token, json: { target_type: 'property', target_id: props[2].id, reason: 'fake', details: 'الصور لا تطابق الواقع' } });

const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;
const summary = { password: PASSWORD, admin, owner1, owner2, s1, s2, s3, properties: props.map((p) => p.id), conversation: conv.id, rental: mine[0].id };
if (out) fs.writeFileSync(out, JSON.stringify(summary, null, 2));
console.log('تم إنشاء البيانات التجريبية.', out ? `الملف: ${out}` : '');
await db.end();
process.exit(0);
