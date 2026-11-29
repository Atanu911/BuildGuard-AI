import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Send,
  Mic,
  MicOff,
  Database,
  Layers,
  ShieldAlert,
  Building,
  Users,
  Globe,
  ExternalLink,
  BookOpen,
  Search,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Cpu,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { aiAPI, projectsAPI } from '@/lib/api';
import { useProjectStore } from '@/stores/projectStore';

export const AIInspectorPage: React.FC = () => {
  const { currentProject, activeProjectId } = useProjectStore();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number>(
    currentProject?.id || activeProjectId || 1
  );
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState<any>(null);
  const [listening, setListening] = useState(false);

  // Multi-Agent Swarm Mode vs Single Chat Mode
  const [mode, setMode] = useState<'swarm' | 'chat'>('swarm');
  const [swarmResult, setSwarmResult] = useState<any>(null);

  // Live Wikipedia & Google Standards Search
  const [wikiQuery, setWikiQuery] = useState('Industry Foundation Classes');
  const [wikiResult, setWikiResult] = useState<any>(null);
  const [wikiLoading, setWikiLoading] = useState(false);

  const loadHistory = async (pid: number) => {
    try {
      const res = await aiAPI.history(pid);
      setMessages(res.data || []);
    } catch {}
  };

  const runKnowledgeLookup = async (q: string) => {
    setWikiLoading(true);
    try {
      const res = await aiAPI.knowledge(q);
      setWikiResult(res.data);
    } catch {
      toast.error('Failed to look up Wikipedia / Engineering standards');
    } finally {
      setWikiLoading(false);
    }
  };

  useEffect(() => {
    projectsAPI
      .list()
      .then((res) => {
        setProjects(res.data || []);
        if (currentProject?.id) setSelectedProjectId(currentProject.id);
        else if (res.data?.length) setSelectedProjectId(res.data[0].id);
      })
      .catch(() => {});
    aiAPI.status().then((res) => setAiStatus(res.data)).catch(() => {});
    runKnowledgeLookup('Industry Foundation Classes');
  }, [currentProject?.id]);

  useEffect(() => {
    if (selectedProjectId) loadHistory(selectedProjectId);
  }, [selectedProjectId]);

  const sendQuery = async (customText?: string) => {
    const q = (customText ?? input).trim();
    if (!q) return;
    const proj = projects.find((p) => p.id === selectedProjectId);

    if (!customText) setInput('');
    setLoading(true);

    if (mode === 'swarm') {
      try {
        const res = await aiAPI.swarm({
          query: q,
          project_id: selectedProjectId,
          project_name: proj?.name,
        });
        setSwarmResult(res.data);
        if (res.data?.knowledge) setWikiResult(res.data.knowledge);
        loadHistory(selectedProjectId);
        toast.success('4-Agent Engineering Swarm consensus generated!');
      } catch {
        toast.error('Failed to execute 4-Agent Swarm');
      } finally {
        setLoading(false);
      }
      return;
    }

    setMessages((prev) => [
      ...prev,
      { id: Date.now(), role: 'user', content: q, created_at: new Date().toISOString() },
    ]);

    try {
      const res = await aiAPI.chat({
        query: q,
        project_id: selectedProjectId,
        project_name: proj?.name,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'assistant',
          content: res.data.response,
          tools_called_json: JSON.stringify(res.data.tools_called || []),
          viewer_action_json: res.data.viewer_action ? JSON.stringify(res.data.viewer_action) : null,
          model_used: res.data.model,
          created_at: new Date().toISOString(),
        },
      ]);
    } catch {
      toast.error('Failed to query AI Construction Inspector');
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      toast.error('Voice speech recognition is not supported in this browser.');
      return;
    }
    const recognition = new SpeechRec();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    setListening(true);
    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput(transcript);
        sendQuery(transcript);
      }
      setListening(false);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  const quickPrompts = [
    'Inspect Floor 2 columns & ASTM C1074 curing status',
    'What is wrong with my building right now?',
    'Check crane wind safety & 4D schedule delays',
    'Verify openBIM IFC & IDS compliance score',
    'Analyze surface defects & structural crack limits',
  ];

  const getStatusBadge = (status: string) => {
    if (status === 'critical')
      return { color: '#EF4444', icon: XCircle, label: 'CRITICAL' };
    if (status === 'warning')
      return { color: '#FACC15', icon: AlertTriangle, label: 'CAUTION' };
    return { color: '#22C55E', icon: CheckCircle2, label: 'VERIFIED' };
  };

  return (
    <div className="space-y-6 animate-in max-w-[1440px] mx-auto pb-10">
      {/* Header */}
      <div className="glass-card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-accent-cyan/15 border border-accent-cyan/30 text-accent-cyan text-[11px] font-bold inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              4-AGENT COLLABORATIVE SWARM · WIKIPEDIA & GOOGLE GROUNDED
            </span>
            <span className="text-[11px] font-mono text-[#22C55E]">
              {aiStatus?.active_mode === 'live_llm' ? 'Live LLM + DB Tools' : 'DB Tools + Live Wikipedia API Active'}
            </span>
          </div>
          <h1 className="text-2xl font-display font-bold text-text-primary tracking-tight">
            Multi-Agent AI Inspector & Standards Research
          </h1>
          <p className="text-xs text-text-secondary mt-0.5">
            Coordinates BIM Geometry, Structural/ASTM C1074, Site Safety/Crane, and Live Wikipedia/Google Standards Agents simultaneously.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Mode Switcher */}
          <div className="flex items-center p-1 rounded-xl bg-bg-secondary border border-white/10">
            <button
              type="button"
              onClick={() => setMode('swarm')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                mode === 'swarm'
                  ? 'bg-gradient-to-r from-accent-cyan to-accent-blue text-white shadow-glow-cyan'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>4-Agent Swarm</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('chat')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                mode === 'chat'
                  ? 'bg-gradient-to-r from-accent-cyan to-accent-blue text-white shadow-glow-cyan'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Chat Log</span>
            </button>
          </div>

          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-bg-secondary border border-white/10 text-xs">
            <Building className="w-3.5 h-3.5 text-accent-cyan" />
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(Number(e.target.value))}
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

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Swarm / Chat Workspace (Col 8) */}
        <div className="lg:col-span-8 space-y-4">
          {/* Prompt Input Bar Card */}
          <div className="surface-card p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {quickPrompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => sendQuery(p)}
                  className="px-3 py-1 rounded-full bg-bg-secondary hover:bg-white/10 border border-white/10 text-[11px] text-accent-cyan transition-colors"
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleVoiceInput}
                title="Voice Input"
                className={`p-2.5 rounded-xl border transition-colors ${
                  listening
                    ? 'bg-[#EF4444]/20 border-[#EF4444]/40 text-[#EF4444]'
                    : 'bg-bg-secondary border-white/10 text-text-muted hover:text-accent-cyan'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendQuery()}
                placeholder="Ask the 4-Agent Swarm e.g. 'Inspect Floor 2 columns & concrete maturity'..."
                className="input-field py-2.5 text-xs flex-1"
              />
              <button
                type="button"
                onClick={() => sendQuery()}
                disabled={loading}
                className="btn-primary py-2.5 px-4 text-xs"
              >
                {loading ? (
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{mode === 'swarm' ? 'Deploy Swarm' : 'Ask'}</span>
              </button>
            </div>
          </div>

          {/* 4-Agent Swarm Display */}
          {mode === 'swarm' ? (
            <div className="space-y-4">
              {!swarmResult && !loading && (
                <div className="surface-card p-8 text-center space-y-3">
                  <Users className="w-10 h-10 text-accent-cyan mx-auto opacity-85" />
                  <h2 className="text-base font-display font-bold text-text-primary">
                    Ready to Deploy 4-Agent Collaborative Swarm
                  </h2>
                  <p className="text-xs text-text-muted max-w-lg mx-auto">
                    Click any quick prompt above or type your engineering question to run OpenBIM Geometry, ASTM Concrete Materials, Site Crane Safety, and Live Wikipedia/Google Standards agents in parallel.
                  </p>
                  <button
                    type="button"
                    onClick={() => sendQuery('Full site & structural audit for Floor 2, ASTM C1074 curing, and crane safety')}
                    className="btn-primary text-xs py-2 px-5 mx-auto"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>Run Instant Full-Site 4-Agent Audit</span>
                  </button>
                </div>
              )}

              {swarmResult && (
                <div className="space-y-4">
                  {/* Chief Inspector Consensus Verdict */}
                  <div className="glass-card p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-accent-cyan flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4" />
                        Chief Inspector Multi-Agent Consensus · {swarmResult.project_name}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/35">
                        IDS Score: {swarmResult.ids_compliance_pct}%
                      </span>
                    </div>
                    <p className="text-xs text-text-primary leading-relaxed">
                      {swarmResult.chief_verdict}
                    </p>
                    {swarmResult.viewer_action && (
                      <button
                        type="button"
                        onClick={() => navigate(swarmResult.viewer_action.route || `/viewer/${selectedProjectId}`)}
                        className="btn-primary text-xs py-1.5 px-3.5"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Focus Issue in 3D Digital Twin</span>
                      </button>
                    )}
                  </div>

                  {/* 4 Specialist Agent Output Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {(swarmResult.agents || []).map((ag: any) => {
                      const badge = getStatusBadge(ag.status);
                      const BadgeIcon = badge.icon;
                      return (
                        <div key={ag.agent_id} className="surface-card p-4 space-y-2.5 flex flex-col justify-between">
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h3 className="text-xs font-bold text-text-primary">{ag.name}</h3>
                                <p className="text-[10px] font-mono text-accent-cyan">{ag.specialty}</p>
                              </div>
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase"
                                style={{
                                  backgroundColor: `${badge.color}20`,
                                  color: badge.color,
                                  border: `1px solid ${badge.color}40`,
                                }}
                              >
                                <BadgeIcon className="w-2.5 h-2.5" />
                                {badge.label}
                              </span>
                            </div>
                            <p className="text-xs text-text-secondary leading-relaxed">
                              {ag.finding}
                            </p>
                          </div>
                          <div className="pt-2 border-t border-white/10 text-[11px] text-text-muted">
                            <strong className="text-text-primary">Action:</strong> {ag.recommendation}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Persistent Chat History View */
            <div className="surface-card flex flex-col h-[500px] overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {messages.map((m) => {
                  const tools = m.tools_called_json ? JSON.parse(m.tools_called_json) : [];
                  const viewerAction = m.viewer_action_json ? JSON.parse(m.viewer_action_json) : null;
                  return (
                    <div
                      key={m.id}
                      className={`p-4 rounded-2xl max-w-[85%] text-xs leading-relaxed ${
                        m.role === 'user'
                          ? 'ml-auto bg-accent-blue/20 border border-accent-cyan/35 text-text-primary'
                          : 'bg-bg-secondary border border-white/10 text-text-secondary'
                      }`}
                    >
                      <p className="whitespace-pre-line">{m.content}</p>
                      {viewerAction && (
                        <button
                          type="button"
                          onClick={() => navigate(viewerAction.route || `/viewer/${selectedProjectId}`)}
                          className="mt-3 btn-primary text-[11px] py-1.5 px-3"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>Inspect in 3D Twin</span>
                        </button>
                      )}
                      {m.role === 'assistant' && (
                        <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2 border-t border-white/5 text-[10px] text-text-muted">
                          <span className="text-accent-cyan font-medium">{m.model_used || 'BuildGuard DB Inspector'}</span>
                          {tools.length > 0 && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Database className="w-3 h-3" />
                              Tools: {tools.join(', ')}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Live Wikipedia & Google Engineering Knowledge Engine (Col 4) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="surface-card p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-accent-cyan" />
                <h2 className="text-sm font-semibold text-text-primary">
                  Live Wikipedia & Google Standards
                </h2>
              </div>
              {wikiResult?.live_wikipedia_connected && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/30">
                  LIVE WIKI API
                </span>
              )}
            </div>

            {/* Knowledge Query Bar */}
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={wikiQuery}
                onChange={(e) => setWikiQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runKnowledgeLookup(wikiQuery)}
                placeholder="Search Wikipedia / codes (e.g. ASTM C1074, IFC)..."
                className="input-field py-2 text-xs flex-1"
              />
              <button
                type="button"
                onClick={() => runKnowledgeLookup(wikiQuery)}
                disabled={wikiLoading}
                className="btn-primary py-2 px-3 text-xs"
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {['ASTM C1074 Concrete', 'Industry Foundation Classes', 'Iterative closest point', 'Structural health monitoring'].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setWikiQuery(tag);
                    runKnowledgeLookup(tag);
                  }}
                  className="text-[10px] px-2 py-0.5 rounded bg-bg-secondary border border-white/10 text-text-secondary hover:text-accent-cyan transition-colors"
                >
                  {tag}
                </button>
              ))}
            </div>

            {/* Wikipedia Articles */}
            {wikiLoading ? (
              <div className="h-32 rounded-xl shimmer" />
            ) : (
              <div className="space-y-3">
                {(wikiResult?.wikipedia_articles || []).map((art: any, idx: number) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-bg-secondary border border-white/10 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-bold text-text-primary flex items-center gap-1.5">
                        <BookOpen className="w-3.5 h-3.5 text-accent-cyan shrink-0" />
                        <span>{art.title}</span>
                      </h3>
                      <a
                        href={art.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] text-accent-cyan hover:underline inline-flex items-center gap-0.5 shrink-0"
                      >
                        Wiki <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                    <p className="text-[11px] text-text-secondary leading-relaxed">{art.summary}</p>
                    <p className="text-[9px] font-mono text-text-muted">{art.source}</p>
                  </div>
                ))}

                {/* Direct Google Search / Google Scholar / buildingSMART Reference Links */}
                {wikiResult?.web_links && (
                  <div className="p-3.5 rounded-xl bg-bg-secondary border border-white/10 space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted block">
                      External Web & Research Engines
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={wikiResult.web_links.google_search}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-ghost text-[11px] py-1.5 px-2.5 justify-between"
                      >
                        <span>Google Search</span>
                        <ExternalLink className="w-3 h-3 text-accent-cyan" />
                      </a>
                      <a
                        href={wikiResult.web_links.google_scholar}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-ghost text-[11px] py-1.5 px-2.5 justify-between"
                      >
                        <span>Google Scholar</span>
                        <ExternalLink className="w-3 h-3 text-accent-blue" />
                      </a>
                      <a
                        href={wikiResult.web_links.wikipedia_search}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-ghost text-[11px] py-1.5 px-2.5 justify-between"
                      >
                        <span>Wikipedia Full</span>
                        <ExternalLink className="w-3 h-3 text-text-primary" />
                      </a>
                      <a
                        href={wikiResult.web_links.buildingsmart_standards}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-ghost text-[11px] py-1.5 px-2.5 justify-between"
                      >
                        <span>buildingSMART</span>
                        <ExternalLink className="w-3 h-3 text-[#22C55E]" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-bg-secondary border border-white/10 text-[11px] text-text-muted flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-[#FACC15] shrink-0 mt-0.5" />
            <span>
              AI Swarm diagnostics retrieve stored database & IoT records alongside live Wikipedia definitions. Licensed structural engineer review is required for final sign-off.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AIInspectorPage;
