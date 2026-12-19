import express from 'express';
import { getPublicUserReviews } from '../controllers/reviewController.js';
import { optionalAuth } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { userReviewsSchema } from '../validators/schemas.js';

const router = express.Router();

router.get('/:id/reviews', optionalAuth, validateRequest(userReviewsSchema), getPublicUserReviews);

export default router;
