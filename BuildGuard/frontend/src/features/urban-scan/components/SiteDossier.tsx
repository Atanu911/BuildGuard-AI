/**
 * SiteDossier.tsx — Full dossier report for a site
 * Print view + JSON export
 */
import React, { useState } from 'react';
import { X, Printer, Download } from 'lucide-react';
import type { UrbanSite, OccupancyData, AIAssessment, WeatherData, FloorLayout, ExitMarker } from '../types/urban.types';
import { getStaticMapUrl, siteToGeoJson } from '../services/maptilerService';
import { urbanAPI } from '@/lib/api';

interface SiteDossierProps {
  site: UrbanSite;
  occupancy: OccupancyData | null;
  assessment: AIAssessment | null;
  weather: WeatherData | null;
  floorLayouts: FloorLayout[];
  exits: ExitMarker[];
  onClose: () => void;
}

function Row({ label, value, badge }: { label: string; value: string | number; badge?: string }) {
  const badgeColor =
    badge === 'OFFICIAL' ? 'hud-badge-official' :
    badge === 'ESTIMATE' ? 'hud-badge-estimate' : '';
  return (
    <div className="flex justify-between items-center py-1 border-b border-[rgba(125,211,252,0.08)]">
      <span className="text-xs text-text-muted font-mono">{label}</span>
      <div className="flex items-center gap-2">
        <span className="text-xs text-[#7DD3FC] font-mono font-semibold">{value}</span>
        {badge && <span className={`text-[9px] px-1.5 py-0.5 rounded ${badgeColor}`}>{badge}</span>}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-6">
      <div className="hud-label text-[#7DD3FC] mb-3 flex items-center gap-2">
        <span className="text-xs">◉</span>
        {title}
      </div>
      <div className="bg-[#0E1428] border border-[rgba(125,211,252,0.15)] p-3 rounded">
        {children}
      </div>
    </div>
  );
}

const SiteDossier: React.FC<SiteDossierProps> = ({
  site, occupancy, assessment, weather, floorLayouts, exits, onClose,
}) => {
  const [pdfDownloading, setPdfDownloading] = useState(false);

  const handleServerPdfDownload = async () => {
    if (!localStorage.getItem('buildguard_token')) {
      window.print();
      return;
    }
    setPdfDownloading(true);
    try {
      const res = await urbanAPI.dossierPdf(site.id);
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${site.name.replace(/\s+/g, '_')}_dossier.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Fallback to browser print-to-PDF if site is only in localStorage
      window.print();
    } finally {
      setPdfDownloading(false);
    }
  };
  const fp = Array.isArray(site.footprint) ? site.footprint[0] : site.footprint;
  const floors = fp.properties.floors ?? 2;
  const footprintM2 = fp.properties.area_m2 ?? 0;
  const builtAreaM2 = footprintM2 * floors;
  const approxH = fp.properties.approx_height_m ?? floors * site.floorHeightM;
  const envelopeW = fp.properties.envelope_w ?? 0;
  const envelopeD = fp.properties.envelope_d ?? 0;

  const handleJsonExport = () => {
    const data = {
      generated: new Date().toISOString(),
      site: { name: site.name, address: site.address, lat: site.lat, lng: site.lng },
      building: { floors, footprintM2, builtAreaM2, approxHeightM: approxH, envelopeW, envelopeD },
      occupancy: occupancy ?? null,
      assessment: assessment ?? null,
      weather: weather ?? null,
      interiorRoomsPerFloor: floorLayouts.length > 0 ? floorLayouts[0].rooms.length : null,
      exits: exits.length,
      disclaimer: 'AI-INFERRED — not a surveyed plan; not an engineering report.',
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${site.name.replace(/\s+/g, '_')}_dossier.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleGeoJsonExport = () => {
    const gj = siteToGeoJson(site);
    const blob = new Blob([JSON.stringify(gj, null, 2)], { type: 'application/geo+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${site.name.replace(/\s+/g, '_')}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const staticAerialUrl = site.thumbnailDataUrl || getStaticMapUrl(site.lat, site.lng, 18, 640, 260, 'hybrid');

  const complexityColor =
    assessment?.complexityLabel === 'LOW'      ? '#7DD3FC' :
    assessment?.complexityLabel === 'MODERATE' ? '#F5A623' :
    assessment?.complexityLabel === 'HIGH'     ? '#FF8C00' : '#FF4D4D';

  const egressColor =
    assessment?.egressLabel === 'GOOD'       ? '#7DD3FC' :
    assessment?.egressLabel === 'ACCEPTABLE' ? '#F5A623' :
    assessment?.egressLabel === 'CONCERN'    ? '#FF8C00' : '#FF4D4D';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="bg-[#0B1020] border border-[rgba(125,211,252,0.25)] w-full max-w-3xl max-h-[90vh] flex flex-col rounded">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[rgba(125,211,252,0.2)]">
          <div>
            <div className="hud-heading text-[#7DD3FC] text-lg">URBAN SCANNER REPORT</div>
            <div className="text-xs text-text-muted font-mono">{site.name} · {site.address}</div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => window.print()} className="hud-btn text-xs flex items-center gap-1 py-1 px-3">
              <Printer className="w-3 h-3" /> PRINT
            </button>
            <button onClick={handleServerPdfDownload} disabled={pdfDownloading} className="hud-btn-amber text-xs flex items-center gap-1 py-1 px-3">
              <Download className="w-3 h-3" /> {pdfDownloading ? 'PDF…' : 'PDF'}
            </button>
            <button onClick={handleJsonExport} className="hud-btn-blue text-xs flex items-center gap-1 py-1 px-3">
              <Download className="w-3 h-3" /> JSON
            </button>
            <button onClick={handleGeoJsonExport} className="hud-btn text-xs flex items-center gap-1 py-1 px-3">
              <Download className="w-3 h-3" /> GEOJSON
            </button>
            <button onClick={onClose} className="hud-btn-red text-xs flex items-center gap-1 py-1 px-2">
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 print:p-6">
          {/* Static Aerial Reference Plate (MapTiler / Google Static Maps API) */}
          {staticAerialUrl && (
            <div className="mb-5 border border-[rgba(125,211,252,0.2)] rounded overflow-hidden bg-[#0E1428]">
              <img src={staticAerialUrl} alt={`${site.name} aerial view`} className="w-full h-44 object-cover" />
              <div className="px-3 py-1 text-[9px] font-mono text-text-muted flex justify-between">
                <span>STATIC AERIAL PLATE · {site.lat.toFixed(5)}, {site.lng.toFixed(5)}</span>
                {site.elevationM !== undefined && <span>ELEVATION: {site.elevationM} m ASL</span>}
              </div>
            </div>
          )}

          {/* Building data */}
          <Section title="BUILDING DATA · OFFICIAL / OSM DATA">
            <Row label="Name" value={site.name} badge="OFFICIAL" />
            <Row label="Address" value={site.address} badge="OFFICIAL" />
            <Row label="Coordinates (WGS84)" value={`${site.lat.toFixed(5)}, ${site.lng.toFixed(5)}`} badge="OFFICIAL" />
            {site.utmCoords && (
              <Row
                label={`Projected (EPSG:${site.utmCoords.epsg} · UTM ${site.utmCoords.zone})`}
                value={`${site.utmCoords.easting} E, ${site.utmCoords.northing} N`}
                badge="OFFICIAL"
              />
            )}
            {site.elevationM !== undefined && (
              <Row label="Ground elevation (ASL)" value={`${site.elevationM} m`} badge="OFFICIAL" />
            )}
            <Row label="Floors" value={floors} badge="OFFICIAL" />
            <Row label="Footprint" value={`${Math.round(footprintM2)} m²`} badge="OFFICIAL" />
            <Row label="Built area" value={`${Math.round(builtAreaM2)} m²`} badge="OFFICIAL" />
            <Row label="Approx. height" value={`~${Math.round(approxH)} m`} badge="OFFICIAL" />
            <Row label="Envelope (W × D)" value={`${envelopeW} × ${envelopeD} m`} badge="OFFICIAL" />
            <Row label="Data source" value={site.sourceTag.join(', ')} />
          </Section>

          {/* Occupancy */}
          {occupancy && (
            <Section title="OCCUPANCY ANALYSIS · ESTIMATE">
              <Row label="Building type" value={occupancy.buildingType} />
              <Row label="Density" value={`${occupancy.m2PerPerson} m² / person`} badge="ESTIMATE" />
              <Row label="Estimated occupants" value={occupancy.totalOccupants} badge="ESTIMATE" />
              {occupancy.byFloor.map((fl) => (
                <Row key={fl.label} label={`Floor ${fl.label}`} value={`${fl.people} ppl · ${Math.round(fl.area_m2)} m²`} badge="ESTIMATE" />
              ))}
            </Section>
          )}

          {/* AI Assessments */}
          {assessment && (
            <>
              <Section title="OPERATIONAL COMPLEXITY · AI ESTIMATE">
                <div className="mb-2">
                  <div className="flex justify-between mb-1">
                    <span className="hud-label text-xs">SCORE</span>
                    <span className="font-mono text-sm font-bold" style={{ color: complexityColor }}>
                      {assessment.operationalComplexity}/100 · {assessment.complexityLabel}
                    </span>
                  </div>
                  <div className="hud-bar-track">
                    <div className="hud-bar-fill" style={{ width: `${assessment.operationalComplexity}%`, background: complexityColor }} />
                  </div>
                </div>
                <Row label="Floors (vertical spread)" value={floors} badge="ESTIMATE" />
                {occupancy && <Row label="Occupant density" value={`${(occupancy.totalOccupants / builtAreaM2).toFixed(3)} ppl/m²`} badge="ESTIMATE" />}
                <Row label="Footprint scale" value={`${Math.round(footprintM2)} m²`} badge="ESTIMATE" />
                <Row label="Egress coverage" value={`${exits.length} exit(s)`} badge="ESTIMATE" />
              </Section>

              <Section title="EVACUATION ANALYTICS · AI ESTIMATE">
                <Row label="Predicted egress time" value={`${assessment.predictedEgressSeconds}s`} badge="ESTIMATE" />
                <Row label="Rating" value={assessment.egressLabel} />
                {occupancy && <Row label="Occupants" value={occupancy.totalOccupants} />}
                <Row label="Exits placed" value={exits.length} />
              </Section>

              <Section title="SOLAR / ENERGY POTENTIAL · AI ESTIMATE">
                <Row label="Roof plate" value={`${assessment.solar.roofPlateM2} m²`} badge="ESTIMATE" />
                <Row label="Usable for PV" value={`${assessment.solar.usablePvM2} m²`} badge="ESTIMATE" />
                <Row label="Installed power" value={`${assessment.solar.installedKwp} kWp`} badge="ESTIMATE" />
                <Row label="Annual output" value={`${assessment.solar.annualKwh.toLocaleString()} kWh/yr`} badge="ESTIMATE" />
                <Row label="Homes powered (≈)" value={assessment.solar.homesPowered} badge="ESTIMATE" />
              </Section>
            </>
          )}

          {/* Neural Architect */}
          {floorLayouts.length > 0 && (
            <Section title="NEURAL ARCHITECT · GENERATED INTERIOR · ESTIMATE">
              <Row label="Rooms / floor" value={floorLayouts[0].rooms.filter(r => r.type === 'room').length} badge="ESTIMATE" />
              <Row label="Total rooms (≈)" value={floorLayouts.reduce((s, fl) => s + fl.rooms.filter(r => r.type === 'room').length, 0)} badge="ESTIMATE" />
              <Row label="Vertical circulation" value="Stair core generated" badge="ESTIMATE" />
              <Row label="Doorways / floor" value={floorLayouts[0].doors.length} badge="ESTIMATE" />
            </Section>
          )}

          {/* Weather */}
          {weather && (
            <Section title="ENVIRONMENT (AT SCAN TIME) · OFFICIAL">
              <Row label="Temperature" value={`${weather.tempC} °C`} badge="OFFICIAL" />
              <Row label="Feels like" value={`${weather.feelsLikeC} °C`} />
              <Row label="Humidity" value={`${weather.humidity} %`} badge="OFFICIAL" />
              <Row label="Pressure" value={`${weather.pressureHpa} hPa`} badge="OFFICIAL" />
              <Row label="Wind" value={`${weather.windKmh} km/h`} badge="OFFICIAL" />
              <Row label="Source" value={weather.source} />
            </Section>
          )}

          {/* Tactical */}
          <Section title="TACTICAL & MEASUREMENTS">
            <Row label="Evacuation exit(s) placed" value={exits.length} />
          </Section>

          {/* Footer */}
          <div className="text-[9px] text-text-muted font-mono text-center mt-4 pt-3 border-t border-[rgba(125,211,252,0.1)]">
            Generated by Urban Scan 3D · BuildGuard AI · {new Date().toLocaleDateString()} ·
            AI-INFERRED — not a surveyed plan; not an engineering report.
            Formula version: {assessment?.formulaVersion ?? 'N/A'}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SiteDossier;
