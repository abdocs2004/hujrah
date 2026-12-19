import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import db from '../config/db.js';
import { z } from 'zod';
import { sendChatMessage } from '../services/messageService.js';

let io;
const userSockets = new Map();
const userMessageWindows = new Map();
const userTypingAt = new Map();
const typingTimers = new Map();
const messageSchema = z.object({
  conversation_id: z.coerce.number().int().positive(),
  message: z.string().trim().min(1, 'الرسالة لا يمكن أن تكون فارغة').max(2000, 'الرسالة لا يمكن أن تتجاوز 2000 حرف'),
  client_id: z.string().trim().min(1).max(100).optional(),
});

const socketError = (code, message) => ({ success: false, error: { code, message } });
const noop = () => {};
const socketHandler = (handler, expectsAck = false) => async (...args) => {
  const reply = typeof args[args.length - 1] === 'function' ? args.pop() : noop;

  try {
    const result = await handler(...args);
    if (expectsAck && result !== undefined) reply(result);
  } catch (error) {
    console.error('Socket handler error:', error instanceof Error ? error.message : 'Unknown error');
    if (expectsAck) reply(socketError('SERVER_ERROR', 'حدث خطأ غير متوقع في خدمة الرسائل'));
  }
};
const addSocket = (userId, socketId) => {
  const sockets = userSockets.get(userId) || new Set();
  const wasOffline = sockets.size === 0;
  sockets.add(socketId);
  userSockets.set(userId, sockets);
  return wasOffline;
};
const removeSocket = (userId, socketId) => {
  const sockets = userSockets.get(userId);
  if (!sockets) return false;
  sockets.delete(socketId);
  if (sockets.size === 0) userSockets.delete(userId);
  return sockets.size === 0;
};

const emitToUser = (userId, event, payload) => {
  io?.to(`user:${userId}`).emit(event, payload);
};

const getConversation = async (conversationId, userId) => {
  const [rows] = await db.query(
    'SELECT id, user1_id, user2_id, property_id FROM conversations WHERE id = ? AND (? IN (user1_id, user2_id))',
    [conversationId, userId]
  );
  return rows[0] || null;
};

const broadcastPresence = async (userId, status) => {
  const [rows] = await db.query(
    'SELECT DISTINCT CASE WHEN user1_id = ? THEN user2_id ELSE user1_id END AS other_user_id FROM conversations WHERE user1_id = ? OR user2_id = ?',
    [userId, userId, userId]
  );
  rows.forEach(({ other_user_id: otherUserId }) => emitToUser(otherUserId, 'presence', { user_id: userId, status }));
};

const notifyMessage = (message, receiverId, senderId) => {
  io?.to(`conversation:${message.conversation_id}`).emit('new_message', message);
  const receiverSocketIds = userSockets.get(receiverId);
  if (!io || !receiverSocketIds?.size) return;
  const receiverInConversation = [...receiverSocketIds].some((id) => io.sockets.sockets.get(id)?.rooms.has(`conversation:${message.conversation_id}`));
  if (!receiverInConversation) {
    emitToUser(receiverId, 'new_message_notification', {
      conversation_id: message.conversation_id,
      message_id: message.id,
      sender_id: senderId,
    });
  }
};

export const emitRealtimeMessage = (message, receiverId, senderId) => notifyMessage(message, receiverId, senderId);

export const initializeRealtime = (httpServer, allowedOrigins) => {
  io = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin: (origin, callback) => callback(null, !origin || allowedOrigins.includes(origin)),
      credentials: true,
    },
  });

  // تشغيل أكثر من نسخة من الخادم: اضبط REDIS_URL لمزامنة أحداث Socket.io بين النسخ.
  if (process.env.REDIS_URL) {
    (async () => {
      try {
        const { createClient } = await import('redis');
        const { createAdapter } = await import('@socket.io/redis-adapter');
        const pubClient = createClient({ url: process.env.REDIS_URL });
        const subClient = pubClient.duplicate();
        pubClient.on('error', (error) => console.error('Redis error:', error.message));
        subClient.on('error', (error) => console.error('Redis error:', error.message));
        await Promise.all([pubClient.connect(), subClient.connect()]);
        io.adapter(createAdapter(pubClient, subClient));
        console.log('[Realtime] Redis adapter enabled');
      } catch (error) {
        console.error('Redis adapter disabled:', error instanceof Error ? error.message : error);
      }
    })();
  }

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token || !process.env.JWT_SECRET) return next(new Error('UNAUTHORIZED: يلزم تسجيل الدخول'));
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const [rows] = await db.query(
        'SELECT id, email, role, is_suspended, email_verified, token_version FROM users WHERE id = ? LIMIT 1',
        [decoded.id]
      );
      const user = rows[0];
      if (!user) return next(new Error('UNAUTHORIZED: المستخدم غير موجود'));
      if (Number(decoded.token_version || 0) !== Number(user.token_version || 0)) {
        return next(new Error('SESSION_EXPIRED: جلسة الدخول منتهية'));
      }
      if (user.is_suspended) return next(new Error('ACCOUNT_SUSPENDED: تم تعليق هذا الحساب'));
      socket.user = {
        id: user.id,
        email: user.email,
        role: user.role,
        email_verified: Boolean(user.email_verified),
      };
      if ((userSockets.get(user.id)?.size || 0) >= 5) return next(new Error('CONNECTION_LIMIT: تم تجاوز عدد الاتصالات المسموح'));
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED: الرمز غير صالح أو انتهت صلاحيته'));
    }
  });

  io.on('connection', async (socket) => {
    const userId = socket.user.id;
    socket.join(`user:${userId}`);
    const wasOffline = addSocket(userId, socket.id);
    if (wasOffline) await broadcastPresence(userId, 'online');

    socket.on('join_conversation', socketHandler(async (payload) => {
      const conversationId = Number(payload?.conversation_id);
      const conversation = await getConversation(conversationId, userId);
      if (!conversation) return socketError('FORBIDDEN', 'لا تملك صلاحية دخول هذه المحادثة');
      socket.join(`conversation:${conversationId}`);
      return { success: true, data: { conversation_id: conversationId } };
    }, true));

    socket.on('send_message', socketHandler(async (payload) => {
      const parsed = messageSchema.safeParse(payload);
      if (!parsed.success) return socketError('VALIDATION_ERROR', 'بيانات الرسالة غير صالحة');
      if (!socket.user.email_verified) return socketError('EMAIL_NOT_VERIFIED', 'فعّل بريدك الإلكتروني أولًا');
      const now = Date.now();
      const windowStart = userMessageWindows.get(userId) || now;
      const count = windowStart > now - 1000 ? (userMessageWindows.get(`${userId}:count`) || 0) : 0;
      if (count >= 5) return socketError('RATE_LIMITED', 'عدد الرسائل في الثانية تجاوز الحد المسموح');
      userMessageWindows.set(userId, windowStart > now - 1000 ? windowStart : now);
      userMessageWindows.set(`${userId}:count`, count + 1);
      try {
        const result = await sendChatMessage({
          senderId: userId,
          conversationId: parsed.data.conversation_id,
          message: parsed.data.message,
          clientId: parsed.data.client_id,
          emitMessage: (message, receiverId) => notifyMessage(message, receiverId, userId),
        });
        return { success: true, data: result };
      } catch (error) {
        return socketError(error.status === 404 ? 'NOT_FOUND' : 'SERVER_ERROR', error.status ? error.message : 'تعذر إرسال الرسالة');
      }
    }, true));

    socket.on('typing', socketHandler(async ({ conversation_id: conversationId } = {}) => {
      if (Date.now() - (userTypingAt.get(userId) || 0) < 300) return;
      userTypingAt.set(userId, Date.now());
      const conversation = await getConversation(Number(conversationId), userId);
      if (!conversation) return;
      const otherId = conversation.user1_id === userId ? conversation.user2_id : conversation.user1_id;
      emitToUser(otherId, 'typing', { conversation_id: conversation.id, user_id: userId });
      const timerKey = `${userId}:${conversation.id}`;
      if (typingTimers.has(timerKey)) clearTimeout(typingTimers.get(timerKey));
      typingTimers.set(timerKey, setTimeout(() => {
        emitToUser(otherId, 'stop_typing', { conversation_id: conversation.id, user_id: userId });
        typingTimers.delete(timerKey);
      }, 3000));
    }));
    socket.on('stop_typing', socketHandler(async ({ conversation_id: conversationId } = {}) => {
      const conversation = await getConversation(Number(conversationId), userId);
      if (!conversation) return;
      const otherId = conversation.user1_id === userId ? conversation.user2_id : conversation.user1_id;
      emitToUser(otherId, 'stop_typing', { conversation_id: conversation.id, user_id: userId });
    }));
    socket.on('mark_read', socketHandler(async ({ conversation_id: conversationId } = {}) => {
      const conversation = await getConversation(Number(conversationId), userId);
      if (!conversation) return socketError('FORBIDDEN', 'لا تملك صلاحية هذه المحادثة');
      const [result] = await db.query(
        'UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND receiver_id = ? AND is_read = 0',
        [conversation.id, userId]
      );
      const otherId = conversation.user1_id === userId ? conversation.user2_id : conversation.user1_id;
      emitToUser(otherId, 'message_read', { conversation_id: conversation.id, reader_id: userId, updated: result.affectedRows });
      return { success: true, data: { updated: result.affectedRows } };
    }, true));
    socket.on('disconnect', async () => {
      if (removeSocket(userId, socket.id)) await broadcastPresence(userId, 'offline');
    });
  });

  return io;
};

export const getRealtimeServer = () => io;
export const emitRealtimeNotification = (userId, notification) => emitToUser(userId, 'new_notification', notification);
export const emitRealtimeUnreadCount = (userId, unreadCount) => emitToUser(userId, 'unread_count', { unread_count: unreadCount });
