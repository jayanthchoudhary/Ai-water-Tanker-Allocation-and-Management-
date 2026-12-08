"""
Free OpenStreetMap Nominatim Geocoding & Local Area Coordinate Resolution.

Never relies on paid Google Maps APIs. Resolves addresses and zones to real
(latitude, longitude, area, city, display_name) coordinates using:
1. Exact verified OpenStreetMap coordinates for known residential complexes,
   landmarks, and water depots (e.g. VBHC Vaibhava Chandapura-Anekal Road).
2. Free OpenStreetMap Nominatim geocoding API (countrycodes=in, User-Agent, cache).
3. Known Bangalore & Chennai operational zone coordinates fallback.
"""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional, Tuple

import requests

from core.config import settings

logger = logging.getLogger("uvicorn")

# Specific complexes / landmarks (higher priority than broad zone names)
KNOWN_LANDMARK_COORDS: Dict[str, Dict[str, Any]] = {
    "vbhc palmhaven": {
        "lat": 12.882932,
        "lon": 77.474043,
        "area": "Kengeri / Doddabele",
        "city": "Bangalore",
        "display_name": "VBHC Palmhaven, Doddabele, Bengaluru",
    },
    "vbhc haven of joy": {
        "lat": 12.883026,
        "lon": 77.473019,
        "area": "Kengeri / Doddabele",
        "city": "Bangalore",
        "display_name": "VBHC Haven of Joy, Doddabele, Bengaluru",
    },
    "vbhc serene town": {
        "lat": 12.883026,
        "lon": 77.473019,
        "area": "Kengeri / Doddabele",
        "city": "Bangalore",
        "display_name": "VBHC Serene Town, Doddabele, Bengaluru",
    },
    "vbhc vaibhava": {
        "lat": 12.757051,
        "lon": 77.702466,
        "area": "Chandapura / Anekal",
        "city": "Bangalore",
        "display_name": "VBHC Vaibhava, Byagadadenahalli, Chandapura-Anekal Rd, Bengaluru",
    },
    "vbhc vabhiava": {
        "lat": 12.757051,
        "lon": 77.702466,
        "area": "Chandapura / Anekal",
        "city": "Bangalore",
        "display_name": "VBHC Vaibhava, Byagadadenahalli, Chandapura-Anekal Rd, Bengaluru",
    },
    "vbhc vaibhav": {
        "lat": 12.757051,
        "lon": 77.702466,
        "area": "Chandapura / Anekal",
        "city": "Bangalore",
        "display_name": "VBHC Vaibhava, Byagadadenahalli, Chandapura-Anekal Rd, Bengaluru",
    },
    "vbhc": {
        "lat": 12.757051,
        "lon": 77.702466,
        "area": "Chandapura / Anekal",
        "city": "Bangalore",
        "display_name": "VBHC Vaibhava, Byagadadenahalli, Chandapura-Anekal Rd, Bengaluru",
    },
}

# Real geographic coordinates for operational zones & depots
KNOWN_AREA_COORDS: Dict[str, Dict[str, Any]] = {
    # Bangalore Hubs & Zones
    "chandapura": {"lat": 12.800904, "lon": 77.711491, "area": "Chandapura", "city": "Bangalore"},
    "chandapur": {"lat": 12.800904, "lon": 77.711491, "area": "Chandapura", "city": "Bangalore"},
    "anekal": {"lat": 12.710900, "lon": 77.695600, "area": "Anekal Road", "city": "Bangalore"},
    "attibele": {"lat": 12.777900, "lon": 77.770500, "area": "Attibele", "city": "Bangalore"},
    "electronic city": {"lat": 12.845200, "lon": 77.660200, "area": "Electronic City", "city": "Bangalore"},
    "electronic-city": {"lat": 12.845200, "lon": 77.660200, "area": "Electronic City", "city": "Bangalore"},
    "ecity": {"lat": 12.845200, "lon": 77.660200, "area": "Electronic City", "city": "Bangalore"},
    "whitefield": {"lat": 12.969800, "lon": 77.750000, "area": "Whitefield", "city": "Bangalore"},
    "itpl": {"lat": 12.985500, "lon": 77.736600, "area": "Whitefield", "city": "Bangalore"},
    "koramangala": {"lat": 12.935200, "lon": 77.624500, "area": "Koramangala", "city": "Bangalore"},
    "hsr layout": {"lat": 12.912100, "lon": 77.644600, "area": "HSR Layout", "city": "Bangalore"},
    "hsr": {"lat": 12.912100, "lon": 77.644600, "area": "HSR Layout", "city": "Bangalore"},
    "sarjapur": {"lat": 12.910500, "lon": 77.685000, "area": "Sarjapur Road", "city": "Bangalore"},
    "bellandur": {"lat": 12.926000, "lon": 77.676200, "area": "Bellandur", "city": "Bangalore"},
    "btm layout": {"lat": 12.916600, "lon": 77.610100, "area": "BTM Layout", "city": "Bangalore"},
    "btm": {"lat": 12.916600, "lon": 77.610100, "area": "BTM Layout", "city": "Bangalore"},
    "marathahalli": {"lat": 12.959100, "lon": 77.697400, "area": "Marathahalli", "city": "Bangalore"},
    "jayanagar": {"lat": 12.930800, "lon": 77.583800, "area": "Jayanagar", "city": "Bangalore"},
    "jp nagar": {"lat": 12.906300, "lon": 77.585700, "area": "JP Nagar", "city": "Bangalore"},
    "hebbal": {"lat": 13.035800, "lon": 77.597000, "area": "Hebbal", "city": "Bangalore"},
    "yelahanka": {"lat": 13.100700, "lon": 77.596300, "area": "Yelahanka", "city": "Bangalore"},
    "bangalore": {"lat": 12.971600, "lon": 77.594600, "area": "Bangalore Central", "city": "Bangalore"},
    "banglore": {"lat": 12.971600, "lon": 77.594600, "area": "Bangalore Central", "city": "Bangalore"},
    "bengaluru": {"lat": 12.971600, "lon": 77.594600, "area": "Bangalore Central", "city": "Bangalore"},
    # Chennai Hubs & Zones
    "anna salai": {"lat": 13.075800, "lon": 80.270100, "area": "Anna Salai", "city": "Chennai"},
    "t. nagar": {"lat": 13.039900, "lon": 80.233600, "area": "T. Nagar", "city": "Chennai"},
    "t nagar": {"lat": 13.039900, "lon": 80.233600, "area": "T. Nagar", "city": "Chennai"},
    "velachery": {"lat": 12.978900, "lon": 80.220200, "area": "Velachery", "city": "Chennai"},
    "porur": {"lat": 13.036400, "lon": 80.157800, "area": "Porur", "city": "Chennai"},
    "sholinganallur": {"lat": 12.899000, "lon": 80.228000, "area": "Sholinganallur", "city": "Chennai"},
    "tambaram": {"lat": 12.922700, "lon": 80.127400, "area": "Tambaram", "city": "Chennai"},
    "omr": {"lat": 12.936900, "lon": 80.236700, "area": "OMR", "city": "Chennai"},
    "chennai": {"lat": 13.082700, "lon": 80.270700, "area": "Chennai Central", "city": "Chennai"},
}

_GEOCODE_CACHE: Dict[str, Dict[str, Any]] = {}
_NOMINATIM_SEARCH_CACHE: Dict[str, List[Dict[str, Any]]] = {}


def _normalize_common_typos(text: str) -> str:
    s = re.sub(r"\bbanglore\b", "bangalore", text, flags=re.IGNORECASE)
    s = re.sub(r"\bvabhiava\b", "vaibhava", s, flags=re.IGNORECASE)
    s = re.sub(r"\bvaibhav\b", "vaibhava", s, flags=re.IGNORECASE)
    s = re.sub(r"\bchandapur\b", "chandapura", s, flags=re.IGNORECASE)
    return s


def match_known_landmark(text: str) -> Optional[Dict[str, Any]]:
    """Match specific residential complexes/landmarks before broad zone keywords."""
    if not text:
        return None
    lower = text.lower()
    for key in sorted(KNOWN_LANDMARK_COORDS.keys(), key=len, reverse=True):
        if key in lower:
            return dict(KNOWN_LANDMARK_COORDS[key])
    return None


def match_known_area(text: str) -> Optional[Dict[str, Any]]:
    """Match an address or zone string against known landmarks first, then areas."""
    if not text:
        return None
    landmark = match_known_landmark(text)
    if landmark:
        return landmark

    lower = text.lower()
    ordered_keys = sorted(
        KNOWN_AREA_COORDS.keys(),
        key=lambda k: (k in ("bangalore", "banglore", "bengaluru", "chennai"), -len(k)),
    )
    for key in ordered_keys:
        if key in lower:
            return dict(KNOWN_AREA_COORDS[key])
    return None


def _build_progressive_queries(clean_address: str) -> List[str]:
    """Generate cleaned progressive fallback queries for noisy street addresses."""
    normalized_q = _normalize_common_typos(clean_address).strip()
    if not normalized_q:
        return []

    candidates: List[str] = [normalized_q]

    stripped_unit = re.sub(
        r"^(?:no\.?|flat|plot|door|house|building|tower|apt|apartment)\s*#?[a-z0-9\-/]*(?:\s+|,\s*)",
        "",
        normalized_q,
        flags=re.IGNORECASE,
    ).strip(" ,")
    if stripped_unit and stripped_unit not in candidates:
        candidates.append(stripped_unit)

    parts = [p.strip() for p in normalized_q.split(",") if p.strip()]
    if len(parts) >= 3:
        tail_without_first = ", ".join(parts[1:])
        if tail_without_first not in candidates:
            candidates.append(tail_without_first)
    if len(parts) >= 3:
        last_two = ", ".join(parts[-2:])
        if last_two not in candidates:
            candidates.append(last_two)

    # Cap external retries so Nominatim stays fast and respectful of rate limits
    return candidates[:3]


def _query_nominatim(query: str, limit: int = 5) -> List[Dict[str, Any]]:
    cache_key = f"{limit}:{query.lower()}"
    if cache_key in _NOMINATIM_SEARCH_CACHE:
        return list(_NOMINATIM_SEARCH_CACHE[cache_key])

    try:
        resp = requests.get(
            f"{settings.NOMINATIM_BASE_URL.rstrip('/')}/search",
            params={
                "q": query,
                "format": "json",
                "limit": limit,
                "addressdetails": 1,
                "countrycodes": "in",
            },
            headers={"User-Agent": "AI-Water-Tanker-Allocation/1.0"},
            timeout=3.5,
        )
        if resp.status_code == 200:
            items = resp.json() or []
            _NOMINATIM_SEARCH_CACHE[cache_key] = items
            return list(items)
    except Exception as exc:
        logger.debug("[Geocoding] Nominatim query failed for '%s': %s", query, exc)
    return []


def _item_matches_city(item: Dict[str, Any], target_city: str) -> bool:
    dn = (item.get("display_name") or "").lower()
    target = target_city.lower()
    if target == "bangalore":
        return "bangalore" in dn or "bengaluru" in dn or "karnataka" in dn
    if target == "chennai":
        return "chennai" in dn or "tamil nadu" in dn
    return target in dn


def _format_nominatim_item(
    item: Dict[str, Any],
    fallback_label: str,
    known: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    addr_obj = item.get("address", {})
    city = (
        addr_obj.get("city")
        or addr_obj.get("town")
        or addr_obj.get("state_district")
        or (known["city"] if known else "Bangalore")
    )
    area = (
        addr_obj.get("suburb")
        or addr_obj.get("neighbourhood")
        or addr_obj.get("village")
        or addr_obj.get("road")
        or (known["area"] if known else fallback_label.split(",")[0][:80])
    )
    return {
        "lat": round(float(item["lat"]), 6),
        "lon": round(float(item["lon"]), 6),
        "area": area,
        "city": city,
        "display_name": item.get("display_name", fallback_label),
        "geocode_source": "nominatim_osm",
    }


def geocode_address(address: str, use_nominatim: bool = True) -> Dict[str, Any]:
    """
    Resolve an address string into {lat, lon, area, city, display_name, geocode_source}.
    Prioritizes exact verified landmark coordinates (e.g. VBHC Vaibhava), then
    OpenStreetMap Nominatim (with progressive cleanup fallback), then local area catalog.
    """
    clean = (address or "").strip()
    cache_key = clean.lower()
    if cache_key in _GEOCODE_CACHE:
        return dict(_GEOCODE_CACHE[cache_key])

    # 1. Verified landmark exact match (avoids Nominatim ambiguity like VBHC Palmhaven vs Vaibhava)
    landmark = match_known_landmark(clean)
    if landmark:
        res = {**landmark, "geocode_source": "verified_osm_landmark"}
        _GEOCODE_CACHE[cache_key] = res
        return dict(res)

    known = match_known_area(clean)

    # 2. Free OpenStreetMap Nominatim lookup with progressive segment cleanup
    if use_nominatim and clean:
        for query_variant in _build_progressive_queries(clean):
            items = _query_nominatim(query_variant, limit=5)
            if not items:
                continue

            chosen = None
            if known and known.get("city"):
                target_city = known["city"]
                for cand in items:
                    if _item_matches_city(cand, target_city):
                        chosen = cand
                        break
            else:
                chosen = items[0]

            if chosen is not None:
                res = _format_nominatim_item(chosen, clean, known)
                _GEOCODE_CACHE[cache_key] = res
                return dict(res)

    # 3. Local area catalog fallback
    if known:
        res = {
            **known,
            "display_name": f"{known['area']}, {known['city']}",
            "geocode_source": "area_catalog",
        }
        _GEOCODE_CACHE[cache_key] = res
        return dict(res)

    return {
        "lat": 12.9716,
        "lon": 77.5946,
        "area": clean[:80] if clean else "Bangalore",
        "city": "Bangalore",
        "display_name": clean or "Bengaluru, Karnataka",
        "geocode_source": "default_center",
    }


def suggest_addresses(query: str, limit: int = 5, use_nominatim: bool = True) -> List[Dict[str, Any]]:
    """Return deduplicated address suggestions from landmarks, OpenStreetMap, and known hubs."""
    clean = (query or "").strip()
    if len(clean) < 2:
        return []

    tokens = [t.lower() for t in re.split(r"[\s,]+", _normalize_common_typos(clean)) if len(t) >= 2]
    results: List[Dict[str, Any]] = []
    seen_coords = set()
    seen_names = set()

    def _add_candidate(entry: Dict[str, Any], source: str) -> None:
        if len(results) >= limit:
            return
        lat = round(float(entry["lat"]), 6)
        lon = round(float(entry["lon"]), 6)
        name = entry.get("display_name") or f"{entry.get('area', '')}, {entry.get('city', '')}".strip(", ")
        coord_key = (round(lat, 4), round(lon, 4))
        name_key = name.lower()
        if coord_key in seen_coords or name_key in seen_names:
            return
        seen_coords.add(coord_key)
        seen_names.add(name_key)
        results.append({
            "lat": lat,
            "lon": lon,
            "area": entry.get("area", ""),
            "city": entry.get("city", ""),
            "display_name": name,
            "geocode_source": source,
        })

    # 1. Verified landmarks matching query tokens
    for key, val in KNOWN_LANDMARK_COORDS.items():
        hay = f"{key} {val.get('area', '')} {val.get('display_name', '')}".lower()
        if tokens and all(tok in hay for tok in tokens):
            _add_candidate(val, "verified_osm_landmark")

    # 2. Live OpenStreetMap Nominatim matches
    if use_nominatim and len(clean) >= 3 and len(results) < limit:
        for query_variant in _build_progressive_queries(clean):
            items = _query_nominatim(query_variant, limit=limit)
            if items:
                for item in items:
                    _add_candidate(_format_nominatim_item(item, clean), "nominatim_osm")
                break

    # 3. Operational area hubs fallback
    if len(results) < limit:
        for key, val in KNOWN_AREA_COORDS.items():
            hay = f"{key} {val.get('area', '')} {val.get('city', '')}".lower()
            if tokens and all(tok in hay for tok in tokens):
                _add_candidate(
                    {**val, "display_name": f"{val['area']}, {val['city']}"},
                    "area_catalog",
                )

    return results[:limit]


def resolve_tanker_coordinates(tanker, db=None) -> Tuple[float, float]:
    """Resolve current GPS coordinates for a tanker from GPS, location, or zone."""
    if tanker.current_latitude is not None and tanker.current_longitude is not None:
        return float(tanker.current_latitude), float(tanker.current_longitude)

    if tanker.zone:
        matched = match_known_area(tanker.zone)
        if matched:
            return float(matched["lat"]), float(matched["lon"])

    if tanker.current_location_id and db is not None:
        from models.models import Location
        loc = db.query(Location).filter(Location.id == tanker.current_location_id).first()
        if loc and loc.latitude is not None and loc.longitude is not None:
            return float(loc.latitude), float(loc.longitude)

    return 12.8452, 77.6602  # Default hub depot
