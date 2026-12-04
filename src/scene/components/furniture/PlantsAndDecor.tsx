import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PALETTE } from '../../constants/officeData';
import { getLathePotGeometry, getRoundedBoxGeometry } from '../../utils/geometry';
import { getMatteMaterial, getLampGlowMaterial } from '../../utils/materials';
import { getWallArtTexture, getClockFaceTexture } from '../../utils/textures';
import { ContactShadowPad } from './DeskAndWorkstation';

/**
 * Cozy stylized topiary tree in a woven/terracotta pot inspired by the Pokopia diorama plants.
 */
export const TopiaryTree: React.FC<{
  position: [number, number, number];
  scale?: number;
  potColor?: string;
  withFlowers?: boolean;
}> = ({ position, scale = 1, potColor = PALETTE.terracottaPot, withFlowers = false }) => {
  const canopyRef = useRef<THREE.Group>(null);
  const potGeo = useMemo(() => getLathePotGeometry(0.32, 0.24, 0.46), []);
  const potMat = useMemo(() => getMatteMaterial(potColor, 0.78, 0.03), [potColor]);
  const soilMat = useMemo(() => getMatteMaterial(PALETTE.soilBrown, 0.92, 0), []);
  const trunkMat = useMemo(() => getMatteMaterial(PALETTE.walnutWood, 0.84, 0.02), []);
  const leafLightMat = useMemo(() => getMatteMaterial(PALETTE.leafBright, 0.76, 0.02), []);
  const leafMidMat = useMemo(() => getMatteMaterial(PALETTE.leafMid, 0.78, 0.02), []);
  const flowerMat = useMemo(() => getMatteMaterial(PALETTE.flowerYellow, 0.75, 0.02), []);

  useFrame(({ clock }) => {
    if (!canopyRef.current) return;
    const t = clock.getElapsedTime();
    canopyRef.current.rotation.z = Math.sin(t * 0.9 + position[0]) * 0.022;
  });

  return (
    <group position={position} scale={scale}>
      <ContactShadowPad width={0.95} depth={0.95} />
      <mesh geometry={potGeo} material={potMat} castShadow receiveShadow />
      <mesh position={[0, 0.39, 0]} material={soilMat}>
        <cylinderGeometry args={[0.26, 0.25, 0.04, 14]} />
      </mesh>
      <mesh position={[0, 0.72, 0]} material={trunkMat} castShadow>
        <cylinderGeometry args={[0.055, 0.08, 0.68, 10]} />
      </mesh>
      <group ref={canopyRef} position={[0, 1.15, 0]}>
        <mesh position={[0, 0.05, 0]} material={leafMidMat} castShadow receiveShadow>
          <sphereGeometry args={[0.38, 16, 14]} />
        </mesh>
        <mesh position={[-0.22, -0.02, 0.14]} material={leafLightMat} castShadow>
          <sphereGeometry args={[0.24, 14, 12]} />
        </mesh>
        <mesh position={[0.22, 0.04, -0.12]} material={leafLightMat} castShadow>
          <sphereGeometry args={[0.25, 14, 12]} />
        </mesh>
        <mesh position={[0.05, 0.28, 0.08]} material={leafLightMat} castShadow>
          <sphereGeometry args={[0.22, 14, 12]} />
        </mesh>
        {withFlowers && (
          <>
            <mesh position={[0.24, 0.18, 0.22]} material={flowerMat}>
              <sphereGeometry args={[0.055, 10, 10]} />
            </mesh>
            <mesh position={[-0.18, 0.22, 0.24]} material={flowerMat}>
              <sphereGeometry args={[0.05, 10, 10]} />
            </mesh>
            <mesh position={[0.06, 0.42, 0.18]} material={flowerMat}>
              <sphereGeometry args={[0.05, 10, 10]} />
            </mesh>
          </>
        )}
      </group>
    </group>
  );
};

export const PottedLeafyPlant: React.FC<{
  position: [number, number, number];
  scale?: number;
  potColor?: string;
}> = ({ position, scale = 1, potColor = PALETTE.warmWhite }) => {
  const potGeo = useMemo(() => getLathePotGeometry(0.24, 0.18, 0.34), []);
  const potMat = useMemo(() => getMatteMaterial(potColor, 0.65, 0.05), [potColor]);
  const leafMat = useMemo(() => getMatteMaterial(PALETTE.leafMid, 0.76, 0.02), []);
  const leafBrightMat = useMemo(() => getMatteMaterial(PALETTE.leafBright, 0.74, 0.02), []);

  const blades: [number, number, number, number][] = [
    [0, 0.48, 0.35, 0],
    [1.1, 0.44, 0.42, 0.15],
    [2.2, 0.5, 0.38, -0.1],
    [3.3, 0.46, 0.45, 0.1],
    [4.4, 0.42, 0.36, 0],
    [5.4, 0.52, 0.32, -0.1],
  ];

  return (
    <group position={position} scale={scale}>
      <ContactShadowPad width={0.75} depth={0.75} />
      <mesh geometry={potGeo} material={potMat} castShadow receiveShadow />
      {blades.map(([rotY, h, tilt, offset], i) => (
        <group key={i} rotation={[0, rotY, 0]} position={[0, 0.3, 0]}>
          <mesh
            position={[0, h * 0.5, 0.1 + offset * 0.1]}
            rotation={[tilt, 0, 0]}
            scale={[0.85, 1.5, 0.24]}
            material={i % 2 === 0 ? leafMat : leafBrightMat}
            castShadow
          >
            <sphereGeometry args={[0.16, 12, 10]} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/**
 * Woven hanging globe pendant lamp inspired by the Pokopia reference screenshot.
 */
export const WovenPendantLamp: React.FC<{
  position: [number, number, number];
  cordLength?: number;
  cageColor?: string;
}> = ({ position, cordLength = 1.1, cageColor = PALETTE.gentleOrange }) => {
  const cordMat = useMemo(() => getMatteMaterial(PALETTE.wickerTan, 0.85, 0.02), []);
  const cageMat = useMemo(() => getMatteMaterial(cageColor, 0.65, 0.08), [cageColor]);
  const bulbMat = useMemo(() => getLampGlowMaterial('#fff0ba', 1.2), []);

  return (
    <group position={position}>
      <mesh position={[0, -cordLength / 2, 0]} material={cordMat}>
        <cylinderGeometry args={[0.022, 0.022, cordLength, 8]} />
      </mesh>
      <group position={[0, -cordLength - 0.18, 0]}>
        <mesh material={bulbMat}>
          <sphereGeometry args={[0.14, 14, 14]} />
        </mesh>
        <mesh material={cageMat} rotation={[0.4, 0, 0]}>
          <torusGeometry args={[0.21, 0.018, 8, 20]} />
        </mesh>
        <mesh material={cageMat} rotation={[0.4, Math.PI / 2, 0]}>
          <torusGeometry args={[0.21, 0.018, 8, 20]} />
        </mesh>
        <mesh material={cageMat} rotation={[Math.PI / 2, 0, 0]} position={[0, -0.04, 0]}>
          <torusGeometry args={[0.19, 0.016, 8, 20]} />
        </mesh>
      </group>
    </group>
  );
};

export const WallSconce: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  const backGeo = useMemo(() => getRoundedBoxGeometry(0.28, 0.36, 0.08, 0.04, 0.012), []);
  const shadeGeo = useMemo(() => getRoundedBoxGeometry(0.24, 0.28, 0.14, 0.06, 0.02), []);

  const backMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.72, 0.05), []);
  const glowMat = useMemo(() => getLampGlowMaterial('#fff1c7', 1.05), []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={backGeo} material={backMat} />
      <mesh geometry={shadeGeo} material={glowMat} position={[0, 0.04, 0.06]} />
    </group>
  );
};

export const WallClock: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  const minuteRef = useRef<THREE.Group>(null);
  const hourRef = useRef<THREE.Group>(null);

  const woodMat = useMemo(() => getMatteMaterial(PALETTE.terracottaPot, 0.7, 0.04), []);
  const handMat = useMemo(() => getMatteMaterial(PALETTE.matteCharcoal, 0.5, 0.2), []);
  const faceMat = useMemo(() => {
    const tex = getClockFaceTexture();
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.02 });
  }, []);

  useFrame(() => {
    const now = new Date();
    const secs = now.getSeconds();
    const mins = now.getMinutes() + secs / 60;
    const hrs = (now.getHours() % 12) + mins / 60;
    if (minuteRef.current) {
      minuteRef.current.rotation.z = -(mins / 60) * Math.PI * 2;
    }
    if (hourRef.current) {
      hourRef.current.rotation.z = -(hrs / 12) * Math.PI * 2;
    }
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} material={woodMat} castShadow>
        <cylinderGeometry args={[0.38, 0.4, 0.1, 24]} />
      </mesh>
      <mesh position={[0, 0, 0.055]} material={faceMat}>
        <circleGeometry args={[0.32, 24]} />
      </mesh>
      <group ref={hourRef} position={[0, 0, 0.064]}>
        <mesh position={[0, 0.075, 0]} material={handMat}>
          <boxGeometry args={[0.024, 0.15, 0.012]} />
        </mesh>
      </group>
      <group ref={minuteRef} position={[0, 0, 0.07]}>
        <mesh position={[0, 0.105, 0]} material={handMat}>
          <boxGeometry args={[0.018, 0.21, 0.012]} />
        </mesh>
      </group>
    </group>
  );
};

export const FramedWallArt: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  variant: 'botanical' | 'hills' | 'abstract';
  scale?: number;
}> = ({ position, rotationY = 0, variant, scale = 1 }) => {
  const frameGeo = useMemo(() => getRoundedBoxGeometry(1.18, 0.92, 0.07, 0.04, 0.015), []);
  const frameMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.72, 0.04), []);
  const artMat = useMemo(() => {
    const tex = getWallArtTexture(variant);
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.02 });
  }, [variant]);

  return (
    <group position={position} rotation={[0, rotationY, 0]} scale={scale}>
      <mesh geometry={frameGeo} material={frameMat} castShadow />
      <mesh position={[0, 0.46, 0.038]} material={artMat}>
        <planeGeometry args={[1.02, 0.76]} />
      </mesh>
    </group>
  );
};

export const FloorLamp: React.FC<{
  position: [number, number, number];
}> = ({ position }) => {
  const baseMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.7, 0.06), []);
  const shadeMat = useMemo(() => getLampGlowMaterial('#fff0c4', 0.95), []);

  return (
    <group position={position}>
      <ContactShadowPad width={0.7} depth={0.7} />
      <mesh position={[0, 0.03, 0]} material={baseMat} castShadow>
        <cylinderGeometry args={[0.2, 0.22, 0.06, 18]} />
      </mesh>
      <mesh position={[0, 0.92, 0]} material={baseMat} castShadow>
        <cylinderGeometry args={[0.032, 0.04, 1.78, 10]} />
      </mesh>
      <mesh position={[0, 1.85, 0]} material={shadeMat} castShadow>
        <cylinderGeometry args={[0.22, 0.3, 0.34, 18]} />
      </mesh>
    </group>
  );
};

export const KitchenetteCounter: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  const width = 3.2;
  const depth = 0.86;
  const height = 0.9;

  const baseGeo = useMemo(() => getRoundedBoxGeometry(width, height - 0.08, depth, 0.07, 0.02), []);
  const topGeo = useMemo(() => getRoundedBoxGeometry(width + 0.08, 0.09, depth + 0.08, 0.07, 0.02), []);
  const sinkGeo = useMemo(() => getRoundedBoxGeometry(0.68, 0.04, 0.48, 0.06, 0.01), []);
  const coffeeBodyGeo = useMemo(() => getRoundedBoxGeometry(0.42, 0.44, 0.36, 0.06, 0.015), []);
  const coffeeTopGeo = useMemo(() => getRoundedBoxGeometry(0.44, 0.08, 0.38, 0.05, 0.012), []);

  const cabMat = useMemo(() => getMatteMaterial(PALETTE.sageGreen, 0.78, 0.03), []);
  const topMat = useMemo(() => getMatteMaterial(PALETTE.lightWood, 0.66, 0.04), []);
  const sinkMat = useMemo(() => getMatteMaterial(PALETTE.ceramicWhite, 0.38, 0.1), []);
  const brassMat = useMemo(() => getMatteMaterial(PALETTE.brushedBrass, 0.3, 0.6), []);
  const machineMat = useMemo(() => getMatteMaterial(PALETTE.terracottaPot, 0.48, 0.18), []);
  const chromeMat = useMemo(() => getMatteMaterial('#d8dede', 0.25, 0.75), []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ContactShadowPad width={width + 0.4} depth={depth + 0.4} />
      <mesh geometry={baseGeo} material={cabMat} castShadow receiveShadow />
      <mesh geometry={topGeo} material={topMat} position={[0, height - 0.09, 0]} castShadow receiveShadow />

      {/* Cabinet door accents */}
      {[-1.05, -0.35, 0.35, 1.05].map((dx, i) => (
        <mesh
          key={i}
          position={[dx, 0.42, depth / 2 + 0.005]}
          material={getMatteMaterial(PALETTE.warmWhite, 0.76, 0.03)}
        >
          <boxGeometry args={[0.56, 0.66, 0.02]} />
        </mesh>
      ))}

      {/* Inset sink & curved brass faucet */}
      <mesh geometry={sinkGeo} material={sinkMat} position={[-0.86, height - 0.01, 0.02]} />
      <mesh position={[-0.86, height + 0.14, -0.2]} material={brassMat} castShadow>
        <cylinderGeometry args={[0.022, 0.026, 0.28, 10]} />
      </mesh>
      <mesh position={[-0.86, height + 0.27, -0.11]} rotation={[0, Math.PI / 2, 0]} material={brassMat} castShadow>
        <torusGeometry args={[0.09, 0.02, 8, 14, Math.PI]} />
      </mesh>

      {/* Espresso Coffee Machine */}
      <group position={[0.42, height, -0.02]}>
        <mesh geometry={coffeeBodyGeo} material={machineMat} castShadow receiveShadow />
        <mesh geometry={coffeeTopGeo} material={chromeMat} position={[0, 0.4, 0]} castShadow />
        {/* Bean hopper */}
        <mesh position={[0, 0.54, -0.05]} material={getMatteMaterial(PALETTE.walnutWood, 0.5, 0.05)} castShadow>
          <cylinderGeometry args={[0.11, 0.07, 0.16, 14]} />
        </mesh>
        {/* Group head + cup on drip tray */}
        <mesh position={[0, 0.26, 0.2]} material={chromeMat} castShadow>
          <cylinderGeometry args={[0.06, 0.05, 0.08, 12]} />
        </mesh>
        <mesh position={[0, 0.07, 0.2]} material={sinkMat} castShadow>
          <cylinderGeometry args={[0.045, 0.038, 0.09, 12]} />
        </mesh>
      </group>

      {/* Pastry plate & mugs on right end */}
      <group position={[1.18, height, 0.08]}>
        <mesh position={[0, 0.015, 0]} material={sinkMat} castShadow>
          <cylinderGeometry args={[0.18, 0.14, 0.03, 18]} />
        </mesh>
        <mesh position={[-0.05, 0.06, 0]} material={getMatteMaterial(PALETTE.porchSunnyYellow, 0.78, 0)} castShadow>
          <sphereGeometry args={[0.065, 12, 10]} />
        </mesh>
        <mesh position={[0.06, 0.055, 0.04]} material={getMatteMaterial(PALETTE.gentleOrange, 0.78, 0)} castShadow>
          <sphereGeometry args={[0.055, 12, 10]} />
        </mesh>
      </group>
    </group>
  );
};
