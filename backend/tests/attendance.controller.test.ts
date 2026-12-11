import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  attendanceFindFirst: vi.fn(),
  attendanceCreate: vi.fn(),
  attendanceFindMany: vi.fn(),
  settingFindMany: vi.fn(),
  uploadFileToSupabase: vi.fn(),
  resolveStoredFileUrl: vi.fn(),
  getSupabaseStorageStatus: vi.fn(),
  lookupIpNetworkInfo: vi.fn(),
  evaluateOfficeVerification: vi.fn(),
  leaveRequestCreate: vi.fn(),
}));

vi.mock('../prismaClient', () => ({
  default: {
    attendance: {
      findFirst: mocks.attendanceFindFirst,
      create: mocks.attendanceCreate,
      findMany: mocks.attendanceFindMany,
      update: vi.fn(),
    },
    setting: {
      findMany: mocks.settingFindMany,
    },
    leaveRequest: {
      create: mocks.leaveRequestCreate,
      findMany: vi.fn(),
    },
  },
}));

vi.mock('../utils/supabaseStorage', () => ({
  uploadFileToSupabase: mocks.uploadFileToSupabase,
  resolveStoredFileUrl: mocks.resolveStoredFileUrl,
  getSupabaseStorageStatus: mocks.getSupabaseStorageStatus,
}));

vi.mock('../utils/networkLocation', () => ({
  extractClientIp: () => '203.0.113.10',
  lookupIpNetworkInfo: mocks.lookupIpNetworkInfo,
  evaluateOfficeVerification: mocks.evaluateOfficeVerification,
  reverseGeocodeCoordinates: vi.fn().mockResolvedValue('MG Road, Mumbai, Maharashtra, 400001'),
  normalizeIp: (ip: string) => ip,
}));

vi.mock('../utils/cache', () => ({
  invalidateDashboardCache: vi.fn(),
}));

import { checkIn, checkOut, exportAttendanceCsv, getAttendance, requestLeave } from '../controllers/attendanceController';

const makeRes = () => {
  const res: any = { statusCode: 200, body: undefined, headers: {} as Record<string, string> };
  res.status = vi.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = vi.fn((payload: any) => {
    res.body = payload;
    return res;
  });
  res.setHeader = vi.fn((key: string, val: string) => {
    res.headers[key] = val;
  });
  res.send = vi.fn((payload: any) => {
    res.body = payload;
    return res;
  });
  return res;
};

describe('Attendance controller — SuperAdmin guard, Supabase selfies, and date-wise org queries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
    mocks.attendanceFindFirst.mockResolvedValue(null);
    mocks.settingFindMany.mockResolvedValue([]);
    mocks.lookupIpNetworkInfo.mockResolvedValue({
      ip: '203.0.113.10',
      isp: 'Airtel Broadband',
      hostname: 'host.airtel.in',
      location: 'Mumbai, India',
      ipLatitude: 19.07,
      ipLongitude: 72.87,
    });
    mocks.evaluateOfficeVerification.mockReturnValue('Verified Office Network');
  });

  it('blocks SuperAdmin from personal check-in, check-out, and leave submission', async () => {
    const reqBase = {
      user: { id: 1, role: 'SuperAdmin', organizationId: 1 },
      body: {},
      headers: {},
    } as any;

    const r1 = makeRes();
    await checkIn(reqBase, r1);
    expect(r1.statusCode).toBe(403);

    const r2 = makeRes();
    await checkOut(reqBase, r2);
    expect(r2.statusCode).toBe(403);

    const r3 = makeRes();
    await requestLeave({ ...reqBase, body: { startDate: '2026-12-10', endDate: '2026-12-10' } }, r3);
    expect(r3.statusCode).toBe(403);
  });

  it('uploads employee selfie to Supabase bucket under attendance-selfies/<date> and persists storageRef', async () => {
    mocks.uploadFileToSupabase.mockResolvedValue({
      url: 'https://example.supabase.co/storage/v1/object/sign/bizleap-proofs/attendance-selfies/2026-12-09/checkin-12.jpg?token=abc',
      path: 'attendance-selfies/2026-12-09/checkin-12.jpg',
      bucket: 'bizleap-proofs',
      storageRef: 'supabase://bizleap-proofs/attendance-selfies/2026-12-09/checkin-12.jpg',
    });
    mocks.attendanceCreate.mockImplementation(async ({ data }: any) => ({ id: 42, ...data }));

    const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const req = {
      user: { id: 12, role: 'Employee', organizationId: 1 },
      body: {
        selfieDataUrl: `data:image/png;base64,${tinyPngBase64}`,
        latitude: 19.076,
        longitude: 72.8777,
        accuracy: 15,
      },
      headers: { 'user-agent': 'Vitest' },
    } as any;
    const res = makeRes();

    await checkIn(req, res);

    expect(res.statusCode).toBe(201);
    expect(mocks.uploadFileToSupabase).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.stringMatching(/^checkin-12-\d+\.png$/),
      'image/png',
      expect.stringMatching(/^attendance-selfies\/\d{4}-\d{2}-\d{2}$/)
    );
    expect(mocks.attendanceCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          selfieUrl: 'supabase://bizleap-proofs/attendance-selfies/2026-12-09/checkin-12.jpg',
        }),
      })
    );
    expect(res.body.storageProvider).toBe('supabase');
    expect(res.body.selfieUrl).toContain('token=abc');
  });

  it('allows Admin and OperationsManager to query organization records and hydrates Supabase URLs', async () => {
    mocks.attendanceFindMany.mockResolvedValue([
      {
        id: 10,
        userId: 12,
        workDate: new Date('2026-12-09T00:00:00.000Z'),
        selfieUrl: 'supabase://bizleap-proofs/attendance-selfies/2026-12-09/checkin-12.jpg',
        user: { id: 12, name: 'Testing', role: 'Employee', designation: 'testing', department: null },
      },
    ]);
    mocks.resolveStoredFileUrl.mockResolvedValue('https://example.supabase.co/signed-fresh');

    for (const role of ['Admin', 'OperationsManager']) {
      const req = {
        user: { id: 7, role, organizationId: 1 },
        query: { date: '2026-12-09' },
      } as any;
      const res = makeRes();

      await getAttendance(req, res);

      expect(res.statusCode).toBe(200);
      expect(mocks.attendanceFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            user: { organizationId: 1 },
            workDate: {
              gte: new Date('2026-12-09T00:00:00.000Z'),
              lte: new Date('2026-12-09T23:59:59.999Z'),
            },
          }),
        })
      );
      expect(res.body[0].selfieUrl).toBe('https://example.supabase.co/signed-fresh');
      expect(res.body[0].storageProvider).toBe('supabase');
    }
  });

  it('exports Excel CSV without selfies for SuperAdmin & Admin only, rejecting other roles', async () => {
    for (const blockedRole of ['OperationsManager', 'TeamLead', 'Employee']) {
      const blockedRes = makeRes();
      await exportAttendanceCsv(
        { user: { id: 4, role: blockedRole, organizationId: 1 }, query: {} } as any,
        blockedRes
      );
      expect(blockedRes.statusCode).toBe(403);
    }

    mocks.attendanceFindMany.mockResolvedValue([
      {
        id: 21,
        workDate: new Date('2026-12-10T00:00:00.000Z'),
        checkInAt: new Date('2026-12-10T04:00:00.000Z'),
        checkOutAt: new Date('2026-12-10T12:30:00.000Z'),
        status: 'Present',
        networkStatus: 'Verified Office Network',
        checkInLocation: 'Nagpur, Maharashtra',
        checkInIsp: 'Airtel Broadband',
        checkInIp: '49.36.12.1',
        user: {
          id: 9,
          name: 'Isha Khatre',
          username: 'isha.khatre',
          role: 'Employee',
          designation: 'Social Media Manager',
          department: { name: 'Media' },
        },
      },
    ]);

    for (const allowedRole of ['SuperAdmin', 'Admin']) {
      const res = makeRes();
      await exportAttendanceCsv(
        { user: { id: 1, role: allowedRole, organizationId: 1 }, query: { date: '2026-12-10' } } as any,
        res
      );
      expect(res.statusCode).toBe(200);
      expect(res.headers['Content-Type']).toContain('text/csv');
      expect(res.headers['Content-Disposition']).toContain('attendance-2026-12-10.csv');
      expect(res.body).toContain('Employee Name');
      expect(res.body).toContain('Working Hours');
      expect(res.body).toContain('8h 30m');
      expect(res.body).toContain('="10-12-26"');
      expect(res.body).toContain('Isha Khatre');
      expect(res.body).not.toMatch(/selfie/i);
    }
  });

  it('supports week and month range filters when exporting attendance CSV', async () => {
    mocks.attendanceFindMany.mockResolvedValue([]);

    const weekRes = makeRes();
    await exportAttendanceCsv(
      { user: { id: 1, role: 'SuperAdmin', organizationId: 1 }, query: { range: 'week' } } as any,
      weekRes
    );
    expect(weekRes.statusCode).toBe(200);
    expect(weekRes.headers['Content-Disposition']).toMatch(/attendance-week-\d{4}-\d{2}-\d{2}_to_\d{4}-\d{2}-\d{2}\.csv/);
    const weekCallWhere = mocks.attendanceFindMany.mock.calls[0][0].where;
    expect(weekCallWhere.workDate.gte).toBeInstanceOf(Date);
    expect(weekCallWhere.workDate.lte).toBeInstanceOf(Date);

    const monthRes = makeRes();
    await exportAttendanceCsv(
      { user: { id: 1, role: 'Admin', organizationId: 1 }, query: { range: 'month', month: '2026-11' } } as any,
      monthRes
    );
    expect(monthRes.statusCode).toBe(200);
    expect(monthRes.headers['Content-Disposition']).toContain('attendance-month-2026-11.csv');
    const monthCallWhere = mocks.attendanceFindMany.mock.calls[1][0].where;
    expect(monthCallWhere.workDate.gte).toEqual(new Date('2026-11-01T00:00:00.000Z'));
    expect(monthCallWhere.workDate.lte).toEqual(new Date('2026-11-30T23:59:59.999Z'));
  });

  it('allows non-admin staff (editors, SMM, employees, team leads) to submit WFH requests and blocks Admin/SuperAdmin', async () => {
    mocks.leaveRequestCreate.mockImplementation(async ({ data }: any) => ({ id: 91, status: 'Pending', ...data }));

    const adminRes = makeRes();
    await requestLeave(
      { user: { id: 2, role: 'Admin', organizationId: 1 }, body: { leaveType: 'WFH', startDate: '2026-12-12' } } as any,
      adminRes
    );
    expect(adminRes.statusCode).toBe(403);

    const empRes = makeRes();
    await requestLeave(
      {
        user: { id: 15, role: 'Employee', designation: 'Video Editor', organizationId: 1, name: 'Prem' },
        body: { leaveType: 'wfh', startDate: '2026-12-12', reason: 'Editing client reel remotely' },
      } as any,
      empRes
    );
    expect(empRes.statusCode).toBe(201);
    expect(mocks.leaveRequestCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 15,
          leaveType: 'WFH',
          reason: 'Editing client reel remotely',
        }),
      })
    );
  });
});
