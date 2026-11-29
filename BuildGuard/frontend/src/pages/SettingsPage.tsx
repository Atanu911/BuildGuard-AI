import React, { useEffect, useState } from 'react';
import {
  Save,
  Check,
  User,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Eye,
  EyeOff,
  Key,
  Cpu,
  Globe,
  CloudSun,
  MapPin,
} from 'lucide-react';
import toast from 'react-hot-toast';
import ThemeSwitcher from '@/components/ui/ThemeSwitcher';
import { aiAPI, authAPI, settingsAPI } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';

const ISO_DEFAULTS = { column: 25, beam: 20, wall: 30, slab: 25, pipe: 15 };

export const SettingsPage: React.FC = () => {
  const { user, updateUser } = useAuthStore();

  const [colTol, setColTol] = useState(ISO_DEFAULTS.column);
  const [beamTol, setBeamTol] = useState(ISO_DEFAULTS.beam);
  const [wallTol, setWallTol] = useState(ISO_DEFAULTS.wall);
  const [slabTol, setSlabTol] = useState(ISO_DEFAULTS.slab);
  const [pipeTol, setPipeTol] = useState(ISO_DEFAULTS.pipe);
  const [saved, setSaved] = useState(false);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [aiStatus, setAiStatus] = useState<any>(null);
  const [integrations, setIntegrations] = useState<any>(null);
  const [geminiKey, setGeminiKey] = useState('');
  const [openaiKey, setOpenaiKey] = useState('');
  const [weatherKey, setWeatherKey] = useState('');
  const [mapsKey, setMapsKey] = useState('');
  const [ultralyticsKey, setUltralyticsKey] = useState('');
  const [ultralyticsModelUrl, setUltralyticsModelUrl] = useState('');
  const [apsClientId, setApsClientId] = useState('');
  const [apsClientSecret, setApsClientSecret] = useState('');
  const [speckleServerUrl, setSpeckleServerUrl] = useState('');
  const [speckleToken, setSpeckleToken] = useState('');
  const [preferredProvider, setPreferredProvider] = useState<'gemini' | 'openai'>('gemini');
  const [savingKeys, setSavingKeys] = useState(false);

  const loadDiagnostics = () => {
    aiAPI
      .status()
      .then((res) => setAiStatus(res.data))
      .catch(() => {});

    settingsAPI
      .getIntegrations()
      .then((res) => {
        setIntegrations(res.data);
        if (res.data?.ai_preferred_provider === 'openai' || res.data?.ai_preferred_provider === 'gemini') {
          setPreferredProvider(res.data.ai_preferred_provider);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    settingsAPI
      .getTolerances()
      .then((res) => {
        if (res.data) {
          setColTol(res.data.column ?? ISO_DEFAULTS.column);
          setBeamTol(res.data.beam ?? ISO_DEFAULTS.beam);
          setWallTol(res.data.wall ?? ISO_DEFAULTS.wall);
          setSlabTol(res.data.slab ?? ISO_DEFAULTS.slab);
          setPipeTol(res.data.pipe ?? ISO_DEFAULTS.pipe);
        }
      })
      .catch(() => {});

    loadDiagnostics();
  }, []);

  const handleSaveTolerances = async () => {
    try {
      await settingsAPI.updateTolerances({
        column: colTol,
        beam: beamTol,
        wall: wallTol,
        slab: slabTol,
        pipe: pipeTol,
      });
      setSaved(true);
      toast.success('Engineering tolerances saved to backend');
      setTimeout(() => setSaved(false), 2000);
    } catch {
      toast.error('Failed to save tolerances');
    }
  };

  const handleResetDefaults = () => {
    setColTol(ISO_DEFAULTS.column);
    setBeamTol(ISO_DEFAULTS.beam);
    setWallTol(ISO_DEFAULTS.wall);
    setSlabTol(ISO_DEFAULTS.slab);
    setPipeTol(ISO_DEFAULTS.pipe);
    toast.success('Reset to ISO 4463 / ACI 117 standard defaults (click Save to persist)');
  };

  const handleSaveIntegrations = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKeys(true);
    try {
      const payload: {
        gemini_api_key?: string;
        openai_api_key?: string;
        openweather_api_key?: string;
        google_maps_api_key?: string;
        ultralytics_api_key?: string;
        ultralytics_model_url?: string;
        aps_client_id?: string;
        aps_client_secret?: string;
        speckle_server_url?: string;
        speckle_token?: string;
        ai_preferred_provider: string;
      } = { ai_preferred_provider: preferredProvider };
      if (geminiKey.trim()) payload.gemini_api_key = geminiKey.trim();
      if (openaiKey.trim()) payload.openai_api_key = openaiKey.trim();
      if (weatherKey.trim()) payload.openweather_api_key = weatherKey.trim();
      if (mapsKey.trim()) payload.google_maps_api_key = mapsKey.trim();
      if (ultralyticsKey.trim()) payload.ultralytics_api_key = ultralyticsKey.trim();
      if (ultralyticsModelUrl.trim()) payload.ultralytics_model_url = ultralyticsModelUrl.trim();
      if (apsClientId.trim()) payload.aps_client_id = apsClientId.trim();
      if (apsClientSecret.trim()) payload.aps_client_secret = apsClientSecret.trim();
      if (speckleServerUrl.trim()) payload.speckle_server_url = speckleServerUrl.trim();
      if (speckleToken.trim()) payload.speckle_token = speckleToken.trim();

      const res = await settingsAPI.updateIntegrations(payload);
      setGeminiKey('');
      setOpenaiKey('');
      setWeatherKey('');
      setMapsKey('');
      setUltralyticsKey('');
      setUltralyticsModelUrl('');
      setApsClientId('');
      setApsClientSecret('');
      setSpeckleServerUrl('');
      setSpeckleToken('');
      loadDiagnostics();
      const updatedCount = res.data?.updated_keys?.length ?? 0;
      toast.success(
        updatedCount > 0
          ? `Saved ${updatedCount} integration setting(s) to backend/.env`
          : 'AI provider preference updated'
      );
    } catch {
      toast.error('Failed to save API keys');
    } finally {
      setSavingKeys(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const payload: { full_name?: string; password?: string } = { full_name: fullName };
      if (newPassword.trim()) payload.password = newPassword.trim();
      const res = await authAPI.updateProfile(payload);
      updateUser(res.data);
      setNewPassword('');
      toast.success('Engineer profile updated');
    } catch {
      toast.error('Could not update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-in">
      <div className="pb-4 border-b border-white/[0.07]">
        <h1 className="text-2xl font-display font-bold text-text-primary tracking-tight">
          System & Tolerance Settings
        </h1>
        <p className="text-xs text-text-muted mt-0.5">
          Configure engineering deviation thresholds, AI provider diagnostics, profile, and interface theme
        </p>
      </div>

      {/* Structural Tolerances */}
      <div className="glass-card p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div>
            <h2 className="text-base font-display font-bold text-text-primary">Structural Component Tolerances</h2>
            <p className="text-xs text-text-muted mt-0.5">
              Thresholds above which ICP analysis triggers Warning / Critical alerts
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-accent-cyan/10 border border-accent-cyan/25 text-xs text-accent-cyan font-mono font-semibold">
            ISO 4463 / ACI 117
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
          {[
            { label: 'Column Offset Tolerance', val: colTol, set: setColTol, min: 5, max: 60 },
            { label: 'Beam Dimension Tolerance', val: beamTol, set: setBeamTol, min: 5, max: 50 },
            { label: 'Wall Thickness / Alignment', val: wallTol, set: setWallTol, min: 10, max: 70 },
            { label: 'Slab Edge & Elevation', val: slabTol, set: setSlabTol, min: 10, max: 60 },
            { label: 'MEP Pipe / Conduit Clash', val: pipeTol, set: setPipeTol, min: 5, max: 40 },
          ].map((item) => (
            <div key={item.label} className="p-4 rounded-xl bg-bg-secondary/70 border border-white/[0.06] space-y-2.5">
              <div className="flex justify-between items-center">
                <span className="text-text-primary font-semibold">{item.label}</span>
                <span className="px-2 py-0.5 rounded-md bg-accent-cyan/15 font-mono text-accent-cyan font-bold">
                  ±{item.val} mm
                </span>
              </div>
              <input
                type="range"
                min={item.min}
                max={item.max}
                value={item.val}
                onChange={(e) => item.set(Number(e.target.value))}
                className="range-slider"
              />
              <div className="flex justify-between text-[10px] text-text-muted font-mono">
                <span>Strict ({item.min}mm)</span>
                <span>Relaxed ({item.max}mm)</span>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
          <button type="button" onClick={handleResetDefaults} className="btn-ghost text-xs py-2 px-3.5">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset ISO Defaults</span>
          </button>
          <button type="button" onClick={handleSaveTolerances} className="btn-primary text-xs py-2.5 px-5">
            {saved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saved ? 'Tolerances Saved' : 'Save Configured Tolerances'}</span>
          </button>
        </div>
      </div>

      {/* External API Keys & Built-In Engine Integrations */}
      <form onSubmit={handleSaveIntegrations} className="surface-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Key className="w-4 h-4 text-accent-cyan" />
            <div>
              <h2 className="text-base font-display font-bold text-text-primary">
                External API Keys & Engine Integrations
              </h2>
              <p className="text-[11px] text-text-muted">
                BuildGuard works 100% offline/locally out of the box. Add optional keys below to enable live cloud services.
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
              aiStatus?.gemini_valid_key_format || integrations?.api_keys?.openai?.valid_format
                ? 'bg-severity-success/10 text-severity-success border-severity-success/30'
                : 'bg-accent-cyan/10 text-accent-cyan border-accent-cyan/30'
            }`}
          >
            {aiStatus?.gemini_valid_key_format || integrations?.api_keys?.openai?.valid_format
              ? 'Live Cloud LLM Connected'
              : 'Built-In Physics & KB Active'}
          </span>
        </div>

        {/* Optional Cloud API Key Form */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* GEMINI_API_KEY */}
          <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-accent-cyan" />
                Google Gemini API (Optional)
              </span>
              {integrations?.api_keys?.gemini?.configured ? (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-severity-success/15 text-severity-success">
                  {integrations.api_keys.gemini.masked}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-severity-warning/15 text-severity-warning">
                  Fallback Active
                </span>
              )}
            </div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              Enables Gemini natural-language reasoning in AI Inspector & 4-Agent Swarm (<code className="font-mono text-text-secondary">GEMINI_API_KEY</code>, starts with <code className="font-mono text-text-secondary">AIza...</code>).
            </p>
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder={
                integrations?.api_keys?.gemini?.configured
                  ? `Saved (${integrations.api_keys.gemini.masked}) — enter new key to replace`
                  : 'AIzaSy... (leave blank for built-in DB Inspector)'
              }
              className="input-field py-2 text-xs font-mono"
            />
          </div>

          {/* OPENAI_API_KEY */}
          <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-accent-purple" />
                OpenAI API (Optional)
              </span>
              {integrations?.api_keys?.openai?.configured ? (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-severity-success/15 text-severity-success">
                  {integrations.api_keys.openai.masked}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/10 text-text-muted">
                  Optional
                </span>
              )}
            </div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              Alternative GPT-4o-mini LLM tool-calling engine (<code className="font-mono text-text-secondary">OPENAI_API_KEY</code>, starts with <code className="font-mono text-text-secondary">sk-...</code>).
            </p>
            <input
              type="password"
              value={openaiKey}
              onChange={(e) => setOpenaiKey(e.target.value)}
              placeholder={
                integrations?.api_keys?.openai?.configured
                  ? `Saved (${integrations.api_keys.openai.masked}) — enter new key to replace`
                  : 'sk-proj-... (optional)'
              }
              className="input-field py-2 text-xs font-mono"
            />
          </div>

          {/* OPENWEATHER_API_KEY */}
          <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary flex items-center gap-1.5">
                <CloudSun className="w-3.5 h-3.5 text-amber-400" />
                OpenWeatherMap API (Optional)
              </span>
              {integrations?.api_keys?.openweather?.configured ? (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-severity-success/15 text-severity-success">
                  {integrations.api_keys.openweather.masked}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/10 text-text-muted">
                  Physics Feed
                </span>
              )}
            </div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              Live satellite wind speed, ambient temp & WBGT alerts for Tower Crane telemetry (<code className="font-mono text-text-secondary">OPENWEATHER_API_KEY</code>).
            </p>
            <input
              type="password"
              value={weatherKey}
              onChange={(e) => setWeatherKey(e.target.value)}
              placeholder={
                integrations?.api_keys?.openweather?.configured
                  ? `Saved (${integrations.api_keys.openweather.masked}) — enter new key to replace`
                  : 'Enter OpenWeatherMap API key (optional)'
              }
              className="input-field py-2 text-xs font-mono"
            />
          </div>

          {/* GOOGLE_MAPS_API_KEY */}
          <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#7DD3FC]" />
                Google Maps Platform (Optional)
              </span>
              {integrations?.api_keys?.google_maps?.configured ? (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-severity-success/15 text-severity-success">
                  {integrations.api_keys.google_maps.masked}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/10 text-text-muted">
                  Optional
                </span>
              )}
            </div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              Enables satellite geolocation overlay (<code className="font-mono text-text-secondary">GOOGLE_MAPS_API_KEY</code>).
            </p>
            <input
              type="password"
              value={mapsKey}
              onChange={(e) => setMapsKey(e.target.value)}
              placeholder={
                integrations?.api_keys?.google_maps?.configured
                  ? `Saved (${integrations.api_keys.google_maps.masked}) — enter new key to replace`
                  : 'AIza... (optional)'
              }
              className="input-field py-2 text-xs font-mono"
            />
          </div>

          {/* ULTRALYTICS_API_KEY */}
          <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2.5 sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-accent-cyan" />
                Ultralytics YOLO Cloud API (Optional)
              </span>
              {integrations?.api_keys?.ultralytics?.configured ? (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-severity-success/15 text-severity-success">
                  {integrations.api_keys.ultralytics.masked}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/10 text-text-muted">
                  Local Weights Active
                </span>
              )}
            </div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              DefectVision cloud inference fallback (<code className="font-mono text-text-secondary">ULTRALYTICS_API_KEY</code>, starts with <code className="font-mono text-text-secondary">ul_...</code>) + optional HUB/dedicated endpoint URL.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="password"
                value={ultralyticsKey}
                onChange={(e) => setUltralyticsKey(e.target.value)}
                placeholder={
                  integrations?.api_keys?.ultralytics?.configured
                    ? `Saved (${integrations.api_keys.ultralytics.masked}) — enter new key to replace`
                    : 'ul_... (optional)'
                }
                className="input-field py-2 text-xs font-mono"
              />
              <input
                type="text"
                value={ultralyticsModelUrl}
                onChange={(e) => setUltralyticsModelUrl(e.target.value)}
                placeholder={
                  integrations?.api_keys?.ultralytics?.model_url
                    ? integrations.api_keys.ultralytics.model_url
                    : 'https://hub.ultralytics.com/models/... (optional)'
                }
                className="input-field py-2 text-xs font-mono"
              />
            </div>
          </div>

          {/* AUTODESK PLATFORM SERVICES (APS) */}
          <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-accent-cyan" />
                Autodesk Platform Services (APS)
              </span>
              {integrations?.api_keys?.autodesk_aps?.configured ? (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-severity-success/15 text-severity-success">
                  {integrations.api_keys.autodesk_aps.masked}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/10 text-text-muted">
                  Optional Cloud BIM
                </span>
              )}
            </div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              OAuth2 credentials from aps.autodesk.com (<code className="font-mono text-text-secondary">APS_CLIENT_ID</code> & <code className="font-mono text-text-secondary">APS_CLIENT_SECRET</code>).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={apsClientId}
                onChange={(e) => setApsClientId(e.target.value)}
                placeholder="APS Client ID"
                className="input-field py-2 text-xs font-mono"
              />
              <input
                type="password"
                value={apsClientSecret}
                onChange={(e) => setApsClientSecret(e.target.value)}
                placeholder="APS Client Secret"
                className="input-field py-2 text-xs font-mono"
              />
            </div>
          </div>

          {/* SPECKLE BIM DATA EXCHANGE */}
          <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-text-primary flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-accent-cyan" />
                Speckle BIM Data Exchange
              </span>
              {integrations?.api_keys?.speckle?.configured ? (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-severity-success/15 text-severity-success">
                  {integrations.api_keys.speckle.masked}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/10 text-text-muted">
                  Optional
                </span>
              )}
            </div>
            <p className="text-[11px] text-text-muted leading-relaxed">
              Speckle Server URL & Personal Access Token (<code className="font-mono text-text-secondary">SPECKLE_SERVER_URL</code>, <code className="font-mono text-text-secondary">SPECKLE_TOKEN</code>).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={speckleServerUrl}
                onChange={(e) => setSpeckleServerUrl(e.target.value)}
                placeholder={integrations?.api_keys?.speckle?.server_url || 'https://app.speckle.systems'}
                className="input-field py-2 text-xs font-mono"
              />
              <input
                type="password"
                value={speckleToken}
                onChange={(e) => setSpeckleToken(e.target.value)}
                placeholder="Speckle Personal Access Token"
                className="input-field py-2 text-xs font-mono"
              />
            </div>
          </div>
        </div>

        {/* Preferred AI Provider + Save Action */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-text-muted font-medium">Preferred Cloud LLM:</span>
            <select
              value={preferredProvider}
              onChange={(e) => setPreferredProvider(e.target.value as 'gemini' | 'openai')}
              className="bg-bg-secondary border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-text-primary focus:outline-none focus:border-accent-cyan"
            >
              <option value="gemini" className="bg-bg-card text-text-primary">Google Gemini</option>
              <option value="openai" className="bg-bg-card text-text-primary">OpenAI GPT-4o-mini</option>
            </select>
          </div>
          <button type="submit" disabled={savingKeys} className="btn-primary text-xs py-2 px-4 flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5" />
            <span>{savingKeys ? 'Saving to backend/.env...' : 'Save API Keys & Provider'}</span>
          </button>
        </div>

        {/* Always-On & Local Built-In Engines */}
        <div className="pt-3 border-t border-white/10 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-text-primary">
            <Cpu className="w-3.5 h-3.5 text-accent-cyan" />
            <span>Built-In Engines & Zero-Key Live Services</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
            <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-text-primary">Open3D C++ Core</p>
                <p className="text-[10px] text-text-muted">v{integrations?.local_engines?.open3d?.version || '0.20.0'}</p>
              </div>
              <CheckCircle2 className="w-4 h-4 text-severity-success shrink-0" />
            </div>

            <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-text-primary flex items-center gap-1">
                  <Globe className="w-3 h-3 text-accent-cyan" /> Wikipedia & bSDD REST APIs
                </p>
                <p className="text-[10px] text-text-muted">Zero-key Standards & IFC Dictionary</p>
              </div>
              <CheckCircle2 className="w-4 h-4 text-severity-success shrink-0" />
            </div>

            <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-text-primary">YOLOv8 / OpenCV Crack</p>
                <p className="text-[10px] text-text-muted">
                  {integrations?.local_engines?.yolo_weights?.active
                    ? 'Custom Weights Active'
                    : 'OpenCV Morphological Ready'}
                </p>
              </div>
              {integrations?.local_engines?.yolo_weights?.active ? (
                <CheckCircle2 className="w-4 h-4 text-severity-success shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-accent-cyan shrink-0" />
              )}
            </div>

            <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-text-primary">OpenCV SfM Pipeline</p>
                <p className="text-[10px] text-text-muted">Smart Scan & Drone Photogrammetry</p>
              </div>
              <CheckCircle2 className="w-4 h-4 text-severity-success shrink-0" />
            </div>

            <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-text-primary">IfcOpenShell BIM</p>
                <p className="text-[10px] text-text-muted">
                  {integrations?.local_engines?.ifcopenshell?.active
                    ? 'C++ IFC Kernel Active'
                    : 'ASCII IFC/OBJ/STL Parser'}
                </p>
              </div>
              <CheckCircle2 className="w-4 h-4 text-severity-success shrink-0" />
            </div>

            <div className="p-3 rounded-xl bg-bg-secondary border border-white/10 flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-text-primary">COLMAP Dense MVS</p>
                <p className="text-[10px] text-text-muted">
                  {integrations?.local_engines?.colmap?.active
                    ? 'COLMAP Binary Detected'
                    : 'Using OpenCV+Open3D SfM'}
                </p>
              </div>
              {integrations?.local_engines?.colmap?.active ? (
                <CheckCircle2 className="w-4 h-4 text-severity-success shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-accent-cyan shrink-0" />
              )}
            </div>
          </div>
        </div>
      </form>

      {/* Engineer Profile */}
      <form onSubmit={handleSaveProfile} className="surface-card p-6 space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-white/10">
          <User className="w-4 h-4 text-accent-cyan" />
          <h2 className="text-base font-display font-bold text-text-primary">Engineer Profile & Security</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block text-text-secondary font-semibold mb-1.5">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="input-field py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-text-secondary font-semibold mb-1.5">New Password (optional)</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Leave blank to keep current password"
                className="input-field py-2 pr-10 text-xs"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={savingProfile} className="btn-ghost text-xs py-2 px-4">
            {savingProfile ? 'Updating...' : 'Update Profile'}
          </button>
        </div>
      </form>

      {/* Theme & Display Mode */}
      <div className="surface-card p-6 space-y-4">
        <h2 className="text-base font-display font-bold text-text-primary">Visual Appearance & Themes</h2>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-text-secondary font-medium">Interface Visual Theme</p>
            <p className="text-[11px] text-text-muted">
              Dark Mode (High-contrast 3D LiDAR) or Light Mode (Architectural Daylight)
            </p>
          </div>
          <ThemeSwitcher />
        </div>
      </div>
    </div>
  );
};

export default SettingsPage;
