import express from 'express';
import { protect } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { deviceTokenSchema } from '../validators/schemas.js';
import { registerDevice, removeDevice } from '../controllers/deviceController.js';

const router = express.Router();

router.use(protect);
router.post('/', validateRequest(deviceTokenSchema), registerDevice);
router.delete('/:token', removeDevice);

export default router;
