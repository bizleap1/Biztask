import { Response } from 'express';
import { createActivityLog } from '../utils/activityLogUtils';
import { createNotification } from '../utils/notificationUtils';
import { AuthRequest } from '../middleware/authMiddleware';
import { roleMatches } from '../utils/rbac';
import { calculateMonthlyReportRate } from '../utils/reportUtils';
import { invalidateDashboardCache } from '../utils/cache';

import prisma from '../prismaClient';

// @desc    Submit a daily report
// @route   POST /api/daily-reports
// @access  Private (Employee)
export const submitReport = async (req: AuthRequest, res: Response) => {
  try {
    const { reportDate, workCompleted, pendingWork, blockers, tomorrowPlan, attachments, taskIds } = req.body;
    const userId = req.user!.id;
    const departmentId = req.user!.departmentId;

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

    const existingReport = await prisma.dailyReport.findFirst({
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

    const report = await prisma.dailyReport.create({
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

    await createActivityLog({
      userId,
      action: 'DAILY_REPORT_SUBMITTED',
      entityType: 'DailyReport',
      entityId: report.id,
      description: `Submitted daily report for ${reportDate}`,
      req
    });

    const admins = await prisma.user.findMany({
      where: {
        organizationId: req.user!.organizationId,
        role: { in: ['SuperAdmin', 'Admin', 'OperationsManager'] }
      },
      select: { id: true }
    });

    for (const admin of admins) {
      await createNotification({
        userId: admin.id,
        title: 'Daily Report Submitted',
        message: `Daily report submitted by user ID ${userId}`,
        type: 'daily_report_submitted',
        entityType: 'DailyReport',
        entityId: report.id
      });
    }

    invalidateDashboardCache(req.user!.organizationId);
    res.status(201).json(report);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Get all reports (with filters)
// @route   GET /api/daily-reports
// @access  Private (SuperAdmin, Manager)
export const getAllReports = async (req: AuthRequest, res: Response) => {
  try {
    const { employeeId, departmentId, status, startDate, endDate } = req.query;
    const { role, departmentId: userDeptId } = req.user!;

    let whereClause: any = {
      isDeleted: false,
      user: { organizationId: req.user!.organizationId }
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
      if (startDate) whereClause.reportDate.gte = new Date(startDate as string);
      if (endDate) {
        const end = new Date(endDate as string);
        end.setHours(23, 59, 59, 999);
        whereClause.reportDate.lte = end;
      }
    }

    const reports = await prisma.dailyReport.findMany({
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
    const rateEntries = await Promise.all(
      uniqueUserIds.map(async uid => [uid, await calculateMonthlyReportRate(uid)] as const)
    );
    const rateMap = new Map<number, string>(rateEntries);

    const reportsWithRates = reports.map(report => ({
      ...report,
      user: { ...report.user, reportSubmissionRate: rateMap.get(report.userId) ?? '0.0' }
    }));

    res.json(reportsWithRates);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Get my reports
// @route   GET /api/daily-reports/my
// @access  Private
export const getMyReports = async (req: AuthRequest, res: Response) => {
  try {
    const reports = await prisma.dailyReport.findMany({
      where: { userId: req.user!.id, isDeleted: false },
      include: {
        department: { select: { id: true, name: true } },
        reviewedBy: { select: { id: true, name: true } }
      },
      orderBy: { reportDate: 'desc' }
    });

    res.json(reports);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Get single report
// @route   GET /api/daily-reports/:id
// @access  Private
export const getReportById = async (req: AuthRequest, res: Response) => {
  try {
    const reportId = Number(req.params.id);
    if (isNaN(reportId)) return res.status(400).json({ message: 'Invalid report ID' });

    const report = await prisma.dailyReport.findFirst({
      where: {
        id: reportId,
        isDeleted: false,
        user: { organizationId: req.user!.organizationId }
      },
      include: {
        user: { select: { id: true, name: true, email: true, role: true, designation: true } },
        department: { select: { id: true, name: true } },
        reviewedBy: { select: { id: true, name: true } }
      }
    });

    if (!report) return res.status(404).json({ message: 'Report not found' });

    // Authorization
    const { id, role, departmentId } = req.user!;
    if (role === 'Viewer') return res.status(403).json({ message: 'Forbidden' });
    if (!roleMatches(role, ['SuperAdmin', 'Admin', 'OperationsManager']) && report.userId !== id) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    res.json(report);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Update my report
// @route   PUT /api/daily-reports/:id
// @access  Private (Employee)
export const updateReport = async (req: AuthRequest, res: Response) => {
  try {
    const reportId = Number(req.params.id);
    const report = await prisma.dailyReport.findFirst({
      where: { id: reportId, user: { organizationId: req.user!.organizationId } }
    });

    if (!report) return res.status(404).json({ message: 'Report not found' });
    if (report.userId !== req.user!.id) return res.status(403).json({ message: 'Forbidden' });
    if (report.status === 'Reviewed') return res.status(400).json({ message: 'Cannot edit a reviewed report' });

    const { workCompleted, pendingWork, blockers, tomorrowPlan, attachments, taskIds } = req.body;

    const updated = await prisma.dailyReport.update({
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

    invalidateDashboardCache(req.user!.organizationId);
    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Review report
// @route   PATCH /api/daily-reports/:id/review
// @access  Private (SuperAdmin, Manager)
export const reviewReport = async (req: AuthRequest, res: Response) => {
  try {
    const reportId = Number(req.params.id);
    if (isNaN(reportId)) return res.status(400).json({ message: 'Invalid report ID' });
    const { managerFeedback } = req.body;

    const existing = await prisma.dailyReport.findFirst({
      where: {
        id: reportId,
        isDeleted: false,
        user: { organizationId: req.user!.organizationId }
      }
    });
    if (!existing) return res.status(404).json({ message: 'Report not found' });

    const updated = await prisma.dailyReport.update({
      where: { id: reportId },
      data: {
        status: 'Reviewed',
        managerFeedback,
        reviewedById: req.user!.id,
        reviewedAt: new Date()
      }
    });

    await createActivityLog({
      userId: req.user!.id,
      action: 'DAILY_REPORT_REVIEWED',
      entityType: 'DailyReport',
      entityId: updated.id,
      description: `Reviewed daily report ID ${reportId}`,
      req
    });

    await createNotification({
      userId: updated.userId,
      title: 'Daily Report Reviewed',
      message: 'Your daily report has been reviewed.',
      type: 'daily_report_reviewed',
      entityType: 'DailyReport',
      entityId: updated.id
    });

    invalidateDashboardCache(req.user!.organizationId);
    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Mark report as needs correction
// @route   PATCH /api/daily-reports/:id/needs-correction
// @access  Private (SuperAdmin, Manager)
export const markNeedsCorrection = async (req: AuthRequest, res: Response) => {
  try {
    const reportId = Number(req.params.id);
    if (isNaN(reportId)) return res.status(400).json({ message: 'Invalid report ID' });
    const { managerFeedback } = req.body;

    if (!managerFeedback) {
      return res.status(400).json({ message: 'Feedback is required for corrections' });
    }

    const existing = await prisma.dailyReport.findFirst({
      where: {
        id: reportId,
        isDeleted: false,
        user: { organizationId: req.user!.organizationId }
      }
    });
    if (!existing) return res.status(404).json({ message: 'Report not found' });

    const updated = await prisma.dailyReport.update({
      where: { id: reportId },
      data: {
        status: 'Needs Correction',
        managerFeedback,
        reviewedById: req.user!.id,
        reviewedAt: new Date()
      }
    });

    await createActivityLog({
      userId: req.user!.id,
      action: 'DAILY_REPORT_NEEDS_CORRECTION',
      entityType: 'DailyReport',
      entityId: updated.id,
      description: `Marked daily report ID ${reportId} as needs correction`,
      req
    });

    await createNotification({
      userId: updated.userId,
      title: 'Daily Report Needs Correction',
      message: 'Your daily report needs correction. Please check feedback.',
      type: 'daily_report_correction',
      entityType: 'DailyReport',
      entityId: updated.id
    });

    invalidateDashboardCache(req.user!.organizationId);
    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Delete/Archive report
// @route   DELETE /api/daily-reports/:id
// @access  Private
export const deleteReport = async (req: AuthRequest, res: Response) => {
  try {
    const report = await prisma.dailyReport.findFirst({
      where: {
        id: Number(req.params.id),
        user: { organizationId: req.user!.organizationId }
      }
    });
    if (!report) return res.status(404).json({ message: 'Report not found' });
    if (!roleMatches(req.user!.role, ['SuperAdmin', 'Admin', 'OperationsManager']) &&
      report.userId !== req.user!.id) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    await prisma.dailyReport.update({ where: { id: Number(req.params.id) }, data: { isDeleted: true } });
    invalidateDashboardCache(req.user!.organizationId);
    res.json({ message: 'Report deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Bulk delete reports
// @route   DELETE /api/daily-reports/bulk
// @access  Private
export const bulkDeleteReports = async (req: AuthRequest, res: Response) => {
  try {
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'A non-empty array of report IDs is required' });
    }
    const numericIds = ids.map(Number).filter(n => !isNaN(n));
    if (numericIds.length === 0) {
      return res.status(400).json({ message: 'Valid report IDs are required' });
    }

    const whereClause: any = {
      id: { in: numericIds },
      isDeleted: false,
      user: { organizationId: req.user!.organizationId }
    };
    if (!roleMatches(req.user!.role, ['SuperAdmin', 'Admin', 'OperationsManager'])) {
      whereClause.userId = req.user!.id;
    }
    const deleted = await prisma.dailyReport.updateMany({ where: whereClause, data: { isDeleted: true } });
    invalidateDashboardCache(req.user!.organizationId);
    res.json({ message: `${deleted.count} reports deleted successfully` });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

const monthlyKeyPrefix = (organizationId: number, userId?: number) =>
  userId !== undefined
    ? `monthly_report_o${organizationId}_u${userId}_`
    : `monthly_report_o${organizationId}_u`;

const toIstMonth = (dt: Date | string) =>
  new Date(dt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7);

export const submitMonthlyReport = async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = req.user!.organizationId;
    const userId = req.user!.id;
    const month = typeof req.body?.month === 'string' ? req.body.month.trim() : '';
    const summaryCompleted =
      typeof req.body?.summaryCompleted === 'string' ? req.body.summaryCompleted.trim() : '';

    if (!/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ message: 'Valid month (YYYY-MM) is required.' });
    }
    if (!summaryCompleted) {
      return res.status(400).json({ message: 'Monthly summary of work completed is required.' });
    }

    const [y, m] = month.split('-').map(Number);
    const rangeStart = new Date(Date.UTC(y, m - 1, 1) - 24 * 60 * 60 * 1000);
    const rangeEnd = new Date(Date.UTC(y, m, 1) + 24 * 60 * 60 * 1000);

    const monthDailyReports = await prisma.dailyReport.findMany({
      where: {
        userId,
        isDeleted: false,
        reportDate: { gte: rangeStart, lte: rangeEnd },
      },
      orderBy: { reportDate: 'asc' },
    });

    const matchedDaily = monthDailyReports.filter(
      (r) => toIstMonth(r.reportDate) === month
    );

    const key = `${monthlyKeyPrefix(organizationId, userId)}${month}`;
    const existingSetting = await prisma.setting.findUnique({ where: { key } });
    let existingPayload: any = null;
    if (existingSetting?.value) {
      try {
        existingPayload = JSON.parse(existingSetting.value);
      } catch {
        existingPayload = null;
      }
    }

    const payload = {
      key,
      userId,
      organizationId,
      month,
      summaryCompleted,
      keyAchievements:
        typeof req.body?.keyAchievements === 'string' ? req.body.keyAchievements.trim() : '',
      pendingWork:
        typeof req.body?.pendingWork === 'string' ? req.body.pendingWork.trim() : '',
      blockers:
        typeof req.body?.blockers === 'string' ? req.body.blockers.trim() : '',
      nextMonthPlan:
        typeof req.body?.nextMonthPlan === 'string' ? req.body.nextMonthPlan.trim() : '',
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

    await prisma.setting.upsert({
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

    await createActivityLog({
      userId,
      action: 'MONTHLY_REPORT_SUBMITTED',
      entityType: 'DailyReport',
      description: `Submitted monthly report for ${month} (${matchedDaily.length} daily report(s) linked)`,
      req,
    });

    const admins = await prisma.user.findMany({
      where: {
        organizationId,
        isActive: true,
        role: { in: ['SuperAdmin', 'Admin', 'OperationsManager'] },
      },
      select: { id: true },
    });

    for (const admin of admins) {
      await createNotification({
        userId: admin.id,
        title: 'Monthly Report Submitted',
        message: `${req.user!.name} submitted their monthly report for ${month}`,
        type: 'daily_report_submitted',
        entityType: 'DailyReport',
      });
    }

    res.status(201).json(payload);
  } catch (error) {
    console.error('Submit Monthly Report Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const getMonthlyReports = async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = req.user!.organizationId;
    const userId = req.user!.id;
    const isMyScope = req.query.scope === 'my';
    const privileged =
      !isMyScope &&
      roleMatches(req.user!.role, ['SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead']);

    const prefix = privileged
      ? monthlyKeyPrefix(organizationId)
      : monthlyKeyPrefix(organizationId, userId);

    const rows = await prisma.setting.findMany({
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
        } catch {
          return null;
        }
      })
      .filter(Boolean) as any[];

    const monthFilter = typeof req.query.month === 'string' ? req.query.month.trim() : '';
    const filtered = monthFilter
      ? parsed.filter((item) => item.month === monthFilter)
      : parsed;

    const userIds = Array.from(new Set(filtered.map((r) => Number(r.userId)).filter(Boolean)));
    const users =
      userIds.length > 0
        ? await prisma.user.findMany({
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
  } catch (error) {
    console.error('Get Monthly Reports Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const reviewMonthlyReport = async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = req.user!.organizationId;
    const key = String(req.params.key || '').trim();
    if (!key.startsWith(monthlyKeyPrefix(organizationId))) {
      return res.status(404).json({ message: 'Monthly report not found' });
    }

    const row = await prisma.setting.findUnique({ where: { key } });
    if (!row) {
      return res.status(404).json({ message: 'Monthly report not found' });
    }

    const status = req.body?.status === 'Needs Correction' ? 'Needs Correction' : 'Reviewed';
    const managerFeedback =
      typeof req.body?.managerFeedback === 'string' ? req.body.managerFeedback.trim() : '';
    if (status === 'Needs Correction' && !managerFeedback) {
      return res.status(400).json({ message: 'Feedback is required when requesting corrections.' });
    }

    const parsed = JSON.parse(row.value);
    const updatedPayload = {
      ...parsed,
      status,
      managerFeedback: managerFeedback || parsed.managerFeedback || null,
      reviewedByName: req.user!.name,
      reviewedAt: new Date().toISOString(),
    };

    await prisma.setting.update({
      where: { key },
      data: {
        value: JSON.stringify(updatedPayload),
        updatedById: req.user!.id,
      },
    });

    await createNotification({
      userId: Number(parsed.userId),
      title: `Monthly Report ${status}`,
      message: managerFeedback
        ? `Your ${parsed.month} monthly report was marked "${status}": ${managerFeedback}`
        : `Your ${parsed.month} monthly report has been reviewed.`,
      type: status === 'Reviewed' ? 'report_reviewed' : 'report_needs_correction',
      entityType: 'DailyReport',
    });

    res.json(updatedPayload);
  } catch (error) {
    console.error('Review Monthly Report Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};
