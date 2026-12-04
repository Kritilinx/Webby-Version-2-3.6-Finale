import { PALETTE, ZoneId } from './officeData';
import { SeatAnchorConfig } from '../../simulation/types';

export const STANDARD_OFFICE_CHAIR_ANCHOR: SeatAnchorConfig = {
  seatHeight: 0.51,
  seatZOffset: 0.06,
  backrestTilt: -0.08,
  hipSitAngle: -1.56,
  kneeSitAngle: 1.34,
};

export interface WorkstationConfig {
  id: string;
  zoneId: ZoneId;
  /** World-space origin of the workstation desk/counter */
  deskPosition: [number, number, number];
  /** World-space Y rotation (radians). Local -Z is the chair/user side; local +Z is the far/monitor side. */
  deskRotationY: number;
  deskWidth: number;
  deskDepth: number;
  /** Chair position in workstation local coordinates */
  chairLocalOffset: [number, number, number];
  /** Chair rotation in workstation local coordinates (0 = facing +Z toward desk) */
  chairLocalYaw: number;
  /** Walkable aisle approach point in workstation local coordinates */
  approachLocalOffset: [number, number, number];
  /** Visual styling */
  topColor: string;
  legColor: string;
  chairColor: string;
  lampColor: string;
  screenVariant: 'workspace' | 'executive' | 'creative' | 'research' | 'reception';
  dualMonitor?: boolean;
  isExecutive?: boolean;
  isCreative?: boolean;
  isReception?: boolean;
  seatAnchor: SeatAnchorConfig;
}

/**
 * Transforms a local workstation point into world coordinates using Three.js Y-rotation convention.
 */
export function transformLocalToWorld(
  origin: [number, number, number],
  rotationY: number,
  local: [number, number, number],
): [number, number, number] {
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  return [
    Number((origin[0] + local[0] * cos + local[2] * sin).toFixed(3)),
    Number((origin[1] + local[1]).toFixed(3)),
    Number((origin[2] - local[0] * sin + local[2] * cos).toFixed(3)),
  ];
}

/**
 * Standardized Workstation Configuration Registry (Single Source of Truth):
 * Guarantees consistent alignment across desk, monitors, keyboard/mouse, chair,
 * interaction points, and seated character orientation for all 8 office stations.
 */
export const WORKSTATIONS: WorkstationConfig[] = [
  {
    id: 'reception_desk',
    zoneId: 'reception',
    deskPosition: [-1.4, 0, 5.7],
    deskRotationY: 0,
    deskWidth: 2.1,
    deskDepth: 0.75,
    chairLocalOffset: [0, 0, -0.75],
    chairLocalYaw: 0,
    approachLocalOffset: [0.95, 0, -0.75],
    topColor: PALETTE.warmOak,
    legColor: PALETTE.warmWhite,
    chairColor: PALETTE.mutedGreen,
    lampColor: PALETTE.mutedGreen,
    screenVariant: 'reception',
    isReception: true,
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'director_desk',
    zoneId: 'director',
    deskPosition: [-9.5, 0.24, -6.4],
    deskRotationY: 0,
    deskWidth: 2.65,
    deskDepth: 1.25,
    chairLocalOffset: [0, 0, -1.15],
    chairLocalYaw: 0,
    approachLocalOffset: [1.2, 0, -1.15],
    topColor: PALETTE.walnutWood,
    legColor: PALETTE.warmOak,
    chairColor: PALETTE.gentleOrange,
    lampColor: PALETTE.porchSunnyYellow,
    screenVariant: 'executive',
    isExecutive: true,
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'ws_nw',
    zoneId: 'workspace',
    deskPosition: [-2.2, 0, -5.05],
    deskRotationY: 0,
    deskWidth: 2.05,
    deskDepth: 1.0,
    chairLocalOffset: [0, 0, -1.05],
    chairLocalYaw: 0,
    approachLocalOffset: [0, 0, -1.95],
    topColor: PALETTE.lightWood,
    legColor: PALETTE.warmWhite,
    chairColor: PALETTE.softBlue,
    lampColor: PALETTE.skyBlue,
    screenVariant: 'workspace',
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'ws_ne',
    zoneId: 'workspace',
    deskPosition: [1.6, 0, -5.05],
    deskRotationY: 0,
    deskWidth: 2.05,
    deskDepth: 1.0,
    chairLocalOffset: [0, 0, -1.05],
    chairLocalYaw: 0,
    approachLocalOffset: [0, 0, -1.95],
    topColor: PALETTE.lightWood,
    legColor: PALETTE.warmWhite,
    chairColor: PALETTE.mutedGreen,
    lampColor: PALETTE.mutedGreen,
    screenVariant: 'workspace',
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'ws_sw',
    zoneId: 'workspace',
    deskPosition: [-2.2, 0, -3.05],
    deskRotationY: Math.PI,
    deskWidth: 2.05,
    deskDepth: 1.0,
    chairLocalOffset: [0, 0, -1.05],
    chairLocalYaw: 0,
    approachLocalOffset: [0, 0, -1.95],
    topColor: PALETTE.lightWood,
    legColor: PALETTE.warmWhite,
    chairColor: PALETTE.apricotCushion,
    lampColor: PALETTE.gentleOrange,
    screenVariant: 'workspace',
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'ws_se',
    zoneId: 'workspace',
    deskPosition: [1.6, 0, -3.05],
    deskRotationY: Math.PI,
    deskWidth: 2.05,
    deskDepth: 1.0,
    chairLocalOffset: [0, 0, -1.05],
    chairLocalYaw: 0,
    approachLocalOffset: [0, 0, -1.95],
    topColor: PALETTE.lightWood,
    legColor: PALETTE.warmWhite,
    chairColor: PALETTE.softBlue,
    lampColor: PALETTE.porchSunnyYellow,
    screenVariant: 'workspace',
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'research_desk',
    zoneId: 'research',
    deskPosition: [-9.4, 0, 0.8],
    deskRotationY: Math.PI / 2,
    deskWidth: 2.15,
    deskDepth: 1.08,
    chairLocalOffset: [0, 0, -1.1],
    chairLocalYaw: 0,
    approachLocalOffset: [-1.05, 0, -1.1],
    topColor: PALETTE.lightWood,
    legColor: PALETTE.warmWhite,
    chairColor: PALETTE.mutedGreen,
    lampColor: PALETTE.mutedGreen,
    screenVariant: 'research',
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'creative_desk',
    zoneId: 'creative',
    deskPosition: [-10.2, 0, 7.6],
    deskRotationY: Math.PI / 2,
    deskWidth: 2.5,
    deskDepth: 1.15,
    chairLocalOffset: [0, 0, -1.2],
    chairLocalYaw: 0,
    approachLocalOffset: [1.15, 0, -1.2],
    topColor: PALETTE.warmWhite,
    legColor: PALETTE.warmOak,
    chairColor: PALETTE.apricotCushion,
    lampColor: PALETTE.gentleOrange,
    screenVariant: 'creative',
    dualMonitor: true,
    isCreative: true,
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'content_manager_desk',
    zoneId: 'content_production',
    deskPosition: [16.6, 0, -7.6],
    deskRotationY: Math.PI,
    deskWidth: 2.3,
    deskDepth: 1.1,
    chairLocalOffset: [0, 0, -1.1],
    chairLocalYaw: 0,
    approachLocalOffset: [0, 0, -1.95],
    topColor: PALETTE.walnutWood,
    legColor: PALETTE.warmWhite,
    chairColor: PALETTE.gentleOrange,
    lampColor: PALETTE.porchSunnyYellow,
    screenVariant: 'creative',
    dualMonitor: true,
    isCreative: true,
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'writer_curious_desk',
    zoneId: 'content_production',
    deskPosition: [21.0, 0, -4.6],
    deskRotationY: Math.PI / 2,
    deskWidth: 2.05,
    deskDepth: 1.0,
    chairLocalOffset: [0, 0, -1.08],
    chairLocalYaw: 0,
    approachLocalOffset: [0, 0, -1.95],
    topColor: PALETTE.lightWood,
    legColor: PALETTE.warmWhite,
    chairColor: PALETTE.softBlue,
    lampColor: PALETTE.skyBlue,
    screenVariant: 'research',
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'writer_story_desk',
    zoneId: 'content_production',
    deskPosition: [21.0, 0, 0.2],
    deskRotationY: Math.PI / 2,
    deskWidth: 2.05,
    deskDepth: 1.0,
    chairLocalOffset: [0, 0, -1.08],
    chairLocalYaw: 0,
    approachLocalOffset: [0, 0, -1.95],
    topColor: PALETTE.lightWood,
    legColor: PALETTE.warmWhite,
    chairColor: PALETTE.apricotCushion,
    lampColor: PALETTE.gentleOrange,
    screenVariant: 'creative',
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
  {
    id: 'writer_insight_desk',
    zoneId: 'content_production',
    deskPosition: [21.0, 0, 5.0],
    deskRotationY: Math.PI / 2,
    deskWidth: 2.05,
    deskDepth: 1.0,
    chairLocalOffset: [0, 0, -1.08],
    chairLocalYaw: 0,
    approachLocalOffset: [0, 0, -1.95],
    topColor: PALETTE.lightWood,
    legColor: PALETTE.warmWhite,
    chairColor: PALETTE.mutedGreen,
    lampColor: PALETTE.mutedGreen,
    screenVariant: 'workspace',
    seatAnchor: STANDARD_OFFICE_CHAIR_ANCHOR,
  },
];

