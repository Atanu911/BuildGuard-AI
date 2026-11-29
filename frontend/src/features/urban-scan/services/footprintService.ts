/**
 * Footprint Service — OSM Overpass API
 * Fetches building polygon(s) for a given lat/lon point or bounding box.
 */

import type { BuildingFootprint } from '../types/urban.types';
import { polygonAreaM2, estimateFloors } from './assessmentService';

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

interface OverpassNode { type: 'node'; id: number; lat: number; lon: number }
interface OverpassWay  { type: 'way';  id: number; nodes: number[]; tags: Record<string, string> }
type OverpassElement = OverpassNode | OverpassWay;
interface OverpassResponse { elements: OverpassElement[] }

/** Fetch the building footprint at a clicked map point */
export async function fetchFootprintAtPoint(lat: number, lon: number): Promise<BuildingFootprint | null> {
  const query = `[out:json][timeout:15];
way["building"](around:30,${lat},${lon});
(._;>;);
out body;`;
  const fps = await runQuery(query);
  return fps[0] ?? null;
}

/** Fetch all building footprints within a bounding box */
export async function fetchFootprintsInBbox(
  south: number, west: number, north: number, east: number
): Promise<BuildingFootprint[]> {
  const query = `[out:json][timeout:25];
way["building"](${south},${west},${north},${east});
(._;>;);
out body;`;
  return runQuery(query);
}

async function runQuery(query: string): Promise<BuildingFootprint[]> {
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(query)}`,
  });
  if (!res.ok) throw new Error(`Overpass ${res.status}`);
  const data: OverpassResponse = await res.json();
  return parseOverpass(data);
}

function parseOverpass(data: OverpassResponse): BuildingFootprint[] {
  const nodes = new Map<number, [number, number]>();
  const ways: OverpassWay[] = [];

  for (const el of data.elements) {
    if (el.type === 'node') nodes.set(el.id, [el.lon, el.lat]);
    if (el.type === 'way' && el.tags?.building) ways.push(el);
  }

  return ways.map((way): BuildingFootprint => {
    const coords = way.nodes
      .map((id) => nodes.get(id))
      .filter(Boolean) as [number, number][];

    const area_m2 = polygonAreaM2(coords);
    const levelsRaw = Number(way.tags['building:levels']);
    const basementsRaw = Number(way.tags['building:levels:underground']);
    const heightRaw = Number(way.tags.height);
    const levels = levelsRaw > 0 ? levelsRaw : heightRaw > 0 ? Math.round(heightRaw / 3) : 2;
    const basements = basementsRaw > 0 ? Math.round(basementsRaw) : 0;

    // Bounding box for envelope
    const lons = coords.map((c) => c[0]);
    const lats = coords.map((c) => c[1]);
    const dLon = (Math.max(...lons) - Math.min(...lons)) * 111320 * Math.cos((lats[0] * Math.PI) / 180);
    const dLat = (Math.max(...lats) - Math.min(...lats)) * 111320;

    return {
      id: `osm-way-${way.id}`,
      coordinates: [coords],
      properties: {
        name: way.tags.name,
        'building:levels': levelsRaw || undefined,
        height: heightRaw || undefined,
        'addr:street': way.tags['addr:street'],
        'addr:housenumber': way.tags['addr:housenumber'],
        building: way.tags.building,
        source: 'osm',
        area_m2,
        floors: levels,
        basements,
        approx_height_m: heightRaw || levels * 3,
        envelope_w: Math.round(dLon),
        envelope_d: Math.round(dLat),
      },
    };
  });
}

/** Project lon/lat polygon to local XY metres (centred at 0,0) */
export function projectToLocal(
  coords: [number, number][],
  centerLon: number,
  centerLat: number
): [number, number][] {
  const cosLat = Math.cos((centerLat * Math.PI) / 180);
  return coords.map(([lon, lat]) => [
    (lon - centerLon) * 111320 * cosLat,
    (lat - centerLat) * 111320,
  ]);
}

/** Centroid of a polygon ring */
export function centroid(ring: [number, number][]): [number, number] {
  const lon = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const lat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  return [lon, lat];
}
