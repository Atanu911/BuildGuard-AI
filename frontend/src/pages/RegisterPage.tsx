import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Lock,
  Mail,
  User,
  ArrowRight,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import ThemeSwitcher from '@/components/ui/ThemeSwitcher';

export const RegisterPage: React.FC = () => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState('engineer');
  const { register, isLoading, error, clearError } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    try {
      await register(email, fullName, password, role);
      navigate('/dashboard');
    } catch {
      // handled in store
    }
  };

  return (
    <div className="min-h-screen bg-bg-primary text-text-primary grid grid-cols-1 lg:grid-cols-12 relative overflow-hidden">
      {/* Left Showcase Panel */}
      <div className="hidden lg:flex lg:col-span-6 relative blueprint-grid bg-bg-secondary/60 border-r border-white/[0.07] p-12 flex-col justify-between overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-accent-cyan/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-accent-purple/15 rounded-full blur-3xl pointer-events-none" />

        <Link to="/" className="relative z-10 flex items-center gap-3 group">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-accent-cyan via-accent-blue to-accent-purple flex items-center justify-center shadow-glow-cyan group-hover:scale-105 transition-transform">
            <Building2 className="w-5 h-5 text-white" />
          </div>
          <div>
            <span className="font-display font-bold text-lg text-text-primary">BuildGuard AI</span>
            <p className="text-[11px] text-text-muted">Construction Digital Twin & QA</p>
          </div>
        </Link>

        <div className="relative z-10 space-y-6 max-w-lg">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-cyan/10 border border-accent-cyan/25 text-accent-cyan text-xs font-semibold">
            <Compass className="w-3.5 h-3.5" />
            <span>Engineering Workspace Onboarding</span>
          </div>
          <h2 className="text-4xl font-display font-extrabold tracking-tight leading-tight text-text-primary">
            Join the next generation of{' '}
            <span className="text-gradient">digital construction QA.</span>
          </h2>
          <p className="text-sm text-text-secondary leading-relaxed">
            Set up your engineering profile to upload BIM blueprints, register terrestrial LiDAR scans, and collaborate on QA deviation sign-offs.
          </p>
          <div className="space-y-3 pt-2">
            {[
              'Role-based access for Engineers, PMs & QA Inspectors',
              'Configurable millimeter tolerance standards (ISO 4463 / ACI 117)',
              'Instant PDF, CSV, and JSON audit report exports',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-xs text-text-secondary">
                <CheckCircle2 className="w-4 h-4 text-severity-success shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 p-5 rounded-2xl glass-card flex items-center justify-between text-xs">
          <div>
            <p className="font-semibold text-text-primary">Instant Sample Access</p>
            <p className="text-[11px] text-text-muted mt-0.5">All new accounts get immediate access to portfolio twins</p>
          </div>
          <span className="px-3 py-1 rounded-full bg-severity-success/15 border border-severity-success/30 text-severity-success font-semibold shrink-0">
            Ready
          </span>
        </div>
      </div>

      {/* Right Form Panel */}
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
              Create Engineer Account
            </h1>
            <p className="text-sm text-text-muted mt-1">
              Start monitoring 3D site deviations in minutes
            </p>
          </div>

          <div className="glass-card p-7 sm:p-8">
            {error && (
              <div className="mb-5 p-3.5 rounded-xl bg-severity-critical/10 border border-severity-critical/30 flex items-center gap-2.5 text-xs text-severity-critical">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1.5">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="sharma@portronics.com"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1.5">
                  Role / Responsibility
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="input-field"
                >
                  <option value="engineer">Site / Structural Engineer</option>
                  <option value="project_manager">Project Manager</option>
                  <option value="inspector">Quality Assurance Inspector</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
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

              <button type="submit" disabled={isLoading} className="btn-primary w-full py-3 mt-2">
                {isLoading ? (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <span>Complete Registration</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>

          <p className="text-center text-xs text-text-muted mt-6">
            Already registered?{' '}
            <Link to="/login" className="text-accent-cyan hover:underline font-semibold">
              Sign In
            </Link>
          </p>
        </div>

        <div className="text-center text-[11px] text-text-muted">
          BuildGuard AI · Portronics Engineering
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;
