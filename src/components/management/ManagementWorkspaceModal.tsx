import React, { useMemo } from 'react';
import {
  Archive,
  BarChart3,
  Bot,
  Briefcase,
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  SendHorizontal,
  X,
} from 'lucide-react';
import { AiSystemState } from '../../ai/types';
import { ContentProductionState } from '../../content/types';
import { getManagementRoleVisibility } from '../../management/logic/managementPermissions';
import { RecordManualPublicationInput } from '../../management/logic/manualPublishingEngine';
import { ManualPerformanceInput } from '../../management/logic/performanceAnalyticsEngine';
import {
  buildUnifiedApprovalQueue,
  UnifiedApprovalItem,
} from '../../management/logic/unifiedApprovalService';
import {
  AiFeedbackOwnerDecision,
  CampaignStatus,
  CsvColumnMapping,
  DirectorReportPeriodType,
  ManagementState,
  ManagementWorkspaceTab,
} from '../../management/types';
import { OrganizationState } from '../../organization/types';
import { ResearchState } from '../../research/types';
import { ApprovalStatus, WorkflowState } from '../../workflow/types';
import { AiFeedbackCenterView } from './AiFeedbackCenterView';
import { CampaignManagementView } from './CampaignManagementView';
import { DirectorDashboardView } from './DirectorDashboardView';
import { ManualPublishingTrackerView } from './ManualPublishingTrackerView';
import { PerformanceAnalyticsView } from './PerformanceAnalyticsView';
import { UnifiedApprovalCenterView } from './UnifiedApprovalCenterView';

export interface ManagementWorkspaceModalProps {
  isOpen: boolean;
  activeTab: ManagementWorkspaceTab;
  activeActorId: string;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  aiState: AiSystemState;
  researchState: ResearchState;
  contentState: ContentProductionState;
  managementState: ManagementState;
  storageWarning: string | null;
  isBusy: boolean;
  onClose: () => void;
  onChangeTab: (tab: ManagementWorkspaceTab) => void;
  onChangeActor: (actorId: string) => void;
  onGenerateDirectorReport: (periodType: DirectorReportPeriodType) => {
    ok: boolean;
    error?: string;
    message?: string;
  };
  onCreateCampaign: (input: {
    name: string;
    productId: string;
    productName: string;
    productCategory: string;
    initialStatus?: CampaignStatus;
    notes?: string;
  }) => { ok: boolean; error?: string };
  onTransitionCampaignStatus: (
    campaignId: string,
    nextStatus: CampaignStatus,
    reason: string,
  ) => { ok: boolean; error?: string };
  onArchiveCampaign: (
    campaignId: string,
    reason: string,
  ) => { ok: boolean; error?: string };
  onDecideUnifiedApproval: (params: {
    item: UnifiedApprovalItem;
    decision: Exclude<ApprovalStatus, 'Pending'>;
    notes: string;
    selectedDraftId?: string | null;
  }) => { ok: boolean; message?: string; error?: string };
  onRecordManualPublication: (input: RecordManualPublicationInput) => {
    ok: boolean;
    error?: string;
  };
  onAddManualPerformance: (input: ManualPerformanceInput) => {
    ok: boolean;
    error?: string;
  };
  onImportPerformanceCsv: (params: {
    fileName: string;
    csvText: string;
    mapping?: CsvColumnMapping;
    defaultCampaignId?: string;
    defaultProductId?: string;
    defaultContentId?: string;
    defaultWriterId?: string;
  }) => {
    ok: boolean;
    error?: string;
    importedRows?: number;
    duplicateRows?: number;
    invalidRows?: number;
  };
  onRunPerformanceAnalysis: (campaignIds?: string[]) => Promise<{
    ok: boolean;
    message: string;
    error?: string;
  }>;
  onDecideFeedback: (params: {
    feedbackId: string;
    decision: Exclude<AiFeedbackOwnerDecision, 'Pending'>;
    notes: string;
  }) => { ok: boolean; error?: string };
}

const ALL_MENU_ITEMS: {
  id: ManagementWorkspaceTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'unified_approvals', label: 'Unified Approval Center', icon: CheckSquare },
  { id: 'director_dashboard', label: 'Director Dashboard', icon: LayoutDashboard },
  { id: 'campaign_management', label: 'Campaign Management', icon: FolderKanban },
  { id: 'campaign_archive', label: 'Campaign Archive', icon: Archive },
  { id: 'manual_publishing', label: 'Manual Publishing Tracker', icon: SendHorizontal },
  { id: 'performance_analytics', label: 'Performance Analytics', icon: BarChart3 },
  { id: 'ai_feedback_center', label: 'AI Feedback Center', icon: Bot },
];

export const ManagementWorkspaceModal: React.FC<ManagementWorkspaceModalProps> = ({
  isOpen,
  activeTab,
  activeActorId,
  orgState,
  workflowState,
  aiState,
  researchState,
  contentState,
  managementState,
  storageWarning,
  isBusy,
  onClose,
  onChangeTab,
  onChangeActor,
  onGenerateDirectorReport,
  onCreateCampaign,
  onTransitionCampaignStatus,
  onArchiveCampaign,
  onDecideUnifiedApproval,
  onRecordManualPublication,
  onAddManualPerformance,
  onImportPerformanceCsv,
  onRunPerformanceAnalysis,
  onDecideFeedback,
}) => {
  const roleVis = useMemo(
    () => getManagementRoleVisibility(orgState, activeActorId),
    [activeActorId, orgState],
  );

  const pendingApprovalsCount = useMemo(
    () =>
      buildUnifiedApprovalQueue({
        orgState,
        workflowState,
        researchState,
        contentState,
      }).filter((i) => i.status === 'Pending').length,
    [contentState, orgState, researchState, workflowState],
  );

  if (!isOpen) return null;

  const visibleMenu = ALL_MENU_ITEMS.filter((item) => roleVis.allowedTabs.includes(item.id));
  const resolvedTab = roleVis.allowedTabs.includes(activeTab)
    ? activeTab
    : (visibleMenu[0]?.id ?? 'campaign_management');

  const activeMenuMeta = ALL_MENU_ITEMS.find((m) => m.id === resolvedTab);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#231d17]/55 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Management & Performance Feedback Engine"
    >
      <div className="flex h-[90vh] w-full max-w-[1340px] overflow-hidden rounded-2xl border border-[#dfd4c0] bg-[#f7f1e4] shadow-2xl">
        {/* Left Navigation Sidebar (240px) */}
        <aside className="flex w-[248px] shrink-0 flex-col border-r border-[#dfd4c0] bg-[#fffcf5]">
          <div className="border-b border-[#dfd4c0] px-4 py-3.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#5c8d6d]">
              <Briefcase className="h-4 w-4" />
              <span>Management Engine</span>
            </div>
            <div className="mt-1 text-[11px] text-[#6e6357]">
              Kampanye, Persetujuan & Feedback Loop
            </div>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto p-2.5">
            {visibleMenu.map((item) => {
              const Icon = item.icon;
              const isActive = resolvedTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeTab(item.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-[#3b332b] text-[#fffcf5]'
                      : 'text-[#5c5146] hover:bg-[#faf4e8] hover:text-[#3b332b]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'unified_approvals' && pendingApprovalsCount > 0 && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                        isActive
                          ? 'bg-[#c87653] text-white'
                          : 'bg-[#fef3c7] text-[#92400e]'
                      }`}
                    >
                      {pendingApprovalsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-[#dfd4c0] bg-[#faf4e8] p-3 text-[11px] text-[#5c5146]">
            <div className="font-semibold text-[#3b332b]">Role Aktif</div>
            <div className="mt-0.5">{roleVis.roleLabel}</div>
            <div className="mt-2 font-mono text-[10px] text-[#6e6357] tabular-nums">
              Zero-Cost Rp0 • Local-First DB v6
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfd4c0] bg-[#fffcf5] px-5 py-3">
            <div>
              <div className="text-[11px] font-medium text-[#6e6357]">
                {orgState.company.name} / Management Engine / {activeMenuMeta?.label}
              </div>
              <h2 className="text-sm font-bold text-[#3b332b]">
                {activeMenuMeta?.label}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="text-[11px] font-semibold text-[#6e6357]" htmlFor="mgmt-actor-select">
                Aktor:
              </label>
              <select
                id="mgmt-actor-select"
                value={activeActorId}
                onChange={(e) => onChangeActor(e.target.value)}
                className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-semibold text-[#3b332b]"
              >
                <option value={orgState.owner.id}>
                  {orgState.owner.name} — {orgState.owner.title} (Owner)
                </option>
                {orgState.employees
                  .filter((e) => e.isActive)
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} — {emp.title} ({emp.roleTier})
                    </option>
                  ))}
              </select>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Management Engine"
                className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Tutup</span>
              </button>
            </div>
          </header>

          {storageWarning && (
            <div className="border-b border-[#e6c99b] bg-[#fdf6e7] px-5 py-2 text-xs text-[#8a5a19]">
              Peringatan Penyimpanan: {storageWarning}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-5">
            {resolvedTab === 'director_dashboard' && (
              <DirectorDashboardView
                activeActorId={activeActorId}
                orgState={orgState}
                workflowState={workflowState}
                contentState={contentState}
                managementState={managementState}
                onGenerateDirectorReport={onGenerateDirectorReport}
              />
            )}

            {(resolvedTab === 'campaign_management' || resolvedTab === 'campaign_archive') && (
              <CampaignManagementView
                mode={resolvedTab === 'campaign_archive' ? 'archive' : 'active'}
                activeActorId={activeActorId}
                orgState={orgState}
                workflowState={workflowState}
                researchState={researchState}
                contentState={contentState}
                managementState={managementState}
                onCreateCampaign={onCreateCampaign}
                onTransitionStatus={onTransitionCampaignStatus}
                onArchiveCampaign={onArchiveCampaign}
              />
            )}

            {resolvedTab === 'unified_approvals' && (
              <UnifiedApprovalCenterView
                activeActorId={activeActorId}
                orgState={orgState}
                workflowState={workflowState}
                researchState={researchState}
                contentState={contentState}
                onDecideApproval={onDecideUnifiedApproval}
              />
            )}

            {resolvedTab === 'manual_publishing' && (
              <ManualPublishingTrackerView
                activeActorId={activeActorId}
                orgState={orgState}
                contentState={contentState}
                managementState={managementState}
                onRecordPublication={onRecordManualPublication}
              />
            )}

            {resolvedTab === 'performance_analytics' && (
              <PerformanceAnalyticsView
                activeActorId={activeActorId}
                orgState={orgState}
                managementState={managementState}
                onAddManualPerformance={onAddManualPerformance}
                onImportPerformanceCsv={onImportPerformanceCsv}
              />
            )}

            {resolvedTab === 'ai_feedback_center' && (
              <AiFeedbackCenterView
                activeActorId={activeActorId}
                orgState={orgState}
                aiState={aiState}
                managementState={managementState}
                isBusy={isBusy}
                onRunPerformanceAnalysis={onRunPerformanceAnalysis}
                onDecideFeedback={onDecideFeedback}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
