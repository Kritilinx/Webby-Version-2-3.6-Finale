import { OrganizationState } from '../../organization/types';
import {
  ActivityFilterCriteria,
  ActivityLogEntry,
  ActivityLogType,
  ApprovalRecord,
  ApprovalStatus,
  ApprovalType,
  StatusTransitionRecord,
  TaskAttachmentMeta,
  TaskFilterCriteria,
  TaskMessage,
  TaskMessageKind,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  TaskType,
  WorkflowMutationResult,
  WorkflowState,
} from '../types';
import {
  canAcceptOrRejectAssignment,
  canAssignTask,
  canCreateTask,
  canEditTaskDetails,
  canGrantOwnerApproval,
  canPublishTaskResult,
  canReviewTask,
  canSubmitWorkOrProgress,
  canViewTask,
  resolveActorIdentity,
} from './permissions';
import { isStatusTransitionAllowed } from './workflowTransitions';

function makeId(prefix: string, seed = 'item'): string {
  const slug = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 14);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${slug || 'rec'}_${Date.now().toString(36)}_${rand}`;
}

function appendLog(
  logs: ActivityLogEntry[],
  entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>,
  now: number,
): ActivityLogEntry[] {
  const full: ActivityLogEntry = {
    id: makeId('log', entry.activityType),
    timestamp: now,
    ...entry,
  };
  return [full, ...logs];
}

export function hasOwnerProductApprovalForTask(
  state: WorkflowState,
  org: OrganizationState,
  task: TaskRecord,
): boolean {
  const isOwnerApproved = (approval: ApprovalRecord | undefined): boolean =>
    Boolean(
      approval &&
        approval.type === 'product_approval' &&
        approval.status === 'Approved' &&
        approval.decidedByTier === 'owner' &&
        approval.decidedBy === org.owner.id,
    );

  if (task.linkedProductApprovalId) {
    const linked = state.approvals.find((a) => a.id === task.linkedProductApprovalId);
    if (isOwnerApproved(linked)) return true;
  }

  const directTaskApproval = state.approvals.find(
    (a) => a.taskId === task.taskId && a.type === 'product_approval',
  );
  if (isOwnerApproved(directTaskApproval)) return true;

  if (task.parentTaskId) {
    const parentApproval = state.approvals.find(
      (a) => a.taskId === task.parentTaskId && a.type === 'product_approval',
    );
    if (isOwnerApproved(parentApproval)) return true;
  }

  return false;
}

export interface CreateTaskInput {
  title: string;
  description: string;
  taskType: TaskType;
  divisionId: string | null;
  assignedTo: string | null;
  parentTaskId?: string | null;
  priority: TaskPriority;
  dueDate?: number | null;
  expectedOutput: string;
  linkedProductApprovalId?: string | null;
  linkedProductId?: string | null;
  asDraft?: boolean;
}

export function createTask(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  input: CreateTaskInput,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) {
    return { ok: false, state, error: 'Active actor identity not found.' };
  }

  const title = input.title.trim();
  const description = input.description.trim();
  const expectedOutput = input.expectedOutput.trim();
  if (!title) return { ok: false, state, error: 'Task title is required.' };
  if (!expectedOutput) return { ok: false, state, error: 'Expected output specification is required.' };

  let parentTask: TaskRecord | null = null;
  if (input.parentTaskId) {
    parentTask = state.tasks.find((t) => t.taskId === input.parentTaskId) ?? null;
    if (!parentTask) {
      return { ok: false, state, error: 'Parent task for subtask could not be found.' };
    }
    if (parentTask.isCancelled) {
      return { ok: false, state, error: 'Cannot create a subtask under a cancelled task.' };
    }
  }

  const assignee = input.assignedTo ? resolveActorIdentity(org, input.assignedTo) : null;
  if (input.assignedTo && !assignee) {
    return { ok: false, state, error: 'Selected assignee does not exist or is inactive.' };
  }

  const resolvedDivisionId =
    input.divisionId ??
    parentTask?.divisionId ??
    (assignee && assignee.divisionId ? assignee.divisionId : null);

  if (resolvedDivisionId && !org.divisions.some((d) => d.id === resolvedDivisionId)) {
    return { ok: false, state, error: 'Selected division does not exist.' };
  }

  const perm = canCreateTask(org, actorId, resolvedDivisionId, input.assignedTo, parentTask);
  if (!perm.allowed) {
    return { ok: false, state, error: perm.reason };
  }

  if (input.taskType === 'content_production' && input.linkedProductId) {
    const linkedApr = input.linkedProductApprovalId
      ? state.approvals.find((a) => a.id === input.linkedProductApprovalId)
      : undefined;
    const isApprovedByOwner = Boolean(
      linkedApr &&
        linkedApr.type === 'product_approval' &&
        linkedApr.status === 'Approved' &&
        linkedApr.decidedByTier === 'owner' &&
        linkedApr.decidedBy === org.owner.id,
    );
    if (!isApprovedByOwner) {
      return {
        ok: false,
        state,
        error:
          'Produksi konten ditolak: produk (Research maupun Manual) yang ditautkan belum mendapatkan persetujuan resmi Owner (product_approval).',
      };
    }
  }

  const now = Date.now();
  const taskId = makeId('task', title);
  const initialStatus: TaskStatus = !input.asDraft && input.assignedTo ? 'Assigned' : 'Draft';

  const initialTransition: StatusTransitionRecord = {
    id: makeId('tr', 'init'),
    taskId,
    actorId: actor.id,
    actorName: actor.name,
    actorTier: actor.tier,
    fromStatus: null,
    toStatus: initialStatus,
    timestamp: now,
    note: initialStatus === 'Assigned' ? 'Created and assigned immediately.' : 'Created as Draft.',
  };

  const newTask: TaskRecord = {
    taskId,
    title,
    description: description || `${title} operational scope.`,
    taskType: input.taskType,
    createdBy: actor.id,
    assignedBy: initialStatus === 'Assigned' ? actor.id : null,
    assignedTo: input.assignedTo,
    divisionId: resolvedDivisionId,
    parentTaskId: parentTask ? parentTask.taskId : null,
    priority: input.priority,
    status: initialStatus,
    createdAt: now,
    updatedAt: now,
    dueDate: input.dueDate ?? null,
    expectedOutput,
    progress: 0,
    result: '',
    reviewNotes: '',
    attachments: [],
    statusHistory: [initialTransition],
    isCancelled: false,
    cancelledAt: null,
    cancelledBy: null,
    cancellationReason: '',
    linkedProductApprovalId: input.linkedProductApprovalId ?? parentTask?.linkedProductApprovalId ?? null,
    linkedProductId: input.linkedProductId ?? parentTask?.linkedProductId ?? null,
    publicationApproved: false,
    isPublished: false,
  };

  let nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: resolvedDivisionId,
      taskId,
      approvalId: null,
      activityType: 'task_created',
      summary: `${actor.name} created ${parentTask ? 'subtask' : 'task'} "${title}"`,
    },
    now,
  );

  if (initialStatus === 'Assigned' && assignee) {
    nextLogs = appendLog(
      nextLogs,
      {
        actorId: actor.id,
        actorName: actor.name,
        actorTier: actor.tier,
        divisionId: resolvedDivisionId,
        taskId,
        approvalId: null,
        activityType: 'task_assigned',
        summary: `${actor.name} assigned "${title}" to ${assignee.name}`,
      },
      now + 1,
    );
  }

  return {
    ok: true,
    createdId: taskId,
    state: {
      ...state,
      tasks: [newTask, ...state.tasks],
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export interface UpdateTaskPatch {
  title?: string;
  description?: string;
  taskType?: TaskType;
  priority?: TaskPriority;
  dueDate?: number | null;
  expectedOutput?: string;
  linkedProductApprovalId?: string | null;
  linkedProductId?: string | null;
  newAttachment?: Omit<TaskAttachmentMeta, 'id' | 'addedBy' | 'addedAt'>;
}

export function updateTaskDetails(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
  patch: UpdateTaskPatch,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  if (!actor || !existing) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }

  const perm = canEditTaskDetails(org, actorId, existing);
  if (!perm.allowed) {
    return { ok: false, state, error: perm.reason };
  }

  const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
  const nextOutput = patch.expectedOutput !== undefined ? patch.expectedOutput.trim() : existing.expectedOutput;
  if (!nextTitle) return { ok: false, state, error: 'Task title cannot be empty.' };
  if (!nextOutput) return { ok: false, state, error: 'Expected output cannot be empty.' };

  const now = Date.now();
  const nextAttachments = patch.newAttachment
    ? [
        ...existing.attachments,
        {
          id: makeId('att', patch.newAttachment.name),
          name: patch.newAttachment.name.trim(),
          kind: patch.newAttachment.kind.trim() || 'Document',
          sizeLabel: patch.newAttachment.sizeLabel.trim() || 'Meta',
          addedBy: actor.id,
          addedAt: now,
        },
      ]
    : existing.attachments;

  const updated: TaskRecord = {
    ...existing,
    title: nextTitle,
    description: patch.description !== undefined ? patch.description.trim() : existing.description,
    taskType: patch.taskType ?? existing.taskType,
    priority: patch.priority ?? existing.priority,
    dueDate: patch.dueDate !== undefined ? patch.dueDate : existing.dueDate,
    expectedOutput: nextOutput,
    linkedProductApprovalId:
      patch.linkedProductApprovalId !== undefined
        ? patch.linkedProductApprovalId
        : existing.linkedProductApprovalId,
    linkedProductId:
      patch.linkedProductId !== undefined
        ? patch.linkedProductId
        : (existing.linkedProductId ?? null),
    attachments: nextAttachments,
    updatedAt: now,
  };

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: updated.divisionId,
      taskId,
      approvalId: null,
      activityType: 'task_updated',
      summary: `${actor.name} updated details for "${updated.title}"`,
    },
    now,
  );

  return {
    ok: true,
    state: {
      ...state,
      tasks: state.tasks.map((t) => (t.taskId === taskId ? updated : t)),
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function assignTask(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
  targetAssigneeId: string,
  note?: string,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  const target = resolveActorIdentity(org, targetAssigneeId);
  if (!actor || !existing || !target) {
    return { ok: false, state, error: 'Task, actor, or target assignee not found.' };
  }
  if (existing.isCancelled) {
    return { ok: false, state, error: 'Cancelled tasks cannot be reassigned.' };
  }

  const perm = canAssignTask(org, actorId, existing, targetAssigneeId);
  if (!perm.allowed) {
    return { ok: false, state, error: perm.reason };
  }

  const now = Date.now();
  let nextStatus = existing.status;
  const nextHistory = [...existing.statusHistory];

  if (existing.status === 'Draft' || existing.status === 'Rejected' || existing.status === 'Failed') {
    if (!isStatusTransitionAllowed(existing.status, 'Assigned')) {
      return { ok: false, state, error: `Cannot assign task from status ${existing.status}.` };
    }
    nextStatus = 'Assigned';
    nextHistory.push({
      id: makeId('tr', 'assign'),
      taskId,
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      fromStatus: existing.status,
      toStatus: 'Assigned',
      timestamp: now,
      note: note?.trim() || `Assigned to ${target.name}.`,
    });
  }

  const nextDivisionId = target.divisionId ?? existing.divisionId;
  const updated: TaskRecord = {
    ...existing,
    assignedBy: actor.id,
    assignedTo: target.id,
    divisionId: nextDivisionId,
    status: nextStatus,
    statusHistory: nextHistory,
    updatedAt: now,
  };

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: nextDivisionId,
      taskId,
      approvalId: null,
      activityType: 'task_assigned',
      summary: `${actor.name} assigned "${updated.title}" to ${target.name}`,
      details: note?.trim() || undefined,
    },
    now,
  );

  return {
    ok: true,
    state: {
      ...state,
      tasks: state.tasks.map((t) => (t.taskId === taskId ? updated : t)),
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function acceptAssignedTask(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
  note?: string,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  if (!actor || !existing) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }

  const perm = canAcceptOrRejectAssignment(org, actorId, existing);
  if (!perm.allowed) {
    return { ok: false, state, error: perm.reason };
  }

  if (!isStatusTransitionAllowed(existing.status, 'In Progress')) {
    return {
      ok: false,
      state,
      error: `Illegal status transition from "${existing.status}" to "In Progress".`,
    };
  }

  if (existing.taskType === 'content_production' && !hasOwnerProductApprovalForTask(state, org, existing)) {
    return {
      ok: false,
      state,
      error:
        'Content production blocked: Owner must approve the product concept before content production can start.',
    };
  }

  const now = Date.now();
  const transition: StatusTransitionRecord = {
    id: makeId('tr', 'accept'),
    taskId,
    actorId: actor.id,
    actorName: actor.name,
    actorTier: actor.tier,
    fromStatus: existing.status,
    toStatus: 'In Progress',
    timestamp: now,
    note: note?.trim() || 'Assignment accepted and work started.',
  };

  const updated: TaskRecord = {
    ...existing,
    assignedTo: existing.assignedTo ?? actor.id,
    status: 'In Progress',
    statusHistory: [...existing.statusHistory, transition],
    updatedAt: now,
  };

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: updated.divisionId,
      taskId,
      approvalId: null,
      activityType: 'task_accepted',
      summary: `${actor.name} accepted "${updated.title}" and started work`,
      details: note?.trim() || undefined,
    },
    now,
  );

  return {
    ok: true,
    state: {
      ...state,
      tasks: state.tasks.map((t) => (t.taskId === taskId ? updated : t)),
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function rejectAssignedTask(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
  reason: string,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  if (!actor || !existing) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }

  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { ok: false, state, error: 'A clear reason is required when rejecting an assigned task.' };
  }

  const perm = canAcceptOrRejectAssignment(org, actorId, existing);
  if (!perm.allowed) {
    return { ok: false, state, error: perm.reason };
  }

  if (!isStatusTransitionAllowed(existing.status, 'Rejected')) {
    return { ok: false, state, error: `Cannot reject task from status "${existing.status}".` };
  }

  const now = Date.now();
  const transition: StatusTransitionRecord = {
    id: makeId('tr', 'reject'),
    taskId,
    actorId: actor.id,
    actorName: actor.name,
    actorTier: actor.tier,
    fromStatus: existing.status,
    toStatus: 'Rejected',
    timestamp: now,
    note: cleanReason,
  };

  const updated: TaskRecord = {
    ...existing,
    status: 'Rejected',
    reviewNotes: cleanReason,
    statusHistory: [...existing.statusHistory, transition],
    updatedAt: now,
  };

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: updated.divisionId,
      taskId,
      approvalId: null,
      activityType: 'task_rejected',
      summary: `${actor.name} rejected "${updated.title}"`,
      details: cleanReason,
    },
    now,
  );

  return {
    ok: true,
    state: {
      ...state,
      tasks: state.tasks.map((t) => (t.taskId === taskId ? updated : t)),
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function transitionTaskStatus(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
  toStatus: TaskStatus,
  note?: string,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  if (!actor || !existing) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }
  if (existing.isCancelled) {
    return { ok: false, state, error: 'Cancelled tasks cannot change status.' };
  }

  if (!isStatusTransitionAllowed(existing.status, toStatus)) {
    return {
      ok: false,
      state,
      error: `Illegal status transition: "${existing.status}" cannot transition directly to "${toStatus}".`,
    };
  }

  // Enforce role permission per target status
  if (toStatus === 'Approved' || toStatus === 'Completed' || toStatus === 'Revision') {
    const revPerm = canReviewTask(org, actorId, existing);
    if (!revPerm.allowed) {
      return { ok: false, state, error: revPerm.reason };
    }
  } else if (toStatus === 'In Progress') {
    if (existing.status === 'Assigned') {
      return acceptAssignedTask(state, org, actorId, taskId, note);
    }
    const workPerm = canSubmitWorkOrProgress(org, actorId, existing);
    const revPerm = canReviewTask(org, actorId, existing);
    if (!workPerm.allowed && !revPerm.allowed) {
      return { ok: false, state, error: 'Only the assignee or reviewer can resume work.' };
    }
    if (existing.taskType === 'content_production' && !hasOwnerProductApprovalForTask(state, org, existing)) {
      return {
        ok: false,
        state,
        error: 'Content production cannot proceed without Owner product approval.',
      };
    }
  } else if (toStatus === 'Under Review') {
    const workPerm = canSubmitWorkOrProgress(org, actorId, existing);
    if (!workPerm.allowed) {
      return { ok: false, state, error: workPerm.reason };
    }
  } else if (toStatus === 'Awaiting Approval') {
    const canEscalate =
      actor.tier === 'owner' ||
      actor.tier === 'central_director' ||
      (actor.tier === 'division_manager' && existing.divisionId === actor.divisionId);
    if (!canEscalate) {
      return {
        ok: false,
        state,
        error: 'Only Division Manager, Central Director, or Owner can route a task to Awaiting Approval.',
      };
    }
  } else if (toStatus === 'Rejected' || toStatus === 'Failed') {
    const revPerm = canReviewTask(org, actorId, existing);
    const workPerm = canSubmitWorkOrProgress(org, actorId, existing);
    if (!revPerm.allowed && !(toStatus === 'Failed' && workPerm.allowed)) {
      return { ok: false, state, error: 'Insufficient authority to mark this task as Rejected or Failed.' };
    }
  } else if (toStatus === 'Assigned') {
    const editPerm = canEditTaskDetails(org, actorId, existing);
    if (!editPerm.allowed) {
      return { ok: false, state, error: editPerm.reason };
    }
  }

  const now = Date.now();
  const cleanNote = note?.trim();
  const transition: StatusTransitionRecord = {
    id: makeId('tr', 'stat'),
    taskId,
    actorId: actor.id,
    actorName: actor.name,
    actorTier: actor.tier,
    fromStatus: existing.status,
    toStatus,
    timestamp: now,
    note: cleanNote,
  };

  const updated: TaskRecord = {
    ...existing,
    status: toStatus,
    reviewNotes: cleanNote && (toStatus === 'Revision' || toStatus === 'Rejected' || toStatus === 'Approved')
      ? cleanNote
      : existing.reviewNotes,
    statusHistory: [...existing.statusHistory, transition],
    updatedAt: now,
  };

  const activityType: ActivityLogType =
    toStatus === 'Completed'
      ? 'task_completed'
      : toStatus === 'Revision'
        ? 'revision_requested'
        : 'status_changed';

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: updated.divisionId,
      taskId,
      approvalId: null,
      activityType,
      summary: `${actor.name} changed "${updated.title}" from ${existing.status} to ${toStatus}`,
      details: cleanNote,
    },
    now,
  );

  return {
    ok: true,
    state: {
      ...state,
      tasks: state.tasks.map((t) => (t.taskId === taskId ? updated : t)),
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function submitTaskProgress(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
  progressValue: number,
  reportMessage: string,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  if (!actor || !existing) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }

  const perm = canSubmitWorkOrProgress(org, actorId, existing);
  if (!perm.allowed) {
    return { ok: false, state, error: perm.reason };
  }

  let workingState = state;
  let targetTask = existing;

  if (existing.status === 'Assigned') {
    const accepted = acceptAssignedTask(workingState, org, actorId, taskId, 'Started work via progress update.');
    if (!accepted.ok) return accepted;
    workingState = accepted.state;
    targetTask = workingState.tasks.find((t) => t.taskId === taskId)!;
  } else if (existing.status === 'Revision') {
    const resumed = transitionTaskStatus(workingState, org, actorId, taskId, 'In Progress', 'Resuming revision work.');
    if (!resumed.ok) return resumed;
    workingState = resumed.state;
    targetTask = workingState.tasks.find((t) => t.taskId === taskId)!;
  } else if (existing.status !== 'In Progress') {
    return {
      ok: false,
      state,
      error: `Progress updates require task status "In Progress" or "Revision" (currently "${existing.status}").`,
    };
  }

  const progress = Math.max(0, Math.min(100, Math.round(progressValue)));
  const cleanMsg = reportMessage.trim() || `Updated task progress to ${progress}%.`;
  const now = Date.now();

  const msg: TaskMessage = {
    id: makeId('msg', 'prog'),
    taskId,
    senderId: actor.id,
    senderName: actor.name,
    senderTier: actor.tier,
    kind: 'progress_report',
    content: cleanMsg,
    progressSnapshot: progress,
    createdAt: now,
  };

  const updatedTask: TaskRecord = {
    ...targetTask,
    progress,
    updatedAt: now,
  };

  const nextLogs = appendLog(
    workingState.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: updatedTask.divisionId,
      taskId,
      approvalId: null,
      activityType: 'progress_submitted',
      summary: `${actor.name} updated progress to ${progress}% on "${updatedTask.title}"`,
      details: cleanMsg,
    },
    now,
  );

  return {
    ok: true,
    state: {
      ...workingState,
      tasks: workingState.tasks.map((t) => (t.taskId === taskId ? updatedTask : t)),
      messages: [...workingState.messages, msg],
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function submitTaskResult(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
  resultText: string,
  attachmentMeta?: Omit<TaskAttachmentMeta, 'id' | 'addedBy' | 'addedAt'> | null,
  note?: string,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  if (!actor || !existing) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }

  const perm = canSubmitWorkOrProgress(org, actorId, existing);
  if (!perm.allowed) {
    return { ok: false, state, error: perm.reason };
  }

  const cleanResult = resultText.trim();
  if (!cleanResult) {
    return { ok: false, state, error: 'Result summary is required when submitting work.' };
  }

  if (existing.status !== 'In Progress' && existing.status !== 'Revision') {
    return {
      ok: false,
      state,
      error: `Cannot submit work result from status "${existing.status}". Move task to In Progress first.`,
    };
  }

  if (!isStatusTransitionAllowed(existing.status, 'Under Review')) {
    return { ok: false, state, error: 'Transition to Under Review is not allowed from current state.' };
  }

  const now = Date.now();
  const transition: StatusTransitionRecord = {
    id: makeId('tr', 'submit'),
    taskId,
    actorId: actor.id,
    actorName: actor.name,
    actorTier: actor.tier,
    fromStatus: existing.status,
    toStatus: 'Under Review',
    timestamp: now,
    note: note?.trim() || 'Submitted deliverable result for review.',
  };

  const nextAttachments = attachmentMeta?.name.trim()
    ? [
        ...existing.attachments,
        {
          id: makeId('att', attachmentMeta.name),
          name: attachmentMeta.name.trim(),
          kind: attachmentMeta.kind.trim() || 'Deliverable',
          sizeLabel: attachmentMeta.sizeLabel.trim() || 'File',
          addedBy: actor.id,
          addedAt: now,
        },
      ]
    : existing.attachments;

  const updated: TaskRecord = {
    ...existing,
    status: 'Under Review',
    progress: 100,
    result: cleanResult,
    attachments: nextAttachments,
    statusHistory: [...existing.statusHistory, transition],
    updatedAt: now,
  };

  const msg: TaskMessage = {
    id: makeId('msg', 'sub'),
    taskId,
    senderId: actor.id,
    senderName: actor.name,
    senderTier: actor.tier,
    kind: 'work_submission',
    content: note?.trim() ? `${cleanResult}\n\nNote: ${note.trim()}` : cleanResult,
    progressSnapshot: 100,
    createdAt: now,
  };

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: updated.divisionId,
      taskId,
      approvalId: null,
      activityType: 'result_submitted',
      summary: `${actor.name} submitted deliverable for "${updated.title}"`,
    },
    now,
  );

  return {
    ok: true,
    state: {
      ...state,
      tasks: state.tasks.map((t) => (t.taskId === taskId ? updated : t)),
      messages: [...state.messages, msg],
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function reviewTaskSubmission(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
  decision: 'Approved' | 'Revision' | 'Awaiting Approval' | 'Rejected' | 'Completed',
  reviewNotes: string,
  escalateApprovalType?: ApprovalType,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  if (!actor || !existing) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }

  const perm = canReviewTask(org, actorId, existing);
  if (!perm.allowed) {
    return { ok: false, state, error: perm.reason };
  }

  const cleanNotes = reviewNotes.trim();
  if (!cleanNotes && (decision === 'Revision' || decision === 'Rejected')) {
    return { ok: false, state, error: 'Review notes are required when requesting revision or rejecting work.' };
  }

  if (!isStatusTransitionAllowed(existing.status, decision)) {
    return {
      ok: false,
      state,
      error: `Cannot review task from "${existing.status}" directly to "${decision}".`,
    };
  }

  const now = Date.now();
  const transition: StatusTransitionRecord = {
    id: makeId('tr', 'rev'),
    taskId,
    actorId: actor.id,
    actorName: actor.name,
    actorTier: actor.tier,
    fromStatus: existing.status,
    toStatus: decision,
    timestamp: now,
    note: cleanNotes || `Reviewed as ${decision}.`,
  };

  const updated: TaskRecord = {
    ...existing,
    status: decision,
    reviewNotes: cleanNotes || existing.reviewNotes,
    statusHistory: [...existing.statusHistory, transition],
    updatedAt: now,
  };

  const msgKind: TaskMessageKind = actor.tier === 'central_director' || actor.tier === 'owner' ? 'director_note' : 'manager_review';
  const msg: TaskMessage = {
    id: makeId('msg', 'rev'),
    taskId,
    senderId: actor.id,
    senderName: actor.name,
    senderTier: actor.tier,
    kind: msgKind,
    content: `[${decision}] ${cleanNotes || 'Review recorded.'}`,
    createdAt: now,
  };

  let nextApprovals = state.approvals;
  let createdApprovalId: string | null = null;
  let nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: updated.divisionId,
      taskId,
      approvalId: null,
      activityType:
        decision === 'Revision'
          ? 'revision_requested'
          : decision === 'Completed'
            ? 'task_completed'
            : 'review_completed',
      summary: `${actor.name} marked "${updated.title}" as ${decision}`,
      details: cleanNotes || undefined,
    },
    now,
  );

  if (decision === 'Awaiting Approval' && escalateApprovalType) {
    const existingPending = nextApprovals.find(
      (a) => a.taskId === taskId && a.type === escalateApprovalType && a.status === 'Pending',
    );
    if (!existingPending) {
      const apr: ApprovalRecord = {
        id: makeId('apr', escalateApprovalType),
        taskId,
        type: escalateApprovalType,
        title: `${escalateApprovalType === 'product_approval' ? 'Product Approval' : escalateApprovalType === 'content_publication' ? 'Publication Approval' : 'Owner Approval'}: ${updated.title}`,
        summary: cleanNotes || updated.expectedOutput,
        divisionId: updated.divisionId,
        requestedBy: actor.id,
        requestedByName: actor.name,
        requestedAt: now,
        status: 'Pending',
        decidedBy: null,
        decidedByName: null,
        decidedByTier: null,
        decidedAt: null,
        decisionNotes: '',
      };
      createdApprovalId = apr.id;
      nextApprovals = [apr, ...nextApprovals];
      nextLogs = appendLog(
        nextLogs,
        {
          actorId: actor.id,
          actorName: actor.name,
          actorTier: actor.tier,
          divisionId: updated.divisionId,
          taskId,
          approvalId: apr.id,
          activityType: 'approval_requested',
          summary: `${actor.name} requested Owner approval (${escalateApprovalType}) for "${updated.title}"`,
        },
        now + 1,
      );
    }
  }

  return {
    ok: true,
    createdId: createdApprovalId ?? undefined,
    state: {
      ...state,
      tasks: state.tasks.map((t) => (t.taskId === taskId ? updated : t)),
      messages: [...state.messages, msg],
      approvals: nextApprovals,
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function cancelTask(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
  reason: string,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  if (!actor || !existing) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }
  if (existing.isCancelled) {
    return { ok: false, state, error: 'This task is already cancelled.' };
  }

  const perm = canEditTaskDetails(org, actorId, existing);
  if (!perm.allowed) {
    return { ok: false, state, error: perm.reason };
  }

  const cleanReason = reason.trim();
  if (!cleanReason) {
    return { ok: false, state, error: 'A cancellation reason is required for audit trail integrity.' };
  }

  const now = Date.now();
  const nextStatus: TaskStatus = 'Rejected';
  const transition: StatusTransitionRecord = {
    id: makeId('tr', 'cancel'),
    taskId,
    actorId: actor.id,
    actorName: actor.name,
    actorTier: actor.tier,
    fromStatus: existing.status,
    toStatus: nextStatus,
    timestamp: now,
    note: `Cancelled: ${cleanReason}`,
  };

  const updated: TaskRecord = {
    ...existing,
    status: nextStatus,
    isCancelled: true,
    cancelledAt: now,
    cancelledBy: actor.id,
    cancellationReason: cleanReason,
    statusHistory: [...existing.statusHistory, transition],
    updatedAt: now,
  };

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: updated.divisionId,
      taskId,
      approvalId: null,
      activityType: 'task_cancelled',
      summary: `${actor.name} cancelled "${updated.title}"`,
      details: cleanReason,
    },
    now,
  );

  return {
    ok: true,
    state: {
      ...state,
      tasks: state.tasks.map((t) => (t.taskId === taskId ? updated : t)),
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function postTaskMessage(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
  kind: TaskMessageKind,
  content: string,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  if (!actor || !existing) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }

  if (!canViewTask(org, actorId, existing, state.tasks)) {
    return { ok: false, state, error: 'You do not have access to post messages on this task.' };
  }

  const clean = content.trim();
  if (!clean) {
    return { ok: false, state, error: 'Message content cannot be empty.' };
  }

  const now = Date.now();
  const msg: TaskMessage = {
    id: makeId('msg', kind),
    taskId,
    senderId: actor.id,
    senderName: actor.name,
    senderTier: actor.tier,
    kind,
    content: clean,
    createdAt: now,
  };

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: existing.divisionId,
      taskId,
      approvalId: null,
      activityType: 'communication_posted',
      summary: `${actor.name} posted a ${kind.replace('_', ' ')} on "${existing.title}"`,
      details: clean.slice(0, 140),
    },
    now,
  );

  return {
    ok: true,
    createdId: msg.id,
    state: {
      ...state,
      messages: [...state.messages, msg],
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function requestApproval(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  input: {
    taskId: string;
    type: ApprovalType;
    title?: string;
    summary: string;
  },
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const task = state.tasks.find((t) => t.taskId === input.taskId);
  if (!actor || !task) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }

  if (!canViewTask(org, actorId, task, state.tasks)) {
    return { ok: false, state, error: 'You cannot request approval for a task outside your visibility scope.' };
  }

  if (task.isCancelled) {
    return { ok: false, state, error: 'Cancelled tasks cannot request Owner approval.' };
  }

  const duplicatePending = state.approvals.find(
    (a) => a.taskId === task.taskId && a.type === input.type && a.status === 'Pending',
  );
  if (duplicatePending) {
    return {
      ok: false,
      state,
      error: `There is already a pending ${input.type.replace('_', ' ')} request for this task.`,
    };
  }

  const summary = input.summary.trim() || task.expectedOutput;
  const now = Date.now();
  const typeLabel =
    input.type === 'product_approval'
      ? 'Product Approval'
      : input.type === 'content_publication'
        ? 'Publication Approval'
        : 'Owner Special Approval';

  const approval: ApprovalRecord = {
    id: makeId('apr', input.type),
    taskId: task.taskId,
    type: input.type,
    title: input.title?.trim() || `${typeLabel}: ${task.title}`,
    summary,
    divisionId: task.divisionId,
    requestedBy: actor.id,
    requestedByName: actor.name,
    requestedAt: now,
    status: 'Pending',
    decidedBy: null,
    decidedByName: null,
    decidedByTier: null,
    decidedAt: null,
    decisionNotes: '',
  };

  let nextTasks = state.tasks;
  if (
    task.status !== 'Awaiting Approval' &&
    task.status !== 'Completed' &&
    isStatusTransitionAllowed(task.status, 'Awaiting Approval')
  ) {
    const tr: StatusTransitionRecord = {
      id: makeId('tr', 'apr'),
      taskId: task.taskId,
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      fromStatus: task.status,
      toStatus: 'Awaiting Approval',
      timestamp: now,
      note: `Requested ${typeLabel} from Owner.`,
    };
    nextTasks = state.tasks.map((t) =>
      t.taskId === task.taskId
        ? {
            ...t,
            status: 'Awaiting Approval',
            statusHistory: [...t.statusHistory, tr],
            updatedAt: now,
          }
        : t,
    );
  }

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: task.divisionId,
      taskId: task.taskId,
      approvalId: approval.id,
      activityType: 'approval_requested',
      summary: `${actor.name} submitted ${typeLabel} request for "${task.title}"`,
      details: summary,
    },
    now,
  );

  return {
    ok: true,
    createdId: approval.id,
    state: {
      ...state,
      tasks: nextTasks,
      approvals: [approval, ...state.approvals],
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function decideApproval(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  approvalId: string,
  decision: Exclude<ApprovalStatus, 'Pending'>,
  decisionNotes: string,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const approval = state.approvals.find((a) => a.id === approvalId);
  if (!actor || !approval) {
    return { ok: false, state, error: 'Approval request or actor not found.' };
  }

  // Critical Owner-only governance lock (Direktur Pusat, Manager, Employee are all blocked)
  const perm = canGrantOwnerApproval(org, actorId, approval.type);
  if (!perm.allowed) {
    return { ok: false, state, error: perm.reason };
  }

  const cleanNotes = decisionNotes.trim();
  if (!cleanNotes && (decision === 'Rejected' || decision === 'Revision Requested')) {
    return { ok: false, state, error: 'Decision notes are required when rejecting or requesting revision.' };
  }

  const now = Date.now();
  const updatedApproval: ApprovalRecord = {
    ...approval,
    status: decision,
    decidedBy: actor.id,
    decidedByName: actor.name,
    decidedByTier: actor.tier,
    decidedAt: now,
    decisionNotes: cleanNotes || `${decision} by Owner.`,
  };

  let nextTasks = state.tasks;
  const linkedTask = state.tasks.find((t) => t.taskId === approval.taskId);
  if (linkedTask) {
    let nextTaskStatus: TaskStatus = linkedTask.status;
    const nextHistory = [...linkedTask.statusHistory];
    let nextPubApproved = linkedTask.publicationApproved;

    if (decision === 'Approved') {
      if (approval.type === 'content_publication') {
        nextPubApproved = true;
      }
      if (linkedTask.status !== 'Completed' && isStatusTransitionAllowed(linkedTask.status, 'Approved')) {
        nextTaskStatus = 'Approved';
        nextHistory.push({
          id: makeId('tr', 'owner_ok'),
          taskId: linkedTask.taskId,
          actorId: actor.id,
          actorName: actor.name,
          actorTier: actor.tier,
          fromStatus: linkedTask.status,
          toStatus: 'Approved',
          timestamp: now,
          note: `Owner approved (${approval.type}): ${updatedApproval.decisionNotes}`,
        });
      }
    } else if (decision === 'Revision Requested') {
      if (approval.type === 'content_publication') {
        nextPubApproved = false;
      }
      if (isStatusTransitionAllowed(linkedTask.status, 'Revision')) {
        nextTaskStatus = 'Revision';
        nextHistory.push({
          id: makeId('tr', 'owner_rev'),
          taskId: linkedTask.taskId,
          actorId: actor.id,
          actorName: actor.name,
          actorTier: actor.tier,
          fromStatus: linkedTask.status,
          toStatus: 'Revision',
          timestamp: now,
          note: `Owner requested revision: ${updatedApproval.decisionNotes}`,
        });
      }
    } else if (decision === 'Rejected') {
      if (approval.type === 'content_publication') {
        nextPubApproved = false;
      }
      if (isStatusTransitionAllowed(linkedTask.status, 'Rejected')) {
        nextTaskStatus = 'Rejected';
        nextHistory.push({
          id: makeId('tr', 'owner_rej'),
          taskId: linkedTask.taskId,
          actorId: actor.id,
          actorName: actor.name,
          actorTier: actor.tier,
          fromStatus: linkedTask.status,
          toStatus: 'Rejected',
          timestamp: now,
          note: `Owner rejected: ${updatedApproval.decisionNotes}`,
        });
      }
    }

    nextTasks = state.tasks.map((t) =>
      t.taskId === linkedTask.taskId
        ? {
            ...t,
            status: nextTaskStatus,
            reviewNotes: updatedApproval.decisionNotes,
            publicationApproved: nextPubApproved,
            linkedProductApprovalId:
              approval.type === 'product_approval' && decision === 'Approved'
                ? approval.id
                : t.linkedProductApprovalId,
            statusHistory: nextHistory,
            updatedAt: now,
          }
        : t,
    );
  }

  const logType: ActivityLogType =
    decision === 'Approved'
      ? 'approval_granted'
      : decision === 'Rejected'
        ? 'approval_rejected'
        : 'approval_revision_requested';

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: approval.divisionId,
      taskId: approval.taskId,
      approvalId: approval.id,
      activityType: logType,
      summary: `${actor.name} (${actor.title}) marked "${approval.title}" as ${decision}`,
      details: updatedApproval.decisionNotes,
    },
    now,
  );

  return {
    ok: true,
    state: {
      ...state,
      tasks: nextTasks,
      approvals: state.approvals.map((a) => (a.id === approvalId ? updatedApproval : a)),
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function attemptPublishTask(
  state: WorkflowState,
  org: OrganizationState,
  actorId: string,
  taskId: string,
): WorkflowMutationResult {
  const actor = resolveActorIdentity(org, actorId);
  const existing = state.tasks.find((t) => t.taskId === taskId);
  if (!actor || !existing) {
    return { ok: false, state, error: 'Task or actor not found.' };
  }

  const now = Date.now();
  const perm = canPublishTaskResult(org, actorId, existing, state.approvals);
  if (!perm.allowed) {
    const blockedLogs = appendLog(
      state.activityLogs,
      {
        actorId: actor.id,
        actorName: actor.name,
        actorTier: actor.tier,
        divisionId: existing.divisionId,
        taskId,
        approvalId: null,
        activityType: 'publication_blocked',
        summary: `Blocked publication attempt on "${existing.title}" by ${actor.name}`,
        details: perm.reason,
      },
      now,
    );
    return {
      ok: false,
      error: perm.reason,
      state: {
        ...state,
        activityLogs: blockedLogs,
        lastSavedAt: now,
      },
    };
  }

  const updated: TaskRecord = {
    ...existing,
    isPublished: true,
    updatedAt: now,
  };

  const nextLogs = appendLog(
    state.activityLogs,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: existing.divisionId,
      taskId,
      approvalId: null,
      activityType: 'task_published',
      summary: `${actor.name} published Owner-approved deliverable "${existing.title}"`,
    },
    now,
  );

  return {
    ok: true,
    state: {
      ...state,
      tasks: state.tasks.map((t) => (t.taskId === taskId ? updated : t)),
      activityLogs: nextLogs,
      lastSavedAt: now,
    },
  };
}

export function filterTasks(
  tasks: TaskRecord[],
  criteria: TaskFilterCriteria,
): TaskRecord[] {
  const query = (criteria.search ?? '').trim().toLowerCase();
  return tasks.filter((t) => {
    if (!criteria.includeCancelled && t.isCancelled) return false;
    if (criteria.topLevelOnly && t.parentTaskId !== null) return false;
    if (criteria.divisionId && criteria.divisionId !== 'all' && t.divisionId !== criteria.divisionId) {
      return false;
    }
    if (criteria.status && criteria.status !== 'all' && t.status !== criteria.status) {
      return false;
    }
    if (criteria.priority && criteria.priority !== 'all' && t.priority !== criteria.priority) {
      return false;
    }
    if (criteria.taskType && criteria.taskType !== 'all' && t.taskType !== criteria.taskType) {
      return false;
    }
    if (criteria.assignedTo && criteria.assignedTo !== 'all' && t.assignedTo !== criteria.assignedTo) {
      return false;
    }
    if (query) {
      const matchTitle = t.title.toLowerCase().includes(query);
      const matchDesc = t.description.toLowerCase().includes(query);
      const matchId = t.taskId.toLowerCase().includes(query);
      if (!matchTitle && !matchDesc && !matchId) return false;
    }
    return true;
  });
}

export function filterActivityLogs(
  logs: ActivityLogEntry[],
  criteria: ActivityFilterCriteria,
  now = Date.now(),
): ActivityLogEntry[] {
  const query = (criteria.search ?? '').trim().toLowerCase();
  const range = criteria.timeRange ?? 'all';
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  return logs.filter((entry) => {
    if (range === 'today' && entry.timestamp < startOfToday.getTime()) return false;
    if (range === '7d' && entry.timestamp < now - 7 * 86_400_000) return false;
    if (range === '30d' && entry.timestamp < now - 30 * 86_400_000) return false;
    if (criteria.actorId && criteria.actorId !== 'all' && entry.actorId !== criteria.actorId) return false;
    if (criteria.divisionId && criteria.divisionId !== 'all' && entry.divisionId !== criteria.divisionId) {
      return false;
    }
    if (criteria.activityType && criteria.activityType !== 'all' && entry.activityType !== criteria.activityType) {
      return false;
    }
    if (query) {
      const mSum = entry.summary.toLowerCase().includes(query);
      const mDet = (entry.details ?? '').toLowerCase().includes(query);
      const mAct = entry.actorName.toLowerCase().includes(query);
      if (!mSum && !mDet && !mAct) return false;
    }
    return true;
  });
}

export function getTaskSubtasks(tasks: TaskRecord[], parentTaskId: string): TaskRecord[] {
  return tasks.filter((t) => t.parentTaskId === parentTaskId);
}

export function getTaskMessages(messages: TaskMessage[], taskId: string): TaskMessage[] {
  return messages
    .filter((m) => m.taskId === taskId)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function getTaskApprovals(approvals: ApprovalRecord[], taskId: string): ApprovalRecord[] {
  return approvals
    .filter((a) => a.taskId === taskId)
    .sort((a, b) => b.requestedAt - a.requestedAt);
}

function migrateLegacyDirectorDisplay(text: string): string {
  return text.replace(/Elena Vance/g, 'Eteng Wowi');
}

export function reconcileWorkflowConsistency(state: WorkflowState): WorkflowState {
  const taskIds = new Set(state.tasks.map((t) => t.taskId));
  const cleanTasks = state.tasks.map((t) => ({
    ...t,
    parentTaskId: t.parentTaskId && taskIds.has(t.parentTaskId) && t.parentTaskId !== t.taskId ? t.parentTaskId : null,
    reviewNotes: t.reviewNotes ? migrateLegacyDirectorDisplay(t.reviewNotes) : t.reviewNotes,
    attachments: Array.isArray(t.attachments) ? t.attachments : [],
    statusHistory: Array.isArray(t.statusHistory)
      ? t.statusHistory.map((h) =>
          h.actorId === 'elena' && h.actorName === 'Elena Vance'
            ? {
                ...h,
                actorName: 'Eteng Wowi',
                note: h.note ? migrateLegacyDirectorDisplay(h.note) : h.note,
              }
            : h,
        )
      : [],
  }));
  const cleanMessages = state.messages
    .filter((m) => taskIds.has(m.taskId))
    .map((m) =>
      m.senderId === 'elena' && m.senderName === 'Elena Vance'
        ? { ...m, senderName: 'Eteng Wowi', content: migrateLegacyDirectorDisplay(m.content) }
        : m,
    );
  const cleanApprovals = state.approvals
    .filter((a) => taskIds.has(a.taskId))
    .map((a) =>
      a.requestedBy === 'elena' && a.requestedByName === 'Elena Vance'
        ? { ...a, requestedByName: 'Eteng Wowi' }
        : a,
    );
  const cleanLogs = [...state.activityLogs]
    .map((l) =>
      l.actorId === 'elena' && l.actorName === 'Elena Vance'
        ? {
            ...l,
            actorName: 'Eteng Wowi',
            summary: migrateLegacyDirectorDisplay(l.summary),
            details: l.details ? migrateLegacyDirectorDisplay(l.details) : l.details,
          }
        : l,
    )
    .sort((a, b) => b.timestamp - a.timestamp);

  return {
    schemaVersion: 2,
    tasks: cleanTasks,
    messages: cleanMessages,
    approvals: cleanApprovals,
    activityLogs: cleanLogs,
    lastSavedAt: state.lastSavedAt || Date.now(),
  };
}
