import io
import os
import sys
import time
import zipfile
import ifcopenshell
import ifcopenshell.api
import trimesh

backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from fastapi.testclient import TestClient
from app.database import init_db
from app.main import app

init_db()
client = TestClient(app)


def _auth_headers():
    res = client.post(
        "/api/auth/login",
        json={"email": "admin@buildguard.ai", "password": "BuildGuard2024!"},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _create_box_rep(ifc, context, w: float, d: float, h: float):
    origin = ifc.createIfcAxis2Placement3D(
        ifc.createIfcCartesianPoint((0.0, 0.0, 0.0)),
        ifc.createIfcDirection((0.0, 0.0, 1.0)),
        ifc.createIfcDirection((1.0, 0.0, 0.0)),
    )
    profile = ifc.createIfcRectangleProfileDef("AREA", None, ifc.createIfcAxis2Placement2D(ifc.createIfcCartesianPoint((0.0, 0.0))), w, d)
    solid = ifc.createIfcExtrudedAreaSolid(profile, origin, ifc.createIfcDirection((0.0, 0.0, 1.0)), h)
    return ifc.createIfcShapeRepresentation(context, "Body", "SweptSolid", [solid])


def _place_element(ifc, elem, x: float, y: float, z: float, storey):
    pt = ifc.createIfcCartesianPoint((float(x), float(y), float(z)))
    ax = ifc.createIfcAxis2Placement3D(
        pt,
        ifc.createIfcDirection((0.0, 0.0, 1.0)),
        ifc.createIfcDirection((1.0, 0.0, 0.0)),
    )
    elem.ObjectPlacement = ifc.createIfcLocalPlacement(None, ax)
    ifcopenshell.api.run("spatial.assign_container", ifc, relating_structure=storey, products=[elem])


def _build_real_sample_ifc_bytes(include_extra_pipe: bool = False) -> bytes:
    ifc = ifcopenshell.api.run("project.create_file", version="IFC4")
    proj = ifcopenshell.api.run("root.create_entity", ifc, ifc_class="IfcProject", name="BuildGuard Sample BIM")
    ifcopenshell.api.run("unit.assign_unit", ifc, length={"is_metric": True, "raw": "METRE"})
    ctx = ifcopenshell.api.run("context.add_context", ifc, context_type="Model")
    body_ctx = ifcopenshell.api.run(
        "context.add_context",
        ifc,
        context_type="Model",
        context_identifier="Body",
        target_view="MODEL_VIEW",
        parent=ctx,
    )

    site = ifcopenshell.api.run("root.create_entity", ifc, ifc_class="IfcSite", name="Site A")
    bldg = ifcopenshell.api.run("root.create_entity", ifc, ifc_class="IfcBuilding", name="Tower 1")
    storey1 = ifcopenshell.api.run("root.create_entity", ifc, ifc_class="IfcBuildingStorey", name="Level 1")
    ifcopenshell.api.run("aggregate.assign_object", ifc, relating_object=proj, products=[site])
    ifcopenshell.api.run("aggregate.assign_object", ifc, relating_object=site, products=[bldg])
    ifcopenshell.api.run("aggregate.assign_object", ifc, relating_object=bldg, products=[storey1])

    def add_prod(cls_name, name, w, d, h, x, y, z, mat_name="Concrete"):
        el = ifcopenshell.api.run("root.create_entity", ifc, ifc_class=cls_name, name=name)
        rep = _create_box_rep(ifc, body_ctx, w, d, h)
        el.Representation = ifc.createIfcProductDefinitionShape(None, None, [rep])
        _place_element(ifc, el, x, y, z, storey1)
        mat = ifcopenshell.api.run("material.add_material", ifc, name=mat_name)
        ifcopenshell.api.run("material.assign_material", ifc, products=[el], material=mat)
        return el

    # Structural: Wall, Column, Beam (beam at z=2.5..3.0), Slab
    add_prod("IfcWall", "Core-Wall-W1", 6.0, 0.3, 3.0, 0.0, 0.0, 0.0, "Reinforced Concrete")
    add_prod("IfcColumn", "Col-C1", 0.5, 0.5, 3.0, 4.0, 2.0, 0.0, "M40 Concrete")
    add_prod("IfcBeam", "Transfer-Beam-B1", 6.0, 0.4, 0.5, 0.0, 2.0, 2.5, "Structural Steel")
    add_prod("IfcSlab", "Floor-Slab-S1", 10.0, 8.0, 0.25, 0.0, 0.0, -0.25, "Concrete")

    # Plumbing: Pipe segment intentionally intersecting Transfer-Beam-B1 at (0, 2, 2.6) -> Confirmed Conflict!
    add_prod("IfcPipeSegment", "Cold-Water-Main-P1", 0.2, 4.0, 0.2, 0.0, 2.0, 2.65, "Schedule 40 Steel Pipe")

    # HVAC: Air duct
    add_prod("IfcDuctSegment", "Supply-Duct-D1", 0.5, 4.0, 0.35, -2.0, 1.5, 2.1, "Galvanized Steel")

    # Electrical: Cable tray
    add_prod("IfcCableCarrierSegment", "Main-Tray-E1", 0.3, 4.0, 0.1, 2.0, 1.5, 2.2, "Aluminum Tray")

    # Architectural: Door
    add_prod("IfcDoor", "Entrance-Door-A1", 1.0, 0.15, 2.1, -1.5, 0.0, 0.0, "Timber/Glass")

    # Ambiguous Proxy -> must classify as Unclassified
    add_prod("IfcBuildingElementProxy", "Generic-Object-X1", 0.4, 0.4, 0.4, 3.0, -2.0, 0.0, "Unknown")

    if include_extra_pipe:
        add_prod("IfcPipeSegment", "Riser-Pipe-P2", 0.15, 0.15, 3.0, -3.0, -2.0, 0.0, "Copper")

    return ifc.to_string().encode("utf-8")


def _wait_for_job(headers, job_id: int):
    for _ in range(40):
        r = client.get(f"/api/bim/jobs/{job_id}", headers=headers)
        assert r.status_code == 200, r.text
        j = r.json()
        if j["status"] in ("completed", "failed", "cancelled"):
            return j
        time.sleep(0.25)
    raise AssertionError("BIM processing job timed out")


def test_real_bim_ingestion_pipeline():
    headers = _auth_headers()
    p_res = client.post(
        "/api/projects",
        headers=headers,
        json={"name": "BIM Ingestion Test Tower", "location": "Kolkata", "num_floors": 6},
    )
    assert p_res.status_code == 201, p_res.text
    proj_id = p_res.json()["id"]

    try:
        # 1. Invalid extension rejected
        bad_ext = client.post(
            "/api/bim/upload",
            headers=headers,
            data={"project_id": str(proj_id)},
            files={"file": ("notes.txt", b"hello world", "text/plain")},
        )
        assert bad_ext.status_code == 400

        # 2. Corrupted IFC rejected
        bad_ifc = client.post(
            "/api/bim/upload",
            headers=headers,
            data={"project_id": str(proj_id)},
            files={"file": ("corrupt.ifc", b"NOT AN IFC FILE PAYLOAD", "application/octet-stream")},
        )
        assert bad_ifc.status_code == 400

        # 3. Valid IFC v1 upload & full extraction
        ifc_bytes_v1 = _build_real_sample_ifc_bytes(include_extra_pipe=False)
        up1 = client.post(
            "/api/bim/upload",
            headers=headers,
            data={"project_id": str(proj_id)},
            files={"file": ("sample_v1.ifc", ifc_bytes_v1, "application/octet-stream")},
        )
        assert up1.status_code == 201, up1.text
        m1 = up1.json()
        job1 = _wait_for_job(headers, m1["job_id"])
        assert job1["status"] == "completed", job1

        stats1 = client.get(f"/api/bim/models/{m1['id']}/statistics", headers=headers).json()
        assert stats1["total_elements"] == 9, stats1
        assert stats1["categories"]["Structural"] == 4, stats1
        assert stats1["categories"]["Plumbing"] == 1, stats1
        assert stats1["categories"]["HVAC"] == 1, stats1
        assert stats1["categories"]["Electrical"] == 1, stats1
        assert stats1["categories"]["Architectural"] == 1, stats1
        assert stats1["categories"]["Unclassified"] == 1, stats1
        assert stats1["clashes_detected"] >= 1, stats1

        # Verify GLB geometry generated
        glb1 = client.get(f"/api/bim/models/{m1['id']}/geometry", headers=headers)
        assert glb1.status_code == 200
        assert len(glb1.content) > 500

        # Verify Clashes include confirmed_conflict (Pipe vs Beam)
        clashes = client.get(f"/api/bim/models/{m1['id']}/clashes", headers=headers).json()
        assert any(c["classification"] == "confirmed_conflict" for c in clashes), clashes

        # Verify Exports (json, csv, report, clashes, glb)
        for fmt in ("json", "csv", "report", "clashes", "glb"):
            exp = client.get(f"/api/bim/models/{m1['id']}/export?format={fmt}", headers=headers)
            assert exp.status_code == 200, f"Export {fmt} failed"
            assert len(exp.content) > 50

        # 4. Valid IFCZIP v2 upload + Model Comparison
        ifc_bytes_v2 = _build_real_sample_ifc_bytes(include_extra_pipe=True)
        zbuf = io.BytesIO()
        with zipfile.ZipFile(zbuf, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("sample_v2.ifc", ifc_bytes_v2)
        up2 = client.post(
            "/api/bim/upload",
            headers=headers,
            data={"project_id": str(proj_id)},
            files={"file": ("sample_v2.ifczip", zbuf.getvalue(), "application/zip")},
        )
        assert up2.status_code == 201, up2.text
        m2 = up2.json()
        job2 = _wait_for_job(headers, m2["job_id"])
        assert job2["status"] == "completed", job2

        comp = client.post(
            f"/api/bim/models/{m1['id']}/compare",
            headers=headers,
            json={"target_model_id": m2["id"]},
        )
        assert comp.status_code == 200, comp.text
        assert comp.json()["summary"]["added"] >= 1

        # 5. Valid OBJ upload -> strict Unclassified geometry-only
        obj_text = (
            "o BoxGroup\n"
            "v 0 0 0\nv 2 0 0\nv 2 2 0\nv 0 2 0\n"
            "v 0 0 2\nv 2 0 2\nv 2 2 2\nv 0 2 2\n"
            "f 1 2 3\nf 1 3 4\nf 5 6 7\nf 5 7 8\n"
            "f 1 2 6\nf 1 6 5\nf 2 3 7\nf 2 7 6\n"
            "f 3 4 8\nf 3 8 7\nf 4 1 5\nf 4 5 8\n"
        ).encode("utf-8")
        up_obj = client.post(
            "/api/bim/upload",
            headers=headers,
            data={"project_id": str(proj_id)},
            files={"file": ("geom.obj", obj_text, "text/plain")},
        )
        assert up_obj.status_code == 201, up_obj.text
        m_obj = up_obj.json()
        job_obj = _wait_for_job(headers, m_obj["job_id"])
        assert job_obj["status"] == "completed", job_obj
        st_obj = client.get(f"/api/bim/models/{m_obj['id']}/statistics", headers=headers).json()
        assert st_obj["categories"]["Unclassified"] == st_obj["total_elements"]
        assert st_obj["categories"]["Electrical"] == 0
        assert st_obj["categories"]["Plumbing"] == 0

        # 6. Valid STL upload -> strict Unclassified geometry-only
        box_mesh = trimesh.creation.box(extents=[4.0, 3.0, 2.5])
        stl_bytes = box_mesh.export(file_type="stl")
        up_stl = client.post(
            "/api/bim/upload",
            headers=headers,
            data={"project_id": str(proj_id)},
            files={"file": ("box.stl", stl_bytes, "application/octet-stream")},
        )
        assert up_stl.status_code == 201, up_stl.text
        m_stl = up_stl.json()
        job_stl = _wait_for_job(headers, m_stl["job_id"])
        assert job_stl["status"] == "completed", job_stl
        st_stl = client.get(f"/api/bim/models/{m_stl['id']}/statistics", headers=headers).json()
        assert st_stl["categories"]["Unclassified"] == 1
        assert st_stl["categories"]["Plumbing"] == 0

        # 7. AR Alignment Session + Integrations Status
        ar = client.post(
            "/api/bim/ar/sessions",
            headers=headers,
            json={
                "project_id": proj_id,
                "bim_model_id": m1["id"],
                "device_platform": "webxr",
                "offset_xyz": [0.5, 0.0, -5.0],
                "rotation_deg": 15.0,
                "transparency": 0.7,
            },
        )
        assert ar.status_code == 201, ar.text
        integ = client.get("/api/bim/integrations/status", headers=headers)
        assert integ.status_code == 200
        assert integ.json()["ifcopenshell"]["active"] is True
        assert integ.json()["that_open_engine"]["active"] is True

        print("All real BIM ingestion, classification, 3D GLB, clash, compare, export, AR & integration tests passed!")
    finally:
        client.delete(f"/api/projects/{proj_id}", headers=headers)


if __name__ == "__main__":
    test_real_bim_ingestion_pipeline()
