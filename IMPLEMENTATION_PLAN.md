# BuildGuard AI - Implementation Plan for Advanced Upgrade

## Project Overview
Transform the existing BuildGuard AI into a premium Construction Digital Twin Platform with:
- Smartphone-based 3D scanning (Smart Scan)
- Drone-based construction monitoring (DroneVision)
- 4D BIM construction progress tracking (TimeTravel)
- AI Construction Inspector (Ask Your Building)
- AI-powered surface defect detection (DefectVision)
- Consistent 4-color inspection status system throughout

## Current State Analysis

### ✅ Already Implemented (Strong Foundation)
1. **Full-Stack Architecture**: React 18 + TypeScript + Vite frontend, FastAPI + Python backend
2. **Database**: SQLite (dev) / PostgreSQL (prod) with SQLAlchemy ORM, comprehensive models
3. **Authentication**: JWT with bcrypt, roles (admin, project_manager, engineer, inspector)
4. **3D Visualization**: React Three Fiber + Drei with BuildingModel, PointCloudView, TowerCrane, IoTSensorMarkers
5. **Photogrammetry Pipeline**: COLMAP/OpenCV SfM integration via PhotogrammetryJob model and worker
6. **DroneVision**: Upload + processing endpoints with history tracking
7. **4D Progress Tracking**: ConstructionSchedule + ProgressSnapshot with floor breakdown
8. **DefectVision**: YOLOv8 integration ready, OpenCV edge diagnostics, PDF reports
9. **AI Inspector**: Function-calling with OpenAI/Gemini, DB-grounded responses, 3D viewer actions
10. **Centralized Status Colors**: 4-color system (Green/Yellow/Red/Gray) shared across frontend/backend
11. **Premium Design System**: Dark navy theme, cyan accents, glassmorphism cards, blueprint grid
12. **Real Processing Workers**: Background jobs for photogrammetry, alignment, deviation detection

### 🔧 Gaps to Address
1. **Landing Page**: Needs dramatic hero with interactive 3D, animated counters, ticker strip
2. **3D Viewer Enhancement**: Split-screen comparison, overlay mode, synchronized cameras, heatmap visualization
3. **Photogrammetry**: Better COLMAP integration, real-time progress, frame extraction from video
4. **DroneVision**: Historical timeline UI, side-by-side scan comparison, progress overlay
5. **4D Progress**: Interactive timeline slider with playback controls, floor-by-floor animation
6. **AI Inspector**: Voice input, better context persistence, swarm inspection UI
7. **DefectVision**: Real YOLO weights handling, 3D component linking, batch processing
8. **Dashboard**: Real-time stats, animated KPI cards, deviation trends charts
9. **Reports**: 3D screenshot capture, annotated images, executive summaries
10. **Mobile Experience**: Responsive scan capture, touch-optimized 3D controls
11. **Testing**: Unit/integration tests for critical pipelines
12. **Deployment**: Docker Compose, environment configs, health checks

---

## Phase-by-Phase Implementation Plan

### PHASE 1: Premium Design System & Landing Page (Week 1)
**Priority**: High | **Dependencies**: None

#### 1.1 Enhanced Design Tokens
- Update `tailwind.config.js` with refined color palette:
  - Primary bg: `#090D16` (main), `#101827` (secondary), `#0C1320` (sidebar)
  - Surfaces: `#151F30` (primary), `#27364B` (borders)
  - Accents: `#21C8D8` (primary cyan), `#6577FF` (secondary blue)
  - Status: `#20B981` (success), `#F5B942` (warning), `#F05252` (critical)
- Add CSS custom properties for consistent theming
- Create gradient border utilities, shimmer animations, glassmorphism variants

#### 1.2 Landing Page Components
- **HeroScene3D**: Interactive Three.js scene with split BIM/scan view, deviation heatmap particles
- **AnimatedCounter**: Count-up animation for stats (projects, scans, deviations detected)
- **TickerStrip**: Scrolling marquee with live metrics
- **FeatureCards**: Hover-elevated glass cards with 3D icon previews
- **WorkflowTimeline**: Connected 5-stage visual with animated progression
- **TechStackShowcase**: Logos with hover tooltips
- **CTASection**: Gradient background with dual buttons

#### 1.3 Global UI Components
- `PremiumButton`: Gradient, ghost, outline variants with loading states
- `PremiumCard`: Glass, surface, elevated variants with consistent shadows
- `StatusBadge`: Uses centralized 4-color system with pulse animation for critical
- `ProgressRing`: SVG circular progress for dashboard KPIs
- `DataTable`: Sortable, filterable, virtualized for large deviation lists
- `EmptyState`: Illustrated with actionable CTAs

### PHASE 2: Authentication & User Management Enhancement (Week 1-2)
**Priority**: High | **Dependencies**: Phase 1 design tokens

#### 2.1 Auth Pages Redesign
- Login/Register: Split layout with animated 3D background, form validation
- Password Reset: Multi-step with email verification
- Email Verification: Clean success/error states
- Profile Settings: Avatar upload, 2FA placeholder, session management

#### 2.2 Backend Auth Hardening
- Refresh token rotation with Redis blacklist
- Rate limiting on auth endpoints
- Audit logging for security events
- Organization/team membership API

### PHASE 3: 3D Viewer Core Upgrade (Week 2-3)
**Priority**: Critical | **Dependencies**: Phase 1

#### 3.1 ComparisonViewer Component (New)
```typescript
// Three modes with synchronized cameras
type ViewMode = 'bim' | 'scan' | 'comparison' | 'split' | 'overlay';
```
- **Split View**: Vertical/horizontal divider with draggable handle
- **Overlay Mode**: Opacity slider, additive blending for deviations
- **Heatmap Mode**: Point-to-plane distance visualization with color gradient
- **Synchronized Cameras**: OrbitControls linked across views
- **Floor Selector**: Clickable floor labels with smooth camera transitions
- **Component Picking**: Raycast with highlight outline, info panel

#### 3.2 BuildingModel Enhancements
- IFC geometry instancing for performance
- Level-of-detail (LOD) for large models
- Storey isolation with animated transitions
- Measurement tools (distance, angle, area)
- Section cutting plane

#### 3.3 PointCloudView Enhancements
- Progressive loading with octree tiles
- Point size/density adaptive to zoom
- Color modes: RGB, elevation, normal, classification, deviation
- Bounding box wireframe toggle
- Statistical outlier visualization

#### 3.4 Deviation Heatmap System
- Shader-based distance visualization
- Color stops: Green(0-10mm) → Yellow(10-25) → Orange(25-50) → Red(50+)
- Missing components: Gray ghost geometry
- Extra components: Cyan wireframe
- Legend component with interactive filtering

### PHASE 4: Photogrammetry Pipeline - Smart Scan (Week 3-4)
**Priority**: High | **Dependencies**: Phase 3

#### 4.1 Backend Enhancements
- **COLMAP Integration**: Robust wrapper with GPU/CPU fallback
- **Video Frame Extraction**: FFmpeg keyframe sampling (1fps default, configurable)
- **Quality Metrics**: Keypoint count, match ratio, track length, reprojection error
- **Processing Stages API**: Real-time WebSocket progress (extracting → matching → sparse → dense → mesh)
- **Output Formats**: PLY, PCD, OBJ, GLTF with texture
- **Error Recovery**: Partial results on failure, detailed logs

#### 4.2 Frontend SmartScanPage
- **Capture Guide**: Overlay with angle indicators, overlap requirements
- **Multi-upload**: Drag-drop with preview grid, reorder, delete
- **Video Support**: Thumbnail scrubber, frame selection
- **Processing Monitor**: Stage-by-stage progress with estimated time
- **Result Preview**: Embedded 3D viewer with quality metrics
- **One-Click Analysis**: Button to send reconstruction to deviation engine

#### 4.3 Mobile Optimization
- Camera API integration (getUserMedia)
- Offline capture queue with background sync
- Touch-friendly UI, reduced motion
- PWA manifest for installability

### PHASE 5: DroneVision - Aerial Intelligence (Week 4)
**Priority**: High | **Dependencies**: Phase 4

#### 5.1 Backend Enhancements
- **Flight Path Visualization**: Camera poses as frustums in 3D
- **Multi-date Comparison**: Register scans across dates, compute change detection
- **Orthomosaic Generation**: Optional GeoTIFF output for GIS integration
- **Volume Calculation**: Cut/fill analysis for earthwork
- **Inspection History API**: Paginated, filterable by date/area

#### 5.2 Frontend DroneVisionPage
- **Timeline Sidebar**: Chronological inspection cards with thumbnails
- **Date Selector**: Calendar + relative presets (Last 7d, 30d)
- **Dual Viewer**: Synchronized side-by-side for date comparison
- **Change Heatmap**: Color-coded new/removed/modified geometry
- **Progress Overlay**: 4D schedule vs actual on drone scans
- **Export**: Annotated screenshots, CSV metrics, PDF summary

### PHASE 6: 4D Progress - TimeTravel (Week 4-5)
**Priority**: High | **Dependencies**: Phase 3

#### 6.1 Backend Enhancements
- **Snapshot API**: CRUD for ProgressSnapshot with floor breakdown
- **Schedule Variance**: Automated calculation from deviations
- **Milestone Detection**: Auto-generate snapshots at analysis completion
- **Forecasting**: Linear regression on completion % for ETA
- **Baseline Management**: Lock/unlock planned schedule

#### 6.2 Frontend Progress4DPage
- **Timeline Slider**: Custom range input with date labels, snap to snapshots
- **Playback Controls**: Play/Pause, Speed (0.5x/1x/2x), Loop, Step
- **Floor Progress Bars**: Stacked horizontal bars per floor
- **3D Viewer Integration**: Ghost unbuilt floors, highlight current floor
- **Variance Chart**: Planned vs Actual area chart with confidence bands
- **Milestone Markers**: Flags on timeline for key dates
- **Comparison Mode**: Two dates simultaneously in split viewer

### PHASE 7: AI Inspector - Ask Your Building (Week 5)
**Priority**: High | **Dependencies**: Phase 3, 6

#### 7.1 Backend Enhancements
- **Conversation Persistence**: Full history with tool calls, viewer actions
- **Voice Input**: Whisper API integration (optional)
- **Context Injection**: Auto-include project summary, recent deviations
- **Swarm Inspection UI**: 4-agent cards with status, findings, recommendations
- **Proactive Alerts**: WebSocket push for new critical deviations

#### 7.2 Frontend AIInspectorPage
- **Chat Interface**: Message bubbles, code blocks for data, copy buttons
- **Quick Actions**: Chips for common queries ("Show critical on Floor 2")
- **Viewer Action Panel**: "Focus 3D Twin" button navigates Viewer3DPage
- **History Sidebar**: Collapsible, searchable, grouped by date
- **Model Selector**: Dropdown for GPT-4o, Gemini, Deterministic
- **Confidence Indicator**: Per-response confidence badge

### PHASE 8: DefectVision - Surface Defect Detection (Week 5-6)
**Priority**: High | **Dependencies**: Phase 1, 3

#### 8.1 Backend Enhancements
- **Model Management**: Upload/version YOLO weights, health check endpoint
- **Batch Inference**: Queue multiple images, parallel GPU processing
- **3D Linking**: Project 2D bbox to 3D component via camera pose + depth
- **Defect Tracking**: Unique IDs across inspections, status workflow
- **Report Engine**: Enhanced PDF with annotated images, severity summary

#### 8.2 Frontend DefectVisionPage
- **Image Grid**: Masonry layout with defect count badges
- **Annotated Viewer**: Pan/zoom, toggle boxes, click for details
- **Manual Pinning**: Click to add defect, category dropdown, severity
- **Edge Diagnostic**: OpenCV Canny/Laplacian overlay toggle
- **Floor Filter**: Group by floor/location
- **Export**: Individual defect crops, full annotated, CSV, PDF

### PHASE 9: Dashboard & Analytics (Week 6)
**Priority**: High | **Dependencies**: Phase 1, 3

#### 9.1 DashboardPage Redesign
- **KPI Row**: 8 animated cards (Projects, Scans, Components, Matched, Minor, Critical, Missing, Defects)
- **Charts Row**: 
  - Severity Donut (Recharts)
  - Floor Progress Stacked Bar
  - Deviation Trend Line (30d)
  - Component Type Distribution
- **Recent Activity Feed**: Real-time WebSocket updates
- **Quick Actions**: New Project, Upload Scan, Start Analysis, Ask AI
- **Project Cards**: Thumbnail, status, last inspection, deviation count

#### 9.2 Analytics Deep-Dive Page (New)
- **Project Comparison**: Radar chart multi-project
- **Time Series**: Deviation detection rate, resolution time
- **Heatmap Calendar**: GitHub-style activity grid
- **Cost Impact**: Estimated rework cost from critical deviations

### PHASE 10: Reports & Export (Week 6-7)
**Priority**: Medium | **Dependencies**: Phase 3, 9

#### 10.1 Report Enhancements
- **3D Screenshot Capture**: High-res offscreen render with annotations
- **Template System**: Executive, Technical, Client-facing variants
- **Dynamic Content**: Charts, tables, 3D views, defect photos
- **Branding**: Logo, colors, footer customization
- **Formats**: PDF, DOCX, HTML, JSON

#### 10.2 Automated Reports
- **Scheduled**: Daily/weekly digest email
- **Triggered**: On analysis complete, critical deviation found
- **Webhook**: Push to Procore, Autodesk, BIM 360

### PHASE 11: Testing & Quality (Week 7)
**Priority**: Medium | **Dependencies**: All phases

#### 11.1 Backend Tests
- `test_preprocessing.py`: Voxel downsample, outlier removal, normals
- `test_alignment.py`: Centroid, FPFH-RANSAC, ICP, colored ICP
- `test_deviation.py`: Chamfer, Hausdorff, surface coverage, classification
- `test_classification.py`: Tolerance thresholds, batch classification
- `test_progress.py`: Snapshot creation, floor breakdown, variance
- `test_ai_tools.py`: Tool executor, deterministic reply composition
- `test_defect.py`: YOLO detector, annotation, PDF generation

#### 11.2 Frontend Tests
- `LandingPage.test.tsx`: Hero renders, counters animate
- `Viewer3DPage.test.tsx`: Mode switching, floor selection, picking
- `SmartScanPage.test.tsx`: Upload, progress, result preview
- `AIInspectorPage.test.tsx`: Query → tool call → response flow
- `DefectVisionPage.test.tsx`: Pinning, filtering, export

#### 11.3 Integration Tests
- Full pipeline: IFC + PLY → Alignment → Deviations → Report
- Photogrammetry: Images → COLMAP → PLY → Analysis
- Auth: Register → Login → Protected routes

### PHASE 12: Deployment & DevOps (Week 7-8)
**Priority**: Medium | **Dependencies**: Phase 11

#### 12.1 Docker Configuration
```dockerfile
# Frontend: Multi-stage (build → nginx)
# Backend: Python 3.11 slim + open3d deps
# Worker: Same as backend + COLMAP
# DB: PostGIS official
# Redis: Official alpine
```

#### 12.2 Docker Compose
- Services: frontend, backend, worker-photogrammetry, worker-analysis, db, redis
- Networks: frontend, backend, data
- Volumes: uploads, outputs, models, pgdata
- Healthchecks: HTTP endpoints, DB connectivity

#### 12.3 Environment Management
- `.env.example` with all variables documented
- GitHub Actions: Lint → Test → Build → Deploy
- Staging/Production separation
- Secrets: Vault or GitHub Environments

#### 12.4 Monitoring
- Prometheus metrics: `/metrics` endpoint
- Grafana dashboards: API latency, queue depth, GPU utilization
- Sentry: Error tracking frontend + backend
- Log aggregation: Loki or Datadog

---

## Technical Specifications

### 3D Viewer Architecture
```
ComparisonViewer (Container)
├── BIMViewer (Canvas)          // Planned model
├── ScanViewer (Canvas)         // Actual point cloud
├── HeatmapViewer (Canvas)      // Deviation shader
├── SplitController             // Draggable divider
├── SyncCamera                  // Shared OrbitControls
├── FloorSelector               // Clickable floor pills
├── ComponentInspector          // Side panel with details
├── Legend                      // Interactive color filter
└── Toolbar                     // Mode, opacity, tools
```

### Photogrammetry Processing Stages
```
1. UPLOAD → validate, store, create job
2. EXTRACT_FRAMES → FFmpeg keyframes (video only)
3. FEATURE_MATCH → COLMAP feature extraction + matching
4. SPARSE_RECON → COLMAP sparse reconstruction (SfM)
5. DENSE_RECON → COLMAP dense (MVS) → fused.ply
6. MESH_TEXTURE → Poisson mesh + texture atlas (optional)
7. EXPORT → PLY/PCD/OBJ/GLTF + metadata JSON
8. LINK_SCAN → Create PointCloudScan record
9. AUTO_ANALYZE → Trigger AnalysisJob (optional)
```

### 4D Progress Data Model
```python
ProgressSnapshot:
  - inspection_date: DateTime
  - actual_completion_pct: Float
  - planned_completion_pct: Float
  - schedule_variance_pct: Float
  - floor_breakdown: [
      {floor, completion_pct, matched, minor, critical, missing}
    ]
  - component_states: {max_constructed_floor, bim_total_elements}
  - is_sample_baseline: Boolean
```

### AI Tool Definitions (OpenAI Function Calling)
```json
{
  "get_project_summary": {},
  "query_deviations": {"floor_number?", "severity?", "component_type?"},
  "get_progress_status": {},
  "query_surface_defects": {"floor_number?"},
  "compare_inspections": {}
}
```

### Defect Classes (YOLO)
| Class ID | Label | Default Severity |
|----------|-------|------------------|
| concrete_crack | Concrete Cracks | critical |
| concrete_spalling | Concrete Spalling | critical |
| surface_damage | Surface Damage | warning |
| water_leakage | Water Leakage Stains | warning |
| visible_corrosion | Visible Corrosion | critical |
| concrete_flaking | Concrete Flaking | warning |

---

## File Structure Changes

### New Frontend Files
```
frontend/src/
├── components/
│   ├── three/
│   │   ├── ComparisonViewer.tsx        # NEW: Main comparison workspace
│   │   ├── HeatmapShader.ts            # NEW: Deviation visualization shader
│   │   ├── SplitViewController.tsx     # NEW: Draggable split view
│   │   ├── FloorSelector.tsx           # NEW: Floor navigation pills
│   │   ├── ComponentInspector.tsx      # NEW: Selected element details
│   │   ├── Legend.tsx                  # NEW: Interactive status legend
│   │   └── Toolbar.tsx                 # NEW: Viewer tools
│   ├── ui/
│   │   ├── PremiumButton.tsx           # NEW: Enhanced button variants
│   │   ├── PremiumCard.tsx             # NEW: Glass/surface/elevated
│   │   ├── StatusBadge.tsx             # NEW: 4-color system badge
│   │   ├── ProgressRing.tsx            # NEW: Circular progress
│   │   ├── DataTable.tsx               # NEW: Virtualized table
│   │   ├── EmptyState.tsx              # NEW: Illustrated empty states
│   │   ├── TimelineSlider.tsx          # NEW: 4D timeline control
│   │   └── PlaybackControls.tsx        # NEW: Play/pause/speed
│   ├── landing/
│   │   ├── HeroScene3D.tsx             # NEW: Interactive hero
│   │   ├── AnimatedCounter.tsx         # NEW: Count-up animation
│   │   ├── TickerStrip.tsx             # NEW: Scrolling marquee
│   │   ├── FeatureCard.tsx             # NEW: Hover 3D preview
│   │   ├── WorkflowTimeline.tsx        # NEW: 5-stage visual
│   │   └── TechStackShowcase.tsx       # NEW: Logo grid
│   └── ai/
│       ├── SwarmAgentCard.tsx          # NEW: 4-agent display
│       ├── ViewerActionPanel.tsx       # NEW: Focus 3D button
│       └── QuickActionChips.tsx        # NEW: Common queries
├── pages/
│   ├── LandingPage.tsx                 # REWRITE: Premium landing
│   ├── LoginPage.tsx                   # ENHANCE: Split layout
│   ├── RegisterPage.tsx                # ENHANCE: Split layout
│   ├── DashboardPage.tsx               # REWRITE: KPI + charts
│   ├── Viewer3DPage.tsx                # REWRITE: ComparisonViewer
│   ├── SmartScanPage.tsx               # ENHANCE: Capture guide, video
│   ├── DroneVisionPage.tsx             # ENHANCE: Timeline, compare
│   ├── Progress4DPage.tsx              # REWRITE: Slider + playback
│   ├── AIInspectorPage.tsx             # ENHANCE: Swarm, voice
│   ├── DefectVisionPage.tsx            # ENHANCE: Pinning, 3D link
│   ├── AnalyticsPage.tsx               # NEW: Deep-dive analytics
│   └── SettingsPage.tsx                # ENHANCE: Org, team, API
├── hooks/
│   ├── useComparisonViewer.ts          # NEW: Viewer state
│   ├── useTimeline.ts                  # NEW: 4D playback
│   ├── usePhotogrammetry.ts            # NEW: Processing WS
│   └── useAIInspector.ts               # NEW: Chat + tools
├── stores/
│   ├── viewerStore.ts                  # NEW: 3D viewer state
│   ├── timelineStore.ts                # NEW: 4D state
│   └── photogrammetryStore.ts          # NEW: Processing state
└── lib/
    ├── statusColors.ts                 # ENHANCE: Centralized export
    ├── constants.ts                    # ENHANCE: All enums
    └── api.ts                          # ENHANCE: All endpoints
```

### New Backend Files
```
backend/app/
├── services/
│   ├── colmap_service.py               # NEW: COLMAP wrapper
│   ├── ffmpeg_service.py               # NEW: Video frame extraction
│   ├── mesh_service.py                 # NEW: Poisson mesh + texture
│   ├── orthomosaic_service.py          # NEW: Drone orthophoto
│   ├── volume_service.py               # NEW: Cut/fill calculation
│   ├── forecast_service.py             # NEW: Progress ETA
│   ├── report_template.py              # NEW: Jinja2 templates
│   └── screenshot_service.py           # NEW: Offscreen 3D render
├── workers/
│   ├── colmap_worker.py                # NEW: Photogrammetry stages
│   ├── mesh_worker.py                  # NEW: Mesh generation
│   └── report_worker.py                # NEW: Async PDF generation
├── routers/
│   ├── colmap.py                       # NEW: Photogrammetry stages API
│   ├── mesh.py                         # NEW: Mesh endpoints
│   ├── orthomosaic.py                  # NEW: Orthophoto API
│   ├── forecast.py                     # NEW: Progress forecasting
│   └── screenshot.py                   # NEW: 3D capture API
├── schemas/
│   ├── colmap.py                       # NEW: Stage progress schemas
│   ├── mesh.py                         # NEW: Mesh schemas
│   ├── forecast.py                     # NEW: Forecast schemas
│   └── report.py                       # NEW: Report template schemas
└── models/
    └── models.py                       # ENHANCE: New fields/indices
```

---

## Acceptance Criteria Checklist

### Core Functionality
- [ ] User registers, logs in, creates project
- [ ] IFC upload → parsing → 3D viewer shows model
- [ ] PLY/PCD upload → processing → point cloud viewer
- [ ] BIM + Scan → Alignment (RANSAC + ICP) → fitness/RMSE displayed
- [ ] Deviations calculated → classified (Green/Yellow/Red/Gray)
- [ ] 3D Comparison Viewer: Split, Overlay, Heatmap modes work
- [ ] Floor selector navigates camera, highlights components
- [ ] Component click → info panel with deviation details
- [ ] Smart Scan: Images/Video → COLMAP → PLY → Analysis
- [ ] Drone Vision: Multi-date upload → timeline → comparison
- [ ] 4D Progress: Timeline slider → 3D ghost/highlight → playback
- [ ] AI Inspector: Natural query → DB tools → response + viewer action
- [ ] Defect Vision: Image upload → YOLO detect → annotate → PDF
- [ ] Dashboard: Real stats, animated KPIs, interactive charts
- [ ] Reports: Generate PDF with 3D screenshots, charts, tables
- [ ] Data persists after refresh, auth protects routes

### Quality Gates
- [ ] All backend tests pass (`pytest -v`)
- [ ] Frontend builds without errors (`npm run build`)
- [ ] TypeScript strict mode clean
- [ ] ESLint/Prettier clean
- [ ] Docker compose up → all services healthy
- [ ] Landing page loads < 3s, interactive 3D < 5s
- [ ] 3D viewer 60fps on 100k points, 30fps on 1M points
- [ ] Photogrammetry: 50 images → PLY < 10min (GPU)
- [ ] AI response < 3s (deterministic), < 8s (LLM)

---

## Risk Mitigation

| Risk | Impact | Mitigation |
|------|--------|------------|
| COLMAP GPU dependency | High | CPU fallback, clear error messages |
| Large point cloud performance | High | Octree tiling, LOD, progressive loading |
| YOLO weights not available | Medium | Edge diagnostic fallback, clear "pending" status |
| OpenAI/Gemini API costs | Medium | Deterministic fallback, token budgets |
| IFC parsing complexity | High | IfcOpenShell with graceful degradation |
| WebSocket scaling | Medium | Redis pub/sub, connection pooling |
| Mobile 3D performance | Medium | Reduced quality, touch controls |

---

## Success Metrics

1. **Landing Page**: < 3s LCP, 60fps hero animation
2. **3D Viewer**: 60fps @ 100k pts, smooth mode switching
3. **Photogrammetry**: 90%+ success rate on test datasets
4. **Alignment**: Fitness > 0.9, RMSE < 5mm on test pairs
5. **Deviation Detection**: Precision > 85%, Recall > 80% on synthetic
6. **AI Inspector**: 90%+ queries answered from DB (no hallucination)
7. **Defect Vision**: mAP > 0.7 on validation set (when weights ready)
8. **Dashboard**: All stats from real DB, < 500ms load
9. **Reports**: Generated < 10s, < 5MB PDF
10. **Deployment**: Zero-downtime deploys, < 2min build

---

## Next Steps

1. **Immediate**: Create Phase 1 design token updates and LandingPage rewrite
2. **Week 1**: Complete design system, auth pages, start ComparisonViewer
3. **Week 2**: Finish ComparisonViewer, enhance BuildingModel/PointCloudView
4. **Week 3**: Photogrammetry pipeline hardening, SmartScanPage
5. **Week 4**: DroneVision timeline, 4D Progress slider
6. **Week 5**: AI Inspector swarm, DefectVision 3D linking
7. **Week 6**: Dashboard analytics, Reports
8. **Week 7**: Testing suite, Docker, deployment
9. **Week 8**: Polish, documentation, demo preparation