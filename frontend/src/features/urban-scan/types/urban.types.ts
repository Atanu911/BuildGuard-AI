// Urban Scan 3D — TypeScript interfaces
// All types used across the Urban Scan feature

/** Handle exposed by BuildingScene via forwardRef */
export interface BuildingSceneHandle {
  recenter: () => void;
  snapshot: () => string | null;
}

export type BasemapStyle = 'satellite' | 'street' | 'topo' | 'dark';

export type SelectionMode = 'click' | 'area' | 'draw';

export type RoofType = 'flat' | 'gable' | 'hip' | 'pyramid';

export type ViewMode = 'xray' | 'solid';

export type TacticalTool = 'route' | 'exit' | 'objective' | 'overwatch' | 'scope' | 'thermal' | null;

export interface LatLng {
  lat: number;
  lng: number;
}

export interface BuildingFootprint {
  id: string;               // OSM way/relation id
  coordinates: [number, number][][];  // polygon rings [lon, lat]
  properties: {
    name?: string;
    'building:levels'?: number;
    height?: number;
    'addr:street'?: string;
    'addr:housenumber'?: string;
    building?: string;      // e.g. 'residential', 'commercial', 'yes'
    source?: 'osm' | 'manual' | 'fema' | 'catastro';
    area_m2?: number;
    floors?: number;
    basements?: number;
    approx_height_m?: number;
    envelope_w?: number;
    envelope_d?: number;
  };
}

export interface UtmCoordinates {
  epsg: number;
  zone: string;
  easting: number;
  northing: number;
  source: 'maptiler-coordinates' | 'local-proj';
}

export interface ParcelFeature {
  id: string;
  category: string;
  name?: string;
  lat: number;
  lng: number;
}

export interface UrbanSite {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  footprint: BuildingFootprint | BuildingFootprint[];  // single or area scan
  roofType?: RoofType;
  floorHeightM: number;
  createdAt: string;
  updatedAt: string;
  thumbnailDataUrl?: string;
  sourceTag: string[];  // ['OSM', 'AI', 'Manual outline', etc.]
  buildingType?: string;
  elevationM?: number;
  utmCoords?: UtmCoordinates;
}

export interface OccupancyData {
  buildingType: string;
  m2PerPerson: number;
  totalOccupants: number;
  byFloor: { label: string; people: number; area_m2: number }[];
}

export interface AIAssessment {
  operationalComplexity: number;        // 0-100
  complexityLabel: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  predictedEgressSeconds: number;
  egressLabel: 'GOOD' | 'ACCEPTABLE' | 'CONCERN' | 'CRITICAL';
  solar: {
    roofPlateM2: number;
    usablePvM2: number;
    installedKwp: number;
    annualKwh: number;
    homesPowered: number;
  };
  formulaVersion: string;
}

export interface WeatherData {
  conditions: string;
  tempC: number;
  feelsLikeC: number;
  humidity: number;
  pressureHpa: number;
  windKmh: number;
  source: 'google-weather' | 'open-meteo' | 'openweather' | 'fallback';
  fetchedAt: string;
}

export interface Room {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  area_m2: number;
  type: 'room' | 'corridor' | 'stairs' | 'entrance';
}

export interface FloorLayout {
  floorIndex: number;
  label: string;
  rooms: Room[];
  doors: { x: number; y: number; wall: 'n' | 's' | 'e' | 'w'; roomId: string }[];
  stairs?: { x: number; y: number; w: number; h: number };
}

export interface AgentPosition {
  x: number;
  y: number;
  floor: number;
}

export interface ExitMarker {
  id: string;
  x: number;
  y: number;
  floor: number;
}

export interface EvacuationResult {
  timeSeconds: number;
  paths: { agentId: number; path: [number, number][]; floor: number }[];
  exitsUsed: number;
}

export interface TacticalMarker {
  id: string;
  type: Exclude<TacticalTool, null | 'exit'>;
  x: number;
  y: number;
  floor: number;
  label?: string;
}

export interface MeasurePoint {
  x: number;
  y: number;
  z: number;
}

export interface ViewerToolState {
  mode: ViewMode;
  slabs: boolean;
  edges: boolean;
  grid: boolean;
  labels: boolean;
  parcel: boolean;
  basements: boolean;
  floorFilter: 'all' | number;
  floorHeightM: number;
  measure: boolean;
  people: boolean;
  heatmap: boolean;
  interior: boolean;
  plan: boolean;
  explode: boolean;
  features: boolean;
  sunStudy: boolean;
  sunHour: number;        // 0-24
  tacticalTool: TacticalTool;
  evacuating: boolean;
}

export interface UrbanScanState {
  // Sites
  sites: UrbanSite[];
  activeSiteId: string | null;
  activeSite: UrbanSite | null;

  // Map
  selectionMode: SelectionMode;
  basemap: BasemapStyle;
  pendingFootprint: BuildingFootprint | null;
  pendingLatLng: LatLng | null;

  // Viewer
  tools: ViewerToolState;

  // Analysis
  occupancy: OccupancyData | null;
  assessment: AIAssessment | null;
  weather: WeatherData | null;
  floorLayouts: FloorLayout[];
  exits: ExitMarker[];
  evacuationResult: EvacuationResult | null;
  agentPositions: AgentPosition[];

  // UI state
  loading: boolean;
  loadingPhase: string;
  error: string | null;
}
