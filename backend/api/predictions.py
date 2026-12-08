from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from core.database import get_db
from core.deps import get_current_user, require_admin
from ml.predictor import (
    ensure_model_ready,
    get_daily_and_weekly_series,
    get_model_overview,
    sync_predictions_to_db,
)
from models.models import DemandPrediction, Location, Order
from models.user import User

router = APIRouter()


class GeneratePredictionRequest(BaseModel):
    horizon_days: int = 30
    retrain: bool = False
    force_refresh_data: bool = False


@router.get("/overview")
def prediction_overview(
    zone: Optional[str] = Query(None),
    horizon_days: int = Query(30, ge=1, le=30),
    month: Optional[str] = Query(None, description="Target month YYYY-MM (defaults to next calendar month)"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Return complete ML demand forecasting overview:
    - Model comparison metrics (Linear Regression, Random Forest, XGBoost: MAE, RMSE, R2)
    - Selected best model metadata, feature importance, cleaning & source provenance
    - Real held-out test actual vs predicted daily/weekly/monthly series + calendar month forecast
    - Real MySQL historical order demand by area
    """
    overview = get_model_overview()
    series = get_daily_and_weekly_series(zone=zone, horizon_days=horizon_days, target_month=month)

    # Real MySQL operational order demand aggregated by zone/area
    order_rows = (
        db.query(
            func.coalesce(Order.zone, Location.area, "Unassigned").label("area"),
            func.count(Order.id).label("order_count"),
            func.coalesce(func.sum(Order.quantity_litres), 0).label("requested_litres"),
        )
        .outerjoin(Location, Location.id == Order.delivery_location_id)
        .filter(Order.status.notin_(["cancelled", "failed"]))
        .group_by(func.coalesce(Order.zone, Location.area, "Unassigned"))
        .all()
    )
    mysql_orders_demand = [
        {
            "area": r.area,
            "orders": int(r.order_count),
            "requested_litres": int(r.requested_litres or 0),
        }
        for r in order_rows
    ]

    stored_count = db.query(func.count(DemandPrediction.id)).scalar() or 0

    return {
        "model_info": overview,
        "series": series,
        "mysql_orders_demand": mysql_orders_demand,
        "stored_db_predictions": int(stored_count),
    }


@router.get("/daily")
def daily_predictions(
    zone: Optional[str] = Query(None),
    horizon_days: int = Query(7, ge=1, le=30),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    series = get_daily_and_weekly_series(zone=zone, horizon_days=horizon_days)
    return series["daily"]


@router.get("/weekly")
def weekly_predictions(
    zone: Optional[str] = Query(None),
    horizon_days: int = Query(7, ge=1, le=30),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    series = get_daily_and_weekly_series(zone=zone, horizon_days=horizon_days)
    return series["weekly"]


@router.get("/monthly")
def monthly_predictions(
    zone: Optional[str] = Query(None),
    month: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    series = get_daily_and_weekly_series(zone=zone, horizon_days=30, target_month=month)
    return series["monthly"]


@router.get("/area-wise")
def area_wise_predictions(
    horizon_days: int = Query(7, ge=1, le=30),
    month: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    series = get_daily_and_weekly_series(horizon_days=horizon_days, target_month=month)
    return series["area_wise"]


@router.get("/stored")
def stored_db_predictions(
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Read persisted predictions directly from MySQL `demand_predictions`."""
    rows = (
        db.query(DemandPrediction)
        .order_by(DemandPrediction.prediction_date.desc(), DemandPrediction.area.asc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": r.id,
            "area": r.area,
            "city": r.city,
            "date": str(r.prediction_date),
            "predicted_demand_L": r.predicted_demand_L,
            "actual_demand_L": r.actual_demand_L,
            "prediction_error": float(r.prediction_error) if r.prediction_error is not None else None,
            "model": r.model_name,
            "version": r.model_version,
            "confidence": float(r.confidence_score) if r.confidence_score is not None else None,
        }
        for r in rows
    ]


@router.post("/generate")
def generate_prediction(
    payload: GeneratePredictionRequest = GeneratePredictionRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Invoke the saved trained ML model (or retrain if requested) to generate
    forward water-demand predictions and persist them to MySQL `demand_predictions`.
    """
    if payload.retrain:
        from ml.train_models import train_and_evaluate
        train_and_evaluate(
            force_refresh_data=payload.force_refresh_data,
            prefer_external=True,
        )
        ensure_model_ready(force_retrain=True)

    horizon = max(1, min(30, payload.horizon_days))
    sync_result = sync_predictions_to_db(db, horizon_days=horizon)
    overview = get_model_overview()
    series = get_daily_and_weekly_series(horizon_days=horizon)

    return {
        "status": "completed",
        "message": (
            f"Generated {horizon}-day demand forecast using {sync_result['model_name']} "
            f"(v{sync_result['model_version']}) and persisted {sync_result['records_saved']} records to database."
        ),
        "sync": sync_result,
        "model_info": overview,
        "series": series,
    }


@router.post("/retrain")
def retrain_models(
    force_refresh_data: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Admin endpoint to re-collect data, retrain all 3 models, select best, and sync DB."""
    from ml.train_models import train_and_evaluate
    metadata = train_and_evaluate(
        force_refresh_data=force_refresh_data,
        prefer_external=True,
    )
    ensure_model_ready(force_retrain=True)
    sync_result = sync_predictions_to_db(db, horizon_days=7)
    return {
        "status": "retrained",
        "selected_model": metadata["selected_model"],
        "model_comparison": metadata["model_comparison"],
        "sync": sync_result,
    }
