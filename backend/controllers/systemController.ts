import { Request, Response } from 'express';

import prisma from '../prismaClient';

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

    res.status(200).json({ message: 'All system data (tasks, reports, submissions, etc.) cleared successfully.' });
  } catch (error) {
    console.error('Error clearing system data:', error);
    res.status(500).json({ message: 'Failed to clear system data', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const flushOldData = async (req: Request, res: Response) => {
  try {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [deletedLogs, deletedNotifications] = await prisma.$transaction([
      prisma.activityLog.deleteMany({
        where: { createdAt: { lt: thirtyDaysAgo } }
      }),
      prisma.notification.deleteMany({
        where: { createdAt: { lt: thirtyDaysAgo }, isRead: true }
      })
    ]);

    res.status(200).json({ 
      message: 'Old system data flushed successfully.',
      details: {
        logsDeleted: deletedLogs.count,
        notificationsDeleted: deletedNotifications.count
      }
    });
  } catch (error) {
    console.error('Error flushing old data:', error);
    res.status(500).json({ message: 'Failed to flush old data', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};
