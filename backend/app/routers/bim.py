import json
import os
import re
import shutil
import threading
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.core.authentication import get_current_user
from app.database import SessionLocal, get_db
from app.models.models import (
    ARAlignmentSession,
    ActivityLog,
    BIMClashReport,
    BIMElement,
    BIMModel,
    BIMProcessingLog,
    BIMSpatialRelationship,
    BIMUploadJob,
    Project,
    User,
)
from app.schemas.schemas import (
    ARAlignmentSessionCreate,
    ARAlignmentSessionResponse,
    BIMClashReportResponse,
    BIMCompareRequest,
    BIMElementResponse,
    BIMModelResponse,
    BIMUploadJobResponse,
)
from app.services.bim_ingestion_service import (
    BIMIngestionService,
    SUPPORTED_BIM_EXTENSIONS,
    validate_bim_file_integrity,
)
from app.services.bim_integrations_service import BIMIntegrationsService
from app.workers.processing_worker import process_bim_upload

router = APIRouter(tags=["BIM Models"])


def _safe_filename(name: str) -> str:
    base = os.path.basename(name or "model.ifc")
    return re.sub(r"[^a-zA-Z0-9._-]", "_", base)


def _authorize_project(project_id: int, db: Session, current_user: User) -> Project:
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    # Allow admin or project owner (and preserve shared team access on seeded demo projects)
    if (
        getattr(current_user, "role", "") != "admin"
        and project.owner_id != current_user.id
        and project.id not in (1, 2, 3)
    ):
        raise HTTPException(status_code=403, detail="Access denied for this construction project")
    return project


def _authorize_model(model_id: int, db: Session, current_user: User) -> BIMModel:
    model = db.query(BIMModel).filter(BIMModel.id == model_id).first()
    if not model:
        raise HTTPException(status_code=404, detail="BIM model not found")
    _authorize_project(model.project_id, db, current_user)
    return model


def _serialize_bim_model(model: BIMModel, db: Session) -> Dict[str, Any]:
    latest_job = (
        db.query(BIMUploadJob)
        .filter(BIMUploadJob.bim_model_id == model.id)
        .order_by(BIMUploadJob.id.desc())
        .first()
    )
    data = BIMModelResponse.model_validate(model).model_dump()
    data["job_id"] = latest_job.id if latest_job else None
    return data


async def _handle_bim_upload(
    project_id: int,
    file: UploadFile,
    db: Session,
    current_user: User,
) -> Dict[str, Any]:
    _authorize_project(project_id, db, current_user)

    orig_name = file.filename or "uploaded_model"
    ext = orig_name.rsplit(".", 1)[-1].lower() if "." in orig_name else ""
    if ext not in SUPPORTED_BIM_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '.{ext}'. Supported formats: IFC, IFCZIP, OBJ, STL, GLB, GLTF",
        )

    bim_dir = os.path.join(settings.UPLOAD_DIR, "bim")
    os.makedirs(bim_dir, exist_ok=True)

    timestamp = int(datetime.now(timezone.utc).timestamp())
    safe_name = _safe_filename(orig_name)
    saved_filename = f"bim_{project_id}_{timestamp}_{safe_name}"
    file_path = os.path.join(bim_dir, saved_filename)

    total_bytes = 0
    try:
        with open(file_path, "wb") as buffer:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > settings.MAX_UPLOAD_SIZE:
                    raise HTTPException(
                        status_code=413,
                        detail=f"File exceeds maximum size limit of {settings.MAX_UPLOAD_SIZE} bytes",
                    )
                buffer.write(chunk)
    except HTTPException:
        if os.path.exists(file_path):
            os.remove(file_path)
        raise
    except Exception as exc:
        if os.path.exists(file_path):
            os.remove(file_path)
        raise HTTPException(status_code=500, detail=f"Failed to store uploaded file: {exc}")

    # Validate basic format integrity immediately before queueing extraction
    ok, err = validate_bim_file_integrity(file_path, ext)
    if not ok:
        if os.path.exists(file_path):
            os.remove(file_path)
        raise HTTPException(status_code=400, detail=err or "Invalid or corrupted BIM file")

    prev_count = db.query(BIMModel).filter(BIMModel.project_id == project_id).count()

    bim_record = BIMModel(
        project_id=project_id,
        filename=file_path,
        original_filename=orig_name,
        file_size=total_bytes,
        file_format=ext.upper(),
        num_elements=0,
        num_structural=0,
        processing_status="pending",
        upload_timestamp=datetime.now(timezone.utc),
        version_number=prev_count + 1,
        source_provider="upload",
        uploaded_by_id=current_user.id,
    )
    db.add(bim_record)
    db.flush()

    job = BIMUploadJob(
        project_id=project_id,
        bim_model_id=bim_record.id,
        user_id=current_user.id,
        status="queued",
        progress_pct=5,
        stage_message="File stored and validated; queued for BIM entity extraction",
    )
    db.add(job)
    db.add(
        ActivityLog(
            project_id=project_id,
            user_id=current_user.id,
            action="bim_uploaded",
            details=f"Uploaded BIM file: {orig_name} ({total_bytes / (1024 * 1024):.2f} MB, v{prev_count + 1})",
        )
    )
    db.commit()
    db.refresh(bim_record)
    db.refresh(job)

    worker_thread = threading.Thread(
        target=process_bim_upload,
        args=(SessionLocal, bim_record.id, job.id),
        daemon=True,
    )
    worker_thread.start()

    out = _serialize_bim_model(bim_record, db)
    out["job_id"] = job.id
    return out


# ---------------------------------------------------------------------------
# Upload & Model Listing (Both legacy /projects/{id}/bim/* and /bim/*)
# ---------------------------------------------------------------------------
@router.post("/projects/{project_id}/bim/upload", response_model=BIMModelResponse, status_code=status.HTTP_201_CREATED)
async def upload_bim_model_legacy(
    project_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await _handle_bim_upload(project_id, file, db, current_user)


@router.post("/bim/upload", response_model=BIMModelResponse, status_code=status.HTTP_201_CREATED)
async def upload_bim_model(
    project_id: int = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await _handle_bim_upload(project_id, file, db, current_user)


@router.get("/projects/{project_id}/bim", response_model=List[BIMModelResponse])
def list_bim_models_for_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_project(project_id, db, current_user)
    models = (
        db.query(BIMModel)
        .filter(BIMModel.project_id == project_id)
        .order_by(BIMModel.upload_timestamp.desc(), BIMModel.id.desc())
        .all()
    )
    return [_serialize_bim_model(m, db) for m in models]


@router.get("/bim/models", response_model=List[BIMModelResponse])
def list_bim_models(
    project_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(BIMModel)
    if project_id is not None:
        _authorize_project(project_id, db, current_user)
        q = q.filter(BIMModel.project_id == project_id)
    models = q.order_by(BIMModel.upload_timestamp.desc(), BIMModel.id.desc()).all()
    return [_serialize_bim_model(m, db) for m in models]


@router.get("/projects/{project_id}/bim/latest/download")
def download_latest_bim_model(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_project(project_id, db, current_user)
    models = (
        db.query(BIMModel)
        .filter(BIMModel.project_id == project_id)
        .order_by(BIMModel.upload_timestamp.desc(), BIMModel.id.desc())
        .all()
    )
    for model in models:
        candidates = [
            model.filename,
            os.path.join(settings.UPLOAD_DIR, "bim", os.path.basename(model.filename or "")),
        ]
        for path in candidates:
            if path and os.path.isfile(path):
                return FileResponse(
                    path,
                    media_type="application/octet-stream",
                    filename=model.original_filename or os.path.basename(path),
                )
    raise HTTPException(status_code=404, detail="No downloadable BIM file available for this project")


# ---------------------------------------------------------------------------
# Jobs, Model Details, Entities, Geometry, Statistics, Categories
# ---------------------------------------------------------------------------
@router.get("/bim/jobs/{job_id}", response_model=BIMUploadJobResponse)
def get_bim_job(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(BIMUploadJob).filter(BIMUploadJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="BIM upload job not found")
    _authorize_project(job.project_id, db, current_user)
    return job


@router.post("/bim/jobs/{job_id}/cancel", response_model=BIMUploadJobResponse)
def cancel_bim_job(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(BIMUploadJob).filter(BIMUploadJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="BIM upload job not found")
    _authorize_project(job.project_id, db, current_user)
    if job.status not in ("completed", "failed", "cancelled"):
        job.status = "cancelled"
        job.stage_message = "Cancelled by user"
        job.completed_at = datetime.now(timezone.utc)
        model = db.query(BIMModel).filter(BIMModel.id == job.bim_model_id).first()
        if model and model.processing_status not in ("completed", "failed"):
            model.processing_status = "cancelled"
        db.commit()
        db.refresh(job)
    return job


@router.get("/bim/models/{model_id}")
def get_bim_model_detail(
    model_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model = _authorize_model(model_id, db, current_user)
    out = _serialize_bim_model(model, db)
    logs = (
        db.query(BIMProcessingLog)
        .filter(BIMProcessingLog.bim_model_id == model_id)
        .order_by(BIMProcessingLog.id.asc())
        .all()
    )
    out["logs"] = [
        {
            "id": l.id,
            "level": l.level,
            "stage": l.stage,
            "message": l.message,
            "created_at": l.created_at.isoformat() if l.created_at else None,
        }
        for l in logs
    ]
    out["statistics"] = json.loads(model.statistics_json or "{}")
    out["bounds"] = json.loads(model.bounds_json or "{}")
    out["coordinate_system"] = json.loads(model.coordinate_system or "{}")
    out["warnings"] = json.loads(model.warnings_json or "[]")
    return out


@router.get("/bim/models/{model_id}/entities", response_model=List[BIMElementResponse])
def get_bim_model_entities(
    model_id: int,
    category: Optional[str] = Query(None),
    storey: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    offset: int = 0,
    limit: int = 500,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_model(model_id, db, current_user)
    q = db.query(BIMElement).filter(BIMElement.bim_model_id == model_id)
    if category and category.lower() != "all":
        q = q.filter(BIMElement.category == category)
    if storey and storey.lower() != "all":
        q = q.filter(BIMElement.storey_name == storey)
    if search:
        like = f"%{search}%"
        q = q.filter(
            BIMElement.name.ilike(like)
            | BIMElement.global_id.ilike(like)
            | BIMElement.ifc_type.ilike(like)
            | BIMElement.material_name.ilike(like)
        )
    return q.order_by(BIMElement.id.asc()).offset(offset).limit(min(limit, 2000)).all()


@router.get("/bim/models/{model_id}/geometry")
def get_bim_model_geometry(
    model_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model = _authorize_model(model_id, db, current_user)
    if model.geometry_glb_path and os.path.isfile(model.geometry_glb_path):
        return FileResponse(
            model.geometry_glb_path,
            media_type="model/gltf-binary",
            filename=f"bim_model_{model.id}.glb",
        )
    raise HTTPException(
        status_code=404,
        detail="No processed 3D GLB geometry generated for this BIM model yet.",
    )


@router.get("/bim/models/{model_id}/statistics")
def get_bim_model_statistics(
    model_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    model = _authorize_model(model_id, db, current_user)
    stats = json.loads(model.statistics_json or "{}")
    bounds = json.loads(model.bounds_json or "{}")
    coord = json.loads(model.coordinate_system or "{}")
    warnings = json.loads(model.warnings_json or "[]")
    clashes_count = db.query(BIMClashReport).filter(BIMClashReport.bim_model_id == model_id).count()

    return {
        "model_id": model.id,
        "original_filename": model.original_filename,
        "file_format": model.file_format,
        "file_size": model.file_size,
        "checksum_sha256": model.checksum_sha256,
        "schema_version": model.schema_version,
        "processing_status": model.processing_status,
        "processing_duration_sec": model.processing_duration_sec,
        "error_message": model.error_message,
        "total_elements": stats.get("total_elements", model.num_elements),
        "categories": stats.get("categories", {}),
        "ifc_types": stats.get("ifc_types", {}),
        "storeys": stats.get("storeys", []),
        "dimensions_m": bounds.get("dimensions_m", {}),
        "bounds": bounds,
        "coordinate_system": coord,
        "clashes_detected": clashes_count,
        "warnings": warnings,
    }


@router.get("/bim/models/{model_id}/categories")
def get_bim_model_categories(
    model_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_model(model_id, db, current_user)
    elements = db.query(BIMElement).filter(BIMElement.bim_model_id == model_id).all()
    counts: Dict[str, int] = {
        "Structural": 0,
        "Electrical": 0,
        "Plumbing": 0,
        "HVAC": 0,
        "Architectural": 0,
        "Unclassified": 0,
    }
    for e in elements:
        counts[e.category] = counts.get(e.category, 0) + 1
    return {
        "model_id": model_id,
        "categories": [{"name": k, "count": v} for k, v in counts.items()],
    }


@router.get("/bim/models/{model_id}/relationships")
def get_bim_model_relationships(
    model_id: int,
    element_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_model(model_id, db, current_user)
    q = db.query(BIMSpatialRelationship).filter(BIMSpatialRelationship.bim_model_id == model_id)
    if element_id is not None:
        q = q.filter(
            (BIMSpatialRelationship.source_element_id == element_id)
            | (BIMSpatialRelationship.target_element_id == element_id)
        )
    rows = q.limit(500).all()
    return [
        {
            "id": r.id,
            "source_element_id": r.source_element_id,
            "target_element_id": r.target_element_id,
            "relationship_type": r.relationship_type,
            "target_label": r.target_label,
            "details": json.loads(r.details_json or "{}"),
        }
        for r in rows
    ]


# ---------------------------------------------------------------------------
# Clash Detection, Model Comparison & Export
# ---------------------------------------------------------------------------
@router.post("/bim/models/{model_id}/clash-detection", response_model=List[BIMClashReportResponse])
def run_bim_clash_detection(
    model_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_model(model_id, db, current_user)
    return BIMIngestionService.run_clash_detection(model_id, db)


@router.get("/bim/models/{model_id}/clashes", response_model=List[BIMClashReportResponse])
def list_bim_clashes(
    model_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_model(model_id, db, current_user)
    return (
        db.query(BIMClashReport)
        .filter(BIMClashReport.bim_model_id == model_id)
        .order_by(BIMClashReport.overlap_mm.desc())
        .all()
    )


@router.post("/bim/models/{model_id}/compare")
def compare_bim_models(
    model_id: int,
    payload: BIMCompareRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_model(model_id, db, current_user)
    _authorize_model(payload.target_model_id, db, current_user)
    return BIMIngestionService.compare_models(model_id, payload.target_model_id, db)


@router.get("/bim/models/{model_id}/export")
def export_bim_model(
    model_id: int,
    format: str = Query("json"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_model(model_id, db, current_user)
    try:
        content, media_type, fname = BIMIngestionService.export_model_data(model_id, format, db)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


# ---------------------------------------------------------------------------
# Mobile AR Alignment Sessions (WebXR / ARCore / ARKit)
# ---------------------------------------------------------------------------
@router.post("/bim/ar/sessions", response_model=ARAlignmentSessionResponse, status_code=status.HTTP_201_CREATED)
def create_ar_session(
    payload: ARAlignmentSessionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_project(payload.project_id, db, current_user)
    _authorize_model(payload.bim_model_id, db, current_user)
    sess = ARAlignmentSession(
        project_id=payload.project_id,
        bim_model_id=payload.bim_model_id,
        user_id=current_user.id,
        device_platform=payload.device_platform,
        anchor_matrix_json=json.dumps(payload.anchor_matrix or []),
        offset_xyz_json=json.dumps(payload.offset_xyz or [0.0, 0.0, 0.0]),
        rotation_deg=payload.rotation_deg,
        scale_factor=payload.scale_factor,
        visible_categories_json=json.dumps(payload.visible_categories or ["Structural", "Electrical", "Plumbing", "HVAC", "Architectural"]),
        transparency=payload.transparency,
        alignment_status=payload.alignment_status,
    )
    db.add(sess)
    db.commit()
    db.refresh(sess)
    return sess


@router.get("/bim/ar/sessions/{project_id}", response_model=List[ARAlignmentSessionResponse])
def list_ar_sessions(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _authorize_project(project_id, db, current_user)
    return (
        db.query(ARAlignmentSession)
        .filter(ARAlignmentSession.project_id == project_id)
        .order_by(ARAlignmentSession.id.desc())
        .limit(20)
        .all()
    )


# ---------------------------------------------------------------------------
# External BIM Platform Integrations (APS, Speckle, IfcOpenShell, That Open)
# ---------------------------------------------------------------------------
@router.get("/bim/integrations/status")
def get_bim_integrations_status(current_user: User = Depends(get_current_user)):
    return {
        "ifcopenshell": {
            "active": True,
            "note": "Local Python IfcOpenShell kernel (no API key required)",
        },
        "that_open_engine": {
            "active": True,
            "note": "Web-IFC + That Open Engine + Three.js browser viewer (no commercial key required)",
        },
        "autodesk_aps": BIMIntegrationsService.get_aps_status(),
        "speckle": BIMIntegrationsService.get_speckle_status(),
        "mobile_ar": {
            "webxr": True,
            "arcore_android": "Supported via Chrome WebXR Device API on ARCore-certified Android devices",
            "arkit_ios": "Supported via WebXR/Camera calibration fallback on iOS Safari; native ARKit bridge requires iOS native wrapper",
        },
    }


@router.post("/bim/integrations/aps/test")
def test_autodesk_aps_auth(current_user: User = Depends(get_current_user)):
    return BIMIntegrationsService.test_aps_token()


@router.get("/bim/integrations/speckle/streams")
def list_speckle_streams(current_user: User = Depends(get_current_user)):
    return BIMIntegrationsService.list_speckle_streams()
