import dotenv from 'dotenv';
import { sendMail } from '../src/services/mailService.js';

dotenv.config();
const recipient = process.argv[2];
if (!recipient) throw new Error('Usage: node scripts/test-mail.js recipient@example.com');
try {
  await sendMail({
    to: recipient,
    subject: 'اختبار البريد - حُجرة',
    html: '<div dir="rtl" lang="ar"><h2>حُجرة</h2><p>هذه رسالة اختبار لإعدادات البريد.</p></div>',
  });
  console.log('TEST_MAIL_SENT');
} catch (error) {
  console.error(`TEST_MAIL_FAILED: ${error.message}`);
  process.exitCode = 1;
}
