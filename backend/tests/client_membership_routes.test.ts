import { describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.mock('../middleware/authMiddleware', () => ({
  protect: (req: any, res: any, next: any) => {
    const role = req.headers['x-test-role'];
    if (!role) return res.status(401).json({ message: 'Not authorized' });
    req.user = { id: 99, role, organizationId: 1, isActive: true };
    next();
  },
  AuthRequest: {}
}));

vi.mock('../controllers/clientController', () => {
  const ok = (_req: any, res: any) => res.status(200).json({ ok: true });
  return {
    getClientOptions: ok,
    getClients: ok,
    getClientById: ok,
    createClient: ok,
    updateClient: ok,
    deleteClient: ok,
    addClientContact: ok,
    deleteClientContact: ok,
    getClientMemberships: ok,
    addClientMembership: (_req: any, res: any) => res.status(201).json({ ok: true }),
    revokeClientMembership: ok,
    startSocialOnboarding: (_req: any, res: any) => res.status(201).json({ ok: true })
  };
});

import clientRoutes from '../routes/clientRoutes';

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/clients', clientRoutes);
  return app;
};

describe('Client membership routes', () => {
  it('grants portal access through the memberships endpoint', async () => {
    const res = await request(buildApp())
      .post('/api/clients/1/memberships')
      .set('x-test-role', 'Manager')
      .send({ userId: 2, role: 'Member' });

    expect(res.status).toBe(201);
  });

  it('supports direct portal credential creation (username + password) via memberships endpoint', async () => {
    const res = await request(buildApp())
      .post('/api/clients/1/memberships')
      .set('x-test-role', 'Admin')
      .send({ username: 'advait.academy', password: 'Password@123', role: 'Owner' });

    expect(res.status).toBe(201);
  });

  it('revokes portal access through the memberships endpoint', async () => {
    const res = await request(buildApp())
      .delete('/api/clients/1/memberships/2')
      .set('x-test-role', 'Manager');

    expect(res.status).toBe(200);
  });
});
