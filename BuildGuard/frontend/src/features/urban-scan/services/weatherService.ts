/**
 * Weather Service
 * Primary: Google Weather API (Maps Platform) if VITE_GOOGLE_MAPS_API_KEY set
 * Fallback: Open-Meteo (free, no key)
 */

import type { WeatherData } from '../types/urban.types';
import { GOOGLE_KEY, HAS_GOOGLE } from './maptilerService';

const WMO: Record<number, string> = {
  0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
  45: 'Foggy', 51: 'Light drizzle', 61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain',
  71: 'Slight snow', 80: 'Showers', 95: 'Thunderstorm',
};

export async function fetchWeather(lat: number, lon: number): Promise<WeatherData> {
  if (HAS_GOOGLE) {
    try { return await fetchGoogleWeather(lat, lon); } catch { /* fall through */ }
  }
  return fetchOpenMeteo(lat, lon);
}

async function fetchGoogleWeather(lat: number, lon: number): Promise<WeatherData> {
  const url =
    `https://weather.googleapis.com/v1/currentConditions:lookup` +
    `?key=${GOOGLE_KEY}&location.latitude=${lat}&location.longitude=${lon}&languageCode=en`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Google Weather ${res.status}`);
  const d = await res.json();
  const windVal = d.wind?.speed?.value ?? 0;
  const windUnit = d.wind?.speed?.unit;
  const windKmh = windUnit === 'KILOMETERS_PER_HOUR' ? Math.round(windVal) : Math.round(windVal * 3.6);
  const pressureRaw = d.airPressure?.meanSeaLevelMillibars ?? d.meanSeaLevelPressure ?? 1013;

  return {
    conditions: d.weatherCondition?.description?.text ?? 'Unknown',
    tempC: Math.round((d.temperature?.degrees ?? 0) * 10) / 10,
    feelsLikeC: Math.round((d.feelsLikeTemperature?.degrees ?? d.temperature?.degrees ?? 0) * 10) / 10,
    humidity: Math.round(d.relativeHumidity ?? 0),
    pressureHpa: Math.round(pressureRaw),
    windKmh,
    source: 'google-weather',
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchOpenMeteo(lat: number, lon: number): Promise<WeatherData> {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast` +
      `?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,surface_pressure,wind_speed_10m,weather_code` +
      `&temperature_unit=celsius&wind_speed_unit=kmh&timezone=auto`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
    const d = await res.json();
    const c = d.current;
    return {
      conditions: WMO[c.weather_code] ?? 'Unknown',
      tempC: Math.round(c.temperature_2m * 10) / 10,
      feelsLikeC: Math.round(c.apparent_temperature * 10) / 10,
      humidity: Math.round(c.relative_humidity_2m),
      pressureHpa: Math.round(c.surface_pressure),
      windKmh: Math.round(c.wind_speed_10m),
      source: 'open-meteo',
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return {
      conditions: 'N/A', tempC: 0, feelsLikeC: 0, humidity: 0,
      pressureHpa: 1013, windKmh: 0, source: 'fallback', fetchedAt: new Date().toISOString(),
    };
  }
}
