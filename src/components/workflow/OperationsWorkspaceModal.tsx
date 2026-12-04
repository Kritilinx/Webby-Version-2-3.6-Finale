import React, { useMemo, useState } from 'react';
import {
  Activity,
  Briefcase,
  CheckSquare,
  ClipboardList,
  Layers,
  LayoutDashboard,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { AiExecutionActionType } from '../../ai/types';
import { OrganizationState } from '../../organization/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import { CreateTaskInput, UpdateTaskPatch } from '../../workflow/logic/workflowService';
import {
  ActorIdentity,
  ApprovalStatus,
  ApprovalType,
  TaskAttachmentMeta,
  TaskMessageKind,
  TaskRecord,
  TaskStatus,
  WorkflowState,
} from '../../workflow/types';
import { ActivityCenterView } from './ActivityCenterView';
import { ApprovalCenterView } from './ApprovalCenterView';
import { CompanyTaskDashboardView } from './CompanyTaskDashboardView';
import { DivisionTaskManagementView } from './DivisionTaskManagementView';
import { EmployeeMyTasksView } from './EmployeeMyTasksView';
import { TaskCenterView } from './TaskCenterView';
import { TaskCreateModal } from './TaskCreateModal';
import { TaskDetailWorkspaceView } from './TaskDetailWorkspaceView';

export type OperationsTab =
  | 'dashboard'
  | 'task_center'
  | 'task_detail'
  | 'my_tasks'
  | 'divisions'
  | 'approvals'
  | 'activity';

interface OperationsWorkspaceModalProps {
  isOpen: boolean;
  activeTab: OperationsTab;
  selectedTaskId: string | null;
  activeActorId: string;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  storageWarning: string | null;
  onClose: () => void;
  onChangeTab: (tab: OperationsTab) => void;
  onSelectTask: (taskId: string | null) => void;
  onChangeActor: (actorId: string) => void;
  onCreateTask: (input: CreateTaskInput) => { ok: boolean; error?: string; createdId?: string };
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
  onRequestApproval: (input: { taskId: string; type: ApprovalType; summary: string }) => { ok: boolean; error?: string };
  onDecideApproval: (
    approvalId: string,
    decision: Exclude<ApprovalStatus, 'Pending'>,
    decisionNotes: string,
  ) => { ok: boolean; error?: string };
  onAttemptPublish: (taskId: string) => { ok: boolean; error?: string };
  onRunAiAction?: (actionType: AiExecutionActionType, taskId: string) => Promise<{ ok: boolean; error?: string }>;
  isRunningAiAction?: boolean;
  onResetWorkflow: () => void;
}

const TABS: { id: OperationsTab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'task_center', label: 'Task Center', icon: ClipboardList },
  { id: 'task_detail', label: 'Task Detail', icon: Briefcase },
  { id: 'my_tasks', label: 'My Tasks', icon: CheckSquare },
  { id: 'divisions', label: 'Divisions', icon: Layers },
  { id: 'approvals', label: 'Approvals', icon: ShieldCheck },
  { id: 'activity', label: 'Activity', icon: Activity },
];

export const OperationsWorkspaceModal: React.FC<OperationsWorkspaceModalProps> = ({
  isOpen,
  activeTab,
  selectedTaskId,
  activeActorId,
  orgState,
  workflowState,
  storageWarning,
  onClose,
  onChangeTab,
  onSelectTask,
  onChangeActor,
  onCreateTask,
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
  onDecideApproval,
  onAttemptPublish,
  onRunAiAction,
  isRunningAiAction,
  onResetWorkflow,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [createContext, setCreateContext] = useState<{
    open: boolean;
    divisionId?: string | null;
    parentTask?: TaskRecord | null;
  }>({ open: false });

  const actor: ActorIdentity = useMemo(() => {
    return (
      resolveActorIdentity(orgState, activeActorId) ?? {
        id: orgState.owner.id,
        name: orgState.owner.name,
        title: orgState.owner.title,
        tier: 'owner',
        divisionId: null,
        isActive: true,
      }
    );
  }, [activeActorId, orgState]);

  if (!isOpen) return null;

  const pendingApprovalsCount = workflowState.approvals.filter((a) => a.status === 'Pending').length;

  const openTaskDetail = (taskId: string) => {
    onSelectTask(taskId);
    onChangeTab('task_detail');
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#2c251e]/35 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Company Operations & Workflow Studio"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#dfd4c0] bg-[#f7f1e4] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header + Active Actor Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfd4c0] bg-[#fffcf5] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-[#3b332b]">
              {orgState.company.name} — Operations &amp; Workflow
            </h2>
            <p className="truncate text-xs text-[#6e6357]">
              Task Governance · Division Delegation · Approval Gates · Persistent Local IndexedDB
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1 text-xs">
              <UserCheck className="h-3.5 w-3.5 text-[#5c8d6d]" aria-hidden="true" />
              <span className="font-medium text-[#6e6357]">Acting As:</span>
              <select
                value={actor.id}
                onChange={(e) => onChangeActor(e.target.value)}
                aria-label="Switch active company role actor"
                className="bg-transparent font-semibold text-[#3b332b] focus:outline-none"
              >
                <option value={orgState.owner.id}>
                  {orgState.owner.name} — Owner (Final Authority)
                </option>
                {orgState.employees
                  .filter((e) => e.isActive)
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} — {emp.title}
                    </option>
                  ))}
              </select>
            </div>

            {confirmReset ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#e8bdb0] bg-[#fdf1ee] px-2.5 py-1 text-xs">
                <span className="font-medium text-[#8d3826]">Reset tasks?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetWorkflow();
                    setConfirmReset(false);
                  }}
                  className="rounded bg-[#c87653] px-2 py-0.5 font-semibold text-white hover:bg-[#b26241]"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded px-1.5 py-0.5 text-[#5c5146]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-medium text-[#5c5146] hover:bg-[#f2e8d5] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Tasks</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close operations workspace"
              className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2 text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tab Bar */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#dfd4c0] bg-[#faf4e8] px-5 py-2">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#3b332b] text-[#fffcf5]'
                    : 'text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>
                  {tab.label}
                  {tab.id === 'approvals' && pendingApprovalsCount > 0
                    ? ` (${pendingApprovalsCount})`
                    : ''}
                </span>
              </button>
            );
          })}
        </div>

        {storageWarning && (
          <div className="border-b border-[#e5cd99] bg-[#fcf3df] px-5 py-2 text-xs text-[#7a4b0b]">
            Storage notice: {storageWarning} — data remains protected in localStorage mirror.
          </div>
        )}

        {/* Scrollable Content Viewport */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'dashboard' && (
            <CompanyTaskDashboardView
              orgState={orgState}
              workflowState={workflowState}
              actor={actor}
              onOpenTaskDetail={openTaskDetail}
              onOpenTaskCenter={() => onChangeTab('task_center')}
              onOpenApprovals={() => onChangeTab('approvals')}
              onOpenCreateModal={() => setCreateContext({ open: true })}
            />
          )}

          {activeTab === 'task_center' && (
            <TaskCenterView
              orgState={orgState}
              workflowState={workflowState}
              actor={actor}
              onOpenTaskDetail={openTaskDetail}
              onOpenCreateModal={() => setCreateContext({ open: true })}
            />
          )}

          {activeTab === 'task_detail' && (
            <TaskDetailWorkspaceView
              orgState={orgState}
              workflowState={workflowState}
              actor={actor}
              taskId={selectedTaskId}
              onSelectTask={(id) => onSelectTask(id)}
              onBackToCenter={() => onChangeTab('task_center')}
              onCreateSubtask={(parent) => setCreateContext({ open: true, parentTask: parent })}
              onUpdateDetails={onUpdateDetails}
              onAssignTask={onAssignTask}
              onAcceptTask={onAcceptTask}
              onRejectTask={onRejectTask}
              onTransitionStatus={onTransitionStatus}
              onSubmitProgress={onSubmitProgress}
              onSubmitResult={onSubmitResult}
              onReviewTask={onReviewTask}
              onCancelTask={onCancelTask}
              onPostMessage={onPostMessage}
              onRequestApproval={onRequestApproval}
              onAttemptPublish={onAttemptPublish}
              onRunAiAction={onRunAiAction}
              isRunningAiAction={isRunningAiAction}
            />
          )}

          {activeTab === 'my_tasks' && (
            <EmployeeMyTasksView
              orgState={orgState}
              workflowState={workflowState}
              actor={actor}
              onOpenTaskDetail={openTaskDetail}
              onAcceptTask={onAcceptTask}
              onSubmitProgress={onSubmitProgress}
              onSubmitResult={onSubmitResult}
              onPostMessage={onPostMessage}
            />
          )}

          {activeTab === 'divisions' && (
            <DivisionTaskManagementView
              orgState={orgState}
              workflowState={workflowState}
              actor={actor}
              onOpenTaskDetail={openTaskDetail}
              onOpenCreateForDivision={(divisionId, parentTask) =>
                setCreateContext({ open: true, divisionId, parentTask })
              }
              onAssignTask={onAssignTask}
              onAcceptTask={onAcceptTask}
              onRejectTask={onRejectTask}
              onReviewTask={onReviewTask}
            />
          )}

          {activeTab === 'approvals' && (
            <ApprovalCenterView
              orgState={orgState}
              workflowState={workflowState}
              actor={actor}
              onOpenTaskDetail={openTaskDetail}
              onDecideApproval={onDecideApproval}
            />
          )}

          {activeTab === 'activity' && (
            <ActivityCenterView
              orgState={orgState}
              workflowState={workflowState}
              onOpenTaskDetail={openTaskDetail}
            />
          )}
        </div>
      </div>

      {createContext.open && (
        <TaskCreateModal
          orgState={orgState}
          actor={actor}
          approvals={workflowState.approvals}
          parentTask={createContext.parentTask ?? null}
          defaultDivisionId={createContext.divisionId ?? null}
          onClose={() => setCreateContext({ open: false })}
          onCreate={(input) => {
            const res = onCreateTask(input);
            if (res.ok && res.createdId) {
              onSelectTask(res.createdId);
            }
            return res;
          }}
        />
      )}
    </div>
  );
};
