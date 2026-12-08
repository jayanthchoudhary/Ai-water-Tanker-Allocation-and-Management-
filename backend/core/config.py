import os
from pydantic_settings import BaseSettings

# Single master .env path at the project root
_CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))  # backend/core
_BACKEND_DIR = os.path.dirname(_CURRENT_DIR)               # backend
_ROOT_DIR = os.path.dirname(_BACKEND_DIR)                  # project root
_ROOT_ENV = os.path.join(_ROOT_DIR, ".env")

class Settings(BaseSettings):
    # Application & Environment
    ENVIRONMENT: str = "development"
    PROJECT_NAME: str = "AI Water Tanker Allocation and Management"
    API_PORT: int = 8000
    FRONTEND_ORIGIN: str = "http://localhost:5173"

    # Database Settings
    DB_HOST: str = "localhost"
    DB_PORT: int = 3306
    DB_NAME: str = "water_tanker_db"
    DB_USER: str = "root"
    DB_PASS: str = "Jayanth123"
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20

    # Security & Secret Keys
    SECRET_KEY: str = "water-tanker-super-secret-jwt-key-2026"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440
    ADMIN_SECRET_KEY: str = "WATER_ADMIN_2026"

    # AI & ML Model Integrations
    GEMINI_API_KEY: str = ""
    OPENAI_API_KEY: str = ""
    AI_MODEL_NAME: str = "gemini-1.5-flash"
    AI_DEMAND_PREDICTION_MODEL: str = "RandomForestRegressor"

    # Free OpenStreetMap / OSRM Integration (no paid Google Maps keys)
    OSRM_BASE_URL: str = "https://router.project-osrm.org"
    NOMINATIM_BASE_URL: str = "https://nominatim.openstreetmap.org"

    @property
    def DATABASE_URL(self) -> str:
        return (
            f"mysql+pymysql://{self.DB_USER}:{self.DB_PASS}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
            f"?charset=utf8mb4"
        )

    class Config:
        env_file = _ROOT_ENV
        env_file_encoding = "utf-8"
        extra = "ignore"  # Gracefully ignores frontend-specific vars (like VITE_*)

settings = Settings()
