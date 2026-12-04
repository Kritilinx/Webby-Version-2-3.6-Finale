import React, { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import { CreateTaskInput } from '../../workflow/logic/workflowService';
import {
  ActorIdentity,
  ApprovalRecord,
  TaskPriority,
  TaskRecord,
  TaskType,
} from '../../workflow/types';

interface TaskCreateModalProps {
  orgState: OrganizationState;
  actor: ActorIdentity;
  approvals: ApprovalRecord[];
  parentTask?: TaskRecord | null;
  defaultDivisionId?: string | null;
  onClose: () => void;
  onCreate: (input: CreateTaskInput) => { ok: boolean; error?: string };
}

const TASK_TYPES: { id: TaskType; label: string }[] = [
  { id: 'general_operation', label: 'General Operation' },
  { id: 'product_proposal', label: 'Product Proposal (Needs Owner Sign-Off)' },
  { id: 'research_brief', label: 'Research Brief' },
  { id: 'content_production', label: 'Content Production (Requires Product Approval)' },
  { id: 'editorial_writing', label: 'Editorial Writing (Requires Publication Approval)' },
  { id: 'engineering_build', label: 'Engineering Build' },
  { id: 'division_coordination', label: 'Division Coordination' },
];

const PRIORITIES: TaskPriority[] = ['Low', 'Normal', 'High', 'Urgent'];

export const TaskCreateModal: React.FC<TaskCreateModalProps> = ({
  orgState,
  actor,
  approvals,
  parentTask = null,
  defaultDivisionId = null,
  onClose,
  onCreate,
}) => {
  const initialDivId =
    parentTask?.divisionId ??
    defaultDivisionId ??
    (actor.tier === 'division_manager' ? actor.divisionId : orgState.divisions[0]?.id ?? null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [taskType, setTaskType] = useState<TaskType>(parentTask?.taskType ?? 'general_operation');
  const [divisionId, setDivisionId] = useState<string>(initialDivId ?? '');
  const [assignedTo, setAssignedTo] = useState<string>('');
  const [priority, setPriority] = useState<TaskPriority>('Normal');
  const [dueDateStr, setDueDateStr] = useState<string>('');
  const [expectedOutput, setExpectedOutput] = useState('');
  const [linkedProductApprovalId, setLinkedProductApprovalId] = useState<string>(
    parentTask?.linkedProductApprovalId ?? '',
  );
  const [asDraft, setAsDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableDivisions = useMemo(() => {
    if (actor.tier === 'division_manager') {
      return orgState.divisions.filter((d) => d.id === actor.divisionId);
    }
    return orgState.divisions;
  }, [actor, orgState.divisions]);

  const assignableStaff = useMemo(() => {
    return orgState.employees.filter((e) => {
      if (!e.isActive) return false;
      if (actor.tier === 'division_manager') {
        return e.divisionId === actor.divisionId;
      }
      if (divisionId) {
        return e.divisionId === divisionId || e.roleTier === 'central_director';
      }
      return true;
    });
  }, [actor, divisionId, orgState.employees]);

  const approvedProductApprovals = useMemo(
    () =>
      approvals.filter(
        (a) => a.type === 'product_approval' && a.status === 'Approved',
      ),
    [approvals],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const dueTimestamp = dueDateStr ? new Date(`${dueDateStr}T17:00:00`).getTime() : null;
    const res = onCreate({
      title,
      description,
      taskType,
      divisionId: divisionId || null,
      assignedTo: assignedTo || null,
      parentTaskId: parentTask ? parentTask.taskId : null,
      priority,
      dueDate: dueTimestamp,
      expectedOutput,
      linkedProductApprovalId: linkedProductApprovalId || null,
      asDraft,
    });
    if (!res.ok) {
      setError(res.error ?? 'Could not create task.');
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2c251e]/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#ece3d2] pb-3">
          <div>
            <h3 className="text-sm font-bold text-[#3b332b]">
              {parentTask ? `Create Subtask under "${parentTask.title}"` : 'Create Operational Task'}
            </h3>
            <p className="text-xs text-[#6e6357]">
              Acting as {actor.name} ({actor.title})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create task dialog"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] p-1.5 text-[#5c5146] hover:bg-[#f2e8d5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {error && (
            <div className="rounded-lg border border-[#e8bdb0] bg-[#fdf1ee] px-3 py-2 text-xs font-medium text-[#8d3826]">
              {error}
            </div>
          )}

          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Task Title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Draft Q1 Cozy Office Showcase Article"
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="font-semibold text-[#3b332b]">Task Type</span>
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as TaskType)}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
              >
                {TASK_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-[#3b332b]">Division</span>
              <select
                value={divisionId}
                disabled={Boolean(parentTask) || actor.tier === 'division_manager'}
                onChange={(e) => {
                  setDivisionId(e.target.value);
                  setAssignedTo('');
                }}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] disabled:opacity-70 focus:border-[#5c8d6d] focus:outline-none"
              >
                {actor.tier !== 'division_manager' && <option value="">Company-Wide / Unscoped</option>}
                {availableDivisions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="font-semibold text-[#3b332b]">Assign To</span>
              <select
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
              >
                <option value="">Unassigned (Draft)</option>
                {assignableStaff.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.title})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-[#3b332b]">Priority</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-[#3b332b]">Due Date</span>
              <input
                type="date"
                value={dueDateStr}
                onChange={(e) => setDueDateStr(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
              />
            </label>
          </div>

          {taskType === 'content_production' && (
            <label className="block text-xs">
              <span className="font-semibold text-[#3b332b]">
                Linked Owner Product Approval (Mandatory before production)
              </span>
              <select
                value={linkedProductApprovalId}
                onChange={(e) => setLinkedProductApprovalId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
              >
                <option value="">None linked yet (Blocked until Owner approves product)</option>
                {approvedProductApprovals.map((apr) => (
                  <option key={apr.id} value={apr.id}>
                    {apr.title} (Approved)
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Expected Output</span>
            <input
              type="text"
              value={expectedOutput}
              onChange={(e) => setExpectedOutput(e.target.value)}
              placeholder="Concrete deliverable required for review"
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </label>

          <label className="block text-xs">
            <span className="font-semibold text-[#3b332b]">Description &amp; Scope</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Operational steps, acceptance notes, and division coordination..."
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
          </label>

          <label className="flex items-center gap-2 text-xs text-[#4f453b]">
            <input
              type="checkbox"
              checked={asDraft}
              onChange={(e) => setAsDraft(e.target.checked)}
              className="rounded border-[#dfd4c0]"
            />
            <span>Save as Draft initially instead of assigning immediately</span>
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-[#ece3d2] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3.5 py-2 text-xs font-medium text-[#5c5146] hover:bg-[#f2e8d5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{parentTask ? 'Create Subtask' : 'Create Task'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
