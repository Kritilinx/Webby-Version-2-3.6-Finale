import React, { useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  Cpu,
  FileSearch,
  Gauge,
  RotateCcw,
  Settings,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AiBridgeStatusSnapshot,
  AiConfiguration,
  AiExecutionActionType,
  AiProviderKind,
  AiSystemState,
  EmployeeWorkingMemoryItem,
} from '../../ai/types';
import { OrganizationState } from '../../organization/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import { ActorIdentity, WorkflowState } from '../../workflow/types';
import { AiConfigurationView } from './AiConfigurationView';
import { AiEmployeeProfileView } from './AiEmployeeProfileView';
import { AiExecutionMonitorView } from './AiExecutionMonitorView';
import { AiTaskExecutionDetailView } from './AiTaskExecutionDetailView';
import { AiUsageDashboardView } from './AiUsageDashboardView';

export type AiStudioTab = 'monitor' | 'config' | 'profiles' | 'usage' | 'details';

interface AiStudioWorkspaceModalProps {
  isOpen: boolean;
  activeTab: AiStudioTab;
  selectedEmployeeId: string | null;
  selectedExecutionId: string | null;
  activeActorId: string;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  aiState: AiSystemState;
  bridgeStatus: AiBridgeStatusSnapshot | null;
  failedContentDraftCount: number;
  storageWarning: string | null;
  isCheckingConnection: boolean;
  isRunningAction: boolean;
  lastFeedback: { ok: boolean; text: string } | null;
  onClose: () => void;
  onChangeTab: (tab: AiStudioTab) => void;
  onSelectEmployee: (empId: string | null) => void;
  onSelectExecution: (execId: string | null) => void;
  onChangeActor: (actorId: string) => void;
  onUpdateConfig: (patch: Partial<AiConfiguration>) => void;
  onCheckConnection: () => void;
  onPauseAi: (reason: string) => void;
  onResumeAi: () => void;
  onSwitchProvider: (providerKind: AiProviderKind) => void;
  onRetryFailedTasks: () => void;
  onRefreshBridgeStatus: () => void;
  onRunAiAction: (input: {
    actionType: AiExecutionActionType;
    taskId: string;
    customInstruction?: string;
  }) => void;
  onProcessQueue: () => void;
  onAddMemory: (input: {
    employeeId: string;
    kind: EmployeeWorkingMemoryItem['kind'];
    content: string;
  }) => void;
  onDeleteMemory: (memoryId: string) => void;
  onAddKnowledge: (input: {
    title: string;
    summary: string;
    divisionId: string | null;
    verified: boolean;
  }) => void;
  onToggleVerifyKnowledge: (knowledgeId: string, verified: boolean) => void;
  onDeleteKnowledge: (knowledgeId: string) => void;
  onOpenWorkflowTask: (taskId: string) => void;
  onResetAiState: () => void;
}

const AI_TABS: { id: AiStudioTab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'monitor', label: 'Execution Monitor', icon: Activity },
  { id: 'config', label: 'AI Configuration', icon: Settings },
  { id: 'profiles', label: 'AI Profiles & Memory', icon: Cpu },
  { id: 'usage', label: 'Usage & Quota', icon: Gauge },
  { id: 'details', label: 'Execution Logs', icon: FileSearch },
];

export const AiStudioWorkspaceModal: React.FC<AiStudioWorkspaceModalProps> = ({
  isOpen,
  activeTab,
  selectedEmployeeId,
  selectedExecutionId,
  activeActorId,
  orgState,
  workflowState,
  aiState,
  bridgeStatus,
  failedContentDraftCount,
  storageWarning,
  isCheckingConnection,
  isRunningAction,
  lastFeedback,
  onClose,
  onChangeTab,
  onSelectEmployee,
  onSelectExecution,
  onChangeActor,
  onUpdateConfig,
  onCheckConnection,
  onPauseAi,
  onResumeAi,
  onSwitchProvider,
  onRetryFailedTasks,
  onRefreshBridgeStatus,
  onRunAiAction,
  onProcessQueue,
  onAddMemory,
  onDeleteMemory,
  onAddKnowledge,
  onToggleVerifyKnowledge,
  onDeleteKnowledge,
  onOpenWorkflowTask,
  onResetAiState,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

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

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#2c251e]/35 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="AI Employee Studio"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#dfd4c0] bg-[#f7f1e4] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfd4c0] bg-[#fffcf5] px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-[#5c8d6d] shrink-0" />
              <h2 className="truncate text-base font-bold text-[#3b332b]">
                {orgState.company.name} — AI Employee Studio
              </h2>
            </div>
            <p className="truncate text-xs text-[#6e6357]">
              Shared Model: {aiState.config.modelId} · Rp0 Free Tier Guarded · {aiState.config.isPaused ? 'Paused' : 'Active'}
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
                <span className="font-medium text-[#8d3826]">Reset AI state?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetAiState();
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
                <span>Reset AI</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Studio"
              className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2 text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#dfd4c0] bg-[#faf4e8] px-5 py-2">
          {AI_TABS.map((tab) => {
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
                  {tab.id === 'monitor' && aiState.queue.length > 0
                    ? ` (${aiState.queue.length} queued)`
                    : ''}
                  {tab.id === 'details' && aiState.executions.length > 0
                    ? ` (${aiState.executions.length})`
                    : ''}
                </span>
              </button>
            );
          })}
        </div>

        {storageWarning && (
          <div className="border-b border-[#e5cd99] bg-[#fcf3df] px-5 py-2 text-xs text-[#7a4b0b]">
            Storage notice: {storageWarning} — AI state remains mirrored safely in localStorage.
          </div>
        )}

        {/* Viewport */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'monitor' && (
            <AiExecutionMonitorView
              orgState={orgState}
              workflowState={workflowState}
              aiState={aiState}
              actor={actor}
              isRunningAction={isRunningAction}
              lastFeedback={lastFeedback}
              onRunAiAction={onRunAiAction}
              onProcessQueue={onProcessQueue}
              onOpenExecutionDetail={(execId) => {
                onSelectExecution(execId);
                onChangeTab('details');
              }}
              onOpenEmployeeAiProfile={(empId) => {
                onSelectEmployee(empId);
                onChangeTab('profiles');
              }}
              onOpenWorkflowTask={onOpenWorkflowTask}
            />
          )}

          {activeTab === 'config' && (
            <AiConfigurationView
              config={aiState.config}
              connectionStatus={aiState.connectionStatus}
              usageInput={aiState.usage}
              queueLength={aiState.queue.length}
              failedContentDraftCount={failedContentDraftCount}
              bridgeStatus={bridgeStatus}
              isCheckingConnection={isCheckingConnection}
              isRunningAction={isRunningAction}
              onUpdateConfig={onUpdateConfig}
              onCheckConnection={onCheckConnection}
              onPauseAi={onPauseAi}
              onResumeAi={onResumeAi}
              onSwitchProvider={onSwitchProvider}
              onRetryFailedTasks={onRetryFailedTasks}
              onRefreshBridgeStatus={onRefreshBridgeStatus}
            />
          )}

          {activeTab === 'profiles' && (
            <AiEmployeeProfileView
              orgState={orgState}
              aiState={aiState}
              actor={actor}
              selectedEmployeeId={selectedEmployeeId}
              onSelectEmployee={(empId) => onSelectEmployee(empId)}
              onAddMemory={onAddMemory}
              onDeleteMemory={onDeleteMemory}
              onAddKnowledge={onAddKnowledge}
              onToggleVerifyKnowledge={onToggleVerifyKnowledge}
              onDeleteKnowledge={onDeleteKnowledge}
            />
          )}

          {activeTab === 'usage' && (
            <AiUsageDashboardView
              orgState={orgState}
              config={aiState.config}
              usageInput={aiState.usage}
              queueLength={aiState.queue.length}
              failedContentDraftCount={failedContentDraftCount}
              bridgeStatus={bridgeStatus}
              onPauseAi={onPauseAi}
              onResumeAi={onResumeAi}
              onSwitchProvider={onSwitchProvider}
              onRetryFailedTasks={onRetryFailedTasks}
            />
          )}

          {activeTab === 'details' && (
            <AiTaskExecutionDetailView
              executions={aiState.executions}
              selectedExecutionId={selectedExecutionId}
              onSelectExecution={(execId) => onSelectExecution(execId)}
              onOpenWorkflowTask={onOpenWorkflowTask}
            />
          )}
        </div>
      </div>
    </div>
  );
};
