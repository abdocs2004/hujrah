import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

/**
 * General API Limiter:
 * Allows 300 requests per 15 minutes per IP.
 */
export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 10000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'تم تجاوز الحد المسموح به من الطلبات، الرجاء المحاولة بعد 15 دقيقة.',
  },
});

/**
 * Strict Auth Limiter:
 * Protects Google authentication against repeated token verification attempts.
 * Max 30 attempts per 15 minutes per IP, allowing normal multi-tab/local
 * development use while still limiting token verification abuse.
 */
export const googleAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'محاولات تسجيل دخول كثيرة جداً، الرجاء الانتظار 15 دقيقة قبل المحاولة مجدداً.',
  },
});

export const passwordAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'محاولات تسجيل دخول أو تسجيل كثيرة جداً، الرجاء الانتظار 15 دقيقة.',
  },
});

/**
 * Chat Message Limiter:
 * Prevents message flooding/spamming in chat.
 * Max 30 messages per 1 minute per IP.
 */
export const chatMessageLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'أنت ترسل رسائل بسرعة كبيرة، الرجاء التمهل قليلاً.',
  },
});

/**
 * Limits conversation creation to prevent conversation spam.
 */
export const chatConversationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'تم تجاوز الحد المسموح به لإنشاء المحادثات، الرجاء المحاولة لاحقاً.',
  },
});

/**
 * Post Creation Limiter:
 * Prevents spamming student requests/community posts.
 * Max 5 posts per 15 minutes per IP.
 */
export const postCreationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : ipKeyGenerator(req.ip)),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'تم تجاوز الحد المسموح به لنشر المنشورات في هذه الفترة، يرجى المحاولة لاحقاً.',
  },
});

/**
 * Upload Limiter:
 * Protects image upload endpoints against storage abuse.
 * Max 20 image upload attempts per 15 minutes per IP.
 */
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: 'تم تجاوز الحد المسموح به لرفع الصور، الرجاء المحاولة بعد 15 دقيقة.',
  },
});
