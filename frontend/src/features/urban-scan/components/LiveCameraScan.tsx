/**
 * LiveCameraScan.tsx — Mobile-friendly live camera capture (getUserMedia)
 * Records JPEG frames and dispatches them to the existing Smart Scan
 * photogrammetry pipeline (/api/scans/upload + /api/scans/process).
 */
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Upload, Square, Play, CheckCircle2, AlertTriangle } from 'lucide-react';
import { photogrammetryAPI, projectsAPI } from '@/lib/api';

interface ProjectOption {
  id: number;
  name: string;
}

const LiveCameraScan: React.FC = () => {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [frames, setFrames] = useState<{ blob: Blob; url: string }[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [projectId, setProjectId] = useState<number | ''>('');
  const [scanTitle, setScanTitle] = useState('Urban Field Capture');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [createdScanId, setCreatedScanId] = useState<number | null>(null);

  useEffect(() => {
    projectsAPI.list()
      .then((res) => {
        const list = res.data?.projects ?? res.data ?? [];
        if (Array.isArray(list) && list.length > 0) {
          setProjects(list);
          setProjectId(list[0].id);
        }
      })
      .catch(() => {});

    navigator.mediaDevices?.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    })
      .then((stream) => {
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraReady(true);
      })
      .catch((err) => {
        setCameraError(err?.message || 'Camera unavailable or permission denied');
      });

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const captureSingleFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      setFrames((prev) => [...prev.slice(-29), { blob, url }]);
    }, 'image/jpeg', 0.88);
  };

  const toggleBurstRecording = () => {
    if (recording) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
      setRecording(false);
    } else {
      captureSingleFrame();
      timerRef.current = window.setInterval(captureSingleFrame, 800);
      setRecording(true);
    }
  };

  const handleUploadToPhotogrammetry = async () => {
    if (!projectId || frames.length === 0) return;
    setUploading(true);
    setStatusMsg(null);
    try {
      const files = frames.map((f, i) => new File([f.blob], `frame_${String(i + 1).padStart(3, '0')}.jpg`, { type: 'image/jpeg' }));
      const upRes = await photogrammetryAPI.upload(
        Number(projectId),
        scanTitle || 'Field Scan',
        files,
        'Ground',
        (pct) => setUploadProgress(pct)
      );
      const scanId = upRes.data?.id ?? upRes.data?.scan_id;
      if (scanId) {
        setCreatedScanId(scanId);
        await photogrammetryAPI.process(scanId).catch(() => {});
        setStatusMsg(`Uploaded ${files.length} frames -> Scan #${scanId} queued in Smart Scan photogrammetry pipeline.`);
      } else {
        setStatusMsg(`Uploaded ${files.length} frames successfully.`);
      }
    } catch (err: any) {
      setStatusMsg(err?.response?.data?.detail || 'Upload failed — verify backend connection & login session.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#050509] hud-grid-bg">
      <div className="flex items-center gap-3 px-4 py-2 bg-[#0B1020] border-b border-[rgba(125,211,252,0.2)]">
        <button onClick={() => navigate('/urban-scan')} className="hud-btn text-xs flex items-center gap-1 py-1 px-2">
          <ArrowLeft className="w-3 h-3" /> MY SITES
        </button>
        <span className="hud-label text-[#7DD3FC]">◉ LIVE CAMERA SCAN · PHOTOGRAMMETRY BRIDGE</span>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-4 p-4 overflow-y-auto">
        {/* Live Camera Feed */}
        <div className="lg:col-span-2 corner-bracket bg-[#0B1020] p-3 flex flex-col">
          <div className="relative flex-1 min-h-[300px] bg-black flex items-center justify-center overflow-hidden rounded-sm">
            {cameraError ? (
              <div className="text-center p-6 space-y-2">
                <AlertTriangle className="w-8 h-8 text-[#F5A623] mx-auto" />
                <p className="hud-label text-[#F5A623]">CAMERA UNAVAILABLE</p>
                <p className="text-xs text-text-muted">{cameraError}</p>
              </div>
            ) : (
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            )}
            <canvas ref={canvasRef} className="hidden" />

            {/* HUD reticle overlay */}
            {cameraReady && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-36 h-36 border border-[rgba(125,211,252,0.45)] relative">
                  <div className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-[#7DD3FC]" />
                  <div className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-[#7DD3FC]" />
                  <div className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-[#7DD3FC]" />
                  <div className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-[#7DD3FC]" />
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-3">
            <button
              onClick={captureSingleFrame}
              disabled={!cameraReady}
              className="hud-btn flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-40"
            >
              <Camera className="w-3.5 h-3.5" /> SNAP FRAME
            </button>
            <button
              onClick={toggleBurstRecording}
              disabled={!cameraReady}
              className={recording ? 'hud-btn-red flex items-center gap-1.5 px-3 py-1.5 text-xs' : 'hud-btn-amber flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-40'}
            >
              {recording ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {recording ? 'STOP BURST CAPTURE' : 'AUTO CAPTURE (0.8s)'}
            </button>
            <span className="ml-auto hud-mono text-xs text-[#7DD3FC]">
              {frames.length} / 30 FRAMES BUFFERED
            </span>
          </div>
        </div>

        {/* Upload & Dispatch Panel */}
        <div className="corner-bracket bg-[#0B1020] p-4 flex flex-col gap-3">
          <p className="hud-label text-[#7DD3FC]">DISPATCH TO SMART SCAN 3D</p>

          <div>
            <label className="hud-label text-[9px] text-text-muted block mb-1">SCAN TITLE</label>
            <input
              value={scanTitle}
              onChange={(e) => setScanTitle(e.target.value)}
              className="w-full bg-[#0E1428] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] text-xs px-2 py-1.5 font-mono"
            />
          </div>

          <div>
            <label className="hud-label text-[9px] text-text-muted block mb-1">TARGET PROJECT</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(Number(e.target.value))}
              className="w-full bg-[#0E1428] border border-[rgba(125,211,252,0.3)] text-[#7DD3FC] text-xs px-2 py-1.5 font-mono"
            >
              {projects.length === 0 && <option value="">No project available (login required)</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          {/* Thumbnails */}
          <div className="grid grid-cols-4 gap-1 max-h-40 overflow-y-auto bg-[#0E1428] p-2 border border-[rgba(125,211,252,0.12)]">
            {frames.length === 0 ? (
              <p className="col-span-4 text-[10px] text-text-muted text-center py-6">Capture frames to begin</p>
            ) : (
              frames.map((f, idx) => (
                <img key={idx} src={f.url} alt={`Frame ${idx + 1}`} className="w-full h-12 object-cover border border-[rgba(125,211,252,0.2)]" />
              ))
            )}
          </div>

          <button
            onClick={handleUploadToPhotogrammetry}
            disabled={uploading || frames.length === 0 || !projectId}
            className="hud-btn py-2 text-xs flex items-center justify-center gap-2 disabled:opacity-40"
          >
            <Upload className="w-3.5 h-3.5" />
            {uploading ? `UPLOADING ${uploadProgress}%…` : 'SEND TO PHOTOGRAMMETRY PIPELINE'}
          </button>

          {statusMsg && (
            <div className="p-2.5 bg-[rgba(125,211,252,0.08)] border border-[rgba(125,211,252,0.3)] text-[11px] font-mono text-[#7DD3FC] space-y-2">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{statusMsg}</span>
              </div>
              {createdScanId && (
                <button
                  onClick={() => navigate('/smart-scan')}
                  className="hud-btn w-full py-1 text-[10px]"
                >
                  OPEN IN SMART SCAN VIEWER →
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LiveCameraScan;
