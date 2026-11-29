"""
Pydantic v2 schemas for Urban Scan endpoints.
"""
from __future__ import annotations
from typing import Any, List, Optional
from datetime import datetime
from pydantic import BaseModel, Field


# ── Site ──────────────────────────────────────────────────────────────────────
class UrbanSiteCreate(BaseModel):
    name: str
    address: str = ""
    lat: float
    lng: float
    footprint_json: str            # JSON string of BuildingFootprint
    roof_type: str = "flat"
    floor_height_m: float = 3.0
    building_type: str = "yes"
    source_tags: str = "OSM"


class UrbanSiteResponse(BaseModel):
    id: str
    user_id: int
    name: str
    address: str
    lat: float
    lng: float
    footprint_json: str
    roof_type: str
    floor_height_m: float
    building_type: str
    source_tags: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


# ── Geocode ───────────────────────────────────────────────────────────────────
class GeocodeResult(BaseModel):
    lat: float
    lon: float
    display_name: str
    type: str = ""
    importance: float = 0.0


class GeocodeResponse(BaseModel):
    results: List[GeocodeResult]


# ── Footprint ─────────────────────────────────────────────────────────────────
class FootprintResponse(BaseModel):
    footprints: List[Any]          # list of BuildingFootprint-shaped dicts
    count: int


# ── Weather ───────────────────────────────────────────────────────────────────
class WeatherResponse(BaseModel):
    conditions: str
    temp_c: float
    feels_like_c: float
    humidity: int
    pressure_hpa: int
    wind_kmh: float
    source: str
    fetched_at: str


# ── Solar ─────────────────────────────────────────────────────────────────────
class SolarResponse(BaseModel):
    irradiance_kwh_m2_yr: float
    lat: float
    lon: float
    source: str = "estimate"


# ── Interior ──────────────────────────────────────────────────────────────────
class InteriorRequest(BaseModel):
    floors: int = Field(ge=1, le=200)
    building_w: float
    building_d: float
    seed: int = 42


class InteriorResponse(BaseModel):
    layouts: List[Any]


# ── Evacuation ────────────────────────────────────────────────────────────────
class EvacuationRequest(BaseModel):
    occupants: int = Field(ge=1, le=50000)
    exits: List[Any]
    building_w: float
    building_d: float
    floors: int = 1


class EvacuationResponse(BaseModel):
    time_seconds: float
    exits_used: int
    paths: List[Any]
