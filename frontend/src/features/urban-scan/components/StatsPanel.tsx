import React from 'react';
import { Info } from 'lucide-react';
import type { BuildingFootprint } from '../types/urban.types';

interface StatsPanelProps {
  siteName: string;
  address: string;
  footprint: BuildingFootprint | null;
  totalFootprintM2?: number;
  buildingCount?: number;
  floors: number;
  floorHeightM: number;
  elevationM?: number;
  utmZone?: string;
  utmEasting?: number;
  utmNorthing?: number;
}

function CornerCard({ label, value, unit, source }: { label: string; value: string | number; unit?: string; source?: 'official' | 'estimate' }) {
  return (
    <div className="corner-bracket p-3 bg-[#11152F] rounded-sm">
      <p className="hud-label text-[10px] text-[rgba(125,211,252,0.6)] mb-1">{label}</p>
      <div className="flex items-baseline gap-1">
        <span className="hud-stat-value text-xl">{value}</span>
        {unit && <span className="text-[10px] text-text-muted">{unit}</span>}
      </div>
      {source && (
        <span className={source === 'official' ? 'hud-badge-official mt-1 inline-block' : 'hud-badge-estimate mt-1 inline-block'}>
          {source === 'official' ? '✓ OFFICIAL' : '≈ ESTIMATE'}
        </span>
      )}
    </div>
  );
}

export const StatsPanel: React.FC<StatsPanelProps> = ({
  siteName, address, footprint, totalFootprintM2, buildingCount = 1, floors, floorHeightM,
  elevationM, utmZone, utmEasting, utmNorthing,
}) => {
  const fp = footprint?.properties;
  const area = (totalFootprintM2 && totalFootprintM2 > 0) ? totalFootprintM2 : (fp?.area_m2 ?? 0);
  const builtArea = area * floors;
  const basements = fp?.basements ?? 0;
  const height = floors * floorHeightM;
  const envW = fp?.envelope_w ?? 0;
  const envD = fp?.envelope_d ?? 0;
  const use = fp?.building ?? 'Unknown';
  const sourceCode = fp?.source === 'catastro' ? 'CADASTRE ES' : fp?.source === 'fema' ? 'FEMA USA' : fp?.source === 'manual' ? 'MANUAL' : 'OSM';
  const isOfficial = fp?.source !== 'manual';

  return (
    <div className="flex flex-col gap-3">
      {/* Site breadcrumb */}
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="hud-heading text-base text-[#EAF6FF] leading-tight truncate">{siteName || 'UNNAMED SITE'}</p>
          {buildingCount > 1 && (
            <span className="hud-badge-official shrink-0">{buildingCount} BLDGS</span>
          )}
        </div>
        <p className="hud-label text-[9px] text-[rgba(125,211,252,0.5)] mt-0.5 truncate">{address}</p>
      </div>

      <div className="hud-divider" />

      {/* Stat grid */}
      <div className="grid grid-cols-2 gap-2">
        <CornerCard label="PARCEL AREA" value={area > 0 ? Math.round(area).toLocaleString() : '—'} unit="m²" source={isOfficial ? 'official' : 'estimate'} />
        <CornerCard label="BUILT AREA"  value={builtArea > 0 ? Math.round(builtArea).toLocaleString() : '—'} unit="m²" source="estimate" />
        <CornerCard label="FLOOR FOOTPRINT" value={area > 0 ? Math.round(area).toLocaleString() : '—'} unit="m²" source={isOfficial ? 'official' : 'estimate'} />
        <CornerCard
          label="FLOORS / BSMT"
          value={basements > 0 ? `${floors} (+${basements} B)` : `${floors} (+1 B1 opt)`}
          source={fp?.['building:levels'] ? 'official' : 'estimate'}
        />
      </div>

      {/* Envelope row */}
      <div className="bg-[#11152F] border border-[rgba(125,211,252,0.12)] rounded-sm p-2.5 space-y-1">
        <p className="hud-label text-[9px] text-[rgba(125,211,252,0.5)]">USE · ENVELOPE · APPROX HEIGHT</p>
        <p className="hud-mono text-[11px] text-[#EAF6FF] leading-snug capitalize">
          {use} · {envW > 0 ? `${envW}×${envD} m` : '—'} · ≈{height.toFixed(1)} m
        </p>
        {(elevationM !== undefined || utmZone) && (
          <div className="pt-1 border-t border-[rgba(125,211,252,0.08)] flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] font-mono text-[#48C7F2]">
            {elevationM !== undefined && <span>ALT {elevationM}m ASL</span>}
            {utmZone && utmEasting !== undefined && utmNorthing !== undefined && (
              <span>UTM {utmZone} {Math.round(utmEasting)}E {Math.round(utmNorthing)}N</span>
            )}
          </div>
        )}
      </div>

      {/* Honesty note */}
      <div className="flex items-start gap-2 p-2 rounded-sm bg-[rgba(79,195,247,0.06)] border border-[rgba(79,195,247,0.18)]">
        <Info className="w-3 h-3 text-[#48C7F2] shrink-0 mt-0.5" />
        <p className="text-[9px] text-[#48C7F2]/80 leading-relaxed">
          Footprint &amp; floors: <strong className="text-[#48C7F2]">{sourceCode}</strong>.
          Interior, occupancy, solar: <strong className="text-[#F5A623]">AI estimate</strong>.
        </p>
      </div>
    </div>
  );
};

export default StatsPanel;
