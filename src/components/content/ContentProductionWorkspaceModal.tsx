import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Edit3,
  ExternalLink,
  FileText,
  Filter,
  GitCompare,
  History,
  LayoutDashboard,
  Link2,
  Lock,
  PenTool,
  Play,
  PlusCircle,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { AiSystemState } from '../../ai/types';
import { WRITER_PERSONA_SPECS } from '../../content/data/writerPersonas';
import {
  ContentDraft,
  ContentProductionState,
  ContentProject,
  QualityCriterionKey,
  QualityReviewDecision,
} from '../../content/types';
import { OrganizationState } from '../../organization/types';
import {
  ManualShopeeProductInput,
  ManualShopeeProductPatch,
} from '../../research/logic/manualProductIntake';
import {
  inspectPublicShopeeUrl,
  PublicShopeeInspectResponse,
} from '../../research/logic/productDiscovery';
import { canProductEnterContentProduction } from '../../research/logic/researchWorkflowBridge';
import {
  DataProvenance,
  ProductCandidate,
  ProductSourceOrigin,
  ResearchState,
} from '../../research/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import { ActorIdentity, ApprovalStatus, WorkflowState } from '../../workflow/types';

export type ContentWorkspaceTab =
  | 'dashboard'
  | 'projects'
  | 'briefs'
  | 'writers'
  | 'comparison'
  | 'quality'
  | 'approval'
  | 'history';

export interface ContentProductionWorkspaceModalProps {
  isOpen: boolean;
  activeTab: ContentWorkspaceTab;
  selectedProjectId: string | null;
  activeActorId: string;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  aiState: AiSystemState;
  researchState: ResearchState;
  contentState: ContentProductionState;
  storageWarning: string | null;
  isBusy: boolean;
  onClose: () => void;
  onChangeTab: (tab: ContentWorkspaceTab) => void;
  onSelectProject: (projectId: string | null) => void;
  onChangeActor: (actorId: string) => void;
  onStartProjectFromProduct: (productId: string) => {
    ok: boolean;
    message?: string;
    error?: string;
    createdId?: string;
  };
  onSaveManualProduct: (input: ManualShopeeProductInput) => {
    ok: boolean;
    message?: string;
    error?: string;
    createdId?: string;
  };
  onUpdateManualProduct: (
    productId: string,
    patch: ManualShopeeProductPatch,
  ) => {
    ok: boolean;
    message?: string;
    error?: string;
    createdId?: string;
  };
  onSubmitManualProductForApproval: (
    productId: string,
    notes?: string,
  ) => {
    ok: boolean;
    message?: string;
    error?: string;
    createdId?: string;
  };
  onDecideManualProductApproval: (
    productId: string,
    decision: Exclude<ApprovalStatus, 'Pending'>,
    notes: string,
  ) => {
    ok: boolean;
    message?: string;
    error?: string;
  };
  onCreateBrief: (input: {
    projectId: string;
    targetAudience?: string;
    managerEditorialNotes?: string;
  }) => { ok: boolean; message?: string; error?: string };
  onAssignWriters: (projectId: string) => { ok: boolean; message?: string; error?: string };
  onRunParallelWriters: (
    projectId: string,
    writerIds?: ('writer_1' | 'writer_2' | 'writer_3')[],
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onReviewDraft: (input: {
    projectId: string;
    draftId: string;
    manualDecisionOverride?: QualityReviewDecision;
    manualNotes?: string;
  }) => { ok: boolean; message?: string; error?: string };
  onRequestWriterRevision: (input: {
    projectId: string;
    draftId: string;
    revisionInstructions: string;
    targetAreas?: QualityCriterionKey[];
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onSubmitToDirector: (
    projectId: string,
    notes?: string,
  ) => { ok: boolean; message?: string; error?: string };
  onDirectorReviewToOwner: (
    projectId: string,
    approveToOwner: boolean,
    notes: string,
  ) => { ok: boolean; message?: string; error?: string };
  onOwnerDecision: (input: {
    projectId: string;
    decision: 'Approved' | 'Revision Requested' | 'Rejected';
    selectedDraftId?: string | null;
    notes: string;
  }) => { ok: boolean; message?: string; error?: string };
  onMarkReadyManualPublish: (
    projectId: string,
  ) => { ok: boolean; message?: string; error?: string };
  onResetContentState: () => void;
}

const TABS: {
  id: ContentWorkspaceTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Content Dashboard', icon: LayoutDashboard },
  { id: 'projects', label: 'Content Projects', icon: FileText },
  { id: 'briefs', label: 'Content Briefs', icon: ClipboardCopy },
  { id: 'writers', label: 'Writer Workspace', icon: PenTool },
  { id: 'comparison', label: 'Draft Comparison', icon: GitCompare },
  { id: 'quality', label: 'Quality Review', icon: Award },
  { id: 'approval', label: 'Owner Approval', icon: ShieldCheck },
  { id: 'history', label: 'Content History', icon: History },
];

const STATUS_BADGE_CLASS: Record<string, string> = {
  'Draft Brief': 'bg-[#efe6d5] text-[#6e5638]',
  'Awaiting Assignment': 'bg-[#efe6d5] text-[#6e5638]',
  Assigned: 'bg-[#e3edf7] text-[#355c82]',
  Writing: 'bg-[#e3edf7] text-[#355c82]',
  'Partially Completed': 'bg-[#faecd8] text-[#9b5b13]',
  'Awaiting Manager Review': 'bg-[#f6e8d5] text-[#8b5523]',
  'Manager Review': 'bg-[#f6e8d5] text-[#8b5523]',
  'Revision Required': 'bg-[#f9e1db] text-[#9e3f28]',
  'Awaiting Director Review': 'bg-[#ece6f7] text-[#534287]',
  'Awaiting Owner Approval': 'bg-[#faebd2] text-[#995715]',
  'Owner Revision Requested': 'bg-[#f9e1db] text-[#9e3f28]',
  Approved: 'bg-[#e1f1e7] text-[#2f6b47]',
  Rejected: 'bg-[#f3dede] text-[#8c2f2f]',
  'Ready for Manual Publishing': 'bg-[#d4ebd9] text-[#1f5c37]',
};

const PROVENANCE_BADGE: Record<DataProvenance, { label: string; cls: string }> = {
  verified_fact: { label: 'Verified Fact', cls: 'bg-[#e1f1e7] text-[#225c39]' },
  public_source: { label: 'Public Source', cls: 'bg-[#e3edf7] text-[#355c82]' },
  user_provided: { label: 'User Provided', cls: 'bg-[#efe6d5] text-[#6e5638]' },
  ai_inference: { label: 'AI Inference', cls: 'bg-[#ece6f7] text-[#534287]' },
  unknown: { label: 'Unknown', cls: 'bg-[#f9e1db] text-[#9e3f28]' },
};

const ProductSourceBadge: React.FC<{ source?: ProductSourceOrigin }> = ({ source }) => {
  const isManual = source === 'manual';
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold ${
        isManual
          ? 'border-[#e6cca3] bg-[#faecd8] text-[#8a5211]'
          : 'border-[#bddbc7] bg-[#e1f1e7] text-[#225c39]'
      }`}
    >
      {isManual ? 'Manual Product' : 'Research Product'}
    </span>
  );
};

const ProvenanceChip: React.FC<{ provenance?: DataProvenance }> = ({ provenance = 'unknown' }) => {
  const cfg = PROVENANCE_BADGE[provenance] ?? PROVENANCE_BADGE.unknown;
  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
};

export const ContentProductionWorkspaceModal: React.FC<ContentProductionWorkspaceModalProps> = ({
  isOpen,
  activeTab,
  selectedProjectId,
  activeActorId,
  orgState,
  workflowState,
  aiState,
  researchState,
  contentState,
  storageWarning,
  isBusy,
  onClose,
  onChangeTab,
  onSelectProject,
  onChangeActor,
  onStartProjectFromProduct,
  onSaveManualProduct,
  onUpdateManualProduct,
  onSubmitManualProductForApproval,
  onDecideManualProductApproval,
  onCreateBrief,
  onAssignWriters,
  onRunParallelWriters,
  onReviewDraft,
  onRequestWriterRevision,
  onSubmitToDirector,
  onDirectorReviewToOwner,
  onOwnerDecision,
  onMarkReadyManualPublish,
  onResetContentState,
}) => {
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Source filter & Manual Shopee Product intake state
  const [productSourceFilter, setProductSourceFilter] = useState<'all' | 'research' | 'manual'>('all');
  const [showManualForm, setShowManualForm] = useState(false);
  const [editingManualProductId, setEditingManualProductId] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualSellerName, setManualSellerName] = useState('');
  const [manualPriceText, setManualPriceText] = useState('');
  const [manualDescription, setManualDescription] = useState('');
  const [manualCategory, setManualCategory] = useState('');
  const [manualBenefitsText, setManualBenefitsText] = useState('');
  const [manualTargetConsumer, setManualTargetConsumer] = useState('');
  const [manualOwnerNotes, setManualOwnerNotes] = useState('');
  const [isInspectingUrl, setIsInspectingUrl] = useState(false);
  const [inspectResult, setInspectResult] = useState<PublicShopeeInspectResponse | null>(null);
  const [manualApprovalNotes, setManualApprovalNotes] = useState<Record<string, string>>({});

  // Brief inputs
  const [briefAudience, setBriefAudience] = useState('');
  const [briefNotes, setBriefNotes] = useState('');

  // Writer focus
  const [selectedWriterTab, setSelectedWriterTab] = useState<'writer_1' | 'writer_2' | 'writer_3'>(
    'writer_1',
  );

  // Quality & Revision inputs
  const [managerAuditNotes, setManagerAuditNotes] = useState('');
  const [revisionText, setRevisionText] = useState('');
  const [revisionDraftId, setRevisionDraftId] = useState<string>('');
  const [directorSubmitNotes, setDirectorSubmitNotes] = useState('');

  // Director & Owner inputs
  const [directorReviewNotes, setDirectorReviewNotes] = useState('');
  const [ownerSelectedDraftId, setOwnerSelectedDraftId] = useState<string>('');
  const [ownerNotes, setOwnerNotes] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  const activeProject: ContentProject | null = useMemo(() => {
    if (selectedProjectId) {
      return contentState.projects.find((p) => p.id === selectedProjectId) ?? contentState.projects[0] ?? null;
    }
    return contentState.projects[0] ?? null;
  }, [contentState.projects, selectedProjectId]);

  const activeBrief = useMemo(() => {
    if (!activeProject?.briefId) return null;
    return contentState.briefs.find((b) => b.id === activeProject.briefId) ?? null;
  }, [activeProject, contentState.briefs]);

  const projectDrafts = useMemo(() => {
    if (!activeProject) return [];
    return contentState.drafts.filter((d) => d.projectId === activeProject.id);
  }, [activeProject, contentState.drafts]);

  const projectReviews = useMemo(() => {
    if (!activeProject) return [];
    return contentState.qualityReviews.filter((r) => r.projectId === activeProject.id);
  }, [activeProject, contentState.qualityReviews]);

  const projectRevisions = useMemo(() => {
    if (!activeProject) return [];
    return contentState.revisions.filter((r) => r.projectId === activeProject.id);
  }, [activeProject, contentState.revisions]);

  const projectSimilarity = useMemo(() => {
    if (!activeProject) return null;
    return (
      contentState.similarityReports.find((s) => s.id === activeProject.latestSimilarityReportId) ??
      contentState.similarityReports.find((s) => s.projectId === activeProject.id) ??
      null
    );
  }, [activeProject, contentState.similarityReports]);

  const matchesSourceFilter = (source?: ProductSourceOrigin) => {
    const resolved = source ?? 'research';
    if (productSourceFilter === 'all') return true;
    return resolved === productSourceFilter;
  };

  const approvedProducts = useMemo(
    () =>
      researchState.candidates.filter(
        (c) =>
          matchesSourceFilter(c.productSource) &&
          canProductEnterContentProduction(researchState, workflowState, orgState, c.id).allowed,
      ),
    [orgState, productSourceFilter, researchState, workflowState],
  );

  const blockedProducts = useMemo(
    () =>
      researchState.candidates.filter(
        (c) =>
          matchesSourceFilter(c.productSource) &&
          !canProductEnterContentProduction(researchState, workflowState, orgState, c.id).allowed,
      ),
    [orgState, productSourceFilter, researchState, workflowState],
  );

  const manualProducts = useMemo(
    () => researchState.candidates.filter((c) => c.productSource === 'manual'),
    [researchState.candidates],
  );

  const filteredProjects = useMemo(
    () => contentState.projects.filter((p) => matchesSourceFilter(p.productSource)),
    [contentState.projects, productSourceFilter],
  );

  const actorOptions = useMemo(() => {
    const items: { id: string; label: string }[] = [
      { id: orgState.owner.id, label: `${orgState.owner.name} (Owner)` },
    ];
    for (const emp of orgState.employees.filter((e) => e.isActive)) {
      if (
        emp.roleTier === 'central_director' ||
        emp.divisionId === 'div_creative'
      ) {
        items.push({ id: emp.id, label: `${emp.name} (${emp.title})` });
      }
    }
    return items;
  }, [orgState]);

  if (!isOpen) return null;

  const showResultFeedback = (res: { ok: boolean; message?: string; error?: string }) => {
    setFeedback({
      ok: res.ok,
      text: res.ok ? res.message ?? 'Operasi berhasil.' : res.error ?? res.message ?? 'Operasi gagal.',
    });
  };

  const resetManualForm = () => {
    setEditingManualProductId(null);
    setManualUrl('');
    setManualName('');
    setManualSellerName('');
    setManualPriceText('');
    setManualDescription('');
    setManualCategory('');
    setManualBenefitsText('');
    setManualTargetConsumer('');
    setManualOwnerNotes('');
    setInspectResult(null);
  };

  const loadManualCandidateIntoForm = (cand: ProductCandidate) => {
    setEditingManualProductId(cand.id);
    setManualUrl(cand.originalUrl ?? cand.productUrl);
    setManualName(cand.fieldProvenanceMap?.name === 'unknown' ? '' : cand.name);
    setManualSellerName(cand.sellerName.value ?? '');
    setManualPriceText(cand.priceIdr.value !== null ? String(cand.priceIdr.value) : '');
    setManualDescription(cand.description?.value ?? '');
    setManualCategory(
      cand.fieldProvenanceMap?.category === 'unknown' || cand.category === 'Unknown'
        ? ''
        : cand.category,
    );
    setManualBenefitsText((cand.manualBenefits?.value ?? []).join('\n'));
    setManualTargetConsumer(cand.targetConsumer?.value ?? '');
    setManualOwnerNotes(cand.rawNotes ?? '');
    setInspectResult(null);
    setShowManualForm(true);
  };

  const parseManualFormPayload = (): ManualShopeeProductInput => {
    const parsedPrice = Number(manualPriceText.replace(/[^\d]/g, ''));
    return {
      productUrl: manualUrl,
      name: manualName || undefined,
      sellerName: manualSellerName || undefined,
      priceIdr: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null,
      description: manualDescription || undefined,
      category: manualCategory || undefined,
      benefits: manualBenefitsText
        .split(/\r?\n|;/)
        .map((s) => s.trim())
        .filter(Boolean),
      targetConsumer: manualTargetConsumer || undefined,
      ownerNotes: manualOwnerNotes || undefined,
      publicInspectResult: inspectResult,
    };
  };

  const handleInspectManualUrl = async () => {
    if (!manualUrl.trim()) {
      showResultFeedback({ ok: false, error: 'Masukkan URL produk Shopee terlebih dahulu.' });
      return;
    }
    setIsInspectingUrl(true);
    try {
      const res = await inspectPublicShopeeUrl(manualUrl);
      setInspectResult(res);
      if (res.canonicalUrl) {
        setManualUrl(res.canonicalUrl);
      }
      if (res.available) {
        if (res.publicTitle && !manualName.trim()) {
          setManualName(res.publicTitle);
        }
        if (res.publicDescription && !manualDescription.trim()) {
          setManualDescription(res.publicDescription);
        }
      }
      showResultFeedback({
        ok: res.ok,
        message: res.available
          ? `Metadata publik berhasil dibaca (${res.publicTitle ?? 'tersedia'}). Bidang lain yang kosong tetap Unknown hingga diisi Owner.`
          : res.message,
      });
    } finally {
      setIsInspectingUrl(false);
    }
  };

  const handleSaveManualForm = (): string | null => {
    const payload = parseManualFormPayload();
    if (editingManualProductId) {
      const res = onUpdateManualProduct(editingManualProductId, payload);
      showResultFeedback(res);
      return res.ok ? editingManualProductId : null;
    }
    const res = onSaveManualProduct(payload);
    showResultFeedback(res);
    if (res.ok && res.createdId) {
      setEditingManualProductId(res.createdId);
      return res.createdId;
    }
    return null;
  };

  const handleSubmitManualFormForApproval = () => {
    let targetId = editingManualProductId;
    if (!targetId) {
      targetId = handleSaveManualForm();
      if (!targetId) return;
    } else {
      const upd = onUpdateManualProduct(targetId, parseManualFormPayload());
      if (!upd.ok) {
        showResultFeedback(upd);
        return;
      }
    }
    const subRes = onSubmitManualProductForApproval(targetId, manualOwnerNotes || undefined);
    showResultFeedback(subRes);
  };

  const handleCopyText = (id: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const awaitingOwnerCount = contentState.projects.filter(
    (p) => p.status === 'Awaiting Owner Approval',
  ).length;
  const readyManualCount = contentState.projects.filter(
    (p) => p.status === 'Ready for Manual Publishing',
  ).length;
  const passedReviewsCount = contentState.qualityReviews.filter((r) => r.decision === 'Pass').length;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c251e]/45 p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="AI Content Production Engine Workspace"
        onClick={(e) => e.stopPropagation()}
        className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#dfd4c0] bg-[#f7f0e3] shadow-2xl"
      >
        {/* Top Modal Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfd4c0] bg-[#fffcf5] px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#6e6357]">
              <span className="font-semibold text-[#5c8d6d]">Phase 3.5 · Standar Editorial aff_1</span>
              <span aria-hidden="true">·</span>
              <span>Model: {aiState.config.modelId} (Rp0)</span>
              <span aria-hidden="true">·</span>
              <span>Zero Auto-Publish</span>
            </div>
            <h2 className="mt-0.5 text-lg font-bold text-[#3b332b]">
              AI Content Production Engine — Studio Threads 3-Writer
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Active Actor Switcher */}
            <label className="flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs">
              <UserCheck className="h-3.5 w-3.5 text-[#5c8d6d]" />
              <span className="text-[#6e6357]">Acting as:</span>
              <select
                value={actor.id}
                onChange={(e) => onChangeActor(e.target.value)}
                className="bg-transparent font-semibold text-[#3b332b] focus:outline-none"
              >
                {actorOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {/* Active Project Selector */}
            {contentState.projects.length > 0 && (
              <select
                aria-label="Select Content Project"
                value={activeProject?.id ?? ''}
                onChange={(e) => onSelectProject(e.target.value || null)}
                className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-semibold text-[#3b332b]"
              >
                {contentState.projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.productName} ({p.status})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Content Production Workspace"
              className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2 text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Sub-navigation Tabs */}
        <nav className="flex items-center gap-1 overflow-x-auto border-b border-[#dfd4c0] bg-[#fcf7ed] px-4 py-2">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const badge =
              tab.id === 'approval' && awaitingOwnerCount > 0 ? awaitingOwnerCount : null;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#3b332b] text-[#fffcf5]'
                    : 'text-[#5c5146] hover:bg-[#efe6d5] hover:text-[#3b332b]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {badge !== null && (
                  <span className="rounded-md bg-[#c87653] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Warnings / Feedback Banners */}
        {(storageWarning || feedback || aiState.config.isPaused) && (
          <div className="space-y-1.5 border-b border-[#dfd4c0] bg-[#faf4e8] px-5 py-2.5 text-xs">
            {aiState.config.isPaused && (
              <div className="flex items-center gap-2 text-[#9b5b13]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  <strong>AI Quota Guard Paused:</strong> {aiState.config.pauseReason ?? 'Processing dijeda di AI Studio untuk menjaga biaya Rp0.'}
                </span>
              </div>
            )}
            {storageWarning && (
              <div className="flex items-center gap-2 text-[#9b5b13]">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Storage warning: {storageWarning}</span>
              </div>
            )}
            {feedback && (
              <div
                className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 ${
                  feedback.ok ? 'bg-[#e1f1e7] text-[#225c39]' : 'bg-[#f9e1db] text-[#8f301d]'
                }`}
              >
                <span>{feedback.text}</span>
                <button
                  type="button"
                  onClick={() => setFeedback(null)}
                  className="font-semibold underline"
                >
                  Tutup
                </button>
              </div>
            )}
          </div>
        )}

        {/* Main Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* ==================== TAB 1: DASHBOARD ==================== */}
          {activeTab === 'dashboard' && (
            <div className="space-y-5">
              {/* KPI Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                  <div className="text-xs font-medium text-[#6e6357]">Proyek Konten</div>
                  <div className="mt-1 text-2xl font-bold text-[#3b332b] tabular-nums">
                    {contentState.projects.length}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6357]">
                    {approvedProducts.length} produk Owner-approved tersedia
                  </div>
                </div>
                <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                  <div className="text-xs font-medium text-[#6e6357]">Draf Threads Dihasilkan</div>
                  <div className="mt-1 text-2xl font-bold text-[#3b332b] tabular-nums">
                    {contentState.drafts.length}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#5c8d6d]">
                    {passedReviewsCount} lulus Quality Review
                  </div>
                </div>
                <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                  <div className="text-xs font-medium text-[#6e6357]">Menunggu Owner Approval</div>
                  <div className="mt-1 text-2xl font-bold text-[#c87653] tabular-nums">
                    {awaitingOwnerCount}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6357]">
                    Gate wajib sebelum publikasi manual
                  </div>
                </div>
                <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                  <div className="text-xs font-medium text-[#6e6357]">Ready for Manual Publish</div>
                  <div className="mt-1 text-2xl font-bold text-[#2f6b47] tabular-nums">
                    {readyManualCount}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6357]">
                    Biaya operasional mutlak Rp0
                  </div>
                </div>
              </div>

              {/* 3 Writer Persona Strip */}
              <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#3b332b]">
                      Tim 3 AI Writer Independen (Content Manager: Sora Takahashi)
                    </h3>
                    <p className="text-xs text-[#6e6357]">
                      Semua Writer berbagi model gratis <strong>gemini-3.1-flash-lite</strong>, patuh standar editorial <strong>aff_1</strong>, dan terisolasi penuh saat menyusun draf paralel.
                    </p>
                  </div>
                  <span className="rounded-lg bg-[#e1f1e7] px-2.5 py-1 text-xs font-semibold text-[#2f6b47]">
                    {aiState.config.providerKind === 'mock_local' ? 'Mock Rp0 Mode' : 'Gemini Free Tier'}
                  </span>
                </div>

                <div className="mt-3 grid gap-3 md:grid-cols-3">
                  {WRITER_PERSONA_SPECS.map((spec) => (
                    <div
                      key={spec.employeeId}
                      className="rounded-xl border border-[#e6dcc8] bg-[#fcf7ed] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#3b332b]">{spec.title}</span>
                        <span
                          className="h-2.5 w-2.5 rounded-sm"
                          style={{ backgroundColor: spec.outfit.topColor }}
                        />
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-[#5c8d6d]">
                        {spec.displayName} · Desk: {spec.homeDeskSlotId}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-[#5c5146]">
                        {spec.angleFocus}
                      </p>
                      <div className="mt-2 text-[11px] text-[#6e6357]">
                        <strong>Struktur:</strong> {spec.narrativeStructure.join(' -> ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Source Filter & Add Manual Shopee Product Trigger */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#3b332b]">
                    <Filter className="h-3.5 w-3.5 text-[#5c8d6d]" />
                    Sumber Produk:
                  </span>
                  {(
                    [
                      { id: 'all', label: 'All Products' },
                      { id: 'research', label: 'Research Products' },
                      { id: 'manual', label: 'Manual Products' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setProductSourceFilter(opt.id)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        productSourceFilter === opt.id
                          ? 'bg-[#3b332b] text-white'
                          : 'border border-[#dfd4c0] bg-[#fcf7ed] text-[#5c5146] hover:bg-[#efe6d5]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowManualForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#c87653] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#b56644] transition-colors"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>{showManualForm ? 'Tutup Form Manual Product' : 'Add Manual Shopee Product'}</span>
                </button>
              </div>

              {/* Add / Edit Manual Shopee Product Drawer */}
              {showManualForm && (
                <div className="rounded-2xl border border-[#e2c69e] bg-[#fffcf5] p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#ebe2d1] pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-[#3b332b]">
                          {editingManualProductId
                            ? 'Edit & Lengkapi Manual Shopee Product'
                            : 'Add Manual Shopee Product (Owner Intake Langsung)'}
                        </h3>
                        <ProductSourceBadge source="manual" />
                      </div>
                      <p className="mt-0.5 text-xs text-[#6e6357]">
                        Masukkan URL produk Shopee untuk langsung masuk ke pipeline Content Studio tanpa harus melewati Research Passed Phase 3.4. Tetap wajib disetujui oleh Owner sebelum masuk AI Writing Engine.
                      </p>
                    </div>
                    {editingManualProductId && (
                      <button
                        type="button"
                        onClick={resetManualForm}
                        className="rounded-lg border border-[#dfd4c0] bg-[#fcf7ed] px-2.5 py-1 text-xs font-semibold text-[#5c5146] hover:bg-[#efe6d5]"
                      >
                        + Input Produk Baru
                      </button>
                    )}
                  </div>

                  {actor.tier !== 'owner' && (
                    <div className="flex items-center gap-2 rounded-xl border border-[#e3b5aa] bg-[#f9e1db] px-3 py-2 text-xs text-[#8f301d]">
                      <Lock className="h-4 w-4 shrink-0" />
                      <span>
                        <strong>Owner-Only Gate:</strong> Hanya Owner ({orgState.owner.name}) yang dapat menyimpan, mengedit, mengajukan, dan menyetujui Manual Shopee Product. Ubah <strong>Acting as</strong> ke Owner di header atas.
                      </span>
                    </div>
                  )}

                  {/* URL + Inspect Row */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-[#3b332b]">
                      URL Produk Shopee (Wajib — domain resmi shopee.co.id / shopee.com / shp.ee)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <div className="relative flex-1 min-w-[240px]">
                        <Link2 className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#8c7d6b]" />
                        <input
                          type="url"
                          value={manualUrl}
                          onChange={(e) => setManualUrl(e.target.value)}
                          placeholder="https://shopee.co.id/Nama-Produk-i.123456.789012"
                          className="w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] pl-8 pr-3 py-2 text-xs text-[#3b332b]"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={isInspectingUrl || isBusy}
                        onClick={() => {
                          void handleInspectManualUrl();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#3b332b] bg-[#3b332b] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#52473c] disabled:opacity-50"
                      >
                        <Search className="h-3.5 w-3.5" />
                        <span>{isInspectingUrl ? 'Memeriksa...' : 'Inspect Product'}</span>
                      </button>
                    </div>
                    {inspectResult && (
                      <div
                        className={`rounded-lg px-3 py-1.5 text-[11px] ${
                          inspectResult.available
                            ? 'bg-[#e1f1e7] text-[#225c39]'
                            : 'bg-[#faecd8] text-[#8a5211]'
                        }`}
                      >
                        <strong>{inspectResult.available ? 'Public Source:' : 'Unknown / Not Available:'}</strong>{' '}
                        {inspectResult.message}
                      </div>
                    )}
                  </div>

                  {/* Metadata Form Grid */}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-[#3b332b]">Nama Produk</label>
                        <ProvenanceChip
                          provenance={
                            !manualName.trim()
                              ? 'unknown'
                              : inspectResult?.available && inspectResult.publicTitle === manualName.trim()
                                ? 'public_source'
                                : 'user_provided'
                          }
                        />
                      </div>
                      <input
                        type="text"
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Unknown jika belum tersedia"
                        className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-[#3b332b]">Nama Toko</label>
                        <ProvenanceChip provenance={manualSellerName.trim() ? 'user_provided' : 'unknown'} />
                      </div>
                      <input
                        type="text"
                        value={manualSellerName}
                        onChange={(e) => setManualSellerName(e.target.value)}
                        placeholder="Unknown jika belum tersedia"
                        className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-[#3b332b]">Harga (Rp)</label>
                        <ProvenanceChip provenance={manualPriceText.trim() ? 'user_provided' : 'unknown'} />
                      </div>
                      <input
                        type="number"
                        min={0}
                        value={manualPriceText}
                        onChange={(e) => setManualPriceText(e.target.value)}
                        placeholder="Unknown jika kosong"
                        className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-[#3b332b]">Kategori</label>
                        <ProvenanceChip provenance={manualCategory.trim() ? 'user_provided' : 'unknown'} />
                      </div>
                      <input
                        type="text"
                        value={manualCategory}
                        onChange={(e) => setManualCategory(e.target.value)}
                        placeholder="Misal: Rumah Tangga & Dapur (kosong = Unknown)"
                        className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-[#3b332b]">Target Konsumen</label>
                        <ProvenanceChip provenance={manualTargetConsumer.trim() ? 'user_provided' : 'unknown'} />
                      </div>
                      <input
                        type="text"
                        value={manualTargetConsumer}
                        onChange={(e) => setManualTargetConsumer(e.target.value)}
                        placeholder="Misal: Ibu rumah tangga, pekerja WFH, penghuni apartemen (kosong = Unknown)"
                        className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                      />
                    </div>

                    <div className="sm:col-span-2 lg:col-span-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-[#3b332b]">Manfaat Produk (per baris / ;)</label>
                        <ProvenanceChip provenance={manualBenefitsText.trim() ? 'user_provided' : 'unknown'} />
                      </div>
                      <textarea
                        rows={3}
                        value={manualBenefitsText}
                        onChange={(e) => setManualBenefitsText(e.target.value)}
                        placeholder={'Tulis 1 manfaat per baris\n(kosong = Unknown)'}
                        className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                      />
                    </div>

                    <div className="sm:col-span-2 lg:col-span-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-[#3b332b]">Deskripsi Produk</label>
                        <ProvenanceChip
                          provenance={
                            !manualDescription.trim()
                              ? 'unknown'
                              : inspectResult?.available &&
                                  inspectResult.publicDescription === manualDescription.trim()
                                ? 'public_source'
                                : 'user_provided'
                          }
                        />
                      </div>
                      <textarea
                        rows={3}
                        value={manualDescription}
                        onChange={(e) => setManualDescription(e.target.value)}
                        placeholder="Ringkasan fungsi/spesifikasi produk (kosong = Unknown)"
                        className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                      />
                    </div>

                    <div className="sm:col-span-2 lg:col-span-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-[#3b332b]">Catatan Khusus Owner</label>
                        <ProvenanceChip provenance={manualOwnerNotes.trim() ? 'user_provided' : 'unknown'} />
                      </div>
                      <textarea
                        rows={3}
                        value={manualOwnerNotes}
                        onChange={(e) => setManualOwnerNotes(e.target.value)}
                        placeholder="Arahan fokus konten atau batasan klaim khusus dari Owner..."
                        className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#ebe2d1] pt-3">
                    <button
                      type="button"
                      disabled={isBusy || actor.tier !== 'owner'}
                      onClick={() => {
                        void handleSaveManualForm();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#3b332b] bg-[#faf4e8] px-4 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#efe6d5] disabled:opacity-45"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{editingManualProductId ? 'Simpan Perubahan' : 'Save Product'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || actor.tier !== 'owner'}
                      onClick={handleSubmitManualFormForApproval}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-45"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Submit for Owner Approval</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Manual Shopee Products Queue & Owner Approval Gate */}
              {(manualProducts.length > 0 || productSourceFilter === 'manual') && (
                <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#3b332b]">
                        Manual Shopee Products ({manualProducts.length})
                      </h3>
                      <p className="text-xs text-[#6e6357]">
                        Produk input URL Owner tidak memerlukan Research Passed, namun tetap wajib melalui <strong>Owner Product Approval</strong> sebelum masuk Content Brief & AI Writing Engine.
                      </p>
                    </div>
                  </div>

                  {manualProducts.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#d8cbb4] bg-[#fcf7ed] p-4 text-xs text-[#6e6357]">
                      Belum ada Manual Shopee Product. Klik tombol <strong>Add Manual Shopee Product</strong> di atas untuk memasukkan URL produk Shopee secara langsung.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {manualProducts.map((cand) => {
                        const isApproved = canProductEnterContentProduction(
                          researchState,
                          workflowState,
                          orgState,
                          cand.id,
                        ).allowed;
                        const noteVal = manualApprovalNotes[cand.id] ?? '';
                        return (
                          <div
                            key={cand.id}
                            className="rounded-xl border border-[#e6dcc8] bg-[#fcf7ed] p-3.5 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-[#3b332b]">{cand.name}</span>
                                  <ProductSourceBadge source="manual" />
                                  <span className="rounded-md bg-[#efe6d5] px-2 py-0.5 text-[10px] font-bold text-[#3b332b]">
                                    {cand.status}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6e6357]">
                                  <span>Kategori: {cand.category}</span>
                                  <span>·</span>
                                  <span>
                                    Harga:{' '}
                                    {cand.priceIdr.value !== null
                                      ? `Rp ${cand.priceIdr.value.toLocaleString('id-ID')}`
                                      : 'Unknown'}
                                  </span>
                                  <span>·</span>
                                  <span>Toko: {cand.sellerName.value ?? 'Unknown'}</span>
                                  <a
                                    href={cand.productUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-0.5 font-semibold text-[#5c8d6d] hover:underline"
                                  >
                                    <span>Link</span>
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy || actor.tier !== 'owner'}
                                  onClick={() => loadManualCandidateIntoForm(cand)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3b332b] hover:bg-[#efe6d5] disabled:opacity-45"
                                >
                                  <Edit3 className="h-3 w-3" />
                                  <span>Edit</span>
                                </button>

                                {(cand.status === 'Candidate' ||
                                  cand.status === 'Revision Requested' ||
                                  cand.status === 'Rejected') && (
                                  <button
                                    type="button"
                                    disabled={isBusy || actor.tier !== 'owner'}
                                    onClick={() => {
                                      const res = onSubmitManualProductForApproval(cand.id);
                                      showResultFeedback(res);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#3b332b] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#52473c] disabled:opacity-45"
                                  >
                                    <Send className="h-3 w-3" />
                                    <span>Submit for Owner Approval</span>
                                  </button>
                                )}

                                {isApproved && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      const res = onStartProjectFromProduct(cand.id);
                                      showResultFeedback(res);
                                      if (res.ok && res.createdId) {
                                        onSelectProject(res.createdId);
                                        onChangeTab('projects');
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-45"
                                  >
                                    <Sparkles className="h-3 w-3" />
                                    <span>Mulai Proyek Konten</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {cand.status === 'Awaiting Owner Approval' && (
                              <div className="flex flex-wrap items-center gap-2 border-t border-[#e6dcc8] pt-2">
                                <input
                                  type="text"
                                  value={noteVal}
                                  onChange={(e) =>
                                    setManualApprovalNotes((prev) => ({
                                      ...prev,
                                      [cand.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Catatan keputusan Owner (wajib untuk Revisi / Tolak)..."
                                  className="flex-1 min-w-[200px] rounded-lg border border-[#dfd4c0] bg-white px-2.5 py-1 text-[11px] text-[#3b332b]"
                                />
                                <button
                                  type="button"
                                  disabled={isBusy || actor.tier !== 'owner'}
                                  onClick={() => {
                                    const res = onDecideManualProductApproval(
                                      cand.id,
                                      'Approved',
                                      noteVal || 'Disetujui Owner untuk masuk produksi konten.',
                                    );
                                    showResultFeedback(res);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-45"
                                >
                                  <Check className="h-3 w-3" />
                                  <span>Approve Product</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || actor.tier !== 'owner'}
                                  onClick={() => {
                                    const res = onDecideManualProductApproval(
                                      cand.id,
                                      'Revision Requested',
                                      noteVal || 'Lengkapi metadata produk terlebih dahulu.',
                                    );
                                    showResultFeedback(res);
                                  }}
                                  className="rounded-lg border border-[#d99b26] bg-[#faecd8] px-2.5 py-1 text-[11px] font-semibold text-[#8a5211] hover:bg-[#f5dfbe] disabled:opacity-45"
                                >
                                  Revisi
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || actor.tier !== 'owner'}
                                  onClick={() => {
                                    const res = onDecideManualProductApproval(
                                      cand.id,
                                      'Rejected',
                                      noteVal || 'Produk ditolak Owner.',
                                    );
                                    showResultFeedback(res);
                                  }}
                                  className="rounded-lg border border-[#e3b5aa] bg-[#f9e1db] px-2.5 py-1 text-[11px] font-semibold text-[#8f301d] hover:bg-[#f2cbc2] disabled:opacity-45"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Start Content Production from Owner-Approved Products */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                  <h3 className="text-sm font-bold text-[#3b332b]">
                    Produk Shopee Lolos Owner Approval (Siap Masuk Produksi Konten)
                  </h3>
                  <p className="mt-0.5 text-xs text-[#6e6357]">
                    Menampilkan produk dari jalur Research Product (Phase 3.4) maupun Manual Product (Input Owner) yang telah memperoleh Owner Product Approval resmi.
                  </p>
                  <div className="mt-3 space-y-2.5">
                    {approvedProducts.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#d8cbb4] bg-[#fcf7ed] p-4 text-xs text-[#6e6357]">
                        Belum ada produk berstatus Approved pada filter sumber ini. Setujui produk di Product Research Engine atau melalui Add Manual Shopee Product.
                      </div>
                    ) : (
                      approvedProducts.map((cand) => (
                        <div
                          key={cand.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e6dcc8] bg-[#fcf7ed] p-3"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-[#3b332b]">{cand.name}</span>
                              <ProductSourceBadge source={cand.productSource} />
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#6e6357]">
                              {cand.category}
                              {cand.productSource !== 'manual'
                                ? ` · Skor ${cand.scoreResult.totalScore}/100`
                                : ' · Jalur Langsung Owner'}
                              {` · Status: ${cand.status}`}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              const res = onStartProjectFromProduct(cand.id);
                              showResultFeedback(res);
                              if (res.ok && res.createdId) {
                                onSelectProject(res.createdId);
                                onChangeTab('projects');
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Mulai Proyek Konten</span>
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Governance Lock List */}
                <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                  <h3 className="text-sm font-bold text-[#3b332b]">
                    Produk Terkunci (Belum Disetujui Owner)
                  </h3>
                  <p className="mt-0.5 text-xs text-[#6e6357]">
                    Aturan wajib: baik Research maupun Manual Product di bawah ini diblokir oleh business logic sampai mendapat Owner Product Approval.
                  </p>
                  <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
                    {blockedProducts.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#d8cbb4] bg-[#fcf7ed] p-4 text-xs text-[#6e6357]">
                        Tidak ada produk terkunci pada filter sumber aktif.
                      </div>
                    ) : (
                      blockedProducts.slice(0, 8).map((cand) => (
                        <div
                          key={cand.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#ebe2d1] bg-[#faf4e8] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-semibold text-[#3b332b]">{cand.name}</span>
                              <ProductSourceBadge source={cand.productSource} />
                            </div>
                            <div className="text-[11px] text-[#8c7d6b]">Status: {cand.status}</div>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[#f3dede] px-2 py-1 text-[11px] font-semibold text-[#8c2f2f] shrink-0">
                            <Lock className="h-3 w-3" />
                            Terkunci
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 2: PROJECTS ==================== */}
          {activeTab === 'projects' && (
            <div className="space-y-4">
              {contentState.projects.length === 0 ? (
                <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-6 text-center text-xs text-[#6e6357]">
                  Belum ada proyek konten. Pilih produk yang sudah disetujui Owner di tab <strong>Content Dashboard</strong>.
                </div>
              ) : (
                <div className="grid gap-4 lg:grid-cols-3">
                  {/* Project List */}
                  <div className="space-y-2.5 lg:col-span-1">
                    {filteredProjects.map((proj) => {
                      const isSel = activeProject?.id === proj.id;
                      return (
                        <button
                          key={proj.id}
                          type="button"
                          onClick={() => onSelectProject(proj.id)}
                          className={`w-full rounded-2xl border p-3.5 text-left transition-colors ${
                            isSel
                              ? 'border-[#3b332b] bg-[#fffcf5] shadow-sm'
                              : 'border-[#dfd4c0] bg-[#fcf7ed] hover:bg-[#fffcf5]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold text-[#3b332b]">
                              {proj.productName}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                                STATUS_BADGE_CLASS[proj.status] ?? 'bg-[#efe6d5] text-[#3b332b]'
                              }`}
                            >
                              {proj.status}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6e6357]">
                            <ProductSourceBadge source={proj.productSource} />
                            <span>·</span>
                            <span>{proj.productCategory}</span>
                            <span>· Draf: {proj.draftIds.length}/3</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Project 12-Step Pipeline Controller */}
                  {activeProject && (
                    <div className="space-y-4 rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-2">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ebe2d1] pb-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-block rounded-md px-2.5 py-0.5 text-xs font-semibold ${
                                STATUS_BADGE_CLASS[activeProject.status] ?? 'bg-[#efe6d5]'
                              }`}
                            >
                              {activeProject.status}
                            </span>
                            <ProductSourceBadge source={activeProject.productSource} />
                          </div>
                          <h3 className="mt-1.5 text-base font-bold text-[#3b332b]">
                            {activeProject.productName}
                          </h3>
                          <p className="text-xs text-[#6e6357]">
                            Approval Produk: {activeProject.workflowApprovalId} · Draf: {projectDrafts.length}/3
                          </p>
                        </div>
                      </div>

                      {/* Step Quick Actions */}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            if (activeBrief) {
                              onChangeTab('briefs');
                              return;
                            }
                            const res = onCreateBrief({ projectId: activeProject.id });
                            showResultFeedback(res);
                          }}
                          className="flex items-center justify-between rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-4 py-3 text-left text-xs font-semibold text-[#3b332b] hover:bg-[#efe6d5] disabled:opacity-50"
                        >
                          <span>
                            {activeBrief ? '1. Lihat Content Brief (Tersedia)' : '1. Buat Content Brief (Manager)'}
                          </span>
                          <FileText className="h-4 w-4 text-[#5c8d6d]" />
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || !activeBrief}
                          onClick={() => {
                            const res = onAssignWriters(activeProject.id);
                            showResultFeedback(res);
                          }}
                          className="flex items-center justify-between rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-4 py-3 text-left text-xs font-semibold text-[#3b332b] hover:bg-[#efe6d5] disabled:opacity-50"
                        >
                          <span>2. Tugaskan ke 3 Writer Independen</span>
                          <Send className="h-4 w-4 text-[#5c8d6d]" />
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || !activeBrief}
                          onClick={() => {
                            void onRunParallelWriters(activeProject.id).then((res) => {
                              showResultFeedback(res);
                              if (res.ok) onChangeTab('writers');
                            });
                          }}
                          className="flex items-center justify-between rounded-xl bg-[#3b332b] px-4 py-3 text-left text-xs font-semibold text-white hover:bg-[#52473c] disabled:opacity-50"
                        >
                          <span>3. Jalankan 3 Writer Paralel (Terisolasi)</span>
                          <Play className="h-4 w-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onChangeTab('quality')}
                          className="flex items-center justify-between rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-4 py-3 text-left text-xs font-semibold text-[#3b332b] hover:bg-[#efe6d5]"
                        >
                          <span>4. Quality Review & Similarity</span>
                          <Award className="h-4 w-4 text-[#c87653]" />
                        </button>
                      </div>

                      <div className="rounded-xl border border-[#ebe2d1] bg-[#fcf7ed] p-3.5 text-xs text-[#5c5146]">
                        <div className="font-bold text-[#3b332b]">Status Pengawasan & Gate</div>
                        <ul className="mt-1.5 space-y-1">
                          <li>• Manager Notes: {activeProject.managerReviewNotes || 'Belum diisi'}</li>
                          <li>• Central Director Notes: {activeProject.directorReviewNotes || 'Menunggu pengajuan ke Director'}</li>
                          <li>
                            • Owner Decision:{' '}
                            <strong>{activeProject.ownerDecision ?? 'Belum diputuskan'}</strong>
                            {activeProject.ownerDecisionNotes ? ` — ${activeProject.ownerDecisionNotes}` : ''}
                          </li>
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 3: CONTENT BRIEFS ==================== */}
          {activeTab === 'briefs' && activeProject && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-[#3b332b]">
                    {activeBrief ? `Content Brief: ${activeBrief.productName}` : `Susun Content Brief — ${activeProject.productName}`}
                  </h3>
                  <ProductSourceBadge source={activeBrief?.productSource ?? activeProject.productSource} />
                </div>
                <p className="mt-0.5 text-xs text-[#6e6357]">
                  Content Manager merangkum fakta tercatat ({(activeBrief?.productSource ?? activeProject.productSource) === 'manual' ? 'Manual Product Input Owner & Public Metadata' : 'Product Research Engine Phase 3.4'}), menandai kolom Unknown, menetapkan aturan aff_1, larangan klaim, dan arahan masing-masing Writer.
                </p>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#3b332b]">
                      Target Audiens (opsional override)
                    </label>
                    <input
                      type="text"
                      value={briefAudience}
                      onChange={(e) => setBriefAudience(e.target.value)}
                      placeholder={activeBrief?.targetAudience ?? 'Misal: Pekerja muda & keluarga urban pengguna Threads'}
                      className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#3b332b]">
                      Catatan Editorial Manager
                    </label>
                    <input
                      type="text"
                      value={briefNotes}
                      onChange={(e) => setBriefNotes(e.target.value)}
                      placeholder={activeBrief?.managerEditorialNotes ?? 'Tekankan kejelasan fakta & hindari klaim medis'}
                      className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const res = onCreateBrief({
                        projectId: activeProject.id,
                        targetAudience: briefAudience || undefined,
                        managerEditorialNotes: briefNotes || undefined,
                      });
                      showResultFeedback(res);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{activeBrief ? 'Perbarui Content Brief' : 'Buat Content Brief'}</span>
                  </button>
                </div>
              </div>

              {activeBrief && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-[#5c8d6d]">
                      Fakta Produk & Provenance
                    </h4>
                    <div className="space-y-1.5 text-xs">
                      {activeBrief.verifiedProductFacts.map((fact) => (
                        <div
                          key={fact.label}
                          className="flex items-start justify-between gap-2 rounded-lg bg-[#fcf7ed] px-3 py-1.5"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <span className="font-semibold text-[#3b332b]">{fact.label}</span>
                            <ProvenanceChip provenance={fact.provenance} />
                          </div>
                          <span className={`text-right ${fact.isAvailable ? 'text-[#3b332b]' : 'italic text-[#9e3f28]'}`}>
                            {fact.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wide text-[#c87653]">
                      Larangan Klaim & Aturan aff_1
                    </h4>
                    <ul className="space-y-1 text-xs text-[#5c5146]">
                      {activeBrief.forbiddenClaims.map((fc) => (
                        <li key={fc}>• {fc}</li>
                      ))}
                    </ul>
                    <div className="border-t border-[#ebe2d1] pt-2">
                      <div className="text-xs font-bold text-[#3b332b]">Arahan Spesifik per Writer</div>
                      <div className="mt-1.5 space-y-2">
                        {activeBrief.writerGuidances.map((wg) => (
                          <div key={wg.writerId} className="rounded-lg bg-[#fcf7ed] p-2.5 text-xs">
                            <div className="font-bold text-[#3b332b]">{wg.writerName} — {wg.angleTitle}</div>
                            <div className="mt-0.5 text-[#5c5146]">{wg.anglePrompt}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 4: WRITER WORKSPACE ==================== */}
          {activeTab === 'writers' && activeProject && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                <div className="flex flex-wrap gap-1.5">
                  {WRITER_PERSONA_SPECS.map((spec) => {
                    const draft = projectDrafts.find((d) => d.writerId === spec.employeeId);
                    const active = selectedWriterTab === spec.employeeId;
                    return (
                      <button
                        key={spec.employeeId}
                        type="button"
                        onClick={() => setSelectedWriterTab(spec.employeeId)}
                        className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#3b332b] text-white'
                            : 'border border-[#dfd4c0] bg-[#fcf7ed] text-[#3b332b] hover:bg-[#efe6d5]'
                        }`}
                      >
                        {spec.displayName} ({draft?.status ?? 'Belum Mulai'})
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isBusy || !activeBrief}
                    onClick={() => {
                      void onRunParallelWriters(activeProject.id, [selectedWriterTab]).then(showResultFeedback);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#efe6d5] disabled:opacity-50"
                  >
                    <Bot className="h-3.5 w-3.5 text-[#5c8d6d]" />
                    <span>Jalankan Writer Ini Saja</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || !activeBrief}
                    onClick={() => {
                      void onRunParallelWriters(activeProject.id).then(showResultFeedback);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-3 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Jalankan 3 Writer Paralel</span>
                  </button>
                </div>
              </div>

              {(() => {
                const spec = WRITER_PERSONA_SPECS.find((s) => s.employeeId === selectedWriterTab)!;
                const draft = projectDrafts.find((d) => d.writerId === selectedWriterTab);
                const revHistory = projectRevisions.filter((r) => r.writerId === selectedWriterTab);
                return (
                  <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#ebe2d1] pb-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5c8d6d]">
                          <span>Model: {draft?.modelId ?? spec.modelId} · Isolasi Prompt: Aktif (Peer Drafts Hidden)</span>
                          <ProductSourceBadge source={draft?.productSource ?? activeProject.productSource} />
                        </div>
                        <h3 className="mt-0.5 text-base font-bold text-[#3b332b]">{spec.title}</h3>
                        <p className="text-xs text-[#6e6357]">{spec.personalitySummary}</p>
                      </div>
                      {draft && (
                        <div className="text-right text-xs">
                          <span className="rounded-lg bg-[#efe6d5] px-2.5 py-1 font-bold text-[#3b332b]">
                            v{draft.version} · {draft.status} · {draft.postCount} Post · {draft.wordCount} Kata
                          </span>
                        </div>
                      )}
                    </div>

                    {!draft ? (
                      <div className="rounded-xl border border-dashed border-[#d8cbb4] bg-[#fcf7ed] p-5 text-xs text-[#6e6357]">
                        Writer ini belum menghasilkan draf. Pastikan Content Brief sudah dibuat, lalu klik tombol penulisan paralel di atas.
                      </div>
                    ) : draft.status === 'Failed' ? (
                      <div className="rounded-xl border border-[#e3b5aa] bg-[#f9e1db] p-4 text-xs text-[#8f301d]">
                        <strong>Penulisan gagal:</strong> {draft.errorMessage ?? 'Provider error / quota exhausted.'} Draf Writer lain yang sukses tetap terjaga aman.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="rounded-xl bg-[#fcf7ed] p-3 text-xs">
                          <div><strong>Hook:</strong> {draft.hookLine}</div>
                          <div className="mt-1"><strong>Struktur:</strong> {draft.narrativeStructureLabel}</div>
                          <div className="mt-1"><strong>Argumen Inti:</strong> {draft.coreArgument}</div>
                        </div>

                        <div className="space-y-2.5">
                          {draft.threadPosts.map((post) => (
                            <div
                              key={post.order}
                              className="rounded-xl border border-[#e6dcc8] bg-white p-3.5 text-xs leading-relaxed text-[#3b332b]"
                            >
                              <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-[#5c8d6d]">
                                <span>Post {post.order}/{draft.threadPosts.length}</span>
                                <span className="uppercase">{post.postRole}</span>
                              </div>
                              <p>{post.text}</p>
                            </div>
                          ))}
                        </div>

                        {revHistory.length > 0 && (
                          <div className="rounded-xl border border-[#ebe2d1] bg-[#fcf7ed] p-3 text-xs">
                            <div className="font-bold text-[#3b332b]">Riwayat Revisi ({revHistory.length})</div>
                            {revHistory.map((rev) => (
                              <div key={rev.id} className="mt-1.5 text-[#5c5146]">
                                v{rev.versionBefore} → v{rev.versionAfter}: {rev.revisionInstructions}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* ==================== TAB 5: DRAFT COMPARISON ==================== */}
          {activeTab === 'comparison' && activeProject && (
            <div className="space-y-4">
              {projectDrafts.length === 0 ? (
                <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-6 text-xs text-[#6e6357]">
                  Belum ada draf yang siap dibandingkan. Jalankan 3 Writer secara paralel terlebih dahulu.
                </div>
              ) : (
                <>
                  {projectSimilarity && (
                    <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-[#3b332b]">
                              Analisis Perbandingan & Kemiripan Antar Draf
                            </h3>
                            <ProductSourceBadge source={activeProject.productSource} />
                          </div>
                          <p className="text-xs text-[#6e6357]">
                            Memeriksa tumpang tindih pada hook, struktur narasi, argumen inti, dan pendekatan kreatif.
                          </p>
                        </div>
                        <div className="text-right text-xs">
                          <span className="rounded-lg bg-[#e1f1e7] px-3 py-1 font-bold text-[#2f6b47]">
                            Skor Diversitas: {projectSimilarity.overallDiversityScore}/100 (Max Overlap {projectSimilarity.highestOverlapPercent}%)
                          </span>
                        </div>
                      </div>

                      {projectSimilarity.warnings.length > 0 && (
                        <div className="mt-2.5 rounded-xl bg-[#faecd8] p-3 text-xs text-[#9b5b13]">
                          {projectSimilarity.warnings.map((w) => (
                            <div key={w}>• {w}</div>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                        {projectSimilarity.pairs.map((pair) => (
                          <div
                            key={`${pair.draftAId}_${pair.draftBId}`}
                            className="rounded-xl border border-[#e6dcc8] bg-[#fcf7ed] p-3 text-xs"
                          >
                            <div className="font-bold text-[#3b332b]">
                              {pair.writerAName} vs {pair.writerBName}
                            </div>
                            <div className="mt-1.5 space-y-0.5 text-[11px] text-[#5c5146]">
                              <div>Hook Similarity: {pair.hookSimilarity}%</div>
                              <div>Structure Similarity: {pair.structureSimilarity}%</div>
                              <div>Core Argument Similarity: {pair.coreArgumentSimilarity}%</div>
                              <div>Creative Approach Similarity: {pair.creativeApproachSimilarity}%</div>
                            </div>
                            <div className="mt-2 font-bold text-[#3b332b]">
                              Overall: {pair.overallSimilarity}% ({pair.riskLevel} Risk)
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 3-Column Side-by-Side Comparison */}
                  <div className="grid gap-3 lg:grid-cols-3">
                    {projectDrafts.map((draft) => {
                      const rev = projectReviews.find((r) => r.id === draft.latestReviewId);
                      return (
                        <div
                          key={draft.id}
                          className="flex flex-col rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4"
                        >
                          <div className="border-b border-[#ebe2d1] pb-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#3b332b]">{draft.personaTitle}</span>
                              {rev && (
                                <span className="rounded-md bg-[#e1f1e7] px-2 py-0.5 text-[11px] font-bold text-[#2f6b47]">
                                  {rev.overallScore}/100 ({rev.decision})
                                </span>
                              )}
                            </div>
                            <div className="mt-1 text-[11px] text-[#6e6357]">
                              {draft.writerName} · v{draft.version} · {draft.postCount} Post
                            </div>
                          </div>

                          <div className="mt-2.5 space-y-2 text-xs text-[#5c5146]">
                            <div>
                              <strong className="text-[#3b332b]">Hook:</strong> {draft.hookLine}
                            </div>
                            <div>
                              <strong className="text-[#3b332b]">Struktur:</strong> {draft.narrativeStructureLabel}
                            </div>
                            <div>
                              <strong className="text-[#3b332b]">Argumen Inti:</strong> {draft.coreArgument}
                            </div>
                            <div>
                              <strong className="text-[#3b332b]">Pendekatan:</strong> {draft.creativeApproach}
                            </div>
                          </div>

                          <div className="mt-3 flex-1 space-y-1.5 border-t border-[#ebe2d1] pt-2.5 text-[11px] text-[#3b332b]">
                            {draft.threadPosts.map((p) => (
                              <div key={p.order} className="rounded-lg bg-[#fcf7ed] p-2">
                                <span className="font-bold text-[#5c8d6d]">#{p.order}: </span>
                                {p.text}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ==================== TAB 6: QUALITY REVIEW ==================== */}
          {activeTab === 'quality' && activeProject && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#3b332b]">
                      Quality Review 10-Kategori (Content Manager)
                    </h3>
                    <p className="text-xs text-[#6e6357]">
                      Menilai Product Accuracy, Factual Accuracy, Source Quality, Hook Strength, aff_1 Compliance, Thread Flow, Storytelling, Natural Integration, Engagement, & Originality.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const res = onSubmitToDirector(activeProject.id, directorSubmitNotes || undefined);
                      showResultFeedback(res);
                      if (res.ok) onChangeTab('approval');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#3b332b] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#52473c] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Ajukan ke Central Director</span>
                  </button>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={managerAuditNotes}
                    onChange={(e) => setManagerAuditNotes(e.target.value)}
                    placeholder="Catatan audit Manager (opsional)"
                    className="rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                  />
                  <input
                    type="text"
                    value={directorSubmitNotes}
                    onChange={(e) => setDirectorSubmitNotes(e.target.value)}
                    placeholder="Ringkasan pengajuan untuk Central Director"
                    className="rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                  />
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                {projectDrafts.map((draft) => {
                  const latestRev = projectReviews.find((r) => r.id === draft.latestReviewId);
                  return (
                    <div
                      key={draft.id}
                      className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-[#3b332b]">{draft.writerName}</div>
                          <div className="text-[11px] text-[#6e6357]">{draft.personaTitle} · v{draft.version}</div>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy || draft.status === 'Failed'}
                          onClick={() => {
                            const res = onReviewDraft({
                              projectId: activeProject.id,
                              draftId: draft.id,
                              manualNotes: managerAuditNotes || undefined,
                            });
                            showResultFeedback(res);
                          }}
                          className="rounded-xl bg-[#5c8d6d] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50"
                        >
                          Audit Draf
                        </button>
                      </div>

                      {latestRev ? (
                        <div className="space-y-2.5 text-xs">
                          <div className="flex items-center justify-between rounded-xl bg-[#fcf7ed] px-3 py-2">
                            <span className="font-bold text-[#3b332b]">Skor Total</span>
                            <span className="font-bold text-[#2f6b47]">
                              {latestRev.overallScore}/100 · {latestRev.decision}
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {latestRev.criteriaScores.map((crit) => (
                              <div key={crit.key}>
                                <div className="flex justify-between text-[11px] text-[#5c5146]">
                                  <span>{crit.label}</span>
                                  <span className="font-bold tabular-nums">{crit.score}</span>
                                </div>
                                <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-[#ebe3d3]">
                                  <div
                                    className="h-full rounded-full bg-[#5c8d6d]"
                                    style={{ width: `${crit.score}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                          {latestRev.claimsToVerify.length > 0 && (
                            <div className="rounded-lg bg-[#faecd8] p-2 text-[11px] text-[#9b5b13]">
                              <strong>Klaim perlu dicek:</strong> {latestRev.claimsToVerify.join(' ')}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-[#6e6357]">Belum diaudit oleh Content Manager.</div>
                      )}

                      {/* Targeted Revision Trigger */}
                      <div className="border-t border-[#ebe2d1] pt-2.5">
                        <div className="text-[11px] font-bold text-[#3b332b]">Revisi Terarah Writer Ini</div>
                        <textarea
                          rows={2}
                          value={revisionDraftId === draft.id ? revisionText : ''}
                          onChange={(e) => {
                            setRevisionDraftId(draft.id);
                            setRevisionText(e.target.value);
                          }}
                          placeholder="Instruksi perbaikan spesifik (misal: pertajam hook post 1 tanpa menyentuh draf lain)..."
                          className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] p-2 text-[11px] text-[#3b332b]"
                        />
                        <button
                          type="button"
                          disabled={isBusy || (revisionDraftId !== draft.id || !revisionText.trim())}
                          onClick={() => {
                            void onRequestWriterRevision({
                              projectId: activeProject.id,
                              draftId: draft.id,
                              revisionInstructions: revisionText,
                            }).then((res) => {
                              showResultFeedback(res);
                              if (res.ok) setRevisionText('');
                            });
                          }}
                          className="mt-1.5 w-full rounded-xl border border-[#c87653] bg-[#faf4e8] px-3 py-1.5 text-[11px] font-semibold text-[#9e3f28] hover:bg-[#f9e1db] disabled:opacity-45"
                        >
                          Minta Revisi Terarah
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== TAB 7: OWNER APPROVAL ==================== */}
          {activeTab === 'approval' && activeProject && (
            <div className="space-y-4">
              {/* Step A: Central Director Oversight Panel */}
              <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
                <h3 className="text-sm font-bold text-[#3b332b]">
                  1. Pengawasan Central Director (Sebelum Owner Approval)
                </h3>
                <p className="text-xs text-[#6e6357]">
                  Central Director (Eteng Wowi) memeriksa paket draf dari Content Manager sebelum diteruskan ke Owner.
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={directorReviewNotes}
                    onChange={(e) => setDirectorReviewNotes(e.target.value)}
                    placeholder="Catatan evaluasi Central Director..."
                    className="flex-1 min-w-[220px] rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] px-3 py-2 text-xs text-[#3b332b]"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const res = onDirectorReviewToOwner(
                        activeProject.id,
                        true,
                        directorReviewNotes || 'Layak ditinjau Owner.',
                      );
                      showResultFeedback(res);
                    }}
                    className="rounded-xl bg-[#3b332b] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#52473c] disabled:opacity-50"
                  >
                    Teruskan ke Owner Approval
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const res = onDirectorReviewToOwner(
                        activeProject.id,
                        false,
                        directorReviewNotes || 'Kembalikan ke Manager untuk penyempurnaan.',
                      );
                      showResultFeedback(res);
                    }}
                    className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs font-semibold text-[#9e3f28] hover:bg-[#f9e1db]"
                  >
                    Kembalikan untuk Revisi
                  </button>
                </div>
              </div>

              {/* Step B: Mandatory Owner Approval Gate */}
              <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#3b332b]">
                      2. Gate Persetujuan Akhir Owner (Wajib)
                    </h3>
                    <p className="text-xs text-[#6e6357]">
                      Hanya Owner ({orgState.owner.name}) yang dapat memilih draf terbaik, meminta revisi, atau menolak seluruh draf. Publikasi tetap manual.
                    </p>
                  </div>
                  {actor.tier !== 'owner' && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#f9e1db] px-2.5 py-1 text-xs font-semibold text-[#9e3f28]">
                      <Lock className="h-3.5 w-3.5" />
                      Aktif sebagai {actor.name} — ganti Acting as ke Owner untuk memberi keputusan
                    </span>
                  )}
                </div>

                {/* Draft Choice Radio List */}
                <div className="grid gap-3 md:grid-cols-3">
                  {projectDrafts
                    .filter((d) => d.status !== 'Failed' && d.threadPosts.length >= 5)
                    .map((draft) => {
                      const chosen =
                        (ownerSelectedDraftId || activeProject.selectedDraftId) === draft.id;
                      const rev = projectReviews.find((r) => r.id === draft.latestReviewId);
                      return (
                        <button
                          key={draft.id}
                          type="button"
                          onClick={() => setOwnerSelectedDraftId(draft.id)}
                          className={`rounded-xl border p-3.5 text-left transition-colors ${
                            chosen
                              ? 'border-[#5c8d6d] bg-[#e9f5ed]'
                              : 'border-[#e6dcc8] bg-[#fcf7ed] hover:bg-[#fffcf5]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-[#3b332b]">{draft.writerName}</span>
                            {chosen && <CheckCircle2 className="h-4 w-4 text-[#2f6b47]" />}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#5c8d6d]">
                            Skor Kualitas: {rev ? `${rev.overallScore}/100 (${rev.decision})` : 'Belum direview'}
                          </div>
                          <p className="mt-2 line-clamp-3 text-xs text-[#5c5146]">{draft.hookLine}</p>
                        </button>
                      );
                    })}
                </div>

                <textarea
                  rows={2}
                  value={ownerNotes}
                  onChange={(e) => setOwnerNotes(e.target.value)}
                  placeholder="Catatan keputusan Owner..."
                  className="w-full rounded-xl border border-[#dfd4c0] bg-[#fcf7ed] p-3 text-xs text-[#3b332b]"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const chosenId = ownerSelectedDraftId || activeProject.selectedDraftId || projectDrafts[0]?.id;
                      const res = onOwnerDecision({
                        projectId: activeProject.id,
                        decision: 'Approved',
                        selectedDraftId: chosenId,
                        notes: ownerNotes,
                      });
                      showResultFeedback(res);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Setujui Draf Terpilih (Approved)</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const res = onOwnerDecision({
                        projectId: activeProject.id,
                        decision: 'Revision Requested',
                        notes: ownerNotes || 'Owner meminta revisi tambahan.',
                      });
                      showResultFeedback(res);
                    }}
                    className="rounded-xl border border-[#d99b26] bg-[#faecd8] px-4 py-2 text-xs font-semibold text-[#8a5211] hover:bg-[#f5dfbe]"
                  >
                    Minta Revisi (Revision Requested)
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const res = onOwnerDecision({
                        projectId: activeProject.id,
                        decision: 'Rejected',
                        notes: ownerNotes || 'Ditolak oleh Owner.',
                      });
                      showResultFeedback(res);
                    }}
                    className="rounded-xl border border-[#e3b5aa] bg-[#f9e1db] px-4 py-2 text-xs font-semibold text-[#8f301d] hover:bg-[#f2cbc2]"
                  >
                    Tolak Semua (Rejected)
                  </button>

                  <div className="flex-1" />

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const res = onMarkReadyManualPublish(activeProject.id);
                      showResultFeedback(res);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#3b332b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#52473c]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Tandai Ready for Manual Publishing</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== TAB 8: CONTENT HISTORY ==================== */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
                <div>
                  <h3 className="text-sm font-bold text-[#3b332b]">
                    Arsip Proyek & Naskah Siap Publikasi Manual
                  </h3>
                  <p className="text-xs text-[#6e6357]">
                    Semua status, revisi, dan keputusan Owner tersimpan di IndexedDB v5 & localStorage. Zero auto-publish.
                  </p>
                </div>
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#8f301d] hover:bg-[#f9e1db]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reset Content Storage</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#8f301d]">Konfirmasi reset?</span>
                    <button
                      type="button"
                      onClick={() => {
                        onResetContentState();
                        setConfirmReset(false);
                      }}
                      className="rounded-lg bg-[#9e3f28] px-2.5 py-1 font-semibold text-white"
                    >
                      Ya, Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="rounded-lg border border-[#dfd4c0] px-2.5 py-1 font-semibold"
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>

              {filteredProjects.map((proj) => {
                const chosenDraft: ContentDraft | undefined = contentState.drafts.find(
                  (d) => d.id === proj.selectedDraftId,
                );
                return (
                  <div
                    key={proj.id}
                    className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[#3b332b]">{proj.productName}</span>
                        <ProductSourceBadge source={proj.productSource} />
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            STATUS_BADGE_CLASS[proj.status] ?? 'bg-[#efe6d5]'
                          }`}
                        >
                          {proj.status}
                        </span>
                      </div>
                      {chosenDraft && (
                        <button
                          type="button"
                          onClick={() => handleCopyText(proj.id, chosenDraft.rawText)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#efe6d5]"
                        >
                          <ClipboardCopy className="h-3.5 w-3.5" />
                          <span>{copiedId === proj.id ? 'Tersalin!' : 'Salin Naskah Manual'}</span>
                        </button>
                      )}
                    </div>
                    <div className="text-xs text-[#6e6357]">
                      Owner Decision: <strong>{proj.ownerDecision ?? 'Pending'}</strong>
                      {chosenDraft ? ` · Draf Terpilih: ${chosenDraft.writerName} (v${chosenDraft.version})` : ''}
                      {proj.readyForManualPublish ? ' · Publikasi Manual Dibuka (Tidak Auto-Publish)' : ''}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {!activeProject &&
            activeTab !== 'dashboard' &&
            activeTab !== 'history' &&
            activeTab !== 'projects' && (
              <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-6 text-center text-xs text-[#6e6357]">
                Pilih atau mulai sebuah Proyek Konten di tab <strong>Content Dashboard</strong> terlebih dahulu.
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
