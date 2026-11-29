/**
 * BuildingScene.tsx — React Three Fiber 3D scene for Urban Scan 3D
 * Features:
 *  - Footprint polygon extrusion per floor + Basements (B1)
 *  - Roofs: flat / gable / hip / pyramid
 *  - X-Ray / Solid modes + Slabs + Edges + Grid + Parcel + Labels + Explode
 *  - Interior procedural rooms
 *  - 60fps InstancedMesh crowd agents + live Crowd-Density Heat Map overlay
 *  - Evacuation A* paths + EXIT markers
 *  - Measure 2-point ruler + Tactical annotations (ROUTE, OBJECTIVE, OVERWATCH, SCOPE, THERMAL)
 *  - Sun & Shadow directional light driven by SunCalc
 */
import React, { useMemo, useRef, useEffect, forwardRef, useImperativeHandle } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Html, Grid } from '@react-three/drei';
import * as THREE from 'three';
import type {
  BuildingFootprint,
  BuildingSceneHandle,
  RoofType,
  FloorLayout,
  ExitMarker,
  AgentPosition,
  ViewerToolState,
  TacticalMarker,
  MeasurePoint,
  EvacuationResult,
} from '../types/urban.types';
import { projectToLocal, centroid } from '../services/footprintService';
import { getSunPosition } from '../services/solarService';

interface BuildingSceneExtendedHandle extends BuildingSceneHandle {
  zoomIn?: () => void;
  zoomOut?: () => void;
}

interface BuildingSceneProps {
  footprint: BuildingFootprint | BuildingFootprint[];
  roofType?: RoofType;
  tools: ViewerToolState;
  floorLayouts?: FloorLayout[];
  exits?: ExitMarker[];
  tacticalMarkers?: TacticalMarker[];
  measurePoints?: MeasurePoint[];
  evacuationResult?: EvacuationResult | null;
  agentPositions?: AgentPosition[];
  lat: number;
  lng: number;
  onSceneClick?: (x: number, z: number, floor: number) => void;
}

const C_GREEN  = '#7DD3FC';
const C_DIM    = '#4169F5';
const C_AMBER  = '#F5A623';
const C_RED    = '#FF4D4D';
const C_PARCEL = '#48C7F2';
const C_ROOF   = '#D97B38';

function makeShape(localPts: [number, number][]): THREE.Shape {
  const shape = new THREE.Shape();
  if (localPts.length === 0) return shape;
  shape.moveTo(localPts[0][0], localPts[0][1]);
  for (let i = 1; i < localPts.length; i++) {
    shape.lineTo(localPts[i][0], localPts[i][1]);
  }
  shape.closePath();
  return shape;
}

function footprintToShapes(fp: BuildingFootprint, cx: number, cy: number): THREE.Shape[] {
  return fp.coordinates.map((ring) => makeShape(projectToLocal(ring, cx, cy)));
}

// ─── Procedural 3D Roof Geometry (gable / hip / pyramid) ─────────────────────
const RoofMesh: React.FC<{
  localPts: [number, number][];
  roofType: RoofType;
  baseY: number;
  mode: 'xray' | 'solid';
  showEdges: boolean;
}> = ({ localPts, roofType, baseY, mode, showEdges }) => {
  const roofGeo = useMemo(() => {
    if (roofType === 'flat' || localPts.length < 3) return null;

    // Bounding box in XZ (note THREE.Shape XY becomes (x, -y) in XZ after -PI/2 X rotation)
    const xs = localPts.map((p) => p[0]);
    const zs = localPts.map((p) => -p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const w = Math.max(2, maxX - minX);
    const d = Math.max(2, maxZ - minZ);
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const ridgeH = Math.min(w, d) * 0.35;

    const geom = new THREE.BufferGeometry();
    let verts: number[] = [];

    if (roofType === 'pyramid') {
      const apex = [cx, ridgeH, cz];
      const c0 = [minX, 0, minZ];
      const c1 = [maxX, 0, minZ];
      const c2 = [maxX, 0, maxZ];
      const c3 = [minX, 0, maxZ];
      verts = [
        ...c0, ...c1, ...apex,
        ...c1, ...c2, ...apex,
        ...c2, ...c3, ...apex,
        ...c3, ...c0, ...apex,
      ];
    } else {
      // gable or hip along longer axis
      const longX = w >= d;
      const inset = roofType === 'hip' ? Math.min(w, d) * 0.32 : 0;
      const r1 = longX ? [minX + inset, ridgeH, cz] : [cx, ridgeH, minZ + inset];
      const r2 = longX ? [maxX - inset, ridgeH, cz] : [cx, ridgeH, maxZ - inset];
      const c0 = [minX, 0, minZ];
      const c1 = [maxX, 0, minZ];
      const c2 = [maxX, 0, maxZ];
      const c3 = [minX, 0, maxZ];

      if (longX) {
        verts = [
          // North & South slopes
          ...c0, ...c1, ...r2, ...c0, ...r2, ...r1,
          ...c2, ...c3, ...r1, ...c2, ...r1, ...r2,
          // East & West ends
          ...c3, ...c0, ...r1,
          ...c1, ...c2, ...r2,
        ];
      } else {
        verts = [
          ...c3, ...c0, ...r1, ...c3, ...r1, ...r2,
          ...c1, ...c2, ...r2, ...c1, ...r2, ...r1,
          ...c0, ...c1, ...r1,
          ...c2, ...c3, ...r2,
        ];
      }
    }

    geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geom.computeVertexNormals();
    return geom;
  }, [localPts, roofType]);

  if (!roofGeo) return null;

  return (
    <group position={[0, baseY, 0]}>
      <mesh geometry={roofGeo} castShadow receiveShadow>
        {mode === 'xray' ? (
          <meshBasicMaterial color={C_ROOF} transparent opacity={0.28} side={THREE.DoubleSide} />
        ) : (
          <meshStandardMaterial color="#8F491E" roughness={0.75} side={THREE.DoubleSide} />
        )}
      </mesh>
      {showEdges && (
        <lineSegments>
          <edgesGeometry args={[roofGeo]} />
          <lineBasicMaterial color={C_AMBER} />
        </lineSegments>
      )}
    </group>
  );
};

// ─── Single extruded building mesh (+ basement + roof) ────────────────────────
interface BuildingMeshProps {
  fp: BuildingFootprint;
  roofType: RoofType;
  cx: number;
  cy: number;
  mode: 'xray' | 'solid';
  floorHeightM: number;
  showSlabs: boolean;
  showEdges: boolean;
  showLabels: boolean;
  showParcel: boolean;
  showBasements: boolean;
  explode: boolean;
  floorFilter: 'all' | number;
}

const BuildingMesh: React.FC<BuildingMeshProps> = ({
  fp, roofType, cx, cy, mode, floorHeightM, showSlabs, showEdges,
  showLabels, showParcel, showBasements, explode, floorFilter,
}) => {
  const floors = fp.properties.floors ?? 2;
  const localMainRing = useMemo(
    () => (fp.coordinates[0] ? projectToLocal(fp.coordinates[0], cx, cy) : []),
    [fp, cx, cy]
  );
  const shapes = useMemo(() => footprintToShapes(fp, cx, cy), [fp, cx, cy]);

  const meshes = useMemo(() => {
    if (!shapes.length) return [];
    const result: JSX.Element[] = [];

    for (let i = 0; i < floors; i++) {
      if (floorFilter !== 'all' && floorFilter !== i) continue;
      const explodeOffset = explode ? i * 2.2 : 0;
      const yBase = i * floorHeightM + explodeOffset;

      shapes.forEach((shape, si) => {
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: floorHeightM - 0.05,
          bevelEnabled: false,
        });

        const mat = mode === 'xray'
          ? new THREE.MeshBasicMaterial({
              color: C_GREEN,
              transparent: true,
              opacity: 0.09 + Math.min(0.18, i * 0.025),
              side: THREE.DoubleSide,
            })
          : new THREE.MeshStandardMaterial({
              color: i % 2 === 0 ? C_DIM : '#1B2856',
              roughness: 0.8,
              metalness: 0.1,
            });

        result.push(
          <group key={`floor-${i}-shape-${si}`} position={[0, yBase, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh geometry={geo} material={mat} receiveShadow castShadow />
            {showEdges && (
              <lineSegments>
                <edgesGeometry args={[geo]} />
                <lineBasicMaterial color={C_GREEN} />
              </lineSegments>
            )}
          </group>
        );

        if (showSlabs && i > 0) {
          result.push(
            <group key={`slab-${i}-${si}`} position={[0, yBase, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <mesh>
                <shapeGeometry args={[shape]} />
                <meshBasicMaterial color={C_GREEN} transparent opacity={0.18} side={THREE.DoubleSide} />
              </mesh>
            </group>
          );
        }
      });

      if (showLabels && (floorFilter === 'all' || floorFilter === i)) {
        const label = i === 0 ? 'GND' : `L${i}`;
        result.push(
          <Html key={`label-${i}`} position={[0, yBase + floorHeightM / 2, 0]} center style={{ pointerEvents: 'none' }}>
            <div style={{
              background: 'rgba(5,5,9,0.85)',
              border: '1px solid #7DD3FC',
              color: '#7DD3FC',
              fontFamily: 'Share Tech Mono, monospace',
              fontSize: '10px',
              padding: '1px 5px',
              letterSpacing: '0.08em',
              whiteSpace: 'nowrap',
            }}>
              {label}
            </div>
          </Html>
        );
      }
    }

    // Optional Basement level (B1)
    if (showBasements) {
      const bOffset = explode ? -1.5 : 0;
      const bY = -floorHeightM + bOffset;
      shapes.forEach((shape, si) => {
        const bGeo = new THREE.ExtrudeGeometry(shape, {
          depth: floorHeightM - 0.05,
          bevelEnabled: false,
        });
        result.push(
          <group key={`basement-${si}`} position={[0, bY, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh geometry={bGeo}>
              <meshBasicMaterial color={C_PARCEL} transparent opacity={0.1} side={THREE.DoubleSide} />
            </mesh>
            {showEdges && (
              <lineSegments>
                <edgesGeometry args={[bGeo]} />
                <lineBasicMaterial color={C_PARCEL} />
              </lineSegments>
            )}
          </group>
        );
      });
      if (showLabels) {
        result.push(
          <Html key="label-b1" position={[0, bY + floorHeightM / 2, 0]} center style={{ pointerEvents: 'none' }}>
            <div style={{
              background: 'rgba(5,5,9,0.85)',
              border: '1px solid #48C7F2',
              color: '#48C7F2',
              fontFamily: 'Share Tech Mono, monospace',
              fontSize: '10px',
              padding: '1px 5px',
              whiteSpace: 'nowrap',
            }}>B1</div>
          </Html>
        );
      }
    }

    return result;
  }, [shapes, floors, floorHeightM, mode, showSlabs, showEdges, showLabels, showBasements, explode, floorFilter]);

  const parcelLine = useMemo(() => {
    if (!showParcel || !shapes.length) return null;
    return shapes.map((shape, si) => {
      const pts = shape.getPoints(32).map((p) => new THREE.Vector3(p.x, 0.02, -p.y));
      const geo = new THREE.BufferGeometry().setFromPoints([...pts, pts[0]]);
      const mat = new THREE.LineBasicMaterial({ color: C_PARCEL });
      const lineObj = new THREE.Line(geo, mat);
      return <primitive key={`parcel-${si}`} object={lineObj} />;
    });
  }, [shapes, showParcel]);

  const topFloorY = floors * floorHeightM + (explode ? (floors - 1) * 2.2 : 0);

  return (
    <group>
      {meshes}
      {floorFilter === 'all' && roofType !== 'flat' && (
        <RoofMesh
          localPts={localMainRing}
          roofType={roofType}
          baseY={topFloorY}
          mode={mode}
          showEdges={showEdges}
        />
      )}
      {parcelLine}
    </group>
  );
};

// ─── Interior rooms layer ─────────────────────────────────────────────────────
const InteriorLayer: React.FC<{
  floorLayouts: FloorLayout[];
  floorHeightM: number;
  floorFilter: 'all' | number;
  explode: boolean;
  buildingW: number;
  buildingD: number;
}> = ({ floorLayouts, floorHeightM, floorFilter, explode, buildingW, buildingD }) => {
  if (!floorLayouts.length) return null;

  return (
    <group>
      {floorLayouts.map((fl) => {
        if (floorFilter !== 'all' && floorFilter !== fl.floorIndex) return null;
        const explodeOff = explode ? fl.floorIndex * 2.2 : 0;
        const yBase = fl.floorIndex * floorHeightM + 0.05 + explodeOff;

        return (
          <group key={`floor-layout-${fl.floorIndex}`}>
            {fl.rooms.map((room) => {
              const rx = room.x + room.w / 2 - buildingW / 2;
              const rz = room.y + room.h / 2 - buildingD / 2;
              const rw = Math.max(0.5, room.w - 0.1);
              const rd = Math.max(0.5, room.h - 0.1);

              const color = room.type === 'stairs'   ? C_AMBER
                          : room.type === 'entrance' ? C_RED
                          : room.type === 'corridor' ? '#48C7F2'
                          : C_DIM;

              return (
                <group key={room.id} position={[rx, yBase, rz]}>
                  <mesh rotation={[-Math.PI / 2, 0, 0]}>
                    <planeGeometry args={[rw, rd]} />
                    <meshBasicMaterial color={color} transparent opacity={0.22} side={THREE.DoubleSide} />
                  </mesh>
                  <lineSegments position={[0, (floorHeightM * 0.82) / 2, 0]}>
                    <edgesGeometry args={[new THREE.BoxGeometry(rw, floorHeightM * 0.82, rd)]} />
                    <lineBasicMaterial color={color} />
                  </lineSegments>
                  <Html position={[0, floorHeightM * 0.45, 0]} center style={{ pointerEvents: 'none' }}>
                    <div style={{
                      background: 'rgba(5,5,9,0.82)',
                      border: `1px solid ${color}`,
                      color,
                      fontFamily: 'Share Tech Mono, monospace',
                      fontSize: '8px',
                      padding: '1px 4px',
                      whiteSpace: 'nowrap',
                    }}>
                      {room.label}
                      {room.area_m2 > 0 && <span style={{ opacity: 0.7 }}> {Math.round(room.area_m2)}m²</span>}
                    </div>
                  </Html>
                </group>
              );
            })}
          </group>
        );
      })}
    </group>
  );
};

// ─── People / InstancedMesh layer (1000+ agents @ 60fps) ───────────────────────
const PeopleLayer: React.FC<{
  agentPositions: AgentPosition[];
  floorHeightM: number;
  floorFilter: 'all' | number;
  explode: boolean;
}> = ({ agentPositions, floorHeightM, floorFilter, explode }) => {
  const instancedRef = useRef<THREE.InstancedMesh>(null);
  const maxCount = Math.min(agentPositions.length, 1500);

  useEffect(() => {
    if (!instancedRef.current || maxCount === 0) return;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const ag of agentPositions) {
      if (idx >= maxCount) break;
      if (floorFilter !== 'all' && floorFilter !== ag.floor) continue;
      const explodeOff = explode ? ag.floor * 2.2 : 0;
      dummy.position.set(ag.x, ag.floor * floorHeightM + 0.8 + explodeOff, ag.y);
      dummy.updateMatrix();
      instancedRef.current.setMatrixAt(idx, dummy.matrix);
      idx++;
    }
    instancedRef.current.count = idx;
    instancedRef.current.instanceMatrix.needsUpdate = true;
  }, [agentPositions, floorHeightM, floorFilter, explode, maxCount]);

  if (maxCount === 0) return null;

  return (
    <instancedMesh ref={instancedRef} args={[undefined, undefined, maxCount]}>
      <capsuleGeometry args={[0.16, 0.75, 4, 8]} />
      <meshBasicMaterial color={C_GREEN} transparent opacity={0.85} />
    </instancedMesh>
  );
};

// ─── Crowd-Density Heat Map Overlay ───────────────────────────────────────────
const HeatMapLayer: React.FC<{
  agentPositions: AgentPosition[];
  floors: number;
  floorHeightM: number;
  floorFilter: 'all' | number;
  explode: boolean;
  buildingW: number;
  buildingD: number;
}> = ({ agentPositions, floors, floorHeightM, floorFilter, explode, buildingW, buildingD }) => {
  const textures = useMemo(() => {
    const res: { floor: number; tex: THREE.CanvasTexture }[] = [];
    for (let f = 0; f < floors; f++) {
      if (floorFilter !== 'all' && floorFilter !== f) continue;
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, 128, 128);
        const floorAgents = agentPositions.filter((a) => a.floor === f);
        for (const ag of floorAgents) {
          const px = ((ag.x + buildingW / 2) / Math.max(1, buildingW)) * 128;
          const py = ((ag.y + buildingD / 2) / Math.max(1, buildingD)) * 128;
          const grad = ctx.createRadialGradient(px, py, 1, px, py, 16);
          grad.addColorStop(0, 'rgba(255, 77, 77, 0.55)');
          grad.addColorStop(0.45, 'rgba(245, 166, 35, 0.32)');
          grad.addColorStop(1, 'rgba(125, 211, 252, 0.0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(px, py, 16, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      res.push({ floor: f, tex });
    }
    return res;
  }, [agentPositions, floors, floorFilter, buildingW, buildingD]);

  return (
    <group>
      {textures.map(({ floor, tex }) => {
        const y = floor * floorHeightM + 0.08 + (explode ? floor * 2.2 : 0);
        return (
          <mesh key={`heatmap-${floor}`} position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[buildingW, buildingD]} />
            <meshBasicMaterial map={tex} transparent depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        );
      })}
    </group>
  );
};

// ─── Exit Markers + A* Evacuation Paths + Tactical Annotations + Measure ───────
const TacticalAndMeasureLayer: React.FC<{
  exits: ExitMarker[];
  tacticalMarkers: TacticalMarker[];
  measurePoints: MeasurePoint[];
  evacuationResult?: EvacuationResult | null;
  floorHeightM: number;
  explode: boolean;
}> = ({ exits, tacticalMarkers, measurePoints, evacuationResult, floorHeightM, explode }) => {
  // Evacuation A* paths
  const evacPathLines = useMemo(() => {
    if (!evacuationResult?.paths?.length) return [];
    return evacuationResult.paths.slice(0, 60).map((item, idx) => {
      if (item.path.length < 2) return null;
      const y = item.floor * floorHeightM + 0.12 + (explode ? item.floor * 2.2 : 0);
      const pts = item.path.map(([px, pz]) => new THREE.Vector3(px, y, pz));
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: C_RED, transparent: true, opacity: 0.7 });
      return <primitive key={`evac-path-${idx}`} object={new THREE.Line(geo, mat)} />;
    });
  }, [evacuationResult, floorHeightM, explode]);

  // Tactical route polyline
  const routeMarkers = tacticalMarkers.filter((m) => m.type === 'route');
  const routeLine = useMemo(() => {
    if (routeMarkers.length < 2) return null;
    const pts = routeMarkers.map((m) =>
      new THREE.Vector3(m.x, m.floor * floorHeightM + 0.2 + (explode ? m.floor * 2.2 : 0), m.y)
    );
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: C_AMBER });
    return <primitive object={new THREE.Line(geo, mat)} />;
  }, [routeMarkers, floorHeightM, explode]);

  // Measure line
  const measureLine = useMemo(() => {
    if (measurePoints.length < 2) return null;
    const a = measurePoints[0];
    const b = measurePoints[1];
    const pts = [new THREE.Vector3(a.x, a.y + 0.15, a.z), new THREE.Vector3(b.x, b.y + 0.15, b.z)];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: C_PARCEL });
    return <primitive object={new THREE.Line(geo, mat)} />;
  }, [measurePoints]);

  const measureDist =
    measurePoints.length >= 2
      ? Math.hypot(
          measurePoints[1].x - measurePoints[0].x,
          measurePoints[1].y - measurePoints[0].y,
          measurePoints[1].z - measurePoints[0].z
        )
      : 0;

  return (
    <group>
      {/* Exits */}
      {exits.map((ex) => {
        const y = ex.floor * floorHeightM + (explode ? ex.floor * 2.2 : 0);
        return (
          <group key={ex.id} position={[ex.x, y + 0.25, ex.y]}>
            <mesh>
              <boxGeometry args={[0.7, 0.5, 0.7]} />
              <meshBasicMaterial color={C_RED} />
            </mesh>
            <Html position={[0, 0.8, 0]} center style={{ pointerEvents: 'none' }}>
              <div style={{
                background: C_RED, color: '#fff', fontFamily: 'Share Tech Mono, monospace',
                fontSize: '9px', padding: '1px 5px', fontWeight: 700,
              }}>EXIT</div>
            </Html>
          </group>
        );
      })}

      {evacPathLines}
      {routeLine}

      {/* Tactical Markers */}
      {tacticalMarkers.map((m) => {
        const y = m.floor * floorHeightM + 0.3 + (explode ? m.floor * 2.2 : 0);
        const col = m.type === 'scope' ? C_RED : C_AMBER;
        return (
          <group key={m.id} position={[m.x, y, m.y]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.4, 0.75, 24]} />
              <meshBasicMaterial color={col} side={THREE.DoubleSide} />
            </mesh>
            <mesh>
              <octahedronGeometry args={[0.35]} />
              <meshBasicMaterial color={col} wireframe />
            </mesh>
            <Html position={[0, 0.8, 0]} center style={{ pointerEvents: 'none' }}>
              <div style={{
                background: 'rgba(5,5,9,0.9)',
                border: `1px solid ${col}`,
                color: col,
                fontFamily: 'Share Tech Mono, monospace',
                fontSize: '9px',
                padding: '1px 5px',
                textTransform: 'uppercase',
              }}>
                {m.type}
              </div>
            </Html>
          </group>
        );
      })}

      {/* Measure points + label */}
      {measurePoints.map((pt, i) => (
        <mesh key={`mp-${i}`} position={[pt.x, pt.y + 0.2, pt.z]}>
          <sphereGeometry args={[0.25, 12, 12]} />
          <meshBasicMaterial color={C_PARCEL} />
        </mesh>
      ))}
      {measureLine}
      {measurePoints.length >= 2 && (
        <Html
          position={[
            (measurePoints[0].x + measurePoints[1].x) / 2,
            (measurePoints[0].y + measurePoints[1].y) / 2 + 0.9,
            (measurePoints[0].z + measurePoints[1].z) / 2,
          ]}
          center
          style={{ pointerEvents: 'none' }}
        >
          <div style={{
            background: '#050509',
            border: '1px solid #48C7F2',
            color: '#48C7F2',
            fontFamily: 'Share Tech Mono, monospace',
            fontSize: '11px',
            padding: '2px 6px',
            fontWeight: 700,
          }}>
            {measureDist.toFixed(2)} m
          </div>
        </Html>
      )}
    </group>
  );
};

// ─── Sun light + Daytime Solar Path Arc ───────────────────────────────────────
const SunLight: React.FC<{ lat: number; lng: number; hour: number; enabled: boolean }> = ({
  lat, lng, hour, enabled,
}) => {
  const lightRef = useRef<THREE.DirectionalLight>(null);

  const sunPos = useMemo(() => {
    const pos = getSunPosition(lat, lng, hour);
    return [pos.x * 48, Math.max(2.5, pos.y * 48), pos.z * 48] as [number, number, number];
  }, [lat, lng, hour]);

  const sunArcLine = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let h = 6; h <= 20; h += 0.5) {
      const p = getSunPosition(lat, lng, h);
      if (p.y >= -0.05) {
        pts.push(new THREE.Vector3(p.x * 48, Math.max(0.5, p.y * 48), p.z * 48));
      }
    }
    if (pts.length < 2) return null;
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: C_AMBER, transparent: true, opacity: 0.6 });
    return new THREE.Line(geo, mat);
  }, [lat, lng]);

  useEffect(() => {
    if (!enabled || !lightRef.current) return;
    lightRef.current.position.set(sunPos[0], sunPos[1], sunPos[2]);
  }, [sunPos, enabled]);

  if (!enabled) return null;
  return (
    <group>
      <directionalLight
        ref={lightRef}
        position={sunPos}
        color="#FFF5D6"
        intensity={1.6}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      {sunArcLine && <primitive object={sunArcLine} />}
      <mesh position={sunPos}>
        <sphereGeometry args={[1.6, 16, 16]} />
        <meshBasicMaterial color="#F5A623" />
      </mesh>
    </group>
  );
};

// ─── Camera controller (recenter + zoomIn + zoomOut) ─────────────────────────
const CameraController: React.FC<{
  buildingH: number;
  onRef: (ref: { recenter: () => void; zoomIn: () => void; zoomOut: () => void }) => void;
}> = ({ buildingH, onRef }) => {
  const { camera, controls } = useThree() as any;

  useEffect(() => {
    const zoomBy = (factor: number) => {
      const target = controls?.target ?? new THREE.Vector3(0, buildingH / 2, 0);
      const offset = camera.position.clone().sub(target);
      offset.multiplyScalar(factor);
      camera.position.copy(target.clone().add(offset));
      controls?.update?.();
    };

    onRef({
      recenter: () => {
        camera.position.set(30, 25, 30);
        camera.lookAt(0, buildingH / 2, 0);
        controls?.target?.set(0, buildingH / 2, 0);
        controls?.update?.();
      },
      zoomIn: () => zoomBy(0.8),
      zoomOut: () => zoomBy(1.25),
    });
  }, [buildingH, camera, controls, onRef]);

  return null;
};

// ─── Scene content ────────────────────────────────────────────────────────────
interface SceneContentProps extends BuildingSceneProps {
  onCameraRef: (ref: { recenter: () => void; zoomIn: () => void; zoomOut: () => void }) => void;
}

const SceneContent: React.FC<SceneContentProps> = ({
  footprint, roofType = 'flat', tools, floorLayouts = [], exits = [],
  tacticalMarkers = [], measurePoints = [], evacuationResult,
  agentPositions = [], lat, lng, onCameraRef, onSceneClick,
}) => {
  const fps = Array.isArray(footprint) ? footprint : [footprint];

  const [cx, cy] = useMemo(() => {
    const ring = fps[0]?.coordinates[0] ?? [];
    return ring.length ? centroid(ring) : [0, 0] as [number, number];
  }, [fps]);

  const floorH = tools.floorHeightM;
  const floors = fps[0]?.properties.floors ?? 2;
  const buildingH = floors * floorH;
  const buildingW = fps[0]?.properties.envelope_w ?? 18;
  const buildingD = fps[0]?.properties.envelope_d ?? 14;
  const activePickFloor = tools.floorFilter === 'all' ? 0 : tools.floorFilter;
  const pickPlaneY = activePickFloor * floorH + 0.02;

  const pickingActive = Boolean(tools.measure || tools.tacticalTool);

  return (
    <>
      <ambientLight intensity={tools.mode === 'xray' ? 0.55 : 0.35} color="#BFE9FF" />
      <directionalLight position={[25, 45, 15]} intensity={0.75} color="#ffffff" castShadow={!tools.sunStudy} />
      <SunLight lat={lat} lng={lng} hour={tools.sunHour} enabled={tools.sunStudy} />

      {tools.grid && (
        <Grid
          args={[200, 200]}
          cellSize={1}
          cellThickness={0.35}
          cellColor="#4169F5"
          sectionSize={5}
          sectionThickness={0.6}
          sectionColor="#1E3A5F"
          fadeDistance={85}
          fadeStrength={1}
          position={[0, -0.02, 0]}
        />
      )}

      {/* Interactive picking plane when Measure or Tactical tool active */}
      {pickingActive && onSceneClick && (
        <mesh
          position={[0, pickPlaneY, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSceneClick(e.point.x, e.point.z, activePickFloor);
          }}
        >
          <planeGeometry args={[200, 200]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {fps.map((fp) => (
        <BuildingMesh
          key={fp.id}
          fp={fp}
          roofType={roofType}
          cx={cx}
          cy={cy}
          mode={tools.mode}
          floorHeightM={floorH}
          showSlabs={tools.slabs}
          showEdges={tools.edges}
          showLabels={tools.labels}
          showParcel={tools.parcel}
          showBasements={tools.basements}
          explode={tools.explode}
          floorFilter={tools.floorFilter}
        />
      ))}

      {tools.interior && floorLayouts.length > 0 && (
        <InteriorLayer
          floorLayouts={floorLayouts}
          floorHeightM={floorH}
          floorFilter={tools.floorFilter}
          explode={tools.explode}
          buildingW={buildingW}
          buildingD={buildingD}
        />
      )}

      {(tools.people || tools.evacuating) && agentPositions.length > 0 && (
        <PeopleLayer
          agentPositions={agentPositions}
          floorHeightM={floorH}
          floorFilter={tools.floorFilter}
          explode={tools.explode}
        />
      )}

      {tools.heatmap && agentPositions.length > 0 && (
        <HeatMapLayer
          agentPositions={agentPositions}
          floors={floors}
          floorHeightM={floorH}
          floorFilter={tools.floorFilter}
          explode={tools.explode}
          buildingW={buildingW}
          buildingD={buildingD}
        />
      )}

      <TacticalAndMeasureLayer
        exits={exits}
        tacticalMarkers={tacticalMarkers}
        measurePoints={measurePoints}
        evacuationResult={evacuationResult}
        floorHeightM={floorH}
        explode={tools.explode}
      />

      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={2}
        maxDistance={220}
        mouseButtons={{
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.PAN,
        }}
      />

      <CameraController buildingH={buildingH} onRef={onCameraRef} />
    </>
  );
};

const BuildingScene = forwardRef<BuildingSceneExtendedHandle, BuildingSceneProps>((props, ref) => {
  const cameraRef = useRef<{ recenter: () => void; zoomIn: () => void; zoomOut: () => void } | null>(null);
  const glRef = useRef<THREE.WebGLRenderer | null>(null);

  useImperativeHandle(ref, () => ({
    recenter: () => cameraRef.current?.recenter(),
    zoomIn: () => cameraRef.current?.zoomIn(),
    zoomOut: () => cameraRef.current?.zoomOut(),
    snapshot: () => glRef.current?.domElement.toDataURL('image/png') ?? null,
  }));

  return (
    <Canvas
      camera={{ position: [30, 25, 30], fov: 50, near: 0.1, far: 500 }}
      shadows={props.tools.sunStudy}
      gl={{ preserveDrawingBuffer: true }}
      onCreated={({ gl }) => { glRef.current = gl; }}
      style={{ background: '#050509' }}
    >
      <SceneContent {...props} onCameraRef={(r) => { cameraRef.current = r; }} />
    </Canvas>
  );
});

BuildingScene.displayName = 'BuildingScene';
export default BuildingScene;
