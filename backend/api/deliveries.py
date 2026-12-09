from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.deps import get_current_user
from models.models import Allocation, Delivery, Driver, Operator, Order, OrderStatusHistory, Tanker
from models.user import User
from services.auto_dispatch_service import auto_dispatch_waiting_orders
from services.geocoding_service import resolve_tanker_coordinates
from services.osrm_service import get_route_geometry
from services.route_optimizer import _resolve_order_coords

router = APIRouter()

ACTIVE_DELIVERY_STATUSES = ["scheduled", "en_route_pickup", "at_pickup", "en_route_delivery", "arrived"]


def _serialize(d: Delivery, db: Optional[Session] = None, include_route: bool = False) -> dict:
    cust_name = "Customer"
    if d.order and d.order.customer and d.order.customer.user:
        cust_name = d.order.customer.user.name

    driver_name = d.driver.user.name if (d.driver and d.driver.user) else f"Driver #{d.driver_id}"
    driver_phone = d.driver.user.phone if (d.driver and d.driver.user) else None
    qty = d.actual_quantity_litres or (d.order.quantity_litres if d.order else 10000)
    tanker_code = f"TK-{d.tanker_id:03d}"
    tanker_veh = d.tanker.vehicle_number if d.tanker else ""
    dist = float(d.allocation.estimated_distance_km) if (d.allocation and d.allocation.estimated_distance_km) else 10.0
    travel_min = d.estimated_travel_min or (d.allocation.estimated_travel_min if d.allocation else None) or max(10, int(dist / 32 * 60))

    dest_addr = d.destination_location.address if d.destination_location else (
        d.order.delivery_location.address if (d.order and d.order.delivery_location) else "Delivery Destination"
    )
    pickup_addr = d.pickup_location.address if d.pickup_location else "Regional Water Depot"

    if d.order:
        dest_lat, dest_lon, dest_area = _resolve_order_coords(d.order)
    elif d.destination_location and d.destination_location.latitude is not None:
        dest_lat = float(d.destination_location.latitude)
        dest_lon = float(d.destination_location.longitude)
        dest_area = d.destination_location.area
    else:
        dest_lat, dest_lon, dest_area = 12.9716, 77.5946, "Service Area"

    driver_has_gps = bool(d.driver and d.driver.current_latitude is not None and d.driver.current_longitude is not None)
    tanker_has_gps = bool(d.tanker and d.tanker.current_latitude is not None and d.tanker.current_longitude is not None)
    has_live_gps = driver_has_gps or tanker_has_gps

    if driver_has_gps:
        tanker_lat, tanker_lon = float(d.driver.current_latitude), float(d.driver.current_longitude)
    elif d.tanker:
        tanker_lat, tanker_lon = resolve_tanker_coordinates(d.tanker, db)
    else:
        tanker_lat, tanker_lon = 12.8452, 77.6602

    if d.pickup_location and d.pickup_location.latitude is not None:
        pickup_lat = float(d.pickup_location.latitude)
        pickup_lon = float(d.pickup_location.longitude)
    else:
        pickup_lat, pickup_lon = tanker_lat, tanker_lon

    route_coords = d.route_geometry if isinstance(d.route_geometry, list) and len(d.route_geometry) >= 2 else None
    route_source = "stored_osrm" if route_coords else "osrm"
    if include_route and not route_coords:
        geom = get_route_geometry([(tanker_lat, tanker_lon), (dest_lat, dest_lon)])
        route_coords = geom["coordinates"]
        route_source = geom["source"]

    timeline = [
        {"status": "Assigned", "time": d.created_at.isoformat() if d.created_at else None, "note": "Delivery allocated to driver"}
    ]
    if d.start_time:
        timeline.append({"status": "Started", "time": d.start_time.isoformat(), "note": "Driver en route to pickup"})
    if d.arrived_at_pickup_time:
        timeline.append({"status": "At Pickup", "time": d.arrived_at_pickup_time.isoformat(), "note": "Tanker loading water"})
    if d.departed_pickup_time:
        timeline.append({"status": "In Transit", "time": d.departed_pickup_time.isoformat(), "note": "En route to customer location"})
    if d.arrival_time:
        timeline.append({"status": "Arrived", "time": d.arrival_time.isoformat(), "note": "Arrived at destination"})
    if d.completion_time:
        timeline.append({"status": "Delivered", "time": d.completion_time.isoformat(), "note": "Water delivered successfully"})

    return {
        "id": f"DEL-{d.id:03d}",
        "raw_id": d.id,
        "order_id": f"ORD-2026-{d.order_id:03d}",
        "raw_order_id": d.order_id,
        "allocation_id": d.allocation_id,
        "tanker_id": tanker_code,
        "raw_tanker_id": d.tanker_id,
        "tanker_vehicle": tanker_veh,
        "tanker_coords": {"lat": tanker_lat, "lon": tanker_lon},
        "driver_coords": {"lat": tanker_lat, "lon": tanker_lon} if has_live_gps else None,
        "has_live_gps": has_live_gps,
        "driver_id": d.driver_id,
        "driver_name": driver_name,
        "driver_phone": driver_phone,
        "customer_name": cust_name,
        "quantity": qty,
        "distance": dist,
        "estimated_travel_min": travel_min,
        "route_sequence": d.route_sequence or (d.allocation.route_sequence if d.allocation else 1),
        "route_geometry": route_coords,
        "route_source": route_source,
        "destination": {"address": dest_addr, "area": dest_area, "lat": dest_lat, "lon": dest_lon},
        "pickup": {"address": pickup_addr, "lat": pickup_lat, "lon": pickup_lon},
        "delivery_status": d.delivery_status,
        "status": d.delivery_status,
        "start_time": d.start_time.isoformat() if d.start_time else None,
        "arrival_time": d.arrival_time.isoformat() if d.arrival_time else None,
        "completion_time": d.completion_time.isoformat() if d.completion_time else None,
        "actual_quantity_litres": d.actual_quantity_litres,
        "driver_notes": d.driver_notes,
        "gps_updated_at": (
            d.driver.updated_at.isoformat() if (driver_has_gps and d.driver.updated_at)
            else (d.tanker.updated_at.isoformat() if (d.tanker and d.tanker.updated_at) else None)
        ),
        "timeline": timeline,
    }


@router.get("")
def list_deliveries(
    status: Optional[str] = Query(None),
    driver_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Delivery).options(
        joinedload(Delivery.order).joinedload(Order.delivery_location),
        joinedload(Delivery.order).joinedload(Order.customer),
        joinedload(Delivery.tanker),
        joinedload(Delivery.driver).joinedload(Driver.user),
        joinedload(Delivery.allocation),
        joinedload(Delivery.destination_location),
        joinedload(Delivery.pickup_location),
    )

    if current_user.role == "driver":
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if driver:
            q = q.filter(Delivery.driver_id == driver.id)
        else:
            return {"deliveries": [], "total": 0}

    if status:
        q = q.filter(Delivery.delivery_status == status)
    if driver_id:
        q = q.filter(Delivery.driver_id == driver_id)

    deliveries = q.order_by(Delivery.created_at.desc()).all()
    return {"deliveries": [_serialize(d, db=db) for d in deliveries], "total": len(deliveries)}


@router.get("/active")
def get_active_deliveries(
    include_routes: bool = Query(True),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = (
        db.query(Delivery)
        .options(
            joinedload(Delivery.order).joinedload(Order.delivery_location),
            joinedload(Delivery.order).joinedload(Order.customer),
            joinedload(Delivery.tanker),
            joinedload(Delivery.driver).joinedload(Driver.user),
            joinedload(Delivery.allocation),
            joinedload(Delivery.destination_location),
            joinedload(Delivery.pickup_location),
        )
        .filter(Delivery.delivery_status.in_(ACTIVE_DELIVERY_STATUSES))
    )
    if current_user.role == "driver":
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if driver:
            q = q.filter(Delivery.driver_id == driver.id)
        else:
            return []
    elif current_user.role == "operator":
        op = db.query(Operator).filter(Operator.user_id == current_user.id).first()
        if op:
            q = q.filter(
                Delivery.order.has((Order.assigned_operator_id == op.id) | (Order.zone == op.zone))
                | Delivery.driver.has(Driver.assigned_operator_id == op.id)
            )
        else:
            return []
    deliveries = q.order_by(Delivery.route_sequence.asc(), Delivery.created_at.desc()).all()
    return [_serialize(d, db=db, include_route=include_routes) for d in deliveries]


@router.get("/{delivery_id}")
def get_delivery(delivery_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    delivery = db.query(Delivery).filter(Delivery.id == delivery_id).first()
    if not delivery:
        raise HTTPException(status_code=404, detail="Delivery not found")
    return _serialize(delivery, db=db, include_route=True)


@router.patch("/{delivery_id}/status")
def update_delivery_status(
    delivery_id: int,
    body: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    delivery = db.query(Delivery).filter(Delivery.id == delivery_id).first()
    if not delivery:
        raise HTTPException(status_code=404, detail="Delivery not found")

    new_status = body.get("status")
    note = body.get("note", "")

    now = datetime.utcnow()
    delivery.delivery_status = new_status

    if new_status == "en_route_pickup" and not delivery.start_time:
        delivery.start_time = now
    elif new_status == "at_pickup" and not delivery.arrived_at_pickup_time:
        delivery.arrived_at_pickup_time = now
    elif new_status == "en_route_delivery":
        if not delivery.departed_pickup_time:
            delivery.departed_pickup_time = now
        if delivery.order and delivery.order.status != "in_transit":
            prev = delivery.order.status
            delivery.order.status = "in_transit"
            db.add(OrderStatusHistory(
                order_id=delivery.order.id,
                previous_status=prev,
                new_status="in_transit",
                changed_by=current_user.id,
                change_reason=note or "Driver en route to customer",
            ))
    elif new_status == "arrived" and not delivery.arrival_time:
        delivery.arrival_time = now
    elif new_status == "completed" and not delivery.completion_time:
        delivery.completion_time = now
        order = db.query(Order).filter(Order.id == delivery.order_id).first()
        if order:
            prev = order.status
            order.status = "delivered"
            db.add(OrderStatusHistory(
                order_id=order.id,
                previous_status=prev,
                new_status="delivered",
                changed_by=current_user.id,
                change_reason=note or "Delivery completed",
            ))

        if delivery.allocation:
            delivery.allocation.allocation_status = "completed"

        # Free driver & tanker only when no other active multi-stop deliveries remain
        remaining_driver_stops = (
            db.query(Delivery)
            .filter(
                Delivery.driver_id == delivery.driver_id,
                Delivery.id != delivery.id,
                Delivery.delivery_status.in_(ACTIVE_DELIVERY_STATUSES),
            )
            .count()
        )
        driver = db.query(Driver).filter(Driver.id == delivery.driver_id).first()
        if driver:
            driver.total_deliveries = (driver.total_deliveries or 0) + 1
            if remaining_driver_stops == 0:
                driver.availability_status = "available"

        remaining_tanker_stops = (
            db.query(Delivery)
            .filter(
                Delivery.tanker_id == delivery.tanker_id,
                Delivery.id != delivery.id,
                Delivery.delivery_status.in_(ACTIVE_DELIVERY_STATUSES),
            )
            .count()
        )
        if remaining_tanker_stops == 0:
            tanker = db.query(Tanker).filter(Tanker.id == delivery.tanker_id).first()
            if tanker:
                tanker.status = "available"

        if remaining_driver_stops == 0 and remaining_tanker_stops == 0:
            db.flush()
            auto_dispatch_waiting_orders(
                db=db,
                changed_by_user_id=current_user.id,
                limit=1,
                commit=False,
            )

    if body.get("actual_quantity_litres"):
        delivery.actual_quantity_litres = body["actual_quantity_litres"]
    if note:
        delivery.driver_notes = note

    db.commit()
    db.refresh(delivery)
    return _serialize(delivery, db=db, include_route=True)
