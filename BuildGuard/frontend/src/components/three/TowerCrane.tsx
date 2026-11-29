import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface TowerCraneProps {
  position?: [number, number, number];
  windSpeedKmh?: number;
  showExclusionZone?: boolean;
}

export const TowerCrane: React.FC<TowerCraneProps> = ({
  position = [12, -5, -8],
  windSpeedKmh = 24.5,
  showExclusionZone = true,
}) => {
  const slewingJibRef = useRef<THREE.Group>(null);
  const trolleyRef = useRef<THREE.Group>(null);
  const strobeRef = useRef<THREE.PointLight>(null);

  const isCriticalWind = windSpeedKmh > 54.0;
  const isCautionWind = windSpeedKmh > 35.0 && !isCriticalWind;

  const envelopeColor = isCriticalWind
    ? '#EF4444'
    : isCautionWind
    ? '#FACC15'
    : '#22C55E';

  const mastBays = useMemo(() => Array.from({ length: 10 }, (_, i) => i * 2.0 + 1.5), []);
  const jibBays = useMemo(() => Array.from({ length: 8 }, (_, i) => i * 2.0 - 7.0), []);

  useFrame((state, delta) => {
    if (slewingJibRef.current) {
      if (isCriticalWind) {
        slewingJibRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 0.8) * 0.45 + 0.6;
      } else {
        slewingJibRef.current.rotation.y += delta * 0.08;
      }
    }

    if (trolleyRef.current && !isCriticalWind) {
      trolleyRef.current.position.x = 8 + Math.sin(state.clock.elapsedTime * 0.4) * 4.5;
    }

    if (strobeRef.current) {
      strobeRef.current.intensity = Math.sin(state.clock.elapsedTime * 6.0) > 0.2 ? 2.5 : 0.2;
    }
  });

  return (
    <group position={position}>
      {/* Heavy Ballast Foundation Concrete Pad & Anchor Bolts */}
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.4, 0.7, 3.4]} />
        <meshStandardMaterial color="#475569" roughness={0.78} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.82, 0]} castShadow>
        <boxGeometry args={[1.6, 0.28, 1.6]} />
        <meshStandardMaterial color="#334155" roughness={0.55} metalness={0.4} />
      </mesh>

      {/* 4 Main Vertical Corner Steel Mast Chords */}
      {[
        [-0.55, -0.55],
        [0.55, -0.55],
        [-0.55, 0.55],
        [0.55, 0.55],
      ].map(([cx, cz], idx) => (
        <mesh key={`mast-chord-${idx}`} position={[cx, 11.0, cz]} castShadow>
          <boxGeometry args={[0.14, 21.0, 0.14]} />
          <meshStandardMaterial color="#eab308" metalness={0.55} roughness={0.35} />
        </mesh>
      ))}

      {/* Steel Lattice Mast Horizontal & Diagonal Bracing */}
      {mastBays.map((yBay, i) => (
        <group key={`mast-bay-${i}`} position={[0, yBay, 0]}>
          <mesh position={[0, 0.9, 0]}>
            <boxGeometry args={[1.22, 0.09, 1.22]} />
            <meshStandardMaterial color="#ca8a04" metalness={0.5} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.55]} rotation={[0, 0, Math.PI / 4]}>
            <boxGeometry args={[0.07, 1.8, 0.07]} />
            <meshStandardMaterial color="#eab308" metalness={0.5} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0, -0.55]} rotation={[0, 0, -Math.PI / 4]}>
            <boxGeometry args={[0.07, 1.8, 0.07]} />
            <meshStandardMaterial color="#eab308" metalness={0.5} roughness={0.4} />
          </mesh>
        </group>
      ))}

      {/* Slewing Mechanism & Revolving Upper Assembly */}
      <group position={[0, 21.5, 0]} ref={slewingJibRef}>
        {/* Slewing Ring Gear Deck */}
        <mesh position={[0, 0, 0]} castShadow>
          <cylinderGeometry args={[1.45, 1.45, 0.65, 24]} />
          <meshStandardMaterial color="#1e293b" metalness={0.82} roughness={0.28} />
        </mesh>

        {/* Panoramic Glazed Operator Cabin */}
        <group position={[1.05, 0.9, 0.95]}>
          <mesh castShadow>
            <boxGeometry args={[1.25, 1.45, 1.15]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.4} roughness={0.35} />
          </mesh>
          <mesh position={[0.25, 0.1, 0]}>
            <boxGeometry args={[0.85, 0.95, 1.18]} />
            <meshPhysicalMaterial
              color="#38bdf8"
              metalness={0.2}
              roughness={0.1}
              clearcoat={1}
              transparent
              opacity={0.78}
            />
          </mesh>
        </group>

        {/* Tower Apex Cat-Head A-Frame Peak */}
        <mesh position={[0, 2.5, 0]} castShadow>
          <coneGeometry args={[1.05, 4.6, 4]} />
          <meshStandardMaterial color="#eab308" metalness={0.6} roughness={0.35} wireframe />
        </mesh>

        {/* Aircraft Warning Red Strobe Beacon */}
        <pointLight ref={strobeRef} position={[0, 4.85, 0]} color="#EF4444" distance={12} />
        <mesh position={[0, 4.85, 0]}>
          <sphereGeometry args={[0.22, 12, 12]} />
          <meshBasicMaterial color="#EF4444" />
        </mesh>

        {/* Counter-Jib (Extends backward along -X) */}
        <group position={[-5.2, 0.4, 0]}>
          <mesh castShadow>
            <boxGeometry args={[8.8, 0.55, 0.9]} />
            <meshStandardMaterial color="#ca8a04" metalness={0.55} roughness={0.38} />
          </mesh>
          {/* Tiered Precast Concrete Counterweight Ballast Slabs */}
          {[-3.6, -2.9, -2.2].map((bx, idx) => (
            <mesh key={`cw-slab-${idx}`} position={[bx, -0.5, 0]} castShadow>
              <boxGeometry args={[0.55, 1.5, 1.35]} />
              <meshStandardMaterial color="#64748b" roughness={0.85} />
            </mesh>
          ))}
        </group>

        {/* Main Working Truss Jib (Extends forward along +X) */}
        <group position={[9.0, 0.45, 0]}>
          {/* Top & Bottom Jib Chords */}
          <mesh position={[0, 0.32, 0]} castShadow>
            <boxGeometry args={[17.2, 0.14, 0.85]} />
            <meshStandardMaterial color="#eab308" metalness={0.6} roughness={0.35} />
          </mesh>
          <mesh position={[0, -0.28, 0]} castShadow>
            <boxGeometry args={[17.2, 0.14, 0.85]} />
            <meshStandardMaterial color="#eab308" metalness={0.6} roughness={0.35} />
          </mesh>
          {jibBays.map((jx, idx) => (
            <mesh key={`jib-strut-${idx}`} position={[jx, 0.02, 0]} rotation={[0, 0, idx % 2 === 0 ? 0.55 : -0.55]}>
              <boxGeometry args={[0.09, 0.8, 0.72]} />
              <meshStandardMaterial color="#eab308" metalness={0.55} roughness={0.35} />
            </mesh>
          ))}

          {/* Tie Tension Stay Cables to Cat-Head */}
          <line>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                args={[new Float32Array([-9, 4.3, 0, 5.5, 0.35, 0]), 3]}
              />
            </bufferGeometry>
            <lineBasicMaterial color="#cbd5e1" />
          </line>
        </group>

        {/* Mobile Hoisting Trolley + Double Wire Rope + Hook Block */}
        <group ref={trolleyRef} position={[9, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[1.05, 0.42, 0.95]} />
            <meshStandardMaterial color="#ef4444" metalness={0.5} roughness={0.35} />
          </mesh>
          {[-0.14, 0.14].map((rx, idx) => (
            <line key={`cable-${idx}`}>
              <bufferGeometry>
                <bufferAttribute
                  attach="attributes-position"
                  args={[new Float32Array([rx, 0, 0, rx, -10.0, 0]), 3]}
                />
              </bufferGeometry>
              <lineBasicMaterial color="#e2e8f0" />
            </line>
          ))}
          <mesh position={[0, -10.0, 0]} castShadow>
            <boxGeometry args={[0.56, 0.75, 0.44]} />
            <meshStandardMaterial color="#eab308" metalness={0.75} roughness={0.28} />
          </mesh>
        </group>
      </group>

      {/* Dynamic 360° Safety Exclusion Envelope Cylinder */}
      {showExclusionZone && (
        <group position={[0, 10.5, 0]}>
          <mesh>
            <cylinderGeometry args={[17.5, 17.5, 21.0, 32, 1, true]} />
            <meshBasicMaterial
              color={envelopeColor}
              transparent
              opacity={isCriticalWind ? 0.25 : isCautionWind ? 0.16 : 0.06}
              side={THREE.DoubleSide}
              wireframe
            />
          </mesh>
          <mesh position={[0, -10.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[17.2, 17.6, 48]} />
            <meshBasicMaterial color={envelopeColor} transparent opacity={0.62} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}
    </group>
  );
};

export default TowerCrane;
