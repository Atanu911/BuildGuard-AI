import React from 'react';
import type { OccupancyData } from '../types/urban.types';

const BUILDING_TYPES = [
  { label: 'Residential', m2pp: 35 },
  { label: 'Office',      m2pp: 12 },
  { label: 'Retail',      m2pp: 5  },
  { label: 'Public',      m2pp: 8  },
  { label: 'Industrial',  m2pp: 20 },
  { label: 'Hotel',       m2pp: 25 },
  { label: 'Education',   m2pp: 4  },
  { label: 'Healthcare',  m2pp: 10 },
];

interface OccupancyPanelProps {
  builtAreaM2: number;
  occupancy: OccupancyData | null;
  onUpdate: (type: string, m2pp: number) => void;
}

export const OccupancyPanel: React.FC<OccupancyPanelProps> = ({
  builtAreaM2, occupancy, onUpdate,
}) => {
  const [type, setType] = React.useState('Residential');
  const [m2pp, setM2pp] = React.useState(35);

  const handleTypeChange = (t: string) => {
    const bt = BUILDING_TYPES.find((b) => b.label === t);
    const pp = bt?.m2pp ?? 35;
    setType(t);
    setM2pp(pp);
    onUpdate(t, pp);
  };

  const handleM2pp = (v: number) => {
    setM2pp(v);
    onUpdate(type, v);
  };

  const estimated = m2pp > 0 ? Math.round(builtAreaM2 / m2pp) : 0;
  const maxBar = Math.max(...(occupancy?.byFloor.map((f) => f.people) ?? [1]), 1);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-[#7DD3FC]" />
        <p className="hud-label text-[10px] text-[#7DD3FC]">OCCUPANCY ANALYSIS</p>
        <span className="hud-badge-estimate ml-auto">ESTIMATE</span>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        <span className="text-text-muted">Building type</span>
        <select
          className="bg-[#11152F] border border-[rgba(125,211,252,0.25)] text-[#7DD3FC] text-[10px] rounded-sm px-1 py-0.5 font-mono w-full"
          value={type}
          onChange={(e) => handleTypeChange(e.target.value)}
        >
          {BUILDING_TYPES.map((b) => (
            <option key={b.label} value={b.label}>{b.label}</option>
          ))}
        </select>
        <span className="text-text-muted">m² / person</span>
        <input
          type="number" min={1} max={200} value={m2pp}
          onChange={(e) => handleM2pp(Number(e.target.value))}
          className="bg-[#11152F] border border-[rgba(125,211,252,0.25)] text-[#7DD3FC] text-[10px] rounded-sm px-1 py-0.5 font-mono w-full"
        />
        <span className="text-text-muted">Estimated occupants</span>
        <span className="text-[#7DD3FC] font-bold font-mono">{estimated.toLocaleString()}</span>
      </div>

      {occupancy && occupancy.byFloor.length > 0 && (
        <div className="mt-2">
          <p className="hud-label text-[9px] text-text-muted mb-1.5">BY FLOOR</p>
          <div className="space-y-1 max-h-32 overflow-y-auto pr-1">
            {occupancy.byFloor.map((f) => (
              <div key={f.label} className="flex items-center gap-2">
                <span className="hud-mono text-[9px] text-[#7DD3FC] w-8 shrink-0">{f.label}</span>
                <div className="hud-bar-track flex-1">
                  <div
                    className="hud-bar-fill"
                    style={{ width: `${(f.people / maxBar) * 100}%` }}
                  />
                </div>
                <span className="hud-mono text-[9px] text-text-muted w-16 shrink-0 text-right">
                  {f.people} ppl {f.area_m2 > 0 ? `${Math.round(f.area_m2)} m²` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default OccupancyPanel;
