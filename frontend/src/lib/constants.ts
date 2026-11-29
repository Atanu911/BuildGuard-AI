import { INSPECTION_STATUS_SPECS } from './statusColors';

export const SEVERITY_COLORS = {
  correct: INSPECTION_STATUS_SPECS.correct.hex,
  warning: INSPECTION_STATUS_SPECS.warning.hex,
  critical: INSPECTION_STATUS_SPECS.critical.hex,
  missing: INSPECTION_STATUS_SPECS.missing.hex,
  uncertain: INSPECTION_STATUS_SPECS.uncertain.hex,
} as const;

export const SEVERITY_LABELS = {
  correct: INSPECTION_STATUS_SPECS.correct.label,
  warning: INSPECTION_STATUS_SPECS.warning.label,
  critical: INSPECTION_STATUS_SPECS.critical.label,
  missing: INSPECTION_STATUS_SPECS.missing.label,
  uncertain: INSPECTION_STATUS_SPECS.uncertain.label,
} as const;

export const COMPONENT_TYPES = [
  'column',
  'beam',
  'wall',
  'slab',
  'door',
  'window',
  'pipe',
  'duct',
] as const;

export const DEFECT_CATEGORIES = [
  { id: 'concrete_crack', label: 'Concrete Cracks' },
  { id: 'concrete_spalling', label: 'Concrete Spalling' },
  { id: 'surface_damage', label: 'Surface Damage' },
  { id: 'water_leakage', label: 'Water Leakage Stains' },
  { id: 'visible_corrosion', label: 'Visible Corrosion' },
  { id: 'concrete_flaking', label: 'Concrete Flaking' },
] as const;

export const BUILDING_TYPES = [
  'Residential',
  'Commercial',
  'Industrial',
  'Mixed-Use',
  'Infrastructure',
  'Healthcare',
  'Educational',
] as const;

export const CONSTRUCTION_STAGES = [
  'Foundation',
  'Substructure',
  'Superstructure',
  'Envelope',
  'MEP Rough-In',
  'Interior Finishing',
  'Commissioning',
] as const;

export const USER_ROLES = [
  { value: 'admin', label: 'Administrator' },
  { value: 'project_manager', label: 'Project Manager' },
  { value: 'engineer', label: 'Engineer' },
  { value: 'inspector', label: 'Inspector' },
] as const;

const rawViteApiUrl = ((import.meta as any).env?.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '');
export const API_BASE_URL = rawViteApiUrl
  ? rawViteApiUrl.endsWith('/api')
    ? rawViteApiUrl
    : `${rawViteApiUrl}/api`
  : '/api';
