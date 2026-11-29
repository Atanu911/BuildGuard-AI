import json
import os
from datetime import datetime, timezone

from app.config import settings
from app.services.mesh_service import MeshService


def process_mesh_job(db_session_factory, job_id: int) -> None:
    """Generate mesh from reconstructed point cloud asynchronously."""
    from app.models.models import ActivityLog, PhotogrammetryJob

    db = db_session_factory()
    try:
        job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == job_id).first()
        if not job:
            return

        if not job.reconstructed_ply_path or not os.path.exists(job.reconstructed_ply_path):
            raise RuntimeError("Reconstructed PLY not found for mesh generation")

        work_dir = os.path.join(settings.UPLOAD_DIR, "meshes", f"job_{job.id}")
        os.makedirs(work_dir, exist_ok=True)

        ply_path = job.reconstructed_ply_path
        mesh_path = os.path.join(work_dir, f"mesh_{job.id}.obj")
        gltf_path = os.path.join(work_dir, f"mesh_{job.id}.glb")

        job.status = "meshing"
        db.commit()

        # Generate Poisson mesh
        mesh_result = MeshService.generate_poisson_mesh(
            ply_path=ply_path,
            output_path=mesh_path,
            depth=9,
            scale=1.1,
        )

        job.status = "exporting_gltf"
        db.commit()

        # Export to GLTF/GLB for web viewing
        gltf_result = MeshService.export_gltf(
            input_path=mesh_path,
            output_path=gltf_path,
            binary=True,
        )

        # Also create simplified version for quick loading
        simplified_path = os.path.join(work_dir, f"mesh_{job.id}_simplified.glb")
        MeshService.simplify_mesh(
            input_path=mesh_path,
            output_path=simplified_path,
            target_triangles=30000,
        )

        job.status = "completed"
        job.mesh_path = mesh_path
        job.gltf_path = gltf_path
        job.metrics_json = json.dumps({
            "mesh": mesh_result,
            "gltf": gltf_result,
            "simplified_path": simplified_path,
        })
        job.completed_at = datetime.now(timezone.utc)

        db.add(
            ActivityLog(
                project_id=job.project_id,
                user_id=job.created_by_id,
                action="mesh_generation_completed",
                details=(
                    f"Generated mesh with {mesh_result['triangles']} triangles, "
                    f"exported to GLB ({gltf_result['triangles']} triangles)."
                ),
            )
        )
        db.commit()
    except Exception as exc:
        job = db.query(PhotogrammetryJob).filter(PhotogrammetryJob.id == job_id).first()
        if job:
            job.status = "failed"
            job.error_message = f"Mesh generation error: {exc}"
            job.completed_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        db.close()