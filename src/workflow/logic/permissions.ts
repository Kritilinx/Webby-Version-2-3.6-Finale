import { OrganizationState } from '../../organization/types';
import {
  ActorIdentity,
  ApprovalRecord,
  ApprovalType,
  TaskRecord,
} from '../types';

export interface PermissionCheckResult {
  allowed: boolean;
  reason?: string;
}

export function resolveActorIdentity(
  org: OrganizationState,
  actorId: string,
): ActorIdentity | null {
  if (actorId === org.owner.id) {
    return {
      id: org.owner.id,
      name: org.owner.name,
      title: org.owner.title,
      tier: 'owner',
      divisionId: null,
      isActive: true,
    };
  }
  const emp = org.employees.find((e) => e.id === actorId);
  if (!emp || !emp.isActive) return null;
  return {
    id: emp.id,
    name: emp.name,
    title: emp.title,
    tier: emp.roleTier,
    divisionId: emp.divisionId,
    isActive: emp.isActive,
  };
}

export function canViewTask(
  org: OrganizationState,
  actorId: string,
  task: TaskRecord,
  allTasks: TaskRecord[] = [],
): boolean {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return false;

  if (actor.tier === 'owner' || actor.tier === 'central_director') {
    return true;
  }

  if (actor.tier === 'division_manager') {
    return (
      (actor.divisionId !== null && task.divisionId === actor.divisionId) ||
      task.assignedTo === actor.id ||
      task.createdBy === actor.id
    );
  }

  // Employee: strictly scoped to tasks assigned to them, created by them, or direct parent/child tasks they own
  if (task.assignedTo === actor.id || task.createdBy === actor.id) {
    return true;
  }
  if (task.parentTaskId && allTasks.length > 0) {
    const parent = allTasks.find((t) => t.taskId === task.parentTaskId);
    if (parent && parent.assignedTo === actor.id) return true;
  }
  return false;
}

export function getVisibleTasks(
  org: OrganizationState,
  actorId: string,
  tasks: TaskRecord[],
): TaskRecord[] {
  return tasks.filter((t) => canViewTask(org, actorId, t, tasks));
}

export function canCreateTask(
  org: OrganizationState,
  actorId: string,
  targetDivisionId: string | null,
  targetAssigneeId: string | null,
  parentTask?: TaskRecord | null,
): PermissionCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) {
    return { allowed: false, reason: 'Active actor identity could not be verified.' };
  }

  if (actor.tier === 'employee') {
    return {
      allowed: false,
      reason: 'Employees cannot create or assign new operational tasks. Ask your Division Manager or Central Director.',
    };
  }

  if (actor.tier === 'division_manager') {
    if (!actor.divisionId || targetDivisionId !== actor.divisionId) {
      return {
        allowed: false,
        reason: 'Division Managers can only create tasks and subtasks within their own assigned division.',
      };
    }
    if (parentTask && parentTask.divisionId !== actor.divisionId) {
      return {
        allowed: false,
        reason: 'Division Managers cannot create subtasks under tasks from another division.',
      };
    }
    if (targetAssigneeId) {
      const target = resolveActorIdentity(org, targetAssigneeId);
      if (!target) {
        return { allowed: false, reason: 'Target assignee does not exist or is inactive.' };
      }
      if (target.tier === 'owner' || target.tier === 'central_director') {
        return {
          allowed: false,
          reason: 'Division Managers cannot assign tasks upward to Owner or Central Director.',
        };
      }
      if (target.divisionId !== actor.divisionId) {
        return {
          allowed: false,
          reason: 'Division Managers can only assign work to staff within their own division.',
        };
      }
    }
    return { allowed: true };
  }

  // Owner or Central Director
  if (targetAssigneeId) {
    const target = resolveActorIdentity(org, targetAssigneeId);
    if (!target) {
      return { allowed: false, reason: 'Target assignee does not exist or is inactive.' };
    }
    if (actor.tier === 'central_director' && target.tier === 'owner') {
      return {
        allowed: false,
        reason: 'Central Director cannot assign operational tasks to the Owner.',
      };
    }
  }

  return { allowed: true };
}

export function canEditTaskDetails(
  org: OrganizationState,
  actorId: string,
  task: TaskRecord,
): PermissionCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Actor is inactive or unknown.' };

  if (actor.tier === 'owner' || actor.tier === 'central_director') {
    return { allowed: true };
  }
  if (actor.tier === 'division_manager' && task.divisionId === actor.divisionId) {
    return { allowed: true };
  }
  return {
    allowed: false,
    reason: 'Only Owner, Central Director, or the owning Division Manager can modify task metadata, priority, or deadlines.',
  };
}

export function canAssignTask(
  org: OrganizationState,
  actorId: string,
  task: TaskRecord,
  targetAssigneeId: string,
): PermissionCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Actor is inactive or unknown.' };

  const target = resolveActorIdentity(org, targetAssigneeId);
  if (!target) return { allowed: false, reason: 'Selected assignee is invalid or inactive.' };

  if (actor.tier === 'employee') {
    return { allowed: false, reason: 'Employees are not permitted to assign or reassign tasks.' };
  }

  if (actor.tier === 'division_manager') {
    if (!actor.divisionId || task.divisionId !== actor.divisionId) {
      return { allowed: false, reason: 'Division Managers can only assign tasks belonging to their own division.' };
    }
    if (target.tier === 'owner' || target.tier === 'central_director') {
      return { allowed: false, reason: 'Division Managers cannot assign tasks to Central Director or Owner.' };
    }
    if (target.divisionId !== actor.divisionId) {
      return { allowed: false, reason: 'Division Managers can only assign tasks to members of their own division.' };
    }
    return { allowed: true };
  }

  if (actor.tier === 'central_director' && target.tier === 'owner') {
    return { allowed: false, reason: 'Central Director cannot assign operational tasks to the Owner.' };
  }

  return { allowed: true };
}

export function canAcceptOrRejectAssignment(
  org: OrganizationState,
  actorId: string,
  task: TaskRecord,
): PermissionCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Actor is inactive or unknown.' };

  if (task.status !== 'Assigned') {
    return { allowed: false, reason: 'Only tasks in "Assigned" status can be accepted or rejected.' };
  }

  if (task.assignedTo === actor.id) {
    return { allowed: true };
  }

  if (
    actor.tier === 'division_manager' &&
    actor.divisionId !== null &&
    task.divisionId === actor.divisionId
  ) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'Only the assigned recipient or their Division Manager can accept or reject this assignment.',
  };
}

export function canSubmitWorkOrProgress(
  org: OrganizationState,
  actorId: string,
  task: TaskRecord,
): PermissionCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Actor is inactive or unknown.' };

  if (task.isCancelled) {
    return { allowed: false, reason: 'Cannot submit updates on a cancelled task.' };
  }

  if (task.assignedTo === actor.id) {
    return { allowed: true };
  }

  if (actor.tier === 'division_manager' && task.divisionId === actor.divisionId && !task.assignedTo) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'Only the assigned employee or responsible task holder can submit progress or work results.',
  };
}

export function canReviewTask(
  org: OrganizationState,
  actorId: string,
  task: TaskRecord,
): PermissionCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Actor is inactive or unknown.' };

  if (actor.tier === 'employee') {
    return { allowed: false, reason: 'Employees cannot review or approve work submissions.' };
  }

  // Strict anti-self-approval rule: nobody can approve/review work directly assigned to themselves
  if (task.assignedTo === actor.id) {
    return {
      allowed: false,
      reason: 'Self-approval is forbidden: you cannot review or approve a task assigned to yourself.',
    };
  }

  if (actor.tier === 'owner' || actor.tier === 'central_director') {
    return { allowed: true };
  }

  if (actor.tier === 'division_manager') {
    if (task.divisionId === actor.divisionId) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: 'Division Managers can only review submissions within their own division.',
    };
  }

  return { allowed: false, reason: 'Insufficient permission to review this task.' };
}

export function canGrantOwnerApproval(
  org: OrganizationState,
  actorId: string,
  approvalType: ApprovalType,
): PermissionCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Actor is inactive or unknown.' };

  if (actor.tier !== 'owner') {
    const label =
      approvalType === 'product_approval'
        ? 'product approval before content production'
        : approvalType === 'content_publication'
          ? 'content publication approval'
          : 'Owner special approval';
    return {
      allowed: false,
      reason: `Authorization denied: Only the Owner can grant ${label}. ${actor.title} cannot substitute for Owner sign-off.`,
    };
  }

  return { allowed: true };
}

export function canPublishTaskResult(
  org: OrganizationState,
  actorId: string,
  task: TaskRecord,
  approvals: ApprovalRecord[],
): PermissionCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Actor is inactive or unknown.' };

  if (task.isCancelled) {
    return { allowed: false, reason: 'Cancelled tasks cannot be published.' };
  }

  // Explicit permanent rule: Completed status alone does NOT permit publication!
  const ownerPublishApproval = approvals.find(
    (a) =>
      a.taskId === task.taskId &&
      a.type === 'content_publication' &&
      a.status === 'Approved' &&
      a.decidedByTier === 'owner' &&
      a.decidedBy === org.owner.id,
  );

  if (!ownerPublishApproval || !task.publicationApproved) {
    return {
      allowed: false,
      reason:
        'Publication blocked: Written deliverables require explicit Owner publication approval. "Completed" status alone does not authorize publishing.',
    };
  }

  if (actor.tier !== 'owner' && actor.tier !== 'central_director' && !(actor.tier === 'division_manager' && task.divisionId === actor.divisionId)) {
    return {
      allowed: false,
      reason: 'Only Owner, Central Director, or the owning Division Manager may mark an Owner-approved deliverable as published.',
    };
  }

  return { allowed: true };
}
