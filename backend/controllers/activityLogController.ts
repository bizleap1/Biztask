import { Response } from 'express';
import { AuthRequest } from '../middleware/authMiddleware';
import { roleMatches } from '../utils/rbac';
import { LOGIN_ACTIVITY_ACTIONS } from '../utils/activityLogUtils';

import prisma from '../prismaClient';

// @desc    Get activity logs (Login records only)
// @route   GET /api/activity-logs
// @access  Private/SuperAdmin, Manager
export const getActivityLogs = async (req: AuthRequest, res: Response) => {
  try {
    const { userId, startDate, endDate, search, page = '1', limit = '20' } = req.query;

    let whereClause: any = {
      isDeleted: false,
      action: { in: LOGIN_ACTIVITY_ACTIONS },
      user: { organizationId: req.user!.organizationId }
    };

    if (userId) whereClause.userId = Number(userId);

    if (search) {
      const term = String(search).trim();
      whereClause.OR = [
        { user: { name: { contains: term, mode: 'insensitive' } } },
        { user: { username: { contains: term, mode: 'insensitive' } } },
      ];
    }

    if (startDate || endDate) {
      whereClause.createdAt = {};
      if (startDate) whereClause.createdAt.gte = new Date(startDate as string);
      if (endDate) {
        const end = new Date(endDate as string);
        end.setHours(23, 59, 59, 999);
        whereClause.createdAt.lte = end;
      }
    } else {
      // Automatically keep frontend login activity logs scoped to the active 30-day window
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      whereClause.createdAt = { gte: thirtyDaysAgo };
    }

    const pageNumber = parseInt(page as string, 10);
    const limitNumber = parseInt(limit as string, 10);
    const skip = (pageNumber - 1) * limitNumber;

    const [logs, total] = await Promise.all([
      prisma.activityLog.findMany({
        where: whereClause,
        select: {
          id: true,
          userId: true,
          createdAt: true,
          user: { select: { id: true, name: true, username: true, role: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNumber
      }),
      prisma.activityLog.count({ where: whereClause })
    ]);

    res.json({
      logs,
      total,
      page: pageNumber,
      pages: Math.ceil(total / limitNumber)
    });
  } catch (error) {
    console.error('Get Activity Logs Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Get my activity logs
// @route   GET /api/activity-logs/my
// @access  Private
export const getMyActivityLogs = async (req: AuthRequest, res: Response) => {
  try {
    const logs = await prisma.activityLog.findMany({
      where: {
        userId: req.user!.id,
        isDeleted: false,
        action: { in: LOGIN_ACTIVITY_ACTIONS },
      },
      select: {
        id: true,
        userId: true,
        createdAt: true,
        user: { select: { id: true, name: true, username: true, role: true } }
      },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    res.json(logs);
  } catch (error) {
    console.error('Get My Activity Logs Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Delete activity log
// @route   DELETE /api/activity-logs/:id
// @access  Private
export const deleteActivityLog = async (req: AuthRequest, res: Response) => {
  try {
    const log = await prisma.activityLog.findFirst({
      where: {
        id: Number(req.params.id),
        user: { organizationId: req.user!.organizationId }
      }
    });
    if (!log) return res.status(404).json({ message: 'Log not found' });
    if (!roleMatches(req.user!.role, ['SuperAdmin', 'Admin', 'OperationsManager']) &&
      log.userId !== req.user!.id) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    await prisma.activityLog.update({ where: { id: Number(req.params.id) }, data: { isDeleted: true } });
    res.json({ message: 'Activity log deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

// @desc    Bulk delete activity logs
// @route   DELETE /api/activity-logs/bulk
// @access  Private
export const bulkDeleteActivityLogs = async (req: AuthRequest, res: Response) => {
  try {
    const { ids } = req.body;
    let whereClause: any = { user: { organizationId: req.user!.organizationId } };
    if (ids && Array.isArray(ids) && ids.length > 0) {
      whereClause.id = { in: ids };
    }
    if (!roleMatches(req.user!.role, ['SuperAdmin', 'Admin', 'OperationsManager'])) {
      whereClause.userId = req.user!.id;
    }
    const deleted = await prisma.activityLog.updateMany({ where: whereClause, data: { isDeleted: true } });
    res.json({ message: `${deleted.count} logs deleted successfully` });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};
