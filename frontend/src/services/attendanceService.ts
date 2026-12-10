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
  search?: string;
}

export const attendanceService = {
  checkIn: async (payload: CheckInPayload = {}) => (await api.post('/attendance/check-in', payload)).data,
  checkOut: async () => (await api.post('/attendance/check-out')).data,
  getAttendance: async (params?: AttendanceQueryParams) =>
    (await api.get('/attendance', params ? { params } : undefined)).data,
  exportAttendanceCsv: async (params?: AttendanceQueryParams) => {
    const response = await api.get('/attendance/export', {
      params,
      responseType: 'blob',
    });
    const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    const suffix = params?.date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    link.href = url;
    link.setAttribute('download', `attendance-${suffix}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
  getLeave: async () => (await api.get('/attendance/leave')).data,
  requestLeave: async (payload: any) => (await api.post('/attendance/leave', payload)).data,
  decideLeave: async (id: number, status: 'Approved' | 'Rejected') =>
    (await api.post(`/attendance/leave/${id}/decision`, { status })).data,
  getOfficeNetwork: async () => (await api.get('/attendance/office-network')).data,
  registerOfficeNetwork: async (payload: { label?: string; replace?: boolean; latitude?: number; longitude?: number } = {}) =>
    (await api.post('/attendance/office-network', payload)).data,
};
