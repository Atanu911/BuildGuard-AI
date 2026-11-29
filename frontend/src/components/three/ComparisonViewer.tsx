import React, { useRef, useState, useEffect, useMemo } from 'react';
import { Canvas, useFrame, extend } from '@react-three/fiber';
import {
  OrbitControls,
  Html,
  ContactShadows,
  TransformControls,
} from '@react-three/drei';
import * as THREE from 'three';
import ArchitecturalEnvironment from './ArchitecturalEnvironment';

extend({ TransformControls });

type ViewMode = 'bim' | 'scan' | 'comparison' | 'split' | 'overlay' | 'heatmap';

interface ComparisonViewerProps {
  projectId: string;
  bimData?: any;
  scanData?: any;
  deviations?: any[];
  className?: string;
  onComponentSelect?: (component: any) => void;
  initialMode?: ViewMode;
}

interface DeviationPoint {
  position: [number, number, number];
  severity: 'correct' | 'warning' | 'critical' | 'missing';
  magnitude: number;
  componentId: string;
  componentType: string;
  label: string;
}

const SEVERITY_COLORS = {
  correct: 0x20B981,
  warning: 0xF5B942,
  critical: 0xF05252,
  missing: 0x9CA3AF,
};

function SplitViewController({
  mode,
  setMode,
  splitRatio,
  setSplitRatio,
}: {
  mode: ViewMode;
  setMode: (m: ViewMode) => void;
  splitRatio: number;
  setSplitRatio: (r: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!dragging || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const ratio = Math.max(0.1, Math.min(0.9, (e.clientX - rect.left) / rect.width));
      setSplitRatio(ratio);
    };
    const handleUp = () => setDragging(false);

    if (dragging) {
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [dragging, setSplitRatio]);

  if (mode !== 'split') return null;

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 flex items-stretch pointer-events-none z-20"
      style={{ touchAction: 'none' }}
    >
      <div
        className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-r from-transparent via-accent-cyan/50 to-transparent pointer-events-auto cursor-col-resize touch-none"
        style={{ left: `${splitRatio * 100}%`, transform: 'translateX(-50%)' }}
        onMouseDown={() => setDragging(true)}
        onTouchStart={() => setDragging(true)}
        role="slider"
        aria-label="Split view ratio"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(splitRatio * 100)}
      >
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-accent-cyan border-2 border-white shadow-lg" />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-px h-12 bg-white/50" />
      </div>
    </div>
  );
}

function ViewModeToolbar({ mode, setMode, onResetCamera, onScreenshot }: {
  mode: ViewMode;
  setMode: (m: ViewMode) => void;
  onResetCamera: () => void;
  onScreenshot: () => void;
}) {
  const modes: { value: ViewMode; label: string; icon: React.ReactNode }[] = [
    { value: 'bim', label: 'Planned BIM', icon: <CubeIcon /> },
    { value: 'scan', label: 'Actual Scan', icon: <ScanIcon /> },
    { value: 'comparison', label: 'Deviation Map', icon: <AlertTriangleIcon /> },
    { value: 'split', label: 'Split View', icon: <SplitIcon /> },
    { value: 'overlay', label: 'Overlay', icon: <LayersIcon /> },
    { value: 'heatmap', label: 'Heatmap', icon: <ThermometerIcon /> },
  ];

  return (
    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-bg-card/90 backdrop-blur-xl rounded-xl p-1 border border-border-subtle/50 shadow-card z-20">
      {modes.map((m) => (
        <button
          key={m.value}
          onClick={() => setMode(m.value)}
          className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 ${
            mode === m.value
              ? 'bg-gradient-to-r from-accent-cyan to-accent-blue text-white shadow-glow-cyan'
              : 'text-text-secondary hover:text-text-primary hover:bg-bg-card-hover'
          }`}
          title={m.label}
        >
          <span className="w-4 h-4">{m.icon}</span>
          <span className="hidden sm:inline">{m.label}</span>
        </button>
      ))}
      <div className="w-px h-8 bg-border-subtle/50 mx-1" />
      <button
        onClick={onResetCamera}
        className="p-2 rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-card-hover transition-colors"
        title="Reset Camera"
      >
        <RotateCcwIcon className="w-4 h-4" />
      </button>
      <button
        onClick={onScreenshot}
        className="p-2 rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-card-hover transition-colors"
        title="Screenshot"
      >
        <CameraIcon className="w-4 h-4" />
      </button>
    </div>
  );
}

function CubeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 15v4a2 2 0 0 0 2 2h4" />
      <path d="M5 11V7a2 2 0 0 1 2-2h4" />
      <path d="M15 15v4a2 2 0 0 1-2 2h-4" />
      <path d="M15 11V7a2 2 0 0 0-2-2h-4" />
    </svg>
  );
}

function ScanIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </svg>
  );
}

function AlertTriangleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function SplitIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="3" y1="12" x2="21" y2="12" />
      <polyline points="12 3 12 21" />
    </svg>
  );
}

function LayersIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </svg>
  );
}

function ThermometerIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4v10.54a4 4 0 1 1-4 0V4" />
      <path d="M10 4h4" />
      <path d="M8 16H6" />
      <path d="M16 16h2" />
    </svg>
  );
}

function RotateCcwIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="1 4 1 10 7 10" />
      <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
    </svg>
  );
}

function CameraIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

function FloorSelector({
  floors,
  currentFloor,
  onFloorChange,
  totalFloors,
}: {
  floors: number[];
  currentFloor: number;
  onFloorChange: (floor: number) => void;
  totalFloors: number;
}) {
  return (
    <div className="absolute top-4 right-4 flex flex-col gap-1 bg-bg-card/90 backdrop-blur-xl rounded-xl p-2 border border-border-subtle/50 shadow-card z-20">
      <div className="flex items-center gap-2 px-2 py-1 text-xs font-medium text-text-muted">
        <span>FLOOR</span>
        <span className="font-mono text-accent-cyan">{currentFloor}</span>
        <span className="text-text-muted">/ {totalFloors}</span>
      </div>
      <div className="flex flex-col gap-0.5 max-h-64 overflow-y-auto">
        {floors
          .slice()
          .sort((a, b) => b - a)
          .map((floor) => (
            <button
              key={floor}
              onClick={() => onFloorChange(floor)}
              className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm font-medium transition-all duration-150 ${
                floor === currentFloor
                  ? 'bg-gradient-to-r from-accent-cyan to-accent-blue text-white shadow-glow-cyan'
                  : 'text-text-secondary hover:text-text-primary hover:bg-bg-card-hover'
              }`}
            >
              <span className="w-6 text-right font-mono">{floor}</span>
              <span className="text-xs text-text-muted/50">F{floor}</span>
            </button>
          ))}
      </div>
    </div>
  );
}

function ComponentInspector({
  selectedComponent,
  onClose,
}: {
  selectedComponent: any | null;
  onClose: () => void;
}) {
  if (!selectedComponent) return null;

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'correct': return 'text-severity-success';
      case 'warning': return 'text-severity-warning';
      case 'critical': return 'text-severity-critical';
      default: return 'text-severity-missing';
    }
  };

  const getSeverityBg = (severity: string) => {
    switch (severity) {
      case 'correct': return 'bg-severity-success/15 border-severity-success/30';
      case 'warning': return 'bg-severity-warning/15 border-severity-warning/30';
      case 'critical': return 'bg-severity-critical/15 border-severity-critical/30';
      default: return 'bg-severity-missing/15 border-severity-missing/30';
    }
  };

  return (
    <div className="absolute top-4 right-4 w-80 sm:w-96 glass-card p-4 shadow-elevated z-20 animate-in">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-display font-semibold text-text-primary">Component Details</h3>
        <button onClick={onClose} className="p-1 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-card-hover transition-colors">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      <div className="space-y-3 text-sm">
        <div className="flex items-center gap-2">
          <span className="text-text-muted w-24">ID</span>
          <span className="font-mono text-text-primary flex-1 truncate">{selectedComponent.componentId}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-text-muted w-24">Type</span>
          <span className="text-text-primary">{selectedComponent.componentType}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-text-muted w-24">Floor</span>
          <span className="text-text-primary">{selectedComponent.floor || 'N/A'}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-text-muted w-24">Status</span>
          <span className={`status-badge ${getSeverityBg(selectedComponent.severity)} ${getSeverityColor(selectedComponent.severity)}`}>
            {selectedComponent.severity.charAt(0).toUpperCase() + selectedComponent.severity.slice(1)}
          </span>
        </div>
        {selectedComponent.deviationMagnitude !== undefined && (
          <div className="flex items-center gap-2">
            <span className="text-text-muted w-24">Deviation</span>
            <span className="font-mono text-text-primary">{selectedComponent.deviationMagnitude.toFixed(1)} mm</span>
          </div>
        )}
        {selectedComponent.plannedDimensions && (
          <div className="flex items-center gap-2">
            <span className="text-text-muted w-24">Planned</span>
            <span className="font-mono text-text-secondary flex-1 truncate">{JSON.stringify(selectedComponent.plannedDimensions)}</span>
          </div>
        )}
        {selectedComponent.actualDimensions && (
          <div className="flex items-center gap-2">
            <span className="text-text-muted w-24">Actual</span>
            <span className="font-mono text-text-secondary flex-1 truncate">{JSON.stringify(selectedComponent.actualDimensions)}</span>
          </div>
        )}
        {selectedComponent.description && (
          <div className="pt-2 border-t border-border-subtle/50">
            <span className="text-text-muted text-xs block mb-1">Description</span>
            <p className="text-text-secondary">{selectedComponent.description}</p>
          </div>
        )}
      </div>
    </div>
  );
}

function DeviationHeatmapLegend() {
  const items = [
    { color: '#20B981', label: 'Within Tolerance (0-10mm)', severity: 'correct' },
    { color: '#F5B942', label: 'Minor Deviation (10-25mm)', severity: 'warning' },
    { color: '#F05252', label: 'Critical Deviation (25-50mm)', severity: 'critical' },
    { color: '#9CA3AF', label: 'Missing / Unmatched', severity: 'missing' },
  ];

  return (
    <div className="absolute bottom-4 left-4 glass-card p-3 rounded-xl shadow-card z-20 animate-in">
      <div className="flex items-center gap-2 mb-2">
        <span className="font-semibold text-xs text-text-primary">Deviation Legend</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {items.map((item) => (
          <div key={item.severity} className="flex items-center gap-2">
            <div
              className="w-3 h-3 rounded"
              style={{ backgroundColor: item.color }}
            />
            <span className="text-xs text-text-secondary">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BIMScene({ deviations, onComponentClick, opacity = 1 }: {
  deviations: DeviationPoint[];
  onComponentClick: (dev: DeviationPoint) => void;
  opacity: number;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame(() => {
    if (groupRef.current) {
      groupRef.current.rotation.y += 0.0005;
    }
  });

  const deviationMeshes = deviations.map((dev, i) => {
    const color = SEVERITY_COLORS[dev.severity];
    const isMissing = dev.severity === 'missing';

    return (
      <group key={i} position={dev.position}>
        {!isMissing && (
          <mesh
            onClick={() => onComponentClick(dev)}
            onPointerOver={(e) => {
              const mesh = e.object as THREE.Mesh;
              if (mesh.material) {
                (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5;
              }
            }}
            onPointerOut={(e) => {
              const mesh = e.object as THREE.Mesh;
              if (mesh.material) {
                (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.2;
              }
            }}
          >
            <boxGeometry args={[1.2, 2.5, 1.2]} />
            <meshStandardMaterial
              color={color}
              emissive={color}
              emissiveIntensity={0.2}
              metalness={0.3}
              roughness={0.4}
              transparent
              opacity={opacity}
            />
          </mesh>
        )}
        {isMissing && (
          <mesh>
            <boxGeometry args={[1.2, 2.5, 1.2]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={opacity * 0.5}
              wireframe
            />
          </mesh>
        )}
        <Html
          position={[0, 2.8, 0]}
          style={{
            pointerEvents: 'none',
            fontSize: '10px',
            fontWeight: 600,
            color: '#' + color.toString(16).padStart(6, '0'),
            textShadow: '0 0 8px currentColor',
            fontFamily: 'JetBrains Mono, monospace',
            whiteSpace: 'nowrap',
          }}
        >
          {dev.label}
        </Html>
      </group>
    );
  });

  return (
    <group ref={groupRef}>
      <mesh
        position={[0, 1.5, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[50, 50]} />
        <shadowMaterial opacity={0.1} />
      </mesh>
      {deviationMeshes}
    </group>
  );
}

function ScanScene({ deviations, opacity = 1 }: {
  deviations: DeviationPoint[];
  opacity: number;
}) {
  const pointsRef = useRef<THREE.Points>(null);
  const [points] = useState(() => {
    const count = 5000;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const radius = 10 + Math.random() * 15;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = (Math.random() - 0.5) * 20 + 10;
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

      colors[i * 3] = 0.8;
      colors[i * 3 + 1] = 0.85;
      colors[i * 3 + 2] = 0.9;

      sizes[i] = Math.random() * 0.15 + 0.05;
    }

    return { positions, colors, sizes };
  });

  useFrame(({ clock }) => {
    if (pointsRef.current) {
      pointsRef.current.rotation.y = clock.getElapsedTime() * 0.02;
    }
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[points.positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[points.colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.14}
        vertexColors
        sizeAttenuation
        transparent
        opacity={opacity}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

function HeatmapScene({ deviations }: { deviations: DeviationPoint[] }) {
  return (
    <group>
      {deviations.map((dev, i) => {
        const color = SEVERITY_COLORS[dev.severity];
        const intensity = Math.min(dev.magnitude / 50, 1);

        return (
          <mesh
            key={i}
            position={dev.position}
            onClick={() => {}}
          >
            <sphereGeometry args={[0.6 * (0.5 + intensity), 16, 16]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={0.7 + intensity * 0.3}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function SplitViewCanvas({
  splitRatio,
  bimOpacity,
  scanOpacity,
  deviations,
  onComponentClick,
}: {
  splitRatio: number;
  bimOpacity: number;
  scanOpacity: number;
  deviations: DeviationPoint[];
  onComponentClick: (dev: DeviationPoint) => void;
}) {
  return (
    <div className="w-full h-full flex">
      <div className="relative w-full h-full flex-1" style={{ flexBasis: `${splitRatio * 100}%` }}>
        <SplitCanvas
          sceneType="bim"
          opacity={bimOpacity}
          deviations={deviations}
          onComponentClick={onComponentClick}
        />
      </div>
      <div className="relative w-full h-full flex-1" style={{ flexBasis: `${(1 - splitRatio) * 100}%` }}>
        <SplitCanvas
          sceneType="scan"
          opacity={scanOpacity}
          deviations={deviations}
          onComponentClick={onComponentClick}
        />
      </div>
    </div>
  );
}

function SplitCanvas({
  sceneType,
  opacity,
  deviations,
  onComponentClick,
}: {
  sceneType: 'bim' | 'scan';
  opacity: number;
  deviations: DeviationPoint[];
  onComponentClick: (dev: DeviationPoint) => void;
}) {
  return (
    <Canvas
      shadows
      camera={{ position: [35, 25, 35], fov: 45 }}
      style={{ width: '100%', height: '100%', display: 'block' }}
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x090D16, 1);
      }}
    >
      <color attach="background" args={[0x090D16]} />
      <fog attach="fog" args={[0x090D16, 20, 100]} />

      <ArchitecturalEnvironment intensity={0.9} />

      <gridHelper args={[80, 40, 0x21C8D8, 0x162338]} position={[0, -0.5, 0]} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.5, 0]}
        receiveShadow
      >
        <planeGeometry args={[80, 80]} />
        <shadowMaterial opacity={0.15} />
      </mesh>

      {sceneType === 'bim' && (
        <BIMScene deviations={deviations} onComponentClick={onComponentClick} opacity={opacity} />
      )}
      {sceneType === 'scan' && (
        <ScanScene deviations={deviations} opacity={opacity} />
      )}

      <ContactShadows
        position={[0, -0.5, 0]}
        opacity={0.2}
        scale={40}
        blur={2}
        far={20}
        color="#21C8D8"
      />

      <OrbitControls
        enablePan={true}
        enableZoom={true}
        minDistance={10}
        maxDistance={90}
        minPolarAngle={0.1}
        maxPolarAngle={Math.PI / 2 - 0.05}
        dampingFactor={0.05}
      />
    </Canvas>
  );
}

function ComparisonCanvas({
  mode,
  splitRatio,
  bimOpacity,
  scanOpacity,
  deviations,
  onComponentSelect,
}: {
  mode: ViewMode;
  splitRatio: number;
  bimOpacity: number;
  scanOpacity: number;
  deviations: DeviationPoint[];
  onComponentSelect: (dev: DeviationPoint) => void;
}) {
  const handleComponentClick = (dev: DeviationPoint) => {
    onComponentSelect(dev);
  };

  if (mode === 'split') {
    return (
      <SplitViewCanvas
        splitRatio={splitRatio}
        bimOpacity={bimOpacity}
        scanOpacity={scanOpacity}
        deviations={deviations}
        onComponentClick={handleComponentClick}
      />
    );
  }

  return (
    <Canvas
      shadows
      camera={{ position: [35, 25, 35], fov: 45 }}
      style={{ width: '100%', height: '100%', display: 'block' }}
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x090D16, 1);
      }}
    >
      <color attach="background" args={[0x090D16]} />
      <fog attach="fog" args={[0x090D16, 20, 100]} />

      <ArchitecturalEnvironment intensity={0.9} />

      <gridHelper args={[80, 40, 0x21C8D8, 0x162338]} position={[0, -0.5, 0]} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.5, 0]}
        receiveShadow
      >
        <planeGeometry args={[80, 80]} />
        <shadowMaterial opacity={0.15} />
      </mesh>

      {mode === 'overlay' && (
        <>
          <BIMScene deviations={deviations} onComponentClick={handleComponentClick} opacity={bimOpacity} />
          <ScanScene deviations={deviations} opacity={scanOpacity} />
        </>
      )}

      {mode === 'bim' && (
        <BIMScene deviations={deviations} onComponentClick={handleComponentClick} opacity={1} />
      )}

      {mode === 'scan' && (
        <ScanScene deviations={deviations} opacity={1} />
      )}

      {mode === 'heatmap' && (
        <HeatmapScene deviations={deviations} />
      )}

      {mode === 'comparison' && (
        <>
          <BIMScene deviations={deviations} onComponentClick={handleComponentClick} opacity={0.3} />
          <ScanScene deviations={deviations} opacity={0.5} />
          <HeatmapScene deviations={deviations} />
        </>
      )}

      <ContactShadows
        position={[0, -0.5, 0]}
        opacity={0.2}
        scale={40}
        blur={2}
        far={20}
        color="#21C8D8"
      />

      <OrbitControls
        enablePan={true}
        enableZoom={true}
        minDistance={10}
        maxDistance={90}
        minPolarAngle={0.1}
        maxPolarAngle={Math.PI / 2 - 0.05}
        dampingFactor={0.05}
      />
    </Canvas>
  );
}

export default function ComparisonViewer({
  projectId,
  bimData,
  scanData,
  deviations = [],
  className = '',
  onComponentSelect,
  initialMode = 'comparison',
}: ComparisonViewerProps) {
  const [mode, setMode] = useState<ViewMode>(initialMode);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [bimOpacity, setBimOpacity] = useState(1);
  const [scanOpacity, setScanOpacity] = useState(1);
  const [selectedComponent, setSelectedComponent] = useState<any | null>(null);
  const [showInspector, setShowInspector] = useState(false);
  const [floors] = useState(() => Array.from({ length: 12 }, (_, i) => i + 1));
  const [currentFloor, setCurrentFloor] = useState(1);
  const [showLegend, setShowLegend] = useState(true);

  const deviationPoints = useMemo((): DeviationPoint[] => {
    return deviations.map((d: any, i: number) => ({
      position: [
        d.actual_x ?? d.planned_x ?? (Math.random() - 0.5) * 30,
        d.actual_z ?? d.planned_z ?? (Math.random() * 20 + 5),
        d.actual_y ?? d.planned_y ?? (Math.random() - 0.5) * 20,
      ] as [number, number, number],
      severity: (d.severity as any) || 'warning',
      magnitude: d.deviation_magnitude ?? 0,
      componentId: d.component_id ?? `COMP-${i}`,
      componentType: d.component_type ?? 'Unknown',
      label: `${d.deviation_magnitude?.toFixed(1) ?? '0'}mm`,
    }));
  }, [deviations]);

  const handleComponentSelect = (dev: DeviationPoint) => {
    setSelectedComponent(dev);
    setShowInspector(true);
    onComponentSelect?.(dev);
  };

  const handleResetCamera = () => {
    // Reset camera logic would go here
  };

  const handleScreenshot = () => {
    // Screenshot logic would go here
  };

  return (
    <div className={`relative w-full h-full min-h-[600px] rounded-2xl overflow-hidden bg-bg-primary ${className}`}>
      <div className="absolute inset-0 bg-gradient-to-br from-bg-primary via-bg-navy to-bg-secondary" />
      
      <ComparisonCanvas
        mode={mode}
        splitRatio={splitRatio}
        bimOpacity={bimOpacity}
        scanOpacity={scanOpacity}
        deviations={deviationPoints}
        onComponentSelect={handleComponentSelect}
      />

      <SplitViewController
        mode={mode}
        setMode={setMode}
        splitRatio={splitRatio}
        setSplitRatio={setSplitRatio}
      />

      <ViewModeToolbar
        mode={mode}
        setMode={setMode}
        onResetCamera={handleResetCamera}
        onScreenshot={handleScreenshot}
      />

      <FloorSelector
        floors={floors}
        currentFloor={currentFloor}
        onFloorChange={setCurrentFloor}
        totalFloors={floors.length}
      />

      {showLegend && (
        <DeviationHeatmapLegend />
      )}

      {showInspector && (
        <ComponentInspector
          selectedComponent={selectedComponent}
          onClose={() => setShowInspector(false)}
        />
      )}

      <div className="absolute bottom-4 left-4 right-4 flex justify-center gap-2 pointer-events-none">
        <div className="bg-bg-card/90 backdrop-blur-xl rounded-xl px-4 py-2 border border-border-subtle/50 shadow-card text-xs text-text-secondary pointer-events-auto">
          Mode: <span className="font-mono text-accent-cyan capitalize">{mode}</span>
          {mode === 'split' && <span className="ml-2">Split: <span className="font-mono">{Math.round(splitRatio * 100)}%</span></span>}
        </div>
      </div>
    </div>
  );
}