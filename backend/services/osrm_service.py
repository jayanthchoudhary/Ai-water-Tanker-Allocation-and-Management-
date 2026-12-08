"""
Free OSRM (Open Source Routing Machine) Service.

Computes real road-network distance/duration matrices (Table API) and full
driving route geometries (Route API) using OSRM without paid Google Maps APIs.
Includes an automatic road-factor Haversine fallback when offline or unreachable.
"""

from __future__ import annotations

import logging
from math import asin, cos, radians, sin, sqrt
from typing import Any, Dict, List, Tuple

import requests

from core.config import settings

logger = logging.getLogger("uvicorn")

_ROUTE_CACHE: Dict[str, Dict[str, Any]] = {}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in km between two (lat, lon) coordinates."""
    r = 6371.0
    dlat = radians(float(lat2) - float(lat1))
    dlon = radians(float(lon2) - float(lon1))
    a = sin(dlat / 2) ** 2 + cos(radians(float(lat1))) * cos(radians(float(lat2))) * sin(dlon / 2) ** 2
    return 2.0 * r * asin(sqrt(a))


def _fallback_matrix(coords: List[Tuple[float, float]]) -> Dict[str, Any]:
    n = len(coords)
    distances_m: List[List[int]] = [[0] * n for _ in range(n)]
    durations_s: List[List[int]] = [[0] * n for _ in range(n)]
    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            straight = haversine_km(coords[i][0], coords[i][1], coords[j][0], coords[j][1])
            road_km = straight * 1.25  # Urban road circuity factor
            distances_m[i][j] = int(round(road_km * 1000.0))
            durations_s[i][j] = max(60, int(round((road_km / 32.0) * 3600.0))) if road_km > 0.05 else 0
    return {
        "distances_m": distances_m,
        "durations_s": durations_s,
        "source": "haversine_fallback",
    }


def get_distance_duration_matrix(coords: List[Tuple[float, float]]) -> Dict[str, Any]:
    """
    Query OSRM Table API for NxN road distance (meters) and duration (seconds).
    `coords` is a list of `(lat, lon)` tuples.
    """
    if len(coords) <= 1:
        return {"distances_m": [[0]], "durations_s": [[0]], "source": "trivial"}

    # OSRM expects lon,lat;lon,lat
    coord_str = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in coords)
    url = f"{settings.OSRM_BASE_URL.rstrip('/')}/table/v1/driving/{coord_str}"

    try:
        resp = requests.get(
            url,
            params={"annotations": "distance,duration"},
            timeout=3.5,
        )
        if resp.status_code == 200:
            data = resp.json()
            if data.get("code") == "Ok" and data.get("distances") and data.get("durations"):
                n = len(coords)
                fallback = _fallback_matrix(coords)
                distances_m: List[List[int]] = []
                durations_s: List[List[int]] = []
                for i in range(n):
                    row_d = []
                    row_t = []
                    for j in range(n):
                        d_val = data["distances"][i][j]
                        t_val = data["durations"][i][j]
                        row_d.append(int(round(d_val)) if d_val is not None else fallback["distances_m"][i][j])
                        row_t.append(int(round(t_val)) if t_val is not None else fallback["durations_s"][i][j])
                    distances_m.append(row_d)
                    durations_s.append(row_t)
                return {
                    "distances_m": distances_m,
                    "durations_s": durations_s,
                    "source": "osrm",
                }
    except Exception as exc:
        logger.warning("[OSRM] Table API fallback to Haversine (%s)", exc)

    return _fallback_matrix(coords)


def get_route_geometry(waypoints: List[Tuple[float, float]]) -> Dict[str, Any]:
    """
    Fetch real road polyline geometry, distance_km, duration_min, and legs
    between ordered `(lat, lon)` waypoints via OSRM Route API.
    Returns coordinates formatted as `[lat, lon]` pairs for Leaflet Polylines.
    """
    if len(waypoints) < 2:
        return {
            "distance_km": 0.0,
            "duration_min": 0,
            "coordinates": [[lat, lon] for lat, lon in waypoints],
            "legs": [],
            "source": "trivial",
        }

    key = ";".join(f"{lat:.5f},{lon:.5f}" for lat, lon in waypoints)
    if key in _ROUTE_CACHE:
        return dict(_ROUTE_CACHE[key])

    coord_str = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in waypoints)
    url = f"{settings.OSRM_BASE_URL.rstrip('/')}/route/v1/driving/{coord_str}"

    try:
        resp = requests.get(
            url,
            params={"overview": "simplified", "geometries": "geojson", "steps": "false"},
            timeout=3.5,
        )
        if resp.status_code == 200:
            data = resp.json()
            routes = data.get("routes") or []
            if data.get("code") == "Ok" and routes:
                r = routes[0]
                raw_coords = r.get("geometry", {}).get("coordinates", [])
                # Convert GeoJSON [lon, lat] -> Leaflet [lat, lon]
                leaflet_coords = [[round(pt[1], 6), round(pt[0], 6)] for pt in raw_coords]
                legs = [
                    {
                        "distance_km": round((leg.get("distance", 0.0) / 1000.0), 2),
                        "duration_min": max(1, int(round(leg.get("duration", 0.0) / 60.0))),
                    }
                    for leg in r.get("legs", [])
                ]
                result = {
                    "distance_km": round(float(r.get("distance", 0.0)) / 1000.0, 2),
                    "duration_min": max(1, int(round(float(r.get("duration", 0.0)) / 60.0))),
                    "coordinates": leaflet_coords,
                    "legs": legs,
                    "source": "osrm",
                }
                _ROUTE_CACHE[key] = result
                return dict(result)
    except Exception as exc:
        logger.warning("[OSRM] Route API fallback to straight segments (%s)", exc)

    # Fallback: straight-line polyline segments + road-adjusted distance/time
    total_km = 0.0
    total_min = 0
    legs = []
    for i in range(len(waypoints) - 1):
        seg_km = haversine_km(waypoints[i][0], waypoints[i][1], waypoints[i + 1][0], waypoints[i + 1][1]) * 1.25
        seg_min = max(2, int(round((seg_km / 32.0) * 60.0))) if seg_km > 0.05 else 1
        total_km += seg_km
        total_min += seg_min
        legs.append({"distance_km": round(seg_km, 2), "duration_min": seg_min})

    return {
        "distance_km": round(total_km, 2),
        "duration_min": max(1, total_min),
        "coordinates": [[round(lat, 6), round(lon, 6)] for lat, lon in waypoints],
        "legs": legs,
        "source": "haversine_fallback",
    }
