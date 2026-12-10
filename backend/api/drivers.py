from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional
from datetime import date, datetime
from core.database import get_db
from core.deps import get_current_user, require_admin
from models.models import Allocation, Driver, Location, Tanker, Delivery, Order, Operator
from models.user import User
from services.fleet_rules import is_driver_online, is_tanker_locked_today, release_expired_daily_tanker_locks
from services.geocoding_service import resolve_tanker_coordinates
from services.osrm_service import get_route_geometry, haversine_km
from services.route_optimizer import _resolve_order_coords

router = APIRouter()

class DriverOut(BaseModel):
    id: int
    user_id: int
    license_number: str
    license_expiry: Optional[date] = None
    experience_years: int
    availability_status: str
    current_latitude: Optional[float]
    current_longitude: Optional[float]
    rating: Optional[float]
    total_deliveries: int
    # Joined from User
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None

    class Config:
        from_attributes = True


def _enrich(
    driver: Driver,
    db: Optional[Session] = None,
    tanker_by_driver_id: Optional[dict] = None,
    skip_lock_check: bool = False,
) -> dict:
    # Check if a tanker is assigned to this driver
    if tanker_by_driver_id is not None:
        tanker = tanker_by_driver_id.get(driver.id)
    else:
        tanker = None
        if db:
            if not skip_lock_check:
                release_expired_daily_tanker_locks(db)
            tanker = db.query(Tanker).filter(Tanker.assigned_driver_id == driver.id).first()

    d = {
        "id": driver.id,
        "user_id": driver.user_id,
        "license_number": driver.license_number,
        "license_expiry": str(driver.license_expiry) if driver.license_expiry else None,
        "experience_years": driver.experience_years or 1,
        "availability_status": driver.availability_status,
        "is_online": is_driver_online(driver),
        "last_seen_at": driver.last_seen_at.isoformat() if driver.last_seen_at else None,
        "current_latitude": float(driver.current_latitude) if driver.current_latitude else None,
        "current_longitude": float(driver.current_longitude) if driver.current_longitude else None,
        "rating": float(driver.rating) if driver.rating else 5.0,
        "total_deliveries": driver.total_deliveries or 0,
        "name": driver.user.name if driver.user else None,
        "email": driver.user.email if driver.user else None,
        "phone": driver.user.phone if driver.user else None,
        "assigned_tanker": f"TK-{tanker.id:03d} ({tanker.vehicle_number})" if tanker else None,
        "assigned_tanker_code": f"TK-{tanker.id:03d}" if tanker else None,
        "assigned_tanker_id": tanker.id if tanker else None,
        "assigned_tanker_vehicle": tanker.vehicle_number if tanker else None,
        "assigned_tanker_locked_today": is_tanker_locked_today(tanker),
        "driver_assigned_date": str(tanker.driver_assigned_date) if (tanker and tanker.driver_assigned_date) else None,
        "zone": driver.zone,
        "assigned_operator_id": driver.assigned_operator_id,
        "operator_name": f"{driver.operator.user.name} ({driver.operator.zone})" if (driver.operator and driver.operator.user) else None,
    }
    return d


@router.get("/me")
def get_driver_me(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "driver":
        raise HTTPException(status_code=403, detail="Driver role required")

    driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
    if not driver:
        # Auto-create driver profile for driver user if not present
        driver = Driver(
            user_id=current_user.id,
            license_number=f"DL-{current_user.id:04d}",
            experience_years=2,
            availability_status="available",
            is_online=False,
            last_seen_at=None,
            total_deliveries=0,
            rating=5.00,
        )
        db.add(driver)
        db.commit()
        db.refresh(driver)
    else:
        if driver.is_online:
            driver.last_seen_at = datetime.utcnow()
        release_expired_daily_tanker_locks(db)
        db.commit()

    # 1. Assigned tanker check
    tanker = db.query(Tanker).filter(Tanker.assigned_driver_id == driver.id).first()

    # 2. Check for active deliveries assigned to this driver (ordered by route_sequence)
    active_statuses = ["scheduled", "en_route_pickup", "at_pickup", "en_route_delivery", "arrived"]
    active_dels = db.query(Delivery).filter(
        Delivery.driver_id == driver.id,
        Delivery.delivery_status.in_(active_statuses)
    ).order_by(Delivery.route_sequence.asc(), Delivery.created_at.asc()).all()
    active_del = active_dels[0] if active_dels else None

    # If tanker not permanently assigned, check if active delivery assigned a tanker
    if not tanker and active_del:
        tanker = db.query(Tanker).filter(Tanker.id == active_del.tanker_id).first()

    # 3. Real completed deliveries count
    total_deliveries = db.query(Delivery).filter(
        Delivery.driver_id == driver.id,
        Delivery.delivery_status == "completed"
    ).count()

    today_deliveries = db.query(Delivery).filter(
        Delivery.driver_id == driver.id,
        Delivery.delivery_status == "completed",
        func.date(Delivery.completion_time) == date.today()
    ).count()

    if driver.current_latitude is not None and driver.current_longitude is not None:
        t_lat, t_lon = float(driver.current_latitude), float(driver.current_longitude)
    elif tanker:
        t_lat, t_lon = resolve_tanker_coordinates(tanker, db)
    else:
        t_lat, t_lon = 12.8452, 77.6602

    # 4. Serialize active deliveries & route stops
    def _serialize_driver_del(d_obj: Delivery, idx: int) -> dict:
        order = d_obj.order
        cust_name = "Customer"
        if order and order.customer and order.customer.user:
            cust_name = order.customer.user.name

        dest_addr = "Customer Delivery Location"
        if d_obj.destination_location:
            dest_addr = d_obj.destination_location.address
        elif order and order.delivery_location:
            dest_addr = order.delivery_location.address

        dest_lat, dest_lon, dest_area = _resolve_order_coords(order) if order else (12.9716, 77.5946, "Service Area")
        pickup_addr = d_obj.pickup_location.address if d_obj.pickup_location else "Regional Water Depot"
        pickup_lat = float(d_obj.pickup_location.latitude) if (d_obj.pickup_location and d_obj.pickup_location.latitude) else t_lat
        pickup_lon = float(d_obj.pickup_location.longitude) if (d_obj.pickup_location and d_obj.pickup_location.longitude) else t_lon

        dist = float(d_obj.allocation.estimated_distance_km) if (d_obj.allocation and d_obj.allocation.estimated_distance_km) else 10.0
        travel_min = d_obj.estimated_travel_min or (d_obj.allocation.estimated_travel_min if d_obj.allocation else None) or max(10, int(dist / 32 * 60))

        geom_coords = d_obj.route_geometry if isinstance(d_obj.route_geometry, list) and len(d_obj.route_geometry) >= 2 else None
        route_src = "stored_osrm" if geom_coords else "osrm"
        if not geom_coords:
            geom = get_route_geometry([(t_lat, t_lon), (dest_lat, dest_lon)])
            geom_coords = geom["coordinates"]
            route_src = geom["source"]

        return {
            "id": f"DEL-{d_obj.id:03d}",
            "raw_id": d_obj.id,
            "order_id": f"ORD-2026-{d_obj.order_id:03d}",
            "raw_order_id": d_obj.order_id,
            "customer_name": cust_name,
            "quantity": d_obj.actual_quantity_litres or (order.quantity_litres if order else 10000),
            "tanker_id": f"TK-{d_obj.tanker_id:03d}",
            "tanker_vehicle": tanker.vehicle_number if tanker else "Tanker",
            "tanker_coords": {"lat": t_lat, "lon": t_lon},
            "distance": dist,
            "estimated_travel_min": travel_min,
            "route_sequence": d_obj.route_sequence or (d_obj.allocation.route_sequence if d_obj.allocation else idx),
            "route_geometry": geom_coords,
            "route_source": route_src,
            "status": d_obj.delivery_status,
            "destination": {"address": dest_addr, "area": dest_area, "lat": dest_lat, "lon": dest_lon},
            "pickup": {"address": pickup_addr, "lat": pickup_lat, "lon": pickup_lon},
            "start_time": d_obj.start_time.isoformat() if d_obj.start_time else None,
            "driver_notes": d_obj.driver_notes,
        }

    active_route_stops = [_serialize_driver_del(d_obj, idx) for idx, d_obj in enumerate(active_dels, start=1)]
    active_dict = active_route_stops[0] if active_route_stops else None

    return {
        "id": driver.id,
        "user_id": driver.user_id,
        "name": current_user.name,
        "email": current_user.email,
        "phone": current_user.phone,
        "license_number": driver.license_number,
        "experience_years": driver.experience_years or 1,
        "availability_status": driver.availability_status,
        "is_online": is_driver_online(driver),
        "assigned_tanker_locked_today": is_tanker_locked_today(tanker),
        "driver_assigned_date": str(tanker.driver_assigned_date) if (tanker and tanker.driver_assigned_date) else None,
        "current_latitude": float(driver.current_latitude) if driver.current_latitude is not None else t_lat,
        "current_longitude": float(driver.current_longitude) if driver.current_longitude is not None else t_lon,
        "has_live_gps": driver.current_latitude is not None and driver.current_longitude is not None,
        "rating": float(driver.rating) if driver.rating else 5.0,
        "total_deliveries": total_deliveries,
        "today_deliveries": today_deliveries,
        "assigned_tanker": f"TK-{tanker.id:03d} ({tanker.vehicle_number})" if tanker else None,
        "assigned_tanker_code": f"TK-{tanker.id:03d}" if tanker else None,
        "assigned_tanker_id": tanker.id if tanker else None,
        "assigned_tanker_vehicle": tanker.vehicle_number if tanker else None,
        "assigned_tanker_capacity": tanker.capacity_litres if tanker else None,
        "zone": driver.zone,
        "assigned_operator_id": driver.assigned_operator_id,
        "operator_name": f"{driver.operator.user.name} ({driver.operator.zone})" if (driver.operator and driver.operator.user) else None,
        "active_delivery": active_dict,
        "active_route_stops": active_route_stops,
    }


class DriverLocationUpdate(BaseModel):
    latitude: float
    longitude: float


@router.patch("/me/location")
def update_my_gps_location(
    payload: DriverLocationUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Receive live browser/mobile GPS coordinates from driver and sync to active tanker."""
    if current_user.role != "driver":
        raise HTTPException(status_code=403, detail="Driver role required")
    if not (-90.0 <= payload.latitude <= 90.0 and -180.0 <= payload.longitude <= 180.0):
        raise HTTPException(status_code=400, detail="Invalid GPS coordinates")

    driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver profile not found")

    prev_lat = float(driver.current_latitude) if driver.current_latitude is not None else None
    prev_lon = float(driver.current_longitude) if driver.current_longitude is not None else None
    moved_km = (
        haversine_km(prev_lat, prev_lon, payload.latitude, payload.longitude)
        if (prev_lat is not None and prev_lon is not None)
        else 999.0
    )

    now = datetime.utcnow()
    driver.current_latitude = payload.latitude
    driver.current_longitude = payload.longitude
    driver.updated_at = now

    active_statuses = ["scheduled", "en_route_pickup", "at_pickup", "en_route_delivery", "arrived"]
    active_dels = (
        db.query(Delivery)
        .options(joinedload(Delivery.order).joinedload(Order.delivery_location), joinedload(Delivery.allocation))
        .filter(
            Delivery.driver_id == driver.id,
            Delivery.delivery_status.in_(active_statuses),
        )
        .order_by(Delivery.route_sequence.asc(), Delivery.created_at.asc())
        .all()
    )

    # Sync assigned tanker or active delivery/allocation tanker GPS
    tanker = db.query(Tanker).filter(Tanker.assigned_driver_id == driver.id).first()
    if not tanker and active_dels:
        tanker = db.query(Tanker).filter(Tanker.id == active_dels[0].tanker_id).first()
    if not tanker:
        active_alloc = (
            db.query(Allocation)
            .filter(Allocation.driver_id == driver.id, Allocation.allocation_status == "active")
            .first()
        )
        if active_alloc:
            tanker = db.query(Tanker).filter(Tanker.id == active_alloc.tanker_id).first()

    if tanker:
        tanker.current_latitude = payload.latitude
        tanker.current_longitude = payload.longitude
        tanker.updated_at = now

    live_distance_km = None
    live_eta_min = None

    # Dynamically update live road route & remaining ETA for active delivery (Zomato-style tracking)
    if active_dels:
        primary_del = active_dels[0]
        if primary_del.order:
            dest_lat, dest_lon, _ = _resolve_order_coords(primary_del.order)
        elif primary_del.destination_location and primary_del.destination_location.latitude is not None:
            dest_lat = float(primary_del.destination_location.latitude)
            dest_lon = float(primary_del.destination_location.longitude)
        else:
            dest_lat, dest_lon = None, None

        if dest_lat is not None and dest_lon is not None:
            needs_recalc = moved_km >= 0.05 or not isinstance(primary_del.route_geometry, list) or len(primary_del.route_geometry) < 2
            if needs_recalc:
                geom = get_route_geometry([(payload.latitude, payload.longitude), (dest_lat, dest_lon)])
                live_distance_km = round(float(geom.get("distance_km") or haversine_km(payload.latitude, payload.longitude, dest_lat, dest_lon)), 2)
                live_eta_min = max(1, int(geom.get("duration_min") or max(2, live_distance_km / 30.0 * 60)))
                coords = geom.get("coordinates")
                if isinstance(coords, list) and len(coords) >= 2:
                    primary_del.route_geometry = coords
                    if primary_del.allocation:
                        primary_del.allocation.route_geometry = coords
                primary_del.estimated_travel_min = live_eta_min
                if primary_del.allocation:
                    primary_del.allocation.estimated_distance_km = live_distance_km
                    primary_del.allocation.estimated_travel_min = live_eta_min
            else:
                live_distance_km = float(primary_del.allocation.estimated_distance_km) if (primary_del.allocation and primary_del.allocation.estimated_distance_km) else None
                live_eta_min = primary_del.estimated_travel_min

    db.commit()
    return {
        "success": True,
        "driver_id": driver.id,
        "tanker_id": tanker.id if tanker else None,
        "latitude": payload.latitude,
        "longitude": payload.longitude,
        "live_distance_km": live_distance_km,
        "live_eta_min": live_eta_min,
        "updated_at": driver.updated_at.isoformat(),
    }


class DriverZoneUpdate(BaseModel):
    zone: str

@router.put("/me/zone")
def update_driver_zone(
    payload: DriverZoneUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "driver":
        raise HTTPException(status_code=403, detail="Driver role required")

    driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver profile not found")

    new_zone = payload.zone.strip()
    driver.zone = new_zone
    matched_op = db.query(Operator).filter(Operator.zone == new_zone).first()
    driver.assigned_operator_id = matched_op.id if matched_op else None

    db.commit()
    db.refresh(driver)

    return {
        "success": True,
        "message": f"Operating work area successfully updated to {new_zone}.",
        "zone": new_zone,
        "assigned_operator_id": driver.assigned_operator_id,
        "operator_name": f"{driver.operator.user.name} ({driver.operator.zone})" if (driver.operator and driver.operator.user) else None,
    }


class DriverPresenceUpdate(BaseModel):
    is_online: bool


@router.post("/me/presence")
def update_my_presence(
    payload: DriverPresenceUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "driver":
        raise HTTPException(status_code=403, detail="Driver role required")
    driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver profile not found")
    driver.is_online = bool(payload.is_online)
    driver.last_seen_at = datetime.utcnow() if driver.is_online else None
    db.commit()
    return {
        "success": True,
        "is_online": is_driver_online(driver),
        "message": "You are now Online and visible to your Hub Operator." if driver.is_online else "You are now Offline.",
    }


@router.get("")
def list_drivers(
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if release_expired_daily_tanker_locks(db):
        db.commit()
    q = (
        db.query(Driver)
        .options(
            joinedload(Driver.user),
            joinedload(Driver.operator).joinedload(Operator.user),
        )
        .join(Driver.user)
    )
    if status:
        q = q.filter(Driver.availability_status == status)
    if search:
        q = q.filter(Driver.user.has(User.name.ilike(f"%{search}%")))
    drivers = q.all()
    driver_ids = [d.id for d in drivers]
    tanker_map = (
        {
            t.assigned_driver_id: t
            for t in db.query(Tanker).filter(Tanker.assigned_driver_id.in_(driver_ids)).all()
            if t.assigned_driver_id is not None
        }
        if driver_ids
        else {}
    )
    return {
        "drivers": [_enrich(d, tanker_by_driver_id=tanker_map, skip_lock_check=True) for d in drivers],
        "total": len(drivers),
    }


@router.get("/available")
def get_available_drivers(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if release_expired_daily_tanker_locks(db):
        db.commit()
    drivers = (
        db.query(Driver)
        .options(
            joinedload(Driver.user),
            joinedload(Driver.operator).joinedload(Operator.user),
        )
        .join(Driver.user)
        .filter(Driver.availability_status == "available")
        .all()
    )
    online_drivers = [d for d in drivers if is_driver_online(d)]
    driver_ids = [d.id for d in online_drivers]
    tanker_map = (
        {
            t.assigned_driver_id: t
            for t in db.query(Tanker).filter(Tanker.assigned_driver_id.in_(driver_ids)).all()
            if t.assigned_driver_id is not None
        }
        if driver_ids
        else {}
    )
    return [_enrich(d, tanker_by_driver_id=tanker_map, skip_lock_check=True) for d in online_drivers]


@router.get("/{driver_id}")
def get_driver(driver_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    driver = (
        db.query(Driver)
        .options(
            joinedload(Driver.user),
            joinedload(Driver.operator).joinedload(Operator.user),
        )
        .join(Driver.user)
        .filter(Driver.id == driver_id)
        .first()
    )
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")
    return _enrich(driver, db)


@router.patch("/{driver_id}/status")
def update_driver_status(
    driver_id: int,
    body: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    driver = db.query(Driver).filter(Driver.id == driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")
    driver.availability_status = body.get("status", driver.availability_status)
    db.commit()
    return {"id": driver_id, "status": driver.availability_status}
