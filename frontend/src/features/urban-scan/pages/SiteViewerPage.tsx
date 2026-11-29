/**
 * SiteViewerPage.tsx — Full 3D site viewer
 * - Left panel: StatsPanel (with Elevation & UTM), OccupancyPanel, AIAssessmentsPanel, WeatherPanel, ParcelFeaturesPanel
 * - Right: ViewerToolbar + BuildingScene R3F canvas + Evacuation A* & Crowd 60fps Web Workers
 * - Wires FastAPI /api/urban/* proxy calls when authenticated + graceful local fallbacks
 */
import React, { Suspense, useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, FileText, Download, Trash2, ZoomIn, ZoomOut, Sparkles } from 'lucide-react';
import { useUrbanScanStore } from '../stores/urbanScanStore';
import StatsPanel from '../components/StatsPanel';
import OccupancyPanel from '../components/OccupancyPanel';
import AIAssessmentsPanel from '../components/AIAssessmentsPanel';
import WeatherPanel from '../components/WeatherPanel';
import ParcelFeaturesPanel from '../components/ParcelFeaturesPanel';
import ViewerToolbar from '../components/ViewerToolbar';
import FloorPlanSVG from '../components/FloorPlanSVG';
import SiteDossier from '../components/SiteDossier';
import { fetchWeather } from '../services/weatherService';
import { fetchIrradiance } from '../services/solarService';
import { fetchElevation, transformToUtm } from '../services/maptilerService';
import { generateBuildingLayouts } from '../services/interiorService';
import { computeFullAssessment } from '../services/assessmentService';
import { aiAPI, urbanAPI } from '@/lib/api';
import type {
  OccupancyData,
  BuildingSceneHandle,
  TacticalMarker,
  MeasurePoint,
} from '../types/urban.types';

interface ExtendedSceneHandle extends BuildingSceneHandle {
  zoomIn?: () => void;
  zoomOut?: () => void;
}

const BuildingScene = React.lazy(() => import('../components/BuildingScene'));

function computeOccupancy(
  buildingType: string,
  m2PerPerson: number,
  floors: number,
  footprintM2: number,
): OccupancyData {
  const floorLabels = ['GND', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9'];
  const areaPerFloor = footprintM2;
  const peoplePerFloor = Math.max(1, Math.round(areaPerFloor / Math.max(1, m2PerPerson)));
  const totalOccupants = peoplePerFloor * floors;
  const byFloor = Array.from({ length: floors }, (_, i) => ({
    label: floorLabels[i] ?? `L${i}`,
    people: peoplePerFloor,
    area_m2: areaPerFloor,
  }));
  return { buildingType, m2PerPerson, totalOccupants, byFloor };
}

const SiteViewerPage: React.FC = () => {
  const { siteId } = useParams<{ siteId: string }>();
  const navigate = useNavigate();

  const {
    sites, activeSite, setActiveSite, updateSite, tools, toggleTool, setTool,
    occupancy, setOccupancy, assessment, setAssessment,
    weather, setWeather, floorLayouts, setFloorLayouts,
    exits, addExit, setAgentPositions, agentPositions,
    evacuationResult, setEvacuationResult,
    loading, deleteSite,
  } = useUrbanScanStore();

  const sceneRef = useRef<ExtendedSceneHandle>(null);
  const crowdWorkerRef = useRef<Worker | null>(null);
  const evacWorkerRef = useRef<Worker | null>(null);
  const rafRef = useRef<number | null>(null);
  const featuresRef = useRef<HTMLDivElement>(null);

  const [showDossier, setShowDossier] = useState(false);
  const [irradiance, setIrradiance] = useState<number | undefined>(undefined);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [m2PerPerson, setM2PerPerson] = useState(35);
  const [buildingType, setBuildingType] = useState('Residential');
  const [tacticalMarkers, setTacticalMarkers] = useState<TacticalMarker[]>([]);
  const [measurePoints, setMeasurePoints] = useState<MeasurePoint[]>([]);
  const [aiRefining, setAiRefining] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [evacElapsedSec, setEvacElapsedSec] = useState(0);

  useEffect(() => {
    if (siteId) setActiveSite(siteId);
  }, [siteId, setActiveSite]);

  const site = activeSite ?? sites.find((s) => s.id === siteId) ?? null;
  const fpList = site ? (Array.isArray(site.footprint) ? site.footprint : [site.footprint]) : [];
  const fp = fpList[0] ?? null;
  const floors = fp?.properties.floors ?? 2;
  const footprintM2 = fpList.reduce((s, f) => s + (f.properties.area_m2 ?? 0), 0);
  const floorH = tools.floorHeightM;
  const buildingW = Math.max(8, fp?.properties.envelope_w ?? 18);
  const buildingD = Math.max(6, fp?.properties.envelope_d ?? 14);

  // Live weather via FastAPI proxy when logged in, falling back to Google Weather / Open-Meteo
  const refreshWeather = useCallback(() => {
    if (!site) return;
    setWeatherLoading(true);
    const hasToken = !!localStorage.getItem('buildguard_token');
    const loader = hasToken
      ? urbanAPI.weather(site.lat, site.lng)
          .then((res) => ({
            conditions: res.data.conditions,
            tempC: res.data.temp_c,
            feelsLikeC: res.data.feels_like_c,
            humidity: res.data.humidity,
            pressureHpa: res.data.pressure_hpa,
            windKmh: res.data.wind_kmh,
            source: res.data.source,
            fetchedAt: res.data.fetched_at,
          }))
          .catch(() => fetchWeather(site.lat, site.lng))
      : fetchWeather(site.lat, site.lng);

    loader
      .then(setWeather)
      .catch(() => {})
      .finally(() => setWeatherLoading(false));
  }, [site?.lat, site?.lng, setWeather]);

  // Mount: fetch weather, solar irradiance, elevation, UTM CRS
  useEffect(() => {
    if (!site) return;
    refreshWeather();

    const hasToken = !!localStorage.getItem('buildguard_token');
    if (hasToken) {
      urbanAPI.solar(site.lat, site.lng)
        .then((r) => setIrradiance(r.data.irradiance_kwh_m2_yr))
        .catch(() => fetchIrradiance(site.lat, site.lng).then(setIrradiance).catch(() => {}));
    } else {
      fetchIrradiance(site.lat, site.lng).then(setIrradiance).catch(() => {});
    }

    if (site.elevationM === undefined || !site.utmCoords) {
      const getElev = hasToken
        ? urbanAPI.elevation(site.lat, site.lng)
            .then((r) => ({ elevationM: r.data.elevation_m, source: r.data.source }))
            .catch(() => fetchElevation(site.lat, site.lng))
        : fetchElevation(site.lat, site.lng);

      const getUtm = hasToken
        ? urbanAPI.coordinates(site.lat, site.lng)
            .then((r) => r.data)
            .catch(() => transformToUtm(site.lat, site.lng))
        : transformToUtm(site.lat, site.lng);

      Promise.all([
        site.elevationM === undefined ? getElev : Promise.resolve(null),
        !site.utmCoords ? getUtm : Promise.resolve(null),
      ]).then(([elev, utm]) => {
        const patch: Partial<typeof site> = {};
        if (elev) patch.elevationM = elev.elevationM;
        if (utm) patch.utmCoords = utm;
        if (Object.keys(patch).length > 0) updateSite(site.id, patch);
      });
    }
  }, [site?.id]);

  // Compute occupancy + deterministic AI assessments
  useEffect(() => {
    if (!fp) return;
    const occ = computeOccupancy(buildingType, m2PerPerson, floors, footprintM2);
    setOccupancy(occ);
    const a = computeFullAssessment({
      floors,
      footprintM2,
      builtAreaM2: footprintM2 * floors,
      estimatedOccupants: occ.totalOccupants,
      numExits: Math.max(1, exits.length),
      roofAreaM2: footprintM2,
      irradianceKwhM2Yr: irradiance,
    }, irradiance);
    setAssessment(a);
  }, [fp, floors, footprintM2, m2PerPerson, buildingType, exits.length, irradiance]);

  // Scroll left sidebar to Parcel Features when toolbar FEATURES button clicked
  useEffect(() => {
    if (tools.features) {
      featuresRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [tools.features]);

  // Generate interior rooms when Interior or Plan toggled
  useEffect(() => {
    if ((!tools.interior && !tools.plan) || !fp || floorLayouts.length > 0) return;
    const seed = Math.abs(fp.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0));
    if (localStorage.getItem('buildguard_token')) {
      urbanAPI.interior(floors, buildingW, buildingD, seed)
        .then((r) => {
          if (Array.isArray(r.data?.layouts)) setFloorLayouts(r.data.layouts);
          else setFloorLayouts(generateBuildingLayouts(floors, { w: buildingW, h: buildingD }, seed));
        })
        .catch(() => setFloorLayouts(generateBuildingLayouts(floors, { w: buildingW, h: buildingD }, seed)));
    } else {
      setFloorLayouts(generateBuildingLayouts(floors, { w: buildingW, h: buildingD }, seed));
    }
  }, [tools.interior, tools.plan, fp, floors, buildingW, buildingD]);

  // Optional Gemini LLM interior room-program refinement
  const handleAiRefineInterior = async () => {
    if (!site || floorLayouts.length === 0) return;
    setAiRefining(true);
    setAiNote(null);
    try {
      const roomCount = floorLayouts[0].rooms.filter((r) => r.type === 'room').length;
      const prompt = `For a ${floors}-floor ${buildingType} building (${Math.round(footprintM2)} m2 footprint, ${buildingW}x${buildingD}m) named "${site.name}", suggest ${roomCount} concise 1-2 word architectural room labels (JSON array of strings only, e.g. ["Lobby","Conference"]).`;
      const res = await aiAPI.chat({ query: prompt });
      const reply: string = res.data?.response ?? res.data?.reply ?? '';
      const match = reply.match(/\[[^\]]+\]/);
      if (match) {
        const labels: string[] = JSON.parse(match[0]);
        if (Array.isArray(labels) && labels.length > 0) {
          const updated = floorLayouts.map((fl) => {
            let idx = 0;
            return {
              ...fl,
              rooms: fl.rooms.map((r) =>
                r.type === 'room'
                  ? { ...r, label: String(labels[idx++ % labels.length] ?? r.label).slice(0, 18) }
                  : r
              ),
            };
          });
          setFloorLayouts(updated);
          setAiNote('Room labels refined via BuildGuard AI.');
          return;
        }
      }
      setAiNote('AI provider responded; keeping procedural BSP layout.');
    } catch {
      setAiNote('AI refinement unavailable — using deterministic BSP layout.');
    } finally {
      setAiRefining(false);
    }
  };

  // Crowd simulation Web Worker + 30/60fps TICK RAF loop (active for PEOPLE, HEAT MAP, or EVACUATE)
  const crowdActive = tools.people || tools.heatmap || tools.evacuating;
  useEffect(() => {
    if (!crowdActive) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      crowdWorkerRef.current?.terminate();
      crowdWorkerRef.current = null;
      setAgentPositions([]);
      return;
    }
    if (!occupancy || !fp) return;

    const count = Math.min(1000, Math.max(12, occupancy.totalOccupants));
    const worker = new Worker(new URL('../workers/crowd.worker.ts', import.meta.url), { type: 'module' });
    crowdWorkerRef.current = worker;

    worker.postMessage({
      type: 'INIT',
      agents: count,
      bounds: { w: buildingW, d: buildingD },
      exits: exits.length > 0 ? exits : [{ x: 0, y: buildingD / 2, floor: 0 }],
      evacuating: tools.evacuating,
      floors,
    });

    worker.onmessage = (e) => {
      if (e.data.type === 'POSITIONS') {
        setAgentPositions(e.data.positions);
      }
    };

    let lastTick = 0;
    const loop = (now: number) => {
      if (now - lastTick >= 33) {
        worker.postMessage({ type: 'TICK' });
        lastTick = now;
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      worker.terminate();
      crowdWorkerRef.current = null;
    };
  }, [crowdActive, occupancy?.totalOccupants, buildingW, buildingD, floors]);

  // Sync EVACUATE command & run grid A* Evacuation Web Worker
  useEffect(() => {
    if (!tools.evacuating || !fp || !occupancy) {
      crowdWorkerRef.current?.postMessage({ type: 'RESUME' });
      setEvacuationResult(null);
      return;
    }

    const activeExits = exits.length > 0 ? exits : [{ id: 'default-exit', x: 0, y: buildingD / 2, floor: 0 }];
    if (exits.length === 0) addExit(activeExits[0]);

    crowdWorkerRef.current?.postMessage({
      type: 'EVACUATE',
      exits: activeExits,
    });

    const cellSize = 1.0;
    const gridW = Math.max(8, Math.ceil(buildingW / cellSize));
    const gridH = Math.max(8, Math.ceil(buildingD / cellSize));
    const grid = new Uint8Array(gridW * gridH);

    // Sample agents on floor 0 or current agent positions
    const sampleAgents = (agentPositions.length > 0
      ? agentPositions.slice(0, 60)
      : Array.from({ length: 18 }, (_, i) => ({
          x: (((i * 7) % gridW) - gridW / 2) * 0.8,
          y: (((i * 5) % gridH) - gridH / 2) * 0.8,
          floor: i % floors,
        }))
    ).map((a, id) => ({ id, x: a.x, y: a.y, floor: a.floor }));

    evacWorkerRef.current?.terminate();
    const ew = new Worker(new URL('../workers/evacuation.worker.ts', import.meta.url), { type: 'module' });
    evacWorkerRef.current = ew;

    ew.postMessage({
      type: 'RUN',
      grid,
      width: gridW,
      height: gridH,
      cellSize,
      agents: sampleAgents,
      exits: activeExits,
      floors,
    });

    ew.onmessage = (e) => {
      if (e.data.type === 'RESULT') {
        setEvacuationResult({
          timeSeconds: Math.max(e.data.timeSeconds || 0, assessment?.predictedEgressSeconds ?? 25),
          paths: e.data.paths ?? [],
          exitsUsed: e.data.exitsUsed ?? activeExits.length,
        });
      }
    };

    return () => {
      ew.terminate();
      evacWorkerRef.current = null;
    };
  }, [tools.evacuating, exits.length, buildingW, buildingD, floors]);

  // Live Evacuation countdown / clearance timer
  useEffect(() => {
    if (!tools.evacuating) {
      setEvacElapsedSec(0);
      return;
    }
    const targetSec = Math.max(5, Math.ceil(evacuationResult?.timeSeconds ?? assessment?.predictedEgressSeconds ?? 25));
    const started = performance.now();
    const timer = setInterval(() => {
      const elapsed = (performance.now() - started) / 1000;
      setEvacElapsedSec(Math.min(targetSec, elapsed));
    }, 100);
    return () => clearInterval(timer);
  }, [tools.evacuating, evacuationResult?.timeSeconds, assessment?.predictedEgressSeconds]);

  // Interactive 3D scene click (Measure 2-point ruler OR Tactical tool placement)
  const handleSceneClick = useCallback((x: number, z: number, floor: number) => {
    const y = floor * floorH;
    if (tools.measure) {
      setMeasurePoints((prev) => (prev.length >= 2 ? [{ x, y, z }] : [...prev, { x, y, z }]));
      return;
    }
    if (tools.tacticalTool === 'exit') {
      addExit({ id: `exit-${Date.now()}`, x, y: z, floor });
      return;
    }
    const activeTactical = tools.tacticalTool;
    if (activeTactical) {
      setTacticalMarkers((prev) => [
        ...prev,
        { id: `tac-${Date.now()}`, type: activeTactical, x, y: z, floor },
      ]);
    }
  }, [tools.measure, tools.tacticalTool, floorH, addExit]);

  const handleSnapshot = useCallback(() => {
    const url = sceneRef.current?.snapshot?.();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${site?.name ?? 'site'}-snapshot.png`;
    a.click();
  }, [site?.name]);

  const handleRecenter = useCallback(() => {
    sceneRef.current?.recenter?.();
  }, []);

  const handleFullscreen = useCallback(() => {
    const el = document.documentElement;
    if (!document.fullscreenElement) el.requestFullscreen?.();
    else document.exitFullscreen?.();
  }, []);

  const handleDelete = () => {
    if (!site) return;
    if (window.confirm(`Delete site "${site.name}"?`)) {
      deleteSite(site.id);
      if (localStorage.getItem('buildguard_token')) {
        urbanAPI.deleteSite(site.id).catch(() => {});
      }
      navigate('/urban-scan');
    }
  };

  if (!site) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4 bg-[#050509] hud-grid-bg">
        <div className="hud-heading text-[#7DD3FC] text-lg">SITE NOT FOUND</div>
        <button onClick={() => navigate('/urban-scan')} className="hud-btn py-2 px-4">
          ← BACK TO MY SITES
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-[#050509]">
      {/* ── HUD top bar ── */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-1.5 bg-[#0B1020] border-b border-[rgba(125,211,252,0.2)] shrink-0">
        <span className="hud-label text-[#7DD3FC] text-xs">◉ URBAN//SCAN 3D</span>
        <span className="text-text-muted text-xs font-mono">›</span>
        <button onClick={() => navigate('/urban-scan')}
          className="text-xs text-[#7DD3FC] font-mono hover:underline flex items-center gap-1">
          <ArrowLeft className="w-3 h-3" /> MY SITES
        </button>
        <span className="text-text-muted text-xs font-mono">›</span>
        <span className="text-xs text-[#7DD3FC] font-mono uppercase truncate max-w-[220px]">{site.name}</span>
        <div className="flex-1" />
        <span className="text-[9px] text-text-muted font-mono hidden sm:inline">SITE ANALYSIS</span>
        <button onClick={() => setShowDossier(true)} className="hud-btn text-xs flex items-center gap-1 py-1 px-3">
          <FileText className="w-3 h-3" /> REPORT
        </button>
        <button onClick={handleSnapshot}
          className="hud-btn-blue text-xs flex items-center gap-1 py-1 px-3">
          <Download className="w-3 h-3" /> EXPORT
        </button>
        <button onClick={handleDelete}
          className="hud-btn-red text-xs flex items-center gap-1 py-1 px-2">
          <Trash2 className="w-3 h-3" /> DELETE
        </button>
      </div>

      {/* ── Viewer toolbar ── */}
      <ViewerToolbar
        tools={tools}
        onToggle={(key) => toggleTool(key)}
        onSet={(key, val) => setTool(key, val)}
        onSnapshot={handleSnapshot}
        onRecenter={handleRecenter}
        onFullscreen={handleFullscreen}
        floors={floors}
      />

      {/* ── Main content ── */}
      <div className="flex flex-1 min-h-0">
        {/* ── Left panel ── */}
        <div className="w-72 shrink-0 bg-[#0B1020] border-r border-[rgba(125,211,252,0.2)] overflow-y-auto flex flex-col p-3.5 gap-3.5">
          {fp && (
            <StatsPanel
              footprint={fp}
              totalFootprintM2={footprintM2}
              buildingCount={fpList.length}
              floorHeightM={floorH}
              floors={floors}
              siteName={site.name}
              address={site.address}
              elevationM={site.elevationM}
              utmZone={site.utmCoords?.zone}
              utmEasting={site.utmCoords?.easting}
              utmNorthing={site.utmCoords?.northing}
            />
          )}
          <div className="hud-divider" />
          <OccupancyPanel
            builtAreaM2={footprintM2 * floors}
            occupancy={occupancy}
            onUpdate={(type, m2pp) => {
              setBuildingType(type);
              setM2PerPerson(m2pp);
            }}
          />
          <div className="hud-divider" />
          {assessment && <AIAssessmentsPanel assessment={assessment} />}

          {/* Optional Neural Architect AI refinement */}
          {tools.interior && floorLayouts.length > 0 && (
            <div className="p-2.5 bg-[#11152F] border border-[rgba(125,211,252,0.2)] rounded-sm space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="hud-label text-[9px] text-[#7DD3FC]">NEURAL ARCHITECT</span>
                <span className="hud-badge-estimate">AI ESTIMATE</span>
              </div>
              <button
                onClick={handleAiRefineInterior}
                disabled={aiRefining}
                className="hud-btn w-full py-1 text-[10px] flex items-center justify-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                {aiRefining ? 'REFINING WITH GEMINI…' : 'REFINE ROOMS WITH AI'}
              </button>
              {aiNote && <p className="text-[9px] font-mono text-text-muted">{aiNote}</p>}
            </div>
          )}

          <div className="hud-divider" />
          <WeatherPanel
            lat={site.lat}
            lon={site.lng}
            weather={weather}
            loading={weatherLoading}
            onRefresh={refreshWeather}
            sunStudy={tools.sunStudy}
            sunHour={tools.sunHour}
            onSunHourChange={(h) => setTool('sunHour', h)}
            onToggleSunStudy={() => toggleTool('sunStudy')}
          />
          <div className="hud-divider" />
          <div ref={featuresRef}>
            <ParcelFeaturesPanel site={site} />
          </div>

          <div className="pt-2 mt-auto">
            <button onClick={() => setShowDossier(true)}
              className="w-full hud-btn flex items-center justify-center gap-2 py-2 text-xs">
              <FileText className="w-3 h-3" /> GENERATE FULL REPORT
            </button>
          </div>
        </div>

        {/* ── 3D Canvas ── */}
        <div className="relative flex-1 min-h-0">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60">
              <div className="hud-panel p-4 flex items-center gap-3">
                <div className="w-5 h-5 border-2 border-[#7DD3FC] border-t-transparent rounded-full animate-spin" />
                <span className="hud-label text-[#7DD3FC]">LOADING…</span>
              </div>
            </div>
          )}

          {fp ? (
            <Suspense fallback={
              <div className="flex items-center justify-center h-full bg-[#050509]">
                <div className="hud-label text-[#7DD3FC] animate-pulse">INITIALISING 3D ENGINE…</div>
              </div>
            }>
              <BuildingScene
                ref={sceneRef}
                footprint={site.footprint}
                roofType={site.roofType}
                tools={tools}
                floorLayouts={floorLayouts}
                exits={exits}
                tacticalMarkers={tacticalMarkers}
                measurePoints={measurePoints}
                evacuationResult={evacuationResult}
                agentPositions={agentPositions}
                lat={site.lat}
                lng={site.lng}
                onSceneClick={handleSceneClick}
              />
            </Suspense>
          ) : (
            <div className="flex items-center justify-center h-full hud-grid-bg">
              <span className="hud-label text-text-muted">NO FOOTPRINT DATA</span>
            </div>
          )}

          {/* Active interactive mode banner */}
          {(tools.measure || tools.tacticalTool) && (
            <div className="absolute top-3 left-3 z-10 hud-panel px-3 py-1.5 flex items-center gap-2 border-[#F5A623]">
              <span className="hud-label text-[10px] text-[#F5A623]">
                {tools.measure
                  ? `MEASURE: CLICK 2 POINTS (${measurePoints.length}/2)`
                  : `TACTICAL [${tools.tacticalTool?.toUpperCase()}]: CLICK FLOOR TO PLACE`}
              </span>
              {tools.measure && measurePoints.length > 0 && (
                <button onClick={() => setMeasurePoints([])} className="text-[9px] text-[#FF4D4D] underline font-mono">
                  CLEAR
                </button>
              )}
              {tacticalMarkers.length > 0 && tools.tacticalTool && (
                <button onClick={() => setTacticalMarkers([])} className="text-[9px] text-[#FF4D4D] underline font-mono">
                  CLEAR ALL
                </button>
              )}
            </div>
          )}

          {/* Zoom +/- buttons */}
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex flex-col gap-1 z-10">
            <button className="w-8 h-8 bg-[#0B1020] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] flex items-center justify-center hover:border-[#7DD3FC] transition-colors"
              onClick={() => sceneRef.current?.zoomIn?.()} title="Zoom In">
              <ZoomIn className="w-4 h-4" />
            </button>
            <button className="w-8 h-8 bg-[#0B1020] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] flex items-center justify-center hover:border-[#7DD3FC] transition-colors"
              onClick={() => sceneRef.current?.zoomOut?.()} title="Zoom Out">
              <ZoomOut className="w-4 h-4" />
            </button>
          </div>

          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[9px] text-text-muted font-mono whitespace-nowrap z-10">
            LEFT drag orbit · WHEEL zoom · RIGHT drag pan · pick MEASURE or a TACTICAL tool to place in 3D
          </div>

          {tools.evacuating && evacuationResult && (() => {
            const targetSec = Math.max(5, Math.ceil(evacuationResult.timeSeconds));
            const cleared = evacElapsedSec >= targetSec - 0.1;
            return (
              <div className="absolute top-2 right-14 z-10 hud-panel px-3 py-2 border-[#FF4D4D]">
                <div className="hud-label text-[#FF4D4D] text-xs">
                  {cleared ? '✓ BUILDING CLEARED' : '🚨 EVACUATING (LIVE EGRESS)'}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-[#FF4D4D] font-mono text-lg font-bold">
                    {evacElapsedSec.toFixed(1)}s
                  </span>
                  <span className="text-[10px] text-text-muted font-mono">
                    / {targetSec}s target
                  </span>
                </div>
                <div className="text-[9px] text-text-muted font-mono">
                  {evacuationResult.exitsUsed} exit(s) · {occupancy?.totalOccupants ?? 0} occupants
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* ── Floor plan modal ── */}
      {tools.plan && floorLayouts.length > 0 && (
        <FloorPlanSVG
          floorLayouts={floorLayouts}
          buildingName={site.name}
          buildingW={buildingW}
          buildingD={buildingD}
          onClose={() => setTool('plan', false)}
        />
      )}

      {/* ── Dossier modal ── */}
      {showDossier && (
        <SiteDossier
          site={site}
          occupancy={occupancy}
          assessment={assessment}
          weather={weather}
          floorLayouts={floorLayouts}
          exits={exits}
          onClose={() => setShowDossier(false)}
        />
      )}
    </div>
  );
};

export default SiteViewerPage;
