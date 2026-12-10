import { Request, Response } from 'express';

import prisma from '../prismaClient';
import { invalidateDashboardCache } from '../utils/cache';

export const clearAllData = async (req: Request, res: Response) => {
  try {
    // We must respect foreign key constraints. 
    // Delete in this order:
    // 1. Comments, ActivityLogs, Notifications (Depend on Tasks/Users)
    // 2. TaskSubmissions (Depend on Tasks)
    // 3. DailyReports (Depend on Users/Departments)
    // 4. Tasks (Depend on Users/Departments)

    await prisma.$transaction([
      prisma.comment.deleteMany(),
      prisma.activityLog.deleteMany(),
      prisma.notification.deleteMany(),
      prisma.taskSubmission.deleteMany(),
      prisma.dailyReport.deleteMany(),
      prisma.task.deleteMany()
    ]);

    invalidateDashboardCache((req as any).user?.organizationId);
    res.status(200).json({ message: 'All system data (tasks, reports, submissions, etc.) cleared successfully.' });
  } catch (error) {
    console.error('Error clearing system data:', error);
    res.status(500).json({ message: 'Failed to clear system data', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export async function runAttendanceAndLogsFlush(options?: {
  scope?: 'all' | '30d';
  organizationId?: number;
}) {
  const scope = options?.scope === '30d' ? '30d' : 'all';
  const orgFilter = options?.organizationId ? { user: { organizationId: options.organizationId } } : {};
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [deletedAttendance, deletedLogs, deletedNotifications] = await prisma.$transaction([
    prisma.attendance.deleteMany({
      where: scope === '30d' ? { ...orgFilter, workDate: { lt: cutoff } } : orgFilter,
    }),
    prisma.activityLog.deleteMany({
      where: scope === '30d' ? { ...orgFilter, createdAt: { lt: cutoff } } : orgFilter,
    }),
    prisma.notification.deleteMany({
      where:
        scope === '30d'
          ? { ...orgFilter, createdAt: { lt: cutoff }, isRead: true }
          : { ...orgFilter, isRead: true },
    }),
  ]);

  invalidateDashboardCache(options?.organizationId);

  return {
    attendanceDeleted: deletedAttendance.count,
    logsDeleted: deletedLogs.count,
    notificationsDeleted: deletedNotifications.count,
  };
}

export const flushOldData = async (req: Request, res: Response) => {
  try {
    const scope = req.query.scope === '30d' ? '30d' : 'all';
    const organizationId = (req as any).user?.organizationId as number | undefined;
    const details = await runAttendanceAndLogsFlush({ scope, organizationId });

    res.status(200).json({
      message:
        scope === '30d'
          ? 'Records older than 1 month flushed successfully.'
          : 'Frontend attendance, activity logs, and read notifications flushed successfully.',
      details,
    });
  } catch (error) {
    console.error('Error flushing system data:', error);
    res.status(500).json({ message: 'Failed to flush data', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};
