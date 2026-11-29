/**
 * ParcelFeaturesPanel.tsx — Detects nearby OSM parcel features + MapTiler Data/GeoJSON export
 */
import React, { useState } from 'react';
import { Search, Download, Database } from 'lucide-react';
import type { ParcelFeature, UrbanSite } from '../types/urban.types';
import { siteToGeoJson, fetchMapTilerDataset, HAS_MAPTILER } from '../services/maptilerService';

interface Props {
  site: UrbanSite;
}

export const ParcelFeaturesPanel: React.FC<Props> = ({ site }) => {
  const [features, setFeatures] = useState<ParcelFeature[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [datasetId, setDatasetId] = useState('');
  const [datasetCount, setDatasetCount] = useState<number | null>(null);

  const detectFeatures = async () => {
    setScanning(true);
    try {
      const q = `[out:json][timeout:15];
(
  node["amenity"](around:120,${site.lat},${site.lng});
  way["amenity"="parking"](around:120,${site.lat},${site.lng});
  way["leisure"~"swimming_pool|garden|pitch"](around:120,${site.lat},${site.lng});
  way["building"~"garage|garages"](around:120,${site.lat},${site.lng});
  node["power"="generator"](around:120,${site.lat},${site.lng});
);
out center 25;`;
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(q)}`,
      });
      if (res.ok) {
        const d = await res.json();
        const parsed: ParcelFeature[] = (d.elements ?? []).slice(0, 12).map((el: any) => ({
          id: `${el.type}-${el.id}`,
          category:
            el.tags?.leisure ??
            el.tags?.amenity ??
            el.tags?.building ??
            el.tags?.power ??
            'feature',
          name: el.tags?.name,
          lat: el.lat ?? el.center?.lat ?? site.lat,
          lng: el.lon ?? el.center?.lon ?? site.lng,
        }));
        setFeatures(parsed);
      }
      setScanned(true);
    } catch {
      setScanned(true);
    } finally {
      setScanning(false);
    }
  };

  const handleExportGeoJson = () => {
    const gj = siteToGeoJson(site);
    const blob = new Blob([JSON.stringify(gj, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${site.name.replace(/\s+/g, '_')}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadDataset = async () => {
    if (!datasetId.trim()) return;
    const d = await fetchMapTilerDataset(datasetId.trim());
    setDatasetCount(Array.isArray(d?.features) ? d.features.length : 0);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-[#48C7F2]" />
        <p className="hud-label text-[10px] text-[#48C7F2]">PARCEL FEATURES · OSM</p>
        <span className="hud-badge-official ml-auto">OSM</span>
      </div>

      <p className="text-[10px] text-text-muted leading-snug">
        Detects pool, garden, parking, garage &amp; solar features around the parcel from OpenStreetMap.
      </p>

      <button
        onClick={detectFeatures}
        disabled={scanning}
        className="hud-btn hud-btn-blue w-full flex items-center justify-center gap-1.5 py-1.5 text-[10px]"
      >
        <Search className="w-3 h-3" />
        {scanning ? 'SCANNING OSM…' : 'DETECT PARCEL FEATURES'}
      </button>

      {scanned && (
        <div className="space-y-1 max-h-28 overflow-y-auto">
          {features.length === 0 ? (
            <p className="text-[10px] text-text-muted italic">No mapped parcel features within 120m.</p>
          ) : (
            features.map((f) => (
              <div key={f.id} className="flex items-center justify-between text-[10px] border-b border-[rgba(79,195,247,0.12)] py-0.5">
                <span className="font-mono text-[#48C7F2] uppercase">{f.category}</span>
                <span className="text-text-muted truncate max-w-[130px]">{f.name ?? 'Unnamed'}</span>
              </div>
            ))
          )}
        </div>
      )}

      {/* MapTiler Data API GeoJSON Export & Dataset Check */}
      <div className="pt-1 space-y-1.5">
        <button
          onClick={handleExportGeoJson}
          className="hud-btn w-full flex items-center justify-center gap-1.5 py-1 text-[10px]"
        >
          <Download className="w-3 h-3" /> EXPORT GEOJSON (DATA API)
        </button>

        {HAS_MAPTILER && (
          <div className="flex gap-1">
            <input
              value={datasetId}
              onChange={(e) => setDatasetId(e.target.value)}
              placeholder="MapTiler Dataset ID…"
              className="flex-1 bg-[#11152F] border border-[rgba(125,211,252,0.2)] text-[#7DD3FC] text-[10px] px-2 py-1 font-mono"
            />
            <button
              onClick={handleLoadDataset}
              className="hud-btn px-2 py-1 text-[10px]"
              title="Query MapTiler Data API"
            >
              <Database className="w-3 h-3" />
            </button>
          </div>
        )}
        {datasetCount !== null && (
          <p className="text-[9px] font-mono text-[#7DD3FC]">
            MapTiler Data API: {datasetCount} GeoJSON feature(s) loaded
          </p>
        )}
      </div>
    </div>
  );
};

export default ParcelFeaturesPanel;
