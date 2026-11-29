import { create } from 'zustand';
import { authAPI } from '@/lib/api';
import { API_BASE_URL } from '@/lib/constants';

interface User {
  id: number;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, full_name: string, password: string, role?: string) => Promise<void>;
  updateUser: (user: User) => void;
  logout: () => void;
  checkAuth: () => Promise<void>;
  clearError: () => void;
}

function safeReadUser(): User | null {
  try {
    const raw = localStorage.getItem('buildguard_user');
    if (!raw || raw === 'undefined' || raw === 'null') return null;
    return JSON.parse(raw) as User;
  } catch {
    try {
      localStorage.removeItem('buildguard_user');
    } catch {}
    return null;
  }
}

function safeReadToken(): string | null {
  try {
    const token = localStorage.getItem('buildguard_token');
    if (!token || token === 'undefined' || token === 'null') return null;
    return token;
  } catch {
    return null;
  }
}

function formatErrorValue(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => formatErrorValue(item))
      .filter((item): item is string => Boolean(item));
    return parts.length > 0 ? parts.join(', ') : null;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const msg = formatErrorValue(record.message ?? record.msg ?? record.detail ?? record.error);
    if (msg) return msg;
    const code = formatErrorValue(record.code);
    if (code) return code;
    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }
  return null;
}

function extractAuthError(err: any, fallback: string): string {
  const status = err?.response?.status;
  if ((status === 404 || status === 405) && API_BASE_URL === '/api') {
    return `Backend API is not connected (${status}). Set VITE_API_URL (or BACKEND_URL) to your deployed FastAPI backend URL.`;
  }

  const data = err?.response?.data;
  const fromData =
    formatErrorValue(data?.detail) ||
    formatErrorValue(data?.error) ||
    formatErrorValue(data?.message);
  if (fromData) return fromData;

  if (status === 405) {
    return 'Backend API rejected POST request (405). Verify VITE_API_URL points to your FastAPI backend.';
  }
  if (err?.code === 'ERR_NETWORK') {
    return 'Cannot reach BuildGuard backend server. Please verify the backend is running.';
  }
  return formatErrorValue(err?.message) || fallback;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: safeReadUser(),
  token: safeReadToken(),
  isAuthenticated: !!safeReadToken(),
  isLoading: false,
  error: null,

  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const { data } = await authAPI.login({ email, password });
      const user = data.user || {
        id: 1,
        email,
        full_name: 'BuildGuard Admin',
        role: 'admin',
        is_active: true,
      };
      localStorage.setItem('buildguard_token', data.access_token);
      localStorage.setItem('buildguard_user', JSON.stringify(user));
      set({ user, token: data.access_token, isAuthenticated: true, isLoading: false });
    } catch (err: any) {
      const message = extractAuthError(err, 'Login failed. Please verify credentials.');
      set({ error: message, isLoading: false });
      throw new Error(message);
    }
  },

  register: async (email, full_name, password, role) => {
    set({ isLoading: true, error: null });
    try {
      const { data } = await authAPI.register({ email, full_name, password, role });
      localStorage.setItem('buildguard_token', data.access_token);

      const { data: user } = await authAPI.me();
      localStorage.setItem('buildguard_user', JSON.stringify(user));

      set({ user, token: data.access_token, isAuthenticated: true, isLoading: false });
    } catch (err: any) {
      const message = extractAuthError(err, 'Registration failed');
      set({ error: message, isLoading: false });
      throw new Error(message);
    }
  },

  updateUser: (user) => {
    localStorage.setItem('buildguard_user', JSON.stringify(user));
    set({ user });
  },

  logout: () => {
    localStorage.removeItem('buildguard_token');
    localStorage.removeItem('buildguard_user');
    set({ user: null, token: null, isAuthenticated: false });
  },

  checkAuth: async () => {
    const token = localStorage.getItem('buildguard_token');
    if (!token) {
      set({ isAuthenticated: false });
      return;
    }
    try {
      const { data: user } = await authAPI.me();
      localStorage.setItem('buildguard_user', JSON.stringify(user));
      set({ user, isAuthenticated: true });
    } catch {
      localStorage.removeItem('buildguard_token');
      localStorage.removeItem('buildguard_user');
      set({ user: null, token: null, isAuthenticated: false });
    }
  },

  clearError: () => set({ error: null }),
}));
