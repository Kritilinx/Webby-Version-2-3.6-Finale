import React, { useMemo, useState } from 'react';
import {
  Bot,
  Clock,
  Play,
  RefreshCw,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { getAiEligibleTasksForAction } from '../../ai/logic/aiWorkflowExecutor';
import {
  AiExecutionActionType,
  AiExecutionRecord,
  AiSystemState,
} from '../../ai/types';
import { OrganizationState } from '../../organization/types';
import { ActorIdentity, WorkflowState } from '../../workflow/types';
import { AiEmployeeStatusBadge, formatTimeShort } from './AiStatusBadge';

interface AiExecutionMonitorViewProps {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  aiState: AiSystemState;
  actor: ActorIdentity;
  isRunningAction: boolean;
  lastFeedback: { ok: boolean; text: string } | null;
  onRunAiAction: (input: {
    actionType: AiExecutionActionType;
    taskId: string;
    customInstruction?: string;
  }) => void;
  onProcessQueue: () => void;
  onOpenExecutionDetail: (execId: string) => void;
  onOpenEmployeeAiProfile: (empId: string) => void;
  onOpenWorkflowTask: (taskId: string) => void;
}

export const AiExecutionMonitorView: React.FC<AiExecutionMonitorViewProps> = ({
  orgState,
  workflowState,
  aiState,
  actor,
  isRunningAction,
  lastFeedback,
  onRunAiAction,
  onProcessQueue,
  onOpenExecutionDetail,
  onOpenEmployeeAiProfile,
  onOpenWorkflowTask,
}) => {
  const [actionType, setActionType] = useState<AiExecutionActionType>('execute_task');
  const [customInstruction, setCustomInstruction] = useState('');

  const eligibleTasks = useMemo(
    () => getAiEligibleTasksForAction(orgState, workflowState, actionType),
    [actionType, orgState, workflowState],
  );

  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const effectiveTaskId =
    eligibleTasks.some((t) => t.taskId === selectedTaskId)
      ? selectedTaskId
      : eligibleTasks[0]?.taskId ?? '';

  const activeEmployees = useMemo(
    () => orgState.employees.filter((e) => e.isActive),
    [orgState.employees],
  );

  const latestExecByEmployee = useMemo(() => {
    const map = new Map<string, AiExecutionRecord>();
    for (const rec of aiState.executions) {
      if (!map.has(rec.employeeId)) map.set(rec.employeeId, rec);
    }
    return map;
  }, [aiState.executions]);

  return (
    <div className="space-y-5">
      {/* Controlled AI Action Dispatcher */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ece3d2] pb-2.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#5c8d6d]" />
            <h3 className="text-sm font-bold text-[#3b332b]">Controlled AI Execution Runner</h3>
          </div>
          <span className="text-[11px] font-medium text-[#6e6357]">
            Acting as: <strong className="text-[#3b332b]">{actor.name}</strong> ({actor.tier.replace('_', ' ')}) · Model:{' '}
            <strong className="text-[#3b332b]">{aiState.config.modelId}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <label className="text-xs lg:col-span-4">
            <span className="font-semibold text-[#3b332b]">AI Action Type</span>
            <select
              value={actionType}
              onChange={(e) => setActionType(e.target.value as AiExecutionActionType)}
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b]"
            >
              <option value="execute_task">Employee Execute Assigned Task (→ Under Review)</option>
              <option value="director_plan">Central Director AI Plan &amp; Delegate</option>
              <option value="manager_breakdown">Division Manager AI Subtask Breakdown</option>
              <option value="manager_review_draft">Supervisor AI Pre-Review Note (No Auto-Approve)</option>
            </select>
          </label>

          <label className="text-xs lg:col-span-5">
            <span className="font-semibold text-[#3b332b]">Target Task ({eligibleTasks.length} eligible)</span>
            <select
              value={effectiveTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b]"
            >
              {eligibleTasks.length === 0 ? (
                <option value="">No eligible tasks for this action</option>
              ) : (
                eligibleTasks.map((t) => (
                  <option key={t.taskId} value={t.taskId}>
                    [{t.status}] {t.title}
                  </option>
                ))
              )}
            </select>
          </label>

          <div className="flex items-end lg:col-span-3">
            <button
              type="button"
              disabled={!effectiveTaskId || isRunningAction}
              onClick={() =>
                onRunAiAction({
                  actionType,
                  taskId: effectiveTaskId,
                  customInstruction: customInstruction.trim() || undefined,
                })
              }
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{isRunningAction ? 'Running AI…' : 'Execute with AI'}</span>
            </button>
          </div>
        </div>

        <input
          type="text"
          value={customInstruction}
          onChange={(e) => setCustomInstruction(e.target.value)}
          placeholder="Optional focus instruction for this single execution (respects all governance gates)…"
          className="w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
        />

        {lastFeedback && (
          <div
            className={`rounded-lg border px-3.5 py-2 text-xs font-medium ${
              lastFeedback.ok
                ? 'border-[#b9d6c1] bg-[#eef7f0] text-[#255b38]'
                : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
            }`}
          >
            {lastFeedback.text}
          </div>
        )}
      </div>

      {/* Pending Quota Queue */}
      {aiState.queue.length > 0 && (
        <div className="rounded-xl border border-[#e6c299] bg-[#fdf1e3] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#874813]">
              <Clock className="h-4 w-4" />
              <span>Queued AI Requests ({aiState.queue.length} waiting for quota / resume)</span>
            </div>
            <button
              type="button"
              disabled={aiState.config.isPaused || isRunningAction}
              onClick={onProcessQueue}
              className="inline-flex items-center gap-1 rounded-lg bg-[#874813] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#6e3a0e] disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Process Queue (Up to 3)</span>
            </button>
          </div>
          <div className="space-y-1.5">
            {aiState.queue.map((item) => {
              const emp = orgState.employees.find((e) => e.id === item.employeeId);
              const task = workflowState.tasks.find((t) => t.taskId === item.taskId);
              return (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e6c299] bg-[#fffcf5] px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#3b332b]">{emp?.name ?? item.employeeId}</span> ·{' '}
                    <span className="text-[#5c5146]">{task?.title ?? item.taskId}</span>
                    <div className="text-[11px] text-[#874813]">{item.reason}</div>
                  </div>
                  <span className="text-[11px] text-[#6e6357] tabular-nums">{formatTimeShort(item.queuedAt)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Employee 6-State Runtime Grid */}
      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#3b332b]">
            AI Employee Runtime States ({activeEmployees.length} Active)
          </h3>
          <span className="text-[11px] text-[#6e6357]">
            Synced directly to 3D Office bubbles &amp; inspector cards
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {activeEmployees.map((emp) => {
            const status = aiState.employeeStatuses[emp.id] ?? 'idle';
            const divName =
              emp.roleTier === 'central_director'
                ? 'Direktorat Pusat'
                : orgState.divisions.find((d) => d.id === emp.divisionId)?.name ?? 'General';
            const assignedTask = workflowState.tasks.find(
              (t) => !t.isCancelled && t.assignedTo === emp.id && t.status !== 'Completed' && t.status !== 'Rejected',
            );
            const latestExec = latestExecByEmployee.get(emp.id);

            return (
              <div
                key={emp.id}
                className="flex flex-col justify-between rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Bot className="h-3.5 w-3.5 text-[#5c8d6d] shrink-0" />
                      <h4 className="truncate text-sm font-bold text-[#3b332b]">{emp.name}</h4>
                    </div>
                    <div className="mt-0.5 text-xs text-[#6e6357]">
                      {emp.title} · {divName}
                    </div>
                  </div>
                  <AiEmployeeStatusBadge status={status} />
                </div>

                <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-3 py-2 text-xs space-y-1">
                  {assignedTask ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium text-[#3b332b]">
                        Task: {assignedTask.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenWorkflowTask(assignedTask.taskId)}
                        className="shrink-0 text-[11px] font-semibold text-[#5c8d6d] hover:underline"
                      >
                        [{assignedTask.status}]
                      </button>
                    </div>
                  ) : (
                    <div className="text-[#6e6357]">No active open task assigned.</div>
                  )}
                  {latestExec && (
                    <div className="text-[11px] text-[#5c5146] truncate">
                      Last Run: {latestExec.planSummary}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onOpenEmployeeAiProfile(emp.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1 text-[11px] font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    <UserCheck className="h-3 w-3" />
                    <span>Prompt &amp; Memory</span>
                  </button>

                  {assignedTask &&
                    (assignedTask.status === 'Assigned' ||
                      assignedTask.status === 'In Progress' ||
                      assignedTask.status === 'Revision') && (
                      <button
                        type="button"
                        disabled={isRunningAction}
                        onClick={() =>
                          onRunAiAction({
                            actionType: 'execute_task',
                            taskId: assignedTask.taskId,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#3b332b] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#52473c] disabled:opacity-50"
                      >
                        <Play className="h-3 w-3" />
                        <span>Run Task</span>
                      </button>
                    )}

                  {latestExec && (
                    <button
                      type="button"
                      onClick={() => onOpenExecutionDetail(latestExec.id)}
                      className="text-[11px] font-semibold text-[#5c8d6d] hover:underline"
                    >
                      Inspect Last Output →
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
