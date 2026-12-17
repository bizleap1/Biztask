import { Response } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { AuthRequest } from '../middleware/authMiddleware';
import { createActivityLog } from '../utils/activityLogUtils';
import { createNotification } from '../utils/notificationUtils';
import { invalidateDashboardCache } from '../utils/cache';
import {
  buildClientTaskWhere,
  computeClientHealth,
  deriveServiceTags,
  doesTaskBelongToClient,
  summarizeBrandTasks,
} from '../utils/clientBrandScope';
import prisma from '../prismaClient';

const createClientSchema = z.object({
  name: z.string().min(2, 'Client name is required'),
  companyName: z.string().optional().nullable(),
  email: z.string().email('Invalid email').optional().or(z.literal('')).nullable(),
  phone: z.string().optional().nullable(),
  industry: z.string().optional().nullable(),
  status: z.enum(['Active', 'At-Risk', 'Paused', 'Churned']).default('Active'),
  accountManagerId: z.number().int().positive().optional().nullable(),
});

const updateClientSchema = createClientSchema.partial();

const contactSchema = z.object({
  name: z.string().min(2, 'Contact name is required'),
  email: z.string().email('Invalid email').optional().or(z.literal('')).nullable(),
  phone: z.string().optional().nullable(),
  designation: z.string().optional().nullable(),
  isPrimary: z.boolean().default(false),
});

export const getClientOptions = async (req: AuthRequest, res: Response) => {
  try {
    const clients = await prisma.client.findMany({
      where: { isActive: true, organizationId: req.user!.organizationId },
      select: { id: true, name: true, companyName: true },
      orderBy: { name: 'asc' },
    });
    res.json(clients);
  } catch (error) {
    console.error('Get Client Options Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const getClients = async (req: AuthRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const now = new Date();
    const next7 = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [clients, orgTasks, upcomingMeetings, openInvoices] = await Promise.all([
      prisma.client.findMany({
        where: { isActive: true, organizationId: orgId },
        include: {
          accountManager: { select: { id: true, name: true, email: true, role: true, designation: true } },
          contacts: { orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }] },
          projects: { where: { isActive: true }, select: { id: true, name: true, status: true, departmentId: true } },
          memberships: {
            where: { isRevoked: false },
            include: { user: { select: { id: true, name: true, username: true, email: true, role: true } } },
          },
          _count: { select: { projects: true, tasks: true } },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.task.findMany({
        where: { organizationId: orgId, isDeleted: false },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          deadline: true,
          category: true,
          clientId: true,
          clientName: true,
          project: { select: { id: true, clientId: true } },
          assignedTo: { select: { id: true, name: true, role: true, designation: true } },
        },
      }),
      prisma.meeting.findMany({
        where: {
          isDeleted: false,
          status: { not: 'Cancelled' },
          clientId: { not: null },
          organizer: { organizationId: orgId },
          startAt: { gte: now },
        },
        select: { id: true, clientId: true, title: true, startAt: true, locationLink: true, status: true },
        orderBy: { startAt: 'asc' },
      }),
      prisma.invoice.findMany({
        where: {
          client: { organizationId: orgId },
          status: { in: ['Issued', 'PartiallyPaid', 'Overdue'] },
        },
        select: { clientId: true, totalAmount: true, amountPaid: true },
      }),
    ]);

    const meetingsByClient = new Map<number, typeof upcomingMeetings>();
    for (const m of upcomingMeetings) {
      if (!m.clientId) continue;
      const list = meetingsByClient.get(m.clientId) || [];
      list.push(m);
      meetingsByClient.set(m.clientId, list);
    }

    const outstandingByClient = new Map<number, number>();
    for (const inv of openInvoices) {
      const due = Math.max(0, Number(inv.totalAmount || 0) - Number(inv.amountPaid || 0));
      outstandingByClient.set(inv.clientId, (outstandingByClient.get(inv.clientId) || 0) + due);
    }

    const enriched = clients.map((client) => {
      const brandTasks = orgTasks.filter((t) => doesTaskBelongToClient(t, client));
      const { assignedTeam, ...taskStats } = summarizeBrandTasks(brandTasks, now);
      const clientMeetings = meetingsByClient.get(client.id) || [];
      const nextMeeting = clientMeetings[0] || null;
      const meetingsNext7Days = clientMeetings.filter((m) => new Date(m.startAt) <= next7).length;
      const onboardingTask = brandTasks.find(
        (t) =>
          t.category === 'Social Media Onboarding' ||
          t.title.toLowerCase().includes('social media onboarding')
      );

      return {
        ...client,
        serviceTags: deriveServiceTags(client.industry, client.projects),
        taskStats,
        healthStatus: computeClientHealth(client.status, taskStats.overdueCount),
        assignedTeam,
        nextMeeting,
        meetingsNext7Days,
        outstandingAmount: outstandingByClient.get(client.id) || 0,
        socialOnboarding: onboardingTask
          ? {
              taskId: onboardingTask.id,
              status: onboardingTask.status,
              deadline: onboardingTask.deadline,
              assignee: onboardingTask.assignedTo || null,
            }
          : null,
      };
    });

    res.json(enriched);
  } catch (error) {
    console.error('Get Clients Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const getClientById = async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: 'Invalid client ID' });

    const client = await prisma.client.findFirst({
      where: { id, isActive: true, organizationId: req.user!.organizationId },
      include: {
        accountManager: { select: { id: true, name: true, email: true, role: true, designation: true } },
        contacts: { orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }] },
        projects: {
          where: { isActive: true },
          include: { department: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'desc' },
        },
        memberships: {
          where: { isRevoked: false },
          include: { user: { select: { id: true, name: true, username: true, email: true, role: true } } },
        },
      },
    });

    if (!client) return res.status(404).json({ message: 'Client not found' });

    const now = new Date();
    const [brandTasks, meetings, invoices] = await Promise.all([
      prisma.task.findMany({
        where: {
          organizationId: req.user!.organizationId,
          ...buildClientTaskWhere([client]),
        },
        include: {
          assignedTo: { select: { id: true, name: true, role: true, designation: true } },
          assignedBy: { select: { id: true, name: true } },
          project: { select: { id: true, name: true } },
          department: { select: { id: true, name: true } },
        },
        orderBy: [{ deadline: 'asc' }, { createdAt: 'desc' }],
      }),
      prisma.meeting.findMany({
        where: {
          clientId: id,
          isDeleted: false,
          organizer: { organizationId: req.user!.organizationId },
        },
        include: {
          organizer: { select: { id: true, name: true } },
          attendees: { include: { user: { select: { id: true, name: true } } } },
        },
        orderBy: { startAt: 'asc' },
      }),
      prisma.invoice.findMany({
        where: { clientId: id },
        select: {
          id: true,
          invoiceNumber: true,
          status: true,
          totalAmount: true,
          amountPaid: true,
          dueDate: true,
          issueDate: true,
        },
        orderBy: { dueDate: 'desc' },
      }),
    ]);

    const { assignedTeam, ...taskStats } = summarizeBrandTasks(brandTasks, now);
    const activeMeetings = meetings.filter((m) => m.status !== 'Cancelled');
    const nextMeeting = activeMeetings.find((m) => new Date(m.startAt) >= now) || null;
    const meetingsHeldCount = activeMeetings.filter(
      (m) => m.status === 'Completed' || new Date(m.startAt) < now
    ).length;

    const outstandingAmount = invoices
      .filter((inv) => ['Issued', 'PartiallyPaid', 'Overdue'].includes(inv.status))
      .reduce((sum, inv) => sum + Math.max(0, Number(inv.totalAmount || 0) - Number(inv.amountPaid || 0)), 0);

    const onboardingTask = brandTasks.find(
      (t) =>
        t.category === 'Social Media Onboarding' ||
        t.title.toLowerCase().includes('social media onboarding')
    );

    res.json({
      ...client,
      serviceTags: deriveServiceTags(client.industry, client.projects),
      brandTasks,
      taskStats,
      healthStatus: computeClientHealth(client.status, taskStats.overdueCount),
      assignedTeam,
      meetings,
      nextMeeting,
      meetingsHeldCount,
      invoices,
      outstandingAmount,
      socialOnboarding: onboardingTask
        ? {
            taskId: onboardingTask.id,
            title: onboardingTask.title,
            status: onboardingTask.status,
            deadline: onboardingTask.deadline,
            assignee: onboardingTask.assignedTo || null,
            createdAt: onboardingTask.createdAt,
          }
        : null,
    });
  } catch (error) {
    console.error('Get Client Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const createClient = async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createClientSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
    }
    const data = parsed.data;
    if (data.accountManagerId) {
      const manager = await prisma.user.findFirst({
        where: {
          id: data.accountManagerId,
          organizationId: req.user!.organizationId,
          isActive: true
        },
        select: { id: true }
      });
      if (!manager) return res.status(400).json({ message: 'Account manager must belong to your organization' });
    }

    const client = await prisma.client.create({
      data: {
        name: data.name,
        organizationId: req.user!.organizationId,
        companyName: data.companyName ?? null,
        email: data.email || null,
        phone: data.phone ?? null,
        industry: data.industry ?? null,
        status: data.status,
        accountManagerId: data.accountManagerId ?? null,
      },
      include: {
        accountManager: { select: { id: true, name: true, email: true } },
        contacts: true,
        projects: true,
      },
    });

    await createActivityLog({
      userId: req.user!.id,
      action: 'CLIENT_CREATED',
      entityType: 'Client',
      entityId: client.id,
      description: `Created client: ${client.name}`,
      req,
    });

    res.status(201).json(client);
  } catch (error) {
    console.error('Create Client Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const updateClient = async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: 'Invalid client ID' });

    const parsed = updateClientSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const existing = await prisma.client.findFirst({
      where: { id, isActive: true, organizationId: req.user!.organizationId }
    });
    if (!existing) return res.status(404).json({ message: 'Client not found' });

    const data = parsed.data;
    if (data.accountManagerId) {
      const manager = await prisma.user.findFirst({
        where: {
          id: data.accountManagerId,
          organizationId: req.user!.organizationId,
          isActive: true
        },
        select: { id: true }
      });
      if (!manager) return res.status(400).json({ message: 'Account manager must belong to your organization' });
    }
    const updated = await prisma.client.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.companyName !== undefined && { companyName: data.companyName }),
        ...(data.email !== undefined && { email: data.email || null }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.industry !== undefined && { industry: data.industry }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.accountManagerId !== undefined && { accountManagerId: data.accountManagerId }),
      },
      include: {
        accountManager: { select: { id: true, name: true, email: true } },
        contacts: true,
        projects: { where: { isActive: true } },
      },
    });

    await createActivityLog({
      userId: req.user!.id,
      action: 'CLIENT_UPDATED',
      entityType: 'Client',
      entityId: id,
      description: `Updated client: ${updated.name}`,
      req,
    });

    res.json(updated);
  } catch (error) {
    console.error('Update Client Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const deleteClient = async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: 'Invalid client ID' });

    const existing = await prisma.client.findFirst({
      where: { id, isActive: true, organizationId: req.user!.organizationId }
    });
    if (!existing) return res.status(404).json({ message: 'Client not found' });

    await prisma.client.update({ where: { id }, data: { isActive: false } });

    await createActivityLog({
      userId: req.user!.id,
      action: 'CLIENT_DELETED',
      entityType: 'Client',
      entityId: id,
      description: `Archived client: ${existing.name}`,
      req,
    });

    res.json({ message: 'Client archived successfully' });
  } catch (error) {
    console.error('Delete Client Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const addClientContact = async (req: AuthRequest, res: Response) => {
  try {
    const clientId = Number(req.params.id);
    if (isNaN(clientId)) return res.status(400).json({ message: 'Invalid client ID' });

    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const client = await prisma.client.findFirst({
      where: { id: clientId, isActive: true, organizationId: req.user!.organizationId }
    });
    if (!client) return res.status(404).json({ message: 'Client not found' });

    const contact = await prisma.$transaction(async (tx) => {
      if (parsed.data.isPrimary) {
        await tx.clientContact.updateMany({ where: { clientId }, data: { isPrimary: false } });
      }
      return tx.clientContact.create({
        data: {
          clientId,
          name: parsed.data.name,
          email: parsed.data.email || null,
          phone: parsed.data.phone ?? null,
          designation: parsed.data.designation ?? null,
          isPrimary: parsed.data.isPrimary,
        },
      });
    });

    res.status(201).json(contact);
  } catch (error) {
    console.error('Add Client Contact Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const deleteClientContact = async (req: AuthRequest, res: Response) => {
  try {
    const clientId = Number(req.params.id);
    const contactId = Number(req.params.contactId);
    if (isNaN(clientId) || isNaN(contactId)) {
      return res.status(400).json({ message: 'Invalid ID' });
    }

    const existing = await prisma.clientContact.findFirst({ where: { id: contactId, clientId } });
    if (!existing) return res.status(404).json({ message: 'Contact not found' });

    await prisma.clientContact.delete({ where: { id: contactId } });
    res.json({ message: 'Contact removed successfully' });
  } catch (error) {
    console.error('Delete Client Contact Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const getClientMemberships = async (req: AuthRequest, res: Response) => {
  try {
    const clientId = Number(req.params.id);
    const memberships = await prisma.clientMembership.findMany({
      where: { clientId, client: { organizationId: req.user!.organizationId } },
      include: { user: { select: { id: true, name: true, username: true, email: true, role: true, isActive: true } } },
      orderBy: { createdAt: 'desc' }
    });
    res.json(memberships);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const addClientMembership = async (req: AuthRequest, res: Response) => {
  try {
    const clientId = Number(req.params.id);
    if (!Number.isInteger(clientId)) {
      return res.status(400).json({ message: 'Valid client ID is required' });
    }

    const client = await prisma.client.findFirst({
      where: { id: clientId, isActive: true, organizationId: req.user!.organizationId }
    });
    if (!client) return res.status(404).json({ message: 'Client not found' });

    const workspaceRole = req.body.role === 'Owner' ? 'Owner' : 'Member';

    // Mode 1: Direct client portal credentials creation (username + password)
    if (!req.body.userId && (req.body.username || req.body.password)) {
      const rawUsername = typeof req.body.username === 'string' ? req.body.username : '';
      const rawPassword = typeof req.body.password === 'string' ? req.body.password : '';
      const cleanUsername = rawUsername
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '.')
        .replace(/^\.+|\.+$/g, '');
      if (cleanUsername.length < 3) {
        return res.status(400).json({ message: 'Username must be at least 3 characters (letters, numbers, ., _, -)' });
      }
      if (rawPassword.length < 6) {
        return res.status(400).json({ message: 'Password must be at least 6 characters' });
      }

      const cleanEmail = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const cleanName =
        typeof req.body.name === 'string' && req.body.name.trim()
          ? req.body.name.trim()
          : client.name || client.companyName || cleanUsername;

      const existingByUsername = await prisma.user.findFirst({
        where: { username: { equals: cleanUsername, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existingByUsername) {
        return res.status(400).json({ message: 'Username is already taken' });
      }

      if (cleanEmail) {
        const existingByEmail = await prisma.user.findFirst({
          where: { email: { equals: cleanEmail, mode: 'insensitive' } },
          select: { id: true },
        });
        if (existingByEmail) {
          return res.status(400).json({ message: 'A user with this email already exists' });
        }
      }

      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(rawPassword, salt);

      const result = await prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
          data: {
            name: cleanName,
            username: cleanUsername,
            email: cleanEmail || null,
            password: hashedPassword,
            role: 'ClientUser',
            organizationId: req.user!.organizationId,
            mustChangePassword: false,
            isActive: true,
          },
          select: { id: true, name: true, username: true, email: true, role: true },
        });
        const membership = await tx.clientMembership.create({
          data: {
            clientId,
            userId: newUser.id,
            role: workspaceRole,
          },
          include: {
            user: { select: { id: true, name: true, username: true, email: true, role: true } },
          },
        });
        return membership;
      });

      invalidateDashboardCache(req.user!.organizationId);
      await createActivityLog({
        userId: req.user!.id,
        action: 'CLIENT_MEMBERSHIP_ADDED',
        entityType: 'Client',
        entityId: clientId,
        description: `Created client portal login (@${cleanUsername}) for ${client.companyName || client.name}`,
        req,
      });

      return res.status(201).json(result);
    }

    // Mode 2: Link an existing user ID
    const userId = Number(req.body.userId);
    if (!Number.isInteger(userId)) {
      return res.status(400).json({ message: 'Valid user ID or username & password are required' });
    }
    const user = await prisma.user.findFirst({
      where: { id: userId, isActive: true, organizationId: req.user!.organizationId }
    });
    if (!user) return res.status(404).json({ message: 'Active user not found' });
    const membership = await prisma.clientMembership.upsert({
      where: { clientId_userId: { clientId, userId } },
      update: { isRevoked: false, revokedAt: null, role: workspaceRole },
      create: { clientId, userId, role: workspaceRole }
    });
    await createActivityLog({
      userId: req.user!.id,
      action: 'CLIENT_MEMBERSHIP_ADDED',
      entityType: 'Client',
      entityId: clientId,
      description: `Granted client workspace access to user ID ${userId}`,
      req
    });
    res.status(201).json(membership);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const revokeClientMembership = async (req: AuthRequest, res: Response) => {
  try {
    const clientId = Number(req.params.id);
    const userId = Number(req.params.userId);
    const membership = await prisma.clientMembership.findFirst({
      where: {
        clientId,
        userId,
        client: { organizationId: req.user!.organizationId }
      }
    });
    if (!membership) return res.status(404).json({ message: 'Client membership not found' });
    if (membership.isRevoked) return res.status(409).json({ message: 'Client membership already revoked' });
    await prisma.$transaction([
      prisma.clientMembership.update({
        where: { clientId_userId: { clientId, userId } },
        data: { isRevoked: true, revokedAt: new Date() }
      }),
      prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } })
    ]);
    await createActivityLog({
      userId: req.user!.id,
      action: 'CLIENT_MEMBERSHIP_REVOKED',
      entityType: 'Client',
      entityId: clientId,
      description: `Revoked client workspace access for user ID ${userId}`,
      req
    });
    res.json({ message: 'Client membership revoked successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const startSocialOnboarding = async (req: AuthRequest, res: Response) => {
  try {
    const clientId = Number(req.params.id);
    const smmId = Number(req.body.socialMediaManagerId);
    const deadlineHours = Number(req.body.deadlineHours || 48);
    if (!Number.isInteger(clientId) || !Number.isInteger(smmId)) {
      return res.status(400).json({ message: 'Client ID and Social Media Manager are required' });
    }

    const [client, smm, departments] = await Promise.all([
      prisma.client.findFirst({
        where: { id: clientId, isActive: true, organizationId: req.user!.organizationId },
        select: { id: true, name: true, companyName: true },
      }),
      prisma.user.findFirst({
        where: { id: smmId, isActive: true, organizationId: req.user!.organizationId },
        select: { id: true, name: true, departmentId: true },
      }),
      prisma.department.findMany({
        where: { organizationId: req.user!.organizationId },
        select: { id: true, name: true },
      }),
    ]);

    if (!client) return res.status(404).json({ message: 'Client not found' });
    if (!smm) return res.status(404).json({ message: 'Selected social media manager not found' });

    const mediaDept =
      departments.find((d) => d.name.toLowerCase().includes('media')) ||
      departments.find((d) => d.id === smm.departmentId) ||
      departments[0];
    if (!mediaDept) {
      return res.status(400).json({ message: 'No department configured in organization' });
    }

    const dueAt = req.body.deadline
      ? new Date(req.body.deadline)
      : new Date(Date.now() + Math.max(1, deadlineHours) * 60 * 60 * 1000);
    if (Number.isNaN(dueAt.getTime())) {
      return res.status(400).json({ message: 'Invalid onboarding deadline' });
    }

    const brandTitle = client.companyName || client.name;
    const notes = typeof req.body.notes === 'string' && req.body.notes.trim()
      ? req.body.notes.trim()
      : `Complete social media onboarding, credentials setup, and initial content alignment for ${brandTitle}.`;

    const task = await prisma.task.create({
      data: {
        title: `Social Media Onboarding — ${brandTitle}`,
        organizationId: req.user!.organizationId,
        description: notes,
        category: 'Social Media Onboarding',
        priority: 'High',
        status: 'Pending',
        deadline: dueAt,
        proofRequired: true,
        departmentId: mediaDept.id,
        assignedToId: smm.id,
        assignedById: req.user!.id,
        clientId: client.id,
        clientName: client.name,
        clientVisible: true,
      },
      include: {
        assignedTo: { select: { id: true, name: true, role: true, designation: true } },
      },
    });

    invalidateDashboardCache(req.user!.organizationId);

    void createNotification({
      userId: smm.id,
      title: 'Social Media Onboarding Assigned',
      message: `You were assigned social media onboarding for ${brandTitle}.`,
      type: 'task_assigned',
      entityType: 'Task',
      entityId: task.id,
    });

    await createActivityLog({
      userId: req.user!.id,
      action: 'SOCIAL_ONBOARDING_STARTED',
      entityType: 'Client',
      entityId: client.id,
      description: `Started social media onboarding for ${brandTitle} with ${smm.name}`,
      req,
    });

    res.status(201).json(task);
  } catch (error) {
    console.error('Start Social Onboarding Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};
