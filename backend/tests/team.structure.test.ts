import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

const mocks = vi.hoisted(() => ({
  settingFindUnique: vi.fn(),
  settingUpsert: vi.fn(),
  settingDeleteMany: vi.fn(),
  teamFindMany: vi.fn(),
  userFindMany: vi.fn(),
  createActivityLog: vi.fn(),
}));

vi.mock('../middleware/authMiddleware', () => ({
  protect: (req: any, res: any, next: any) => {
    const role = req.headers['x-test-role'];
    if (!role) return res.status(401).json({ message: 'Not authorized' });
    req.user = { id: 1, name: 'Admin User', role: String(role), organizationId: 1, isActive: true };
    next();
  },
  AuthRequest: {},
}));

vi.mock('../prismaClient', () => ({
  default: {
    setting: {
      findUnique: mocks.settingFindUnique,
      upsert: mocks.settingUpsert,
      deleteMany: mocks.settingDeleteMany,
    },
    team: {
      findMany: mocks.teamFindMany,
    },
    user: {
      findMany: mocks.userFindMany,
    },
  },
}));

vi.mock('../utils/activityLogUtils', () => ({
  createActivityLog: mocks.createActivityLog,
}));

import teamRoutes from '../routes/teamRoutes';

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/teams', teamRoutes);
  return app;
};

describe('Team Structure Tree — RBAC & persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.settingFindUnique.mockResolvedValue(null);
    mocks.settingUpsert.mockResolvedValue({});
    mocks.settingDeleteMany.mockResolvedValue({ count: 1 });
    mocks.teamFindMany.mockResolvedValue([
      {
        id: 2,
        name: 'Team Development',
        leadId: 3,
        department: { name: 'Development' },
        lead: { id: 3, name: 'Parth Deshmukh' },
        members: [
          { userId: 3, user: { id: 3, name: 'Parth Deshmukh', isActive: true } },
          { userId: 16, user: { id: 16, name: 'Vaibhav Wasalwar', isActive: true } },
        ],
      },
    ]);
    mocks.userFindMany.mockResolvedValue([
      { name: 'Indrajit Kshirsagar', role: 'Admin', designation: 'General Manager' },
    ]);
  });

  it('allows authenticated team roles to view default structure built from teams', async () => {
    for (const role of ['SuperAdmin', 'Admin', 'TeamLead', 'Employee']) {
      const res = await request(buildApp())
        .get('/api/teams/structure')
        .set('x-test-role', role);

      expect(res.status).toBe(200);
      expect(res.body.isCustom).toBe(false);
      expect(res.body.tree.rootName).toBe('Indrajit Kshirsagar');
      expect(res.body.tree.branches).toHaveLength(1);
      expect(res.body.tree.branches[0].members).toEqual(['Vaibhav Wasalwar']);
    }
  });

  it('restricts PUT and DELETE /api/teams/structure strictly to Admin and SuperAdmin', async () => {
    const validPayload = {
      rootName: 'Indrajit',
      rootTitle: 'Operations Head',
      branches: [
        {
          id: 'b1',
          leadLabel: 'Parth / Shreya',
          title: 'Tech Operations',
          accent: 'indigo',
          members: ['Vaibhav', 'Yogesh'],
        },
      ],
    };

    for (const blocked of ['OperationsManager', 'TeamLead', 'Employee']) {
      const putRes = await request(buildApp())
        .put('/api/teams/structure')
        .set('x-test-role', blocked)
        .send(validPayload);
      expect(putRes.status).toBe(403);

      const delRes = await request(buildApp())
        .delete('/api/teams/structure')
        .set('x-test-role', blocked);
      expect(delRes.status).toBe(403);
    }

    for (const allowed of ['SuperAdmin', 'Admin']) {
      const res = await request(buildApp())
        .put('/api/teams/structure')
        .set('x-test-role', allowed)
        .send(validPayload);
      expect(res.status).toBe(200);
      expect(res.body.isCustom).toBe(true);
      expect(res.body.tree.rootName).toBe('Indrajit');
      expect(mocks.settingUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { key: 'team_structure_org_1' },
        })
      );
    }
  });
});
