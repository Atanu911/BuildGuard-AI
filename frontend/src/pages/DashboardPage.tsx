import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderKanban,
  ScanLine,
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Activity,
  Layers,
  ChevronRight,
  Sparkles,
  ScanSearch,
  Clock,
  ClipboardCheck,
  Filter,
  DollarSign,
  Leaf,
  Wind,
  Thermometer,
  MapPin,
  ArrowUpRight,
  ShieldCheck,
  CalendarClock,
  Compass,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { dashboardAPI, deviationsAPI, projectsAPI, iotAPI, openbimAPI } from '@/lib/api';
import { COMPONENT_TYPES, DEFECT_CATEGORIES } from '@/lib/constants';
import { getStatusSpec, INSPECTION_STATUS_SPECS } from '@/lib/statusColors';
import { useProjectStore } from '@/stores/projectStore';
import Badge from '@/components/ui/Badge';
import StatusLegend from '@/components/ui/StatusLegend';

const CustomChartTooltip: React.FC<any> = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="surface-card px-3.5 py-2.5 text-xs shadow-elevated space-y-1.5 border border-border-strong/80">
      <p className="font-display font-bold text-text-primary border-b border-border-subtle pb-1">
        {label}
      </p>
      {payload.map((entry: any) => (
        <div key={entry.dataKey + entry.name} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-text-secondary">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: entry.color || '#0F766E' }}
            />
            {entry.name || entry.dataKey}
          </span>
          <span className="font-mono font-bold text-text-primary tabular-nums">{entry.value}</span>
        </div>
      ))}
    </div>
  );
};

const SEVERITY_PILLS = [
  { id: 'all', label: 'All', dot: '#0F766E' },
  { id: 'correct', label: 'Matched', dot: INSPECTION_STATUS_SPECS.correct.hex },
  { id: 'warning', label: 'Minor', dot: INSPECTION_STATUS_SPECS.warning.hex },
  { id: 'critical', label: 'Critical', dot: INSPECTION_STATUS_SPECS.critical.hex },
  { id: 'missing', label: 'Missing', dot: INSPECTION_STATUS_SPECS.missing.hex },
];

export const DashboardPage: React.FC = () => {
  const { currentProject, activeProjectId } = useProjectStore();
  const [stats, setStats] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [projects, setProjects] = useState<any[]>([]);
  const [priorityDeviations, setPriorityDeviations] = useState<any[]>([]);
  const [siteTelemetry, setSiteTelemetry] = useState<any>(null);
  const [siteImpact, setSiteImpact] = useState<any>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [currentClock, setCurrentClock] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
  );
  const [loading, setLoading] = useState(true);

  // 1-second interval for real-time live operations wall clock
  useEffect(() => {
    const clockTimer = setInterval(() => {
      setCurrentClock(
        new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    }, 1000);
    return () => clearInterval(clockTimer);
  }, []);

  // Interactive Filters
  const [filterProjectId, setFilterProjectId] = useState<string>('all');
  const [filterFloor, setFilterFloor] = useState<string>('all');
  const [filterSeverity, setFilterSeverity] = useState<string>('all');
  const [filterCompType, setFilterCompType] = useState<string>('all');
  const [filterDefectCat, setFilterDefectCat] = useState<string>('all');
  const [filterDate, setFilterDate] = useState<string>('');

  useEffect(() => {
    Promise.all([dashboardAPI.stats(), projectsAPI.list()])
      .then(([statsRes, projRes]) => {
        setStats(statsRes.data);
        setProjects(projRes.data || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const params: any = {};
    if (filterProjectId !== 'all') params.project_id = Number(filterProjectId);
    if (filterFloor !== 'all') params.floor = Number(filterFloor);
    if (filterSeverity !== 'all') params.severity = filterSeverity;
    if (filterCompType !== 'all') params.component_type = filterCompType;
    if (filterDefectCat !== 'all') params.defect_category = filterDefectCat;
    if (filterDate) params.inspection_date = filterDate;

    dashboardAPI
      .analytics(params)
      .then((res) => setAnalytics(res.data))
      .catch(() => {});

    const targetPid = filterProjectId !== 'all' ? Number(filterProjectId) : activeProjectId || 1;
    openbimAPI.impact(targetPid).then((r) => setSiteImpact(r.data)).catch(() => {});

    deviationsAPI
      .listAll({
        severity: filterSeverity !== 'all' ? filterSeverity : undefined,
        search: filterCompType !== 'all' ? filterCompType : undefined,
        limit: 30,
      })
      .then((res) => {
        let list = res.data || [];
        if (filterProjectId !== 'all') {
          list = list.filter((d: any) => d.project_id === Number(filterProjectId));
        }
        if (filterFloor !== 'all') {
          list = list.filter((d: any) => (d.floor_number || 1) === Number(filterFloor));
        }
        setPriorityDeviations(list.slice(0, 8));
      })
      .catch(() => {});
  }, [filterProjectId, filterFloor, filterSeverity, filterCompType, filterDefectCat, filterDate, activeProjectId]);

  // Real-time live telemetry stream poller (oscillating ASTM C1074 maturity, crane wind, core drift, vibration PPV)
  useEffect(() => {
    const targetPid = filterProjectId !== 'all' ? Number(filterProjectId) : activeProjectId || 1;
    let isMounted = true;

    const fetchLiveTelemetry = async () => {
      try {
        const res = await iotAPI.telemetry(targetPid);
        if (isMounted && res.data) {
          setSiteTelemetry(res.data);
          setLastUpdated(new Date());
        }
      } catch (err) {
        // Silently preserve last telemetry
      }
    };

    fetchLiveTelemetry();
    const poller = setInterval(fetchLiveTelemetry, 3000);
    return () => {
      isMounted = false;
      clearInterval(poller);
    };
  }, [filterProjectId, activeProjectId]);

  const activeProj = currentProject || projects[0];
  const k = analytics?.kpis;
  const c = analytics?.charts;

  const totalComponents = k?.total_components ?? stats?.total_deviations ?? 0;
  const matchedCount = k?.matched_components ?? stats?.severity_breakdown?.correct ?? 0;
  const minorCount = k?.minor_deviations ?? stats?.severity_breakdown?.warning ?? 0;
  const criticalCount = k?.critical_deviations ?? stats?.critical_issues ?? 0;
  const missingCount = k?.missing_components ?? stats?.severity_breakdown?.missing ?? 0;
  const progressPct = Math.min(100, Math.max(0, Number(k?.construction_progress_pct ?? 0)));
  const aiConfPct = Math.min(100, Math.max(0, Number(k?.ai_confidence_pct ?? 0)));
  const compliancePct =
    totalComponents > 0 ? Math.round((matchedCount / totalComponents) * 100) : 100;

  const availableFloors: number[] = analytics?.available_floors || [1, 2, 3, 4];

  const formatRelTime = (iso?: string) => {
    if (!iso) return 'Recent';
    const diffMs = Date.now() - new Date(iso).getTime();
    const mins = Math.max(1, Math.floor(diffMs / 60000));
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  };

  const projectHasBim = Number(activeProj?.bim_count || 0) > 0;
  const projectHasScans = Number(activeProj?.scan_count || 0) > 0;
  const comparisonReady = projectHasBim && projectHasScans;
  const readySteps = Number(projectHasBim) + Number(projectHasScans) + Number(comparisonReady);
  const projectId = activeProj?.id || activeProjectId || 1;

  const readinessSteps = [
    {
      title: 'BIM Baseline',
      detail: 'IFC / GLB model synced',
      ready: projectHasBim,
      icon: Layers,
      action: projectHasBim
        ? `${activeProj?.bim_count} model${activeProj?.bim_count === 1 ? '' : 's'}`
        : 'Upload',
      to: '/upload/bim',
    },
    {
      title: 'Site Scan Capture',
      detail: 'LiDAR / drone point cloud',
      ready: projectHasScans,
      icon: ScanLine,
      action: projectHasScans
        ? `${activeProj?.scan_count} scan${activeProj?.scan_count === 1 ? '' : 's'}`
        : 'Capture',
      to: '/smart-scan',
    },
    {
      title: '3D Twin Review',
      detail: comparisonReady ? 'ICP deviation map live' : 'Pending model + scan',
      ready: comparisonReady,
      icon: FileCheck2,
      action: comparisonReady ? 'Inspect' : 'Open',
      to: comparisonReady ? `/viewer/${projectId}` : `/projects/${projectId}`,
    },
  ];

  const hasActiveFilters =
    filterProjectId !== 'all' ||
    filterFloor !== 'all' ||
    filterSeverity !== 'all' ||
    filterCompType !== 'all' ||
    filterDefectCat !== 'all' ||
    Boolean(filterDate);

  // Semi-circle architectural arc gauge geometry
  const arcRadius = 70;
  const arcLength = Math.PI * arcRadius;
  const arcOffset = arcLength * (1 - compliancePct / 100);
  const dialAngle = Math.PI * (1 - compliancePct / 100);
  const dialTipX = 90 + arcRadius * Math.cos(dialAngle);
  const dialTipY = 88 - arcRadius * Math.sin(dialAngle);
  const dialTicks = [0, 0.25, 0.5, 0.75, 1];

  const safeTotal = Math.max(1, matchedCount + minorCount + criticalCount + missingCount);
  const segMatched = (matchedCount / safeTotal) * 100;
  const segMinor = (minorCount / safeTotal) * 100;
  const segCritical = (criticalCount / safeTotal) * 100;
  const segMissing = (missingCount / safeTotal) * 100;

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto pb-8">
      {/* Sleek Editorial Masthead + Architectural Proportion Strip */}
      <header className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-400 font-semibold font-mono text-[11px] shadow-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Ops Clock · {currentClock}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent-cyan/10 border border-accent-cyan/25 text-accent-cyan font-semibold font-mono text-[11px]">
                <Activity className="w-3 h-3 text-accent-cyan animate-pulse" />
                IoT Stream · {siteTelemetry?.timestamp ? new Date(siteTelemetry.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Syncing...'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-bg-card border border-border-subtle text-text-primary font-medium shadow-sm">
                <FolderKanban className="w-3.5 h-3.5 text-accent-cyan" />
                {activeProj?.name || 'BuildGuard Workspace'}
              </span>
              {activeProj?.location && (
                <span className="inline-flex items-center gap-1 text-text-muted">
                  <MapPin className="w-3.5 h-3.5 text-accent-amber" />
                  {activeProj.location}
                </span>
              )}
              {analytics?.contains_sample_baselines && (
                <span className="px-2.5 py-0.5 rounded-full bg-accent-amber/12 border border-accent-amber/25 text-accent-amber text-[11px] font-semibold">
                  4D Baseline Active
                </span>
              )}
            </div>

            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-accent-amber mb-1">
                Architectural Digital Twin Atelier
              </p>
              <h1 className="text-2xl sm:text-3xl font-display font-extrabold text-text-primary tracking-tight">
                Structural Command &amp; Twin QA
              </h1>
              <p className="text-sm text-text-secondary mt-1">
                Millimeter-level BIM-to-Reality compliance, 4D floor progress, and live structural diagnostics.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link to="/progress" className="btn-ghost text-xs py-2.5 px-4">
              <CalendarClock className="w-4 h-4 text-accent-blue" />
              <span>4D Timeline</span>
            </Link>
            <Link to="/smart-scan" className="btn-ghost text-xs py-2.5 px-4">
              <ScanLine className="w-4 h-4 text-accent-cyan" />
              <span>Smart Scan</span>
            </Link>
            <Link to={`/viewer/${projectId}`} className="btn-primary text-xs py-2.5 px-5">
              <Layers className="w-4 h-4" />
              <span>Launch 3D Twin</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-80" />
            </Link>
          </div>
        </div>

        {/* Multi-segment Architectural Tolerance Proportion Bar */}
        <div className="surface-card px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <StatusLegend compact />
          <div className="flex items-center gap-3 md:w-80 shrink-0">
            <span className="text-[11px] font-semibold text-text-muted whitespace-nowrap">
              {totalComponents} Elements
            </span>
            <div className="flex-1 h-2 rounded-full overflow-hidden bg-bg-navy flex gap-0.5 p-[1px]">
              <div
                className="h-full rounded-l-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${segMatched}%` }}
                title={`Matched: ${matchedCount}`}
              />
              <div
                className="h-full bg-amber-500 transition-all duration-500"
                style={{ width: `${segMinor}%` }}
                title={`Minor: ${minorCount}`}
              />
              <div
                className="h-full bg-rose-500 transition-all duration-500"
                style={{ width: `${segCritical}%` }}
                title={`Critical: ${criticalCount}`}
              />
              <div
                className="h-full rounded-r-full bg-zinc-400 transition-all duration-500"
                style={{ width: `${segMissing}%` }}
                title={`Missing: ${missingCount}`}
              />
            </div>
            <span className="text-[11px] font-mono font-bold text-accent-cyan tabular-nums">
              {compliancePct}%
            </span>
          </div>
        </div>
      </header>

      {/* Signature 3-Column Atelier Bento Showcase */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Column 1: Tolerance Precision Calibrated Dial Gauge */}
        <div className="lg:col-span-4 relative overflow-hidden rounded-2xl border border-border-subtle bg-gradient-to-br from-bg-card via-bg-card to-accent-cyan/[0.06] p-6 shadow-card flex flex-col justify-between">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 w-36 h-36 rounded-full bg-accent-amber/[0.08] blur-2xl"
          />
          <div className="relative z-10 flex items-center justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-text-muted">
                Tolerance Precision
              </p>
              <h2 className="text-base font-display font-bold text-text-primary mt-0.5">
                Geometric Alignment
              </h2>
            </div>
            <span className="w-9 h-9 rounded-xl bg-accent-cyan/12 border border-accent-cyan/20 text-accent-cyan flex items-center justify-center">
              <Compass className="w-4 h-4" />
            </span>
          </div>

          {/* Calibrated Semi-Circle Architectural Dial Gauge */}
          <div className="my-3 flex flex-col items-center justify-center">
            <div className="relative w-52 h-30 flex items-end justify-center">
              <svg viewBox="0 0 180 104" className="w-full h-full overflow-visible">
                <defs>
                  <linearGradient id="atelierArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#4169F5" />
                    <stop offset="55%" stopColor="#48C7F2" />
                    <stop offset="100%" stopColor="#7DD3FC" />
                  </linearGradient>
                </defs>
                {/* Radial calibration tick marks */}
                {dialTicks.map((t) => {
                  const a = Math.PI * (1 - t);
                  const x1 = 90 + 54 * Math.cos(a);
                  const y1 = 88 - 54 * Math.sin(a);
                  const x2 = 90 + 59 * Math.cos(a);
                  const y2 = 88 - 59 * Math.sin(a);
                  return (
                    <line
                      key={t}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="rgb(var(--border-strong))"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  );
                })}
                <path
                  d="M 20 88 A 70 70 0 0 1 160 88"
                  fill="none"
                  stroke="rgb(var(--border-subtle))"
                  strokeWidth="11"
                  strokeLinecap="round"
                />
                <path
                  d="M 20 88 A 70 70 0 0 1 160 88"
                  fill="none"
                  stroke="url(#atelierArcGrad)"
                  strokeWidth="11"
                  strokeLinecap="round"
                  strokeDasharray={arcLength}
                  strokeDashoffset={arcOffset}
                  className="transition-all duration-700"
                />
                {/* Indicator jewel at active arc tip */}
                <circle
                  cx={dialTipX}
                  cy={dialTipY}
                  r="6"
                  fill="rgb(var(--bg-card))"
                  stroke="#48C7F2"
                  strokeWidth="3"
                />
              </svg>
              <div className="absolute bottom-1 text-center">
                <p className="text-3xl font-display font-extrabold text-text-primary tabular-nums leading-none">
                  {loading ? '—' : `${compliancePct}%`}
                </p>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-text-muted mt-1">
                  Within Spec
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-border-subtle text-center">
            <div className="p-2 rounded-xl bg-bg-primary/70 border border-border-subtle/60">
              <p className="text-[10px] text-text-muted">Matched</p>
              <p className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {matchedCount}
              </p>
            </div>
            <div className="p-2 rounded-xl bg-bg-primary/70 border border-border-subtle/60">
              <p className="text-[10px] text-text-muted">Total BIM</p>
              <p className="text-sm font-mono font-bold text-text-primary tabular-nums">
                {totalComponents}
              </p>
            </div>
            <div className="p-2 rounded-xl bg-bg-primary/70 border border-border-subtle/60">
              <p className="text-[10px] text-text-muted">ICP Conf.</p>
              <p className="text-sm font-mono font-bold text-accent-cyan tabular-nums">
                {aiConfPct}%
              </p>
            </div>
          </div>
        </div>

        {/* Column 2: 4D Progress & Live Site Sensors */}
        <div className="lg:col-span-4 surface-card p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-text-muted">
                4D Execution &amp; IoT
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl font-display font-extrabold text-text-primary tabular-nums">
                  {loading ? '—' : `${progressPct}%`}
                </span>
                <span className="text-xs font-medium text-text-muted">schedule built</span>
              </div>
            </div>
            <Link
              to="/live-site"
              className="px-2.5 py-1 rounded-full bg-accent-blue/10 border border-accent-blue/20 text-accent-blue text-[11px] font-semibold hover:bg-accent-blue/15 transition-colors inline-flex items-center gap-1"
            >
              <span>Sensors</span>
              <ArrowUpRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-[11px] text-text-muted">
              <span>Floor Pour Milestone</span>
              <span className="font-mono font-semibold text-text-primary">{progressPct}/100%</span>
            </div>
            <div className="relative h-2.5 w-full rounded-full bg-bg-navy overflow-hidden p-[2px]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#4169F5] via-[#48C7F2] to-[#7DD3FC] transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex justify-between text-[9px] font-mono text-text-muted/80 px-0.5">
              <span>0%</span>
              <span>25%</span>
              <span>50%</span>
              <span>75%</span>
              <span>100%</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <Link
              to="/live-site"
              className="p-3 rounded-xl border border-border-subtle bg-bg-primary/65 hover:border-emerald-500/40 transition-all"
            >
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <span>Slab Cure</span>
                <Thermometer className="w-3.5 h-3.5" />
              </div>
              <p className="text-base font-display font-bold text-text-primary mt-1.5 tabular-nums">
                {siteTelemetry?.concrete_maturity?.estimated_strength_mpa ?? 28.4} MPa
              </p>
              <p className="text-[10px] text-text-muted font-mono mt-0.5">
                {siteTelemetry?.concrete_maturity?.pct_design_strength ?? 81}% design
              </p>
            </Link>

            <Link
              to="/live-site"
              className="p-3 rounded-xl border border-border-subtle bg-bg-primary/65 hover:border-accent-blue/40 transition-all"
            >
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-accent-blue">
                <span>Crane Wind</span>
                <Wind className="w-3.5 h-3.5" />
              </div>
              <p className="text-base font-display font-bold text-text-primary mt-1.5 tabular-nums">
                {siteTelemetry?.crane_safety?.wind_speed_kmh ?? 24.8} km/h
              </p>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono uppercase mt-0.5">
                {siteTelemetry?.crane_safety?.crane_status?.replace('_', ' ') || 'ACTIVE'}
              </p>
            </Link>
          </div>
        </div>

        {/* Column 3: Pipeline Readiness Vertical Stepper */}
        <div
          className="lg:col-span-4 surface-card p-6 flex flex-col justify-between gap-3.5"
          aria-labelledby="readiness-title"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-text-muted">
                Workflow Checklist
              </p>
              <h2 id="readiness-title" className="text-base font-display font-bold text-text-primary mt-0.5">
                Pipeline Readiness
              </h2>
            </div>
            {activeProj ? (
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold font-mono">
                {readySteps}/3 Ready
              </span>
            ) : (
              <Link to="/projects" className="btn-primary text-[11px] py-1.5 px-3">
                New Project
              </Link>
            )}
          </div>

          <div className="relative space-y-2 before:content-[''] before:absolute before:left-[18px] before:top-4 before:bottom-4 before:w-px before:bg-border-subtle">
            {readinessSteps.map((step, index) => {
              const Icon = step.icon;
              return (
                <Link
                  key={step.title}
                  to={step.to}
                  className="group relative flex items-center justify-between gap-3 p-2.5 rounded-xl bg-bg-primary/60 border border-border-subtle/85 hover:border-accent-cyan/40 hover:bg-bg-card transition-all"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`relative z-10 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ring-2 ring-bg-card ${
                        step.ready
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-accent-cyan/12 text-accent-cyan'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-text-primary truncate">
                        0{index + 1} · {step.title}
                      </p>
                      <p className="text-[11px] text-text-muted truncate">{step.detail}</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-cyan shrink-0">
                    {step.action}
                    <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </Link>
              );
            })}
          </div>

          <Link
            to="/ai-inspector"
            className="flex items-center justify-between px-3 py-2 rounded-xl bg-gradient-to-r from-accent-amber/[0.12] via-accent-cyan/[0.08] to-transparent border border-accent-amber/25 hover:border-accent-amber/45 text-xs transition-all"
          >
            <span className="flex items-center gap-2 font-semibold text-text-primary">
              <Sparkles className="w-3.5 h-3.5 text-accent-amber" />
              4-Agent AI Structural Swarm
            </span>
            <span className="text-[11px] font-semibold text-accent-amber flex items-center gap-0.5">
              Ask AI <ChevronRight className="w-3 h-3" />
            </span>
          </Link>
        </div>
      </section>

      {/* Hairline Risk, Financial ROI & AI Telemetry Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="kpi-card kpi-warning">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
              Flagged Deviations
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-display font-extrabold text-text-primary tabular-nums">
              {loading ? '—' : minorCount + criticalCount}
            </p>
            <div className="flex items-center gap-1.5 text-[10px] font-mono font-semibold">
              <span className="px-2 py-0.5 rounded-md bg-amber-500/12 text-amber-700 dark:text-amber-400">
                {minorCount}M
              </span>
              <span className="px-2 py-0.5 rounded-md bg-rose-500/12 text-rose-700 dark:text-rose-400">
                {criticalCount}C
              </span>
              <span className="px-2 py-0.5 rounded-md bg-zinc-500/12 text-zinc-600 dark:text-zinc-300">
                {missingCount}U
              </span>
            </div>
          </div>
        </div>

        <Link to="/openbim-hub" className="kpi-card kpi-success group">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
              Rework Avoided
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-display font-extrabold text-text-primary tabular-nums">
              ${((siteImpact?.estimated_rework_avoided_usd ?? 150000) / 1000).toFixed(0)}k
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
              <Leaf className="w-3 h-3" />
              {siteImpact?.embodied_co2_saved_tonnes ?? 45}t CO₂
            </span>
          </div>
        </Link>

        <Link to="/projects" className="kpi-card kpi-cyan group">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
              Inspections &amp; Sites
            </span>
            <div className="w-8 h-8 rounded-xl bg-accent-cyan/12 text-accent-cyan flex items-center justify-center">
              <ClipboardCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-display font-extrabold text-text-primary tabular-nums">
              {loading ? '—' : k?.total_inspections ?? 0}
            </p>
            <span className="text-[11px] font-medium text-text-muted">
              across <strong className="text-text-primary">{k?.total_projects ?? stats?.total_projects ?? 0}</strong> projects
            </span>
          </div>
        </Link>

        <Link to="/defects" className="kpi-card kpi-blue group">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
              DefectVision &amp; AI
            </span>
            <div className="w-8 h-8 rounded-xl bg-accent-blue/12 text-accent-blue flex items-center justify-center">
              <ScanSearch className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-2xl font-display font-extrabold text-text-primary tabular-nums">
              {loading ? '—' : k?.detected_surface_defects ?? 0}
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent-blue group-hover:underline">
              <Sparkles className="w-3 h-3" />
              Surface AI
            </span>
          </div>
        </Link>
      </section>

      {/* Unified Pill Filter Studio */}
      <div className="surface-card p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-display font-bold text-text-primary mr-1.5">
            <Filter className="w-3.5 h-3.5 text-accent-cyan" />
            Filter Studio
          </span>
          {SEVERITY_PILLS.map((pill) => {
            const active = filterSeverity === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilterSeverity(pill.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all border ${
                  active
                    ? 'bg-accent-cyan text-white border-accent-cyan shadow-sm'
                    : 'bg-bg-primary/70 text-text-secondary border-border-subtle hover:border-border-strong hover:text-text-primary'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: active ? '#FFFFFF' : pill.dot }}
                />
                <span>{pill.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            className="h-9 px-3 rounded-xl bg-bg-primary/70 border border-border-subtle text-text-primary focus:outline-none focus:border-accent-cyan"
          >
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={filterFloor}
            onChange={(e) => setFilterFloor(e.target.value)}
            className="h-9 px-3 rounded-xl bg-bg-primary/70 border border-border-subtle text-text-primary focus:outline-none focus:border-accent-cyan"
          >
            <option value="all">All Floors</option>
            {availableFloors.map((fl) => (
              <option key={fl} value={String(fl)}>
                Floor {fl}
              </option>
            ))}
          </select>

          <select
            value={filterCompType}
            onChange={(e) => setFilterCompType(e.target.value)}
            className="h-9 px-3 rounded-xl bg-bg-primary/70 border border-border-subtle text-text-primary capitalize focus:outline-none focus:border-accent-cyan"
          >
            <option value="all">All Types</option>
            {COMPONENT_TYPES.map((t) => (
              <option key={t} value={t} className="capitalize">
                {t}
              </option>
            ))}
          </select>

          <select
            value={filterDefectCat}
            onChange={(e) => setFilterDefectCat(e.target.value)}
            className="h-9 px-3 rounded-xl bg-bg-primary/70 border border-border-subtle text-text-primary focus:outline-none focus:border-accent-cyan"
          >
            <option value="all">All Defects</option>
            {DEFECT_CATEGORIES.map((dc) => (
              <option key={dc.id} value={dc.id}>
                {dc.label}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="h-9 px-3 rounded-xl bg-bg-primary/70 border border-border-subtle text-text-primary focus:outline-none focus:border-accent-cyan"
            title="Filter Up To Inspection Date"
          />

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setFilterProjectId('all');
                setFilterFloor('all');
                setFilterSeverity('all');
                setFilterCompType('all');
                setFilterDefectCat('all');
                setFilterDate('');
              }}
              className="h-9 px-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 font-semibold hover:bg-rose-500/15 transition-colors"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Color-Graded Analytical Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 surface-card p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-bold text-text-primary">
                Construction Progress &amp; Planned vs. Actual
              </h2>
              <p className="text-xs text-text-muted">4D chronological completion trajectory (%)</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-accent-cyan/10 text-accent-cyan text-[10px] font-bold uppercase tracking-wider">
              4D Sync
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={c?.progress_over_time || []}
                margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="gradActualJade" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F766E" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#0F766E" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradPlannedStone" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#94A3B8" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#94A3B8" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 4" stroke="rgba(115,121,132,0.16)" vertical={false} />
                <XAxis dataKey="date" stroke="#737984" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#737984"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  domain={[0, 100]}
                />
                <Tooltip content={<CustomChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area
                  type="monotone"
                  dataKey="planned"
                  name="Planned %"
                  stroke="#737984"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  fill="url(#gradPlannedStone)"
                />
                <Area
                  type="monotone"
                  dataKey="actual"
                  name="Actual %"
                  stroke="#0F766E"
                  strokeWidth={2.5}
                  fill="url(#gradActualJade)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 surface-card p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-display font-bold text-text-primary">
                Critical &amp; Minor Deviations Over Time
              </h2>
              <p className="text-xs text-text-muted">
                Historical discrepancy trend across inspection dates
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-bold uppercase tracking-wider">
              Trend
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={c?.critical_deviations_over_time || []}
                margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="4 4" stroke="rgba(115,121,132,0.16)" vertical={false} />
                <XAxis dataKey="date" stroke="#737984" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#737984"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <Tooltip content={<CustomChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line
                  type="monotone"
                  dataKey="critical"
                  name="Critical"
                  stroke={INSPECTION_STATUS_SPECS.critical.hex}
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
                <Line
                  type="monotone"
                  dataKey="minor"
                  name="Minor"
                  stroke={INSPECTION_STATUS_SPECS.warning.hex}
                  strokeWidth={2.2}
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="missing"
                  name="Missing"
                  stroke={INSPECTION_STATUS_SPECS.missing.hex}
                  strokeWidth={2}
                  strokeDasharray="4 4"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 surface-card p-5 space-y-3">
          <div>
            <h2 className="text-sm font-display font-bold text-text-primary">
              Floor-Wise Inspection Results
            </h2>
            <p className="text-xs text-text-muted">Component status breakdown per building floor</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={c?.floor_wise_results || []}
                margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="4 4" stroke="rgba(115,121,132,0.16)" vertical={false} />
                <XAxis dataKey="floor" stroke="#737984" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#737984"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <Tooltip content={<CustomChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar
                  dataKey="correct"
                  name="Matches"
                  stackId="a"
                  fill={INSPECTION_STATUS_SPECS.correct.hex}
                />
                <Bar
                  dataKey="warning"
                  name="Minor"
                  stackId="a"
                  fill={INSPECTION_STATUS_SPECS.warning.hex}
                />
                <Bar
                  dataKey="critical"
                  name="Critical"
                  stackId="a"
                  fill={INSPECTION_STATUS_SPECS.critical.hex}
                />
                <Bar
                  dataKey="missing"
                  name="Missing"
                  stackId="a"
                  fill={INSPECTION_STATUS_SPECS.missing.hex}
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 surface-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-display font-bold text-text-primary">
                DefectVision Category Distribution
              </h2>
              <p className="text-xs text-text-muted">Surface defects across uploaded site imagery</p>
            </div>
            <Link to="/defects" className="text-[11px] font-semibold text-accent-cyan hover:underline">
              Open DefectVision
            </Link>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={c?.defect_distribution || []}
                layout="vertical"
                margin={{ top: 5, right: 16, left: 30, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="defectBarAtelierGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#0F766E" />
                    <stop offset="100%" stopColor="#4338CA" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 4" stroke="rgba(115,121,132,0.16)" horizontal={false} />
                <XAxis
                  type="number"
                  stroke="#737984"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  stroke="#737984"
                  fontSize={10}
                  tickLine={false}
                  axisLine={false}
                  width={105}
                />
                <Tooltip content={<CustomChartTooltip />} />
                <Bar
                  dataKey="count"
                  name="Count"
                  fill="url(#defectBarAtelierGrad)"
                  radius={[0, 8, 8, 0]}
                  maxBarSize={22}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Section: Priority Deviations Table & Connected Activity Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 surface-card p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-display font-bold text-text-primary">
                Priority Structural Deviations
              </h2>
              <p className="text-xs text-text-muted">
                Ranked by geometric displacement magnitude (click Inspect to isolate in 3D)
              </p>
            </div>
            <Link
              to={`/viewer/${activeProj?.id || 1}`}
              className="text-xs font-semibold text-accent-cyan flex items-center gap-1 hover:underline"
            >
              <span>Inspect All in 3D</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle text-text-muted uppercase text-[11px] tracking-wider">
                  <th className="pb-3 font-semibold">Component</th>
                  <th className="pb-3 font-semibold">Floor</th>
                  <th className="pb-3 font-semibold">Variance</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {priorityDeviations.length > 0 ? (
                  priorityDeviations.map((item) => {
                    const sp = getStatusSpec(item.severity);
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-bg-primary/65 transition-colors group"
                      >
                        <td className="py-3.5 pr-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-1 h-8 rounded-full shrink-0"
                              style={{ backgroundColor: sp.hex }}
                            />
                            <div className="min-w-0">
                              <p className="font-mono text-sm font-semibold text-text-primary">
                                {item.component_id}
                              </p>
                              <p className="text-xs text-text-muted max-w-xs truncate mt-0.5">
                                {item.description}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 pr-3">
                          <span className="px-2 py-0.5 rounded-md bg-bg-primary border border-border-subtle text-text-secondary font-mono text-[11px]">
                            F{String(item.floor_number || 1).padStart(2, '0')}
                          </span>
                        </td>
                        <td className="py-3.5 pr-3">
                          <span
                            className="inline-flex items-center px-2.5 py-0.5 rounded-lg font-mono text-xs font-bold tabular-nums border"
                            style={{
                              color: sp.hex,
                              backgroundColor: `${sp.hex}14`,
                              borderColor: `${sp.hex}35`,
                            }}
                          >
                            {Number(item.deviation_magnitude).toFixed(1)} mm
                          </span>
                        </td>
                        <td className="py-3.5 pr-3">
                          <Badge severity={item.severity} short />
                        </td>
                        <td className="py-3.5 text-right">
                          <Link
                            to={`/viewer/${item.project_id}?floor=${
                              item.floor_number || 1
                            }&component=${encodeURIComponent(item.component_id)}`}
                            className="px-3 py-1.5 rounded-xl bg-accent-cyan/10 hover:bg-accent-cyan hover:text-white border border-accent-cyan/25 text-accent-cyan text-xs font-semibold transition-all inline-block"
                          >
                            Inspect
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-text-muted">
                      No deviations match the active filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Site Activity Connected Timeline */}
        <div className="lg:col-span-4 surface-card p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-base font-display font-bold text-text-primary">
                Live Activity Stream
              </h2>
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <p className="text-xs text-text-muted mb-5">Real-time system actions and audit trail</p>

            <div className="relative space-y-5 before:content-[''] before:absolute before:left-4 before:top-2 before:bottom-2 before:w-px before:bg-border-subtle">
              {(stats?.recent_activity || []).slice(0, 6).map((act: any) => (
                <div key={act.id} className="relative flex items-start gap-3 text-xs pl-1">
                  <div className="relative z-10 w-6 h-6 rounded-full bg-accent-cyan/12 border border-accent-cyan/30 flex items-center justify-center text-accent-cyan shrink-0 mt-0.5 ring-4 ring-bg-card">
                    <Activity className="w-3 h-3" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-text-primary capitalize truncate">
                        {String(act.action).replace(/_/g, ' ')}
                      </p>
                      <span className="text-[11px] text-text-muted shrink-0">
                        {formatRelTime(act.created_at)}
                      </span>
                    </div>
                    <p className="text-xs text-text-muted line-clamp-2 mt-0.5 leading-relaxed">
                      {act.details}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Link
            to="/reports"
            className="btn-ghost w-full mt-6 py-2.5 text-xs justify-center text-accent-cyan"
          >
            <FileCheck2 className="w-4 h-4 text-accent-cyan" />
            <span>Generate Official Report</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
