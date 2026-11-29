"""
BuildGuard AI — Real-World Building Recognition & Architectural Lookalike Mapper.

When a construction project is created:
1. Checks Wikipedia / Wikimedia REST APIs to verify whether a real-world building or
   architectural landmark with that name exists.
2. If a real building exists and has an official photograph, caches its image locally
   (served via `/api/projects/media/<filename>`) and derives an exact 3D structural
   archetype + silhouette parameters from the real landmark's geometry.
3. If no real building matches the entered details, deterministically selects a curated
   architectural card photograph and pairs it 1-to-1 with an exact lookalike 3D model
   archetype so card background and 3D twin stay visually consistent.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

from app.config import settings

USER_AGENT = "BuildGuardAI/1.0 (https://buildguard.local; architecture-lookup)"

ARCHETYPE_KEYWORDS: List[Tuple[str, List[str]]] = [
    ("lattice_tower", ["eiffel", "tokyo tower", "lattice", "wrought-iron", "blackpool tower", "cn tower"]),
    ("tri_skypark", ["marina bay sands", "skypark", "three hotel towers", "three inclined towers"]),
    ("twin_towers", ["petronas", "twin towers", "twin tower", "skybridge", "two towers"]),
    (
        "burj_spire",
        [
            "burj khalifa",
            "burj",
            "empire state",
            "chrysler building",
            "one world trade",
            "taipei 101",
            "willis tower",
            "sears tower",
            "lotte world tower",
            "shanghai tower",
            "merdeka 118",
            "supertall",
            "setback skyscraper",
            "art deco skyscraper",
        ],
    ),
    ("shard_pyramid", ["the shard", "shard", "transamerica pyramid", "ryugyong", "louvre pyramid", "pyramid"]),
    ("diagrid_curved", ["gherkin", "30 st mary axe", "swiss re", "torre glòries", "torre agbar", "diagrid", "turning torso", "bombay stock exchange", "phiroze jeejeebhoy"]),
    ("dome_monument", ["taj mahal", "victoria memorial", "capitol", "pantheon", "hagia sophia", "st. paul", "mausoleum", "rotunda", "dome"]),
    ("cantilever", ["antilia", "kairo", "pavilion", "cctv headquarters", "cantilever", "overhang"]),
    ("itc", ["itc royal bengal", "royal bengal", "taj bengal", "palace", "beaux-arts", "grand hotel", "classical revival"]),
    ("skyline", ["skyline residency", "432 park", "residential skyscraper", "luxury residential tower"]),
]

FALLBACK_GALLERY: Dict[str, Dict[str, Any]] = {
    "commercial": {
        "archetype": "commercial",
        "image_url": "/images/buildings/commercial-tower.jpg",
        "facade_tint": "#38BDF8",
        "accent_tint": "#94A3B8",
        "label": "Modern Curtain-Wall Commercial Tower",
    },
    "skyline": {
        "archetype": "skyline",
        "image_url": "/images/buildings/skyline-residency.jpg",
        "facade_tint": "#38BDF8",
        "accent_tint": "#F59E0B",
        "label": "Slender High-Rise Residential Tower",
    },
    "kairo": {
        "archetype": "kairo",
        "image_url": "/images/buildings/kairo-pavilion.jpg",
        "facade_tint": "#7DD3FC",
        "accent_tint": "#CBD5E1",
        "label": "Staggered Glass Pavilion Complex",
    },
    "itc": {
        "archetype": "itc",
        "image_url": "/images/buildings/itc-royal-bengal.jpg",
        "facade_tint": "#93C5FD",
        "accent_tint": "#D8CAB4",
        "label": "Stepped Heritage Landmark Palace",
    },
    "diagrid_curved": {
        "archetype": "diagrid_curved",
        "image_url": "/images/buildings/diagrid-spire-tower.jpg",
        "facade_tint": "#38BDF8",
        "accent_tint": "#10B981",
        "label": "Tapered Diagrid Glass Tower",
    },
    "twin_towers": {
        "archetype": "twin_towers",
        "image_url": "/images/buildings/twin-skybridge-towers.jpg",
        "facade_tint": "#60A5FA",
        "accent_tint": "#E2E8F0",
        "label": "Dual Connected Skybridge Towers",
    },
    "cantilever": {
        "archetype": "cantilever",
        "image_url": "/images/buildings/cantilever-glass-campus.jpg",
        "facade_tint": "#38BDF8",
        "accent_tint": "#94A3B8",
        "label": "Cantilevered Architectural Block",
    },
}

ARCHITECTURAL_TERMS = {
    "building",
    "skyscraper",
    "tower",
    "hotel",
    "palace",
    "monument",
    "pavilion",
    "headquarters",
    "residential",
    "commercial",
    "complex",
    "architecture",
    "architect",
    "storey",
    "storeys",
    "floors",
    "stories",
    "spire",
    "landmark",
    "mausoleum",
    "cathedral",
    "museum",
    "stadium",
    "arena",
    "office",
    "megatall",
    "supertall",
    "structure",
    "mixed-use",
}

NON_BUILDING_TERMS = {
    "album",
    "song",
    "single",
    "film",
    "movie",
    "television",
    "episode",
    "video game",
    "novel",
    "band",
    "musician",
    "footballer",
    "actor",
    "politician",
    "software",
}


def _http_get_json(url: str, timeout: float = 4.5) -> Optional[Dict[str, Any]]:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", errors="ignore"))
    except Exception:
        return None


def _normalize_tokens(text: str) -> List[str]:
    clean = re.sub(r"\([^)]*\)", " ", (text or "").lower())
    tokens = re.findall(r"[a-z0-9]+", clean)
    stop = {"the", "of", "at", "in", "on", "and", "a", "an", "building", "tower"}
    return [t for t in tokens if t not in stop]


def _names_match(query_name: str, wiki_title: str) -> bool:
    q_clean = re.sub(r"[^a-z0-9]+", "", query_name.lower())
    t_clean = re.sub(r"[^a-z0-9]+", "", re.sub(r"\([^)]*\)", "", wiki_title).lower())
    if not q_clean or not t_clean:
        return False
    if q_clean == t_clean:
        return True
    q_tokens = set(_normalize_tokens(query_name))
    t_tokens = set(_normalize_tokens(wiki_title))
    if not q_tokens or not t_tokens:
        return False
    overlap = len(q_tokens & t_tokens)
    return overlap >= max(len(q_tokens), len(t_tokens)) or (
        len(q_tokens) >= 2 and overlap / len(q_tokens) >= 0.75 and len(t_tokens - q_tokens) <= 1
    )


def _is_architectural_summary(summary: Dict[str, Any]) -> bool:
    if not summary or summary.get("type") == "disambiguation":
        return False
    desc = (summary.get("description") or "").lower()
    ext = (summary.get("extract") or "").lower()
    combined = f"{desc} {ext}"
    if any(bad in desc for bad in NON_BUILDING_TERMS):
        return False
    return any(term in combined for term in ARCHITECTURAL_TERMS)


def _download_project_image(image_url: str, slug: str) -> Optional[str]:
    try:
        media_dir = os.path.join(settings.UPLOAD_DIR, "project_images")
        os.makedirs(media_dir, exist_ok=True)
        req = urllib.request.Request(image_url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=6.0) as resp:
            ct = (resp.headers.get("Content-Type") or "").lower()
            data = resp.read(8 * 1024 * 1024)
        if not data or len(data) < 512:
            return None
        ext = "jpg"
        if "png" in ct or data[:4] == b"\x89PNG":
            ext = "png"
        elif "webp" in ct or data[:4] == b"RIFF":
            ext = "webp"
        filename = f"{slug}.{ext}"
        out_path = os.path.join(media_dir, filename)
        with open(out_path, "wb") as f:
            f.write(data)
        return f"/api/projects/media/{filename}"
    except Exception:
        return None


def _classify_archetype(
    name: str,
    summary_text: str,
    building_type: str,
    num_floors: Optional[int],
) -> str:
    combined = f"{name} {summary_text} {building_type}".lower()
    for archetype, keywords in ARCHETYPE_KEYWORDS:
        if any(kw in combined for kw in keywords):
            return archetype
    if (num_floors or 0) >= 35 or "residential" in (building_type or "").lower():
        return "skyline"
    if "hotel" in combined or "hospitality" in combined or "palace" in combined:
        return "itc"
    if "pavilion" in combined or "civic" in combined:
        return "kairo"
    return "commercial"


def _extract_floors_hint(text: str) -> Optional[int]:
    m = re.search(r"(\d{1,3})\s*(?:-|\s)?(?:floors?|storeys?|stories)", text or "", flags=re.IGNORECASE)
    if m:
        val = int(m.group(1))
        if 1 <= val <= 200:
            return val
    return None


def _select_fallback_preset(
    name: str,
    building_type: Optional[str],
    num_floors: Optional[int],
) -> Dict[str, Any]:
    btype = (building_type or "").lower()
    floors = num_floors or 12

    if "itc" in name.lower() or "palace" in btype or "hospitality" in btype or "hotel" in btype:
        return FALLBACK_GALLERY["itc"]
    if "kairo" in name.lower() or "pavilion" in btype or "civic" in btype:
        return FALLBACK_GALLERY["kairo"]
    if "skyline" in name.lower() or "residential" in btype or floors >= 35:
        candidates = ["skyline", "twin_towers"] if floors >= 35 else ["skyline", "commercial"]
    elif "diagrid" in name.lower() or "spire" in name.lower() or floors >= 22:
        candidates = ["diagrid_curved", "twin_towers", "commercial", "skyline"]
    elif "industrial" in btype or "campus" in btype or "mixed" in btype:
        candidates = ["cantilever", "kairo", "commercial"]
    else:
        candidates = ["commercial", "diagrid_curved", "cantilever", "twin_towers", "kairo"]

    digest = hashlib.sha256(f"{name.strip().lower()}|{btype}|{floors}".encode("utf-8")).hexdigest()
    picked_key = candidates[int(digest[:8], 16) % len(candidates)]
    return FALLBACK_GALLERY[picked_key]


def resolve_building_architecture(
    name: str,
    location: Optional[str] = None,
    building_type: Optional[str] = None,
    num_floors: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Look up whether a real architectural structure matches `name`.
    Returns:
        {
          "card_image_url": str,
          "matched_real_building": bool,
          "real_title": Optional[str],
          "wiki_url": Optional[str],
          "summary": Optional[str],
          "floors_hint": Optional[int],
          "archetype": str,
          "facade_tint": str,
          "accent_tint": str,
          "has_spire": bool,
          "has_dome": bool,
          "has_skybridge": bool,
        }
    """
    clean_name = (name or "").strip()
    matched_summary: Optional[Dict[str, Any]] = None

    # 1. Exact title lookup on Wikipedia REST API
    if clean_name:
        quoted = urllib.parse.quote(clean_name.replace(" ", "_"))
        direct = _http_get_json(f"https://en.wikipedia.org/api/rest_v1/page/summary/{quoted}")
        if direct and _is_architectural_summary(direct) and _names_match(clean_name, direct.get("title", "")):
            img = (direct.get("originalimage") or direct.get("thumbnail") or {}).get("source")
            if img:
                matched_summary = direct

        # 2. Search fallback if direct title wasn't found (e.g. disambiguation like "Antilia" -> "Antilia (building)")
        if matched_summary is None:
            q_str = urllib.parse.quote(f"{clean_name} building")
            search_res = _http_get_json(
                f"https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch={q_str}&srlimit=4&format=json"
            )
            hits = ((search_res or {}).get("query") or {}).get("search") or []
            for hit in hits:
                title = hit.get("title") or ""
                if not _names_match(clean_name, title):
                    continue
                cand = _http_get_json(
                    f"https://en.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(title.replace(' ', '_'))}"
                )
                if cand and _is_architectural_summary(cand):
                    img = (cand.get("originalimage") or cand.get("thumbnail") or {}).get("source")
                    if img:
                        matched_summary = cand
                        break

    if matched_summary is not None:
        real_title = matched_summary.get("title") or clean_name
        extract = matched_summary.get("extract") or ""
        desc = matched_summary.get("description") or ""
        img_url = (
            (matched_summary.get("originalimage") or {}).get("source")
            or (matched_summary.get("thumbnail") or {}).get("source")
        )
        slug = re.sub(r"[^a-z0-9]+", "_", real_title.lower()).strip("_")[:48]
        h = hashlib.sha1(real_title.encode("utf-8")).hexdigest()[:8]
        local_img = _download_project_image(img_url, f"{slug}_{h}") if img_url else None

        archetype = _classify_archetype(real_title, f"{desc} {extract}", building_type or "", num_floors)
        floors_hint = _extract_floors_hint(extract)
        low_text = f"{real_title} {desc} {extract}".lower()

        return {
            "card_image_url": local_img or img_url or FALLBACK_GALLERY.get(archetype, FALLBACK_GALLERY["commercial"])["image_url"],
            "matched_real_building": True,
            "real_title": real_title,
            "wiki_url": ((matched_summary.get("content_urls") or {}).get("desktop") or {}).get("page"),
            "summary": extract[:360] if extract else desc,
            "floors_hint": floors_hint,
            "archetype": archetype,
            "facade_tint": "#93C5FD" if archetype in ("itc", "dome_monument") else "#38BDF8",
            "accent_tint": "#D8CAB4" if archetype in ("itc", "dome_monument") else "#CBD5E1",
            "has_spire": any(k in low_text for k in ("spire", "antenna", "pinnacle", "eiffel", "burj", "shard")),
            "has_dome": any(k in low_text for k in ("dome", "cupola", "rotunda", "taj mahal")),
            "has_skybridge": any(k in low_text for k in ("skybridge", "skybridge", "petronas", "skypark")),
        }

    # 3. No real-life match -> choose curated fallback visual + matching 3D archetype lookalike
    preset = _select_fallback_preset(clean_name or "Project", building_type, num_floors)
    arch = preset["archetype"]
    return {
        "card_image_url": preset["image_url"],
        "matched_real_building": False,
        "real_title": None,
        "wiki_url": None,
        "summary": None,
        "floors_hint": None,
        "archetype": arch,
        "facade_tint": preset["facade_tint"],
        "accent_tint": preset["accent_tint"],
        "has_spire": arch in ("skyline", "diagrid_curved"),
        "has_dome": arch == "itc",
        "has_skybridge": arch == "twin_towers",
    }
