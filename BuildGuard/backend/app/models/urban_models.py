"""
Urban Scan SQLAlchemy model — UrbanSite
"""
import uuid
from datetime import datetime, timezone

from sqlalchemy import Column, String, Float, Text, DateTime, Integer, ForeignKey
from app.database import Base


def _utcnow():
    return datetime.now(timezone.utc)


class UrbanSite(Base):
    __tablename__ = "urban_sites"

    id = Column(String(64), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    name = Column(String(255), nullable=False)
    address = Column(String(512), default="")
    lat = Column(Float, nullable=False)
    lng = Column(Float, nullable=False)

    # JSON blob — BuildingFootprint | BuildingFootprint[]
    footprint_json = Column(Text, nullable=False, default="{}")

    roof_type = Column(String(16), default="flat")          # flat|gable|hip|pyramid
    floor_height_m = Column(Float, default=3.0)
    building_type = Column(String(64), default="yes")

    # Comma-separated e.g. "OSM,AI"
    source_tags = Column(String(256), default="OSM")

    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)
