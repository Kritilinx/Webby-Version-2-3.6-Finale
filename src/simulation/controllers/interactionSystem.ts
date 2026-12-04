import { computeOfficePath, getFloorHeightAt } from '../navigation/officeNav';
import { findNearestWalkablePoint, isCircleBlocked } from '../navigation/collisionSystem';
import { CharacterBehaviorState, CharacterRuntime, OfficeSlot, WorkStatus } from '../types';

/**
 * Modular Interaction System:
 * Coordinates furniture slot reservations, safe seat entry/exit via approach points,
 * and walkable partner-approach spots without clipping into desks or walls.
 */
export function getSlotById(slots: OfficeSlot[], id: string | null): OfficeSlot | undefined {
  if (!id) return undefined;
  return slots.find((s) => s.id === id);
}

export function releaseSlotsForCharacter(slots: OfficeSlot[], char: CharacterRuntime): void {
  for (const s of slots) {
    if (s.occupiedBy === char.profile.id) {
      s.occupiedBy = null;
    }
  }
  char.reservedSlotId = null;
  char.activeSeatSlotId = null;
  char.leavingSeatId = null;
  char.activeSeatAnchor = null;
  char.seatDocked = false;
}

export function findFreeSlot(
  slots: OfficeSlot[],
  type: OfficeSlot['type'],
  rand: () => number,
  preferredIds?: string[],
): OfficeSlot | undefined {
  if (preferredIds && preferredIds.length > 0) {
    for (const pid of preferredIds) {
      const match = slots.find((s) => s.id === pid && s.occupiedBy === null);
      if (match) return match;
    }
  }
  const candidates = slots.filter((s) => s.type === type && s.occupiedBy === null);
  if (candidates.length === 0) return undefined;
  return candidates[Math.floor(rand() * candidates.length)];
}

export function navigateCharacterToSlot(
  slots: OfficeSlot[],
  char: CharacterRuntime,
  targetSlot: OfficeSlot,
  walkState: CharacterBehaviorState,
  status: WorkStatus,
  activity: string,
  intent: CharacterRuntime['targetIntent'],
): void {
  const leavingSeat = getSlotById(slots, char.activeSeatSlotId);
  for (const s of slots) {
    if (s.occupiedBy === char.profile.id && s.id !== targetSlot.id) {
      s.occupiedBy = null;
    }
  }

  targetSlot.occupiedBy = char.profile.id;
  char.reservedSlotId = targetSlot.id;
  char.activeSeatSlotId = null;
  char.leavingSeatId = leavingSeat ? leavingSeat.id : null;
  char.activeSeatAnchor = null;
  char.seatDocked = false;
  char.blockedTimer = 0;
  char.partnerId = null;

  const exempt: string[] = [targetSlot.id];
  if (leavingSeat) exempt.push(leavingSeat.id);

  const startFrom: [number, number, number] = leavingSeat
    ? [...leavingSeat.approachPos]
    : [char.x, char.y, char.z];
  const path = computeOfficePath(startFrom, targetSlot.approachPos, exempt);

  if (leavingSeat) {
    path.unshift([...leavingSeat.approachPos]);
  }

  char.waypoints = path;
  char.waypointIndex = 0;
  char.state = walkState;
  char.posture = 'walking';
  char.workStatus = status;
  char.currentActivity = activity;
  char.targetIntent = intent;
  char.isMoving = true;
}

export function navigateCharacterToPoint(
  slots: OfficeSlot[],
  char: CharacterRuntime,
  targetPos: [number, number, number],
  walkState: CharacterBehaviorState,
  status: WorkStatus,
  activity: string,
  intent: CharacterRuntime['targetIntent'],
): void {
  const leavingSeat = getSlotById(slots, char.activeSeatSlotId);
  releaseSlotsForCharacter(slots, char);
  char.leavingSeatId = leavingSeat ? leavingSeat.id : null;
  char.blockedTimer = 0;

  const exempt = leavingSeat ? [leavingSeat.id] : undefined;
  const startFrom: [number, number, number] = leavingSeat
    ? [...leavingSeat.approachPos]
    : [char.x, char.y, char.z];
  const path = computeOfficePath(startFrom, targetPos, exempt);

  if (leavingSeat) {
    path.unshift([...leavingSeat.approachPos]);
  }

  char.waypoints = path;
  char.waypointIndex = 0;
  char.state = walkState;
  char.posture = 'walking';
  char.workStatus = status;
  char.currentActivity = activity;
  char.targetIntent = intent;
  char.isMoving = true;
}

/**
 * Resolves a safe standing position near a colleague without ever clipping into walls, desks, or furniture.
 */
export function resolveTalkApproachPoint(
  slots: OfficeSlot[],
  partner: CharacterRuntime,
): [number, number, number] {
  const partnerSeat = getSlotById(slots, partner.activeSeatSlotId);
  if (partnerSeat) {
    // Seated partner's approachPos is guaranteed open aisle space adjacent to their chair
    return [...partnerSeat.approachPos];
  }

  // Test 8 cardinal/diagonal offsets around standing partner and pick first unobstructed spot
  const dirs: [number, number][] = [
    [0.9, 0],
    [-0.9, 0],
    [0, 0.9],
    [0, -0.9],
    [0.7, 0.7],
    [-0.7, 0.7],
    [0.7, -0.7],
    [-0.7, -0.7],
  ];
  for (const [ox, oz] of dirs) {
    const cx = partner.x + ox;
    const cz = partner.z + oz;
    if (!isCircleBlocked(cx, cz, 0.28)) {
      return [cx, getFloorHeightAt(cx, cz), cz];
    }
  }

  const [wx, wz] = findNearestWalkablePoint(partner.x, partner.z, 0.28);
  return [wx, getFloorHeightAt(wx, wz), wz];
}
