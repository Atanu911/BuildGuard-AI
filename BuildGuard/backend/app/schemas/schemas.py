from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict


# ---------------------------------------------------------------------------
# User schemas
# ---------------------------------------------------------------------------
class UserCreate(BaseModel):
    email: str
    full_name: str
    password: str
    role: Optional[str] = "engineer"


class UserLogin(BaseModel):
    email: str
    password: str


class UserResponse(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: Optional[UserResponse] = None


# ---------------------------------------------------------------------------
# Project schemas
# ---------------------------------------------------------------------------
class ProjectCreate(BaseModel):
    name: str
    description: Optional[str] = None
    location: Optional[str] = None
    client_name: Optional[str] = None
    building_type: Optional[str] = None
    num_floors: Optional[int] = None
    construction_stage: Optional[str] = None


class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    location: Optional[str] = None
    client_name: Optional[str] = None
    building_type: Optional[str] = None
    num_floors: Optional[int] = None
    construction_stage: Optional[str] = None


class ProjectResponse(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    location: Optional[str] = None
    client_name: Optional[str] = None
    building_type: Optional[str] = None
    num_floors: Optional[int] = None
    construction_stage: Optional[str] = None
    card_image_url: Optional[str] = None
    architecture_meta: Optional[Dict[str, Any]] = None
    owner_id: int
    created_at: datetime
    updated_at: Optional[datetime] = None
    bim_count: int = 0
    scan_count: int = 0
    deviation_count: int = 0

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# BIMModel schemas
# ---------------------------------------------------------------------------
class BIMModelResponse(BaseModel):
    id: int
    project_id: int
    filename: str
    original_filename: str
    file_size: int
    file_format: Optional[str] = None
    num_elements: int = 0
    num_structural: int = 0
    processing_status: str = "pending"
    element_data: Optional[str] = None
    upload_timestamp: datetime
    checksum_sha256: Optional[str] = None
    processing_duration_sec: Optional[float] = None
    schema_version: Optional[str] = None
    coordinate_system: Optional[str] = None
    bounds_json: Optional[str] = None
    statistics_json: Optional[str] = None
    warnings_json: Optional[str] = None
    error_message: Optional[str] = None
    geometry_glb_path: Optional[str] = None
    version_number: int = 1
    source_provider: Optional[str] = "upload"
    job_id: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


class BIMUploadJobResponse(BaseModel):
    id: int
    project_id: int
    bim_model_id: int
    status: str
    progress_pct: int = 0
    stage_message: Optional[str] = None
    error_message: Optional[str] = None
    warnings_json: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BIMElementResponse(BaseModel):
    id: int
    bim_model_id: int
    project_id: int
    global_id: str
    ifc_type: str
    name: Optional[str] = None
    description: Optional[str] = None
    category: str
    sub_category: Optional[str] = None
    storey_name: Optional[str] = None
    material_name: Optional[str] = None
    dimensions_json: Optional[str] = None
    placement_json: Optional[str] = None
    bbox_json: Optional[str] = None
    properties_json: Optional[str] = None
    geometry_ref: Optional[str] = None
    verification_status: str = "planned"

    model_config = ConfigDict(from_attributes=True)


class BIMClashReportResponse(BaseModel):
    id: int
    bim_model_id: int
    project_id: int
    element_a_id: int
    element_b_id: int
    element_a_global_id: str
    element_b_global_id: str
    clash_pair_type: str
    intersection_volume_m3: float = 0.0
    overlap_mm: float = 0.0
    location_json: Optional[str] = None
    classification: str = "geometric_intersection"
    severity: str = "warning"
    description: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BIMCompareRequest(BaseModel):
    target_model_id: int


class ARAlignmentSessionCreate(BaseModel):
    project_id: int
    bim_model_id: int
    device_platform: str = "webxr"
    anchor_matrix: Optional[List[float]] = None
    offset_xyz: Optional[List[float]] = None
    rotation_deg: float = 0.0
    scale_factor: float = 1.0
    visible_categories: Optional[List[str]] = None
    transparency: float = 0.65
    alignment_status: str = "calibrated"


class ARAlignmentSessionResponse(BaseModel):
    id: int
    project_id: int
    bim_model_id: int
    device_platform: str
    anchor_matrix_json: Optional[str] = None
    offset_xyz_json: Optional[str] = None
    rotation_deg: float = 0.0
    scale_factor: float = 1.0
    visible_categories_json: Optional[str] = None
    transparency: float = 0.65
    alignment_status: str
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# PointCloudScan schemas
# ---------------------------------------------------------------------------
class PointCloudScanResponse(BaseModel):
    id: int
    project_id: int
    filename: str
    original_filename: str
    file_size: int
    file_format: Optional[str] = None
    original_point_count: int = 0
    processed_point_count: int = 0
    bounding_box: Optional[str] = None
    processing_status: str = "pending"
    processing_duration: Optional[float] = None
    scan_date: Optional[datetime] = None
    upload_timestamp: datetime
    source_type: Optional[str] = "lidar"
    inspection_date: Optional[datetime] = None
    floor_label: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# AnalysisJob schemas
# ---------------------------------------------------------------------------
class AnalysisJobResponse(BaseModel):
    id: int
    project_id: int
    bim_model_id: Optional[int] = None
    scan_id: Optional[int] = None
    status: str = "pending"
    alignment_fitness: Optional[float] = None
    alignment_rmse: Optional[float] = None
    transformation_matrix: Optional[str] = None
    total_deviations: int = 0
    critical_count: int = 0
    warning_count: int = 0
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Deviation schemas
# ---------------------------------------------------------------------------
class DeviationResponse(BaseModel):
    id: int
    analysis_id: int
    project_id: int
    component_id: str
    component_type: str
    severity: str
    deviation_type: str
    planned_x: Optional[float] = None
    planned_y: Optional[float] = None
    planned_z: Optional[float] = None
    actual_x: Optional[float] = None
    actual_y: Optional[float] = None
    actual_z: Optional[float] = None
    deviation_magnitude: float
    planned_dimensions: Optional[str] = None
    actual_dimensions: Optional[str] = None
    description: str
    confidence: float = 0.0
    inspection_status: str = "pending"
    floor_number: Optional[int] = 1

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Dashboard
# ---------------------------------------------------------------------------
class DashboardStats(BaseModel):
    total_projects: int = 0
    total_bim_models: int = 0
    total_scans: int = 0
    total_deviations: int = 0
    critical_issues: int = 0
    verified_components: int = 0
    severity_breakdown: Dict[str, int] = {}
    recent_activity: List[Dict[str, Any]] = []


# ---------------------------------------------------------------------------
# Report schemas
# ---------------------------------------------------------------------------
class ReportResponse(BaseModel):
    id: int
    project_id: int
    analysis_id: Optional[int] = None
    report_type: str
    filename: str
    file_size: int
    generated_at: datetime
    generated_by_id: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Notification schemas
# ---------------------------------------------------------------------------
class NotificationResponse(BaseModel):
    id: int
    user_id: int
    title: str
    message: str
    notification_type: str
    is_read: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# PhotogrammetryJob schemas (Smart Scan & DroneVision)
# ---------------------------------------------------------------------------
class PhotogrammetryJobResponse(BaseModel):
    id: int
    project_id: int
    source_mode: str
    title: str
    media_type: str
    status: str
    engine_used: Optional[str] = None
    input_files_json: Optional[str] = None
    frame_count: int = 0
    keypoint_matches: int = 0
    reconstructed_ply_path: Optional[str] = None
    point_count: int = 0
    linked_scan_id: Optional[int] = None
    linked_analysis_id: Optional[int] = None
    floor_label: Optional[str] = None
    inspection_date: Optional[datetime] = None
    error_message: Optional[str] = None
    camera_poses_json: Optional[str] = None
    metrics_json: Optional[str] = None
    created_at: datetime
    completed_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# 4D Progress & Schedule schemas
# ---------------------------------------------------------------------------
class ConstructionScheduleResponse(BaseModel):
    id: int
    project_id: int
    phase_name: str
    floor_number: int
    planned_date: datetime
    planned_completion_pct: float
    planned_components_count: int
    planned_volume_m3: float

    model_config = ConfigDict(from_attributes=True)


class ProgressSnapshotResponse(BaseModel):
    id: int
    project_id: int
    inspection_date: datetime
    title: str
    scan_id: Optional[int] = None
    analysis_id: Optional[int] = None
    completed_components: int
    total_components: int
    matched_count: int
    minor_deviation_count: int
    critical_deviation_count: int
    missing_count: int
    actual_completion_pct: float
    planned_completion_pct: float
    schedule_variance_pct: float
    floor_breakdown_json: Optional[str] = None
    component_states_json: Optional[str] = None
    is_sample_baseline: bool = False
    notes: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# DefectVision schemas
# ---------------------------------------------------------------------------
class SurfaceDefectResponse(BaseModel):
    id: int
    inspection_id: int
    project_id: int
    category: str
    severity: str
    confidence: Optional[float] = None
    bbox_x: float
    bbox_y: float
    bbox_w: float
    bbox_h: float
    source: str
    linked_component_id: Optional[str] = None
    description: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DefectInspectionResponse(BaseModel):
    id: int
    project_id: int
    title: str
    image_filename: str
    image_path: str
    annotated_image_path: Optional[str] = None
    floor_number: int = 1
    location_label: Optional[str] = None
    camera_position_json: Optional[str] = None
    linked_component_id: Optional[str] = None
    inspection_date: Optional[datetime] = None
    model_engine: str
    model_status: str
    image_width: int = 0
    image_height: int = 0
    defect_count: int = 0
    avg_confidence: Optional[float] = None
    notes: Optional[str] = None
    created_at: datetime
    defects: List[SurfaceDefectResponse] = []

    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# AI Conversation History schemas
# ---------------------------------------------------------------------------
class AIConversationMessageResponse(BaseModel):
    id: int
    project_id: Optional[int] = None
    user_id: Optional[int] = None
    role: str
    content: str
    tools_called_json: Optional[str] = None
    viewer_action_json: Optional[str] = None
    model_used: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
