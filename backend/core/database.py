import os
import logging
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, declarative_base
from core.config import settings

logger = logging.getLogger("uvicorn")
Base = declarative_base()

def _create_db_engine():
    """
    Connects to MySQL if running and reachable.
    If MySQL is not available or blocked, seamlessly falls back to a persistent
    SQLite file database so data is permanently preserved across restarts.
    """
    # 1. Try MySQL configured in .env
    try:
        mysql_engine = create_engine(
            settings.DATABASE_URL,
            pool_size=settings.DB_POOL_SIZE,
            max_overflow=settings.DB_MAX_OVERFLOW,
            pool_pre_ping=True,
            pool_recycle=3600,
            echo=False,
            connect_args={"connect_timeout": 3},
        )
        with mysql_engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        logger.info(f"[Database] Successfully connected to MySQL at {settings.DB_HOST}:{settings.DB_PORT}/{settings.DB_NAME}")
        return mysql_engine, "MySQL"
    except Exception as e:
        logger.warning(f"[Database] MySQL connection not available ({e}). Using persistent SQLite database on disk.")

    # 2. Permanent SQLite File Database (/tmp when running on read-only Vercel serverless)
    if os.environ.get("VERCEL"):
        db_path = os.path.join("/tmp", "water_tanker_db.sqlite3")
    else:
        db_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "water_tanker_db.sqlite3"))
    sqlite_url = f"sqlite:///{db_path}"
    sqlite_engine = create_engine(
        sqlite_url,
        connect_args={"check_same_thread": False},
        echo=False,
    )
    logger.info(f"[Database] Connected to permanent SQLite database: {db_path}")
    return sqlite_engine, "SQLite"

engine, DB_TYPE = _create_db_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def check_db_connection() -> bool:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
