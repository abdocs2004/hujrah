import db from '../config/db.js';
import { createNotification } from '../controllers/notificationController.js';
import { emitRealtimeMessage } from '../realtime/realtimeServer.js';
import { getBlockState } from './conversationService.js';

const recentClientMessages = new Map();

export const sendChatMessage = async ({ senderId, conversationId, receiverId: fallbackReceiverId, message, clientId, emitMessage }) => {
  const dedupeKey = clientId ? `${senderId}:${clientId}` : null;
  if (dedupeKey && recentClientMessages.has(dedupeKey)) return recentClientMessages.get(dedupeKey);

  let receiverId = fallbackReceiverId || null;
  let actualConversationId = conversationId || null;
  if (actualConversationId) {
    const [rows] = await db.query(
      'SELECT id, user1_id, user2_id, property_id FROM conversations WHERE id = ? AND (? IN (user1_id, user2_id))',
      [actualConversationId, senderId]
    );
    if (!rows[0]) {
      const error = new Error('المحادثة غير موجودة أو غير مصرح لك بالوصول إليها');
      error.status = 404;
      throw error;
    }
    receiverId = rows[0].user1_id === senderId ? rows[0].user2_id : rows[0].user1_id;
  } else {
    if (!receiverId || Number(receiverId) === senderId) {
      const error = new Error('الرجاء تحديد معرّف المحادثة أو مستقبل صالح');
      error.status = 400;
      throw error;
    }
    const error = new Error('ابدأ المحادثة من صفحة عقار أو منشور أولًا');
    error.status = 400;
    throw error;
  }

  const [[receiver]] = await db.query('SELECT is_suspended, deleted_at FROM users WHERE id = ?', [receiverId]);
  if (!receiver || receiver.deleted_at || receiver.is_suspended) {
    const error = new Error('هذا المستخدم غير متاح للمراسلة حاليًا');
    error.status = 403;
    throw error;
  }
  const blocks = await getBlockState(senderId, receiverId);
  if (blocks.blockedByMe || blocks.blockedMe) {
    const error = new Error(blocks.blockedByMe ? 'أنت حاظر هذا المستخدم' : 'لا يمكنك مراسلة هذا المستخدم');
    error.status = 403;
    throw error;
  }

  const [result] = await db.query(
    'INSERT INTO messages (sender_id, receiver_id, conversation_id, message) VALUES (?, ?, ?, ?)',
    [senderId, receiverId, actualConversationId, message.trim()]
  );
  const [rows] = await db.query('SELECT * FROM messages WHERE id = ?', [result.insertId]);
  const messageRow = rows[0];
  const [senderRows] = await db.query('SELECT name FROM users WHERE id = ?', [senderId]);
  // إشعار واحد غير مقروء لكل محادثة بدل إشعار لكل رسالة
  const link = `/messages/${actualConversationId}`;
  const [[existingNotice]] = await db.query(
    "SELECT id FROM notifications WHERE user_id = ? AND type = 'message' AND link = ? AND is_read = 0 LIMIT 1",
    [receiverId, link]
  );
  if (!existingNotice) {
    await createNotification(receiverId, 'رسالة جديدة', `${senderRows[0]?.name || 'مستخدم'} أرسل لك رسالة جديدة`, { type: 'message', link });
  }
  (emitMessage || emitRealtimeMessage)(messageRow, receiverId, senderId);
  if (dedupeKey) {
    recentClientMessages.set(dedupeKey, messageRow);
    setTimeout(() => recentClientMessages.delete(dedupeKey), 10 * 60 * 1000);
  }
  return messageRow;
};
