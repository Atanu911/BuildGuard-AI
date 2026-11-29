import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Lock,
  Mail,
  ArrowRight,
  AlertCircle,
  ArrowLeft,
  Info,
  X,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  Sparkles,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import ThemeSwitcher from '@/components/ui/ThemeSwitcher';

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('admin@buildguard.ai');
  const [password, setPassword] = useState('BuildGuard2024!');
  const [showPassword, setShowPassword] = useState(false);
  const [showResetInfo, setShowResetInfo] = useState(false);
  const { login, isLoading, error, clearError } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch {
      // handled in store
    }
  };

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary grid grid-cols-1 lg:grid-cols-12 relative overflow-hidden">
      {/* Left Architectural Showcase Panel */}
      <div className="hidden lg:flex lg:col-span-6 relative blueprint-grid bg-bg-secondary/60 border-r border-border-subtle p-12 flex-col justify-between overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-accent-cyan/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-accent-purple/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-accent-cyan via-accent-blue to-accent-purple flex items-center justify-center shadow-glow-cyan group-hover:scale-105 transition-transform">
              <Building2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-display font-bold text-lg text-text-primary">BuildGuard AI</span>
              <p className="text-[11px] text-text-muted">Construction Digital Twin & QA</p>
            </div>
          </Link>
        </div>

        <div className="relative z-10 space-y-6 max-w-lg">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-cyan/10 border border-accent-cyan/25 text-accent-cyan text-xs font-semibold">
            <Compass className="w-3.5 h-3.5" />
            <span>3D Construction Difference Detector</span>
          </div>
          <h2 className="text-4xl font-display font-extrabold tracking-tight leading-tight text-text-primary">
            Verify every beam, column, and slab{' '}
            <span className="text-gradient">before concrete cures.</span>
          </h2>
          <p className="text-sm text-text-secondary leading-relaxed">
            Access your federated BIM blueprints, automated RANSAC + ICP point cloud alignments, 3D WebGL heatmaps, and downloadable PDF engineering audits.
          </p>

          <div className="space-y-3 pt-2">
            {[
              'Millimeter-level positional & dimensional variance detection',
              'ITC Royal Bengal (133m) landmark benchmark included',
              'AI Structural Inspector with IS 456 & ACI 117 code lookup',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-xs text-text-secondary">
                <CheckCircle2 className="w-4 h-4 text-severity-success shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-3 gap-4 p-5 rounded-2xl glass-card">
          <div>
            <p className="text-xl font-display font-bold text-text-primary">~92%</p>
            <p className="text-[11px] text-text-muted">Deviation Recall</p>
          </div>
          <div>
            <p className="text-xl font-display font-bold text-accent-cyan">&lt; 3 min</p>
            <p className="text-[11px] text-text-muted">ICP Alignment</p>
          </div>
          <div>
            <p className="text-xl font-display font-bold text-severity-success">15–30%</p>
            <p className="text-[11px] text-text-muted">Rework Reduction</p>
          </div>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-10 relative z-10">
        <div className="flex items-center justify-between max-w-md w-full mx-auto">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-text-secondary hover:text-accent-cyan transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Website</span>
          </Link>
          <ThemeSwitcher />
        </div>

        <div className="w-full max-w-md mx-auto my-8">
          <div className="mb-7">
            <div className="lg:hidden w-12 h-12 rounded-2xl bg-gradient-to-tr from-accent-cyan via-accent-blue to-accent-purple flex items-center justify-center mb-4 shadow-glow-cyan">
              <Building2 className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-text-primary tracking-tight">
              Welcome back
            </h1>
            <p className="text-sm text-text-muted mt-1">
              Sign in to access your BuildGuard AI workspace
            </p>
          </div>

          <div className="glass-card p-7 sm:p-8 space-y-5">
            {error && (
              <div className="p-3.5 rounded-xl bg-severity-critical/10 border border-severity-critical/30 flex items-center gap-2.5 text-xs text-severity-critical">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="engineer@buildguard.ai"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-text-secondary">Password</label>
                  <button
                    type="button"
                    onClick={() => setShowResetInfo(true)}
                    className="text-xs text-accent-cyan hover:underline font-medium"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="input-field pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={isLoading} className="btn-primary w-full py-3">
                {isLoading ? (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isLoading}
                onClick={async () => {
                  clearError();
                  setEmail('admin@buildguard.ai');
                  setPassword('BuildGuard2024!');
                  try {
                    await login('admin@buildguard.ai', 'BuildGuard2024!');
                    navigate('/dashboard');
                  } catch {}
                }}
                className="w-full py-2.5 rounded-xl font-semibold text-xs bg-accent-blue/15 border border-accent-cyan/30 text-accent-cyan hover:bg-accent-blue/25 transition-all flex items-center justify-center gap-2"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>1-Click Demo Admin Login</span>
              </button>
            </form>

            <div className="pt-4 border-t border-border-subtle">
              <p className="text-[11px] text-text-muted mb-2 text-center">
                Demo administrator credentials
              </p>
              <div className="p-2.5 rounded-xl bg-bg-secondary border border-border-subtle font-mono text-[11px] text-accent-cyan flex justify-between px-3">
                <span>admin@buildguard.ai</span>
                <span>BuildGuard2024!</span>
              </div>
            </div>
          </div>

          <p className="text-center text-xs text-text-muted mt-6">
            New to BuildGuard AI?{' '}
            <Link to="/register" className="text-accent-cyan hover:underline font-semibold">
              Create Engineer Account
            </Link>
          </p>
        </div>

        <div className="text-center text-[11px] text-text-muted">
          BuildGuard AI · Your Construction Site. Digitally Verified.
        </div>
      </div>

      {showResetInfo && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm p-6 rounded-3xl glass-card space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-accent-cyan font-semibold">
                <Info className="w-4 h-4" />
                <span>Account Access Help</span>
              </div>
              <button
                type="button"
                onClick={() => setShowResetInfo(false)}
                className="text-text-muted hover:text-text-primary"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-text-secondary leading-relaxed">
              Sign in with <code className="text-accent-cyan font-mono">admin@buildguard.ai</code> /{' '}
              <code className="text-accent-cyan font-mono">BuildGuard2024!</code> or register a new account. You can update your password anytime under Settings.
            </p>
            <button
              type="button"
              onClick={() => setShowResetInfo(false)}
              className="btn-primary w-full py-2.5 text-xs"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default LoginPage;
