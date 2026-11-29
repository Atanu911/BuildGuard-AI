import json
import os
import shutil
import threading
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.core.authentication import get_current_user
from app.database import SessionLocal, get_db
from app.models.models import (
    ActivityLog,
    AnalysisJob,
    BIMModel,
    PhotogrammetryJob,
    PointCloudScan,
    Project,
    User,
)
from app.schemas.schemas import AnalysisJobResponse, PhotogrammetryJobResponse
from app.services.photogrammetry_service import PhotogrammetryService
from app.workers.mesh_worker import process_mesh_job
from app.workers.photogrammetry_worker import process_photogrammetry_job
from app.workers.processing_worker import run_analysis_pipeline

router = APIRouter(prefix="/scans", tags=["Smart Scan Photogrammetry"])

IMAGE_EXTS = {"jpg", "jpeg", "png", "webp", "bmp"}
VIDEO_EXTS = {"mp4", "mov", "avi", "mkv", "webm", "m4v"}


@router.get("/capabilities")
def get_scan_capabilities(current_user: User = Depends(get_current_user)):
    return PhotogrammetryService.get_capabilities()


@router.get("/project/{project_id}", response_model=List[PhotogrammetryJobResponse])
def list_mobile_scans(
    project_id: int,
    source_mode: Optional[str] = "mobile",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.project_id == project_id)
    if source_mode:
        q = q.filter(PhotogrammetryJob.source_mode == source_mode)
    return q.order_by(PhotogrammetryJob.created_at.desc()).all()


@router.post("/upload", response_model=PhotogrammetryJobResponse, status_code=status.HTTP_201_CREATED)
async def upload_mobile_scan(
    project_id: int = Form(...),
    title: str = Form("Smartphone Site Scan"),
    floor_label: Optional[str] = Form(None),
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if not files:
        raise HTTPException(status_code=400, detail="Please upload multiple photographs or a site video.")

    video_count = 0
    image_count = 0
    saved_paths: List[str] = []
    ts = int(datetime.now().timestamp())
    upload_folder = os.path.join(settings.UPLOAD_DIR, "smart_scans", f"proj_{project_id}_{ts}")
    os.makedirs(upload_folder, exist_ok=True)

    for idx, f in enumerate(files):
        ext = f.filename.split(".")[-1].lower() if f.filename and "." in f.filename else ""
        if ext in VIDEO_EXTS:
            video_count += 1
        elif ext in IMAGE_EXTS:
            image_count += 1
        else:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported media '.{ext}'. Supported: JPG, PNG, WEBP, MP4, MOV, AVI, WEBM",
            )
        safe_name = os.path.basename(f.filename or f"capture_{idx}.{ext}")
        dest = os.path.join(upload_folder, f"{idx:03d}_{safe_name}")
        with open(dest, "wb") as buf:
            shutil.copyfileobj(f.file, buf)
        saved_paths.append(dest)

    if video_count > 0 and image_count > 0:
        media_type = "video_and_photos"
    elif video_count > 0:
        media_type = "video"
    else:
        media_type = "images"

    job = PhotogrammetryJob(
        project_id=project_id,
        source_mode="mobile",
        title=title,
        media_type=media_type,
        status="uploaded",
        input_files_json=json.dumps(saved_paths),
        frame_count=image_count,
        floor_label=floor_label,
        inspection_date=datetime.now(timezone.utc),
        created_by_id=current_user.id,
        created_at=datetime.now(timezone.utc),
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    db.add(
        ActivityLog(
            project_id=project_id,
            user_id=current_user.id,
            action="smart_scan_uploaded",
            details=f"Uploaded {len(saved_paths)} mobile {media_type} file(s) for '{title}'.",
        )
    )
    db.commit()
    return job


@router.post("/process", response_model=PhotogrammetryJobResponse)
def process_mobile_scan(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    scan_id = payload.get("scan_id")
    if not scan_id:
        raise HTTPException(status_code=400, detail="scan_id is required")

    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == int(scan_id)).first()
    if not job:
        raise HTTPException(status_code=404, detail="Scan job not found")

    job.status = "extracting_frames" if job.media_type in ("video", "video_and_photos") else "matching_features"
    job.error_message = None
    db.commit()
    db.refresh(job)

    threading.Thread(
        target=process_photogrammetry_job,
        args=(SessionLocal, job.id),
        daemon=True,
    ).start()

    return job


@router.get("/{scan_id}", response_model=PhotogrammetryJobResponse)
def get_photogrammetry_scan(
    scan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == scan_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Photogrammetry job not found")
    return job


@router.get("/{scan_id}/status")
def get_photogrammetry_status(
    scan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == scan_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Photogrammetry job not found")
    return {
        "id": job.id,
        "status": job.status,
        "engine_used": job.engine_used,
        "frame_count": job.frame_count,
        "keypoint_matches": job.keypoint_matches,
        "point_count": job.point_count,
        "linked_scan_id": job.linked_scan_id,
        "error_message": job.error_message,
        "completed_at": job.completed_at,
    }


@router.get("/{scan_id}/points")
def get_photogrammetry_points(
    scan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == scan_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Photogrammetry job not found")
    if not job.reconstructed_ply_path or not os.path.exists(job.reconstructed_ply_path):
        raise HTTPException(status_code=404, detail="No reconstructed PLY point cloud available yet.")

    points, colors = PhotogrammetryService.load_ply_preview_points(job.reconstructed_ply_path)
    return {"scan_id": job.id, "point_count": len(points), "points": points, "colors": colors}


@router.get("/{scan_id}/download")
def download_reconstructed_ply(
    scan_id: int,
    fmt: str = "ply",
    db: Session = Depends(get_db),
):
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == scan_id).first()
    if not job or not job.reconstructed_ply_path or not os.path.exists(job.reconstructed_ply_path):
        raise HTTPException(status_code=404, detail="Reconstructed PLY file not found")

    fmt_clean = (fmt or "ply").strip().lower()
    src_path = job.reconstructed_ply_path
    base_stem = os.path.splitext(src_path)[0]

    if fmt_clean == "obj":
        obj_path = f"{base_stem}.obj"
        points, colors = PhotogrammetryService.load_ply_preview_points(src_path, max_points=50000)
        with open(obj_path, "w", encoding="utf-8") as f:
            f.write("# BuildGuard AI Reconstructed Point Cloud OBJ\n")
            for idx, p in enumerate(points):
                if idx < len(colors):
                    c = colors[idx]
                    f.write(f"v {p[0]:.5f} {p[1]:.5f} {p[2]:.5f} {c[0]:.4f} {c[1]:.4f} {c[2]:.4f}\n")
                else:
                    f.write(f"v {p[0]:.5f} {p[1]:.5f} {p[2]:.5f}\n")
        return FileResponse(obj_path, filename=os.path.basename(obj_path), media_type="text/plain")

    if fmt_clean == "pcd":
        pcd_path = f"{base_stem}.pcd"
        try:
            import open3d as o3d
            cloud = o3d.io.read_point_cloud(src_path)
            o3d.io.write_point_cloud(pcd_path, cloud)
        except Exception:
            points, colors = PhotogrammetryService.load_ply_preview_points(src_path, max_points=50000)
            PhotogrammetryService.write_ascii_pcd(pcd_path, points, colors)
        return FileResponse(pcd_path, filename=os.path.basename(pcd_path), media_type="application/octet-stream")

    return FileResponse(
        src_path,
        filename=os.path.basename(src_path),
        media_type="application/octet-stream",
    )


@router.post("/{scan_id}/analyze", response_model=AnalysisJobResponse)
def send_reconstruction_to_deviation_engine(
    scan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == scan_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Photogrammetry job not found")
    if job.status != "completed" or not job.linked_scan_id:
        raise HTTPException(
            status_code=400,
            detail="Photogrammetry job must finish reconstruction before running BIM deviation detection.",
        )

    bim = (
        db.query(BIMModel)
        .filter(BIMModel.project_id == job.project_id)
        .order_by(BIMModel.upload_timestamp.desc())
        .first()
    )

    analysis = AnalysisJob(
        project_id=job.project_id,
        bim_model_id=bim.id if bim else None,
        scan_id=job.linked_scan_id,
        status="pending",
        total_deviations=0,
        critical_count=0,
        warning_count=0,
        started_at=datetime.now(timezone.utc),
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)

    job.linked_analysis_id = analysis.id
    db.commit()

    threading.Thread(
        target=run_analysis_pipeline,
        args=(SessionLocal, analysis.id),
        daemon=True,
    ).start()

    return analysis


@router.post("/{scan_id}/mesh", response_model=PhotogrammetryJobResponse)
def generate_mesh(
    scan_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate 3D mesh from reconstructed point cloud."""
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == scan_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Photogrammetry job not found")

    if job.status != "completed":
        raise HTTPException(status_code=400, detail="Photogrammetry job must be completed first")

    if not job.reconstructed_ply_path:
        raise HTTPException(status_code=400, detail="No reconstructed point cloud available")

    job.status = "meshing"
    db.commit()

    background_tasks.add_task(process_mesh_job, settings.get_db_session_factory, job.id)

    return job


@router.post("/{scan_id}/construction-plan")
def get_or_refresh_construction_plan(
    scan_id: int,
    payload: Optional[dict] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return (or compute on demand) construction materials, MEP pipelining, and site sensors/APIs for a scanned photo/video."""
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == scan_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Photogrammetry job not found")

    refresh = bool((payload or {}).get("refresh"))
    metrics: dict = {}
    try:
        metrics = json.loads(job.metrics_json or "{}")
    except Exception:
        metrics = {}

    if not refresh and metrics.get("construction_plan"):
        return metrics["construction_plan"]

    project = db.query(Project).filter(Project.id == job.project_id).first()
    input_files = json.loads(job.input_files_json or "[]")
    frames_dir = os.path.join(settings.UPLOAD_DIR, "reconstructions", f"job_{job.id}", "frames")
    frame_paths: List[str] = []
    if os.path.isdir(frames_dir):
        frame_paths = [
            os.path.join(frames_dir, fn)
            for fn in sorted(os.listdir(frames_dir))
            if fn.lower().endswith((".jpg", ".jpeg", ".png"))
        ]
    if not frame_paths:
        frame_paths = [p for p in input_files if os.path.exists(p)]

    plan = PhotogrammetryService.analyze_construction_requirements(
        image_paths=frame_paths,
        project_name=project.name if project else f"Project #{job.project_id}",
        project_location=project.location if project else "",
        num_floors=project.num_floors if project else 4,
        construction_stage=project.construction_stage if project else "Superstructure",
        floor_label=job.floor_label or "General Site",
        media_type=job.media_type,
    )
    metrics["construction_plan"] = plan
    job.metrics_json = json.dumps(metrics)
    db.commit()
    return plan


@router.delete("/{scan_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_photogrammetry_scan(
    scan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete a Smart Scan / DroneVision photogrammetry job and its generated 3D assets."""
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == scan_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Photogrammetry job not found")

    # Remove uploaded source files and reconstruction workspace directory if present
    work_dir = os.path.join(settings.UPLOAD_DIR, "reconstructions", f"job_{job.id}")
    if os.path.isdir(work_dir):
        shutil.rmtree(work_dir, ignore_errors=True)
    for src_path in json.loads(job.input_files_json or "[]"):
        if src_path and os.path.isfile(src_path):
            try:
                os.remove(src_path)
            except OSError:
                pass

    linked_scan_id = job.linked_scan_id
    db.delete(job)
    db.flush()

    if linked_scan_id:
        for aj in db.query(AnalysisJob).filter(AnalysisJob.scan_id == linked_scan_id).all():
            aj.scan_id = None
        linked_scan = db.query(PointCloudScan).filter(PointCloudScan.id == linked_scan_id).first()
        if linked_scan:
            db.delete(linked_scan)

    db.commit()
    return None
