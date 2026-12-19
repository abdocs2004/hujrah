import express from 'express';
import {
  getStats, getRecentActivity, getUsers, getUserProfile, suspendUser, activateUser, deleteUser,
  getAllProperties, getAdminPropertyDetails, approveProperty, rejectProperty, adminDeleteProperty,
  getAllPosts, adminDeletePost, hidePost, showPost, getAllConversations, getConversationMessages,
  getEmailQueue, getRentals, getAuditLog, decideVerification, getAdminUniversities, updateUniversity,
} from '../controllers/adminController.js';
import { getReports, reviewReport } from '../controllers/reportController.js';
import { getAdminRentalReviews, removeAdminRentalReview } from '../controllers/reviewController.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import {
  adminRentalReviewIdSchema, adminRentalReviewsSchema, adminPropertyIdSchema, rejectPropertySchema,
  reviewReportSchema, adminReasonSchema, adminConversationSchema, adminVerificationDecisionSchema,
  adminUniversitySchema,
} from '../validators/schemas.js';
import { protect } from '../middleware/authMiddleware.js';
import { adminOnly } from '../middleware/adminMiddleware.js';

const router = express.Router();
router.use(protect, adminOnly);

router.get('/stats', getStats);
router.get('/activity', getRecentActivity);
router.get('/email-queue', getEmailQueue);
router.get('/rentals', getRentals);
router.get('/audit-log', getAuditLog);

router.get('/users', getUsers);
router.get('/users/:id', getUserProfile);
router.post('/users/:id/suspend', validateRequest(adminReasonSchema), suspendUser);
router.post('/users/:id/activate', activateUser);
router.post('/users/:id/verification', validateRequest(adminVerificationDecisionSchema), decideVerification);
router.delete('/users/:id', deleteUser);

router.get('/properties', getAllProperties);
router.get('/properties/:id', validateRequest(adminPropertyIdSchema), getAdminPropertyDetails);
router.post('/properties/:id/approve', validateRequest(adminPropertyIdSchema), approveProperty);
router.post('/properties/:id/reject', validateRequest(rejectPropertySchema), rejectProperty);
router.delete('/properties/:id', validateRequest(adminReasonSchema), adminDeleteProperty);

router.get('/posts', getAllPosts);
router.delete('/posts/:id', validateRequest(adminReasonSchema), adminDeletePost);
router.post('/posts/:id/hide', validateRequest(adminReasonSchema), hidePost);
router.post('/posts/:id/show', showPost);
router.get('/reports', getReports);
router.post('/reports/:id/review', validateRequest(reviewReportSchema), reviewReport);
router.get('/reviews', validateRequest(adminRentalReviewsSchema), getAdminRentalReviews);
router.post('/reviews/:id/remove', validateRequest(adminRentalReviewIdSchema), removeAdminRentalReview);

router.get('/conversations', getAllConversations);
router.get('/conversations/:id/messages', validateRequest(adminConversationSchema), getConversationMessages);

router.get('/universities', getAdminUniversities);
router.put('/universities/:id', validateRequest(adminUniversitySchema), updateUniversity);

export default router;
