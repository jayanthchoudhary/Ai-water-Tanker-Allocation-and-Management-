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
    2. Fetch all available tankers and drivers
    3. For each order, find the nearest available tanker that can fulfil the volume
    4. Dynamically pair with an available driver if unassigned
    5. Create Allocation + Delivery records
    6. Update order/tanker/driver status in real-time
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
        .filter(Tanker.status == "available")
        .all()
    )

    available_drivers = (
        db.query(Driver)
        .filter(Driver.availability_status == "available")
        .all()
    )

    results = []
    used_tanker_ids = set()
    used_driver_ids = set()

    for order in pending_orders:
        delivery_loc = order.delivery_location
        # Fallback to Chennai center coords if no coordinates on record
        dest_lat = float(delivery_loc.latitude) if (delivery_loc and delivery_loc.latitude) else 13.0827
        dest_lon = float(delivery_loc.longitude) if (delivery_loc and delivery_loc.longitude) else 80.2707

        # 1. Find nearest available tanker with sufficient capacity
        best_tanker = None
        best_dist = float("inf")

        for tanker in available_tankers:
            if tanker.id in used_tanker_ids:
                continue
            if tanker.capacity_litres < order.quantity_litres:
                continue

            t_lat = float(tanker.current_latitude) if tanker.current_latitude else 13.0758
            t_lon = float(tanker.current_longitude) if tanker.current_longitude else 80.2701

            dist = _haversine(t_lat, t_lon, dest_lat, dest_lon)
            if dist < best_dist:
                best_dist = dist
                best_tanker = tanker

        if not best_tanker:
            results.append({
                "order_id": order.id,
                "order_code": f"ORD-2026-{order.id:03d}",
                "customer_name": order.customer.user.name if (order.customer and order.customer.user) else "Customer",
                "order_priority": order.priority,
                "order_quantity": order.quantity_litres,
                "status": "insufficient_capacity",
                "reason": f"No available tanker with capacity >= {order.quantity_litres:,} L",
            })
            continue

        # 2. Find driver for this tanker
        driver = None
        if best_tanker.assigned_driver_id and best_tanker.assigned_driver_id not in used_driver_ids:
            driver = db.query(Driver).filter(
                Driver.id == best_tanker.assigned_driver_id,
                Driver.availability_status == "available"
            ).first()

        # If no assigned driver, dynamically pair with an available driver
        if not driver:
            for d in available_drivers:
                if d.id not in used_driver_ids:
                    driver = d
                    break

        if not driver:
            results.append({
                "order_id": order.id,
                "order_code": f"ORD-2026-{order.id:03d}",
                "customer_name": order.customer.user.name if (order.customer and order.customer.user) else "Customer",
                "order_priority": order.priority,
                "order_quantity": order.quantity_litres,
                "tanker_id": best_tanker.id,
                "tanker_code": f"TK-{best_tanker.id:03d}",
                "tanker_vehicle": best_tanker.vehicle_number,
                "tanker_capacity": best_tanker.capacity_litres,
                "status": "no_driver_available",
                "reason": "Fleet has no available commercial drivers. Please register a driver account.",
            })
            continue

        # 3. Compute AI match scores
        dist_score = max(0, 1 - best_dist / 100)
        p_score = _priority_score(order) / 12  # max = 12 (critical + emergency)
        cap_score = min(1, order.quantity_litres / best_tanker.capacity_litres)
        alloc_score = round((p_score * 0.4 + dist_score * 0.4 + cap_score * 0.2), 4)
        travel_min = max(10, int((best_dist / 40) * 60))  # assume avg 40 km/h

        # 4. Create allocation record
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

        # 5. Create delivery record
        delivery = Delivery(
            order_id=order.id,
            allocation_id=allocation.id,
            tanker_id=best_tanker.id,
            driver_id=driver.id,
            destination_location_id=order.delivery_location_id,
            delivery_status="scheduled",
        )
        db.add(delivery)

        # 6. Update entity statuses
        prev_status = order.status
        order.status = "allocated"
        best_tanker.status = "in_transit"
        driver.availability_status = "on_duty"
        used_tanker_ids.add(best_tanker.id)
        used_driver_ids.add(driver.id)

        db.add(OrderStatusHistory(
            order_id=order.id,
            previous_status=prev_status,
            new_status="allocated",
            changed_by=current_user.id,
            change_reason="AI allocation engine assigned tanker and driver",
        ))

        driver_user = driver.user.name if driver.user else f"Driver #{driver.id}"
        results.append({
            "allocation_id": allocation.id,
            "order_id": order.id,
            "order_code": f"ORD-2026-{order.id:03d}",
            "customer_name": order.customer.user.name if (order.customer and order.customer.user) else "Customer",
            "order_priority": order.priority,
            "order_quantity": order.quantity_litres,
            "is_emergency": order.is_emergency,
            "tanker_id": best_tanker.id,
            "tanker_code": f"TK-{best_tanker.id:03d}",
            "tanker_vehicle": best_tanker.vehicle_number,
            "tanker_capacity": best_tanker.capacity_litres,
            "driver_id": driver.id,
            "driver_name": driver_user,
            "distance_km": round(best_dist, 2),
            "estimated_travel_min": travel_min,
            "status": "allocated",
            "allocation_score": alloc_score,
            "factors": {
                "priorityScore": int(p_score * 100),
                "distanceScore": int(dist_score * 100),
                "capacityMatch": int(cap_score * 100),
                "availability": 100,
            },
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
