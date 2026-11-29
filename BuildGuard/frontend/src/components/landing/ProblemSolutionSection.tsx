import React from 'react';
import { AlertTriangle, Clock, DollarSign, FileX, Search, CheckCircle2, ScanEye, Cpu, FileCheck } from 'lucide-react';

const PROBLEMS = [
  {
    icon: AlertTriangle,
    title: 'Manual Inspection Bottlenecks',
    desc: 'Traditional tape measures and visual checks take days per floor. Human error misses subtle dimensional shifts.',
    impact: 'Weeks of delays per inspection cycle',
  },
  {
    icon: Clock,
    title: 'Deviations Go Undetected',
    desc: 'Without systematic 3D comparison, column offsets, slab thinning, and wall misalignments accumulate silently.',
    impact: '15-30% rework cost on average projects',
  },
  {
    icon: DollarSign,
    title: 'Costly Late-Stage Rework',
    desc: 'Structural corrections after concrete pours cost 10-50x more than early detection. Schedule impacts cascade.',
    impact: '$2-5M+ per major structural fix',
  },
  {
    icon: FileX,
    title: 'Disconnected Documentation',
    desc: 'Inspection notes, photos, and measurements scattered across spreadsheets, PDFs, and paper. No single source of truth.',
    impact: 'Audit failures, liability exposure',
  },
];

const SOLUTIONS = [
  {
    icon: ScanEye,
    title: 'Automated 3D Scanning',
    desc: 'Smartphone photogrammetry and LiDAR capture full site geometry in minutes. No specialized hardware required.',
    metric: '90% faster than manual survey',
  },
  {
    icon: Cpu,
    title: 'AI-Powered Alignment',
    desc: 'RANSAC + ICP registers planned BIM to actual scans with sub-centimeter accuracy. Fully automated pipeline.',
    metric: 'Fitness scores > 0.92 typical',
  },
  {
    icon: Search,
    title: 'Precision Deviation Detection',
    desc: 'Point-to-plane, Chamfer, and Hausdorff distances classify every component: Green/Yellow/Red/Gray status system.',
    metric: 'Detects 1mm+ positional shifts',
  },
  {
    icon: FileCheck,
    title: 'Unified Inspection Platform',
    desc: 'All findings, photos, 3D locations, and reports in one traceable database. Audit-ready with cryptographic ledger.',
    metric: '100% traceable inspection trail',
  },
];

export default function ProblemSolutionSection() {
  return (
    <section className="py-20 lg:py-28 relative">
      <div className="absolute inset-0 bg-gradient-to-br from-bg-primary via-bg-navy to-bg-secondary" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="text-center mb-16 animate-in">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-severity-critical/10 border border-severity-critical/30 text-severity-critical text-xs font-mono font-semibold mb-4">
            Field Inspection Gap
          </span>
          <h2 className="font-display font-bold text-4xl sm:text-5xl text-text-primary mb-4">
            Why Traditional Inspection <span className="text-gradient">Fails</span>
          </h2>
          <p className="text-lg text-text-secondary max-w-2xl mx-auto">
            Construction still relies on 2D drawings and manual tools for 3D reality. The gap creates risk.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6 mb-20">
          {PROBLEMS.map((problem, i) => (
            <article
              key={problem.title}
              className="surface-card-hover p-6 group relative overflow-hidden animate-in"
              style={{ animationDelay: `${i * 0.1}s` }}
            >
              <div className="flex items-start gap-4">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 transition-all duration-300 group-hover:scale-110"
                  style={{ background: 'linear-gradient(135deg, rgba(240,82,82,0.2), rgba(240,82,82,0.05))', border: '1px solid rgba(240,82,82,0.3)' }}
                >
                  <problem.icon className="w-6 h-6" style={{ color: '#F05252' }} />
                </div>
                <div className="flex-1">
                  <h3 className="font-display font-semibold text-lg text-text-primary mb-1">{problem.title}</h3>
                  <p className="text-sm text-text-secondary mb-3">{problem.desc}</p>
                  <div className="flex items-center gap-2 text-xs font-medium" style={{ color: '#F05252' }}>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{problem.impact}</span>
                  </div>
                </div>
              </div>
              <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-gradient-to-br from-severity-critical/10 to-transparent" />
            </article>
          ))}
        </div>

        <div className="relative">
          <div className="absolute left-1/2 top-0 bottom-0 w-px -translate-x-1/2 bg-gradient-to-b from-border-subtle via-accent-cyan/30 to-border-subtle" />
          
          <div id="automated-qa" className="scroll-mt-24 text-center mb-16 animate-in">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-severity-success/10 border border-severity-success/30 text-severity-success text-xs font-mono font-semibold mb-4">
              Spatial QA Engine
            </span>
            <h2 className="font-display font-bold text-4xl sm:text-5xl text-text-primary mb-4">
              Intelligent <span className="text-gradient">Automated Inspection</span>
            </h2>
            <p className="text-lg text-text-secondary max-w-2xl mx-auto">
              End-to-end pipeline from capture to certified report — all in one platform.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {SOLUTIONS.map((solution, i) => (
              <article
                key={solution.title}
                className="surface-card-hover p-6 group relative overflow-hidden animate-in"
                style={{ animationDelay: `${i * 0.1}s` }}
              >
                <div className="flex items-start gap-4">
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 transition-all duration-300 group-hover:scale-110"
                    style={{ background: 'linear-gradient(135deg, rgba(33,200,216,0.2), rgba(101,119,255,0.05))', border: '1px solid rgba(33,200,216,0.3)' }}
                  >
                    <solution.icon className="w-6 h-6" style={{ color: '#21C8D8' }} />
                  </div>
                  <div className="flex-1">
                    <h3 className="font-display font-semibold text-lg text-text-primary mb-1">{solution.title}</h3>
                    <p className="text-sm text-text-secondary mb-3">{solution.desc}</p>
                    <div className="flex items-center gap-2 text-xs font-medium" style={{ color: '#20B981' }}>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{solution.metric}</span>
                    </div>
                  </div>
                </div>
                <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-gradient-to-br from-accent-cyan/10 to-transparent" />
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}