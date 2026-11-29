export function normalizeRole(role: string): string {
  if (role === 'Manager') return 'OperationsManager';
  if (role === 'DevEmployee' || role === 'MediaEmployee') return 'Employee';
  return role;
}

export function getRoleHome(role: string): string {
  return normalizeRole(role) === 'ClientUser' ? '/portal' : '/dashboard';
}
