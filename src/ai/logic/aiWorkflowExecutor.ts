import { EmployeeRecord, OrganizationState } from '../../organization/types';
import {
  canAcceptOrRejectAssignment,
  canCreateTask,
  canReviewTask,
  canSubmitWorkOrProgress,
  canViewTask,
  resolveActorIdentity,
} from '../../workflow/logic/permissions';
import {
  acceptAssignedTask,
  createTask,
  hasOwnerProductApprovalForTask,
  postTaskMessage,
  submitTaskProgress,
  submitTaskResult,
} from '../../workflow/logic/workflowService';
import { TaskPriority, TaskRecord, WorkflowState } from '../../workflow/types';
import { AiProvider, assertFreeTierModel } from '../providers/aiProvider';
import {
  AiEmployeeStatus,
  AiExecutionActionType,
  AiExecutionRecord,
  AiProviderErrorCode,
  AiSystemState,
  CompanyKnowledgeItem,
  EmployeeWorkingMemoryItem,
} from '../types';
import { buildEmployeeContextPacket, formatContextPacketPrompt } from './contextManager';
import { createAiEmployeeRuntime } from './employeeRuntime';
import {
  checkQuotaAvailability,
  enqueueQuotaRequest,
  pauseAiProcessing,
  recordRequestFailure,
  recordRequestSuccess,
} from './quotaManager';

export interface ExecuteTaskWithAiInput {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  aiState: AiSystemState;
  provider: AiProvider;
  triggeredByActorId: string;
  taskId: string;
  customInstruction?: string;
  onAiStatusChange?: (employeeId: string, status: AiEmployeeStatus) => void;
}

export interface AiExecutionOutcome {
  ok: boolean;
  workflowState: WorkflowState;
  aiState: AiSystemState;
  executionRecord?: AiExecutionRecord;
  createdTaskIds?: string[];
  queued?: boolean;
  error?: string;
  errorCode?: AiProviderErrorCode;
}

function makeAiId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed: unknown = JSON.parse(withoutFence);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Attempt substring extraction between outermost braces
    const start = withoutFence.indexOf('{');
    const end = withoutFence.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const sliced: unknown = JSON.parse(withoutFence.slice(start, end + 1));
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
          return sliced as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function toSafePriority(val: unknown, fallback: TaskPriority = 'Normal'): TaskPriority {
  if (val === 'Low' || val === 'Normal' || val === 'High' || val === 'Urgent') {
    return val;
  }
  return fallback;
}

function isCallerAuthorizedToTriggerEmployeeAi(
  org: OrganizationState,
  callerId: string,
  targetEmployee: EmployeeRecord,
): boolean {
  const caller = resolveActorIdentity(org, callerId);
  if (!caller) return false;
  if (caller.id === targetEmployee.id) return true;
  if (caller.tier === 'owner' || caller.tier === 'central_director') return true;
  if (
    caller.tier === 'division_manager' &&
    caller.divisionId !== null &&
    caller.divisionId === targetEmployee.divisionId &&
    targetEmployee.roleTier === 'employee'
  ) {
    return true;
  }
  return false;
}

function appendExecutionRecord(
  aiState: AiSystemState,
  record: AiExecutionRecord,
  employeeStatus: AiEmployeeStatus,
): AiSystemState {
  return {
    ...aiState,
    employeeStatuses: {
      ...aiState.employeeStatuses,
      [record.employeeId]: employeeStatus,
    },
    executions: [record, ...aiState.executions].slice(0, 120),
    lastSavedAt: Date.now(),
  };
}

function appendWorkingMemoryIfPresent(
  aiState: AiSystemState,
  employeeId: string,
  lesson: string | undefined,
  sourceTaskId: string,
): AiSystemState {
  const clean = lesson?.trim();
  if (!clean) return aiState;

  const entry: EmployeeWorkingMemoryItem = {
    id: makeAiId('mem'),
    employeeId,
    kind: 'task_note',
    content: clean.slice(0, 320),
    sourceTaskId,
    verified: false,
    createdAt: Date.now(),
  };

  return {
    ...aiState,
    workingMemories: [...aiState.workingMemories.slice(-149), entry],
    lastSavedAt: Date.now(),
  };
}

// =============================================================================
// Working Memory & Company Knowledge CRUD Helpers
// =============================================================================

export function addWorkingMemoryItem(
  aiState: AiSystemState,
  input: {
    employeeId: string;
    kind: EmployeeWorkingMemoryItem['kind'];
    content: string;
    sourceTaskId?: string | null;
    verified?: boolean;
  },
): AiSystemState {
  const clean = input.content.trim();
  if (!clean) return aiState;
  const item: EmployeeWorkingMemoryItem = {
    id: makeAiId('mem'),
    employeeId: input.employeeId,
    kind: input.kind,
    content: clean,
    sourceTaskId: input.sourceTaskId ?? null,
    verified: Boolean(input.verified),
    createdAt: Date.now(),
  };
  return {
    ...aiState,
    workingMemories: [...aiState.workingMemories, item],
    lastSavedAt: Date.now(),
  };
}

export function deleteWorkingMemoryItem(aiState: AiSystemState, memoryId: string): AiSystemState {
  return {
    ...aiState,
    workingMemories: aiState.workingMemories.filter((m) => m.id !== memoryId),
    lastSavedAt: Date.now(),
  };
}

export function addCompanyKnowledgeItem(
  aiState: AiSystemState,
  input: {
    title: string;
    summary: string;
    divisionId: string | null;
    verified: boolean;
    verifiedBy: string | null;
  },
): AiSystemState {
  const title = input.title.trim();
  const summary = input.summary.trim();
  if (!title || !summary) return aiState;
  const item: CompanyKnowledgeItem = {
    id: makeAiId('know'),
    title,
    summary,
    divisionId: input.divisionId,
    verified: input.verified,
    verifiedBy: input.verified ? input.verifiedBy : null,
    updatedAt: Date.now(),
  };
  return {
    ...aiState,
    companyKnowledge: [item, ...aiState.companyKnowledge],
    lastSavedAt: Date.now(),
  };
}

export function toggleVerifyCompanyKnowledge(
  aiState: AiSystemState,
  knowledgeId: string,
  actorId: string,
  verified: boolean,
): AiSystemState {
  return {
    ...aiState,
    companyKnowledge: aiState.companyKnowledge.map((k) =>
      k.id === knowledgeId
        ? {
            ...k,
            verified,
            verifiedBy: verified ? actorId : null,
            updatedAt: Date.now(),
          }
        : k,
    ),
    lastSavedAt: Date.now(),
  };
}

export function deleteCompanyKnowledgeItem(aiState: AiSystemState, knowledgeId: string): AiSystemState {
  return {
    ...aiState,
    companyKnowledge: aiState.companyKnowledge.filter((k) => k.id !== knowledgeId),
    lastSavedAt: Date.now(),
  };
}

// =============================================================================
// 1. AI Task Execution (Employee executes assigned task & routes Under Review)
// =============================================================================

export async function executeTaskWithAi(
  input: ExecuteTaskWithAiInput,
): Promise<AiExecutionOutcome> {
  const {
    orgState,
    workflowState,
    aiState,
    provider,
    triggeredByActorId,
    taskId,
    customInstruction,
    onAiStatusChange,
  } = input;

  const task = workflowState.tasks.find((t) => t.taskId === taskId);
  if (!task) {
    return { ok: false, workflowState, aiState, error: 'Target task not found.' };
  }
  if (task.isCancelled) {
    return { ok: false, workflowState, aiState, error: 'Cancelled tasks cannot be executed by AI.' };
  }
  if (!canViewTask(orgState, triggeredByActorId, task, workflowState.tasks)) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: 'Permission denied: caller does not have visibility into this task.',
    };
  }
  if (!task.assignedTo) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: 'Task has no assigned employee yet. Assign an employee first.',
    };
  }

  const assignee = orgState.employees.find((e) => e.id === task.assignedTo && e.isActive);
  if (!assignee) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: 'Assigned AI employee record is missing or inactive (Owner is a human decision maker).',
    };
  }

  if (!isCallerAuthorizedToTriggerEmployeeAi(orgState, triggeredByActorId, assignee)) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: `Authorization denied: caller cannot trigger AI execution on behalf of ${assignee.name}.`,
    };
  }

  if (task.status !== 'Assigned' && task.status !== 'In Progress' && task.status !== 'Revision') {
    return {
      ok: false,
      workflowState,
      aiState,
      error: `Task status "${task.status}" is not eligible for AI execution (requires Assigned, In Progress, or Revision).`,
    };
  }

  // Enforce Phase 3.2 permissions & Owner Product Approval gate BEFORE checking quota or spending tokens
  if (task.status === 'Assigned') {
    const acceptPerm = canAcceptOrRejectAssignment(orgState, assignee.id, task);
    if (!acceptPerm.allowed) {
      return { ok: false, workflowState, aiState, error: acceptPerm.reason };
    }
    if (task.taskType === 'content_production' && !hasOwnerProductApprovalForTask(workflowState, orgState, task)) {
      return {
        ok: false,
        workflowState,
        aiState,
        error:
          'Content production blocked: Owner must approve the product concept before AI can start production.',
      };
    }
  } else {
    const workPerm = canSubmitWorkOrProgress(orgState, assignee.id, task);
    if (!workPerm.allowed) {
      return { ok: false, workflowState, aiState, error: workPerm.reason };
    }
    if (task.taskType === 'content_production' && !hasOwnerProductApprovalForTask(workflowState, orgState, task)) {
      return {
        ok: false,
        workflowState,
        aiState,
        error: 'Content production cannot proceed without Owner product approval.',
      };
    }
  }

  // Enforce quota/rate-limit/pause guardrails cleanly
  const quota = checkQuotaAvailability(aiState.config, aiState.usage, assignee.id);
  if (!quota.allowed) {
    let nextAi = aiState;
    if (quota.errorCode === 'QUOTA_EXHAUSTED' && !aiState.config.isPaused) {
      nextAi = pauseAiProcessing(nextAi, quota.reason ?? 'Free Tier quota exhausted.');
    }
    nextAi = enqueueQuotaRequest(nextAi, {
      taskId: task.taskId,
      employeeId: assignee.id,
      triggeredByActorId,
      actionType: 'execute_task',
      reason: quota.reason ?? 'Waiting for AI quota availability.',
      customInstruction,
    });
    const rec: AiExecutionRecord = {
      id: makeAiId('exec'),
      taskId: task.taskId,
      taskTitle: task.title,
      employeeId: assignee.id,
      employeeName: assignee.name,
      actionType: 'execute_task',
      providerUsed: provider.id,
      modelId: assertFreeTierModel(aiState.config.modelId),
      status: 'waiting_quota',
      startedAt: Date.now(),
      finishedAt: Date.now(),
      durationMs: 0,
      planSummary: 'Execution queued pending Free Tier quota / manual resume.',
      outputText: '',
      tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
      errorCode: quota.errorCode,
      errorMessage: quota.reason,
    };
    nextAi = appendExecutionRecord(nextAi, rec, 'waiting_quota');
    onAiStatusChange?.(assignee.id, 'waiting_quota');
    return {
      ok: false,
      queued: true,
      workflowState,
      aiState: nextAi,
      executionRecord: rec,
      error: quota.reason,
      errorCode: quota.errorCode,
    };
  }

  const ctxResult = buildEmployeeContextPacket(orgState, workflowState, aiState, assignee.id, task.taskId);
  if (!ctxResult.ok || !ctxResult.packet) {
    return { ok: false, workflowState, aiState, error: ctxResult.error };
  }

  const runtime = createAiEmployeeRuntime(assignee, orgState, aiState.config);
  const prompt = formatContextPacketPrompt(ctxResult.packet, 'execute_task', customInstruction);
  const startedAt = Date.now();

  onAiStatusChange?.(assignee.id, 'thinking');
  onAiStatusChange?.(assignee.id, 'working');

  const modelId = assertFreeTierModel(aiState.config.modelId);
  const response = await provider.generate({
    modelId,
    thinkingLevel: aiState.config.thinkingLevel,
    timeoutMs: aiState.config.timeoutMs,
    systemInstruction: runtime.systemPrompt,
    prompt,
    jsonMode: true,
    employeeId: assignee.id,
    roleTier: assignee.roleTier,
    actionType: 'execute_task',
    allowMockFallback: aiState.config.allowMockFallback,
    mockHint: {
      actionType: 'execute_task',
      employeeName: assignee.name,
      roleTitle: assignee.title,
      taskTitle: task.title,
      divisionId: assignee.divisionId,
    },
  });

  const finishedAt = Date.now();

  if (!response.ok) {
    const code = response.errorCode ?? 'PROVIDER_ERROR';
    const msg = response.errorMessage ?? 'AI generation failed.';
    let nextAi = recordRequestFailure(aiState, assignee.id, code, msg, finishedAt);
    const shouldQueue = code === 'QUOTA_EXHAUSTED' || code === 'RATE_LIMITED';
    if (shouldQueue) {
      nextAi = enqueueQuotaRequest(nextAi, {
        taskId: task.taskId,
        employeeId: assignee.id,
        triggeredByActorId,
        actionType: 'execute_task',
        reason: msg,
        customInstruction,
      });
    }
    const statusLabel: AiEmployeeStatus = shouldQueue ? 'waiting_quota' : 'failed';
    const rec: AiExecutionRecord = {
      id: makeAiId('exec'),
      taskId: task.taskId,
      taskTitle: task.title,
      employeeId: assignee.id,
      employeeName: assignee.name,
      actionType: 'execute_task',
      providerUsed: provider.id,
      modelId,
      status: shouldQueue ? 'waiting_quota' : 'failed',
      startedAt,
      finishedAt,
      durationMs: response.durationMs,
      planSummary: shouldQueue ? 'Stopped cleanly on Free Tier quota limit.' : 'Provider error; task preserved intact.',
      outputText: '',
      tokenUsage: response.tokenUsage,
      errorCode: code,
      errorMessage: msg,
    };
    nextAi = appendExecutionRecord(nextAi, rec, statusLabel);
    onAiStatusChange?.(assignee.id, statusLabel);

    // Crucial: workflowState is returned completely unchanged on API failure
    return {
      ok: false,
      queued: shouldQueue,
      workflowState,
      aiState: nextAi,
      executionRecord: rec,
      error: msg,
      errorCode: code,
    };
  }

  // Parse structured AI output with graceful fallback
  const parsed = extractJsonObject(response.text);
  const planSummary =
    typeof parsed?.planSummary === 'string' && parsed.planSummary.trim()
      ? parsed.planSummary.trim()
      : `${assignee.name} completed AI-assisted draft execution.`;
  const progressReport =
    typeof parsed?.progressReport === 'string' && parsed.progressReport.trim()
      ? parsed.progressReport.trim()
      : `Prepared structured work output for "${task.title}".`;
  const deliverableOutput =
    typeof parsed?.deliverableOutput === 'string' && parsed.deliverableOutput.trim()
      ? parsed.deliverableOutput.trim()
      : response.text.trim() || `Completed draft output for "${task.title}" pending supervisor review.`;
  const memoryLesson =
    typeof parsed?.memoryLesson === 'string' ? parsed.memoryLesson.trim() : undefined;

  // Apply legal state transitions via Phase 3.2 workflowService (NEVER skips review or self-approves)
  let nextWf = workflowState;
  const currentTask = nextWf.tasks.find((t) => t.taskId === task.taskId)!;
  if (currentTask.status === 'Assigned') {
    const accepted = acceptAssignedTask(
      nextWf,
      orgState,
      assignee.id,
      task.taskId,
      `Accepted by ${assignee.name} via AI execution.`,
    );
    if (!accepted.ok) {
      return { ok: false, workflowState, aiState, error: accepted.error };
    }
    nextWf = accepted.state;
  }

  const progRes = submitTaskProgress(nextWf, orgState, assignee.id, task.taskId, 85, progressReport);
  if (!progRes.ok) {
    return { ok: false, workflowState, aiState, error: progRes.error };
  }
  nextWf = progRes.state;

  const submitRes = submitTaskResult(
    nextWf,
    orgState,
    assignee.id,
    task.taskId,
    deliverableOutput,
    null,
    `[AI Assisted — ${modelId}] ${planSummary}`,
  );
  if (!submitRes.ok) {
    return { ok: false, workflowState, aiState, error: submitRes.error };
  }
  nextWf = submitRes.state;

  let nextAi = recordRequestSuccess(aiState, assignee.id, response.tokenUsage, finishedAt);
  nextAi = appendWorkingMemoryIfPresent(nextAi, assignee.id, memoryLesson, task.taskId);
  // Remove matching queued item if this ran from queue
  nextAi = {
    ...nextAi,
    queue: nextAi.queue.filter(
      (q) => !(q.taskId === task.taskId && q.employeeId === assignee.id && q.actionType === 'execute_task'),
    ),
  };

  const usedProvider = response.usedFallbackMock ? 'mock_local' : provider.id;
  const displayPlanSummary =
    (response.isMockSimulated || usedProvider === 'mock_local') && !planSummary.includes('MOCK / SIMULATED')
      ? `[MOCK / SIMULATED] ${planSummary}`
      : planSummary;

  const rec: AiExecutionRecord = {
    id: makeAiId('exec'),
    taskId: task.taskId,
    taskTitle: task.title,
    employeeId: assignee.id,
    employeeName: assignee.name,
    actionType: 'execute_task',
    providerUsed: usedProvider,
    modelId,
    status: 'success',
    startedAt,
    finishedAt,
    durationMs: response.durationMs,
    planSummary: displayPlanSummary,
    outputText: deliverableOutput,
    tokenUsage: response.tokenUsage,
  };
  nextAi = appendExecutionRecord(nextAi, rec, 'awaiting_review');
  onAiStatusChange?.(assignee.id, 'awaiting_review');

  return {
    ok: true,
    workflowState: nextWf,
    aiState: nextAi,
    executionRecord: rec,
  };
}

// =============================================================================
// 2. AI Central Director Planning & Division Task Delegation
// =============================================================================

export async function runDirectorPlanWithAi(
  input: ExecuteTaskWithAiInput,
): Promise<AiExecutionOutcome> {
  const {
    orgState,
    workflowState,
    aiState,
    provider,
    triggeredByActorId,
    taskId,
    customInstruction,
    onAiStatusChange,
  } = input;

  const caller = resolveActorIdentity(orgState, triggeredByActorId);
  if (!caller || (caller.tier !== 'owner' && caller.tier !== 'central_director')) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: 'Authorization denied: only Owner or Central Director can trigger AI Director planning.',
    };
  }

  const director = orgState.employees.find((e) => e.isActive && e.roleTier === 'central_director');
  if (!director) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: 'No active Central Director found in organization.',
    };
  }

  const task = workflowState.tasks.find((t) => t.taskId === taskId);
  if (!task) {
    return { ok: false, workflowState, aiState, error: 'Source directive task not found.' };
  }
  if (task.isCancelled) {
    return { ok: false, workflowState, aiState, error: 'Cannot run AI planning on a cancelled task.' };
  }

  const quota = checkQuotaAvailability(aiState.config, aiState.usage, director.id);
  if (!quota.allowed) {
    let nextAi = aiState;
    if (quota.errorCode === 'QUOTA_EXHAUSTED' && !aiState.config.isPaused) {
      nextAi = pauseAiProcessing(nextAi, quota.reason ?? 'Free Tier quota exhausted.');
    }
    nextAi = enqueueQuotaRequest(nextAi, {
      taskId: task.taskId,
      employeeId: director.id,
      triggeredByActorId,
      actionType: 'director_plan',
      reason: quota.reason ?? 'Waiting quota availability.',
      customInstruction,
    });
    const rec: AiExecutionRecord = {
      id: makeAiId('exec'),
      taskId: task.taskId,
      taskTitle: task.title,
      employeeId: director.id,
      employeeName: director.name,
      actionType: 'director_plan',
      providerUsed: provider.id,
      modelId: assertFreeTierModel(aiState.config.modelId),
      status: 'waiting_quota',
      startedAt: Date.now(),
      finishedAt: Date.now(),
      durationMs: 0,
      planSummary: 'Director planning queued due to quota pause/limit.',
      outputText: '',
      tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
      errorCode: quota.errorCode,
      errorMessage: quota.reason,
    };
    nextAi = appendExecutionRecord(nextAi, rec, 'waiting_quota');
    onAiStatusChange?.(director.id, 'waiting_quota');
    return { ok: false, queued: true, workflowState, aiState: nextAi, executionRecord: rec, error: quota.reason, errorCode: quota.errorCode };
  }

  const ctxResult = buildEmployeeContextPacket(orgState, workflowState, aiState, director.id, task.taskId);
  if (!ctxResult.ok || !ctxResult.packet) {
    return { ok: false, workflowState, aiState, error: ctxResult.error };
  }

  const runtime = createAiEmployeeRuntime(director, orgState, aiState.config);
  const activeDivisionsSummary = orgState.divisions
    .filter((d) => d.isActive)
    .map((d) => `${d.id} (${d.name})`)
    .join(', ');

  const prompt = formatContextPacketPrompt(
    ctxResult.packet,
    'director_plan',
    `${customInstruction ? `${customInstruction}\n` : ''}Available active divisionIds: ${activeDivisionsSummary}.`,
  );

  const startedAt = Date.now();
  onAiStatusChange?.(director.id, 'thinking');
  onAiStatusChange?.(director.id, 'working');

  const modelId = assertFreeTierModel(aiState.config.modelId);
  const response = await provider.generate({
    modelId,
    thinkingLevel: aiState.config.thinkingLevel,
    timeoutMs: aiState.config.timeoutMs,
    systemInstruction: runtime.systemPrompt,
    prompt,
    jsonMode: true,
    employeeId: director.id,
    roleTier: director.roleTier,
    actionType: 'director_plan',
    allowMockFallback: aiState.config.allowMockFallback,
    mockHint: {
      actionType: 'director_plan',
      employeeName: director.name,
      roleTitle: director.title,
      taskTitle: task.title,
      divisionId: null,
    },
  });

  const finishedAt = Date.now();
  if (!response.ok) {
    const code = response.errorCode ?? 'PROVIDER_ERROR';
    const msg = response.errorMessage ?? 'AI Director planning failed.';
    let nextAi = recordRequestFailure(aiState, director.id, code, msg, finishedAt);
    const shouldQueue = code === 'QUOTA_EXHAUSTED' || code === 'RATE_LIMITED';
    if (shouldQueue) {
      nextAi = enqueueQuotaRequest(nextAi, {
        taskId: task.taskId,
        employeeId: director.id,
        triggeredByActorId,
        actionType: 'director_plan',
        reason: msg,
        customInstruction,
      });
    }
    const statusLabel: AiEmployeeStatus = shouldQueue ? 'waiting_quota' : 'failed';
    const rec: AiExecutionRecord = {
      id: makeAiId('exec'),
      taskId: task.taskId,
      taskTitle: task.title,
      employeeId: director.id,
      employeeName: director.name,
      actionType: 'director_plan',
      providerUsed: provider.id,
      modelId,
      status: shouldQueue ? 'waiting_quota' : 'failed',
      startedAt,
      finishedAt,
      durationMs: response.durationMs,
      planSummary: 'Director AI planning failed; workflow tasks untouched.',
      outputText: '',
      tokenUsage: response.tokenUsage,
      errorCode: code,
      errorMessage: msg,
    };
    nextAi = appendExecutionRecord(nextAi, rec, statusLabel);
    onAiStatusChange?.(director.id, statusLabel);
    return { ok: false, queued: shouldQueue, workflowState, aiState: nextAi, executionRecord: rec, error: msg, errorCode: code };
  }

  const parsed = extractJsonObject(response.text);
  const planSummary =
    typeof parsed?.planSummary === 'string' && parsed.planSummary.trim()
      ? parsed.planSummary.trim()
      : `${director.name} synthesized Owner instruction into division deliverables.`;
  const memoryLesson = typeof parsed?.memoryLesson === 'string' ? parsed.memoryLesson.trim() : undefined;

  const rawProposals = Array.isArray(parsed?.proposedTasks) ? parsed.proposedTasks : [];
  const activeDivs = orgState.divisions.filter((d) => d.isActive);
  const fallbackDivId = activeDivs[0]?.id ?? null;

  const cappedProposals = rawProposals.slice(0, 3);
  if (cappedProposals.length === 0 && fallbackDivId) {
    cappedProposals.push({
      title: `Division Plan: ${task.title}`,
      description: `Execute scope derived from "${task.title}".`,
      divisionId: task.divisionId ?? fallbackDivId,
      priority: task.priority,
      expectedOutput: task.expectedOutput,
    });
  }

  let nextWf = workflowState;
  const createdTaskIds: string[] = [];

  for (const item of cappedProposals) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const requestedDiv = typeof obj.divisionId === 'string' ? obj.divisionId : fallbackDivId;
    const validDiv = activeDivs.find((d) => d.id === requestedDiv) ?? activeDivs[0];
    if (!validDiv) continue;

    const divManager = orgState.employees.find(
      (e) => e.isActive && e.roleTier === 'division_manager' && e.divisionId === validDiv.id,
    );
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : `Division Action: ${task.title}`;
    const description =
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : `Delegated by ${director.name} under "${task.title}".`;
    const expectedOutput =
      typeof obj.expectedOutput === 'string' && obj.expectedOutput.trim()
        ? obj.expectedOutput.trim()
        : 'Completed division deliverable submitted for review.';

    const created = createTask(nextWf, orgState, director.id, {
      title,
      description,
      taskType: task.taskType,
      divisionId: validDiv.id,
      assignedTo: divManager?.id ?? null,
      parentTaskId: task.taskId,
      priority: toSafePriority(obj.priority, task.priority),
      expectedOutput,
      linkedProductApprovalId: task.linkedProductApprovalId,
    });
    if (created.ok) {
      nextWf = created.state;
      if (created.createdId) createdTaskIds.push(created.createdId);
    }
  }

  const noteRes = postTaskMessage(
    nextWf,
    orgState,
    director.id,
    task.taskId,
    'director_note',
    `[AI Director Plan — ${modelId}] ${planSummary} (Created ${createdTaskIds.length} division task${createdTaskIds.length === 1 ? '' : 's'}).`,
  );
  if (noteRes.ok) {
    nextWf = noteRes.state;
  }

  let nextAi = recordRequestSuccess(aiState, director.id, response.tokenUsage, finishedAt);
  nextAi = appendWorkingMemoryIfPresent(nextAi, director.id, memoryLesson, task.taskId);
  nextAi = {
    ...nextAi,
    queue: nextAi.queue.filter(
      (q) => !(q.taskId === task.taskId && q.employeeId === director.id && q.actionType === 'director_plan'),
    ),
  };

  const usedProvider = response.usedFallbackMock ? 'mock_local' : provider.id;
  const displayPlanSummary =
    (response.isMockSimulated || usedProvider === 'mock_local') && !planSummary.includes('MOCK / SIMULATED')
      ? `[MOCK / SIMULATED] ${planSummary}`
      : planSummary;

  const rec: AiExecutionRecord = {
    id: makeAiId('exec'),
    taskId: task.taskId,
    taskTitle: task.title,
    employeeId: director.id,
    employeeName: director.name,
    actionType: 'director_plan',
    providerUsed: usedProvider,
    modelId,
    status: 'success',
    startedAt,
    finishedAt,
    durationMs: response.durationMs,
    planSummary: displayPlanSummary,
    outputText: response.text,
    tokenUsage: response.tokenUsage,
  };
  nextAi = appendExecutionRecord(nextAi, rec, 'idle');
  onAiStatusChange?.(director.id, 'idle');

  return {
    ok: true,
    workflowState: nextWf,
    aiState: nextAi,
    executionRecord: rec,
    createdTaskIds,
  };
}

// =============================================================================
// 3. AI Division Manager Subtask Breakdown
// =============================================================================

export async function runManagerBreakdownWithAi(
  input: ExecuteTaskWithAiInput,
): Promise<AiExecutionOutcome> {
  const {
    orgState,
    workflowState,
    aiState,
    provider,
    triggeredByActorId,
    taskId,
    customInstruction,
    onAiStatusChange,
  } = input;

  const task = workflowState.tasks.find((t) => t.taskId === taskId);
  if (!task) {
    return { ok: false, workflowState, aiState, error: 'Task not found.' };
  }
  if (!task.divisionId) {
    return { ok: false, workflowState, aiState, error: 'Task must belong to a division for Manager breakdown.' };
  }
  if (task.isCancelled) {
    return { ok: false, workflowState, aiState, error: 'Cancelled tasks cannot be broken down.' };
  }

  const manager = orgState.employees.find(
    (e) => e.isActive && e.roleTier === 'division_manager' && e.divisionId === task.divisionId,
  );
  if (!manager) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: 'No active Division Manager found for this division.',
    };
  }

  const caller = resolveActorIdentity(orgState, triggeredByActorId);
  const callerAuthorized =
    caller &&
    (caller.tier === 'owner' ||
      caller.tier === 'central_director' ||
      caller.id === manager.id);
  if (!callerAuthorized) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: 'Authorization denied: only Owner, Central Director, or the owning Division Manager can run Manager subtask breakdown.',
    };
  }

  const canCreateSub = canCreateTask(orgState, manager.id, task.divisionId, null, task);
  if (!canCreateSub.allowed) {
    return { ok: false, workflowState, aiState, error: canCreateSub.reason };
  }

  const quota = checkQuotaAvailability(aiState.config, aiState.usage, manager.id);
  if (!quota.allowed) {
    let nextAi = aiState;
    if (quota.errorCode === 'QUOTA_EXHAUSTED' && !aiState.config.isPaused) {
      nextAi = pauseAiProcessing(nextAi, quota.reason ?? 'Free Tier quota exhausted.');
    }
    nextAi = enqueueQuotaRequest(nextAi, {
      taskId: task.taskId,
      employeeId: manager.id,
      triggeredByActorId,
      actionType: 'manager_breakdown',
      reason: quota.reason ?? 'Waiting quota availability.',
      customInstruction,
    });
    const rec: AiExecutionRecord = {
      id: makeAiId('exec'),
      taskId: task.taskId,
      taskTitle: task.title,
      employeeId: manager.id,
      employeeName: manager.name,
      actionType: 'manager_breakdown',
      providerUsed: provider.id,
      modelId: assertFreeTierModel(aiState.config.modelId),
      status: 'waiting_quota',
      startedAt: Date.now(),
      finishedAt: Date.now(),
      durationMs: 0,
      planSummary: 'Manager breakdown queued waiting for quota.',
      outputText: '',
      tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
      errorCode: quota.errorCode,
      errorMessage: quota.reason,
    };
    nextAi = appendExecutionRecord(nextAi, rec, 'waiting_quota');
    onAiStatusChange?.(manager.id, 'waiting_quota');
    return { ok: false, queued: true, workflowState, aiState: nextAi, executionRecord: rec, error: quota.reason, errorCode: quota.errorCode };
  }

  const ctxResult = buildEmployeeContextPacket(orgState, workflowState, aiState, manager.id, task.taskId);
  if (!ctxResult.ok || !ctxResult.packet) {
    return { ok: false, workflowState, aiState, error: ctxResult.error };
  }

  const runtime = createAiEmployeeRuntime(manager, orgState, aiState.config);
  const prompt = formatContextPacketPrompt(ctxResult.packet, 'manager_breakdown', customInstruction);
  const startedAt = Date.now();
  onAiStatusChange?.(manager.id, 'thinking');
  onAiStatusChange?.(manager.id, 'working');

  const modelId = assertFreeTierModel(aiState.config.modelId);
  const response = await provider.generate({
    modelId,
    thinkingLevel: aiState.config.thinkingLevel,
    timeoutMs: aiState.config.timeoutMs,
    systemInstruction: runtime.systemPrompt,
    prompt,
    jsonMode: true,
    employeeId: manager.id,
    roleTier: manager.roleTier,
    actionType: 'manager_breakdown',
    allowMockFallback: aiState.config.allowMockFallback,
    mockHint: {
      actionType: 'manager_breakdown',
      employeeName: manager.name,
      roleTitle: manager.title,
      taskTitle: task.title,
      divisionId: manager.divisionId,
    },
  });

  const finishedAt = Date.now();
  if (!response.ok) {
    const code = response.errorCode ?? 'PROVIDER_ERROR';
    const msg = response.errorMessage ?? 'AI manager breakdown failed.';
    let nextAi = recordRequestFailure(aiState, manager.id, code, msg, finishedAt);
    const shouldQueue = code === 'QUOTA_EXHAUSTED' || code === 'RATE_LIMITED';
    if (shouldQueue) {
      nextAi = enqueueQuotaRequest(nextAi, {
        taskId: task.taskId,
        employeeId: manager.id,
        triggeredByActorId,
        actionType: 'manager_breakdown',
        reason: msg,
        customInstruction,
      });
    }
    const statusLabel: AiEmployeeStatus = shouldQueue ? 'waiting_quota' : 'failed';
    const rec: AiExecutionRecord = {
      id: makeAiId('exec'),
      taskId: task.taskId,
      taskTitle: task.title,
      employeeId: manager.id,
      employeeName: manager.name,
      actionType: 'manager_breakdown',
      providerUsed: provider.id,
      modelId,
      status: shouldQueue ? 'waiting_quota' : 'failed',
      startedAt,
      finishedAt,
      durationMs: response.durationMs,
      planSummary: 'Manager breakdown failed; existing tasks untouched.',
      outputText: '',
      tokenUsage: response.tokenUsage,
      errorCode: code,
      errorMessage: msg,
    };
    nextAi = appendExecutionRecord(nextAi, rec, statusLabel);
    onAiStatusChange?.(manager.id, statusLabel);
    return { ok: false, queued: shouldQueue, workflowState, aiState: nextAi, executionRecord: rec, error: msg, errorCode: code };
  }

  const parsed = extractJsonObject(response.text);
  const planSummary =
    typeof parsed?.planSummary === 'string' && parsed.planSummary.trim()
      ? parsed.planSummary.trim()
      : `${manager.name} broke down "${task.title}" into division subtasks.`;
  const memoryLesson = typeof parsed?.memoryLesson === 'string' ? parsed.memoryLesson.trim() : undefined;
  const rawSubs = Array.isArray(parsed?.subtasks) ? parsed.subtasks : [];

  const cappedSubs = rawSubs.slice(0, 3);
  if (cappedSubs.length === 0) {
    cappedSubs.push({
      title: `Subtask — ${task.title}`,
      description: 'Execute scoped division deliverable.',
      priority: task.priority,
      expectedOutput: task.expectedOutput,
    });
  }

  const divisionStaff = orgState.employees.filter(
    (e) => e.isActive && e.roleTier === 'employee' && e.divisionId === manager.divisionId,
  );

  let nextWf = workflowState;
  const createdTaskIds: string[] = [];
  cappedSubs.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const assignee = divisionStaff.length > 0 ? divisionStaff[idx % divisionStaff.length] : null;
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : `Subtask ${idx + 1}: ${task.title}`;
    const description =
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : `Division subtask created by ${manager.name}.`;
    const expectedOutput =
      typeof obj.expectedOutput === 'string' && obj.expectedOutput.trim()
        ? obj.expectedOutput.trim()
        : 'Deliverable submitted for Manager review.';

    const created = createTask(nextWf, orgState, manager.id, {
      title,
      description,
      taskType: task.taskType,
      divisionId: manager.divisionId,
      assignedTo: assignee?.id ?? null,
      parentTaskId: task.taskId,
      priority: toSafePriority(obj.priority, task.priority),
      expectedOutput,
      linkedProductApprovalId: task.linkedProductApprovalId,
    });
    if (created.ok) {
      nextWf = created.state;
      if (created.createdId) createdTaskIds.push(created.createdId);
    }
  });

  const noteRes = postTaskMessage(
    nextWf,
    orgState,
    manager.id,
    task.taskId,
    'manager_review',
    `[AI Manager Breakdown — ${modelId}] ${planSummary} (${createdTaskIds.length} subtask${createdTaskIds.length === 1 ? '' : 's'} created).`,
  );
  if (noteRes.ok) {
    nextWf = noteRes.state;
  }

  let nextAi = recordRequestSuccess(aiState, manager.id, response.tokenUsage, finishedAt);
  nextAi = appendWorkingMemoryIfPresent(nextAi, manager.id, memoryLesson, task.taskId);
  nextAi = {
    ...nextAi,
    queue: nextAi.queue.filter(
      (q) => !(q.taskId === task.taskId && q.employeeId === manager.id && q.actionType === 'manager_breakdown'),
    ),
  };

  const usedProvider = response.usedFallbackMock ? 'mock_local' : provider.id;
  const displayPlanSummary =
    (response.isMockSimulated || usedProvider === 'mock_local') && !planSummary.includes('MOCK / SIMULATED')
      ? `[MOCK / SIMULATED] ${planSummary}`
      : planSummary;

  const rec: AiExecutionRecord = {
    id: makeAiId('exec'),
    taskId: task.taskId,
    taskTitle: task.title,
    employeeId: manager.id,
    employeeName: manager.name,
    actionType: 'manager_breakdown',
    providerUsed: usedProvider,
    modelId,
    status: 'success',
    startedAt,
    finishedAt,
    durationMs: response.durationMs,
    planSummary: displayPlanSummary,
    outputText: response.text,
    tokenUsage: response.tokenUsage,
  };
  nextAi = appendExecutionRecord(nextAi, rec, 'idle');
  onAiStatusChange?.(manager.id, 'idle');

  return {
    ok: true,
    workflowState: nextWf,
    aiState: nextAi,
    executionRecord: rec,
    createdTaskIds,
  };
}

// =============================================================================
// 4. AI Supervisor Pre-Review Draft (Assists review, NEVER auto-approves!)
// =============================================================================

export async function runManagerReviewDraftWithAi(
  input: ExecuteTaskWithAiInput,
): Promise<AiExecutionOutcome> {
  const {
    orgState,
    workflowState,
    aiState,
    provider,
    triggeredByActorId,
    taskId,
    customInstruction,
    onAiStatusChange,
  } = input;

  const task = workflowState.tasks.find((t) => t.taskId === taskId);
  if (!task) {
    return { ok: false, workflowState, aiState, error: 'Task not found.' };
  }

  // Resolve active supervisor (Division Manager of task division, else Central Director)
  const supervisor =
    (task.divisionId
      ? orgState.employees.find(
          (e) =>
            e.isActive &&
            e.roleTier === 'division_manager' &&
            e.divisionId === task.divisionId &&
            e.id !== task.assignedTo,
        )
      : null) ??
    orgState.employees.find((e) => e.isActive && e.roleTier === 'central_director' && e.id !== task.assignedTo);

  if (!supervisor) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: 'No eligible non-self AI supervisor available to draft pre-review notes.',
    };
  }

  const revPerm = canReviewTask(orgState, supervisor.id, task);
  if (!revPerm.allowed) {
    return { ok: false, workflowState, aiState, error: revPerm.reason };
  }

  const caller = resolveActorIdentity(orgState, triggeredByActorId);
  if (!caller || (caller.tier !== 'owner' && caller.tier !== 'central_director' && caller.id !== supervisor.id)) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: 'Only Owner, Central Director, or the reviewing Division Manager can generate an AI review note.',
    };
  }

  const quota = checkQuotaAvailability(aiState.config, aiState.usage, supervisor.id);
  if (!quota.allowed) {
    return {
      ok: false,
      workflowState,
      aiState,
      error: quota.reason,
      errorCode: quota.errorCode,
    };
  }

  const ctxResult = buildEmployeeContextPacket(orgState, workflowState, aiState, supervisor.id, task.taskId);
  if (!ctxResult.ok || !ctxResult.packet) {
    return { ok: false, workflowState, aiState, error: ctxResult.error };
  }

  const runtime = createAiEmployeeRuntime(supervisor, orgState, aiState.config);
  const prompt = formatContextPacketPrompt(ctxResult.packet, 'manager_review_draft', customInstruction);
  const startedAt = Date.now();
  onAiStatusChange?.(supervisor.id, 'thinking');

  const modelId = assertFreeTierModel(aiState.config.modelId);
  const response = await provider.generate({
    modelId,
    thinkingLevel: aiState.config.thinkingLevel,
    timeoutMs: aiState.config.timeoutMs,
    systemInstruction: runtime.systemPrompt,
    prompt,
    jsonMode: true,
    employeeId: supervisor.id,
    roleTier: supervisor.roleTier,
    actionType: 'manager_review_draft',
    allowMockFallback: aiState.config.allowMockFallback,
    mockHint: {
      actionType: 'manager_review_draft',
      employeeName: supervisor.name,
      roleTitle: supervisor.title,
      taskTitle: task.title,
      divisionId: supervisor.divisionId,
    },
  });

  const finishedAt = Date.now();
  if (!response.ok) {
    const code = response.errorCode ?? 'PROVIDER_ERROR';
    const msg = response.errorMessage ?? 'AI review draft failed.';
    const nextAi = recordRequestFailure(aiState, supervisor.id, code, msg, finishedAt);
    const rec: AiExecutionRecord = {
      id: makeAiId('exec'),
      taskId: task.taskId,
      taskTitle: task.title,
      employeeId: supervisor.id,
      employeeName: supervisor.name,
      actionType: 'manager_review_draft',
      providerUsed: provider.id,
      modelId,
      status: 'failed',
      startedAt,
      finishedAt,
      durationMs: response.durationMs,
      planSummary: 'Supervisor AI review draft failed.',
      outputText: '',
      tokenUsage: response.tokenUsage,
      errorCode: code,
      errorMessage: msg,
    };
    onAiStatusChange?.(supervisor.id, 'failed');
    return { ok: false, workflowState, aiState: appendExecutionRecord(nextAi, rec, 'failed'), executionRecord: rec, error: msg, errorCode: code };
  }

  const parsed = extractJsonObject(response.text);
  const reviewNotes =
    typeof parsed?.reviewNotes === 'string' && parsed.reviewNotes.trim()
      ? parsed.reviewNotes.trim()
      : response.text.trim();
  const planSummary =
    typeof parsed?.planSummary === 'string' && parsed.planSummary.trim()
      ? parsed.planSummary.trim()
      : `Drafted supervisor pre-review note for "${task.title}".`;

  // Strictly post a communication note ONLY — task status NEVER jumps to Approved automatically
  const msgRes = postTaskMessage(
    workflowState,
    orgState,
    supervisor.id,
    task.taskId,
    supervisor.roleTier === 'central_director' ? 'director_note' : 'manager_review',
    `[AI Pre-Review Draft — Human confirmation still required] ${reviewNotes}`,
  );
  if (!msgRes.ok) {
    return { ok: false, workflowState, aiState, error: msgRes.error };
  }

  const nextAi = recordRequestSuccess(aiState, supervisor.id, response.tokenUsage, finishedAt);
  const usedProvider = response.usedFallbackMock ? 'mock_local' : provider.id;
  const displayPlanSummary =
    (response.isMockSimulated || usedProvider === 'mock_local') && !planSummary.includes('MOCK / SIMULATED')
      ? `[MOCK / SIMULATED] ${planSummary}`
      : planSummary;

  const rec: AiExecutionRecord = {
    id: makeAiId('exec'),
    taskId: task.taskId,
    taskTitle: task.title,
    employeeId: supervisor.id,
    employeeName: supervisor.name,
    actionType: 'manager_review_draft',
    providerUsed: usedProvider,
    modelId,
    status: 'success',
    startedAt,
    finishedAt,
    durationMs: response.durationMs,
    planSummary: displayPlanSummary,
    outputText: reviewNotes,
    tokenUsage: response.tokenUsage,
  };
  onAiStatusChange?.(supervisor.id, 'idle');

  return {
    ok: true,
    workflowState: msgRes.state,
    aiState: appendExecutionRecord(nextAi, rec, 'idle'),
    executionRecord: rec,
  };
}

// =============================================================================
// 5. Controlled Queue Processor (max 3 items per user-triggered batch)
// =============================================================================

export async function processAiQueueBatch(input: {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  aiState: AiSystemState;
  provider: AiProvider;
  maxItems?: number;
  onAiStatusChange?: (employeeId: string, status: AiEmployeeStatus) => void;
}): Promise<{
  processedCount: number;
  workflowState: WorkflowState;
  aiState: AiSystemState;
  lastError?: string;
}> {
  const limit = Math.max(1, Math.min(3, input.maxItems ?? 3));
  let wf = input.workflowState;
  let ai = input.aiState;
  let processedCount = 0;

  if (ai.config.isPaused) {
    return {
      processedCount: 0,
      workflowState: wf,
      aiState: ai,
      lastError: ai.config.pauseReason ?? 'AI processing is paused.',
    };
  }

  const batch = ai.queue.slice(0, limit);
  for (const q of batch) {
    if (ai.config.isPaused) break;

    const runner =
      q.actionType === 'director_plan'
        ? runDirectorPlanWithAi
        : q.actionType === 'manager_breakdown'
          ? runManagerBreakdownWithAi
          : q.actionType === 'manager_review_draft'
            ? runManagerReviewDraftWithAi
            : executeTaskWithAi;

    const res = await runner({
      orgState: input.orgState,
      workflowState: wf,
      aiState: ai,
      provider: input.provider,
      triggeredByActorId: q.triggeredByActorId,
      taskId: q.taskId,
      customInstruction: q.customInstruction,
      onAiStatusChange: input.onAiStatusChange,
    });
    wf = res.workflowState;
    ai = res.aiState;
    if (res.ok) {
      processedCount += 1;
    } else {
      return {
        processedCount,
        workflowState: wf,
        aiState: ai,
        lastError: res.error,
      };
    }
  }

  return {
    processedCount,
    workflowState: wf,
    aiState: ai,
  };
}

export function getAiEligibleTasksForAction(
  org: OrganizationState,
  workflow: WorkflowState,
  actionType: AiExecutionActionType,
): TaskRecord[] {
  return workflow.tasks.filter((t) => {
    if (t.isCancelled) return false;
    if (actionType === 'execute_task') {
      return (
        Boolean(t.assignedTo) &&
        t.assignedTo !== org.owner.id &&
        (t.status === 'Assigned' || t.status === 'In Progress' || t.status === 'Revision')
      );
    }
    if (actionType === 'director_plan') {
      return t.status !== 'Completed' && t.status !== 'Rejected';
    }
    if (actionType === 'manager_breakdown') {
      return Boolean(t.divisionId) && t.status !== 'Completed' && t.status !== 'Rejected';
    }
    return t.status === 'Under Review';
  });
}
