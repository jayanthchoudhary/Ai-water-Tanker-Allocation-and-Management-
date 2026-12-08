import apiClient from './apiClient';

const tankerApi = {
  getAll: async (params = {}) => {
    return apiClient.get('/tankers', { params });
  },

  getById: async (id) => {
    return apiClient.get(`/tankers/${id}`);
  },

  create: async (data) => {
    return apiClient.post('/tankers', data);
  },

  update: async (id, data) => {
    return apiClient.put(`/tankers/${id}`, data);
  },

  getAvailable: async () => {
    return apiClient.get('/tankers/available');
  },

  updateLocation: async (tankerId, latitude, longitude) => {
    return apiClient.patch(`/tankers/${tankerId}/location`, { latitude, longitude });
  },
};

export default tankerApi;
