import express from 'express';
import { googleLogin, registerUser, loginUser, verifyEmail, resendVerification, forgotPassword, resetPassword, getMe, getUserById, changePassword, logoutAllDevices, requestEmailChange, confirmEmailChange, deleteAccount, requestVerification } from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import { googleAuthLimiter, passwordAuthLimiter } from '../middleware/rateLimitMiddleware.js';
import { requireVerified } from '../middleware/requireVerified.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { registerSchema, loginSchema, verifyEmailSchema, forgotPasswordSchema, resetPasswordSchema, changePasswordSchema, changeEmailRequestSchema, changeEmailConfirmSchema, deleteAccountSchema, verificationRequestSchema } from '../validators/schemas.js';

const router = express.Router();

router.post('/google', googleAuthLimiter, googleLogin);
router.post('/register', passwordAuthLimiter, validateRequest(registerSchema), registerUser);
router.post('/login', passwordAuthLimiter, validateRequest(loginSchema), loginUser);
router.post('/verify-email', passwordAuthLimiter, protect, validateRequest(verifyEmailSchema), verifyEmail);
router.post('/resend-verification', passwordAuthLimiter, protect, resendVerification);
router.post('/forgot-password', passwordAuthLimiter, validateRequest(forgotPasswordSchema), forgotPassword);
router.post('/reset-password', passwordAuthLimiter, validateRequest(resetPasswordSchema), resetPassword);
router.post('/change-password', passwordAuthLimiter, protect, validateRequest(changePasswordSchema), changePassword);
router.post('/logout-all', protect, logoutAllDevices);
router.post('/change-email/request', passwordAuthLimiter, protect, validateRequest(changeEmailRequestSchema), requestEmailChange);
router.post('/change-email/confirm', passwordAuthLimiter, protect, validateRequest(changeEmailConfirmSchema), confirmEmailChange);
router.post('/delete-account', passwordAuthLimiter, protect, validateRequest(deleteAccountSchema), deleteAccount);
router.post('/request-verification', protect, requireVerified, validateRequest(verificationRequestSchema), requestVerification);
router.get('/me', protect, getMe);
router.get('/user/:id', protect, getUserById);

export default router;
