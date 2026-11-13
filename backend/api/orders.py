from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional, Dict, Any
from datetime import datetime
from core.database import get_db
from core.deps import get_current_user
from core.emergency_classifier import classify_order_emergency
from models.models import Order, Customer, Location, OrderStatusHistory, Allocation, Operator
from models.user import User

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

    class Config:
        from_attributes = True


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
    q = db.query(Order).options(joinedload(Order.delivery_location), joinedload(Order.operator))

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
    
    out_list = []
    for o in orders:
        item = OrderOut.model_validate(o)
        if o.customer and o.customer.user:
            item.customer_name = o.customer.user.name
        if o.operator and o.operator.user:
            item.operator_name = f"{o.operator.user.name} ({o.operator.zone})"
        out_list.append(item)

    return {"orders": out_list, "total": total, "page": page, "page_size": page_size}


@router.get("/{order_id}", response_model=OrderOut)
def get_order(order_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    order = db.query(Order).options(joinedload(Order.delivery_location)).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    item = OrderOut.model_validate(order)
    if order.customer and order.customer.user:
        item.customer_name = order.customer.user.name
    return item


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
        parts = [p.strip() for p in addr.split(",") if p.strip()]
        area = parts[-2] if len(parts) >= 2 else (parts[0] if parts else "Chennai")
        loc = Location(
            address=addr,
            area=area,
            city="Chennai",
            latitude=13.0827,
            longitude=80.2707,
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

    # Attach dynamic classification info to response
    order_dict = OrderOut.model_validate(order).model_dump()
    order_dict["emergency_info"] = classification
    return order_dict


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
