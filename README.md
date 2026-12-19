# حُجرة (Hugra) — منصة سكن الطلاب الجامعيين

منصة مجانية تربط طلاب 5 جامعات في القاهرة الكبرى (مودرن أكاديمي المعادي، القاهرة، حلوان، عين شمس، الأزهر) بملاك السكن القريب منهم.
لا مدفوعات ولا عمولات داخل المنصة: الإيجار «سجل اتفاق» بين المالك والطالب، والسداد يتم بينهما مباشرة.

> ملفات مرافقة: [`docs/ROLES.md`](docs/ROLES.md) (ماذا يفعل كل دور بالتفصيل) · [`docs/CHANGES.md`](docs/CHANGES.md) (ما الذي تغيّر ولماذا، وحدود معروفة)

## المكوّنات

| الجزء | التقنية |
|---|---|
| `Backend/` | Node.js (ESM) + Express + MySQL/MariaDB + Socket.io + Zod |
| `Frontend/study-stay/` | React 19 + TypeScript + Vite + Tailwind v4 + Leaflet (OpenStreetMap) |
| خدمات خارجية | Cloudinary (صور) · SMTP (بريد) · Google Sign-In · Firebase FCM (اختياري) · Redis (اختياري) |

## التشغيل المحلي

```bash
# 1) قاعدة البيانات (MySQL 8 أو MariaDB 10.6+)
cd Backend && cp .env.example .env      # عبّئ DB_PASSWORD وJWT_SECRET وغيرها
npm install
npm run db:init                          # إنشاء القاعدة + الجامعات + كل الـ migrations
npm run dev                              # http://localhost:5000

# 2) الواجهة
cd ../Frontend/study-stay && cp .env.example .env
npm install
npm run dev                              # http://localhost:5173
```

**حساب الأدمن:** يدخل عبر Google فقط، ويُمنح الدور تلقائيًا إن كان بريده ضمن `ADMIN_EMAILS`.

### بيانات تجريبية (على قاعدة مؤقتة فقط)
```bash
NODE_ENV=test CLOUDINARY_MOCK_UPLOADS=true DB_NAME=hugrah_demo npm run seed:demo
# كلمة مرور الحسابات التجريبية: Demo12345 (admin@hugra.test, owner1@hugra.test, student1@hugra.test ...)
```
السكربت يرفض العمل على القاعدتين `hugrah` و`studystay` لحمايتك من الكتابة على بيانات حقيقية.

## الاختبارات

```bash
# الخادم: 91 فحصًا تكامليًا (تسجيل، موقع ومسافة، مراجعة، طلب إيجار، تمديد، إنهاء، شات وحظر، صلاحيات، بلاغات...)
cd Backend && NODE_ENV=test CLOUDINARY_MOCK_UPLOADS=true DB_NAME=hugrah_test npm run test:platform
# اختبارات أقدم متخصصة: test:republish · test:reminders · test:chat-concurrency · scripts/test-rentals.js ...

# الواجهة: اختبار دخان لكل صفحات الأدوار + تدفقات تفاعلية على خادم حقيقي (jsdom)
cd Frontend/study-stay && VITE_API_BASE_URL=http://127.0.0.1:5055/api/v1 SEED_FILE=/tmp/seed.json npm test
```
(الواجهة تحتاج خادمًا يعمل على المنفذ 5055 وقاعدة مزروعة بـ `seed:demo --out /tmp/seed.json`.)

## الإعداد للإنتاج

- ضع كل الأسرار في متغيرات البيئة (راجع `Backend/.env.example`). **لا توجد كلمات سر افتراضية في الكود**، والملف `.env` ومجلد `backups/` مستبعدان من Git.
- `JWT_SECRET` عشوائي وطويل. الجلسة 7 أيام، وتُبطَل كل الجلسات عند تغيير كلمة المرور أو «الخروج من كل الأجهزة».
- Socket.io يحتاج خادمًا يعمل باستمرار (VPS/Render/Railway/Fly). **لا يعمل على Vercel Serverless**؛ إن استضفت الواجهة على Vercel فاستضف الخادم في مكان آخر. عند تشغيل أكثر من نسخة اضبط `REDIS_URL`.
- اضبط `ALLOWED_ORIGINS` و`FRONTEND_URL` على نطاق الواجهة الحقيقي، و`TRUST_PROXY=true` خلف Nginx/Cloudflare.
- راجع إحداثيات الجامعات من لوحة الأدمن ← «الجامعات»: القيم الأولية **تقريبية** لمواقع الحرم الرئيسي.

## جاهزية التطبيق (موبايل) والذكاء الاصطناعي

- الـ API موحّد وثابت (`/api/v1`، غلاف `{success, data, meta | error}`، JWT Bearer) ويصلح للتطبيق دون تغيير.
- تسجيل رموز الأجهزة جاهز (`POST /devices`)، وإرسال Push عبر FCM مفعّل في الخادم عند ضبط `FIREBASE_SERVICE_ACCOUNT` (كل إشعار داخلي يُرسل Push تلقائيًا). **عميل الويب لا يسجّل رموزًا**؛ هذا دور التطبيق.
- أماكن طبيعية لإضافة الذكاء الاصطناعي لاحقًا: ترتيب/ترشيح العقارات (المسافة والميزانية والنوع متوفرة في الداتا)، مطابقة الطلاب بمنشورات الزملاء، فحص جودة الإعلان قبل المراجعة اليدوية، مساعد بحث بلغة طبيعية فوق `GET /properties`.
