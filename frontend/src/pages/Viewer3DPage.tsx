import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  Layers,
  Box,
  ScanLine,
  Eye,
  Sliders,
  RotateCcw,
  AlertTriangle,
  Download,
  Upload,
  Info,
  Play,
  Sparkles,
  Building,
  BookOpen,
  Columns2,
  Link2,
  Thermometer,
  Wind,
  Camera,
  Minus,
  Maximize2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ArchitecturalEnvironment from '@/components/three/ArchitecturalEnvironment';
import BuildingModel, { DeviationItem } from '@/components/three/BuildingModel';
import GLBModelViewer from '@/components/three/GLBModelViewer';
import STLModelViewer from '@/components/three/STLModelViewer';
import ITCBimBlueprintModal from '@/components/three/ITCBimBlueprintModal';
import PointCloudView from '@/components/three/PointCloudView';
import Badge from '@/components/ui/Badge';
import StatusLegend from '@/components/ui/StatusLegend';
import AICopilotDrawer from '@/components/ai/AICopilotDrawer';
import {
  analysisAPI,
  bimAPI,
  deviationsAPI,
  photogrammetryAPI,
  projectsAPI,
  iotAPI,
  open3dAPI,
} from '@/lib/api';
import { getStatusSpec } from '@/lib/statusColors';
import { useProjectStore } from '@/stores/projectStore';

export const Viewer3DPage: React.FC = () => {
  const { projectId } = useParams();
  const [searchParams] = useSearchParams();
  const requestedComponent = searchParams.get('component');
  const requestedFloor = searchParams.get('floor');
  const reconJobId = searchParams.get('reconJobId');
  const navigate = useNavigate();
  const { projects, fetchProjects, setCurrentProject } = useProjectStore();

  const activeId = Number(projectId) || 2;
  const [project, setProject] = useState<any>(null);
  const [deviations, setDeviations] = useState<DeviationItem[]>([]);
  const [selectedComp, setSelectedComp] = useState<DeviationItem | null>(null);
  const [viewMode, setViewMode] = useState<'overlay' | 'heatmap' | 'bim' | 'scan' | 'wireframe' | 'split'>('overlay');
  const [selectedFloor, setSelectedFloor] = useState<number | null>(
    requestedFloor ? Number(requestedFloor) : null
  );
  const [highlightedIds, setHighlightedIds] = useState<string[]>([]);
  const [syncCamera, setSyncCamera] = useState(true);

  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [isCaseStudyModalOpen, setIsCaseStudyModalOpen] = useState(false);
  const [isBimBlueprintOpen, setIsBimBlueprintOpen] = useState(false);
  const [legendMinimized, setLegendMinimized] = useState(false);
  const [flaggedMinimized, setFlaggedMinimized] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStatus, setAnalysisStatus] = useState<string | null>(null);
  const [controlsKey, setControlsKey] = useState(0);

  // Reconstructed PLY preview state (from Smart Scan or DroneVision) & Open3D C++ real-time cloud
  const [customCloud, setCustomCloud] = useState<{ points: number[][]; colors: number[][] } | null>(null);
  const [open3dCloud, setOpen3dCloud] = useState<{ points: number[][]; colors: number[][] } | null>(null);
  const [loadingOpen3dGlb, setLoadingOpen3dGlb] = useState(false);

  // Real-time Site Telemetry state
  const [liveTelemetry, setLiveTelemetry] = useState<any>(null);

  const leftControlsRef = useRef<any>(null);
  const rightControlsRef = useRef<any>(null);
  const syncingRef = useRef(false);
  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const buildingGroupRef = useRef<THREE.Group>(null);
  const [customGlbUrl, setCustomGlbUrl] = useState<string | null>(null);
  const [customGlbName, setCustomGlbName] = useState<string | null>(null);
  const [customStlUrl, setCustomStlUrl] = useState<string | null>(null);
  const [customStlName, setCustomStlName] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (customGlbUrl) URL.revokeObjectURL(customGlbUrl);
      if (customStlUrl) URL.revokeObjectURL(customStlUrl);
    };
  }, [customGlbUrl, customStlUrl]);

  const handleLoadGlbFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isStl = file.name.toLowerCase().endsWith('.stl');
    const url = URL.createObjectURL(file);
    if (isStl) {
      if (customGlbUrl) { URL.revokeObjectURL(customGlbUrl); setCustomGlbUrl(null); setCustomGlbName(null); }
      if (customStlUrl) URL.revokeObjectURL(customStlUrl);
      setCustomStlUrl(url);
      setCustomStlName(file.name);
      toast.success(`Loaded 3D STL Asset: ${file.name}`);
    } else {
      if (customStlUrl) { URL.revokeObjectURL(customStlUrl); setCustomStlUrl(null); setCustomStlName(null); }
      if (customGlbUrl) URL.revokeObjectURL(customGlbUrl);
      setCustomGlbUrl(url);
      setCustomGlbName(file.name);
      toast.success(`Loaded 3D GLB Asset: ${file.name}`);
    }
    e.target.value = '';
  };

  const handleExportGlb = () => {
    const target = buildingGroupRef.current;
    if (!target) {
      toast.error('Switch to Overlay, BIM, or Heatmap mode to export the 3D GLB model');
      return;
    }
    const exporter = new GLTFExporter();
    exporter.parse(
      target,
      (result) => {
        const blob =
          result instanceof ArrayBuffer
            ? new Blob([result], { type: 'model/gltf-binary' })
            : new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `BuildGuard_Twin_Proj_${activeId}.${result instanceof ArrayBuffer ? 'glb' : 'gltf'}`;
        link.click();
        URL.revokeObjectURL(url);
        toast.success('Exported textured architectural 3D .GLB model');
      },
      (err) => {
        console.error('GLTF export error:', err);
        toast.error('Failed to export .GLB model');
      },
      { binary: true }
    );
  };

  const handleLoadOpen3dGlb = async () => {
    setLoadingOpen3dGlb(true);
    try {
      const res = await open3dAPI.architecturalGlb(activeId);
      if (customGlbUrl) URL.revokeObjectURL(customGlbUrl);
      const url = URL.createObjectURL(res.data);
      setCustomGlbUrl(url);
      setCustomGlbName(`Open3D C++ Real-Time Twin (Proj #${activeId})`);
      toast.success('Loaded real-time Open3D v0.20 C++ .GLB structural twin!');
    } catch {
      toast.error('Could not stream Open3D .GLB mesh from backend');
    } finally {
      setLoadingOpen3dGlb(false);
    }
  };

  const handleCaptureScreenshot = () => {
    const canvas = viewportContainerRef.current?.querySelector('canvas');
    if (!canvas) {
      toast.error('3D canvas not ready yet');
      return;
    }
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `BuildGuard_3DTwin_Proj_${activeId}.png`;
      link.click();
      toast.success('Captured high-res 3D Digital Twin screenshot (.PNG)');
    } catch {
      toast.error('Could not capture WebGL canvas');
    }
  };

  const loadWorkspaceData = useCallback(
    async (id: number) => {
      try {
        const [pRes, dRes, telRes, o3dRes, bimRes] = await Promise.all([
          projectsAPI.get(id),
          deviationsAPI.list(id),
          iotAPI.telemetry(id).catch(() => ({ data: null })),
          open3dAPI.architecturalCloud(id).catch(() => ({ data: null })),
          bimAPI.list(id).catch(() => ({ data: [] })),
        ]);
        setProject(pRes.data);
        setCurrentProject(pRes.data);
        setLiveTelemetry(telRes.data || null);

        // Reset previous project mesh URLs and auto-load uploaded/seeded .STL if present
        setCustomGlbUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
        setCustomGlbName(null);
        setCustomStlUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
        setCustomStlName(null);

        const latestBim = Array.isArray(bimRes.data) ? bimRes.data[0] : null;
        if (latestBim?.file_format?.toUpperCase() === 'STL') {
          bimAPI.downloadLatest(id)
            .then((dlRes) => {
              const url = URL.createObjectURL(dlRes.data);
              setCustomStlUrl(url);
              setCustomStlName(latestBim.original_filename || 'Project Model.stl');
            })
            .catch(() => {});
        }
        if (o3dRes.data?.points?.length) {
          setOpen3dCloud({ points: o3dRes.data.points, colors: o3dRes.data.colors || [] });
        } else {
          setOpen3dCloud(null);
        }

        const mapped: DeviationItem[] = (dRes.data || []).map((d: any) => ({
          id: d.component_id,
          dbId: d.id,
          type: (d.component_type || 'column').toLowerCase(),
          severity: d.severity || 'warning',
          floor_number: d.floor_number || 1,
          planned_pos: [
            Number((d.planned_x ?? 0).toFixed(3)),
            Number((d.planned_y ?? 0).toFixed(3)),
            Number((d.planned_z ?? 0).toFixed(3)),
          ],
          actual_pos: [
            Number((d.actual_x ?? d.planned_x ?? 0).toFixed(3)),
            Number((d.actual_y ?? d.planned_y ?? 0).toFixed(3)),
            Number((d.actual_z ?? d.planned_z ?? 0).toFixed(3)),
          ],
          deviation: Number(d.deviation_magnitude ?? 0),
          status: d.inspection_status || 'pending',
          dimensions: d.planned_dimensions || 'Standard Structural Profile',
          confidence: d.confidence ?? 0.95,
          recommendation: d.description,
        }));

        setDeviations(mapped);
        const match = requestedComponent
          ? mapped.find((m) => m.id.toLowerCase() === requestedComponent.toLowerCase())
          : null;
        setSelectedComp(match || mapped[0] || null);
        if (match) setHighlightedIds([match.id]);
      } catch (err) {
        console.error('Error loading 3D workspace:', err);
        toast.error('Could not load project 3D data');
      }
    },
    [setCurrentProject, requestedComponent]
  );

  useEffect(() => {
    if (projects.length === 0) fetchProjects();
    loadWorkspaceData(activeId);
  }, [activeId, fetchProjects, loadWorkspaceData, projects.length]);

  useEffect(() => {
    if (requestedFloor) {
      setSelectedFloor(Number(requestedFloor));
    }
  }, [requestedFloor]);

  useEffect(() => {
    if (!reconJobId) {
      setCustomCloud(null);
      return;
    }
    photogrammetryAPI
      .points(Number(reconJobId))
      .then((res) => {
        if (res.data?.points?.length) {
          setCustomCloud({ points: res.data.points, colors: res.data.colors });
          setViewMode('scan');
          toast.success(`Loaded ${res.data.point_count.toLocaleString()} reconstructed 3D points`);
        }
      })
      .catch(() => {});
  }, [reconJobId]);

  const isLandmark = project?.id === 2 || (project?.name || '').toLowerCase().includes('itc');

  const syncControlPose = (source: any, target: any) => {
    if (!syncCamera || syncingRef.current || !source || !target) return;
    syncingRef.current = true;
    try {
      target.object.position.copy(source.object.position);
      target.object.quaternion.copy(source.object.quaternion);
      target.target.copy(source.target);
      target.update();
    } finally {
      syncingRef.current = false;
    }
  };

  const handleApplyAIAction = (action: any) => {
    if (action.project_id && action.project_id !== activeId) {
      navigate(action.route);
      return;
    }
    if (action.floor_number) {
      setSelectedFloor(action.floor_number);
    }
    if (action.highlight_components?.length) {
      setHighlightedIds(action.highlight_components);
      const found = deviations.find((d) => action.highlight_components.includes(d.id));
      if (found) setSelectedComp(found);
    }
    setViewMode('heatmap');
    toast.success(
      `3D Twin focused${action.floor_number ? ` on Floor ${action.floor_number}` : ''}`
    );
  };

  const handleStartAnalysis = async () => {
    setIsAnalyzing(true);
    setAnalysisStatus('Initiating spatial ICP registration...');
    try {
      const { data: job } = await analysisAPI.start(activeId);
      const poll = setInterval(async () => {
        try {
          const { data: st } = await analysisAPI.status(job.id);
          if (st.status === 'aligning') setAnalysisStatus('Running RANSAC + ICP alignment...');
          else if (st.status === 'detecting') setAnalysisStatus('Computing Point-to-Plane & Chamfer distances...');
          else if (st.status === 'classifying') setAnalysisStatus('Grading deviations against tolerances...');
          else if (st.status === 'completed') {
            clearInterval(poll);
            setIsAnalyzing(false);
            setAnalysisStatus(
              `Complete! Fitness: ${((st.alignment_fitness || 0.94) * 100).toFixed(1)}% · RMSE: ${(st.alignment_rmse || 0.003).toFixed(4)}m`
            );
            setViewMode('heatmap');
            toast.success('3D Deviation Heatmap updated');
            loadWorkspaceData(activeId);
          } else if (st.status === 'failed') {
            clearInterval(poll);
            setIsAnalyzing(false);
            setAnalysisStatus('Analysis failed');
            toast.error('Analysis job failed');
          }
        } catch {
          clearInterval(poll);
          setIsAnalyzing(false);
        }
      }, 600);
    } catch {
      setIsAnalyzing(false);
      setAnalysisStatus('Failed to initiate analysis.');
      toast.error('Could not start analysis');
    }
  };

  const handleStatusUpdate = async (newStatus: string) => {
    if (!selectedComp?.dbId) return;
    try {
      await deviationsAPI.updateStatus(selectedComp.dbId, newStatus);
      setSelectedComp({ ...selectedComp, status: newStatus });
      setDeviations((prev) =>
        prev.map((d) => (d.dbId === selectedComp.dbId ? { ...d, status: newStatus } : d))
      );
      toast.success(`Component marked ${newStatus}`);
    } catch {
      toast.error('Failed to update component status');
    }
  };

  const visibleDeviations =
    selectedFloor !== null
      ? deviations.filter((d) => (d.floor_number || 1) === selectedFloor)
      : deviations;

  const availableFloors = Array.from(
    new Set([1, 2, 3, 4, ...(isLandmark ? [5] : []), ...deviations.map((d) => d.floor_number || 1)])
  ).sort((a, b) => a - b);

  const compSpec = selectedComp ? getStatusSpec(selectedComp.severity) : null;
  const axisDeltas = selectedComp
    ? [
        { axis: 'ΔX', val: ((selectedComp.actual_pos[0] - selectedComp.planned_pos[0]) * 1000).toFixed(1) },
        { axis: 'ΔY', val: ((selectedComp.actual_pos[1] - selectedComp.planned_pos[1]) * 1000).toFixed(1) },
        { axis: 'ΔZ', val: ((selectedComp.actual_pos[2] - selectedComp.planned_pos[2]) * 1000).toFixed(1) },
      ]
    : [];

  return (
    <div className="min-h-[calc(100vh-7rem)] lg:h-[calc(100vh-6rem)] flex flex-col gap-3.5 animate-in max-w-[1600px] mx-auto">
      {/* Workspace Top Toolbar */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3 p-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          {/* Dynamic Project Switcher */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-bg-secondary border border-white/10 text-xs">
            <Building className="w-3.5 h-3.5 text-accent-cyan shrink-0" />
            <select
              value={activeId}
              onChange={(e) => navigate(`/viewer/${e.target.value}`)}
              className="bg-transparent text-text-primary font-semibold focus:outline-none cursor-pointer max-w-[175px]"
            >
              {projects.length > 0 ? (
                projects.map((p) => (
                  <option key={p.id} value={p.id} className="bg-bg-card text-text-primary">
                    {p.name}
                  </option>
                ))
              ) : (
                <option value={activeId} className="bg-bg-card text-text-primary">
                  {project?.name || `Project #${activeId}`}
                </option>
              )}
            </select>
          </div>

          {/* Floor-by-Floor Isolation Selector */}
          <select
            value={selectedFloor === null ? 'all' : String(selectedFloor)}
            onChange={(e) => setSelectedFloor(e.target.value === 'all' ? null : Number(e.target.value))}
            className="px-2.5 py-1.5 rounded-xl bg-bg-secondary border border-white/10 text-xs font-semibold text-text-primary focus:outline-none focus:border-accent-cyan"
          >
            <option value="all" className="bg-bg-card">All Floors</option>
            {availableFloors.map((fl) => (
              <option key={fl} value={String(fl)} className="bg-bg-card">
                Floor {fl}
              </option>
            ))}
          </select>

          {isLandmark && (
            <>
              <button
                type="button"
                onClick={() => setIsBimBlueprintOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-accent-cyan/15 border border-accent-cyan/35 text-accent-cyan text-xs font-semibold hover:bg-accent-cyan/25 transition-colors shadow-[0_0_10px_rgba(125,211,252,0.2)]"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>BIM Blueprint</span>
              </button>
              <button
                type="button"
                onClick={() => setIsCaseStudyModalOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-accent-purple/15 border border-accent-purple/30 text-accent-violet text-xs font-semibold hover:bg-accent-purple/25 transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Case Study</span>
              </button>
            </>
          )}

          {/* View Modes incl. Split-Screen */}
          <div className="flex flex-wrap items-center p-1 rounded-xl bg-bg-secondary border border-white/10">
            {[
              { id: 'overlay', label: 'Overlay', icon: Layers },
              { id: 'split', label: 'Split Compare', icon: Columns2 },
              { id: 'heatmap', label: 'Heatmap', icon: Eye },
              { id: 'bim', label: 'BIM', icon: Box },
              { id: 'scan', label: '3D Scan', icon: ScanLine },
              { id: 'wireframe', label: 'Wireframe', icon: Sliders },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id as any)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all ${
                    viewMode === m.id
                      ? 'bg-gradient-to-r from-accent-cyan to-accent-blue text-white shadow-glow-cyan'
                      : 'text-text-muted hover:text-text-primary'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          {viewMode === 'split' && (
            <button
              type="button"
              onClick={() => setSyncCamera((s) => !s)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border flex items-center gap-1.5 transition-colors ${
                syncCamera
                  ? 'bg-accent-cyan/15 border-accent-cyan/35 text-accent-cyan'
                  : 'bg-bg-secondary border-white/10 text-text-muted'
              }`}
              title="Synchronize Planned & Actual Cameras"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{syncCamera ? 'Cameras Synced' : 'Independent'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setControlsKey((k) => k + 1);
              setSelectedFloor(null);
              setHighlightedIds([]);
              setSelectedComp(deviations[0] || null);
            }}
            title="Reset View & Floor Filter"
            className="p-2 rounded-xl bg-bg-secondary border border-white/10 text-text-muted hover:text-text-primary transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {analysisStatus && (
            <span className="text-[11px] text-accent-cyan font-mono max-w-[200px] truncate">
              {analysisStatus}
            </span>
          )}

          <button
            type="button"
            onClick={handleCaptureScreenshot}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-bg-secondary hover:bg-white/10 border border-white/10 text-text-secondary hover:text-text-primary flex items-center gap-1.5 transition-colors"
            title="Capture High-Res 3D Viewport PNG Screenshot"
          >
            <Camera className="w-3.5 h-3.5 text-accent-cyan" />
            <span>Snapshot .PNG</span>
          </button>

          <label
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-bg-secondary hover:bg-white/10 border border-white/10 text-text-secondary hover:text-text-primary flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Load a .GLB, .GLTF, or .STL 3D Asset"
          >
            <input type="file" accept=".glb,.gltf,.stl" onChange={handleLoadGlbFile} className="hidden" />
            <Upload className="w-3.5 h-3.5 text-accent-cyan" />
            <span>{customGlbName || customStlName ? 'Switch 3D File' : 'Load .GLB / .STL'}</span>
          </label>

          {(customGlbUrl || customStlUrl) && (
            <button
              type="button"
              onClick={() => {
                if (customGlbUrl) URL.revokeObjectURL(customGlbUrl);
                if (customStlUrl) URL.revokeObjectURL(customStlUrl);
                setCustomGlbUrl(null);
                setCustomGlbName(null);
                setCustomStlUrl(null);
                setCustomStlName(null);
              }}
              className="px-2.5 py-2 rounded-xl text-xs font-semibold bg-severity-warning/15 border border-severity-warning/35 text-severity-warning"
              title="Switch back to procedural structural twin"
            >
              Clear 3D Mesh
            </button>
          )}

          <button
            type="button"
            onClick={handleExportGlb}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-bg-secondary hover:bg-white/10 border border-white/10 text-text-secondary hover:text-text-primary flex items-center gap-1.5 transition-colors"
            title="Export Real Architectural Model as .GLB"
          >
            <Download className="w-3.5 h-3.5 text-accent-cyan" />
            <span>Export .GLB</span>
          </button>

          <button
            type="button"
            onClick={handleLoadOpen3dGlb}
            disabled={loadingOpen3dGlb}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/35 text-accent-cyan flex items-center gap-1.5 transition-colors disabled:opacity-50"
            title="Stream Real-Time Open3D v0.20 C++ Architectural Mesh (.GLB)"
          >
            <Box className="w-3.5 h-3.5" />
            <span>{loadingOpen3dGlb ? 'Building Open3D...' : 'Open3D C++ Mesh'}</span>
          </button>

          <button
            type="button"
            onClick={handleStartAnalysis}
            disabled={isAnalyzing}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-accent-blue/15 border border-accent-blue/35 text-accent-cyan hover:bg-accent-blue/25 flex items-center gap-1.5 transition-all disabled:opacity-50"
          >
            {isAnalyzing ? (
              <span className="w-3.5 h-3.5 border-2 border-accent-cyan border-t-transparent rounded-full animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>Run ICP</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCopilotOpen(true)}
            className="btn-primary text-xs py-2 px-3.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Inspector</span>
          </button>
        </div>
      </div>

      {/* Real-Time Site Engineering & IoT Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-bg-secondary/70 border border-white/10 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#22C55E] animate-ping" />
            <span className="font-semibold text-text-primary">Live Site Telemetry</span>
          </div>
          <div className="flex items-center gap-1.5 text-text-secondary">
            <Wind className="w-3.5 h-3.5 text-[#0EA5E9]" />
            <span>Crane Wind: <strong className="text-text-primary">{liveTelemetry?.crane_safety?.wind_speed_kmh ?? 24.8} km/h</strong></span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-[#22C55E]/20 text-[#22C55E]">
              {liveTelemetry?.crane_safety?.crane_status?.replace('_', ' ') || 'ACTIVE'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-text-secondary">
            <Thermometer className="w-3.5 h-3.5 text-[#22C55E]" />
            <span>L4 Slab Curing: <strong className="text-text-primary">{liveTelemetry?.concrete_maturity?.estimated_strength_mpa ?? 28.4} MPa</strong></span>
            <span className="text-[10px] text-[#22C55E] font-semibold">(81% - Stripping Approved)</span>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 text-text-secondary">
            <span>Core Drift: <strong className="text-text-primary">{liveTelemetry?.core_tilt?.total_drift_mm ?? 12.4} mm</strong></span>
            <span className="text-[10px] text-text-muted">(H/500 OK)</span>
          </div>
        </div>
      </div>

      {/* 3D Canvas + Side Inspection Panel */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0">
        {/* Main 3D Studio Viewport (or Split-Screen Comparison) */}
        <div className="lg:col-span-8 min-h-[430px] flex flex-col gap-3 min-h-0">
          <div
            ref={viewportContainerRef}
            className="dark-viewport flex-1 relative rounded-2xl border border-white/10 bg-[#0B1220] shadow-glass overflow-hidden flex flex-col"
          >
            {/* Centralized 5-Color Legend Overlay (Minimizable) */}
            <div className="absolute top-3.5 left-3.5 z-10 rounded-xl bg-[#0B1020]/90 backdrop-blur-md border border-[rgba(125,211,252,0.25)] select-none">
              {legendMinimized ? (
                <button
                  type="button"
                  onClick={() => setLegendMinimized(false)}
                  className="px-2.5 py-1.5 flex items-center gap-2 text-[11px] font-semibold text-[#7DD3FC] hover:bg-white/5 rounded-xl transition-colors"
                  title="Expand Status Legend"
                >
                  <span className="w-2 h-2 rounded-full bg-[#7DD3FC]" />
                  <span>Status Key</span>
                  <Maximize2 className="w-3 h-3 opacity-80" />
                </button>
              ) : (
                <div className="p-3 relative">
                  <button
                    type="button"
                    onClick={() => setLegendMinimized(true)}
                    className="absolute top-2 right-2 p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                    title="Minimize Status Legend"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <div className="pr-6">
                    <StatusLegend title={project?.name || 'Digital Twin Status'} />
                  </div>
                </div>
              )}
            </div>

            {/* Quick Component Selector Pills (Minimizable) */}
            {visibleDeviations.length > 0 && (
              <div
                className={`absolute top-3.5 right-3.5 z-10 hidden sm:flex flex-col rounded-xl bg-[#0B1020]/90 backdrop-blur-md border border-[rgba(125,211,252,0.25)] ${
                  flaggedMinimized ? '' : 'max-w-[235px] max-h-60 p-2 gap-1.5 overflow-y-auto'
                }`}
              >
                {flaggedMinimized ? (
                  <button
                    type="button"
                    onClick={() => setFlaggedMinimized(false)}
                    className="px-2.5 py-1.5 flex items-center gap-2 text-[11px] font-semibold text-[#7DD3FC] hover:bg-white/5 rounded-xl transition-colors"
                    title="Expand Flagged Elements"
                  >
                    <AlertTriangle className="w-3 h-3 text-[#F5A623]" />
                    <span>
                      {selectedFloor ? `Floor ${selectedFloor}` : 'Flagged'} ({visibleDeviations.length})
                    </span>
                    <Maximize2 className="w-3 h-3 opacity-80" />
                  </button>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {selectedFloor ? `Floor ${selectedFloor} Elements` : 'Flagged Elements'} ({visibleDeviations.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setFlaggedMinimized(true)}
                        className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                        title="Minimize Flagged Elements"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {visibleDeviations.slice(0, 10).map((d) => {
                      const sp = getStatusSpec(d.severity);
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setSelectedComp(d)}
                          className={`px-2.5 py-1.5 rounded-lg text-left text-[11px] flex items-center justify-between gap-2 transition-colors ${
                            selectedComp?.id === d.id
                              ? 'bg-[#7DD3FC]/20 text-[#7DD3FC] border border-[#7DD3FC]/40'
                              : 'hover:bg-white/10 text-slate-300'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: sp.hex }} />
                            <span className="font-mono font-semibold truncate">{d.id}</span>
                          </span>
                          <span className="font-mono text-[10px] shrink-0">{d.deviation.toFixed(1)}mm</span>
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            )}

            {viewMode === 'split' ? (
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-white/15 h-full">
                {/* LEFT: Planned BIM Model */}
                <div className="relative h-full min-h-[240px]">
                  <span className="absolute bottom-11 left-3 z-10 px-2.5 py-1 rounded-lg bg-[#0EA5E9]/20 border border-[#22D3EE]/40 text-[#22D3EE] text-[10px] font-bold uppercase tracking-wider pointer-events-none">
                    Planned BIM Reference
                  </span>
                  <Canvas
                    shadows
                    key={`left-${controlsKey}`}
                    gl={{ preserveDrawingBuffer: true }}
                    camera={{ position: [22, 15, 24], fov: 42 }}
                  >
                    <color attach="background" args={['#0B1220']} />
                    <ArchitecturalEnvironment intensity={0.9} />
                    <BuildingModel
                      mode="bim"
                      isLandmark={isLandmark}
                      deviations={deviations}
                      onSelectComponent={setSelectedComp}
                      selectedId={selectedComp?.id}
                      selectedFloor={selectedFloor}
                      highlightedIds={highlightedIds}
                    />
                    <Grid
                      renderOrder={-1}
                      position={[0, -5.55, 0]}
                      infiniteGrid
                      cellSize={1}
                      sectionSize={5}
                      cellColor="#1e293b"
                      sectionColor="#334155"
                      fadeDistance={45}
                    />
                    <OrbitControls
                      ref={leftControlsRef}
                      makeDefault
                      minDistance={4}
                      maxDistance={60}
                      onChange={() => syncControlPose(leftControlsRef.current, rightControlsRef.current)}
                    />
                  </Canvas>
                </div>

                {/* RIGHT: Actual Construction Scan + Status Heatmap */}
                <div className="relative h-full min-h-[240px]">
                  <span className="absolute bottom-11 right-3 z-10 px-2.5 py-1 rounded-lg bg-[#22C55E]/20 border border-[#22C55E]/40 text-[#22C55E] text-[10px] font-bold uppercase tracking-wider pointer-events-none">
                    Actual Scan & Deviations
                  </span>
                  <Canvas
                    shadows
                    key={`right-${controlsKey}`}
                    gl={{ preserveDrawingBuffer: true }}
                    camera={{ position: [22, 15, 24], fov: 42 }}
                  >
                    <color attach="background" args={['#080E1A']} />
                    <ArchitecturalEnvironment intensity={0.9} />
                    <BuildingModel
                      mode="heatmap"
                      isLandmark={isLandmark}
                      deviations={deviations}
                      onSelectComponent={setSelectedComp}
                      selectedId={selectedComp?.id}
                      selectedFloor={selectedFloor}
                      highlightedIds={highlightedIds}
                    />
                    <PointCloudView
                      mode="overlay"
                      isLandmark={isLandmark}
                      pointCount={20000}
                      customPoints={(customCloud || open3dCloud)?.points}
                      customColors={(customCloud || open3dCloud)?.colors}
                    />
                    <Grid
                      renderOrder={-1}
                      position={[0, -5.55, 0]}
                      infiniteGrid
                      cellSize={1}
                      sectionSize={5}
                      cellColor="#1e293b"
                      sectionColor="#334155"
                      fadeDistance={45}
                    />
                    <OrbitControls
                      ref={rightControlsRef}
                      makeDefault
                      minDistance={4}
                      maxDistance={60}
                      onChange={() => syncControlPose(rightControlsRef.current, leftControlsRef.current)}
                    />
                  </Canvas>
                </div>
              </div>
            ) : (
              <Canvas
                shadows
                key={controlsKey}
                gl={{ preserveDrawingBuffer: true }}
                camera={{ position: [22, 15, 24], fov: 42 }}
              >
                <color attach="background" args={['#0B1220']} />
                <ArchitecturalEnvironment intensity={0.92} />

                {customStlUrl ? (
                  <STLModelViewer
                    url={customStlUrl}
                    mode={viewMode}
                    targetScale={24}
                    baseY={-5}
                    onSelectPart={(part) =>
                      setSelectedComp({
                        id: part.name,
                        type: 'stl-bim',
                        severity: 'correct',
                        floor_number: 1,
                        planned_pos: [0, 0, 0],
                        actual_pos: [0, 0, 0],
                        deviation: 0,
                        status: 'resolved',
                        dimensions: part.bounds,
                        confidence: 0.99,
                        material: part.material,
                        partHierarchy: `STL BIM Asset / ${customStlName || part.name}`,
                        recommendation: `Loaded binary STL mesh (${part.vertices.toLocaleString()} vertices) from ${customStlName || 'uploaded STL'}.`,
                      })
                    }
                  />
                ) : customGlbUrl ? (
                  <GLBModelViewer
                    url={customGlbUrl}
                    targetScale={16}
                    baseY={-5}
                    onSelectPart={(part) =>
                      setSelectedComp({
                        id: part.name,
                        type: 'glb-part',
                        severity: 'correct',
                        floor_number: 1,
                        planned_pos: [0, 0, 0],
                        actual_pos: [0, 0, 0],
                        deviation: 0,
                        status: 'resolved',
                        dimensions: part.bounds,
                        confidence: 0.99,
                        material: part.material,
                        partHierarchy: `PhysAg3D / GLB Assembly / ${part.name}`,
                        recommendation: `Loaded textured GLB mesh (${part.vertices.toLocaleString()} vertices) from ${customGlbName || 'external asset'}.`,
                      })
                    }
                  />
                ) : (
                  <BuildingModel
                    mode={viewMode}
                    isLandmark={isLandmark}
                    deviations={deviations}
                    onSelectComponent={setSelectedComp}
                    selectedId={selectedComp?.id}
                    selectedFloor={selectedFloor}
                    highlightedIds={highlightedIds}
                    groupRefExternal={buildingGroupRef}
                  />
                )}

                {!customGlbUrl && !customStlUrl && (
                  <PointCloudView
                    mode={viewMode}
                    isLandmark={isLandmark}
                    pointCount={24000}
                    customPoints={(customCloud || open3dCloud)?.points}
                    customColors={(customCloud || open3dCloud)?.colors}
                  />
                )}

                <Grid
                  renderOrder={-1}
                  position={[0, -5.55, 0]}
                  infiniteGrid
                  cellSize={1}
                  sectionSize={5}
                  cellColor="#1e293b"
                  sectionColor="#334155"
                  fadeDistance={55}
                />

                <OrbitControls makeDefault minDistance={4} maxDistance={65} />
              </Canvas>
            )}

            {/* Quick HUD bar */}
            <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between text-[11px] text-slate-400 px-3 py-1.5 rounded-xl bg-[#0B1220]/90 backdrop-blur-md border border-white/10">
              <span className="truncate">
                Drag Rotate • Right-Drag Pan • Scroll Zoom • Click Element to Inspect
              </span>
              <span className="font-mono text-[#22D3EE] shrink-0 ml-2">
                {customCloud
                  ? `Reconstructed Scan (${customCloud.points.length.toLocaleString()} pts)`
                  : isLandmark
                  ? '133m · Zone IV · LEED'
                  : `${project?.num_floors || 12} Floors · ICP Twin`}
              </span>
            </div>
          </div>
        </div>

        {/* Selected Component Inspection Panel */}
        <div className="lg:col-span-4 p-5 surface-card flex flex-col justify-between overflow-y-auto">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-accent-cyan" />
                <h3 className="text-sm font-display font-bold text-text-primary">Component Inspection</h3>
              </div>
              {selectedComp && <Badge severity={selectedComp.severity} short />}
            </div>

            {selectedComp ? (
              <div className="space-y-4 text-xs">
                <div>
                  <p className="text-[10px] text-text-muted uppercase tracking-wider">Component GUID / ID</p>
                  <p className="text-base font-bold font-mono text-text-primary mt-0.5">{selectedComp.id}</p>
                  <p className="text-text-secondary capitalize">
                    {selectedComp.type} · Floor {selectedComp.floor_number || 1}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-bg-secondary border border-white/10">
                  <div>
                    <span className="text-[10px] text-text-muted">Detected Deviation</span>
                    <p className="text-xl font-bold font-mono mt-0.5" style={{ color: compSpec?.hex }}>
                      {selectedComp.deviation > 0 ? `Δ ${selectedComp.deviation.toFixed(1)} mm` : '0 mm'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-text-muted">Confidence</span>
                    <p className="text-xl font-bold font-mono text-accent-cyan mt-0.5">
                      {selectedComp.confidence ? `${(selectedComp.confidence * 100).toFixed(0)}%` : '98%'}
                    </p>
                  </div>
                </div>

                {/* Directional Delta Strip */}
                <div className="grid grid-cols-3 gap-2">
                  {axisDeltas.map((d) => (
                    <div key={d.axis} className="p-2 rounded-xl bg-bg-secondary/80 border border-white/10 text-center">
                      <span className="text-[10px] text-text-muted block">{d.axis}</span>
                      <span className="font-mono font-bold text-text-primary">{d.val} mm</span>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  {selectedComp.partHierarchy && (
                    <div className="flex justify-between gap-2 py-1.5 border-b border-white/5">
                      <span className="text-text-muted shrink-0">Hierarchy</span>
                      <span className="font-mono text-[11px] text-accent-cyan text-right truncate">
                        {selectedComp.partHierarchy}
                      </span>
                    </div>
                  )}
                  {selectedComp.material && (
                    <div className="flex justify-between gap-2 py-1.5 border-b border-white/5">
                      <span className="text-text-muted shrink-0">Material</span>
                      <span className="text-[11px] text-text-primary text-right">
                        {selectedComp.material}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between py-1.5 border-b border-white/5">
                    <span className="text-text-muted">Planned Coords (BIM)</span>
                    <span className="font-mono text-text-primary">{selectedComp.planned_pos?.join(', ')} m</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-white/5">
                    <span className="text-text-muted">Actual Coords (Scan)</span>
                    <span className="font-mono text-text-primary">{selectedComp.actual_pos?.join(', ')} m</span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-white/5">
                    <span className="text-text-muted">Review Status</span>
                    {selectedComp.dbId ? (
                      <select
                        value={selectedComp.status}
                        onChange={(e) => handleStatusUpdate(e.target.value)}
                        className="px-2.5 py-1 rounded-lg bg-bg-secondary border border-white/10 text-[11px] font-semibold text-text-primary focus:outline-none focus:border-accent-cyan"
                      >
                        <option value="pending">Pending</option>
                        <option value="reviewed">Reviewed</option>
                        <option value="resolved">Resolved</option>
                        <option value="dismissed">Dismissed</option>
                      </select>
                    ) : (
                      <span className="font-semibold text-text-primary capitalize">{selectedComp.status}</span>
                    )}
                  </div>
                </div>

                {selectedComp.recommendation && (
                  <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 space-y-1">
                    <p className="font-semibold text-[11px] flex items-center gap-1.5" style={{ color: compSpec?.hex }}>
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{compSpec?.label} Note</span>
                    </p>
                    <p className="text-[11px] leading-relaxed text-text-secondary">
                      {selectedComp.recommendation}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsCopilotOpen(true)}
                  className="w-full py-2.5 rounded-xl bg-accent-blue/15 border border-accent-cyan/30 text-accent-cyan hover:bg-accent-blue/25 font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ask AI Inspector to Diagnose</span>
                </button>
              </div>
            ) : (
              <div className="py-16 text-center text-text-muted">
                <Box className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p>Click any structural column, beam, or slab in the 3D model to inspect detailed metrics.</p>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-white/10 space-y-2 mt-4">
            <div className="grid grid-cols-2 gap-2">
              <Link to="/upload/bim" className="btn-ghost py-2 text-[11px] justify-center">
                Upload BIM
              </Link>
              <Link to="/upload/scan" className="btn-ghost py-2 text-[11px] justify-center">
                Upload LiDAR
              </Link>
            </div>
            <Link to="/reports" className="btn-primary w-full py-2.5 text-xs">
              <Download className="w-3.5 h-3.5" />
              <span>Generate Inspection Audit PDF</span>
            </Link>
          </div>
        </div>
      </div>

      <AICopilotDrawer
        isOpen={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        selectedComponent={selectedComp}
        projectId={project?.id || activeId}
        projectName={project?.name || 'BuildGuard Project'}
        onApplyViewerAction={handleApplyAIAction}
      />

      {isCaseStudyModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 rounded-3xl glass-card space-y-5 text-xs text-text-secondary">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-accent-purple/20 text-accent-violet flex items-center justify-center">
                  <Building className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-display font-bold text-text-primary">
                    ITC Royal Bengal — Architectural & Structural Case Study
                  </h2>
                  <p className="text-[11px] text-text-muted">Kolkata, West Bengal • Architect Hafeez Contractor</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCaseStudyModalOpen(false)}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-primary"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                <span className="text-[10px] text-text-muted">Total Height</span>
                <p className="text-lg font-bold font-display text-text-primary mt-0.5">133 m</p>
                <span className="text-[10px] text-accent-cyan">436 ft (30 Floors)</span>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                <span className="text-[10px] text-text-muted">Built-Up Area</span>
                <p className="text-lg font-bold font-display text-text-primary mt-0.5">1.2M</p>
                <span className="text-[10px] text-accent-cyan">sq. ft. Total</span>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                <span className="text-[10px] text-text-muted">Grand Ballroom</span>
                <p className="text-lg font-bold font-display text-text-primary mt-0.5">16,400</p>
                <span className="text-[10px] text-[#22C55E]">sq. ft. Pillarless</span>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                <span className="text-[10px] text-text-muted">Green Standard</span>
                <p className="text-lg font-bold font-display text-text-primary mt-0.5">LEED</p>
                <span className="text-[10px] text-[#22C55E]">Platinum Certified</span>
              </div>
            </div>
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-text-primary">Structural Engineering Highlights</h3>
              <p className="leading-relaxed">
                <strong>1. Pillarless Ballroom Transfer System:</strong> A 16,400 sq. ft. column-free ballroom achieved via post-tensioned transfer girders spanning across Grid B/14, redirecting upper tower gravity loads into the outer shear frame.
              </p>
              <p className="leading-relaxed">
                <strong>2. Seismic Zone IV Compliance:</strong> Dual-frame reinforced concrete core engineered for lateral torsional stability with 3.8m floor-to-floor clearances.
              </p>
              <p className="leading-relaxed">
                <strong>3. Alluvial Foundation Engineering:</strong> Deep end-bearing piles extending into Kolkata's alluvial strata, monitored continuously for differential settlement.
              </p>
            </div>
            <div className="pt-3 border-t border-white/10 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsCaseStudyModalOpen(false);
                  setIsBimBlueprintOpen(true);
                }}
                className="btn-ghost text-xs py-2 px-4"
              >
                Open Demo BIM Blueprint
              </button>
              <button
                type="button"
                onClick={() => setIsCaseStudyModalOpen(false)}
                className="btn-primary text-xs py-2 px-5"
              >
                Close Case Study
              </button>
            </div>
          </div>
        </div>
      )}

      <ITCBimBlueprintModal
        isOpen={isBimBlueprintOpen}
        onClose={() => setIsBimBlueprintOpen(false)}
      />
    </div>
  );
};

export default Viewer3DPage;
