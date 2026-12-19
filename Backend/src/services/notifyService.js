import db from '../config/db.js';
import { createNotification } from './notificationService.js';
import { emailTemplates } from './emailTemplates.js';

const DAILY_EMAIL_LIMIT = 10;

const insertSkipped = async (userId, email, eventKey, template, payload, reason) => {
  await db.query(
    `INSERT IGNORE INTO email_queue
     (user_id, to_email, event_key, template, payload, status, last_error, send_after)
     VALUES (?, ?, ?, ?, ?, 'skipped', ?, NOW())`,
    [userId, email || '', eventKey, template || '', JSON.stringify(payload || {}), reason]
  );
};

export const notify = async (userId, options) => {
  const {
    type,
    title,
    body,
    link,
    channels = ['in_app'],
    critical = false,
    eventKey,
    data = {},
  } = options;

  if (channels.includes('in_app')) {
    const created = await createNotification(userId, title, body, { type, link: link || data?.link });
    if (!created) return false;
  }
  if (!channels.includes('email')) return true;

  try {
    const [[user]] = await db.query(
      'SELECT email, email_verified, is_suspended, email_notifications FROM users WHERE id = ?',
      [userId]
    );
    const template = emailTemplates[type] ? type : null;
    const key = String(eventKey || `${type}:${userId}:${Date.now()}`).slice(0, 190);
    const payload = { ...data, link };

    if (!template) {
      await insertSkipped(userId, user?.email, key, type, payload, 'EMAIL_TEMPLATE_NOT_FOUND');
      return true;
    }
    if (!user?.email) {
      await insertSkipped(userId, '', key, template, payload, 'EMAIL_MISSING');
      return true;
    }
    if (!user.email_verified) {
      await insertSkipped(userId, user.email, key, template, payload, 'EMAIL_NOT_VERIFIED');
      return true;
    }
    if (user.is_suspended) {
      await insertSkipped(userId, user.email, key, template, payload, 'USER_SUSPENDED');
      return true;
    }
    if (!critical && !user.email_notifications) {
      await insertSkipped(userId, user.email, key, template, payload, 'EMAIL_NOTIFICATIONS_DISABLED');
      return true;
    }
    if (!critical) {
      const [[daily]] = await db.query(
        `SELECT COUNT(*) AS count FROM email_queue
         WHERE user_id = ? AND created_at >= CURRENT_DATE()
           AND status IN ('pending', 'sent')`,
        [userId]
      );
      if (Number(daily.count) >= DAILY_EMAIL_LIMIT) {
        await insertSkipped(userId, user.email, key, template, payload, 'DAILY_EMAIL_LIMIT');
        return true;
      }
    }

    await db.query(
      `INSERT IGNORE INTO email_queue
       (user_id, to_email, event_key, template, payload, status, send_after)
       VALUES (?, ?, ?, ?, ?, 'pending', NOW())`,
      [userId, user.email, key, template, JSON.stringify(payload),]
    );
    return true;
  } catch (error) {
    console.error('Email queue error:', error instanceof Error ? error.message : 'Unknown error');
  }
};
