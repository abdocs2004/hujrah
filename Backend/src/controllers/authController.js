import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import db from '../config/db.js';
import { verifyGoogleIdToken } from '../services/googleAuthService.js';
import { issueOtp, consumeOtp } from '../services/emailOtpService.js';
import { sendPasswordResetEmail } from '../services/mailService.js';
import { anonymizeUser } from '../services/userService.js';

const generateToken = (id, email, role, tokenVersion = 0) => jwt.sign(
  { id, email, role, token_version: tokenVersion },
  process.env.JWT_SECRET,
  { expiresIn: '7d' }
);

const adminEmails = () => new Set(
  (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
);

const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  phone: user.phone,
  university: user.university_name || null,
  university_id: user.university_id,
  bio: user.bio,
  profile_image: user.profile_image,
  gender: user.gender || null,
  verification_status: user.verification_status,
  verification_requested_at: user.verification_requested_at || null,
  email_verified: Boolean(user.email_verified),
  has_password: Boolean(user.password),
  google_linked: Boolean(user.google_id),
});

const issueLogin = (res, user, warning) => res.json({
  token: generateToken(user.id, user.email, user.role, user.token_version),
  user: publicUser(user),
  ...(warning ? { warning } : {}),
});

export const registerUser = async (req, res) => {
  const { name, email: rawEmail, password, phone, role, university_id: universityId } = req.body;
  const email = rawEmail.toLowerCase();

  if (!['student', 'owner'].includes(role)) {
    return res.status(400).json({ message: 'نوع الحساب يجب أن يكون طالباً أو مالكاً' });
  }

  if (adminEmails().has(email)) {
    return res.status(403).json({ message: 'الأدمن يدخل عبر Google فقط' });
  }

  try {
    const [existing] = await db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    if (existing.length) return res.status(409).json({ message: 'البريد الإلكتروني مستخدم بالفعل' });

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await db.query(
      `INSERT INTO users (name, email, password, phone, role, university_id, gender)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [name, email, passwordHash, phone, role, role === 'student' ? universityId || null : null, req.body.gender || null]
    );
    const [created] = await db.query(
      'SELECT u.*, university.name AS university_name FROM users u LEFT JOIN universities university ON university.id = u.university_id WHERE u.id = ?',
      [result.insertId]
    );
    let warning;
    try {
      await issueOtp(created[0], 'verify_email');
    } catch (mailError) {
      console.error('Verification email delivery failed:', mailError.message);
      warning = 'تم إنشاء الحساب، لكن تعذر إرسال رسالة التفعيل. حاول إعادة الإرسال لاحقًا.';
    }
    return issueLogin(res, created[0], warning);
  } catch (error) {
    console.error('Password registration error:', error);
    return res.status(500).json({ message: 'حدث خطأ في الخادم أثناء إنشاء الحساب' });
  }
};

export const loginUser = async (req, res) => {
  const { email: rawEmail, password } = req.body;
  const email = rawEmail.toLowerCase();

  try {
    const [users] = await db.query(
      'SELECT u.*, university.name AS university_name FROM users u LEFT JOIN universities university ON university.id = u.university_id WHERE u.email = ? LIMIT 1',
      [email]
    );
    const user = users[0];
    if (!user) return res.status(401).json({ message: 'البريد أو كلمة المرور غير صحيحة' });
    if (user.is_suspended) return res.status(403).json({ message: 'تم تعليق هذا الحساب. تواصل مع الإدارة لمزيد من التفاصيل.' });
    if (user.role === 'admin') return res.status(403).json({ message: 'الأدمن يدخل عبر Google فقط' });
    if (!user.password) return res.status(401).json({ message: 'هذا الحساب مسجل عبر Google، استخدم زر Google' });
    if (!(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'البريد أو كلمة المرور غير صحيحة' });
    }
    return issueLogin(res, user);
  } catch (error) {
    console.error('Password login error:', error);
    return res.status(500).json({ message: 'حدث خطأ في الخادم أثناء تسجيل الدخول' });
  }
};

export const googleLogin = async (req, res) => {
  const { id_token: idToken, role } = req.body;

  if (!idToken || typeof idToken !== 'string') {
    return res.status(400).json({ message: 'رمز Google مطلوب' });
  }

  if (role !== undefined && !['student', 'owner'].includes(role)) {
    return res.status(400).json({ message: 'الدور المختار غير صالح' });
  }

  let payload;
  try {
    payload = await verifyGoogleIdToken(idToken);
  } catch (error) {
    console.error('Google token verification failed:', error.message);
    return res.status(401).json({ message: 'رمز Google غير صالح أو منتهي الصلاحية' });
  }

  const email = payload?.email?.trim().toLowerCase();
  if (!payload?.sub || !email || payload.email_verified !== true) {
    return res.status(401).json({ message: 'يجب استخدام حساب Google موثق بالبريد الإلكتروني' });
  }

  const isAdminEmail = adminEmails().has(email);

  try {
    const [matches] = await db.query(
      `SELECT u.*, university.name AS university_name
       FROM users u
       LEFT JOIN universities university ON university.id = u.university_id
       WHERE u.google_id = ? OR u.email = ? LIMIT 1`,
      [payload.sub, email]
    );
    let user = matches[0];

    if (!user) {
      if (isAdminEmail) {
        const [result] = await db.query(
          `INSERT INTO users (name, email, google_id, role, profile_image, password, email_verified)
           VALUES (?, ?, ?, 'admin', ?, NULL, 1)`,
          [payload.name || email, email, payload.sub, payload.picture || null]
        );
        const [created] = await db.query(
          'SELECT u.*, university.name AS university_name FROM users u LEFT JOIN universities university ON university.id = u.university_id WHERE u.id = ?',
          [result.insertId]
        );
        user = created[0];
      } else if (!role) {
        return res.json({
          needs_registration: true,
          google_profile: {
            google_id: payload.sub,
            name: payload.name || email,
            email,
            profile_image: payload.picture || null,
          },
        });
      } else {
        const [result] = await db.query(
          `INSERT INTO users
            (name, email, google_id, role, phone, university_id, profile_image, password, email_verified)
           VALUES (?, ?, ?, ?, NULL, NULL, ?, NULL, 1)`,
          [
            payload.name || email,
            email,
            payload.sub,
            role,
            payload.picture || null,
          ]
        );
        const [created] = await db.query(
          'SELECT u.*, university.name AS university_name FROM users u LEFT JOIN universities university ON university.id = u.university_id WHERE u.id = ?',
          [result.insertId]
        );
        user = created[0];
      }
    } else {
      if (user.is_suspended) {
        return res.status(403).json({ message: 'تم تعليق هذا الحساب. تواصل مع الإدارة لمزيد من التفاصيل.' });
      }

      // Existing accounts keep their database role. Only the server-side
      // administrator allowlist may promote an account during Google login.
      const nextRole = isAdminEmail ? 'admin' : user.role;
      const isLinkingLegacyPassword = !user.google_id && Boolean(user.password);
      await db.query(
        `UPDATE users
         SET google_id = ?, name = ?, email = ?, profile_image = ?, role = ?, password = ?, email_verified = 1
         WHERE id = ?`,
        [payload.sub, payload.name || user.name, email, payload.picture || user.profile_image, nextRole, isLinkingLegacyPassword ? null : user.password, user.id]
      );
      const [updated] = await db.query(
        'SELECT u.*, university.name AS university_name FROM users u LEFT JOIN universities university ON university.id = u.university_id WHERE u.id = ?',
        [user.id]
      );
      user = updated[0];
    }

    if (user.is_suspended) {
      return res.status(403).json({ message: 'تم تعليق هذا الحساب. تواصل مع الإدارة لمزيد من التفاصيل.' });
    }

    return res.json({ token: generateToken(user.id, user.email, user.role, user.token_version), user: publicUser(user) });
  } catch (error) {
    console.error('Google authentication error:', error);
    return res.status(500).json({ message: 'حدث خطأ في الخادم أثناء تسجيل الدخول' });
  }
};

export const verifyEmail = async (req, res) => {
  const { code } = req.body;
  if (!(await consumeOtp(req.user.id, 'verify_email', code))) {
    return res.status(400).json({ message: 'كود التفعيل غير صالح أو منتهي الصلاحية' });
  }
  await db.query('UPDATE users SET email_verified = 1 WHERE id = ?', [req.user.id]);
  const [rows] = await db.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
  return res.json({ message: 'تم تفعيل بريدك الإلكتروني بنجاح', user: publicUser(rows[0]) });
};

export const resendVerification = async (req, res) => {
  const [recent] = await db.query(
    'SELECT created_at FROM email_otps WHERE user_id = ? AND purpose = ? ORDER BY id DESC LIMIT 1',
    [req.user.id, 'verify_email']
  );
  if (recent[0] && Date.now() - new Date(recent[0].created_at).getTime() < 60000) {
    return res.status(429).json({ message: 'انتظر 60 ثانية قبل إعادة الإرسال' });
  }
  const [hourly] = await db.query(
    'SELECT COUNT(*) AS count FROM email_otps WHERE user_id = ? AND purpose = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)',
    [req.user.id, 'verify_email']
  );
  if (hourly[0].count >= 5) return res.status(429).json({ message: 'تم تجاوز حد إعادة الإرسال، حاول لاحقًا' });
  try {
    const [users] = await db.query('SELECT id,email FROM users WHERE id = ?', [req.user.id]);
    await issueOtp(users[0], 'verify_email');
    return res.json({ message: 'تم إرسال كود تفعيل جديد' });
  } catch (error) {
    console.error('Verification resend failed:', error.message);
    return res.status(503).json({ message: 'تعذر إرسال كود التفعيل، حاول لاحقًا' });
  }
};

export const forgotPassword = async (req, res) => {
  const generic = { message: 'إن كان الإيميل مسجلًا ستصلك رسالة' };
  const started = Date.now();
  try {
    const [users] = await db.query('SELECT * FROM users WHERE email = ? LIMIT 1', [req.body.email.toLowerCase()]);
    const user = users[0];
    if (user && !user.is_suspended && user.role !== 'admin') {
      try { await issueOtp(user, 'reset_password'); } catch (error) { console.error('Password reset email failed:', error.message); }
    }
  } finally {
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, 350 - (Date.now() - started))));
  }
  return res.json(generic);
};

export const resetPassword = async (req, res) => {
  const { email: rawEmail, code, new_password: newPassword } = req.body;
  const [users] = await db.query('SELECT * FROM users WHERE email = ? LIMIT 1', [rawEmail.toLowerCase()]);
  const user = users[0];
  if (!user || user.role === 'admin') return res.status(400).json({ message: 'بيانات الاستعادة غير صالحة' });
  if (!(await consumeOtp(user.id, 'reset_password', code))) return res.status(400).json({ message: 'كود الاستعادة غير صالح أو منتهي الصلاحية' });
  const hash = await bcrypt.hash(newPassword, 10);
  await db.query('UPDATE users SET password = ?, email_verified = 1, token_version = token_version + 1 WHERE id = ?', [hash, user.id]);
  await db.query('UPDATE email_otps SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [user.id]);
  return res.json({ message: 'تم تغيير كلمة المرور بنجاح' });
};

export const getMe = async (req, res) => {
  try {
    const [users] = await db.query(
      `SELECT u.id, u.name, u.email, u.role, u.phone, university.name AS university,
              u.university_id, u.bio, u.profile_image, u.verification_status, u.verification_note,
              u.verification_requested_at, u.gender, u.email_notifications,
              u.email_verified, u.created_at, (u.password IS NOT NULL) AS has_password,
              (u.google_id IS NOT NULL) AS google_linked
       FROM users u
       LEFT JOIN universities university ON university.id = u.university_id
       WHERE u.id = ? AND u.deleted_at IS NULL`,
      [req.user.id]
    );
    if (users.length === 0) return res.status(404).json({ message: 'المستخدم غير موجود' });
    return res.json({
      ...users[0],
      has_password: Boolean(users[0].has_password),
      google_linked: Boolean(users[0].google_linked),
      email_notifications: Boolean(users[0].email_notifications),
    });
  } catch (error) {
    console.error('Get profile error:', error);
    return res.status(500).json({ message: 'حدث خطأ في الخادم أثناء جلب الملف الشخصي' });
  }
};

export const getUserById = async (req, res) => {
  try {
    const [users] = await db.query(
      `SELECT u.id, u.name, u.email, u.role, u.phone, university.name AS university,
              u.university_id, u.bio, u.profile_image, u.created_at, u.deleted_at,
              (u.verification_status = 'verified') AS verified
       FROM users u
       LEFT JOIN universities university ON university.id = u.university_id
       WHERE u.id = ?`,
      [req.params.id]
    );
    if (users.length === 0 || (users[0].deleted_at && req.user.role !== 'admin')) return res.status(404).json({ message: 'المستخدم غير موجود' });
    const { deleted_at: _deleted, ...user } = users[0];
    user.verified = Boolean(user.verified);
    if (req.user.id !== user.id && req.user.role !== 'admin') {
      delete user.email;
      delete user.phone;
    }
    return res.json(user);
  } catch (error) {
    console.error('Get user error:', error);
    return res.status(500).json({ message: 'حدث خطأ في الخادم أثناء جلب تفاصيل المستخدم' });
  }
};

// ===== إدارة الحساب =====
export const changePassword = async (req, res) => {
  const { current_password: currentPassword, new_password: newPassword } = req.body;
  try {
    const [[user]] = await db.query('SELECT id, email, role, password, token_version FROM users WHERE id = ?', [req.user.id]);
    if (user.role === 'admin') return res.status(403).json({ message: 'الأدمن يدخل عبر Google فقط' });
    if (user.password) {
      if (!currentPassword || !(await bcrypt.compare(currentPassword, user.password))) {
        return res.status(400).json({ message: 'كلمة المرور الحالية غير صحيحة', field: 'current_password' });
      }
    }
    if (newPassword.toLowerCase().includes(String(user.email).split('@')[0].toLowerCase()) && newPassword.length < 12) {
      return res.status(400).json({ message: 'لا تجعل كلمة المرور مشابهة لبريدك الإلكتروني', field: 'new_password' });
    }
    const hash = await bcrypt.hash(newPassword, 10);
    await db.query('UPDATE users SET password = ?, token_version = token_version + 1 WHERE id = ?', [hash, user.id]);
    // نُصدر رمزًا جديدًا حتى تبقى هذه الجلسة مفتوحة وتنتهي الجلسات الأخرى.
    return res.json({
      message: 'تم تغيير كلمة المرور. تم تسجيل خروجك من باقي الأجهزة',
      token: generateToken(user.id, user.email, user.role, Number(user.token_version) + 1),
    });
  } catch (error) {
    console.error('Change password error:', error);
    return res.status(500).json({ message: 'تعذر تغيير كلمة المرور' });
  }
};

export const logoutAllDevices = async (req, res) => {
  await db.query('UPDATE users SET token_version = token_version + 1 WHERE id = ?', [req.user.id]);
  return res.json({ message: 'تم تسجيل الخروج من كل الأجهزة' });
};

export const requestEmailChange = async (req, res) => {
  const { new_email: newEmail, password } = req.body;
  try {
    const [[user]] = await db.query('SELECT id, email, role, password, google_id FROM users WHERE id = ?', [req.user.id]);
    if (user.role === 'admin' || user.google_id) {
      return res.status(400).json({ message: 'بريد الحسابات المرتبطة بـ Google يتغير من حساب Google نفسه' });
    }
    if (!user.password || !(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({ message: 'كلمة المرور غير صحيحة', field: 'password' });
    }
    if (newEmail === user.email) return res.status(400).json({ message: 'هذا هو بريدك الحالي بالفعل', field: 'new_email' });
    const [existing] = await db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [newEmail]);
    if (existing.length) return res.status(409).json({ message: 'هذا البريد مستخدم بالفعل', field: 'new_email' });
    const [recent] = await db.query(
      "SELECT created_at FROM email_otps WHERE user_id = ? AND purpose = 'change_email' ORDER BY id DESC LIMIT 1",
      [user.id]
    );
    if (recent[0] && Date.now() - new Date(recent[0].created_at).getTime() < 60000) {
      return res.status(429).json({ message: 'انتظر 60 ثانية قبل إعادة الإرسال' });
    }
    await issueOtp(user, 'change_email', newEmail);
    return res.json({ message: 'أرسلنا كودًا إلى بريدك الجديد. أدخله لتأكيد التغيير' });
  } catch (error) {
    console.error('Email change request failed:', error instanceof Error ? error.message : error);
    return res.status(503).json({ message: 'تعذر إرسال الكود، حاول لاحقًا' });
  }
};

export const confirmEmailChange = async (req, res) => {
  try {
    const otp = await consumeOtp(req.user.id, 'change_email', req.body.code);
    if (!otp || !otp.payload) return res.status(400).json({ message: 'الكود غير صالح أو منتهي الصلاحية' });
    const [existing] = await db.query('SELECT id FROM users WHERE email = ? AND id <> ? LIMIT 1', [otp.payload, req.user.id]);
    if (existing.length) return res.status(409).json({ message: 'هذا البريد أصبح مستخدمًا' });
    await db.query('UPDATE users SET email = ?, email_verified = 1, token_version = token_version + 1 WHERE id = ?', [otp.payload, req.user.id]);
    const [[user]] = await db.query('SELECT * FROM users WHERE id = ?', [req.user.id]);
    return res.json({ message: 'تم تغيير البريد الإلكتروني', token: generateToken(user.id, user.email, user.role, user.token_version), user: publicUser(user) });
  } catch (error) {
    console.error('Email change confirm failed:', error);
    return res.status(500).json({ message: 'تعذر تغيير البريد' });
  }
};

export const deleteAccount = async (req, res) => {
  try {
    const [[user]] = await db.query('SELECT id, role, password FROM users WHERE id = ? AND deleted_at IS NULL', [req.user.id]);
    if (!user) return res.status(404).json({ message: 'الحساب غير موجود' });
    if (user.role === 'admin') return res.status(403).json({ message: 'لا يمكن حذف حساب الأدمن من هنا' });
    if (user.password && !(req.body.password && await bcrypt.compare(req.body.password, user.password))) {
      return res.status(400).json({ message: 'كلمة المرور غير صحيحة', field: 'password' });
    }
    const result = await anonymizeUser(user.id);
    if (result.status === 'blocked') {
      return res.status(409).json({ message: 'لا يمكن حذف حسابك وعليه إيجارات سارية أو معلقة. أنهِها أو ألغِها أولًا' });
    }
    return res.json({ message: 'تم حذف حسابك وإخفاء بياناتك الشخصية' });
  } catch (error) {
    console.error('Delete account error:', error);
    return res.status(500).json({ message: 'تعذر حذف الحساب' });
  }
};

export const requestVerification = async (req, res) => {
  try {
    const [[user]] = await db.query('SELECT role, verification_status, verification_requested_at, phone FROM users WHERE id = ?', [req.user.id]);
    if (user.role !== 'owner') return res.status(403).json({ message: 'التوثيق متاح للملاك فقط' });
    if (user.verification_status === 'verified') return res.status(400).json({ message: 'حسابك موثق بالفعل' });
    if (!user.phone) return res.status(400).json({ message: 'أضف رقم هاتفك أولًا حتى نتمكن من التواصل معك' });
    if (user.verification_requested_at) return res.status(409).json({ message: 'طلب التوثيق قيد المراجعة بالفعل' });
    await db.query(
      "UPDATE users SET verification_note = ?, verification_requested_at = NOW(), verification_status = 'pending' WHERE id = ?",
      [req.body.note, req.user.id]
    );
    const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin' AND is_suspended = 0");
    const { notify } = await import('../services/notifyService.js');
    await Promise.all(admins.map((admin) => notify(admin.id, {
      type: 'verification_requested', title: 'طلب توثيق جديد', body: 'أرسل مالك طلب توثيق حسابه.', channels: ['in_app'], link: '/admin/verification',
    })));
    return res.json({ message: 'تم إرسال طلب التوثيق. ستتواصل معك الإدارة قريبًا' });
  } catch (error) {
    console.error('Verification request error:', error);
    return res.status(500).json({ message: 'تعذر إرسال طلب التوثيق' });
  }
};
