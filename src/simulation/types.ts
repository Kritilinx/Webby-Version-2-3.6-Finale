import { AiEmployeeStatus } from '../ai/types';
import { ZoneId } from '../scene/constants/officeData';

export type CharacterBehaviorState =
  | 'IDLE'
  | 'WALKING'
  | 'WORKING'
  | 'THINKING'
  | 'READING'
  | 'TALKING'
  | 'TIRED'
  | 'WALKING_TO_BREAK_ROOM'
  | 'DRINKING'
  | 'RESTING'
  | 'RETURNING_TO_WORK'
  | 'MEETING';

export type PersonalityTrait = 'diligent' | 'social' | 'quiet' | 'active' | 'creative';

export type WorkStatus =
  | 'Focused'
  | 'Collaborating'
  | 'In Meeting'
  | 'Taking Break'
  | 'Recharging'
  | 'Arriving'
  | 'Wrapping Up';

export type CarryItem = 'none' | 'coffee' | 'document';

export type PostureMode =
  | 'idle'
  | 'walking'
  | 'sitting'
  | 'standing'
  | 'working'
  | 'typing'
  | 'reading'
  | 'drinking'
  | 'talking';

export type BubbleDisplayMode = 'all' | 'activity' | 'none';

export type BubbleIconType =
  | 'working'
  | 'typing'
  | 'reading'
  | 'thinking'
  | 'drinking'
  | 'resting'
  | 'talking'
  | 'meeting'
  | 'walking'
  | 'tired'
  | 'need_coffee'
  | 'need_doc'
  | 'task_done';

export type SlotType =
  | 'desk_seat'
  | 'meeting_seat'
  | 'sofa_seat'
  | 'coffee_machine'
  | 'bookshelf'
  | 'storage_shelf'
  | 'whiteboard'
  | 'moodboard'
  | 'entrance';

export interface SeatAnchorConfig {
  /** Height of seat top surface above supporting floor (meters) */
  seatHeight: number;
  /** Local +Z offset from chair center so torso meets backrest and knees clear seat lip */
  seatZOffset: number;
  /** Backrest recline angle in radians (negative leans slightly back) */
  backrestTilt: number;
  /** Seated hip X rotation (radians) */
  hipSitAngle: number;
  /** Seated knee X bend rotation (radians) */
  kneeSitAngle: number;
}

export interface OfficeSlot {
  id: string;
  zoneId: ZoneId;
  type: SlotType;
  /** Walkable point on the nav mesh right beside/in front of the furniture */
  approachPos: [number, number, number];
  /** Exact sitting/standing interaction point */
  interactPos: [number, number, number];
  /** Facing angle (radians around Y) during interaction */
  facingYaw: number;
  /** Per-seat physical dimensions & sitting anchor configuration */
  seatAnchor?: SeatAnchorConfig;
  occupiedBy: string | null;
}

export interface CharacterOutfit {
  label: string;
  topColor: string;
  bottomColor: string;
  shoeColor: string;
  accessory: 'none' | 'glasses' | 'beret' | 'tie';
}

export interface CharacterAppearance {
  skinColor: string;
  hairColor: string;
  hairStyle: 'bob' | 'short' | 'ponytail' | 'bun' | 'parted';
}

export interface CharacterProfile {
  id: string;
  employeeId?: string;
  name: string;
  role: string;
  department: string;
  personality: PersonalityTrait;
  personalityLabel: string;
  homeDeskSlotId: string;
  preferredSecondarySlotIds: string[];
  outfit: CharacterOutfit;
  appearance: CharacterAppearance;
}

export interface CharacterRuntime {
  profile: CharacterProfile;
  state: CharacterBehaviorState;
  posture: PostureMode;
  workStatus: WorkStatus;
  currentActivity: string;
  currentLocation: ZoneId;
  energy: number;
  carryItem: CarryItem;

  // Spatial kinematics
  x: number;
  y: number;
  z: number;
  yaw: number;
  walkPhase: number;
  isMoving: boolean;

  // Path & target management
  waypoints: [number, number, number][];
  waypointIndex: number;
  reservedSlotId: string | null;
  activeSeatSlotId: string | null;
  leavingSeatId: string | null;
  activeSeatAnchor: SeatAnchorConfig | null;
  seatDocked: boolean;
  blockedTimer: number;
  partnerId: string | null;
  targetIntent: 'work' | 'coffee' | 'rest' | 'talk' | 'meeting' | 'browse' | 'exit' | 'idle';

  // Timers
  stateTimer: number;
  nextDecisionIn: number;
  cooldownTalk: number;

  // Phase 3.2 workflow overlay
  activeTaskId?: string | null;
  activeTaskTitle?: string | null;
  activeTaskStatus?: string | null;
  // Phase 3.3 AI status overlay
  aiStatus?: AiEmployeeStatus;
}

export interface CharacterSnapshot {
  id: string;
  employeeId?: string;
  name: string;
  role: string;
  department: string;
  personality: PersonalityTrait;
  personalityLabel: string;
  outfitLabel: string;
  state: CharacterBehaviorState;
  workStatus: WorkStatus;
  currentActivity: string;
  currentLocation: ZoneId;
  currentLocationName: string;
  energy: number;
  carryItem: CarryItem;
  accentColor: string;
  activeTaskId?: string | null;
  activeTaskTitle?: string | null;
  activeTaskStatus?: string | null;
  aiStatus?: AiEmployeeStatus;
}
