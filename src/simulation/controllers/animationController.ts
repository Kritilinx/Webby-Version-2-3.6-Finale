import * as THREE from 'three';
import { CharacterRuntime, SeatAnchorConfig } from '../types';

export interface CharacterRigRefs {
  root: THREE.Group | null;
  bodyPivot: THREE.Group | null;
  torso: THREE.Group | null;
  head: THREE.Group | null;
  leftEye: THREE.Mesh | null;
  rightEye: THREE.Mesh | null;
  leftArm: THREE.Group | null;
  rightArm: THREE.Group | null;
  leftLeg: THREE.Group | null;
  rightLeg: THREE.Group | null;
  leftKnee: THREE.Group | null;
  rightKnee: THREE.Group | null;
  coffeeProp: THREE.Group | null;
  docProp: THREE.Group | null;
}

export interface CharacterAnimState {
  sitBlend: number;
  blinkTimer: number;
  lastSeatAnchor: SeatAnchorConfig;
}

/**
 * Underside of seated thighs/hips in bodyPivot local Y:
 * hip pivot (0.40) - thigh radius (0.06) = 0.34, plus ~0.006m soft cushion contact.
 */
const SEATED_THIGH_UNDERSIDE_LOCAL_Y = 0.346;

/**
 * Modular Animation Controller:
 * Smoothly interpolates Idle, Walking, Sitting, Standing, Working, Typing,
 * Reading, Drinking, Talking, Thinking, and Tired poses via delta time,
 * using per-seat SeatAnchorConfig so hips/thighs sit flush on every chair/sofa.
 */
export function updateCharacterAnimation(
  refs: CharacterRigRefs,
  animState: CharacterAnimState,
  runtime: CharacterRuntime,
  elapsed: number,
  dt: number,
): void {
  const id = runtime.profile.id;
  const seedOffset = id.charCodeAt(0) * 0.7;

  if (refs.root) {
    refs.root.position.set(runtime.x, runtime.y, runtime.z);
    refs.root.rotation.y = runtime.yaw;
  }

  // Remember latest active seat anchor so standing up interpolates smoothly from exact seat height -> 0
  if (runtime.activeSeatAnchor) {
    animState.lastSeatAnchor = runtime.activeSeatAnchor;
  }
  const seat = animState.lastSeatAnchor;

  // Smooth sit <-> stand transition blend (only sit once docked at seat footprint)
  const isSeatedPose = runtime.activeSeatSlotId !== null && runtime.seatDocked;
  animState.sitBlend = THREE.MathUtils.damp(animState.sitBlend, isSeatedPose ? 1 : 0, 10, dt);
  const sb = animState.sitBlend;

  // Carried prop visibility
  if (refs.coffeeProp) {
    refs.coffeeProp.visible = runtime.carryItem === 'coffee';
  }
  if (refs.docProp) {
    refs.docProp.visible = runtime.carryItem === 'document';
  }

  // Natural periodic eye blink
  animState.blinkTimer -= dt;
  let eyeScaleY = 1;
  if (animState.blinkTimer <= 0) {
    if (animState.blinkTimer > -0.14) {
      eyeScaleY = 0.12;
    } else {
      animState.blinkTimer = 3.2 + ((id.charCodeAt(1) + Math.floor(elapsed)) % 3);
    }
  }
  if (refs.leftEye) refs.leftEye.scale.y = eyeScaleY;
  if (refs.rightEye) refs.rightEye.scale.y = eyeScaleY;

  const isWalking = runtime.isMoving || (runtime.activeSeatSlotId !== null && !runtime.seatDocked);
  const walkSin = Math.sin(runtime.walkPhase);
  const walkBounce = isWalking ? Math.abs(Math.sin(runtime.walkPhase)) * 0.042 : 0;

  // Lift bodyPivot so seated thighs/pelvis rest directly on the chair/sofa seat surface
  const seatLiftY = seat.seatHeight - SEATED_THIGH_UNDERSIDE_LOCAL_Y;
  if (refs.bodyPivot) {
    refs.bodyPivot.position.y = THREE.MathUtils.lerp(walkBounce, seatLiftY, sb);
    refs.bodyPivot.position.z = sb * seat.seatZOffset;
  }

  // Lower-body pose: stride vs seated hip + articulated knee bend
  const standLeftLeg = isWalking ? walkSin * 0.62 : 0;
  const standRightLeg = isWalking ? -walkSin * 0.62 : 0;
  const standLeftKnee = isWalking ? Math.max(0, -walkSin) * 0.35 : 0;
  const standRightKnee = isWalking ? Math.max(0, walkSin) * 0.35 : 0;

  if (refs.leftLeg) {
    refs.leftLeg.rotation.x = THREE.MathUtils.lerp(standLeftLeg, seat.hipSitAngle, sb);
  }
  if (refs.rightLeg) {
    refs.rightLeg.rotation.x = THREE.MathUtils.lerp(standRightLeg, seat.hipSitAngle, sb);
  }
  if (refs.leftKnee) {
    refs.leftKnee.rotation.x = THREE.MathUtils.lerp(standLeftKnee, seat.kneeSitAngle, sb);
  }
  if (refs.rightKnee) {
    refs.rightKnee.rotation.x = THREE.MathUtils.lerp(standRightKnee, seat.kneeSitAngle, sb);
  }

  // Upper-body pose targets
  let targetTorsoX = 0;
  let targetHeadX = 0;
  let targetHeadY = 0;
  let targetHeadZ = 0;
  let leftArmX = 0;
  let leftArmZ = 0.08;
  let rightArmX = 0;
  let rightArmZ = -0.08;

  if (isWalking) {
    targetTorsoX = 0.08;
    leftArmX = -walkSin * 0.52;
    rightArmX = runtime.carryItem === 'coffee' ? -0.65 : walkSin * 0.52;
    targetHeadY = Math.sin(elapsed * 1.4 + seedOffset) * 0.06;
  } else if (runtime.posture === 'typing' || runtime.state === 'WORKING') {
    targetTorsoX = 0.06;
    targetHeadX = 0.1;
    targetHeadY = Math.sin(elapsed * 0.8 + seedOffset) * 0.08;
    leftArmX = -1.12 + Math.sin(elapsed * 11.5) * 0.08;
    rightArmX = -1.12 + Math.cos(elapsed * 12.2) * 0.08;
    leftArmZ = -0.12;
    rightArmZ = 0.12;
  } else if (runtime.posture === 'reading' || runtime.state === 'READING') {
    targetTorsoX = isSeatedPose ? 0.03 : 0.06;
    targetHeadX = 0.2;
    leftArmX = -0.78;
    rightArmX = -0.82;
    leftArmZ = -0.18;
    rightArmZ = 0.18;
  } else if (runtime.state === 'THINKING') {
    targetTorsoX = isSeatedPose ? seat.backrestTilt * 0.5 : 0;
    targetHeadX = -0.06;
    targetHeadZ = 0.08;
    targetHeadY = Math.sin(elapsed * 0.9 + seedOffset) * 0.14;
    leftArmX = -0.25;
    rightArmX = -1.25;
    rightArmZ = 0.26;
  } else if (runtime.posture === 'talking' || runtime.state === 'TALKING' || runtime.state === 'MEETING') {
    targetTorsoX = isSeatedPose ? seat.backrestTilt * 0.5 : 0;
    targetHeadX = Math.sin(elapsed * 3.1 + seedOffset) * 0.09;
    targetHeadY = Math.sin(elapsed * 1.7 + seedOffset) * 0.12;
    leftArmX = -0.45 + Math.sin(elapsed * 3.8) * 0.22;
    rightArmX = -0.52 + Math.cos(elapsed * 3.4) * 0.25;
    leftArmZ = 0.18;
    rightArmZ = -0.18;
  } else if (runtime.posture === 'drinking' || runtime.state === 'DRINKING') {
    const sipCycle = Math.max(0, Math.sin(elapsed * 1.3 + seedOffset));
    targetTorsoX = isSeatedPose ? seat.backrestTilt : 0;
    rightArmX = -0.68 - sipCycle * 0.55;
    rightArmZ = 0.18;
    targetHeadX = -sipCycle * 0.1;
    leftArmX = isSeatedPose ? -0.35 : 0.05;
  } else if (runtime.state === 'TIRED') {
    targetTorsoX = 0.14;
    targetHeadX = 0.22;
    leftArmX = 0.08;
    rightArmX = 0.08;
  } else {
    // Relaxed sitting (against backrest) or standing idle breathing
    const breath = Math.sin(elapsed * 2.1 + seedOffset);
    targetTorsoX = isSeatedPose ? seat.backrestTilt + breath * 0.015 : breath * 0.025;
    targetHeadY = Math.sin(elapsed * 0.7 + seedOffset) * 0.1;
    leftArmX = isSeatedPose ? -0.35 : breath * 0.04;
    rightArmX = isSeatedPose ? -0.35 : -breath * 0.04;
  }

  if (isWalking && runtime.carryItem === 'document') {
    rightArmX = -0.75;
    rightArmZ = 0.14;
  }

  if (refs.torso) {
    refs.torso.rotation.x = THREE.MathUtils.damp(refs.torso.rotation.x, targetTorsoX, 9, dt);
  }
  if (refs.head) {
    refs.head.rotation.x = THREE.MathUtils.damp(refs.head.rotation.x, targetHeadX, 8, dt);
    refs.head.rotation.y = THREE.MathUtils.damp(refs.head.rotation.y, targetHeadY, 8, dt);
    refs.head.rotation.z = THREE.MathUtils.damp(refs.head.rotation.z, targetHeadZ, 8, dt);
  }
  if (refs.leftArm) {
    refs.leftArm.rotation.x = THREE.MathUtils.damp(refs.leftArm.rotation.x, leftArmX, 11, dt);
    refs.leftArm.rotation.z = THREE.MathUtils.damp(refs.leftArm.rotation.z, leftArmZ, 11, dt);
  }
  if (refs.rightArm) {
    refs.rightArm.rotation.x = THREE.MathUtils.damp(refs.rightArm.rotation.x, rightArmX, 11, dt);
    refs.rightArm.rotation.z = THREE.MathUtils.damp(refs.rightArm.rotation.z, rightArmZ, 11, dt);
  }
}
