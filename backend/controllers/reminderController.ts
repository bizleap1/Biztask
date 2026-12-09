import { Response } from 'express';
import { AuthRequest } from '../middleware/authMiddleware';
import prisma from '../prismaClient';
import { normalizeRole } from '../utils/rbac';
import { normalizeWhatsAppNumber } from '../utils/contactUtils';

export type ReminderCategory =
  | 'overdue_task'
  | 'upcoming_task'
  | 'missing_daily_report'
  | 'pending_review'
  | 'report_correction';

export type ReminderSeverity = 'high' | 'medium' | 'low';

export interface ReminderTemplate {
  key: ReminderCategory;
  label: string;
  emailSubject: string;
  emailBody: string;
  whatsappText: string;
}

export const REMINDER_TEMPLATES: Record<ReminderCategory, ReminderTemplate> = {
  overdue_task: {
    key: 'overdue_task',
    label: 'Overdue Task Follow-up',
    emailSubject: 'Action Required: Overdue Task - {{taskTitle}}',
    emailBody:
      'Hi {{name}},\n\nThis is a reminder that the task "{{taskTitle}}" was due on {{dueDate}} and is currently overdue. Please update its status or submit your work as soon as possible.\n\nThanks,\nBizLeap Team',
    whatsappText:
      'Hi {{name}}, reminder: your task "{{taskTitle}}" was due on {{dueDate}} and is overdue. Please update or submit it on BizLeap ASAP.',
  },
  upcoming_task: {
    key: 'upcoming_task',
    label: 'Upcoming Deadline Reminder',
    emailSubject: 'Upcoming Deadline: {{taskTitle}}',
    emailBody:
      'Hi {{name}},\n\nJust a quick heads-up that the task "{{taskTitle}}" is due on {{dueDate}}. Let us know if you have any blockers.\n\nBest,\nBizLeap Team',
    whatsappText:
      'Hi {{name}}, friendly reminder that "{{taskTitle}}" is due on {{dueDate}}. Please reach out if you have any blockers.',
  },
  missing_daily_report: {
    key: 'missing_daily_report',
    label: 'Missing Daily Report',
    emailSubject: 'Daily Report Reminder for Today',
    emailBody:
      'Hi {{name}},\n\nWe noticed you have not submitted your Daily Report for today yet. Please log your completed work and tomorrow\'s plan on BizLeap before end of day.\n\nThanks,\nBizLeap Team',
    whatsappText:
      'Hi {{name}}, please remember to submit your Daily Report for today on BizLeap before signing off.',
  },
  pending_review: {
    key: 'pending_review',
    label: 'Pending Submission Review',
    emailSubject: 'Submission Ready for Review: {{taskTitle}}',
    emailBody:
      'Hi {{name}},\n\nA task submission for "{{taskTitle}}" is waiting for your review on BizLeap.\n\nThanks,\nBizLeap Team',
    whatsappText:
      'Hi {{name}}, a submission for "{{taskTitle}}" is pending review on BizLeap.',
  },
  report_correction: {
    key: 'report_correction',
    label: 'Daily Report Needs Correction',
    emailSubject: 'Daily Report Needs Correction',
    emailBody:
      'Hi {{name}},\n\nYour Daily Report has been marked as "Needs Correction". Please review the feedback and update your report on BizLeap.\n\nThanks,\nBizLeap Team',
    whatsappText:
      'Hi {{name}}, your Daily Report on BizLeap needs a correction. Please check the feedback and resubmit.',
  },
};

const renderTemplateString = (
  template: string,
  variables: Record<string, string | undefined>
): string => {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => variables[key] ?? '');
};

    const sanitizePhone = (rawPhone: string): string => {
      return normalizeWhatsAppNumber(rawPhone) || rawPhone.replace(/[^\d]/g, '');
    };

const isManagerOrLead = (role: string): boolean => {
  const normalized = normalizeRole(role);
  return ['SuperAdmin', 'Admin', 'OperationsManager', 'TeamLead'].includes(normalized);
};

export const getUnifiedReminders = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const role = req.user!.role;
    const privileged = isManagerOrLead(role);
    const { category, severity } = req.query;

    const now = new Date();
    const next48h = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const endOfToday = new Date(startOfToday);
    endOfToday.setUTCDate(endOfToday.getUTCDate() + 1);

    const organizationId = req.user!.organizationId;

    const taskWhere = {
      isDeleted: false,
      organizationId,
      status: { notIn: ['Approved', 'Completed'] },
      deadline: { lte: next48h },
      ...(privileged ? {} : { assignedToId: userId }),
    };

    const staffWhere = privileged
      ? {
          isActive: true,
          organizationId,
          role: { in: ['Employee', 'DevEmployee', 'MediaEmployee', 'SocialMediaManager', 'TeamLead'] },
        }
      : { id: userId, isActive: true, organizationId };

    const correctionWhere = {
      isDeleted: false,
      status: 'Needs Correction',
      user: { organizationId },
      ...(privileged ? {} : { userId }),
    };

    const [tasks, staffUsers, todayReports, pendingSubmissions, correctionReports] =
      await Promise.all([
        prisma.task.findMany({
          where: taskWhere,
          include: {
            assignedTo: {
              select: { id: true, name: true, username: true, email: true, phone: true, whatsappNumber: true },
            },
            department: { select: { name: true } },
          },
          orderBy: { deadline: 'asc' },
          take: 50,
        }),
        prisma.user.findMany({
          where: staffWhere,
          select: { id: true, name: true, username: true, email: true, phone: true, whatsappNumber: true },
        }),
        prisma.dailyReport.findMany({
          where: {
            isDeleted: false,
            reportDate: { gte: startOfToday, lt: endOfToday },
            user: { organizationId },
            ...(privileged ? {} : { userId }),
          },
          select: { userId: true },
        }),
        privileged
          ? prisma.taskSubmission.findMany({
              where: {
                isDeleted: false,
                reviewStatus: 'Pending Review',
                task: { isDeleted: false, organizationId },
              },
              include: {
                user: {
                  select: { id: true, name: true, username: true, email: true, phone: true, whatsappNumber: true },
                },
                task: { select: { id: true, title: true } },
              },
              orderBy: { submittedAt: 'asc' },
              take: 25,
            })
          : Promise.resolve([]),
        prisma.dailyReport.findMany({
          where: correctionWhere,
          include: {
            user: {
              select: { id: true, name: true, username: true, email: true, phone: true, whatsappNumber: true },
            },
          },
          orderBy: { reportDate: 'desc' },
          take: 25,
        }),
      ]);

    const reminders: Array<{
      id: string;
      category: ReminderCategory;
      severity: ReminderSeverity;
      title: string;
      description: string;
      dueAt: string | null;
      targetUser: {
        id: number;
        name: string;
        username: string | null;
        email: string | null;
        phone: string | null;
        whatsappNumber: string | null;
      } | null;
      actionUrl: string;
    }> = [];

    for (const task of tasks) {
      const isOverdue = new Date(task.deadline) < now;
      reminders.push({
        id: `task-${task.id}`,
        category: isOverdue ? 'overdue_task' : 'upcoming_task',
        severity: isOverdue ? 'high' : 'medium',
        title: task.title,
        description: isOverdue
          ? `Overdue in ${task.department?.name ?? 'General'} — assigned to ${task.assignedTo?.name ?? 'Unassigned'}`
          : `Due soon in ${task.department?.name ?? 'General'} — assigned to ${task.assignedTo?.name ?? 'Unassigned'}`,
        dueAt: new Date(task.deadline).toISOString(),
        targetUser: task.assignedTo ?? null,
        actionUrl: `/tasks/${task.id}`,
      });
    }

    const submittedUserIds = new Set(todayReports.map((r) => r.userId));
    for (const staff of staffUsers) {
      if (!submittedUserIds.has(staff.id)) {
        reminders.push({
          id: `missing-report-${staff.id}`,
          category: 'missing_daily_report',
          severity: 'medium',
          title: `Missing Daily Report: ${staff.name}`,
          description: `${staff.name} has not submitted today's daily report yet.`,
          dueAt: endOfToday.toISOString(),
          targetUser: staff,
          actionUrl: privileged ? '/daily-reports' : '/my-daily-reports',
        });
      }
    }

    for (const sub of pendingSubmissions) {
      reminders.push({
        id: `submission-${sub.id}`,
        category: 'pending_review',
        severity: 'medium',
        title: `Pending Review: ${sub.task.title}`,
        description: `Submitted by ${sub.user.name} and awaiting manager review.`,
        dueAt: new Date(sub.submittedAt).toISOString(),
        targetUser: sub.user,
        actionUrl: '/review-submissions',
      });
    }

    for (const report of correctionReports) {
      reminders.push({
        id: `report-correction-${report.id}`,
        category: 'report_correction',
        severity: 'high',
        title: `Report Needs Correction: ${report.user.name}`,
        description: report.managerFeedback
          ? `Feedback: ${report.managerFeedback}`
          : 'Daily report marked as Needs Correction.',
        dueAt: new Date(report.reportDate).toISOString(),
        targetUser: report.user,
        actionUrl: privileged ? '/daily-reports' : '/my-daily-reports',
      });
    }

    const filtered = reminders.filter((item) => {
      if (category && item.category !== String(category)) return false;
      if (severity && item.severity !== String(severity)) return false;
      return true;
    });

    const summary = {
      total: filtered.length,
      high: filtered.filter((r) => r.severity === 'high').length,
      medium: filtered.filter((r) => r.severity === 'medium').length,
      low: filtered.filter((r) => r.severity === 'low').length,
    };

    res.json({ reminders: filtered, summary });
  } catch (error) {
    console.error('Get Unified Reminders Error:', error);
    res.status(500).json({ message: 'Failed to load reminders' });
  }
};

export const getReminderTemplates = (_req: AuthRequest, res: Response): void => {
  res.json({ templates: Object.values(REMINDER_TEMPLATES) });
};

export const getReminderContacts = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const privileged = isManagerOrLead(req.user!.role);
    const whereClause: any = {
      organizationId: req.user!.organizationId,
      isActive: true,
    };

    if (privileged) {
      whereClause.role = { notIn: ['ClientUser', 'Viewer'] };
      whereClause.id = { not: req.user!.id };
    } else {
      whereClause.id = req.user!.id;
    }

    const contacts = await prisma.user.findMany({
      where: whereClause,
      select: {
        id: true,
        name: true,
        username: true,
        role: true,
        designation: true,
        email: true,
        phone: true,
        whatsappNumber: true,
      },
      orderBy: { name: 'asc' },
    });

    res.json({ contacts });
  } catch (error) {
    console.error('Get Reminder Contacts Error:', error);
    res.status(500).json({ message: 'Failed to load contacts' });
  }
};

export const buildWhatsAppLink = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { phone, targetUserId, username, templateKey, variables = {}, customMessage } = req.body as {
      phone?: string;
      targetUserId?: number;
      username?: string;
      templateKey?: ReminderCategory;
      variables?: Record<string, string | undefined>;
      customMessage?: string;
    };

    let resolvedPhone = phone?.trim() || '';
    if (!resolvedPhone && (targetUserId || username)) {
      const target = await prisma.user.findFirst({
        where: {
          organizationId: req.user!.organizationId,
          ...(targetUserId ? { id: Number(targetUserId) } : { username: { equals: String(username).trim(), mode: 'insensitive' } }),
        },
        select: { name: true, whatsappNumber: true, phone: true },
      });
      if (!target) {
        res.status(404).json({ message: 'Target employee not found' });
        return;
      }
      resolvedPhone = target.whatsappNumber || target.phone || '';
      if (!resolvedPhone) {
        res.status(400).json({
          message: `${target.name} has not added their WhatsApp number yet. Ask them to add it in Settings.`,
        });
        return;
      }
    }

    if (!resolvedPhone || !sanitizePhone(resolvedPhone)) {
      res.status(400).json({ message: 'A valid phone number is required for WhatsApp' });
      return;
    }

    const digits = sanitizePhone(resolvedPhone);
    const template = templateKey ? REMINDER_TEMPLATES[templateKey] : undefined;
    const message =
      customMessage?.trim() ||
      (template ? renderTemplateString(template.whatsappText, variables) : '');

    if (!message) {
      res.status(400).json({ message: 'A message or valid templateKey is required' });
      return;
    }

    const url = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;

    res.json({ url, phone: digits, message });
  } catch (error) {
    console.error('Build WhatsApp Link Error:', error);
    res.status(500).json({ message: 'Failed to generate WhatsApp link' });
  }
};

export const buildEmailDraft = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { to, targetUserId, username, templateKey, variables = {}, subject: customSubject, body: customBody } =
      req.body as {
        to?: string;
        targetUserId?: number;
        username?: string;
        templateKey?: ReminderCategory;
        variables?: Record<string, string | undefined>;
        subject?: string;
        body?: string;
      };

    let resolvedTo = to?.trim() || '';
    if (!resolvedTo && (targetUserId || username)) {
      const target = await prisma.user.findFirst({
        where: {
          organizationId: req.user!.organizationId,
          ...(targetUserId ? { id: Number(targetUserId) } : { username: { equals: String(username).trim(), mode: 'insensitive' } }),
        },
        select: { name: true, email: true },
      });
      if (!target) {
        res.status(404).json({ message: 'Target employee not found' });
        return;
      }
      resolvedTo = target.email || '';
      if (!resolvedTo) {
        res.status(400).json({
          message: `${target.name} has not added their email address yet. Ask them to add it in Settings.`,
        });
        return;
      }
    }

    if (!resolvedTo || !resolvedTo.includes('@')) {
      res.status(400).json({ message: 'A valid recipient email address is required' });
      return;
    }

    const template = templateKey ? REMINDER_TEMPLATES[templateKey] : undefined;
    const subject =
      customSubject?.trim() ||
      (template ? renderTemplateString(template.emailSubject, variables) : '');
    const body =
      customBody?.trim() ||
      (template ? renderTemplateString(template.emailBody, variables) : '');

    if (!subject || !body) {
      res.status(400).json({ message: 'Subject and body (or valid templateKey) are required' });
      return;
    }

    const mailtoUrl = `mailto:${encodeURIComponent(resolvedTo)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(resolvedTo)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    res.json({ to: resolvedTo, subject, body, mailtoUrl, gmailComposeUrl });
  } catch (error) {
    console.error('Build Email Draft Error:', error);
    res.status(500).json({ message: 'Failed to generate email draft' });
  }
};
