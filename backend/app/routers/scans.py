import os
import shutil
import threading
from typing import List
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db, SessionLocal
from app.models.models import Project, PointCloudScan, User, ActivityLog
from app.schemas.schemas import PointCloudScanResponse
from app.core.authentication import get_current_user
from app.workers.processing_worker import process_scan_upload

router = APIRouter(tags=["Point Cloud Scans"])


@router.post("/projects/{project_id}/scan/upload", response_model=PointCloudScanResponse, status_code=status.HTTP_201_CREATED)
async def upload_scan(
    project_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    ext = file.filename.split(".")[-1].lower() if file.filename and "." in file.filename else ""
    if ext not in ["ply", "pcd", "las", "laz"]:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported format '.{ext}'. Supported formats: PLY, PCD, LAS, LAZ"
        )

    scan_dir = os.path.join(settings.UPLOAD_DIR, "scans")
    os.makedirs(scan_dir, exist_ok=True)

    timestamp = int(datetime.now().timestamp())
    saved_filename = f"scan_{project_id}_{timestamp}_{file.filename}"
    file_path = os.path.join(scan_dir, saved_filename)

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    file_size = os.path.getsize(file_path)

    scan_record = PointCloudScan(
        project_id=project_id,
        filename=file_path,
        original_filename=file.filename,
        file_size=file_size,
        file_format=ext.upper(),
        original_point_count=0,
        processed_point_count=0,
        processing_status="pending",
        scan_date=datetime.now(timezone.utc),
        upload_timestamp=datetime.now(timezone.utc)
    )
    db.add(scan_record)
    db.commit()
    db.refresh(scan_record)

    # Activity log
    log = ActivityLog(
        project_id=project_id,
        user_id=current_user.id,
        action="scan_uploaded",
        details=f"Uploaded 3D scan: {file.filename} ({file_size / (1024*1024):.2f} MB)"
    )
    db.add(log)
    db.commit()

    # Trigger processing worker
    worker_thread = threading.Thread(
        target=process_scan_upload,
        args=(SessionLocal, scan_record.id),
        daemon=True
    )
    worker_thread.start()

    return scan_record


@router.get("/projects/{project_id}/scans", response_model=List[PointCloudScanResponse])
def list_scans(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    scans = db.query(PointCloudScan).filter(PointCloudScan.project_id == project_id).order_by(PointCloudScan.upload_timestamp.desc()).all()
    return scans

