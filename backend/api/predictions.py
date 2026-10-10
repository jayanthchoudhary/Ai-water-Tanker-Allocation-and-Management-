from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from core.database import get_db
from core.deps import get_current_user
from models.models import DemandPrediction
from models.user import User

router = APIRouter()


@router.get("/daily")
def daily_predictions(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = db.query(DemandPrediction).order_by(DemandPrediction.prediction_date).all()
    return [
        {
            "date": str(r.prediction_date),
            "area": r.area,
            "predicted": r.predicted_demand_L,
            "actual": r.actual_demand_L,
            "model": r.model_name,
            "version": r.model_version,
            "confidence": float(r.confidence_score) if r.confidence_score else None,
        }
        for r in rows
    ]


@router.get("/area-wise")
def area_wise_predictions(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    from sqlalchemy import func
    rows = (
        db.query(
            DemandPrediction.area,
            func.sum(DemandPrediction.predicted_demand_L).label("predicted"),
            func.sum(DemandPrediction.actual_demand_L).label("actual"),
        )
        .group_by(DemandPrediction.area)
        .all()
    )
    return [{"area": r[0], "predicted": r[1], "actual": r[2]} for r in rows]


@router.post("/generate")
def generate_prediction(
    params: dict = {},
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Placeholder for ML model invocation.
    In production this calls the ml/ module to generate and save predictions.
    """
    return {
        "message": "Prediction generation triggered. Results will appear in /predictions/daily.",
        "status": "queued",
    }
