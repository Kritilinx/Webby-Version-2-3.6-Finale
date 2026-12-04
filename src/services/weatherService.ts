export type WeatherCondition =
  | 'clear'
  | 'partly_cloudy'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'thunderstorm'
  | 'snow';

export interface LiveWeatherData {
  condition: WeatherCondition;
  label: string;
  temperatureC: number;
  isDay: boolean;
  cloudCover: number;
  precipitationMm: number;
  windSpeedKmh: number;
  locationName: string;
  source: 'gps' | 'ip' | 'fallback';
  updatedAt: number;
}

interface ResolvedCoords {
  latitude: number;
  longitude: number;
  locationName: string;
  source: 'gps' | 'ip';
}

function mapWmoCode(code: number, isDay: boolean): { condition: WeatherCondition; label: string } {
  if (code === 0) {
    return { condition: 'clear', label: isDay ? 'Clear Sky' : 'Clear Night' };
  }
  if (code === 1) {
    return { condition: 'clear', label: isDay ? 'Mostly Sunny' : 'Mostly Clear' };
  }
  if (code === 2) {
    return { condition: 'partly_cloudy', label: 'Partly Cloudy' };
  }
  if (code === 3) {
    return { condition: 'cloudy', label: 'Overcast' };
  }
  if (code === 45 || code === 48) {
    return { condition: 'fog', label: 'Foggy' };
  }
  if (code >= 51 && code <= 57) {
    return { condition: 'rain', label: 'Drizzle' };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { condition: 'rain', label: code >= 65 || code === 82 ? 'Heavy Rain' : 'Rain' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { condition: 'snow', label: 'Snow' };
  }
  if (code >= 95) {
    return { condition: 'thunderstorm', label: 'Thunderstorm' };
  }
  return { condition: 'partly_cloudy', label: 'Cloudy' };
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

function getBrowserCoords(): Promise<{ latitude: number; longitude: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (coords: { latitude: number; longitude: number } | null) => {
      if (settled) return;
      settled = true;
      resolve(coords);
    };

    const guard = window.setTimeout(() => finish(null), 4000);
    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          window.clearTimeout(guard);
          finish({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        },
        () => {
          window.clearTimeout(guard);
          finish(null);
        },
        { enableHighAccuracy: false, timeout: 3800, maximumAge: 600000 },
      );
    } catch {
      window.clearTimeout(guard);
      finish(null);
    }
  });
}

async function reverseGeocodeCity(lat: number, lon: number): Promise<string> {
  try {
    const data = await fetchJsonWithTimeout<{
      city?: string;
      locality?: string;
      principalSubdivision?: string;
      countryCode?: string;
    }>(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`,
      3500,
    );
    const city = data.city || data.locality || data.principalSubdivision;
    if (city) {
      return data.countryCode ? `${city}, ${data.countryCode}` : city;
    }
  } catch {
    // Ignore reverse geocode errors
  }
  return 'Local Area';
}

async function resolveComputerLocation(): Promise<ResolvedCoords | null> {
  // 1. Prefer exact browser/OS Geolocation if permitted
  const gps = await getBrowserCoords();
  if (gps) {
    const locationName = await reverseGeocodeCity(gps.latitude, gps.longitude);
    return {
      latitude: gps.latitude,
      longitude: gps.longitude,
      locationName,
      source: 'gps',
    };
  }

  // 2. Fallback to computer IP geolocation (works inside sandboxed iframes where GPS is blocked)
  try {
    const ipWho = await fetchJsonWithTimeout<{
      success?: boolean;
      latitude?: number;
      longitude?: number;
      city?: string;
      country_code?: string;
    }>('https://ipwho.is/', 4500);
    if (ipWho.success !== false && typeof ipWho.latitude === 'number' && typeof ipWho.longitude === 'number') {
      const label = ipWho.city
        ? ipWho.country_code
          ? `${ipWho.city}, ${ipWho.country_code}`
          : ipWho.city
        : 'Local Area';
      return {
        latitude: ipWho.latitude,
        longitude: ipWho.longitude,
        locationName: label,
        source: 'ip',
      };
    }
  } catch {
    // Try secondary IP geo provider
  }

  try {
    const geoJs = await fetchJsonWithTimeout<{
      latitude?: string;
      longitude?: string;
      city?: string;
      country_code?: string;
    }>('https://get.geojs.io/v1/ip/geo.json', 4500);
    const lat = Number(geoJs.latitude);
    const lon = Number(geoJs.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      const label = geoJs.city
        ? geoJs.country_code
          ? `${geoJs.city}, ${geoJs.country_code}`
          : geoJs.city
        : 'Local Area';
      return {
        latitude: lat,
        longitude: lon,
        locationName: label,
        source: 'ip',
      };
    }
  } catch {
    // Both IP geo providers unreachable
  }

  return null;
}

/**
 * Fetches real-time weather matching the user's computer location via Geolocation / IP geo
 * and Open-Meteo current conditions.
 */
export async function fetchLocalWeather(): Promise<LiveWeatherData> {
  const nowHour = new Date().getHours();
  const fallbackIsDay = nowHour >= 6 && nowHour < 18;

  try {
    const coords = await resolveComputerLocation();
    if (!coords) {
      throw new Error('Could not resolve location');
    }

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.latitude.toFixed(4)}&longitude=${coords.longitude.toFixed(4)}&current=temperature_2m,weather_code,is_day,cloud_cover,precipitation,wind_speed_10m&timezone=auto`;
    const forecast = await fetchJsonWithTimeout<{
      current?: {
        temperature_2m?: number;
        weather_code?: number;
        is_day?: number;
        cloud_cover?: number;
        precipitation?: number;
        wind_speed_10m?: number;
      };
    }>(url, 5000);

    const cur = forecast.current;
    if (!cur) throw new Error('Missing current weather payload');

    const isDay = cur.is_day !== undefined ? cur.is_day === 1 : fallbackIsDay;
    const wmo = typeof cur.weather_code === 'number' ? cur.weather_code : 0;
    const mapped = mapWmoCode(wmo, isDay);

    return {
      condition: mapped.condition,
      label: mapped.label,
      temperatureC: Math.round(cur.temperature_2m ?? 22),
      isDay,
      cloudCover: Math.round(cur.cloud_cover ?? 0),
      precipitationMm: Number((cur.precipitation ?? 0).toFixed(1)),
      windSpeedKmh: Math.round(cur.wind_speed_10m ?? 0),
      locationName: coords.locationName,
      source: coords.source,
      updatedAt: Date.now(),
    };
  } catch {
    return {
      condition: 'clear',
      label: fallbackIsDay ? 'Clear (Offline)' : 'Clear Night (Offline)',
      temperatureC: 24,
      isDay: fallbackIsDay,
      cloudCover: 10,
      precipitationMm: 0,
      windSpeedKmh: 5,
      locationName: 'Local Time',
      source: 'fallback',
      updatedAt: Date.now(),
    };
  }
}
