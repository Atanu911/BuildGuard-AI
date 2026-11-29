import json
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import cv2
import numpy as np
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Image as RLImage
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.config import settings
from app.core.status_colors import get_status_meta

DEFECT_CLASSES = [
    {"id": "concrete_crack", "label": "Concrete Cracks", "default_severity": "critical"},
    {"id": "concrete_spalling", "label": "Concrete Spalling", "default_severity": "critical"},
    {"id": "surface_damage", "label": "Surface Damage", "default_severity": "warning"},
    {"id": "water_leakage", "label": "Water Leakage Stains", "default_severity": "warning"},
    {"id": "visible_corrosion", "label": "Visible Corrosion", "default_severity": "critical"},
    {"id": "concrete_flaking", "label": "Concrete Flaking", "default_severity": "warning"},
]

CLASS_LABEL_MAP = {c["id"]: c["label"] for c in DEFECT_CLASSES}


class BaseDefectDetector:
    """Abstract detector interface enabling drop-in replacement of CV/YOLO models."""

    def is_ready(self) -> bool:
        return False

    def predict(self, image_path: str) -> List[Dict[str, Any]]:
        raise NotImplementedError


class YOLODefectDetector(BaseDefectDetector):
    """YOLOv8 / PyTorch surface defect detector loaded from configurable weights path."""

    def __init__(self, weights_path: str):
        self.weights_path = weights_path

    def _packages_available(self) -> bool:
        try:
            import torch  # noqa: F401
            import ultralytics  # noqa: F401
            return True
        except ImportError:
            return False

    def is_ready(self) -> bool:
        return self._packages_available() and os.path.exists(self.weights_path)

    def predict(self, image_path: str) -> List[Dict[str, Any]]:
        if not self.is_ready():
            return []

        from ultralytics import YOLO  # type: ignore

        model = YOLO(self.weights_path)
        results = model.predict(source=image_path, conf=0.25, verbose=False)
        detections: List[Dict[str, Any]] = []

        for r in results:
            if r.boxes is None or len(r.boxes) == 0:
                continue
            h, w = r.orig_shape[:2]
            names = r.names or {}
            for box in r.boxes:
                xyxy = box.xyxy[0].tolist()
                conf = float(box.conf[0].item())
                cls_idx = int(box.cls[0].item())
                raw_name = str(names.get(cls_idx, f"class_{cls_idx}")).lower().replace(" ", "_")

                x1, y1, x2, y2 = xyxy
                bbox_x = max(0.0, min(1.0, x1 / max(1, w)))
                bbox_y = max(0.0, min(1.0, y1 / max(1, h)))
                bbox_w = max(0.01, min(1.0 - bbox_x, (x2 - x1) / max(1, w)))
                bbox_h = max(0.01, min(1.0 - bbox_y, (y2 - y1) / max(1, h)))

                sev = (
                    "critical"
                    if any(k in raw_name for k in ("crack", "spall", "corrosion")) or conf > 0.85
                    else "warning"
                )
                detections.append(
                    {
                        "category": raw_name if raw_name in CLASS_LABEL_MAP else "surface_damage",
                        "severity": sev,
                        "confidence": round(conf, 4),
                        "bbox_x": round(bbox_x, 4),
                        "bbox_y": round(bbox_y, 4),
                        "bbox_w": round(bbox_w, 4),
                        "bbox_h": round(bbox_h, 4),
                        "source": "yolo_model",
                        "description": f"YOLO detected {raw_name.replace('_', ' ')} ({conf * 100:.1f}% confidence).",
                    }
                )
        return detections


class DefectService:
    """Manages DefectVision model status, OpenCV image inspection utilities, annotations, and PDF reports."""

    @staticmethod
    def get_model_status() -> Dict[str, Any]:
        torch_installed = False
        yolo_installed = False
        try:
            import torch  # noqa: F401
            torch_installed = True
        except ImportError:
            pass
        try:
            import ultralytics  # noqa: F401
            yolo_installed = True
        except ImportError:
            pass

        weights_exists = os.path.exists(settings.YOLO_DEFECT_MODEL_PATH)
        model_ready = torch_installed and yolo_installed and weights_exists

        return {
            "model_ready": model_ready,
            "status": "ready" if model_ready else "pending_training",
            "torch_installed": torch_installed,
            "ultralytics_installed": yolo_installed,
            "opencv_installed": True,
            "opencv_version": cv2.__version__,
            "expected_weights_path": settings.YOLO_DEFECT_MODEL_PATH,
            "weights_present": weights_exists,
            "supported_classes": DEFECT_CLASSES,
            "integration_note": (
                "YOLOv8 defect weights loaded and ready for inference."
                if model_ready
                else "AI surface model status: Pending Training / Weights Placement. Install ultralytics + torch and place trained weights at YOLO_DEFECT_MODEL_PATH (backend/models/defect_yolo.pt) to enable automatic YOLO inference. OpenCV edge diagnostic preview and engineer defect pin annotation remain active without fake predictions."
            ),
        }

    @staticmethod
    def get_detector() -> BaseDefectDetector:
        return YOLODefectDetector(settings.YOLO_DEFECT_MODEL_PATH)

    @staticmethod
    def render_annotated_image(
        image_path: str,
        defects: List[Dict[str, Any]],
        output_path: str,
    ) -> Optional[str]:
        """Draw crisp status-colored bounding boxes & labels onto a construction photo using OpenCV."""
        img = cv2.imread(image_path)
        if img is None:
            return None
        h, w = img.shape[:2]

        bgr_map = {
            "critical": (68, 68, 239),   # #EF4444
            "warning": (21, 204, 250),   # #FACC15
            "correct": (94, 197, 34),    # #22C55E
            "missing": (175, 163, 156),  # #9CA3AF
        }

        for idx, d in enumerate(defects, start=1):
            bx = int(float(d.get("bbox_x", 0.0)) * w)
            by = int(float(d.get("bbox_y", 0.0)) * h)
            bw = int(float(d.get("bbox_w", 0.1)) * w)
            bh = int(float(d.get("bbox_h", 0.1)) * h)
            sev = (d.get("severity") or "warning").lower()
            color = bgr_map.get(sev, (21, 204, 250))

            cv2.rectangle(img, (bx, by), (bx + bw, by + bh), color, 3)
            cat_label = CLASS_LABEL_MAP.get(d.get("category", ""), d.get("category", "Defect"))
            conf_str = f" {d['confidence'] * 100:.0f}%" if d.get("confidence") is not None else " [PIN]"
            tag = f"#{idx} {cat_label}{conf_str}"

            (tw, th), _ = cv2.getTextSize(tag, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 2)
            label_y = max(th + 8, by)
            cv2.rectangle(img, (bx, label_y - th - 8), (bx + tw + 10, label_y + 2), color, -1)
            cv2.putText(
                img,
                tag,
                (bx + 5, label_y - 4),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                (15, 23, 42),
                2,
                cv2.LINE_AA,
            )

        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        cv2.imwrite(output_path, img, [cv2.IMWRITE_JPEG_QUALITY, 92])
        return output_path

    @staticmethod
    def generate_edge_diagnostic_preview(image_path: str, output_path: str) -> Optional[str]:
        """
        Compute a non-AI OpenCV Laplacian/Sobel edge saliency map to help engineers visually trace
        fine hairline cracks during manual review. Clearly distinguished from trained YOLO detections.
        """
        img = cv2.imread(image_path)
        if img is None:
            return None
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        blurred = cv2.GaussianBlur(gray, (3, 3), 0)
        edges = cv2.Canny(blurred, 45, 135)
        kernel = np.ones((3, 3), np.uint8)
        dilated = cv2.dilate(edges, kernel, iterations=1)
        heatmap = cv2.applyColorMap(cv2.GaussianBlur(dilated, (15, 15), 0), cv2.COLORMAP_JET)
        blended = cv2.addWeighted(img, 0.62, heatmap, 0.38, 0)

        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        cv2.imwrite(output_path, blended, [cv2.IMWRITE_JPEG_QUALITY, 90])
        return output_path

    @staticmethod
    def generate_defect_pdf_report(
        project_name: str,
        inspection_data: Dict[str, Any],
        defects: List[Dict[str, Any]],
        output_path: str,
    ) -> str:
        """Generate formal PDF DefectVision report with annotated photo & status breakdown."""
        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        doc = SimpleDocTemplate(
            output_path,
            pagesize=A4,
            topMargin=1.8 * cm,
            bottomMargin=1.8 * cm,
            leftMargin=1.8 * cm,
            rightMargin=1.8 * cm,
        )
        styles = getSampleStyleSheet()
        title_style = ParagraphStyle(
            "DVTitle",
            parent=styles["Title"],
            fontSize=20,
            textColor=colors.HexColor("#0B1220"),
            spaceAfter=6,
        )
        heading_style = ParagraphStyle(
            "DVHeading",
            parent=styles["Heading2"],
            fontSize=13,
            textColor=colors.HexColor("#0EA5E9"),
            spaceBefore=14,
            spaceAfter=8,
        )
        elements: List[Any] = [
            Paragraph("BuildGuard AI · DefectVision Report", title_style),
            Paragraph(f"Project: {project_name}", heading_style),
        ]

        meta = [
            ["Inspection Title:", inspection_data.get("title", "Surface Inspection")],
            ["Floor / Location:", f"Floor {inspection_data.get('floor_number', 1)} · {inspection_data.get('location_label') or 'Site Photo'}"],
            ["Linked 3D Component:", inspection_data.get("linked_component_id") or "Unlinked"],
            ["Model Engine Status:", f"{inspection_data.get('model_engine', 'yolo_pending_training')} ({inspection_data.get('model_status', 'pending_training')})"],
            ["Total Recorded Defects:", str(len(defects))],
            ["Generated At:", datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")],
        ]
        meta_tbl = Table(meta, colWidths=[4.8 * cm, 12.2 * cm])
        meta_tbl.setStyle(
            TableStyle(
                [
                    ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        elements.append(meta_tbl)
        elements.append(Spacer(1, 12))

        img_to_embed = inspection_data.get("annotated_image_path") or inspection_data.get("image_path")
        if img_to_embed and os.path.exists(img_to_embed):
            elements.append(Paragraph("Inspection Photography", heading_style))
            elements.append(RLImage(img_to_embed, width=15 * cm, height=9.5 * cm, kind="proportional"))
            elements.append(Spacer(1, 12))

        elements.append(Paragraph("Recorded Surface Defects", heading_style))
        if defects:
            rows = [["#", "Category", "Status", "Confidence / Source", "3D Component", "Description"]]
            for i, d in enumerate(defects, start=1):
                meta_s = get_status_meta(d.get("severity", "warning"))
                conf_txt = f"{d['confidence'] * 100:.1f}%" if d.get("confidence") is not None else "Manual Pin"
                rows.append(
                    [
                        str(i),
                        CLASS_LABEL_MAP.get(d.get("category", ""), d.get("category", "")),
                        meta_s["label"],
                        f"{conf_txt} ({d.get('source', 'pin')})",
                        d.get("linked_component_id") or "-",
                        (d.get("description") or "")[:45],
                    ]
                )
            tbl = Table(rows, colWidths=[0.8 * cm, 3.0 * cm, 3.2 * cm, 3.0 * cm, 2.5 * cm, 4.5 * cm])
            cmds = [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B1220")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
            for idx, d in enumerate(defects, start=1):
                m = get_status_meta(d.get("severity", "warning"))
                cmds.append(("TEXTCOLOR", (2, idx), (2, idx), colors.HexColor(m["hex"])))
                cmds.append(("FONTNAME", (2, idx), (2, idx), "Helvetica-Bold"))
            tbl.setStyle(TableStyle(cmds))
            elements.append(tbl)
        else:
            elements.append(
                Paragraph(
                    "No automated or manually pinned defects recorded for this inspection. "
                    f"(Model status: {inspection_data.get('model_status', 'pending_training')})",
                    styles["Normal"],
                )
            )

        elements.append(Spacer(1, 18))
        elements.append(
            Paragraph(
                "DISCLAIMER: DefectVision computer vision detections and engineer pins are decision-support aids. "
                "Licensed structural engineer verification is required prior to structural remediation.",
                ParagraphStyle("Disc", parent=styles["Normal"], fontSize=8, textColor=colors.gray),
            )
        )
        doc.build(elements)
        return output_path
