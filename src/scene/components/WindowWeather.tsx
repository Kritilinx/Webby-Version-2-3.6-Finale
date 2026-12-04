import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { LiveWeatherData, WeatherCondition } from '../../services/weatherService';

interface WindowWeatherProps {
  width: number;
  height: number;
  weather: LiveWeatherData | null;
  seed?: number;
  enableParticles?: boolean;
}

const skyTextureCache = new Map<string, THREE.CanvasTexture>();
let rainDropGlassTex: THREE.CanvasTexture | null = null;
let frostGlassTex: THREE.CanvasTexture | null = null;
let softDiscTex: THREE.CanvasTexture | null = null;

function getSoftDiscTexture(): THREE.CanvasTexture {
  if (softDiscTex) return softDiscTex;
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  softDiscTex = tex;
  return tex;
}

function getSkyBackdropTexture(condition: WeatherCondition, isDay: boolean): THREE.CanvasTexture {
  const key = `${condition}_${isDay ? 'day' : 'night'}`;
  const cached = skyTextureCache.get(key);
  if (cached) return cached;

  const w = 160;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (!isDay) {
      if (condition === 'rain' || condition === 'thunderstorm') {
        grad.addColorStop(0, '#172033');
        grad.addColorStop(1, '#2b3952');
      } else if (condition === 'cloudy' || condition === 'fog') {
        grad.addColorStop(0, '#222d44');
        grad.addColorStop(1, '#3b4a63');
      } else if (condition === 'snow') {
        grad.addColorStop(0, '#23324d');
        grad.addColorStop(1, '#4b5f7d');
      } else {
        grad.addColorStop(0, '#182447');
        grad.addColorStop(1, '#3d5082');
      }
    } else if (condition === 'clear') {
      grad.addColorStop(0, '#78c3ee');
      grad.addColorStop(0.62, '#bde4f7');
      grad.addColorStop(1, '#fff1c4');
    } else if (condition === 'partly_cloudy') {
      grad.addColorStop(0, '#85bfe3');
      grad.addColorStop(0.65, '#c7e3f2');
      grad.addColorStop(1, '#f7ecd0');
    } else if (condition === 'cloudy' || condition === 'fog') {
      grad.addColorStop(0, '#99aebf');
      grad.addColorStop(1, '#d8e1e8');
    } else if (condition === 'rain') {
      grad.addColorStop(0, '#5a7491');
      grad.addColorStop(1, '#98b0c4');
    } else if (condition === 'thunderstorm') {
      grad.addColorStop(0, '#3e4f69');
      grad.addColorStop(1, '#6f8199');
    } else {
      // snow day
      grad.addColorStop(0, '#b5ccde');
      grad.addColorStop(1, '#e8f1f8');
    }

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Sun or Moon ornament in upper-right corner
    if (condition === 'clear' || condition === 'partly_cloudy') {
      if (isDay) {
        const sunGrad = ctx.createRadialGradient(w * 0.78, h * 0.25, 4, w * 0.78, h * 0.25, 36);
        sunGrad.addColorStop(0, 'rgba(255, 250, 210, 0.98)');
        sunGrad.addColorStop(0.35, 'rgba(255, 232, 150, 0.55)');
        sunGrad.addColorStop(1, 'rgba(255, 232, 150, 0)');
        ctx.fillStyle = sunGrad;
        ctx.fillRect(0, 0, w, h);
      } else {
        // Cozy crescent moon
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath();
        ctx.arc(w * 0.78, h * 0.28, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#213059';
        ctx.beginPath();
        ctx.arc(w * 0.78 + 5, h * 0.28 - 3, 10.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Soft storm/overcast canopy band at top
    if (condition === 'rain' || condition === 'thunderstorm' || condition === 'cloudy') {
      const canopy = ctx.createLinearGradient(0, 0, 0, h * 0.45);
      canopy.addColorStop(0, isDay ? 'rgba(65, 84, 108, 0.45)' : 'rgba(14, 19, 32, 0.55)');
      canopy.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = canopy;
      ctx.fillRect(0, 0, w, h * 0.45);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  skyTextureCache.set(key, tex);
  return tex;
}

function getRainDropGlassTexture(): THREE.CanvasTexture {
  if (rainDropGlassTex) return rainDropGlassTex;
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 34; i++) {
      const x = ((i * 37) % 116) + 6;
      const y = ((i * 53) % 112) + 8;
      const len = 8 + (i % 4) * 5;
      const g = ctx.createLinearGradient(x, y, x - 2, y + len);
      g.addColorStop(0, 'rgba(225, 245, 255, 0.05)');
      g.addColorStop(0.7, 'rgba(225, 245, 255, 0.55)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0.85)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 2, y + len);
      ctx.stroke();

      ctx.fillStyle = 'rgba(245, 252, 255, 0.78)';
      ctx.beginPath();
      ctx.arc(x - 2, y + len, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  rainDropGlassTex = tex;
  return tex;
}

function getFrostGlassTexture(): THREE.CanvasTexture {
  if (frostGlassTex) return frostGlassTex;
  const w = 128;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(w / 2, h / 2, w * 0.22, w / 2, h / 2, w * 0.72);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.72, 'rgba(235, 246, 255, 0.22)');
    grad.addColorStop(1, 'rgba(245, 251, 255, 0.65)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  frostGlassTex = tex;
  return tex;
}

const RainStreaks: React.FC<{ w: number; h: number; intense: boolean; seed: number }> = ({
  w,
  h,
  intense,
  seed,
}) => {
  const count = intense ? 42 : 28;
  const streakLen = intense ? 0.22 : 0.16;
  const slantX = -0.055;

  const { positions, drops } = useMemo(() => {
    const arr = new Float32Array(count * 6);
    const meta = Array.from({ length: count }, (_, i) => ({
      x: -w / 2 + 0.1 + (((i * 0.618 + seed * 0.17) % 1) * (w - 0.2)),
      y: -h / 2 + 0.1 + (((i * 0.381 + seed * 0.29) % 1) * (h - 0.2)),
      speed: (intense ? 2.4 : 1.75) + (i % 4) * 0.25,
    }));
    for (let i = 0; i < count; i++) {
      const d = meta[i];
      arr[i * 6] = d.x;
      arr[i * 6 + 1] = d.y;
      arr[i * 6 + 2] = 0;
      arr[i * 6 + 3] = d.x + slantX;
      arr[i * 6 + 4] = d.y - streakLen;
      arr[i * 6 + 5] = 0;
    }
    return { positions: arr, drops: meta };
  }, [count, w, h, intense, seed, streakLen]);

  const geomRef = useRef<THREE.BufferGeometry>(null);

  useFrame((_, delta) => {
    const geom = geomRef.current;
    if (!geom) return;
    const safeDelta = Math.min(delta, 0.05);
    const attr = geom.attributes.position as THREE.BufferAttribute;
    const halfW = w / 2 - 0.08;
    const halfH = h / 2 - 0.06;

    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      d.y -= d.speed * safeDelta;
      d.x += slantX * d.speed * safeDelta * 1.4;
      if (d.y - streakLen < -halfH) {
        d.y = halfH;
        d.x = -halfW + (((i * 0.73 + d.speed) % 1) * halfW * 2);
      }
      if (d.x < -halfW) d.x += halfW * 2;

      const idx = i * 6;
      positions[idx] = d.x;
      positions[idx + 1] = d.y;
      positions[idx + 3] = Math.max(-halfW, d.x + slantX);
      positions[idx + 4] = Math.max(-halfH, d.y - streakLen);
    }
    attr.needsUpdate = true;
  });

  return (
    <lineSegments position={[0, 0, -0.09]}>
      <bufferGeometry ref={geomRef}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <lineBasicMaterial color="#e4f6ff" transparent opacity={intense ? 0.85 : 0.72} depthWrite={false} />
    </lineSegments>
  );
};

const SnowFlakes: React.FC<{ w: number; h: number; seed: number }> = ({ w, h, seed }) => {
  const count = 30;
  const discTex = useMemo(() => getSoftDiscTexture(), []);

  const { positions, flakes } = useMemo(() => {
    const arr = new Float32Array(count * 3);
    const meta = Array.from({ length: count }, (_, i) => {
      const x = -w / 2 + 0.12 + (((i * 0.618 + seed * 0.13) % 1) * (w - 0.24));
      const y = -h / 2 + 0.1 + (((i * 0.417 + seed * 0.31) % 1) * (h - 0.2));
      return {
        baseX: x,
        y,
        speed: 0.36 + (i % 4) * 0.08,
        phase: i * 0.85 + seed,
      };
    });
    for (let i = 0; i < count; i++) {
      arr[i * 3] = meta[i].baseX;
      arr[i * 3 + 1] = meta[i].y;
      arr[i * 3 + 2] = 0;
    }
    return { positions: arr, flakes: meta };
  }, [count, w, h, seed]);

  const geomRef = useRef<THREE.BufferGeometry>(null);

  useFrame(({ clock }, delta) => {
    const geom = geomRef.current;
    if (!geom) return;
    const safeDelta = Math.min(delta, 0.05);
    const elapsed = clock.getElapsedTime();
    const attr = geom.attributes.position as THREE.BufferAttribute;
    const halfW = w / 2 - 0.12;
    const halfH = h / 2 - 0.08;

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y -= f.speed * safeDelta;
      if (f.y < -halfH) {
        f.y = halfH;
      }
      const x = THREE.MathUtils.clamp(f.baseX + Math.sin(elapsed * 1.4 + f.phase) * 0.12, -halfW, halfW);
      positions[i * 3] = x;
      positions[i * 3 + 1] = f.y;
    }
    attr.needsUpdate = true;
  });

  return (
    <points position={[0, 0, -0.09]}>
      <bufferGeometry ref={geomRef}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        map={discTex}
        color="#ffffff"
        size={0.14}
        transparent
        opacity={0.92}
        depthWrite={false}
        toneMapped={false}
      />
    </points>
  );
};

const DriftingClouds: React.FC<{ w: number; h: number; isDay: boolean; dense: boolean; seed: number }> = ({
  w,
  h,
  isDay,
  dense,
  seed,
}) => {
  const cloudRefs = useRef<(THREE.Mesh | null)[]>([]);
  const count = dense ? 4 : 3;

  const cloudData = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        offset: ((i / count) + seed * 0.19) % 1,
        y: h * (0.08 + (i % 3) * 0.14),
        speed: 0.065 + (i % 2) * 0.025,
        scale: dense ? 0.34 : 0.27,
      })),
    [count, h, dense, seed],
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const span = w - 0.55;
    for (let i = 0; i < cloudData.length; i++) {
      const mesh = cloudRefs.current[i];
      if (!mesh) continue;
      const c = cloudData[i];
      const norm = (c.offset + t * c.speed) % 1;
      const x = -span / 2 + norm * span;
      const edgeFade = Math.sin(norm * Math.PI);
      mesh.position.set(x, c.y, -0.11);
      mesh.scale.set(c.scale * 1.7 * edgeFade, c.scale * 0.85 * edgeFade, 0.14 * edgeFade);
    }
  });

  return (
    <group>
      {cloudData.map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            cloudRefs.current[i] = el;
          }}
        >
          <sphereGeometry args={[1, 12, 10]} />
          <meshBasicMaterial
            color={isDay ? '#ffffff' : '#7385a8'}
            transparent
            opacity={dense ? 0.78 : 0.72}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
};

const ClearSkyAccents: React.FC<{ w: number; h: number; isDay: boolean; seed: number }> = ({
  w,
  h,
  isDay,
  seed,
}) => {
  const beam1Ref = useRef<THREE.Mesh>(null);
  const beam2Ref = useRef<THREE.Mesh>(null);
  const starsMatRef = useRef<THREE.PointsMaterial>(null);
  const discTex = useMemo(() => getSoftDiscTexture(), []);

  const starPositions = useMemo(() => {
    const count = 14;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = -w / 2 + 0.2 + (((i * 0.618 + seed * 0.23) % 1) * (w - 0.4));
      arr[i * 3 + 1] = -0.05 + (((i * 0.371 + seed * 0.41) % 1) * (h / 2 - 0.15));
      arr[i * 3 + 2] = 0;
    }
    return arr;
  }, [w, h, seed]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (isDay) {
      if (beam1Ref.current) {
        (beam1Ref.current.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(t * 0.9 + seed) * 0.05;
      }
      if (beam2Ref.current) {
        (beam2Ref.current.material as THREE.MeshBasicMaterial).opacity = 0.12 + Math.cos(t * 0.75 + seed) * 0.04;
      }
    } else if (starsMatRef.current) {
      starsMatRef.current.opacity = 0.68 + Math.sin(t * 2.1 + seed) * 0.22;
    }
  });

  if (isDay) {
    return (
      <group position={[0, 0, -0.09]}>
        <mesh ref={beam1Ref} position={[-w * 0.12, 0, 0]} rotation={[0, 0, -0.45]}>
          <planeGeometry args={[w * 0.28, h * 0.88]} />
          <meshBasicMaterial color="#fff7cf" transparent opacity={0.18} depthWrite={false} toneMapped={false} />
        </mesh>
        <mesh ref={beam2Ref} position={[w * 0.18, 0, 0]} rotation={[0, 0, -0.45]}>
          <planeGeometry args={[w * 0.18, h * 0.88]} />
          <meshBasicMaterial color="#fff7cf" transparent opacity={0.14} depthWrite={false} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  return (
    <points position={[0, 0, -0.1]}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[starPositions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={starsMatRef}
        map={discTex}
        color="#fff6cc"
        size={0.11}
        transparent
        opacity={0.75}
        depthWrite={false}
        toneMapped={false}
      />
    </points>
  );
};

export function getWindowWeatherCacheStats(): { count: number } {
  const extra =
    (rainDropGlassTex ? 1 : 0) + (frostGlassTex ? 1 : 0) + (softDiscTex ? 1 : 0);
  return { count: skyTextureCache.size + extra };
}

export function disposeWindowWeatherCache(): number {
  let count = 0;
  for (const tex of skyTextureCache.values()) {
    tex.dispose();
    count += 1;
  }
  skyTextureCache.clear();
  if (rainDropGlassTex) {
    rainDropGlassTex.dispose();
    rainDropGlassTex = null;
    count += 1;
  }
  if (frostGlassTex) {
    frostGlassTex.dispose();
    frostGlassTex = null;
    count += 1;
  }
  if (softDiscTex) {
    softDiscTex.dispose();
    softDiscTex = null;
    count += 1;
  }
  return count;
}

export const WindowWeather: React.FC<WindowWeatherProps> = ({
  width,
  height,
  weather,
  seed = 1,
  enableParticles = true,
}) => {
  const condition: WeatherCondition = weather?.condition ?? 'clear';
  const isDay = weather?.isDay ?? true;

  const apertureW = Math.max(0.6, width - 0.18);
  const apertureH = Math.max(0.6, height - 0.18);

  const skyTex = useMemo(() => getSkyBackdropTexture(condition, isDay), [condition, isDay]);
  const rainGlassTex = useMemo(() => getRainDropGlassTexture(), []);
  const frostTex = useMemo(() => getFrostGlassTexture(), []);

  const flashMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const rainGlassMatRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(({ clock }, delta) => {
    if (!enableParticles) return;
    const safeDelta = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();

    if (condition === 'rain' || condition === 'thunderstorm') {
      if (rainGlassMatRef.current?.map) {
        rainGlassMatRef.current.map.offset.y += safeDelta * (condition === 'thunderstorm' ? 0.34 : 0.22);
      }
    }

    if (condition === 'thunderstorm' && flashMatRef.current) {
      // Periodic gentle storm flash
      const cycle = (t + seed * 1.7) % 6.8;
      const pulse = cycle < 0.12 ? 0.65 : cycle > 0.2 && cycle < 0.32 ? 0.35 : 0;
      flashMatRef.current.opacity = pulse;
    }
  });

  return (
    <group>
      {/* Exterior Sky Backdrop */}
      <mesh position={[0, 0, -0.17]}>
        <planeGeometry args={[apertureW, apertureH]} />
        <meshBasicMaterial map={skyTex} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>

      {/* Lightning Flash Layer */}
      {enableParticles && condition === 'thunderstorm' && (
        <mesh position={[0, 0, -0.15]}>
          <planeGeometry args={[apertureW, apertureH]} />
          <meshBasicMaterial
            ref={flashMatRef}
            color="#eaf4ff"
            side={THREE.DoubleSide}
            transparent
            opacity={0}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* Weather-specific 3D Animated Layers inside the window aperture */}
      {enableParticles && (condition === 'clear' || condition === 'partly_cloudy') && (
        <ClearSkyAccents w={apertureW} h={apertureH} isDay={isDay} seed={seed} />
      )}

      {enableParticles &&
        (condition === 'partly_cloudy' || condition === 'cloudy' || condition === 'fog') && (
          <DriftingClouds
            w={apertureW}
            h={apertureH}
            isDay={isDay}
            dense={condition === 'cloudy' || condition === 'fog'}
            seed={seed}
          />
        )}

      {enableParticles && (condition === 'rain' || condition === 'thunderstorm') && (
        <RainStreaks w={apertureW} h={apertureH} intense={condition === 'thunderstorm'} seed={seed} />
      )}

      {enableParticles && condition === 'snow' && <SnowFlakes w={apertureW} h={apertureH} seed={seed} />}

      {/* Wet / Frosted / Misty Glass Surface Overlay */}
      {(condition === 'rain' || condition === 'thunderstorm') && (
        <mesh position={[0, 0, 0.036]}>
          <planeGeometry args={[apertureW, apertureH]} />
          <meshBasicMaterial
            ref={rainGlassMatRef}
            map={rainGlassTex}
            transparent
            opacity={0.72}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      )}

      {condition === 'snow' && (
        <mesh position={[0, 0, 0.036]}>
          <planeGeometry args={[apertureW, apertureH]} />
          <meshBasicMaterial map={frostTex} transparent opacity={0.85} depthWrite={false} toneMapped={false} />
        </mesh>
      )}

      {condition === 'fog' && (
        <mesh position={[0, 0, 0.036]}>
          <planeGeometry args={[apertureW, apertureH]} />
          <meshBasicMaterial color="#e6eef2" transparent opacity={0.38} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
};
