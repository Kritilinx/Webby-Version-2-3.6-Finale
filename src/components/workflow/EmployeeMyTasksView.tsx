import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, Lock, Send } from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import {
  ActorIdentity,
  TaskAttachmentMeta,
  TaskMessageKind,
  TaskRecord,
  WorkflowState,
} from '../../workflow/types';
import {
  formatDateShort,
  formatPriorityText,
  resolveDivisionLabel,
  TaskStatusLabel,
} from './TaskStatusBadge';

interface EmployeeMyTasksViewProps {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  actor: ActorIdentity;
  onOpenTaskDetail: (taskId: string) => void;
  onAcceptTask: (taskId: string, note?: string) => { ok: boolean; error?: string };
  onSubmitProgress: (taskId: string, progress: number, message: string) => { ok: boolean; error?: string };
  onSubmitResult: (
    taskId: string,
    resultText: string,
    attachment?: Omit<TaskAttachmentMeta, 'id' | 'addedBy' | 'addedAt'> | null,
    note?: string,
  ) => { ok: boolean; error?: string };
  onPostMessage: (taskId: string, kind: TaskMessageKind, content: string) => { ok: boolean; error?: string };
}

export const EmployeeMyTasksView: React.FC<EmployeeMyTasksViewProps> = ({
  orgState,
  workflowState,
  actor,
  onOpenTaskDetail,
  onAcceptTask,
  onSubmitProgress,
  onSubmitResult,
  onPostMessage,
}) => {
  const myTasks = useMemo(
    () =>
      workflowState.tasks
        .filter((t) => !t.isCancelled && t.assignedTo === actor.id)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [actor.id, workflowState.tasks],
  );

  const [selectedId, setSelectedId] = useState<string | null>(myTasks[0]?.taskId ?? null);
  const selectedTask: TaskRecord | null =
    myTasks.find((t) => t.taskId === selectedId) ?? myTasks[0] ?? null;

  const [progress, setProgress] = useState<number>(selectedTask?.progress ?? 50);
  const [progressMsg, setProgressMsg] = useState('');
  const [resultText, setResultText] = useState(selectedTask?.result ?? '');
  const [clarifyText, setClarifyText] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSelect = (t: TaskRecord) => {
    setSelectedId(t.taskId);
    setProgress(t.progress);
    setResultText(t.result);
    setFeedback(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] px-5 py-3.5">
        <div>
          <h3 className="text-sm font-bold text-[#3b332b]">My Assigned Tasks — {actor.name}</h3>
          <p className="text-xs text-[#6e6357]">
            Accept incoming assignments, submit progress updates, send deliverables, and ask clarifications.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs text-[#6e6357]">
          <Lock className="h-3.5 w-3.5 text-[#c87653]" aria-hidden="true" />
          <span>Self-approval disabled by company rule</span>
        </div>
      </div>

      {myTasks.length === 0 ? (
        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-8 text-center text-xs text-[#6e6357]">
          No active tasks are currently assigned to {actor.name}. Switch &ldquo;Acting As&rdquo; above or assign a task in Task Center.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Task Queue Column */}
          <div className="space-y-2 lg:col-span-5">
            {myTasks.map((t) => {
              const active = selectedTask?.taskId === t.taskId;
              const prio = formatPriorityText(t.priority);
              return (
                <button
                  key={t.taskId}
                  type="button"
                  onClick={() => handleSelect(t)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-[#5c8d6d] bg-[#fffcf5] shadow-xs'
                      : 'border-[#dfd4c0] bg-[#faf4e8] hover:bg-[#fffcf5]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-[#3b332b]">{t.title}</span>
                    <TaskStatusLabel status={t.status} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6e6357] tabular-nums">
                    <span className={prio.colorClass}>{prio.label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{resolveDivisionLabel(orgState, t.divisionId)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{t.progress}%</span>
                    <span aria-hidden="true">·</span>
                    <span>Due {formatDateShort(t.dueDate)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Task Action Column */}
          {selectedTask && (
            <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#ece3d2] pb-3">
                <div>
                  <h4 className="text-sm font-bold text-[#3b332b]">{selectedTask.title}</h4>
                  <p className="mt-1 text-xs text-[#5c5146]">{selectedTask.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenTaskDetail(selectedTask.taskId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
                >
                  <span>Full Workspace</span>
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>

              {feedback && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                    feedback.type === 'ok'
                      ? 'border-[#b9d6c1] bg-[#eef7f0] text-[#2f5d3e]'
                      : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {selectedTask.status === 'Assigned' && (
                <div className="flex items-center justify-between rounded-lg border border-[#c9cfe3] bg-[#eff1f8] px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-[#2b3759]">New assignment ready for acceptance</span>
                  <button
                    type="button"
                    onClick={() => {
                      const res = onAcceptTask(selectedTask.taskId, 'Accepted from My Tasks queue.');
                      setFeedback(
                        res.ok
                          ? { type: 'ok', text: 'Task started (In Progress).' }
                          : { type: 'err', text: res.error ?? 'Could not accept task.' },
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-3 py-1.5 font-semibold text-white hover:bg-[#4e7a5d]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Start Work</span>
                  </button>
                </div>
              )}

              {(selectedTask.status === 'In Progress' || selectedTask.status === 'Revision') && (
                <div className="space-y-3">
                  <div className="space-y-2 rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-3.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#3b332b] tabular-nums">
                      <span>Report Progress</span>
                      <span>{progress}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={progress}
                      onChange={(e) => setProgress(Number(e.target.value))}
                      className="w-full"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={progressMsg}
                        onChange={(e) => setProgressMsg(e.target.value)}
                        placeholder="Short progress update note…"
                        className="flex-1 rounded-lg border border-[#dfd4c0] bg-white px-3 py-1.5 text-xs text-[#3b332b]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const res = onSubmitProgress(selectedTask.taskId, progress, progressMsg);
                          if (res.ok) setProgressMsg('');
                          setFeedback(
                            res.ok
                              ? { type: 'ok', text: `Progress saved at ${progress}%.` }
                              : { type: 'err', text: res.error ?? 'Failed to update progress.' },
                          );
                        }}
                        className="rounded-lg bg-[#3b332b] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Update
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2 rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-3.5">
                    <div className="text-xs font-semibold text-[#3b332b]">Submit Completed Deliverable</div>
                    <textarea
                      rows={2}
                      value={resultText}
                      onChange={(e) => setResultText(e.target.value)}
                      placeholder="Describe output ready for Manager / Director review…"
                      className="w-full rounded-lg border border-[#dfd4c0] bg-white px-3 py-2 text-xs text-[#3b332b]"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          const res = onSubmitResult(selectedTask.taskId, resultText);
                          setFeedback(
                            res.ok
                              ? { type: 'ok', text: 'Result submitted — waiting for reviewer check.' }
                              : { type: 'err', text: res.error ?? 'Submission blocked.' },
                          );
                        }}
                        className="rounded-lg bg-[#5c8d6d] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
                      >
                        Submit for Review
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2 border-t border-[#ece3d2] pt-3">
                <div className="text-xs font-semibold text-[#3b332b]">Ask Clarification</div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={clarifyText}
                    onChange={(e) => setClarifyText(e.target.value)}
                    placeholder="Ask Division Manager or Director for clarification…"
                    className="flex-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const res = onPostMessage(selectedTask.taskId, 'clarification', clarifyText);
                      if (res.ok) setClarifyText('');
                      setFeedback(
                        res.ok
                          ? { type: 'ok', text: 'Clarification message sent.' }
                          : { type: 'err', text: res.error ?? 'Could not send message.' },
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b]"
                  >
                    <Send className="h-3 w-3" />
                    <span>Ask</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
