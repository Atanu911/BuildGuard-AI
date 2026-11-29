import React, { lazy, Suspense } from 'react';
import { Routes, Route, Link } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';

import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import ProjectListPage from './pages/ProjectListPage';
import ProjectDetailPage from './pages/ProjectDetailPage';
import BIMUploadPage from './pages/BIMUploadPage';
import ScanUploadPage from './pages/ScanUploadPage';
import Viewer3DPage from './pages/Viewer3DPage';
import SmartScanPage from './pages/SmartScanPage';
import DroneVisionPage from './pages/DroneVisionPage';
import DefectVisionPage from './pages/DefectVisionPage';
import Progress4DPage from './pages/Progress4DPage';
import AIInspectorPage from './pages/AIInspectorPage';
import ReportsPage from './pages/ReportsPage';
import HistoryPage from './pages/HistoryPage';
import SettingsPage from './pages/SettingsPage';
import LiveSiteHubPage from './pages/LiveSiteHubPage';
import OpenBIMHubPage from './pages/OpenBIMHubPage';
import Open3DLabPage from './pages/Open3DLabPage';

import AppLayout from './components/layout/AppLayout';
import ProtectedRoute from './components/layout/ProtectedRoute';
import { useThemeStore } from './stores/themeStore';

// Lazy-loaded Urban Scan 3D module (keeps main bundle small)
const UrbanScanPage = lazy(() => import('./features/urban-scan/pages/UrbanScanPage'));

function UrbanFallback() {
  return (
    <div className="flex items-center justify-center h-full bg-[#050509]">
      <div className="animate-pulse text-[#7DD3FC] font-mono text-xs tracking-widest uppercase">
        Loading Urban Scan 3D…
      </div>
    </div>
  );
}

const NotFoundPage: React.FC = () => (
  <div className="min-h-screen bg-bg-primary blueprint-grid text-text-primary flex items-center justify-center p-6">
    <div className="glass-card p-8 sm:p-10 max-w-md w-full text-center space-y-4">
      <span className="inline-block px-3 py-1 rounded-full bg-accent-cyan/10 border border-accent-cyan/30 text-accent-cyan text-xs font-mono font-semibold">
        404 · Route Not Found
      </span>
      <h1 className="text-3xl font-display font-bold">Page Not Found</h1>
      <p className="text-xs text-text-muted leading-relaxed">
        The requested BuildGuard AI route does not exist or has moved.
      </p>
      <div className="flex justify-center gap-3 pt-2">
        <Link to="/" className="btn-ghost text-xs py-2 px-4">
          Public Website
        </Link>
        <Link to="/dashboard" className="btn-primary text-xs py-2 px-4">
          Open Dashboard
        </Link>
      </div>
    </div>
  </div>
);

function App() {
  const resolvedTheme = useThemeStore((s) => s.resolved);

  return (
    <>
      <Toaster
        position="top-right"
        toastOptions={{
          style:
            resolvedTheme === 'light'
              ? {
                  background: '#FFFFFF',
                  color: '#0B1020',
                  border: '1px solid rgba(14, 165, 233, 0.25)',
                  fontSize: '12px',
                  boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)',
                }
              : {
                  background: '#0B1020',
                  color: '#EAF6FF',
                  border: '1px solid rgba(125, 211, 252, 0.28)',
                  fontSize: '12px',
                  fontFamily: '"Share Tech Mono", monospace',
                  boxShadow: '0 0 14px rgba(125, 211, 252, 0.22)',
                },
        }}
      />
      <Routes>
        {/* Public Showcase & Auth Routes */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* Protected Engineering Workspace Routes */}
        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/projects" element={<ProjectListPage />} />
            <Route path="/projects/:id" element={<ProjectDetailPage />} />
            <Route path="/upload/bim" element={<BIMUploadPage />} />
            <Route path="/upload/scan" element={<ScanUploadPage />} />
            <Route path="/viewer/:projectId" element={<Viewer3DPage />} />
            <Route path="/live-site" element={<LiveSiteHubPage />} />
            <Route path="/smart-scan" element={<SmartScanPage />} />
            <Route path="/open3d-lab" element={<Open3DLabPage />} />
            <Route path="/drone-vision" element={<DroneVisionPage />} />
            <Route path="/defects" element={<DefectVisionPage />} />
            <Route path="/progress" element={<Progress4DPage />} />
            <Route path="/ai-inspector" element={<AIInspectorPage />} />
            <Route path="/openbim-hub" element={<OpenBIMHubPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/settings" element={<SettingsPage />} />

            {/* Urban Scan 3D — lazy-loaded feature module */}
            <Route
              path="/urban-scan/*"
              element={
                <Suspense fallback={<UrbanFallback />}>
                  <UrbanScanPage />
                </Suspense>
              }
            />
          </Route>
        </Route>

        {/* Fallback 404 */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}

export default App;
