from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    BigInteger,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.database import Base


def _utcnow():
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# User
# ---------------------------------------------------------------------------
class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(255), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(50), default="engineer")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=_utcnow)

    # relationships
    projects = relationship("Project", back_populates="owner")
    notifications = relationship("Notification", back_populates="user")
    reports = relationship("InspectionReport", back_populates="generated_by")
    activity_logs = relationship("ActivityLog", back_populates="user")


# ---------------------------------------------------------------------------
# Project
# ---------------------------------------------------------------------------
class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    location = Column(String(255), nullable=True)
    client_name = Column(String(255), nullable=True)
    building_type = Column(String(100), nullable=True)
    num_floors = Column(Integer, nullable=True)
    construction_stage = Column(String(100), nullable=True)
    card_image_url = Column(String(512), nullable=True)
    architecture_meta_json = Column(Text, nullable=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    # relationships
    owner = relationship("User", back_populates="projects")
    bim_models = relationship("BIMModel", back_populates="project", cascade="all, delete-orphan")
    scans = relationship("PointCloudScan", back_populates="project", cascade="all, delete-orphan")
    analyses = relationship("AnalysisJob", back_populates="project", cascade="all, delete-orphan")
    deviations = relationship("Deviation", back_populates="project", cascade="all, delete-orphan")
    reports = relationship("InspectionReport", back_populates="project", cascade="all, delete-orphan")
    activity_logs = relationship("ActivityLog", back_populates="project")
    photogrammetry_jobs = relationship("PhotogrammetryJob", back_populates="project", cascade="all, delete-orphan")
    schedules = relationship("ConstructionSchedule", back_populates="project", cascade="all, delete-orphan")
    progress_snapshots = relationship("ProgressSnapshot", back_populates="project", cascade="all, delete-orphan")
    defect_inspections = relationship("DefectInspection", back_populates="project", cascade="all, delete-orphan")
    surface_defects = relationship("SurfaceDefect", back_populates="project", cascade="all, delete-orphan")
    iot_sensors = relationship("IoTSensor", back_populates="project", cascade="all, delete-orphan")
    voice_notes = relationship("SiteVoiceNote", back_populates="project", cascade="all, delete-orphan")
    audit_ledger_blocks = relationship("AuditLedgerBlock", back_populates="project", cascade="all, delete-orphan")


# ---------------------------------------------------------------------------
# BIMModel
# ---------------------------------------------------------------------------
class BIMModel(Base):
    __tablename__ = "bim_models"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    filename = Column(String(500), nullable=False)
    original_filename = Column(String(500), nullable=False)
    file_size = Column(BigInteger, default=0)
    file_format = Column(String(50), nullable=True)
    num_elements = Column(Integer, default=0)
    num_structural = Column(Integer, default=0)
    processing_status = Column(String(50), default="pending")
    element_data = Column(Text, nullable=True)  # JSON string
    upload_timestamp = Column(DateTime, default=_utcnow)
    checksum_sha256 = Column(String(64), nullable=True, index=True)
    processing_duration_sec = Column(Float, nullable=True)
    schema_version = Column(String(50), nullable=True)
    coordinate_system = Column(Text, nullable=True)
    bounds_json = Column(Text, nullable=True)
    statistics_json = Column(Text, nullable=True)
    warnings_json = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)
    geometry_glb_path = Column(String(500), nullable=True)
    version_number = Column(Integer, default=1)
    source_provider = Column(String(50), default="upload")
    uploaded_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    # relationships
    project = relationship("Project", back_populates="bim_models")
    analyses = relationship("AnalysisJob", back_populates="bim_model")
    upload_jobs = relationship("BIMUploadJob", back_populates="bim_model", cascade="all, delete-orphan")
    elements = relationship("BIMElement", back_populates="bim_model", cascade="all, delete-orphan")
    clashes = relationship("BIMClashReport", back_populates="bim_model", cascade="all, delete-orphan")
    processing_logs = relationship("BIMProcessingLog", back_populates="bim_model", cascade="all, delete-orphan")
    ar_sessions = relationship("ARAlignmentSession", back_populates="bim_model", cascade="all, delete-orphan")


class BIMUploadJob(Base):
    __tablename__ = "bim_upload_jobs"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False, index=True)
    bim_model_id = Column(Integer, ForeignKey("bim_models.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    status = Column(String(50), default="queued")  # queued | validating | extracting | classifying | building_geometry | completed | failed | cancelled
    progress_pct = Column(Integer, default=0)
    stage_message = Column(String(255), default="Queued for processing")
    error_message = Column(Text, nullable=True)
    warnings_json = Column(Text, nullable=True)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_utcnow)

    bim_model = relationship("BIMModel", back_populates="upload_jobs")


class BIMElement(Base):
    __tablename__ = "bim_elements"

    id = Column(Integer, primary_key=True, index=True)
    bim_model_id = Column(Integer, ForeignKey("bim_models.id"), nullable=False, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False, index=True)
    global_id = Column(String(128), nullable=False, index=True)
    ifc_type = Column(String(128), nullable=False, index=True)
    name = Column(String(255), nullable=True)
    description = Column(Text, nullable=True)
    category = Column(String(50), nullable=False, index=True)  # Structural | Electrical | Plumbing | HVAC | Architectural | Unclassified
    sub_category = Column(String(100), nullable=True)
    storey_name = Column(String(128), nullable=True)
    material_name = Column(String(255), nullable=True)
    dimensions_json = Column(Text, nullable=True)
    placement_json = Column(Text, nullable=True)
    bbox_json = Column(Text, nullable=True)
    properties_json = Column(Text, nullable=True)
    geometry_ref = Column(String(255), nullable=True)
    verification_status = Column(String(50), default="planned")  # planned | as_built | sensor_verified | unverified

    bim_model = relationship("BIMModel", back_populates="elements")


class BIMSpatialRelationship(Base):
    __tablename__ = "bim_spatial_relationships"

    id = Column(Integer, primary_key=True, index=True)
    bim_model_id = Column(Integer, ForeignKey("bim_models.id"), nullable=False, index=True)
    source_element_id = Column(Integer, ForeignKey("bim_elements.id"), nullable=False)
    target_element_id = Column(Integer, ForeignKey("bim_elements.id"), nullable=True)
    relationship_type = Column(String(64), nullable=False)  # contained_in | connected_to | intersects | adjacent_to
    target_label = Column(String(255), nullable=True)
    details_json = Column(Text, nullable=True)


class BIMProcessingLog(Base):
    __tablename__ = "bim_processing_logs"

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("bim_upload_jobs.id"), nullable=True, index=True)
    bim_model_id = Column(Integer, ForeignKey("bim_models.id"), nullable=False, index=True)
    level = Column(String(32), default="info")  # info | warning | error
    stage = Column(String(64), default="pipeline")
    message = Column(Text, nullable=False)
    created_at = Column(DateTime, default=_utcnow)

    bim_model = relationship("BIMModel", back_populates="processing_logs")


class BIMClashReport(Base):
    __tablename__ = "bim_clash_reports"

    id = Column(Integer, primary_key=True, index=True)
    bim_model_id = Column(Integer, ForeignKey("bim_models.id"), nullable=False, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False, index=True)
    element_a_id = Column(Integer, ForeignKey("bim_elements.id"), nullable=False)
    element_b_id = Column(Integer, ForeignKey("bim_elements.id"), nullable=False)
    element_a_global_id = Column(String(128), nullable=False)
    element_b_global_id = Column(String(128), nullable=False)
    clash_pair_type = Column(String(100), nullable=False)
    intersection_volume_m3 = Column(Float, default=0.0)
    overlap_mm = Column(Float, default=0.0)
    location_json = Column(Text, nullable=True)
    classification = Column(String(64), default="geometric_intersection")  # geometric_intersection | confirmed_conflict
    severity = Column(String(32), default="warning")
    description = Column(Text, nullable=False)
    created_at = Column(DateTime, default=_utcnow)

    bim_model = relationship("BIMModel", back_populates="clashes")


class ARAlignmentSession(Base):
    __tablename__ = "ar_alignment_sessions"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False, index=True)
    bim_model_id = Column(Integer, ForeignKey("bim_models.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    device_platform = Column(String(50), default="webxr")  # webxr | arcore | arkit | camera_fallback
    anchor_matrix_json = Column(Text, nullable=True)
    offset_xyz_json = Column(Text, nullable=True)
    rotation_deg = Column(Float, default=0.0)
    scale_factor = Column(Float, default=1.0)
    visible_categories_json = Column(Text, nullable=True)
    transparency = Column(Float, default=0.65)
    alignment_status = Column(String(50), default="calibrated")
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    bim_model = relationship("BIMModel", back_populates="ar_sessions")


# ---------------------------------------------------------------------------
# PointCloudScan
# ---------------------------------------------------------------------------
class PointCloudScan(Base):
    __tablename__ = "point_cloud_scans"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    filename = Column(String(500), nullable=False)
    original_filename = Column(String(500), nullable=False)
    file_size = Column(BigInteger, default=0)
    file_format = Column(String(50), nullable=True)
    original_point_count = Column(BigInteger, default=0)
    processed_point_count = Column(BigInteger, default=0)
    bounding_box = Column(Text, nullable=True)  # JSON string
    processing_status = Column(String(50), default="pending")
    processing_duration = Column(Float, nullable=True)
    scan_date = Column(DateTime, nullable=True)
    upload_timestamp = Column(DateTime, default=_utcnow)
    source_type = Column(String(50), default="lidar")
    inspection_date = Column(DateTime, nullable=True)
    floor_label = Column(String(50), nullable=True)

    # relationships
    project = relationship("Project", back_populates="scans")
    analyses = relationship("AnalysisJob", back_populates="scan")


# ---------------------------------------------------------------------------
# AnalysisJob
# ---------------------------------------------------------------------------
class AnalysisJob(Base):
    __tablename__ = "analysis_jobs"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    bim_model_id = Column(Integer, ForeignKey("bim_models.id"), nullable=True)
    scan_id = Column(Integer, ForeignKey("point_cloud_scans.id"), nullable=True)
    status = Column(String(50), default="pending")
    alignment_fitness = Column(Float, nullable=True)
    alignment_rmse = Column(Float, nullable=True)
    transformation_matrix = Column(Text, nullable=True)
    total_deviations = Column(Integer, default=0)
    critical_count = Column(Integer, default=0)
    warning_count = Column(Integer, default=0)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)

    # relationships
    project = relationship("Project", back_populates="analyses")
    bim_model = relationship("BIMModel", back_populates="analyses")
    scan = relationship("PointCloudScan", back_populates="analyses")
    deviations = relationship("Deviation", back_populates="analysis", cascade="all, delete-orphan")
    reports = relationship("InspectionReport", back_populates="analysis")


# ---------------------------------------------------------------------------
# Deviation
# ---------------------------------------------------------------------------
class Deviation(Base):
    __tablename__ = "deviations"

    id = Column(Integer, primary_key=True, index=True)
    analysis_id = Column(Integer, ForeignKey("analysis_jobs.id"), nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    component_id = Column(String(255), nullable=False)
    component_type = Column(String(100), nullable=False)
    severity = Column(String(50), nullable=False)
    deviation_type = Column(String(100), nullable=False)
    planned_x = Column(Float, nullable=True)
    planned_y = Column(Float, nullable=True)
    planned_z = Column(Float, nullable=True)
    actual_x = Column(Float, nullable=True)
    actual_y = Column(Float, nullable=True)
    actual_z = Column(Float, nullable=True)
    deviation_magnitude = Column(Float, nullable=False)
    planned_dimensions = Column(Text, nullable=True)
    actual_dimensions = Column(Text, nullable=True)
    description = Column(Text, nullable=False)
    confidence = Column(Float, default=0.0)
    inspection_status = Column(String(50), default="pending")
    floor_number = Column(Integer, default=1)

    # relationships
    analysis = relationship("AnalysisJob", back_populates="deviations")
    project = relationship("Project", back_populates="deviations")


# ---------------------------------------------------------------------------
# InspectionReport
# ---------------------------------------------------------------------------
class InspectionReport(Base):
    __tablename__ = "inspection_reports"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    analysis_id = Column(Integer, ForeignKey("analysis_jobs.id"), nullable=True)
    report_type = Column(String(100), nullable=False)
    filename = Column(String(500), nullable=False)
    file_size = Column(BigInteger, default=0)
    generated_at = Column(DateTime, default=_utcnow)
    generated_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    # relationships
    project = relationship("Project", back_populates="reports")
    analysis = relationship("AnalysisJob", back_populates="reports")
    generated_by = relationship("User", back_populates="reports")


# ---------------------------------------------------------------------------
# Notification
# ---------------------------------------------------------------------------
class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    notification_type = Column(String(50), nullable=False)
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, default=_utcnow)

    # relationships
    user = relationship("User", back_populates="notifications")


# ---------------------------------------------------------------------------
# ActivityLog
# ---------------------------------------------------------------------------
class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    action = Column(String(255), nullable=False)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime, default=_utcnow)

    # relationships
    project = relationship("Project", back_populates="activity_logs")
    user = relationship("User", back_populates="activity_logs")


# ---------------------------------------------------------------------------
# PhotogrammetryJob (Smart Scan Mobile & DroneVision Aerial)
# ---------------------------------------------------------------------------
class PhotogrammetryJob(Base):
    __tablename__ = "photogrammetry_jobs"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    source_mode = Column(String(50), default="mobile")  # 'mobile' | 'drone'
    title = Column(String(255), nullable=False)
    media_type = Column(String(50), default="images")  # 'images' | 'video'
    status = Column(String(50), default="uploaded")  # 'uploaded' | 'extracting_frames' | 'matching_features' | 'reconstructing' | 'completed' | 'failed'
    engine_used = Column(String(100), nullable=True)  # 'colmap' | 'opencv_sfm' | 'external_bridge'
    input_files_json = Column(Text, nullable=True)
    frame_count = Column(Integer, default=0)
    keypoint_matches = Column(Integer, default=0)
    reconstructed_ply_path = Column(String(500), nullable=True)
    point_count = Column(Integer, default=0)
    linked_scan_id = Column(Integer, ForeignKey("point_cloud_scans.id"), nullable=True)
    linked_analysis_id = Column(Integer, ForeignKey("analysis_jobs.id"), nullable=True)
    floor_label = Column(String(100), nullable=True)
    inspection_date = Column(DateTime, default=_utcnow)
    error_message = Column(Text, nullable=True)
    camera_poses_json = Column(Text, nullable=True)
    metrics_json = Column(Text, nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=_utcnow)
    completed_at = Column(DateTime, nullable=True)

    project = relationship("Project", back_populates="photogrammetry_jobs")


# ---------------------------------------------------------------------------
# ConstructionSchedule (Planned 4D BIM Schedule)
# ---------------------------------------------------------------------------
class ConstructionSchedule(Base):
    __tablename__ = "construction_schedules"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    phase_name = Column(String(255), nullable=False)
    floor_number = Column(Integer, default=1)
    planned_date = Column(DateTime, nullable=False)
    planned_completion_pct = Column(Float, default=0.0)
    planned_components_count = Column(Integer, default=0)
    planned_volume_m3 = Column(Float, default=0.0)
    created_at = Column(DateTime, default=_utcnow)

    project = relationship("Project", back_populates="schedules")


# ---------------------------------------------------------------------------
# ProgressSnapshot (4D TimeTravel Actual Inspection Milestones)
# ---------------------------------------------------------------------------
class ProgressSnapshot(Base):
    __tablename__ = "progress_snapshots"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    inspection_date = Column(DateTime, nullable=False)
    title = Column(String(255), nullable=False)
    scan_id = Column(Integer, ForeignKey("point_cloud_scans.id"), nullable=True)
    analysis_id = Column(Integer, ForeignKey("analysis_jobs.id"), nullable=True)
    completed_components = Column(Integer, default=0)
    total_components = Column(Integer, default=0)
    matched_count = Column(Integer, default=0)
    minor_deviation_count = Column(Integer, default=0)
    critical_deviation_count = Column(Integer, default=0)
    missing_count = Column(Integer, default=0)
    actual_completion_pct = Column(Float, default=0.0)
    planned_completion_pct = Column(Float, default=0.0)
    schedule_variance_pct = Column(Float, default=0.0)
    floor_breakdown_json = Column(Text, nullable=True)
    component_states_json = Column(Text, nullable=True)
    is_sample_baseline = Column(Boolean, default=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=_utcnow)

    project = relationship("Project", back_populates="progress_snapshots")


# ---------------------------------------------------------------------------
# DefectInspection & SurfaceDefect (DefectVision Surface CV Inspection)
# ---------------------------------------------------------------------------
class DefectInspection(Base):
    __tablename__ = "defect_inspections"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    title = Column(String(255), nullable=False)
    image_filename = Column(String(500), nullable=False)
    image_path = Column(String(500), nullable=False)
    annotated_image_path = Column(String(500), nullable=True)
    floor_number = Column(Integer, default=1)
    location_label = Column(String(255), nullable=True)
    camera_position_json = Column(Text, nullable=True)
    linked_component_id = Column(String(255), nullable=True)
    inspection_date = Column(DateTime, default=_utcnow)
    model_engine = Column(String(100), default="yolo_pending_training")
    model_status = Column(String(50), default="pending_training")  # 'ready' | 'pending_training' | 'annotated'
    image_width = Column(Integer, default=0)
    image_height = Column(Integer, default=0)
    defect_count = Column(Integer, default=0)
    avg_confidence = Column(Float, nullable=True)
    notes = Column(Text, nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=_utcnow)

    project = relationship("Project", back_populates="defect_inspections")
    defects = relationship("SurfaceDefect", back_populates="inspection", cascade="all, delete-orphan")


class SurfaceDefect(Base):
    __tablename__ = "surface_defects"

    id = Column(Integer, primary_key=True, index=True)
    inspection_id = Column(Integer, ForeignKey("defect_inspections.id"), nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    category = Column(String(100), nullable=False)
    severity = Column(String(50), default="warning")
    confidence = Column(Float, nullable=True)
    bbox_x = Column(Float, default=0.0)
    bbox_y = Column(Float, default=0.0)
    bbox_w = Column(Float, default=0.1)
    bbox_h = Column(Float, default=0.1)
    source = Column(String(50), default="engineer_annotation")  # 'yolo_model' | 'engineer_annotation'
    linked_component_id = Column(String(255), nullable=True)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime, default=_utcnow)

    inspection = relationship("DefectInspection", back_populates="defects")
    project = relationship("Project", back_populates="surface_defects")


# ---------------------------------------------------------------------------
# AIConversationMessage (Persistent BuildGuard AI Inspector History)
# ---------------------------------------------------------------------------
class AIConversationMessage(Base):
    __tablename__ = "ai_conversation_messages"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    role = Column(String(50), nullable=False)  # 'user' | 'assistant'
    content = Column(Text, nullable=False)
    tools_called_json = Column(Text, nullable=True)
    viewer_action_json = Column(Text, nullable=True)
    model_used = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=_utcnow)


# ---------------------------------------------------------------------------
# IoT Sensor & Structural Health Telemetry Models (ASTM C1074 & Site Safety)
# ---------------------------------------------------------------------------
class IoTSensor(Base):
    __tablename__ = "iot_sensors"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    sensor_code = Column(String(100), index=True, nullable=False)
    sensor_type = Column(String(100), nullable=False)  # 'concrete_maturity', 'tiltmeter', 'anemometer', 'vibration', 'crack_displacement'
    name = Column(String(255), nullable=False)
    location_desc = Column(String(255), nullable=False)
    floor_number = Column(Integer, default=1)
    pos_x = Column(Float, default=0.0)
    pos_y = Column(Float, default=0.0)
    pos_z = Column(Float, default=0.0)
    target_value = Column(Float, nullable=True)         # e.g. 35.0 MPa design strength
    warning_threshold = Column(Float, nullable=True)    # e.g. 35 km/h wind or 0.03 deg tilt
    critical_threshold = Column(Float, nullable=True)   # e.g. 54 km/h wind or 0.05 deg tilt
    battery_level = Column(Float, default=98.5)
    status = Column(String(50), default="normal")       # 'normal', 'warning', 'critical', 'offline'
    installed_at = Column(DateTime, default=_utcnow)
    last_reading_at = Column(DateTime, default=_utcnow)

    project = relationship("Project", back_populates="iot_sensors")
    readings = relationship("IoTTelemetryReading", back_populates="sensor", cascade="all, delete-orphan")


class IoTTelemetryReading(Base):
    __tablename__ = "iot_telemetry_readings"

    id = Column(Integer, primary_key=True, index=True)
    sensor_id = Column(Integer, ForeignKey("iot_sensors.id"), nullable=False)
    timestamp = Column(DateTime, default=_utcnow, index=True)
    primary_value = Column(Float, nullable=False)       # e.g. MPa, km/h, tilt_degrees, mm/s
    secondary_value = Column(Float, nullable=True)      # e.g. core temp °C, humidity %, acceleration
    raw_data_json = Column(Text, nullable=True)
    alert_level = Column(String(50), default="normal")  # 'normal', 'warning', 'critical'

    sensor = relationship("IoTSensor", back_populates="readings")


class SiteVoiceNote(Base):
    __tablename__ = "site_voice_notes"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    floor_number = Column(Integer, default=1)
    component_id = Column(String(255), nullable=True)
    transcript = Column(Text, nullable=False)
    ai_summary = Column(Text, nullable=True)
    detected_severity = Column(String(50), default="info")  # 'correct', 'warning', 'critical', 'info'
    pos_x = Column(Float, default=0.0)
    pos_y = Column(Float, default=0.0)
    pos_z = Column(Float, default=0.0)
    audio_duration_seconds = Column(Float, default=0.0)
    created_at = Column(DateTime, default=_utcnow)

    project = relationship("Project", back_populates="voice_notes")


# ---------------------------------------------------------------------------
# Cryptographic BIM & Inspection Audit Ledger (Inspired by OBBi openBIM)
# ---------------------------------------------------------------------------
class AuditLedgerBlock(Base):
    __tablename__ = "audit_ledger_blocks"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False, index=True)
    block_index = Column(Integer, nullable=False)
    event_type = Column(String(100), nullable=False)  # 'GENESIS' | 'BIM_IFC_REGISTERED' | 'ICP_ANALYSIS' | 'MATURITY_APPROVED' | 'BCF_EXPORTED'
    actor = Column(String(255), nullable=False)
    summary = Column(Text, nullable=False)
    payload_json = Column(Text, nullable=False)
    payload_hash = Column(String(64), nullable=False)
    prev_hash = Column(String(64), nullable=False)
    block_hash = Column(String(64), nullable=False, index=True)
    timestamp_iso = Column(String(64), nullable=False)
    created_at = Column(DateTime, default=_utcnow)

    project = relationship("Project", back_populates="audit_ledger_blocks")
