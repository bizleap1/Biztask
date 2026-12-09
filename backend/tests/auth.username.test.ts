import { beforeEach, describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

const mocks = vi.hoisted(() => ({
  userFindFirst: vi.fn(),
  userFindUnique: vi.fn(),
  userCreate: vi.fn(),
  userUpdate: vi.fn(),
  departmentFindFirst: vi.fn(),
}));

vi.mock('../prismaClient', () => ({
  default: {
    user: {
      findFirst: mocks.userFindFirst,
      findUnique: mocks.userFindUnique,
      create: mocks.userCreate,
      update: mocks.userUpdate,
    },
    department: {
      findFirst: mocks.departmentFindFirst,
    },
    activityLog: { create: vi.fn().mockResolvedValue({ id: 1 }) },
    notification: { create: vi.fn().mockResolvedValue({ id: 1 }) },
  },
}));

vi.mock('../utils/activityLogUtils', () => ({
  createActivityLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../utils/notificationUtils', () => ({
  createNotification: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../utils/cache', () => ({
  invalidateAuthUserCache: vi.fn(),
  invalidateDashboardCache: vi.fn(),
  setCachedAuthUser: vi.fn(),
}));

process.env.JWT_SECRET = 'test_super_secret_key_for_vitest_suite_32chars';

import { changePassword, login, updateMyProfile } from '../controllers/authController';
import { createUser } from '../controllers/userController';

const makeRes = () => {
  const res: any = { statusCode: 200, body: undefined };
  res.status = vi.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = vi.fn((payload: any) => {
    res.body = payload;
    return res;
  });
  res.cookie = vi.fn();
  return res;
};

describe('Username-based login & employee creation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('logs in using username and returns username in payload', async () => {
    const hash = await bcrypt.hash('Secret123!', 4);
    mocks.userFindFirst.mockResolvedValue({
      id: 9,
      name: 'Isha Khatre',
      username: 'isha.khatre',
      email: 'isha@example.com',
      password: hash,
      role: 'Employee',
      departmentId: 2,
      organizationId: 1,
      designation: 'Social Media Manager',
      isActive: true,
      mustChangePassword: false,
      tokenVersion: 0,
    });

    const req = {
      body: { username: 'isha.khatre', password: 'Secret123!' },
      headers: {},
    } as any;
    const res = makeRes();

    await login(req, res);

    expect(res.statusCode).toBe(200);
    expect(mocks.userFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { username: { equals: 'isha.khatre', mode: 'insensitive' } },
            { email: { equals: 'isha.khatre', mode: 'insensitive' } },
          ],
        },
      })
    );
    expect(res.body.username).toBe('isha.khatre');
    expect(res.body.token).toBeTruthy();
  });

  it('rejects duplicate username when creating an employee', async () => {
    mocks.userFindFirst.mockResolvedValueOnce({ id: 99 });

    const req = {
      user: { id: 1, role: 'SuperAdmin', organizationId: 1 },
      body: {
        name: 'Rohan Sharma',
        username: 'rohan.sharma',
        email: 'rohan@gmail.com',
        password: 'TempPass123',
        role: 'Employee',
      },
      headers: {},
    } as any;
    const res = makeRes();

    await createUser(req, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.message).toMatch(/username/i);
  });

  it('creates an employee with normalized username and returns it', async () => {
    mocks.userFindFirst.mockResolvedValue(null);
    mocks.departmentFindFirst.mockResolvedValue(null);
    mocks.userCreate.mockImplementation(async ({ data }: any) => ({ id: 25, ...data }));

    const req = {
      user: { id: 1, role: 'SuperAdmin', organizationId: 1 },
      body: {
        name: 'Rohan Sharma',
        username: 'Rohan Sharma',
        email: 'rohan@gmail.com',
        password: 'TempPass123',
        role: 'Employee',
        designation: 'Editor',
      },
      headers: {},
    } as any;
    const res = makeRes();

    await createUser(req, res);

    expect(res.statusCode).toBe(201);
    expect(res.body.username).toBe('rohan.sharma');
    expect(res.body.email).toBe('rohan@gmail.com');
  });

  it('issues a refreshed JWT matching incremented tokenVersion on changePassword', async () => {
    const oldHash = await bcrypt.hash('TempPass123', 4);
    mocks.userFindUnique.mockResolvedValue({
      id: 12,
      name: 'Testing',
      password: oldHash,
    });
    mocks.userUpdate.mockResolvedValue({
      id: 12,
      name: 'Testing',
      username: 'testing',
      email: null,
      role: 'Employee',
      designation: 'testing',
      departmentId: 2,
      organizationId: 1,
      isActive: true,
      mustChangePassword: false,
      tokenVersion: 1,
    });

    const req = {
      user: { id: 12 },
      body: { oldPassword: 'TempPass123', newPassword: 'NewPassword123!' },
      headers: {},
    } as any;
    const res = makeRes();

    await changePassword(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.mustChangePassword).toBe(false);
    expect(res.body.token).toBeTruthy();
    const decoded = jwt.verify(res.body.token, process.env.JWT_SECRET!) as { id: number; tv: number };
    expect(decoded.id).toBe(12);
    expect(decoded.tv).toBe(1);
    expect(res.cookie).toHaveBeenCalledWith('token', res.body.token, expect.any(Object));
  });

  it('requires and saves normalized WhatsApp number & email on first-time password change', async () => {
    const oldHash = await bcrypt.hash('TempPass123', 4);
    mocks.userFindUnique.mockResolvedValue({
      id: 14,
      name: 'Isha Khatre',
      email: null,
      phone: null,
      password: oldHash,
      mustChangePassword: true,
    });
    mocks.userFindFirst.mockResolvedValue(null);
    mocks.userUpdate.mockImplementation(async ({ data }: any) => ({
      id: 14,
      name: 'Isha Khatre',
      username: 'isha.khatre',
      email: data.email,
      phone: data.phone,
      whatsappNumber: data.whatsappNumber,
      role: 'Employee',
      designation: 'Social Media Manager',
      departmentId: 3,
      organizationId: 1,
      isActive: true,
      mustChangePassword: false,
      tokenVersion: 1,
    }));

    const req = {
      user: { id: 14 },
      body: {
        oldPassword: 'TempPass123',
        newPassword: 'NewSecurePassword!',
        email: 'isha.real@gmail.com',
        whatsappNumber: '9876543210',
      },
      headers: {},
    } as any;
    const res = makeRes();

    await changePassword(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.email).toBe('isha.real@gmail.com');
    expect(res.body.whatsappNumber).toBe('919876543210');
    expect(res.body.phone).toBe('919876543210');
    expect(res.body.mustChangePassword).toBe(false);
  });

  it('updates working WhatsApp number and email via updateMyProfile', async () => {
    mocks.userFindFirst.mockResolvedValue(null);
    mocks.userUpdate.mockImplementation(async ({ data }: any) => ({
      id: 5,
      name: 'Shreya Meshram',
      username: 'shreya.meshram',
      email: data.email,
      phone: data.phone,
      whatsappNumber: data.whatsappNumber,
      role: 'TeamLead',
      designation: 'Full Stack Developer',
      departmentId: 2,
      organizationId: 1,
      isActive: true,
      mustChangePassword: false,
      tokenVersion: 0,
    }));

    const req = {
      user: { id: 5 },
      body: {
        email: 'shreya.dev@gmail.com',
        whatsappNumber: '+91 98220-12345',
      },
    } as any;
    const res = makeRes();

    await updateMyProfile(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.email).toBe('shreya.dev@gmail.com');
    expect(res.body.whatsappNumber).toBe('919822012345');
  });
});
