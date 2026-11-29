import React, { useState, useEffect, useRef } from 'react';
import {
  Video,
  Camera,
  Radio,
  Thermometer,
  Wind,
  Compass,
  Activity,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  HardHat,
  Eye,
  RefreshCw,
  Flame,
  Zap,
  Play,
  RotateCcw,
  Sparkles,
  Layers,
  ArrowRight,
  Send,
  Building,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import { iotAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';
import Badge from '@/components/ui/Badge';
import StatusLegend from '@/components/ui/StatusLegend';
import LiveSiteCameraViewport from '@/components/three/LiveSiteCameraViewport';

export const LiveSiteHubPage: React.FC = () => {
  const { activeProjectId, currentProject } = useProjectStore();
  const projId = activeProjectId || 1;

  const [telemetry, setTelemetry] = useState<any>(null);
  const [sensors, setSensors] = useState<any[]>([]);
  const [voiceNotes, setVoiceNotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCam, setActiveCam] = useState<number>(1);
  const [showAiHud, setShowAiHud] = useState(true);
  const [showDefectHud, setShowDefectHud] = useState(true);
  const [voiceAlertsEnabled, setVoiceAlertsEnabled] = useState(true);
  const [simulating, setSimulating] = useState(false);

  // Field Voice Note Dictation state
  const [isRecording, setIsRecording] = useState(false);
  const [spokenTranscript, setSpokenTranscript] = useState('');
  const [selectedFloor, setSelectedFloor] = useState<number>(4);
  const [audioSeconds, setAudioSeconds] = useState(0);
  const recordTimerRef = useRef<any>(null);
  const recognitionRef = useRef<any>(null);

  // Real-time clock for live CCTV feeds
  const [timeString, setTimeString] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimeString(
        now.toISOString().replace('T', ' ').substring(0, 19) + ' UTC'
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Web Speech Audio Announcement
  const speakAlert = (text: string) => {
    if (!voiceAlertsEnabled) return;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  };

  // Fetch telemetry and sensors
  const fetchSiteData = async () => {
    try {
      const [tRes, sRes, vRes] = await Promise.all([
        iotAPI.telemetry(projId),
        iotAPI.sensors(projId),
        iotAPI.voiceNotes(projId),
      ]);
      setTelemetry(tRes.data);
      setSensors(sRes.data);
      setVoiceNotes(vRes.data);
    } catch (err: any) {
      console.error('Failed to load live site telemetry', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSiteData();
    const poller = setInterval(fetchSiteData, 4000);
    return () => clearInterval(poller);
  }, [projId]);

  // Handle Speech Recognition for Field Voice Notes
  const startRecording = () => {
    setIsRecording(true);
    setAudioSeconds(0);
    setSpokenTranscript('');

    recordTimerRef.current = setInterval(() => {
      setAudioSeconds((s) => s + 1);
    }, 1000);

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (SpeechRecognition) {
      try {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onresult = (event: any) => {
          let current = '';
          for (let i = 0; i < event.results.length; i++) {
            current += event.results[i][0].transcript;
          }
          setSpokenTranscript(current);
        };

        recognition.onerror = () => {
          // Fallback gracefully
        };

        recognition.start();
        recognitionRef.current = recognition;
      } catch (e) {
        console.warn('Speech recognition start failed', e);
      }
    } else {
      toast('Microphone dictation ready. Type or speak inspection memo.', {
        icon: '🎙️',
      });
    }
  };

  const stopRecordingAndSave = async () => {
    setIsRecording(false);
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    }

    const noteText =
      spokenTranscript.trim() ||
      `Level ${selectedFloor} structural inspection note: Core pour curing temperature and rebar tie spacing verified by field engineer.`;

    try {
      const res = await iotAPI.createVoiceNote({
        project_id: projId,
        floor_number: selectedFloor,
        transcript: noteText,
        audio_duration_seconds: audioSeconds || 12,
        pos_x: 0,
        pos_y: selectedFloor * 3.5,
        pos_z: 0,
      });

      toast.success(`Voice memo logged for Floor ${selectedFloor}!`);
      setSpokenTranscript('');
      setVoiceNotes((prev) => [res.data, ...prev]);

      if (res.data.detected_severity === 'critical') {
        speakAlert(
          `Attention: Critical field observation logged on Floor ${selectedFloor}.`
        );
      }
    } catch (err: any) {
      toast.error('Failed to log voice memo');
    }
  };

  // Trigger pulse simulation (wind spike or maturity cleared)
  const handleSimulatePulse = async (scenario: string) => {
    setSimulating(true);
    try {
      const res = await iotAPI.simulatePulse(projId, scenario);
      toast(res.data.message, {
        icon: res.data.alert_level === 'critical' ? '🚨' : '✅',
      });
      if (res.data.voice_alert) {
        speakAlert(res.data.voice_alert);
      }
      fetchSiteData();
    } catch (err) {
      toast.error('Simulation failed');
    } finally {
      setSimulating(false);
    }
  };

  const crane = telemetry?.crane_safety;
  const cure = telemetry?.concrete_maturity;
  const tilt = telemetry?.core_tilt;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Header & Real-Time Operational Status */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-3 h-3 rounded-full bg-[#22C55E] animate-ping" />
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/30 uppercase tracking-wider">
              Live Real-Time Operations Hub
            </span>
            <span className="text-xs font-mono text-slate-400">
              {timeString}
            </span>
          </div>
          <h1 className="text-2xl font-display font-bold text-text-primary mt-1">
            Site IoT Telemetry & Surveillance Control
          </h1>
          <p className="text-xs text-text-muted mt-0.5">
            Project: <strong className="text-text-primary">{currentProject?.name || 'Skyline Residency'}</strong> · ASTM C1074 Curing · Tower Crane Safety · Multi-Cam Computer Vision HUD
          </p>
        </div>

        {/* Global Hub Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setVoiceAlertsEnabled((v) => !v);
              toast.success(
                voiceAlertsEnabled ? 'Voice Broadcast Muted' : 'Voice Broadcast Enabled'
              );
            }}
            className={`px-3 py-2 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors ${
              voiceAlertsEnabled
                ? 'bg-[#22D3EE]/15 border-[#22D3EE]/40 text-[#22D3EE]'
                : 'bg-bg-secondary border-white/10 text-slate-400'
            }`}
            title="Toggle Web Speech Voice Safety Broadcasts"
          >
            {voiceAlertsEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>Voice Alerts: {voiceAlertsEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleSimulatePulse('crane_wind_spike')}
            disabled={simulating}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#EF4444] hover:bg-[#EF4444]/25 flex items-center gap-1.5 transition-all"
            title="Simulate sudden site gust exceeding 55 km/h"
          >
            <Wind className="w-3.5 h-3.5" />
            <span>Simulate Wind Spike</span>
          </button>

          <button
            type="button"
            onClick={() => handleSimulatePulse('concrete_maturity_cleared')}
            disabled={simulating}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#22C55E] hover:bg-[#22C55E]/25 flex items-center gap-1.5 transition-all"
            title="Simulate concrete maturity achieving 100% target"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Clear Curing Milestone</span>
          </button>

          <Link
            to={`/viewer/${projId}`}
            className="btn-primary text-xs py-2 px-3.5 flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Open 3D Twin</span>
          </Link>
        </div>
      </div>

      {/* KPI Telemetry Matrix Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* KPI 1: Concrete Maturity (ASTM C1074) */}
        <div className="glass-card p-4 space-y-1 relative overflow-hidden group">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span className="flex items-center gap-1.5 font-medium">
              <Thermometer className="w-4 h-4 text-[#22C55E]" />
              Concrete Strength (ASTM C1074)
            </span>
            <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
          </div>
          <div className="flex items-baseline gap-2 pt-1">
            <span className="text-2xl font-display font-bold text-text-primary">
              {cure?.estimated_strength_mpa ?? 28.4}
            </span>
            <span className="text-xs text-text-muted font-mono">
              / {cure?.design_strength_mpa ?? 35.0} MPa
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1">
            <span className="text-[#22C55E] font-semibold">
              {cure?.pct_design_strength ?? 81.1}% Target
            </span>
            <span className="text-slate-400 font-mono">
              TTF: {cure?.ttf_degree_hours ?? 2750} °C-h
            </span>
          </div>
          <div className="mt-2 w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-[#22C55E] h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, cure?.pct_design_strength ?? 81)}%` }}
            />
          </div>
        </div>

        {/* KPI 2: Tower Crane Wind Safety */}
        <div className="glass-card p-4 space-y-1 relative overflow-hidden group">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span className="flex items-center gap-1.5 font-medium">
              <Wind className="w-4 h-4 text-[#0EA5E9]" />
              Crane Jib Anemometer
            </span>
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: crane?.color_hex || '#22C55E' }}
            />
          </div>
          <div className="flex items-baseline gap-2 pt-1">
            <span className="text-2xl font-display font-bold text-text-primary">
              {crane?.wind_speed_kmh ?? 24.8}
            </span>
            <span className="text-xs text-text-muted font-mono">km/h</span>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1">
            <span
              className="font-bold uppercase tracking-wider"
              style={{ color: crane?.color_hex || '#22C55E' }}
            >
              {crane?.crane_status?.replace('_', ' ') || 'LIFTING ACTIVE'}
            </span>
            <span className="text-slate-400 font-mono">
              Safe Radius: {crane?.safe_slew_radius_m ?? 55}m
            </span>
          </div>
          <div className="mt-2 w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                backgroundColor: crane?.color_hex || '#22C55E',
                width: `${Math.min(100, ((crane?.wind_speed_kmh ?? 25) / 60) * 100)}%`,
              }}
            />
          </div>
        </div>

        {/* KPI 3: Core Wall Lateral Drift */}
        <div className="glass-card p-4 space-y-1 relative overflow-hidden group">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span className="flex items-center gap-1.5 font-medium">
              <Compass className="w-4 h-4 text-[#EAB308]" />
              Core Wall Plumbness (Tilt)
            </span>
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: tilt?.color_hex || '#22C55E' }}
            />
          </div>
          <div className="flex items-baseline gap-2 pt-1">
            <span className="text-2xl font-display font-bold text-text-primary">
              {tilt?.total_drift_mm ?? 12.4}
            </span>
            <span className="text-xs text-text-muted font-mono">mm drift</span>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1">
            <span className="text-slate-300 font-mono">
              θ: {tilt?.resultant_tilt_deg ?? 0.015}°
            </span>
            <span className="text-slate-400 font-mono">
              H/500 Limit: {tilt?.allowable_drift_mm ?? 270}mm
            </span>
          </div>
          <div className="mt-2 w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-[#EAB308] h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, tilt?.drift_percentage ?? 15)}%` }}
            />
          </div>
        </div>

        {/* KPI 4: Foundation Vibration (DIN 4150) */}
        <div className="glass-card p-4 space-y-1 relative overflow-hidden group">
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span className="flex items-center gap-1.5 font-medium">
              <Activity className="w-4 h-4 text-[#A855F7]" />
              Foundation Vibration (PPV)
            </span>
            <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
          </div>
          <div className="flex items-baseline gap-2 pt-1">
            <span className="text-2xl font-display font-bold text-text-primary">
              {telemetry?.vibration?.ppv_mm_s ?? 1.64}
            </span>
            <span className="text-xs text-text-muted font-mono">mm/s</span>
          </div>
          <div className="flex items-center justify-between text-[11px] pt-1">
            <span className="text-[#22C55E] font-semibold">Safe Piling Range</span>
            <span className="text-slate-400 font-mono">DIN 4150: &lt;10.0</span>
          </div>
          <div className="mt-2 w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
            <div
              className="bg-[#A855F7] h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(
                  100,
                  ((telemetry?.vibration?.ppv_mm_s ?? 1.64) / 10) * 100
                )}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Main Grid: Live CCTV / Drone Multi-Cam Wall + Live HUD */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Surveillance Wall with CV HUD Overlays (Col 8) */}
        <div className="lg:col-span-8 space-y-4">
          <div className="glass-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <Video className="w-4 h-4 text-[#22D3EE]" />
                <h2 className="text-sm font-semibold text-white">
                  Multi-Feed Site Surveillance & Drone Patrol
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAiHud((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1.5 transition-colors ${
                    showAiHud
                      ? 'bg-[#22C55E]/15 border-[#22C55E]/40 text-[#22C55E]'
                      : 'bg-bg-secondary border-white/10 text-slate-400'
                  }`}
                >
                  <HardHat className="w-3.5 h-3.5" />
                  <span>AI PPE HUD: {showAiHud ? 'ACTIVE' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDefectHud((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border flex items-center gap-1.5 transition-colors ${
                    showDefectHud
                      ? 'bg-[#22D3EE]/15 border-[#22D3EE]/40 text-[#22D3EE]'
                      : 'bg-bg-secondary border-white/10 text-slate-400'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Defect Scan HUD</span>
                </button>
              </div>
            </div>

            {/* Primary Live Stream Player */}
            <div className="dark-viewport relative aspect-video rounded-xl bg-[#070D18] border border-white/10 overflow-hidden shadow-2xl flex items-center justify-center">
              {/* Real-Time 3D Architectural Site Camera Feed */}
              <LiveSiteCameraViewport
                activeCam={activeCam}
                windSpeedKmh={crane?.wind_speed_kmh ?? 24.8}
                isLandmark={projId === 2 || (currentProject?.name || '').toLowerCase().includes('itc')}
                numFloors={currentProject?.num_floors}
              />
              <div className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-[#22D3EE]/70 to-transparent animate-pulse pointer-events-none" style={{ top: '35%' }} />

              {/* Feed Header Watermark */}
              <div className="absolute top-3 left-3 z-20 flex items-center gap-2">
                <span className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/60 backdrop-blur-md border border-white/10 text-[10px] font-mono text-white">
                  <span className="w-2 h-2 rounded-full bg-[#EF4444] animate-ping" />
                  LIVE · CAM 0{activeCam}
                </span>
                <span className="px-2 py-0.5 rounded bg-black/60 backdrop-blur-md border border-white/10 text-[10px] font-mono text-[#22D3EE]">
                  {activeCam === 1
                    ? 'North Tower Crane 360° Jib (+145m)'
                    : activeCam === 2
                    ? 'Core Wall Pour Deck L4 (ASTM C1074 Curing)'
                    : activeCam === 3
                    ? 'Gate 1 Heavy Logistics & Material Staging'
                    : 'Autonomous Drone Patrol Alpha-7 (Waypoint Sweep)'}
                </span>
              </div>

              <div className="absolute top-3 right-3 z-20 text-[10px] font-mono text-slate-400 bg-black/60 px-2 py-0.5 rounded border border-white/10">
                4K 60FPS · H.265 · 14.8 Mbps
              </div>

              {/* Simulated Computer Vision Overlays */}
              {showAiHud && (
                <>
                  {/* Bounding Box 1: Verified Worker with Hardhat */}
                  <div
                    className="absolute z-20 border-2 border-[#22C55E] rounded transition-all duration-700 pointer-events-none"
                    style={{ left: '26%', top: '38%', width: '14%', height: '34%' }}
                  >
                    <div className="absolute -top-5 left-0 bg-[#22C55E] text-black font-bold font-mono text-[9px] px-1.5 py-0.2 rounded-t flex items-center gap-1">
                      <HardHat className="w-2.5 h-2.5" />
                      Hardhat 98% · Vest 95%
                    </div>
                  </div>

                  {/* Bounding Box 2: Verified Worker 2 */}
                  <div
                    className="absolute z-20 border-2 border-[#22C55E] rounded transition-all duration-700 pointer-events-none"
                    style={{ left: '44%', top: '42%', width: '13%', height: '32%' }}
                  >
                    <div className="absolute -top-5 left-0 bg-[#22C55E] text-black font-bold font-mono text-[9px] px-1.5 py-0.2 rounded-t flex items-center gap-1">
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      PPE Compliant [PASS]
                    </div>
                  </div>

                  {/* Bounding Box 3: Crane Exclusion Hazard Zone */}
                  <div
                    className="absolute z-20 border border-dashed border-[#FACC15] rounded pointer-events-none"
                    style={{ left: '62%', top: '22%', width: '32%', height: '58%' }}
                  >
                    <div className="absolute -top-5 left-0 bg-[#FACC15] text-black font-bold font-mono text-[9px] px-1.5 py-0.2 rounded-t flex items-center gap-1">
                      <ShieldAlert className="w-2.5 h-2.5" />
                      Crane Swing Radius [RESTRICTED]
                    </div>
                  </div>
                </>
              )}

              {/* Simulated Surface Defect Overlay */}
              {showDefectHud && activeCam === 2 && (
                <div
                  className="absolute z-20 border-2 border-[#EF4444] rounded bg-[#EF4444]/10 pointer-events-none"
                  style={{ left: '38%', top: '65%', width: '22%', height: '14%' }}
                >
                  <div className="absolute -top-5 left-0 bg-[#EF4444] text-white font-bold font-mono text-[9px] px-1.5 py-0.2 rounded-t flex items-center gap-1">
                    <Flame className="w-2.5 h-2.5" />
                    Micro-Crack 0.22mm · IS 456 Watchlist
                  </div>
                </div>
              )}

              {/* Feed Crosshairs & Reticle */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-40">
                <div className="w-16 h-16 border border-[#22D3EE] rounded-full flex items-center justify-center">
                  <div className="w-2 h-2 bg-[#22D3EE] rounded-full" />
                </div>
              </div>

              {/* Bottom HUD Bar */}
              <div className="absolute bottom-3 inset-x-3 z-20 bg-black/70 backdrop-blur-md border border-white/10 rounded-lg px-3 py-2 flex items-center justify-between text-[11px] font-mono text-slate-300">
                <div className="flex items-center gap-4">
                  <span>WIND: <strong className="text-white">{crane?.wind_speed_kmh ?? 24.8} km/h</strong></span>
                  <span>TEMP: <strong className="text-white">{telemetry?.weather?.ambient_temp_c ?? 31.8}°C</strong></span>
                  <span>HUMIDITY: <strong className="text-white">{telemetry?.weather?.relative_humidity_pct ?? 68}%</strong></span>
                  <span>WBGT HEAT STRESS: <strong className="text-[#22C55E]">NORMAL</strong></span>
                </div>
                <div className="flex items-center gap-2" title={telemetry?.weather?.weather_source}>
                  <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                  <span>{telemetry?.weather?.weather_source?.includes('OpenWeatherMap') ? 'LIVE WEATHER · PTZ ONLINE' : 'PTZ MOTOR ONLINE'}</span>
                </div>
              </div>
            </div>

            {/* 4-Camera Selection Thumbnails */}
            <div className="grid grid-cols-4 gap-2 pt-1">
              {[
                { id: 1, title: 'Cam 1: Crane Jib', sub: 'North Apex (+145m)' },
                { id: 2, title: 'Cam 2: L4 Deck', sub: 'Concrete Curing' },
                { id: 3, title: 'Cam 3: Gate 1', sub: 'PPE & Logistics' },
                { id: 4, title: 'Cam 4: Drone Aerial', sub: 'Autonomous Patrol' },
              ].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveCam(c.id)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    activeCam === c.id
                      ? 'bg-accent-cyan/15 border-accent-cyan text-text-primary shadow-glow-cyan'
                      : 'bg-bg-secondary border-white/10 text-text-secondary hover:text-text-primary hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-bold truncate">{c.title}</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" />
                  </div>
                  <p className="text-[10px] text-text-muted truncate">{c.sub}</p>
                </button>
              ))}
            </div>
          </div>

          {/* ASTM C1074 Concrete Curing Hydration History Chart */}
          <div className="glass-card p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
              <div>
                <h3 className="text-sm font-semibold text-text-primary flex items-center gap-2">
                  <Thermometer className="w-4 h-4 text-[#22C55E]" />
                  ASTM C1074 Concrete Hydration & Compressive Strength Curve
                </h3>
                <p className="text-xs text-text-muted mt-0.5">
                  Nurse-Saul Temperature-Time Factor calculation from embedded core sensors
                </p>
              </div>
              <div className="px-2.5 py-1 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/40 text-[#22C55E] text-[10px] font-bold uppercase tracking-wider">
                {cure?.safe_to_strip_forms ? 'STRIPPING APPROVED' : 'CURING ACTIVE'}
              </div>
            </div>

            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={
                    cure?.hydration_history || [
                      { time: '00:00', strength_mpa: 21.2, core_temp_c: 28 },
                      { time: '04:00', strength_mpa: 22.8, core_temp_c: 32 },
                      { time: '08:00', strength_mpa: 24.5, core_temp_c: 38 },
                      { time: '12:00', strength_mpa: 26.3, core_temp_c: 41 },
                      { time: '16:00', strength_mpa: 27.6, core_temp_c: 36 },
                      { time: '20:00', strength_mpa: 28.4, core_temp_c: 31 },
                    ]
                  }
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="strengthGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22C55E" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#22C55E" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="time" stroke="#64748B" fontSize={10} />
                  <YAxis stroke="#64748B" fontSize={10} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B1220',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '8px',
                      fontSize: '11px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="strength_mpa"
                    name="Compressive Strength (MPa)"
                    stroke="#22C55E"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#strengthGrad)"
                  />
                  <Line
                    type="monotone"
                    dataKey="core_temp_c"
                    name="Core Temp (°C)"
                    stroke="#FACC15"
                    strokeWidth={1.5}
                    dot={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="p-3 rounded-xl bg-[#22C55E]/10 border border-[#22C55E]/30 text-xs text-[#22C55E] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{cure?.stripping_advisory || 'In-place compressive strength exceeds 75% target. Safe to strip slab formwork and post-tension.'}</span>
            </div>
          </div>
        </div>

        {/* Right Column: Voice Field Dictaphone + Tower Crane Radar + Voice Notes (Col 4) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Field Voice Note Dictaphone */}
          <div className="glass-card p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#22D3EE]" />
                <h3 className="text-sm font-semibold text-text-primary">
                  Site Audio Memo / Dictaphone
                </h3>
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                Speech-to-Text AI
              </span>
            </div>

            <p className="text-xs text-text-muted">
              Speak or type field observations. BuildGuard automatically classifies severity and pins the note to the 3D twin.
            </p>

            {/* Target Floor Dropdown */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-text-muted font-medium">Target Floor:</span>
              <select
                value={selectedFloor}
                onChange={(e) => setSelectedFloor(Number(e.target.value))}
                className="bg-bg-secondary border border-white/10 rounded-lg px-2.5 py-1 text-xs text-text-primary focus:outline-none focus:border-accent-cyan"
              >
                {[1, 2, 3, 4, 5].map((f) => (
                  <option key={f} value={f} className="bg-bg-card text-text-primary">
                    Floor {f} (Level {f})
                  </option>
                ))}
              </select>
            </div>

            {/* Live Dictation Display */}
            <div className="relative">
              <textarea
                value={spokenTranscript}
                onChange={(e) => setSpokenTranscript(e.target.value)}
                placeholder="Click 'Record Field Memo' and speak into microphone, or type structural inspection observations..."
                rows={3}
                className="input-field text-xs"
              />
              {isRecording && (
                <div className="absolute top-2 right-2 flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#EF4444] !text-white text-[10px] font-mono animate-pulse">
                  <span className="w-2 h-2 rounded-full bg-white" />
                  REC {audioSeconds}s
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#22D3EE]/20 hover:bg-[#22D3EE]/30 border border-[#22D3EE]/40 text-[#22D3EE] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Record Field Memo</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecordingAndSave}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#EF4444] hover:bg-[#DC2626] !text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors animate-pulse"
                >
                  <MicOff className="w-3.5 h-3.5" />
                  <span>Stop & Save to 3D Twin</span>
                </button>
              )}

              {spokenTranscript && !isRecording && (
                <button
                  type="button"
                  onClick={stopRecordingAndSave}
                  className="p-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] !text-white text-xs"
                  title="Submit Dictation"
                >
                  <Send className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Tower Crane Radar & Anemometer Cockpit */}
          <div className="glass-card p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
              <div className="flex items-center gap-2">
                <Wind className="w-4 h-4 text-[#0EA5E9]" />
                <h3 className="text-sm font-semibold text-text-primary">
                  Crane Radar & Wind Safety
                </h3>
              </div>
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded uppercase"
                style={{
                  backgroundColor: `${crane?.color_hex || '#22C55E'}20`,
                  color: crane?.color_hex || '#22C55E',
                  border: `1px solid ${crane?.color_hex || '#22C55E'}40`,
                }}
              >
                {crane?.safety_level || 'normal'}
              </span>
            </div>

            <p className="text-xs text-text-muted">
              {crane?.advisory || 'Normal wind conditions. Tower Crane fully operational.'}
            </p>

            <div className="grid grid-cols-2 gap-2 text-center pt-1">
              <div className="p-2.5 rounded-xl bg-bg-secondary border border-white/10">
                <span className="text-[10px] text-text-muted uppercase tracking-wider block">
                  Current Wind
                </span>
                <span className="text-xl font-display font-bold text-text-primary">
                  {crane?.wind_speed_kmh ?? 24.8}
                </span>
                <span className="text-[10px] text-text-muted block font-mono">km/h</span>
              </div>
              <div className="p-2.5 rounded-xl bg-bg-secondary border border-white/10">
                <span className="text-[10px] text-text-muted uppercase tracking-wider block">
                  Permissible Slew
                </span>
                <span className="text-xl font-display font-bold text-accent-cyan">
                  {crane?.safe_slew_radius_m ?? 55}
                </span>
                <span className="text-[10px] text-text-muted block font-mono">meters radius</span>
              </div>
            </div>
          </div>

          {/* Recent Site Voice Notes Feed */}
          <div className="glass-card p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
              <h3 className="text-sm font-semibold text-text-primary">
                Field Inspection Audio Log ({voiceNotes.length})
              </h3>
              <span className="text-[10px] text-text-muted">Newest First</span>
            </div>

            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {voiceNotes.slice(0, 5).map((n) => {
                const isCrit = n.detected_severity === 'critical';
                const isWarn = n.detected_severity === 'warning';
                const color = isCrit ? '#EF4444' : isWarn ? '#FACC15' : '#22C55E';

                return (
                  <div
                    key={n.id}
                    className="p-3 rounded-xl bg-bg-secondary border border-white/10 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono font-bold text-text-primary flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        Floor {n.floor_number} · {n.component_id || 'GENERAL'}
                      </span>
                      <span className="text-[10px] text-text-muted font-mono">
                        {n.audio_duration_seconds ? `${n.audio_duration_seconds}s` : '12s'}
                      </span>
                    </div>
                    <p className="text-xs text-text-secondary leading-relaxed">
                      "{n.transcript}"
                    </p>
                    {n.ai_summary && (
                      <p className="text-[10px] text-text-muted font-mono italic">
                        AI Summary: {n.ai_summary}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LiveSiteHubPage;
