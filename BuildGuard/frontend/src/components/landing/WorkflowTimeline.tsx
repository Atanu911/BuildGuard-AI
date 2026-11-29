import React from 'react';
import { CheckCircle, Clock, Loader2 } from 'lucide-react';

interface WorkflowStep {
  number: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  status: 'completed' | 'active' | 'pending';
}

const STEPS: WorkflowStep[] = [
  {
    number: '01',
    title: 'Upload BIM Model',
    description: 'Import your IFC/IFC4 structural model. Automatic element classification extracts columns, beams, slabs, walls with full geometry.',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="17 8 12 3 7 8" />
        <line x1="12" y1="3" x2="12" y2="15" />
      </svg>
    ),
    status: 'completed',
  },
  {
    number: '02',
    title: 'Upload Site Scan',
    description: 'Upload LiDAR PLY/PCD point clouds or capture with smartphone photogrammetry. Automatic preprocessing and quality validation.',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      </svg>
    ),
    status: 'active',
  },
  {
    number: '03',
    title: 'Preprocess & Align',
    description: 'Statistical outlier removal, voxel downsampling, normal estimation. RANSAC + ICP registration aligns planned vs actual with sub-cm accuracy.',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
      </svg>
    ),
    status: 'pending',
  },
  {
    number: '04',
    title: 'Detect Deviations',
    description: 'Point-to-plane, Chamfer, and Hausdorff distance analysis. Component-level geometric checks classify every structural element.',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
        <line x1="12" y1="9" x2="12" y2="13" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    ),
    status: 'pending',
  },
  {
    number: '05',
    title: 'Generate Report',
    description: 'Interactive 3D heatmaps, deviation tables, floor-by-floor breakdowns. Professional PDF/CSV/JSON exports for stakeholders.',
    icon: (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
        <polyline points="10 9 9 9 8 9" />
      </svg>
    ),
    status: 'pending',
  },
];

const STATUS_CONFIG: Record<'completed' | 'active' | 'pending', { color: string; Icon: React.ComponentType<{ className?: string }>; label: string }> = {
  completed: { color: '#20B981', Icon: CheckCircle, label: 'Complete' },
  active: { color: '#21C8D8', Icon: Loader2, label: 'In Progress' },
  pending: { color: '#9CA3AF', Icon: Clock, label: 'Pending' },
};

function StatusIcon({ status, className }: { status: 'completed' | 'active' | 'pending'; className?: string }) {
  const config = STATUS_CONFIG[status];
  const Icon = config.Icon as React.ComponentType<{ className?: string; stroke?: string }>;
  return <Icon className={className} stroke={config.color} />;
}

function StatusIconWhite({ status, className }: { status: 'completed' | 'active' | 'pending'; className?: string }) {
  const config = STATUS_CONFIG[status];
  const Icon = config.Icon as React.ComponentType<{ className?: string; stroke?: string }>;
  return <Icon className={className} stroke="white" />;
}

export default function WorkflowTimeline() {
  return (
    <section className="py-20 lg:py-28 relative">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16 animate-in">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-cyan/10 border border-accent-cyan/30 text-accent-cyan text-xs font-mono font-semibold mb-4">
            How It Works
          </span>
          <h2 className="font-display font-bold text-4xl sm:text-5xl text-text-primary mb-4">
            From BIM to Insight in <span className="text-gradient">5 Steps</span>
          </h2>
          <p className="text-lg text-text-secondary max-w-2xl mx-auto">
            Automated pipeline transforms your planned models and site scans into actionable deviation intelligence.
          </p>
        </div>

        <div className="relative">
          <div className="absolute left-6 top-0 bottom-0 w-0.5 bg-gradient-to-b from-accent-cyan/50 via-accent-blue/30 to-border-subtle" />
          
          <div className="space-y-10">
            {STEPS.map((step, index) => (
              <div
                key={step.number}
                className="relative flex gap-6 animate-in"
                style={{ animationDelay: `${index * 0.1}s` }}
              >
                <div className="relative flex-shrink-0 w-12 h-12 flex items-center justify-center z-10">
                  <div
                    className="relative w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300"
                    style={{
                      background: step.status === 'completed' ? STATUS_CONFIG[step.status].color : 'transparent',
                      border: `2px solid ${STATUS_CONFIG[step.status].color}`,
                      boxShadow: step.status === 'active' ? `0 0 0 4px ${STATUS_CONFIG[step.status].color}30` : 'none',
                    }}
                  >
                    {step.status === 'completed' ? (
                      <StatusIconWhite status={step.status} />
                    ) : step.status === 'active' ? (
                      <StatusIcon status={step.status} className="animate-spin" />
                    ) : (
                      <span className="font-mono font-bold text-xs" style={{ color: STATUS_CONFIG[step.status].color }}>
                        {step.number}
                      </span>
                    )}
                    <span
                      className="absolute -right-20 top-1/2 -translate-y-1/2 px-2 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-opacity duration-200"
                      style={{
                        background: STATUS_CONFIG[step.status].color,
                        color: step.status === 'pending' ? '#090D16' : 'white',
                        opacity: step.status === 'active' ? 1 : 0,
                      }}
                    >
                      {STATUS_CONFIG[step.status].label}
                    </span>
                  </div>
                  <div className="absolute left-5 top-10 bottom-0 w-0.5" style={{ background: `linear-gradient(to bottom, ${STATUS_CONFIG[step.status].color}, ${STATUS_CONFIG.pending.color})` }} />
                </div>

                <div className="flex-1 min-w-0 pt-1">
                  <div className="surface-card-hover p-5 sm:p-6 group relative overflow-hidden">
                    <div className="flex items-start gap-4">
                      <div
                        className="flex items-center justify-center w-12 h-12 rounded-xl flex-shrink-0 transition-all duration-300 group-hover:scale-110"
                        style={{
                          background: `linear-gradient(135deg, ${STATUS_CONFIG[step.status].color}20, ${STATUS_CONFIG[step.status].color}05)`,
                          border: `1px solid ${STATUS_CONFIG[step.status].color}30`,
                        }}
                      >
                        {step.icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-3 mb-2">
                          <span className="font-mono text-xs font-medium px-2 py-0.5 rounded-full" style={{
                            background: `${STATUS_CONFIG[step.status].color}15`,
                            color: STATUS_CONFIG[step.status].color,
                            border: `1px solid ${STATUS_CONFIG[step.status].color}30`,
                          }}>
                            Step {step.number}
                          </span>
                          <h3 className="font-display font-semibold text-lg text-text-primary">
                            {step.title}
                          </h3>
                        </div>
                        <p className="text-sm text-text-secondary leading-relaxed">
                          {step.description}
                        </p>
                      </div>
                    </div>
                    <div
                      className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                      style={{ background: `linear-gradient(135deg, ${STATUS_CONFIG[step.status].color}08, transparent)` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}