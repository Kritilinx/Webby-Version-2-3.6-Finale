export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GraphicsQualityPreset {
  id: GraphicsQuality;
  label: string;
  shortLabel: string;
  description: string;
  dpr: number | [number, number];
  antialias: boolean;
  shadows: boolean;
  shadowMapSize: number;
  maxFpsActive: number;
  maxFpsUnfocused: number;
  enableEnvMap: boolean;
  enableSunMotes: boolean;
  enableWeatherParticles: boolean;
  toneMappingExposure: number;
}

export const GRAPHICS_QUALITY_STORAGE_KEY = 'vo_graphics_quality_v1';

export const GRAPHICS_QUALITY_PRESETS: Record<GraphicsQuality, GraphicsQualityPreset> = {
  low: {
    id: 'low',
    label: 'Low (Hemat RAM & GPU)',
    shortLabel: 'Low',
    description:
      'Semua 11 karakter, ruangan, dan alur kerja tetap aktif; bayangan real-time & partikel berat dimatikan (maks 24 FPS).',
    dpr: 1,
    antialias: false,
    shadows: false,
    shadowMapSize: 512,
    maxFpsActive: 24,
    maxFpsUnfocused: 5,
    enableEnvMap: false,
    enableSunMotes: false,
    enableWeatherParticles: false,
    toneMappingExposure: 1.05,
  },
  medium: {
    id: 'medium',
    label: 'Medium (Seimbang Desktop)',
    shortLabel: 'Medium',
    description:
      'Keseimbangan optimal RAM & visual desktop dengan bayangan 1024px dan batas 36 FPS aktif.',
    dpr: [1, 1.35],
    antialias: true,
    shadows: true,
    shadowMapSize: 1024,
    maxFpsActive: 36,
    maxFpsUnfocused: 6,
    enableEnvMap: true,
    enableSunMotes: true,
    enableWeatherParticles: true,
    toneMappingExposure: 1.06,
  },
  high: {
    id: 'high',
    label: 'High (Visual Penuh)',
    shortLabel: 'High',
    description:
      'Ketajaman penuh, bayangan 2048px, refleksi lingkungan studio, dan animasi hingga 60 FPS.',
    dpr: [1, 2],
    antialias: true,
    shadows: true,
    shadowMapSize: 2048,
    maxFpsActive: 60,
    maxFpsUnfocused: 8,
    enableEnvMap: true,
    enableSunMotes: true,
    enableWeatherParticles: true,
    toneMappingExposure: 1.06,
  },
};

export function isValidGraphicsQuality(value: unknown): value is GraphicsQuality {
  return value === 'low' || value === 'medium' || value === 'high';
}

export function getDefaultGraphicsQuality(isDesktopEnvironment = false): GraphicsQuality {
  return isDesktopEnvironment ? 'medium' : 'high';
}

export function loadGraphicsQualitySync(isDesktopEnvironment = false): GraphicsQuality {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return getDefaultGraphicsQuality(isDesktopEnvironment);
    }
    const raw = window.localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY);
    if (isValidGraphicsQuality(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return getDefaultGraphicsQuality(isDesktopEnvironment);
}

export function persistGraphicsQuality(quality: GraphicsQuality): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, quality);
    }
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function resolveEffectiveTargetFps(params: {
  preset: GraphicsQualityPreset;
  isWindowMinimized: boolean;
  isDocumentHidden: boolean;
  isWindowFocused: boolean;
  isSimulationPaused: boolean;
  isCameraAnimating: boolean;
}): number {
  if (params.isWindowMinimized || params.isDocumentHidden) {
    return 0;
  }
  if (!params.isWindowFocused) {
    return params.isSimulationPaused && !params.isCameraAnimating
      ? 0
      : params.preset.maxFpsUnfocused;
  }
  if (params.isSimulationPaused && !params.isCameraAnimating) {
    return 0;
  }
  return params.preset.maxFpsActive;
}
