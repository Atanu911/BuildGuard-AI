import { create } from 'zustand';

type ThemeMode = 'dark' | 'light' | 'system';

interface ThemeState {
  mode: ThemeMode;
  resolved: 'dark' | 'light';
  setMode: (mode: ThemeMode) => void;
}

const THEME_STORAGE_KEY = 'buildguard_theme_v3';

function getResolved(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode;
}

function applyTheme(resolved: 'dark' | 'light') {
  document.documentElement.classList.remove('dark', 'light');
  document.documentElement.classList.add(resolved);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved === 'light' ? '#F4F8FD' : '#050509');
  }
}

function readSavedMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'dark' || raw === 'light' || raw === 'system') return raw;
  } catch {}
  return 'dark';
}

const savedMode = readSavedMode();
const initialResolved = getResolved(savedMode);
applyTheme(initialResolved);

export const useThemeStore = create<ThemeState>((set) => ({
  mode: savedMode,
  resolved: initialResolved,
  setMode: (mode) => {
    const resolved = getResolved(mode);
    localStorage.setItem(THEME_STORAGE_KEY, mode);
    applyTheme(resolved);
    set({ mode, resolved });
  },
}));
