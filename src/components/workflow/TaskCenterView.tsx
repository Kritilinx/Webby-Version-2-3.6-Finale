import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import { canCreateTask, getVisibleTasks } from '../../workflow/logic/permissions';
import { filterTasks } from '../../workflow/logic/workflowService';
import { ALL_TASK_STATUSES } from '../../workflow/logic/workflowTransitions';
import {
  ActorIdentity,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  TaskType,
  WorkflowState,
} from '../../workflow/types';
import {
  formatDateShort,
  formatPriorityText,
  formatTaskTypeLabel,
  resolveDivisionLabel,
  resolvePersonLabel,
  TaskStatusLabel,
} from './TaskStatusBadge';

interface TaskCenterViewProps {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  actor: ActorIdentity;
  onOpenTaskDetail: (taskId: string) => void;
  onOpenCreateModal: () => void;
}

export const TaskCenterView: React.FC<TaskCenterViewProps> = ({
  orgState,
  workflowState,
  actor,
  onOpenTaskDetail,
  onOpenCreateModal,
}) => {
  const [search, setSearch] = useState('');
  const [divisionId, setDivisionId] = useState<string>('all');
  const [status, setStatus] = useState<TaskStatus | 'all'>('all');
  const [priority, setPriority] = useState<TaskPriority | 'all'>('all');
  const [taskType, setTaskType] = useState<TaskType | 'all'>('all');
  const [assignee, setAssignee] = useState<string>('all');
  const [includeCancelled, setIncludeCancelled] = useState(false);

  const visibleTasks = useMemo(
    () => getVisibleTasks(orgState, actor.id, workflowState.tasks),
    [actor.id, orgState, workflowState.tasks],
  );

  const filteredTasks = useMemo(
    () =>
      filterTasks(visibleTasks, {
        search,
        divisionId,
        status,
        priority,
        taskType,
        assignedTo: assignee,
        includeCancelled,
      }).sort((a, b) => b.updatedAt - a.updatedAt),
    [assignee, divisionId, includeCancelled, priority, search, status, taskType, visibleTasks],
  );

  const subtaskCountByParent = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of workflowState.tasks) {
      if (t.parentTaskId) {
        map.set(t.parentTaskId, (map.get(t.parentTaskId) ?? 0) + 1);
      }
    }
    return map;
  }, [workflowState.tasks]);

  const canCreate = canCreateTask(orgState, actor.id, actor.divisionId, null).allowed;

  return (
    <div className="space-y-4">
      {/* Toolbar & Filters */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#3b332b]">Task Center</h3>
            <p className="text-xs text-[#6e6357] tabular-nums">
              Showing {filteredTasks.length} of {visibleTasks.length} visible tasks for {actor.name}
            </p>
          </div>

          {canCreate && (
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Task</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8c7d6b]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search task title, ID, or scope…"
              className="w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] py-2 pl-8 pr-3 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </div>

          <select
            value={divisionId}
            onChange={(e) => setDivisionId(e.target.value)}
            aria-label="Filter by division"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
          >
            <option value="all">All Divisions</option>
            {orgState.divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} · {d.name}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as TaskStatus | 'all')}
            aria-label="Filter by status"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
          >
            <option value="all">All Statuses</option>
            {ALL_TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority | 'all')}
            aria-label="Filter by priority"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
          >
            <option value="all">All Priorities</option>
            {(['Urgent', 'High', 'Normal', 'Low'] as const).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            aria-label="Filter by assignee"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
          >
            <option value="all">All Assignees</option>
            {orgState.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6e6357]">
          <div className="flex items-center gap-3">
            <select
              value={taskType}
              onChange={(e) => setTaskType(e.target.value as TaskType | 'all')}
              aria-label="Filter by task type"
              className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            >
              <option value="all">All Task Types</option>
              <option value="product_proposal">Product Proposal</option>
              <option value="research_brief">Research Brief</option>
              <option value="content_production">Content Production</option>
              <option value="editorial_writing">Editorial Writing</option>
              <option value="engineering_build">Engineering Build</option>
              <option value="division_coordination">Division Coordination</option>
              <option value="general_operation">General Operation</option>
            </select>

            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCancelled}
                onChange={(e) => setIncludeCancelled(e.target.checked)}
              />
              <span>Show cancelled tasks</span>
            </label>
          </div>
        </div>
      </div>

      {/* Tasks Table */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] overflow-hidden">
        {filteredTasks.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6e6357]">
            No tasks match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#ece3d2] bg-[#faf4e8] text-[#6e6357]">
                  <th className="px-4 py-2.5 font-semibold">Task</th>
                  <th className="px-3 py-2.5 font-semibold">Division</th>
                  <th className="px-3 py-2.5 font-semibold">Assignee</th>
                  <th className="px-3 py-2.5 font-semibold">Priority</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Progress</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Due Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f2eadb]">
                {filteredTasks.map((task: TaskRecord) => {
                  const prio = formatPriorityText(task.priority);
                  const subCount = subtaskCountByParent.get(task.taskId) ?? 0;
                  return (
                    <tr
                      key={task.taskId}
                      onClick={() => onOpenTaskDetail(task.taskId)}
                      className="cursor-pointer hover:bg-[#faf4e8]/80 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#3b332b]">
                          {task.parentTaskId ? '↳ ' : ''}
                          {task.title}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#6e6357]">
                          {formatTaskTypeLabel(task.taskType)}
                          {subCount > 0 && ` · ${subCount} subtask${subCount > 1 ? 's' : ''}`}
                          {task.publicationApproved && ' · Owner Publish Approved'}
                          {task.isPublished && ' · Published'}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[#4f453b] whitespace-nowrap">
                        {resolveDivisionLabel(orgState, task.divisionId)}
                      </td>
                      <td className="px-3 py-3 text-[#3b332b] whitespace-nowrap">
                        {resolvePersonLabel(orgState, task.assignedTo)}
                      </td>
                      <td className={`px-3 py-3 whitespace-nowrap ${prio.colorClass}`}>
                        {prio.label}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <TaskStatusLabel status={task.status} cancelled={task.isCancelled} />
                      </td>
                      <td className="px-3 py-3 text-right font-medium text-[#3b332b] tabular-nums">
                        {task.progress}%
                      </td>
                      <td className="px-4 py-3 text-right text-[#6e6357] tabular-nums whitespace-nowrap">
                        {formatDateShort(task.dueDate)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
