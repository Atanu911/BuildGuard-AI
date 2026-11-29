import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import type { DeviationItem } from './BuildingModel';
import { INSPECTION_STATUS_SPECS } from '@/lib/statusColors';

interface STLModelViewerProps {
  url: string;
  modelName?: string;
  mode?: 'overlay' | 'heatmap' | 'bim' | 'scan' | 'wireframe';
  targetScale?: number;
  baseY?: number;
  deviations?: DeviationItem[];
  disableSelection?: boolean;
  onSelectPart?: (partInfo: {
    name: string;
    vertices: number;
    material: string;
    bounds: string;
  }) => void;
  onSelectDeviation?: (comp: DeviationItem) => void;
}

/**
 * Loads, orients (CAD Z-up -> Three.js Y-up), and normalizes a binary/ASCII .STL
 * architectural model with Overlay, BIM, Heatmap, Scan-guide & Wireframe modes.
 */
export const STLModelViewer: React.FC<STLModelViewerProps> = ({
  url,
  modelName,
  mode = 'overlay',
  targetScale = 22,
  baseY = -5,
  deviations = [],
  disableSelection = false,
  onSelectPart,
  onSelectDeviation,
}) => {
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  const [rawSize, setRawSize] = useState<THREE.Vector3>(new THREE.Vector3(1, 1, 1));
  const [normBounds, setNormBounds] = useState<{ halfW: number; height: number; halfD: number }>({
    halfW: 8,
    height: 10,
    halfD: 6,
  });
  const [transform, setTransform] = useState<{
    scale: number;
    position: [number, number, number];
  }>({ scale: 1, position: [0, baseY, 0] });

  useEffect(() => {
    let cancelled = false;
    const loader = new STLLoader();

    loader.load(
      url,
      (geo) => {
        if (cancelled) return;
        const g = geo.clone();
        // Convert CAD Z-up to Three.js Y-up
        g.rotateX(-Math.PI / 2);
        g.computeVertexNormals();
        g.computeBoundingBox();

        const box = g.boundingBox;
        if (box) {
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          const maxDim = Math.max(size.x, size.y, size.z) || 1;
          const scale = targetScale / maxDim;

          setRawSize(size);
          setNormBounds({
            halfW: (size.x * scale) * 0.38,
            height: Math.max(size.y * scale, 2),
            halfD: (size.z * scale) * 0.38,
          });
          setTransform({
            scale,
            position: [
              -center.x * scale,
              baseY - box.min.y * scale,
              -center.z * scale,
            ],
          });
        }
        setGeometry(g);
      },
      undefined,
      (err) => {
        console.error('STL load failed:', err);
        if (!cancelled) setGeometry(null);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [url, targetScale, baseY]);

  const deviationMarkers = useMemo(() => {
    if (!deviations.length) return [];
    const maxFloor = Math.max(...deviations.map((d) => d.floor_number || 1), 4);
    return deviations.slice(0, 12).map((d, idx) => {
      const ang = (idx / Math.max(deviations.length, 1)) * Math.PI * 2;
      const flRatio = Math.min(Math.max((d.floor_number || 1) / maxFloor, 0.12), 0.92);
      const x = Math.cos(ang) * normBounds.halfW * 0.72;
      const z = Math.sin(ang) * normBounds.halfD * 0.72;
      const y = baseY + flRatio * normBounds.height;
      const sevKey = (d.severity || 'warning').toLowerCase() as keyof typeof INSPECTION_STATUS_SPECS;
      const spec = INSPECTION_STATUS_SPECS[sevKey] || INSPECTION_STATUS_SPECS.warning;
      return { item: d, pos: [x, y, z] as [number, number, number], hex: spec.hex };
    });
  }, [deviations, normBounds, baseY]);

  if (!geometry) return null;

  const isWireframe = mode === 'wireframe';
  const isBim = mode === 'bim';
  const isHeatmap = mode === 'heatmap';
  const isScan = mode === 'scan';
  const cleanName = (modelName || 'STL_Architectural_Model').replace(/\.[^/.]+$/, '');

  return (
    <group>
      <group position={transform.position} scale={transform.scale}>
        <mesh
          geometry={geometry}
          castShadow={!isScan}
          receiveShadow
          onClick={(e) => {
            if (disableSelection || !onSelectPart) return;
            e.stopPropagation();
            const posCount = geometry.attributes?.position?.count ?? 0;
            onSelectPart({
              name: cleanName,
              vertices: posCount,
              material: isWireframe
                ? 'Ice-Blue Wireframe CAD'
                : isHeatmap
                ? 'Thermal Deviation Mesh Surface'
                : 'Composite Limestone & Structural Steel',
              bounds: `${rawSize.x.toFixed(1)}m × ${rawSize.z.toFixed(1)}m × ${rawSize.y.toFixed(1)}m`,
            });
          }}
        >
          {isWireframe ? (
            <meshBasicMaterial color="#7DD3FC" wireframe transparent opacity={0.78} />
          ) : isScan ? (
            <meshBasicMaterial color="#38BDF8" wireframe transparent opacity={0.14} />
          ) : isBim ? (
            <meshStandardMaterial
              color="#48C7F2"
              roughness={0.45}
              metalness={0.22}
              transparent
              opacity={0.86}
            />
          ) : isHeatmap ? (
            <meshStandardMaterial
              color="#34D399"
              emissive="#065F46"
              emissiveIntensity={0.22}
              roughness={0.5}
              metalness={0.14}
              transparent
              opacity={0.78}
            />
          ) : (
            <meshStandardMaterial
              color="#CBD5E1"
              roughness={0.58}
              metalness={0.16}
            />
          )}
        </mesh>
      </group>

      {!disableSelection && (isHeatmap || mode === 'overlay') &&
        deviationMarkers.map(({ item, pos, hex }) => (
          <mesh
            key={`stl-dev-${item.id}`}
            position={pos}
            onClick={(e) => {
              e.stopPropagation();
              onSelectDeviation?.(item);
            }}
          >
            <sphereGeometry args={[0.42, 16, 16]} />
            <meshStandardMaterial
              color={hex}
              emissive={hex}
              emissiveIntensity={0.65}
              roughness={0.3}
            />
          </mesh>
        ))}
    </group>
  );
};

export default STLModelViewer;
