"""
Zero-Touch Automated Order Routing & Driver Dispatch Service.

Eliminates manual Admin hub selection and manual Operator driver picking:
1. Matches each incoming order to its best active Regional Operator Hub using
   zone/coverage keyword matching, delivery GPS Haversine proximity, and hub readiness.
2. Automatically scores and assigns the best currently available Driver and compatible
   Tanker (preferring the matched hub/zone, optimal capacity fit, and closest coordinates),
   generates the OSRM road route, and transitions the order directly to 'allocated'.
3. If all compatible drivers/tankers are busy, confirms and queues the order in the matched
   hub ('confirmed') and auto-dispatches it the moment a delivery completes and frees a driver.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session, joinedload

from models.models import (
    Allocation,
    Delivery,
    Driver,
    Operator,
    Order,
    OrderStatusHistory,
    Tanker,
)
from services.fleet_rules import (
    assign_driver_to_tanker_for_today,
    is_driver_online,
    is_tanker_locked_today,
    release_expired_daily_tanker_locks,
)
from services.geocoding_service import geocode_address, resolve_tanker_coordinates
from services.osrm_service import get_route_geometry, haversine_km
from services.route_optimizer import _resolve_order_coords


BANGALORE_ZONES: List[Dict[str, Any]] = [
    {
        "zone": "Chandapura",
        "description": "South Bangalore - Anekal Taluk Hub",
        "coverage_areas": "Chandapura Circle, Suryacity, Anekal Road, Iggalur, Attibele, VBHC Vaibhava",
        "keywords": ["chandapura", "chandapur", "suryacity", "surya city", "anekal", "iggalur", "attibele", "vbhc", "vaibhava"],
        "default_depot": "Chandapura Main Junction Depot, Hosur Road",
    },
    {
        "zone": "Electronic City",
        "description": "IT Industrial Corridor & Residential Tech Parks",
        "coverage_areas": "Phase 1, Phase 2, Doddathoguru, Neeladri Nagar, Bettadasanapura, Celebrity Paradise",
        "keywords": ["electronic city", "electronic-city", "electroniccity", "ecity", "e-city", "doddathoguru", "neeladri", "bettadasanapura", "phase 1", "phase 2"],
        "default_depot": "Electronic City Phase 1 Water Terminal, Bangalore",
    },
    {
        "zone": "Whitefield",
        "description": "East Tech Corridor & Residential Hub",
        "coverage_areas": "ITPL, Kadugodi, Hope Farm, Kundalahalli, Brookefield, Hoodi, Vydehi",
        "keywords": ["whitefield", "itpl", "kadugodi", "hope farm", "kundalahalli", "brookefield", "hoodi", "vydehi"],
        "default_depot": "Whitefield Kadugodi Depot, East Bangalore",
    },
    {
        "zone": "Koramangala",
        "description": "Central-South Commercial & Residential Area",
        "coverage_areas": "Block 1-8, Ejipura, ST Bed, Sony World Junction, Adugodi",
        "keywords": ["koramangala", "ejipura", "st bed", "sony world", "adugodi"],
        "default_depot": "Koramangala 80ft Road Terminal, Bangalore",
    },
    {
        "zone": "HSR Layout",
        "description": "South-East Residential & Startup Hub",
        "coverage_areas": "Sectors 1-7, Agara Lake Road, 27th Main, Silk Board Junction",
        "keywords": ["hsr", "hsr layout", "sector 1", "sector 2", "sector 3", "sector 4", "agara", "silk board"],
        "default_depot": "HSR Layout Sector 2 Sub-Depot",
    },
    {
        "zone": "Sarjapur Road",
        "description": "High-Density Residential & Lake Belt Hub",
        "coverage_areas": "Bellandur, Carmelaram, Kaikondrahalli, Kasavanahalli, Haralur Road",
        "keywords": ["sarjapur", "bellandur", "carmelaram", "kaikondrahalli", "kasavanahalli", "haralur"],
        "default_depot": "Sarjapur Road Carmelaram Water Point",
    },
    {
        "zone": "BTM Layout",
        "description": "South Transit & Residential Corridor",
        "coverage_areas": "BTM 1st & 2nd Stage, Tavarekere, Madiwala, Bannerghatta Link",
        "keywords": ["btm", "btm layout", "tavarekere", "madiwala"],
        "default_depot": "BTM 2nd Stage Water Storage Depot",
    },
    {
        "zone": "Marathahalli",
        "description": "Outer Ring Road Tech & Residential Corridor",
        "coverage_areas": "Marathahalli Bridge, Munnekollal, Spice Garden, HAL Old Airport Road",
        "keywords": ["marathahalli", "munnekollal", "spice garden", "hal"],
        "default_depot": "Marathahalli ORR Junction Water Hub",
    },
    {
        "zone": "Jayanagar / JP Nagar",
        "description": "South Heritage & Residential Area",
        "coverage_areas": "Jayanagar 1st-9th Block, JP Nagar Phases 1-8, Banashankari",
        "keywords": ["jayanagar", "jp nagar", "banashankari", "bannerghatta road"],
        "default_depot": "South Bangalore Jayanagar Regional Hub",
    },
    {
        "zone": "Hebbal / Yelahanka",
        "description": "North Bangalore Airport Corridor Hub",
        "coverage_areas": "Hebbal Flyover, Manyata Tech Park, Sahakarnagar, Yelahanka New Town",
        "keywords": ["hebbal", "yelahanka", "manyata", "sahakarnagar"],
        "default_depot": "North Bangalore Hebbal Water Terminal",
    },
]

_PRIORITY_RANK = {"critical": 4, "high": 3, "normal": 2, "low": 1}


def detect_zone_from_text(text: str) -> Optional[str]:
    if not text:
        return None
    lower = text.lower()
    for z in BANGALORE_ZONES:
        for kw in z["keywords"]:
            if kw in lower:
                return z["zone"]
    return None


_OP_COORDS_CACHE: Dict[str, Tuple[float, float]] = {}


def _resolve_operator_coords(op: Operator) -> Tuple[float, float]:
    key = (op.hub_address or op.zone or "Bangalore").strip().lower()
    cached = _OP_COORDS_CACHE.get(key)
    if cached is not None:
        return cached
    geo = geocode_address(op.hub_address or op.zone or "Bangalore", use_nominatim=False)
    coords = (float(geo["lat"]), float(geo["lon"]))
    _OP_COORDS_CACHE[key] = coords
    return coords


def match_best_operator_for_order(
    order: Order,
    db: Session,
) -> Tuple[Optional[Operator], Optional[str], str]:
    """
    Automatically pick the best active Operator Hub for an order using:
    - Delivery address/area/notes zone keyword matching
    - Operator coverage_areas overlap
    - GPS Haversine distance from order pin to each active hub
    - Hub fleet readiness (available drivers + tankers) as tie-breaker
    """
    operators = (
        db.query(Operator)
        .options(joinedload(Operator.user))
        .filter(Operator.status == "active")
        .all()
    )
    if not operators:
        return None, None, "No active regional operator hubs configured."

    addr_parts = [
        order.delivery_location.address if order.delivery_location else "",
        order.delivery_location.area if order.delivery_location else "",
        order.zone or "",
        order.special_notes or "",
    ]
    full_text = " ".join(p for p in addr_parts if p).strip()
    lower_text = full_text.lower()
    detected_zone = detect_zone_from_text(full_text)
    ord_lat, ord_lon, _ = _resolve_order_coords(order)

    # Snapshot driver/tanker availability per operator for readiness tie-breaking
    release_expired_daily_tanker_locks(db)
    avail_drivers = [
        d for d in db.query(Driver).filter(Driver.availability_status == "available").all()
        if is_driver_online(d)
    ]
    avail_tankers = (
        db.query(Tanker)
        .filter(Tanker.status == "available", Tanker.capacity_litres >= order.quantity_litres)
        .all()
    )

    best_score: Optional[Tuple[int, int, float, int]] = None
    best_op: Optional[Operator] = None
    best_dist_km = 0.0

    for op in operators:
        op_zone = (op.zone or "").strip()
        op_zone_lower = op_zone.lower()

        # 1. Exact/detected zone match
        zone_match = 0
        if detected_zone and op_zone_lower == detected_zone.lower():
            zone_match = 3
        elif op_zone_lower and op_zone_lower in lower_text:
            zone_match = 2
        elif op.coverage_areas:
            cov_tokens = [t.strip().lower() for t in op.coverage_areas.split(",") if t.strip()]
            if any(tok in lower_text for tok in cov_tokens):
                zone_match = 1

        # 2. Geographic proximity
        hub_lat, hub_lon = _resolve_operator_coords(op)
        dist_km = haversine_km(ord_lat, ord_lon, hub_lat, hub_lon)

        # 3. Fleet readiness owned by this operator (prefer hub with idle driver+tanker)
        op_ready_drivers = sum(1 for d in avail_drivers if d.assigned_operator_id == op.id)
        op_ready_tankers = sum(1 for t in avail_tankers if t.assigned_operator_id == op.id)
        readiness = (2 if (op_ready_drivers > 0 and op_ready_tankers > 0) else 0) + min(op_ready_drivers, 2) + min(op_ready_tankers, 2)

        # Higher zone_match -> higher readiness -> shorter distance -> lower id
        candidate_key = (zone_match, readiness, -round(dist_km, 2), -op.id)
        if best_score is None or candidate_key > best_score:
            best_score = candidate_key
            best_op = op
            best_dist_km = dist_km

    if not best_op:
        return None, None, "No matching operator found."

    matched_zone = best_op.zone or detected_zone
    op_name = best_op.user.name if best_op.user else f"Hub #{best_op.id}"
    reason = f"AI Auto-routed to {matched_zone} Hub ({op_name}, ~{best_dist_km:.1f} km from pin)"
    return best_op, matched_zone, reason


def find_best_driver_and_tanker(
    order: Order,
    operator: Optional[Operator],
    db: Session,
) -> Tuple[Optional[Driver], Optional[Tanker], str]:
    """
    Automatically pick the best available (Driver, Tanker) pair for an order without
    operator dropdown selection.
    """
    release_expired_daily_tanker_locks(db)
    avail_drivers = [
        d for d in (
            db.query(Driver)
            .options(joinedload(Driver.user))
            .filter(Driver.availability_status == "available")
            .all()
        )
        if is_driver_online(d)
    ]
    if not avail_drivers:
        return None, None, "No online available drivers right now; order queued in hub."

    avail_tankers = (
        db.query(Tanker)
        .filter(Tanker.status == "available", Tanker.capacity_litres >= order.quantity_litres)
        .all()
    )
    if not avail_tankers:
        return None, None, f"No available tanker with >= {order.quantity_litres:,} L capacity; order queued in hub."

    # Pre-index today's locked tanker assignments (strict 1-to-1 per day)
    all_locked_tankers = db.query(Tanker).filter(Tanker.assigned_driver_id.isnot(None)).all()
    driver_locked_tanker_id = {
        t.assigned_driver_id: t.id for t in all_locked_tankers
    }

    ord_lat, ord_lon, _ = _resolve_order_coords(order)
    op_id = operator.id if operator else order.assigned_operator_id
    target_zone = (operator.zone if operator else order.zone or "").strip().lower()

    best_rank: Optional[Tuple[int, int, int, int, float, float]] = None
    best_driver: Optional[Driver] = None
    best_tanker: Optional[Tanker] = None

    for t in avail_tankers:
        t_lat, t_lon = resolve_tanker_coordinates(t, db)
        t_zone = (t.zone or "").strip().lower()
        tanker_same_op = 1 if (op_id and t.assigned_operator_id == op_id) else 0
        tanker_same_zone = 1 if (target_zone and t_zone == target_zone) else 0
        # Smaller excess capacity is better fit
        cap_excess = int(t.capacity_litres) - int(order.quantity_litres)

        for d in avail_drivers:
            # Strict 1-to-1 + whole-day lock check:
            # 1) If tanker T is locked to a different driver today -> cannot put driver D on T
            if t.assigned_driver_id is not None and t.assigned_driver_id != d.id:
                continue
            # 2) If driver D is already locked to a different tanker today -> cannot switch D to T
            locked_tid = driver_locked_tanker_id.get(d.id)
            if locked_tid is not None and locked_tid != t.id:
                continue
            d_zone = (d.zone or "").strip().lower()
            driver_same_op = 1 if (op_id and d.assigned_operator_id == op_id) else 0
            driver_same_zone = 1 if (target_zone and d_zone == target_zone) else 0
            pre_paired = 1 if (t.assigned_driver_id == d.id) else 0

            hub_affinity = (driver_same_op * 3) + (tanker_same_op * 3) + (driver_same_zone * 2) + (tanker_same_zone * 2) + pre_paired

            if d.current_latitude is not None and d.current_longitude is not None:
                dist_km = haversine_km(ord_lat, ord_lon, float(d.current_latitude), float(d.current_longitude))
            else:
                dist_km = haversine_km(ord_lat, ord_lon, t_lat, t_lon)

            rating = float(d.rating or 5.0)
            rank = (
                1 if (driver_same_op or driver_same_zone) else 0,
                hub_affinity,
                -cap_excess,
                1 if pre_paired else 0,
                -round(dist_km, 2),
                rating,
            )
            if best_rank is None or rank > best_rank:
                best_rank = rank
                best_driver = d
                best_tanker = t

    if not best_driver or not best_tanker:
        return None, None, "Could not match compatible driver & tanker pair."

    d_name = best_driver.user.name if best_driver.user else f"Driver #{best_driver.id}"
    reason = f"Auto-assigned {d_name} with {best_tanker.vehicle_number} ({best_tanker.capacity_litres:,} L)"
    return best_driver, best_tanker, reason


def auto_confirm_and_dispatch_order(
    order_id: int,
    changed_by_user_id: int,
    db: Session,
    operator_override_id: Optional[int] = None,
    commit: bool = True,
) -> Dict[str, Any]:
    """
    End-to-end automated pipeline for one order:
    1. Automatically determines & binds the matching Operator Hub (unless explicitly overridden).
    2. Automatically picks the best available Driver + compatible Tanker.
    3. Computes real OSRM road route, creates Allocation & Delivery, and sets order='allocated'.
       If fleet is busy, marks order='confirmed' in the matched Operator Hub queue.
    """
    order = (
        db.query(Order)
        .options(joinedload(Order.delivery_location))
        .filter(Order.id == order_id)
        .first()
    )
    if not order:
        raise ValueError(f"Order #{order_id} not found")

    if order.status in ("delivered", "cancelled", "failed"):
        return {
            "success": False,
            "order_id": order.id,
            "order_status": order.status,
            "dispatched": False,
            "message": f"Order #{order.id} is already '{order.status}'.",
        }

    # If already actively allocated/in_transit, return current state cleanly
    existing_active_alloc = (
        db.query(Allocation)
        .options(joinedload(Allocation.driver).joinedload(Driver.user), joinedload(Allocation.tanker))
        .filter(Allocation.order_id == order.id, Allocation.allocation_status == "active")
        .first()
    )
    if existing_active_alloc and order.status in ("allocated", "in_transit"):
        drv = existing_active_alloc.driver
        tnk = existing_active_alloc.tanker
        op_obj = db.query(Operator).options(joinedload(Operator.user)).filter(Operator.id == order.assigned_operator_id).first() if order.assigned_operator_id else None
        return {
            "success": True,
            "order_id": order.id,
            "order_status": order.status,
            "dispatched": True,
            "already_dispatched": True,
            "operator_id": op_obj.id if op_obj else None,
            "operator_name": op_obj.user.name if (op_obj and op_obj.user) else None,
            "zone": order.zone,
            "driver_id": drv.id if drv else None,
            "driver_name": drv.user.name if (drv and drv.user) else None,
            "driver_phone": drv.user.phone if (drv and drv.user) else None,
            "tanker_id": tnk.id if tnk else None,
            "tanker_vehicle": tnk.vehicle_number if tnk else None,
            "estimated_distance_km": float(existing_active_alloc.estimated_distance_km) if existing_active_alloc.estimated_distance_km is not None else None,
            "estimated_travel_min": existing_active_alloc.estimated_travel_min,
            "message": f"Order #{order.id} is already dispatched.",
        }

    # Step 1: Resolve & bind Operator Hub automatically (unless explicitly overridden)
    op: Optional[Operator] = None
    if operator_override_id:
        op = db.query(Operator).options(joinedload(Operator.user)).filter(Operator.id == operator_override_id).first()
    elif order.assigned_operator_id:
        # Verify the assigned operator has fleet OR find best active hub in same/nearest zone
        current_op = db.query(Operator).options(joinedload(Operator.user)).filter(Operator.id == order.assigned_operator_id).first()
        if current_op and current_op.status == "active":
            op = current_op

    hub_reason = ""
    if not op or not order.zone:
        matched_op, matched_zone, hub_reason = match_best_operator_for_order(order, db)
        if matched_op:
            op = matched_op
            changed_hub = (order.assigned_operator_id != op.id) or (order.zone != matched_zone)
            order.assigned_operator_id = op.id
            order.zone = matched_zone
            if changed_hub:
                db.add(OrderStatusHistory(
                    order_id=order.id,
                    previous_status=order.status,
                    new_status=order.status,
                    changed_by=changed_by_user_id,
                    change_reason=hub_reason[:250],
                ))

    op_name = op.user.name if (op and op.user) else (f"Hub #{op.id}" if op else "Regional Hub")

    # Step 2: Automatically match best available Driver & compatible Tanker
    driver, tanker, match_reason = find_best_driver_and_tanker(order, op, db)

    if not driver or not tanker:
        # Confirm & queue at matched hub so next finished delivery auto-dispatches it
        prev_status = order.status
        if order.status == "pending":
            order.status = "confirmed"
            db.add(OrderStatusHistory(
                order_id=order.id,
                previous_status=prev_status,
                new_status="confirmed",
                changed_by=changed_by_user_id,
                change_reason=f"Confirmed in {order.zone or 'Regional'} Hub — {match_reason}"[:250],
            ))
        if commit:
            db.commit()
            db.refresh(order)
        return {
            "success": True,
            "order_id": order.id,
            "order_status": order.status,
            "dispatched": False,
            "queued_in_hub": True,
            "operator_id": op.id if op else None,
            "operator_name": op_name if op else None,
            "zone": order.zone,
            "driver_id": None,
            "driver_name": None,
            "tanker_id": None,
            "tanker_vehicle": None,
            "message": f"Order #{order.id} auto-routed & confirmed in {order.zone or 'Regional'} Hub. {match_reason}",
        }

    # Step 3: Compute OSRM route from driver/tanker live coords (or hub depot) to customer pin
    if driver.current_latitude is not None and driver.current_longitude is not None:
        t_lat, t_lon = float(driver.current_latitude), float(driver.current_longitude)
    else:
        t_lat, t_lon = resolve_tanker_coordinates(tanker, db)
    dest_lat, dest_lon, _ = _resolve_order_coords(order)
    geom = get_route_geometry([(t_lat, t_lon), (dest_lat, dest_lon)])

    # Reuse stale allocation row if unique constraint on allocations.order_id exists
    existing_alloc = db.query(Allocation).filter(Allocation.order_id == order.id).first()
    if existing_alloc:
        existing_alloc.tanker_id = tanker.id
        existing_alloc.driver_id = driver.id
        existing_alloc.allocated_at = datetime.utcnow()
        existing_alloc.estimated_distance_km = geom["distance_km"]
        existing_alloc.estimated_travel_min = geom["duration_min"]
        existing_alloc.allocation_status = "active"
        existing_alloc.allocation_score = 0.96
        existing_alloc.allocation_reason = f"Automated Hub + Driver Dispatch ({order.zone or 'Bangalore'}): {match_reason}"
        existing_alloc.allocated_by = changed_by_user_id
        existing_alloc.route_sequence = 1
        existing_alloc.route_geometry = geom["coordinates"]
        allocation = existing_alloc
    else:
        allocation = Allocation(
            order_id=order.id,
            tanker_id=tanker.id,
            driver_id=driver.id,
            estimated_distance_km=geom["distance_km"],
            estimated_travel_min=geom["duration_min"],
            allocation_status="active",
            allocation_score=0.96,
            allocation_reason=f"Automated Hub + Driver Dispatch ({order.zone or 'Bangalore'}): {match_reason}",
            allocated_by=changed_by_user_id,
            route_sequence=1,
            route_geometry=geom["coordinates"],
        )
        db.add(allocation)
    db.flush()

    existing_del = db.query(Delivery).filter(Delivery.order_id == order.id).first()
    if existing_del:
        existing_del.allocation_id = allocation.id
        existing_del.tanker_id = tanker.id
        existing_del.driver_id = driver.id
        existing_del.destination_location_id = order.delivery_location_id
        existing_del.delivery_status = "scheduled"
        existing_del.route_sequence = 1
        existing_del.estimated_travel_min = geom["duration_min"]
        existing_del.route_geometry = geom["coordinates"]
    else:
        db.add(Delivery(
            order_id=order.id,
            allocation_id=allocation.id,
            tanker_id=tanker.id,
            driver_id=driver.id,
            destination_location_id=order.delivery_location_id,
            delivery_status="scheduled",
            route_sequence=1,
            estimated_travel_min=geom["duration_min"],
            route_geometry=geom["coordinates"],
        ))

    prev_status = order.status
    order.status = "allocated"
    order.scheduled_datetime = datetime.utcnow()
    driver.availability_status = "on_duty"
    tanker.status = "in_transit"

    if tanker.assigned_driver_id != driver.id or not is_tanker_locked_today(tanker):
        assign_driver_to_tanker_for_today(tanker, driver, db, enforce_online=True)
    if order.zone:
        if not driver.zone:
            driver.zone = order.zone
        if not tanker.zone:
            tanker.zone = order.zone
    if op:
        if not driver.assigned_operator_id:
            driver.assigned_operator_id = op.id
        if not tanker.assigned_operator_id:
            tanker.assigned_operator_id = op.id

    driver_name = driver.user.name if driver.user else f"Driver #{driver.id}"
    driver_phone = driver.user.phone if driver.user else None
    db.add(OrderStatusHistory(
        order_id=order.id,
        previous_status=prev_status,
        new_status="allocated",
        changed_by=changed_by_user_id,
        change_reason=f"Auto-confirmed ({order.zone or 'Hub'}) & assigned Driver {driver_name} ({tanker.vehicle_number})"[:250],
    ))

    if commit:
        db.commit()
        db.refresh(order)

    return {
        "success": True,
        "order_id": order.id,
        "allocation_id": allocation.id,
        "order_status": order.status,
        "dispatched": True,
        "operator_id": op.id if op else None,
        "operator_name": op_name if op else None,
        "zone": order.zone,
        "driver_id": driver.id,
        "driver_name": driver_name,
        "driver_phone": driver_phone,
        "tanker_id": tanker.id,
        "tanker_vehicle": tanker.vehicle_number,
        "estimated_distance_km": geom["distance_km"],
        "estimated_travel_min": geom["duration_min"],
        "message": f"Order #{order.id} auto-routed to {order.zone or 'Regional'} Hub & dispatched to {driver_name} ({tanker.vehicle_number}).",
    }


def auto_dispatch_waiting_orders(
    db: Session,
    changed_by_user_id: int,
    limit: Optional[int] = None,
    operator_id: Optional[int] = None,
    operator_zone: Optional[str] = None,
    commit: bool = True,
) -> Dict[str, Any]:
    """
    Process all waiting pending/confirmed orders automatically:
    emergency & high-priority orders first, then oldest first.
    """
    q = (
        db.query(Order)
        .options(joinedload(Order.delivery_location))
        .filter(Order.status.in_(["pending", "confirmed"]))
    )
    if operator_id is not None:
        if operator_zone:
            q = q.filter((Order.assigned_operator_id == operator_id) | (Order.zone == operator_zone))
        else:
            q = q.filter(Order.assigned_operator_id == operator_id)

    waiting = q.all()
    waiting.sort(
        key=lambda o: (
            -(1 if o.is_emergency else 0),
            -_PRIORITY_RANK.get((o.priority or "normal").lower(), 2),
            o.created_at or datetime.utcnow(),
        )
    )
    if limit is not None:
        waiting = waiting[:limit]

    results: List[Dict[str, Any]] = []
    dispatched_count = 0
    queued_count = 0

    for ord_obj in waiting:
        res = auto_confirm_and_dispatch_order(
            order_id=ord_obj.id,
            changed_by_user_id=changed_by_user_id,
            db=db,
            commit=False,
        )
        results.append(res)
        if res.get("dispatched"):
            dispatched_count += 1
        elif res.get("queued_in_hub"):
            queued_count += 1

    if commit:
        db.commit()

    return {
        "success": True,
        "processed_count": len(results),
        "dispatched_count": dispatched_count,
        "queued_count": queued_count,
        "results": results,
        "message": (
            f"Auto-dispatched {dispatched_count} order(s)"
            + (f", {queued_count} confirmed in hub queue awaiting free driver" if queued_count else "")
        ),
    }
