/**
 * FloorPlanSVG.tsx — 2D SVG blueprint per floor
 * Always labeled "AI-INFERRED LAYOUT — not a surveyed plan"
 */
import React, { useState } from 'react';
import { X, Printer, ChevronDown } from 'lucide-react';
import type { FloorLayout } from '../types/urban.types';

interface FloorPlanSVGProps {
  floorLayouts: FloorLayout[];
  buildingName: string;
  buildingW: number;
  buildingD: number;
  onClose: () => void;
}

const SCALE = 4; // px per metre (100 "units" → buildingW/D metres)
const SVG_PAD = 40;

const ROOM_COLORS: Record<string, string> = {
  stairs: '#F5A623',
  entrance: '#FF4D4D',
  corridor: '#48C7F2',
  room: '#4169F5',
};

const FloorPlanSVG: React.FC<FloorPlanSVGProps> = ({
  floorLayouts, buildingName, buildingW, buildingD, onClose,
}) => {
  const [activeFloor, setActiveFloor] = useState(0);

  const layout = floorLayouts[activeFloor] ?? floorLayouts[0];
  if (!layout) return null;

  const scaleX = (buildingW / 100) * SCALE;
  const scaleZ = (buildingD / 100) * SCALE;
  const svgW = buildingW * SCALE + SVG_PAD * 2;
  const svgH = buildingD * SCALE + SVG_PAD * 2 + 60; // extra for scale bar + north

  const roomSvgEl = layout.rooms.map((room) => {
    const rx = (room.x / 100) * buildingW * SCALE + SVG_PAD;
    const ry = (room.y / 100) * buildingD * SCALE + SVG_PAD;
    const rw = (room.w / 100) * buildingW * SCALE;
    const rh = (room.h / 100) * buildingD * SCALE;
    const col = ROOM_COLORS[room.type] ?? '#4169F5';

    return (
      <g key={room.id}>
        <rect x={rx} y={ry} width={rw} height={rh}
          fill={col} fillOpacity={0.15} stroke={col} strokeWidth={1.5} />
        <text x={rx + rw / 2} y={ry + rh / 2 - 6}
          fill={col} fontSize={9} textAnchor="middle" fontFamily="Share Tech Mono, monospace">
          {room.label}
        </text>
        {room.area_m2 > 0 && (
          <text x={rx + rw / 2} y={ry + rh / 2 + 8}
            fill={col} fontSize={8} textAnchor="middle" fillOpacity={0.7} fontFamily="Share Tech Mono, monospace">
            {Math.round(room.area_m2)} m²
          </text>
        )}
      </g>
    );
  });

  // Door arcs
  const doorSvgEl = layout.doors.map((door, i) => {
    const dx = (door.x / 100) * buildingW * SCALE + SVG_PAD;
    const dy = (door.y / 100) * buildingD * SCALE + SVG_PAD;
    const r = 8;
    const sweep = door.wall === 'n' || door.wall === 's' ? `${r},0` : `0,${r}`;
    return (
      <g key={i}>
        <circle cx={dx} cy={dy} r={4} fill="#F5A623" fillOpacity={0.8} />
        <path d={`M ${dx - r} ${dy} A ${r} ${r} 0 0 1 ${dx} ${dy - r}`}
          stroke="#F5A623" strokeWidth={1} fill="none" strokeOpacity={0.6} />
      </g>
    );
  });

  // Stair hatching
  const stairEl = layout.stairs ? (() => {
    const sx = (layout.stairs!.x / 100) * buildingW * SCALE + SVG_PAD;
    const sy = (layout.stairs!.y / 100) * buildingD * SCALE + SVG_PAD;
    const sw = (layout.stairs!.w / 100) * buildingW * SCALE;
    const sh = (layout.stairs!.h / 100) * buildingD * SCALE;
    const lines: JSX.Element[] = [];
    for (let i = 0; i < sh; i += 5) {
      lines.push(
        <line key={i} x1={sx} y1={sy + i} x2={sx + sw} y2={sy + i}
          stroke="#F5A623" strokeWidth={0.8} strokeOpacity={0.5} />
      );
    }
    return (
      <g>
        <rect x={sx} y={sy} width={sw} height={sh}
          fill="#F5A623" fillOpacity={0.08} stroke="#F5A623" strokeWidth={1.5} />
        {lines}
        <text x={sx + sw / 2} y={sy + sh / 2 + 4}
          fill="#F5A623" fontSize={8} textAnchor="middle" fontFamily="Share Tech Mono, monospace">
          STAIRS
        </text>
      </g>
    );
  })() : null;

  // Scale bar: 1 metre
  const scaleBarX = SVG_PAD;
  const scaleBarY = svgH - 28;
  const scaleBarW = 1 * SCALE * (buildingW / buildingW); // 1m in SVG px

  // North arrow
  const northX = svgW - 30;
  const northY = svgH - 30;

  const floorLabel = layout.label;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="bg-[#0B1020] border border-[rgba(125,211,252,0.25)] w-full max-w-5xl max-h-[90vh] flex flex-col rounded">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-[rgba(125,211,252,0.2)]">
          <div className="flex items-center gap-4">
            <span className="hud-label text-[#7DD3FC]">◉ FLOOR PLAN</span>
            {/* Floor selector */}
            <div className="flex items-center gap-1">
              <span className="hud-label text-xs text-text-muted">Floor</span>
              <select
                value={activeFloor}
                onChange={(e) => setActiveFloor(Number(e.target.value))}
                className="bg-[#0B1020] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] text-xs px-2 py-0.5 font-mono"
              >
                {floorLayouts.map((fl, i) => (
                  <option key={i} value={i}>{fl.label}</option>
                ))}
              </select>
            </div>
            <button
              onClick={() => window.print()}
              className="hud-btn text-xs flex items-center gap-1 py-1 px-2"
            >
              <Printer className="w-3 h-3" /> PRINT / PDF
            </button>
          </div>
          <button onClick={onClose} className="hud-btn-red text-xs flex items-center gap-1 py-1 px-2">
            <X className="w-3 h-3" /> CLOSE
          </button>
        </div>

        {/* SVG scroll area */}
        <div className="flex-1 overflow-auto p-4 print:p-0">
          <svg
            width={svgW}
            height={svgH}
            viewBox={`0 0 ${svgW} ${svgH}`}
            style={{ background: '#050509', fontFamily: 'Share Tech Mono, monospace' }}
          >
            {/* Title */}
            <text x={svgW / 2} y={22} fill="#7DD3FC" fontSize={12} textAnchor="middle" fontFamily="Rajdhani, sans-serif" fontWeight={700}>
              {buildingName.toUpperCase()} · {floorLabel.toUpperCase()}
            </text>
            <text x={svgW / 2} y={36} fill="#7DD3FC" fontSize={8} textAnchor="middle" fillOpacity={0.6}>
              {Math.round(buildingW)}m × {Math.round(buildingD)}m · AI-INFERRED LAYOUT — not a surveyed plan
            </text>

            {/* Building outline */}
            <rect
              x={SVG_PAD} y={SVG_PAD}
              width={buildingW * SCALE} height={buildingD * SCALE}
              fill="none" stroke="#7DD3FC" strokeWidth={2}
            />

            {/* Rooms */}
            {roomSvgEl}
            {doorSvgEl}
            {stairEl}

            {/* Scale bar */}
            <line x1={scaleBarX} y1={scaleBarY} x2={scaleBarX + SCALE} y2={scaleBarY}
              stroke="#7DD3FC" strokeWidth={2} />
            <line x1={scaleBarX} y1={scaleBarY - 4} x2={scaleBarX} y2={scaleBarY + 4}
              stroke="#7DD3FC" strokeWidth={1.5} />
            <line x1={scaleBarX + SCALE} y1={scaleBarY - 4} x2={scaleBarX + SCALE} y2={scaleBarY + 4}
              stroke="#7DD3FC" strokeWidth={1.5} />
            <text x={scaleBarX + SCALE / 2} y={scaleBarY + 14}
              fill="#7DD3FC" fontSize={8} textAnchor="middle">1 m</text>

            {/* North arrow */}
            <line x1={northX} y1={northY + 12} x2={northX} y2={northY - 12}
              stroke="#FF4D4D" strokeWidth={2} />
            <polygon points={`${northX},${northY - 14} ${northX - 5},${northY - 4} ${northX + 5},${northY - 4}`}
              fill="#FF4D4D" />
            <text x={northX} y={northY + 24}
              fill="#FF4D4D" fontSize={10} textAnchor="middle" fontWeight={700}>N</text>
          </svg>
        </div>

        {/* Footer disclaimer */}
        <div className="px-4 py-2 border-t border-[rgba(125,211,252,0.1)]">
          <p className="text-[9px] text-text-muted font-mono">
            ≈ AI-INFERRED LAYOUT — Not a surveyed plan. Generated procedurally from building envelope. Do not use for construction, safety planning, or legal purposes.
          </p>
        </div>
      </div>
    </div>
  );
};

export default FloorPlanSVG;
