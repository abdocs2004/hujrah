import express from 'express';
import {
  createPost,
  getPosts,
  getStudentPosts,
  getPostById,
  updatePost,
  deletePost,
  closePost,
} from '../controllers/postController.js';
import { protect } from '../middleware/authMiddleware.js';
import { postCreationLimiter } from '../middleware/rateLimitMiddleware.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { createPostSchema, updatePostSchema, postQuerySchema } from '../validators/schemas.js';
import { requireVerified } from '../middleware/requireVerified.js';

const router = express.Router();

router.get('/mine', protect, getStudentPosts);
router.get('/student/me', protect, getStudentPosts);
router.patch('/:id/close', protect, closePost);
router.get('/:id', protect, getPostById);
router.put('/:id', protect, validateRequest(updatePostSchema), updatePost);
router.delete('/:id', protect, deletePost);
router.get('/', protect, validateRequest(postQuerySchema), getPosts);
router.post('/', protect, requireVerified, postCreationLimiter, validateRequest(createPostSchema), createPost);

export default router;
