import type { LightingMood } from '../scene/constants/officeData.ts';
import type { BubbleDisplayMode } from '../simulation/types.ts';

export type WallpaperHudStyle = 'clock' | 'hover' | 'clean' | 'full';
export type WallpaperLightingSync = 'auto' | 'manual';

export interface WallpaperConfig {
  enabled: boolean;
  hudStyle: WallpaperHudStyle;
  autoOrbit: boolean;
  autoOrbitSpeed: number;
  lightingSync: WallpaperLightingSync;
  manualMood: LightingMood;
  simSpeed: 1 | 2 | 4;
  bubbleMode: BubbleDisplayMode;
}

export const DEFAULT_WALLPAPER_CONFIG: WallpaperConfig = {
  enabled: false,
  hudStyle: 'clock',
  autoOrbit: true,
  autoOrbitSpeed: 0.35,
  lightingSync: 'auto',
  manualMood: 'morning',
  simSpeed: 1,
  bubbleMode: 'activity',
};

export const SHARED_APP_WALLPAPER_URL =
  'https://ais-pre-r5q7nlmwsvxg4clstuxa5h-295118514293.asia-east1.run.app';

export function resolveAutoLightingMood(date: Date = new Date()): LightingMood {
  const hour = date.getHours();
  return hour >= 5 && hour < 17 ? 'morning' : 'golden';
}
