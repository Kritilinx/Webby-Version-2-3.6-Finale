import { disposeGeometryCache, getGeometryCacheStats } from './geometry';
import { disposeMaterialCache, getMaterialCacheStats } from './materials';
import { disposeTextureCache, getTextureCacheStats } from './textures';
import {
  disposeWindowWeatherCache,
  getWindowWeatherCacheStats,
} from '../components/WindowWeather';

export interface OfficeSceneCacheStats {
  geometries: number;
  materials: number;
  textures: number;
  weatherTextures: number;
}

export function getOfficeSceneCacheStats(): OfficeSceneCacheStats {
  return {
    geometries: getGeometryCacheStats().count,
    materials: getMaterialCacheStats().count,
    textures: getTextureCacheStats().count,
    weatherTextures: getWindowWeatherCacheStats().count,
  };
}

export function disposeOfficeSceneCaches(): {
  geometriesDisposed: number;
  materialsDisposed: number;
  texturesDisposed: number;
  weatherTexturesDisposed: number;
} {
  return {
    geometriesDisposed: disposeGeometryCache(),
    materialsDisposed: disposeMaterialCache(),
    texturesDisposed: disposeTextureCache(),
    weatherTexturesDisposed: disposeWindowWeatherCache(),
  };
}
