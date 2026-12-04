import { AiProvider } from '../../ai/providers/aiProvider';
import { AiSystemState } from '../../ai/types';
import { OrganizationState } from '../../organization/types';
import { ResearchState } from '../../research/types';
import { canProductEnterContentProduction } from '../../research/logic/researchWorkflowBridge';
import { canGrantOwnerApproval, resolveActorIdentity } from '../../workflow/logic/permissions';
import {
  createTask,
  decideApproval,
  requestApproval,
  submitTaskResult,
} from '../../workflow/logic/workflowService';
import { ActivityLogEntry, WorkflowState } from '../../workflow/types';
import { WRITER_PERSONA_SPECS } from '../data/writerPersonas';
import {
  ContentBrief,
  ContentDraft,
  ContentProject,
  ContentProductionState,
  QualityCriterionKey,
  QualityReviewDecision,
} from '../types';
import { generateParallelWriterDrafts, reviseContentDraft } from './aiWritingEngine';
import { createContentBrief } from './contentBriefEngine';
import { compareContentDrafts, reviewContentDraft } from './contentQualityEngine';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface ContentMutationResult {
  ok: boolean;
  contentState: ContentProductionState;
  workflowState: WorkflowState;
  aiState?: AiSystemState;
  message: string;
  error?: string;
  createdId?: string;
}

function appendActivityLog(
  wf: WorkflowState,
  entry: Omit<ActivityLogEntry, 'id' | 'timestamp'>,
  now = Date.now(),
): WorkflowState {
  return {
    ...wf,
    activityLogs: [
      {
        id: makeId('log_cnt'),
        timestamp: now,
        ...entry,
      },
      ...wf.activityLogs,
    ],
    lastSavedAt: now,
  };
}

export function findContentHierarchyActors(org: OrganizationState): {
  ownerId: string;
  directorId: string | null;
  contentManagerId: string | null;
  writerIds: ('writer_1' | 'writer_2' | 'writer_3')[];
} {
  const director = org.employees.find((e) => e.roleTier === 'central_director' && e.isActive);
  const contentMgr = org.employees.find(
    (e) => e.divisionId === 'div_creative' && e.roleTier === 'division_manager' && e.isActive,
  );
  const writerIds = WRITER_PERSONA_SPECS.map((s) => s.employeeId).filter((id) =>
    org.employees.some((e) => e.id === id && e.isActive),
  );

  return {
    ownerId: org.owner.id,
    directorId: director?.id ?? null,
    contentManagerId: contentMgr?.id ?? null,
    writerIds: writerIds.length > 0 ? writerIds : ['writer_1', 'writer_2', 'writer_3'],
  };
}

function upsertDraft(list: ContentDraft[], next: ContentDraft): ContentDraft[] {
  const exists = list.some((d) => d.id === next.id);
  if (exists) {
    return list.map((d) => (d.id === next.id ? next : d));
  }
  const sameSlot = list.find(
    (d) => d.projectId === next.projectId && d.writerId === next.writerId,
  );
  if (sameSlot) {
    return list.map((d) => (d.id === sameSlot.id ? next : d));
  }
  return [next, ...list];
}

/**
 * Step 1-2: Owner picks an Owner-approved Shopee product, and Central Director delegates
 * the Content Production Project to Content Manager (Sora Takahashi).
 * Strict gate: unapproved/rejected/pending products are hard-blocked.
 */
export function startContentProjectFromApprovedProduct(params: {
  contentState: ContentProductionState;
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  productId: string;
}): ContentMutationResult {
  const { contentState, researchState, workflowState, orgState, actorId, productId } = params;
  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || (actor.tier !== 'owner' && actor.tier !== 'central_director')) {
    const error =
      'Hanya Owner atau Central Director yang berhak memulai proyek produksi konten dari produk hasil riset.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const gate = canProductEnterContentProduction(researchState, workflowState, orgState, productId);
  if (!gate.allowed || !gate.workflowApprovalId) {
    const loggedWf = appendActivityLog(workflowState, {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: null,
      approvalId: null,
      activityType: 'content_publish_blocked',
      summary: `Proyek konten ditolak: produk belum memiliki Owner Product Approval`,
      details: gate.reason,
    });
    return {
      ok: false,
      contentState,
      workflowState: loggedWf,
      message: gate.reason,
      error: gate.reason,
    };
  }

  const candidate = researchState.candidates.find((c) => c.id === productId)!;
  const hierarchy = findContentHierarchyActors(orgState);
  if (!hierarchy.contentManagerId) {
    const error = 'Content Manager tidak ditemukan pada divisi Creative & Content Studio.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const now = Date.now();
  const projectId = makeId('cproj');

  // Ensure Central Director coordinates task delegation toward Content Manager
  const delegatorActorId =
    actor.tier === 'central_director' ? actor.id : (hierarchy.directorId ?? actor.id);

  const taskRes = createTask(workflowState, orgState, delegatorActorId, {
    title: `[Produksi Konten] ${candidate.name}`,
    description: `Proyek produksi konten Phase 3.5 untuk produk Shopee Affiliate yang telah disetujui Owner (${candidate.name}). Wajib melalui Content Brief, penulisan paralel terisolasi 3 Writer, Quality Review 10 kategori, review Central Director, dan persetujuan akhir Owner.`,
    taskType: 'content_production',
    divisionId: 'div_creative',
    assignedTo: hierarchy.contentManagerId,
    priority: 'High',
    expectedOutput:
      'Content Brief, 3 draf Threads aff_1 (5-7 post), laporan Quality Review & perbandingan draf, siap diajukan ke Owner.',
    linkedProductApprovalId: gate.workflowApprovalId,
    linkedProductId: candidate.id,
  });

  if (!taskRes.ok || !taskRes.createdId) {
    return {
      ok: false,
      contentState,
      workflowState,
      message: taskRes.error ?? 'Gagal membuat task produksi konten.',
      error: taskRes.error,
    };
  }

  const productSource = candidate.productSource ?? 'research';
  const project: ContentProject = {
    id: projectId,
    productId: candidate.id,
    productSource,
    productName: candidate.name,
    productCategory: candidate.category,
    dossierId: candidate.dossierId,
    workflowApprovalId: gate.workflowApprovalId,
    workflowTaskId: taskRes.createdId,
    writerTaskIds: {},
    briefId: null,
    assignedWriterIds: hierarchy.writerIds,
    status: 'Draft Brief',
    draftIds: [],
    latestSimilarityReportId: null,
    selectedDraftId: null,
    managerReviewNotes: '',
    directorReviewNotes: '',
    ownerDecision: null,
    ownerDecisionBy: null,
    ownerDecisionAt: null,
    ownerDecisionNotes: '',
    readyForManualPublish: false,
    manualPublishMarkedAt: null,
    manualPublishMarkedBy: null,
    createdByActorId: actor.id,
    createdAt: now,
    updatedAt: now,
  };

  const nextWf = appendActivityLog(
    taskRes.state,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: taskRes.createdId,
      approvalId: gate.workflowApprovalId,
      activityType: 'content_project_created',
      summary: `${actor.name} memulai proyek konten untuk produk Owner-approved "${candidate.name}"`,
      details: `Proyek ${projectId} diarahkan ke Content Manager (${hierarchy.contentManagerId}).`,
    },
    now,
  );

  return {
    ok: true,
    createdId: projectId,
    contentState: {
      ...contentState,
      projects: [project, ...contentState.projects],
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `Proyek produksi konten "${candidate.name}" dibuat dalam status Draft Brief.`,
  };
}

/**
 * Step 3: Content Manager creates the structured Content Brief before assigning Writers.
 */
export function createProjectBriefByManager(params: {
  contentState: ContentProductionState;
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  projectId: string;
  targetAudience?: string;
  managerEditorialNotes?: string;
  customForbiddenClaims?: string[];
  approvedFeedback?: { id: string; summary: string }[];
}): ContentMutationResult {
  const {
    contentState,
    researchState,
    workflowState,
    orgState,
    actorId,
    projectId,
    targetAudience,
    managerEditorialNotes,
    customForbiddenClaims,
    approvedFeedback,
  } = params;

  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || actor.tier === 'employee') {
    const error = 'Hanya Content Manager, Central Director, atau Owner yang dapat membuat Content Brief.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const project = contentState.projects.find((p) => p.id === projectId);
  if (!project) {
    const error = 'Proyek konten tidak ditemukan.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const briefRes = createContentBrief({
    projectId: project.id,
    productId: project.productId,
    actorId: actor.id,
    researchState,
    workflowState,
    orgState,
    targetAudience,
    managerEditorialNotes,
    customForbiddenClaims,
    approvedFeedback,
  });

  if (!briefRes.ok || !briefRes.brief) {
    return {
      ok: false,
      contentState,
      workflowState,
      message: briefRes.error ?? 'Gagal menyusun Content Brief.',
      error: briefRes.error,
    };
  }

  const now = Date.now();
  const brief: ContentBrief = briefRes.brief;
  const nextBriefs = [
    brief,
    ...contentState.briefs.filter((b) => b.projectId !== project.id),
  ];

  const nextProjects = contentState.projects.map((p) =>
    p.id === project.id
      ? {
          ...p,
          briefId: brief.id,
          status: 'Awaiting Assignment' as const,
          updatedAt: now,
        }
      : p,
  );

  const nextWf = appendActivityLog(
    workflowState,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: project.workflowTaskId,
      approvalId: project.workflowApprovalId,
      activityType: 'content_brief_created',
      summary: `${actor.name} menyelesaikan Content Brief untuk "${project.productName}"`,
      details: `${brief.verifiedProductFacts.filter((f) => f.isAvailable).length} fakta terverifikasi & ${brief.unknownProductFields.length} kolom ditandai tidak tersedia.`,
    },
    now,
  );

  return {
    ok: true,
    createdId: brief.id,
    contentState: {
      ...contentState,
      projects: nextProjects,
      briefs: nextBriefs,
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `Content Brief untuk "${project.productName}" siap ditugaskan ke 3 Writer.`,
  };
}

/**
 * Step 4: Content Manager assigns the Content Brief to Writer 1, Writer 2, and Writer 3.
 */
export function assignBriefToThreeWriters(params: {
  contentState: ContentProductionState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  projectId: string;
  writerIds?: ('writer_1' | 'writer_2' | 'writer_3')[];
}): ContentMutationResult {
  const { contentState, workflowState, orgState, actorId, projectId } = params;
  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || actor.tier === 'employee') {
    const error = 'Hanya Content Manager, Central Director, atau Owner yang dapat menugaskan Writer.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const project = contentState.projects.find((p) => p.id === projectId);
  if (!project) {
    const error = 'Proyek konten tidak ditemukan.';
    return { ok: false, contentState, workflowState, message: error, error };
  }
  if (!project.briefId) {
    const error = 'Content Brief wajib dibuat terlebih dahulu sebelum menugaskan para Writer.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const targetWriters =
    params.writerIds && params.writerIds.length > 0
      ? params.writerIds
      : findContentHierarchyActors(orgState).writerIds;

  let nextWf = workflowState;
  const writerTaskIds: Record<string, string> = { ...project.writerTaskIds };
  const now = Date.now();

  for (const wid of targetWriters) {
    if (!writerTaskIds[wid]) {
      const emp = orgState.employees.find((e) => e.id === wid);
      const tRes = createTask(nextWf, orgState, actor.id, {
        title: `[Threads aff_1] ${project.productName} — ${emp?.title ?? wid}`,
        description: `Penulisan draf Threads series 5-7 post secara terisolasi mengikuti Content Brief ${project.briefId} dan standar aff_1.`,
        taskType: 'content_production',
        divisionId: 'div_creative',
        assignedTo: wid,
        parentTaskId: project.workflowTaskId,
        priority: 'High',
        expectedOutput: 'Draf Threads aff_1 lengkap (5-7 post) sesuai sudut pandang persona.',
        linkedProductApprovalId: project.workflowApprovalId,
        linkedProductId: project.productId,
      });
      if (tRes.ok && tRes.createdId) {
        nextWf = tRes.state;
        writerTaskIds[wid] = tRes.createdId;
      }
    }
  }

  const nextProjects = contentState.projects.map((p) =>
    p.id === project.id
      ? {
          ...p,
          assignedWriterIds: targetWriters,
          writerTaskIds,
          status: 'Assigned' as const,
          updatedAt: now,
        }
      : p,
  );

  return {
    ok: true,
    contentState: {
      ...contentState,
      projects: nextProjects,
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `Brief ditugaskan ke ${targetWriters.length} AI Writer (${targetWriters.join(', ')}).`,
  };
}

/**
 * Step 5: Execute all assigned Writers in parallel with strict peer draft isolation.
 */
export async function executeWritersParallel(params: {
  contentState: ContentProductionState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  aiState: AiSystemState;
  actorId: string;
  projectId: string;
  providerForWriter: (writerId: 'writer_1' | 'writer_2' | 'writer_3') => AiProvider;
  writerIds?: ('writer_1' | 'writer_2' | 'writer_3')[];
}): Promise<ContentMutationResult> {
  const {
    contentState,
    workflowState,
    orgState,
    aiState,
    actorId,
    projectId,
    providerForWriter,
    writerIds,
  } = params;

  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor) {
    const error = 'Aktor tidak dikenal atau nonaktif.';
    return { ok: false, contentState, workflowState, aiState, message: error, error };
  }

  const project = contentState.projects.find((p) => p.id === projectId);
  if (!project) {
    const error = 'Proyek konten tidak ditemukan.';
    return { ok: false, contentState, workflowState, aiState, message: error, error };
  }
  const brief = contentState.briefs.find((b) => b.id === project.briefId);
  if (!brief) {
    const error = 'Content Brief proyek belum dibuat.';
    return { ok: false, contentState, workflowState, aiState, message: error, error };
  }

  const ownerProductApproval = workflowState.approvals.find(
    (a) =>
      a.id === project.workflowApprovalId &&
      a.type === 'product_approval' &&
      a.status === 'Approved' &&
      a.decidedByTier === 'owner' &&
      a.decidedBy === orgState.owner.id,
  );
  if (!ownerProductApproval) {
    const error =
      'AI Writing Engine diblokir: produk belum memiliki Owner Product Approval yang sah (berlaku untuk Research maupun Manual Product).';
    const loggedWf = appendActivityLog(workflowState, {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: project.workflowTaskId,
      approvalId: project.workflowApprovalId,
      activityType: 'content_publish_blocked',
      summary: `Eksekusi AI Writer diblokir untuk "${project.productName}"`,
      details: error,
    });
    return { ok: false, contentState, workflowState: loggedWf, aiState, message: error, error };
  }

  const execRes = await generateParallelWriterDrafts({
    project,
    brief,
    orgState,
    aiState,
    providerForWriter,
    existingDrafts: contentState.drafts,
    writerIds,
  });

  const now = Date.now();
  let nextDrafts = contentState.drafts;
  for (const d of execRes.drafts) {
    nextDrafts = upsertDraft(nextDrafts, d);
  }

  const projectDrafts = nextDrafts.filter((d) => d.projectId === project.id);
  const completedCount = projectDrafts.filter(
    (d) => d.status !== 'Failed' && d.status !== 'Pending' && d.threadPosts.length >= 5,
  ).length;
  const failedCount = projectDrafts.filter((d) => d.status === 'Failed').length;

  const nextStatus =
    completedCount >= project.assignedWriterIds.length && failedCount === 0
      ? ('Awaiting Manager Review' as const)
      : completedCount > 0
        ? ('Partially Completed' as const)
        : ('Assigned' as const);

  let nextSimilarityReports = contentState.similarityReports;
  let latestSimilarityReportId = project.latestSimilarityReportId;
  if (completedCount >= 2) {
    const report = compareContentDrafts(project.id, projectDrafts);
    nextSimilarityReports = [
      report,
      ...contentState.similarityReports.filter((r) => r.projectId !== project.id),
    ];
    latestSimilarityReportId = report.id;
  }

  const nextProjects = contentState.projects.map((p) =>
    p.id === project.id
      ? {
          ...p,
          status: nextStatus,
          draftIds: projectDrafts.map((d) => d.id),
          latestSimilarityReportId,
          updatedAt: now,
        }
      : p,
  );

  const summary =
    execRes.partialFailure
      ? `Penulisan paralel selesai sebagian (${execRes.succeededWriterIds.length} berhasil, ${execRes.failedWriterIds.length} gagal)`
      : execRes.succeededWriterIds.length > 0
        ? `Ketiga/semua ${execRes.succeededWriterIds.length} Writer menyelesaikan draf Threads terisolasi untuk "${project.productName}"`
        : `Penulisan draf gagal untuk seluruh Writer terpilih`;

  const nextWf = appendActivityLog(
    workflowState,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: project.workflowTaskId,
      approvalId: project.workflowApprovalId,
      activityType: 'content_draft_generated',
      summary,
      details:
        Object.keys(execRes.errorsByWriter).length > 0
          ? `Berhasil: [${execRes.succeededWriterIds.join(', ')}] | Gagal: ${JSON.stringify(execRes.errorsByWriter)}`
          : `Model: gemini-3.1-flash-lite | Berhasil: [${execRes.succeededWriterIds.join(', ')}]`,
    },
    now,
  );

  return {
    ok: execRes.succeededWriterIds.length > 0,
    contentState: {
      ...contentState,
      projects: nextProjects,
      drafts: nextDrafts,
      similarityReports: nextSimilarityReports,
      lastSavedAt: now,
    },
    workflowState: nextWf,
    aiState: execRes.aiState,
    message: summary,
    error:
      execRes.succeededWriterIds.length === 0
        ? Object.entries(execRes.errorsByWriter)
            .map(([wid, msg]) => `${wid}: ${msg}`)
            .join(' | ')
        : undefined,
  };
}

/**
 * Step 6: Content Manager conducts 10-category Quality Review on a single Writer draft.
 * Anti-self-approval rule: a Writer cannot review their own draft.
 */
export function reviewDraftByManager(params: {
  contentState: ContentProductionState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  projectId: string;
  draftId: string;
  manualDecisionOverride?: QualityReviewDecision;
  manualNotes?: string;
}): ContentMutationResult {
  const {
    contentState,
    workflowState,
    orgState,
    actorId,
    projectId,
    draftId,
    manualDecisionOverride,
    manualNotes,
  } = params;

  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || actor.tier === 'employee') {
    const error = 'Akses ditolak: hanya Content Manager, Central Director, atau Owner yang dapat melakukan Quality Review (anti-self-approval).';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const project = contentState.projects.find((p) => p.id === projectId);
  const brief = project ? contentState.briefs.find((b) => b.id === project.briefId) : undefined;
  const draft = contentState.drafts.find((d) => d.id === draftId && d.projectId === projectId);
  if (!project || !brief || !draft) {
    const error = 'Proyek, brief, atau draf tidak ditemukan.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  if (draft.writerId === actor.id) {
    const error = 'Self-approval dilarang: penulis tidak dapat mereview drafnya sendiri.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const peerDrafts = contentState.drafts.filter(
    (d) => d.projectId === project.id && d.id !== draft.id,
  );
  const review = reviewContentDraft({
    draft,
    brief,
    reviewerActorId: actor.id,
    orgState,
    otherDrafts: peerDrafts,
    manualDecisionOverride,
    manualNotes,
  });

  const now = Date.now();
  const nextDraftStatus =
    review.decision === 'Pass'
      ? ('Reviewed' as const)
      : review.decision === 'Revision Required'
        ? ('Revision Required' as const)
        : ('Rejected' as const);

  const nextDrafts = contentState.drafts.map((d) =>
    d.id === draft.id
      ? {
          ...d,
          status: nextDraftStatus,
          latestReviewId: review.id,
          updatedAt: now,
        }
      : d,
  );

  const projectDrafts = nextDrafts.filter((d) => d.projectId === project.id);
  const simReport = compareContentDrafts(project.id, projectDrafts);

  const nextProjects = contentState.projects.map((p) =>
    p.id === project.id
      ? {
          ...p,
          status:
            review.decision === 'Revision Required'
              ? ('Revision Required' as const)
              : ('Manager Review' as const),
          latestSimilarityReportId: simReport.id,
          updatedAt: now,
        }
      : p,
  );

  const nextWf = appendActivityLog(
    workflowState,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: project.workflowTaskId,
      approvalId: project.workflowApprovalId,
      activityType: 'content_quality_reviewed',
      summary: `${actor.name} menilai draf ${draft.writerName} v${draft.version}: ${review.decision} (${review.overallScore}/100)`,
      details: review.managerNotes,
    },
    now,
  );

  return {
    ok: true,
    createdId: review.id,
    contentState: {
      ...contentState,
      projects: nextProjects,
      drafts: nextDrafts,
      qualityReviews: [review, ...contentState.qualityReviews],
      similarityReports: [
        simReport,
        ...contentState.similarityReports.filter((r) => r.projectId !== project.id),
      ],
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `Quality Review ${draft.writerName}: ${review.decision} (Skor ${review.overallScore}/100).`,
  };
}

/**
 * Step 7: Content Manager / Central Director / Owner requests a targeted revision for one Writer draft
 * and optionally executes the targeted revision immediately while keeping peer drafts untouched.
 */
export async function executeTargetedWriterRevision(params: {
  contentState: ContentProductionState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  aiState: AiSystemState;
  actorId: string;
  projectId: string;
  draftId: string;
  revisionInstructions: string;
  targetAreas?: QualityCriterionKey[];
  provider: AiProvider;
}): Promise<ContentMutationResult> {
  const {
    contentState,
    workflowState,
    orgState,
    aiState,
    actorId,
    projectId,
    draftId,
    revisionInstructions,
    targetAreas,
    provider,
  } = params;

  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || actor.tier === 'employee') {
    const error = 'Hanya Content Manager, Central Director, atau Owner yang dapat meminta revisi Writer.';
    return { ok: false, contentState, workflowState, aiState, message: error, error };
  }

  const project = contentState.projects.find((p) => p.id === projectId);
  const brief = project ? contentState.briefs.find((b) => b.id === project.briefId) : undefined;
  const draft = contentState.drafts.find((d) => d.id === draftId && d.projectId === projectId);
  if (!project || !brief || !draft) {
    const error = 'Proyek, brief, atau draf untuk direvisi tidak ditemukan.';
    return { ok: false, contentState, workflowState, aiState, message: error, error };
  }

  const cleanNote = revisionInstructions.trim();
  if (!cleanNote) {
    const error = 'Instruksi revisi tidak boleh kosong.';
    return { ok: false, contentState, workflowState, aiState, message: error, error };
  }

  const revRes = await reviseContentDraft({
    project,
    brief,
    draft,
    requestedByActorId: actor.id,
    requestedByRole: actor.title,
    revisionInstructions: cleanNote,
    targetAreas,
    orgState,
    aiState,
    provider,
  });

  if (!revRes.ok || !revRes.revisionRecord) {
    const now = Date.now();
    const nextDrafts = contentState.drafts.map((d) =>
      d.id === draft.id ? { ...revRes.draft, updatedAt: now } : d,
    );
    return {
      ok: false,
      contentState: { ...contentState, drafts: nextDrafts, lastSavedAt: now },
      workflowState,
      aiState: revRes.aiState,
      message: revRes.errorMessage ?? 'Revisi Writer gagal dijalankan.',
      error: revRes.errorMessage,
    };
  }

  const now = Date.now();
  const nextDrafts = contentState.drafts.map((d) => (d.id === draft.id ? revRes.draft : d));
  const simReport = compareContentDrafts(
    project.id,
    nextDrafts.filter((d) => d.projectId === project.id),
  );

  const nextProjects = contentState.projects.map((p) =>
    p.id === project.id
      ? {
          ...p,
          status: 'Awaiting Manager Review' as const,
          latestSimilarityReportId: simReport.id,
          updatedAt: now,
        }
      : p,
  );

  const nextWf = appendActivityLog(
    workflowState,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: project.workflowTaskId,
      approvalId: project.workflowApprovalId,
      activityType: 'content_revision_requested',
      summary: `Revisi terarah selesai untuk ${draft.writerName} (v${draft.version} -> v${revRes.draft.version})`,
      details: cleanNote,
    },
    now,
  );

  return {
    ok: true,
    createdId: revRes.revisionRecord.id,
    contentState: {
      ...contentState,
      projects: nextProjects,
      drafts: nextDrafts,
      revisions: [revRes.revisionRecord, ...contentState.revisions],
      similarityReports: [
        simReport,
        ...contentState.similarityReports.filter((r) => r.projectId !== project.id),
      ],
      lastSavedAt: now,
    },
    workflowState: nextWf,
    aiState: revRes.aiState,
    message: `${draft.writerName} menyelesaikan revisi v${revRes.draft.version}.`,
  };
}

/**
 * Step 8a: Content Manager submits audited drafts to Central Director for pre-Owner oversight.
 */
export function submitProjectToCentralDirector(params: {
  contentState: ContentProductionState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  projectId: string;
  managerReviewNotes?: string;
}): ContentMutationResult {
  const { contentState, workflowState, orgState, actorId, projectId, managerReviewNotes } = params;
  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || actor.tier === 'employee') {
    const error = 'Hanya Content Manager atau atasan yang dapat meneruskan proyek ke Central Director.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const project = contentState.projects.find((p) => p.id === projectId);
  if (!project) {
    const error = 'Proyek konten tidak ditemukan.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const projectDrafts = contentState.drafts.filter(
    (d) => d.projectId === project.id && d.threadPosts.length >= 5,
  );
  const passingDrafts = projectDrafts.filter((d) => {
    const rev = contentState.qualityReviews.find((r) => r.id === d.latestReviewId);
    return rev?.decision === 'Pass';
  });

  if (passingDrafts.length === 0) {
    const error =
      'Minimal 1 draf harus lulus Quality Review (Pass) oleh Content Manager sebelum dikirim ke Central Director.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const now = Date.now();
  let nextWf = workflowState;
  if (project.workflowTaskId) {
    const task = nextWf.tasks.find((t) => t.taskId === project.workflowTaskId);
    if (task && task.status !== 'Completed' && task.status !== 'Under Review') {
      const subRes = submitTaskResult(
        nextWf,
        orgState,
        actor.id,
        project.workflowTaskId,
        `${passingDrafts.length}/${projectDrafts.length} draf lolos Quality Review Manager untuk ${project.productName}. Siap ditinjau Central Director sebelum diajukan ke Owner.`,
      );
      if (subRes.ok) nextWf = subRes.state;
    }
  }

  const nextProjects = contentState.projects.map((p) =>
    p.id === project.id
      ? {
          ...p,
          status: 'Awaiting Director Review' as const,
          managerReviewNotes:
            managerReviewNotes?.trim() ||
            `${passingDrafts.length} draf siap dibandingkan oleh Central Director & Owner.`,
          updatedAt: now,
        }
      : p,
  );

  nextWf = appendActivityLog(
    nextWf,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: project.workflowTaskId,
      approvalId: project.workflowApprovalId,
      activityType: 'content_quality_reviewed',
      summary: `${actor.name} mengajukan ${passingDrafts.length} draf teraudit "${project.productName}" ke Central Director`,
      details: managerReviewNotes?.trim() || 'Menunggu review akhir Central Director.',
    },
    now,
  );

  return {
    ok: true,
    contentState: {
      ...contentState,
      projects: nextProjects,
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `Proyek "${project.productName}" dikirim ke Central Director (Awaiting Director Review).`,
  };
}

/**
 * Step 8b-9: Central Director performs final supervisory review and forwards to Owner for mandatory Owner Approval.
 */
export function directorReviewProjectToOwner(params: {
  contentState: ContentProductionState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  projectId: string;
  approveToOwner: boolean;
  directorNotes: string;
}): ContentMutationResult {
  const {
    contentState,
    workflowState,
    orgState,
    actorId,
    projectId,
    approveToOwner,
    directorNotes,
  } = params;

  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || (actor.tier !== 'central_director' && actor.tier !== 'owner')) {
    const error =
      'Otorisasi ditolak: hanya Central Director (atau Owner) yang dapat meneruskan paket konten ke Owner Approval.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const project = contentState.projects.find((p) => p.id === projectId);
  if (!project) {
    const error = 'Proyek konten tidak ditemukan.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const now = Date.now();
  let nextWf = workflowState;
  const cleanNotes =
    directorNotes.trim() ||
    (approveToOwner
      ? 'Central Director memverifikasi kepatuhan riset & aff_1. Diajukan kepada Owner untuk pilihan draf terbaik dan persetujuan publikasi.'
      : 'Central Director meminta penyempurnaan oleh Content Manager.');

  if (approveToOwner && project.workflowTaskId) {
    const existingApproval = nextWf.approvals.find(
      (a) =>
        a.taskId === project.workflowTaskId &&
        a.type === 'content_publication' &&
        a.status === 'Pending',
    );
    if (!existingApproval) {
      const reqRes = requestApproval(nextWf, orgState, actor.id, {
        taskId: project.workflowTaskId,
        type: 'content_publication',
        title: `Owner Content Approval: ${project.productName}`,
        summary: cleanNotes,
      });
      if (reqRes.ok) {
        nextWf = reqRes.state;
      }
    }
  }

  const nextStatus = approveToOwner
    ? ('Awaiting Owner Approval' as const)
    : ('Revision Required' as const);

  const nextProjects = contentState.projects.map((p) =>
    p.id === project.id
      ? {
          ...p,
          status: nextStatus,
          directorReviewNotes: cleanNotes,
          updatedAt: now,
        }
      : p,
  );

  nextWf = appendActivityLog(
    nextWf,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: project.workflowTaskId,
      approvalId: project.workflowApprovalId,
      activityType: 'content_quality_reviewed',
      summary: approveToOwner
        ? `Central Director (${actor.name}) mengirim draf "${project.productName}" ke Owner Approval`
        : `Central Director (${actor.name}) mengembalikan "${project.productName}" untuk revisi`,
      details: cleanNotes,
    },
    now,
  );

  return {
    ok: true,
    contentState: {
      ...contentState,
      projects: nextProjects,
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: approveToOwner
      ? `Proyek "${project.productName}" kini berada di antrean Owner Approval.`
      : `Proyek "${project.productName}" dikembalikan ke divisi Content Production untuk revisi.`,
  };
}

/**
 * Step 10-11: STRICT OWNER-ONLY decision gate.
 * Owner can select the best draft (Approved), request revisions (Revision Requested), or reject all (Rejected).
 * No AI employee, Manager, or Central Director can substitute for Owner approval.
 */
export function decideContentOwnerApproval(params: {
  contentState: ContentProductionState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  projectId: string;
  decision: 'Approved' | 'Revision Requested' | 'Rejected';
  selectedDraftId?: string | null;
  notes: string;
}): ContentMutationResult {
  const {
    contentState,
    workflowState,
    orgState,
    actorId,
    projectId,
    decision,
    selectedDraftId,
    notes,
  } = params;

  const perm = canGrantOwnerApproval(orgState, actorId, 'content_publication');
  const actor = resolveActorIdentity(orgState, actorId);
  if (!perm.allowed || !actor) {
    const error = perm.reason ?? 'Hanya Owner yang berwenang memutuskan persetujuan konten final.';
    const loggedWf = appendActivityLog(workflowState, {
      actorId: actor?.id ?? actorId,
      actorName: actor?.name ?? actorId,
      actorTier: actor?.tier ?? 'employee',
      divisionId: 'div_creative',
      taskId: null,
      approvalId: null,
      activityType: 'content_publish_blocked',
      summary: `Percobaan bypass Owner Content Approval oleh ${actor?.name ?? actorId} diblokir`,
      details: error,
    });
    return {
      ok: false,
      contentState,
      workflowState: loggedWf,
      message: error,
      error,
    };
  }

  const project = contentState.projects.find((p) => p.id === projectId);
  if (!project) {
    const error = 'Proyek konten tidak ditemukan.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  if (decision === 'Approved') {
    const chosen = contentState.drafts.find(
      (d) =>
        d.id === selectedDraftId &&
        d.projectId === project.id &&
        d.status !== 'Failed' &&
        d.threadPosts.length >= 5,
    );
    if (!chosen) {
      const error =
        'Saat menyetujui konten (Approved), Owner wajib memilih satu draf Writer terbaik yang telah selesai.';
      return { ok: false, contentState, workflowState, message: error, error };
    }
  }

  const now = Date.now();
  const cleanNotes =
    notes.trim() ||
    (decision === 'Approved'
      ? `Disetujui oleh Owner (${actor.name}). Siap disiapkan untuk publikasi manual.`
      : decision === 'Revision Requested'
        ? 'Owner meminta revisi tambahan sebelum persetujuan final.'
        : 'Seluruh draf ditolak oleh Owner.');

  let nextWf = workflowState;
  if (project.workflowTaskId) {
    const pendingApp = nextWf.approvals.find(
      (a) =>
        a.taskId === project.workflowTaskId &&
        a.type === 'content_publication' &&
        a.status === 'Pending',
    );
    if (pendingApp) {
      const decRes = decideApproval(
        nextWf,
        orgState,
        actor.id,
        pendingApp.id,
        decision,
        cleanNotes,
      );
      if (decRes.ok) {
        nextWf = decRes.state;
      }
    }
  }

  const nextDrafts = contentState.drafts.map((d) => {
    if (d.projectId !== project.id) return d;
    if (decision === 'Approved') {
      return d.id === selectedDraftId
        ? { ...d, status: 'Selected by Owner' as const, updatedAt: now }
        : d;
    }
    if (decision === 'Rejected') {
      return { ...d, status: 'Rejected' as const, updatedAt: now };
    }
    return { ...d, status: 'Revision Required' as const, updatedAt: now };
  });

  const nextStatus =
    decision === 'Approved'
      ? ('Approved' as const)
      : decision === 'Revision Requested'
        ? ('Owner Revision Requested' as const)
        : ('Rejected' as const);

  const nextProjects = contentState.projects.map((p) =>
    p.id === project.id
      ? {
          ...p,
          status: nextStatus,
          selectedDraftId: decision === 'Approved' ? (selectedDraftId ?? null) : null,
          ownerDecision: decision,
          ownerDecisionBy: actor.id,
          ownerDecisionAt: now,
          ownerDecisionNotes: cleanNotes,
          readyForManualPublish: false,
          updatedAt: now,
        }
      : p,
  );

  nextWf = appendActivityLog(
    nextWf,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: 'owner',
      divisionId: 'div_creative',
      taskId: project.workflowTaskId,
      approvalId: project.workflowApprovalId,
      activityType: 'content_owner_decided',
      summary: `Owner (${actor.name}) memutuskan "${project.productName}": ${decision}`,
      details: cleanNotes,
    },
    now,
  );

  return {
    ok: true,
    contentState: {
      ...contentState,
      projects: nextProjects,
      drafts: nextDrafts,
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `Keputusan Owner tersimpan: ${decision}.`,
  };
}

/**
 * Step 12: Marks an Owner-approved draft as "Ready for Manual Publishing".
 * ZERO auto-publishing exists in Phase 3.5. Blocked unless Owner explicitly decided "Approved".
 */
export function markDraftReadyForManualPublishing(params: {
  contentState: ContentProductionState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  projectId: string;
}): ContentMutationResult {
  const { contentState, workflowState, orgState, actorId, projectId } = params;
  const actor = resolveActorIdentity(orgState, actorId);
  if (!actor || actor.tier === 'employee') {
    const error = 'Hanya Owner, Central Director, atau Content Manager yang dapat menandai status Ready for Manual Publishing.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const project = contentState.projects.find((p) => p.id === projectId);
  if (!project) {
    const error = 'Proyek konten tidak ditemukan.';
    return { ok: false, contentState, workflowState, message: error, error };
  }

  const hasValidOwnerApproval =
    project.ownerDecision === 'Approved' &&
    project.status === 'Approved' &&
    project.ownerDecisionBy === orgState.owner.id &&
    Boolean(project.selectedDraftId);

  if (!hasValidOwnerApproval) {
    const error = `Publikasi diblokir: "${project.productName}" berstatus "${project.status}" dan belum memperoleh Owner Content Approval resmi. Tidak ada publikasi otomatis atau bypass persetujuan Owner.`;
    const loggedWf = appendActivityLog(workflowState, {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: project.workflowTaskId,
      approvalId: project.workflowApprovalId,
      activityType: 'content_publish_blocked',
      summary: `Status Ready for Manual Publishing diblokir untuk "${project.productName}"`,
      details: error,
    });
    return { ok: false, contentState, workflowState: loggedWf, message: error, error };
  }

  const now = Date.now();
  const nextProjects = contentState.projects.map((p) =>
    p.id === project.id
      ? {
          ...p,
          status: 'Ready for Manual Publishing' as const,
          readyForManualPublish: true,
          manualPublishMarkedAt: now,
          manualPublishMarkedBy: actor.id,
          updatedAt: now,
        }
      : p,
  );

  const nextWf = appendActivityLog(
    workflowState,
    {
      actorId: actor.id,
      actorName: actor.name,
      actorTier: actor.tier,
      divisionId: 'div_creative',
      taskId: project.workflowTaskId,
      approvalId: project.workflowApprovalId,
      activityType: 'content_marked_manual_publish',
      summary: `"${project.productName}" ditandai Ready for Manual Publishing (draf terpilih ${project.selectedDraftId})`,
      details:
        'Tidak ada auto-posting API eksternal di Phase 3.5; Owner/tim dapat menyalin naskah final untuk publikasi manual.',
    },
    now,
  );

  return {
    ok: true,
    contentState: {
      ...contentState,
      projects: nextProjects,
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `Konten final "${project.productName}" berstatus Ready for Manual Publishing (publikasi tetap manual).`,
  };
}
