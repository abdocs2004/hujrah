export const requireVerified = (req, res, next) => {
  if (!req.user?.email_verified) {
    return res.status(403).json({
      code: 'EMAIL_NOT_VERIFIED',
      message: 'فعّل بريدك الإلكتروني أولًا',
    });
  }
  return next();
};
