from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from collections import defaultdict
from pydantic import BaseModel
from typing import Optional, List, Dict, Any
from datetime import datetime
from core.database import get_db
from core.deps import get_current_user, require_admin, require_operator, require_admin_or_operator
from models.models import (
    Operator, Driver, Tanker, Order, Customer,
    Allocation, Delivery, OrderStatusHistory, Location
)
from models.user import User
from services.auto_dispatch_service import (
    BANGALORE_ZONES,
    auto_confirm_and_dispatch_order,
    auto_dispatch_waiting_orders,
    detect_zone_from_text,
)
from services.fleet_rules import (
    assign_driver_to_tanker_for_today,
    is_driver_online,
    is_tanker_locked_today,
    release_expired_daily_tanker_locks,
)
from services.geocoding_service import resolve_tanker_coordinates
from services.osrm_service import get_route_geometry
from services.route_optimizer import _resolve_order_coords

router = APIRouter()


# ── Schemas ────────────────────────────────────────────────────────────────
class RouteOrderRequest(BaseModel):
    order_id: int
    operator_id: int
    notes: Optional[str] = None

class AssignDriverRequest(BaseModel):
    order_id: int
    driver_id: int
    tanker_id: int
    notes: Optional[str] = None

class FleetAssignRequest(BaseModel):
    operator_id: int
    driver_ids: Optional[List[int]] = None
    tanker_ids: Optional[List[int]] = None

class OperatorOut(BaseModel):
    id: int
    user_id: int
    name: str
    email: str
    phone: Optional[str]
    zone: str
    city: str
    coverage_areas: Optional[str]
    hub_address: Optional[str]
    operating_radius_km: float
    status: str
    active_drivers_count: int = 0
    available_drivers_count: int = 0
    active_tankers_count: int = 0
    available_tankers_count: int = 0
    pending_orders_count: int = 0
    created_at: datetime


def _hub_driver_filter(op: Operator):
    """Drivers strictly belonging to this operator hub (or unassigned in this exact zone)."""
    return (Driver.assigned_operator_id == op.id) | (
        (Driver.assigned_operator_id == None) & (Driver.zone == op.zone)
    )


def _hub_tanker_filter(op: Operator):
    """Tankers strictly belonging to this operator hub (or unassigned in this exact zone)."""
    return (Tanker.assigned_operator_id == op.id) | (
        (Tanker.assigned_operator_id == None) & (Tanker.zone == op.zone)
    )


# ── Routes ─────────────────────────────────────────────────────────────────
@router.get("/zones")
def get_zones():
    """Return all standard Bangalore operating zones and depots."""
    return BANGALORE_ZONES


@router.get("", response_model=List[OperatorOut])
def list_operators(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List all registered operators with active fleet counts and pending order counts."""
    if release_expired_daily_tanker_locks(db):
        db.commit()
    operators = db.query(Operator).options(joinedload(Operator.user)).all()
    if not operators:
        return []

    # Prefetch drivers, tankers, and pending order counts in 3 bulk queries (O(1) DB round-trips)
    all_drivers = db.query(Driver).all()
    drivers_by_op: Dict[int, List[Driver]] = defaultdict(list)
    unassigned_drivers_by_zone: Dict[str, List[Driver]] = defaultdict(list)
    for d in all_drivers:
        if d.assigned_operator_id is not None:
            drivers_by_op[d.assigned_operator_id].append(d)
        elif d.zone:
            unassigned_drivers_by_zone[d.zone].append(d)

    all_tankers = db.query(Tanker).all()
    tankers_by_op: Dict[int, List[Tanker]] = defaultdict(list)
    unassigned_tankers_by_zone: Dict[str, List[Tanker]] = defaultdict(list)
    for t in all_tankers:
        if t.assigned_operator_id is not None:
            tankers_by_op[t.assigned_operator_id].append(t)
        elif t.zone:
            unassigned_tankers_by_zone[t.zone].append(t)

    pending_counts = dict(
        db.query(Order.assigned_operator_id, func.count(Order.id))
        .filter(
            Order.assigned_operator_id.isnot(None),
            Order.status.in_(["pending", "confirmed"]),
        )
        .group_by(Order.assigned_operator_id)
        .all()
    )

    results = []
    for op in operators:
        hub_drivers = drivers_by_op.get(op.id, []) + unassigned_drivers_by_zone.get(op.zone, [])
        online_hub_drivers = [d for d in hub_drivers if is_driver_online(d)]
        drv_count = len(online_hub_drivers)
        drv_avail = sum(1 for d in online_hub_drivers if d.availability_status == "available")

        hub_tankers = tankers_by_op.get(op.id, []) + unassigned_tankers_by_zone.get(op.zone, [])
        tnk_count = len(hub_tankers)
        tnk_avail = sum(1 for t in hub_tankers if t.status == "available")

        order_count = int(pending_counts.get(op.id, 0))

        results.append(OperatorOut(
            id=op.id,
            user_id=op.user_id,
            name=op.user.name if op.user else "Operator",
            email=op.user.email if op.user else "",
            phone=op.contact_phone or (op.user.phone if op.user else None),
            zone=op.zone,
            city=op.city or "Bangalore",
            coverage_areas=op.coverage_areas,
            hub_address=op.hub_address,
            operating_radius_km=float(op.operating_radius_km or 15.0),
            status=op.status or "active",
            active_drivers_count=drv_count,
            available_drivers_count=drv_avail,
            active_tankers_count=tnk_count,
            available_tankers_count=tnk_avail,
            pending_orders_count=order_count,
            created_at=op.created_at,
        ))
    return results


@router.get("/me")
def get_my_operator_hub(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_operator),
):
    """
    Returns the logged-in Operator's regional hub overview:
    - Profile info
    - Assigned & Zone Drivers
    - Assigned & Zone Tankers
    - Orders assigned to this hub
    - Fleet KPIs
    """
    op = db.query(Operator).filter(Operator.user_id == current_user.id).first()
    if not op:
        raise HTTPException(status_code=404, detail="Operator profile not found for this account.")

    if release_expired_daily_tanker_locks(db):
        db.commit()

    # 1. Hub Drivers: return all hub drivers (sorted online-first) with explicit is_online flag
    drivers_q = (
        db.query(Driver)
        .options(joinedload(Driver.user))
        .filter(_hub_driver_filter(op))
        .all()
    )
    online_drivers_count = sum(1 for d in drivers_q if is_driver_online(d))
    offline_drivers_count = len(drivers_q) - online_drivers_count

    # Pre-index today's assigned tanker per driver (1-to-1)
    hub_tankers_all = (
        db.query(Tanker)
        .options(joinedload(Tanker.assigned_driver).joinedload(Driver.user))
        .filter(_hub_tanker_filter(op))
        .all()
    )
    tanker_by_driver_id = {
        t.assigned_driver_id: t for t in hub_tankers_all if t.assigned_driver_id is not None
    }
    missing_driver_ids = [d.id for d in drivers_q if d.id not in tanker_by_driver_id]
    if missing_driver_ids:
        for extra_t in db.query(Tanker).filter(Tanker.assigned_driver_id.in_(missing_driver_ids)).all():
            if extra_t.assigned_driver_id is not None:
                tanker_by_driver_id[extra_t.assigned_driver_id] = extra_t

    drivers_sorted = sorted(
        drivers_q,
        key=lambda d: (0 if is_driver_online(d) else 1, (d.user.name if d.user else "").lower()),
    )

    drivers_list = []
    for d in drivers_sorted:
        d_is_online = is_driver_online(d)
        d_has_gps = d.current_latitude is not None and d.current_longitude is not None
        assigned_tnk = tanker_by_driver_id.get(d.id)
        drivers_list.append({
            "id": d.id,
            "user_id": d.user_id,
            "name": d.user.name if d.user else f"Driver #{d.id}",
            "phone": d.user.phone if d.user else None,
            "license_number": d.license_number,
            "experience_years": d.experience_years,
            "availability_status": d.availability_status,
            "is_online": d_is_online,
            "zone": d.zone or op.zone,
            "assigned_operator_id": d.assigned_operator_id,
            "assigned_tanker_id": assigned_tnk.id if assigned_tnk else None,
            "assigned_tanker_vehicle": assigned_tnk.vehicle_number if assigned_tnk else None,
            "is_locked_today": is_tanker_locked_today(assigned_tnk),
            "current_latitude": float(d.current_latitude) if d.current_latitude is not None else None,
            "current_longitude": float(d.current_longitude) if d.current_longitude is not None else None,
            "has_live_gps": d_has_gps,
            "last_gps_update": d.updated_at.isoformat() if (d_has_gps and d.updated_at) else None,
            "rating": float(d.rating) if d.rating else 5.0,
            "total_deliveries": d.total_deliveries,
        })

    # 2. Hub Tankers: strictly belonging to this operator hub
    tankers_list = []
    for t in hub_tankers_all:
        t_has_gps = t.current_latitude is not None and t.current_longitude is not None
        tankers_list.append({
            "id": t.id,
            "vehicle_number": t.vehicle_number,
            "capacity_litres": t.capacity_litres,
            "water_type": "Potable Water",
            "status": t.status,
            "fuel_type": t.fuel_type,
            "zone": t.zone or op.zone,
            "assigned_operator_id": t.assigned_operator_id,
            "assigned_driver_id": t.assigned_driver_id,
            "driver_name": t.assigned_driver.user.name if (t.assigned_driver and t.assigned_driver.user) else None,
            "driver_assigned_date": str(t.driver_assigned_date) if t.driver_assigned_date else None,
            "is_driver_locked_today": is_tanker_locked_today(t),
            "manufacture_year": t.manufacture_year,
            "notes": t.notes,
            "current_latitude": float(t.current_latitude) if t.current_latitude is not None else None,
            "current_longitude": float(t.current_longitude) if t.current_longitude is not None else None,
            "has_live_gps": t_has_gps,
        })

    # 3. Orders assigned to this operator or matching zone
    orders_q = (
        db.query(Order)
        .options(
            joinedload(Order.customer).joinedload(Customer.user),
            joinedload(Order.delivery_location),
            joinedload(Order.allocation).joinedload(Allocation.driver).joinedload(Driver.user),
            joinedload(Order.allocation).joinedload(Allocation.tanker),
            joinedload(Order.allocation).joinedload(Allocation.delivery),
        )
        .filter((Order.assigned_operator_id == op.id) | (Order.zone == op.zone))
        .order_by(Order.created_at.desc())
        .all()
    )
    orders_list = []
    for o in orders_q:
        alloc_data = None
        if o.allocation:
            drv = o.allocation.driver
            tnk = o.allocation.tanker
            deliv = o.allocation.delivery
            drv_has_gps = bool(drv and drv.current_latitude is not None and drv.current_longitude is not None)
            tnk_has_gps = bool(tnk and tnk.current_latitude is not None and tnk.current_longitude is not None)
            live_lat = float(drv.current_latitude) if drv_has_gps else (float(tnk.current_latitude) if tnk_has_gps else None)
            live_lon = float(drv.current_longitude) if drv_has_gps else (float(tnk.current_longitude) if tnk_has_gps else None)
            alloc_data = {
                "id": o.allocation.id,
                "tanker_id": o.allocation.tanker_id,
                "tanker_number": tnk.vehicle_number if tnk else None,
                "driver_id": o.allocation.driver_id,
                "driver_name": drv.user.name if (drv and drv.user) else None,
                "driver_phone": drv.user.phone if (drv and drv.user) else None,
                "driver_coords": {"lat": live_lat, "lon": live_lon} if live_lat is not None else None,
                "has_live_gps": drv_has_gps or tnk_has_gps,
                "last_gps_update": drv.updated_at.isoformat() if (drv_has_gps and drv.updated_at) else None,
                "estimated_distance_km": float(o.allocation.estimated_distance_km) if o.allocation.estimated_distance_km else None,
                "estimated_travel_min": deliv.estimated_travel_min if (deliv and deliv.estimated_travel_min) else o.allocation.estimated_travel_min,
                "delivery_status": deliv.delivery_status if deliv else o.status,
                "route_geometry": deliv.route_geometry if (deliv and deliv.route_geometry) else o.allocation.route_geometry,
                "allocation_status": o.allocation.allocation_status,
            }

        loc_lat, loc_lon, loc_area = _resolve_order_coords(o)
        orders_list.append({
            "id": o.id,
            "customer_id": o.customer_id,
            "customer_name": o.customer.user.name if (o.customer and o.customer.user) else "Customer",
            "quantity_litres": o.quantity_litres,
            "purpose": o.purpose,
            "priority": o.priority,
            "is_emergency": o.is_emergency,
            "status": o.status,
            "zone": o.zone or op.zone,
            "special_notes": o.special_notes,
            "requested_datetime": o.requested_datetime,
            "scheduled_datetime": o.scheduled_datetime,
            "created_at": o.created_at,
            "delivery_location": {
                "id": o.delivery_location.id if o.delivery_location else None,
                "address": o.delivery_location.address if o.delivery_location else "Bangalore",
                "area": loc_area or (o.delivery_location.area if o.delivery_location else op.zone),
                "city": o.delivery_location.city if o.delivery_location else "Bangalore",
                "latitude": loc_lat,
                "longitude": loc_lon,
            },
            "allocation": alloc_data,
        })

    # KPIs
    pending_count = sum(1 for o in orders_list if o["status"] in ("pending", "confirmed"))
    active_deliveries = sum(1 for o in orders_list if o["status"] in ("allocated", "in_transit"))
    delivered_count = sum(1 for o in orders_list if o["status"] == "delivered")
    available_drivers_count = sum(1 for d in drivers_list if d["is_online"] and d["availability_status"] == "available")
    available_tankers_count = sum(1 for t in tankers_list if t["status"] == "available")

    return {
        "operator": {
            "id": op.id,
            "user_id": op.user_id,
            "name": current_user.name,
            "email": current_user.email,
            "phone": op.contact_phone or current_user.phone,
            "zone": op.zone,
            "city": op.city or "Bangalore",
            "coverage_areas": op.coverage_areas,
            "hub_address": op.hub_address,
            "operating_radius_km": float(op.operating_radius_km or 15.0),
            "status": op.status,
        },
        "kpis": {
            "pending_dispatch": pending_count,
            "active_deliveries": active_deliveries,
            "completed_deliveries": delivered_count,
            "total_zone_orders": len(orders_list),
            "available_drivers": available_drivers_count,
            "online_drivers": online_drivers_count,
            "offline_drivers": offline_drivers_count,
            "available_tankers": available_tankers_count,
            "total_drivers": len(drivers_list),
            "total_tankers": len(tankers_list),
            "total_capacity_litres": sum(int(t.get("capacity_litres") or 0) for t in tankers_list),
        },
        "orders": orders_list,
        "drivers": drivers_list,
        "tankers": tankers_list,
    }


@router.post("/route-order")
def route_order_to_operator(
    payload: RouteOrderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_or_operator),
):
    """
    Admin routes an incoming order to a regional Operator hub.
    Sets assigned_operator_id and zone on the order.
    """
    order = db.query(Order).filter(Order.id == payload.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    op = db.query(Operator).options(joinedload(Operator.user)).filter(Operator.id == payload.operator_id).first()
    if not op:
        raise HTTPException(status_code=404, detail="Operator not found")

    prev_op_id = order.assigned_operator_id
    order.assigned_operator_id = op.id
    order.zone = op.zone

    # Add order status note
    operator_name = op.user.name if op.user else f"Hub #{op.id}"
    reason = f"Routed to {op.zone} Hub (Operator: {operator_name})"
    if payload.notes:
        reason += f" - {payload.notes}"

    history = OrderStatusHistory(
        order_id=order.id,
        previous_status=order.status,
        new_status=order.status,
        changed_by=current_user.id,
        change_reason=reason[:250],
    )
    db.add(history)
    db.commit()
    db.refresh(order)

    # Automatically assign best available driver & tanker for the confirmed hub
    auto_res = auto_confirm_and_dispatch_order(
        order_id=order.id,
        changed_by_user_id=current_user.id,
        db=db,
        operator_override_id=op.id,
        commit=True,
    )

    return {
        "success": True,
        "message": auto_res.get("message") or f"Order #{order.id} successfully routed to {op.zone} regional operator ({operator_name}).",
        "order_id": order.id,
        "operator_id": op.id,
        "operator_name": operator_name,
        "zone": op.zone,
        "dispatched": auto_res.get("dispatched", False),
        "driver_name": auto_res.get("driver_name"),
        "tanker_vehicle": auto_res.get("tanker_vehicle"),
        "order_status": auto_res.get("order_status", order.status),
    }


@router.post("/auto-route")
def auto_route_orders_to_operators(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """
    Admin triggers zero-touch end-to-end automation:
    matches all waiting orders to their closest active Regional Operator Hub
    AND auto-assigns available drivers & tankers immediately.
    """
    operators = db.query(Operator).filter(Operator.status == "active").all()
    if not operators:
        raise HTTPException(
            status_code=400,
            detail="No active operators registered yet. Please register operators for Bangalore zones first."
        )

    summary = auto_dispatch_waiting_orders(
        db=db,
        changed_by_user_id=current_user.id,
        commit=True,
    )
    routed_orders = [
        {
            "order_id": r["order_id"],
            "zone": r.get("zone"),
            "operator_id": r.get("operator_id"),
            "operator_name": r.get("operator_name"),
            "dispatched": r.get("dispatched", False),
            "driver_name": r.get("driver_name"),
            "tanker_vehicle": r.get("tanker_vehicle"),
        }
        for r in summary["results"]
    ]
    return {
        "success": True,
        "total_unassigned": summary["processed_count"],
        "routed_count": summary["processed_count"],
        "dispatched_count": summary["dispatched_count"],
        "queued_count": summary["queued_count"],
        "routed_orders": routed_orders,
        "skipped_count": 0,
        "message": summary["message"],
    }


@router.post("/assign-driver")
def operator_assign_driver(
    payload: AssignDriverRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_or_operator),
):
    """
    Operator (or Admin) assigns a specific driver and tanker to an order in their zone.
    Creates an Allocation and Delivery record and transitions Order status to 'allocated'.
    """
    order = db.query(Order).filter(Order.id == payload.order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if order.status in ("delivered", "cancelled", "failed"):
        raise HTTPException(status_code=400, detail=f"Cannot allocate order in '{order.status}' status")

    driver = db.query(Driver).options(joinedload(Driver.user)).filter(Driver.id == payload.driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")

    tanker = db.query(Tanker).options(joinedload(Tanker.assigned_driver).joinedload(Driver.user)).filter(Tanker.id == payload.tanker_id).first()
    if not tanker:
        raise HTTPException(status_code=404, detail="Tanker not found")

    if tanker.capacity_litres < order.quantity_litres:
        raise HTTPException(
            status_code=400,
            detail=f"Tanker capacity ({tanker.capacity_litres:,} L) is less than order quantity ({order.quantity_litres:,} L)"
        )

    # Enforce online-only driver, 1-to-1 driver-to-tanker, and whole-day tanker lock
    try:
        assign_driver_to_tanker_for_today(tanker, driver, db, enforce_online=True)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    # If order already has an active allocation, cancel the old one first
    old_alloc = db.query(Allocation).filter(Allocation.order_id == order.id, Allocation.allocation_status == "active").first()
    if old_alloc:
        old_alloc.allocation_status = "cancelled"
        old_alloc.cancelled_at = datetime.utcnow()
        old_alloc.cancellation_reason = "Re-assigned by Operator"

    # Compute real OSRM distance, travel time, and polyline geometry
    t_lat, t_lon = resolve_tanker_coordinates(tanker, db)
    dest_lat, dest_lon, _ = _resolve_order_coords(order)
    geom = get_route_geometry([(t_lat, t_lon), (dest_lat, dest_lon)])

    # Create new Allocation
    allocation = Allocation(
        order_id=order.id,
        tanker_id=tanker.id,
        driver_id=driver.id,
        estimated_distance_km=geom["distance_km"],
        estimated_travel_min=geom["duration_min"],
        allocation_status="active",
        allocation_score=0.95,
        allocation_reason=payload.notes or f"Dispatched by regional operator for zone {order.zone or 'Bangalore'}",
        allocated_by=current_user.id,
        route_sequence=1,
        route_geometry=geom["coordinates"],
    )
    db.add(allocation)
    db.flush()

    # Create or update Delivery
    old_del = db.query(Delivery).filter(Delivery.order_id == order.id).first()
    if old_del:
        old_del.allocation_id = allocation.id
        old_del.tanker_id = tanker.id
        old_del.driver_id = driver.id
        old_del.delivery_status = "scheduled"
        old_del.route_sequence = 1
        old_del.estimated_travel_min = geom["duration_min"]
        old_del.route_geometry = geom["coordinates"]
    else:
        delivery = Delivery(
            order_id=order.id,
            allocation_id=allocation.id,
            tanker_id=tanker.id,
            driver_id=driver.id,
            destination_location_id=order.delivery_location_id,
            delivery_status="scheduled",
            route_sequence=1,
            estimated_travel_min=geom["duration_min"],
            route_geometry=geom["coordinates"],
        )
        db.add(delivery)

    # Update states
    prev_status = order.status
    order.status = "allocated"
    order.scheduled_datetime = datetime.utcnow()
    driver.availability_status = "on_duty"
    tanker.status = "in_transit"

    # Also bind driver & tanker to this order's zone if unassigned
    if order.zone:
        if not driver.zone:
            driver.zone = order.zone
        if not tanker.zone:
            tanker.zone = order.zone
    if order.assigned_operator_id:
        if not driver.assigned_operator_id:
            driver.assigned_operator_id = order.assigned_operator_id
        if not tanker.assigned_operator_id:
            tanker.assigned_operator_id = order.assigned_operator_id

    # Log status history
    driver_name = driver.user.name if driver.user else f"Driver #{driver.id}"
    db.add(OrderStatusHistory(
        order_id=order.id,
        previous_status=prev_status,
        new_status="allocated",
        changed_by=current_user.id,
        change_reason=f"Operator dispatched Driver {driver_name} with Tanker {tanker.vehicle_number}",
    ))

    db.commit()
    db.refresh(order)

    return {
        "success": True,
        "message": f"Order #{order.id} dispatched! Driver {driver_name} assigned with Tanker {tanker.vehicle_number}.",
        "order_id": order.id,
        "allocation_id": allocation.id,
        "driver_id": driver.id,
        "driver_name": driver_name,
        "tanker_id": tanker.id,
        "tanker_number": tanker.vehicle_number,
        "order_status": order.status,
    }


@router.post("/fleet/assign")
def assign_fleet_to_operator(
    payload: FleetAssignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_or_operator),
):
    """Assign drivers or tankers to an Operator's regional hub depot."""
    op = db.query(Operator).filter(Operator.id == payload.operator_id).first()
    if not op:
        raise HTTPException(status_code=404, detail="Operator not found")

    updated_drivers = 0
    if payload.driver_ids:
        for d_id in payload.driver_ids:
            drv = db.query(Driver).filter(Driver.id == d_id).first()
            if drv:
                drv.assigned_operator_id = op.id
                drv.zone = op.zone
                updated_drivers += 1

    updated_tankers = 0
    if payload.tanker_ids:
        for t_id in payload.tanker_ids:
            tnk = db.query(Tanker).filter(Tanker.id == t_id).first()
            if tnk:
                tnk.assigned_operator_id = op.id
                tnk.zone = op.zone
                updated_tankers += 1

    db.commit()
    return {
        "success": True,
        "message": f"Assigned {updated_drivers} drivers and {updated_tankers} tankers to {op.zone} regional hub.",
        "operator_id": op.id,
        "zone": op.zone,
        "drivers_assigned": updated_drivers,
        "tankers_assigned": updated_tankers,
    }

