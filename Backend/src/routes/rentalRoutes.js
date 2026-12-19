import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { requireVerified } from '../middleware/requireVerified.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { paginationMiddleware } from '../middleware/paginationMiddleware.js';
import {
  createRental,
  respondToRental,
  cancelRental,
  getMyRentals,
  getRentalById,
  endExternalRental,
  getPendingRentalCount,
} from '../controllers/rentalController.js';
import {
  createRentalRequest, getMyRentalRequests, getIncomingRentalRequests, respondRentalRequest,
  cancelRentalRequest, endRentalEarly, proposeExtension, respondExtension,
} from '../controllers/rentalExtrasController.js';
import { getRentalReviewsStatus, submitRentalReview } from '../controllers/reviewController.js';
import {
  createRentalRequestSchema, respondRentalRequestSchema, endRentalEarlySchema, proposeExtensionSchema, respondExtensionSchema,
  createRentalSchema, rentalResponseSchema, rentalIdSchema, rentalReviewSchema, rentalReviewIdSchema } from '../validators/schemas.js';

const router = express.Router();

router.post('/', protect, requireVerified, validateRequest(createRentalSchema), createRental);
router.post('/requests', protect, requireVerified, validateRequest(createRentalRequestSchema), createRentalRequest);
router.get('/requests/mine', protect, getMyRentalRequests);
router.get('/requests/incoming', protect, getIncomingRentalRequests);
router.post('/requests/:id/respond', protect, requireVerified, validateRequest(respondRentalRequestSchema), respondRentalRequest);
router.post('/requests/:id/cancel', protect, validateRequest(rentalIdSchema), cancelRentalRequest);
router.post('/extensions/:id/respond', protect, requireVerified, validateRequest(respondExtensionSchema), respondExtension);
router.get('/mine', protect, paginationMiddleware, getMyRentals);
router.get('/pending-count', protect, getPendingRentalCount);
router.get('/:id/reviews-status', protect, validateRequest(rentalReviewIdSchema), getRentalReviewsStatus);
router.post('/:id/reviews', protect, requireVerified, validateRequest(rentalReviewSchema), submitRentalReview);
router.get('/:id', protect, validateRequest(rentalIdSchema), getRentalById);
router.post('/:id/respond', protect, requireVerified, validateRequest(rentalResponseSchema), respondToRental);
router.post('/:id/end-early', protect, requireVerified, validateRequest(endRentalEarlySchema), endRentalEarly);
router.post('/:id/extensions', protect, requireVerified, validateRequest(proposeExtensionSchema), proposeExtension);
router.post('/:id/cancel', protect, validateRequest(rentalIdSchema), cancelRental);
router.post('/:id/end-external', protect, validateRequest(rentalIdSchema), endExternalRental);

export default router;
