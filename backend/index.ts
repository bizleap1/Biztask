import './env';

import express from 'express';
import zlib from 'zlib';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import authRoutes from './routes/authRoutes';
import userRoutes from './routes/userRoutes';
import taskRoutes from './routes/taskRoutes';
import submissionRoutes from './routes/submissionRoutes';
import dailyReportRoutes from './routes/dailyReportRoutes';
import dashboardRoutes from './routes/dashboardRoutes';
import notificationRoutes from './routes/notificationRoutes';
import activityLogRoutes from './routes/activityLogRoutes';
import uploadRoutes from './routes/uploadRoutes';
import systemRoutes from './routes/systemRoutes';
import aiRoutes from './routes/aiRoutes';
import teamRoutes from './routes/teamRoutes';
import clientRoutes from './routes/clientRoutes';
import projectRoutes from './routes/projectRoutes';
import settingRoutes from './routes/settingRoutes';
import analyticsRoutes from './routes/analyticsRoutes';
import reminderRoutes from './routes/reminderRoutes';
import meetingRoutes from './routes/meetingRoutes';
import schedulerRoutes from './routes/schedulerRoutes';
import contentCalendarRoutes from './routes/contentCalendarRoutes';
import crmRoutes from './routes/crmRoutes';
import financeRoutes from './routes/financeRoutes';
import attendanceRoutes from './routes/attendanceRoutes';
import portalRoutes from './routes/portalRoutes';
import neonRoutes from './routes/neonRoutes';
import { startScheduler } from './workers/scheduler';
import { protect } from './middleware/authMiddleware';
import { authorizeRoles } from './middleware/roleMiddleware';
import { ALL_VALID_ROLES } from './utils/rbac';
import {
  getCachedApiResponse,
  invalidateDashboardCache,
  setCachedApiResponse,
} from './utils/cache';

const app = express();
app.set('trust proxy', 1);
import prisma from './prismaClient';
const PORT = process.env.PORT || 5000;

const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
const allowedOrigins = frontendUrl
  .split(',')
  .map(url => url.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (process.env.NODE_ENV !== 'production') return callback(null, true);

    const cleanOrigin = origin.replace(/\/+$/, '');
    const isAllowed = allowedOrigins.includes(cleanOrigin) ||
      cleanOrigin.endsWith('.vercel.app') ||
      cleanOrigin.includes('localhost') ||
      cleanOrigin.includes('127.0.0.1');

    if (isAllowed) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Blocked request from origin: ${origin}. Configured origins: ${allowedOrigins.join(', ')}`);
      callback(null, false);
    }
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

// Compress JSON responses > 1KB to reduce payload transfer latency
app.use((req, res, next) => {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!acceptEncoding.includes('gzip') || process.env.NODE_ENV === 'test') {
    return next();
  }
  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (res.headersSent) return origJson(body);
    const jsonStr = JSON.stringify(body);
    if (!jsonStr || jsonStr.length < 1024) {
      return origJson(body);
    }
    const compressed = zlib.gzipSync(jsonStr);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.send(compressed);
  }) as typeof res.json;
  next();
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts, please try again later.' }
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/request-reset', authLimiter);
app.use('/api/auth/execute-reset', authLimiter);

// Base health route
app.get('/', (req, res) => {
  res.send('BizLeap API is running');
});

// Basic health check route
app.get('/api/ping', (_req, res) => {
  res.status(204).end();
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'BizLeap API is running' });
});

app.get('/api/ready', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ready' });
  } catch (error) {
    console.error('Readiness check failed:', error);
    res.status(503).json({ status: 'not_ready', message: 'Database unavailable' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/portal', portalRoutes);
app.use(
  '/api',
  protect,
  authorizeRoles(...ALL_VALID_ROLES.filter(role => role !== 'ClientUser'))
);

// Fast org/user-scoped API GET cache (invalidated immediately on any write)
app.use('/api', (req: any, res, next) => {
  if (process.env.NODE_ENV === 'test' || !req.user) {
    return next();
  }
  const method = req.method.toUpperCase();
  const orgId = req.user.organizationId as number;

  if (method !== 'GET') {
    res.on('finish', () => {
      if (res.statusCode < 400) {
        invalidateDashboardCache(orgId);
      }
    });
    return next();
  }

  const url = req.originalUrl || req.url;
  if (
    url.includes('/export') ||
    url.includes('/office-network') ||
    url.includes('/ready') ||
    url.includes('/health') ||
    url.includes('/ping') ||
    url.includes('/neon')
  ) {
    return next();
  }

  const cacheKey = `org:${orgId}:u:${req.user.id}:${url}`;
  const cached = getCachedApiResponse(cacheKey);
  if (cached) {
    res.setHeader('X-Cache', 'HIT');
    return res.status(cached.statusCode).json(cached.body);
  }

  const origJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      setCachedApiResponse(cacheKey, res.statusCode, body);
    }
    return origJson(body);
  }) as typeof res.json;

  next();
});
app.use('/api/users', userRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/submissions', submissionRoutes);
app.use('/api/daily-reports', dailyReportRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/activity-logs', activityLogRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/settings', settingRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/reminders', reminderRoutes);
app.use('/api/meetings', meetingRoutes);
app.use('/api/scheduler', schedulerRoutes);
app.use('/api/content-calendars', contentCalendarRoutes);
app.use('/api/crm', crmRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/neon', neonRoutes);

// Global error handler
app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[UNHANDLED_SERVER_ERROR]', {
    method: req.method,
    path: req.originalUrl || req.url,
    error: err?.message || err,
    stack: err?.stack,
  });
  const statusCode = typeof err.statusCode === 'number' ? err.statusCode : 500;
  res.status(statusCode).json({
    message: err?.message || 'Server error',
    ...(process.env.NODE_ENV !== 'production' ? { stack: err?.stack } : {})
  });
});

if (process.env.NODE_ENV !== 'test' && (process.env.NODE_ENV !== 'production' || !process.env.VERCEL)) {
  if (!process.env.DATABASE_URL) {
    console.error('[STARTUP_WARNING] DATABASE_URL is not set in environment variables!');
  }
  if (!process.env.JWT_SECRET) {
    console.error('[STARTUP_WARNING] JWT_SECRET is not set in environment variables!');
  }
  startScheduler();
  // Pre-warm Neon PostgreSQL pool immediately on server boot and keep it warm
  void prisma.$queryRaw`SELECT 1`.catch(() => {});
  const dbKeepWarm = setInterval(() => {
    void prisma.$queryRaw`SELECT 1`.catch(() => {});
  }, 4 * 60 * 1000);
  if (typeof dbKeepWarm.unref === 'function') {
    dbKeepWarm.unref();
  }
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

export default app;
