import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ScanSearch,
  Upload,
  Cpu,
  AlertTriangle,
  Download,
  Layers,
  Eye,
  PlusCircle,
  CheckCircle2,
  Pin,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { defectsAPI, projectsAPI } from '@/lib/api';
import { DEFECT_CATEGORIES } from '@/lib/constants';
import { getStatusSpec } from '@/lib/statusColors';
import { useProjectStore } from '@/stores/projectStore';

export const DefectVisionPage: React.FC = () => {
  const { currentProject, activeProjectId } = useProjectStore();

  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(currentProject?.id || activeProjectId || 1);
  const [modelStatus, setModelStatus] = useState<any>(null);
  const [inspections, setInspections] = useState<any[]>([]);
  const [selectedInsp, setSelectedInsp] = useState<any>(null);
  const [showEdges, setShowEdges] = useState(false);

  // Upload form
  const [title, setTitle] = useState('Floor 2 Shear Wall Inspection');
  const [floorNum, setFloorNum] = useState(2);
  const [componentLink, setComponentLink] = useState('COL-L2-B4');
  const [locationLabel, setLocationLabel] = useState('North Elevation Bay');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Engineer Pin Tool state (for marking verified defects when YOLO weights pending training)
  const [pinMode, setPinMode] = useState(false);
  const [pinCategory, setPinCategory] = useState('concrete_crack');
  const [pinNotes, setPinNotes] = useState('');

  // Filters
  const [catFilter, setCatFilter] = useState<string>('');
  const [sevFilter, setSevFilter] = useState<string>('');
  const [floorFilter, setFloorFilter] = useState<string>('');

  const loadInspections = async (pid: number) => {
    try {
      const res = await defectsAPI.list(pid, {
        category: catFilter || undefined,
        severity: sevFilter || undefined,
        floor_number: floorFilter ? Number(floorFilter) : undefined,
      });
      const list = res.data || [];
      setInspections(list);
      if (list.length > 0) {
        setSelectedInsp((prev: any) => list.find((x: any) => x.id === prev?.id) || list[0]);
      } else {
        setSelectedInsp(null);
      }
    } catch {}
  };

  useEffect(() => {
    projectsAPI.list().then((res) => {
      setProjects(res.data || []);
      if (currentProject?.id) setSelectedProjectId(currentProject.id);
      else if (res.data?.length) setSelectedProjectId(res.data[0].id);
    }).catch(() => {});
    defectsAPI.modelStatus().then((res) => setModelStatus(res.data)).catch(() => {});
  }, [currentProject?.id]);

  useEffect(() => {
    if (selectedProjectId) loadInspections(selectedProjectId);
  }, [selectedProjectId, catFilter, sevFilter, floorFilter]);

  const handleExportDefectsCsv = () => {
    const rows = inspections.flatMap((insp) =>
      (insp.defects || []).map((d: any) => ({
        inspection_id: insp.id,
        title: insp.title,
        floor: insp.floor_number,
        component: d.linked_component_id || insp.linked_component_id || 'General',
        category: d.category,
        severity: d.severity,
        confidence: d.confidence ?? 'manual',
        description: (d.description || '').replace(/[\r\n,]+/g, ' '),
      }))
    );
    if (rows.length === 0) {
      toast.error('No defects recorded to export yet');
      return;
    }
    const header = 'InspectionID,Title,Floor,Component,Category,Severity,Confidence,Description';
    const body = rows.map((r) => `${r.inspection_id},"${r.title}",${r.floor},"${r.component}",${r.category},${r.severity},${r.confidence},"${r.description}"`).join('\n');
    const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BuildGuard_Project_${selectedProjectId}_Defects.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} defect records to CSV`);
  };

  const handleUploadPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoFile) {
      toast.error('Please select a construction-site photograph.');
      return;
    }
    setUploading(true);
    try {
      const res = await defectsAPI.upload(selectedProjectId, photoFile, {
        title,
        floor_number: Number(floorNum),
        location_label: locationLabel,
        linked_component_id: componentLink || undefined,
      });
      const created = res.data;
      setSelectedInsp(created);
      setPhotoFile(null);
      toast.success('Photo saved to DefectVision');
      loadInspections(selectedProjectId);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Photo upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleRunYOLODetect = async () => {
    if (!selectedInsp?.id) return;
    setDetecting(true);
    try {
      const res = await defectsAPI.detect(selectedInsp.id);
      if (!res.data.model_ready) {
        toast.error('Surface defect detector offline — check backend configuration.');
      } else {
        toast.success(res.data.message);
      }
      setRefreshTick(Date.now());
      loadInspections(selectedProjectId);
    } catch {
      toast.error('Detection request failed');
    } finally {
      setDetecting(false);
    }
  };

  const handleDeleteInspection = async (inspId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await defectsAPI.deleteInspection(inspId);
      toast.success('Inspection photo deleted');
      if (selectedInsp?.id === inspId) {
        setSelectedInsp(null);
      }
      loadInspections(selectedProjectId);
    } catch {
      toast.error('Could not delete inspection');
    }
  };

  const handleDeleteDefect = async (defectId: number) => {
    try {
      await defectsAPI.deleteAnnotation(defectId);
      toast.success('Defect record removed');
      setRefreshTick(Date.now());
      loadInspections(selectedProjectId);
    } catch {
      toast.error('Could not remove defect');
    }
  };

  const handleImageClickToPin = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (!pinMode || !selectedInsp?.id) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = Math.max(0, Math.min(0.86, (e.clientX - rect.left) / rect.width - 0.06));
    const clickY = Math.max(0, Math.min(0.86, (e.clientY - rect.top) / rect.height - 0.06));

    try {
      await defectsAPI.addAnnotation({
        inspection_id: selectedInsp.id,
        category: pinCategory,
        bbox_x: Number(clickX.toFixed(3)),
        bbox_y: Number(clickY.toFixed(3)),
        bbox_w: 0.14,
        bbox_h: 0.14,
        linked_component_id: selectedInsp.linked_component_id || componentLink,
        description: pinNotes || undefined,
      });
      setPinMode(false);
      setPinNotes('');
      toast.success('Defect pin recorded in database');
      loadInspections(selectedProjectId);
    } catch {
      toast.error('Failed to record defect pin');
    }
  };

  const handleDownloadReport = async () => {
    if (!selectedInsp?.id) return;
    try {
      const res = await defectsAPI.downloadReport(selectedInsp.id);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `DefectVision_Report_${selectedInsp.id}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('DefectVision PDF report downloaded');
    } catch {
      toast.error('Could not download defect report');
    }
  };

  const allDefects = inspections.flatMap((i) => i.defects || []);
  const criticalCount = allDefects.filter((d) => d.severity === 'critical').length;
  const minorCount = allDefects.filter((d) => d.severity === 'warning').length;
  const activeDefects = selectedInsp?.defects || [];

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto">
      {/* Header */}
      <div className="glass-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/30 text-accent-cyan text-[11px] font-bold inline-flex items-center gap-1.5">
              <ScanSearch className="w-3.5 h-3.5" />
              DEFECTVISION · SURFACE DEFECT INTELLIGENCE
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                modelStatus?.model_ready
                  ? 'bg-[#22C55E]/15 border-[#22C55E]/35 text-[#22C55E]'
                  : 'bg-[#FACC15]/15 border-[#FACC15]/35 text-[#FACC15]'
              }`}
            >
              {modelStatus?.yolo_is_custom_defect_model
                ? 'YOLOv8 Custom Defect Weights Ready'
                : modelStatus?.openai_vision_active
                ? 'Surface Defect AI Ready (GPT-4o Vision + OpenCV CV)'
                : modelStatus?.model_ready
                ? 'Surface Defect AI Ready (OpenCV Structural CV)'
                : 'Defect Engine Offline'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary tracking-tight">
            Surface Defect Detection & 3D Component Linking
          </h1>
          <p className="text-xs text-text-secondary mt-1 max-w-2xl">
            Detect concrete cracks, spalling, water leakage stains, visible corrosion, surface damage, and flaking from site photography linked to BIM floors & components.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(Number(e.target.value))}
            className="input-field py-2 text-xs max-w-[220px]"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id} className="bg-bg-card">
                {p.name}
              </option>
            ))}
          </select>
          {selectedInsp && (
            <button type="button" onClick={handleDownloadReport} className="btn-primary text-xs py-2 px-4">
              <Download className="w-3.5 h-3.5" />
              <span>Export Defect PDF</span>
            </button>
          )}
          <button type="button" onClick={handleExportDefectsCsv} className="btn-ghost text-xs py-2 px-3.5">
            <Download className="w-3.5 h-3.5 text-accent-cyan" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Model Readiness Honest Banner */}
      {modelStatus && !modelStatus.model_ready && (
        <div className="p-4 rounded-2xl bg-[#FACC15]/10 border border-[#FACC15]/30 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#FACC15] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#FACC15]">YOLO Model Pipeline Ready · Trained Weights Pending Placement</p>
              <p className="text-text-secondary mt-0.5 leading-relaxed">{modelStatus.integration_note}</p>
            </div>
          </div>
          <span className="font-mono text-[10px] px-2.5 py-1 rounded-lg bg-bg-secondary border border-white/10 text-text-muted shrink-0">
            backend/models/defect_yolo.pt
          </span>
        </div>
      )}

      {/* KPI Row + 6 Category Chips (Inspired by Reference Image 3) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="kpi-card kpi-cyan">
          <span className="text-xs text-text-muted">Site Photos</span>
          <p className="text-3xl font-display font-bold text-accent-cyan">{inspections.length}</p>
        </div>
        <div className="kpi-card kpi-blue">
          <span className="text-xs text-text-muted">Recorded Defects</span>
          <p className="text-3xl font-display font-bold text-text-primary">{allDefects.length}</p>
        </div>
        <div className="kpi-card kpi-critical">
          <span className="text-xs text-text-muted">Critical Defects (Red)</span>
          <p className="text-3xl font-display font-bold text-[#EF4444]">{criticalCount}</p>
        </div>
        <div className="kpi-card kpi-warning">
          <span className="text-xs text-text-muted">Minor Defects (Yellow)</span>
          <p className="text-3xl font-display font-bold text-[#FACC15]">{minorCount}</p>
        </div>
      </div>

      {/* Category Breakdown Filter Pills */}
      <div className="surface-card p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCatFilter('')}
            className={`px-3 py-1 rounded-full border font-semibold transition-colors ${
              catFilter === ''
                ? 'bg-accent-cyan/20 border-accent-cyan/40 text-accent-cyan'
                : 'bg-bg-secondary border-white/10 text-text-muted'
            }`}
          >
            All Categories ({allDefects.length})
          </button>
          {DEFECT_CATEGORIES.map((c) => {
            const cnt = allDefects.filter((d) => d.category === c.id).length;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCatFilter(c.id)}
                className={`px-3 py-1 rounded-full border font-medium transition-colors ${
                  catFilter === c.id
                    ? 'bg-accent-cyan/20 border-accent-cyan/40 text-accent-cyan'
                    : 'bg-bg-secondary border-white/10 text-text-secondary'
                }`}
              >
                {c.label}: {cnt}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={floorFilter}
            onChange={(e) => setFloorFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-bg-secondary border border-white/10 text-xs text-text-primary"
          >
            <option value="">All Floors</option>
            {[1, 2, 3, 4, 5, 6].map((f) => (
              <option key={f} value={String(f)}>
                Floor {f}
              </option>
            ))}
          </select>

          <select
            value={sevFilter}
            onChange={(e) => setSevFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-bg-secondary border border-white/10 text-xs text-text-primary"
          >
            <option value="">All Severities</option>
            <option value="critical">Critical (Red)</option>
            <option value="warning">Minor (Yellow)</option>
          </select>
        </div>
      </div>

      {/* Main Split Workspace: Left Photo Upload + Right Interactive Annotated Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upload & Photo List */}
        <div className="lg:col-span-4 space-y-5">
          <form onSubmit={handleUploadPhoto} className="surface-card p-5 space-y-3.5 text-xs">
            <h2 className="text-sm font-display font-bold text-text-primary">Upload Site Photograph</h2>
            <div>
              <label className="block font-semibold text-text-secondary mb-1">Inspection Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-text-secondary mb-1">Floor #</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={floorNum}
                  onChange={(e) => setFloorNum(Number(e.target.value))}
                  className="input-field py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-semibold text-text-secondary mb-1">3D Component ID</label>
                <input
                  type="text"
                  value={componentLink}
                  onChange={(e) => setComponentLink(e.target.value)}
                  placeholder="COL-L2-B4"
                  className="input-field py-2 text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-text-secondary mb-1">Site Location</label>
              <input
                type="text"
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                className="input-field py-2 text-xs"
              />
            </div>
            <label className="border-2 border-dashed border-white/15 hover:border-accent-cyan/50 rounded-xl p-5 flex flex-col items-center justify-center text-center cursor-pointer bg-bg-secondary/50">
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              <Upload className="w-5 h-5 text-accent-cyan mb-1.5" />
              <span className="font-semibold text-text-primary truncate max-w-full">
                {photoFile ? photoFile.name : 'Choose concrete/facade photo'}
              </span>
            </label>
            <button type="submit" disabled={uploading} className="btn-primary w-full py-2.5 text-xs">
              {uploading ? 'Uploading...' : 'Upload Inspection Photo'}
            </button>
          </form>

          <div className="surface-card p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Uploaded Inspections ({inspections.length})
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {inspections.map((insp) => (
                <div
                  key={insp.id}
                  onClick={() => setSelectedInsp(insp)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedInsp(insp);
                  }}
                  className={`w-full text-left p-3 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    selectedInsp?.id === insp.id
                      ? 'bg-accent-cyan/10 border-accent-cyan/40'
                      : 'bg-bg-secondary border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-text-primary truncate">{insp.title}</p>
                    <p className="text-[10px] text-text-muted">
                      Floor {insp.floor_number} · {insp.linked_component_id || 'General'} · {insp.defect_count} defects
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/5 text-accent-cyan">
                      #{insp.id}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteInspection(insp.id, e)}
                      title="Delete inspection"
                      className="p-1 rounded-lg hover:bg-[#EF4444]/15 text-text-muted hover:text-[#EF4444] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {inspections.length === 0 && (
                <p className="text-xs text-text-muted py-4 text-center">No photos uploaded yet.</p>
              )}
            </div>
          </div>
        </div>

        {/* Right: Annotated Photo Canvas + Defect List (Reference Image 3 style) */}
        <div className="lg:col-span-8 surface-card p-5 space-y-4">
          {selectedInsp ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div>
                  <h2 className="text-base font-display font-bold text-text-primary">
                    {selectedInsp.title}
                  </h2>
                  <p className="text-xs text-text-muted">
                    Floor {selectedInsp.floor_number} · {selectedInsp.location_label || 'Site View'}
                    {selectedInsp.linked_component_id && ` · Linked 3D Component: ${selectedInsp.linked_component_id}`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEdges((v) => !v)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 ${
                      showEdges
                        ? 'bg-accent-cyan/15 border-accent-cyan/40 text-accent-cyan'
                        : 'bg-bg-secondary border-white/10 text-text-secondary'
                    }`}
                    title="OpenCV Structural Edge Diagnostic Filter (Non-AI)"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{showEdges ? 'Raw Photo' : 'Edge Filter'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPinMode((p) => !p)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 ${
                      pinMode
                        ? 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]'
                        : 'bg-bg-secondary border-white/10 text-text-secondary'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" />
                    <span>{pinMode ? 'Click Photo to Pin' : 'Manual Pin'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRunYOLODetect}
                    disabled={detecting}
                    className="btn-primary text-xs py-1.5 px-3.5"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>{detecting ? 'Scanning Surface...' : 'Run Defect AI Scan'}</span>
                  </button>
                </div>
              </div>

              {pinMode && (
                <div className="p-3 rounded-xl bg-[#22C55E]/10 border border-[#22C55E]/30 flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-semibold text-[#22C55E]">Engineer Pin Mode Active:</span>
                  <select
                    value={pinCategory}
                    onChange={(e) => setPinCategory(e.target.value)}
                    className="px-2.5 py-1 rounded-lg bg-bg-secondary border border-white/10 text-text-primary"
                  >
                    {DEFECT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={pinNotes}
                    onChange={(e) => setPinNotes(e.target.value)}
                    placeholder="Optional defect observation note..."
                    className="flex-1 px-2.5 py-1 rounded-lg bg-bg-secondary border border-white/10 text-text-primary min-w-[160px]"
                  />
                  <span className="text-[11px] text-text-muted">Click anywhere on the image below</span>
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                {/* Annotated Photo Viewport */}
                <div className="xl:col-span-7 flex items-center justify-center rounded-2xl overflow-hidden border border-white/10 bg-[#0B1220] p-1">
                  <div
                    onClick={handleImageClickToPin}
                    className={`relative inline-block max-w-full ${
                      pinMode ? 'cursor-crosshair ring-2 ring-[#22C55E]/60 rounded-xl' : ''
                    }`}
                  >
                    <img
                      src={
                        showEdges
                          ? `${defectsAPI.edgePreviewUrl(selectedInsp.id)}?ts=${refreshTick}`
                          : `${defectsAPI.imageUrl(selectedInsp.id, false)}&ts=${refreshTick}`
                      }
                      alt={selectedInsp.title}
                      className="block w-auto max-w-full max-h-[380px] object-contain select-none rounded-xl"
                    />
                    {showEdges && (
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#0B1220]/90 border border-accent-cyan/40 text-accent-cyan text-[10px] font-semibold">
                        OpenCV Canny Diagnostic Filter
                      </span>
                    )}
                    {/* Normalized Bounding Box & Numbered Marker Overlays aligned directly over image */}
                    {activeDefects.map((d: any, idx: number) => {
                      const spec = getStatusSpec(d.severity);
                      return (
                        <div
                          key={d.id}
                          style={{
                            left: `${d.bbox_x * 100}%`,
                            top: `${d.bbox_y * 100}%`,
                            width: `${d.bbox_w * 100}%`,
                            height: `${d.bbox_h * 100}%`,
                            borderColor: spec.hex,
                          }}
                          className="absolute border-2 rounded-md pointer-events-none"
                        >
                          <span
                            style={{ backgroundColor: spec.hex }}
                            className="absolute -top-3 -left-2 w-5 h-5 rounded-full text-[#0B1220] text-[10px] font-bold flex items-center justify-center shadow"
                          >
                            {idx + 1}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Detected Defects List Panel */}
                <div className="xl:col-span-5 space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  <div className="flex items-center justify-between text-xs pb-1 border-b border-white/10">
                    <span className="font-semibold text-text-primary">Defects ({activeDefects.length})</span>
                    {selectedInsp.linked_component_id && (
                      <Link
                        to={`/viewer/${selectedProjectId}?floor=${selectedInsp.floor_number}&component=${encodeURIComponent(
                          selectedInsp.linked_component_id
                        )}`}
                        className="text-accent-cyan font-semibold inline-flex items-center gap-1 hover:underline"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>View in 3D</span>
                      </Link>
                    )}
                  </div>

                  {activeDefects.length > 0 ? (
                    activeDefects.map((d: any, idx: number) => {
                      const spec = getStatusSpec(d.severity);
                      const label = DEFECT_CATEGORIES.find((c) => c.id === d.category)?.label || d.category;
                      const srcLabel =
                        d.source === 'openai_vision'
                          ? 'GPT-4o Vision'
                          : d.source === 'yolo_model'
                          ? 'YOLOv8'
                          : d.source === 'opencv_structural_cv'
                          ? 'OpenCV CV'
                          : 'Engineer Pin';
                      return (
                        <div
                          key={d.id}
                          className="p-3 rounded-xl bg-bg-secondary border border-white/10 space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 font-semibold text-text-primary min-w-0">
                              <span
                                style={{ backgroundColor: spec.hex }}
                                className="w-5 h-5 rounded-full text-[#0B1220] text-[10px] font-bold flex items-center justify-center shrink-0"
                              >
                                {idx + 1}
                              </span>
                              <span className="truncate">{label}</span>
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-mono text-[10px]" style={{ color: spec.hex }}>
                                {d.confidence !== null && d.confidence !== undefined
                                  ? `${(d.confidence * 100).toFixed(0)}% · ${srcLabel}`
                                  : srcLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteDefect(d.id)}
                                title="Remove defect"
                                className="p-1 rounded hover:bg-[#EF4444]/15 text-text-muted hover:text-[#EF4444] transition-colors"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                          <p className="text-[11px] text-text-muted leading-relaxed">{d.description}</p>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-6 text-center text-xs text-text-muted space-y-2">
                      <CheckCircle2 className="w-7 h-7 mx-auto text-text-muted opacity-50" />
                      <p>
                        No defects logged for this photo yet. Click <strong>Run Defect AI Scan</strong> to analyze with GPT-4o Vision + OpenCV CV, or use{' '}
                        <strong>Manual Pin</strong> to log verified observations.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="py-24 text-center space-y-3 text-xs text-text-muted">
              <PlusCircle className="w-10 h-10 mx-auto text-accent-cyan opacity-60" />
              <p className="text-sm font-semibold text-text-primary">Upload a Construction Site Photo</p>
              <p className="max-w-md mx-auto">
                Upload photographs of concrete columns, slabs, beams, or facade walls to run DefectVision surface inspection and link anomalies to the 3D BIM model.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DefectVisionPage;
