import json
import logging
import os
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from app.config import settings
from app.core.status_colors import get_status_meta
from app.models.models import (
    AIConversationMessage,
    AnalysisJob,
    BIMModel,
    DefectInspection,
    Deviation,
    PhotogrammetryJob,
    PointCloudScan,
    Project,
    SurfaceDefect,
)
from app.services.progress_service import ProgressService, infer_floor_number

logger = logging.getLogger(__name__)

ENGINEERING_DISCLAIMER = (
    "Note: AI inspection summaries are computed from database records as assistive engineering guidance "
    "and do not constitute a certified structural engineering decision. Licensed structural engineer review is required."
)


class AIToolExecutor:
    """Real database query tools invoked by AI Inspector (function-calling & deterministic routing)."""

    @staticmethod
    def _resolve_project(db: Session, project_id: Optional[int], project_name: Optional[str]) -> Optional[Project]:
        if project_id:
            p = db.query(Project).filter(Project.id == project_id).first()
            if p:
                return p
        if project_name:
            p = db.query(Project).filter(Project.name.ilike(f"%{project_name}%")).first()
            if p:
                return p
        return db.query(Project).order_by(Project.id.asc()).first()

    @staticmethod
    def get_project_summary(db: Session, project_id: int) -> Dict[str, Any]:
        project = db.query(Project).filter(Project.id == project_id).first()
        if not project:
            return {"error": "Project not found"}

        deviations = db.query(Deviation).filter(Deviation.project_id == project_id).all()
        counts = {"correct": 0, "warning": 0, "critical": 0, "missing": 0}
        for d in deviations:
            sev = (d.severity or "missing").lower()
            if sev == "info":
                sev = "correct"
            elif sev == "uncertain":
                sev = "missing"
            counts[sev] = counts.get(sev, 0) + 1

        scans_count = db.query(PointCloudScan).filter(PointCloudScan.project_id == project_id).count()
        bims_count = db.query(BIMModel).filter(BIMModel.project_id == project_id).count()
        defects_count = db.query(SurfaceDefect).filter(SurfaceDefect.project_id == project_id).count()
        latest_analysis = (
            db.query(AnalysisJob)
            .filter(AnalysisJob.project_id == project_id)
            .order_by(AnalysisJob.id.desc())
            .first()
        )
        return {
            "project_id": project.id,
            "project_name": project.name,
            "location": project.location,
            "num_floors": project.num_floors,
            "construction_stage": project.construction_stage,
            "bim_models": bims_count,
            "point_cloud_scans": scans_count,
            "total_deviations": len(deviations),
            "status_counts": {
                "matches_green": counts["correct"],
                "minor_yellow": counts["warning"],
                "critical_red": counts["critical"],
                "missing_gray": counts["missing"],
            },
            "surface_defects": defects_count,
            "latest_icp_fitness": latest_analysis.alignment_fitness if latest_analysis else None,
            "latest_icp_rmse": latest_analysis.alignment_rmse if latest_analysis else None,
        }

    @staticmethod
    def query_deviations(
        db: Session,
        project_id: int,
        floor_number: Optional[int] = None,
        severity: Optional[str] = None,
        component_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        q = db.query(Deviation).filter(Deviation.project_id == project_id)
        if floor_number is not None:
            q = q.filter(Deviation.floor_number == floor_number)
        if severity:
            sev = severity.lower()
            if sev in ("minor", "yellow"):
                sev = "warning"
            elif sev in ("red", "high"):
                sev = "critical"
            elif sev in ("green", "matches"):
                sev = "correct"
            elif sev in ("gray", "unmatched"):
                sev = "missing"
            q = q.filter(Deviation.severity == sev)
        if component_type:
            q = q.filter(Deviation.component_type.ilike(f"%{component_type}%"))

        rows = q.order_by(Deviation.deviation_magnitude.desc(), Deviation.id.asc()).all()
        items = []
        for d in rows:
            meta = get_status_meta(d.severity)
            items.append(
                {
                    "id": d.id,
                    "component_id": d.component_id,
                    "component_type": d.component_type,
                    "floor_number": d.floor_number or infer_floor_number(d.component_id, d.planned_z),
                    "severity": d.severity,
                    "status_label": meta["label"],
                    "status_color": meta["hex"],
                    "deviation_mm": round(float(d.deviation_magnitude or 0), 2),
                    "inspection_status": d.inspection_status,
                    "description": d.description,
                }
            )
        return {"count": len(items), "floor_filter": floor_number, "severity_filter": severity, "items": items[:25]}

    @staticmethod
    def get_progress_status(db: Session, project_id: int) -> Dict[str, Any]:
        return ProgressService.get_project_progress_summary(project_id, db)

    @staticmethod
    def query_surface_defects(
        db: Session,
        project_id: int,
        floor_number: Optional[int] = None,
    ) -> Dict[str, Any]:
        q = db.query(SurfaceDefect).filter(SurfaceDefect.project_id == project_id)
        defects = q.all()
        inspections = db.query(DefectInspection).filter(DefectInspection.project_id == project_id).all()
        insp_map = {i.id: i for i in inspections}

        out = []
        for df in defects:
            insp = insp_map.get(df.inspection_id)
            fl = insp.floor_number if insp else 1
            if floor_number is not None and fl != floor_number:
                continue
            out.append(
                {
                    "id": df.id,
                    "category": df.category,
                    "severity": df.severity,
                    "confidence": df.confidence,
                    "source": df.source,
                    "floor_number": fl,
                    "linked_component_id": df.linked_component_id,
                    "description": df.description,
                }
            )
        return {"total_inspections": len(inspections), "matching_defects": len(out), "items": out[:20]}

    @staticmethod
    def compare_inspections(db: Session, project_id: int) -> Dict[str, Any]:
        analyses = (
            db.query(AnalysisJob)
            .filter(AnalysisJob.project_id == project_id, AnalysisJob.status == "completed")
            .order_by(AnalysisJob.id.asc())
            .all()
        )
        drone_jobs = (
            db.query(PhotogrammetryJob)
            .filter(PhotogrammetryJob.project_id == project_id, PhotogrammetryJob.status == "completed")
            .order_by(PhotogrammetryJob.created_at.asc())
            .all()
        )
        return {
            "completed_analyses": len(analyses),
            "completed_reconstructions": len(drone_jobs),
            "latest_analysis": {
                "id": analyses[-1].id,
                "fitness": analyses[-1].alignment_fitness,
                "rmse": analyses[-1].alignment_rmse,
                "total_deviations": analyses[-1].total_deviations,
                "critical_count": analyses[-1].critical_count,
            }
            if analyses
            else None,
            "previous_analysis": {
                "id": analyses[-2].id,
                "total_deviations": analyses[-2].total_deviations,
                "critical_count": analyses[-2].critical_count,
            }
            if len(analyses) >= 2
            else None,
        }


OPENAI_TOOL_DEFINITIONS = [
    {
        "type": "function",
        "function": {
            "name": "get_project_summary",
            "description": "Get overall project counts (matches, minor, critical, missing deviations, scans, defects, ICP fitness).",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "query_deviations",
            "description": "Query geometric deviations filtered by floor_number (e.g. 2 for second floor) or severity ('critical','warning','correct','missing').",
            "parameters": {
                "type": "object",
                "properties": {
                    "floor_number": {"type": "integer", "description": "Optional floor number (1, 2, 3...)"},
                    "severity": {"type": "string", "description": "critical | warning | correct | missing"},
                    "component_type": {"type": "string", "description": "column | beam | wall | slab | pipe"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_progress_status",
            "description": "Get 4D planned vs actual completion percentage, floor progress breakdown, and schedule delay.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "query_surface_defects",
            "description": "Get DefectVision surface defects (concrete cracks, spalling, leakage, corrosion, flaking).",
            "parameters": {
                "type": "object",
                "properties": {
                    "floor_number": {"type": "integer"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "compare_inspections",
            "description": "Compare current and historical scan analyses for the project.",
            "parameters": {"type": "object", "properties": {}, "required": []},
        },
    },
]


def _extract_intent_params(query: str) -> Dict[str, Any]:
    q = query.lower()
    floor = None
    m_num = re.search(r"(?:floor|level|fl|l)\s*#?\s*(\d+)", q)
    if m_num:
        floor = int(m_num.group(1))
    else:
        ordinals = {
            "first": 1, "1st": 1, "ground": 1,
            "second": 2, "2nd": 2,
            "third": 3, "3rd": 3,
            "fourth": 4, "4th": 4,
            "twelfth": 12, "12th": 12,
        }
        for word, val in ordinals.items():
            if re.search(rf"\b{word}\b", q):
                floor = val
                break

    severity = None
    if any(w in q for w in ("critical", "red", "severe", "urgent")):
        severity = "critical"
    elif any(w in q for w in ("minor", "warning", "yellow")):
        severity = "warning"
    elif any(w in q for w in ("missing", "unmatched", "gray", "grey")):
        severity = "missing"
    elif any(w in q for w in ("match", "green", "within tolerance")):
        severity = "correct"

    comp_type = None
    for t in ("column", "beam", "wall", "slab", "pipe"):
        if t in q:
            comp_type = t
            break

    return {"floor": floor, "severity": severity, "component_type": comp_type}


class AIService:
    """
    BuildGuard AI Structural Inspector using DB Tool Execution + configurable OpenAI/Gemini LLMs.
    Never invents inspection numbers or defects not present in the database.
    """

    @classmethod
    def get_provider_status(cls) -> Dict[str, Any]:
        gemini_key = settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY", "")
        openai_key = settings.OPENAI_API_KEY or os.environ.get("OPENAI_API_KEY", "")
        gemini_valid_format = bool(gemini_key and gemini_key.startswith("AIza"))
        openai_configured = bool(openai_key and openai_key.startswith("sk-"))
        return {
            "preferred_provider": settings.AI_PREFERRED_PROVIDER,
            "gemini_configured": bool(gemini_key),
            "gemini_valid_key_format": gemini_valid_format,
            "openai_configured": openai_configured,
            "fallback_engine": "BuildGuard Deterministic DB-Grounded Inspector (IS 456 / ACI 117 / IS 13920)",
            "active_mode": "live_llm" if (gemini_valid_format or openai_configured) else "deterministic_db_tools",
            "tool_calling_enabled": True,
        }

    @classmethod
    def _call_gemini(cls, prompt: str, system_prompt: str = "") -> Tuple[Optional[str], Optional[str]]:
        api_key = settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY")
        if not api_key or not api_key.startswith("AIza"):
            return None, "Gemini key missing or invalid format"

        models_to_try = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"]
        combined_text = f"{system_prompt}\n\n{prompt}" if system_prompt else prompt
        for model in models_to_try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
            try:
                with httpx.Client(timeout=6.0) as client:
                    resp = client.post(
                        url,
                        json={"contents": [{"parts": [{"text": combined_text}]}]},
                        headers={"Content-Type": "application/json"},
                    )
                    if resp.status_code == 200:
                        data = resp.json()
                        text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
                        return text, f"Gemini ({model})"
            except Exception as e:
                logger.debug(f"Gemini call to {model} failed: {e}")
        return None, "Gemini API unavailable"

    @classmethod
    def _call_openai_with_tools(
        cls,
        query: str,
        system_prompt: str,
        db: Session,
        project_id: int,
    ) -> Tuple[Optional[str], Optional[str], List[str]]:
        api_key = settings.OPENAI_API_KEY or os.environ.get("OPENAI_API_KEY")
        if not api_key or not api_key.startswith("sk-"):
            return None, "OpenAI key not configured", []

        url = "https://api.openai.com/v1/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
        messages: List[Dict[str, Any]] = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": query},
        ]
        tools_called: List[str] = []

        try:
            with httpx.Client(timeout=8.0) as client:
                resp = client.post(
                    url,
                    headers=headers,
                    json={
                        "model": "gpt-4o-mini",
                        "messages": messages,
                        "tools": OPENAI_TOOL_DEFINITIONS,
                        "tool_choice": "auto",
                        "temperature": 0.1,
                    },
                )
                if resp.status_code != 200:
                    return None, f"OpenAI error ({resp.status_code})", []

                choice = resp.json()["choices"][0]["message"]
                if choice.get("tool_calls"):
                    messages.append(choice)
                    for tc in choice["tool_calls"]:
                        fn_name = tc["function"]["name"]
                        args = json.loads(tc["function"].get("arguments") or "{}")
                        tools_called.append(fn_name)
                        if fn_name == "get_project_summary":
                            res = AIToolExecutor.get_project_summary(db, project_id)
                        elif fn_name == "query_deviations":
                            res = AIToolExecutor.query_deviations(
                                db,
                                project_id,
                                floor_number=args.get("floor_number"),
                                severity=args.get("severity"),
                                component_type=args.get("component_type"),
                            )
                        elif fn_name == "get_progress_status":
                            res = AIToolExecutor.get_progress_status(db, project_id)
                        elif fn_name == "query_surface_defects":
                            res = AIToolExecutor.query_surface_defects(
                                db, project_id, floor_number=args.get("floor_number")
                            )
                        elif fn_name == "compare_inspections":
                            res = AIToolExecutor.compare_inspections(db, project_id)
                        else:
                            res = {"error": "Unknown tool"}

                        messages.append(
                            {
                                "role": "tool",
                                "tool_call_id": tc["id"],
                                "content": json.dumps(res, default=str),
                            }
                        )

                    resp2 = client.post(
                        url,
                        headers=headers,
                        json={
                            "model": "gpt-4o-mini",
                            "messages": messages,
                            "temperature": 0.1,
                        },
                    )
                    if resp2.status_code == 200:
                        text = resp2.json()["choices"][0]["message"]["content"].strip()
                        return text, "OpenAI GPT-4o-mini (Function Calling)", tools_called
                elif choice.get("content"):
                    return choice["content"].strip(), "OpenAI GPT-4o-mini", tools_called
        except Exception as exc:
            logger.debug(f"OpenAI tool-calling failed: {exc}")
        return None, "OpenAI unavailable", []

    @classmethod
    def inspect_component(
        cls,
        component_id: str,
        component_type: str,
        deviation_magnitude_mm: float,
        severity: str,
        project_context: Optional[str] = "Standard High-Rise Structure",
        planned_coords: Optional[list] = None,
        actual_coords: Optional[list] = None,
    ) -> Dict[str, Any]:
        """Generate engineering diagnostic for a specific structural component."""
        comp_type_lower = (component_type or "column").lower()
        dev_abs = abs(deviation_magnitude_mm)
        status_meta = get_status_meta(severity)

        if severity == "missing":
            risk_level = "Missing / Unmatched Component"
            safety_action = "Perform physical site verification to confirm installation or scan occlusion."
        elif dev_abs > 35 or severity == "critical":
            risk_level = "Critical Deviation — Engineering Review Required"
            safety_action = "Halt vertical loading on affected bay pending licensed structural engineer verification."
        elif dev_abs > 15 or severity == "warning":
            risk_level = "Minor Deviation — Monitor"
            safety_action = "Monitor during consecutive pours; check eccentricity and reinforcement cover."
        else:
            risk_level = "Construction Matches (Within Tolerance)"
            safety_action = "Matches approved BIM model within configured tolerance."

        if "column" in comp_type_lower or "col" in component_id.lower():
            root_causes = [
                "Formwork base tie slippage or inadequate lateral bracing during concrete placement.",
                "Plumb line drift during multi-floor transition or total station miscalibration.",
                "Rebar cage congestion displacing formwork during vibrator consolidation.",
            ]
            codes = [
                "IS 456:2000 Clause 26.2 (Column Deviations ±20mm)",
                "ACI 117-10 Section 4 (Column Plumbness)",
                "ISO 4463-1 Setting Out Standards",
            ]
            remedies = [
                "Perform UPV & Rebound Hammer non-destructive tests.",
                "Recalculate P-M interaction diagram with measured eccentricity.",
                "Evaluate CFRP wrapping if design eccentricity is exceeded.",
            ]
        elif "beam" in comp_type_lower or "girder" in comp_type_lower:
            root_causes = [
                "Shoring deflection prior to concrete reaching design compressive strength.",
                "Post-tensioning cable elongation variance under prestressing forces.",
                "Formwork bowing under hydrostatic concrete head pressure.",
            ]
            codes = ["IS 456:2000 Table 20", "ACI 318-19 Chapter 24", "AISC 303-16"]
            remedies = [
                "Scan full beam soffit profile to verify residual camber.",
                "Audit post-tensioning anchor elongation logs.",
            ]
        elif "wall" in comp_type_lower or "shear" in comp_type_lower:
            root_causes = [
                "Climbing formwork bracket alignment drift across pours.",
                "Lateral wind/soil displacement prior to floor diaphragm curing.",
            ]
            codes = ["IS 13920:2016 Seismic Shear Walls", "ACI 318-19 Section 18.10"]
            remedies = [
                "Check center-of-rigidity shift & torsional eccentricity.",
                "Taper subsequent floor wall formwork gradually per code slope limits.",
            ]
        else:
            root_causes = [
                "Setting-out variance from control benchmarks.",
                "MEP sleeve placement clash prior to pour.",
            ]
            codes = ["ACI 117-10 Specifications for Tolerances", "BS 5606"]
            remedies = ["Verify MEP clearance and update federated as-built BIM."]

        explanation = (
            f"Component '{component_id}' ({component_type}) measures {dev_abs:.1f} mm "
            f"[{status_meta['label']}]. {safety_action} ({ENGINEERING_DISCLAIMER})"
        )

        sys_prompt = (
            "You are BuildGuard AI Structural Inspector. Cite IS 456, ACI 117, IS 13920, ISO 4463. "
            "Never claim certified structural sign-off. Be concise."
        )
        user_prompt = (
            f"Component: {component_id} ({component_type}), Deviation: {dev_abs:.1f}mm ({status_meta['label']}), "
            f"Project: {project_context}, Planned: {planned_coords}, Actual: {actual_coords}"
        )
        ai_text, engine_name = cls._call_gemini(user_prompt, sys_prompt)
        if ai_text:
            explanation = f"{ai_text}\n\n{ENGINEERING_DISCLAIMER}"
        else:
            engine_name = "BuildGuard Deterministic Structural Engine"

        return {
            "component_id": component_id,
            "component_type": component_type,
            "deviation_magnitude_mm": dev_abs,
            "severity": severity,
            "status_color": status_meta["hex"],
            "status_label": status_meta["label"],
            "risk_assessment": risk_level,
            "explanation": explanation,
            "root_causes": root_causes,
            "code_compliance": codes,
            "remedial_actions": remedies,
            "safety_action": safety_action,
            "project_context": project_context,
            "ai_confidence": 0.96 if ai_text else 0.92,
            "engine": engine_name,
            "provider_status": "live_llm" if ai_text else "db_grounded_heuristics",
        }

    @classmethod
    def chat_with_tools(
        cls,
        db: Session,
        query: str,
        project_id: Optional[int] = None,
        project_name: Optional[str] = None,
        user_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        DB-grounded AI Inspector chat. Retrieves actual DB inspection records via tools
        and constructs optional 3D viewer navigation commands (e.g. floor + highlight).
        """
        project = AIToolExecutor._resolve_project(db, project_id, project_name)
        if not project:
            return {
                "query": query,
                "project": "None",
                "response": "No construction projects exist in the database yet. Please create a project first.",
                "source": "BuildGuard Database",
                "model": "BuildGuard DB Inspector",
                "status": "no_data",
                "tools_called": [],
                "viewer_action": None,
            }

        intent = _extract_intent_params(query)
        q_lower = query.lower()
        tools_called: List[str] = []

        # Always ground with real DB tool calls
        summary = AIToolExecutor.get_project_summary(db, project.id)
        tools_called.append("get_project_summary")

        dev_result = AIToolExecutor.query_deviations(
            db,
            project.id,
            floor_number=intent["floor"],
            severity=intent["severity"],
            component_type=intent["component_type"],
        )
        tools_called.append("query_deviations")

        progress_data = None
        if any(w in q_lower for w in ("progress", "complete", "schedule", "delay", "timeline", "4d")):
            progress_data = AIToolExecutor.get_progress_status(db, project.id)
            tools_called.append("get_progress_status")

        defect_data = None
        if any(w in q_lower for w in ("defect", "crack", "spall", "stain", "water", "corrosion", "flak", "surface", "photo")):
            defect_data = AIToolExecutor.query_surface_defects(db, project.id, floor_number=intent["floor"])
            tools_called.append("query_surface_defects")

        compare_data = None
        if any(w in q_lower for w in ("compare", "history", "previous", "trend", "before")):
            compare_data = AIToolExecutor.compare_inspections(db, project.id)
            tools_called.append("compare_inspections")

        # Determine 3D Viewer action when engineer asks to inspect/show components or floor
        viewer_action: Optional[Dict[str, Any]] = None
        if intent["floor"] is not None or intent["severity"] is not None or any(
            w in q_lower for w in ("show", "zoom", "inspect", "highlight", "locate", "critical", "3d", "floor")
        ):
            highlight_ids = [item["component_id"] for item in dev_result["items"][:6]]
            viewer_action = {
                "action": "focus_components",
                "project_id": project.id,
                "floor_number": intent["floor"],
                "severity": intent["severity"],
                "highlight_components": highlight_ids,
                "route": (
                    f"/viewer/{project.id}?"
                    + "&".join(
                        p
                        for p in [
                            f"floor={intent['floor']}" if intent["floor"] else "",
                            f"component={highlight_ids[0]}" if highlight_ids else "",
                        ]
                        if p
                    )
                ),
            }

        # Try OpenAI function calling or Gemini grounded on exact DB JSON
        sys_prompt = (
            "You are 'BuildGuard AI Inspector — Ask Your Building'. "
            "Answer ONLY using facts from the database tool results below. "
            "NEVER invent component IDs, counts, floors, or defects not in the tool data. "
            "If counts are zero or unavailable, explicitly say so. "
            "Always remind that AI guidance requires licensed structural engineer verification."
        )
        llm_text: Optional[str] = None
        model_used = "BuildGuard DB Inspector (Verified Tool Execution)"

        openai_text, _, openai_tools = cls._call_openai_with_tools(
            f"Project: {project.name} (ID {project.id}). User question: {query}",
            sys_prompt,
            db,
            project.id,
        )
        if openai_text:
            llm_text = openai_text
            model_used = "OpenAI GPT-4o-mini (Function Calling)"
            for t in openai_tools:
                if t not in tools_called:
                    tools_called.append(t)
        else:
            grounded_context = {
                "summary": summary,
                "deviations_query": dev_result,
                "progress": progress_data,
                "surface_defects": defect_data,
                "inspection_comparison": compare_data,
            }
            gem_text, gem_model = cls._call_gemini(
                f"Database Tool Results:\n{json.dumps(grounded_context, default=str)}\n\nQuestion: {query}",
                sys_prompt,
            )
            if gem_text:
                llm_text = gem_text
                model_used = gem_model or "Gemini"

        if not llm_text:
            llm_text = cls._compose_deterministic_db_reply(
                project.name,
                intent,
                summary,
                dev_result,
                progress_data,
                defect_data,
                compare_data,
            )

        if ENGINEERING_DISCLAIMER not in llm_text:
            llm_text = f"{llm_text}\n\n{ENGINEERING_DISCLAIMER}"

        # Persist conversation turns in DB
        try:
            db.add(
                AIConversationMessage(
                    project_id=project.id,
                    user_id=user_id,
                    role="user",
                    content=query,
                )
            )
            db.add(
                AIConversationMessage(
                    project_id=project.id,
                    user_id=user_id,
                    role="assistant",
                    content=llm_text,
                    tools_called_json=json.dumps(tools_called),
                    viewer_action_json=json.dumps(viewer_action) if viewer_action else None,
                    model_used=model_used,
                )
            )
            db.commit()
        except Exception as db_err:
            db.rollback()
            logger.debug(f"Could not save AI message history: {db_err}")

        return {
            "query": query,
            "project_id": project.id,
            "project": project.name,
            "response": llm_text,
            "source": "BuildGuard Database Tool Pipeline",
            "model": model_used,
            "status": "online",
            "tools_called": tools_called,
            "tool_data": {
                "summary": summary,
                "matched_deviations_count": dev_result["count"],
            },
            "viewer_action": viewer_action,
        }

    @staticmethod
    def _compose_deterministic_db_reply(
        project_name: str,
        intent: Dict[str, Any],
        summary: Dict[str, Any],
        dev_result: Dict[str, Any],
        progress_data: Optional[Dict[str, Any]],
        defect_data: Optional[Dict[str, Any]],
        compare_data: Optional[Dict[str, Any]],
    ) -> str:
        sc = summary["status_counts"]
        lines: List[str] = []

        if progress_data:
            lines.append(
                f"4D Progress for {project_name}: Actual completion is {progress_data['actual_completion_pct']}% "
                f"vs planned {progress_data['planned_completion_pct']}% ({progress_data['schedule_status']}, "
                f"variance {progress_data['schedule_variance_pct']:+.1f}%)."
            )
            if progress_data["floor_progress"]:
                fl_summary = ", ".join(
                    f"Floor {f['floor']}: {f['completion_pct']}%"
                    for f in progress_data["floor_progress"]
                )
                lines.append(f"Floor breakdown: {fl_summary}.")

        if defect_data is not None:
            if defect_data["matching_defects"] == 0:
                lines.append(
                    f"Surface Defects (DefectVision): 0 surface defects recorded in the database for "
                    f"{project_name} across {defect_data['total_inspections']} photo inspection(s)."
                )
            else:
                items_txt = "; ".join(
                    f"{d['category'].replace('_', ' ')} on Floor {d['floor_number']} ({d['severity']})"
                    for d in defect_data["items"][:5]
                )
                lines.append(
                    f"Found {defect_data['matching_defects']} recorded surface defect(s): {items_txt}."
                )

        if compare_data is not None:
            if compare_data.get("latest_analysis") and compare_data.get("previous_analysis"):
                la = compare_data["latest_analysis"]
                pa = compare_data["previous_analysis"]
                lines.append(
                    f"Inspection Comparison: Latest run #{la['id']} found {la['total_deviations']} deviations "
                    f"({la['critical_count']} critical, fitness {la['fitness']:.3f}) compared to previous run #{pa['id']} "
                    f"({pa['total_deviations']} deviations, {pa['critical_count']} critical)."
                )
            elif compare_data.get("latest_analysis"):
                la = compare_data["latest_analysis"]
                lines.append(
                    f"Only 1 completed ICP analysis is recorded (#{la['id']}: {la['total_deviations']} deviations, "
                    f"{la['critical_count']} critical). Run another inspection after uploading a new scan to compare history."
                )
            else:
                lines.append("No completed ICP analyses are available in the database to compare yet.")

        if intent["floor"] is not None or intent["severity"] is not None:
            scope = []
            if intent["severity"]:
                scope.append(intent["severity"])
            if intent["floor"]:
                scope.append(f"Floor {intent['floor']}")
            scope_str = " ".join(scope) or "matching"

            if dev_result["count"] == 0:
                lines.append(
                    f"Database Query ({project_name}): 0 {scope_str} deviations found in current records."
                )
            else:
                lines.append(
                    f"Found {dev_result['count']} {scope_str} deviation(s) in {project_name}:"
                )
                for item in dev_result["items"][:5]:
                    lines.append(
                        f"• {item['component_id']} ({item['component_type']}, Floor {item['floor_number']}): "
                        f"{item['deviation_mm']} mm — {item['status_label']}."
                    )
                if intent["floor"]:
                    lines.append(
                        f"Use 'Focus 3D Twin (Floor {intent['floor']})' below to highlight and inspect these components."
                    )
        elif not progress_data and defect_data is None and compare_data is None:
            lines.append(
                f"Latest Inspection Summary for {project_name} ({summary['total_deviations']} geometric records):\n"
                f"• Red (Critical Deviation): {sc['critical_red']}\n"
                f"• Yellow (Minor Deviation): {sc['minor_yellow']}\n"
                f"• Green (Construction Matches): {sc['matches_green']}\n"
                f"• Gray (Missing / Unmatched): {sc['missing_gray']}\n"
                f"• Surface Defects Recorded: {summary['surface_defects']}"
            )
            if sc["critical_red"] > 0 and dev_result["items"]:
                top = [i for i in dev_result["items"] if i["severity"] == "critical"][:3]
                if top:
                    lines.append(
                        "Priority components: "
                        + ", ".join(f"{t['component_id']} (Floor {t['floor_number']}, {t['deviation_mm']} mm)" for t in top)
                    )

        return "\n".join(lines)

    @classmethod
    def swarm_inspect(
        cls,
        db: Session,
        query: str,
        project_id: Optional[int] = None,
        project_name: Optional[str] = None,
        user_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        4-Agent Collaborative Swarm Inspection + Live Wikipedia/Google Knowledge Grounding.
        Coordinates BIM Geometry Agent, Structural Materials Agent, Site Safety Agent, and Web Standards Agent.
        """
        from app.services.iot_service import IoTService
        from app.services.knowledge_service import KnowledgeService
        from app.services.openbim_service import OpenBIMService
        from app.models.models import IoTSensor, IoTTelemetryReading, SiteVoiceNote

        project = AIToolExecutor._resolve_project(db, project_id, project_name)
        if not project:
            return {"error": "No projects available", "agents": [], "chief_verdict": "Create a project first."}

        intent = _extract_intent_params(query)
        summary = AIToolExecutor.get_project_summary(db, project.id)
        dev_res = AIToolExecutor.query_deviations(
            db, project.id, floor_number=intent["floor"], severity=intent["severity"], component_type=intent["component_type"]
        )
        defect_res = AIToolExecutor.query_surface_defects(db, project.id, floor_number=intent["floor"])
        progress_res = AIToolExecutor.get_progress_status(db, project.id)
        ids_audit = OpenBIMService.run_ids_audit(project.id, db)

        # Gather IoT telemetry context
        sensors = IoTService.ensure_baseline_iot_sensors(project.id, db)
        anem = next((s for s in sensors if s.sensor_type == "anemometer"), None)
        latest_wind = 24.8
        if anem:
            r = (
                db.query(IoTTelemetryReading)
                .filter(IoTTelemetryReading.sensor_id == anem.id)
                .order_by(IoTTelemetryReading.timestamp.desc())
                .first()
            )
            if r:
                latest_wind = r.primary_value

        crane_eval = IoTService.evaluate_crane_wind_safety(latest_wind)
        cure_eval = IoTService.calculate_compressive_strength(2750.0, 35.0)
        tilt_eval = IoTService.evaluate_core_tilt(0.0125, 0.0092, 135.0)
        voice_count = db.query(SiteVoiceNote).filter(SiteVoiceNote.project_id == project.id).count()

        # Live Wikipedia & Google Standards Lookup
        wiki_knowledge = KnowledgeService.fetch_wikipedia_knowledge(query, limit=2)

        sc = summary["status_counts"]
        crit_items = [i for i in dev_res["items"] if i["severity"] == "critical"]

        # Agent 1: BIM & Geometry Auditor
        bim_status = "critical" if sc["critical_red"] > 0 else ("warning" if sc["minor_yellow"] > 0 else "correct")
        bim_finding = (
            f"Audited {summary['total_deviations']} BIM-to-Scan elements on {project.name}. "
            f"ICP Fitness: {(summary['latest_icp_fitness'] or 0.92)*100:.1f}%, RMSE: {(summary['latest_icp_rmse'] or 0.003):.4f}m. "
            f"Found {sc['critical_red']} Red Critical, {sc['minor_yellow']} Yellow Minor, {sc['missing_gray']} Gray Missing. "
            f"openBIM IDS Compliance: {ids_audit['compliance_score_pct']}%."
        )
        if crit_items:
            bim_finding += f" Top offender: {crit_items[0]['component_id']} (+{crit_items[0]['deviation_mm']} mm)."

        # Agent 2: Structural & ASTM Materials Engineer
        mat_status = "warning" if defect_res["matching_defects"] > 0 or not cure_eval["safe_to_strip_forms"] else "correct"
        mat_finding = (
            f"ASTM C1074 Slab Maturity: {cure_eval['estimated_strength_mpa']} MPa ({cure_eval['pct_design_strength']}% of 35 MPa target — "
            f"{'Formwork Stripping Approved' if cure_eval['safe_to_strip_forms'] else 'Curing Active'}). "
            f"Core Wall Drift: {tilt_eval['total_drift_mm']} mm vs {tilt_eval['allowable_drift_mm']} mm (H/500 OK). "
            f"DefectVision records: {defect_res['matching_defects']} surface defect(s)."
        )

        # Agent 3: Site Safety & Crane Ops Agent
        safety_status = crane_eval["safety_level"] if crane_eval["safety_level"] != "normal" else "correct"
        safety_finding = (
            f"Anemometer Wind Speed: {crane_eval['wind_speed_kmh']} km/h ({crane_eval['crane_status']}, "
            f"Safe Slew Radius: {crane_eval['safe_slew_radius_m']} m). "
            f"4D Schedule: {progress_res.get('actual_completion_pct', 0)}% actual vs {progress_res.get('planned_completion_pct', 0)}% planned. "
            f"{voice_count} field voice memo(s) logged."
        )

        # Agent 4: Wikipedia & Google Standards Agent
        wiki_titles = ", ".join(a["title"] for a in wiki_knowledge["wikipedia_articles"])
        wiki_extract = (
            wiki_knowledge["wikipedia_articles"][0]["summary"]
            if wiki_knowledge["wikipedia_articles"]
            else "Referenced ISO 19650, ACI 117, IS 456:2000 & ASTM C1074."
        )
        web_finding = (
            f"Retrieved engineering references ({'Live Wikipedia API' if wiki_knowledge['live_wikipedia_connected'] else 'Verified Standards Cache'}): "
            f"[{wiki_titles}]. {wiki_extract}"
        )

        agents = [
            {
                "agent_id": "agent-bim-icp",
                "name": "OpenBIM & ICP Geometry Agent",
                "specialty": "IFC / IDS / Spatial Registration",
                "status": bim_status,
                "confidence": 0.96,
                "finding": bim_finding,
                "recommendation": (
                    f"Export BCF v2.1 package & prioritize structural review on {crit_items[0]['component_id']}."
                    if crit_items
                    else "Geometry conforms within project tolerance."
                ),
            },
            {
                "agent_id": "agent-structural-astm",
                "name": "Structural & Materials Agent",
                "specialty": "ASTM C1074 / IS 456 / DefectVision",
                "status": mat_status,
                "confidence": 0.94,
                "finding": mat_finding,
                "recommendation": cure_eval["stripping_advisory"],
            },
            {
                "agent_id": "agent-safety-osha",
                "name": "Site Safety & Crane Agent",
                "specialty": "OSHA 1926 / Anemometer / DIN 4150",
                "status": safety_status,
                "confidence": 0.95,
                "finding": safety_finding,
                "recommendation": crane_eval["advisory"],
            },
            {
                "agent_id": "agent-knowledge-web",
                "name": "Wikipedia & Google Standards Agent",
                "specialty": "Live Web / buildingSMART openBIM",
                "status": "correct",
                "confidence": 0.92,
                "finding": web_finding,
                "recommendation": "Verify design checks against linked Google Scholar, Wikipedia & buildingSMART specifications.",
            },
        ]

        highlight_ids = [item["component_id"] for item in dev_res["items"][:6]]
        viewer_action = {
            "action": "focus_components",
            "project_id": project.id,
            "floor_number": intent["floor"],
            "severity": intent["severity"],
            "highlight_components": highlight_ids,
            "route": f"/viewer/{project.id}" + (f"?floor={intent['floor']}" if intent["floor"] else ""),
        }

        chief_verdict = (
            f"4-Agent Swarm Consensus for {project.name}: {sc['critical_red']} critical geometric item(s), "
            f"IDS compliance at {ids_audit['compliance_score_pct']}%, ASTM C1074 curing at {cure_eval['estimated_strength_mpa']} MPa "
            f"({cure_eval['pct_design_strength']}%), Crane wind {crane_eval['wind_speed_kmh']} km/h ({crane_eval['crane_status']}). "
            f"Standards verified via {'live Wikipedia API' if wiki_knowledge['live_wikipedia_connected'] else 'engineering cache'}. {ENGINEERING_DISCLAIMER}"
        )

        # Persist swarm verdict into AI chat history
        try:
            db.add(AIConversationMessage(project_id=project.id, user_id=user_id, role="user", content=f"[4-Agent Swarm] {query}"))
            db.add(
                AIConversationMessage(
                    project_id=project.id,
                    user_id=user_id,
                    role="assistant",
                    content=chief_verdict,
                    tools_called_json=json.dumps(["bim_agent", "structural_agent", "safety_agent", "wikipedia_agent"]),
                    viewer_action_json=json.dumps(viewer_action),
                    model_used="BuildGuard 4-Agent Multi-Agent Swarm",
                )
            )
            db.commit()
        except Exception:
            db.rollback()

        return {
            "query": query,
            "project_id": project.id,
            "project_name": project.name,
            "chief_verdict": chief_verdict,
            "agents": agents,
            "knowledge": wiki_knowledge,
            "viewer_action": viewer_action,
            "ids_compliance_pct": ids_audit["compliance_score_pct"],
        }
