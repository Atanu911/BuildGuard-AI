import React, { useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  Camera,
  CameraOff,
  Compass,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  RotateCcw,
  Save,
  Smartphone,
  ShieldAlert,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { bimAPI } from '@/lib/api';
import { BIMEntityItem, CATEGORY_META } from './BIMInfrastructureViewer';

interface MobileAROverlayProps {
  projectId: number;
  bimModelId: number | null;
  glbUrl: string | null;
  entities: BIMEntityItem[];
}

const AROverlayScene: React.FC<{
  glbUrl: string;
  entities: BIMEntityItem[];
  visibleCategories: Record<string, boolean>;
  transparency: number;
  offset: [number, number, number];
  rotationDeg: number;
  scaleFactor: number;
  onSelectEntity: (ent: BIMEntityItem | null) => void;
}> = ({
  glbUrl,
  entities,
  visibleCategories,
  transparency,
  offset,
  rotationDeg,
  scaleFactor,
  onSelectEntity,
}) => {
  const [group, setGroup] = useState<THREE.Group | null>(null);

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
        const baseScale = 6 / maxDim;
        root.scale.setScalar(baseScale);
        root.position.set(-center.x * baseScale, -center.y * baseScale, -center.z * baseScale);

        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            const rawName = mesh.name || obj.parent?.name || '';
            const [gid, catFromName] = rawName.split('||');
            const ent = entities.find((e) => e.global_id === gid);
            const category = ent?.category || catFromName || 'Unclassified';
            const hex = CATEGORY_META[category]?.color || '#22D3EE';
            mesh.userData = { globalId: gid, category };
            mesh.material = new THREE.MeshStandardMaterial({
              color: hex,
              transparent: true,
              opacity: transparency,
              roughness: 0.4,
              metalness: 0.2,
              depthWrite: false,
            });
          }
        });
        setGroup(root);
      },
      undefined,
      () => {
        if (!cancelled) setGroup(null);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [glbUrl, entities]);

  useEffect(() => {
    if (!group) return;
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const cat = mesh.userData?.category || 'Unclassified';
        mesh.visible = visibleCategories[cat] !== false;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat) {
          mat.opacity = transparency;
          mat.needsUpdate = true;
        }
      }
    });
  }, [group, visibleCategories, transparency]);

  if (!group) return null;

  return (
    <group
      position={offset}
      rotation={[0, (rotationDeg * Math.PI) / 180, 0]}
      scale={scaleFactor}
    >
      <primitive
        object={group}
        onClick={(e: any) => {
          e.stopPropagation();
          const gid = e.object?.userData?.globalId;
          const match = entities.find((item) => item.global_id === gid) || null;
          onSelectEntity(match);
        }}
      />
    </group>
  );
};

export const MobileAROverlay: React.FC<MobileAROverlayProps> = ({
  projectId,
  bimModelId,
  glbUrl,
  entities,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [webXrSupported, setWebXrSupported] = useState<boolean | null>(null);
  const [platformMode, setPlatformMode] = useState<'webxr' | 'arcore' | 'arkit' | 'camera_fallback'>('camera_fallback');
  const [alignmentLocked, setAlignmentLocked] = useState(false);
  const [transparency, setTransparency] = useState(0.65);
  const [offset, setOffset] = useState<[number, number, number]>([0, 0, -6]);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [scaleFactor, setScaleFactor] = useState(1.0);
  const [selectedAREntity, setSelectedAREntity] = useState<BIMEntityItem | null>(null);
  const [savingSession, setSavingSession] = useState(false);
  const [visibleCats, setVisibleCats] = useState<Record<string, boolean>>({
    Structural: false,
    Electrical: true,
    Plumbing: true,
    HVAC: true,
    Architectural: false,
    Unclassified: true,
  });

  useEffect(() => {
    const ua = navigator.userAgent || '';
    const isAndroid = /Android/i.test(ua);
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    if ((navigator as any).xr?.isSessionSupported) {
      (navigator as any).xr
        .isSessionSupported('immersive-ar')
        .then((ok: boolean) => {
          setWebXrSupported(ok);
          if (ok) {
            setPlatformMode(isAndroid ? 'arcore' : isIOS ? 'arkit' : 'webxr');
          }
        })
        .catch(() => setWebXrSupported(false));
    } else {
      setWebXrSupported(false);
    }

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('Camera API unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
      toast.success('Live smartphone camera stream active — calibrate BIM alignment below.');
    } catch {
      toast.error('Camera access denied or unavailable; using 3D calibration stage.');
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const handleSaveARSession = async () => {
    if (!bimModelId) return;
    setSavingSession(true);
    try {
      await bimAPI.createARSession({
        project_id: projectId,
        bim_model_id: bimModelId,
        device_platform: platformMode,
        offset_xyz: offset,
        rotation_deg: rotationDeg,
        scale_factor: scaleFactor,
        visible_categories: Object.entries(visibleCats)
          .filter(([, v]) => v)
          .map(([k]) => k),
        transparency,
        alignment_status: alignmentLocked ? 'locked' : 'calibrated',
      });
      toast.success('AR alignment calibration saved to project session!');
    } catch {
      toast.error('Could not save AR calibration session');
    } finally {
      setSavingSession(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Critical Engineering Notice */}
      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-amber-300">
            BIM Coordinate Overlay — Not Physical X-Ray Wall Penetration
          </p>
          <p className="text-text-secondary leading-relaxed">
            Standard smartphone RGB cameras cannot physically detect pipes or wires concealed behind plaster or concrete. This AR mode overlays <strong>BIM-recorded planned / as-built coordinates</strong> onto your live camera feed. Always verify anchor calibration before drilling or coring.
          </p>
          <div className="flex flex-wrap gap-2 pt-1 text-[10px] font-mono">
            <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
              Planned BIM Infrastructure
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              As-Built / Sensor-Verified
            </span>
            <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-400 dark:text-[#38BDF8] border border-sky-500/30">
              WebXR / ARCore / ARKit Ready ({webXrSupported ? 'WebXR Detected' : 'Camera Overlay Mode'})
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Live Camera + Transparent Three.js Overlay */}
        <div className="lg:col-span-8 relative h-[460px] rounded-2xl border border-white/15 bg-[#070D18] overflow-hidden">
          {cameraActive && (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}

          {/* Transparent Three.js BIM Overlay */}
          <div className="absolute inset-0">
            {glbUrl ? (
              <Canvas gl={{ alpha: true }} camera={{ position: [0, 0, 4], fov: 55 }}>
                <ambientLight intensity={0.9} />
                <directionalLight position={[5, 10, 8]} intensity={1.1} />
                <AROverlayScene
                  glbUrl={glbUrl}
                  entities={entities}
                  visibleCategories={visibleCats}
                  transparency={transparency}
                  offset={offset}
                  rotationDeg={rotationDeg}
                  scaleFactor={scaleFactor}
                  onSelectEntity={setSelectedAREntity}
                />
              </Canvas>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                Process an IFC/OBJ/STL model first to overlay BIM infrastructure on the camera view.
              </div>
            )}
          </div>

          {/* Top AR HUD */}
          <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="px-2.5 py-1 rounded-lg bg-black/65 backdrop-blur-md border border-white/15 text-[11px] font-mono text-white flex items-center gap-2">
              <Smartphone className="w-3.5 h-3.5 text-accent-cyan" />
              <span>
                AR Status: {alignmentLocked ? 'LOCKED' : cameraActive ? 'LIVE OVERLAY' : 'STANDBY'} ·{' '}
                {platformMode.toUpperCase()}
              </span>
            </div>
            <div className="pointer-events-auto flex items-center gap-2">
              {cameraActive ? (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-3 py-1.5 rounded-lg bg-red-500/85 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  <span>Stop Camera</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-3 py-1.5 rounded-lg bg-accent-cyan text-slate-950 text-xs font-bold flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Start Camera AR</span>
                </button>
              )}
            </div>
          </div>

          {/* Selected AR Component Callout */}
          {selectedAREntity && (
            <div className="absolute bottom-3 left-3 right-3 p-3 rounded-xl bg-black/75 backdrop-blur-md border border-accent-cyan/40 text-xs text-white flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-accent-cyan font-bold">
                  {selectedAREntity.name || selectedAREntity.ifc_type}
                </span>
                <p className="text-[11px] text-slate-300">
                  {selectedAREntity.category} · {selectedAREntity.global_id} · Status:{' '}
                  <strong className="uppercase text-sky-300">
                    {selectedAREntity.verification_status || 'planned'} BIM
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAREntity(null)}
                className="px-2 py-1 rounded bg-white/10 text-[11px]"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>

        {/* AR Calibration & Concealed System Filters */}
        <div className="lg:col-span-4 surface-card p-4 space-y-4 text-xs">
          <div className="flex items-center justify-between pb-2 border-b border-border-subtle">
            <span className="font-semibold text-text-primary flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-accent-cyan" />
              AR Alignment Calibration
            </span>
            <button
              type="button"
              onClick={() => setAlignmentLocked((v) => !v)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border ${
                alignmentLocked
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                  : 'bg-bg-secondary border-white/10 text-text-muted'
              }`}
            >
              {alignmentLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{alignmentLocked ? 'Locked' : 'Unlock'}</span>
            </button>
          </div>

          {/* Concealed Systems Toggles */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold text-text-secondary block">
              Concealed Infrastructure Layers
            </span>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(CATEGORY_META).map(([cat, meta]) => {
                const on = visibleCats[cat] !== false;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setVisibleCats((prev) => ({ ...prev, [cat]: !on }))}
                    className={`px-2 py-1 rounded-lg border text-[11px] flex items-center gap-1 ${
                      on
                        ? 'bg-bg-secondary border-accent-cyan/40 text-text-primary'
                        : 'bg-transparent border-white/10 text-text-muted opacity-55'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: meta.color }} />
                    <span>{cat}</span>
                    {on ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Transparency & Alignment Sliders */}
          <div className="space-y-2.5">
            <label className="block">
              <span className="flex justify-between text-[11px] text-text-secondary mb-1">
                <span>Overlay Transparency</span>
                <span className="font-mono">{Math.round(transparency * 100)}%</span>
              </span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={transparency}
                onChange={(e) => setTransparency(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="block">
              <span className="flex justify-between text-[11px] text-text-secondary mb-1">
                <span>Horizontal Offset X (m)</span>
                <span className="font-mono">{offset[0].toFixed(1)} m</span>
              </span>
              <input
                type="range"
                disabled={alignmentLocked}
                min={-10}
                max={10}
                step={0.2}
                value={offset[0]}
                onChange={(e) => setOffset([Number(e.target.value), offset[1], offset[2]])}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="block">
              <span className="flex justify-between text-[11px] text-text-secondary mb-1">
                <span>Depth Offset Z (m)</span>
                <span className="font-mono">{offset[2].toFixed(1)} m</span>
              </span>
              <input
                type="range"
                disabled={alignmentLocked}
                min={-15}
                max={-1}
                step={0.2}
                value={offset[2]}
                onChange={(e) => setOffset([offset[0], offset[1], Number(e.target.value)])}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="block">
              <span className="flex justify-between text-[11px] text-text-secondary mb-1">
                <span>Yaw Rotation (°)</span>
                <span className="font-mono">{rotationDeg}°</span>
              </span>
              <input
                type="range"
                disabled={alignmentLocked}
                min={-180}
                max={180}
                step={5}
                value={rotationDeg}
                onChange={(e) => setRotationDeg(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </label>

            <label className="block">
              <span className="flex justify-between text-[11px] text-text-secondary mb-1">
                <span>Scale Calibration</span>
                <span className="font-mono">{scaleFactor.toFixed(2)}×</span>
              </span>
              <input
                type="range"
                disabled={alignmentLocked}
                min={0.3}
                max={2.5}
                step={0.05}
                value={scaleFactor}
                onChange={(e) => setScaleFactor(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </label>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setOffset([0, 0, -6]);
                setRotationDeg(0);
                setScaleFactor(1);
                setTransparency(0.65);
              }}
              className="btn-ghost text-xs py-2 px-3 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={handleSaveARSession}
              disabled={savingSession || !bimModelId}
              className="btn-primary text-xs py-2 px-3 flex-1 flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingSession ? 'Saving...' : 'Save AR Calibration'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MobileAROverlay;
