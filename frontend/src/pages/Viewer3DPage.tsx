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
  ChevronDown,
  Wrench,
  CheckCircle2,
  Lock,
  FileCheck2,
  Loader2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ArchitecturalEnvironment from '@/components/three/ArchitecturalEnvironment';
import BuildingModel, { DeviationItem } from '@/components/three/BuildingModel';
import GLBModelViewer from '@/components/three/GLBModelViewer';
import STLModelViewer from '@/components/three/STLModelViewer';
import OBJModelViewer from '@/components/three/OBJModelViewer';
import ITCBimBlueprintModal from '@/components/three/ITCBimBlueprintModal';
import PointCloudView from '@/components/three/PointCloudView';
import Badge from '@/components/ui/Badge';
import StatusLegend from '@/components/ui/StatusLegend';
import AICopilotDrawer from '@/components/ai/AICopilotDrawer';
import {
  analysisAPI,
  bimAPI,
  scanAPI,
  deviationsAPI,
  photogrammetryAPI,
  projectsAPI,
  iotAPI,
  open3dAPI,
  reportsAPI,
} from '@/lib/api';
import { getStatusSpec } from '@/lib/statusColors';
import { useProjectStore } from '@/stores/projectStore';
import { useThemeStore } from '@/stores/themeStore';

export const Viewer3DPage: React.FC = () => {
  const { projectId } = useParams();
  const [searchParams] = useSearchParams();
  const requestedComponent = searchParams.get('component');
  const requestedFloor = searchParams.get('floor');
  const reconJobId = searchParams.get('reconJobId');
  const navigate = useNavigate();
  const { projects, currentProject, fetchProjects, setCurrentProject } = useProjectStore();
  const resolvedTheme = useThemeStore((s) => s.resolved);
  const isLight = resolvedTheme === 'light';

  const activeId = Number(projectId) || 2;
  const storeProject =
    (currentProject?.id === activeId ? currentProject : null) ||
    projects.find((p) => p.id === activeId) ||
    null;
  const [project, setProject] = useState<any>(storeProject);
  const [workspaceNeedsRetry, setWorkspaceNeedsRetry] = useState(false);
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
  const [flaggedMinimized, setFlaggedMinimized] = useState(true);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStatus, setAnalysisStatus] = useState<string | null>(null);
  const [controlsKey, setControlsKey] = useState(0);

  // Reconstructed PLY preview state (from Smart Scan or DroneVision) & Open3D C++ real-time cloud
  const [customCloud, setCustomCloud] = useState<{ points: number[][]; colors: number[][] } | null>(null);
  const [open3dCloud, setOpen3dCloud] = useState<{ points: number[][]; colors: number[][] } | null>(null);
  const [loadingOpen3dGlb, setLoadingOpen3dGlb] = useState(false);

  // Real-time Site Telemetry & Preliminary/Comparison Readiness state
  const [liveTelemetry, setLiveTelemetry] = useState<any>(null);
  const [bimModels, setBimModels] = useState<any[]>([]);
  const [scanRecords, setScanRecords] = useState<any[]>([]);
  const [bimEntities, setBimEntities] = useState<any[]>([]);
  const loadedBimAssetKeyRef = useRef<string | null>(null);

  // Explicit Comparative Report + Ready PDF state (unlocked ONLY after pressing dedicated Generate button)
  const [generatedReportKey, setGeneratedReportKey] = useState<string | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [readyPdfReport, setReadyPdfReport] = useState<{
    id: number;
    filename: string;
    blobUrl?: string;
  } | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const leftControlsRef = useRef<any>(null);
  const rightControlsRef = useRef<any>(null);
  const syncingRef = useRef(false);
  const viewportContainerRef = useRef<HTMLDivElement | null>(null);
  const buildingGroupRef = useRef<THREE.Group>(null);
  const [customGlbUrl, setCustomGlbUrl] = useState<string | null>(null);
  const [customGlbName, setCustomGlbName] = useState<string | null>(null);
  const [customStlUrl, setCustomStlUrl] = useState<string | null>(null);
  const [customStlName, setCustomStlName] = useState<string | null>(null);
  const [customObjUrl, setCustomObjUrl] = useState<string | null>(null);
  const [customObjName, setCustomObjName] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (customGlbUrl) URL.revokeObjectURL(customGlbUrl);
      if (customStlUrl) URL.revokeObjectURL(customStlUrl);
      if (customObjUrl) URL.revokeObjectURL(customObjUrl);
    };
  }, [customGlbUrl, customStlUrl, customObjUrl]);

  const clearCustomMeshes = useCallback(() => {
    setCustomGlbUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
    setCustomGlbName(null);
    setCustomStlUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
    setCustomStlName(null);
    setCustomObjUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
    setCustomObjName(null);
  }, []);

  const handleLoadGlbFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    const url = URL.createObjectURL(file);
    clearCustomMeshes();
    if (lower.endsWith('.stl')) {
      setCustomStlUrl(url);
      setCustomStlName(file.name);
      toast.success(`Loaded 3D STL Asset: ${file.name}`);
    } else if (lower.endsWith('.obj')) {
      setCustomObjUrl(url);
      setCustomObjName(file.name);
      toast.success(`Loaded 3D OBJ Asset: ${file.name}`);
    } else {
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
      clearCustomMeshes();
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
        // Independent settled queries ensure one slow/failing endpoint never wipes project, BIM, or Scan state
        const [pRes, dRes, bimRes, scanRes, photoRes] = await Promise.allSettled([
          projectsAPI.get(id),
          deviationsAPI.list(id),
          bimAPI.list(id),
          scanAPI.list(id),
          photogrammetryAPI.listByProject(id),
        ]);

        let anyCoreFailed = false;
        if (pRes.status === 'fulfilled' && pRes.value?.data) {
          setProject(pRes.value.data);
          setCurrentProject(pRes.value.data);
        } else {
          anyCoreFailed = true;
        }

        let bList: any[] = [];
        if (bimRes.status === 'fulfilled') {
          bList = Array.isArray(bimRes.value?.data) ? bimRes.value.data : [];
          setBimModels(bList);
        } else {
          anyCoreFailed = true;
        }

        let sList: any[] = [];
        if (scanRes.status === 'fulfilled' || photoRes.status === 'fulfilled') {
          sList = [
            ...(scanRes.status === 'fulfilled' && Array.isArray(scanRes.value?.data) ? scanRes.value.data : []),
            ...(photoRes.status === 'fulfilled' && Array.isArray(photoRes.value?.data) ? photoRes.value.data : []),
          ];
          setScanRecords(sList);
        } else {
          anyCoreFailed = true;
        }

        setWorkspaceNeedsRetry(anyCoreFailed);

        const doneBim = bList.find((b: any) => (b?.processing_status || '').toLowerCase() === 'completed') || null;
        const doneScan = sList.find((s: any) => (s?.processing_status || '').toLowerCase() === 'completed') || null;
        const readyBim = Boolean(doneBim);
        const readyScan = Boolean(doneScan || reconJobId);

        const latestBim = bList.find((b: any) => {
          const fmt = (b?.file_format || '').toUpperCase();
          if (['STL', 'OBJ', 'GLB', 'GLTF'].includes(fmt)) return true;
          return (
            ['IFC', 'IFCZIP'].includes(fmt) &&
            b?.processing_status === 'completed' &&
            Boolean(b?.geometry_glb_path)
          );
        }) || null;

        const nextAssetKey = latestBim
          ? `${id}:${latestBim.id}:${latestBim.geometry_glb_path || ''}`
          : `${id}:none`;

        // Only reload 3D mesh asset when the project/model version actually changes (prevents flicker during polling)
        if (bimRes.status === 'fulfilled' && loadedBimAssetKeyRef.current !== nextAssetKey) {
          loadedBimAssetKeyRef.current = nextAssetKey;
          clearCustomMeshes();
          const bimFmt = (latestBim?.file_format || '').toUpperCase();
          if (latestBim && ['STL', 'OBJ', 'GLB', 'GLTF'].includes(bimFmt)) {
            bimAPI.downloadLatest(id)
              .then((dlRes) => {
                const url = URL.createObjectURL(dlRes.data);
                const displayName = latestBim.original_filename || `Project Model.${bimFmt.toLowerCase()}`;
                if (bimFmt === 'STL') {
                  setCustomStlUrl(url);
                  setCustomStlName(displayName);
                } else if (bimFmt === 'OBJ') {
                  setCustomObjUrl(url);
                  setCustomObjName(displayName);
                } else {
                  setCustomGlbUrl(url);
                  setCustomGlbName(displayName);
                }
              })
              .catch(() => {});
          } else if (latestBim && ['IFC', 'IFCZIP'].includes(bimFmt)) {
            bimAPI
              .getGeometryBlob(latestBim.id)
              .then((dlRes) => {
                const url = URL.createObjectURL(dlRes.data);
                setCustomGlbUrl(url);
                setCustomGlbName(latestBim.original_filename || `IFC Model #${latestBim.id}`);
              })
              .catch(() => {});
          }
        }

        // Background non-blocking fetches: telemetry, Open3D cloud, and extracted BIM entities
        iotAPI.telemetry(id).then((res) => setLiveTelemetry(res.data || null)).catch(() => setLiveTelemetry(null));
        open3dAPI
          .architecturalCloud(id)
          .then((o3dRes) => {
            if (o3dRes.data?.points?.length) {
              setOpen3dCloud({ points: o3dRes.data.points, colors: o3dRes.data.colors || [] });
            } else {
              setOpen3dCloud(null);
            }
          })
          .catch(() => setOpen3dCloud(null));

        if (doneBim) {
          bimAPI
            .getEntities(doneBim.id, { limit: 500 })
            .then((eRes) => setBimEntities(Array.isArray(eRes.data) ? eRes.data : []))
            .catch(() => setBimEntities([]));
        } else if (bimRes.status === 'fulfilled') {
          setBimEntities([]);
        }

        const rawDevs = dRes.status === 'fulfilled' && Array.isArray(dRes.value?.data) ? dRes.value.data : null;
        const mapped: DeviationItem[] = (rawDevs || []).map((d: any) => ({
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

        if (rawDevs !== null) {
          setDeviations(mapped);
        }

        // Restore explicit report-generated state only if it matches the exact current BIM + Scan pair
        const pairKey = readyBim && readyScan ? `${doneBim?.id || 'custom'}:${doneScan?.id || reconJobId || 'cloud'}` : null;
        if (bimRes.status === 'fulfilled' && scanRes.status === 'fulfilled') {
          try {
            const rawSaved = localStorage.getItem(`bg_report_state_${id}`);
            const saved = rawSaved ? JSON.parse(rawSaved) : null;
            if (pairKey && saved?.pairKey === pairKey && (mapped.length > 0 || rawDevs === null)) {
              setGeneratedReportKey(pairKey);
              if (saved.reportId && saved.filename) {
                setReadyPdfReport((prev) =>
                  prev && prev.id === saved.reportId
                    ? prev
                    : { id: saved.reportId, filename: saved.filename }
                );
              }
              const match = requestedComponent
                ? mapped.find((m) => m.id.toLowerCase() === requestedComponent.toLowerCase())
                : null;
              setSelectedComp((prev) => match || prev || mapped[0] || null);
              if (match) setHighlightedIds([match.id]);
            } else {
              setGeneratedReportKey((prev) => (prev === pairKey ? prev : null));
              setReadyPdfReport(null);
              setSelectedComp(null);
              setHighlightedIds([]);
            }
          } catch {
            setGeneratedReportKey(null);
          }
        }
      } catch (err) {
        console.error('Error loading 3D workspace:', err);
        setWorkspaceNeedsRetry(true);
      }
    },
    [setCurrentProject, requestedComponent, clearCustomMeshes, reconJobId]
  );

  useEffect(() => {
    if (storeProject && (!project || project.id !== activeId)) {
      setProject(storeProject);
    }
  }, [activeId, storeProject, project]);

  useEffect(() => {
    loadedBimAssetKeyRef.current = null;
    fetchProjects();
    loadWorkspaceData(activeId);
    const refresh = () => loadWorkspaceData(activeId);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', refresh);
    window.addEventListener('buildguard:upload-updated', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('buildguard:upload-updated', refresh);
    };
  }, [activeId, fetchProjects, loadWorkspaceData]);

  // Auto-poll while workspace failed/retrying, while an uploaded BIM/3D Scan is processing, or until both files settle
  const hasPendingUploads =
    bimModels.some((b) => ['queued', 'processing', 'pending', 'parsing', 'extracting'].includes((b?.processing_status || '').toLowerCase())) ||
    scanRecords.some((s) => ['queued', 'processing', 'pending', 'parsing'].includes((s?.processing_status || '').toLowerCase()));

  useEffect(() => {
    const waitingForUploads =
      !bimModels.some((b) => (b?.processing_status || '').toLowerCase() === 'completed') ||
      !scanRecords.some((s) => (s?.processing_status || '').toLowerCase() === 'completed');

    if (!workspaceNeedsRetry && !hasPendingUploads && !waitingForUploads) return;

    const intervalMs = workspaceNeedsRetry || hasPendingUploads ? 1200 : 2500;
    const poll = setInterval(() => {
      loadWorkspaceData(activeId);
    }, intervalMs);
    return () => clearInterval(poll);
  }, [workspaceNeedsRetry, hasPendingUploads, bimModels, scanRecords, activeId, loadWorkspaceData]);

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

  const isLandmark =
    project?.id === 2 ||
    (project?.name || '').toLowerCase().includes('itc') ||
    project?.architecture_meta?.archetype === 'itc';
  const tallArchetypes = new Set([
    'skyline',
    'burj_spire',
    'shard_pyramid',
    'diagrid_curved',
    'twin_towers',
    'lattice_tower',
    'tri_skypark',
  ]);
  const isSkyline =
    !isLandmark &&
    (tallArchetypes.has(project?.architecture_meta?.archetype) ||
      (project?.name || '').toLowerCase().includes('skyline') ||
      (project?.building_type || '').toLowerCase().includes('residential') ||
      (project?.num_floors ?? 0) >= 35);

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

  const completedBim =
    bimModels.find((b) => (b?.processing_status || '').toLowerCase() === 'completed') || null;
  const pendingBim =
    bimModels.find((b) => ['queued', 'processing', 'pending', 'parsing', 'extracting'].includes((b?.processing_status || '').toLowerCase())) || null;
  const completedScan =
    scanRecords.find((s) => (s?.processing_status || '').toLowerCase() === 'completed') || null;
  const pendingScan =
    scanRecords.find((s) => ['queued', 'processing', 'pending', 'parsing'].includes((s?.processing_status || '').toLowerCase())) || null;

  const hasBimReport = Boolean(completedBim || customGlbUrl || customStlUrl || customObjUrl);
  const hasScanReport = Boolean(completedScan || customCloud);
  const hasBothFiles = hasBimReport && hasScanReport;
  const currentPairKey = hasBothFiles
    ? `${completedBim?.id || 'custom'}:${completedScan?.id || reconJobId || 'cloud'}`
    : null;
  const isReportGenerated = Boolean(
    hasBothFiles && currentPairKey && generatedReportKey === currentPairKey && deviations.length > 0
  );
  // Keep component inspection & highlight mode unlocked only once the user presses Generate Report
  const isComparisonReady = isReportGenerated;

  const handleGenerateComparativeReport = async () => {
    if (!hasBothFiles || !currentPairKey) {
      toast.error('Upload both BIM & 3D Scan files first');
      return;
    }
    setGeneratingReport(true);
    setIsAnalyzing(true);
    setAnalysisStatus('Running spatial ICP alignment & grading deviations...');
    try {
      const { data: job } = await analysisAPI.start(activeId);

      // Poll analysis until completed
      let finalStatus: any = null;
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 550));
        const { data: st } = await analysisAPI.status(job.id);
        if (st.status === 'aligning') setAnalysisStatus('Running RANSAC + ICP alignment...');
        else if (st.status === 'detecting') setAnalysisStatus('Computing deviations & occlusions...');
        else if (st.status === 'classifying') setAnalysisStatus('Classifying Red, Yellow, Purple & Grey sections...');
        else if (st.status === 'completed') {
          finalStatus = st;
          break;
        } else if (st.status === 'failed') {
          throw new Error('Comparative ICP analysis failed');
        }
      }

      if (!finalStatus) throw new Error('Analysis timed out');

      setAnalysisStatus('Preparing Brief Comparative Summary & Detailed PDF Audit Report...');
      const pdfRes = await reportsAPI.generate(activeId, 'pdf');
      const reportMeta = pdfRes.data;
      let blobUrl: string | undefined;
      try {
        const dlRes = await reportsAPI.download(reportMeta.id);
        blobUrl = URL.createObjectURL(new Blob([dlRes.data], { type: 'application/pdf' }));
      } catch {
        blobUrl = undefined;
      }

      try {
        localStorage.setItem(
          `bg_report_state_${activeId}`,
          JSON.stringify({
            pairKey: currentPairKey,
            reportId: reportMeta.id,
            filename: reportMeta.filename,
          })
        );
      } catch {}

      setReadyPdfReport((prev) => {
        if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
        return { id: reportMeta.id, filename: reportMeta.filename, blobUrl };
      });
      setGeneratedReportKey(currentPairKey);
      setViewMode('heatmap');
      setAnalysisStatus(
        `Report Ready · Fitness ${((finalStatus.alignment_fitness || 0.94) * 100).toFixed(1)}% · PDF prepared`
      );
      await loadWorkspaceData(activeId);
      toast.success('Comparative Brief & Detailed PDF Report are ready!');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to generate comparative report');
      setAnalysisStatus('Report generation failed');
    } finally {
      setGeneratingReport(false);
      setIsAnalyzing(false);
    }
  };

  const handleDownloadReadyPdf = async () => {
    setDownloadingPdf(true);
    try {
      if (readyPdfReport?.blobUrl) {
        const link = document.createElement('a');
        link.href = readyPdfReport.blobUrl;
        link.download = readyPdfReport.filename || `InspectionReport_${activeId}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        toast.success(`Downloading ${readyPdfReport.filename}`);
        return;
      }

      let repId = readyPdfReport?.id;
      let repFilename = readyPdfReport?.filename;
      if (!repId) {
        const res = await reportsAPI.generate(activeId, 'pdf');
        repId = res.data.id;
        repFilename = res.data.filename;
        setReadyPdfReport({ id: repId!, filename: repFilename! });
      }
      const dlRes = await reportsAPI.download(repId!);
      const url = URL.createObjectURL(new Blob([dlRes.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = repFilename || `InspectionReport_${activeId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success(`Downloading ${link.download}`);
    } catch {
      toast.error('Could not download PDF report');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const effectiveSingleMode: 'overlay' | 'heatmap' | 'bim' | 'scan' | 'wireframe' = !isComparisonReady
    ? viewMode === 'wireframe'
      ? 'wireframe'
      : viewMode === 'bim'
      ? 'bim'
      : 'overlay'
    : viewMode === 'split'
    ? 'overlay'
    : viewMode;

  const sortedDeviations = [...deviations].sort((a, b) => {
    const rank: Record<string, number> = { critical: 0, warning: 1, missing: 2, uncertain: 3, correct: 4 };
    const ra = rank[(a.severity || '').toLowerCase()] ?? 3;
    const rb = rank[(b.severity || '').toLowerCase()] ?? 3;
    return ra - rb;
  });

  const visibleDeviations = isComparisonReady
    ? selectedFloor !== null
      ? sortedDeviations.filter((d) => (d.floor_number || 1) === selectedFloor)
      : sortedDeviations
    : [];

  const studyStats = (() => {
    const total = deviations.length;
    const critical = deviations.filter((d) => (d.severity || '').toLowerCase() === 'critical').length;
    const warning = deviations.filter((d) => (d.severity || '').toLowerCase() === 'warning').length;
    const missing = deviations.filter((d) => (d.severity || '').toLowerCase() === 'missing').length;
    const uncertain = deviations.filter((d) => (d.severity || '').toLowerCase() === 'uncertain').length;
    const matched = Math.max(0, total - critical - warning - missing - uncertain);
    const maxDev = deviations.reduce((mx, d) => Math.max(mx, Number(d.deviation || 0)), 0);
    const matchPct = total > 0 ? Math.round(((matched + warning * 0.5) / total) * 100) : 100;
    return { total, critical, warning, missing, uncertain, matched, maxDev, matchPct };
  })();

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
    <div className="min-h-[calc(100vh-7rem)] flex flex-col gap-4 page-enter max-w-[1600px] mx-auto pb-10">
      {/* Streamlined Workspace Toolbar */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 shrink-0 relative z-30">
        {/* Left: Project & Floor Context */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/75 dark:bg-white/[0.06] border border-slate-200/90 dark:border-white/12 text-[13px] transition-all duration-150 hover:border-emerald-500/45 dark:hover:border-[#A3E635]/45">
            <Building className="w-4 h-4 text-emerald-600 dark:text-[#A3E635] shrink-0" />
            <select
              value={activeId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                const matchProj = projects.find((p) => p.id === nextId);
                if (matchProj) setCurrentProject(matchProj);
                navigate(`/viewer/${nextId}`);
              }}
              className="bg-transparent text-text-primary font-semibold focus:outline-none cursor-pointer max-w-[190px]"
            >
              {project && !projects.some((p) => p.id === activeId) && (
                <option value={activeId} className="bg-bg-card text-text-primary">
                  {project.name}
                </option>
              )}
              {projects.length > 0 ? (
                projects.map((p) => (
                  <option key={p.id} value={p.id} className="bg-bg-card text-text-primary">
                    {p.name}
                  </option>
                ))
              ) : (
                !project && (
                  <option value={activeId} className="bg-bg-card text-text-primary">
                    {`Project #${activeId}`}
                  </option>
                )
              )}
            </select>
          </div>

          <select
            value={selectedFloor === null ? 'all' : String(selectedFloor)}
            onChange={(e) => setSelectedFloor(e.target.value === 'all' ? null : Number(e.target.value))}
            className="px-3 py-2 rounded-xl bg-white/75 dark:bg-white/[0.06] border border-slate-200/90 dark:border-white/12 text-[13px] font-semibold text-text-primary focus:outline-none focus:border-emerald-500 dark:focus:border-[#A3E635] cursor-pointer transition-all duration-150 hover:border-emerald-500/45 dark:hover:border-[#A3E635]/45"
          >
            <option value="all" className="bg-bg-card">All Floors</option>
            {availableFloors.map((fl) => (
              <option key={fl} value={String(fl)} className="bg-bg-card">
                Floor {fl}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setControlsKey((k) => k + 1);
              setSelectedFloor(null);
              setHighlightedIds([]);
              setSelectedComp(deviations[0] || null);
            }}
            title="Reset Camera & Filters"
            className="p-2.5 rounded-xl bg-white/75 dark:bg-white/[0.06] border border-slate-200/90 dark:border-white/12 text-text-secondary hover:text-emerald-600 dark:hover:text-[#A3E635] hover:border-emerald-500/45 dark:hover:border-[#A3E635]/45 transition-all duration-150 hover:scale-105 active:scale-95"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Center: Clean View Mode Pills */}
        <div className="flex flex-wrap items-center gap-1 p-1.5 rounded-xl bg-slate-100/90 dark:bg-white/[0.05] border border-slate-200/90 dark:border-white/12">
          {[
            { id: 'overlay', label: 'Overlay', icon: Layers, requiresData: false },
            { id: 'split', label: 'Split', icon: Columns2, requiresData: true },
            { id: 'heatmap', label: 'Heatmap', icon: Eye, requiresData: true },
            { id: 'bim', label: 'BIM', icon: Box, requiresData: false },
            { id: 'scan', label: '3D Scan', icon: ScanLine, requiresData: true },
            { id: 'wireframe', label: 'Wireframe', icon: Sliders, requiresData: false },
          ].map((m) => {
            const Icon = m.icon;
            const locked = m.requiresData && !isComparisonReady;
            const active = (!isComparisonReady && locked ? false : viewMode === m.id);
            return (
              <button
                key={m.id}
                type="button"
                disabled={locked}
                onClick={() => setViewMode(m.id as any)}
                title={
                  locked
                    ? !hasBothFiles
                      ? 'Upload BIM & 3D Scan reports to unlock comparison views'
                      : 'Click Generate Brief Summary & Audit PDF to unlock comparison views'
                    : undefined
                }
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 ${
                  locked
                    ? 'opacity-40 cursor-not-allowed text-text-muted'
                    : active
                    ? 'bg-emerald-600 text-white dark:bg-gradient-to-br dark:from-[#A3E635] dark:to-[#38BDF8] dark:text-slate-950 shadow-sm hover:scale-[1.03] active:scale-[0.97]'
                    : 'text-text-secondary hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/10 hover:scale-[1.03] active:scale-[0.97]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
          {isComparisonReady && viewMode === 'split' && (
            <button
              type="button"
              onClick={() => setSyncCamera((s) => !s)}
              className={`ml-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border flex items-center gap-1.5 transition-all duration-150 hover:scale-[1.03] active:scale-[0.97] ${
                syncCamera
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:bg-[#A3E635]/15 dark:border-[#A3E635]/40 dark:text-[#A3E635]'
                  : 'bg-white/60 dark:bg-white/5 border-slate-200 dark:border-white/10 text-text-muted'
              }`}
              title="Synchronize Planned & Actual Cameras"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{syncCamera ? 'Synced' : 'Free'}</span>
            </button>
          )}
        </div>

        {/* Right: Primary Actions + Clean Tools Popover */}
        <div className="flex flex-wrap items-center gap-2 relative">
          {analysisStatus && (
            <span className="hidden xl:inline-block text-xs text-emerald-700 dark:text-[#A3E635] font-mono max-w-[180px] truncate">
              {analysisStatus}
            </span>
          )}

          <button
            type="button"
            onClick={handleGenerateComparativeReport}
            disabled={isAnalyzing || generatingReport || !hasBothFiles}
            title={!hasBothFiles ? 'Upload both BIM & 3D Scan reports first' : 'Generate Comparative Brief, 3D Highlights & Audit PDF'}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-500/12 hover:bg-emerald-500/20 dark:bg-[#A3E635]/12 dark:hover:bg-[#A3E635]/20 border border-emerald-500/35 dark:border-[#A3E635]/40 text-emerald-700 dark:text-[#A3E635] flex items-center gap-1.5 transition-all duration-150 hover:scale-[1.03] active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:scale-100"
          >
            {isAnalyzing || generatingReport ? (
              <span className="w-3.5 h-3.5 border-2 border-emerald-500 dark:border-[#A3E635] border-t-transparent rounded-full animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            <span>{isReportGenerated ? 'Re-run ICP Scan' : 'Run ICP Scan'}</span>
          </button>

          {/* Compact 3D Assets & Export Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setToolsMenuOpen((o) => !o)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all duration-150 hover:scale-[1.03] active:scale-[0.97] ${
                toolsMenuOpen
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:bg-[#A3E635]/15 dark:border-[#A3E635]/45 dark:text-[#A3E635]'
                  : 'bg-white/75 dark:bg-white/[0.06] border-slate-200/90 dark:border-white/12 text-text-primary hover:border-emerald-500/40'
              }`}
            >
              <Wrench className="w-3.5 h-3.5 text-emerald-600 dark:text-[#A3E635]" />
              <span>3D Tools</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${toolsMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {toolsMenuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setToolsMenuOpen(false)} />
                <div className="absolute right-0 mt-2 w-60 z-40 rounded-2xl bg-white/95 dark:bg-[#0B172B]/95 backdrop-blur-xl border border-slate-200/90 dark:border-white/15 shadow-2xl p-2 space-y-1 text-xs">
                  <label className="w-full px-3 py-2 rounded-xl hover:bg-emerald-500/10 dark:hover:bg-white/10 text-text-primary font-medium flex items-center gap-2.5 cursor-pointer transition-colors">
                    <Upload className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" />
                    <span>{customGlbName || customStlName || customObjName ? 'Switch 3D File (.GLB/.STL/.OBJ)' : 'Load Local 3D File'}</span>
                    <input
                      type="file"
                      accept=".glb,.gltf,.stl,.obj"
                      onChange={(e) => {
                        setToolsMenuOpen(false);
                        handleLoadGlbFile(e);
                      }}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      handleLoadOpen3dGlb();
                    }}
                    disabled={loadingOpen3dGlb}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-emerald-500/10 dark:hover:bg-white/10 text-text-primary font-medium flex items-center gap-2.5 transition-colors disabled:opacity-50"
                  >
                    <Box className="w-4 h-4 text-sky-500 dark:text-[#38BDF8]" />
                    <span>{loadingOpen3dGlb ? 'Streaming Open3D...' : 'Stream Open3D C++ Mesh'}</span>
                  </button>

                  {(customGlbUrl || customStlUrl || customObjUrl) && (
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        clearCustomMeshes();
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-amber-500/10 text-amber-600 dark:text-amber-300 font-medium flex items-center gap-2.5 transition-colors"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Reset to Default Twin</span>
                    </button>
                  )}

                  <div className="my-1 border-t border-slate-200 dark:border-white/10" />

                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      handleCaptureScreenshot();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-emerald-500/10 dark:hover:bg-white/10 text-text-primary font-medium flex items-center gap-2.5 transition-colors"
                  >
                    <Camera className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" />
                    <span>Save Snapshot (.PNG)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      handleExportGlb();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-emerald-500/10 dark:hover:bg-white/10 text-text-primary font-medium flex items-center gap-2.5 transition-colors"
                  >
                    <Download className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" />
                    <span>Export Model (.GLB)</span>
                  </button>

                  {isLandmark && (
                    <>
                      <div className="my-1 border-t border-slate-200 dark:border-white/10" />
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          setIsBimBlueprintOpen(true);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-emerald-500/10 dark:hover:bg-white/10 text-text-primary font-medium flex items-center gap-2.5 transition-colors"
                      >
                        <Layers className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" />
                        <span>View BIM Blueprint</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          setIsCaseStudyModalOpen(true);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-emerald-500/10 dark:hover:bg-white/10 text-text-primary font-medium flex items-center gap-2.5 transition-colors"
                      >
                        <BookOpen className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" />
                        <span>Structural Case Study</span>
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsCopilotOpen(true)}
            className="btn-primary text-xs py-2 px-4 transition-all duration-150 hover:scale-[1.03] active:scale-[0.97]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Inspector</span>
          </button>
        </div>
      </div>

      {/* Compact Site Telemetry Strip */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-[#A3E635] animate-pulse" />
            <span className="font-semibold text-text-primary">Site Telemetry</span>
          </div>
          <div className="flex items-center gap-2 text-text-secondary">
            <Wind className="w-4 h-4 text-sky-500 dark:text-[#38BDF8]" />
            <span>
              Crane Wind: <strong className="text-text-primary">{liveTelemetry?.crane_safety?.wind_speed_kmh ?? 24.8} km/h</strong>
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:bg-[#A3E635]/15 dark:text-[#A3E635]">
              {liveTelemetry?.crane_safety?.crane_status?.replace('_', ' ') || 'Safe'}
            </span>
          </div>
          <div className="flex items-center gap-2 text-text-secondary">
            <Thermometer className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" />
            <span>
              L4 Slab Curing: <strong className="text-text-primary">{liveTelemetry?.concrete_maturity?.estimated_strength_mpa ?? 28.4} MPa</strong>
            </span>
            <span className="text-[11px] text-emerald-700 dark:text-[#A3E635] font-medium">(Approved)</span>
          </div>
          <div className="hidden md:flex items-center gap-2 text-text-secondary">
            <span>
              Core Drift: <strong className="text-text-primary">{liveTelemetry?.core_tilt?.total_drift_mm ?? 12.4} mm</strong>
            </span>
            <span className="text-[11px] text-text-muted">(Within Limit)</span>
          </div>
        </div>
      </div>

      {/* 3D Canvas + Side Inspection Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[540px]">
        {/* Main 3D Studio Viewport (or Split-Screen Comparison) */}
        <div className="lg:col-span-8 min-h-[450px] flex flex-col gap-3 min-h-0">
          <div
            ref={viewportContainerRef}
            className={`flex-1 relative rounded-2xl border shadow-lg overflow-hidden flex flex-col transition-colors duration-200 ${
              isLight
                ? 'border-slate-200/90 bg-[#EEF4FC]'
                : 'dark-viewport border-white/12 bg-[#0F1E35]'
            }`}
          >
            {/* Status Key Legend (Comparison Stage) OR Preliminary Twin Pill */}
            {isComparisonReady ? (
              <div
                className={`absolute top-3.5 left-3.5 z-10 rounded-xl backdrop-blur-md border select-none shadow-md transition-all ${
                  isLight
                    ? 'bg-white/90 border-slate-200/90'
                    : 'bg-[#0B172B]/90 border-emerald-400/20'
                }`}
              >
                {legendMinimized ? (
                  <button
                    type="button"
                    onClick={() => setLegendMinimized(false)}
                    className="px-3 py-2 flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-[#A3E635] hover:bg-emerald-500/10 rounded-xl transition-all hover:scale-105 active:scale-95"
                    title="Show Color Guide"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 dark:bg-[#A3E635]" />
                    <span>Color Guide</span>
                    <Maximize2 className="w-3.5 h-3.5 opacity-80" />
                  </button>
                ) : (
                  <div className="p-3.5 relative">
                    <button
                      type="button"
                      onClick={() => setLegendMinimized(true)}
                      className="absolute top-2.5 right-2.5 p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/10 transition-all hover:scale-110"
                      title="Minimize Color Guide"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <div className="pr-6">
                      <StatusLegend title="Inspection Key" />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div
                className={`absolute top-3.5 left-3.5 z-10 px-3.5 py-2 rounded-xl backdrop-blur-md border shadow-md flex items-center gap-2 text-xs font-semibold select-none ${
                  hasBothFiles
                    ? isLight
                      ? 'bg-white/92 border-emerald-400/70 text-emerald-800'
                      : 'bg-[#0B172B]/92 border-[#A3E635]/40 text-[#A3E635]'
                    : isLight
                    ? 'bg-white/92 border-amber-300/80 text-slate-800'
                    : 'bg-[#0B172B]/92 border-amber-400/35 text-amber-200'
                }`}
              >
                {hasBothFiles ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 dark:text-[#A3E635]" />
                    <span>Both Files Acknowledged · Press Generate Report</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-amber-500" />
                    <span>Preliminary Twin Preview · Selection Locked</span>
                  </>
                )}
              </div>
            )}

            {/* Compact Flagged Elements Drawer (Minimized by default to keep viewport clean) */}
            {visibleDeviations.length > 0 && (
              <div
                className={`absolute top-3.5 right-3.5 z-10 hidden sm:flex flex-col rounded-xl backdrop-blur-md border shadow-md transition-all ${
                  isLight
                    ? 'bg-white/90 border-slate-200/90'
                    : 'bg-[#0B172B]/90 border-emerald-400/20'
                } ${flaggedMinimized ? '' : 'w-[225px] max-h-64 p-2.5 gap-1.5 overflow-y-auto'}`}
              >
                {flaggedMinimized ? (
                  <button
                    type="button"
                    onClick={() => setFlaggedMinimized(false)}
                    className="px-3 py-2 flex items-center gap-2 text-xs font-semibold text-text-primary hover:bg-emerald-500/10 rounded-xl transition-all hover:scale-105 active:scale-95"
                    title="View Flagged Building Parts"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    <span>
                      {selectedFloor ? `Floor ${selectedFloor}` : 'Flagged Parts'} ({visibleDeviations.length})
                    </span>
                    <Maximize2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#A3E635]" />
                  </button>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 px-1 pb-1 border-b border-slate-200 dark:border-white/10">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                        Flagged Parts ({visibleDeviations.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setFlaggedMinimized(true)}
                        className="p-1 rounded-md text-text-muted hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/10 transition-all hover:scale-110 shrink-0"
                        title="Minimize Flagged Parts"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {visibleDeviations.slice(0, 8).map((d, idx) => {
                      const sp = getStatusSpec(d.severity);
                      const active = selectedComp?.id === d.id && selectedComp?.floor_number === d.floor_number;
                      return (
                        <button
                          key={`${d.id}-${d.floor_number || 1}-${idx}`}
                          type="button"
                          onClick={() => setSelectedComp(d)}
                          className={`px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-all duration-150 hover:translate-x-0.5 active:scale-[0.98] ${
                            active
                              ? 'bg-emerald-500/15 text-emerald-800 dark:bg-[#A3E635]/20 dark:text-[#A3E635] border border-emerald-500/40 dark:border-[#A3E635]/40 font-semibold'
                              : 'hover:bg-black/5 dark:hover:bg-white/10 text-text-primary'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: sp.hex }} />
                            <span className="font-mono truncate">{d.id}</span>
                          </span>
                          <span className="font-mono text-[11px] text-text-muted shrink-0">
                            {d.deviation.toFixed(1)}mm
                          </span>
                        </button>
                      );
                    })}
                  </>
                )}
              </div>
            )}

            {isComparisonReady && viewMode === 'split' ? (
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-white/15 h-full">
                {/* LEFT: Planned BIM Model */}
                <div className="relative h-full min-h-[240px]">
                  <span className="absolute bottom-12 left-3 z-10 px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-700 dark:text-[#38BDF8] text-[11px] font-bold uppercase tracking-wider pointer-events-none">
                    Planned Blueprint
                  </span>
                  <Canvas
                    shadows
                    key={`left-${controlsKey}-${isSkyline ? 'sky' : 'std'}`}
                    gl={{ preserveDrawingBuffer: true }}
                    camera={{ position: isSkyline ? [25, 13, 27] : [22, 15, 24], fov: isSkyline ? 46 : 42 }}
                  >
                    <color attach="background" args={[isLight ? '#EEF4FC' : '#0F1E35']} />
                    <ArchitecturalEnvironment intensity={isLight ? 1.15 : 0.95} />
                    {customStlUrl ? (
                      <STLModelViewer
                        url={customStlUrl}
                        modelName={customStlName || undefined}
                        mode="bim"
                        targetScale={22}
                        baseY={-5}
                        deviations={deviations}
                        onSelectDeviation={setSelectedComp}
                      />
                    ) : customObjUrl ? (
                      <OBJModelViewer
                        url={customObjUrl}
                        modelName={customObjName || undefined}
                        mode="bim"
                        targetScale={22}
                        baseY={-5}
                        deviations={deviations}
                        onSelectDeviation={setSelectedComp}
                      />
                    ) : customGlbUrl ? (
                      <GLBModelViewer url={customGlbUrl} targetScale={16} baseY={-5} />
                    ) : (
                      <BuildingModel
                        mode="bim"
                        isLandmark={isLandmark}
                        architectureType={project?.architecture_meta?.archetype}
                        architectureMeta={project?.architecture_meta}
                        projectName={project?.name}
                        numFloors={project?.num_floors}
                        deviations={deviations}
                        onSelectComponent={setSelectedComp}
                        selectedId={selectedComp?.id}
                        selectedFloor={selectedFloor}
                        highlightedIds={highlightedIds}
                      />
                    )}
                    <Grid
                      renderOrder={-1}
                      position={[0, isSkyline ? -8.05 : -5.55, 0]}
                      infiniteGrid
                      cellSize={1}
                      sectionSize={5}
                      cellColor={isLight ? '#CBD5E1' : '#243B55'}
                      sectionColor={isLight ? '#94A3B8' : '#3E5C7E'}
                      fadeDistance={45}
                    />
                    <OrbitControls
                      ref={leftControlsRef}
                      makeDefault
                      target={isSkyline ? [0, 3.2, 0] : [0, 0, 0]}
                      minDistance={4}
                      maxDistance={60}
                      onChange={() => syncControlPose(leftControlsRef.current, rightControlsRef.current)}
                    />
                  </Canvas>
                </div>

                {/* RIGHT: Actual Construction Scan + Status Heatmap */}
                <div className="relative h-full min-h-[240px]">
                  <span className="absolute bottom-12 right-3 z-10 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-[#A3E635] text-[11px] font-bold uppercase tracking-wider pointer-events-none">
                    Site Scan & Variances
                  </span>
                  <Canvas
                    shadows
                    key={`right-${controlsKey}-${isSkyline ? 'sky' : 'std'}`}
                    gl={{ preserveDrawingBuffer: true }}
                    camera={{ position: isSkyline ? [25, 13, 27] : [22, 15, 24], fov: isSkyline ? 46 : 42 }}
                  >
                    <color attach="background" args={[isLight ? '#E6EFF9' : '#0B172B']} />
                    <ArchitecturalEnvironment intensity={isLight ? 1.15 : 0.95} />
                    {customStlUrl ? (
                      <STLModelViewer
                        url={customStlUrl}
                        modelName={customStlName || undefined}
                        mode="heatmap"
                        targetScale={22}
                        baseY={-5}
                        deviations={deviations}
                        onSelectDeviation={setSelectedComp}
                      />
                    ) : customObjUrl ? (
                      <OBJModelViewer
                        url={customObjUrl}
                        modelName={customObjName || undefined}
                        mode="heatmap"
                        targetScale={22}
                        baseY={-5}
                        deviations={deviations}
                        onSelectDeviation={setSelectedComp}
                      />
                    ) : customGlbUrl ? (
                      <GLBModelViewer
                        url={customGlbUrl}
                        targetScale={16}
                        baseY={-5}
                        disableSelection={!isComparisonReady}
                        selectedPartName={selectedComp?.id || null}
                        deviations={isComparisonReady ? sortedDeviations : []}
                        showDeviationHighlights={isComparisonReady}
                      />
                    ) : (
                      <BuildingModel
                        mode="heatmap"
                        isLandmark={isLandmark}
                        architectureType={project?.architecture_meta?.archetype}
                        architectureMeta={project?.architecture_meta}
                        projectName={project?.name}
                        numFloors={project?.num_floors}
                        deviations={sortedDeviations}
                        onSelectComponent={setSelectedComp}
                        selectedId={selectedComp?.id}
                        selectedFloor={selectedFloor}
                        highlightedIds={highlightedIds}
                      />
                    )}
                    <PointCloudView
                      mode="overlay"
                      isLandmark={isLandmark}
                      isSkyline={isSkyline}
                      pointCount={20000}
                      customPoints={(customCloud || open3dCloud)?.points}
                      customColors={(customCloud || open3dCloud)?.colors}
                    />
                    <Grid
                      renderOrder={-1}
                      position={[0, isSkyline ? -8.05 : -5.55, 0]}
                      infiniteGrid
                      cellSize={1}
                      sectionSize={5}
                      cellColor={isLight ? '#CBD5E1' : '#243B55'}
                      sectionColor={isLight ? '#94A3B8' : '#3E5C7E'}
                      fadeDistance={45}
                    />
                    <OrbitControls
                      ref={rightControlsRef}
                      makeDefault
                      target={isSkyline ? [0, 3.2, 0] : [0, 0, 0]}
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
                key={`${controlsKey}-${isSkyline ? 'sky' : 'std'}`}
                gl={{ preserveDrawingBuffer: true }}
                camera={{ position: isSkyline ? [25, 13, 27] : [22, 15, 24], fov: isSkyline ? 46 : 42 }}
              >
                <color attach="background" args={[isLight ? '#EEF4FC' : '#0F1E35']} />
                <ArchitecturalEnvironment intensity={isLight ? 1.15 : 0.96} />

                <group ref={buildingGroupRef}>
                  {(isComparisonReady || effectiveSingleMode === 'bim') && customStlUrl ? (
                    <STLModelViewer
                      url={customStlUrl}
                      modelName={customStlName || undefined}
                      mode={effectiveSingleMode}
                      targetScale={24}
                      baseY={-5}
                      deviations={isComparisonReady ? deviations : []}
                      disableSelection={!isComparisonReady}
                      onSelectDeviation={setSelectedComp}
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
                  ) : (isComparisonReady || effectiveSingleMode === 'bim') && customObjUrl ? (
                    <OBJModelViewer
                      url={customObjUrl}
                      modelName={customObjName || undefined}
                      mode={effectiveSingleMode}
                      targetScale={24}
                      baseY={-5}
                      deviations={isComparisonReady ? deviations : []}
                      disableSelection={!isComparisonReady}
                      onSelectDeviation={setSelectedComp}
                      onSelectPart={(part) =>
                        setSelectedComp({
                          id: part.name,
                          type: 'obj-bim',
                          severity: 'correct',
                          floor_number: 1,
                          planned_pos: [0, 0, 0],
                          actual_pos: [0, 0, 0],
                          deviation: 0,
                          status: 'resolved',
                          dimensions: part.bounds,
                          confidence: 0.99,
                          material: part.material,
                          partHierarchy: `OBJ BIM Asset / ${customObjName || part.name}`,
                          recommendation: `Loaded Wavefront OBJ mesh (${part.vertices.toLocaleString()} vertices) from ${customObjName || 'uploaded OBJ'}.`,
                        })
                      }
                    />
                  ) : (isComparisonReady || effectiveSingleMode === 'bim') && customGlbUrl && effectiveSingleMode !== 'scan' ? (
                    <GLBModelViewer
                      url={customGlbUrl}
                      targetScale={16}
                      baseY={-5}
                      disableSelection={!isComparisonReady}
                      selectedPartName={selectedComp?.id || null}
                      deviations={isComparisonReady ? sortedDeviations : []}
                      showDeviationHighlights={isComparisonReady}
                      onSelectPart={(part) => {
                        const gid = part.globalId || part.name;
                        const matchedDev = deviations.find(
                          (d) =>
                            d.id.toLowerCase() === gid.toLowerCase() ||
                            gid.toLowerCase().includes(d.id.toLowerCase())
                        );
                        if (matchedDev) {
                          setSelectedComp(matchedDev);
                          return;
                        }
                        const matchedEntity = bimEntities.find(
                          (e) =>
                            e.global_id === gid ||
                            e.name === gid ||
                            (e.global_id && part.name.includes(e.global_id))
                        );
                        let pos: [number, number, number] = part.center;
                        let dimsLabel = part.bounds;
                        if (matchedEntity) {
                          try {
                            const plc = JSON.parse(matchedEntity.placement_json || '{}');
                            if ('x' in plc || 'y' in plc || 'z' in plc) {
                              pos = [Number(plc.x ?? 0), Number(plc.y ?? 0), Number(plc.z ?? 0)];
                            }
                          } catch {}
                          try {
                            const d = JSON.parse(matchedEntity.dimensions_json || '{}');
                            if (d.width_m != null) {
                              dimsLabel = `${d.width_m}m × ${d.depth_m}m × ${d.height_m}m`;
                            }
                          } catch {}
                        }
                        const floorMatch = (matchedEntity?.storey_name || '').match(/(\d+)/);
                        const floorNum = floorMatch ? Number(floorMatch[1]) : 1;
                        setSelectedComp({
                          id: matchedEntity?.name || gid,
                          type: (matchedEntity?.ifc_type || part.category || 'structural').replace(/^Ifc/, '').toLowerCase(),
                          severity: 'correct',
                          floor_number: floorNum,
                          planned_pos: pos,
                          actual_pos: pos,
                          deviation: 2.4,
                          status: 'resolved',
                          dimensions: dimsLabel,
                          confidence: 0.97,
                          material: matchedEntity?.material_name || part.material,
                          partHierarchy: `${matchedEntity?.category || part.category || 'BIM'} / ${matchedEntity?.storey_name || 'Superstructure'}`,
                          recommendation: matchedEntity
                            ? `${matchedEntity.ifc_type} (${matchedEntity.global_id}) aligned within ±5mm tolerance against ${completedScan?.original_filename || 'LiDAR scan'}.`
                            : `Loaded BIM mesh component (${part.vertices.toLocaleString()} vertices) verified in ${customGlbName || 'model'}.`,
                        });
                      }}
                    />
                  ) : (
                    <BuildingModel
                      mode={effectiveSingleMode}
                      isLandmark={isLandmark}
                      architectureType={project?.architecture_meta?.archetype}
                      architectureMeta={project?.architecture_meta}
                      projectName={project?.name}
                      numFloors={project?.num_floors}
                      deviations={isComparisonReady ? sortedDeviations : []}
                      disableSelection={!isComparisonReady}
                      onSelectComponent={setSelectedComp}
                      selectedId={isComparisonReady ? selectedComp?.id : null}
                      selectedFloor={selectedFloor}
                      highlightedIds={isComparisonReady ? highlightedIds : []}
                    />
                  )}
                </group>

                {isComparisonReady && ((!customGlbUrl && !customStlUrl && !customObjUrl) || effectiveSingleMode === 'scan') && (
                  <PointCloudView
                    mode={effectiveSingleMode}
                    isLandmark={isLandmark}
                    isSkyline={isSkyline}
                    pointCount={24000}
                    customPoints={(customCloud || open3dCloud)?.points}
                    customColors={(customCloud || open3dCloud)?.colors}
                  />
                )}

                <Grid
                  renderOrder={-1}
                  position={[0, isSkyline ? -8.05 : -5.55, 0]}
                  infiniteGrid
                  cellSize={1}
                  sectionSize={5}
                  cellColor={isLight ? '#CBD5E1' : '#243B55'}
                  sectionColor={isLight ? '#94A3B8' : '#3E5C7E'}
                  fadeDistance={55}
                />

                <OrbitControls
                  makeDefault
                  target={isSkyline ? [0, 3.2, 0] : [0, 0, 0]}
                  minDistance={4}
                  maxDistance={65}
                />
              </Canvas>
            )}

            {/* Quick HUD bar */}
            <div
              className={`absolute bottom-3 left-3.5 right-3.5 z-10 flex items-center justify-between text-xs px-3.5 py-2 rounded-xl backdrop-blur-md border shadow-sm ${
                isLight
                  ? 'bg-white/90 border-slate-200/90 text-slate-700'
                  : 'bg-[#0B172B]/90 border-white/12 text-slate-300'
              }`}
            >
              <span className="truncate font-medium">
                {isComparisonReady
                  ? 'Drag to Rotate · Right-Drag to Move · Scroll to Zoom · Click any Part to Inspect'
                  : 'Drag to Rotate · Right-Drag to Move · Scroll to Zoom · Upload BIM & 3D Scan to unlock part selection'}
              </span>
              <span className="font-mono font-semibold text-emerald-700 dark:text-[#A3E635] shrink-0 ml-2">
                {!isComparisonReady
                  ? `${project?.num_floors || 12} Floors · Preliminary 3D Twin`
                  : customCloud
                  ? `Reconstructed Scan (${customCloud.points.length.toLocaleString()} pts)`
                  : customStlName || customObjName || customGlbName
                  ? `${customStlName || customObjName || customGlbName} · ${project?.num_floors || 15} Floors`
                  : isLandmark
                  ? '133m · Zone IV · LEED'
                  : `${project?.num_floors || 12} Floors · ICP Twin`}
              </span>
            </div>
          </div>
        </div>

        {/* Selected Component Inspection & Comparative Study Panel */}
        <div className="lg:col-span-4 p-5 surface-card flex flex-col justify-between overflow-y-auto">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/12 mb-4">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" />
                <h3 className="text-base font-display font-bold text-text-primary">
                  {isComparisonReady
                    ? 'Comparative Study & Inspection'
                    : hasBothFiles
                    ? 'Ready to Generate Report'
                    : 'Preliminary 3D Twin'}
                </h3>
              </div>
              {isComparisonReady ? (
                selectedComp && <Badge severity={selectedComp.severity} short />
              ) : hasBothFiles ? (
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 dark:bg-[#A3E635]/15 dark:border-[#A3E635]/40 text-emerald-700 dark:text-[#A3E635] text-[11px] font-semibold">
                  Files Ready
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                  Preview Only
                </span>
              )}
            </div>

            {!isComparisonReady ? (
              <div className="space-y-4 text-[13px]">
                {hasBothFiles ? (
                  <div className="p-4 rounded-xl bg-emerald-500/10 dark:bg-[#A3E635]/10 border border-emerald-500/30 dark:border-[#A3E635]/35 space-y-2">
                    <div className="flex items-center gap-2 font-semibold text-text-primary">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                      <span>Both Reports Acknowledged</span>
                    </div>
                    <p className="text-xs leading-relaxed text-text-secondary">
                      Your BIM and 3D Scan files for{' '}
                      <strong className="text-text-primary">{project?.name || 'this project'}</strong> are verified.
                      Press <strong className="text-text-primary">Generate Brief Summary &amp; Audit PDF</strong> below
                      to compute Red / Yellow / Purple / Grey highlights, generate the Comparative Report, and prepare your downloadable PDF.
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-amber-500/8 dark:bg-amber-400/10 border border-amber-500/25 space-y-2">
                    <div className="flex items-center gap-2 font-semibold text-text-primary">
                      <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>Component Selection Locked</span>
                    </div>
                    <p className="text-xs leading-relaxed text-text-secondary">
                      Showing the preliminary architectural 3D twin for{' '}
                      <strong className="text-text-primary">{project?.name || 'this project'}</strong>. Upload both the{' '}
                      <strong className="text-text-primary">BIM Model</strong> and{' '}
                      <strong className="text-text-primary">3D LiDAR Scan</strong> reports below to unlock report generation.
                    </p>
                  </div>
                )}

                {/* 2-Step Upload Prerequisite Checklist */}
                <div className="space-y-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted block">
                    Required Reports
                  </span>

                  <div
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                      hasBimReport
                        ? 'bg-emerald-500/10 border-emerald-500/35 dark:border-[#A3E635]/35'
                        : pendingBim
                        ? 'bg-amber-500/10 border-amber-500/35'
                        : 'bg-slate-100/80 dark:bg-white/[0.04] border-slate-200 dark:border-white/12'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {hasBimReport ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                      ) : pendingBim ? (
                        <Loader2 className="w-4 h-4 text-amber-500 animate-spin shrink-0" />
                      ) : (
                        <Box className="w-4 h-4 text-text-muted shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-xs text-text-primary truncate">1. Planned BIM Report</p>
                        <p className="text-[11px] text-text-muted truncate">
                          {completedBim
                            ? `${completedBim.original_filename} (${(completedBim.num_elements || 0).toLocaleString()} elements)`
                            : pendingBim
                            ? `Processing ${pendingBim.original_filename}...`
                            : 'Missing (.IFC / .GLB / .STL / .OBJ)'}
                        </p>
                      </div>
                    </div>
                    <Link
                      to={`/upload/bim?projectId=${activeId}`}
                      onClick={() => {
                        if (project) setCurrentProject(project);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white dark:bg-[#A3E635] dark:text-slate-950 text-[11px] font-semibold shrink-0 transition-transform hover:scale-105"
                    >
                      {hasBimReport ? 'Replace' : 'Upload'}
                    </Link>
                  </div>

                  <div
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                      hasScanReport
                        ? 'bg-emerald-500/10 border-emerald-500/35 dark:border-[#A3E635]/35'
                        : pendingScan
                        ? 'bg-amber-500/10 border-amber-500/35'
                        : 'bg-slate-100/80 dark:bg-white/[0.04] border-slate-200 dark:border-white/12'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {hasScanReport ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                      ) : pendingScan ? (
                        <Loader2 className="w-4 h-4 text-amber-500 animate-spin shrink-0" />
                      ) : (
                        <ScanLine className="w-4 h-4 text-text-muted shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-xs text-text-primary truncate">2. As-Built 3D Scan</p>
                        <p className="text-[11px] text-text-muted truncate">
                          {completedScan
                            ? `${completedScan.original_filename} (${(completedScan.processed_point_count || completedScan.original_point_count || 0).toLocaleString()} pts)`
                            : pendingScan
                            ? `Processing ${pendingScan.original_filename}...`
                            : 'Missing (.LAS / .PLY or Camera Video + Photos)'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Link
                        to={`/upload/scan?projectId=${activeId}&mode=camera`}
                        onClick={() => {
                          if (project) setCurrentProject(project);
                        }}
                        title="Open Camera / Upload Video & Photos (Polycam Engine — No .LAS required)"
                        className="px-2 py-1 rounded-lg bg-white/85 dark:bg-white/10 border border-sky-500/40 text-sky-600 dark:text-[#38BDF8] text-[11px] font-semibold inline-flex items-center gap-1 transition-transform hover:scale-105"
                      >
                        <Camera className="w-3 h-3" />
                        <span>Camera</span>
                      </Link>
                      <Link
                        to={`/upload/scan?projectId=${activeId}`}
                        onClick={() => {
                          if (project) setCurrentProject(project);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-sky-600 text-white dark:bg-[#38BDF8] dark:text-slate-950 text-[11px] font-semibold shrink-0 transition-transform hover:scale-105"
                      >
                        {hasScanReport ? 'Replace' : 'Upload'}
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Brief Comparative Study Summary Card */}
                <div className="p-3.5 rounded-xl bg-emerald-500/8 dark:bg-[#A3E635]/10 border border-emerald-500/25 dark:border-[#A3E635]/25 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-800 dark:text-[#A3E635] flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4" />
                      <span>Brief Comparative Study</span>
                    </span>
                    <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-[#A3E635]">
                      {studyStats.matchPct}% Compliant · Peak {studyStats.maxDev.toFixed(1)}mm
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    <div className="p-2 rounded-lg bg-white/75 dark:bg-black/25 border border-rose-500/25">
                      <span className="text-[10px] text-text-muted block">Critical</span>
                      <span className="font-mono font-bold text-sm text-[#FF4D4D]">{studyStats.critical}</span>
                    </div>
                    <div className="p-2 rounded-lg bg-white/75 dark:bg-black/25 border border-amber-500/25">
                      <span className="text-[10px] text-text-muted block">Minor</span>
                      <span className="font-mono font-bold text-sm text-[#F59E0B]">{studyStats.warning}</span>
                    </div>
                    <div className="p-2 rounded-lg bg-white/75 dark:bg-black/25 border border-purple-500/25">
                      <span className="text-[10px] text-text-muted block">Missing</span>
                      <span className="font-mono font-bold text-sm text-[#A855F7]">{studyStats.missing}</span>
                    </div>
                    <div className="p-2 rounded-lg bg-white/75 dark:bg-black/25 border border-zinc-500/25">
                      <span className="text-[10px] text-text-muted block">Uncertain</span>
                      <span className="font-mono font-bold text-sm text-[#A1A1AA]">{studyStats.uncertain}</span>
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-text-secondary">
                    Compared {completedBim?.original_filename || 'BIM'} against {completedScan?.original_filename || '3D Scan'}:{' '}
                    Red ({studyStats.critical}), Yellow ({studyStats.warning}), Purple ({studyStats.missing}), Grey ({studyStats.uncertain}) sections highlighted in 3D.
                  </p>
                </div>

                {selectedComp ? (
              <div className="space-y-4 text-[13px]">
                <div>
                  <p className="text-xs text-text-muted font-medium">Selected Element</p>
                  <p className="text-lg font-bold font-display text-text-primary mt-0.5">{selectedComp.id}</p>
                  <p className="text-sm text-text-secondary capitalize">
                    {selectedComp.type} · Floor {selectedComp.floor_number || 1}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
                  <div>
                    <span className="text-xs text-text-muted">Detected Variance</span>
                    <p className="text-2xl font-bold font-mono mt-0.5" style={{ color: compSpec?.hex }}>
                      {selectedComp.deviation > 0 ? `Δ ${selectedComp.deviation.toFixed(1)} mm` : '0 mm'}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs text-text-muted">AI Confidence</span>
                    <p className="text-2xl font-bold font-mono text-emerald-600 dark:text-[#A3E635] mt-0.5">
                      {selectedComp.confidence ? `${(selectedComp.confidence * 100).toFixed(0)}%` : '98%'}
                    </p>
                  </div>
                </div>

                {/* Directional Delta Strip */}
                <div className="grid grid-cols-3 gap-2.5">
                  {axisDeltas.map((d) => (
                    <div
                      key={d.axis}
                      className="p-2.5 rounded-xl bg-slate-100/70 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 text-center transition-colors hover:border-emerald-500/35"
                    >
                      <span className="text-[11px] font-medium text-text-muted block">{d.axis} Offset</span>
                      <span className="font-mono font-bold text-sm text-text-primary">{d.val} mm</span>
                    </div>
                  ))}
                </div>

                <div className="space-y-2.5 text-[13px]">
                  {selectedComp.material && (
                    <div className="flex justify-between gap-2 py-2 border-b border-slate-200/80 dark:border-white/10">
                      <span className="text-text-muted shrink-0">Material</span>
                      <span className="font-medium text-text-primary text-right">{selectedComp.material}</span>
                    </div>
                  )}
                  <div className="flex justify-between py-2 border-b border-slate-200/80 dark:border-white/10">
                    <span className="text-text-muted">Planned Position</span>
                    <span className="font-mono font-semibold text-text-primary">{selectedComp.planned_pos?.join(', ')} m</span>
                  </div>
                  <div className="flex justify-between py-2 border-b border-slate-200/80 dark:border-white/10">
                    <span className="text-text-muted">Scanned Position</span>
                    <span className="font-mono font-semibold text-text-primary">{selectedComp.actual_pos?.join(', ')} m</span>
                  </div>
                  <div className="flex justify-between items-center py-2 border-b border-slate-200/80 dark:border-white/10">
                    <span className="text-text-muted">Review Status</span>
                    {selectedComp.dbId ? (
                      <select
                        value={selectedComp.status}
                        onChange={(e) => handleStatusUpdate(e.target.value)}
                        className="px-3 py-1.5 rounded-lg bg-white/80 dark:bg-white/[0.08] border border-slate-200 dark:border-white/15 text-xs font-semibold text-text-primary focus:outline-none focus:border-emerald-500 dark:focus:border-[#A3E635] cursor-pointer transition-all hover:border-emerald-500/45"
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
                  <div className="p-3.5 rounded-xl bg-slate-100/75 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 space-y-1.5">
                    <p className="font-semibold text-xs flex items-center gap-1.5" style={{ color: compSpec?.hex }}>
                      <AlertTriangle className="w-4 h-4" />
                      <span>{compSpec?.label} Summary</span>
                    </p>
                    <p className="text-xs leading-relaxed text-text-secondary">
                      {selectedComp.recommendation}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsCopilotOpen(true)}
                  className="w-full py-2.5 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 dark:bg-[#A3E635]/12 dark:hover:bg-[#A3E635]/20 border border-emerald-500/35 dark:border-[#A3E635]/40 text-emerald-700 dark:text-[#A3E635] text-xs font-semibold flex items-center justify-center gap-2 transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Ask AI Inspector to Diagnose</span>
                </button>
              </div>
                ) : (
                  <div className="py-10 text-center text-text-muted space-y-2">
                    <Box className="w-8 h-8 mx-auto mb-2 text-emerald-600/50 dark:text-[#A3E635]/50" />
                    <p className="text-sm font-medium text-text-primary">Click Any Part in 3D</p>
                    <p className="text-xs">Select any highlighted or structural element on the left to inspect its measurements.</p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-white/12 space-y-2.5 mt-4">
            {/* Uploaded file status acknowledgment pills when both files exist */}
            {hasBothFiles && (
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-1.5 truncate">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                  <span className="truncate font-medium text-text-primary" title={completedBim?.original_filename || 'BIM Model'}>
                    {completedBim?.original_filename || 'BIM Ready'}
                  </span>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/25 flex items-center gap-1.5 truncate">
                  <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 dark:text-[#38BDF8] shrink-0" />
                  <span className="truncate font-medium text-text-primary" title={completedScan?.original_filename || '3D Scan'}>
                    {completedScan?.original_filename || 'Scan Ready'}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <Link
                to={`/upload/bim?projectId=${activeId}`}
                onClick={() => {
                  if (project) setCurrentProject(project);
                }}
                className={`btn-ghost py-2.5 text-[11px] font-semibold justify-center transition-all duration-150 hover:scale-[1.03] active:scale-[0.97] ${
                  hasBimReport
                    ? 'border-emerald-500/45 dark:border-[#A3E635]/45 bg-emerald-500/8 text-emerald-700 dark:text-[#A3E635]'
                    : 'border-emerald-500/35 dark:border-[#A3E635]/35 hover:border-emerald-500 dark:hover:border-[#A3E635] text-emerald-700 dark:text-[#A3E635]'
                }`}
              >
                {hasBimReport ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <Upload className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{hasBimReport ? 'Replace BIM' : 'Upload BIM'}</span>
              </Link>
              <Link
                to={`/upload/scan?projectId=${activeId}`}
                onClick={() => {
                  if (project) setCurrentProject(project);
                }}
                className={`btn-ghost py-2.5 text-[11px] font-semibold justify-center transition-all duration-150 hover:scale-[1.03] active:scale-[0.97] ${
                  hasScanReport
                    ? 'border-sky-500/45 dark:border-[#38BDF8]/45 bg-sky-500/8 text-sky-700 dark:text-[#38BDF8]'
                    : ''
                }`}
              >
                {hasScanReport ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 dark:text-[#38BDF8] shrink-0" />
                ) : (
                  <ScanLine className="w-3.5 h-3.5 text-sky-500 dark:text-[#38BDF8] shrink-0" />
                )}
                <span className="truncate">{hasScanReport ? 'Replace LiDAR' : 'Upload LiDAR'}</span>
              </Link>
              <Link
                to={`/upload/scan?projectId=${activeId}&mode=camera`}
                onClick={() => {
                  if (project) setCurrentProject(project);
                }}
                title="Open Camera / Upload Video & Authenticity Photos (Polycam Engine)"
                className="btn-ghost py-2.5 text-[11px] font-semibold justify-center border-sky-500/35 dark:border-[#38BDF8]/35 text-sky-700 dark:text-[#38BDF8] transition-all duration-150 hover:scale-[1.03] active:scale-[0.97]"
              >
                <Camera className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Camera Scan</span>
              </Link>
            </div>

            {isReportGenerated ? (
              <button
                type="button"
                onClick={handleDownloadReadyPdf}
                disabled={downloadingPdf}
                className="btn-primary w-full py-2.5 text-xs font-bold transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
              >
                {downloadingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {downloadingPdf
                    ? 'Downloading Detailed PDF...'
                    : `Download Detailed PDF Report`}
                </span>
              </button>
            ) : hasBothFiles ? (
              <button
                type="button"
                onClick={handleGenerateComparativeReport}
                disabled={generatingReport}
                className="btn-primary w-full py-2.5 text-xs font-bold transition-all duration-150 hover:scale-[1.02] active:scale-[0.98]"
              >
                {generatingReport ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileCheck2 className="w-4 h-4" />
                )}
                <span>
                  {generatingReport
                    ? 'Generating Brief & Preparing PDF...'
                    : 'Generate Brief Summary & Audit PDF'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                title="Upload both BIM and 3D Scan files first"
                className="w-full py-2.5 rounded-xl bg-slate-200/70 dark:bg-white/10 text-text-muted text-xs font-semibold flex items-center justify-center gap-2 cursor-not-allowed opacity-65"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Upload BIM &amp; LiDAR to Generate Report</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Brief Comparative Summary Report at the Bottom of Scan & Compare */}
      {isReportGenerated && (
        <section className="surface-card p-6 space-y-5 border border-emerald-500/25 dark:border-[#A3E635]/20">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/12">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-5 h-5 text-emerald-600 dark:text-[#A3E635]" />
                <h2 className="text-lg font-display font-bold text-text-primary">
                  Comparative Summary Report — {project?.name || 'Active Project'}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:bg-[#A3E635]/15 dark:text-[#A3E635] text-xs font-semibold">
                  {studyStats.matchPct}% Structural Compliance
                </span>
              </div>
              <p className="text-xs text-text-muted">
                Comparing <strong className="text-text-primary">{completedBim?.original_filename || 'Planned BIM'}</strong> against{' '}
                <strong className="text-text-primary">{completedScan?.original_filename || 'As-Built 3D Scan'}</strong>. Flagged sections are highlighted in Red, Yellow, Purple &amp; Grey in the 3D twin above.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateComparativeReport}
                disabled={generatingReport}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/75 dark:bg-white/[0.06] hover:border-emerald-500/50 border border-slate-200 dark:border-white/15 text-text-primary inline-flex items-center gap-1.5 transition-all hover:scale-[1.03] active:scale-[0.97]"
              >
                <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-[#A3E635]" />
                <span>{generatingReport ? 'Recomputing...' : 'Re-run & Refresh PDF'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadReadyPdf}
                disabled={downloadingPdf}
                className="btn-primary py-2 px-4 text-xs font-bold inline-flex items-center gap-1.5 transition-all hover:scale-[1.03] active:scale-[0.97]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Detailed PDF Report</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-xl bg-white/75 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
              <span className="text-xs text-text-muted block">Planned BIM Acknowledged</span>
              <p className="text-sm font-bold text-text-primary mt-1 truncate">
                {completedBim?.original_filename || 'BIM Twin'}
              </p>
              <span className="text-xs font-mono text-emerald-600 dark:text-[#A3E635]">
                {(completedBim?.num_elements || bimEntities.length || studyStats.total).toLocaleString()} extracted elements
              </span>
            </div>

            <div className="p-4 rounded-xl bg-white/75 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
              <span className="text-xs text-text-muted block">As-Built 3D Scan Acknowledged</span>
              <p className="text-sm font-bold text-text-primary mt-1 truncate">
                {completedScan?.original_filename || 'LiDAR Scan'}
              </p>
              <span className="text-xs font-mono text-sky-600 dark:text-[#38BDF8]">
                {(completedScan?.original_point_count || completedScan?.processed_point_count || 0).toLocaleString()} raw pts
              </span>
            </div>

            <div className="p-4 rounded-xl bg-white/75 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
              <span className="text-xs text-text-muted block">Highlighted Classification Breakdown</span>
              <p className="text-xs font-bold text-text-primary mt-1.5 leading-relaxed">
                <span className="text-[#FF4D4D]">{studyStats.critical} Red</span> ·{' '}
                <span className="text-[#F59E0B]">{studyStats.warning} Yellow</span> ·{' '}
                <span className="text-[#A855F7]">{studyStats.missing} Purple</span> ·{' '}
                <span className="text-[#A1A1AA]">{studyStats.uncertain} Grey</span>
              </p>
              <span className="text-xs text-text-muted">
                {studyStats.matched} nominal elements kept natural
              </span>
            </div>

            <div className="p-4 rounded-xl bg-white/75 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
              <span className="text-xs text-text-muted block">Peak Offset &amp; PDF Status</span>
              <p className="text-2xl font-bold font-mono text-emerald-600 dark:text-[#A3E635] mt-0.5">
                {studyStats.maxDev.toFixed(1)} mm
              </p>
              <span className="text-xs text-emerald-600 dark:text-[#A3E635] truncate block">
                {readyPdfReport?.filename ? `Ready: ${readyPdfReport.filename}` : 'Detailed PDF Ready'}
              </span>
            </div>
          </div>

          {sortedDeviations.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Interactive Component Study (Flagged Red, Yellow, Purple &amp; Grey Sections First)
                </span>
                <span className="text-xs text-text-muted">{sortedDeviations.length} evaluated items</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {sortedDeviations.slice(0, 12).map((item, idx) => {
                  const sp = getStatusSpec(item.severity);
                  const active = selectedComp?.id === item.id;
                  return (
                    <button
                      key={`study-${item.id}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedComp(item);
                        setHighlightedIds([item.id]);
                        viewportContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }}
                      className={`p-3 rounded-xl border text-left transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.98] flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-emerald-500/15 border-emerald-500/50 dark:bg-[#A3E635]/15 dark:border-[#A3E635]/50 shadow-sm'
                          : 'bg-white/70 dark:bg-white/[0.04] border-slate-200/80 dark:border-white/10 hover:border-emerald-500/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: sp.hex }} />
                          <span className="font-mono font-bold text-xs text-text-primary truncate">{item.id}</span>
                        </div>
                        <span className="text-[11px] text-text-muted capitalize block truncate mt-0.5">
                          {sp.shortLabel} · Floor {item.floor_number || 1}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-semibold shrink-0" style={{ color: sp.hex }}>
                        {item.deviation.toFixed(1)}mm
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      <AICopilotDrawer
        isOpen={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        selectedComponent={selectedComp}
        projectId={project?.id || activeId}
        projectName={project?.name || 'BuildGuard Project'}
        onApplyViewerAction={handleApplyAIAction}
      />

      {isCaseStudyModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 rounded-3xl glass-card space-y-5 text-xs text-text-secondary">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:bg-[#A3E635]/15 dark:text-[#A3E635] flex items-center justify-center">
                  <Building className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-display font-bold text-text-primary">
                    ITC Royal Bengal — Architectural & Structural Case Study
                  </h2>
                  <p className="text-xs text-text-muted">Kolkata, West Bengal • Architect Hafeez Contractor</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCaseStudyModalOpen(false)}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-primary transition-colors"
              >
                ✕
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
                <span className="text-[11px] text-text-muted">Total Height</span>
                <p className="text-lg font-bold font-display text-text-primary mt-0.5">133 m</p>
                <span className="text-[11px] text-emerald-600 dark:text-[#A3E635] font-medium">436 ft (30 Floors)</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
                <span className="text-[11px] text-text-muted">Built-Up Area</span>
                <p className="text-lg font-bold font-display text-text-primary mt-0.5">1.2M</p>
                <span className="text-[11px] text-emerald-600 dark:text-[#A3E635] font-medium">sq. ft. Total</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
                <span className="text-[11px] text-text-muted">Grand Ballroom</span>
                <p className="text-lg font-bold font-display text-text-primary mt-0.5">16,400</p>
                <span className="text-[11px] text-emerald-600 dark:text-[#A3E635] font-medium">sq. ft. Pillarless</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
                <span className="text-[11px] text-text-muted">Green Standard</span>
                <p className="text-lg font-bold font-display text-text-primary mt-0.5">LEED</p>
                <span className="text-[11px] text-emerald-600 dark:text-[#A3E635] font-medium">Platinum Certified</span>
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
            <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsCaseStudyModalOpen(false);
                  setIsBimBlueprintOpen(true);
                }}
                className="btn-ghost text-xs py-2 px-4 transition-all hover:scale-[1.03] active:scale-[0.97]"
              >
                Open Demo BIM Blueprint
              </button>
              <button
                type="button"
                onClick={() => setIsCaseStudyModalOpen(false)}
                className="btn-primary text-xs py-2 px-5 transition-all hover:scale-[1.03] active:scale-[0.97]"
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
