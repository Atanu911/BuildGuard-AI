import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  UrbanScanState,
  UrbanSite,
  OccupancyData,
  AIAssessment,
  WeatherData,
  FloorLayout,
  ExitMarker,
  EvacuationResult,
  AgentPosition,
  ViewerToolState,
  BasemapStyle,
  SelectionMode,
  TacticalTool,
  BuildingFootprint,
  LatLng,
} from '../types/urban.types';

const DEFAULT_TOOLS: ViewerToolState = {
  mode: 'xray',
  slabs: false,
  edges: true,
  grid: true,
  labels: true,
  parcel: true,
  basements: false,
  floorFilter: 'all',
  floorHeightM: 3,
  measure: false,
  people: false,
  heatmap: false,
  interior: false,
  plan: false,
  explode: false,
  features: false,
  sunStudy: false,
  sunHour: 12,
  tacticalTool: null,
  evacuating: false,
};

interface UrbanScanActions {
  // Site management
  setSites: (sites: UrbanSite[]) => void;
  addSite: (site: UrbanSite) => void;
  updateSite: (id: string, patch: Partial<UrbanSite>) => void;
  deleteSite: (id: string) => void;
  setActiveSite: (id: string | null) => void;

  // Map
  setSelectionMode: (mode: SelectionMode) => void;
  setBasemap: (b: BasemapStyle) => void;
  setPendingFootprint: (fp: BuildingFootprint | null, latlng: LatLng | null) => void;

  // Viewer tools
  setTool: <K extends keyof ViewerToolState>(key: K, value: ViewerToolState[K]) => void;
  toggleTool: (key: keyof ViewerToolState) => void;
  resetTools: () => void;

  // Analysis data
  setOccupancy: (d: OccupancyData | null) => void;
  setAssessment: (a: AIAssessment | null) => void;
  setWeather: (w: WeatherData | null) => void;
  setFloorLayouts: (layouts: FloorLayout[]) => void;
  addExit: (exit: ExitMarker) => void;
  removeExit: (id: string) => void;
  setEvacuationResult: (r: EvacuationResult | null) => void;
  setAgentPositions: (pos: AgentPosition[]) => void;

  // UI
  setLoading: (loading: boolean, phase?: string) => void;
  setError: (err: string | null) => void;
  clearAnalysis: () => void;
}

const INITIAL: UrbanScanState = {
  sites: [],
  activeSiteId: null,
  activeSite: null,
  selectionMode: 'click',
  basemap: 'satellite',
  pendingFootprint: null,
  pendingLatLng: null,
  tools: DEFAULT_TOOLS,
  occupancy: null,
  assessment: null,
  weather: null,
  floorLayouts: [],
  exits: [],
  evacuationResult: null,
  agentPositions: [],
  loading: false,
  loadingPhase: '',
  error: null,
};

export const useUrbanScanStore = create<UrbanScanState & UrbanScanActions>()(
  persist(
    (set, get) => ({
      ...INITIAL,

      setSites: (sites) => set({ sites }),
      addSite: (site) => set((s) => ({ sites: [...s.sites, site] })),
      updateSite: (id, patch) =>
        set((s) => ({
          sites: s.sites.map((x) => (x.id === id ? { ...x, ...patch } : x)),
          activeSite: s.activeSite?.id === id ? { ...s.activeSite, ...patch } : s.activeSite,
        })),
      deleteSite: (id) =>
        set((s) => ({
          sites: s.sites.filter((x) => x.id !== id),
          activeSiteId: s.activeSiteId === id ? null : s.activeSiteId,
          activeSite: s.activeSite?.id === id ? null : s.activeSite,
        })),
      setActiveSite: (id) =>
        set((s) => ({
          activeSiteId: id,
          activeSite: id ? (s.sites.find((x) => x.id === id) ?? null) : null,
        })),

      setSelectionMode: (selectionMode) => set({ selectionMode }),
      setBasemap: (basemap) => set({ basemap }),
      setPendingFootprint: (pendingFootprint, pendingLatLng) =>
        set({ pendingFootprint, pendingLatLng }),

      setTool: (key, value) =>
        set((s) => ({ tools: { ...s.tools, [key]: value } })),
      toggleTool: (key) =>
        set((s) => ({ tools: { ...s.tools, [key]: !s.tools[key] } })),
      resetTools: () => set({ tools: DEFAULT_TOOLS }),

      setOccupancy: (occupancy) => set({ occupancy }),
      setAssessment: (assessment) => set({ assessment }),
      setWeather: (weather) => set({ weather }),
      setFloorLayouts: (floorLayouts) => set({ floorLayouts }),
      addExit: (exit) => set((s) => ({ exits: [...s.exits, exit] })),
      removeExit: (id) =>
        set((s) => ({ exits: s.exits.filter((e) => e.id !== id) })),
      setEvacuationResult: (evacuationResult) => set({ evacuationResult }),
      setAgentPositions: (agentPositions) => set({ agentPositions }),

      setLoading: (loading, phase = '') =>
        set({ loading, loadingPhase: phase, error: loading ? null : get().error }),
      setError: (error) => set({ error, loading: false }),
      clearAnalysis: () =>
        set({
          occupancy: null,
          assessment: null,
          weather: null,
          floorLayouts: [],
          exits: [],
          evacuationResult: null,
          agentPositions: [],
          error: null,
        }),
    }),
    {
      name: 'urban-scan-v1',
      // Only persist sites and preferences, not ephemeral analysis state
      partialize: (state) => ({
        sites: state.sites,
        basemap: state.basemap,
        tools: {
          floorHeightM: state.tools.floorHeightM,
          grid: state.tools.grid,
          labels: state.tools.labels,
          edges: state.tools.edges,
        },
      }),
    }
  )
);
