import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Search,
  MapPin,
  Layers,
  ChevronRight,
  BookOpen,
  Award,
  Trash2,
  X,
  Building2,
  ScanLine,
  Pencil,
  Check,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { projectsAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';

export const ProjectListPage: React.FC = () => {
  const { setCurrentProject } = useProjectStore();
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
      toast.success(`Project "${res.data.name}" created`);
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
      return projects.filter((p) => p.id === 2 || p.name.includes('ITC'));
    }
    return projects.filter((p) =>
      (p.construction_stage || '').toLowerCase().includes(stageFilter)
    );
  }, [projects, stageFilter]);

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.07]">
        <div>
          <h1 className="text-2xl font-display font-bold text-text-primary tracking-tight">
            Active Construction Projects
          </h1>
          <p className="text-xs text-text-muted mt-0.5">
            Manage federated BIM blueprints, terrestrial LiDAR scans, and spatial inspections
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="btn-primary text-xs py-2.5 px-4 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </button>
      </div>

      {/* Featured Architectural Banner */}
      <div className="glass-card p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5 relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-56 h-56 bg-accent-purple/15 rounded-full blur-3xl pointer-events-none" />
        <div className="space-y-2 relative z-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-accent-violet/20 border border-accent-violet/40 text-accent-violet text-[10px] font-bold tracking-wide inline-flex items-center gap-1">
              <Award className="w-3 h-3" />
              PORTFOLIO ARCHITECTURAL BENCHMARK
            </span>
            <span className="text-xs text-accent-cyan font-mono font-semibold">
              133m · 30 Storeys · 1.2M sq. ft.
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-display font-bold text-text-primary">
            ITC Royal Bengal — Architectural Case Study
          </h2>
          <p className="text-xs text-text-secondary max-w-2xl leading-relaxed">
            Designed by Hafeez Contractor & Development Architects. Featuring a 16,400 sq. ft. pillarless Grand Ballroom, deep alluvial foundation pile caps, Seismic Zone IV dual-frame concrete shear core, and LEED Platinum MEP integration.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 relative z-10">
          <Link
            to="/viewer/2"
            className="btn-primary text-xs py-2.5 px-4"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Launch 3D Case Study</span>
          </Link>
          <Link
            to="/projects/2"
            className="btn-ghost text-xs py-2.5 px-4 text-accent-cyan"
          >
            <span>View Audit Record</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Search & Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects by name, location, or type..."
            className="input-field pl-9 py-2 text-xs"
          />
        </div>

        <div className="flex items-center p-1 rounded-xl bg-bg-secondary border border-white/10 text-xs font-semibold self-start sm:self-auto">
          {[
            { id: 'all', label: `All (${projects.length})` },
            { id: 'case-study', label: 'Case Study' },
            { id: 'superstructure', label: 'Superstructure' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStageFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                stageFilter === f.id
                  ? 'bg-accent-cyan/20 text-accent-cyan'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Project Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="surface-card p-6 space-y-4">
              <div className="h-5 w-28 rounded-full shimmer" />
              <div className="h-6 w-3/4 rounded-lg shimmer" />
              <div className="h-10 w-full rounded-lg shimmer" />
              <div className="h-8 w-full rounded-xl shimmer" />
            </div>
          ))}
        </div>
      ) : filteredProjects.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProjects.map((proj) => {
            const isCaseStudy = proj.id === 2 || proj.name.includes('ITC');
            const devCount = proj.deviation_count ?? 0;
            return (
              <div
                key={proj.id}
                className={`surface-card-hover p-6 flex flex-col justify-between group ${
                  isCaseStudy ? 'border-accent-purple/35 shadow-glow-purple' : ''
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-full bg-accent-blue/10 border border-accent-blue/25 text-accent-cyan text-[10px] font-semibold">
                        {proj.building_type || 'Commercial'}
                      </span>
                      {isCaseStudy && (
                        <span className="px-2 py-0.5 rounded-full bg-accent-violet/20 border border-accent-violet/35 text-accent-violet text-[9px] font-bold">
                          CASE STUDY
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProjId(proj.id);
                          setEditingName(proj.name);
                        }}
                        title="Customize / rename project"
                        className="p-1.5 rounded-lg text-text-muted hover:text-accent-cyan hover:bg-accent-cyan/10 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {!isCaseStudy && proj.id !== 1 && (
                        <button
                          type="button"
                          onClick={() => handleDelete(proj.id, proj.name)}
                          title="Delete project"
                          className="p-1.5 rounded-lg text-text-muted hover:text-severity-critical hover:bg-severity-critical/10 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {editingProjId === proj.id ? (
                    <div className="flex items-center gap-1.5 mb-2">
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
                        className="p-1.5 rounded-lg bg-accent-cyan/20 border border-accent-cyan/35 text-accent-cyan"
                        title="Save name"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingProjId(null)}
                        className="p-1.5 rounded-lg bg-bg-secondary border border-white/10 text-text-muted"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <h3 className="text-lg font-display font-bold text-text-primary mb-1.5 group-hover:text-accent-cyan transition-colors">
                      {proj.name}
                    </h3>
                  )}
                  <p className="text-xs text-text-muted line-clamp-2 mb-4 leading-relaxed">
                    {proj.description ||
                      (isCaseStudy
                        ? '133m landmark luxury hotel with 16,400 sq.ft. pillarless ballroom and Seismic Zone IV dual frame core.'
                        : 'Structural post-tensioned construction monitoring and deviation analysis.')}
                  </p>

                  <div className="space-y-2 text-xs text-text-secondary border-t border-white/5 pt-3.5">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-accent-cyan shrink-0" />
                      <span className="truncate">{proj.location || 'Site Coordinates Assigned'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Building2 className="w-3.5 h-3.5 text-accent-blue shrink-0" />
                      <span>
                        {proj.num_floors ?? 0} Floors · {proj.construction_stage || 'Active'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <ScanLine className="w-3.5 h-3.5 text-accent-violet shrink-0" />
                      <span>
                        {proj.bim_count ?? 0} BIM Models · {proj.scan_count ?? 0} LiDAR Scans
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-5 mt-5 border-t border-white/5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        devCount > 5 ? 'bg-severity-warning' : 'bg-severity-success'
                      }`}
                    />
                    <span className="text-xs font-semibold text-text-primary">
                      {devCount} Deviations
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/viewer/${proj.id}`}
                      onClick={() => setCurrentProject(proj)}
                      className="px-3 py-1.5 rounded-xl bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/25 text-accent-cyan text-xs font-semibold transition-colors inline-flex items-center gap-1"
                    >
                      <Layers className="w-3 h-3" />
                      <span>3D View</span>
                    </Link>
                    <Link
                      to={`/projects/${proj.id}`}
                      onClick={() => setCurrentProject(proj)}
                      className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-text-primary text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <span>Details</span>
                      <ChevronRight className="w-3.5 h-3.5" />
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
          <p className="text-xs text-text-muted">Adjust your search filter or create a new construction project.</p>
        </div>
      )}

      {/* Create Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md p-6 rounded-3xl glass-card">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-display font-bold text-text-primary">Create Construction Project</h2>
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
                  className="px-4 py-2 rounded-xl text-xs text-text-muted hover:text-text-primary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={creating} className="btn-primary text-xs py-2 px-5">
                  {creating ? 'Creating...' : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectListPage;
