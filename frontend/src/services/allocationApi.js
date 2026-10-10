import apiClient from './apiClient';

const allocationApi = {
  getAll: async () => {
    return apiClient.get('/allocations');
  },

  runAllocation: async () => {
    return apiClient.post('/allocations/run');
  },

  approve: async (allocationId) => {
    return apiClient.patch(`/allocations/${allocationId}/approve`);
  },
};

export default allocationApi;
