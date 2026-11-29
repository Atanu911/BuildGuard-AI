import numpy as np
from scipy.spatial import KDTree
from scipy.spatial.distance import directed_hausdorff
from typing import Dict, List, Tuple, Optional


class DeviationService:
    """Geometric deviation detection engine."""

    # Default tolerance thresholds (mm)
    DEFAULT_TOLERANCES = {
        "column": {"correct": 10, "warning": 25, "critical": 50},
        "beam": {"correct": 10, "warning": 25, "critical": 50},
        "wall": {"correct": 15, "warning": 30, "critical": 60},
        "slab": {"correct": 15, "warning": 30, "critical": 60},
        "door": {"correct": 10, "warning": 20, "critical": 40},
        "window": {"correct": 10, "warning": 20, "critical": 40},
        "pipe": {"correct": 5, "warning": 15, "critical": 30},
        "default": {"correct": 10, "warning": 25, "critical": 50},
    }

    @staticmethod
    def euclidean_distance(p1: np.ndarray, p2: np.ndarray) -> float:
        """Calculate Euclidean distance between two points."""
        return float(np.linalg.norm(p1 - p2))

    @staticmethod
    def point_to_plane_distance(point: np.ndarray, plane_point: np.ndarray,
                                plane_normal: np.ndarray) -> float:
        """Calculate point-to-plane distance."""
        normal = plane_normal / np.linalg.norm(plane_normal)
        return float(abs(np.dot(point - plane_point, normal)))

    @staticmethod
    def chamfer_distance(set_a: np.ndarray, set_b: np.ndarray) -> float:
        """Calculate Chamfer distance between two point sets."""
        tree_a = KDTree(set_a)
        tree_b = KDTree(set_b)

        dist_a_to_b, _ = tree_b.query(set_a)
        dist_b_to_a, _ = tree_a.query(set_b)

        chamfer = np.mean(dist_a_to_b) + np.mean(dist_b_to_a)
        return float(chamfer)

    @staticmethod
    def hausdorff_distance(set_a: np.ndarray, set_b: np.ndarray) -> float:
        """Calculate Hausdorff distance between two point sets."""
        d_ab = directed_hausdorff(set_a, set_b)[0]
        d_ba = directed_hausdorff(set_b, set_a)[0]
        return float(max(d_ab, d_ba))

    @staticmethod
    def bounding_box_comparison(bb1: Dict, bb2: Dict) -> Dict:
        """Compare two bounding boxes.
        Each bb has keys: min_x, min_y, min_z, max_x, max_y, max_z
        """
        dim_diffs = {}
        for axis in ['x', 'y', 'z']:
            planned_size = bb1[f'max_{axis}'] - bb1[f'min_{axis}']
            actual_size = bb2[f'max_{axis}'] - bb2[f'min_{axis}']
            dim_diffs[axis] = {
                'planned': float(planned_size),
                'actual': float(actual_size),
                'difference': float(actual_size - planned_size),
                'difference_abs': float(abs(actual_size - planned_size))
            }

        center1 = np.array([(bb1['min_x'] + bb1['max_x']) / 2, (bb1['min_y'] + bb1['max_y']) / 2, (bb1['min_z'] + bb1['max_z']) / 2])
        center2 = np.array([(bb2['min_x'] + bb2['max_x']) / 2, (bb2['min_y'] + bb2['max_y']) / 2, (bb2['min_z'] + bb2['max_z']) / 2])

        return {
            'center_offset': float(np.linalg.norm(center1 - center2)),
            'dimensional_differences': dim_diffs
        }

    @staticmethod
    def surface_coverage(planned_points: np.ndarray, actual_points: np.ndarray,
                         threshold: float = 0.1) -> Dict:
        """Analyze surface coverage between planned and actual."""
        tree = KDTree(actual_points)
        distances, _ = tree.query(planned_points)

        covered = np.sum(distances < threshold)
        total = len(planned_points)

        return {
            'coverage_ratio': float(covered / total) if total > 0 else 0.0,
            'covered_points': int(covered),
            'total_points': int(total),
            'mean_distance': float(np.mean(distances)),
            'max_distance': float(np.max(distances)),
            'std_distance': float(np.std(distances))
        }

    @staticmethod
    def classify_deviation(magnitude_mm: float, component_type: str = "default",
                           custom_tolerances: Optional[Dict] = None) -> str:
        """Classify deviation severity based on magnitude and component type."""
        tolerances = custom_tolerances or DeviationService.DEFAULT_TOLERANCES
        thresholds = tolerances.get(component_type.lower(), tolerances.get("default", {"correct": 10, "warning": 25, "critical": 50}))

        if magnitude_mm <= thresholds["correct"]:
            return "correct"
        elif magnitude_mm <= thresholds["warning"]:
            return "warning"
        elif magnitude_mm <= thresholds["critical"]:
            return "critical"
        else:
            return "critical"

    @staticmethod
    def detect_missing_components(planned_components: List[Dict],
                                  actual_points: np.ndarray,
                                  coverage_threshold: float = 0.3) -> List[Dict]:
        """Detect components that exist in plan but not in actual scan."""
        missing = []
        tree = KDTree(actual_points) if len(actual_points) > 0 else None

        for comp in planned_components:
            if 'position' not in comp:
                continue
            pos = np.array(comp['position'])

            if tree is not None:
                distances, _ = tree.query(pos.reshape(1, -1) if pos.ndim == 1 else pos, k=min(10, len(actual_points)))
                min_dist = np.min(distances)

                if min_dist > coverage_threshold:
                    missing.append({
                        'component_id': comp.get('id', 'unknown'),
                        'component_type': comp.get('type', 'unknown'),
                        'position': pos.tolist(),
                        'nearest_actual_distance': float(min_dist),
                        'confidence': min(1.0, float(min_dist / coverage_threshold))
                    })

        return missing

    @staticmethod
    def run_full_detection(planned_points: np.ndarray, actual_points: np.ndarray,
                           components: Optional[List[Dict]] = None) -> Dict:
        """Run complete deviation detection pipeline."""
        results = {
            'chamfer_distance': DeviationService.chamfer_distance(planned_points, actual_points),
            'hausdorff_distance': DeviationService.hausdorff_distance(planned_points, actual_points),
        }

        # Point-wise distances
        tree = KDTree(actual_points)
        distances, indices = tree.query(planned_points)

        results['point_distances'] = {
            'mean': float(np.mean(distances)),
            'max': float(np.max(distances)),
            'min': float(np.min(distances)),
            'std': float(np.std(distances)),
            'median': float(np.median(distances)),
            'p95': float(np.percentile(distances, 95)),
            'p99': float(np.percentile(distances, 99))
        }

        # Surface coverage
        results['surface_coverage'] = DeviationService.surface_coverage(planned_points, actual_points)

        # Detect per-component deviations
        component_deviations = []
        if components:
            for comp in components:
                pos = np.array(comp.get('position', [0, 0, 0]))
                actual_pos = actual_points[tree.query(pos.reshape(1, -1))[1][0]]
                mag = float(np.linalg.norm(pos - actual_pos)) * 1000  # Convert to mm

                severity = DeviationService.classify_deviation(mag, comp.get('type', 'default'))

                component_deviations.append({
                    'component_id': comp.get('id', 'unknown'),
                    'component_type': comp.get('type', 'unknown'),
                    'planned_position': pos.tolist(),
                    'actual_position': actual_pos.tolist(),
                    'deviation_magnitude_mm': mag,
                    'severity': severity,
                    'deviation_type': 'position'
                })

        results['component_deviations'] = component_deviations

        return results
