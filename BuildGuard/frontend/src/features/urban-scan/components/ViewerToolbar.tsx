import React from 'react';
import type { ViewerToolState, TacticalTool } from '../types/urban.types';

interface ToolbarProps {
  tools: ViewerToolState;
  onToggle: (key: keyof ViewerToolState) => void;
  onSet: <K extends keyof ViewerToolState>(key: K, val: ViewerToolState[K]) => void;
  onSnapshot: () => void;
  onRecenter: () => void;
  onFullscreen: () => void;
  floors: number;
}

function HudBtn({
  label, active, onClick, variant = 'green', title,
}: {
  label: string; active?: boolean; onClick: () => void;
  variant?: 'green' | 'amber' | 'red' | 'blue'; title?: string;
}) {
  const cls = {
    green: 'hud-btn',
    amber: 'hud-btn hud-btn-amber',
    red:   'hud-btn hud-btn-red',
    blue:  'hud-btn hud-btn-blue',
  }[variant];
  return (
    <button
      className={cls}
      data-active={active ? 'true' : undefined}
      onClick={onClick}
      title={title ?? label}
    >
      {label}
    </button>
  );
}

export const ViewerToolbar: React.FC<ToolbarProps> = ({
  tools, onToggle, onSet, onSnapshot, onRecenter, onFullscreen, floors,
}) => {
  const floorOptions = ['all', ...Array.from({ length: floors }, (_, i) => i)];
  const tacticalSet = (t: TacticalTool) =>
    onSet('tacticalTool', tools.tacticalTool === t ? null : t);

  return (
    <div className="bg-[#11152F] border-b border-[rgba(125,211,252,0.2)] px-2 py-1.5 space-y-1 shrink-0">
      {/* Row 1 */}
      <div className="flex flex-wrap items-center gap-1">
        <HudBtn label="⬡ X-RAY"  active={tools.mode==='xray'}  onClick={() => onSet('mode','xray')}  />
        <HudBtn label="■ SOLID"  active={tools.mode==='solid'} onClick={() => onSet('mode','solid')} />
        <div className="w-px h-4 bg-[rgba(125,211,252,0.2)] mx-0.5" />
        <HudBtn label="⊟ SLABS"    active={tools.slabs}    onClick={() => onToggle('slabs')} />
        <HudBtn label="◫ EDGES"    active={tools.edges}    onClick={() => onToggle('edges')} />
        <HudBtn label="⊞ GRID"     active={tools.grid}     onClick={() => onToggle('grid')} />
        <HudBtn label="⬜ LABELS"  active={tools.labels}   onClick={() => onToggle('labels')} />
        <HudBtn label="⬡ PARCEL"   active={tools.parcel}   onClick={() => onToggle('parcel')} />
        <HudBtn label="▼ BASEMENTS" active={tools.basements} onClick={() => onToggle('basements')} />
        <div className="w-px h-4 bg-[rgba(125,211,252,0.2)] mx-0.5" />
        {/* Floor filter */}
        <span className="hud-label text-[9px] mr-0.5">FLOOR</span>
        <select
          className="hud-input bg-[#11152F] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] text-[10px] rounded-sm px-1 py-0.5 font-mono"
          value={tools.floorFilter === 'all' ? 'all' : String(tools.floorFilter)}
          onChange={(e) => onSet('floorFilter', e.target.value === 'all' ? 'all' : Number(e.target.value))}
        >
          {floorOptions.map((f) => (
            <option key={String(f)} value={String(f)}>
              {f === 'all' ? 'ALL' : `L${f}`}
            </option>
          ))}
        </select>
        <div className="w-px h-4 bg-[rgba(125,211,252,0.2)] mx-0.5" />
        <HudBtn label="⟺ MEASURE" active={tools.measure} onClick={() => onToggle('measure')} />
        <HudBtn label="⠿ PEOPLE"  active={tools.people}  onClick={() => onToggle('people')} />
        <HudBtn label="▒ HEAT MAP" active={tools.heatmap} onClick={() => onToggle('heatmap')} />
      </div>

      {/* Row 2 */}
      <div className="flex flex-wrap items-center gap-1">
        <HudBtn label="⊡ INTERIOR"  active={tools.interior} onClick={() => onToggle('interior')} />
        <HudBtn label="▤ PLAN"       active={tools.plan}     onClick={() => onToggle('plan')} />
        <HudBtn label="✦ EXPLODE"    active={tools.explode}  onClick={() => onToggle('explode')} />
        <HudBtn label="⊛ FEATURES"  active={tools.features} onClick={() => onToggle('features')} />
        <HudBtn label="⬡ SNAPSHOT"  active={false}          onClick={onSnapshot} />
        <HudBtn label="◎ RECENTER"  active={false}          onClick={onRecenter} />
        <HudBtn label="⬜ FULLSCREEN" active={false}         onClick={onFullscreen} />
        <div className="w-px h-4 bg-[rgba(125,211,252,0.2)] mx-0.5" />
        <span className="hud-label text-[9px] mr-0.5">FLOOR H</span>
        <input
          type="number"
          min={1} max={10} step={0.5}
          value={tools.floorHeightM}
          onChange={(e) => onSet('floorHeightM', Number(e.target.value))}
          className="w-12 hud-input bg-[#11152F] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] text-[10px] rounded-sm px-1 py-0.5 font-mono"
        />
        <span className="hud-label text-[9px]">M</span>
        <div className="w-px h-4 bg-[rgba(125,211,252,0.2)] mx-0.5" />
        <span className="hud-label text-[9px] text-[#F5A623] mr-0.5">TACTICAL</span>
        <HudBtn label="⟳ ROUTE" variant="amber"
          active={tools.tacticalTool==='route'}  onClick={() => tacticalSet('route')} />
        <HudBtn label="⬛ EXIT"  variant="amber"
          active={tools.tacticalTool==='exit'}   onClick={() => tacticalSet('exit')} />
      </div>

      {/* Row 3 — Tactical */}
      <div className="flex flex-wrap items-center gap-1">
        <HudBtn label="✦ EVACUATE"  variant="red"
          active={tools.evacuating}             onClick={() => onToggle('evacuating')} />
        <HudBtn label="⊕ OBJECTIVE" variant="amber"
          active={tools.tacticalTool==='objective'} onClick={() => tacticalSet('objective')} />
        <HudBtn label="⊙ OVERWATCH" variant="amber"
          active={tools.tacticalTool==='overwatch'} onClick={() => tacticalSet('overwatch')} />
        <HudBtn label="⊗ SCOPE"    variant="red"
          active={tools.tacticalTool==='scope'} onClick={() => tacticalSet('scope')} />
        <HudBtn label="🔥 THERMAL"  variant="amber"
          active={tools.tacticalTool==='thermal'} onClick={() => tacticalSet('thermal')} />
        {/* Sun study */}
        <div className="w-px h-4 bg-[rgba(125,211,252,0.2)] mx-0.5" />
        <HudBtn label="☀ SUN STUDY" active={tools.sunStudy} onClick={() => onToggle('sunStudy')} />
        {tools.sunStudy && (
          <div className="flex items-center gap-1 ml-1">
            <input
              type="range" min={0} max={24} step={0.25}
              value={tools.sunHour}
              onChange={(e) => onSet('sunHour', Number(e.target.value))}
              className="w-24 accent-[#7DD3FC]"
            />
            <span className="hud-mono text-[10px] text-[#7DD3FC] w-10">
              {String(Math.floor(tools.sunHour)).padStart(2,'0')}:{String(Math.round((tools.sunHour%1)*60)).padStart(2,'0')}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export default ViewerToolbar;
