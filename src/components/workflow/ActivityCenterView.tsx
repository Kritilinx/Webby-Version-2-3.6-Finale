import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import { filterActivityLogs } from '../../workflow/logic/workflowService';
import { ActivityLogType, WorkflowState } from '../../workflow/types';
import { formatDateTimeShort, resolveDivisionLabel } from './TaskStatusBadge';

interface ActivityCenterViewProps {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  onOpenTaskDetail: (taskId: string) => void;
}

const ACTIVITY_TYPES: { id: ActivityLogType | 'all'; label: string }[] = [
  { id: 'all', label: 'All Activity Types' },
  { id: 'task_created', label: 'Task Created' },
  { id: 'task_assigned', label: 'Task Assigned' },
  { id: 'task_accepted', label: 'Task Accepted' },
  { id: 'task_rejected', label: 'Task Rejected' },
  { id: 'status_changed', label: 'Status Changed' },
  { id: 'progress_submitted', label: 'Progress Submitted' },
  { id: 'result_submitted', label: 'Result Submitted' },
  { id: 'review_completed', label: 'Review Completed' },
  { id: 'revision_requested', label: 'Revision Requested' },
  { id: 'approval_requested', label: 'Approval Requested' },
  { id: 'approval_granted', label: 'Approval Granted' },
  { id: 'approval_rejected', label: 'Approval Rejected' },
  { id: 'communication_posted', label: 'Communication Posted' },
  { id: 'task_completed', label: 'Task Completed' },
  { id: 'task_cancelled', label: 'Task Cancelled' },
  { id: 'publication_blocked', label: 'Publication Blocked' },
  { id: 'task_published', label: 'Task Published' },
];

export const ActivityCenterView: React.FC<ActivityCenterViewProps> = ({
  orgState,
  workflowState,
  onOpenTaskDetail,
}) => {
  const [timeRange, setTimeRange] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [actorId, setActorId] = useState<string>('all');
  const [divisionId, setDivisionId] = useState<string>('all');
  const [activityType, setActivityType] = useState<ActivityLogType | 'all'>('all');
  const [search, setSearch] = useState('');

  const filteredLogs = useMemo(
    () =>
      filterActivityLogs(workflowState.activityLogs, {
        timeRange,
        actorId,
        divisionId,
        activityType,
        search,
      }),
    [activityType, actorId, divisionId, search, timeRange, workflowState.activityLogs],
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#3b332b]">Activity Center — Company Audit Trail</h3>
            <p className="text-xs text-[#6e6357] tabular-nums">
              {filteredLogs.length} of {workflowState.activityLogs.length} persistent company events
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8c7d6b]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search summary or notes…"
              className="w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] py-2 pl-8 pr-3 text-xs text-[#3b332b]"
            />
          </div>

          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value as 'all' | 'today' | '7d' | '30d')}
            aria-label="Filter by timeframe"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs text-[#3b332b]"
          >
            <option value="all">All Time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>

          <select
            value={actorId}
            onChange={(e) => setActorId(e.target.value)}
            aria-label="Filter by actor"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs text-[#3b332b]"
          >
            <option value="all">All Actors</option>
            <option value={orgState.owner.id}>{orgState.owner.name} (Owner)</option>
            {orgState.employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>

          <select
            value={divisionId}
            onChange={(e) => setDivisionId(e.target.value)}
            aria-label="Filter by division"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs text-[#3b332b]"
          >
            <option value="all">All Divisions</option>
            {orgState.divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {d.code} · {d.name}
              </option>
            ))}
          </select>

          <select
            value={activityType}
            onChange={(e) => setActivityType(e.target.value as ActivityLogType | 'all')}
            aria-label="Filter by activity type"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs text-[#3b332b]"
          >
            {ACTIVITY_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
        {filteredLogs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#6e6357]">
            No activity records match the selected filters.
          </p>
        ) : (
          <div className="divide-y divide-[#f2eadb]">
            {filteredLogs.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-start justify-between gap-3 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[#3b332b]">{entry.summary}</div>
                  {entry.details && (
                    <p className="mt-0.5 text-xs text-[#4f453b]">{entry.details}</p>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#6e6357] tabular-nums">
                    <span>{entry.activityType.replace(/_/g, ' ')}</span>
                    <span aria-hidden="true">·</span>
                    <span>{resolveDivisionLabel(orgState, entry.divisionId)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateTimeShort(entry.timestamp)}</span>
                  </div>
                </div>

                {entry.taskId && (
                  <button
                    type="button"
                    onClick={() => onOpenTaskDetail(entry.taskId!)}
                    className="shrink-0 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1 text-[11px] font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    Open Task
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
