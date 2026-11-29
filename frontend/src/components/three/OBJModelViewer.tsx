import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import type { DeviationItem } from './BuildingModel';
import { INSPECTION_STATUS_SPECS } from '@/lib/statusColors';

interface OBJModelViewerProps {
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
 * Loads and normalizes a Wavefront .OBJ architectural asset into BuildGuard's WebGL stage.
 */
export const OBJModelViewer: React.FC<OBJModelViewerProps> = ({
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
  const [sceneGroup, setSceneGroup] = useState<THREE.Group | null>(null);
  const [rawSize, setRawSize] = useState<THREE.Vector3>(new THREE.Vector3(1, 1, 1));
  const [normBounds, setNormBounds] = useState<{ halfW: number; height: number; halfD: number }>({
    halfW: 8,
    height: 10,
    halfD: 6,
  });

  useEffect(() => {
    let cancelled = false;
    const loader = new OBJLoader();

    loader.load(
      url,
      (obj) => {
        if (cancelled) return;
        const root = obj.clone(true);

        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = targetScale / maxDim;

        root.scale.setScalar(scale);
        root.position.set(
          -center.x * scale,
          baseY - box.min.y * scale,
          -center.z * scale
        );

        setRawSize(size);
        setNormBounds({
          halfW: size.x * scale * 0.38,
          height: Math.max(size.y * scale, 2),
          halfD: size.z * scale * 0.38,
        });
        setSceneGroup(root);
      },
      undefined,
      (err) => {
        console.error('OBJ load failed:', err);
        if (!cancelled) setSceneGroup(null);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [url, targetScale, baseY]);

  useEffect(() => {
    if (!sceneGroup) return;
    const isWireframe = mode === 'wireframe';
    const isBim = mode === 'bim';
    const isHeatmap = mode === 'heatmap';
    const isScan = mode === 'scan';

    const mat = isWireframe
      ? new THREE.MeshBasicMaterial({ color: '#7DD3FC', wireframe: true, transparent: true, opacity: 0.78 })
      : isScan
      ? new THREE.MeshBasicMaterial({ color: '#38BDF8', wireframe: true, transparent: true, opacity: 0.14 })
      : isBim
      ? new THREE.MeshStandardMaterial({ color: '#48C7F2', roughness: 0.45, metalness: 0.22, transparent: true, opacity: 0.86 })
      : isHeatmap
      ? new THREE.MeshStandardMaterial({ color: '#34D399', emissive: '#065F46', emissiveIntensity: 0.22, roughness: 0.5, metalness: 0.14, transparent: true, opacity: 0.78 })
      : new THREE.MeshStandardMaterial({ color: '#CBD5E1', roughness: 0.58, metalness: 0.16 });

    sceneGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = !isScan;
        mesh.receiveShadow = true;
        mesh.material = mat;
      }
    });
  }, [sceneGroup, mode]);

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

  if (!sceneGroup) return null;

  const cleanName = (modelName || 'OBJ_Architectural_Model').replace(/\.[^/.]+$/, '');

  return (
    <group>
      <primitive
        object={sceneGroup}
        onClick={(e: any) => {
          if (disableSelection || !onSelectPart) return;
          e.stopPropagation();
          const mesh = e.object as THREE.Mesh;
          const geo = mesh.geometry as THREE.BufferGeometry | undefined;
          const posCount = geo?.attributes?.position?.count ?? 0;
          onSelectPart({
            name: mesh.name || cleanName,
            vertices: posCount,
            material: mode === 'wireframe' ? 'Ice-Blue Wireframe CAD' : 'Wavefront OBJ Structural Surface',
            bounds: `${rawSize.x.toFixed(1)}m × ${rawSize.z.toFixed(1)}m × ${rawSize.y.toFixed(1)}m`,
          });
        }}
      />
      {!disableSelection && (mode === 'heatmap' || mode === 'overlay') &&
        deviationMarkers.map(({ item, pos, hex }) => (
          <mesh
            key={`obj-dev-${item.id}`}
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

export default OBJModelViewer;
