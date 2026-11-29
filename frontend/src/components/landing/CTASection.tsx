import React from 'react';
import { ArrowRight, Sparkles, Shield, Zap, BarChart3 } from 'lucide-react';

const BENEFITS = [
  { icon: Sparkles, title: 'Sub-cm Accuracy', desc: 'RANSAC + ICP alignment with fitness > 0.92' },
  { icon: Zap, title: 'Real-time Processing', desc: 'Background workers with WebSocket progress' },
  { icon: Shield, title: 'Enterprise Security', desc: 'JWT auth, RBAC, audit logs, encryption' },
  { icon: BarChart3, title: 'Actionable Reports', desc: 'PDF/CSV/JSON with 3D heatmaps & tables' },
];

export default function CTASection() {
  return (
    <section className="py-20 lg:py-28 relative overflow-hidden">
      <div className="absolute inset-0 bg-mesh-gradient" />
      <div className="absolute inset-0 blueprint-grid opacity-20" />
      <div className="absolute inset-0 bg-gradient-to-br from-accent-cyan/5 via-transparent to-accent-purple/5" />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="glass-card rounded-3xl p-8 sm:p-12 lg:p-16 text-center relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-accent-cyan/10 via-transparent to-accent-purple/10" />
          
          <div className="relative z-10 max-w-3xl mx-auto">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-cyan/10 border border-accent-cyan/30 text-accent-cyan text-xs font-mono font-semibold mb-6 animate-in">
              Ready to Transform Your Construction Inspection?
            </span>

            <h2 className="font-display font-bold text-4xl sm:text-5xl lg:text-6xl text-text-primary mb-6 animate-in animate-in-delay-1">
              Turn Construction Data Into{' '}
              <span className="text-gradient">Actionable Intelligence</span>
            </h2>

            <p className="text-lg sm:text-xl text-text-secondary mb-10 animate-in animate-in-delay-2 max-w-2xl mx-auto leading-relaxed">
              Join leading construction firms detecting deviations early, reducing rework by 60%, and delivering projects on spec and on schedule.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mb-12 animate-in animate-in-delay-3">
              <a
                href="/register"
                className="btn-primary px-8 py-3.5 text-base gap-3 group"
              >
                Start Free Trial
                <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
              </a>
              <a
                href="/documentation"
                className="btn-ghost px-8 py-3.5 text-base gap-3"
              >
                View Documentation
              </a>
            </div>

            <div className="grid grid-cols-2 gap-6 mb-10 animate-in animate-in-delay-4">
              {BENEFITS.map((benefit, i) => (
                <div key={benefit.title} className="flex items-center gap-3 text-left p-4 rounded-xl bg-bg-card/50 backdrop-blur-xl border border-border-subtle/50">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{ background: 'linear-gradient(135deg, rgba(33,200,216,0.2), rgba(101,119,255,0.1))' }}
                  >
                    <benefit.icon className="w-5 h-5" style={{ color: '#21C8D8' }} />
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-text-primary">{benefit.title}</div>
                    <div className="text-xs text-text-muted">{benefit.desc}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-center gap-8 text-sm text-text-muted animate-in animate-in-delay-5">
              <span className="flex items-center gap-1">
                <Shield className="w-4 h-4" style={{ color: '#20B981' }} />
                SOC 2 Type II Certified
              </span>
              <span className="flex items-center gap-1">
                <Zap className="w-4 h-4" style={{ color: '#F5B942' }} />
                99.9% Uptime SLA
              </span>
              <span className="flex items-center gap-1">
                <BarChart3 className="w-4 h-4" style={{ color: '#8B5CF6' }} />
                10GB Max Upload
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}