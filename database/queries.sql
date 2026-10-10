-- =============================================================================
-- AI Water Tanker Allocation & Management System
-- Dashboard & Analytics Queries
-- =============================================================================

USE water_tanker_db;

-- ---------------------------------------------------------------------------
-- Q1. Admin Dashboard KPIs (single-row summary)
-- ---------------------------------------------------------------------------
SELECT
    -- Orders
    COUNT(DISTINCT o.id)                                          AS total_orders,
    SUM(o.status = 'pending')                                     AS pending_orders,
    SUM(o.status = 'in_transit')                                  AS active_deliveries,
    SUM(o.status = 'delivered')                                   AS completed_deliveries,
    SUM(o.status = 'cancelled')                                   AS cancelled_orders,
    SUM(o.is_emergency = 1)                                       AS emergency_orders,
    -- Fleet
    COUNT(DISTINCT t.id)                                          AS total_tankers,
    SUM(t.status = 'available')                                   AS available_tankers,
    SUM(t.status = 'in_transit')                                  AS in_transit_tankers,
    SUM(t.status = 'under_maintenance')                           AS maintenance_tankers,
    -- Drivers
    COUNT(DISTINCT d.id)                                          AS total_drivers,
    SUM(d.availability_status = 'available')                      AS available_drivers,
    SUM(d.availability_status = 'on_duty')                        AS on_duty_drivers,
    -- Customers
    COUNT(DISTINCT c.id)                                          AS total_customers
FROM orders    o
CROSS JOIN tankers   t
CROSS JOIN drivers   d
CROSS JOIN customers c;


-- ---------------------------------------------------------------------------
-- Q2. Orders by Status (for pie/bar chart)
-- ---------------------------------------------------------------------------
SELECT
    status,
    COUNT(*) AS order_count,
    ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (), 2) AS percentage
FROM orders
GROUP BY status
ORDER BY order_count DESC;


-- ---------------------------------------------------------------------------
-- Q3. Daily Order Volume — last 30 days (for trend line chart)
-- ---------------------------------------------------------------------------
SELECT
    DATE(created_at)       AS order_date,
    COUNT(*)               AS total_orders,
    SUM(quantity_litres)   AS total_litres_ordered,
    SUM(is_emergency)      AS emergency_count
FROM orders
WHERE created_at >= CURDATE() - INTERVAL 30 DAY
GROUP BY DATE(created_at)
ORDER BY order_date;


-- ---------------------------------------------------------------------------
-- Q4. Top 5 High-Demand Areas (orders + predicted demand)
-- ---------------------------------------------------------------------------
SELECT
    l.area,
    l.city,
    COUNT(o.id)                               AS total_orders,
    SUM(o.quantity_litres)                    AS total_litres_ordered,
    ROUND(AVG(dp.predicted_demand_L), 0)      AS avg_predicted_demand_L
FROM locations l
LEFT JOIN orders          o  ON o.delivery_location_id = l.id
LEFT JOIN demand_predictions dp ON dp.area = l.area
GROUP BY l.area, l.city
ORDER BY total_orders DESC
LIMIT 5;


-- ---------------------------------------------------------------------------
-- Q5. Driver Performance Report
-- ---------------------------------------------------------------------------
SELECT
    u.name                              AS driver_name,
    d.total_deliveries,
    d.rating,
    d.availability_status,
    COUNT(del.id)                       AS deliveries_in_period,
    ROUND(AVG(
        TIMESTAMPDIFF(MINUTE, del.start_time, del.completion_time)
    ), 1)                               AS avg_delivery_time_min,
    SUM(del.delivery_status = 'completed')  AS successful,
    SUM(del.delivery_status = 'failed')     AS failed
FROM drivers d
JOIN users     u   ON u.id = d.user_id
LEFT JOIN deliveries del ON del.driver_id = d.id
    AND del.completion_time >= CURDATE() - INTERVAL 30 DAY
GROUP BY d.id, u.name, d.total_deliveries, d.rating, d.availability_status
ORDER BY d.rating DESC;


-- ---------------------------------------------------------------------------
-- Q6. Tanker Utilisation
-- ---------------------------------------------------------------------------
SELECT
    t.vehicle_number,
    t.capacity_litres,
    t.status,
    t.next_service_date,
    COUNT(del.id)                        AS total_trips,
    SUM(del.actual_quantity_litres)      AS total_litres_delivered,
    ROUND(
        SUM(del.actual_quantity_litres) / NULLIF(t.capacity_litres * COUNT(del.id), 0) * 100, 2
    )                                    AS avg_load_pct
FROM tankers t
LEFT JOIN deliveries del ON del.tanker_id = t.id
    AND del.completion_time >= CURDATE() - INTERVAL 30 DAY
GROUP BY t.id, t.vehicle_number, t.capacity_litres, t.status, t.next_service_date
ORDER BY total_trips DESC;


-- ---------------------------------------------------------------------------
-- Q7. AI Demand Prediction Accuracy (MAE + RMSE per model/version)
-- ---------------------------------------------------------------------------
SELECT
    model_name,
    model_version,
    COUNT(*)                                                                   AS predictions_made,
    SUM(actual_demand_L IS NOT NULL)                                           AS predictions_evaluated,
    ROUND(AVG(ABS(prediction_error)), 0)                                       AS mean_absolute_error_L,
    ROUND(SQRT(AVG(prediction_error * prediction_error)), 0)                   AS rmse_L,
    ROUND(AVG(ABS(prediction_error) / NULLIF(actual_demand_L, 0) * 100), 2)   AS mape_pct
FROM demand_predictions
WHERE actual_demand_L IS NOT NULL
GROUP BY model_name, model_version
ORDER BY mape_pct;


-- ---------------------------------------------------------------------------
-- Q8. Predicted vs Actual Demand by Area (for comparison chart)
-- ---------------------------------------------------------------------------
SELECT
    area,
    prediction_date,
    SUM(predicted_demand_L)   AS predicted_litres,
    SUM(actual_demand_L)      AS actual_litres,
    SUM(prediction_error)     AS total_error
FROM demand_predictions
WHERE prediction_date BETWEEN CURDATE() - INTERVAL 7 DAY AND CURDATE()
GROUP BY area, prediction_date
ORDER BY area, prediction_date;


-- ---------------------------------------------------------------------------
-- Q9. Order to Delivery SLA Tracking (allocation response time)
-- ---------------------------------------------------------------------------
SELECT
    o.id                                                          AS order_id,
    o.priority,
    o.is_emergency,
    o.created_at                                                  AS order_placed_at,
    a.allocated_at,
    TIMESTAMPDIFF(MINUTE, o.created_at, a.allocated_at)          AS allocation_lag_min,
    del.start_time,
    del.completion_time,
    TIMESTAMPDIFF(MINUTE, del.start_time, del.completion_time)   AS delivery_duration_min
FROM orders o
LEFT JOIN allocations a  ON a.order_id  = o.id
LEFT JOIN deliveries  del ON del.order_id = o.id
ORDER BY o.created_at DESC
LIMIT 50;


-- ---------------------------------------------------------------------------
-- Q10. Revenue / Water Volume Summary (monthly)
-- ---------------------------------------------------------------------------
SELECT
    DATE_FORMAT(o.created_at, '%Y-%m')     AS month,
    COUNT(o.id)                            AS total_orders,
    SUM(o.quantity_litres)                 AS total_litres_ordered,
    SUM(CASE WHEN o.status = 'delivered'
             THEN del.actual_quantity_litres ELSE 0 END) AS total_litres_delivered,
    SUM(o.is_emergency)                    AS emergency_orders
FROM orders o
LEFT JOIN deliveries del ON del.order_id = o.id
GROUP BY DATE_FORMAT(o.created_at, '%Y-%m')
ORDER BY month DESC
LIMIT 12;


-- ---------------------------------------------------------------------------
-- Q11. Pending Orders with AI-suggested Priority Score
--      (Used by allocation engine to pick next order to allocate)
-- ---------------------------------------------------------------------------
SELECT
    o.id              AS order_id,
    u.name            AS customer_name,
    l.area,
    o.quantity_litres,
    o.purpose,
    o.priority,
    o.is_emergency,
    o.requested_datetime,
    TIMESTAMPDIFF(HOUR, NOW(), o.requested_datetime) AS hours_until_requested,
    -- Simple rule-based priority score (replace with ML score from Python)
    ROUND(
          (CASE o.priority WHEN 'critical' THEN 4 WHEN 'high' THEN 3
                           WHEN 'normal'   THEN 2 ELSE 1 END)
        * (1 + o.is_emergency * 2)                          -- emergency triples weight
        / GREATEST(1, TIMESTAMPDIFF(HOUR, NOW(), o.requested_datetime))
    , 4) AS priority_score
FROM orders   o
JOIN customers c ON c.id = o.customer_id
JOIN users    u  ON u.id = c.user_id
JOIN locations l ON l.id = o.delivery_location_id
WHERE o.status = 'pending'
ORDER BY priority_score DESC, o.requested_datetime ASC;


-- ---------------------------------------------------------------------------
-- Q12. Available Tankers Closest to a Delivery Location
--      (Haversine distance — used by AI allocation engine)
-- ---------------------------------------------------------------------------
-- Replace @target_lat / @target_lon with the delivery location coordinates.
SET @target_lat  = 13.03990000;   -- T. Nagar
SET @target_lon  = 80.23360000;

SELECT
    t.id                AS tanker_id,
    t.vehicle_number,
    t.capacity_litres,
    d.id                AS driver_id,
    u.name              AS driver_name,
    d.rating            AS driver_rating,
    ROUND(
        6371 * ACOS(
            COS(RADIANS(@target_lat)) * COS(RADIANS(COALESCE(t.current_latitude, l.latitude)))
            * COS(RADIANS(COALESCE(t.current_longitude, l.longitude)) - RADIANS(@target_lon))
            + SIN(RADIANS(@target_lat)) * SIN(RADIANS(COALESCE(t.current_latitude, l.latitude)))
        ), 3
    )                   AS distance_km
FROM tankers   t
JOIN drivers   d  ON d.id  = t.assigned_driver_id
JOIN users     u  ON u.id  = d.user_id
LEFT JOIN locations l ON l.id = t.current_location_id
WHERE t.status = 'available'
  AND d.availability_status = 'available'
ORDER BY distance_km ASC
LIMIT 10;
