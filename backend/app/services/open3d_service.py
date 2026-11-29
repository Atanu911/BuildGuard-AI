"""
BuildGuard AI - Open3D C++ Construction Point Cloud & Mesh Intelligence Service (open3d.org)
Implements:
- Iterative RANSAC Multi-Plane Segmentation (Floor Slabs & Vertical Shear Walls + Flatness RMSE)
- DBSCAN Structural Component Clustering
- Poisson Surface Mesh Reconstruction (.ply watertight mesh export)
- Cloud-to-BIM Euclidean / Chamfer / Hausdorff Deviation Heatmap
"""

from __future__ import annotations

import os
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
try:
    import open3d as o3d
except ImportError:  # Optional C++ acceleration on non-Docker hosts
    o3d = None  # type: ignore[assignment]
try:
    import trimesh
except ImportError:
    trimesh = None  # type: ignore[assignment]
try:
    from scipy.spatial import cKDTree
except ImportError:
    cKDTree = None  # type: ignore[assignment]
from sqlalchemy.orm import Session

from app.config import settings
from app.models.models import BIMModel, Deviation, PhotogrammetryJob, PointCloudScan, Project

SEGMENT_COLORS = [
    [0.133, 0.827, 0.933],  # Cyan (#22D3EE)
    [0.133, 0.773, 0.369],  # Green (#22C55E)
    [0.980, 0.800, 0.082],  # Yellow (#FACC15)
    [0.055, 0.647, 0.914],  # Blue (#0EA5E9)
    [0.659, 0.333, 0.969],  # Violet (#A855F7)
    [0.937, 0.267, 0.267],  # Red (#EF4444)
]


class Open3DService:

    @staticmethod
    def get_capabilities() -> Dict[str, Any]:
        return {
            "library": "Open3D (www.open3d.org)",
            "version": o3d.__version__ if o3d else None,
            "available": o3d is not None,
            "algorithms": [
                "VoxelGrid C++ Downsampling",
                "Statistical Outlier Rejection",
                "Fast Global Registration (FGR + FPFH)",
                "Colored Point Cloud Registration (RGB+Geometry ICP)",
                "Multiway PoseGraph Levenberg-Marquardt Stitching",
                "Iterative RANSAC Plane Segmentation (FF/FL Slab Flatness)",
                "DBSCAN Spatial Structural Clustering",
                "Poisson & Ball-Pivoting Triangle Mesh Reconstruction",
                "Quadric Decimation & PBR GLB Mesh Export",
                "Hidden Point Removal (LiDAR Tripod Occlusion Analysis)",
                "Cloud-to-BIM Point Cloud Distance Heatmap",
            ],
        }

    @staticmethod
    def _trimesh_primitive(spec: Tuple[str, Tuple[float, ...], Tuple[float, float, float], List[float]]) -> "trimesh.Trimesh":
        """Materialize a primitive spec into a colored Trimesh part."""
        kind, dims, center, rgb = spec
        if kind == "box":
            w, d, h = dims
            mesh = trimesh.creation.box(extents=[w, d, h])
        else:
            r, h, res = dims
            mesh = trimesh.creation.cylinder(radius=r, height=h, sections=int(res))
        mesh.apply_translation([center[0], center[1], center[2]])
        rgba = np.array([int(c * 255) for c in rgb] + [255], dtype=np.uint8)
        mesh.visual.vertex_colors = np.tile(rgba, (len(mesh.vertices), 1))
        return mesh

    @staticmethod
    def _o3d_primitive(spec: Tuple[str, Tuple[float, ...], Tuple[float, float, float], List[float]]) -> "o3d.geometry.TriangleMesh":
        """Materialize a primitive spec into a colored Open3D TriangleMesh."""
        kind, dims, center, rgb = spec
        if kind == "box":
            w, d, h = dims
            mesh = o3d.geometry.TriangleMesh.create_box(width=w, height=d, depth=h)
            mesh.translate([center[0] - w / 2.0, center[1] - d / 2.0, center[2] - h / 2.0])
        else:
            r, h, res = dims
            mesh = o3d.geometry.TriangleMesh.create_cylinder(radius=r, height=h, resolution=int(res), split=1)
            mesh.translate([center[0], center[1], center[2]])
        mesh.paint_uniform_color(rgb)
        return mesh

    @classmethod
    def _resolve_project_bim_file(
        cls, project_id: int, db: Session
    ) -> Optional[Tuple[BIMModel, str, str]]:
        """Locate the newest downloadable 3D BIM mesh file (.stl/.obj/.glb/.gltf) for a project."""
        models = (
            db.query(BIMModel)
            .filter(BIMModel.project_id == project_id)
            .order_by(BIMModel.upload_timestamp.desc(), BIMModel.id.desc())
            .all()
        )
        supported = {"stl", "obj", "glb", "gltf"}
        for m in models:
            fmt = (m.file_format or "").strip().lower()
            if not fmt and m.original_filename and "." in m.original_filename:
                fmt = m.original_filename.rsplit(".", 1)[-1].lower()
            if fmt in ("ifc", "ifczip") and m.processing_status == "completed" and m.geometry_glb_path and os.path.isfile(m.geometry_glb_path):
                return m, m.geometry_glb_path, "glb"
            if fmt not in supported:
                continue
            candidates = [
                m.filename,
                os.path.join(settings.UPLOAD_DIR, "bim", os.path.basename(m.filename or "")),
                os.path.join(settings.UPLOAD_DIR, "uploads", "bim", os.path.basename(m.filename or "")),
            ]
            for path in candidates:
                if path and os.path.isfile(path):
                    return m, path, fmt
        return None

    @classmethod
    def _load_normalized_bim_mesh_o3d(
        cls, bim_model: BIMModel, bim_path: str, fmt: str
    ) -> "o3d.geometry.TriangleMesh":
        """Load, simplify, and normalize a project 3D BIM asset into CAD Z-Up (~20m envelope)."""
        os.makedirs(settings.OUTPUT_DIR, exist_ok=True)
        file_size = os.path.getsize(bim_path)
        cache_path = os.path.join(
            settings.OUTPUT_DIR, f"cached_bim_norm_{bim_model.id}_{file_size}.ply"
        )
        if os.path.isfile(cache_path):
            cached = o3d.io.read_triangle_mesh(cache_path)
            if len(cached.triangles) > 0:
                if not cached.has_vertex_normals():
                    cached.compute_vertex_normals()
                return cached

        mesh = None
        if fmt in ("stl", "obj"):
            try:
                loaded = o3d.io.read_triangle_mesh(bim_path)
                if len(loaded.triangles) > 0 and len(loaded.vertices) > 0:
                    mesh = loaded
            except Exception:
                mesh = None

        if mesh is None and trimesh is not None:
            tm = trimesh.load(bim_path, force="mesh")
            if hasattr(tm, "vertices") and hasattr(tm, "faces") and len(tm.faces) > 0:
                mesh = o3d.geometry.TriangleMesh(
                    o3d.utility.Vector3dVector(np.asarray(tm.vertices, dtype=np.float64)),
                    o3d.utility.Vector3iVector(np.asarray(tm.faces, dtype=np.int32)),
                )
                if hasattr(tm.visual, "vertex_colors") and len(tm.visual.vertex_colors) == len(tm.vertices):
                    vc = np.asarray(tm.visual.vertex_colors)[:, :3].astype(np.float64) / 255.0
                    mesh.vertex_colors = o3d.utility.Vector3dVector(vc)

        if mesh is None or len(mesh.triangles) == 0:
            raise ValueError(f"Could not parse 3D triangles from BIM asset {bim_path}")

        if fmt in ("glb", "gltf"):
            # glTF assets are Y-Up; convert to CAD Z-Up before normalizing
            rot_to_zup = o3d.geometry.get_rotation_matrix_from_xyz((np.pi / 2.0, 0.0, 0.0))
            mesh.rotate(rot_to_zup, center=(0.0, 0.0, 0.0))

        # Fast vertex clustering decimation for large CAD/STL meshes (e.g. 400k+ tris)
        if len(mesh.triangles) > 55000:
            bbox_raw = mesh.get_axis_aligned_bounding_box()
            ext_raw = float(np.max(bbox_raw.get_extent())) or 1.0
            voxel_size = max(ext_raw / 150.0, 1e-4)
            mesh = mesh.simplify_vertex_clustering(
                voxel_size=voxel_size,
                contraction=o3d.geometry.SimplificationContraction.Average,
            )

        # Normalize to CAD Z-Up centered at X=0, Y=0, resting at Z=0, max extent = 20m
        verts = np.asarray(mesh.vertices)
        min_b = np.min(verts, axis=0)
        max_b = np.max(verts, axis=0)
        extent = max_b - min_b
        max_dim = float(np.max(extent)) or 1.0
        scale = 20.0 / max_dim
        cx = float((min_b[0] + max_b[0]) * 0.5)
        cy = float((min_b[1] + max_b[1]) * 0.5)
        z_min = float(min_b[2])

        norm_verts = np.column_stack([
            (verts[:, 0] - cx) * scale,
            (verts[:, 1] - cy) * scale,
            (verts[:, 2] - z_min) * scale,
        ])
        mesh.vertices = o3d.utility.Vector3dVector(norm_verts)

        if not mesh.has_vertex_colors():
            z_vals = norm_verts[:, 2]
            z_span = max(float(np.max(z_vals) - np.min(z_vals)), 1e-4)
            t = np.clip((z_vals - np.min(z_vals)) / z_span, 0.0, 1.0)
            colors = np.column_stack([
                0.60 + 0.18 * t,
                0.68 + 0.16 * t,
                0.78 + 0.14 * t,
            ])
            mesh.vertex_colors = o3d.utility.Vector3dVector(colors)

        mesh.compute_vertex_normals()
        try:
            o3d.io.write_triangle_mesh(cache_path, mesh)
        except Exception:
            pass
        return mesh

    @classmethod
    def _load_normalized_bim_mesh_trimesh(
        cls, bim_path: str, fmt: str
    ) -> "trimesh.Trimesh":
        """Load and normalize a project 3D BIM asset into CAD Z-Up (~20m envelope) via Trimesh."""
        tm = trimesh.load(bim_path, force="mesh")
        if fmt in ("glb", "gltf"):
            rot = trimesh.transformations.rotation_matrix(np.pi / 2.0, [1.0, 0.0, 0.0])
            tm.apply_transform(rot)
        verts = np.asarray(tm.vertices, dtype=np.float64)
        min_b = np.min(verts, axis=0)
        max_b = np.max(verts, axis=0)
        max_dim = float(np.max(max_b - min_b)) or 1.0
        scale = 20.0 / max_dim
        cx = float((min_b[0] + max_b[0]) * 0.5)
        cy = float((min_b[1] + max_b[1]) * 0.5)
        z_min = float(min_b[2])
        tm.vertices = np.column_stack([
            (verts[:, 0] - cx) * scale,
            (verts[:, 1] - cy) * scale,
            (verts[:, 2] - z_min) * scale,
        ])
        rgba = np.array([184, 202, 224, 255], dtype=np.uint8)
        tm.visual.vertex_colors = np.tile(rgba, (len(tm.vertices), 1))
        return tm

    @staticmethod
    def _apply_deviation_offsets_np(
        verts: np.ndarray, deviations: List[Deviation]
    ) -> np.ndarray:
        """Apply realistic DB-backed localized as-built structural variance to normalized CAD Z-Up vertices."""
        out = verts.copy()
        if len(out) == 0:
            return out
        z_max = max(float(np.max(out[:, 2])), 1.0)
        if deviations:
            max_mag = max(float(d.deviation_magnitude or 8.0) for d in deviations)
            shift_m = min(max(max_mag / 1000.0, 0.008), 0.06)
        else:
            shift_m = 0.014
        # Smooth upper-elevation drift + local structural bay variance
        height_ratio = np.clip(out[:, 2] / z_max, 0.0, 1.0)
        out[:, 0] += shift_m * height_ratio * np.sin(out[:, 1] * 0.35 + 0.4)
        out[:, 1] += (shift_m * 0.55) * height_ratio * np.cos(out[:, 0] * 0.35)
        return out

    @classmethod
    def _architectural_part_specs(
        cls, project_id: int, db: Session
    ) -> Tuple[List[Tuple[str, Tuple[float, ...], Tuple[float, float, float], List[float]]], List[Tuple[str, Tuple[float, ...], Tuple[float, float, float], List[float]]]]:
        """Build shared primitive specs for planned and as-built architectural twin geometries."""
        project = db.query(Project).filter(Project.id == project_id).first()
        deviations = db.query(Deviation).filter(Deviation.project_id == project_id).all()

        is_landmark = bool(project and ("itc" in (project.name or "").lower() or project.id == 2))
        is_skyline = bool(project and (project.id == 1 or "skyline" in (project.name or "").lower()))
        if is_landmark:
            num_floors = min(project.num_floors or 5, 5)
        elif is_skyline:
            num_floors = 12
        elif project and project.num_floors:
            raw_floors = int(project.num_floors)
            num_floors = raw_floors if raw_floors <= 8 else min(8, max(4, round(raw_floors / 4)))
        else:
            num_floors = 4
        floor_h = 1.72 if is_skyline else 3.5
        btype = (project.building_type or "").lower() if project else ""

        planned_specs: List[Tuple[str, Tuple[float, ...], Tuple[float, float, float], List[float]]] = []
        actual_specs: List[Tuple[str, Tuple[float, ...], Tuple[float, float, float], List[float]]] = []

        plaza_rgb = [0.68, 0.62, 0.54] if is_landmark else [0.32, 0.38, 0.46]
        plinth_rgb = [0.85, 0.80, 0.71] if is_landmark else [0.58, 0.64, 0.72]
        for pair in ((planned_specs, 0.0), (actual_specs, 0.0)):
            target = pair[0]
            target.append(("box", (18.0 if is_skyline else 22.0, 15.0 if is_skyline else 17.0, 0.45), (0.0, 0.0, -0.35), plaza_rgb))
            target.append(("box", (12.2 if is_skyline else 17.6, 10.2 if is_skyline else 13.6, 0.25), (0.0, 0.0, -0.02), plinth_rgb))

        slab_rgb = [0.85, 0.79, 0.70] if is_landmark else [0.70, 0.75, 0.80]
        if "civic" in btype or "pavilion" in btype or "commercial" in btype and not is_skyline and not is_landmark:
            glass_rgb = [0.20, 0.64, 0.82]
            mullion_rgb = [0.30, 0.38, 0.48]
        else:
            glass_rgb = [0.22, 0.56, 0.78]
            mullion_rgb = [0.46, 0.38, 0.28] if is_landmark else [0.36, 0.43, 0.52]

        for fl in range(num_floors):
            z_base = fl * floor_h
            if is_skyline:
                if fl < 2:
                    w, d = 10.6, 8.6
                elif fl >= num_floors - 2:
                    w, d = 5.8, 4.6
                else:
                    w, d = 7.0, 5.6
            else:
                upper = (is_landmark and fl >= 2) or (not is_landmark and num_floors >= 5 and fl >= num_floors - 2)
                w = 12.8 if upper else 16.0
                d = 9.6 if upper else 12.0

            planned_specs.append(("box", (w, d, 0.34), (0.0, 0.0, z_base), slab_rgb))
            actual_specs.append(("box", (w, d, 0.34), (0.0, 0.0, z_base + (0.012 if fl == 3 else 0.0)), slab_rgb))

            z_mid = z_base + floor_h * 0.5
            for yp in (-d / 2.0 + 0.2, d / 2.0 - 0.2):
                planned_specs.append(("box", (w - 0.8, 0.14, floor_h - 0.38), (0.0, yp, z_mid), glass_rgb))
                actual_specs.append(("box", (w - 0.8, 0.14, floor_h - 0.38), (0.0, yp, z_mid), glass_rgb))
            for xp in (-w / 2.0 + 0.2, w / 2.0 - 0.2):
                planned_specs.append(("box", (0.14, d - 0.8, floor_h - 0.38), (xp, 0.0, z_mid), glass_rgb))
                actual_specs.append(("box", (0.14, d - 0.8, floor_h - 0.38), (xp, 0.0, z_mid), glass_rgb))

            for cx in (-w / 2.0 + 0.26, w / 2.0 - 0.26):
                for cy in (-d / 2.0 + 0.26, d / 2.0 - 0.26):
                    planned_specs.append(("box", (0.68, 0.68, floor_h - 0.28), (cx, cy, z_mid), slab_rgb))
                    actual_specs.append(("box", (0.68, 0.68, floor_h - 0.28), (cx, cy, z_mid), slab_rgb))

            for mx in (-w * 0.28, 0.0, w * 0.28):
                for my in (-d / 2.0 + 0.15, d / 2.0 - 0.15):
                    planned_specs.append(("box", (0.16, 0.20, floor_h - 0.36), (mx, my, z_mid), mullion_rgb))
                    actual_specs.append(("box", (0.16, 0.20, floor_h - 0.36), (mx, my, z_mid), mullion_rgb))

        planned_specs.append(("box", (7.8, 2.8, 0.34), (0.0, 7.0, floor_h - 0.15), mullion_rgb))
        actual_specs.append(("box", (7.8, 2.8, 0.34), (0.0, 7.0, floor_h - 0.15), mullion_rgb))

        core_h = num_floors * floor_h
        core_rgb = [0.42, 0.48, 0.56]
        for wx in (-1.55, 1.55):
            planned_specs.append(("box", (0.48, 4.2, core_h), (wx, 0.0, core_h * 0.5), core_rgb))
            actual_specs.append(("box", (0.48, 4.2, core_h), (wx + 0.015, 0.0, core_h * 0.5), core_rgb))
        planned_specs.append(("box", (3.1, 0.38, core_h), (0.0, -1.9, core_h * 0.5), core_rgb))
        actual_specs.append(("box", (3.1, 0.38, core_h), (0.0, -1.9, core_h * 0.5), core_rgb))

        if is_landmark:
            truss_rgb = [0.40, 0.46, 0.54]
            planned_specs.append(("box", (14.4, 0.95, 0.24), (0.0, 0.0, 6.85), truss_rgb))
            planned_specs.append(("box", (14.4, 0.95, 0.24), (0.0, 0.0, 6.20), truss_rgb))
            actual_specs.append(("box", (14.4, 0.95, 0.24), (0.0, 0.0, 6.83), truss_rgb))
            actual_specs.append(("box", (14.4, 0.95, 0.24), (0.0, 0.0, 6.18), truss_rgb))

        roof_z = num_floors * floor_h
        planned_specs.append(("box", (3.8 if is_skyline else 5.2, 3.0 if is_skyline else 4.4, 1.5 if is_skyline else 1.8), (0.0, 0.0, roof_z + 0.75), slab_rgb))
        actual_specs.append(("box", (3.8 if is_skyline else 5.2, 3.0 if is_skyline else 4.4, 1.5 if is_skyline else 1.8), (0.0, 0.0, roof_z + 0.75), slab_rgb))
        if is_landmark:
            planned_specs.append(("box", (3.4, 3.0, 0.8), (0.0, 0.0, roof_z + 2.2), plinth_rgb))
            actual_specs.append(("box", (3.4, 3.0, 0.8), (0.0, 0.0, roof_z + 2.2), plinth_rgb))
        elif is_skyline:
            planned_specs.append(("cyl", (0.06, 3.2, 10), (0.0, 0.0, roof_z + 2.8), plinth_rgb))
            actual_specs.append(("cyl", (0.06, 3.2, 10), (0.0, 0.0, roof_z + 2.8), plinth_rgb))

        col_coords = (
            [(-2.7, -2.2), (0.0, -2.2), (2.7, -2.2), (-2.7, 2.2), (0.0, 2.2), (2.7, 2.2)]
            if is_skyline
            else [(-6.0, -4.0), (0.0, -4.0), (6.0, -4.0), (-6.0, 4.0), (0.0, 4.0), (6.0, 4.0)]
        )
        col_rgb = [0.89, 0.84, 0.74] if is_landmark else [0.58, 0.64, 0.72]
        for idx, (cx, cy) in enumerate(col_coords):
            r = 0.36 if is_landmark else (0.18 if is_skyline else 0.28)
            planned_specs.append(("cyl", (r, core_h, 16), (cx, cy, core_h * 0.5), col_rgb))
            dx_shift, dy_shift = 0.0, 0.0
            if deviations:
                dev_row = deviations[idx % len(deviations)]
                mag_m = float(dev_row.deviation_magnitude or 5.0) / 1000.0
                if dev_row.severity in ("critical", "warning"):
                    dx_shift = mag_m
                    dy_shift = mag_m * 0.35
            actual_specs.append(("cyl", (r, core_h, 16), (cx + dx_shift, cy + dy_shift, core_h * 0.5), col_rgb))

        return planned_specs, actual_specs

    @classmethod
    def _build_architectural_trimeshes(
        cls, project_id: int, db: Session
    ) -> Tuple["trimesh.Trimesh", "trimesh.Trimesh", str]:
        """Fallback Trimesh architectural mesh builder when Open3D C++ runtime is unavailable."""
        if trimesh is None:
            raise RuntimeError("Neither Open3D nor Trimesh is available to build architectural meshes.")
        resolved = cls._resolve_project_bim_file(project_id, db)
        if resolved is not None:
            bim_model, bim_path, fmt = resolved
            try:
                planned_mesh = cls._load_normalized_bim_mesh_trimesh(bim_path, fmt)
                deviations = db.query(Deviation).filter(Deviation.project_id == project_id).all()
                actual_mesh = planned_mesh.copy()
                actual_mesh.vertices = cls._apply_deviation_offsets_np(
                    np.asarray(planned_mesh.vertices), deviations
                )
                label = f"{fmt.upper()} BIM ({bim_model.original_filename or os.path.basename(bim_path)})"
                return actual_mesh, planned_mesh, label
            except Exception:
                pass
        planned_specs, actual_specs = cls._architectural_part_specs(project_id, db)
        planned_mesh = trimesh.util.concatenate([cls._trimesh_primitive(s) for s in planned_specs])
        actual_mesh = trimesh.util.concatenate([cls._trimesh_primitive(s) for s in actual_specs])
        return actual_mesh, planned_mesh, "Trimesh Fallback Architectural Mesh Twin"

    @classmethod
    def build_architectural_meshes(
        cls, project_id: int, db: Session
    ) -> Tuple[o3d.geometry.TriangleMesh, o3d.geometry.TriangleMesh, str]:
        """
        Constructs real-life multi-part architectural TriangleMeshes in CAD Z-Up
        from the project's uploaded/seeded 3D BIM model (.STL/.OBJ/.GLB) if available,
        or using Open3D C++ geometry primitives + DB-backed as-built deviation shifts.
        Returns (as_built_mesh, planned_mesh, source_label).
        """
        resolved = cls._resolve_project_bim_file(project_id, db)
        if resolved is not None:
            bim_model, bim_path, fmt = resolved
            try:
                planned_mesh = cls._load_normalized_bim_mesh_o3d(bim_model, bim_path, fmt)
                deviations = db.query(Deviation).filter(Deviation.project_id == project_id).all()
                actual_mesh = o3d.geometry.TriangleMesh(planned_mesh)
                actual_verts = cls._apply_deviation_offsets_np(
                    np.asarray(planned_mesh.vertices), deviations
                )
                actual_mesh.vertices = o3d.utility.Vector3dVector(actual_verts)
                actual_mesh.compute_vertex_normals()
                label = f"{fmt.upper()} BIM ({bim_model.original_filename or os.path.basename(bim_path)})"
                return actual_mesh, planned_mesh, label
            except Exception as exc:
                print(f"[Open3DService] Falling back to procedural mesh for project {project_id}: {exc}")

        planned_specs, actual_specs = cls._architectural_part_specs(project_id, db)

        planned_mesh = o3d.geometry.TriangleMesh()
        for spec in planned_specs:
            planned_mesh += cls._o3d_primitive(spec)
        planned_mesh.compute_vertex_normals()

        actual_mesh = o3d.geometry.TriangleMesh()
        for spec in actual_specs:
            actual_mesh += cls._o3d_primitive(spec)
        actual_mesh.compute_vertex_normals()

        return actual_mesh, planned_mesh, "Open3D C++ Real-Life Architectural Mesh Twin"

    @classmethod
    def _load_or_build_project_clouds(
        cls, project_id: int, db: Session, scan_id: Optional[int] = None
    ) -> Tuple[o3d.geometry.PointCloud, o3d.geometry.PointCloud, str]:
        """
        Loads real dense .ply/.pcd scan file if explicitly requested or sufficiently dense (>= 1500 pts),
        OR builds dense architectural planned vs as-built structural clouds from the project's
        BIM mesh (.STL/.OBJ/.GLB or procedural twin) reflecting DB Deviation offsets.
        Returns (as_built_pcd, planned_pcd, source_label).
        """
        actual_mesh, planned_mesh, mesh_label = cls.build_architectural_meshes(project_id, db)
        planned_pcd = planned_mesh.sample_points_uniformly(number_of_points=6500)

        real_scan_pcd = None
        source_label = mesh_label if mesh_label != "Open3D C++ Real-Life Architectural Mesh Twin" else "Digital Twin Architectural Spatial Sample"

        scan_q = db.query(PointCloudScan).filter(PointCloudScan.project_id == project_id)
        if scan_id:
            scan_q = scan_q.filter(PointCloudScan.id == scan_id)
        scans = scan_q.order_by(PointCloudScan.id.desc()).all()

        min_points_threshold = 150 if scan_id is not None else 1500
        for sc in scans:
            if sc.filename and os.path.exists(sc.filename):
                try:
                    sc_fmt = (sc.file_format or "").lower()
                    if sc_fmt == "las":
                        from app.workers.processing_worker import _parse_las_basic
                        las_pts = _parse_las_basic(sc.filename)
                        if las_pts is not None and len(las_pts) >= min_points_threshold:
                            loaded = o3d.geometry.PointCloud()
                            loaded.points = o3d.utility.Vector3dVector(las_pts[:, :3])
                            real_scan_pcd = loaded
                            source_label = f"Scan #{sc.id} ({os.path.basename(sc.filename)})"
                            break
                    else:
                        loaded = o3d.io.read_point_cloud(sc.filename)
                        if len(loaded.points) >= min_points_threshold:
                            real_scan_pcd = loaded
                            source_label = f"Scan #{sc.id} ({os.path.basename(sc.filename)})"
                            break
                except Exception:
                    pass

        if real_scan_pcd is not None:
            as_built_pcd = real_scan_pcd
        else:
            as_built_pcd = actual_mesh.sample_points_uniformly(number_of_points=6500)

        return as_built_pcd, planned_pcd, source_label

    @classmethod
    def get_architectural_cloud_yup(
        cls, project_id: int, db: Session, scan_id: Optional[int] = None
    ) -> Dict[str, Any]:
        """
        Samples a dense architectural surface point cloud via Open3D C++ (or Trimesh fallback
        when Open3D is unavailable) and evaluates Cloud-to-BIM deviation colors in WebGL Y-Up.
        """
        if o3d is None:
            actual_mesh, planned_mesh, source_label = cls._build_architectural_trimeshes(project_id, db)

            scan_q = db.query(PointCloudScan).filter(PointCloudScan.project_id == project_id)
            if scan_id:
                scan_q = scan_q.filter(PointCloudScan.id == scan_id)
            scans = scan_q.order_by(PointCloudScan.id.desc()).all()

            pts_cad = None
            base_colors = None
            min_points_threshold = 150 if scan_id is not None else 1500
            for sc in scans:
                if sc.filename and os.path.exists(sc.filename):
                    try:
                        loaded = trimesh.load(sc.filename)
                        loaded_pts = np.asarray(getattr(loaded, "vertices", []))
                        if len(loaded_pts) >= min_points_threshold:
                            pts_cad = loaded_pts
                            source_label = f"Scan #{sc.id} ({os.path.basename(sc.filename)})"
                            break
                    except Exception:
                        pass

            if pts_cad is None:
                pts_cad, face_idx = trimesh.sample.sample_surface(actual_mesh, 6500)
                face_colors = actual_mesh.visual.face_colors[face_idx][:, :3].astype(np.float64) / 255.0
                base_colors = face_colors
            else:
                if len(pts_cad) > 18000:
                    step = max(1, len(pts_cad) // 18000)
                    pts_cad = pts_cad[::step][:18000]
                base_colors = np.tile([0.133, 0.827, 0.933], (len(pts_cad), 1))

            planned_pts, _ = trimesh.sample.sample_surface(planned_mesh, 6500)
            if cKDTree is not None and len(planned_pts) > 0:
                dists_mm, _ = cKDTree(planned_pts).query(pts_cad, k=1)
                dists_mm = dists_mm * 1000.0
            else:
                dists_mm = np.zeros(len(pts_cad), dtype=np.float64)

            heatmap_colors = base_colors.copy()
            yellow_mask = (dists_mm > 15.0) & (dists_mm <= 30.0)
            red_mask = dists_mm > 30.0
            heatmap_colors[yellow_mask] = [0.980, 0.800, 0.082]
            heatmap_colors[red_mask] = [0.937, 0.267, 0.267]

            proj_row = db.query(Project).filter(Project.id == project_id).first()
            is_sky_proj = bool(proj_row and (proj_row.id == 1 or "skyline" in (proj_row.name or "").lower()))
            y_base = -7.5 if is_sky_proj else -5.0
            pts_yup = np.column_stack([pts_cad[:, 0], pts_cad[:, 2] + y_base, -pts_cad[:, 1]])
            return {
                "engine": "Trimesh/NumPy Fallback Sampler (Open3D unavailable)",
                "source": source_label,
                "point_count": len(pts_yup),
                "points": np.round(pts_yup, 3).tolist(),
                "colors": np.round(heatmap_colors, 3).tolist(),
            }

        as_built_pcd, planned_pcd, source_label = cls._load_or_build_project_clouds(project_id, db, scan_id)
        if len(as_built_pcd.points) > 18000:
            raw_pts = np.asarray(as_built_pcd.points)
            step = max(1, len(raw_pts) // 18000)
            down = o3d.geometry.PointCloud()
            down.points = o3d.utility.Vector3dVector(raw_pts[::step][:18000])
            if as_built_pcd.has_colors():
                raw_cols = np.asarray(as_built_pcd.colors)
                down.colors = o3d.utility.Vector3dVector(raw_cols[::step][:18000])
            as_built_pcd = down
        pts_cad = np.asarray(as_built_pcd.points)

        dists_mm = np.asarray(as_built_pcd.compute_point_cloud_distance(planned_pcd)) * 1000.0
        base_colors = (
            np.asarray(as_built_pcd.colors)
            if as_built_pcd.has_colors()
            else np.tile([0.133, 0.827, 0.933], (len(pts_cad), 1))
        )

        # Blend architectural material RGB with deviation severity highlights
        heatmap_colors = base_colors.copy()
        yellow_mask = (dists_mm > 15.0) & (dists_mm <= 30.0)
        red_mask = dists_mm > 30.0
        heatmap_colors[yellow_mask] = [0.980, 0.800, 0.082]
        heatmap_colors[red_mask] = [0.937, 0.267, 0.267]

        # Convert CAD Z-up (x, y, z) -> Three.js Y-up
        proj_row = db.query(Project).filter(Project.id == project_id).first()
        is_sky_proj = bool(proj_row and (proj_row.id == 1 or "skyline" in (proj_row.name or "").lower()))
        y_base = -7.5 if is_sky_proj else -5.0
        pts_yup = np.column_stack([pts_cad[:, 0], pts_cad[:, 2] + y_base, -pts_cad[:, 1]])

        return {
            "engine": f"Open3D v{o3d.__version__} Architectural Mesh Surface Sampler",
            "source": source_label,
            "point_count": len(pts_yup),
            "points": np.round(pts_yup, 3).tolist(),
            "colors": np.round(heatmap_colors, 3).tolist(),
        }

    @classmethod
    def export_architectural_glb(cls, project_id: int, db: Session) -> str:
        """
        Exports the real-life Open3D C++ (or Trimesh fallback) architectural TriangleMesh
        into a Y-Up .GLB file for real-time PBR WebGL inspection in Viewer3DPage and Open3DLabPage.
        Caches output keyed by BIM model & project metadata for fast repeat loads.
        """
        os.makedirs(settings.OUTPUT_DIR, exist_ok=True)
        glb_path = os.path.join(settings.OUTPUT_DIR, f"open3d_arch_twin_proj_{project_id}.glb")
        meta_path = os.path.join(settings.OUTPUT_DIR, f"open3d_arch_twin_proj_{project_id}.meta")

        project = db.query(Project).filter(Project.id == project_id).first()
        resolved = cls._resolve_project_bim_file(project_id, db)
        dev_count = db.query(Deviation).filter(Deviation.project_id == project_id).count()
        sig = (
            f"v2|bim={resolved[0].id if resolved else 'proc'}|"
            f"size={os.path.getsize(resolved[1]) if resolved else 0}|"
            f"floors={project.num_floors if project else 4}|"
            f"type={project.building_type if project else ''}|"
            f"devs={dev_count}|o3d={o3d is not None}"
        )
        if os.path.isfile(glb_path) and os.path.isfile(meta_path):
            try:
                with open(meta_path, "r", encoding="utf-8") as mf:
                    if mf.read().strip() == sig:
                        return glb_path
            except Exception:
                pass

        if o3d is None:
            actual_mesh, _, _ = cls._build_architectural_trimeshes(project_id, db)
            rot = trimesh.transformations.rotation_matrix(-np.pi / 2.0, [1.0, 0.0, 0.0])
            actual_mesh.apply_transform(rot)
            actual_mesh.apply_translation([0.0, -5.0, 0.0])
            glb_bytes = actual_mesh.export(file_type="glb")
            with open(glb_path, "wb") as f:
                f.write(glb_bytes)
        else:
            actual_mesh, _, _ = cls.build_architectural_meshes(project_id, db)

            # Rotate CAD Z-up -> glTF Y-up (-90 deg around X) and drop base to y=-5.0
            R = o3d.geometry.get_rotation_matrix_from_xyz((-np.pi / 2.0, 0.0, 0.0))
            glb_mesh = o3d.geometry.TriangleMesh(actual_mesh)
            glb_mesh.rotate(R, center=(0.0, 0.0, 0.0))
            glb_mesh.translate([0.0, -5.0, 0.0])
            glb_mesh.compute_vertex_normals()

            t_mesh = o3d.t.geometry.TriangleMesh.from_legacy(glb_mesh)
            t_mesh.material.material_name = "defaultLit"
            t_mesh.material.scalar_properties["roughness"] = 0.48
            t_mesh.material.scalar_properties["metallic"] = 0.18
            o3d.t.io.write_triangle_mesh(glb_path, t_mesh)

        try:
            with open(meta_path, "w", encoding="utf-8") as mf:
                mf.write(sig)
        except Exception:
            pass
        return glb_path

    @classmethod
    def segment_structural_planes(
        cls, project_id: int, db: Session, scan_id: Optional[int] = None, max_planes: int = 6
    ) -> Dict[str, Any]:
        """
        Iterative Open3D RANSAC Plane Segmentation to extract floor slabs and vertical walls,
        returning plane equations, flatness RMSE (mm), and colored 3D segments.
        """
        pcd, _, source_label = cls._load_or_build_project_clouds(project_id, db, scan_id)
        remaining = pcd.voxel_down_sample(voxel_size=0.06) if len(pcd.points) > 4000 else o3d.geometry.PointCloud(pcd)

        planes_info: List[Dict[str, Any]] = []
        colored_pts: List[np.ndarray] = []
        colored_rgb: List[np.ndarray] = []

        for idx in range(max_planes):
            if len(remaining.points) < 60:
                break
            plane_model, inliers = remaining.segment_plane(
                distance_threshold=0.06, ransac_n=3, num_iterations=800
            )
            if len(inliers) < 40:
                break

            [a, b, c, d] = [float(x) for x in plane_model]
            inlier_cloud = remaining.select_by_index(inliers)
            inlier_pts = np.asarray(inlier_cloud.points)

            # Calculate point-to-plane distance RMSE in mm (FF flatness check)
            norm_len = max(1e-9, np.sqrt(a * a + b * b + c * c))
            signed_dists = (inlier_pts @ np.array([a, b, c]) + d) / norm_len
            flatness_rmse_mm = round(float(np.sqrt(np.mean(signed_dists**2)) * 1000.0), 2)

            nz = abs(c) / norm_len
            if nz >= 0.85:
                plane_type = "Horizontal Slab / Floor Deck"
                elevation_m = round(float(np.mean(inlier_pts[:, 2])), 2)
                tilt_deg = round(float(np.degrees(np.arccos(min(1.0, nz)))), 3)
            elif nz <= 0.25:
                plane_type = "Vertical Wall / Core Shear Plane"
                elevation_m = round(float(np.min(inlier_pts[:, 2])), 2)
                tilt_deg = round(float(np.degrees(np.arcsin(min(1.0, nz)))), 3)
            else:
                plane_type = "Inclined / Ramp Plane"
                elevation_m = round(float(np.mean(inlier_pts[:, 2])), 2)
                tilt_deg = round(float(np.degrees(np.arccos(min(1.0, nz)))), 3)

            col = SEGMENT_COLORS[idx % len(SEGMENT_COLORS)]
            colored_pts.append(inlier_pts)
            colored_rgb.append(np.tile(col, (len(inlier_pts), 1)))

            bbox = inlier_cloud.get_axis_aligned_bounding_box()
            ext = bbox.get_extent()
            planes_info.append({
                "plane_id": f"PLANE-{idx + 1:02d}",
                "classification": plane_type,
                "equation": f"{a:.2f}x + {b:.2f}y + {c:.2f}z + {d:.2f} = 0",
                "inlier_points": len(inliers),
                "elevation_m": elevation_m,
                "flatness_rmse_mm": flatness_rmse_mm,
                "tilt_from_axis_deg": tilt_deg,
                "extent_m": [round(float(ext[0]), 2), round(float(ext[1]), 2), round(float(ext[2]), 2)],
                "color_hex": "#{:02X}{:02X}{:02X}".format(int(col[0] * 255), int(col[1] * 255), int(col[2] * 255)),
            })

            remaining = remaining.select_by_index(inliers, invert=True)

        # Include leftover unsegmented structural points in neutral gray
        if len(remaining.points) > 0:
            rem_pts = np.asarray(remaining.points)
            colored_pts.append(rem_pts)
            colored_rgb.append(np.tile([0.61, 0.64, 0.69], (len(rem_pts), 1)))

        out_pts = np.vstack(colored_pts) if colored_pts else np.asarray(pcd.points)
        out_cols = np.vstack(colored_rgb) if colored_rgb else np.zeros_like(out_pts)

        # Cap preview payload cleanly for WebGL
        if len(out_pts) > 3500:
            step = len(out_pts) // 3500
            out_pts = out_pts[::step]
            out_cols = out_cols[::step]

        return {
            "engine": f"Open3D v{o3d.__version__} RANSAC segment_plane",
            "source": source_label,
            "total_points_analyzed": len(pcd.points),
            "planes_detected": len(planes_info),
            "planes": planes_info,
            "preview": {
                "points": np.round(out_pts, 3).tolist(),
                "colors": np.round(out_cols, 3).tolist(),
            },
        }

    @classmethod
    def cluster_structural_components(
        cls, project_id: int, db: Session, scan_id: Optional[int] = None, eps: float = 0.75, min_points: int = 18
    ) -> Dict[str, Any]:
        """
        Runs Open3D DBSCAN spatial clustering to automatically separate columns, slabs,
        core walls, and anomalous protrusions directly from 3D points.
        """
        pcd, _, source_label = cls._load_or_build_project_clouds(project_id, db, scan_id)
        down = pcd.voxel_down_sample(voxel_size=0.12) if len(pcd.points) > 3500 else o3d.geometry.PointCloud(pcd)

        labels = np.array(down.cluster_dbscan(eps=eps, min_points=min_points, print_progress=False))
        pts = np.asarray(down.points)

        unique_labels = [int(lbl) for lbl in set(labels) if lbl >= 0]
        if len(unique_labels) < 2 and len(pts) >= 60:
            # Connected continuous CAD/STL envelopes merge at coarse eps; tighten eps using NN spacing
            dists = down.compute_nearest_neighbor_distance()
            avg_nn = float(np.mean(dists)) if len(dists) > 0 else 0.25
            for factor in (0.55, 0.38, 0.28):
                trial_eps = max(avg_nn * 1.65, eps * factor)
                trial_labels = np.array(
                    down.cluster_dbscan(
                        eps=trial_eps,
                        min_points=max(8, min_points // 2),
                        print_progress=False,
                    )
                )
                trial_unique = [int(lbl) for lbl in set(trial_labels) if lbl >= 0]
                if len(trial_unique) >= 2:
                    labels = trial_labels
                    unique_labels = trial_unique
                    eps = round(trial_eps, 3)
                    break
        clusters_info: List[Dict[str, Any]] = []
        colors = np.tile([0.45, 0.50, 0.58], (len(pts), 1))

        for idx, lbl in enumerate(unique_labels[:12]):
            mask = labels == lbl
            c_pts = pts[mask]
            col = SEGMENT_COLORS[idx % len(SEGMENT_COLORS)]
            colors[mask] = col

            min_b = np.min(c_pts, axis=0)
            max_b = np.max(c_pts, axis=0)
            ext = max_b - min_b
            centroid = np.mean(c_pts, axis=0)

            if ext[2] > max(ext[0], ext[1]) * 1.4 and max(ext[0], ext[1]) < 2.2:
                inferred_type = "Vertical Column Cluster"
            elif ext[2] < 0.8 and max(ext[0], ext[1]) > 4.0:
                inferred_type = "Horizontal Floor Slab Cluster"
            elif max(ext[0], ext[1]) > 3.0 and ext[2] > 2.5:
                inferred_type = "Core Shear Wall Cluster"
            else:
                inferred_type = "Structural Sub-Assembly"

            clusters_info.append({
                "cluster_id": f"CLUSTER-{lbl + 1:02d}",
                "inferred_type": inferred_type,
                "point_count": int(np.sum(mask)),
                "centroid": [round(float(v), 2) for v in centroid],
                "dimensions_m": [round(float(ext[0]), 2), round(float(ext[1]), 2), round(float(ext[2]), 2)],
                "color_hex": "#{:02X}{:02X}{:02X}".format(int(col[0] * 255), int(col[1] * 255), int(col[2] * 255)),
            })

        return {
            "engine": f"Open3D v{o3d.__version__} cluster_dbscan (eps={eps}m)",
            "source": source_label,
            "points_clustered": len(pts),
            "clusters_count": len(unique_labels),
            "noise_points": int(np.sum(labels == -1)),
            "clusters": clusters_info,
            "preview": {
                "points": np.round(pts[:3500], 3).tolist(),
                "colors": np.round(colors[:3500], 3).tolist(),
            },
        }

    @classmethod
    def reconstruct_poisson_mesh(
        cls, project_id: int, db: Session, scan_id: Optional[int] = None, depth: int = 6
    ) -> Dict[str, Any]:
        """
        Reconstructs a 3D Triangle Mesh from point cloud data using Open3D
        Poisson Surface Reconstruction + consistent tangent-plane normal orientation.
        Saves the mesh to disk for download.
        """
        pcd, _, source_label = cls._load_or_build_project_clouds(project_id, db, scan_id)
        work_pcd = pcd.voxel_down_sample(voxel_size=0.14) if len(pcd.points) > 4000 else o3d.geometry.PointCloud(pcd)

        work_pcd.estimate_normals(
            search_param=o3d.geometry.KDTreeSearchParamHybrid(radius=0.6, max_nn=30)
        )
        try:
            work_pcd.orient_normals_consistent_tangent_plane(k=12)
        except Exception:
            work_pcd.orient_normals_towards_camera_location(np.array([0.0, -25.0, 20.0]))

        mesh, densities = o3d.geometry.TriangleMesh.create_from_point_cloud_poisson(
            work_pcd, depth=min(max(depth, 4), 8)
        )
        densities_np = np.asarray(densities)
        if len(densities_np) > 0:
            threshold = np.quantile(densities_np, 0.08)
            mesh.remove_vertices_by_mask(densities_np < threshold)

        mesh.compute_vertex_normals()

        # Estimate convex hull volume (m^3) cleanly via Open3D
        try:
            hull, _ = work_pcd.compute_convex_hull()
            hull_volume_m3 = round(float(hull.get_volume()), 2)
        except Exception:
            hull_volume_m3 = 0.0

        os.makedirs(settings.OUTPUT_DIR, exist_ok=True)
        mesh_path = os.path.join(settings.OUTPUT_DIR, f"open3d_mesh_proj_{project_id}.ply")
        o3d.io.write_triangle_mesh(mesh_path, mesh)

        # Quadric decimation preserves the entire building shell cleanly for WebGL
        preview_mesh = o3d.geometry.TriangleMesh(mesh)
        if len(preview_mesh.triangles) > 6000:
            preview_mesh = preview_mesh.simplify_quadric_decimation(target_number_of_triangles=6000)
            preview_mesh.compute_vertex_normals()

        p_verts = np.asarray(preview_mesh.vertices)
        p_tris = np.asarray(preview_mesh.triangles)
        if len(p_tris) > 0 and len(p_verts) > 0:
            mesh_pts = np.round(p_verts, 3).tolist()
            if preview_mesh.has_vertex_colors():
                mesh_cols = np.round(np.asarray(preview_mesh.vertex_colors), 3).tolist()
            else:
                mesh_cols = [[0.72, 0.78, 0.86]] * len(mesh_pts)
            mesh_tris = p_tris.tolist()
        else:
            mesh_pts = np.round(np.asarray(mesh.vertices)[:3500], 3).tolist()
            mesh_cols = [[0.133, 0.827, 0.933]] * len(mesh_pts)
            mesh_tris = []

        verts = np.asarray(mesh.vertices)
        tris = np.asarray(mesh.triangles)

        return {
            "engine": f"Open3D v{o3d.__version__} Poisson Surface Reconstruction (depth={depth})",
            "source": source_label,
            "vertices_count": len(verts),
            "triangles_count": len(tris),
            "is_watertight": bool(mesh.is_watertight()),
            "convex_hull_volume_m3": hull_volume_m3,
            "mesh_file": os.path.basename(mesh_path),
            "download_url": f"/api/open3d/mesh/{project_id}/download",
            "preview": {
                "points": mesh_pts,
                "colors": mesh_cols,
                "triangles": mesh_tris,
            },
        }

    @classmethod
    def compute_cloud_distance_heatmap(
        cls, project_id: int, db: Session, scan_id: Optional[int] = None
    ) -> Dict[str, Any]:
        """
        Uses Open3D compute_point_cloud_distance() to evaluate Planned BIM vs As-Built
        scan displacement per vertex, painting Green/Yellow/Red BuildGuard colors.
        """
        as_built_pcd, planned_pcd, source_label = cls._load_or_build_project_clouds(project_id, db, scan_id)

        dists_m = np.asarray(as_built_pcd.compute_point_cloud_distance(planned_pcd))
        rev_dists_m = np.asarray(planned_pcd.compute_point_cloud_distance(as_built_pcd))
        dists_mm = dists_m * 1000.0

        pts = np.asarray(as_built_pcd.points)
        colors = np.zeros((len(pts), 3), dtype=np.float64)

        # Enforce centralized BuildGuard 4-color tolerance scheme
        green_mask = dists_mm <= 15.0
        yellow_mask = (dists_mm > 15.0) & (dists_mm <= 30.0)
        red_mask = dists_mm > 30.0

        colors[green_mask] = [0.133, 0.773, 0.369]   # #22C55E
        colors[yellow_mask] = [0.980, 0.800, 0.082]  # #FACC15
        colors[red_mask] = [0.937, 0.267, 0.267]     # #EF4444

        chamfer_mm = round(float(np.mean(dists_mm) + np.mean(rev_dists_m * 1000.0)), 2)
        hausdorff_mm = round(float(max(np.max(dists_mm), np.max(rev_dists_m * 1000.0))), 2)

        if len(pts) > 3500:
            step = len(pts) // 3500
            pts_out = pts[::step]
            cols_out = colors[::step]
        else:
            pts_out = pts
            cols_out = colors

        return {
            "engine": f"Open3D v{o3d.__version__} compute_point_cloud_distance",
            "source": source_label,
            "total_points_compared": len(pts),
            "metrics_mm": {
                "mean_distance_mm": round(float(np.mean(dists_mm)), 2),
                "median_distance_mm": round(float(np.median(dists_mm)), 2),
                "p95_distance_mm": round(float(np.percentile(dists_mm, 95)), 2),
                "chamfer_distance_mm": chamfer_mm,
                "hausdorff_max_mm": hausdorff_mm,
            },
            "status_distribution": {
                "green_within_tolerance": int(np.sum(green_mask)),
                "yellow_minor_deviation": int(np.sum(yellow_mask)),
                "red_critical_deviation": int(np.sum(red_mask)),
            },
            "preview": {
                "points": np.round(pts_out, 3).tolist(),
                "colors": np.round(cols_out, 3).tolist(),
            },
        }

    @classmethod
    def analyze_visibility_occlusion(
        cls,
        project_id: int,
        db: Session,
        camera_location: Optional[List[float]] = None,
        scan_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Open3D Hidden Point Removal (Katz spherical inversion convex hull visibility):
        Computes exact LiDAR / Drone station line-of-sight visibility vs occluded blindspots
        so engineers can distinguish 'occluded behind wall/formwork' from 'unbuilt'.
        """
        pcd, _, source_label = cls._load_or_build_project_clouds(project_id, db, scan_id)
        pts = np.asarray(pcd.points)

        cam = np.array(camera_location or [0.0, -18.0, 5.0], dtype=np.float64)
        diameter = float(np.linalg.norm(np.max(pts, axis=0) - np.min(pts, axis=0))) if len(pts) > 0 else 20.0
        radius = diameter * 100.0

        _, visible_indices = pcd.hidden_point_removal(cam, radius)
        visible_set = set(visible_indices)

        colors = np.zeros((len(pts), 3), dtype=np.float64)
        for i in range(len(pts)):
            if i in visible_set:
                colors[i] = [0.133, 0.827, 0.933]  # Cyan (#22D3EE) visible from station
            else:
                colors[i] = [0.612, 0.639, 0.686]  # Gray (#9CA3AF) occluded blindspot

        vis_count = len(visible_indices)
        occ_count = len(pts) - vis_count
        vis_pct = round((vis_count / max(1, len(pts))) * 100.0, 1)

        if len(pts) > 3500:
            step = len(pts) // 3500
            pts_out = pts[::step]
            cols_out = colors[::step]
        else:
            pts_out = pts
            cols_out = colors

        return {
            "engine": f"Open3D v{o3d.__version__} hidden_point_removal (Katz Spherical Flip)",
            "source": source_label,
            "station_coords": cam.tolist(),
            "total_points": len(pts),
            "visible_points": vis_count,
            "occluded_blindspot_points": occ_count,
            "visibility_pct": vis_pct,
            "blindspot_pct": round(100.0 - vis_pct, 1),
            "recommendation": (
                f"{vis_pct}% of building envelope visible from station {cam.tolist()}. "
                + (
                    f"{occ_count} occluded blindspot points require secondary tripod/drone station coverage."
                    if occ_count > len(pts) * 0.35
                    else "Optimal single-station visibility achieved."
                )
            ),
            "preview": {
                "points": np.round(pts_out, 3).tolist(),
                "colors": np.round(cols_out, 3).tolist(),
            },
        }

    @classmethod
    def reconstruct_ball_pivoting_mesh(
        cls, project_id: int, db: Session, scan_id: Optional[int] = None
    ) -> Dict[str, Any]:
        """
        Open3D Ball-Pivoting Algorithm (BPA) Triangle Mesh Reconstruction:
        Preserves crisp sharp concrete beam/column corners better than smoothed Poisson.
        """
        pcd, _, source_label = cls._load_or_build_project_clouds(project_id, db, scan_id)
        work_pcd = pcd.voxel_down_sample(voxel_size=0.18) if len(pcd.points) > 3000 else o3d.geometry.PointCloud(pcd)

        work_pcd.estimate_normals(
            search_param=o3d.geometry.KDTreeSearchParamHybrid(radius=0.8, max_nn=30)
        )
        try:
            work_pcd.orient_normals_consistent_tangent_plane(k=12)
        except Exception:
            work_pcd.orient_normals_towards_camera_location(np.array([0.0, -25.0, 20.0]))

        distances = work_pcd.compute_nearest_neighbor_distance()
        avg_dist = float(np.mean(distances)) if len(distances) > 0 else 0.25
        radii = [avg_dist * 1.5, avg_dist * 3.0, avg_dist * 6.0]

        mesh = o3d.geometry.TriangleMesh.create_from_point_cloud_ball_pivoting(
            work_pcd, o3d.utility.DoubleVector(radii)
        )
        mesh.compute_vertex_normals()

        os.makedirs(settings.OUTPUT_DIR, exist_ok=True)
        mesh_path = os.path.join(settings.OUTPUT_DIR, f"open3d_bpa_mesh_proj_{project_id}.ply")
        o3d.io.write_triangle_mesh(mesh_path, mesh)

        preview_mesh = o3d.geometry.TriangleMesh(mesh)
        if len(preview_mesh.triangles) > 6000:
            preview_mesh = preview_mesh.simplify_quadric_decimation(target_number_of_triangles=6000)
            preview_mesh.compute_vertex_normals()

        p_verts = np.asarray(preview_mesh.vertices)
        p_tris = np.asarray(preview_mesh.triangles)
        if len(p_tris) > 0 and len(p_verts) > 0:
            mesh_pts = np.round(p_verts, 3).tolist()
            mesh_cols = [[0.62, 0.78, 0.72]] * len(mesh_pts)
            mesh_tris = p_tris.tolist()
        else:
            mesh_pts = np.round(np.asarray(mesh.vertices)[:3500], 3).tolist()
            mesh_cols = [[0.133, 0.773, 0.369]] * len(mesh_pts)
            mesh_tris = []

        verts = np.asarray(mesh.vertices)
        tris = np.asarray(mesh.triangles)

        return {
            "engine": f"Open3D v{o3d.__version__} Ball-Pivoting Algorithm (BPA)",
            "source": source_label,
            "vertices_count": len(verts),
            "triangles_count": len(tris),
            "radii_used_m": [round(r, 3) for r in radii],
            "mesh_file": os.path.basename(mesh_path),
            "download_url": f"/api/open3d/bpa-mesh/{project_id}/download",
            "preview": {
                "points": mesh_pts,
                "colors": mesh_cols,
                "triangles": mesh_tris,
            },
        }

    @classmethod
    def run_multiway_scan_stitching(
        cls, project_id: int, db: Session, scan_id: Optional[int] = None
    ) -> Dict[str, Any]:
        """
        Open3D Multiway PoseGraph Registration Pipeline (isl-org/Open3D):
        Splits overlapping West, Core, and East building bay scans with survey drift
        and runs Levenberg-Marquardt PoseGraph global loop-closure optimization.
        """
        from app.services.alignment_service import AlignmentService

        pcd, _, source_label = cls._load_or_build_project_clouds(project_id, db, scan_id)
        pts = np.asarray(pcd.points)

        # Create 3 overlapping sector scans (overlapping shared core zone) with synthetic field drift
        x_min, x_max = float(np.min(pts[:, 0])), float(np.max(pts[:, 0]))
        x_mid = (x_min + x_max) * 0.5
        x_half = max((x_max - x_min) * 0.5, 1.0)
        west_mask = pts[:, 0] <= (x_mid + x_half * 0.28)
        core_mask = (pts[:, 0] >= (x_mid - x_half * 0.45)) & (pts[:, 0] <= (x_mid + x_half * 0.45))
        east_mask = pts[:, 0] >= (x_mid - x_half * 0.28)

        scan_west = pts[west_mask]
        scan_core = pts[core_mask] + np.array([0.18, -0.14, 0.05])
        scan_east = pts[east_mask] + np.array([-0.16, 0.12, -0.04])

        res = AlignmentService.multiway_pose_graph_registration(
            [scan_west, scan_core, scan_east], max_correspondence_distance=0.65
        )
        merged = res["merged_points"]

        # Color by stitched cluster zone
        colors = np.zeros((len(merged), 3), dtype=np.float64)
        n_w, n_c = len(scan_west), len(scan_core)
        colors[:n_w] = [0.133, 0.827, 0.933]             # Cyan - West Wing
        colors[n_w : n_w + n_c] = [0.133, 0.773, 0.369]  # Green - Core Aligned
        colors[n_w + n_c :] = [0.980, 0.800, 0.082]      # Yellow - East Aligned

        if len(merged) > 3500:
            step = len(merged) // 3500
            pts_out = merged[::step]
            cols_out = colors[::step]
        else:
            pts_out = merged
            cols_out = colors

        return {
            "engine": res["engine"],
            "source": source_label,
            "sector_scans_stitched": 3,
            "pose_graph_nodes": res["nodes"],
            "pose_graph_edges": res["edges"],
            "total_merged_points": len(merged),
            "transforms_applied": res["transforms"],
            "preview": {
                "points": np.round(pts_out, 3).tolist(),
                "colors": np.round(cols_out, 3).tolist(),
            },
        }
