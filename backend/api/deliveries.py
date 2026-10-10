from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import Optional
from datetime import datetime
from core.database import get_db
from core.deps import get_current_user
from models.models import Delivery, Order, OrderStatusHistory, Driver
from models.user import User

router = APIRouter()


def _serialize(d: Delivery) -> dict:
    return {
        "id": d.id,
        "order_id": d.order_id,
        "allocation_id": d.allocation_id,
        "tanker_id": d.tanker_id,
        "driver_id": d.driver_id,
        "destination_location_id": d.destination_location_id,
        "delivery_status": d.delivery_status,
        "start_time": d.start_time,
        "arrival_time": d.arrival_time,
        "completion_time": d.completion_time,
        "actual_quantity_litres": d.actual_quantity_litres,
        "driver_notes": d.driver_notes,
    }


@router.get("")
def list_deliveries(
    status: Optional[str] = Query(None),
    driver_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Delivery)

    # Drivers only see their own deliveries
    if current_user.role == "driver":
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if driver:
            q = q.filter(Delivery.driver_id == driver.id)

    if status:    q = q.filter(Delivery.delivery_status == status)
    if driver_id: q = q.filter(Delivery.driver_id == driver_id)

    deliveries = q.order_by(Delivery.created_at.desc()).all()
    return {"deliveries": [_serialize(d) for d in deliveries], "total": len(deliveries)}


@router.get("/active")
def get_active_deliveries(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    active_statuses = ["en_route_pickup", "at_pickup", "en_route_delivery", "arrived"]
    q = db.query(Delivery).filter(Delivery.delivery_status.in_(active_statuses))
    if current_user.role == "driver":
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if driver:
            q = q.filter(Delivery.driver_id == driver.id)
    return [_serialize(d) for d in q.all()]


@router.get("/{delivery_id}")
def get_delivery(delivery_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    delivery = db.query(Delivery).filter(Delivery.id == delivery_id).first()
    if not delivery:
        raise HTTPException(status_code=404, detail="Delivery not found")
    return _serialize(delivery)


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

    # Sync timestamps
    if new_status == "en_route_pickup" and not delivery.start_time:
        delivery.start_time = now
    elif new_status == "at_pickup" and not delivery.arrived_at_pickup_time:
        delivery.arrived_at_pickup_time = now
    elif new_status == "en_route_delivery" and not delivery.departed_pickup_time:
        delivery.departed_pickup_time = now
    elif new_status == "arrived" and not delivery.arrival_time:
        delivery.arrival_time = now
    elif new_status == "completed" and not delivery.completion_time:
        delivery.completion_time = now
        # Update order status to delivered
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
        # Free the driver
        driver = db.query(Driver).filter(Driver.id == delivery.driver_id).first()
        if driver:
            driver.availability_status = "available"
            driver.total_deliveries = (driver.total_deliveries or 0) + 1

    if body.get("actual_quantity_litres"):
        delivery.actual_quantity_litres = body["actual_quantity_litres"]
    if note:
        delivery.driver_notes = note

    db.commit()
    return _serialize(delivery)
