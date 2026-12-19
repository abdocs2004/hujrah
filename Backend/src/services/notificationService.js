import db from '../config/db.js';
import { emitRealtimeNotification, emitRealtimeUnreadCount } from '../realtime/realtimeServer.js';
import { sendPush } from './pushService.js';

export const createNotification = async (userId, title, body, { type = null, link = null } = {}) => {
  try {
    const [result] = await db.query(
      'INSERT INTO notifications (user_id, title, body, type, link) VALUES (?, ?, ?, ?, ?)',
      [userId, title, body, type, typeof link === 'string' && link.startsWith('/') ? link.slice(0, 255) : null]
    );
    const [rows] = await db.query('SELECT * FROM notifications WHERE id = ?', [result.insertId]);
    const [[count]] = await db.query(
      'SELECT COUNT(*) AS unread_count FROM notifications WHERE user_id = ? AND is_read = 0',
      [userId]
    );
    emitRealtimeNotification(userId, rows[0]);
    emitRealtimeUnreadCount(userId, count.unread_count);
    sendPush(userId, { title, body, link }).catch(() => {});
    return true;
  } catch (error) {
    console.error('Error creating notification:', error instanceof Error ? error.message : 'Unknown error');
    return false;
  }
};
