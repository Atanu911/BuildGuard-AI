/**
 * geocodeService — Forward & Reverse Geocoding
 * Priority chain:
 *   1. Google Geocoding API (if VITE_GOOGLE_MAPS_API_KEY configured & allowed)
 *   2. MapTiler Geocoding API (forward + reverse, fast CORS)
 *   3. OSM Nominatim fallback (rate-limited 1 req/s)
 */

import { GOOGLE_KEY, HAS_GOOGLE, HAS_MAPTILER, MAPTILER_KEY } from './maptilerService';

export interface GeoResult {
  lat: number;
  lon: number;
  displayName: string;
  type: string;
  importance: number;
  source?: 'google' | 'maptiler' | 'nominatim';
}

/** Geocode an address string -> list of candidates */
export async function geocode(query: string): Promise<GeoResult[]> {
  if (!query.trim()) return [];
  if (HAS_GOOGLE) {
    const g = await geocodeGoogle(query);
    if (g.length > 0) return g;
  }
  if (HAS_MAPTILER) {
    const mt = await geocodeMapTiler(query);
    if (mt.length > 0) return mt;
  }
  return geocodeNominatim(query);
}

/** Reverse geocode lat/lon -> human-readable address */
export async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  if (HAS_MAPTILER) {
    try {
      const url = `https://api.maptiler.com/geocoding/${lon},${lat}.json?limit=1&key=${MAPTILER_KEY}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const d = await res.json();
        const feat = d?.features?.[0];
        if (feat?.place_name) return feat.place_name as string;
      }
    } catch {
      // fall through
    }
  }
  if (HAS_GOOGLE) {
    try {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lon}&key=${GOOGLE_KEY}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const d = await res.json();
        if (d.status === 'OK' && d.results?.[0]?.formatted_address) {
          return d.results[0].formatted_address as string;
        }
      }
    } catch {
      // fall through
    }
  }
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`,
      { headers: { 'User-Agent': 'BuildGuardAI/3.0' }, signal: AbortSignal.timeout(4000) }
    );
    if (res.ok) {
      const d = await res.json();
      return d.display_name ?? null;
    }
  } catch {
    // ignore
  }
  return null;
}

async function geocodeGoogle(query: string): Promise<GeoResult[]> {
  try {
    const url =
      `https://maps.googleapis.com/maps/api/geocode/json` +
      `?address=${encodeURIComponent(query)}&key=${GOOGLE_KEY}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return [];
    const data = await res.json();
    if (data.status !== 'OK') return [];
    return (data.results as GoogleGeoResult[]).map((r) => ({
      lat: r.geometry.location.lat,
      lon: r.geometry.location.lng,
      displayName: r.formatted_address,
      type: r.types[0] ?? 'place',
      importance: 1,
      source: 'google',
    }));
  } catch {
    return [];
  }
}

async function geocodeMapTiler(query: string): Promise<GeoResult[]> {
  try {
    const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(query)}.json?limit=6&key=${MAPTILER_KEY}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.features ?? []).map((f: any) => ({
      lat: f.center?.[1] ?? f.geometry?.coordinates?.[1],
      lon: f.center?.[0] ?? f.geometry?.coordinates?.[0],
      displayName: f.place_name ?? f.text ?? query,
      type: f.place_type?.[0] ?? 'place',
      importance: f.relevance ?? 0.9,
      source: 'maptiler' as const,
    })).filter((r: GeoResult) => typeof r.lat === 'number' && typeof r.lon === 'number');
  } catch {
    return [];
  }
}

let _lastNominatim = 0;
async function geocodeNominatim(query: string): Promise<GeoResult[]> {
  const wait = 1100 - (Date.now() - _lastNominatim);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  _lastNominatim = Date.now();
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5`,
      { headers: { 'User-Agent': 'BuildGuardAI/3.0' } }
    );
    const data: NomResult[] = await res.json();
    return data.map((r) => ({
      lat: parseFloat(r.lat),
      lon: parseFloat(r.lon),
      displayName: r.display_name,
      type: r.type,
      importance: r.importance,
      source: 'nominatim',
    }));
  } catch {
    return [];
  }
}

interface GoogleGeoResult {
  formatted_address: string;
  geometry: { location: { lat: number; lng: number } };
  types: string[];
}
interface NomResult {
  lat: string; lon: string; display_name: string; type: string; importance: number;
}
