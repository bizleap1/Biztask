"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.reviewMonthlyReport = exports.getMonthlyReports = exports.submitMonthlyReport = exports.bulkDeleteReports = exports.deleteReport = exports.markNeedsCorrection = exports.reviewReport = exports.updateReport = exports.getReportById = exports.getMyReports = exports.getAllReports = exports.submitReport = void 0;
const activityLogUtils_1 = require("../utils/activityLogUtils");
const notificationUtils_1 = require("../utils/notificationUtils");
const rbac_1 = require("../utils/rbac");
const reportUtils_1 = require("../utils/reportUtils");
const cache_1 = require("../utils/cache");
const prismaClient_1 = __importDefault(require("../prismaClient"));
// @desc    Submit a daily report
// @route   POST /api/daily-reports
// @access  Private (Employee)
const submitReport = async (req, res) => {
    try {
        const { reportDate, workCompleted, pendingWork, blockers, tomorrowPlan, attachments, taskIds } = req.body;
        const userId = req.user.id;
        const departmentId = req.user.departmentId;
        if (!departmentId) {
            return res.status(400).json({ message: 'User does not belong to a department' });
        }
        // Check for duplicate report on the same date (excluding soft-deleted)
        const dateObj = new Date(reportDate);
        if (isNaN(dateObj.getTime())) {
            return res.status(400).json({ message: 'Valid report date is required' });
        }
        const startOfDay = new Date(dateObj);
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(dateObj);
        endOfDay.setHours(23, 59, 59, 999);
        const existingReport = await prismaClient_1.default.dailyReport.findFirst({
            where: {
                userId,
                isDeleted: false,
                reportDate: {
                    gte: startOfDay,
                    lte: endOfDay
                }
            }
        });
        if (existingReport) {
            return res.status(400).json({ message: 'Daily report already submitted for this date.' });
        }
        const report = await prismaClient_1.default.dailyReport.create({
            data: {
                userId,
                departmentId,
                reportDate: startOfDay,
                workCompleted,
                pendingWork,
                blockers: blockers || null,
                tomorrowPlan,
                attachments,
                taskIds: taskIds ? JSON.stringify(taskIds) : null,
                status: 'Submitted'
            }
        });
        await (0, activityLogUtils_1.createActivityLog)({
            userId,
            action: 'DAILY_REPORT_SUBMITTED',
            entityType: 'DailyReport',
            entityId: report.id,
            description: `Submitted daily report for ${reportDate}`,
            req
        });
        const admins = await prismaClient_1.default.user.findMany({
            where: {
                organizationId: req.user.organizationId,
                role: { in: ['SuperAdmin', 'Admin', 'OperationsManager'] }
            },
            select: { id: true }
        });
        for (const admin of admins) {
            await (0, notificationUtils_1.createNotification)({
                userId: admin.id,
                title: 'Daily Report Submitted',
                message: `Daily report submitted by user ID ${userId}`,
                type: 'daily_report_submitted',
                entityType: 'DailyReport',
                entityId: report.id
            });
        }
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        res.status(201).json(report);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.submitReport = submitReport;
// @desc    Get all reports (with filters)
// @route   GET /api/daily-reports
// @access  Private (SuperAdmin, Manager)
const getAllReports = async (req, res) => {
    try {
        const { employeeId, departmentId, status, startDate, endDate } = req.query;
        const { role, departmentId: userDeptId } = req.user;
        let whereClause = {
            isDeleted: false,
            user: { organizationId: req.user.organizationId }
        };
        // Managers and SuperAdmins can see all departments
        if (departmentId) {
            whereClause.departmentId = Number(departmentId);
        }
        if (employeeId) {
            whereClause.userId = Number(employeeId);
        }
        if (status) {
            whereClause.status = status;
        }
        if (startDate || endDate) {
            whereClause.reportDate = {};
            if (startDate)
                whereClause.reportDate.gte = new Date(startDate);
            if (endDate) {
                const end = new Date(endDate);
                end.setHours(23, 59, 59, 999);
                whereClause.reportDate.lte = end;
            }
        }
        const reports = await prismaClient_1.default.dailyReport.findMany({
            where: whereClause,
            include: {
                user: { select: { id: true, name: true, role: true, email: true } },
                department: { select: { id: true, name: true } },
                reviewedBy: { select: { id: true, name: true } }
            },
            orderBy: { reportDate: 'desc' }
        });
        // Fetch live monthly submission rate once per unique user (fixes N+1)
        const uniqueUserIds = Array.from(new Set(reports.map(r => r.userId)));
        const rateEntries = await Promise.all(uniqueUserIds.map(async (uid) => [uid, await (0, reportUtils_1.calculateMonthlyReportRate)(uid)]));
        const rateMap = new Map(rateEntries);
        const reportsWithRates = reports.map(report => ({
            ...report,
            user: { ...report.user, reportSubmissionRate: rateMap.get(report.userId) ?? '0.0' }
        }));
        res.json(reportsWithRates);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getAllReports = getAllReports;
// @desc    Get my reports
// @route   GET /api/daily-reports/my
// @access  Private
const getMyReports = async (req, res) => {
    try {
        const reports = await prismaClient_1.default.dailyReport.findMany({
            where: { userId: req.user.id, isDeleted: false },
            include: {
                department: { select: { id: true, name: true } },
                reviewedBy: { select: { id: true, name: true } }
            },
            orderBy: { reportDate: 'desc' }
        });
        res.json(reports);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getMyReports = getMyReports;
// @desc    Get single report
// @route   GET /api/daily-reports/:id
// @access  Private
const getReportById = async (req, res) => {
    try {
        const reportId = Number(req.params.id);
        if (isNaN(reportId))
            return res.status(400).json({ message: 'Invalid report ID' });
        const report = await prismaClient_1.default.dailyReport.findFirst({
            where: {
                id: reportId,
                isDeleted: false,
                user: { organizationId: req.user.organizationId }
            },
            include: {
                user: { select: { id: true, name: true, email: true, role: true, designation: true } },
                department: { select: { id: true, name: true } },
                reviewedBy: { select: { id: true, name: true } }
            }
        });
        if (!report)
            return res.status(404).json({ message: 'Report not found' });
        // Authorization
        const { id, role, departmentId } = req.user;
        if (role === 'Viewer')
            return res.status(403).json({ message: 'Forbidden' });
        if (!(0, rbac_1.roleMatches)(role, ['SuperAdmin', 'Admin', 'OperationsManager']) && report.userId !== id) {
            return res.status(403).json({ message: 'Forbidden' });
        }
        res.json(report);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getReportById = getReportById;
// @desc    Update my report
// @route   PUT /api/daily-reports/:id
// @access  Private (Employee)
const updateReport = async (req, res) => {
    try {
        const reportId = Number(req.params.id);
        const report = await prismaClient_1.default.dailyReport.findFirst({
            where: { id: reportId, user: { organizationId: req.user.organizationId } }
        });
        if (!report)
            return res.status(404).json({ message: 'Report not found' });
        if (report.userId !== req.user.id)
            return res.status(403).json({ message: 'Forbidden' });
        if (report.status === 'Reviewed')
            return res.status(400).json({ message: 'Cannot edit a reviewed report' });
        const { workCompleted, pendingWork, blockers, tomorrowPlan, attachments, taskIds } = req.body;
        const updated = await prismaClient_1.default.dailyReport.update({
            where: { id: reportId },
            data: {
                workCompleted,
                pendingWork,
                blockers,
                tomorrowPlan,
                attachments,
                taskIds: taskIds ? JSON.stringify(taskIds) : null,
                status: 'Submitted' // Reset status if it was Needs Correction
            }
        });
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        res.json(updated);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.updateReport = updateReport;
// @desc    Review report
// @route   PATCH /api/daily-reports/:id/review
// @access  Private (SuperAdmin, Manager)
const reviewReport = async (req, res) => {
    try {
        const reportId = Number(req.params.id);
        if (isNaN(reportId))
            return res.status(400).json({ message: 'Invalid report ID' });
        const { managerFeedback } = req.body;
        const existing = await prismaClient_1.default.dailyReport.findFirst({
            where: {
                id: reportId,
                isDeleted: false,
                user: { organizationId: req.user.organizationId }
            }
        });
        if (!existing)
            return res.status(404).json({ message: 'Report not found' });
        const updated = await prismaClient_1.default.dailyReport.update({
            where: { id: reportId },
            data: {
                status: 'Reviewed',
                managerFeedback,
                reviewedById: req.user.id,
                reviewedAt: new Date()
            }
        });
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'DAILY_REPORT_REVIEWED',
            entityType: 'DailyReport',
            entityId: updated.id,
            description: `Reviewed daily report ID ${reportId}`,
            req
        });
        await (0, notificationUtils_1.createNotification)({
            userId: updated.userId,
            title: 'Daily Report Reviewed',
            message: 'Your daily report has been reviewed.',
            type: 'daily_report_reviewed',
            entityType: 'DailyReport',
            entityId: updated.id
        });
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        res.json(updated);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.reviewReport = reviewReport;
// @desc    Mark report as needs correction
// @route   PATCH /api/daily-reports/:id/needs-correction
// @access  Private (SuperAdmin, Manager)
const markNeedsCorrection = async (req, res) => {
    try {
        const reportId = Number(req.params.id);
        if (isNaN(reportId))
            return res.status(400).json({ message: 'Invalid report ID' });
        const { managerFeedback } = req.body;
        if (!managerFeedback) {
            return res.status(400).json({ message: 'Feedback is required for corrections' });
        }
        const existing = await prismaClient_1.default.dailyReport.findFirst({
            where: {
                id: reportId,
                isDeleted: false,
                user: { organizationId: req.user.organizationId }
            }
        });
        if (!existing)
            return res.status(404).json({ message: 'Report not found' });
        const updated = await prismaClient_1.default.dailyReport.update({
            where: { id: reportId },
            data: {
                status: 'Needs Correction',
                managerFeedback,
                reviewedById: req.user.id,
                reviewedAt: new Date()
            }
        });
        await (0, activityLogUtils_1.createActivityLog)({
            userId: req.user.id,
            action: 'DAILY_REPORT_NEEDS_CORRECTION',
            entityType: 'DailyReport',
            entityId: updated.id,
            description: `Marked daily report ID ${reportId} as needs correction`,
            req
        });
        await (0, notificationUtils_1.createNotification)({
            userId: updated.userId,
            title: 'Daily Report Needs Correction',
            message: 'Your daily report needs correction. Please check feedback.',
            type: 'daily_report_correction',
            entityType: 'DailyReport',
            entityId: updated.id
        });
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        res.json(updated);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.markNeedsCorrection = markNeedsCorrection;
// @desc    Delete/Archive report
// @route   DELETE /api/daily-reports/:id
// @access  Private
const deleteReport = async (req, res) => {
    try {
        const report = await prismaClient_1.default.dailyReport.findFirst({
            where: {
                id: Number(req.params.id),
                user: { organizationId: req.user.organizationId }
            }
        });
        if (!report)
            return res.status(404).json({ message: 'Report not found' });
        if (!(0, rbac_1.roleMatches)(req.user.role, ['SuperAdmin', 'Admin', 'OperationsManager']) &&
            report.userId !== req.user.id) {
            return res.status(403).json({ message: 'Not authorized' });
        }
        await prismaClient_1.default.dailyReport.update({ where: { id: Number(req.params.id) }, data: { isDeleted: true } });
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        res.json({ message: 'Report deleted successfully' });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.deleteReport = deleteReport;
// @desc    Bulk delete reports
// @route   DELETE /api/daily-reports/bulk
// @access  Private
const bulkDeleteReports = async (req, res) => {
    try {
        const ids = req.body?.ids;
        if (!Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({ message: 'A non-empty array of report IDs is required' });
        }
        const numericIds = ids.map(Number).filter(n => !isNaN(n));
        if (numericIds.length === 0) {
            return res.status(400).json({ message: 'Valid report IDs are required' });
        }
        const whereClause = {
            id: { in: numericIds },
            isDeleted: false,
            user: { organizationId: req.user.organizationId }
        };
        if (!(0, rbac_1.roleMatches)(req.user.role, ['SuperAdmin', 'Admin', 'OperationsManager'])) {
            whereClause.userId = req.user.id;
        }
        const deleted = await prismaClient_1.default.dailyReport.updateMany({ where: whereClause, data: { isDeleted: true } });
        (0, cache_1.invalidateDashboardCache)(req.user.organizationId);
        res.json({ message: `${deleted.count} reports deleted successfully` });
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.bulkDeleteReports = bulkDeleteReports;
const monthlyKeyPrefix = (organizationId, userId) => userId !== undefined
    ? `monthly_report_o${organizationId}_u${userId}_`
    : `monthly_report_o${organizationId}_u`;
const toIstMonth = (dt) => new Date(dt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
const submitMonthlyReport = async (req, res) => {
    try {
        const organizationId = req.user.organizationId;
        const userId = req.user.id;
        const month = typeof req.body?.month === 'string' ? req.body.month.trim() : '';
        const summaryCompleted = typeof req.body?.summaryCompleted === 'string' ? req.body.summaryCompleted.trim() : '';
        if (!/^\d{4}-\d{2}$/.test(month)) {
            return res.status(400).json({ message: 'Valid month (YYYY-MM) is required.' });
        }
        if (!summaryCompleted) {
            return res.status(400).json({ message: 'Monthly summary of work completed is required.' });
        }
        const [y, m] = month.split('-').map(Number);
        const rangeStart = new Date(Date.UTC(y, m - 1, 1) - 24 * 60 * 60 * 1000);
        const rangeEnd = new Date(Date.UTC(y, m, 1) + 24 * 60 * 60 * 1000);
        const monthDailyReports = await prismaClient_1.default.dailyReport.findMany({
            where: {
                userId,
                isDeleted: false,
                reportDate: { gte: rangeStart, lte: rangeEnd },
            },
            orderBy: { reportDate: 'asc' },
        });
        const matchedDaily = monthDailyReports.filter((r) => toIstMonth(r.reportDate) === month);
        const key = `${monthlyKeyPrefix(organizationId, userId)}${month}`;
        const existingSetting = await prismaClient_1.default.setting.findUnique({ where: { key } });
        let existingPayload = null;
        if (existingSetting?.value) {
            try {
                existingPayload = JSON.parse(existingSetting.value);
            }
            catch {
                existingPayload = null;
            }
        }
        const payload = {
            key,
            userId,
            organizationId,
            month,
            summaryCompleted,
            keyAchievements: typeof req.body?.keyAchievements === 'string' ? req.body.keyAchievements.trim() : '',
            pendingWork: typeof req.body?.pendingWork === 'string' ? req.body.pendingWork.trim() : '',
            blockers: typeof req.body?.blockers === 'string' ? req.body.blockers.trim() : '',
            nextMonthPlan: typeof req.body?.nextMonthPlan === 'string' ? req.body.nextMonthPlan.trim() : '',
            dailyReportCount: matchedDaily.length,
            dailySnapshots: matchedDaily.map((r) => ({
                id: r.id,
                reportDate: r.reportDate,
                status: r.status,
                workCompleted: r.workCompleted,
                pendingWork: r.pendingWork,
            })),
            status: 'Submitted',
            managerFeedback: existingPayload?.managerFeedback || null,
            reviewedByName: null,
            reviewedAt: null,
            submittedAt: new Date().toISOString(),
        };
        await prismaClient_1.default.setting.upsert({
            where: { key },
            update: {
                value: JSON.stringify(payload),
                category: 'MonthlyReport',
                updatedById: userId,
            },
            create: {
                key,
                value: JSON.stringify(payload),
                category: 'MonthlyReport',
                description: `Monthly report by user ${userId} for ${month}`,
                updatedById: userId,
            },
        });
        await (0, activityLogUtils_1.createActivityLog)({
            userId,
            action: 'MONTHLY_REPORT_SUBMITTED',
            entityType: 'DailyReport',
            description: `Submitted monthly report for ${month} (${matchedDaily.length} daily report(s) linked)`,
            req,
        });
        const admins = await prismaClient_1.default.user.findMany({
            where: {
                organizationId,
                isActive: true,
                role: { in: ['SuperAdmin', 'Admin', 'OperationsManager'] },
            },
            select: { id: true },
        });
        for (const admin of admins) {
            await (0, notificationUtils_1.createNotification)({
                userId: admin.id,
                title: 'Monthly Report Submitted',
                message: `${req.user.name} submitted their monthly report for ${month}`,
                type: 'daily_report_submitted',
                entityType: 'DailyReport',
            });
        }
        res.status(201).json(payload);
    }
    catch (error) {
        console.error('Submit Monthly Report Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.submitMonthlyReport = submitMonthlyReport;
const getMonthlyReports = async (req, res) => {
    try {
        const organizationId = req.user.organizationId;
        const userId = req.user.id;
        const isMyScope = req.query.scope === 'my';
        const privileged = !isMyScope &&
            (0, rbac_1.roleMatches)(req.user.role, ['SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead']);
        const prefix = privileged
            ? monthlyKeyPrefix(organizationId)
            : monthlyKeyPrefix(organizationId, userId);
        const rows = await prismaClient_1.default.setting.findMany({
            where: {
                category: 'MonthlyReport',
                key: { startsWith: prefix },
            },
            orderBy: { updatedAt: 'desc' },
        });
        const parsed = rows
            .map((row) => {
            try {
                return { key: row.key, ...JSON.parse(row.value) };
            }
            catch {
                return null;
            }
        })
            .filter(Boolean);
        const monthFilter = typeof req.query.month === 'string' ? req.query.month.trim() : '';
        const filtered = monthFilter
            ? parsed.filter((item) => item.month === monthFilter)
            : parsed;
        const userIds = Array.from(new Set(filtered.map((r) => Number(r.userId)).filter(Boolean)));
        const users = userIds.length > 0
            ? await prismaClient_1.default.user.findMany({
                where: { id: { in: userIds }, organizationId },
                select: {
                    id: true,
                    name: true,
                    role: true,
                    designation: true,
                    department: { select: { name: true } },
                },
            })
            : [];
        const userMap = new Map(users.map((u) => [u.id, u]));
        const enriched = filtered
            .map((item) => ({
            ...item,
            user: userMap.get(Number(item.userId)) || null,
        }))
            .sort((a, b) => String(b.month || '').localeCompare(String(a.month || '')));
        res.json(enriched);
    }
    catch (error) {
        console.error('Get Monthly Reports Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.getMonthlyReports = getMonthlyReports;
const reviewMonthlyReport = async (req, res) => {
    try {
        const organizationId = req.user.organizationId;
        const key = String(req.params.key || '').trim();
        if (!key.startsWith(monthlyKeyPrefix(organizationId))) {
            return res.status(404).json({ message: 'Monthly report not found' });
        }
        const row = await prismaClient_1.default.setting.findUnique({ where: { key } });
        if (!row) {
            return res.status(404).json({ message: 'Monthly report not found' });
        }
        const status = req.body?.status === 'Needs Correction' ? 'Needs Correction' : 'Reviewed';
        const managerFeedback = typeof req.body?.managerFeedback === 'string' ? req.body.managerFeedback.trim() : '';
        if (status === 'Needs Correction' && !managerFeedback) {
            return res.status(400).json({ message: 'Feedback is required when requesting corrections.' });
        }
        const parsed = JSON.parse(row.value);
        const updatedPayload = {
            ...parsed,
            status,
            managerFeedback: managerFeedback || parsed.managerFeedback || null,
            reviewedByName: req.user.name,
            reviewedAt: new Date().toISOString(),
        };
        await prismaClient_1.default.setting.update({
            where: { key },
            data: {
                value: JSON.stringify(updatedPayload),
                updatedById: req.user.id,
            },
        });
        await (0, notificationUtils_1.createNotification)({
            userId: Number(parsed.userId),
            title: `Monthly Report ${status}`,
            message: managerFeedback
                ? `Your ${parsed.month} monthly report was marked "${status}": ${managerFeedback}`
                : `Your ${parsed.month} monthly report has been reviewed.`,
            type: status === 'Reviewed' ? 'report_reviewed' : 'report_needs_correction',
            entityType: 'DailyReport',
        });
        res.json(updatedPayload);
    }
    catch (error) {
        console.error('Review Monthly Report Error:', error);
        res.status(500).json({ message: 'Server error' });
    }
};
exports.reviewMonthlyReport = reviewMonthlyReport;
