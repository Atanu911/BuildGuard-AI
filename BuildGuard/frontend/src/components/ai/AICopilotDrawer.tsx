import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Send,
  ShieldAlert,
  AlertTriangle,
  BookOpen,
  Wrench,
  X,
  Layers,
  Database,
} from 'lucide-react';
import { aiAPI } from '@/lib/api';

interface AICopilotProps {
  isOpen: boolean;
  onClose: () => void;
  selectedComponent?: any;
  projectId?: number;
  projectName?: string;
  onApplyViewerAction?: (action: any) => void;
}

export const AICopilotDrawer: React.FC<AICopilotProps> = ({
  isOpen,
  onClose,
  selectedComponent,
  projectId,
  projectName = 'ITC Royal Bengal',
  onApplyViewerAction,
}) => {
  const navigate = useNavigate();
  const [messages, setMessages] = useState<
    Array<{ sender: 'user' | 'ai'; text: string; model?: string; tools?: string[]; viewerAction?: any }>
  >([
    {
      sender: 'ai',
      text: `Hello, Engineer! I am BuildGuard AI Inspector ("Ask Your Building") for ${projectName}. Ask about floor deviations, critical defects, 4D progress, or inspection comparisons.`,
      model: 'BuildGuard DB-Grounded Inspector',
    },
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'diagnostic' | 'chat'>('diagnostic');
  const [diagResult, setDiagResult] = useState<any>(null);

  React.useEffect(() => {
    if (selectedComponent && isOpen) {
      handleInspect(selectedComponent);
    }
  }, [selectedComponent?.id, isOpen]);

  const handleInspect = async (comp: any) => {
    setLoading(true);
    try {
      const res = await aiAPI.inspect({
        component_id: comp.id,
        component_type: comp.type || 'Column',
        deviation_magnitude_mm: comp.deviation ?? 28.4,
        severity: comp.severity || 'warning',
        project_context: projectName,
        planned_coords: comp.planned_pos,
        actual_coords: comp.actual_pos,
      });
      setDiagResult(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const q = textToSend || inputQuery;
    if (!q.trim()) return;

    setMessages((prev) => [...prev, { sender: 'user', text: q }]);
    setInputQuery('');
    setLoading(true);

    try {
      const res = await aiAPI.chat({
        query: q,
        project_id: projectId,
        project_name: projectName,
      });
      const vAction = res.data.viewer_action;
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: res.data.response,
          model: res.data.model || 'BuildGuard DB Inspector',
          tools: res.data.tools_called || [],
          viewerAction: vAction,
        },
      ]);
      if (vAction && onApplyViewerAction) {
        onApplyViewerAction(vAction);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: 'Could not query inspection database right now. Please check that the BuildGuard backend is running.',
          model: 'Connection Error',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-bg-card/95 backdrop-blur-2xl border-l border-white/10 shadow-2xl flex flex-col justify-between">
      {/* Header */}
      <div className="p-4 border-b border-white/10 flex items-center justify-between bg-bg-secondary/70">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-accent-cyan via-accent-blue to-accent-purple flex items-center justify-center text-white shadow-glow-cyan">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-display font-bold text-text-primary">AI Inspector</h2>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-accent-cyan/15 text-accent-cyan border border-accent-cyan/30">
                DB TOOLS
              </span>
            </div>
            <p className="text-[10px] text-text-muted truncate max-w-[230px]">{projectName}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-white/5 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-white/10 text-xs font-semibold bg-bg-secondary/30">
        <button
          type="button"
          onClick={() => setActiveTab('diagnostic')}
          className={`flex-1 py-2.5 text-center border-b-2 transition-colors ${
            activeTab === 'diagnostic'
              ? 'border-accent-cyan text-accent-cyan'
              : 'border-transparent text-text-muted hover:text-text-primary'
          }`}
        >
          Entity Diagnostic
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`flex-1 py-2.5 text-center border-b-2 transition-colors ${
            activeTab === 'chat'
              ? 'border-accent-cyan text-accent-cyan'
              : 'border-transparent text-text-muted hover:text-text-primary'
          }`}
        >
          Ask Your Building
        </button>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {activeTab === 'diagnostic' ? (
          diagResult ? (
            <div className="space-y-4">
              <div
                className={`p-3.5 rounded-2xl border flex items-center gap-3 ${
                  diagResult.severity === 'critical'
                    ? 'bg-[#EF4444]/15 border-[#EF4444]/35 text-[#EF4444]'
                    : diagResult.severity === 'warning'
                    ? 'bg-[#FACC15]/15 border-[#FACC15]/35 text-[#FACC15]'
                    : diagResult.severity === 'correct'
                    ? 'bg-[#22C55E]/15 border-[#22C55E]/35 text-[#22C55E]'
                    : 'bg-[#9CA3AF]/15 border-[#9CA3AF]/35 text-[#9CA3AF]'
                }`}
              >
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <div>
                  <p className="font-bold text-xs uppercase tracking-wider">{diagResult.risk_assessment}</p>
                  <p className="text-[11px] text-text-secondary mt-0.5">{diagResult.safety_action}</p>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2">
                <span className="text-[10px] text-accent-cyan font-bold uppercase tracking-wider">
                  AI Structural Analysis
                </span>
                <p className="text-xs text-text-primary leading-relaxed whitespace-pre-line">
                  {diagResult.explanation}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2.5">
                <div className="flex items-center gap-1.5 text-text-primary font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#FACC15]" />
                  <span>Suspected Site Root Causes</span>
                </div>
                <ul className="space-y-1.5 pl-4 list-disc text-text-secondary text-[11px]">
                  {diagResult.root_causes?.map((cause: string, idx: number) => (
                    <li key={idx} className="leading-relaxed">{cause}</li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2">
                <div className="flex items-center gap-1.5 text-text-primary font-semibold">
                  <BookOpen className="w-3.5 h-3.5 text-accent-cyan" />
                  <span>Governing Building Codes</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {diagResult.code_compliance?.map((code: string, idx: number) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[10px] text-text-secondary"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-bg-secondary border border-white/10 space-y-2.5">
                <div className="flex items-center gap-1.5 text-text-primary font-semibold">
                  <Wrench className="w-3.5 h-3.5 text-[#22C55E]" />
                  <span>Recommended Engineering Actions</span>
                </div>
                <ul className="space-y-1.5 pl-4 list-disc text-text-secondary text-[11px]">
                  {diagResult.remedial_actions?.map((act: string, idx: number) => (
                    <li key={idx} className="leading-relaxed">{act}</li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="py-20 text-center text-text-muted">
              {loading ? (
                <div className="space-y-2">
                  <span className="w-5 h-5 border-2 border-accent-cyan border-t-transparent rounded-full animate-spin inline-block" />
                  <p>Running spatial diagnostic reasoning...</p>
                </div>
              ) : (
                <p>Select a structural component in the 3D model to run AI diagnostics.</p>
              )}
            </div>
          )
        ) : (
          <div className="space-y-3">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-2xl max-w-[92%] leading-relaxed ${
                  m.sender === 'user'
                    ? 'ml-auto bg-accent-blue/20 border border-accent-cyan/30 text-text-primary'
                    : 'bg-bg-secondary border border-white/10 text-text-secondary'
                }`}
              >
                <p className="whitespace-pre-line">{m.text}</p>
                {m.viewerAction && (
                  <button
                    type="button"
                    onClick={() => {
                      if (onApplyViewerAction) onApplyViewerAction(m.viewerAction);
                      else if (m.viewerAction.route) navigate(m.viewerAction.route);
                    }}
                    className="mt-2.5 px-3 py-1.5 rounded-lg bg-accent-cyan/15 hover:bg-accent-cyan/25 border border-accent-cyan/30 text-accent-cyan text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Layers className="w-3 h-3" />
                    <span>
                      Focus in 3D{m.viewerAction.floor_number ? ` (Floor ${m.viewerAction.floor_number})` : ''}
                    </span>
                  </button>
                )}
                {m.sender === 'ai' && (m.model || (m.tools && m.tools.length > 0)) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pt-1.5 border-t border-white/5 text-[9px] text-accent-cyan/80">
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5" />
                      {m.model}
                    </span>
                    {m.tools && m.tools.length > 0 && (
                      <span className="inline-flex items-center gap-1 font-mono text-text-muted">
                        <Database className="w-2.5 h-2.5" />
                        {m.tools.join(', ')}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="p-3 rounded-2xl bg-bg-secondary text-text-muted text-xs flex items-center gap-2">
                <span className="w-3.5 h-3.5 border-2 border-accent-cyan border-t-transparent rounded-full animate-spin shrink-0" />
                <span>Querying real inspection database...</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Chat Input */}
      <div className="p-3 border-t border-white/10 bg-bg-secondary/60 space-y-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1 text-[10px]">
          {[
            'What is wrong with my building?',
            'Show critical deviations on second floor',
            'Summarize 4D construction progress',
            'Any surface defects recorded?',
          ].map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setActiveTab('chat');
                handleSendMessage(chip);
              }}
              className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/10 text-accent-cyan whitespace-nowrap border border-white/10"
            >
              {chip}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
            placeholder="Ask AI Inspector about floors, deviations, or progress..."
            className="flex-1 px-3 py-2 bg-bg-card border border-white/10 rounded-xl text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-cyan"
          />
          <button
            type="button"
            onClick={() => handleSendMessage()}
            disabled={loading}
            className="p-2 rounded-xl bg-gradient-to-r from-accent-cyan to-accent-blue text-white shadow-glow-cyan hover:opacity-95 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default AICopilotDrawer;
