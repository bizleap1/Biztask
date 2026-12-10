import NodeCache from 'node-cache';

const isTestEnv = () => process.env.NODE_ENV === 'test';

// In-memory caches to eliminate redundant Neon PostgreSQL round-trips.
const authUserCache = new NodeCache({ stdTTL: 60, checkperiod: 90, useClones: false });
const dashboardCache = new NodeCache({ stdTTL: 60, checkperiod: 90, useClones: false });
const apiResponseCache = new NodeCache({ stdTTL: 25, checkperiod: 30, useClones: false });

export function getCachedAuthUser<T>(userId: number): T | undefined {
  if (isTestEnv()) return undefined;
  return authUserCache.get<T>(`u:${userId}`);
}

export function setCachedAuthUser<T>(userId: number, user: T): void {
  if (isTestEnv()) return;
  authUserCache.set(`u:${userId}`, user);
}

export function invalidateAuthUserCache(userId?: number): void {
  if (userId !== undefined) {
    authUserCache.del(`u:${userId}`);
  } else {
    authUserCache.flushAll();
  }
}

export function getCachedDashboard<T>(key: string): T | undefined {
  if (isTestEnv()) return undefined;
  return dashboardCache.get<T>(key);
}

export function setCachedDashboard<T>(key: string, data: T): void {
  if (isTestEnv()) return;
  dashboardCache.set(key, data);
}

export function getCachedApiResponse(key: string): { statusCode: number; body: unknown } | undefined {
  if (isTestEnv()) return undefined;
  return apiResponseCache.get<{ statusCode: number; body: unknown }>(key);
}

export function setCachedApiResponse(key: string, statusCode: number, body: unknown): void {
  if (isTestEnv()) return;
  apiResponseCache.set(key, { statusCode, body });
}

export function invalidateDashboardCache(organizationId?: number): void {
  if (organizationId === undefined) {
    dashboardCache.flushAll();
    apiResponseCache.flushAll();
    return;
  }
  const prefix = `org:${organizationId}:`;
  const dashKeys = dashboardCache.keys().filter(k => k.startsWith(prefix));
  if (dashKeys.length > 0) {
    dashboardCache.del(dashKeys);
  }
  const apiKeys = apiResponseCache.keys().filter(k => k.startsWith(prefix));
  if (apiKeys.length > 0) {
    apiResponseCache.del(apiKeys);
  }
}
