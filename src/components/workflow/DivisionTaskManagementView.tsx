import React, { useMemo, useState } from 'react';
import { Check, Plus, XCircle } from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import { canAssignTask, canCreateTask, canReviewTask } from '../../workflow/logic/permissions';
import { ActorIdentity, ApprovalType, TaskRecord, WorkflowState } from '../../workflow/types';
import { resolvePersonLabel, TaskStatusLabel } from './TaskStatusBadge';

interface DivisionTaskManagementViewProps {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  actor: ActorIdentity;
  onOpenTaskDetail: (taskId: string) => void;
  onOpenCreateForDivision: (divisionId: string, parentTask?: TaskRecord) => void;
  onAssignTask: (taskId: string, targetAssigneeId: string, note?: string) => { ok: boolean; error?: string };
  onAcceptTask: (taskId: string, note?: string) => { ok: boolean; error?: string };
  onRejectTask: (taskId: string, reason: string) => { ok: boolean; error?: string };
  onReviewTask: (
    taskId: string,
    decision: 'Approved' | 'Revision' | 'Awaiting Approval' | 'Rejected' | 'Completed',
    reviewNotes: string,
    escalateApprovalType?: ApprovalType,
  ) => { ok: boolean; error?: string };
}

export const DivisionTaskManagementView: React.FC<DivisionTaskManagementViewProps> = ({
  orgState,
  workflowState,
  actor,
  onOpenTaskDetail,
  onOpenCreateForDivision,
  onAssignTask,
  onAcceptTask,
  onRejectTask,
  onReviewTask,
}) => {
  const accessibleDivisions = useMemo(() => {
    if (actor.tier === 'owner' || actor.tier === 'central_director') {
      return orgState.divisions;
    }
    if (actor.divisionId) {
      return orgState.divisions.filter((d) => d.id === actor.divisionId);
    }
    return [];
  }, [actor, orgState.divisions]);

  const [selectedDivId, setSelectedDivId] = useState<string>(accessibleDivisions[0]?.id ?? '');
  const activeDivision =
    accessibleDivisions.find((d) => d.id === selectedDivId) ?? accessibleDivisions[0] ?? null;

  const [rejectInputs, setRejectInputs] = useState<Record<string, string>>({});
  const [assignTargets, setAssignTargets] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!activeDivision) {
    return (
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-8 text-center text-xs text-[#6e6357]">
        No division workspace is scoped to the current actor.
      </div>
    );
  }

  const divTasks = workflowState.tasks.filter(
    (t) => t.divisionId === activeDivision.id && !t.isCancelled,
  );
  const divStaff = orgState.employees.filter(
    (e) => e.divisionId === activeDivision.id && e.isActive,
  );
  const divManager = orgState.employees.find((e) => e.id === activeDivision.managerId);
  const canManageDiv =
    actor.tier === 'owner' ||
    actor.tier === 'central_director' ||
    (actor.tier === 'division_manager' && actor.divisionId === activeDivision.id);
  const canCreateInDiv = canCreateTask(orgState, actor.id, activeDivision.id, null).allowed;

  const notify = (res: { ok: boolean; error?: string }, okMsg: string) => {
    setFeedback(
      res.ok ? { type: 'ok', text: okMsg } : { type: 'err', text: res.error ?? 'Action blocked.' },
    );
  };

  return (
    <div className="space-y-4">
      {/* Header & Division Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] px-5 py-3.5">
        <div>
          <h3 className="text-sm font-bold text-[#3b332b]">Division Task Management</h3>
          <p className="text-xs text-[#6e6357]">
            {activeDivision.name} · Manager: {divManager?.name ?? 'Vacant'} · {divStaff.length} Active Staff
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] p-1">
            {accessibleDivisions.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDivId(d.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeDivision.id === d.id
                    ? 'bg-[#3b332b] text-white'
                    : 'text-[#5c5146] hover:text-[#3b332b]'
                }`}
              >
                {d.code}
              </button>
            ))}
          </div>

          {canCreateInDiv && (
            <button
              type="button"
              onClick={() => onOpenCreateForDivision(activeDivision.id)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Division Task</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-[#b9d6c1] bg-[#eef7f0] text-[#2f5d3e]'
              : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Division Task Cards */}
      {divTasks.length === 0 ? (
        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-8 text-center text-xs text-[#6e6357]">
          No active tasks in {activeDivision.name}.
        </div>
      ) : (
        <div className="space-y-3">
          {divTasks.map((task) => {
            const allowReview = canReviewTask(orgState, actor.id, task).allowed;
            return (
              <div
                key={task.taskId}
                className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onOpenTaskDetail(task.taskId)}
                      className="text-left text-sm font-bold text-[#3b332b] hover:text-[#5c8d6d] hover:underline"
                    >
                      {task.parentTaskId ? '↳ ' : ''}
                      {task.title}
                    </button>
                    <div className="mt-0.5 text-xs text-[#6e6357] tabular-nums">
                      Assignee: <strong className="text-[#3b332b]">{resolvePersonLabel(orgState, task.assignedTo)}</strong> ·{' '}
                      From: {resolvePersonLabel(orgState, task.assignedBy ?? task.createdBy)} · Progress: {task.progress}%
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <TaskStatusLabel status={task.status} />
                    {canCreateInDiv && !task.parentTaskId && (
                      <button
                        type="button"
                        onClick={() => onOpenCreateForDivision(activeDivision.id, task)}
                        className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1 text-[11px] font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
                      >
                        + Subtask
                      </button>
                    )}
                  </div>
                </div>

                {/* Incoming Director Assignment Accept / Reject */}
                {task.status === 'Assigned' && canManageDiv && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        notify(onAcceptTask(task.taskId, 'Accepted in division queue.'), 'Task accepted.')
                      }
                      className="inline-flex items-center gap-1 rounded-md bg-[#5c8d6d] px-2.5 py-1 font-semibold text-white"
                    >
                      <Check className="h-3 w-3" />
                      <span>Accept Assignment</span>
                    </button>
                    <input
                      type="text"
                      value={rejectInputs[task.taskId] ?? ''}
                      onChange={(e) =>
                        setRejectInputs((prev) => ({ ...prev, [task.taskId]: e.target.value }))
                      }
                      placeholder="Mandatory reason to reject…"
                      className="flex-1 rounded-md border border-[#dfd4c0] bg-white px-2.5 py-1 text-xs text-[#3b332b]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        notify(
                          onRejectTask(task.taskId, rejectInputs[task.taskId] ?? ''),
                          'Assignment rejected with reason.',
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-[#e8bdb0] bg-[#fdf1ee] px-2.5 py-1 font-semibold text-[#8d3826]"
                    >
                      <XCircle className="h-3 w-3" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}

                {/* Reassign inside Division */}
                {canManageDiv && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      value={assignTargets[task.taskId] ?? ''}
                      onChange={(e) =>
                        setAssignTargets((prev) => ({ ...prev, [task.taskId]: e.target.value }))
                      }
                      className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
                    >
                      <option value="">Assign / Delegate to division member…</option>
                      {divStaff
                        .filter((e) => canAssignTask(orgState, actor.id, task, e.id).allowed)
                        .map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.title})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!assignTargets[task.taskId]}
                      onClick={() =>
                        notify(
                          onAssignTask(task.taskId, assignTargets[task.taskId]),
                          'Task delegated inside division.',
                        )
                      }
                      className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 font-medium text-[#3b332b] disabled:opacity-50"
                    >
                      Assign
                    </button>
                  </div>
                )}

                {/* Manager Review Bar when employee submitted deliverable */}
                {task.status === 'Under Review' && allowReview && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#e5cd99] bg-[#fcf3df] p-2.5 text-xs">
                    <input
                      type="text"
                      value={reviewNotes[task.taskId] ?? ''}
                      onChange={(e) =>
                        setReviewNotes((prev) => ({ ...prev, [task.taskId]: e.target.value }))
                      }
                      placeholder="Manager inspection / revision notes…"
                      className="flex-1 rounded-md border border-[#dfd4c0] bg-white px-2.5 py-1 text-xs text-[#3b332b]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        notify(
                          onReviewTask(task.taskId, 'Approved', reviewNotes[task.taskId] ?? ''),
                          'Division deliverable approved.',
                        )
                      }
                      className="rounded-md bg-[#5c8d6d] px-2.5 py-1 font-semibold text-white"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        notify(
                          onReviewTask(task.taskId, 'Revision', reviewNotes[task.taskId] ?? ''),
                          'Revision requested.',
                        )
                      }
                      className="rounded-md border border-[#eabfb0] bg-[#fcede7] px-2.5 py-1 font-semibold text-[#8d3f1e]"
                    >
                      Revision
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
