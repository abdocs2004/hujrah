import db from '../config/db.js';
import { createNotification } from './notificationController.js';
import { sendChatMessage } from '../services/messageService.js';
import { getBlockState, getOrCreateConversation as getOrCreateConversationRecord } from '../services/conversationService.js';

const getConversationById = async (req, res) => {
  const { id: conversationId } = req.params;
  const { id: userId } = req.user;

  try {
    const [rows] = await db.query(
      `SELECT c.*, 
              u1.name AS user1_name,
              u1.role AS user1_role,
              u2.name AS user2_name,
              u2.role AS user2_role,
              p.title AS property_title,
              p.city AS property_city
       FROM conversations c
       JOIN users u1 ON u1.id = c.user1_id
       JOIN users u2 ON u2.id = c.user2_id
       LEFT JOIN properties p ON p.id = c.property_id
       WHERE c.id = ? AND (? IN (c.user1_id, c.user2_id))`
      , [conversationId, userId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'المحادثة غير موجودة أو لا تملك صلاحية الوصول إليها' });
    }

    const conversation = rows[0];
    const otherId = Number(conversation.user1_id) === Number(userId) ? conversation.user2_id : conversation.user1_id;
    const [[other]] = await db.query(
      "SELECT id, name, role, profile_image, (verification_status = 'verified') AS verified, deleted_at FROM users WHERE id = ?",
      [otherId]
    );
    const blocks = await getBlockState(userId, otherId);
    return res.json({
      ...conversation,
      other_user: other ? { ...other, verified: Boolean(other.verified), deleted: Boolean(other.deleted_at) } : null,
      blocked_by_me: blocks.blockedByMe,
      blocked_me: blocks.blockedMe,
    });
  } catch (error) {
    console.error('Error fetching conversation:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب بيانات المحادثة' });
  }
};

const getConversations = async (req, res) => {
  const { id: userId } = req.user;

  try {
    const [rows] = await db.query(
      `SELECT c.id,
              c.user1_id,
              c.user2_id,
              c.property_id,
             c.post_id,
              CASE WHEN c.user1_id = ? THEN u2.id ELSE u1.id END AS other_user_id,
              CASE WHEN c.user1_id = ? THEN u2.name ELSE u1.name END AS other_user_name,
              CASE WHEN c.user1_id = ? THEN u2.role ELSE u1.role END AS other_user_role,
              CASE WHEN c.user1_id = ? THEN u2.profile_image ELSE u1.profile_image END AS other_user_image,
              p.title AS property_title,
              p.city AS property_city,
              m.last_message,
              m.last_message_time,
              IFNULL(unread.unread_count, 0) AS unread_count
       FROM conversations c
       JOIN users u1 ON u1.id = c.user1_id
       JOIN users u2 ON u2.id = c.user2_id
       LEFT JOIN properties p ON p.id = c.property_id
       LEFT JOIN (
         SELECT m1.conversation_id,
                m1.message AS last_message,
                m1.created_at AS last_message_time
         FROM messages m1
         JOIN (
           SELECT conversation_id, MAX(id) AS max_id
           FROM messages
           GROUP BY conversation_id
         ) lm ON lm.conversation_id = m1.conversation_id AND lm.max_id = m1.id
       ) m ON m.conversation_id = c.id
       LEFT JOIN (
         SELECT conversation_id, COUNT(*) AS unread_count
         FROM messages
         WHERE receiver_id = ? AND is_read = 0
         GROUP BY conversation_id
       ) unread ON unread.conversation_id = c.id
       WHERE c.user1_id = ? OR c.user2_id = ?
       ORDER BY m.last_message_time DESC, c.created_at DESC`
      , [userId, userId, userId, userId, userId, userId, userId]
    );

    const [[totalRow]] = await db.query(
      'SELECT COUNT(*) AS total FROM conversations WHERE user1_id = ? OR user2_id = ?',
      [userId, userId]
    );
    const { page, limit } = req.pagination;
    const start = (page - 1) * limit;
    const pagedRows = rows.slice(start, start + limit);
    return res.json(Object.assign(pagedRows, {
      paginationMeta: {
        page,
        limit,
        total: Number(totalRow.total),
        totalPages: Math.ceil(Number(totalRow.total) / limit),
      },
    }));
  } catch (error) {
    console.error('Error fetching conversations:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب قائمة المحادثات' });
  }
};

const getMessages = async (req, res) => {
  const { id: userId } = req.user;
  const { conversationId } = req.params;

  try {
    const [conversationRows] = await db.query(
      'SELECT * FROM conversations WHERE id = ? AND (? IN (user1_id, user2_id))',
      [conversationId, userId]
    );

    if (conversationRows.length === 0) {
      return res.status(404).json({ message: 'المحادثة غير موجودة أو غير مصرح لك بالوصول إليها' });
    }

    const limit = Math.min(Number(req.query.limit) || 20, 50);
    const beforeId = req.query.before_id ? Number(req.query.before_id) : null;
    const params = [conversationId];
    let query = 'SELECT * FROM messages WHERE conversation_id = ?';
    if (beforeId) {
      query += ' AND id < ?';
      params.push(beforeId);
    }
    query += ' ORDER BY id DESC LIMIT ?';
    params.push(limit);
    const [messages] = await db.query(query, params);
    const orderedMessages = messages.reverse();
    return res.json({
      messages: orderedMessages,
      next_before_id: messages.length === limit ? messages[messages.length - 1].id : null,
    });
  } catch (error) {
    console.error('Error fetching messages:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء جلب الرسائل' });
  }
};

const markMessagesRead = async (req, res) => {
  const { id: userId } = req.user;
  const { conversationId } = req.params;

  try {
    const [conversationRows] = await db.query(
      'SELECT * FROM conversations WHERE id = ? AND (? IN (user1_id, user2_id))',
      [conversationId, userId]
    );

    if (conversationRows.length === 0) {
      return res.status(404).json({ message: 'المحادثة غير موجودة أو غير مصرح لك بالوصول إليها' });
    }

    const [result] = await db.query(
      'UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND receiver_id = ? AND is_read = 0',
      [conversationId, userId]
    );

    return res.json({ updated: result.affectedRows });
  } catch (error) {
    console.error('Error updating read status:', error);
    return res.status(500).json({ message: 'حدث خطأ أثناء تحديث حالة القراءة' });
  }
};

const sendMessage = async (req, res) => {
  const { id: senderId } = req.user;
  const { conversation_id: conversationId, message, receiver_id: fallbackReceiverId, client_id: clientId } = req.body;

  if (!message || message.trim() === '') {
    return res.status(400).json({ message: 'الرجاء كتابة نص الرسالة' });
  }

  try {
    const result = await sendChatMessage({
      senderId,
      conversationId,
      receiverId: fallbackReceiverId,
      message,
      clientId,
    });
    return res.status(201).json(result);
  } catch (error) {
    if (!error.status) console.error('Error sending message:', error);
    return res.status(error.status || 500).json({ message: error.status ? error.message : 'حدث خطأ أثناء إرسال الرسالة' });
  }
};

const getOrCreateConversation = async (req, res) => {
  const { id: currentUserId } = req.user;
  const { user1_id, user2_id, property_id, post_id } = req.body;

  if (!user1_id || !user2_id || user1_id === user2_id) {
    return res.status(400).json({ message: 'الرجاء تحديد طرفين مختلفين للمحادثة' });
  }

  if (currentUserId !== user1_id && currentUserId !== user2_id) {
    return res.status(403).json({ message: 'غير مسموح بإنشاء محادثة بين طرفين آخرين' });
  }

  try {
    const { conversation, created } = await getOrCreateConversationRecord({
      user1Id: user1_id,
      user2Id: user2_id,
      propertyId: property_id,
      postId: post_id,
      actorId: currentUserId,
    });
    return res.status(created ? 201 : 200).json(conversation);
  } catch (error) {
    if (!error.status) console.error('Error creating conversation:', error);
    return res.status(error.status || 500).json({
      message: error.status ? error.message : 'حدث خطأ أثناء إنشاء المحادثة',
    });
  }
};

const blockUser = async (req, res) => {
  const targetId = Number(req.params.userId);
  if (targetId === req.user.id) return res.status(400).json({ message: 'لا يمكنك حظر نفسك' });
  try {
    const [[target]] = await db.query('SELECT id, role FROM users WHERE id = ? AND deleted_at IS NULL', [targetId]);
    if (!target || target.role === 'admin') return res.status(404).json({ message: 'المستخدم غير موجود' });
    await db.query('INSERT IGNORE INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?)', [req.user.id, targetId]);
    return res.status(201).json({ message: 'تم حظر المستخدم. لن يتمكن من مراسلتك' });
  } catch (error) {
    console.error('Error blocking user:', error);
    return res.status(500).json({ message: 'تعذر حظر المستخدم' });
  }
};

const unblockUser = async (req, res) => {
  try {
    await db.query('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?', [req.user.id, Number(req.params.userId)]);
    return res.json({ message: 'تم إلغاء الحظر' });
  } catch (error) {
    console.error('Error unblocking user:', error);
    return res.status(500).json({ message: 'تعذر إلغاء الحظر' });
  }
};

const getBlockedUsers = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT u.id, u.name, b.created_at FROM user_blocks b JOIN users u ON u.id = b.blocked_id
       WHERE b.blocker_id = ? ORDER BY b.created_at DESC`,
      [req.user.id]
    );
    return res.json(rows);
  } catch (error) {
    console.error('Error fetching blocks:', error);
    return res.status(500).json({ message: 'تعذر جلب قائمة المحظورين' });
  }
};

export {
  blockUser,
  unblockUser,
  getBlockedUsers,
  getConversationById,
  getConversations,
  getMessages,
  markMessagesRead,
  sendMessage,
  getOrCreateConversation,
};
