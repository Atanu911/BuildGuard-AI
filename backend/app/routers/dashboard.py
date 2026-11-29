from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.authentication import get_current_user
from app.core.status_colors import STATUS_COLOR_CONFIG
from app.database import get_db
from app.models.models import (
    ActivityLog,
    AnalysisJob,
    BIMModel,
    DefectInspection,
    Deviation,
    PhotogrammetryJob,
    PointCloudScan,
    ProgressSnapshot,
    Project,
    SurfaceDefect,
    User,
)
from app.schemas.schemas import DashboardStats
from app.services.defect_service import CLASS_LABEL_MAP, DefectService
from app.services.progress_service import ProgressService, infer_floor_number

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/statistics", response_model=DashboardStats)
def get_dashboard_statistics(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    total_projects = db.query(Project).count()
    total_bim_models = db.query(BIMModel).count()
    total_scans = db.query(PointCloudScan).count()
    total_deviations = db.query(Deviation).count()
    critical_issues = db.query(Deviation).filter(Deviation.severity == "critical").count()
    verified_components = db.query(Deviation).filter(
        Deviation.inspection_status.in_(["resolved", "verified"])
    ).count()

    severities = ["correct", "warning", "critical", "missing", "uncertain"]
    severity_breakdown = {}
    for sev in severities:
        severity_breakdown[sev] = db.query(Deviation).filter(Deviation.severity == sev).count()
    info_count = db.query(Deviation).filter(Deviation.severity == "info").count()
    severity_breakdown["correct"] = severity_breakdown.get("correct", 0) + info_count

    activities = db.query(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(15).all()
    recent_activity = [
        {
            "id": a.id,
            "action": a.action,
            "details": a.details,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "project_id": a.project_id,
        }
        for a in activities
    ]

    return DashboardStats(
        total_projects=total_projects,
        total_bim_models=total_bim_models,
        total_scans=total_scans,
        total_deviations=total_deviations,
        critical_issues=critical_issues,
        verified_components=verified_components,
        severity_breakdown=severity_breakdown,
        recent_activity=recent_activity,
    )


@router.get("/analytics")
def get_advanced_dashboard_analytics(
    project_id: Optional[int] = Query(None),
    floor: Optional[int] = Query(None),
    severity: Optional[str] = Query(None),
    component_type: Optional[str] = Query(None),
    defect_category: Optional[str] = Query(None),
    inspection_date: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Comprehensive analytics endpoint feeding all 10 KPIs and 5 charts from live DB records."""
    projects = db.query(Project).all()
    target_project_id = project_id or (projects[0].id if projects else None)

    if target_project_id:
        ProgressService.ensure_baseline_schedule_and_snapshots(target_project_id, db)

    dev_q = db.query(Deviation)
    if project_id:
        dev_q = dev_q.filter(Deviation.project_id == project_id)
    if floor is not None:
        dev_q = dev_q.filter(Deviation.floor_number == floor)
    if severity:
        dev_q = dev_q.filter(Deviation.severity == severity.lower())
    if component_type:
        dev_q = dev_q.filter(Deviation.component_type.ilike(f"%{component_type}%"))
    deviations = dev_q.all()

    matched = sum(1 for d in deviations if (d.severity or "").lower() in ("correct", "info"))
    minor = sum(1 for d in deviations if (d.severity or "").lower() == "warning")
    critical = sum(1 for d in deviations if (d.severity or "").lower() == "critical")
    missing = sum(1 for d in deviations if (d.severity or "").lower() in ("missing", "uncertain"))

    # Average AI confidence from deviations + surface defects
    confs = [float(d.confidence) for d in deviations if d.confidence and d.confidence > 0]

    defect_q = db.query(SurfaceDefect)
    if project_id:
        defect_q = defect_q.filter(SurfaceDefect.project_id == project_id)
    if defect_category:
        defect_q = defect_q.filter(SurfaceDefect.category == defect_category)
    defects = defect_q.all()
    for df in defects:
        if df.confidence is not None:
            confs.append(float(df.confidence))

    avg_confidence_pct = round((sum(confs) / len(confs)) * 100.0, 1) if confs else 0.0

    inspections_count = (
        (db.query(AnalysisJob).filter(AnalysisJob.project_id == project_id).count() if project_id else db.query(AnalysisJob).count())
        + (db.query(PhotogrammetryJob).filter(PhotogrammetryJob.project_id == project_id).count() if project_id else db.query(PhotogrammetryJob).count())
        + (db.query(DefectInspection).filter(DefectInspection.project_id == project_id).count() if project_id else db.query(DefectInspection).count())
    )

    # Timeline snapshots for Charts 1, 2, 5
    snap_q = db.query(ProgressSnapshot)
    if target_project_id:
        snap_q = snap_q.filter(ProgressSnapshot.project_id == target_project_id)
    snapshots = snap_q.order_by(ProgressSnapshot.inspection_date.asc()).all()
    if inspection_date:
        snapshots = [
            s for s in snapshots if s.inspection_date.strftime("%Y-%m-%d") <= inspection_date[:10]
        ] or snapshots

    progress_over_time = []
    critical_over_time = []
    planned_vs_actual = []
    for s in snapshots:
        lbl = s.inspection_date.strftime("%b %d")
        progress_over_time.append(
            {
                "date": lbl,
                "actual": s.actual_completion_pct,
                "planned": s.planned_completion_pct,
                "is_sample": s.is_sample_baseline,
            }
        )
        critical_over_time.append(
            {
                "date": lbl,
                "critical": s.critical_deviation_count,
                "minor": s.minor_deviation_count,
                "missing": s.missing_count,
            }
        )
        planned_vs_actual.append(
            {
                "milestone": s.title.split("·")[0].strip(),
                "planned": s.planned_completion_pct,
                "actual": s.actual_completion_pct,
            }
        )

    latest_snap = snapshots[-1] if snapshots else None
    construction_progress_pct = latest_snap.actual_completion_pct if latest_snap else 0.0

    # Chart 3: Defect category distribution
    defect_counts: Dict[str, int] = {k: 0 for k in CLASS_LABEL_MAP.keys()}
    for df in defects:
        defect_counts[df.category] = defect_counts.get(df.category, 0) + 1
    defect_distribution = [
        {"category": k, "label": CLASS_LABEL_MAP[k], "count": v}
        for k, v in defect_counts.items()
    ]

    # Chart 4: Floor-wise inspection results
    floors_map: Dict[int, Dict[str, int]] = {}
    for d in deviations:
        fl = d.floor_number or infer_floor_number(d.component_id, d.planned_z)
        if fl not in floors_map:
            floors_map[fl] = {"correct": 0, "warning": 0, "critical": 0, "missing": 0}
        sev = (d.severity or "missing").lower()
        if sev == "info":
            sev = "correct"
        elif sev == "uncertain":
            sev = "missing"
        floors_map[fl][sev] = floors_map[fl].get(sev, 0) + 1

    floor_wise_results = [
        {"floor": f"Floor {fl}", "floor_number": fl, **floors_map[fl]}
        for fl in sorted(floors_map.keys())
    ]

    return {
        "kpis": {
            "total_projects": len(projects),
            "total_inspections": inspections_count,
            "total_components": len(deviations),
            "matched_components": matched,
            "minor_deviations": minor,
            "critical_deviations": critical,
            "missing_components": missing,
            "detected_surface_defects": len(defects),
            "construction_progress_pct": construction_progress_pct,
            "ai_confidence_pct": avg_confidence_pct,
        },
        "charts": {
            "progress_over_time": progress_over_time,
            "critical_deviations_over_time": critical_over_time,
            "defect_distribution": defect_distribution,
            "floor_wise_results": floor_wise_results,
            "planned_vs_actual": planned_vs_actual,
        },
        "status_colors": STATUS_COLOR_CONFIG,
        "defect_model_status": DefectService.get_model_status()["status"],
        "contains_sample_baselines": any(s.is_sample_baseline for s in snapshots),
        "available_floors": sorted(list({d.floor_number or 1 for d in db.query(Deviation).all()})),
    }


@router.get("/activity")
def get_activity_log(
    limit: int = 25,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    activities = db.query(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(limit).all()
    return [
        {
            "id": a.id,
            "action": a.action,
            "details": a.details,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "project_id": a.project_id,
        }
        for a in activities
    ]
