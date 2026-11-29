import React, { useEffect, useState } from 'react';
import {
  FileCheck2,
  Download,
  FileText,
  CheckCircle2,
  Building,
  FileSpreadsheet,
  FileJson,
  FileCode2,
  Award,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { reportsAPI, projectsAPI, openbimAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';

const REPORT_FORMATS = [
  {
    id: 'pdf',
    title: 'Executive Audit PDF',
    desc: 'Formal QA document with KPI tables, tolerances & sign-off checklist',
    icon: FileText,
    badge: 'Recommended',
  },
  {
    id: 'csv',
    title: 'Raw Measurements CSV',
    desc: 'Spreadsheet-ready export of coordinates, mm offsets & component GUIDs',
    icon: FileSpreadsheet,
    badge: 'Excel / BI',
  },
  {
    id: 'json',
    title: 'Spatial Telemetry JSON',
    desc: 'Machine-readable schema for BIM ERP pipelines and external webhooks',
    icon: FileJson,
    badge: 'API Payload',
  },
] as const;

export const ReportsPage: React.FC = () => {
  const { currentProject } = useProjectStore();
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(currentProject?.id || 1);
  const [reports, setReports] = useState<any[]>([]);
  const [generating, setGenerating] = useState(false);
  const [format, setFormat] = useState('pdf');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const fetchProjectsList = async () => {
      try {
        const res = await projectsAPI.list();
        setProjects(res.data || []);
        if (currentProject?.id) {
          setSelectedProjectId(currentProject.id);
        } else if (res.data?.length > 0) {
          setSelectedProjectId(res.data[0].id);
        }
      } catch (err) {
        console.error(err);
      }
    };
    fetchProjectsList();
  }, [currentProject?.id]);

  const fetchReports = async (projId: number) => {
    try {
      const res = await reportsAPI.list(projId);
      setReports(res.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (selectedProjectId) {
      fetchReports(selectedProjectId);
    }
  }, [selectedProjectId]);

  const handleGenerate = async () => {
    setGenerating(true);
    setSuccessMsg(null);
    try {
      const res = await reportsAPI.generate(selectedProjectId, format);
      const msg = `Successfully compiled ${format.toUpperCase()} inspection report: ${res.data.filename}`;
      setSuccessMsg(msg);
      toast.success(`${format.toUpperCase()} report generated`);
      fetchReports(selectedProjectId);
      setTimeout(() => setSuccessMsg(null), 5000);
    } catch (err) {
      console.error(err);
      toast.error('Failed to generate inspection report');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = async (reportId: number, filename: string) => {
    try {
      const res = await reportsAPI.download(reportId);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Downloading ${filename}`);
    } catch (err) {
      console.error(err);
      toast.error('Could not download report file');
    }
  };

  const handleExportBcf = async () => {
    try {
      const res = await openbimAPI.exportBcf(selectedProjectId);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      const proj = projects.find((p) => p.id === selectedProjectId);
      link.setAttribute(
        'download',
        `${(proj?.name || 'BuildGuard').replace(/[^a-zA-Z0-9_-]/g, '_')}_openBIM_Issues.bcfzip`
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Downloaded BCF v2.1 archive for Revit / Solibri / BIMcollab');
    } catch {
      toast.error('Failed to export BCF archive');
    }
  };

  const activeProject = projects.find((p) => p.id === selectedProjectId) || projects[0];

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.07]">
        <div>
          <h1 className="text-2xl font-display font-bold text-text-primary tracking-tight">
            Automated Inspection Reports
          </h1>
          <p className="text-xs text-text-muted mt-0.5">
            Formal engineering audit documentation with component-level measurements
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 px-3.5 py-2 bg-bg-card border border-white/10 rounded-xl">
            <Building className="w-3.5 h-3.5 text-accent-cyan" />
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(Number(e.target.value))}
              className="bg-transparent text-xs font-medium text-text-primary focus:outline-none cursor-pointer"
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
            onClick={handleGenerate}
            disabled={generating}
            className="btn-primary text-xs py-2.5 px-5"
          >
            {generating ? (
              <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <FileCheck2 className="w-4 h-4" />
            )}
            <span>{generating ? 'Generating Document...' : `Compile ${format.toUpperCase()} Report`}</span>
          </button>
        </div>
      </div>

      {/* Format Selection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {REPORT_FORMATS.map((item) => {
          const Icon = item.icon;
          const selected = format === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setFormat(item.id)}
              className={`text-left p-5 rounded-2xl transition-all border ${
                selected
                  ? 'glass-card border-accent-cyan/40 shadow-glow-cyan'
                  : 'surface-card-hover'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    selected
                      ? 'bg-gradient-to-tr from-accent-cyan to-accent-blue text-white'
                      : 'bg-accent-cyan/10 text-accent-cyan'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                    selected
                      ? 'bg-accent-cyan/15 text-accent-cyan border-accent-cyan/30'
                      : 'bg-white/5 text-text-muted border-white/10'
                  }`}
                >
                  {item.badge}
                </span>
              </div>
              <h3 className="text-sm font-display font-bold text-text-primary">{item.title}</h3>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">{item.desc}</p>
            </button>
          );
        })}
      </div>

      {/* buildingSMART openBIM Direct Exports */}
      <div className="surface-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent-cyan/15 border border-accent-cyan/30 text-accent-cyan flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-display font-bold text-text-primary">
              buildingSMART openBIM Interoperability Packages
            </h3>
            <p className="text-xs text-text-muted mt-0.5">
              Export native BCF v2.1 clash viewpoints (.bcfzip) for Revit/Solibri or verify SHA-256 audit hashes & IDS rules.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportBcf}
            className="btn-primary text-xs py-2 px-4"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export BCF v2.1 (.bcfzip)</span>
          </button>
          <Link to="/openbim-hub" className="btn-ghost text-xs py-2 px-4">
            <FileCode2 className="w-3.5 h-3.5 text-accent-cyan" />
            <span>IDS Audit & SHA-256 Ledger</span>
          </Link>
        </div>
      </div>

      {successMsg && (
        <div className="p-4 rounded-2xl bg-severity-success/10 border border-severity-success/30 text-xs text-severity-success flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Reports List */}
      <div className="surface-card p-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-base font-display font-bold text-text-primary">
              Inspection Archives · {activeProject?.name || 'Selected Project'}
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              Verified compliance records stored on BuildGuard server
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-bg-secondary border border-white/10 text-xs font-semibold text-text-secondary">
            {reports.length} Reports
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/5 text-text-muted uppercase text-[10px] tracking-wider">
                <th className="pb-3">Document Title</th>
                <th className="pb-3">Format</th>
                <th className="pb-3">File Size</th>
                <th className="pb-3">Generated Timestamp</th>
                <th className="pb-3">Status</th>
                <th className="pb-3 text-right">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {reports.length > 0 ? (
                reports.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.025] transition-colors">
                    <td className="py-4 pr-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-accent-blue/15 text-accent-cyan flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="font-semibold text-text-primary">{r.filename}</p>
                          <p className="text-[11px] text-text-muted">{activeProject?.name || 'Audit QA Record'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 pr-3">
                      <span className="px-2 py-0.5 rounded-md bg-accent-cyan/10 border border-accent-cyan/20 font-mono font-bold text-accent-cyan uppercase text-[11px]">
                        {r.report_type}
                      </span>
                    </td>
                    <td className="py-4 pr-3 font-mono text-text-secondary">{(r.file_size / 1024).toFixed(1)} KB</td>
                    <td className="py-4 pr-3 text-text-muted">{new Date(r.generated_at).toLocaleString()}</td>
                    <td className="py-4 pr-3">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-severity-success/10 text-severity-success border border-severity-success/30">
                        Ready
                      </span>
                    </td>
                    <td className="py-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDownload(r.id, r.filename)}
                        className="px-3.5 py-1.5 rounded-xl bg-accent-cyan/10 hover:bg-accent-cyan/20 border border-accent-cyan/25 text-accent-cyan text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-text-muted">
                    No inspection reports generated yet for this project. Choose a format above and click Compile Report.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default ReportsPage;
