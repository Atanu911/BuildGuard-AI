import json
import os
import shutil
from datetime import datetime, timezone
from typing import List, Optional

import cv2
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.core.authentication import get_current_user
from app.database import get_db
from app.models.models import (
    ActivityLog,
    DefectInspection,
    Project,
    SurfaceDefect,
    User,
)
from app.schemas.schemas import DefectInspectionResponse, SurfaceDefectResponse
from app.services.defect_service import CLASS_LABEL_MAP, DefectService

router = APIRouter(prefix="/defects", tags=["DefectVision"])

ALLOWED_IMAGE_EXTS = {"jpg", "jpeg", "png", "webp", "bmp"}


@router.get("/model-status")
def get_defect_model_status(current_user: User = Depends(get_current_user)):
    return DefectService.get_model_status()


@router.post("/upload", response_model=DefectInspectionResponse, status_code=status.HTTP_201_CREATED)
async def upload_defect_photo(
    project_id: int = Form(...),
    title: str = Form("Site Surface Inspection"),
    floor_number: int = Form(1),
    location_label: Optional[str] = Form(None),
    linked_component_id: Optional[str] = Form(None),
    inspection_date: Optional[str] = Form(None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    ext = file.filename.split(".")[-1].lower() if file.filename and "." in file.filename else ""
    if ext not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported image format '.{ext}'. Supported: JPG, PNG, WEBP, BMP",
        )

    out_dir = os.path.join(settings.UPLOAD_DIR, "defects", f"proj_{project_id}")
    os.makedirs(out_dir, exist_ok=True)
    ts = int(datetime.now().timestamp())
    safe_name = os.path.basename(file.filename or f"defect_{ts}.{ext}")
    saved_path = os.path.join(out_dir, f"{ts}_{safe_name}")

    with open(saved_path, "wb") as buf:
        shutil.copyfileobj(file.file, buf)

    img = cv2.imread(saved_path)
    if img is None:
        os.remove(saved_path)
        raise HTTPException(status_code=400, detail="Uploaded file could not be decoded as an image.")
    h, w = img.shape[:2]

    parsed_date = datetime.now(timezone.utc)
    if inspection_date:
        try:
            parsed_date = datetime.fromisoformat(inspection_date.replace("Z", "+00:00"))
        except ValueError:
            pass

    model_status_info = DefectService.get_model_status()
    model_status = "ready" if model_status_info["model_ready"] else "pending_training"
    model_engine = model_status_info.get("active_engine", "opencv_structural_cv_hybrid")

    inspection = DefectInspection(
        project_id=project_id,
        title=title,
        image_filename=os.path.basename(saved_path),
        image_path=saved_path,
        floor_number=floor_number,
        location_label=location_label,
        linked_component_id=linked_component_id,
        inspection_date=parsed_date,
        model_engine=model_engine,
        model_status=model_status,
        image_width=w,
        image_height=h,
        defect_count=0,
        created_by_id=current_user.id,
        created_at=datetime.now(timezone.utc),
    )
    db.add(inspection)
    db.commit()
    db.refresh(inspection)

    db.add(
        ActivityLog(
            project_id=project_id,
            user_id=current_user.id,
            action="defect_photo_uploaded",
            details=f"Uploaded DefectVision inspection photo '{title}' (Floor {floor_number}).",
        )
    )
    db.commit()
    return inspection


@router.post("/detect")
def run_defect_detection(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    inspection_id = payload.get("inspection_id")
    if not inspection_id:
        raise HTTPException(status_code=400, detail="inspection_id is required")

    inspection = db.query(DefectInspection).filter(DefectInspection.id == int(inspection_id)).first()
    if not inspection:
        raise HTTPException(status_code=404, detail="Defect inspection not found")

    detector = DefectService.get_detector()
    if not detector.is_ready():
        status_info = DefectService.get_model_status()
        inspection.model_status = "pending_training"
        inspection.model_engine = "yolo_pending_training"
        inspection.notes = status_info["integration_note"]
        db.commit()
        return {
            "inspection_id": inspection.id,
            "model_ready": False,
            "model_status": "pending_training",
            "detections_created": 0,
            "message": status_info["integration_note"],
            "expected_weights_path": status_info["expected_weights_path"],
            "defects": [
                SurfaceDefectResponse.model_validate(d).model_dump() for d in inspection.defects
            ],
        }

    raw_preds = detector.predict(inspection.image_path)
    # Remove previous automated predictions on re-run while preserving manual engineer pins
    db.query(SurfaceDefect).filter(
        SurfaceDefect.inspection_id == inspection.id,
        SurfaceDefect.source.in_(["yolo_model", "opencv_structural_cv", "openai_vision", "ultralytics_cloud_api"]),
    ).delete(synchronize_session=False)

    status_info = DefectService.get_model_status()
    active_engine = getattr(detector, "last_engine", None) or status_info.get("active_engine", "opencv_structural_cv_hybrid")

    created_objs: List[SurfaceDefect] = []
    for pred in raw_preds:
        d = SurfaceDefect(
            inspection_id=inspection.id,
            project_id=inspection.project_id,
            category=pred["category"],
            severity=pred["severity"],
            confidence=pred["confidence"],
            bbox_x=pred["bbox_x"],
            bbox_y=pred["bbox_y"],
            bbox_w=pred["bbox_w"],
            bbox_h=pred["bbox_h"],
            source=pred.get("source", "opencv_structural_cv"),
            linked_component_id=inspection.linked_component_id,
            description=pred["description"],
        )
        db.add(d)
        created_objs.append(d)

    db.flush()
    all_defects = db.query(SurfaceDefect).filter(SurfaceDefect.inspection_id == inspection.id).all()

    annotated_path = os.path.join(
        os.path.dirname(inspection.image_path),
        f"annotated_{inspection.id}_{inspection.image_filename}",
    )
    rendered = DefectService.render_annotated_image(
        inspection.image_path,
        [SurfaceDefectResponse.model_validate(x).model_dump() for x in all_defects],
        annotated_path,
    )

    confs = [x.confidence for x in all_defects if x.confidence is not None]
    inspection.model_status = "ready"
    inspection.model_engine = active_engine
    inspection.annotated_image_path = rendered
    inspection.defect_count = len(all_defects)
    inspection.avg_confidence = round(sum(confs) / len(confs), 4) if confs else None
    db.commit()

    return {
        "inspection_id": inspection.id,
        "model_ready": True,
        "model_status": "ready",
        "model_engine": active_engine,
        "detections_created": len(created_objs),
        "message": f"Surface defect scan ({active_engine}) completed: detected {len(created_objs)} defect(s).",
        "defects": [SurfaceDefectResponse.model_validate(x).model_dump() for x in all_defects],
    }


@router.post("/annotations", response_model=SurfaceDefectResponse, status_code=status.HTTP_201_CREATED)
def add_engineer_annotation(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Allow structural/QA engineers to pin verified defects onto uploaded site photography."""
    inspection_id = payload.get("inspection_id")
    category = payload.get("category", "concrete_crack")
    if not inspection_id:
        raise HTTPException(status_code=400, detail="inspection_id is required")
    if category not in CLASS_LABEL_MAP:
        raise HTTPException(status_code=400, detail=f"Invalid defect category '{category}'")

    inspection = db.query(DefectInspection).filter(DefectInspection.id == int(inspection_id)).first()
    if not inspection:
        raise HTTPException(status_code=404, detail="Defect inspection not found")

    severity = payload.get("severity") or (
        "critical" if category in ("concrete_crack", "concrete_spalling", "visible_corrosion") else "warning"
    )

    defect = SurfaceDefect(
        inspection_id=inspection.id,
        project_id=inspection.project_id,
        category=category,
        severity=severity,
        confidence=None,
        bbox_x=float(payload.get("bbox_x", 0.2)),
        bbox_y=float(payload.get("bbox_y", 0.2)),
        bbox_w=float(payload.get("bbox_w", 0.18)),
        bbox_h=float(payload.get("bbox_h", 0.18)),
        source="engineer_annotation",
        linked_component_id=payload.get("linked_component_id") or inspection.linked_component_id,
        description=payload.get("description")
        or f"Engineer verified {CLASS_LABEL_MAP[category]} at Floor {inspection.floor_number}.",
    )
    db.add(defect)
    db.flush()

    all_defects = db.query(SurfaceDefect).filter(SurfaceDefect.inspection_id == inspection.id).all()
    annotated_path = os.path.join(
        os.path.dirname(inspection.image_path),
        f"annotated_{inspection.id}_{inspection.image_filename}",
    )
    rendered = DefectService.render_annotated_image(
        inspection.image_path,
        [SurfaceDefectResponse.model_validate(x).model_dump() for x in all_defects],
        annotated_path,
    )
    inspection.annotated_image_path = rendered
    inspection.defect_count = len(all_defects)
    if inspection.model_status == "pending_training":
        inspection.model_status = "annotated"

    db.add(
        ActivityLog(
            project_id=inspection.project_id,
            user_id=current_user.id,
            action="defect_pinned",
            details=f"Engineer pinned {CLASS_LABEL_MAP[category]} on '{inspection.title}'.",
        )
    )
    db.commit()
    db.refresh(defect)
    return defect


@router.get("/{project_id}", response_model=List[DefectInspectionResponse])
def list_project_defects(
    project_id: int,
    category: Optional[str] = Query(None),
    floor_number: Optional[int] = Query(None),
    severity: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(DefectInspection).filter(DefectInspection.project_id == project_id)
    if floor_number is not None:
        q = q.filter(DefectInspection.floor_number == floor_number)
    inspections = q.order_by(DefectInspection.created_at.desc()).all()

    if not category and not severity:
        return inspections

    filtered: List[DefectInspection] = []
    for insp in inspections:
        matching_defects = [
            d
            for d in insp.defects
            if (not category or d.category == category) and (not severity or d.severity == severity)
        ]
        if matching_defects:
            filtered.append(insp)
    return filtered


@router.get("/preview/{inspection_id}/edges")
def get_edge_diagnostic_preview(
    inspection_id: int,
    db: Session = Depends(get_db),
):
    """Non-AI OpenCV Canny/Heatmap diagnostic preview helper for hairline visual inspection."""
    inspection = db.query(DefectInspection).filter(DefectInspection.id == inspection_id).first()
    if not inspection or not os.path.exists(inspection.image_path):
        raise HTTPException(status_code=404, detail="Inspection image not found")

    edge_path = os.path.join(
        os.path.dirname(inspection.image_path),
        f"edge_diag_{inspection.id}.jpg",
    )
    if not os.path.exists(edge_path):
        DefectService.generate_edge_diagnostic_preview(inspection.image_path, edge_path)
    if not os.path.exists(edge_path):
        raise HTTPException(status_code=500, detail="Could not generate OpenCV edge preview")

    return FileResponse(edge_path, media_type="image/jpeg")


@router.get("/image/{inspection_id}")
def get_inspection_image(
    inspection_id: int,
    annotated: bool = Query(True),
    db: Session = Depends(get_db),
):
    inspection = db.query(DefectInspection).filter(DefectInspection.id == inspection_id).first()
    if not inspection:
        raise HTTPException(status_code=404, detail="Inspection not found")
    path = (
        inspection.annotated_image_path
        if annotated and inspection.annotated_image_path and os.path.exists(inspection.annotated_image_path)
        else inspection.image_path
    )
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Image file missing from storage")
    return FileResponse(path)


@router.get("/report/{inspection_id}")
def download_defect_report(
    inspection_id: int,
    db: Session = Depends(get_db),
):
    inspection = db.query(DefectInspection).filter(DefectInspection.id == inspection_id).first()
    if not inspection:
        raise HTTPException(status_code=404, detail="Defect inspection not found")

    project = db.query(Project).filter(Project.id == inspection.project_id).first()
    project_name = project.name if project else f"Project #{inspection.project_id}"

    os.makedirs(settings.OUTPUT_DIR, exist_ok=True)
    out_filename = f"DefectVision_Report_{inspection.id}.pdf"
    out_path = os.path.join(settings.OUTPUT_DIR, out_filename)

    insp_dict = {
        "title": inspection.title,
        "floor_number": inspection.floor_number,
        "location_label": inspection.location_label,
        "linked_component_id": inspection.linked_component_id,
        "model_engine": inspection.model_engine,
        "model_status": inspection.model_status,
        "image_path": inspection.image_path,
        "annotated_image_path": inspection.annotated_image_path,
    }
    defects_list = [SurfaceDefectResponse.model_validate(d).model_dump() for d in inspection.defects]

    DefectService.generate_defect_pdf_report(project_name, insp_dict, defects_list, out_path)
    return FileResponse(out_path, filename=out_filename, media_type="application/pdf")


@router.delete("/inspection/{inspection_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_defect_inspection(
    inspection_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a DefectVision inspection, its recorded surface defects, and local preview assets."""
    inspection = db.query(DefectInspection).filter(DefectInspection.id == inspection_id).first()
    if not inspection:
        raise HTTPException(status_code=404, detail="Defect inspection not found")

    db.query(SurfaceDefect).filter(SurfaceDefect.inspection_id == inspection.id).delete(synchronize_session=False)
    upload_root = os.path.abspath(settings.UPLOAD_DIR)
    for fpath in [
        inspection.image_path,
        inspection.annotated_image_path,
        os.path.join(os.path.dirname(inspection.image_path or ""), f"edge_diag_{inspection.id}.jpg"),
    ]:
        if fpath and os.path.abspath(fpath).startswith(upload_root) and os.path.exists(fpath):
            try:
                os.remove(fpath)
            except OSError:
                pass

    db.delete(inspection)
    db.commit()
    return None


@router.delete("/annotation/{defect_id}")
def delete_surface_defect(
    defect_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Remove an individual SurfaceDefect record and re-render the annotated photo."""
    defect = db.query(SurfaceDefect).filter(SurfaceDefect.id == defect_id).first()
    if not defect:
        raise HTTPException(status_code=404, detail="Surface defect record not found")

    insp_id = defect.inspection_id
    db.delete(defect)
    db.flush()

    inspection = db.query(DefectInspection).filter(DefectInspection.id == insp_id).first()
    if inspection:
        remaining = db.query(SurfaceDefect).filter(SurfaceDefect.inspection_id == insp_id).all()
        confs = [d.confidence for d in remaining if d.confidence is not None]
        inspection.defect_count = len(remaining)
        inspection.avg_confidence = round(sum(confs) / len(confs), 4) if confs else None
        if remaining and inspection.image_path and os.path.exists(inspection.image_path):
            annotated_path = os.path.join(
                os.path.dirname(inspection.image_path),
                f"annotated_{inspection.id}_{inspection.image_filename}",
            )
            inspection.annotated_image_path = DefectService.render_annotated_image(
                inspection.image_path,
                [SurfaceDefectResponse.model_validate(x).model_dump() for x in remaining],
                annotated_path,
            )
        else:
            inspection.annotated_image_path = None
    db.commit()
    return {"deleted": defect_id, "inspection_id": insp_id}
