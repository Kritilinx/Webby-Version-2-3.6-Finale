import React, { useMemo } from 'react';
import * as THREE from 'three';
import { PALETTE } from '../../constants/officeData';
import { getRoundedBoxGeometry, getOvalDiscGeometry } from '../../utils/geometry';
import { getMatteMaterial } from '../../utils/materials';
import { getScreenTexture } from '../../utils/textures';
import { ContactShadowPad, MiniSucculent } from './DeskAndWorkstation';

export const Bookshelf: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  woodColor?: string;
}> = ({ position, rotationY = 0, width = 1.65, height = 2.25, woodColor = PALETTE.warmOak }) => {
  const depth = 0.44;
  const sideGeo = useMemo(() => getRoundedBoxGeometry(0.08, height, depth, 0.025, 0.012), [height]);
  const topGeo = useMemo(() => getRoundedBoxGeometry(width, 0.08, depth + 0.04, 0.03, 0.012), [width]);
  const shelfGeo = useMemo(() => getRoundedBoxGeometry(width - 0.1, 0.055, depth - 0.04, 0.015, 0.008), [width]);
  const backGeo = useMemo(() => getRoundedBoxGeometry(width - 0.06, height - 0.08, 0.04, 0.015, 0.008), [width, height]);
  const basketGeo = useMemo(() => getRoundedBoxGeometry(0.38, 0.24, 0.32, 0.05, 0.015), []);

  const woodMat = useMemo(() => getMatteMaterial(woodColor, 0.74, 0.04), [woodColor]);
  const backMat = useMemo(() => getMatteMaterial(PALETTE.wallWarmCream, 0.85, 0.02), []);
  const basketMat = useMemo(() => getMatteMaterial(PALETTE.wickerTan, 0.84, 0.02), []);

  const bookColors = [
    PALETTE.softBlue,
    PALETTE.mutedGreen,
    PALETTE.gentleOrange,
    PALETTE.porchSunnyYellow,
    PALETTE.terracottaPot,
    PALETTE.warmWhite,
  ];
  const shelfHeights = [0.22, 0.78, 1.34, 1.84];

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ContactShadowPad width={width + 0.3} depth={depth + 0.35} />
      <mesh geometry={backGeo} material={backMat} position={[0, 0.04, -depth / 2 + 0.03]} receiveShadow />
      <mesh geometry={sideGeo} material={woodMat} position={[-width / 2 + 0.04, 0, 0]} castShadow receiveShadow />
      <mesh geometry={sideGeo} material={woodMat} position={[width / 2 - 0.04, 0, 0]} castShadow receiveShadow />
      <mesh geometry={topGeo} material={woodMat} position={[0, height - 0.08, 0]} castShadow receiveShadow />

      {shelfHeights.map((sy, idx) => (
        <group key={idx} position={[0, sy, 0]}>
          <mesh geometry={shelfGeo} material={woodMat} castShadow receiveShadow />
          {/* Books & decor on shelf */}
          {idx === 0 ? (
            <>
              <mesh geometry={basketGeo} material={basketMat} position={[-0.36, 0.05, 0.02]} castShadow />
              <mesh geometry={basketGeo} material={basketMat} position={[0.36, 0.05, 0.02]} castShadow />
            </>
          ) : (
            <group position={[-width / 2 + 0.22, 0.05, 0]}>
              {[0, 1, 2, 3, 4, 5].map((b) => {
                const bh = 0.24 + ((b + idx) % 3) * 0.05;
                const bw = 0.065 + (b % 2) * 0.02;
                const mat = getMatteMaterial(bookColors[(b + idx * 2) % bookColors.length], 0.8, 0.02);
                return (
                  <mesh key={b} position={[b * 0.095, bh / 2, 0.02]} material={mat} castShadow>
                    <boxGeometry args={[bw, bh, 0.24]} />
                  </mesh>
                );
              })}
              {/* Small decor object on right side of shelf */}
              {idx === 2 && <MiniSucculent position={[0.92, 0, 0.02]} potColor={PALETTE.warmWhite} />}
              {idx === 3 && (
                <mesh position={[0.88, 0.11, 0.02]} material={getMatteMaterial(PALETTE.brushedBrass, 0.4, 0.45)} castShadow>
                  <sphereGeometry args={[0.09, 14, 14]} />
                </mesh>
              )}
            </group>
          )}
        </group>
      ))}
    </group>
  );
};

export const StorageCabinet: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  height?: number;
  depth?: number;
  bodyColor?: string;
  topColor?: string;
}> = ({
  position,
  rotationY = 0,
  width = 1.5,
  height = 0.92,
  depth = 0.56,
  bodyColor = PALETTE.warmWhite,
  topColor = PALETTE.lightWood,
}) => {
  const bodyGeo = useMemo(() => getRoundedBoxGeometry(width, height - 0.06, depth, 0.06, 0.02), [width, height, depth]);
  const topGeo = useMemo(() => getRoundedBoxGeometry(width + 0.06, 0.07, depth + 0.06, 0.06, 0.02), [width, depth]);
  const doorGeo = useMemo(
    () => getRoundedBoxGeometry((width - 0.16) / 2, height - 0.22, 0.04, 0.04, 0.01),
    [width, height],
  );

  const bodyMat = useMemo(() => getMatteMaterial(bodyColor, 0.74, 0.04), [bodyColor]);
  const topMat = useMemo(() => getMatteMaterial(topColor, 0.68, 0.04), [topColor]);
  const doorMat = useMemo(() => getMatteMaterial(PALETTE.softBeige, 0.78, 0.03), []);
  const handleMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.6, 0.1), []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ContactShadowPad width={width + 0.3} depth={depth + 0.3} />
      <mesh geometry={bodyGeo} material={bodyMat} castShadow receiveShadow />
      <mesh geometry={topGeo} material={topMat} position={[0, height - 0.07, 0]} castShadow receiveShadow />
      {/* Two rounded doors facing +Z */}
      <mesh geometry={doorGeo} material={doorMat} position={[-(width - 0.12) / 4, 0.08, depth / 2 - 0.01]} castShadow />
      <mesh geometry={doorGeo} material={doorMat} position={[(width - 0.12) / 4, 0.08, depth / 2 - 0.01]} castShadow />
      {/* Handles */}
      <mesh position={[-0.08, height * 0.54, depth / 2 + 0.025]} material={handleMat}>
        <capsuleGeometry args={[0.015, 0.08, 4, 8]} />
      </mesh>
      <mesh position={[0.08, height * 0.54, depth / 2 + 0.025]} material={handleMat}>
        <capsuleGeometry args={[0.015, 0.08, 4, 8]} />
      </mesh>
    </group>
  );
};

export const SupplyShelfUnit: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  width?: number;
}> = ({ position, rotationY = 0, width = 1.9 }) => {
  const height = 2.05;
  const depth = 0.54;
  const postMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.7, 0.05), []);
  const shelfGeo = useMemo(() => getRoundedBoxGeometry(width, 0.06, depth, 0.04, 0.012), [width]);
  const shelfMat = useMemo(() => getMatteMaterial(PALETTE.lightWood, 0.72, 0.03), []);
  const boxGeo = useMemo(() => getRoundedBoxGeometry(0.42, 0.28, 0.38, 0.04, 0.012), []);
  const lidGeo = useMemo(() => getRoundedBoxGeometry(0.45, 0.05, 0.41, 0.04, 0.01), []);
  const paperGeo = useMemo(() => getRoundedBoxGeometry(0.32, 0.08, 0.24, 0.015, 0.005), []);

  const boxColors = [PALETTE.softBlue, PALETTE.sageGreen, PALETTE.apricotCushion, PALETTE.softBeige];

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ContactShadowPad width={width + 0.35} depth={depth + 0.35} />
      {/* 4 vertical corner posts */}
      {[
        [-width / 2 + 0.06, -depth / 2 + 0.06],
        [width / 2 - 0.06, -depth / 2 + 0.06],
        [-width / 2 + 0.06, depth / 2 - 0.06],
        [width / 2 - 0.06, depth / 2 - 0.06],
      ].map(([px, pz], i) => (
        <mesh key={i} position={[px, height / 2, pz]} material={postMat} castShadow>
          <cylinderGeometry args={[0.035, 0.035, height, 10]} />
        </mesh>
      ))}

      {[0.18, 0.78, 1.38, 1.94].map((sy, idx) => (
        <group key={idx} position={[0, sy, 0]}>
          <mesh geometry={shelfGeo} material={shelfMat} castShadow receiveShadow />
          {idx < 2 && (
            <>
              {[-0.54, 0, 0.54].map((bx, bi) => {
                const c = boxColors[(idx * 3 + bi) % boxColors.length];
                return (
                  <group key={bi} position={[bx, 0.055, 0]}>
                    <mesh geometry={boxGeo} material={getMatteMaterial(c, 0.82, 0.02)} castShadow />
                    <mesh
                      geometry={lidGeo}
                      material={getMatteMaterial(PALETTE.warmWhite, 0.78, 0.02)}
                      position={[0, 0.25, 0]}
                      castShadow
                    />
                  </group>
                );
              })}
            </>
          )}
          {idx === 2 && (
            <>
              {/* Reams of office paper & binders */}
              <mesh geometry={paperGeo} material={getMatteMaterial(PALETTE.warmWhite, 0.85, 0)} position={[-0.55, 0.06, 0]} castShadow />
              <mesh geometry={paperGeo} material={getMatteMaterial(PALETTE.warmWhite, 0.85, 0)} position={[-0.55, 0.145, 0]} castShadow />
              <mesh geometry={paperGeo} material={getMatteMaterial(PALETTE.skyBlue, 0.8, 0.02)} position={[-0.55, 0.23, 0]} castShadow />
              <mesh geometry={boxGeo} material={getMatteMaterial(PALETTE.gentleOrange, 0.8, 0.02)} position={[0.45, 0.055, 0]} castShadow />
            </>
          )}
        </group>
      ))}
    </group>
  );
};

export const RollingSupplyCart: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  const trayGeo = useMemo(() => getRoundedBoxGeometry(0.95, 0.06, 0.58, 0.06, 0.015), []);
  const boxGeo = useMemo(() => getRoundedBoxGeometry(0.38, 0.24, 0.34, 0.03, 0.01), []);
  const frameMat = useMemo(() => getMatteMaterial(PALETTE.softBlue, 0.65, 0.08), []);
  const wheelMat = useMemo(() => getMatteMaterial(PALETTE.matteCharcoal, 0.65, 0.1), []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ContactShadowPad width={1.2} depth={0.85} />
      {[
        [-0.38, -0.22],
        [0.38, -0.22],
        [-0.38, 0.22],
        [0.38, 0.22],
      ].map(([wx, wz], i) => (
        <group key={i} position={[wx, 0, wz]}>
          <mesh position={[0, 0.04, 0]} material={wheelMat} castShadow>
            <sphereGeometry args={[0.04, 10, 10]} />
          </mesh>
          <mesh position={[0, 0.44, 0]} material={frameMat} castShadow>
            <cylinderGeometry args={[0.022, 0.022, 0.78, 8]} />
          </mesh>
        </group>
      ))}
      <mesh geometry={trayGeo} material={frameMat} position={[0, 0.18, 0]} castShadow receiveShadow />
      <mesh geometry={trayGeo} material={frameMat} position={[0, 0.52, 0]} castShadow receiveShadow />
      <mesh geometry={trayGeo} material={frameMat} position={[0, 0.82, 0]} castShadow receiveShadow />
      {/* Cart boxes */}
      <mesh geometry={boxGeo} material={getMatteMaterial(PALETTE.apricotCushion, 0.8, 0.02)} position={[-0.2, 0.87, 0]} castShadow />
      <mesh geometry={boxGeo} material={getMatteMaterial(PALETTE.sageGreen, 0.8, 0.02)} position={[0.22, 0.57, 0]} castShadow />
    </group>
  );
};

export const MeetingTable: React.FC<{
  position: [number, number, number];
}> = ({ position }) => {
  const topGeo = useMemo(() => getOvalDiscGeometry(4.1, 0.09, 2.15, 0.03), []);
  const topMat = useMemo(() => getMatteMaterial(PALETTE.lightWood, 0.68, 0.04), []);
  const legMat = useMemo(() => getMatteMaterial(PALETTE.warmWhite, 0.58, 0.1), []);

  return (
    <group position={position}>
      <ContactShadowPad width={4.4} depth={2.5} />
      {/* Twin rounded pedestal legs */}
      {[-1.15, 1.15].map((lx, i) => (
        <mesh key={i} position={[lx, 0.36, 0]} material={legMat} castShadow receiveShadow>
          <cylinderGeometry args={[0.16, 0.24, 0.7, 18]} />
        </mesh>
      ))}
      <mesh geometry={topGeo} material={topMat} position={[0, 0.7, 0]} castShadow receiveShadow />
      {/* Tabletop centerpiece plant & laptop */}
      <MiniSucculent position={[0, 0.79, 0]} potColor={PALETTE.sageGreen} />
      <mesh position={[-1.05, 0.8, 0.35]} rotation={[0, 0.3, 0]} material={getMatteMaterial(PALETTE.warmWhite, 0.55, 0.1)} castShadow>
        <boxGeometry args={[0.38, 0.025, 0.26]} />
      </mesh>
    </group>
  );
};

export const PresentationDisplay: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  const frameGeo = useMemo(() => getRoundedBoxGeometry(2.6, 1.5, 0.09, 0.07, 0.02), []);
  const frameMat = useMemo(() => getMatteMaterial(PALETTE.matteCharcoal, 0.58, 0.12), []);
  const screenMat = useMemo(() => {
    const tex = getScreenTexture('presentation');
    return new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.38,
      roughness: 0.25,
      metalness: 0.02,
    });
  }, []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={frameGeo} material={frameMat} castShadow />
      <mesh position={[0, 0.75, 0.048]} material={screenMat}>
        <planeGeometry args={[2.38, 1.3]} />
      </mesh>
    </group>
  );
};

export const Whiteboard: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  hasUnreadReports?: boolean;
  onClick?: () => void;
  onHoverChange?: (hovered: boolean) => void;
}> = ({ position, rotationY = 0, hasUnreadReports = false, onClick, onHoverChange }) => {
  const frameGeo = useMemo(() => getRoundedBoxGeometry(2.2, 1.25, 0.07, 0.05, 0.015), []);
  const trayGeo = useMemo(() => getRoundedBoxGeometry(1.1, 0.05, 0.12, 0.02, 0.008), []);

  const frameMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.7, 0.04), []);
  const boardMat = useMemo(() => getMatteMaterial('#fdfbf7', 0.45, 0.02), []);
  const reportPinMat = useMemo(() => getMatteMaterial('#c87653', 0.55, 0.05), []);

  const notes: [number, number, string][] = [
    [-0.68, 0.78, '#f5d261'],
    [-0.36, 0.82, '#f2b88c'],
    [-0.02, 0.76, '#9cc29b'],
    [0.34, 0.8, '#a8cbe0'],
    [-0.52, 0.48, '#f0a6b3'],
    [0.18, 0.46, '#f5d261'],
  ];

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
      <mesh geometry={frameGeo} material={frameMat} castShadow />
      <mesh position={[0, 0.625, 0.038]} material={boardMat}>
        <planeGeometry args={[2.02, 1.08]} />
      </mesh>
      <mesh geometry={trayGeo} material={frameMat} position={[0, 0.02, 0.06]} castShadow />
      {notes.map(([nx, ny, c], i) => (
        <mesh
          key={i}
          position={[nx, ny, 0.043]}
          rotation={[0, 0, (i % 2 === 0 ? 1 : -1) * 0.06]}
          material={getMatteMaterial(c, 0.85, 0)}
        >
          <boxGeometry args={[0.2, 0.2, 0.01]} />
        </mesh>
      ))}
      {hasUnreadReports && (
        <mesh position={[0.84, 1.02, 0.055]} material={reportPinMat} castShadow>
          <sphereGeometry args={[0.075, 14, 14]} />
        </mesh>
      )}
    </group>
  );
};

export const WallMoodboard: React.FC<{
  position: [number, number, number];
  rotationY?: number;
}> = ({ position, rotationY = 0 }) => {
  const frameGeo = useMemo(() => getRoundedBoxGeometry(2.1, 1.25, 0.07, 0.05, 0.015), []);
  const frameMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.72, 0.04), []);
  const corkMat = useMemo(() => getMatteMaterial('#d8b891', 0.9, 0), []);

  const cards: [number, number, number, number, string, number][] = [
    [-0.58, 0.76, 0.46, 0.34, PALETTE.skyBlue, -0.05],
    [0.02, 0.8, 0.48, 0.36, PALETTE.apricotCushion, 0.04],
    [0.58, 0.74, 0.42, 0.32, PALETTE.sageGreen, -0.04],
    [-0.36, 0.38, 0.5, 0.3, PALETTE.warmWhite, 0.03],
    [0.36, 0.36, 0.44, 0.32, PALETTE.flowerPink, -0.06],
  ];

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={frameGeo} material={frameMat} castShadow />
      <mesh position={[0, 0.625, 0.038]} material={corkMat}>
        <planeGeometry args={[1.92, 1.08]} />
      </mesh>
      {cards.map(([cx, cy, cw, ch, c, rot], i) => (
        <mesh key={i} position={[cx, cy, 0.044]} rotation={[0, 0, rot]} material={getMatteMaterial(c, 0.82, 0.01)}>
          <boxGeometry args={[cw, ch, 0.012]} />
        </mesh>
      ))}
    </group>
  );
};
