import React, { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Cpu,
  Layers,
  Download,
  Building,
  Sparkles,
  Grid,
  Compass,
  CheckCircle2,
  Activity,
  ExternalLink,
  Eye,
  GitMerge,
  Shapes,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { open3dAPI, projectsAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';
import PhotogrammetryPreviewCanvas from '@/components/three/PhotogrammetryPreviewCanvas';

type PipelineMode =
  | 'arch_glb'
  | 'planes'
  | 'clusters'
  | 'heatmap'
  | 'poisson'
  | 'visibility'
  | 'bpa'
  | 'multiway';

const SCAN_STATIONS = [
  { label: 'South Tripod [0, -18, 5]', coords: [0, -18, 5] },
  { label: 'East Crane Boom [18, 0, 12]', coords: [18, 0, 12] },
  { label: 'Aerial Drone Zenith [0, 0, 26]', coords: [0, 0, 26] },
];

export const Open3DLabPage: React.FC = () => {
  const { currentProject, activeProjectId, setCurrentProject } = useProjectStore();
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(
    currentProject?.id || activeProjectId || 1
  );

  const [capabilities, setCapabilities] = useState<any>(null);
  const [activePipeline, setActivePipeline] = useState<PipelineMode>('arch_glb');
  const [loading, setLoading] = useState(false);
  const [stationIdx, setStationIdx] = useState(0);

  const [archGlbUrl, setArchGlbUrl] = useState<string | null>(null);
  const [archCloudMeta, setArchCloudMeta] = useState<{ engine: string; pointCount: number; source?: string } | null>(null);
  const [planesResult, setPlanesResult] = useState<any>(null);
  const [clustersResult, setClustersResult] = useState<any>(null);
  const [heatmapResult, setHeatmapResult] = useState<any>(null);
  const [meshResult, setMeshResult] = useState<any>(null);
  const [visibilityResult, setVisibilityResult] = useState<any>(null);
  const [bpaResult, setBpaResult] = useState<any>(null);
  const [multiwayResult, setMultiwayResult] = useState<any>(null);

  useEffect(() => {
    projectsAPI
      .list()
      .then((res) => {
        setProjects(res.data || []);
        if (!currentProject?.id && res.data?.length) {
          setSelectedProjectId(res.data[0].id);
        }
      })
      .catch(() => {});
    open3dAPI.status().then((res) => setCapabilities(res.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (currentProject?.id && currentProject.id !== selectedProjectId) {
      setSelectedProjectId(currentProject.id);
    }
  }, [currentProject?.id]);

  const runPipeline = async (mode: PipelineMode, overrideStationIdx?: number) => {
    setActivePipeline(mode);
    setLoading(true);
    try {
      if (mode === 'arch_glb') {
        const [glbRes, cloudRes] = await Promise.all([
          open3dAPI.architecturalGlb(selectedProjectId),
          open3dAPI.architecturalCloud(selectedProjectId),
        ]);
        if (archGlbUrl) URL.revokeObjectURL(archGlbUrl);
        setArchGlbUrl(URL.createObjectURL(glbRes.data));
        setArchCloudMeta({
          engine: cloudRes.data?.engine || 'Open3D C++ Architectural Twin',
          pointCount: cloudRes.data?.point_count || 6500,
          source: cloudRes.data?.source,
        });
        toast.success('Built real-time Open3D C++ Architectural .GLB Twin!');
      } else if (mode === 'planes') {
        const res = await open3dAPI.segmentPlanes(selectedProjectId, { max_planes: 6 });
        setPlanesResult(res.data);
        toast.success(`Open3D RANSAC extracted ${res.data.planes_detected} planes!`);
      } else if (mode === 'clusters') {
        const res = await open3dAPI.clusterElements(selectedProjectId, { eps: 0.75, min_points: 15 });
        setClustersResult(res.data);
        toast.success(`Open3D DBSCAN isolated ${res.data.clusters_count} structural clusters!`);
      } else if (mode === 'heatmap') {
        const res = await open3dAPI.distanceHeatmap(selectedProjectId);
        setHeatmapResult(res.data);
        toast.success(`Cloud-to-BIM Chamfer: ${res.data.metrics_mm?.chamfer_distance_mm} mm`);
      } else if (mode === 'poisson') {
        const res = await open3dAPI.reconstructMesh(selectedProjectId, { depth: 6 });
        setMeshResult(res.data);
        toast.success(`Poisson Mesh: ${res.data.triangles_count?.toLocaleString()} triangles reconstructed!`);
      } else if (mode === 'visibility') {
        const idx = overrideStationIdx !== undefined ? overrideStationIdx : stationIdx;
        const stCoords = SCAN_STATIONS[idx]?.coords || [0, -18, 5];
        const res = await open3dAPI.visibilityOcclusion(selectedProjectId, { camera_location: stCoords });
        setVisibilityResult(res.data);
        toast.success(`HPR Visibility: ${res.data.visibility_pct}% visible from station`);
      } else if (mode === 'bpa') {
        const res = await open3dAPI.reconstructBpaMesh(selectedProjectId);
        setBpaResult(res.data);
        toast.success(`Ball-Pivoting Mesh: ${res.data.triangles_count?.toLocaleString()} sharp triangles`);
      } else if (mode === 'multiway') {
        const res = await open3dAPI.multiwayStitch(selectedProjectId);
        setMultiwayResult(res.data);
        toast.success(`PoseGraph stitched ${res.data.sector_scans_stitched} sector scans!`);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Open3D pipeline execution failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedProjectId) {
      setPlanesResult(null);
      setClustersResult(null);
      setHeatmapResult(null);
      setMeshResult(null);
      setVisibilityResult(null);
      setBpaResult(null);
      setMultiwayResult(null);
      setArchCloudMeta(null);
      runPipeline('arch_glb');
    }
  }, [selectedProjectId]);

  useEffect(() => {
    return () => {
      if (archGlbUrl) URL.revokeObjectURL(archGlbUrl);
    };
  }, [archGlbUrl]);

  const handleDownloadArchGlb = () => {
    if (!archGlbUrl) return;
    const link = document.createElement('a');
    link.href = archGlbUrl;
    link.download = `buildguard_project_${selectedProjectId}_open3d_twin.glb`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success('Downloaded Open3D Real-Time Architectural .GLB');
  };

  const handleDownloadMesh = async (kind: 'poisson' | 'bpa') => {
    try {
      const res =
        kind === 'poisson'
          ? await open3dAPI.downloadMesh(selectedProjectId)
          : await open3dAPI.downloadBpaMesh(selectedProjectId);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute(
        'download',
        `buildguard_project_${selectedProjectId}_open3d_${kind}_mesh.ply`
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Downloaded Open3D ${kind.toUpperCase()} .PLY Mesh`);
    } catch {
      toast.error(`Run ${kind.toUpperCase()} Mesh Reconstruction first before downloading.`);
    }
  };

  const currentPreview = useMemo(() => {
    let raw: any = null;
    if (activePipeline === 'planes') raw = planesResult?.preview;
    else if (activePipeline === 'clusters') raw = clustersResult?.preview;
    else if (activePipeline === 'heatmap') raw = heatmapResult?.preview;
    else if (activePipeline === 'poisson') raw = meshResult?.preview;
    else if (activePipeline === 'visibility') raw = visibilityResult?.preview;
    else if (activePipeline === 'bpa') raw = bpaResult?.preview;
    else if (activePipeline === 'multiway') raw = multiwayResult?.preview;

    if (!raw?.points?.length) {
      return { points: [], colors: [], triangles: [] };
    }
    const ptsYUp = raw.points.map((p: number[]) => [p[0], (p[2] ?? 0) - 3.5, p[1] ?? 0]);
    return {
      points: ptsYUp,
      colors: raw.colors || [],
      triangles: raw.triangles || [],
    };
  }, [activePipeline, planesResult, clustersResult, heatmapResult, meshResult, visibilityResult, bpaResult, multiwayResult]);

  const pipelineCards = [
    {
      id: 'arch_glb' as PipelineMode,
      title: '0. Open3D .GLB Twin',
      subtitle: 'o3d.t.io.write_triangle_mesh()',
      icon: Building,
      metric: archCloudMeta ? `${archCloudMeta.pointCount.toLocaleString()} Surf Pts` : 'Build Twin',
    },
    {
      id: 'planes' as PipelineMode,
      title: '1. RANSAC Planes',
      subtitle: 'segment_plane() · Slab Flatness',
      icon: Layers,
      metric: planesResult ? `${planesResult.planes_detected} Planes Detected` : 'Run Pipeline',
    },
    {
      id: 'clusters' as PipelineMode,
      title: '2. DBSCAN Clusters',
      subtitle: 'cluster_dbscan() · Elements',
      icon: Grid,
      metric: clustersResult ? `${clustersResult.clusters_count} Clusters` : 'Run Pipeline',
    },
    {
      id: 'heatmap' as PipelineMode,
      title: '3. Cloud Distance',
      subtitle: 'compute_point_cloud_distance()',
      icon: Compass,
      metric: heatmapResult ? `Chamfer ${heatmapResult.metrics_mm?.chamfer_distance_mm} mm` : 'Run Pipeline',
    },
    {
      id: 'poisson' as PipelineMode,
      title: '4. Poisson Mesh',
      subtitle: 'create_from_point_cloud_poisson()',
      icon: Box,
      metric: meshResult ? `${meshResult.triangles_count?.toLocaleString()} Tris` : 'Run Pipeline',
    },
    {
      id: 'visibility' as PipelineMode,
      title: '5. Occlusion HPR',
      subtitle: 'hidden_point_removal()',
      icon: Eye,
      metric: visibilityResult ? `${visibilityResult.visibility_pct}% Visible` : 'Run Pipeline',
    },
    {
      id: 'bpa' as PipelineMode,
      title: '6. Ball-Pivoting Mesh',
      subtitle: 'create_from_point_cloud_ball_pivoting()',
      icon: Shapes,
      metric: bpaResult ? `${bpaResult.triangles_count?.toLocaleString()} Sharp Tris` : 'Run Pipeline',
    },
    {
      id: 'multiway' as PipelineMode,
      title: '7. Multiway PoseGraph',
      subtitle: 'PoseGraph + global_optimization()',
      icon: GitMerge,
      metric: multiwayResult ? `${multiwayResult.sector_scans_stitched} Scans Stitched` : 'Run Pipeline',
    },
  ];

  const activeEngineLabel =
    activePipeline === 'arch_glb'
      ? archCloudMeta?.engine || 'Open3D C++ Real-Time Architectural .GLB'
      : activePipeline === 'planes'
      ? planesResult?.engine
      : activePipeline === 'clusters'
      ? clustersResult?.engine
      : activePipeline === 'heatmap'
      ? heatmapResult?.engine
      : activePipeline === 'poisson'
      ? meshResult?.engine
      : activePipeline === 'visibility'
      ? visibilityResult?.engine
      : activePipeline === 'bpa'
      ? bpaResult?.engine
      : multiwayResult?.engine;

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto pb-10">
      {/* Header */}
      <div className="glass-card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/30 text-accent-cyan text-[11px] font-bold inline-flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" />
              OPEN3D C++ POINT CLOUD & MESH ENGINE · v{capabilities?.version || '0.20.0'}
            </span>
            <a
              href="https://github.com/isl-org/Open3D"
              target="_blank"
              rel="noreferrer"
              className="text-[11px] text-text-muted hover:text-accent-cyan inline-flex items-center gap-1"
            >
              github.com/isl-org/Open3D <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <h1 className="text-2xl font-display font-bold text-text-primary tracking-tight">
            Open3D Spatial Geometry &amp; Surface Reconstruction Studio
          </h1>
          <p className="text-xs text-text-secondary mt-0.5 max-w-2xl">
            Run Open3D C++ &amp; Intel ISL pipelines directly on site point clouds: RANSAC slab flatness, DBSCAN element clustering, Poisson &amp; Ball-Pivoting meshing, Hidden Point Removal occlusion audits, and Multiway PoseGraph scan stitching.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-bg-secondary border border-white/10 text-xs">
            <Building className="w-3.5 h-3.5 text-accent-cyan" />
            <select
              value={selectedProjectId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setSelectedProjectId(nextId);
                const found = projects.find((p) => p.id === nextId);
                if (found) setCurrentProject(found);
              }}
              className="bg-transparent font-semibold text-text-primary focus:outline-none cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-bg-card text-text-primary">
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Open3D Algorithm Action Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-3">
        {pipelineCards.map((card) => {
          const Icon = card.icon;
          const active = activePipeline === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => runPipeline(card.id)}
              disabled={loading}
              className={`text-left p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-2 ${
                active
                  ? 'glass-card border-accent-cyan/50 shadow-glow-cyan'
                  : 'surface-card-hover'
              }`}
            >
              <div className="flex items-center justify-between">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                    active
                      ? 'bg-gradient-to-tr from-accent-cyan to-accent-blue text-white'
                      : 'bg-accent-cyan/10 text-accent-cyan'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-[9px] font-mono text-accent-cyan font-bold">
                  {active && loading ? 'Running...' : 'C++'}
                </span>
              </div>
              <div>
                <h3 className="text-xs font-bold text-text-primary leading-tight">{card.title}</h3>
                <p className="text-[9px] font-mono text-text-muted mt-0.5 truncate">{card.subtitle}</p>
              </div>
              <span className="text-[10px] font-semibold text-accent-cyan truncate">{card.metric}</span>
            </button>
          );
        })}
      </div>

      {/* Main Split: 3D Open3D Viewport + Quantitative Inspection Output */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Interactive 3D Viewport (Col 7) */}
        <div className="lg:col-span-7 surface-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
            <h2 className="text-sm font-semibold text-text-primary flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-accent-cyan" />
              Open3D Spatial Output Visualization
            </h2>
            <span className="text-[11px] font-mono text-text-muted truncate max-w-sm">
              {activeEngineLabel || 'Open3D Ready'}
            </span>
          </div>

          <PhotogrammetryPreviewCanvas
            points={currentPreview.points}
            colors={currentPreview.colors}
            triangles={currentPreview.triangles}
            glbUrl={activePipeline === 'arch_glb' ? archGlbUrl : null}
            emptyLabel="Select an Open3D pipeline above to inspect the 3D point cloud / mesh output."
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-muted pt-1">
            <span>
              Drag Rotate • Right-Drag Pan • Scroll Zoom • Coordinates converted from CAD Z-Up to WebGL Y-Up
            </span>
            <span className="font-mono text-[#22C55E]">
              {capabilities?.available ? `Open3D v${capabilities.version} Ready` : 'Checking engine...'}
            </span>
          </div>
        </div>

        {/* Right: Structured Analytical Results (Col 5) */}
        <div className="lg:col-span-5 surface-card p-5 space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <h2 className="text-sm font-semibold text-text-primary flex items-center gap-2">
              <Activity className="w-4 h-4 text-accent-cyan" />
              Open3D Quantitative Inspection Output
            </h2>
          </div>

          {/* Mode 0: Open3D C++ Real-Time Architectural .GLB Twin */}
          {activePipeline === 'arch_glb' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-bg-secondary border border-white/10 space-y-2 text-xs">
                <p className="font-semibold text-accent-cyan">
                  isl-org/Open3D C++ Architectural Structure &amp; PBR .GLB Export
                </p>
                <p className="text-text-secondary leading-relaxed">
                  {archCloudMeta?.source && !archCloudMeta.source.includes('Digital Twin')
                    ? `Normalizes and streams the project BIM asset (${archCloudMeta.source}) via Open3D C++ (o3d.t.geometry.TriangleMesh), samples ${archCloudMeta?.pointCount?.toLocaleString() || '6,500'} surface points, and exports the upright Y-Up .GLB twin to WebGL.`
                    : `Constructs the multi-storey architectural structure directly in Open3D C++ (o3d.t.geometry.TriangleMesh), samples ${archCloudMeta?.pointCount?.toLocaleString() || '6,500'} surface points, and streams the upright Y-Up .GLB twin to WebGL.`}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadArchGlb}
                disabled={!archGlbUrl}
                className="btn-primary w-full py-2.5 text-xs disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>Download Real-Time Open3D Twin (.GLB)</span>
              </button>
            </div>
          )}

          {/* Mode 1: RANSAC Planes */}
          {activePipeline === 'planes' && planesResult && (
            <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
              {(planesResult.planes || []).map((pl: any) => (
                <div
                  key={pl.plane_id}
                  className="p-3 rounded-xl bg-bg-secondary border border-white/10 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-text-primary flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: pl.color_hex }}
                      />
                      {pl.plane_id} · {pl.classification}
                    </span>
                    <span className="text-[10px] font-mono text-[#22C55E]">
                      RMSE {pl.flatness_rmse_mm} mm
                    </span>
                  </div>
                  <p className="text-[10px] font-mono text-accent-cyan">{pl.equation}</p>
                  <div className="flex items-center justify-between text-[10px] text-text-muted">
                    <span>Inliers: {pl.inlier_points} pts</span>
                    <span>Elevation: {pl.elevation_m}m</span>
                    <span>Tilt: {pl.tilt_from_axis_deg}°</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Mode 2: DBSCAN Clusters */}
          {activePipeline === 'clusters' && clustersResult && (
            <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
              <p className="text-xs text-text-secondary">
                Clustered {clustersResult.points_clustered} downsampled points into{' '}
                <strong className="text-text-primary">{clustersResult.clusters_count}</strong>{' '}
                structural components ({clustersResult.noise_points} noise pts).
              </p>
              {(clustersResult.clusters || []).map((cl: any) => (
                <div
                  key={cl.cluster_id}
                  className="p-3 rounded-xl bg-bg-secondary border border-white/10 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-text-primary flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: cl.color_hex }}
                      />
                      {cl.cluster_id} · {cl.inferred_type}
                    </span>
                    <span className="text-[10px] font-mono text-accent-cyan">
                      {cl.point_count} pts
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-text-muted flex justify-between">
                    <span>Size: {cl.dimensions_m.join(' × ')} m</span>
                    <span>Center: ({cl.centroid.join(', ')})</span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Mode 3: Cloud-to-BIM Distance Heatmap */}
          {activePipeline === 'heatmap' && heatmapResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Mean Distance</span>
                  <span className="text-lg font-display font-bold text-text-primary">
                    {heatmapResult.metrics_mm?.mean_distance_mm} mm
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">95th Percentile</span>
                  <span className="text-lg font-display font-bold text-[#FACC15]">
                    {heatmapResult.metrics_mm?.p95_distance_mm} mm
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Chamfer Distance</span>
                  <span className="text-lg font-display font-bold text-accent-cyan">
                    {heatmapResult.metrics_mm?.chamfer_distance_mm} mm
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Hausdorff Max</span>
                  <span className="text-lg font-display font-bold text-[#EF4444]">
                    {heatmapResult.metrics_mm?.hausdorff_max_mm} mm
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-bg-secondary border border-white/10 space-y-2 text-xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted block">
                  Point-Wise Tolerance Distribution
                </span>
                <div className="flex justify-between text-[#22C55E]">
                  <span>Green (&le; 15mm Match)</span>
                  <span className="font-mono font-bold">
                    {heatmapResult.status_distribution?.green_within_tolerance} pts
                  </span>
                </div>
                <div className="flex justify-between text-[#FACC15]">
                  <span>Yellow (15–30mm Minor)</span>
                  <span className="font-mono font-bold">
                    {heatmapResult.status_distribution?.yellow_minor_deviation} pts
                  </span>
                </div>
                <div className="flex justify-between text-[#EF4444]">
                  <span>Red (&gt; 30mm Critical)</span>
                  <span className="font-mono font-bold">
                    {heatmapResult.status_distribution?.red_critical_deviation} pts
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Mode 4: Poisson Mesh */}
          {activePipeline === 'poisson' && meshResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Mesh Vertices</span>
                  <span className="text-lg font-display font-bold text-text-primary">
                    {meshResult.vertices_count?.toLocaleString()}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Triangles</span>
                  <span className="text-lg font-display font-bold text-accent-cyan">
                    {meshResult.triangles_count?.toLocaleString()}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Convex Hull Volume</span>
                  <span className="text-lg font-display font-bold text-[#22C55E]">
                    {meshResult.convex_hull_volume_m3} m³
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Mesh File</span>
                  <span className="text-xs font-mono font-bold text-text-primary truncate block mt-1">
                    {meshResult.mesh_file}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleDownloadMesh('poisson')}
                className="btn-primary w-full py-2.5 text-xs"
              >
                <Download className="w-4 h-4" />
                <span>Download Watertight Poisson Mesh (.PLY)</span>
              </button>
            </div>
          )}

          {/* Mode 5: Hidden Point Removal Visibility */}
          {activePipeline === 'visibility' && visibilityResult && (
            <div className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold text-text-secondary block mb-1.5">
                  Scanner / Drone Station Viewpoint:
                </label>
                <select
                  value={stationIdx}
                  onChange={(e) => {
                    const nextIdx = Number(e.target.value);
                    setStationIdx(nextIdx);
                    runPipeline('visibility', nextIdx);
                  }}
                  className="input-field py-2 text-xs"
                >
                  {SCAN_STATIONS.map((s, idx) => (
                    <option key={s.label} value={idx} className="bg-bg-card">
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Line-of-Sight Visible</span>
                  <span className="text-lg font-display font-bold text-accent-cyan">
                    {visibilityResult.visibility_pct}%
                  </span>
                  <span className="text-[10px] font-mono text-text-muted">
                    {visibilityResult.visible_points} pts
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Occluded Blindspots</span>
                  <span className="text-lg font-display font-bold text-[#9CA3AF]">
                    {visibilityResult.blindspot_pct}%
                  </span>
                  <span className="text-[10px] font-mono text-text-muted">
                    {visibilityResult.occluded_blindspot_points} pts
                  </span>
                </div>
              </div>

              <p className="p-3 rounded-xl bg-bg-secondary border border-white/10 text-xs text-text-secondary leading-relaxed">
                {visibilityResult.recommendation}
              </p>
            </div>
          )}

          {/* Mode 6: Ball-Pivoting Mesh */}
          {activePipeline === 'bpa' && bpaResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">BPA Vertices</span>
                  <span className="text-lg font-display font-bold text-text-primary">
                    {bpaResult.vertices_count?.toLocaleString()}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Sharp Edge Triangles</span>
                  <span className="text-lg font-display font-bold text-[#22C55E]">
                    {bpaResult.triangles_count?.toLocaleString()}
                  </span>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 text-xs text-text-secondary font-mono">
                Pivot Radii (m): {bpaResult.radii_used_m?.join(', ')}
              </div>
              <button
                type="button"
                onClick={() => handleDownloadMesh('bpa')}
                className="btn-primary w-full py-2.5 text-xs"
              >
                <Download className="w-4 h-4" />
                <span>Download Sharp-Edge BPA Mesh (.PLY)</span>
              </button>
            </div>
          )}

          {/* Mode 7: Multiway PoseGraph Stitching */}
          {activePipeline === 'multiway' && multiwayResult && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">PoseGraph Nodes</span>
                  <span className="text-lg font-display font-bold text-accent-cyan">
                    {multiwayResult.pose_graph_nodes}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                  <span className="text-[10px] text-text-muted block">Loop Closure Edges</span>
                  <span className="text-lg font-display font-bold text-[#22C55E]">
                    {multiwayResult.pose_graph_edges}
                  </span>
                </div>
              </div>
              <p className="p-3 rounded-xl bg-bg-secondary border border-white/10 text-xs text-text-secondary">
                Stitched <strong className="text-text-primary">{multiwayResult.sector_scans_stitched} overlapping sector captures</strong> (West Wing Cyan, Core Green, East Wing Yellow) into <strong className="text-accent-cyan">{multiwayResult.total_merged_points?.toLocaleString()} points</strong> via Levenberg-Marquardt PoseGraph global optimization.
              </p>
            </div>
          )}

          {/* Enabled C++ Capabilities Footer */}
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted block">
              Active isl-org/Open3D C++ Pipelines
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(capabilities?.algorithms || []).map((alg: string) => (
                <span
                  key={alg}
                  className="text-[10px] px-2 py-0.5 rounded bg-bg-secondary border border-white/10 text-text-secondary inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="w-2.5 h-2.5 text-[#22C55E]" />
                  {alg}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Open3DLabPage;
