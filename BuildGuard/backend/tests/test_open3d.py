import os
import sys
import numpy as np

backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from fastapi.testclient import TestClient
from app.main import app
from app.services.alignment_service import AlignmentService

client = TestClient(app)


def _auth_headers():
    res = client.post(
        "/api/auth/login",
        json={"email": "admin@buildguard.ai", "password": "BuildGuard2024!"},
    )
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_open3d_global_fpfh_and_endpoints():
    # 1. Direct Open3D Global FPFH, Fast Global Registration, & Colored ICP tests
    rng = np.random.default_rng(7)
    target = rng.uniform(-5, 5, (150, 3))
    source = target + np.array([0.4, -0.3, 0.2])
    reg = AlignmentService.global_fpfh_registration(source, target, voxel_size=0.35)
    assert reg["method"] == "open3d_fpfh_ransac"

    fgr = AlignmentService.fast_global_registration(source, target, voxel_size=0.35)
    assert fgr["method"] == "open3d_fast_global_registration"

    cols = rng.uniform(0.2, 0.9, (150, 3))
    cicp = AlignmentService.colored_icp(target + np.array([0.05, 0.0, 0.0]), target, cols, cols, max_correspondence_distance=0.5)
    assert cicp["method"] == "open3d_colored_icp"

    headers = _auth_headers()

    # 2. Capabilities endpoint
    st = client.get("/api/open3d/status", headers=headers)
    assert st.status_code == 200
    assert st.json()["available"] is True
    assert "0.20" in st.json()["version"]

    # 3. RANSAC Multi-Plane Segmentation
    pl = client.post("/api/open3d/segment-planes/1", headers=headers, json={"max_planes": 5})
    assert pl.status_code == 200
    assert pl.json()["planes_detected"] >= 2
    assert len(pl.json()["preview"]["points"]) >= 100

    # 4. DBSCAN Structural Clustering
    cl = client.post("/api/open3d/cluster-elements/1", headers=headers, json={"eps": 0.75, "min_points": 15})
    assert cl.status_code == 200
    assert cl.json()["clusters_count"] >= 2

    # 5. Poisson Surface Reconstruction + Mesh Download
    pm = client.post("/api/open3d/reconstruct-mesh/1", headers=headers, json={"depth": 6})
    assert pm.status_code == 200
    assert pm.json()["triangles_count"] > 100
    assert pm.json()["convex_hull_volume_m3"] > 0

    dl = client.get("/api/open3d/mesh/1/download", headers=headers)
    assert dl.status_code == 200
    assert len(dl.content) > 500

    # 6. Cloud-to-BIM Distance Heatmap
    hm = client.post("/api/open3d/distance-heatmap/1", headers=headers, json={})
    assert hm.status_code == 200
    assert hm.json()["metrics_mm"]["chamfer_distance_mm"] >= 0
    assert hm.json()["total_points_compared"] > 100

    # 7. Hidden Point Removal (Visibility & Occlusion Blindspot)
    vis = client.post("/api/open3d/visibility/1", headers=headers, json={"camera_location": [0.0, -18.0, 5.0]})
    assert vis.status_code == 200
    assert 0.0 <= vis.json()["visibility_pct"] <= 100.0

    # 8. Ball-Pivoting Sharp Mesh + Download
    bpa = client.post("/api/open3d/reconstruct-bpa-mesh/1", headers=headers, json={})
    assert bpa.status_code == 200
    assert bpa.json()["triangles_count"] >= 0
    bpa_dl = client.get("/api/open3d/bpa-mesh/1/download", headers=headers)
    assert bpa_dl.status_code == 200

    # 9. Multiway PoseGraph Stitching
    mw = client.post("/api/open3d/multiway-stitch/1", headers=headers, json={})
    assert mw.status_code == 200
    assert mw.json()["pose_graph_nodes"] == 3
    assert mw.json()["pose_graph_edges"] == 3

    # 10. Real-Time Architectural Surface Cloud & PBR GLB Export
    ac = client.get("/api/open3d/architectural-cloud/1", headers=headers)
    assert ac.status_code == 200
    assert ac.json()["point_count"] > 1000

    aglb = client.get("/api/open3d/architectural-glb/1", headers=headers)
    assert aglb.status_code == 200
    assert len(aglb.content) > 2000

    print("All Open3D 0.20 C++ Geometry Lab tests passed!")


if __name__ == "__main__":
    test_open3d_global_fpfh_and_endpoints()
