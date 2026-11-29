from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.models import Deviation, User
from app.schemas.schemas import DeviationResponse
from app.core.authentication import get_current_user

router = APIRouter(tags=["Deviations"])


@router.get("/deviations", response_model=List[DeviationResponse])
def list_all_deviations(
    severity: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(Deviation)
    if severity:
        query = query.filter(Deviation.severity == severity.lower())
    if search:
        query = query.filter(
            Deviation.component_id.ilike(f"%{search}%") |
            Deviation.component_type.ilike(f"%{search}%") |
            Deviation.description.ilike(f"%{search}%")
        )
    return query.order_by(Deviation.deviation_magnitude.desc(), Deviation.id.asc()).limit(limit).all()


@router.get("/projects/{project_id}/deviations", response_model=List[DeviationResponse])
def list_deviations(
    project_id: int,
    severity: Optional[str] = Query(None),
    deviation_type: Optional[str] = Query(None),
    component_type: Optional[str] = Query(None),
    skip: int = 0,
    limit: int = 200,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(Deviation).filter(Deviation.project_id == project_id)
    if severity:
        query = query.filter(Deviation.severity == severity.lower())
    if deviation_type:
        query = query.filter(Deviation.deviation_type == deviation_type.lower())
    if component_type:
        query = query.filter(Deviation.component_type.ilike(f"%{component_type}%"))

    deviations = query.order_by(Deviation.severity.desc(), Deviation.id.asc()).offset(skip).limit(limit).all()
    return deviations


@router.get("/deviations/{deviation_id}", response_model=DeviationResponse)
def get_deviation(
    deviation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    dev = db.query(Deviation).filter(Deviation.id == deviation_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Deviation not found")
    return dev


@router.put("/deviations/{deviation_id}/status", response_model=DeviationResponse)
def update_deviation_status(
    deviation_id: int,
    status_data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    dev = db.query(Deviation).filter(Deviation.id == deviation_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Deviation not found")

    new_status = status_data.get("inspection_status")
    if new_status:
        dev.inspection_status = new_status
    
    db.commit()
    db.refresh(dev)
    return dev

