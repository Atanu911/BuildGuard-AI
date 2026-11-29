from typing import Dict, List, Optional
from app.core.status_colors import get_status_meta


class ClassificationService:
    """Deviation classification engine with configurable tolerances."""

    DEFAULT_TOLERANCES = {
        "column": {"correct": 10, "warning": 25, "critical": 50},
        "beam": {"correct": 10, "warning": 25, "critical": 50},
        "wall": {"correct": 15, "warning": 30, "critical": 60},
        "slab": {"correct": 15, "warning": 30, "critical": 60},
        "door": {"correct": 10, "warning": 20, "critical": 40},
        "window": {"correct": 10, "warning": 20, "critical": 40},
        "pipe": {"correct": 5, "warning": 15, "critical": 30},
        "duct": {"correct": 10, "warning": 25, "critical": 50},
        "default": {"correct": 10, "warning": 25, "critical": 50},
    }

    @staticmethod
    def classify(magnitude_mm: float, component_type: str = "default",
                 tolerances: Optional[Dict] = None) -> Dict:
        """Classify a deviation and return severity with confidence."""
        tol = (tolerances or ClassificationService.DEFAULT_TOLERANCES)
        thresholds = tol.get(component_type.lower(), tol.get("default"))

        if magnitude_mm <= thresholds["correct"]:
            severity = "correct"
            confidence = 1.0 - (magnitude_mm / thresholds["correct"]) * 0.1
        elif magnitude_mm <= thresholds["warning"]:
            severity = "warning"
            ratio = (magnitude_mm - thresholds["correct"]) / (thresholds["warning"] - thresholds["correct"])
            confidence = 0.7 + ratio * 0.2
        elif magnitude_mm <= thresholds["critical"]:
            severity = "critical"
            ratio = (magnitude_mm - thresholds["warning"]) / (thresholds["critical"] - thresholds["warning"])
            confidence = 0.8 + ratio * 0.15
        else:
            severity = "critical"
            confidence = 0.95

        status_meta = get_status_meta(severity)
        return {
            "severity": severity,
            "status_code": status_meta["code"],
            "status_label": status_meta["label"],
            "status_color": status_meta["hex"],
            "confidence": min(1.0, max(0.0, confidence)),
            "magnitude_mm": magnitude_mm,
            "component_type": component_type,
            "threshold_used": thresholds,
            "description": ClassificationService._get_description(severity, magnitude_mm, component_type)
        }

    @staticmethod
    def _get_description(severity: str, magnitude_mm: float, component_type: str) -> str:
        """Generate human-readable description."""
        if severity == "correct":
            return f"{component_type.title()} within tolerance ({magnitude_mm:.1f}mm deviation)"
        elif severity == "warning":
            return f"{component_type.title()} shows minor deviation of {magnitude_mm:.1f}mm - requires monitoring"
        elif severity == "critical":
            return f"{component_type.title()} has critical deviation of {magnitude_mm:.1f}mm - immediate inspection required"
        elif severity == "missing":
            return f"{component_type.title()} not detected in scan - may be missing or occluded"
        else:
            return f"{component_type.title()} status uncertain - insufficient data for classification"

    @staticmethod
    def classify_batch(deviations: List[Dict], tolerances: Optional[Dict] = None) -> List[Dict]:
        """Classify a batch of deviations."""
        results = []
        for dev in deviations:
            magnitude = dev.get('deviation_magnitude_mm', 0)
            comp_type = dev.get('component_type', 'default')
            classification = ClassificationService.classify(magnitude, comp_type, tolerances)
            results.append({**dev, **classification})
        return results

    @staticmethod
    def get_summary(classified_deviations: List[Dict]) -> Dict:
        """Get summary statistics of classified deviations."""
        summary = {"correct": 0, "warning": 0, "critical": 0, "missing": 0, "uncertain": 0, "total": len(classified_deviations)}
        for dev in classified_deviations:
            sev = dev.get('severity', 'uncertain')
            summary[sev] = summary.get(sev, 0) + 1
        return summary
