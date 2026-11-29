import React, { Component, ErrorInfo, ReactNode, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Html, ContactShadows } from '@react-three/drei';
import * as THREE from 'three';
import ArchitecturalEnvironment from '../three/ArchitecturalEnvironment';
import { getArchitecturalTextures } from '@/lib/architecturalTextures';

class SceneErrorBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('3D HeroScene error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}

function ArchitecturalPointCloud({ count = 1600 }) {
  const ref = useRef<THREE.Points>(null);

  const { positions, colors } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const cCyan = new THREE.Color('#22d3ee');
    const cStone = new THREE.Color('#e2e8f0');
    const cCrit = new THREE.Color('#f05252');

    let seed = 9001;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const fl = Math.floor(rand() * 6);
      const upper = fl >= 2;
      const w = upper ? 11.4 : 15.0;
      const d = upper ? 8.4 : 11.0;
      const side = Math.floor(rand() * 4);
      let x = 0;
      let z = 0;

      if (side < 2) {
        x = (rand() - 0.5) * w;
        if (rand() > 0.65) x = Math.round(x / 2.8) * 2.8;
        z = (side === 0 ? d / 2 : -d / 2) + (rand() - 0.5) * 0.14;
      } else {
        z = (rand() - 0.5) * d;
        if (rand() > 0.65) z = Math.round(z / 2.8) * 2.8;
        x = (side === 2 ? w / 2 : -w / 2) + (rand() - 0.5) * 0.14;
      }
      const y = fl * 3.0 + rand() * 3.0 - 9.0;

      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      const nearErr = Math.hypot(x - 5.5, y - -3.5, z - 4.2) < 2.2;
      const clr = nearErr ? cCrit : rand() > 0.55 ? cCyan : cStone;
      col[i * 3] = clr.r;
      col[i * 3 + 1] = clr.g;
      col[i * 3 + 2] = clr.b;
    }

    return { positions: pos, colors: col };
  }, [count]);

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.14}
        vertexColors
        sizeAttenuation
        transparent
        opacity={0.78}
        depthWrite={false}
      />
    </points>
  );
}

function ArchitecturalHeroTower() {
  const scanPlaneRef = useRef<THREE.Mesh>(null);
  const textures = useMemo(() => getArchitecturalTextures(), []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (scanPlaneRef.current) {
      scanPlaneRef.current.position.y = 0.0 + Math.sin(t * 0.85) * 9.5;
    }
  });

  const floors = [0, 1, 2, 3, 4, 5];

  return (
    <group position={[0, -9.0, 0]}>
      {/* Site Plaza Plinth & Entrance Driveway */}
      <mesh position={[0, -0.3, 0]} receiveShadow>
        <boxGeometry args={[22, 0.5, 18]} />
        <meshStandardMaterial
          map={textures.plazaMap}
          bumpMap={textures.plazaBump}
          bumpScale={0.03}
          color="#64748b"
          roughness={0.82}
        />
      </mesh>
      <mesh position={[0, -0.02, 0]} receiveShadow>
        <boxGeometry args={[16.8, 0.18, 12.8]} />
        <meshStandardMaterial
          map={textures.sandstoneMap}
          color="#dfd1bc"
          roughness={0.7}
        />
      </mesh>

      {/* Stepped Real-Life Architectural Building Floors */}
      {floors.map((fl) => {
        const upper = fl >= 2;
        const w = upper ? 11.4 : 15.0;
        const d = upper ? 8.4 : 11.0;
        const h = 3.0;
        const y = fl * h;

        return (
          <group key={`hero-fl-${fl}`} position={[0, y, 0]}>
            {/* Floor Concrete/Stone Slab */}
            <mesh position={[0, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.3, d]} />
              <meshStandardMaterial
                map={textures.sandstoneMap}
                bumpMap={textures.sandstoneBump}
                bumpScale={0.02}
                color="#e2d5c1"
                roughness={0.62}
              />
            </mesh>

            {/* Curtain Wall Glass Envelope */}
            <group position={[0, h * 0.5, 0]}>
              {[-d / 2 + 0.14, d / 2 - 0.14].map((zp, zi) => (
                <mesh key={`h-cw-z-${zi}`} position={[0, 0, zp]}>
                  <boxGeometry args={[w - 0.6, h - 0.32, 0.1]} />
                  <meshPhysicalMaterial
                    map={textures.curtainWallMap}
                    roughnessMap={textures.curtainWallRoughness}
                    color="#7dd3fc"
                    metalness={0.28}
                    roughness={0.16}
                    clearcoat={0.95}
                    transparent
                    opacity={0.72}
                  />
                </mesh>
              ))}
              {[-w / 2 + 0.14, w / 2 - 0.14].map((xp, xi) => (
                <mesh key={`h-cw-x-${xi}`} position={[xp, 0, 0]}>
                  <boxGeometry args={[0.1, h - 0.32, d - 0.6]} />
                  <meshPhysicalMaterial
                    map={textures.curtainWallMap}
                    roughnessMap={textures.curtainWallRoughness}
                    color="#7dd3fc"
                    metalness={0.28}
                    roughness={0.16}
                    clearcoat={0.95}
                    transparent
                    opacity={0.72}
                  />
                </mesh>
              ))}

              {/* Corner Stone Pilasters */}
              {[
                [-w / 2 + 0.24, -d / 2 + 0.24],
                [w / 2 - 0.24, -d / 2 + 0.24],
                [-w / 2 + 0.24, d / 2 - 0.24],
                [w / 2 - 0.24, d / 2 - 0.24],
              ].map(([cx, cz], ci) => (
                <mesh key={`h-pier-${ci}`} position={[cx, 0, cz]} castShadow>
                  <boxGeometry args={[0.62, h - 0.25, 0.62]} />
                  <meshStandardMaterial
                    map={textures.sandstoneMap}
                    color="#e7dac5"
                    roughness={0.62}
                  />
                </mesh>
              ))}
            </group>
          </group>
        );
      })}

      {/* Grand Entrance Canopy */}
      <mesh position={[0, 2.95, 6.5]} castShadow>
        <boxGeometry args={[7.2, 0.3, 2.4]} />
        <meshStandardMaterial map={textures.steelMap} color="#475569" metalness={0.7} roughness={0.3} />
      </mesh>

      {/* Central RCC Core */}
      <mesh position={[0, 9.0, 0]}>
        <boxGeometry args={[3.4, 18.0, 3.4]} />
        <meshStandardMaterial map={textures.concreteMap} color="#64748b" roughness={0.75} />
      </mesh>

      {/* Rooftop Architectural Crown */}
      <group position={[0, 18.2, 0]}>
        <mesh position={[0, 0.8, 0]} castShadow>
          <boxGeometry args={[5.0, 1.6, 4.0]} />
          <meshStandardMaterial map={textures.sandstoneMap} color="#e2d5c1" roughness={0.58} />
        </mesh>
        <mesh position={[0, 2.2, 0]}>
          <cylinderGeometry args={[0.04, 0.14, 1.8, 8]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.25} />
        </mesh>
      </group>

      {/* Active LiDAR Laser Scan Plane */}
      <mesh ref={scanPlaneRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 6, 0]}>
        <planeGeometry args={[18, 14]} />
        <meshBasicMaterial color="#21C8D8" transparent opacity={0.16} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function DeviationMarker({
  position,
  severity,
  label,
}: {
  position: [number, number, number];
  severity: string;
  label: string;
}) {
  const colors = {
    correct: 0x20B981,
    warning: 0xF5B942,
    critical: 0xF05252,
    missing: 0x9CA3AF,
  };
  const color = colors[severity as keyof typeof colors] || 0x9CA3AF;
  const ref = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const elapsed = clock.getElapsedTime();
    ref.current.position.y = Math.sin(elapsed * 2 + position[0]) * 0.15;
    ref.current.rotation.y = elapsed;
    ref.current.scale.setScalar(1 + 0.15 * Math.sin(elapsed * 3));
  });

  return (
    <group position={position}>
      <mesh ref={ref}>
        <octahedronGeometry args={[0.48, 0]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.92}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <Html
        position={[0, 1.15, 0]}
        center
        style={{
          pointerEvents: 'none',
          fontSize: '11px',
          fontWeight: 600,
          color: '#' + color.toString(16).padStart(6, '0'),
          textShadow: '0 0 8px currentColor',
          fontFamily: 'JetBrains Mono, monospace',
          whiteSpace: 'nowrap',
        }}
      >
        {label}
      </Html>
    </group>
  );
}

function DeviationMarkers() {
  const markers: Array<{ pos: [number, number, number]; severity: string; label: string }> = [
    { pos: [6.2, -5.0, 4.6], severity: 'critical', label: '+42mm' },
    { pos: [-5.8, -1.8, 5.2], severity: 'warning', label: '+18mm' },
    { pos: [5.9, 3.2, -4.4], severity: 'critical', label: '+35mm' },
    { pos: [-5.9, 5.8, 4.4], severity: 'warning', label: '+22mm' },
    { pos: [2.2, 8.6, 4.4], severity: 'correct', label: 'OK' },
  ];

  return (
    <group>
      {markers.map((m, i) => (
        <DeviationMarker key={i} position={m.pos} severity={m.severity} label={m.label} />
      ))}
    </group>
  );
}

function GridFloor() {
  return (
    <group position={[0, -9.5, 0]}>
      <gridHelper args={[80, 40, 0x21C8D8, 0x162338]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <shadowMaterial opacity={0.2} />
      </mesh>
    </group>
  );
}

function HeroSceneCanvas() {
  return (
    <Canvas
      shadows
      camera={{ position: [24, 12, 26], fov: 42 }}
      style={{ width: '100%', height: '100%', display: 'block' }}
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: false }}
      onCreated={({ gl }) => {
        gl.setClearColor(0x090D16, 1);
      }}
    >
      <color attach="background" args={['#090D16']} />
      <fog attach="fog" args={['#090D16', 35, 100]} />

      <ArchitecturalEnvironment intensity={0.95} />

      <GridFloor />
      <ArchitecturalHeroTower />
      <ArchitecturalPointCloud count={1800} />
      <DeviationMarkers />

      <ContactShadows
        position={[0, -9.45, 0]}
        opacity={0.28}
        scale={36}
        blur={2}
        far={20}
        color="#21C8D8"
      />

      <OrbitControls
        enablePan={false}
        enableZoom={true}
        minDistance={16}
        maxDistance={68}
        minPolarAngle={0.3}
        maxPolarAngle={Math.PI / 2 - 0.1}
        autoRotate
        autoRotateSpeed={0.38}
        enableDamping
        dampingFactor={0.05}
      />
    </Canvas>
  );
}

export default function HeroScene3D() {
  return (
    <div className="dark-viewport relative w-full h-[460px] lg:h-[500px] rounded-3xl overflow-hidden bg-bg-primary">
      <div className="absolute inset-0 bg-gradient-to-br from-bg-primary via-bg-navy to-bg-secondary" />
      <div className="absolute inset-0 blueprint-grid opacity-30" />
      <SceneErrorBoundary
        fallback={
          <div className="relative z-10 w-full h-full flex items-center justify-center p-6 text-center text-xs text-text-muted">
            Interactive 3D Digital Twin Preview (WebGL unavailable)
          </div>
        }
      >
        <HeroSceneCanvas />
      </SceneErrorBoundary>
      <div className="absolute inset-0 bg-gradient-to-t from-bg-primary/70 via-transparent to-transparent pointer-events-none" />
      <div className="absolute bottom-0 left-0 right-0 h-20 bg-gradient-to-t from-bg-primary to-transparent pointer-events-none" />
    </div>
  );
}
