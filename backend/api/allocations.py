from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import text
from datetime import datetime
from math import radians, cos, sin, asin, sqrt
from core.database import get_db
from core.deps import get_current_user, require_admin
from models.models import (
    Order, Allocation, Tanker, Driver,
    Delivery, OrderStatusHistory
)
from models.user import User

router = APIRouter()


def _haversine(lat1, lon1, lat2, lon2) -> float:
    """Return distance in km between two GPS coordinates."""
    R = 6371
    dlat = radians(float(lat2) - float(lat1))
    dlon = radians(float(lon2) - float(lon1))
    a = sin(dlat / 2) ** 2 + cos(radians(float(lat1))) * cos(radians(float(lat2))) * sin(dlon / 2) ** 2
    return 2 * R * asin(sqrt(a))


def _priority_score(order: Order) -> float:
    p_map = {"critical": 4, "high": 3, "normal": 2, "low": 1}
    base = p_map.get(order.priority, 2)
    emergency_boost = 3 if order.is_emergency else 1
    return base * emergency_boost


@router.get("")
def list_allocations(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    allocations = db.query(Allocation).all()
    result = []
    for a in allocations:
        result.append({
            "id": a.id,
            "order_id": a.order_id,
            "tanker_id": a.tanker_id,
            "driver_id": a.driver_id,
            "allocated_at": a.allocated_at,
            "estimated_distance_km": float(a.estimated_distance_km) if a.estimated_distance_km else None,
            "estimated_travel_min": a.estimated_travel_min,
            "allocation_status": a.allocation_status,
            "allocation_score": float(a.allocation_score) if a.allocation_score else None,
            "allocation_reason": a.allocation_reason,
        })
    return result


@router.post("/run")
def run_allocation(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """
    AI Allocation Engine:
    1. Fetch all pending orders sorted by priority score (desc)
    2. Fetch all available tankers with their assigned drivers
    3. For each order, find the nearest available tanker that can fulfil the volume
    4. Create Allocation + Delivery records
    5. Update order/tanker/driver status
    """
    pending_orders = (
        db.query(Order)
        .filter(Order.status == "pending")
        .all()
    )
    # Sort by priority score descending (critical+emergency first)
    pending_orders.sort(key=_priority_score, reverse=True)

    available_tankers = (
        db.query(Tanker)
        .filter(Tanker.status == "available", Tanker.assigned_driver_id.isnot(None))
        .all()
    )

    results = []
    used_tanker_ids = set()

    for order in pending_orders:
        delivery_loc = order.delivery_location
        if not delivery_loc:
            results.append({"order_id": order.id, "status": "no_location"})
            continue

        # Find nearest available tanker with sufficient capacity
        best_tanker = None
        best_dist = float("inf")

        for tanker in available_tankers:
            if tanker.id in used_tanker_ids:
                continue
            if tanker.capacity_litres < order.quantity_litres:
                continue

            t_lat = tanker.current_latitude or (tanker.current_location.latitude if tanker.current_location else None)
            t_lon = tanker.current_longitude or (tanker.current_location.longitude if tanker.current_location else None)
            if not t_lat or not t_lon:
                continue

            dist = _haversine(t_lat, t_lon, delivery_loc.latitude, delivery_loc.longitude)
            if dist < best_dist:
                best_dist = dist
                best_tanker = tanker

        if not best_tanker:
            results.append({"order_id": order.id, "status": "insufficient_resources"})
            continue

        driver = db.query(Driver).filter(Driver.id == best_tanker.assigned_driver_id).first()
        if not driver or driver.availability_status != "available":
            results.append({"order_id": order.id, "status": "driver_unavailable"})
            continue

        # Compute score: normalize distance (lower = better), combine with priority
        dist_score = max(0, 1 - best_dist / 100)
        p_score = _priority_score(order) / 12  # max = 12 (critical + emergency)
        cap_score = min(1, order.quantity_litres / best_tanker.capacity_litres)
        alloc_score = round((p_score * 0.4 + dist_score * 0.4 + cap_score * 0.2), 4)
        travel_min = int((best_dist / 40) * 60)  # assume avg 40 km/h

        # Create allocation
        allocation = Allocation(
            order_id=order.id,
            tanker_id=best_tanker.id,
            driver_id=driver.id,
            estimated_distance_km=round(best_dist, 3),
            estimated_travel_min=travel_min,
            allocation_status="active",
            allocation_score=alloc_score,
            allocation_reason=(
                f"Priority: {order.priority} | Emergency: {order.is_emergency} | "
                f"Distance: {best_dist:.1f} km | Score: {alloc_score}"
            ),
            allocated_by=current_user.id,
        )
        db.add(allocation)
        db.flush()

        # Create delivery
        delivery = Delivery(
            order_id=order.id,
            allocation_id=allocation.id,
            tanker_id=best_tanker.id,
            driver_id=driver.id,
            destination_location_id=order.delivery_location_id,
            delivery_status="scheduled",
        )
        db.add(delivery)

        # Update statuses
        prev_status = order.status
        order.status = "allocated"
        best_tanker.status = "in_transit"
        driver.availability_status = "on_duty"
        used_tanker_ids.add(best_tanker.id)

        db.add(OrderStatusHistory(
            order_id=order.id,
            previous_status=prev_status,
            new_status="allocated",
            changed_by=current_user.id,
            change_reason="AI allocation engine assigned tanker",
        ))

        results.append({
            "order_id": order.id,
            "status": "allocated",
            "tanker_id": best_tanker.id,
            "driver_id": driver.id,
            "distance_km": round(best_dist, 2),
            "allocation_score": alloc_score,
        })

    db.commit()
    allocated = [r for r in results if r["status"] == "allocated"]
    return {
        "allocations": results,
        "summary": {
            "total": len(results),
            "allocated": len(allocated),
            "unallocated": len(results) - len(allocated),
        }
    }


@router.patch("/{allocation_id}/approve")
def approve_allocation(
    allocation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    allocation = db.query(Allocation).filter(Allocation.id == allocation_id).first()
    if not allocation:
        raise HTTPException(status_code=404, detail="Allocation not found")
    allocation.allocation_status = "active"
    db.commit()
    return {"id": allocation_id, "status": "active"}
