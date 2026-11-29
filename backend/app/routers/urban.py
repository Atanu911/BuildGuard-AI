"""
Urban Scan router — /api/urban/*
All endpoints require JWT authentication (get_current_user).
Proxies MapTiler & Google Maps Platform APIs + OSM Overpass / Open-Meteo fallbacks with Redis caching.
"""
from __future__ import annotations

import io
import json
import math
import os
import time
from typing import List, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.core.authentication import get_current_user
from app.database import get_db
from app.models.models import User
from app.models.urban_models import UrbanSite
from app.schemas.urban_schemas import (
    EvacuationRequest, EvacuationResponse,
    FootprintResponse,
    GeocodeResponse, GeocodeResult,
    InteriorRequest, InteriorResponse,
    SolarResponse,
    UrbanSiteCreate, UrbanSiteResponse,
    WeatherResponse,
)

router = APIRouter(prefix="/urban", tags=["urban"])

# ── Redis cache helper (optional) ────────────────────────────────────────────
_redis = None
try:
    import redis as _redis_lib
    _redis = _redis_lib.Redis.from_url(
        os.getenv("REDIS_URL", "redis://localhost:6379/0"),
        decode_responses=True, socket_connect_timeout=1
    )
    _redis.ping()
except Exception:
    _redis = None


def _cache_get(key: str) -> Optional[str]:
    try:
        return _redis.get(key) if _redis else None
    except Exception:
        return None


def _cache_set(key: str, value: str, ex: int = 600):
    try:
        if _redis:
            _redis.set(key, value, ex=ex)
    except Exception:
        pass


def _has_google() -> bool:
    return bool(settings.GOOGLE_MAPS_API_KEY and settings.GOOGLE_MAPS_API_KEY != "YOUR_GOOGLE_MAPS_API_KEY_HERE")


def _has_maptiler() -> bool:
    return bool(settings.MAPTILER_API_KEY and settings.MAPTILER_API_KEY != "YOUR_MAPTILER_API_KEY_HERE")


# ── Capabilities / OGC & API diagnostics ─────────────────────────────────────
@router.get("/capabilities")
def capabilities(_: User = Depends(get_current_user)):
    return {
        "google_maps_configured": _has_google(),
        "maptiler_configured": _has_maptiler(),
        "apis": {
            "maps": _has_maptiler() or _has_google(),
            "static_maps": _has_maptiler() or _has_google(),
            "tiles": _has_maptiler(),
            "data_geojson": True,
            "images_tiles": _has_maptiler(),
            "geocoding": True,
            "geolocation": _has_maptiler(),
            "coordinates": True,
            "elevation": True,
            "weather": True,
            "ogc_conformance": _has_maptiler(),
        },
    }


# ── Sites CRUD ────────────────────────────────────────────────────────────────
@router.get("/sites", response_model=List[UrbanSiteResponse])
def list_sites(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(UrbanSite).filter(UrbanSite.user_id == current_user.id).order_by(UrbanSite.created_at.desc()).all()


@router.post("/sites", response_model=UrbanSiteResponse, status_code=status.HTTP_201_CREATED)
def create_site(
    body: UrbanSiteCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    site = UrbanSite(user_id=current_user.id, **body.model_dump())
    db.add(site)
    db.commit()
    db.refresh(site)
    return site


@router.delete("/sites/{site_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_site(
    site_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    site = db.query(UrbanSite).filter(
        UrbanSite.id == site_id, UrbanSite.user_id == current_user.id
    ).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site not found")
    db.delete(site)
    db.commit()


@router.get("/sites/{site_id}/dossier.json")
def site_dossier_json(
    site_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    site = db.query(UrbanSite).filter(
        UrbanSite.id == site_id, UrbanSite.user_id == current_user.id
    ).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site not found")
    return {
        "id": site.id,
        "name": site.name,
        "address": site.address,
        "lat": site.lat,
        "lng": site.lng,
        "roof_type": site.roof_type,
        "floor_height_m": site.floor_height_m,
        "source_tags": site.source_tags.split(",") if site.source_tags else [],
        "footprint": json.loads(site.footprint_json or "{}"),
        "disclaimer": "AI-INFERRED — not a surveyed plan; not an engineering report.",
    }


@router.get("/sites/{site_id}/dossier")
def site_dossier_pdf(
    site_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate Urban Scan 3D site dossier PDF via ReportLab."""
    site = db.query(UrbanSite).filter(
        UrbanSite.id == site_id, UrbanSite.user_id == current_user.id
    ).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site not found")

    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import cm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    fp_raw = json.loads(site.footprint_json or "{}")
    fps = fp_raw if isinstance(fp_raw, list) else ([fp_raw] if fp_raw else [])
    props = (fps[0].get("properties", {}) if fps else {})
    floors = int(props.get("floors") or 2)
    area_m2 = float(sum(float(f.get("properties", {}).get("area_m2") or 0) for f in fps))
    built_m2 = area_m2 * floors
    occupants = max(1, round(built_m2 / 35)) if built_m2 > 0 else 10

    # Deterministic solar & egress estimates matching assessmentService.ts
    abs_lat = min(abs(site.lat), 70)
    irradiance = max(800, 2000 - abs_lat * 17.1)
    usable_pv = area_m2 * 0.62
    kwp = round(usable_pv * 0.195, 1)
    kwh_yr = round(kwp * irradiance)
    homes = round(kwh_yr / 3500, 1)

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, topMargin=1.8 * cm, bottomMargin=1.8 * cm, leftMargin=1.8 * cm, rightMargin=1.8 * cm)
    styles = getSampleStyleSheet()
    title_st = ParagraphStyle("UrbanTitle", parent=styles["Title"], textColor=colors.HexColor("#4169F5"), fontSize=20, spaceAfter=6)
    head_st = ParagraphStyle("UrbanHead", parent=styles["Heading2"], textColor=colors.HexColor("#0284C7"), fontSize=12, spaceBefore=12, spaceAfter=6)
    note_st = ParagraphStyle("UrbanNote", parent=styles["Normal"], fontSize=8, textColor=colors.HexColor("#555555"))

    elements = [
        Paragraph("BUILDGUARD AI · URBAN SCAN 3D DOSSIER", title_st),
        Paragraph(f"Site: {site.name} — {site.address}", styles["Normal"]),
        Spacer(1, 10),
        Paragraph("1. Building & Spatial Data (OFFICIAL / GIS DATA)", head_st),
    ]

    b_table = Table([
        ["Metric", "Value", "Classification"],
        ["Coordinates (WGS84)", f"{site.lat:.5f}, {site.lng:.5f}", "OFFICIAL"],
        ["Footprint Area", f"{round(area_m2)} m²", "OFFICIAL / GIS"],
        ["Floors / Basements / Height", f"{floors} / {int(props.get('basements') or 0)} B / {site.floor_height_m} m", "OFFICIAL / GIS"],
        ["Built Gross Area", f"{round(built_m2)} m²", "ESTIMATE"],
        ["Roof Type", site.roof_type.upper(), "SITE CONFIG"],
        ["Source Tags", site.source_tags or "OSM", "METADATA"],
    ], colWidths=[5 * cm, 7.5 * cm, 4.5 * cm])
    b_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B1020")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#7DD3FC")),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    elements.append(b_table)

    elements.append(Paragraph("2. Occupancy & Solar Estimates (ESTIMATE)", head_st))
    e_table = Table([
        ["Assessment", "Estimated Value", "Notes"],
        ["Estimated Occupants", f"{occupants} people", "35 m²/person baseline [ESTIMATE]"],
        ["Usable PV Roof Area", f"{round(usable_pv)} m²", "62% unshaded factor [ESTIMATE]"],
        ["Installed PV Power", f"{kwp} kWp", "19.5% monocrystalline [ESTIMATE]"],
        ["Annual Yield / Homes", f"{kwh_yr:,} kWh/yr (~{homes} homes)", "Latitude irradiance model [ESTIMATE]"],
    ], colWidths=[5 * cm, 5.5 * cm, 6.5 * cm])
    e_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B1020")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#F5A623")),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    elements.append(e_table)
    elements.append(Spacer(1, 14))
    elements.append(Paragraph(
        "DISCLAIMER: Geometry, areas, and floors where marked originate from OpenStreetMap / official datasets. "
        "Occupancy, interiors, solar output, and evacuation models are AI-INFERRED ESTIMATES for planning exploration only — not a surveyed architectural plan or engineering report.",
        note_st,
    ))

    doc.build(elements)
    buf.seek(0)
    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in site.name)
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}_dossier.pdf"'},
    )


# ── Geocode proxy (Google -> MapTiler -> Nominatim) ──────────────────────────
@router.get("/geocode", response_model=GeocodeResponse)
async def geocode(
    q: str = Query(..., description="Address search string"),
    _: User = Depends(get_current_user),
):
    cache_key = f"geocode:{q.lower()}"
    cached = _cache_get(cache_key)
    if cached:
        return GeocodeResponse.model_validate_json(cached)

    results: List[GeocodeResult] = []
    async with httpx.AsyncClient(timeout=10) as client:
        if _has_google() and not results:
            try:
                res = await client.get(
                    "https://maps.googleapis.com/maps/api/geocode/json",
                    params={"address": q, "key": settings.GOOGLE_MAPS_API_KEY},
                )
                d = res.json()
                if d.get("status") == "OK":
                    results = [
                        GeocodeResult(
                            lat=r["geometry"]["location"]["lat"],
                            lon=r["geometry"]["location"]["lng"],
                            display_name=r["formatted_address"],
                            type=(r.get("types") or ["place"])[0],
                            importance=1.0,
                        )
                        for r in d.get("results", [])[:5]
                    ]
            except Exception:
                pass

        if _has_maptiler() and not results:
            try:
                res = await client.get(
                    f"https://api.maptiler.com/geocoding/{q}.json",
                    params={"limit": 5, "key": settings.MAPTILER_API_KEY},
                )
                if res.status_code == 200:
                    feats = res.json().get("features", [])
                    results = [
                        GeocodeResult(
                            lat=float(f["center"][1]),
                            lon=float(f["center"][0]),
                            display_name=f.get("place_name", q),
                            type=(f.get("place_type") or ["place"])[0],
                            importance=float(f.get("relevance", 0.9)),
                        )
                        for f in feats if len(f.get("center", [])) >= 2
                    ]
            except Exception:
                pass

        if not results:
            try:
                res = await client.get(
                    "https://nominatim.openstreetmap.org/search",
                    params={"q": q, "format": "json", "limit": 5, "addressdetails": 1},
                    headers={"User-Agent": "BuildGuardAI/3.0 (contact@buildguard.ai)"},
                )
                res.raise_for_status()
                results = [
                    GeocodeResult(
                        lat=float(r["lat"]), lon=float(r["lon"]),
                        display_name=r["display_name"],
                        type=r.get("type", ""),
                        importance=float(r.get("importance", 0)),
                    )
                    for r in res.json()
                ]
            except Exception as exc:
                raise HTTPException(status_code=502, detail=f"Geocode error: {exc}")

    resp = GeocodeResponse(results=results)
    _cache_set(cache_key, resp.model_dump_json(), ex=3600)
    return resp


@router.get("/reverse-geocode")
async def reverse_geocode(
    lat: float = Query(...),
    lon: float = Query(...),
    _: User = Depends(get_current_user),
):
    async with httpx.AsyncClient(timeout=8) as client:
        if _has_maptiler():
            try:
                res = await client.get(
                    f"https://api.maptiler.com/geocoding/{lon},{lat}.json",
                    params={"limit": 1, "key": settings.MAPTILER_API_KEY},
                )
                if res.status_code == 200:
                    feats = res.json().get("features", [])
                    if feats:
                        return {"address": feats[0].get("place_name"), "source": "maptiler"}
            except Exception:
                pass
        if _has_google():
            try:
                res = await client.get(
                    "https://maps.googleapis.com/maps/api/geocode/json",
                    params={"latlng": f"{lat},{lon}", "key": settings.GOOGLE_MAPS_API_KEY},
                )
                d = res.json()
                if d.get("status") == "OK" and d.get("results"):
                    return {"address": d["results"][0]["formatted_address"], "source": "google"}
            except Exception:
                pass
    return {"address": f"{lat:.5f}, {lon:.5f}", "source": "fallback"}


# ── Geolocation (MapTiler IP Geolocation) ────────────────────────────────────
@router.get("/geolocation")
async def geolocation(request: Request, _: User = Depends(get_current_user)):
    if _has_maptiler():
        try:
            async with httpx.AsyncClient(timeout=6) as client:
                res = await client.get(
                    "https://api.maptiler.com/geolocation/ip.json",
                    params={"key": settings.MAPTILER_API_KEY},
                )
                if res.status_code == 200:
                    d = res.json()
                    if "latitude" in d and "longitude" in d:
                        return {
                            "lat": d["latitude"],
                            "lng": d["longitude"],
                            "city": d.get("city", ""),
                            "country": d.get("country_name", ""),
                            "source": "maptiler-geolocation",
                        }
        except Exception:
            pass
    return {"lat": 40.4168, "lng": -3.7038, "city": "Madrid", "country": "Spain", "source": "fallback"}


# ── Elevation (Google Elevation -> Open-Meteo) ─────────────────────────────────
@router.get("/elevation")
async def elevation(
    lat: float = Query(...),
    lon: float = Query(...),
    _: User = Depends(get_current_user),
):
    async with httpx.AsyncClient(timeout=8) as client:
        if _has_google():
            try:
                res = await client.get(
                    "https://maps.googleapis.com/maps/api/elevation/json",
                    params={"locations": f"{lat},{lon}", "key": settings.GOOGLE_MAPS_API_KEY},
                )
                d = res.json()
                if d.get("status") == "OK" and d.get("results"):
                    return {"elevation_m": round(d["results"][0]["elevation"], 1), "source": "google-elevation"}
            except Exception:
                pass
        try:
            res = await client.get(
                "https://api.open-meteo.com/v1/elevation",
                params={"latitude": lat, "longitude": lon},
            )
            if res.status_code == 200:
                elevs = res.json().get("elevation", [])
                if elevs:
                    return {"elevation_m": round(elevs[0], 1), "source": "open-meteo"}
        except Exception:
            pass
    return {"elevation_m": 0.0, "source": "fallback"}


# ── Coordinates transformation (MapTiler Coordinates API -> local UTM) ───────
@router.get("/coordinates")
async def coordinates_transform(
    lat: float = Query(...),
    lon: float = Query(...),
    t_srs: Optional[int] = Query(None),
    _: User = Depends(get_current_user),
):
    zone_num = int((lon + 180) // 6) + 1
    north = lat >= 0
    epsg = t_srs or ((32600 if north else 32700) + zone_num)
    zone_label = f"{zone_num}{'N' if north else 'S'}"

    if _has_maptiler():
        try:
            async with httpx.AsyncClient(timeout=6) as client:
                res = await client.get(
                    f"https://api.maptiler.com/coordinates/transform/{lon},{lat}.json",
                    params={"s_srs": 4326, "t_srs": epsg, "key": settings.MAPTILER_API_KEY},
                )
                if res.status_code == 200:
                    pts = res.json().get("results", [])
                    if pts:
                        return {
                            "epsg": epsg,
                            "zone": zone_label,
                            "easting": round(pts[0]["x"], 2),
                            "northing": round(pts[0]["y"], 2),
                            "source": "maptiler-coordinates",
                        }
        except Exception:
            pass

    cos_lat = math.cos(math.radians(lat))
    return {
        "epsg": epsg,
        "zone": zone_label,
        "easting": round(lon * 111320 * cos_lat, 2),
        "northing": round(lat * 111320, 2),
        "source": "local-proj",
    }


def _polygon_area_m2(coords: list) -> float:
    """Spherical-projected shoelace area in square metres for [lon, lat] ring."""
    if len(coords) < 3:
        return 0.0
    avg_lat = sum(c[1] for c in coords) / len(coords)
    cos_lat = math.cos(math.radians(avg_lat))
    pts = [(c[0] * 111320.0 * cos_lat, c[1] * 111320.0) for c in coords]
    area = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        area += x1 * y2 - x2 * y1
    return round(abs(area) * 0.5, 1)


def _in_spain(lat: float, lon: float) -> bool:
    return (35.8 <= lat <= 43.9 and -9.5 <= lon <= 4.5) or (27.5 <= lat <= 29.5 and -18.3 <= lon <= -13.3)


def _in_us(lat: float, lon: float) -> bool:
    return (24.3 <= lat <= 49.5 and -125.0 <= lon <= -66.5) or (51.0 <= lat <= 71.5 and -179.0 <= lon <= -129.0) or (18.8 <= lat <= 22.3 and -160.5 <= lon <= -154.5)


def _make_footprint_dict(fp_id: str, coords: list, props: dict) -> dict:
    lons = [c[0] for c in coords]
    lats = [c[1] for c in coords]
    avg_lat = sum(lats) / len(lats)
    cos_lat = math.cos(math.radians(avg_lat))
    d_lon = (max(lons) - min(lons)) * 111320.0 * cos_lat
    d_lat = (max(lats) - min(lats)) * 111320.0
    floors = max(1, int(props.get("floors") or 2))
    height = float(props.get("height") or floors * 3.0)
    return {
        "id": fp_id,
        "coordinates": [coords],
        "properties": {
            "name": props.get("name"),
            "building:levels": props.get("levels"),
            "height": props.get("height"),
            "building": props.get("building") or "yes",
            "source": props.get("source") or "osm",
            "area_m2": props.get("area_m2") or _polygon_area_m2(coords),
            "floors": floors,
            "basements": int(props.get("basements") or 0),
            "approx_height_m": round(height, 1),
            "envelope_w": max(2, round(d_lon)),
            "envelope_d": max(2, round(d_lat)),
        },
    }


async def _fetch_spanish_cadastre(south: float, west: float, north: float, east: float) -> list:
    """Query Spanish Cadastre INSPIRE WFS Buildings when within Spain."""
    import xml.etree.ElementTree as ET

    url = "https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx"
    params = {
        "service": "WFS",
        "version": "2.0.0",
        "request": "GetFeature",
        "typeNames": "bu-ext2d:Building",
        "srsName": "EPSG:4326",
        "bbox": f"{south},{west},{north},{east},EPSG:4326",
        "count": "60",
    }
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            res = await client.get(url, params=params)
            if res.status_code != 200 or "<gml:posList" not in res.text:
                return []
            root = ET.fromstring(res.text)
            fps = []
            for idx, bldg in enumerate(root.iter()):
                if not bldg.tag.endswith("Building"):
                    continue
                pos_el = None
                floors_el = None
                below_el = None
                use_el = None
                for child in bldg.iter():
                    if child.tag.endswith("posList") and pos_el is None:
                        pos_el = child
                    elif child.tag.endswith("numberOfFloorsAboveGround") and child.text:
                        floors_el = child
                    elif child.tag.endswith("numberOfFloorsBelowGround") and child.text:
                        below_el = child
                    elif child.tag.endswith("currentUse") and child.text:
                        use_el = child
                if pos_el is None or not pos_el.text:
                    continue
                vals = [float(v) for v in pos_el.text.strip().split()]
                if len(vals) < 6:
                    continue
                coords = [[vals[i + 1], vals[i]] for i in range(0, len(vals) - 1, 2)]
                floors = int(float(floors_el.text)) if floors_el is not None else 2
                basements = int(float(below_el.text)) if below_el is not None else 0
                fps.append(_make_footprint_dict(
                    f"catastro-{idx}-{round(coords[0][1], 5)}",
                    coords,
                    {
                        "name": None,
                        "levels": floors,
                        "floors": floors,
                        "basements": basements,
                        "building": (use_el.text.split("/")[-1] if use_el is not None and use_el.text else "residential"),
                        "source": "catastro",
                    },
                ))
            return fps
    except Exception:
        return []


async def _fetch_us_fema_structures(south: float, west: float, north: float, east: float) -> list:
    """Query US FEMA USA Structures ArcGIS FeatureServer when within United States."""
    url = "https://services2.arcgis.com/FQgQ1t4F9zN0r3M4/arcgis/rest/services/USA_Structures_View/FeatureServer/0/query"
    params = {
        "geometry": f"{west},{south},{east},{north}",
        "geometryType": "esriGeometryEnvelope",
        "inSR": "4326",
        "spatialRel": "esriSpatialRelIntersects",
        "outFields": "HEIGHT,OCC_CLS,SQMETERS",
        "returnGeometry": "true",
        "outSR": "4326",
        "resultRecordCount": "60",
        "f": "json",
    }
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            res = await client.get(url, params=params)
            if res.status_code != 200:
                return []
            data = res.json()
            fps = []
            for idx, feat in enumerate(data.get("features", [])):
                rings = feat.get("geometry", {}).get("rings", [])
                if not rings or len(rings[0]) < 3:
                    continue
                attrs = feat.get("attributes", {})
                h = float(attrs.get("HEIGHT") or 0)
                floors = max(1, round(h / 3.0)) if h > 0 else 2
                fps.append(_make_footprint_dict(
                    f"fema-{idx}-{round(rings[0][0][1], 5)}",
                    rings[0],
                    {
                        "height": h or None,
                        "floors": floors,
                        "area_m2": float(attrs.get("SQMETERS") or 0) or None,
                        "building": (str(attrs.get("OCC_CLS") or "yes")).lower(),
                        "source": "fema",
                    },
                ))
            return fps
    except Exception:
        return []


# ── Footprint proxy (Spanish Cadastre -> US FEMA -> OSM Overpass) ─────────────
@router.get("/footprint", response_model=FootprintResponse)
async def footprint_at_point(
    lat: float = Query(...),
    lon: float = Query(...),
    _: User = Depends(get_current_user),
):
    cache_key = f"fp:{lat:.5f}:{lon:.5f}"
    cached = _cache_get(cache_key)
    if cached:
        return FootprintResponse.model_validate_json(cached)

    d_lat = 0.00028
    d_lon = 0.00035
    fps: list = []

    if _in_spain(lat, lon):
        fps = await _fetch_spanish_cadastre(lat - d_lat, lon - d_lon, lat + d_lat, lon + d_lon)
    elif _in_us(lat, lon):
        fps = await _fetch_us_fema_structures(lat - d_lat, lon - d_lon, lat + d_lat, lon + d_lon)

    if not fps:
        query = f"""[out:json][timeout:15];
way["building"](around:30,{lat},{lon});
(._; >;);
out body;"""
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                res = await client.post(
                    "https://overpass-api.de/api/interpreter",
                    data={"data": query},
                    headers={"Content-Type": "application/x-www-form-urlencoded"},
                )
                res.raise_for_status()
                fps = _parse_overpass(res.json())
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Overpass error: {exc}")

    resp = FootprintResponse(footprints=fps, count=len(fps))
    _cache_set(cache_key, resp.model_dump_json(), ex=86400)
    return resp


@router.get("/footprint/bbox", response_model=FootprintResponse)
async def footprint_bbox(
    south: float, west: float, north: float, east: float,
    _: User = Depends(get_current_user),
):
    c_lat = (south + north) * 0.5
    c_lon = (west + east) * 0.5
    fps: list = []

    if _in_spain(c_lat, c_lon):
        fps = await _fetch_spanish_cadastre(south, west, north, east)
    elif _in_us(c_lat, c_lon):
        fps = await _fetch_us_fema_structures(south, west, north, east)

    if not fps:
        query = f"""[out:json][timeout:25];
way["building"]({south},{west},{north},{east});
(._; >;);
out body;"""
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                res = await client.post(
                    "https://overpass-api.de/api/interpreter",
                    data={"data": query},
                )
                res.raise_for_status()
                fps = _parse_overpass(res.json())
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc))

    return FootprintResponse(footprints=fps, count=len(fps))


def _parse_overpass(data: dict) -> list:
    nodes: dict = {}
    ways = []
    for el in data.get("elements", []):
        if el["type"] == "node":
            nodes[el["id"]] = [el["lon"], el["lat"]]
        elif el["type"] == "way" and el.get("tags", {}).get("building"):
            ways.append(el)

    fps = []
    for way in ways:
        coords = [nodes[n] for n in way["nodes"] if n in nodes]
        if len(coords) < 3:
            continue
        tags = way.get("tags", {})
        levels = int(float(tags.get("building:levels", 0) or 0))
        basements = int(float(tags.get("building:levels:underground", 0) or 0))
        height = float(tags.get("height", 0) or 0)
        floors = levels or (round(height / 3) if height else 2)
        fps.append(_make_footprint_dict(
            f"osm-way-{way['id']}",
            coords,
            {
                "name": tags.get("name"),
                "levels": levels or None,
                "height": height or None,
                "floors": floors,
                "basements": basements,
                "building": tags.get("building"),
                "source": "osm",
            },
        ))
    return fps


# ── Weather proxy (Google Weather API -> Open-Meteo fallback) ─────────────────
@router.get("/weather", response_model=WeatherResponse)
async def weather(
    lat: float = Query(...),
    lon: float = Query(...),
    _: User = Depends(get_current_user),
):
    cache_key = f"wx:{lat:.3f}:{lon:.3f}"
    cached = _cache_get(cache_key)
    if cached:
        return WeatherResponse.model_validate_json(cached)

    async with httpx.AsyncClient(timeout=10) as client:
        if _has_google():
            try:
                res = await client.get(
                    "https://weather.googleapis.com/v1/currentConditions:lookup",
                    params={
                        "key": settings.GOOGLE_MAPS_API_KEY,
                        "location.latitude": lat,
                        "location.longitude": lon,
                        "languageCode": "en",
                    },
                )
                if res.status_code == 200:
                    d = res.json()
                    wind_val = d.get("wind", {}).get("speed", {}).get("value", 0)
                    wind_unit = d.get("wind", {}).get("speed", {}).get("unit", "")
                    wind_kmh = round(wind_val) if wind_unit == "KILOMETERS_PER_HOUR" else round(wind_val * 3.6, 1)
                    pressure = d.get("airPressure", {}).get("meanSeaLevelMillibars", 1013)
                    resp = WeatherResponse(
                        conditions=d.get("weatherCondition", {}).get("description", {}).get("text", "Unknown"),
                        temp_c=round(d.get("temperature", {}).get("degrees", 0), 1),
                        feels_like_c=round(d.get("feelsLikeTemperature", {}).get("degrees", 0), 1),
                        humidity=round(d.get("relativeHumidity", 0)),
                        pressure_hpa=round(pressure),
                        wind_kmh=wind_kmh,
                        source="google-weather",
                        fetched_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    )
                    _cache_set(cache_key, resp.model_dump_json(), ex=600)
                    return resp
            except Exception:
                pass

        WMO = {
            0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
            45: "Foggy", 51: "Light drizzle", 61: "Slight rain", 63: "Moderate rain",
            65: "Heavy rain", 71: "Slight snow", 80: "Showers", 95: "Thunderstorm",
        }
        try:
            res = await client.get(
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": lat, "longitude": lon,
                    "current": "temperature_2m,apparent_temperature,relative_humidity_2m,surface_pressure,wind_speed_10m,weather_code",
                    "temperature_unit": "celsius", "wind_speed_unit": "kmh", "timezone": "auto",
                },
            )
            res.raise_for_status()
            c = res.json()["current"]
            resp = WeatherResponse(
                conditions=WMO.get(c["weather_code"], "Unknown"),
                temp_c=round(c["temperature_2m"], 1),
                feels_like_c=round(c["apparent_temperature"], 1),
                humidity=round(c["relative_humidity_2m"]),
                pressure_hpa=round(c["surface_pressure"]),
                wind_kmh=round(c["wind_speed_10m"], 1),
                source="open-meteo",
                fetched_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            )
            _cache_set(cache_key, resp.model_dump_json(), ex=600)
            return resp
        except Exception:
            return WeatherResponse(
                conditions="N/A", temp_c=0, feels_like_c=0, humidity=0,
                pressure_hpa=1013, wind_kmh=0, source="fallback",
                fetched_at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            )


# ── Solar estimate ────────────────────────────────────────────────────────────
@router.get("/solar", response_model=SolarResponse)
async def solar(
    lat: float = Query(...),
    lon: float = Query(...),
    _: User = Depends(get_current_user),
):
    abs_lat = min(abs(lat), 70)
    irr = round(max(800, 2000 - abs_lat * 17.1))
    return SolarResponse(irradiance_kwh_m2_yr=irr, lat=lat, lon=lon, source="estimate")


# ── Interior generation ───────────────────────────────────────────────────────
@router.post("/interior", response_model=InteriorResponse)
def interior(body: InteriorRequest, _: User = Depends(get_current_user)):
    """Server-side BSP layout (mirrors frontend interiorService.ts)."""
    import random

    MIN_W = 2.5
    MIN_H = 2.5
    CORR = 1.2
    LABELS = ["Living", "Bedroom", "Office", "Study", "Kitchen",
              "Meeting", "Lounge", "Storage", "Lab", "Server Room"]

    def rng_factory(seed: int):
        r = random.Random(seed)
        return r.random

    def bsp(rect: dict, depth: int, rng, rooms: list):
        if depth == 0 or rect["w"] < MIN_W * 2 + CORR or rect["h"] < MIN_H * 2 + CORR:
            rooms.append(rect)
            return
        horiz = rect["h"] > rect["w"] if rect["h"] != rect["w"] else rng() > 0.5
        if horiz:
            split = rect["h"] * (0.4 + rng() * 0.2)
            bsp({"x": rect["x"], "y": rect["y"], "w": rect["w"], "h": split - CORR / 2}, depth - 1, rng, rooms)
            bsp({"x": rect["x"], "y": rect["y"] + split + CORR / 2, "w": rect["w"], "h": rect["h"] - split - CORR / 2}, depth - 1, rng, rooms)
        else:
            split = rect["w"] * (0.4 + rng() * 0.2)
            bsp({"x": rect["x"], "y": rect["y"], "w": split - CORR / 2, "h": rect["h"]}, depth - 1, rng, rooms)
            bsp({"x": rect["x"] + split + CORR / 2, "y": rect["y"], "w": rect["w"] - split - CORR / 2, "h": rect["h"]}, depth - 1, rng, rooms)

    floor_labels = ["GND", "L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8", "L9"]
    layouts = []
    for fi in range(body.floors):
        rng = rng_factory(body.seed * 1000 + fi * 7919)
        raw: list = []
        bsp({"x": 1, "y": 1, "w": body.building_w - 2, "h": body.building_d - 2}, 3, rng, raw)
        rooms = []
        for i, r in enumerate(raw):
            rooms.append({
                "id": f"r{fi}-{i}", "label": LABELS[i % len(LABELS)],
                "x": r["x"], "y": r["y"], "w": r["w"], "h": r["h"],
                "area_m2": round(r["w"] * r["h"], 1), "type": "room",
            })
        rooms.append({
            "id": f"stairs-{fi}", "label": "STAIRS",
            "x": body.building_w - 3.5, "y": body.building_d * 0.3,
            "w": 2.5, "h": 3.5, "area_m2": 8.75, "type": "stairs",
        })
        if fi == 0:
            rooms.append({
                "id": "entrance-0", "label": "ENTRANCE",
                "x": body.building_w / 2 - 1.5, "y": body.building_d - 2,
                "w": 3, "h": 2, "area_m2": 6, "type": "entrance",
            })
        layouts.append({
            "floorIndex": fi,
            "label": floor_labels[fi] if fi < len(floor_labels) else f"L{fi}",
            "rooms": rooms,
            "doors": [{"x": r["x"] + r["w"] / 2, "y": r["y"] + r["h"], "wall": "s", "roomId": r["id"]}
                      for r in rooms if r["type"] == "room"],
            "stairs": {"x": body.building_w - 3.5, "y": body.building_d * 0.3, "w": 2.5, "h": 3.5},
        })

    return InteriorResponse(layouts=layouts)


# ── Evacuation (reference A*) ─────────────────────────────────────────────────
@router.post("/evacuation", response_model=EvacuationResponse)
def evacuation(body: EvacuationRequest, _: User = Depends(get_current_user)):
    """Simplified egress time estimate (mirrors client-side formula)."""
    WALK_SPEED = 1.2
    FLOW_RATE = 1.3
    floor_diag = math.sqrt(body.building_w * body.building_d) * 1.4
    travel = floor_diag / WALK_SPEED
    floor_bonus = max(0, body.floors - 1) * 15
    exits = max(1, len(body.exits))
    queue = (body.occupants / exits) / FLOW_RATE
    total = round(travel + floor_bonus + queue)
    return EvacuationResponse(
        time_seconds=total,
        exits_used=min(exits, len(body.exits)),
        paths=[],
    )
