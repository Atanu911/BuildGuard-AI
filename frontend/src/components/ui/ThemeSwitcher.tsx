import React from 'react';
import { Moon, Sun, Monitor } from 'lucide-react';
import { useThemeStore } from '@/stores/themeStore';

const ThemeSwitcher: React.FC = () => {
  const { mode, setMode } = useThemeStore();

  return (
    <div className="flex items-center gap-0.5 p-1 rounded-full bg-bg-secondary border border-border-subtle shadow-sm">
      <button
        type="button"
        onClick={() => setMode('light')}
        className={`p-1.5 rounded-full transition-all ${
          mode === 'light'
            ? 'bg-accent-amber/15 text-accent-amber shadow-sm'
            : 'text-text-muted hover:text-text-primary'
        }`}
        title="Ivory Atelier (Light)"
      >
        <Sun className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => setMode('dark')}
        className={`p-1.5 rounded-full transition-all ${
          mode === 'dark'
            ? 'bg-accent-cyan/15 text-accent-cyan shadow-sm'
            : 'text-text-muted hover:text-text-primary'
        }`}
        title="Titanium Slate (Dark)"
      >
        <Moon className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => setMode('system')}
        className={`p-1.5 rounded-full transition-all ${
          mode === 'system'
            ? 'bg-accent-blue/15 text-accent-blue shadow-sm'
            : 'text-text-muted hover:text-text-primary'
        }`}
        title="Match OS Preference"
      >
        <Monitor className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export default ThemeSwitcher;
