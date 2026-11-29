import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import toast from 'react-hot-toast';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Box,
  Building2,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  Home,
  Layers,
  LogOut,
  MapPin,
  Moon,
  RefreshCw,
  ScanLine,
  Search,
  Sparkles,
  Sun,
  Thermometer,
  Wind,
  X,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import ArchitecturalEnvironment from '@/components/three/ArchitecturalEnvironment';
import BuildingModel, { DeviationItem } from '@/components/three/BuildingModel';
import GLBModelViewer from '@/components/three/GLBModelViewer';
import STLModelViewer from '@/components/three/STLModelViewer';
import OBJModelViewer from '@/components/three/OBJModelViewer';
import {
  analysisAPI,
  bimAPI,
  dashboardAPI,
  deviationsAPI,
  iotAPI,
  notificationsAPI,
  projectsAPI,
} from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';
import { useProjectStore } from '@/stores/projectStore';
import { useThemeStore } from '@/stores/themeStore';

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const { currentProject, activeProjectId, setCurrentProject } = useProjectStore();
  const { resolved: resolvedTheme, setMode } = useThemeStore();

  const [projects, setProjects] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [projectDeviations, setProjectDeviations] = useState<any[]>([]);
  const [liveTelemetry, setLiveTelemetry] = useState<any>(null);
  const [notifications, setNotifications] = useState<any[]>([]);

  // Interactive HUD state
  const [selectedComp, setSelectedComp] = useState<DeviationItem | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [trendMode, setTrendMode] = useState<'4d' | 'qa'>('4d');
  const [runningRescan, setRunningRescan] = useState(false);

  // Top bar popovers & search
  const [projMenuOpen, setProjMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ projects: any[]; deviations: any[] }>({
    projects: [],
    deviations: [],
  });
  const [searchOpen, setSearchOpen] = useState(false);

  const projMenuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  // Custom BIM asset preview (.STL/.OBJ/.GLB)
  const [customAsset, setCustomAsset] = useState<{
    format: 'STL' | 'OBJ' | 'GLB' | 'GLTF';
    url: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    Promise.all([
      projectsAPI.list().catch(() => ({ data: [] })),
      notificationsAPI.list().catch(() => ({ data: [] })),
    ])
      .then(([projRes, notifRes]) => {
        setProjects(Array.isArray(projRes.data) ? projRes.data : []);
        setNotifications(Array.isArray(notifRes.data) ? notifRes.data : []);
      });
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (projMenuRef.current && !projMenuRef.current.contains(target)) setProjMenuOpen(false);
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
      if (searchRef.current && !searchRef.current.contains(target)) setSearchOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const preferredItc = projects.find((p) => (p.name || '').toLowerCase().includes('itc'));
  const activeProj = currentProject || preferredItc || projects[0] || null;
  const activeId = activeProj?.id || activeProjectId || 2;

  useEffect(() => {
    let cancelled = false;
    setSelectedComp(null);

    Promise.all([
      dashboardAPI.analytics({ project_id: activeId }).catch(() => ({ data: null })),
      deviationsAPI.list(activeId).catch(() => ({ data: [] })),
      iotAPI.telemetry(activeId).catch(() => ({ data: null })),
      bimAPI.list(activeId).catch(() => ({ data: [] })),
    ]).then(async ([analyticsRes, devRes, telRes, bimRes]) => {
      if (cancelled) return;
      setAnalytics(analyticsRes.data);
      setProjectDeviations(Array.isArray(devRes.data) ? devRes.data : []);
      setLiveTelemetry(telRes.data || null);

      const latestBim = Array.isArray(bimRes.data)
        ? bimRes.data.find((b: any) => {
            const fmt = (b?.file_format || '').toUpperCase();
            if (['STL', 'OBJ', 'GLB', 'GLTF'].includes(fmt)) return true;
            return (
              ['IFC', 'IFCZIP'].includes(fmt) &&
              b?.processing_status === 'completed' &&
              Boolean(b?.geometry_glb_path)
            );
          })
        : null;

      if (latestBim) {
        const fmt = (latestBim.file_format || '').toUpperCase();
        try {
          const isConvertedIfc = ['IFC', 'IFCZIP'].includes(fmt);
          const dlRes = isConvertedIfc
            ? await bimAPI.getGeometryBlob(latestBim.id)
            : await bimAPI.downloadLatest(activeId);
          if (cancelled) return;
          const url = URL.createObjectURL(dlRes.data);
          setCustomAsset((prev) => {
            if (prev?.url) URL.revokeObjectURL(prev.url);
            return {
              format: (isConvertedIfc ? 'GLB' : fmt) as 'STL' | 'OBJ' | 'GLB' | 'GLTF',
              url,
              name: latestBim.original_filename || `Model.${fmt.toLowerCase()}`,
            };
          });
          return;
        } catch {
          // Fallback to procedural 3D model
        }
      }

      setCustomAsset((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return null;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeId]);

  useEffect(() => {
    return () => {
      if (customAsset?.url) URL.revokeObjectURL(customAsset.url);
    };
  }, [customAsset]);

  // Live search across projects and deviations
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults({ projects: [], deviations: [] });
      return;
    }
    const timer = setTimeout(async () => {
      const matchedProjects = projects.filter(
        (p) =>
          (p.name || '').toLowerCase().includes(q.toLowerCase()) ||
          (p.location || '').toLowerCase().includes(q.toLowerCase())
      );
      try {
        const res = await deviationsAPI.listAll({ search: q, limit: 5 });
        setSearchResults({ projects: matchedProjects.slice(0, 3), deviations: res.data || [] });
      } catch {
        setSearchResults({ projects: matchedProjects.slice(0, 3), deviations: [] });
      }
      setSearchOpen(true);
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, projects]);

  const k = analytics?.kpis;
  const totalComponents = Number(k?.total_components ?? projectDeviations.length ?? 0);
  const matchedCount = Number(k?.matched_components ?? 0);
  const criticalCount = Number(k?.critical_deviations ?? 0);
  const moderateCount = Number(k?.minor_deviations ?? 0);
  const missingCount = Number(k?.missing_components ?? 0);
  const totalIssues = criticalCount + moderateCount + missingCount;
  const progressPct = Math.min(100, Math.max(0, Math.round(Number(k?.construction_progress_pct ?? 0))));
  const compliancePct =
    totalComponents > 0 ? Math.round((matchedCount / totalComponents) * 100) : 100;

  const isLandmark = Boolean(
    activeProj &&
      (activeProj.id === 2 ||
        (activeProj.name || '').toLowerCase().includes('itc') ||
        activeProj.architecture_meta?.archetype === 'itc')
  );
  const tallArchetypes = new Set([
    'skyline',
    'burj_spire',
    'shard_pyramid',
    'diagrid_curved',
    'twin_towers',
    'lattice_tower',
    'tri_skypark',
  ]);
  const isSkyline = Boolean(
    activeProj &&
      !isLandmark &&
      (tallArchetypes.has(activeProj.architecture_meta?.archetype) ||
        (activeProj.name || '').toLowerCase().includes('skyline') ||
        (activeProj.building_type || '').toLowerCase().includes('residential') ||
        (activeProj.num_floors ?? 0) >= 35)
  );
  const useMatchedArchitecturalTwin = Boolean(
    isLandmark ||
      isSkyline ||
      activeProj?.architecture_meta?.archetype ||
      activeId === 1 ||
      activeId === 2
  );

  const viewerDeviations: DeviationItem[] = useMemo(
    () =>
      projectDeviations.map((d: any) => ({
        id: d.component_id,
        dbId: d.id,
        type: d.component_type || 'column',
        severity: d.severity || 'correct',
        floor_number: d.floor_number || 1,
        planned_pos: [d.planned_x ?? 0, d.planned_y ?? 0, d.planned_z ?? 0],
        actual_pos: [d.actual_x ?? 0, d.actual_y ?? 0, d.actual_z ?? 0],
        deviation: Number(d.deviation_magnitude ?? 0),
        status: d.inspection_status || 'pending',
        recommendation: d.description,
      })),
    [projectDeviations]
  );

  const flaggedDeviations = useMemo(() => {
    const rank: Record<string, number> = { critical: 0, warning: 1, missing: 2, uncertain: 3, correct: 4 };
    return projectDeviations
      .filter((d) => (d.severity || '').toLowerCase() !== 'correct')
      .slice()
      .sort((a, b) => {
        const ra = rank[(a.severity || '').toLowerCase()] ?? 5;
        const rb = rank[(b.severity || '').toLowerCase()] ?? 5;
        if (ra !== rb) return ra - rb;
        return Number(b.deviation_magnitude || 0) - Number(a.deviation_magnitude || 0);
      });
  }, [projectDeviations]);

  const highlightIssue = flaggedDeviations[0] || null;

  const trendData = useMemo(() => {
    if (trendMode === '4d') {
      return (analytics?.charts?.progress_over_time || []).map((pt: any) => ({
        label: pt.date,
        primary: Number(pt.actual ?? 0),
        secondary: Number(pt.planned ?? 0),
      }));
    }
    return (analytics?.charts?.critical_deviations_over_time || []).map((pt: any) => ({
      label: pt.date,
      primary: Number(pt.critical ?? 0),
      secondary: Number(pt.minor ?? 0),
    }));
  }, [analytics, trendMode]);

  const handleTriggerRescan = async () => {
    setRunningRescan(true);
    try {
      await analysisAPI.start(activeId);
      toast.success(`Started ICP verification scan for ${activeProj?.name || 'project'}`);
    } catch {
      toast.error('Could not trigger re-scan — opening full BIM Viewer');
      navigate(`/viewer/${activeId}`);
    } finally {
      setRunningRescan(false);
    }
  };

  const handleMarkRead = async (id: number) => {
    try {
      await notificationsAPI.markRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch {}
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsAPI.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {}
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const displayName = user?.full_name || 'BuildGuard User';
  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'BG';

  const isLight = resolvedTheme === 'light';

  const dockItems = [
    { to: '/dashboard', label: 'Dashboard', icon: Home, active: true },
    { to: '/projects', label: 'Projects', icon: Layers, active: false },
    { to: `/viewer/${activeId}`, label: 'Scan & Compare', icon: ScanLine, active: false },
    { to: '/defects', label: 'DefectVision', icon: AlertTriangle, active: false },
    { to: '/reports', label: 'Reports', icon: FileText, active: false },
  ];

  const glassCard = isLight
    ? 'bg-white/78 backdrop-blur-xl border border-slate-200/90 text-slate-900 shadow-[0_16px_40px_rgba(15,23,42,0.12)]'
    : 'bg-[#0B1628]/68 backdrop-blur-xl border border-white/15 text-white shadow-[0_20px_50px_rgba(0,0,0,0.45)]';

  const glassPill = isLight
    ? 'bg-white/80 backdrop-blur-xl border border-slate-200/90 text-slate-800 shadow-sm'
    : 'bg-[#0E1B30]/72 backdrop-blur-xl border border-white/15 text-slate-100 shadow-lg';

  const rowSurface = isLight ? 'bg-slate-100/80' : 'bg-white/[0.06]';

  const windSpeed = liveTelemetry?.crane_safety?.wind_speed_kmh ?? 18.4;
  const slabMpa = liveTelemetry?.concrete_maturity?.estimated_strength_mpa ?? 28.4;
  const coreDrift = liveTelemetry?.core_tilt?.total_drift_mm ?? 12.4;

  const currentIssueFocus = selectedComp
    ? {
        id: selectedComp.id,
        floor: selectedComp.floor_number || 1,
        deviation: selectedComp.deviation,
        desc: selectedComp.recommendation || `${selectedComp.type} structural element`,
      }
    : highlightIssue
    ? {
        id: highlightIssue.component_id,
        floor: highlightIssue.floor_number || 1,
        deviation: Number(highlightIssue.deviation_magnitude || 0),
        desc: highlightIssue.description || highlightIssue.component_id,
      }
    : null;

  return (
    <div
      className="relative h-screen w-screen overflow-hidden select-none"
      style={{
        background: isLight
          ? 'radial-gradient(circle at 38% 35%, #E4F0FC 0%, #C6DCF2 55%, #A6C3E0 100%)'
          : 'radial-gradient(circle at 38% 35%, #1D436B 0%, #0E223D 52%, #071121 100%)',
      }}
    >
      {/* ── FULL-BLEED 3D SPATIAL STAGE ── */}
      <div className="absolute inset-0 z-0">
        <Canvas
          key={`dash-${activeId}-${isSkyline ? 'skyline' : isLandmark ? 'itc' : 'std'}`}
          shadows
          camera={{ position: isSkyline ? [30, 11.5, 32] : [27, 11.5, 29], fov: isSkyline ? 42 : 38 }}
        >
          <fog attach="fog" args={[isLight ? '#CFE1F4' : '#0C1E36', 40, 110]} />
          <ArchitecturalEnvironment intensity={isLight ? 1.2 : 1.05} />
          <directionalLight position={[18, 22, 14]} intensity={1.35} color="#FFD8A8" castShadow />
          <directionalLight position={[-16, 10, -14]} intensity={0.65} color="#60A5FA" />

          {!useMatchedArchitecturalTwin && customAsset?.format === 'STL' ? (
            <STLModelViewer
              url={customAsset.url}
              modelName={customAsset.name}
              mode={wireframeMode ? 'wireframe' : 'overlay'}
              targetScale={22}
              baseY={-5}
              deviations={viewerDeviations}
              onSelectDeviation={(comp) => setSelectedComp(comp)}
            />
          ) : !useMatchedArchitecturalTwin && customAsset?.format === 'OBJ' ? (
            <OBJModelViewer
              url={customAsset.url}
              modelName={customAsset.name}
              mode={wireframeMode ? 'wireframe' : 'overlay'}
              targetScale={22}
              baseY={-5}
              deviations={viewerDeviations}
              onSelectDeviation={(comp) => setSelectedComp(comp)}
            />
          ) : !useMatchedArchitecturalTwin && customAsset ? (
            <GLBModelViewer url={customAsset.url} targetScale={16} baseY={-5} />
          ) : (
            <BuildingModel
              mode={wireframeMode ? 'wireframe' : 'overlay'}
              isLandmark={isLandmark}
              architectureType={activeProj?.architecture_meta?.archetype}
              architectureMeta={activeProj?.architecture_meta}
              projectName={activeProj?.name}
              numFloors={activeProj?.num_floors}
              deviations={viewerDeviations}
              selectedId={selectedComp?.id || null}
              onSelectComponent={(comp) => setSelectedComp(comp)}
            />
          )}

          <OrbitControls
            target={isSkyline ? [2.2, 4.2, 0] : [3, 1.5, 0]}
            enableDamping
            dampingFactor={0.07}
            autoRotate={autoRotate && !selectedComp}
            autoRotateSpeed={0.55}
            minDistance={12}
            maxDistance={58}
            maxPolarAngle={Math.PI / 2 - 0.04}
          />
        </Canvas>
      </div>

      {/* Subtle atmospheric vignette for readability */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-10 ${
          isLight
            ? 'bg-gradient-to-r from-transparent via-transparent to-slate-900/[0.06]'
            : 'bg-gradient-to-r from-[#06101E]/35 via-transparent to-[#06101E]/55'
        }`}
      />

      {/* ── FLOATING HUD OVERLAY LAYER ── */}
      <div className="relative z-20 h-full w-full p-4 sm:p-5 flex flex-col justify-between pointer-events-none">
        {/* TOP ROW: Project & Telemetry Pills + Horizontal Upper Nav Dock + Search + Alerts/Avatar */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 pointer-events-auto">
          {/* Left Telemetry Strip */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Project Selector Pill */}
            <div className="relative" ref={projMenuRef}>
              <button
                type="button"
                onClick={() => setProjMenuOpen((o) => !o)}
                className={`px-3.5 py-2 rounded-full text-xs font-medium inline-flex items-center gap-2 transition-all hover:border-white/30 ${glassPill}`}
              >
                <MapPin className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-emerald-600' : 'text-[#A3E635]'}`} />
                <span className="font-semibold max-w-[175px] sm:max-w-[220px] truncate">
                  {activeProj?.name || 'ITC Royal Bengal'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {projMenuOpen && (
                <div className={`absolute left-0 mt-2 w-72 rounded-2xl py-2 z-50 ${glassCard}`}>
                  <p className={`px-4 py-1.5 text-[11px] font-semibold opacity-60 border-b ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                    Active Twin Project
                  </p>
                  <div className="max-h-60 overflow-y-auto py-1">
                    {projects.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setCurrentProject(p);
                          setProjMenuOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2 text-xs transition-colors flex items-center justify-between gap-2 ${
                          isLight ? 'hover:bg-slate-100' : 'hover:bg-white/10'
                        } ${p.id === activeId ? (isLight ? 'bg-slate-100 font-semibold' : 'bg-white/10 font-semibold') : ''}`}
                      >
                        <div className="min-w-0">
                          <p className="truncate">{p.name}</p>
                          <p className="text-[10px] opacity-60 truncate">
                            {p.location || 'Site'} · {p.num_floors || 20} Floors
                          </p>
                        </div>
                        {p.id === activeId && (
                          <span className={`w-2 h-2 rounded-full shrink-0 ${isLight ? 'bg-emerald-600' : 'bg-[#A3E635]'}`} />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* IoT Telemetry Pills */}
            <div className={`hidden 2xl:inline-flex items-center gap-2 px-3 py-2 rounded-full text-xs ${glassPill}`}>
              <Thermometer className={`w-3.5 h-3.5 ${isLight ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
              <span>Slab Cure {slabMpa} MPa</span>
            </div>

            <div className={`hidden 2xl:inline-flex items-center gap-2 px-3 py-2 rounded-full text-xs ${glassPill}`}>
              <Wind className={`w-3.5 h-3.5 ${isLight ? 'text-emerald-600' : 'text-[#A3E635]'}`} />
              <span>Wind {windSpeed} km/h</span>
            </div>

            {/* Quick 3D Camera Controls Pill */}
            <div className={`hidden sm:inline-flex items-center gap-1 p-1 rounded-full ${glassPill}`}>
              <button
                type="button"
                onClick={() => setAutoRotate((r) => !r)}
                title={autoRotate ? 'Pause Rotation' : 'Auto-Rotate 3D'}
                className={`p-1.5 rounded-full transition-colors ${
                  autoRotate
                    ? isLight
                      ? 'bg-emerald-500 text-white'
                      : 'bg-[#A3E635] text-slate-950'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setWireframeMode((w) => !w)}
                title="Toggle BIM Wireframe"
                className={`p-1.5 rounded-full transition-colors ${
                  wireframeMode
                    ? 'bg-[#38BDF8] text-slate-950'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                <Box className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Upper Center: Horizontal Navigation Dock */}
          <nav
            aria-label="Workspace Navigation"
            className={`flex items-center gap-1 p-1 rounded-full ${glassPill}`}
          >
            {dockItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  title={item.label}
                  className={`h-8 px-2.5 rounded-full flex items-center gap-1.5 text-xs font-medium transition-all ${
                    item.active
                      ? 'bg-gradient-to-br from-[#A3E635] to-[#38BDF8] text-slate-950 font-semibold shadow-sm'
                      : isLight
                      ? 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/5'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden xl:inline">{item.label}</span>
                </Link>
              );
            })}

            <div className={`w-px h-4 mx-0.5 ${isLight ? 'bg-slate-300' : 'bg-white/15'}`} />

            <button
              type="button"
              onClick={() => setMode(isLight ? 'dark' : 'light')}
              title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                isLight ? 'text-slate-700 hover:bg-slate-900/5' : 'text-[#A3E635] hover:bg-white/10'
              }`}
            >
              {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login');
              }}
              title="Log Out"
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                isLight
                  ? 'text-slate-600 hover:text-rose-600 hover:bg-rose-50'
                  : 'text-slate-300 hover:text-rose-400 hover:bg-white/10'
              }`}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </nav>

          {/* Right Controls: Search + Alerts + Avatar */}
          <div className="flex items-center gap-2 ml-auto lg:ml-0">
            <div className="relative" ref={searchRef}>
              <Search className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => searchQuery.trim() && setSearchOpen(true)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search components..."
                style={{
                  backgroundColor: isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(14, 27, 48, 0.82)',
                  color: isLight ? '#0F172A' : '#F8FAFC',
                }}
                className={`w-36 sm:w-44 pl-9 pr-3 py-2 rounded-full text-xs focus:outline-none border transition-all ${
                  isLight
                    ? 'border-slate-200/90 placeholder:text-slate-500 shadow-sm'
                    : 'border-white/15 placeholder:text-slate-400 shadow-lg backdrop-blur-xl'
                }`}
              />
              {searchOpen && searchQuery.trim() && (
                <div className={`absolute right-0 mt-2 w-72 rounded-2xl py-2 z-50 ${glassCard}`}>
                  {searchResults.projects.length === 0 && searchResults.deviations.length === 0 ? (
                    <p className="px-4 py-4 text-xs opacity-60 text-center">No matches found.</p>
                  ) : (
                    <>
                      {searchResults.projects.map((p) => (
                        <button
                          key={`sp-${p.id}`}
                          type="button"
                          onClick={() => {
                            setCurrentProject(p);
                            setSearchOpen(false);
                            setSearchQuery('');
                          }}
                          className={`w-full text-left px-4 py-2 text-xs transition-colors ${
                            isLight ? 'hover:bg-slate-100' : 'hover:bg-white/10'
                          }`}
                        >
                          <p className="font-semibold truncate">{p.name}</p>
                          <p className="text-[10px] opacity-60 truncate">{p.location}</p>
                        </button>
                      ))}
                      {searchResults.deviations.map((d) => (
                        <button
                          key={`sd-${d.id}`}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                            navigate(
                              `/viewer/${d.project_id}?floor=${d.floor_number || 1}&component=${encodeURIComponent(
                                d.component_id
                              )}`
                            );
                          }}
                          className={`w-full text-left px-4 py-2 text-xs transition-colors flex items-center justify-between gap-2 ${
                            isLight ? 'hover:bg-slate-100' : 'hover:bg-white/10'
                          }`}
                        >
                          <span className="font-mono truncate">{d.component_id}</span>
                          <span className="text-[10px] opacity-75 shrink-0">
                            {Number(d.deviation_magnitude || 0).toFixed(1)} mm
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Notification Bell + User Pill */}
            <div className={`flex items-center gap-1.5 p-1 rounded-full ${glassPill}`} ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className={`relative w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                  isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/10'
                }`}
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
                )}
              </button>
              <div
                title={displayName}
                className="w-8 h-8 rounded-full bg-gradient-to-br from-[#A3E635] to-[#0EA5E9] text-slate-950 text-xs font-bold flex items-center justify-center"
              >
                {initials}
              </div>

              {notifOpen && (
                <div className={`absolute right-5 top-16 w-80 rounded-2xl py-2 z-50 ${glassCard}`}>
                  <div className={`px-4 py-2 flex items-center justify-between border-b ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                    <span className="text-xs font-semibold">Site Alerts</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className={`text-[11px] hover:underline flex items-center gap-1 ${
                          isLight ? 'text-emerald-600' : 'text-[#A3E635]'
                        }`}
                      >
                        <CheckCheck className="w-3 h-3" />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>
                  <div className={`max-h-64 overflow-y-auto divide-y ${isLight ? 'divide-slate-200' : 'divide-white/10'}`}>
                    {notifications.length > 0 ? (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleMarkRead(n.id)}
                          className={`w-full text-left px-4 py-2.5 text-xs transition-colors ${
                            isLight ? 'hover:bg-slate-100' : 'hover:bg-white/10'
                          }`}
                        >
                          <p className="font-semibold">{n.title}</p>
                          <p className="text-[11px] opacity-70 mt-0.5">{n.message}</p>
                        </button>
                      ))
                    ) : (
                      <p className="px-4 py-6 text-center text-xs opacity-60">No new alerts.</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* MIDDLE + BOTTOM ROW */}
        <div className="flex-1 min-h-0 pt-3 flex flex-col lg:flex-row items-stretch justify-between gap-4 overflow-y-auto lg:overflow-hidden">
          {/* LEFT BOTTOM STACK */}
          <div className="flex-1 flex flex-col justify-end min-w-0">
            <div className="max-w-[390px] w-full pointer-events-auto">
              {/* Bottom-Left: AI Structural Assistant */}
              <div
                style={{ animationDelay: '70ms' }}
                className={`card-rise rounded-[22px] p-4 flex flex-col justify-between gap-3 ${glassCard} ${
                  isLight
                    ? 'border-emerald-500/35 bg-gradient-to-t from-emerald-500/[0.08] via-white/85 to-white/80'
                    : 'border-[#A3E635]/35 bg-gradient-to-t from-[#A3E635]/[0.12] via-[#0B1628]/78 to-[#0B1628]/72'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold flex items-center gap-2">
                    <Sparkles className={`w-4 h-4 ${isLight ? 'text-emerald-600' : 'text-[#A3E635]'}`} />
                    AI Structural Assistant
                  </span>
                  <Link
                    to={`/viewer/${activeId}`}
                    className="text-[11px] opacity-75 hover:opacity-100 inline-flex items-center gap-1"
                  >
                    <span>3D Twin</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </Link>
                </div>

                <div className={`rounded-2xl p-3 flex items-center justify-between gap-3 ${rowSurface}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        isLight
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700'
                          : 'bg-[#A3E635]/15 border-[#A3E635]/30 text-[#A3E635]'
                      }`}
                    >
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">
                        {currentIssueFocus ? `Inspect ${currentIssueFocus.id}` : activeProj?.name || 'ITC Royal Bengal'}
                      </p>
                      <p className="text-[11px] opacity-75 line-clamp-2 mt-0.5">
                        {totalIssues > 0
                          ? `Found ${criticalCount} critical and ${moderateCount} moderate deviations across ${activeProj?.num_floors || 30} floors.`
                          : 'All inspected structural elements are within tolerance.'}
                      </p>
                    </div>
                  </div>
                  <Link
                    to={`/viewer/${activeId}`}
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      isLight ? 'bg-slate-900/5 hover:bg-slate-900/10 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                    title="Inspect in 3D"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </Link>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/viewer/${activeId}`)}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 shadow-sm ${
                      isLight
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-gradient-to-r from-[#D9F99D] to-[#BEF264] text-slate-950 hover:brightness-105'
                    }`}
                  >
                    <ScanLine className="w-3.5 h-3.5" />
                    <span>Open 3D Twin</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTriggerRescan}
                    disabled={runningRescan}
                    className={`py-2 px-3 rounded-xl text-xs font-medium border transition-colors flex items-center justify-center gap-1.5 ${
                      isLight
                        ? 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                        : 'bg-white/[0.08] border-white/15 hover:bg-white/[0.14] text-white'
                    }`}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${runningRescan ? 'animate-spin' : ''}`} />
                    <span>{runningRescan ? 'Running...' : 'Run ICP Scan'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN */}
          <div className="flex items-stretch pointer-events-auto shrink-0 min-h-0">
            {/* Floating Glass Metrics & Details Stack */}
            <div className="w-full lg:w-[345px] flex flex-col justify-between gap-2 min-h-0">
              {/* Top Tall Card: Structural / Selected Component Details */}
              <div style={{ animationDelay: '100ms' }} className={`card-rise rounded-[20px] p-3.5 flex flex-col gap-2 ${glassCard}`}>
                <div className="flex items-center justify-between">
                  <h2 className="text-[13.5px] font-semibold truncate">
                    {selectedComp ? selectedComp.id : 'Site Structural Details'}
                  </h2>
                  {selectedComp && (
                    <button
                      type="button"
                      onClick={() => setSelectedComp(null)}
                      className={`p-1 rounded-lg opacity-70 hover:opacity-100 ${
                        isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/10'
                      }`}
                      title="Back to site summary"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="space-y-1 text-xs">
                  <div className={`px-3 py-1.5 rounded-xl flex items-center justify-between ${rowSurface}`}>
                    <span className="flex items-center gap-2 opacity-75">
                      <Thermometer className={`w-3.5 h-3.5 ${isLight ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
                      <span>{selectedComp ? 'Component Type' : 'Slab Maturity'}</span>
                    </span>
                    <span className="font-semibold capitalize">
                      {selectedComp ? selectedComp.type : `${slabMpa} MPa`}
                    </span>
                  </div>

                  <div className={`px-3 py-1.5 rounded-xl flex items-center justify-between ${rowSurface}`}>
                    <span className="flex items-center gap-2 opacity-75">
                      <Activity className={`w-3.5 h-3.5 ${isLight ? 'text-emerald-600' : 'text-[#A3E635]'}`} />
                      <span>{selectedComp ? 'Deviation' : 'Core Drift'}</span>
                    </span>
                    <span className="font-semibold">
                      {selectedComp ? `${selectedComp.deviation.toFixed(1)} mm` : `${coreDrift} mm`}
                    </span>
                  </div>

                  <div className={`px-3 py-1.5 rounded-xl flex items-center justify-between ${rowSurface}`}>
                    <span className="flex items-center gap-2 opacity-75">
                      <Building2 className={`w-3.5 h-3.5 ${isLight ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
                      <span>{selectedComp ? 'Floor Level' : 'Building Floors'}</span>
                    </span>
                    <span className="font-semibold">
                      {selectedComp
                        ? `Level ${selectedComp.floor_number || 1}`
                        : `G + ${activeProj?.num_floors || 30}`}
                    </span>
                  </div>

                  <div className={`px-3 py-1.5 rounded-xl flex items-center justify-between ${rowSurface}`}>
                    <span className="flex items-center gap-2 opacity-75">
                      <Clock className="w-3.5 h-3.5 opacity-80" />
                      <span>BIM Elements</span>
                    </span>
                    <span className="font-semibold">{totalComponents}</span>
                  </div>

                  <div className={`px-3 py-1.5 rounded-xl flex items-center justify-between gap-3 ${rowSurface}`}>
                    <span className="flex items-center gap-2 opacity-75 shrink-0">
                      <CheckCircle2 className={`w-3.5 h-3.5 ${isLight ? 'text-emerald-600' : 'text-[#A3E635]'}`} />
                      <span>Health Score</span>
                    </span>
                    <div className="flex items-center gap-2 flex-1 max-w-[125px]">
                      <div className={`h-1.5 flex-1 rounded-full overflow-hidden ${isLight ? 'bg-slate-300/70' : 'bg-white/15'}`}>
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#22D3EE]"
                          style={{ width: `${compliancePct}%` }}
                        />
                      </div>
                      <span className="font-semibold tabular-nums">{compliancePct}%</span>
                    </div>
                  </div>
                </div>

                {/* Highlight Deviation Alert Sub-card */}
                {currentIssueFocus && (
                  <div
                    className={`rounded-xl p-2.5 border flex items-center justify-between gap-2 ${
                      isLight
                        ? 'border-emerald-500/40 bg-emerald-500/[0.08]'
                        : 'border-[#A3E635]/45 bg-[#A3E635]/[0.08]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-[11px] font-bold uppercase tracking-wider ${
                          isLight ? 'text-emerald-700' : 'text-[#A3E635]'
                        }`}
                      >
                        {currentIssueFocus.id} · +{currentIssueFocus.deviation.toFixed(1)} mm
                      </p>
                      <p className="text-[11px] opacity-80 line-clamp-1 mt-0.5">
                        {currentIssueFocus.desc}
                      </p>
                    </div>
                    <Link
                      to={`/viewer/${activeId}?floor=${currentIssueFocus.floor}&component=${encodeURIComponent(
                        currentIssueFocus.id
                      )}`}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        isLight ? 'bg-slate-900/5 hover:bg-slate-900/10 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                      title="Open in 3D Viewer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )}
              </div>

              {/* Middle Card: Progress & Deviation Trend */}
              <div style={{ animationDelay: '150ms' }} className={`card-rise rounded-[20px] p-3.5 flex flex-col gap-1.5 ${glassCard}`}>
                <div className="flex items-center justify-between">
                  <h2 className="text-[13.5px] font-semibold">4D Progress Trend</h2>
                  <div
                    className={`flex items-center gap-1 p-0.5 rounded-lg text-[10px] ${
                      isLight ? 'bg-slate-200/75 text-slate-600' : 'bg-white/[0.06]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setTrendMode('4d')}
                      className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                        trendMode === '4d'
                          ? isLight
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'bg-white/15 text-white'
                          : 'opacity-65 hover:opacity-100'
                      }`}
                    >
                      4D
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrendMode('qa')}
                      className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                        trendMode === 'qa'
                          ? isLight
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'bg-white/15 text-white'
                          : 'opacity-65 hover:opacity-100'
                      }`}
                    >
                      QA
                    </button>
                  </div>
                </div>

                <div className="h-[74px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trendData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                      <defs>
                        <linearGradient id="hudLimeGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={isLight ? '#10B981' : '#A3E635'} stopOpacity={0.35} />
                          <stop offset="95%" stopColor={isLight ? '#10B981' : '#A3E635'} stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="hudRoseGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#FB7185" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#FB7185" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis
                        dataKey="label"
                        stroke={isLight ? '#64748B' : '#94A3B8'}
                        fontSize={10}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        stroke={isLight ? '#64748B' : '#94A3B8'}
                        fontSize={10}
                        tickLine={false}
                        axisLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: isLight ? '#FFFFFF' : '#0B1628',
                          borderColor: isLight ? '#E2E8F0' : 'rgba(255,255,255,0.15)',
                          borderRadius: '10px',
                          fontSize: '11px',
                          color: isLight ? '#0F172A' : '#F8FAFC',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="primary"
                        name={trendMode === '4d' ? 'Actual %' : 'Critical'}
                        stroke={isLight ? '#10B981' : '#A3E635'}
                        strokeWidth={2}
                        fill="url(#hudLimeGrad)"
                      />
                      <Area
                        type="monotone"
                        dataKey="secondary"
                        name={trendMode === '4d' ? 'Planned %' : 'Minor'}
                        stroke="#FB7185"
                        strokeWidth={1.8}
                        fill="url(#hudRoseGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Bottom Pair: Flagged Issues & Overall Schedule */}
              <div style={{ animationDelay: '200ms' }} className="card-rise grid grid-cols-2 gap-2.5">
                <Link
                  to={`/viewer/${activeId}`}
                  className={`rounded-[18px] p-3 transition-transform hover:-translate-y-0.5 ${glassCard}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                        isLight ? 'bg-orange-500/15 text-orange-600' : 'bg-orange-500/20 text-orange-400'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                    </div>
                    <span className={`text-[10px] ${isLight ? 'text-orange-600 font-medium' : 'text-orange-400'}`}>
                      {criticalCount}C · {moderateCount}M
                    </span>
                  </div>
                  <p className="text-[11px] opacity-70">Flagged Issues</p>
                  <p className="text-lg font-bold tabular-nums leading-tight">{totalIssues}</p>
                </Link>

                <Link
                  to="/projects"
                  className={`rounded-[18px] p-3 transition-transform hover:-translate-y-0.5 ${glassCard}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                        isLight ? 'bg-emerald-500/15 text-emerald-700' : 'bg-[#A3E635]/20 text-[#A3E635]'
                      }`}
                    >
                      <Box className="w-3.5 h-3.5" />
                    </div>
                    <span className={`text-[10px] ${isLight ? 'text-emerald-700 font-medium' : 'text-[#A3E635]'}`}>
                      {activeProj?.bim_count ?? 1} BIM
                    </span>
                  </div>
                  <p className="text-[11px] opacity-70">4D Completion</p>
                  <p className="text-lg font-bold tabular-nums leading-tight">{progressPct}%</p>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
