import threading
from datetime import datetime, timezone
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db, SessionLocal
from app.models.models import Project, BIMModel, PointCloudScan, AnalysisJob, User, ActivityLog
from app.schemas.schemas import AnalysisJobResponse
from app.core.authentication import get_current_user
from app.workers.processing_worker import run_analysis_pipeline

router = APIRouter(tags=["Analysis Engine"])


@router.post("/projects/{project_id}/analysis/start", response_model=AnalysisJobResponse, status_code=status.HTTP_201_CREATED)
def start_analysis(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    bim = db.query(BIMModel).filter(BIMModel.project_id == project_id).order_by(BIMModel.upload_timestamp.desc()).first()
    scan = db.query(PointCloudScan).filter(PointCloudScan.project_id == project_id).order_by(PointCloudScan.upload_timestamp.desc()).first()

    now = datetime.now(timezone.utc)
    job = AnalysisJob(
        project_id=project_id,
        bim_model_id=bim.id if bim else None,
        scan_id=scan.id if scan else None,
        status="pending",
        total_deviations=0,
        critical_count=0,
        warning_count=0,
        started_at=now
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    # Activity log
    log = ActivityLog(
        project_id=project_id,
        user_id=current_user.id,
        action="analysis_started",
        details=f"Spatial alignment & deviation detection analysis initiated for project '{project.name}'"
    )
    db.add(log)
    db.commit()

    # Launch background thread
    worker_thread = threading.Thread(
        target=run_analysis_pipeline,
        args=(SessionLocal, job.id),
        daemon=True
    )
    worker_thread.start()

    return job


@router.get("/projects/{project_id}/analyses", response_model=List[AnalysisJobResponse])
def list_project_analyses(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return (
        db.query(AnalysisJob)
        .filter(AnalysisJob.project_id == project_id)
        .order_by(AnalysisJob.id.desc())
        .all()
    )


@router.get("/analysis/{analysis_id}", response_model=AnalysisJobResponse)
def get_analysis(
    analysis_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    job = db.query(AnalysisJob).filter(AnalysisJob.id == analysis_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Analysis job not found")
    return job


@router.get("/analysis/{analysis_id}/status")
def get_analysis_status(
    analysis_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    job = db.query(AnalysisJob).filter(AnalysisJob.id == analysis_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Analysis job not found")
    return {
        "id": job.id,
        "status": job.status,
        "alignment_fitness": job.alignment_fitness,
        "alignment_rmse": job.alignment_rmse,
        "total_deviations": job.total_deviations,
        "critical_count": job.critical_count,
        "warning_count": job.warning_count,
        "completed_at": job.completed_at
    }

