import json
import os
import shutil
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.config import BASE_DIR, settings as app_settings
from app.core.authentication import get_current_user
from app.models.models import User

router = APIRouter(prefix="/settings", tags=["Settings"])

TOLERANCES_FILE = os.path.join(app_settings.OUTPUT_DIR, "tolerances.json")
ENV_FILE = os.path.join(BASE_DIR, ".env")

DEFAULT_TOLERANCES = {
    "column": 25,
    "beam": 20,
    "wall": 30,
    "slab": 25,
    "pipe": 15,
}


class TolerancesPayload(BaseModel):
    column: int = Field(25, ge=5, le=100)
    beam: int = Field(20, ge=5, le=100)
    wall: int = Field(30, ge=5, le=100)
    slab: int = Field(25, ge=5, le=100)
    pipe: int = Field(15, ge=5, le=100)


class IntegrationsUpdatePayload(BaseModel):
    gemini_api_key: Optional[str] = None
    openai_api_key: Optional[str] = None
    openweather_api_key: Optional[str] = None
    google_maps_api_key: Optional[str] = None
    ai_preferred_provider: Optional[str] = None


def _mask_key(val: str) -> str:
    val = (val or "").strip()
    if not val:
        return ""
    if len(val) <= 8:
        return "****"
    return f"{val[:4]}...{val[-4:]}"


def _write_env_keys(updates: Dict[str, str]) -> None:
    lines = []
    if os.path.exists(ENV_FILE):
        with open(ENV_FILE, "r", encoding="utf-8") as f:
            lines = f.read().splitlines()

    remaining = dict(updates)
    new_lines = []
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in line:
            new_lines.append(line)
            continue
        key = line.split("=", 1)[0].strip()
        if key in remaining:
            new_lines.append(f"{key}={remaining.pop(key)}")
        else:
            new_lines.append(line)

    for key, val in remaining.items():
        new_lines.append(f"{key}={val}")

    with open(ENV_FILE, "w", encoding="utf-8") as f:
        f.write("\n".join(new_lines) + "\n")


def load_saved_tolerances() -> Dict[str, int]:
    if os.path.exists(TOLERANCES_FILE):
        try:
            with open(TOLERANCES_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                return {**DEFAULT_TOLERANCES, **data}
        except Exception:
            pass
    return dict(DEFAULT_TOLERANCES)


@router.get("/tolerances")
def get_tolerances(current_user: User = Depends(get_current_user)):
    return load_saved_tolerances()


@router.put("/tolerances")
def update_tolerances(
    payload: TolerancesPayload,
    current_user: User = Depends(get_current_user),
):
    os.makedirs(app_settings.OUTPUT_DIR, exist_ok=True)
    data = payload.model_dump()
    with open(TOLERANCES_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    return data


@router.get("/integrations")
def get_integrations_status(current_user: User = Depends(get_current_user)) -> Dict[str, Any]:
    """Return masked configuration status of all optional APIs and installed local engines."""
    gemini_key = app_settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY", "")
    openai_key = app_settings.OPENAI_API_KEY or os.environ.get("OPENAI_API_KEY", "")
    weather_key = app_settings.OPENWEATHER_API_KEY or os.environ.get("OPENWEATHER_API_KEY", "")
    maps_key = app_settings.GOOGLE_MAPS_API_KEY or os.environ.get("GOOGLE_MAPS_API_KEY", "")

    open3d_ver = None
    try:
        import open3d as o3d
        open3d_ver = o3d.__version__
    except ImportError:
        pass

    ifc_available = False
    try:
        import ifcopenshell  # noqa: F401
        ifc_available = True
    except ImportError:
        pass

    colmap_bin = app_settings.COLMAP_BINARY or shutil.which("colmap")
    yolo_ready = os.path.exists(app_settings.YOLO_DEFECT_MODEL_PATH)

    return {
        "api_keys": {
            "gemini": {
                "configured": bool(gemini_key),
                "valid_format": bool(gemini_key.startswith("AIza")),
                "masked": _mask_key(gemini_key),
                "required": False,
                "purpose": "Optional natural-language Gemini LLM synthesis for AI Inspector & Swarm",
            },
            "openai": {
                "configured": bool(openai_key),
                "valid_format": bool(openai_key.startswith("sk-")),
                "masked": _mask_key(openai_key),
                "required": False,
                "purpose": "Optional GPT-4o-mini function calling LLM engine",
            },
            "openweather": {
                "configured": bool(weather_key),
                "masked": _mask_key(weather_key),
                "required": False,
                "purpose": "Optional live satellite site wind speed & weather for Tower Crane telemetry",
            },
            "google_maps": {
                "configured": bool(maps_key),
                "masked": _mask_key(maps_key),
                "required": False,
                "purpose": "Optional interactive site GIS / geolocation map overlay",
            },
        },
        "ai_preferred_provider": app_settings.AI_PREFERRED_PROVIDER,
        "local_engines": {
            "open3d": {"active": bool(open3d_ver), "version": open3d_ver or "Not Installed"},
            "opencv_sfm": {"active": True},
            "wikipedia_rest_api": {"active": True, "note": "Live API enabled (no key needed)"},
            "bsdd_api": {"active": True, "note": "buildingSMART Data Dictionary API (no key needed)"},
            "ifcopenshell": {"active": ifc_available},
            "colmap": {"active": bool(colmap_bin)},
            "yolo_weights": {"active": yolo_ready, "path": app_settings.YOLO_DEFECT_MODEL_PATH},
        },
    }


@router.put("/integrations")
def update_integrations(
    payload: IntegrationsUpdatePayload,
    current_user: User = Depends(get_current_user),
):
    """Persist optional external API keys safely to backend/.env and reload in-memory settings."""
    env_updates: Dict[str, str] = {}

    if payload.gemini_api_key is not None and payload.gemini_api_key.strip():
        val = payload.gemini_api_key.strip()
        app_settings.GEMINI_API_KEY = val
        os.environ["GEMINI_API_KEY"] = val
        env_updates["GEMINI_API_KEY"] = val

    if payload.openai_api_key is not None and payload.openai_api_key.strip():
        val = payload.openai_api_key.strip()
        app_settings.OPENAI_API_KEY = val
        os.environ["OPENAI_API_KEY"] = val
        env_updates["OPENAI_API_KEY"] = val

    if payload.openweather_api_key is not None and payload.openweather_api_key.strip():
        val = payload.openweather_api_key.strip()
        app_settings.OPENWEATHER_API_KEY = val
        os.environ["OPENWEATHER_API_KEY"] = val
        env_updates["OPENWEATHER_API_KEY"] = val

    if payload.google_maps_api_key is not None and payload.google_maps_api_key.strip():
        val = payload.google_maps_api_key.strip()
        app_settings.GOOGLE_MAPS_API_KEY = val
        os.environ["GOOGLE_MAPS_API_KEY"] = val
        env_updates["GOOGLE_MAPS_API_KEY"] = val

    if payload.ai_preferred_provider in ("gemini", "openai"):
        app_settings.AI_PREFERRED_PROVIDER = payload.ai_preferred_provider
        os.environ["AI_PREFERRED_PROVIDER"] = payload.ai_preferred_provider
        env_updates["AI_PREFERRED_PROVIDER"] = payload.ai_preferred_provider

    if env_updates:
        _write_env_keys(env_updates)

    return {"status": "updated", "updated_keys": list(env_updates.keys())}
