from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from core.database import get_db
from core.deps import get_current_user, require_admin
from models.models import Allocation, Driver, Order, Tanker
from models.user import User
from services.geocoding_service import resolve_tanker_coordinates
from services.osrm_service import get_route_geometry
from services.route_optimizer import _resolve_order_coords, optimize_tanker_routes

router = APIRouter()


class OptimizeRequest(BaseModel):
    commit: bool = False
    order_ids: Optional[List[int]] = None


@router.get("")
def list_allocations(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    allocations = db.query(Allocation).order_by(Allocation.allocated_at.desc()).all()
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
            "route_sequence": a.route_sequence,
            "route_batch_id": a.route_batch_id,
            "predicted_demand_L": a.predicted_demand_L,
        })
    return result


@router.get("/routes")
def get_active_optimized_routes(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return active tanker allocations grouped into ordered delivery route sequences with OSRM geometry."""
    active_allocs = (
        db.query(Allocation)
        .options(
            joinedload(Allocation.order).joinedload(Order.delivery_location),
            joinedload(Allocation.order).joinedload(Order.customer),
            joinedload(Allocation.tanker),
            joinedload(Allocation.driver).joinedload(Driver.user),
            joinedload(Allocation.delivery),
        )
        .filter(Allocation.allocation_status == "active")
        .order_by(Allocation.tanker_id.asc(), Allocation.route_sequence.asc(), Allocation.allocated_at.asc())
        .all()
    )

    by_tanker = {}
    for a in active_allocs:
        by_tanker.setdefault(a.tanker_id, []).append(a)

    routes = []
    for tanker_id, allocs in by_tanker.items():
        tanker = allocs[0].tanker
        driver = allocs[0].driver
        if not tanker:
            continue
        driver_has_gps = bool(driver and driver.current_latitude is not None and driver.current_longitude is not None)
        tanker_has_gps = bool(tanker and tanker.current_latitude is not None and tanker.current_longitude is not None)
        has_live_gps = driver_has_gps or tanker_has_gps
        if driver_has_gps:
            t_lat, t_lon = float(driver.current_latitude), float(driver.current_longitude)
        else:
            t_lat, t_lon = resolve_tanker_coordinates(tanker, db)
        waypoints = [(t_lat, t_lon)]
        stops = []
        total_load = 0

        for idx, a in enumerate(allocs, start=1):
            o = a.order
            if not o:
                continue
            lat, lon, area = _resolve_order_coords(o)
            waypoints.append((lat, lon))
            total_load += int(o.quantity_litres or 0)
            stops.append({
                "stop_sequence": a.route_sequence or idx,
                "allocation_id": a.id,
                "order_id": o.id,
                "order_code": f"ORD-2026-{o.id:03d}",
                "customer_name": o.customer.user.name if (o.customer and o.customer.user) else "Customer",
                "address": o.delivery_location.address if o.delivery_location else area,
                "area": area,
                "lat": lat,
                "lon": lon,
                "quantity_litres": o.quantity_litres,
                "priority": o.priority,
                "is_emergency": bool(o.is_emergency),
                "delivery_status": a.delivery.delivery_status if a.delivery else o.status,
                "cumulative_distance_km": float(a.estimated_distance_km) if a.estimated_distance_km else 0.0,
                "cumulative_travel_min": a.estimated_travel_min or 0,
            })

        stored_geom = allocs[0].route_geometry
        if isinstance(stored_geom, list) and len(stored_geom) >= 2:
            coords = stored_geom
            total_km = max((s["cumulative_distance_km"] for s in stops), default=0.0)
            total_min = max((s["cumulative_travel_min"] for s in stops), default=0)
            geom_source = "stored_osrm"
        else:
            geom = get_route_geometry(waypoints)
            coords = geom["coordinates"]
            total_km = geom["distance_km"]
            total_min = geom["duration_min"]
            geom_source = geom["source"]
            # Persist computed geometry so subsequent loads are instant
            if coords and len(coords) >= 2:
                for a in allocs:
                    a.route_geometry = coords
                    if a.delivery and not a.delivery.route_geometry:
                        a.delivery.route_geometry = coords
                try:
                    db.commit()
                except Exception:
                    db.rollback()

        routes.append({
            "route_batch_id": allocs[0].route_batch_id or f"TANKER-{tanker.id}",
            "tanker_id": tanker.id,
            "tanker_code": f"TK-{tanker.id:03d}",
            "tanker_vehicle": tanker.vehicle_number,
            "tanker_capacity_litres": tanker.capacity_litres,
            "tanker_status": tanker.status,
            "total_load_litres": total_load,
            "capacity_utilization_pct": round((total_load / max(1, tanker.capacity_litres)) * 100.0, 1),
            "driver_id": driver.id if driver else None,
            "driver_name": driver.user.name if (driver and driver.user) else "Driver",
            "driver_phone": driver.user.phone if (driver and driver.user) else None,
            "start_coords": {"lat": t_lat, "lon": t_lon},
            "has_live_gps": has_live_gps,
            "last_gps_update": (
                driver.updated_at.isoformat() if (driver_has_gps and driver.updated_at)
                else (tanker.updated_at.isoformat() if (tanker_has_gps and tanker.updated_at) else None)
            ),
            "total_distance_km": total_km,
            "total_travel_min": total_min,
            "geometry": coords,
            "geometry_source": geom_source,
            "stops": stops,
        })

    return {"routes": routes, "total_routes": len(routes)}


@router.post("/optimize")
def preview_route_optimization(
    payload: OptimizeRequest = OptimizeRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Run Google OR-Tools route optimization (preview by default unless commit=true)."""
    return optimize_tanker_routes(
        db=db,
        current_user_id=current_user.id,
        commit=payload.commit,
        order_ids=payload.order_ids,
    )


@router.post("/run")
def run_allocation(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Run Google OR-Tools intelligent tanker allocation & route optimization and persist to MySQL."""
    return optimize_tanker_routes(
        db=db,
        current_user_id=current_user.id,
        commit=True,
    )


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
