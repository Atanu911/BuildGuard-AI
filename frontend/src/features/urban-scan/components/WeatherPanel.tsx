import React from 'react';
import type { WeatherData } from '../types/urban.types';

interface Props {
  weather: WeatherData | null;
  loading?: boolean;
  onRefresh: () => void;
  lat: number; lon: number;
  sunStudy: boolean;
  sunHour: number;
  onSunHourChange: (h: number) => void;
  onToggleSunStudy: () => void;
}

const ICONS: Record<string, string> = {
  'Clear sky': '☀', 'Mainly clear': '🌤', 'Partly cloudy': '⛅',
  'Overcast': '☁', 'Foggy': '🌫', 'Drizzle': '🌦',
  'Light drizzle': '🌦', 'Moderate rain': '🌧', 'Heavy rain': '🌧',
  'Slight rain': '🌦', 'Slight snow': '🌨', 'Moderate snow': '🌨',
  'Showers': '🚿', 'Thunderstorm': '⛈', 'Unknown': '?', 'N/A': '—',
};

export const WeatherPanel: React.FC<Props> = ({
  weather, loading, onRefresh, sunStudy, sunHour, onSunHourChange, onToggleSunStudy,
}) => {
  const rows = weather ? [
    { label: 'Conditions',   value: `${ICONS[weather.conditions] ?? '?'} ${weather.conditions}` },
    { label: 'Temperature',  value: `${weather.tempC} °C` },
    { label: 'Feels like',   value: `${weather.feelsLikeC} °C` },
    { label: 'Humidity',     value: `${weather.humidity} %` },
    { label: 'Pressure',     value: `${weather.pressureHpa} hPa` },
    { label: 'Wind',         value: `${weather.windKmh} km/h` },
  ] : [];

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full bg-[#48C7F2]" />
        <p className="hud-label text-[10px] text-[#48C7F2]">ENVIRONMENT · LIVE</p>
        <button onClick={onRefresh} className="ml-auto text-[9px] text-[#48C7F2] hover:text-white underline" title="Refresh weather">
          ↻ REFRESH
        </button>
      </div>

      {loading ? (
        <div className="shimmer h-20 rounded-sm" />
      ) : weather ? (
        <div className="space-y-1">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between border-b border-[rgba(125,211,252,0.08)] py-0.5">
              <span className="text-[10px] text-text-muted">{r.label}</span>
              <span className="hud-mono text-[10px] text-[#EAF6FF]">{r.value}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[10px] text-text-muted italic">No weather data loaded.</p>
      )}

      {/* Sun Study */}
      <div className="mt-2 p-2 rounded-sm border border-[rgba(125,211,252,0.2)] bg-[#11152F]">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-[#F5A623] text-[12px]">☀</span>
          <p className="hud-label text-[9px] text-[#F5A623]">SUN &amp; SHADOW STUDY</p>
        </div>
        <button
          className={`hud-btn w-full mb-2 ${sunStudy ? 'active' : ''}`}
          data-active={sunStudy ? 'true' : undefined}
          onClick={onToggleSunStudy}
        >
          ☀ {sunStudy ? 'DISABLE' : 'ENABLE'} SUN STUDY
        </button>
        {sunStudy && (
          <div className="flex items-center gap-2">
            <span className="hud-label text-[9px] text-text-muted shrink-0">Time of day</span>
            <input
              type="range" min={0} max={24} step={0.25} value={sunHour}
              onChange={(e) => onSunHourChange(Number(e.target.value))}
              className="flex-1 accent-[#7DD3FC]"
            />
            <span className="hud-mono text-[10px] text-[#7DD3FC] w-12 shrink-0">
              {String(Math.floor(sunHour)).padStart(2,'0')}:
              {String(Math.round((sunHour % 1) * 60)).padStart(2,'0')}
            </span>
          </div>
        )}
        <p className="text-[9px] text-text-muted mt-1">
          Best in Solid mode — shows real sun direction &amp; shadows.
        </p>
      </div>
    </div>
  );
};

export default WeatherPanel;
