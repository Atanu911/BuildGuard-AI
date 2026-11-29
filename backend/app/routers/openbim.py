"""
BuildGuard AI - openBIM Standards, BCF v2.1, IDS Compliance & Cryptographic Ledger Router
"""

from typing import Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.authentication import get_current_user
from app.database import get_db
from app.models.models import User
from app.services.knowledge_service import BUILDINGSMART_CASE_STUDIES, KnowledgeService
from app.services.openbim_service import OpenBIMService

router = APIRouter(prefix="/openbim", tags=["openBIM & Audit Ledger"])


class AnchorRequest(BaseModel):
    event_type: str = "ENGINEER_INSPECTION_SIGNOFF"
    summary: str = "Verified current digital twin inspection & IoT sensor baseline."


@router.get("/export-bcf/{project_id}")
def export_bcf_package(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Export real buildingSMART BCF v2.1 (.bcfzip) issue archive for Revit/Solibri/Navisworks."""
    zip_bytes, filename = OpenBIMService.generate_bcfzip_bytes(project_id, db)

    # Anchor BCF export on audit ledger
    OpenBIMService.anchor_inspection_block(
        project_id,
        "BCF_PACKAGE_EXPORTED",
        current_user.full_name,
        f"Exported standard openBIM BCF v2.1 archive ({filename})",
        {"filename": filename, "format": "BCF v2.1"},
        db,
    )

    return Response(
        content=zip_bytes,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/pixel-to-pset/{project_id}")
def get_pixel_to_pset(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Export Pixel-to-Pset IFC4 Property Set mappings combining deviations, surface defects, and IfcSensors."""
    return OpenBIMService.generate_pixel_to_pset(project_id, db)


@router.get("/ids-audit/{project_id}")
def run_ids_audit(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run automated buildingSMART Information Delivery Specification (IDS / ISO 19650) audit."""
    return OpenBIMService.run_ids_audit(project_id, db)


@router.get("/blockchain-ledger/{project_id}")
def get_audit_ledger(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve and cryptographically verify every SHA-256 block in the project audit trail."""
    return OpenBIMService.get_or_init_ledger(project_id, db)


@router.post("/blockchain-ledger/{project_id}/anchor")
def anchor_to_ledger(
    project_id: int,
    req: AnchorRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Anchor a new immutable SHA-256 verification record onto the project audit trail."""
    ids_result = OpenBIMService.run_ids_audit(project_id, db)
    impact = OpenBIMService.compute_project_impact(project_id, db)
    block = OpenBIMService.anchor_inspection_block(
        project_id,
        req.event_type,
        current_user.full_name,
        req.summary,
        {
            "ids_compliance_pct": ids_result["compliance_score_pct"],
            "early_issues_flagged": impact["early_issues_flagged"],
            "signed_by_email": current_user.email,
        },
        db,
    )
    return {
        "status": "anchored",
        "block_index": block.block_index,
        "block_hash": block.block_hash,
        "prev_hash": block.prev_hash,
        "timestamp": block.timestamp_iso,
    }


@router.get("/impact/{project_id}")
def get_project_impact(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return calculated rework cost savings, embodied CO2 avoidance, and time saved."""
    return OpenBIMService.compute_project_impact(project_id, db)


@router.get("/case-studies")
def get_buildingsmart_case_studies(current_user: User = Depends(get_current_user)):
    """Return global buildingSMART openBIM Award reference benchmarks."""
    return BUILDINGSMART_CASE_STUDIES


@router.get("/export-ifc/{project_id}")
def export_enriched_ifc_step(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Export an ISO-10303-21 IFC4 STEP file enriched with Pixel-to-Pset properties and live IfcSensor telemetry."""
    ifc_str, filename = OpenBIMService.generate_enriched_ifc_step(project_id, db)
    OpenBIMService.anchor_inspection_block(
        project_id,
        "IFC4_STEP_DYNAMIC_TWIN_EXPORTED",
        current_user.full_name,
        f"Exported enriched IFC4 STEP Dynamic Digital Twin ({filename})",
        {"filename": filename, "schema": "IFC4"},
        db,
    )
    return Response(
        content=ifc_str.encode("utf-8"),
        media_type="application/x-step",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/bsdd/search")
def search_bsdd_dictionary(
    query: str = Query("column", description="Engineering term to resolve against buildingSMART Data Dictionary"),
    ifc_only: bool = Query(True),
    current_user: User = Depends(get_current_user),
):
    """Live lookup against buildingSMART Data Dictionary (bSDD) REST API with IFC 4.3 offline fallback."""
    return KnowledgeService.search_bsdd_classes(query, ifc_only=ifc_only)


@router.get("/sdt/{project_id}")
def preview_semantic_differential(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Compute HKU OBBi Semantic Differential Transaction (SDT) element delta & compression ratio."""
    return OpenBIMService.compute_semantic_differential_transaction(project_id, db, commit=False)


@router.post("/sdt/{project_id}/commit")
def commit_semantic_differential(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Commit compact OBBi Semantic Differential Transaction (SDT) block onto SHA-256 audit chain."""
    return OpenBIMService.compute_semantic_differential_transaction(
        project_id, db, commit=True, actor=current_user.full_name
    )


@router.get("/performance-gap/{project_id}")
def get_performance_gap(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return smartBRIDGE K1-K4 condition indicator, Target-vs-Actual telemetry gaps & SWRL rules."""
    return OpenBIMService.compute_performance_gap_and_shm(project_id, db)


@router.get("/cobie-qto/{project_id}")
def get_cobie_qto_register(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return COBie asset handover matrix, TFM tags & Quantity Take-Off (QTO) metrics."""
    return OpenBIMService.generate_qto_and_cobie_register(project_id, db)


@router.get("/cobie-qto/{project_id}/csv")
def export_cobie_csv(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Download COBie / IFC-CSV asset handover spreadsheet."""
    csv_text, filename = OpenBIMService.cobie_register_to_csv(project_id, db)
    return Response(
        content=csv_text.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
