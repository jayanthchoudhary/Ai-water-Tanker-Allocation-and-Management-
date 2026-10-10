from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func, text
from datetime import date, timedelta
from core.database import get_db
from core.deps import get_current_user
from models.models import Order, Tanker, Driver, Delivery, DemandPrediction, Customer
from models.user import User

router = APIRouter()


@router.get("/dashboard")
def dashboard_stats(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # Orders
    order_counts = db.query(Order.status, func.count(Order.id)).group_by(Order.status).all()
    status_map = {s: c for s, c in order_counts}

    total_orders       = sum(status_map.values())
    pending_orders     = status_map.get("pending", 0)
    active_deliveries  = status_map.get("in_transit", 0)
    completed          = status_map.get("delivered", 0)
    cancelled          = status_map.get("cancelled", 0)
    emergency_count    = db.query(func.count(Order.id)).filter(Order.is_emergency == True).scalar()

    # Fleet
    tanker_counts = db.query(Tanker.status, func.count(Tanker.id)).group_by(Tanker.status).all()
    t_map = {s: c for s, c in tanker_counts}
    total_tankers      = sum(t_map.values())
    available_tankers  = t_map.get("available", 0)
    in_transit_tankers = t_map.get("in_transit", 0)
    maintenance_tankers= t_map.get("under_maintenance", 0)

    # Drivers
    driver_counts = db.query(Driver.availability_status, func.count(Driver.id)).group_by(Driver.availability_status).all()
    d_map = {s: c for s, c in driver_counts}
    total_drivers      = sum(d_map.values())
    available_drivers  = d_map.get("available", 0)
    on_duty_drivers    = d_map.get("on_duty", 0)

    # Customers
    total_customers = db.query(func.count(Customer.id)).scalar()

    return {
        "orders": {
            "total": total_orders,
            "pending": pending_orders,
            "active_deliveries": active_deliveries,
            "completed": completed,
            "cancelled": cancelled,
            "emergency": emergency_count,
        },
        "fleet": {
            "total": total_tankers,
            "available": available_tankers,
            "in_transit": in_transit_tankers,
            "maintenance": maintenance_tankers,
        },
        "drivers": {
            "total": total_drivers,
            "available": available_drivers,
            "on_duty": on_duty_drivers,
        },
        "customers": {"total": total_customers},
    }


@router.get("/orders/trends")
def order_trends(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = db.execute(text("""
        SELECT DATE(created_at) AS order_date,
               COUNT(*) AS total_orders,
               SUM(quantity_litres) AS total_litres,
               SUM(is_emergency) AS emergency_count
        FROM orders
        WHERE created_at >= CURDATE() - INTERVAL 30 DAY
        GROUP BY DATE(created_at)
        ORDER BY order_date
    """)).fetchall()
    return [{"date": str(r[0]), "orders": r[1], "litres": r[2], "emergency": r[3]} for r in rows]


@router.get("/demand/area")
def demand_by_area(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = db.execute(text("""
        SELECT l.area, l.city,
               COUNT(o.id) AS total_orders,
               COALESCE(SUM(o.quantity_litres), 0) AS total_litres
        FROM locations l
        LEFT JOIN orders o ON o.delivery_location_id = l.id
        GROUP BY l.area, l.city
        ORDER BY total_orders DESC
        LIMIT 10
    """)).fetchall()
    return [{"area": r[0], "city": r[1], "orders": r[2], "litres": r[3]} for r in rows]


@router.get("/tankers/utilization")
def tanker_utilization(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = db.execute(text("""
        SELECT t.vehicle_number, t.capacity_litres, t.status,
               COUNT(d.id) AS total_trips,
               COALESCE(SUM(d.actual_quantity_litres), 0) AS litres_delivered
        FROM tankers t
        LEFT JOIN deliveries d ON d.tanker_id = t.id
        GROUP BY t.id, t.vehicle_number, t.capacity_litres, t.status
        ORDER BY total_trips DESC
    """)).fetchall()
    return [{"vehicle": r[0], "capacity": r[1], "status": r[2], "trips": r[3], "litres_delivered": r[4]} for r in rows]


@router.get("/deliveries/performance")
def delivery_performance(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = db.execute(text("""
        SELECT u.name,
               d.total_deliveries,
               d.rating,
               COUNT(del.id) AS period_deliveries,
               SUM(del.delivery_status = 'completed') AS successful,
               SUM(del.delivery_status = 'failed') AS failed
        FROM drivers d
        JOIN users u ON u.id = d.user_id
        LEFT JOIN deliveries del ON del.driver_id = d.id
        GROUP BY d.id, u.name, d.total_deliveries, d.rating
        ORDER BY d.rating DESC
    """)).fetchall()
    return [{"driver": r[0], "total_deliveries": r[1], "rating": float(r[2]) if r[2] else 5.0, "period": r[3], "successful": r[4], "failed": r[5]} for r in rows]


@router.get("/emergency")
def emergency_stats(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    total = db.query(func.count(Order.id)).filter(Order.is_emergency == True).scalar()
    resolved = db.query(func.count(Order.id)).filter(Order.is_emergency == True, Order.status == "delivered").scalar()
    pending  = db.query(func.count(Order.id)).filter(Order.is_emergency == True, Order.status.in_(["pending", "confirmed", "allocated", "in_transit"])).scalar()
    return {"total": total, "resolved": resolved, "pending": pending}
