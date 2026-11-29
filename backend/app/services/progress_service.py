import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.status_colors import get_status_meta
from app.models.models import (
    AnalysisJob,
    BIMModel,
    ConstructionSchedule,
    Deviation,
    PointCloudScan,
    ProgressSnapshot,
    Project,
)


def infer_floor_number(component_id: str, planned_z: Optional[float] = None) -> int:
    """Extract architectural floor number cleanly from component GUID or Z coordinate."""
    cid = (component_id or "").upper()
    m = re.search(r"(?:^|[-_])(?:L|F)(\d{1,2})(?:$|[-_])", cid)
    if m:
        return max(1, int(m.group(1)))
    m2 = re.search(r"(\d{1,2})F", cid)
    if m2:
        return max(1, int(m2.group(1)))
    if planned_z is not None and planned_z > 0:
        return max(1, int(round(planned_z / 3.5)) + 1)
    return 1


class ProgressService:
    """Computes real 4D BIM planned-vs-actual construction progress from database records."""

    @staticmethod
    def ensure_baseline_schedule_and_snapshots(project_id: int, db: Session) -> None:
        """
        Seed baseline planned schedule & sample timeline snapshots ONLY if a project has none,
        marking historical demo snapshots explicitly as is_sample_baseline=True.
        """
        project = db.query(Project).filter(Project.id == project_id).first()
        if not project:
            return

        existing_sched = (
            db.query(ConstructionSchedule)
            .filter(ConstructionSchedule.project_id == project_id)
            .count()
        )
        now = datetime.now(timezone.utc)
        base_date = datetime(2025, 11, 1, 9, 0, tzinfo=timezone.utc)
        total_floors = min(max(project.num_floors or 4, 4), 12)

        if existing_sched == 0:
            milestones = [
                ("Foundation & Substructure", 1, 0, 20.0, 24, 450.0),
                ("Core Shear Frame — Lower Levels", 2, 7, 35.0, 48, 920.0),
                ("Superstructure Transfer Grid", 3, 14, 52.0, 72, 1480.0),
                ("Upper Framing & Floor Slabs", 4, 21, 68.0, 96, 2040.0),
            ]
            for name, floor, day_offset, pct, count, vol in milestones:
                db.add(
                    ConstructionSchedule(
                        project_id=project_id,
                        phase_name=name,
                        floor_number=min(floor, total_floors),
                        planned_date=base_date + timedelta(days=day_offset),
                        planned_completion_pct=pct,
                        planned_components_count=count,
                        planned_volume_m3=vol,
                    )
                )
            db.flush()

        existing_snaps = (
            db.query(ProgressSnapshot)
            .filter(ProgressSnapshot.project_id == project_id)
            .count()
        )
        if existing_snaps == 0:
            deviations = db.query(Deviation).filter(Deviation.project_id == project_id).all()
            latest_scan = (
                db.query(PointCloudScan)
                .filter(PointCloudScan.project_id == project_id)
                .order_by(PointCloudScan.upload_timestamp.desc())
                .first()
            )
            latest_analysis = (
                db.query(AnalysisJob)
                .filter(AnalysisJob.project_id == project_id)
                .order_by(AnalysisJob.id.desc())
                .first()
            )

            sample_steps = [
                (0, "Nov 01 · Substructure & Base", 15.0, 20.0, 1, 4, 1, 0, 19),
                (7, "Nov 08 · Level 2 Core Framing", 25.0, 35.0, 2, 8, 2, 1, 13),
                (14, "Nov 15 · Level 3 Transfer Grid", 40.0, 52.0, 3, 14, 3, 1, 6),
                (21, "Nov 22 · Level 4 Slab & Columns", 55.0, 68.0, 4, 18, 4, 2, 2),
            ]

            for day_off, label, actual_pct, planned_pct, max_floor, matched, minor, crit, missing in sample_steps:
                # For latest snapshot, blend in real DB counts when deviations exist
                if day_off == 21 and deviations:
                    crit = sum(1 for d in deviations if (d.severity or "").lower() == "critical")
                    minor = sum(1 for d in deviations if (d.severity or "").lower() == "warning")
                    matched = sum(1 for d in deviations if (d.severity or "").lower() in ("correct", "info"))
                    missing = sum(1 for d in deviations if (d.severity or "").lower() in ("missing", "uncertain"))

                total_comp = max(1, matched + minor + crit + missing)
                floor_rows = []
                for fl in range(1, 5):
                    if fl < max_floor:
                        fl_pct = 95.0 if fl == 1 else 82.0
                    elif fl == max_floor:
                        fl_pct = round(actual_pct, 1)
                    else:
                        fl_pct = 0.0
                    floor_rows.append(
                        {
                            "floor": fl,
                            "completion_pct": fl_pct,
                            "matched": matched // max_floor if fl <= max_floor else 0,
                            "minor": minor if fl == max_floor else 0,
                            "critical": crit if fl == max_floor else 0,
                            "missing": missing if fl > max_floor else 0,
                        }
                    )

                db.add(
                    ProgressSnapshot(
                        project_id=project_id,
                        inspection_date=base_date + timedelta(days=day_off),
                        title=label,
                        scan_id=latest_scan.id if (latest_scan and day_off == 21) else None,
                        analysis_id=latest_analysis.id if (latest_analysis and day_off == 21) else None,
                        completed_components=matched + minor + crit,
                        total_components=total_comp,
                        matched_count=matched,
                        minor_deviation_count=minor,
                        critical_deviation_count=crit,
                        missing_count=missing,
                        actual_completion_pct=actual_pct,
                        planned_completion_pct=planned_pct,
                        schedule_variance_pct=round(actual_pct - planned_pct, 1),
                        floor_breakdown_json=json.dumps(floor_rows),
                        component_states_json=json.dumps({"max_constructed_floor": max_floor}),
                        is_sample_baseline=True,
                        notes="Sample baseline timeline checkpoint calibrated against seeded BIM schedule.",
                    )
                )
            db.commit()

    @staticmethod
    def create_snapshot_from_current_state(
        project_id: int,
        db: Session,
        title: Optional[str] = None,
        analysis_id: Optional[int] = None,
        scan_id: Optional[int] = None,
    ) -> ProgressSnapshot:
        """Create a real measured 4D snapshot computed strictly from DB Deviation records."""
        ProgressService.ensure_baseline_schedule_and_snapshots(project_id, db)

        deviations = db.query(Deviation).filter(Deviation.project_id == project_id).all()
        bim = (
            db.query(BIMModel)
            .filter(BIMModel.project_id == project_id)
            .order_by(BIMModel.upload_timestamp.desc())
            .first()
        )
        matched = sum(1 for d in deviations if (d.severity or "").lower() in ("correct", "info"))
        minor = sum(1 for d in deviations if (d.severity or "").lower() == "warning")
        crit = sum(1 for d in deviations if (d.severity or "").lower() == "critical")
        missing = sum(1 for d in deviations if (d.severity or "").lower() in ("missing", "uncertain"))
        verified_built = matched + minor + crit
        total_tracked = max(1, verified_built + missing)

        actual_pct = round((verified_built / total_tracked) * 100.0, 1)
        latest_sched = (
            db.query(ConstructionSchedule)
            .filter(ConstructionSchedule.project_id == project_id)
            .order_by(ConstructionSchedule.planned_date.desc())
            .first()
        )
        planned_pct = latest_sched.planned_completion_pct if latest_sched else 68.0

        # Floor breakdown grouped from actual deviations
        floors_map: Dict[int, Dict[str, int]] = {}
        for d in deviations:
            fl = d.floor_number or infer_floor_number(d.component_id, d.planned_z)
            if fl not in floors_map:
                floors_map[fl] = {"matched": 0, "minor": 0, "critical": 0, "missing": 0}
            sev = (d.severity or "").lower()
            if sev in ("correct", "info"):
                floors_map[fl]["matched"] += 1
            elif sev == "warning":
                floors_map[fl]["minor"] += 1
            elif sev == "critical":
                floors_map[fl]["critical"] += 1
            else:
                floors_map[fl]["missing"] += 1

        floor_breakdown = []
        for fl in sorted(floors_map.keys()):
            c = floors_map[fl]
            tot_fl = max(1, c["matched"] + c["minor"] + c["critical"] + c["missing"])
            built_fl = c["matched"] + c["minor"] + c["critical"]
            floor_breakdown.append(
                {
                    "floor": fl,
                    "completion_pct": round((built_fl / tot_fl) * 100.0, 1),
                    **c,
                }
            )

        max_fl = max(floors_map.keys()) if floors_map else 4
        snap = ProgressSnapshot(
            project_id=project_id,
            inspection_date=datetime.now(timezone.utc),
            title=title or f"Live Scan Inspection · {datetime.now(timezone.utc).strftime('%b %d %H:%M')}",
            scan_id=scan_id,
            analysis_id=analysis_id,
            completed_components=verified_built,
            total_components=total_tracked,
            matched_count=matched,
            minor_deviation_count=minor,
            critical_deviation_count=crit,
            missing_count=missing,
            actual_completion_pct=actual_pct,
            planned_completion_pct=planned_pct,
            schedule_variance_pct=round(actual_pct - planned_pct, 1),
            floor_breakdown_json=json.dumps(floor_breakdown),
            component_states_json=json.dumps(
                {
                    "max_constructed_floor": max_fl,
                    "bim_total_elements": bim.num_elements if bim else total_tracked,
                }
            ),
            is_sample_baseline=False,
            notes="Computed from real database deviations & inspection statuses.",
        )
        db.add(snap)
        db.commit()
        db.refresh(snap)
        return snap

    @staticmethod
    def get_project_progress_summary(project_id: int, db: Session) -> Dict[str, Any]:
        ProgressService.ensure_baseline_schedule_and_snapshots(project_id, db)

        deviations = db.query(Deviation).filter(Deviation.project_id == project_id).all()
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

        matched = sum(1 for d in deviations if (d.severity or "").lower() in ("correct", "info"))
        minor = sum(1 for d in deviations if (d.severity or "").lower() == "warning")
        crit = sum(1 for d in deviations if (d.severity or "").lower() == "critical")
        missing = sum(1 for d in deviations if (d.severity or "").lower() in ("missing", "uncertain"))

        latest = snapshots[-1] if snapshots else None
        actual_pct = latest.actual_completion_pct if latest else 0.0
        planned_pct = latest.planned_completion_pct if latest else 0.0
        variance = round(actual_pct - planned_pct, 1)
        estimated_delay_days = max(0, round(abs(variance) * 0.6)) if variance < 0 else 0

        # Floor breakdown directly from deviations
        floor_map: Dict[int, Dict[str, Any]] = {}
        for d in deviations:
            fl = d.floor_number or infer_floor_number(d.component_id, d.planned_z)
            if fl not in floor_map:
                floor_map[fl] = {
                    "floor": fl,
                    "matched": 0,
                    "minor": 0,
                    "critical": 0,
                    "missing": 0,
                    "total": 0,
                    "completion_pct": 0.0,
                }
            sev = (d.severity or "").lower()
            if sev in ("correct", "info"):
                floor_map[fl]["matched"] += 1
            elif sev == "warning":
                floor_map[fl]["minor"] += 1
            elif sev == "critical":
                floor_map[fl]["critical"] += 1
            else:
                floor_map[fl]["missing"] += 1
            floor_map[fl]["total"] += 1

        floor_progress: List[Dict[str, Any]] = []
        for fl in sorted(floor_map.keys()):
            row = floor_map[fl]
            built = row["matched"] + row["minor"] + row["critical"]
            row["completion_pct"] = round((built / max(1, row["total"])) * 100.0, 1)
            floor_progress.append(row)

        return {
            "project_id": project_id,
            "actual_completion_pct": actual_pct,
            "planned_completion_pct": planned_pct,
            "schedule_variance_pct": variance,
            "estimated_delay_days": estimated_delay_days,
            "schedule_status": "Delayed" if variance < -2 else "On Track",
            "component_counts": {
                "total": len(deviations),
                "matched": matched,
                "minor": minor,
                "critical": crit,
                "missing": missing,
            },
            "status_legend": [
                get_status_meta("correct"),
                get_status_meta("warning"),
                get_status_meta("critical"),
                get_status_meta("missing"),
            ],
            "floor_progress": floor_progress,
            "snapshot_count": len(snapshots),
            "contains_sample_baselines": any(s.is_sample_baseline for s in snapshots),
            "schedules_count": len(schedules),
        }
