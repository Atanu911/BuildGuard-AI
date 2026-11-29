import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Upload,
  FileBox,
  Building,
  FileCheck2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Layers,
  Zap,
  Droplets,
  Wind,
  DoorOpen,
  HelpCircle,
  Search,
  Download,
  GitCompare,
  Smartphone,
  ShieldAlert,
  Box,
  Cpu,
  ArrowRight,
  ArrowLeft,
  Crosshair,
  RefreshCw,
  X,
  ExternalLink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import * as WebIFC from 'web-ifc';
import { bimAPI, projectsAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';
import BIMInfrastructureViewer, {
  BIMEntityItem,
  CATEGORY_META,
} from '@/components/bim/BIMInfrastructureViewer';
import MobileAROverlay from '@/components/bim/MobileAROverlay';

type WorkspaceTab = 'viewer' | 'entities' | 'clashes' | 'compare' | 'ar' | 'exports';

const ALLOWED_EXTS = ['ifc', 'ifczip', 'obj', 'stl', 'glb', 'gltf'];

export const BIMUploadPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const urlProjectId = Number(searchParams.get('projectId')) || 0;
  const { currentProject, activeProjectId, setCurrentProject, fetchProjects } = useProjectStore();
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(
    urlProjectId || currentProject?.id || activeProjectId || 1
  );

  // Upload & Job state
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [activeJob, setActiveJob] = useState<any>(null);
  const [webIfcSummary, setWebIfcSummary] = useState<{ schema: string; count: number } | null>(null);

  // Models & Active Model inspection state
  const [models, setModels] = useState<any[]>([]);
  const [activeModelId, setActiveModelId] = useState<number | null>(null);
  const [modelDetail, setModelDetail] = useState<any>(null);
  const [statistics, setStatistics] = useState<any>(null);
  const [entities, setEntities] = useState<BIMEntityItem[]>([]);
  const [relationships, setRelationships] = useState<any[]>([]);
  const [clashes, setClashes] = useState<any[]>([]);
  const [glbUrl, setGlbUrl] = useState<string | null>(null);
  const [loadingModel, setLoadingModel] = useState(false);

  // Viewer & Filters state
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('viewer');
  const [selectedEntity, setSelectedEntity] = useState<BIMEntityItem | null>(null);
  const [isolatedGlobalId, setIsolatedGlobalId] = useState<string | null>(null);
  const [clashFocusPoint, setClashFocusPoint] = useState<[number, number, number] | null>(null);
  const [visibleCategories, setVisibleCategories] = useState<Record<string, boolean>>({
    Structural: true,
    Electrical: true,
    Plumbing: true,
    HVAC: true,
    Architectural: true,
    Unclassified: true,
  });

  const [entityCatFilter, setEntityCatFilter] = useState<string>('all');
  const [entityStoreyFilter, setEntityStoreyFilter] = useState<string>('all');
  const [entitySearch, setEntitySearch] = useState<string>('');
  const [runningClash, setRunningClash] = useState(false);

  // Comparison state
  const [compareTargetId, setCompareTargetId] = useState<number | ''>('');
  const [compareResult, setCompareResult] = useState<any>(null);
  const [comparing, setComparing] = useState(false);

  // Integrations state
  const [integrations, setIntegrations] = useState<any>(null);
  const [apsTestResult, setApsTestResult] = useState<any>(null);
  const [speckleStreams, setSpeckleStreams] = useState<any>(null);

  useEffect(() => {
    projectsAPI
      .list()
      .then((res) => {
        const list = res.data || [];
        setProjects(list);
        const preferred = urlProjectId || currentProject?.id || activeProjectId;
        if (preferred) {
          setSelectedProjectId(preferred);
          const match = list.find((p: any) => p.id === preferred);
          if (match) setCurrentProject(match);
        } else if (list.length > 0) {
          setSelectedProjectId(list[0].id);
        }
      })
      .catch(() => {});
    bimAPI.integrationsStatus().then((res) => setIntegrations(res.data)).catch(() => {});
  }, [urlProjectId]);

  useEffect(() => {
    if (!urlProjectId && currentProject?.id && currentProject.id !== selectedProjectId) {
      setSelectedProjectId(currentProject.id);
    }
  }, [urlProjectId, currentProject?.id]);

  const loadProjectModels = useCallback(
    async (pid: number, preferModelId?: number) => {
      try {
        const res = await bimAPI.list(pid);
        const list = res.data || [];
        setModels(list);
        if (preferModelId) {
          setActiveModelId(preferModelId);
        } else if (list.length > 0) {
          setActiveModelId(list[0].id);
        } else {
          setActiveModelId(null);
          setModelDetail(null);
          setStatistics(null);
          setEntities([]);
          setClashes([]);
          setGlbUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
        }
      } catch {
        setModels([]);
      }
    },
    []
  );

  useEffect(() => {
    if (selectedProjectId) {
      setCompareResult(null);
      setCompareTargetId('');
      loadProjectModels(selectedProjectId);
    }
  }, [selectedProjectId, loadProjectModels]);

  const loadModelArtifacts = useCallback(async (modelId: number) => {
    setLoadingModel(true);
    setSelectedEntity(null);
    setIsolatedGlobalId(null);
    setClashFocusPoint(null);
    try {
      const [detRes, statRes, entRes, clashRes, relRes] = await Promise.all([
        bimAPI.getModel(modelId),
        bimAPI.getStatistics(modelId),
        bimAPI.getEntities(modelId, { limit: 1500 }),
        bimAPI.getClashes(modelId),
        bimAPI.getRelationships(modelId),
      ]);
      setModelDetail(detRes.data);
      setStatistics(statRes.data);
      setEntities(entRes.data || []);
      setClashes(clashRes.data || []);
      setRelationships(relRes.data || []);

      if (detRes.data?.geometry_glb_path) {
        try {
          const geoRes = await bimAPI.getGeometryBlob(modelId);
          const url = URL.createObjectURL(geoRes.data);
          setGlbUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
        } catch {
          setGlbUrl(null);
        }
      } else {
        setGlbUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
      }
    } catch {
      toast.error('Failed to load processed BIM model details');
    } finally {
      setLoadingModel(false);
    }
  }, []);

  useEffect(() => {
    if (activeModelId) {
      loadModelArtifacts(activeModelId);
    }
  }, [activeModelId, loadModelArtifacts]);

  useEffect(() => {
    return () => {
      if (glbUrl) URL.revokeObjectURL(glbUrl);
    };
  }, [glbUrl]);

  const handleFilePick = async (picked: File | null) => {
    setError(null);
    setWebIfcSummary(null);
    if (!picked) {
      setFile(null);
      return;
    }
    const ext = picked.name.split('.').pop()?.toLowerCase() || '';
    if (!ALLOWED_EXTS.includes(ext)) {
      setError(`Unsupported file extension '.${ext}'. Supported: .IFC, .IFCZIP, .OBJ, .STL, .GLB`);
      setFile(null);
      return;
    }
    if (picked.size <= 0) {
      setError('Selected file is empty (0 bytes).');
      setFile(null);
      return;
    }
    setFile(picked);
    setUploadProgress(0);

    // Optional instant client-side web-ifc pre-flight inspection for .ifc files <= 40 MB
    if (ext === 'ifc' && picked.size <= 40 * 1024 * 1024) {
      try {
        const api = new WebIFC.IfcAPI();
        api.SetWasmPath('/wasm/');
        await api.Init();
        const buf = new Uint8Array(await picked.arrayBuffer());
        const mId = api.OpenModel(buf);
        const schema = api.GetModelSchema(mId) || 'IFC';
        const lines = api.GetAllTypesOfModel(mId) || [];
        api.CloseModel(mId);
        setWebIfcSummary({ schema, count: lines.length });
      } catch {
        // Backend IfcOpenShell handles full validation & error reporting
      }
    }
  };

  const handleCancelUpload = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setUploading(false);
      toast('Upload cancelled');
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError(null);
    setUploadProgress(0);
    setActiveJob(null);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await bimAPI.upload(
        selectedProjectId,
        file,
        (p) => setUploadProgress(p),
        controller.signal
      );
      const uploadedModel = res.data;
      toast.success(`Uploaded ${file.name} — extracting BIM entities...`);
      setFile(null);
      setUploading(false);
      abortRef.current = null;

      if (uploadedModel.job_id) {
        setActiveJob({
          id: uploadedModel.job_id,
          status: 'queued',
          progress_pct: 5,
          stage_message: 'Queued for extraction...',
        });
        const poll = setInterval(async () => {
          try {
            const jobRes = await bimAPI.getJob(uploadedModel.job_id);
            const j = jobRes.data;
            setActiveJob(j);
            if (j.status === 'completed' || j.status === 'failed' || j.status === 'cancelled') {
              clearInterval(poll);
              await loadProjectModels(selectedProjectId, uploadedModel.id);
              await loadModelArtifacts(uploadedModel.id);
              fetchProjects().catch(() => {});
              localStorage.setItem('bg_last_upload_sync', `${selectedProjectId}:${Date.now()}`);
              window.dispatchEvent(new CustomEvent('buildguard:upload-updated', { detail: { projectId: selectedProjectId, kind: 'bim' } }));
              if (j.status === 'completed') {
                toast.success('BIM extraction, classification & 3D geometry ready!');
              } else if (j.status === 'failed') {
                setError(j.error_message || 'BIM processing failed');
                toast.error(j.error_message || 'BIM processing failed');
              }
            }
          } catch {
            clearInterval(poll);
          }
        }, 700);
      } else {
        await loadProjectModels(selectedProjectId, uploadedModel.id);
        fetchProjects().catch(() => {});
        localStorage.setItem('bg_last_upload_sync', `${selectedProjectId}:${Date.now()}`);
        window.dispatchEvent(new CustomEvent('buildguard:upload-updated', { detail: { projectId: selectedProjectId, kind: 'bim' } }));
      }
    } catch (err: any) {
      setUploading(false);
      abortRef.current = null;
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
        return;
      }
      const msg = err.response?.data?.detail || 'BIM upload failed';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob?.id) return;
    try {
      const res = await bimAPI.cancelJob(activeJob.id);
      setActiveJob(res.data);
      toast('Background BIM processing cancelled');
    } catch {}
  };

  const handleRunClashDetection = async () => {
    if (!activeModelId) return;
    setRunningClash(true);
    try {
      const res = await bimAPI.runClashDetection(activeModelId);
      setClashes(res.data || []);
      toast.success(`Clash detection finished: ${(res.data || []).length} intersections evaluated`);
    } catch {
      toast.error('Clash detection failed');
    } finally {
      setRunningClash(false);
    }
  };

  const handleCompareModels = async () => {
    if (!activeModelId || !compareTargetId) {
      toast.error('Select a second model version to compare');
      return;
    }
    setComparing(true);
    try {
      const res = await bimAPI.compareModels(activeModelId, Number(compareTargetId));
      setCompareResult(res.data);
      toast.success('Model comparison complete');
    } catch {
      toast.error('Model comparison failed');
    } finally {
      setComparing(false);
    }
  };

  const handleExport = async (fmt: 'json' | 'csv' | 'report' | 'clashes' | 'glb') => {
    if (!activeModelId) return;
    try {
      const res = await bimAPI.exportModel(activeModelId, fmt);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      const extMap: Record<string, string> = {
        json: 'json',
        csv: 'csv',
        report: 'txt',
        clashes: 'json',
        glb: 'glb',
      };
      link.setAttribute('download', `BuildGuard_BIM_${activeModelId}.${extMap[fmt]}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Exported ${fmt.toUpperCase()} artifact`);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || `Failed to export ${fmt.toUpperCase()}`);
    }
  };

  const filteredEntities = useMemo(() => {
    return entities.filter((e) => {
      if (entityCatFilter !== 'all' && e.category !== entityCatFilter) return false;
      if (entityStoreyFilter !== 'all' && (e.storey_name || 'Unassigned') !== entityStoreyFilter) return false;
      if (entitySearch.trim()) {
        const q = entitySearch.toLowerCase();
        const hay = `${e.global_id} ${e.name || ''} ${e.ifc_type} ${e.material_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entities, entityCatFilter, entityStoreyFilter, entitySearch]);

  const storeysList = useMemo(() => {
    const s = new Set<string>();
    entities.forEach((e) => s.add(e.storey_name || 'Unassigned'));
    return Array.from(s);
  }, [entities]);

  const catCounts = statistics?.categories || {};
  const step1Done = Boolean(activeJob) || Boolean(modelDetail);
  const step2Done = modelDetail?.processing_status === 'completed' || activeJob?.status === 'completed';
  const step3Done = step2Done && Boolean(glbUrl || entities.length > 0);

  const selectedEntityRels = useMemo(() => {
    if (!selectedEntity) return [];
    return relationships.filter(
      (r) => r.source_element_id === selectedEntity.id || r.target_element_id === selectedEntity.id
    );
  }, [selectedEntity, relationships]);

  return (
    <div className="max-w-[1440px] mx-auto space-y-6 pb-12">
      {/* Header matching Dashboard & Projects green spatial aesthetic */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to={`/viewer/${selectedProjectId}`}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/80 dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 text-xs font-semibold text-text-primary hover:border-emerald-500/50 dark:hover:border-[#A3E635]/50 hover:text-emerald-700 dark:hover:text-[#A3E635] transition-all duration-150 hover:scale-[1.03] active:scale-[0.97]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Scan &amp; Compare</span>
        </Link>
        <Link
          to={`/upload/scan?projectId=${selectedProjectId}`}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/80 dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 text-xs font-semibold text-text-secondary hover:text-text-primary hover:border-sky-400/50 transition-all duration-150 hover:scale-[1.03] active:scale-[0.97]"
        >
          <span>Next: Upload LiDAR Scan</span>
          <ArrowRight className="w-4 h-4 text-sky-500 dark:text-[#38BDF8]" />
        </Link>
      </div>

      <div className="text-center space-y-2.5 card-rise">
        <span className="inline-block px-4 py-1.5 rounded-full border bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:bg-[#A3E635]/15 dark:border-[#A3E635]/35 dark:text-[#A3E635] text-xs font-semibold">
          Step 01 · Planned Geometry
        </span>
        <h1 className="text-3xl sm:text-4xl font-bold text-text-primary tracking-tight">
          BIM Model Ingestion
        </h1>
        <p className="text-sm sm:text-[15px] text-text-muted max-w-2xl mx-auto leading-relaxed">
          Upload Industry Foundation Classes (IFC / IFCZIP) blueprints or 3D geometry (OBJ / STL) for real entity extraction, infrastructure classification, clash detection, and AR preparation.
        </p>
      </div>

      {/* Pipeline Progress Strip */}
      <div className="max-w-3xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {[
          { label: 'Upload CAD/IFC', done: step1Done },
          { label: 'Extract Entities', done: step2Done },
          { label: 'Reference Ready', done: step3Done },
        ].map((step, i) => (
          <div
            key={step.label}
            style={{ animationDelay: `${i * 55}ms` }}
            className={`card-rise surface-card px-4 py-3.5 flex items-center gap-3 text-[13px] transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-500/45 dark:hover:border-[#A3E635]/45 ${
              step.done ? 'border-emerald-500/45 dark:border-[#A3E635]/45' : ''
            }`}
          >
            <span
              className={`w-7 h-7 rounded-xl font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                step.done
                  ? 'bg-emerald-500/20 text-emerald-600 dark:bg-[#A3E635]/20 dark:text-[#A3E635]'
                  : 'bg-emerald-500/12 text-emerald-700 dark:bg-[#A3E635]/15 dark:text-[#A3E635]'
              }`}
            >
              {i + 1}
            </span>
            <span className="font-semibold text-text-primary truncate">{step.label}</span>
          </div>
        ))}
      </div>

      {/* Upload & Saved Models Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upload Card */}
        <div style={{ animationDelay: '100ms' }} className="card-rise lg:col-span-7 glass-card p-6 space-y-5">
          <div>
            <label className="block text-[13px] font-semibold text-text-secondary mb-2">
              Target Construction Project
            </label>
            <div className="flex items-center gap-3 px-4 py-3 bg-white/85 dark:bg-[#0E1B30]/75 border border-slate-200 dark:border-white/15 rounded-xl focus-within:border-emerald-500/60 dark:focus-within:border-[#A3E635]/60 transition-all hover:border-emerald-500/40 dark:hover:border-[#A3E635]/40">
              <Building className="w-5 h-5 text-emerald-600 dark:text-[#A3E635] shrink-0" />
              <select
                value={selectedProjectId}
                onChange={(e) => {
                  const nextId = Number(e.target.value);
                  setSelectedProjectId(nextId);
                  const found = projects.find((p) => p.id === nextId);
                  if (found) setCurrentProject(found);
                }}
                className="w-full bg-transparent text-sm font-medium text-text-primary focus:outline-none cursor-pointer"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id} className="bg-bg-card text-text-primary">
                    {p.name} ({p.location || 'Active'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) handleFilePick(dropped);
            }}
            className={`group/drop blueprint-grid border-2 border-dashed rounded-2xl p-9 flex flex-col items-center justify-center cursor-pointer transition-all duration-200 text-center ${
              isDragging
                ? 'border-emerald-500 bg-emerald-500/10 dark:border-[#A3E635] dark:bg-[#A3E635]/10 scale-[1.01]'
                : 'border-slate-300/85 dark:border-white/15 hover:border-emerald-500/60 dark:hover:border-[#A3E635]/60 bg-white/55 dark:bg-[#071121]/45'
            }`}
          >
            <input
              type="file"
              accept=".ifc,.ifczip,.obj,.stl,.glb,.gltf"
              onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
              className="hidden"
            />
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:bg-[#A3E635]/15 dark:border-[#A3E635]/35 dark:text-[#A3E635] flex items-center justify-center mb-3.5 transition-all duration-300 group-hover/drop:scale-110 group-hover/drop:shadow-[0_0_20px_rgba(163,230,53,0.28)]">
              <FileBox className="w-7 h-7" />
            </div>
            <p className="text-base font-semibold text-text-primary">
              {file ? file.name : 'Drag & drop BIM blueprint or click to browse'}
            </p>
            <p className="text-[13px] text-text-muted mt-1.5">
              {file
                ? `${(file.size / (1024 * 1024)).toFixed(2)} MB selected${
                    webIfcSummary ? ` · web-ifc pre-check: ${webIfcSummary.schema} (${webIfcSummary.count} types)` : ''
                  }`
                : 'Supports real IFC / IFCZIP (IfcOpenShell) and OBJ / STL (Trimesh)'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 mt-4 text-xs font-mono">
              {['.IFC', '.IFCZIP', '.OBJ', '.STL', '.GLB'].map((ext) => (
                <span
                  key={ext}
                  className="px-3 py-1 rounded-lg bg-white/90 dark:bg-[#0E1B30]/80 border border-slate-200 dark:border-white/15 text-emerald-700 dark:text-[#A3E635] font-semibold transition-all duration-200 group-hover/drop:-translate-y-0.5"
                >
                  {ext}
                </span>
              ))}
            </div>
          </label>

          {file && (
            <div className="p-4 rounded-xl bg-white/75 dark:bg-[#0E1B30]/75 border border-slate-200 dark:border-white/15 space-y-3 text-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <FileCheck2 className="w-5 h-5 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold text-text-primary truncate">{file.name}</p>
                    <p className="text-xs text-text-muted">
                      {(file.size / (1024 * 1024)).toFixed(2)} MB · Ready for real extraction
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {uploading ? (
                    <button
                      type="button"
                      onClick={handleCancelUpload}
                      className="px-4 py-2 rounded-xl bg-red-500/15 border border-red-500/35 text-red-400 text-[13px] font-semibold flex items-center gap-1.5 transition-all hover:scale-105 active:scale-95"
                    >
                      <X className="w-4 h-4" />
                      <span>Cancel {uploadProgress}%</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleUpload}
                      className="group/up btn-primary text-[13px] py-2.5 px-5 flex items-center gap-2 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(16,185,129,0.3)] dark:hover:shadow-[0_10px_24px_rgba(163,230,53,0.3)] active:translate-y-0"
                    >
                      <Upload className="w-4 h-4 transition-transform duration-200 group-hover/up:-translate-y-0.5" />
                      <span>Parse Structural & MEP Entities</span>
                    </button>
                  )}
                </div>
              </div>
              {uploading && (
                <div className="w-full h-2 rounded-full bg-bg-navy overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 dark:from-[#A3E635] dark:to-[#38BDF8] transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Active Background Job Progress */}
          {activeJob && activeJob.status !== 'completed' && activeJob.status !== 'failed' && activeJob.status !== 'cancelled' && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 dark:bg-[#A3E635]/10 dark:border-[#A3E635]/30 space-y-2 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-emerald-700 dark:text-[#A3E635] flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{activeJob.stage_message || activeJob.status}</span>
                </span>
                <button
                  type="button"
                  onClick={handleCancelJob}
                  className="text-xs text-red-400 hover:underline font-semibold"
                >
                  Cancel Job
                </button>
              </div>
              <div className="w-full h-2 rounded-full bg-bg-navy overflow-hidden">
                <div
                  className="h-full bg-emerald-500 dark:bg-[#A3E635] transition-all duration-300"
                  style={{ width: `${activeJob.progress_pct || 10}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-severity-critical/10 border border-severity-critical/30 text-severity-critical text-[13px] flex items-start gap-2.5">
              <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Previously Processed BIM Models List */}
        <div style={{ animationDelay: '150ms' }} className="card-rise lg:col-span-5 glass-card p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-text-primary">
                Project BIM Model Versions ({models.length})
              </h2>
              <Link
                to={`/viewer/${selectedProjectId}`}
                className="group/twin text-[13px] font-semibold text-emerald-600 dark:text-[#A3E635] inline-flex items-center gap-1.5 hover:underline transition-all"
              >
                <span>Open 3D Twin</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover/twin:translate-x-1" />
              </Link>
            </div>

            {models.length === 0 ? (
              <div className="p-6 rounded-xl bg-white/55 dark:bg-[#071121]/45 border border-slate-200 dark:border-white/10 text-center text-[13px] text-text-muted">
                No BIM models processed yet for this project. Upload an `.ifc`, `.ifczip`, `.obj`, or `.stl` file to begin.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[270px] overflow-y-auto pr-1">
                {models.map((m) => {
                  const selected = m.id === activeModelId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setActiveModelId(m.id)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] flex items-center justify-between gap-3 ${
                        selected
                          ? 'bg-emerald-500/10 border-emerald-500/50 dark:bg-[#A3E635]/10 dark:border-[#A3E635]/45 shadow-sm'
                          : 'bg-white/60 dark:bg-[#0E1B30]/65 border-slate-200/80 dark:border-white/12 hover:border-emerald-500/40 dark:hover:border-white/30'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-white/90 dark:bg-[#071121]/80 border border-slate-200 dark:border-white/15 font-mono text-[11px] text-emerald-700 dark:text-[#A3E635] font-semibold">
                            v{m.version_number || 1} · {m.file_format}
                          </span>
                          <span className="text-sm font-semibold text-text-primary truncate">
                            {m.original_filename}
                          </span>
                        </div>
                        <p className="text-xs text-text-muted mt-1">
                          {(m.num_elements || 0).toLocaleString()} elements ·{' '}
                          {((m.file_size || 0) / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize shrink-0 ${
                          m.processing_status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:bg-[#A3E635]/15 dark:text-[#A3E635]'
                            : m.processing_status === 'failed'
                            ? 'bg-severity-critical/15 text-severity-critical'
                            : 'bg-sky-500/15 text-sky-400'
                        }`}
                      >
                        {m.processing_status}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {modelDetail && (
            <div className="p-4 rounded-xl bg-white/65 dark:bg-[#071121]/55 border border-slate-200 dark:border-white/12 text-[13px] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-text-muted">Schema / Engine:</span>
                <span className="font-mono font-semibold text-text-primary">{modelDetail.schema_version || modelDetail.file_format}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">Processing Time:</span>
                <span className="font-mono font-semibold text-text-primary">
                  {modelDetail.processing_duration_sec != null ? `${modelDetail.processing_duration_sec}s` : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">Building Size:</span>
                <span className="font-mono font-semibold text-emerald-700 dark:text-[#38BDF8]">
                  {statistics?.dimensions_m?.width != null
                    ? `${statistics.dimensions_m.width}m × ${statistics.dimensions_m.depth}m × ${statistics.dimensions_m.height}m`
                    : '—'}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dynamic BIM Entity Extraction Dashboard */}
      {statistics && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3.5">
            <div className="kpi-card transition-all duration-200 hover:-translate-y-1 hover:border-emerald-500/45 dark:hover:border-[#A3E635]/45">
              <span className="text-xs font-medium text-text-muted flex items-center gap-1.5">
                <Box className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" /> Total Detected
              </span>
              <p className="text-3xl font-bold text-text-primary tabular-nums">
                {(statistics.total_elements ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="kpi-card transition-all duration-200 hover:-translate-y-1 hover:border-slate-400/50">
              <span className="text-xs font-medium text-text-muted flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-slate-400" /> Structural
              </span>
              <p className="text-3xl font-bold text-text-primary tabular-nums">
                {(catCounts.Structural ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="kpi-card transition-all duration-200 hover:-translate-y-1 hover:border-amber-400/50">
              <span className="text-xs font-medium text-text-muted flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-400" /> Electrical
              </span>
              <p className="text-3xl font-bold text-amber-500 dark:text-amber-400 tabular-nums">
                {(catCounts.Electrical ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="kpi-card transition-all duration-200 hover:-translate-y-1 hover:border-sky-400/50">
              <span className="text-xs font-medium text-text-muted flex items-center gap-1.5">
                <Droplets className="w-4 h-4 text-sky-400" /> Plumbing
              </span>
              <p className="text-3xl font-bold text-sky-500 dark:text-sky-400 tabular-nums">
                {(catCounts.Plumbing ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="kpi-card transition-all duration-200 hover:-translate-y-1 hover:border-emerald-400/50">
              <span className="text-xs font-medium text-text-muted flex items-center gap-1.5">
                <Wind className="w-4 h-4 text-emerald-400" /> HVAC
              </span>
              <p className="text-3xl font-bold text-emerald-500 dark:text-emerald-400 tabular-nums">
                {(catCounts.HVAC ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="kpi-card transition-all duration-200 hover:-translate-y-1 hover:border-slate-300/50">
              <span className="text-xs font-medium text-text-muted flex items-center gap-1.5">
                <DoorOpen className="w-4 h-4 text-slate-400" /> Architectural
              </span>
              <p className="text-3xl font-bold text-text-primary tabular-nums">
                {(catCounts.Architectural ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="kpi-card transition-all duration-200 hover:-translate-y-1 hover:border-emerald-500/45 dark:hover:border-[#A3E635]/45">
              <span className="text-xs font-medium text-text-muted flex items-center gap-1.5">
                <HelpCircle className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" /> Unclassified
              </span>
              <p className="text-3xl font-bold text-emerald-600 dark:text-[#A3E635] tabular-nums">
                {(catCounts.Unclassified ?? 0).toLocaleString()}
              </p>
            </div>
          </div>

          {/* Warnings / Errors Banner */}
          {(statistics.warnings?.length > 0 || statistics.error_message) && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
              {statistics.error_message && (
                <p className="text-severity-critical font-semibold flex items-center gap-1.5">
                  <XCircle className="w-4 h-4" />
                  <span>Error: {statistics.error_message}</span>
                </p>
              )}
              {(statistics.warnings || []).map((w: string, idx: number) => (
                <p key={idx} className="text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {/* Workbench Tabs */}
          <div className="flex flex-wrap items-center gap-2 p-2 rounded-2xl bg-white/80 dark:bg-[#0E1B30]/80 border border-slate-200/90 dark:border-white/15 backdrop-blur-xl shadow-sm">
            {[
              { id: 'viewer' as WorkspaceTab, label: '3D BIM Inspector', icon: Box },
              { id: 'entities' as WorkspaceTab, label: `Extracted Entities (${entities.length})`, icon: Layers },
              { id: 'clashes' as WorkspaceTab, label: `Clash Detection (${clashes.length})`, icon: ShieldAlert },
              { id: 'compare' as WorkspaceTab, label: 'Model Comparison', icon: GitCompare },
              { id: 'ar' as WorkspaceTab, label: 'Mobile Camera AR', icon: Smartphone },
              { id: 'exports' as WorkspaceTab, label: 'Exports & Integrations', icon: Download },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-2.5 rounded-xl text-[13px] font-semibold flex items-center gap-2 transition-all duration-150 hover:scale-[1.03] active:scale-[0.97] ${
                    active
                      ? 'bg-emerald-600 text-white dark:bg-gradient-to-br dark:from-[#A3E635] dark:to-[#38BDF8] dark:text-slate-950 shadow-md'
                      : 'text-text-secondary hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab 1: Interactive 3D BIM Geometry Viewer + Properties */}
          {activeTab === 'viewer' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8">
                {loadingModel ? (
                  <div className="h-[540px] rounded-2xl bg-white/75 dark:bg-[#0F1E35] border border-slate-200/90 dark:border-white/15 flex items-center justify-center text-sm text-text-muted">
                    Loading extracted 3D geometry...
                  </div>
                ) : (
                  <BIMInfrastructureViewer
                    glbUrl={glbUrl}
                    entities={entities}
                    selectedEntity={selectedEntity}
                    onSelectEntity={setSelectedEntity}
                    visibleCategories={visibleCategories}
                    onToggleCategory={(cat) =>
                      setVisibleCategories((prev) => ({ ...prev, [cat]: prev[cat] === false }))
                    }
                    isolatedGlobalId={isolatedGlobalId}
                    onIsolateGlobalId={setIsolatedGlobalId}
                    clashFocusPoint={clashFocusPoint}
                  />
                )}
              </div>

              {/* Selected Component Properties & Building Analysis Panel */}
              <div className="lg:col-span-4 surface-card p-5 space-y-4 overflow-y-auto max-h-[540px] text-[13px]">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/12">
                  <div className="flex items-center gap-2">
                    {selectedEntity && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEntity(null);
                          setIsolatedGlobalId(null);
                        }}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 text-text-primary transition-all duration-150 hover:scale-105 active:scale-95"
                        title="Back to Building Overview"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
                    )}
                    <h3 className="font-display font-bold text-base text-text-primary">
                      {selectedEntity ? 'Part Details' : 'Building Analysis'}
                    </h3>
                  </div>
                  {selectedEntity ? (
                    <span
                      className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${
                        CATEGORY_META[selectedEntity.category]?.bg || CATEGORY_META.Unclassified.bg
                      }`}
                    >
                      {selectedEntity.category}
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:bg-[#A3E635]/15 dark:text-[#A3E635] text-xs font-semibold">
                      Ready
                    </span>
                  )}
                </div>

                {selectedEntity ? (
                  <div className="space-y-4">
                    <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-white/[0.05] border border-slate-200/90 dark:border-white/12 space-y-2">
                      <span className="text-xs font-medium text-text-muted block">Building Element</span>
                      <p className="font-bold text-base text-text-primary leading-snug">
                        {selectedEntity.name || selectedEntity.ifc_type.replace(/^Ifc/, '')}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-xs font-mono text-emerald-700 dark:text-[#38BDF8] font-semibold">
                          Type: {selectedEntity.ifc_type.replace(/^Ifc/, '')}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setIsolatedGlobalId(
                              isolatedGlobalId === selectedEntity.global_id ? null : selectedEntity.global_id
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all duration-150 hover:scale-105 active:scale-95 ${
                            isolatedGlobalId === selectedEntity.global_id
                              ? 'bg-emerald-600 text-white dark:bg-[#A3E635] dark:text-slate-950'
                              : 'bg-white dark:bg-white/10 border border-slate-300 dark:border-white/20 text-text-primary hover:border-emerald-500/50'
                          }`}
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                          <span>
                            {isolatedGlobalId === selectedEntity.global_id ? 'Show Full Building' : 'Focus in 3D'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
                        <span className="text-xs text-text-muted block mb-0.5">Floor / Level</span>
                        <span className="font-semibold text-sm text-text-primary block truncate">
                          {selectedEntity.storey_name || 'Main Structure'}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
                        <span className="text-xs text-text-muted block mb-0.5">Material</span>
                        <span className="font-semibold text-sm text-text-primary block truncate">
                          {selectedEntity.material_name || 'Standard Concrete / Steel'}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
                        <span className="text-xs text-text-muted block mb-0.5">Size (W × D × H)</span>
                        <span className="font-mono font-semibold text-xs text-text-primary block">
                          {(() => {
                            try {
                              const d = JSON.parse(selectedEntity.dimensions_json || '{}');
                              return `${d.width_m ?? 0}m × ${d.depth_m ?? 0}m × ${d.height_m ?? 0}m`;
                            } catch {
                              return 'N/A';
                            }
                          })()}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10">
                        <span className="text-xs text-text-muted block mb-0.5">Position (X, Y, Z)</span>
                        <span className="font-mono font-semibold text-xs text-text-primary block">
                          {(() => {
                            try {
                              const p = JSON.parse(selectedEntity.placement_json || '{}');
                              return `${p.x ?? 0}, ${p.y ?? 0}, ${p.z ?? 0} m`;
                            } catch {
                              return 'N/A';
                            }
                          })()}
                        </span>
                      </div>
                    </div>

                    {selectedEntityRels.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-xs font-semibold text-text-secondary block">
                          Connected Building Parts ({selectedEntityRels.length})
                        </span>
                        <div className="space-y-1.5 max-h-32 overflow-y-auto">
                          {selectedEntityRels.map((r) => (
                            <div
                              key={r.id}
                              className="px-3 py-2 rounded-lg bg-slate-100/70 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 flex justify-between items-center text-xs"
                            >
                              <span className="font-medium text-emerald-700 dark:text-[#38BDF8]">{r.relationship_type}</span>
                              <span className="text-text-primary font-medium truncate ml-2">{r.target_label || 'Element'}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <details className="rounded-xl bg-slate-100/60 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/10 p-3">
                      <summary className="cursor-pointer text-xs font-semibold text-text-secondary hover:text-text-primary select-none">
                        Technical IFC Data & ID ({selectedEntity.global_id})
                      </summary>
                      <pre className="mt-2.5 p-2.5 rounded-lg bg-white/80 dark:bg-black/30 border border-slate-200 dark:border-white/10 text-[11px] font-mono text-text-secondary overflow-x-auto max-h-40">
                        {(() => {
                          try {
                            return JSON.stringify(JSON.parse(selectedEntity.properties_json || '{}'), null, 2);
                          } catch {
                            return '{}';
                          }
                        })()}
                      </pre>
                    </details>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-[13px] leading-relaxed text-text-secondary">
                      This blueprint contains{' '}
                      <span className="font-bold text-text-primary">
                        {(statistics.total_elements ?? entities.length).toLocaleString()} building parts
                      </span>
                      . Click any object in the 3D view on the left—or choose a part below—to inspect its exact dimensions and material.
                    </p>

                    {statistics?.dimensions_m?.width != null && (
                      <div className="p-3.5 rounded-xl bg-emerald-500/8 dark:bg-[#38BDF8]/10 border border-emerald-500/25 dark:border-[#38BDF8]/25">
                        <span className="text-xs font-semibold text-emerald-800 dark:text-[#38BDF8] block mb-1">
                          Overall Building Footprint
                        </span>
                        <p className="text-sm font-bold text-text-primary">
                          {statistics.dimensions_m.width} m wide × {statistics.dimensions_m.depth} m deep ×{' '}
                          {statistics.dimensions_m.height} m tall
                        </p>
                      </div>
                    )}

                    <div className="space-y-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-text-muted block">
                        What Was Detected
                      </span>
                      <div className="space-y-1.5">
                        {[
                          { key: 'Structural', desc: 'Walls, columns, beams & slabs' },
                          { key: 'Architectural', desc: 'Doors, windows & facades' },
                          { key: 'HVAC', desc: 'Air ducts, vents & chillers' },
                          { key: 'Electrical', desc: 'Lighting, panels & conduits' },
                          { key: 'Plumbing', desc: 'Pipes, drains & water fixtures' },
                          { key: 'Unclassified', desc: 'Other general geometry elements' },
                        ]
                          .filter((item) => (catCounts[item.key] ?? 0) > 0)
                          .map((item) => {
                            const count = catCounts[item.key] ?? 0;
                            const meta = CATEGORY_META[item.key];
                            return (
                              <div
                                key={item.key}
                                className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-100/75 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: meta?.color || '#CBD5E1' }}
                                  />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-[13px] text-text-primary">{item.key}</p>
                                    <p className="text-[11px] text-text-muted truncate">{item.desc}</p>
                                  </div>
                                </div>
                                <span className="font-bold text-sm text-text-primary tabular-nums ml-2">
                                  {count.toLocaleString()}
                                </span>
                              </div>
                            );
                          })}
                      </div>
                    </div>

                    {entities.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-text-muted block">
                          Quick Inspect (Click Any Part)
                        </span>
                        <div className="space-y-1.5">
                          {entities.slice(0, 5).map((ent) => (
                            <button
                              key={ent.id}
                              type="button"
                              onClick={() => setSelectedEntity(ent)}
                              className="w-full text-left px-3 py-2 rounded-xl bg-white/80 hover:bg-emerald-50 dark:bg-white/[0.04] dark:hover:bg-white/10 border border-slate-200/90 dark:border-white/10 hover:border-emerald-500/45 dark:hover:border-[#A3E635]/45 flex items-center justify-between gap-2 transition-all duration-150 hover:translate-x-0.5 active:scale-[0.99]"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-[13px] text-text-primary truncate">
                                  {ent.name || ent.ifc_type.replace(/^Ifc/, '')}
                                </p>
                                <p className="text-[11px] text-text-muted truncate">
                                  {ent.category} · {ent.storey_name || 'Main Structure'}
                                </p>
                              </div>
                              <ArrowRight className="w-4 h-4 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 2: Extracted Entities Table */}
          {activeTab === 'entities' && (
            <div className="surface-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                  <input
                    type="text"
                    value={entitySearch}
                    onChange={(e) => setEntitySearch(e.target.value)}
                    placeholder="Search GlobalId, name, IFC type, material..."
                    className="input-field pl-8 py-2 text-xs"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={entityCatFilter}
                    onChange={(e) => setEntityCatFilter(e.target.value)}
                    className="input-field py-2 text-xs w-auto"
                  >
                    <option value="all">All Categories</option>
                    {Object.keys(CATEGORY_META).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={entityStoreyFilter}
                    onChange={(e) => setEntityStoreyFilter(e.target.value)}
                    className="input-field py-2 text-xs w-auto"
                  >
                    <option value="all">All Storeys</option>
                    {storeysList.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto max-h-[420px] overflow-y-auto rounded-xl border border-white/10">
                <table className="w-full text-left text-xs">
                  <thead className="bg-bg-secondary sticky top-0 text-[11px] text-text-muted uppercase">
                    <tr>
                      <th className="p-3">GlobalId</th>
                      <th className="p-3">Name</th>
                      <th className="p-3">IFC / Mesh Type</th>
                      <th className="p-3">Category</th>
                      <th className="p-3">Storey</th>
                      <th className="p-3">Material</th>
                      <th className="p-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredEntities.slice(0, 250).map((e) => (
                      <tr key={e.id} className="hover:bg-white/5">
                        <td className="p-3 font-mono text-[11px] text-accent-cyan">{e.global_id}</td>
                        <td className="p-3 font-medium text-text-primary">{e.name || '—'}</td>
                        <td className="p-3 font-mono text-[11px] text-text-secondary">{e.ifc_type}</td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                              CATEGORY_META[e.category]?.bg || CATEGORY_META.Unclassified.bg
                            }`}
                          >
                            {e.category}
                          </span>
                        </td>
                        <td className="p-3 text-text-secondary">{e.storey_name || '—'}</td>
                        <td className="p-3 text-text-muted">{e.material_name || '—'}</td>
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEntity(e);
                              setIsolatedGlobalId(e.global_id);
                              setActiveTab('viewer');
                            }}
                            className="text-accent-cyan hover:underline font-semibold"
                          >
                            Inspect & Isolate
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredEntities.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-text-muted">
                          No extracted entities match the current filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab 3: Geometric Clash Detection */}
          {activeTab === 'clashes' && (
            <div className="surface-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-sm text-text-primary">
                    Cross-System Geometric Clash Detection
                  </h3>
                  <p className="text-xs text-text-muted">
                    Distinguishes geometric bounding-box intersections from confirmed hard engineering conflicts (MEP vs Structural / Pipe vs Conduit).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunClashDetection}
                  disabled={runningClash}
                  className="btn-primary text-xs py-2 px-4"
                >
                  {runningClash ? 'Analyzing Geometry...' : 'Re-Run Clash Detection'}
                </button>
              </div>

              {clashes.length === 0 ? (
                <div className="p-8 rounded-xl bg-bg-secondary/60 border border-white/10 text-center text-xs text-text-muted">
                  No geometric clashes detected across distinct infrastructure categories in this model.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {clashes.map((c) => {
                    const loc = (() => {
                      try {
                        return JSON.parse(c.location_json || '{}');
                      } catch {
                        return {};
                      }
                    })();
                    return (
                      <div
                        key={c.id}
                        className="p-3.5 rounded-xl bg-bg-secondary border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                c.classification === 'confirmed_conflict'
                                  ? 'bg-red-500/20 text-red-400 border border-red-500/35'
                                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                              }`}
                            >
                              {c.classification === 'confirmed_conflict' ? 'Confirmed Conflict' : 'Geometric Intersection'}
                            </span>
                            <span className="font-semibold text-text-primary">{c.clash_pair_type}</span>
                            <span className="font-mono text-accent-cyan">{c.overlap_mm} mm overlap</span>
                          </div>
                          <p className="text-text-secondary">{c.description}</p>
                          <p className="font-mono text-[10px] text-text-muted">
                            Location: ({loc.x ?? 0}, {loc.y ?? 0}, {loc.z ?? 0}) m
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (loc.x != null) {
                              setClashFocusPoint([loc.x, loc.y, loc.z]);
                            }
                            setActiveTab('viewer');
                          }}
                          className="btn-ghost text-xs py-1.5 px-3 shrink-0"
                        >
                          Focus in 3D
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Model Version Comparison */}
          {activeTab === 'compare' && (
            <div className="surface-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-sm text-text-primary">
                    BIM Version Comparison (Geometry, Properties & Presence)
                  </h3>
                  <p className="text-xs text-text-muted">
                    Compare active model <strong>{modelDetail?.original_filename}</strong> against another uploaded version in this project.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={compareTargetId}
                    onChange={(e) => setCompareTargetId(Number(e.target.value))}
                    className="input-field py-2 text-xs w-64"
                  >
                    <option value="">Select target version...</option>
                    {models
                      .filter((m) => m.id !== activeModelId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          v{m.version_number || 1} · {m.original_filename}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleCompareModels}
                    disabled={comparing || !compareTargetId}
                    className="btn-primary text-xs py-2 px-4"
                  >
                    {comparing ? 'Comparing...' : 'Compare Versions'}
                  </button>
                </div>
              </div>

              {compareResult && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                      <span className="text-text-muted block">Added Elements</span>
                      <span className="text-xl font-bold text-emerald-400">{compareResult.summary.added}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30">
                      <span className="text-text-muted block">Removed Elements</span>
                      <span className="text-xl font-bold text-red-400">{compareResult.summary.removed}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
                      <span className="text-text-muted block">Modified Elements</span>
                      <span className="text-xl font-bold text-amber-400">{compareResult.summary.modified}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                      <span className="text-text-muted block">Unchanged</span>
                      <span className="text-xl font-bold text-text-primary">{compareResult.summary.unchanged}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 5: Mobile Camera AR */}
          {activeTab === 'ar' && (
            <MobileAROverlay
              projectId={selectedProjectId}
              bimModelId={activeModelId}
              glbUrl={glbUrl}
              entities={entities}
            />
          )}

          {/* Tab 6: Exports & BIM Ecosystem Integrations */}
          {activeTab === 'exports' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 surface-card p-5 space-y-4">
                <h3 className="font-display font-bold text-sm text-text-primary">
                  Export Extracted BIM Data & Reports
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {[
                    { fmt: 'json' as const, label: 'Extracted Entities (.JSON)' },
                    { fmt: 'csv' as const, label: 'Element Schedule (.CSV)' },
                    { fmt: 'report' as const, label: 'Processing Report (.TXT)' },
                    { fmt: 'clashes' as const, label: 'Clash Detection Report (.JSON)' },
                    { fmt: 'glb' as const, label: 'Processed 3D Geometry (.GLB)' },
                  ].map((item) => (
                    <button
                      key={item.fmt}
                      type="button"
                      onClick={() => handleExport(item.fmt)}
                      className="p-3 rounded-xl bg-bg-secondary hover:bg-white/10 border border-white/10 flex items-center justify-between font-semibold text-text-primary"
                    >
                      <span>{item.label}</span>
                      <Download className="w-4 h-4 text-accent-cyan" />
                    </button>
                  ))}
                </div>

                {modelDetail?.logs?.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <span className="text-[11px] font-semibold text-text-secondary block">
                      Processing Audit Log
                    </span>
                    <div className="max-h-40 overflow-y-auto space-y-1 text-[11px] font-mono bg-bg-secondary p-3 rounded-xl border border-white/10">
                      {modelDetail.logs.map((l: any) => (
                        <div key={l.id} className={l.level === 'error' ? 'text-red-400' : 'text-text-secondary'}>
                          [{l.stage}] {l.message}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="lg:col-span-6 surface-card p-5 space-y-4 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm text-text-primary flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-accent-cyan" />
                    Connected BIM Engines & Cloud Integrations
                  </h3>
                  <Link to="/settings" className="text-accent-cyan hover:underline font-semibold">
                    Configure Credentials
                  </Link>
                </div>

                <div className="space-y-2.5">
                  <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-text-primary">IfcOpenShell + Trimesh</p>
                      <p className="text-[11px] text-text-muted">Local IFC/IFCZIP/OBJ/STL extraction (No API key needed)</p>
                    </div>
                    <CheckCircle2 className="w-4 h-4 text-severity-success" />
                  </div>

                  <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-text-primary">That Open Engine + web-ifc + Three.js</p>
                      <p className="text-[11px] text-text-muted">Local WASM IFC & WebGL 3D inspection (No commercial key needed)</p>
                    </div>
                    <CheckCircle2 className="w-4 h-4 text-severity-success" />
                  </div>

                  <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-text-primary">Autodesk Platform Services (APS)</p>
                        <p className="text-[11px] text-text-muted">
                          {integrations?.autodesk_aps?.configured
                            ? `Configured (${integrations.autodesk_aps.client_id_masked})`
                            : 'Requires APS_CLIENT_ID & APS_CLIENT_SECRET in Settings / .env'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await bimAPI.testAps();
                          setApsTestResult(r.data);
                        }}
                        className="btn-ghost py-1 px-2.5 text-[11px]"
                      >
                        Test OAuth
                      </button>
                    </div>
                    {apsTestResult && (
                      <p className="text-[11px] font-mono text-accent-cyan">
                        {apsTestResult.authenticated ? 'APS OAuth Token Valid' : apsTestResult.error}
                      </p>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-text-primary">Speckle BIM Data Exchange</p>
                        <p className="text-[11px] text-text-muted">
                          {integrations?.speckle?.configured
                            ? `Configured (${integrations.speckle.server_url})`
                            : 'Requires SPECKLE_TOKEN in Settings / .env'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await bimAPI.listSpeckleStreams();
                          setSpeckleStreams(r.data);
                        }}
                        className="btn-ghost py-1 px-2.5 text-[11px]"
                      >
                        Check Streams
                      </button>
                    </div>
                    {speckleStreams && (
                      <p className="text-[11px] font-mono text-accent-cyan">
                        {speckleStreams.connected
                          ? `Connected · ${speckleStreams.streams?.length || 0} stream(s) found`
                          : speckleStreams.error}
                      </p>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-text-primary">Google ARCore & Apple ARKit / WebXR</p>
                      <p className="text-[11px] text-text-muted">
                        WebXR ARCore on Android Chrome + Live Camera Three.js Overlay on iOS/Desktop
                      </p>
                    </div>
                    <a
                      href="https://developers.google.com/ar"
                      target="_blank"
                      rel="noreferrer"
                      className="text-accent-cyan inline-flex items-center gap-1"
                    >
                      Docs <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default BIMUploadPage;
