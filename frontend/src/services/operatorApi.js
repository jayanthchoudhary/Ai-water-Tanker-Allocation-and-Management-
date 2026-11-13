import apiClient from './apiClient';

const operatorApi = {
  getZones: async () => {
    return apiClient.get('/operators/zones');
  },

  listOperators: async () => {
    return apiClient.get('/operators');
  },

  getMyHub: async () => {
    return apiClient.get('/operators/me');
  },

  routeOrder: async (orderId, operatorId, notes = '') => {
    return apiClient.post('/operators/route-order', {
      order_id: orderId,
      operator_id: operatorId,
      notes,
    });
  },

  autoRoute: async () => {
    return apiClient.post('/operators/auto-route');
  },

  assignDriver: async ({ order_id, driver_id, tanker_id, notes = '' }) => {
    return apiClient.post('/operators/assign-driver', {
      order_id,
      driver_id,
      tanker_id,
      notes,
    });
  },

  assignFleet: async ({ operator_id, driver_ids = [], tanker_ids = [] }) => {
    return apiClient.post('/operators/fleet/assign', {
      operator_id,
      driver_ids,
      tanker_ids,
    });
  },
};

export default operatorApi;

