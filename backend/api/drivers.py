from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional
from datetime import date
from core.database import get_db
from core.deps import get_current_user, require_admin
from models.models import Driver, Location, Tanker, Delivery, Order, Operator
from models.user import User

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


def _enrich(driver: Driver, db: Optional[Session] = None) -> dict:
    # Check if a tanker is assigned to this driver
    tanker = None
    if db:
        tanker = db.query(Tanker).filter(Tanker.assigned_driver_id == driver.id).first()

    d = {
        "id": driver.id,
        "user_id": driver.user_id,
        "license_number": driver.license_number,
        "license_expiry": str(driver.license_expiry) if driver.license_expiry else None,
        "experience_years": driver.experience_years or 1,
        "availability_status": driver.availability_status,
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
            total_deliveries=0,
            rating=5.00,
        )
        db.add(driver)
        db.commit()
        db.refresh(driver)

    # 1. Assigned tanker check
    tanker = db.query(Tanker).filter(Tanker.assigned_driver_id == driver.id).first()

    # 2. Check for active delivery assigned to this driver
    active_statuses = ["scheduled", "en_route_pickup", "at_pickup", "en_route_delivery", "arrived"]
    active_del = db.query(Delivery).filter(
        Delivery.driver_id == driver.id,
        Delivery.delivery_status.in_(active_statuses)
    ).order_by(Delivery.created_at.desc()).first()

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

    # 4. Serialize active delivery if present
    active_dict = None
    if active_del:
        order = active_del.order
        cust_name = "Customer"
        if order and order.customer and order.customer.user:
            cust_name = order.customer.user.name

        dest_addr = "Customer Delivery Location"
        if active_del.destination_location:
            dest_addr = active_del.destination_location.address
        elif order and order.delivery_location:
            dest_addr = order.delivery_location.address

        pickup_addr = "Water Board Depot, Anna Salai"
        if active_del.pickup_location:
            pickup_addr = active_del.pickup_location.address

        dist = float(active_del.allocation.estimated_distance_km) if (active_del.allocation and active_del.allocation.estimated_distance_km) else 10.0

        active_dict = {
            "id": f"DEL-{active_del.id:03d}",
            "raw_id": active_del.id,
            "order_id": f"ORD-2026-{active_del.order_id:03d}",
            "raw_order_id": active_del.order_id,
            "customer_name": cust_name,
            "quantity": active_del.actual_quantity_litres or (order.quantity_litres if order else 10000),
            "tanker_id": f"TK-{active_del.tanker_id:03d}",
            "tanker_vehicle": tanker.vehicle_number if tanker else "Tanker",
            "distance": dist,
            "status": active_del.delivery_status,
            "destination": {"address": dest_addr},
            "pickup": {"address": pickup_addr},
            "start_time": active_del.start_time.isoformat() if active_del.start_time else None,
            "driver_notes": active_del.driver_notes,
        }

    return {
        "id": driver.id,
        "user_id": driver.user_id,
        "name": current_user.name,
        "email": current_user.email,
        "phone": current_user.phone,
        "license_number": driver.license_number,
        "experience_years": driver.experience_years or 1,
        "availability_status": driver.availability_status,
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


@router.get("")
def list_drivers(
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Driver).join(Driver.user)
    if status: q = q.filter(Driver.availability_status == status)
    if search:
        q = q.filter(Driver.user.has(User.name.ilike(f"%{search}%")))
    drivers = q.all()
    return {"drivers": [_enrich(d, db) for d in drivers], "total": len(drivers)}


@router.get("/available")
def get_available_drivers(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    drivers = db.query(Driver).join(Driver.user).filter(Driver.availability_status == "available").all()
    return [_enrich(d, db) for d in drivers]


@router.get("/{driver_id}")
def get_driver(driver_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    driver = db.query(Driver).join(Driver.user).filter(Driver.id == driver_id).first()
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
