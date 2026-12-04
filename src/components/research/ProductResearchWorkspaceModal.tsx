import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  FileText,
  Layers,
  LayoutDashboard,
  RotateCcw,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import { AddProductCandidateInput } from '../../research/logic/productDiscovery';
import { ResearchSettings, ResearchState, ScoringWeights } from '../../research/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import { ActorIdentity, ApprovalStatus, WorkflowState } from '../../workflow/types';
import { ProductApprovalCenterView } from './ProductApprovalCenterView';
import { ProductComparisonView } from './ProductComparisonView';
import { ProductDiscoveryView } from './ProductDiscoveryView';
import { ProductResearchDashboardView } from './ProductResearchDashboardView';
import { ResearchDossierView } from './ResearchDossierView';
import { ResearchQueueView } from './ResearchQueueView';
import { ResearchSettingsView } from './ResearchSettingsView';

export type ResearchWorkspaceTab =
  | 'dashboard'
  | 'discovery'
  | 'queue'
  | 'comparison'
  | 'dossier'
  | 'approvals'
  | 'settings';

interface ProductResearchWorkspaceModalProps {
  isOpen: boolean;
  activeTab: ResearchWorkspaceTab;
  selectedProductId: string | null;
  activeActorId: string;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  researchState: ResearchState;
  storageWarning: string | null;
  isBusy: boolean;
  onClose: () => void;
  onChangeTab: (tab: ResearchWorkspaceTab) => void;
  onSelectProduct: (productId: string | null) => void;
  onChangeActor: (actorId: string) => void;
  onAddCandidate: (input: AddProductCandidateInput) => { ok: boolean; error?: string };
  onImportCsv: (csvText: string) => {
    importedCount: number;
    skippedDuplicateCount: number;
    errors: string[];
  };
  onAnalyzeSingle: (productId: string, useAi: boolean) => Promise<void>;
  onStartSession: (input: { title: string; brief: string }) => { ok: boolean; error?: string };
  onRunBoundedBatch: (sessionId: string, useAi: boolean) => Promise<{ ok: boolean; message: string }>;
  onStopOrResumeSession: (sessionId: string, action: 'stop' | 'resume') => { ok: boolean; error?: string };
  onSubmitToManager: (sessionId: string) => { ok: boolean; error?: string };
  onManagerRecommendToDirector: (
    sessionId: string,
    productIds: string[],
    notes: string,
  ) => { ok: boolean; error?: string };
  onDirectorSubmitToOwner: (
    sessionId: string,
    productIds: string[],
    notes: string,
  ) => { ok: boolean; error?: string };
  onOwnerDecision: (
    productId: string,
    decision: Exclude<ApprovalStatus, 'Pending'> | 'Select Another',
    notes: string,
    alternativeProductId?: string,
  ) => { ok: boolean; error?: string };
  onSendApprovedToContent: (productId: string) => { ok: boolean; error?: string };
  onSaveScoringWeights: (weights: ScoringWeights, note: string) => { ok: boolean; error?: string };
  onUpdateSettings: (patch: Partial<ResearchSettings>) => void;
  onResetResearch: () => void;
}

const TABS: { id: ResearchWorkspaceTab; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'discovery', label: 'Product Discovery', icon: Search },
  { id: 'queue', label: 'Research Queue', icon: Layers },
  { id: 'comparison', label: 'Comparison', icon: Scale },
  { id: 'dossier', label: 'Research Dossier', icon: FileText },
  { id: 'approvals', label: 'Product Approval', icon: ShieldCheck },
  { id: 'settings', label: 'Research Settings', icon: Settings },
];

export const ProductResearchWorkspaceModal: React.FC<ProductResearchWorkspaceModalProps> = ({
  isOpen,
  activeTab,
  selectedProductId,
  activeActorId,
  orgState,
  workflowState,
  researchState,
  storageWarning,
  isBusy,
  onClose,
  onChangeTab,
  onSelectProduct,
  onChangeActor,
  onAddCandidate,
  onImportCsv,
  onAnalyzeSingle,
  onStartSession,
  onRunBoundedBatch,
  onStopOrResumeSession,
  onSubmitToManager,
  onManagerRecommendToDirector,
  onDirectorSubmitToOwner,
  onOwnerDecision,
  onSendApprovedToContent,
  onSaveScoringWeights,
  onUpdateSettings,
  onResetResearch,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const actor: ActorIdentity = useMemo(
    () =>
      resolveActorIdentity(orgState, activeActorId) ?? {
        id: orgState.owner.id,
        name: orgState.owner.name,
        title: orgState.owner.title,
        tier: 'owner',
        divisionId: null,
        isActive: true,
      },
    [activeActorId, orgState],
  );

  if (!isOpen) return null;

  const pendingProductApprovals = researchState.candidates.filter(
    (c) => c.status === 'Awaiting Owner Approval',
  ).length;

  const openDossier = (productId: string) => {
    onSelectProduct(productId);
    onChangeTab('dossier');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c251e]/45 p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Shopee Product Research Engine Workspace"
        onClick={(e) => e.stopPropagation()}
        className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#dfd4c0] bg-[#f7f0e3] shadow-2xl"
      >
        {/* Top Modal Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfd4c0] bg-[#fffcf5] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#5c8d6d] text-white">
              <BarChart3 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#3b332b]">
                Shopee Product Research Engine (Phase 3.4)
              </h2>
              <p className="text-xs text-[#6e6357]">
                Discovery, Analisis Berjenjang &amp; Persetujuan Produk Owner · 100% Rp0
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs">
              <UserCheck className="h-3.5 w-3.5 text-[#5c8d6d]" />
              <span className="font-semibold text-[#5c5146]">Acting As:</span>
              <select
                value={actor.id}
                onChange={(e) => onChangeActor(e.target.value)}
                className="bg-transparent font-bold text-[#3b332b] focus:outline-none"
              >
                <option value={orgState.owner.id}>
                  {orgState.owner.name} (Owner)
                </option>
                {orgState.employees
                  .filter((e) => e.isActive)
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.title})
                    </option>
                  ))}
              </select>
            </label>

            {confirmReset ? (
              <div className="flex items-center gap-1 rounded-xl border border-[#e8bdb0] bg-[#fdf1ee] px-2 py-1 text-xs">
                <span className="font-medium text-[#8d3826]">Reset riset?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetResearch();
                    setConfirmReset(false);
                  }}
                  className="rounded-md bg-[#b3442e] px-2 py-0.5 font-semibold text-white"
                >
                  Ya
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-md bg-white px-2 py-0.5 font-medium text-[#5c5146]"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-medium text-[#5c5146] hover:bg-[#f2e8d5]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Riset</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Product Research Workspace"
              className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2 text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {storageWarning && (
          <div className="border-b border-[#e6c299] bg-[#fdf1e3] px-5 py-2 text-xs text-[#874813]">
            <strong>Peringatan Penyimpanan:</strong> {storageWarning}
          </div>
        )}

        {/* Navigation Tabs */}
        <nav className="flex flex-wrap items-center gap-1.5 border-b border-[#dfd4c0] bg-[#fbf6eb] px-5 py-2.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#3b332b] text-[#fffcf5]'
                    : 'text-[#5c5146] hover:bg-[#efe6d4] hover:text-[#3b332b]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.id === 'approvals' && pendingProductApprovals > 0 && (
                  <span className="rounded-md bg-[#c87653] px-1.5 py-0.2 text-[10px] font-bold text-white tabular-nums">
                    {pendingProductApprovals}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'dashboard' && (
            <ProductResearchDashboardView
              researchState={researchState}
              orgState={orgState}
              onChangeTab={onChangeTab}
              onSelectProduct={(id) => onSelectProduct(id)}
            />
          )}

          {activeTab === 'discovery' && (
            <ProductDiscoveryView
              candidates={researchState.candidates}
              sources={researchState.sources}
              activeActorId={actor.id}
              activeSessionId={researchState.sessions[0]?.id ?? null}
              onAddCandidate={onAddCandidate}
              onImportCsv={onImportCsv}
              onOpenDossier={openDossier}
            />
          )}

          {activeTab === 'queue' && (
            <ResearchQueueView
              sessions={researchState.sessions}
              candidates={researchState.candidates}
              orgState={orgState}
              actor={actor}
              isBusy={isBusy}
              onStartSession={onStartSession}
              onRunBoundedBatch={onRunBoundedBatch}
              onStopOrResumeSession={onStopOrResumeSession}
              onSubmitToManager={onSubmitToManager}
              onManagerRecommendToDirector={onManagerRecommendToDirector}
              onDirectorSubmitToOwner={onDirectorSubmitToOwner}
              onOpenDossier={openDossier}
            />
          )}

          {activeTab === 'comparison' && (
            <ProductComparisonView
              candidates={researchState.candidates}
              dossiers={researchState.dossiers}
              onOpenDossier={openDossier}
            />
          )}

          {activeTab === 'dossier' && (
            <ResearchDossierView
              candidates={researchState.candidates}
              dossiers={researchState.dossiers}
              sources={researchState.sources}
              selectedProductId={selectedProductId}
              isBusy={isBusy}
              onSelectProduct={(id) => onSelectProduct(id)}
              onAnalyzeSingle={onAnalyzeSingle}
            />
          )}

          {activeTab === 'approvals' && (
            <ProductApprovalCenterView
              researchState={researchState}
              workflowState={workflowState}
              orgState={orgState}
              actor={actor}
              onOwnerDecision={onOwnerDecision}
              onSendApprovedToContent={onSendApprovedToContent}
              onOpenDossier={openDossier}
            />
          )}

          {activeTab === 'settings' && (
            <ResearchSettingsView
              researchState={researchState}
              orgState={orgState}
              actor={actor}
              onSaveScoringWeights={onSaveScoringWeights}
              onUpdateSettings={onUpdateSettings}
            />
          )}
        </div>
      </div>
    </div>
  );
};
