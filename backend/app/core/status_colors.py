"""
Centralized 4-color inspection status system shared across 3D deviations,
4D progress, DefectVision, PDF/JSON reports, and AI Inspector.
"""

from typing import Dict

STATUS_COLOR_CONFIG: Dict[str, Dict[str, str]] = {
    "correct": {
        "key": "correct",
        "code": "GREEN",
        "label": "Construction Matches",
        "hex": "#22C55E",
        "meaning": "The actual construction matches the approved model within configured engineering tolerance.",
    },
    "warning": {
        "key": "warning",
        "code": "YELLOW",
        "label": "Minor Deviation",
        "hex": "#FACC15",
        "meaning": "A minor geometric deviation has been identified and requires monitoring.",
    },
    "critical": {
        "key": "critical",
        "code": "RED",
        "label": "Critical Deviation",
        "hex": "#EF4444",
        "meaning": "A significant deviation has been detected and requires engineering review.",
    },
    "missing": {
        "key": "missing",
        "code": "GRAY",
        "label": "Missing or Unmatched Component",
        "hex": "#9CA3AF",
        "meaning": "A planned component could not be matched with the actual scan or reliably classified.",
    },
    "uncertain": {
        "key": "missing",
        "code": "GRAY",
        "label": "Missing or Unmatched Component",
        "hex": "#9CA3AF",
        "meaning": "A planned component could not be matched with the actual scan or reliably classified.",
    },
}


def get_status_meta(severity: str) -> Dict[str, str]:
    key = (severity or "missing").lower()
    if key == "info":
        key = "correct"
    return STATUS_COLOR_CONFIG.get(key, STATUS_COLOR_CONFIG["missing"])
