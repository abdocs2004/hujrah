import express from 'express';
import {
  getProperties,
  getPropertyById,
  createPropertyWithImages,
  republishProperty,
  updateProperty,
  deleteProperty,
  getOwnerProperties,
  getOwnerStats,
  uploadPropertyImages,
  deletePropertyImage,
  pauseProperty,
  resumeProperty,
} from '../controllers/propertyController.js';
import { getPublicPropertyReviews } from '../controllers/reviewController.js';
import { protect, optionalAuth } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import {
  createPropertySchema,
  propertyReviewsSchema,
  republishPropertySchema,
  updatePropertySchema,
} from '../validators/schemas.js';
import { uploadLimiter } from '../middleware/rateLimitMiddleware.js';
import { uploadImages } from '../middleware/uploadMiddleware.js';
import { requireVerified } from '../middleware/requireVerified.js';
import { createExternalRental, endExternalRental, getRentalCandidates } from '../controllers/rentalController.js';
import { externalRentalSchema, rentalIdSchema } from '../validators/schemas.js';

const router = express.Router();

router.get('/', optionalAuth, getProperties);
router.get('/owner/me', protect, getOwnerProperties);
router.get('/owner/stats', protect, getOwnerStats);
router.get('/:id/rental-candidates', protect, validateRequest(rentalIdSchema), getRentalCandidates);
router.get('/:id/reviews', optionalAuth, validateRequest(propertyReviewsSchema), getPublicPropertyReviews);
router.get('/:id', optionalAuth, getPropertyById);
router.post('/with-images', protect, requireVerified, uploadLimiter, uploadImages('images', 8), validateRequest(createPropertySchema), createPropertyWithImages);
router.post(
  '/:id/republish',
  protect,
  requireVerified,
  uploadLimiter,
  uploadImages('images', 8),
  validateRequest(republishPropertySchema),
  republishProperty
);
router.put('/:id', protect, validateRequest(updatePropertySchema), updateProperty);
router.delete('/:id', protect, deleteProperty);
router.post('/:id/images', protect, uploadLimiter, uploadPropertyImages);
router.delete('/:id/images/:imageId', protect, deletePropertyImage);
router.post('/:id/pause', protect, validateRequest(rentalIdSchema), pauseProperty);
router.post('/:id/resume', protect, validateRequest(rentalIdSchema), resumeProperty);
router.post('/:id/rent-external', protect, requireVerified, validateRequest(externalRentalSchema), createExternalRental);
router.post('/:id/end-external', protect, validateRequest(rentalIdSchema), endExternalRental);

export default router;
