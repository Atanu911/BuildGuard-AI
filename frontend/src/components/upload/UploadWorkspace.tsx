import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Building,
  LucideIcon,
  FileCheck2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { projectsAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';

interface UploadResultMetric {
  label: string;
  value: (result: any) => string;
  mono?: boolean;
  highlightSuccess?: boolean;
}

interface UploadWorkspaceProps {
  badgeText: string;
  badgeVariant: 'cyan' | 'purple';
  title: string;
  subtitle: string;
  accept: string;
  formats: string[];
  dropzoneHint: string;
  buttonLabel: string;
  successTitle: string;
  pipelineSteps: string[];
  nextLinkLabel: string;
  nextLinkTo: (projectId: number) => string;
  DropIcon: LucideIcon;
  ActionIcon: LucideIcon;
  uploadFn: (
    projectId: number,
    file: File,
    onProgress: (p: number) => void
  ) => Promise<{ data: any }>;
  listFn: (projectId: number) => Promise<{ data: any[] }>;
  resultMetrics: UploadResultMetric[];
}

export const UploadWorkspace: React.FC<UploadWorkspaceProps> = ({
  badgeText,
  badgeVariant,
  title,
  subtitle,
  accept,
  formats,
  dropzoneHint,
  buttonLabel,
  successTitle,
  pipelineSteps,
  nextLinkLabel,
  nextLinkTo,
  DropIcon,
  ActionIcon,
  uploadFn,
  listFn,
  resultMetrics,
}) => {
  const { currentProject, activeProjectId } = useProjectStore();
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(
    currentProject?.id || activeProjectId || 1
  );
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    projectsAPI
      .list()
      .then((res) => {
        setProjects(res.data || []);
        if (currentProject?.id) setSelectedProjectId(currentProject.id);
        else if (res.data?.length > 0 && !selectedProjectId) setSelectedProjectId(res.data[0].id);
      })
      .catch(() => {});
  }, [currentProject?.id]);

  const handleFilePick = (picked: File | null) => {
    setFile(picked);
    setResult(null);
    setError(null);
    setProgress(0);
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError(null);
    setResult(null);
    setProgress(0);
    try {
      const res = await uploadFn(selectedProjectId, file, (p) => setProgress(p));
      setResult(res.data);
      toast.success(`Uploaded ${file.name}`);

      setTimeout(async () => {
        try {
          const listRes = await listFn(selectedProjectId);
          const updated = (listRes.data || []).find((item: any) => item.id === res.data.id);
          if (updated) setResult(updated);
        } catch {}
      }, 1500);
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Upload failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  const badgeStyle =
    badgeVariant === 'purple'
      ? 'bg-accent-purple/15 border-accent-purple/30 text-accent-violet'
      : 'bg-accent-cyan/10 border-accent-cyan/25 text-accent-cyan';

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-in">
      <div className="text-center space-y-2">
        <span className={`inline-block px-3.5 py-1 rounded-full border text-[11px] font-semibold ${badgeStyle}`}>
          {badgeText}
        </span>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary tracking-tight">
          {title}
        </h1>
        <p className="text-sm text-text-muted max-w-xl mx-auto">{subtitle}</p>
      </div>

      {/* Pipeline Preview Strip */}
      <div className="grid grid-cols-3 gap-3">
        {pipelineSteps.map((step, i) => {
          const done = Boolean(result) || (uploading && progress > (i + 1) * 30);
          return (
            <div
              key={step}
              className={`surface-card px-3.5 py-3 flex items-center gap-2.5 text-xs ${
                done ? 'border-severity-success/35' : ''
              }`}
            >
              <span
                className={`w-6 h-6 rounded-lg font-mono text-[11px] font-bold flex items-center justify-center shrink-0 ${
                  done
                    ? 'bg-severity-success/15 text-severity-success'
                    : 'bg-accent-cyan/10 text-accent-cyan'
                }`}
              >
                {i + 1}
              </span>
              <span className="font-medium text-text-secondary truncate">{step}</span>
            </div>
          );
        })}
      </div>

      <div className="glass-card p-6 sm:p-8 space-y-6">
        {/* Target Project Selector */}
        <div>
          <label className="block text-xs font-semibold text-text-secondary mb-1.5">
            Target Construction Project
          </label>
          <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-bg-secondary border border-white/10 rounded-xl focus-within:border-accent-cyan/50 transition-colors">
            <Building className="w-4 h-4 text-accent-cyan shrink-0" />
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(Number(e.target.value))}
              className="w-full bg-transparent text-xs font-medium text-text-primary focus:outline-none cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-bg-card text-text-primary">
                  {p.name} ({p.location || 'Active'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Dropzone */}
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
          className={`blueprint-grid border-2 border-dashed rounded-2xl p-10 flex flex-col items-center justify-center cursor-pointer transition-all text-center ${
            isDragging
              ? 'border-accent-cyan bg-accent-cyan/10 scale-[1.01]'
              : 'border-white/15 hover:border-accent-cyan/50 bg-bg-secondary/50'
          }`}
        >
          <input
            type="file"
            accept={accept}
            onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
            className="hidden"
          />
          <div className="w-14 h-14 rounded-2xl bg-accent-cyan/15 border border-accent-cyan/30 flex items-center justify-center text-accent-cyan mb-3 shadow-glow-cyan">
            <DropIcon className="w-7 h-7" />
          </div>
          <p className="text-sm font-semibold text-text-primary">
            {file ? file.name : dropzoneHint}
          </p>
          <p className="text-xs text-text-muted mt-1">
            {file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB selected` : 'Supports spatial point & CAD geometry up to 10 GB'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-4 text-[11px] font-mono">
            {formats.map((ext) => (
              <span
                key={ext}
                className="px-2.5 py-0.5 rounded-lg bg-bg-card border border-white/10 text-accent-cyan font-semibold"
              >
                {ext}
              </span>
            ))}
          </div>
        </label>

        {file && (
          <div className="p-4 rounded-xl bg-bg-secondary border border-white/10 space-y-3 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileCheck2 className="w-4 h-4 text-accent-cyan shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold text-text-primary truncate">{file.name}</p>
                  <p className="text-[11px] text-text-muted">
                    {(file.size / (1024 * 1024)).toFixed(2)} MB · Ready for ingestion
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleUpload}
                disabled={uploading}
                className="btn-primary text-xs py-2.5 px-5 shrink-0"
              >
                {uploading ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Uploading {progress}%</span>
                  </>
                ) : (
                  <>
                    <ActionIcon className="w-4 h-4" />
                    <span>{buttonLabel}</span>
                  </>
                )}
              </button>
            </div>

            {uploading && (
              <div className="w-full h-1.5 rounded-full bg-bg-navy overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-accent-cyan to-accent-blue transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-severity-critical/10 border border-severity-critical/30 text-severity-critical text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="p-5 rounded-2xl bg-severity-success/10 border border-severity-success/30 space-y-4">
            <div className="flex items-center gap-2 text-severity-success font-semibold text-sm">
              <CheckCircle2 className="w-4 h-4" />
              <span>{successTitle}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              {resultMetrics.map((m) => (
                <div key={m.label}>
                  <span className="text-text-muted">{m.label}</span>
                  <p
                    className={`font-semibold mt-0.5 truncate ${
                      m.mono ? 'font-mono ' : ''
                    }${m.highlightSuccess ? 'text-severity-success capitalize' : 'text-text-primary'}`}
                  >
                    {m.value(result)}
                  </p>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-white/10">
              <Link
                to={nextLinkTo(selectedProjectId)}
                className="text-xs font-semibold text-accent-cyan inline-flex items-center gap-1 hover:underline"
              >
                <span>{nextLinkLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default UploadWorkspace;
