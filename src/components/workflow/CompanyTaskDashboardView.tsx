import React from 'react';
import { ArrowRight, Plus, ShieldCheck } from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import { canCreateTask, getVisibleTasks } from '../../workflow/logic/permissions';
import { ActorIdentity, WorkflowState } from '../../workflow/types';
import {
  formatDateTimeShort,
  formatPriorityText,
  resolveDivisionLabel,
  resolvePersonLabel,
  TaskStatusLabel,
} from './TaskStatusBadge';

interface CompanyTaskDashboardViewProps {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  actor: ActorIdentity;
  onOpenTaskDetail: (taskId: string) => void;
  onOpenTaskCenter: () => void;
  onOpenApprovals: () => void;
  onOpenCreateModal: () => void;
}

export const CompanyTaskDashboardView: React.FC<CompanyTaskDashboardViewProps> = ({
  orgState,
  workflowState,
  actor,
  onOpenTaskDetail,
  onOpenTaskCenter,
  onOpenApprovals,
  onOpenCreateModal,
}) => {
  const visibleTasks = getVisibleTasks(orgState, actor.id, workflowState.tasks).filter(
    (t) => !t.isCancelled,
  );
  const activeCount = visibleTasks.filter(
    (t) => t.status === 'Assigned' || t.status === 'In Progress' || t.status === 'Revision',
  ).length;
  const reviewCount = visibleTasks.filter(
    (t) => t.status === 'Under Review' || t.status === 'Awaiting Approval',
  ).length;
  const completedCount = visibleTasks.filter((t) => t.status === 'Completed').length;
  const pendingApprovals = workflowState.approvals.filter((a) => a.status === 'Pending');

  const canCreate = canCreateTask(orgState, actor.id, actor.divisionId, null).allowed;

  const urgentAndReviewQueue = [...visibleTasks]
    .filter((t) => t.status !== 'Completed' && t.status !== 'Rejected')
    .sort((a, b) => {
      const rank = { Urgent: 0, High: 1, Normal: 2, Low: 3 };
      return rank[a.priority] - rank[b.priority] || b.updatedAt - a.updatedAt;
    })
    .slice(0, 6);

  return (
    <div className="space-y-5">
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] px-5 py-4">
        <div>
          <h3 className="text-sm font-bold text-[#3b332b]">Company Task Dashboard</h3>
          <p className="text-xs text-[#6e6357]">
            Visible task scope for <strong className="text-[#3b332b]">{actor.name}</strong> ·{' '}
            {actor.tier === 'owner' || actor.tier === 'central_director'
              ? 'Company-wide visibility across all divisions'
              : actor.tier === 'division_manager'
                ? `Division-scoped visibility (${resolveDivisionLabel(orgState, actor.divisionId)})`
                : 'Personal assigned task scope'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canCreate && (
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Task</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenTaskCenter}
            className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3.5 py-2 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap shrink-0"
          >
            <span>Open Task Center</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 4-column KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
          <div className="text-xs font-medium text-[#6e6357]">Visible Tasks</div>
          <div className="mt-1 text-2xl font-bold text-[#3b332b] tabular-nums">
            {visibleTasks.length}
            <span className="ml-1.5 text-xs font-normal text-[#6e6357]">Active scope</span>
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
          <div className="text-xs font-medium text-[#6e6357]">In Execution</div>
          <div className="mt-1 text-2xl font-bold text-[#234c70] tabular-nums">
            {activeCount}
            <span className="ml-1.5 text-xs font-normal text-[#6e6357]">Assigned / Progress</span>
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
          <div className="text-xs font-medium text-[#6e6357]">Pending Owner Approvals</div>
          <div className="mt-1 text-2xl font-bold text-[#a85b18] tabular-nums">
            {pendingApprovals.length}
            <span className="ml-1.5 text-xs font-normal text-[#6e6357]">
              ({reviewCount} review queue)
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
          <div className="text-xs font-medium text-[#6e6357]">Completed Tasks</div>
          <div className="mt-1 text-2xl font-bold text-[#255b38] tabular-nums">
            {completedCount}
          </div>
        </div>
      </div>

      {/* 2-Column Operations Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Priority & Active Queue */}
        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#ece3d2] pb-3">
            <div>
              <h4 className="text-sm font-bold text-[#3b332b]">Active Operational Queue</h4>
              <p className="text-xs text-[#6e6357]">Click any row to inspect workflow history and deliverables</p>
            </div>
            <button
              type="button"
              onClick={onOpenTaskCenter}
              className="text-xs font-semibold text-[#5c8d6d] hover:underline whitespace-nowrap shrink-0"
            >
              View All
            </button>
          </div>

          {urgentAndReviewQueue.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6e6357]">
              No active tasks in your current visibility scope.
            </div>
          ) : (
            <div className="divide-y divide-[#f2eadb]">
              {urgentAndReviewQueue.map((task) => {
                const prio = formatPriorityText(task.priority);
                return (
                  <button
                    key={task.taskId}
                    type="button"
                    onClick={() => onOpenTaskDetail(task.taskId)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-[#faf4e8]/70 px-1 rounded-lg transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-[#3b332b]">
                        {task.title}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6e6357] tabular-nums">
                        <span className={prio.colorClass}>{prio.label}</span>
                        <span aria-hidden="true">·</span>
                        <span>{resolveDivisionLabel(orgState, task.divisionId)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Assignee: {resolvePersonLabel(orgState, task.assignedTo)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{task.progress}%</span>
                      </div>
                    </div>
                    <TaskStatusLabel status={task.status} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Division Load & Approval Gate Summary */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
            <div className="flex items-center justify-between border-b border-[#ece3d2] pb-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#c87653]" aria-hidden="true" />
                <h4 className="text-sm font-bold text-[#3b332b]">Owner Approval Gate</h4>
              </div>
              <button
                type="button"
                onClick={onOpenApprovals}
                className="text-xs font-semibold text-[#5c8d6d] hover:underline whitespace-nowrap shrink-0"
              >
                Approval Center
              </button>
            </div>
            {pendingApprovals.length === 0 ? (
              <p className="mt-3 text-xs text-[#6e6357]">No pending Owner approvals right now.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {pendingApprovals.slice(0, 3).map((apr) => (
                  <div
                    key={apr.id}
                    className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-3 py-2.5 text-xs"
                  >
                    <div className="font-semibold text-[#3b332b]">{apr.title}</div>
                    <div className="mt-0.5 text-[11px] text-[#6e6357]">
                      Requested by {apr.requestedByName} · {formatDateTimeShort(apr.requestedAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
            <h4 className="text-sm font-bold text-[#3b332b]">Division Workload Snapshot</h4>
            <div className="mt-3 space-y-2.5">
              {orgState.divisions.map((div) => {
                const divTasks = workflowState.tasks.filter(
                  (t) => t.divisionId === div.id && !t.isCancelled,
                );
                const openTasks = divTasks.filter((t) => t.status !== 'Completed').length;
                const doneTasks = divTasks.filter((t) => t.status === 'Completed').length;
                return (
                  <div
                    key={div.id}
                    className="flex items-center justify-between border-b border-[#f2eadb] pb-2 last:border-b-0 last:pb-0 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: div.accentColor }}
                      />
                      <span className="truncate font-medium text-[#3b332b]">{div.name}</span>
                    </div>
                    <div className="shrink-0 text-[11px] text-[#6e6357] tabular-nums">
                      {openTasks} open · {doneTasks} done
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
