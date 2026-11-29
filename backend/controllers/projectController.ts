import { Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/authMiddleware';
import { createActivityLog } from '../utils/activityLogUtils';
import prisma from '../prismaClient';

const createProjectSchema = z.object({
  name: z.string().min(2, 'Project name is required'),
  description: z.string().optional().nullable(),
  clientId: z.number().int().positive('Client is required'),
  departmentId: z.number().int().positive().optional().nullable(),
  status: z.enum(['Active', 'On Hold', 'Completed', 'Cancelled']).default('Active'),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
});

const updateProjectSchema = createProjectSchema.partial();

export const getProjects = async (req: AuthRequest, res: Response) => {
  try {
    const whereClause: any = {
      isActive: true,
      organizationId: req.user!.organizationId
    };
    if (['ProjectManager', 'TeamLead', 'Employee', 'DevEmployee', 'MediaEmployee'].includes(req.user?.role || '')) {
      whereClause.memberships = { some: { userId: req.user!.id } };
    }
    if (req.query.clientId) {
      whereClause.clientId = Number(req.query.clientId);
    }

    const projects = await prisma.project.findMany({
      where: whereClause,
      include: {
        client: { select: { id: true, name: true, status: true } },
        department: { select: { id: true, name: true } },
        memberships: {
          include: { user: { select: { id: true, name: true, role: true } } }
        },
        _count: { select: { tasks: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(projects);
  } catch (error) {
    console.error('Get Projects Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const createProject = async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
    }
    const data = parsed.data;

    const client = await prisma.client.findFirst({
      where: {
        id: data.clientId,
        isActive: true,
        organizationId: req.user!.organizationId
      }
    });
    if (!client) return res.status(404).json({ message: 'Client not found' });
    if (data.departmentId) {
      const department = await prisma.department.findFirst({
        where: { id: data.departmentId, organizationId: req.user!.organizationId },
        select: { id: true }
      });
      if (!department) return res.status(400).json({ message: 'Department must belong to your organization' });
    }

    const project = await prisma.$transaction(async tx => {
      const created = await tx.project.create({
        data: {
          name: data.name,
          organizationId: req.user!.organizationId,
          description: data.description ?? null,
          clientId: data.clientId,
          departmentId: data.departmentId ?? null,
          status: data.status,
          startDate: data.startDate ? new Date(data.startDate) : null,
          endDate: data.endDate ? new Date(data.endDate) : null,
        },
        include: {
          client: { select: { id: true, name: true } },
          department: { select: { id: true, name: true } },
        },
      });

      if (req.user?.role === 'ProjectManager') {
        await tx.projectMembership.create({
          data: { projectId: created.id, userId: req.user.id, role: 'Manager' }
        });
      }

      return created;
    });

    await createActivityLog({
      userId: req.user!.id,
      action: 'PROJECT_CREATED',
      entityType: 'Project',
      entityId: project.id,
      description: `Created project: ${project.name} for client ${client.name}`,
      req,
    });

    res.status(201).json(project);
  } catch (error) {
    console.error('Create Project Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const updateProject = async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: 'Invalid project ID' });

    const parsed = updateProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const existing = await prisma.project.findFirst({
      where: {
        id,
        isActive: true,
        organizationId: req.user!.organizationId,
        ...(req.user?.role === 'ProjectManager' && {
          memberships: { some: { userId: req.user.id, role: 'Manager' } }
        })
      }
    });
    if (!existing) return res.status(404).json({ message: 'Project not found' });

    const data = parsed.data;
    if (req.user?.role === 'ProjectManager' &&
      ((data.clientId !== undefined && data.clientId !== existing.clientId) ||
       (data.departmentId !== undefined && data.departmentId !== existing.departmentId))) {
      return res.status(403).json({ message: 'Project managers cannot transfer projects between clients or departments' });
    }
    if (data.clientId !== undefined) {
      const client = await prisma.client.findFirst({
        where: { id: data.clientId, organizationId: req.user!.organizationId, isActive: true },
        select: { id: true }
      });
      if (!client) return res.status(400).json({ message: 'Client must belong to your organization' });
    }
    if (data.departmentId) {
      const department = await prisma.department.findFirst({
        where: { id: data.departmentId, organizationId: req.user!.organizationId },
        select: { id: true }
      });
      if (!department) return res.status(400).json({ message: 'Department must belong to your organization' });
    }

    const updated = await prisma.project.update({
      where: { id, organizationId: req.user!.organizationId },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.clientId !== undefined && { clientId: data.clientId }),
        ...(data.departmentId !== undefined && { departmentId: data.departmentId }),
        ...(data.status !== undefined && { status: data.status }),
        ...(data.startDate !== undefined && { startDate: data.startDate ? new Date(data.startDate) : null }),
        ...(data.endDate !== undefined && { endDate: data.endDate ? new Date(data.endDate) : null }),
      },
      include: {
        client: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
      },
    });

    res.json(updated);
  } catch (error) {
    console.error('Update Project Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const deleteProject = async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) return res.status(400).json({ message: 'Invalid project ID' });

    const existing = await prisma.project.findFirst({
      where: {
        id,
        isActive: true,
        organizationId: req.user!.organizationId,
        ...(req.user?.role === 'ProjectManager' && {
          memberships: { some: { userId: req.user.id, role: 'Manager' } }
        })
      }
    });
    if (!existing) return res.status(404).json({ message: 'Project not found' });

    await prisma.project.update({
      where: { id, organizationId: req.user!.organizationId },
      data: { isActive: false }
    });
    res.json({ message: 'Project archived successfully' });
  } catch (error) {
    console.error('Delete Project Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const addProjectMember = async (req: AuthRequest, res: Response) => {
  try {
    const projectId = Number(req.params.id);
    const userId = Number(req.body.userId);
    if (!Number.isInteger(projectId) || !Number.isInteger(userId)) {
      return res.status(400).json({ message: 'Valid project and user IDs are required' });
    }

    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        isActive: true,
        organizationId: req.user!.organizationId,
        ...(req.user?.role === 'ProjectManager' && {
          memberships: { some: { userId: req.user.id, role: 'Manager' } }
        })
      }
    });
    if (!project) return res.status(404).json({ message: 'Project not found' });

    const user = await prisma.user.findFirst({
      where: {
        id: userId,
        isActive: true,
        organizationId: req.user!.organizationId,
        role: { in: ['ProjectManager', 'TeamLead', 'Employee', 'DevEmployee', 'MediaEmployee'] }
      },
      select: { id: true, role: true }
    });
    if (!user) return res.status(400).json({ message: 'Project members must be active project staff' });
    if (req.body.role === 'Manager' && user.role !== 'ProjectManager') {
      return res.status(400).json({ message: 'Only Project Manager accounts can manage a project' });
    }

    const membership = await prisma.projectMembership.upsert({
      where: { projectId_userId: { projectId, userId } },
      update: {
        role: req.user?.role !== 'ProjectManager' && req.body.role === 'Manager'
          ? 'Manager'
          : 'Member'
      },
      create: {
        projectId,
        userId,
        role: req.user?.role !== 'ProjectManager' && req.body.role === 'Manager'
          ? 'Manager'
          : 'Member'
      },
      include: { user: { select: { id: true, name: true, role: true } } }
    });
    res.status(201).json(membership);
  } catch (error) {
    console.error('Add Project Member Error:', error);
    res.status(500).json({ message: 'Server error adding project member' });
  }
};

export const removeProjectMember = async (req: AuthRequest, res: Response) => {
  try {
    const projectId = Number(req.params.id);
    const userId = Number(req.params.userId);
    if (!Number.isInteger(projectId) || !Number.isInteger(userId)) {
      return res.status(400).json({ message: 'Valid project and user IDs are required' });
    }

    const project = await prisma.project.findFirst({
      where: { id: projectId, isActive: true, organizationId: req.user!.organizationId }
    });
    if (!project) return res.status(404).json({ message: 'Project not found' });

    if (req.user?.role === 'ProjectManager') {
      const managedProject = await prisma.project.findFirst({
        where: {
          id: projectId,
          isActive: true,
          organizationId: req.user!.organizationId,
          memberships: { some: { userId: req.user.id, role: 'Manager' } }
        }
      });
      if (!managedProject) return res.status(404).json({ message: 'Project not found' });
    }

    const membership = await prisma.projectMembership.findFirst({
      where: {
        projectId,
        userId,
        project: { organizationId: req.user!.organizationId }
      }
    });
    if (!membership) return res.status(404).json({ message: 'Project membership not found' });

    if (req.user?.role === 'ProjectManager' &&
      (membership.role === 'Manager' || membership.userId === req.user.id)) {
      return res.status(403).json({ message: 'Project managers cannot remove project managers or themselves' });
    }

    await prisma.projectMembership.delete({
      where: { projectId_userId: { projectId, userId } }
    });
    res.json({ message: 'Project member removed' });
  } catch (error) {
    console.error('Remove Project Member Error:', error);
    res.status(500).json({ message: 'Server error removing project member' });
  }
};
