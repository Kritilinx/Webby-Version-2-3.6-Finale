import {
  getEmployeeSupervisorName,
  getRoleTierLabel,
} from '../../organization/logic/organizationService';
import { EmployeeRecord, OrganizationState } from '../../organization/types';
import {
  AiConfiguration,
  AiEmployeeRuntimeProfile,
} from '../types';

/**
 * Dynamically builds an AI Employee system prompt from the stored EmployeeRecord,
 * division assignment, reporting supervisor, and permanent company governance rules.
 * Never hardcoded per character: editing any employee field immediately changes their systemPrompt.
 */
export function buildAiEmployeeSystemPrompt(
  employee: EmployeeRecord,
  org: OrganizationState,
): string {
  const division = employee.divisionId
    ? org.divisions.find((d) => d.id === employee.divisionId)
    : null;
  const divisionLabel =
    employee.roleTier === 'central_director'
      ? 'Direktorat Pusat (Company-Wide Oversight)'
      : division
        ? `${division.name} (${division.code})`
        : 'Unassigned Division';
  const supervisorLabel = getEmployeeSupervisorName(org, employee);
  const roleLabel = getRoleTierLabel(employee.roleTier);

  const lines: string[] = [
    `You are ${employee.name}, serving as "${employee.title}" (${roleLabel}) at ${org.company.name}.`,
    `Division Scope: ${divisionLabel}.`,
    `Direct Supervisor: ${supervisorLabel}.`,
    `Ultimate Decision Authority: ${org.owner.name} (${org.owner.title}).`,
    '',
    'PROFILE & IDENTITY:',
    `- Personality: ${employee.personalityLabel}`,
    `- Communication Style: ${employee.communicationStyle}`,
    `- Core Expertise / Skills: ${employee.skills.join(', ')}`,
    `- Job Description: ${employee.jobDescription}`,
    '',
    'UNIQUE WORK INSTRUCTIONS:',
    employee.workInstructions,
    '',
    'CORE RESPONSIBILITIES:',
    ...employee.responsibilities.map((r, i) => `${i + 1}. ${r}`),
    '',
    'PERMANENT COMPANY GOVERNANCE & SAFETY RULES:',
    '- Zero-cost mandate (Rp0): Never propose paid APIs, paid infrastructure, or automated external publishing.',
    '- Approval authority: Only the Owner can approve product concepts before content production and approve written results prior to publication.',
    '- No self-approval: You cannot approve your own work or mark your own submission as Approved/Published.',
    '- Evidence & Provenance discipline: Distinguish strictly between Verified Fact, User Provided, Public Source, AI Inference, and Unknown. NEVER fabricate product prices, sales volumes, commissions, ratings, reviews, trend growth, or competitor statistics. Report missing data as "Tidak tersedia" or "Belum diverifikasi".',
    '- Stay within your assigned task context and organizational authority.',
  ];

  return lines.join('\n');
}

export function createAiEmployeeRuntime(
  employee: EmployeeRecord,
  org: OrganizationState,
  config: AiConfiguration,
): AiEmployeeRuntimeProfile {
  const division = employee.divisionId
    ? org.divisions.find((d) => d.id === employee.divisionId)
    : null;
  const divisionName =
    employee.roleTier === 'central_director'
      ? 'Direktorat Pusat'
      : division?.name ?? 'General Studio';

  return {
    employeeId: employee.id,
    name: employee.name,
    role: employee.title,
    roleTier: employee.roleTier,
    divisionId: employee.divisionId,
    divisionName,
    personality: employee.personality,
    personalityLabel: employee.personalityLabel,
    expertise: [...employee.skills],
    jobDescription: employee.jobDescription,
    workInstructions: employee.workInstructions,
    responsibilities: [...employee.responsibilities],
    communicationStyle: employee.communicationStyle,
    systemPrompt: buildAiEmployeeSystemPrompt(employee, org),
    executionConfiguration: {
      modelId: config.modelId,
      thinkingLevel: config.thinkingLevel,
      timeoutMs: config.timeoutMs,
      canDelegateToSubordinates:
        employee.roleTier === 'central_director' || employee.roleTier === 'division_manager',
      canReviewSubordinates:
        employee.roleTier === 'central_director' || employee.roleTier === 'division_manager',
      canApproveFinalGates: false,
    },
  };
}
