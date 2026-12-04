import { OFFICE_ZONES, ZoneId } from '../../scene/constants/officeData';
import { WORKSTATIONS, transformLocalToWorld } from '../../scene/constants/workstations';
import { OfficeSlot, SeatAnchorConfig } from '../types';
import { computeCollisionFreePath } from './collisionSystem';

/**
 * Exact per-furniture seat anchor dimensions derived from Seating.tsx geometry:
 * - OfficeChair: seat box h=0.11 at y=0.40 -> surface 0.51m, front +0.29, backrest -0.165
 * - MeetingChair: seat box h=0.09 at y=0.40 -> surface 0.49m, front +0.24, backrest -0.165
 * - CozySofa: cushion h=0.16 at y=0.34 -> surface 0.50m, front +0.36 from interactPos, backrest -0.14
 */
export const OFFICE_CHAIR_ANCHOR: SeatAnchorConfig = {
  seatHeight: 0.51,
  seatZOffset: 0.06,
  backrestTilt: -0.08,
  hipSitAngle: -1.56,
  kneeSitAngle: 1.34,
};

export const MEETING_CHAIR_ANCHOR: SeatAnchorConfig = {
  seatHeight: 0.49,
  seatZOffset: 0.03,
  backrestTilt: -0.08,
  hipSitAngle: -1.56,
  kneeSitAngle: 1.36,
};

export const COZY_SOFA_ANCHOR: SeatAnchorConfig = {
  seatHeight: 0.5,
  seatZOffset: 0.14,
  backrestTilt: -0.1,
  hipSitAngle: -1.56,
  kneeSitAngle: 1.34,
};

/**
 * Exact floor height including Director's raised oak platform (+0.24m)
 * and smooth ramp across the two striped entrance steps.
 */
export function getFloorHeightAt(x: number, z: number): number {
  // Director main raised oak platform
  if (x <= -5.65 && z <= -2.65) {
    return 0.24;
  }
  // Smooth step ramp between X = -5.65 and X = -4.95 near the East steps
  if (x > -5.65 && x < -4.95 && z <= -3.0 && z >= -6.1) {
    const t = (-4.95 - x) / (-4.95 - -5.65);
    return Math.max(0, Math.min(0.24, t * 0.24));
  }
  return 0;
}

/**
 * Determines which ZoneId contains world coordinate (x, z).
 */
export function getZoneAtPosition(x: number, z: number): ZoneId {
  for (const zone of OFFICE_ZONES) {
    const [cx, , cz] = zone.bounds.center;
    const [w, d] = zone.bounds.size;
    if (Math.abs(x - cx) <= w / 2 + 0.35 && Math.abs(z - cz) <= d / 2 + 0.35) {
      return zone.id;
    }
  }
  if (x > 14.0) return 'content_production';
  if (z > 3.5 && x > 1.8) return 'breakroom';
  if (z > 3.5 && x < -5.8) return 'creative';
  if (z > 3.5) return 'reception';
  if (x < -5.6 && z < -2.4) return 'director';
  if (x < -5.8) return 'research';
  if (x > 5.0 && z < -2.4) return 'meeting';
  if (x > 5.0) return 'storage';
  return 'workspace';
}

/**
 * Interactive furniture & station slot registry matching exact Phase 1 coordinates.
 */
export function createInitialSlots(): OfficeSlot[] {
  const deskSlots: OfficeSlot[] = WORKSTATIONS.map((ws) => ({
    id: ws.id,
    zoneId: ws.zoneId,
    type: 'desk_seat',
    approachPos: transformLocalToWorld(ws.deskPosition, ws.deskRotationY, ws.approachLocalOffset),
    interactPos: transformLocalToWorld(ws.deskPosition, ws.deskRotationY, ws.chairLocalOffset),
    facingYaw: ws.deskRotationY + ws.chairLocalYaw,
    seatAnchor: ws.seatAnchor,
    occupiedBy: null,
  }));

  return [
    ...deskSlots,

    // Meeting Room Seats (6 chairs around oval table)
    {
      id: 'meeting_n1',
      zoneId: 'meeting',
      type: 'meeting_seat',
      approachPos: [8.2, 0, -8.55],
      interactPos: [8.2, 0, -7.8],
      facingYaw: 0,
      seatAnchor: MEETING_CHAIR_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'meeting_n2',
      zoneId: 'meeting',
      type: 'meeting_seat',
      approachPos: [10.2, 0, -8.55],
      interactPos: [10.2, 0, -7.8],
      facingYaw: 0,
      seatAnchor: MEETING_CHAIR_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'meeting_s1',
      zoneId: 'meeting',
      type: 'meeting_seat',
      approachPos: [8.2, 0, -4.15],
      interactPos: [8.2, 0, -5.0],
      facingYaw: Math.PI,
      seatAnchor: MEETING_CHAIR_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'meeting_s2',
      zoneId: 'meeting',
      type: 'meeting_seat',
      approachPos: [10.2, 0, -4.15],
      interactPos: [10.2, 0, -5.0],
      facingYaw: Math.PI,
      seatAnchor: MEETING_CHAIR_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'meeting_w',
      zoneId: 'meeting',
      type: 'meeting_seat',
      approachPos: [5.95, 0, -6.4],
      interactPos: [6.7, 0, -6.4],
      facingYaw: Math.PI / 2,
      seatAnchor: MEETING_CHAIR_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'meeting_e',
      zoneId: 'meeting',
      type: 'meeting_seat',
      approachPos: [12.5, 0, -6.4],
      interactPos: [11.7, 0, -6.4],
      facingYaw: -Math.PI / 2,
      seatAnchor: MEETING_CHAIR_ANCHOR,
      occupiedBy: null,
    },

    // Break Room & Reception Sofa Seats (5 cushioned spots)
    {
      id: 'break_sofa_w1',
      zoneId: 'breakroom',
      type: 'sofa_seat',
      approachPos: [4.85, 0, 7.15],
      interactPos: [3.85, 0, 7.15],
      facingYaw: Math.PI / 2,
      seatAnchor: COZY_SOFA_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'break_sofa_w2',
      zoneId: 'breakroom',
      type: 'sofa_seat',
      approachPos: [4.85, 0, 8.25],
      interactPos: [3.85, 0, 8.25],
      facingYaw: Math.PI / 2,
      seatAnchor: COZY_SOFA_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'break_sofa_n1',
      zoneId: 'breakroom',
      type: 'sofa_seat',
      approachPos: [5.85, 0, 6.15],
      interactPos: [5.85, 0, 5.2],
      facingYaw: 0,
      seatAnchor: COZY_SOFA_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'break_sofa_n2',
      zoneId: 'breakroom',
      type: 'sofa_seat',
      approachPos: [6.95, 0, 6.15],
      interactPos: [6.95, 0, 5.2],
      facingYaw: 0,
      seatAnchor: COZY_SOFA_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'reception_sofa',
      zoneId: 'reception',
      type: 'sofa_seat',
      approachPos: [-3.5, 0, 7.8],
      interactPos: [-4.45, 0, 7.8],
      facingYaw: Math.PI / 2,
      seatAnchor: COZY_SOFA_ANCHOR,
      occupiedBy: null,
    },

    // Facility Standing Interaction Points
    {
      id: 'coffee_machine',
      zoneId: 'breakroom',
      type: 'coffee_machine',
      approachPos: [10.9, 0, 5.6],
      interactPos: [10.9, 0, 5.45],
      facingYaw: Math.PI,
      occupiedBy: null,
    },
    {
      id: 'director_bookshelf',
      zoneId: 'director',
      type: 'bookshelf',
      approachPos: [-11.6, 0.24, -9.2],
      interactPos: [-11.6, 0.24, -9.35],
      facingYaw: Math.PI,
      occupiedBy: null,
    },
    {
      id: 'research_bookshelf',
      zoneId: 'research',
      type: 'bookshelf',
      approachPos: [-12.0, 0, 2.0],
      interactPos: [-12.15, 0, 2.0],
      facingYaw: -Math.PI / 2,
      occupiedBy: null,
    },
    {
      id: 'meeting_whiteboard',
      zoneId: 'meeting',
      type: 'whiteboard',
      approachPos: [6.15, 0, -8.2],
      interactPos: [6.0, 0, -8.2],
      facingYaw: -Math.PI / 2,
      occupiedBy: null,
    },
    {
      id: 'creative_moodboard',
      zoneId: 'creative',
      type: 'moodboard',
      approachPos: [-12.5, 0, 7.6],
      interactPos: [-12.65, 0, 7.6],
      facingYaw: -Math.PI / 2,
      occupiedBy: null,
    },
    {
      id: 'storage_shelf',
      zoneId: 'storage',
      type: 'storage_shelf',
      approachPos: [8.6, 0, -0.75],
      interactPos: [8.6, 0, -0.85],
      facingYaw: Math.PI,
      occupiedBy: null,
    },
    {
      id: 'entrance_door',
      zoneId: 'reception',
      type: 'entrance',
      approachPos: [-2.7, 0, 10.2],
      interactPos: [-2.7, 0, 10.4],
      facingYaw: Math.PI,
      occupiedBy: null,
    },

    // Content Production Room Review Table Seats & Editorial Taskboard
    {
      id: 'content_rev_1',
      zoneId: 'content_production',
      type: 'meeting_seat',
      approachPos: [17.0, 0, 1.45],
      interactPos: [17.0, 0, 2.15],
      facingYaw: 0,
      seatAnchor: MEETING_CHAIR_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'content_rev_2',
      zoneId: 'content_production',
      type: 'meeting_seat',
      approachPos: [17.0, 0, 4.95],
      interactPos: [17.0, 0, 4.25],
      facingYaw: Math.PI,
      seatAnchor: MEETING_CHAIR_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'content_rev_3',
      zoneId: 'content_production',
      type: 'meeting_seat',
      approachPos: [15.0, 0, 3.2],
      interactPos: [15.7, 0, 3.2],
      facingYaw: Math.PI / 2,
      seatAnchor: MEETING_CHAIR_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'content_rev_4',
      zoneId: 'content_production',
      type: 'meeting_seat',
      approachPos: [19.0, 0, 3.2],
      interactPos: [18.3, 0, 3.2],
      facingYaw: -Math.PI / 2,
      seatAnchor: MEETING_CHAIR_ANCHOR,
      occupiedBy: null,
    },
    {
      id: 'content_taskboard',
      zoneId: 'content_production',
      type: 'whiteboard',
      approachPos: [19.9, 0, -9.2],
      interactPos: [19.9, 0, -9.55],
      facingYaw: Math.PI,
      occupiedBy: null,
    },
  ];
}

/**
 * Walkable Waypoint Graph connecting every hallway, doorway, and zone hub
 * around all walls, desks, counters, and furniture obstacles.
 */
interface NavNode {
  id: string;
  pos: [number, number, number];
  neighbors: string[];
}

const NAV_NODES: NavNode[] = [
  // Reception corridors
  { id: 'rec_door', pos: [-2.7, 0, 10.2], neighbors: ['rec_hub', 'cre_corridor'] },
  { id: 'rec_hub', pos: [-2.7, 0, 8.2], neighbors: ['rec_door', 'rec_east', 'rec_west', 'rec_desk_side'] },
  { id: 'rec_desk_side', pos: [-0.2, 0, 5.1], neighbors: ['rec_hub', 'rec_east', 'ws_south_corridor'] },
  { id: 'rec_east', pos: [2.1, 0, 7.2], neighbors: ['rec_hub', 'rec_desk_side', 'brk_entry', 'ws_east_aisle'] },
  { id: 'rec_west', pos: [-5.6, 0, 7.6], neighbors: ['rec_hub', 'cre_hub', 'res_south'] },

  // Creative & Research West Wing
  { id: 'cre_corridor', pos: [-5.8, 0, 9.8], neighbors: ['rec_door', 'cre_hub'] },
  { id: 'cre_hub', pos: [-6.4, 0, 6.4], neighbors: ['rec_west', 'cre_corridor', 'cre_desk_app', 'res_south'] },
  { id: 'cre_desk_app', pos: [-11.3, 0, 6.2], neighbors: ['cre_hub'] },
  { id: 'res_south', pos: [-6.4, 0, 4.4], neighbors: ['rec_west', 'cre_hub', 'res_hub', 'ws_west_aisle'] },
  { id: 'res_hub', pos: [-7.2, 0, 1.8], neighbors: ['res_south', 'res_north', 'res_desk_app'] },
  { id: 'res_desk_app', pos: [-10.5, 0, 2.0], neighbors: ['res_hub'] },
  { id: 'res_north', pos: [-6.6, 0, -2.5], neighbors: ['res_hub', 'dir_steps_bot', 'ws_west_aisle'] },

  // Director Elevated Suite (via East Steps)
  { id: 'dir_steps_bot', pos: [-4.9, 0, -4.4], neighbors: ['res_north', 'ws_west_aisle', 'dir_steps_top'] },
  { id: 'dir_steps_top', pos: [-6.0, 0.24, -4.4], neighbors: ['dir_steps_bot', 'dir_hub'] },
  { id: 'dir_hub', pos: [-7.6, 0.24, -6.2], neighbors: ['dir_steps_top', 'dir_desk_app', 'dir_shelf_app'] },
  { id: 'dir_desk_app', pos: [-8.3, 0.24, -7.55], neighbors: ['dir_hub'] },
  { id: 'dir_shelf_app', pos: [-11.5, 0.24, -9.0], neighbors: ['dir_hub'] },

  // Open Workspace Aisles (perimeter aisles around the 2x2 desk cluster)
  { id: 'ws_west_aisle', pos: [-4.7, 0, -1.2], neighbors: ['res_south', 'res_north', 'dir_steps_bot', 'ws_south_corridor', 'ws_north_west'] },
  { id: 'ws_north_west', pos: [-4.5, 0, -7.2], neighbors: ['ws_west_aisle', 'ws_north_corridor'] },
  { id: 'ws_north_corridor', pos: [-0.3, 0, -7.4], neighbors: ['ws_north_west', 'ws_north_east'] },
  { id: 'ws_north_east', pos: [4.2, 0, -7.2], neighbors: ['ws_north_corridor', 'ws_east_aisle'] },
  { id: 'ws_east_aisle', pos: [4.4, 0, -1.2], neighbors: ['ws_north_east', 'ws_south_corridor', 'rec_east', 'mtg_west_door', 'stg_hub', 'brk_entry'] },
  { id: 'ws_south_corridor', pos: [-0.3, 0, -0.7], neighbors: ['ws_west_aisle', 'ws_east_aisle', 'rec_desk_side'] },

  // Meeting Room (entry through West gap Z=-4.4 or South-East gap X=11.5)
  { id: 'mtg_west_door', pos: [5.5, 0, -4.4], neighbors: ['ws_east_aisle', 'mtg_south_west', 'mtg_west_aisle'] },
  { id: 'mtg_west_aisle', pos: [5.95, 0, -6.8], neighbors: ['mtg_west_door', 'mtg_north_aisle'] },
  { id: 'mtg_north_aisle', pos: [9.2, 0, -8.6], neighbors: ['mtg_west_aisle', 'mtg_east_aisle'] },
  { id: 'mtg_east_aisle', pos: [12.5, 0, -6.2], neighbors: ['mtg_north_aisle', 'mtg_se_door'] },
  { id: 'mtg_south_west', pos: [8.4, 0, -3.9], neighbors: ['mtg_west_door', 'mtg_se_door'] },
  { id: 'mtg_se_door', pos: [11.8, 0, -2.9], neighbors: ['mtg_east_aisle', 'mtg_south_west', 'stg_hub'] },

  // Storage Area
  { id: 'stg_hub', pos: [8.8, 0, 0.1], neighbors: ['ws_east_aisle', 'mtg_se_door', 'brk_entry'] },

  // Break Room
  { id: 'brk_entry', pos: [4.9, 0, 4.6], neighbors: ['rec_east', 'ws_east_aisle', 'stg_hub', 'brk_lounge', 'brk_kitchen'] },
  { id: 'brk_lounge', pos: [5.4, 0, 6.8], neighbors: ['brk_entry', 'brk_kitchen'] },
  { id: 'brk_kitchen', pos: [10.6, 0, 5.7], neighbors: ['brk_entry', 'brk_lounge'] },
];

const nodeMap = new Map<string, NavNode>(NAV_NODES.map((n) => [n.id, n]));

function distSq(a: [number, number, number], b: [number, number, number]): number {
  const dx = a[0] - b[0];
  const dz = a[2] - b[2];
  return dx * dx + dz * dz;
}

function findNearestNavNode(pos: [number, number, number]): NavNode {
  let best = NAV_NODES[0];
  let bestD = Infinity;
  // Prefer same elevation level when near Director platform
  const onPlatform = pos[0] <= -5.65 && pos[2] <= -2.65;
  for (const node of NAV_NODES) {
    const nodeOnPlatform = node.pos[0] <= -5.65 && node.pos[2] <= -2.65;
    if (onPlatform !== nodeOnPlatform) continue;
    const d = distSq(pos, node.pos);
    if (d < bestD) {
      bestD = d;
      best = node;
    }
  }
  if (bestD === Infinity) {
    for (const node of NAV_NODES) {
      const d = distSq(pos, node.pos);
      if (d < bestD) {
        bestD = d;
        best = node;
      }
    }
  }
  return best;
}

/**
 * Computes an obstacle-free waypoint path around all walls, desks, chairs, shelves,
 * and dynamic blockers using Grid A* + line-of-sight smoothing.
 */
export function computeOfficePath(
  startPos: [number, number, number],
  targetPos: [number, number, number],
  exemptSlotIds?: string[],
  dynamicBlockers?: { x: number; z: number; radius: number }[],
): [number, number, number][] {
  return computeCollisionFreePath(startPos, targetPos, getFloorHeightAt, exemptSlotIds, dynamicBlockers);
}
