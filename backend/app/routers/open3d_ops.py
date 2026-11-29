"""
BuildGuard AI - Open3D C++ Point Cloud & Mesh Intelligence Router (open3d.org)
"""

import os
from typing import List, Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.core.authentication import get_current_user
from app.database import get_db
from app.models.models import User
from app.services.open3d_service import Open3DService, o3d

router = APIRouter(prefix="/open3d", tags=["Open3D 3D Geometry Engine"])


def _require_open3d() -> None:
    if o3d is None:
        raise HTTPException(
            status_code=503,
            detail="Open3D C++ geometry engine is not installed in this Python runtime. Architectural cloud & GLB endpoints still run via Trimesh fallback.",
        )


class Open3DOperationParams(BaseModel):
    scan_id: Optional[int] = None
    eps: float = 0.75
    min_points: int = 18
    depth: int = 6
    max_planes: int = 6
    camera_location: Optional[List[float]] = None


@router.get("/status")
def get_open3d_status(current_user: User = Depends(get_current_user)):
    """Report Open3D version and enabled C++ 3D processing pipelines."""
    return Open3DService.get_capabilities()


@router.get("/architectural-cloud/{project_id}")
def get_architectural_cloud(
    project_id: int,
    scan_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Stream real-time Open3D C++ surface-sampled architectural point cloud in WebGL Y-Up."""
    return Open3DService.get_architectural_cloud_yup(project_id=project_id, db=db, scan_id=scan_id)


@router.get("/architectural-glb/{project_id}")
def download_architectural_glb(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Export real-time Open3D C++ architectural TriangleMesh as a PBR .GLB binary."""
    glb_path = Open3DService.export_architectural_glb(project_id=project_id, db=db)
    return FileResponse(
        glb_path,
        media_type="model/gltf-binary",
        filename=f"buildguard_project_{project_id}_open3d_twin.glb",
    )


@router.post("/segment-planes/{project_id}")
def segment_structural_planes(
    project_id: int,
    params: Open3DOperationParams = Open3DOperationParams(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run Open3D iterative RANSAC plane segmentation to measure slab flatness and wall plumbness."""
    _require_open3d()
    return Open3DService.segment_structural_planes(
        project_id=project_id,
        db=db,
        scan_id=params.scan_id,
        max_planes=params.max_planes,
    )


@router.post("/cluster-elements/{project_id}")
def cluster_structural_components(
    project_id: int,
    params: Open3DOperationParams = Open3DOperationParams(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run Open3D DBSCAN spatial clustering to extract columns, walls, and slab assemblies."""
    _require_open3d()
    return Open3DService.cluster_structural_components(
        project_id=project_id,
        db=db,
        scan_id=params.scan_id,
        eps=params.eps,
        min_points=params.min_points,
    )


@router.post("/reconstruct-mesh/{project_id}")
def reconstruct_poisson_mesh(
    project_id: int,
    params: Open3DOperationParams = Open3DOperationParams(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run Open3D Poisson Surface Reconstruction to export a watertight 3D triangle mesh."""
    _require_open3d()
    return Open3DService.reconstruct_poisson_mesh(
        project_id=project_id,
        db=db,
        scan_id=params.scan_id,
        depth=params.depth,
    )


@router.get("/mesh/{project_id}/download")
def download_reconstructed_mesh(
    project_id: int,
    current_user: User = Depends(get_current_user),
):
    """Download the Open3D Poisson reconstructed .PLY triangle mesh."""
    mesh_path = os.path.join(settings.OUTPUT_DIR, f"open3d_mesh_proj_{project_id}.ply")
    if not os.path.exists(mesh_path):
        raise HTTPException(
            status_code=404,
            detail="Mesh not generated yet. Run Poisson Mesh Reconstruction first.",
        )
    return FileResponse(
        mesh_path,
        media_type="application/octet-stream",
        filename=f"buildguard_project_{project_id}_open3d_poisson_mesh.ply",
    )


@router.post("/distance-heatmap/{project_id}")
def compute_distance_heatmap(
    project_id: int,
    params: Open3DOperationParams = Open3DOperationParams(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Compute Open3D Cloud-to-BIM point cloud distance heatmap colored by BuildGuard tolerance tiers."""
    _require_open3d()
    return Open3DService.compute_cloud_distance_heatmap(
        project_id=project_id,
        db=db,
        scan_id=params.scan_id,
    )


@router.post("/visibility/{project_id}")
def analyze_visibility_occlusion(
    project_id: int,
    params: Open3DOperationParams = Open3DOperationParams(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run Open3D Hidden Point Removal (HPR) to audit LiDAR/Drone visibility vs blindspot occlusions."""
    _require_open3d()
    return Open3DService.analyze_visibility_occlusion(
        project_id=project_id,
        db=db,
        camera_location=params.camera_location,
        scan_id=params.scan_id,
    )


@router.post("/reconstruct-bpa-mesh/{project_id}")
def reconstruct_ball_pivoting_mesh(
    project_id: int,
    params: Open3DOperationParams = Open3DOperationParams(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run Open3D Ball-Pivoting Algorithm (BPA) for sharp-edge structural mesh reconstruction."""
    _require_open3d()
    return Open3DService.reconstruct_ball_pivoting_mesh(
        project_id=project_id,
        db=db,
        scan_id=params.scan_id,
    )


@router.get("/bpa-mesh/{project_id}/download")
def download_bpa_mesh(
    project_id: int,
    current_user: User = Depends(get_current_user),
):
    """Download the Open3D Ball-Pivoting .PLY triangle mesh."""
    mesh_path = os.path.join(settings.OUTPUT_DIR, f"open3d_bpa_mesh_proj_{project_id}.ply")
    if not os.path.exists(mesh_path):
        raise HTTPException(
            status_code=404,
            detail="BPA mesh not generated yet. Run Ball-Pivoting Reconstruction first.",
        )
    return FileResponse(
        mesh_path,
        media_type="application/octet-stream",
        filename=f"buildguard_project_{project_id}_open3d_bpa_mesh.ply",
    )


@router.post("/multiway-stitch/{project_id}")
def run_multiway_scan_stitching(
    project_id: int,
    params: Open3DOperationParams = Open3DOperationParams(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run Open3D Multiway PoseGraph Levenberg-Marquardt loop-closure optimization across sector scans."""
    _require_open3d()
    return Open3DService.run_multiway_scan_stitching(
        project_id=project_id,
        db=db,
        scan_id=params.scan_id,
    )
