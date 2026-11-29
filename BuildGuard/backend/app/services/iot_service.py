"""
BuildGuard AI - IoT Structural Health & Real-Time Site Engineering Service
Implements:
- ASTM C1074 Concrete Maturity & In-Place Compressive Strength Estimation (Nurse-Saul)
- Tower Crane Wind Safety & Exclusion Radius Evaluation
- Core Wall Inclinometer Tilt & Plumbness Monitoring
- Vibration (PPV) against DIN 4150 Structural Limits
- Site Voice Inspection Note Parsing & Severity Classification
"""

import json
import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.models import (
    IoTSensor,
    IoTTelemetryReading,
    Project,
    SiteVoiceNote,
    User,
)


def _utcnow():
    return datetime.now(timezone.utc)


class IoTService:

    @staticmethod
    def calculate_astm_c1074_maturity(temperatures_c: List[float], interval_hours: float = 1.0, datum_temp: float = -10.0) -> float:
        """
        Nurse-Saul Temperature-Time Factor (TTF) formula:
        M = sum( (T_i - T_0) * delta_t )
        where datum_temp T_0 is typically -10°C for Portland cement.
        """
        if not temperatures_c:
            return 0.0
        ttf = sum(max(0.0, temp - datum_temp) * interval_hours for temp in temperatures_c)
        return round(ttf, 1)

    @staticmethod
    def calculate_compressive_strength(ttf_degree_hours: float, design_strength_mpa: float = 35.0) -> Dict[str, Any]:
        """
        Logarithmic strength-maturity model:
        f'c = a + b * log10(M)
        Calibrated for standard C35/45 high-performance structural concrete mix.
        """
        if ttf_degree_hours <= 10.0:
            current_strength = 0.5
        else:
            # Empirical calibration: at 72 hours (~2800 °C-hrs), strength ~28.5 MPa (81%)
            a = -16.2
            b = 13.0
            log_m = math.log10(max(1.0, ttf_degree_hours))
            current_strength = max(0.5, a + b * log_m)
            current_strength = min(current_strength, design_strength_mpa * 1.15)

        current_strength = round(current_strength, 2)
        pct_reached = round((current_strength / design_strength_mpa) * 100.0, 1)
        safe_to_strip = pct_reached >= 75.0

        if safe_to_strip:
            stripping_advisory = "APPROVED: In-place compressive strength exceeds 75% target. Safe to strip slab formwork and post-tension."
            status = "normal"
        elif pct_reached >= 50.0:
            stripping_advisory = "IN PROGRESS: Hydration accelerating. Reshore only; full formwork stripping prohibited until 75% threshold."
            status = "warning"
        else:
            stripping_advisory = "CRITICAL CAUTION: Green concrete active curing phase. Thermal blanket insulation required."
            status = "critical"

        return {
            "ttf_degree_hours": ttf_degree_hours,
            "design_strength_mpa": design_strength_mpa,
            "estimated_strength_mpa": current_strength,
            "pct_design_strength": pct_reached,
            "safe_to_strip_forms": safe_to_strip,
            "stripping_advisory": stripping_advisory,
            "status": status,
        }

    @staticmethod
    def evaluate_crane_wind_safety(wind_speed_kmh: float) -> Dict[str, Any]:
        """
        Real-world Tower Crane site safety operational limits:
        - <= 35 km/h: Normal lifting ops allowed
        - 35 - 54 km/h: Caution, suspend facade panels & tandem lifts
        - > 54 km/h (15 m/s): Mandatory crane shutdown, hook hoisted, free weathervane mode
        """
        if wind_speed_kmh <= 35.0:
            return {
                "wind_speed_kmh": round(wind_speed_kmh, 1),
                "safety_level": "normal",
                "crane_status": "LIFTING_ACTIVE",
                "safe_slew_radius_m": 55.0,
                "advisory": "Normal wind conditions. Tower Crane 1 fully operational for all rigging and bucket pours.",
                "color_hex": "#22C55E",
            }
        elif wind_speed_kmh <= 54.0:
            return {
                "wind_speed_kmh": round(wind_speed_kmh, 1),
                "safety_level": "warning",
                "crane_status": "RESTRICTED_OPS",
                "safe_slew_radius_m": 35.0,
                "advisory": "CAUTION: Wind gusts 35-54 km/h. Slew speed throttled. Large surface panel lifts suspended.",
                "color_hex": "#FACC15",
            }
        else:
            return {
                "wind_speed_kmh": round(wind_speed_kmh, 1),
                "safety_level": "critical",
                "crane_status": "MANDATORY_WEATHERVANE_SHUTDOWN",
                "safe_slew_radius_m": 0.0,
                "advisory": "CRITICAL EMERGENCY: Wind exceeds 54 km/h limit! Cease all lifts immediately, hoist trolley to minimum radius, and release slew brake to free weathervane.",
                "color_hex": "#EF4444",
            }

    @staticmethod
    def evaluate_core_tilt(tilt_x_deg: float, tilt_y_deg: float, building_height_m: float = 135.0) -> Dict[str, Any]:
        """
        Evaluate structural plumbness and lateral drift against H/500 serviceability limit.
        """
        total_tilt_deg = math.sqrt(tilt_x_deg**2 + tilt_y_deg**2)
        total_drift_mm = building_height_m * math.sin(math.radians(total_tilt_deg)) * 1000.0
        allowable_drift_mm = (building_height_m / 500.0) * 1000.0  # e.g. 270 mm for 135m tower

        drift_ratio = total_drift_mm / allowable_drift_mm if allowable_drift_mm > 0 else 0.0

        if drift_ratio < 0.5:
            status = "normal"
            color_hex = "#22C55E"
            advisory = f"Core shear wall plumbness within tight allowable tolerance (drift {total_drift_mm:.1f}mm vs {allowable_drift_mm:.0f}mm limit)."
        elif drift_ratio < 0.8:
            status = "warning"
            color_hex = "#FACC15"
            advisory = f"Core wall lateral drift ({total_drift_mm:.1f}mm) approaching 80% of serviceability limit. Verify foundation settlement."
        else:
            status = "critical"
            color_hex = "#EF4444"
            advisory = f"CRITICAL: Lateral drift ({total_drift_mm:.1f}mm) exceeds safety margin! Structural engineering review required."

        return {
            "tilt_x_deg": round(tilt_x_deg, 4),
            "tilt_y_deg": round(tilt_y_deg, 4),
            "resultant_tilt_deg": round(total_tilt_deg, 4),
            "total_drift_mm": round(total_drift_mm, 1),
            "allowable_drift_mm": round(allowable_drift_mm, 1),
            "drift_percentage": round(drift_ratio * 100.0, 1),
            "status": status,
            "color_hex": color_hex,
            "advisory": advisory,
        }

    @staticmethod
    def analyze_site_voice_note(transcript: str) -> Dict[str, Any]:
        """
        NLP heuristic analysis of site inspector's spoken memo:
        identifies severity, target floor, component, and summary.
        """
        text_lower = transcript.lower()

        # Severity detection
        if any(w in text_lower for w in ["critical", "emergency", "severe", "collapse", "failure", "danger", "exceeds limit", "crack wide"]):
            severity = "critical"
        elif any(w in text_lower for w in ["warning", "deviation", "honeycomb", "spall", "caution", "misaligned", "shift", "rebar exposed"]):
            severity = "warning"
        elif any(w in text_lower for w in ["verified", "pass", "good", "approved", "correct", "matches"]):
            severity = "correct"
        else:
            severity = "info"

        # Floor detection
        floor_number = 1
        for f in range(1, 10):
            if f"floor {f}" in text_lower or f"level {f}" in text_lower or f"l{f}" in text_lower:
                floor_number = f
                break

        # Component detection
        component_id = None
        for comp in ["column", "beam", "slab", "wall", "rebar", "girder", "formwork", "crane"]:
            if comp in text_lower:
                component_id = f"{comp.upper()}-L{floor_number}"
                break

        summary = f"Field Inspection Note [Floor {floor_number}]: {transcript[:120]}..."

        return {
            "severity": severity,
            "floor_number": floor_number,
            "component_id": component_id,
            "ai_summary": summary,
        }

    @classmethod
    def ensure_baseline_iot_sensors(cls, project_id: int, db: Session) -> List[IoTSensor]:
        """
        Ensures a project has realistic site IoT sensors and historical 24h telemetry readings.
        """
        sensors = db.query(IoTSensor).filter(IoTSensor.project_id == project_id).all()
        if sensors:
            return sensors

        now = _utcnow()
        proj = db.query(Project).filter(Project.id == project_id).first()
        is_itc = proj and "itc" in proj.name.lower()

        baseline_configs = [
            {
                "sensor_code": "SEN-CURE-L4-CORE",
                "sensor_type": "concrete_maturity",
                "name": "Level 4 Slab Curing Sensor (ASTM C1074)",
                "location_desc": "Core shear wall pour 4, Gridline C-4",
                "floor_number": 4,
                "pos_x": 0.0,
                "pos_y": 14.0,
                "pos_z": 0.0,
                "target_value": 35.0,  # 35 MPa target
                "warning_threshold": 26.25,  # 75% stripping limit
                "critical_threshold": 17.5,   # 50% threshold
                "status": "normal",
            },
            {
                "sensor_code": "TILT-CORE-SHEAR",
                "sensor_type": "tiltmeter",
                "name": "Central Shear Core Bi-Axial Inclinometer",
                "location_desc": "Main elevator shear core wall, Level 4",
                "floor_number": 4,
                "pos_x": -2.0,
                "pos_y": 14.0,
                "pos_z": 4.0,
                "target_value": 0.0,
                "warning_threshold": 0.035,  # degrees
                "critical_threshold": 0.055, # degrees
                "status": "normal",
            },
            {
                "sensor_code": "WIND-TOWER-CRANE-01",
                "sensor_type": "anemometer",
                "name": "North Tower Crane High-Altitude Anemometer",
                "location_desc": "Crane Jib Mast Head at +145m elevation",
                "floor_number": 5,
                "pos_x": 12.0,
                "pos_y": 18.0,
                "pos_z": -8.0,
                "target_value": 0.0,
                "warning_threshold": 35.0,  # km/h caution
                "critical_threshold": 54.0, # km/h shutdown
                "status": "normal",
            },
            {
                "sensor_code": "VIB-FOUND-GRID-A",
                "sensor_type": "vibration",
                "name": "Alluvial Pile Cap Tri-Axial Accelerometer (DIN 4150)",
                "location_desc": "Foundation basement raft slab, Grid A-1",
                "floor_number": 1,
                "pos_x": -6.0,
                "pos_y": 0.0,
                "pos_z": -4.0,
                "target_value": 0.0,
                "warning_threshold": 5.0,  # mm/s Peak Particle Velocity
                "critical_threshold": 10.0, # mm/s DIN 4150 damage limit
                "status": "normal",
            },
            {
                "sensor_code": "CRACK-L2-TRANSFER",
                "sensor_type": "crack_displacement",
                "name": "LVDT Micro-Displacement Crack Transducer",
                "location_desc": "Level 2 Ballroom Transfer Girder junction",
                "floor_number": 2,
                "pos_x": 6.0,
                "pos_y": 7.0,
                "pos_z": 0.0,
                "target_value": 0.0,
                "warning_threshold": 0.20,  # mm width
                "critical_threshold": 0.40, # mm width (IS 456 max permissible)
                "status": "warning" if is_itc else "normal",
            },
        ]

        created_sensors = []
        for cfg in baseline_configs:
            sensor = IoTSensor(
                project_id=project_id,
                sensor_code=cfg["sensor_code"],
                sensor_type=cfg["sensor_type"],
                name=cfg["name"],
                location_desc=cfg["location_desc"],
                floor_number=cfg["floor_number"],
                pos_x=cfg["pos_x"],
                pos_y=cfg["pos_y"],
                pos_z=cfg["pos_z"],
                target_value=cfg["target_value"],
                warning_threshold=cfg["warning_threshold"],
                critical_threshold=cfg["critical_threshold"],
                battery_level=96.4,
                status=cfg["status"],
                installed_at=now - timedelta(days=30),
                last_reading_at=now,
            )
            db.add(sensor)
            db.flush()
            created_sensors.append(sensor)

            # Generate 24 hourly readings for realistic time-series curves
            for hour_offset in range(24, -1, -1):
                read_time = now - timedelta(hours=hour_offset)
                time_norm = (24 - hour_offset) / 24.0

                if cfg["sensor_type"] == "concrete_maturity":
                    # Hydration heat curve (starts at 24°C, peaks at 42°C, settles to 31°C)
                    core_temp = 28.0 + 12.0 * math.sin(time_norm * math.pi) + (hash(str(read_time)) % 5) * 0.2
                    accumulated_ttf = 2100.0 + (time_norm * 650.0)
                    strength_info = cls.calculate_compressive_strength(accumulated_ttf, 35.0)
                    primary_val = strength_info["estimated_strength_mpa"]
                    sec_val = round(core_temp, 1)
                    raw_data = json.dumps({"ttf": accumulated_ttf, "core_temp_c": sec_val, "safe_to_strip": strength_info["safe_to_strip_forms"]})
                    alert = strength_info["status"]

                elif cfg["sensor_type"] == "anemometer":
                    # Wind speed with realistic gust oscillations
                    wind_speed = 22.0 + 10.0 * math.sin(time_norm * 4.0) + (hash(str(read_time)) % 7) * 1.1
                    if is_itc and hour_offset < 4:
                        wind_speed += 8.0  # simulate afternoon wind spike
                    crane_eval = cls.evaluate_crane_wind_safety(wind_speed)
                    primary_val = crane_eval["wind_speed_kmh"]
                    sec_val = round(32.0 + 4.0 * math.cos(time_norm * 2.0), 1)  # ambient temp
                    raw_data = json.dumps(crane_eval)
                    alert = crane_eval["safety_level"]

                elif cfg["sensor_type"] == "tiltmeter":
                    tilt_x = 0.012 + 0.005 * math.sin(time_norm * 2.0)
                    tilt_y = 0.008 + 0.004 * math.cos(time_norm * 2.0)
                    tilt_eval = cls.evaluate_core_tilt(tilt_x, tilt_y, 135.0)
                    primary_val = tilt_eval["resultant_tilt_deg"]
                    sec_val = tilt_eval["total_drift_mm"]
                    raw_data = json.dumps(tilt_eval)
                    alert = tilt_eval["status"]

                elif cfg["sensor_type"] == "vibration":
                    # PPV in mm/s from nearby foundation compaction
                    ppv = 1.2 + 0.8 * math.sin(time_norm * 5.0) + (hash(str(read_time)) % 4) * 0.2
                    primary_val = round(ppv, 2)
                    sec_val = 0.024  # rms acceleration in g
                    raw_data = json.dumps({"ppv_mm_s": primary_val, "standard": "DIN 4150-3 Limit: 10.0 mm/s"})
                    alert = "normal" if ppv < 5.0 else "warning"

                elif cfg["sensor_type"] == "crack_displacement":
                    crack_width = 0.16 + (0.07 if is_itc else 0.01) + 0.02 * math.sin(time_norm)
                    primary_val = round(crack_width, 3)
                    sec_val = 0.002  # expansion rate mm/day
                    raw_data = json.dumps({"crack_width_mm": primary_val, "is_456_limit_mm": 0.30})
                    alert = "warning" if primary_val > 0.20 else "normal"

                db.add(IoTTelemetryReading(
                    sensor_id=sensor.id,
                    timestamp=read_time,
                    primary_value=primary_val,
                    secondary_value=sec_val,
                    raw_data_json=raw_data,
                    alert_level=alert,
                ))

        # Also add 2 sample field voice inspection notes
        if not db.query(SiteVoiceNote).filter(SiteVoiceNote.project_id == project_id).first():
            db.add_all([
                SiteVoiceNote(
                    project_id=project_id,
                    floor_number=4,
                    component_id="SLAB-L4-CORE",
                    transcript="Inspector Dave: Level 4 core slab curing test completed at 72 hours. Nurse-Saul maturity calculation shows 28.4 MPa, surpassing 75% design strength requirement. Formwork stripping and rebar post-tensioning cleared.",
                    ai_summary="Level 4 core slab maturity reached 28.4 MPa (81% target). Formwork stripping approved.",
                    detected_severity="correct",
                    pos_x=0.0,
                    pos_y=14.0,
                    pos_z=0.0,
                    audio_duration_seconds=14.2,
                    created_at=now - timedelta(hours=2),
                ),
                SiteVoiceNote(
                    project_id=project_id,
                    floor_number=2,
                    component_id="COL-L2-B4",
                    transcript="Site Superintendent Mehta: Inspection around Column COL-L2-B4 on Level 2 shows laser alignment deviation of approximately 39.8mm to the east. Recommend shoring review before proceeding with upper deck pours.",
                    ai_summary="Column COL-L2-B4 +39.8mm east positional shift flagged on Level 2.",
                    detected_severity="critical",
                    pos_x=6.0,
                    pos_y=7.0,
                    pos_z=0.0,
                    audio_duration_seconds=18.5,
                    created_at=now - timedelta(hours=5),
                ),
            ])

        db.commit()
        return created_sensors
