import os
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def normalize_sqlalchemy_url(raw_url: str) -> str:
    """Normalize PostgreSQL/Supabase pooler URLs (strip pgbouncer=true, enforce sslmode=require on remote Postgres)."""
    url = (raw_url or "").strip()
    if not url:
        return url
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if not url.startswith("postgresql"):
        return url
    parsed = urlparse(url)
    qs = [(k, v) for k, v in parse_qsl(parsed.query, keep_blank_values=True) if k.lower() != "pgbouncer"]
    host = (parsed.hostname or "").lower()
    if host not in ("localhost", "127.0.0.1", "::1") and not any(k.lower() == "sslmode" for k, _ in qs):
        qs.append(("sslmode", "require"))
    return urlunparse(parsed._replace(query=urlencode(qs)))


class Settings(BaseSettings):
    APP_NAME: str = "BuildGuard AI"
    VERSION: str = "2.0.0"

    DATABASE_URL: str = f"sqlite:///{os.path.join(BASE_DIR, 'buildguard.db')}"
    DIRECT_URL: str = ""

    JWT_SECRET_KEY: str = "buildguard-dev-secret-key-change-in-production-2024"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    CORS_ORIGINS: str = "http://localhost:5173,http://localhost:3000,http://localhost:5174"

    UPLOAD_DIR: str = os.path.join(BASE_DIR, "storage")
    OUTPUT_DIR: str = os.path.join(BASE_DIR, "outputs")
    MODELS_DIR: str = os.path.join(BASE_DIR, "models")

    MAX_UPLOAD_SIZE: int = 10 * 1024 * 1024 * 1024  # 10GB

    # AI & Live External APIs Configuration (loaded from backend/.env or environment variables)
    OPENAI_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    AI_PREFERRED_PROVIDER: str = "gemini"
    OPENWEATHER_API_KEY: str = ""
    GOOGLE_MAPS_API_KEY: str = ""
    MAPTILER_API_KEY: str = ""

    # DefectVision YOLO / PyTorch Weights & Ultralytics Cloud Inference Configuration
    YOLO_DEFECT_MODEL_PATH: str = os.path.join(BASE_DIR, "models", "defect_yolo.pt")
    ULTRALYTICS_API_KEY: str = ""
    ULTRALYTICS_MODEL_URL: str = ""

    # Optional Photogrammetry, Polycam Capture & External 3D Reconstruction Bridge
    POLYCAM_API_KEY: str = ""
    POLYCAM_API_BASE_URL: str = "https://api.poly.cam/v1"
    COLMAP_BINARY: str = ""
    EXTERNAL_RECON_PROVIDER: str = ""
    EXTERNAL_RECON_CONFIG_PATH: str = ""

    # Optional Drone SDK Adapter
    DRONE_SDK_MODE: str = "upload_only"

    # Optional Autodesk Platform Services (APS) & Speckle BIM Integrations
    APS_CLIENT_ID: str = ""
    APS_CLIENT_SECRET: str = ""
    APS_CALLBACK_URL: str = "http://localhost:8000/api/bim/integrations/aps/callback"
    SPECKLE_SERVER_URL: str = "https://app.speckle.systems"
    SPECKLE_TOKEN: str = ""

    model_config = SettingsConfigDict(
        env_file=(os.path.join(BASE_DIR, ".env"), ".env"),
        extra="allow",
    )

    def model_post_init(self, __context: Any) -> None:
        if not os.path.isabs(self.UPLOAD_DIR):
            self.UPLOAD_DIR = os.path.abspath(os.path.join(BASE_DIR, self.UPLOAD_DIR))
        if not os.path.isabs(self.OUTPUT_DIR):
            self.OUTPUT_DIR = os.path.abspath(os.path.join(BASE_DIR, self.OUTPUT_DIR))
        if not os.path.isabs(self.MODELS_DIR):
            self.MODELS_DIR = os.path.abspath(os.path.join(BASE_DIR, self.MODELS_DIR))
        if not os.path.isabs(self.YOLO_DEFECT_MODEL_PATH):
            self.YOLO_DEFECT_MODEL_PATH = os.path.abspath(
                os.path.join(BASE_DIR, self.YOLO_DEFECT_MODEL_PATH)
            )
        if self.DATABASE_URL == "sqlite:///./buildguard.db":
            self.DATABASE_URL = f"sqlite:///{os.path.join(BASE_DIR, 'buildguard.db')}"

    @property
    def resolved_database_url(self) -> str:
        if self.DATABASE_URL == "sqlite:///./buildguard.db":
            return f"sqlite:///{os.path.join(BASE_DIR, 'buildguard.db')}"
        return normalize_sqlalchemy_url(self.DATABASE_URL)

    @property
    def resolved_direct_url(self) -> str:
        raw = (self.DIRECT_URL or "").strip()
        if not raw:
            return self.resolved_database_url
        return normalize_sqlalchemy_url(raw)

    @property
    def uses_pgbouncer_transaction_pool(self) -> bool:
        raw = (self.DATABASE_URL or "").lower()
        return raw.startswith("postgresql") and ("pgbouncer=true" in raw or ":6543/" in raw)


settings = Settings()
