import express from 'express';
import {
  getConversations,
  getConversationById,
  getMessages,
  markMessagesRead,
  sendMessage,
  getOrCreateConversation,
  blockUser,
  unblockUser,
  getBlockedUsers,
} from '../controllers/chatController.js';
import { protect } from '../middleware/authMiddleware.js';
import { chatConversationLimiter, chatMessageLimiter } from '../middleware/rateLimitMiddleware.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { sendMessageSchema, createConversationSchema, blockUserSchema } from '../validators/schemas.js';
import { requireVerified } from '../middleware/requireVerified.js';

const router = express.Router();

router.get('/', protect, getConversations);
router.get('/blocks/list', protect, getBlockedUsers);
router.post('/block/:userId', protect, validateRequest(blockUserSchema), blockUser);
router.delete('/block/:userId', protect, validateRequest(blockUserSchema), unblockUser);
router.get('/:id', protect, getConversationById);
router.post('/conversations', protect, requireVerified, chatConversationLimiter, validateRequest(createConversationSchema), getOrCreateConversation);
router.get('/messages/:conversationId', protect, getMessages);
router.post('/messages/read/:conversationId', protect, markMessagesRead);
router.post('/', protect, requireVerified, chatMessageLimiter, validateRequest(sendMessageSchema), sendMessage);

export default router;
