import React, { useMemo } from 'react';
import * as THREE from 'three';
import { PALETTE } from '../../constants/officeData';
import { getRoundedBoxGeometry, getCurvedDeskGeometry, getLathePotGeometry } from '../../utils/geometry';
import { getMatteMaterial, getLampGlowMaterial, getContactShadowMaterial } from '../../utils/materials';
import { getScreenTexture } from '../../utils/textures';

export const ContactShadowPad: React.FC<{
  width: number;
  depth: number;
  y?: number;
  opacity?: number;
}> = ({ width, depth, y = 0.012, opacity = 0.65 }) => {
  const mat = useMemo(() => getContactShadowMaterial(opacity), [opacity]);
  return (
    <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mat} renderOrder={1}>
      <planeGeometry args={[width, depth]} />
    </mesh>
  );
};

export const StylizedMonitor: React.FC<{
  position?: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  variant?: 'workspace' | 'executive' | 'creative' | 'research' | 'reception';
  frameColor?: string;
}> = ({
  position = [0, 0, 0],
  rotationY = 0,
  width = 0.86,
  height = 0.54,
  variant = 'workspace',
  frameColor = PALETTE.warmWhite,
}) => {
  const frameGeo = useMemo(() => getRoundedBoxGeometry(width, height, 0.06, 0.05, 0.018), [width, height]);
  const baseGeo = useMemo(() => getRoundedBoxGeometry(0.32, 0.035, 0.22, 0.04, 0.01), []);
  const neckGeo = useMemo(() => getRoundedBoxGeometry(0.08, 0.2, 0.06, 0.02, 0.01), []);

  const frameMat = useMemo(() => getMatteMaterial(frameColor, 0.62, 0.05), [frameColor]);
  const standMat = useMemo(() => getMatteMaterial(PALETTE.softSlate, 0.45, 0.35), []);
  const screenMat = useMemo(() => {
    const tex = getScreenTexture(variant);
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.36,
      roughness: 0.25,
      metalness: 0.02,
    });
  }, [variant]);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={baseGeo} material={standMat} castShadow receiveShadow />
      <mesh geometry={neckGeo} material={standMat} position={[0, 0.03, -0.02]} castShadow />
      <group position={[0, 0.16, 0.01]}>
        <mesh geometry={frameGeo} material={frameMat} castShadow receiveShadow />
        {/* Screen face (+Z) */}
        <mesh position={[0, height * 0.5, 0.032]} material={screenMat}>
          <planeGeometry args={[width - 0.08, height - 0.08]} />
        </mesh>
      </group>
    </group>
  );
};

export const MiniComputerTower: React.FC<{
  position?: [number, number, number];
  color?: string;
}> = ({ position = [0, 0, 0], color = PALETTE.warmWhite }) => {
  const bodyGeo = useMemo(() => getRoundedBoxGeometry(0.22, 0.42, 0.38, 0.045, 0.015), []);
  const trimGeo = useMemo(() => getRoundedBoxGeometry(0.18, 0.04, 0.02, 0.01, 0.005), []);
  const bodyMat = useMemo(() => getMatteMaterial(color, 0.65, 0.06), [color]);
  const trimMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.6, 0.05), []);
  const ledMat = useMemo(() => getLampGlowMaterial('#88d8a8', 0.9), []);

  return (
    <group position={position}>
      <mesh geometry={bodyGeo} material={bodyMat} castShadow receiveShadow />
      <mesh geometry={trimGeo} material={trimMat} position={[0, 0.31, 0.185]} />
      <mesh position={[0.06, 0.09, 0.192]} material={ledMat}>
        <sphereGeometry args={[0.014, 10, 10]} />
      </mesh>
    </group>
  );
};

export const KeyboardAndMouse: React.FC<{
  position?: [number, number, number];
  rotationY?: number;
}> = ({ position = [0, 0, 0], rotationY = 0 }) => {
  const padGeo = useMemo(() => getRoundedBoxGeometry(0.86, 0.014, 0.38, 0.04, 0.005), []);
  const kbGeo = useMemo(() => getRoundedBoxGeometry(0.42, 0.026, 0.15, 0.02, 0.008), []);
  const keysGeo = useMemo(() => getRoundedBoxGeometry(0.37, 0.016, 0.11, 0.01, 0.004), []);
  const mouseGeo = useMemo(() => getRoundedBoxGeometry(0.075, 0.032, 0.11, 0.03, 0.012), []);

  const padMat = useMemo(() => getMatteMaterial(PALETTE.softBeige, 0.9, 0), []);
  const kbMat = useMemo(() => getMatteMaterial(PALETTE.warmWhite, 0.65, 0.05), []);
  const keysMat = useMemo(() => getMatteMaterial(PALETTE.softBlue, 0.72, 0.04), []);
  const mouseMat = useMemo(() => getMatteMaterial(PALETTE.warmWhite, 0.6, 0.06), []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={padGeo} material={padMat} receiveShadow />
      <mesh geometry={kbGeo} material={kbMat} position={[-0.08, 0.012, 0.02]} castShadow />
      <mesh geometry={keysGeo} material={keysMat} position={[-0.08, 0.028, 0.02]} />
      <mesh geometry={mouseGeo} material={mouseMat} position={[0.25, 0.012, 0.03]} castShadow />
    </group>
  );
};

export const DeskLamp: React.FC<{
  position?: [number, number, number];
  rotationY?: number;
  shadeColor?: string;
}> = ({ position = [0, 0, 0], rotationY = 0, shadeColor = PALETTE.gentleOrange }) => {
  const baseGeo = useMemo(() => getRoundedBoxGeometry(0.18, 0.032, 0.18, 0.08, 0.01), []);
  const shadeMat = useMemo(() => getMatteMaterial(shadeColor, 0.55, 0.12), [shadeColor]);
  const stemMat = useMemo(() => getMatteMaterial(PALETTE.brushedBrass, 0.35, 0.55), []);
  const bulbMat = useMemo(() => getLampGlowMaterial('#ffe8a6', 1.1), []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={baseGeo} material={shadeMat} castShadow />
      <mesh position={[0, 0.18, -0.02]} rotation={[-0.22, 0, 0]} material={stemMat} castShadow>
        <cylinderGeometry args={[0.014, 0.016, 0.32, 10]} />
      </mesh>
      <mesh position={[0, 0.36, 0.03]} rotation={[0.45, 0, 0]} material={stemMat} castShadow>
        <cylinderGeometry args={[0.012, 0.014, 0.18, 10]} />
      </mesh>
      <group position={[0, 0.39, 0.11]} rotation={[0.35, 0, 0]}>
        <mesh material={shadeMat} castShadow>
          <coneGeometry args={[0.11, 0.13, 18, 1, false]} />
        </mesh>
        <mesh position={[0, -0.04, 0]} material={bulbMat}>
          <sphereGeometry args={[0.04, 12, 12]} />
        </mesh>
      </group>
    </group>
  );
};

export const DeskAccessories: React.FC<{
  position?: [number, number, number];
  mugColor?: string;
  includeBooks?: boolean;
}> = ({ position = [0, 0, 0], mugColor = PALETTE.ceramicWhite, includeBooks = true }) => {
  const mugMat = useMemo(() => getMatteMaterial(mugColor, 0.42, 0.05), [mugColor]);
  const coffeeMat = useMemo(() => getMatteMaterial('#6e482e', 0.3, 0.05), []);
  const book1Geo = useMemo(() => getRoundedBoxGeometry(0.24, 0.038, 0.18, 0.02, 0.008), []);
  const book2Geo = useMemo(() => getRoundedBoxGeometry(0.22, 0.034, 0.16, 0.02, 0.008), []);
  const book1Mat = useMemo(() => getMatteMaterial(PALETTE.mutedGreen, 0.8, 0.02), []);
  const book2Mat = useMemo(() => getMatteMaterial(PALETTE.apricotCushion, 0.8, 0.02), []);

  return (
    <group position={position}>
      {/* Coffee mug */}
      <group position={[0, 0, 0]}>
        <mesh position={[0, 0.045, 0]} material={mugMat} castShadow>
          <cylinderGeometry args={[0.042, 0.038, 0.09, 14]} />
        </mesh>
        <mesh position={[0, 0.082, 0]} material={coffeeMat}>
          <cylinderGeometry args={[0.034, 0.034, 0.01, 12]} />
        </mesh>
        <mesh position={[0.042, 0.048, 0]} rotation={[0, 0, -Math.PI / 2]} material={mugMat}>
          <torusGeometry args={[0.022, 0.007, 8, 14, Math.PI]} />
        </mesh>
      </group>

      {/* Notebook stack */}
      {includeBooks && (
        <group position={[0.24, 0, -0.05]} rotation={[0, 0.15, 0]}>
          <mesh geometry={book1Geo} material={book1Mat} castShadow receiveShadow />
          <mesh geometry={book2Geo} material={book2Mat} position={[0.01, 0.036, 0.005]} rotation={[0, -0.18, 0]} castShadow />
        </group>
      )}
    </group>
  );
};

export const MiniSucculent: React.FC<{ position?: [number, number, number]; potColor?: string }> = ({
  position = [0, 0, 0],
  potColor = PALETTE.terracottaPot,
}) => {
  const potGeo = useMemo(() => getLathePotGeometry(0.065, 0.05, 0.11), []);
  const potMat = useMemo(() => getMatteMaterial(potColor, 0.72, 0.04), [potColor]);
  const leafMat = useMemo(() => getMatteMaterial(PALETTE.leafBright, 0.75, 0.02), []);
  const leafDarkMat = useMemo(() => getMatteMaterial(PALETTE.leafMid, 0.75, 0.02), []);

  return (
    <group position={position}>
      <mesh geometry={potGeo} material={potMat} castShadow />
      <mesh position={[0, 0.13, 0]} material={leafMat} castShadow>
        <sphereGeometry args={[0.055, 12, 10]} />
      </mesh>
      <mesh position={[-0.035, 0.115, 0.02]} material={leafDarkMat} castShadow>
        <sphereGeometry args={[0.038, 10, 10]} />
      </mesh>
      <mesh position={[0.035, 0.12, -0.02]} material={leafDarkMat} castShadow>
        <sphereGeometry args={[0.035, 10, 10]} />
      </mesh>
    </group>
  );
};

export const WorkstationDesk: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  depth?: number;
  topColor?: string;
  legColor?: string;
  screenVariant?: 'workspace' | 'executive' | 'creative' | 'research';
  dualMonitor?: boolean;
  isExecutive?: boolean;
  isCreative?: boolean;
  lampColor?: string;
}> = ({
  position,
  rotationY = 0,
  width = 2.1,
  depth = 1.05,
  topColor = PALETTE.lightWood,
  legColor = PALETTE.warmWhite,
  screenVariant = 'workspace',
  dualMonitor = false,
  isExecutive = false,
  isCreative = false,
  lampColor = PALETTE.gentleOrange,
}) => {
  const height = 0.74;
  const topThickness = 0.075;
  const topGeo = useMemo(() => getRoundedBoxGeometry(width, topThickness, depth, 0.1, 0.022), [width, depth]);
  const modestyGeo = useMemo(() => getRoundedBoxGeometry(width - 0.24, 0.42, 0.055, 0.03, 0.012), [width]);
  const drawerGeo = useMemo(() => getRoundedBoxGeometry(0.46, 0.56, depth - 0.14, 0.05, 0.015), [depth]);

  const topMat = useMemo(() => getMatteMaterial(topColor, 0.68, 0.04), [topColor]);
  const legMat = useMemo(() => getMatteMaterial(legColor, 0.62, 0.08), [legColor]);
  const accentMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.72, 0.04), []);

  const legOffsets: [number, number][] = [
    [-width / 2 + 0.16, -depth / 2 + 0.14],
    [width / 2 - 0.16, -depth / 2 + 0.14],
    [-width / 2 + 0.16, depth / 2 - 0.14],
    [width / 2 - 0.16, depth / 2 - 0.14],
  ];

  const surfaceY = height;

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ContactShadowPad width={width + 0.4} depth={depth + 0.4} />

      {/* 4 Tapered rounded legs */}
      {legOffsets.map(([lx, lz], i) => (
        <mesh key={i} position={[lx, (height - topThickness) / 2, lz]} material={legMat} castShadow receiveShadow>
          <cylinderGeometry args={[0.042, 0.032, height - topThickness, 12]} />
        </mesh>
      ))}

      {/* Executive / Standard under-desk modesty panel & drawer pedestal */}
      {isExecutive && (
        <>
          <mesh geometry={modestyGeo} material={accentMat} position={[0, 0.28, depth / 2 - 0.12]} castShadow receiveShadow />
          <mesh geometry={drawerGeo} material={legMat} position={[width / 2 - 0.34, 0.12, 0]} castShadow receiveShadow />
        </>
      )}

      {/* Desk top */}
      <mesh geometry={topGeo} material={topMat} position={[0, height - topThickness, 0]} castShadow receiveShadow />

      {/* Monitors placed at far edge (+Z) with screen (+Z local) rotated PI to face chair (-Z) */}
      {dualMonitor ? (
        <>
          <StylizedMonitor
            position={[-0.36, surfaceY, depth * 0.24]}
            rotationY={Math.PI - 0.14}
            width={0.92}
            height={0.56}
            variant={screenVariant}
          />
          <StylizedMonitor
            position={[0.52, surfaceY, depth * 0.2]}
            rotationY={Math.PI + 0.28}
            width={0.52}
            height={0.62}
            variant={screenVariant}
          />
        </>
      ) : (
        <StylizedMonitor
          position={[0, surfaceY, depth * 0.24]}
          rotationY={Math.PI}
          width={isExecutive ? 1.08 : 0.82}
          height={isExecutive ? 0.56 : 0.52}
          variant={screenVariant}
        />
      )}

      {/* Keyboard & Mouse on user side (-Z), rotated PI so mouse sits on user's right hand */}
      <KeyboardAndMouse position={[0.04, surfaceY, -depth * 0.18]} rotationY={Math.PI} />

      {/* Mini PC Tower at far corner */}
      <MiniComputerTower position={[width * 0.38, surfaceY, depth * 0.18]} />

      {/* Desk Lamp at far corner illuminating work area */}
      <DeskLamp position={[-width * 0.39, surfaceY, depth * 0.22]} rotationY={Math.PI - 0.4} shadeColor={lampColor} />

      {/* Desk Accessories within reach */}
      <DeskAccessories position={[width * 0.28, surfaceY, -depth * 0.2]} includeBooks={!isCreative} />
      <MiniSucculent position={[-width * 0.39, surfaceY, -depth * 0.22]} />

      {/* Creative equipment: drawing pen tablet & studio speakers facing user */}
      {isCreative && (
        <group position={[0, surfaceY, 0]}>
          {/* Drawing tablet on user side */}
          <mesh position={[0.42, 0.015, -depth * 0.22]} material={getMatteMaterial(PALETTE.matteCharcoal, 0.55, 0.1)} castShadow>
            <boxGeometry args={[0.38, 0.02, 0.26]} />
          </mesh>
          {/* Studio speakers facing user (-Z) */}
          <mesh position={[-0.95, 0.11, depth * 0.25]} rotation={[0, Math.PI - 0.25, 0]} material={getMatteMaterial(PALETTE.warmOak, 0.65, 0.05)} castShadow>
            <boxGeometry args={[0.16, 0.22, 0.16]} />
          </mesh>
          <mesh position={[0.92, 0.11, depth * 0.25]} rotation={[0, Math.PI + 0.25, 0]} material={getMatteMaterial(PALETTE.warmOak, 0.65, 0.05)} castShadow>
            <boxGeometry args={[0.16, 0.22, 0.16]} />
          </mesh>
        </group>
      )}
    </group>
  );
};

export const ReceptionCounter: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  onClick?: () => void;
  onHoverChange?: (hovered: boolean) => void;
}> = ({ position, rotationY = 0, onClick, onHoverChange }) => {
  const arcBaseGeo = useMemo(() => getCurvedDeskGeometry(1.85, 0.68, 0.96, Math.PI * 0.72, 0.03), []);
  const arcTopGeo = useMemo(() => getCurvedDeskGeometry(1.92, 0.78, 0.09, Math.PI * 0.74, 0.025), []);
  const innerWorkGeo = useMemo(() => getRoundedBoxGeometry(2.1, 0.07, 0.75, 0.08, 0.02), []);
  const nameplateGeo = useMemo(() => getRoundedBoxGeometry(0.42, 0.09, 0.08, 0.02, 0.008), []);

  const bodyMat = useMemo(() => getMatteMaterial(PALETTE.warmWhite, 0.74, 0.04), []);
  const woodMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.68, 0.04), []);
  const sageMat = useMemo(() => getMatteMaterial(PALETTE.mutedGreen, 0.76, 0.04), []);
  const brassMat = useMemo(() => getMatteMaterial(PALETTE.brushedBrass, 0.35, 0.55), []);

  return (
    <group
      position={position}
      rotation={[0, rotationY, 0]}
      onClick={(e) => {
        if (!onClick) return;
        e.stopPropagation();
        onClick();
      }}
      onPointerOver={(e) => {
        if (!onClick && !onHoverChange) return;
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
        onHoverChange?.(true);
      }}
      onPointerOut={(e) => {
        if (!onClick && !onHoverChange) return;
        e.stopPropagation();
        document.body.style.cursor = 'auto';
        onHoverChange?.(false);
      }}
    >
      <ContactShadowPad width={3.6} depth={2.2} />
      {/* Curved outer counter shell facing +Z */}
      <group position={[0, 0, -0.45]} rotation={[0, -Math.PI / 2, 0]}>
        <mesh geometry={arcBaseGeo} material={bodyMat} castShadow receiveShadow />
        <mesh geometry={arcTopGeo} material={woodMat} position={[0, 0.95, 0]} castShadow receiveShadow />
      </group>
      {/* Inner work surface at standard desk height */}
      <mesh geometry={innerWorkGeo} material={woodMat} position={[0, 0.72, 0.1]} castShadow receiveShadow />
      {/* Front reception monitor facing back (-Z) toward receptionist */}
      <StylizedMonitor position={[-0.32, 0.79, 0.24]} rotationY={Math.PI} width={0.78} height={0.48} variant="reception" />
      <KeyboardAndMouse position={[-0.32, 0.79, -0.06]} rotationY={Math.PI} />
      <DeskLamp position={[0.62, 1.04, 0.78]} rotationY={-0.3} shadeColor={PALETTE.mutedGreen} />
      <MiniSucculent position={[-0.7, 1.04, 0.74]} />
      {/* Brass desk bell & welcome nameplate */}
      <mesh position={[0.22, 1.06, 0.92]} material={brassMat} castShadow>
        <sphereGeometry args={[0.045, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
      </mesh>
      <mesh geometry={nameplateGeo} material={sageMat} position={[-0.18, 1.04, 0.96]} castShadow />
    </group>
  );
};
