import React, { useMemo } from 'react';
import { PALETTE } from '../../constants/officeData';
import { getRoundedBoxGeometry, getOvalDiscGeometry } from '../../utils/geometry';
import { getMatteMaterial } from '../../utils/materials';
import { ContactShadowPad } from './DeskAndWorkstation';

export const OfficeChair: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  cushionColor?: string;
  isExecutive?: boolean;
}> = ({ position, rotationY = 0, cushionColor = PALETTE.softBlue, isExecutive = false }) => {
  const seatGeo = useMemo(() => getRoundedBoxGeometry(0.56, 0.11, 0.54, 0.16, 0.03), []);
  const backGeo = useMemo(
    () => getRoundedBoxGeometry(isExecutive ? 0.58 : 0.5, isExecutive ? 0.68 : 0.44, 0.11, 0.15, 0.03),
    [isExecutive],
  );
  const armGeo = useMemo(() => getRoundedBoxGeometry(0.07, 0.045, 0.36, 0.02, 0.01), []);
  const legGeo = useMemo(() => getRoundedBoxGeometry(0.06, 0.045, 0.28, 0.02, 0.01), []);

  const fabricMat = useMemo(() => getMatteMaterial(cushionColor, 0.82, 0.02), [cushionColor]);
  const frameMat = useMemo(() => getMatteMaterial(PALETTE.warmWhite, 0.55, 0.15), []);
  const wheelMat = useMemo(() => getMatteMaterial(PALETTE.matteCharcoal, 0.65, 0.1), []);

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ContactShadowPad width={0.85} depth={0.85} />
      {/* 5-star caster base */}
      {[0, 1, 2, 3, 4].map((i) => {
        const angle = (i / 5) * Math.PI * 2;
        return (
          <group key={i} rotation={[0, angle, 0]}>
            <mesh geometry={legGeo} material={frameMat} position={[0, 0.055, 0.14]} castShadow />
            <mesh position={[0, 0.03, 0.26]} material={wheelMat} castShadow>
              <sphereGeometry args={[0.03, 10, 10]} />
            </mesh>
          </group>
        );
      })}
      {/* Stem */}
      <mesh position={[0, 0.24, 0]} material={frameMat} castShadow>
        <cylinderGeometry args={[0.035, 0.04, 0.34, 12]} />
      </mesh>
      {/* Seat */}
      <mesh geometry={seatGeo} material={fabricMat} position={[0, 0.4, 0.02]} castShadow receiveShadow />
      {/* Backrest */}
      <mesh
        geometry={backGeo}
        material={fabricMat}
        position={[0, 0.49, -0.22]}
        rotation={[-0.1, 0, 0]}
        castShadow
        receiveShadow
      />
      {/* Armrests */}
      {[-0.27, 0.27].map((ax, i) => (
        <group key={i} position={[ax, 0.52, 0]}>
          <mesh position={[0, 0.04, -0.02]} material={frameMat} castShadow>
            <cylinderGeometry args={[0.02, 0.02, 0.14, 8]} />
          </mesh>
          <mesh geometry={armGeo} material={fabricMat} position={[0, 0.11, 0.02]} castShadow />
        </group>
      ))}
    </group>
  );
};

export const MeetingChair: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  cushionColor?: string;
}> = ({ position, rotationY = 0, cushionColor = PALETTE.warmWhite }) => {
  const seatGeo = useMemo(() => getRoundedBoxGeometry(0.5, 0.09, 0.48, 0.14, 0.025), []);
  const backGeo = useMemo(() => getRoundedBoxGeometry(0.48, 0.4, 0.09, 0.12, 0.025), []);

  const cushionMat = useMemo(() => getMatteMaterial(cushionColor, 0.8, 0.02), [cushionColor]);
  const woodMat = useMemo(() => getMatteMaterial(PALETTE.warmOak, 0.72, 0.04), []);

  const legOffsets: [number, number][] = [
    [-0.19, -0.18],
    [0.19, -0.18],
    [-0.19, 0.18],
    [0.19, 0.18],
  ];

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ContactShadowPad width={0.75} depth={0.75} />
      {legOffsets.map(([lx, lz], idx) => (
        <mesh key={idx} position={[lx, 0.21, lz]} material={woodMat} castShadow>
          <cylinderGeometry args={[0.026, 0.02, 0.42, 10]} />
        </mesh>
      ))}
      <mesh geometry={seatGeo} material={cushionMat} position={[0, 0.4, 0]} castShadow receiveShadow />
      <mesh geometry={backGeo} material={cushionMat} position={[0, 0.48, -0.21]} rotation={[-0.1, 0, 0]} castShadow />
    </group>
  );
};

/**
 * Curved wicker/wood tub sofa inspired by the cozy Pokopia diorama sofa.
 */
export const CozySofa: React.FC<{
  position: [number, number, number];
  rotationY?: number;
  width?: number;
  frameColor?: string;
  cushionColor?: string;
  pillowColor?: string;
}> = ({
  position,
  rotationY = 0,
  width = 2.0,
  frameColor = PALETTE.wickerTan,
  cushionColor = PALETTE.warmWhite,
  pillowColor = PALETTE.apricotCushion,
}) => {
  const baseGeo = useMemo(() => getRoundedBoxGeometry(width, 0.28, 0.92, 0.22, 0.04), [width]);
  const backShellGeo = useMemo(() => getRoundedBoxGeometry(width, 0.62, 0.22, 0.18, 0.04), [width]);
  const armShellGeo = useMemo(() => getRoundedBoxGeometry(0.22, 0.48, 0.86, 0.14, 0.035), []);
  const seatCushionGeo = useMemo(() => getRoundedBoxGeometry(width - 0.36, 0.16, 0.72, 0.12, 0.035), [width]);
  const backCushionGeo = useMemo(() => getRoundedBoxGeometry((width - 0.42) / 2, 0.36, 0.18, 0.1, 0.03), [width]);
  const pillowGeo = useMemo(() => getRoundedBoxGeometry(0.28, 0.26, 0.12, 0.08, 0.025), []);

  const frameMat = useMemo(() => getMatteMaterial(frameColor, 0.78, 0.03), [frameColor]);
  const cushionMat = useMemo(() => getMatteMaterial(cushionColor, 0.88, 0.01), [cushionColor]);
  const pillowMat = useMemo(() => getMatteMaterial(pillowColor, 0.86, 0.01), [pillowColor]);
  const legMat = useMemo(() => getMatteMaterial(PALETTE.walnutWood, 0.72, 0.04), []);

  const legX = width / 2 - 0.24;

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <ContactShadowPad width={width + 0.5} depth={1.35} />
      {/* 4 short stubby wooden legs */}
      {[
        [-legX, -0.32],
        [legX, -0.32],
        [-legX, 0.32],
        [legX, 0.32],
      ].map(([lx, lz], i) => (
        <mesh key={i} position={[lx, 0.06, lz]} material={legMat} castShadow>
          <cylinderGeometry args={[0.04, 0.03, 0.12, 10]} />
        </mesh>
      ))}
      {/* Rounded tub frame */}
      <mesh geometry={baseGeo} material={frameMat} position={[0, 0.1, 0]} castShadow receiveShadow />
      <mesh geometry={backShellGeo} material={frameMat} position={[0, 0.26, -0.34]} castShadow receiveShadow />
      <mesh geometry={armShellGeo} material={frameMat} position={[-width / 2 + 0.11, 0.22, 0]} castShadow receiveShadow />
      <mesh geometry={armShellGeo} material={frameMat} position={[width / 2 - 0.11, 0.22, 0]} castShadow receiveShadow />

      {/* Plump seat & back cushions */}
      <mesh geometry={seatCushionGeo} material={cushionMat} position={[0, 0.34, 0.05]} castShadow receiveShadow />
      <mesh
        geometry={backCushionGeo}
        material={cushionMat}
        position={[-(width - 0.44) / 4, 0.47, -0.18]}
        rotation={[-0.14, 0, 0]}
        castShadow
      />
      <mesh
        geometry={backCushionGeo}
        material={cushionMat}
        position={[(width - 0.44) / 4, 0.47, -0.18]}
        rotation={[-0.14, 0, 0]}
        castShadow
      />

      {/* Accent throw pillows */}
      <mesh
        geometry={pillowGeo}
        material={pillowMat}
        position={[-width / 2 + 0.36, 0.47, 0.02]}
        rotation={[0, 0.45, -0.2]}
        castShadow
      />
      <mesh
        geometry={pillowGeo}
        material={pillowMat}
        position={[width / 2 - 0.36, 0.47, 0.02]}
        rotation={[0, -0.45, 0.2]}
        castShadow
      />
    </group>
  );
};

export const ReadingPouf: React.FC<{
  position: [number, number, number];
  color?: string;
}> = ({ position, color = PALETTE.gentleOrange }) => {
  const poufGeo = useMemo(() => getOvalDiscGeometry(0.72, 0.34, 0.72, 0.12), []);
  const mat = useMemo(() => getMatteMaterial(color, 0.88, 0.02), [color]);

  return (
    <group position={position}>
      <ContactShadowPad width={0.9} depth={0.9} />
      <mesh geometry={poufGeo} material={mat} castShadow receiveShadow />
    </group>
  );
};
