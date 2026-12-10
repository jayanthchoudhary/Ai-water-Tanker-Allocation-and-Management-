from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from core.config import settings
from core.database import check_db_connection, DB_TYPE
from core.init_db import init_db
from api import auth, orders, drivers, tankers, allocations, deliveries, analytics, predictions, operators

app = FastAPI(
    title="AI Water Tanker Allocation API",
    version="1.0.0",
    description="Production REST API for AI-driven tanker allocation and water delivery management",
)

@app.on_event("startup")
def on_startup():
    init_db()
    try:
        from ml.train_models import BEST_MODEL_PATH
        if BEST_MODEL_PATH.exists():
            from ml.predictor import ensure_model_ready, get_daily_and_weekly_series
            ensure_model_ready(force_retrain=False)
            get_daily_and_weekly_series(horizon_days=7)
    except Exception as exc:
        print(f"[Startup] ML warm-up skipped: {exc}")

# CORS — allow React/Vite frontend (local + Vercel deployments)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        settings.FRONTEND_ORIGIN,
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
# ── Routes ─────────────────────────────────────────────────────────────────
app.include_router(auth.router,        prefix="/api/auth",        tags=["Auth"])
app.include_router(orders.router,      prefix="/api/orders",      tags=["Orders"])
app.include_router(drivers.router,     prefix="/api/drivers",     tags=["Drivers"])
app.include_router(tankers.router,     prefix="/api/tankers",     tags=["Tankers"])
app.include_router(allocations.router, prefix="/api/allocations", tags=["Allocations"])
app.include_router(deliveries.router,  prefix="/api/deliveries",  tags=["Deliveries"])
app.include_router(analytics.router,   prefix="/api/analytics",   tags=["Analytics"])
app.include_router(predictions.router, prefix="/api/predictions", tags=["Predictions"])
app.include_router(operators.router,   prefix="/api/operators",   tags=["Operators"])


# ── Health ──────────────────────────────────────────────────────────────────
@app.get("/health", tags=["System"])
@app.get("/api/health", tags=["System"])
def health():
    db_ok = check_db_connection()
    return {
        "status": "healthy" if db_ok else "degraded",
        "database": f"connected ({DB_TYPE})" if db_ok else "unreachable",
        "engine": DB_TYPE,
        "version": "1.0.0",
    }


@app.get("/", tags=["System"])
def root():
    return {"message": "AI Water Tanker Allocation API", "docs": "/docs"}
