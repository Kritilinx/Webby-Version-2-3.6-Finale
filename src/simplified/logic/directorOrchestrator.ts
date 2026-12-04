import { AiProvider } from '../../ai/providers/aiProvider';
import { AiSystemState } from '../../ai/types';
import { WRITER_PERSONA_SPECS } from '../../content/data/writerPersonas';
import {
  assignBriefToThreeWriters,
  createProjectBriefByManager,
  decideContentOwnerApproval,
  directorReviewProjectToOwner,
  executeTargetedWriterRevision,
  executeWritersParallel,
  findContentHierarchyActors,
  markDraftReadyForManualPublishing,
  reviewDraftByManager,
  startContentProjectFromApprovedProduct,
  submitProjectToCentralDirector,
} from '../../content/logic/contentWorkflowBridge';
import { ContentDraft, ContentProject, ContentQualityReview } from '../../content/types';
import { OrganizationState } from '../../organization/types';
import { PublicShopeeInspectResponse } from '../../research/logic/productDiscovery';
import { getActiveScoringConfig } from '../../research/logic/productScoring';
import {
  computeTargetShortfallExplanation,
  decideProductApprovalOwnerOnly,
  directorSubmitRecommendationsToOwner,
  findResearchHierarchyActors,
  managerReviewAndForwardToDirector,
  runBoundedResearchBatch,
  startResearchSessionChain,
  submitResearchToManager,
} from '../../research/logic/researchWorkflowBridge';
import { ProductCandidate, ProductResearchDossier } from '../../research/types';
import { canGrantOwnerApproval, resolveActorIdentity } from '../../workflow/logic/permissions';
import { SIMPLIFIED_WORKFLOW_ENABLED } from '../featureFlag';
import {
  SimplifiedNotification,
  SimplifiedOwnerDecisionRecord,
  SimplifiedProductDataStatus,
  SimplifiedResearchMode,
  SimplifiedResearchRecommendationItem,
  SimplifiedResearchReport,
  SimplifiedTaskRecord,
  SimplifiedWorkflowState,
  SimplifiedWriterReportEntry,
  SimplifiedWritingReport,
} from '../types';
import {
  AutoDiscoveryCandidateSeed,
  inspectAndBuildManualCandidate,
  runSimplifiedAutoDiscovery,
  validateManualShopeeUrlStrict,
} from './simplifiedDiscovery';

const inFlightSimplifiedTaskIds = new Set<string>();
let creatingTaskLock = false;
let idSequence = 0;

function makeId(prefix: string): string {
  idSequence += 1;
  return `${prefix}_${Date.now().toString(36)}_${idSequence.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface SimplifiedOrchestratorResult {
  ok: boolean;
  simplifiedState: SimplifiedWorkflowState;
  aiState: AiSystemState;
  task?: SimplifiedTaskRecord;
  researchReport?: SimplifiedResearchReport;
  writingReport?: SimplifiedWritingReport;
  message: string;
  error?: string;
}

export function isSimplifiedTaskExecuting(simplifiedTaskId: string): boolean {
  return inFlightSimplifiedTaskIds.has(simplifiedTaskId);
}

/**
 * Ensures a Simplified task cannot execute concurrently or overlap into Legacy Workflow.
 */
export function assertSimplifiedExclusiveExecution(
  simplifiedState: SimplifiedWorkflowState,
  legacyWorkflowTaskIds: string[],
  simplifiedTaskId?: string,
): { ok: boolean; reason?: string } {
  if (!SIMPLIFIED_WORKFLOW_ENABLED || !simplifiedState.featureFlagEnabled) {
    return { ok: false, reason: 'Simplified Workflow sedang dinonaktifkan oleh feature flag.' };
  }
  if (simplifiedTaskId && inFlightSimplifiedTaskIds.has(simplifiedTaskId)) {
    return {
      ok: false,
      reason: 'Tugas Simplified ini sedang berjalan; eksekusi ganda diblokir.',
    };
  }
  const legacySet = new Set(legacyWorkflowTaskIds);
  const overlap = simplifiedState.tasks.find((t) => legacySet.has(t.simplifiedTaskId));
  if (overlap) {
    return {
      ok: false,
      reason: `Task ${overlap.simplifiedTaskId} terdeteksi ganda antar workflow.`,
    };
  }
  return { ok: true };
}

function formatPriceLabel(candidate: ProductCandidate): string {
  if (candidate.priceRangeLabel.value && candidate.priceRangeLabel.provenance !== 'unknown') {
    return candidate.priceRangeLabel.value;
  }
  if (typeof candidate.priceIdr.value === 'number' && candidate.priceIdr.provenance !== 'unknown') {
    return `Rp${candidate.priceIdr.value.toLocaleString('id-ID')}`;
  }
  return 'Tidak Tersedia';
}

function formatCommissionLabel(candidate: ProductCandidate): string {
  const rateOk =
    typeof candidate.commissionRatePercent.value === 'number' &&
    candidate.commissionRatePercent.provenance !== 'unknown';
  const estOk =
    typeof candidate.estimatedCommissionIdr.value === 'number' &&
    candidate.estimatedCommissionIdr.provenance !== 'unknown';
  if (!rateOk && !estOk) return 'Tidak Tersedia';
  if (rateOk && estOk) {
    return `${candidate.commissionRatePercent.value}% (est. Rp${candidate.estimatedCommissionIdr.value!.toLocaleString('id-ID')})`;
  }
  if (rateOk) return `${candidate.commissionRatePercent.value}%`;
  return `Rp${candidate.estimatedCommissionIdr.value!.toLocaleString('id-ID')}`;
}

function formatSalesVolumeLabel(candidate: ProductCandidate): string {
  if (
    typeof candidate.salesVolumeMonthly.value === 'number' &&
    candidate.salesVolumeMonthly.provenance !== 'unknown'
  ) {
    return `${candidate.salesVolumeMonthly.value.toLocaleString('id-ID')} terjual/bln`;
  }
  return 'Tidak Tersedia';
}

function formatRatingLabel(candidate: ProductCandidate): string {
  const ratingOk =
    typeof candidate.rating.value === 'number' && candidate.rating.provenance !== 'unknown';
  if (!ratingOk) return 'Tidak Tersedia';
  return `${candidate.rating.value}/5`;
}

function formatReviewCountLabel(candidate: ProductCandidate): string {
  const revOk =
    typeof candidate.reviewCount.value === 'number' && candidate.reviewCount.provenance !== 'unknown';
  if (!revOk) return 'Tidak Tersedia';
  return `${candidate.reviewCount.value!.toLocaleString('id-ID')} ulasan`;
}

function resolveProductDataStatus(
  candidate: ProductCandidate,
  isMockSimulated: boolean,
): SimplifiedProductDataStatus {
  if (isMockSimulated) return 'Simulated / Mock';
  const tracked = [
    candidate.priceIdr.provenance,
    candidate.commissionRatePercent.provenance,
    candidate.salesVolumeMonthly.provenance,
    candidate.rating.provenance,
    candidate.sellerName.provenance,
  ];
  const verifiedCount = tracked.filter(
    (p) => p === 'verified_fact' || p === 'public_source',
  ).length;
  const userCount = tracked.filter((p) => p === 'user_provided').length;
  const unknownCount = tracked.filter((p) => p === 'unknown').length;

  if (verifiedCount >= 3) return 'Verified';
  if (unknownCount === tracked.length) {
    return candidate.productUrl ? 'User Provided' : 'Unknown / Tidak Tersedia';
  }
  if (userCount > 0 && unknownCount > 0) return 'Partially Available';
  if (userCount > 0) return 'User Provided';
  return 'Partially Available';
}

function collectMissingDataFields(candidate: ProductCandidate): string[] {
  const missing: string[] = [];
  if (
    candidate.priceIdr.provenance === 'unknown' &&
    candidate.priceRangeLabel.provenance === 'unknown'
  ) {
    missing.push('Harga');
  }
  if (
    candidate.commissionRatePercent.provenance === 'unknown' &&
    candidate.estimatedCommissionIdr.provenance === 'unknown'
  ) {
    missing.push('Komisi Affiliate');
  }
  if (candidate.salesVolumeMonthly.provenance === 'unknown') {
    missing.push('Volume Penjualan');
  }
  if (candidate.rating.provenance === 'unknown') {
    missing.push('Rating Produk');
  }
  if (candidate.reviewCount.provenance === 'unknown') {
    missing.push('Jumlah Ulasan');
  }
  if (candidate.sellerName.provenance === 'unknown') {
    missing.push('Nama Toko');
  }
  if (!candidate.category || candidate.category.toLowerCase().includes('tidak tersedia')) {
    missing.push('Kategori Produk');
  }
  return missing;
}

function buildResearchRecommendationItem(params: {
  candidate: ProductCandidate;
  dossier: ProductResearchDossier | undefined;
  isMockSimulated: boolean;
  researchMode: SimplifiedResearchMode;
  usedAi: boolean;
  titleSourceLabel?: string;
  publicLimitationNote?: string | null;
}): SimplifiedResearchRecommendationItem {
  const {
    candidate,
    dossier,
    isMockSimulated,
    researchMode,
    usedAi,
    titleSourceLabel,
    publicLimitationNote,
  } = params;

  const shopeeUrl =
    candidate.productUrl && candidate.productUrl.trim() ? candidate.productUrl : 'Tidak Tersedia';

  const reasonParts: string[] = [];
  if (candidate.scoreResult?.recommendationReason) {
    reasonParts.push(candidate.scoreResult.recommendationReason);
  }
  if (dossier?.conclusionAndRecommendation) {
    reasonParts.push(dossier.conclusionAndRecommendation);
  }
  const reasonText =
    reasonParts.filter(Boolean).join(' ').trim() ||
    'Memenuhi kriteria kelayakan dasar riset Shopee Affiliate dengan data terverifikasi yang tersedia.';

  const analysisParts: string[] = [];
  if (dossier?.consumerProblemsSolved?.[0]?.statement) {
    analysisParts.push(`Masalah/Solusi: ${dossier.consumerProblemsSolved[0].statement}`);
  }
  if (dossier?.keyBenefits?.[0]?.statement) {
    analysisParts.push(`Manfaat: ${dossier.keyBenefits[0].statement}`);
  }
  const angleIdeas = [
    dossier?.contentAngles?.education,
    dossier?.contentAngles?.curiosityHook,
  ].filter(Boolean);
  if (angleIdeas.length > 0) {
    analysisParts.push(`Angle Konten: ${angleIdeas.join('; ')}`);
  }
  if (dossier?.risks?.[0]?.risk) {
    analysisParts.push(`Risiko/Catatan: ${dossier.risks[0].risk}`);
  }

  const missingDataFields = collectMissingDataFields(candidate);
  const metricsProvenance =
    missingDataFields.length >= 5
      ? 'Unknown / Tidak Tersedia'
      : isMockSimulated
        ? 'Simulated / Mock'
        : candidate.priceIdr.provenance === 'public_source'
          ? 'Public Source'
          : 'Owner Provided';

  return {
    productId: candidate.id,
    productName: candidate.name || 'Tidak Tersedia',
    category: candidate.category || 'Tidak Tersedia',
    shopeeUrl,
    priceLabel: formatPriceLabel(candidate),
    commissionLabel: formatCommissionLabel(candidate),
    salesVolumeLabel: formatSalesVolumeLabel(candidate),
    ratingLabel: formatRatingLabel(candidate),
    reviewCountLabel: formatReviewCountLabel(candidate),
    recommendationReason: reasonText,
    productAnalysisSummary:
      analysisParts.join(' · ') ||
      'Analisis kualitatif disusun berdasarkan konteks produk dan kesesuaian edukasi aff_1 tanpa mengarang metrik penjualan.',
    dataStatus: resolveProductDataStatus(candidate, isMockSimulated),
    scoreLabel: `${candidate.scoreResult.totalScore}/100 (${candidate.scoreResult.confidenceLevel})`,
    suitabilityScore: candidate.scoreResult.totalScore,
    totalScore: candidate.scoreResult.totalScore,
    confidenceLevel: candidate.scoreResult.confidenceLevel,
    dataCompleteness: candidate.scoreResult.dataCompleteness,
    provenanceBreakdown: {
      urlSource:
        researchMode === 'manual'
          ? 'Owner Provided'
          : isMockSimulated
            ? 'Simulated / Mock'
            : 'Public / Pipeline Source',
      titleSource:
        titleSourceLabel ??
        (researchMode === 'manual'
          ? 'Owner Provided'
          : isMockSimulated
            ? 'Simulated / Mock'
            : 'Public Source'),
      metricsSource: metricsProvenance,
      analysisSource: isMockSimulated
        ? 'MOCK / SIMULATED (AI Inference)'
        : usedAi
          ? 'AI Inference (Gemini Free Bridge)'
          : 'AI Inference / Deterministic Score',
    },
    missingDataFields,
    publicLimitationNote: publicLimitationNote ?? null,
  };
}

function buildWriterReportEntry(params: {
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  draft: ContentDraft | undefined;
  review: ContentQualityReview | undefined;
  productUrlFallback: string;
  providerMode: 'gemini_free' | 'mock_local' | 'deterministic';
  now: number;
}): SimplifiedWriterReportEntry {
  const { writerId, draft, review, productUrlFallback, providerMode, now } = params;
  const spec = WRITER_PERSONA_SPECS.find((s) => s.employeeId === writerId);
  const writerName = spec?.displayName ?? writerId;
  const personaTitle = spec?.title ?? writerId;
  const personaAngle = spec?.angleFocus ?? '';

  if (!draft) {
    return {
      writerId,
      writerName,
      personaTitle,
      personaAngle,
      draftId: null,
      status: 'Gagal',
      title: 'Draf belum tersedia',
      threadsPosts: [],
      shopeeUrlUsed: productUrlFallback || 'Tidak Tersedia',
      qaScore: null,
      qaDecision: 'Belum Direview',
      qaSummary: 'Belum ada hasil tulisan yang berhasil dihasilkan.',
      modelUsed: spec?.modelId ?? 'gemini-3.1-flash-lite',
      providerMode,
      isMockSimulated: providerMode === 'mock_local',
      errorMessage: 'Draf belum dibuat atau gagal diproses.',
      updatedAt: now,
    };
  }

  let status: SimplifiedWriterReportEntry['status'] = 'Selesai';
  if (draft.status === 'Failed') status = 'Gagal';
  else if (draft.status === 'Selected by Owner') status = 'Disetujui Owner';
  else if (draft.status === 'Rejected') status = 'Ditolak';
  else if (draft.status === 'Revision Required') status = 'Perlu Revisi';

  const firstPost = (draft.threadPosts[0]?.text ?? '').trim();
  const derivedTitle = firstPost
    ? firstPost.length > 96
      ? `${firstPost.slice(0, 93)}...`
      : firstPost
    : `${writerName} — Threads aff_1`;

  const draftTexts = draft.threadPosts.map((p) => p.text);
  const draftLooksMock =
    providerMode === 'mock_local' ||
    draft.rawText.includes('MOCK / SIMULATED') ||
    draftTexts.some((t) => t.includes('MOCK / SIMULATED'));

  return {
    writerId,
    writerName,
    personaTitle,
    personaAngle,
    draftId: draft.id,
    status,
    title: derivedTitle,
    threadsPosts: draftTexts,
    shopeeUrlUsed: productUrlFallback || 'Tidak Tersedia',
    qaScore: review ? review.overallScore : null,
    qaDecision: review ? review.decision : 'Menunggu Review',
    qaSummary:
      review?.managerNotes ||
      (draft.status === 'Failed'
        ? draft.errorMessage || 'Penulisan gagal dijalankan.'
        : 'Draf selesai dan siap diperiksa Owner.'),
    modelUsed: draft.modelId,
    providerMode: draftLooksMock ? 'mock_local' : providerMode,
    isMockSimulated: draftLooksMock,
    errorMessage: draft.errorMessage ?? null,
    updatedAt: draft.updatedAt || now,
  };
}

function buildWritingReportFromProject(params: {
  simplifiedTaskId: string;
  researchMode: SimplifiedResearchMode;
  project: ContentProject;
  candidate: ProductCandidate | undefined;
  drafts: ContentDraft[];
  reviews: ContentQualityReview[];
  contentManagerId: string;
  contentManagerName: string;
  directorId: string;
  directorName: string;
  providerMode: 'gemini_free' | 'mock_local' | 'deterministic';
  existingReportId?: string;
  existingCreatedAt?: number;
  now?: number;
}): SimplifiedWritingReport {
  const {
    simplifiedTaskId,
    researchMode,
    project,
    candidate,
    drafts,
    reviews,
    contentManagerId,
    contentManagerName,
    directorId,
    directorName,
    providerMode,
    existingReportId,
    existingCreatedAt,
  } = params;
  const now = params.now ?? Date.now();
  const productUrlFallback =
    candidate?.productUrl && candidate.productUrl.trim() ? candidate.productUrl : 'Tidak Tersedia';

  const writerEntries = (['writer_1', 'writer_2', 'writer_3'] as const).map((wid) => {
    const draft = drafts.find((d) => d.projectId === project.id && d.writerId === wid);
    const review = draft?.latestReviewId
      ? reviews.find((r) => r.id === draft.latestReviewId)
      : undefined;
    return buildWriterReportEntry({
      writerId: wid,
      draft,
      review,
      productUrlFallback,
      providerMode,
      now,
    });
  });

  const failedCount = writerEntries.filter((w) => w.status === 'Gagal').length;
  const approvedCount = writerEntries.filter((w) => w.status === 'Disetujui Owner').length;
  const rejectedCount = writerEntries.filter((w) => w.status === 'Ditolak').length;
  const revisionCount = writerEntries.filter((w) => w.status === 'Perlu Revisi').length;

  let overallStatus: SimplifiedWritingReport['overallStatus'] = 'Siap Diperiksa';
  if (approvedCount > 0 || project.ownerDecision === 'Approved') {
    overallStatus = 'Disetujui Owner';
  } else if (rejectedCount === writerEntries.length || project.ownerDecision === 'Rejected') {
    overallStatus = 'Ditolak';
  } else if (failedCount > 0) {
    overallStatus = 'Sebagian Gagal';
  } else if (revisionCount > 0) {
    overallStatus = 'Perlu Revisi';
  }

  return {
    id: existingReportId ?? makeId('swrep'),
    simplifiedTaskId,
    researchMode,
    projectId: project.id,
    productId: project.productId,
    productName: project.productName,
    completedAt: now,
    contentManagerId,
    contentManagerName,
    directorId,
    directorName,
    overallStatus,
    approvedDraftId: project.selectedDraftId ?? null,
    readyForManualPublish: Boolean(project.readyForManualPublish),
    autoPublishBlocked: true,
    writerEntries,
    createdAt: existingCreatedAt ?? now,
    updatedAt: now,
  };
}

/**
 * Step 1-4 (Simplified Workflow Refinement):
 * Supports BOTH:
 * - researchMode: 'auto' -> fresh unique session + dynamic discovery (no 2-product static fallback!)
 * - researchMode: 'manual' -> strict Shopee URL validation + lawful public inspection + provenance separation
 */
export async function createSimplifiedAffiliateTask(params: {
  simplifiedState: SimplifiedWorkflowState;
  orgState: OrganizationState;
  aiState: AiSystemState;
  actorId: string;
  provider: AiProvider;
  researchMode?: SimplifiedResearchMode;
  manualUrl?: string;
  manualHintName?: string;
  manualHintCategory?: string;
  inspectUrlFn?: (url: string) => Promise<PublicShopeeInspectResponse>;
  discoveryBatch?: AutoDiscoveryCandidateSeed[];
  allowSimulatedFallback?: boolean;
  excludePriorTaskProducts?: boolean;
  targetOverrides?: {
    discoveryTarget?: number;
    deepAnalysisTarget?: number;
    recommendationTarget?: number;
    maxCandidates?: number;
  };
  useAi?: boolean;
  legacyWorkflowTaskIds?: string[];
  now?: number;
}): Promise<SimplifiedOrchestratorResult> {
  const {
    simplifiedState,
    orgState,
    aiState,
    actorId,
    provider,
    legacyWorkflowTaskIds = [],
  } = params;
  const researchMode: SimplifiedResearchMode = params.researchMode ?? 'auto';
  const now = params.now ?? Date.now();

  if (!SIMPLIFIED_WORKFLOW_ENABLED || !simplifiedState.featureFlagEnabled) {
    const error = 'Simplified Workflow sedang nonaktif.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  if (creatingTaskLock) {
    const error = 'Pembuatan tugas Affiliate Shopee sedang diproses. Mohon tunggu sebentar.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || actor.id !== orgState.owner.id) {
    const error = 'Hanya Owner yang dapat memulai New Task pada Simplified Workflow.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  const exclusivity = assertSimplifiedExclusiveExecution(simplifiedState, legacyWorkflowTaskIds);
  if (!exclusivity.ok) {
    return {
      ok: false,
      simplifiedState,
      aiState,
      message: exclusivity.reason ?? 'Eksekusi ganda diblokir.',
      error: exclusivity.reason,
    };
  }

  const scoringConfig = getActiveScoringConfig(simplifiedState.sandboxResearch.scoringConfigs);

  // Strict pre-validation & lawful public metadata inspection for Manual Mode BEFORE creating task/session
  let preInspectedManual:
    | Awaited<ReturnType<typeof inspectAndBuildManualCandidate>>
    | null = null;
  if (researchMode === 'manual') {
    const cleanUrl = (params.manualUrl ?? '').trim();
    const localUrlCheck = validateManualShopeeUrlStrict(cleanUrl);
    if (!localUrlCheck.valid) {
      return {
        ok: false,
        simplifiedState,
        aiState,
        message: localUrlCheck.error ?? 'URL Shopee tidak valid.',
        error: localUrlCheck.error ?? 'URL Shopee tidak valid.',
      };
    }
    preInspectedManual = await inspectAndBuildManualCandidate({
      sessionId: 'pending_manual_session',
      manualUrl: cleanUrl,
      actorId: actor.id,
      scoringConfig,
      inspectUrlFn: params.inspectUrlFn,
      manualHintName: params.manualHintName,
      manualHintCategory: params.manualHintCategory,
      now,
    });
    if (!preInspectedManual.ok) {
      return {
        ok: false,
        simplifiedState,
        aiState,
        message: preInspectedManual.error,
        error: preInspectedManual.error,
      };
    }
  }

  const researchActors = findResearchHierarchyActors(orgState);
  const contentActors = findContentHierarchyActors(orgState);
  const directorId = researchActors.directorId ?? 'elena';
  const directorName =
    orgState.employees.find((e) => e.id === directorId)?.name ?? 'Eteng Wowi';
  const researcherId = researchActors.productResearcherId ?? 'rina';
  const researcherName =
    orgState.employees.find((e) => e.id === researcherId)?.name ?? 'Rina Hartono';
  const contentManagerId = contentActors.contentManagerId ?? 'sora';

  const simplifiedTaskId = makeId('stask');
  creatingTaskLock = true;
  inFlightSimplifiedTaskIds.add(simplifiedTaskId);

  try {
    const taskCount = simplifiedState.tasks.length + 1;
    const taskTitle =
      researchMode === 'manual'
        ? `Affiliate Shopee Manual #${taskCount}`
        : `Affiliate Shopee Auto #${taskCount}`;

    const baseSettings = simplifiedState.sandboxResearch.settings;
    const effectiveSettings = {
      ...baseSettings,
      defaultDiscoveryTarget:
        params.targetOverrides?.discoveryTarget ?? baseSettings.defaultDiscoveryTarget,
      defaultDeepAnalysisTarget:
        params.targetOverrides?.deepAnalysisTarget ?? baseSettings.defaultDeepAnalysisTarget,
      defaultRecommendationTarget:
        params.targetOverrides?.recommendationTarget ?? baseSettings.defaultRecommendationTarget,
      defaultMaxCandidates:
        params.targetOverrides?.maxCandidates ?? baseSettings.defaultMaxCandidates,
    };

    const preparedResearch = {
      ...simplifiedState.sandboxResearch,
      settings: effectiveSettings,
    };

    // 1. Elena starts a brand-new unique Research Session chain -> Manager Arjun -> Researcher Rina
    const startRes = startResearchSessionChain({
      researchState: preparedResearch,
      workflowState: simplifiedState.sandboxWorkflow,
      orgState,
      actorId: directorId,
      title: taskTitle,
      brief:
        researchMode === 'manual'
          ? `Tugas Manual Shopee Affiliate dari Owner: inspeksi legal URL (${preInspectedManual?.ok ? preInspectedManual.data.urlCheck.canonicalUrl : ''}), pisahkan Verified Fact / Public Source / Owner Provided / AI Inference / Unknown, dan kirim laporan ke Whiteboard.`
          : 'Tugas Auto Shopee Affiliate dari Owner: jalankan Product Discovery & Research Engine Phase 3.4 untuk menemukan kandidat baru yang relevan, jujur terhadap ketersediaan data, dan kirim laporan ke Whiteboard.',
      attachCandidateIds: [],
    });

    if (!startRes.ok || !startRes.createdId) {
      const error = startRes.error ?? `${directorName} gagal memulai sesi riset produk.`;
      const failedTask: SimplifiedTaskRecord = {
        simplifiedTaskId,
        taskType: 'affiliate_shopee',
        researchMode,
        executionMode: 'simplified',
        title: taskTitle,
        directorId,
        directorName,
        researcherId,
        contentManagerId,
        currentStage: 'Failed / Paused',
        statusNote: error,
        errorDetail: error,
        sourceData: {
          mode: researchMode,
          originLabel: researchMode === 'manual' ? 'Owner Provided URL' : 'Auto Discovery',
          manualUrl: params.manualUrl ?? null,
        },
        relatedResearchSessionId: null,
        researchReportId: null,
        selectedProductId: null,
        relatedContentProjectId: null,
        writerDraftIds: [],
        reportIds: [],
        ownerDecisions: [],
        createdAt: now,
        updatedAt: now,
      };
      return {
        ok: false,
        simplifiedState: {
          ...simplifiedState,
          tasks: [failedTask, ...simplifiedState.tasks],
          lastSavedAt: now,
        },
        aiState,
        task: failedTask,
        message: error,
        error,
      };
    }

    const sessionId = startRes.createdId;
    let workingResearch = startRes.researchState;
    let workingWorkflow = startRes.workflowState;
    let workingAi = aiState;
    const shouldUseAi = params.useAi ?? provider.id === 'gemini_free';

    let sessionCandidateIds: string[] = [];
    let isMockMode = provider.id === 'mock_local';
    let discoveryNote = '';
    let publicInspectionAvailable: boolean | null = null;
    let publicLimitationNote: string | null = null;
    let titleSourceLabel: string | undefined;

    if (researchMode === 'manual' && preInspectedManual?.ok) {
      const { candidate, source, publicInspect, titleProvenanceLabel, urlCheck } =
        preInspectedManual.data;
      const attachedCand: ProductCandidate = {
        ...candidate,
        sessionId,
      };
      sessionCandidateIds = [attachedCand.id];
      publicInspectionAvailable = Boolean(publicInspect.available);
      publicLimitationNote = preInspectedManual.data.publicLimitationNote;
      titleSourceLabel = titleProvenanceLabel;

      workingResearch = {
        ...workingResearch,
        candidates: [attachedCand, ...workingResearch.candidates],
        sources: [source, ...workingResearch.sources],
        sessions: workingResearch.sessions.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                targets: {
                  discoveryTarget: 1,
                  deepAnalysisTarget: 1,
                  recommendationTarget: 1,
                },
                selectedCandidateIds: [attachedCand.id],
                counters: {
                  ...s.counters,
                  discoveredCount: 1,
                },
                shortfallExplanation: publicLimitationNote
                  ? `Mode Manual: 1 URL produk Shopee (${urlCheck.canonicalUrl}) diproses. Catatan publik: ${publicLimitationNote}`
                  : `Mode Manual: 1 URL produk Shopee (${urlCheck.canonicalUrl}) berhasil diinspeksi secara publik tanpa bypass autentikasi.`,
              }
            : s,
        ),
      };
      discoveryNote = publicLimitationNote
        ? `Owner Provided URL (${urlCheck.canonicalUrl}) — ${publicLimitationNote}`
        : `Owner Provided URL (${urlCheck.canonicalUrl}) berhasil dibaca metadata publiknya secara legal.`;
    } else {
      // Auto Mode Discovery: strictly session-scoped, never falls back to 2 static seeds
      const discoveryRes = await runSimplifiedAutoDiscovery({
        sessionId,
        actorId: researcherId,
        scoringConfig,
        previousReports: simplifiedState.researchReports,
        existingCandidates: workingResearch.candidates,
        existingSources: workingResearch.sources,
        provider,
        useAi: shouldUseAi,
        maxCandidates: effectiveSettings.defaultMaxCandidates,
        discoveryBatch: params.discoveryBatch,
        allowSimulatedFallback: params.allowSimulatedFallback,
        excludePriorTaskProducts: params.excludePriorTaskProducts,
        now,
      });

      sessionCandidateIds = discoveryRes.discoveredCandidateIds;
      isMockMode = discoveryRes.isMockSimulated || provider.id === 'mock_local';
      discoveryNote = discoveryRes.discoveryNote;

      if (discoveryRes.aiRequestsMade > 0) {
        workingAi = {
          ...workingAi,
          usage: {
            ...workingAi.usage,
            totalRequests: workingAi.usage.totalRequests + discoveryRes.aiRequestsMade,
            successfulRequests:
              workingAi.usage.successfulRequests + discoveryRes.aiRequestsMade,
            requestsToday: workingAi.usage.requestsToday + discoveryRes.aiRequestsMade,
            estimatedTotalTokens:
              workingAi.usage.estimatedTotalTokens + discoveryRes.aiTokensUsed,
          },
        };
      }

      workingResearch = {
        ...workingResearch,
        candidates: discoveryRes.candidates,
        sources: discoveryRes.sources,
        sessions: workingResearch.sessions.map((s) => {
          if (s.id !== sessionId) return s;
          const sessCands = discoveryRes.candidates.filter((c) => c.sessionId === sessionId);
          const updatedSess = {
            ...s,
            selectedCandidateIds: sessionCandidateIds,
            counters: {
              ...s.counters,
              discoveredCount: sessionCandidateIds.length,
            },
          };
          updatedSess.shortfallExplanation = computeTargetShortfallExplanation(
            updatedSess,
            sessCands,
          );
          return updatedSess;
        }),
      };
    }

    if (sessionCandidateIds.length === 0) {
      const error =
        discoveryNote ||
        'Tidak ada kandidat produk Shopee valid yang ditemukan pada sesi Auto Discovery ini.';
      const pausedTask: SimplifiedTaskRecord = {
        simplifiedTaskId,
        taskType: 'affiliate_shopee',
        researchMode,
        executionMode: 'simplified',
        title: taskTitle,
        directorId,
        directorName,
        researcherId,
        contentManagerId,
        currentStage: 'Failed / Paused',
        statusNote: error,
        errorDetail: error,
        sourceData: {
          mode: researchMode,
          originLabel: researchMode === 'manual' ? 'Owner Provided URL' : 'Auto Discovery',
          manualUrl: params.manualUrl ?? null,
          discoveryBatchCount: 0,
        },
        relatedResearchSessionId: sessionId,
        researchReportId: null,
        selectedProductId: null,
        relatedContentProjectId: null,
        writerDraftIds: [],
        reportIds: [],
        ownerDecisions: [],
        createdAt: now,
        updatedAt: now,
      };
      const pauseNotif: SimplifiedNotification = {
        id: makeId('snotif'),
        simplifiedTaskId,
        kind: 'task_paused',
        title: 'Tugas riset tertunda',
        message: error,
        reportId: null,
        read: false,
        createdAt: now,
      };
      return {
        ok: false,
        simplifiedState: {
          ...simplifiedState,
          tasks: [pausedTask, ...simplifiedState.tasks],
          notifications: [pauseNotif, ...simplifiedState.notifications],
          sandboxResearch: workingResearch,
          sandboxWorkflow: workingWorkflow,
          lastSavedAt: now,
        },
        aiState: workingAi,
        task: pausedTask,
        message: error,
        error,
      };
    }

    // 2. Rina runs bounded Phase 3.4 analysis on the discovered / manual candidate(s)
    const activeSession = workingResearch.sessions.find((s) => s.id === sessionId)!;
    const maxAnalysisForSession = Math.min(
      sessionCandidateIds.length,
      activeSession.targets.deepAnalysisTarget,
      activeSession.limits.maxCandidates,
    );

    const batchRes = await runBoundedResearchBatch({
      researchState: workingResearch,
      workflowState: workingWorkflow,
      aiState: workingAi,
      orgState,
      provider,
      actorId: researcherId,
      sessionId,
      candidateIds: sessionCandidateIds,
      maxBatchCount: Math.max(1, maxAnalysisForSession),
      useAi: shouldUseAi,
    });

    workingResearch = batchRes.researchState;
    workingWorkflow = batchRes.workflowState;
    workingAi = batchRes.aiState ?? workingAi;

    const sessionCands = workingResearch.candidates
      .filter((c) => c.sessionId === sessionId && Boolean(c.dossierId))
      .sort((a, b) => b.scoreResult.totalScore - a.scoreResult.totalScore);

    if (sessionCands.length === 0) {
      const error =
        batchRes.error ??
        'Riset dihentikan sementara sebelum ada kandidat dengan Research Dossier yang selesai.';
      const pausedTask: SimplifiedTaskRecord = {
        simplifiedTaskId,
        taskType: 'affiliate_shopee',
        researchMode,
        executionMode: 'simplified',
        title: taskTitle,
        directorId,
        directorName,
        researcherId,
        contentManagerId,
        currentStage: 'Failed / Paused',
        statusNote: error,
        errorDetail: error,
        sourceData: {
          mode: researchMode,
          originLabel: researchMode === 'manual' ? 'Owner Provided URL' : 'Auto Discovery',
          manualUrl:
            preInspectedManual?.ok ? preInspectedManual.data.urlCheck.canonicalUrl : null,
          discoveryBatchCount: sessionCandidateIds.length,
        },
        relatedResearchSessionId: sessionId,
        researchReportId: null,
        selectedProductId: null,
        relatedContentProjectId: null,
        writerDraftIds: [],
        reportIds: [],
        ownerDecisions: [],
        createdAt: now,
        updatedAt: now,
      };
      const pauseNotif: SimplifiedNotification = {
        id: makeId('snotif'),
        simplifiedTaskId,
        kind: 'task_paused',
        title: 'Tugas riset tertunda',
        message: error,
        reportId: null,
        read: false,
        createdAt: now,
      };
      return {
        ok: false,
        simplifiedState: {
          ...simplifiedState,
          tasks: [pausedTask, ...simplifiedState.tasks],
          notifications: [pauseNotif, ...simplifiedState.notifications],
          sandboxResearch: workingResearch,
          sandboxWorkflow: workingWorkflow,
          lastSavedAt: now,
        },
        aiState: workingAi,
        task: pausedTask,
        message: error,
        error,
      };
    }

    // 3. Rina submits -> Arjun reviews -> Elena escalates to Owner Approval queue (PENDING, NOT APPROVED)
    const subRes = submitResearchToManager({
      researchState: workingResearch,
      workflowState: workingWorkflow,
      orgState,
      actorId: researcherId,
      sessionId,
    });
    if (subRes.ok) {
      workingResearch = subRes.researchState;
      workingWorkflow = subRes.workflowState;
    }

    const recommendedCands = sessionCands.slice(
      0,
      Math.max(sessionCands.length, activeSession.targets.recommendationTarget),
    );
    const topRecIds = recommendedCands.map((c) => c.id);

    if (researchActors.researchManagerId) {
      const mgrRes = managerReviewAndForwardToDirector({
        researchState: workingResearch,
        workflowState: workingWorkflow,
        orgState,
        actorId: researchActors.researchManagerId,
        sessionId,
        recommendedProductIds: topRecIds,
        reviewNotes:
          researchMode === 'manual'
            ? `Laporan produk Manual URL dari Owner telah dianalisis Rina dan diteruskan melalui ${directorName}.`
            : `Rekomendasi produk Shopee Affiliate hasil Auto Discovery diteruskan ke ${directorName} untuk Whiteboard Owner.`,
      });
      if (mgrRes.ok) {
        workingResearch = mgrRes.researchState;
        workingWorkflow = mgrRes.workflowState;
      }
    }

    const dirEscalateRes = directorSubmitRecommendationsToOwner({
      researchState: workingResearch,
      workflowState: workingWorkflow,
      orgState,
      actorId: directorId,
      sessionId,
      productIds: topRecIds,
      directorNotes:
        `${directorName} memposting laporan hasil riset Rina ke Whiteboard. Menunggu Owner memilih produk.`,
    });
    if (dirEscalateRes.ok) {
      workingResearch = dirEscalateRes.researchState;
      workingWorkflow = dirEscalateRes.workflowState;
    }

    // 4. Build Whiteboard Research Report with honest shortfall & provenance reporting
    const providerMode: SimplifiedResearchReport['providerMode'] = isMockMode
      ? 'mock_local'
      : shouldUseAi
        ? 'gemini_free'
        : 'deterministic';

    const recommendations = recommendedCands.map((cand) => {
      const dossier = workingResearch.dossiers.find((d) => d.productId === cand.id);
      return buildResearchRecommendationItem({
        candidate: cand,
        dossier,
        isMockSimulated: isMockMode,
        researchMode,
        usedAi: shouldUseAi,
        titleSourceLabel,
        publicLimitationNote,
      });
    });

    const latestSession =
      workingResearch.sessions.find((s) => s.id === sessionId) ?? activeSession;
    const shortfallExplanation =
      researchMode === 'manual'
        ? publicLimitationNote
          ? `Mode Manual: 1 URL Owner dianalisis. Keterbatasan publik: ${publicLimitationNote}`
          : 'Mode Manual: 1 URL produk Shopee pilihan Owner selesai dianalisis.'
        : sessionCands.length < latestSession.targets.deepAnalysisTarget ||
            sessionCandidateIds.length < latestSession.targets.discoveryTarget
          ? `Target Phase 3.4 (${latestSession.targets.discoveryTarget} discovery / ${latestSession.targets.deepAnalysisTarget} analisis) hanya terpenuhi ${sessionCandidateIds.length} ditemukan dan ${sessionCands.length} dianalisis karena keterbatasan sumber data legal yang tersedia. Tidak ada produk palsu yang ditambahkan untuk memenuhi kuota.`
          : `Seluruh target riset tercapai: ${sessionCandidateIds.length} kandidat ditemukan dan ${sessionCands.length} dianalisis.`;

    const reportId = makeId('srrep');
    const summaryText = [
      researchMode === 'manual'
        ? `${researcherName} menginspeksi URL Shopee pilihan Owner dan menyusun dossier analisis produk di Whiteboard.`
        : `${researcherName} menemukan ${sessionCandidateIds.length} kandidat Shopee Affiliate baru dan menganalisis ${sessionCands.length} produk untuk ditinjau Owner di Whiteboard.`,
      isMockMode
        ? 'Mode: MOCK / SIMULATED (offline fallback Rp0 — kolom yang tidak tersedia tetap ditandai "Tidak Tersedia").'
        : 'Kolom tanpa data terverifikasi secara eksplisit ditandai "Tidak Tersedia".',
      shortfallExplanation,
      batchRes.error ? `Catatan batas proses: ${batchRes.error}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const researchReport: SimplifiedResearchReport = {
      id: reportId,
      simplifiedTaskId,
      sessionId,
      researchMode,
      reportStatus: 'Siap Diperiksa',
      taskName: taskTitle,
      researchDate: now,
      researcherId,
      researcherName,
      directorId,
      directorName,
      analyzedProductCount: sessionCands.length,
      targetDiscoveryCount: latestSession.targets.discoveryTarget,
      targetAnalysisCount: latestSession.targets.deepAnalysisTarget,
      shortfallExplanation,
      sourceSummary: discoveryNote,
      publicInspectionAvailable,
      publicLimitationNote,
      recommendations,
      researchSummary: summaryText,
      providerMode,
      isMockSimulated: isMockMode,
      selectedProductId: null,
      createdAt: now,
      updatedAt: now,
    };

    const taskRecord: SimplifiedTaskRecord = {
      simplifiedTaskId,
      taskType: 'affiliate_shopee',
      researchMode,
      executionMode: 'simplified',
      title: taskTitle,
      directorId,
      directorName,
      researcherId,
      contentManagerId,
      currentStage: 'Waiting for Product Selection',
      statusNote:
        researchMode === 'manual'
          ? 'Laporan riset URL Manual tersedia di Whiteboard. Menunggu keputusan Owner untuk lanjut ke penulisan.'
          : `Laporan riset Auto (${recommendations.length} produk dianalisis) tersedia di Whiteboard. Menunggu pilihan Owner.`,
      errorDetail: null,
      sourceData: {
        mode: researchMode,
        originLabel:
          researchMode === 'manual'
            ? 'Owner Provided URL'
            : isMockMode
              ? 'Auto Discovery (MOCK / SIMULATED)'
              : 'Auto Discovery Pipeline',
        manualUrl:
          preInspectedManual?.ok ? preInspectedManual.data.urlCheck.canonicalUrl : null,
        canonicalKey:
          preInspectedManual?.ok ? preInspectedManual.data.urlCheck.canonicalKey : null,
        publicInspectionAvailable,
        publicLimitationNote,
        discoveryBatchCount: sessionCandidateIds.length,
      },
      relatedResearchSessionId: sessionId,
      researchReportId: reportId,
      selectedProductId: null,
      relatedContentProjectId: null,
      writerDraftIds: [],
      reportIds: [reportId],
      ownerDecisions: [],
      createdAt: now,
      updatedAt: now,
    };

    // Exactly ONE notification for research report readiness (anti-spam)
    const researchNotif: SimplifiedNotification = {
      id: makeId('snotif'),
      simplifiedTaskId,
      kind: 'research_ready',
      title: 'Laporan riset siap diperiksa',
      message: `${researcherName} menyelesaikan riset (${researchMode === 'manual' ? 'Manual' : 'Auto'}) untuk "${taskTitle}". Periksa dan pilih produk di Whiteboard.`,
      reportId,
      read: false,
      createdAt: now,
    };

    const nextSimplifiedState: SimplifiedWorkflowState = {
      ...simplifiedState,
      tasks: [taskRecord, ...simplifiedState.tasks],
      researchReports: [researchReport, ...simplifiedState.researchReports],
      notifications: [researchNotif, ...simplifiedState.notifications],
      sandboxResearch: workingResearch,
      sandboxWorkflow: workingWorkflow,
      lastSavedAt: now,
    };

    return {
      ok: true,
      simplifiedState: nextSimplifiedState,
      aiState: workingAi,
      task: taskRecord,
      researchReport,
      message: `Tugas "${taskTitle}" (${researchMode === 'manual' ? 'Manual' : 'Auto'}) selesai diriset oleh ${researcherName}. Laporan riset siap diperiksa di Whiteboard.`,
    };
  } finally {
    inFlightSimplifiedTaskIds.delete(simplifiedTaskId);
    creatingTaskLock = false;
  }
}

/**
 * Step 5-7 (Simplified Workflow):
 * Strictly OWNER-ONLY product selection from Whiteboard Research Report (shared by Auto & Manual).
 */
export async function selectProductOwnerOnly(params: {
  simplifiedState: SimplifiedWorkflowState;
  orgState: OrganizationState;
  aiState: AiSystemState;
  actorId: string;
  simplifiedTaskId: string;
  productId: string;
  providerForWriter: (writerId: 'writer_1' | 'writer_2' | 'writer_3') => AiProvider;
  notes?: string;
  now?: number;
}): Promise<SimplifiedOrchestratorResult> {
  const {
    simplifiedState,
    orgState,
    aiState,
    actorId,
    simplifiedTaskId,
    productId,
    providerForWriter,
    notes,
  } = params;
  const now = params.now ?? Date.now();

  if (!SIMPLIFIED_WORKFLOW_ENABLED || !simplifiedState.featureFlagEnabled) {
    const error = 'Simplified Workflow sedang nonaktif.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  const ownerCheck = canGrantOwnerApproval(orgState, actorId, 'product_approval');
  const actor = resolveActorIdentity(orgState, actorId);
  if (!ownerCheck.allowed || !actor || actor.id !== orgState.owner.id) {
    const error =
      ownerCheck.reason ??
      'Otorisasi ditolak: hanya Owner yang berhak memilih produk di Whiteboard untuk diproduksi.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  if (inFlightSimplifiedTaskIds.has(simplifiedTaskId)) {
    const error = 'Tugas Simplified sedang berjalan; pemilihan produk ganda diblokir.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  const task = simplifiedState.tasks.find((t) => t.simplifiedTaskId === simplifiedTaskId);
  if (!task) {
    const error = 'Simplified Task tidak ditemukan.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  inFlightSimplifiedTaskIds.add(simplifiedTaskId);

  try {
    let workingResearch = simplifiedState.sandboxResearch;
    let workingContent = simplifiedState.sandboxContent;
    let workingWorkflow = simplifiedState.sandboxWorkflow;
    let workingAi = aiState;

    const candidate = workingResearch.candidates.find((c) => c.id === productId);
    if (!candidate) {
      const error = 'Produk pilihan Owner tidak ditemukan pada sesi riset.';
      return { ok: false, simplifiedState, aiState, message: error, error };
    }

    const hasPendingOrApproved = workingResearch.approvalRecords.some(
      (a) => a.productId === productId && (a.status === 'Pending' || a.status === 'Approved'),
    );
    if (!hasPendingOrApproved) {
      const esc = directorSubmitRecommendationsToOwner({
        researchState: workingResearch,
        workflowState: workingWorkflow,
        orgState,
        actorId: task.directorId,
        sessionId: task.relatedResearchSessionId,
        productIds: [productId],
        directorNotes: 'Diajukan dari Whiteboard untuk disetujui Owner.',
      });
      if (esc.ok) {
        workingResearch = esc.researchState;
        workingWorkflow = esc.workflowState;
      }
    }

    const alreadyApproved = workingResearch.candidates.find(
      (c) => c.id === productId && c.status === 'Approved',
    );
    if (!alreadyApproved) {
      const approveRes = decideProductApprovalOwnerOnly({
        researchState: workingResearch,
        workflowState: workingWorkflow,
        orgState,
        actorId: actor.id,
        productId,
        decision: 'Approved',
        decisionNotes: notes?.trim() || `Dipilih oleh Owner (${actor.name}) di Whiteboard.`,
      });
      if (!approveRes.ok) {
        const error = approveRes.error ?? 'Gagal mencatat persetujuan produk oleh Owner.';
        return { ok: false, simplifiedState, aiState, message: error, error };
      }
      workingResearch = approveRes.researchState;
      workingWorkflow = approveRes.workflowState;
    }

    const selectionDecision: SimplifiedOwnerDecisionRecord = {
      id: makeId('sdec'),
      stage: 'product_selection',
      decision: 'Selected Product',
      actorId: actor.id,
      actorName: actor.name,
      targetId: productId,
      notes: notes?.trim() || `Owner memilih produk "${candidate.name}" untuk diproduksi 3 Writer.`,
      decidedAt: now,
    };

    const contentActors = findContentHierarchyActors(orgState);
    const contentManagerId = contentActors.contentManagerId ?? 'sora';
    const contentManagerName =
      orgState.employees.find((e) => e.id === contentManagerId)?.name ?? 'Sora Takahashi';

    // 1. Elena starts Content Project
    const projRes = startContentProjectFromApprovedProduct({
      contentState: workingContent,
      researchState: workingResearch,
      workflowState: workingWorkflow,
      orgState,
      actorId: task.directorId,
      productId,
    });
    if (!projRes.ok || !projRes.createdId) {
      const error = projRes.error ?? `${task.directorName} gagal memulai proyek produksi konten.`;
      return { ok: false, simplifiedState, aiState: workingAi, message: error, error };
    }
    workingContent = projRes.contentState;
    workingWorkflow = projRes.workflowState;
    const projectId = projRes.createdId;

    // 2. Content Manager Sora creates Content Brief
    const briefRes = createProjectBriefByManager({
      contentState: workingContent,
      researchState: workingResearch,
      workflowState: workingWorkflow,
      orgState,
      actorId: contentManagerId,
      projectId,
      managerEditorialNotes:
        'Gunakan fakta terverifikasi produk, jaga kepatuhan 10 aturan aff_1, pertahankan sudut pandang unik masing-masing Writer.',
    });
    if (!briefRes.ok) {
      const error = briefRes.error ?? 'Content Manager Sora gagal menyusun Content Brief.';
      return { ok: false, simplifiedState, aiState: workingAi, message: error, error };
    }
    workingContent = briefRes.contentState;
    workingWorkflow = briefRes.workflowState;

    // 3. Sora assigns brief to Nadya, Bima, Tari
    const assignRes = assignBriefToThreeWriters({
      contentState: workingContent,
      workflowState: workingWorkflow,
      orgState,
      actorId: contentManagerId,
      projectId,
      writerIds: ['writer_1', 'writer_2', 'writer_3'],
    });
    if (!assignRes.ok) {
      const error = assignRes.error ?? 'Content Manager gagal menugaskan 3 Writer.';
      return { ok: false, simplifiedState, aiState: workingAi, message: error, error };
    }
    workingContent = assignRes.contentState;
    workingWorkflow = assignRes.workflowState;

    // 4. Execute Nadya, Bima, Tari in parallel with strict peer isolation
    const parallelRes = await executeWritersParallel({
      contentState: workingContent,
      workflowState: workingWorkflow,
      orgState,
      aiState: workingAi,
      actorId: contentManagerId,
      projectId,
      providerForWriter,
      writerIds: ['writer_1', 'writer_2', 'writer_3'],
    });
    workingContent = parallelRes.contentState;
    workingWorkflow = parallelRes.workflowState;
    workingAi = parallelRes.aiState ?? workingAi;

    const projectDrafts = workingContent.drafts.filter((d) => d.projectId === projectId);
    const completedDrafts = projectDrafts.filter(
      (d) => d.status !== 'Failed' && d.threadPosts.length >= 5,
    );

    // 5. Sora conducts Quality Review on completed drafts
    for (const draft of completedDrafts) {
      const revRes = reviewDraftByManager({
        contentState: workingContent,
        workflowState: workingWorkflow,
        orgState,
        actorId: contentManagerId,
        projectId,
        draftId: draft.id,
      });
      if (revRes.ok) {
        workingContent = revRes.contentState;
        workingWorkflow = revRes.workflowState;
      }
    }

    // 6. If >= 1 draft passed QA, Sora submits to Elena -> Elena escalates to Owner Approval queue
    const passingDrafts = workingContent.drafts.filter((d) => {
      if (d.projectId !== projectId || d.status === 'Failed') return false;
      const rev = workingContent.qualityReviews.find((r) => r.id === d.latestReviewId);
      return rev?.decision === 'Pass';
    });

    if (passingDrafts.length > 0) {
      const submitDir = submitProjectToCentralDirector({
        contentState: workingContent,
        workflowState: workingWorkflow,
        orgState,
        actorId: contentManagerId,
        projectId,
        managerReviewNotes: `${passingDrafts.length}/${projectDrafts.length} draf Writer lolos Quality Review untuk "${candidate.name}".`,
      });
      if (submitDir.ok) {
        workingContent = submitDir.contentState;
        workingWorkflow = submitDir.workflowState;

        const dirToOwner = directorReviewProjectToOwner({
          contentState: workingContent,
          workflowState: workingWorkflow,
          orgState,
          actorId: task.directorId,
          projectId,
          approveToOwner: true,
          directorNotes:
            `${task.directorName} mengumpulkan seluruh hasil tulisan Writer dan menampilkannya ke Whiteboard untuk keputusan Owner.`,
        });
        if (dirToOwner.ok) {
          workingContent = dirToOwner.contentState;
          workingWorkflow = dirToOwner.workflowState;
        }
      }
    }

    const updatedProject = workingContent.projects.find((p) => p.id === projectId)!;
    const sampleProvider = providerForWriter('writer_1');
    const providerMode: SimplifiedWritingReport['writerEntries'][number]['providerMode'] =
      sampleProvider.id === 'mock_local' ? 'mock_local' : 'gemini_free';

    const writingReport = buildWritingReportFromProject({
      simplifiedTaskId,
      researchMode: task.researchMode,
      project: updatedProject,
      candidate,
      drafts: workingContent.drafts,
      reviews: workingContent.qualityReviews,
      contentManagerId,
      contentManagerName,
      directorId: task.directorId,
      directorName: task.directorName,
      providerMode,
      now,
    });

    const allWritersFailed = completedDrafts.length === 0;
    const nextStage = allWritersFailed ? 'Failed / Paused' : 'Writing Report Ready';
    const nextStatusNote = allWritersFailed
      ? `Seluruh Writer gagal memproduksi draf: ${parallelRes.error ?? 'Cek koneksi AI Bridge atau retry Writer.'}`
      : writingReport.overallStatus === 'Sebagian Gagal'
        ? 'Laporan tulisan tersedia di Whiteboard (sebagian Writer selesai, gunakan Retry pada Writer yang gagal).'
        : 'Laporan tulisan dari Nadya, Bima, dan Tari siap diperiksa Owner di Whiteboard.';

    const updatedReports = simplifiedState.researchReports.map((r) =>
      r.simplifiedTaskId === simplifiedTaskId
        ? {
            ...r,
            selectedProductId: productId,
            reportStatus: 'Produk Sudah Dipilih' as const,
            updatedAt: now,
          }
        : r,
    );

    const updatedTask: SimplifiedTaskRecord = {
      ...task,
      currentStage: nextStage,
      statusNote: nextStatusNote,
      errorDetail: allWritersFailed ? (parallelRes.error ?? 'Semua Writer gagal') : null,
      selectedProductId: productId,
      relatedContentProjectId: projectId,
      writerDraftIds: projectDrafts.map((d) => d.id),
      reportIds: [...task.reportIds, writingReport.id],
      ownerDecisions: [...task.ownerDecisions, selectionDecision],
      updatedAt: now,
    };

    const writingNotif: SimplifiedNotification = allWritersFailed
      ? {
          id: makeId('snotif'),
          simplifiedTaskId,
          kind: 'task_paused',
          title: 'Produksi tulisan tertunda',
          message: nextStatusNote,
          reportId: writingReport.id,
          read: false,
          createdAt: now,
        }
      : {
          id: makeId('snotif'),
          simplifiedTaskId,
          kind: 'writing_ready',
          title: 'Laporan tulisan siap diperiksa',
          message: `Nadya, Bima, dan Tari menyelesaikan penulisan untuk "${candidate.name}". Periksa hasilnya di Whiteboard.`,
          reportId: writingReport.id,
          read: false,
          createdAt: now,
        };

    const nextSimplifiedState: SimplifiedWorkflowState = {
      ...simplifiedState,
      tasks: simplifiedState.tasks.map((t) =>
        t.simplifiedTaskId === simplifiedTaskId ? updatedTask : t,
      ),
      researchReports: updatedReports,
      writingReports: [writingReport, ...simplifiedState.writingReports],
      notifications: [writingNotif, ...simplifiedState.notifications],
      sandboxResearch: workingResearch,
      sandboxContent: workingContent,
      sandboxWorkflow: workingWorkflow,
      lastSavedAt: now,
    };

    return {
      ok: !allWritersFailed,
      simplifiedState: nextSimplifiedState,
      aiState: workingAi,
      task: updatedTask,
      writingReport,
      message: nextStatusNote,
      error: allWritersFailed ? (parallelRes.error ?? 'Semua Writer gagal') : undefined,
    };
  } finally {
    inFlightSimplifiedTaskIds.delete(simplifiedTaskId);
  }
}

/**
 * Partial-failure recovery: retry ONLY the failed Writer while preserving peer drafts intact.
 */
export async function retryFailedWriterInSimplifiedTask(params: {
  simplifiedState: SimplifiedWorkflowState;
  orgState: OrganizationState;
  aiState: AiSystemState;
  actorId: string;
  simplifiedTaskId: string;
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  providerForWriter: (writerId: 'writer_1' | 'writer_2' | 'writer_3') => AiProvider;
  now?: number;
}): Promise<SimplifiedOrchestratorResult> {
  const {
    simplifiedState,
    orgState,
    aiState,
    actorId,
    simplifiedTaskId,
    writerId,
    providerForWriter,
  } = params;
  const now = params.now ?? Date.now();

  if (inFlightSimplifiedTaskIds.has(simplifiedTaskId)) {
    const error = 'Tugas sedang diproses; tunggu hingga selesai sebelum retry.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  const task = simplifiedState.tasks.find((t) => t.simplifiedTaskId === simplifiedTaskId);
  const writingReport = simplifiedState.writingReports.find(
    (r) => r.simplifiedTaskId === simplifiedTaskId,
  );
  if (!task || !writingReport) {
    const error = 'Laporan tulisan Simplified Task tidak ditemukan.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  inFlightSimplifiedTaskIds.add(simplifiedTaskId);

  try {
    let workingContent = simplifiedState.sandboxContent;
    let workingWorkflow = simplifiedState.sandboxWorkflow;
    let workingAi = aiState;

    const retryRes = await executeWritersParallel({
      contentState: workingContent,
      workflowState: workingWorkflow,
      orgState,
      aiState: workingAi,
      actorId: actorId === orgState.owner.id ? actorId : task.contentManagerId,
      projectId: writingReport.projectId,
      providerForWriter,
      writerIds: [writerId],
    });

    workingContent = retryRes.contentState;
    workingWorkflow = retryRes.workflowState;
    workingAi = retryRes.aiState ?? workingAi;

    const retriedDraft = workingContent.drafts.find(
      (d) => d.projectId === writingReport.projectId && d.writerId === writerId,
    );
    if (retriedDraft && retriedDraft.status !== 'Failed') {
      const revRes = reviewDraftByManager({
        contentState: workingContent,
        workflowState: workingWorkflow,
        orgState,
        actorId: task.contentManagerId,
        projectId: writingReport.projectId,
        draftId: retriedDraft.id,
      });
      if (revRes.ok) {
        workingContent = revRes.contentState;
        workingWorkflow = revRes.workflowState;
      }

      const proj = workingContent.projects.find((p) => p.id === writingReport.projectId);
      if (proj && proj.status !== 'Awaiting Owner Approval' && proj.status !== 'Approved') {
        const sub = submitProjectToCentralDirector({
          contentState: workingContent,
          workflowState: workingWorkflow,
          orgState,
          actorId: task.contentManagerId,
          projectId: proj.id,
          managerReviewNotes: 'Pembaruan laporan setelah retry Writer selesai.',
        });
        if (sub.ok) {
          workingContent = sub.contentState;
          workingWorkflow = sub.workflowState;
          const dir = directorReviewProjectToOwner({
            contentState: workingContent,
            workflowState: workingWorkflow,
            orgState,
            actorId: task.directorId,
            projectId: proj.id,
            approveToOwner: true,
            directorNotes: 'Draf hasil retry telah masuk laporan Whiteboard untuk Owner.',
          });
          if (dir.ok) {
            workingContent = dir.contentState;
            workingWorkflow = dir.workflowState;
          }
        }
      }
    }

    const updatedProject = workingContent.projects.find((p) => p.id === writingReport.projectId)!;
    const candidate = simplifiedState.sandboxResearch.candidates.find(
      (c) => c.id === updatedProject.productId,
    );
    const providerMode =
      providerForWriter(writerId).id === 'mock_local' ? 'mock_local' : 'gemini_free';

    const updatedReport = buildWritingReportFromProject({
      simplifiedTaskId,
      researchMode: task.researchMode,
      project: updatedProject,
      candidate,
      drafts: workingContent.drafts,
      reviews: workingContent.qualityReviews,
      contentManagerId: writingReport.contentManagerId,
      contentManagerName: writingReport.contentManagerName,
      directorId: task.directorId,
      directorName: task.directorName,
      providerMode,
      existingReportId: writingReport.id,
      existingCreatedAt: writingReport.createdAt,
      now,
    });

    const hasAnyCompleted = updatedReport.writerEntries.some((w) => w.status !== 'Gagal');
    const updatedTask: SimplifiedTaskRecord = {
      ...task,
      currentStage: hasAnyCompleted ? 'Writing Report Ready' : 'Failed / Paused',
      statusNote: retryRes.ok
        ? `Retry ${writerId} berhasil dan draf Writer lain tetap terjaga.`
        : retryRes.error ?? 'Retry Writer belum berhasil.',
      errorDetail: retryRes.ok ? null : (retryRes.error ?? null),
      writerDraftIds: workingContent.drafts
        .filter((d) => d.projectId === updatedProject.id)
        .map((d) => d.id),
      updatedAt: now,
    };

    return {
      ok: retryRes.ok,
      simplifiedState: {
        ...simplifiedState,
        tasks: simplifiedState.tasks.map((t) =>
          t.simplifiedTaskId === simplifiedTaskId ? updatedTask : t,
        ),
        writingReports: simplifiedState.writingReports.map((r) =>
          r.id === updatedReport.id ? updatedReport : r,
        ),
        sandboxContent: workingContent,
        sandboxWorkflow: workingWorkflow,
        lastSavedAt: now,
      },
      aiState: workingAi,
      task: updatedTask,
      writingReport: updatedReport,
      message: updatedTask.statusNote,
      error: retryRes.ok ? undefined : retryRes.error,
    };
  } finally {
    inFlightSimplifiedTaskIds.delete(simplifiedTaskId);
  }
}

/**
 * Step 8 (Simplified Workflow):
 * Strictly OWNER-ONLY decision on Writer reports in Whiteboard.
 */
export async function decideWriterReportOwnerOnly(params: {
  simplifiedState: SimplifiedWorkflowState;
  orgState: OrganizationState;
  aiState: AiSystemState;
  actorId: string;
  simplifiedTaskId: string;
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  decision: 'Approved' | 'Revision Requested' | 'Rejected';
  notes?: string;
  provider?: AiProvider;
  now?: number;
}): Promise<SimplifiedOrchestratorResult> {
  const {
    simplifiedState,
    orgState,
    aiState,
    actorId,
    simplifiedTaskId,
    writerId,
    decision,
    notes,
    provider,
  } = params;
  const now = params.now ?? Date.now();

  const perm = canGrantOwnerApproval(orgState, actorId, 'content_publication');
  const actor = resolveActorIdentity(orgState, actorId);
  if (!perm.allowed || !actor || actor.id !== orgState.owner.id) {
    const error =
      perm.reason ??
      'Otorisasi ditolak: hanya Owner yang berhak menyetujui, menolak, atau meminta revisi hasil tulisan.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  if (inFlightSimplifiedTaskIds.has(simplifiedTaskId)) {
    const error = 'Tugas Simplified sedang memproses perubahan lain; tunggu sebentar.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  const task = simplifiedState.tasks.find((t) => t.simplifiedTaskId === simplifiedTaskId);
  const writingReport = simplifiedState.writingReports.find(
    (r) => r.simplifiedTaskId === simplifiedTaskId,
  );
  if (!task || !writingReport) {
    const error = 'Laporan tulisan tidak ditemukan pada Whiteboard.';
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  const targetEntry = writingReport.writerEntries.find((w) => w.writerId === writerId);
  if (!targetEntry || !targetEntry.draftId) {
    const error = `Draf untuk ${writerId} belum tersedia untuk keputusan Owner.`;
    return { ok: false, simplifiedState, aiState, message: error, error };
  }

  inFlightSimplifiedTaskIds.add(simplifiedTaskId);

  try {
    let workingContent = simplifiedState.sandboxContent;
    let workingWorkflow = simplifiedState.sandboxWorkflow;
    let workingAi = aiState;

    const cleanNotes =
      notes?.trim() ||
      (decision === 'Approved'
        ? `Disetujui oleh Owner (${actor.name}) dari Whiteboard.`
        : decision === 'Revision Requested'
          ? 'Perjelas insight produk & pastikan alur sesuai aturan aff_1 tanpa hard selling.'
          : `Ditolak oleh Owner (${actor.name}) dari Whiteboard.`);

    if (decision === 'Revision Requested' && provider) {
      const revExec = await executeTargetedWriterRevision({
        contentState: workingContent,
        workflowState: workingWorkflow,
        orgState,
        aiState: workingAi,
        actorId: actor.id,
        projectId: writingReport.projectId,
        draftId: targetEntry.draftId,
        revisionInstructions: cleanNotes,
        provider,
      });
      if (!revExec.ok) {
        return {
          ok: false,
          simplifiedState,
          aiState: revExec.aiState ?? workingAi,
          message: revExec.error ?? 'Revisi Writer gagal dijalankan.',
          error: revExec.error,
        };
      }
      workingContent = revExec.contentState;
      workingWorkflow = revExec.workflowState;
      workingAi = revExec.aiState ?? workingAi;

      const updatedDraft = workingContent.drafts.find(
        (d) => d.projectId === writingReport.projectId && d.writerId === writerId,
      );
      if (updatedDraft) {
        const mgrRev = reviewDraftByManager({
          contentState: workingContent,
          workflowState: workingWorkflow,
          orgState,
          actorId: task.contentManagerId,
          projectId: writingReport.projectId,
          draftId: updatedDraft.id,
        });
        if (mgrRev.ok) {
          workingContent = mgrRev.contentState;
          workingWorkflow = mgrRev.workflowState;
        }
      }
    } else {
      const decRes = decideContentOwnerApproval({
        contentState: workingContent,
        workflowState: workingWorkflow,
        orgState,
        actorId: actor.id,
        projectId: writingReport.projectId,
        decision,
        selectedDraftId: decision === 'Approved' ? targetEntry.draftId : null,
        notes: cleanNotes,
      });
      if (!decRes.ok) {
        return {
          ok: false,
          simplifiedState,
          aiState: workingAi,
          message: decRes.error ?? 'Gagal mencatat keputusan Owner.',
          error: decRes.error,
        };
      }
      workingContent = decRes.contentState;
      workingWorkflow = decRes.workflowState;

      if (decision === 'Approved') {
        const markRes = markDraftReadyForManualPublishing({
          contentState: workingContent,
          workflowState: workingWorkflow,
          orgState,
          actorId: actor.id,
          projectId: writingReport.projectId,
        });
        if (markRes.ok) {
          workingContent = markRes.contentState;
          workingWorkflow = markRes.workflowState;
        }
      }
    }

    const updatedProject = workingContent.projects.find((p) => p.id === writingReport.projectId)!;
    const candidate = simplifiedState.sandboxResearch.candidates.find(
      (c) => c.id === updatedProject.productId,
    );

    const updatedReport = buildWritingReportFromProject({
      simplifiedTaskId,
      researchMode: task.researchMode,
      project: updatedProject,
      candidate,
      drafts: workingContent.drafts,
      reviews: workingContent.qualityReviews,
      contentManagerId: writingReport.contentManagerId,
      contentManagerName: writingReport.contentManagerName,
      directorId: task.directorId,
      directorName: task.directorName,
      providerMode: targetEntry.providerMode,
      existingReportId: writingReport.id,
      existingCreatedAt: writingReport.createdAt,
      now,
    });

    const ownerDecision: SimplifiedOwnerDecisionRecord = {
      id: makeId('sdec'),
      stage: 'content_approval',
      decision,
      actorId: actor.id,
      actorName: actor.name,
      targetId: targetEntry.draftId,
      notes: cleanNotes,
      decidedAt: now,
    };

    const nextStage: SimplifiedTaskRecord['currentStage'] =
      decision === 'Approved' || decision === 'Rejected' ? 'Completed' : 'Writing Report Ready';

    const updatedTask: SimplifiedTaskRecord = {
      ...task,
      currentStage: nextStage,
      statusNote:
        decision === 'Approved'
          ? `Owner menyetujui hasil tulisan ${targetEntry.writerName} (Siap publikasi manual — Auto-publish diblokir).`
          : decision === 'Revision Requested'
            ? `Revisi terarah selesai untuk ${targetEntry.writerName}. Periksa kembali di Whiteboard.`
            : `Owner menolak draf untuk "${writingReport.productName}".`,
      ownerDecisions: [...task.ownerDecisions, ownerDecision],
      updatedAt: now,
    };

    return {
      ok: true,
      simplifiedState: {
        ...simplifiedState,
        tasks: simplifiedState.tasks.map((t) =>
          t.simplifiedTaskId === simplifiedTaskId ? updatedTask : t,
        ),
        writingReports: simplifiedState.writingReports.map((r) =>
          r.id === updatedReport.id ? updatedReport : r,
        ),
        sandboxContent: workingContent,
        sandboxWorkflow: workingWorkflow,
        lastSavedAt: now,
      },
      aiState: workingAi,
      task: updatedTask,
      writingReport: updatedReport,
      message: updatedTask.statusNote,
    };
  } finally {
    inFlightSimplifiedTaskIds.delete(simplifiedTaskId);
  }
}

export function markSimplifiedNotificationsRead(
  simplifiedState: SimplifiedWorkflowState,
  notificationId?: string,
): SimplifiedWorkflowState {
  const now = Date.now();
  return {
    ...simplifiedState,
    notifications: simplifiedState.notifications.map((n) =>
      !notificationId || n.id === notificationId ? { ...n, read: true } : n,
    ),
    lastSavedAt: now,
  };
}
