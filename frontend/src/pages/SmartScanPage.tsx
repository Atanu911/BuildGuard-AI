import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Smartphone,
  Upload,
  Camera,
  Video,
  Cpu,
  Download,
  Layers,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  X,
  Compass,
  Aperture,
  Package,
  Wrench,
  Radio,
  Sparkles,
  Pencil,
  Plus,
  Check,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { photogrammetryAPI, projectsAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';
import PhotogrammetryPreviewCanvas from '@/components/three/PhotogrammetryPreviewCanvas';

export const SmartScanPage: React.FC = () => {
  const { currentProject, activeProjectId, setCurrentProject, fetchProjects } = useProjectStore();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(currentProject?.id || activeProjectId || 1);
  const [title, setTitle] = useState('Mobile Site Capture');
  const [floorLabel, setFloorLabel] = useState('Floor 2');
  const [files, setFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [capabilities, setCapabilities] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [activeJob, setActiveJob] = useState<any>(null);
  const [previewCloud, setPreviewCloud] = useState<{ points: number[][]; colors: number[][] }>({
    points: [],
    colors: [],
  });
  const [processingId, setProcessingId] = useState<number | null>(null);
  const [analyzingDeviation, setAnalyzingDeviation] = useState(false);
  const [constructionPlan, setConstructionPlan] = useState<any | null>(null);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [stagedPreviews, setStagedPreviews] = useState<string[]>([]);
  const [projectEditMode, setProjectEditMode] = useState<'select' | 'rename' | 'create'>('select');
  const [customProjectName, setCustomProjectName] = useState('');
  const [savingProject, setSavingProject] = useState(false);

  // Live Smartphone/Webcam Camera Capture & Video Recorder state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraAngleIdx, setCameraAngleIdx] = useState(0);
  const [recordingVideo, setRecordingVideo] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const CAPTURE_ANGLES = ['0° Front Elevation', '45° Front-Right', '90° East Facade', '180° Rear Elevation', '270° West Facade'];

  const stopCamera = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecordingVideo(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const handleToggleRecordVideo = () => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      toast.error('In-browser video recording unsupported; upload an MP4/MOV/WEBM file directly.');
      return;
    }
    if (recordingVideo && recorderRef.current) {
      recorderRef.current.stop();
      setRecordingVideo(false);
      return;
    }
    recordedChunksRef.current = [];
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime });
    recorderRef.current = rec;
    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };
    rec.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
      if (blob.size > 0) {
        const vidFile = new File([blob], `walkthrough_scan_${Date.now()}.webm`, { type: 'video/webm' });
        setFiles((prev) => [...prev, vidFile]);
        toast.success('Walkthrough video clip staged! Click Upload & Reconstruct 3D Point Cloud.');
      }
    };
    rec.start(250);
    setRecordingVideo(true);
    toast('Recording walkthrough video... pan smoothly around the structure.', { icon: '🎥' });
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleOpenCamera = async () => {
    if (cameraOpen) {
      stopCamera();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('Browser camera API unavailable; please upload photo files below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      toast.error('Camera access blocked or unavailable — use file upload instead.');
    }
  };

  const handleSnapFrame = () => {
    const vid = videoRef.current;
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
        const idx = files.length + 1;
        const shot = new File([blob], `smartscan_shot_${idx}.jpg`, { type: 'image/jpeg' });
        setFiles((prev) => [...prev, shot]);
        setCameraAngleIdx((i) => (i + 1) % CAPTURE_ANGLES.length);
        toast.success(`Captured view #${idx} (${CAPTURE_ANGLES[cameraAngleIdx]})`);
      },
      'image/jpeg',
      0.92
    );
  };

  const loadJobs = async (pid: number) => {
    try {
      const res = await photogrammetryAPI.listByProject(pid, 'mobile');
      setJobs(res.data || []);
      if (res.data?.length && !activeJob) {
        setActiveJob(res.data[0]);
      }
    } catch {}
  };

  useEffect(() => {
    projectsAPI.list().then((res) => {
      setProjects(res.data || []);
      if (currentProject?.id) setSelectedProjectId(currentProject.id);
      else if (res.data?.length) setSelectedProjectId(res.data[0].id);
    }).catch(() => {});
    photogrammetryAPI.capabilities().then((res) => setCapabilities(res.data)).catch(() => {});
  }, [currentProject?.id]);

  useEffect(() => {
    if (selectedProjectId) loadJobs(selectedProjectId);
  }, [selectedProjectId]);

  useEffect(() => {
    const urls = files.map((f) =>
      f.type.startsWith('image/') || f.type.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(f.name)
        ? URL.createObjectURL(f)
        : ''
    );
    setStagedPreviews(urls);
    return () => {
      urls.forEach((u) => {
        if (u) URL.revokeObjectURL(u);
      });
    };
  }, [files]);

  useEffect(() => {
    if (activeJob?.status === 'completed' && activeJob?.id) {
      photogrammetryAPI
        .points(activeJob.id)
        .then((res) =>
          setPreviewCloud({ points: res.data.points || [], colors: res.data.colors || [] })
        )
        .catch(() => setPreviewCloud({ points: [], colors: [] }));

      let parsedPlan: any = null;
      try {
        const m = JSON.parse(activeJob.metrics_json || '{}');
        parsedPlan = m?.construction_plan || null;
      } catch {
        parsedPlan = null;
      }
      if (parsedPlan) {
        setConstructionPlan(parsedPlan);
      } else {
        setLoadingPlan(true);
        photogrammetryAPI
          .constructionPlan(activeJob.id, false)
          .then((res) => setConstructionPlan(res.data))
          .catch(() => setConstructionPlan(null))
          .finally(() => setLoadingPlan(false));
      }
    } else {
      setPreviewCloud({ points: [], colors: [] });
      setConstructionPlan(null);
    }
  }, [activeJob?.id, activeJob?.status, activeJob?.metrics_json]);

  const handleRefreshConstructionPlan = async () => {
    if (!activeJob?.id) return;
    setLoadingPlan(true);
    try {
      const res = await photogrammetryAPI.constructionPlan(activeJob.id, true);
      setConstructionPlan(res.data);
      toast.success('Updated materials & construction pipelining from scan');
    } catch {
      toast.error('Could not analyze scan media');
    } finally {
      setLoadingPlan(false);
    }
  };

  const handleSaveCustomProject = async (): Promise<number | null> => {
    const trimmed = customProjectName.trim();
    if (!trimmed) {
      toast.error('Please enter a project name');
      return null;
    }
    setSavingProject(true);
    try {
      if (projectEditMode === 'rename') {
        const res = await projectsAPI.update(selectedProjectId, { name: trimmed });
        setProjects((prev) => prev.map((p) => (p.id === selectedProjectId ? res.data : p)));
        setCurrentProject(res.data);
        fetchProjects();
        setProjectEditMode('select');
        toast.success(`Project renamed to "${res.data.name}"`);
        return res.data.id;
      }
      const res = await projectsAPI.create({
        name: trimmed,
        building_type: 'Custom Structure',
        num_floors: 4,
        construction_stage: 'Superstructure',
      });
      setProjects((prev) => [res.data, ...prev]);
      setSelectedProjectId(res.data.id);
      setCurrentProject(res.data);
      fetchProjects();
      setProjectEditMode('select');
      toast.success(`Created project "${res.data.name}"`);
      return res.data.id;
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Could not save project name');
      return null;
    } finally {
      setSavingProject(false);
    }
  };

  const handleUploadAndProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) {
      toast.error('Please select overlapping photos or a mobile walkthrough video.');
      return;
    }
    let targetProjId = selectedProjectId;
    if (projectEditMode !== 'select' && customProjectName.trim()) {
      const savedId = await handleSaveCustomProject();
      if (!savedId) return;
      targetProjId = savedId;
    }
    setUploading(true);
    setUploadProgress(0);
    try {
      const upRes = await photogrammetryAPI.upload(
        targetProjId,
        title,
        files,
        floorLabel,
        (p) => setUploadProgress(p)
      );
      const job = upRes.data;
      setActiveJob(job);
      toast.success(`Uploaded ${files.length} file(s). Starting photogrammetry...`);
      setFiles([]);
      await startReconstruction(job.id);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const startReconstruction = async (jobId: number) => {
    setProcessingId(jobId);
    try {
      const procRes = await photogrammetryAPI.process(jobId);
      setActiveJob(procRes.data);
      const poll = setInterval(async () => {
        try {
          const stRes = await photogrammetryAPI.status(jobId);
          const st = stRes.data;
          setActiveJob((prev: any) => ({ ...prev, ...st }));
          if (st.status === 'completed' || st.status === 'failed') {
            clearInterval(poll);
            setProcessingId(null);
            loadJobs(selectedProjectId);
            fetchProjects().catch(() => {});
            localStorage.setItem('bg_last_upload_sync', `${selectedProjectId}:${Date.now()}`);
            window.dispatchEvent(new CustomEvent('buildguard:upload-updated', { detail: { projectId: selectedProjectId, kind: 'scan' } }));
            if (st.status === 'completed') {
              toast.success(`Reconstructed ${st.point_count?.toLocaleString()} 3D points (${st.engine_used})`);
            } else {
              toast.error(st.error_message || 'Photogrammetry reconstruction failed');
            }
          }
        } catch {
          clearInterval(poll);
          setProcessingId(null);
        }
      }, 900);
    } catch (err: any) {
      setProcessingId(null);
      toast.error(err.response?.data?.detail || 'Failed to launch reconstruction');
    }
  };

  const handleDeleteScan = async (e: React.MouseEvent, job: any) => {
    e.stopPropagation();
    try {
      await photogrammetryAPI.delete(job.id);
      const remaining = jobs.filter((item) => item.id !== job.id);
      setJobs(remaining);
      if (activeJob?.id === job.id) {
        setActiveJob(remaining[0] || null);
      }
      toast.success(`Deleted scan "${job.title}"`);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to delete scan');
    }
  };

  const handleSendToDeviationEngine = async () => {
    if (!activeJob?.id) return;
    setAnalyzingDeviation(true);
    try {
      await photogrammetryAPI.analyze(activeJob.id);
      toast.success('Reconstructed scan sent to Deviation Engine! Opening 3D Workspace...');
      navigate(`/viewer/${selectedProjectId}?reconJobId=${activeJob.id}`);
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Could not start deviation detection');
    } finally {
      setAnalyzingDeviation(false);
    }
  };

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto">
      {/* Header */}
      <div className="glass-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/30 text-accent-cyan text-[11px] font-bold inline-flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" />
              SMART SCAN · MOBILE 3D RECONSTRUCTION
            </span>
            <span className="text-xs font-mono text-text-muted">
              Engine: {capabilities?.active_engine === 'colmap' ? 'COLMAP + OpenCV' : `OpenCV ${capabilities?.opencv_version || ''} SfM`}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary tracking-tight">
            Scan Building with Smartphone Media
          </h1>
          <p className="text-xs text-text-secondary mt-1 max-w-2xl">
            Upload any site photo, multi-angle photo set, or walkthrough video to reconstruct a dense 3D cloud and automatically generate project-specific construction materials, MEP pipelining specs, and execution steps.
          </p>
        </div>

        <Link to={`/viewer/${selectedProjectId}`} className="btn-ghost text-xs py-2.5 px-4 shrink-0">
          <Layers className="w-4 h-4 text-accent-cyan" />
          <span>Open 3D Twin</span>
        </Link>
      </div>

      {/* Capabilities Status Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="surface-card p-3.5 flex items-center justify-between">
          <span className="text-text-muted">OpenCV Dense SfM</span>
          <span className="px-2 py-0.5 rounded-full bg-accent-cyan/15 text-accent-cyan font-semibold">
            {capabilities?.opencv_sfm_available ? `v${capabilities.opencv_version}` : 'Check'}
          </span>
        </div>
        <div className="surface-card p-3.5 flex items-center justify-between">
          <span className="text-text-muted">Vision AI Planner</span>
          <span
            className={`px-2 py-0.5 rounded-full font-semibold ${
              capabilities?.gemini_vision_configured || capabilities?.openai_vision_configured
                ? 'bg-accent-cyan/15 text-accent-cyan'
                : 'bg-[#FACC15]/15 text-[#FACC15]'
            }`}
          >
            {capabilities?.gemini_vision_configured
              ? 'Gemini Vision'
              : capabilities?.openai_vision_configured
              ? 'OpenAI Vision'
              : 'OpenCV Heuristic'}
          </span>
        </div>
        <Link
          to="/open3d-lab"
          className="surface-card-hover p-3.5 flex items-center justify-between"
        >
          <span className="text-text-muted">3D Mesh Engine</span>
          <span className="px-2 py-0.5 rounded-full bg-accent-blue/15 text-[#7DD3FC] font-semibold">
            {capabilities?.open3d_available ? `Open3D v${capabilities.open3d_version || '0.20'}` : 'Trimesh + SciPy'}
          </span>
        </Link>
        <div className="surface-card p-3.5 flex items-center justify-between">
          <span className="text-text-muted">3D Export Formats</span>
          <span className="px-2 py-0.5 rounded-full bg-accent-cyan/15 text-accent-cyan font-semibold">
            PLY / OBJ / PCD
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upload & Capture Controls */}
        <form onSubmit={handleUploadAndProcess} className="lg:col-span-5 surface-card p-6 space-y-4">
          <h2 className="text-base font-display font-bold text-text-primary">
            Capture / Upload Building Views
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="font-semibold text-text-secondary">Project</label>
                {projectEditMode === 'select' && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const cur = projects.find((p) => p.id === selectedProjectId);
                        setCustomProjectName(cur?.name || '');
                        setProjectEditMode('rename');
                      }}
                      title="Customize / rename current project"
                      className="px-1.5 py-0.5 rounded bg-bg-secondary border border-white/10 text-[10px] text-accent-cyan hover:border-accent-cyan/40 inline-flex items-center gap-0.5"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                      <span>Rename</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomProjectName('');
                        setProjectEditMode('create');
                      }}
                      title="Create new custom project"
                      className="px-1.5 py-0.5 rounded bg-accent-cyan/15 border border-accent-cyan/30 text-[10px] text-accent-cyan hover:bg-accent-cyan/25 inline-flex items-center gap-0.5"
                    >
                      <Plus className="w-2.5 h-2.5" />
                      <span>Custom</span>
                    </button>
                  </div>
                )}
              </div>
              {projectEditMode === 'select' ? (
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(Number(e.target.value))}
                  className="input-field py-2 text-xs"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id} className="bg-bg-card">
                      {p.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customProjectName}
                    onChange={(e) => setCustomProjectName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveCustomProject();
                      } else if (e.key === 'Escape') {
                        setProjectEditMode('select');
                      }
                    }}
                    placeholder={projectEditMode === 'rename' ? 'Custom project name...' : 'New custom project name...'}
                    className="input-field py-2 text-xs flex-1"
                    autoFocus
                  />
                  <button
                    type="button"
                    disabled={savingProject}
                    onClick={handleSaveCustomProject}
                    title="Save project name"
                    className="p-2 rounded-lg bg-accent-cyan/20 border border-accent-cyan/40 text-accent-cyan hover:bg-accent-cyan/30 shrink-0 disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectEditMode('select')}
                    title="Cancel"
                    className="p-2 rounded-lg bg-bg-secondary border border-white/10 text-text-muted hover:text-text-primary shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
            <div>
              <label className="block font-semibold text-text-secondary mb-1">Floor / Area</label>
              <input
                type="text"
                value={floorLabel}
                onChange={(e) => setFloorLabel(e.target.value)}
                placeholder="Floor 2"
                className="input-field py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-text-secondary mb-1">Scan Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input-field py-2 text-xs"
            />
          </div>

          {/* Live Camera Capture Toggle + Angle Guidance */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-text-muted flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-accent-cyan" />
                Capture Target: {CAPTURE_ANGLES[cameraAngleIdx]} (60%+ Overlap)
              </span>
              <button
                type="button"
                onClick={handleOpenCamera}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold border flex items-center gap-1.5 transition-colors ${
                  cameraOpen
                    ? 'bg-severity-critical/15 border-severity-critical/40 text-severity-critical'
                    : 'bg-accent-cyan/15 border-accent-cyan/35 text-accent-cyan hover:bg-accent-cyan/25'
                }`}
              >
                <Aperture className="w-3.5 h-3.5" />
                <span>{cameraOpen ? 'Close Camera' : 'Live Camera Capture'}</span>
              </button>
            </div>

            {cameraOpen && (
              <div className="dark-viewport relative rounded-2xl overflow-hidden border border-accent-cyan/40 bg-black space-y-2 p-2">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-48 object-cover rounded-xl"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <span className="text-[10px] font-mono text-white">
                    Next Angle: {CAPTURE_ANGLES[cameraAngleIdx]}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleToggleRecordVideo}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
                        recordingVideo
                          ? 'bg-[#FF4D4D] text-white animate-pulse'
                          : 'bg-white/15 text-white hover:bg-white/25'
                      }`}
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>{recordingVideo ? 'Stop Recording' : 'Record Video'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSnapFrame}
                      className="px-3 py-1.5 rounded-lg bg-accent-cyan text-[#0B1220] text-xs font-bold flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Snap Photo ({files.length})</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Responsive Multi-Photo & Camera/Video Picker */}
          <label className="blueprint-grid border-2 border-dashed border-white/15 hover:border-accent-cyan/50 rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all bg-bg-secondary/50">
            <input
              type="file"
              multiple
              accept="image/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.avi,.mkv,.m4v"
              capture="environment"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length) setFiles((prev) => [...prev, ...picked]);
              }}
              className="hidden"
            />
            <div className="flex items-center gap-2 text-accent-cyan mb-2">
              <Camera className="w-6 h-6" />
              <Video className="w-6 h-6" />
            </div>
            <p className="text-xs font-semibold text-text-primary">
              {files.length > 0
                ? `${files.length} file(s) staged for 3D scan & material analysis`
                : 'Tap to upload any photo, overlapping photo set, or walkthrough video'}
            </p>
            <p className="text-[11px] text-text-muted mt-1">
              Supports single site photos, multi-angle JPG/PNG bursts, or MP4/MOV/WEBM walkthrough videos
            </p>
          </label>

          {files.length > 0 && (
            <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 max-h-48 overflow-y-auto text-[11px] space-y-2">
              {files.map((f, idx) => {
                const isVideo = f.type.startsWith('video/') || /\.(mp4|mov|avi|mkv|webm|m4v)$/i.test(f.name);
                return (
                  <div key={idx} className="flex items-center justify-between gap-2 text-text-secondary">
                    <div className="flex items-center gap-2 min-w-0">
                      {stagedPreviews[idx] && isVideo ? (
                        <video
                          src={stagedPreviews[idx]}
                          muted
                          playsInline
                          className="w-12 h-8 rounded object-cover border border-accent-cyan/30 shrink-0 bg-black"
                        />
                      ) : stagedPreviews[idx] ? (
                        <img
                          src={stagedPreviews[idx]}
                          alt={f.name}
                          className="w-8 h-8 rounded object-cover border border-accent-cyan/30 shrink-0"
                        />
                      ) : (
                        <Video className="w-5 h-5 text-accent-cyan shrink-0" />
                      )}
                      <span className="truncate">{f.name}</span>
                    </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-text-muted">
                      {(f.size / (1024 * 1024)).toFixed(2)} MB
                    </span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-text-muted hover:text-severity-critical"
                      title="Remove file"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}

          {uploading && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-accent-cyan">
                <span>Uploading scan media...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-bg-navy overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-accent-cyan to-accent-blue"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <button type="submit" disabled={uploading} className="btn-primary w-full py-2.5 text-xs">
            <Upload className="w-4 h-4" />
            <span>{uploading ? 'Uploading...' : 'Upload & Reconstruct 3D Point Cloud'}</span>
          </button>

          {/* Job History List */}
          <div className="pt-3 border-t border-white/10 space-y-2">
            <h3 className="text-xs font-semibold text-text-muted uppercase tracking-wider">
              Recent Mobile Reconstructions ({jobs.length})
            </h3>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {jobs.map((j) => (
                <div
                  key={j.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveJob(j)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveJob(j);
                    }
                  }}
                  className={`w-full text-left p-3 rounded-xl border text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    activeJob?.id === j.id
                      ? 'bg-accent-cyan/10 border-accent-cyan/40'
                      : 'bg-bg-secondary border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-text-primary truncate">{j.title}</p>
                    <p className="text-[10px] text-text-muted">
                      {j.frame_count} views · {j.point_count?.toLocaleString() || 0} pts · {j.engine_used || 'pending'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                        j.status === 'completed'
                          ? 'bg-[#22C55E]/15 text-[#22C55E]'
                          : j.status === 'failed'
                          ? 'bg-[#EF4444]/15 text-[#EF4444]'
                          : 'bg-[#FACC15]/15 text-[#FACC15]'
                      }`}
                    >
                      {j.status.replace(/_/g, ' ')}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteScan(e, j)}
                      title={`Delete scan "${j.title}"`}
                      aria-label={`Delete scan ${j.title}`}
                      className="p-1.5 rounded-lg text-text-muted hover:text-[#FF4D4D] hover:bg-[#FF4D4D]/10 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {jobs.length === 0 && (
                <p className="text-xs text-text-muted py-4 text-center">
                  No mobile scans uploaded for this project yet.
                </p>
              )}
            </div>
          </div>
        </form>

        {/* Right: 3D Preview + Status + Deviation Engine Integration */}
        <div className="lg:col-span-7 surface-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-bold text-text-primary">
                3D Reconstruction Preview & Pipeline Telemetry
              </h2>
              <p className="text-xs text-text-muted">
                {activeJob ? `${activeJob.title} (#${activeJob.id})` : 'Select or upload a scan to preview'}
              </p>
            </div>
            {activeJob?.status === 'completed' && (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={photogrammetryAPI.downloadUrl(activeJob.id, 'ply')}
                  className="btn-ghost text-xs py-2 px-3"
                >
                  <Download className="w-3.5 h-3.5 text-accent-cyan" />
                  <span>.PLY</span>
                </a>
                <a
                  href={photogrammetryAPI.downloadUrl(activeJob.id, 'obj')}
                  className="btn-ghost text-xs py-2 px-3"
                >
                  <Download className="w-3.5 h-3.5 text-accent-blue" />
                  <span>.OBJ</span>
                </a>
                <a
                  href={photogrammetryAPI.downloadUrl(activeJob.id, 'pcd')}
                  className="btn-ghost text-xs py-2 px-3"
                >
                  <Download className="w-3.5 h-3.5 text-accent-purple" />
                  <span>.PCD</span>
                </a>
                <Link to="/open3d-lab" className="btn-ghost text-xs py-2 px-3">
                  <Layers className="w-3.5 h-3.5 text-accent-cyan" />
                  <span>Open3D Mesh &amp; Planes</span>
                </Link>
                <button
                  type="button"
                  onClick={handleSendToDeviationEngine}
                  disabled={analyzingDeviation}
                  className="btn-primary text-xs py-2 px-4"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>{analyzingDeviation ? 'Aligning...' : 'Send to Deviation Engine'}</span>
                </button>
              </div>
            )}
          </div>

          {/* 5-Stage Photogrammetry Pipeline Monitor */}
          {activeJob && (
            <div className="grid grid-cols-5 gap-1.5 text-[10px] font-mono">
              {[
                { key: 'uploaded', label: '1. Upload' },
                { key: 'extracting_frames', label: '2. Extract' },
                { key: 'matching_features', label: '3. Match' },
                { key: 'reconstructing', label: '4. 3D SfM' },
                { key: 'completed', label: '5. PLY Ready' },
              ].map((st, idx) => {
                const order = ['uploaded', 'extracting_frames', 'matching_features', 'reconstructing', 'completed'];
                const curIdx = order.indexOf(activeJob.status || 'uploaded');
                const done = activeJob.status === 'completed' || idx < curIdx;
                const active = idx === curIdx && activeJob.status !== 'failed';
                return (
                  <div
                    key={st.key}
                    className={`px-2 py-1.5 rounded-lg border text-center truncate ${
                      done
                        ? 'bg-accent-cyan/15 border-accent-cyan/40 text-accent-cyan font-bold'
                        : active
                        ? 'bg-accent-blue/20 border-accent-blue/50 text-[#7DD3FC] font-bold animate-pulse'
                        : 'bg-bg-secondary border-white/10 text-text-muted'
                    }`}
                  >
                    {st.label}
                  </div>
                );
              })}
            </div>
          )}

          {activeJob?.status === 'failed' && (
            <div className="p-4 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/35 text-xs text-[#EF4444] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">Photogrammetry Reconstruction Could Not Complete</p>
                <p className="text-text-secondary leading-relaxed">{activeJob.error_message}</p>
              </div>
            </div>
          )}

          {processingId === activeJob?.id && (
            <div className="p-4 rounded-xl bg-accent-cyan/10 border border-accent-cyan/30 text-xs text-accent-cyan flex items-center gap-2.5">
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
              <span>Running 3D reconstruction &amp; construction material AI ({activeJob?.status?.replace(/_/g, ' ')})...</span>
            </div>
          )}

          {activeJob?.status === 'completed' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                <span className="text-[10px] text-text-muted">Engine</span>
                <p className="font-mono font-bold text-accent-cyan mt-0.5">{activeJob.engine_used}</p>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                <span className="text-[10px] text-text-muted">Views Processed</span>
                <p className="font-mono font-bold text-text-primary mt-0.5">{activeJob.frame_count}</p>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                <span className="text-[10px] text-text-muted">Feature Matches</span>
                <p className="font-mono font-bold text-text-primary mt-0.5">
                  {activeJob.keypoint_matches?.toLocaleString()}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-bg-secondary border border-white/10">
                <span className="text-[10px] text-text-muted">3D Points (.PLY)</span>
                <p className="font-mono font-bold text-accent-cyan mt-0.5">
                  {activeJob.point_count?.toLocaleString()}
                </p>
              </div>
            </div>
          )}

          <PhotogrammetryPreviewCanvas points={previewCloud.points} colors={previewCloud.colors} />

          {activeJob?.status === 'completed' && (
            <div className="flex items-center justify-between gap-2 text-xs text-accent-cyan">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#22C55E]" />
                Registered as Scan #{activeJob.linked_scan_id} in database. Ready for ICP BIM comparison.
              </span>
              <button
                type="button"
                onClick={handleRefreshConstructionPlan}
                disabled={loadingPlan}
                className="px-2.5 py-1 rounded-lg bg-accent-cyan/15 border border-accent-cyan/35 text-accent-cyan hover:bg-accent-cyan/25 font-semibold text-[11px] flex items-center gap-1 shrink-0 disabled:opacity-50"
              >
                <Sparkles className="w-3 h-3" />
                <span>{loadingPlan ? 'Analyzing Media...' : 'Re-Analyze Scan Plan'}</span>
              </button>
            </div>
          )}

          {/* AI Construction Materials, MEP Pipelining & Required Hardware/APIs */}
          {activeJob?.status === 'completed' && constructionPlan && (
            <div className="pt-4 border-t border-white/10 space-y-5 text-xs">
              <div className="p-4 rounded-xl bg-bg-secondary/80 border border-accent-cyan/25 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-accent-cyan" />
                    <span className="font-display font-bold text-sm text-text-primary">
                      {constructionPlan.observed_stage}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/30 text-[10px] font-mono text-accent-cyan">
                    {constructionPlan.analysis_engine}
                  </span>
                </div>
                <p className="text-text-secondary leading-relaxed">{constructionPlan.summary}</p>
                {Array.isArray(constructionPlan.visible_elements) && constructionPlan.visible_elements.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {constructionPlan.visible_elements.map((el: string, i: number) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded-md bg-bg-card border border-white/10 text-[10px] font-mono text-text-primary"
                      >
                        {el}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Required Construction Materials BOQ */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-text-primary uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-accent-cyan" />
                  <span>Required Construction Materials (BOQ)</span>
                </h3>
                <div className="overflow-x-auto rounded-xl border border-white/10">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-bg-secondary text-text-muted border-b border-white/10">
                        <th className="p-2.5 font-semibold">Material</th>
                        <th className="p-2.5 font-semibold">Spec / Grade</th>
                        <th className="p-2.5 font-semibold">Est. Qty</th>
                        <th className="p-2.5 font-semibold">Priority</th>
                        <th className="p-2.5 font-semibold">Scope &amp; Purpose</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {(constructionPlan.required_materials || []).map((mat: any, i: number) => (
                        <tr key={i} className="hover:bg-white/[0.02]">
                          <td className="p-2.5 font-semibold text-text-primary">{mat.item}</td>
                          <td className="p-2.5 font-mono text-accent-cyan">{mat.grade_or_spec}</td>
                          <td className="p-2.5 font-mono font-bold text-text-primary">
                            {mat.estimated_qty} {mat.unit}
                          </td>
                          <td className="p-2.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                mat.priority === 'HIGH'
                                  ? 'bg-[#EF4444]/15 text-[#EF4444]'
                                  : 'bg-[#F5A623]/15 text-[#F5A623]'
                              }`}
                            >
                              {mat.priority}
                            </span>
                          </td>
                          <td className="p-2.5 text-text-secondary">{mat.rationale}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* MEP & Utility Pipelining Specs + Execution Sequence */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-text-primary uppercase tracking-wider flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-accent-cyan" />
                    <span>MEP &amp; Utility Pipelining Specs</span>
                  </h3>
                  <div className="space-y-2">
                    {(constructionPlan.mep_piping_specs || []).map((pip: any, i: number) => (
                      <div key={i} className="p-3 rounded-xl bg-bg-secondary border border-white/10 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-text-primary">{pip.system}</span>
                          <span className="font-mono text-[10px] text-accent-cyan">{pip.diameter_size}</span>
                        </div>
                        <p className="text-[11px] font-mono text-text-secondary">{pip.pipe_or_conduit_spec}</p>
                        <p className="text-[11px] text-text-muted">{pip.routing_note}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-text-primary uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-accent-cyan" />
                    <span>Construction Pipelining Sequence</span>
                  </h3>
                  <div className="space-y-2">
                    {(constructionPlan.pipelining_steps || []).map((st: any, i: number) => (
                      <div key={i} className="p-3 rounded-xl bg-bg-secondary border border-white/10 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-text-primary">{st.phase}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              st.status === 'DONE_IN_SCAN'
                                ? 'bg-[#22C55E]/15 text-[#22C55E]'
                                : st.status === 'NEXT_ACTION'
                                ? 'bg-accent-cyan/15 text-accent-cyan'
                                : 'bg-white/10 text-text-muted'
                            }`}
                          >
                            {st.status?.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-[11px] text-text-secondary">{st.action}</p>
                        <p className="text-[10px] font-mono text-text-muted">Req: {st.dependencies}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Field Sensors, Hardware & External APIs Readiness */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-text-primary uppercase tracking-wider flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-accent-cyan" />
                  <span>Sensors, Field Hardware &amp; APIs Required</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(constructionPlan.needed_sensors_and_apis || []).map((dep: any, i: number) => (
                    <div key={i} className="p-2.5 rounded-xl bg-bg-secondary border border-white/10 flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono text-text-muted uppercase">{dep.category}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            dep.status === 'ACTIVE'
                              ? 'bg-[#22C55E]/15 text-[#22C55E]'
                              : dep.status === 'NEED_KEY'
                              ? 'bg-[#EF4444]/15 text-[#EF4444]'
                              : 'bg-[#F5A623]/15 text-[#F5A623]'
                          }`}
                        >
                          {dep.status?.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <span className="font-semibold text-text-primary">{dep.name}</span>
                      <span className="text-[11px] text-text-muted">{dep.purpose}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SmartScanPage;
