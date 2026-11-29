/**
 * ITCBimBlueprintModal.tsx
 * Interactive "ITC Royal Bengal, Kolkata — Demo BIM Model" HUD Studio
 * Built from the reference architectural sheet:
 *   - Header sub-tabs: BIM Blueprint | 3D Model | Floor Plans | Sections | MEP + IFC/OBJ/STL Ready badge
 *   - 6 coordinated panels:
 *       1. 3D BIM Model (LOD 300) stepped neo-classical tower in Three.js
 *       2. Typical Hotel Floor Plan (Level 10–20) architectural SVG
 *       3. Model Information + Interactive Layers / Disciplines toggles
 *       4. Building Stack (BIM Layers: B1–B2 -> Roof L27)
 *       5. Section A – A' stepped structural cross-section SVG
 *       6. MEP View (HVAC blue ducts, Electrical yellow cable trays, Plumbing coral/red mains) in Three.js
 */
import React, { useState, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  X,
  Info,
  Layers,
  Check,
  FileCode2,
  Building2,
  Maximize2,
} from 'lucide-react';

interface ITCBimBlueprintModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type StudioTab = 'blueprint' | '3d' | 'floorplan' | 'section' | 'mep';

interface DisciplineState {
  architecture: boolean;
  structure: boolean;
  mechanical: boolean;
  electrical: boolean;
  plumbing: boolean;
}

const DISCIPLINES: {
  key: keyof DisciplineState;
  label: string;
  color: string;
}[] = [
  { key: 'architecture', label: 'Architecture (Walls, Doors, Windows)', color: '#818CF8' },
  { key: 'structure',    label: 'Structure (Columns, Beams, Slabs)',  color: '#48C7F2' },
  { key: 'mechanical',   label: 'MEP – Mechanical (HVAC)',            color: '#38BDF8' },
  { key: 'electrical',   label: 'MEP – Electrical (Power, Lighting)', color: '#FACC15' },
  { key: 'plumbing',     label: 'MEP – Plumbing (Water, Drainage)',   color: '#FB923C' },
];

// ── 1. 3D Stepped Neo-Classical LOD 300 Tower (Three.js) ─────────────────────
const SteppedTowerScene: React.FC<{ layers: DisciplineState }> = ({ layers }) => {
  const tiers = useMemo(
    () => [
      { name: 'Lobby & F&B (L1)',         y: 0.9,  h: 1.8, w: 12.6, d: 8.6,  col: '#DECBB1' },
      { name: 'Banquet & Conf (L2–L4)',   y: 2.8,  h: 2.0, w: 10.6, d: 7.4,  col: '#D8C3A5' },
      { name: 'Amenities (L5–L9)',        y: 4.9,  h: 2.2, w: 8.4,  d: 6.2,  col: '#DFCCB1' },
      { name: 'Guest Floors (L10–L26)',   y: 7.7,  h: 3.4, w: 6.4,  d: 4.8,  col: '#E6D5BD' },
      { name: 'Crown Roof (L27)',         y: 9.75, h: 0.7, w: 5.2,  d: 3.9,  col: '#CBB596' },
    ],
    []
  );

  return (
    <>
      <color attach="background" args={['#060A17']} />
      <ambientLight intensity={0.6} color="#BFE9FF" />
      <directionalLight position={[14, 22, 16]} intensity={1.35} color="#FFF3DC" castShadow />
      <directionalLight position={[-12, 8, -10]} intensity={0.45} color="#48C7F2" />

      <group position={[0, -4.4, 0]}>
        {/* Courtyard Plaza & Fountain Apron */}
        <mesh position={[0, -0.1, 0.8]} receiveShadow>
          <boxGeometry args={[17, 0.2, 13]} />
          <meshStandardMaterial color="#18233C" roughness={0.85} />
        </mesh>
        {/* Front Circular Water Fountain Feature */}
        <mesh position={[0, 0.05, 5.2]}>
          <cylinderGeometry args={[1.25, 1.35, 0.14, 24]} />
          <meshStandardMaterial color="#38BDF8" emissive="#0EA5E9" emissiveIntensity={0.35} roughness={0.2} />
        </mesh>
        {/* Grand Portico Canopy */}
        {layers.architecture && (
          <group position={[0, 0.85, 4.7]}>
            <mesh>
              <boxGeometry args={[4.2, 0.25, 1.6]} />
              <meshStandardMaterial color="#E6D5BD" roughness={0.6} />
            </mesh>
            {[-1.7, -0.6, 0.6, 1.7].map((cx) => (
              <mesh key={cx} position={[cx, -0.45, 0.55]}>
                <cylinderGeometry args={[0.1, 0.12, 0.9, 10]} />
                <meshStandardMaterial color="#EDE0CD" />
              </mesh>
            ))}
          </group>
        )}

        {/* Stepped Tiers */}
        {tiers.map((t) => (
          <group key={t.name} position={[0, t.y, 0]}>
            {layers.architecture && (
              <mesh castShadow receiveShadow>
                <boxGeometry args={[t.w, t.h, t.d]} />
                <meshStandardMaterial color={t.col} roughness={0.62} metalness={0.08} />
              </mesh>
            )}
            {layers.structure && (
              <mesh>
                <boxGeometry args={[t.w + 0.08, t.h + 0.04, t.d + 0.08]} />
                <meshBasicMaterial color="#7DD3FC" wireframe transparent opacity={layers.architecture ? 0.24 : 0.72} />
              </mesh>
            )}
            {/* Terrace cornice */}
            {layers.architecture && (
              <mesh position={[0, t.h / 2 + 0.04, 0]}>
                <boxGeometry args={[t.w + 0.3, 0.1, t.d + 0.3]} />
                <meshStandardMaterial color="#F2E7D5" roughness={0.5} />
              </mesh>
            )}
          </group>
        ))}

        {/* Vertical MEP Riser Core inside transparent frame */}
        {(layers.mechanical || layers.plumbing || layers.electrical) && (
          <group position={[0, 4.8, 0]}>
            {layers.mechanical && (
              <mesh position={[-0.7, 0, 0]}>
                <boxGeometry args={[0.45, 9.2, 0.45]} />
                <meshBasicMaterial color="#38BDF8" transparent opacity={0.75} />
              </mesh>
            )}
            {layers.electrical && (
              <mesh position={[0, 0, 0]}>
                <boxGeometry args={[0.35, 9.2, 0.35]} />
                <meshBasicMaterial color="#FACC15" transparent opacity={0.75} />
              </mesh>
            )}
            {layers.plumbing && (
              <mesh position={[0.7, 0, 0]}>
                <boxGeometry args={[0.35, 9.2, 0.35]} />
                <meshBasicMaterial color="#FB923C" transparent opacity={0.75} />
              </mesh>
            )}
          </group>
        )}
      </group>

      <OrbitControls enableDamping dampingFactor={0.08} autoRotate autoRotateSpeed={0.9} minDistance={8} maxDistance={28} />
    </>
  );
};

// ── 2. Typical Hotel Floor Plan (Level 10–20) SVG ────────────────────────────
const HotelFloorPlanSvg: React.FC<{ large?: boolean }> = ({ large = false }) => {
  const topRooms = [1, 2, 3, 4, 5];
  const botRooms = [1, 2, 3, 4];

  return (
    <svg
      viewBox="0 0 460 235"
      className={`w-full ${large ? 'h-[440px]' : 'h-[210px]'} select-none`}
      style={{ background: '#070B16' }}
    >
      {/* Subtle blueprint grid */}
      <defs>
        <pattern id="itcPlanGrid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(125,211,252,0.08)" strokeWidth="0.6" />
        </pattern>
      </defs>
      <rect width="460" height="235" fill="url(#itcPlanGrid)" />

      {/* Outer perimeter setback silhouette */}
      <path
        d="M 42 28 H 418 V 52 H 442 V 182 H 418 V 208 H 42 V 176 H 20 V 58 H 42 Z"
        fill="rgba(125,211,252,0.03)"
        stroke="#7DD3FC"
        strokeWidth="1.6"
      />

      {/* Top row of 5 Guest Rooms */}
      {topRooms.map((n, i) => {
        const x = 50 + i * 72;
        return (
          <g key={`top-rm-${n}`}>
            <rect x={x} y={32} width={68} height={58} fill="rgba(72,199,242,0.05)" stroke="#7DD3FC" strokeWidth="1" />
            <text x={x + 34} y={56} fill="#EAF6FF" fontSize="8.5" textAnchor="middle" fontFamily="Inter, sans-serif">Guest</text>
            <text x={x + 34} y={67} fill="#EAF6FF" fontSize="8.5" textAnchor="middle" fontFamily="Inter, sans-serif">Room</text>
          </g>
        );
      })}

      {/* Bottom row of 4 Guest Rooms */}
      {botRooms.map((n, i) => {
        const x = 96 + i * 72;
        return (
          <g key={`bot-rm-${n}`}>
            <rect x={x} y={146} width={68} height={58} fill="rgba(72,199,242,0.05)" stroke="#7DD3FC" strokeWidth="1" />
            <text x={x + 34} y={171} fill="#EAF6FF" fontSize="8.5" textAnchor="middle" fontFamily="Inter, sans-serif">Guest</text>
            <text x={x + 34} y={182} fill="#EAF6FF" fontSize="8.5" textAnchor="middle" fontFamily="Inter, sans-serif">Room</text>
          </g>
        );
      })}

      {/* Left Service Wing */}
      <rect x={24} y={64} width={66} height={106} fill="rgba(129,140,248,0.08)" stroke="#818CF8" strokeWidth="1" />
      <text x={57} y={120} fill="#EAF6FF" fontSize="9" textAnchor="middle" fontFamily="Inter, sans-serif">Service</text>

      {/* Right Corner Suite Guest Room */}
      <rect x={372} y={72} width={64} height={90} fill="rgba(72,199,242,0.06)" stroke="#7DD3FC" strokeWidth="1" />
      <text x={404} y={113} fill="#EAF6FF" fontSize="8.5" textAnchor="middle" fontFamily="Inter, sans-serif">Guest</text>
      <text x={404} y={124} fill="#EAF6FF" fontSize="8.5" textAnchor="middle" fontFamily="Inter, sans-serif">Room</text>

      {/* Main Horizontal Corridors */}
      <rect x={92} y={92} width={278} height={14} fill="rgba(125,211,252,0.05)" stroke="rgba(125,211,252,0.35)" strokeWidth="0.6" />
      <rect x={92} y={130} width={278} height={14} fill="rgba(125,211,252,0.05)" stroke="rgba(125,211,252,0.35)" strokeWidth="0.6" />

      {/* Dual Central Elevator & Stairwell Core */}
      <rect x={156} y={96} width={72} height={44} fill="rgba(65,105,245,0.14)" stroke="#48C7F2" strokeWidth="1.2" />
      <rect x={242} y={96} width={72} height={44} fill="rgba(65,105,245,0.14)" stroke="#48C7F2" strokeWidth="1.2" />
      {[0, 1].map((idx) => {
        const cx = idx === 0 ? 162 : 248;
        return (
          <g key={`core-${idx}`}>
            <rect x={cx} y={101} width={26} height={34} fill="none" stroke="#7DD3FC" strokeWidth="0.8" />
            <line x1={cx} y1={101} x2={cx + 26} y2={135} stroke="#7DD3FC" strokeWidth="0.6" opacity="0.6" />
            <line x1={cx + 26} y1={101} x2={cx} y2={135} stroke="#7DD3FC" strokeWidth="0.6" opacity="0.6" />
            <rect x={cx + 32} y={101} width={26} height={34} fill="none" stroke="#7DD3FC" strokeWidth="0.8" />
            {[107, 113, 119, 125, 130].map((sy) => (
              <line key={sy} x1={cx + 32} y1={sy} x2={cx + 58} y2={sy} stroke="#7DD3FC" strokeWidth="0.6" opacity="0.7" />
            ))}
          </g>
        );
      })}

      {/* North Arrow */}
      <g transform="translate(425, 22)">
        <polygon points="0,-10 -4,2 4,2" fill="#7DD3FC" />
        <text x="8" y="2" fill="#7DD3FC" fontSize="10" fontWeight="700" fontFamily="Share Tech Mono, monospace">N</text>
      </g>
    </svg>
  );
};

// ── 3. Building Stack (BIM Layers) SVG ───────────────────────────────────────
const BuildingStackSvg: React.FC<{ layers: DisciplineState }> = ({ layers }) => {
  const stackLayers = [
    { label: 'Roof (L27)',                  y: 26,  w: 112, stroke: '#93C5FD', fill: 'rgba(147,197,253,0.16)', active: layers.structure },
    { label: 'Guest Floors (L10–L26)',      y: 56,  w: 120, stroke: '#A855F7', fill: 'rgba(168,85,247,0.18)',  active: layers.architecture },
    { label: 'Amenities (L5–9)',            y: 90,  w: 132, stroke: '#38BDF8', fill: 'rgba(56,189,248,0.16)',  active: layers.mechanical },
    { label: 'Banquet & Conference (L2–L4)',y: 122, w: 146, stroke: '#48C7F2', fill: 'rgba(72,199,242,0.15)',  active: layers.structure },
    { label: 'Lobby & F&B (L1)',            y: 152, w: 158, stroke: '#F5A623', fill: 'rgba(245,166,35,0.22)',  active: layers.electrical || layers.plumbing },
    { label: 'Basement (B1–B2)',            y: 180, w: 164, stroke: '#94A3B8', fill: 'rgba(148,163,184,0.14)', active: true },
  ];

  return (
    <svg viewBox="0 0 340 215" className="w-full h-[185px] select-none" style={{ background: '#070B16' }}>
      {stackLayers.map((sl, idx) => {
        const cx = 104;
        const hw = sl.w / 2;
        const dy = 18;
        const pts = `${cx - hw},${sl.y + 8} ${cx},${sl.y - dy + 8} ${cx + hw},${sl.y + 8} ${cx},${sl.y + dy + 8}`;
        const thickness = idx === 1 ? 16 : 9;
        const ptsBot = `${cx - hw},${sl.y + 8 + thickness} ${cx},${sl.y + dy + 8 + thickness} ${cx + hw},${sl.y + 8 + thickness}`;
        return (
          <g key={sl.label} opacity={sl.active ? 1 : 0.25}>
            <polygon points={pts} fill={sl.fill} stroke={sl.stroke} strokeWidth="1.2" />
            <polyline points={ptsBot} fill="none" stroke={sl.stroke} strokeWidth="0.9" opacity="0.7" />
            <line x1={cx + hw} y1={sl.y + 8} x2={208} y2={sl.y + 8} stroke={sl.stroke} strokeWidth="0.8" strokeDasharray="2 2" />
            <circle cx={208} cy={sl.y + 8} r="2" fill={sl.stroke} />
            <text x={215} y={sl.y + 11} fill="#EAF6FF" fontSize="9.5" fontFamily="Inter, sans-serif">
              {sl.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

// ── 4. Section A – A' Elevation Wireframe SVG ─────────────────────────────────
const SectionAASvg: React.FC<{ large?: boolean }> = ({ large = false }) => {
  return (
    <svg
      viewBox="0 0 360 205"
      className={`w-full ${large ? 'h-[400px]' : 'h-[185px]'} select-none`}
      style={{ background: '#070B16' }}
    >
      {/* Ground line */}
      <line x1="20" y1="184" x2="340" y2="184" stroke="#7DD3FC" strokeWidth="1.5" />
      {/* Basement cut */}
      <rect x="44" y="184" width="272" height="12" fill="rgba(125,211,252,0.06)" stroke="#64748B" strokeWidth="1" />
      {/* Tier 1: Podium (L1-L4) */}
      <rect x="40" y="138" width="280" height="46" fill="rgba(125,211,252,0.05)" stroke="#7DD3FC" strokeWidth="1.3" />
      {[150, 162, 174].map((y) => (
        <line key={y} x1="40" y1={y} x2="320" y2={y} stroke="#7DD3FC" strokeWidth="0.8" opacity="0.75" />
      ))}
      {/* Tier 2: Amenities (L5-L9) */}
      <rect x="66" y="102" width="228" height="36" fill="rgba(72,199,242,0.06)" stroke="#7DD3FC" strokeWidth="1.3" />
      {[114, 126].map((y) => (
        <line key={y} x1="66" y1={y} x2="294" y2={y} stroke="#7DD3FC" strokeWidth="0.8" opacity="0.75" />
      ))}
      {/* Tier 3: Tower (L10-L26) */}
      <rect x="88" y="34" width="184" height="68" fill="rgba(125,211,252,0.07)" stroke="#7DD3FC" strokeWidth="1.3" />
      {[44, 54, 64, 74, 84, 94].map((y) => (
        <line key={y} x1="88" y1={y} x2="272" y2={y} stroke="#7DD3FC" strokeWidth="0.8" opacity="0.75" />
      ))}
      {/* Tier 4: Crown (L27) */}
      <rect x="116" y="18" width="128" height="16" fill="rgba(125,211,252,0.09)" stroke="#7DD3FC" strokeWidth="1.3" />
      {/* Vertical Structural Bay Grid & Core Shafts */}
      {[112, 138, 156, 204, 222, 248].map((x) => (
        <line key={x} x1={x} y1={x > 120 && x < 240 ? 18 : 34} x2={x} y2="196" stroke="#7DD3FC" strokeWidth="0.75" opacity="0.6" />
      ))}
      <rect x="156" y="24" width="48" height="160" fill="rgba(65,105,245,0.14)" stroke="#48C7F2" strokeWidth="1" />
    </svg>
  );
};

// ── 5. MEP Ceiling Plenum View (HVAC, Electrical, Plumbing) Three.js ─────────
const MepCorridorScene: React.FC<{ layers: DisciplineState }> = ({ layers }) => (
  <>
    <color attach="background" args={['#080D1B']} />
    <ambientLight intensity={0.65} color="#D8EEFF" />
    <directionalLight position={[6, 8, 8]} intensity={1.1} color="#FFFFFF" />

    <group position={[0, -0.5, 0]}>
      {/* Concrete corridor ceiling & slab */}
      <mesh position={[0, 2.2, 0]}>
        <boxGeometry args={[12, 0.25, 8]} />
        <meshStandardMaterial color="#1E293B" roughness={0.88} />
      </mesh>
      <mesh position={[0, -1.6, 0]}>
        <boxGeometry args={[12, 0.2, 8]} />
        <meshStandardMaterial color="#0F172A" roughness={0.9} />
      </mesh>

      {/* Structural Concrete Columns */}
      {[-4, 0, 4].map((cx) =>
        [-2.8, 2.8].map((cz) => (
          <mesh key={`col-${cx}-${cz}`} position={[cx, 0.3, cz]}>
            <boxGeometry args={[0.45, 3.8, 0.45]} />
            <meshStandardMaterial color={layers.structure ? '#475569' : '#1E293B'} />
          </mesh>
        ))
      )}

      {/* MEP – Mechanical (Blue HVAC Rectangular Trunk + Branch Ducts) */}
      {layers.mechanical && (
        <group>
          <mesh position={[0, 1.55, -0.8]}>
            <boxGeometry args={[11, 0.55, 0.9]} />
            <meshStandardMaterial color="#2563EB" roughness={0.35} metalness={0.45} />
          </mesh>
          <mesh position={[-2.2, 1.5, 1.1]}>
            <boxGeometry args={[0.6, 0.42, 4.2]} />
            <meshStandardMaterial color="#38BDF8" roughness={0.35} metalness={0.4} />
          </mesh>
        </group>
      )}

      {/* MEP – Electrical (Yellow Perforated Cable Tray) */}
      {layers.electrical && (
        <group position={[0, 1.12, 0.5]}>
          <mesh>
            <boxGeometry args={[11, 0.08, 0.65]} />
            <meshStandardMaterial color="#FACC15" roughness={0.4} metalness={0.3} />
          </mesh>
          <mesh position={[0, 0.06, 0]}>
            <boxGeometry args={[11, 0.04, 0.52]} />
            <meshBasicMaterial color="#0F172A" wireframe />
          </mesh>
        </group>
      )}

      {/* MEP – Plumbing & Fire Suppression (Coral / Red Mains) */}
      {layers.plumbing && (
        <group>
          {[-1.8, 1.8].map((pz) => (
            <mesh key={pz} position={[0, 1.72, pz]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.1, 0.1, 11, 12]} />
              <meshStandardMaterial color="#EF4444" roughness={0.35} metalness={0.5} />
            </mesh>
          ))}
        </group>
      )}
    </group>

    <OrbitControls enableDamping dampingFactor={0.08} autoRotate autoRotateSpeed={0.6} minDistance={4} maxDistance={14} />
  </>
);

// ── Main Modal Component ──────────────────────────────────────────────────────
export const ITCBimBlueprintModal: React.FC<ITCBimBlueprintModalProps> = ({ isOpen, onClose }) => {
  const [tab, setTab] = useState<StudioTab>('blueprint');
  const [layers, setLayers] = useState<DisciplineState>({
    architecture: true,
    structure: true,
    mechanical: true,
    electrical: true,
    plumbing: true,
  });

  if (!isOpen) return null;

  const toggleLayer = (k: keyof DisciplineState) =>
    setLayers((prev) => ({ ...prev, [k]: !prev[k] }));

  return (
    <div className="fixed inset-0 z-50 bg-[#050509]/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-[1340px] max-h-[94vh] flex flex-col rounded-xl border border-[rgba(125,211,252,0.3)] bg-[#060914] shadow-[0_0_32px_rgba(72,199,242,0.2)] overflow-hidden">
        {/* ── Top Header Bar ── */}
        <div className="px-4 sm:px-6 py-3 bg-[#0B1020] border-b border-[rgba(125,211,252,0.25)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#48C7F2] to-[#4169F5] flex items-center justify-center shadow-[0_0_12px_rgba(125,211,252,0.45)]">
              <Building2 className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="font-rajdhani font-bold text-lg sm:text-xl text-[#EAF6FF] tracking-wide leading-tight">
                ITC Royal Bengal, Kolkata — Demo BIM Model
              </h2>
              <div className="flex flex-wrap items-center gap-3 mt-0.5 text-[11px] font-mono">
                {(
                  [
                    { id: 'blueprint', label: 'BIM Blueprint' },
                    { id: '3d',        label: '3D Model' },
                    { id: 'floorplan', label: 'Floor Plans' },
                    { id: 'section',   label: 'Sections' },
                    { id: 'mep',       label: 'MEP' },
                  ] as const
                ).map((item, idx) => (
                  <React.Fragment key={item.id}>
                    {idx > 0 && <span className="text-slate-600">|</span>}
                    <button
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`transition-colors ${
                        tab === item.id
                          ? 'text-[#7DD3FC] font-semibold underline underline-offset-4'
                          : 'text-slate-400 hover:text-[#EAF6FF]'
                      }`}
                    >
                      {item.label}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[rgba(125,211,252,0.35)] bg-[#081226] text-xs font-mono text-[#7DD3FC]">
              <FileCode2 className="w-4 h-4 text-[#48C7F2]" />
              <span>IFC / OBJ / STL Ready</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border border-[rgba(125,211,252,0.28)] text-slate-300 hover:text-white hover:bg-[#11152F] transition-colors"
              title="Close BIM Blueprint Studio"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Studio Body ── */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 bg-[#050509] hud-grid-bg">
          {tab === 'blueprint' ? (
            <div className="space-y-3">
              {/* Top Row: 3D BIM Model + Floor Plan + Model Info & Layers */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                {/* Panel 1: 3D BIM Model (LOD 300) */}
                <div className="lg:col-span-4 rounded-xl border border-[rgba(125,211,252,0.25)] bg-[#0B1020] overflow-hidden flex flex-col">
                  <div className="relative h-[230px]">
                    <Canvas shadows camera={{ position: [13, 8, 15], fov: 40 }}>
                      <SteppedTowerScene layers={layers} />
                    </Canvas>
                    <button
                      type="button"
                      onClick={() => setTab('3d')}
                      className="absolute top-2 right-2 p-1.5 rounded bg-[#0B1020]/80 border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] hover:bg-[#11152F]"
                      title="Expand 3D Model"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="py-2 text-center border-t border-[rgba(125,211,252,0.18)] text-xs font-semibold text-[#EAF6FF]">
                    3D BIM Model (LOD 300)
                  </div>
                </div>

                {/* Panel 2: Typical Hotel Floor Plan (Level 10–20) */}
                <div className="lg:col-span-5 rounded-xl border border-[rgba(125,211,252,0.25)] bg-[#0B1020] overflow-hidden flex flex-col">
                  <div className="relative flex-1 flex items-center justify-center p-2">
                    <HotelFloorPlanSvg />
                    <button
                      type="button"
                      onClick={() => setTab('floorplan')}
                      className="absolute top-2 right-2 p-1.5 rounded bg-[#0B1020]/80 border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] hover:bg-[#11152F]"
                      title="Expand Floor Plan"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="py-2 text-center border-t border-[rgba(125,211,252,0.18)] text-xs font-semibold text-[#EAF6FF]">
                    Typical Hotel Floor Plan (Level 10–20)
                  </div>
                </div>

                {/* Panel 3: Model Information + Layers / Disciplines */}
                <div className="lg:col-span-3 flex flex-col gap-3">
                  {/* Model Information */}
                  <div className="rounded-xl border border-[rgba(125,211,252,0.25)] bg-[#0B1020] p-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7DD3FC] mb-2">
                      <Info className="w-3.5 h-3.5" />
                      <span>Model Information</span>
                    </div>
                    <div className="space-y-1 text-[11px]">
                      {[
                        ['Project',    'ITC Royal Bengal (Demo)'],
                        ['Type',       'Hotel / Hospitality'],
                        ['Location',   'Kolkata, WB'],
                        ['Stories',    'G + 27'],
                        ['BIM LOD',    '300 (Design + Construction)'],
                        ['Discipline', 'Architecture, Structure, MEP'],
                        ['Formats',    '.IFC | .OBJ | .STL'],
                      ].map(([k, v]) => (
                        <div key={k} className="flex justify-between gap-2">
                          <span className="text-slate-400">{k}</span>
                          <span className="text-[#EAF6FF] font-medium text-right">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Layers / Disciplines */}
                  <div className="rounded-xl border border-[rgba(125,211,252,0.25)] bg-[#0B1020] p-3 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7DD3FC] mb-2">
                      <Layers className="w-3.5 h-3.5" />
                      <span>Layers / Disciplines</span>
                    </div>
                    <div className="space-y-1.5">
                      {DISCIPLINES.map((d) => {
                        const checked = layers[d.key];
                        return (
                          <button
                            key={d.key}
                            type="button"
                            onClick={() => toggleLayer(d.key)}
                            className="w-full flex items-center gap-2 text-left text-[11px] hover:bg-[#11152F] rounded px-1 py-0.5 transition-colors"
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-sm flex items-center justify-center shrink-0 border"
                              style={{
                                backgroundColor: checked ? d.color : 'transparent',
                                borderColor: d.color,
                              }}
                            >
                              {checked && <Check className="w-2.5 h-2.5 text-[#050509]" strokeWidth={3} />}
                            </span>
                            <span className={checked ? 'text-[#EAF6FF]' : 'text-slate-500 line-through'}>
                              {d.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Row: Building Stack + Section A-A' + MEP View */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                {/* Panel 4: Building Stack */}
                <div className="lg:col-span-4 rounded-xl border border-[rgba(125,211,252,0.25)] bg-[#0B1020] overflow-hidden flex flex-col">
                  <div className="p-2 flex-1 flex items-center justify-center">
                    <BuildingStackSvg layers={layers} />
                  </div>
                  <div className="py-2 text-center border-t border-[rgba(125,211,252,0.18)] text-xs font-semibold text-[#EAF6FF]">
                    Building Stack (BIM Layers)
                  </div>
                </div>

                {/* Panel 5: Section A - A' */}
                <div className="lg:col-span-4 rounded-xl border border-[rgba(125,211,252,0.25)] bg-[#0B1020] overflow-hidden flex flex-col">
                  <div className="relative p-2 flex-1 flex items-center justify-center">
                    <SectionAASvg />
                    <button
                      type="button"
                      onClick={() => setTab('section')}
                      className="absolute top-2 right-2 p-1.5 rounded bg-[#0B1020]/80 border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] hover:bg-[#11152F]"
                      title="Expand Section A-A'"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="py-2 text-center border-t border-[rgba(125,211,252,0.18)] text-xs font-semibold text-[#EAF6FF]">
                    Section A – A&apos;
                  </div>
                </div>

                {/* Panel 6: MEP View */}
                <div className="lg:col-span-4 rounded-xl border border-[rgba(125,211,252,0.25)] bg-[#0B1020] overflow-hidden flex flex-col">
                  <div className="relative h-[195px]">
                    <Canvas camera={{ position: [5.5, 1.4, 5.5], fov: 48 }}>
                      <MepCorridorScene layers={layers} />
                    </Canvas>
                    <button
                      type="button"
                      onClick={() => setTab('mep')}
                      className="absolute top-2 right-2 p-1.5 rounded bg-[#0B1020]/80 border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] hover:bg-[#11152F]"
                      title="Expand MEP View"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="py-2 text-center border-t border-[rgba(125,211,252,0.18)] text-xs font-semibold text-[#EAF6FF]">
                    MEP View (HVAC, Plumbing, Electrical)
                  </div>
                </div>
              </div>
            </div>
          ) : tab === '3d' ? (
            <div className="h-[520px] rounded-xl border border-[rgba(125,211,252,0.28)] bg-[#0B1020] overflow-hidden">
              <Canvas shadows camera={{ position: [14, 9, 16], fov: 40 }}>
                <SteppedTowerScene layers={layers} />
              </Canvas>
            </div>
          ) : tab === 'floorplan' ? (
            <div className="rounded-xl border border-[rgba(125,211,252,0.28)] bg-[#0B1020] p-4 flex flex-col items-center">
              <HotelFloorPlanSvg large />
            </div>
          ) : tab === 'section' ? (
            <div className="rounded-xl border border-[rgba(125,211,252,0.28)] bg-[#0B1020] p-4 flex flex-col items-center">
              <SectionAASvg large />
            </div>
          ) : (
            <div className="h-[520px] rounded-xl border border-[rgba(125,211,252,0.28)] bg-[#0B1020] overflow-hidden">
              <Canvas camera={{ position: [6, 1.8, 6], fov: 46 }}>
                <MepCorridorScene layers={layers} />
              </Canvas>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ITCBimBlueprintModal;
