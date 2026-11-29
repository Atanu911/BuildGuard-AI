import json
import os
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal, init_db
from app.models.models import (
    ActivityLog,
    AnalysisJob,
    BIMModel,
    Deviation,
    Notification,
    PointCloudScan,
    Project,
    User,
)
from app.core.security import hash_password


# ---------------------------------------------------------------------------
# Seed demo data
# ---------------------------------------------------------------------------
def seed_demo_data() -> None:
    """Populate the database with demo data if the admin user does not exist."""
    db: Session = SessionLocal()
    try:
        # Normalize any legacy severity/status values from older seed runs
        db.query(Deviation).filter(Deviation.severity == "info").update({"severity": "correct"})
        db.query(Deviation).filter(Deviation.inspection_status == "verified").update({"inspection_status": "resolved"})
        # Backfill floor numbers on deviations cleanly when NULL or unset
        from app.services.progress_service import ProgressService, infer_floor_number
        for dev in db.query(Deviation).all():
            if not dev.floor_number or dev.floor_number == 1:
                inferred = infer_floor_number(dev.component_id, dev.planned_z)
                if inferred != 1:
                    dev.floor_number = inferred
        # Ensure Floor 2 critical/missing sample data exists cleanly on first project if missing
        first_proj = db.query(Project).order_by(Project.id.asc()).first()
        if first_proj:
            has_floor2_crit = (
                db.query(Deviation)
                .filter(Deviation.project_id == first_proj.id, Deviation.floor_number == 2, Deviation.severity == "critical")
                .first()
            )
            if not has_floor2_crit:
                first_analysis = (
                    db.query(AnalysisJob)
                    .filter(AnalysisJob.project_id == first_proj.id)
                    .order_by(AnalysisJob.id.asc())
                    .first()
                )
                if first_analysis:
                    db.add_all([
                        Deviation(
                            analysis_id=first_analysis.id,
                            project_id=first_proj.id,
                            component_id="COL-L2-B4",
                            component_type="Column",
                            severity="critical",
                            deviation_type="positional_shift",
                            planned_x=6.000,
                            planned_y=0.000,
                            planned_z=3.500,
                            actual_x=6.038,
                            actual_y=0.012,
                            actual_z=3.500,
                            deviation_magnitude=39.8,
                            description="Floor 2 Column COL-L2-B4 shifted +39.8 mm beyond ±25 mm column tolerance.",
                            confidence=0.95,
                            inspection_status="pending",
                            floor_number=2,
                        ),
                        Deviation(
                            analysis_id=first_analysis.id,
                            project_id=first_proj.id,
                            component_id="WALL-L2-NORTH",
                            component_type="Wall",
                            severity="missing",
                            deviation_type="missing",
                            planned_x=-2.000,
                            planned_y=4.000,
                            planned_z=3.500,
                            deviation_magnitude=0.0,
                            description="Floor 2 partition wall WALL-L2-NORTH unmatched in point cloud scan.",
                            confidence=0.72,
                            inspection_status="pending",
                            floor_number=2,
                        ),
                    ])
            for proj in db.query(Project).all():
                ProgressService.ensure_baseline_schedule_and_snapshots(proj.id, db)

        # --- Seed Kairo Sovereign Pavilion (RB-011 STL Building Project) ---
        existing_stl_proj = db.query(Project).filter(Project.name.like("%Kairo Sovereign Pavilion%")).first()
        if not existing_stl_proj:
            stl_owner = db.query(User).order_by(User.id.asc()).first()
            stl_file_path = os.path.join(settings.UPLOAD_DIR, "bim", "kairo_rb_sp_md_011.stl")
            if stl_owner and os.path.isfile(stl_file_path):
                now_ts = datetime.now(timezone.utc)
                stl_size = os.path.getsize(stl_file_path)
                stl_proj = Project(
                    name="Kairo Sovereign Pavilion (RB-011)",
                    description="191.6m × 98.9m × 50.4m monumental 15-storey commercial & civic complex modeled from high-resolution binary STL BIM geometry (411,918 triangles, 205,970 vertices).",
                    location="Salt Lake Sector V, Kolkata, West Bengal",
                    client_name="Kairo3D Urban Developments",
                    building_type="Commercial Pavilion & Civic Tower",
                    num_floors=15,
                    construction_stage="Envelope & Structural Alignment",
                    owner_id=stl_owner.id,
                    created_at=now_ts - timedelta(days=5),
                    updated_at=now_ts,
                )
                db.add(stl_proj)
                db.flush()

                stl_bim = BIMModel(
                    project_id=stl_proj.id,
                    filename=stl_file_path,
                    original_filename="RB_SP_MD_011-reduced-411918.stl",
                    file_size=stl_size,
                    file_format="STL",
                    num_elements=411_918,
                    num_structural=1_240,
                    processing_status="completed",
                    element_data=json.dumps({
                        "mesh_triangles": 411_918,
                        "mesh_vertices": 205_970,
                        "envelope_m": "191.6 × 98.9 × 50.4",
                        "facade_bays": 68,
                        "structural_frames": 42,
                        "podium_decks": 4,
                    }),
                    upload_timestamp=now_ts - timedelta(days=4),
                )
                db.add(stl_bim)
                db.flush()

                stl_scan = PointCloudScan(
                    project_id=stl_proj.id,
                    filename="kairo_sovereign_pavilion_lidar.ply",
                    original_filename="Kairo_Sovereign_Pavilion_TLS.ply",
                    file_size=420_000_000,
                    file_format="PLY",
                    original_point_count=18_500_000,
                    processed_point_count=4_800_000,
                    bounding_box=json.dumps({
                        "min": {"x": -95.8, "y": -49.5, "z": 0.0},
                        "max": {"x": 95.8, "y": 49.5, "z": 50.4},
                    }),
                    processing_status="completed",
                    processing_duration=94.2,
                    scan_date=now_ts - timedelta(days=1),
                    upload_timestamp=now_ts - timedelta(days=1),
                )
                db.add(stl_scan)
                db.flush()

                stl_analysis = AnalysisJob(
                    project_id=stl_proj.id,
                    bim_model_id=stl_bim.id,
                    scan_id=stl_scan.id,
                    status="completed",
                    alignment_fitness=0.962,
                    alignment_rmse=0.0021,
                    transformation_matrix=json.dumps([
                        [1.0, 0.0, 0.0, 0.004],
                        [0.0, 1.0, 0.0, -0.002],
                        [0.0, 0.0, 1.0, 0.001],
                        [0.0, 0.0, 0.0, 1.0],
                    ]),
                    total_deviations=4,
                    critical_count=1,
                    warning_count=2,
                    started_at=now_ts - timedelta(hours=3),
                    completed_at=now_ts - timedelta(hours=2, minutes=50),
                )
                db.add(stl_analysis)
                db.flush()

                db.add_all([
                    Deviation(
                        analysis_id=stl_analysis.id,
                        project_id=stl_proj.id,
                        component_id="PAV-TR-01",
                        component_type="Beam",
                        severity="critical",
                        deviation_type="positional_shift",
                        planned_x=12.4,
                        planned_y=6.2,
                        planned_z=18.0,
                        actual_x=12.429,
                        actual_y=6.204,
                        actual_z=18.0,
                        deviation_magnitude=29.3,
                        description="Primary Pavilion transfer girder PAV-TR-01 shifted +29.3mm on Grid E; requires splice inspection.",
                        confidence=0.96,
                        inspection_status="pending",
                        floor_number=5,
                    ),
                    Deviation(
                        analysis_id=stl_analysis.id,
                        project_id=stl_proj.id,
                        component_id="COL-NE-04",
                        component_type="Column",
                        severity="warning",
                        deviation_type="vertical_tilt",
                        planned_x=42.0,
                        planned_y=28.0,
                        planned_z=10.5,
                        actual_x=42.012,
                        actual_y=28.005,
                        actual_z=10.5,
                        deviation_magnitude=13.0,
                        description="Northeast corner column COL-NE-04 within 13mm formwork tolerance.",
                        confidence=0.94,
                        inspection_status="reviewed",
                        floor_number=3,
                    ),
                    Deviation(
                        analysis_id=stl_analysis.id,
                        project_id=stl_proj.id,
                        component_id="FAC-PAN-11",
                        component_type="Wall",
                        severity="warning",
                        deviation_type="surface_deviation",
                        planned_x=-36.0,
                        planned_y=18.0,
                        planned_z=32.0,
                        actual_x=-36.011,
                        actual_y=18.0,
                        actual_z=32.0,
                        deviation_magnitude=11.0,
                        description="West elevation cladding panel seam offset by 11mm against STL envelope.",
                        confidence=0.92,
                        inspection_status="pending",
                        floor_number=9,
                    ),
                    Deviation(
                        analysis_id=stl_analysis.id,
                        project_id=stl_proj.id,
                        component_id="SLAB-L08-W02",
                        component_type="Slab",
                        severity="correct",
                        deviation_type="surface_deviation",
                        planned_x=0.0,
                        planned_y=0.0,
                        planned_z=28.0,
                        actual_x=0.002,
                        actual_y=0.001,
                        actual_z=28.002,
                        deviation_magnitude=3.0,
                        description="Level 8 podium deck flatness matches STL design surface within 3.0mm.",
                        confidence=0.98,
                        inspection_status="resolved",
                        floor_number=8,
                    ),
                ])
                db.add(ActivityLog(
                    project_id=stl_proj.id,
                    user_id=stl_owner.id,
                    action="bim_uploaded",
                    details="Created Kairo Sovereign Pavilion (RB-011) from RB_SP_MD_011-reduced-411918.stl (411,918 faces)",
                    created_at=now_ts,
                ))
                db.commit()
                ProgressService.ensure_baseline_schedule_and_snapshots(stl_proj.id, db)
                print("[seed] Kairo Sovereign Pavilion (RB-011) STL project seeded successfully.")
        db.commit()

        if db.query(Project).filter(Project.name.like("%ITC Royal Bengal%")).first():
            return  # Already seeded with full case study

        now = datetime.now(timezone.utc)
        admin = db.query(User).filter(User.email == "admin@buildguard.ai").first()
        if not admin:
            # --- Admin user ---
            admin = User(
                email="admin@buildguard.ai",
                full_name="BuildGuard Admin",
                hashed_password=hash_password("BuildGuard2024!"),
                role="admin",
                is_active=True,
                created_at=now,
            )
            db.add(admin)
            db.flush()

        project = db.query(Project).filter(Project.name.like("%Skyline%")).first()
        if not project:
            project = Project(
                name="Skyline Residency",
                description="45-storey premium residential tower with 3 basement levels. Structural steel frame with post-tensioned concrete slabs.",
            location="Mumbai, Maharashtra",
            client_name="Protronics Solutions Pvt. Ltd.",
            building_type="Residential High-Rise",
            num_floors=45,
            construction_stage="Superstructure - Level 12",
            owner_id=admin.id,
            created_at=now - timedelta(days=30),
            updated_at=now,
        )
        db.add(project)
        db.flush()

        # --- BIM model ---
        bim = BIMModel(
            project_id=project.id,
            filename="skyline_structural_v3.ifc",
            original_filename="Skyline_Residency_Structural_v3.ifc",
            file_size=256_000_000,
            file_format="IFC",
            num_elements=12_480,
            num_structural=3_842,
            processing_status="completed",
            element_data=json.dumps({
                "columns": 624,
                "beams": 1_856,
                "slabs": 312,
                "walls": 580,
                "foundations": 48,
                "stairs": 90,
                "other": 332,
            }),
            upload_timestamp=now - timedelta(days=25),
        )
        db.add(bim)
        db.flush()

        # --- Point cloud scan ---
        scan = PointCloudScan(
            project_id=project.id,
            filename="skyline_scan_level12.ply",
            original_filename="Skyline_Level12_TLS_20241115.ply",
            file_size=1_200_000_000,
            file_format="PLY",
            original_point_count=48_500_000,
            processed_point_count=12_300_000,
            bounding_box=json.dumps({
                "min": {"x": -15.2, "y": -22.8, "z": 0.0},
                "max": {"x": 42.6, "y": 35.4, "z": 3.6},
            }),
            processing_status="completed",
            processing_duration=145.3,
            scan_date=now - timedelta(days=5),
            upload_timestamp=now - timedelta(days=5),
        )
        db.add(scan)
        db.flush()

        # --- Analysis job ---
        analysis = AnalysisJob(
            project_id=project.id,
            bim_model_id=bim.id,
            scan_id=scan.id,
            status="completed",
            alignment_fitness=0.92,
            alignment_rmse=0.0034,
            transformation_matrix=json.dumps([
                [1.0, 0.0002, -0.0001, 0.015],
                [-0.0002, 1.0, 0.0003, -0.008],
                [0.0001, -0.0003, 1.0, 0.002],
                [0.0, 0.0, 0.0, 1.0],
            ]),
            total_deviations=18,
            critical_count=3,
            warning_count=7,
            started_at=now - timedelta(hours=4),
            completed_at=now - timedelta(hours=3, minutes=45),
        )
        db.add(analysis)
        db.flush()

        # --- Sample deviations ---
        sample_deviations = [
            Deviation(
                analysis_id=analysis.id,
                project_id=project.id,
                component_id="COL-L12-A3",
                component_type="Column",
                severity="critical",
                deviation_type="positional_shift",
                planned_x=12.500,
                planned_y=8.200,
                planned_z=36.000,
                actual_x=12.538,
                actual_y=8.187,
                actual_z=36.002,
                deviation_magnitude=40.6,
                planned_dimensions=json.dumps({"width": 600, "depth": 600, "height": 3200}),
                actual_dimensions=json.dumps({"width": 598, "depth": 603, "height": 3198}),
                description="Column COL-L12-A3 shows 40.6 mm positional deviation from planned location. Exceeds 25 mm tolerance for structural columns.",
                confidence=0.94,
                inspection_status="pending",
            ),
            Deviation(
                analysis_id=analysis.id,
                project_id=project.id,
                component_id="BM-L12-B7",
                component_type="Beam",
                severity="critical",
                deviation_type="dimensional_variance",
                planned_x=18.000,
                planned_y=12.400,
                planned_z=39.200,
                actual_x=18.003,
                actual_y=12.395,
                actual_z=39.185,
                deviation_magnitude=35.2,
                planned_dimensions=json.dumps({"width": 300, "depth": 600, "length": 6000}),
                actual_dimensions=json.dumps({"width": 298, "depth": 582, "length": 6005}),
                description="Beam BM-L12-B7 depth reduced by 18 mm; overall deviation 35.2 mm. Structural capacity may be affected.",
                confidence=0.91,
                inspection_status="pending",
            ),
            Deviation(
                analysis_id=analysis.id,
                project_id=project.id,
                component_id="COL-L12-C5",
                component_type="Column",
                severity="critical",
                deviation_type="verticality",
                planned_x=24.800,
                planned_y=16.600,
                planned_z=36.000,
                actual_x=24.832,
                actual_y=16.588,
                actual_z=36.001,
                deviation_magnitude=34.8,
                planned_dimensions=json.dumps({"width": 500, "depth": 500, "height": 3200}),
                actual_dimensions=json.dumps({"width": 502, "depth": 497, "height": 3201}),
                description="Column COL-L12-C5 out-of-plumb by 34.8 mm over 3.2 m height. Exceeds IS 456 tolerance.",
                confidence=0.89,
                inspection_status="pending",
            ),
            Deviation(
                analysis_id=analysis.id,
                project_id=project.id,
                component_id="SLB-L12-02",
                component_type="Slab",
                severity="warning",
                deviation_type="thickness_variance",
                planned_x=15.000,
                planned_y=10.000,
                planned_z=39.200,
                actual_x=15.001,
                actual_y=10.002,
                actual_z=39.188,
                deviation_magnitude=12.0,
                planned_dimensions=json.dumps({"thickness": 200, "length": 6000, "width": 4000}),
                actual_dimensions=json.dumps({"thickness": 188, "length": 6002, "width": 3998}),
                description="Slab SLB-L12-02 thickness 188 mm vs planned 200 mm (12 mm under).",
                confidence=0.87,
                inspection_status="pending",
            ),
            Deviation(
                analysis_id=analysis.id,
                project_id=project.id,
                component_id="BM-L12-D2",
                component_type="Beam",
                severity="warning",
                deviation_type="positional_shift",
                planned_x=30.200,
                planned_y=8.200,
                planned_z=39.200,
                actual_x=30.218,
                actual_y=8.192,
                actual_z=39.198,
                deviation_magnitude=19.4,
                description="Beam BM-L12-D2 offset 19.4 mm from design position.",
                confidence=0.85,
                inspection_status="pending",
            ),
            Deviation(
                analysis_id=analysis.id,
                project_id=project.id,
                component_id="WALL-L12-E1",
                component_type="Wall",
                severity="warning",
                deviation_type="alignment",
                planned_x=0.0,
                planned_y=0.0,
                planned_z=36.000,
                actual_x=0.008,
                actual_y=-0.005,
                actual_z=36.001,
                deviation_magnitude=15.6,
                description="Shear wall WALL-L12-E1 lateral offset of 15.6 mm from grid line.",
                confidence=0.82,
                inspection_status="pending",
            ),
            Deviation(
                analysis_id=analysis.id,
                project_id=project.id,
                component_id="COL-L12-F4",
                component_type="Column",
                severity="correct",
                deviation_type="dimensional_variance",
                planned_x=36.400,
                planned_y=20.800,
                planned_z=36.000,
                actual_x=36.402,
                actual_y=20.798,
                actual_z=36.001,
                deviation_magnitude=4.2,
                description="Column COL-L12-F4 minor dimensional variance of 4.2 mm. Within tolerance.",
                confidence=0.93,
                inspection_status="resolved",
            ),
            Deviation(
                analysis_id=analysis.id,
                project_id=project.id,
                component_id="BM-L12-G9",
                component_type="Beam",
                severity="correct",
                deviation_type="positional_shift",
                planned_x=6.000,
                planned_y=25.600,
                planned_z=39.200,
                actual_x=6.003,
                actual_y=25.597,
                actual_z=39.199,
                deviation_magnitude=4.6,
                description="Beam BM-L12-G9 positional offset 4.6 mm — within acceptable limits.",
                confidence=0.90,
                inspection_status="resolved",
            ),
        ]
        db.add_all(sample_deviations)

        # --- Notification ---
        db.add(
            Notification(
                user_id=admin.id,
                title="Analysis Complete",
                message="Deviation analysis for Skyline Residency Level 12 completed. 3 critical issues detected.",
                notification_type="analysis",
                is_read=False,
                created_at=now - timedelta(hours=3, minutes=45),
            )
        )

        # --- Activity log entries ---
        activity_entries = [
            ActivityLog(
                project_id=project.id,
                user_id=admin.id,
                action="project_created",
                details="Project 'Skyline Residency' created.",
                created_at=now - timedelta(days=30),
            ),
            ActivityLog(
                project_id=project.id,
                user_id=admin.id,
                action="bim_uploaded",
                details="BIM model 'Skyline_Residency_Structural_v3.ifc' uploaded (256 MB).",
                created_at=now - timedelta(days=25),
            ),
            ActivityLog(
                project_id=project.id,
                user_id=admin.id,
                action="scan_uploaded",
                details="Point cloud scan 'Skyline_Level12_TLS_20241115.ply' uploaded (1.2 GB, 48.5 M points).",
                created_at=now - timedelta(days=5),
            ),
            ActivityLog(
                project_id=project.id,
                user_id=admin.id,
                action="analysis_started",
                details="Deviation analysis started for Level 12.",
                created_at=now - timedelta(hours=4),
            ),
            ActivityLog(
                project_id=project.id,
                user_id=admin.id,
                action="analysis_completed",
                details="Analysis completed: 18 deviations found (3 critical, 7 warning, 8 info).",
                created_at=now - timedelta(hours=3, minutes=45),
            ),
        ]
        db.add_all(activity_entries)

        db.commit()
        print("[seed] Demo data created successfully.")

        # --- Seed ITC Royal Bengal Architectural Case Study ---
        existing_itc = db.query(Project).filter(Project.name.like("%ITC Royal Bengal%")).first()
        if not existing_itc:
            itc_proj = Project(
                name="ITC Royal Bengal — Architectural Case Study",
                description="133m (436 ft) 30-storey luxury landmark hotel spanning 1.2M sq. ft. Designed by Architect Hafeez Contractor. Features a 16,400 sq. ft. pillarless grand ballroom, Seismic Zone IV dual RCC core, Greco-Roman & Bonedi Bari colonnades, and LEED Platinum certification.",
                location="JBS Haldane Avenue, E.M. Bypass, Kolkata, West Bengal",
                client_name="ITC Limited",
                building_type="Luxury Hospitality & High-Rise Landmark",
                num_floors=30,
                construction_stage="As-Built Verification",
                owner_id=admin.id,
                created_at=now - timedelta(days=60),
                updated_at=now,
            )
            db.add(itc_proj)
            db.flush()

            itc_bim = BIMModel(
                project_id=itc_proj.id,
                filename="itc_royal_bengal_structural_bim_v4.ifc",
                original_filename="ITC_Royal_Bengal_HafeezContractor_Structural_v4.ifc",
                file_size=482_000_000,
                file_format="IFC",
                num_elements=18_920,
                num_structural=5_420,
                processing_status="completed",
                element_data=json.dumps({
                    "ballroom_transfer_girders": 16,
                    "tuscan_columns": 142,
                    "core_shear_walls": 84,
                    "stepped_slabs": 120,
                    "alluvial_pile_caps": 310,
                    "architectural_facade_panels": 2400
                }),
                upload_timestamp=now - timedelta(days=50),
            )
            db.add(itc_bim)
            db.flush()

            itc_scan = PointCloudScan(
                project_id=itc_proj.id,
                filename="itc_royal_bengal_tls_ballroom_transfer.ply",
                original_filename="ITC_Royal_Bengal_TLS_Ballroom_Transfer_Phase2.ply",
                file_size=1_850_000_000,
                file_format="PLY",
                original_point_count=64_200_000,
                processed_point_count=16_800_000,
                bounding_box=json.dumps({
                    "min": {"x": -25.0, "y": -35.0, "z": 0.0},
                    "max": {"x": 55.0, "y": 60.0, "z": 133.0},
                }),
                processing_status="completed",
                processing_duration=218.4,
                scan_date=now - timedelta(days=12),
                upload_timestamp=now - timedelta(days=12),
            )
            db.add(itc_scan)
            db.flush()

            itc_analysis = AnalysisJob(
                project_id=itc_proj.id,
                bim_model_id=itc_bim.id,
                scan_id=itc_scan.id,
                status="completed",
                alignment_fitness=0.948,
                alignment_rmse=0.0028,
                transformation_matrix=json.dumps([
                    [0.9999, 0.0001, -0.0001, 0.012],
                    [-0.0001, 0.9999, 0.0002, -0.005],
                    [0.0001, -0.0002, 1.0, 0.001],
                    [0.0, 0.0, 0.0, 1.0],
                ]),
                total_deviations=12,
                critical_count=2,
                warning_count=5,
                started_at=now - timedelta(hours=8),
                completed_at=now - timedelta(hours=7, minutes=40),
            )
            db.add(itc_analysis)
            db.flush()

            itc_deviations = [
                Deviation(
                    analysis_id=itc_analysis.id,
                    project_id=itc_proj.id,
                    component_id="COL-01-TUS04",
                    component_type="Column",
                    severity="critical",
                    deviation_type="positional_shift",
                    planned_x=8.500,
                    planned_y=0.000,
                    planned_z=0.000,
                    actual_x=8.528,
                    actual_y=0.005,
                    actual_z=0.000,
                    deviation_magnitude=28.4,
                    planned_dimensions=json.dumps({"diameter": 750, "height": 6200}),
                    actual_dimensions=json.dumps({"diameter": 754, "height": 6195}),
                    description="Grand Entrance Tuscan Colonnade column offset by +28.4mm. Exceeds 20mm colonnade aesthetic and load alignment tolerance.",
                    confidence=0.97,
                    inspection_status="pending",
                ),
                Deviation(
                    analysis_id=itc_analysis.id,
                    project_id=itc_proj.id,
                    component_id="GB-L02-TG01",
                    component_type="Beam",
                    severity="warning",
                    deviation_type="dimension_variance",
                    planned_x=0.000,
                    planned_y=18.000,
                    planned_z=8.200,
                    actual_x=0.002,
                    actual_y=18.000,
                    actual_z=8.176,
                    deviation_magnitude=24.0,
                    planned_dimensions=json.dumps({"width": 1200, "depth": 2400, "span": 24000}),
                    actual_dimensions=json.dumps({"width": 1195, "depth": 2376, "span": 24000}),
                    description="Grand Ballroom post-tensioned transfer girder shows -24.0mm bottom soffit dimension variance under high moment span.",
                    confidence=0.95,
                    inspection_status="reviewed",
                ),
                Deviation(
                    analysis_id=itc_analysis.id,
                    project_id=itc_proj.id,
                    component_id="SW-Z4-CORE01",
                    component_type="Wall",
                    severity="warning",
                    deviation_type="formwork_drift",
                    planned_x=0.000,
                    planned_y=0.000,
                    planned_z=45.000,
                    actual_x=0.014,
                    actual_y=-0.003,
                    actual_z=45.000,
                    deviation_magnitude=14.3,
                    planned_dimensions=json.dumps({"thickness": 600, "length": 12000, "height": 3800}),
                    actual_dimensions=json.dumps({"thickness": 608, "length": 12002, "height": 3800}),
                    description="Seismic Zone IV Central Core Shear Wall has +14.3mm formwork drift. Within allowable ductile structural tolerance.",
                    confidence=0.93,
                    inspection_status="reviewed",
                ),
                Deviation(
                    analysis_id=itc_analysis.id,
                    project_id=itc_proj.id,
                    component_id="SLAB-L14-STEP01",
                    component_type="Slab",
                    severity="correct",
                    deviation_type="surface_deviation",
                    planned_x=12.000,
                    planned_y=15.000,
                    planned_z=53.200,
                    actual_x=12.004,
                    actual_y=15.002,
                    actual_z=53.203,
                    deviation_magnitude=5.4,
                    planned_dimensions=json.dumps({"thickness": 250, "area": 850}),
                    actual_dimensions=json.dumps({"thickness": 252, "area": 849.2}),
                    description="Tower stepped-back terrace slab edge within acceptable ±10mm tolerance.",
                    confidence=0.98,
                    inspection_status="resolved",
                ),
                Deviation(
                    analysis_id=itc_analysis.id,
                    project_id=itc_proj.id,
                    component_id="HVAC-CHW-R02",
                    component_type="Pipe",
                    severity="critical",
                    deviation_type="positional_shift",
                    planned_x=-4.200,
                    planned_y=12.500,
                    planned_z=7.800,
                    actual_x=-4.155,
                    actual_y=12.500,
                    actual_z=7.800,
                    deviation_magnitude=45.0,
                    description="LEED Platinum Chilled Water Header supply line misplaced by 45mm, clashing with transfer beam encasement.",
                    confidence=0.91,
                    inspection_status="pending",
                ),
            ]
            db.add_all(itc_deviations)
            db.add(ActivityLog(
                project_id=itc_proj.id,
                user_id=admin.id,
                action="case_study_imported",
                details="Imported ITC Royal Bengal 1.2M sq. ft. Architectural Case Study (Hafeez Contractor / Development Architects)",
                created_at=now - timedelta(days=2),
            ))
            db.commit()
            print("[seed] ITC Royal Bengal Case Study seeded successfully.")
    except Exception as exc:
        db.rollback()
        print(f"[seed] Error seeding demo data: {exc}")
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Application lifespan
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    print("[lifespan] Starting up...")
    try:
        os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
        os.makedirs(settings.OUTPUT_DIR, exist_ok=True)
        print("[lifespan] DB init...")
        init_db()
        print("[lifespan] Seeding...")
        seed_demo_data()
        print(f"[startup] {settings.APP_NAME} v{settings.VERSION} ready")
        print("[lifespan] Yielding...")
        yield
        print("[lifespan] After yield - shutting down")
    except Exception as e:
        print(f"[lifespan ERROR] {e}")
        import traceback
        traceback.print_exc()
        raise
    finally:
        print("[lifespan] Finally block - cleaning up")


# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------
app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    description="AI-Powered Construction Quality Intelligence Platform",
    lifespan=lifespan,
)

# CORS
origins = [o.strip().rstrip("/") for o in settings.CORS_ORIGINS.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount storage for static file serving
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
app.mount("/storage", StaticFiles(directory=settings.UPLOAD_DIR), name="storage")


# ---------------------------------------------------------------------------
# Routers
# ---------------------------------------------------------------------------
from app.routers.auth import router as auth_router
from app.routers.projects import router as projects_router
from app.routers.bim import router as bim_router
from app.routers.scans import router as scans_router
from app.routers.photogrammetry import router as photogrammetry_router
from app.routers.drone import router as drone_router
from app.routers.progress import router as progress_router
from app.routers.defects import router as defects_router
from app.routers.analysis import router as analysis_router
from app.routers.deviations import router as deviations_router
from app.routers.reports import router as reports_router
from app.routers.dashboard import router as dashboard_router
from app.routers.ai import router as ai_router
from app.routers.settings import router as settings_router
from app.routers.notifications import router as notifications_router
from app.routers.iot import router as iot_router
from app.routers.openbim import router as openbim_router
from app.routers.open3d_ops import router as open3d_router
from app.routers.mesh import router as mesh_router
from app.routers.screenshot import router as screenshot_router
from app.routers.urban import router as urban_router

app.include_router(auth_router, prefix="/api")
app.include_router(projects_router, prefix="/api")
app.include_router(bim_router, prefix="/api")
app.include_router(scans_router, prefix="/api")
app.include_router(photogrammetry_router, prefix="/api")
app.include_router(drone_router, prefix="/api")
app.include_router(progress_router, prefix="/api")
app.include_router(defects_router, prefix="/api")
app.include_router(analysis_router, prefix="/api")
app.include_router(deviations_router, prefix="/api")
app.include_router(reports_router, prefix="/api")
app.include_router(dashboard_router, prefix="/api")
app.include_router(ai_router, prefix="/api")
app.include_router(settings_router, prefix="/api")
app.include_router(notifications_router, prefix="/api")
app.include_router(iot_router, prefix="/api")
app.include_router(openbim_router, prefix="/api")
app.include_router(open3d_router, prefix="/api")
app.include_router(mesh_router, prefix="/api")
app.include_router(screenshot_router, prefix="/api")
app.include_router(urban_router, prefix="/api")


# ---------------------------------------------------------------------------
# Root health-check
# ---------------------------------------------------------------------------
@app.api_route("/", methods=["GET", "HEAD"])
async def root():
    return {
        "app": settings.APP_NAME,
        "version": settings.VERSION,
        "status": "running",
    }


@app.get("/api/health")
async def health():
    return {"status": "healthy"}
