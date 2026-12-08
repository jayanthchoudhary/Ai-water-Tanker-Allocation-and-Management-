import apiClient from './apiClient';

const predictionApi = {
  getOverview: async (params = {}) => {
    return apiClient.get('/predictions/overview', { params });
  },

  getDailyPredictions: async (params = {}) => {
    return apiClient.get('/predictions/daily', { params });
  },

  getWeeklyPredictions: async (params = {}) => {
    return apiClient.get('/predictions/weekly', { params });
  },

  getMonthlyPredictions: async (params = {}) => {
    return apiClient.get('/predictions/monthly', { params });
  },

  getAreaWisePredictions: async (params = {}) => {
    return apiClient.get('/predictions/area-wise', { params });
  },

  getStoredPredictions: async (params = {}) => {
    return apiClient.get('/predictions/stored', { params });
  },

  generatePrediction: async (params = {}) => {
    return apiClient.post('/predictions/generate', params, { timeout: 60000 });
  },

  retrainModels: async (forceRefreshData = false) => {
    return apiClient.post('/predictions/retrain', null, {
      params: { force_refresh_data: forceRefreshData },
      timeout: 120000,
    });
  },
};

export default predictionApi;
