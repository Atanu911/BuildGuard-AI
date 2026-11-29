import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Search,
  Bell,
  Building,
  ChevronDown,
  Check,
  Menu,
  AlertTriangle,
  FolderKanban,
  CheckCheck,
  X,
} from 'lucide-react';
import ThemeSwitcher from '../ui/ThemeSwitcher';
import Badge from '../ui/Badge';
import { useProjectStore } from '@/stores/projectStore';
import { deviationsAPI, notificationsAPI } from '@/lib/api';

interface TopbarProps {
  onMenuClick?: () => void;
}

const Topbar: React.FC<TopbarProps> = ({ onMenuClick }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<{ projects: any[]; deviations: any[] }>({
    projects: [],
    deviations: [],
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const navigate = useNavigate();
  const location = useLocation();

  const { projects, currentProject, fetchProjects, setCurrentProject } = useProjectStore();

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
      if (searchRef.current && !searchRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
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

  // Debounced live global search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults({ projects: [], deviations: [] });
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    const timer = setTimeout(async () => {
      const matchedProjects = projects.filter(
        (p) =>
          p.name.toLowerCase().includes(q.toLowerCase()) ||
          (p.location || '').toLowerCase().includes(q.toLowerCase())
      );
      try {
        const res = await deviationsAPI.listAll({ search: q, limit: 6 });
        setSearchResults({ projects: matchedProjects.slice(0, 4), deviations: res.data || [] });
      } catch {
        setSearchResults({ projects: matchedProjects.slice(0, 4), deviations: [] });
      } finally {
        setSearchLoading(false);
        setSearchOpen(true);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [searchQuery, projects]);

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
  const activeProjectTitle = currentProject ? currentProject.name : projects[0]?.name || 'Select Project';
  const hasSearchHits = searchResults.projects.length > 0 || searchResults.deviations.length > 0;

  return (
    <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-border-subtle bg-bg-card/85 backdrop-blur-xl flex items-center justify-between gap-3 shrink-0 z-30">
      <div className="flex items-center gap-3 flex-1 max-w-lg">
        <button
          type="button"
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-xl bg-bg-card border border-border-subtle text-text-secondary hover:text-text-primary transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        {/* Global Command Search */}
        <div className="relative w-full" ref={searchRef}>
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => searchQuery.trim() && setSearchOpen(true)}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects, columns, beams, or GUID..."
            className="w-full pl-9 pr-16 py-2 bg-bg-secondary/75 border border-border-subtle rounded-xl text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:bg-bg-card focus:border-accent-cyan/50 focus:ring-2 focus:ring-accent-cyan/15 transition-all"
          />

          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
            {searchLoading && (
              <span className="w-3.5 h-3.5 border-2 border-accent-cyan border-t-transparent rounded-full animate-spin" />
            )}
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                className="p-0.5 rounded-md text-text-muted hover:text-text-primary"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-text-muted bg-bg-card border border-border-subtle rounded">
                Ctrl K
              </kbd>
            )}
          </div>

          {searchOpen && searchQuery.trim() && (
            <div className="absolute left-0 right-0 mt-2 rounded-2xl surface-card shadow-elevated py-2 z-50 max-h-80 overflow-y-auto">
              {hasSearchHits ? (
                <>
                  {searchResults.projects.length > 0 && (
                    <div>
                      <p className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                        Projects
                      </p>
                      {searchResults.projects.map((p) => (
                        <button
                          key={`sp-${p.id}`}
                          type="button"
                          onClick={() => {
                            setCurrentProject(p);
                            setSearchOpen(false);
                            setSearchQuery('');
                            navigate(`/projects/${p.id}`);
                          }}
                          className="w-full text-left px-3.5 py-2.5 flex items-center gap-2.5 hover:bg-bg-secondary/80 text-xs transition-colors"
                        >
                          <div className="w-7 h-7 rounded-lg bg-accent-cyan/15 text-accent-cyan flex items-center justify-center shrink-0">
                            <FolderKanban className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-text-primary truncate">{p.name}</p>
                            <p className="text-[10px] text-text-muted truncate">{p.location}</p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.deviations.length > 0 && (
                    <div className={searchResults.projects.length > 0 ? 'mt-1 pt-1 border-t border-border-subtle' : ''}>
                      <p className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                        Deviations & Components
                      </p>
                      {searchResults.deviations.map((d) => (
                        <button
                          key={`sd-${d.id}`}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                            navigate(`/viewer/${d.project_id}?component=${encodeURIComponent(d.component_id)}`);
                          }}
                          className="w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-bg-secondary/80 text-xs transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <AlertTriangle className="w-3.5 h-3.5 text-severity-warning shrink-0" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-semibold text-text-primary truncate">
                                  {d.component_id}
                                </span>
                                <Badge severity={d.severity} className="scale-90 origin-left" />
                              </div>
                              <p className="text-[10px] text-text-muted truncate">{d.description}</p>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] font-bold text-accent-cyan shrink-0">
                            {Number(d.deviation_magnitude).toFixed(1)} mm
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="px-4 py-6 text-center text-xs text-text-muted">
                  No matching projects or structural elements found for "{searchQuery}".
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right Actions */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        {/* Project Selector Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-bg-card border border-border-subtle text-xs text-text-secondary hover:border-accent-cyan/45 shadow-sm transition-colors"
          >
            <Building className="w-3.5 h-3.5 text-accent-cyan shrink-0" />
            <span className="font-medium text-text-primary max-w-[110px] sm:max-w-[180px] truncate">
              {activeProjectTitle}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-text-muted transition-transform ${dropdownOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {dropdownOpen && (
            <div className="absolute right-0 mt-2 w-72 rounded-2xl surface-card shadow-elevated py-2 z-50">
              <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-text-muted border-b border-border-subtle">
                Active Project Workspace
              </div>
              <div className="max-h-60 overflow-y-auto py-1">
                {projects.map((p) => {
                  const isSelected = currentProject?.id === p.id || (!currentProject && p.id === 1);
                  const isCaseStudy = p.name.includes('ITC') || p.id === 2;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectProject(p)}
                      className={`w-full text-left px-3.5 py-2.5 flex items-start justify-between gap-2 hover:bg-bg-secondary/80 transition-colors ${
                        isSelected ? 'bg-accent-cyan/10' : ''
                      }`}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-text-primary truncate">{p.name}</span>
                          {isCaseStudy && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-accent-purple/15 text-accent-purple border border-accent-purple/25 shrink-0">
                              CASE STUDY
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-text-muted truncate">
                          {p.location || 'Site Location'} • {p.num_floors || 20} Floors
                        </p>
                      </div>
                      {isSelected && <Check className="w-4 h-4 text-accent-cyan shrink-0 mt-0.5" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Live Analysis Mode Indicator */}
        <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-severity-success/10 border border-severity-success/25 text-severity-success text-[11px] font-semibold">
          <span className="w-2 h-2 rounded-full bg-severity-success animate-pulse" />
          <span>ICP Engine Online</span>
        </div>

        {/* Notification Bell & Popover */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen(!notifOpen)}
            className="relative p-2 rounded-xl bg-bg-card border border-border-subtle text-text-secondary hover:text-text-primary hover:border-accent-cyan/40 shadow-sm transition-colors"
            title="Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-severity-critical text-white text-[9px] font-bold flex items-center justify-center shadow-sm">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-2xl surface-card shadow-elevated py-2 z-50">
              <div className="px-3.5 py-2 flex items-center justify-between border-b border-border-subtle">
                <span className="text-xs font-semibold text-text-primary">Site Alerts & Updates</span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="text-[10px] text-accent-cyan hover:underline flex items-center gap-1 font-medium"
                  >
                    <CheckCheck className="w-3 h-3" />
                    <span>Mark all read</span>
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-border-subtle">
                {notifications.length > 0 ? (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className={`w-full text-left px-3.5 py-3 hover:bg-bg-secondary/80 transition-colors ${
                        !n.is_read ? 'bg-accent-cyan/5' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-text-primary">{n.title}</span>
                        {!n.is_read && <span className="w-2 h-2 rounded-full bg-accent-cyan shrink-0" />}
                      </div>
                      <p className="text-[11px] text-text-muted mt-0.5 leading-relaxed">{n.message}</p>
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-8 text-center text-xs text-text-muted">All caught up — no alerts.</p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Theme Switcher */}
        <ThemeSwitcher />
      </div>
    </header>
  );
};

export default Topbar;
