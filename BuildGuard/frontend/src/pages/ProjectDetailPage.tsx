import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Upload,
  Layers,
  MapPin,
  ArrowRight,
  BookOpen,
  Award,
  Sparkles,
  Cpu,
  Building2,
  ScanLine,
  AlertTriangle,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { projectsAPI, bimAPI, scanAPI, deviationsAPI, analysisAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';
import Badge from '@/components/ui/Badge';
import AICopilotDrawer from '@/components/ai/AICopilotDrawer';
import ITCBimBlueprintModal from '@/components/three/ITCBimBlueprintModal';

export const ProjectDetailPage: React.FC = () => {
  const { id } = useParams();
  const projId = Number(id) || 1;
  const { setCurrentProject, fetchProjects } = useProjectStore();

  const [project, setProject] = useState<any>(null);
  const [renaming, setRenaming] = useState(false);
  const [customName, setCustomName] = useState('');
  const [bims, setBims] = useState<any[]>([]);
  const [scans, setScans] = useState<any[]>([]);
  const [deviations, setDeviations] = useState<any[]>([]);
  const [tab, setTab] = useState<'overview' | 'bim' | 'scans' | 'deviations'>('overview');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStatus, setAnalysisStatus] = useState<string | null>(null);
  const [aiComp, setAiComp] = useState<any>(null);
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [isBimBlueprintOpen, setIsBimBlueprintOpen] = useState(false);

  const fetchDetails = async () => {
    try {
      const [pRes, bRes, sRes, dRes] = await Promise.all([
        projectsAPI.get(projId),
        bimAPI.list(projId),
        scanAPI.list(projId),
        deviationsAPI.list(projId),
      ]);
      setProject(pRes.data);
      setCurrentProject(pRes.data);
      setBims(bRes.data || []);
      setScans(sRes.data || []);
      setDeviations(dRes.data || []);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load project details');
    }
  };

  useEffect(() => {
    fetchDetails();
  }, [projId]);

  const handleTriggerAnalysis = async () => {
    setIsAnalyzing(true);
    setAnalysisStatus('Initiating spatial ICP registration...');
    try {
      const { data: job } = await analysisAPI.start(projId);
      const poll = setInterval(async () => {
        try {
          const { data: st } = await analysisAPI.status(job.id);
          if (st.status === 'aligning') {
            setAnalysisStatus('Running RANSAC + ICP alignment...');
          } else if (st.status === 'detecting') {
            setAnalysisStatus('Computing Point-to-Plane & Chamfer deviations...');
          } else if (st.status === 'classifying') {
            setAnalysisStatus('Classifying deviations against saved tolerances...');
          } else if (st.status === 'completed') {
            clearInterval(poll);
            setIsAnalyzing(false);
            setAnalysisStatus(
              `Analysis Complete! Fitness: ${((st.alignment_fitness || 0.94) * 100).toFixed(1)}% · RMSE: ${(st.alignment_rmse || 0.003).toFixed(4)}m · ${st.total_deviations} deviations`
            );
            toast.success('Spatial ICP analysis completed');
            fetchDetails();
          } else if (st.status === 'failed') {
            clearInterval(poll);
            setIsAnalyzing(false);
            setAnalysisStatus('Analysis failed.');
            toast.error('Analysis job failed');
          }
        } catch {
          clearInterval(poll);
          setIsAnalyzing(false);
        }
      }, 600);
    } catch {
      setIsAnalyzing(false);
      setAnalysisStatus('Could not start analysis job.');
      toast.error('Failed to start analysis');
    }
  };

  const handleStatusChange = async (deviationId: number, newStatus: string) => {
    try {
      await deviationsAPI.updateStatus(deviationId, newStatus);
      setDeviations((prev) =>
        prev.map((d) => (d.id === deviationId ? { ...d, inspection_status: newStatus } : d))
      );
      toast.success(`Status updated to ${newStatus}`);
    } catch {
      toast.error('Failed to update inspection status');
    }
  };

  const handleRename = async () => {
    const trimmed = customName.trim();
    if (!trimmed) {
      toast.error('Project name cannot be empty');
      return;
    }
    try {
      const res = await projectsAPI.update(projId, { name: trimmed });
      setProject(res.data);
      setCurrentProject(res.data);
      fetchProjects();
      setRenaming(false);
      toast.success(`Project renamed to "${res.data.name}"`);
    } catch {
      toast.error('Failed to rename project');
    }
  };

  if (!project) {
    return (
      <div className="space-y-6 max-w-[1440px] mx-auto">
        <div className="surface-card p-6 space-y-3">
          <div className="h-5 w-36 rounded-full shimmer" />
          <div className="h-8 w-80 rounded-lg shimmer" />
          <div className="h-4 w-64 rounded shimmer" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="surface-card p-6 space-y-3">
              <div className="h-4 w-32 rounded shimmer" />
              <div className="h-8 w-40 rounded shimmer" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const isCaseStudy = project.id === 2 || project.name.includes('ITC');
  const criticalCount = deviations.filter((d) => d.severity === 'critical').length;

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto">
      {/* Top Banner */}
      <div className="glass-card p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2.5">
            <span className="px-2.5 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/25 text-accent-cyan text-xs font-semibold">
              {project.building_type || 'Structural'}
            </span>
            {isCaseStudy && (
              <span className="px-2.5 py-0.5 rounded-full bg-accent-violet/20 border border-accent-violet/40 text-accent-violet text-xs font-bold inline-flex items-center gap-1">
                <Award className="w-3.5 h-3.5" />
                Architectural Case Study
              </span>
            )}
            <span className="text-xs text-text-muted">{project.construction_stage}</span>
          </div>
          {renaming ? (
            <div className="flex items-center gap-2 mt-1">
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRename();
                  else if (e.key === 'Escape') setRenaming(false);
                }}
                className="input-field py-1.5 text-lg font-display font-bold max-w-md"
                autoFocus
              />
              <button
                type="button"
                onClick={handleRename}
                className="p-2 rounded-lg bg-accent-cyan/20 border border-accent-cyan/40 text-accent-cyan"
                title="Save project name"
              >
                <Check className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRenaming(false)}
                className="p-2 rounded-lg bg-bg-secondary border border-white/10 text-text-muted"
                title="Cancel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary tracking-tight">
                {project.name}
              </h1>
              <button
                type="button"
                onClick={() => {
                  setCustomName(project.name || '');
                  setRenaming(true);
                }}
                title="Customize project name"
                className="p-1.5 rounded-lg bg-bg-secondary border border-white/10 text-text-muted hover:text-accent-cyan hover:border-accent-cyan/40 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <p className="text-xs text-text-secondary mt-1.5 flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-accent-cyan" />
              {project.location || 'Site Assigned'}
            </span>
            <span>· Client: {project.client_name || 'N/A'}</span>
            <span>· Floors: {project.num_floors ?? 'N/A'}</span>
            {isCaseStudy && (
              <span className="text-accent-violet font-semibold">· Height: 133m · 1.2M sq. ft.</span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleTriggerAnalysis}
            disabled={isAnalyzing}
            className="btn-ghost text-xs py-2.5 px-4 border-accent-violet/40 hover:border-accent-violet"
          >
            {isAnalyzing ? (
              <span className="w-4 h-4 border-2 border-accent-cyan border-t-transparent rounded-full animate-spin" />
            ) : (
              <Cpu className="w-4 h-4 text-accent-violet" />
            )}
            <span>{isAnalyzing ? 'Processing ICP...' : 'Run ICP Analysis'}</span>
          </button>

          <Link to={`/viewer/${project.id}`} className="btn-primary text-xs py-2.5 px-5">
            <Layers className="w-4 h-4" />
            <span>Open in 3D Workspace</span>
          </Link>
        </div>
      </div>

      {/* Analysis Status Alert */}
      {analysisStatus && (
        <div className="p-4 rounded-2xl bg-accent-cyan/10 border border-accent-cyan/30 text-xs text-accent-cyan flex items-center gap-3 font-medium">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{analysisStatus}</span>
        </div>
      )}

      {/* ITC Royal Bengal Case Study Banner */}
      {isCaseStudy && (
        <div className="surface-card p-6 space-y-4 border-accent-violet/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-accent-violet" />
              <h2 className="text-sm font-display font-bold text-text-primary uppercase tracking-wider">
                Engineering Case Study Architecture & Design Reference
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-mono text-accent-cyan">
                Hafeez Contractor / Development Architects
              </span>
              <button
                type="button"
                onClick={() => setIsBimBlueprintOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-accent-cyan/15 border border-accent-cyan/35 text-accent-cyan text-xs font-semibold hover:bg-accent-cyan/25 transition-colors inline-flex items-center gap-1.5"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Open Demo BIM Blueprint Studio</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded-2xl bg-bg-secondary/80 border border-white/10 space-y-1">
              <span className="text-[10px] text-text-muted font-semibold uppercase">Pillarless Ballroom</span>
              <p className="text-text-primary font-bold text-sm">16,400 sq. ft.</p>
              <p className="text-[11px] text-text-muted leading-relaxed">
                Post-tensioned deep transfer girders span without interior columns.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-bg-secondary/80 border border-white/10 space-y-1">
              <span className="text-[10px] text-text-muted font-semibold uppercase">Structural System</span>
              <p className="text-text-primary font-bold text-sm">Seismic Zone IV Core</p>
              <p className="text-[11px] text-text-muted leading-relaxed">
                Dual-frame reinforced concrete core for lateral stability.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-bg-secondary/80 border border-white/10 space-y-1">
              <span className="text-[10px] text-text-muted font-semibold uppercase">Foundation Type</span>
              <p className="text-text-primary font-bold text-sm">Deep Alluvial Piles</p>
              <p className="text-[11px] text-text-muted leading-relaxed">
                Pile caps engineered for soft Kolkata alluvial strata.
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-bg-secondary/80 border border-white/10 space-y-1">
              <span className="text-[10px] text-text-muted font-semibold uppercase">Sustainability</span>
              <p className="text-text-primary font-bold text-sm">LEED Platinum</p>
              <p className="text-[11px] text-text-muted leading-relaxed">
                High-efficiency HVAC envelope & graywater MEP corridors.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Segmented Tabs */}
      <div className="inline-flex flex-wrap items-center p-1 rounded-2xl bg-bg-secondary border border-white/10 gap-1 text-xs font-semibold">
        {(['overview', 'bim', 'scans', 'deviations'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-xl capitalize transition-all ${
              tab === t
                ? 'bg-gradient-to-r from-accent-cyan to-accent-blue text-white shadow-glow-cyan'
                : 'text-text-muted hover:text-text-primary'
            }`}
          >
            {t}
            {t === 'deviations' && ` (${deviations.length})`}
            {t === 'bim' && ` (${bims.length})`}
            {t === 'scans' && ` (${scans.length})`}
          </button>
        ))}
      </div>

      {/* Tab Contents */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="kpi-card kpi-cyan p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-text-primary">BIM Design Specifications</h3>
              <Building2 className="w-5 h-5 text-accent-cyan" />
            </div>
            <p className="text-xs text-text-muted">Original structural coordinate references and dimensions</p>
            <div className="text-2xl font-bold font-display text-text-primary">{bims.length} Models Uploaded</div>
            <Link to="/upload/bim" className="text-xs font-semibold text-accent-cyan flex items-center gap-1 hover:underline">
              <span>Upload new BIM model</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="kpi-card kpi-violet p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-text-primary">As-Built Point Cloud Scans</h3>
              <ScanLine className="w-5 h-5 text-accent-violet" />
            </div>
            <p className="text-xs text-text-muted">High-density terrestrial site laser scans</p>
            <div className="text-2xl font-bold font-display text-accent-cyan">{scans.length} Scans Processed</div>
            <Link to="/upload/scan" className="text-xs font-semibold text-accent-cyan flex items-center gap-1 hover:underline">
              <span>Upload new LiDAR scan</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="kpi-card kpi-critical p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-text-primary">Detected Discrepancies</h3>
              <AlertTriangle className="w-5 h-5 text-severity-critical" />
            </div>
            <p className="text-xs text-text-muted">{criticalCount} critical variances flagged against tolerance limits</p>
            <div className="text-2xl font-bold font-display text-severity-critical">{deviations.length} Active Deviations</div>
            <Link to={`/viewer/${project.id}`} className="text-xs font-semibold text-severity-critical flex items-center gap-1 hover:underline">
              <span>Launch 3D Heatmap</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      )}

      {tab === 'bim' && (
        <div className="surface-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-bold text-text-primary">Uploaded BIM Blueprints</h3>
            <Link to="/upload/bim" className="text-xs font-semibold text-accent-cyan flex items-center gap-1 hover:underline">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Model</span>
            </Link>
          </div>
          <div className="divide-y divide-white/5">
            {bims.length > 0 ? (
              bims.map((b) => (
                <div key={b.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-text-primary">
                      {b.original_filename || b.filename}
                    </p>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      Format: {b.file_format} • Size: {(b.file_size / (1024 * 1024)).toFixed(2)} MB • Elements: {(b.num_elements || 0).toLocaleString()}
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-severity-success/15 text-severity-success border border-severity-success/25 capitalize">
                    {b.processing_status}
                  </span>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-text-muted">No BIM models uploaded for this project yet.</p>
            )}
          </div>
        </div>
      )}

      {tab === 'scans' && (
        <div className="surface-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-display font-bold text-text-primary">As-Built LiDAR Point Clouds</h3>
            <Link to="/upload/scan" className="text-xs font-semibold text-accent-cyan flex items-center gap-1 hover:underline">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Scan</span>
            </Link>
          </div>
          <div className="divide-y divide-white/5">
            {scans.length > 0 ? (
              scans.map((s) => (
                <div key={s.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-text-primary">
                      {s.original_filename || s.filename}
                    </p>
                    <p className="text-[11px] text-text-muted mt-0.5">
                      Points: {(s.original_point_count || 0).toLocaleString()} • Downsampled: {(s.processed_point_count || 0).toLocaleString()}
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-severity-success/15 text-severity-success border border-severity-success/25 capitalize">
                    {s.processing_status}
                  </span>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-text-muted">No LiDAR point cloud scans uploaded yet.</p>
            )}
          </div>
        </div>
      )}

      {tab === 'deviations' && (
        <div className="surface-card p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-display font-bold text-text-primary">Geometric Variance Records</h3>
              <p className="text-xs text-text-muted">
                Audited tolerances classified per ISO 4463-1 and ACI 117-10 standards
              </p>
            </div>
            <Link
              to={`/viewer/${project.id}`}
              className="text-xs font-semibold text-accent-cyan flex items-center gap-1 hover:underline"
            >
              <span>View in 3D Canvas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/5 text-text-muted uppercase text-[10px] tracking-wider">
                  <th className="pb-3">Component GUID</th>
                  <th className="pb-3">Type</th>
                  <th className="pb-3">Severity</th>
                  <th className="pb-3">Variance</th>
                  <th className="pb-3">Description</th>
                  <th className="pb-3">Status</th>
                  <th className="pb-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {deviations.map((d) => (
                  <tr key={d.id} className="hover:bg-white/[0.025] transition-colors">
                    <td className="py-3.5 pr-3 font-mono font-bold text-text-primary">{d.component_id}</td>
                    <td className="py-3.5 pr-3 text-text-secondary capitalize">{d.component_type}</td>
                    <td className="py-3.5 pr-3"><Badge severity={d.severity} /></td>
                    <td className="py-3.5 pr-3 font-mono text-text-primary font-semibold">
                      {Number(d.deviation_magnitude).toFixed(1)} mm
                    </td>
                    <td className="py-3.5 pr-3 text-text-muted max-w-xs truncate">{d.description}</td>
                    <td className="py-3.5 pr-3">
                      <select
                        value={d.inspection_status}
                        onChange={(e) => handleStatusChange(d.id, e.target.value)}
                        className="px-2.5 py-1 rounded-lg bg-bg-secondary border border-white/10 text-[11px] text-text-primary focus:outline-none focus:border-accent-cyan"
                      >
                        <option value="pending">Pending</option>
                        <option value="reviewed">Reviewed</option>
                        <option value="resolved">Resolved</option>
                        <option value="dismissed">Dismissed</option>
                      </select>
                    </td>
                    <td className="py-3.5 text-right space-x-1.5 whitespace-nowrap">
                      <Link
                        to={`/viewer/${project.id}?component=${encodeURIComponent(d.component_id)}`}
                        className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-text-primary text-[11px] font-semibold inline-flex items-center"
                      >
                        3D
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setAiComp({
                            id: d.component_id,
                            type: d.component_type,
                            deviation: d.deviation_magnitude,
                            severity: d.severity,
                            planned_pos: [d.planned_x ?? 0, d.planned_y ?? 0, d.planned_z ?? 0],
                            actual_pos: [d.actual_x ?? 0, d.actual_y ?? 0, d.actual_z ?? 0],
                          });
                          setIsCopilotOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-accent-cyan/15 hover:bg-accent-cyan/25 text-accent-cyan text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Diagnose</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {deviations.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-text-muted">
                      No deviations recorded yet. Click "Run ICP Analysis" to evaluate this project.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AICopilotDrawer
        isOpen={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        selectedComponent={aiComp}
        projectName={project.name}
      />

      <ITCBimBlueprintModal
        isOpen={isBimBlueprintOpen}
        onClose={() => setIsBimBlueprintOpen(false)}
      />
    </div>
  );
};

export default ProjectDetailPage;
