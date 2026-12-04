import type { LightingMood } from '../scene/constants/officeData.ts';
import type { BubbleDisplayMode } from '../simulation/types.ts';
import { DEFAULT_WALLPAPER_CONFIG, SHARED_APP_WALLPAPER_URL } from './types.ts';
import type {
  WallpaperConfig,
  WallpaperHudStyle,
  WallpaperLightingSync,
} from './types.ts';

const WALLPAPER_STORAGE_KEY = 'vo_wallpaper_config_v1';

const VALID_HUD_STYLES = new Set<WallpaperHudStyle>(['clock', 'hover', 'clean', 'full']);
const VALID_BUBBLES = new Set<BubbleDisplayMode>(['all', 'activity', 'none']);

function parseBoolParam(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  const v = raw.trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'yes' || v === 'on') return true;
  if (v === '0' || v === 'false' || v === 'no' || v === 'off') return false;
  return undefined;
}

export interface ParsedWallpaperQuery {
  config: WallpaperConfig;
  hasUrlOverrides: boolean;
}

export function getStandaloneInjectedConfig(): Partial<WallpaperConfig> | null {
  if (typeof window === 'undefined') return null;
  const raw = (
    window as unknown as { __VO_STANDALONE_WALLPAPER__?: Partial<WallpaperConfig> }
  ).__VO_STANDALONE_WALLPAPER__;
  return raw && typeof raw === 'object' ? raw : null;
}

export function parseWallpaperConfigFromSearch(
  search: string,
  fallback: WallpaperConfig = DEFAULT_WALLPAPER_CONFIG,
): ParsedWallpaperQuery {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  let hasUrlOverrides = false;
  const injected = getStandaloneInjectedConfig();
  const next: WallpaperConfig = injected ? { ...fallback, ...injected } : { ...fallback };
  if (injected) {
    hasUrlOverrides = true;
  }

  const wpBool = parseBoolParam(params.get('wallpaper') ?? params.get('wp'));
  if (wpBool !== undefined) {
    next.enabled = wpBool;
    hasUrlOverrides = true;
  }

  const hudParam = params.get('hud')?.trim().toLowerCase() as WallpaperHudStyle | undefined;
  if (hudParam && VALID_HUD_STYLES.has(hudParam)) {
    next.hudStyle = hudParam;
    hasUrlOverrides = true;
  }

  const orbitBool = parseBoolParam(params.get('orbit'));
  if (orbitBool !== undefined) {
    next.autoOrbit = orbitBool;
    hasUrlOverrides = true;
  }

  const orbitSpeedRaw = params.get('orbitSpeed');
  if (orbitSpeedRaw !== null) {
    const parsedSpeed = Number(orbitSpeedRaw);
    if (Number.isFinite(parsedSpeed) && parsedSpeed >= 0.1 && parsedSpeed <= 2.5) {
      next.autoOrbitSpeed = Math.round(parsedSpeed * 100) / 100;
      hasUrlOverrides = true;
    }
  }

  const moodParam = params.get('mood')?.trim().toLowerCase();
  if (moodParam === 'auto') {
    next.lightingSync = 'auto';
    hasUrlOverrides = true;
  } else if (moodParam === 'morning' || moodParam === 'golden') {
    next.lightingSync = 'manual';
    next.manualMood = moodParam as LightingMood;
    hasUrlOverrides = true;
  }

  const speedRaw = params.get('speed');
  if (speedRaw === '1' || speedRaw === '2' || speedRaw === '4') {
    next.simSpeed = Number(speedRaw) as 1 | 2 | 4;
    hasUrlOverrides = true;
  }

  const bubblesParam = params.get('bubbles')?.trim().toLowerCase() as BubbleDisplayMode | undefined;
  if (bubblesParam && VALID_BUBBLES.has(bubblesParam)) {
    next.bubbleMode = bubblesParam;
    hasUrlOverrides = true;
  }

  return { config: next, hasUrlOverrides };
}

export function buildWallpaperUrl(baseUrl: string, config: WallpaperConfig): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '') || SHARED_APP_WALLPAPER_URL;
  const url = new URL(cleanBase);
  url.searchParams.set('wallpaper', '1');
  url.searchParams.set('hud', config.hudStyle);
  url.searchParams.set('orbit', config.autoOrbit ? '1' : '0');
  url.searchParams.set('orbitSpeed', String(config.autoOrbitSpeed));
  url.searchParams.set('mood', config.lightingSync === 'auto' ? 'auto' : config.manualMood);
  url.searchParams.set('speed', String(config.simSpeed));
  url.searchParams.set('bubbles', config.bubbleMode);
  return url.toString();
}

export function getDefaultWallpaperBaseUrl(): string {
  if (typeof window === 'undefined') return SHARED_APP_WALLPAPER_URL;
  const origin = window.location.origin;
  if (!origin || origin === 'null') return SHARED_APP_WALLPAPER_URL;
  return origin;
}

export function isDevPreviewOrigin(origin: string): boolean {
  return /ais-dev-|localhost|127\.0\.0\.1/i.test(origin);
}

export function loadWallpaperConfigSync(): WallpaperConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_WALLPAPER_CONFIG;
    }
    const raw = window.localStorage.getItem(WALLPAPER_STORAGE_KEY);
    if (!raw) return DEFAULT_WALLPAPER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<WallpaperConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      hudStyle: VALID_HUD_STYLES.has(parsed.hudStyle as WallpaperHudStyle)
        ? (parsed.hudStyle as WallpaperHudStyle)
        : DEFAULT_WALLPAPER_CONFIG.hudStyle,
      autoOrbit:
        typeof parsed.autoOrbit === 'boolean' ? parsed.autoOrbit : DEFAULT_WALLPAPER_CONFIG.autoOrbit,
      autoOrbitSpeed:
        typeof parsed.autoOrbitSpeed === 'number' &&
        parsed.autoOrbitSpeed >= 0.1 &&
        parsed.autoOrbitSpeed <= 2.5
          ? parsed.autoOrbitSpeed
          : DEFAULT_WALLPAPER_CONFIG.autoOrbitSpeed,
      lightingSync: (parsed.lightingSync === 'manual' ? 'manual' : 'auto') as WallpaperLightingSync,
      manualMood: parsed.manualMood === 'golden' ? 'golden' : 'morning',
      simSpeed: parsed.simSpeed === 2 || parsed.simSpeed === 4 ? parsed.simSpeed : 1,
      bubbleMode: VALID_BUBBLES.has(parsed.bubbleMode as BubbleDisplayMode)
        ? (parsed.bubbleMode as BubbleDisplayMode)
        : DEFAULT_WALLPAPER_CONFIG.bubbleMode,
    };
  } catch {
    return DEFAULT_WALLPAPER_CONFIG;
  }
}

export function persistWallpaperConfig(config: WallpaperConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(WALLPAPER_STORAGE_KEY, JSON.stringify(config));
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
}
