import { Response } from 'express';
import prisma from '../prismaClient';
import { isEmployeeLevelRole, normalizeRole } from '../utils/rbac';
import { AuthRequest } from '../middleware/authMiddleware';
import { invalidateDashboardCache } from '../utils/cache';
import { createNotification } from '../utils/notificationUtils';
import {
  getSupabaseStorageStatus,
  resolveStoredFileUrl,
  uploadFileToSupabase,
} from '../utils/supabaseStorage';
import { evaluateOfficeVerification, extractClientIp, lookupIpNetworkInfo, normalizeIp, reverseGeocodeCoordinates } from '../utils/networkLocation';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const startOfIstDay = (value = new Date()) => {
  const shifted = new Date(value.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
};
const getIstDateKey = (value = new Date()) => startOfIstDay(value).toISOString().slice(0, 10);
const formatIstExcelDate = (value?: Date | string | null): string => {
  if (!value) return '';
  const iso = getIstDateKey(new Date(value));
  const [yyyy, mm, dd] = iso.split('-');
  if (!yyyy || !mm || !dd) return '';
  // Wrap as Excel text formula (`="DD-MM-YY"`) so Excel never turns dates into "########"
  return `="${dd}-${mm}-${yyyy.slice(-2)}"`;
};

interface ResolvedSelfie {
  dbUrl: string;
  viewUrl: string;
  storageProvider: 'supabase' | 'external' | 'inline';
}

async function resolveSelfieUpload(
  userId: number,
  workDate: Date,
  rawSelfieUrl?: unknown,
  rawSelfieDataUrl?: unknown
): Promise<ResolvedSelfie | null> {
  if (typeof rawSelfieUrl === 'string' && rawSelfieUrl.trim()) {
    const clean = rawSelfieUrl.trim();
    const viewUrl = (await resolveStoredFileUrl(clean)) || clean;
    return {
      dbUrl: clean,
      viewUrl,
      storageProvider: clean.startsWith('supabase://') ? 'supabase' : 'external',
    };
  }
  if (typeof rawSelfieDataUrl !== 'string' || !rawSelfieDataUrl.startsWith('data:image/')) {
    return null;
  }
  const match = rawSelfieDataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;

  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 2 * 1024 * 1024) {
    throw new Error('Selfie image must be smaller than 2MB');
  }

  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const ext = mimeType.split('/')[1] || 'jpg';
      const dateFolder = getIstDateKey(workDate);
      const uploaded = await uploadFileToSupabase(
        buffer,
        `checkin-${userId}-${Date.now()}.${ext}`,
        mimeType,
        `attendance-selfies/${dateFolder}`
      );
      return {
        dbUrl: uploaded.storageRef,
        viewUrl: uploaded.url,
        storageProvider: 'supabase',
      };
    } catch (uploadErr) {
      console.warn('Supabase selfie upload failed, falling back to inline JPEG:', uploadErr);
    }
  }
  return {
    dbUrl: rawSelfieDataUrl,
    viewUrl: rawSelfieDataUrl,
    storageProvider: 'inline',
  };
}

export const checkIn = async (req: AuthRequest, res: Response) => {
  try {
    if (normalizeRole(req.user!.role) === 'SuperAdmin') {
      return res.status(403).json({ message: 'SuperAdmin portal is for attendance records and approvals only.' });
    }
    const workDate = startOfIstDay();
    const existing = await prisma.attendance.findFirst({ where: { userId: req.user!.id, workDate, isDeleted: false } });
    if (existing) return res.status(409).json({ message: 'Already checked in today', attendance: existing });

    const selfie = await resolveSelfieUpload(req.user!.id, workDate, req.body?.selfieUrl, req.body?.selfieDataUrl);
    if (!selfie) {
      return res.status(400).json({ message: 'Live selfie is required to check in.' });
    }
    const latitude = typeof req.body?.latitude === 'number' && Number.isFinite(req.body.latitude) && Math.abs(req.body.latitude) <= 90
      ? req.body.latitude
      : null;
    const longitude = typeof req.body?.longitude === 'number' && Number.isFinite(req.body.longitude) && Math.abs(req.body.longitude) <= 180
      ? req.body.longitude
      : null;
    if (latitude === null || longitude === null) {
      return res.status(400).json({ message: 'Live GPS location is required to check in. Please turn on device GPS and allow location access.' });
    }
    const accuracy = typeof req.body?.accuracy === 'number' && Number.isFinite(req.body.accuracy) ? req.body.accuracy : null;

    const clientIp = extractClientIp(req);
    const [networkInfo, gpsAddress, settingsRows] = await Promise.all([
      lookupIpNetworkInfo(clientIp),
      reverseGeocodeCoordinates(latitude, longitude).catch(() => null),
      prisma.setting.findMany({
        where: { key: { in: ['office_allowed_ips', 'office_coordinates'] } }
      }).catch(() => [])
    ]);

    const settingsMap = new Map(settingsRows.map(s => [s.key, s.value]));
    const networkStatus = evaluateOfficeVerification({
      ip: clientIp,
      latitude,
      longitude,
      allowedIpsRaw: settingsMap.get('office_allowed_ips'),
      officeCoordsRaw: settingsMap.get('office_coordinates'),
    });

    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 250) : null;

    const record = await prisma.attendance.create({
      data: {
        userId: req.user!.id,
        workDate,
        checkInAt: new Date(),
        status: 'Present',
        source: 'Manual',
        selfieUrl: selfie.dbUrl,
        checkInIp: networkInfo.ip,
        checkInIsp: networkInfo.isp,
        checkInHostname: networkInfo.hostname,
        checkInLocation: gpsAddress || networkInfo.location || `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`,
        checkInLatitude: latitude,
        checkInLongitude: longitude,
        checkInAccuracy: accuracy,
        networkStatus,
        userAgent,
      }
    });
    invalidateDashboardCache(req.user!.organizationId);
    res.status(201).json({
      ...record,
      selfieUrl: selfie.viewUrl,
      storageProvider: selfie.storageProvider,
    });
  } catch (error: any) {
    console.error(error);
    res.status(error?.message?.includes('Selfie') ? 400 : 500).json({ message: error?.message || 'Error recording check-in' });
  }
};

export const checkOut = async (req: AuthRequest, res: Response) => {
  try {
    if (normalizeRole(req.user!.role) === 'SuperAdmin') {
      return res.status(403).json({ message: 'SuperAdmin portal is for attendance records and approvals only.' });
    }
    const workDate = startOfIstDay();
    let existing = await prisma.attendance.findFirst({
      where: { userId: req.user!.id, workDate, isDeleted: false },
      orderBy: { createdAt: 'desc' }
    });
    if (!existing) {
      // Fallback: find an open check-in within the last 24 hours (handles overnight / UTC boundary shifts)
      existing = await prisma.attendance.findFirst({
        where: {
          userId: req.user!.id,
          isDeleted: false,
          checkInAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
          checkOutAt: null
        },
        orderBy: { checkInAt: 'desc' }
      });
    }
    if (!existing) return res.status(400).json({ message: 'Check-in is required before check-out' });
    if (existing.checkOutAt) return res.status(409).json({ message: 'Already checked out today', attendance: existing });
    const record = await prisma.attendance.update({ where: { id: existing.id }, data: { checkOutAt: new Date() } });
    invalidateDashboardCache(req.user!.organizationId);
    res.json(record);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error recording check-out' });
  }
};

export const getOfficeNetworkStatus = async (req: AuthRequest, res: Response) => {
  try {
    const clientIp = extractClientIp(req);
    const [networkInfo, settingsRows, storageStatus] = await Promise.all([
      lookupIpNetworkInfo(clientIp),
      prisma.setting.findMany({
        where: { key: { in: ['office_allowed_ips', 'office_location_label', 'office_coordinates'] } }
      }),
      getSupabaseStorageStatus(),
    ]);
    const map = new Map(settingsRows.map(s => [s.key, s.value]));
    const allowedIps = (map.get('office_allowed_ips') || '')
      .split(',')
      .map(s => normalizeIp(s))
      .filter(Boolean);

    res.json({
      allowedIps,
      officeLabel: map.get('office_location_label') || 'Office Router',
      officeCoordinates: map.get('office_coordinates') || '',
      currentNetwork: networkInfo,
      isCurrentNetworkVerified: allowedIps.includes(normalizeIp(clientIp)),
      storageStatus,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error loading office network settings' });
  }
};

export const registerOfficeNetwork = async (req: AuthRequest, res: Response) => {
  try {
    const clientIp = extractClientIp(req);
    const networkInfo = await lookupIpNetworkInfo(clientIp);
    const label = typeof req.body?.label === 'string' && req.body.label.trim()
      ? req.body.label.trim()
      : (networkInfo.isp ? `Office Router (${networkInfo.isp})` : 'Office Router');
    const replaceExisting = req.body?.replace === true;

    const existingSetting = await prisma.setting.findUnique({ where: { key: 'office_allowed_ips' } });
    const prevIps = replaceExisting
      ? []
      : (existingSetting?.value || '').split(',').map(s => normalizeIp(s)).filter(Boolean);
    const nextIps = Array.from(new Set([...prevIps, normalizeIp(clientIp)]));

    await prisma.setting.upsert({
      where: { key: 'office_allowed_ips' },
      update: { value: nextIps.join(','), updatedById: req.user!.id },
      create: {
        key: 'office_allowed_ips',
        value: nextIps.join(','),
        category: 'Security',
        description: 'Comma-separated public IPs of approved office routers',
        updatedById: req.user!.id,
      }
    });

    await prisma.setting.upsert({
      where: { key: 'office_location_label' },
      update: { value: label, updatedById: req.user!.id },
      create: {
        key: 'office_location_label',
        value: label,
        category: 'Security',
        description: 'Label for the registered office network',
        updatedById: req.user!.id,
      }
    });

    if (typeof req.body?.latitude === 'number' && typeof req.body?.longitude === 'number') {
      const coordVal = `${req.body.latitude},${req.body.longitude},250`;
      await prisma.setting.upsert({
        where: { key: 'office_coordinates' },
        update: { value: coordVal, updatedById: req.user!.id },
        create: {
          key: 'office_coordinates',
          value: coordVal,
          category: 'Security',
          description: 'Office GPS lat,lng,radiusMeters',
          updatedById: req.user!.id,
        }
      });
    }

    res.json({
      message: 'Office network registered successfully',
      allowedIps: nextIps,
      officeLabel: label,
      currentNetwork: networkInfo,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error registering office network' });
  }
};

const formatIstTimeStr = (value?: Date | string | null): string => {
  if (!value) return '-';
  return new Date(value).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const formatDurationStr = (checkInAt?: Date | string | null, checkOutAt?: Date | string | null): string => {
  if (!checkInAt || !checkOutAt) return '-';
  const mins = Math.max(0, Math.round((new Date(checkOutAt).getTime() - new Date(checkInAt).getTime()) / 60000));
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return hrs > 0 ? `${hrs}h ${rem}m` : `${rem}m`;
};

const resolveAttendancePeriod = (req: AuthRequest): { startStr: string; endStr: string; labelSlug: string } | null => {
  const rawRange = typeof req.query.range === 'string' ? req.query.range.trim().toLowerCase() : '';
  const rawMonth = typeof req.query.month === 'string' ? req.query.month.trim() : '';
  const todayIst = startOfIstDay();
  const todayStr = todayIst.toISOString().slice(0, 10);

  if (rawRange === 'day' || rawRange === 'today') {
    return { startStr: todayStr, endStr: todayStr, labelSlug: `today-${todayStr}` };
  }
  if (rawRange === 'week') {
    const dayOfWeek = todayIst.getUTCDay();
    const diffToMonday = (dayOfWeek + 6) % 7;
    const weekStart = new Date(todayIst.getTime() - diffToMonday * 24 * 60 * 60 * 1000);
    const startStr = weekStart.toISOString().slice(0, 10);
    return { startStr, endStr: todayStr, labelSlug: `week-${startStr}_to_${todayStr}` };
  }
  if (rawRange === 'month' || /^\d{4}-\d{2}$/.test(rawMonth)) {
    const monthKey = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : todayStr.slice(0, 7);
    const [yearNum, monthNum] = monthKey.split('-').map(Number);
    const lastDay = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
    const startStr = `${monthKey}-01`;
    const endStr = `${monthKey}-${String(lastDay).padStart(2, '0')}`;
    return { startStr, endStr, labelSlug: `month-${monthKey}` };
  }
  return null;
};

const csvEscape = (value: unknown): string => {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const buildAttendanceWhereClause = (req: AuthRequest) => {
  const where: any = {
    isDeleted: false,
    user: { organizationId: req.user!.organizationId }
  };
  if (isEmployeeLevelRole(req.user!.role)) {
    where.userId = req.user!.id;
  } else if (req.query.userId) {
    where.userId = Number(req.query.userId);
  }

  const parseDateBoundary = (raw: string, endOfDay: boolean) => {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return new Date(`${trimmed}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
    }
    return new Date(trimmed);
  };

  const period = resolveAttendancePeriod(req);
  if (period) {
    where.workDate = {
      gte: parseDateBoundary(period.startStr, false),
      lte: parseDateBoundary(period.endStr, true),
    };
  } else if (req.query.date) {
    const d = String(req.query.date);
    where.workDate = { gte: parseDateBoundary(d, false), lte: parseDateBoundary(d, true) };
  } else if (req.query.startDate || req.query.endDate) {
    where.workDate = {};
    if (req.query.startDate) where.workDate.gte = parseDateBoundary(String(req.query.startDate), false);
    if (req.query.endDate) where.workDate.lte = parseDateBoundary(String(req.query.endDate), true);
  } else {
    // Automatically scope default view to the active 30-day window (1-month retention)
    const thirtyDaysAgo = startOfIstDay(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000));
    where.workDate = { gte: thirtyDaysAgo };
  }

  return where;
};

export const getAttendance = async (req: AuthRequest, res: Response) => {
  try {
    const where = buildAttendanceWhereClause(req);

    const records = await prisma.attendance.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            role: true,
            designation: true,
            department: { select: { name: true } }
          }
        }
      },
      orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }, { createdAt: 'desc' }]
    });

    const hydrated = await Promise.all(
      records.map(async rec => {
        const storageProvider = !rec.selfieUrl
          ? null
          : rec.selfieUrl.startsWith('data:')
          ? 'inline'
          : rec.selfieUrl.startsWith('supabase://') || rec.selfieUrl.includes('/storage/v1/object/')
          ? 'supabase'
          : 'external';
        const resolvedSelfieUrl = rec.selfieUrl ? await resolveStoredFileUrl(rec.selfieUrl) : null;
        return {
          ...rec,
          selfieUrl: resolvedSelfieUrl,
          storageProvider,
        };
      })
    );

    res.json(hydrated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error loading attendance' });
  }
};

export const exportAttendanceCsv = async (req: AuthRequest, res: Response) => {
  try {
    if (!['SuperAdmin', 'Admin'].includes(req.user?.role || '')) {
      return res.status(403).json({ message: 'Only Admins and SuperAdmins can export attendance data.' });
    }

    const where = buildAttendanceWhereClause(req);
    const records = await prisma.attendance.findMany({
      where,
      select: {
        id: true,
        workDate: true,
        checkInAt: true,
        checkOutAt: true,
        status: true,
        networkStatus: true,
        checkInLocation: true,
        checkInIsp: true,
        checkInIp: true,
        user: {
          select: {
            id: true,
            name: true,
            username: true,
            role: true,
            designation: true,
            department: { select: { name: true } },
          },
        },
      },
      orderBy: [{ workDate: 'desc' }, { checkInAt: 'desc' }, { createdAt: 'desc' }],
    });

    const searchTerm = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const filteredRecords = searchTerm
      ? records.filter((rec) => {
          const hay = [
            rec.user?.name,
            rec.user?.username,
            rec.user?.designation,
            rec.checkInIsp,
            rec.checkInLocation,
            rec.checkInIp,
            rec.networkStatus,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(searchTerm);
        })
      : records;

    const headers = [
      'Date (IST)',
      'Employee Name',
      'Username',
      'Role',
      'Department',
      'Designation',
      'Check In (IST)',
      'Check Out (IST)',
      'Working Hours',
      'Status',
      'Verification',
      'Location',
      'ISP / Network',
      'IP Address',
    ];

    const lines = [
      headers.map(csvEscape).join(','),
      ...filteredRecords.map((rec) => {
        const dateCell = rec.workDate ? formatIstExcelDate(rec.workDate) : '';
        return [
          dateCell,
          csvEscape(rec.user?.name || ''),
          csvEscape(rec.user?.username || ''),
          csvEscape(rec.user?.role || ''),
          csvEscape(rec.user?.department?.name || ''),
          csvEscape(rec.user?.designation || ''),
          csvEscape(formatIstTimeStr(rec.checkInAt)),
          csvEscape(formatIstTimeStr(rec.checkOutAt)),
          csvEscape(formatDurationStr(rec.checkInAt, rec.checkOutAt)),
          csvEscape(rec.status || ''),
          csvEscape(rec.networkStatus || ''),
          csvEscape(rec.checkInLocation || ''),
          csvEscape(rec.checkInIsp || ''),
          csvEscape(rec.checkInIp || ''),
        ].join(',');
      }),
    ];

    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    const period = resolveAttendancePeriod(req);
    const filenameSlug = period
      ? period.labelSlug
      : req.query.date
      ? String(req.query.date)
      : req.query.startDate || req.query.endDate
      ? `${req.query.startDate || 'start'}_to_${req.query.endDate || getIstDateKey()}`
      : getIstDateKey();

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${filenameSlug}.csv"`);
    res.status(200).send(csvContent);
  } catch (error) {
    console.error('Export Attendance CSV Error:', error);
    res.status(500).json({ message: 'Error exporting attendance CSV' });
  }
};

export const importAttendance = async (req: AuthRequest, res: Response) => {
  try {
    if (!Array.isArray(req.body.records)) return res.status(400).json({ message: 'records must be an array' });
    let imported = 0;
    let skipped = 0;
    for (const row of req.body.records) {
      if (!row.userId || !row.workDate || !row.externalRef) {
        skipped++;
        continue;
      }
      const workDate = startOfIstDay(new Date(row.workDate));
      const user = await prisma.user.findFirst({
        where: {
          id: Number(row.userId),
          organizationId: req.user!.organizationId,
          isActive: true
        },
        select: { id: true }
      });
      if (!user) {
        skipped++;
        continue;
      }
      const existing = await prisma.attendance.findFirst({
        where: { userId: Number(row.userId), externalRef: String(row.externalRef), isDeleted: false }
      });
      if (existing) { skipped++; continue; }
      await prisma.attendance.create({
        data: {
          userId: Number(row.userId),
          workDate,
          checkInAt: row.checkInAt ? new Date(row.checkInAt) : null,
          checkOutAt: row.checkOutAt ? new Date(row.checkOutAt) : null,
          status: row.status || 'Present',
          source: row.source || 'Petpooja',
          externalRef: String(row.externalRef)
        }
      });
      imported++;
    }
    res.json({ imported, skipped });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error importing attendance' });
  }
};

const ALLOWED_LEAVE_TYPES = ['Casual', 'Sick', 'Earned', 'Unpaid', 'WFH'] as const;

const normalizeLeaveType = (raw?: unknown): string => {
  if (typeof raw !== 'string') return 'Casual';
  const cleaned = raw.trim();
  if (!cleaned) return 'Casual';
  const lower = cleaned.toLowerCase();
  if (lower === 'wfh' || lower === 'work from home' || lower === 'work-from-home') return 'WFH';
  const matched = ALLOWED_LEAVE_TYPES.find((t) => t.toLowerCase() === lower);
  return matched || 'Casual';
};

export const requestLeave = async (req: AuthRequest, res: Response) => {
  try {
    const actorRole = normalizeRole(req.user!.role);
    if (['SuperAdmin', 'Admin'].includes(actorRole)) {
      return res.status(403).json({ message: 'Admins and SuperAdmins only review Leave and WFH requests.' });
    }
    const rawStart = req.body.startDate;
    const rawEnd = req.body.endDate || req.body.startDate;
    if (!rawStart || !rawEnd) return res.status(400).json({ message: 'Start and end dates are required' });
    const startDate = new Date(rawStart);
    const endDate = new Date(rawEnd);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate) {
      return res.status(400).json({ message: 'Invalid leave/WFH date range' });
    }
    const leaveType = normalizeLeaveType(req.body.leaveType);
    const reason = typeof req.body.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : null;
    const leave = await prisma.leaveRequest.create({
      data: { userId: req.user!.id, leaveType, startDate, endDate, reason }
    });
    invalidateDashboardCache(req.user!.organizationId);

    // Notify Admins/SuperAdmins in-app (non-blocking)
    if (typeof (prisma as any).user?.findMany === 'function') {
      prisma.user
        .findMany({
          where: {
            organizationId: req.user!.organizationId,
            isActive: true,
            role: { in: ['SuperAdmin', 'Admin'] },
            id: { not: req.user!.id },
          },
          select: { id: true },
        })
        .then((reviewers) =>
          Promise.all(
            reviewers.map((r) =>
              createNotification({
                userId: r.id,
                title: leaveType === 'WFH' ? 'New WFH Request' : 'New Leave Request',
                message: `${req.user?.name || 'An employee'} requested ${leaveType === 'WFH' ? 'Work From Home (WFH)' : `${leaveType} Leave`} (${getIstDateKey(startDate)} to ${getIstDateKey(endDate)}).`,
                type: leaveType === 'WFH' ? 'wfh_request' : 'leave_request',
                entityType: 'leave',
                entityId: leave.id,
              })
            )
          )
        )
        .catch(() => {});
    }

    res.status(201).json(leave);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error submitting request' });
  }
};

export const getLeaveRequests = async (req: AuthRequest, res: Response) => {
  try {
    const privileged = ['SuperAdmin', 'Admin', 'OperationsManager', 'ProjectManager', 'TeamLead'].includes(
      normalizeRole(req.user!.role)
    );
    const requests = await prisma.leaveRequest.findMany({
      where: privileged
        ? { user: { organizationId: req.user!.organizationId } }
        : { userId: req.user!.id },
      include: {
        user: { select: { id: true, name: true, role: true, designation: true } },
        approver: { select: { id: true, name: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(requests);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error loading leave and WFH requests' });
  }
};

export const decideLeave = async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!['Approved', 'Rejected'].includes(req.body.status)) return res.status(400).json({ message: 'Status must be Approved or Rejected' });
    const existing = await prisma.leaveRequest.findFirst({
      where: { id, user: { organizationId: req.user!.organizationId } }
    });
    if (!existing) return res.status(404).json({ message: 'Request not found' });
    if (existing.status !== 'Pending') return res.status(409).json({ message: 'Request already decided' });
    const leave = await prisma.leaveRequest.update({
      where: { id },
      data: { status: req.body.status, approverId: req.user!.id }
    });
    invalidateDashboardCache(req.user!.organizationId);

    if (existing.userId) {
      void createNotification({
        userId: existing.userId,
        title: existing.leaveType === 'WFH' ? `WFH Request ${req.body.status}` : `Leave Request ${req.body.status}`,
        message: `Your ${existing.leaveType === 'WFH' ? 'Work From Home (WFH)' : `${existing.leaveType} Leave`} request (${getIstDateKey(existing.startDate)}) was ${req.body.status.toLowerCase()}.`,
        type: existing.leaveType === 'WFH' ? 'wfh_decision' : 'leave_decision',
        entityType: 'leave',
        entityId: leave.id,
      });
    }

    res.json(leave);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Error deciding request' });
  }
};
