"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("./env");
const express_1 = __importDefault(require("express"));
const zlib_1 = __importDefault(require("zlib"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const cookie_parser_1 = __importDefault(require("cookie-parser"));
const authRoutes_1 = __importDefault(require("./routes/authRoutes"));
const userRoutes_1 = __importDefault(require("./routes/userRoutes"));
const taskRoutes_1 = __importDefault(require("./routes/taskRoutes"));
const submissionRoutes_1 = __importDefault(require("./routes/submissionRoutes"));
const dailyReportRoutes_1 = __importDefault(require("./routes/dailyReportRoutes"));
const dashboardRoutes_1 = __importDefault(require("./routes/dashboardRoutes"));
const notificationRoutes_1 = __importDefault(require("./routes/notificationRoutes"));
const activityLogRoutes_1 = __importDefault(require("./routes/activityLogRoutes"));
const uploadRoutes_1 = __importDefault(require("./routes/uploadRoutes"));
const systemRoutes_1 = __importDefault(require("./routes/systemRoutes"));
const aiRoutes_1 = __importDefault(require("./routes/aiRoutes"));
const teamRoutes_1 = __importDefault(require("./routes/teamRoutes"));
const clientRoutes_1 = __importDefault(require("./routes/clientRoutes"));
const projectRoutes_1 = __importDefault(require("./routes/projectRoutes"));
const settingRoutes_1 = __importDefault(require("./routes/settingRoutes"));
const analyticsRoutes_1 = __importDefault(require("./routes/analyticsRoutes"));
const reminderRoutes_1 = __importDefault(require("./routes/reminderRoutes"));
const meetingRoutes_1 = __importDefault(require("./routes/meetingRoutes"));
const schedulerRoutes_1 = __importDefault(require("./routes/schedulerRoutes"));
const contentCalendarRoutes_1 = __importDefault(require("./routes/contentCalendarRoutes"));
const crmRoutes_1 = __importDefault(require("./routes/crmRoutes"));
const financeRoutes_1 = __importDefault(require("./routes/financeRoutes"));
const attendanceRoutes_1 = __importDefault(require("./routes/attendanceRoutes"));
const portalRoutes_1 = __importDefault(require("./routes/portalRoutes"));
const neonRoutes_1 = __importDefault(require("./routes/neonRoutes"));
const scheduler_1 = require("./workers/scheduler");
const authMiddleware_1 = require("./middleware/authMiddleware");
const roleMiddleware_1 = require("./middleware/roleMiddleware");
const rbac_1 = require("./utils/rbac");
const cache_1 = require("./utils/cache");
const app = (0, express_1.default)();
app.set('trust proxy', 1);
const prismaClient_1 = __importDefault(require("./prismaClient"));
const PORT = process.env.PORT || 5000;
const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
const allowedOrigins = frontendUrl
    .split(',')
    .map(url => url.trim().replace(/\/+$/, ''))
    .filter(Boolean);
app.use((0, helmet_1.default)({
    crossOriginResourcePolicy: { policy: 'cross-origin' }
}));
app.use((0, cors_1.default)({
    origin: (origin, callback) => {
        if (!origin)
            return callback(null, true);
        if (process.env.NODE_ENV !== 'production')
            return callback(null, true);
        const cleanOrigin = origin.replace(/\/+$/, '');
        const isAllowed = allowedOrigins.includes(cleanOrigin) ||
            cleanOrigin.endsWith('.vercel.app') ||
            cleanOrigin.includes('localhost') ||
            cleanOrigin.includes('127.0.0.1');
        if (isAllowed) {
            callback(null, true);
        }
        else {
            console.warn(`[CORS] Blocked request from origin: ${origin}. Configured origins: ${allowedOrigins.join(', ')}`);
            callback(null, false);
        }
    },
    credentials: true
}));
app.use(express_1.default.json({ limit: '1mb' }));
app.use(express_1.default.urlencoded({ extended: true, limit: '1mb' }));
app.use((0, cookie_parser_1.default)());
// Compress JSON responses > 1KB to reduce payload transfer latency
app.use((req, res, next) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!acceptEncoding.includes('gzip') || process.env.NODE_ENV === 'test') {
        return next();
    }
    const origJson = res.json.bind(res);
    res.json = ((body) => {
        if (res.headersSent)
            return origJson(body);
        const jsonStr = JSON.stringify(body);
        if (!jsonStr || jsonStr.length < 1024) {
            return origJson(body);
        }
        const compressed = zlib_1.default.gzipSync(jsonStr);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.send(compressed);
    });
    next();
});
const authLimiter = (0, express_rate_limit_1.default)({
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
        await prismaClient_1.default.$queryRaw `SELECT 1`;
        res.json({ status: 'ready' });
    }
    catch (error) {
        console.error('Readiness check failed:', error);
        res.status(503).json({ status: 'not_ready', message: 'Database unavailable' });
    }
});
app.use('/api/auth', authRoutes_1.default);
app.use('/api/portal', portalRoutes_1.default);
app.use('/api', authMiddleware_1.protect, (0, roleMiddleware_1.authorizeRoles)(...rbac_1.ALL_VALID_ROLES.filter(role => role !== 'ClientUser')));
// Fast org/user-scoped API GET cache (invalidated immediately on any write)
app.use('/api', (req, res, next) => {
    if (process.env.NODE_ENV === 'test' || !req.user) {
        return next();
    }
    const method = req.method.toUpperCase();
    const orgId = req.user.organizationId;
    if (method !== 'GET') {
        res.on('finish', () => {
            if (res.statusCode < 400) {
                (0, cache_1.invalidateDashboardCache)(orgId);
            }
        });
        return next();
    }
    const url = req.originalUrl || req.url;
    if (url.includes('/export') ||
        url.includes('/office-network') ||
        url.includes('/ready') ||
        url.includes('/health') ||
        url.includes('/ping') ||
        url.includes('/neon')) {
        return next();
    }
    const cacheKey = `org:${orgId}:u:${req.user.id}:${url}`;
    const cached = (0, cache_1.getCachedApiResponse)(cacheKey);
    if (cached) {
        res.setHeader('X-Cache', 'HIT');
        return res.status(cached.statusCode).json(cached.body);
    }
    const origJson = res.json.bind(res);
    res.json = ((body) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
            (0, cache_1.setCachedApiResponse)(cacheKey, res.statusCode, body);
        }
        return origJson(body);
    });
    next();
});
app.use('/api/users', userRoutes_1.default);
app.use('/api/tasks', taskRoutes_1.default);
app.use('/api/submissions', submissionRoutes_1.default);
app.use('/api/daily-reports', dailyReportRoutes_1.default);
app.use('/api/dashboard', dashboardRoutes_1.default);
app.use('/api/notifications', notificationRoutes_1.default);
app.use('/api/activity-logs', activityLogRoutes_1.default);
app.use('/api/upload', uploadRoutes_1.default);
app.use('/api/system', systemRoutes_1.default);
app.use('/api/ai', aiRoutes_1.default);
app.use('/api/teams', teamRoutes_1.default);
app.use('/api/clients', clientRoutes_1.default);
app.use('/api/projects', projectRoutes_1.default);
app.use('/api/settings', settingRoutes_1.default);
app.use('/api/analytics', analyticsRoutes_1.default);
app.use('/api/reminders', reminderRoutes_1.default);
app.use('/api/meetings', meetingRoutes_1.default);
app.use('/api/scheduler', schedulerRoutes_1.default);
app.use('/api/content-calendars', contentCalendarRoutes_1.default);
app.use('/api/crm', crmRoutes_1.default);
app.use('/api/finance', financeRoutes_1.default);
app.use('/api/attendance', attendanceRoutes_1.default);
app.use('/api/neon', neonRoutes_1.default);
// Global error handler
app.use((err, req, res, _next) => {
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
    (0, scheduler_1.startScheduler)();
    // Pre-warm Neon PostgreSQL pool immediately on server boot and keep it warm
    void prismaClient_1.default.$queryRaw `SELECT 1`.catch(() => { });
    const dbKeepWarm = setInterval(() => {
        void prismaClient_1.default.$queryRaw `SELECT 1`.catch(() => { });
    }, 4 * 60 * 1000);
    if (typeof dbKeepWarm.unref === 'function') {
        dbKeepWarm.unref();
    }
    app.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
    });
}
exports.default = app;
