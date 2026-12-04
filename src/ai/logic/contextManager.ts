import { OrganizationState } from '../../organization/types';
import {
  canViewTask,
  getVisibleTasks,
  resolveActorIdentity,
} from '../../workflow/logic/permissions';
import {
  getTaskMessages,
  getTaskSubtasks,
} from '../../workflow/logic/workflowService';
import { WorkflowState } from '../../workflow/types';
import {
  AiContextPacket,
  AiSystemState,
} from '../types';

export interface ContextBuildResult {
  ok: boolean;
  packet?: AiContextPacket;
  error?: string;
}

function getAuthorityBoundaries(tier: 'central_director' | 'division_manager' | 'employee', divisionName: string): string[] {
  switch (tier) {
    case 'central_director':
      return [
        'Can oversee all company divisions, synthesize Owner instructions, create division tasks, and assign work to Division Managers or staff.',
        'Can review subordinate submissions and escalate items to Owner Approval Center.',
        'CANNOT self-approve own deliverables.',
        'CANNOT grant Owner Product Approval or Owner Publication Approval.',
        'CANNOT trigger automatic publishing without explicit Owner approval.',
      ];
    case 'division_manager':
      return [
        `Scoped strictly to division "${divisionName}". Can create subtasks and assign work to staff within ${divisionName}.`,
        `Can review work submitted by staff in ${divisionName} and report status to Central Director.`,
        'CANNOT assign tasks outside own division or upward to Central Director/Owner.',
        'CANNOT self-approve own assigned tasks.',
        'CANNOT grant Owner Product Approval or Owner Publication Approval.',
      ];
    case 'employee':
    default:
      return [
        'Can execute assigned tasks, report progress, submit work deliverables for review, and post clarification questions.',
        'CANNOT create or assign tasks to other employees.',
        'CANNOT approve own deliverables (self-approval forbidden).',
        'CANNOT approve product concepts or authorize publication.',
      ];
  }
}

/**
 * Builds an isolated, permission-scoped context packet for a single AI employee working on one task.
 * Strictly prevents leaking unrelated division data or other employees' private working memory.
 */
export function buildEmployeeContextPacket(
  org: OrganizationState,
  workflow: WorkflowState,
  aiState: AiSystemState,
  employeeId: string,
  taskId: string,
): ContextBuildResult {
  const employee = org.employees.find((e) => e.id === employeeId && e.isActive);
  if (!employee) {
    return { ok: false, error: 'Active AI employee profile not found.' };
  }

  const task = workflow.tasks.find((t) => t.taskId === taskId);
  if (!task) {
    return { ok: false, error: 'Target task does not exist.' };
  }

  if (!canViewTask(org, employeeId, task, workflow.tasks)) {
    return {
      ok: false,
      error: `Permission isolation enforced: ${employee.name} cannot access context for task "${task.title}".`,
    };
  }

  const division = employee.divisionId
    ? org.divisions.find((d) => d.id === employee.divisionId)
    : null;
  const divisionName =
    employee.roleTier === 'central_director'
      ? 'Direktorat Pusat'
      : division?.name ?? 'General Studio';

  const supervisorIdentity = resolveActorIdentity(org, employee.supervisorId) ?? {
    id: org.owner.id,
    name: org.owner.name,
    title: org.owner.title,
  };

  const assignerId = task.assignedBy ?? task.createdBy;
  const assignerIdentity = assignerId ? resolveActorIdentity(org, assignerId) : null;

  // Subtasks visible to this employee under the target task
  const subtasks = getTaskSubtasks(workflow.tasks, task.taskId)
    .filter((sub) => canViewTask(org, employeeId, sub, workflow.tasks))
    .map((sub) => ({
      taskId: sub.taskId,
      title: sub.title,
      status: sub.status,
      assignedTo: sub.assignedTo,
      progress: sub.progress,
    }));

  // Strictly scoped previous results: only completed/approved tasks this employee is allowed to see
  const visibleTasks = getVisibleTasks(org, employeeId, workflow.tasks);
  const relevantPreviousResults = visibleTasks
    .filter(
      (t) =>
        t.taskId !== task.taskId &&
        !t.isCancelled &&
        (t.status === 'Completed' || t.status === 'Approved') &&
        t.result.trim().length > 0 &&
        (t.divisionId === task.divisionId ||
          t.assignedTo === employeeId ||
          t.taskId === task.parentTaskId),
    )
    .slice(0, 4)
    .map((t) => ({
      taskId: t.taskId,
      title: t.title,
      status: t.status,
      resultSummary: t.result.slice(0, 260),
    }));

  const messagesAndClarifications = getTaskMessages(workflow.messages, task.taskId)
    .slice(-10)
    .map((m) => ({
      id: m.id,
      senderName: m.senderName,
      senderTier: m.senderTier,
      kind: m.kind,
      content: m.content,
      createdAt: m.createdAt,
    }));

  // Isolated employee working memory: ONLY this employee's memory entries
  const workingMemory = aiState.workingMemories
    .filter((m) => m.employeeId === employeeId)
    .slice(-8);

  // Scoped company knowledge: company-wide (divisionId = null) or own division, with verified status preserved
  const companyKnowledge = aiState.companyKnowledge.filter(
    (k) =>
      k.divisionId === null ||
      employee.roleTier === 'central_director' ||
      k.divisionId === employee.divisionId,
  );

  return {
    ok: true,
    packet: {
      employeeProfile: {
        id: employee.id,
        name: employee.name,
        role: employee.title,
        roleTier: employee.roleTier,
        divisionName,
        personalityLabel: employee.personalityLabel,
        communicationStyle: employee.communicationStyle,
        expertise: [...employee.skills],
        responsibilities: [...employee.responsibilities],
      },
      workInstructions: employee.workInstructions,
      supervisor: {
        id: supervisorIdentity.id,
        name: supervisorIdentity.name,
        title: supervisorIdentity.title,
      },
      taskAssigner: assignerIdentity
        ? {
            id: assignerIdentity.id,
            name: assignerIdentity.name,
            title: assignerIdentity.title,
          }
        : null,
      task: {
        taskId: task.taskId,
        title: task.title,
        description: task.description,
        taskType: task.taskType,
        priority: task.priority,
        status: task.status,
        dueDate: task.dueDate,
        expectedOutput: task.expectedOutput,
        progress: task.progress,
        result: task.result,
        reviewNotes: task.reviewNotes,
      },
      subtasks,
      relevantPreviousResults,
      messagesAndClarifications,
      authorityBoundaries: getAuthorityBoundaries(employee.roleTier, divisionName),
      workingMemory,
      companyKnowledge,
    },
  };
}

export function formatContextPacketPrompt(
  packet: AiContextPacket,
  instructionMode: 'execute_task' | 'director_plan' | 'manager_breakdown' | 'manager_review_draft',
  customInstruction?: string,
): string {
  const verifiedFacts = packet.companyKnowledge
    .filter((k) => k.verified)
    .map((k) => `- [VERIFIED] ${k.title}: ${k.summary}`)
    .join('\n');

  const unverifiedNotes = packet.companyKnowledge
    .filter((k) => !k.verified)
    .map((k) => `- [UNVERIFIED HYPOTHESIS — DO NOT TREAT AS FACT] ${k.title}: ${k.summary}`)
    .join('\n');

  const memoryLines =
    packet.workingMemory.length > 0
      ? packet.workingMemory
          .map((m) => `- (${m.kind}${m.verified ? '' : ', unverified'}) ${m.content}`)
          .join('\n')
      : '- None recorded yet.';

  const msgLines =
    packet.messagesAndClarifications.length > 0
      ? packet.messagesAndClarifications
          .map((m) => `- ${m.senderName} (${m.kind}): ${m.content}`)
          .join('\n')
      : '- No prior task messages.';

  const prevLines =
    packet.relevantPreviousResults.length > 0
      ? packet.relevantPreviousResults
          .map((r) => `- ${r.title} (${r.status}): ${r.resultSummary}`)
          .join('\n')
      : '- No prior relevant deliverables in scope.';

  const subtaskLines =
    packet.subtasks.length > 0
      ? packet.subtasks
          .map((s) => `- ${s.title} [${s.status}, ${s.progress}%]`)
          .join('\n')
      : '- None';

  const modeDirections =
    instructionMode === 'director_plan'
      ? 'Return valid JSON with keys: "planSummary" (string), "proposedTasks" (array of 1-3 items with title, description, divisionId, priority, expectedOutput), and "memoryLesson" (string).'
      : instructionMode === 'manager_breakdown'
        ? 'Return valid JSON with keys: "planSummary" (string), "subtasks" (array of 1-3 items with title, description, priority, expectedOutput), and "memoryLesson" (string).'
        : instructionMode === 'manager_review_draft'
          ? 'Return valid JSON with keys: "planSummary" (string), "recommendation" ("manager_review_ready" or "revision_needed"), and "reviewNotes" (string). Never mark as Approved automatically.'
          : 'Return valid JSON with keys: "planSummary" (string), "progressReport" (string), "deliverableOutput" (string), and "memoryLesson" (string).';

  return [
    `ACTION MODE: ${instructionMode}`,
    modeDirections,
    customInstruction ? `ADDITIONAL DIRECTION: ${customInstruction}` : '',
    '',
    'ASSIGNED TASK:',
    `- ID: ${packet.task.taskId}`,
    `- Title: ${packet.task.title}`,
    `- Type: ${packet.task.taskType} | Priority: ${packet.task.priority} | Current Status: ${packet.task.status}`,
    `- Description: ${packet.task.description}`,
    `- Expected Output: ${packet.task.expectedOutput}`,
    packet.task.reviewNotes ? `- Prior Review Notes: ${packet.task.reviewNotes}` : '',
    `- Assigner: ${packet.taskAssigner ? `${packet.taskAssigner.name} (${packet.taskAssigner.title})` : 'System'}`,
    '',
    'SUBTASKS IN SCOPE:',
    subtaskLines,
    '',
    'RELEVANT PREVIOUS RESULTS IN YOUR SCOPE:',
    prevLines,
    '',
    'TASK MESSAGES & CLARIFICATIONS:',
    msgLines,
    '',
    'AUTHORITY BOUNDARIES:',
    ...packet.authorityBoundaries.map((b) => `- ${b}`),
    '',
    'EMPLOYEE WORKING MEMORY:',
    memoryLines,
    '',
    'COMPANY KNOWLEDGE (VERIFIED VS UNVERIFIED):',
    verifiedFacts || '- None',
    unverifiedNotes || '- No unverified notes',
  ]
    .filter(Boolean)
    .join('\n');
}
