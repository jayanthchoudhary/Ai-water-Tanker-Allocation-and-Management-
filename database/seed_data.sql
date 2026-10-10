-- =============================================================================
-- AI Water Tanker Allocation & Management System
-- Seed Data  (safe to re-run: INSERT IGNORE)
-- Passwords below are the bcrypt hash of "Password@123"
-- =============================================================================

USE water_tanker_db;

SET FOREIGN_KEY_CHECKS = 0;

-- ---------------------------------------------------------------------------
-- 1. USERS
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO users (id, name, email, password_hash, role, phone, status) VALUES
-- Admin
(1, 'Admin User',       'admin@watertanker.com',    'admin123', 'admin',    '9000000001', 'active'),
-- Customers
(2, 'Rajan Pillai',     'rajan@gmail.com',          'rajan123', 'customer', '9876543210', 'active'),
(3, 'Meena Krishnan',   'meena.krishnan@gmail.com', 'meena123', 'customer', '9876543211', 'active'),
-- Drivers
(4, 'Selvam Kumar',     'selvam.driver@gmail.com',  'selvam123', 'driver',   '9500001001', 'active'),
(5, 'Balan Murugan',    'balan.driver@gmail.com',   'balan123', 'driver',   '9500001002', 'active');


-- ---------------------------------------------------------------------------
-- 2. LOCATIONS
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO locations (id, address, area, city, latitude, longitude, pincode, landmark) VALUES
(1, 'Water Board Depot, Anna Salai',       'Anna Salai',     'Chennai', 13.07580000,  80.27010000, '600002', 'Near Spencers'),
(2, '12, Gandhi Nagar, T. Nagar',          'T. Nagar',       'Chennai', 13.03990000,  80.23360000, '600017', 'Near Pondy Bazaar'),
(3, '45, Velachery Main Road',             'Velachery',      'Chennai', 12.97890000,  80.22020000, '600042', 'Near Velachery MRTS'),
(4, '78, Porur Link Road',                 'Porur',          'Chennai', 13.03640000,  80.15780000, '600116', 'Near Porur Junction'),
(5, '23, ECR, Sholinganallur',             'Sholinganallur', 'Chennai', 12.89900000,  80.22800000, '600119', 'Near Toll Plaza'),
(6, 'Driver Depot, Tambaram',              'Tambaram',       'Chennai', 12.92270000,  80.12740000, '600045', 'Tambaram Bus Stand');


-- ---------------------------------------------------------------------------
-- 3. CUSTOMERS
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO customers (id, user_id, address, preferred_location_id, total_orders, loyalty_points) VALUES
(1, 2, '12, Gandhi Nagar, T. Nagar, Chennai - 600017',    2, 5, 120),
(2, 3, '45, Velachery Main Road, Chennai - 600042',        3, 3, 60);


-- ---------------------------------------------------------------------------
-- 4. DRIVERS
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO drivers (id, user_id, license_number, license_expiry, experience_years, availability_status, current_location_id, rating, total_deliveries) VALUES
(1, 4, 'TN01-20180012345', '2028-06-30', 8, 'available', 1, 4.80, 320),
(2, 5, 'TN01-20200056789', '2030-12-31', 5, 'available', 6, 4.65, 180);


-- ---------------------------------------------------------------------------
-- 5. TANKERS
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO tankers (id, vehicle_number, capacity_litres, current_location_id, status, assigned_driver_id, manufacture_year, last_service_date, next_service_date, fuel_type) VALUES
(1, 'TN09AB1234', 10000, 1, 'available', 1, 2019, '2026-08-01', '2026-11-01', 'diesel'),
(2, 'TN09CD5678', 8000,  1, 'available', 2, 2021, '2026-07-15', '2026-10-15', 'diesel'),
(3, 'TN09EF9012', 12000, 6, 'available', NULL, 2022, '2026-09-01', '2026-12-01', 'cng');


-- ---------------------------------------------------------------------------
-- 6. ORDERS
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO orders (id, customer_id, delivery_location_id, quantity_litres, purpose, priority, is_emergency, requested_datetime, status, special_notes) VALUES
(1, 1, 2, 5000,  'residential', 'normal',   0, '2026-09-28 09:00:00', 'pending',   'Morning delivery preferred'),
(2, 2, 3, 8000,  'commercial',  'high',     0, '2026-09-28 11:00:00', 'pending',   'Office building, use rear entrance'),
(3, 1, 4, 10000, 'residential', 'critical', 1, '2026-09-27 14:00:00', 'allocated', 'EMERGENCY: No water for 2 days'),
(4, 2, 5, 4000,  'residential', 'low',      0, '2026-09-30 10:00:00', 'pending',   NULL);


-- ---------------------------------------------------------------------------
-- 7. ALLOCATIONS  (order 3 has been allocated)
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO allocations (id, order_id, tanker_id, driver_id, allocated_at, estimated_distance_km, estimated_travel_min, allocation_status, allocation_score, allocation_reason, allocated_by) VALUES
(1, 3, 1, 1, '2026-09-27 12:30:00', 18.500, 35, 'active', 0.9250,
 'Emergency flag boosted priority. Tanker TN09AB1234 nearest available (18.5 km). Driver rating 4.8.',
 1);


-- ---------------------------------------------------------------------------
-- 8. DELIVERIES  (linked to allocation 1)
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO deliveries (id, order_id, allocation_id, tanker_id, driver_id, pickup_location_id, destination_location_id, start_time, arrived_at_pickup_time, departed_pickup_time, delivery_status, actual_quantity_litres) VALUES
(1, 3, 1, 1, 1, 1, 4, '2026-09-27 13:00:00', '2026-09-27 13:15:00', '2026-09-27 13:45:00', 'en_route_delivery', NULL);


-- ---------------------------------------------------------------------------
-- 9. ORDER STATUS HISTORY
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO order_status_history (order_id, previous_status, new_status, changed_by, change_reason, changed_at) VALUES
(3, NULL,        'pending',   2, 'Order placed by customer',           '2026-09-27 12:00:00'),
(3, 'pending',   'confirmed', 1, 'Admin confirmed emergency order',    '2026-09-27 12:15:00'),
(3, 'confirmed', 'allocated', 1, 'AI engine allocated tanker+driver',  '2026-09-27 12:30:00'),
(3, 'allocated', 'in_transit', NULL, 'Driver started journey (system)', '2026-09-27 13:00:00');


-- ---------------------------------------------------------------------------
-- 10. DEMAND PREDICTIONS
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO demand_predictions (id, location_id, area, city, prediction_date, predicted_demand_L, actual_demand_L, model_name, model_version, confidence_score) VALUES
(1, 2, 'T. Nagar',       'Chennai', '2026-09-27', 45000,  43500, 'random_forest_v2', '2.1.0', 0.8750),
(2, 3, 'Velachery',      'Chennai', '2026-09-27', 62000,  NULL,  'random_forest_v2', '2.1.0', 0.8910),
(3, 4, 'Porur',          'Chennai', '2026-09-27', 38000,  NULL,  'random_forest_v2', '2.1.0', 0.8420),
(4, 5, 'Sholinganallur', 'Chennai', '2026-09-27', 51000,  NULL,  'random_forest_v2', '2.1.0', 0.9010),
(5, 2, 'T. Nagar',       'Chennai', '2026-09-28', 48000,  NULL,  'random_forest_v2', '2.1.0', 0.8680);


-- ---------------------------------------------------------------------------
-- 11. PRIORITY RULES
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO priority_rules (id, rule_name, rule_key, description, rule_type, conditions, weight, is_active, created_by) VALUES
(1, 'Emergency Boost',       'emergency_order_boost',    'Multiply priority score for emergency orders',            'order_priority',    '{"field":"is_emergency","op":"eq","value":1}',                     3.0000, 1, 1),
(2, 'Critical Priority Boost','critical_priority_boost', 'Boost orders with critical priority label',               'order_priority',    '{"field":"priority","op":"eq","value":"critical"}',                2.0000, 1, 1),
(3, 'Nearest Tanker Weight', 'nearest_tanker_weight',    'Favour tankers with shorter estimated travel distance',   'allocation_weight', '{"field":"estimated_distance_km","op":"lte","value":20}',          1.5000, 1, 1),
(4, 'High Rating Driver',    'high_rating_driver',       'Prefer drivers with rating >= 4.5 for critical orders',   'allocation_weight', '{"field":"driver_rating","op":"gte","value":4.5}',                 1.2000, 1, 1),
(5, 'Peak Demand Boost',     'peak_demand_boost',        'Increase priority in areas with predicted demand > 50000','demand_boost',      '{"field":"predicted_demand_L","op":"gt","value":50000}',           1.3000, 1, 1);


-- ---------------------------------------------------------------------------
-- 12. AUDIT LOGS (sample entries)
-- ---------------------------------------------------------------------------
INSERT IGNORE INTO audit_logs (id, user_id, action, entity_type, entity_id, new_values, ip_address) VALUES
(1, 2,    'ORDER_CREATED',     'orders',      3, '{"status":"pending","quantity_litres":10000,"is_emergency":1}',  '192.168.1.10'),
(2, 1,    'ORDER_CONFIRMED',   'orders',      3, '{"status":"confirmed"}',                                          '192.168.1.1'),
(3, NULL, 'ORDER_ALLOCATED',   'allocations', 1, '{"tanker_id":1,"driver_id":1,"allocation_score":0.9250}',        NULL),
(4, 4,    'DELIVERY_STARTED',  'deliveries',  1, '{"delivery_status":"en_route_delivery"}',                        '10.0.0.5');


SET FOREIGN_KEY_CHECKS = 1;
