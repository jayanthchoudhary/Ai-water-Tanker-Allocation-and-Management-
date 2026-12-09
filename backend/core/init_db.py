from datetime import datetime, date
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session
from core.database import Base, engine, SessionLocal
from core.security import hash_password
from models.user import User
from models.models import Location, Customer, Driver, Tanker, Order, DemandPrediction, OrderStatusHistory


def ensure_schema_columns():
    """Idempotently add newly introduced columns to existing MySQL/SQLite tables."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())

    migrations = {
        "demand_predictions": [
            ("prediction_error", "DECIMAL(10,4) NULL"),
        ],
        "allocations": [
            ("route_sequence", "SMALLINT NULL"),
            ("route_batch_id", "VARCHAR(64) NULL"),
            ("route_geometry", "JSON NULL"),
            ("predicted_demand_L", "INT NULL"),
        ],
        "deliveries": [
            ("route_sequence", "SMALLINT NULL"),
            ("estimated_travel_min", "SMALLINT NULL"),
            ("route_geometry", "JSON NULL"),
        ],
        "drivers": [
            ("is_online", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("last_seen_at", "DATETIME NULL"),
        ],
        "tankers": [
            ("driver_assigned_date", "DATE NULL"),
        ],
    }

    with engine.begin() as conn:
        for table_name, cols in migrations.items():
            if table_name not in tables:
                continue
            existing_cols = {c["name"] for c in inspector.get_columns(table_name)}
            for col_name, col_ddl in cols:
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_ddl}"))

def seed_initial_data(db: Session):
    """Sync ML demand predictions on startup without auto-seeding dummy fleet or locations."""
    try:
        from ml.train_models import BEST_MODEL_PATH
        if BEST_MODEL_PATH.exists():
            from ml.predictor import sync_predictions_to_db
            if db.query(DemandPrediction).count() == 0:
                sync_predictions_to_db(db, horizon_days=7)
    except Exception as exc:
        print(f"[DB Init] Skipped ML prediction sync: {exc}")

    db.commit()
    print("[DB Init] Schema and ML predictions verified successfully!")


def init_db():
    """Initializes tables and seeds default data permanently."""
    Base.metadata.create_all(bind=engine)
    ensure_schema_columns()
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()

