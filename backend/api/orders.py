from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional, Dict, Any
from datetime import datetime
from core.database import get_db
from core.deps import get_current_user, require_admin_or_operator
from core.emergency_classifier import classify_order_emergency
from models.models import Order, Customer, Location, OrderStatusHistory, Allocation, Operator, Driver, Delivery
from models.user import User
from services.auto_dispatch_service import auto_confirm_and_dispatch_order, auto_dispatch_waiting_orders
from services.geocoding_service import geocode_address, resolve_tanker_coordinates, suggest_addresses
from services.route_optimizer import _resolve_order_coords

router = APIRouter()

# ── Schemas ────────────────────────────────────────────────────────────────
class LocationOut(BaseModel):
    id: int
    address: str
    area: str
    city: str
    latitude: float
    longitude: float

    class Config:
        from_attributes = True

class OrderCreate(BaseModel):
    delivery_location_id: Optional[int] = None
    quantity_litres: int
    purpose: str = "residential"
    priority: str = "normal"
    requested_datetime: datetime
    special_notes: Optional[str] = None
    address: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None

class OrderOut(BaseModel):
    id: int
    customer_id: int
    customer_name: Optional[str] = None
    delivery_location_id: int
    assigned_operator_id: Optional[int] = None
    operator_name: Optional[str] = None
    zone: Optional[str] = None
    quantity_litres: int
    purpose: str
    priority: str
    is_emergency: bool
    requested_datetime: datetime
    scheduled_datetime: Optional[datetime] = None
    status: str
    special_notes: Optional[str] = None
    created_at: datetime
    delivery_location: Optional[LocationOut] = None
    emergency_info: Optional[Dict[str, Any]] = None
    tracking_info: Optional[Dict[str, Any]] = None
    automation_info: Optional[Dict[str, Any]] = None

    class Config:
        from_attributes = True


def _attach_order_metadata(o: Order, db: Session) -> OrderOut:
    item = OrderOut.model_validate(o)
    if o.customer and o.customer.user:
        item.customer_name = o.customer.user.name
    if o.operator and o.operator.user:
        item.operator_name = f"{o.operator.user.name} ({o.operator.zone})"
    # Normalize resolved location coords if legacy fallback was saved
    if item.delivery_location:
        lat, lon, area = _resolve_order_coords(o)
        item.delivery_location.latitude = lat
        item.delivery_location.longitude = lon
        if area and not item.delivery_location.area:
            item.delivery_location.area = area
    if o.allocation and o.allocation.allocation_status in ("active", "completed"):
        alloc = o.allocation
        tanker = alloc.tanker
        driver = alloc.driver
        delivery = alloc.delivery
        driver_has_gps = bool(driver and driver.current_latitude is not None and driver.current_longitude is not None)
        tanker_has_gps = bool(tanker and tanker.current_latitude is not None and tanker.current_longitude is not None)
        has_live_gps = driver_has_gps or tanker_has_gps

        if driver_has_gps:
            t_lat, t_lon = float(driver.current_latitude), float(driver.current_longitude)
        elif tanker:
            t_lat, t_lon = resolve_tanker_coordinates(tanker, db)
        else:
            t_lat, t_lon = None, None

        gps_ts = None
        if driver_has_gps and driver.updated_at:
            gps_ts = driver.updated_at.isoformat()
        elif tanker_has_gps and tanker.updated_at:
            gps_ts = tanker.updated_at.isoformat()

        item.tracking_info = {
            "tanker_id": f"TK-{alloc.tanker_id:03d}" if alloc.tanker_id else None,
            "tanker_vehicle": tanker.vehicle_number if tanker else None,
            "tanker_coords": {"lat": t_lat, "lon": t_lon} if t_lat is not None else None,
            "driver_coords": {"lat": t_lat, "lon": t_lon} if has_live_gps and t_lat is not None else None,
            "has_live_gps": has_live_gps,
            "last_gps_update": gps_ts,
            "driver_id": alloc.driver_id,
            "driver_name": driver.user.name if (driver and driver.user) else None,
            "driver_phone": driver.user.phone if (driver and driver.user) else None,
            "estimated_distance_km": float(alloc.estimated_distance_km) if alloc.estimated_distance_km else None,
            "estimated_travel_min": delivery.estimated_travel_min if (delivery and delivery.estimated_travel_min) else alloc.estimated_travel_min,
            "delivery_status": delivery.delivery_status if delivery else o.status,
            "route_sequence": alloc.route_sequence,
            "route_geometry": (delivery.route_geometry if (delivery and delivery.route_geometry) else alloc.route_geometry),
        }
    return item


# ── Routes ─────────────────────────────────────────────────────────────────
@router.get("")
def list_orders(
    status:     Optional[str] = Query(None),
    priority:   Optional[str] = Query(None),
    customer_id: Optional[int] = Query(None),
    operator_id: Optional[int] = Query(None),
    zone:       Optional[str] = Query(None),
    search:     Optional[str] = Query(None),
    page:       int = Query(1, ge=1),
    page_size:  int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Order).options(
        joinedload(Order.delivery_location),
        joinedload(Order.operator).joinedload(Operator.user),
        joinedload(Order.allocation).joinedload(Allocation.tanker),
        joinedload(Order.allocation).joinedload(Allocation.driver).joinedload(Driver.user),
        joinedload(Order.allocation).joinedload(Allocation.delivery),
    )

    # Customers only see their own orders
    if current_user.role == "customer":
        customer = db.query(Customer).filter(Customer.user_id == current_user.id).first()
        if customer:
            q = q.filter(Order.customer_id == customer.id)
        else:
            return {"orders": [], "total": 0, "page": page, "page_size": page_size}

    # Operators see orders assigned to them or in their zone
    elif current_user.role == "operator":
        op = db.query(Operator).filter(Operator.user_id == current_user.id).first()
        if op:
            q = q.filter((Order.assigned_operator_id == op.id) | (Order.zone == op.zone))
        else:
            return {"orders": [], "total": 0, "page": page, "page_size": page_size}

    if status:     q = q.filter(Order.status == status)
    if priority:   q = q.filter(Order.priority == priority)
    if customer_id: q = q.filter(Order.customer_id == customer_id)
    if operator_id: q = q.filter(Order.assigned_operator_id == operator_id)
    if zone:       q = q.filter(Order.zone == zone)
    if search:
        q = q.filter(Order.special_notes.ilike(f"%{search}%"))

    total = q.count()
    orders = q.order_by(Order.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    
    out_list = [_attach_order_metadata(o, db) for o in orders]

    return {"orders": out_list, "total": total, "page": page, "page_size": page_size}


@router.get("/{order_id}", response_model=OrderOut)
def get_order(order_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    order = (
        db.query(Order)
        .options(
            joinedload(Order.delivery_location),
            joinedload(Order.allocation).joinedload(Allocation.tanker),
            joinedload(Order.allocation).joinedload(Allocation.driver).joinedload(Driver.user),
            joinedload(Order.allocation).joinedload(Allocation.delivery),
        )
        .filter(Order.id == order_id)
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return _attach_order_metadata(order, db)


@router.post("", response_model=OrderOut, status_code=201)
def create_order(
    payload: OrderCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    customer = db.query(Customer).filter(Customer.user_id == current_user.id).first()
    if not customer and current_user.role == "customer":
        raise HTTPException(status_code=400, detail="Customer profile not found")

    # Admins can create orders — use a default customer_id if needed
    customer_id = customer.id if customer else 1

    # Lookup or auto-create location record
    loc = None
    if payload.delivery_location_id:
        loc = db.query(Location).filter(Location.id == payload.delivery_location_id).first()

    if not loc and payload.address:
        addr = payload.address.strip()
        geo = geocode_address(addr)
        lat = payload.latitude if payload.latitude is not None else geo["lat"]
        lon = payload.longitude if payload.longitude is not None else geo["lon"]
        parts = [p.strip() for p in addr.split(",") if p.strip()]
        area = geo.get("area") or (parts[-2] if len(parts) >= 2 else (parts[0] if parts else "Bangalore"))
        loc = Location(
            address=addr,
            area=area[:100],
            city=(geo.get("city") or "Bangalore")[:100],
            latitude=lat,
            longitude=lon,
        )
        db.add(loc)
        db.flush()

    if not loc:
        loc = db.query(Location).first()

    delivery_loc_id = loc.id if loc else 1
    loc_address = loc.address if loc else (payload.address or "")
    loc_area = loc.area if loc else ""

    # Multi-factor AI Emergency Auto-Classification
    classification = classify_order_emergency(
        purpose=payload.purpose,
        address=loc_address,
        notes=payload.special_notes,
        area=loc_area,
        requested_priority=payload.priority,
    )

    final_notes = payload.special_notes or ""
    if classification["is_emergency"]:
        final_notes = f"{final_notes}\n{classification['reason_summary']}".strip()

    order = Order(
        customer_id=customer_id,
        delivery_location_id=delivery_loc_id,
        quantity_litres=payload.quantity_litres,
        purpose=payload.purpose.lower() if payload.purpose.lower() in ["residential", "commercial", "agricultural", "industrial", "emergency"] else "residential",
        priority=classification["priority"],
        is_emergency=classification["is_emergency"],
        requested_datetime=payload.requested_datetime,
        special_notes=final_notes,
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    # Log status history with auto-classification explanation
    history = OrderStatusHistory(
        order_id=order.id,
        previous_status=None,
        new_status="pending",
        changed_by=current_user.id,
        change_reason=classification["reason_summary"][:250],
    )
    db.add(history)
    db.commit()
    db.refresh(order)

    # Fully Automated Pipeline: auto-match Regional Operator Hub + auto-assign available Driver & Tanker
    automation_result = auto_confirm_and_dispatch_order(
        order_id=order.id,
        changed_by_user_id=current_user.id,
        db=db,
        commit=True,
    )

    order = (
        db.query(Order)
        .options(
            joinedload(Order.delivery_location),
            joinedload(Order.allocation).joinedload(Allocation.tanker),
            joinedload(Order.allocation).joinedload(Allocation.driver).joinedload(Driver.user),
            joinedload(Order.allocation).joinedload(Allocation.delivery),
        )
        .filter(Order.id == order.id)
        .first()
    )
    out = _attach_order_metadata(order, db)
    order_dict = out.model_dump()
    order_dict["emergency_info"] = classification
    order_dict["automation_info"] = automation_result
    return order_dict


@router.post("/auto-dispatch")
def trigger_auto_dispatch_all(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_or_operator),
):
    """Automatically match hubs and assign available drivers/tankers for all pending/confirmed orders."""
    op_id = None
    op_zone = None
    if current_user.role == "operator":
        op = db.query(Operator).filter(Operator.user_id == current_user.id).first()
        if not op:
            raise HTTPException(status_code=404, detail="Operator profile not found")
        op_id = op.id
        op_zone = op.zone
    return auto_dispatch_waiting_orders(
        db=db,
        changed_by_user_id=current_user.id,
        operator_id=op_id,
        operator_zone=op_zone,
        commit=True,
    )


@router.post("/{order_id}/auto-dispatch")
def trigger_auto_dispatch_single(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_or_operator),
):
    """Automatically match the regional hub and assign an available driver/tanker for one order."""
    op_override = None
    if current_user.role == "operator":
        op = db.query(Operator).filter(Operator.user_id == current_user.id).first()
        if op:
            op_override = op.id
    try:
        return auto_confirm_and_dispatch_order(
            order_id=order_id,
            changed_by_user_id=current_user.id,
            db=db,
            operator_override_id=op_override,
            commit=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/geocode/suggest")
def suggest_order_addresses(
    q: str = Query(..., min_length=2, description="Partial address query"),
    limit: int = Query(5, ge=1, le=10),
    current_user: User = Depends(get_current_user),
):
    """Suggest matching OpenStreetMap and verified landmark locations as the user types."""
    return {"suggestions": suggest_addresses(q, limit=limit)}


@router.post("/geocode")
def geocode_order_address(
    body: dict,
    current_user: User = Depends(get_current_user),
):
    """Geocode an address string using free OpenStreetMap Nominatim + area catalog."""
    address = (body.get("address") or "").strip()
    if not address:
        raise HTTPException(status_code=400, detail="Address is required")
    return geocode_address(address)


@router.patch("/{order_id}/cancel")
def cancel_order(
    order_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status in ("delivered", "cancelled", "failed"):
        raise HTTPException(status_code=400, detail=f"Cannot cancel order in '{order.status}' status")

    prev = order.status
    order.status = "cancelled"
    db.add(OrderStatusHistory(order_id=order.id, previous_status=prev, new_status="cancelled", changed_by=current_user.id))
    db.commit()
    return {"id": order_id, "status": "cancelled"}
