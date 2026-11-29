from typing import List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.models import Project, BIMModel, PointCloudScan, Deviation, User, ActivityLog
from app.schemas.schemas import ProjectCreate, ProjectUpdate, ProjectResponse
from app.core.authentication import get_current_user

router = APIRouter(prefix="/projects", tags=["Projects"])


def _to_project_response(p: Project, db: Session) -> ProjectResponse:
    bim_count = db.query(BIMModel).filter(BIMModel.project_id == p.id).count()
    scan_count = db.query(PointCloudScan).filter(PointCloudScan.project_id == p.id).count()
    dev_count = db.query(Deviation).filter(Deviation.project_id == p.id).count()

    return ProjectResponse(
        id=p.id,
        name=p.name,
        description=p.description,
        location=p.location,
        client_name=p.client_name,
        building_type=p.building_type,
        num_floors=p.num_floors,
        construction_stage=p.construction_stage,
        owner_id=p.owner_id,
        created_at=p.created_at,
        updated_at=p.updated_at,
        bim_count=bim_count,
        scan_count=scan_count,
        deviation_count=dev_count
    )


@router.get("", response_model=List[ProjectResponse])
def list_projects(
    search: Optional[str] = Query(None),
    skip: int = 0,
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(Project)
    if search:
        query = query.filter(
            Project.name.ilike(f"%{search}%") | 
            Project.location.ilike(f"%{search}%") |
            Project.building_type.ilike(f"%{search}%")
        )
    projects = query.order_by(Project.created_at.desc()).offset(skip).limit(limit).all()
    return [_to_project_response(p, db) for p in projects]


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    data: ProjectCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    now = datetime.now(timezone.utc)
    project = Project(
        name=data.name,
        description=data.description,
        location=data.location,
        client_name=data.client_name,
        building_type=data.building_type,
        num_floors=data.num_floors,
        construction_stage=data.construction_stage or "Planning",
        owner_id=current_user.id,
        created_at=now,
        updated_at=now
    )
    db.add(project)
    db.commit()
    db.refresh(project)

    # Activity log
    log = ActivityLog(
        project_id=project.id,
        user_id=current_user.id,
        action="project_created",
        details=f"Project '{project.name}' created by {current_user.full_name}"
    )
    db.add(log)
    db.commit()

    return _to_project_response(project, db)


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return _to_project_response(project, db)


@router.put("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: int,
    data: ProjectUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(project, field, value)
    
    project.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(project)
    return _to_project_response(project, db)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    db.delete(project)
    db.commit()
    return None

