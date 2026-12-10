import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.mock('../middleware/authMiddleware', () => ({
  protect: (req: any, res: any, next: any) => {
    const role = req.headers['x-test-role'];
    if (!role) return res.status(401).json({ message: 'Not authorized' });
    req.user = { id: 1, role, departmentId: 1, isActive: true };
    next();
  },
  AuthRequest: {}
}));

vi.mock('../controllers/financeController', () => ({
  getInvoices: (_req: any, res: any) => res.json([]),
  createInvoice: (_req: any, res: any) => res.status(201).json({ id: 1 }),
  issueInvoice: (_req: any, res: any) => res.json({ id: 1, status: 'Issued' }),
  addReceipt: (_req: any, res: any) => res.status(201).json({ id: 1 })
}));
vi.mock('../controllers/attendanceController', () => ({
  checkIn: (_req: any, res: any) => res.status(201).json({ id: 1 }),
  checkOut: (_req: any, res: any) => res.json({ id: 1 }),
  getAttendance: (_req: any, res: any) => res.json([]),
  exportAttendanceCsv: (_req: any, res: any) => res.setHeader('Content-Type', 'text/csv').send('Date (IST),Employee Name\r\n'),
  importAttendance: (_req: any, res: any) => res.json({ imported: 1, skipped: 0 }),
  requestLeave: (_req: any, res: any) => res.status(201).json({ id: 1, status: 'Pending' }),
  getLeaveRequests: (_req: any, res: any) => res.json([]),
  decideLeave: (req: any, res: any) => res.json({ id: 1, status: req.body.status }),
  getOfficeNetworkStatus: (_req: any, res: any) => res.json({ allowedIps: [] }),
  registerOfficeNetwork: (_req: any, res: any) => res.json({ allowedIps: ['1.2.3.4'] })
}));

import financeRoutes from '../routes/financeRoutes';
import attendanceRoutes from '../routes/attendanceRoutes';

const buildApp = () => {
  const app = express();
  app.use(express.json());
  app.use('/api/finance', financeRoutes);
  app.use('/api/attendance', attendanceRoutes);
  return app;
};

describe('Sprints 10-11 authorization', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejects unauthenticated attendance', async () => {
    const res = await request(buildApp()).post('/api/attendance/check-in');
    expect(res.status).toBe(401);
  });

  it('allows Employee to check in', async () => {
    const res = await request(buildApp()).post('/api/attendance/check-in').set('x-test-role', 'Employee');
    expect(res.status).toBe(201);
  });

  it('allows Manager to create invoices', async () => {
    const res = await request(buildApp()).post('/api/finance/invoices').set('x-test-role', 'Manager').send({});
    expect(res.status).toBe(201);
  });

  it('rejects Employee from creating invoices', async () => {
    const res = await request(buildApp()).post('/api/finance/invoices').set('x-test-role', 'Employee').send({});
    expect(res.status).toBe(403);
  });

  it('allows Manager to import attendance', async () => {
    const res = await request(buildApp()).post('/api/attendance/import').set('x-test-role', 'Manager').send({ records: [] });
    expect(res.status).toBe(200);
  });

  it('allows SuperAdmin to manage office network settings and rejects Employee', async () => {
    const adminRes = await request(buildApp()).post('/api/attendance/office-network').set('x-test-role', 'SuperAdmin').send({});
    expect(adminRes.status).toBe(200);

    const empRes = await request(buildApp()).post('/api/attendance/office-network').set('x-test-role', 'Employee').send({});
    expect(empRes.status).toBe(403);
  });

  it('restricts /api/attendance/export strictly to SuperAdmin and Admin', async () => {
    const app = buildApp();
    for (const okRole of ['SuperAdmin', 'Admin']) {
      const res = await request(app).get('/api/attendance/export').set('x-test-role', okRole);
      expect(res.status).toBe(200);
    }
    for (const deniedRole of ['OperationsManager', 'Manager', 'TeamLead', 'Employee']) {
      const res = await request(app).get('/api/attendance/export').set('x-test-role', deniedRole);
      expect(res.status).toBe(403);
    }
  });
});
