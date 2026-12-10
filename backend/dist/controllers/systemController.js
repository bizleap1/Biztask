"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.flushOldData = exports.clearAllData = void 0;
exports.runAttendanceAndLogsFlush = runAttendanceAndLogsFlush;
const prismaClient_1 = __importDefault(require("../prismaClient"));
const cache_1 = require("../utils/cache");
const clearAllData = async (req, res) => {
    try {
        // We must respect foreign key constraints. 
        // Delete in this order:
        // 1. Comments, ActivityLogs, Notifications (Depend on Tasks/Users)
        // 2. TaskSubmissions (Depend on Tasks)
        // 3. DailyReports (Depend on Users/Departments)
        // 4. Tasks (Depend on Users/Departments)
        await prismaClient_1.default.$transaction([
            prismaClient_1.default.comment.deleteMany(),
            prismaClient_1.default.activityLog.deleteMany(),
            prismaClient_1.default.notification.deleteMany(),
            prismaClient_1.default.taskSubmission.deleteMany(),
            prismaClient_1.default.dailyReport.deleteMany(),
            prismaClient_1.default.task.deleteMany()
        ]);
        (0, cache_1.invalidateDashboardCache)(req.user?.organizationId);
        res.status(200).json({ message: 'All system data (tasks, reports, submissions, etc.) cleared successfully.' });
    }
    catch (error) {
        console.error('Error clearing system data:', error);
        res.status(500).json({ message: 'Failed to clear system data', error: error instanceof Error ? error.message : 'Unknown error' });
    }
};
exports.clearAllData = clearAllData;
async function runAttendanceAndLogsFlush(options) {
    const scope = options?.scope === '30d' ? '30d' : 'all';
    const orgFilter = options?.organizationId ? { user: { organizationId: options.organizationId } } : {};
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [deletedAttendance, deletedLogs, deletedNotifications] = await prismaClient_1.default.$transaction([
        prismaClient_1.default.attendance.deleteMany({
            where: scope === '30d' ? { ...orgFilter, workDate: { lt: cutoff } } : orgFilter,
        }),
        prismaClient_1.default.activityLog.deleteMany({
            where: scope === '30d' ? { ...orgFilter, createdAt: { lt: cutoff } } : orgFilter,
        }),
        prismaClient_1.default.notification.deleteMany({
            where: scope === '30d'
                ? { ...orgFilter, createdAt: { lt: cutoff }, isRead: true }
                : { ...orgFilter, isRead: true },
        }),
    ]);
    (0, cache_1.invalidateDashboardCache)(options?.organizationId);
    return {
        attendanceDeleted: deletedAttendance.count,
        logsDeleted: deletedLogs.count,
        notificationsDeleted: deletedNotifications.count,
    };
}
const flushOldData = async (req, res) => {
    try {
        const scope = req.query.scope === '30d' ? '30d' : 'all';
        const organizationId = req.user?.organizationId;
        const details = await runAttendanceAndLogsFlush({ scope, organizationId });
        res.status(200).json({
            message: scope === '30d'
                ? 'Records older than 1 month flushed successfully.'
                : 'Frontend attendance, activity logs, and read notifications flushed successfully.',
            details,
        });
    }
    catch (error) {
        console.error('Error flushing system data:', error);
        res.status(500).json({ message: 'Failed to flush data', error: error instanceof Error ? error.message : 'Unknown error' });
    }
};
exports.flushOldData = flushOldData;
