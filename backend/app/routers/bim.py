import os
import shutil
import threading
from typing import List
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db, SessionLocal
from app.models.models import Project, BIMModel, User, ActivityLog
from app.schemas.schemas import BIMModelResponse
from app.core.authentication import get_current_user
from app.workers.processing_worker import process_bim_upload

router = APIRouter(tags=["BIM Models"])


@router.post("/projects/{project_id}/bim/upload", response_model=BIMModelResponse, status_code=status.HTTP_201_CREATED)
async def upload_bim_model(
    project_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    ext = file.filename.split(".")[-1].lower() if file.filename and "." in file.filename else ""
    if ext not in ["ifc", "obj", "stl"]:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '.{ext}'. Supported formats: IFC, OBJ, STL"
        )

    bim_dir = os.path.join(settings.UPLOAD_DIR, "bim")
    os.makedirs(bim_dir, exist_ok=True)

    timestamp = int(datetime.now().timestamp())
    saved_filename = f"bim_{project_id}_{timestamp}_{file.filename}"
    file_path = os.path.join(bim_dir, saved_filename)

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    file_size = os.path.getsize(file_path)

    bim_record = BIMModel(
        project_id=project_id,
        filename=file_path,
        original_filename=file.filename,
        file_size=file_size,
        file_format=ext.upper(),
        num_elements=0,
        num_structural=0,
        processing_status="pending",
        upload_timestamp=datetime.now(timezone.utc)
    )
    db.add(bim_record)
    db.commit()
    db.refresh(bim_record)

    # Activity log
    log = ActivityLog(
        project_id=project_id,
        user_id=current_user.id,
        action="bim_uploaded",
        details=f"Uploaded BIM file: {file.filename} ({file_size / (1024*1024):.2f} MB)"
    )
    db.add(log)
    db.commit()

    # Trigger background processing
    worker_thread = threading.Thread(
        target=process_bim_upload,
        args=(SessionLocal, bim_record.id),
        daemon=True
    )
    worker_thread.start()

    return bim_record


@router.get("/projects/{project_id}/bim", response_model=List[BIMModelResponse])
def list_bim_models(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    models = db.query(BIMModel).filter(BIMModel.project_id == project_id).order_by(BIMModel.upload_timestamp.desc()).all()
    return models

