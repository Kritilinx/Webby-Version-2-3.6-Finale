import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PALETTE } from '../../scene/constants/officeData';
import { getRoundedBoxGeometry } from '../../scene/utils/geometry';
import { getMatteMaterial } from '../../scene/utils/materials';
import { ContactShadowPad } from '../../scene/components/furniture/DeskAndWorkstation';
import {
  CharacterAnimState,
  CharacterRigRefs,
  updateCharacterAnimation,
} from '../controllers/animationController';
import { OFFICE_CHAIR_ANCHOR } from '../navigation/officeNav';
import { BubbleDisplayMode, CharacterRuntime } from '../types';
import { ActivityBubble } from './ActivityBubble';

interface StylizedCharacterProps {
  runtime: CharacterRuntime;
  bubbleMode: BubbleDisplayMode;
  isSelected: boolean;
  isHovered: boolean;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

export const StylizedCharacter: React.FC<StylizedCharacterProps> = ({
  runtime,
  bubbleMode,
  isSelected,
  isHovered,
  onSelect,
  onHover,
}) => {
  const { appearance, outfit, id } = runtime.profile;

  const rootRef = useRef<THREE.Group>(null);
  const bodyPivotRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftEyeRef = useRef<THREE.Mesh>(null);
  const rightEyeRef = useRef<THREE.Mesh>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);
  const coffeePropRef = useRef<THREE.Group>(null);
  const docPropRef = useRef<THREE.Group>(null);

  const animState = useRef<CharacterAnimState>({
    sitBlend: runtime.seatDocked ? 1 : 0,
    blinkTimer: 1.5 + (id.charCodeAt(0) % 5) * 0.7,
    lastSeatAnchor: runtime.activeSeatAnchor ?? OFFICE_CHAIR_ANCHOR,
  });

  // Reusable rounded geometries
  const torsoGeo = useMemo(() => getRoundedBoxGeometry(0.36, 0.38, 0.24, 0.11, 0.04, false), []);
  const collarGeo = useMemo(() => getRoundedBoxGeometry(0.24, 0.06, 0.18, 0.05, 0.015, false), []);
  const shoeGeo = useMemo(() => getRoundedBoxGeometry(0.11, 0.08, 0.17, 0.04, 0.02, false), []);
  const docGeo = useMemo(() => getRoundedBoxGeometry(0.18, 0.022, 0.24, 0.015, 0.005, true), []);

  // Matte pastel materials
  const skinMat = useMemo(() => getMatteMaterial(appearance.skinColor, 0.82, 0.01), [appearance.skinColor]);
  const hairMat = useMemo(() => getMatteMaterial(appearance.hairColor, 0.84, 0.02), [appearance.hairColor]);
  const topMat = useMemo(() => getMatteMaterial(outfit.topColor, 0.82, 0.02), [outfit.topColor]);
  const bottomMat = useMemo(() => getMatteMaterial(outfit.bottomColor, 0.85, 0.02), [outfit.bottomColor]);
  const shoeMat = useMemo(() => getMatteMaterial(outfit.shoeColor, 0.76, 0.04), [outfit.shoeColor]);
  const eyeMat = useMemo(() => getMatteMaterial('#2d2724', 0.35, 0.05), []);
  const blushMat = useMemo(() => getMatteMaterial('#f2a29b', 0.88, 0), []);
  const collarMat = useMemo(() => getMatteMaterial(PALETTE.warmWhite, 0.82, 0.02), []);
  const brassMat = useMemo(() => getMatteMaterial(PALETTE.brushedBrass, 0.38, 0.5), []);
  const mugMat = useMemo(() => getMatteMaterial(PALETTE.ceramicWhite, 0.42, 0.05), []);
  const coffeeMat = useMemo(() => getMatteMaterial('#6e482e', 0.3, 0.05), []);
  const docMat = useMemo(() => getMatteMaterial(PALETTE.skyBlue, 0.78, 0.02), []);

  useFrame(({ clock }, delta) => {
    const refs: CharacterRigRefs = {
      root: rootRef.current,
      bodyPivot: bodyPivotRef.current,
      torso: torsoRef.current,
      head: headRef.current,
      leftEye: leftEyeRef.current,
      rightEye: rightEyeRef.current,
      leftArm: leftArmRef.current,
      rightArm: rightArmRef.current,
      leftLeg: leftLegRef.current,
      rightLeg: rightLegRef.current,
      leftKnee: leftKneeRef.current,
      rightKnee: rightKneeRef.current,
      coffeeProp: coffeePropRef.current,
      docProp: docPropRef.current,
    };
    updateCharacterAnimation(refs, animState.current, runtime, clock.getElapsedTime(), Math.min(delta, 0.05));
  });

  return (
    <group
      ref={rootRef}
      position={[runtime.x, runtime.y, runtime.z]}
      rotation={[0, runtime.yaw, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
        onHover(id);
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'auto';
        onHover(null);
      }}
    >
      <ContactShadowPad width={0.75} depth={0.75} y={0.014} opacity={0.58} />

      {(isSelected || isHovered) && (
        <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
          <ringGeometry args={[0.34, 0.44, 28]} />
          <meshBasicMaterial
            color={isSelected ? PALETTE.terracottaPot : PALETTE.mutedGreen}
            transparent
            opacity={isSelected ? 0.85 : 0.55}
            depthWrite={false}
          />
        </mesh>
      )}

      <group ref={bodyPivotRef}>
        <ActivityBubble runtime={runtime} bubbleMode={bubbleMode} />
        <group ref={leftLegRef} position={[-0.095, 0.4, 0]}>
          <mesh position={[0, -0.11, 0]} material={bottomMat} castShadow>
            <capsuleGeometry args={[0.06, 0.12, 6, 10]} />
          </mesh>
          <group ref={leftKneeRef} position={[0, -0.22, 0]}>
            <mesh position={[0, -0.07, 0]} material={bottomMat} castShadow>
              <capsuleGeometry args={[0.052, 0.06, 6, 10]} />
            </mesh>
            <mesh geometry={shoeGeo} material={shoeMat} position={[0, -0.17, 0.025]} castShadow />
          </group>
        </group>

        <group ref={rightLegRef} position={[0.095, 0.4, 0]}>
          <mesh position={[0, -0.11, 0]} material={bottomMat} castShadow>
            <capsuleGeometry args={[0.06, 0.12, 6, 10]} />
          </mesh>
          <group ref={rightKneeRef} position={[0, -0.22, 0]}>
            <mesh position={[0, -0.07, 0]} material={bottomMat} castShadow>
              <capsuleGeometry args={[0.052, 0.06, 6, 10]} />
            </mesh>
            <mesh geometry={shoeGeo} material={shoeMat} position={[0, -0.17, 0.025]} castShadow />
          </group>
        </group>

        <group ref={torsoRef} position={[0, 0.38, 0]}>
          <mesh geometry={torsoGeo} material={topMat} position={[0, 0.01, 0]} castShadow receiveShadow />
          <mesh geometry={collarGeo} material={collarMat} position={[0, 0.35, 0.02]} castShadow />

          {outfit.accessory === 'tie' && (
            <mesh position={[0, 0.22, 0.125]} material={getMatteMaterial(PALETTE.gentleOrange, 0.75, 0.02)}>
              <boxGeometry args={[0.055, 0.2, 0.02]} />
            </mesh>
          )}

          <group ref={leftArmRef} position={[-0.22, 0.31, 0]}>
            <mesh position={[0, -0.13, 0]} material={topMat} castShadow>
              <capsuleGeometry args={[0.05, 0.17, 6, 10]} />
            </mesh>
            <mesh position={[0, -0.26, 0]} material={skinMat} castShadow>
              <sphereGeometry args={[0.048, 10, 10]} />
            </mesh>
          </group>

          <group ref={rightArmRef} position={[0.22, 0.31, 0]}>
            <mesh position={[0, -0.13, 0]} material={topMat} castShadow>
              <capsuleGeometry args={[0.05, 0.17, 6, 10]} />
            </mesh>
            <mesh position={[0, -0.26, 0]} material={skinMat} castShadow>
              <sphereGeometry args={[0.048, 10, 10]} />
            </mesh>

            <group ref={coffeePropRef} position={[0, -0.28, 0.07]} visible={false}>
              <mesh material={mugMat} castShadow>
                <cylinderGeometry args={[0.042, 0.036, 0.085, 12]} />
              </mesh>
              <mesh position={[0, 0.038, 0]} material={coffeeMat}>
                <cylinderGeometry args={[0.035, 0.035, 0.01, 10]} />
              </mesh>
            </group>

            <group ref={docPropRef} position={[-0.08, -0.27, 0.1]} rotation={[0.45, 0.2, 0]} visible={false}>
              <mesh geometry={docGeo} material={docMat} castShadow />
            </group>
          </group>

          <group ref={headRef} position={[0, 0.42, 0]}>
            <mesh position={[0, 0.02, 0]} material={skinMat}>
              <cylinderGeometry args={[0.06, 0.07, 0.08, 10]} />
            </mesh>
            <mesh position={[0, 0.22, 0]} material={skinMat} castShadow receiveShadow>
              <sphereGeometry args={[0.23, 20, 18]} />
            </mesh>

            <mesh position={[-0.22, 0.21, 0]} material={skinMat} castShadow>
              <sphereGeometry args={[0.048, 10, 10]} />
            </mesh>
            <mesh position={[0.22, 0.21, 0]} material={skinMat} castShadow>
              <sphereGeometry args={[0.048, 10, 10]} />
            </mesh>

            <mesh ref={leftEyeRef} position={[-0.08, 0.23, 0.205]} material={eyeMat}>
              <sphereGeometry args={[0.026, 10, 10]} />
            </mesh>
            <mesh ref={rightEyeRef} position={[0.08, 0.23, 0.205]} material={eyeMat}>
              <sphereGeometry args={[0.026, 10, 10]} />
            </mesh>

            <mesh position={[-0.135, 0.175, 0.185]} scale={[1.2, 0.7, 0.5]} material={blushMat}>
              <sphereGeometry args={[0.032, 10, 10]} />
            </mesh>
            <mesh position={[0.135, 0.175, 0.185]} scale={[1.2, 0.7, 0.5]} material={blushMat}>
              <sphereGeometry args={[0.032, 10, 10]} />
            </mesh>

            <mesh position={[0, 0.26, -0.02]} material={hairMat} castShadow>
              <sphereGeometry args={[0.242, 18, 16, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
            </mesh>
            <mesh position={[0, 0.2, -0.07]} material={hairMat} castShadow>
              <sphereGeometry args={[0.215, 16, 14]} />
            </mesh>

            {appearance.hairStyle === 'bob' && (
              <>
                <mesh position={[-0.18, 0.16, 0.02]} material={hairMat} castShadow>
                  <capsuleGeometry args={[0.075, 0.14, 6, 10]} />
                </mesh>
                <mesh position={[0.18, 0.16, 0.02]} material={hairMat} castShadow>
                  <capsuleGeometry args={[0.075, 0.14, 6, 10]} />
                </mesh>
              </>
            )}

            {appearance.hairStyle === 'ponytail' && (
              <mesh position={[0, 0.22, -0.26]} rotation={[0.4, 0, 0]} material={hairMat} castShadow>
                <capsuleGeometry args={[0.075, 0.16, 6, 10]} />
              </mesh>
            )}

            {appearance.hairStyle === 'bun' && (
              <mesh position={[0, 0.44, -0.14]} material={hairMat} castShadow>
                <sphereGeometry args={[0.095, 12, 12]} />
              </mesh>
            )}

            {appearance.hairStyle === 'parted' && (
              <mesh position={[-0.07, 0.36, 0.15]} rotation={[0.3, 0, 0.35]} material={hairMat} castShadow>
                <sphereGeometry args={[0.095, 12, 10]} />
              </mesh>
            )}

            {outfit.accessory === 'glasses' && (
              <group position={[0, 0.23, 0.22]}>
                <mesh position={[-0.08, 0, 0]} material={brassMat}>
                  <torusGeometry args={[0.048, 0.008, 8, 18]} />
                </mesh>
                <mesh position={[0.08, 0, 0]} material={brassMat}>
                  <torusGeometry args={[0.048, 0.008, 8, 18]} />
                </mesh>
                <mesh position={[0, 0.005, 0]} material={brassMat}>
                  <boxGeometry args={[0.06, 0.01, 0.01]} />
                </mesh>
              </group>
            )}

            {outfit.accessory === 'beret' && (
              <mesh
                position={[0.04, 0.43, -0.02]}
                rotation={[0.1, 0, -0.2]}
                scale={[1.2, 0.45, 1.2]}
                material={getMatteMaterial(PALETTE.terracottaPot, 0.85, 0.02)}
                castShadow
              >
                <sphereGeometry args={[0.18, 14, 12]} />
              </mesh>
            )}
          </group>
        </group>
      </group>
    </group>
  );
};
