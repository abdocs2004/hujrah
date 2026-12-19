import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import path from 'path';

import authRoutes from './routes/authRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import propertyRoutes from './routes/propertyRoutes.js';
import postRoutes from './routes/postRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import favoritesRoutes from './routes/favoritesRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import reviewRoutes from './routes/reviewRoutes.js';
import universityRoutes from './routes/universityRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import deviceRoutes from './routes/deviceRoutes.js';
import rentalRoutes from './routes/rentalRoutes.js';
import userRoutes from './routes/userRoutes.js';
import { globalLimiter } from './middleware/rateLimitMiddleware.js';
import { smtpConfigured } from './services/mailService.js';
import { apiResponseMiddleware, errorResponseMiddleware } from './middleware/apiResponseMiddleware.js';
import { paginationMiddleware } from './middleware/paginationMiddleware.js';
import { initializeRealtime } from './realtime/realtimeServer.js';
import { startEmailWorker } from './services/emailWorker.js';
import { startRentalWorker } from './services/rentalWorker.js';

dotenv.config();

process.on('unhandledRejection', (reason) => {
  console.error(
    'Unhandled promise rejection:',
    reason instanceof Error ? reason.message : 'Unknown rejection'
  );
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error instanceof Error ? error.message : 'Unknown exception');
});

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
  console.error('FATAL: JWT_SECRET must be set and contain at least 32 characters.');
  process.exit(1);
}

if (!process.env.ADMIN_EMAILS || !process.env.ADMIN_EMAILS.trim()) {
  console.warn('WARNING: ADMIN_EMAILS is empty; no Google account will be promoted to administrator.');
}
if (!smtpConfigured()) {
  console.warn('WARNING: SMTP is not configured; email verification and password reset delivery will fail.');
}

const app = express();
const httpServer = http.createServer(app);
const PORT = process.env.PORT || 5000;
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error('Origin غير مسموح به'));
  },
  credentials: true,
}));

app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(express.json({ limit: '100kb' }));
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
app.use(apiResponseMiddleware);

const mountApi = (prefix) => {
  app.use(prefix, globalLimiter);
  app.use(`${prefix}/auth`, authRoutes);
  app.use(`${prefix}/profile`, profileRoutes);
  app.use(`${prefix}/users`, paginationMiddleware, userRoutes);
  app.use(`${prefix}/properties`, paginationMiddleware, propertyRoutes);
  app.use(`${prefix}/posts`, paginationMiddleware, postRoutes);
  app.use(`${prefix}/reports`, paginationMiddleware, reportRoutes);
  app.use(`${prefix}/devices`, deviceRoutes);
  app.use(`${prefix}/rentals`, rentalRoutes);
  app.use(`${prefix}/chats`, paginationMiddleware, chatRoutes);
  app.use(`${prefix}/favorites`, paginationMiddleware, favoritesRoutes);
  app.use(`${prefix}/notifications`, paginationMiddleware, notificationRoutes);
  app.use(`${prefix}/admin`, paginationMiddleware, adminRoutes);
  app.use(`${prefix}/reviews`, paginationMiddleware, reviewRoutes);
  app.use(`${prefix}/universities`, universityRoutes);
};

mountApi('/api/v1');
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

app.use(errorResponseMiddleware);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Hugrah API is running smoothly' });
});

// 404 Route handler
app.use('*', (req, res) => {
  res.status(404).json({ code: 'NOT_FOUND', message: 'المسار غير موجود' });
});

initializeRealtime(httpServer, allowedOrigins);
const stopEmailWorker = startEmailWorker();
const stopRentalWorker = startRentalWorker();

const shutdown = () => {
  stopEmailWorker();
  stopRentalWorker();
  httpServer.close(() => process.exit(0));
};
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);

if (!process.env.VERCEL) {
  httpServer.listen(PORT, () => {
    console.log(`[Server] Hugrah Backend running on port ${PORT}`);
  });
}

export default app;
