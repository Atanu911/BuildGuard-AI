import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building,
  LucideIcon,
  FileCheck2,
  Camera,
  Video,
  Aperture,
  ScanLine,
  Trash2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { photogrammetryAPI, projectsAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';

interface UploadResultMetric {
  label: string;
  value: (result: any) => string;
  mono?: boolean;
  highlightSuccess?: boolean;
}

interface UploadWorkspaceProps {
  badgeText: string;
  badgeVariant: 'cyan' | 'purple';
  title: string;
  subtitle: string;
  accept: string;
  formats: string[];
  dropzoneHint: string;
  buttonLabel: string;
  successTitle: string;
  pipelineSteps: string[];
  nextLinkLabel: string;
  nextLinkTo: (projectId: number) => string;
  DropIcon: LucideIcon;
  ActionIcon: LucideIcon;
  uploadFn: (
    projectId: number,
    file: File,
    onProgress: (p: number) => void
  ) => Promise<{ data: any }>;
  listFn: (projectId: number) => Promise<{ data: any[] }>;
  resultMetrics: UploadResultMetric[];
}

export const UploadWorkspace: React.FC<UploadWorkspaceProps> = ({
  badgeText,
  badgeVariant,
  title,
  subtitle,
  accept,
  formats,
  dropzoneHint,
  buttonLabel,
  successTitle,
  pipelineSteps,
  nextLinkLabel,
  nextLinkTo,
  DropIcon,
  ActionIcon,
  uploadFn,
  listFn,
  resultMetrics,
}) => {
  const [searchParams] = useSearchParams();
  const urlProjectId = Number(searchParams.get('projectId')) || 0;
  const initialMode = searchParams.get('mode') === 'camera' ? 'camera' : 'lidar';
  const { currentProject, activeProjectId, setCurrentProject, fetchProjects } = useProjectStore();
  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(
    urlProjectId || currentProject?.id || activeProjectId || 1
  );
  const [captureTab, setCaptureTab] = useState<'lidar' | 'camera'>(initialMode);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Polycam Camera Capture + Video & Authenticity Photos state
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [recordingVideo, setRecordingVideo] = useState(false);
  const [polycamStage, setPolycamStage] = useState<string | null>(null);
  const [polycamResult, setPolycamResult] = useState<any>(null);
  const [processingPolycam, setProcessingPolycam] = useState(false);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);

  useEffect(() => {
    setCaptureTab(searchParams.get('mode') === 'camera' ? 'camera' : 'lidar');
  }, [searchParams]);

  useEffect(() => {
    return () => {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopAppCamera = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecordingVideo(false);
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    setCameraOpen(false);
  };

  const handleToggleAppCamera = async () => {
    if (cameraOpen) {
      stopAppCamera();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('Camera API unavailable here — upload a site video and authenticity photos below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream;
          videoPreviewRef.current.play().catch(() => {});
        }
      });
    } catch {
      toast.error('Camera permission blocked or no camera detected — upload video/photos directly below.');
    }
  };

  const handleToggleVideoRecord = () => {
    const stream = cameraStreamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      toast.error('Video recording unavailable in this browser; upload MP4/MOV/WEBM below.');
      return;
    }
    if (recordingVideo && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecordingVideo(false);
      return;
    }
    recordedChunksRef.current = [];
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime });
    mediaRecorderRef.current = rec;
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };
    rec.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
      if (blob.size > 0) {
        const vid = new File([blob], `polycam_walkthrough_${Date.now()}.webm`, { type: 'video/webm' });
        setMediaFiles((prev) => [...prev, vid]);
        toast.success('Walkthrough video recorded & staged!');
      }
    };
    rec.start(250);
    setRecordingVideo(true);
    toast('Recording physical building walkthrough video...', { icon: '🎥' });
  };

  const handleCaptureAuthenticityPhoto = () => {
    const vid = videoPreviewRef.current;
    if (!vid || vid.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth;
    canvas.height = vid.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const idx = mediaFiles.length + 1;
        const shot = new File([blob], `authenticity_photo_${idx}_${Date.now()}.jpg`, { type: 'image/jpeg' });
        setMediaFiles((prev) => [...prev, shot]);
        toast.success(`Captured authenticity photo #${idx}`);
      },
      'image/jpeg',
      0.92
    );
  };

  const handlePolycamUploadAndReconstruct = async () => {
    if (mediaFiles.length === 0) {
      toast.error('Record or select a building video and/or authenticity photos first.');
      return;
    }
    setProcessingPolycam(true);
    setError(null);
    setPolycamResult(null);
    setProgress(0);
    setPolycamStage('Uploading building video & authenticity photos to Polycam bridge...');
    try {
      const upRes = await photogrammetryAPI.upload(
        selectedProjectId,
        'Polycam Camera Walkthrough Scan',
        mediaFiles,
        'Site Walkthrough',
        (p) => setProgress(p)
      );
      const job = upRes.data;
      setPolycamStage('Extracting keyframes & submitting to Polycam 3D reconstruction...');
      await photogrammetryAPI.process(job.id);

      let latest: any = job;
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 900));
        const stRes = await photogrammetryAPI.status(job.id);
        latest = stRes.data;
        if (latest.status === 'extracting_frames') {
          setPolycamStage('Extracting sharp video keyframes & combining authenticity photos...');
        } else if (latest.status === 'matching_features') {
          setPolycamStage('Running multi-view feature matching...');
        } else if (latest.status === 'reconstructing') {
          setPolycamStage('Running Polycam 3D point cloud reconstruction...');
        } else if (latest.status === 'completed' || latest.status === 'failed') {
          break;
        }
      }

      fetchProjects().catch(() => {});
      localStorage.setItem('bg_last_upload_sync', `${selectedProjectId}:${Date.now()}`);
      window.dispatchEvent(
        new CustomEvent('buildguard:upload-updated', { detail: { projectId: selectedProjectId, kind: 'scan' } })
      );

      if (latest.status === 'failed') {
        const msg = latest.error_message || 'Polycam camera reconstruction failed.';
        setError(msg);
        toast.error(msg);
      } else if (latest.status === 'completed') {
        setPolycamResult(latest);
        setMediaFiles([]);
        stopAppCamera();
        toast.success(
          `Polycam reconstructed ${(latest.point_count || 0).toLocaleString()} 3D points — ready for BIM comparison!`
        );
      }
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Camera capture upload failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setProcessingPolycam(false);
      setPolycamStage(null);
    }
  };

  useEffect(() => {
    projectsAPI
      .list()
      .then((res) => {
        const list = res.data || [];
        setProjects(list);
        const preferred = urlProjectId || currentProject?.id || activeProjectId;
        if (preferred) {
          setSelectedProjectId(preferred);
          const match = list.find((p: any) => p.id === preferred);
          if (match) setCurrentProject(match);
        } else if (list.length > 0 && !selectedProjectId) {
          setSelectedProjectId(list[0].id);
        }
      })
      .catch(() => {});
  }, [urlProjectId, currentProject?.id]);

  const handleFilePick = (picked: File | null) => {
    setFile(picked);
    setResult(null);
    setError(null);
    setProgress(0);
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setError(null);
    setResult(null);
    setProgress(0);
    try {
      const res = await uploadFn(selectedProjectId, file, (p) => setProgress(p));
      let latest = res.data;
      setResult(latest);
      toast.success(`Uploaded ${file.name} — processing point cloud...`);

      // Poll until background scan worker settles ('completed' or 'failed')
      for (let attempt = 0; attempt < 60; attempt++) {
        if (latest?.processing_status === 'completed' || latest?.processing_status === 'failed') {
          break;
        }
        await new Promise((r) => setTimeout(r, 1000));
        try {
          const listRes = await listFn(selectedProjectId);
          const updated = (listRes.data || []).find((item: any) => item.id === latest.id);
          if (updated) {
            latest = updated;
            setResult(updated);
          }
        } catch {
          break;
        }
      }

      fetchProjects().catch(() => {});
      localStorage.setItem('bg_last_upload_sync', `${selectedProjectId}:${Date.now()}`);
      window.dispatchEvent(new CustomEvent('buildguard:upload-updated', { detail: { projectId: selectedProjectId, kind: 'scan' } }));

      if (latest?.processing_status === 'failed') {
        const failMsg = `Processing failed for ${file.name}. Verify it is an uncompressed binary .LAS/.PLY/.PCD file.`;
        setError(failMsg);
        setResult(null);
        toast.error(failMsg);
      } else if (latest?.processing_status === 'completed') {
        toast.success(`Preprocessed ${(latest.original_point_count || 0).toLocaleString()} points cleanly`);
      }
    } catch (err: any) {
      const msg = err.response?.data?.detail || 'Upload failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  };

  const badgeStyle =
    badgeVariant === 'purple'
      ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:bg-[#A3E635]/15 dark:border-[#A3E635]/35 dark:text-[#A3E635]'
      : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:bg-[#A3E635]/15 dark:border-[#A3E635]/35 dark:text-[#A3E635]';

  return (
    <div className="max-w-3xl mx-auto space-y-6 page-enter">
      <div className="flex items-center justify-between gap-3">
        <Link
          to={`/viewer/${selectedProjectId}`}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/80 dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 text-xs font-semibold text-text-primary hover:border-emerald-500/50 dark:hover:border-[#A3E635]/50 hover:text-emerald-700 dark:hover:text-[#A3E635] transition-all duration-150 hover:scale-[1.03] active:scale-[0.97]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Scan &amp; Compare</span>
        </Link>
        <Link
          to={`/upload/bim?projectId=${selectedProjectId}`}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/80 dark:bg-white/[0.06] border border-slate-200 dark:border-white/15 text-xs font-semibold text-text-secondary hover:text-text-primary hover:border-emerald-400/50 transition-all duration-150 hover:scale-[1.03] active:scale-[0.97]"
        >
          <span>Switch to BIM Upload</span>
          <ArrowRight className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" />
        </Link>
      </div>

      <div className="text-center space-y-2">
        <span className={`inline-block px-3.5 py-1 rounded-full border text-xs font-semibold ${badgeStyle}`}>
          {badgeText}
        </span>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary tracking-tight">
          {title}
        </h1>
        <p className="text-sm text-text-muted max-w-xl mx-auto">{subtitle}</p>
      </div>

      {/* Pipeline Preview Strip */}
      <div className="grid grid-cols-3 gap-3">
        {pipelineSteps.map((step, i) => {
          const done = Boolean(result) || (uploading && progress > (i + 1) * 30);
          return (
            <div
              key={step}
              className={`surface-card px-3.5 py-3 flex items-center gap-2.5 text-xs transition-all hover:-translate-y-0.5 ${
                done ? 'border-emerald-500/40 dark:border-[#A3E635]/40' : ''
              }`}
            >
              <span
                className={`w-6 h-6 rounded-lg font-mono text-[11px] font-bold flex items-center justify-center shrink-0 ${
                  done
                    ? 'bg-emerald-500/20 text-emerald-700 dark:bg-[#A3E635]/20 dark:text-[#A3E635]'
                    : 'bg-emerald-500/12 text-emerald-700 dark:bg-[#A3E635]/15 dark:text-[#A3E635]'
                }`}
              >
                {i + 1}
              </span>
              <span className="font-semibold text-text-primary truncate">{step}</span>
            </div>
          );
        })}
      </div>

      <div className="glass-card p-6 sm:p-8 space-y-6">
        {/* Target Project Selector */}
        <div>
          <label className="block text-xs font-semibold text-text-secondary mb-1.5">
            Target Construction Project
          </label>
          <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-white/80 dark:bg-bg-secondary border border-slate-200 dark:border-white/12 rounded-xl focus-within:border-emerald-500/55 dark:focus-within:border-[#A3E635]/55 transition-colors">
            <Building className="w-4 h-4 text-emerald-600 dark:text-[#A3E635] shrink-0" />
            <select
              value={selectedProjectId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                setSelectedProjectId(nextId);
                const match = projects.find((p) => p.id === nextId);
                if (match) setCurrentProject(match);
              }}
              className="w-full bg-transparent text-xs font-semibold text-text-primary focus:outline-none cursor-pointer"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id} className="bg-bg-card text-text-primary">
                  {p.name} ({p.location || 'Active'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Mode Switcher: LiDAR File (.LAS/.LAZ) vs In-App Camera / Video + Photos (Polycam) */}
        <div className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-slate-100/90 dark:bg-white/[0.05] border border-slate-200 dark:border-white/12 text-xs">
          <button
            type="button"
            onClick={() => setCaptureTab('lidar')}
            className={`py-2.5 px-3 rounded-lg font-semibold flex items-center justify-center gap-2 transition-all ${
              captureTab === 'lidar'
                ? 'bg-emerald-600 text-white dark:bg-[#A3E635] dark:text-slate-950 shadow-sm'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <ScanLine className="w-4 h-4" />
            <span>Upload LiDAR (.LAS / .PLY)</span>
          </button>
          <button
            type="button"
            onClick={() => setCaptureTab('camera')}
            className={`py-2.5 px-3 rounded-lg font-semibold flex items-center justify-center gap-2 transition-all ${
              captureTab === 'camera'
                ? 'bg-sky-600 text-white dark:bg-[#38BDF8] dark:text-slate-950 shadow-sm'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>Open Camera / Video + Photos (Polycam)</span>
          </button>
        </div>

        {captureTab === 'camera' ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-sky-500/8 dark:bg-[#38BDF8]/10 border border-sky-500/25 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-text-primary flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-sky-500 dark:text-[#38BDF8]" />
                  <span>No .LAS / .LAZ Needed — Polycam Video &amp; Photo Reconstruction</span>
                </p>
                <p className="text-[11px] text-text-muted">
                  Open the camera or upload a physical walkthrough video alongside authenticity photos. Polycam reconstructs the metric 3D point cloud automatically for BIM comparison.
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleAppCamera}
                className={`px-3.5 py-2 rounded-xl font-semibold inline-flex items-center gap-1.5 transition-all hover:scale-105 ${
                  cameraOpen
                    ? 'bg-rose-500/15 border border-rose-500/40 text-rose-500'
                    : 'bg-sky-600 text-white dark:bg-[#38BDF8] dark:text-slate-950'
                }`}
              >
                <Aperture className="w-4 h-4" />
                <span>{cameraOpen ? 'Close Camera' : 'Open App Camera'}</span>
              </button>
            </div>

            {cameraOpen && (
              <div className="dark-viewport rounded-2xl overflow-hidden border border-sky-400/40 bg-black p-3 space-y-2.5">
                <video
                  ref={videoPreviewRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-56 object-cover rounded-xl bg-slate-950"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-slate-300">
                    Walk slowly around facades · Capture video + optional authenticity snaps
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleVideoRecord}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
                        recordingVideo ? 'bg-rose-600 text-white animate-pulse' : 'bg-white/15 text-white hover:bg-white/25'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>{recordingVideo ? 'Stop Recording' : 'Record Video'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCaptureAuthenticityPhoto}
                      className="px-3 py-1.5 rounded-lg bg-[#38BDF8] text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Snap Authenticity Photo</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            <label className="blueprint-grid border-2 border-dashed rounded-2xl p-8 flex flex-col items-center justify-center cursor-pointer transition-all text-center border-slate-300 dark:border-white/15 hover:border-sky-500/60 dark:hover:border-[#38BDF8]/60 bg-white/50 dark:bg-bg-secondary/50">
              <input
                type="file"
                multiple
                accept="video/*,image/*,.mp4,.mov,.webm,.avi,.mkv,.jpg,.jpeg,.png,.webp"
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  if (picked.length > 0) setMediaFiles((prev) => [...prev, ...picked]);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-2xl bg-sky-500/15 dark:bg-[#38BDF8]/15 border border-sky-500/35 flex items-center justify-center text-sky-600 dark:text-[#38BDF8] mb-3">
                <Video className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-text-primary">
                Upload Walkthrough Video &amp; Verification Photos
              </p>
              <p className="text-xs text-text-muted mt-1">
                Select a physical site video (.MP4, .MOV, .WEBM) plus optional multiple authenticity photographs (.JPG, .PNG)
              </p>
            </label>

            {mediaFiles.length > 0 && (
              <div className="p-4 rounded-xl bg-white/75 dark:bg-bg-secondary border border-slate-200 dark:border-white/12 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-text-primary">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" />
                    <span>
                      Staged {mediaFiles.filter((f) => /\.(mp4|mov|webm|avi|mkv|m4v)$/i.test(f.name) || f.type.startsWith('video/')).length} Video(s) &amp;{' '}
                      {mediaFiles.filter((f) => !/\.(mp4|mov|webm|avi|mkv|m4v)$/i.test(f.name) && !f.type.startsWith('video/')).length} Authenticity Photo(s)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handlePolycamUploadAndReconstruct}
                    disabled={processingPolycam}
                    className="btn-primary text-xs py-2.5 px-5 inline-flex items-center gap-2"
                  >
                    {processingPolycam ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Processing {progress > 0 && progress < 100 ? `${progress}%` : 'Polycam...'}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Reconstruct via Polycam &amp; Save 3D Scan</span>
                      </>
                    )}
                  </button>
                </div>

                {polycamStage && (
                  <p className="text-[11px] font-mono text-sky-600 dark:text-[#38BDF8]">{polycamStage}</p>
                )}

                <div className="flex flex-wrap gap-2">
                  {mediaFiles.map((mf, idx) => (
                    <span
                      key={`${mf.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-[11px]"
                    >
                      <span className="truncate max-w-[180px]">{mf.name}</span>
                      <button
                        type="button"
                        onClick={() => setMediaFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-text-muted hover:text-rose-500"
                        title="Remove file"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {polycamResult && (
              <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-4">
                <div className="flex items-center gap-2 text-emerald-700 dark:text-[#A3E635] font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Polycam 3D Point Cloud Reconstructed &amp; Registered</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <span className="text-text-muted">Engine</span>
                    <p className="font-mono font-semibold text-text-primary mt-0.5 truncate">{polycamResult.engine_used || 'polycam'}</p>
                  </div>
                  <div>
                    <span className="text-text-muted">Frames Analyzed</span>
                    <p className="font-semibold text-text-primary mt-0.5">{polycamResult.frame_count || 0}</p>
                  </div>
                  <div>
                    <span className="text-text-muted">3D Points Built</span>
                    <p className="font-mono font-semibold text-emerald-700 dark:text-[#A3E635] mt-0.5">
                      {(polycamResult.point_count || 0).toLocaleString()}
                    </p>
                  </div>
                  <div>
                    <span className="text-text-muted">Status</span>
                    <p className="font-semibold text-emerald-700 dark:text-[#A3E635] capitalize mt-0.5">completed</p>
                  </div>
                </div>
                <div className="flex justify-end gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
                  <Link
                    to={nextLinkTo(selectedProjectId)}
                    className="btn-primary text-xs py-2 px-4 inline-flex items-center gap-1.5"
                  >
                    <span>Open Scan &amp; Compare (Generate Report)</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        ) : (
        <>
        {/* Dropzone */}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) handleFilePick(dropped);
          }}
          className={`blueprint-grid border-2 border-dashed rounded-2xl p-10 flex flex-col items-center justify-center cursor-pointer transition-all text-center ${
            isDragging
              ? 'border-emerald-500 dark:border-[#A3E635] bg-emerald-500/10 scale-[1.01]'
              : 'border-slate-300 dark:border-white/15 hover:border-emerald-500/55 dark:hover:border-[#A3E635]/55 bg-white/50 dark:bg-bg-secondary/50'
          }`}
        >
          <input
            type="file"
            accept={accept}
            onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
            className="hidden"
          />
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 dark:bg-[#A3E635]/15 border border-emerald-500/35 dark:border-[#A3E635]/35 flex items-center justify-center text-emerald-600 dark:text-[#A3E635] mb-3 shadow-sm">
            <DropIcon className="w-7 h-7" />
          </div>
          <p className="text-sm font-semibold text-text-primary">
            {file ? file.name : dropzoneHint}
          </p>
          <p className="text-xs text-text-muted mt-1">
            {file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB selected` : 'Supports spatial point & CAD geometry up to 10 GB'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-4 text-[11px] font-mono">
            {formats.map((ext) => (
              <span
                key={ext}
                className="px-2.5 py-0.5 rounded-lg bg-white/80 dark:bg-bg-card border border-slate-200 dark:border-white/12 text-emerald-700 dark:text-[#A3E635] font-semibold"
              >
                {ext}
              </span>
            ))}
          </div>
        </label>

        {file && (
          <div className="p-4 rounded-xl bg-white/75 dark:bg-bg-secondary border border-slate-200 dark:border-white/12 space-y-3 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileCheck2 className="w-4 h-4 text-emerald-600 dark:text-[#A3E635] shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold text-text-primary truncate">{file.name}</p>
                  <p className="text-[11px] text-text-muted">
                    {(file.size / (1024 * 1024)).toFixed(2)} MB · Ready for ingestion
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleUpload}
                disabled={uploading}
                className="btn-primary text-xs py-2.5 px-5 shrink-0 transition-all duration-150 hover:scale-[1.03] active:scale-[0.97]"
              >
                {uploading ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Processing {progress}%</span>
                  </>
                ) : (
                  <>
                    <ActionIcon className="w-4 h-4" />
                    <span>{buttonLabel}</span>
                  </>
                )}
              </button>
            </div>

            {uploading && (
              <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-bg-navy overflow-hidden">
                <div
                  className="h-full bg-emerald-500 dark:bg-[#A3E635] transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
            )}
          </div>
        )}
        </>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-severity-critical/10 border border-severity-critical/30 text-severity-critical text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-4">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-[#A3E635] font-semibold text-sm">
              <CheckCircle2 className="w-4 h-4" />
              <span>{successTitle}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              {resultMetrics.map((m) => (
                <div key={m.label}>
                  <span className="text-text-muted">{m.label}</span>
                  <p
                    className={`font-semibold mt-0.5 truncate ${
                      m.mono ? 'font-mono ' : ''
                    }${m.highlightSuccess ? 'text-emerald-700 dark:text-[#A3E635] capitalize' : 'text-text-primary'}`}
                  >
                    {m.value(result)}
                  </p>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
              <Link
                to={nextLinkTo(selectedProjectId)}
                className="text-xs font-semibold text-emerald-700 dark:text-[#A3E635] inline-flex items-center gap-1 hover:underline transition-all hover:translate-x-0.5"
              >
                <span>{nextLinkLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default UploadWorkspace;
