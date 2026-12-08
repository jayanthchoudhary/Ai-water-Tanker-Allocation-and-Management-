from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from datetime import date, datetime
from core.database import get_db
from core.deps import get_current_user, require_admin, require_admin_or_operator
from models.models import Tanker, Driver
from models.user import User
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
    q = db.query(Tanker)
    if status: q = q.filter(Tanker.status == status)
    if search: q = q.filter(Tanker.vehicle_number.ilike(f"%{search}%"))
    tankers = q.all()
    return {"tankers": [_enrich(t, db) for t in tankers], "total": len(tankers)}


@router.get("/available")
def get_available_tankers(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    tankers = db.query(Tanker).filter(Tanker.status == "available").all()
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
    manufacture_year: Optional[int] = None
    notes: Optional[str] = None

@router.post("", status_code=201)
def create_tanker(
    payload: TankerCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    tanker = Tanker(**payload.model_dump())
    db.add(tanker)
    db.commit()
    db.refresh(tanker)
    return _enrich(tanker)


@router.put("/{tanker_id}")
def update_tanker(
    tanker_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    tanker = db.query(Tanker).filter(Tanker.id == tanker_id).first()
    if not tanker:
        raise HTTPException(status_code=404, detail="Tanker not found")
    for k, v in payload.items():
        if hasattr(tanker, k):
            setattr(tanker, k, v)
    db.commit()
    return _enrich(tanker)
