import apiClient from './apiClient';

const orderApi = {
  getAll: async (params = {}) => {
    return apiClient.get('/orders', { params });
  },

  getById: async (id) => {
    return apiClient.get(`/orders/${id}`);
  },

  create: async (data) => {
    return apiClient.post('/orders', data);
  },

  update: async (id, data) => {
    return apiClient.put(`/orders/${id}`, data);
  },

  cancel: async (id) => {
    return apiClient.patch(`/orders/${id}/cancel`);
  },
};

export default orderApi;
