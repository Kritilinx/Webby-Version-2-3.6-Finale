import React, { useMemo } from 'react';
import * as THREE from 'three';
import { PALETTE } from '../constants/officeData';
import { getRoundedBoxGeometry, createWallWithOpeningsGeometry } from '../utils/geometry';
import {
  getMatteMaterial,
  getWoodFloorMaterial,
  getWallPanelMaterial,
  getWindowGlassMaterial,
} from '../utils/materials';
import { WovenPendantLamp, WallSconce, WallClock, FramedWallArt } from './furniture/PlantsAndDecor';
import { LiveWeatherData } from '../../services/weatherService';
import { WindowWeather } from './WindowWeather';

const WindowUnit: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  weather: LiveWeatherData | null;
  seed?: number;
  enableParticles?: boolean;
}> = ({
  position,
  rotationY = 0,
  width = 3.2,
  height = 2.1,
  weather,
  seed = 1,
  enableParticles = true,
}) => {
  const frameOuterGeo = useMemo(() => getRoundedBoxGeometry(width, height, 0.72, 0.14, 0.03, true), [width, height]);
  const sillGeo = useMemo(() => getRoundedBoxGeometry(width + 0.24, 0.12, 0.88, 0.05, 0.02), [width]);
  const mullionVGeo = useMemo(() => getRoundedBoxGeometry(0.08, height - 0.18, 0.42, 0.02, 0.008, true), [height]);
  const mullionHGeo = useMemo(() => getRoundedBoxGeometry(width - 0.18, 0.08, 0.42, 0.02, 0.008, true), [width]);

  const frameMat = useMemo(() => getMatteMaterial(PALETTE.warmWhite, 0.65, 0.04), []);
  const sillMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.7, 0.04), []);
  const glassMat = useMemo(() => getWindowGlassMaterial(), []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Real-time local weather backdrop, particles, and glass droplets/frost */}
      <WindowWeather
        width={width}
        height={height}
        weather={weather}
        seed={seed}
        enableParticles={enableParticles}
      />
      {/* Thin tinted window glass */}
      <mesh material={glassMat}>
        <boxGeometry args={[width - 0.16, height - 0.16, 0.04]} />
      </mesh>
      {/* Window frame bars */}
      <mesh geometry={sillGeo} material={sillMat} position={[0, -height / 2 - 0.04, 0]} castShadow />
      <mesh geometry={sillGeo} material={sillMat} position={[0, height / 2 - 0.06, 0]} castShadow />
      <mesh geometry={mullionVGeo} material={frameMat} />
      <mesh geometry={mullionHGeo} material={frameMat} position={[0, 0.18, 0]} />
      {/* Side frame posts */}
      <mesh position={[-width / 2 + 0.07, 0, 0]} material={frameMat}>
        <boxGeometry args={[0.14, height, 0.74]} />
      </mesh>
      <mesh position={[width / 2 - 0.07, 0, 0]} material={frameMat}>
        <boxGeometry args={[0.14, height, 0.74]} />
      </mesh>
      {/* Subtle outer frame shadow backing */}
      <mesh geometry={frameOuterGeo} material={glassMat} visible={false} />
    </group>
  );
};

const VineGarland: React.FC<{
  position: [number, number, number];
  length?: number;
  rotationY?: number;
}> = ({ position, length = 4, rotationY = 0 }) => {
  const leafMat = useMemo(() => getMatteMaterial(PALETTE.leafBright, 0.75, 0.02), []);
  const leafDarkMat = useMemo(() => getMatteMaterial(PALETTE.leafMid, 0.78, 0.02), []);
  const flowerMat = useMemo(() => getMatteMaterial(PALETTE.flowerYellow, 0.72, 0.02), []);

  const count = Math.max(4, Math.floor(length * 2));

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {Array.from({ length: count }).map((_, i) => {
        const x = -length / 2 + (i + 0.5) * (length / count);
        const drop = (i % 3 === 1 ? -0.22 : i % 2 === 0 ? -0.1 : -0.32);
        return (
          <group key={i} position={[x, drop, (i % 2 === 0 ? 1 : -1) * 0.12]}>
            <mesh material={i % 2 === 0 ? leafMat : leafDarkMat} castShadow>
              <sphereGeometry args={[0.12, 10, 8]} />
            </mesh>
            {i % 4 === 2 && (
              <mesh position={[0.06, -0.05, 0.08]} material={flowerMat}>
                <sphereGeometry args={[0.055, 8, 8]} />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
};

export const OfficeShell: React.FC<{
  weather: LiveWeatherData | null;
  enableWeatherParticles?: boolean;
}> = ({ weather, enableWeatherParticles = true }) => {
  // Base diorama slab (expanded east wing to X = +23 -> width 37, center X = +4.5)
  const slabGeo = useMemo(() => getRoundedBoxGeometry(38.4, 0.95, 23.4, 0.45, 0.08), []);
  const slabTrimGeo = useMemo(() => getRoundedBoxGeometry(38.6, 0.24, 23.6, 0.45, 0.06), []);
  const floorMat = useMemo(() => getWoodFloorMaterial(), []);
  const slabMat = useMemo(() => getMatteMaterial(PALETTE.dioramaRim, 0.78, 0.04), []);
  const slabDarkMat = useMemo(() => getMatteMaterial(PALETTE.dioramaRimDark, 0.82, 0.04), []);
  const wallMat = useMemo(() => getWallPanelMaterial(), []);
  const apricotWallMat = useMemo(() => getMatteMaterial(PALETTE.wallApricot, 0.84, 0.02), []);
  const wallTrimMat = useMemo(() => getMatteMaterial(PALETTE.dioramaRim, 0.75, 0.04), []);
  const pergolaWoodMat = useMemo(() => getMatteMaterial(PALETTE.pergolaLimeWood, 0.76, 0.02), []);
  const pergolaBeamMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.74, 0.03), []);

  // Raised Director platform
  const directorPlatformGeo = useMemo(() => getRoundedBoxGeometry(7.9, 0.24, 7.9, 0.12, 0.025), []);
  const directorPlatformMat = useMemo(() => getMatteMaterial(PALETTE.floorOakPlatform, 0.72, 0.03), []);

  // Outer Wall Geometries (True 90-degree butt-joined walls with exact window openings)
  // North Wall spans X: [-14.32, +23.32] (len 37.64, center X = +4.50) at Z = -11.00 (thickness 0.64 -> Z: [-11.32, -10.68])
  const northWallGeo = useMemo(
    () =>
      createWallWithOpeningsGeometry(37.64, 4.6, 0.64, [
        { centerX: -9.8 - 4.5, centerY: 2.5, width: 3.56, height: 2.06 },
        { centerX: -0.8 - 4.5, centerY: 2.5, width: 4.16, height: 2.06 },
        { centerX: 6.1 - 4.5, centerY: 2.5, width: 2.16, height: 2.06 },
        { centerX: 17.1 - 4.5, centerY: 2.5, width: 2.56, height: 2.06 },
      ]),
    [],
  );
  // West Wall spans Z: [-10.68, +11.32] (len 22.00, center Z = +0.32) at X = -14.00 (thickness 0.64 -> X: [-14.32, -13.68])
  const westWallGeo = useMemo(
    () =>
      createWallWithOpeningsGeometry(22.0, 4.6, 0.64, [
        { centerX: -6.5 - 0.32, centerY: 2.5, width: 3.56, height: 2.06 },
        { centerX: 3.0 - 0.32, centerY: 2.5, width: 3.16, height: 2.06 },
      ]),
    [],
  );

  // Wall Caps flush at Y = 4.60, butt-joined at Z = -10.60
  const northCapGeo = useMemo(() => getRoundedBoxGeometry(37.8, 0.22, 0.8, 0.06, 0.02), []);
  const westCapGeo = useMemo(() => getRoundedBoxGeometry(0.8, 0.22, 22.0, 0.06, 0.02), []);

  // Low cutaway South (Z = +11.00) & East (X = +23.00) curb walls, butt-joined cleanly with zero corner overlap
  const southLowLeftGeo = useMemo(() => getRoundedBoxGeometry(9.18, 0.82, 0.64, 0.04, 0.02), []);
  const southLowRightGeo = useMemo(() => getRoundedBoxGeometry(24.42, 0.82, 0.64, 0.04, 0.02), []);
  const eastLowGeo = useMemo(() => getRoundedBoxGeometry(0.64, 0.82, 21.36, 0.04, 0.02), []);

  return (
    <group>
      {/* Diorama Foundation Slab (top at -0.02 below trim top -0.01 to avoid coplanar z-fighting) */}
      <mesh geometry={slabGeo} material={slabDarkMat} position={[4.5, -0.97, 0]} receiveShadow />
      <mesh geometry={slabTrimGeo} material={slabMat} position={[4.5, -0.25, 0]} receiveShadow />

      {/* Main Honey-Wood Floor (X: -14 .. +23, Z: -11 .. +11) */}
      <mesh position={[4.5, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={floorMat} receiveShadow>
        <planeGeometry args={[37, 22]} />
      </mesh>

      {/* Sunny Entrance Porch Step (South Reception Threshold) */}
      <group position={[-2.7, -0.18, 11.7]}>
        <mesh
          geometry={getRoundedBoxGeometry(3.2, 0.22, 1.5, 0.14, 0.04)}
          material={getMatteMaterial(PALETTE.porchSunnyYellow, 0.68, 0.04)}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={getRoundedBoxGeometry(3.5, 0.14, 1.8, 0.16, 0.04)}
          material={slabMat}
          position={[0, -0.12, 0.06]}
          receiveShadow
        />
      </group>

      {/* Director Area Raised Oak Platform + Striped Steps */}
      <group position={[-9.65, 0, -6.65]}>
        <mesh geometry={directorPlatformGeo} material={directorPlatformMat} receiveShadow castShadow />
        {/* Two cozy green-and-wood entrance steps on the east edge */}
        <mesh
          geometry={getRoundedBoxGeometry(0.45, 0.16, 2.1, 0.05, 0.02)}
          material={pergolaWoodMat}
          position={[4.12, 0, 2.2]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={getRoundedBoxGeometry(0.42, 0.09, 2.1, 0.04, 0.015)}
          material={getMatteMaterial(PALETTE.warmOak, 0.72, 0.04)}
          position={[4.5, 0, 2.2]}
          castShadow
          receiveShadow
        />
      </group>

      {/* NORTH OUTER WALL (Z = -11.0, continuous solid geometry with 4 window openings) */}
      <group position={[0, 0, -11.0]}>
        <mesh geometry={northWallGeo} material={wallMat} position={[4.5, 0, 0]} castShadow receiveShadow />
        {/* 4 Large Daylight Windows (Director, Open Workspace, Meeting Room, Content Production Room) */}
        <WindowUnit position={[-9.8, 2.5, 0]} width={3.6} height={2.1} weather={weather} seed={1.1} enableParticles={enableWeatherParticles} />
        <WindowUnit position={[-0.8, 2.5, 0]} width={4.2} height={2.1} weather={weather} seed={2.3} enableParticles={enableWeatherParticles} />
        <WindowUnit position={[6.1, 2.5, 0]} width={2.2} height={2.1} weather={weather} seed={3.7} enableParticles={enableWeatherParticles} />
        <WindowUnit position={[17.1, 2.5, 0]} width={2.6} height={2.1} weather={weather} seed={5.2} enableParticles={enableWeatherParticles} />
        {/* Flush Diorama Wall Cap */}
        <mesh geometry={northCapGeo} material={wallTrimMat} position={[4.5, 4.6, 0]} castShadow />
      </group>

      {/* WEST OUTER WALL (X = -14.0, continuous solid geometry butt-joined 90 deg to North wall) */}
      <group position={[-14.0, 0, 0]}>
        <mesh
          geometry={westWallGeo}
          material={wallMat}
          position={[0, 0, 0.32]}
          rotation={[0, -Math.PI / 2, 0]}
          castShadow
          receiveShadow
        />
        <WindowUnit position={[0, 2.5, -6.5]} rotationY={Math.PI / 2} width={3.6} height={2.1} weather={weather} seed={4.9} enableParticles={enableWeatherParticles} />
        <WindowUnit position={[0, 2.5, 3.0]} rotationY={Math.PI / 2} width={3.2} height={2.1} weather={weather} seed={6.1} enableParticles={enableWeatherParticles} />
        <mesh geometry={westCapGeo} material={wallTrimMat} position={[0, 4.6, 0.4]} castShadow />
      </group>

      {/* CUTAWAY SOUTH & EAST LOW CURB WALLS (exact 90-degree butt joints) */}
      <mesh geometry={southLowLeftGeo} material={wallTrimMat} position={[-9.09, 0, 11.0]} castShadow receiveShadow />
      <mesh geometry={southLowRightGeo} material={wallTrimMat} position={[11.11, 0, 11.0]} castShadow receiveShadow />
      <mesh geometry={eastLowGeo} material={wallTrimMat} position={[23.0, 0, 0]} castShadow receiveShadow />

      {/* Segmented Partition between Original Wing & Content Production Room (X = 14.0, 2 wide doorways) */}
      <mesh
        geometry={getRoundedBoxGeometry(0.32, 1.85, 9.18, 0.08, 0.02)}
        material={apricotWallMat}
        position={[14.0, 0, -6.09]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={getRoundedBoxGeometry(0.32, 1.35, 4.8, 0.08, 0.02)}
        material={apricotWallMat}
        position={[14.0, 0, 3.9]}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={getRoundedBoxGeometry(0.32, 0.95, 1.83, 0.08, 0.02)}
        material={apricotWallMat}
        position={[14.0, 0, 9.765]}
        castShadow
        receiveShadow
      />

      {/* INTERIOR COZY PARTITION WALLS (carefully proportioned for full architectural sightlines) */}
      {/* 1. Director East Partial Partition */}
      <mesh
        geometry={getRoundedBoxGeometry(0.36, 3.3, 3.38, 0.08, 0.02)}
        material={apricotWallMat}
        position={[-5.5, 0, -8.99]}
        castShadow
        receiveShadow
      />
      {/* Director South Partial Divider with Plant Ledge */}
      <mesh
        geometry={getRoundedBoxGeometry(5.68, 1.35, 0.36, 0.08, 0.02)}
        material={apricotWallMat}
        position={[-10.84, 0, -2.55]}
        castShadow
        receiveShadow
      />

      {/* 2. Meeting Room West Partition (flush against North wall) */}
      <group position={[5.0, 0, -6.5]}>
        <mesh
          geometry={getRoundedBoxGeometry(0.36, 3.2, 4.38, 0.08, 0.02)}
          material={apricotWallMat}
          position={[0, 0, -1.99]}
          castShadow
          receiveShadow
        />
        {/* Low glass-topped South divider for Meeting Room */}
        <mesh
          geometry={getRoundedBoxGeometry(5.2, 0.95, 0.32, 0.08, 0.02)}
          material={apricotWallMat}
          position={[2.7, 0, 3.9]}
          castShadow
          receiveShadow
        />
      </group>

      {/* 3. Reception Feature Divider Wall (North side of Reception, Z = +3.8) */}
      <group position={[-2.0, 0, 3.8]}>
        <mesh
          geometry={getRoundedBoxGeometry(6.2, 2.35, 0.38, 0.1, 0.025)}
          material={apricotWallMat}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={getRoundedBoxGeometry(6.36, 0.14, 0.46, 0.08, 0.02)}
          material={wallTrimMat}
          position={[0, 2.35, 0]}
          castShadow
        />
        {/* Wall Clock & Sconces facing Reception (+Z) */}
        <WallClock position={[0, 1.72, 0.22]} />
        <WallSconce position={[-2.1, 1.65, 0.22]} />
        <WallSconce position={[2.1, 1.65, 0.22]} />
      </group>

      {/* 4. Research / Creative Corner Low Planter Divider (X = -6.0) */}
      <mesh
        geometry={getRoundedBoxGeometry(0.32, 0.85, 6.4, 0.08, 0.02)}
        material={apricotWallMat}
        position={[-6.0, 0, 1.2]}
        castShadow
        receiveShadow
      />

      {/* 5. Storage / Break Room Divider (Z = +3.6, X = +6.5 to +13.4) */}
      <mesh
        geometry={getRoundedBoxGeometry(7.2, 1.85, 0.34, 0.08, 0.02)}
        material={apricotWallMat}
        position={[9.8, 0, 3.65]}
        castShadow
        receiveShadow
      />

      {/* WALL ART & SCONCES ON OUTER WALLS */}
      <FramedWallArt position={[-13.62, 2.1, -1.6]} rotationY={Math.PI / 2} variant="botanical" />
      <FramedWallArt position={[-2.9, 2.3, -10.62]} variant="hills" />
      <FramedWallArt position={[1.5, 2.3, -10.62]} variant="abstract" />
      <WallSconce position={[-13.62, 2.3, -9.4]} rotationY={Math.PI / 2} />
      <WallSconce position={[-13.62, 2.3, 6.0]} rotationY={Math.PI / 2} />

      {/* COZY OVERHEAD SLATTED PERGOLA BEAMS + HANGING LAMPS + VINES (Pokopia Signature!) */}
      <group position={[0, 4.18, -3.9]}>
        {/* Main longitudinal rails */}
        <mesh
          geometry={getRoundedBoxGeometry(9.0, 0.16, 0.2, 0.04, 0.015)}
          material={pergolaBeamMat}
          position={[-0.3, 0, -2.6]}
          castShadow
        />
        <mesh
          geometry={getRoundedBoxGeometry(9.0, 0.16, 0.2, 0.04, 0.015)}
          material={pergolaBeamMat}
          position={[-0.3, 0, 2.6]}
          castShadow
        />
        {/* Playful lime-green slatted crossbeams */}
        {[-4.2, -3.1, -2.0, -0.9, 0.2, 1.3, 2.4, 3.5].map((bx, i) => (
          <mesh
            key={i}
            geometry={getRoundedBoxGeometry(0.42, 0.12, 5.8, 0.04, 0.015)}
            material={pergolaWoodMat}
            position={[bx, 0.14, 0]}
            castShadow
          />
        ))}
        {/* Trailing ivy garlands along pergola */}
        <VineGarland position={[-0.3, -0.05, 2.65]} length={7.4} />
        <VineGarland position={[-0.3, -0.05, -2.65]} length={6.4} />
        {/* Warm woven pendant lamps */}
        <WovenPendantLamp position={[-2.2, 0.05, 0.2]} cordLength={0.9} cageColor={PALETTE.gentleOrange} />
        <WovenPendantLamp position={[1.7, 0.05, -0.2]} cordLength={0.9} cageColor={PALETTE.porchSunnyYellow} />
      </group>

      {/* Secondary Break Room Pergola Canopy & Hanging Lamp */}
      <group position={[8.6, 4.05, 6.2]}>
        {[-2.4, -1.3, -0.2, 0.9, 2.0].map((bx, i) => (
          <mesh
            key={i}
            geometry={getRoundedBoxGeometry(0.4, 0.11, 3.8, 0.04, 0.015)}
            material={pergolaWoodMat}
            position={[bx, 0.12, 0]}
            castShadow
          />
        ))}
        <VineGarland position={[0, -0.04, 1.85]} length={4.8} />
        <WovenPendantLamp position={[-1.4, 0.04, 0.8]} cordLength={0.95} cageColor={PALETTE.sageGreen} />
      </group>
    </group>
  );
};
