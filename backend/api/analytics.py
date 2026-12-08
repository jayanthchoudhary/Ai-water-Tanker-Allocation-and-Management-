from collections import defaultdict
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.deps import get_current_user
from ml.predictor import ensure_model_ready
from models.models import (
    Allocation,
    Customer,
    Delivery,
    DemandPrediction,
    Driver,
    Location,
    Order,
    Tanker,
)
from models.user import User

router = APIRouter()

RANGE_DAYS = {
    "7days": 7,
    "30days": 30,
    "6months": 180,
    "1year": 365,
}


def _cutoff_datetime(date_range: str) -> Optional[datetime]:
    days = RANGE_DAYS.get((date_range or "").lower())
    if days is None:
        return None
    return datetime.utcnow() - timedelta(days=days)


def _compute_order_trends(orders: List[Order], date_range: str) -> List[Dict[str, Any]]:
    use_daily = date_range in ("7days", "30days")
    buckets: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {
            "label": "",
            "orders": 0,
            "delivered": 0,
            "pending": 0,
            "cancelled": 0,
            "emergency": 0,
            "litres": 0,
        }
    )

    for o in orders:
        dt = o.created_at or o.requested_datetime
        if dt is None:
            continue
        if use_daily:
            key = dt.strftime("%Y-%m-%d")
            label = dt.strftime("%d %b")
        else:
            key = dt.strftime("%Y-%m")
            label = dt.strftime("%b %Y")

        b = buckets[key]
        b["label"] = label
        b["orders"] += 1
        b["litres"] += int(o.quantity_litres or 0)
        if o.is_emergency:
            b["emergency"] += 1
        if o.status == "delivered":
            b["delivered"] += 1
        elif o.status in ("cancelled", "failed"):
            b["cancelled"] += 1
        else:
            b["pending"] += 1

    return [{"key": k, **buckets[k]} for k in sorted(buckets.keys())]


def _compute_demand_by_area(db: Session, cutoff: Optional[datetime]) -> List[Dict[str, Any]]:
    q = (
        db.query(Order)
        .options(joinedload(Order.delivery_location))
        .filter(Order.status.notin_(["cancelled", "failed"]))
    )
    if cutoff is not None:
        q = q.filter(Order.created_at >= cutoff)
    orders = q.all()

    area_map: Dict[str, Dict[str, Any]] = {}
    for o in orders:
        loc = o.delivery_location
        area = (o.zone or (loc.area if loc else None) or "Unassigned").strip()
        city = (loc.city if loc else "Bangalore") or "Bangalore"
        entry = area_map.setdefault(
            area,
            {"area": area, "city": city, "orders": 0, "litres": 0, "emergency_orders": 0},
        )
        entry["orders"] += 1
        entry["litres"] += int(o.quantity_litres or 0)
        if o.is_emergency:
            entry["emergency_orders"] += 1

    rows = sorted(area_map.values(), key=lambda x: (x["litres"], x["orders"]), reverse=True)
    return rows[:12]


def _compute_tanker_utilization(db: Session, cutoff: Optional[datetime]) -> List[Dict[str, Any]]:
    tankers = db.query(Tanker).all()
    alloc_q = db.query(Allocation).options(joinedload(Allocation.order))
    deliv_q = db.query(Delivery)
    if cutoff is not None:
        alloc_q = alloc_q.filter(Allocation.allocated_at >= cutoff)
        deliv_q = deliv_q.filter(Delivery.created_at >= cutoff)

    allocs_by_tanker: Dict[int, List[Allocation]] = defaultdict(list)
    for a in alloc_q.all():
        if a.allocation_status != "cancelled":
            allocs_by_tanker[a.tanker_id].append(a)

    delivs_by_tanker: Dict[int, List[Delivery]] = defaultdict(list)
    for d in deliv_q.all():
        delivs_by_tanker[d.tanker_id].append(d)

    out: List[Dict[str, Any]] = []
    for t in tankers:
        cap = max(1, int(t.capacity_litres or 10000))
        t_allocs = allocs_by_tanker.get(t.id, [])
        t_delivs = delivs_by_tanker.get(t.id, [])
        allocated_litres = sum(int(a.order.quantity_litres or 0) for a in t_allocs if a.order)
        delivered_litres = sum(int(d.actual_quantity_litres or 0) for d in t_delivs if d.delivery_status == "completed")
        trips = max(len(t_allocs), len(t_delivs))
        active_or_used_litres = delivered_litres if delivered_litres > 0 else allocated_litres
        util_pct = (
            min(100.0, round((active_or_used_litres / (trips * cap)) * 100.0, 1))
            if trips > 0
            else 0.0
        )
        out.append({
            "id": t.id,
            "vehicle": t.vehicle_number,
            "zone": t.zone or "Hub",
            "capacity": int(t.capacity_litres or 0),
            "status": t.status,
            "trips": trips,
            "allocated_litres": allocated_litres,
            "litres_delivered": delivered_litres,
            "utilization_pct": util_pct,
        })

    out.sort(key=lambda x: (x["trips"], x["allocated_litres"]), reverse=True)
    return out


def _compute_driver_and_delivery_stats(db: Session, cutoff: Optional[datetime]) -> Dict[str, Any]:
    deliv_q = db.query(Delivery)
    if cutoff is not None:
        deliv_q = deliv_q.filter(Delivery.created_at >= cutoff)
    deliveries = deliv_q.all()

    completed = sum(1 for d in deliveries if d.delivery_status == "completed")
    failed = sum(1 for d in deliveries if d.delivery_status == "failed")
    active = sum(1 for d in deliveries if d.delivery_status not in ("completed", "failed"))
    total_d = len(deliveries)

    travel_mins = [int(d.estimated_travel_min) for d in deliveries if d.estimated_travel_min is not None]
    if not travel_mins:
        alloc_q = db.query(Allocation).filter(Allocation.allocation_status != "cancelled")
        if cutoff is not None:
            alloc_q = alloc_q.filter(Allocation.allocated_at >= cutoff)
        travel_mins = [int(a.estimated_travel_min) for a in alloc_q.all() if a.estimated_travel_min is not None]

    avg_travel_min = round(sum(travel_mins) / len(travel_mins), 1) if travel_mins else 0.0

    delivs_by_driver: Dict[int, List[Delivery]] = defaultdict(list)
    for d in deliveries:
        delivs_by_driver[d.driver_id].append(d)

    drivers = db.query(Driver).options(joinedload(Driver.user)).all()
    driver_rows: List[Dict[str, Any]] = []
    for drv in drivers:
        d_list = delivs_by_driver.get(drv.id, [])
        succ = sum(1 for d in d_list if d.delivery_status == "completed")
        fail = sum(1 for d in d_list if d.delivery_status == "failed")
        driver_rows.append({
            "driver": drv.user.name if drv.user else f"Driver #{drv.id}",
            "zone": drv.zone or "Hub",
            "status": drv.availability_status,
            "total_deliveries": int(drv.total_deliveries or 0),
            "rating": float(drv.rating) if drv.rating is not None else 5.0,
            "period": len(d_list),
            "successful": succ,
            "failed": fail,
        })
    driver_rows.sort(key=lambda x: (x["period"], x["rating"]), reverse=True)

    return {
        "summary": {
            "total": total_d,
            "completed": completed,
            "active": active,
            "failed": failed,
            "completion_rate_pct": round((completed / total_d) * 100.0, 1) if total_d > 0 else 0.0,
            "avg_travel_min": avg_travel_min,
        },
        "drivers": driver_rows,
    }


def _compute_historical_zone_demand() -> List[Dict[str, Any]]:
    """Aggregate real 1-year cleaned water demand metrics across all zones."""
    try:
        cached = ensure_model_ready(force_retrain=False)
        daily_df = cached["daily_df"]
        grouped = (
            daily_df.groupby("zone", as_index=False)
            .agg(
                total_litres=("demand_L", "sum"),
                avg_daily_litres=("demand_L", "mean"),
                peak_daily_litres=("demand_L", "max"),
                days_observed=("date", "nunique"),
            )
            .sort_values("total_litres", ascending=False)
        )
        return [
            {
                "area": str(r["zone"]),
                "total_litres": int(round(float(r["total_litres"]))),
                "avg_daily_litres": int(round(float(r["avg_daily_litres"]))),
                "peak_daily_litres": int(round(float(r["peak_daily_litres"]))),
                "days_observed": int(r["days_observed"]),
            }
            for _, r in grouped.iterrows()
        ]
    except Exception:
        return []


@router.get("/dashboard")
def dashboard_stats(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    order_counts = db.query(Order.status, func.count(Order.id)).group_by(Order.status).all()
    status_map = {s: c for s, c in order_counts}

    total_orders = sum(status_map.values())
    pending_orders = status_map.get("pending", 0)
    active_deliveries = status_map.get("in_transit", 0)
    completed = status_map.get("delivered", 0)
    cancelled = status_map.get("cancelled", 0)
    emergency_count = db.query(func.count(Order.id)).filter(Order.is_emergency == True).scalar() or 0

    tanker_counts = db.query(Tanker.status, func.count(Tanker.id)).group_by(Tanker.status).all()
    t_map = {s: c for s, c in tanker_counts}
    total_tankers = sum(t_map.values())
    available_tankers = t_map.get("available", 0)
    in_transit_tankers = t_map.get("in_transit", 0)
    maintenance_tankers = t_map.get("under_maintenance", 0)

    driver_counts = db.query(Driver.availability_status, func.count(Driver.id)).group_by(Driver.availability_status).all()
    d_map = {s: c for s, c in driver_counts}
    total_drivers = sum(d_map.values())
    available_drivers = d_map.get("available", 0)
    on_duty_drivers = d_map.get("on_duty", 0)

    total_customers = db.query(func.count(Customer.id)).scalar() or 0

    pending_demand_litres = (
        db.query(func.coalesce(func.sum(Order.quantity_litres), 0))
        .filter(Order.status.in_(["pending", "confirmed", "allocated", "in_transit"]))
        .scalar()
        or 0
    )
    total_requested_litres = (
        db.query(func.coalesce(func.sum(Order.quantity_litres), 0))
        .filter(Order.status.notin_(["cancelled", "failed"]))
        .scalar()
        or 0
    )
    latest_pred_date = db.query(func.max(DemandPrediction.prediction_date)).scalar()
    predicted_next_day_litres = 0
    if latest_pred_date:
        predicted_next_day_litres = (
            db.query(func.coalesce(func.sum(DemandPrediction.predicted_demand_L), 0))
            .filter(DemandPrediction.prediction_date == latest_pred_date)
            .scalar()
            or 0
        )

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
        "demand": {
            "pending_requested_litres": int(pending_demand_litres),
            "total_requested_litres": int(total_requested_litres),
            "predicted_daily_litres": int(predicted_next_day_litres),
            "prediction_date": str(latest_pred_date) if latest_pred_date else None,
        },
    }


@router.get("/overview")
def analytics_overview(
    date_range: str = Query("6months", description="7days, 30days, 6months, 1year, or all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Comprehensive real operational & historical demand analytics built directly from
    MySQL tables (orders, locations, tankers, allocations, deliveries, drivers)
    and cleaned 1-year regional demand records.
    """
    cutoff = _cutoff_datetime(date_range)
    order_q = db.query(Order)
    if cutoff is not None:
        order_q = order_q.filter(Order.created_at >= cutoff)
    orders = order_q.order_by(Order.created_at.asc()).all()

    total_orders = len(orders)
    delivered_orders = sum(1 for o in orders if o.status == "delivered")
    pending_orders = sum(1 for o in orders if o.status in ("pending", "confirmed"))
    allocated_orders = sum(1 for o in orders if o.status in ("allocated", "in_transit"))
    cancelled_orders = sum(1 for o in orders if o.status in ("cancelled", "failed"))
    emergency_orders = sum(1 for o in orders if o.is_emergency)
    total_litres = sum(int(o.quantity_litres or 0) for o in orders if o.status not in ("cancelled", "failed"))

    purpose_map: Dict[str, Dict[str, Any]] = {}
    for o in orders:
        p = (o.purpose or "Other").strip()
        entry = purpose_map.setdefault(p, {"purpose": p, "orders": 0, "litres": 0})
        entry["orders"] += 1
        entry["litres"] += int(o.quantity_litres or 0)

    status_breakdown = [
        {"name": "Delivered", "value": delivered_orders, "color": "#16a34a"},
        {"name": "Allocated / En Route", "value": allocated_orders, "color": "#2563eb"},
        {"name": "Pending", "value": pending_orders, "color": "#d97706"},
        {"name": "Cancelled / Failed", "value": cancelled_orders, "color": "#dc2626"},
    ]

    delivery_perf = _compute_driver_and_delivery_stats(db, cutoff)
    tanker_util = _compute_tanker_utilization(db, cutoff)
    area_demand = _compute_demand_by_area(db, cutoff)
    trends = _compute_order_trends(orders, date_range)
    hist_zones = _compute_historical_zone_demand()

    return {
        "date_range": date_range,
        "summary": {
            "total_orders": total_orders,
            "delivered_orders": delivered_orders,
            "allocated_orders": allocated_orders,
            "pending_orders": pending_orders,
            "cancelled_orders": cancelled_orders,
            "emergency_orders": emergency_orders,
            "emergency_rate_pct": round((emergency_orders / total_orders) * 100.0, 1) if total_orders > 0 else 0.0,
            "total_requested_litres": total_litres,
            "active_tankers": len(tanker_util),
            "avg_travel_min": delivery_perf["summary"]["avg_travel_min"],
            "delivery_completion_rate_pct": delivery_perf["summary"]["completion_rate_pct"],
        },
        "order_trends": trends,
        "status_breakdown": status_breakdown,
        "demand_by_area": area_demand,
        "demand_by_purpose": sorted(purpose_map.values(), key=lambda x: x["litres"], reverse=True),
        "tanker_utilization": tanker_util,
        "delivery_performance": delivery_perf["summary"],
        "driver_performance": delivery_perf["drivers"],
        "emergency": {
            "total": emergency_orders,
            "resolved": sum(1 for o in orders if o.is_emergency and o.status == "delivered"),
            "pending": sum(1 for o in orders if o.is_emergency and o.status in ("pending", "confirmed", "allocated", "in_transit")),
            "standard": total_orders - emergency_orders,
        },
        "historical_zone_demand": hist_zones,
    }


@router.get("/orders/trends")
def order_trends(
    date_range: str = Query("30days"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    cutoff = _cutoff_datetime(date_range)
    q = db.query(Order)
    if cutoff is not None:
        q = q.filter(Order.created_at >= cutoff)
    return _compute_order_trends(q.order_by(Order.created_at.asc()).all(), date_range)


@router.get("/demand/area")
def demand_by_area(
    date_range: str = Query("all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return _compute_demand_by_area(db, _cutoff_datetime(date_range))


@router.get("/tankers/utilization")
def tanker_utilization(
    date_range: str = Query("all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return _compute_tanker_utilization(db, _cutoff_datetime(date_range))


@router.get("/deliveries/performance")
def delivery_performance(
    date_range: str = Query("all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return _compute_driver_and_delivery_stats(db, _cutoff_datetime(date_range))["drivers"]


@router.get("/emergency")
def emergency_stats(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    total = db.query(func.count(Order.id)).filter(Order.is_emergency == True).scalar() or 0
    resolved = db.query(func.count(Order.id)).filter(Order.is_emergency == True, Order.status == "delivered").scalar() or 0
    pending = db.query(func.count(Order.id)).filter(Order.is_emergency == True, Order.status.in_(["pending", "confirmed", "allocated", "in_transit"])).scalar() or 0
    return {"total": total, "resolved": resolved, "pending": pending}
