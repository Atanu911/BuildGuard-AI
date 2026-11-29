import json
import os
from datetime import datetime, timezone

from app.config import settings
from app.services.photogrammetry_service import PhotogrammetryError, PhotogrammetryService


def process_photogrammetry_job(db_session_factory, job_id: int) -> None:
    """Run Smart Scan or DroneVision reconstruction + AI construction materials/pipelining analysis."""
    from app.models.models import ActivityLog, PhotogrammetryJob, PointCloudScan, Project

    db = db_session_factory()
    try:
        job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == job_id).first()
        if not job:
            return
        project = db.query(Project).filter(Project.id == job.project_id).first()

        input_files = json.loads(job.input_files_json or "[]")
        work_dir = os.path.join(settings.UPLOAD_DIR, "reconstructions", f"job_{job.id}")
        os.makedirs(work_dir, exist_ok=True)
        frames_dir = os.path.join(work_dir, "frames")
        ply_path = os.path.join(work_dir, f"polycam_camera_scan_{job.id}.ply")

        video_exts = {".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v"}
        video_files = [p for p in input_files if os.path.exists(p) and os.path.splitext(p)[1].lower() in video_exts]
        photo_files = [p for p in input_files if os.path.exists(p) and os.path.splitext(p)[1].lower() not in video_exts]

        image_paths: list[str] = []
        if video_files:
            job.status = "extracting_frames"
            db.commit()
            for v_idx, v_path in enumerate(video_files):
                sub_frames = os.path.join(frames_dir, f"vid_{v_idx}")
                extracted = PhotogrammetryService.extract_keyframes_from_video(
                    v_path, sub_frames, max_frames=20
                )
                image_paths.extend(extracted)

        # Append all uploaded authenticity / multi-angle photos alongside extracted video keyframes
        image_paths.extend(photo_files)

        job.status = "matching_features"
        job.frame_count = len(image_paths)
        db.commit()

        job.status = "reconstructing"
        db.commit()

        result = PhotogrammetryService.run_reconstruction(
            image_paths,
            work_dir,
            ply_path,
            prefer_polycam=(job.source_mode != "drone"),
        )

        construction_plan = PhotogrammetryService.analyze_construction_requirements(
            image_paths=image_paths,
            project_name=project.name if project else f"Project #{job.project_id}",
            project_location=project.location if project else "",
            num_floors=project.num_floors if project else 4,
            construction_stage=project.construction_stage if project else "Superstructure",
            floor_label=job.floor_label or "General Site",
            media_type=job.media_type,
        )

        file_size = os.path.getsize(ply_path) if os.path.exists(ply_path) else 0
        source_type = (
            "drone_photogrammetry" if job.source_mode == "drone" else "polycam_camera"
        )
        friendly_name = (
            f"Polycam_{len(video_files)}v_{len(photo_files)}p_{job.id}.ply"
            if job.source_mode != "drone"
            else os.path.basename(ply_path)
        )

        # Register reconstructed point cloud as a PointCloudScan so Scan & Compare ingests it seamlessly alongside BIM
        scan_record = PointCloudScan(
            project_id=job.project_id,
            filename=ply_path,
            original_filename=friendly_name,
            file_size=file_size,
            file_format="PLY",
            original_point_count=result["point_count"],
            processed_point_count=result["point_count"],
            bounding_box=json.dumps(result.get("bounding_box", {})),
            processing_status="completed",
            processing_duration=1.5,
            scan_date=job.inspection_date or datetime.now(timezone.utc),
            upload_timestamp=datetime.now(timezone.utc),
            source_type=source_type,
            inspection_date=job.inspection_date or datetime.now(timezone.utc),
            floor_label=job.floor_label,
        )
        db.add(scan_record)
        db.flush()

        job.status = "completed"
        job.engine_used = result["engine_used"]
        job.frame_count = result["frame_count"]
        job.keypoint_matches = result["keypoint_matches"]
        job.reconstructed_ply_path = ply_path
        job.point_count = result["point_count"]
        job.linked_scan_id = scan_record.id
        job.camera_poses_json = json.dumps(result.get("camera_poses", []))
        job.metrics_json = json.dumps(
            {
                "bounding_box": result.get("bounding_box", {}),
                "ply_size_bytes": file_size,
                "construction_plan": construction_plan,
            }
        )
        job.error_message = None
        job.completed_at = datetime.now(timezone.utc)

        db.add(
            ActivityLog(
                project_id=job.project_id,
                user_id=job.created_by_id,
                action=f"{job.source_mode}_reconstruction_completed",
                details=(
                    f"{job.title}: reconstructed {result['point_count']} 3D points from "
                    f"{result['frame_count']} views using {result['engine_used']}."
                ),
            )
        )
        db.commit()
    except PhotogrammetryError as pe:
        job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == job_id).first()
        if job:
            job.status = "failed"
            job.error_message = str(pe)
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
    except Exception as exc:
        job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == job_id).first()
        if job:
            job.status = "failed"
            job.error_message = f"Reconstruction error: {exc}"
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        db.close()
