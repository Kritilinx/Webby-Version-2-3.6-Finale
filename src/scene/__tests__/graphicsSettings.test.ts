import assert from 'node:assert/strict';
import {
  GRAPHICS_QUALITY_PRESETS,
  GRAPHICS_QUALITY_STORAGE_KEY,
  getDefaultGraphicsQuality,
  isValidGraphicsQuality,
  loadGraphicsQualitySync,
  persistGraphicsQuality,
  resolveEffectiveTargetFps,
} from '../constants/graphicsSettings';
import {
  disposeOfficeSceneCaches,
  getOfficeSceneCacheStats,
} from '../utils/resourceCleanup';

// 1. Preset definitions preserve 11 characters & scale shadow/DPR/FPS properly
assert.equal(GRAPHICS_QUALITY_PRESETS.low.maxFpsActive, 24);
assert.equal(GRAPHICS_QUALITY_PRESETS.medium.maxFpsActive, 36);
assert.equal(GRAPHICS_QUALITY_PRESETS.high.maxFpsActive, 60);

assert.equal(GRAPHICS_QUALITY_PRESETS.low.enableEnvMap, false);
assert.equal(GRAPHICS_QUALITY_PRESETS.low.enableSunMotes, false);
assert.equal(GRAPHICS_QUALITY_PRESETS.low.enableWeatherParticles, false);
assert.equal(GRAPHICS_QUALITY_PRESETS.medium.enableEnvMap, true);
assert.equal(GRAPHICS_QUALITY_PRESETS.high.shadowMapSize, 2048);

// 2. Desktop defaults to balanced Medium; Web defaults to High
assert.equal(getDefaultGraphicsQuality(true), 'medium');
assert.equal(getDefaultGraphicsQuality(false), 'high');
assert.equal(isValidGraphicsQuality('low'), true);
assert.equal(isValidGraphicsQuality('ultra'), false);

// 3. Demand FPS resolution: 0 FPS when minimized or hidden, throttled when unfocused
assert.equal(
  resolveEffectiveTargetFps({
    preset: GRAPHICS_QUALITY_PRESETS.high,
    isWindowMinimized: true,
    isDocumentHidden: false,
    isWindowFocused: true,
    isSimulationPaused: false,
    isCameraAnimating: true,
  }),
  0,
  'Minimized desktop window must drop to 0 FPS immediately',
);

assert.equal(
  resolveEffectiveTargetFps({
    preset: GRAPHICS_QUALITY_PRESETS.medium,
    isWindowMinimized: false,
    isDocumentHidden: true,
    isWindowFocused: true,
    isSimulationPaused: false,
    isCameraAnimating: true,
  }),
  0,
  'Hidden document must drop to 0 FPS immediately',
);

assert.equal(
  resolveEffectiveTargetFps({
    preset: GRAPHICS_QUALITY_PRESETS.medium,
    isWindowMinimized: false,
    isDocumentHidden: false,
    isWindowFocused: false,
    isSimulationPaused: false,
    isCameraAnimating: false,
  }),
  GRAPHICS_QUALITY_PRESETS.medium.maxFpsUnfocused,
  'Unfocused window must throttle to unfocused FPS cap',
);

assert.equal(
  resolveEffectiveTargetFps({
    preset: GRAPHICS_QUALITY_PRESETS.high,
    isWindowMinimized: false,
    isDocumentHidden: false,
    isWindowFocused: true,
    isSimulationPaused: true,
    isCameraAnimating: false,
  }),
  0,
  'Paused simulation without camera animation must stop background frames (0 FPS)',
);

assert.equal(
  resolveEffectiveTargetFps({
    preset: GRAPHICS_QUALITY_PRESETS.high,
    isWindowMinimized: false,
    isDocumentHidden: false,
    isWindowFocused: true,
    isSimulationPaused: true,
    isCameraAnimating: true,
  }),
  60,
  'Active camera animation still renders smoothly at preset FPS',
);

// 4. LocalStorage persistence roundtrip in simulated browser window
const store = new Map<string, string>();
(globalThis as unknown as { window?: { localStorage: Storage } }).window = {
  localStorage: {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
  },
};

assert.equal(loadGraphicsQualitySync(true), 'medium');
persistGraphicsQuality('low');
assert.equal(store.get(GRAPHICS_QUALITY_STORAGE_KEY), 'low');
assert.equal(loadGraphicsQualitySync(true), 'low');

// 5. Three.js resource cache stats & disposal API remain safe outside WebGL
const statsBefore = getOfficeSceneCacheStats();
assert.equal(typeof statsBefore.geometries, 'number');
assert.equal(typeof statsBefore.materials, 'number');
assert.equal(typeof statsBefore.textures, 'number');
const disposed = disposeOfficeSceneCaches();
assert.equal(typeof disposed.geometriesDisposed, 'number');
assert.equal(typeof disposed.materialsDisposed, 'number');

delete (globalThis as unknown as { window?: unknown }).window;

console.log('✓ graphicsSettings.test.ts passed');
