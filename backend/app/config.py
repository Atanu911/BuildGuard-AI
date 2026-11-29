import os
from typing import Any
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Settings(BaseSettings):
    APP_NAME: str = "BuildGuard AI"
    VERSION: str = "2.0.0"

    DATABASE_URL: str = f"sqlite:///{os.path.join(BASE_DIR, 'buildguard.db')}"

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

    # DefectVision YOLO / PyTorch Weights Configuration
    YOLO_DEFECT_MODEL_PATH: str = os.path.join(BASE_DIR, "models", "defect_yolo.pt")

    # Optional Photogrammetry & External 3D Reconstruction Bridge (COLMAP / PhysAg3D TRELLIS.2)
    COLMAP_BINARY: str = ""
    EXTERNAL_RECON_PROVIDER: str = ""
    EXTERNAL_RECON_CONFIG_PATH: str = ""

    # Optional Drone SDK Adapter
    DRONE_SDK_MODE: str = "upload_only"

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
        return self.DATABASE_URL


settings = Settings()
