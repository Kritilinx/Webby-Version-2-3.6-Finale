import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { LightingMood, OFFICE_ZONES, PALETTE, ZoneId } from './constants/officeData';
import {
  GRAPHICS_QUALITY_PRESETS,
  GraphicsQuality,
  GraphicsQualityPreset,
  resolveEffectiveTargetFps,
} from './constants/graphicsSettings';
import { OfficeShell } from './components/OfficeShell';
import { OfficeZones } from './components/OfficeZones';
import { disposeOfficeSceneCaches } from './utils/resourceCleanup';
import { OfficeSimulationEngine } from '../simulation/engine/simulationEngine';
import { OfficeCharacters } from '../simulation/components/OfficeCharacters';
import { BubbleDisplayMode, CharacterSnapshot } from '../simulation/types';
import { LiveWeatherData } from '../services/weatherService';

const DEFAULT_TARGET: [number, number, number] = [4.5, 0.7, 0];
const DEFAULT_CAM_DIR = new THREE.Vector3(26, 22, 26).normalize();
const PERSPECTIVE_FOV = 36;

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/**
 * Populates scene.environment with a zero-dependency RoomEnvironment PMREM texture
 * so subtle ceramic, brass, and glass highlights read cleanly.
 */
const StudioEnvironmentRig: React.FC = () => {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.42;

    return () => {
      scene.environment = null;
      envRT.dispose();
      roomEnv.dispose();
      pmremGenerator.dispose();
    };
  }, [gl, scene]);

  return null;
};

export type OfficeCaptureFn = (width?: number, height?: number) => string | null;

const SceneCaptureBridge: React.FC<{
  onRegisterCaptureFn?: (fn: OfficeCaptureFn | null) => void;
}> = ({ onRegisterCaptureFn }) => {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    if (!onRegisterCaptureFn) return;
    const capture: OfficeCaptureFn = (targetWidth?: number, targetHeight?: number) => {
      try {
        if (
          targetWidth &&
          targetHeight &&
          targetWidth > 0 &&
          targetHeight > 0 &&
          camera instanceof THREE.PerspectiveCamera
        ) {
          const prevSize = new THREE.Vector2();
          gl.getSize(prevSize);
          const prevPixelRatio = gl.getPixelRatio();
          const prevAspect = camera.aspect;
          try {
            gl.setPixelRatio(1);
            gl.setSize(targetWidth, targetHeight, false);
            camera.aspect = targetWidth / targetHeight;
            camera.updateProjectionMatrix();
            gl.render(scene, camera);
            return gl.domElement.toDataURL('image/png');
          } finally {
            gl.setPixelRatio(prevPixelRatio);
            gl.setSize(prevSize.x, prevSize.y, false);
            camera.aspect = prevAspect;
            camera.updateProjectionMatrix();
            gl.render(scene, camera);
          }
        }
        gl.render(scene, camera);
        return gl.domElement.toDataURL('image/png');
      } catch {
        return null;
      }
    };
    onRegisterCaptureFn(capture);
    return () => onRegisterCaptureFn(null);
  }, [camera, gl, onRegisterCaptureFn, scene]);

  return null;
};

/**
 * Adaptive demand-driven frame scheduler for Desktop/Web performance & low idle GPU/RAM load.
 * Stops rendering completely (0 FPS) when window is minimized or hidden, and throttles FPS when unfocused.
 */
const DemandRenderController: React.FC<{
  preset: GraphicsQualityPreset;
  isWindowMinimized: boolean;
  isWindowFocused: boolean;
  isPaused: boolean;
  isCameraAnimatingRef: React.MutableRefObject<boolean>;
  invalidateTriggers: unknown[];
  onEffectiveFpsChange?: (fps: number) => void;
}> = ({
  preset,
  isWindowMinimized,
  isWindowFocused,
  isPaused,
  isCameraAnimatingRef,
  invalidateTriggers,
  onEffectiveFpsChange,
}) => {
  const { invalidate, gl } = useThree();
  const [isDocHidden, setIsDocHidden] = useState<boolean>(
    typeof document !== 'undefined' ? document.hidden : false,
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => {
      setIsDocHidden(document.hidden);
      if (!document.hidden) invalidate();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [invalidate]);

  useEffect(() => {
    if (!isWindowMinimized && !isDocHidden) {
      invalidate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, invalidateTriggers);

  useEffect(() => {
    let rafId = 0;
    let lastTickMs = 0;
    let lastReportedFps = -1;
    let cancelled = false;

    const tick = (now: number) => {
      if (cancelled) return;
      const targetFps = resolveEffectiveTargetFps({
        preset,
        isWindowMinimized,
        isDocumentHidden: isDocHidden,
        isWindowFocused,
        isSimulationPaused: isPaused,
        isCameraAnimating: isCameraAnimatingRef.current,
      });

      if (targetFps !== lastReportedFps) {
        lastReportedFps = targetFps;
        onEffectiveFpsChange?.(targetFps);
      }

      if (targetFps > 0) {
        const minIntervalMs = 1000 / targetFps;
        if (now - lastTickMs >= minIntervalMs) {
          lastTickMs = now;
          invalidate();
        }
        rafId = window.requestAnimationFrame(tick);
      } else {
        // When minimized or completely paused+static, stop RAF polling until state changes
        rafId = 0;
      }
    };

    const initialFps = resolveEffectiveTargetFps({
      preset,
      isWindowMinimized,
      isDocumentHidden: isDocHidden,
      isWindowFocused,
      isSimulationPaused: isPaused,
      isCameraAnimating: isCameraAnimatingRef.current,
    });
    onEffectiveFpsChange?.(initialFps);

    if (initialFps > 0) {
      invalidate();
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      cancelled = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [
    invalidate,
    isCameraAnimatingRef,
    isDocHidden,
    isPaused,
    isWindowFocused,
    isWindowMinimized,
    onEffectiveFpsChange,
    preset,
  ]);

  useEffect(() => {
    return () => {
      gl.renderLists.dispose();
      disposeOfficeSceneCaches();
    };
  }, [gl]);

  return null;
};

/**
 * Responsive Perspective camera controller with smooth damped zone/character focus,
 * full 360-degree orbit, and immediate yield on manual user interaction.
 */
const CameraRig: React.FC<{
  selectedZone: ZoneId | null;
  characterFocusTarget: { pos: [number, number, number]; trigger: number } | null;
  resetTrigger: number;
  autoOrbit?: boolean;
  autoOrbitSpeed?: number;
  pauseAutoOrbit?: boolean;
  isTransitioningRef?: React.MutableRefObject<boolean>;
}> = ({
  selectedZone,
  characterFocusTarget,
  resetTrigger,
  autoOrbit = false,
  autoOrbitSpeed = 0.35,
  pauseAutoOrbit = false,
  isTransitioningRef,
}) => {
  const { camera, size, invalidate } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const lastResetRef = useRef(resetTrigger);
  const hasMountedRef = useRef(false);
  const orbitDirScratch = useMemo(() => new THREE.Vector3(), []);

  // Compute responsive perspective distance so full 37x22 rectangular office fits any viewport
  const baseDistance = useMemo(() => {
    const aspect = Math.max(size.width / Math.max(size.height, 1), 0.45);
    const halfFovRad = THREE.MathUtils.degToRad(PERSPECTIVE_FOV / 2);
    const tanHalfV = Math.tan(halfFovRad);
    const distV = 15.5 / tanHalfV;
    const distH = 24.5 / (aspect * tanHalfV);
    return THREE.MathUtils.clamp(Math.max(distV, distH), 40, 88);
  }, [size.width, size.height]);

  const localTransitioning = useRef(true);
  const isTransitioning = isTransitioningRef ?? localTransitioning;
  const desiredTarget = useRef(new THREE.Vector3(...DEFAULT_TARGET));
  const desiredCamPos = useRef(new THREE.Vector3(...DEFAULT_TARGET).addScaledVector(DEFAULT_CAM_DIR, baseDistance));

  useEffect(() => {
    const isInitialMount = !hasMountedRef.current;
    hasMountedRef.current = true;
    const isManualReset = resetTrigger !== lastResetRef.current;
    lastResetRef.current = resetTrigger;

    // Preserve user's current 360° viewing direction during zone/character focus transitions,
    // except on initial mount or when explicitly resetting view back to the hero angle.
    const controls = controlsRef.current;
    if (!isInitialMount && !isManualReset && controls) {
      orbitDirScratch.subVectors(camera.position, controls.target);
      if (orbitDirScratch.lengthSq() > 0.01) {
        orbitDirScratch.normalize();
      } else {
        orbitDirScratch.copy(DEFAULT_CAM_DIR);
      }
    } else {
      orbitDirScratch.copy(DEFAULT_CAM_DIR);
    }

    if (characterFocusTarget) {
      const [cx, cy, cz] = characterFocusTarget.pos;
      const focusDist = THREE.MathUtils.clamp(baseDistance / 2.25, 12, 30);
      desiredTarget.current.set(cx, cy + 0.65, cz);
      desiredCamPos.current.copy(desiredTarget.current).addScaledVector(orbitDirScratch, focusDist);
      isTransitioning.current = true;
      return;
    }

    if (selectedZone) {
      const zone = OFFICE_ZONES.find((z) => z.id === selectedZone);
      if (zone) {
        const focusDist = THREE.MathUtils.clamp(baseDistance / zone.focusZoomMultiplier, 15, 52);
        desiredTarget.current.set(...zone.focusTarget);
        desiredCamPos.current.copy(desiredTarget.current).addScaledVector(orbitDirScratch, focusDist);
        isTransitioning.current = true;
        return;
      }
    }

    desiredTarget.current.set(...DEFAULT_TARGET);
    desiredCamPos.current.copy(desiredTarget.current).addScaledVector(
      isManualReset ? DEFAULT_CAM_DIR : orbitDirScratch,
      baseDistance,
    );
    isTransitioning.current = true;
  }, [selectedZone, characterFocusTarget, baseDistance, resetTrigger, camera, orbitDirScratch]);

  // Initial snap on mount so first frame is immediately well-framed
  useEffect(() => {
    camera.up.set(0, 1, 0);
    camera.position.copy(desiredCamPos.current);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = PERSPECTIVE_FOV;
      camera.updateProjectionMatrix();
    }
    if (controlsRef.current) {
      controlsRef.current.target.copy(desiredTarget.current);
      controlsRef.current.update();
    }
  }, [camera]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls || !isTransitioning.current) return;

    const dampLambda = 6.5;
    controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredTarget.current.x, dampLambda, delta);
    controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredTarget.current.y, dampLambda, delta);
    controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredTarget.current.z, dampLambda, delta);

    camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.current.x, dampLambda, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.current.y, dampLambda, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.current.z, dampLambda, delta);

    controls.update();

    const posDiff = camera.position.distanceTo(desiredCamPos.current);
    const tgtDiff = controls.target.distanceTo(desiredTarget.current);

    if (posDiff < 0.04 && tgtDiff < 0.04) {
      isTransitioning.current = false;
    }
  });

  const shouldAutoRotate = Boolean(
    autoOrbit && !pauseAutoOrbit && !selectedZone && !characterFocusTarget,
  );

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enableRotate
      enableZoom
      enablePan
      autoRotate={shouldAutoRotate}
      autoRotateSpeed={autoOrbitSpeed}
      minDistance={9}
      maxDistance={105}
      minPolarAngle={0.2}
      maxPolarAngle={Math.PI / 2.15}
      onStart={() => {
        // Cancel scripted glide immediately when user interacts
        isTransitioning.current = false;
        invalidate();
      }}
      onChange={() => {
        invalidate();
      }}
    />
  );
};

/**
 * Subtle warm floating sun motes near windows for cozy diorama atmosphere.
 */
const SunMotes: React.FC = () => {
  const pointsRef = useRef<THREE.Points>(null);

  const { positions, phases } = useMemo(() => {
    const count = 36;
    const pos = new Float32Array(count * 3);
    const ph = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = -11 + ((i * 7.3) % 22);
      pos[i * 3 + 1] = 0.8 + ((i * 1.9) % 3.2);
      pos[i * 3 + 2] = -9 + ((i * 5.7) % 18);
      ph[i] = i * 0.7;
    }
    return { positions: pos, phases: ph };
  }, []);

  useFrame(({ clock }) => {
    if (!pointsRef.current) return;
    const attr = pointsRef.current.geometry.attributes.position as THREE.BufferAttribute;
    const t = clock.getElapsedTime();
    for (let i = 0; i < phases.length; i++) {
      const baseY = 0.8 + ((i * 1.9) % 3.2);
      attr.setY(i, baseY + Math.sin(t * 0.6 + phases[i]) * 0.16);
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#fff3cf" size={0.09} transparent opacity={0.55} depthWrite={false} />
    </points>
  );
};

const LightingRig: React.FC<{
  mood: LightingMood;
  enableShadows: boolean;
  shadowMapSize: number;
  weather: LiveWeatherData | null;
}> = ({ mood, enableShadows, shadowMapSize, weather }) => {
  const isGolden = mood === 'golden';
  const isRainOrStorm = weather?.condition === 'rain' || weather?.condition === 'thunderstorm';
  const isSnow = weather?.condition === 'snow';
  const isNightOut = weather ? !weather.isDay : false;

  const sunIntensity = isRainOrStorm ? 1.32 : isNightOut ? 1.38 : isGolden ? 1.55 : 1.75;
  const sunColor = isRainOrStorm
    ? '#dde8f5'
    : isSnow
      ? '#eef5fc'
      : isNightOut
        ? '#d8e3f5'
        : isGolden
          ? '#ffd199'
          : '#fff5e2';
  const hemiSky = isRainOrStorm ? '#cad9eb' : isNightOut ? '#c7d5ec' : isGolden ? '#f7d8b5' : '#e4f0fb';
  const hemiGround = isGolden ? '#b58458' : '#c99f72';
  const lampIntensity = isGolden || isNightOut || isRainOrStorm ? 2.2 : 1.15;

  return (
    <>
      <hemisphereLight args={[hemiSky, hemiGround, isGolden ? 0.75 : 0.92]} />
      <directionalLight
        position={[-16, 24, -12]}
        intensity={sunIntensity}
        color={sunColor}
        castShadow={enableShadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={2}
        shadow-camera-far={75}
        shadow-camera-left={-28}
        shadow-camera-right={28}
        shadow-camera-top={24}
        shadow-camera-bottom={-24}
        shadow-bias={-0.0004}
        shadow-normalBias={0.025}
      />
      {/* Soft opposite fill/rim light so no corner is ever harsh or dark */}
      <directionalLight position={[22, 14, 18]} intensity={0.55} color="#e8f1fa" />

      {/* Warm indoor zone accent lights */}
      <pointLight position={[-1.4, 2.7, 6.2]} intensity={lampIntensity} distance={9} decay={1.8} color="#ffe3a8" />
      <pointLight position={[-9.5, 2.8, -6.4]} intensity={lampIntensity} distance={9} decay={1.8} color="#ffe0a3" />
      <pointLight position={[7.4, 2.8, 7.0]} intensity={lampIntensity * 1.1} distance={10} decay={1.8} color="#ffdfa0" />
      <pointLight position={[-0.3, 3.2, -3.9]} intensity={lampIntensity * 0.9} distance={10} decay={1.8} color="#ffe6b2" />
      <pointLight position={[18.5, 3.0, 0.5]} intensity={lampIntensity * 1.15} distance={14} decay={1.7} color="#ffe3ab" />
    </>
  );
};

export interface OfficeSceneProps {
  engine: OfficeSimulationEngine;
  simSpeed: number;
  isPaused: boolean;
  bubbleMode: BubbleDisplayMode;
  selectedZone: ZoneId | null;
  hoveredZone: ZoneId | null;
  selectedCharacterId: string | null;
  hoveredCharacterId: string | null;
  characterFocusTarget: { pos: [number, number, number]; trigger: number } | null;
  lightingMood: LightingMood;
  weather: LiveWeatherData | null;
  resetTrigger: number;
  whiteboardHasUnread?: boolean;
  autoOrbit?: boolean;
  autoOrbitSpeed?: number;
  pauseAutoOrbit?: boolean;
  graphicsQuality?: GraphicsQuality;
  isWindowMinimized?: boolean;
  isWindowFocused?: boolean;
  onEffectiveFpsChange?: (fps: number) => void;
  onRegisterCaptureFn?: (fn: OfficeCaptureFn | null) => void;
  onSelectZone: (id: ZoneId | null) => void;
  onHoverZone: (id: ZoneId | null) => void;
  onSelectCharacter: (id: string | null) => void;
  onHoverCharacter: (id: string | null) => void;
  onOpenWhiteboard?: () => void;
  onHoverWhiteboard?: (hovered: boolean) => void;
  onOpenNewTask?: () => void;
  onHoverReceptionDesk?: (hovered: boolean) => void;
  onSnapshotsUpdate: (snapshots: CharacterSnapshot[], clock: { time: string; period: string }) => void;
}

export const OfficeScene: React.FC<OfficeSceneProps> = ({
  engine,
  simSpeed,
  isPaused,
  bubbleMode,
  selectedZone,
  hoveredZone,
  selectedCharacterId,
  hoveredCharacterId,
  characterFocusTarget,
  lightingMood,
  weather,
  resetTrigger,
  whiteboardHasUnread = false,
  autoOrbit = false,
  autoOrbitSpeed = 0.35,
  pauseAutoOrbit = false,
  graphicsQuality = 'high',
  isWindowMinimized = false,
  isWindowFocused = true,
  onEffectiveFpsChange,
  onRegisterCaptureFn,
  onSelectZone,
  onHoverZone,
  onSelectCharacter,
  onHoverCharacter,
  onOpenWhiteboard,
  onHoverWhiteboard,
  onOpenNewTask,
  onHoverReceptionDesk,
  onSnapshotsUpdate,
}) => {
  const isSoftwareGl = useMemo(() => detectSoftwareWebGL(), []);
  const [contextLost, setContextLost] = useState(false);
  const cameraAnimatingRef = useRef(true);
  const preset = GRAPHICS_QUALITY_PRESETS[graphicsQuality] ?? GRAPHICS_QUALITY_PRESETS.medium;
  const effectiveShadows = !isSoftwareGl && preset.shadows;
  const effectiveAntialias = !isSoftwareGl && preset.antialias;
  const effectiveDpr = isSoftwareGl ? 1 : preset.dpr;

  if (contextLost) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#ebe4d3] p-6 text-center">
        <div className="max-w-md rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-[#3b332b]">3D Viewport Paused</h2>
          <p className="mt-2 text-sm text-[#6e6357]">
            The WebGL graphics context was interrupted. Reload or click below to restore the 3D office diorama.
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="mt-4 rounded-xl bg-[#5c8d6d] px-4 py-2 text-sm font-medium text-white hover:bg-[#4e7a5d] transition-colors"
          >
            Restore 3D View
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full select-none">
      <Canvas
        frameloop="demand"
        shadows={effectiveShadows}
        dpr={effectiveDpr}
        gl={{
          antialias: effectiveAntialias,
          powerPreference: graphicsQuality === 'low' ? 'low-power' : 'default',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: preset.toneMappingExposure,
        }}
        camera={{
          position: [32, 24, 32],
          fov: PERSPECTIVE_FOV,
          near: 0.5,
          far: 260,
        }}
        onPointerMissed={() => {
          onSelectZone(null);
          onSelectCharacter(null);
        }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
          const canvasEl = gl.domElement;
          canvasEl.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          canvasEl.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
      >
        <color attach="background" args={[lightingMood === 'golden' ? '#e7dcc4' : PALETTE.backdropBg]} />
        <fog attach="fog" args={[lightingMood === 'golden' ? '#e7dcc4' : PALETTE.backdropBg, 95, 210]} />

        <DemandRenderController
          preset={preset}
          isWindowMinimized={isWindowMinimized}
          isWindowFocused={isWindowFocused}
          isPaused={isPaused}
          isCameraAnimatingRef={cameraAnimatingRef}
          onEffectiveFpsChange={onEffectiveFpsChange}
          invalidateTriggers={[
            selectedZone,
            hoveredZone,
            selectedCharacterId,
            hoveredCharacterId,
            characterFocusTarget,
            lightingMood,
            weather,
            resetTrigger,
            whiteboardHasUnread,
            bubbleMode,
            simSpeed,
            graphicsQuality,
          ]}
        />
        {preset.enableEnvMap && !isSoftwareGl && <StudioEnvironmentRig />}
        <SceneCaptureBridge onRegisterCaptureFn={onRegisterCaptureFn} />
        <LightingRig
          mood={lightingMood}
          enableShadows={effectiveShadows}
          shadowMapSize={preset.shadowMapSize}
          weather={weather}
        />
        <CameraRig
          selectedZone={selectedZone}
          characterFocusTarget={characterFocusTarget}
          resetTrigger={resetTrigger}
          autoOrbit={autoOrbit}
          autoOrbitSpeed={autoOrbitSpeed}
          pauseAutoOrbit={pauseAutoOrbit}
          isTransitioningRef={cameraAnimatingRef}
        />

        {/* Soft ambient ground shadow halo under the floating diorama */}
        <mesh position={[4.5, -1.05, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow={effectiveShadows}>
          <planeGeometry args={[52, 34]} />
          <meshStandardMaterial color={lightingMood === 'golden' ? '#d9cdb3' : '#dfd7c2'} roughness={1} metalness={0} />
        </mesh>

        <OfficeShell weather={weather} enableWeatherParticles={preset.enableWeatherParticles} />
        <OfficeZones
          selectedZone={selectedZone}
          hoveredZone={hoveredZone}
          whiteboardHasUnread={whiteboardHasUnread}
          onSelectZone={(id) => {
            onSelectCharacter(null);
            onSelectZone(id);
          }}
          onHoverZone={onHoverZone}
          onOpenWhiteboard={onOpenWhiteboard}
          onHoverWhiteboard={onHoverWhiteboard}
          onOpenNewTask={onOpenNewTask}
          onHoverReceptionDesk={onHoverReceptionDesk}
        />
        <OfficeCharacters
          engine={engine}
          simSpeed={simSpeed}
          isPaused={isPaused}
          bubbleMode={bubbleMode}
          selectedCharacterId={selectedCharacterId}
          hoveredCharacterId={hoveredCharacterId}
          onSelectCharacter={(id) => {
            onSelectZone(null);
            onSelectCharacter(id);
          }}
          onHoverCharacter={onHoverCharacter}
          onSnapshotsUpdate={onSnapshotsUpdate}
        />
        {preset.enableSunMotes && <SunMotes />}
      </Canvas>
    </div>
  );
};
