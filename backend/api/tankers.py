from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from pydantic import BaseModel
from typing import Optional
from datetime import date, datetime
from core.database import get_db
from core.deps import get_current_user, require_admin, require_admin_or_operator
from models.models import Tanker, Driver, Operator
from models.user import User
from services.fleet_rules import (
    assign_driver_to_tanker_for_today,
    is_tanker_locked_today,
    release_expired_daily_tanker_locks,
)
from services.geocoding_service import resolve_tanker_coordinates

router = APIRouter()


def _enrich(t: Tanker, db: Optional[Session] = None) -> dict:
    driver_name = None
    if t.assigned_driver and t.assigned_driver.user:
        driver_name = t.assigned_driver.user.name
    eff_lat, eff_lon = resolve_tanker_coordinates(t, db)
    has_live_gps = t.current_latitude is not None and t.current_longitude is not None
    return {
        "id": t.id,
        "vehicle_number": t.vehicle_number,
        "capacity_litres": t.capacity_litres,
        "status": t.status,
        "zone": t.zone,
        "assigned_driver_id": t.assigned_driver_id,
        "driver_name": driver_name,
        "driver_assigned_date": str(t.driver_assigned_date) if t.driver_assigned_date else None,
        "is_driver_locked_today": is_tanker_locked_today(t),
        "current_latitude": float(t.current_latitude) if t.current_latitude is not None else eff_lat,
        "current_longitude": float(t.current_longitude) if t.current_longitude is not None else eff_lon,
        "has_live_gps": has_live_gps,
        "updated_at": t.updated_at.isoformat() if t.updated_at else None,
        "manufacture_year": t.manufacture_year,
        "last_service_date": str(t.last_service_date) if t.last_service_date else None,
        "next_service_date": str(t.next_service_date) if t.next_service_date else None,
        "fuel_type": t.fuel_type,
        "notes": t.notes,
    }


@router.get("")
def list_tankers(
    status: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if release_expired_daily_tanker_locks(db):
        db.commit()
    q = db.query(Tanker).options(joinedload(Tanker.assigned_driver).joinedload(Driver.user))
    if current_user.role == "operator":
        op = db.query(Operator).filter(Operator.user_id == current_user.id).first()
        if op:
            q = q.filter(
                (Tanker.assigned_operator_id == op.id)
                | ((Tanker.assigned_operator_id == None) & (Tanker.zone == op.zone))
            )
        else:
            return {"tankers": [], "total": 0}
    if status: q = q.filter(Tanker.status == status)
    if search: q = q.filter(Tanker.vehicle_number.ilike(f"%{search}%"))
    tankers = q.all()
    return {"tankers": [_enrich(t, db) for t in tankers], "total": len(tankers)}


@router.get("/available")
def get_available_tankers(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if release_expired_daily_tanker_locks(db):
        db.commit()
    q = db.query(Tanker).options(joinedload(Tanker.assigned_driver).joinedload(Driver.user)).filter(Tanker.status == "available")
    if current_user.role == "operator":
        op = db.query(Operator).filter(Operator.user_id == current_user.id).first()
        if op:
            q = q.filter(
                (Tanker.assigned_operator_id == op.id)
                | ((Tanker.assigned_operator_id == None) & (Tanker.zone == op.zone))
            )
        else:
            return []
    tankers = q.all()
    return [_enrich(t, db) for t in tankers]


@router.get("/{tanker_id}")
def get_tanker(tanker_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    tanker = db.query(Tanker).filter(Tanker.id == tanker_id).first()
    if not tanker:
        raise HTTPException(status_code=404, detail="Tanker not found")
    return _enrich(tanker, db)


class TankerLocationUpdate(BaseModel):
    latitude: float
    longitude: float


@router.patch("/{tanker_id}/location")
def update_tanker_location(
    tanker_id: int,
    payload: TankerLocationUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_or_operator),
):
    if not (-90.0 <= payload.latitude <= 90.0 and -180.0 <= payload.longitude <= 180.0):
        raise HTTPException(status_code=400, detail="Invalid GPS coordinates")
    tanker = db.query(Tanker).filter(Tanker.id == tanker_id).first()
    if not tanker:
        raise HTTPException(status_code=404, detail="Tanker not found")
    tanker.current_latitude = payload.latitude
    tanker.current_longitude = payload.longitude
    tanker.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(tanker)
    return _enrich(tanker, db)


class TankerCreate(BaseModel):
    vehicle_number: str
    capacity_litres: int
    fuel_type: str = "diesel"
    status: str = "available"
    zone: Optional[str] = None
    assigned_driver_id: Optional[int] = None
    manufacture_year: Optional[int] = None
    notes: Optional[str] = None

@router.post("", status_code=201)
def create_tanker(
    payload: TankerCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_or_operator),
):
    vehicle_num = payload.vehicle_number.strip().upper()
    if not vehicle_num:
        raise HTTPException(status_code=400, detail="Vehicle number is required")
    existing = db.query(Tanker).filter(Tanker.vehicle_number == vehicle_num).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Tanker '{vehicle_num}' already exists.")

    data = payload.model_dump()
    data["vehicle_number"] = vehicle_num
    req_driver_id = data.pop("assigned_driver_id", None)

    if current_user.role == "operator":
        op = db.query(Operator).filter(Operator.user_id == current_user.id).first()
        if not op:
            raise HTTPException(status_code=404, detail="Operator profile not found.")
        data["assigned_operator_id"] = op.id
        data["zone"] = (payload.zone or op.zone or "").strip() or op.zone

    drv = None
    if req_driver_id:
        drv = db.query(Driver).options(joinedload(Driver.user)).filter(Driver.id == req_driver_id).first()
        if not drv:
            raise HTTPException(status_code=404, detail="Assigned driver not found")

    tanker = Tanker(**data)
    db.add(tanker)
    db.flush()

    if drv is not None:
        try:
            assign_driver_to_tanker_for_today(tanker, drv, db, enforce_online=True)
        except ValueError as exc:
            db.rollback()
            raise HTTPException(status_code=400, detail=str(exc))

    db.commit()
    db.refresh(tanker)
    return _enrich(tanker, db)


@router.put("/{tanker_id}")
def update_tanker(
    tanker_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin_or_operator),
):
    if release_expired_daily_tanker_locks(db):
        db.commit()
    tanker = db.query(Tanker).options(joinedload(Tanker.assigned_driver).joinedload(Driver.user)).filter(Tanker.id == tanker_id).first()
    if not tanker:
        raise HTTPException(status_code=404, detail="Tanker not found")

    if current_user.role == "operator":
        op = db.query(Operator).filter(Operator.user_id == current_user.id).first()
        if not op:
            raise HTTPException(status_code=404, detail="Operator profile not found")
        belongs_to_hub = (
            tanker.assigned_operator_id == op.id
            or (tanker.assigned_operator_id is None and tanker.zone == op.zone)
        )
        if not belongs_to_hub:
            raise HTTPException(status_code=403, detail="You can only update tankers assigned to your hub.")
        if tanker.assigned_operator_id is None:
            tanker.assigned_operator_id = op.id
        if not tanker.zone:
            tanker.zone = op.zone

    if "assigned_driver_id" in payload:
        new_drv_id = payload["assigned_driver_id"]
        new_drv = None
        if new_drv_id is not None and str(new_drv_id).strip() != "":
            new_drv = db.query(Driver).options(joinedload(Driver.user)).filter(Driver.id == int(new_drv_id)).first()
            if not new_drv:
                raise HTTPException(status_code=404, detail="Assigned driver not found")
        try:
            assign_driver_to_tanker_for_today(tanker, new_drv, db, enforce_online=True)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    allowed_fields = {
        "vehicle_number", "capacity_litres", "fuel_type", "status", "zone",
        "manufacture_year", "notes", "last_service_date", "next_service_date",
    }
    for k, v in payload.items():
        if k in allowed_fields and hasattr(tanker, k):
            if k == "vehicle_number" and isinstance(v, str):
                v = v.strip().upper()
            setattr(tanker, k, v)
    db.commit()
    db.refresh(tanker)
    return _enrich(tanker, db)
