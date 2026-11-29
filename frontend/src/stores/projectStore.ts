import { create } from 'zustand';
import { projectsAPI } from '@/lib/api';

interface Project {
  id: number;
  name: string;
  description: string;
  location: string;
  client_name: string;
  building_type: string;
  num_floors: number;
  construction_stage: string;
  owner_id: number;
  created_at: string;
  updated_at: string;
  bim_count: number;
  scan_count: number;
  deviation_count: number;
}

interface ProjectState {
  projects: Project[];
  currentProject: Project | null;
  activeProjectId: number;
  isLoading: boolean;
  error: string | null;
  fetchProjects: (search?: string) => Promise<void>;
  fetchProject: (id: number) => Promise<void>;
  setCurrentProject: (project: Project) => void;
  setActiveProjectId: (id: number) => void;
  createProject: (data: any) => Promise<Project>;
  updateProject: (id: number, data: any) => Promise<void>;
  deleteProject: (id: number) => Promise<void>;
}

export const useProjectStore = create<ProjectState>((set) => ({
  projects: [],
  currentProject: null,
  activeProjectId: 2,
  isLoading: false,
  error: null,

  setCurrentProject: (project) => set({ currentProject: project, activeProjectId: project.id }),
  setActiveProjectId: (id) => set({ activeProjectId: id }),

  fetchProjects: async (search) => {
    set({ isLoading: true });
    try {
      const { data } = await projectsAPI.list({ search });
      const preferred =
        data.find((p: Project) => (p.name || '').toLowerCase().includes('itc')) ||
        data[0] ||
        null;
      set((state) => {
        const chosen = state.currentProject || preferred;
        return {
          projects: data,
          currentProject: chosen,
          activeProjectId: chosen ? chosen.id : state.activeProjectId,
          isLoading: false,
        };
      });
    } catch (err: any) {
      set({ error: err.message, isLoading: false });
    }
  },

  fetchProject: async (id) => {
    set({ isLoading: true });
    try {
      const { data } = await projectsAPI.get(id);
      set({ currentProject: data, activeProjectId: data.id, isLoading: false });
    } catch (err: any) {
      set({ error: err.message, isLoading: false });
    }
  },

  createProject: async (projectData) => {
    const { data } = await projectsAPI.create(projectData);
    set((state) => ({ projects: [...state.projects, data] }));
    return data;
  },

  updateProject: async (id, projectData) => {
    const { data } = await projectsAPI.update(id, projectData);
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? data : p)),
      currentProject: state.currentProject?.id === id ? data : state.currentProject,
    }));
  },

  deleteProject: async (id) => {
    await projectsAPI.delete(id);
    set((state) => ({
      projects: state.projects.filter((p) => p.id !== id),
      currentProject: state.currentProject?.id === id ? null : state.currentProject,
    }));
  },
}));
