import React, { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import * as THREE from 'three';
import ArchitecturalEnvironment from './ArchitecturalEnvironment';
import PointCloudView from './PointCloudView';
import GLBModelViewer from './GLBModelViewer';

interface PhotogrammetryPreviewCanvasProps {
  points: number[][];
  colors: number[][];
  triangles?: number[][];
  glbUrl?: string | null;
  emptyLabel?: string;
}

const ReconstructedTriangleMesh: React.FC<{
  points: number[][];
  colors: number[][];
  triangles: number[][];
}> = ({ points, colors, triangles }) => {
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(points.length * 3);
    const col = new Float32Array(points.length * 3);

    for (let i = 0; i < points.length; i++) {
      pos[i * 3] = points[i][0] ?? 0;
      pos[i * 3 + 1] = points[i][1] ?? 0;
      pos[i * 3 + 2] = points[i][2] ?? 0;

      const c = colors[i];
      col[i * 3] = c ? c[0] ?? 0.55 : 0.55;
      col[i * 3 + 1] = c ? c[1] ?? 0.72 : 0.72;
      col[i * 3 + 2] = c ? c[2] ?? 0.85 : 0.85;
    }

    const indices = new Uint32Array(triangles.length * 3);
    for (let t = 0; t < triangles.length; t++) {
      indices[t * 3] = triangles[t][0] ?? 0;
      indices[t * 3 + 1] = triangles[t][1] ?? 0;
      indices[t * 3 + 2] = triangles[t][2] ?? 0;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();
    return geo;
  }, [points, colors, triangles]);

  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial
        vertexColors
        roughness={0.55}
        metalness={0.18}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};

export const PhotogrammetryPreviewCanvas: React.FC<PhotogrammetryPreviewCanvasProps> = ({
  points,
  colors,
  triangles,
  glbUrl,
  emptyLabel = 'Complete a multi-view photogrammetry reconstruction to preview real 3D point geometry.',
}) => {
  const hasMesh = Boolean(triangles && triangles.length > 0 && points && points.length > 0);
  const hasPoints = Boolean(points && points.length > 0);

  if (!hasPoints && !glbUrl) {
    return (
      <div className="h-[340px] rounded-2xl bg-[#0B1220] border border-white/10 flex items-center justify-center p-6 text-center text-xs text-slate-400">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="dark-viewport h-[340px] rounded-2xl bg-[#0B1220] border border-white/10 overflow-hidden relative">
      <div className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded-lg bg-[#0B1220]/85 border border-white/10 text-[11px] font-mono text-accent-cyan">
        {glbUrl
          ? '3D Textured GLB Surface Asset'
          : hasMesh
          ? `3D Surface Triangle Mesh · ${triangles!.length.toLocaleString()} tris`
          : `Reconstructed 3D Point Cloud · ${points.length.toLocaleString()} pts`}
      </div>
      <Canvas shadows camera={{ position: [12, 8, 14], fov: 44 }}>
        <color attach="background" args={['#0B1220']} />
        <ArchitecturalEnvironment intensity={0.9} />

        {glbUrl ? (
          <GLBModelViewer url={glbUrl} targetScale={10} baseY={-3.5} />
        ) : hasMesh ? (
          <ReconstructedTriangleMesh points={points} colors={colors} triangles={triangles!} />
        ) : (
          <PointCloudView mode="scan" customPoints={points} customColors={colors} />
        )}

        <Grid
          renderOrder={-1}
          position={[0, -3.5, 0]}
          infiniteGrid
          cellSize={1}
          sectionSize={5}
          cellColor="#1e293b"
          sectionColor="#334155"
          fadeDistance={35}
        />
        <OrbitControls makeDefault minDistance={2} maxDistance={42} />
      </Canvas>
    </div>
  );
};

export default PhotogrammetryPreviewCanvas;
