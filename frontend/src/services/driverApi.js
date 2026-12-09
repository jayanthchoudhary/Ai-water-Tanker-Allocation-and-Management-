import apiClient from './apiClient';

const driverApi = {
  getMe: async () => {
    return apiClient.get('/drivers/me');
  },

  getAll: async (params = {}) => {
    return apiClient.get('/drivers', { params });
  },

  getById: async (id) => {
    return apiClient.get(`/drivers/${id}`);
  },

  getAvailable: async () => {
    return apiClient.get('/drivers/available');
  },

  updateStatus: async (id, status) => {
    return apiClient.patch(`/drivers/${id}/status`, { status });
  },

  updateZone: async (zone) => {
    return apiClient.put('/drivers/me/zone', { zone });
  },

  updateMyLocation: async (latitude, longitude) => {
    return apiClient.patch('/drivers/me/location', { latitude, longitude });
  },

  setPresence: async (isOnline) => {
    return apiClient.post('/drivers/me/presence', { is_online: Boolean(isOnline) });
  },
};

export default driverApi;
