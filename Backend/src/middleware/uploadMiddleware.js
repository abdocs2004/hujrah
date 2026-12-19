import multer from 'multer';
import path from 'path';
import { isValidImageBuffer } from '../utils/imageValidator.js';

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const ALLOWED_MIMETYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return cb(new Error('امتداد الملف غير مدعوم. الصيغ المسموحة هي: JPG, JPEG, PNG, WEBP فقط.'));
    }

    if (!ALLOWED_MIMETYPES.has(file.mimetype.toLowerCase())) {
      return cb(new Error('نوع الملف غير صالح. يُسمح فقط بالصور بصيغة JPG أو PNG أو WEBP.'));
    }

    cb(null, true);
  },
});

export const uploadImages = (field, maxCount) => (req, res, next) => {
  imageUpload.array(field, maxCount)(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        code: 'INVALID_IMAGE_UPLOAD',
        message: error.message || 'ملف الصورة غير صالح',
      });
    }
    return next();
  });
};

/**
 * Validates that the uploaded single or multiple file buffers match authentic image magic bytes.
 */
export const verifyUploadedImagesMagicBytes = (req) => {
  if (req.file) {
    if (!isValidImageBuffer(req.file.buffer)) {
      throw new Error('محتوى الملف لا يطابق صورة حقيقية صالحة (فشل التحقق من Magic Bytes).');
    }
  }

  if (Array.isArray(req.files)) {
    for (const f of req.files) {
      if (!isValidImageBuffer(f.buffer)) {
        throw new Error(`الملف ${f.originalname} لا يطابق صورة حقيقية صالحة.`);
      }
    }
  }
};
