export interface MiniLogEntry {
  status: 'Present' | 'Leave';
  checkInAt?: string | null;
  checkOutAt?: string | null;
  location?: string | null;
  leaveType?: string | null;
}

export type MiniLogMap = Record<string, MiniLogEntry>;

const storageKey = (userId: number | string) => `bizleap_att_minilog_u${userId}`;

export const toIstKey = (value: string | Date): string =>
  new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const readMiniLog = (userId?: number | string | null): MiniLogMap => {
  if (!userId) return {};
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const writeMiniLog = (userId: number | string, next: MiniLogMap) => {
  if (!userId) return;
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
};

export const syncTodayIntoMiniLog = (
  userId?: number | string | null,
  todayAtt?: {
    workDate?: string;
    checkInAt?: string | null;
    checkOutAt?: string | null;
    checkInLocation?: string | null;
  } | null
): MiniLogMap => {
  if (!userId) return {};
  const map = readMiniLog(userId);
  if (todayAtt?.checkInAt) {
    const key =
      typeof todayAtt.workDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(todayAtt.workDate)
        ? todayAtt.workDate.slice(0, 10)
        : toIstKey(todayAtt.checkInAt);
    map[key] = {
      status: 'Present',
      checkInAt: todayAtt.checkInAt,
      checkOutAt: todayAtt.checkOutAt || null,
      location: todayAtt.checkInLocation || null,
    };
    writeMiniLog(userId, map);
  }
  return map;
};

export const syncRecordsAndLeavesIntoMiniLog = (
  userId: number | string | null | undefined,
  records: any[],
  leaves: any[]
): MiniLogMap => {
  if (!userId) return {};
  const map = readMiniLog(userId);
  const uid = Number(userId);

  for (const leave of leaves) {
    if (leave.userId !== uid && leave.user?.id !== uid) continue;
    if (leave.status !== 'Approved') continue;
    if (!leave.startDate || !leave.endDate) continue;
    const startKey = toIstKey(leave.startDate);
    const endKey = toIstKey(leave.endDate);
    const cursor = new Date(`${startKey}T00:00:00Z`);
    const endDt = new Date(`${endKey}T00:00:00Z`);
    while (cursor <= endDt) {
      const k = cursor.toISOString().slice(0, 10);
      if (!map[k]) {
        map[k] = { status: 'Leave', leaveType: leave.leaveType || 'Leave' };
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }

  for (const rec of records) {
    if (rec.userId !== uid && rec.user?.id !== uid) continue;
    if (!rec.checkInAt && rec.status !== 'Present') continue;
    const key =
      typeof rec.workDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rec.workDate)
        ? rec.workDate.slice(0, 10)
        : toIstKey(rec.checkInAt || rec.workDate);
    map[key] = {
      status: 'Present',
      checkInAt: rec.checkInAt || null,
      checkOutAt: rec.checkOutAt || null,
      location: rec.checkInLocation || null,
    };
  }

  writeMiniLog(userId, map);
  return map;
};
