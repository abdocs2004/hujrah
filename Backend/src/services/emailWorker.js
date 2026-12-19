import db from '../config/db.js';
import { sendMail } from './mailService.js';
import { renderEmailTemplate } from './emailTemplates.js';

let workerRunning = false;
let intervalHandle;

const retryDelayMinutes = (attempt) => (attempt === 1 ? 1 : 5);

export const runEmailWorker = async ({ send = sendMail } = {}) => {
  if (workerRunning) return { skipped: true };
  workerRunning = true;
  let processed = 0;
  try {
    const [rows] = await db.query(
      `SELECT id, to_email, template, payload, attempts
       FROM email_queue
       WHERE status = 'pending' AND send_after <= NOW()
       ORDER BY id ASC LIMIT 20`
    );
    for (const row of rows) {
      const attempt = Number(row.attempts) + 1;
      await db.query('UPDATE email_queue SET attempts = ? WHERE id = ? AND status = \'pending\'', [attempt, row.id]);
      try {
        const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
        const rendered = renderEmailTemplate(row.template, payload);
        await send({ to: row.to_email, ...rendered });
        await db.query(
          "UPDATE email_queue SET status = 'sent', sent_at = NOW(), last_error = NULL WHERE id = ?",
          [row.id]
        );
      } catch (error) {
        const safeError = error instanceof Error ? error.message.slice(0, 255) : 'EMAIL_SEND_FAILED';
        if (attempt >= 3) {
          await db.query(
            "UPDATE email_queue SET status = 'failed', last_error = ? WHERE id = ?",
            [safeError, row.id]
          );
        } else {
          const delay = retryDelayMinutes(attempt);
          await db.query(
            "UPDATE email_queue SET send_after = DATE_ADD(NOW(), INTERVAL ? MINUTE), last_error = ? WHERE id = ?",
            [delay, safeError, row.id]
          );
        }
      }
      processed += 1;
    }
  } finally {
    workerRunning = false;
  }
  return { processed };
};

export const startEmailWorker = ({ intervalMs = 30000, send } = {}) => {
  if (process.env.NODE_ENV === 'test') return () => {};
  runEmailWorker({ send }).catch((error) => {
    console.error('Email worker error:', error instanceof Error ? error.message : 'Unknown error');
  });
  intervalHandle = setInterval(() => {
    runEmailWorker({ send }).catch((error) => {
      console.error('Email worker error:', error instanceof Error ? error.message : 'Unknown error');
    });
  }, intervalMs);
  return () => {
    if (intervalHandle) clearInterval(intervalHandle);
    intervalHandle = undefined;
  };
};
