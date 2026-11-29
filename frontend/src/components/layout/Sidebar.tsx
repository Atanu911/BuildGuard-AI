import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderKanban,
  Layers,
  Radio,
  Smartphone,
  Plane,
  ScanSearch,
  Clock,
  Sparkles,
  FileCheck2,
  Settings,
  LogOut,
  Building2,
  ShieldCheck,
  X,
  Globe,
  Award,
  ArrowUpRight,
  FileCode2,
  GitCompare,
  Cpu,
  Map,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useProjectStore } from '@/stores/projectStore';

interface SidebarProps {
  mobileOpen?: boolean;
  onClose?: () => void;
}

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  badgeColor?: string;
  pulse?: boolean;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const Sidebar: React.FC<SidebarProps> = ({ mobileOpen = false, onClose }) => {
  const { user, logout } = useAuthStore();
  const { activeProjectId } = useProjectStore();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navSections: NavSection[] = [
    {
      title: 'Digital Twin',
      items: [
        { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, badge: 'LIVE', badgeColor: 'bg-accent-cyan/15 text-accent-cyan border-accent-cyan/30' },
        { to: '/projects', label: 'Projects', icon: FolderKanban },
        {
          to: '/urban-scan',
          label: 'Urban Scan 3D',
          icon: Map,
          badge: 'EARTH 3D',
          badgeColor: 'bg-[rgba(125,211,252,0.16)] text-[#7DD3FC] border-[rgba(125,211,252,0.4)]',
        },
        { to: `/viewer/${activeProjectId || 1}`, label: 'BIM Inspection', icon: Layers, badge: '3D CAD', badgeColor: 'bg-accent-cyan/15 text-accent-cyan border-accent-cyan/30' },
        { to: '/live-site', label: 'Live Site & IoT', icon: Radio, badge: 'STREAM', pulse: true, badgeColor: 'bg-accent-blue/15 text-[#7DD3FC] border-accent-blue/35' },
      ],
    },
    {
      title: 'Capture & AI Modules',
      items: [
        { to: '/smart-scan', label: 'Smart Scan', icon: Smartphone, badge: 'LiDAR' },
        { to: '/open3d-lab', label: 'Open3D Geometry', icon: Cpu, badge: 'C++ v0.20', badgeColor: 'bg-accent-amber/15 text-accent-amber border-accent-amber/25' },
        { to: '/drone-vision', label: 'DroneVision', icon: Plane },
        { to: '/defects', label: 'DefectVision', icon: ScanSearch, badge: 'YOLOv8' },
        { to: '/progress', label: '4D Progress', icon: Clock, badge: '4D' },
        { to: '/ai-inspector', label: 'AI Inspector', icon: Sparkles, badge: 'Swarm', badgeColor: 'bg-accent-purple/15 text-accent-purple border-accent-purple/25' },
      ],
    },
    {
      title: 'openBIM & Audits',
      items: [
        { to: '/openbim-hub', label: 'openBIM & Ledger', icon: FileCode2, badge: 'ISO 19650' },
        { to: '/reports', label: 'Inspection Reports', icon: FileCheck2 },
        { to: '/history', label: 'Temporal History', icon: GitCompare },
        { to: '/settings', label: 'Settings', icon: Settings },
      ],
    },
  ];

  const sidebarContent = (
    <aside className="w-64 h-full border-r border-border-subtle bg-bg-sidebar/95 backdrop-blur-xl flex flex-col justify-between shrink-0 select-none">
      <div className="flex-1 overflow-y-auto">
        {/* Brand Header */}
        <div className="px-5 h-16 flex items-center justify-between border-b border-border-subtle">
          <Link to="/" onClick={onClose} className="flex items-center gap-3 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#48C7F2] via-[#4169F5] to-[#1E3A8A] flex items-center justify-center shadow-glow-cyan group-hover:scale-105 transition-transform ring-1 ring-white/20">
              <Building2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-display font-bold text-base tracking-tight text-text-primary">
                  BuildGuard
                </span>
                <span className="px-1.5 py-0.5 text-[9px] font-bold tracking-wider uppercase rounded-md bg-accent-amber/15 text-accent-amber border border-accent-amber/30">
                  Studio
                </span>
              </div>
              <p className="text-[10px] text-text-muted tracking-wide">Digital Twin Atelier</p>
            </div>
          </Link>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="lg:hidden p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-bg-card"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Grouped Navigation Links */}
        <nav className="p-3.5 space-y-4">
          {navSections.map((section) => (
            <div key={section.title} className="space-y-1">
              <p className="px-3 pb-1 text-[10px] font-bold tracking-widest text-text-muted uppercase">
                {section.title}
              </p>
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.label}
                    to={item.to}
                    onClick={onClose}
                    className={({ isActive }) =>
                      `group relative flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] transition-all duration-200 ${isActive
                        ? 'bg-accent-cyan/[0.11] text-accent-cyan font-semibold shadow-sm'
                        : 'text-text-secondary font-medium hover:text-text-primary hover:bg-bg-card-hover'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-accent-cyan" />
                        )}
                        <Icon
                          className={`w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-105 ${isActive ? 'text-accent-cyan' : 'text-text-muted group-hover:text-text-primary'
                            }`}
                        />
                        <span className="truncate flex-1">{item.label}</span>
                        {item.badge && (
                          <span
                            className={`px-1.5 py-0.5 text-[9px] font-bold tracking-wider rounded-md font-mono border transition-all ${item.badgeColor || 'bg-bg-card border-border-subtle text-text-muted'
                              } ${item.pulse ? 'inline-flex items-center gap-1' : ''}`}
                          >
                            {item.pulse && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#48C7F2] animate-ping inline-block" />
                            )}
                            {item.badge}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}

          {/* Quick Jump Links */}
          <div className="pt-3 border-t border-border-subtle space-y-2">
            <Link
              to="/viewer/2"
              onClick={onClose}
              className="group block p-3.5 rounded-xl bg-gradient-to-br from-accent-amber/[0.12] via-bg-card to-accent-cyan/[0.08] border border-accent-amber/25 hover:border-accent-amber/45 transition-all shadow-sm"
            >
              <div className="flex items-center justify-between text-[10px] font-bold tracking-wider text-accent-amber mb-1">
                <span className="flex items-center gap-1">
                  <Award className="w-3 h-3" />
                  LANDMARK TWIN
                </span>
                <ArrowUpRight className="w-3 h-3 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              </div>
              <p className="text-xs font-semibold text-text-primary">ITC Royal Bengal 3D</p>
              <p className="text-[10px] text-text-muted mt-0.5">133m · 30 Storeys · Live CAD</p>
            </Link>

            <Link
              to="/"
              onClick={onClose}
              className="flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-text-muted hover:text-accent-cyan hover:bg-bg-card transition-colors"
            >
              <Globe className="w-4 h-4 shrink-0" />
              <span>Public Showcase Website</span>
            </Link>
          </div>
        </nav>
      </div>

      {/* User Footer Profile */}
      <div className="p-3.5 border-t border-border-subtle bg-bg-secondary/80">
        <div className="flex items-center justify-between mb-2.5 px-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-accent-cyan/20 to-accent-amber/20 border border-accent-cyan/35 flex items-center justify-center text-xs font-bold text-accent-cyan">
                {user?.full_name ? user.full_name.slice(0, 2).toUpperCase() : 'BG'}
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-severity-success border-2 border-bg-sidebar" />
            </div>
            <div className="truncate">
              <p className="text-xs font-semibold text-text-primary truncate">
                {user?.full_name || 'Admin User'}
              </p>
              <p className="text-[10px] text-text-muted capitalize truncate">
                {user?.role?.replace(/_/g, ' ') || 'Lead Engineer'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Log Out"
            className="p-1.5 rounded-lg text-text-muted hover:text-severity-critical hover:bg-severity-critical/10 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-severity-success/10 border border-severity-success/20 text-[10px] text-severity-success font-semibold">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Verified JWT Session</span>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full">{sidebarContent}</div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};

export default Sidebar;
