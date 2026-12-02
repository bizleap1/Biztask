import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';

vi.mock('../middleware/authMiddleware', () => ({
  protect: (req: any, res: any, next: any) => {
    const role = req.headers['x-test-role'];
    if (!role) return res.status(401).json({ message: 'Not authorized' });
    req.user = { id: 99, role, isActive: true };
    next();
  },
  AuthRequest: {}
}));

vi.mock('../controllers/portalController', () => ({
  getPortalOverview: (_req: any, res: any) => res.json({ clients: [] }),
  getPortalTasks: (_req: any, res: any) => res.json([]),
  getPortalTaskById: (_req: any, res: any) => res.json({ id: 1 }),
  approvePortalTask: (_req: any, res: any) => res.json({ id: 1 }),
  getPortalInvoices: (_req: any, res: any) => res.json([]),
  getPortalReports: (_req: any, res: any) => res.json([]),
  getPortalContentCalendars: (_req: any, res: any) => res.json([]),
  decidePortalContentItem: (_req: any, res: any) => res.json({ id: 1 }),
  createPortalRequest: (_req: any, res: any) => res.status(201).json({ id: 1 }),
  getPortalRequests: (_req: any, res: any) => res.json([]),
  convertPortalRequest: (_req: any, res: any) => res.status(201).json({ id: 1 }),
  getIntegrationStatus: (_req: any, res: any) => res.json({ accounts: [], recentSyncs: [] }),
  previewPortalAsClient: (_req: any, res: any) => res.json({ id: 1 })
}));

import app from '../index';

describe('client API isolation', () => {
  it('blocks client accounts from internal operations APIs', async () => {
    const response = await request(app)
      .post('/api/attendance/check-in')
      .set('x-test-role', 'ClientUser');

    expect(response.status).toBe(403);
  });

  it('keeps the dedicated portal available to client accounts', async () => {
    const response = await request(app)
      .get('/api/portal/overview')
      .set('x-test-role', 'ClientUser');

    expect(response.status).toBe(200);
  });
});
