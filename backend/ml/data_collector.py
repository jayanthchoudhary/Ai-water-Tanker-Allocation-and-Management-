"""
Historical Water-Demand Data Collector.

Downloads the last 1 year of real water-demand sensor measurements from the
SOWEKI Water Demand Dataset on Zenodo (CC BY 4.0, DOI: 10.5281/zenodo.19627517).
If external sources are unreachable and no cached external data exists, falls
back to querying historical water orders from the configured MySQL database.
Never fabricates synthetic historical demand data.
"""

from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
import requests
from sqlalchemy import text

logger = logging.getLogger("uvicorn")

ZENODO_RECORD_ID = "19627517"
ZENODO_API_URL = f"https://zenodo.org/api/records/{ZENODO_RECORD_ID}"
ZENODO_DOI = "10.5281/zenodo.19627517"

ML_DIR = Path(__file__).resolve().parent
DATA_DIR = ML_DIR / "data"
RAW_DIR = DATA_DIR / "raw" / "soweki"
PROCESSED_DIR = DATA_DIR / "processed"
METADATA_PATH = RAW_DIR / "source_metadata.json"


def _ensure_dirs() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)


def _zone_label_from_filename(filename: str) -> str:
    clean_name = filename[:-3] if filename.endswith(".gz") else filename
    stem = Path(clean_name).stem  # e.g. soweki_wdd_1
    parts = stem.split("_")
    idx = parts[-1] if parts and parts[-1].isdigit() else stem
    return f"Reservoir Zone {idx}"


def download_soweki_dataset(
    force_refresh: bool = False,
    lookback_days: int = 365,
    timeout: int = 30,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Download all available SOWEKI reservoir CSVs from Zenodo (or read cached raw
    CSVs if already downloaded) and keep the latest `lookback_days` (1 year) of data.
    """
    _ensure_dirs()

    cached_csvs = sorted(list(RAW_DIR.glob("soweki_wdd_*.csv")) + list(RAW_DIR.glob("soweki_wdd_*.csv.gz")))
    downloaded_files: List[Dict[str, Any]] = []
    used_cache = False

    if cached_csvs and not force_refresh:
        logger.info("[ML DataCollector] Loading %d cached SOWEKI CSVs from %s", len(cached_csvs), RAW_DIR)
        used_cache = True
    else:
        logger.info("[ML DataCollector] Querying Zenodo record %s (%s)", ZENODO_RECORD_ID, ZENODO_API_URL)
        resp = requests.get(ZENODO_API_URL, timeout=timeout)
        resp.raise_for_status()
        record = resp.json()
        files = [f for f in record.get("files", []) if f.get("key", "").endswith(".csv")]
        if not files:
            raise RuntimeError("Zenodo record contained no CSV files.")

        files.sort(key=lambda f: int(Path(f["key"]).stem.split("_")[-1]) if Path(f["key"]).stem.split("_")[-1].isdigit() else 999)

        for fmeta in files:
            fname = fmeta["key"]
            url = fmeta["links"]["self"]
            dest = RAW_DIR / fname
            logger.info("[ML DataCollector] Downloading %s (%s bytes)...", fname, fmeta.get("size"))
            f_resp = requests.get(url, timeout=max(timeout, 60))
            f_resp.raise_for_status()
            dest.write_bytes(f_resp.content)
            downloaded_files.append({
                "filename": fname,
                "url": url,
                "size_bytes": len(f_resp.content),
            })

        cached_csvs = sorted(list(RAW_DIR.glob("soweki_wdd_*.csv")) + list(RAW_DIR.glob("soweki_wdd_*.csv.gz")))

    frames: List[pd.DataFrame] = []
    for csv_path in cached_csvs:
        df = pd.read_csv(csv_path, compression="infer")
        if "timestamp" not in df.columns or "value" not in df.columns:
            logger.warning("[ML DataCollector] Skipping unexpected CSV schema in %s", csv_path.name)
            continue
        df["zone"] = _zone_label_from_filename(csv_path.name)
        df["source_file"] = csv_path.name
        frames.append(df)

    if not frames:
        raise RuntimeError("No valid SOWEKI water demand CSV files could be parsed.")

    raw_df = pd.concat(frames, ignore_index=True)
    raw_df["timestamp"] = pd.to_datetime(raw_df["timestamp"], utc=True, errors="coerce")
    raw_df["value"] = pd.to_numeric(raw_df["value"], errors="coerce")

    total_raw_rows = len(raw_df)
    max_ts = raw_df["timestamp"].max()
    if pd.isna(max_ts):
        raise RuntimeError("Parsed SOWEKI timestamps are all invalid.")

    # Restrict strictly to the last 1 year (lookback_days) available in the dataset
    cutoff_ts = max_ts - pd.Timedelta(days=lookback_days)
    last_year_df = raw_df[raw_df["timestamp"] >= cutoff_ts].copy()
    last_year_df = last_year_df.sort_values(["zone", "timestamp"]).reset_index(drop=True)

    meta: Dict[str, Any] = {
        "source_type": "external_soweki_zenodo",
        "dataset_name": "SOWEKI Water Demand Dataset",
        "provider": "DFKI / Federal Ministry of Research, Technology and Space (Germany)",
        "license": "CC BY 4.0",
        "doi": ZENODO_DOI,
        "api_url": ZENODO_API_URL,
        "downloaded_at_utc": datetime.now(timezone.utc).isoformat(),
        "used_local_cache": used_cache,
        "lookback_days": lookback_days,
        "full_dataset_rows": int(total_raw_rows),
        "last_year_rows": int(len(last_year_df)),
        "zones_count": int(last_year_df["zone"].nunique()),
        "zones": sorted(last_year_df["zone"].unique().tolist()),
        "date_start_utc": str(last_year_df["timestamp"].min().date()),
        "date_end_utc": str(last_year_df["timestamp"].max().date()),
        "raw_unit": "m3/h (15-min interval outflow)",
        "files": downloaded_files if downloaded_files else [{"filename": p.name, "size_bytes": p.stat().st_size} for p in cached_csvs],
    }
    METADATA_PATH.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return last_year_df, meta


def load_mysql_historical_orders(lookback_days: int = 365) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Fallback collector: read historical water orders directly from MySQL
    (`orders` joined with `locations`), returning real order records without
    fabricating any synthetic rows.
    """
    # Import lazily so standalone script usage resolves backend/core properly
    from core.database import DB_TYPE, engine

    cutoff = datetime.utcnow() - timedelta(days=lookback_days)
    query = text("""
        SELECT
            o.id AS order_id,
            COALESCE(o.requested_datetime, o.created_at) AS timestamp,
            o.quantity_litres,
            o.status,
            o.is_emergency,
            COALESCE(o.zone, l.area, 'Unknown Area') AS zone,
            COALESCE(l.city, 'Unknown') AS city
        FROM orders o
        LEFT JOIN locations l ON l.id = o.delivery_location_id
        WHERE o.status NOT IN ('cancelled', 'failed')
          AND COALESCE(o.requested_datetime, o.created_at) >= :cutoff
        ORDER BY timestamp ASC
    """)

    with engine.connect() as conn:
        rows = conn.execute(query, {"cutoff": cutoff}).fetchall()
        if not rows:
            # Query all non-cancelled historical orders if last 365d filter yields 0
            all_query = text("""
                SELECT
                    o.id AS order_id,
                    COALESCE(o.requested_datetime, o.created_at) AS timestamp,
                    o.quantity_litres,
                    o.status,
                    o.is_emergency,
                    COALESCE(o.zone, l.area, 'Unknown Area') AS zone,
                    COALESCE(l.city, 'Unknown') AS city
                FROM orders o
                LEFT JOIN locations l ON l.id = o.delivery_location_id
                WHERE o.status NOT IN ('cancelled', 'failed')
                ORDER BY timestamp ASC
            """)
            rows = conn.execute(all_query).fetchall()

    if not rows:
        raise RuntimeError(
            f"External demand data unavailable and {DB_TYPE} orders table has 0 usable historical records."
        )

    df = pd.DataFrame([dict(r._mapping) for r in rows])
    df["timestamp"] = pd.to_datetime(df["timestamp"], utc=True, errors="coerce")
    df["value_litres"] = pd.to_numeric(df["quantity_litres"], errors="coerce")

    meta: Dict[str, Any] = {
        "source_type": "mysql_historical_orders",
        "dataset_name": f"{DB_TYPE} Historical Orders",
        "provider": "Internal Operational Database",
        "downloaded_at_utc": datetime.now(timezone.utc).isoformat(),
        "lookback_days": lookback_days,
        "last_year_rows": int(len(df)),
        "zones_count": int(df["zone"].nunique()),
        "zones": sorted(df["zone"].dropna().unique().tolist()),
        "date_start_utc": str(df["timestamp"].min().date()),
        "date_end_utc": str(df["timestamp"].max().date()),
        "raw_unit": "Litres per order",
    }
    return df, meta


def collect_demand_data(
    force_refresh: bool = False,
    lookback_days: int = 365,
    prefer_external: bool = True,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Collect up to 1 year of real historical water-demand data.
    Tries reliable external open data (SOWEKI / Zenodo) first; if unavailable,
    falls back to MySQL historical orders.
    """
    if prefer_external:
        try:
            return download_soweki_dataset(
                force_refresh=force_refresh,
                lookback_days=lookback_days,
            )
        except Exception as exc:
            logger.warning(
                "[ML DataCollector] External download unavailable (%s). Falling back to MySQL historical orders.",
                exc,
            )
    return load_mysql_historical_orders(lookback_days=lookback_days)
