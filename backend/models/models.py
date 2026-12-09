from sqlalchemy import Column, Integer, String, Enum, DateTime, Text, Boolean, DECIMAL, Date, SmallInteger, JSON, BigInteger, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime
from core.database import Base


class Location(Base):
    __tablename__ = "locations"
    id         = Column(Integer, primary_key=True, autoincrement=True)
    address    = Column(String(255), nullable=False)
    area       = Column(String(100), nullable=False)
    city       = Column(String(100), nullable=False, default="Chennai")
    latitude   = Column(DECIMAL(10, 8), nullable=False)
    longitude  = Column(DECIMAL(11, 8), nullable=False)
    pincode    = Column(String(10), nullable=True)
    landmark   = Column(String(150), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class Customer(Base):
    __tablename__ = "customers"
    id                    = Column(Integer, primary_key=True, autoincrement=True)
    user_id               = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    address               = Column(String(255), nullable=True)
    preferred_location_id = Column(Integer, ForeignKey("locations.id", ondelete="SET NULL"), nullable=True)
    total_orders          = Column(Integer, nullable=False, default=0)
    loyalty_points        = Column(Integer, nullable=False, default=0)
    notes                 = Column(Text, nullable=True)
    created_at            = Column(DateTime, default=datetime.utcnow)
    updated_at            = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user     = relationship("User", back_populates="customer")
    orders   = relationship("Order", back_populates="customer")


class Operator(Base):
    __tablename__ = "operators"
    id                  = Column(Integer, primary_key=True, autoincrement=True)
    user_id             = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    zone                = Column(String(100), nullable=False)  # e.g. "Electronic City", "Chandapura", "Whitefield"
    city                = Column(String(100), default="Bangalore")
    coverage_areas      = Column(String(255), nullable=True)
    operating_radius_km = Column(DECIMAL(5, 2), default=15.00)
    contact_phone       = Column(String(20), nullable=True)
    hub_address         = Column(String(255), nullable=True)
    status              = Column(String(30), default="active")
    created_at          = Column(DateTime, default=datetime.utcnow)
    updated_at          = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user    = relationship("User", back_populates="operator")
    drivers = relationship("Driver", back_populates="operator", foreign_keys="Driver.assigned_operator_id")
    tankers = relationship("Tanker", back_populates="operator", foreign_keys="Tanker.assigned_operator_id")
    orders  = relationship("Order", back_populates="operator", foreign_keys="Order.assigned_operator_id")


class Driver(Base):
    __tablename__ = "drivers"
    id                  = Column(Integer, primary_key=True, autoincrement=True)
    user_id             = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    license_number      = Column(String(50), unique=True, nullable=False)
    license_expiry      = Column(Date, nullable=False)
    experience_years    = Column(SmallInteger, nullable=False, default=0)
    availability_status = Column(Enum("available", "on_duty", "off_duty", "on_leave"), default="available")
    is_online           = Column(Boolean, nullable=False, default=False)
    last_seen_at        = Column(DateTime, nullable=True)
    assigned_operator_id = Column(Integer, ForeignKey("operators.id", ondelete="SET NULL"), nullable=True)
    zone                = Column(String(100), nullable=True)
    current_location_id = Column(Integer, ForeignKey("locations.id", ondelete="SET NULL"), nullable=True)
    current_latitude    = Column(DECIMAL(10, 8), nullable=True)
    current_longitude   = Column(DECIMAL(11, 8), nullable=True)
    rating              = Column(DECIMAL(3, 2), default=5.00)
    total_deliveries    = Column(Integer, nullable=False, default=0)
    created_at          = Column(DateTime, default=datetime.utcnow)
    updated_at          = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    user     = relationship("User", back_populates="driver")
    operator = relationship("Operator", back_populates="drivers", foreign_keys=[assigned_operator_id])


class Tanker(Base):
    __tablename__ = "tankers"
    id                  = Column(Integer, primary_key=True, autoincrement=True)
    vehicle_number      = Column(String(20), unique=True, nullable=False)
    capacity_litres     = Column(Integer, nullable=False)
    assigned_operator_id = Column(Integer, ForeignKey("operators.id", ondelete="SET NULL"), nullable=True)
    zone                = Column(String(100), nullable=True)
    current_location_id = Column(Integer, ForeignKey("locations.id", ondelete="SET NULL"), nullable=True)
    current_latitude    = Column(DECIMAL(10, 8), nullable=True)
    current_longitude   = Column(DECIMAL(11, 8), nullable=True)
    status              = Column(Enum("available", "in_transit", "under_maintenance", "retired"), default="available")
    assigned_driver_id  = Column(Integer, ForeignKey("drivers.id", ondelete="SET NULL"), nullable=True)
    driver_assigned_date = Column(Date, nullable=True)
    manufacture_year    = Column(SmallInteger, nullable=True)
    last_service_date   = Column(Date, nullable=True)
    next_service_date   = Column(Date, nullable=True)
    fuel_type           = Column(Enum("diesel", "electric", "cng"), default="diesel")
    notes               = Column(Text, nullable=True)
    created_at          = Column(DateTime, default=datetime.utcnow)
    updated_at          = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    assigned_driver = relationship("Driver", foreign_keys=[assigned_driver_id])
    operator        = relationship("Operator", back_populates="tankers", foreign_keys=[assigned_operator_id])


class Order(Base):
    __tablename__ = "orders"
    id                   = Column(Integer, primary_key=True, autoincrement=True)
    customer_id          = Column(Integer, ForeignKey("customers.id"), nullable=False)
    delivery_location_id = Column(Integer, ForeignKey("locations.id"), nullable=False)
    assigned_operator_id = Column(Integer, ForeignKey("operators.id", ondelete="SET NULL"), nullable=True)
    zone                 = Column(String(100), nullable=True)
    quantity_litres      = Column(Integer, nullable=False)
    purpose              = Column(String(60), default="residential")
    priority             = Column(Enum("low", "normal", "high", "critical"), default="normal")
    is_emergency         = Column(Boolean, default=False)
    requested_datetime   = Column(DateTime, nullable=False)
    scheduled_datetime   = Column(DateTime, nullable=True)
    status               = Column(Enum("pending", "confirmed", "allocated", "in_transit", "delivered", "cancelled", "failed"), default="pending")
    special_notes        = Column(Text, nullable=True)
    cancellation_reason  = Column(String(255), nullable=True)
    created_at           = Column(DateTime, default=datetime.utcnow)
    updated_at           = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    customer          = relationship("Customer", back_populates="orders")
    delivery_location = relationship("Location", foreign_keys=[delivery_location_id])
    allocation        = relationship("Allocation", back_populates="order", uselist=False)
    status_history    = relationship("OrderStatusHistory", back_populates="order")
    operator          = relationship("Operator", back_populates="orders", foreign_keys=[assigned_operator_id])


class Allocation(Base):
    __tablename__ = "allocations"
    id                    = Column(Integer, primary_key=True, autoincrement=True)
    order_id              = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), unique=True, nullable=False)
    tanker_id             = Column(Integer, ForeignKey("tankers.id"), nullable=False)
    driver_id             = Column(Integer, ForeignKey("drivers.id"), nullable=False)
    allocated_at          = Column(DateTime, default=datetime.utcnow)
    estimated_distance_km = Column(DECIMAL(8, 3), nullable=True)
    estimated_travel_min  = Column(SmallInteger, nullable=True)
    allocation_status     = Column(Enum("pending", "active", "completed", "cancelled"), default="pending")
    allocation_score      = Column(DECIMAL(6, 4), nullable=True)
    allocation_reason     = Column(Text, nullable=True)
    allocated_by          = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    route_sequence        = Column(SmallInteger, nullable=True)
    route_batch_id        = Column(String(64), nullable=True)
    route_geometry        = Column(JSON, nullable=True)
    predicted_demand_L    = Column(Integer, nullable=True)
    cancelled_at          = Column(DateTime, nullable=True)
    cancellation_reason   = Column(String(255), nullable=True)
    created_at            = Column(DateTime, default=datetime.utcnow)
    updated_at            = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    order    = relationship("Order", back_populates="allocation")
    tanker   = relationship("Tanker")
    driver   = relationship("Driver")
    delivery = relationship("Delivery", back_populates="allocation", uselist=False)


class Delivery(Base):
    __tablename__ = "deliveries"
    id                       = Column(Integer, primary_key=True, autoincrement=True)
    order_id                 = Column(Integer, ForeignKey("orders.id"), nullable=False)
    allocation_id            = Column(Integer, ForeignKey("allocations.id"), unique=True, nullable=False)
    tanker_id                = Column(Integer, ForeignKey("tankers.id"), nullable=False)
    driver_id                = Column(Integer, ForeignKey("drivers.id"), nullable=False)
    pickup_location_id       = Column(Integer, ForeignKey("locations.id", ondelete="SET NULL"), nullable=True)
    destination_location_id  = Column(Integer, ForeignKey("locations.id"), nullable=False)
    start_time               = Column(DateTime, nullable=True)
    arrived_at_pickup_time   = Column(DateTime, nullable=True)
    departed_pickup_time     = Column(DateTime, nullable=True)
    arrival_time             = Column(DateTime, nullable=True)
    completion_time          = Column(DateTime, nullable=True)
    delivery_status          = Column(Enum("scheduled", "en_route_pickup", "at_pickup", "en_route_delivery", "arrived", "completed", "failed"), default="scheduled")
    actual_quantity_litres   = Column(Integer, nullable=True)
    driver_notes             = Column(Text, nullable=True)
    route_sequence           = Column(SmallInteger, nullable=True)
    estimated_travel_min     = Column(SmallInteger, nullable=True)
    route_geometry           = Column(JSON, nullable=True)
    created_at               = Column(DateTime, default=datetime.utcnow)
    updated_at               = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    allocation = relationship("Allocation", back_populates="delivery")
    order = relationship("Order")
    tanker = relationship("Tanker")
    driver = relationship("Driver")
    destination_location = relationship("Location", foreign_keys=[destination_location_id])
    pickup_location = relationship("Location", foreign_keys=[pickup_location_id])


class DemandPrediction(Base):
    __tablename__ = "demand_predictions"
    id                 = Column(Integer, primary_key=True, autoincrement=True)
    location_id        = Column(Integer, ForeignKey("locations.id", ondelete="SET NULL"), nullable=True)
    area               = Column(String(100), nullable=False)
    city               = Column(String(100), nullable=False, default="Chennai")
    prediction_date    = Column(Date, nullable=False)
    predicted_demand_L = Column(Integer, nullable=False)
    actual_demand_L    = Column(Integer, nullable=True)
    prediction_error   = Column(DECIMAL(10, 4), nullable=True)
    model_name         = Column(String(100), nullable=False)
    model_version      = Column(String(20), nullable=False)
    confidence_score   = Column(DECIMAL(5, 4), nullable=True)
    features_used      = Column(JSON, nullable=True)
    created_at         = Column(DateTime, default=datetime.utcnow)


class OrderStatusHistory(Base):
    __tablename__ = "order_status_history"
    id              = Column(Integer, primary_key=True, autoincrement=True)
    order_id        = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False)
    previous_status = Column(Enum("pending", "confirmed", "allocated", "in_transit", "delivered", "cancelled", "failed"), nullable=True)
    new_status      = Column(Enum("pending", "confirmed", "allocated", "in_transit", "delivered", "cancelled", "failed"), nullable=False)
    changed_by      = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    change_reason   = Column(String(255), nullable=True)
    changed_at      = Column(DateTime, default=datetime.utcnow)

    order = relationship("Order", back_populates="status_history")


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id          = Column(BigInteger, primary_key=True, autoincrement=True)
    user_id     = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action      = Column(String(60), nullable=False)
    entity_type = Column(String(60), nullable=False)
    entity_id   = Column(Integer, nullable=False)
    old_values  = Column(JSON, nullable=True)
    new_values  = Column(JSON, nullable=True)
    ip_address  = Column(String(45), nullable=True)
    user_agent  = Column(String(255), nullable=True)
    created_at  = Column(DateTime, default=datetime.utcnow)
