import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plane,
  Upload,
  Calendar,
  GitCompare,
  Layers,
  AlertTriangle,
  Download,
  Cpu,
  Wind,
  Thermometer,
  MapPin,
  RefreshCw,
  Trash2,
  ScanSearch,
  Sparkles,
  Package,
  Wrench,
  Video,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { defectsAPI, droneAPI, iotAPI, photogrammetryAPI, projectsAPI, urbanAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';
import PhotogrammetryPreviewCanvas from '@/components/three/PhotogrammetryPreviewCanvas';

export const DroneVisionPage: React.FC = () => {
  const { currentProject, activeProjectId } = useProjectStore();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(currentProject?.id || activeProjectId || 1);
  const [title, setTitle] = useState('Aerial Roof & Facade Flight');
  const [inspectionDate, setInspectionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [floorLabel, setFloorLabel] = useState('Roof / Facade');
  const [files, setFiles] = useState<File[]>([]);
  const [stagedPreviews, setStagedPreviews] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [capabilities, setCapabilities] = useState<any>(null);
  const [defectStatus, setDefectStatus] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [selectedJob, setSelectedJob] = useState<any>(null);
  const [previewCloud, setPreviewCloud] = useState<{ points: number[][]; colors: number[][] }>({
    points: [],
    colors: [],
  });
  const [constructionPlan, setConstructionPlan] = useState<any | null>(null);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [defectScanResult, setDefectScanResult] = useState<any | null>(null);
  const [scanningDefects, setScanningDefects] = useState(false);

  // Live Flight Environment & IoT Telemetry state
  const [flightWeather, setFlightWeather] = useState<any>(null);
  const [siteElevation, setSiteElevation] = useState<number | null>(null);
  const [siteUtm, setSiteUtm] = useState<any>(null);
  const [liveTelemetry, setLiveTelemetry] = useState<any>(null);
  const [refreshingTelemetry, setRefreshingTelemetry] = useState(false);

  const [compareData, setCompareData] = useState<any>(null);
  const [compareClouds, setCompareClouds] = useState<{
    base: { points: number[][]; colors: number[][] };
    target: { points: number[][]; colors: number[][] };
  } | null>(null);
  const [dateFilter, setDateFilter] = useState<'all' | '7d' | '30d'>('all');
  const [baseId, setBaseId] = useState<string>('');
  const [targId, setTargId] = useState<string>('');

  const loadHistory = async (pid: number) => {
    try {
      const res = await droneAPI.history(pid);
      const list = res.data || [];
      setHistory(list);
      if (list.length > 0 && !selectedJob) {
        setSelectedJob(list[0]);
      }
      const completed = list.filter((j: any) => j.status === 'completed');
      if (completed.length >= 2) {
        setBaseId(String(completed[completed.length - 1].id));
        setTargId(String(completed[0].id));
      }
    } catch {}
  };

  useEffect(() => {
    const urls = files.map((f) =>
      f.type.startsWith('image/') || f.type.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(f.name)
        ? URL.createObjectURL(f)
        : ''
    );
    setStagedPreviews(urls);
    return () => {
      urls.forEach((u) => {
        if (u) URL.revokeObjectURL(u);
      });
    };
  }, [files]);

  const loadFlightTelemetry = async (pid: number, projList: any[]) => {
    setRefreshingTelemetry(true);
    try {
      const proj = projList.find((p) => p.id === pid);
      const locQuery = proj?.location || 'Kolkata, India';
      const [geoRes, telRes] = await Promise.all([
        urbanAPI.geocode(locQuery).catch(() => ({ data: { results: [] } })),
        iotAPI.telemetry(pid).catch(() => ({ data: null })),
      ]);
      setLiveTelemetry(telRes.data || null);
      const firstGeo = geoRes.data?.results?.[0];
      const lat = firstGeo?.lat ?? 22.5448;
      const lon = firstGeo?.lon ?? 88.3976;
      const [wxRes, elRes, utmRes] = await Promise.all([
        urbanAPI.weather(lat, lon).catch(() => ({ data: null })),
        urbanAPI.elevation(lat, lon).catch(() => ({ data: null })),
        urbanAPI.coordinates(lat, lon).catch(() => ({ data: null })),
      ]);
      setFlightWeather(wxRes.data || null);
      setSiteElevation(elRes.data?.elevation_m ?? null);
      setSiteUtm(utmRes.data || null);
    } finally {
      setRefreshingTelemetry(false);
    }
  };

  useEffect(() => {
    projectsAPI.list().then((res) => {
      const list = res.data || [];
      setProjects(list);
      const initId = currentProject?.id || (list.length ? list[0].id : 1);
      setSelectedProjectId(initId);
      loadFlightTelemetry(initId, list);
    }).catch(() => {});
    droneAPI.capabilities().then((res) => setCapabilities(res.data)).catch(() => {});
    defectsAPI.modelStatus().then((res) => setDefectStatus(res.data)).catch(() => {});
  }, [currentProject?.id]);

  useEffect(() => {
    if (!selectedProjectId) return;
    loadHistory(selectedProjectId);
    if (projects.length > 0) loadFlightTelemetry(selectedProjectId, projects);
    const interval = setInterval(() => {
      iotAPI.telemetry(selectedProjectId).then((r) => setLiveTelemetry(r.data)).catch(() => {});
    }, 15000);
    return () => clearInterval(interval);
  }, [selectedProjectId]);

  useEffect(() => {
    setDefectScanResult(null);
    if (selectedJob?.status === 'completed' && selectedJob?.id) {
      photogrammetryAPI
        .points(selectedJob.id)
        .then((res) => setPreviewCloud({ points: res.data.points || [], colors: res.data.colors || [] }))
        .catch(() => setPreviewCloud({ points: [], colors: [] }));

      let parsedPlan: any = null;
      try {
        const m = JSON.parse(selectedJob.metrics_json || '{}');
        parsedPlan = m?.construction_plan || null;
      } catch {
        parsedPlan = null;
      }
      if (parsedPlan) {
        setConstructionPlan(parsedPlan);
      } else {
        setLoadingPlan(true);
        photogrammetryAPI
          .constructionPlan(selectedJob.id, false)
          .then((res) => setConstructionPlan(res.data))
          .catch(() => setConstructionPlan(null))
          .finally(() => setLoadingPlan(false));
      }
    } else {
      setPreviewCloud({ points: [], colors: [] });
      setConstructionPlan(null);
    }
  }, [selectedJob?.id, selectedJob?.status, selectedJob?.metrics_json]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      toast.error('Select aerial drone photo(s) or flight video.');
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    try {
      const res = await droneAPI.upload(
        selectedProjectId,
        title,
        files,
        inspectionDate,
        floorLabel,
        (p) => setUploadProgress(p)
      );
      const job = res.data;
      setSelectedJob(job);
      setFiles([]);
      toast.success('Aerial capture uploaded. Running 3D reconstruction & AI analysis...');

      await droneAPI.process(job.id);
      const poll = setInterval(async () => {
        try {
          const stRes = await photogrammetryAPI.status(job.id);
          const st = stRes.data;
          setSelectedJob((prev: any) => ({ ...prev, ...st }));
          if (st.status === 'completed' || st.status === 'failed') {
            clearInterval(poll);
            loadHistory(selectedProjectId);
            if (st.status === 'completed') {
              const fullJob = await photogrammetryAPI.get(job.id).catch(() => ({ data: st }));
              setSelectedJob(fullJob.data);
              toast.success(`Aerial reconstruction built ${st.point_count?.toLocaleString()} points!`);
            } else {
              toast.error(st.error_message || 'Aerial photogrammetry failed');
            }
          }
        } catch {
          clearInterval(poll);
        }
      }, 900);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Drone upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteJob = async (e: React.MouseEvent, job: any) => {
    e.stopPropagation();
    try {
      await photogrammetryAPI.delete(job.id);
      const remaining = history.filter((item) => item.id !== job.id);
      setHistory(remaining);
      if (selectedJob?.id === job.id) {
        setSelectedJob(remaining[0] || null);
      }
      toast.success(`Deleted aerial flight "${job.title}"`);
    } catch {
      toast.error('Could not delete drone inspection');
    }
  };

  const handleDetectAerialDefects = async () => {
    if (!selectedJob?.id) return;
    setScanningDefects(true);
    try {
      const res = await droneAPI.detectDefects(selectedJob.id);
      setDefectScanResult(res.data);
      toast.success(`Aerial inspection found ${res.data.defects_found} surface defect(s) via ${res.data.model_engine}`);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Aerial defect scan failed');
    } finally {
      setScanningDefects(false);
    }
  };

  const handleCompareFlights = async () => {
    try {
      const res = await droneAPI.compare(
        selectedProjectId,
        baseId ? Number(baseId) : undefined,
        targId ? Number(targId) : undefined
      );
      setCompareData(res.data);
      if (!res.data.comparable) {
        setCompareClouds(null);
        toast.error(res.data.message);
      } else {
        const bId = res.data.baseline?.id;
        const tId = res.data.target?.id;
        if (bId && tId) {
          Promise.all([photogrammetryAPI.points(bId), photogrammetryAPI.points(tId)])
            .then(([bPts, tPts]) => {
              setCompareClouds({
                base: { points: bPts.data.points || [], colors: bPts.data.colors || [] },
                target: { points: tPts.data.points || [], colors: tPts.data.colors || [] },
              });
            })
            .catch(() => setCompareClouds(null));
        }
        toast.success('Aerial flight comparison computed');
      }
    } catch {
      toast.error('Could not compare flights');
    }
  };

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto">
      {/* Header */}
      <div className="glass-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-accent-blue/15 border border-accent-blue/35 text-accent-cyan text-[11px] font-bold inline-flex items-center gap-1.5">
              <Plane className="w-3.5 h-3.5" />
              DRONEVISION · AERIAL CONSTRUCTION INTELLIGENCE
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/35 text-accent-cyan text-[10px] font-semibold inline-flex items-center gap-1">
              {capabilities?.colmap_available ? `PyCOLMAP ${capabilities?.pycolmap_version || ''} + OpenCV SfM` : 'OpenCV Dense SfM'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary tracking-tight">
            Aerial Site Scans & Flight Timeline
          </h1>
          <p className="text-xs text-text-secondary mt-1 max-w-2xl">
            Upload UAV photographs or aerial walkthrough videos for real-time 3D reconstruction, live site flight-wind telemetry, YOLOv8/CV aerial defect scanning, and BIM material intelligence.
          </p>
        </div>

        <select
          value={selectedProjectId}
          onChange={(e) => {
            setSelectedProjectId(Number(e.target.value));
            setSelectedJob(null);
            setCompareData(null);
          }}
          className="input-field py-2 text-xs max-w-xs"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id} className="bg-bg-card">
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* Live Multi-API Flight Telemetry & Engine Readiness Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
        <div className="surface-card p-3.5 flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] text-text-muted uppercase flex items-center gap-1">
              <Wind className="w-3 h-3 text-accent-cyan" /> Flight Wind &amp; Safety
            </span>
            <p className="font-mono font-bold text-text-primary mt-0.5">
              {flightWeather?.wind_kmh ?? liveTelemetry?.crane_safety?.wind_speed_kmh ?? '—'} km/h
            </p>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              Number(flightWeather?.wind_kmh ?? 18) > 28
                ? 'bg-[#F5A623]/15 text-[#F5A623]'
                : 'bg-[#22C55E]/15 text-[#22C55E]'
            }`}
          >
            {Number(flightWeather?.wind_kmh ?? 18) > 28 ? 'GUST CAUTION' : 'FLIGHT SAFE'}
          </span>
        </div>

        <div className="surface-card p-3.5 flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] text-text-muted uppercase flex items-center gap-1">
              <Thermometer className="w-3 h-3 text-accent-cyan" /> Live Weather
            </span>
            <p className="font-mono font-bold text-text-primary mt-0.5">
              {flightWeather ? `${flightWeather.temp_c}°C · ${flightWeather.humidity}% RH` : 'Fetching...'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadFlightTelemetry(selectedProjectId, projects)}
            className="p-1.5 rounded-lg bg-bg-secondary border border-white/10 text-accent-cyan hover:border-accent-cyan/40"
            title="Refresh live weather & elevation"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingTelemetry ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="surface-card p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] text-text-muted uppercase flex items-center gap-1">
              <MapPin className="w-3 h-3 text-accent-cyan" /> Site GIS &amp; Altitude
            </span>
            <p className="font-mono font-bold text-text-primary mt-0.5 truncate">
              {siteElevation !== null ? `${siteElevation}m ASL` : '—'} {siteUtm?.zone ? `· UTM ${siteUtm.zone}` : ''}
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-accent-cyan/15 text-accent-cyan text-[10px] font-semibold shrink-0">
            {flightWeather?.source || 'GIS Live'}
          </span>
        </div>

        <div className="surface-card p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] text-text-muted uppercase flex items-center gap-1">
              <ScanSearch className="w-3 h-3 text-accent-cyan" /> Active Vision &amp; 3D
            </span>
            <p className="font-mono font-bold text-accent-cyan mt-0.5 truncate">
              {defectStatus?.weights_present ? 'YOLOv8 + Open3D' : 'CV Hybrid + Open3D'}
            </p>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-accent-cyan/15 text-accent-cyan text-[10px] font-bold shrink-0">
            {capabilities?.open3d_available ? `v${capabilities.open3d_version}` : 'Ready'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upload Form & Flight Timeline */}
        <div className="lg:col-span-5 space-y-6">
          <form onSubmit={handleUpload} className="surface-card p-6 space-y-4">
            <h2 className="text-base font-display font-bold text-text-primary">
              Upload Drone Flight Media
            </h2>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-text-secondary mb-1">Inspection Date</label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                  <input
                    type="date"
                    value={inspectionDate}
                    onChange={(e) => setInspectionDate(e.target.value)}
                    className="input-field pl-9 py-2 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-text-secondary mb-1">Zone / Elevation</label>
                <input
                  type="text"
                  value={floorLabel}
                  onChange={(e) => setFloorLabel(e.target.value)}
                  className="input-field py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-text-secondary mb-1">Flight Mission Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field py-2 text-xs"
              />
            </div>

            <label className="blueprint-grid border-2 border-dashed border-white/15 hover:border-accent-cyan/50 rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer bg-bg-secondary/50">
              <input
                type="file"
                multiple
                accept="image/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.avi,.mkv,.m4v"
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  if (picked.length) setFiles((prev) => [...prev, ...picked]);
                }}
                className="hidden"
              />
              <Plane className="w-7 h-7 text-accent-cyan mb-2" />
              <p className="text-xs font-semibold text-text-primary">
                {files.length > 0
                  ? `${files.length} aerial media file(s) staged`
                  : 'Drop drone nadir/oblique photos or aerial orbit video'}
              </p>
              <p className="text-[11px] text-text-muted mt-1">Supports single photo, multi-photo bursts, or MP4/MOV/WEBM flight videos</p>
            </label>

            {files.length > 0 && (
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 max-h-40 overflow-y-auto text-[11px] space-y-2">
                {files.map((f, idx) => {
                  const isVideo = f.type.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(f.name);
                  return (
                    <div key={idx} className="flex items-center justify-between gap-2 text-text-secondary">
                      <div className="flex items-center gap-2 min-w-0">
                        {stagedPreviews[idx] && isVideo ? (
                          <video src={stagedPreviews[idx]} muted playsInline className="w-12 h-8 rounded object-cover bg-black border border-accent-cyan/30 shrink-0" />
                        ) : stagedPreviews[idx] ? (
                          <img src={stagedPreviews[idx]} alt={f.name} className="w-8 h-8 rounded object-cover border border-accent-cyan/30 shrink-0" />
                        ) : (
                          <Video className="w-5 h-5 text-accent-cyan shrink-0" />
                        )}
                        <span className="truncate">{f.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-text-muted hover:text-[#FF4D4D] shrink-0"
                        title="Remove file"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {uploading && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-accent-cyan">
                  <span>Uploading aerial flight media...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-bg-navy overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-accent-cyan to-accent-blue" style={{ width: `${uploadProgress}%` }} />
                </div>
              </div>
            )}

            <button type="submit" disabled={uploading} className="btn-primary w-full py-2.5 text-xs">
              <Upload className="w-4 h-4" />
              <span>{uploading ? 'Uploading Aerial Media...' : 'Upload & Process Drone Scan'}</span>
            </button>
          </form>

          {/* Historical Drone Inspection Timeline */}
          <div className="surface-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-display font-bold text-text-primary">
                Drone Inspection History ({history.length})
              </h2>
              <div className="flex items-center gap-1.5">
                <div className="flex bg-bg-secondary border border-white/10 rounded-lg p-0.5 text-[10px] font-mono">
                  {([
                    { id: 'all', label: 'All' },
                    { id: '7d', label: '7d' },
                    { id: '30d', label: '30d' },
                  ] as const).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setDateFilter(p.id)}
                      className={`px-2 py-0.5 rounded font-semibold ${
                        dateFilter === p.id ? 'bg-accent-cyan text-[#0B1220]' : 'text-text-muted'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleCompareFlights}
                  className="text-xs font-semibold text-accent-cyan inline-flex items-center gap-1 hover:underline"
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  <span>Compare Flights</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {history
                .filter((h) => {
                  if (dateFilter === 'all') return true;
                  const dt = h.inspection_date ? new Date(h.inspection_date).getTime() : Date.now();
                  const cutoff = Date.now() - (dateFilter === '7d' ? 7 : 30) * 86400000;
                  return dt >= cutoff;
                })
                .map((h) => (
                <div
                  key={h.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedJob(h)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedJob(h);
                    }
                  }}
                  className={`w-full text-left p-3 rounded-xl border text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    selectedJob?.id === h.id
                      ? 'bg-accent-cyan/10 border-accent-cyan/40'
                      : 'bg-bg-secondary border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-mono text-accent-cyan block">
                      {h.inspection_date ? new Date(h.inspection_date).toLocaleDateString() : 'Recorded'}
                    </span>
                    <p className="font-semibold text-text-primary truncate">{h.title}</p>
                    <p className="text-[10px] text-text-muted">
                      {h.frame_count} frames · {h.point_count?.toLocaleString() || 0} pts · {h.engine_used || 'pending'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                        h.status === 'completed'
                          ? 'bg-[#22C55E]/15 text-[#22C55E]'
                          : h.status === 'failed'
                          ? 'bg-[#EF4444]/15 text-[#EF4444]'
                          : 'bg-[#FACC15]/15 text-[#FACC15]'
                      }`}
                    >
                      {h.status.replace(/_/g, ' ')}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteJob(e, h)}
                      title={`Delete aerial flight "${h.title}"`}
                      className="p-1.5 rounded-lg text-text-muted hover:text-[#FF4D4D] hover:bg-[#FF4D4D]/10 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {history.length === 0 && (
                <p className="text-xs text-text-muted py-6 text-center">
                  No aerial drone inspections recorded yet for this project.
                </p>
              )}
            </div>

            {compareData?.comparable && (
              <div className="p-3.5 rounded-xl bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs space-y-1.5">
                <p className="font-semibold text-[#22C55E]">Aerial Scan Comparison</p>
                <div className="flex justify-between text-[11px] text-text-secondary">
                  <span>Baseline ({compareData.baseline.title}):</span>
                  <span className="font-mono">{compareData.baseline.point_count} pts</span>
                </div>
                <div className="flex justify-between text-[11px] text-text-secondary">
                  <span>Current ({compareData.target.title}):</span>
                  <span className="font-mono">{compareData.target.point_count} pts</span>
                </div>
                <div className="flex justify-between text-[11px] font-bold text-accent-cyan pt-1 border-t border-white/10">
                  <span>Structural Coverage Delta:</span>
                  <span className="font-mono">
                    {compareData.point_count_delta >= 0 ? '+' : ''}
                    {compareData.point_count_delta} pts
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Preview & BIM Diff Actions */}
        <div className="lg:col-span-7 surface-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-text-primary">
                Aerial 3D Reconstruction & BIM Alignment
              </h2>
              <p className="text-xs text-text-muted">
                {selectedJob ? `${selectedJob.title} (${selectedJob.floor_label || 'Aerial'})` : 'Select a drone inspection on the left'}
              </p>
            </div>
            {selectedJob?.status === 'completed' && (
              <div className="flex flex-wrap gap-2">
                <a href={photogrammetryAPI.downloadUrl(selectedJob.id, 'ply')} className="btn-ghost text-xs py-2 px-3">
                  <Download className="w-3.5 h-3.5 text-accent-cyan" />
                  <span>.PLY</span>
                </a>
                <a href={photogrammetryAPI.downloadUrl(selectedJob.id, 'obj')} className="btn-ghost text-xs py-2 px-3">
                  <Download className="w-3.5 h-3.5 text-accent-blue" />
                  <span>.OBJ</span>
                </a>
                <a href={photogrammetryAPI.downloadUrl(selectedJob.id, 'pcd')} className="btn-ghost text-xs py-2 px-3">
                  <Download className="w-3.5 h-3.5 text-accent-purple" />
                  <span>.PCD</span>
                </a>
                <button
                  type="button"
                  onClick={handleDetectAerialDefects}
                  disabled={scanningDefects}
                  className="btn-ghost text-xs py-2 px-3 border-accent-cyan/30"
                >
                  <ScanSearch className="w-3.5 h-3.5 text-accent-cyan" />
                  <span>{scanningDefects ? 'Scanning...' : 'Detect Aerial Defects'}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await photogrammetryAPI.analyze(selectedJob.id);
                      toast.success('Aerial scan sent to BIM Deviation Engine');
                      navigate(`/viewer/${selectedProjectId}?reconJobId=${selectedJob.id}`);
                    } catch {
                      toast.error('Failed to trigger BIM comparison');
                    }
                  }}
                  className="btn-primary text-xs py-2 px-4"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>Compare Against BIM</span>
                </button>
              </div>
            )}
          </div>

          {selectedJob && (
            <div className="grid grid-cols-5 gap-1.5 text-[10px] font-mono">
              {[
                { key: 'uploaded', label: '1. Upload' },
                { key: 'extracting_frames', label: '2. Extract' },
                { key: 'matching_features', label: '3. Match' },
                { key: 'reconstructing', label: '4. 3D SfM' },
                { key: 'completed', label: '5. Ready' },
              ].map((st, idx) => {
                const order = ['uploaded', 'extracting_frames', 'matching_features', 'reconstructing', 'completed'];
                const curIdx = order.indexOf(selectedJob.status || 'uploaded');
                const done = selectedJob.status === 'completed' || idx < curIdx;
                const active = idx === curIdx && selectedJob.status !== 'failed';
                return (
                  <div
                    key={st.key}
                    className={`px-2 py-1.5 rounded-lg border text-center truncate ${
                      done
                        ? 'bg-accent-cyan/15 border-accent-cyan/40 text-accent-cyan font-bold'
                        : active
                        ? 'bg-accent-blue/20 border-accent-blue/50 text-[#7DD3FC] font-bold animate-pulse'
                        : 'bg-bg-secondary border-white/10 text-text-muted'
                    }`}
                  >
                    {st.label}
                  </div>
                );
              })}
            </div>
          )}

          {selectedJob?.status === 'failed' && (
            <div className="p-4 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/35 text-xs text-[#EF4444] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{selectedJob.error_message}</span>
            </div>
          )}

          <PhotogrammetryPreviewCanvas
            points={previewCloud.points}
            colors={previewCloud.colors}
            emptyLabel="Upload drone flight photos or select a completed aerial scan from the timeline to preview 3D geometry."
          />

          {defectScanResult && (
            <div className="p-4 rounded-xl bg-bg-secondary border border-accent-cyan/30 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-text-primary flex items-center gap-1.5">
                  <ScanSearch className="w-4 h-4 text-accent-cyan" />
                  Aerial DefectVision Inspection ({defectScanResult.defects_found} findings across {defectScanResult.frames_analyzed} frames)
                </span>
                <Link to="/defects" className="text-accent-cyan hover:underline font-semibold text-[11px]">
                  Open DefectVision →
                </Link>
              </div>
              {defectScanResult.defects?.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {defectScanResult.defects.slice(0, 6).map((d: any) => (
                    <div key={d.id} className="p-2.5 rounded-lg bg-bg-card border border-white/10">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold capitalize text-text-primary">{d.category?.replace(/_/g, ' ')}</span>
                        <span className={`text-[10px] font-bold uppercase ${d.severity === 'critical' ? 'text-[#EF4444]' : 'text-[#F5A623]'}`}>
                          {d.severity}
                        </span>
                      </div>
                      <p className="text-[11px] text-text-muted mt-0.5">{d.description}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-text-muted">No critical roof/facade surface defects flagged on analyzed aerial frames.</p>
              )}
            </div>
          )}

          {selectedJob?.status === 'completed' && (loadingPlan || constructionPlan) && (
            <div className="p-4 rounded-xl bg-bg-secondary/80 border border-white/10 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display font-bold text-sm text-text-primary flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-accent-cyan" />
                  {loadingPlan ? 'Analyzing Aerial Roof & Facade Needs...' : constructionPlan?.observed_stage}
                </span>
                {constructionPlan?.analysis_engine && (
                  <span className="px-2 py-0.5 rounded-full bg-accent-cyan/15 text-accent-cyan text-[10px] font-mono">
                    {constructionPlan.analysis_engine}
                  </span>
                )}
              </div>
              {constructionPlan && (
                <>
                  <p className="text-text-secondary leading-relaxed">{constructionPlan.summary}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted flex items-center gap-1">
                        <Package className="w-3 h-3 text-accent-cyan" /> Required Project Materials
                      </span>
                      {(constructionPlan.required_materials || []).slice(0, 3).map((m: any, i: number) => (
                        <div key={i} className="p-2 rounded-lg bg-bg-card border border-white/10 flex justify-between gap-2">
                          <span className="font-semibold text-text-primary">{m.item}</span>
                          <span className="font-mono text-accent-cyan shrink-0">{m.estimated_qty} {m.unit}</span>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted flex items-center gap-1">
                        <Wrench className="w-3 h-3 text-accent-cyan" /> Roof / MEP Pipelining Next
                      </span>
                      {(constructionPlan.mep_piping_specs || []).slice(0, 3).map((p: any, i: number) => (
                        <div key={i} className="p-2 rounded-lg bg-bg-card border border-white/10">
                          <span className="font-semibold text-text-primary block">{p.system}</span>
                          <span className="text-[10px] font-mono text-text-muted">{p.pipe_or_conduit_spec} · {p.diameter_size}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {compareData?.comparable && compareClouds && (
            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-text-primary flex items-center gap-1.5">
                  <GitCompare className="w-4 h-4 text-accent-cyan" />
                  Side-by-Side Aerial Scan Comparison
                </span>
                <span className="font-mono text-[11px] text-accent-cyan">
                  Delta: {compareData.point_count_delta >= 0 ? '+' : ''}
                  {compareData.point_count_delta} pts
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <span className="text-[10px] font-mono text-text-muted block">
                    Baseline: {compareData.baseline?.title}
                  </span>
                  <PhotogrammetryPreviewCanvas
                    points={compareClouds.base.points}
                    colors={compareClouds.base.colors}
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-mono text-[#22C55E] block">
                    Current: {compareData.target?.title}
                  </span>
                  <PhotogrammetryPreviewCanvas
                    points={compareClouds.target.points}
                    colors={compareClouds.target.colors}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div>
              <p className="font-semibold text-text-primary">BIM Deviation Overlay Mode</p>
              <p className="text-[11px] text-text-muted">
                Inspect missing or misconstructed components side-by-side against approved BIM models in 3D.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/viewer/${selectedProjectId}`)}
              className="btn-ghost text-xs py-2 px-3.5 shrink-0"
            >
              <Layers className="w-3.5 h-3.5 text-accent-cyan" />
              <span>Open Split Compare</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DroneVisionPage;
