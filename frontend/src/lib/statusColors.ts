export type InspectionStatusKey = 'correct' | 'warning' | 'critical' | 'missing' | 'uncertain';

export interface StatusColorSpec {
  key: InspectionStatusKey;
  code: 'GREEN' | 'YELLOW' | 'RED' | 'PURPLE' | 'GRAY';
  label: string;
  shortLabel: string;
  hex: string;
  meaning: string;
  badgeClass: string;
  dotClass: string;
  textClass: string;
}

export const INSPECTION_STATUS_SPECS: Record<InspectionStatusKey, StatusColorSpec> = {
  correct: {
    key: 'correct',
    code: 'GREEN',
    label: 'Construction Matches',
    shortLabel: 'Matches',
    hex: '#22C55E',
    meaning:
      'The actual construction matches the approved model within the configured engineering tolerance.',
    badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/30',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-600 dark:text-emerald-400',
  },
  warning: {
    key: 'warning',
    code: 'YELLOW',
    label: 'Minor Deviation',
    shortLabel: 'Minor Deviation',
    hex: '#F59E0B',
    meaning: 'A minor geometric deviation has been identified and should be monitored.',
    badgeClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/30',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-600 dark:text-amber-400',
  },
  critical: {
    key: 'critical',
    code: 'RED',
    label: 'Critical Deviation',
    shortLabel: 'Critical Deviation',
    hex: '#FF4D4D',
    meaning: 'A significant deviation has been detected and requires engineering review.',
    badgeClass: 'bg-rose-500/12 text-rose-700 dark:text-rose-400 border-rose-500/30',
    dotClass: 'bg-rose-500',
    textClass: 'text-rose-600 dark:text-rose-400',
  },
  missing: {
    key: 'missing',
    code: 'PURPLE',
    label: 'Missing Component',
    shortLabel: 'Missing',
    hex: '#A855F7',
    meaning:
      'A planned component could not be matched in the captured scan and appears missing.',
    badgeClass: 'bg-purple-500/12 text-purple-700 dark:text-purple-400 border-purple-500/30',
    dotClass: 'bg-purple-500',
    textClass: 'text-purple-600 dark:text-purple-400',
  },
  uncertain: {
    key: 'uncertain',
    code: 'GRAY',
    label: 'Uncertain Classification',
    shortLabel: 'Uncertain',
    hex: '#71717A',
    meaning:
      'Insufficient point cloud visibility or occlusion prevents reliable classification.',
    badgeClass: 'bg-zinc-500/12 text-zinc-700 dark:text-zinc-300 border-zinc-500/30',
    dotClass: 'bg-zinc-500',
    textClass: 'text-zinc-600 dark:text-zinc-400',
  },
};

export function normalizeInspectionStatus(severity?: string): InspectionStatusKey {
  const s = (severity || 'uncertain').toLowerCase().trim();
  if (s === 'correct' || s === 'info' || s === 'green' || s === 'matches') return 'correct';
  if (s === 'warning' || s === 'minor' || s === 'yellow') return 'warning';
  if (s === 'critical' || s === 'red' || s === 'high') return 'critical';
  if (s === 'missing' || s === 'purple') return 'missing';
  return 'uncertain';
}

export function getStatusSpec(severity?: string): StatusColorSpec {
  return INSPECTION_STATUS_SPECS[normalizeInspectionStatus(severity)];
}

export const ORDERED_STATUS_SPECS: StatusColorSpec[] = [
  INSPECTION_STATUS_SPECS.correct,
  INSPECTION_STATUS_SPECS.warning,
  INSPECTION_STATUS_SPECS.critical,
  INSPECTION_STATUS_SPECS.missing,
  INSPECTION_STATUS_SPECS.uncertain,
];
