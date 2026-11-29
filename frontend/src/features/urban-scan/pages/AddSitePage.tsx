/**
 * AddSitePage.tsx — Interactive Map + Address Search + Area Scan + Draw Building
 * Integrates:
 *   - MapTiler Public APIs: Maps API, Tiles API, Static Maps API, Data API, Images API,
 *     Geocoding API (forward + reverse), Geolocation API (IP locate), Coordinates API, Elevation API
 *   - Google Maps Platform: Maps JS API (@vis.gl/react-google-maps), Geocoding API, Elevation API
 *   - OSM Overpass + Nominatim fallback
 */
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { APIProvider, Map as GoogleMap, AdvancedMarker } from '@vis.gl/react-google-maps';
import {
  ArrowLeft, Search, Map as MapIcon, Box, MousePointer,
  Check, X, Crosshair, Layers, Compass,
} from 'lucide-react';
import { useUrbanScanStore } from '../stores/urbanScanStore';
import { fetchFootprintAtPoint, fetchFootprintsInBbox } from '../services/footprintService';
import { geocode, reverseGeocode, type GeoResult } from '../services/geocodeService';
import { polygonAreaM2 } from '../services/assessmentService';
import { urbanAPI } from '@/lib/api';
import {
  GOOGLE_KEY,
  HAS_GOOGLE,
  HAS_MAPTILER,
  getMapTilerTileUrl,
  getMapTilerTilesetUrl,
  getMapTilerImageTileUrl,
  getStaticMapUrl,
  geolocateByIp,
  fetchElevation,
  transformToUtm,
  fetchMapTilerDataset,
  checkMapTilerOgcAndAssets,
} from '../services/maptilerService';
import type { BuildingFootprint, BasemapStyle, RoofType } from '../types/urban.types';

const ROOF_OPTIONS: { value: RoofType; label: string }[] = [
  { value: 'flat', label: 'FLAT' },
  { value: 'gable', label: 'GABLE' },
  { value: 'hip', label: 'HIP' },
  { value: 'pyramid', label: 'PYRAMID' },
];

const BASEMAPS: { value: BasemapStyle; label: string }[] = [
  { value: 'satellite', label: 'SAT' },
  { value: 'street', label: 'STREET' },
  { value: 'topo', label: 'TOPO' },
  { value: 'dark', label: 'DARK' },
];

type MapEngine = 'maptiler' | 'google';

// ─── MapTiler / Leaflet Interactive Map Engine ────────────────────────────────
const MapTilerLeafletMap: React.FC<{
  basemap: BasemapStyle;
  center: { lat: number; lng: number; zoom: number };
  onMapClick: (lat: number, lng: number) => void;
  onAreaSelect: (south: number, west: number, north: number, east: number) => void;
  footprints: BuildingFootprint[];
  drawPoints: [number, number][];
  selectionMode: string;
  showTerrainOverlay: boolean;
  customImageTileset: string;
  customDatasetGeoJson: any | null;
}> = ({
  basemap, center, onMapClick, onAreaSelect, footprints, drawPoints,
  selectionMode, showTerrainOverlay, customImageTileset, customDatasetGeoJson,
}) => {
  const mapElRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<any>(null);
  const baseLayerRef = useRef<any>(null);
  const overlayLayerRef = useRef<any>(null);
  const dataLayerRef = useRef<any>(null);
  const polyGroupRef = useRef<any>(null);
  const drawGroupRef = useRef<any>(null);
  const dragStartRef = useRef<{ lat: number; lng: number } | null>(null);
  const dragRectRef = useRef<any>(null);

  const clickCbRef = useRef(onMapClick);
  const areaCbRef = useRef(onAreaSelect);
  const modeRef = useRef(selectionMode);
  clickCbRef.current = onMapClick;
  areaCbRef.current = onAreaSelect;
  modeRef.current = selectionMode;

  useEffect(() => {
    if (!mapElRef.current || leafletRef.current) return;

    const initLeaflet = () => {
      const L = (window as any).L;
      if (!L || !mapElRef.current || leafletRef.current) return;

      const map = L.map(mapElRef.current, { zoomControl: false }).setView([center.lat, center.lng], center.zoom);
      leafletRef.current = map;

      const tile = getMapTilerTileUrl(basemap);
      baseLayerRef.current = L.tileLayer(tile.url, {
        attribution: tile.attribution,
        maxZoom: 21,
      }).addTo(map);

      L.control.zoom({ position: 'bottomright' }).addTo(map);
      polyGroupRef.current = L.layerGroup().addTo(map);
      drawGroupRef.current = L.layerGroup().addTo(map);

      map.on('click', (e: any) => {
        if (modeRef.current !== 'area') {
          clickCbRef.current(e.latlng.lat, e.latlng.lng);
        }
      });

      map.on('mousedown', (e: any) => {
        if (modeRef.current !== 'area') return;
        map.dragging.disable();
        dragStartRef.current = { lat: e.latlng.lat, lng: e.latlng.lng };
        if (dragRectRef.current) map.removeLayer(dragRectRef.current);
      });

      map.on('mousemove', (e: any) => {
        if (modeRef.current !== 'area' || !dragStartRef.current) return;
        const bounds = L.latLngBounds(
          [dragStartRef.current.lat, dragStartRef.current.lng],
          [e.latlng.lat, e.latlng.lng]
        );
        if (dragRectRef.current) dragRectRef.current.setBounds(bounds);
        else {
          dragRectRef.current = L.rectangle(bounds, {
            color: '#7DD3FC', weight: 2, dashArray: '4 4', fillColor: '#7DD3FC', fillOpacity: 0.12,
          }).addTo(map);
        }
      });

      map.on('mouseup', (e: any) => {
        if (modeRef.current !== 'area' || !dragStartRef.current) return;
        map.dragging.enable();
        const s = Math.min(dragStartRef.current.lat, e.latlng.lat);
        const n = Math.max(dragStartRef.current.lat, e.latlng.lat);
        const w = Math.min(dragStartRef.current.lng, e.latlng.lng);
        const ea = Math.max(dragStartRef.current.lng, e.latlng.lng);
        dragStartRef.current = null;
        if (Math.abs(n - s) > 0.00005 && Math.abs(ea - w) > 0.00005) {
          areaCbRef.current(s, w, n, ea);
        }
      });
    };

    if ((window as any).L) {
      initLeaflet();
    } else {
      if (!document.querySelector('link[href*="leaflet.css"]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(link);
      }
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.onload = initLeaflet;
      document.head.appendChild(script);
    }

    return () => {
      leafletRef.current?.remove();
      leafletRef.current = null;
    };
  }, []);

  // Re-center map when search/geolocation changes center
  useEffect(() => {
    const map = leafletRef.current;
    if (map) map.setView([center.lat, center.lng], center.zoom, { animate: true });
  }, [center.lat, center.lng, center.zoom]);

  // Swap basemap tiles (MapTiler Maps/Tiles API)
  useEffect(() => {
    const L = (window as any).L;
    const map = leafletRef.current;
    if (!L || !map) return;
    if (baseLayerRef.current) map.removeLayer(baseLayerRef.current);
    const tile = getMapTilerTileUrl(basemap);
    baseLayerRef.current = L.tileLayer(tile.url, {
      attribution: tile.attribution,
      maxZoom: 21,
    }).addTo(map);
    baseLayerRef.current.bringToBack();
  }, [basemap]);

  // MapTiler Hillshade / Images API tileset overlay
  useEffect(() => {
    const L = (window as any).L;
    const map = leafletRef.current;
    if (!L || !map) return;
    if (overlayLayerRef.current) {
      map.removeLayer(overlayLayerRef.current);
      overlayLayerRef.current = null;
    }
    if (customImageTileset.trim()) {
      overlayLayerRef.current = L.tileLayer(getMapTilerImageTileUrl(customImageTileset.trim()), {
        opacity: 0.75, maxZoom: 21,
      }).addTo(map);
    } else if (showTerrainOverlay && HAS_MAPTILER) {
      overlayLayerRef.current = L.tileLayer(getMapTilerTilesetUrl('hillshade', 'png'), {
        opacity: 0.45, maxZoom: 18,
      }).addTo(map);
    }
  }, [showTerrainOverlay, customImageTileset]);

  // MapTiler Data API GeoJSON dataset overlay
  useEffect(() => {
    const L = (window as any).L;
    const map = leafletRef.current;
    if (!L || !map) return;
    if (dataLayerRef.current) {
      map.removeLayer(dataLayerRef.current);
      dataLayerRef.current = null;
    }
    if (customDatasetGeoJson) {
      dataLayerRef.current = L.geoJSON(customDatasetGeoJson, {
        style: { color: '#48C7F2', weight: 2, fillOpacity: 0.15 },
      }).addTo(map);
    }
  }, [customDatasetGeoJson]);

  // Render detected footprints
  useEffect(() => {
    const L = (window as any).L;
    const map = leafletRef.current;
    const grp = polyGroupRef.current;
    if (!L || !map || !grp) return;
    grp.clearLayers();
    if (!footprints.length) return;

    const allBounds: any[] = [];
    footprints.forEach((fp) => {
      const ring = fp.coordinates[0];
      if (!ring?.length) return;
      const latlngs = ring.map(([lon, lat]) => [lat, lon]);
      const poly = L.polygon(latlngs, {
        color: '#7DD3FC', weight: 2, fillColor: '#7DD3FC', fillOpacity: 0.18,
      }).addTo(grp);
      allBounds.push(poly.getBounds());
    });
    if (allBounds.length) {
      let merged = allBounds[0];
      for (let i = 1; i < allBounds.length; i++) merged = merged.extend(allBounds[i]);
      map.fitBounds(merged, { padding: [50, 50], maxZoom: 19 });
    }
  }, [footprints]);

  // Render Draw Building vertices
  useEffect(() => {
    const L = (window as any).L;
    const grp = drawGroupRef.current;
    if (!L || !grp) return;
    grp.clearLayers();
    if (!drawPoints.length) return;
    const latlngs = drawPoints.map(([lon, lat]) => [lat, lon]);
    if (latlngs.length >= 2) {
      L.polyline(latlngs, { color: '#F5A623', weight: 2, dashArray: '4 4' }).addTo(grp);
    }
    latlngs.forEach((pt, idx) => {
      L.circleMarker(pt, {
        radius: idx === 0 ? 6 : 4,
        color: idx === 0 ? '#7DD3FC' : '#F5A623',
        fillColor: '#050509',
        fillOpacity: 1,
      }).addTo(grp);
    });
  }, [drawPoints]);

  return (
    <div className="relative w-full h-full">
      <div ref={mapElRef} className="w-full h-full" />
      {selectionMode === 'area' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[400] hud-panel px-3 py-1 pointer-events-none">
          <span className="hud-label text-[#7DD3FC] text-[10px]">DRAG A BOX ON THE MAP TO SCAN ALL BUILDINGS</span>
        </div>
      )}
      {selectionMode === 'draw' && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[400] hud-panel px-3 py-1 pointer-events-none">
          <span className="hud-label text-[#F5A623] text-[10px]">
            CLICK CORNERS TO OUTLINE BUILDING ({drawPoints.length} PTS)
          </span>
        </div>
      )}
    </div>
  );
};

// ─── Google Maps Engine wrapper ───────────────────────────────────────────────
const GoogleMapsEngine: React.FC<{
  basemap: BasemapStyle;
  center: { lat: number; lng: number; zoom: number };
  onMapClick: (lat: number, lng: number) => void;
  selectedLatLng: { lat: number; lng: number } | null;
}> = ({ basemap, center, onMapClick, selectedLatLng }) => {
  const mapTypeId =
    basemap === 'satellite' ? 'hybrid' :
    basemap === 'topo' ? 'terrain' :
    basemap === 'street' ? 'roadmap' : 'roadmap';

  return (
    <APIProvider apiKey={GOOGLE_KEY}>
      <GoogleMap
        defaultCenter={{ lat: center.lat, lng: center.lng }}
        center={{ lat: center.lat, lng: center.lng }}
        zoom={center.zoom}
        mapTypeId={mapTypeId}
        gestureHandling="greedy"
        disableDefaultUI={false}
        mapId="buildguard_urban_map"
        onClick={(ev: any) => {
          const ll = ev?.detail?.latLng;
          if (ll) onMapClick(ll.lat, ll.lng);
        }}
        style={{ width: '100%', height: '100%' }}
      >
        {selectedLatLng && <AdvancedMarker position={selectedLatLng} />}
      </GoogleMap>
    </APIProvider>
  );
};

// ─── Main AddSitePage ─────────────────────────────────────────────────────────
const AddSitePage: React.FC = () => {
  const navigate = useNavigate();
  const {
    basemap, setBasemap, selectionMode, setSelectionMode,
    pendingFootprint, pendingLatLng, setPendingFootprint, addSite, setError,
  } = useUrbanScanStore();

  const [engine, setEngine] = useState<MapEngine>(HAS_MAPTILER ? 'maptiler' : 'google');
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number; zoom: number }>({
    lat: 40.4168, lng: -3.7038, zoom: 16,
  });
  const [geoLabel, setGeoLabel] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeoResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [fetchingFP, setFetchingFP] = useState(false);

  // Multi-building area scan & manual draw
  const [areaFootprints, setAreaFootprints] = useState<BuildingFootprint[]>([]);
  const [drawPoints, setDrawPoints] = useState<[number, number][]>([]);

  // MapTiler Data / Images / Tiles overlays
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [showTerrainOverlay, setShowTerrainOverlay] = useState(false);
  const [customImageTileset, setCustomImageTileset] = useState('');
  const [customDatasetId, setCustomDatasetId] = useState('');
  const [customDatasetGeoJson, setCustomDatasetGeoJson] = useState<any | null>(null);
  const [ogcStatus, setOgcStatus] = useState<string>('');

  // Confirm panel state
  const [siteName, setSiteName] = useState('');
  const [resolvedAddress, setResolvedAddress] = useState('');
  const [floorsOverride, setFloorsOverride] = useState<number | ''>('');
  const [floorHeightM, setFloorHeightM] = useState(3);
  const [roofType, setRoofType] = useState<RoofType>('flat');
  const [saving, setSaving] = useState(false);

  // Startup: MapTiler IP Geolocation + OGC Conformance probe
  useEffect(() => {
    geolocateByIp().then((g) => {
      if (g.source === 'maptiler-geolocation') {
        setMapCenter({ lat: g.lat, lng: g.lng, zoom: 15 });
        setGeoLabel(`${g.city}${g.country ? `, ${g.country}` : ''}`);
      }
    });
    checkMapTilerOgcAndAssets().then((info) => {
      if (info.mapsApi) {
        setOgcStatus(`MapTiler Maps${info.spritesAndFonts ? '+Sprites/Fonts' : ''}${info.ogcConformance ? '+OGC' : ''}`);
      }
    });
  }, []);

  const handleLocateMe = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setMapCenter({ lat: pos.coords.latitude, lng: pos.coords.longitude, zoom: 17 });
          setGeoLabel('GPS Lock');
        },
        async () => {
          const ip = await geolocateByIp();
          setMapCenter({ lat: ip.lat, lng: ip.lng, zoom: 15 });
          setGeoLabel(ip.city);
        },
        { timeout: 5000 }
      );
    } else {
      geolocateByIp().then((ip) => {
        setMapCenter({ lat: ip.lat, lng: ip.lng, zoom: 15 });
        setGeoLabel(ip.city);
      });
    }
  };

  // Address search (tries backend /api/urban/geocode if logged in, falls back to direct client geocoder)
  const handleSearch = async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      let results: GeoResult[] = [];
      if (localStorage.getItem('buildguard_token')) {
        try {
          const r = await urbanAPI.geocode(searchQuery);
          results = (r.data?.results ?? []).map((x: any) => ({
            lat: x.lat, lon: x.lon, displayName: x.display_name,
            type: x.type ?? 'place', importance: x.importance ?? 1, source: 'backend' as any,
          }));
        } catch { /* fallback below */ }
      }
      if (results.length === 0) results = await geocode(searchQuery);
      setSearchResults(results);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSelectResult = (r: GeoResult) => {
    setSearchResults([]);
    setSearchQuery(r.displayName);
    setResolvedAddress(r.displayName);
    setMapCenter({ lat: r.lat, lng: r.lon, zoom: 18 });
    handleMapClick(r.lat, r.lon, r.displayName);
  };

  // Map click -> Draw corner OR Fetch footprint + Reverse geocode
  const handleMapClick = useCallback(async (lat: number, lng: number, knownAddress?: string) => {
    if (selectionMode === 'draw') {
      setDrawPoints((prev) => [...prev, [lng, lat]]);
      return;
    }

    setAreaFootprints([]);
    setFetchingFP(true);
    setPendingFootprint(null, null);
    try {
      const hasToken = !!localStorage.getItem('buildguard_token');
      const [fp, revAddr] = await Promise.all([
        hasToken
          ? urbanAPI.footprint(lat, lng).then((r) => (r.data?.footprints?.[0] as BuildingFootprint | undefined) ?? null).catch(() => fetchFootprintAtPoint(lat, lng))
          : fetchFootprintAtPoint(lat, lng),
        knownAddress
          ? Promise.resolve(knownAddress)
          : hasToken
            ? urbanAPI.reverseGeocode(lat, lng).then((r) => r.data?.address as string).catch(() => reverseGeocode(lat, lng))
            : reverseGeocode(lat, lng),
      ]);
      const addrText = revAddr || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      setResolvedAddress(addrText);

      if (fp) {
        setPendingFootprint(fp, { lat, lng });
        setSiteName(
          fp.properties.name ??
          (fp.properties['addr:street']
            ? `${fp.properties['addr:street']} ${fp.properties['addr:housenumber'] ?? ''}`.trim()
            : addrText.split(',')[0])
        );
      } else {
        const delta = 0.0001;
        const synthetic: BuildingFootprint = {
          id: `manual-${Date.now()}`,
          coordinates: [[
            [lng - delta, lat - delta * 0.75],
            [lng + delta, lat - delta * 0.75],
            [lng + delta, lat + delta * 0.75],
            [lng - delta, lat + delta * 0.75],
            [lng - delta, lat - delta * 0.75],
          ]],
          properties: {
            source: 'manual',
            area_m2: 300,
            floors: 2,
            approx_height_m: 6,
            envelope_w: 22,
            envelope_d: 15,
          },
        };
        setPendingFootprint(synthetic, { lat, lng });
        setSiteName(addrText.split(',')[0] || 'Custom Location');
      }
    } catch {
      setError('Could not fetch footprint. Try a different location.');
    } finally {
      setFetchingFP(false);
    }
  }, [selectionMode, setPendingFootprint, setError]);

  // Area Scan handler
  const handleAreaSelect = useCallback(async (south: number, west: number, north: number, east: number) => {
    setFetchingFP(true);
    setPendingFootprint(null, null);
    try {
      const hasToken = !!localStorage.getItem('buildguard_token');
      const fps = hasToken
        ? await urbanAPI.footprintBbox(south, west, north, east)
            .then((r) => (r.data?.footprints as BuildingFootprint[]) ?? [])
            .catch(() => fetchFootprintsInBbox(south, west, north, east))
        : await fetchFootprintsInBbox(south, west, north, east);
      if (fps.length > 0) {
        const cLat = (south + north) / 2;
        const cLng = (west + east) / 2;
        const addr = (await reverseGeocode(cLat, cLng)) ?? `${cLat.toFixed(4)}, ${cLng.toFixed(4)}`;
        setAreaFootprints(fps);
        setPendingFootprint(fps[0], { lat: cLat, lng: cLng });
        setResolvedAddress(addr);
        setSiteName(`${addr.split(',')[0]} · ${fps.length} buildings`);
      } else {
        setError('No OSM buildings found in dragged area.');
      }
    } catch {
      setError('Area scan timed out. Try a smaller box.');
    } finally {
      setFetchingFP(false);
    }
  }, [setPendingFootprint, setError]);

  // Close drawn polygon
  const handleFinishDraw = async () => {
    if (drawPoints.length < 3) return;
    const closed: [number, number][] = [...drawPoints, drawPoints[0]];
    const area_m2 = polygonAreaM2(closed);
    const lons = closed.map((p) => p[0]);
    const lats = closed.map((p) => p[1]);
    const cLng = lons.reduce((a, b) => a + b, 0) / lons.length;
    const cLat = lats.reduce((a, b) => a + b, 0) / lats.length;
    const envW = Math.round((Math.max(...lons) - Math.min(...lons)) * 111320 * Math.cos((cLat * Math.PI) / 180));
    const envD = Math.round((Math.max(...lats) - Math.min(...lats)) * 111320);

    const fp: BuildingFootprint = {
      id: `drawn-${Date.now()}`,
      coordinates: [closed],
      properties: {
        source: 'manual',
        area_m2: Math.round(area_m2),
        floors: 2,
        approx_height_m: 6,
        envelope_w: Math.max(4, envW),
        envelope_d: Math.max(4, envD),
      },
    };
    const rev = await reverseGeocode(cLat, cLng);
    setResolvedAddress(rev ?? `${cLat.toFixed(5)}, ${cLng.toFixed(5)}`);
    setSiteName(rev?.split(',')[0] ?? 'Drawn Building');
    setPendingFootprint(fp, { lat: cLat, lng: cLng });
    setDrawPoints([]);
    setSelectionMode('click');
  };

  // Load MapTiler Data API GeoJSON dataset
  const handleLoadDatasetOverlay = async () => {
    if (!customDatasetId.trim()) {
      setCustomDatasetGeoJson(null);
      return;
    }
    const gj = await fetchMapTilerDataset(customDatasetId.trim());
    if (gj) setCustomDatasetGeoJson(gj);
  };

  // Save site (enriching with Static Maps URL + Elevation API + Coordinates API)
  const handleSave = async () => {
    if (!pendingFootprint || !pendingLatLng) return;
    setSaving(true);
    try {
      const fpList = areaFootprints.length > 1 ? areaFootprints : null;
      const fp = pendingFootprint;
      const floors = floorsOverride !== '' ? Number(floorsOverride) : (fp.properties.floors ?? 2);
      let id = `site-${Date.now()}`;
      const [elevRes, utmRes] = await Promise.all([
        fetchElevation(pendingLatLng.lat, pendingLatLng.lng),
        transformToUtm(pendingLatLng.lat, pendingLatLng.lng),
      ]);

      const staticThumb = getStaticMapUrl(pendingLatLng.lat, pendingLatLng.lng, 18, 420, 220, 'hybrid') ?? undefined;
      const footprintPayload = fpList
        ? fpList.map((b) => ({ ...b, properties: { ...b.properties, floors: floorsOverride !== '' ? Number(floorsOverride) : (b.properties.floors ?? 2) } }))
        : { ...fp, properties: { ...fp.properties, floors } };

      const tags: string[] = [];
      if (fpList) tags.push(`ZONE (${fpList.length} bldgs)`);
      const srcMap: Record<string, string> = {
        catastro: 'Spanish Cadastre',
        fema: 'FEMA USA',
        osm: 'OSM',
        manual: 'Manual outline',
      };
      tags.push(srcMap[fp.properties.source ?? 'manual'] ?? 'OSM');
      if (HAS_MAPTILER) tags.push('MapTiler');
      if (HAS_GOOGLE) tags.push('Google');

      const newSite = {
        id,
        name: siteName || 'Unnamed Site',
        address: resolvedAddress || searchQuery || `${pendingLatLng.lat.toFixed(5)}, ${pendingLatLng.lng.toFixed(5)}`,
        lat: pendingLatLng.lat,
        lng: pendingLatLng.lng,
        footprint: footprintPayload,
        roofType,
        floorHeightM,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        thumbnailDataUrl: staticThumb,
        sourceTag: tags,
        buildingType: fp.properties.building ?? 'yes',
        elevationM: elevRes.elevationM,
        utmCoords: utmRes,
      };

      if (localStorage.getItem('buildguard_token')) {
        try {
          const res = await urbanAPI.createSite({
            name: newSite.name,
            address: newSite.address,
            lat: newSite.lat,
            lng: newSite.lng,
            footprint_json: JSON.stringify(footprintPayload),
            roof_type: roofType,
            floor_height_m: floorHeightM,
            source_tags: tags.join(','),
            building_type: newSite.buildingType,
          });
          if (res.data?.id) newSite.id = res.data.id;
        } catch { /* fallback to local Zustand copy */ }
      }

      addSite(newSite);

      setPendingFootprint(null, null);
      setAreaFootprints([]);
      navigate(`/urban-scan/site/${newSite.id}`);
    } finally {
      setSaving(false);
    }
  };

  const activeFootprints = areaFootprints.length > 0 ? areaFootprints : (pendingFootprint ? [pendingFootprint] : []);
  const floors = pendingFootprint?.properties.floors ?? 2;
  const totalArea = activeFootprints.reduce((s, f) => s + (f.properties.area_m2 ?? 0), 0);

  return (
    <div className="flex flex-col h-full bg-[#050509]">
      {/* ── Top bar ── */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-2 bg-[#0B1020] border-b border-[rgba(125,211,252,0.2)] shrink-0">
        <button onClick={() => navigate('/urban-scan')}
          className="hud-btn text-xs flex items-center gap-1 py-1 px-2">
          <ArrowLeft className="w-3 h-3" /> MY SITES
        </button>
        <span className="hud-label text-[#7DD3FC]">◉ ADD SITE</span>

        <span className="text-[10px] text-text-muted font-mono flex-1 truncate">
          {HAS_MAPTILER && HAS_GOOGLE ? '📡 MAPTILER + GOOGLE SPATIAL APIS ACTIVE' : HAS_MAPTILER ? '📡 MAPTILER PUBLIC APIS' : '🗺 OSM'}
          {geoLabel ? ` · ${geoLabel}` : ''}
        </span>

        {/* Map provider switch (MapTiler Tiles/Maps vs Google Maps JS API) */}
        <div className="flex gap-1 border border-[rgba(125,211,252,0.2)] p-0.5 rounded-sm">
          <button
            onClick={() => setEngine('maptiler')}
            className={`text-[10px] px-2 py-0.5 font-mono ${engine === 'maptiler' ? 'bg-[#7DD3FC] text-[#050509] font-bold' : 'text-[#7DD3FC]'}`}
          >
            MAPTILER
          </button>
          {HAS_GOOGLE && (
            <button
              onClick={() => setEngine('google')}
              className={`text-[10px] px-2 py-0.5 font-mono ${engine === 'google' ? 'bg-[#7DD3FC] text-[#050509] font-bold' : 'text-[#7DD3FC]'}`}
            >
              GOOGLE
            </button>
          )}
        </div>

        {/* Basemap switcher */}
        <div className="flex gap-1">
          {BASEMAPS.map((b) => (
            <button key={b.value}
              onClick={() => setBasemap(b.value)}
              className={`text-[10px] px-2 py-1 font-mono border transition-all ${
                basemap === b.value
                  ? 'bg-[#7DD3FC] text-[#050509] border-[#7DD3FC]'
                  : 'border-[rgba(125,211,252,0.3)] text-[#7DD3FC] hover:border-[#7DD3FC]'
              }`}>
              {b.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Mode & Search bar ── */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-1.5 bg-[#0E1428] border-b border-[rgba(125,211,252,0.1)] shrink-0">
        <span className="text-[9px] text-text-muted font-mono">MODE:</span>
        {(['click', 'area', 'draw'] as const).map((m) => (
          <button key={m}
            onClick={() => {
              setSelectionMode(m);
              if (m !== 'draw') setDrawPoints([]);
              if (m !== 'click' && engine === 'google') setEngine('maptiler');
            }}
            className={`text-[10px] px-2 py-0.5 font-mono border transition-all flex items-center gap-1 ${
              selectionMode === m
                ? 'bg-[rgba(125,211,252,0.15)] border-[#7DD3FC] text-[#7DD3FC]'
                : 'border-[rgba(125,211,252,0.2)] text-text-muted hover:border-[rgba(125,211,252,0.4)]'
            }`}>
            {m === 'click' && <MousePointer className="w-2.5 h-2.5" />}
            {m === 'area' && <Box className="w-2.5 h-2.5" />}
            {m === 'draw' && <MapIcon className="w-2.5 h-2.5" />}
            {m === 'click' ? 'SINGLE CLICK' : m === 'area' ? 'AREA SCAN (DRAG)' : 'DRAW BUILDING'}
          </button>
        ))}

        {selectionMode === 'draw' && drawPoints.length >= 3 && (
          <button onClick={handleFinishDraw} className="hud-btn-amber text-[10px] px-2 py-0.5">
            ✓ CLOSE POLYGON ({drawPoints.length})
          </button>
        )}

        {/* Address search */}
        <div className="flex-1 min-w-[220px] relative ml-2">
          <div className="flex">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Search address (Google + MapTiler Geocoding)…"
              className="flex-1 bg-[#0B1020] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] text-xs px-3 py-1 font-mono placeholder:text-text-muted focus:outline-none focus:border-[#7DD3FC]"
            />
            <button onClick={handleSearch}
              className="bg-[rgba(125,211,252,0.1)] border border-[rgba(125,211,252,0.3)] border-l-0 px-2 hover:bg-[rgba(125,211,252,0.2)] transition-colors">
              {searching ? <div className="w-3 h-3 border border-[#7DD3FC] border-t-transparent rounded-full animate-spin" />
                : <Search className="w-3 h-3 text-[#7DD3FC]" />}
            </button>
          </div>
          {searchResults.length > 0 && (
            <div className="absolute top-full left-0 right-0 z-[500] bg-[#0B1020] border border-[rgba(125,211,252,0.3)] max-h-52 overflow-y-auto shadow-lg">
              {searchResults.slice(0, 6).map((r, i) => (
                <button key={i} onClick={() => handleSelectResult(r)}
                  className="w-full text-left px-3 py-2 text-xs font-mono text-[#7DD3FC] hover:bg-[rgba(125,211,252,0.1)] border-b border-[rgba(125,211,252,0.1)] last:border-0 flex items-center justify-between gap-2">
                  <span className="truncate">{r.displayName}</span>
                  {r.source && <span className="text-[9px] text-text-muted uppercase shrink-0">{r.source}</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Geolocation & Tiles/Data Layer Toggle */}
        <button onClick={handleLocateMe} className="hud-btn-blue text-[10px] px-2 py-1 flex items-center gap-1" title="Geolocation API">
          <Crosshair className="w-3 h-3" /> LOCATE
        </button>
        <button
          onClick={() => setShowLayerMenu((v) => !v)}
          className={`hud-btn text-[10px] px-2 py-1 flex items-center gap-1 ${showLayerMenu ? 'active' : ''}`}
          title="MapTiler Tiles / Data / Images Layers"
        >
          <Layers className="w-3 h-3" /> LAYERS
        </button>
      </div>

      {/* ── Optional MapTiler Tiles / Data / Images Overlay Panel ── */}
      {showLayerMenu && (
        <div className="px-4 py-2 bg-[#0B1020] border-b border-[rgba(125,211,252,0.2)] flex flex-wrap items-center gap-3 text-[10px] font-mono">
          <label className="flex items-center gap-1.5 text-[#7DD3FC] cursor-pointer">
            <input
              type="checkbox"
              checked={showTerrainOverlay}
              onChange={(e) => setShowTerrainOverlay(e.target.checked)}
              className="accent-[#7DD3FC]"
            />
            TERRAIN HILLSHADE (TILES API)
          </label>
          <div className="flex items-center gap-1">
            <span className="text-text-muted">IMAGES TILESET ID:</span>
            <input
              value={customImageTileset}
              onChange={(e) => setCustomImageTileset(e.target.value)}
              placeholder="e.g. drone-ortho-uuid"
              className="bg-[#0E1428] border border-[rgba(125,211,252,0.25)] px-2 py-0.5 text-[#7DD3FC] w-36"
            />
          </div>
          <div className="flex items-center gap-1">
            <span className="text-text-muted">DATA API GEOJSON ID:</span>
            <input
              value={customDatasetId}
              onChange={(e) => setCustomDatasetId(e.target.value)}
              placeholder="dataset uuid"
              className="bg-[#0E1428] border border-[rgba(125,211,252,0.25)] px-2 py-0.5 text-[#7DD3FC] w-36"
            />
            <button onClick={handleLoadDatasetOverlay} className="hud-btn px-2 py-0.5">LOAD</button>
          </div>
        </div>
      )}

      {/* ── Main area ── */}
      <div className="flex flex-1 min-h-0">
        <div className="relative flex-1 min-h-0">
          {fetchingFP && (
            <div className="absolute inset-0 z-[450] flex items-center justify-center bg-black/40 pointer-events-none">
              <div className="hud-panel p-4 flex items-center gap-3">
                <div className="w-5 h-5 border-2 border-[#7DD3FC] border-t-transparent rounded-full animate-spin" />
                <span className="hud-label text-[#7DD3FC] text-sm">FETCHING FOOTPRINT &amp; ADDRESS…</span>
              </div>
            </div>
          )}

          {engine === 'google' && HAS_GOOGLE ? (
            <GoogleMapsEngine
              basemap={basemap}
              center={mapCenter}
              onMapClick={(lat, lng) => handleMapClick(lat, lng)}
              selectedLatLng={pendingLatLng}
            />
          ) : (
            <MapTilerLeafletMap
              basemap={basemap}
              center={mapCenter}
              onMapClick={(lat, lng) => handleMapClick(lat, lng)}
              onAreaSelect={handleAreaSelect}
              footprints={activeFootprints}
              drawPoints={drawPoints}
              selectionMode={selectionMode}
              showTerrainOverlay={showTerrainOverlay}
              customImageTileset={customImageTileset}
              customDatasetGeoJson={customDatasetGeoJson}
            />
          )}

          {/* Data source & OGC honesty note */}
          <div className="absolute bottom-2 left-2 z-[400] flex items-center gap-1.5 bg-[#050509]/85 px-2 py-1 border border-[rgba(125,211,252,0.2)]">
            <span className="hud-badge-official text-[9px] px-1.5 py-0.5">✓ OFFICIAL</span>
            <span className="text-[9px] text-text-muted font-mono">
              Cadastre (ES) · FEMA (US) · OSM · {ogcStatus || 'MapTiler/Google'}
            </span>
          </div>
        </div>

        {/* ── Confirm panel (shows when footprint selected) ── */}
        {pendingFootprint && (
          <div className="w-76 sm:w-80 shrink-0 bg-[#0B1020] border-l border-[rgba(125,211,252,0.2)] flex flex-col overflow-y-auto">
            <div className="p-4 border-b border-[rgba(125,211,252,0.1)]">
              <div className="hud-label text-[#7DD3FC] mb-3 flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5" /> CONFIRM SITE
              </div>

              {pendingLatLng && (
                (() => {
                  const thumb = getStaticMapUrl(pendingLatLng.lat, pendingLatLng.lng, 18, 360, 150, 'hybrid');
                  return thumb ? (
                    <div className="mb-3 border border-[rgba(125,211,252,0.25)] overflow-hidden rounded-sm">
                      <img src={thumb} alt="Static preview" className="w-full h-24 object-cover" />
                    </div>
                  ) : null;
                })()
              )}

              <div className="grid grid-cols-2 gap-2 mb-3">
                <div className="corner-bracket p-2">
                  <div className="hud-label text-[8px] text-text-muted">
                    {areaFootprints.length > 1 ? `ZONE (${areaFootprints.length} BLDGS)` : 'FOOTPRINT'}
                  </div>
                  <div className="hud-stat-value text-sm">{Math.round(totalArea)} <span className="text-xs">m²</span></div>
                </div>
                <div className="corner-bracket p-2">
                  <div className="hud-label text-[8px] text-text-muted">FLOORS</div>
                  <div className="hud-stat-value text-sm">{floors}</div>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="hud-label text-[9px] text-text-muted block mb-1">SITE NAME</label>
                  <input value={siteName} onChange={(e) => setSiteName(e.target.value)}
                    className="w-full bg-[#0E1428] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] text-xs px-2 py-1.5 font-mono focus:outline-none focus:border-[#7DD3FC]" />
                </div>

                <div>
                  <label className="hud-label text-[9px] text-text-muted block mb-1">FLOORS (OVERRIDE)</label>
                  <input type="number" min={1} max={200}
                    value={floorsOverride}
                    onChange={(e) => setFloorsOverride(e.target.value ? Number(e.target.value) : '')}
                    placeholder={String(floors)}
                    className="w-full bg-[#0E1428] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] text-xs px-2 py-1.5 font-mono focus:outline-none focus:border-[#7DD3FC]" />
                </div>

                <div>
                  <label className="hud-label text-[9px] text-text-muted block mb-1">FLOOR HEIGHT (m)</label>
                  <input type="number" min={2} max={10} step={0.5}
                    value={floorHeightM}
                    onChange={(e) => setFloorHeightM(Number(e.target.value))}
                    className="w-full bg-[#0E1428] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] text-xs px-2 py-1.5 font-mono focus:outline-none focus:border-[#7DD3FC]" />
                </div>

                <div>
                  <label className="hud-label text-[9px] text-text-muted block mb-1">ROOF TYPE</label>
                  <div className="grid grid-cols-2 gap-1">
                    {ROOF_OPTIONS.map((r) => (
                      <button key={r.value} onClick={() => setRoofType(r.value)}
                        className={`text-[9px] py-1 font-mono border transition-all ${
                          roofType === r.value
                            ? 'bg-[rgba(125,211,252,0.15)] border-[#7DD3FC] text-[#7DD3FC]'
                            : 'border-[rgba(125,211,252,0.2)] text-text-muted'
                        }`}>
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  <span className={pendingFootprint.properties.source !== 'manual' ? 'hud-badge-official text-[9px] px-1.5 py-0.5' : 'hud-badge-estimate text-[9px] px-1.5 py-0.5'}>
                    {pendingFootprint.properties.source === 'catastro'
                      ? '✓ SPANISH CADASTRE'
                      : pendingFootprint.properties.source === 'fema'
                        ? '✓ FEMA USA STRUCTURES'
                        : pendingFootprint.properties.source === 'osm'
                          ? '✓ OSM DATA'
                          : '≈ MANUAL'}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 mt-auto space-y-2">
              <button onClick={handleSave} disabled={saving}
                className="w-full hud-btn flex items-center justify-center gap-2 py-2 text-sm disabled:opacity-50">
                {saving
                  ? <div className="w-4 h-4 border-2 border-[#7DD3FC] border-t-transparent rounded-full animate-spin" />
                  : <Check className="w-4 h-4" />}
                {saving ? 'SAVING…' : 'CONFIRM & VIEW 3D'}
              </button>
              <button onClick={() => { setPendingFootprint(null, null); setAreaFootprints([]); }}
                className="w-full hud-btn-red flex items-center justify-center gap-2 py-1.5 text-xs">
                <X className="w-3 h-3" /> CLEAR
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AddSitePage;
