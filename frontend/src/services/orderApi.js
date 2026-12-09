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

  geocode: async (address) => {
    return apiClient.post('/orders/geocode', { address });
  },

  suggestLocations: async (q, limit = 5) => {
    return apiClient.get('/orders/geocode/suggest', { params: { q, limit } });
  },

  autoDispatchAll: async () => {
    return apiClient.post('/orders/auto-dispatch');
  },

  autoDispatchOrder: async (id) => {
    return apiClient.post(`/orders/${id}/auto-dispatch`);
  },
};

export default orderApi;
