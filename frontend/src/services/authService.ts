import api from './api';

export const authService = {
  changePassword: async (data: {
    oldPassword: string;
    newPassword: string;
    email?: string;
    whatsappNumber?: string;
  }) => {
    const response = await api.post('/auth/change-password', data);
    return response.data;
  },
  getMe: async () => {
    const response = await api.get('/auth/me');
    return response.data;
  },
  updateProfile: async (data: {
    email: string;
    whatsappNumber: string;
    phone?: string;
  }) => {
    const response = await api.put('/auth/profile', data);
    return response.data;
  },
};
