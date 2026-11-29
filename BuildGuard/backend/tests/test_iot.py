import os
import sys

# Ensure backend root is in python path
backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from fastapi.testclient import TestClient
from app.main import app
from app.services.iot_service import IoTService

client = TestClient(app)


def test_astm_c1074_calculations():
    # 72 hours of curing with average 30°C temperature
    temps = [30.0] * 72
    maturity = IoTService.calculate_astm_c1074_maturity(temps, interval_hours=1.0)
    assert maturity > 2000.0, f"Expected maturity > 2000 °C-hrs, got {maturity}"

    strength_eval = IoTService.calculate_compressive_strength(maturity, design_strength_mpa=35.0)
    assert strength_eval["estimated_strength_mpa"] >= 26.25, "Expected strength to pass stripping threshold"
    assert strength_eval["safe_to_strip_forms"] is True
    assert "APPROVED" in strength_eval["stripping_advisory"]


def test_crane_wind_safety_eval():
    normal = IoTService.evaluate_crane_wind_safety(25.0)
    assert normal["safety_level"] == "normal"
    assert normal["crane_status"] == "LIFTING_ACTIVE"

    caution = IoTService.evaluate_crane_wind_safety(42.0)
    assert caution["safety_level"] == "warning"
    assert caution["crane_status"] == "RESTRICTED_OPS"

    shutdown = IoTService.evaluate_crane_wind_safety(58.0)
    assert shutdown["safety_level"] == "critical"
    assert shutdown["crane_status"] == "MANDATORY_WEATHERVANE_SHUTDOWN"


def test_core_tilt_eval():
    tilt = IoTService.evaluate_core_tilt(0.012, 0.008, 135.0)
    assert tilt["total_drift_mm"] > 0.0
    assert tilt["status"] in ["normal", "warning", "critical"]


def test_iot_api_authenticated():
    # Login as admin
    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@buildguard.ai", "password": "BuildGuard2024!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Test GET sensors
    s_res = client.get("/api/iot/sensors/1", headers=headers)
    assert s_res.status_code == 200
    sensors = s_res.json()
    assert len(sensors) >= 5

    # Test GET live telemetry
    t_res = client.get("/api/iot/telemetry/1", headers=headers)
    assert t_res.status_code == 200
    tel = t_res.json()
    assert "concrete_maturity" in tel
    assert "crane_safety" in tel
    assert "core_tilt" in tel

    # Test voice note creation
    vn_res = client.post(
        "/api/iot/voice-notes",
        headers=headers,
        json={
            "project_id": 1,
            "floor_number": 3,
            "transcript": "Dave inspecting column 4 on level 3. Rebar cover within 25mm tolerance. Approved.",
            "audio_duration_seconds": 12.0,
        },
    )
    assert vn_res.status_code == 200
    assert vn_res.json()["detected_severity"] == "correct"

    print("All IoT tests passed successfully!")


if __name__ == "__main__":
    test_astm_c1074_calculations()
    test_crane_wind_safety_eval()
    test_core_tilt_eval()
    test_iot_api_authenticated()
