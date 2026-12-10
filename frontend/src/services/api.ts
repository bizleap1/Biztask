import axios, { AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

const getBaseUrl = () => {
  let url = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (!url) {
    return 'http://localhost:5000/api';
  }
  url = url.replace(/\/+$/, '');
  return url.endsWith('/api') ? url : `${url}/api`;
};

const api = axios.create({
  baseURL: getBaseUrl(),
  withCredentials: true,
  timeout: 25000,
});

// Fast in-memory GET cache (20s TTL) + in-flight request deduplication for sub-second tab switching
const GET_CACHE_TTL_MS = 20_000;
const getCache = new Map<string, { expiresAt: number; response: AxiosResponse }>();
const inFlightGets = new Map<string, Promise<AxiosResponse>>();

export const clearApiGetCache = () => {
  getCache.clear();
  inFlightGets.clear();
};

const buildGetCacheKey = (config: InternalAxiosRequestConfig): string => {
  const userStr = sessionStorage.getItem('user');
  let uid = 'anon';
  if (userStr) {
    try {
      uid = String(JSON.parse(userStr)?.id ?? 'anon');
    } catch {
      uid = 'anon';
    }
  }
  const paramsStr = config.params ? JSON.stringify(config.params) : '';
  return `${uid}:${config.baseURL || ''}${config.url || ''}?${paramsStr}`;
};

const shouldCacheGet = (config: InternalAxiosRequestConfig): boolean => {
  const method = (config.method || 'get').toLowerCase();
  if (method !== 'get') return false;
  if (config.responseType === 'blob' || config.responseType === 'arraybuffer') return false;
  const headers = AxiosHeaders.from(config.headers);
  if (headers.get('x-bypass-cache')) return false;
  const url = config.url || '';
  if (url.includes('/ping') || url.includes('/ready') || url.includes('/health') || url.includes('/export')) {
    return false;
  }
  return true;
};

const defaultAdapter = axios.getAdapter(axios.defaults.adapter);

api.defaults.adapter = async (config) => {
  if (!shouldCacheGet(config)) {
    return defaultAdapter(config);
  }
  const key = buildGetCacheKey(config);
  const hit = getCache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return {
      ...hit.response,
      config,
    };
  }
  const pending = inFlightGets.get(key);
  if (pending) {
    const shared = await pending;
    return { ...shared, config };
  }
  const reqPromise = defaultAdapter(config)
    .then((res) => {
      getCache.set(key, { expiresAt: Date.now() + GET_CACHE_TTL_MS, response: res });
      return res;
    })
    .finally(() => {
      inFlightGets.delete(key);
    });
  inFlightGets.set(key, reqPromise);
  return reqPromise;
};

api.interceptors.request.use(
  (config) => {
    const method = (config.method || 'get').toLowerCase();
    if (method !== 'get') {
      // Immediately invalidate cached GET entries whenever any mutation occurs
      clearApiGetCache();
    }
    const userStr = sessionStorage.getItem('user');
    if (userStr) {
      const user = JSON.parse(userStr);
      if (user.token) {
        config.headers.Authorization = `Bearer ${user.token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const isLoginRequest = error.config?.url?.includes('/auth/login');
    if (error.response && error.response.status === 401 && !isLoginRequest) {
      clearApiGetCache();
      sessionStorage.removeItem('user');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export const uploadFiles = async (files: File[]) => {
  const formData = new FormData();
  files.forEach(file => formData.append('files', file));
  
  const response = await api.post('/upload', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
  return response.data;
};

export const clearSystemData = async () => {
  const response = await api.delete('/system/clear-data');
  clearApiGetCache();
  return response.data;
};

export const flushFrontendData = async (scope: 'all' | '30d' = 'all') => {
  const response = await api.delete('/system/flush-data', { params: { scope } });
  clearApiGetCache();
  return response.data;
};

export const generateContentCalendar = async (promptData: any) => {
  const response = await api.post('/ai/generate-calendar', promptData);
  return response.data;
};

export default api;
