import os
from typing import List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.models import Project, Deviation, AnalysisJob, InspectionReport, User, ActivityLog
from app.schemas.schemas import ReportResponse
from app.core.authentication import get_current_user
from app.services.report_service import ReportService

router = APIRouter(tags=["Reports"])


@router.post("/projects/{project_id}/reports", response_model=ReportResponse, status_code=status.HTTP_201_CREATED)
def generate_report(
    project_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    report_type = data.get("report_type", "pdf").lower()
    if report_type not in ["pdf", "csv", "json"]:
        raise HTTPException(status_code=400, detail="Report format must be 'pdf', 'csv', or 'json'")

    latest_analysis = db.query(AnalysisJob).filter(AnalysisJob.project_id == project_id).order_by(AnalysisJob.id.desc()).first()
    deviations = db.query(Deviation).filter(Deviation.project_id == project_id).all()

    output_dir = settings.OUTPUT_DIR
    os.makedirs(output_dir, exist_ok=True)
    timestamp = int(datetime.now().timestamp())
    filename = f"InspectionReport_{project.id}_{timestamp}.{report_type}"
    output_path = os.path.join(output_dir, filename)

    project_dict = {
        "name": project.name,
        "location": project.location or "N/A",
        "client_name": project.client_name or "N/A",
        "building_type": project.building_type or "N/A",
        "num_floors": project.num_floors or 0,
        "construction_stage": project.construction_stage or "N/A"
    }

    dev_list = []
    for d in deviations:
        dev_list.append({
            "component_id": d.component_id,
            "component_type": d.component_type,
            "severity": d.severity,
            "deviation_type": d.deviation_type,
            "deviation_magnitude": d.deviation_magnitude,
            "planned_x": d.planned_x,
            "planned_y": d.planned_y,
            "planned_z": d.planned_z,
            "actual_x": d.actual_x,
            "actual_y": d.actual_y,
            "actual_z": d.actual_z,
            "confidence": d.confidence,
            "inspection_status": d.inspection_status,
            "description": d.description
        })

    analysis_dict = None
    if latest_analysis:
        analysis_dict = {
            "alignment_fitness": latest_analysis.alignment_fitness or 0.0,
            "alignment_rmse": latest_analysis.alignment_rmse or 0.0,
            "total_deviations": latest_analysis.total_deviations,
            "critical_count": latest_analysis.critical_count,
            "warning_count": latest_analysis.warning_count
        }

    # Generate document
    if report_type == "pdf":
        ReportService.generate_pdf(project_dict, dev_list, analysis_dict, output_path)
    elif report_type == "csv":
        ReportService.generate_csv(dev_list, output_path)
    elif report_type == "json":
        ReportService.generate_json(project_dict, dev_list, analysis_dict, output_path)

    file_size = os.path.getsize(output_path) if os.path.exists(output_path) else 0

    report = InspectionReport(
        project_id=project_id,
        analysis_id=latest_analysis.id if latest_analysis else None,
        report_type=report_type.upper(),
        filename=filename,
        file_size=file_size,
        generated_at=datetime.now(timezone.utc),
        generated_by_id=current_user.id
    )
    db.add(report)
    db.commit()
    db.refresh(report)

    # Activity log
    log = ActivityLog(
        project_id=project_id,
        user_id=current_user.id,
        action="report_generated",
        details=f"Generated {report_type.upper()} report for '{project.name}' ({len(deviations)} items)"
    )
    db.add(log)
    db.commit()

    return report


@router.get("/projects/{project_id}/reports", response_model=List[ReportResponse])
def list_reports(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    reports = db.query(InspectionReport).filter(InspectionReport.project_id == project_id).order_by(InspectionReport.generated_at.desc()).all()
    return reports


@router.get("/reports/{report_id}/download")
def download_report(
    report_id: int,
    db: Session = Depends(get_db)
):
    report = db.query(InspectionReport).filter(InspectionReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")

    file_path = os.path.join(settings.OUTPUT_DIR, report.filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Report file not found on disk")

    media_type = "application/pdf" if report.report_type.lower() == "pdf" else "application/octet-stream"
    return FileResponse(file_path, filename=report.filename, media_type=media_type)

