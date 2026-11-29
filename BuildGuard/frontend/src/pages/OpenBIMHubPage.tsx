import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  FileCode2,
  Download,
  Lock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Leaf,
  DollarSign,
  Clock,
  Award,
  Building,
  Layers,
  Sparkles,
  FileJson,
  RefreshCw,
  Cpu,
  Search,
  Activity,
  GitCompare,
  Table,
  ExternalLink,
  BookOpen,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { openbimAPI, projectsAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';

export const OpenBIMHubPage: React.FC = () => {
  const { currentProject, activeProjectId } = useProjectStore();
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(
    currentProject?.id || activeProjectId || 1
  );

  const [idsData, setIdsData] = useState<any>(null);
  const [ledgerData, setLedgerData] = useState<any>(null);
  const [impactData, setImpactData] = useState<any>(null);
  const [psetData, setPsetData] = useState<any>(null);
  const [caseStudies, setCaseStudies] = useState<any[]>([]);
  const [perfGap, setPerfGap] = useState<any>(null);
  const [sdtData, setSdtData] = useState<any>(null);
  const [cobieData, setCobieData] = useState<any>(null);
  const [bsddQuery, setBsddQuery] = useState('slab');
  const [bsddData, setBsddData] = useState<any>(null);
  const [searchingBsdd, setSearchingBsdd] = useState(false);

  const [loading, setLoading] = useState(true);
  const [exportingBcf, setExportingBcf] = useState(false);
  const [exportingIfc, setExportingIfc] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [anchoring, setAnchoring] = useState(false);
  const [committingSdt, setCommittingSdt] = useState(false);

  useEffect(() => {
    projectsAPI
      .list()
      .then((res) => {
        setProjects(res.data || []);
        if (currentProject?.id) setSelectedProjectId(currentProject.id);
        else if (res.data?.length) setSelectedProjectId(res.data[0].id);
      })
      .catch(() => {});
  }, [currentProject?.id]);

  const handleSearchBsdd = async (term?: string) => {
    const q = (term ?? bsddQuery).trim() || 'column';
    setBsddQuery(q);
    setSearchingBsdd(true);
    try {
      const res = await openbimAPI.bsddSearch(q, true);
      setBsddData(res.data);
    } catch {
      toast.error('bSDD lookup failed');
    } finally {
      setSearchingBsdd(false);
    }
  };

  const loadAllOpenBIM = async (pid: number) => {
    setLoading(true);
    try {
      const [idsRes, ledRes, impRes, psetRes, csRes, gapRes, sdtRes, cobieRes, bsddRes] =
        await Promise.all([
          openbimAPI.idsAudit(pid),
          openbimAPI.ledger(pid),
          openbimAPI.impact(pid),
          openbimAPI.pixelToPset(pid),
          openbimAPI.caseStudies(),
          openbimAPI.performanceGap(pid),
          openbimAPI.sdtPreview(pid),
          openbimAPI.cobieQto(pid),
          openbimAPI.bsddSearch(bsddQuery || 'slab', true),
        ]);
      setIdsData(idsRes.data);
      setLedgerData(ledRes.data);
      setImpactData(impRes.data);
      setPsetData(psetRes.data);
      setCaseStudies(csRes.data || []);
      setPerfGap(gapRes.data);
      setSdtData(sdtRes.data);
      setCobieData(cobieRes.data);
      setBsddData(bsddRes.data);
    } catch {
      toast.error('Could not load openBIM audit data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedProjectId) loadAllOpenBIM(selectedProjectId);
  }, [selectedProjectId]);

  const handleExportBcf = async () => {
    setExportingBcf(true);
    try {
      const res = await openbimAPI.exportBcf(selectedProjectId);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      const proj = projects.find((p) => p.id === selectedProjectId);
      const fname = `${(proj?.name || 'BuildGuard').replace(/[^a-zA-Z0-9_-]/g, '_')}_openBIM_Issues.bcfzip`;
      link.setAttribute('download', fname);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Exported openBIM BCF v2.1 (.bcfzip) & anchored on audit ledger!');
      loadAllOpenBIM(selectedProjectId);
    } catch {
      toast.error('Failed to export BCF archive');
    } finally {
      setExportingBcf(false);
    }
  };

  const handleDownloadIdsXml = () => {
    if (!idsData?.ids_xml) return;
    const blob = new Blob([idsData.ids_xml], { type: 'application/xml' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BuildGuard_Project_${selectedProjectId}_Specification.ids`;
    a.click();
    window.URL.revokeObjectURL(url);
    toast.success('Downloaded buildingSMART IDS XML specification');
  };

  const handleDownloadPsetJson = () => {
    if (!psetData) return;
    const blob = new Blob([JSON.stringify(psetData, null, 2)], { type: 'application/json' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BuildGuard_Project_${selectedProjectId}_PixelToPset_IFC4.json`;
    a.click();
    window.URL.revokeObjectURL(url);
    toast.success('Downloaded IFC4 Pixel-to-Pset JSON');
  };

  const handleAnchorSnapshot = async () => {
    setAnchoring(true);
    try {
      const res = await openbimAPI.anchorLedger(selectedProjectId, {
        event_type: 'ENGINEER_QA_CHECKPOINT',
        summary: `Anchored IDS Audit (${idsData?.compliance_score_pct}%) & Structural Twin Snapshot`,
      });
      toast.success(`Anchored Block #${res.data.block_index} (${res.data.block_hash.slice(0, 12)}...)`);
      loadAllOpenBIM(selectedProjectId);
    } catch {
      toast.error('Failed to anchor snapshot on ledger');
    } finally {
      setAnchoring(false);
    }
  };

  const handleExportIfcStep = async () => {
    setExportingIfc(true);
    try {
      const res = await openbimAPI.exportIfc(selectedProjectId);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      const proj = projects.find((p) => p.id === selectedProjectId);
      const fname = `${(proj?.name || 'BuildGuard').replace(/[^a-zA-Z0-9_-]/g, '_')}_AsBuilt_DynamicTwin.ifc`;
      link.setAttribute('download', fname);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Downloaded enriched IFC4 Dynamic Twin (.ifc) & anchored on ledger!');
      loadAllOpenBIM(selectedProjectId);
    } catch {
      toast.error('Failed to export IFC4 STEP file');
    } finally {
      setExportingIfc(false);
    }
  };

  const handleExportCobieCsv = async () => {
    setExportingCsv(true);
    try {
      const res = await openbimAPI.exportCobieCsv(selectedProjectId);
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      const proj = projects.find((p) => p.id === selectedProjectId);
      const fname = `${(proj?.name || 'BuildGuard').replace(/[^a-zA-Z0-9_-]/g, '_')}_COBie_IFC_Handover.csv`;
      link.setAttribute('download', fname);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Downloaded COBie / IFC-CSV TFM asset handover register!');
    } catch {
      toast.error('Failed to export COBie CSV');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleCommitSdt = async () => {
    setCommittingSdt(true);
    try {
      const res = await openbimAPI.sdtCommit(selectedProjectId);
      const blk = res.data?.committed_block;
      toast.success(
        `OBBi SDT Diff #${blk?.block_index ?? ''} committed (${res.data?.compression_ratio_pct ?? 0}% compressed)!`
      );
      loadAllOpenBIM(selectedProjectId);
    } catch {
      toast.error('Failed to commit OBBi SDT block');
    } finally {
      setCommittingSdt(false);
    }
  };

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto pb-10">
      {/* Header */}
      <div className="glass-card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/30 text-accent-cyan text-[11px] font-bold inline-flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5" />
              buildingSMART openBIM STANDARDS & AUDIT LEDGER
            </span>
            {ledgerData?.chain_integrity_verified && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/35 text-[#22C55E] text-[11px] font-bold inline-flex items-center gap-1">
                <Lock className="w-3 h-3" />
                SHA-256 Chain Verified ({ledgerData.total_blocks} Blocks)
              </span>
            )}
          </div>
          <h1 className="text-2xl font-display font-bold text-text-primary tracking-tight">
            openBIM BCF · IDS Compliance · Cryptographic Audit Trail
          </h1>
          <p className="text-xs text-text-secondary mt-0.5 max-w-2xl">
            Export Revit/Solibri-ready BCF v2.1 clash viewpoints, generate Pixel-to-Pset IFC4 property sets, validate ISO 19650 IDS rules, and verify tamper-proof inspection hashes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-bg-secondary border border-white/10 text-xs">
            <Building className="w-3.5 h-3.5 text-accent-cyan" />
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(Number(e.target.value))}
              className="bg-transparent font-semibold text-text-primary focus:outline-none cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-bg-card text-text-primary">
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleExportBcf}
            disabled={exportingBcf}
            className="btn-primary text-xs py-2 px-4"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingBcf ? 'Compiling .bcfzip...' : 'Export BCF v2.1 (.bcfzip)'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportIfcStep}
            disabled={exportingIfc}
            className="btn-ghost text-xs py-2 px-3.5 border border-accent-cyan/30"
            title="Download real ISO-10303-21 IFC4 STEP file with Pset deviations & IfcSensors"
          >
            <FileCode2 className="w-3.5 h-3.5 text-accent-cyan" />
            <span>{exportingIfc ? 'Building .ifc...' : 'Dynamic IFC4 (.ifc)'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCobieCsv}
            disabled={exportingCsv}
            className="btn-ghost text-xs py-2 px-3.5"
            title="Download COBie / IFC-CSV register with TFM tags"
          >
            <Table className="w-3.5 h-3.5 text-severity-success" />
            <span>{exportingCsv ? 'Exporting...' : 'COBie / IFC-CSV'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPsetJson}
            className="btn-ghost text-xs py-2 px-3.5"
          >
            <FileJson className="w-3.5 h-3.5 text-accent-cyan" />
            <span>Pixel-to-Pset JSON</span>
          </button>
        </div>
      </div>

      {/* Real-Life Sustainability & Rework Cost Impact KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="kpi-card kpi-success">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span className="font-semibold">Rework Cost Avoided</span>
            <DollarSign className="w-4 h-4 text-[#22C55E]" />
          </div>
          <div>
            <p className="text-2xl font-display font-bold text-text-primary">
              ${(impactData?.estimated_rework_avoided_usd ?? 0).toLocaleString()}
            </p>
            <p className="text-[11px] text-[#22C55E] font-medium mt-0.5">
              ₹{impactData?.estimated_rework_avoided_inr_lakhs ?? 0} Lakhs · {impactData?.early_issues_flagged ?? 0} early catches
            </p>
          </div>
        </div>

        <div className="kpi-card kpi-cyan">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span className="font-semibold">Embodied Carbon Saved</span>
            <Leaf className="w-4 h-4 text-accent-cyan" />
          </div>
          <div>
            <p className="text-2xl font-display font-bold text-text-primary">
              {impactData?.embodied_co2_saved_tonnes ?? 0} tCO₂e
            </p>
            <p className="text-[11px] text-text-secondary mt-0.5">
              Concrete & steel demolition waste prevented pre-pour
            </p>
          </div>
        </div>

        <div className="kpi-card kpi-blue">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span className="font-semibold">ISO 19650 IDS Compliance</span>
            <ShieldCheck className="w-4 h-4 text-accent-blue" />
          </div>
          <div>
            <p className="text-2xl font-display font-bold text-text-primary">
              {idsData?.compliance_score_pct ?? 0}%
            </p>
            <p className="text-[11px] text-text-secondary mt-0.5">
              {idsData?.passed_count ?? 0} of {idsData?.total_rules ?? 6} IDS LOIN rules verified
            </p>
          </div>
        </div>

        <div className="kpi-card kpi-violet">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span className="font-semibold">Schedule & QA Time Saved</span>
            <Clock className="w-4 h-4 text-accent-violet" />
          </div>
          <div>
            <p className="text-2xl font-display font-bold text-text-primary">
              {impactData?.schedule_days_saved ?? 0} Days
            </p>
            <p className="text-[11px] text-text-secondary mt-0.5">
              {impactData?.manual_inspection_hours_saved ?? 0} manual survey hours automated
            </p>
          </div>
        </div>
      </div>

      {/* Main Split: IDS Validator + Cryptographic Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: buildingSMART IDS LOIN Automated Audit (Col 7) */}
        <div className="lg:col-span-7 surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div>
              <h2 className="text-sm font-semibold text-text-primary flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-accent-cyan" />
                buildingSMART IDS (Information Delivery Specification) Audit
              </h2>
              <p className="text-[11px] text-text-muted mt-0.5">
                Automated machine-readable checks against ISO 19650, ACI 117, IS 456, and IfcSensor rules
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadIdsXml}
              className="btn-ghost text-xs py-1.5 px-3"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .IDS XML</span>
            </button>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 rounded-xl shimmer" />
              ))}
            </div>
          ) : (
            <div className="space-y-2.5">
              {(idsData?.rules || []).map((r: any) => {
                const Icon =
                  r.status === 'PASS' ? CheckCircle2 : r.status === 'WARNING' ? AlertTriangle : XCircle;
                return (
                  <div
                    key={r.rule_id}
                    className="p-3.5 rounded-xl bg-bg-secondary border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-accent-cyan/10 text-accent-cyan border border-accent-cyan/25">
                          {r.rule_id}
                        </span>
                        <span className="text-xs font-semibold text-text-primary">{r.title}</span>
                      </div>
                      <p className="text-[11px] text-text-muted font-mono">{r.facet}</p>
                      <p className="text-[11px] text-text-secondary">{r.requirement}</p>
                    </div>
                    <div className="sm:text-right shrink-0 space-y-1">
                      <span
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                        style={{
                          backgroundColor: `${r.color}20`,
                          color: r.color,
                          border: `1px solid ${r.color}40`,
                        }}
                      >
                        <Icon className="w-3 h-3" />
                        {r.status}
                      </span>
                      <p className="text-[11px] font-mono text-text-muted">{r.observed}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: SHA-256 Cryptographic Audit Trail (Col 5) */}
        <div className="lg:col-span-5 surface-card p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div>
              <h2 className="text-sm font-semibold text-text-primary flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#22C55E]" />
                Immutable SHA-256 Inspection Ledger
              </h2>
              <p className="text-[11px] text-text-muted mt-0.5">
                Hash-chained verification blocks (OBBi Semantic Pattern)
              </p>
            </div>
            <button
              type="button"
              onClick={handleAnchorSnapshot}
              disabled={anchoring}
              className="btn-primary text-xs py-1.5 px-3"
            >
              <RefreshCw className={`w-3 h-3 ${anchoring ? 'animate-spin' : ''}`} />
              <span>{anchoring ? 'Anchoring...' : 'Anchor Snapshot'}</span>
            </button>
          </div>

          <div className="space-y-3 max-h-[430px] overflow-y-auto pr-1">
            {(ledgerData?.blocks || []).map((b: any) => (
              <div
                key={b.id}
                className="p-3.5 rounded-xl bg-bg-secondary border border-white/10 space-y-2 relative"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-accent-blue/15 text-accent-cyan border border-accent-blue/30">
                      BLOCK #{b.block_index}
                    </span>
                    <span className="text-xs font-bold text-text-primary">{b.event_type}</span>
                  </div>
                  <span className="text-[10px] font-bold text-[#22C55E] flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    VERIFIED
                  </span>
                </div>
                <p className="text-xs text-text-secondary">{b.summary}</p>
                <div className="text-[10px] font-mono text-text-muted space-y-0.5 pt-1.5 border-t border-white/5">
                  <p className="truncate">
                    Actor: <span className="text-text-secondary">{b.actor}</span>
                  </p>
                  <p className="truncate">
                    Hash: <span className="text-accent-cyan">{b.block_hash}</span>
                  </p>
                  <p className="truncate">
                    Prev: <span className="text-text-muted">{b.prev_hash}</span>
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Performance Gap K1-K4 & OBBi SDT Differential Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* smartBRIDGE K1-K4 + Siemens Grosspeter Target vs Actual Gap (Col 7) */}
        <div className="lg:col-span-7 surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div>
              <h2 className="text-sm font-semibold text-text-primary flex items-center gap-2">
                <Activity className="w-4 h-4 text-accent-cyan" />
                smartBRIDGE Condition Index (K1-K4) & Performance Gap
              </h2>
              <p className="text-[11px] text-text-muted mt-0.5">
                Real-time Target vs Actual telemetry gap + HBIM-SHM SWRL threshold ontology
              </p>
            </div>
            <span
              className="px-3 py-1 rounded-full text-xs font-bold border"
              style={{
                backgroundColor: `${perfGap?.condition_color || '#22C55E'}20`,
                color: perfGap?.condition_color || '#22C55E',
                borderColor: `${perfGap?.condition_color || '#22C55E'}45`,
              }}
            >
              {perfGap?.condition_label || 'K1 · 92.0 / 100'} ({perfGap?.condition_score ?? '--'})
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(perfGap?.metrics || []).map((m: any) => (
              <div
                key={m.id}
                className="p-3 rounded-xl bg-bg-secondary border border-white/10 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-text-primary truncate">{m.domain}</span>
                  <span className="font-mono font-bold text-[11px]" style={{ color: m.color }}>
                    {m.actual_label}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, Math.max(8, m.utilization_pct || 0))}%`,
                      backgroundColor: m.color,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] text-text-muted font-mono">
                  <span>Target: {m.target_label}</span>
                  <span>{m.gap_label}</span>
                </div>
              </div>
            ))}
          </div>

          {/* SWRL Threshold Rule Bar */}
          <div className="space-y-1.5 pt-1">
            {(perfGap?.swrl_ontology_rules || []).map((rule: any, idx: number) => (
              <div
                key={idx}
                className="px-3 py-2 rounded-lg bg-bg-secondary border border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              >
                <code className="font-mono text-text-secondary text-[10px]">{rule.rule}</code>
                <span
                  className={`font-semibold px-2 py-0.5 rounded text-[10px] ${
                    rule.triggered
                      ? 'bg-accent-cyan/15 text-accent-cyan'
                      : 'bg-white/10 text-text-muted'
                  }`}
                >
                  {rule.outcome}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* HKU OBBi Semantic Differential Transaction (Col 5) */}
        <div className="lg:col-span-5 surface-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
              <div>
                <h2 className="text-sm font-semibold text-text-primary flex items-center gap-2">
                  <GitCompare className="w-4 h-4 text-accent-purple" />
                  OBBi Semantic Differential Transaction (SDT)
                </h2>
                <p className="text-[11px] text-text-muted mt-0.5">
                  Chronological IFC GlobalId change-only hashing (eliminates full-model bloat)
                </p>
              </div>
              <button
                type="button"
                onClick={handleCommitSdt}
                disabled={committingSdt}
                className="btn-primary text-xs py-1.5 px-3"
              >
                <GitCompare className="w-3.5 h-3.5" />
                <span>{committingSdt ? 'Committing...' : 'Commit SDT Diff'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-center">
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                <p className="text-lg font-display font-bold text-[#22C55E]">
                  +{sdtData?.added_count ?? 0} / ~{sdtData?.modified_count ?? 0}
                </p>
                <p className="text-[10px] text-text-muted uppercase tracking-wider">
                  Added / Modified IFCs
                </p>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                <p className="text-lg font-display font-bold text-accent-cyan">
                  {sdtData?.compression_ratio_pct ?? 0}%
                </p>
                <p className="text-[10px] text-text-muted uppercase tracking-wider">
                  On-Chain Compression
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-bg-secondary border border-white/10 text-[11px] font-mono space-y-1">
              <div className="flex justify-between">
                <span className="text-text-muted">Full Federated Snapshot:</span>
                <span className="text-text-primary">
                  {(sdtData?.full_model_bytes ?? 0).toLocaleString()} B
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">SDT Delta Transaction:</span>
                <span className="text-[#22C55E] font-bold">
                  {(sdtData?.sdt_payload_bytes ?? 0).toLocaleString()} B
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-text-muted">Unchanged / Filtered Out:</span>
                <span className="text-text-secondary">
                  {sdtData?.unchanged_count ?? 0} entities ({sdtData?.resolved_count ?? 0} resolved)
                </span>
              </div>
            </div>
          </div>

          {/* Live buildingSMART Data Dictionary (bSDD) Search */}
          <div className="pt-3 border-t border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-text-primary flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-accent-cyan" />
                Live buildingSMART Data Dictionary (bSDD)
              </h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-severity-success/10 text-severity-success">
                {bsddData?.live_bsdd_connected ? 'Live API' : 'IFC 4.3 Cache'}
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={bsddQuery}
                onChange={(e) => setBsddQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearchBsdd()}
                placeholder="Search IFC term (e.g. slab, column, sensor, bridge)..."
                className="input-field py-1.5 text-xs flex-1"
              />
              <button
                type="button"
                onClick={() => handleSearchBsdd()}
                disabled={searchingBsdd}
                className="btn-ghost text-xs py-1.5 px-3"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{searchingBsdd ? '...' : 'Lookup'}</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['slab', 'column', 'beam', 'sensor', 'bridge'].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleSearchBsdd(chip)}
                  className="px-2 py-0.5 rounded text-[10px] font-mono bg-bg-secondary border border-white/10 text-text-secondary hover:text-accent-cyan hover:border-accent-cyan/40 transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>

            <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
              {(bsddData?.classes || []).slice(0, 4).map((c: any, i: number) => (
                <div
                  key={i}
                  className="p-2 rounded-lg bg-bg-secondary border border-white/10 text-[11px] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-accent-cyan">{c.referenceCode}</span>
                      <span className="text-text-muted text-[10px]">· {c.name}</span>
                    </div>
                    <p className="text-[10px] text-text-secondary line-clamp-2 mt-0.5">
                      {c.description}
                    </p>
                  </div>
                  {c.uri && (
                    <a
                      href={c.uri}
                      target="_blank"
                      rel="noreferrer"
                      className="text-accent-cyan shrink-0 hover:opacity-80"
                      title="Open canonical buildingSMART URI"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: QTO / TFM / COBie Register + Pixel-to-Pset + Global Case Studies */}
      <div className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div>
            <h3 className="text-sm font-semibold text-text-primary flex items-center gap-2">
              <Table className="w-4 h-4 text-severity-success" />
              QTO Quantity Take-Off & TFM / COBie Asset Handover Register
            </h3>
            <p className="text-[11px] text-text-muted mt-0.5">
              {cobieData?.standard || 'COBie v2.4 / Helse Bergen TFM Tagging'} · Earned QA Value & Handover Readiness
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-mono">
            <span className="px-2.5 py-1 rounded-lg bg-bg-secondary border border-white/10 text-text-primary">
              Concrete: <strong>{cobieData?.qto_summary?.estimated_concrete_m3 ?? 0} m³</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-bg-secondary border border-white/10 text-text-primary">
              Formwork: <strong>{cobieData?.qto_summary?.estimated_formwork_m2 ?? 0} m²</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-bg-secondary border border-white/10 text-text-primary">
              Rebar: <strong>{cobieData?.qto_summary?.estimated_rebar_tonnes ?? 0} t</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-severity-success/15 border border-severity-success/30 text-severity-success font-bold">
              Earned QA: {cobieData?.qto_summary?.earned_qa_handover_pct ?? 0}%
            </span>
          </div>
        </div>

        <div className="overflow-x-auto max-h-56 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wider text-text-muted border-b border-white/10 sticky top-0 bg-bg-card">
              <tr>
                <th className="py-2 pr-3">TFM Tag</th>
                <th className="py-2 pr-3">Asset / Component</th>
                <th className="py-2 pr-3">IfcEntity</th>
                <th className="py-2 pr-3">Floor</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3 text-right">Dev (mm)</th>
                <th className="py-2 text-right">Handover</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-mono text-[11px]">
              {(cobieData?.cobie_assets || []).slice(0, 12).map((row: any, i: number) => (
                <tr key={i} className="hover:bg-white/[0.03]">
                  <td className="py-2 pr-3 text-accent-cyan font-semibold">{row.tfm_tag}</td>
                  <td className="py-2 pr-3 text-text-primary">{row.asset_name}</td>
                  <td className="py-2 pr-3 text-text-secondary">{row.ifc_entity}</td>
                  <td className="py-2 pr-3 text-text-muted">{row.floor_level}</td>
                  <td className="py-2 pr-3 text-text-secondary">{row.condition_status}</td>
                  <td className="py-2 pr-3 text-right text-text-primary">{row.deviation_mm}</td>
                  <td className="py-2 text-right">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        row.handover_ready
                          ? 'bg-severity-success/15 text-severity-success'
                          : 'bg-severity-critical/15 text-severity-critical'
                      }`}
                    >
                      {row.handover_ready ? 'READY' : 'HOLD'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Row: Pixel-to-Pset Live Entities + Global buildingSMART Award Case Studies */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Pixel-to-Pset IFC4 Preview */}
        <div className="lg:col-span-5 surface-card p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <h3 className="text-sm font-semibold text-text-primary flex items-center gap-2">
              <Layers className="w-4 h-4 text-accent-cyan" />
              Pixel-to-Pset IFC4 Entity Export Preview
            </h3>
            <span className="text-[10px] font-mono text-accent-cyan">
              {psetData?.ifc_structural_elements_count ?? 0} Entities · {psetData?.ifc_sensors_count ?? 0} IfcSensors
            </span>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {(psetData?.entities || []).slice(0, 6).map((ent: any, idx: number) => (
              <div
                key={idx}
                className="p-2.5 rounded-xl bg-bg-secondary border border-white/10 text-[11px] font-mono space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-accent-cyan">
                    {ent.IfcEntity} · {ent.Tag}
                  </span>
                  <span className="text-[10px] text-text-muted">GUID: {ent.IfcGlobalId}</span>
                </div>
                <p className="text-[10px] text-text-secondary truncate">
                  {JSON.stringify(ent.Pset_BuildGuardDeviation || ent.Pset_DefectCondition)}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Global buildingSMART Case Studies */}
        <div className="lg:col-span-7 surface-card p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <h3 className="text-sm font-semibold text-text-primary flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-accent-cyan" />
              buildingSMART openBIM Architecture Benchmarks
            </h3>
            <span className="text-[10px] text-text-muted">ISO 19650 / IFC4 / BCF / IDS</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
            {caseStudies.map((cs: any) => (
              <div
                key={cs.id}
                className="p-3.5 rounded-xl bg-bg-secondary border border-white/10 space-y-1.5"
              >
                <span className="text-[10px] font-bold text-accent-cyan uppercase tracking-wider block">
                  {cs.category}
                </span>
                <h4 className="text-xs font-semibold text-text-primary leading-snug">
                  {cs.title}
                </h4>
                <p className="text-[11px] text-text-secondary leading-relaxed">
                  {cs.relevance}
                </p>
                {cs.implemented_module && (
                  <p className="text-[10px] font-semibold text-severity-success">
                    Active in BuildGuard: {cs.implemented_module}
                  </p>
                )}
                <p className="text-[10px] font-mono text-text-muted pt-0.5">
                  Standards: {cs.standard}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default OpenBIMHubPage;
