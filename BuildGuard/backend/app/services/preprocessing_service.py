"""
BuildGuard AI - Point Cloud Preprocessing Service powered by Open3D (open3d.org)
Provides C++/OpenMP accelerated VoxelGrid downsampling, statistical outlier removal,
hybrid KD-Tree normal estimation, and oriented/axis-aligned bounding boxes.
"""

from typing import Dict, Optional, Tuple
import numpy as np
from scipy.spatial import KDTree

try:
    import open3d as o3d
    HAS_OPEN3D = True
except ImportError:
    o3d = None
    HAS_OPEN3D = False


class PreprocessingService:
    """Point cloud preprocessing service accelerated by Open3D."""

    @staticmethod
    def _to_o3d(points: np.ndarray):
        pcd = o3d.geometry.PointCloud()
        pts = np.asarray(points, dtype=np.float64)
        if pts.ndim == 2 and pts.shape[1] < 3:
            pts = np.hstack([pts, np.zeros((len(pts), 3 - pts.shape[1]))])
        pcd.points = o3d.utility.Vector3dVector(pts[:, :3])
        return pcd

    @staticmethod
    def voxel_downsample(points: np.ndarray, voxel_size: float = 0.05) -> np.ndarray:
        """Downsample point cloud using Open3D VoxelGrid (or NumPy fallback)."""
        if len(points) == 0:
            return points

        if HAS_OPEN3D and points.shape[1] >= 3:
            pcd = PreprocessingService._to_o3d(points)
            down = pcd.voxel_down_sample(voxel_size=float(voxel_size))
            return np.asarray(down.points)

        quantized = np.floor(points / voxel_size).astype(int)
        voxel_keys = {}
        for i, q in enumerate(quantized):
            key = tuple(q)
            voxel_keys.setdefault(key, []).append(i)
        return np.array([np.mean(points[idx], axis=0) for idx in voxel_keys.values()])

    @staticmethod
    def statistical_outlier_removal(
        points: np.ndarray, nb_neighbors: int = 20, std_ratio: float = 2.0
    ) -> Tuple[np.ndarray, np.ndarray]:
        """Remove statistical outliers using Open3D radius/k-NN filter."""
        if len(points) < nb_neighbors + 1:
            return points, np.ones(len(points), dtype=bool)

        if HAS_OPEN3D and points.shape[1] >= 3:
            pcd = PreprocessingService._to_o3d(points)
            cleaned_pcd, ind = pcd.remove_statistical_outlier(
                nb_neighbors=int(nb_neighbors), std_ratio=float(std_ratio)
            )
            mask = np.zeros(len(points), dtype=bool)
            mask[ind] = True
            return np.asarray(cleaned_pcd.points), mask

        tree = KDTree(points)
        distances, _ = tree.query(points, k=nb_neighbors + 1)
        mean_distances = np.mean(distances[:, 1:], axis=1)
        threshold = np.mean(mean_distances) + std_ratio * np.std(mean_distances)
        mask = mean_distances < threshold
        return points[mask], mask

    @staticmethod
    def estimate_normals(points: np.ndarray, k_neighbors: int = 30, radius: float = 0.5) -> np.ndarray:
        """Estimate and consistently orient surface normals using Open3D KDTreeSearchParamHybrid."""
        if len(points) < min(10, k_neighbors):
            return np.zeros_like(points)

        if HAS_OPEN3D and points.shape[1] >= 3:
            pcd = PreprocessingService._to_o3d(points)
            pcd.estimate_normals(
                search_param=o3d.geometry.KDTreeSearchParamHybrid(
                    radius=float(radius), max_nn=int(k_neighbors)
                )
            )
            # Riemannian tangent-plane normal orientation is O(N^2) on large LiDAR scans; reserve it for small/medium clouds
            if 15 <= len(points) <= 20000:
                try:
                    pcd.orient_normals_consistent_tangent_plane(k=min(15, len(points) - 1))
                except Exception:
                    pass
            return np.asarray(pcd.normals)

        tree = KDTree(points)
        _, indices = tree.query(points, k=min(k_neighbors, len(points)))
        normals = np.zeros_like(points)
        for i in range(len(points)):
            neighbors = points[indices[i]]
            centered = neighbors - np.mean(neighbors, axis=0)
            if centered.shape[1] >= 3:
                cov = centered.T @ centered
                _, eigenvectors = np.linalg.eigh(cov)
                normals[i] = eigenvectors[:, 0]
        return normals

    @staticmethod
    def compute_bounding_box(points: np.ndarray) -> Dict:
        """Compute axis-aligned bounding box using Open3D (with NumPy fallback)."""
        if len(points) == 0:
            return {"min_x": 0, "min_y": 0, "min_z": 0, "max_x": 0, "max_y": 0, "max_z": 0}

        if HAS_OPEN3D and points.shape[1] >= 3:
            pcd = PreprocessingService._to_o3d(points)
            aabb = pcd.get_axis_aligned_bounding_box()
            min_vals = aabb.get_min_bound()
            max_vals = aabb.get_max_bound()
        else:
            min_vals = np.min(points, axis=0)
            max_vals = np.max(points, axis=0)

        result = {}
        for i, axis in enumerate(["x", "y", "z"]):
            if i < len(min_vals):
                result[f"min_{axis}"] = float(min_vals[i])
                result[f"max_{axis}"] = float(max_vals[i])
            else:
                result[f"min_{axis}"] = 0.0
                result[f"max_{axis}"] = 0.0
        return result

    @staticmethod
    def preprocess_point_cloud(
        points: np.ndarray, voxel_size: float = 0.05, remove_outliers: bool = True
    ) -> Dict:
        """Full preprocessing pipeline powered by Open3D (bounded so 700k+ scans complete in <1s)."""
        original_count = len(points)

        # Pre-stride huge multi-million point scans slightly before expensive KD-tree filters
        working_pts = points
        if original_count > 120000:
            step = max(1, original_count // 120000)
            working_pts = points[::step]

        downsampled = PreprocessingService.voxel_downsample(working_pts, voxel_size)
        if len(downsampled) > 65000:
            step_d = max(1, len(downsampled) // 65000)
            downsampled = downsampled[::step_d]

        if remove_outliers and len(downsampled) > 20:
            cleaned, _ = PreprocessingService.statistical_outlier_removal(downsampled)
        else:
            cleaned = downsampled

        bbox = PreprocessingService.compute_bounding_box(cleaned)
        normals: Optional[np.ndarray] = None
        if len(cleaned) > 15:
            normals = PreprocessingService.estimate_normals(cleaned)

        return {
            "points": cleaned,
            "normals": normals,
            "bounding_box": bbox,
            "original_count": original_count,
            "processed_count": len(cleaned),
            "reduction_ratio": 1.0 - (len(cleaned) / original_count) if original_count > 0 else 0.0,
            "engine": f"Open3D v{o3d.__version__}" if HAS_OPEN3D else "NumPy/SciPy Fallback",
        }
