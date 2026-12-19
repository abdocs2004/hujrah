import express from 'express';
import { createReport } from '../controllers/reportController.js';
import { protect } from '../middleware/authMiddleware.js';
import { requireVerified } from '../middleware/requireVerified.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { reportSchema } from '../validators/schemas.js';

const router = express.Router();
router.post('/', protect, requireVerified, validateRequest(reportSchema), createReport);
export default router;
