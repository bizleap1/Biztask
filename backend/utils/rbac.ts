export const CANONICAL_ROLES = [
  'SuperAdmin',
  'Admin',
  'OperationsManager',
  'ProjectManager',
  'TeamLead',
  'SocialMediaManager',
  'Employee',
  'ClientUser',
] as const;

export const LEGACY_ROLES = [
  'Manager',
  'DevEmployee',
  'MediaEmployee',
  'Viewer',
] as const;

export const ALL_VALID_ROLES = [...CANONICAL_ROLES, ...LEGACY_ROLES] as const;

export type CanonicalRole = (typeof CANONICAL_ROLES)[number];

export function normalizeRole(role: string): string {
  if (role === 'Manager') {
    return 'OperationsManager';
  }
  if (role === 'DevEmployee' || role === 'MediaEmployee') {
    return 'Employee';
  }
  return role;
}

export function roleMatches(userRole: string, allowedRoles: string[]): boolean {
  if (allowedRoles.includes(userRole)) return true;
  const normalized = normalizeRole(userRole);
  const normalizedAllowedRoles = allowedRoles.map(normalizeRole);
  if (normalizedAllowedRoles.includes(normalized)) return true;

  // Existing Manager route policies are shared with the new organization Admin.
  return userRole === 'Admin' && normalizedAllowedRoles.includes('OperationsManager');
}

/**
 * Defines which roles an actor is permitted to create or assign.
 * - SuperAdmin: any valid role
 * - Admin: organization-level operational roles, employees, and clients
 * - Others: none
 */
export function canGrantRole(actorRole: string, targetRole: string): boolean {
  if (!(ALL_VALID_ROLES as readonly string[]).includes(targetRole)) {
    return false;
  }
  if (actorRole === 'SuperAdmin') {
    return true;
  }
  if (actorRole === 'Admin') {
    return ['OperationsManager', 'ProjectManager', 'TeamLead', 'SocialMediaManager', 'Employee', 'ClientUser'].includes(targetRole);
  }
  return false;
}

export function isStaffRole(role: string): boolean {
  return role !== 'ClientUser';
}

export function isEmployeeLevelRole(role: string): boolean {
  const normalized = normalizeRole(role);
  return normalized === 'Employee' || normalized === 'SocialMediaManager';
}

export function canAssignTaskToRole(actorRole: string, targetRole: string): boolean {
  if (targetRole === 'ClientUser' || targetRole === 'Viewer') {
    return false;
  }
  if (isEmployeeLevelRole(actorRole)) {
    return isEmployeeLevelRole(targetRole);
  }
  return true;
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
