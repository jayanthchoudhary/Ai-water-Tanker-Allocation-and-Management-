import apiClient from './apiClient';

const deliveryApi = {
  getAll: async (params = {}) => {
    return apiClient.get('/deliveries', { params });
  },

  getById: async (id) => {
    return apiClient.get(`/deliveries/${id}`);
  },

  updateStatus: async (id, status, note = '') => {
    return apiClient.patch(`/deliveries/${id}/status`, { status, note });
  },

  getActive: async () => {
    return apiClient.get('/deliveries/active');
  },
};

export default deliveryApi;
