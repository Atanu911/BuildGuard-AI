import React, { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { Map, Loader2 } from 'lucide-react';

// Heavy 3D/map components are code-split inside the feature
const MySitesPage     = lazy(() => import('./MySitesPage'));
const AddSitePage     = lazy(() => import('./AddSitePage'));
const SiteViewerPage  = lazy(() => import('./SiteViewerPage'));
const LiveCameraScan  = lazy(() => import('../components/LiveCameraScan'));

function UrbanLoader() {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 bg-bg-primary hud-grid-bg">
      <div className="relative">
        <Map className="w-10 h-10 text-[#7DD3FC] animate-pulse" />
        <Loader2 className="w-5 h-5 text-[#7DD3FC]/60 animate-spin absolute -bottom-1 -right-1" />
      </div>
      <div className="text-center">
        <p className="hud-label text-[#7DD3FC]">URBAN//SCAN 3D</p>
        <p className="text-xs text-text-muted mt-1">Loading intelligence module…</p>
      </div>
    </div>
  );
}

const UrbanScanPage: React.FC = () => {
  return (
    <Suspense fallback={<UrbanLoader />}>
      <Routes>
        <Route index element={<MySitesPage />} />
        <Route path="add" element={<AddSitePage />} />
        <Route path="camera" element={<LiveCameraScan />} />
        <Route path="site/:siteId" element={<SiteViewerPage />} />
      </Routes>
    </Suspense>
  );
};

export default UrbanScanPage;
