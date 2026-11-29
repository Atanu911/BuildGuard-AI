from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.authentication import get_current_user
from app.database import get_db
from app.models.models import AIConversationMessage, User
from app.schemas.schemas import AIConversationMessageResponse
from app.services.ai_service import AIService
from app.services.knowledge_service import KnowledgeService

router = APIRouter(prefix="/ai", tags=["AI Inspector"])


class InspectionRequest(BaseModel):
    component_id: str
    component_type: str = "Column"
    deviation_magnitude_mm: float
    severity: str = "warning"
    project_context: Optional[str] = "ITC Royal Bengal / Skyline Residency"
    planned_coords: Optional[List[float]] = None
    actual_coords: Optional[List[float]] = None


class ChatRequest(BaseModel):
    query: str
    project_id: Optional[int] = None
    project_name: Optional[str] = None


@router.post("/inspect")
def inspect_component(
    req: InspectionRequest,
    current_user: User = Depends(get_current_user),
):
    """Run AI structural analysis on a specific component deviation."""
    return AIService.inspect_component(
        component_id=req.component_id,
        component_type=req.component_type,
        deviation_magnitude_mm=req.deviation_magnitude_mm,
        severity=req.severity,
        project_context=req.project_context,
        planned_coords=req.planned_coords,
        actual_coords=req.actual_coords,
    )


@router.post("/chat")
def chat_inspector(
    req: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ask the DB-grounded AI Construction Assistant questions about deviations, defects, and 4D progress."""
    return AIService.chat_with_tools(
        db=db,
        query=req.query,
        project_id=req.project_id,
        project_name=req.project_name,
        user_id=current_user.id,
    )


@router.get("/history/{project_id}", response_model=List[AIConversationMessageResponse])
def get_ai_chat_history(
    project_id: int,
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(AIConversationMessage)
        .filter(AIConversationMessage.project_id == project_id)
        .order_by(AIConversationMessage.created_at.asc())
        .limit(limit)
        .all()
    )


@router.get("/status")
def get_ai_status(current_user: User = Depends(get_current_user)):
    """Report configuration status of LLM providers and DB tool pipeline."""
    return AIService.get_provider_status()


@router.post("/swarm")
def run_multi_agent_swarm(
    req: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Run the 4-Agent Collaborative Engineering Swarm grounded in DB, IoT telemetry, and live Wikipedia/Google standards."""
    return AIService.swarm_inspect(
        db=db,
        query=req.query,
        project_id=req.project_id,
        project_name=req.project_name,
        user_id=current_user.id,
    )


@router.get("/knowledge")
def lookup_engineering_knowledge(
    query: str = Query(..., min_length=2),
    current_user: User = Depends(get_current_user),
):
    """Live Wikipedia REST API, Google Engineering Search links, and buildingSMART benchmarks lookup."""
    return KnowledgeService.fetch_wikipedia_knowledge(query, limit=2)
