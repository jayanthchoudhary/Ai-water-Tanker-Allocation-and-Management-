from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from core.config import settings
from core.database import check_db_connection
from api import auth, orders, drivers, tankers, allocations, deliveries, analytics, predictions

app = FastAPI(
    title="AI Water Tanker Allocation API",
    version="1.0.0",
    description="Production REST API for AI-driven tanker allocation and water delivery management",
)

# CORS — allow React/Vite frontend
# CORS — allow React/Vite frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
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


# ── Health ──────────────────────────────────────────────────────────────────
@app.get("/health", tags=["System"])
def health():
    db_ok = check_db_connection()
    return {
        "status": "healthy" if db_ok else "degraded",
        "database": "connected" if db_ok else "unreachable",
        "version": "1.0.0",
    }


@app.get("/", tags=["System"])
def root():
    return {"message": "AI Water Tanker Allocation API", "docs": "/docs"}
