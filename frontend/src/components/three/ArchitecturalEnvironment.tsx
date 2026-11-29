import React from 'react';
import { Environment, Lightformer } from '@react-three/drei';

interface ArchitecturalEnvironmentProps {
  /** Use bright architectural daylight reflection & warm sun key light */
  intensity?: number;
}

/**
 * 100% local GPU-rendered procedural Sky/Sun IBL environment using Lightformers.
 * Avoids remote CDN HDR downloads while delivering realistic PBR reflections on
 * curtain-wall glass, brushed steel mullions, and concrete slabs.
 */
export const ArchitecturalEnvironment: React.FC<ArchitecturalEnvironmentProps> = ({
  intensity = 0.85,
}) => {
  return (
    <>
      <ambientLight intensity={0.42} color="#dceeff" />
      <hemisphereLight args={['#a5d8ff', '#162236', 0.55]} />
      <directionalLight
        position={[24, 34, 22]}
        intensity={1.65}
        color="#fff6e6"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={2}
        shadow-camera-far={95}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={28}
        shadow-camera-bottom={-22}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-18, 16, -16]} intensity={0.55} color="#7dd3fc" />

      <Environment resolution={256} frames={1} environmentIntensity={intensity}>
        {/* Sky zenith dome panel */}
        <Lightformer
          form="rect"
          intensity={1.8}
          color="#bae6fd"
          scale={[40, 40, 1]}
          position={[0, 18, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        {/* Warm sun key reflection strip */}
        <Lightformer
          form="circle"
          intensity={3.5}
          color="#fff1d6"
          scale={[10, 10, 1]}
          position={[18, 14, 16]}
          target={[0, 0, 0]}
        />
        {/* Cool architectural horizon bounce */}
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#38bdf8"
          scale={[32, 8, 1]}
          position={[-20, 4, 0]}
          rotation={[0, Math.PI / 2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={0.95}
          color="#94a3b8"
          scale={[32, 8, 1]}
          position={[20, 4, -8]}
          rotation={[0, -Math.PI / 2, 0]}
        />
        {/* Ground bounce */}
        <Lightformer
          form="rect"
          intensity={0.5}
          color="#1e293b"
          scale={[40, 40, 1]}
          position={[0, -10, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>
    </>
  );
};

export default ArchitecturalEnvironment;
