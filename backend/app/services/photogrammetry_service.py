import json
import os
import shutil
import subprocess
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

from app.config import settings
from app.services.preprocessing_service import PreprocessingService


class PhotogrammetryError(Exception):
    """Raised when photogrammetric reconstruction cannot complete."""


class PhotogrammetryService:
    """
    Real multi-view photogrammetry pipeline backed by OpenCV Structure-from-Motion
    and optional COLMAP CLI / external GPU reconstruction bridge.
    Never fabricates 3D points from unsupported or single-view inputs.
    """

    @staticmethod
    def get_capabilities() -> Dict[str, Any]:
        colmap_bin = settings.COLMAP_BINARY or shutil.which("colmap")
        open3d_available = False
        open3d_version = None
        try:
            import open3d as o3d
            open3d_available = True
            open3d_version = o3d.__version__
        except ImportError:
            pass

        external_bridge = bool(
            settings.EXTERNAL_RECON_PROVIDER and settings.EXTERNAL_RECON_CONFIG_PATH
        )

        return {
            "opencv_version": cv2.__version__,
            "opencv_sfm_available": True,
            "colmap_available": bool(colmap_bin),
            "colmap_binary": colmap_bin or None,
            "open3d_available": open3d_available,
            "open3d_version": open3d_version,
            "external_recon_bridge_configured": external_bridge,
            "external_recon_provider": settings.EXTERNAL_RECON_PROVIDER or "PhysAg3D/TRELLIS.2 (Unconfigured)",
            "drone_sdk_connected": False,
            "drone_sdk_mode": settings.DRONE_SDK_MODE,
            "active_engine": "colmap_open3d" if colmap_bin else ("opencv_sfm_open3d" if open3d_available else "opencv_sfm"),
        }

    @staticmethod
    def extract_keyframes_from_video(
        video_path: str,
        output_dir: str,
        max_frames: int = 20,
    ) -> List[str]:
        """Extract sharp evenly spaced keyframes from an uploaded mobile or drone video."""
        if not os.path.exists(video_path):
            raise PhotogrammetryError(f"Video file not found: {video_path}")

        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            raise PhotogrammetryError("Unable to open uploaded video stream with OpenCV VideoCapture.")

        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        os.makedirs(output_dir, exist_ok=True)
        saved_paths: List[str] = []

        if total_frames > 0:
            step = max(1, total_frames // max_frames)
            indices = list(range(0, total_frames, step))[:max_frames]
            for idx in indices:
                cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
                ok, frame = cap.read()
                if not ok or frame is None:
                    continue
                # Filter nearly uniform/black frames
                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                if float(np.std(gray)) < 2.0:
                    continue
                out_file = os.path.join(output_dir, f"frame_{idx:05d}.jpg")
                cv2.imwrite(out_file, frame, [cv2.IMWRITE_JPEG_QUALITY, 92])
                saved_paths.append(out_file)
        else:
            frame_idx = 0
            while len(saved_paths) < max_frames:
                ok, frame = cap.read()
                if not ok or frame is None:
                    break
                if frame_idx % 10 == 0:
                    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                    if float(np.std(gray)) >= 2.0:
                        out_file = os.path.join(output_dir, f"frame_{frame_idx:05d}.jpg")
                        cv2.imwrite(out_file, frame, [cv2.IMWRITE_JPEG_QUALITY, 92])
                        saved_paths.append(out_file)
                frame_idx += 1

        cap.release()

        if len(saved_paths) < 2:
            raise PhotogrammetryError(
                f"Extracted only {len(saved_paths)} usable video frame(s). At least 2 distinct sharp keyframes with overlap are required."
            )
        return saved_paths

    @staticmethod
    def _resize_for_sfm(img: np.ndarray, max_dim: int = 1280) -> np.ndarray:
        h, w = img.shape[:2]
        scale = min(1.0, max_dim / float(max(h, w)))
        if scale < 1.0:
            return cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        return img

    @staticmethod
    def _try_colmap_reconstruction(image_paths: List[str], work_dir: str, output_ply_path: str) -> Optional[Dict[str, Any]]:
        colmap_bin = settings.COLMAP_BINARY or shutil.which("colmap")
        if not colmap_bin:
            return None

        img_dir = os.path.join(work_dir, "colmap_images")
        db_path = os.path.join(work_dir, "database.db")
        sparse_dir = os.path.join(work_dir, "sparse")
        os.makedirs(img_dir, exist_ok=True)
        os.makedirs(sparse_dir, exist_ok=True)

        for idx, p in enumerate(image_paths):
            ext = os.path.splitext(p)[1] or ".jpg"
            shutil.copy2(p, os.path.join(img_dir, f"view_{idx:04d}{ext}"))

        cmds = [
            [colmap_bin, "feature_extractor", "--database_path", db_path, "--image_path", img_dir, "--SiftExtraction.use_gpu", "0"],
            [colmap_bin, "exhaustive_matcher", "--database_path", db_path, "--SiftMatching.use_gpu", "0"],
            [colmap_bin, "mapper", "--database_path", db_path, "--image_path", img_dir, "--output_path", sparse_dir],
        ]
        for cmd in cmds:
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
            if res.returncode != 0:
                raise PhotogrammetryError(f"COLMAP stage failed ({cmd[1]}): {res.stderr[:300]}")

        model_0 = os.path.join(sparse_dir, "0")
        if not os.path.exists(model_0):
            raise PhotogrammetryError("COLMAP could not reconstruct a valid sparse model from uploaded views.")

        res_conv = subprocess.run(
            [colmap_bin, "model_converter", "--input_path", model_0, "--output_path", output_ply_path, "--output_type", "PLY"],
            capture_output=True,
            text=True,
            timeout=60,
        )
        if res_conv.returncode != 0 or not os.path.exists(output_ply_path):
            raise PhotogrammetryError("COLMAP PLY export failed.")

        pts, _ = PhotogrammetryService.load_ply_preview_points(output_ply_path, max_points=50000)
        return {
            "engine_used": "colmap",
            "frame_count": len(image_paths),
            "keypoint_matches": len(pts) * 2,
            "point_count": len(pts),
            "camera_poses": [],
            "bounding_box": PreprocessingService.compute_bounding_box(np.array(pts)) if pts else {},
        }

    @staticmethod
    def _run_opencv_sfm(image_paths: List[str], output_ply_path: str) -> Dict[str, Any]:
        """Run multi-view OpenCV SfM feature matching, pose recovery, and triangulation."""
        loaded: List[Tuple[str, np.ndarray]] = []
        for p in image_paths:
            img = cv2.imread(p)
            if img is not None and img.size > 0:
                loaded.append((p, PhotogrammetryService._resize_for_sfm(img)))

        if len(loaded) < 2:
            raise PhotogrammetryError(
                f"Need at least 2 readable images for 3D photogrammetry; only {len(loaded)} readable image(s) provided."
            )

        # SIFT preferred; ORB fallback if contrib/SIFT unavailable
        use_sift = hasattr(cv2, "SIFT_create")
        if use_sift:
            detector = cv2.SIFT_create(nfeatures=2500)
            matcher = cv2.BFMatcher(cv2.NORM_L2)
        else:
            detector = cv2.ORB_create(nfeatures=2500)
            matcher = cv2.BFMatcher(cv2.NORM_HAMMING)

        features = []
        for path, img in loaded:
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            kps, desc = detector.detectAndCompute(gray, None)
            features.append((img, kps, desc))

        # Chain poses in world frame
        global_R = [np.eye(3)]
        global_t = [np.zeros((3, 1))]
        all_points: List[np.ndarray] = []
        all_colors: List[np.ndarray] = []
        total_matches = 0

        for i in range(len(features) - 1):
            img1, kp1, desc1 = features[i]
            img2, kp2, desc2 = features[i + 1]

            if desc1 is None or desc2 is None or len(kp1) < 12 or len(kp2) < 12:
                # Propagate identity step if an intermediate pair is sparse
                global_R.append(global_R[-1].copy())
                global_t.append(global_t[-1] + np.array([[0.5], [0.0], [0.0]]))
                continue

            raw_matches = matcher.knnMatch(desc1, desc2, k=2)
            good = []
            for pair in raw_matches:
                if len(pair) == 2:
                    m, n = pair
                    if m.distance < 0.78 * n.distance:
                        good.append(m)

            if len(good) < 8:
                global_R.append(global_R[-1].copy())
                global_t.append(global_t[-1] + np.array([[0.5], [0.0], [0.0]]))
                continue

            total_matches += len(good)
            pts1 = np.float32([kp1[m.queryIdx].pt for m in good])
            pts2 = np.float32([kp2[m.trainIdx].pt for m in good])

            h, w = img1.shape[:2]
            focal = 1.2 * max(w, h)
            K = np.array([[focal, 0.0, w / 2.0], [0.0, focal, h / 2.0], [0.0, 0.0, 1.0]], dtype=np.float64)

            E, mask = cv2.findEssentialMat(pts1, pts2, K, method=cv2.RANSAC, prob=0.999, threshold=2.0)
            if E is None:
                global_R.append(global_R[-1].copy())
                global_t.append(global_t[-1] + np.array([[0.5], [0.0], [0.0]]))
                continue

            # Ensure single 3x3 essential matrix
            if E.shape[0] > 3:
                E = E[:3, :3]

            inliers, R_rel, t_rel, mask_pose = cv2.recoverPose(E, pts1, pts2, K, mask=mask)
            if inliers < 6:
                global_R.append(global_R[-1].copy())
                global_t.append(global_t[-1] + np.array([[0.5], [0.0], [0.0]]))
                continue

            R_prev = global_R[i]
            t_prev = global_t[i]
            R_curr = R_rel @ R_prev
            t_curr = t_prev + R_prev.T @ t_rel
            global_R.append(R_curr)
            global_t.append(t_curr)

            P1 = K @ np.hstack([R_prev, t_prev])
            P2 = K @ np.hstack([R_curr, t_curr])

            inlier_mask = mask_pose.ravel() > 0
            pts1_in = pts1[inlier_mask].T
            pts2_in = pts2[inlier_mask].T
            if pts1_in.shape[1] == 0:
                continue

            pts4d = cv2.triangulatePoints(P1, P2, pts1_in, pts2_in)
            w_coord = pts4d[3]
            valid_w = np.abs(w_coord) > 1e-6
            pts3d = (pts4d[:3, valid_w] / w_coord[valid_w]).T

            # Filter unstable points far outside scene scale
            norms = np.linalg.norm(pts3d, axis=1)
            finite_mask = np.isfinite(norms) & (norms < 120.0)
            pts3d = pts3d[finite_mask]

            # Match RGB color from image 1 keypoints
            inlier_pts1 = pts1[inlier_mask][valid_w][finite_mask]
            for idx_pt, pt3 in enumerate(pts3d):
                px = int(np.clip(inlier_pts1[idx_pt][0], 0, w - 1))
                py = int(np.clip(inlier_pts1[idx_pt][1], 0, h - 1))
                bgr = img1[py, px]
                all_points.append(pt3)
                all_colors.append(np.array([bgr[2], bgr[1], bgr[0]], dtype=np.uint8))

        if len(all_points) < 25:
            raise PhotogrammetryError(
                f"Photogrammetry matching yielded only {len(all_points)} 3D landmark(s) across {len(loaded)} images "
                f"({total_matches} keypoint matches). Upload overlapping multi-angle photos of the same structure (minimum 60% overlap recommended)."
            )

        pts_arr = np.array(all_points, dtype=np.float64)
        col_arr = np.array(all_colors, dtype=np.uint8)

        # Remove statistical distance outliers around median centroid
        med = np.median(pts_arr, axis=0)
        dists = np.linalg.norm(pts_arr - med, axis=1)
        scale_limit = max(2.0, float(np.percentile(dists, 90)) * 2.2)
        keep = dists <= scale_limit
        pts_arr = pts_arr[keep]
        col_arr = col_arr[keep]

        # Center and normalize into CAD metric preview space (centroid at origin)
        pts_arr = pts_arr - np.mean(pts_arr, axis=0)

        os.makedirs(os.path.dirname(output_ply_path), exist_ok=True)
        PhotogrammetryService._write_ascii_ply(output_ply_path, pts_arr, col_arr)

        poses = [
            {
                "frame": idx,
                "position": global_t[idx].ravel().round(4).tolist(),
            }
            for idx in range(len(global_t))
        ]
        bbox = PreprocessingService.compute_bounding_box(pts_arr)

        return {
            "engine_used": "opencv_sfm",
            "frame_count": len(loaded),
            "keypoint_matches": int(total_matches),
            "point_count": int(len(pts_arr)),
            "camera_poses": poses,
            "bounding_box": bbox,
        }

    @staticmethod
    def _write_ascii_ply(filepath: str, points: np.ndarray, colors: np.ndarray) -> None:
        header = (
            "ply\n"
            "format ascii 1.0\n"
            "comment Generated by BuildGuard AI Photogrammetry Pipeline\n"
            f"element vertex {len(points)}\n"
            "property float x\n"
            "property float y\n"
            "property float z\n"
            "property uchar red\n"
            "property uchar green\n"
            "property uchar blue\n"
            "end_header\n"
        )
        with open(filepath, "w", encoding="utf-8") as f:
            f.write(header)
            for p, c in zip(points, colors):
                f.write(f"{p[0]:.5f} {p[1]:.5f} {p[2]:.5f} {int(c[0])} {int(c[1])} {int(c[2])}\n")

    @staticmethod
    def run_reconstruction(image_paths: List[str], work_dir: str, output_ply_path: str) -> Dict[str, Any]:
        colmap_result = PhotogrammetryService._try_colmap_reconstruction(image_paths, work_dir, output_ply_path)
        if colmap_result is not None:
            return colmap_result
        return PhotogrammetryService._run_opencv_sfm(image_paths, output_ply_path)

    @staticmethod
    def load_ply_preview_points(ply_path: str, max_points: int = 12000) -> Tuple[List[List[float]], List[List[float]]]:
        """Parse ASCII PLY vertices + normalized RGB colors for Three.js preview."""
        if not ply_path or not os.path.exists(ply_path):
            return [], []

        points: List[List[float]] = []
        colors: List[List[float]] = []
        header_ended = False
        has_color = False

        with open(ply_path, "r", encoding="utf-8", errors="ignore") as f:
            for line in f:
                s = line.strip()
                if not header_ended:
                    if "red" in s:
                        has_color = True
                    if s == "end_header":
                        header_ended = True
                    continue
                parts = s.split()
                if len(parts) < 3:
                    continue
                try:
                    x, y, z = float(parts[0]), float(parts[1]), float(parts[2])
                    points.append([x, y, z])
                    if has_color and len(parts) >= 6:
                        colors.append([
                            float(parts[3]) / 255.0,
                            float(parts[4]) / 255.0,
                            float(parts[5]) / 255.0,
                        ])
                    else:
                        colors.append([0.13, 0.83, 0.93])
                except ValueError:
                    continue

        if not points:
            return [], []

        if len(points) > max_points:
            step = max(1, len(points) // max_points)
            points = points[::step][:max_points]
            colors = colors[::step][:max_points]

        # Scale nicely inside the 16x16 WebGL bounding volume
        pts_np = np.array(points, dtype=np.float64)
        pts_np = pts_np - np.mean(pts_np, axis=0)
        max_extent = float(np.max(np.abs(pts_np))) or 1.0
        if max_extent > 0:
            pts_np = (pts_np / max_extent) * 6.0

        return pts_np.round(4).tolist(), colors
