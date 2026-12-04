import {
  buildContentManagerSpec,
  WRITER_PERSONA_SPECS,
} from '../../content/data/writerPersonas';
import { ZoneId } from '../../scene/constants/officeData';
import { CharacterAppearance, CharacterOutfit, PersonalityTrait } from '../../simulation/types';
import {
  APPEARANCE_PRESETS,
  DESK_SLOT_OPTIONS,
  OUTFIT_PRESETS,
  PERSONALITY_OPTIONS,
  SECONDARY_SLOT_BY_ZONE,
} from '../data/defaultOrganization';
import {
  CompanyConfig,
  Division,
  EmployeeRecord,
  EmployeeRoleTier,
  OrganizationMutationResult,
  OrganizationState,
  OrgRoleTier,
  OwnerProfile,
  RoleVisibilityScope,
} from '../types';

function makeId(prefix: string, seedName: string): string {
  const slug = seedName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}_${slug || 'item'}_${rand}`;
}

function containsDirectorKeyword(title: string): boolean {
  const lower = title.toLowerCase();
  return lower.includes('director') || lower.includes('direktur');
}

function pickDeskSlotForZone(zoneId: ZoneId, employees: EmployeeRecord[], excludeId?: string): string {
  const used = new Set(employees.filter((e) => e.id !== excludeId && e.isActive).map((e) => e.homeDeskSlotId));
  const zoneDesk = DESK_SLOT_OPTIONS.find((d) => d.zoneId === zoneId && !used.has(d.id));
  if (zoneDesk) return zoneDesk.id;
  const anyFreeDesk = DESK_SLOT_OPTIONS.find((d) => d.id !== 'director_desk' && !used.has(d.id));
  if (anyFreeDesk) return anyFreeDesk.id;
  return DESK_SLOT_OPTIONS.find((d) => d.zoneId === zoneId)?.id ?? 'ws_nw';
}

/**
 * Enforces structural hierarchy invariants across the entire organization:
 * - Locked Owner approval governance policies
 * - Exactly 1 Central Director (divisionId = null, supervisorId = owner.id)
 * - Every Division has at most 1 Manager (reports directly to Central Director)
 * - Every Employee reports to their Division's Manager (or Central Director if vacant)
 */
export function reconcileOrganizationHierarchy(input: OrganizationState): OrganizationState {
  // Safe additive migration from schemaVersion 1 -> 2: ensure Product Researcher exists in Research division
  let workingEmployees = input.employees;
  let workingDivisions = input.divisions;
  let nextSchemaVersion = input.schemaVersion ?? 1;
  if (nextSchemaVersion < 2) {
    const hasResearchDiv = workingDivisions.some((d) => d.id === 'div_research');
    const hasProductResearcher = workingEmployees.some(
      (e) =>
        e.id === 'rina' ||
        e.title.toLowerCase().includes('product researcher'),
    );
    if (hasResearchDiv && !hasProductResearcher) {
      const researchMgr = workingEmployees.find(
        (e) => e.divisionId === 'div_research' && e.roleTier === 'division_manager',
      );
      const deskId = pickDeskSlotForZone('workspace', workingEmployees);
      const now = Date.now();
      const researcherRecord: EmployeeRecord = {
        id: 'rina',
        name: 'Rina Hartono',
        title: 'Product Researcher',
        roleTier: 'employee',
        divisionId: 'div_research',
        supervisorId: researchMgr?.id ?? 'arjun',
        jobDescription:
          'Autonomous Shopee Affiliate Product Researcher inside Research & Intelligence who discovers candidate products, gathers lawful verifiable product metadata, benchmarks competitors, identifies customer pain points & content hooks, compiles comprehensive Research Dossiers, and submits findings to the Research Division Manager.',
        personality: 'active',
        personalityLabel: 'Analytical & Methodical',
        communicationStyle: 'Evidence-first, source-labeled, clear pros/cons/risks reporting',
        skills: [
          'Shopee Product Discovery',
          'Data Provenance Auditing',
          'Affiliate Commission Analysis',
          'Competitor Benchmarking',
          'Consumer Pain-Point Mining',
          'Research Dossier Writing',
        ],
        workInstructions:
          'Operate as Product Researcher under the Research Division Manager. Work autonomously only within assigned product research tasks. Strictly separate Verified Fact, User Provided, Public Source, AI Inference, and Unknown; NEVER fabricate prices, sales, commissions, ratings, reviews, trends, or competitor metrics. Mark missing data explicitly as "Tidak tersedia" or "Belum diverifikasi". You are strictly forbidden from approving your own products, altering Owner approval statuses, producing final content before Owner product approval, publishing any content, or accessing other divisions.',
        responsibilities: [
          'Discover and record Shopee Affiliate product candidates via URL, manual entry, CSV dashboard import, and lawful public metadata',
          'Analyze product fundamentals, demand signals, commissions, competition, customer pain points, content angles, and risks',
          'Compile structured 22-section Research Dossiers and compare top candidates transparently',
          'Report scored candidates and target shortfall explanations honestly to the Research Division Manager',
        ],
        isActive: true,
        homeDeskSlotId: workingEmployees.some((e) => e.homeDeskSlotId === 'ws_se') ? deskId : 'ws_se',
        preferredSecondarySlotIds: ['research_bookshelf', 'meeting_whiteboard'],
        outfit: OUTFIT_PRESETS[7] ?? OUTFIT_PRESETS[5],
        appearance: { skinColor: '#e7be9c', hairColor: '#2c2524', hairStyle: 'ponytail' },
        createdAt: now,
        updatedAt: now,
      };
      workingEmployees = [...workingEmployees, researcherRecord];
    }
    nextSchemaVersion = 2;
  }

  // Safe additive migration from schemaVersion 2 -> 3 (Phase 3.5 Content Production):
  // - Updates Content Manager (Sora) and div_creative zone
  // - Updates Writer 1 & Writer 2 in-place if present (never duplicating) and adds Writer 3
  if (nextSchemaVersion < 3) {
    const now = Date.now();
    const contentDiv = workingDivisions.find((d) => d.id === 'div_creative');
    if (contentDiv) {
      workingDivisions = workingDivisions.map((d) =>
        d.id === 'div_creative'
          ? {
              ...d,
              zoneId: 'content_production' as ZoneId,
              description:
                'Content Production Division shaping editorial briefs, parallel 3-Writer Threads series (aff_1), quality audits, and Owner-gated content.',
              updatedAt: now,
            }
          : d,
      );

      const contentMgr = workingEmployees.find(
        (e) => e.divisionId === 'div_creative' && e.roleTier === 'division_manager',
      );
      const mgrSpec = buildContentManagerSpec(now);
      if (contentMgr) {
        workingEmployees = workingEmployees.map((e) =>
          e.id === contentMgr.id
            ? {
                ...e,
                ...mgrSpec,
              }
            : e,
        );
      }

      const managerId = contentMgr?.id ?? 'sora';
      const writerMatchers: Record<string, RegExp> = {
        writer_1: /writer\s*1|curious\s*mind/i,
        writer_2: /writer\s*2|storyteller/i,
        writer_3: /writer\s*3|insight\s*hunter/i,
      };

      for (const spec of WRITER_PERSONA_SPECS) {
        const matcher = writerMatchers[spec.employeeId];
        const existingIdx = workingEmployees.findIndex(
          (e) =>
            e.id === spec.employeeId ||
            (e.divisionId === 'div_creative' &&
              e.roleTier === 'employee' &&
              (matcher.test(e.title) || matcher.test(e.name))),
        );

        if (existingIdx >= 0) {
          const prev = workingEmployees[existingIdx];
          workingEmployees = workingEmployees.map((e, idx) =>
            idx === existingIdx
              ? {
                  ...prev,
                  name: spec.displayName,
                  title: spec.title,
                  divisionId: 'div_creative',
                  supervisorId: managerId,
                  jobDescription: spec.jobDescription,
                  personality: spec.personalityTrait,
                  personalityLabel: spec.personalityLabel,
                  communicationStyle: spec.communicationStyle,
                  skills: [...spec.expertise],
                  workInstructions: spec.workInstructions,
                  responsibilities: [...spec.responsibilities],
                  homeDeskSlotId: spec.homeDeskSlotId,
                  preferredSecondarySlotIds: ['content_taskboard', 'content_rev_1'],
                  outfit: { ...spec.outfit },
                  appearance: { ...spec.appearance },
                  isActive: true,
                  updatedAt: now,
                }
              : e,
          );
        } else {
          workingEmployees = [
            ...workingEmployees,
            {
              id: spec.employeeId,
              name: spec.displayName,
              title: spec.title,
              roleTier: 'employee',
              divisionId: 'div_creative',
              supervisorId: managerId,
              jobDescription: spec.jobDescription,
              personality: spec.personalityTrait,
              personalityLabel: spec.personalityLabel,
              communicationStyle: spec.communicationStyle,
              skills: [...spec.expertise],
              workInstructions: spec.workInstructions,
              responsibilities: [...spec.responsibilities],
              isActive: true,
              homeDeskSlotId: spec.homeDeskSlotId,
              preferredSecondarySlotIds: ['content_taskboard', 'content_rev_1'],
              outfit: { ...spec.outfit },
              appearance: { ...spec.appearance },
              createdAt: now,
              updatedAt: now,
            },
          ];
        }
      }
    }
    nextSchemaVersion = 3;
  }

  const ownerId = input.owner.id;
  const centralDirector = workingEmployees.find((e) => e.roleTier === 'central_director') ?? workingEmployees[0];
  const centralDirectorId = centralDirector ? centralDirector.id : ownerId;

  const validDivisionIds = new Set(workingDivisions.map((d) => d.id));
  const fallbackDivisionId = workingDivisions[0]?.id ?? null;

  // Enforce max 1 Central Director and valid division assignments
  let seenDirector = false;
  const normalizedEmployees: EmployeeRecord[] = workingEmployees.map((emp) => {
    let tier = emp.roleTier;
    if (tier === 'central_director') {
      if (seenDirector) {
        tier = 'employee';
      } else {
        seenDirector = true;
      }
    }

    let divId = emp.divisionId;
    if (tier === 'central_director') {
      divId = null;
    } else if (!divId || !validDivisionIds.has(divId)) {
      divId = fallbackDivisionId;
    }

    // Safe migration: update legacy Central Director display name & Employee ID to "Eteng Wowi"
    // while strictly preserving internal primary key ('elena'), skills, personality, prompts, outfit, and position.
    let migratedName = emp.name;
    let migratedEmployeeId = emp.employeeId;
    if (tier === 'central_director' && emp.id === 'elena') {
      if (migratedName.trim() === 'Elena Vance' || !migratedName.trim()) {
        migratedName = 'Eteng Wowi';
      }
      if (!migratedEmployeeId || migratedEmployeeId.trim() === 'Elena Vance' || migratedEmployeeId.trim() === 'elena') {
        migratedEmployeeId = 'Eteng Wowi';
      }
    }

    return {
      ...emp,
      name: migratedName,
      employeeId: migratedEmployeeId,
      roleTier: tier,
      divisionId: divId,
      skills: emp.skills.filter((s) => s.trim().length > 0),
      responsibilities: emp.responsibilities.filter((r) => r.trim().length > 0),
    };
  });

  // Sync 1 Manager per Division
  const managerByDivision = new Map<string, string>();
  for (const div of workingDivisions) {
    const explicitManager = normalizedEmployees.find(
      (e) => e.roleTier === 'division_manager' && e.divisionId === div.id,
    );
    if (explicitManager) {
      managerByDivision.set(div.id, explicitManager.id);
    } else if (div.managerId) {
      const candidate = normalizedEmployees.find((e) => e.id === div.managerId && e.divisionId === div.id);
      if (candidate && candidate.roleTier !== 'central_director') {
        candidate.roleTier = 'division_manager';
        managerByDivision.set(div.id, candidate.id);
      }
    }
  }

  // Demote duplicate division_managers inside the same division if any leaked in
  for (const emp of normalizedEmployees) {
    if (emp.roleTier === 'division_manager' && emp.divisionId) {
      if (managerByDivision.get(emp.divisionId) !== emp.id) {
        emp.roleTier = 'employee';
      }
    }
  }

  const syncedDivisions: Division[] = workingDivisions.map((div) => ({
    ...div,
    managerId: managerByDivision.get(div.id) ?? null,
  }));

  // Compute strict reporting supervisorId: Owner -> Central Director -> Division Manager -> Employee
  const finalEmployees: EmployeeRecord[] = normalizedEmployees.map((emp) => {
    let supervisorId = centralDirectorId;
    if (emp.roleTier === 'central_director') {
      supervisorId = ownerId;
    } else if (emp.roleTier === 'division_manager') {
      supervisorId = centralDirectorId;
    } else if (emp.divisionId) {
      const divMgr = managerByDivision.get(emp.divisionId);
      supervisorId = divMgr && divMgr !== emp.id ? divMgr : centralDirectorId;
    }
    return {
      ...emp,
      supervisorId,
    };
  });

  return {
    ...input,
    schemaVersion: nextSchemaVersion,
    company: {
      ...input.company,
      approvalPolicies: {
        productApprovalBeforeContent: true,
        writingApprovalBeforePublish: true,
        forbidAutoPublishWithoutOwner: true,
      },
    },
    divisions: syncedDivisions,
    employees: finalEmployees,
  };
}

export function updateCompanyAndOwner(
  state: OrganizationState,
  companyPatch: Partial<Pick<CompanyConfig, 'name' | 'tagline' | 'description'>>,
  ownerPatch: Partial<Pick<OwnerProfile, 'name' | 'title' | 'decisionMandate'>>,
): OrganizationMutationResult {
  const now = Date.now();
  const nextName = companyPatch.name?.trim();
  const nextOwnerName = ownerPatch.name?.trim();
  if (companyPatch.name !== undefined && !nextName) {
    return { ok: false, state, error: 'Company name cannot be empty.' };
  }
  if (ownerPatch.name !== undefined && !nextOwnerName) {
    return { ok: false, state, error: 'Owner name cannot be empty.' };
  }

  const nextState = reconcileOrganizationHierarchy({
    ...state,
    company: {
      ...state.company,
      ...companyPatch,
      name: nextName ?? state.company.name,
      updatedAt: now,
    },
    owner: {
      ...state.owner,
      ...ownerPatch,
      name: nextOwnerName ?? state.owner.name,
      updatedAt: now,
    },
  });
  return { ok: true, state: nextState };
}

export interface DivisionInput {
  name: string;
  code: string;
  description: string;
  accentColor: string;
  zoneId: ZoneId;
  managerId?: string | null;
  isActive?: boolean;
}

export function createDivision(state: OrganizationState, input: DivisionInput): OrganizationMutationResult {
  const name = input.name.trim();
  const code = input.code.trim().toUpperCase().slice(0, 5);
  if (!name) return { ok: false, state, error: 'Division name is required.' };
  if (!code) return { ok: false, state, error: 'Division short code is required.' };

  if (state.divisions.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, state, error: `Division "${name}" already exists.` };
  }

  const now = Date.now();
  const newDiv: Division = {
    id: makeId('div', name),
    name,
    code,
    description: input.description.trim() || `${name} division operations.`,
    accentColor: input.accentColor,
    zoneId: input.zoneId,
    managerId: null,
    isActive: input.isActive ?? true,
    createdAt: now,
    updatedAt: now,
  };

  let nextEmployees = state.employees.map((e) => ({ ...e }));
  if (input.managerId) {
    const target = nextEmployees.find((e) => e.id === input.managerId);
    if (!target) return { ok: false, state, error: 'Selected manager not found.' };
    if (target.roleTier === 'central_director') {
      return {
        ok: false,
        state,
        error: 'The Central Director cannot be assigned as a Division Manager. There is only one Central Director for the whole company.',
      };
    }
    target.divisionId = newDiv.id;
    target.roleTier = 'division_manager';
    target.updatedAt = now;
    newDiv.managerId = target.id;
  }

  const nextState = reconcileOrganizationHierarchy({
    ...state,
    divisions: [...state.divisions, newDiv],
    employees: nextEmployees,
  });
  return { ok: true, state: nextState };
}

export function updateDivision(
  state: OrganizationState,
  divisionId: string,
  patch: Partial<DivisionInput>,
): OrganizationMutationResult {
  const existing = state.divisions.find((d) => d.id === divisionId);
  if (!existing) return { ok: false, state, error: 'Division not found.' };

  const name = patch.name !== undefined ? patch.name.trim() : existing.name;
  const code = patch.code !== undefined ? patch.code.trim().toUpperCase().slice(0, 5) : existing.code;
  if (!name) return { ok: false, state, error: 'Division name cannot be empty.' };
  if (!code) return { ok: false, state, error: 'Division code cannot be empty.' };

  if (state.divisions.some((d) => d.id !== divisionId && d.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, state, error: `Another division already uses the name "${name}".` };
  }

  const now = Date.now();
  let nextEmployees = state.employees.map((e) => ({ ...e }));

  if (patch.managerId !== undefined) {
    // Demote any previous manager of this division cleanly before assigning new one
    for (const emp of nextEmployees) {
      if (emp.divisionId === divisionId && emp.roleTier === 'division_manager' && emp.id !== patch.managerId) {
        emp.roleTier = 'employee';
        emp.updatedAt = now;
      }
    }

    if (patch.managerId) {
      const nextMgr = nextEmployees.find((e) => e.id === patch.managerId);
      if (!nextMgr) return { ok: false, state, error: 'Selected manager not found.' };
      if (nextMgr.roleTier === 'central_director') {
        return {
          ok: false,
          state,
          error: 'Central Director oversees all divisions globally and cannot serve as a Division Manager.',
        };
      }
      nextMgr.divisionId = divisionId;
      nextMgr.roleTier = 'division_manager';
      nextMgr.updatedAt = now;
    }
  }

  const nextDivisions = state.divisions.map((d) =>
    d.id === divisionId
      ? {
          ...d,
          name,
          code,
          description: patch.description !== undefined ? patch.description.trim() : d.description,
          accentColor: patch.accentColor ?? d.accentColor,
          zoneId: patch.zoneId ?? d.zoneId,
          managerId: patch.managerId !== undefined ? patch.managerId : d.managerId,
          isActive: patch.isActive !== undefined ? patch.isActive : d.isActive,
          updatedAt: now,
        }
      : d,
  );

  const nextState = reconcileOrganizationHierarchy({
    ...state,
    divisions: nextDivisions,
    employees: nextEmployees,
  });
  return { ok: true, state: nextState };
}

export function toggleDivisionActive(state: OrganizationState, divisionId: string): OrganizationMutationResult {
  const existing = state.divisions.find((d) => d.id === divisionId);
  if (!existing) return { ok: false, state, error: 'Division not found.' };

  const activeCount = state.divisions.filter((d) => d.isActive).length;
  if (existing.isActive && activeCount <= 1) {
    return { ok: false, state, error: 'At least one company division must remain active.' };
  }

  return updateDivision(state, divisionId, { isActive: !existing.isActive });
}

export interface EmployeeInput {
  employeeId?: string;
  name: string;
  title: string;
  roleTier: EmployeeRoleTier;
  divisionId: string | null;
  jobDescription: string;
  personality: PersonalityTrait;
  communicationStyle: string;
  skills: string[];
  workInstructions: string;
  responsibilities: string[];
  isActive: boolean;
  homeDeskSlotId?: string;
  outfit?: CharacterOutfit;
  appearance?: CharacterAppearance;
}

function validateEmployeeRules(
  state: OrganizationState,
  input: EmployeeInput,
  editingEmployeeId?: string,
): string | null {
  if (!input.name.trim()) return 'Employee name is required.';
  if (!input.title.trim()) return 'Job title (jabatan) is required.';
  if (!input.jobDescription.trim()) return 'Job description is required.';
  if (!input.workInstructions.trim()) return 'Per-employee work instructions are required.';
  if (input.skills.filter((s) => s.trim().length > 0).length === 0) {
    return 'Specify at least one skill for this employee.';
  }
  if (input.responsibilities.filter((r) => r.trim().length > 0).length === 0) {
    return 'Specify at least one core responsibility.';
  }

  // Enforce unique work instructions across employees
  const normalizedPrompt = input.workInstructions.trim().toLowerCase();
  const duplicatePrompt = state.employees.find(
    (e) => e.id !== editingEmployeeId && e.workInstructions.trim().toLowerCase() === normalizedPrompt,
  );
  if (duplicatePrompt) {
    return `Work instructions must be unique per employee (currently matches ${duplicatePrompt.name}).`;
  }

  const existingDirector = state.employees.find((e) => e.roleTier === 'central_director');

  if (input.roleTier === 'central_director') {
    if (existingDirector && existingDirector.id !== editingEmployeeId) {
      return `There can only be ONE Central Director for the whole company (currently ${existingDirector.name}).`;
    }
    if (!input.isActive) {
      return 'The Central Director must remain active to maintain company-wide division oversight.';
    }
  } else {
    // Prevent demoting the sole Central Director out of central_director
    if (editingEmployeeId && existingDirector?.id === editingEmployeeId) {
      return 'The company must keep exactly one Central Director. Edit their profile instead of demoting without a replacement.';
    }

    // Reject division-level Director titles
    if (containsDirectorKeyword(input.title)) {
      return 'Director titles are not allowed at division level. Use Manager or specialist titles inside divisions.';
    }

    if (!input.divisionId || !state.divisions.some((d) => d.id === input.divisionId)) {
      return 'Please assign this employee to a valid division.';
    }

    // Enforce 1 Manager per division
    if (input.roleTier === 'division_manager') {
      const currentMgr = state.employees.find(
        (e) => e.roleTier === 'division_manager' && e.divisionId === input.divisionId && e.id !== editingEmployeeId,
      );
      if (currentMgr) {
        return `This division already has a Manager (${currentMgr.name}). Change or demote the existing manager first.`;
      }
    }
  }

  return null;
}

export function createEmployee(state: OrganizationState, input: EmployeeInput): OrganizationMutationResult {
  const err = validateEmployeeRules(state, input);
  if (err) return { ok: false, state, error: err };

  const now = Date.now();
  const id = makeId('emp', input.name);
  const division = input.divisionId ? state.divisions.find((d) => d.id === input.divisionId) : undefined;
  const targetZone: ZoneId = input.roleTier === 'central_director' ? 'director' : (division?.zoneId ?? 'workspace');
  const personalityMeta = PERSONALITY_OPTIONS.find((p) => p.trait === input.personality) ?? PERSONALITY_OPTIONS[0];
  const idx = state.employees.length;

  const newRecord: EmployeeRecord = {
    id,
    employeeId: input.employeeId?.trim() || undefined,
    name: input.name.trim(),
    title: input.title.trim(),
    roleTier: input.roleTier,
    divisionId: input.roleTier === 'central_director' ? null : input.divisionId,
    supervisorId: state.owner.id,
    jobDescription: input.jobDescription.trim(),
    personality: input.personality,
    personalityLabel: personalityMeta.label,
    communicationStyle: input.communicationStyle.trim() || 'Clear, collaborative updates',
    skills: input.skills.map((s) => s.trim()).filter(Boolean),
    workInstructions: input.workInstructions.trim(),
    responsibilities: input.responsibilities.map((r) => r.trim()).filter(Boolean),
    isActive: input.isActive,
    homeDeskSlotId: input.homeDeskSlotId || pickDeskSlotForZone(targetZone, state.employees),
    preferredSecondarySlotIds: [...(SECONDARY_SLOT_BY_ZONE[targetZone] ?? ['meeting_whiteboard'])],
    outfit: input.outfit ? { ...input.outfit } : { ...OUTFIT_PRESETS[idx % OUTFIT_PRESETS.length] },
    appearance: input.appearance ? { ...input.appearance } : { ...APPEARANCE_PRESETS[idx % APPEARANCE_PRESETS.length] },
    createdAt: now,
    updatedAt: now,
  };

  const nextState = reconcileOrganizationHierarchy({
    ...state,
    employees: [...state.employees, newRecord],
  });
  return { ok: true, state: nextState };
}

export function updateEmployee(
  state: OrganizationState,
  employeeId: string,
  input: EmployeeInput,
): OrganizationMutationResult {
  const existing = state.employees.find((e) => e.id === employeeId);
  if (!existing) return { ok: false, state, error: 'Employee not found.' };

  const err = validateEmployeeRules(state, input, employeeId);
  if (err) return { ok: false, state, error: err };

  const now = Date.now();
  const division = input.divisionId ? state.divisions.find((d) => d.id === input.divisionId) : undefined;
  const targetZone: ZoneId = input.roleTier === 'central_director' ? 'director' : (division?.zoneId ?? 'workspace');
  const personalityMeta = PERSONALITY_OPTIONS.find((p) => p.trait === input.personality) ?? PERSONALITY_OPTIONS[0];

  const nextEmployees = state.employees.map((e) =>
    e.id === employeeId
      ? {
          ...e,
          employeeId:
            input.employeeId !== undefined
              ? input.employeeId.trim() || undefined
              : e.employeeId,
          name: input.name.trim(),
          title: input.title.trim(),
          roleTier: input.roleTier,
          divisionId: input.roleTier === 'central_director' ? null : input.divisionId,
          jobDescription: input.jobDescription.trim(),
          personality: input.personality,
          personalityLabel: personalityMeta.label,
          communicationStyle: input.communicationStyle.trim() || e.communicationStyle,
          skills: input.skills.map((s) => s.trim()).filter(Boolean),
          workInstructions: input.workInstructions.trim(),
          responsibilities: input.responsibilities.map((r) => r.trim()).filter(Boolean),
          isActive: input.isActive,
          homeDeskSlotId: input.homeDeskSlotId ?? e.homeDeskSlotId,
          preferredSecondarySlotIds: [...(SECONDARY_SLOT_BY_ZONE[targetZone] ?? e.preferredSecondarySlotIds)],
          outfit: input.outfit ? { ...input.outfit } : e.outfit,
          appearance: input.appearance ? { ...input.appearance } : e.appearance,
          updatedAt: now,
        }
      : e,
  );

  const nextState = reconcileOrganizationHierarchy({
    ...state,
    employees: nextEmployees,
  });
  return { ok: true, state: nextState };
}

export function moveEmployeeDivision(
  state: OrganizationState,
  employeeId: string,
  targetDivisionId: string,
): OrganizationMutationResult {
  const emp = state.employees.find((e) => e.id === employeeId);
  if (!emp) return { ok: false, state, error: 'Employee not found.' };
  if (emp.roleTier === 'central_director') {
    return { ok: false, state, error: 'The Central Director oversees the entire company and does not belong to a single division.' };
  }
  const targetDiv = state.divisions.find((d) => d.id === targetDivisionId);
  if (!targetDiv) return { ok: false, state, error: 'Target division not found.' };
  if (emp.divisionId === targetDivisionId) {
    return { ok: true, state };
  }

  // When moving a Division Manager to another division, demote to employee if target already has a Manager
  const targetHasManager = state.employees.some(
    (e) => e.divisionId === targetDivisionId && e.roleTier === 'division_manager' && e.id !== emp.id,
  );
  const nextTier: EmployeeRoleTier =
    emp.roleTier === 'division_manager' && !targetHasManager ? 'division_manager' : 'employee';

  const now = Date.now();
  const nextDesk = pickDeskSlotForZone(targetDiv.zoneId, state.employees, emp.id);
  const nextEmployees = state.employees.map((e) =>
    e.id === employeeId
      ? {
          ...e,
          divisionId: targetDivisionId,
          roleTier: nextTier,
          homeDeskSlotId: nextDesk,
          preferredSecondarySlotIds: [...(SECONDARY_SLOT_BY_ZONE[targetDiv.zoneId] ?? e.preferredSecondarySlotIds)],
          updatedAt: now,
        }
      : e,
  );

  const nextState = reconcileOrganizationHierarchy({
    ...state,
    employees: nextEmployees,
  });
  return { ok: true, state: nextState };
}

export function toggleEmployeeActive(state: OrganizationState, employeeId: string): OrganizationMutationResult {
  const emp = state.employees.find((e) => e.id === employeeId);
  if (!emp) return { ok: false, state, error: 'Employee not found.' };
  if (emp.roleTier === 'central_director' && emp.isActive) {
    return { ok: false, state, error: 'The sole Central Director cannot be deactivated.' };
  }

  const nextEmployees = state.employees.map((e) =>
    e.id === employeeId ? { ...e, isActive: !e.isActive, updatedAt: Date.now() } : e,
  );

  const nextState = reconcileOrganizationHierarchy({
    ...state,
    employees: nextEmployees,
  });
  return { ok: true, state: nextState };
}

export function getCentralDirector(state: OrganizationState): EmployeeRecord | undefined {
  return state.employees.find((e) => e.roleTier === 'central_director');
}

export function getDisplayEmployeeId(emp: Pick<EmployeeRecord, 'id' | 'employeeId'>): string {
  const custom = emp.employeeId?.trim();
  return custom && custom.length > 0 ? custom : emp.id;
}

export function getEmployeeSupervisorName(state: OrganizationState, emp: EmployeeRecord): string {
  if (emp.supervisorId === state.owner.id) {
    return `${state.owner.name} (${state.owner.title})`;
  }
  const sup = state.employees.find((e) => e.id === emp.supervisorId);
  return sup ? `${sup.name} (${sup.title})` : state.owner.name;
}

export function getDirectReports(state: OrganizationState, actorId: string): EmployeeRecord[] {
  return state.employees.filter((e) => e.supervisorId === actorId);
}

/**
 * Computes exact visibility & authority scope per hierarchy level:
 * - Owner: Full authority + mandatory product & writing approvals
 * - Central Director: Full oversight over all divisions & all employees
 * - Division Manager: Scoped strictly to their division's staff/work + communicates with Central Director
 * - Employee: Scoped to own division context, reports to Manager
 */
export function getVisibleScopeForActor(
  state: OrganizationState,
  actorId: string,
): RoleVisibilityScope {
  if (actorId === state.owner.id) {
    return {
      actorId: state.owner.id,
      actorName: state.owner.name,
      actorTier: 'owner',
      scopeTitle: 'Company-Wide Final Authority (Owner)',
      scopeSummary:
        'Full company oversight. Must approve products before content production and written deliverables before publication.',
      canApproveProductsAndPublish: true,
      canSeeAllDivisions: true,
      canCommunicateWithCentralDirector: true,
      visibleDivisions: state.divisions,
      visibleEmployees: state.employees,
    };
  }

  const actor = state.employees.find((e) => e.id === actorId);
  if (!actor || actor.roleTier === 'central_director') {
    const director = actor ?? getCentralDirector(state);
    return {
      actorId: director?.id ?? 'central_director',
      actorName: director?.name ?? 'Direktur Pusat',
      actorTier: 'central_director',
      scopeTitle: 'Central Oversight Across All Divisions (Direktur Pusat)',
      scopeSummary:
        'Single Central Director with visibility over every division, manager, and employee. Consolidates reports for the Owner.',
      canApproveProductsAndPublish: false,
      canSeeAllDivisions: true,
      canCommunicateWithCentralDirector: false,
      visibleDivisions: state.divisions,
      visibleEmployees: state.employees,
    };
  }

  const ownDivision = state.divisions.filter((d) => d.id === actor.divisionId);
  const director = getCentralDirector(state);

  if (actor.roleTier === 'division_manager') {
    const divStaff = state.employees.filter((e) => e.divisionId === actor.divisionId);
    const visibleWithDirector = director ? [director, ...divStaff] : divStaff;
    return {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: 'division_manager',
      scopeTitle: `Division Management Scope (${ownDivision[0]?.name ?? 'Unassigned'})`,
      scopeSummary:
        'Manages only staff and operations inside their assigned division, while keeping a direct reporting line to the Central Director.',
      canApproveProductsAndPublish: false,
      canSeeAllDivisions: false,
      canCommunicateWithCentralDirector: true,
      visibleDivisions: ownDivision,
      visibleEmployees: visibleWithDirector,
    };
  }

  const peers = state.employees.filter((e) => e.divisionId === actor.divisionId);
  return {
    actorId: actor.id,
    actorName: actor.name,
    actorTier: 'employee',
    scopeTitle: `Division Member Scope (${ownDivision[0]?.name ?? 'Unassigned'})`,
    scopeSummary: 'Executes division-scoped responsibilities under the Division Manager and Central Director oversight.',
    canApproveProductsAndPublish: false,
    canSeeAllDivisions: false,
    canCommunicateWithCentralDirector: false,
    visibleDivisions: ownDivision,
    visibleEmployees: peers,
  };
}

export function getRoleTierLabel(tier: OrgRoleTier): string {
  switch (tier) {
    case 'owner':
      return 'Owner';
    case 'central_director':
      return 'Direktur Pusat';
    case 'division_manager':
      return 'Manager Divisi';
    case 'employee':
      return 'Karyawan';
  }
}
