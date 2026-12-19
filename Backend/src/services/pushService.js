import db from '../config/db.js';

// إشعارات الدفع عبر Firebase Cloud Messaging. تعمل فقط عند ضبط FIREBASE_SERVICE_ACCOUNT
// (محتوى JSON كامل أو مسار الملف). بدونها تُتجاهل بصمت ولا تؤثر على بقية النظام.
let messagingPromise;

const loadMessaging = async () => {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return null;
  try {
    const admin = (await import('firebase-admin')).default;
    if (!admin.apps.length) {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
      let credentials;
      if (raw.startsWith('{')) credentials = JSON.parse(raw);
      else credentials = JSON.parse((await import('node:fs')).readFileSync(raw, 'utf8'));
      admin.initializeApp({ credential: admin.credential.cert(credentials) });
    }
    return admin.messaging();
  } catch (error) {
    console.error('Push disabled:', error instanceof Error ? error.message : 'Unknown error');
    return null;
  }
};

export const pushConfigured = () => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

export const sendPush = async (userId, { title, body, link }) => {
  if (!pushConfigured()) return false;
  try {
    messagingPromise ||= loadMessaging();
    const messaging = await messagingPromise;
    if (!messaging) return false;
    const [tokens] = await db.query('SELECT fcm_token FROM device_tokens WHERE user_id = ?', [userId]);
    if (!tokens.length) return false;
    const response = await messaging.sendEachForMulticast({
      tokens: tokens.map((row) => row.fcm_token),
      notification: { title, body },
      data: link ? { link: String(link) } : {},
    });
    const dead = [];
    response.responses.forEach((result, index) => {
      const code = result.error?.code || '';
      if (!result.success && (code.includes('registration-token-not-registered') || code.includes('invalid-argument'))) {
        dead.push(tokens[index].fcm_token);
      }
    });
    if (dead.length) await db.query('DELETE FROM device_tokens WHERE fcm_token IN (?)', [dead]);
    return response.successCount > 0;
  } catch (error) {
    console.error('Push send failed:', error instanceof Error ? error.message : 'Unknown error');
    return false;
  }
};
