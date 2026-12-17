export interface BrandClientRef {
  id: number;
  name: string;
  companyName?: string | null;
}

const COMPLETED_STATUSES = new Set(['Approved', 'Completed']);

export const getClientBrandAliases = (client: BrandClientRef): string[] => {
  const raw = [client.name, client.companyName]
    .map((val) => (typeof val === 'string' ? val.trim() : ''))
    .filter((val) => val.length >= 2);
  const seen = new Set<string>();
  const aliases: string[] = [];
  for (const item of raw) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      aliases.push(item);
    }
  }
  return aliases;
};

/**
 * Strictly scopes tasks to the given client brand(s):
 * - Direct `clientId` match
 * - Project belongs to that client (`project.clientId`)
 * - Legacy unlinked task (`clientId === null`) whose `clientName` matches that client's name or companyName
 *
 * Tasks belonging to another client are NEVER included even if assigned to the same employee.
 */
export const buildClientTaskWhere = (clients: BrandClientRef[]): Record<string, any> => {
  const clientIds = clients.map((c) => c.id);
  const aliases = Array.from(
    new Set(clients.flatMap((c) => getClientBrandAliases(c)))
  );

  const orClauses: Record<string, any>[] = [
    { clientId: { in: clientIds } },
    { project: { clientId: { in: clientIds } } },
  ];

  if (aliases.length > 0) {
    orClauses.push({
      AND: [
        { clientId: null },
        {
          OR: aliases.map((alias) => ({
            clientName: { equals: alias, mode: 'insensitive' },
          })),
        },
      ],
    });
  }

  return {
    isDeleted: false,
    OR: orClauses,
  };
};

export const doesTaskBelongToClient = (
  task: {
    clientId?: number | null;
    clientName?: string | null;
    project?: { clientId?: number | null } | null;
  },
  client: BrandClientRef
): boolean => {
  if (task.clientId === client.id) return true;
  if (task.project?.clientId === client.id) return true;
  if (!task.clientId && task.clientName) {
    const lower = task.clientName.trim().toLowerCase();
    if (!lower) return false;
    return getClientBrandAliases(client).some((alias) => alias.toLowerCase() === lower);
  }
  return false;
};

export interface BrandAssignedMemberSummary {
  id: number;
  name: string;
  role?: string | null;
  designation?: string | null;
  openCount: number;
  completedCount: number;
  totalCount: number;
}

export const summarizeBrandTasks = (tasks: any[], now = new Date()) => {
  const nowMs = now.getTime();
  const next7Ms = nowMs + 7 * 24 * 60 * 60 * 1000;

  let completedCount = 0;
  let openCount = 0;
  let overdueCount = 0;
  let dueNext7DaysCount = 0;

  const teamMap = new Map<number, BrandAssignedMemberSummary>();

  for (const t of tasks) {
    const isDone = COMPLETED_STATUSES.has(t.status);
    if (isDone) {
      completedCount++;
    } else {
      openCount++;
      if (t.deadline) {
        const dueMs = new Date(t.deadline).getTime();
        if (!Number.isNaN(dueMs)) {
          if (dueMs < nowMs) overdueCount++;
          if (dueMs >= nowMs && dueMs <= next7Ms) dueNext7DaysCount++;
        }
      }
    }

    if (t.assignedTo?.id) {
      const existing = teamMap.get(t.assignedTo.id) || {
        id: t.assignedTo.id,
        name: t.assignedTo.name || 'Employee',
        role: t.assignedTo.role || null,
        designation: t.assignedTo.designation || null,
        openCount: 0,
        completedCount: 0,
        totalCount: 0,
      };
      existing.totalCount++;
      if (isDone) existing.completedCount++;
      else existing.openCount++;
      teamMap.set(t.assignedTo.id, existing);
    }
  }

  const totalTasks = tasks.length;
  const completionPct = totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;
  const assignedTeam = Array.from(teamMap.values()).sort(
    (a, b) => b.openCount - a.openCount || a.name.localeCompare(b.name)
  );

  return {
    totalTasks,
    completedCount,
    openCount,
    overdueCount,
    dueNext7DaysCount,
    completionPct,
    assignedTeam,
  };
};

export const computeClientHealth = (
  status: string,
  overdueCount: number
): 'On track' | 'At risk' | 'Paused' | 'Churned' => {
  if (status === 'Paused') return 'Paused';
  if (status === 'Churned') return 'Churned';
  if (status === 'At-Risk' || overdueCount >= 2) return 'At risk';
  return 'On track';
};

export const deriveServiceTags = (
  industry?: string | null,
  projects?: Array<{ name?: string | null }>
): string[] => {
  const tags: string[] = [];
  const seen = new Set<string>();

  const pushTag = (raw?: string | null) => {
    const val = (raw || '').trim();
    if (!val) return;
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tags.push(val);
    }
  };

  if (industry) {
    for (const part of industry.split(/[·,|/]+/)) {
      pushTag(part);
    }
  }
  if (Array.isArray(projects)) {
    for (const p of projects) {
      pushTag(p.name);
    }
  }
  return tags;
};
