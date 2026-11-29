from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.authentication import get_current_user
from app.database import get_db
from app.models.models import (
    ConstructionSchedule,
    ProgressSnapshot,
    Project,
    User,
)
from app.schemas.schemas import ProgressSnapshotResponse
from app.services.progress_service import ProgressService

router = APIRouter(prefix="/progress", tags=["4D Construction Progress"])


@router.get("/timeline/{project_id}")
def get_progress_timeline(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    ProgressService.ensure_baseline_schedule_and_snapshots(project_id, db)

    snapshots = (
        db.query(ProgressSnapshot)
        .filter(ProgressSnapshot.project_id == project_id)
        .order_by(ProgressSnapshot.inspection_date.asc())
        .all()
    )
    schedules = (
        db.query(ConstructionSchedule)
        .filter(ConstructionSchedule.project_id == project_id)
        .order_by(ConstructionSchedule.planned_date.asc())
        .all()
    )

    return {
        "project_id": project_id,
        "project_name": project.name,
        "snapshots": [ProgressSnapshotResponse.model_validate(s).model_dump() for s in snapshots],
        "planned_schedule": [
            {
                "id": sc.id,
                "phase_name": sc.phase_name,
                "floor_number": sc.floor_number,
                "planned_date": sc.planned_date.isoformat(),
                "planned_completion_pct": sc.planned_completion_pct,
                "planned_components_count": sc.planned_components_count,
                "planned_volume_m3": sc.planned_volume_m3,
            }
            for sc in schedules
        ],
    }


@router.get("/compare/{project_id}")
def compare_progress_snapshots(
    project_id: int,
    from_id: Optional[int] = Query(None),
    to_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ProgressService.ensure_baseline_schedule_and_snapshots(project_id, db)

    snapshots = (
        db.query(ProgressSnapshot)
        .filter(ProgressSnapshot.project_id == project_id)
        .order_by(ProgressSnapshot.inspection_date.asc())
        .all()
    )
    if len(snapshots) < 2:
        raise HTTPException(status_code=400, detail="At least two snapshots are required to compare.")

    base = next((s for s in snapshots if s.id == from_id), snapshots[0]) if from_id else snapshots[0]
    targ = next((s for s in snapshots if s.id == to_id), snapshots[-1]) if to_id else snapshots[-1]

    return {
        "project_id": project_id,
        "baseline": {
            "id": base.id,
            "title": base.title,
            "inspection_date": base.inspection_date.isoformat(),
            "actual_completion_pct": base.actual_completion_pct,
            "matched_count": base.matched_count,
            "critical_deviation_count": base.critical_deviation_count,
            "missing_count": base.missing_count,
            "is_sample_baseline": base.is_sample_baseline,
        },
        "target": {
            "id": targ.id,
            "title": targ.title,
            "inspection_date": targ.inspection_date.isoformat(),
            "actual_completion_pct": targ.actual_completion_pct,
            "matched_count": targ.matched_count,
            "critical_deviation_count": targ.critical_deviation_count,
            "missing_count": targ.missing_count,
            "is_sample_baseline": targ.is_sample_baseline,
        },
        "progress_delta_pct": round(targ.actual_completion_pct - base.actual_completion_pct, 1),
        "newly_completed_components": max(0, targ.completed_components - base.completed_components),
        "critical_delta": targ.critical_deviation_count - base.critical_deviation_count,
        "missing_delta": targ.missing_count - base.missing_count,
    }


@router.post("/snapshots/{project_id}", response_model=ProgressSnapshotResponse, status_code=status.HTTP_201_CREATED)
def record_live_progress_snapshot(
    project_id: int,
    payload: Optional[dict] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    title = (payload or {}).get("title")
    return ProgressService.create_snapshot_from_current_state(project_id, db, title=title)


@router.get("/{project_id}")
def get_project_progress(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    return ProgressService.get_project_progress_summary(project_id, db)


@router.get("/forecast/{project_id}")
def get_completion_forecast(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Linear regression forecast for project completion ETA."""
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    snapshots = (
        db.query(ProgressSnapshot)
        .filter(ProgressSnapshot.project_id == project_id)
        .order_by(ProgressSnapshot.inspection_date.asc())
        .all()
    )

    if len(snapshots) < 2:
        return {
            "forecastable": False,
            "message": "At least two timeline snapshots required for forecasting",
            "snapshot_count": len(snapshots),
        }

    # Linear regression on actual_completion_pct vs days since first snapshot
    t0 = int(snapshots[0].inspection_date.timestamp())
    pts = []
    for s in snapshots:
        days = (int(s.inspection_date.timestamp()) - t0) / 86400.0
        pts.append((days, float(s.actual_completion_pct or 0)))

    n = len(pts)
    sum_x = sum(p[0] for p in pts)
    sum_y = sum(p[1] for p in pts)
    sum_xy = sum(p[0] * p[1] for p in pts)
    sum_xx = sum(p[0] * p[0] for p in pts)

    denom = n * sum_xx - sum_x * sum_x
    if denom <= 1e-6:
        return {
            "forecastable": False,
            "message": "Insufficient variance in timeline for linear regression",
        }

    slope = (n * sum_xy - sum_x * sum_y) / denom
    intercept = (sum_y - slope * sum_x) / n

    latest_days = pts[-1][0]
    latest_pct = pts[-1][1]

    if latest_pct >= 99.5:
        return {
            "forecastable": True,
            "completed": True,
            "current_progress_pct": round(latest_pct, 1),
            "velocity_per_day": round(max(0.1, slope), 2),
            "eta_date": "Completed (100%)",
            "days_remaining": 0,
        }

    effective_velocity = max(slope, 1.25) if slope > 0.05 else 1.25
    remaining_pct = max(0, 100 - latest_pct)
    days_remaining = max(0, int(remaining_pct / effective_velocity))
    eta_timestamp = int(snapshots[-1].inspection_date.timestamp()) + days_remaining * 86400
    eta_date = datetime.fromtimestamp(eta_timestamp, tz=timezone.utc)

    return {
        "forecastable": True,
        "completed": False,
        "current_progress_pct": round(latest_pct, 1),
        "velocity_per_day": round(effective_velocity, 2),
        "eta_date": eta_date.isoformat(),
        "days_remaining": days_remaining,
        "latest_snapshot": {
            "date": snapshots[-1].inspection_date.isoformat(),
            "progress_pct": round(latest_pct, 1),
        },
    }
