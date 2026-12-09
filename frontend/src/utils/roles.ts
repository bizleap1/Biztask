export function normalizeRole(role: string): string {
  if (role === 'Manager') return 'OperationsManager';
  if (role === 'DevEmployee' || role === 'MediaEmployee') return 'Employee';
  return role;
}

export function isSocialMediaDesignation(designation?: string | null): boolean {
  const normalized = (designation || '').trim().toLowerCase();
  return normalized === 'social media manager' || normalized === 'smm';
}

export function hasContentCalendarAccess(role: string, designation?: string | null): boolean {
  const normalized = normalizeRole(role);
  if (normalized === 'ClientUser' || normalized === 'Viewer') {
    return false;
  }
  if (['SuperAdmin', 'Admin', 'TeamLead'].includes(normalized)) {
    return true;
  }
  if (role === 'SocialMediaManager') {
    return true;
  }
  return isSocialMediaDesignation(designation);
}

export function getRoleHome(role: string): string {
  return normalizeRole(role) === 'ClientUser' ? '/portal' : '/dashboard';
}
