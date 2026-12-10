"""Vercel Python Serverless entrypoint wrapping the FastAPI backend."""
import os
import sys

_ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_BACKEND_DIR = os.path.join(_ROOT_DIR, "backend")

if _BACKEND_DIR in sys.path:
    sys.path.remove(_BACKEND_DIR)
sys.path.insert(0, _BACKEND_DIR)

# Avoid namespace collision between repo-root `api/` (Vercel entrypoint) and `backend/api/`
_existing_api = sys.modules.get("api")
if _existing_api is not None and _BACKEND_DIR not in str(getattr(_existing_api, "__file__", "") or ""):
    sys.modules.pop("api", None)

from main import app  # noqa: E402, F401
