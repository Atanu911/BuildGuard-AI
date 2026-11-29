import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building,
  ChevronRight,
  Zap,
  Compass,
  Menu,
  X,
} from 'lucide-react';
import ThemeSwitcher from '../components/ui/ThemeSwitcher';

// New premium landing components
import HeroScene3D from '../components/landing/HeroScene3D';
import AnimatedCounter from '../components/landing/AnimatedCounter';
import TickerStrip from '../components/landing/TickerStrip';
import FeatureCard from '../components/landing/FeatureCard';
import WorkflowTimeline from '../components/landing/WorkflowTimeline';
import ProblemSolutionSection from '../components/landing/ProblemSolutionSection';
import CTASection from '../components/landing/CTASection';

// Icons for features
import { Layers, ScanLine, FileText, Cpu, Sparkles, Award, GitBranch, Smartphone, Plane, ScanSearch } from 'lucide-react';

const FEATURES = [
  {
    title: 'Interactive 3D Heatmap Workspace',
    description: 'Switch between Overlay, Heatmap, BIM Blueprint, Point Cloud Scan, and Wireframe views. Click any structural element to inspect coordinates and deviation details.',
    icon: Layers,
    iconColor: '#21C8D8',
    modelType: 'comparison' as const,
    href: '/viewer/1',
  },
  {
    title: 'AI Structural Forensic Inspector',
    description: 'Diagnose root causes with civil code intelligence referencing IS 456, ACI 117, ISO 4463. Four-agent swarm: Geometry, Materials, Safety, Standards.',
    icon: Sparkles,
    iconColor: '#8B5CF6',
    modelType: 'ai' as const,
    href: '/ai-inspector',
  },
  {
    title: 'Smart Scan · Mobile Photogrammetry',
    description: 'Capture site buildings via smartphone photos or video; run COLMAP photogrammetry into exportable PLY scans for immediate deviation analysis.',
    icon: Smartphone,
    iconColor: '#6577FF',
    modelType: 'scan' as const,
    href: '/smart-scan',
  },
  {
    title: 'DroneVision · Aerial Intelligence',
    description: 'Process drone imagery and flight timelines against planned BIM models to flag roof, facade, and structural variances with historical comparison.',
    icon: Plane,
    iconColor: '#F5B942',
    modelType: 'scan' as const,
    href: '/drone-vision',
  },
  {
    title: 'DefectVision · Surface Inspection',
    description: 'Detect concrete cracks, spalling, water stains with YOLOv8. Map findings directly into 3D model components and generate BCF issues.',
    icon: ScanSearch,
    iconColor: '#F05252',
    modelType: 'analysis' as const,
    href: '/defects',
  },
  {
    title: '4D TimeTravel · Progress Monitoring',
    description: 'Scrub chronological 4D checkpoints with timeline slider playback. Visualize construction progress floor-by-floor against planned schedule.',
    icon: GitBranch,
    iconColor: '#20B981',
    modelType: 'bim' as const,
    href: '/progress',
  },
  {
    title: 'Automated Report Generation',
    description: 'Professional PDF/CSV/JSON reports with 3D screenshots, deviation tables, floor breakdowns, and executive summaries. Audit-ready documentation.',
    icon: FileText,
    iconColor: '#A855F7',
    modelType: 'report' as const,
    href: '/reports',
  },
  {
    title: 'openBIM BCF v2.1 & IDS Validator',
    description: 'Export Revit/Solibri BCF viewpoints, validate ISO 19650 IDS rules, anchor verification on SHA-256 cryptographic audit ledger.',
    icon: Award,
    iconColor: '#21C8D8',
    modelType: 'bim' as const,
    href: '/openbim-hub',
  },
];

const NAV_LINKS = [
  { id: 'overview', label: 'Overview' },
  { id: 'inspection-engine', label: '3D Inspection' },
  { id: 'pipeline', label: 'BIM Pipeline' },
  { id: 'features', label: 'Modules' },
  { id: 'case-study', label: 'Case Study' },
];

export const LandingPage: React.FC = () => {
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 20);
      const scrollPos = window.scrollY + 140;
      for (let i = NAV_LINKS.length - 1; i >= 0; i--) {
        const el = document.getElementById(NAV_LINKS[i].id);
        if (el && el.offsetTop <= scrollPos) {
          setActiveSection(NAV_LINKS[i].id);
          break;
        }
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const scrollToSection = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    setActiveSection(id);
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState(null, '', `#${id}`);
    }
  };

  return (
    <div
      className="min-h-screen text-text-primary overflow-x-clip transition-colors"
      style={{
        background:
          'radial-gradient(circle at 38% 12%, rgb(var(--bg-navy)) 0%, rgb(var(--bg-primary)) 55%)',
      }}
    >
      {/* ── Fixed Top Navbar (Matches Dashboard Spatial HUD Bar) ── */}
      <header
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
          scrolled
            ? 'backdrop-blur-2xl bg-bg-primary/85 border-b border-border-subtle/50 shadow-sm'
            : 'bg-bg-primary/65 backdrop-blur-md border-b border-border-subtle/30'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 group shrink-0">
            <div className="w-9 h-9 rounded-full bg-white/80 dark:bg-[#0E1B30]/80 border border-slate-200 dark:border-white/15 flex items-center justify-center group-hover:scale-105 transition-transform">
              <Building className="w-4 h-4 text-emerald-600 dark:text-[#A3E635]" />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-sans font-bold text-lg tracking-tight text-text-primary">
                BuildGuard
              </span>
              <span className="text-xs font-bold text-emerald-600 dark:text-[#A3E635]">
                AI
              </span>
            </div>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-1 p-1 rounded-full bg-white/80 dark:bg-[#0E1B30]/75 border border-slate-200 dark:border-white/15 text-xs font-medium shadow-sm backdrop-blur-xl"
          >
            {NAV_LINKS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => scrollToSection(e, item.id)}
                  className={`px-3.5 py-1.5 rounded-full transition-all ${
                    isActive
                      ? 'bg-gradient-to-br from-[#A3E635] to-[#38BDF8] text-slate-950 font-semibold shadow-sm'
                      : 'text-text-secondary hover:text-text-primary hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            <Link
              to="/dashboard"
              className="px-3.5 py-1.5 rounded-full text-emerald-600 dark:text-[#A3E635] font-semibold hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              Dashboard
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <ThemeSwitcher />
            <Link
              to="/login"
              className="hidden sm:inline-flex px-3.5 py-2 rounded-xl text-xs font-semibold text-text-secondary hover:text-text-primary transition-colors"
            >
              Sign In
            </Link>
            <Link to="/register" className="btn-primary text-xs py-2 px-4">
              <span>Get Started</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-xl bg-bg-card border border-border-subtle text-text-secondary hover:text-text-primary transition-colors"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-border-subtle bg-bg-card/95 backdrop-blur-xl px-4 py-3 space-y-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => scrollToSection(e, item.id)}
                className={`block px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  activeSection === item.id
                    ? 'bg-accent-cyan/12 text-accent-cyan'
                    : 'text-text-secondary hover:bg-bg-primary hover:text-text-primary'
                }`}
              >
                {item.label}
              </a>
            ))}
            <div className="flex items-center gap-2 pt-2 border-t border-border-subtle">
              <Link to="/viewer/1" className="btn-ghost text-xs py-2 flex-1">
                3D Studio
              </Link>
              <Link to="/login" className="btn-ghost text-xs py-2 flex-1">
                Sign In
              </Link>
            </div>
          </div>
        )}
      </header>
      <div className="h-16" aria-hidden="true" />

      {/* ── Ticker Strip ── */}
      <TickerStrip />

      {/* ── Hero ── */}
      <section id="overview" className="scroll-mt-20 relative blueprint-grid border-b border-border-subtle/50 overflow-hidden">
        <div className="absolute -top-32 left-1/4 w-[520px] h-[520px] bg-accent-cyan/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="absolute top-24 right-[10%] w-[420px] h-[420px] bg-accent-purple/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-bg-primary/30 to-bg-primary pointer-events-none" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 pt-14 pb-20 lg:pt-16 lg:pb-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Left copy */}
          <div className="lg:col-span-6 space-y-6 animate-in">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-accent-cyan/10 border border-accent-cyan/25 text-accent-cyan text-xs font-semibold">
              <Compass className="w-3.5 h-3.5" />
              <span>Portronics Spatial Intelligence · 3D Construction QA Platform</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.4rem] font-display font-extrabold tracking-tight text-text-primary leading-[1.07]">
              Detect Construction Deviations <span className="text-gradient">Before They Become Costly Problems</span>
            </h1>

            <p className="text-base sm:text-[17px] text-text-secondary leading-relaxed max-w-xl">
              Compare planned BIM models with real-world 3D site scans. Detect dimensional errors, identify missing components, and visualize construction deviations with intelligent spatial analysis.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <Link to="/register" className="btn-primary py-3 px-6">
                <Zap className="w-4 h-4" />
                <span>Start New Project</span>
              </Link>
              <Link to="/viewer/1" className="btn-ghost py-3 px-6">
                <span>Explore Platform</span>
              </Link>
            </div>

            {/* Key metrics */}
            <div className="grid grid-cols-3 gap-6 pt-8 border-t border-border-subtle/50 max-w-lg">
              <div className="space-y-1">
                <div className="text-2xl sm:text-3xl font-bold font-display text-text-primary tabular-nums">
                  <AnimatedCounter value={92} suffix="%" duration={1800} />
                </div>
                <p className="text-xs text-text-muted">Within Tolerance</p>
              </div>
              <div className="space-y-1">
                <div className="text-2xl sm:text-3xl font-bold font-display text-accent-cyan tabular-nums">
                  <AnimatedCounter value={3} suffix=" min" duration={1500} />
                </div>
                <p className="text-xs text-text-muted">Scan Alignment</p>
              </div>
              <div className="space-y-1">
                <div className="text-2xl sm:text-3xl font-bold font-display text-severity-success tabular-nums">
                  <AnimatedCounter value={60} suffix="%" duration={2000} />
                </div>
                <p className="text-xs text-text-muted">Rework Reduced</p>
              </div>
            </div>
          </div>

          {/* Right — Interactive 3D twin */}
          <div className="lg:col-span-6 animate-in animate-in-delay-2">
            <div className="glass-card p-4 sm:p-5 space-y-3.5 rounded-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-severity-critical/15 border border-severity-critical/30 text-xs">
                  <span className="w-2 h-2 rounded-full bg-severity-critical animate-ping" />
                  <span className="font-semibold text-severity-critical">Column C04 Offset</span>
                  <span className="font-mono font-bold text-text-primary">Δ 42.0 mm</span>
                </div>
              </div>

              <HeroScene3D />

              <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl bg-bg-secondary/90 border border-border-subtle/50 text-xs">
                <div>
                  <span className="text-[11px] text-text-muted block">Planned (BIM)</span>
                  <span className="font-mono font-semibold text-severity-success">X: 10.00 m</span>
                </div>
                <div>
                  <span className="text-[11px] text-text-muted block">Actual (Scan)</span>
                  <span className="font-mono font-semibold text-severity-critical">X: 10.04 m</span>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-text-muted block">ICP Fitness / RMSE</span>
                  <span className="font-mono font-semibold text-accent-cyan">94.8% · 0.0028m</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Spatial Inspection Engine ── */}
      <div id="inspection-engine" className="scroll-mt-20">
        <ProblemSolutionSection />
      </div>

      {/* ── BIM-to-Reality Pipeline ── */}
      <section id="pipeline" className="scroll-mt-20 py-20 lg:py-28">
        <WorkflowTimeline />
      </section>

      {/* ── Modules ── */}
      <section id="features" className="scroll-mt-20 py-20 lg:py-28 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16 animate-in">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-cyan/10 border border-accent-cyan/30 text-accent-cyan text-xs font-mono font-semibold mb-4">
              Platform Capabilities
            </span>
            <h2 className="font-display font-bold text-4xl sm:text-5xl text-text-primary mb-4">
              Built for <span className="text-gradient">Structural Rigor</span> & Field Speed
            </h2>
            <p className="text-lg text-text-secondary max-w-2xl mx-auto">
              Eight integrated modules cover the complete inspection lifecycle from capture to certified report.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {FEATURES.map((feature, i) => (
              <FeatureCard
                key={feature.title}
                {...feature}
                index={i}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ── Case Study ── */}
      <section id="case-study" className="scroll-mt-20 py-20 lg:py-28 relative">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="relative p-8 sm:p-10 lg:p-14 rounded-3xl overflow-hidden glass-card">
            <img
              src="/images/buildings/itc-royal-bengal.jpg"
              alt="ITC Royal Bengal"
              className="absolute inset-0 w-full h-full object-cover opacity-20 dark:opacity-30 pointer-events-none"
            />
            <div className="absolute inset-0 bg-gradient-to-br from-white/90 via-white/80 to-white/70 dark:from-[#071121]/92 dark:via-[#0B1628]/82 dark:to-[#0E223D]/70 pointer-events-none" />

            <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-7 space-y-5">
                <span className="px-3 py-1 rounded-full bg-emerald-500/15 dark:bg-[#A3E635]/15 border border-emerald-500/30 dark:border-[#A3E635]/35 text-emerald-700 dark:text-[#A3E635] text-xs font-bold tracking-wider uppercase inline-flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5" />
                  <span>Featured Benchmark Case Study</span>
                </span>
                <h2 className="text-3xl sm:text-4xl font-display font-bold text-text-primary tracking-tight leading-tight">
                  ITC Royal Bengal
                  <br />
                  <span className="text-[#0EA5E9] dark:text-[#A3E635]">133m Architectural Landmark</span>
                </h2>
                <p className="text-sm sm:text-base text-text-secondary leading-relaxed max-w-xl">
                  Designed by Hafeez Contractor and Development Architects. Inspect how BuildGuard AI audits the 16,400 sq. ft. pillarless Grand Ballroom transfer girders, Seismic Zone IV concrete core, and LEED Platinum MEP corridors.
                </p>
                <div className="flex flex-wrap items-center gap-3.5 pt-2">
                  <Link to="/viewer/2" className="btn-primary text-xs py-3 px-6">
                    <span>Open 3D Case Study</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link to="/dashboard" className="btn-ghost text-xs py-3 px-6">
                    <span>Open Spatial HUD</span>
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-5 grid grid-cols-2 gap-3.5">
                {[
                  { k: 'Tower Height', v: '133 m', sub: '30 Storeys', color: 'text-accent-cyan' },
                  { k: 'Built-Up Area', v: '1.2M', sub: 'sq. ft. Total', color: 'text-accent-blue' },
                  { k: 'Grand Ballroom', v: '16,400', sub: 'sq. ft. Pillarless', color: 'text-accent-violet' },
                  { k: 'Sustainability', v: 'LEED', sub: 'Platinum Certified', color: 'text-severity-success' },
                ].map((stat) => (
                  <div key={stat.k} className="surface-card p-4 sm:p-5 animate-in">
                    <span className="text-[11px] text-text-muted uppercase tracking-wider">{stat.k}</span>
                    <p className={`text-2xl font-display font-bold mt-1 ${stat.color}`}>{stat.v}</p>
                    <span className="text-xs text-text-muted font-medium">{stat.sub}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── CTA Section ── */}
      <CTASection />

      {/* ── Footer ── */}
      <footer className="border-t border-border-subtle/50 py-10 px-4 sm:px-6 lg:px-10 bg-bg-secondary/20">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-accent-cyan to-accent-blue flex items-center justify-center shadow-glow-cyan">
              <Building className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-display font-bold text-text-primary">BuildGuard AI — Team Portronics</p>
              <p className="text-[11px] text-text-muted">Every Dimension Matters. Every Deviation Counts.</p>
            </div>
          </div>
          <p className="text-[11px] text-text-muted text-center sm:text-right max-w-sm">
            *Deviation metrics are demonstration baselines; licensed engineer review required. © 2025 BuildGuard AI.
          </p>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;