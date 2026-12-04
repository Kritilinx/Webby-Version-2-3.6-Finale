import React from 'react';
import { OrganizationState } from '../../organization/types';
import { getStatusTone } from '../../workflow/logic/workflowTransitions';
import { TaskPriority, TaskStatus, TaskType } from '../../workflow/types';

export const TaskStatusLabel: React.FC<{ status: TaskStatus; cancelled?: boolean }> = ({
  status,
  cancelled,
}) => {
  const tone = getStatusTone(status);
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0"
      style={{
        color: tone.textColor,
        backgroundColor: tone.bgColor,
        borderColor: tone.borderColor,
      }}
    >
      <span
        className="inline-block h-1.5 w-1.5 rounded-xs shrink-0"
        style={{ backgroundColor: tone.dotColor }}
        aria-hidden="true"
      />
      <span>{cancelled ? `${status} (Cancelled)` : status}</span>
    </span>
  );
};

export function formatPriorityText(priority: TaskPriority): { label: string; colorClass: string } {
  switch (priority) {
    case 'Urgent':
      return { label: 'Urgent', colorClass: 'text-[#a33122] font-bold' };
    case 'High':
      return { label: 'High', colorClass: 'text-[#a85b18] font-semibold' };
    case 'Normal':
      return { label: 'Normal', colorClass: 'text-[#4f453b] font-medium' };
    case 'Low':
      return { label: 'Low', colorClass: 'text-[#7c7063]' };
  }
}

export function formatTaskTypeLabel(type: TaskType): string {
  switch (type) {
    case 'product_proposal':
      return 'Product Proposal';
    case 'research_brief':
      return 'Research Brief';
    case 'content_production':
      return 'Content Production';
    case 'engineering_build':
      return 'Engineering Build';
    case 'editorial_writing':
      return 'Editorial Writing';
    case 'division_coordination':
      return 'Division Coordination';
    case 'general_operation':
    default:
      return 'General Operation';
  }
}

export function resolvePersonLabel(org: OrganizationState, actorId: string | null): string {
  if (!actorId) return 'Unassigned';
  if (actorId === org.owner.id) return `${org.owner.name} (Owner)`;
  const emp = org.employees.find((e) => e.id === actorId);
  return emp ? emp.name : actorId;
}

export function resolveDivisionLabel(org: OrganizationState, divisionId: string | null): string {
  if (!divisionId) return 'Company-Wide';
  const div = org.divisions.find((d) => d.id === divisionId);
  return div ? div.name : 'Unknown Division';
}

export function formatDateShort(ts: number | null): string {
  if (!ts) return 'No due date';
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTimeShort(ts: number): string {
  return new Date(ts).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
