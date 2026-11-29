from fastapi.testclient import TestClient
from app.main import app, seed_demo_data
from app.database import init_db

init_db()
seed_demo_data()
client = TestClient(app)


def _auth_headers():
    res = client.post(
        "/api/auth/login",
        json={"email": "admin@buildguard.ai", "password": "BuildGuard2024!"},
    )
    assert res.status_code == 200
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_urban_routes_require_auth():
    assert client.get("/api/urban/sites").status_code in (401, 403)
    assert client.get("/api/urban/capabilities").status_code in (401, 403)


def test_urban_capabilities():
    headers = _auth_headers()
    res = client.get("/api/urban/capabilities", headers=headers)
    assert res.status_code == 200
    data = res.json()
    assert "apis" in data
    assert data["apis"]["geocoding"] is True
    assert data["apis"]["coordinates"] is True


def test_urban_sites_crud_and_dossier():
    headers = _auth_headers()
    payload = {
        "name": "Test Plaza Building",
        "address": "Plaza de Santa Ana, Madrid",
        "lat": 40.4149,
        "lng": -3.7008,
        "footprint_json": '{"id":"osm-way-1","coordinates":[[[-3.701,40.414],[-3.700,40.414],[-3.700,40.415],[-3.701,40.415],[-3.701,40.414]]],"properties":{"floors":4,"area_m2":320}}',
        "roof_type": "flat",
        "floor_height_m": 3.0,
        "building_type": "commercial",
        "source_tags": "OSM,MapTiler",
    }
    create_res = client.post("/api/urban/sites", json=payload, headers=headers)
    assert create_res.status_code == 201
    created = create_res.json()
    site_id = created["id"]
    assert created["name"] == "Test Plaza Building"

    list_res = client.get("/api/urban/sites", headers=headers)
    assert list_res.status_code == 200
    assert any(s["id"] == site_id for s in list_res.json())

    dossier_res = client.get(f"/api/urban/sites/{site_id}/dossier.json", headers=headers)
    assert dossier_res.status_code == 200
    assert "disclaimer" in dossier_res.json()

    pdf_res = client.get(f"/api/urban/sites/{site_id}/dossier", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content[:4] == b"%PDF"

    del_res = client.delete(f"/api/urban/sites/{site_id}", headers=headers)
    assert del_res.status_code == 204


def test_urban_solar_interior_evacuation():
    headers = _auth_headers()

    solar_res = client.get("/api/urban/solar?lat=40.4&lon=-3.7", headers=headers)
    assert solar_res.status_code == 200
    assert solar_res.json()["irradiance_kwh_m2_yr"] > 1000

    int_res = client.post(
        "/api/urban/interior",
        json={"floors": 2, "building_w": 18, "building_d": 12, "seed": 42},
        headers=headers,
    )
    assert int_res.status_code == 200
    layouts = int_res.json()["layouts"]
    assert len(layouts) == 2
    assert any(r["type"] == "stairs" for r in layouts[0]["rooms"])

    evac_res = client.post(
        "/api/urban/evacuation",
        json={"occupants": 100, "exits": [{"x": 0, "y": 5, "floor": 0}], "building_w": 20, "building_d": 15, "floors": 3},
        headers=headers,
    )
    assert evac_res.status_code == 200
    assert evac_res.json()["time_seconds"] > 0
