from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
from core.database import get_db
from core.deps import get_current_user
from models.models import Order, Customer, Location, OrderStatusHistory, Allocation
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
    delivery_location_id: int
    quantity_litres: int
    purpose: str = "residential"
    priority: str = "normal"
    is_emergency: bool = False
    requested_datetime: datetime
    special_notes: Optional[str] = None

class OrderOut(BaseModel):
    id: int
    customer_id: int
    delivery_location_id: int
    quantity_litres: int
    purpose: str
    priority: str
    is_emergency: bool
    requested_datetime: datetime
    scheduled_datetime: Optional[datetime]
    status: str
    special_notes: Optional[str]
    created_at: datetime
    delivery_location: Optional[LocationOut] = None

    class Config:
        from_attributes = True


# ── Routes ─────────────────────────────────────────────────────────────────
@router.get("")
def list_orders(
    status:     Optional[str] = Query(None),
    priority:   Optional[str] = Query(None),
    customer_id: Optional[int] = Query(None),
    search:     Optional[str] = Query(None),
    page:       int = Query(1, ge=1),
    page_size:  int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Order).options(joinedload(Order.delivery_location))

    # Customers only see their own orders
    if current_user.role == "customer":
        customer = db.query(Customer).filter(Customer.user_id == current_user.id).first()
        if customer:
            q = q.filter(Order.customer_id == customer.id)

    if status:     q = q.filter(Order.status == status)
    if priority:   q = q.filter(Order.priority == priority)
    if customer_id: q = q.filter(Order.customer_id == customer_id)
    if search:
        q = q.filter(Order.special_notes.ilike(f"%{search}%"))

    total = q.count()
    orders = q.order_by(Order.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {"orders": [OrderOut.model_validate(o) for o in orders], "total": total, "page": page, "page_size": page_size}


@router.get("/{order_id}", response_model=OrderOut)
def get_order(order_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    order = db.query(Order).options(joinedload(Order.delivery_location)).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return order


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

    order = Order(
        customer_id=customer_id,
        delivery_location_id=payload.delivery_location_id,
        quantity_litres=payload.quantity_litres,
        purpose=payload.purpose,
        priority=payload.priority,
        is_emergency=payload.is_emergency,
        requested_datetime=payload.requested_datetime,
        special_notes=payload.special_notes,
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    # Log status history
    history = OrderStatusHistory(
        order_id=order.id,
        previous_status=None,
        new_status="pending",
        changed_by=current_user.id,
        change_reason="Order placed",
    )
    db.add(history)
    db.commit()
    db.refresh(order)
    return order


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
