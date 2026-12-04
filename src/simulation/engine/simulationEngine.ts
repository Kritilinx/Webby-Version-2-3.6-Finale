import { AiEmployeeStatus } from '../../ai/types';
import { OFFICE_ZONES } from '../../scene/constants/officeData';
import { OrganizationState } from '../../organization/types';
import { TaskRecord } from '../../workflow/types';
import { CHARACTER_PROFILES } from '../data/characters';
import { createInitialSlots, getFloorHeightAt, getZoneAtPosition } from '../navigation/officeNav';
import { findNearestWalkablePoint } from '../navigation/collisionSystem';
import {
  findFreeSlot,
  getSlotById,
  navigateCharacterToPoint,
  navigateCharacterToSlot,
  releaseSlotsForCharacter,
  resolveTalkApproachPoint,
} from '../controllers/interactionSystem';
import { stepCharacterMovement } from '../controllers/movementController';
import { isCharacterRested, isCharacterTired, updateCharacterEnergy } from '../controllers/energySystem';
import { CharacterProfile, CharacterRuntime, CharacterSnapshot, OfficeSlot } from '../types';

import type { ContentDraft, ContentProject } from '../../content/types';

const ZONE_MAP = new Map(OFFICE_ZONES.map((z) => [z.id, z]));

const FALLBACK_DESK_ORDER = [
  'content_manager_desk',
  'writer_curious_desk',
  'writer_story_desk',
  'writer_insight_desk',
  'ws_nw',
  'ws_ne',
  'ws_sw',
  'ws_se',
  'research_desk',
  'creative_desk',
  'reception_desk',
  'director_desk',
];

export function mapOrganizationToCharacterProfiles(org: OrganizationState): CharacterProfile[] {
  const divMap = new Map(org.divisions.map((d) => [d.id, d]));
  const claimedDesks = new Set<string>();

  return org.employees
    .filter((emp) => emp.isActive)
    .map((emp) => {
      const div = emp.divisionId ? divMap.get(emp.divisionId) : undefined;
      const department =
        emp.roleTier === 'central_director'
          ? 'Direktorat Pusat'
          : div
            ? div.name
            : 'General Studio';

      let deskId = emp.homeDeskSlotId;
      if (claimedDesks.has(deskId)) {
        const freeDesk = FALLBACK_DESK_ORDER.find((id) => !claimedDesks.has(id));
        deskId = freeDesk ?? emp.homeDeskSlotId;
      }
      claimedDesks.add(deskId);

      return {
        id: emp.id,
        employeeId: emp.employeeId ?? emp.id,
        name: emp.name,
        role: emp.title,
        department,
        personality: emp.personality,
        personalityLabel: emp.personalityLabel,
        homeDeskSlotId: deskId,
        preferredSecondarySlotIds: [...emp.preferredSecondarySlotIds],
        outfit: { ...emp.outfit },
        appearance: { ...emp.appearance },
      };
    });
}

/**
 * Behavior State Machine & Daily Office Routine Engine:
 * Orchestrates staggered morning arrivals, desk work (typing, reading, thinking, note-taking),
 * spontaneous collaborations/meetings, fatigue-driven Break Room coffee & sofa rest cycles,
 * and end-of-day wrap-up—running 100% locally with zero external APIs.
 */
export class OfficeSimulationEngine {
  public characters: CharacterRuntime[] = [];
  public slots: OfficeSlot[] = [];
  /** Virtual minutes since midnight (starts at 09:05 = 545) */
  public virtualMinutes = 545;
  public dayCount = 1;
  private activeProfiles: CharacterProfile[] = CHARACTER_PROFILES;
  private taskOverlayByEmployee = new Map<string, { taskId: string; title: string; status: string }>();
  private aiStatusByEmployee = new Map<string, AiEmployeeStatus>();
  private contentActivityByEmployee = new Map<string, { workStatus: CharacterRuntime['workStatus']; activity: string }>();
  private meetingCooldown = 14;
  private rngSeed = 42;

  constructor(initialOrg?: OrganizationState) {
    if (initialOrg) {
      this.activeProfiles = mapOrganizationToCharacterProfiles(initialOrg);
    }
    this.resetSimulation();
  }

  private rand = (): number => {
    this.rngSeed = (this.rngSeed * 1664525 + 1013904223) % 4294967296;
    return this.rngSeed / 4294967296;
  };

  public resetSimulation(org?: OrganizationState): void {
    if (org) {
      this.activeProfiles = mapOrganizationToCharacterProfiles(org);
    }
    this.rngSeed = 42;
    this.slots = createInitialSlots();
    this.virtualMinutes = 545; // 09:05 AM
    this.dayCount = 1;
    this.meetingCooldown = 12;

    this.characters = this.activeProfiles.map((profile, idx) => {
      const homeSlot = getSlotById(this.slots, profile.homeDeskSlotId);

      // If no desk or desk already taken (e.g. >8 employees), spawn safely near reception entrance
      if (!homeSlot || homeSlot.occupiedBy !== null) {
        const [wx, wz] = findNearestWalkablePoint(-2.7 + ((idx % 3) - 1) * 0.6, 9.2);
        const runtime = this.createBaseRuntime(profile, [wx, getFloorHeightAt(wx, wz), wz], Math.PI, 84);
        const freeBreakSeat = findFreeSlot(this.slots, 'sofa_seat', this.rand) ?? findFreeSlot(this.slots, 'meeting_seat', this.rand);
        if (freeBreakSeat) {
          navigateCharacterToSlot(
            this.slots,
            runtime,
            freeBreakSeat,
            'WALKING',
            'Arriving',
            'Heading into studio workspace',
            'browse',
          );
        }
        return runtime;
      }

      // Stagger initial states so the office immediately looks naturally alive on load
      if (idx === 3) {
        const startPos: [number, number, number] = [-2.7, 0, 9.6];
        const runtime = this.createBaseRuntime(profile, startPos, 0, 88);
        navigateCharacterToSlot(
          this.slots,
          runtime,
          homeSlot,
          'RETURNING_TO_WORK',
          'Arriving',
          'Walking to workstation',
          'work',
        );
        return runtime;
      }

      if (idx === 5) {
        const shelfSlot = getSlotById(this.slots, 'research_bookshelf');
        if (shelfSlot && shelfSlot.occupiedBy === null) {
          shelfSlot.occupiedBy = profile.id;
          const runtime = this.createBaseRuntime(profile, shelfSlot.interactPos, shelfSlot.facingYaw, 91);
          runtime.state = 'READING';
          runtime.posture = 'reading';
          runtime.workStatus = 'Focused';
          runtime.currentActivity = 'Reviewing reference books';
          runtime.carryItem = 'document';
          runtime.reservedSlotId = shelfSlot.id;
          runtime.stateTimer = 7;
          return runtime;
        }
      }

      homeSlot.occupiedBy = profile.id;
      const startEnergy = idx === 2 ? 44 : 74 + (idx % 5) * 4;
      const runtime = this.createBaseRuntime(profile, homeSlot.interactPos, homeSlot.facingYaw, startEnergy);
      runtime.state = idx === 4 ? 'THINKING' : 'WORKING';
      runtime.posture = idx === 4 ? 'reading' : 'typing';
      runtime.workStatus = 'Focused';
      runtime.currentActivity =
        profile.personality === 'creative'
          ? 'Sketching visual concepts'
          : idx === 0
            ? 'Reviewing studio roadmap'
            : 'Typing at computer';
      runtime.activeSeatSlotId = homeSlot.id;
      runtime.activeSeatAnchor = homeSlot.seatAnchor ?? null;
      runtime.seatDocked = true;
      runtime.stateTimer = 6 + (idx % 6) * 2.5;
      return runtime;
    });
    this.applyTaskOverlayToCharacters();
  }

  /**
   * Live-syncs active employees, roles, divisions, and visual appearances from OrganizationState
   * without resetting ongoing positions or routines for existing staff.
   */
  public syncWithOrganization(org: OrganizationState): void {
    const nextProfiles = mapOrganizationToCharacterProfiles(org);
    this.activeProfiles = nextProfiles;

    const nextIds = new Set(nextProfiles.map((p) => p.id));
    const kept: CharacterRuntime[] = [];

    for (const char of this.characters) {
      if (!nextIds.has(char.profile.id)) {
        releaseSlotsForCharacter(this.slots, char);
      } else {
        kept.push(char);
      }
    }

    const existingMap = new Map(kept.map((c) => [c.profile.id, c]));
    const nextRuntimeList: CharacterRuntime[] = [];

    for (let i = 0; i < nextProfiles.length; i++) {
      const profile = nextProfiles[i];
      const existing = existingMap.get(profile.id);
      if (existing) {
        existing.profile = profile;
        nextRuntimeList.push(existing);
      } else {
        const [wx, wz] = findNearestWalkablePoint(-2.7 + ((i % 3) - 1) * 0.6, 9.4);
        const runtime = this.createBaseRuntime(profile, [wx, getFloorHeightAt(wx, wz), wz], Math.PI, 90);
        const homeSlot = getSlotById(this.slots, profile.homeDeskSlotId);
        if (homeSlot && homeSlot.occupiedBy === null) {
          navigateCharacterToSlot(
            this.slots,
            runtime,
            homeSlot,
            'RETURNING_TO_WORK',
            'Arriving',
            `Joining ${profile.department}`,
            'work',
          );
        } else {
          const freeSpot =
            findFreeSlot(this.slots, 'meeting_seat', this.rand) ??
            findFreeSlot(this.slots, 'sofa_seat', this.rand);
          if (freeSpot) {
            navigateCharacterToSlot(
              this.slots,
              runtime,
              freeSpot,
              'WALKING',
              'Arriving',
              `Reporting to ${profile.department}`,
              'browse',
            );
          }
        }
        nextRuntimeList.push(runtime);
      }
    }

    this.characters = nextRuntimeList;
    this.applyTaskOverlayToCharacters();
  }

  /**
   * Synchronizes operational TaskRecord state onto 3D office employees safely
   * without disrupting pathfinding, collisions, energy recovery, or rest cycles.
   */
  public syncWithTasks(tasks: TaskRecord[]): void {
    const priorityRank: Record<string, number> = {
      Revision: 0,
      'In Progress': 1,
      'Under Review': 2,
      'Awaiting Approval': 3,
      Assigned: 4,
      Approved: 5,
      Completed: 6,
    };

    const nextMap = new Map<string, { taskId: string; title: string; status: string }>();
    for (const task of tasks) {
      if (task.isCancelled || !task.assignedTo) continue;
      if (!(task.status in priorityRank)) continue;

      const existing = nextMap.get(task.assignedTo);
      if (!existing || priorityRank[task.status] < priorityRank[existing.status]) {
        nextMap.set(task.assignedTo, {
          taskId: task.taskId,
          title: task.title,
          status: task.status,
        });
      }
    }

    this.taskOverlayByEmployee = nextMap;
    this.applyTaskOverlayToCharacters();
  }

  public syncWithAiStatuses(statuses: Record<string, AiEmployeeStatus>): void {
    const next = new Map<string, AiEmployeeStatus>();
    for (const [empId, status] of Object.entries(statuses)) {
      next.set(empId, status);
    }
    this.aiStatusByEmployee = next;
    this.applyTaskOverlayToCharacters();
  }

  public syncWithContentState(projects: ContentProject[], drafts: ContentDraft[]): void {
    const next = new Map<string, { workStatus: CharacterRuntime['workStatus']; activity: string }>();
    const activeProject =
      projects.find(
        (p) =>
          p.status !== 'Ready for Manual Publishing' &&
          p.status !== 'Rejected',
      ) ?? projects[0];

    if (activeProject) {
      const shortProd =
        activeProject.productName.length > 26
          ? `${activeProject.productName.slice(0, 24)}…`
          : activeProject.productName;

      if (
        activeProject.status === 'Draft Brief' ||
        activeProject.status === 'Awaiting Assignment' ||
        activeProject.status === 'Awaiting Manager Review' ||
        activeProject.status === 'Manager Review'
      ) {
        next.set('sora', {
          workStatus: 'Focused',
          activity:
            activeProject.status === 'Draft Brief'
              ? `Menyusun Content Brief: ${shortProd}`
              : `Quality Review 10-kategori: ${shortProd}`,
        });
      }

      if (activeProject.status === 'Awaiting Director Review') {
        next.set('elena', {
          workStatus: 'Focused',
          activity: `Review akhir konten: ${shortProd}`,
        });
      }

      for (const wid of activeProject.assignedWriterIds) {
        const draft = drafts.find((d) => d.projectId === activeProject.id && d.writerId === wid);
        if (!draft) {
          if (activeProject.status === 'Assigned' || activeProject.status === 'Writing') {
            next.set(wid, { workStatus: 'Focused', activity: `Menulis Threads aff_1: ${shortProd}` });
          }
          continue;
        }
        if (draft.status === 'Writing') {
          next.set(wid, { workStatus: 'Focused', activity: `Menulis draf terisolasi: ${shortProd}` });
        } else if (draft.status === 'Revision Required') {
          next.set(wid, { workStatus: 'Focused', activity: `Revisi terarah v${draft.version + 1}: ${shortProd}` });
        } else if (draft.status === 'Submitted' || draft.status === 'Reviewed') {
          next.set(wid, { workStatus: 'Focused', activity: `Draf v${draft.version} siap ditinjau` });
        } else if (draft.status === 'Selected by Owner') {
          next.set(wid, { workStatus: 'Wrapping Up', activity: `Draf terpilih Owner (${shortProd})` });
        }
      }
    }

    this.contentActivityByEmployee = next;
    this.applyTaskOverlayToCharacters();
  }

  private applyTaskOverlayToCharacters(): void {
    for (const char of this.characters) {
      const overlay = this.taskOverlayByEmployee.get(char.profile.id) ?? null;
      const aiStatus = this.aiStatusByEmployee.get(char.profile.id) ?? 'idle';
      char.activeTaskId = overlay?.taskId ?? null;
      char.activeTaskTitle = overlay?.title ?? null;
      char.activeTaskStatus = overlay?.status ?? null;
      char.aiStatus = aiStatus;

      const shortTitle = overlay
        ? overlay.title.length > 30
          ? `${overlay.title.slice(0, 28)}…`
          : overlay.title
        : '';

      if (aiStatus === 'thinking') {
        char.workStatus = 'Focused';
        char.currentActivity = shortTitle ? `AI thinking: ${shortTitle}` : 'AI thinking through next task';
        continue;
      }
      if (aiStatus === 'working') {
        char.workStatus = 'Focused';
        char.currentActivity = shortTitle ? `AI working: ${shortTitle}` : 'AI working on deliverable';
        continue;
      }
      if (aiStatus === 'waiting_quota') {
        char.workStatus = 'Taking Break';
        char.currentActivity = 'Waiting AI quota (Rp0 guard)';
        continue;
      }
      if (aiStatus === 'failed') {
        char.currentActivity = 'AI execution failed — task preserved';
        continue;
      }
      if (aiStatus === 'awaiting_review') {
        char.workStatus = 'Focused';
        char.currentActivity = shortTitle ? `Awaiting review: ${shortTitle}` : 'Awaiting supervisor review';
        continue;
      }

      const contentOverlay = this.contentActivityByEmployee.get(char.profile.id);
      if (contentOverlay) {
        char.workStatus = contentOverlay.workStatus;
        char.currentActivity = contentOverlay.activity;
        continue;
      }

      if (overlay && (char.state === 'WORKING' || char.state === 'THINKING' || char.state === 'READING')) {
        if (overlay.status === 'Revision') {
          char.workStatus = 'Focused';
          char.currentActivity = `Revising: ${shortTitle}`;
        } else if (overlay.status === 'Under Review' || overlay.status === 'Awaiting Approval') {
          char.workStatus = 'Focused';
          char.currentActivity = `Waiting review: ${shortTitle}`;
        } else if (overlay.status === 'Assigned') {
          char.workStatus = 'Focused';
          char.currentActivity = `Starting task: ${shortTitle}`;
        } else if (overlay.status === 'In Progress') {
          char.workStatus = 'Focused';
          char.currentActivity = `Working on: ${shortTitle}`;
        } else if (overlay.status === 'Completed') {
          char.workStatus = 'Wrapping Up';
          char.currentActivity = `Completed: ${shortTitle}`;
        }
      }
    }
  }

  private createBaseRuntime(
    profile: CharacterProfile,
    pos: [number, number, number],
    yaw: number,
    energy: number,
  ): CharacterRuntime {
    return {
      profile,
      state: 'IDLE',
      posture: 'standing',
      workStatus: 'Focused',
      currentActivity: 'Ready at office',
      currentLocation: getZoneAtPosition(pos[0], pos[2]),
      energy,
      carryItem: 'none',
      x: pos[0],
      y: pos[1],
      z: pos[2],
      yaw,
      walkPhase: 0,
      isMoving: false,
      waypoints: [],
      waypointIndex: 0,
      reservedSlotId: null,
      activeSeatSlotId: null,
      leavingSeatId: null,
      activeSeatAnchor: null,
      seatDocked: false,
      blockedTimer: 0,
      partnerId: null,
      targetIntent: 'idle',
      stateTimer: 3,
      nextDecisionIn: 0.25,
      cooldownTalk: 8 + this.rand() * 10,
    };
  }

  public step(dt: number): void {
    const totalDt = Math.min(dt, 0.25);
    if (totalDt <= 0) return;

    const subSteps = Math.max(1, Math.ceil(totalDt / 0.045));
    const stepDt = totalDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      // Advance virtual clock (1.5 virtual minutes per simulation second)
      this.virtualMinutes += stepDt * 1.5;
      if (this.virtualMinutes >= 1075) {
        this.virtualMinutes = 515; // Next morning 08:35 AM
        this.dayCount += 1;
        this.startMorningShift();
      }

      this.meetingCooldown = Math.max(0, this.meetingCooldown - stepDt);

      // 1. Movement & seat docking
      for (let i = 0; i < this.characters.length; i++) {
        stepCharacterMovement(this.characters[i], this.characters, i, this.slots, stepDt, (c) =>
          this.onArriveAtDestination(c),
        );
      }

      // 2. Spontaneous Meeting Room huddle
      if (this.meetingCooldown <= 0 && this.virtualMinutes >= 570 && this.virtualMinutes < 990) {
        this.tryOrganizeMeeting();
        this.meetingCooldown = 36 + this.rand() * 20;
      }

      // 3. Energy & autonomous behavior evaluation
      for (const char of this.characters) {
        this.updateCharacterState(char, stepDt);
      }
    }
  }

  private startMorningShift(): void {
    const entrance = getSlotById(this.slots, 'entrance_door')!;
    this.characters.forEach((char, idx) => {
      releaseSlotsForCharacter(this.slots, char);
      char.energy = 85 + this.rand() * 14;
      char.carryItem = 'none';
      char.partnerId = null;
      char.leavingSeatId = null;
      char.blockedTimer = 0;
      char.x = entrance.approachPos[0] + ((idx % 3) - 1) * 0.55;
      char.z = entrance.approachPos[2] - Math.floor(idx / 3) * 0.55;
      char.y = getFloorHeightAt(char.x, char.z);
      char.yaw = Math.PI;
      char.state = 'IDLE';
      char.posture = 'standing';
      char.workStatus = 'Arriving';
      char.currentActivity = 'Arriving for morning shift';
      char.stateTimer = 0.8 + idx * 1.1;
    });
  }

  private tryOrganizeMeeting(): void {
    const available = this.characters.filter(
      (c) =>
        (c.state === 'WORKING' || c.state === 'THINKING' || c.state === 'IDLE') &&
        c.energy > 45 &&
        c.profile.homeDeskSlotId !== 'reception_desk',
    );
    if (available.length < 2) return;

    available.sort((a, b) => {
      const scoreA = a.profile.personality === 'social' || a.profile.personality === 'diligent' ? 0 : 1;
      const scoreB = b.profile.personality === 'social' || b.profile.personality === 'diligent' ? 0 : 1;
      return scoreA - scoreB;
    });

    const attendees = available.slice(0, Math.min(3, available.length));
    for (const char of attendees) {
      const seat = findFreeSlot(this.slots, 'meeting_seat', this.rand);
      if (!seat) break;
      char.carryItem = 'document';
      navigateCharacterToSlot(
        this.slots,
        char,
        seat,
        'WALKING',
        'In Meeting',
        'Heading to Meeting Room',
        'meeting',
      );
    }
  }

  private onArriveAtDestination(char: CharacterRuntime): void {
    const slot = getSlotById(this.slots, char.reservedSlotId);

    if (char.targetIntent === 'exit') {
      char.state = 'IDLE';
      char.posture = 'standing';
      char.workStatus = 'Wrapping Up';
      char.currentActivity = 'Finished shift, ready to leave';
      char.carryItem = 'none';
      char.stateTimer = 30;
      return;
    }

    if (char.targetIntent === 'talk' && char.partnerId) {
      const partner = this.characters.find((c) => c.profile.id === char.partnerId);
      if (partner && !partner.isMoving) {
        char.state = 'TALKING';
        char.posture = 'talking';
        char.workStatus = 'Collaborating';
        char.currentActivity = `Chatting with ${partner.profile.name}`;
        char.stateTimer = 7 + this.rand() * 5;

        if (partner.state === 'IDLE' || partner.state === 'READING' || partner.state === 'THINKING') {
          partner.state = 'TALKING';
          partner.posture = 'talking';
          partner.workStatus = 'Collaborating';
          partner.partnerId = char.profile.id;
          partner.currentActivity = `Chatting with ${char.profile.name}`;
          partner.stateTimer = char.stateTimer;
        }
        return;
      }
      char.partnerId = null;
      char.state = 'IDLE';
      char.posture = 'standing';
      char.stateTimer = 1.5;
      return;
    }

    if (!slot) {
      char.state = 'IDLE';
      char.posture = 'standing';
      char.stateTimer = 2.5;
      return;
    }

    if (slot.type === 'desk_seat') {
      char.activeSeatSlotId = slot.id;
      char.activeSeatAnchor = slot.seatAnchor ?? null;
      char.seatDocked = false;
      char.reservedSlotId = null;
      char.carryItem = 'none';
      const doReading = char.profile.personality === 'quiet' && this.rand() < 0.3;
      char.state = doReading ? 'READING' : 'WORKING';
      char.posture = doReading ? 'reading' : 'typing';
      char.workStatus = 'Focused';
      char.currentActivity = doReading
        ? 'Reading project notes at desk'
        : char.profile.personality === 'creative'
          ? 'Designing on dual monitors'
          : 'Typing at computer';
      char.stateTimer = char.profile.personality === 'diligent' ? 18 + this.rand() * 10 : 12 + this.rand() * 8;
      return;
    }

    if (slot.type === 'meeting_seat') {
      char.activeSeatSlotId = slot.id;
      char.activeSeatAnchor = slot.seatAnchor ?? null;
      char.seatDocked = false;
      char.reservedSlotId = null;
      char.state = 'MEETING';
      char.posture = 'talking';
      char.workStatus = 'In Meeting';
      char.currentActivity = 'Discussing project plan in Meeting Room';
      char.stateTimer = 13 + this.rand() * 6;
      return;
    }

    if (slot.type === 'coffee_machine') {
      char.state = 'DRINKING';
      char.posture = 'drinking';
      char.workStatus = 'Taking Break';
      char.currentActivity = 'Brewing coffee at espresso machine';
      char.carryItem = 'coffee';
      char.stateTimer = 4.5;
      return;
    }

    if (slot.type === 'sofa_seat') {
      char.activeSeatSlotId = slot.id;
      char.activeSeatAnchor = slot.seatAnchor ?? null;
      char.seatDocked = false;
      char.reservedSlotId = null;
      char.state = 'RESTING';
      char.posture = char.carryItem === 'coffee' ? 'drinking' : 'sitting';
      char.workStatus = 'Recharging';
      char.currentActivity = char.carryItem === 'coffee' ? 'Drinking coffee on Break Room sofa' : 'Resting on sofa';
      char.stateTimer = 10 + this.rand() * 5;
      return;
    }

    if (slot.type === 'bookshelf') {
      char.state = 'READING';
      char.posture = 'reading';
      char.workStatus = 'Focused';
      char.carryItem = 'document';
      char.currentActivity = 'Reading reference material';
      char.stateTimer = 7 + this.rand() * 5;
      return;
    }

    if (slot.type === 'whiteboard' || slot.type === 'moodboard') {
      char.state = 'THINKING';
      char.posture = 'reading';
      char.workStatus = 'Focused';
      char.currentActivity = slot.type === 'moodboard' ? 'Reviewing design moodboard' : 'Mapping ideas on whiteboard';
      char.stateTimer = 7 + this.rand() * 4;
      return;
    }

    if (slot.type === 'storage_shelf') {
      char.state = 'IDLE';
      char.posture = 'standing';
      char.workStatus = 'Focused';
      char.carryItem = 'document';
      char.currentActivity = 'Organizing office supplies';
      char.stateTimer = 6 + this.rand() * 4;
      return;
    }
  }

  private updateCharacterState(char: CharacterRuntime, dt: number): void {
    char.cooldownTalk = Math.max(0, char.cooldownTalk - dt);
    updateCharacterEnergy(char, dt);

    if (char.isMoving) return;

    char.stateTimer -= dt;
    char.nextDecisionIn -= dt;

    if (isCharacterTired(char)) {
      char.state = 'TIRED';
      char.posture = 'standing';
      char.workStatus = 'Taking Break';
      char.currentActivity = 'Feeling tired, wrapping up desk task';
      char.stateTimer = 1.4;
      return;
    }

    if (char.stateTimer > 0 && char.nextDecisionIn > 0) {
      return;
    }

    char.nextDecisionIn = 0.4;
    if (char.stateTimer > 0) return;

    this.chooseNextAction(char);
  }

  private chooseNextAction(char: CharacterRuntime): void {
    // End-of-day wrap up (17:15 onward)
    if (this.virtualMinutes >= 1035) {
      if (char.targetIntent !== 'exit') {
        const door = getSlotById(this.slots, 'entrance_door');
        if (door) {
          char.carryItem = 'document';
          navigateCharacterToPoint(
            this.slots,
            char,
            [door.approachPos[0] + (this.rand() - 0.5) * 1.1, 0, door.approachPos[2] - 0.5],
            'WALKING',
            'Wrapping Up',
            'Tidying documents and heading out',
            'exit',
          );
          return;
        }
      }
      char.stateTimer = 10;
      return;
    }

    // Tired -> walk to coffee machine or break room sofa
    if (char.state === 'TIRED') {
      const coffeeSlot = findFreeSlot(this.slots, 'coffee_machine', this.rand);
      if (coffeeSlot) {
        navigateCharacterToSlot(
          this.slots,
          char,
          coffeeSlot,
          'WALKING_TO_BREAK_ROOM',
          'Taking Break',
          'Walking to Break Room coffee machine',
          'coffee',
        );
        return;
      }
      const sofa = findFreeSlot(this.slots, 'sofa_seat', this.rand);
      if (sofa) {
        navigateCharacterToSlot(
          this.slots,
          char,
          sofa,
          'WALKING_TO_BREAK_ROOM',
          'Taking Break',
          'Walking to Break Room sofa',
          'rest',
        );
        return;
      }
    }

    // Finished brewing coffee -> sit on Break Room sofa
    if (char.state === 'DRINKING') {
      const sofa = findFreeSlot(this.slots, 'sofa_seat', this.rand, [
        'break_sofa_w1',
        'break_sofa_w2',
        'break_sofa_n1',
        'break_sofa_n2',
      ]);
      if (sofa) {
        navigateCharacterToSlot(
          this.slots,
          char,
          sofa,
          'WALKING_TO_BREAK_ROOM',
          'Recharging',
          'Finding a Break Room sofa',
          'rest',
        );
        return;
      }
      char.state = 'RESTING';
      char.posture = 'drinking';
      char.workStatus = 'Recharging';
      char.currentActivity = 'Drinking coffee in Break Room';
      char.stateTimer = 8;
      return;
    }

    // Resting -> recover energy before returning to workstation
    if (char.state === 'RESTING') {
      if (!isCharacterRested(char)) {
        char.stateTimer = 3.5;
        return;
      }
      char.carryItem = 'none';
      const homeDesk = getSlotById(this.slots, char.profile.homeDeskSlotId);
      if (homeDesk && (homeDesk.occupiedBy === null || homeDesk.occupiedBy === char.profile.id)) {
        navigateCharacterToSlot(
          this.slots,
          char,
          homeDesk,
          'RETURNING_TO_WORK',
          'Focused',
          'Refreshed, returning to desk',
          'work',
        );
        return;
      }
    }

    // After chat or meeting -> return to desk
    if (char.state === 'TALKING' || char.state === 'MEETING') {
      char.partnerId = null;
      char.carryItem = 'none';
      const homeDesk = getSlotById(this.slots, char.profile.homeDeskSlotId);
      if (homeDesk && homeDesk.occupiedBy === null) {
        navigateCharacterToSlot(
          this.slots,
          char,
          homeDesk,
          'RETURNING_TO_WORK',
          'Focused',
          'Returning to workstation',
          'work',
        );
        return;
      }
    }

    const r = this.rand();
    const p = char.profile.personality;

    // Personality-weighted social chats
    const chatChance = p === 'social' ? 0.42 : p === 'active' ? 0.28 : p === 'creative' ? 0.2 : 0.1;
    if (char.cooldownTalk <= 0 && r < chatChance) {
      const candidate = this.findTalkPartner(char);
      if (candidate) {
        char.cooldownTalk = 22 + this.rand() * 14;
        char.partnerId = candidate.profile.id;
        const standSpot = resolveTalkApproachPoint(this.slots, candidate);
        navigateCharacterToPoint(
          this.slots,
          char,
          standSpot,
          'WALKING',
          'Collaborating',
          `Walking to chat with ${candidate.profile.name}`,
          'talk',
        );
        return;
      }
    }

    // Personality-weighted facility visits
    const browseChance = p === 'active' ? 0.45 : p === 'creative' ? 0.38 : p === 'quiet' ? 0.34 : 0.22;
    if (r < chatChance + browseChance && char.profile.preferredSecondarySlotIds.length > 0) {
      const targetId =
        char.profile.preferredSecondarySlotIds[Math.floor(this.rand() * char.profile.preferredSecondarySlotIds.length)];
      const secondary = getSlotById(this.slots, targetId);
      if (secondary && secondary.occupiedBy === null) {
        char.carryItem = secondary.type === 'bookshelf' || secondary.type === 'storage_shelf' ? 'document' : 'none';
        navigateCharacterToSlot(
          this.slots,
          char,
          secondary,
          'WALKING',
          'Focused',
          secondary.type === 'bookshelf'
            ? 'Walking to bookshelf'
            : secondary.type === 'storage_shelf'
              ? 'Checking Storage Area'
              : secondary.type === 'moodboard'
                ? 'Inspecting studio moodboard'
                : 'Checking Meeting Room whiteboard',
          'browse',
        );
        return;
      }
    }

    // Optional mid-shift coffee break when energy dips below 65
    if (char.energy < 65 && this.rand() < 0.25) {
      const coffeeSlot = findFreeSlot(this.slots, 'coffee_machine', this.rand);
      if (coffeeSlot) {
        navigateCharacterToSlot(
          this.slots,
          char,
          coffeeSlot,
          'WALKING_TO_BREAK_ROOM',
          'Taking Break',
          'Walking to Break Room for coffee',
          'coffee',
        );
        return;
      }
    }

    // Desk activities: typing, writing notes, reading documents, or thinking
    const homeDesk = getSlotById(this.slots, char.profile.homeDeskSlotId);
    if (char.activeSeatSlotId === char.profile.homeDeskSlotId) {
      const modeRoll = this.rand();
      if (modeRoll < 0.22) {
        char.state = 'THINKING';
        char.posture = 'reading';
        char.workStatus = 'Focused';
        char.currentActivity = 'Thinking through next task';
        char.stateTimer = 5 + this.rand() * 4;
      } else if (modeRoll < 0.44) {
        char.state = 'READING';
        char.posture = 'reading';
        char.workStatus = 'Focused';
        char.currentActivity = modeRoll < 0.33 ? 'Writing notes at desk' : 'Reading documents at desk';
        char.stateTimer = 6 + this.rand() * 4;
      } else {
        char.state = 'WORKING';
        char.posture = 'typing';
        const overlay = this.taskOverlayByEmployee.get(char.profile.id);
        if (overlay) {
          const shortTitle = overlay.title.length > 34 ? `${overlay.title.slice(0, 32)}…` : overlay.title;
          char.workStatus = overlay.status === 'Completed' ? 'Wrapping Up' : 'Focused';
          char.currentActivity =
            overlay.status === 'Revision'
              ? `Revising: ${shortTitle}`
              : overlay.status === 'Under Review' || overlay.status === 'Awaiting Approval'
                ? `Waiting review: ${shortTitle}`
                : overlay.status === 'Completed'
                  ? `Completed: ${shortTitle}`
                  : `Working on: ${shortTitle}`;
        } else {
          char.workStatus = 'Focused';
          char.currentActivity =
            p === 'creative'
              ? 'Designing on dual monitors'
              : p === 'diligent'
                ? 'Deep focus at computer'
                : 'Typing at workstation';
        }
        char.stateTimer = 10 + this.rand() * 8;
      }
      return;
    }

    if (homeDesk && homeDesk.occupiedBy === null) {
      navigateCharacterToSlot(
        this.slots,
        char,
        homeDesk,
        'RETURNING_TO_WORK',
        'Focused',
        'Returning to workstation',
        'work',
      );
      return;
    }

    char.state = 'IDLE';
    char.posture = 'idle';
    char.stateTimer = 3;
  }

  private findTalkPartner(requester: CharacterRuntime): CharacterRuntime | undefined {
    const candidates = this.characters.filter(
      (c) =>
        c.profile.id !== requester.profile.id &&
        !c.isMoving &&
        c.state !== 'TIRED' &&
        c.state !== 'MEETING' &&
        c.state !== 'TALKING' &&
        c.currentLocation !== 'director',
    );
    if (candidates.length === 0) return undefined;
    return candidates[Math.floor(this.rand() * candidates.length)];
  }

  public getFormattedClock(): { time: string; period: string } {
    const mins = Math.floor(this.virtualMinutes) % 1440;
    const h24 = Math.floor(mins / 60);
    const m = mins % 60;
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const period = h24 < 12 ? 'Morning' : h24 < 17 ? 'Afternoon' : 'Wrap-up';
    return {
      time: `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`,
      period,
    };
  }

  public getSnapshots(): CharacterSnapshot[] {
    return this.characters.map((c) => {
      const zoneInfo = ZONE_MAP.get(c.currentLocation);
      return {
        id: c.profile.id,
        employeeId: c.profile.employeeId ?? c.profile.id,
        name: c.profile.name,
        role: c.profile.role,
        department: c.profile.department,
        personality: c.profile.personality,
        personalityLabel: c.profile.personalityLabel,
        outfitLabel: c.profile.outfit.label,
        state: c.state,
        workStatus: c.workStatus,
        currentActivity: c.currentActivity,
        currentLocation: c.currentLocation,
        currentLocationName: zoneInfo ? zoneInfo.name : 'Office Corridor',
        energy: Math.round(c.energy),
        carryItem: c.carryItem,
        accentColor: c.profile.outfit.topColor,
        activeTaskId: c.activeTaskId ?? null,
        activeTaskTitle: c.activeTaskTitle ?? null,
        activeTaskStatus: c.activeTaskStatus ?? null,
        aiStatus: c.aiStatus ?? 'idle',
      };
    });
  }
}
