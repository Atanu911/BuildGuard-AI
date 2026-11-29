import React, { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom';
import {
  Bell,
  Box,
  ChevronDown,
  Check,
  CheckCheck,
  Sun,
  Moon,
  Home,
  Layers,
  ScanLine,
  AlertTriangle,
  FileText,
  LogOut,
  MapPin,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useProjectStore } from '@/stores/projectStore';
import { useThemeStore } from '@/stores/themeStore';
import { notificationsAPI } from '@/lib/api';

const Topbar: React.FC = () => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const navigate = useNavigate();
  const location = useLocation();

  const { user, logout } = useAuthStore();
  const { projects, currentProject, activeProjectId, fetchProjects, setCurrentProject } = useProjectStore();
  const { resolved: resolvedTheme, setMode } = useThemeStore();
  const isLight = resolvedTheme === 'light';

  useEffect(() => {
    if (projects.length === 0) {
      fetchProjects();
    }
    notificationsAPI
      .list()
      .then((res) => setNotifications(res.data || []))
      .catch(() => {});
  }, [fetchProjects, projects.length]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (dropdownRef.current && !dropdownRef.current.contains(target)) {
        setDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSelectProject = (project: any) => {
    setCurrentProject(project);
    setDropdownOpen(false);
    if (location.pathname.startsWith('/viewer')) {
      navigate(`/viewer/${project.id}`);
    } else if (location.pathname.startsWith('/projects/')) {
      navigate(`/projects/${project.id}`);
    }
  };

  const handleMarkRead = async (id: number) => {
    try {
      await notificationsAPI.markRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch {}
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsAPI.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch {}
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const preferredItc = projects.find((p) => (p.name || '').toLowerCase().includes('itc'));
  const activeProj = currentProject || preferredItc || projects[0];
  const activeId = activeProj?.id || activeProjectId || 2;
  const activeProjectTitle = activeProj ? activeProj.name : 'ITC Royal Bengal';

  const displayName = user?.full_name || 'BuildGuard User';
  const initials =
    displayName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'BG';

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: Home },
    { to: '/projects', label: 'Projects', icon: Layers },
    { to: `/viewer/${activeId}`, label: 'Scan & Compare', icon: ScanLine },
    { to: '/defects', label: 'DefectVision', icon: AlertTriangle },
    { to: '/reports', label: 'Reports', icon: FileText },
  ];

  const glassPill = isLight
    ? 'bg-white/80 backdrop-blur-xl border border-slate-200/90 text-slate-800 shadow-sm'
    : 'bg-[#0E1B30]/75 backdrop-blur-xl border border-white/15 text-slate-100 shadow-lg';

  const glassCard = isLight
    ? 'bg-white/90 backdrop-blur-xl border border-slate-200/90 text-slate-900 shadow-[0_16px_40px_rgba(15,23,42,0.12)]'
    : 'bg-[#0B1628]/88 backdrop-blur-xl border border-white/15 text-white shadow-[0_20px_50px_rgba(0,0,0,0.5)]';

  return (
    <header className="px-4 sm:px-6 lg:px-8 pt-4 pb-2 flex flex-wrap items-center justify-between gap-2.5 shrink-0 z-30">
      {/* Left: Brand + Project Switcher Pill */}
      <div className="flex items-center gap-2.5 min-w-0">
        <Link
          to="/dashboard"
          className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform hover:scale-105 ${glassPill}`}
          title="BuildGuard AI Dashboard"
        >
          <Box className={`w-4 h-4 ${isLight ? 'text-emerald-600' : 'text-[#A3E635]'}`} />
        </Link>

        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className={`px-3.5 py-2 rounded-full text-xs font-medium inline-flex items-center gap-2 transition-all ${glassPill}`}
          >
            <MapPin className={`w-3.5 h-3.5 shrink-0 ${isLight ? 'text-emerald-600' : 'text-[#A3E635]'}`} />
            <span className="font-semibold max-w-[140px] sm:max-w-[210px] truncate">
              {activeProjectTitle}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 opacity-70 transition-transform ${
                dropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {dropdownOpen && (
            <div className={`absolute left-0 mt-2 w-72 rounded-2xl py-2 z-50 ${glassCard}`}>
              <div
                className={`px-4 py-1.5 text-[11px] font-semibold opacity-60 border-b ${
                  isLight ? 'border-slate-200' : 'border-white/10'
                }`}
              >
                Switch Active Project
              </div>
              <div className="max-h-60 overflow-y-auto py-1">
                {projects.length > 0 ? (
                  projects.map((p) => {
                    const isSelected = activeProj?.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectProject(p)}
                        className={`w-full text-left px-4 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                          isLight ? 'hover:bg-slate-100' : 'hover:bg-white/10'
                        } ${isSelected ? (isLight ? 'bg-slate-100 font-semibold' : 'bg-white/10 font-semibold') : ''}`}
                      >
                        <div className="min-w-0">
                          <p className="truncate">{p.name}</p>
                          <p className="text-[10px] opacity-60 truncate">
                            {p.location || 'Site'} · {p.num_floors || 20} Floors
                          </p>
                        </div>
                        {isSelected && (
                          <Check className={`w-4 h-4 shrink-0 ${isLight ? 'text-emerald-600' : 'text-[#A3E635]'}`} />
                        )}
                      </button>
                    );
                  })
                ) : (
                  <p className="px-3.5 py-4 text-xs opacity-60 text-center">No projects found.</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Center: Upper Horizontal Navigation Dock (Matches Dashboard HUD) */}
      <nav aria-label="Workspace Navigation" className={`flex items-center gap-1 p-1 rounded-full ${glassPill}`}>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.label}
              to={item.to}
              title={item.label}
              className={({ isActive }) =>
                `h-8 px-2.5 rounded-full flex items-center gap-1.5 text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-gradient-to-br from-[#A3E635] to-[#38BDF8] text-slate-950 font-semibold shadow-sm'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/5'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`
              }
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">{item.label}</span>
            </NavLink>
          );
        })}

        <div className={`w-px h-4 mx-0.5 ${isLight ? 'bg-slate-300' : 'bg-white/15'}`} />

        <button
          type="button"
          onClick={() => setMode(isLight ? 'dark' : 'light')}
          title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
            isLight ? 'text-slate-700 hover:bg-slate-900/5' : 'text-[#A3E635] hover:bg-white/10'
          }`}
        >
          {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/login');
          }}
          title="Log Out"
          className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
            isLight
              ? 'text-slate-600 hover:text-rose-600 hover:bg-rose-50'
              : 'text-slate-300 hover:text-rose-400 hover:bg-white/10'
          }`}
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </nav>

      {/* Right: Notifications & Avatar */}
      <div className={`flex items-center gap-1.5 p-1 rounded-full relative ${glassPill}`} ref={notifRef}>
        <button
          type="button"
          onClick={() => setNotifOpen(!notifOpen)}
          className={`relative w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
            isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/10'
          }`}
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />}
        </button>

        <div
          title={displayName}
          className="w-8 h-8 rounded-full bg-gradient-to-br from-[#A3E635] to-[#0EA5E9] text-slate-950 text-xs font-bold flex items-center justify-center shrink-0 select-none"
        >
          {initials}
        </div>

        {notifOpen && (
          <div className={`absolute right-0 top-12 w-80 rounded-2xl py-2 z-50 ${glassCard}`}>
            <div
              className={`px-4 py-2 flex items-center justify-between border-b ${
                isLight ? 'border-slate-200' : 'border-white/10'
              }`}
            >
              <span className="text-xs font-semibold">Site Alerts</span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className={`text-[11px] hover:underline flex items-center gap-1 ${
                    isLight ? 'text-emerald-600' : 'text-[#A3E635]'
                  }`}
                >
                  <CheckCheck className="w-3 h-3" />
                  <span>Mark all read</span>
                </button>
              )}
            </div>
            <div className={`max-h-64 overflow-y-auto divide-y ${isLight ? 'divide-slate-200' : 'divide-white/10'}`}>
              {notifications.length > 0 ? (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleMarkRead(n.id)}
                    className={`w-full text-left px-4 py-2.5 text-xs transition-colors ${
                      isLight ? 'hover:bg-slate-100' : 'hover:bg-white/10'
                    }`}
                  >
                    <p className="font-semibold">{n.title}</p>
                    <p className="text-[11px] opacity-70 mt-0.5">{n.message}</p>
                  </button>
                ))
              ) : (
                <p className="px-4 py-6 text-center text-xs opacity-60">No new alerts.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
};

export default Topbar;
