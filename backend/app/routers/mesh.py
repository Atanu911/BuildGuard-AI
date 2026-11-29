from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.models import PhotogrammetryJob
from app.schemas.schemas import PhotogrammetryJobResponse
from app.workers.mesh_worker import process_mesh_job
from app.services.mesh_service import MeshService

router = APIRouter(prefix="/mesh", tags=["Mesh Generation"])


@router.get("/capabilities")
async def get_mesh_capabilities():
    """Get mesh generation capabilities."""
    return MeshService.get_capabilities()


@router.post("/generate/{job_id}", response_model=PhotogrammetryJobResponse)
async def generate_mesh(
    job_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    """Generate mesh from reconstructed point cloud."""
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Photogrammetry job not found")

    if job.status != "completed":
        raise HTTPException(status_code=400, detail="Photogrammetry job must be completed first")

    if not job.reconstructed_ply_path:
        raise HTTPException(status_code=400, detail="No reconstructed point cloud available")

    job.status = "meshing"
    db.commit()

    background_tasks.add_task(process_mesh_job, settings.get_db_session_factory, job_id)

    return job


@router.get("/status/{job_id}", response_model=PhotogrammetryJobResponse)
async def get_mesh_status(job_id: int, db: Session = Depends(get_db)):
    """Get mesh generation status."""
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job