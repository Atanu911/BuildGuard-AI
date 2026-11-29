import React, { useMemo } from 'react';
import * as THREE from 'three';
import { INSPECTION_STATUS_SPECS } from '@/lib/statusColors';

interface PointCloudViewProps {
  pointCount?: number;
  mode?: 'bim' | 'scan' | 'overlay' | 'heatmap' | 'wireframe';
  isLandmark?: boolean;
  isSkyline?: boolean;
  customPoints?: number[][];
  customColors?: number[][];
}

export const PointCloudView: React.FC<PointCloudViewProps> = ({
  pointCount = 24000,
  mode = 'overlay',
  isLandmark = false,
  isSkyline = false,
  customPoints,
  customColors,
}) => {
  const [positions, colors] = useMemo(() => {
    if (customPoints && customPoints.length > 0) {
      const n = customPoints.length;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = customPoints[i][0] ?? 0;
        pos[i * 3 + 1] = customPoints[i][1] ?? 0;
        pos[i * 3 + 2] = customPoints[i][2] ?? 0;
        if (customColors && customColors[i]) {
          col[i * 3] = customColors[i][0] ?? 0.13;
          col[i * 3 + 1] = customColors[i][1] ?? 0.83;
          col[i * 3 + 2] = customColors[i][2] ?? 0.93;
        } else {
          col[i * 3] = 0.13;
          col[i * 3 + 1] = 0.83;
          col[i * 3 + 2] = 0.93;
        }
      }
      return [pos, col];
    }

    const pos = new Float32Array(pointCount * 3);
    const col = new Float32Array(pointCount * 3);

    const cCyan = new THREE.Color('#22D3EE');
    const cStone = new THREE.Color('#E2E8F0');
    const cGlass = new THREE.Color('#38BDF8');
    const cCritical = new THREE.Color(INSPECTION_STATUS_SPECS.critical.hex);
    const cWarning = new THREE.Color(INSPECTION_STATUS_SPECS.warning.hex);
    const cCorrect = new THREE.Color(INSPECTION_STATUS_SPECS.correct.hex);

    let seed = isLandmark ? 1337 : 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const floors = isLandmark ? 5 : isSkyline ? 12 : 4;
    const floorH = isSkyline ? 1.72 : 3.5;
    const baseY = isSkyline ? -7.5 : -5.0;

    for (let i = 0; i < pointCount; i++) {
      const u = rand();
      let x = 0;
      let y = 0;
      let z = 0;
      let kind: 'facade' | 'slab' | 'col' | 'core' | 'plaza' = 'facade';

      const dimsForFloor = (fl: number) => {
        if (isLandmark) {
          return fl >= 2 ? [12.8, 9.6] : [16.0, 12.0];
        }
        if (isSkyline) {
          if (fl < 2) return [10.6, 8.6];
          if (fl >= floors - 2) return [5.8, 4.6];
          return [7.0, 5.6];
        }
        return [16.0, 12.0];
      };

      if (u < 0.1) {
        // Architectural site plaza & entrance steps
        x = (rand() - 0.5) * (isSkyline ? 16 : 20);
        z = (rand() - 0.5) * (isSkyline ? 13 : 15);
        y = baseY - 0.2 + (rand() - 0.5) * 0.06;
        kind = 'plaza';
      } else if (u < 0.26) {
        // Concrete floor slab & spandrel edge beams
        const fl = Math.floor(rand() * (floors + 1));
        const [w, d] = dimsForFloor(fl);
        if (rand() > 0.45) {
          if (rand() > 0.5) {
            x = (rand() > 0.5 ? w / 2 : -w / 2) + (rand() - 0.5) * 0.1;
            z = (rand() - 0.5) * d;
          } else {
            z = (rand() > 0.5 ? d / 2 : -d / 2) + (rand() - 0.5) * 0.1;
            x = (rand() - 0.5) * w;
          }
        } else {
          x = (rand() - 0.5) * w;
          z = (rand() - 0.5) * d;
        }
        y = fl * floorH + baseY + (rand() - 0.5) * 0.09;
        kind = 'slab';
      } else if (u < 0.44) {
        // Tuscan colonnade / structural columns
        const fl = Math.floor(rand() * floors);
        const upper = isLandmark && fl >= 2;
        const xs = isSkyline ? [-2.7, 0, 2.7] : upper ? [-2, 2] : [-6, -2, 2, 6];
        const zs = isSkyline ? [-2.2, 2.2] : upper ? [0] : [-4, 0, 4];
        const cx = xs[Math.floor(rand() * xs.length)];
        const cz = zs[Math.floor(rand() * zs.length)];
        const ang = rand() * Math.PI * 2;
        const r = isLandmark && fl === 0 ? 0.35 : isSkyline ? 0.18 : 0.25;
        x = cx + Math.cos(ang) * r + (rand() - 0.5) * 0.03;
        z = cz + Math.sin(ang) * r + (rand() - 0.5) * 0.03;
        y = fl * floorH + rand() * floorH + baseY;
        kind = 'col';
      } else if (u < 0.56) {
        // Central Seismic RCC Shear Core
        const wx = rand() > 0.5 ? (isSkyline ? -1.1 : -1.55) : (isSkyline ? 1.1 : 1.55);
        x = wx + (rand() - 0.5) * 0.42;
        z = (rand() - 0.5) * (isSkyline ? 2.8 : 4.2);
        y = rand() * (floors * floorH) + baseY;
        kind = 'core';
      } else {
        // Stepped Architectural Facade Curtain Wall + Vertical Mullions + Rooftop Crown
        const fl = Math.floor(rand() * floors);
        const [w, d] = dimsForFloor(fl);
        const side = Math.floor(rand() * 4);
        const mullionSnap = rand() > 0.65;

        if (side === 0 || side === 1) {
          x = (rand() - 0.5) * w;
          if (mullionSnap) x = Math.round(x / 3.2) * 3.2 + (rand() - 0.5) * 0.08;
          z = (side === 0 ? d / 2 : -d / 2) + (rand() - 0.5) * 0.08;
        } else {
          z = (rand() - 0.5) * d;
          if (mullionSnap) z = Math.round(z / 3.2) * 3.2 + (rand() - 0.5) * 0.08;
          x = (side === 2 ? w / 2 : -w / 2) + (rand() - 0.5) * 0.08;
        }
        y = fl * floorH + rand() * floorH + baseY;
        kind = 'facade';
      }

      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;

      const hotspotA = isLandmark
        ? Math.sqrt((x - 6.1) ** 2 + (y - -3.2) ** 2 + (z - 4.0) ** 2)
        : Math.sqrt((x - 2.15) ** 2 + (y - 0.25) ** 2 + z ** 2);
      const hotspotB = isLandmark
        ? Math.sqrt(x ** 2 + (y - 1.5) ** 2 + z ** 2)
        : Math.sqrt(x ** 2 + (y - 5.5) ** 2 + (z - 2.0) ** 2);

      if (hotspotA < 1.8) {
        col[i * 3] = cCritical.r;
        col[i * 3 + 1] = cCritical.g;
        col[i * 3 + 2] = cCritical.b;
      } else if (hotspotA < 3.2 || hotspotB < 2.0) {
        col[i * 3] = cWarning.r;
        col[i * 3 + 1] = cWarning.g;
        col[i * 3 + 2] = cWarning.b;
      } else if (mode === 'heatmap') {
        col[i * 3] = cCorrect.r;
        col[i * 3 + 1] = cCorrect.g;
        col[i * 3 + 2] = cCorrect.b;
      } else if (kind === 'facade') {
        const lerpC = cGlass.clone().lerp(cCyan, rand());
        col[i * 3] = lerpC.r;
        col[i * 3 + 1] = lerpC.g;
        col[i * 3 + 2] = lerpC.b;
      } else if (kind === 'slab' || kind === 'col') {
        const lerpC = cStone.clone().lerp(cCyan, 0.35);
        col[i * 3] = lerpC.r;
        col[i * 3 + 1] = lerpC.g;
        col[i * 3 + 2] = lerpC.b;
      } else {
        col[i * 3] = 0.42;
        col[i * 3 + 1] = 0.54;
        col[i * 3 + 2] = 0.68;
      }
    }

    return [pos, col];
  }, [pointCount, mode, isLandmark, isSkyline, customPoints, customColors]);

  if (mode === 'bim') {
    return null;
  }

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={customPoints?.length ? 0.15 : 0.07}
        vertexColors
        transparent
        opacity={mode === 'scan' ? 0.94 : 0.72}
        sizeAttenuation
      />
    </points>
  );
};

export default PointCloudView;
