import apiClient from './apiClient';

const predictionApi = {
  getDailyPredictions: async () => {
    return apiClient.get('/predictions/daily');
  },

  getWeeklyPredictions: async () => {
    // Not yet implemented server-side; return daily grouped by week
    return apiClient.get('/predictions/daily');
  },

  getAreaWisePredictions: async () => {
    return apiClient.get('/predictions/area-wise');
  },

  generatePrediction: async (params = {}) => {
    return apiClient.post('/predictions/generate', params);
  },
};

export default predictionApi;
