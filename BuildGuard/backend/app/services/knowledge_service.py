"""
BuildGuard AI - Live Wikipedia, Google Standards & buildingSMART openBIM Knowledge Service
Provides real-time Wikipedia REST API retrieval + Google engineering reference links +
buildingSMART openBIM Awards benchmarks for grounded engineering research.
"""

import logging
import urllib.parse
from typing import Any, Dict, List, Optional
import httpx

logger = logging.getLogger(__name__)

WIKIPEDIA_HEADERS = {
    "User-Agent": "BuildGuardAI/2.0 (Construction Digital Twin Engineering Platform; contact@buildguard.ai)"
}

# Verified engineering & openBIM fallback summaries when network is offline/restricted
FALLBACK_WIKI_CACHE: Dict[str, Dict[str, str]] = {
    "Building information modeling": {
        "title": "Building information modeling",
        "summary": (
            "Building information modeling (BIM) is a process supported by various tools, technologies and contracts "
            "involving the generation and management of digital representations of physical and functional characteristics "
            "of places, standardized via ISO 19650 and openBIM IFC schemas."
        ),
        "url": "https://en.wikipedia.org/wiki/Building_information_modeling",
    },
    "Industry Foundation Classes": {
        "title": "Industry Foundation Classes",
        "summary": (
            "The Industry Foundation Classes (IFC) data model is an open, neutral specification (ISO 16739) developed by "
            "buildingSMART to describe architectural, building and construction industry data across software platforms."
        ),
        "url": "https://en.wikipedia.org/wiki/Industry_Foundation_Classes",
    },
    "Digital twin": {
        "title": "Digital twin",
        "summary": (
            "A digital twin is a digital model of an intended or actual real-world physical product, system, or building "
            "that serves as the effectively indistinguishable digital counterpart for simulation, integration, testing, and live IoT monitoring."
        ),
        "url": "https://en.wikipedia.org/wiki/Digital_twin",
    },
    "Iterative closest point": {
        "title": "Iterative closest point",
        "summary": (
            "Iterative closest point (ICP) is an algorithm employed to minimize the difference between two clouds of points, "
            "widely used to align 3D LiDAR/photogrammetry construction scans to planned BIM coordinate frames."
        ),
        "url": "https://en.wikipedia.org/wiki/Iterative_closest_point",
    },
    "Concrete": {
        "title": "Concrete (Structural Curing & Maturity)",
        "summary": (
            "Concrete is a composite structural material whose compressive strength develops via cement hydration; "
            "ASTM C1074 concrete maturity sensors measure temperature-time history to verify safe formwork stripping."
        ),
        "url": "https://en.wikipedia.org/wiki/Concrete",
    },
    "Structural health monitoring": {
        "title": "Structural health monitoring",
        "summary": (
            "Structural health monitoring (SHM) involves observing and analyzing a structure over time using periodically sampled "
            "response measurements from tiltmeters, vibration accelerometers, and strain gauges to identify structural damage or drift."
        ),
        "url": "https://en.wikipedia.org/wiki/Structural_health_monitoring",
    },
    "Photogrammetry": {
        "title": "Photogrammetry",
        "summary": (
            "Photogrammetry is the science and technology of obtaining reliable spatial information about physical buildings and "
            "construction sites through recording, measuring, and triangulating overlapping photographic images."
        ),
        "url": "https://en.wikipedia.org/wiki/Photogrammetry",
    },
    "Tower crane": {
        "title": "Crane (Tower Crane Wind Limits)",
        "summary": (
            "Tower cranes are fixed hoisting machines used on high-rise construction sites; wind speed limits (typically 54–72 km/h) "
            "govern load chart restrictions and mandatory free-slewing weathervane shutdown protocols."
        ),
        "url": "https://en.wikipedia.org/wiki/Crane_(machine)",
    },
}

BUILDINGSMART_CASE_STUDIES = [
    {
        "id": "bsi-strucinspect",
        "title": "From Pixel to Pset: Digital Structural Inspection (VCE Vienna / STRUCINSPECT)",
        "category": "Technology Winner · Yearbook pp. 42-43",
        "relevance": "Converts AI-detected concrete cracks & spalling contours directly into IFC 4 Property Sets (Pset) & BCF damage catalogs.",
        "standard": "IFC 4, BCF v2.1, IfcOpenShell",
        "implemented_module": "Pixel-to-Pset IFC4 STEP Exporter + BCF v2.1 Engine",
    },
    {
        "id": "bsi-smartbridge",
        "title": "smartBRIDGE Hamburg — openBIM Digital Twin for Bridge Maintenance (MKP GmbH)",
        "category": "Asset Management Winner · Yearbook pp. 6-7",
        "relevance": "Links 10,000+ IFC objects with LiDAR as-built comparison & real-time K1-K4 structural health condition indicators.",
        "standard": "IFC 2x3, BCF, IDM, LiDAR Point Clouds",
        "implemented_module": "Condition Index K1-K4 & Performance Gap Monitor",
    },
    {
        "id": "bsi-obbi",
        "title": "OBBi: openBIM and Blockchain Integration (University of Hong Kong)",
        "category": "Professional Research Winner · Yearbook pp. 32-33",
        "relevance": "Computes Semantic Differential Transactions (SDT) of IFC element changes to anchor compact tamper-proof cryptographic hashes.",
        "standard": "IFC 2x3, IfcJSON, SDT SHA-256 Ledger",
        "implemented_module": "OBBi SDT Diff Engine & SHA-256 Audit Chain",
    },
    {
        "id": "bsi-ids",
        "title": "usBIM.ids — Machine-Readable IDS Validation (ACCA Software)",
        "category": "Technology Finalist · Yearbook pp. 46-47",
        "relevance": "Validates Level of Information Need (LOIN) and client exchange requirements automatically against IFC entities & bSDD.",
        "standard": "IDS v1.0, bSDD, BCF, IFC4",
        "implemented_module": "Automated IDS XML Compliance Validator",
    },
    {
        "id": "bsi-grosspeter",
        "title": "Grosspeter Tower: Performance Gap Analysis with Simulation (Siemens Schweiz)",
        "category": "Facilities Management Winner · Yearbook pp. 26-27",
        "relevance": "Connects IfcSensor telemetry to design simulation targets for real-time color-coded 3D performance gap visualization.",
        "standard": "IFC 2x3, IfcSensor, BACnet",
        "implemented_module": "Target vs Actual Telemetry Performance Gap Analyzer",
    },
    {
        "id": "bsi-yanjiang",
        "title": "Yan-Jiang Expressway G4216 — bSDD, IDM & IFC-CSV Megaproject (SCHDRI, China)",
        "category": "Design Winner · Yearbook pp. 20-21",
        "relevance": "Unifies terminology using buildingSMART Data Dictionary (bSDD) GUIDs & bulk IFC-CSV data exchange across 357,000+ elements.",
        "standard": "bSDD, IDM, IFC 4x2, IFC-CSV",
        "implemented_module": "Live bSDD Dictionary API & Bulk IFC-CSV Exporter",
    },
    {
        "id": "bsi-beijing-rail",
        "title": "Beijing-Zhangjiakou Smart High-Speed Railway (China Academy of Railway Sciences)",
        "category": "Construction Winner · Yearbook pp. 14-15",
        "relevance": "Applies ISO 19650 CDE, IDM, and COBie asset handover to save 144 schedule days and $2.36M across 174 km infrastructure.",
        "standard": "ISO 19650, COBie, IDM, IFC 2x3",
        "implemented_module": "COBie Handover Matrix & QTO Impact Estimator",
    },
    {
        "id": "bsi-helse-bergen",
        "title": "Haukeland University Hospital 'Glasblokkene' (Helse Bergen HF, Norway)",
        "category": "Construction Finalist · Yearbook pp. 16-17",
        "relevance": "Mandates openBIM IFC deliverables with TFM interdisciplinary tagging across 600+ site users for paperless field inspection.",
        "standard": "IFC 2x3, BCF, TFM Tagging",
        "implemented_module": "TFM Interdisciplinary Component & Sensor Tagging",
    },
    {
        "id": "bsi-randselva",
        "title": "Randselva Bridge — World's Longest Drawing-Free BIM Bridge (Sweco Norge)",
        "category": "Construction Finalist · Yearbook pp. 18-19",
        "relevance": "Built 100% from 57 IFC models (250,000+ structural objects, zero 2D paper drawings) with attribute-rich inspection workflows.",
        "standard": "IFC 2x3, BCF, Field Tablet BIM",
        "implemented_module": "Drawing-Free 3D Digital Twin & Field Inspection",
    },
    {
        "id": "bsi-auckland",
        "title": "Auckland Airport Foodstuffs HQ & Distribution Centre (New Zealand)",
        "category": "Handover Winner · Yearbook pp. 30-31",
        "relevance": "Resolved 965 as-built issues prior to handover using consolidated custom IFC property sets & mobile field validation.",
        "standard": "BCF, IFC 2x3, IFC 4, Asset Information Manual",
        "implemented_module": "As-Built Handover Checklist & Property Set Audit",
    },
    {
        "id": "bsi-xian-hbim",
        "title": "HBIM-SHM Structural Health Monitoring Platform (Xi'an Univ., China)",
        "category": "Professional Research Finalist · Yearbook pp. 36-37",
        "relevance": "Encodes structural damage & threshold ontology rules directly inside IFC models fed by real-time IoT sensor alerts.",
        "standard": "IFC 4.1, SWRL Ontology, IoT SHM",
        "implemented_module": "SWRL-Style Threshold Rule Evaluator",
    },
    {
        "id": "bsi-rome-twin",
        "title": "Dynamic Digital Twin BMS (University of Rome 'La Sapienza')",
        "category": "Student Research Finalist · Yearbook pp. 40-41",
        "relevance": "Merges real-time smart sensor readings directly into downloadable IFC snapshots to contextualize telemetry inside BIM geometry.",
        "standard": "IFC, Dynamic IfcSensor Properties",
        "implemented_module": "Enriched Dynamic IFC4 STEP Export",
    },
]

FALLBACK_BSDD_CLASSES: List[Dict[str, str]] = [
    {
        "referenceCode": "IfcColumn",
        "name": "Column",
        "parentClassName": "Built Element",
        "dictionaryName": "IFC 4.3",
        "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcColumn",
        "description": "Vertical structural load-bearing member subjected primarily to axial compression (ACI 117 / IS 456).",
    },
    {
        "referenceCode": "IfcBeam",
        "name": "Beam",
        "parentClassName": "Built Element",
        "dictionaryName": "IFC 4.3",
        "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcBeam",
        "description": "Horizontal or inclined structural member carrying transverse flexural and shear loads.",
    },
    {
        "referenceCode": "IfcSlab",
        "name": "Slab",
        "parentClassName": "Built Element",
        "dictionaryName": "IFC 4.3",
        "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSlab",
        "description": "Component enclosing a space vertically (floor slab, roof slab, or transfer deck).",
    },
    {
        "referenceCode": "IfcWall",
        "name": "Wall",
        "parentClassName": "Built Element",
        "dictionaryName": "IFC 4.3",
        "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWall",
        "description": "Vertical construction element bounding or subdividing building spaces and shear cores.",
    },
    {
        "referenceCode": "IfcSensor",
        "name": "Sensor",
        "parentClassName": "Distribution Control Element",
        "dictionaryName": "IFC 4.3",
        "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSensor",
        "description": "Device measuring physical quantities (strain, tilt, concrete maturity, vibration, wind speed) for Digital Twin SHM.",
    },
    {
        "referenceCode": "IfcSurfaceFeature",
        "name": "Surface Feature",
        "parentClassName": "Feature Element",
        "dictionaryName": "IFC 4.3",
        "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcSurfaceFeature",
        "description": "Surface anomaly or treatment modifier (used in Pixel-to-Pset to anchor concrete cracks, spalling, and efflorescence).",
    },
    {
        "referenceCode": "IfcPipeSegment",
        "name": "Pipe Segment",
        "parentClassName": "Distribution Flow Element",
        "dictionaryName": "IFC 4.3",
        "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcPipeSegment",
        "description": "Linear MEP conduit segment aligned via IfcAlignment / clash-checked against structural frames.",
    },
    {
        "referenceCode": "IfcBridge",
        "name": "Bridge",
        "parentClassName": "Facility",
        "dictionaryName": "IFC 4.3",
        "uri": "https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcBridge",
        "description": "Civil infrastructure asset spanned over obstacles using piers, abutments, girders, and deck slabs.",
    },
]


class KnowledgeService:
    """Retrieves real-time Wikipedia summaries, Google engineering links, and buildingSMART benchmarks."""

    @staticmethod
    def map_query_to_wiki_topic(query: str) -> str:
        q = query.lower()
        if any(w in q for w in ("ifc", "openbim", "ids", "bcf")):
            return "Industry Foundation Classes"
        if any(w in q for w in ("bim", "schedule", "4d", "model")):
            return "Building information modeling"
        if any(w in q for w in ("icp", "align", "point cloud", "lidar", "deviation")):
            return "Iterative closest point"
        if any(w in q for w in ("photogrammetry", "smart scan", "drone", "camera", "sfm")):
            return "Photogrammetry"
        if any(w in q for w in ("cure", "curing", "maturity", "concrete", "astm", "crack", "spall")):
            return "Concrete"
        if any(w in q for w in ("sensor", "tilt", "vibration", "iot", "shm", "health")):
            return "Structural health monitoring"
        if any(w in q for w in ("crane", "wind", "hoist")):
            return "Crane (machine)"
        if any(w in q for w in ("twin", "telemetry", "gap")):
            return "Digital twin"
        return query.strip()[:80] or "Digital twin"

    @classmethod
    def fetch_wikipedia_knowledge(cls, query: str, limit: int = 2) -> Dict[str, Any]:
        """
        Attempts real live lookup via Wikipedia REST API & MediaWiki Search API,
        falling back cleanly to verified cached engineering summaries if offline.
        """
        mapped_topic = cls.map_query_to_wiki_topic(query)
        articles: List[Dict[str, Any]] = []
        live_fetched = False

        try:
            with httpx.Client(timeout=3.5, headers=WIKIPEDIA_HEADERS, follow_redirects=True) as client:
                # 1. Search Wikipedia API
                search_url = "https://en.wikipedia.org/w/api.php"
                s_resp = client.get(
                    search_url,
                    params={
                        "action": "query",
                        "list": "search",
                        "srsearch": mapped_topic,
                        "format": "json",
                        "srlimit": limit,
                    },
                )
                titles: List[str] = []
                if s_resp.status_code == 200:
                    hits = s_resp.json().get("query", {}).get("search", [])
                    titles = [h["title"] for h in hits if h.get("title")]

                if not titles:
                    titles = [mapped_topic]

                for title in titles[:limit]:
                    encoded = urllib.parse.quote(title.replace(" ", "_"))
                    sum_url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{encoded}"
                    r = client.get(sum_url)
                    if r.status_code == 200:
                        data = r.json()
                        extract = data.get("extract")
                        if extract:
                            live_fetched = True
                            articles.append({
                                "title": data.get("title", title),
                                "summary": extract[:420] + ("..." if len(extract) > 420 else ""),
                                "url": data.get("content_urls", {}).get("desktop", {}).get(
                                    "page", f"https://en.wikipedia.org/wiki/{encoded}"
                                ),
                                "source": "Wikipedia Live REST API",
                            })
        except Exception as exc:
            logger.debug(f"Wikipedia live lookup skipped/offline: {exc}")

        if not articles:
            cached = FALLBACK_WIKI_CACHE.get(mapped_topic) or FALLBACK_WIKI_CACHE.get("Digital twin")
            if cached:
                articles.append({
                    "title": cached["title"],
                    "summary": cached["summary"],
                    "url": cached["url"],
                    "source": "Wikipedia Verified Offline Cache",
                })

        # Build Google Search, Google Scholar, and buildingSMART reference links
        google_q = urllib.parse.quote(f"{query} structural engineering standard")
        scholar_q = urllib.parse.quote(f"{mapped_topic} construction digital twin")

        # Match relevant buildingSMART award case study
        q_low = query.lower()
        matched_cases = [
            cs
            for cs in BUILDINGSMART_CASE_STUDIES
            if any(k in (cs["title"] + " " + cs["relevance"]).lower() for k in q_low.split()[:4] if len(k) > 3)
        ] or BUILDINGSMART_CASE_STUDIES[:2]

        return {
            "query": query,
            "resolved_topic": mapped_topic,
            "live_wikipedia_connected": live_fetched,
            "wikipedia_articles": articles,
            "web_links": {
                "google_search": f"https://www.google.com/search?q={google_q}",
                "google_scholar": f"https://scholar.google.com/scholar?q={scholar_q}",
                "wikipedia_search": f"https://en.wikipedia.org/wiki/Special:Search?search={urllib.parse.quote(mapped_topic)}",
                "buildingsmart_standards": "https://technical.buildingsmart.org/standards/",
            },
            "buildingsmart_benchmarks": matched_cases[:3],
        }

    @classmethod
    def search_bsdd_classes(
        cls, query: str, ifc_only: bool = True, limit: int = 8
    ) -> Dict[str, Any]:
        """
        Live lookup against buildingSMART Data Dictionary (bSDD REST API v1).
        Uses zero-key public endpoint https://api.bsdd.buildingsmart.org/api/Class/Search/v1
        with curated IFC 4.3 dictionary fallback when offline or unreachable.
        """
        cleaned = (query or "").strip() or "column"
        live_connected = False
        results: List[Dict[str, str]] = []

        params: Dict[str, Any] = {"SearchText": cleaned}
        if ifc_only:
            params["DictionaryUris"] = "https://identifier.buildingsmart.org/uri/buildingsmart/ifc"

        try:
            with httpx.Client(timeout=4.0, headers=WIKIPEDIA_HEADERS, follow_redirects=True) as client:
                resp = client.get(
                    "https://api.bsdd.buildingsmart.org/api/Class/Search/v1",
                    params=params,
                )
                if resp.status_code == 200:
                    data = resp.json()
                    raw_classes = data.get("classes") or []
                    for c in raw_classes[:limit]:
                        results.append({
                            "referenceCode": str(c.get("referenceCode") or c.get("name") or "IfcBuildingElement"),
                            "name": str(c.get("name") or ""),
                            "parentClassName": str(c.get("parentClassName") or "IFC Entity"),
                            "dictionaryName": str(c.get("dictionaryName") or "IFC"),
                            "uri": str(c.get("uri") or ""),
                            "description": str(c.get("description") or "Standard buildingSMART IFC entity definition.")[:260],
                        })
                    if results:
                        live_connected = True
        except Exception as exc:
            logger.debug(f"bSDD live API fallback triggered: {exc}")

        if not results:
            q_low = cleaned.lower()
            matched = [
                c
                for c in FALLBACK_BSDD_CLASSES
                if q_low in c["referenceCode"].lower()
                or q_low in c["name"].lower()
                or q_low in c["description"].lower()
            ]
            results = (matched or FALLBACK_BSDD_CLASSES)[:limit]

        return {
            "query": cleaned,
            "ifc_only": ifc_only,
            "live_bsdd_connected": live_connected,
            "source": (
                "buildingSMART Data Dictionary Live API (api.bsdd.buildingsmart.org)"
                if live_connected
                else "buildingSMART IFC 4.3 Verified Offline Dictionary"
            ),
            "count": len(results),
            "classes": results,
        }
