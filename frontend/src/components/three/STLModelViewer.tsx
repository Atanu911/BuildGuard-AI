import React, { useEffect, useState } from 'react';
import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

interface STLModelViewerProps {
  url: string;
  mode?: 'overlay' | 'heatmap' | 'bim' | 'scan' | 'wireframe';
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
 * Loads, orients (CAD Z-up -> Three.js Y-up), and normalizes a binary/ASCII .STL
 * architectural model with Light-Blue HUD wireframe & shaded solid modes.
 */
export const STLModelViewer: React.FC<STLModelViewerProps> = ({
  url,
  mode = 'overlay',
  targetScale = 22,
  baseY = -5,
  onSelectPart,
}) => {
  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
  const [rawSize, setRawSize] = useState<THREE.Vector3>(new THREE.Vector3(1, 1, 1));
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

  if (!geometry) return null;

  const isWireframe = mode === 'wireframe';
  const isBim = mode === 'bim';

  return (
    <group position={transform.position} scale={transform.scale}>
      <mesh
        geometry={geometry}
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          if (!onSelectPart) return;
          const posCount = geometry.attributes?.position?.count ?? 0;
          onSelectPart({
            name: 'RB_SP_MD_011_STL_Envelope',
            vertices: posCount,
            material: isWireframe ? 'Ice-Blue Wireframe CAD' : 'Composite Limestone & Structural Steel',
            bounds: `${rawSize.x.toFixed(1)}m × ${rawSize.z.toFixed(1)}m × ${rawSize.y.toFixed(1)}m`,
          });
        }}
      >
        {isWireframe ? (
          <meshBasicMaterial color="#7DD3FC" wireframe transparent opacity={0.78} />
        ) : isBim ? (
          <meshStandardMaterial
            color="#48C7F2"
            roughness={0.45}
            metalness={0.22}
            transparent
            opacity={0.86}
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
  );
};

export default STLModelViewer;
