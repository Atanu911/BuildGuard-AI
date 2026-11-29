import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Grid, Html } from '@react-three/drei';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Maximize2,
  Minimize2,
  RotateCcw,
  Ruler,
  Scissors,
  Eye,
  EyeOff,
  Crosshair,
  Layers,
} from 'lucide-react';
import { useThemeStore } from '@/stores/themeStore';

export interface BIMEntityItem {
  id: number;
  global_id: string;
  ifc_type: string;
  name?: string;
  description?: string;
  category: string;
  sub_category?: string;
  storey_name?: string;
  material_name?: string;
  dimensions_json?: string;
  placement_json?: string;
  bbox_json?: string;
  properties_json?: string;
  geometry_ref?: string;
  verification_status?: string;
}

export const CATEGORY_META: Record<string, { color: string; bg: string; label: string }> = {
  Structural: {
    color: '#CBD5E1',
    bg: 'bg-slate-500/15 text-slate-700 dark:text-slate-200 border-slate-500/35',
    label: 'Structural',
  },
  Electrical: {
    color: '#F59E0B',
    bg: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35',
    label: 'Electrical',
  },
  Plumbing: {
    color: '#0EA5E9',
    bg: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
    label: 'Plumbing',
  },
  HVAC: {
    color: '#10B981',
    bg: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
    label: 'HVAC',
  },
  Architectural: {
    color: '#93C5FD',
    bg: 'bg-blue-500/15 text-blue-700 dark:text-blue-200 border-blue-400/35',
    label: 'Architectural',
  },
  Unclassified: {
    color: '#A3E635',
    bg: 'bg-emerald-500/15 text-emerald-700 dark:text-[#A3E635] border-emerald-500/35',
    label: 'Unclassified',
  },
};

interface BIMInfrastructureViewerProps {
  glbUrl: string | null;
  entities: BIMEntityItem[];
  selectedEntity: BIMEntityItem | null;
  onSelectEntity: (entity: BIMEntityItem | null) => void;
  visibleCategories: Record<string, boolean>;
  onToggleCategory: (category: string) => void;
  isolatedGlobalId: string | null;
  onIsolateGlobalId: (gid: string | null) => void;
  clashFocusPoint?: [number, number, number] | null;
}

const ClippingAndSceneManager: React.FC<{
  clipping: { enabled: boolean; x: number; y: number; z: number };
}> = ({ clipping }) => {
  const { gl } = useThree();
  useEffect(() => {
    gl.localClippingEnabled = clipping.enabled;
  }, [gl, clipping.enabled]);
  return null;
};

const LoadedBIMScene: React.FC<{
  glbUrl: string;
  entities: BIMEntityItem[];
  visibleCategories: Record<string, boolean>;
  selectedGlobalId: string | null;
  isolatedGlobalId: string | null;
  measureMode: boolean;
  clipPlanes: THREE.Plane[];
  onPickEntity: (gid: string | null, point: [number, number, number]) => void;
  onModelBounds: (info: { scale: number; offset: [number, number, number]; minY: number; maxY: number }) => void;
}> = ({
  glbUrl,
  entities,
  visibleCategories,
  selectedGlobalId,
  isolatedGlobalId,
  measureMode,
  clipPlanes,
  onPickEntity,
  onModelBounds,
}) => {
  const [rootGroup, setRootGroup] = useState<THREE.Group | null>(null);
  const entityMap = useMemo(() => {
    const map = new Map<string, BIMEntityItem>();
    entities.forEach((e) => map.set(e.global_id, e));
    return map;
  }, [entities]);

  const highlightMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#22D3EE',
        emissive: '#0284C7',
        emissiveIntensity: 0.55,
        roughness: 0.3,
        metalness: 0.25,
        side: THREE.DoubleSide,
      }),
    []
  );

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();
    loader.load(
      glbUrl,
      (gltf) => {
        if (cancelled) return;
        const root = gltf.scene.clone(true);

        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 18 / maxDim;
        const offset: [number, number, number] = [
          -center.x * scale,
          -3.5 - box.min.y * scale,
          -center.z * scale,
        ];
        root.scale.setScalar(scale);
        root.position.set(...offset);

        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            const rawName = mesh.name || obj.parent?.name || '';
            const [gid, catFromName] = rawName.split('||');
            const ent = gid ? entityMap.get(gid) : undefined;
            const category = ent?.category || catFromName || 'Unclassified';
            const hex = CATEGORY_META[category]?.color || CATEGORY_META.Unclassified.color;

            const mat = new THREE.MeshStandardMaterial({
              color: hex,
              roughness: 0.42,
              metalness: category === 'Structural' || category === 'HVAC' ? 0.22 : 0.12,
              emissive: new THREE.Color(category === 'Structural' ? '#334155' : hex),
              emissiveIntensity: category === 'Structural' ? 0.2 : 0.08,
              transparent: category === 'Architectural',
              opacity: category === 'Architectural' ? 0.65 : 0.98,
              side: THREE.DoubleSide,
            });
            mesh.userData = {
              globalId: gid || rawName,
              category,
              origMaterial: mat,
            };
            mesh.material = mat;
          }
        });

        setRootGroup(root);
        onModelBounds({
          scale,
          offset,
          minY: -3.5,
          maxY: -3.5 + size.y * scale,
        });
      },
      undefined,
      (err) => {
        console.error('Failed to load BIM GLB:', err);
        if (!cancelled) setRootGroup(null);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [glbUrl, entityMap]);

  useEffect(() => {
    if (!rootGroup) return;
    rootGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const { globalId, category, origMaterial } = mesh.userData || {};
        const catVisible = visibleCategories[category || 'Unclassified'] !== false;
        const isoVisible = !isolatedGlobalId || isolatedGlobalId === globalId;
        mesh.visible = catVisible && isoVisible;

        const targetMat =
          selectedGlobalId && globalId === selectedGlobalId ? highlightMat : origMaterial;
        if (targetMat) {
          targetMat.clippingPlanes = clipPlanes;
          targetMat.clipShadows = true;
          targetMat.needsUpdate = true;
          mesh.material = targetMat;
        }
      }
    });
  }, [rootGroup, visibleCategories, selectedGlobalId, isolatedGlobalId, clipPlanes, highlightMat]);

  if (!rootGroup) return null;

  return (
    <primitive
      object={rootGroup}
      onClick={(e: any) => {
        e.stopPropagation();
        const mesh = e.object as THREE.Mesh;
        const gid = mesh.userData?.globalId || null;
        const pt: [number, number, number] = [
          Number(e.point.x.toFixed(3)),
          Number(e.point.y.toFixed(3)),
          Number(e.point.z.toFixed(3)),
        ];
        if (measureMode) {
          onPickEntity(null, pt);
        } else {
          onPickEntity(gid, pt);
        }
      }}
    />
  );
};

export const BIMInfrastructureViewer: React.FC<BIMInfrastructureViewerProps> = ({
  glbUrl,
  entities,
  selectedEntity,
  onSelectEntity,
  visibleCategories,
  onToggleCategory,
  isolatedGlobalId,
  onIsolateGlobalId,
  clashFocusPoint,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const resolvedTheme = useThemeStore((s) => s.resolved);
  const isLight = resolvedTheme === 'light';
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsKey, setControlsKey] = useState(0);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePoints, setMeasurePoints] = useState<[number, number, number][]>([]);
  const [lastPickedCoords, setLastPickedCoords] = useState<[number, number, number] | null>(null);
  const [showClipping, setShowClipping] = useState(false);
  const [clipping, setClipping] = useState({ enabled: false, x: 12, y: 18, z: 12 });
  const [modelScaleInfo, setModelScaleInfo] = useState<{
    scale: number;
    offset: [number, number, number];
    minY: number;
    maxY: number;
  }>({ scale: 1, offset: [0, -3.5, 0], minY: -3.5, maxY: 14 });

  const clipPlanes = useMemo(() => {
    if (!clipping.enabled) return [];
    return [
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), clipping.x),
      new THREE.Plane(new THREE.Vector3(0, -1, 0), clipping.y),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), clipping.z),
    ];
  }, [clipping]);

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handlePick = (gid: string | null, pt: [number, number, number]) => {
    setLastPickedCoords(pt);
    if (measureMode) {
      setMeasurePoints((prev) => (prev.length >= 2 ? [pt] : [...prev, pt]));
      return;
    }
    if (gid) {
      const match = entities.find((e) => e.global_id === gid);
      if (match) onSelectEntity(match);
    }
  };

  const measuredDistanceM = useMemo(() => {
    if (measurePoints.length < 2) return null;
    const [a, b] = measurePoints;
    const distScaled = Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
    return distScaled / (modelScaleInfo.scale || 1);
  }, [measurePoints, modelScaleInfo.scale]);

  const clashScenePos = useMemo<[number, number, number] | null>(() => {
    if (!clashFocusPoint) return null;
    const [cx, cy, cz] = clashFocusPoint;
    const s = modelScaleInfo.scale || 1;
    // CAD Z-up -> Y-up + normalized offset
    return [
      cx * s + modelScaleInfo.offset[0],
      cz * s + modelScaleInfo.offset[1],
      -cy * s + modelScaleInfo.offset[2],
    ];
  }, [clashFocusPoint, modelScaleInfo]);

  return (
    <div
      ref={containerRef}
      className={`rounded-2xl border overflow-hidden flex flex-col transition-colors duration-200 ${
        isLight
          ? 'border-slate-200/90 bg-[#EEF4FC] shadow-lg'
          : 'border-white/15 bg-[#0F1E35] shadow-xl'
      } ${isFullscreen ? 'h-screen w-screen' : 'h-[540px]'}`}
    >
      {/* Top Engineering Toolbar */}
      <div
        className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2.5 text-xs ${
          isLight
            ? 'bg-white/90 border-slate-200/90 text-slate-700'
            : 'bg-[#0B172B]/95 border-white/10 text-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {Object.entries(CATEGORY_META).map(([cat, meta]) => {
            const count = entities.filter((e) => e.category === cat).length;
            const active = visibleCategories[cat] !== false;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onToggleCategory(cat)}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all duration-150 hover:scale-105 active:scale-95 ${
                  active
                    ? isLight
                      ? 'bg-slate-100 border-slate-300 text-slate-900 shadow-xs'
                      : 'bg-white/12 border-white/25 text-white shadow-xs'
                    : isLight
                    ? 'bg-transparent border-slate-200 text-slate-400 opacity-65'
                    : 'bg-transparent border-white/10 text-slate-500 opacity-60'
                }`}
                title={`Show or hide ${cat} elements`}
              >
                <span className="w-2.5 h-2.5 rounded-full ring-1 ring-black/15" style={{ backgroundColor: meta.color }} />
                <span>{cat}</span>
                <span className="font-mono text-[11px] opacity-80">({count})</span>
                {active ? <Eye className="w-3.5 h-3.5 opacity-80" /> : <EyeOff className="w-3.5 h-3.5 opacity-60" />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isolatedGlobalId && (
            <button
              type="button"
              onClick={() => onIsolateGlobalId(null)}
              className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/45 text-emerald-700 dark:text-[#A3E635] text-xs font-semibold flex items-center gap-1.5 transition-all duration-150 hover:scale-105 active:scale-95"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Show Full Building</span>
            </button>
          )}
          {selectedEntity && !isolatedGlobalId && (
            <button
              type="button"
              onClick={() => onIsolateGlobalId(selectedEntity.global_id)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all duration-150 hover:scale-105 active:scale-95 ${
                isLight
                  ? 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
                  : 'bg-white/10 hover:bg-white/15 border-white/20 text-slate-100'
              }`}
              title="Focus only on selected part"
            >
              <Crosshair className="w-3.5 h-3.5 text-sky-500 dark:text-[#38BDF8]" />
              <span>Isolate Part</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMeasureMode((m) => !m);
              setMeasurePoints([]);
            }}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all duration-150 hover:scale-105 active:scale-95 ${
              measureMode
                ? 'bg-sky-500/20 border-sky-500/45 text-sky-700 dark:text-[#38BDF8]'
                : isLight
                ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                : 'bg-white/8 border-white/15 text-slate-200 hover:bg-white/15'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>Measure</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowClipping((s) => !s);
              setClipping((c) => ({ ...c, enabled: !showClipping }));
            }}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all duration-150 hover:scale-105 active:scale-95 ${
              showClipping
                ? 'bg-amber-500/20 border-amber-500/45 text-amber-700 dark:text-amber-300'
                : isLight
                ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                : 'bg-white/8 border-white/15 text-slate-200 hover:bg-white/15'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>Cutaway View</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setControlsKey((k) => k + 1);
              setMeasurePoints([]);
            }}
            className={`p-2 rounded-lg border transition-all duration-150 hover:scale-105 active:scale-95 ${
              isLight
                ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                : 'bg-white/8 border-white/15 text-slate-200 hover:bg-white/15 hover:text-white'
            }`}
            title="Reset Camera View"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className={`p-2 rounded-lg border transition-all duration-150 hover:scale-105 active:scale-95 ${
              isLight
                ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                : 'bg-white/8 border-white/15 text-slate-200 hover:bg-white/15 hover:text-white'
            }`}
            title="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Optional Section Clipping Bar */}
      {showClipping && (
        <div
          className={`px-4 py-2.5 border-b grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs ${
            isLight
              ? 'bg-slate-100/95 border-slate-200 text-slate-700'
              : 'bg-[#0B1528] border-white/10 text-slate-200'
          }`}
        >
          <label className="flex items-center gap-2">
            <span className="font-mono font-semibold text-amber-600 dark:text-amber-300 w-20">Cut X: {clipping.x.toFixed(1)}m</span>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.3}
              value={clipping.x}
              onChange={(e) => setClipping((c) => ({ ...c, enabled: true, x: Number(e.target.value) }))}
              className="flex-1 accent-amber-400"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="font-mono font-semibold text-amber-600 dark:text-amber-300 w-20">Cut Y: {clipping.y.toFixed(1)}m</span>
            <input
              type="range"
              min={-4}
              max={20}
              step={0.3}
              value={clipping.y}
              onChange={(e) => setClipping((c) => ({ ...c, enabled: true, y: Number(e.target.value) }))}
              className="flex-1 accent-amber-400"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="font-mono font-semibold text-amber-600 dark:text-amber-300 w-20">Cut Z: {clipping.z.toFixed(1)}m</span>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.3}
              value={clipping.z}
              onChange={(e) => setClipping((c) => ({ ...c, enabled: true, z: Number(e.target.value) }))}
              className="flex-1 accent-amber-400"
            />
          </label>
        </div>
      )}

      {/* 3D Canvas */}
      <div className="relative flex-1 min-h-0">
        {!glbUrl ? (
          <div className="h-full flex items-center justify-center text-sm text-text-muted p-6 text-center">
            Upload and process an IFC, IFCZIP, OBJ, or STL model to inspect its extracted 3D geometry here.
          </div>
        ) : (
          <Canvas key={controlsKey} shadows camera={{ position: [16, 12, 18], fov: 45 }}>
            <color attach="background" args={[isLight ? '#EEF4FC' : '#10213B']} />
            <hemisphereLight
              intensity={isLight ? 1.15 : 0.95}
              color={isLight ? '#FFFFFF' : '#E0F2FE'}
              groundColor={isLight ? '#CBD5E1' : '#1E293B'}
            />
            <ambientLight intensity={0.65} />
            <directionalLight position={[15, 22, 12]} intensity={1.4} castShadow />
            <directionalLight position={[-14, 12, -12]} intensity={0.7} />
            <ClippingAndSceneManager clipping={clipping} />

            <LoadedBIMScene
              glbUrl={glbUrl}
              entities={entities}
              visibleCategories={visibleCategories}
              selectedGlobalId={selectedEntity?.global_id || null}
              isolatedGlobalId={isolatedGlobalId}
              measureMode={measureMode}
              clipPlanes={clipPlanes}
              onPickEntity={handlePick}
              onModelBounds={setModelScaleInfo}
            />

            {/* 2-Point Measurement Overlay */}
            {measurePoints.map((pt, i) => (
              <mesh key={`mp-${i}`} position={pt}>
                <sphereGeometry args={[0.18, 12, 12]} />
                <meshBasicMaterial color="#22D3EE" />
              </mesh>
            ))}
            {measurePoints.length === 2 && (
              <>
                <line>
                  <bufferGeometry>
                    <bufferAttribute
                      attach="attributes-position"
                      args={[new Float32Array([...measurePoints[0], ...measurePoints[1]]), 3]}
                    />
                  </bufferGeometry>
                  <lineBasicMaterial color="#22D3EE" linewidth={2} />
                </line>
                <Html
                  position={[
                    (measurePoints[0][0] + measurePoints[1][0]) / 2,
                    (measurePoints[0][1] + measurePoints[1][1]) / 2 + 0.4,
                    (measurePoints[0][2] + measurePoints[1][2]) / 2,
                  ]}
                  center
                >
                  <div className="px-2.5 py-1 rounded-lg bg-[#0B172B]/95 border border-sky-400/50 text-sky-300 text-xs font-mono whitespace-nowrap shadow-lg">
                    {measuredDistanceM !== null
                      ? `${measuredDistanceM.toFixed(3)} m (${(measuredDistanceM * 1000).toFixed(0)} mm)`
                      : ''}
                  </div>
                </Html>
              </>
            )}

            {/* Clash Focus Marker */}
            {clashScenePos && (
              <mesh position={clashScenePos}>
                <sphereGeometry args={[0.45, 16, 16]} />
                <meshBasicMaterial color="#EF4444" wireframe />
              </mesh>
            )}

            <Grid
              renderOrder={-1}
              position={[0, -3.55, 0]}
              infiniteGrid
              cellSize={1}
              sectionSize={5}
              cellColor={isLight ? '#CBD5E1' : '#243B55'}
              sectionColor={isLight ? '#94A3B8' : '#3E5C7E'}
              fadeDistance={48}
            />
            <OrbitControls makeDefault minDistance={2} maxDistance={65} />
          </Canvas>
        )}

        {/* Bottom HUD */}
        <div className="absolute bottom-3 left-3.5 right-3.5 pointer-events-none flex flex-wrap items-center justify-between gap-2 text-xs">
          <span
            className={`px-3 py-1.5 rounded-xl border backdrop-blur-md font-medium shadow-sm ${
              isLight
                ? 'bg-white/90 border-slate-300 text-slate-800'
                : 'bg-[#0B172B]/90 border-white/15 text-slate-100'
            }`}
          >
            {measureMode
              ? 'Measurement Mode: Click any 2 points on the building to measure distance'
              : 'Drag to Rotate · Right-Drag to Move · Scroll to Zoom · Click any Part to Inspect'}
          </span>
          {lastPickedCoords && (
            <span
              className={`px-3 py-1.5 rounded-xl border backdrop-blur-md font-mono font-semibold shadow-sm ${
                isLight
                  ? 'bg-white/95 border-sky-300 text-sky-700'
                  : 'bg-[#0B172B]/95 border-sky-400/40 text-[#38BDF8]'
              }`}
            >
              Location: X {lastPickedCoords[0]}m · Y {lastPickedCoords[1]}m · Z {lastPickedCoords[2]}m
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default BIMInfrastructureViewer;
