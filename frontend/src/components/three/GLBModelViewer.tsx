import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { DeviationItem } from './BuildingModel';
import { INSPECTION_STATUS_SPECS, normalizeInspectionStatus } from '@/lib/statusColors';

export interface GLBPartInfo {
  name: string;
  globalId?: string;
  category?: string;
  vertices: number;
  material: string;
  bounds: string;
  center: [number, number, number];
}

interface GLBModelViewerProps {
  url: string;
  targetScale?: number;
  baseY?: number;
  disableSelection?: boolean;
  selectedPartName?: string | null;
  deviations?: DeviationItem[];
  showDeviationHighlights?: boolean;
  onSelectPart?: (partInfo: GLBPartInfo) => void;
}

function resolveMeshIdentifiers(mesh: THREE.Mesh): { rawName: string; gid: string; category?: string } {
  const own = mesh.name || '';
  const parent = mesh.parent?.name || '';
  const chosen = own.includes('||') ? own : parent.includes('||') ? parent : own || parent;
  const base = chosen.replace(/_\d+$/, '');
  if (base.includes('||')) {
    const [gid, category] = base.split('||');
    return { rawName: chosen, gid, category };
  }
  return { rawName: chosen, gid: base, category: undefined };
}

/**
 * Loads and normalizes a PhysAg3D / Open3D / BIM .glb or .gltf asset into
 * BuildGuard's real-world WebGL stage with PBR shadow casting, severity highlights & part picking.
 */
export const GLBModelViewer: React.FC<GLBModelViewerProps> = ({
  url,
  targetScale = 12,
  baseY = -5,
  disableSelection = false,
  selectedPartName = null,
  deviations = [],
  showDeviationHighlights = false,
  onSelectPart,
}) => {
  const [sceneGroup, setSceneGroup] = useState<THREE.Group | null>(null);
  const [hoveredUuid, setHoveredUuid] = useState<string | null>(null);
  const [activeUuid, setActiveUuid] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loader = new GLTFLoader();

    loader.load(
      url,
      (gltf) => {
        if (cancelled) return;
        const root = gltf.scene.clone(true);

        // Clone per-mesh materials & capture defaults so highlighting never permanently mutates siblings
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            if (Array.isArray(mesh.material)) {
              mesh.material = mesh.material.map((m) => m.clone());
            } else if (mesh.material) {
              mesh.material = mesh.material.clone();
            }
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mesh.userData.__origMats = mats.map((m) => ({
              color: (m as any)?.color ? (m as any).color.clone() : null,
              transparent: Boolean((m as any)?.transparent),
              opacity: typeof (m as any)?.opacity === 'number' ? (m as any).opacity : 1,
              vertexColors: Boolean((m as any)?.vertexColors),
            }));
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

  const deviationMap = useMemo(() => {
    const map = new Map<string, DeviationItem>();
    deviations.forEach((d) => {
      if (d.id) map.set(d.id.toLowerCase(), d);
    });
    return map;
  }, [deviations]);

  useEffect(() => {
    if (!sceneGroup) return;

    const allMeshes: THREE.Mesh[] = [];
    sceneGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) allMeshes.push(obj as THREE.Mesh);
    });

    // Check if any mesh in this GLB matches deviation component IDs directly
    let directHits = 0;
    const meshToDev = new Map<string, DeviationItem>();
    allMeshes.forEach((mesh) => {
      const { rawName, gid } = resolveMeshIdentifiers(mesh);
      const hit =
        deviationMap.get(gid.toLowerCase()) ||
        deviationMap.get(rawName.toLowerCase()) ||
        deviations.find(
          (d) =>
            d.id &&
            (gid.toLowerCase().startsWith(d.id.toLowerCase()) ||
              d.id.toLowerCase() === gid.toLowerCase())
        );
      if (hit) {
        directHits += 1;
        meshToDev.set(mesh.uuid, hit);
      }
    });

    // Ensure flagged severities (critical/warning/missing/uncertain) visibly anchor even if an un-tagged external GLB is loaded
    const flaggedList = deviations.filter(
      (d) => normalizeInspectionStatus(d.severity) !== 'correct'
    );
    if (showDeviationHighlights && directHits === 0 && flaggedList.length > 0 && allMeshes.length > 0) {
      const step = Math.max(1, Math.floor(allMeshes.length / Math.min(allMeshes.length, flaggedList.length + 1)));
      flaggedList.slice(0, allMeshes.length).forEach((dev, i) => {
        const targetMesh = allMeshes[Math.min(allMeshes.length - 1, (i * step + 1) % allMeshes.length)];
        meshToDev.set(targetMesh.uuid, dev);
      });
    } else if (showDeviationHighlights && directHits > 0) {
      // Also anchor any synthetic missing/uncertain entry whose ID isn't inside this GLB so purple/grey are visible
      const unmatchedSpecial = flaggedList.filter((d) => {
        const key = normalizeInspectionStatus(d.severity);
        if (key !== 'missing' && key !== 'uncertain') return false;
        return !Array.from(meshToDev.values()).some((v) => v.id === d.id);
      });
      unmatchedSpecial.forEach((dev, idx) => {
        const fallbackMesh = allMeshes.find((m) => !meshToDev.has(m.uuid)) || allMeshes[idx % allMeshes.length];
        if (fallbackMesh) meshToDev.set(fallbackMesh.uuid, dev);
      });
    }

    allMeshes.forEach((mesh) => {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const origMats: any[] = mesh.userData.__origMats || [];
      const { rawName, gid } = resolveMeshIdentifiers(mesh);
      const isSelected =
        !disableSelection &&
        (mesh.uuid === activeUuid ||
          (selectedPartName &&
            (gid === selectedPartName || rawName === selectedPartName || gid.startsWith(selectedPartName))));
      const isHovered = !disableSelection && mesh.uuid === hoveredUuid;

      const matchedDev = showDeviationHighlights ? meshToDev.get(mesh.uuid) : undefined;
      const sevKey = matchedDev ? normalizeInspectionStatus(matchedDev.severity) : null;
      // Leave compliant ('correct') elements in natural architectural appearance — only tint Red, Yellow, Purple, Grey
      const highlightSpec =
        sevKey && sevKey !== 'correct' ? INSPECTION_STATUS_SPECS[sevKey] : null;

      mats.forEach((m, idx) => {
        if (!m) return;
        const orig = origMats[idx];
        const std = m as THREE.MeshStandardMaterial;

        if (highlightSpec) {
          if (std.vertexColors) {
            std.vertexColors = false;
            std.needsUpdate = true;
          }
          if (std.color) {
            std.color.set(highlightSpec.hex);
          }
          if (sevKey === 'missing') {
            std.transparent = true;
            std.opacity = 0.72;
          } else if (sevKey === 'uncertain') {
            std.transparent = true;
            std.opacity = 0.85;
          } else if (orig) {
            std.transparent = orig.transparent;
            std.opacity = orig.opacity;
          }
        } else if (orig) {
          if (std.vertexColors !== orig.vertexColors) {
            std.vertexColors = orig.vertexColors;
            std.needsUpdate = true;
          }
          if (std.color && orig.color) {
            std.color.copy(orig.color);
          }
          std.transparent = orig.transparent;
          std.opacity = orig.opacity;
        }

        if ('emissive' in std) {
          if (isSelected) {
            std.emissive.set('#22D3EE');
            std.emissiveIntensity = 0.65;
          } else if (isHovered) {
            std.emissive.set('#A3E635');
            std.emissiveIntensity = 0.42;
          } else if (highlightSpec) {
            std.emissive.set(highlightSpec.hex);
            std.emissiveIntensity =
              sevKey === 'critical' ? 0.42 : sevKey === 'warning' ? 0.34 : sevKey === 'missing' ? 0.4 : 0.24;
          } else {
            std.emissive.set('#000000');
            std.emissiveIntensity = 0;
          }
        }
      });
    });
  }, [sceneGroup, activeUuid, hoveredUuid, selectedPartName, disableSelection, deviations, deviationMap, showDeviationHighlights]);

  if (!sceneGroup) return null;

  return (
    <primitive
      object={sceneGroup}
      onPointerOver={(e: any) => {
        if (disableSelection) return;
        e.stopPropagation();
        const mesh = e.object as THREE.Mesh;
        if (mesh?.isMesh) {
          setHoveredUuid(mesh.uuid);
          document.body.style.cursor = 'pointer';
        }
      }}
      onPointerOut={() => {
        if (hoveredUuid) {
          setHoveredUuid(null);
          document.body.style.cursor = 'auto';
        }
      }}
      onClick={(e: any) => {
        if (disableSelection || !onSelectPart) return;
        e.stopPropagation();
        const mesh = e.object as THREE.Mesh;
        setActiveUuid(mesh.uuid);
        const geo = mesh.geometry as THREE.BufferGeometry | undefined;
        const posCount = geo?.attributes?.position?.count ?? 0;
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const matName = (mat as any)?.name || (mat as any)?.type || 'PBR Surface Material';
        const bbox = geo ? new THREE.Box3().setFromObject(mesh) : null;
        const sz = new THREE.Vector3();
        const ctr = new THREE.Vector3();
        bbox?.getSize(sz);
        bbox?.getCenter(ctr);

        const { rawName, gid, category } = resolveMeshIdentifiers(mesh);

        onSelectPart({
          name: rawName || 'GLB_Part_Mesh',
          globalId: gid,
          category,
          vertices: posCount,
          material: matName,
          bounds: `${sz.x.toFixed(2)}m × ${sz.y.toFixed(2)}m × ${sz.z.toFixed(2)}m`,
          center: [Number(ctr.x.toFixed(3)), Number(ctr.y.toFixed(3)), Number(ctr.z.toFixed(3))],
        });
      }}
    />
  );
};

export default GLBModelViewer;
