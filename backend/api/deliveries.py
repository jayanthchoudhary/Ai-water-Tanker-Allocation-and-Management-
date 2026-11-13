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
    cust_name = "Customer"
    if d.order and d.order.customer and d.order.customer.user:
        cust_name = d.order.customer.user.name

    qty = d.actual_quantity_litres or (d.order.quantity_litres if d.order else 10000)
    tanker_code = f"TK-{d.tanker_id:03d}"
    tanker_veh = d.tanker.vehicle_number if d.tanker else ""
    dist = float(d.allocation.estimated_distance_km) if (d.allocation and d.allocation.estimated_distance_km) else 10.0

    dest_addr = d.destination_location.address if d.destination_location else (d.order.delivery_location.address if (d.order and d.order.delivery_location) else "Delivery Destination")
    pickup_addr = d.pickup_location.address if d.pickup_location else "Water Board Depot, Anna Salai"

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
        "driver_id": d.driver_id,
        "customer_name": cust_name,
        "quantity": qty,
        "distance": dist,
        "destination": {"address": dest_addr},
        "pickup": {"address": pickup_addr},
        "delivery_status": d.delivery_status,
        "status": d.delivery_status,
        "start_time": d.start_time.isoformat() if d.start_time else None,
        "arrival_time": d.arrival_time.isoformat() if d.arrival_time else None,
        "completion_time": d.completion_time.isoformat() if d.completion_time else None,
        "actual_quantity_litres": d.actual_quantity_litres,
        "driver_notes": d.driver_notes,
        "timeline": timeline,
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
        else:
            return {"deliveries": [], "total": 0}

    if status:    q = q.filter(Delivery.delivery_status == status)
    if driver_id: q = q.filter(Delivery.driver_id == driver_id)

    deliveries = q.order_by(Delivery.created_at.desc()).all()
    return {"deliveries": [_serialize(d) for d in deliveries], "total": len(deliveries)}


@router.get("/active")
def get_active_deliveries(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    active_statuses = ["scheduled", "en_route_pickup", "at_pickup", "en_route_delivery", "arrived"]
    q = db.query(Delivery).filter(Delivery.delivery_status.in_(active_statuses))
    if current_user.role == "driver":
        driver = db.query(Driver).filter(Driver.user_id == current_user.id).first()
        if driver:
            q = q.filter(Delivery.driver_id == driver.id)
        else:
            return []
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
