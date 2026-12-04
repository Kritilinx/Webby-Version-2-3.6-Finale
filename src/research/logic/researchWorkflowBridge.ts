import { AiProvider } from '../../ai/providers/aiProvider';
import { AiSystemState } from '../../ai/types';
import { OrganizationState } from '../../organization/types';
import { canGrantOwnerApproval, resolveActorIdentity } from '../../workflow/logic/permissions';
import {
  acceptAssignedTask,
  createTask,
  decideApproval,
  requestApproval,
  reviewTaskSubmission,
  submitTaskProgress,
  submitTaskResult,
} from '../../workflow/logic/workflowService';
import { ApprovalStatus, WorkflowState } from '../../workflow/types';
import {
  ProductApprovalRecord,
  ProductCandidate,
  ProductResearchSession,
  ResearchState,
  ScoringWeights,
} from '../types';
import { analyzeProductCandidateWithAi, buildDeterministicDossier } from './productAnalysisEngine';
import {
  getActiveScoringConfig,
  scoreProductCandidate,
  updateScoringConfigOwnerOnly,
} from './productScoring';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface ResearchMutationResult {
  ok: boolean;
  researchState: ResearchState;
  workflowState: WorkflowState;
  aiState?: AiSystemState;
  message: string;
  error?: string;
  createdId?: string;
}

export function findResearchHierarchyActors(org: OrganizationState): {
  ownerId: string;
  directorId: string | null;
  researchManagerId: string | null;
  productResearcherId: string | null;
} {
  const director = org.employees.find((e) => e.roleTier === 'central_director' && e.isActive);
  const researchMgr = org.employees.find(
    (e) => e.divisionId === 'div_research' && e.roleTier === 'division_manager' && e.isActive,
  );
  const researcher =
    org.employees.find(
      (e) =>
        e.isActive &&
        e.divisionId === 'div_research' &&
        e.title.toLowerCase().includes('product researcher'),
    ) ??
    org.employees.find((e) => e.isActive && e.divisionId === 'div_research' && e.roleTier === 'employee');

  return {
    ownerId: org.owner.id,
    directorId: director?.id ?? null,
    researchManagerId: researchMgr?.id ?? null,
    productResearcherId: researcher?.id ?? null,
  };
}

export function computeTargetShortfallExplanation(
  session: ProductResearchSession,
  candidatesInSession: ProductCandidate[],
): string {
  const discovered = candidatesInSession.length;
  const analyzed = candidatesInSession.filter((c) => Boolean(c.dossierId)).length;
  const recommended = candidatesInSession.filter(
    (c) =>
      c.status === 'Recommended' ||
      c.status === 'Awaiting Owner Approval' ||
      c.status === 'Approved',
  ).length;

  const gaps: string[] = [];
  if (discovered < session.targets.discoveryTarget) {
    gaps.push(
      `Kandidat ditemukan ${discovered}/${session.targets.discoveryTarget} (Shopee Official API tidak tersedia; perlu tambahan URL, input manual, atau impor CSV).`,
    );
  }
  if (analyzed < session.targets.deepAnalysisTarget) {
    gaps.push(
      `Analisis mendalam ${analyzed}/${session.targets.deepAnalysisTarget}${
        session.stopReason ? ` (${session.stopReason})` : ''
      }.`,
    );
  }
  if (recommended < session.targets.recommendationTarget) {
    gaps.push(
      `Produk direkomendasikan ${recommended}/${session.targets.recommendationTarget} (hanya kandidat dengan data & skor memadai yang layak diajukan ke Owner).`,
    );
  }
  if (gaps.length === 0) {
    return `Seluruh target proses tercapai: ${discovered} kandidat ditemukan, ${analyzed} dianalisis, ${recommended} direkomendasikan.`;
  }
  return gaps.join(' ');
}

export function recalculateAllScores(
  researchState: ResearchState,
  now = Date.now(),
): ResearchState {
  const activeConfig = getActiveScoringConfig(researchState.scoringConfigs);
  const nextCandidates = researchState.candidates.map((cand) => ({
    ...cand,
    scoreResult: scoreProductCandidate(cand, activeConfig, { now }),
    updatedAt: now,
  }));
  const scoreMap = new Map(nextCandidates.map((c) => [c.id, c.scoreResult]));
  const nextDossiers = researchState.dossiers.map((dos) => {
    const score = scoreMap.get(dos.productId);
    if (!score) return dos;
    return {
      ...dos,
      totalScore: score.totalScore,
      scoreBreakdown: score.breakdown,
      dataCompleteness: score.dataCompleteness,
      confidenceLevel: score.confidenceLevel,
      confidenceScore: score.confidenceScore,
      updatedAt: now,
    };
  });
  return {
    ...researchState,
    candidates: nextCandidates,
    dossiers: nextDossiers,
    lastSavedAt: now,
  };
}

export function updateScoringConfigWithRescore(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  weights: ScoringWeights;
  note: string;
}): ResearchMutationResult {
  const { researchState, workflowState, orgState, actorId, weights, note } = params;
  const actor = resolveActorIdentity(orgState, actorId);
  const upd = updateScoringConfigOwnerOnly(
    researchState.scoringConfigs,
    orgState,
    actorId,
    weights,
    note,
  );
  if (!upd.ok || !upd.active) {
    return {
      ok: false,
      researchState,
      workflowState,
      message: upd.error ?? 'Gagal memperbarui bobot scoring.',
      error: upd.error,
    };
  }

  const rescored = recalculateAllScores({
    ...researchState,
    scoringConfigs: upd.configs,
  });

  const now = Date.now();
  const nextWf: WorkflowState = {
    ...workflowState,
    activityLogs: [
      {
        id: makeId('log_score'),
        timestamp: now,
        actorId: actor?.id ?? actorId,
        actorName: actor?.name ?? 'Owner',
        actorTier: actor?.tier ?? 'owner',
        divisionId: 'div_research',
        taskId: null,
        approvalId: null,
        activityType: 'product_scoring_updated',
        summary: `${actor?.name ?? 'Owner'} memperbarui bobot scoring produk v${upd.active.version}`,
        details: `Trend ${weights.trendGrowth}% | Komisi ${weights.commissionPotential}% | Demand ${weights.demandSignal}% | Kompetisi ${weights.competition}% | Rating ${weights.ratingReviews}% | Konten ${weights.contentPotential}%`,
      },
      ...workflowState.activityLogs,
    ],
    lastSavedAt: now,
  };

  return {
    ok: true,
    researchState: rescored,
    workflowState: nextWf,
    message: `Bobot scoring v${upd.active.version} disimpan dan seluruh kandidat dihitung ulang.`,
  };
}

/**
 * Starts the mandatory organizational chain:
 * Owner -> Direktur Pusat -> Manager Divisi Research -> Product Researcher
 */
export function startResearchSessionChain(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  title: string;
  brief: string;
  attachCandidateIds?: string[];
  maxAiCalls?: number;
  maxTokens?: number;
  approvedFeedback?: { id: string; summary: string }[];
}): ResearchMutationResult {
  const { researchState, workflowState, orgState, actorId } = params;
  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || (actor.tier !== 'owner' && actor.tier !== 'central_director' && actor.tier !== 'division_manager')) {
    const err = 'Hanya Owner, Direktur Pusat, atau Manager Divisi Research yang dapat menugaskan sesi riset produk.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }
  if (actor.tier === 'division_manager' && actor.divisionId !== 'div_research') {
    const err = 'Manager dari divisi lain tidak berwenang membuat tugas riset di Divisi Research.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const actors = findResearchHierarchyActors(orgState);
  if (!actors.researchManagerId || !actors.productResearcherId || !actors.directorId) {
    const err = 'Struktur Direktur Pusat, Manager Research, atau Product Researcher tidak lengkap.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const feedbackItems = (params.approvedFeedback ?? []).filter(
    (f) => f.id.trim().length > 0 && f.summary.trim().length > 0,
  );
  const cleanTitle = params.title.trim() || 'Sesi Riset Produk Shopee Affiliate';
  const baseBrief =
    params.brief.trim() ||
    'Riset kandidat produk Shopee Affiliate yang terverifikasi, bernilai edukasi, dan siap ditinjau Manager serta Direktur Pusat untuk Owner.';
  const cleanBrief =
    feedbackItems.length > 0
      ? `${baseBrief}\n\n[Feedback Performa Disetujui Owner]:\n${feedbackItems.map((f) => `- ${f.summary.trim()}`).join('\n')}`
      : baseBrief;

  let wf = workflowState;

  // Root directive from Owner/Director -> Manager Research (or directly Manager if Manager initiates)
  let rootTaskId: string | null = null;
  if (actor.tier === 'owner' || actor.tier === 'central_director') {
    const dirRes = createTask(wf, orgState, actor.id, {
      title: `[Riset Shopee] ${cleanTitle}`,
      description: cleanBrief,
      taskType: 'research_brief',
      divisionId: 'div_research',
      assignedTo: actors.researchManagerId,
      priority: 'High',
      expectedOutput: 'Rekomendasi 3 produk Shopee terbaik beserta Research Dossier terverifikasi untuk Owner.',
    });
    if (!dirRes.ok || !dirRes.createdId) {
      return {
        ok: false,
        researchState,
        workflowState,
        message: dirRes.error ?? 'Gagal membuat brief riset.',
        error: dirRes.error,
      };
    }
    wf = dirRes.state;
    rootTaskId = dirRes.createdId;
    const acc = acceptAssignedTask(wf, orgState, actors.researchManagerId, rootTaskId, 'Manager Research menerima arahan riset.');
    if (acc.ok) wf = acc.state;
  }

  // Subtask delegated by Research Manager -> Product Researcher
  const subRes = createTask(wf, orgState, actors.researchManagerId, {
    title: `Eksekusi Riset Produk: ${cleanTitle}`,
    description: `${cleanBrief}\nTarget proses: ${researchState.settings.defaultDiscoveryTarget} kandidat / ${researchState.settings.defaultDeepAnalysisTarget} analisis / ${researchState.settings.defaultRecommendationTarget} rekomendasi.`,
    taskType: 'research_brief',
    divisionId: 'div_research',
    assignedTo: actors.productResearcherId,
    parentTaskId: rootTaskId,
    priority: 'High',
    expectedOutput: 'Research Dossier 22-bagian lengkap dengan pemisahan Verified Fact vs AI Inference vs Unknown.',
  });
  if (!subRes.ok || !subRes.createdId) {
    return {
      ok: false,
      researchState,
      workflowState,
      message: subRes.error ?? 'Gagal menugaskan Product Researcher.',
      error: subRes.error,
    };
  }
  wf = subRes.state;
  const researcherTaskId = subRes.createdId;
  const acceptEmp = acceptAssignedTask(
    wf,
    orgState,
    actors.productResearcherId,
    researcherTaskId,
    'Product Researcher memulai riset otonom sesuai batas tugas.',
  );
  if (acceptEmp.ok) wf = acceptEmp.state;

  const now = Date.now();
  const sessionId = makeId('rsess');
  const attachedIds =
    params.attachCandidateIds && params.attachCandidateIds.length > 0
      ? params.attachCandidateIds
      : researchState.candidates.filter((c) => !c.sessionId).map((c) => c.id);

  const nextCandidates = researchState.candidates.map((c) =>
    attachedIds.includes(c.id)
      ? {
          ...c,
          sessionId,
          workflowTaskId: researcherTaskId,
          updatedAt: now,
        }
      : c,
  );

  const sessionCandidates = nextCandidates.filter((c) => c.sessionId === sessionId);
  const newSession: ProductResearchSession = {
    id: sessionId,
    title: cleanTitle,
    brief: cleanBrief,
    taskId: researcherTaskId,
    assignedResearcherId: actors.productResearcherId,
    managerId: actors.researchManagerId,
    directorId: actors.directorId,
    status: 'Discovering',
    targets: {
      discoveryTarget: researchState.settings.defaultDiscoveryTarget,
      deepAnalysisTarget: researchState.settings.defaultDeepAnalysisTarget,
      recommendationTarget: researchState.settings.defaultRecommendationTarget,
    },
    limits: {
      maxCandidates: researchState.settings.defaultMaxCandidates,
      maxAiCalls: params.maxAiCalls ?? researchState.settings.defaultMaxAiCalls,
      maxTokens: params.maxTokens ?? researchState.settings.defaultMaxTokens,
    },
    counters: {
      discoveredCount: sessionCandidates.length,
      analyzedCount: sessionCandidates.filter((c) => Boolean(c.dossierId)).length,
      recommendedCount: 0,
      aiCallsUsed: 0,
      tokensUsed: 0,
    },
    shortfallExplanation: '',
    selectedCandidateIds: sessionCandidates.map((c) => c.id),
    recommendedProductIds: [],
    managerReviewNotes: '',
    directorReviewNotes: '',
    ownerDecisionNotes: '',
    stopReason: null,
    appliedFeedbackIds: feedbackItems.length > 0 ? feedbackItems.map((f) => f.id) : undefined,
    approvedFeedbackContext: feedbackItems.length > 0 ? feedbackItems.map((f) => f.summary.trim()) : undefined,
    createdAt: now,
    updatedAt: now,
  };
  newSession.shortfallExplanation = computeTargetShortfallExplanation(newSession, sessionCandidates);

  return {
    ok: true,
    createdId: sessionId,
    researchState: {
      ...researchState,
      candidates: nextCandidates,
      sessions: [newSession, ...researchState.sessions],
      lastSavedAt: now,
    },
    workflowState: wf,
    message: `Sesi riset "${cleanTitle}" ditugaskan ke Product Researcher (${actors.productResearcherId}).`,
  };
}

/**
 * Bounded autonomous execution by Product Researcher:
 * - Respects maxCandidates, maxAiCalls, maxTokens, and Phase 3.3 QuotaManager
 * - Can run either deterministic scoring/dossier compilation or bounded AI-assisted analysis
 * - Stops cleanly on quota exhaustion or stop flag without losing completed results
 */
export async function runBoundedResearchBatch(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  aiState: AiSystemState;
  orgState: OrganizationState;
  provider: AiProvider;
  actorId: string;
  sessionId: string;
  useAi: boolean;
  candidateIds?: string[];
  maxBatchCount?: number;
}): Promise<ResearchMutationResult> {
  const { researchState, workflowState, aiState, orgState, provider, actorId, sessionId, useAi } = params;
  const session = researchState.sessions.find((s) => s.id === sessionId);
  if (!session) {
    return {
      ok: false,
      researchState,
      workflowState,
      aiState,
      message: 'Sesi riset tidak ditemukan.',
      error: 'Sesi riset tidak ditemukan.',
    };
  }

  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor) {
    return {
      ok: false,
      researchState,
      workflowState,
      aiState,
      message: 'Aktor tidak valid.',
      error: 'Aktor tidak valid.',
    };
  }

  // Division isolation: only Owner, Central Director, Research Manager, or assigned Product Researcher
  const allowedActor =
    actor.tier === 'owner' ||
    actor.tier === 'central_director' ||
    (actor.tier === 'division_manager' && actor.divisionId === 'div_research') ||
    actor.id === session.assignedResearcherId;
  if (!allowedActor) {
    const err = `Isolasi divisi: ${actor.name} tidak berwenang menjalankan riset produk milik Divisi Research.`;
    return { ok: false, researchState, workflowState, aiState, message: err, error: err };
  }

  if (session.status === 'Stopped') {
    const err = 'Sesi riset sedang dihentikan (Stopped). Tekan Resume Sesi sebelum melanjutkan.';
    return { ok: false, researchState, workflowState, aiState, message: err, error: err };
  }

  const scoringConfig = getActiveScoringConfig(researchState.scoringConfigs);
  let nextCandidates = [...researchState.candidates];
  let nextDossiers = [...researchState.dossiers];
  let nextAi = aiState;
  let aiCallsUsed = session.counters.aiCallsUsed;
  let tokensUsed = session.counters.tokensUsed;
  let analyzedNowCount = 0;
  let quotaPaused = false;
  let stopReason: string | null = null;

  const targetPool = nextCandidates
    .filter((c) => (c.sessionId === sessionId || session.selectedCandidateIds.includes(c.id)) && c.status !== 'Archived')
    .filter((c) => !params.candidateIds || params.candidateIds.includes(c.id))
    .slice(0, Math.min(params.maxBatchCount ?? session.targets.deepAnalysisTarget, session.limits.maxCandidates));

  for (const cand of targetPool) {
    const existingDossier = nextDossiers.find((d) => d.productId === cand.id);
    if (useAi) {
      if (aiCallsUsed >= session.limits.maxAiCalls) {
        stopReason = `Batas panggilan AI per sesi tercapai (${aiCallsUsed}/${session.limits.maxAiCalls}).`;
        break;
      }
      if (tokensUsed >= session.limits.maxTokens) {
        stopReason = `Batas token riset per sesi tercapai (${tokensUsed}/${session.limits.maxTokens}).`;
        break;
      }

      const aiRes = await analyzeProductCandidateWithAi({
        orgState,
        aiState: nextAi,
        provider,
        researcherId: session.assignedResearcherId,
        candidate: cand,
        sources: researchState.sources,
        scoringConfig,
        existingDossierId: existingDossier?.id ?? null,
        taskId: session.taskId,
      });

      nextAi = aiRes.aiState;
      if (aiRes.aiCallAttempted) {
        aiCallsUsed += 1;
        tokensUsed += aiRes.tokensUsed;
      }

      if (aiRes.quotaStopped && !aiRes.aiCallAttempted) {
        quotaPaused = true;
        stopReason = aiRes.message;
        break;
      }

      const analyzedCand: ProductCandidate = {
        ...aiRes.candidate,
        sessionId,
        workflowTaskId: session.taskId ?? aiRes.candidate.workflowTaskId,
        status:
          aiRes.candidate.status === 'Candidate' || aiRes.candidate.status === 'Revision Requested'
            ? 'Researching'
            : aiRes.candidate.status,
      };
      nextCandidates = nextCandidates.map((item) => (item.id === cand.id ? analyzedCand : item));
      nextDossiers = [
        aiRes.dossier,
        ...nextDossiers.filter((d) => d.id !== aiRes.dossier.id && d.productId !== cand.id),
      ];
      analyzedNowCount += 1;

      if (aiRes.quotaStopped) {
        quotaPaused = true;
        stopReason = aiRes.message;
        break;
      }
    } else {
      const det = buildDeterministicDossier(cand, researchState.sources, scoringConfig, {
        existingDossierId: existingDossier?.id ?? null,
        analysisMode: 'deterministic',
      });
      const analyzedCand: ProductCandidate = {
        ...det.candidate,
        sessionId,
        workflowTaskId: session.taskId ?? det.candidate.workflowTaskId,
        status:
          det.candidate.status === 'Candidate' || det.candidate.status === 'Revision Requested'
            ? 'Researching'
            : det.candidate.status,
      };
      nextCandidates = nextCandidates.map((item) => (item.id === cand.id ? analyzedCand : item));
      nextDossiers = [
        det.dossier,
        ...nextDossiers.filter((d) => d.id !== det.dossier.id && d.productId !== cand.id),
      ];
      analyzedNowCount += 1;
    }
  }

  const now = Date.now();
  const sessionCands = nextCandidates.filter((c) => c.sessionId === sessionId);
  const updatedSession: ProductResearchSession = {
    ...session,
    status: quotaPaused ? 'Quota Paused' : 'Analyzing',
    counters: {
      discoveredCount: sessionCands.length,
      analyzedCount: sessionCands.filter((c) => Boolean(c.dossierId)).length,
      recommendedCount: sessionCands.filter((c) =>
        c.status === 'Recommended' || c.status === 'Awaiting Owner Approval' || c.status === 'Approved',
      ).length,
      aiCallsUsed,
      tokensUsed,
    },
    stopReason,
    updatedAt: now,
  };
  updatedSession.shortfallExplanation = computeTargetShortfallExplanation(updatedSession, sessionCands);

  let nextWf = workflowState;
  if (session.taskId) {
    const task = nextWf.tasks.find((t) => t.taskId === session.taskId);
    if (task && (task.status === 'Assigned' || task.status === 'In Progress' || task.status === 'Revision')) {
      const pct = Math.min(
        90,
        Math.max(20, Math.round((updatedSession.counters.analyzedCount / Math.max(1, session.targets.deepAnalysisTarget)) * 90)),
      );
      const prog = submitTaskProgress(
        nextWf,
        orgState,
        session.assignedResearcherId,
        session.taskId,
        pct,
        `Product Researcher menganalisis ${analyzedNowCount} kandidat (total dossier: ${updatedSession.counters.analyzedCount}/${session.targets.deepAnalysisTarget}). ${stopReason ?? ''}`.trim(),
      );
      if (prog.ok) nextWf = prog.state;
    }
  }

  return {
    ok: !quotaPaused,
    researchState: {
      ...researchState,
      candidates: nextCandidates,
      dossiers: nextDossiers,
      sessions: researchState.sessions.map((s) => (s.id === sessionId ? updatedSession : s)),
      lastSavedAt: now,
    },
    workflowState: nextWf,
    aiState: nextAi,
    message: quotaPaused
      ? `Analisis berhenti aman karena batas kuota AI: ${stopReason} (${analyzedNowCount} produk sudah tersimpan).`
      : `Selesai menganalisis ${analyzedNowCount} kandidat produk (${useAi ? 'AI-Assisted + Provenance Guard' : 'Deterministik Rp0'}).`,
    error: quotaPaused ? (stopReason ?? 'Kuota AI habis') : undefined,
  };
}

export function stopOrResumeResearchSession(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  sessionId: string;
  action: 'stop' | 'resume';
  reason?: string;
}): ResearchMutationResult {
  const session = params.researchState.sessions.find((s) => s.id === params.sessionId);
  if (!session) {
    return {
      ok: false,
      researchState: params.researchState,
      workflowState: params.workflowState,
      message: 'Sesi riset tidak ditemukan.',
      error: 'Sesi riset tidak ditemukan.',
    };
  }
  const now = Date.now();
  const nextStatus = params.action === 'stop' ? 'Stopped' : 'Analyzing';
  const nextSession: ProductResearchSession = {
    ...session,
    status: nextStatus,
    stopReason: params.action === 'stop' ? (params.reason?.trim() || 'Dihentikan sementara oleh pengguna.') : null,
    updatedAt: now,
  };
  return {
    ok: true,
    researchState: {
      ...params.researchState,
      sessions: params.researchState.sessions.map((s) => (s.id === session.id ? nextSession : s)),
      lastSavedAt: now,
    },
    workflowState: params.workflowState,
    message: params.action === 'stop' ? 'Sesi riset dihentikan sementara (progress tersimpan).' : 'Sesi riset dilanjutkan.',
  };
}

/**
 * Step: Researcher -> Manager Divisi Research
 * Researcher submits compiled dossiers for Manager review (cannot self-approve!).
 */
export function submitResearchToManager(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  sessionId: string;
}): ResearchMutationResult {
  const { researchState, workflowState, orgState, actorId, sessionId } = params;
  const session = researchState.sessions.find((s) => s.id === sessionId);
  if (!session) {
    return { ok: false, researchState, workflowState, message: 'Sesi riset tidak ditemukan.', error: 'Not found' };
  }

  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor) {
    return { ok: false, researchState, workflowState, message: 'Aktor tidak valid.', error: 'Invalid actor' };
  }

  const sessionCands = researchState.candidates.filter((c) => c.sessionId === sessionId);
  const analyzedCands = sessionCands.filter((c) => Boolean(c.dossierId));
  if (analyzedCands.length === 0) {
    const err = 'Belum ada produk dengan Research Dossier yang siap dikirim ke Manager.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const now = Date.now();
  const ranked = [...analyzedCands].sort((a, b) => b.scoreResult.totalScore - a.scoreResult.totalScore);
  const nextCandidates = researchState.candidates.map((c) =>
    c.sessionId === sessionId && c.dossierId && c.status !== 'Approved' && c.status !== 'Awaiting Owner Approval'
      ? { ...c, status: 'Under Review' as const, updatedAt: now }
      : c,
  );

  const updatedSession: ProductResearchSession = {
    ...session,
    status: 'Manager Review',
    shortfallExplanation: computeTargetShortfallExplanation(session, nextCandidates.filter((c) => c.sessionId === sessionId)),
    updatedAt: now,
  };

  let nextWf = workflowState;
  if (session.taskId) {
    const t = nextWf.tasks.find((item) => item.taskId === session.taskId);
    if (t && (t.status === 'In Progress' || t.status === 'Revision')) {
      const summary = [
        `Laporan Research Dossier oleh ${actor.name}:`,
        `- Kandidat ditemukan: ${sessionCands.length} (target ${session.targets.discoveryTarget})`,
        `- Dianalisis mendalam: ${analyzedCands.length} (target ${session.targets.deepAnalysisTarget})`,
        `- Top kandidat saat ini: ${ranked.slice(0, 3).map((r) => `${r.name} (${r.scoreResult.totalScore}/100)`).join('; ')}`,
        `- Catatan gap target: ${updatedSession.shortfallExplanation}`,
      ].join('\n');
      const sub = submitTaskResult(nextWf, orgState, session.assignedResearcherId, session.taskId, summary, {
        name: `Research_Dossier_Batch_${session.id.slice(-6)}.json`,
        kind: 'Research Dossier Batch',
        sizeLabel: `${analyzedCands.length} Dossier`,
      });
      if (sub.ok) nextWf = sub.state;
    }
  }

  return {
    ok: true,
    researchState: {
      ...researchState,
      candidates: nextCandidates,
      sessions: researchState.sessions.map((s) => (s.id === sessionId ? updatedSession : s)),
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `${analyzedCands.length} kandidat diserahkan ke Manager Divisi Research untuk review.`,
  };
}

/**
 * Step: Manager Divisi Research -> Direktur Pusat
 * Manager selects top recommendations (target 3 or actual available) and forwards to Direktur Pusat.
 */
export function managerReviewAndForwardToDirector(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  sessionId: string;
  recommendedProductIds: string[];
  reviewNotes: string;
}): ResearchMutationResult {
  const { researchState, workflowState, orgState, actorId, sessionId, recommendedProductIds, reviewNotes } = params;
  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor) {
    return { ok: false, researchState, workflowState, message: 'Aktor tidak valid.', error: 'Invalid actor' };
  }

  if (actor.tier === 'employee') {
    const err = 'Akses ditolak: Product Researcher tidak boleh mereview atau menyetujui risetnya sendiri.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }
  if (actor.tier === 'division_manager' && actor.divisionId !== 'div_research') {
    const err = 'Akses ditolak: Hanya Manager Divisi Research (atau Direktur Pusat/Owner) yang dapat mereview riset divisi ini.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const session = researchState.sessions.find((s) => s.id === sessionId);
  if (!session) {
    return { ok: false, researchState, workflowState, message: 'Sesi riset tidak ditemukan.', error: 'Not found' };
  }

  const cleanPicked = recommendedProductIds.filter((id) =>
    researchState.candidates.some((c) => c.id === id && Boolean(c.dossierId)),
  );
  if (cleanPicked.length === 0) {
    const err = 'Pilih minimal 1 kandidat yang sudah memiliki Research Dossier untuk direkomendasikan ke Direktur Pusat.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const now = Date.now();
  const nextCandidates = researchState.candidates.map((c) => {
    if (cleanPicked.includes(c.id)) {
      return { ...c, status: 'Recommended' as const, updatedAt: now };
    }
    return c;
  });

  const sessionCands = nextCandidates.filter((c) => c.sessionId === sessionId);
  const updatedSession: ProductResearchSession = {
    ...session,
    status: 'Director Review',
    recommendedProductIds: cleanPicked,
    managerReviewNotes: reviewNotes.trim() || `Manager Research merekomendasikan ${cleanPicked.length} produk terbaik ke Direktur Pusat.`,
    counters: {
      ...session.counters,
      recommendedCount: cleanPicked.length,
    },
    shortfallExplanation: computeTargetShortfallExplanation(session, sessionCands),
    updatedAt: now,
  };

  let nextWf = workflowState;
  if (session.taskId) {
    const t = nextWf.tasks.find((item) => item.taskId === session.taskId);
    if (t && t.status === 'Under Review') {
      const rev = reviewTaskSubmission(
        nextWf,
        orgState,
        actor.id,
        session.taskId,
        'Approved',
        updatedSession.managerReviewNotes,
      );
      if (rev.ok) nextWf = rev.state;
    }
  }

  return {
    ok: true,
    researchState: {
      ...researchState,
      candidates: nextCandidates,
      sessions: researchState.sessions.map((s) => (s.id === sessionId ? updatedSession : s)),
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `${cleanPicked.length} produk direkomendasikan oleh Manager dan diteruskan ke Direktur Pusat.`,
  };
}

/**
 * Step: Direktur Pusat -> Owner Approval Center
 * Escalates recommended Shopee product(s) to Owner (`product_approval` gate).
 */
export function directorSubmitRecommendationsToOwner(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  sessionId?: string | null;
  productIds: string[];
  directorNotes: string;
}): ResearchMutationResult {
  const { researchState, workflowState, orgState, actorId, productIds, directorNotes } = params;
  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || (actor.tier !== 'central_director' && actor.tier !== 'owner')) {
    const err = 'Hanya Direktur Pusat (atau Owner) yang dapat mengajukan rekomendasi produk resmi ke Owner Approval Center.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const targetProducts = researchState.candidates.filter(
    (c) => productIds.includes(c.id) && Boolean(c.dossierId),
  );
  if (targetProducts.length === 0) {
    const err = 'Pilih minimal 1 kandidat produk yang sudah memiliki Research Dossier lengkap.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  let nextWf = workflowState;
  let nextCandidates = [...researchState.candidates];
  let nextApprovalRecords = [...researchState.approvalRecords];
  const now = Date.now();
  const actors = findResearchHierarchyActors(orgState);

  for (const prod of targetProducts) {
    const existingPending = nextApprovalRecords.find(
      (a) => a.productId === prod.id && a.status === 'Pending',
    );
    if (existingPending) continue;

    // Ensure there is a real workflow task backing this product's product_approval request
    let taskIdForApproval = prod.workflowTaskId;
    if (!taskIdForApproval || !nextWf.tasks.some((t) => t.taskId === taskIdForApproval)) {
      const createdTask = createTask(nextWf, orgState, actor.id, {
        title: `Proposal Produk Shopee: ${prod.name}`,
        description: `Pengajuan produk hasil riset ke Owner.\nSkor: ${prod.scoreResult.totalScore}/100 | Kelengkapan: ${prod.scoreResult.dataCompleteness}% | Confidence: ${prod.scoreResult.confidenceLevel}.\n${directorNotes}`,
        taskType: 'product_proposal',
        divisionId: 'div_research',
        assignedTo: actors.researchManagerId ?? actor.id,
        linkedProductId: prod.id,
        priority: 'High',
        expectedOutput: `Persetujuan Owner untuk produk "${prod.name}".`,
      });
      if (!createdTask.ok || !createdTask.createdId) {
        return {
          ok: false,
          researchState,
          workflowState: nextWf,
          message: createdTask.error ?? 'Gagal membuat task pengajuan produk.',
          error: createdTask.error,
        };
      }
      nextWf = createdTask.state;
      taskIdForApproval = createdTask.createdId;
    }

    const reqApr = requestApproval(nextWf, orgState, actor.id, {
      taskId: taskIdForApproval,
      type: 'product_approval',
      title: `Shopee Product Approval: ${prod.name}`,
      summary: `${prod.scoreResult.recommendationReason} ${directorNotes ? `Catatan Direktur Pusat: ${directorNotes}` : ''}`.trim(),
    });
    if (!reqApr.ok || !reqApr.createdId) {
      return {
        ok: false,
        researchState,
        workflowState: nextWf,
        message: reqApr.error ?? `Gagal mengajukan persetujuan untuk ${prod.name}.`,
        error: reqApr.error,
      };
    }
    nextWf = reqApr.state;

    const approvalRecord: ProductApprovalRecord = {
      id: makeId('papr'),
      productId: prod.id,
      sessionId: prod.sessionId ?? params.sessionId ?? null,
      dossierId: prod.dossierId,
      workflowTaskId: taskIdForApproval,
      workflowApprovalId: reqApr.createdId,
      productName: prod.name,
      category: prod.category,
      totalScore: prod.scoreResult.totalScore,
      dataCompleteness: prod.scoreResult.dataCompleteness,
      confidenceLevel: prod.scoreResult.confidenceLevel,
      recommendationReason: prod.scoreResult.recommendationReason,
      status: 'Pending',
      requestedBy: actor.id,
      requestedAt: now,
      reviewedByManager: actors.researchManagerId,
      reviewedByDirector: actor.id,
      decidedBy: null,
      decidedAt: null,
      decisionNotes: '',
    };
    nextApprovalRecords = [approvalRecord, ...nextApprovalRecords];

    nextCandidates = nextCandidates.map((c) =>
      c.id === prod.id
        ? {
            ...c,
            status: 'Awaiting Owner Approval',
            workflowTaskId: taskIdForApproval,
            workflowApprovalId: reqApr.createdId ?? null,
            updatedAt: now,
          }
        : c,
    );
  }

  let nextSessions = researchState.sessions;
  if (params.sessionId) {
    nextSessions = researchState.sessions.map((s) =>
      s.id === params.sessionId
        ? {
            ...s,
            status: 'Awaiting Owner Approval',
            directorReviewNotes: directorNotes.trim() || 'Direktur Pusat meneruskan rekomendasi terbaik ke Owner.',
            updatedAt: now,
          }
        : s,
    );
  }

  nextWf = {
    ...nextWf,
    activityLogs: [
      {
        id: makeId('log_rec'),
        timestamp: now,
        actorId: actor.id,
        actorName: actor.name,
        actorTier: actor.tier,
        divisionId: 'div_research',
        taskId: null,
        approvalId: null,
        activityType: 'research_recommendation_sent',
        summary: `${actor.name} mengirim ${targetProducts.length} rekomendasi produk ke Owner Approval Center`,
        details: targetProducts.map((p) => p.name).join(', '),
      },
      ...nextWf.activityLogs,
    ],
  };

  return {
    ok: true,
    researchState: {
      ...researchState,
      candidates: nextCandidates,
      sessions: nextSessions,
      approvalRecords: nextApprovalRecords,
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `${targetProducts.length} rekomendasi produk dikirim ke Owner Approval Center (status: Awaiting Owner Approval).`,
  };
}

/**
 * Step: Owner Final Decision Gate (Approve / Reject / Request Revision / Select Another Product)
 * Strictly blocked for Product Researcher, Division Manager, and Central Director.
 */
export function decideProductApprovalOwnerOnly(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  productId: string;
  decision: Exclude<ApprovalStatus, 'Pending'> | 'Select Another';
  decisionNotes: string;
  alternativeProductId?: string;
}): ResearchMutationResult {
  const { researchState, workflowState, orgState, actorId, productId, decision, decisionNotes } = params;
  const gateCheck = canGrantOwnerApproval(orgState, actorId, 'product_approval');
  if (!gateCheck.allowed) {
    return {
      ok: false,
      researchState,
      workflowState,
      message: gateCheck.reason ?? 'Hanya Owner yang berwenang memutuskan persetujuan produk.',
      error: gateCheck.reason,
    };
  }

  const candidate = researchState.candidates.find((c) => c.id === productId);
  if (!candidate) {
    return { ok: false, researchState, workflowState, message: 'Produk tidak ditemukan.', error: 'Not found' };
  }

  const now = Date.now();
  const cleanNotes = decisionNotes.trim();
  if (!cleanNotes && decision !== 'Approved') {
    const err = 'Catatan keputusan wajib diisi saat menolak, meminta revisi, atau memilih produk lain.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  if (decision === 'Select Another') {
    if (!params.alternativeProductId) {
      const err = 'Pilih kandidat produk pengganti terlebih dahulu.';
      return { ok: false, researchState, workflowState, message: err, error: err };
    }
    const alt = researchState.candidates.find((c) => c.id === params.alternativeProductId && Boolean(c.dossierId));
    if (!alt) {
      const err = 'Produk pengganti harus sudah memiliki Research Dossier.';
      return { ok: false, researchState, workflowState, message: err, error: err };
    }

    // Mark prior approval record as Superseded / Rejected in workflow, then escalate & await/approve alternative cleanly
    let nextWf = workflowState;
    const prevRecord = researchState.approvalRecords.find(
      (a) => a.productId === productId && (a.status === 'Pending' || a.status === 'Approved'),
    );
    if (prevRecord) {
      const rej = decideApproval(
        nextWf,
        orgState,
        actorId,
        prevRecord.workflowApprovalId,
        'Rejected',
        cleanNotes || `Diganti oleh Owner ke kandidat lain: ${alt.name}`,
      );
      if (rej.ok) nextWf = rej.state;
    }

    let workingResearch: ResearchState = {
      ...researchState,
      candidates: researchState.candidates.map((c) =>
        c.id === productId ? { ...c, status: 'Archived', updatedAt: now } : c,
      ),
      approvalRecords: researchState.approvalRecords.map((a) =>
        a.productId === productId ? { ...a, status: 'Superseded', decidedBy: actorId, decidedAt: now, decisionNotes: cleanNotes } : a,
      ),
    };

    const escalated = directorSubmitRecommendationsToOwner({
      researchState: workingResearch,
      workflowState: nextWf,
      orgState,
      actorId,
      sessionId: alt.sessionId,
      productIds: [alt.id],
      directorNotes: `Dipilih sebagai pengganti "${candidate.name}" oleh Owner: ${cleanNotes}`,
    });
    if (!escalated.ok) return escalated;

    return {
      ...escalated,
      message: `Owner mengganti pilihan dari "${candidate.name}" ke "${alt.name}" (menunggu keputusan final Approve).`,
    };
  }

  const approvalRec = researchState.approvalRecords.find(
    (a) => a.productId === productId && a.status === 'Pending',
  ) ?? researchState.approvalRecords.find((a) => a.productId === productId);

  let nextWf = workflowState;
  if (approvalRec) {
    const wfDec = decideApproval(
      nextWf,
      orgState,
      actorId,
      approvalRec.workflowApprovalId,
      decision,
      cleanNotes || `Keputusan Owner: ${decision}`,
    );
    if (!wfDec.ok) {
      return {
        ok: false,
        researchState,
        workflowState,
        message: wfDec.error ?? 'Gagal mencatat keputusan approval di workflow.',
        error: wfDec.error,
      };
    }
    nextWf = wfDec.state;
  } else if (decision === 'Approved') {
    const err = 'Produk harus diajukan resmi ke Owner Approval Center terlebih dahulu sebelum disetujui.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const nextCandidateStatus: ProductCandidate['status'] =
    decision === 'Approved'
      ? 'Approved'
      : decision === 'Rejected'
        ? 'Rejected'
        : 'Revision Requested';

  const nextCandidates = researchState.candidates.map((c) =>
    c.id === productId ? { ...c, status: nextCandidateStatus, updatedAt: now } : c,
  );
  const nextApprovalRecords = researchState.approvalRecords.map((a) =>
    approvalRec && a.id === approvalRec.id
      ? {
          ...a,
          status: decision,
          decidedBy: actorId,
          decidedAt: now,
          decisionNotes: cleanNotes || `${decision} oleh Owner.`,
        }
      : a,
  );
  const nextSessions = researchState.sessions.map((s) =>
    s.id === candidate.sessionId
      ? {
          ...s,
          status: decision === 'Approved' ? ('Completed' as const) : decision === 'Revision Requested' ? ('Analyzing' as const) : s.status,
          ownerDecisionNotes: cleanNotes || `${decision} oleh Owner.`,
          updatedAt: now,
        }
      : s,
  );

  return {
    ok: true,
    researchState: {
      ...researchState,
      candidates: nextCandidates,
      sessions: nextSessions,
      approvalRecords: nextApprovalRecords,
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `Owner memutuskan "${candidate.name}": ${decision}.`,
  };
}

/**
 * Business-logic gate enforcing Phase 3.4 & Phase 3.5 Refinement mandatory Owner approval rule:
 * NO product (neither Research nor Manual) may enter Content Production or AI Writing unless Approved by Owner.
 * - Research Product requires Research Dossier + Owner Product Approval.
 * - Manual Product skips Research Passed / Dossier requirement, but STILL strictly requires Owner Product Approval.
 */
export function canProductEnterContentProduction(
  researchState: ResearchState,
  workflowState: WorkflowState,
  orgState: OrganizationState,
  productId: string,
): { allowed: boolean; workflowApprovalId?: string; productSource?: 'research' | 'manual'; reason: string } {
  const candidate = researchState.candidates.find((c) => c.id === productId);
  if (!candidate) {
    return { allowed: false, reason: 'Kandidat produk tidak ditemukan.' };
  }

  const productSource: 'research' | 'manual' = candidate.productSource ?? 'research';

  if (candidate.status !== 'Approved') {
    return {
      allowed: false,
      productSource,
      reason: `Produksi konten ditolak: status produk "${candidate.name}" saat ini adalah "${candidate.status}". Produk wajib disetujui Owner terlebih dahulu.`,
    };
  }

  if (productSource === 'research' && !candidate.dossierId) {
    return {
      allowed: false,
      productSource,
      reason: `Produksi konten ditolak: produk riset "${candidate.name}" belum memiliki Research Dossier Phase 3.4 yang lengkap.`,
    };
  }

  const prodApproval = researchState.approvalRecords.find(
    (a) => a.productId === productId && a.status === 'Approved' && a.decidedBy === orgState.owner.id,
  );
  const wfApproval = prodApproval
    ? workflowState.approvals.find(
        (a) =>
          a.id === prodApproval.workflowApprovalId &&
          a.type === 'product_approval' &&
          a.status === 'Approved' &&
          a.decidedByTier === 'owner' &&
          a.decidedBy === orgState.owner.id,
      )
    : undefined;

  if (!prodApproval || !wfApproval) {
    return {
      allowed: false,
      productSource,
      reason:
        'Produksi konten ditolak: belum ada catatan Owner Product Approval yang sah pada Approval Center.',
    };
  }

  return {
    allowed: true,
    productSource,
    workflowApprovalId: wfApproval.id,
    reason:
      productSource === 'manual'
        ? 'Manual Shopee Product memiliki persetujuan Owner yang sah untuk masuk ke antrean produksi konten.'
        : 'Produk riset memiliki Research Dossier dan persetujuan Owner yang sah untuk masuk ke antrean produksi konten.',
  };
}

export function createContentProductionForApprovedProduct(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  productId: string;
  assigneeId?: string;
}): ResearchMutationResult {
  const { researchState, workflowState, orgState, actorId, productId } = params;
  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || (actor.tier !== 'owner' && actor.tier !== 'central_director')) {
    const err = 'Hanya Owner atau Direktur Pusat yang dapat meneruskan produk terverifikasi ke divisi Creative/Content.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const gate = canProductEnterContentProduction(researchState, workflowState, orgState, productId);
  if (!gate.allowed || !gate.workflowApprovalId) {
    return {
      ok: false,
      researchState,
      workflowState,
      message: gate.reason,
      error: gate.reason,
    };
  }

  const candidate = researchState.candidates.find((c) => c.id === productId)!;
  const sourceLabel = gate.productSource === 'manual' ? 'Manual Product (Input Owner)' : 'Research Product (Phase 3.4)';
  const targetAssignee =
    params.assigneeId ??
    orgState.employees.find((e) => e.divisionId === 'div_creative' && e.roleTier === 'division_manager' && e.isActive)?.id ??
    'sora';

  const res = createTask(workflowState, orgState, actorId, {
    title: `[Brief Konten] ${candidate.name}`,
    description: `Brief produksi konten setelah Owner menyetujui produk "${candidate.name}" (${candidate.category}) melalui jalur ${sourceLabel}. Catatan: tetap memerlukan Owner Publication Approval sebelum rilis.`,
    taskType: 'content_production',
    divisionId: 'div_creative',
    assignedTo: targetAssignee,
    priority: 'High',
    expectedOutput:
      gate.productSource === 'manual'
        ? 'Draf brief/konten berdasarkan data Manual Product Owner-approved (menunggu Owner publication approval).'
        : 'Draf brief/konten berdasarkan Research Dossier (menunggu Owner publication approval).',
    linkedProductApprovalId: gate.workflowApprovalId,
    linkedProductId: candidate.id,
  });

  if (!res.ok) {
    return {
      ok: false,
      researchState,
      workflowState,
      message: res.error ?? 'Gagal membuat task produksi konten.',
      error: res.error,
    };
  }

  return {
    ok: true,
    createdId: res.createdId,
    researchState,
    workflowState: res.state,
    message: `Produk "${candidate.name}" (${sourceLabel}) yang sudah disetujui Owner diteruskan ke divisi Creative sebagai brief produksi.`,
  };
}
