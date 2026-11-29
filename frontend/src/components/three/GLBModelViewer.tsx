import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface GLBModelViewerProps {
  url: string;
  targetScale?: number;
  baseY?: number;
  onSelectPart?: (partInfo: {
    name: string;
    vertices: number;
    material: string;
    bounds: string;
  }) => void;
}

/**
 * Loads and normalizes a PhysAg3D / Open3D / BIM .glb or .gltf asset into
 * BuildGuard's real-world WebGL stage with PBR shadow casting & part picking.
 */
export const GLBModelViewer: React.FC<GLBModelViewerProps> = ({
  url,
  targetScale = 12,
  baseY = -5,
  onSelectPart,
}) => {
  const [sceneGroup, setSceneGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();

    loader.load(
      url,
      (gltf) => {
        if (cancelled) return;
        const root = gltf.scene.clone(true);

        // Enable real PBR shadows on every mesh in the GLB
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });

        // Normalize bounding box to center X/Z and rest bottom cleanly on baseY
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

        setSceneGroup(root);
      },
      undefined,
      (err) => {
        console.error('GLTF/GLB load failed:', err);
        if (!cancelled) setSceneGroup(null);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [url, targetScale, baseY]);

  if (!sceneGroup) return null;

  return (
    <primitive
      object={sceneGroup}
      onClick={(e: any) => {
        e.stopPropagation();
        if (!onSelectPart) return;
        const mesh = e.object as THREE.Mesh;
        const geo = mesh.geometry as THREE.BufferGeometry | undefined;
        const posCount = geo?.attributes?.position?.count ?? 0;
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const matName = (mat as any)?.name || (mat as any)?.type || 'PBR Surface Material';
        const bbox = geo ? new THREE.Box3().setFromObject(mesh) : null;
        const sz = new THREE.Vector3();
        bbox?.getSize(sz);
        onSelectPart({
          name: mesh.name || 'GLB_Part_Mesh',
          vertices: posCount,
          material: matName,
          bounds: `${sz.x.toFixed(2)}m × ${sz.y.toFixed(2)}m × ${sz.z.toFixed(2)}m`,
        });
      }}
    />
  );
};

export default GLBModelViewer;
