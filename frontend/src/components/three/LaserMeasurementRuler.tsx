import React, { useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';

interface LaserMeasurementRulerProps {
  pointA: [number, number, number] | null;
  pointB: [number, number, number] | null;
  onClear?: () => void;
}

export const LaserMeasurementRuler: React.FC<LaserMeasurementRulerProps> = ({
  pointA,
  pointB,
  onClear,
}) => {
  const lineData = useMemo(() => {
    if (!pointA || !pointB) return null;

    const pA = new THREE.Vector3(...pointA);
    const pB = new THREE.Vector3(...pointB);

    const distance = pA.distanceTo(pB);
    const midPoint = new THREE.Vector3().addVectors(pA, pB).multiplyScalar(0.5);

    const dx = Math.abs(pB.x - pA.x);
    const dy = Math.abs(pB.y - pA.y);
    const dz = Math.abs(pB.z - pA.z);

    const points = new Float32Array([
      pA.x, pA.y, pA.z,
      pB.x, pB.y, pB.z,
    ]);

    return {
      distance,
      midPoint: [midPoint.x, midPoint.y + 0.35, midPoint.z] as [number, number, number],
      dx,
      dy,
      dz,
      points,
    };
  }, [pointA, pointB]);

  if (!pointA) return null;

  return (
    <group>
      {/* Anchor Pin A */}
      <group position={pointA}>
        <mesh>
          <sphereGeometry args={[0.18, 16, 16]} />
          <meshBasicMaterial color="#22D3EE" />
        </mesh>
        <mesh>
          <ringGeometry args={[0.22, 0.32, 24]} />
          <meshBasicMaterial color="#22D3EE" side={THREE.DoubleSide} transparent opacity={0.6} />
        </mesh>
        <pointLight color="#22D3EE" intensity={1.5} distance={3} />
      </group>

      {/* Anchor Pin B */}
      {pointB && (
        <group position={pointB}>
          <mesh>
            <sphereGeometry args={[0.18, 16, 16]} />
            <meshBasicMaterial color="#0EA5E9" />
          </mesh>
          <mesh>
            <ringGeometry args={[0.22, 0.32, 24]} />
            <meshBasicMaterial color="#0EA5E9" side={THREE.DoubleSide} transparent opacity={0.6} />
          </mesh>
          <pointLight color="#0EA5E9" intensity={1.5} distance={3} />
        </group>
      )}

      {/* Glowing Neon Laser Dimension Line */}
      {lineData && (
        <>
          <line>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                args={[lineData.points, 3]}
              />
            </bufferGeometry>
            <lineBasicMaterial color="#22D3EE" linewidth={3} />
          </line>

          {/* Floating 3D Engineering Dimension HUD */}
          <Html position={lineData.midPoint} center distanceFactor={14}>
            <div className="bg-[#0B1220]/95 backdrop-blur-md border border-[#22D3EE]/50 rounded-xl px-3.5 py-2 shadow-2xl text-white select-none whitespace-nowrap pointer-events-auto">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2 h-2 rounded-full bg-[#22D3EE] animate-pulse" />
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#22D3EE] font-bold">
                  Laser Caliper Distance
                </span>
                {onClear && (
                  <button
                    onClick={onClear}
                    className="ml-2 text-slate-400 hover:text-white text-[10px] px-1 rounded hover:bg-white/10"
                    title="Clear Measurement"
                  >
                    ✕
                  </button>
                )}
              </div>
              <div className="text-base font-display font-bold text-white tracking-tight flex items-baseline gap-1.5">
                <span>{lineData.distance.toFixed(3)} m</span>
                <span className="text-xs text-slate-400 font-mono">
                  ({Math.round(lineData.distance * 1000)} mm)
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-1 pt-1 border-t border-white/10 text-[9px] font-mono text-slate-300">
                <span>ΔX: {lineData.dx.toFixed(2)}m</span>
                <span>ΔY: {lineData.dy.toFixed(2)}m</span>
                <span>ΔZ: {lineData.dz.toFixed(2)}m</span>
              </div>
            </div>
          </Html>
        </>
      )}
    </group>
  );
};

export default LaserMeasurementRuler;
