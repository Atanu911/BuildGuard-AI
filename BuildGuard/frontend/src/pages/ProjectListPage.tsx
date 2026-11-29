import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Search,
  MapPin,
  Layers,
  ChevronRight,
  Trash2,
  X,
  Building2,
  Pencil,
  Check,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { projectsAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';
import { useThemeStore } from '@/stores/themeStore';
import {
  BuildingElevationSVG,
  getBuildingVisualMeta,
} from '@/components/projects/BuildingCardArt';

export const ProjectListPage: React.FC = () => {
  const { setCurrentProject } = useProjectStore();
  const resolvedTheme = useThemeStore((s) => s.resolved);
  const isLight = resolvedTheme === 'light';

  const [projects, setProjects] = useState<any[]>([]);
  const [editingProjId, setEditingProjId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newClient, setNewClient] = useState('');
  const [newType, setNewType] = useState('Commercial High-Rise');
  const [newFloors, setNewFloors] = useState(25);
  const [creating, setCreating] = useState(false);

  const fetchProjects = async () => {
    try {
      const res = await projectsAPI.list({ search });
      setProjects(res.data || []);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load projects');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, [search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await projectsAPI.create({
        name: newName,
        location: newLocation,
        client_name: newClient,
        building_type: newType,
        num_floors: Number(newFloors),
        construction_stage: 'Superstructure',
      });
      setShowModal(false);
      setNewName('');
      setNewLocation('');
      setNewClient('');
      setCurrentProject(res.data);
      const meta = res.data?.architecture_meta;
      if (meta?.matched_real_building) {
        toast.success(`Matched real landmark "${meta.real_title || res.data.name}" — card photo & 3D twin ready`);
      } else {
        toast.success(`Project "${res.data.name}" created with matching 3D twin & visual card`);
      }
      fetchProjects();
    } catch (err) {
      console.error(err);
      toast.error('Could not create project');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!window.confirm(`Delete project "${name}" and all its associated records?`)) return;
    try {
      await projectsAPI.delete(id);
      toast.success(`Deleted "${name}"`);
      fetchProjects();
    } catch {
      toast.error('Failed to delete project');
    }
  };

  const handleRenameProject = async (id: number) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      toast.error('Project name cannot be empty');
      return;
    }
    try {
      const res = await projectsAPI.update(id, { name: trimmed });
      setProjects((prev) => prev.map((p) => (p.id === id ? res.data : p)));
      setEditingProjId(null);
      toast.success(`Renamed project to "${res.data.name}"`);
    } catch {
      toast.error('Failed to rename project');
    }
  };

  const filteredProjects = useMemo(() => {
    if (stageFilter === 'all') return projects;
    if (stageFilter === 'case-study') {
      return projects.filter((p) => p.id === 2 || (p.name || '').includes('ITC'));
    }
    return projects.filter((p) =>
      (p.construction_stage || '').toLowerCase().includes(stageFilter)
    );
  }, [projects, stageFilter]);

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto pb-8">
      {/* Minimal Header + Search/Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-text-primary tracking-tight">
            Construction Projects
          </h1>
          <p className="text-[13px] text-text-muted mt-0.5">
            Select a building twin to inspect 3D geometry, deviations, and site progress
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-56 sm:w-64">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              className={`w-full pl-10 pr-3.5 py-2 rounded-full text-[13px] focus:outline-none border transition-all duration-200 focus:ring-2 focus:ring-[#38BDF8]/30 ${
                isLight
                  ? 'bg-white/85 border-slate-200/90 text-slate-900 placeholder:text-slate-400 hover:border-slate-300'
                  : 'bg-[#0E1B30]/75 border-white/15 text-white placeholder:text-slate-400 hover:border-white/30'
              }`}
            />
          </div>

          <div
            className={`flex items-center p-1 rounded-full text-[13px] font-medium border ${
              isLight
                ? 'bg-white/85 border-slate-200/90 text-slate-600'
                : 'bg-[#0E1B30]/75 border-white/15 text-slate-300'
            }`}
          >
            {[
              { id: 'all', label: `All (${projects.length})` },
              { id: 'case-study', label: 'Landmark' },
              { id: 'superstructure', label: 'Superstructure' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStageFilter(f.id)}
                className={`px-3.5 py-1 rounded-full transition-all duration-200 hover:scale-[1.03] active:scale-[0.97] ${
                  stageFilter === f.id
                    ? 'bg-gradient-to-br from-[#A3E635] to-[#38BDF8] text-slate-950 font-semibold shadow-sm'
                    : isLight
                    ? 'hover:text-slate-950 hover:bg-slate-900/5'
                    : 'hover:text-white hover:bg-white/10'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="group/new btn-primary rounded-full text-[13px] py-2 px-4.5 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(16,185,129,0.3)] dark:hover:shadow-[0_10px_24px_rgba(163,230,53,0.3)] active:translate-y-0"
          >
            <Plus className="w-4 h-4 transition-transform duration-300 group-hover/new:rotate-90" />
            <span>New Project</span>
          </button>
        </div>
      </div>

      {/* Minimalist Building Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="surface-card h-[268px] p-6 space-y-4">
              <div className="h-5 w-28 rounded-full shimmer" />
              <div className="h-6 w-3/4 rounded-lg shimmer" />
              <div className="h-10 w-full rounded-lg shimmer" />
            </div>
          ))}
        </div>
      ) : filteredProjects.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProjects.map((proj, idx) => {
            const isCaseStudy = proj.id === 2 || (proj.name || '').includes('ITC');
            const devCount = proj.deviation_count ?? 0;
            const visual = getBuildingVisualMeta(proj);

            return (
              <div
                key={proj.id}
                style={{ animationDelay: `${Math.min(idx, 8) * 55}ms` }}
                className="card-rise group relative rounded-[24px] overflow-hidden min-h-[268px] flex flex-col justify-between p-6 border transition-all duration-300 ease-out hover:-translate-y-1.5 bg-white/75 dark:bg-[#0B1628]/80 border-slate-200/90 dark:border-white/15 hover:border-[#38BDF8]/65 shadow-sm hover:shadow-[0_22px_48px_rgba(14,165,233,0.18)] dark:shadow-[0_20px_48px_rgba(0,0,0,0.45)] dark:hover:shadow-[0_24px_56px_rgba(56,189,248,0.22)]"
              >
                {/* Actual Building Architectural Background Photo (Uniform Left-to-Right Clarity) */}
                <img
                  src={visual.imageUrl}
                  alt={proj.name}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                  className="absolute inset-0 w-full h-full object-cover object-center opacity-80 dark:opacity-68 group-hover:opacity-95 dark:group-hover:opacity-82 group-hover:scale-105 transition-all duration-500 ease-out pointer-events-none"
                />

                {/* Uniform Vertical Scrim (keeps left & right building portions equally vivid while preserving crisp text contrast) */}
                <div
                  aria-hidden="true"
                  className={`absolute inset-0 pointer-events-none transition-opacity duration-300 ${
                    isLight
                      ? 'bg-gradient-to-t from-white/78 via-white/32 to-white/20'
                      : 'bg-gradient-to-t from-[#060E1C]/92 via-[#091528]/52 to-[#091528]/25'
                  }`}
                />

                {/* Top Row: Tag + Title + Elevation SVG + Edit/Delete */}
                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div className="space-y-2.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-block px-3 py-1 rounded-full text-[11px] font-semibold backdrop-blur-md border transition-colors ${
                          isLight
                            ? 'bg-white/88 border-slate-300/80 text-slate-800 shadow-xs'
                            : 'bg-[#0B1628]/70 border-white/20 text-slate-100'
                        }`}
                      >
                        {proj.building_type || 'Commercial'}
                      </span>
                      {visual.matchedRealBuilding && (
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold backdrop-blur-md border ${
                            isLight
                              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-900'
                              : 'bg-[#A3E635]/20 border-[#A3E635]/45 text-[#A3E635]'
                          }`}
                          title={visual.realTitle ? `Matched real architecture: ${visual.realTitle}` : 'Real Landmark'}
                        >
                          Real Landmark
                        </span>
                      )}
                    </div>

                    {editingProjId === proj.id ? (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameProject(proj.id);
                            else if (e.key === 'Escape') setEditingProjId(null);
                          }}
                          className="input-field py-1.5 text-sm font-semibold flex-1"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameProject(proj.id)}
                          className="p-1.5 rounded-lg bg-[#A3E635]/20 text-[#A3E635] hover:scale-110 transition-transform"
                          title="Save name"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingProjId(null)}
                          className="p-1.5 rounded-lg bg-white/10 text-text-muted hover:scale-110 transition-transform"
                          title="Cancel"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <h3
                        className={`text-[21px] font-bold tracking-tight leading-snug line-clamp-2 transition-colors ${
                          isLight
                            ? 'text-slate-950 [text-shadow:0_1px_12px_rgba(255,255,255,0.98),0_0_4px_rgba(255,255,255,0.9)]'
                            : 'text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]'
                        }`}
                      >
                        {proj.name}
                      </h3>
                    )}
                  </div>

                  {/* Minimalist Architectural SVG Elevation + Actions */}
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProjId(proj.id);
                          setEditingName(proj.name);
                        }}
                        title="Rename project"
                        className={`p-1.5 rounded-full backdrop-blur-md transition-all duration-200 hover:scale-110 active:scale-95 ${
                          isLight
                            ? 'bg-white/80 text-slate-700 hover:text-slate-950 hover:bg-white shadow-xs'
                            : 'bg-[#0B1628]/60 text-slate-300 hover:text-white hover:bg-[#0B1628]/90'
                        }`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {!isCaseStudy && proj.id !== 1 && (
                        <button
                          type="button"
                          onClick={() => handleDelete(proj.id, proj.name)}
                          title="Delete project"
                          className={`p-1.5 rounded-full backdrop-blur-md transition-all duration-200 hover:scale-110 active:scale-95 ${
                            isLight
                              ? 'bg-white/80 text-slate-700 hover:text-rose-600 hover:bg-rose-50 shadow-xs'
                              : 'bg-[#0B1628]/60 text-slate-300 hover:text-rose-400 hover:bg-rose-500/20'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <BuildingElevationSVG
                      kind={visual.kind}
                      className={`w-[68px] h-[58px] transition-all duration-300 group-hover:scale-110 ${
                        isLight
                          ? 'text-slate-900/70 group-hover:text-emerald-700 drop-shadow-[0_1px_6px_rgba(255,255,255,0.9)]'
                          : 'text-[#38BDF8]/80 group-hover:text-[#A3E635]'
                      }`}
                    />
                  </div>
                </div>

                {/* Middle: Clean 1-Line Metadata Pill */}
                <div
                  className={`relative z-10 mt-5 px-3 py-2 rounded-xl border backdrop-blur-md flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] font-medium ${
                    isLight
                      ? 'bg-white/75 border-white/80 text-slate-900 shadow-xs'
                      : 'bg-[#071121]/55 border-white/12 text-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 truncate max-w-[200px]">
                    <MapPin className={`w-4 h-4 shrink-0 ${isLight ? 'text-emerald-600' : 'text-[#A3E635]'}`} />
                    <span className="truncate">{proj.location || 'Site Location'}</span>
                  </span>
                  <span className="opacity-45">·</span>
                  <span>{visual.heightBadge}</span>
                  <span className="opacity-45">·</span>
                  <span>{proj.bim_count ?? 0} BIM</span>
                </div>

                {/* Bottom Actions */}
                <div className="relative z-10 flex items-center justify-between pt-3.5 mt-2">
                  <div
                    className={`flex items-center gap-2 text-[13px] font-semibold px-2.5 py-1 rounded-full ${
                      isLight
                        ? 'bg-white/75 backdrop-blur-sm text-slate-900'
                        : 'text-white'
                    }`}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        devCount > 5
                          ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]'
                          : isLight
                          ? 'bg-emerald-500'
                          : 'bg-[#A3E635] shadow-[0_0_8px_rgba(163,230,53,0.6)]'
                      }`}
                    />
                    <span>{devCount} Deviations</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      to={`/viewer/${proj.id}`}
                      onClick={() => setCurrentProject(proj)}
                      className={`group/view px-3.5 py-1.5 rounded-full text-[13px] font-semibold transition-all duration-200 inline-flex items-center gap-1.5 hover:scale-105 active:scale-95 ${
                        isLight
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white hover:shadow-[0_6px_18px_rgba(16,185,129,0.35)]'
                          : 'bg-gradient-to-r from-[#D9F99D] to-[#BEF264] text-slate-950 hover:brightness-105 hover:shadow-[0_6px_18px_rgba(163,230,53,0.38)]'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5 transition-transform duration-200 group-hover/view:rotate-12" />
                      <span>3D View</span>
                    </Link>
                    <Link
                      to={`/projects/${proj.id}`}
                      onClick={() => setCurrentProject(proj)}
                      className={`group/details px-3.5 py-1.5 rounded-full text-[13px] font-medium border flex items-center gap-1 transition-all duration-200 hover:scale-105 active:scale-95 ${
                        isLight
                          ? 'bg-white/90 border-slate-300/90 text-slate-800 hover:bg-white hover:border-slate-400 hover:shadow-sm'
                          : 'bg-white/12 border-white/20 text-white hover:bg-white/22 hover:border-white/35'
                      }`}
                    >
                      <span>Details</span>
                      <ChevronRight className="w-4 h-4 transition-transform duration-200 group-hover/details:translate-x-1" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="surface-card p-12 text-center space-y-3">
          <Building2 className="w-10 h-10 text-text-muted mx-auto opacity-50" />
          <p className="text-sm font-semibold text-text-primary">No projects found</p>
          <p className="text-xs text-text-muted">Adjust your search filter or create a new project.</p>
        </div>
      )}

      {/* Create Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md p-6 rounded-3xl glass-card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-text-primary">Create Construction Project</h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">Project Name</label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Apex Horizon Tower B"
                  className="input-field py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">Site Location</label>
                <input
                  required
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="Bengaluru, Karnataka"
                  className="input-field py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">Client Name</label>
                <input
                  required
                  value={newClient}
                  onChange={(e) => setNewClient(e.target.value)}
                  placeholder="Portronics Realty Ltd."
                  className="input-field py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">Building Type</label>
                  <input
                    value={newType}
                    onChange={(e) => setNewType(e.target.value)}
                    className="input-field py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">Floors</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={newFloors}
                    onChange={(e) => setNewFloors(Number(e.target.value))}
                    className="input-field py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl text-xs text-text-muted hover:text-text-primary transition-colors"
                >
                  Cancel
                </button>
                <button type="submit" disabled={creating} className="btn-primary text-xs py-2 px-5 transition-all hover:scale-[1.03] active:scale-[0.97]">
                  {creating ? 'Matching Architecture...' : 'Create Project'}
                </button>
              </div>
              <p className="text-[11px] text-text-muted leading-relaxed">
                Automatically checks if a real-world building matches this name to apply its official image and 3D model, or generates a matched lookalike card &amp; 3D twin.
              </p>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectListPage;
