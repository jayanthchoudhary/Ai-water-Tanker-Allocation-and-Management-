import apiClient from './apiClient';

const allocationApi = {
  getAll: async () => {
    return apiClient.get('/allocations');
  },

  runAllocation: async () => {
    return apiClient.post('/allocations/run', {}, { timeout: 60000 });
  },

  optimizeRoutes: async (commit = false, orderIds = null) => {
    return apiClient.post('/allocations/optimize', { commit, order_ids: orderIds }, { timeout: 60000 });
  },

  getActiveRoutes: async () => {
    return apiClient.get('/allocations/routes');
  },

  approve: async (allocationId) => {
    return apiClient.patch(`/allocations/${allocationId}/approve`);
  },
};

export default allocationApi;
