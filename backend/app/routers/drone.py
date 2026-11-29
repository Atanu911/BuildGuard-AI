import json
import os
import shutil
import threading
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.config import settings
from app.core.authentication import get_current_user
from app.database import SessionLocal, get_db
from app.models.models import (
    ActivityLog,
    DefectInspection,
    PhotogrammetryJob,
    Project,
    SurfaceDefect,
    User,
)
from app.schemas.schemas import PhotogrammetryJobResponse, SurfaceDefectResponse
from app.services.defect_service import DefectService
from app.services.photogrammetry_service import PhotogrammetryService
from app.workers.photogrammetry_worker import process_photogrammetry_job

router = APIRouter(prefix="/drone", tags=["DroneVision"])

IMAGE_EXTS = {"jpg", "jpeg", "png", "webp", "bmp"}
VIDEO_EXTS = {"mp4", "mov", "avi", "mkv", "webm", "m4v"}


@router.get("/capabilities")
def get_drone_capabilities(current_user: User = Depends(get_current_user)):
    caps = PhotogrammetryService.get_capabilities()
    caps["live_flight_control"] = "not_connected"
    caps["flight_control_note"] = (
        "Aerial photo/video ingestion and photogrammetry active. Live drone telemetry SDK requires paired hardware."
    )
    return caps


@router.post("/upload", response_model=PhotogrammetryJobResponse, status_code=status.HTTP_201_CREATED)
async def upload_drone_capture(
    project_id: int = Form(...),
    title: str = Form("Aerial Drone Inspection"),
    inspection_date: Optional[str] = Form(None),
    floor_label: Optional[str] = Form(None),
    files: List[UploadFile] = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if not files:
        raise HTTPException(status_code=400, detail="Upload aerial drone photos or video.")

    parsed_date = datetime.now(timezone.utc)
    if inspection_date:
        try:
            parsed_date = datetime.fromisoformat(inspection_date.replace("Z", "+00:00"))
        except ValueError:
            pass

    media_type = "images"
    saved_paths: List[str] = []
    ts = int(datetime.now().timestamp())
    upload_folder = os.path.join(settings.UPLOAD_DIR, "drone_captures", f"proj_{project_id}_{ts}")
    os.makedirs(upload_folder, exist_ok=True)

    for idx, f in enumerate(files):
        ext = f.filename.split(".")[-1].lower() if f.filename and "." in f.filename else ""
        if ext in VIDEO_EXTS:
            media_type = "video"
        elif ext not in IMAGE_EXTS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported aerial file '.{ext}'. Supported: JPG, PNG, WEBP, MP4, MOV, AVI, WEBM",
            )
        safe_name = os.path.basename(f.filename or f"aerial_{idx}.{ext}")
        dest = os.path.join(upload_folder, f"{idx:03d}_{safe_name}")
        with open(dest, "wb") as buf:
            shutil.copyfileobj(f.file, buf)
        saved_paths.append(dest)

    job = PhotogrammetryJob(
        project_id=project_id,
        source_mode="drone",
        title=title,
        media_type=media_type,
        status="uploaded",
        input_files_json=json.dumps(saved_paths),
        frame_count=len(saved_paths) if media_type == "images" else 0,
        floor_label=floor_label,
        inspection_date=parsed_date,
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
            action="drone_capture_uploaded",
            details=f"Uploaded {len(saved_paths)} aerial {media_type} file(s) for '{title}'.",
        )
    )
    db.commit()
    return job


@router.post("/process", response_model=PhotogrammetryJobResponse)
def process_drone_capture(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job_id = payload.get("scan_id") or payload.get("job_id")
    if not job_id:
        raise HTTPException(status_code=400, detail="job_id or scan_id is required")

    job = (
        db.query(PhotogrammetryJob)
        .filter(PhotogrammetryJob.id == int(job_id), PhotogrammetryJob.source_mode == "drone")
        .first()
    )
    if not job:
        raise HTTPException(status_code=404, detail="Drone capture job not found")

    job.status = "extracting_frames" if job.media_type == "video" else "matching_features"
    job.error_message = None
    db.commit()
    db.refresh(job)

    threading.Thread(
        target=process_photogrammetry_job,
        args=(SessionLocal, job.id),
        daemon=True,
    ).start()

    return job


@router.get("/history/{project_id}", response_model=List[PhotogrammetryJobResponse])
def get_drone_history(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(PhotogrammetryJob)
        .filter(PhotogrammetryJob.project_id == project_id, PhotogrammetryJob.source_mode == "drone")
        .order_by(PhotogrammetryJob.inspection_date.desc(), PhotogrammetryJob.created_at.desc())
        .all()
    )


@router.get("/compare/{project_id}")
def compare_drone_inspections(
    project_id: int,
    baseline_id: Optional[int] = Query(None),
    target_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    jobs = (
        db.query(PhotogrammetryJob)
        .filter(
            PhotogrammetryJob.project_id == project_id,
            PhotogrammetryJob.source_mode == "drone",
            PhotogrammetryJob.status == "completed",
        )
        .order_by(PhotogrammetryJob.inspection_date.asc())
        .all()
    )
    if len(jobs) < 2:
        return {
            "comparable": False,
            "message": "At least 2 completed aerial drone reconstructions are needed to compare flights.",
            "available_count": len(jobs),
        }

    base = next((j for j in jobs if j.id == baseline_id), jobs[0]) if baseline_id else jobs[0]
    targ = next((j for j in jobs if j.id == target_id), jobs[-1]) if target_id else jobs[-1]

    return {
        "comparable": True,
        "baseline": {
            "id": base.id,
            "title": base.title,
            "inspection_date": base.inspection_date.isoformat() if base.inspection_date else None,
            "point_count": base.point_count,
            "keypoint_matches": base.keypoint_matches,
            "frame_count": base.frame_count,
        },
        "target": {
            "id": targ.id,
            "title": targ.title,
            "inspection_date": targ.inspection_date.isoformat() if targ.inspection_date else None,
            "point_count": targ.point_count,
            "keypoint_matches": targ.keypoint_matches,
            "frame_count": targ.frame_count,
        },
        "point_count_delta": targ.point_count - base.point_count,
        "keypoint_match_delta": targ.keypoint_matches - base.keypoint_matches,
    }


@router.get("/timeline/{project_id}")
def get_drone_timeline(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get chronological timeline of drone inspections for 4D comparison."""
    jobs = (
        db.query(PhotogrammetryJob)
        .filter(
            PhotogrammetryJob.project_id == project_id,
            PhotogrammetryJob.source_mode == "drone",
        )
        .order_by(PhotogrammetryJob.inspection_date.asc(), PhotogrammetryJob.created_at.asc())
        .all()
    )

    timeline = []
    for job in jobs:
        timeline.append({
            "id": job.id,
            "title": job.title,
            "status": job.status,
            "inspection_date": job.inspection_date.isoformat() if job.inspection_date else None,
            "created_at": job.created_at.isoformat() if job.created_at else None,
            "media_type": job.media_type,
            "frame_count": job.frame_count,
            "point_count": job.point_count,
            "engine_used": job.engine_used,
            "keypoint_matches": job.keypoint_matches,
            "floor_label": job.floor_label,
            "reconstructed_ply_path": job.reconstructed_ply_path,
            "gltf_path": getattr(job, 'gltf_path', None),
            "camera_poses": json.loads(job.camera_poses_json) if job.camera_poses_json else [],
            "error_message": job.error_message,
        })

    return {
        "project_id": project_id,
        "total_inspections": len(timeline),
        "completed_inspections": len([t for t in timeline if t["status"] == "completed"]),
        "timeline": timeline,
    }


@router.get("/flight-path/{job_id}")
def get_flight_path(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get camera poses/flight path for drone reconstruction."""
    job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Drone job not found")

    poses = json.loads(job.camera_poses_json) if job.camera_poses_json else []

    return {
        "job_id": job_id,
        "title": job.title,
        "inspection_date": job.inspection_date.isoformat() if job.inspection_date else None,
        "camera_poses": poses,
        "total_poses": len(poses),
    }


@router.post("/compare-detailed/{project_id}")
def compare_drone_inspections_detailed(
    project_id: int,
    baseline_id: int,
    target_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Detailed comparison between two drone inspections with deviation analysis."""
    base = db.query(PhotogrammetryJob).filter(
        PhotogrammetryJob.id == baseline_id,
        PhotogrammetryJob.project_id == project_id,
        PhotogrammetryJob.source_mode == "drone",
        PhotogrammetryJob.status == "completed",
    ).first()

    targ = db.query(PhotogrammetryJob).filter(
        PhotogrammetryJob.id == target_id,
        PhotogrammetryJob.project_id == project_id,
        PhotogrammetryJob.source_mode == "drone",
        PhotogrammetryJob.status == "completed",
    ).first()

    if not base or not targ:
        raise HTTPException(status_code=404, detail="One or both drone inspections not found")

    # If both have linked scans, we can compare point clouds
    base_scan_id = base.linked_scan_id
    targ_scan_id = targ.linked_scan_id

    return {
        "comparison_id": f"drone_compare_{base_id}_{target_id}",
        "baseline": {
            "id": base.id,
            "title": base.title,
            "inspection_date": base.inspection_date.isoformat() if base.inspection_date else None,
            "point_count": base.point_count,
            "keypoint_matches": base.keypoint_matches,
            "frame_count": base.frame_count,
            "linked_scan_id": base_scan_id,
            "camera_poses": json.loads(base.camera_poses_json) if base.camera_poses_json else [],
        },
        "target": {
            "id": targ.id,
            "title": targ.title,
            "inspection_date": targ.inspection_date.isoformat() if targ.inspection_date else None,
            "point_count": targ.point_count,
            "keypoint_matches": targ.keypoint_matches,
            "frame_count": targ.frame_count,
            "linked_scan_id": targ_scan_id,
            "camera_poses": json.loads(targ.camera_poses_json) if targ.camera_poses_json else [],
        },
        "metrics_delta": {
            "point_count_change": targ.point_count - base.point_count,
            "keypoint_match_change": targ.keypoint_matches - base.keypoint_matches,
            "frame_count_change": targ.frame_count - base.frame_count,
        },
        "recommendations": [
            "Use /scans/{scan_id}/points to load both point clouds for visual comparison",
            "Run deviation analysis against BIM model for each inspection separately",
            "Compare deviation counts over time to track construction progress",
        ],
    }


@router.post("/{job_id}/detect-defects")
def detect_defects_on_drone_capture(
    job_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run YOLOv8 + OpenCV Structural Defect AI across captured drone frames/keyframes and log a DefectInspection."""
    job = db.query(PhotogrammetryJob).filter(
        PhotogrammetryJob.id == job_id,
        PhotogrammetryJob.source_mode == "drone",
    ).first()
    if not job:
        raise HTTPException(status_code=404, detail="Drone inspection job not found")

    frames_dir = os.path.join(settings.UPLOAD_DIR, "reconstructions", f"job_{job.id}", "frames")
    frame_paths: List[str] = []
    if os.path.isdir(frames_dir):
        frame_paths = [
            os.path.join(frames_dir, fn)
            for fn in sorted(os.listdir(frames_dir))
            if fn.lower().endswith((".jpg", ".jpeg", ".png"))
        ]
    if not frame_paths:
        frame_paths = [p for p in json.loads(job.input_files_json or "[]") if os.path.exists(p)]

    if not frame_paths:
        raise HTTPException(status_code=400, detail="No aerial image frames found for defect analysis.")

    import cv2
    sample_frames = frame_paths[:3] if len(frame_paths) <= 3 else [frame_paths[0], frame_paths[len(frame_paths) // 2], frame_paths[-1]]
    lead_img_path = sample_frames[0]
    lead_img = cv2.imread(lead_img_path)
    h, w = lead_img.shape[:2] if lead_img is not None else (720, 1280)

    status_info = DefectService.get_model_status()
    active_engine = status_info.get("active_engine", "opencv_structural_cv_hybrid")
    detector = DefectService.get_detector()

    insp = DefectInspection(
        project_id=job.project_id,
        title=f"DroneVision Aerial Scan: {job.title}",
        image_filename=os.path.basename(lead_img_path),
        image_path=lead_img_path,
        floor_number=1,
        location_label=job.floor_label or "Roof / Facade",
        inspection_date=job.inspection_date or datetime.now(timezone.utc),
        model_engine=active_engine,
        model_status="ready",
        image_width=w,
        image_height=h,
        defect_count=0,
        created_by_id=current_user.id,
        created_at=datetime.now(timezone.utc),
    )
    db.add(insp)
    db.flush()

    created_objs: List[SurfaceDefect] = []
    for f_idx, fpath in enumerate(sample_frames):
        for pred in detector.predict(fpath):
            d = SurfaceDefect(
                inspection_id=insp.id,
                project_id=job.project_id,
                category=pred["category"],
                severity=pred["severity"],
                confidence=pred["confidence"],
                bbox_x=pred["bbox_x"],
                bbox_y=pred["bbox_y"],
                bbox_w=pred["bbox_w"],
                bbox_h=pred["bbox_h"],
                source=pred.get("source", "opencv_structural_cv"),
                description=f"[Aerial Frame {f_idx + 1}] {pred['description']}",
            )
            db.add(d)
            created_objs.append(d)

    db.flush()
    confs = [d.confidence for d in created_objs if d.confidence is not None]
    annotated_path = os.path.join(
        os.path.dirname(lead_img_path),
        f"drone_annotated_{insp.id}.jpg",
    )
    rendered = DefectService.render_annotated_image(
        lead_img_path,
        [SurfaceDefectResponse.model_validate(x).model_dump() for x in created_objs],
        annotated_path,
    )
    insp.annotated_image_path = rendered
    insp.defect_count = len(created_objs)
    insp.avg_confidence = round(sum(confs) / len(confs), 4) if confs else None
    db.commit()

    return {
        "inspection_id": insp.id,
        "job_id": job.id,
        "model_engine": active_engine,
        "frames_analyzed": len(sample_frames),
        "defects_found": len(created_objs),
        "defects": [SurfaceDefectResponse.model_validate(x).model_dump() for x in created_objs],
    }
