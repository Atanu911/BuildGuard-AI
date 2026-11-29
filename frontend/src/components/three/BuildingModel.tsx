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
  architectureType?: string | null;
  architectureMeta?: {
    archetype?: string;
    matched_real_building?: boolean;
    real_title?: string | null;
    has_spire?: boolean;
    has_dome?: boolean;
    has_skybridge?: boolean;
    facade_tint?: string;
  } | null;
  projectName?: string;
  numFloors?: number;
  deviations?: DeviationItem[];
  onSelectComponent?: (comp: DeviationItem) => void;
  selectedId?: string | null;
  selectedFloor?: number | null;
  maxConstructedFloor?: number | null;
  highlightedIds?: string[];
  measureMode?: boolean;
  onMeasureClick?: (coords: [number, number, number]) => void;
  disableSelection?: boolean;
  groupRefExternal?: React.RefObject<THREE.Group>;
}

const DEFAULT_FLOOR_H = 3.5;

export const BuildingModel: React.FC<BuildingModelProps> = ({
  mode,
  isLandmark = false,
  architectureType,
  architectureMeta,
  projectName,
  numFloors,
  deviations = [],
  onSelectComponent,
  selectedId,
  selectedFloor = null,
  maxConstructedFloor = null,
  highlightedIds = [],
  measureMode = false,
  onMeasureClick,
  disableSelection = false,
  groupRefExternal,
}) => {
  const internalRef = useRef<THREE.Group>(null);
  const groupRef = groupRefExternal || internalRef;

  const textures = useMemo(() => getArchitecturalTextures(), []);

  if (mode === 'scan') {
    return null;
  }

  const lowerName = (projectName || '').toLowerCase();
  const explicitArch = architectureType || architectureMeta?.archetype || '';

  const isItc =
    explicitArch === 'itc' || isLandmark || lowerName.includes('itc') || lowerName.includes('royal');
  const isBurjSpire = explicitArch === 'burj_spire';
  const isTwinTowers = explicitArch === 'twin_towers';
  const isLatticeTower = explicitArch === 'lattice_tower';
  const isTriSkypark = explicitArch === 'tri_skypark';
  const isDiagridCurved = explicitArch === 'diagrid_curved';
  const isShardPyramid = explicitArch === 'shard_pyramid';
  const isDomeMonument = explicitArch === 'dome_monument';
  const isCantilever = explicitArch === 'cantilever';

  const isSkyline =
    !isItc &&
    !isBurjSpire &&
    !isTwinTowers &&
    !isLatticeTower &&
    !isTriSkypark &&
    !isDiagridCurved &&
    !isShardPyramid &&
    !isDomeMonument &&
    !isCantilever &&
    (explicitArch === 'skyline' ||
      lowerName.includes('skyline') ||
      (numFloors ?? 0) >= 35);
  const isKairo =
    !isItc &&
    !isSkyline &&
    !isCantilever &&
    (explicitArch === 'kairo' ||
      lowerName.includes('kairo') ||
      lowerName.includes('pavilion'));

  const isTallArchetype = isSkyline || isBurjSpire || isShardPyramid || isDiagridCurved || isTwinTowers || isLatticeTower || isTriSkypark;
  const FLOOR_H = isBurjSpire || isShardPyramid ? 1.55 : isSkyline ? 1.72 : isCantilever ? 2.6 : DEFAULT_FLOOR_H;

  const floorCount = isItc
    ? 5
    : isBurjSpire
    ? 14
    : isShardPyramid
    ? 12
    : isSkyline
    ? 12
    : isCantilever
    ? 7
    : isKairo
    ? 5
    : numFloors
    ? numFloors <= 7
      ? Math.max(3, numFloors)
      : Math.min(7, Math.max(4, Math.round(numFloors / 6)))
    : 4;
  const floors = Array.from({ length: floorCount }, (_, idx) => idx);
  const gridX = isSkyline || isBurjSpire || isShardPyramid ? [-2.7, 0, 2.7] : [-6, -2, 2, 6];
  const gridZ = isSkyline || isBurjSpire || isShardPyramid ? [-2.2, 2.2] : [-4, 0, 4];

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
  const fourthUncertain = deviations.find(
    (d) => normalizeInspectionStatus(d.severity) === 'uncertain'
  );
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
    if (disableSelection) {
      return;
    }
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
  const isSpecialtyGeometry = isTwinTowers || isLatticeTower || isTriSkypark || isDiagridCurved || isDomeMonument;

  if (isSpecialtyGeometry) {
    const glassCol = isHeatmap ? '#334155' : isBim ? '#60a5fa' : isWireframe ? '#22D3EE' : '#38bdf8';
    const stoneCol = isBim ? '#93c5fd' : isWireframe ? '#22D3EE' : isDomeMonument ? '#f1efe9' : '#cbd5e1';
    const frameCol = isWireframe ? '#22D3EE' : isDomeMonument ? '#d6c6ae' : '#475569';
    const baseSpecY = isTallArchetype ? -7.0 : -5.0;

    return (
      <group
        ref={groupRef}
        position={[0, baseSpecY, 0]}
        name={projectName ? `${projectName.replace(/\s+/g, '_')}_Twin` : 'Specialty_Landmark_Twin'}
      >
        {/* Site Plaza Deck */}
        {!isWireframe && (
          <mesh position={[0, -0.3, 0]} receiveShadow>
            <boxGeometry args={[22, 0.5, 18]} />
            <meshStandardMaterial
              map={textures.plazaMap}
              color={isDomeMonument ? '#cbbba0' : '#334155'}
              roughness={0.82}
            />
          </mesh>
        )}

        {/* 1. Twin Connected Skybridge Towers (Petronas / Twin Skybridge Lookalike) */}
        {isTwinTowers && (
          <group>
            {[-4.6, 4.6].map((tx, ti) => (
              <group key={`twin-${ti}`} position={[tx, 0, 0]}>
                {Array.from({ length: 10 }, (_, fl) => {
                  const y = fl * 2.0;
                  const w = fl >= 8 ? 3.2 : fl >= 6 ? 4.2 : 5.0;
                  const matched = deviations[ti * 2 + (fl % 2)] || deviations[0];
                  return (
                    <group key={`t-${ti}-${fl}`} position={[0, y, 0]}>
                      <mesh
                        castShadow
                        receiveShadow
                        onClick={(e) =>
                          handleElementClick(
                            e,
                            matched || {
                              id: `TWIN-${ti + 1}-L${fl + 1}`,
                              type: 'slab',
                              severity: fl === 4 && ti === 1 ? 'warning' : 'correct',
                              floor_number: fl + 1,
                              planned_pos: [tx, y, 0],
                              actual_pos: [tx, y, 0],
                              deviation: fl === 4 && ti === 1 ? 14.2 : 2.1,
                              status: 'pending',
                              material: 'Stainless Steel Curtain Wall + High-Strength RCC Core',
                            }
                          )
                        }
                      >
                        <boxGeometry args={[w + 0.3, 0.25, w + 0.3]} />
                        <meshStandardMaterial color={stoneCol} wireframe={isWireframe} metalness={0.2} roughness={0.5} />
                      </mesh>
                      {!isWireframe && (
                        <mesh position={[0, 1.0, 0]} castShadow>
                          <cylinderGeometry args={[w * 0.52, w * 0.55, 1.85, 8]} />
                          <meshPhysicalMaterial
                            color={glassCol}
                            metalness={0.35}
                            roughness={0.15}
                            clearcoat={0.9}
                            transparent
                            opacity={isOverlay ? 0.72 : 0.85}
                          />
                        </mesh>
                      )}
                    </group>
                  );
                })}
                {/* Crown Spire */}
                <mesh position={[0, 21.8, 0]} castShadow>
                  <cylinderGeometry args={[0.04, 0.35, 3.8, 8]} />
                  <meshStandardMaterial color="#e2e8f0" wireframe={isWireframe} metalness={0.9} roughness={0.2} />
                </mesh>
              </group>
            ))}
            {/* Double-Deck Glazed Skybridge connecting Towers at Floor 5 */}
            <group position={[0, 9.8, 0]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[6.4, 1.25, 1.75]} />
                <meshPhysicalMaterial
                  color={isHeatmap ? '#22C55E' : '#bae6fd'}
                  wireframe={isWireframe}
                  metalness={0.5}
                  roughness={0.18}
                  transparent
                  opacity={0.85}
                />
              </mesh>
              <mesh position={[0, -0.7, 0]}>
                <boxGeometry args={[6.6, 0.22, 1.9]} />
                <meshStandardMaterial color={frameCol} metalness={0.7} />
              </mesh>
            </group>
          </group>
        )}

        {/* 2. Tapered Diagrid Glass Tower (The Gherkin / Diagrid Lookalike) */}
        {isDiagridCurved && (
          <group>
            {Array.from({ length: 12 }, (_, fl) => {
              const y = fl * 1.75;
              const t = fl / 11;
              const radius = 3.8 * Math.sin(0.35 + t * 2.25) + 1.05;
              const matched = deviations[fl % Math.max(1, deviations.length)];
              return (
                <group key={`diag-${fl}`} position={[0, y, 0]}>
                  <mesh
                    castShadow
                    receiveShadow
                    onClick={(e) =>
                      handleElementClick(
                        e,
                        matched || {
                          id: `DIAG-RING-L${fl + 1}`,
                          type: 'column',
                          severity: fl === 5 ? 'warning' : 'correct',
                          floor_number: fl + 1,
                          planned_pos: [0, y, 0],
                          actual_pos: [0, y, 0],
                          deviation: fl === 5 ? 11.4 : 1.8,
                          status: 'pending',
                          material: 'Tubular Steel Diagrid + Curved Double Glazing',
                        }
                      )
                    }
                  >
                    <cylinderGeometry args={[radius, radius * 1.03, 0.22, 18]} />
                    <meshStandardMaterial color={frameCol} wireframe={isWireframe} metalness={0.65} roughness={0.3} />
                  </mesh>
                  {!isWireframe && (
                    <mesh position={[0, 0.88, 0]}>
                      <cylinderGeometry args={[radius * 0.96, radius * 0.99, 1.56, 18]} />
                      <meshPhysicalMaterial
                        color={fl % 3 === 0 ? '#10b981' : glassCol}
                        metalness={0.28}
                        roughness={0.14}
                        clearcoat={0.95}
                        transparent
                        opacity={0.72}
                      />
                    </mesh>
                  )}
                </group>
              );
            })}
            {/* Glazed Ovoid Cap */}
            <mesh position={[0, 21.3, 0]} castShadow>
              <sphereGeometry args={[2.1, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshPhysicalMaterial color={glassCol} wireframe={isWireframe} metalness={0.3} roughness={0.12} transparent opacity={0.8} />
            </mesh>
          </group>
        )}

        {/* 3. Eiffel / Lattice Steel Observation Tower */}
        {isLatticeTower && (
          <group>
            {/* 4 Inclined Curved Corner Pylon Legs converging upward */}
            {[
              [-1, -1],
              [1, -1],
              [-1, 1],
              [1, 1],
            ].map(([sx, sz], li) => (
              <mesh
                key={`leg-${li}`}
                position={[sx * 2.5, 11.2, sz * 2.5]}
                rotation={[sz * -0.18, 0, sx * 0.18]}
                castShadow
                onClick={(e) =>
                  handleElementClick(
                    e,
                    deviations[0] || {
                      id: `TRUSS-PYLON-${li + 1}`,
                      type: 'column',
                      severity: li === 0 ? 'warning' : 'correct',
                      floor_number: 1,
                      planned_pos: [sx * 2.5, 11.2, sz * 2.5],
                      actual_pos: [sx * 2.5, 11.2, sz * 2.5],
                      deviation: 6.2,
                      status: 'pending',
                      material: 'Puddled Wrought-Iron Riveted Lattice Truss',
                    }
                  )
                }
              >
                <cylinderGeometry args={[0.35, 1.35, 22.8, 6]} />
                <meshStandardMaterial color={isWireframe ? '#22D3EE' : '#8b7355'} wireframe={isWireframe} metalness={0.6} roughness={0.45} />
              </mesh>
            ))}
            {/* Observation Decks */}
            {[
              { y: 5.5, w: 9.2 },
              { y: 11.2, w: 5.8 },
              { y: 18.8, w: 2.8 },
            ].map((dk, di) => (
              <mesh key={`deck-${di}`} position={[0, dk.y, 0]} castShadow receiveShadow>
                <boxGeometry args={[dk.w, 0.75, dk.w]} />
                <meshStandardMaterial color={isWireframe ? '#22D3EE' : '#9c8468'} wireframe={isWireframe} metalness={0.5} roughness={0.45} />
              </mesh>
            ))}
            {/* Top Radio Spire */}
            <mesh position={[0, 23.8, 0]}>
              <cylinderGeometry args={[0.04, 0.25, 5.2, 8]} />
              <meshStandardMaterial color="#e2e8f0" wireframe={isWireframe} metalness={0.9} roughness={0.2} />
            </mesh>
          </group>
        )}

        {/* 4. Tri-Tower + Boat SkyPark Deck (Marina Bay Sands) */}
        {isTriSkypark && (
          <group>
            {[-5.6, 0, 5.6].map((tx, ti) => (
              <group key={`mbs-${ti}`} position={[tx, 8.8, 0]} rotation={[0, 0, 0.08]}>
                <mesh
                  castShadow
                  receiveShadow
                  onClick={(e) =>
                    handleElementClick(
                      e,
                      deviations[ti] || {
                        id: `MBS-TOWER-${ti + 1}`,
                        type: 'wall',
                        severity: ti === 1 ? 'warning' : 'correct',
                        floor_number: 1,
                        planned_pos: [tx, 8.8, 0],
                        actual_pos: [tx, 8.8, 0],
                        deviation: 9.4,
                        status: 'pending',
                        material: 'Inclined Post-Tensioned Shear Wall + Atrium Glazing',
                      }
                    )
                  }
                >
                  <boxGeometry args={[2.9, 17.6, 5.2]} />
                  <meshPhysicalMaterial
                    color={glassCol}
                    wireframe={isWireframe}
                    metalness={0.3}
                    roughness={0.18}
                    transparent
                    opacity={0.78}
                  />
                </mesh>
              </group>
            ))}
            {/* Cantilevered SkyPark Boat Deck */}
            <group position={[0.4, 18.0, 0]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[18.8, 0.9, 4.4]} />
                <meshStandardMaterial color={stoneCol} wireframe={isWireframe} metalness={0.35} roughness={0.4} />
              </mesh>
              <mesh position={[0, 0.55, 0]}>
                <boxGeometry args={[15.5, 0.2, 3.0]} />
                <meshStandardMaterial color="#0ea5e9" wireframe={isWireframe} roughness={0.15} />
              </mesh>
            </group>
          </group>
        )}

        {/* 5. Classical Dome Monument & 4 Minarets (Taj Mahal / Victoria Memorial / Capitol) */}
        {isDomeMonument && (
          <group>
            {/* Raised Marble Terrace Plinth */}
            <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
              <boxGeometry args={[15.6, 1.8, 15.6]} />
              <meshStandardMaterial color={stoneCol} wireframe={isWireframe} roughness={0.55} />
            </mesh>
            {/* Grand Central Chamfered Mausoleum / Chamber */}
            <mesh
              position={[0, 4.8, 0]}
              castShadow
              receiveShadow
              onClick={(e) =>
                handleElementClick(
                  e,
                  deviations[0] || {
                    id: 'DOME-CHAMBER-MAIN',
                    type: 'wall',
                    severity: 'correct',
                    floor_number: 1,
                    planned_pos: [0, 4.8, 0],
                    actual_pos: [0, 4.8, 0],
                    deviation: 2.4,
                    status: 'resolved',
                    material: 'Makrana White Marble Cladding over Brick-Lime Masonry',
                  }
                )
              }
            >
              <cylinderGeometry args={[5.4, 5.4, 6.2, 8]} />
              <meshStandardMaterial color={stoneCol} wireframe={isWireframe} roughness={0.48} />
            </mesh>
            {/* Cylindrical Drum + Iconic Central Onion Dome + Finial */}
            <mesh position={[0, 8.8, 0]} castShadow>
              <cylinderGeometry args={[2.8, 2.9, 2.0, 24]} />
              <meshStandardMaterial color={stoneCol} wireframe={isWireframe} roughness={0.45} />
            </mesh>
            <mesh position={[0, 11.1, 0]} castShadow>
              <sphereGeometry args={[3.15, 24, 18]} />
              <meshStandardMaterial color={stoneCol} wireframe={isWireframe} roughness={0.35} />
            </mesh>
            <mesh position={[0, 14.9, 0]}>
              <cylinderGeometry args={[0.04, 0.14, 2.0, 10]} />
              <meshStandardMaterial color="#f59e0b" wireframe={isWireframe} metalness={0.85} roughness={0.2} />
            </mesh>
            {/* 4 Corner Minarets */}
            {[
              [-6.4, -6.4],
              [6.4, -6.4],
              [-6.4, 6.4],
              [6.4, 6.4],
            ].map(([mx, mz], mi) => (
              <group key={`minaret-${mi}`} position={[mx, 5.2, mz]}>
                <mesh castShadow>
                  <cylinderGeometry args={[0.42, 0.62, 7.6, 14]} />
                  <meshStandardMaterial color={stoneCol} wireframe={isWireframe} roughness={0.5} />
                </mesh>
                <mesh position={[0, 4.1, 0]}>
                  <sphereGeometry args={[0.5, 12, 10]} />
                  <meshStandardMaterial color={stoneCol} wireframe={isWireframe} roughness={0.4} />
                </mesh>
              </group>
            ))}
          </group>
        )}
      </group>
    );
  }

  return (
    <group
      ref={groupRef}
      position={[0, isTallArchetype ? -7.5 : -5, 0]}
      name={isItc ? 'ITC_Royal_Bengal_Twin' : isSkyline ? 'Skyline_Residency_Twin' : isKairo ? 'Kairo_Pavilion_Twin' : 'Architectural_Digital_Twin'}
    >
      {/* ── 1. Real-Life Site Plaza, Driveway Apron & Foundation Plinth ── */}
      {!isWireframe && (
        <group name="Site_Foundation_Plaza">
          {/* Paved Architectural Plaza Deck */}
          <mesh position={[0, -0.35, 0]} receiveShadow>
            <boxGeometry args={[isSkyline ? 18 : 24, 0.5, isSkyline ? 15 : 19]} />
            <meshStandardMaterial
              map={textures.plazaMap}
              bumpMap={textures.plazaBump}
              bumpScale={0.03}
              color={isItc ? '#b8a994' : isSkyline ? '#334155' : '#475569'}
              roughness={0.82}
              metalness={0.08}
            />
          </mesh>

          {/* Foundation Mat Cap / Plinth Edge */}
          <mesh position={[0, -0.04, 0]} receiveShadow castShadow>
            <boxGeometry args={[isSkyline ? 12.2 : 17.8, 0.22, isSkyline ? 10.2 : 13.8]} />
            <meshStandardMaterial
              map={isItc ? textures.sandstoneMap : textures.concreteMap}
              bumpMap={isItc ? textures.sandstoneBump : textures.concreteBump}
              bumpScale={0.025}
              color={isItc ? '#e3d5bf' : '#94a3b8'}
              roughness={0.72}
              metalness={0.06}
            />
          </mesh>

          {/* Front Driveway & Curb Apron */}
          <mesh position={[0, -0.58, isSkyline ? 6.2 : 7.9]} receiveShadow>
            <boxGeometry args={[isSkyline ? 18 : 24, 0.08, 3.0]} />
            <meshStandardMaterial color="#1f2937" roughness={0.92} metalness={0.04} />
          </mesh>
          <mesh position={[0, -0.49, isSkyline ? 4.8 : 6.22]} receiveShadow>
            <boxGeometry args={[isSkyline ? 18 : 24, 0.14, 0.2]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.75} />
          </mesh>

          {/* Landscaped Planter Beds flanking entrance */}
          {[isSkyline ? -5.0 : -7.2, isSkyline ? 5.0 : 7.2].map((px) => (
            <group key={`planter-${px}`} position={[px, 0.05, isSkyline ? 5.2 : 6.8]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[isSkyline ? 2.6 : 3.4, 0.42, 1.2]} />
                <meshStandardMaterial
                  map={isItc ? textures.sandstoneMap : textures.concreteMap}
                  color={isItc ? '#d6c6ae' : '#64748b'}
                  roughness={0.78}
                />
              </mesh>
              <mesh position={[0, 0.26, 0]} receiveShadow>
                <boxGeometry args={[isSkyline ? 2.2 : 3.0, 0.16, 0.9]} />
                <meshStandardMaterial color="#1f5134" roughness={0.9} />
              </mesh>
              {[-0.75, 0, 0.75].map((tx) => (
                <mesh key={`shrub-${tx}`} position={[tx, 0.52, 0]} castShadow>
                  <icosahedronGeometry args={[0.28, 1]} />
                  <meshStandardMaterial color="#2d6a4f" roughness={0.85} />
                </mesh>
              ))}
            </group>
          ))}

          {/* Grand Entrance Steps */}
          {[0, 1, 2].map((step) => (
            <mesh
              key={`step-${step}`}
              position={[0, -0.22 + step * 0.1, (isSkyline ? 5.1 : 6.6) - step * 0.35]}
              receiveShadow
            >
              <boxGeometry args={[isSkyline ? 4.8 : 6.4, 0.1, 0.4]} />
              <meshStandardMaterial
                color={isItc ? '#d9cbb6' : '#cbd5e1'}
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

        // Tailored floor-plate geometry per landmark/architecture
        let slabW = 16.0;
        let slabD = 12.0;
        let cantileverOffsetX = 0;

        if (isItc) {
          const isUpperLandmark = floor >= 2;
          slabW = isUpperLandmark ? 12.8 : 16.0;
          slabD = isUpperLandmark ? 9.6 : 12.0;
        } else if (isBurjSpire) {
          // Stepped setback supertall spire tapering dramatically skyward (Burj Khalifa / Empire State)
          const progress = floor / Math.max(1, floorCount - 1);
          slabW = Number((12.4 - progress * 9.2).toFixed(2));
          slabD = Number((10.2 - progress * 7.4).toFixed(2));
        } else if (isShardPyramid) {
          // Steep faceted crystalline pyramid (The Shard / Transamerica)
          const progress = floor / Math.max(1, floorCount - 1);
          slabW = Number((11.5 * (1 - progress * 0.82)).toFixed(2));
          slabD = Number((11.5 * (1 - progress * 0.82)).toFixed(2));
        } else if (isCantilever) {
          // Asymmetric stacked overhanging blocks (Antilia / Cantilever Campus)
          slabW = floor < 2 ? 12.6 : floor >= 5 ? 9.6 : 13.8;
          slabD = floor < 2 ? 10.2 : 9.0;
          cantileverOffsetX = floor % 2 === 1 ? 1.8 : -1.1;
        } else if (isSkyline) {
          // Slender 45-storey luxury tower: sleek 2-floor podium -> tall narrow shaft -> stepped crown
          if (floor < 2) {
            slabW = 10.6;
            slabD = 8.6;
          } else if (floor >= floorCount - 2) {
            slabW = 5.8;
            slabD = 4.6;
          } else {
            slabW = 7.0;
            slabD = 5.6;
          }
        } else if (isKairo) {
          // Kairo Sovereign Pavilion: prominent overhanging staggered upper cantilever volumes
          if (floor >= 2 && floor <= 3) {
            slabW = 17.6;
            slabD = 12.8;
            cantileverOffsetX = 0.9;
          } else if (floor >= 4) {
            slabW = 13.6;
            slabD = 10.0;
            cantileverOffsetX = -0.4;
          }
        }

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
          : (isHeatmap || isOverlay) && slabMatch && normalizeInspectionStatus(slabMatch.severity) !== 'correct'
          ? getStatusHex(slabMatch.severity)
          : isWireframe
          ? '#22D3EE'
          : isBim
          ? '#60a5fa'
          : isItc
          ? '#d8cab4'
          : isSkyline
          ? '#cbd5e1'
          : '#aeb6bf';

        const facadeOpacity = dimmed
          ? 0.08
          : plannedOnly
          ? 0.1
          : isOverlay
          ? (isSkyline ? 0.62 : 0.42)
          : isHeatmap
          ? 0.22
          : isBim
          ? 0.58
          : 0.72;

        const showFacadeEnvelope = !isWireframe && !plannedOnly;

        return (
          <group key={`floor-assembly-${floor}`} position={[cantileverOffsetX, 0, 0]} name={`Floor_${floorNum}`}>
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
                    dimensions: `${slabW.toFixed(1)}m x ${slabD.toFixed(1)}m x 0.32m`,
                    confidence: 0.98,
                    material: isItc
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
              <boxGeometry args={[slabW, isSkyline ? 0.24 : 0.34, slabD]} />
              <meshStandardMaterial
                map={!isWireframe && !isHeatmap && !plannedOnly ? (isItc ? textures.sandstoneMap : textures.concreteMap) : null}
                bumpMap={!isWireframe && !isHeatmap && !plannedOnly ? (isItc ? textures.sandstoneBump : textures.concreteBump) : null}
                bumpScale={0.02}
                color={baseSlabColor}
                wireframe={isWireframe || plannedOnly}
                roughness={isItc ? 0.65 : 0.72}
                metalness={0.12}
                transparent={slabOpacity < 0.99}
                opacity={slabOpacity}
              />
            </mesh>

            {/* Architectural Spandrel Fascia Cornice Band / Wraparound Balcony Ledge */}
            {!isWireframe && !plannedOnly && (
              <mesh position={[0, ySlab - (isSkyline ? 0.08 : 0.16), 0]} castShadow receiveShadow>
                <boxGeometry args={[slabW + (isSkyline ? 0.75 : 0.24), isSkyline ? 0.14 : 0.24, slabD + (isSkyline ? 0.75 : 0.24)]} />
                <meshStandardMaterial
                  map={isItc ? textures.sandstoneMap : textures.concreteMap}
                  color={
                    isHeatmap && slabMatch
                      ? getStatusHex(slabMatch.severity)
                      : isItc
                      ? '#e5d8c3'
                      : isSkyline
                      ? '#334155'
                      : '#475569'
                  }
                  roughness={0.5}
                  metalness={isSkyline ? 0.35 : 0.18}
                  transparent={dimmed}
                  opacity={dimmed ? 0.2 : 1}
                />
              </mesh>
            )}

            {/* Engineering BIM Blueprint Edge Highlight (subtle in overlay/wireframe) */}
            {(isWireframe || isBim || plannedOnly) && (
              <mesh position={[0, ySlab, 0]}>
                <boxGeometry args={[slabW + 0.05, 0.28, slabD + 0.05]} />
                <meshBasicMaterial
                  color={plannedOnly ? '#9CA3AF' : '#22D3EE'}
                  wireframe
                  transparent
                  opacity={dimmed ? 0.08 : plannedOnly ? 0.32 : 0.22}
                />
              </mesh>
            )}

            {/* ── Real Architectural Curtain-Wall Glass Facade + Mullions + Corner Piers ── */}
            {showFacadeEnvelope && (
              <group position={[0, ySlab + FLOOR_H * 0.5, 0]}>
                {/* Warm interior core glow on Skyline high-rise floors (like lighted night skyscraper suites) */}
                {isSkyline && !isHeatmap && !isBim && floor >= 1 && (
                  <mesh position={[0, 0, 0]}>
                    <boxGeometry args={[slabW - 1.2, FLOOR_H - 0.5, slabD - 1.2]} />
                    <meshStandardMaterial
                      color="#1e293b"
                      emissive="#f59e0b"
                      emissiveIntensity={floor % 3 === 0 ? 0.32 : 0.16}
                      roughness={0.6}
                    />
                  </mesh>
                )}

                {/* Front & Rear Glazed Curtain Walls */}
                {[-slabD / 2 + 0.18, slabD / 2 - 0.18].map((zPos, zi) => (
                  <mesh key={`cw-z-${zi}`} position={[0, 0, zPos]} receiveShadow>
                    <boxGeometry args={[slabW - 0.55, FLOOR_H - 0.28, 0.1]} />
                    <meshPhysicalMaterial
                      map={textures.curtainWallMap}
                      roughnessMap={textures.curtainWallRoughness}
                      color={
                        isHeatmap
                          ? '#334155'
                          : isItc
                          ? '#93c5fd'
                          : isSkyline
                          ? '#38bdf8'
                          : '#7dd3fc'
                      }
                      metalness={0.28}
                      roughness={0.16}
                      clearcoat={0.94}
                      clearcoatRoughness={0.1}
                      reflectivity={0.92}
                      transparent
                      opacity={facadeOpacity}
                      depthWrite={false}
                    />
                  </mesh>
                ))}

                {/* Left & Right Glazed Curtain Walls */}
                {[-slabW / 2 + 0.18, slabW / 2 - 0.18].map((xPos, xi) => (
                  <mesh key={`cw-x-${xi}`} position={[xPos, 0, 0]} receiveShadow>
                    <boxGeometry args={[0.1, FLOOR_H - 0.28, slabD - 0.55]} />
                    <meshPhysicalMaterial
                      map={textures.curtainWallMap}
                      roughnessMap={textures.curtainWallRoughness}
                      color={
                        isHeatmap
                          ? '#334155'
                          : isItc
                          ? '#93c5fd'
                          : isSkyline
                          ? '#38bdf8'
                          : '#7dd3fc'
                      }
                      metalness={0.28}
                      roughness={0.16}
                      clearcoat={0.94}
                      clearcoatRoughness={0.1}
                      reflectivity={0.92}
                      transparent
                      opacity={facadeOpacity}
                      depthWrite={false}
                    />
                  </mesh>
                ))}

                {/* Corner Architectural Stone / Concrete Shear Piers */}
                {[
                  [-slabW / 2 + 0.22, -slabD / 2 + 0.22],
                  [slabW / 2 - 0.22, -slabD / 2 + 0.22],
                  [-slabW / 2 + 0.22, slabD / 2 - 0.22],
                  [slabW / 2 - 0.22, slabD / 2 - 0.22],
                ].map(([cx, cz], ci) => (
                  <mesh key={`pier-${ci}`} position={[cx, 0, cz]} castShadow receiveShadow>
                    <boxGeometry args={[isSkyline ? 0.42 : 0.68, FLOOR_H - 0.2, isSkyline ? 0.42 : 0.68]} />
                    <meshStandardMaterial
                      map={isItc ? textures.sandstoneMap : textures.concreteMap}
                      bumpMap={isItc ? textures.sandstoneBump : textures.concreteBump}
                      bumpScale={0.02}
                      color={isItc ? '#dfd0b8' : isSkyline ? '#64748b' : '#cbd5e1'}
                      roughness={0.6}
                      metalness={0.1}
                      transparent={dimmed}
                      opacity={dimmed ? 0.18 : 0.94}
                    />
                  </mesh>
                ))}

                {/* Vertical Aluminum / Bronze Facade Mullions */}
                {[-slabW * 0.28, 0, slabW * 0.28].map((mx, mi) =>
                  [-slabD / 2 + 0.12, slabD / 2 - 0.12].map((mz, mzi) => (
                    <mesh key={`mullion-fb-${mi}-${mzi}`} position={[mx, 0, mz]}>
                      <boxGeometry args={[0.12, FLOOR_H - 0.26, 0.14]} />
                      <meshStandardMaterial
                        map={textures.steelMap}
                        color={isItc ? '#786248' : '#475569'}
                        metalness={0.65}
                        roughness={0.35}
                        transparent={dimmed}
                        opacity={dimmed ? 0.15 : 0.9}
                      />
                    </mesh>
                  ))
                )}

                {/* Cantilevered Balcony Loggias */}
                {!isItc && !isSkyline && floor >= 1 && (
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

                {/* Skyline Wraparound Glass Balcony Railings on Tower Tiers */}
                {isSkyline && floor >= 2 && (
                  <group position={[0, -FLOOR_H * 0.5 + 0.34, 0]}>
                    <mesh position={[0, 0, slabD / 2 + 0.34]}>
                      <boxGeometry args={[slabW + 0.65, 0.42, 0.05]} />
                      <meshPhysicalMaterial
                        color="#bae6fd"
                        metalness={0.15}
                        roughness={0.1}
                        transparent
                        opacity={dimmed ? 0.1 : 0.45}
                      />
                    </mesh>
                    <mesh position={[0, 0, -slabD / 2 - 0.34]}>
                      <boxGeometry args={[slabW + 0.65, 0.42, 0.05]} />
                      <meshPhysicalMaterial
                        color="#bae6fd"
                        metalness={0.15}
                        roughness={0.1}
                        transparent
                        opacity={dimmed ? 0.1 : 0.45}
                      />
                    </mesh>
                  </group>
                )}

                {/* ITC Royal Bengal Setback Terrace Parapet & Balustrade at Floor 3 Transition */}
                {isItc && floor === 2 && (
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
        <group position={[0, FLOOR_H - 0.1, isItc ? 7.2 : isSkyline ? 5.1 : 6.9]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[isItc ? 8.2 : isSkyline ? 5.0 : 6.4, 0.28, isSkyline ? 2.1 : 2.8]} />
            <meshStandardMaterial
              map={isItc ? textures.sandstoneMap : textures.steelMap}
              color={isItc ? '#dfd0b8' : '#334155'}
              metalness={isItc ? 0.12 : 0.65}
              roughness={isItc ? 0.55 : 0.32}
            />
          </mesh>
          {/* Steel Tension Tie Rods */}
          {[isSkyline ? -1.9 : -2.6, isSkyline ? 1.9 : 2.6].map((rx) => (
            <mesh key={`tie-${rx}`} position={[rx, 0.7, -0.35]} rotation={[Math.PI / 4, 0, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 1.8, 8]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
            </mesh>
          ))}
        </group>
      )}

      {/* ── 4. Seismic Zone IV Central Dual RCC Shear Core ── */}
      {!isFloorPlannedOnly(0) && (
        <group name="Central_RCC_Shear_Core">
          {(isSkyline ? [-1.05, 1.05] : [-1.55, 1.55]).map((wx, wi) => {
            const coreHeight = roofElevation - 0.25;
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
                <boxGeometry args={[isSkyline ? 0.36 : 0.48, coreHeight, isSkyline ? 2.6 : 4.2]} />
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
          <mesh position={[0, (roofElevation - 0.25) * 0.5, isSkyline ? -1.15 : -1.9]} castShadow receiveShadow>
            <boxGeometry args={[isSkyline ? 2.1 : 3.1, roofElevation - 0.25, 0.34]} />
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
      {isItc && !isFloorPlannedOnly(1) && (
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
          position={[isSkyline ? -1.1 : -4.2, isSkyline ? 4.2 : 5.65, isSkyline ? 1.1 : 2.2]}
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
            <cylinderGeometry args={[0.14, 0.14, isSkyline ? 3.4 : 6.2, 16]} />
            <meshStandardMaterial
              color={mepDeviation && (isHeatmap || isOverlay) ? getStatusHex(mepDeviation.severity) : '#0ea5e9'}
              metalness={0.75}
              roughness={0.28}
              emissive={selectedId === mepDeviation?.id ? '#22D3EE' : '#000000'}
              emissiveIntensity={0.6}
            />
          </mesh>
          {(isSkyline ? [-1.2, 0, 1.2] : [-2.4, 0, 2.4]).map((fx) => (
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
            if (isItc && floor >= 2 && (Math.abs(x) > 4 || Math.abs(z) > 3)) {
              return null;
            }
            if (isItc && floor === 1 && Math.abs(x) < 4 && z === 0) {
              return null;
            }
            if (isSkyline && floor >= floorCount - 2 && (Math.abs(x) > 2.2 || Math.abs(z) > 1.8)) {
              return null;
            }

            const floorNum = floor + 1;
            const plannedOnly = isFloorPlannedOnly(floor);
            const dimmed = isFloorDimmed(floor);

            const isPrimaryTarget = isItc
              ? x === 6 && z === 4 && floor === 0
              : isSkyline
              ? x === 2.7 && z === 2.2 && floor === 3
              : x === 2 && z === 0 && floor === 1;
            const isSecondaryTarget = isItc
              ? x === -6 && z === 4 && floor === 1
              : isSkyline
              ? x === -2.7 && z === 2.2 && floor === 5
              : x === -2 && z === 4 && floor === 1;
            const isThirdTarget = isItc
              ? x === 2 && z === -4 && floor === 1
              : isSkyline
              ? x === 0 && z === -2.2 && floor === 7
              : x === 6 && z === -4 && floor === 2;
            const isFourthTarget = isItc
              ? x === -2 && z === -4 && floor === 0
              : isSkyline
              ? x === 2.7 && z === -2.2 && floor === 2
              : x === -6 && z === -4 && floor === 1;

            let matchedDev: DeviationItem | undefined;
            if (!plannedOnly) {
              if (isPrimaryTarget && primaryCritical) matchedDev = primaryCritical;
              else if (isSecondaryTarget && secondaryWarning) matchedDev = secondaryWarning;
              else if (isThirdTarget && thirdMissing) matchedDev = thirdMissing;
              else if (isFourthTarget && fourthUncertain) matchedDev = fourthUncertain;
            }

            const matchedSeverity = matchedDev ? normalizeInspectionStatus(matchedDev.severity) : null;
            const isFlaggedSeverity = matchedSeverity !== null && matchedSeverity !== 'correct';

            const colId = matchedDev ? matchedDev.id : `COL-L${floorNum}-${x}-${z}`;
            const isSelected = selectedId === colId || highlightedIds.includes(colId);

            const colColor = plannedOnly
              ? INSPECTION_STATUS_SPECS.missing.hex
              : isFlaggedSeverity && (isHeatmap || isOverlay)
              ? getStatusHex(matchedDev!.severity)
              : isWireframe || isBim
              ? '#22D3EE'
              : isItc
              ? '#e4d5be'
              : '#94a3b8';

            const offset =
              matchedDev && normalizeInspectionStatus(matchedDev.severity) === 'critical' ? 0.16 : 0;
            const colEmissive = isSelected
              ? '#22D3EE'
              : isFlaggedSeverity && (isHeatmap || isOverlay)
              ? getStatusHex(matchedDev!.severity)
              : '#000000';
            const colEmissiveInt = isSelected ? 0.75 : isFlaggedSeverity ? 0.45 : 0;
            const colOpacity = dimmed
              ? 0.15
              : plannedOnly
              ? 0.32
              : matchedSeverity === 'missing'
              ? 0.68
              : 0.96;

            const isTuscanCol = isItc && floor === 0;
            const colSize = isSkyline ? 0.34 : 0.48;
            const shaftTopR = isTuscanCol ? 0.32 : isSkyline ? 0.18 : 0.24;
            const shaftBotR = isTuscanCol ? 0.38 : isSkyline ? 0.18 : 0.24;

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
                      planned_pos: [x, floor * FLOOR_H + FLOOR_H * 0.5, z],
                      actual_pos: [x, floor * FLOOR_H + FLOOR_H * 0.5, z],
                      deviation: plannedOnly ? 0 : 3.2,
                      status: plannedOnly ? 'Missing / Not Yet Constructed' : 'Construction Matches',
                      dimensions: isTuscanCol ? '0.75m Dia Tuscan Column x 3.5m' : `${colSize}m x ${colSize}m x ${FLOOR_H.toFixed(1)}m`,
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
                  <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
                    <boxGeometry args={[isTuscanCol ? 0.95 : colSize + 0.12, 0.22, isTuscanCol ? 0.95 : colSize + 0.12]} />
                    <meshStandardMaterial
                      map={isItc ? textures.sandstoneMap : textures.concreteMap}
                      color={colColor}
                      roughness={0.62}
                      transparent={colOpacity < 1}
                      opacity={colOpacity}
                    />
                  </mesh>
                )}

                {/* Main Column Shaft */}
                <mesh position={[0, FLOOR_H * 0.5, 0]} castShadow receiveShadow>
                  {isTuscanCol || isWireframe ? (
                    <cylinderGeometry args={[shaftTopR, shaftBotR, FLOOR_H - 0.24, isTuscanCol ? 20 : 8]} />
                  ) : (
                    <boxGeometry args={[colSize, FLOOR_H - 0.24, colSize]} />
                  )}
                  <meshStandardMaterial
                    map={!isWireframe && !isHeatmap && !plannedOnly ? (isItc ? textures.sandstoneMap : textures.concreteMap) : null}
                    color={colColor}
                    wireframe={isWireframe || plannedOnly}
                    roughness={isItc ? 0.52 : 0.48}
                    metalness={0.12}
                    transparent={colOpacity < 1}
                    opacity={colOpacity}
                    emissive={colEmissive}
                    emissiveIntensity={colEmissiveInt}
                  />
                </mesh>

                {/* Column Drop Capital / Necking Ring */}
                {!isWireframe && !plannedOnly && (
                  <mesh position={[0, FLOOR_H - 0.24, 0]} castShadow receiveShadow>
                    <boxGeometry args={[isTuscanCol ? 0.92 : colSize + 0.14, 0.2, isTuscanCol ? 0.92 : colSize + 0.14]} />
                    <meshStandardMaterial
                      map={isItc ? textures.sandstoneMap : textures.concreteMap}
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
        <group name="Rooftop_Crown_MEP" position={[0, roofElevation - 0.14, 0]}>
          {/* Perimeter Roof Parapet Wall matched to top-floor dimensions */}
          {(() => {
            const topW = isItc && topConstructedFloor >= 2
              ? 12.8
              : isBurjSpire
              ? 3.2
              : isShardPyramid
              ? 2.2
              : isCantilever
              ? 9.6
              : isSkyline
              ? 5.8
              : isKairo
              ? 13.6
              : 16.0;
            const topD = isItc && topConstructedFloor >= 2
              ? 9.6
              : isBurjSpire
              ? 2.8
              : isShardPyramid
              ? 2.2
              : isCantilever
              ? 9.0
              : isSkyline
              ? 4.6
              : isKairo
              ? 10.0
              : 12.0;
            const rw = topW;
            const rd = topD;
            const pColor = isItc ? '#e3d5bf' : isSkyline || isBurjSpire || isShardPyramid ? '#334155' : '#64748b';
            return (
              <>
                <mesh position={[0, 0.36, rd / 2 - 0.12]} castShadow receiveShadow>
                  <boxGeometry args={[rw, 0.56, 0.24]} />
                  <meshStandardMaterial
                    map={isItc ? textures.sandstoneMap : textures.concreteMap}
                    color={pColor}
                    roughness={0.62}
                  />
                </mesh>
                <mesh position={[0, 0.36, -rd / 2 + 0.12]} castShadow receiveShadow>
                  <boxGeometry args={[rw, 0.56, 0.24]} />
                  <meshStandardMaterial
                    map={isItc ? textures.sandstoneMap : textures.concreteMap}
                    color={pColor}
                    roughness={0.62}
                  />
                </mesh>
                <mesh position={[rw / 2 - 0.12, 0.36, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.24, 0.56, rd - 0.44]} />
                  <meshStandardMaterial
                    map={isItc ? textures.sandstoneMap : textures.concreteMap}
                    color={pColor}
                    roughness={0.62}
                  />
                </mesh>
                <mesh position={[-rw / 2 + 0.12, 0.36, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.24, 0.56, rd - 0.44]} />
                  <meshStandardMaterial
                    map={isItc ? textures.sandstoneMap : textures.concreteMap}
                    color={pColor}
                    roughness={0.62}
                  />
                </mesh>
              </>
            );
          })()}

          {/* Mechanical Penthouse / Overrun & Rooftop Crown */}
          <mesh
            position={[0, isSkyline || isBurjSpire || isShardPyramid ? 0.72 : 1.05, 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[
                isBurjSpire || isShardPyramid ? 1.8 : isSkyline ? 3.8 : 5.4,
                isBurjSpire || isShardPyramid ? 1.2 : isSkyline ? 1.45 : 1.85,
                isBurjSpire || isShardPyramid ? 1.6 : isSkyline ? 3.0 : 4.6,
              ]}
            />
            <meshStandardMaterial
              map={isItc ? textures.sandstoneMap : textures.steelMap}
              color={isItc ? '#dfd0b8' : '#334155'}
              roughness={isItc ? 0.58 : 0.4}
              metalness={isItc ? 0.15 : 0.55}
            />
          </mesh>

          {/* Architectural Stepped Cupola (ITC) OR Skyscraper Crown + Spire */}
          {isItc ? (
            <group position={[0, 2.0, 0]}>
              <mesh position={[0, 0.35, 0]} castShadow>
                <boxGeometry args={[3.6, 0.7, 3.2]} />
                <meshStandardMaterial map={textures.sandstoneMap} color="#eadcc7" roughness={0.55} />
              </mesh>
              <mesh position={[0, 1.05, 0]} castShadow>
                <cylinderGeometry args={[0.1, 1.65, 1.0, 4]} />
                <meshStandardMaterial map={textures.steelMap} color="#94a3b8" metalness={0.75} roughness={0.28} />
              </mesh>
              <mesh position={[0, 2.3, 0]}>
                <cylinderGeometry args={[0.03, 0.08, 1.8, 8]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.2} />
              </mesh>
            </group>
          ) : isSkyline || isBurjSpire || isShardPyramid || architectureMeta?.has_spire ? (
            <group position={[0, isBurjSpire || isShardPyramid ? 1.25 : 1.6, 0]}>
              {/* Lit Skyscraper Penthouse Crown Frame */}
              <mesh position={[0, 0.25, 0]} castShadow>
                <boxGeometry args={[isBurjSpire || isShardPyramid ? 1.25 : 2.6, 0.55, isBurjSpire || isShardPyramid ? 1.15 : 2.0]} />
                <meshStandardMaterial
                  map={textures.steelMap}
                  color="#475569"
                  emissive="#A3E635"
                  emissiveIntensity={0.18}
                  metalness={0.7}
                  roughness={0.28}
                />
              </mesh>
              {/* Tall Slender Spire Mast */}
              <mesh position={[0, isBurjSpire || isShardPyramid ? 2.6 : 2.1, 0]}>
                <cylinderGeometry args={[0.025, 0.08, isBurjSpire || isShardPyramid ? 4.4 : 3.2, 10]} />
                <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.18} />
              </mesh>
              <mesh position={[0, isBurjSpire || isShardPyramid ? 4.82 : 3.72, 0]}>
                <sphereGeometry args={[0.08, 12, 12]} />
                <meshBasicMaterial color="#A3E635" />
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
      {!disableSelection && (isHeatmap || isOverlay) && !isFloorPlannedOnly(isItc ? 0 : isSkyline ? 3 : 1) && (
        <group position={isItc ? [6.16, 1.75, 4] : isSkyline ? [2.85, FLOOR_H * 3 + 0.85, 2.2] : [2.16, FLOOR_H + 1.75, 0]}>
          <pointLight color="#EF4444" intensity={2.8} distance={6.5} />
          <mesh>
            <sphereGeometry args={[0.62, 16, 16]} />
            <meshBasicMaterial color="#EF4444" transparent opacity={0.32} wireframe />
          </mesh>
        </group>
      )}
    </group>
  );
};

export default BuildingModel;
