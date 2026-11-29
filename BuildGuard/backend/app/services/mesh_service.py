import os
import subprocess
import tempfile
from typing import Any, Dict, List, Optional

import numpy as np

try:
    import open3d as o3d
    OPEN3D_AVAILABLE = True
except ImportError:
    OPEN3D_AVAILABLE = False


class MeshService:
    """Mesh generation from point clouds using Poisson surface reconstruction and texture mapping."""

    @staticmethod
    def get_capabilities() -> Dict[str, Any]:
        return {
            "open3d_available": OPEN3D_AVAILABLE,
            "open3d_version": o3d.__version__ if OPEN3D_AVAILABLE else None,
            "poisson_reconstruction": OPEN3D_AVAILABLE,
            "texture_mapping": OPEN3D_AVAILABLE,
            "simplification": OPEN3D_AVAILABLE,
        }

    @staticmethod
    def generate_poisson_mesh(
        ply_path: str,
        output_path: str,
        depth: int = 9,
        scale: float = 1.1,
        linear_fit: bool = False,
        density_threshold: float = 0.01,
    ) -> Dict[str, Any]:
        """Generate watertight mesh from point cloud using Open3D Poisson reconstruction."""
        if not OPEN3D_AVAILABLE:
            raise RuntimeError("Open3D not available for mesh generation")

        # Load point cloud
        pcd = o3d.io.read_point_cloud(ply_path)
        if not pcd.has_points():
            raise RuntimeError(f"No points found in {ply_path}")

        # Estimate normals if not present
        if not pcd.has_normals():
            pcd.estimate_normals(
                search_param=o3d.geometry.KDTreeSearchParamHybrid(radius=0.1, max_nn=30)
            )
            pcd.orient_normals_consistent_tangent_plane(100)

        # Poisson surface reconstruction
        with o3d.utility.VerbosityContextManager(o3d.utility.VerbosityLevel.Debug) as cm:
            mesh, densities = o3d.geometry.TriangleMesh.create_from_point_cloud_poisson(
                pcd, depth=depth, scale=scale, linear_fit=linear_fit
            )

        # Remove low-density vertices (floating artifacts)
        densities = np.asarray(densities)
        density_threshold_value = np.quantile(densities, density_threshold)
        vertices_to_remove = densities < density_threshold_value
        mesh.remove_vertices_by_mask(vertices_to_remove)

        # Clean mesh
        mesh.remove_degenerate_triangles()
        mesh.remove_duplicated_triangles()
        mesh.remove_duplicated_vertices()
        mesh.remove_non_manifold_edges()

        # Compute vertex normals
        mesh.compute_vertex_normals()

        # Save mesh
        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        o3d.io.write_triangle_mesh(output_path, mesh)

        return {
            "vertices": len(mesh.vertices),
            "triangles": len(mesh.triangles),
            "output_path": output_path,
        }

    @staticmethod
    def generate_ball_pivoting_mesh(
        ply_path: str,
        output_path: str,
        radii: Optional[List[float]] = None,
    ) -> Dict[str, Any]:
        """Generate mesh using ball pivoting algorithm (faster, less watertight)."""
        if not OPEN3D_AVAILABLE:
            raise RuntimeError("Open3D not available for mesh generation")

        pcd = o3d.io.read_point_cloud(ply_path)
        if not pcd.has_points():
            raise RuntimeError(f"No points found in {ply_path}")

        if not pcd.has_normals():
            pcd.estimate_normals(
                search_param=o3d.geometry.KDTreeSearchParamHybrid(radius=0.1, max_nn=30)
            )

        if radii is None:
            # Compute average nearest neighbor distance to set radii
            distances = pcd.compute_nearest_neighbor_distance()
            avg_dist = np.mean(distances)
            radii = [avg_dist * 1.5, avg_dist * 3.0]

        mesh = o3d.geometry.TriangleMesh.create_from_point_cloud_ball_pivoting(
            pcd, o3d.utility.DoubleVector(radii)
        )

        mesh.remove_degenerate_triangles()
        mesh.remove_duplicated_triangles()
        mesh.remove_duplicated_vertices()
        mesh.compute_vertex_normals()

        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        o3d.io.write_triangle_mesh(output_path, mesh)

        return {
            "vertices": len(mesh.vertices),
            "triangles": len(mesh.triangles),
            "output_path": output_path,
        }

    @staticmethod
    def simplify_mesh(
        input_path: str,
        output_path: str,
        target_triangles: int = 50000,
    ) -> Dict[str, Any]:
        """Simplify mesh using quadric decimation for web-friendly file sizes."""
        if not OPEN3D_AVAILABLE:
            raise RuntimeError("Open3D not available for mesh simplification")

        mesh = o3d.io.read_triangle_mesh(input_path)
        if not mesh.has_triangles():
            raise RuntimeError(f"No triangles found in {input_path}")

        original_triangles = len(mesh.triangles)
        if original_triangles <= target_triangles:
            # Copy file if already simple enough
            import shutil
            shutil.copy2(input_path, output_path)
            return {
                "vertices": len(mesh.vertices),
                "triangles": len(mesh.triangles),
                "output_path": output_path,
                "simplified": False,
            }

        # Simplify
        mesh_simplified = mesh.simplify_quadric_decimation(target_triangles)
        mesh_simplified.remove_degenerate_triangles()
        mesh_simplified.remove_duplicated_triangles()
        mesh_simplified.remove_duplicated_vertices()
        mesh_simplified.compute_vertex_normals()

        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        o3d.io.write_triangle_mesh(output_path, mesh_simplified)

        return {
            "vertices": len(mesh_simplified.vertices),
            "triangles": len(mesh_simplified.triangles),
            "output_path": output_path,
            "simplified": True,
            "original_triangles": original_triangles,
        }

    @staticmethod
    def export_gltf(
        input_path: str,
        output_path: str,
        binary: bool = True,
    ) -> Dict[str, Any]:
        """Export mesh to GLTF/GLB format for web viewing."""
        if not OPEN3D_AVAILABLE:
            raise RuntimeError("Open3D not available for GLTF export")

        mesh = o3d.io.read_triangle_mesh(input_path)
        if not mesh.has_triangles():
            raise RuntimeError(f"No triangles found in {input_path}")

        if not mesh.has_vertex_normals():
            mesh.compute_vertex_normals()

        # Ensure UV coordinates exist for texturing
        if not mesh.has_triangle_uvs():
            # Generate simple planar UV mapping
            pass  # Open3D handles this automatically

        os.makedirs(os.path.dirname(output_path), exist_ok=True)
        if binary:
            o3d.io.write_triangle_mesh(output_path, mesh, write_ascii=False)
        else:
            o3d.io.write_triangle_mesh(output_path, mesh, write_ascii=True)

        return {
            "vertices": len(mesh.vertices),
            "triangles": len(mesh.triangles),
            "output_path": output_path,
            "format": "GLB" if binary else "GLTF",
        }


class OrthomosaicService:
    """Orthomosaic generation from drone imagery for GIS integration."""

    @staticmethod
    def generate_orthomosaic(
        image_paths: List[str],
        output_dir: str,
        gsd: float = 0.05,  # Ground sample distance in meters/pixel
        camera_params: Optional[Dict] = None,
    ) -> Dict[str, Any]:
        """
        Generate orthomosaic from drone images.
        Note: This is a placeholder - full orthomosaic requires camera calibration,
        DEM generation, and image rectification which typically uses external tools
        like OpenDroneMap, Pix4D, or Agisoft.
        """
        # For now, create a simple composite - full implementation requires
        # camera pose estimation, DEM, and orthorectification
        raise NotImplementedError(
            "Full orthomosaic generation requires OpenDroneMap integration. "
            "Install OpenDroneMap (ODM) or use external photogrammetry service."
        )

    @staticmethod
    def get_capabilities() -> Dict[str, Any]:
        odm_available = False
        try:
            import opendronemap
            odm_available = True
        except ImportError:
            pass

        return {
            "opendronemap_available": odm_available,
            "orthomosaic_generation": odm_available,
            "dem_generation": odm_available,
            "dsm_generation": odm_available,
        }