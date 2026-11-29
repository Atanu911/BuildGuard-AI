"""
BuildGuard AI - External BIM Ecosystem Integrations Service
Supports:
- Autodesk Platform Services (APS) OAuth2 & Model Derivative status
- Speckle Server & SDK (specklepy) stream listing & model metadata sync
"""

from __future__ import annotations

import os
from typing import Any, Dict, List, Optional
import requests

from app.config import settings

try:
    from specklepy.api.client import SpeckleClient
except ImportError:
    SpeckleClient = None  # type: ignore[assignment]


class BIMIntegrationsService:

    @staticmethod
    def get_aps_status() -> Dict[str, Any]:
        cid = (settings.APS_CLIENT_ID or os.environ.get("APS_CLIENT_ID", "")).strip()
        csec = (settings.APS_CLIENT_SECRET or os.environ.get("APS_CLIENT_SECRET", "")).strip()
        configured = bool(cid and csec)
        return {
            "provider": "Autodesk Platform Services (APS)",
            "configured": configured,
            "client_id_masked": f"{cid[:4]}...{cid[-4:]}" if len(cid) > 8 else ("****" if cid else ""),
            "callback_url": settings.APS_CALLBACK_URL,
            "docs_url": "https://aps.autodesk.com/",
            "setup_instructions": (
                "Create an Autodesk developer app at aps.autodesk.com and set APS_CLIENT_ID & APS_CLIENT_SECRET in backend/.env or Settings."
                if not configured
                else "APS Client ID & Secret configured. Ready for 2-legged OAuth2 Model Derivative calls."
            ),
        }

    @staticmethod
    def test_aps_token() -> Dict[str, Any]:
        cid = (settings.APS_CLIENT_ID or os.environ.get("APS_CLIENT_ID", "")).strip()
        csec = (settings.APS_CLIENT_SECRET or os.environ.get("APS_CLIENT_SECRET", "")).strip()
        if not cid or not csec:
            return {
                "authenticated": False,
                "error": "APS_CLIENT_ID and APS_CLIENT_SECRET are not configured.",
            }
        resp = requests.post(
            "https://developer.api.autodesk.com/authentication/v2/token",
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            data={
                "client_id": cid,
                "client_secret": csec,
                "grant_type": "client_credentials",
                "scope": "data:read data:write bucket:read bucket:create viewables:read",
            },
            timeout=15,
        )
        if resp.status_code != 200:
            return {"authenticated": False, "status_code": resp.status_code, "error": resp.text[:300]}
        data = resp.json()
        return {
            "authenticated": True,
            "token_type": data.get("token_type"),
            "expires_in": data.get("expires_in"),
            "scope": data.get("scope"),
        }

    @staticmethod
    def get_speckle_status() -> Dict[str, Any]:
        server = (settings.SPECKLE_SERVER_URL or os.environ.get("SPECKLE_SERVER_URL", "https://app.speckle.systems")).strip()
        token = (settings.SPECKLE_TOKEN or os.environ.get("SPECKLE_TOKEN", "")).strip()
        return {
            "provider": "Speckle BIM",
            "sdk_installed": SpeckleClient is not None,
            "server_url": server,
            "configured": bool(token),
            "token_masked": f"{token[:4]}...{token[-4:]}" if len(token) > 8 else ("****" if token else ""),
            "docs_url": "https://speckle.guide/dev/",
            "setup_instructions": (
                "Generate a Personal Access Token in your Speckle server profile and set SPECKLE_SERVER_URL & SPECKLE_TOKEN in backend/.env or Settings."
                if not token
                else "Speckle token configured and specklepy SDK active."
            ),
        }

    @staticmethod
    def list_speckle_streams(limit: int = 10) -> Dict[str, Any]:
        server = (settings.SPECKLE_SERVER_URL or os.environ.get("SPECKLE_SERVER_URL", "https://app.speckle.systems")).strip()
        token = (settings.SPECKLE_TOKEN or os.environ.get("SPECKLE_TOKEN", "")).strip()
        if SpeckleClient is None:
            return {"connected": False, "streams": [], "error": "specklepy SDK is not installed."}
        if not token:
            return {"connected": False, "streams": [], "error": "SPECKLE_TOKEN is not configured."}
        try:
            host = server.replace("https://", "").replace("http://", "").rstrip("/")
            client = SpeckleClient(host=host, use_ssl=not server.startswith("http://"))
            client.authenticate_with_token(token)
            streams = client.stream.list(stream_limit=limit)
            return {
                "connected": True,
                "server_url": server,
                "streams": [
                    {
                        "id": s.id,
                        "name": s.name,
                        "description": getattr(s, "description", "") or "",
                        "updated_at": str(getattr(s, "updatedAt", "")),
                    }
                    for s in (streams or [])
                ],
            }
        except Exception as exc:
            return {"connected": False, "streams": [], "error": str(exc)}
