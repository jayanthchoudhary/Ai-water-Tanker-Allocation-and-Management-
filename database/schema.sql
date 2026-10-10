-- =============================================================================
-- AI Water Tanker Allocation & Management System
-- MySQL 8 Production Schema
-- Engine: InnoDB | Charset: utf8mb4 | Collation: utf8mb4_unicode_ci
-- Version: 1.0.0
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Database Setup
-- ---------------------------------------------------------------------------
CREATE DATABASE IF NOT EXISTS water_tanker_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE water_tanker_db;

-- Disable FK checks during creation so tables can be created in any order
SET FOREIGN_KEY_CHECKS = 0;


-- =============================================================================
-- TABLE 1: users
-- Central authentication & role table for admin, customer, driver accounts.
-- =============================================================================
CREATE TABLE IF NOT EXISTS users (
    id              INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    name            VARCHAR(120)    NOT NULL,
    email           VARCHAR(191)    NOT NULL,
    password_hash   VARCHAR(255)    NOT NULL,                          -- bcrypt / argon2; NEVER plain text
    role            ENUM('admin','customer','driver') NOT NULL,
    phone           VARCHAR(20)     NULL,
    status          ENUM('active','inactive','suspended') NOT NULL DEFAULT 'active',
    created_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE  KEY uq_users_email  (email),
    INDEX   idx_users_role      (role),
    INDEX   idx_users_status    (status),
    INDEX   idx_users_phone     (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Central authentication table for all user roles';


-- =============================================================================
-- TABLE 2: locations
-- Normalised address / geo-coordinate store used by orders, tankers, drivers.
-- =============================================================================
CREATE TABLE IF NOT EXISTS locations (
    id          INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    address     VARCHAR(255)    NOT NULL,
    area        VARCHAR(100)    NOT NULL,
    city        VARCHAR(100)    NOT NULL DEFAULT 'Chennai',
    latitude    DECIMAL(10,8)   NOT NULL,
    longitude   DECIMAL(11,8)   NOT NULL,
    pincode     VARCHAR(10)     NULL,
    landmark    VARCHAR(150)    NULL,
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    INDEX idx_locations_area    (area),
    INDEX idx_locations_city    (city),
    INDEX idx_locations_coords  (latitude, longitude)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Normalised geo-coordinate + address store';


-- =============================================================================
-- TABLE 3: customers
-- Customer-specific profile linked 1-to-1 with users.
-- =============================================================================
CREATE TABLE IF NOT EXISTS customers (
    id                    INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    user_id               INT UNSIGNED    NOT NULL,
    address               VARCHAR(255)    NULL,
    preferred_location_id INT UNSIGNED    NULL,
    total_orders          INT UNSIGNED    NOT NULL DEFAULT 0,
    loyalty_points        INT UNSIGNED    NOT NULL DEFAULT 0,
    notes                 TEXT            NULL,
    created_at            DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at            DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE  KEY uq_customers_user_id     (user_id),
    INDEX   idx_customers_preferred_loc  (preferred_location_id),

    CONSTRAINT fk_customers_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_customers_location
        FOREIGN KEY (preferred_location_id) REFERENCES locations (id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Customer profile; 1-to-1 extension of users';


-- =============================================================================
-- TABLE 4: drivers
-- Driver profile, license details, availability and live location.
-- =============================================================================
CREATE TABLE IF NOT EXISTS drivers (
    id                   INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    user_id              INT UNSIGNED    NOT NULL,
    license_number       VARCHAR(50)     NOT NULL,
    license_expiry       DATE            NOT NULL,
    experience_years     TINYINT UNSIGNED NOT NULL DEFAULT 0,
    availability_status  ENUM('available','on_duty','off_duty','on_leave') NOT NULL DEFAULT 'available',
    current_location_id  INT UNSIGNED    NULL,
    current_latitude     DECIMAL(10,8)   NULL,
    current_longitude    DECIMAL(11,8)   NULL,
    rating               DECIMAL(3,2)    NULL DEFAULT 5.00,
    total_deliveries     INT UNSIGNED    NOT NULL DEFAULT 0,
    created_at           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE  KEY uq_drivers_user_id        (user_id),
    UNIQUE  KEY uq_drivers_license        (license_number),
    INDEX   idx_drivers_availability      (availability_status),
    INDEX   idx_drivers_current_location  (current_location_id),

    CONSTRAINT fk_drivers_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_drivers_location
        FOREIGN KEY (current_location_id) REFERENCES locations (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT chk_drivers_rating
        CHECK (rating BETWEEN 0.00 AND 5.00),

    CONSTRAINT chk_drivers_experience
        CHECK (experience_years >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Driver profile with license and real-time location';


-- =============================================================================
-- TABLE 5: tankers
-- Fleet registry: vehicle, capacity, current location, status, assigned driver.
-- =============================================================================
CREATE TABLE IF NOT EXISTS tankers (
    id                   INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    vehicle_number       VARCHAR(20)     NOT NULL,
    capacity_litres      INT UNSIGNED    NOT NULL,
    current_location_id  INT UNSIGNED    NULL,
    current_latitude     DECIMAL(10,8)   NULL,
    current_longitude    DECIMAL(11,8)   NULL,
    status               ENUM('available','in_transit','under_maintenance','retired') NOT NULL DEFAULT 'available',
    assigned_driver_id   INT UNSIGNED    NULL,
    manufacture_year     YEAR            NULL,
    last_service_date    DATE            NULL,
    next_service_date    DATE            NULL,
    fuel_type            ENUM('diesel','electric','cng') NOT NULL DEFAULT 'diesel',
    notes                TEXT            NULL,
    created_at           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE  KEY uq_tankers_vehicle_number  (vehicle_number),
    INDEX   idx_tankers_status             (status),
    INDEX   idx_tankers_assigned_driver    (assigned_driver_id),
    INDEX   idx_tankers_current_location   (current_location_id),
    INDEX   idx_tankers_next_service       (next_service_date),

    CONSTRAINT fk_tankers_location
        FOREIGN KEY (current_location_id) REFERENCES locations (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT fk_tankers_driver
        FOREIGN KEY (assigned_driver_id) REFERENCES drivers (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT chk_tankers_capacity
        CHECK (capacity_litres > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Tanker fleet registry with real-time status and service tracking';


-- =============================================================================
-- TABLE 6: orders
-- Customer water delivery orders.
-- =============================================================================
CREATE TABLE IF NOT EXISTS orders (
    id                   INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    customer_id          INT UNSIGNED    NOT NULL,
    delivery_location_id INT UNSIGNED    NOT NULL,
    quantity_litres      INT UNSIGNED    NOT NULL,
    purpose              ENUM('residential','commercial','agricultural','industrial','emergency') NOT NULL DEFAULT 'residential',
    priority             ENUM('low','normal','high','critical') NOT NULL DEFAULT 'normal',
    is_emergency         TINYINT(1)      NOT NULL DEFAULT 0,
    requested_datetime   DATETIME        NOT NULL,
    scheduled_datetime   DATETIME        NULL,
    status               ENUM('pending','confirmed','allocated','in_transit','delivered','cancelled','failed') NOT NULL DEFAULT 'pending',
    special_notes        TEXT            NULL,
    cancellation_reason  VARCHAR(255)    NULL,
    created_at           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    INDEX idx_orders_customer           (customer_id),
    INDEX idx_orders_delivery_location  (delivery_location_id),
    INDEX idx_orders_status             (status),
    INDEX idx_orders_priority           (priority),
    INDEX idx_orders_requested_datetime (requested_datetime),
    INDEX idx_orders_is_emergency       (is_emergency),
    INDEX idx_orders_created_at         (created_at),

    CONSTRAINT fk_orders_customer
        FOREIGN KEY (customer_id) REFERENCES customers (id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT fk_orders_location
        FOREIGN KEY (delivery_location_id) REFERENCES locations (id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT chk_orders_quantity
        CHECK (quantity_litres > 0),

    CONSTRAINT chk_orders_is_emergency
        CHECK (is_emergency IN (0, 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Water delivery orders — core business entity for AI allocation';


-- =============================================================================
-- TABLE 7: allocations
-- AI-generated tanker-driver assignments for each order.
-- =============================================================================
CREATE TABLE IF NOT EXISTS allocations (
    id                     INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    order_id               INT UNSIGNED    NOT NULL,
    tanker_id              INT UNSIGNED    NOT NULL,
    driver_id              INT UNSIGNED    NOT NULL,
    allocated_at           DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    estimated_distance_km  DECIMAL(8,3)    NULL,
    estimated_travel_min   SMALLINT UNSIGNED NULL,
    allocation_status      ENUM('pending','active','completed','cancelled') NOT NULL DEFAULT 'pending',
    allocation_score       DECIMAL(6,4)    NULL,
    allocation_reason      TEXT            NULL,
    allocated_by           INT UNSIGNED    NULL,
    cancelled_at           DATETIME        NULL,
    cancellation_reason    VARCHAR(255)    NULL,
    created_at             DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at             DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE  KEY uq_allocations_order    (order_id),
    INDEX   idx_allocations_tanker      (tanker_id),
    INDEX   idx_allocations_driver      (driver_id),
    INDEX   idx_allocations_status      (allocation_status),
    INDEX   idx_allocations_allocated_at (allocated_at),
    INDEX   idx_allocations_by          (allocated_by),

    CONSTRAINT fk_allocations_order
        FOREIGN KEY (order_id) REFERENCES orders (id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_allocations_tanker
        FOREIGN KEY (tanker_id) REFERENCES tankers (id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT fk_allocations_driver
        FOREIGN KEY (driver_id) REFERENCES drivers (id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT fk_allocations_user
        FOREIGN KEY (allocated_by) REFERENCES users (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT chk_allocations_score
        CHECK (allocation_score IS NULL OR allocation_score BETWEEN 0.0000 AND 1.0000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='AI-generated tanker-driver allocations with score and reason';


-- =============================================================================
-- TABLE 8: deliveries
-- Operational delivery tracking from pickup to completion.
-- =============================================================================
CREATE TABLE IF NOT EXISTS deliveries (
    id                       INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    order_id                 INT UNSIGNED    NOT NULL,
    allocation_id            INT UNSIGNED    NOT NULL,
    tanker_id                INT UNSIGNED    NOT NULL,
    driver_id                INT UNSIGNED    NOT NULL,
    pickup_location_id       INT UNSIGNED    NULL,
    destination_location_id  INT UNSIGNED    NOT NULL,
    start_time               DATETIME        NULL,
    arrived_at_pickup_time   DATETIME        NULL,
    departed_pickup_time     DATETIME        NULL,
    arrival_time             DATETIME        NULL,
    completion_time          DATETIME        NULL,
    delivery_status          ENUM('scheduled','en_route_pickup','at_pickup','en_route_delivery','arrived','completed','failed') NOT NULL DEFAULT 'scheduled',
    actual_quantity_litres   INT UNSIGNED    NULL,
    driver_notes             TEXT            NULL,
    customer_signature       VARCHAR(255)    NULL,
    proof_of_delivery        VARCHAR(255)    NULL,
    created_at               DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at               DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE  KEY uq_deliveries_allocation  (allocation_id),
    INDEX   idx_deliveries_order          (order_id),
    INDEX   idx_deliveries_tanker         (tanker_id),
    INDEX   idx_deliveries_driver         (driver_id),
    INDEX   idx_deliveries_status         (delivery_status),
    INDEX   idx_deliveries_start_time     (start_time),
    INDEX   idx_deliveries_completion     (completion_time),
    INDEX   idx_deliveries_pickup_loc     (pickup_location_id),
    INDEX   idx_deliveries_dest_loc       (destination_location_id),

    CONSTRAINT fk_deliveries_order
        FOREIGN KEY (order_id) REFERENCES orders (id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT fk_deliveries_allocation
        FOREIGN KEY (allocation_id) REFERENCES allocations (id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT fk_deliveries_tanker
        FOREIGN KEY (tanker_id) REFERENCES tankers (id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT fk_deliveries_driver
        FOREIGN KEY (driver_id) REFERENCES drivers (id)
        ON DELETE RESTRICT ON UPDATE CASCADE,

    CONSTRAINT fk_deliveries_pickup
        FOREIGN KEY (pickup_location_id) REFERENCES locations (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT fk_deliveries_destination
        FOREIGN KEY (destination_location_id) REFERENCES locations (id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='End-to-end delivery lifecycle tracking';


-- =============================================================================
-- TABLE 9: demand_predictions
-- ML model output: area-level predicted vs actual demand.
-- =============================================================================
CREATE TABLE IF NOT EXISTS demand_predictions (
    id                  INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    location_id         INT UNSIGNED    NULL,
    area                VARCHAR(100)    NOT NULL,
    city                VARCHAR(100)    NOT NULL DEFAULT 'Chennai',
    prediction_date     DATE            NOT NULL,
    predicted_demand_L  INT UNSIGNED    NOT NULL,
actual_demand_L     INT UNSIGNED    NULL,
prediction_error    DECIMAL(10,4)   NULL,
model_name          VARCHAR(100)    NOT NULL,
    model_version       VARCHAR(20)     NOT NULL,
    confidence_score    DECIMAL(5,4)    NULL,
    features_used       JSON            NULL,
    created_at          DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE  KEY uq_demand_area_date_model  (area, prediction_date, model_name, model_version),
    INDEX   idx_demand_location            (location_id),
    INDEX   idx_demand_prediction_date     (prediction_date),
    INDEX   idx_demand_area                (area),
    INDEX   idx_demand_model               (model_name, model_version),
    INDEX   idx_demand_created_at          (created_at),

    CONSTRAINT fk_demand_location
        FOREIGN KEY (location_id) REFERENCES locations (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT chk_demand_confidence
        CHECK (confidence_score IS NULL OR confidence_score BETWEEN 0.0000 AND 1.0000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='AI demand predictions per area/date; actual demand populated post-hoc for retraining';


-- =============================================================================
-- TABLE 10: priority_rules
-- Admin-configurable rules for AI allocation scoring.
-- =============================================================================
CREATE TABLE IF NOT EXISTS priority_rules (
    id             INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    rule_name      VARCHAR(100)    NOT NULL,
    rule_key       VARCHAR(60)     NOT NULL,
    description    TEXT            NULL,
    rule_type      ENUM('order_priority','allocation_weight','demand_boost','override') NOT NULL,
    conditions     JSON            NOT NULL,
    weight         DECIMAL(6,4)    NOT NULL DEFAULT 1.0000,
    is_active      TINYINT(1)      NOT NULL DEFAULT 1,
    effective_from DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    effective_to   DATETIME        NULL,
    created_by     INT UNSIGNED    NULL,
    created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    UNIQUE  KEY uq_priority_rules_key     (rule_key),
    INDEX   idx_priority_rules_active     (is_active),
    INDEX   idx_priority_rules_type       (rule_type),
    INDEX   idx_priority_rules_created_by (created_by),

    CONSTRAINT fk_priority_rules_user
        FOREIGN KEY (created_by) REFERENCES users (id)
        ON DELETE SET NULL ON UPDATE CASCADE,

    CONSTRAINT chk_priority_weight
        CHECK (weight >= 0.0000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Admin-configurable priority rules for AI allocation engine';


-- =============================================================================
-- TABLE 11: order_status_history
-- Immutable audit trail of every order status change.
-- =============================================================================
CREATE TABLE IF NOT EXISTS order_status_history (
    id              INT UNSIGNED    NOT NULL AUTO_INCREMENT,
    order_id        INT UNSIGNED    NOT NULL,
    previous_status ENUM('pending','confirmed','allocated','in_transit','delivered','cancelled','failed') NULL,
    new_status      ENUM('pending','confirmed','allocated','in_transit','delivered','cancelled','failed') NOT NULL,
    changed_by      INT UNSIGNED    NULL,
    change_reason   VARCHAR(255)    NULL,
    changed_at      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    INDEX idx_osh_order      (order_id),
    INDEX idx_osh_changed_at (changed_at),
    INDEX idx_osh_changed_by (changed_by),
    INDEX idx_osh_new_status (new_status),

    CONSTRAINT fk_osh_order
        FOREIGN KEY (order_id) REFERENCES orders (id)
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT fk_osh_user
        FOREIGN KEY (changed_by) REFERENCES users (id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='Immutable status-change history for all orders';


-- =============================================================================
-- TABLE 12: audit_logs
-- System-wide append-only action audit trail.
-- =============================================================================
CREATE TABLE IF NOT EXISTS audit_logs (
    id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id     INT UNSIGNED    NULL,
    action      VARCHAR(60)     NOT NULL,
    entity_type VARCHAR(60)     NOT NULL,
    entity_id   INT UNSIGNED    NOT NULL,
    old_values  JSON            NULL,
    new_values  JSON            NULL,
    ip_address  VARCHAR(45)     NULL,
    user_agent  VARCHAR(255)    NULL,
    created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),
    INDEX idx_audit_user       (user_id),
    INDEX idx_audit_action     (action),
    INDEX idx_audit_entity     (entity_type, entity_id),
    INDEX idx_audit_created_at (created_at),

    CONSTRAINT fk_audit_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='System-wide append-only audit log for compliance and debugging';


-- Re-enable FK checks
SET FOREIGN_KEY_CHECKS = 1;
