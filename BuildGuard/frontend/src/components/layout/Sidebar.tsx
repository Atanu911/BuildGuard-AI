import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Home,
  Layers,
  Box,
  ScanLine,
  AlertTriangle,
  FileText,
  Sun,
  Moon,
  LogOut,
  X,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useProjectStore } from '@/stores/projectStore';
import { useThemeStore } from '@/stores/themeStore';

interface SidebarProps {
  mobileOpen?: boolean;
  onClose?: () => void;
}

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const Sidebar: React.FC<SidebarProps> = ({ mobileOpen = false, onClose }) => {
  const { user, logout } = useAuthStore();
  const { activeProjectId } = useProjectStore();
  const { resolved, setMode } = useThemeStore();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems: NavItem[] = [
    { to: '/dashboard', label: 'Dashboard', icon: Home },
    { to: '/projects', label: 'Projects', icon: Layers },
    { to: '/upload/bim', label: 'BIM Model', icon: Box },
    { to: `/viewer/${activeProjectId || 2}`, label: 'Scan & Compare', icon: ScanLine },
    { to: '/defects', label: 'DefectVision', icon: AlertTriangle },
    { to: '/reports', label: 'Reports', icon: FileText },
  ];

  const displayName = user?.full_name || 'BuildGuard User';
  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'BG';
  const roleLabel = user?.role ? user.role.replace(/_/g, ' ') : 'Team Lead';

  const isLight = resolved === 'light';

  const sidebarContent = (
    <aside
      className={`w-60 h-full flex flex-col justify-between shrink-0 select-none border-r transition-colors ${
        isLight
          ? 'bg-white text-slate-700 border-slate-200'
          : 'bg-[#090E1D] text-slate-200 border-[#38BDF8]/15'
      }`}
    >
      <div className="flex-1 overflow-y-auto">
        {/* Brand Header */}
        <div
          className={`px-5 h-[68px] flex items-center justify-between border-b ${
            isLight ? 'border-slate-200' : 'border-[#38BDF8]/10'
          }`}
        >
          <Link to="/dashboard" onClick={onClose} className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#6366F1] via-[#3B82F6] to-[#22D3EE] flex items-center justify-center shadow-[0_0_14px_rgba(56,189,248,0.28)]">
              <Box className="w-4 h-4 text-white" />
            </div>
            <span
              className={`font-sans font-semibold text-[16px] tracking-tight ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              BuildGuard <span className={isLight ? 'text-indigo-600' : 'text-[#38BDF8]'}>AI</span>
            </span>
          </Link>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className={`lg:hidden p-1.5 rounded-lg ${
                isLight
                  ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                  : 'text-slate-400 hover:text-white hover:bg-white/10'
              }`}
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Functioning Sections Navigation */}
        <nav className="px-3 pt-3 pb-4 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.label}
                to={item.to}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] font-medium transition-all border ${
                    isActive
                      ? isLight
                        ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                        : 'bg-gradient-to-r from-[#4F46E5]/35 via-[#2563EB]/25 to-[#06B6D4]/20 border-[#38BDF8]/50 text-white shadow-[0_0_16px_rgba(56,189,248,0.2)]'
                      : isLight
                      ? 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      : 'border-transparent text-slate-400 hover:text-white hover:bg-[#131F3A]/80 hover:border-[#38BDF8]/15'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? (isLight ? 'text-white' : 'text-[#38BDF8]') : ''
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Bottom Theme Toggle & User Profile */}
      <div
        className={`p-3.5 border-t space-y-2.5 ${
          isLight ? 'border-slate-200' : 'border-[#38BDF8]/15'
        }`}
      >
        <button
          type="button"
          onClick={() => setMode(resolved === 'dark' ? 'light' : 'dark')}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
            isLight
              ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              : 'text-slate-400 hover:text-[#38BDF8] hover:bg-[#131F3A]/70'
          }`}
        >
          {resolved === 'dark' ? (
            <>
              <Sun className="w-4 h-4 shrink-0 text-[#FACC15]" />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 shrink-0 text-indigo-600" />
              <span>Dark Mode</span>
            </>
          )}
        </button>

        <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#4F46E5] to-[#0EA5E9] border border-[#38BDF8]/40 flex items-center justify-center text-xs font-semibold text-white shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p
                className={`text-xs font-medium truncate ${
                  isLight ? 'text-slate-900' : 'text-white'
                }`}
              >
                {displayName}
              </p>
              <p className="text-[11px] text-text-muted capitalize truncate">{roleLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Log Out"
            className={`p-1.5 rounded-lg transition-colors shrink-0 ${
              isLight
                ? 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
                : 'text-slate-400 hover:text-rose-400 hover:bg-white/[0.06]'
            }`}
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full">{sidebarContent}</div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};

export default Sidebar;
