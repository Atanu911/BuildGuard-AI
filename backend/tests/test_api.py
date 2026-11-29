from fastapi.testclient import TestClient
from app.main import app, seed_demo_data
from app.database import init_db

init_db()
seed_demo_data()
client = TestClient(app)


def test_health_check():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "healthy"}


def test_admin_login():
    response = client.post(
        "/api/auth/login",
        json={"email": "admin@buildguard.ai", "password": "BuildGuard2024!"}
    )
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"


def test_dashboard_stats_requires_auth():
    response = client.get("/api/dashboard/statistics")
    assert response.status_code == 401


def test_authenticated_flow():
    # Login
    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@buildguard.ai", "password": "BuildGuard2024!"}
    )
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Me
    me_res = client.get("/api/auth/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "admin@buildguard.ai"

    # Dashboard Stats
    stats_res = client.get("/api/dashboard/statistics", headers=headers)
    assert stats_res.status_code == 200
    stats = stats_res.json()
    assert stats["total_projects"] >= 1
    assert stats["total_deviations"] >= 1

    # List Projects
    projects_res = client.get("/api/projects", headers=headers)
    assert projects_res.status_code == 200
    projects = projects_res.json()
    assert len(projects) >= 1
    project_id = projects[0]["id"]

    # Deviations
    devs_res = client.get(f"/api/projects/{project_id}/deviations", headers=headers)
    assert devs_res.status_code == 200
    devs = devs_res.json()
    assert len(devs) >= 1

    # Global Deviations & Search
    all_devs_res = client.get("/api/deviations", headers=headers)
    assert all_devs_res.status_code == 200
    assert len(all_devs_res.json()) >= 1

    # Analyses list
    analyses_res = client.get(f"/api/projects/{project_id}/analyses", headers=headers)
    assert analyses_res.status_code == 200

    # Settings Tolerances GET/PUT
    tol_get = client.get("/api/settings/tolerances", headers=headers)
    assert tol_get.status_code == 200
    tol_put = client.put(
        "/api/settings/tolerances",
        json={"column": 25, "beam": 20, "wall": 30, "slab": 25, "pipe": 15},
        headers=headers,
    )
    assert tol_put.status_code == 200

    # Notifications & AI status
    notif_res = client.get("/api/notifications", headers=headers)
    assert notif_res.status_code == 200
    ai_status_res = client.get("/api/ai/status", headers=headers)
    assert ai_status_res.status_code == 200
    ai_chat_res = client.post(
        "/api/ai/chat",
        json={"query": "Explain ICP alignment", "project_name": "ITC Royal Bengal"},
        headers=headers,
    )
    assert ai_chat_res.status_code == 200
    assert "response" in ai_chat_res.json()

    # PDF Report generation
    rep_res = client.post(
        f"/api/projects/{project_id}/reports",
        json={"report_type": "pdf"},
        headers=headers,
    )
    assert rep_res.status_code == 201

    # Dashboard Advanced Analytics (10 KPIs + 5 charts)
    analytics_res = client.get(f"/api/dashboard/analytics?project_id={project_id}", headers=headers)
    assert analytics_res.status_code == 200
    analytics = analytics_res.json()
    assert "kpis" in analytics and "charts" in analytics
    assert "total_components" in analytics["kpis"]
    assert "floor_wise_results" in analytics["charts"]

    # Smart Scan Capabilities & Drone Capabilities
    scan_caps = client.get("/api/scans/capabilities", headers=headers)
    assert scan_caps.status_code == 200
    assert scan_caps.json()["opencv_sfm_available"] is True
    drone_caps = client.get("/api/drone/capabilities", headers=headers)
    assert drone_caps.status_code == 200
    assert drone_caps.json()["drone_sdk_connected"] is False

    # Single-photo 3D reconstruction upload supported (and cleaned up)
    import cv2
    import numpy as np
    import io
    blank = np.zeros((120, 120, 3), dtype=np.uint8)
    ok_enc, buf = cv2.imencode(".jpg", blank)
    assert ok_enc
    single_res = client.post(
        "/api/scans/upload",
        data={"project_id": str(project_id), "title": "Single Test"},
        files=[("files", ("one.jpg", io.BytesIO(buf.tobytes()), "image/jpeg"))],
        headers=headers,
    )
    assert single_res.status_code == 201
    assert client.delete(f"/api/scans/{single_res.json()['id']}", headers=headers).status_code == 204

    # Real OpenCV Multi-View SfM Photogrammetry unit test on projected synthetic 3D scene
    import os
    import tempfile
    from app.services.photogrammetry_service import PhotogrammetryService
    rng = np.random.default_rng(42)
    pts3d = np.column_stack([
        rng.uniform(-2.0, 2.0, 120),
        rng.uniform(-1.5, 1.5, 120),
        rng.uniform(4.0, 7.0, 120),
    ])
    K = np.array([[600.0, 0, 320.0], [0, 600.0, 240.0], [0, 0, 1.0]])
    with tempfile.TemporaryDirectory() as tmpdir:
        view_paths = []
        for idx, tx in enumerate([-0.35, 0.0, 0.35]):
            img = np.full((480, 640, 3), 210, dtype=np.uint8)
            # Draw deterministic patterned textured markers projecting real 3D points
            R = np.eye(3)
            t = np.array([[tx], [0.0], [0.0]])
            proj = (K @ (R @ pts3d.T + t)).T
            uv = proj[:, :2] / proj[:, 2:3]
            for p_idx, (u, v) in enumerate(uv):
                iu, iv = int(round(u)), int(round(v))
                if 12 <= iu < 628 and 12 <= iv < 468:
                    color = (int((p_idx * 53) % 180), int((p_idx * 97) % 180), int((p_idx * 131) % 180))
                    cv2.circle(img, (iu, iv), 6, color, -1)
                    cv2.rectangle(img, (iu - 4, iv - 4), (iu + 4, iv + 4), (30, 30, 30), 1)
            vp = os.path.join(tmpdir, f"v{idx}.png")
            cv2.imwrite(vp, img)
            view_paths.append(vp)
        out_ply = os.path.join(tmpdir, "out.ply")
        recon = PhotogrammetryService.run_reconstruction(view_paths, tmpdir, out_ply)
        assert recon["point_count"] >= 25
        assert os.path.exists(out_ply)

        # Multi-format reconstructed cloud downloads (.PLY / .OBJ / .PCD)
        from app.database import SessionLocal
        from app.models.models import PhotogrammetryJob
        db_sess = SessionLocal()
        tmp_job = PhotogrammetryJob(
            project_id=project_id,
            source_mode="mobile",
            title="SfM Download Test",
            status="completed",
            reconstructed_ply_path=out_ply,
            point_count=recon["point_count"],
        )
        db_sess.add(tmp_job)
        db_sess.commit()
        db_sess.refresh(tmp_job)
        try:
            r_ply = client.get(f"/api/scans/{tmp_job.id}/download?fmt=ply")
            r_obj = client.get(f"/api/scans/{tmp_job.id}/download?fmt=obj")
            r_pcd = client.get(f"/api/scans/{tmp_job.id}/download?fmt=pcd")
            assert r_ply.status_code == 200
            assert r_obj.status_code == 200 and "v " in r_obj.text
            assert r_pcd.status_code == 200 and b"POINTS" in r_pcd.content
        finally:
            db_sess.delete(tmp_job)
            db_sess.commit()
            db_sess.close()

    # 4D Progress Summary, Timeline, Compare
    prog_sum = client.get(f"/api/progress/{project_id}", headers=headers)
    assert prog_sum.status_code == 200
    prog_tl = client.get(f"/api/progress/timeline/{project_id}", headers=headers)
    assert prog_tl.status_code == 200
    assert len(prog_tl.json()["snapshots"]) >= 2
    prog_cmp = client.get(f"/api/progress/compare/{project_id}", headers=headers)
    assert prog_cmp.status_code == 200

    # AI Inspector DB-grounded query on Floor 2 + history
    ai_f2 = client.post(
        "/api/ai/chat",
        json={"query": "Show me the critical deviations on the second floor", "project_id": project_id},
        headers=headers,
    )
    assert ai_f2.status_code == 200
    assert "tools_called" in ai_f2.json()
    assert ai_f2.json()["viewer_action"]["floor_number"] == 2
    ai_hist = client.get(f"/api/ai/history/{project_id}", headers=headers)
    assert ai_hist.status_code == 200
    assert len(ai_hist.json()) >= 1

    # DefectVision: Model status (honest pending_training if no weights), photo upload, pin, PDF report
    dv_status = client.get("/api/defects/model-status", headers=headers)
    assert dv_status.status_code == 200
    assert dv_status.json()["status"] in ("ready", "pending_training")
    sample_img = np.full((240, 320, 3), 180, dtype=np.uint8)
    cv2.line(sample_img, (40, 40), (220, 180), (40, 40, 40), 3)
    ok_d, buf_d = cv2.imencode(".jpg", sample_img)
    assert ok_d
    dv_up = client.post(
        "/api/defects/upload",
        data={"project_id": str(project_id), "title": "Test Crack Wall", "floor_number": "2"},
        files={"file": ("wall.jpg", io.BytesIO(buf_d.tobytes()), "image/jpeg")},
        headers=headers,
    )
    assert dv_up.status_code == 201
    insp_id = dv_up.json()["id"]
    dv_det = client.post("/api/defects/detect", json={"inspection_id": insp_id}, headers=headers)
    assert dv_det.status_code == 200
    dv_pin = client.post(
        "/api/defects/annotations",
        json={"inspection_id": insp_id, "category": "concrete_crack", "bbox_x": 0.2, "bbox_y": 0.2, "bbox_w": 0.2, "bbox_h": 0.2},
        headers=headers,
    )
    assert dv_pin.status_code == 201
    dv_rep = client.get(f"/api/defects/report/{insp_id}", headers=headers)
    assert dv_rep.status_code == 200
    assert dv_rep.headers["content-type"].startswith("application/pdf")

    # Settings: Integrations status (no raw key leak) & IoT telemetry source metadata
    int_res = client.get("/api/settings/integrations", headers=headers)
    assert int_res.status_code == 200
    int_data = int_res.json()
    assert "api_keys" in int_data and "local_engines" in int_data
    for key_name in ("gemini", "openai", "openweather", "google_maps"):
        assert key_name in int_data["api_keys"]
        assert int_data["api_keys"][key_name]["required"] is False
    assert int_data["local_engines"]["open3d"]["active"] is True
    assert int_data["local_engines"]["wikipedia_rest_api"]["active"] is True

    iot_tel = client.get(f"/api/iot/telemetry/{project_id}", headers=headers)
    assert iot_tel.status_code == 200
    assert "weather_source" in iot_tel.json()["weather"]
