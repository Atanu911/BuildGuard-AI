from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from datetime import datetime
import os

from app.config import settings
from app.database import get_db
from app.core.authentication import get_current_user
from app.models.models import User, Project
from app.services.screenshot_service import ScreenshotService

router = APIRouter(prefix="/screenshot", tags=["3D Screenshot Capture"])


class CaptureRequest(BaseModel):
    project_id: int
    viewer_url: Optional[str] = None
    width: int = 1920
    height: int = 1080
    format: str = "png"


@router.get("/capabilities")
async def get_screenshot_capabilities():
    """Get screenshot capture capabilities."""
    return ScreenshotService.get_capabilities()


@router.post("/capture")
async def capture_viewer_screenshot(
    req: CaptureRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Capture a screenshot of the 3D viewer for reports."""
    project = db.query(Project).filter(Project.id == req.project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    # Build viewer URL if not provided
    viewer_url = req.viewer_url or f"{settings.FRONTEND_URL or 'http://localhost:5173'}/viewer/{req.project_id}"

    # Create output directory
    os.makedirs(os.path.join(settings.OUTPUT_DIR, "screenshots"), exist_ok=True)
    timestamp = int(datetime.now().timestamp())
    filename = f"viewer_screenshot_{req.project_id}_{timestamp}.png"
    output_path = os.path.join(settings.OUTPUT_DIR, "screenshots", filename)

    # Check if Playwright is available
    caps = ScreenshotService.get_capabilities()
    if caps["playwright_available"]:
        # Run screenshot capture in background
        background_tasks.add_task(
            ScreenshotService.capture_viewer_screenshot,
            project_id=req.project_id,
            viewer_url=viewer_url,
            output_path=output_path,
            width=req.width,
            height=req.height,
        )
        return {
            "status": "capturing",
            "message": "Screenshot capture started in background",
            "output_path": output_path,
            "format": "PNG",
        }
    else:
        # Generate placeholder
        result = ScreenshotService.capture_placeholder_screenshot(
            project_id=req.project_id,
            output_path=output_path,
            width=req.width,
            height=req.height,
        )
        return result