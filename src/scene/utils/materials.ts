import * as THREE from 'three';
import { PALETTE } from '../constants/officeData';
import {
  getWoodFloorTexture,
  getWallPanelTexture,
  getContactShadowTexture,
  getWovenRugTexture,
} from './textures';

const matCache = new Map<string, THREE.Material>();

/**
 * Cached matte stylized MeshStandardMaterial for furniture, walls, cushions, and props.
 */
export function getMatteMaterial(
  color: string,
  roughness = 0.78,
  metalness = 0.04,
): THREE.MeshStandardMaterial {
  const key = `matte_${color}_${roughness.toFixed(2)}_${metalness.toFixed(2)}`;
  const existing = matCache.get(key);
  if (existing) return existing as THREE.MeshStandardMaterial;

  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
  });
  matCache.set(key, mat);
  return mat;
}

export function getWoodFloorMaterial(): THREE.MeshStandardMaterial {
  const key = 'wood_floor_mat';
  if (matCache.has(key)) return matCache.get(key) as THREE.MeshStandardMaterial;

  const mat = new THREE.MeshStandardMaterial({
    map: getWoodFloorTexture(),
    roughness: 0.72,
    metalness: 0.04,
  });
  matCache.set(key, mat);
  return mat;
}

export function getWallPanelMaterial(): THREE.MeshStandardMaterial {
  const key = 'wall_panel_mat';
  if (matCache.has(key)) return matCache.get(key) as THREE.MeshStandardMaterial;

  const mat = new THREE.MeshStandardMaterial({
    map: getWallPanelTexture(),
    roughness: 0.85,
    metalness: 0.02,
  });
  matCache.set(key, mat);
  return mat;
}

export function getWindowGlassMaterial(): THREE.MeshStandardMaterial {
  const key = 'window_glass_mat';
  if (matCache.has(key)) return matCache.get(key) as THREE.MeshStandardMaterial;

  const mat = new THREE.MeshStandardMaterial({
    color: '#d9f0f7',
    emissive: '#fff6de',
    emissiveIntensity: 0.25,
    roughness: 0.12,
    metalness: 0.05,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  matCache.set(key, mat);
  return mat;
}

export function getLampGlowMaterial(color: string = PALETTE.warmLampGlow, intensity = 0.75): THREE.MeshStandardMaterial {
  const key = `lamp_${color}_${intensity.toFixed(2)}`;
  if (matCache.has(key)) return matCache.get(key) as THREE.MeshStandardMaterial;

  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.35,
    metalness: 0.0,
  });
  matCache.set(key, mat);
  return mat;
}

export function getContactShadowMaterial(opacity = 0.7): THREE.MeshBasicMaterial {
  const key = `cshadow_${opacity.toFixed(2)}`;
  if (matCache.has(key)) return matCache.get(key) as THREE.MeshBasicMaterial;

  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  matCache.set(key, mat);
  return mat;
}

export function getRugMaterial(
  baseColor: string,
  trimColor: string,
  pattern: 'solid' | 'dots' | 'stripes' = 'solid',
): THREE.MeshStandardMaterial {
  const key = `rug_mat_${baseColor}_${trimColor}_${pattern}`;
  const existing = matCache.get(key);
  if (existing) return existing as THREE.MeshStandardMaterial;

  const mat = new THREE.MeshStandardMaterial({
    map: getWovenRugTexture(baseColor, trimColor, pattern),
    roughness: 0.92,
    metalness: 0,
  });
  matCache.set(key, mat);
  return mat;
}

export function getMaterialCacheStats(): { count: number; keys: string[] } {
  return {
    count: matCache.size,
    keys: Array.from(matCache.keys()),
  };
}

export function disposeMaterialCache(): number {
  let disposed = 0;
  for (const mat of matCache.values()) {
    mat.dispose();
    disposed += 1;
  }
  matCache.clear();
  return disposed;
}

