from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from pydantic import BaseModel
from typing import Optional
from datetime import date
from core.database import get_db
from core.deps import get_current_user, require_admin
from models.models import Driver, Location
from models.user import User

router = APIRouter()

class DriverOut(BaseModel):
    id: int
    user_id: int
    license_number: str
    license_expiry: date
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


def _enrich(driver: Driver) -> dict:
    d = {
        "id": driver.id,
        "user_id": driver.user_id,
        "license_number": driver.license_number,
        "license_expiry": str(driver.license_expiry),
        "experience_years": driver.experience_years,
        "availability_status": driver.availability_status,
        "current_latitude": float(driver.current_latitude) if driver.current_latitude else None,
        "current_longitude": float(driver.current_longitude) if driver.current_longitude else None,
        "rating": float(driver.rating) if driver.rating else None,
        "total_deliveries": driver.total_deliveries,
        "name": driver.user.name if driver.user else None,
        "email": driver.user.email if driver.user else None,
        "phone": driver.user.phone if driver.user else None,
    }
    return d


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
    return {"drivers": [_enrich(d) for d in drivers], "total": len(drivers)}


@router.get("/available")
def get_available_drivers(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    drivers = db.query(Driver).join(Driver.user).filter(Driver.availability_status == "available").all()
    return [_enrich(d) for d in drivers]


@router.get("/{driver_id}")
def get_driver(driver_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    driver = db.query(Driver).join(Driver.user).filter(Driver.id == driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")
    return _enrich(driver)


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
