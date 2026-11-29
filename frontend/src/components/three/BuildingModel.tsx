import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getArchitecturalTextures } from '@/lib/architecturalTextures';
import { INSPECTION_STATUS_SPECS, normalizeInspectionStatus } from '@/lib/statusColors';

export interface DeviationItem {
  id: string;
  dbId?: number;
  type: string;
  severity: string;
  floor_number?: number;
  planned_pos: number[];
  actual_pos: number[];
  deviation: number;
  status: string;
  dimensions?: string;
  confidence?: number;
  recommendation?: string;
  material?: string;
  partHierarchy?: string;
}

interface BuildingModelProps {
  mode: 'bim' | 'scan' | 'overlay' | 'heatmap' | 'wireframe';
  isLandmark?: boolean;
  deviations?: DeviationItem[];
  onSelectComponent?: (comp: DeviationItem) => void;
  selectedId?: string | null;
  selectedFloor?: number | null;
  maxConstructedFloor?: number | null;
  highlightedIds?: string[];
  measureMode?: boolean;
  onMeasureClick?: (coords: [number, number, number]) => void;
  groupRefExternal?: React.RefObject<THREE.Group>;
}

const FLOOR_H = 3.5;

export const BuildingModel: React.FC<BuildingModelProps> = ({
  mode,
  isLandmark = false,
  deviations = [],
  onSelectComponent,
  selectedId,
  selectedFloor = null,
  maxConstructedFloor = null,
  highlightedIds = [],
  measureMode = false,
  onMeasureClick,
  groupRefExternal,
}) => {
  const internalRef = useRef<THREE.Group>(null);
  const groupRef = groupRefExternal || internalRef;

  const textures = useMemo(() => getArchitecturalTextures(), []);

  if (mode === 'scan') {
    return null;
  }

  const floors = isLandmark ? [0, 1, 2, 3, 4] : [0, 1, 2, 3];
  const gridX = [-6, -2, 2, 6];
  const gridZ = [-4, 0, 4];

  const isWireframe = mode === 'wireframe';
  const isHeatmap = mode === 'heatmap';
  const isBim = mode === 'bim';
  const isOverlay = mode === 'overlay';

  const getStatusHex = (sev: string) => {
    if (isWireframe) return '#22D3EE';
    const key = normalizeInspectionStatus(sev);
    return INSPECTION_STATUS_SPECS[key].hex;
  };

  const primaryCritical =
    deviations.find((d) => normalizeInspectionStatus(d.severity) === 'critical') || deviations[0];
  const secondaryWarning =
    deviations.find((d) => normalizeInspectionStatus(d.severity) === 'warning') || deviations[1];
  const thirdMissing =
    deviations.find((d) => normalizeInspectionStatus(d.severity) === 'missing') || deviations[2];
  const coreDeviation =
    deviations.find((d) => d.type.toLowerCase() === 'wall') ||
    deviations.find((d) => d.id.toUpperCase().includes('CORE'));
  const mepDeviation =
    deviations.find((d) => d.type.toLowerCase() === 'pipe') ||
    deviations.find((d) => d.id.toUpperCase().includes('HVAC'));

  const isFloorDimmed = (floorIdx: number) => selectedFloor !== null && selectedFloor !== floorIdx + 1;
  const isFloorPlannedOnly = (floorIdx: number) =>
    maxConstructedFloor !== null && floorIdx + 1 > maxConstructedFloor;

  const handleElementClick = (e: any, item: DeviationItem) => {
    e.stopPropagation();
    if (measureMode && onMeasureClick) {
      onMeasureClick([
        Number(e.point.x.toFixed(3)),
        Number(e.point.y.toFixed(3)),
        Number(e.point.z.toFixed(3)),
      ]);
      return;
    }
    onSelectComponent?.(item);
  };

  const topConstructedFloor = floors.reduce((acc, f) => (!isFloorPlannedOnly(f) ? f : acc), 0);
  const roofElevation = (topConstructedFloor + 1) * FLOOR_H;

  return (
    <group ref={groupRef} position={[0, -5, 0]} name={isLandmark ? 'ITC_Royal_Bengal_Twin' : 'HighRise_Digital_Twin'}>
      {/* ── 1. Real-Life Site Plaza, Driveway Apron & Foundation Plinth ── */}
      {!isWireframe && (
        <group name="Site_Foundation_Plaza">
          {/* Paved Architectural Plaza Deck */}
          <mesh position={[0, -0.35, 0]} receiveShadow>
            <boxGeometry args={[24, 0.5, 19]} />
            <meshStandardMaterial
              map={textures.plazaMap}
              bumpMap={textures.plazaBump}
              bumpScale={0.03}
              color={isLandmark ? '#b8a994' : '#475569'}
              roughness={0.82}
              metalness={0.08}
            />
          </mesh>

          {/* Foundation Mat Cap / Plinth Edge */}
          <mesh position={[0, -0.04, 0]} receiveShadow castShadow>
            <boxGeometry args={[17.8, 0.22, 13.8]} />
            <meshStandardMaterial
              map={isLandmark ? textures.sandstoneMap : textures.concreteMap}
              bumpMap={isLandmark ? textures.sandstoneBump : textures.concreteBump}
              bumpScale={0.025}
              color={isLandmark ? '#e3d5bf' : '#94a3b8'}
              roughness={0.72}
              metalness={0.06}
            />
          </mesh>

          {/* Front Driveway & Curb Apron */}
          <mesh position={[0, -0.58, 7.9]} receiveShadow>
            <boxGeometry args={[24, 0.08, 3.4]} />
            <meshStandardMaterial color="#1f2937" roughness={0.92} metalness={0.04} />
          </mesh>
          <mesh position={[0, -0.49, 6.22]} receiveShadow>
            <boxGeometry args={[24, 0.14, 0.2]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.75} />
          </mesh>

          {/* Landscaped Planter Beds flanking entrance */}
          {[-7.2, 7.2].map((px) => (
            <group key={`planter-${px}`} position={[px, 0.05, 6.8]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[3.4, 0.42, 1.3]} />
                <meshStandardMaterial
                  map={isLandmark ? textures.sandstoneMap : textures.concreteMap}
                  color={isLandmark ? '#d6c6ae' : '#64748b'}
                  roughness={0.78}
                />
              </mesh>
              <mesh position={[0, 0.26, 0]} receiveShadow>
                <boxGeometry args={[3.0, 0.16, 0.95]} />
                <meshStandardMaterial color="#1f5134" roughness={0.9} />
              </mesh>
              {[-0.9, 0, 0.9].map((tx) => (
                <mesh key={`shrub-${tx}`} position={[tx, 0.52, 0]} castShadow>
                  <icosahedronGeometry args={[0.32, 1]} />
                  <meshStandardMaterial color="#2d6a4f" roughness={0.85} />
                </mesh>
              ))}
            </group>
          ))}

          {/* Grand Entrance Steps */}
          {[0, 1, 2].map((step) => (
            <mesh
              key={`step-${step}`}
              position={[0, -0.22 + step * 0.1, 6.6 - step * 0.35]}
              receiveShadow
            >
              <boxGeometry args={[6.4, 0.1, 0.4]} />
              <meshStandardMaterial
                color={isLandmark ? '#d9cbb6' : '#cbd5e1'}
                roughness={0.68}
              />
            </mesh>
          ))}
        </group>
      )}

      {/* ── 2. Structural Slabs, Edge Spandrel Beams, Facade Curtain Walls & Balconies ── */}
      {floors.map((floor) => {
        const floorNum = floor + 1;
        const plannedOnly = isFloorPlannedOnly(floor);
        const dimmed = isFloorDimmed(floor);
        const isUpperLandmark = isLandmark && floor >= 2;
        const slabW = isUpperLandmark ? 12.8 : 16.0;
        const slabD = isUpperLandmark ? 9.6 : 12.0;
        const ySlab = floor * FLOOR_H;

        const slabMatch =
          deviations.find(
            (d) => d.type.toLowerCase() === 'slab' && (d.floor_number ?? 4) === floorNum
          ) || (floor === 3 ? deviations.find((d) => d.type.toLowerCase() === 'slab') : null);

        const slabOpacity = dimmed
          ? 0.16
          : plannedOnly
          ? 0.24
          : isOverlay
          ? 0.92
          : isBim
          ? 0.96
          : 0.98;

        const baseSlabColor = plannedOnly
          ? '#9CA3AF'
          : isHeatmap
          ? slabMatch
            ? getStatusHex(slabMatch.severity)
            : INSPECTION_STATUS_SPECS.correct.hex
          : isWireframe
          ? '#22D3EE'
          : isBim
          ? '#60a5fa'
          : isLandmark
          ? '#d8cab4'
          : '#aeb6bf';

        const facadeOpacity = dimmed
          ? 0.08
          : plannedOnly
          ? 0.1
          : isOverlay
          ? 0.42
          : isHeatmap
          ? 0.22
          : isBim
          ? 0.58
          : 0.72;

        const showFacadeEnvelope = !isWireframe && !plannedOnly;

        return (
          <group key={`floor-assembly-${floor}`} name={`Floor_${floorNum}`}>
            {/* Main Concrete / Stone Structural Floor Slab */}
            <mesh
              position={[0, ySlab, 0]}
              castShadow
              receiveShadow
              onClick={(e) =>
                handleElementClick(
                  e,
                  slabMatch || {
                    id: `SLAB-L${floorNum}`,
                    type: 'slab',
                    severity: plannedOnly ? 'missing' : 'correct',
                    floor_number: floorNum,
                    planned_pos: [0, ySlab, 0],
                    actual_pos: [0, ySlab, 0],
                    deviation: plannedOnly ? 0 : 2.1,
                    status: plannedOnly ? 'Planned (Not Yet Built)' : 'Construction Matches',
                    dimensions: `${slabW}.0m x ${slabD}.0m x 0.35m`,
                    confidence: 0.98,
                    material: isLandmark
                      ? 'Post-Tensioned M40 RCC + Travertine Soffit'
                      : 'Post-Tensioned M40 RCC Slab',
                    partHierarchy: `Superstructure / Floor ${floorNum} / Primary Deck`,
                    recommendation: plannedOnly
                      ? `Floor ${floorNum} is in planned BIM state at this timeline snapshot.`
                      : 'Slab elevation & thickness match approved BIM tolerance.',
                  }
                )
              }
            >
              <boxGeometry args={[slabW, 0.34, slabD]} />
              <meshStandardMaterial
                map={!isWireframe && !isHeatmap && !plannedOnly ? (isLandmark ? textures.sandstoneMap : textures.concreteMap) : null}
                bumpMap={!isWireframe && !isHeatmap && !plannedOnly ? (isLandmark ? textures.sandstoneBump : textures.concreteBump) : null}
                bumpScale={0.02}
                color={baseSlabColor}
                wireframe={isWireframe || plannedOnly}
                roughness={isLandmark ? 0.65 : 0.72}
                metalness={0.12}
                transparent={slabOpacity < 0.99}
                opacity={slabOpacity}
              />
            </mesh>

            {/* Architectural Spandrel Fascia Cornice Band */}
            {!isWireframe && !plannedOnly && (
              <mesh position={[0, ySlab - 0.16, 0]} castShadow receiveShadow>
                <boxGeometry args={[slabW + 0.24, 0.24, slabD + 0.24]} />
                <meshStandardMaterial
                  map={isLandmark ? textures.sandstoneMap : textures.concreteMap}
                  color={
                    isHeatmap && slabMatch
                      ? getStatusHex(slabMatch.severity)
                      : isLandmark
                      ? '#e5d8c3'
                      : '#475569'
                  }
                  roughness={0.55}
                  metalness={0.18}
                  transparent={dimmed}
                  opacity={dimmed ? 0.2 : 1}
                />
              </mesh>
            )}

            {/* Engineering BIM Blueprint Edge Highlight (subtle in overlay/wireframe) */}
            {(isWireframe || isBim || plannedOnly) && (
              <mesh position={[0, ySlab, 0]}>
                <boxGeometry args={[slabW + 0.05, 0.36, slabD + 0.05]} />
                <meshBasicMaterial
                  color={plannedOnly ? '#9CA3AF' : '#22D3EE'}
                  wireframe
                  transparent
                  opacity={dimmed ? 0.08 : plannedOnly ? 0.32 : 0.22}
                />
              </mesh>
            )}

            {/* ── Real Architectural Curtain-Wall Glass Facade + Mullions + Stone Corner Piers ── */}
            {showFacadeEnvelope && (
              <group position={[0, ySlab + FLOOR_H * 0.5, 0]}>
                {/* Front & Rear Glazed Curtain Walls */}
                {[-slabD / 2 + 0.18, slabD / 2 - 0.18].map((zPos, zi) => (
                  <mesh key={`cw-z-${zi}`} position={[0, 0, zPos]} receiveShadow>
                    <boxGeometry args={[slabW - 0.7, FLOOR_H - 0.38, 0.12]} />
                    <meshPhysicalMaterial
                      map={textures.curtainWallMap}
                      roughnessMap={textures.curtainWallRoughness}
                      color={
                        isHeatmap
                          ? '#334155'
                          : isLandmark
                          ? '#93c5fd'
                          : '#7dd3fc'
                      }
                      metalness={0.25}
                      roughness={0.18}
                      clearcoat={0.92}
                      clearcoatRoughness={0.12}
                      reflectivity={0.9}
                      transparent
                      opacity={facadeOpacity}
                      depthWrite={false}
                    />
                  </mesh>
                ))}

                {/* Left & Right Glazed Curtain Walls */}
                {[-slabW / 2 + 0.18, slabW / 2 - 0.18].map((xPos, xi) => (
                  <mesh key={`cw-x-${xi}`} position={[xPos, 0, 0]} receiveShadow>
                    <boxGeometry args={[0.12, FLOOR_H - 0.38, slabD - 0.7]} />
                    <meshPhysicalMaterial
                      map={textures.curtainWallMap}
                      roughnessMap={textures.curtainWallRoughness}
                      color={
                        isHeatmap
                          ? '#334155'
                          : isLandmark
                          ? '#93c5fd'
                          : '#7dd3fc'
                      }
                      metalness={0.25}
                      roughness={0.18}
                      clearcoat={0.92}
                      clearcoatRoughness={0.12}
                      reflectivity={0.9}
                      transparent
                      opacity={facadeOpacity}
                      depthWrite={false}
                    />
                  </mesh>
                ))}

                {/* Corner Architectural Stone / Concrete Shear Piers */}
                {[
                  [-slabW / 2 + 0.25, -slabD / 2 + 0.25],
                  [slabW / 2 - 0.25, -slabD / 2 + 0.25],
                  [-slabW / 2 + 0.25, slabD / 2 - 0.25],
                  [slabW / 2 - 0.25, slabD / 2 - 0.25],
                ].map(([cx, cz], ci) => (
                  <mesh key={`pier-${ci}`} position={[cx, 0, cz]} castShadow receiveShadow>
                    <boxGeometry args={[0.68, FLOOR_H - 0.28, 0.68]} />
                    <meshStandardMaterial
                      map={isLandmark ? textures.sandstoneMap : textures.concreteMap}
                      bumpMap={isLandmark ? textures.sandstoneBump : textures.concreteBump}
                      bumpScale={0.02}
                      color={isLandmark ? '#dfd0b8' : '#cbd5e1'}
                      roughness={0.62}
                      metalness={0.08}
                      transparent={dimmed}
                      opacity={dimmed ? 0.18 : 0.94}
                    />
                  </mesh>
                ))}

                {/* Vertical Aluminum / Bronze Facade Mullions */}
                {[-slabW * 0.28, 0, slabW * 0.28].map((mx, mi) =>
                  [-slabD / 2 + 0.14, slabD / 2 - 0.14].map((mz, mzi) => (
                    <mesh key={`mullion-fb-${mi}-${mzi}`} position={[mx, 0, mz]}>
                      <boxGeometry args={[0.14, FLOOR_H - 0.36, 0.18]} />
                      <meshStandardMaterial
                        map={textures.steelMap}
                        color={isLandmark ? '#786248' : '#64748b'}
                        metalness={0.65}
                        roughness={0.35}
                        transparent={dimmed}
                        opacity={dimmed ? 0.15 : 0.9}
                      />
                    </mesh>
                  ))
                )}

                {/* Cantilevered Balcony Loggias (Standard Tower Upper Floors) */}
                {!isLandmark && floor >= 1 && (
                  <group position={[0, -FLOOR_H * 0.5 + 0.18, slabD / 2 + 0.55]}>
                    <mesh castShadow receiveShadow>
                      <boxGeometry args={[6.2, 0.18, 1.1]} />
                      <meshStandardMaterial
                        map={textures.concreteMap}
                        color="#cbd5e1"
                        roughness={0.65}
                        transparent={dimmed}
                        opacity={dimmed ? 0.15 : 0.95}
                      />
                    </mesh>
                    {/* Tempered Glass Balustrade */}
                    <mesh position={[0, 0.52, 0.48]}>
                      <boxGeometry args={[6.1, 0.85, 0.06]} />
                      <meshPhysicalMaterial
                        color="#bae6fd"
                        metalness={0.1}
                        roughness={0.08}
                        clearcoat={1}
                        transparent
                        opacity={dimmed ? 0.1 : 0.45}
                      />
                    </mesh>
                  </group>
                )}

                {/* ITC Royal Bengal Setback Terrace Parapet & Balustrade at Floor 3 Transition */}
                {isLandmark && floor === 2 && (
                  <group position={[0, -FLOOR_H * 0.5 + 0.45, 0]}>
                    {[-7.8, 7.8].map((px, idx) => (
                      <mesh key={`podium-bal-${idx}`} position={[px, 0, 0]} castShadow>
                        <boxGeometry args={[0.25, 0.72, 11.8]} />
                        <meshStandardMaterial
                          map={textures.sandstoneMap}
                          color="#e5d7c1"
                          roughness={0.68}
                        />
                      </mesh>
                    ))}
                    {[-5.8, 5.8].map((pz, idx) => (
                      <mesh key={`podium-bal-z-${idx}`} position={[0, 0, pz]} castShadow>
                        <boxGeometry args={[15.8, 0.72, 0.25]} />
                        <meshStandardMaterial
                          map={textures.sandstoneMap}
                          color="#e5d7c1"
                          roughness={0.68}
                        />
                      </mesh>
                    ))}
                  </group>
                )}
              </group>
            )}
          </group>
        );
      })}

      {/* ── 3. Porte-Cochère Grand Entrance Canopy (Floor 1 Front) ── */}
      {!isWireframe && !isFloorPlannedOnly(0) && (
        <group position={[0, FLOOR_H - 0.15, isLandmark ? 7.2 : 6.9]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[isLandmark ? 8.2 : 6.4, 0.34, 2.8]} />
            <meshStandardMaterial
              map={isLandmark ? textures.sandstoneMap : textures.steelMap}
              color={isLandmark ? '#dfd0b8' : '#334155'}
              metalness={isLandmark ? 0.12 : 0.65}
              roughness={isLandmark ? 0.55 : 0.32}
            />
          </mesh>
          {/* Steel Tension Tie Rods */}
          {[-2.6, 2.6].map((rx) => (
            <mesh key={`tie-${rx}`} position={[rx, 0.9, -0.4]} rotation={[Math.PI / 4, 0, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 2.2, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
            </mesh>
          ))}
        </group>
      )}

      {/* ── 4. Seismic Zone IV Central Dual RCC Shear Core ── */}
      {!isFloorPlannedOnly(0) && (
        <group name="Central_RCC_Shear_Core">
          {[-1.55, 1.55].map((wx, wi) => {
            const coreHeight = roofElevation - 0.35;
            const isCoreSelected =
              selectedId === coreDeviation?.id ||
              (coreDeviation?.id && highlightedIds.includes(coreDeviation.id));
            const coreColor = isWireframe
              ? '#22D3EE'
              : isHeatmap && coreDeviation
              ? getStatusHex(coreDeviation.severity)
              : isBim
              ? '#38bdf8'
              : '#64748b';

            return (
              <mesh
                key={`core-wall-${wi}`}
                position={[wx, coreHeight * 0.5, 0]}
                castShadow
                receiveShadow
                onClick={(e) =>
                  handleElementClick(
                    e,
                    coreDeviation || {
                      id: 'SW-Z4-CORE01',
                      type: 'wall',
                      severity: 'warning',
                      floor_number: 2,
                      planned_pos: [wx, coreHeight * 0.5, 0],
                      actual_pos: [wx + 0.014, coreHeight * 0.5, 0],
                      deviation: 14.3,
                      status: 'reviewed',
                      dimensions: '600mm Thick Dual Shear Wall',
                      confidence: 0.93,
                      material: 'M50 High-Strength Ductile RCC (IS 13920)',
                      partHierarchy: 'Lateral Stability System / Central Elevator Core',
                      recommendation: 'Monitor vertical formwork plumbness prior to next slipform lift.',
                    }
                  )
                }
              >
                <boxGeometry args={[0.48, coreHeight, 4.2]} />
                <meshStandardMaterial
                  map={!isWireframe && !isHeatmap ? textures.concreteMap : null}
                  bumpMap={!isWireframe && !isHeatmap ? textures.concreteBump : null}
                  bumpScale={0.02}
                  color={coreColor}
                  wireframe={isWireframe}
                  roughness={0.75}
                  metalness={0.12}
                  transparent={isOverlay}
                  opacity={isOverlay ? 0.85 : 0.96}
                  emissive={
                    isCoreSelected
                      ? '#22D3EE'
                      : coreDeviation && (isHeatmap || isOverlay)
                      ? getStatusHex(coreDeviation.severity)
                      : '#000000'
                  }
                  emissiveIntensity={isCoreSelected ? 0.65 : coreDeviation ? 0.18 : 0}
                />
              </mesh>
            );
          })}
          {/* Core Rear Elevator Link Wall */}
          <mesh position={[0, (roofElevation - 0.35) * 0.5, -1.9]} castShadow receiveShadow>
            <boxGeometry args={[3.1, roofElevation - 0.35, 0.38]} />
            <meshStandardMaterial
              map={!isWireframe && !isHeatmap ? textures.concreteMap : null}
              color={isWireframe ? '#22D3EE' : '#475569'}
              wireframe={isWireframe}
              roughness={0.78}
              transparent={isOverlay}
              opacity={isOverlay ? 0.82 : 0.95}
            />
          </mesh>
        </group>
      )}

      {/* ── 5. Grand Ballroom 24m Steel/PT Transfer Truss (ITC Royal Bengal) ── */}
      {isLandmark && !isFloorPlannedOnly(1) && (
        <group
          name="Grand_Ballroom_Transfer_Truss"
          position={[0, 6.55, 0]}
          onClick={(e) => {
            if (secondaryWarning) handleElementClick(e, secondaryWarning);
          }}
        >
          {(() => {
            const tgColor =
              secondaryWarning && (isHeatmap || isOverlay)
                ? getStatusHex(secondaryWarning.severity)
                : isWireframe || isBim
                ? '#22D3EE'
                : '#64748b';
            const tgEmissive = selectedId === secondaryWarning?.id ? '#FACC15' : '#000000';
            const tgOpacity = isFloorDimmed(1) ? 0.2 : 1;

            return (
              <>
                {/* Top & Bottom Composite Truss Chords */}
                <mesh position={[0, 0.34, 0]} castShadow>
                  <boxGeometry args={[14.6, 0.22, 0.95]} />
                  <meshStandardMaterial
                    map={!isWireframe ? textures.steelMap : null}
                    color={tgColor}
                    wireframe={isWireframe}
                    emissive={tgEmissive}
                    emissiveIntensity={0.45}
                    metalness={0.68}
                    roughness={0.32}
                    transparent={tgOpacity < 1}
                    opacity={tgOpacity}
                  />
                </mesh>
                <mesh position={[0, -0.34, 0]} castShadow>
                  <boxGeometry args={[14.6, 0.22, 0.95]} />
                  <meshStandardMaterial
                    map={!isWireframe ? textures.steelMap : null}
                    color={tgColor}
                    wireframe={isWireframe}
                    emissive={tgEmissive}
                    emissiveIntensity={0.45}
                    metalness={0.68}
                    roughness={0.32}
                    transparent={tgOpacity < 1}
                    opacity={tgOpacity}
                  />
                </mesh>
                {/* Vertical & Diagonal Warren Web Truss Members */}
                {[-6.4, -4.8, -3.2, -1.6, 0, 1.6, 3.2, 4.8, 6.4].map((tx, idx) => (
                  <group key={`truss-web-${idx}`} position={[tx, 0, 0]}>
                    <mesh castShadow>
                      <boxGeometry args={[0.18, 0.72, 0.72]} />
                      <meshStandardMaterial
                        color={tgColor}
                        wireframe={isWireframe}
                        metalness={0.65}
                        roughness={0.35}
                        transparent={tgOpacity < 1}
                        opacity={tgOpacity}
                      />
                    </mesh>
                    {idx < 8 && (
                      <mesh position={[0.8, 0, 0]} rotation={[0, 0, idx % 2 === 0 ? 0.95 : -0.95]}>
                        <boxGeometry args={[0.14, 1.72, 0.56]} />
                        <meshStandardMaterial
                          color={tgColor}
                          wireframe={isWireframe}
                          metalness={0.65}
                          roughness={0.35}
                          transparent={tgOpacity < 1}
                          opacity={tgOpacity}
                        />
                      </mesh>
                    )}
                  </group>
                ))}
              </>
            );
          })()}
        </group>
      )}

      {/* ── 6. LEED Platinum Chilled-Water MEP Header Piping ── */}
      {!isFloorPlannedOnly(1) && !isWireframe && (
        <group
          name="MEP_Chilled_Water_Header"
          position={[-4.2, 5.65, 2.2]}
          onClick={(e) =>
            handleElementClick(
              e,
              mepDeviation || {
                id: 'HVAC-CHW-R02',
                type: 'pipe',
                severity: 'critical',
                floor_number: 2,
                planned_pos: [-4.2, 5.65, 2.2],
                actual_pos: [-4.155, 5.65, 2.2],
                deviation: 45.0,
                status: 'pending',
                dimensions: 'DN300 Insulated Chilled-Water Header',
                confidence: 0.91,
                material: 'Schedule-40 Carbon Steel + Cellular Elastomeric Cladding',
                partHierarchy: 'LEED MEP Services / Plant Header',
                recommendation: 'Reroute hanger bracket 45mm clear of transfer girder encasement.',
              }
            )
          }
        >
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.16, 0.16, 6.2, 16]} />
            <meshStandardMaterial
              color={mepDeviation && (isHeatmap || isOverlay) ? getStatusHex(mepDeviation.severity) : '#0ea5e9'}
              metalness={0.75}
              roughness={0.28}
              emissive={selectedId === mepDeviation?.id ? '#22D3EE' : '#000000'}
              emissiveIntensity={0.6}
            />
          </mesh>
          {[-2.4, 0, 2.4].map((fx) => (
            <mesh key={`flange-${fx}`} position={[fx, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.23, 0.23, 0.08, 16]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.22} />
            </mesh>
          ))}
        </group>
      )}

      {/* ── 7. Architectural Structural Columns (Tuscan Colonnade / Chamfered RC Piers) ── */}
      {floors.map((floor) =>
        gridX.map((x) =>
          gridZ.map((z) => {
            if (isLandmark && floor >= 2 && (Math.abs(x) > 4 || Math.abs(z) > 3)) {
              return null;
            }
            if (isLandmark && floor === 1 && Math.abs(x) < 4 && z === 0) {
              return null;
            }

            const floorNum = floor + 1;
            const plannedOnly = isFloorPlannedOnly(floor);
            const dimmed = isFloorDimmed(floor);

            const isPrimaryTarget = isLandmark
              ? x === 6 && z === 4 && floor === 0
              : x === 2 && z === 0 && floor === 1;
            const isSecondaryTarget = !isLandmark && x === -2 && z === 4 && floor === 1;
            const isThirdTarget = !isLandmark && x === 6 && z === -4 && floor === 2;

            let matchedDev: DeviationItem | undefined;
            if (!plannedOnly) {
              if (isPrimaryTarget && primaryCritical) matchedDev = primaryCritical;
              else if (isSecondaryTarget && secondaryWarning) matchedDev = secondaryWarning;
              else if (isThirdTarget && thirdMissing) matchedDev = thirdMissing;
            }

            const colId = matchedDev ? matchedDev.id : `COL-L${floorNum}-${x}-${z}`;
            const isSelected = selectedId === colId || highlightedIds.includes(colId);

            const colColor = plannedOnly
              ? INSPECTION_STATUS_SPECS.missing.hex
              : matchedDev && (isHeatmap || isOverlay)
              ? getStatusHex(matchedDev.severity)
              : isWireframe || isBim
              ? '#22D3EE'
              : isHeatmap
              ? INSPECTION_STATUS_SPECS.correct.hex
              : isLandmark
              ? '#e4d5be'
              : '#94a3b8';

            const offset =
              matchedDev && normalizeInspectionStatus(matchedDev.severity) === 'critical' ? 0.16 : 0;
            const colEmissive = isSelected
              ? '#22D3EE'
              : matchedDev && (isHeatmap || isOverlay)
              ? getStatusHex(matchedDev.severity)
              : '#000000';
            const colEmissiveInt = isSelected ? 0.75 : matchedDev ? 0.38 : 0;
            const colOpacity = dimmed ? 0.15 : plannedOnly ? 0.32 : 0.96;

            const isTuscanCol = isLandmark && floor === 0;
            const shaftTopR = isTuscanCol ? 0.32 : 0.24;
            const shaftBotR = isTuscanCol ? 0.38 : 0.24;

            return (
              <group
                key={`col-${floor}-${x}-${z}`}
                position={[x + offset, floor * FLOOR_H, z]}
                onClick={(e) =>
                  handleElementClick(
                    e,
                    matchedDev || {
                      id: colId,
                      type: 'column',
                      severity: plannedOnly ? 'missing' : 'correct',
                      floor_number: floorNum,
                      planned_pos: [x, floor * FLOOR_H + 1.75, z],
                      actual_pos: [x, floor * FLOOR_H + 1.75, z],
                      deviation: plannedOnly ? 0 : 3.2,
                      status: plannedOnly ? 'Missing / Not Yet Constructed' : 'Construction Matches',
                      dimensions: isTuscanCol ? '0.75m Dia Tuscan Column x 3.5m' : '0.48m x 0.48m x 3.5m',
                      confidence: 0.99,
                      material: isTuscanCol
                        ? 'Cast RCC Core + Carved Dholpur Sandstone Cladding'
                        : 'M50 Reinforced Concrete Pier',
                      partHierarchy: `Primary Gravity Frame / Floor ${floorNum} / Column`,
                      recommendation: plannedOnly
                        ? `Planned Floor ${floorNum} column not yet erected in current snapshot.`
                        : 'Column plumbness & position verified within allowable limits.',
                    }
                  )
                }
              >
                {/* Pedestal Plinth Base */}
                {!isWireframe && !plannedOnly && (
                  <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
                    <boxGeometry args={[isTuscanCol ? 0.95 : 0.62, 0.3, isTuscanCol ? 0.95 : 0.62]} />
                    <meshStandardMaterial
                      map={isLandmark ? textures.sandstoneMap : textures.concreteMap}
                      color={colColor}
                      roughness={0.62}
                      transparent={colOpacity < 1}
                      opacity={colOpacity}
                    />
                  </mesh>
                )}

                {/* Main Column Shaft (Classical Tapered Tuscan vs Square/Octagonal Structural RC Pier) */}
                <mesh position={[0, FLOOR_H * 0.5, 0]} castShadow receiveShadow>
                  {isTuscanCol || isWireframe ? (
                    <cylinderGeometry args={[shaftTopR, shaftBotR, FLOOR_H - 0.34, isTuscanCol ? 20 : 8]} />
                  ) : (
                    <boxGeometry args={[0.48, FLOOR_H - 0.34, 0.48]} />
                  )}
                  <meshStandardMaterial
                    map={!isWireframe && !isHeatmap && !plannedOnly ? (isLandmark ? textures.sandstoneMap : textures.concreteMap) : null}
                    color={colColor}
                    wireframe={isWireframe || plannedOnly}
                    roughness={isLandmark ? 0.52 : 0.48}
                    metalness={0.12}
                    transparent={colOpacity < 1}
                    opacity={colOpacity}
                    emissive={colEmissive}
                    emissiveIntensity={colEmissiveInt}
                  />
                </mesh>

                {/* Column Drop Capital / Necking Ring */}
                {!isWireframe && !plannedOnly && (
                  <mesh position={[0, FLOOR_H - 0.32, 0]} castShadow receiveShadow>
                    <boxGeometry args={[isTuscanCol ? 0.92 : 0.66, 0.24, isTuscanCol ? 0.92 : 0.66]} />
                    <meshStandardMaterial
                      map={isLandmark ? textures.sandstoneMap : textures.concreteMap}
                      color={colColor}
                      roughness={0.58}
                      transparent={colOpacity < 1}
                      opacity={colOpacity}
                    />
                  </mesh>
                )}
              </group>
            );
          })
        )
      )}

      {/* ── 8. Rooftop Mechanical Penthouse, Parapet & Architectural Crown ── */}
      {!isWireframe && (
        <group name="Rooftop_Crown_MEP" position={[0, roofElevation - 0.17, 0]}>
          {/* Perimeter Roof Parapet Wall */}
          {(() => {
            const rw = isLandmark && topConstructedFloor >= 2 ? 12.8 : 16.0;
            const rd = isLandmark && topConstructedFloor >= 2 ? 9.6 : 12.0;
            return (
              <>
                <mesh position={[0, 0.45, rd / 2 - 0.14]} castShadow receiveShadow>
                  <boxGeometry args={[rw, 0.75, 0.28]} />
                  <meshStandardMaterial
                    map={isLandmark ? textures.sandstoneMap : textures.concreteMap}
                    color={isLandmark ? '#e3d5bf' : '#64748b'}
                    roughness={0.62}
                  />
                </mesh>
                <mesh position={[0, 0.45, -rd / 2 + 0.14]} castShadow receiveShadow>
                  <boxGeometry args={[rw, 0.75, 0.28]} />
                  <meshStandardMaterial
                    map={isLandmark ? textures.sandstoneMap : textures.concreteMap}
                    color={isLandmark ? '#e3d5bf' : '#64748b'}
                    roughness={0.62}
                  />
                </mesh>
                <mesh position={[rw / 2 - 0.14, 0.45, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.28, 0.75, rd - 0.5]} />
                  <meshStandardMaterial
                    map={isLandmark ? textures.sandstoneMap : textures.concreteMap}
                    color={isLandmark ? '#e3d5bf' : '#64748b'}
                    roughness={0.62}
                  />
                </mesh>
                <mesh position={[-rw / 2 + 0.14, 0.45, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.28, 0.75, rd - 0.5]} />
                  <meshStandardMaterial
                    map={isLandmark ? textures.sandstoneMap : textures.concreteMap}
                    color={isLandmark ? '#e3d5bf' : '#64748b'}
                    roughness={0.62}
                  />
                </mesh>
              </>
            );
          })()}

          {/* Mechanical Penthouse / Overrun & Rooftop Crown */}
          <mesh position={[0, 1.05, 0]} castShadow receiveShadow>
            <boxGeometry args={[5.4, 1.85, 4.6]} />
            <meshStandardMaterial
              map={isLandmark ? textures.sandstoneMap : textures.steelMap}
              color={isLandmark ? '#dfd0b8' : '#334155'}
              roughness={isLandmark ? 0.58 : 0.4}
              metalness={isLandmark ? 0.15 : 0.55}
            />
          </mesh>

          {/* Architectural Stepped Cupola / Lantern Crown (ITC Royal Bengal) */}
          {isLandmark ? (
            <group position={[0, 2.0, 0]}>
              <mesh position={[0, 0.35, 0]} castShadow>
                <boxGeometry args={[3.6, 0.7, 3.2]} />
                <meshStandardMaterial
                  map={textures.sandstoneMap}
                  color="#eadcc7"
                  roughness={0.55}
                />
              </mesh>
              <mesh position={[0, 1.05, 0]} castShadow>
                <cylinderGeometry args={[0.1, 1.65, 1.0, 4]} />
                <meshStandardMaterial
                  map={textures.steelMap}
                  color="#94a3b8"
                  metalness={0.75}
                  roughness={0.28}
                />
              </mesh>
              <mesh position={[0, 2.3, 0]}>
                <cylinderGeometry args={[0.03, 0.08, 1.8, 8]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
              </mesh>
            </group>
          ) : (
            /* Dual Rooftop HVAC Chiller Cooling Units (Standard Tower) */
            <group position={[-4.2, 0.62, -2.0]}>
              {[-1.1, 1.1].map((cx) => (
                <group key={`hvac-${cx}`} position={[cx, 0, 0]}>
                  <mesh castShadow receiveShadow>
                    <boxGeometry args={[0.9, 1.0, 1.5]} />
                    <meshStandardMaterial map={textures.steelMap} color="#475569" metalness={0.6} roughness={0.4} />
                  </mesh>
                  <mesh position={[0, 0.54, 0]}>
                    <cylinderGeometry args={[0.35, 0.35, 0.12, 16]} />
                    <meshStandardMaterial color="#0f172a" metalness={0.8} roughness={0.3} />
                  </mesh>
                </group>
              ))}
            </group>
          )}
        </group>
      )}

      {/* ── 9. Critical Deviation Target Beacon ── */}
      {(isHeatmap || isOverlay) && !isFloorPlannedOnly(isLandmark ? 0 : 1) && (
        <group position={isLandmark ? [6.16, 1.75, 4] : [2.16, FLOOR_H + 1.75, 0]}>
          <pointLight color="#EF4444" intensity={2.8} distance={6.5} />
          <mesh>
            <sphereGeometry args={[0.72, 16, 16]} />
            <meshBasicMaterial color="#EF4444" transparent opacity={0.32} wireframe />
          </mesh>
        </group>
      )}
    </group>
  );
};

export default BuildingModel;
