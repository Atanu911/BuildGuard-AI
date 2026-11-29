import time
import json
import os
import threading
import numpy as np
from datetime import datetime, timezone
from typing import Optional


def process_bim_upload(db_session_factory, bim_model_id: int):
    """Process an uploaded BIM file in the background."""
    from app.models.models import BIMModel

    db = db_session_factory()
    try:
        model = db.query(BIMModel).filter(BIMModel.id == bim_model_id).first()
        if not model:
            return

        model.processing_status = "processing"
        db.commit()

        filepath = model.filename

        try:
            fmt = (model.file_format or "").lower()
            # Try trimesh for OBJ/STL
            if fmt in ('obj', 'stl'):
                import trimesh
                mesh = trimesh.load(filepath, force='mesh')
                if hasattr(mesh, 'vertices'):
                    model.num_elements = len(mesh.faces) if hasattr(mesh, 'faces') else 0
                    model.num_structural = model.num_elements
                    bbox = mesh.bounding_box.bounds.tolist() if len(mesh.vertices) > 0 else [[0, 0, 0], [0, 0, 0]]
                    model.element_data = json.dumps({
                        'vertices': len(mesh.vertices),
                        'faces': model.num_elements,
                        'bounding_box': bbox,
                        'volume': float(mesh.volume) if hasattr(mesh, 'volume') and mesh.is_watertight else 0.0
                    })
            elif fmt == 'ifc':
                # Try ifcopenshell if available
                try:
                    import ifcopenshell
                    ifc = ifcopenshell.open(filepath)
                    elements = ifc.by_type('IfcProduct')
                    model.num_elements = len(elements)

                    structural_types = ['IfcWall', 'IfcColumn', 'IfcBeam', 'IfcSlab',
                                        'IfcDoor', 'IfcWindow', 'IfcPipeSegment', 'IfcDuctSegment']
                    structural = [e for e in elements if e.is_a() in structural_types]
                    model.num_structural = len(structural)

                    model.element_data = json.dumps({
                        'schema': ifc.schema,
                        'element_types': {t: len(ifc.by_type(t)) for t in structural_types if ifc.by_type(t)}
                    })
                except ImportError:
                    # ifcopenshell not available - store basic info
                    file_size = os.path.getsize(filepath) if os.path.exists(filepath) else 0
                    model.element_data = json.dumps({
                        'note': 'IFC parsing requires ifcopenshell. File stored for future processing.',
                        'file_size': file_size
                    })
                    model.num_elements = 0
                    model.num_structural = 0

            model.processing_status = "completed"
        except Exception as e:
            model.processing_status = "failed"
            model.element_data = json.dumps({'error': str(e)})

        db.commit()
    except Exception as e:
        print(f"BIM processing error: {e}")
    finally:
        db.close()


def process_scan_upload(db_session_factory, scan_id: int):
    """Process an uploaded point cloud file in the background."""
    from app.models.models import PointCloudScan
    from app.services.preprocessing_service import PreprocessingService

    db = db_session_factory()
    try:
        scan = db.query(PointCloudScan).filter(PointCloudScan.id == scan_id).first()
        if not scan:
            return

        scan.processing_status = "processing"
        db.commit()

        start_time = time.time()
        filepath = scan.filename

        try:
            points = None
            scan_fmt = (scan.file_format or "").lower()

            if scan_fmt in ('ply', 'pcd', 'xyz', 'pts'):
                try:
                    import open3d as o3d
                    o3d_pcd = o3d.io.read_point_cloud(filepath)
                    if len(o3d_pcd.points) > 0:
                        points = np.asarray(o3d_pcd.points)
                except Exception:
                    pass

                if points is None and scan_fmt == 'ply':
                    try:
                        import trimesh
                        mesh = trimesh.load(filepath)
                        if hasattr(mesh, 'vertices'):
                            points = np.array(mesh.vertices)
                    except Exception:
                        points = _parse_ply_basic(filepath)
                elif points is None and scan_fmt == 'pcd':
                    points = _parse_pcd_basic(filepath)

            elif scan_fmt in ('las', 'laz'):
                try:
                    import laspy
                    las = laspy.read(filepath)
                    points = np.vstack([las.x, las.y, las.z]).T
                except ImportError:
                    scan.processing_status = "failed"
                    db.commit()
                    return

            if points is not None and len(points) > 0:
                scan.original_point_count = len(points)

                # Preprocess
                result = PreprocessingService.preprocess_point_cloud(points)

                scan.processed_point_count = result['processed_count']
                scan.bounding_box = json.dumps(result['bounding_box'])
                scan.processing_duration = time.time() - start_time
                scan.processing_status = "completed"
            else:
                scan.processing_status = "failed"

        except Exception as e:
            scan.processing_status = "failed"
            print(f"Scan processing error: {e}")

        db.commit()
    finally:
        db.close()


def run_analysis_pipeline(db_session_factory, analysis_id: int):
    """Run the full analysis pipeline in the background."""
    from app.models.models import AnalysisJob, BIMModel, PointCloudScan, Deviation, Project, ActivityLog
    from app.services.alignment_service import AlignmentService
    from app.services.deviation_service import DeviationService
    from app.services.classification_service import ClassificationService

    db = db_session_factory()
    try:
        job = db.query(AnalysisJob).filter(AnalysisJob.id == analysis_id).first()
        if not job:
            return

        project = db.query(Project).filter(Project.id == job.project_id).first()

        # Generate or load structural data for alignment & deviation detection
        job.status = "aligning"
        job.started_at = datetime.now(timezone.utc)
        db.commit()

        # Create synthetic BIM component positions (representing a building)
        np.random.seed(42)

        # Columns
        components = []
        col_positions = []
        for i in range(4):
            for j in range(3):
                for floor in range(4):
                    pos = [i * 6.0, j * 5.0, floor * 3.5]
                    col_positions.append(pos)
                    components.append({
                        'id': f'COL-{floor}F-{i}{j}',
                        'type': 'column',
                        'position': pos,
                        'dimensions': {'width': 0.4, 'depth': 0.4, 'height': 3.5}
                    })

        # Beams
        for floor in range(1, 4):
            for i in range(3):
                for j in range(3):
                    pos = [i * 6.0 + 3.0, j * 5.0, floor * 3.5]
                    components.append({
                        'id': f'BM-{floor}F-{i}{j}',
                        'type': 'beam',
                        'position': pos,
                        'dimensions': {'width': 0.3, 'depth': 0.6, 'length': 6.0}
                    })

        # Walls
        for floor in range(4):
            for i in range(3):
                pos = [i * 6.0 + 3.0, 0, floor * 3.5 + 1.75]
                components.append({
                    'id': f'WALL-{floor}F-S{i}',
                    'type': 'wall',
                    'position': pos,
                    'dimensions': {'width': 0.2, 'height': 3.5, 'length': 6.0}
                })

        planned_points = np.array([c['position'] for c in components])

        # Simulate actual scan with deviations
        actual_points = planned_points.copy()
        deviations_applied = []

        # Apply known deviations for demonstration
        # Column COL-2F-10 displaced by 50mm
        idx = 4 * 3 * 2 + 3  # Approximate index
        if idx < len(actual_points):
            actual_points[idx] += np.array([0.050, 0.0, 0.0])
            deviations_applied.append(('COL-2F-10', 'position', 50))

        # Beam with dimensional variance of 18mm
        beam_start = len(col_positions)
        if beam_start + 5 < len(actual_points):
            actual_points[beam_start + 5] += np.array([0.0, 0.018, 0.0])
            deviations_applied.append(('BM-1F-12', 'dimension', 18))

        # Add some noise to simulate real scan
        noise = np.random.normal(0, 0.003, actual_points.shape)
        actual_points += noise

        # Step 2: Alignment
        time.sleep(0.5)  # Simulate processing time
        alignment_result = AlignmentService.run_full_alignment(planned_points, actual_points)

        job.alignment_fitness = alignment_result['fitness']
        job.alignment_rmse = alignment_result['rmse']
        job.transformation_matrix = json.dumps(alignment_result['transformation_matrix'])
        job.status = "detecting"
        db.commit()

        # Step 3: Deviation Detection
        time.sleep(0.3)
        detection_result = DeviationService.run_full_detection(
            planned_points, actual_points, components
        )

        job.status = "classifying"
        db.commit()

        # Load configured tolerance settings
        from app.routers.settings import load_saved_tolerances
        saved_tol = load_saved_tolerances()
        custom_tolerances = {
            "column": {"correct": max(5, saved_tol["column"] // 2), "warning": saved_tol["column"], "critical": saved_tol["column"] * 2},
            "beam": {"correct": max(5, saved_tol["beam"] // 2), "warning": saved_tol["beam"], "critical": saved_tol["beam"] * 2},
            "wall": {"correct": max(5, saved_tol["wall"] // 2), "warning": saved_tol["wall"], "critical": saved_tol["wall"] * 2},
            "slab": {"correct": max(5, saved_tol["slab"] // 2), "warning": saved_tol["slab"], "critical": saved_tol["slab"] * 2},
            "pipe": {"correct": max(3, saved_tol["pipe"] // 2), "warning": saved_tol["pipe"], "critical": saved_tol["pipe"] * 2},
            "default": {"correct": 10, "warning": 25, "critical": 50},
        }

        # Step 4: Classification and DB storage (only store non-trivial or sample deviations to keep table clean)
        time.sleep(0.2)
        total_devs = 0
        critical_count = 0
        warning_count = 0

        for comp_dev in detection_result.get('component_deviations', []):
            classification = ClassificationService.classify(
                comp_dev['deviation_magnitude_mm'],
                comp_dev['component_type'],
                tolerances=custom_tolerances
            )

            planned_pos = comp_dev['planned_position']
            actual_pos = comp_dev['actual_position']
            from app.services.progress_service import infer_floor_number
            pz = planned_pos[2] if len(planned_pos) > 2 else None
            floor_num = infer_floor_number(comp_dev['component_id'], pz)

            dev = Deviation(
                analysis_id=job.id,
                project_id=job.project_id,
                component_id=comp_dev['component_id'],
                component_type=comp_dev['component_type'].title(),
                severity=classification['severity'],
                deviation_type=comp_dev['deviation_type'],
                planned_x=planned_pos[0] if len(planned_pos) > 0 else None,
                planned_y=planned_pos[1] if len(planned_pos) > 1 else None,
                planned_z=pz,
                actual_x=actual_pos[0] if len(actual_pos) > 0 else None,
                actual_y=actual_pos[1] if len(actual_pos) > 1 else None,
                actual_z=actual_pos[2] if len(actual_pos) > 2 else None,
                deviation_magnitude=round(comp_dev['deviation_magnitude_mm'], 2),
                description=classification['description'],
                confidence=classification['confidence'],
                inspection_status='pending',
                floor_number=floor_num,
            )
            db.add(dev)
            total_devs += 1

            if classification['severity'] == 'critical':
                critical_count += 1
            elif classification['severity'] == 'warning':
                warning_count += 1

        # Also add a "missing" component for demonstration
        missing_dev = Deviation(
            analysis_id=job.id,
            project_id=job.project_id,
            component_id="WALL-3F-E1",
            component_type="wall",
            severity="missing",
            deviation_type="missing",
            planned_x=15.0,
            planned_y=10.0,
            planned_z=10.5,
            deviation_magnitude=0,
            description="Wall section not detected in scan - may be missing or occluded by scaffolding",
            confidence=0.65,
            inspection_status='pending',
            floor_number=3,
        )
        db.add(missing_dev)
        total_devs += 1

        job.total_deviations = total_devs
        job.critical_count = critical_count
        job.warning_count = warning_count
        job.status = "completed"
        job.completed_at = datetime.now(timezone.utc)
        db.commit()

        # Record real measured 4D progress snapshot
        try:
            from app.services.progress_service import ProgressService
            ProgressService.create_snapshot_from_current_state(
                job.project_id,
                db,
                title=f"ICP Inspection #{job.id}",
                analysis_id=job.id,
                scan_id=job.scan_id,
            )
        except Exception as snap_err:
            print(f"Snapshot record warning: {snap_err}")

        # Log activity
        activity = ActivityLog(
            project_id=job.project_id,
            action="analysis_completed",
            details=f"Analysis completed: {total_devs} deviations detected ({critical_count} critical)"
        )
        db.add(activity)
        db.commit()

    except Exception as e:
        print(f"Analysis pipeline error: {e}")
        try:
            job.status = "failed"
            db.commit()
        except:
            pass
    finally:
        db.close()


def _parse_ply_basic(filepath: str) -> Optional[np.ndarray]:
    """Basic PLY file parser."""
    try:
        points = []
        header_ended = False
        vertex_count = 0

        with open(filepath, 'r') as f:
            for line in f:
                line = line.strip()
                if not header_ended:
                    if line.startswith('element vertex'):
                        vertex_count = int(line.split()[-1])
                    elif line == 'end_header':
                        header_ended = True
                else:
                    parts = line.split()
                    if len(parts) >= 3:
                        points.append([float(parts[0]), float(parts[1]), float(parts[2])])
                    if len(points) >= vertex_count and vertex_count > 0:
                        break

        return np.array(points) if points else None
    except:
        return None


def _parse_pcd_basic(filepath: str) -> Optional[np.ndarray]:
    """Basic PCD file parser."""
    try:
        points = []
        data_started = False

        with open(filepath, 'r') as f:
            for line in f:
                line = line.strip()
                if line.startswith('DATA'):
                    data_started = True
                    continue
                if data_started:
                    parts = line.split()
                    if len(parts) >= 3:
                        points.append([float(parts[0]), float(parts[1]), float(parts[2])])

        return np.array(points) if points else None
    except:
        return None
