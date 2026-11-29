import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import ArchitecturalEnvironment from './ArchitecturalEnvironment';
import BuildingModel from './BuildingModel';
import PointCloudView from './PointCloudView';

interface HeroSceneProps {
  mode?: 'overlay' | 'heatmap' | 'wireframe';
}

const LaserScanSweep: React.FC = () => {
  const scanPlaneRef = useRef<THREE.Mesh>(null);
  const scanRingRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (scanPlaneRef.current) {
      scanPlaneRef.current.position.y = 2.0 + Math.sin(t * 1.05) * 6.5;
    }
    if (scanRingRef.current) {
      const s = 1 + Math.sin(t * 3.5) * 0.16;
      scanRingRef.current.scale.set(s, s, s);
    }
  });

  return (
    <group>
      <mesh ref={scanRingRef} position={[2.16, 0.25, 0]}>
        <sphereGeometry args={[0.72, 16, 16]} />
        <meshBasicMaterial color="#EF4444" wireframe transparent opacity={0.55} />
      </mesh>
      <mesh ref={scanPlaneRef} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[18, 14]} />
        <meshBasicMaterial color="#22D3EE" transparent opacity={0.14} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

export const HeroScene: React.FC<HeroSceneProps> = ({ mode = 'overlay' }) => {
  const demoDeviations = useMemo(
    () => [
      {
        id: 'COL-L2-B4',
        type: 'column',
        severity: 'critical',
        floor_number: 2,
        planned_pos: [2, 3.5, 0],
        actual_pos: [2.04, 3.5, 0],
        deviation: 40.6,
        status: 'pending',
      },
    ],
    []
  );

  return (
    <div className="dark-viewport w-full h-[360px] sm:h-[420px] rounded-2xl overflow-hidden bg-[#070B14] border border-white/10">
      <Canvas shadows camera={{ position: [18, 12, 20], fov: 40 }}>
        <color attach="background" args={['#070B14']} />
        <ArchitecturalEnvironment intensity={0.9} />
        <BuildingModel mode={mode} deviations={demoDeviations} />
        {mode !== 'wireframe' && <PointCloudView mode={mode} pointCount={3500} />}
        <LaserScanSweep />
        <OrbitControls enableZoom={false} enablePan={false} autoRotate autoRotateSpeed={0.7} />
      </Canvas>
    </div>
  );
};

export default HeroScene;
