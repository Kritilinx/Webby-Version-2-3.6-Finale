import { computeOfficePath, getFloorHeightAt, getZoneAtPosition } from '../navigation/officeNav';
import { resolveStaticCollisions } from '../navigation/collisionSystem';
import { CharacterRuntime, OfficeSlot } from '../types';

export function clampAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

const CHAR_COLLISION_RADIUS = 0.22;
const PEER_MIN_DIST = 0.52;

/**
 * Modular Movement Controller:
 * Handles delta-time collision-free waypoint traversal, platform height interpolation,
 * dynamic character-to-character avoidance/yielding, hard static & peer collision resolution,
 * blocked-path alternative route replanning, and smooth seat docking.
 */
export function stepCharacterMovement(
  char: CharacterRuntime,
  allCharacters: CharacterRuntime[],
  selfIdx: number,
  slots: OfficeSlot[],
  dt: number,
  onArrive: (char: CharacterRuntime) => void,
): void {
  const findSlot = (id: string | null) => (id ? slots.find((s) => s.id === id) : undefined);

  const exemptSlots: string[] = [];
  if (char.activeSeatSlotId) exemptSlots.push(char.activeSeatSlotId);
  if (char.reservedSlotId) exemptSlots.push(char.reservedSlotId);
  if (char.leavingSeatId) exemptSlots.push(char.leavingSeatId);

  if (char.isMoving && char.waypointIndex < char.waypoints.length) {
    const wp = char.waypoints[char.waypointIndex];
    const dx = wp[0] - char.x;
    const dz = wp[2] - char.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.14) {
      char.waypointIndex += 1;
      char.blockedTimer = 0;
      if (char.waypointIndex === 1 && char.leavingSeatId) {
        // Reached chair approachPos; re-enable collision against that chair
        char.leavingSeatId = null;
      }
      if (char.waypointIndex >= char.waypoints.length) {
        char.x = wp[0];
        char.z = wp[2];
        const [rx, rz] = resolveStaticCollisions(char.x, char.z, CHAR_COLLISION_RADIUS, exemptSlots);
        char.x = rx;
        char.z = rz;
        char.y = getFloorHeightAt(char.x, char.z);
        char.isMoving = false;
        char.leavingSeatId = null;
        onArrive(char);
      }
    } else {
      const baseSpeed =
        char.profile.personality === 'active'
          ? 2.2
          : char.state === 'TIRED' || char.state === 'WALKING_TO_BREAK_ROOM'
            ? 1.65
            : 1.92;

      const fwdX = dx / dist;
      const fwdZ = dz / dist;
      let dirX = fwdX;
      let dirZ = fwdZ;
      let speedFactor = 1.0;

      // Dynamic peer avoidance: tangential steering + polite slow/yield in narrow aisles
      for (let j = 0; j < allCharacters.length; j++) {
        if (j === selfIdx) continue;
        const other = allCharacters[j];
        if (other.activeSeatSlotId) continue;

        const toOtherX = other.x - char.x;
        const toOtherZ = other.z - char.z;
        const oDist = Math.hypot(toOtherX, toOtherZ);

        if (oDist > 0.01 && oDist < 1.05) {
          const forwardProj = (toOtherX / oDist) * fwdX + (toOtherZ / oDist) * fwdZ;
          if (forwardProj > 0.25 && oDist < 0.78) {
            // Yield slightly if colleague is directly ahead and either stationary or higher priority
            const shouldYield = !other.isMoving || char.profile.id > other.profile.id;
            if (shouldYield && oDist < 0.58) {
              speedFactor = Math.min(speedFactor, 0.25);
            } else {
              speedFactor = Math.min(speedFactor, 0.65);
            }
          }

          // Smooth lateral steering around approaching/standing peer
          const push = ((1.05 - oDist) / 1.05) * 0.85;
          const cross = fwdX * toOtherZ - fwdZ * toOtherX;
          const sideSign = cross >= 0 ? -1 : 1;
          dirX += (-toOtherX / oDist) * push * 0.6 + -fwdZ * sideSign * push * 0.55;
          dirZ += (-toOtherZ / oDist) * push * 0.6 + fwdX * sideSign * push * 0.55;
        }
      }

      const norm = Math.hypot(dirX, dirZ) || 1;
      dirX /= norm;
      dirZ /= norm;

      const prevX = char.x;
      const prevZ = char.z;
      const stepDist = Math.min(dist, baseSpeed * speedFactor * dt);
      let nextX = char.x + dirX * stepDist;
      let nextZ = char.z + dirZ * stepDist;

      // Hard non-overlapping separation against other standing/walking characters
      for (let j = 0; j < allCharacters.length; j++) {
        if (j === selfIdx) continue;
        const other = allCharacters[j];
        if (other.activeSeatSlotId) continue;
        const px = nextX - other.x;
        const pz = nextZ - other.z;
        const pDist = Math.hypot(px, pz);
        if (pDist < PEER_MIN_DIST) {
          if (pDist > 0.001) {
            const pushOut = (PEER_MIN_DIST - pDist) * 0.6;
            nextX += (px / pDist) * pushOut;
            nextZ += (pz / pDist) * pushOut;
          } else {
            nextX += selfIdx % 2 === 0 ? 0.2 : -0.2;
          }
        }
      }

      // Hard static obstacle enforcement (walls, partitions, desks, chairs, sofas, shelves, plants)
      const [resolvedX, resolvedZ] = resolveStaticCollisions(nextX, nextZ, CHAR_COLLISION_RADIUS, exemptSlots);
      char.x = resolvedX;
      char.z = resolvedZ;
      char.y = getFloorHeightAt(char.x, char.z);

      const actualMove = Math.hypot(char.x - prevX, char.z - prevZ);
      if (actualMove < stepDist * 0.22 && dist > 0.35) {
        char.blockedTimer += dt;
        // Re-route around temporary dynamic congestion if path is pinched > 1.1s
        if (char.blockedTimer > 1.1 && char.waypoints.length > 0) {
          char.blockedTimer = 0;
          const finalGoal = char.waypoints[char.waypoints.length - 1];
          const dynamicBlockers = allCharacters
            .filter((o, idx) => idx !== selfIdx && !o.activeSeatSlotId)
            .map((o) => ({ x: o.x, z: o.z, radius: 0.34 }));
          const altPath = computeOfficePath([char.x, char.y, char.z], finalGoal, exemptSlots, dynamicBlockers);
          if (altPath.length > 0) {
            char.waypoints = altPath;
            char.waypointIndex = 0;
          }
        }
      } else {
        char.blockedTimer = Math.max(0, char.blockedTimer - dt * 2);
      }

      const targetYaw = Math.atan2(dirX, dirZ);
      char.yaw += clampAngleDiff(targetYaw, char.yaw) * Math.min(1, dt * 10);
      if (actualMove > 0.002) {
        char.walkPhase += dt * (baseSpeed * speedFactor * 4.4);
      }
    }
  } else if (char.activeSeatSlotId) {
    const seat = findSlot(char.activeSeatSlotId);
    if (seat) {
      const dx = seat.interactPos[0] - char.x;
      const dz = seat.interactPos[2] - char.z;
      const dist = Math.hypot(dx, dz);
      const yawDiff = clampAngleDiff(seat.facingYaw, char.yaw);

      const moveAlpha = Math.min(1, dt * 11);
      char.x += dx * moveAlpha;
      char.z += dz * moveAlpha;
      char.y = seat.interactPos[1];
      char.yaw += yawDiff * Math.min(1, dt * 12);

      if (!char.seatDocked) {
        if (dist > 0.08) {
          char.walkPhase += dt * 7;
        }
        if (dist < 0.22 && Math.abs(yawDiff) < 0.55) {
          char.seatDocked = true;
        }
      }
    }
  } else if (char.partnerId && char.state === 'TALKING') {
    const partner = allCharacters.find((c) => c.profile.id === char.partnerId);
    if (partner) {
      const targetYaw = Math.atan2(partner.x - char.x, partner.z - char.z);
      char.yaw += clampAngleDiff(targetYaw, char.yaw) * Math.min(1, dt * 8);
    }
  } else if (char.reservedSlotId) {
    const slot = findSlot(char.reservedSlotId);
    if (slot) {
      char.yaw += clampAngleDiff(slot.facingYaw, char.yaw) * Math.min(1, dt * 8);
    }
  }

  char.currentLocation = getZoneAtPosition(char.x, char.z);
}
