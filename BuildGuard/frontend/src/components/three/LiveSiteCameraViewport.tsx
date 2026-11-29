import React, { useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid } from '@react-three/drei';
import * as THREE from 'three';
import ArchitecturalEnvironment from './ArchitecturalEnvironment';
import BuildingModel from './BuildingModel';
import TowerCrane from './TowerCrane';

interface LiveSiteCameraViewportProps {
  activeCam: number;
  windSpeedKmh?: number;
  isLandmark?: boolean;
  numFloors?: number;
}

const CAMERA_PRESETS: Record<
  number,
  { pos: [number, number, number]; target: [number, number, number]; sway: number }
> = {
  1: { pos: [14, 16, 11], target: [2, 5, -2], sway: 0.6 },
  2: { pos: [9.5, 6.8, 10.5], target: [0, 3.2, 0], sway: 0.25 },
  3: { pos: [-7.5, -1.6, 15.5], target: [0, -1.2, 4.5], sway: 0.3 },
  4: { pos: [19, 10, 19], target: [0, 2, 0], sway: 1.0 },
};

const SiteCameraRig: React.FC<{ activeCam: number }> = ({ activeCam }) => {
  const { camera } = useThree();
  const targetVec = useRef(new THREE.Vector3(0, 2, 0));
  const desiredPos = useRef(new THREE.Vector3(14, 16, 11));

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const preset = CAMERA_PRESETS[activeCam] || CAMERA_PRESETS[1];

    if (activeCam === 4) {
      const radius = 21;
      desiredPos.current.set(
        Math.cos(t * 0.22) * radius,
        9.5 + Math.sin(t * 0.45) * 2.0,
        Math.sin(t * 0.22) * radius
      );
    } else {
      desiredPos.current.set(
        preset.pos[0] + Math.sin(t * 0.35) * preset.sway,
        preset.pos[1] + Math.cos(t * 0.25) * (preset.sway * 0.25),
        preset.pos[2]
      );
    }

    camera.position.lerp(desiredPos.current, 0.06);
    targetVec.current.set(...preset.target);
    camera.lookAt(targetVec.current);
  });

  return null;
};

export const LiveSiteCameraViewport: React.FC<LiveSiteCameraViewportProps> = ({
  activeCam,
  windSpeedKmh = 24.8,
  isLandmark = false,
  numFloors,
}) => {
  return (
    <div className="absolute inset-0">
      <Canvas
        shadows
        camera={{ position: [14, 16, 11], fov: 44 }}
        style={{ width: '100%', height: '100%', display: 'block' }}
      >
        <color attach="background" args={['#1d3557']} />
        <fog attach="fog" args={['#1d3557', 32, 88]} />
        <ArchitecturalEnvironment intensity={1.05} />

        <SiteCameraRig activeCam={activeCam} />

        {/* Surrounding Outdoor Construction Site Ground Plane */}
        <mesh position={[0, -5.62, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[120, 120]} />
          <meshStandardMaterial color="#1f2937" roughness={0.92} />
        </mesh>

        <BuildingModel mode="bim" isLandmark={isLandmark} numFloors={numFloors} />
        <TowerCrane
          position={[isLandmark ? 15 : 12, -5, -8]}
          windSpeedKmh={windSpeedKmh}
          showExclusionZone={activeCam === 1 || activeCam === 4}
        />

        <Grid
          renderOrder={-1}
          position={[0, -5.56, 0]}
          infiniteGrid
          cellSize={2}
          sectionSize={10}
          cellColor="#334155"
          sectionColor="#475569"
          fadeDistance={65}
        />
      </Canvas>
    </div>
  );
};

export default LiveSiteCameraViewport;
