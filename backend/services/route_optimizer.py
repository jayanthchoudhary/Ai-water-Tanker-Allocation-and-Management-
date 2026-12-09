"""
Google OR-Tools Capacitated Vehicle Routing & Tanker Allocation Engine.

Optimizes tanker-to-order assignments, multi-stop delivery sequences, and real
road routes (via OSRM distance/time matrices) considering:
- Tanker capacity and availability
- Driver availability and zone/rating fit
- Current tanker GPS / depot coordinates
- Customer delivery coordinates
- Requested order demand + ML-predicted area demand
- Delivery priorities, emergencies, and DB priority_rules
- Road distance and estimated travel time

Returns optimal tanker routes, stop sequences, OSRM polylines, and unserved
requests when capacity or driver constraints cannot accommodate all orders.
"""

from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from ortools.constraint_solver import pywrapcp, routing_enums_pb2
from sqlalchemy.orm import Session, joinedload

from models.models import (
    Allocation,
    Delivery,
    DemandPrediction,
    Driver,
    Location,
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
from services.geocoding_service import match_known_area, resolve_tanker_coordinates
from services.osrm_service import get_distance_duration_matrix, get_route_geometry, haversine_km

logger = logging.getLogger("uvicorn")


@dataclass
class PairedVehicle:
    tanker: Tanker
    driver: Driver
    start_lat: float
    start_lon: float


def _resolve_order_coords(order: Order) -> Tuple[float, float, str]:
    loc = order.delivery_location
    if loc and loc.latitude is not None and loc.longitude is not None:
        lat, lon = float(loc.latitude), float(loc.longitude)
        area = loc.area or order.zone or "Service Area"
        # Guard against legacy hardcoded Chennai center coords on Bangalore addresses
        matched = match_known_area(f"{loc.address or ''} {loc.area or ''} {order.zone or ''}")
        if matched and abs(lat - 13.0827) < 0.001 and abs(lon - 80.2707) < 0.001 and matched["city"] != "Chennai":
            return float(matched["lat"]), float(matched["lon"]), matched["area"]
        return lat, lon, area

    matched = match_known_area(order.zone or "")
    if matched:
        return float(matched["lat"]), float(matched["lon"]), matched["area"]
    return 12.9716, 77.5946, order.zone or "Bangalore"


def _load_predicted_demand_context(db: Session) -> Dict[str, Any]:
    """Fetch latest ML demand predictions from DB to inform urgency weights."""
    rows = (
        db.query(DemandPrediction)
        .order_by(DemandPrediction.prediction_date.desc())
        .limit(55)
        .all()
    )
    by_area: Dict[str, int] = {}
    total_predicted = 0
    for r in rows:
        key = (r.area or "").strip().lower()
        if key and key not in by_area:
            val = int(r.predicted_demand_L or 0)
            by_area[key] = val
            total_predicted += val
    avg_predicted = int(total_predicted / len(by_area)) if by_area else 0
    return {
        "by_area": by_area,
        "network_avg_daily_L": avg_predicted,
        "network_total_daily_L": total_predicted,
    }


def _match_predicted_demand(order: Order, area_name: str, pred_ctx: Dict[str, Any]) -> int:
    by_area = pred_ctx.get("by_area", {})
    for candidate in (order.zone or "", area_name):
        key = candidate.strip().lower()
        if key in by_area:
            return by_area[key]
    return int(pred_ctx.get("network_avg_daily_L", 0))


def _pair_tankers_and_drivers(
    available_tankers: List[Tanker],
    available_drivers: List[Driver],
    db: Session,
) -> Tuple[List[PairedVehicle], List[Tanker]]:
    """Pair each available tanker with an online available driver enforcing 1-to-1 daily locks."""
    paired: List[PairedVehicle] = []
    unpaired_tankers: List[Tanker] = []
    driver_by_id = {d.id: d for d in available_drivers}
    used_driver_ids = set()

    # Pre-index drivers already locked to a tanker today so they are never placed on a different tanker
    all_locked_tankers = db.query(Tanker).filter(Tanker.assigned_driver_id.isnot(None)).all()
    driver_locked_tanker_id = {
        t.assigned_driver_id: t.id for t in all_locked_tankers
    }

    # First pass: honor existing assigned_driver_id if available (and keep locked tankers exclusive)
    remaining_tankers: List[Tanker] = []
    for t in available_tankers:
        t_lat, t_lon = resolve_tanker_coordinates(t, db)
        if t.assigned_driver_id is not None:
            if t.assigned_driver_id in driver_by_id and t.assigned_driver_id not in used_driver_ids:
                drv = driver_by_id[t.assigned_driver_id]
                used_driver_ids.add(drv.id)
                paired.append(PairedVehicle(tanker=t, driver=drv, start_lat=t_lat, start_lon=t_lon))
            elif is_tanker_locked_today(t):
                # Locked to a driver for today who is currently unavailable/offline -> do not reassign
                unpaired_tankers.append(t)
            else:
                unpaired_tankers.append(t)
        else:
            remaining_tankers.append(t)

    # Second pass: dynamically match remaining unlocked tankers with unlocked online available drivers
    for t in remaining_tankers:
        t_lat, t_lon = resolve_tanker_coordinates(t, db)
        candidates = [
            d for d in available_drivers
            if d.id not in used_driver_ids
            and driver_locked_tanker_id.get(d.id) in (None, t.id)
        ]
        if not candidates:
            unpaired_tankers.append(t)
            continue

        def _driver_rank(d: Driver) -> Tuple[int, float, float]:
            same_zone = 1 if (t.zone and d.zone and t.zone.strip().lower() == d.zone.strip().lower()) else 0
            same_op = 1 if (t.assigned_operator_id and d.assigned_operator_id == t.assigned_operator_id) else 0
            if d.current_latitude is not None and d.current_longitude is not None:
                dist = haversine_km(t_lat, t_lon, float(d.current_latitude), float(d.current_longitude))
            else:
                dist = 0.0
            rating = float(d.rating or 5.0)
            return (-(same_op * 2 + same_zone), dist, -rating)

        candidates.sort(key=_driver_rank)
        chosen = candidates[0]
        used_driver_ids.add(chosen.id)
        paired.append(PairedVehicle(tanker=t, driver=chosen, start_lat=t_lat, start_lon=t_lon))

    return paired, unpaired_tankers


def _compute_order_penalty(order: Order, predicted_demand_l: int) -> Tuple[int, float]:
    """Compute OR-Tools drop penalty and normalized priority factor."""
    p_map = {"critical": 4, "high": 3, "normal": 2, "low": 1}
    base = p_map.get((order.priority or "normal").lower(), 2)
    emergency_mult = 3.0 if order.is_emergency else 1.0
    demand_mult = 1.3 if predicted_demand_l > 50000 else 1.0

    composite = base * emergency_mult * demand_mult  # max ~ 15.6
    if order.is_emergency and (order.priority or "").lower() == "critical":
        penalty = 50_000_000
    elif order.is_emergency or (order.priority or "").lower() == "critical":
        penalty = 25_000_000
    elif (order.priority or "").lower() == "high":
        penalty = 5_000_000
    elif (order.priority or "").lower() == "normal":
        penalty = 1_500_000
    else:
        penalty = 500_000

    if predicted_demand_l > 50000:
        penalty += 250_000
    return int(penalty), min(1.0, composite / 12.0)


def optimize_tanker_routes(
    db: Session,
    current_user_id: Optional[int] = None,
    commit: bool = True,
    order_ids: Optional[List[int]] = None,
) -> Dict[str, Any]:
    """
    Solve multi-tanker Capacitated VRP using Google OR-Tools + OSRM road matrix.

    When `commit=True`, persists Allocation and Delivery records (with route
    sequences & GeoJSON polylines) to MySQL and updates order/tanker/driver states.
    When `commit=False`, runs as a non-mutating optimization preview.
    """
    orders_q = (
        db.query(Order)
        .options(
            joinedload(Order.delivery_location),
            joinedload(Order.customer),
        )
        .filter(Order.status.in_(["pending", "confirmed"]))
    )
    if order_ids:
        orders_q = orders_q.filter(Order.id.in_(order_ids))
    pending_orders = orders_q.all()

    release_expired_daily_tanker_locks(db)
    available_tankers = db.query(Tanker).filter(Tanker.status == "available").all()
    available_drivers = [
        d for d in (
            db.query(Driver)
            .options(joinedload(Driver.user))
            .filter(Driver.availability_status == "available")
            .all()
        )
        if is_driver_online(d)
    ]

    pred_ctx = _load_predicted_demand_context(db)

    if not pending_orders:
        return {
            "solver": "google_ortools_cvrp",
            "routing_source": "none",
            "committed": False,
            "allocations": [],
            "routes": [],
            "unserved_requests": [],
            "summary": {
                "total": 0,
                "allocated": 0,
                "unallocated": 0,
                "active_tankers_used": 0,
                "total_distance_km": 0.0,
                "total_travel_min": 0,
                "total_litres_allocated": 0,
                "network_predicted_demand_L": pred_ctx["network_total_daily_L"],
            },
        }

    paired_vehicles, unpaired_tankers = _pair_tankers_and_drivers(available_tankers, available_drivers, db)

    if not paired_vehicles:
        reason_code = "no_tanker_available" if not available_tankers else "no_driver_available"
        reason_msg = (
            "No available tankers in fleet right now."
            if not available_tankers
            else "No available drivers to operate available tankers."
        )
        unserved = [
            {
                "order_id": o.id,
                "order_code": f"ORD-2026-{o.id:03d}",
                "customer_name": o.customer.user.name if (o.customer and o.customer.user) else "Customer",
                "order_priority": o.priority,
                "is_emergency": bool(o.is_emergency),
                "order_quantity": o.quantity_litres,
                "status": reason_code,
                "reason": reason_msg,
            }
            for o in pending_orders
        ]
        return {
            "solver": "google_ortools_cvrp",
            "routing_source": "none",
            "committed": False,
            "allocations": unserved,
            "routes": [],
            "unserved_requests": unserved,
            "summary": {
                "total": len(pending_orders),
                "allocated": 0,
                "unallocated": len(unserved),
                "active_tankers_used": 0,
                "total_distance_km": 0.0,
                "total_travel_min": 0,
                "total_litres_allocated": 0,
                "network_predicted_demand_L": pred_ctx["network_total_daily_L"],
            },
        }

    max_tanker_cap = max(v.tanker.capacity_litres for v in paired_vehicles)
    solvable_orders: List[Order] = []
    pre_unserved: List[Dict[str, Any]] = []

    for o in pending_orders:
        if o.quantity_litres > max_tanker_cap:
            pre_unserved.append({
                "order_id": o.id,
                "order_code": f"ORD-2026-{o.id:03d}",
                "customer_name": o.customer.user.name if (o.customer and o.customer.user) else "Customer",
                "order_priority": o.priority,
                "is_emergency": bool(o.is_emergency),
                "order_quantity": o.quantity_litres,
                "status": "insufficient_capacity",
                "reason": f"Order quantity ({o.quantity_litres:,} L) exceeds max available tanker capacity ({max_tanker_cap:,} L).",
            })
        else:
            solvable_orders.append(o)

    if not solvable_orders:
        return {
            "solver": "google_ortools_cvrp",
            "routing_source": "none",
            "committed": False,
            "allocations": pre_unserved,
            "routes": [],
            "unserved_requests": pre_unserved,
            "summary": {
                "total": len(pending_orders),
                "allocated": 0,
                "unallocated": len(pre_unserved),
                "active_tankers_used": 0,
                "total_distance_km": 0.0,
                "total_travel_min": 0,
                "total_litres_allocated": 0,
                "network_predicted_demand_L": pred_ctx["network_total_daily_L"],
            },
        }

    # Build coordinate list: [vehicle_0..V-1, order_0..M-1]
    V = len(paired_vehicles)
    M = len(solvable_orders)
    coords: List[Tuple[float, float]] = [(v.start_lat, v.start_lon) for v in paired_vehicles]
    order_meta: List[Dict[str, Any]] = []

    for o in solvable_orders:
        lat, lon, area = _resolve_order_coords(o)
        pred_l = _match_predicted_demand(o, area, pred_ctx)
        penalty, p_factor = _compute_order_penalty(o, pred_l)
        coords.append((lat, lon))
        order_meta.append({
            "order": o,
            "lat": lat,
            "lon": lon,
            "area": area,
            "predicted_demand_L": pred_l,
            "penalty": penalty,
            "p_factor": p_factor,
        })

    matrix_res = get_distance_duration_matrix(coords)
    distances_m = matrix_res["distances_m"]
    durations_s = matrix_res["durations_s"]
    routing_source = matrix_res["source"]

    # Virtual end node at index V + M with zero return cost (open-ended VRP from current tanker positions)
    end_node = V + M
    num_nodes = V + M + 1
    starts = list(range(V))
    ends = [end_node] * V

    manager = pywrapcp.RoutingIndexManager(num_nodes, V, starts, ends)
    routing = pywrapcp.RoutingModel(manager)

    def _arc_cost_cb(from_index: int, to_index: int) -> int:
        u = manager.IndexToNode(from_index)
        v = manager.IndexToNode(to_index)
        if u == end_node or v == end_node:
            return 0
        # Weighted combination: travel seconds + distance (meters / 10)
        return int(durations_s[u][v] + distances_m[u][v] // 10)

    def _time_cb(from_index: int, to_index: int) -> int:
        u = manager.IndexToNode(from_index)
        v = manager.IndexToNode(to_index)
        if u == end_node or v == end_node:
            return 0
        # Include 5 min unloading service time at customer stops
        service_s = 300 if u >= V else 0
        return int(durations_s[u][v] + service_s)

    def _demand_cb(from_index: int) -> int:
        node = manager.IndexToNode(from_index)
        if V <= node < V + M:
            return int(solvable_orders[node - V].quantity_litres)
        return 0

    cost_cb_idx = routing.RegisterTransitCallback(_arc_cost_cb)
    routing.SetArcCostEvaluatorOfAllVehicles(cost_cb_idx)

    time_cb_idx = routing.RegisterTransitCallback(_time_cb)
    routing.AddDimension(time_cb_idx, 600, 86400, True, "Time")
    time_dim = routing.GetDimensionOrDie("Time")

    demand_cb_idx = routing.RegisterUnaryTransitCallback(_demand_cb)
    vehicle_caps = [int(v.tanker.capacity_litres) for v in paired_vehicles]
    routing.AddDimensionWithVehicleCapacity(demand_cb_idx, 0, vehicle_caps, True, "Capacity")

    # Add disjunction penalties & emergency time urgency
    for k, meta in enumerate(order_meta):
        node_idx = manager.NodeToIndex(V + k)
        routing.AddDisjunction([node_idx], meta["penalty"])
        if meta["order"].is_emergency or (meta["order"].priority or "").lower() == "critical":
            # Soft target from t=0: strongly penalize delaying emergency stops in multi-stop routes
            time_dim.SetCumulVarSoftUpperBound(node_idx, 0, 5)
        elif (meta["order"].priority or "").lower() == "high":
            time_dim.SetCumulVarSoftUpperBound(node_idx, 1800, 2)

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.seconds = 3

    solution = routing.SolveWithParameters(search_params)
    if not solution:
        raise RuntimeError("OR-Tools routing solver failed to find a feasible solution.")

    batch_id = f"OPT-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}-{uuid.uuid4().hex[:6]}"
    routes_out: List[Dict[str, Any]] = []
    allocations_out: List[Dict[str, Any]] = []
    served_order_ids = set()

    for v_idx, pv in enumerate(paired_vehicles):
        index = routing.Start(v_idx)
        stop_nodes: List[int] = []
        while not routing.IsEnd(index):
            node = manager.IndexToNode(index)
            if V <= node < V + M:
                stop_nodes.append(node - V)
            index = solution.Value(routing.NextVar(index))

        if not stop_nodes:
            continue

        waypoints: List[Tuple[float, float]] = [(pv.start_lat, pv.start_lon)]
        for k in stop_nodes:
            waypoints.append((order_meta[k]["lat"], order_meta[k]["lon"]))

        geom = get_route_geometry(waypoints)
        legs = geom.get("legs", [])
        total_load_l = sum(solvable_orders[k].quantity_litres for k in stop_nodes)
        cap_util_pct = round((total_load_l / pv.tanker.capacity_litres) * 100.0, 1)

        cum_km = 0.0
        cum_min = 0
        route_stops: List[Dict[str, Any]] = []

        for seq_idx, k in enumerate(stop_nodes, start=1):
            meta = order_meta[k]
            o = meta["order"]
            served_order_ids.add(o.id)

            if seq_idx - 1 < len(legs):
                leg_km = float(legs[seq_idx - 1]["distance_km"])
                leg_min = int(legs[seq_idx - 1]["duration_min"])
            else:
                prev_node = v_idx if seq_idx == 1 else (V + stop_nodes[seq_idx - 2])
                curr_node = V + k
                leg_km = round(distances_m[prev_node][curr_node] / 1000.0, 2)
                leg_min = max(2, int(round(durations_s[prev_node][curr_node] / 60.0)))

            cum_km = round(cum_km + leg_km, 2)
            cum_min += leg_min

            dist_score = max(0.0, 1.0 - cum_km / 100.0)
            cap_score = min(1.0, total_load_l / pv.tanker.capacity_litres)
            alloc_score = round((meta["p_factor"] * 0.4 + dist_score * 0.4 + cap_score * 0.2), 4)

            reason = (
                f"OR-Tools Multi-Stop Route ({batch_id}, Stop #{seq_idx}/{len(stop_nodes)}) | "
                f"Priority: {o.priority} | Emergency: {bool(o.is_emergency)} | "
                f"Leg: {leg_km:.1f} km ({leg_min} min) | Cumul: {cum_km:.1f} km | "
                f"Area Predicted Demand: {meta['predicted_demand_L']:,} L | Score: {alloc_score}"
            )

            allocation_id = None
            if commit:
                # Reuse cancelled/stale allocation row if order_id has unique constraint
                existing_alloc = db.query(Allocation).filter(Allocation.order_id == o.id).first()
                if existing_alloc:
                    existing_alloc.tanker_id = pv.tanker.id
                    existing_alloc.driver_id = pv.driver.id
                    existing_alloc.allocated_at = datetime.utcnow()
                    existing_alloc.estimated_distance_km = round(cum_km, 3)
                    existing_alloc.estimated_travel_min = cum_min
                    existing_alloc.allocation_status = "active"
                    existing_alloc.allocation_score = alloc_score
                    existing_alloc.allocation_reason = reason
                    existing_alloc.allocated_by = current_user_id
                    existing_alloc.route_sequence = seq_idx
                    existing_alloc.route_batch_id = batch_id
                    existing_alloc.route_geometry = geom["coordinates"]
                    existing_alloc.predicted_demand_L = meta["predicted_demand_L"]
                    alloc = existing_alloc
                else:
                    alloc = Allocation(
                        order_id=o.id,
                        tanker_id=pv.tanker.id,
                        driver_id=pv.driver.id,
                        estimated_distance_km=round(cum_km, 3),
                        estimated_travel_min=cum_min,
                        allocation_status="active",
                        allocation_score=alloc_score,
                        allocation_reason=reason,
                        allocated_by=current_user_id,
                        route_sequence=seq_idx,
                        route_batch_id=batch_id,
                        route_geometry=geom["coordinates"],
                        predicted_demand_L=meta["predicted_demand_L"],
                    )
                    db.add(alloc)
                db.flush()
                allocation_id = alloc.id

                existing_del = db.query(Delivery).filter(Delivery.allocation_id == alloc.id).first()
                if existing_del:
                    existing_del.tanker_id = pv.tanker.id
                    existing_del.driver_id = pv.driver.id
                    existing_del.destination_location_id = o.delivery_location_id
                    existing_del.delivery_status = "scheduled"
                    existing_del.route_sequence = seq_idx
                    existing_del.estimated_travel_min = cum_min
                    existing_del.route_geometry = geom["coordinates"]
                else:
                    db.add(Delivery(
                        order_id=o.id,
                        allocation_id=alloc.id,
                        tanker_id=pv.tanker.id,
                        driver_id=pv.driver.id,
                        destination_location_id=o.delivery_location_id,
                        delivery_status="scheduled",
                        route_sequence=seq_idx,
                        estimated_travel_min=cum_min,
                        route_geometry=geom["coordinates"],
                    ))

                prev_status = o.status
                o.status = "allocated"
                db.add(OrderStatusHistory(
                    order_id=o.id,
                    previous_status=prev_status,
                    new_status="allocated",
                    changed_by=current_user_id,
                    change_reason=f"OR-Tools assigned {pv.tanker.vehicle_number} (Stop #{seq_idx})",
                ))

            cust_name = o.customer.user.name if (o.customer and o.customer.user) else "Customer"
            driver_name = pv.driver.user.name if pv.driver.user else f"Driver #{pv.driver.id}"

            stop_payload = {
                "stop_sequence": seq_idx,
                "order_id": o.id,
                "order_code": f"ORD-2026-{o.id:03d}",
                "customer_name": cust_name,
                "address": o.delivery_location.address if o.delivery_location else meta["area"],
                "area": meta["area"],
                "lat": meta["lat"],
                "lon": meta["lon"],
                "quantity_litres": o.quantity_litres,
                "priority": o.priority,
                "is_emergency": bool(o.is_emergency),
                "leg_distance_km": leg_km,
                "leg_travel_min": leg_min,
                "cumulative_distance_km": cum_km,
                "cumulative_travel_min": cum_min,
                "predicted_demand_L": meta["predicted_demand_L"],
            }
            route_stops.append(stop_payload)

            allocations_out.append({
                "allocation_id": allocation_id,
                "order_id": o.id,
                "order_code": f"ORD-2026-{o.id:03d}",
                "customer_name": cust_name,
                "order_priority": o.priority,
                "order_quantity": o.quantity_litres,
                "is_emergency": bool(o.is_emergency),
                "tanker_id": pv.tanker.id,
                "tanker_code": f"TK-{pv.tanker.id:03d}",
                "tanker_vehicle": pv.tanker.vehicle_number,
                "tanker_capacity": pv.tanker.capacity_litres,
                "driver_id": pv.driver.id,
                "driver_name": driver_name,
                "stop_sequence": seq_idx,
                "total_stops_on_route": len(stop_nodes),
                "distance_km": cum_km,
                "estimated_travel_min": cum_min,
                "predicted_demand_L": meta["predicted_demand_L"],
                "status": "allocated",
                "allocation_score": alloc_score,
                "factors": {
                    "priorityScore": int(round(meta["p_factor"] * 100)),
                    "distanceScore": int(round(dist_score * 100)),
                    "capacityMatch": int(round(cap_score * 100)),
                    "availability": 100,
                },
            })

        if commit:
            pv.tanker.status = "in_transit"
            assign_driver_to_tanker_for_today(pv.tanker, pv.driver, db, enforce_online=True)
            pv.driver.availability_status = "on_duty"

        routes_out.append({
            "route_batch_id": batch_id,
            "tanker_id": pv.tanker.id,
            "tanker_code": f"TK-{pv.tanker.id:03d}",
            "tanker_vehicle": pv.tanker.vehicle_number,
            "tanker_capacity_litres": pv.tanker.capacity_litres,
            "tanker_status": pv.tanker.status,
            "total_load_litres": total_load_l,
            "capacity_utilization_pct": cap_util_pct,
            "driver_id": pv.driver.id,
            "driver_name": pv.driver.user.name if pv.driver.user else f"Driver #{pv.driver.id}",
            "start_coords": {"lat": pv.start_lat, "lon": pv.start_lon},
            "has_live_gps": pv.tanker.current_latitude is not None and pv.tanker.current_longitude is not None,
            "total_distance_km": geom["distance_km"] or cum_km,
            "total_travel_min": geom["duration_min"] or cum_min,
            "geometry": geom["coordinates"],
            "geometry_source": geom["source"],
            "stops": route_stops,
        })

    # Collect OR-Tools dropped orders (capacity / fleet shortage)
    unserved_out = list(pre_unserved)
    for k, meta in enumerate(order_meta):
        o = meta["order"]
        if o.id not in served_order_ids:
            reason = (
                f"Dropped by capacity constraint: available fleet capacity exhausted after higher-priority allocations."
                if not unpaired_tankers
                else f"Insufficient available drivers ({len(unpaired_tankers)} tanker(s) idle without driver)."
            )
            unserved_item = {
                "order_id": o.id,
                "order_code": f"ORD-2026-{o.id:03d}",
                "customer_name": o.customer.user.name if (o.customer and o.customer.user) else "Customer",
                "order_priority": o.priority,
                "is_emergency": bool(o.is_emergency),
                "order_quantity": o.quantity_litres,
                "status": "unserved_capacity_constraint",
                "reason": reason,
            }
            unserved_out.append(unserved_item)
            allocations_out.append(unserved_item)

    # Append pre_unserved to allocations_out for consistent table rendering
    for pu in pre_unserved:
        if pu not in allocations_out:
            allocations_out.append(pu)

    if commit:
        db.commit()

    return {
        "solver": "google_ortools_cvrp",
        "route_batch_id": batch_id,
        "routing_source": routing_source,
        "committed": commit,
        "allocations": allocations_out,
        "routes": routes_out,
        "unserved_requests": unserved_out,
        "summary": {
            "total": len(pending_orders),
            "allocated": len(served_order_ids),
            "unallocated": len(unserved_out),
            "active_tankers_used": len(routes_out),
            "unpaired_tankers_without_driver": len(unpaired_tankers),
            "total_distance_km": round(sum(r["total_distance_km"] for r in routes_out), 2),
            "total_travel_min": int(sum(r["total_travel_min"] for r in routes_out)),
            "total_litres_allocated": int(sum(r["total_load_litres"] for r in routes_out)),
            "network_predicted_demand_L": pred_ctx["network_total_daily_L"],
        },
    }
