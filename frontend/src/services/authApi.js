import apiClient from './apiClient';

const authApi = {
  login: async (credentials) => {
    return apiClient.post('/auth/login', credentials);
  },

  register: async (payload) => {
    return apiClient.post('/auth/register', payload);
  },

  logout: async () => {
    return apiClient.post('/auth/logout');
  },

  getProfile: async () => {
    return apiClient.get('/auth/profile');
  },

  updateProfile: async (data) => {
    return apiClient.put('/auth/profile', data);
  },

  listUsers: async () => {
    return apiClient.get('/auth/users');
  },
};

export default authApi;
