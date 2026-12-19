import jwt from 'jsonwebtoken';
import db from '../config/db.js';

export const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
    if (!process.env.JWT_SECRET) {
      console.error('FATAL: JWT_SECRET environment variable is missing.');
      return res.status(500).json({ message: 'خطأ في إعدادات الخادم الأمنية' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
      if (error?.name === 'TokenExpiredError') {
        return res.status(401).json({
          code: 'SESSION_EXPIRED',
          message: 'انتهت الجلسة، سجّل الدخول من جديد',
        });
      }
      if (error instanceof jwt.JsonWebTokenError) {
        return res.status(401).json({ code: 'UNAUTHORIZED', message: 'رمز الدخول غير صالح، سجّل الدخول من جديد' });
      }
      return next(error);
    }

    try {
      // Verify that user exists in database and is not suspended
      const [rows] = await db.query(
        'SELECT id, email, role, is_suspended, email_verified, token_version FROM users WHERE id = ? LIMIT 1',
        [decoded.id]
      );

      if (rows.length === 0) {
        return res.status(401).json({ code: 'UNAUTHORIZED', message: 'المستخدم غير موجود، سجّل الدخول من جديد' });
      }

      const user = rows[0];
      if (Number(decoded.token_version || 0) !== Number(user.token_version || 0)) {
        return res.status(401).json({
          code: 'SESSION_EXPIRED',
          message: 'انتهت الجلسة، سجّل الدخول من جديد',
        });
      }
      if (user.is_suspended) {
        return res.status(403).json({ message: 'تم تعليق هذا الحساب. الرجاء التواصل مع إدارة المنصة.' });
      }

      req.user = {
        id: user.id,
        email: user.email,
        role: user.role,
        email_verified: Boolean(user.email_verified),
      };

      return next();
    } catch (error) {
      return next(error);
    }
  }

  if (!token) {
    return res.status(401).json({ code: 'UNAUTHORIZED', message: 'غير مصرح، الرجاء تسجيل الدخول أولاً' });
  }
};

/**
 * Optional authentication:
 * Attaches req.user if a valid token is provided and user is not suspended.
 * Leaves req.user undefined if no token or invalid token, without rejecting the request.
 */
export const optionalAuth = async (req, res, next) => {
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      const token = req.headers.authorization.split(' ')[1];
      if (process.env.JWT_SECRET) {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const [rows] = await db.query(
          'SELECT id, email, role, is_suspended, email_verified, token_version FROM users WHERE id = ? LIMIT 1',
          [decoded.id]
        );

        if (rows.length > 0 && !rows[0].is_suspended) {
          req.user = {
            id: rows[0].id,
            email: rows[0].email,
            role: rows[0].role,
            email_verified: Boolean(rows[0].email_verified),
          };
        } else {
          req.user = undefined;
        }
      }
    } catch (error) {
      req.user = undefined;
    }
  }
  return next();
};
