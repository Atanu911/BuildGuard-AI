/**
 * AI Assessment Service — deterministic, unit-tested formulas.
 * No LLM required. All inputs are metric.
 *
 * HONESTY: These are ESTIMATES, not engineering surveys.
 * Always label outputs with [ESTIMATE] in the UI.
 */

import type { AIAssessment, BuildingFootprint } from '../types/urban.types';

/** Formula version — bump when changing any formula */
export const FORMULA_VERSION = '1.0.0';

/** Average annual solar irradiance fallback when PVGIS unavailable (kWh/m²/yr) */
const DEFAULT_IRRADIANCE_KWH_M2_YR = 1200;

/** Panel efficiency (typical monocrystalline) */
const PANEL_EFFICIENCY = 0.195;

/** Average home annual consumption (kWh) */
const HOME_KWH_YR = 3500;

/** Usable fraction of roof for PV (accounting for edges, plant, shading) */
const PV_ROOF_FRACTION = 0.62;

export interface AssessmentInputs {
  floors: number;
  footprintM2: number;
  builtAreaM2: number;
  estimatedOccupants: number;
  numExits: number;
  roofAreaM2: number;
  irradianceKwhM2Yr?: number;  // from PVGIS; falls back to DEFAULT_IRRADIANCE
}

/**
 * Operational Complexity Score (0–100)
 * Accounts for vertical spread, occupant density, footprint scale, and egress coverage.
 *
 * Formula:
 *   raw = (floors / 10) * 25         // vertical spread: 25 pts max at 10+ floors
 *       + (density / 1.5) * 25       // density (ppl/m²): 25 pts max at 1.5 ppl/m²
 *       + (footprint / 2000) * 20    // footprint scale: 20 pts max at 2000 m²
 *       + (egressDeficit / 20) * 30  // egress deficit: 30 pts max at 20 missing exits
 *   score = clamp(raw, 0, 100)
 */
export function computeComplexity(inp: AssessmentInputs): {
  score: number;
  label: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
} {
  const densityPplM2 = inp.builtAreaM2 > 0 ? inp.estimatedOccupants / inp.builtAreaM2 : 0;
  // Recommended exits: 1 per 100 occupants, min 2
  const recommendedExits = Math.max(2, Math.ceil(inp.estimatedOccupants / 100));
  const egressDeficit = Math.max(0, recommendedExits - inp.numExits);

  const raw =
    Math.min(inp.floors / 10, 1) * 25 +
    Math.min(densityPplM2 / 1.5, 1) * 25 +
    Math.min(inp.footprintM2 / 2000, 1) * 20 +
    Math.min(egressDeficit / 20, 1) * 30;

  const score = Math.round(Math.min(100, Math.max(0, raw)));
  const label =
    score < 30 ? 'LOW' :
    score < 55 ? 'MODERATE' :
    score < 75 ? 'HIGH' : 'CRITICAL';

  return { score, label };
}

/**
 * Predicted Egress Time (seconds)
 * Simplified SFPE-inspired formula.
 *
 * travel_time = max_floor_travel_distance / walk_speed
 * queue_time  = (occupants / exits) * (1 / flow_rate)
 * egress      = travel_time + queue_time
 *
 * Constants:
 *   walk_speed  = 1.2 m/s
 *   flow_rate   = 1.3 persons/s per exit (60cm clear width)
 *   floor_travel_distance ≈ sqrt(footprintM2) * 1.4 (diagonal + corridors)
 *   multi-floor: add 15s per floor above ground
 */
export function computeEgress(inp: AssessmentInputs): {
  seconds: number;
  label: 'GOOD' | 'ACCEPTABLE' | 'CONCERN' | 'CRITICAL';
} {
  const WALK_SPEED = 1.2;   // m/s
  const FLOW_RATE  = 1.3;   // ppl/s per exit
  const floorDiag  = Math.sqrt(inp.footprintM2) * 1.4;
  const travelTime = floorDiag / WALK_SPEED;
  const floorBonus = Math.max(0, inp.floors - 1) * 15;
  const exits      = Math.max(1, inp.numExits);
  const queueTime  = (inp.estimatedOccupants / exits) / FLOW_RATE;
  const seconds    = Math.round(travelTime + floorBonus + queueTime);

  const label =
    seconds < 60   ? 'GOOD' :
    seconds < 180  ? 'ACCEPTABLE' :
    seconds < 360  ? 'CONCERN' : 'CRITICAL';

  return { seconds, label };
}

/**
 * Solar Potential
 *
 * usable_m2        = roof_area * PV_ROOF_FRACTION
 * kWp              = usable_m2 * PANEL_EFFICIENCY
 * annual_kWh       = kWp * irradiance_kWh_per_kWp_per_yr
 *   (irradiance_kWh_per_kWp_per_yr ≈ irradiance_kWh_m2_yr for std 1kWp/m² rating)
 * homes_powered    = annual_kWh / HOME_KWH_YR
 */
export function computeSolar(roofAreaM2: number, irradianceKwhM2Yr?: number): AIAssessment['solar'] {
  const irr = irradianceKwhM2Yr ?? DEFAULT_IRRADIANCE_KWH_M2_YR;
  const usablePvM2   = roofAreaM2 * PV_ROOF_FRACTION;
  const installedKwp = usablePvM2 * PANEL_EFFICIENCY;
  const annualKwh    = installedKwp * irr;
  const homesPowered = annualKwh / HOME_KWH_YR;

  return {
    roofPlateM2: Math.round(roofAreaM2),
    usablePvM2:  Math.round(usablePvM2),
    installedKwp: Math.round(installedKwp * 10) / 10,
    annualKwh:   Math.round(annualKwh),
    homesPowered: Math.round(homesPowered * 10) / 10,
  };
}

/** Full assessment from a building footprint + occupancy info */
export function computeFullAssessment(
  inp: AssessmentInputs,
  irradianceKwhM2Yr?: number
): AIAssessment {
  const { score, label: complexityLabel } = computeComplexity(inp);
  const { seconds, label: egressLabel }   = computeEgress(inp);
  const solar = computeSolar(inp.roofAreaM2, irradianceKwhM2Yr);

  return {
    operationalComplexity: score,
    complexityLabel,
    predictedEgressSeconds: seconds,
    egressLabel,
    solar,
    formulaVersion: FORMULA_VERSION,
  };
}

/** Compute footprint area in m² from a polygon ring [[lon,lat],[lon,lat],...] */
export function polygonAreaM2(ring: [number, number][]): number {
  if (ring.length < 3) return 0;
  // Shoelace formula on approximate Mercator projection
  // 1 degree lat ≈ 111320 m; 1 degree lon ≈ 111320 * cos(lat) m
  const avgLat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const cosLat = Math.cos((avgLat * Math.PI) / 180);
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0] * 111320 * cosLat;
    const yi = ring[i][1] * 111320;
    const xj = ring[j][0] * 111320 * cosLat;
    const yj = ring[j][1] * 111320;
    area += (xj + xi) * (yj - yi);
  }
  return Math.abs(area / 2);
}

/** Estimate number of floors from OSM tags */
export function estimateFloors(fp: BuildingFootprint, defaultFloorHeightM = 3): number {
  const p = fp.properties;
  if (p['building:levels']) return Math.max(1, Math.round(Number(p['building:levels'])));
  if (p.height)             return Math.max(1, Math.round(Number(p.height) / defaultFloorHeightM));
  return 2; // safe fallback
}
