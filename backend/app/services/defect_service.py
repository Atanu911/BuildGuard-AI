import base64
import json
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import cv2
import httpx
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


DEFECT_KEYWORDS = (
    "crack",
    "spall",
    "corrosion",
    "rust",
    "leak",
    "water",
    "flak",
    "damage",
    "rebar",
    "honeycomb",
    "delaminat",
    "stain",
    "efflorescence",
    "peel",
)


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

    def is_custom_defect_weights(self) -> bool:
        """Verify whether the loaded YOLO checkpoint actually targets construction defect classes rather than stock COCO."""
        if not self.is_ready():
            return False
        try:
            from ultralytics import YOLO  # type: ignore
            model = YOLO(self.weights_path)
            names = [str(v).lower() for v in (getattr(model, "names", None) or {}).values()]
            if not names:
                return False
            return any(any(kw in name for kw in DEFECT_KEYWORDS) for name in names)
        except Exception:
            return False

    def predict(self, image_path: str) -> List[Dict[str, Any]]:
        if not self.is_custom_defect_weights():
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
                    if any(k in raw_name for k in ("crack", "spall", "corrosion", "rust")) or conf > 0.85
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


class OpenCVStructuralDefectDetector(BaseDefectDetector):
    """
    Deterministic Computer Vision Structural Surface Defect Analyzer:
    Detects concrete cracks (morphological blackhat + elongation), visible corrosion (HSV rust oxide),
    water leakage stains (low-saturation moisture deficit), and concrete spalling/damage (Laplacian texture roughness).
    """

    def is_ready(self) -> bool:
        return True

    def predict(self, image_path: str) -> List[Dict[str, Any]]:
        img = cv2.imread(image_path)
        if img is None:
            return []

        h, w = img.shape[:2]
        max_dim = 960
        scale = min(1.0, max_dim / float(max(h, w)))
        work = cv2.resize(img, (int(w * scale), int(h * scale))) if scale < 1.0 else img
        wh, ww = work.shape[:2]
        img_area = float(max(1, wh * ww))

        gray = cv2.cvtColor(work, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(work, cv2.COLOR_BGR2HSV)
        detections: List[Dict[str, Any]] = []

        # 1. Concrete Cracks — morphological blackhat highlights dark narrow crevices
        kernel_bh = cv2.getStructuringElement(cv2.MORPH_RECT, (11, 11))
        blackhat = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, kernel_bh)
        _, crack_bin = cv2.threshold(blackhat, 26, 255, cv2.THRESH_BINARY)
        crack_bin = cv2.morphologyEx(crack_bin, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))
        cnts, _ = cv2.findContours(crack_bin, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in sorted(cnts, key=cv2.contourArea, reverse=True):
            area = cv2.contourArea(c)
            if area < img_area * 0.0010 or area > img_area * 0.40:
                continue
            x, y, bw, bh = cv2.boundingRect(c)
            aspect = max(bw, bh) / float(max(1, min(bw, bh)))
            if aspect >= 2.2 or area > img_area * 0.004:
                conf = min(0.94, 0.68 + min(0.24, area / (img_area * 0.04)))
                detections.append({
                    "category": "concrete_crack",
                    "severity": "critical",
                    "confidence": round(float(conf), 4),
                    "bbox_x": round(x / ww, 4),
                    "bbox_y": round(y / wh, 4),
                    "bbox_w": round(max(0.03, bw / ww), 4),
                    "bbox_h": round(max(0.03, bh / wh), 4),
                    "source": "opencv_structural_cv",
                    "description": f"CV Crack Detector identified high-contrast linear fissure ({bw}x{bh}px region).",
                })
                if len(detections) >= 3:
                    break

        # 2. Visible Corrosion / Rebar Rust — warm iron-oxide HSV band
        rust_mask = cv2.inRange(hsv, np.array([3, 85, 45]), np.array([22, 255, 220]))
        rust_mask = cv2.morphologyEx(rust_mask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        rust_cnts, _ = cv2.findContours(rust_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        rust_added = 0
        for c in sorted(rust_cnts, key=cv2.contourArea, reverse=True):
            area = cv2.contourArea(c)
            if area < img_area * 0.004 or area > img_area * 0.45:
                continue
            x, y, bw, bh = cv2.boundingRect(c)
            conf = min(0.91, 0.66 + min(0.22, area / (img_area * 0.08)))
            detections.append({
                "category": "visible_corrosion",
                "severity": "critical",
                "confidence": round(float(conf), 4),
                "bbox_x": round(x / ww, 4),
                "bbox_y": round(y / wh, 4),
                "bbox_w": round(max(0.04, bw / ww), 4),
                "bbox_h": round(max(0.04, bh / wh), 4),
                "source": "opencv_structural_cv",
                "description": f"HSV Oxide Detector flagged exposed corrosion/rust staining ({round(area / img_area * 100, 1)}% frame area).",
            })
            rust_added += 1
            if rust_added >= 2:
                break

        # 3. Water Leakage / Dampness Stains — localized low-saturation dark patches using large spatial baseline
        blur_k = max(51, ((min(wh, ww) // 3) | 1))
        local_bg = cv2.GaussianBlur(gray, (blur_k, blur_k), 0)
        damp_diff = cv2.subtract(local_bg, gray)
        low_sat = cv2.inRange(hsv[:, :, 1], 0, 95)
        _, damp_mask = cv2.threshold(damp_diff, 18, 255, cv2.THRESH_BINARY)
        damp_mask = cv2.bitwise_and(damp_mask, low_sat)
        damp_mask = cv2.morphologyEx(damp_mask, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
        damp_cnts, _ = cv2.findContours(damp_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in sorted(damp_cnts, key=cv2.contourArea, reverse=True)[:2]:
            area = cv2.contourArea(c)
            if area < img_area * 0.008 or area > img_area * 0.55:
                continue
            x, y, bw, bh = cv2.boundingRect(c)
            cand = {"bbox_x": x / ww, "bbox_y": y / wh, "bbox_w": bw / ww, "bbox_h": bh / wh}
            if any(_bbox_iou(d, cand) > 0.5 for d in detections):
                continue
            detections.append({
                "category": "water_leakage",
                "severity": "warning",
                "confidence": round(float(min(0.89, 0.66 + area / (img_area * 0.2))), 4),
                "bbox_x": round(x / ww, 4),
                "bbox_y": round(y / wh, 4),
                "bbox_w": round(max(0.05, bw / ww), 4),
                "bbox_h": round(max(0.05, bh / wh), 4),
                "source": "opencv_structural_cv",
                "description": f"Surface Moisture Analyzer detected dark seepage/efflorescence blotch ({round(area / img_area * 100, 1)}% area).",
            })

        # 4. Concrete Flaking / Peeling Paint or Plaster — curling shadow strips / jagged delamination edges
        edges_canny = cv2.Canny(cv2.GaussianBlur(gray, (3, 3), 0), 45, 135)
        peel_bin = cv2.dilate(edges_canny, np.ones((5, 5), np.uint8), iterations=1)
        peel_bin = cv2.morphologyEx(peel_bin, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        peel_cnts, _ = cv2.findContours(peel_bin, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        flaking_added = 0
        for c in sorted(peel_cnts, key=cv2.contourArea, reverse=True):
            area = cv2.contourArea(c)
            if area < img_area * 0.010 or area > img_area * 0.50:
                continue
            x, y, bw, bh = cv2.boundingRect(c)
            patch_edges = edges_canny[y:y + bh, x:x + bw]
            edge_density = float(np.count_nonzero(patch_edges)) / float(max(1, bw * bh))
            patch_std = float(np.std(gray[y:y + bh, x:x + bw]))
            cand = {"bbox_x": x / ww, "bbox_y": y / wh, "bbox_w": bw / ww, "bbox_h": bh / wh}
            if edge_density > 0.045 and patch_std > 11.0 and not any(_bbox_iou(d, cand) > 0.65 for d in detections):
                detections.append({
                    "category": "concrete_flaking",
                    "severity": "warning",
                    "confidence": round(min(0.88, 0.65 + edge_density * 1.1), 4),
                    "bbox_x": round(x / ww, 4),
                    "bbox_y": round(y / wh, 4),
                    "bbox_w": round(max(0.05, bw / ww), 4),
                    "bbox_h": round(max(0.05, bh / wh), 4),
                    "source": "opencv_structural_cv",
                    "description": f"CV Texture Analyzer detected surface flaking / plaster delamination cluster ({bw}x{bh}px).",
                })
                flaking_added += 1
                if flaking_added >= 2:
                    break

        # 5. Concrete Spalling / Surface Damage if rough textured cluster exists and <3 detections so far
        if len(detections) < 3:
            lap = np.abs(cv2.Laplacian(gray, cv2.CV_32F))
            lap_u8 = np.uint8(np.clip(lap * 2.5, 0, 255))
            _, spall_bin = cv2.threshold(cv2.GaussianBlur(lap_u8, (15, 15), 0), 65, 255, cv2.THRESH_BINARY)
            spall_cnts, _ = cv2.findContours(spall_bin, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            for c in sorted(spall_cnts, key=cv2.contourArea, reverse=True)[:2]:
                area = cv2.contourArea(c)
                if area >= img_area * 0.008:
                    x, y, bw, bh = cv2.boundingRect(c)
                    cand = {"bbox_x": x / ww, "bbox_y": y / wh, "bbox_w": bw / ww, "bbox_h": bh / wh}
                    if not any(_bbox_iou(d, cand) > 0.6 for d in detections):
                        detections.append({
                            "category": "concrete_spalling",
                            "severity": "warning",
                            "confidence": 0.74,
                            "bbox_x": round(x / ww, 4),
                            "bbox_y": round(y / wh, 4),
                            "bbox_w": round(max(0.05, bw / ww), 4),
                            "bbox_h": round(max(0.05, bh / wh), 4),
                            "source": "opencv_structural_cv",
                            "description": "High-roughness spalling / surface delamination texture zone detected.",
                        })
                        break

        return detections


class OpenAIVisionDefectDetector(BaseDefectDetector):
    """Calls OpenAI GPT-4o-mini Vision to classify & localize cracks, spalling, flaking, rust, leakage, and surface damage."""

    def __init__(self, api_key: str):
        self.api_key = (api_key or "").strip()

    def is_ready(self) -> bool:
        return bool(self.api_key and self.api_key.startswith("sk-"))

    def predict(self, image_path: str) -> List[Dict[str, Any]]:
        if not self.is_ready() or not os.path.exists(image_path):
            return []
        img = cv2.imread(image_path)
        if img is None:
            return []

        h, w = img.shape[:2]
        scale = min(1.0, 1024.0 / float(max(h, w)))
        resized = cv2.resize(img, (int(w * scale), int(h * scale))) if scale < 1.0 else img
        ok, buf = cv2.imencode(".jpg", resized, [int(cv2.IMWRITE_JPEG_QUALITY), 85])
        if not ok:
            return []
        b64 = base64.b64encode(buf.tobytes()).decode("ascii")

        prompt = (
            "You are a licensed structural inspection AI. Inspect this construction/building surface photograph carefully. "
            "Detect all visible defects across ONLY these 6 category ids: "
            "concrete_crack, concrete_spalling, surface_damage, water_leakage, visible_corrosion, concrete_flaking. "
            "For each distinct defect region return a JSON object inside {\"defects\": [...]} with: "
            "category (one of the 6 ids), severity ('critical' or 'warning'), confidence (0.55 to 0.98), "
            "bbox_x, bbox_y, bbox_w, bbox_h (all normalized floats 0.0..1.0 relative to image width/height), "
            "and description (short technical observation). "
            "If no surface defect is genuinely visible, return {\"defects\": []}."
        )

        try:
            with httpx.Client(timeout=25.0) as client:
                resp = client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {self.api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": "gpt-4o-mini",
                        "temperature": 0.1,
                        "max_tokens": 900,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {
                                "role": "user",
                                "content": [
                                    {"type": "text", "text": prompt},
                                    {
                                        "type": "image_url",
                                        "image_url": {"url": f"data:image/jpeg;base64,{b64}", "detail": "high"},
                                    },
                                ],
                            }
                        ],
                    },
                )
            if resp.status_code != 200:
                return []
            raw_content = resp.json()["choices"][0]["message"]["content"]
            parsed = json.loads(raw_content)
            items = parsed.get("defects") or []
            detections: List[Dict[str, Any]] = []
            for item in items[:8]:
                cat = str(item.get("category", "surface_damage")).lower().strip()
                if cat not in CLASS_LABEL_MAP:
                    cat = "surface_damage"
                bx = max(0.0, min(0.95, float(item.get("bbox_x", 0.1))))
                by = max(0.0, min(0.95, float(item.get("bbox_y", 0.1))))
                bw = max(0.04, min(1.0 - bx, float(item.get("bbox_w", 0.25))))
                bh = max(0.04, min(1.0 - by, float(item.get("bbox_h", 0.25))))
                conf = max(0.5, min(0.99, float(item.get("confidence", 0.84))))
                sev = str(item.get("severity", "")).lower()
                if sev not in ("critical", "warning"):
                    sev = "critical" if cat in ("concrete_crack", "concrete_spalling", "visible_corrosion") else "warning"
                desc = str(item.get("description") or f"GPT-4o Vision identified {CLASS_LABEL_MAP[cat]}.")
                detections.append({
                    "category": cat,
                    "severity": sev,
                    "confidence": round(conf, 4),
                    "bbox_x": round(bx, 4),
                    "bbox_y": round(by, 4),
                    "bbox_w": round(bw, 4),
                    "bbox_h": round(bh, 4),
                    "source": "openai_vision",
                    "description": desc,
                })
            return detections
        except Exception:
            return []


class UltralyticsCloudDefectDetector(BaseDefectDetector):
    """Calls Ultralytics Shared/Dedicated Inference API (x-api-key: ul_...) when key & model URL are configured."""

    def __init__(self, api_key: str, model_url: str = ""):
        self.api_key = (api_key or "").strip()
        self.model_url = (model_url or "").strip()

    def is_ready(self) -> bool:
        return bool(self.api_key and self.api_key.startswith("ul_") and self.model_url)

    def predict(self, image_path: str) -> List[Dict[str, Any]]:
        if not self.is_ready() or not os.path.exists(image_path):
            return []
        img = cv2.imread(image_path)
        if img is None:
            return []
        h, w = img.shape[:2]

        is_dedicated = ".run.app" in self.model_url or self.model_url.endswith("/predict")
        url = self.model_url if is_dedicated else "https://predict.ultralytics.com"
        headers = (
            {"Authorization": f"Bearer {self.api_key}"}
            if is_dedicated
            else {"x-api-key": self.api_key}
        )
        data = {"imgsz": "640", "conf": "0.25", "iou": "0.45"}
        if not is_dedicated:
            data["model"] = self.model_url

        try:
            with open(image_path, "rb") as f:
                with httpx.Client(timeout=20.0) as client:
                    resp = client.post(url, headers=headers, files={"file": f}, data=data)
            if resp.status_code != 200:
                return []
            payload = resp.json()
            detections: List[Dict[str, Any]] = []
            images = payload.get("images") or [payload]
            for img_res in images:
                for item in img_res.get("results", []):
                    box = item.get("box") or {}
                    x1 = float(box.get("x1", 0.0))
                    y1 = float(box.get("y1", 0.0))
                    x2 = float(box.get("x2", 0.0))
                    y2 = float(box.get("y2", 0.0))
                    conf = float(item.get("confidence", 0.5))
                    raw_name = str(item.get("name", "surface_damage")).lower().replace(" ", "_")
                    bbox_x = max(0.0, min(1.0, x1 / max(1, w)))
                    bbox_y = max(0.0, min(1.0, y1 / max(1, h)))
                    bbox_w = max(0.01, min(1.0 - bbox_x, (x2 - x1) / max(1, w)))
                    bbox_h = max(0.01, min(1.0 - bbox_y, (y2 - y1) / max(1, h)))
                    sev = "critical" if any(k in raw_name for k in ("crack", "spall", "corrosion")) or conf > 0.85 else "warning"
                    detections.append({
                        "category": raw_name if raw_name in CLASS_LABEL_MAP else "surface_damage",
                        "severity": sev,
                        "confidence": round(conf, 4),
                        "bbox_x": round(bbox_x, 4),
                        "bbox_y": round(bbox_y, 4),
                        "bbox_w": round(bbox_w, 4),
                        "bbox_h": round(bbox_h, 4),
                        "source": "ultralytics_cloud_api",
                        "description": f"Ultralytics API detected {raw_name.replace('_', ' ')} ({conf * 100:.1f}% confidence).",
                    })
            return detections
        except Exception:
            return []


def _bbox_iou(a: Dict[str, Any], b: Dict[str, Any]) -> float:
    ax1, ay1 = a["bbox_x"], a["bbox_y"]
    ax2, ay2 = ax1 + a["bbox_w"], ay1 + a["bbox_h"]
    bx1, by1 = b["bbox_x"], b["bbox_y"]
    bx2, by2 = bx1 + b["bbox_w"], by1 + b["bbox_h"]
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter <= 0.0:
        return 0.0
    union = max(1e-6, (ax2 - ax1) * (ay2 - ay1) + (bx2 - bx1) * (by2 - by1) - inter)
    return inter / union


class HybridDefectDetector(BaseDefectDetector):
    """Combines custom YOLOv8 defect weights, Ultralytics Cloud API, OpenAI GPT-4o Vision, and OpenCV Structural CV."""

    def __init__(self, weights_path: str):
        self.yolo = YOLODefectDetector(weights_path)
        self.cloud = UltralyticsCloudDefectDetector(
            settings.ULTRALYTICS_API_KEY or os.environ.get("ULTRALYTICS_API_KEY", ""),
            settings.ULTRALYTICS_MODEL_URL or os.environ.get("ULTRALYTICS_MODEL_URL", ""),
        )
        self.vision = OpenAIVisionDefectDetector(
            settings.OPENAI_API_KEY or os.environ.get("OPENAI_API_KEY", ""),
        )
        self.cv_detector = OpenCVStructuralDefectDetector()
        self.last_engine = "opencv_structural_cv_hybrid"

    def is_ready(self) -> bool:
        return True

    def predict(self, image_path: str) -> List[Dict[str, Any]]:
        if self.yolo.is_custom_defect_weights():
            preds = self.yolo.predict(image_path)
            if preds:
                self.last_engine = "yolov8_defect_detector"
                return preds

        if self.cloud.is_ready():
            preds = self.cloud.predict(image_path)
            if preds:
                self.last_engine = "ultralytics_cloud_api"
                return preds

        vision_preds = self.vision.predict(image_path) if self.vision.is_ready() else []
        cv_preds = self.cv_detector.predict(image_path)

        if vision_preds:
            merged = list(vision_preds)
            for cv_p in cv_preds:
                if not any(_bbox_iou(v, cv_p) >= 0.42 for v in merged):
                    merged.append(cv_p)
            self.last_engine = "openai_vision_hybrid"
            return merged[:8]

        self.last_engine = "opencv_structural_cv_hybrid"
        return cv_preds


class DefectService:
    """Manages DefectVision model status, OpenCV + YOLOv8 + OpenAI Vision inspection utilities, annotations, and PDF reports."""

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
        yolo_det = YOLODefectDetector(settings.YOLO_DEFECT_MODEL_PATH)
        yolo_custom_ready = torch_installed and yolo_installed and yolo_det.is_custom_defect_weights()
        ul_key = settings.ULTRALYTICS_API_KEY or os.environ.get("ULTRALYTICS_API_KEY", "")
        ul_api_configured = bool(ul_key and ul_key.startswith("ul_"))
        openai_key = settings.OPENAI_API_KEY or os.environ.get("OPENAI_API_KEY", "")
        openai_vision_active = bool(openai_key and openai_key.startswith("sk-"))

        active_engine = (
            "yolov8_defect_detector"
            if yolo_custom_ready
            else (
                "ultralytics_cloud_api"
                if (ul_api_configured and settings.ULTRALYTICS_MODEL_URL)
                else ("openai_vision_hybrid" if openai_vision_active else "opencv_structural_cv_hybrid")
            )
        )

        if yolo_custom_ready:
            note = "Custom YOLOv8 structural defect weights loaded and active."
        elif openai_vision_active:
            note = (
                "OpenAI GPT-4o Vision + OpenCV Structural CV active across all 6 defect classes (cracks, spalling, flaking, rust corrosion, water seepage, surface damage). "
                + (
                    "Note: current backend/models/defect_yolo.pt uses standard COCO classes (person/car), so structural inspection uses GPT-4o Vision + OpenCV CV automatically until custom concrete-defect YOLO weights are placed."
                    if weights_exists
                    else "Drop custom concrete-defect YOLO weights at backend/models/defect_yolo.pt to enable offline custom YOLO too."
                )
            )
        else:
            note = (
                "OpenCV Structural CV Detector active (cracks, flaking, spalling, rust corrosion, water seepage). "
                "Add OPENAI_API_KEY or custom concrete-defect weights at backend/models/defect_yolo.pt for multimodal Vision AI."
            )

        return {
            "model_ready": True,
            "status": "ready",
            "torch_installed": torch_installed,
            "ultralytics_installed": yolo_installed,
            "ultralytics_api_configured": ul_api_configured,
            "openai_vision_active": openai_vision_active,
            "opencv_installed": True,
            "opencv_version": cv2.__version__,
            "expected_weights_path": settings.YOLO_DEFECT_MODEL_PATH,
            "weights_present": weights_exists,
            "yolo_is_custom_defect_model": yolo_custom_ready,
            "active_engine": active_engine,
            "supported_classes": DEFECT_CLASSES,
            "integration_note": note,
        }

    @staticmethod
    def get_detector() -> BaseDefectDetector:
        return HybridDefectDetector(settings.YOLO_DEFECT_MODEL_PATH)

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
