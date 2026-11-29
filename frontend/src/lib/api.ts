import axios from 'axios';
import { API_BASE_URL } from './constants';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor - add auth token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('buildguard_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor - handle 401
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('buildguard_token');
      localStorage.removeItem('buildguard_user');
      const publicPaths = ['/login', '/register', '/'];
      if (!publicPaths.includes(window.location.pathname)) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// Auth API
export const authAPI = {
  register: (data: { email: string; full_name: string; password: string; role?: string }) =>
    api.post('/auth/register', data),
  login: (data: { email: string; password: string }) =>
    api.post('/auth/login', data),
  me: () => api.get('/auth/me'),
  updateProfile: (data: { full_name?: string; password?: string }) =>
    api.put('/auth/profile', data),
};

// Projects API
export const projectsAPI = {
  list: (params?: { search?: string; skip?: number; limit?: number }) =>
    api.get('/projects', { params }),
  create: (data: any) => api.post('/projects', data),
  get: (id: number) => api.get(`/projects/${id}`),
  update: (id: number, data: any) => api.put(`/projects/${id}`, data),
  delete: (id: number) => api.delete(`/projects/${id}`),
};

// BIM API
export const bimAPI = {
  upload: (
    projectId: number,
    file: File,
    onProgress?: (progress: number) => void,
    signal?: AbortSignal
  ) => {
    const formData = new FormData();
    formData.append('project_id', String(projectId));
    formData.append('file', file);
    return api.post('/bim/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      signal,
      onUploadProgress: (e) => {
        if (onProgress && e.total) {
          onProgress(Math.round((e.loaded * 100) / e.total));
        }
      },
    });
  },
  list: (projectId: number) => api.get(`/projects/${projectId}/bim`),
  listModels: (projectId?: number) =>
    api.get('/bim/models', { params: projectId ? { project_id: projectId } : {} }),
  getJob: (jobId: number) => api.get(`/bim/jobs/${jobId}`),
  cancelJob: (jobId: number) => api.post(`/bim/jobs/${jobId}/cancel`),
  getModel: (modelId: number) => api.get(`/bim/models/${modelId}`),
  getEntities: (
    modelId: number,
    params?: { category?: string; storey?: string; search?: string; limit?: number; offset?: number }
  ) => api.get(`/bim/models/${modelId}/entities`, { params }),
  getGeometryBlob: (modelId: number) =>
    api.get(`/bim/models/${modelId}/geometry`, { responseType: 'blob' }),
  getStatistics: (modelId: number) => api.get(`/bim/models/${modelId}/statistics`),
  getCategories: (modelId: number) => api.get(`/bim/models/${modelId}/categories`),
  getRelationships: (modelId: number, elementId?: number) =>
    api.get(`/bim/models/${modelId}/relationships`, { params: elementId ? { element_id: elementId } : {} }),
  runClashDetection: (modelId: number) => api.post(`/bim/models/${modelId}/clash-detection`),
  getClashes: (modelId: number) => api.get(`/bim/models/${modelId}/clashes`),
  compareModels: (modelId: number, targetModelId: number) =>
    api.post(`/bim/models/${modelId}/compare`, { target_model_id: targetModelId }),
  exportModel: (modelId: number, format: 'json' | 'csv' | 'report' | 'clashes' | 'glb') =>
    api.get(`/bim/models/${modelId}/export`, { params: { format }, responseType: 'blob' }),
  createARSession: (data: {
    project_id: number;
    bim_model_id: number;
    device_platform: string;
    anchor_matrix?: number[];
    offset_xyz?: number[];
    rotation_deg?: number;
    scale_factor?: number;
    visible_categories?: string[];
    transparency?: number;
    alignment_status?: string;
  }) => api.post('/bim/ar/sessions', data),
  listARSessions: (projectId: number) => api.get(`/bim/ar/sessions/${projectId}`),
  integrationsStatus: () => api.get('/bim/integrations/status'),
  testAps: () => api.post('/bim/integrations/aps/test'),
  listSpeckleStreams: () => api.get('/bim/integrations/speckle/streams'),
  downloadLatest: (projectId: number) =>
    api.get(`/projects/${projectId}/bim/latest/download`, { responseType: 'blob' }),
};

// Scan API (Existing Point Cloud Ingestion)
export const scanAPI = {
  upload: (projectId: number, file: File, onProgress?: (progress: number) => void) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post(`/projects/${projectId}/scan/upload`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e) => {
        if (onProgress && e.total) {
          onProgress(Math.round((e.loaded * 100) / e.total));
        }
      },
    });
  },
  list: (projectId: number) => api.get(`/projects/${projectId}/scans`),
};

// Smart Scan Photogrammetry API (Feature 1)
export const photogrammetryAPI = {
  capabilities: () => api.get('/scans/capabilities'),
  listByProject: (projectId: number, sourceMode: string = 'mobile') =>
    api.get(`/scans/project/${projectId}`, { params: { source_mode: sourceMode } }),
  upload: (
    projectId: number,
    title: string,
    files: File[],
    floorLabel?: string,
    onProgress?: (p: number) => void
  ) => {
    const formData = new FormData();
    formData.append('project_id', String(projectId));
    formData.append('title', title);
    if (floorLabel) formData.append('floor_label', floorLabel);
    files.forEach((f) => formData.append('files', f));
    return api.post('/scans/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e) => {
        if (onProgress && e.total) {
          onProgress(Math.round((e.loaded * 100) / e.total));
        }
      },
    });
  },
  process: (scanId: number) => api.post('/scans/process', { scan_id: scanId }),
  get: (scanId: number) => api.get(`/scans/${scanId}`),
  status: (scanId: number) => api.get(`/scans/${scanId}/status`),
  points: (scanId: number) => api.get(`/scans/${scanId}/points`),
  downloadUrl: (scanId: number, fmt: string = 'ply') =>
    `${API_BASE_URL}/scans/${scanId}/download?fmt=${fmt}`,
  analyze: (scanId: number) => api.post(`/scans/${scanId}/analyze`),
  constructionPlan: (scanId: number, refresh: boolean = false) =>
    api.post(`/scans/${scanId}/construction-plan`, { refresh }),
  delete: (scanId: number) => api.delete(`/scans/${scanId}`),
};

// DroneVision API (Feature 2)
export const droneAPI = {
  capabilities: () => api.get('/drone/capabilities'),
  upload: (
    projectId: number,
    title: string,
    files: File[],
    inspectionDate?: string,
    floorLabel?: string,
    onProgress?: (p: number) => void
  ) => {
    const formData = new FormData();
    formData.append('project_id', String(projectId));
    formData.append('title', title);
    if (inspectionDate) formData.append('inspection_date', inspectionDate);
    if (floorLabel) formData.append('floor_label', floorLabel);
    files.forEach((f) => formData.append('files', f));
    return api.post('/drone/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e) => {
        if (onProgress && e.total) {
          onProgress(Math.round((e.loaded * 100) / e.total));
        }
      },
    });
  },
  process: (jobId: number) => api.post('/drone/process', { job_id: jobId }),
  history: (projectId: number) => api.get(`/drone/history/${projectId}`),
  compare: (projectId: number, baselineId?: number, targetId?: number) =>
    api.get(`/drone/compare/${projectId}`, {
      params: { baseline_id: baselineId, target_id: targetId },
    }),
  detectDefects: (jobId: number) => api.post(`/drone/${jobId}/detect-defects`),
};

// 4D Progress API (Feature 3)
export const progressAPI = {
  summary: (projectId: number) => api.get(`/progress/${projectId}`),
  timeline: (projectId: number) => api.get(`/progress/timeline/${projectId}`),
  compare: (projectId: number, fromId?: number, toId?: number) =>
    api.get(`/progress/compare/${projectId}`, {
      params: { from_id: fromId, to_id: toId },
    }),
  recordSnapshot: (projectId: number, title?: string) =>
    api.post(`/progress/snapshots/${projectId}`, title ? { title } : {}),
};

// DefectVision API (Feature 5)
export const defectsAPI = {
  modelStatus: () => api.get('/defects/model-status'),
  upload: (
    projectId: number,
    file: File,
    meta: {
      title: string;
      floor_number: number;
      location_label?: string;
      linked_component_id?: string;
      inspection_date?: string;
    },
    onProgress?: (p: number) => void
  ) => {
    const formData = new FormData();
    formData.append('project_id', String(projectId));
    formData.append('title', meta.title);
    formData.append('floor_number', String(meta.floor_number));
    if (meta.location_label) formData.append('location_label', meta.location_label);
    if (meta.linked_component_id) formData.append('linked_component_id', meta.linked_component_id);
    if (meta.inspection_date) formData.append('inspection_date', meta.inspection_date);
    formData.append('file', file);
    return api.post('/defects/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e) => {
        if (onProgress && e.total) {
          onProgress(Math.round((e.loaded * 100) / e.total));
        }
      },
    });
  },
  detect: (inspectionId: number) => api.post('/defects/detect', { inspection_id: inspectionId }),
  addAnnotation: (payload: {
    inspection_id: number;
    category: string;
    severity?: string;
    bbox_x: number;
    bbox_y: number;
    bbox_w: number;
    bbox_h: number;
    linked_component_id?: string;
    description?: string;
  }) => api.post('/defects/annotations', payload),
  list: (
    projectId: number,
    params?: { category?: string; floor_number?: number; severity?: string }
  ) => api.get(`/defects/${projectId}`, { params }),
  deleteInspection: (inspectionId: number) => api.delete(`/defects/inspection/${inspectionId}`),
  deleteAnnotation: (defectId: number) => api.delete(`/defects/annotation/${defectId}`),
  imageUrl: (inspectionId: number, annotated: boolean = true) =>
    `${API_BASE_URL}/defects/image/${inspectionId}?annotated=${annotated}`,
  edgePreviewUrl: (inspectionId: number) => `${API_BASE_URL}/defects/preview/${inspectionId}/edges`,
  downloadReport: (inspectionId: number) =>
    api.get(`/defects/report/${inspectionId}`, { responseType: 'blob' }),
};

// Analysis API
export const analysisAPI = {
  start: (projectId: number) => api.post(`/projects/${projectId}/analysis/start`),
  listByProject: (projectId: number) => api.get(`/projects/${projectId}/analyses`),
  get: (analysisId: number) => api.get(`/analysis/${analysisId}`),
  status: (analysisId: number) => api.get(`/analysis/${analysisId}/status`),
};

// Deviations API
export const deviationsAPI = {
  listAll: (params?: { severity?: string; search?: string; limit?: number }) =>
    api.get('/deviations', { params }),
  list: (
    projectId: number,
    params?: { severity?: string; deviation_type?: string; component_type?: string }
  ) => api.get(`/projects/${projectId}/deviations`, { params }),
  get: (deviationId: number) => api.get(`/deviations/${deviationId}`),
  updateStatus: (deviationId: number, status: string) =>
    api.put(`/deviations/${deviationId}/status`, { inspection_status: status }),
};

// Reports API
export const reportsAPI = {
  generate: (projectId: number, reportType: string = 'pdf') =>
    api.post(`/projects/${projectId}/reports`, { report_type: reportType }),
  list: (projectId: number) => api.get(`/projects/${projectId}/reports`),
  download: (reportId: number) =>
    api.get(`/reports/${reportId}/download`, { responseType: 'blob' }),
};

// Dashboard API
export const dashboardAPI = {
  stats: () => api.get('/dashboard/statistics'),
  analytics: (params?: {
    project_id?: number;
    floor?: number;
    severity?: string;
    component_type?: string;
    defect_category?: string;
    inspection_date?: string;
  }) => api.get('/dashboard/analytics', { params }),
  activity: () => api.get('/dashboard/activity'),
};

// Settings API
export const settingsAPI = {
  getTolerances: () => api.get('/settings/tolerances'),
  updateTolerances: (data: {
    column: number;
    beam: number;
    wall: number;
    slab: number;
    pipe: number;
  }) => api.put('/settings/tolerances', data),
  getIntegrations: () => api.get('/settings/integrations'),
  updateIntegrations: (data: {
    gemini_api_key?: string;
    openai_api_key?: string;
    openweather_api_key?: string;
    google_maps_api_key?: string;
    ultralytics_api_key?: string;
    ultralytics_model_url?: string;
    ai_preferred_provider?: string;
    aps_client_id?: string;
    aps_client_secret?: string;
    speckle_server_url?: string;
    speckle_token?: string;
  }) => api.put('/settings/integrations', data),
};

// Notifications API
export const notificationsAPI = {
  list: () => api.get('/notifications'),
  markRead: (id: number) => api.put(`/notifications/${id}/read`),
  markAllRead: () => api.post('/notifications/read-all'),
};

// AI Inspector API (Feature 4)
export const aiAPI = {
  inspect: (data: {
    component_id: string;
    component_type: string;
    deviation_magnitude_mm: number;
    severity: string;
    project_context?: string;
    planned_coords?: number[];
    actual_coords?: number[];
  }) => api.post('/ai/inspect', data),
  chat: (data: { query: string; project_id?: number; project_name?: string }) =>
    api.post('/ai/chat', data),
  swarm: (data: { query: string; project_id?: number; project_name?: string }) =>
    api.post('/ai/swarm', data),
  knowledge: (query: string) =>
    api.get('/ai/knowledge', { params: { query } }),
  history: (projectId: number) => api.get(`/ai/history/${projectId}`),
  status: () => api.get('/ai/status'),
};

// openBIM Standards, BCF v2.1, IDS Validation & Audit Ledger API
export const openbimAPI = {
  exportBcf: (projectId: number) =>
    api.get(`/openbim/export-bcf/${projectId}`, { responseType: 'blob' }),
  exportIfc: (projectId: number) =>
    api.get(`/openbim/export-ifc/${projectId}`, { responseType: 'blob' }),
  pixelToPset: (projectId: number) => api.get(`/openbim/pixel-to-pset/${projectId}`),
  idsAudit: (projectId: number) => api.get(`/openbim/ids-audit/${projectId}`),
  ledger: (projectId: number) => api.get(`/openbim/blockchain-ledger/${projectId}`),
  anchorLedger: (projectId: number, data: { event_type?: string; summary?: string }) =>
    api.post(`/openbim/blockchain-ledger/${projectId}/anchor`, data),
  impact: (projectId: number) => api.get(`/openbim/impact/${projectId}`),
  caseStudies: () => api.get('/openbim/case-studies'),
  bsddSearch: (query: string, ifcOnly: boolean = true) =>
    api.get('/openbim/bsdd/search', { params: { query, ifc_only: ifcOnly } }),
  sdtPreview: (projectId: number) => api.get(`/openbim/sdt/${projectId}`),
  sdtCommit: (projectId: number) => api.post(`/openbim/sdt/${projectId}/commit`),
  performanceGap: (projectId: number) => api.get(`/openbim/performance-gap/${projectId}`),
  cobieQto: (projectId: number) => api.get(`/openbim/cobie-qto/${projectId}`),
  exportCobieCsv: (projectId: number) =>
    api.get(`/openbim/cobie-qto/${projectId}/csv`, { responseType: 'blob' }),
};

// IoT & Real-Time Site Operations API
export const iotAPI = {
  sensors: (projectId: number) => api.get(`/iot/sensors/${projectId}`),
  telemetry: (projectId: number) => api.get(`/iot/telemetry/${projectId}`),
  createVoiceNote: (data: {
    project_id: number;
    floor_number?: number;
    component_id?: string;
    transcript: string;
    pos_x?: number;
    pos_y?: number;
    pos_z?: number;
    audio_duration_seconds?: number;
  }) => api.post('/iot/voice-notes', data),
  voiceNotes: (projectId: number) => api.get(`/iot/voice-notes/${projectId}`),
  simulatePulse: (projectId: number, scenario: string) =>
    api.post(`/iot/simulate-pulse/${projectId}`, { scenario }),
};

// Open3D C++ Point Cloud & Mesh Intelligence API (open3d.org)
export const open3dAPI = {
  status: () => api.get('/open3d/status'),
  architecturalCloud: (projectId: number, scanId?: number) =>
    api.get(`/open3d/architectural-cloud/${projectId}`, { params: scanId ? { scan_id: scanId } : {} }),
  architecturalGlb: (projectId: number) =>
    api.get(`/open3d/architectural-glb/${projectId}`, { responseType: 'blob' }),
  segmentPlanes: (projectId: number, params: { scan_id?: number; max_planes?: number } = {}) =>
    api.post(`/open3d/segment-planes/${projectId}`, params),
  clusterElements: (
    projectId: number,
    params: { scan_id?: number; eps?: number; min_points?: number } = {}
  ) => api.post(`/open3d/cluster-elements/${projectId}`, params),
  reconstructMesh: (projectId: number, params: { scan_id?: number; depth?: number } = {}) =>
    api.post(`/open3d/reconstruct-mesh/${projectId}`, params),
  downloadMesh: (projectId: number) =>
    api.get(`/open3d/mesh/${projectId}/download`, { responseType: 'blob' }),
  distanceHeatmap: (projectId: number, params: { scan_id?: number } = {}) =>
    api.post(`/open3d/distance-heatmap/${projectId}`, params),
  visibilityOcclusion: (
    projectId: number,
    params: { scan_id?: number; camera_location?: number[] } = {}
  ) => api.post(`/open3d/visibility/${projectId}`, params),
  reconstructBpaMesh: (projectId: number, params: { scan_id?: number } = {}) =>
    api.post(`/open3d/reconstruct-bpa-mesh/${projectId}`, params),
  downloadBpaMesh: (projectId: number) =>
    api.get(`/open3d/bpa-mesh/${projectId}/download`, { responseType: 'blob' }),
  multiwayStitch: (projectId: number, params: { scan_id?: number } = {}) =>
    api.post(`/open3d/multiway-stitch/${projectId}`, params),
};

// Urban Scan 3D API  (/api/urban/*)
export const urbanAPI = {
  // Saved sites (CRUD)
  listSites: () => api.get('/urban/sites'),
  createSite: (data: {
    name: string;
    address: string;
    lat: number;
    lng: number;
    footprint_json: string;
    roof_type?: string;
    floor_height_m?: number;
    source_tags?: string;
    building_type?: string;
  }) => api.post('/urban/sites', data),
  deleteSite: (id: string) => api.delete(`/urban/sites/${id}`),

  // Geocoding (forward + reverse via Google/MapTiler/Nominatim)
  geocode: (q: string) => api.get('/urban/geocode', { params: { q } }),
  reverseGeocode: (lat: number, lon: number) =>
    api.get('/urban/reverse-geocode', { params: { lat, lon } }),

  // IP Geolocation & Coordinate CRS conversion & Elevation
  geolocation: () => api.get('/urban/geolocation'),
  elevation: (lat: number, lon: number) =>
    api.get('/urban/elevation', { params: { lat, lon } }),
  coordinates: (lat: number, lon: number, tSrs?: number) =>
    api.get('/urban/coordinates', { params: { lat, lon, ...(tSrs ? { t_srs: tSrs } : {}) } }),
  capabilities: () => api.get('/urban/capabilities'),

  // Footprint from OSM Overpass (lat/lon click or bbox)
  footprint: (lat: number, lon: number) =>
    api.get('/urban/footprint', { params: { lat, lon } }),
  footprintBbox: (south: number, west: number, north: number, east: number) =>
    api.get('/urban/footprint/bbox', { params: { south, west, north, east } }),

  // Weather (Open-Meteo + OpenWeather fallback, Redis cached)
  weather: (lat: number, lon: number) =>
    api.get('/urban/weather', { params: { lat, lon } }),

  // Solar irradiance (PVGIS / NASA POWER)
  solar: (lat: number, lon: number) =>
    api.get('/urban/solar', { params: { lat, lon } }),

  // Procedural interior generator (BSP)
  interior: (floors: number, buildingW: number, buildingD: number, seed?: number) =>
    api.post('/urban/interior', { floors, building_w: buildingW, building_d: buildingD, seed: seed ?? 42 }),

  // Evacuation simulation (server-side reference)
  evacuation: (data: {
    occupants: number;
    exits: { x: number; y: number; floor: number }[];
    building_w: number;
    building_d: number;
    floors: number;
  }) => api.post('/urban/evacuation', data),

  // Site dossier PDF report
  dossierPdf: (siteId: string) =>
    api.get(`/urban/sites/${siteId}/dossier`, { responseType: 'blob' }),
  dossierJson: (siteId: string) =>
    api.get(`/urban/sites/${siteId}/dossier.json`),
};

export default api;
