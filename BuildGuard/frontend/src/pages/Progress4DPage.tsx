import React, { useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import {
  Clock,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  TrendingUp,
  Plus,
  GitCompare,
  AlertTriangle,
  CheckCircle2,
  Building,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import toast from 'react-hot-toast';
import ArchitecturalEnvironment from '@/components/three/ArchitecturalEnvironment';
import BuildingModel from '@/components/three/BuildingModel';
import StatusLegend from '@/components/ui/StatusLegend';
import { deviationsAPI, progressAPI, projectsAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';

export const Progress4DPage: React.FC = () => {
  const { currentProject, activeProjectId, setCurrentProject } = useProjectStore();
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(currentProject?.id || activeProjectId || 1);
  const [summary, setSummary] = useState<any>(null);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [deviations, setDeviations] = useState<any[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<0.5 | 1 | 2>(1);
  const [recording, setRecording] = useState(false);
  const [compareResult, setCompareResult] = useState<any>(null);

  const loadProgress = async (pid: number) => {
    try {
      const [sumRes, timeRes, devRes] = await Promise.all([
        progressAPI.summary(pid),
        progressAPI.timeline(pid),
        deviationsAPI.list(pid),
      ]);
      setSummary(sumRes.data);
      const snaps = timeRes.data?.snapshots || [];
      setSnapshots(snaps);
      setActiveIdx(Math.max(0, snaps.length - 1));

      setDeviations(
        (devRes.data || []).map((d: any) => ({
          id: d.component_id,
          type: (d.component_type || 'column').toLowerCase(),
          severity: d.severity || 'warning',
          floor_number: d.floor_number || 1,
          planned_pos: [d.planned_x ?? 0, d.planned_y ?? 0, d.planned_z ?? 0],
          actual_pos: [d.actual_x ?? 0, d.actual_y ?? 0, d.actual_z ?? 0],
          deviation: Number(d.deviation_magnitude || 0),
          status: d.inspection_status || 'pending',
          recommendation: d.description,
        }))
      );
    } catch {
      toast.error('Failed to load 4D progress timeline');
    }
  };

  useEffect(() => {
    projectsAPI.list().then((res) => {
      setProjects(res.data || []);
      if (currentProject?.id) setSelectedProjectId(currentProject.id);
      else if (res.data?.length) setSelectedProjectId(res.data[0].id);
    }).catch(() => { });
  }, [currentProject?.id]);

  useEffect(() => {
    if (selectedProjectId) {
      setCompareResult(null);
      loadProgress(selectedProjectId);
    }
  }, [selectedProjectId]);

  useEffect(() => {
    if (!playing || snapshots.length <= 1) return;
    const ms = playSpeed === 2 ? 850 : playSpeed === 0.5 ? 3400 : 1700;
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % snapshots.length);
    }, ms);
    return () => clearInterval(timer);
  }, [playing, playSpeed, snapshots.length]);

  const handleRecordLiveSnapshot = async () => {
    setRecording(true);
    try {
      await progressAPI.recordSnapshot(selectedProjectId);
      toast.success('Recorded measured 4D progress snapshot from current DB deviations');
      loadProgress(selectedProjectId);
    } catch {
      toast.error('Failed to record snapshot');
    } finally {
      setRecording(false);
    }
  };

  const handleCompareLatest = async () => {
    if (snapshots.length < 2) {
      toast.error('Need at least two timeline checkpoints to compare');
      return;
    }
    try {
      const res = await progressAPI.compare(
        selectedProjectId,
        snapshots[0].id,
        snapshots[activeIdx].id
      );
      setCompareResult(res.data);
      toast.success('4D Milestone Delta Computed');
    } catch {
      toast.error('Comparison failed');
    }
  };

  const activeSnap = snapshots[activeIdx];
  const parsedState = activeSnap?.component_states_json
    ? (() => {
      try {
        return JSON.parse(activeSnap.component_states_json);
      } catch {
        return {};
      }
    })()
    : {};
  const parsedFloorBreakdown: any[] = activeSnap?.floor_breakdown_json
    ? (() => {
      try {
        return JSON.parse(activeSnap.floor_breakdown_json);
      } catch {
        return summary?.floor_progress || [];
      }
    })()
    : summary?.floor_progress || [];

  const maxConstructedFloor: number = parsedState.max_constructed_floor || 4;
  const activeProj = projects.find((p) => p.id === selectedProjectId);
  const isLandmark = selectedProjectId === 2 || (activeProj?.name || '').toLowerCase().includes('itc');

  const chartData = snapshots.map((s) => ({
    date: new Date(s.inspection_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    Planned: s.planned_completion_pct,
    Actual: s.actual_completion_pct,
  }));

  // Linear regression ETA forecast across chronological checkpoints
  const etaForecast = (() => {
    if (snapshots.length < 2) return null;
    const t0 = new Date(snapshots[0].inspection_date).getTime();
    const pts = snapshots.map((s) => ({
      x: (new Date(s.inspection_date).getTime() - t0) / 86400000,
      y: Number(s.actual_completion_pct || 0),
    }));
    const n = pts.length;
    const sumX = pts.reduce((a, p) => a + p.x, 0);
    const sumY = pts.reduce((a, p) => a + p.y, 0);
    const sumXY = pts.reduce((a, p) => a + p.x * p.y, 0);
    const sumXX = pts.reduce((a, p) => a + p.x * p.x, 0);
    const denom = n * sumXX - sumX * sumX;
    const slope = denom > 1e-6 ? (n * sumXY - sumX * sumY) / denom : 0;
    const latestPct = pts[n - 1].y;
    const remainingPct = Math.max(0, 100 - latestPct);
    if (latestPct >= 99.5) {
      return { velocityPerDay: Math.max(0.1, Number(slope.toFixed(2))), etaDate: 'Completed (100%)', daysRemaining: 0 };
    }
    const effectiveVelocity = slope > 0.05 ? slope : 1.25;
    const daysRem = Math.ceil(remainingPct / effectiveVelocity);
    const etaTs = new Date(snapshots[n - 1].inspection_date).getTime() + daysRem * 86400000;
    return {
      velocityPerDay: Number(effectiveVelocity.toFixed(2)),
      daysRemaining: daysRem,
      etaDate: new Date(etaTs).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    };
  })();

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto">
      {/* Header */}
      <div className="glass-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/30 text-accent-cyan text-[11px] font-bold inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              BUILDGUARD TIMETRAVEL · 4D CONSTRUCTION MONITORING
            </span>
            {activeSnap?.is_sample_baseline && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#FACC15]/15 border border-[#FACC15]/35 text-[#FACC15] text-[10px] font-semibold">
                Sample Baseline Checkpoint
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary tracking-tight">
            4D Planned vs. Actual Construction Timeline
          </h1>
          <p className="text-xs text-text-secondary mt-1">
            Scrub inspection dates to track floor-by-floor erection, missing components, schedule delays, and deviation resolution.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-bg-secondary border border-white/10 text-xs">
            <Building className="w-3.5 h-3.5 text-accent-cyan" />
            <select
              value={selectedProjectId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setSelectedProjectId(nextId);
                const found = projects.find((p) => p.id === nextId);
                if (found) setCurrentProject(found);
              }}
              className="bg-transparent font-semibold text-text-primary focus:outline-none"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-bg-card">
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleRecordLiveSnapshot}
            disabled={recording}
            className="btn-primary text-xs py-2 px-4"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{recording ? 'Recording...' : 'Record Live Snapshot'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="kpi-card kpi-cyan">
          <span className="text-xs text-text-muted">Actual Progress</span>
          <p className="text-2xl font-display font-bold text-accent-cyan">
            {activeSnap ? `${activeSnap.actual_completion_pct}%` : `${summary?.actual_completion_pct || 0}%`}
          </p>
        </div>
        <div className="kpi-card kpi-blue">
          <span className="text-xs text-text-muted">Planned Schedule</span>
          <p className="text-2xl font-display font-bold text-text-primary">
            {activeSnap ? `${activeSnap.planned_completion_pct}%` : `${summary?.planned_completion_pct || 0}%`}
          </p>
        </div>
        <div className="kpi-card kpi-success">
          <span className="text-xs text-text-muted">Matches (Green)</span>
          <p className="text-2xl font-display font-bold text-[#22C55E]">
            {activeSnap?.matched_count ?? summary?.component_counts?.matched ?? 0}
          </p>
        </div>
        <div className="kpi-card kpi-warning">
          <span className="text-xs text-text-muted">Minor (Yellow)</span>
          <p className="text-2xl font-display font-bold text-[#FACC15]">
            {activeSnap?.minor_deviation_count ?? summary?.component_counts?.minor ?? 0}
          </p>
        </div>
        <div className="kpi-card kpi-critical">
          <span className="text-xs text-text-muted">Critical (Red)</span>
          <p className="text-2xl font-display font-bold text-[#EF4444]">
            {activeSnap?.critical_deviation_count ?? summary?.component_counts?.critical ?? 0}
          </p>
        </div>
        <div className="kpi-card kpi-violet">
          <span className="text-xs text-text-muted">Schedule Status</span>
          <p
            className={`text-lg font-display font-bold ${(activeSnap?.schedule_variance_pct ?? 0) < -2 ? 'text-[#EF4444]' : 'text-[#22C55E]'
              }`}
          >
            {(activeSnap?.schedule_variance_pct ?? 0) < -2
              ? `${activeSnap?.schedule_variance_pct}% Delay`
              : 'On Track'}
          </p>
        </div>
      </div>

      {/* Main 4D Time-Travel 3D Twin + Timeline Player */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-display font-bold text-text-primary">
                4D Structural State: {activeSnap?.title || 'Loading...'}
              </h2>
              <p className="text-xs text-text-muted">
                Constructed through Floor {maxConstructedFloor} · Planned future floors shown as gray/cyan wireframe
              </p>
            </div>
            <StatusLegend compact />
          </div>

          <div className="h-[400px] rounded-2xl bg-[#0B1220] border border-white/10 overflow-hidden relative">
            <div className="absolute top-3 left-3 z-10 p-2.5 rounded-xl bg-[#0B1220]/90 border border-white/10">
              <StatusLegend title="Element Status" />
            </div>
            <Canvas shadows camera={{ position: [19, 14, 21], fov: 42 }}>
              <color attach="background" args={['#0B1220']} />
              <ArchitecturalEnvironment intensity={0.9} />
              <BuildingModel
                mode="heatmap"
                isLandmark={isLandmark}
                architectureType={activeProj?.architecture_meta?.archetype}
                architectureMeta={activeProj?.architecture_meta}
                projectName={activeProj?.name}
                numFloors={activeProj?.num_floors}
                deviations={deviations}
                maxConstructedFloor={maxConstructedFloor}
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
              <OrbitControls makeDefault minDistance={4} maxDistance={55} />
            </Canvas>
          </div>

          {/* Interactive Timeline Scrubber + Playback Controls */}
          <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                  className="p-2 rounded-xl bg-bg-card border border-white/10 text-text-secondary hover:text-text-primary"
                  title="Previous Inspection"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="btn-primary text-xs py-2 px-4"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{playing ? 'Pause' : 'Play Timeline'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveIdx((i) => Math.min(snapshots.length - 1, i + 1))}
                  className="p-2 rounded-xl bg-bg-card border border-white/10 text-text-secondary hover:text-text-primary"
                  title="Next Inspection"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1 ml-1 bg-bg-card border border-white/10 rounded-xl p-0.5 text-[10px] font-mono">
                  {([0.5, 1, 2] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setPlaySpeed(spd)}
                      className={`px-2 py-1 rounded-lg font-bold transition-colors ${playSpeed === spd ? 'bg-accent-cyan text-[#0B1220]' : 'text-text-muted hover:text-text-primary'
                        }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCompareLatest}
                className="btn-ghost text-xs py-2 px-3.5 text-accent-cyan"
              >
                <GitCompare className="w-3.5 h-3.5" />
                <span>Compare From Baseline</span>
              </button>
            </div>

            <input
              type="range"
              min={0}
              max={Math.max(0, snapshots.length - 1)}
              value={activeIdx}
              onChange={(e) => {
                setPlaying(false);
                setActiveIdx(Number(e.target.value));
              }}
              className="range-slider"
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {snapshots.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    setActiveIdx(idx);
                  }}
                  className={`p-2 rounded-xl border text-left text-[11px] transition-colors ${idx === activeIdx
                    ? 'bg-accent-cyan/15 border-accent-cyan/40 text-text-primary'
                    : 'bg-bg-card border-white/5 text-text-muted hover:text-text-primary'
                    }`}
                >
                  <span className="font-mono font-bold text-accent-cyan block">
                    {new Date(s.inspection_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} → {s.actual_completion_pct}%
                  </span>
                  <span className="truncate block">{s.is_sample_baseline ? 'Sample Baseline' : 'Measured Scan'}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Floor-by-Floor Progress + Planned vs Actual Chart */}
        <div className="lg:col-span-4 space-y-6">
          <div className="surface-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-bold text-text-primary">
                Floor-by-Floor Completion
              </h2>
              <TrendingUp className="w-4 h-4 text-accent-cyan" />
            </div>
            <div className="space-y-3">
              {parsedFloorBreakdown.map((fl: any) => (
                <div key={fl.floor} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-semibold text-text-primary">Floor {fl.floor}</span>
                    <span className="font-mono text-accent-cyan">{fl.completion_pct}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-bg-secondary overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#22C55E] via-accent-cyan to-accent-blue transition-all duration-300"
                      style={{ width: `${Math.min(100, fl.completion_pct)}%` }}
                    />
                  </div>
                  <div className="flex gap-3 text-[10px] text-text-muted">
                    <span className="text-[#22C55E]">Match: {fl.matched}</span>
                    <span className="text-[#FACC15]">Minor: {fl.minor}</span>
                    <span className="text-[#EF4444]">Crit: {fl.critical}</span>
                    <span className="text-[#9CA3AF]">Miss: {fl.missing}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="surface-card p-5 space-y-3">
            <h2 className="text-sm font-display font-bold text-text-primary">
              Planned vs. Actual Progress Curve
            </h2>
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 5, right: 5, left: -22, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" vertical={false} />
                  <XAxis dataKey="date" stroke="#94A3B8" fontSize={11} tickLine={false} />
                  <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#162338',
                      borderColor: 'rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      fontSize: '11px',
                    }}
                  />
                  <Area type="monotone" dataKey="Planned" stroke="#9CA3AF" fill="rgba(156,163,175,0.15)" />
                  <Area type="monotone" dataKey="Actual" stroke="#22D3EE" fill="rgba(34,211,238,0.2)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {compareResult && (
            <div className="glass-card p-4 text-xs space-y-2">
              <div className="flex items-center gap-2 font-semibold text-[#22C55E]">
                <CheckCircle2 className="w-4 h-4" />
                <span>Baseline vs. Active Snapshot Delta</span>
              </div>
              <p className="text-text-secondary">
                Progress Delta:{' '}
                <strong className="text-accent-cyan font-mono">+{compareResult.progress_delta_pct}%</strong> ·
                Newly Built Components:{' '}
                <strong className="text-text-primary font-mono">
                  +{compareResult.newly_completed_components}
                </strong>
              </p>
            </div>
          )}

          {summary?.estimated_delay_days > 0 && (
            <div className="p-3.5 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Estimated schedule delay: ~{summary.estimated_delay_days} days behind BIM schedule.</span>
            </div>
          )}

          {etaForecast && (
            <div className="surface-card p-4 text-xs space-y-1.5 border border-accent-cyan/25">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-accent-cyan">Linear Regression Completion Forecast</span>
                <span className="font-mono text-[10px] text-text-muted">
                  +{etaForecast.velocityPerDay}% / day
                </span>
              </div>
              <p className="text-text-secondary">
                Projected 100% Milestone:{' '}
                <strong className="text-text-primary">{etaForecast.etaDate}</strong>
                {etaForecast.daysRemaining > 0 && (
                  <span className="text-text-muted"> (~{etaForecast.daysRemaining}d remaining)</span>
                )}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Progress4DPage;
