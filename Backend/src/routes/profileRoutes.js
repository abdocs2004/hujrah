import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import {
  getProfile,
  updateProfile,
  uploadProfileImage,
} from '../controllers/profileController.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { updateProfileSchema } from '../validators/schemas.js';
import { uploadLimiter } from '../middleware/rateLimitMiddleware.js';

const router = express.Router();

router.get('/', protect, getProfile);
router.put('/', protect, validateRequest(updateProfileSchema), updateProfile);
router.post('/image', protect, uploadLimiter, uploadProfileImage);

export default router;
