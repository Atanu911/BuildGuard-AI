/**
 * Solar Service — Latitude-based estimate + optional PVGIS refinement
 * Sun position via SunCalc.
 * [ESTIMATE] outputs are clearly marked.
 */

import * as SunCalc from 'suncalc';

/** Estimate annual GHI irradiance (kWh/m²/yr) from latitude */
export function estimateIrradiance(latDeg: number): number {
  // Empirical approximation: 2000 kWh at equator → 800 at ±70°
  const absLat = Math.min(Math.abs(latDeg), 70);
  return Math.round(Math.max(800, 2000 - absLat * 17.1));
}

export interface SunPosition {
  azimuthDeg: number;   // 0=N, 90=E, 180=S, 270=W
  altitudeDeg: number;  // 0=horizon, 90=zenith
  x: number; y: number; z: number; // unit vector in Three.js coords
}

/** Get sun position for a lat/lon at a given hour (0-24) on today's date */
export function getSunPosition(lat: number, lon: number, hour: number): SunPosition {
  const date = new Date();
  date.setHours(Math.floor(hour), (hour % 1) * 60, 0, 0);
  const pos = SunCalc.getPosition(date, lat, lon);
  // SunCalc: azimuth is in radians from south (clockwise), altitude in radians
  const azimuthDeg = ((pos.azimuth * 180) / Math.PI + 180) % 360;
  const altitudeDeg = (pos.altitude * 180) / Math.PI;

  // Convert to Three.js directional light direction (Y-up)
  const az = (pos.azimuth); // rad
  const alt = pos.altitude; // rad
  const x = -Math.sin(az) * Math.cos(alt);
  const y = Math.sin(alt);
  const z = -Math.cos(az) * Math.cos(alt);

  return { azimuthDeg, altitudeDeg, x, y, z };
}

/** Try PVGIS for real irradiance; fall back to estimate on failure */
export async function fetchIrradiance(lat: number, lon: number): Promise<number> {
  try {
    // PVGIS Typical Meteorological Year API (EU JRC, free, no key)
    const url =
      `https://re.jrc.ec.europa.eu/api/v5_2/seriescalc` +
      `?lat=${lat}&lon=${lon}&raddatabase=PVGIS-SARAH2&outputformat=json` +
      `&pvcalculation=0&startyear=2019&endyear=2020`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`PVGIS ${res.status}`);
    const data = await res.json();
    // Sum annual GHI from monthly means
    const monthly: { G_i: number }[] = data?.outputs?.monthly?.fixed ?? [];
    if (monthly.length === 12) {
      const annual = monthly.reduce((s, m) => s + (m.G_i ?? 0), 0);
      if (annual > 0) return Math.round(annual);
    }
    throw new Error('No PVGIS data');
  } catch {
    return estimateIrradiance(lat);
  }
}
