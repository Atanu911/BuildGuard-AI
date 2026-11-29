import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Topbar from './Topbar';
import { useThemeStore } from '@/stores/themeStore';

const AppLayout: React.FC = () => {
  const location = useLocation();
  const isSpatialCockpit = location.pathname === '/dashboard';
  const resolvedTheme = useThemeStore((s) => s.resolved);
  const isLight = resolvedTheme === 'light';

  if (isSpatialCockpit) {
    return (
      <div className="relative h-screen w-screen overflow-hidden bg-[#081222] text-white">
        <Outlet />
      </div>
    );
  }

  return (
    <div
      className="relative flex h-screen w-screen flex-col overflow-hidden text-text-primary transition-colors"
      style={{
        background: isLight
          ? 'radial-gradient(circle at 38% 20%, #E8F2FC 0%, #D5E5F5 55%, #C4DAEE 100%)'
          : 'radial-gradient(circle at 38% 20%, #163253 0%, #0C1C33 55%, #071121 100%)',
      }}
    >
      <Topbar />
      <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-5">
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default AppLayout;
