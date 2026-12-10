import { Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/authMiddleware';
import { createActivityLog } from '../utils/activityLogUtils';
import prisma from '../prismaClient';

const createTeamSchema = z.object({
  name: z.string().min(2, 'Team name is required'),
  departmentId: z.number().int().positive().optional().nullable(),
  leadId: z.number().int().positive().optional().nullable(),
});

const updateTeamSchema = z.object({
  name: z.string().min(2, 'Team name is required').optional(),
  departmentId: z.number().int().positive().optional().nullable(),
  leadId: z.number().int().positive().optional().nullable(),
});

const addMemberSchema = z.object({
  userId: z.number().int().positive(),
  role: z.enum(['Lead', 'Member']).default('Member'),
});

export const getTeams = async (req: AuthRequest, res: Response) => {
  try {
    const teams = await prisma.team.findMany({
      where: {
        isActive: true,
        organizationId: req.user!.organizationId,
        ...(req.user?.role === 'TeamLead' && {
          OR: [{ leadId: req.user.id }, { members: { some: { userId: req.user.id } } }]
        }),
        ...(['Employee', 'DevEmployee', 'MediaEmployee'].includes(req.user?.role || '') && {
          members: { some: { userId: req.user!.id } }
        })
      },
      include: {
        department: { select: { id: true, name: true } },
        lead: { select: { id: true, name: true, username: true, email: true, phone: true, whatsappNumber: true, role: true } },
        members: {
          include: {
            user: { select: { id: true, name: true, username: true, email: true, phone: true, whatsappNumber: true, role: true, designation: true, isActive: true } },
          },
        },
      },
      orderBy: { name: 'asc' },
    });
    res.json(teams);
  } catch (error) {
    console.error('Get Teams Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const createTeam = async (req: AuthRequest, res: Response) => {
  try {
    const parsed = createTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
    }
    const { name, departmentId, leadId } = parsed.data;

    const existing = await prisma.team.findFirst({
      where: { name, organizationId: req.user!.organizationId }
    });
    if (existing) {
      return res.status(400).json({ message: 'A team with this name already exists' });
    }

    if (departmentId) {
      const department = await prisma.department.findFirst({
        where: { id: departmentId, organizationId: req.user!.organizationId }
      });
      if (!department) return res.status(400).json({ message: 'Department must belong to your organization' });
    }
    if (leadId) {
      const lead = await prisma.user.findFirst({
        where: { id: leadId, organizationId: req.user!.organizationId, isActive: true }
      });
      if (!lead) return res.status(400).json({ message: 'Team lead must belong to your organization' });
    }

    const team = await prisma.$transaction(async (tx) => {
      const created = await tx.team.create({
        data: {
          name,
          organizationId: req.user!.organizationId,
          departmentId: departmentId ?? null,
          leadId: leadId ?? null,
        },
      });
      if (leadId) {
        await tx.teamMembership.create({
          data: { teamId: created.id, userId: leadId, role: 'Lead' },
        });
      }
      return created;
    });

    await createActivityLog({
      userId: req.user!.id,
      action: 'TEAM_CREATED',
      entityType: 'Team',
      entityId: team.id,
      description: `Created team: ${team.name}`,
      req,
    });

    res.status(201).json(team);
  } catch (error) {
    console.error('Create Team Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const addTeamMember = async (req: AuthRequest, res: Response) => {
  try {
    const teamId = Number(req.params.id);
    if (isNaN(teamId)) return res.status(400).json({ message: 'Invalid team ID' });

    const parsed = addMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const { userId, role } = parsed.data;
    const isTeamLead = req.user?.role === 'TeamLead';
    const team = await prisma.team.findFirst({
      where: {
        id: teamId,
        organizationId: req.user!.organizationId,
        ...(isTeamLead && {
          OR: [{ leadId: req.user!.id }, { members: { some: { userId: req.user!.id } } }]
        })
      }
    });
    if (!team) return res.status(404).json({ message: 'Team not found' });
    const memberRole = isTeamLead ? 'Member' : role;

    const user = await prisma.user.findFirst({
      where: { id: userId, organizationId: req.user!.organizationId }
    });
    if (!user || !user.isActive) return res.status(404).json({ message: 'Active user not found' });

    const membership = await prisma.teamMembership.upsert({
      where: { teamId_userId: { teamId, userId } },
      update: { role: memberRole },
      create: { teamId, userId, role: memberRole },
    });

    if (memberRole === 'Lead') {
      await prisma.team.update({ where: { id: teamId }, data: { leadId: userId } });
    }

    await createActivityLog({
      userId: req.user!.id,
      action: 'TEAM_MEMBER_ADDED',
      entityType: 'Team',
      entityId: teamId,
      description: `Added user ID ${userId} to team ${team.name} as ${memberRole}`,
      req,
    });

    res.status(201).json(membership);
  } catch (error) {
    console.error('Add Team Member Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const removeTeamMember = async (req: AuthRequest, res: Response) => {
  try {
    const teamId = Number(req.params.id);
    const userId = Number(req.params.userId);
    if (isNaN(teamId) || isNaN(userId)) return res.status(400).json({ message: 'Invalid ID' });

    const isTeamLead = req.user?.role === 'TeamLead';
    const team = await prisma.team.findFirst({
      where: {
        id: teamId,
        organizationId: req.user!.organizationId,
        ...(isTeamLead && {
          OR: [{ leadId: req.user!.id }, { members: { some: { userId: req.user!.id } } }]
        })
      },
      select: { id: true }
    });
    if (!team) return res.status(404).json({ message: 'Team not found' });
    await prisma.teamMembership.delete({
      where: { teamId_userId: { teamId, userId } },
    });

    await prisma.team.updateMany({
      where: { id: teamId, leadId: userId, organizationId: req.user!.organizationId },
      data: { leadId: null },
    });

    await createActivityLog({
      userId: req.user!.id,
      action: 'TEAM_MEMBER_REMOVED',
      entityType: 'Team',
      entityId: teamId,
      description: `Removed user ID ${userId} from team ID ${teamId}`,
      req,
    });

    res.json({ message: 'Team member removed successfully' });
  } catch (error) {
    console.error('Remove Team Member Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const updateTeam = async (req: AuthRequest, res: Response) => {
  try {
    const teamId = Number(req.params.id);
    if (isNaN(teamId)) return res.status(400).json({ message: 'Invalid team ID' });

    const parsed = updateTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: parsed.error.issues[0]?.message || 'Invalid input' });
    }

    const existingTeam = await prisma.team.findFirst({
      where: { id: teamId, organizationId: req.user!.organizationId },
    });
    if (!existingTeam) {
      return res.status(404).json({ message: 'Team not found' });
    }

    const { name, departmentId, leadId } = parsed.data;
    const nextName = typeof name === 'string' ? name.trim() : existingTeam.name;

    if (nextName !== existingTeam.name) {
      const duplicate = await prisma.team.findFirst({
        where: { name: nextName, organizationId: req.user!.organizationId, id: { not: teamId } },
        select: { id: true },
      });
      if (duplicate) {
        return res.status(400).json({ message: 'A team with this name already exists' });
      }
    }

    if (departmentId) {
      const department = await prisma.department.findFirst({
        where: { id: departmentId, organizationId: req.user!.organizationId },
        select: { id: true },
      });
      if (!department) return res.status(400).json({ message: 'Department must belong to your organization' });
    }

    if (leadId) {
      const lead = await prisma.user.findFirst({
        where: { id: leadId, organizationId: req.user!.organizationId, isActive: true },
        select: { id: true },
      });
      if (!lead) return res.status(400).json({ message: 'Team lead must belong to your organization' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const team = await tx.team.update({
        where: { id: teamId },
        data: {
          name: nextName,
          ...(departmentId !== undefined ? { departmentId } : {}),
          ...(leadId !== undefined ? { leadId } : {}),
        },
        include: {
          department: { select: { id: true, name: true } },
          lead: { select: { id: true, name: true, username: true, email: true, phone: true, whatsappNumber: true, role: true } },
          members: {
            include: {
              user: { select: { id: true, name: true, username: true, email: true, phone: true, whatsappNumber: true, role: true, designation: true, isActive: true } },
            },
          },
        },
      });

      if (leadId) {
        await tx.teamMembership.upsert({
          where: { teamId_userId: { teamId, userId: leadId } },
          update: { role: 'Lead' },
          create: { teamId, userId: leadId, role: 'Lead' },
        });
      }

      return team;
    });

    res.json(updated);
  } catch (error) {
    console.error('Update Team Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

export const deleteTeam = async (req: AuthRequest, res: Response) => {
  try {
    const teamId = Number(req.params.id);
    if (isNaN(teamId)) return res.status(400).json({ message: 'Invalid team ID' });

    const existingTeam = await prisma.team.findFirst({
      where: { id: teamId, organizationId: req.user!.organizationId },
      select: { id: true },
    });
    if (!existingTeam) {
      return res.status(404).json({ message: 'Team not found' });
    }

    await prisma.team.delete({ where: { id: teamId } });
    res.json({ message: 'Team removed successfully' });
  } catch (error) {
    console.error('Delete Team Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};
