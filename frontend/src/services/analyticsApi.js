import apiClient from './apiClient';

const analyticsApi = {
  getOverview: async (params = {}) => {
    return apiClient.get('/analytics/overview', { params });
  },

  getDashboardStats: async () => {
    return apiClient.get('/analytics/dashboard');
  },

  getOrderTrends: async (params = {}) => {
    return apiClient.get('/analytics/orders/trends', { params });
  },

  getDemandByArea: async () => {
    return apiClient.get('/analytics/demand/area');
  },

  getTankerUtilization: async () => {
    return apiClient.get('/analytics/tankers/utilization');
  },

  getDeliveryPerformance: async () => {
    return apiClient.get('/analytics/deliveries/performance');
  },

  getEmergencyStats: async () => {
    return apiClient.get('/analytics/emergency');
  },
};

export default analyticsApi;
