/**
 * MapTiler + Google Spatial Public APIs Service
 * Wires every public API into its appropriate Urban Scan role:
 *  - Maps API       : Styled basemap tiles, style.json, sprites & fonts metadata
 *  - Static Maps API: Instant aerial thumbnails & printable dossier location plates
 *  - Tiles API      : Raster/Vector tilesets, Terrain-RGB DEM, Contours
 *  - Data API       : Fetch MapTiler GeoJSON datasets & export scanned building GeoJSON
 *  - Images API     : Load custom uploaded imagery tilesets as map overlays
 *  - Geocoding API  : Forward & reverse address search (with Google + Nominatim fallback)
 *  - Geolocation API: IP-based approximate starting location for Add Site map
 *  - Coordinates API: CRS search & WGS84 -> local UTM metre projection
 *  - Elevation API  : Ground elevation ASL (Google Elevation -> MapTiler Terrain-RGB -> Open-Meteo)
 *  - Other          : Sprites, Fonts, OGC API conformance check
 */

import type { BasemapStyle, BuildingFootprint, UrbanSite, UtmCoordinates } from '../types/urban.types';

export const MAPTILER_KEY = (import.meta.env.VITE_MAPTILER_API_KEY as string | undefined) ?? '';
export const GOOGLE_KEY   = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

export const HAS_MAPTILER = !!MAPTILER_KEY && MAPTILER_KEY !== 'YOUR_MAPTILER_API_KEY_HERE';
export const HAS_GOOGLE   = !!GOOGLE_KEY && GOOGLE_KEY !== 'YOUR_GOOGLE_MAPS_API_KEY_HERE';

// ── 1. Maps API & Tiles API ───────────────────────────────────────────────────
export const MAPTILER_STYLE_IDS: Record<BasemapStyle, string> = {
  satellite: 'hybrid',          // satellite + labels
  street:    'streets-v2',      // crisp vector/raster street design
  topo:      'outdoor-v2',      // topographic contours + terrain
  dark:      'streets-v2-dark', // tactical dark HUD design
};

export function getMapTilerTileUrl(style: BasemapStyle): { url: string; attribution: string } {
  if (!HAS_MAPTILER) {
    const fallbacks: Record<BasemapStyle, { url: string; attribution: string }> = {
      satellite: {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: '© Esri World Imagery',
      },
      street: {
        url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '© OpenStreetMap contributors',
      },
      topo: {
        url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
        attribution: '© OpenTopoMap (CC-BY-SA)',
      },
      dark: {
        url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        attribution: '© CARTO · © OpenStreetMap',
      },
    };
    return fallbacks[style];
  }

  const id = MAPTILER_STYLE_IDS[style];
  return {
    url: `https://api.maptiler.com/maps/${id}/256/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`,
    attribution: '© MapTiler © OpenStreetMap contributors',
  };
}

/** MapTiler Tiles API: Terrain hillshade / contour / custom tileset overlay */
export function getMapTilerTilesetUrl(tilesetId = 'hillshade', ext: 'png' | 'webp' | 'jpg' = 'png'): string {
  return `https://api.maptiler.com/tiles/${tilesetId}/{z}/{x}/{y}.${ext}?key=${MAPTILER_KEY}`;
}

/** MapTiler Images API: Uploaded custom orthomosaic / drone imagery served as tiles */
export function getMapTilerImageTileUrl(imageTilesetId: string): string {
  return `https://api.maptiler.com/tiles/${encodeURIComponent(imageTilesetId)}/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`;
}

/** MapTiler Maps API style.json, Sprites & Fonts URLs */
export function getMapTilerStyleAssets(style: BasemapStyle = 'streets-v2-dark' as BasemapStyle) {
  const id = MAPTILER_STYLE_IDS[style] ?? 'streets-v2-dark';
  return {
    styleUrl: `https://api.maptiler.com/maps/${id}/style.json?key=${MAPTILER_KEY}`,
    spriteUrl: `https://api.maptiler.com/maps/${id}/sprite@2x.json?key=${MAPTILER_KEY}`,
    fontUrl: `https://api.maptiler.com/fonts/JetBrains%20Mono%20Regular/0-255.pbf?key=${MAPTILER_KEY}`,
  };
}

// ── 2. Static Maps API ────────────────────────────────────────────────────────
/**
 * Generate an aerial static image URL for site cards and PDF/Print Dossier plates.
 * Primary: MapTiler Static Maps API -> Google Static Maps fallback.
 */
export function getStaticMapUrl(
  lat: number,
  lng: number,
  zoom = 18,
  width = 480,
  height = 280,
  style: 'hybrid' | 'satellite' | 'streets-v2-dark' = 'hybrid'
): string | null {
  if (HAS_MAPTILER) {
    const marker = `pin-s+5EFF8A(${lng},${lat})`;
    return `https://api.maptiler.com/maps/${style}/static/${lng},${lat},${zoom}/${width}x${height}@2x.png?markers=${encodeURIComponent(marker)}&attribution=false&key=${MAPTILER_KEY}`;
  }
  if (HAS_GOOGLE) {
    return `https://maps.googleapis.com/maps/api/staticmap?center=${lat},${lng}&zoom=${zoom}&size=${width}x${height}&scale=2&maptype=satellite&markers=color:0x5EFF8A|${lat},${lng}&key=${GOOGLE_KEY}`;
  }
  return null;
}

// ── 3. Geolocation API (IP -> approximate coordinates) ────────────────────────
export interface IpGeolocationResult {
  lat: number;
  lng: number;
  city: string;
  country: string;
  source: 'maptiler-geolocation' | 'fallback';
}

export async function geolocateByIp(): Promise<IpGeolocationResult> {
  if (HAS_MAPTILER) {
    try {
      const res = await fetch(`https://api.maptiler.com/geolocation/ip.json?key=${MAPTILER_KEY}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const d = await res.json();
        if (typeof d.latitude === 'number' && typeof d.longitude === 'number') {
          return {
            lat: d.latitude,
            lng: d.longitude,
            city: d.city ?? 'Detected Area',
            country: d.country_name ?? d.country ?? '',
            source: 'maptiler-geolocation',
          };
        }
      }
    } catch {
      // fall through
    }
  }
  return { lat: 40.4168, lng: -3.7038, city: 'Madrid', country: 'Spain', source: 'fallback' };
}

// ── 4. Coordinates API (CRS search & WGS84 -> UTM transformation) ───────────────
export function computeLocalUtmEpsg(lat: number, lng: number): { epsg: number; zone: string } {
  const zoneNum = Math.floor((lng + 180) / 6) + 1;
  const north = lat >= 0;
  const epsg = (north ? 32600 : 32700) + zoneNum;
  return { epsg, zone: `${zoneNum}${north ? 'N' : 'S'}` };
}

export async function transformToUtm(lat: number, lng: number): Promise<UtmCoordinates> {
  const { epsg, zone } = computeLocalUtmEpsg(lat, lng);
  if (HAS_MAPTILER) {
    try {
      const url = `https://api.maptiler.com/coordinates/transform/${lng},${lat}.json?s_srs=4326&t_srs=${epsg}&key=${MAPTILER_KEY}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (res.ok) {
        const d = await res.json();
        const pt = d?.results?.[0];
        if (pt && typeof pt.x === 'number' && typeof pt.y === 'number') {
          return {
            epsg,
            zone,
            easting: Math.round(pt.x * 100) / 100,
            northing: Math.round(pt.y * 100) / 100,
            source: 'maptiler-coordinates',
          };
        }
      }
    } catch {
      // fallback below
    }
  }
  // Rough equirectangular fallback
  const cosLat = Math.cos((lat * Math.PI) / 180);
  return {
    epsg,
    zone,
    easting: Math.round(lng * 111320 * cosLat),
    northing: Math.round(lat * 111320),
    source: 'local-proj',
  };
}

export async function searchCoordinateSystems(query: string): Promise<Array<{ id: number; name: string }>> {
  if (!HAS_MAPTILER || !query.trim()) return [];
  try {
    const res = await fetch(
      `https://api.maptiler.com/coordinates/search/${encodeURIComponent(query)}.json?limit=5&key=${MAPTILER_KEY}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return [];
    const d = await res.json();
    return (d.results ?? []).map((r: any) => ({
      id: r.id?.code ?? r.code ?? 4326,
      name: r.name ?? String(r.id?.code ?? 'CRS'),
    }));
  } catch {
    return [];
  }
}

// ── 5. Elevation API (Google Elevation -> MapTiler Terrain-RGB -> Open-Meteo) ──
function latLngToTile(lat: number, lon: number, zoom: number) {
  const n = Math.pow(2, zoom);
  const xFloat = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const xTile = Math.floor(xFloat);
  const yTile = Math.floor(yFloat);
  const px = Math.min(255, Math.max(0, Math.floor((xFloat - xTile) * 256)));
  const py = Math.min(255, Math.max(0, Math.floor((yFloat - yTile) * 256)));
  return { xTile, yTile, px, py };
}

async function fetchElevationFromMapTilerRgb(lat: number, lng: number): Promise<number | null> {
  if (!HAS_MAPTILER) return null;
  try {
    const zoom = 12;
    const { xTile, yTile, px, py } = latLngToTile(lat, lng, zoom);
    const url = `https://api.maptiler.com/tiles/terrain-rgb-v2/${zoom}/${xTile}/${yTile}.webp?key=${MAPTILER_KEY}`;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('tile error'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 256, 256);
    const data = ctx.getImageData(px, py, 1, 1).data;
    const elev = -10000 + (data[0] * 256 * 256 + data[1] * 256 + data[2]) * 0.1;
    return Math.round(elev * 10) / 10;
  } catch {
    return null;
  }
}

export async function fetchElevation(
  lat: number,
  lng: number
): Promise<{ elevationM: number; source: 'google-elevation' | 'maptiler-terrain-rgb' | 'open-meteo' | 'fallback' }> {
  // 1) Try Google Elevation API
  if (HAS_GOOGLE) {
    try {
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/elevation/json?locations=${lat},${lng}&key=${GOOGLE_KEY}`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (res.ok) {
        const d = await res.json();
        const elev = d?.results?.[0]?.elevation;
        if (typeof elev === 'number') {
          return { elevationM: Math.round(elev * 10) / 10, source: 'google-elevation' };
        }
      }
    } catch {
      // fall through (browser CORS or disabled API)
    }
  }

  // 2) Try MapTiler Terrain-RGB Tiles API pixel decode
  const rgbElev = await fetchElevationFromMapTilerRgb(lat, lng);
  if (rgbElev !== null && rgbElev > -500 && rgbElev < 9000) {
    return { elevationM: rgbElev, source: 'maptiler-terrain-rgb' };
  }

  // 3) Fallback: Open-Meteo Elevation API (CORS-friendly, free)
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (res.ok) {
      const d = await res.json();
      const elev = d?.elevation?.[0];
      if (typeof elev === 'number') {
        return { elevationM: Math.round(elev * 10) / 10, source: 'open-meteo' };
      }
    }
  } catch {
    // fallback
  }

  return { elevationM: 0, source: 'fallback' };
}

// ── 6. Data API (GeoJSON Datasets) ────────────────────────────────────────────
export async function fetchMapTilerDataset(datasetId: string): Promise<any | null> {
  if (!HAS_MAPTILER || !datasetId.trim()) return null;
  try {
    const res = await fetch(
      `https://api.maptiler.com/data/${encodeURIComponent(datasetId)}/features.json?key=${MAPTILER_KEY}`,
      { signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Export scanned building(s) as standard GeoJSON FeatureCollection compatible with MapTiler Data API */
export function siteToGeoJson(site: UrbanSite) {
  const fps: BuildingFootprint[] = Array.isArray(site.footprint) ? site.footprint : [site.footprint];
  return {
    type: 'FeatureCollection',
    name: site.name,
    features: fps.map((fp) => ({
      type: 'Feature',
      id: fp.id,
      properties: {
        siteName: site.name,
        address: site.address,
        elevationM: site.elevationM ?? null,
        utm: site.utmCoords ?? null,
        roofType: site.roofType ?? 'flat',
        floorHeightM: site.floorHeightM,
        ...fp.properties,
      },
      geometry: {
        type: 'Polygon',
        coordinates: fp.coordinates,
      },
    })),
  };
}

// ── 7. Other: Style/Sprites/Fonts & OGC Conformance probe ─────────────────────
export async function checkMapTilerOgcAndAssets(): Promise<{
  mapsApi: boolean;
  spritesAndFonts: boolean;
  ogcConformance: boolean;
  styleName?: string;
}> {
  if (!HAS_MAPTILER) return { mapsApi: false, spritesAndFonts: false, ogcConformance: false };
  try {
    const assets = getMapTilerStyleAssets('dark');
    const [styleRes, ogcRes] = await Promise.all([
      fetch(assets.styleUrl, { signal: AbortSignal.timeout(4000) }),
      fetch(`https://api.maptiler.com/tiles/conformance?key=${MAPTILER_KEY}`, { signal: AbortSignal.timeout(4000) }).catch(() => null),
    ]);
    const styleOk = styleRes.ok;
    const styleJson = styleOk ? await styleRes.json() : null;
    return {
      mapsApi: styleOk,
      spritesAndFonts: Boolean(styleJson?.sprite && styleJson?.glyphs),
      ogcConformance: Boolean(ogcRes && ogcRes.ok),
      styleName: styleJson?.name,
    };
  } catch {
    return { mapsApi: false, spritesAndFonts: false, ogcConformance: false };
  }
}
