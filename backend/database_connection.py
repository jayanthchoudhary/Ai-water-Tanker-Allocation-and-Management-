# =============================================================================
# AI Water Tanker Allocation & Management System
# FastAPI + SQLAlchemy → MySQL 8 Connection Setup
# =============================================================================

# ──────────────────────────────────────────────
# Install dependencies
# pip install fastapi uvicorn sqlalchemy pymysql python-dotenv cryptography
# ──────────────────────────────────────────────

# .env (never commit to git)
# DB_HOST=localhost
# DB_PORT=3306
# DB_NAME=water_tanker_db
# DB_USER=tanker_user
# DB_PASS=StrongPass@123
# DB_POOL_SIZE=10
# DB_MAX_OVERFLOW=20
# SECRET_KEY=your-jwt-secret-key

# ─────────────────────────────────────────────────────────────────────────────
# FILE: backend/core/config.py
# ─────────────────────────────────────────────────────────────────────────────
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DB_HOST: str = "localhost"
    DB_PORT: int = 3306
    DB_NAME: str = "water_tanker_db"
    DB_USER: str = "tanker_user"
    DB_PASS: str = ""
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20
    SECRET_KEY: str = "change-me"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    @property
    def DATABASE_URL(self) -> str:
        # pymysql is pure-Python, no native driver needed
        return (
            f"mysql+pymysql://{self.DB_USER}:{self.DB_PASS}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
            f"?charset=utf8mb4"
        )

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()


# ─────────────────────────────────────────────────────────────────────────────
# FILE: backend/core/database.py
# ─────────────────────────────────────────────────────────────────────────────
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, declarative_base
from backend.core.config import settings

engine = create_engine(
    settings.DATABASE_URL,
    pool_size=settings.DB_POOL_SIZE,       # persistent connections in pool
    max_overflow=settings.DB_MAX_OVERFLOW, # extra connections allowed above pool_size
    pool_pre_ping=True,                    # test connection before use (catches stale sockets)
    pool_recycle=3600,                     # recycle connections every 1 hour
    echo=False,                            # set True for SQL debug logging
    connect_args={
        "connect_timeout": 10,
        "read_timeout":    30,
        "write_timeout":   30,
    },
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    """
    FastAPI dependency — yields a DB session and guarantees it is closed
    after the request (even on exception).

    Usage in a route:
        @router.get("/orders")
        def list_orders(db: Session = Depends(get_db)):
            return db.query(Order).all()
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def check_db_connection() -> bool:
    """Health-check helper — returns True if DB is reachable."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


# ─────────────────────────────────────────────────────────────────────────────
# FILE: backend/models/user.py  (example SQLAlchemy ORM model)
# ─────────────────────────────────────────────────────────────────────────────
from datetime import datetime
from sqlalchemy import Column, Integer, String, Enum, DateTime
from backend.core.database import Base


class User(Base):
    __tablename__ = "users"

    id            = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name          = Column(String(120), nullable=False)
    email         = Column(String(191), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role          = Column(Enum("admin", "customer", "driver"), nullable=False)
    phone         = Column(String(20), nullable=True)
    status        = Column(Enum("active", "inactive", "suspended"), default="active")
    created_at    = Column(DateTime, default=datetime.utcnow)
    updated_at    = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# ─────────────────────────────────────────────────────────────────────────────
# FILE: backend/models/order.py  (example SQLAlchemy ORM model)
# ─────────────────────────────────────────────────────────────────────────────
from sqlalchemy import Column, Integer, String, Enum, DateTime, Text, Boolean
from sqlalchemy.orm import relationship
from backend.core.database import Base


class Order(Base):
    __tablename__ = "orders"

    id                   = Column(Integer, primary_key=True, autoincrement=True)
    customer_id          = Column(Integer, nullable=False, index=True)
    delivery_location_id = Column(Integer, nullable=False)
    quantity_litres      = Column(Integer, nullable=False)
    purpose              = Column(Enum("residential", "commercial", "agricultural", "industrial", "emergency"), default="residential")
    priority             = Column(Enum("low", "normal", "high", "critical"), default="normal")
    is_emergency         = Column(Boolean, default=False)
    requested_datetime   = Column(DateTime, nullable=False)
    scheduled_datetime   = Column(DateTime, nullable=True)
    status               = Column(Enum("pending", "confirmed", "allocated", "in_transit", "delivered", "cancelled", "failed"), default="pending")
    special_notes        = Column(Text, nullable=True)
    cancellation_reason  = Column(String(255), nullable=True)
    created_at           = Column(DateTime, default=datetime.utcnow)
    updated_at           = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# ─────────────────────────────────────────────────────────────────────────────
# FILE: backend/main.py
# ─────────────────────────────────────────────────────────────────────────────
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.core.database import check_db_connection

app = FastAPI(
    title="AI Water Tanker Allocation API",
    version="1.0.0",
    description="REST API for AI-driven tanker allocation and water delivery management",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],   # React/Vite dev server
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["System"])
def health_check():
    db_ok = check_db_connection()
    return {
        "status": "healthy" if db_ok else "degraded",
        "database": "connected" if db_ok else "unreachable",
    }


# Register routers (add as you build them)
# from backend.api.v1 import orders, drivers, tankers, allocations, predictions
# app.include_router(orders.router,      prefix="/api/v1/orders",      tags=["Orders"])
# app.include_router(drivers.router,     prefix="/api/v1/drivers",     tags=["Drivers"])
# app.include_router(tankers.router,     prefix="/api/v1/tankers",     tags=["Tankers"])
# app.include_router(allocations.router, prefix="/api/v1/allocations", tags=["Allocations"])
# app.include_router(predictions.router, prefix="/api/v1/predictions", tags=["AI Predictions"])


# ─────────────────────────────────────────────────────────────────────────────
# Run locally:  uvicorn backend.main:app --reload --port 8000
# Swagger UI:   http://localhost:8000/docs
# ReDoc:        http://localhost:8000/redoc
# ─────────────────────────────────────────────────────────────────────────────
