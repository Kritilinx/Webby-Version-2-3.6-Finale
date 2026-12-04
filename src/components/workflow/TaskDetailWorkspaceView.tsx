import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  FileText,
  Lock,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { AiExecutionActionType } from '../../ai/types';
import { OrganizationState } from '../../organization/types';
import {
  canAcceptOrRejectAssignment,
  canAssignTask,
  canCreateTask,
  canEditTaskDetails,
  canReviewTask,
  canSubmitWorkOrProgress,
  canViewTask,
} from '../../workflow/logic/permissions';
import {
  getTaskApprovals,
  getTaskMessages,
  getTaskSubtasks,
  hasOwnerProductApprovalForTask,
  UpdateTaskPatch,
} from '../../workflow/logic/workflowService';
import { getAllowedNextStatuses } from '../../workflow/logic/workflowTransitions';
import {
  ActorIdentity,
  ApprovalType,
  TaskAttachmentMeta,
  TaskMessageKind,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  WorkflowState,
} from '../../workflow/types';
import {
  formatDateShort,
  formatDateTimeShort,
  formatPriorityText,
  formatTaskTypeLabel,
  resolveDivisionLabel,
  resolvePersonLabel,
  TaskStatusLabel,
} from './TaskStatusBadge';

interface TaskDetailWorkspaceViewProps {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  actor: ActorIdentity;
  taskId: string | null;
  onSelectTask: (taskId: string) => void;
  onBackToCenter: () => void;
  onCreateSubtask: (parentTask: TaskRecord) => void;
  onUpdateDetails: (taskId: string, patch: UpdateTaskPatch) => { ok: boolean; error?: string };
  onAssignTask: (taskId: string, targetAssigneeId: string, note?: string) => { ok: boolean; error?: string };
  onAcceptTask: (taskId: string, note?: string) => { ok: boolean; error?: string };
  onRejectTask: (taskId: string, reason: string) => { ok: boolean; error?: string };
  onTransitionStatus: (taskId: string, toStatus: TaskStatus, note?: string) => { ok: boolean; error?: string };
  onSubmitProgress: (taskId: string, progress: number, message: string) => { ok: boolean; error?: string };
  onSubmitResult: (
    taskId: string,
    resultText: string,
    attachment?: Omit<TaskAttachmentMeta, 'id' | 'addedBy' | 'addedAt'> | null,
    note?: string,
  ) => { ok: boolean; error?: string };
  onReviewTask: (
    taskId: string,
    decision: 'Approved' | 'Revision' | 'Awaiting Approval' | 'Rejected' | 'Completed',
    reviewNotes: string,
    escalateApprovalType?: ApprovalType,
  ) => { ok: boolean; error?: string };
  onCancelTask: (taskId: string, reason: string) => { ok: boolean; error?: string };
  onPostMessage: (taskId: string, kind: TaskMessageKind, content: string) => { ok: boolean; error?: string };
  onRequestApproval: (input: {
    taskId: string;
    type: ApprovalType;
    summary: string;
  }) => { ok: boolean; error?: string };
  onAttemptPublish: (taskId: string) => { ok: boolean; error?: string };
  onRunAiAction?: (actionType: AiExecutionActionType, taskId: string) => Promise<{ ok: boolean; error?: string }>;
  isRunningAiAction?: boolean;
}

export const TaskDetailWorkspaceView: React.FC<TaskDetailWorkspaceViewProps> = ({
  orgState,
  workflowState,
  actor,
  taskId,
  onSelectTask,
  onBackToCenter,
  onCreateSubtask,
  onUpdateDetails,
  onAssignTask,
  onAcceptTask,
  onRejectTask,
  onTransitionStatus,
  onSubmitProgress,
  onSubmitResult,
  onReviewTask,
  onCancelTask,
  onPostMessage,
  onRequestApproval,
  onAttemptPublish,
  onRunAiAction,
  isRunningAiAction,
}) => {
  const task = useMemo(
    () => workflowState.tasks.find((t) => t.taskId === taskId) ?? workflowState.tasks[0] ?? null,
    [taskId, workflowState.tasks],
  );

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [reassignTarget, setReassignTarget] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelBox, setShowCancelBox] = useState(false);

  const [progressInput, setProgressInput] = useState<number>(task?.progress ?? 0);
  const [progressNote, setProgressNote] = useState('');
  const [resultText, setResultText] = useState(task?.result ?? '');
  const [attachmentName, setAttachmentName] = useState('');

  const [reviewNotes, setReviewNotes] = useState('');
  const [msgKind, setMsgKind] = useState<TaskMessageKind>('comment');
  const [msgText, setMsgText] = useState('');

  const [approvalType, setApprovalType] = useState<ApprovalType>('product_approval');
  const [approvalSummary, setApprovalSummary] = useState('');

  const [editPriority, setEditPriority] = useState<TaskPriority>(task?.priority ?? 'Normal');
  const [editDueDate, setEditDueDate] = useState<string>(
    task?.dueDate ? new Date(task.dueDate).toISOString().slice(0, 10) : '',
  );

  if (!task) {
    return (
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-8 text-center text-xs text-[#6e6357]">
        No tasks exist yet. Create your first task in Task Center.
      </div>
    );
  }

  if (!canViewTask(orgState, actor.id, task, workflowState.tasks)) {
    return (
      <div className="rounded-xl border border-[#e8bdb0] bg-[#fdf1ee] p-6 text-xs text-[#8d3826]">
        <div className="font-bold">Access Restricted</div>
        <p className="mt-1">
          {actor.name} ({actor.title}) does not have visibility scope to inspect task &ldquo;{task.title}&rdquo;.
        </p>
        <button
          type="button"
          onClick={onBackToCenter}
          className="mt-3 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-3 py-1.5 font-medium text-[#3b332b]"
        >
          Back to Task Center
        </button>
      </div>
    );
  }

  const subtasks = getTaskSubtasks(workflowState.tasks, task.taskId);
  const messages = getTaskMessages(workflowState.messages, task.taskId);
  const approvals = getTaskApprovals(workflowState.approvals, task.taskId);
  const parentTask = task.parentTaskId
    ? workflowState.tasks.find((t) => t.taskId === task.parentTaskId) ?? null
    : null;

  const canEdit = canEditTaskDetails(orgState, actor.id, task).allowed;
  const canWork = canSubmitWorkOrProgress(orgState, actor.id, task).allowed;
  const canAcceptReject = canAcceptOrRejectAssignment(orgState, actor.id, task).allowed;
  const canReview = canReviewTask(orgState, actor.id, task).allowed;
  const canSubtask = canCreateTask(orgState, actor.id, task.divisionId, null, task).allowed;
  const allowedNext = getAllowedNextStatuses(task.status);
  const prio = formatPriorityText(task.priority);
  const hasProductGateOk =
    task.taskType !== 'content_production' || hasOwnerProductApprovalForTask(workflowState, orgState, task);

  const runAction = (res: { ok: boolean; error?: string }, okMessage: string) => {
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Action rejected by workflow rules.' });
      return false;
    }
    setFeedback({ type: 'ok', text: okMessage });
    return true;
  };

  return (
    <div className="space-y-4">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[#6e6357]">
          <button
            type="button"
            onClick={onBackToCenter}
            className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Task Center</span>
          </button>
          <span aria-hidden="true">/</span>
          <span className="font-mono text-[11px]">{task.taskId}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRunAiAction &&
            !task.isCancelled &&
            task.assignedTo &&
            task.assignedTo !== orgState.owner.id &&
            (task.status === 'Assigned' || task.status === 'In Progress' || task.status === 'Revision') && (
              <button
                type="button"
                disabled={isRunningAiAction}
                onClick={async () => {
                  const res = await onRunAiAction('execute_task', task.taskId);
                  runAction(res, 'AI execution completed and submitted to Under Review.');
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{isRunningAiAction ? 'Running AI…' : 'Execute with AI'}</span>
              </button>
            )}
          {onRunAiAction &&
            !task.isCancelled &&
            (actor.tier === 'owner' || actor.tier === 'central_director') &&
            task.status !== 'Completed' &&
            task.status !== 'Rejected' && (
              <button
                type="button"
                disabled={isRunningAiAction}
                onClick={async () => {
                  const res = await onRunAiAction('director_plan', task.taskId);
                  runAction(res, 'AI Central Director plan created division tasks.');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#5c8d6d]" />
                <span>AI Director Plan</span>
              </button>
            )}
          {onRunAiAction &&
            !task.isCancelled &&
            task.divisionId &&
            (actor.tier === 'owner' ||
              actor.tier === 'central_director' ||
              (actor.tier === 'division_manager' && actor.divisionId === task.divisionId)) &&
            task.status !== 'Completed' &&
            task.status !== 'Rejected' && (
              <button
                type="button"
                disabled={isRunningAiAction}
                onClick={async () => {
                  const res = await onRunAiAction('manager_breakdown', task.taskId);
                  runAction(res, 'AI Manager subtask breakdown created.');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#5c8d6d]" />
                <span>AI Manager Subtasks</span>
              </button>
            )}
          {canSubtask && !task.isCancelled && (
            <button
              type="button"
              onClick={() => onCreateSubtask(task)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-3 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Subtask</span>
            </button>
          )}
          {canEdit && !task.isCancelled && (
            <button
              type="button"
              onClick={() => setShowCancelBox((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#e8bdb0] bg-[#fdf1ee] px-3 py-1.5 text-xs font-medium text-[#8d3826] hover:bg-[#fbe3dd]"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Cancel Task</span>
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

      {showCancelBox && (
        <div className="rounded-xl border border-[#e8bdb0] bg-[#fdf1ee] p-4 space-y-2 text-xs">
          <div className="font-bold text-[#8d3826]">Cancel Task (Recorded Permanently in Audit Log)</div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Mandatory cancellation reason…"
              className="flex-1 rounded-lg border border-[#e8bdb0] bg-white px-3 py-1.5 text-xs text-[#3b332b]"
            />
            <button
              type="button"
              onClick={() => {
                if (runAction(onCancelTask(task.taskId, cancelReason), 'Task cancelled with audit trail.')) {
                  setCancelReason('');
                  setShowCancelBox(false);
                }
              }}
              className="rounded-lg bg-[#c85a48] px-3.5 py-1.5 font-semibold text-white hover:bg-[#a94433]"
            >
              Confirm Cancel
            </button>
          </div>
        </div>
      )}

      {/* Main Detail 2-Column Layout */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left 7 cols: Task Overview, Work Execution, Subtasks & Communication */}
        <div className="space-y-4 lg:col-span-7">
          {/* Header Card */}
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
            {parentTask && (
              <button
                type="button"
                onClick={() => onSelectTask(parentTask.taskId)}
                className="mb-1 text-[11px] font-medium text-[#5c8d6d] hover:underline"
              >
                Subtask of: {parentTask.title}
              </button>
            )}

            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#3b332b]">{task.title}</h3>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#6e6357] tabular-nums">
                  <span className={prio.colorClass}>{prio.label} Priority</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTaskTypeLabel(task.taskType)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{resolveDivisionLabel(orgState, task.divisionId)}</span>
                  <span aria-hidden="true">·</span>
                  <span>Due: {formatDateShort(task.dueDate)}</span>
                </div>
              </div>
              <TaskStatusLabel status={task.status} cancelled={task.isCancelled} />
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#4f453b]">{task.description}</p>

            <div className="mt-3 rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-3 py-2 text-xs">
              <span className="font-semibold text-[#3b332b]">Expected Output: </span>
              <span className="text-[#4f453b]">{task.expectedOutput}</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 text-xs text-[#6e6357] sm:grid-cols-4">
              <div>
                <div className="text-[11px]">Created By</div>
                <div className="font-semibold text-[#3b332b]">{resolvePersonLabel(orgState, task.createdBy)}</div>
              </div>
              <div>
                <div className="text-[11px]">Assigned By</div>
                <div className="font-semibold text-[#3b332b]">{resolvePersonLabel(orgState, task.assignedBy)}</div>
              </div>
              <div>
                <div className="text-[11px]">Assigned To</div>
                <div className="font-semibold text-[#3b332b]">{resolvePersonLabel(orgState, task.assignedTo)}</div>
              </div>
              <div>
                <div className="text-[11px]">Progress</div>
                <div className="font-bold text-[#3b332b] tabular-nums">{task.progress}%</div>
              </div>
            </div>

            {!hasProductGateOk && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#e5cd99] bg-[#fcf3df] px-3 py-2 text-xs text-[#7a4b0b]">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Content production requires confirmed Owner Product Approval before work can start.
                </span>
              </div>
            )}
          </div>

          {/* Accept / Reject Assignment */}
          {canAcceptReject && (
            <div className="rounded-xl border border-[#c9cfe3] bg-[#eff1f8] p-4 space-y-2.5 text-xs">
              <div className="font-bold text-[#2b3759]">Assignment Response Required</div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    runAction(onAcceptTask(task.taskId, 'Accepted assignment.'), 'Task accepted and moved to In Progress.')
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-3.5 py-1.5 font-semibold text-white hover:bg-[#4e7a5d]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Accept &amp; Start Work</span>
                </button>
                <input
                  type="text"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Reason if rejecting assignment…"
                  className="flex-1 rounded-lg border border-[#dfd4c0] bg-white px-3 py-1.5 text-xs text-[#3b332b]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (runAction(onRejectTask(task.taskId, rejectReason), 'Assignment rejected with logged reason.')) {
                      setRejectReason('');
                    }
                  }}
                  className="rounded-lg border border-[#e8bdb0] bg-[#fdf1ee] px-3 py-1.5 font-semibold text-[#8d3826] hover:bg-[#fbe3dd]"
                >
                  Reject
                </button>
              </div>
            </div>
          )}

          {/* Work Execution & Result Submission */}
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-4">
            <h4 className="text-sm font-bold text-[#3b332b]">Deliverable Progress &amp; Result</h4>

            {task.result && (
              <div className="rounded-lg border border-[#b9d6c1] bg-[#eef7f0] p-3 text-xs text-[#254932]">
                <div className="font-semibold">Submitted Deliverable</div>
                <p className="mt-1 whitespace-pre-wrap">{task.result}</p>
                {task.attachments.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-[#356345]">
                    {task.attachments.map((att) => (
                      <span key={att.id} className="inline-flex items-center gap-1">
                        <FileText className="h-3 w-3" />
                        <span>{att.name}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {task.reviewNotes && (
              <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-3 py-2 text-xs text-[#4f453b]">
                <span className="font-semibold text-[#3b332b]">Latest Review Note: </span>
                {task.reviewNotes}
              </div>
            )}

            {canWork && !task.isCancelled && (task.status === 'In Progress' || task.status === 'Revision' || task.status === 'Assigned') && (
              <div className="space-y-3 border-t border-[#ece3d2] pt-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="text-xs">
                    <span className="font-semibold text-[#3b332b]">Progress ({progressInput}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={progressInput}
                      onChange={(e) => setProgressInput(Number(e.target.value))}
                      className="mt-2 w-full"
                    />
                  </label>
                  <input
                    type="text"
                    value={progressNote}
                    onChange={(e) => setProgressNote(e.target.value)}
                    placeholder="Progress report message…"
                    className="sm:col-span-2 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        runAction(
                          onSubmitProgress(task.taskId, progressInput, progressNote),
                          `Progress updated to ${progressInput}%.`,
                        )
                      ) {
                        setProgressNote('');
                      }
                    }}
                    className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    Save Progress Report
                  </button>
                </div>

                {(task.status === 'In Progress' || task.status === 'Revision') && (
                  <div className="space-y-2 border-t border-[#ece3d2] pt-3">
                    <label className="block text-xs">
                      <span className="font-semibold text-[#3b332b]">Submit Final Work Result</span>
                      <textarea
                        rows={2}
                        value={resultText}
                        onChange={(e) => setResultText(e.target.value)}
                        placeholder="Summarize completed deliverable for Manager / Director review…"
                        className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b]"
                      />
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={attachmentName}
                        onChange={(e) => setAttachmentName(e.target.value)}
                        placeholder="Optional attachment filename (e.g., report-v1.md)"
                        className="flex-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            runAction(
                              onSubmitResult(
                                task.taskId,
                                resultText,
                                attachmentName.trim()
                                  ? { name: attachmentName.trim(), kind: 'Deliverable', sizeLabel: 'File' }
                                  : null,
                              ),
                              'Work result submitted and moved to Under Review.',
                            )
                          ) {
                            setAttachmentName('');
                          }
                        }}
                        className="rounded-lg bg-[#5c8d6d] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
                      >
                        Submit Result for Review
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Subtasks List */}
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
            <div className="flex items-center justify-between border-b border-[#ece3d2] pb-2.5">
              <h4 className="text-sm font-bold text-[#3b332b]">Subtasks ({subtasks.length})</h4>
              {canSubtask && !task.isCancelled && (
                <button
                  type="button"
                  onClick={() => onCreateSubtask(task)}
                  className="text-xs font-semibold text-[#5c8d6d] hover:underline"
                >
                  + New Subtask
                </button>
              )}
            </div>
            {subtasks.length === 0 ? (
              <p className="mt-3 text-xs text-[#6e6357]">No subtasks broken out yet.</p>
            ) : (
              <div className="mt-2 divide-y divide-[#f2eadb]">
                {subtasks.map((sub) => (
                  <button
                    key={sub.taskId}
                    type="button"
                    onClick={() => onSelectTask(sub.taskId)}
                    className="flex w-full items-center justify-between gap-2 py-2.5 text-left hover:bg-[#faf4e8]/70 px-1 rounded-lg"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[#3b332b]">{sub.title}</div>
                      <div className="text-[11px] text-[#6e6357] tabular-nums">
                        {resolvePersonLabel(orgState, sub.assignedTo)} · {sub.progress}%
                      </div>
                    </div>
                    <TaskStatusLabel status={sub.status} cancelled={sub.isCancelled} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Internal Job-Based Communication Thread (Separated from Status Audit Trail) */}
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-3">
            <div className="flex items-center gap-2 border-b border-[#ece3d2] pb-2.5">
              <MessageSquare className="h-4 w-4 text-[#5c8d6d]" aria-hidden="true" />
              <h4 className="text-sm font-bold text-[#3b332b]">
                Work Communication &amp; Clarifications ({messages.length})
              </h4>
            </div>

            {messages.length === 0 ? (
              <p className="text-xs text-[#6e6357]">No communication messages posted yet.</p>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#3b332b]">
                        {m.senderName} · <span className="text-[#5c8d6d]">{m.kind.replace('_', ' ')}</span>
                      </span>
                      <span className="text-[11px] text-[#6e6357] tabular-nums">
                        {formatDateTimeShort(m.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-[#4f453b]">{m.content}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 border-t border-[#ece3d2] pt-3">
              <div className="flex flex-wrap gap-2">
                <select
                  value={msgKind}
                  onChange={(e) => setMsgKind(e.target.value as TaskMessageKind)}
                  className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
                >
                  <option value="comment">Comment</option>
                  <option value="clarification">Clarification Request</option>
                  <option value="progress_report">Progress Note</option>
                  {(actor.tier === 'division_manager' || actor.tier === 'owner') && (
                    <option value="manager_review">Manager Review Note</option>
                  )}
                  {(actor.tier === 'central_director' || actor.tier === 'owner') && (
                    <option value="director_note">Director Note</option>
                  )}
                </select>
                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="Write clarification, review feedback, or update…"
                  className="flex-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (runAction(onPostMessage(task.taskId, msgKind, msgText), 'Message posted.')) {
                      setMsgText('');
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#3b332b] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#52473c]"
                >
                  <Send className="h-3 w-3" />
                  <span>Send</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right 5 cols: Governance, Reviewer Controls, Owner Approval & Publication Gate, Status History */}
        <div className="space-y-4 lg:col-span-5">
          {/* Reviewer / Manager / Director Decision Card */}
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-3">
            <h4 className="text-sm font-bold text-[#3b332b]">Review &amp; Status Controls</h4>

            {canReview ? (
              <div className="space-y-2.5">
                <textarea
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Review notes or revision feedback…"
                  className="w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b]"
                />
                <div className="flex flex-wrap gap-1.5">
                  {allowedNext.includes('Approved') && (
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          onReviewTask(task.taskId, 'Approved', reviewNotes),
                          'Submission reviewed and approved.',
                        )
                      }
                      className="rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
                    >
                      Approve Work
                    </button>
                  )}
                  {allowedNext.includes('Revision') && (
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          onReviewTask(task.taskId, 'Revision', reviewNotes),
                          'Revision requested.',
                        )
                      }
                      className="rounded-lg border border-[#eabfb0] bg-[#fcede7] px-3 py-1.5 text-xs font-semibold text-[#8d3f1e]"
                    >
                      Request Revision
                    </button>
                  )}
                  {allowedNext.includes('Completed') && (
                    <button
                      type="button"
                      onClick={() =>
                        runAction(
                          onTransitionStatus(task.taskId, 'Completed', reviewNotes),
                          'Task marked Completed (Publication remains locked unless Owner approves).',
                        )
                      }
                      className="rounded-lg bg-[#255b38] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Mark Completed
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#6e6357]">
                {task.assignedTo === actor.id
                  ? 'Self-approval is disabled: another reviewer (Manager, Central Director, or Owner) must review your deliverables.'
                  : 'Review actions require Division Manager (for division tasks), Central Director, or Owner authority.'}
              </p>
            )}

            {/* Reassign & Priority/Deadline Update */}
            {canEdit && !task.isCancelled && (
              <div className="space-y-2.5 border-t border-[#ece3d2] pt-3 text-xs">
                <div className="font-semibold text-[#3b332b]">Reassign / Adjust Priority &amp; Deadline</div>
                <div className="flex gap-2">
                  <select
                    value={reassignTarget}
                    onChange={(e) => setReassignTarget(e.target.value)}
                    className="flex-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
                  >
                    <option value="">Select assignee…</option>
                    {orgState.employees
                      .filter((e) => e.isActive && canAssignTask(orgState, actor.id, task, e.id).allowed)
                      .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name} ({e.title})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={!reassignTarget}
                    onClick={() => {
                      if (runAction(onAssignTask(task.taskId, reassignTarget), 'Task reassigned.')) {
                        setReassignTarget('');
                      }
                    }}
                    className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 font-semibold text-[#3b332b] disabled:opacity-50"
                  >
                    Assign
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                    className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
                  >
                    {(['Low', 'Normal', 'High', 'Urgent'] as const).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      runAction(
                        onUpdateDetails(task.taskId, {
                          priority: editPriority,
                          dueDate: editDueDate ? new Date(`${editDueDate}T17:00:00`).getTime() : null,
                        }),
                        'Priority and deadline saved.',
                      )
                    }
                    className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 font-medium text-[#3b332b]"
                  >
                    Save
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Owner Approval Gate & Publication Protection */}
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#c87653]" aria-hidden="true" />
              <h4 className="text-sm font-bold text-[#3b332b]">Owner Approval &amp; Publication Gate</h4>
            </div>

            <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-3 text-xs space-y-1">
              <div>
                <span className="font-semibold text-[#3b332b]">Owner Publication Approval: </span>
                <span className={task.publicationApproved ? 'font-bold text-[#255b38]' : 'font-semibold text-[#8d3f1e]'}>
                  {task.publicationApproved ? 'Granted by Owner' : 'Not Approved (Publishing Blocked)'}
                </span>
              </div>
              <div>
                <span className="font-semibold text-[#3b332b]">Publication State: </span>
                <span>{task.isPublished ? 'Published (Owner Approved)' : 'Unpublished'}</span>
              </div>
            </div>

            {approvals.length > 0 && (
              <div className="space-y-1.5">
                {approvals.map((apr) => (
                  <div
                    key={apr.id}
                    className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-3 py-2 text-[11px]"
                  >
                    <div className="flex items-center justify-between font-semibold text-[#3b332b]">
                      <span>{apr.type.replace('_', ' ')}</span>
                      <span>{apr.status}</span>
                    </div>
                    {apr.decisionNotes && <div className="mt-0.5 text-[#4f453b]">{apr.decisionNotes}</div>}
                  </div>
                ))}
              </div>
            )}

            {!task.isCancelled && (
              <div className="space-y-2 border-t border-[#ece3d2] pt-2.5 text-xs">
                <div className="font-semibold text-[#3b332b]">Request Owner Approval</div>
                <select
                  value={approvalType}
                  onChange={(e) => setApprovalType(e.target.value as ApprovalType)}
                  className="w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
                >
                  <option value="product_approval">Product Approval (Before Content Production)</option>
                  <option value="content_publication">Content Publication Approval</option>
                  <option value="owner_special_approval">Owner Special Approval</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={approvalSummary}
                    onChange={(e) => setApprovalSummary(e.target.value)}
                    placeholder="Summary for Owner decision…"
                    className="flex-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        runAction(
                          onRequestApproval({
                            taskId: task.taskId,
                            type: approvalType,
                            summary: approvalSummary,
                          }),
                          'Approval request submitted to Owner Approval Center.',
                        )
                      ) {
                        setApprovalSummary('');
                      }
                    }}
                    className="rounded-lg bg-[#3b332b] px-3 py-1.5 font-semibold text-white hover:bg-[#52473c]"
                  >
                    Request
                  </button>
                </div>

                {(task.taskType === 'editorial_writing' || task.taskType === 'content_production' || task.status === 'Completed') && (
                  <button
                    type="button"
                    disabled={task.isPublished}
                    onClick={() =>
                      runAction(onAttemptPublish(task.taskId), 'Deliverable published after confirmed Owner approval.')
                    }
                    className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] disabled:opacity-50"
                  >
                    {task.isPublished ? 'Already Published' : 'Attempt Publish Deliverable'}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Dedicated Immutable Status Transition Audit Trail */}
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
            <h4 className="text-sm font-bold text-[#3b332b]">Status Transition History</h4>
            <p className="text-[11px] text-[#6e6357]">Separated cleanly from conversation comments</p>
            <div className="mt-3 space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {[...task.statusHistory].reverse().map((tr) => (
                <div key={tr.id} className="border-b border-[#f2eadb] pb-2 last:border-b-0 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#3b332b]">
                      {tr.fromStatus ? `${tr.fromStatus} → ${tr.toStatus}` : `Created as ${tr.toStatus}`}
                    </span>
                    <span className="text-[11px] text-[#6e6357] tabular-nums">
                      {formatDateTimeShort(tr.timestamp)}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#5c5146]">
                    Actor: {tr.actorName} ({tr.actorTier.replace('_', ' ')})
                  </div>
                  {tr.note && <div className="mt-0.5 text-[11px] text-[#6e6357]">{tr.note}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
