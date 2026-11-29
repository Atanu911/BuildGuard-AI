import React from 'react';
import type { AIAssessment } from '../types/urban.types';

interface Props { assessment: AIAssessment | null; loading?: boolean }

function ScoreBar({ score, label }: { score: number; label: string }) {
  const cls =
    score < 30 ? 'hud-score-low' :
    score < 55 ? 'hud-score-moderate' :
    score < 75 ? 'hud-score-high' : 'hud-score-critical';
  const color =
    score < 30 ? '#7DD3FC' :
    score < 55 ? '#7DD3FC' :
    score < 75 ? '#F5A623' : '#FF4D4D';
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="hud-mono text-[10px] text-text-muted">Operational complexity</span>
        <span className="hud-mono text-[11px] font-bold" style={{ color }}>
          {score}/100 · {label}
        </span>
      </div>
      <div className="hud-bar-track">
        <div className={`hud-bar-fill ${cls}`} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

export const AIAssessmentsPanel: React.FC<Props> = ({ assessment, loading }) => {
  if (loading) return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-accent-purple animate-pulse" />
        <p className="hud-label text-[10px] text-accent-purple">AI ASSESSMENTS</p>
      </div>
      <div className="shimmer h-8 rounded-sm" />
      <div className="shimmer h-5 rounded-sm" />
    </div>
  );

  if (!assessment) return null;

  const egressColor = assessment.egressLabel === 'GOOD' ? '#7DD3FC'
    : assessment.egressLabel === 'ACCEPTABLE' ? '#7DD3FC'
    : assessment.egressLabel === 'CONCERN'    ? '#F5A623' : '#FF4D4D';

  const mins = Math.floor(assessment.predictedEgressSeconds / 60);
  const secs = assessment.predictedEgressSeconds % 60;
  const egressStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-accent-purple" />
        <p className="hud-label text-[10px] text-accent-purple">AI ASSESSMENTS</p>
        <span className="hud-badge-estimate ml-auto">ESTIMATE</span>
      </div>

      <ScoreBar score={assessment.operationalComplexity} label={assessment.complexityLabel} />

      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] mt-2">
        <span className="text-text-muted flex items-center gap-1">↗ Predicted egress</span>
        <span className="font-mono font-bold" style={{ color: egressColor }}>
          {egressStr} · {assessment.egressLabel}
        </span>

        <span className="text-text-muted flex items-center gap-1">★ Solar potential</span>
        <span className="font-mono text-[#F5A623]">
          {assessment.solar.installedKwp} kWp · {assessment.solar.annualKwh.toLocaleString()} kWh/yr
        </span>
        <span className="text-text-muted pl-3 col-span-1">≈ homes powered</span>
        <span className="font-mono text-[#7DD3FC]">{assessment.solar.homesPowered}</span>
      </div>
    </div>
  );
};

export default AIAssessmentsPanel;
