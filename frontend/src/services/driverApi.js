import apiClient from './apiClient';

const driverApi = {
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
};

export default driverApi;
