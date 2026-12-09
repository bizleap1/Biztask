import api from './api';

export interface CheckInPayload {
  selfieDataUrl?: string;
  selfieUrl?: string;
  latitude?: number | null;
  longitude?: number | null;
  accuracy?: number | null;
}

export interface AttendanceQueryParams {
  date?: string;
  startDate?: string;
  endDate?: string;
  userId?: number;
}

export const attendanceService = {
  checkIn: async (payload: CheckInPayload = {}) => (await api.post('/attendance/check-in', payload)).data,
  checkOut: async () => (await api.post('/attendance/check-out')).data,
  getAttendance: async (params?: AttendanceQueryParams) =>
    (await api.get('/attendance', params ? { params } : undefined)).data,
  getLeave: async () => (await api.get('/attendance/leave')).data,
  requestLeave: async (payload: any) => (await api.post('/attendance/leave', payload)).data,
  decideLeave: async (id: number, status: 'Approved' | 'Rejected') =>
    (await api.post(`/attendance/leave/${id}/decision`, { status })).data,
  getOfficeNetwork: async () => (await api.get('/attendance/office-network')).data,
  registerOfficeNetwork: async (payload: { label?: string; replace?: boolean; latitude?: number; longitude?: number } = {}) =>
    (await api.post('/attendance/office-network', payload)).data,
};
