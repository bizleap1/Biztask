import dns from 'dns';
import { Request } from 'express';
import NodeCache from 'node-cache';

const ipInfoCache = new NodeCache({ stdTTL: 3600, checkperiod: 600, useClones: false });
const geoAddressCache = new NodeCache({ stdTTL: 7200, checkperiod: 600, useClones: false });

export interface NetworkLocationInfo {
  ip: string;
  isp: string | null;
  hostname: string | null;
  location: string | null;
  ipLatitude: number | null;
  ipLongitude: number | null;
}

export function normalizeIp(rawIp: string): string {
  const trimmed = rawIp.trim();
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

export function isPrivateOrLocalIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === '::1' || ip === '127.0.0.1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) {
    return true;
  }
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function extractClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) {
    return normalizeIp(cfIp);
  }
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    const parts = forwarded.split(',').map(p => normalizeIp(p)).filter(Boolean);
    const firstPublic = parts.find(p => !isPrivateOrLocalIp(p));
    if (firstPublic) return firstPublic;
    if (parts[0]) return parts[0];
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return normalizeIp(realIp);
  }
  return normalizeIp(req.ip || req.socket?.remoteAddress || 'unknown');
}

async function reverseDnsLookup(ip: string): Promise<string | null> {
  try {
    const timeoutPromise = new Promise<null>(resolve => setTimeout(() => resolve(null), 750));
    const lookupPromise = dns.promises.reverse(ip).then(hosts => hosts[0] || null).catch(() => null);
    return await Promise.race([lookupPromise, timeoutPromise]);
  } catch {
    return null;
  }
}

async function geoLookupIp(ip: string): Promise<{
  isp: string | null;
  location: string | null;
  ipLatitude: number | null;
  ipLongitude: number | null;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1000);
  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { isp: null, location: null, ipLatitude: null, ipLongitude: null };
    }
    const data: any = await res.json();
    if (data && data.success === false) {
      return { isp: null, location: null, ipLatitude: null, ipLongitude: null };
    }
    const ispName = data?.connection?.isp || data?.connection?.org || null;
    const locParts = [data?.city, data?.region, data?.country_code].filter(Boolean);
    return {
      isp: ispName ? String(ispName) : null,
      location: locParts.length ? locParts.join(', ') : null,
      ipLatitude: typeof data?.latitude === 'number' ? data.latitude : null,
      ipLongitude: typeof data?.longitude === 'number' ? data.longitude : null,
    };
  } catch {
    return { isp: null, location: null, ipLatitude: null, ipLongitude: null };
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupIpNetworkInfo(ip: string): Promise<NetworkLocationInfo> {
  if (!ip || ip === 'unknown' || isPrivateOrLocalIp(ip)) {
    return {
      ip: ip || 'unknown',
      isp: 'Local / Private Network',
      hostname: null,
      location: 'Localhost / LAN',
      ipLatitude: null,
      ipLongitude: null,
    };
  }

  const cached = ipInfoCache.get<NetworkLocationInfo>(ip);
  if (cached) return cached;

  const [hostname, geo] = await Promise.all([
    reverseDnsLookup(ip),
    geoLookupIp(ip),
  ]);

  const result = {
    ip,
    isp: geo.isp,
    hostname,
    location: geo.location,
    ipLatitude: geo.ipLatitude,
    ipLongitude: geo.ipLongitude,
  };
  ipInfoCache.set(ip, result);
  return result;
}

export async function reverseGeocodeCoordinates(latitude: number, longitude: number): Promise<string | null> {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const cacheKey = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
  const cached = geoAddressCache.get<string>(cacheKey);
  if (cached) return cached;

  const tryNominatim = async (): Promise<string | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1100);
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}&zoom=18&addressdetails=1`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'BizLeap-Attendance/1.0',
        },
      });
      if (!res.ok) return null;
      const data: any = await res.json();
      const addr = data?.address;
      if (addr) {
        const parts = [
          addr.house_number && addr.road ? `${addr.house_number} ${addr.road}` : addr.road || addr.building || addr.amenity,
          addr.neighbourhood || addr.suburb || addr.residential || addr.quarter,
          addr.city || addr.town || addr.village || addr.state_district,
          addr.state,
          addr.postcode,
        ]
          .map((v: any) => (typeof v === 'string' ? v.trim() : ''))
          .filter(Boolean);
        const deduped = Array.from(new Set(parts));
        if (deduped.length > 0) return deduped.join(', ');
      }
      if (typeof data?.display_name === 'string' && data.display_name.trim()) {
        return data.display_name.split(',').slice(0, 4).map((s: string) => s.trim()).join(', ');
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const tryBigDataCloud = async (): Promise<string | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1100);
    try {
      const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&localityLanguage=en`;
      const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      const data: any = await res.json();
      const parts = [data?.locality, data?.city, data?.principalSubdivision, data?.postcode]
        .map((v: any) => (typeof v === 'string' ? v.trim() : ''))
        .filter(Boolean);
      const deduped = Array.from(new Set(parts));
      return deduped.length > 0 ? deduped.join(', ') : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const [nominatimAddr, bigDataAddr] = await Promise.all([tryNominatim(), tryBigDataCloud()]);
  const resolved = nominatimAddr || bigDataAddr;
  if (resolved) {
    geoAddressCache.set(cacheKey, resolved);
  }
  return resolved;
}

export function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function evaluateOfficeVerification(params: {
  ip: string;
  latitude?: number | null;
  longitude?: number | null;
  allowedIpsRaw?: string | null;
  officeCoordsRaw?: string | null;
}): string {
  const allowedIps = (params.allowedIpsRaw || '')
    .split(',')
    .map(s => normalizeIp(s))
    .filter(Boolean);

  if (allowedIps.length > 0 && allowedIps.includes(normalizeIp(params.ip))) {
    return 'Office Wi-Fi Verified';
  }

  if (params.officeCoordsRaw && params.latitude != null && params.longitude != null) {
    const [oLatStr, oLngStr, oRadStr] = params.officeCoordsRaw.split(',').map(s => s.trim());
    const oLat = Number(oLatStr);
    const oLng = Number(oLngStr);
    const radius = Number(oRadStr) > 0 ? Number(oRadStr) : 250;
    if (Number.isFinite(oLat) && Number.isFinite(oLng)) {
      const dist = haversineDistanceMeters(params.latitude, params.longitude, oLat, oLng);
      if (dist <= radius) {
        return `Office GPS Verified (${Math.round(dist)}m)`;
      }
      if (allowedIps.length === 0) {
        return `Outside Office (${Math.round(dist)}m away)`;
      }
    }
  }

  if (allowedIps.length > 0) {
    return 'Outside Office Network';
  }

  return 'Network Logged (Office IP Not Set)';
}
