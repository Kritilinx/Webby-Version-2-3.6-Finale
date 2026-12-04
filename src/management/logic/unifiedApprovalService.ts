import { decideContentOwnerApproval } from '../../content/logic/contentWorkflowBridge';
import { ContentProductionState } from '../../content/types';
import { OrganizationState } from '../../organization/types';
import { decideProductApprovalOwnerOnly } from '../../research/logic/researchWorkflowBridge';
import { ResearchState } from '../../research/types';
import { decideApproval } from '../../workflow/logic/workflowService';
import { ApprovalStatus, WorkflowState } from '../../workflow/types';
import { canExecuteOwnerDecision } from './managementPermissions';

export type UnifiedApprovalSourceKind =
  | 'product_approval'
  | 'content_approval'
  | 'workflow_approval';

export interface UnifiedApprovalItem {
  unifiedId: string;
  sourceKind: UnifiedApprovalSourceKind;
  sourceId: string;
  workflowApprovalId: string | null;
  productId: string | null;
  campaignName: string;
  itemTitle: string;
  divisionName: string;
  involvedEmployees: string[];
  workSummary: string;
  directorRecommendation: string;
  revisionHistorySummary: string;
  submissionReason: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Revision Requested' | 'Superseded';
  requestedAt: number;
  decidedBy: string | null;
  decidedAt: number | null;
  decisionNotes: string;
  availableDraftOptions?: {
    draftId: string;
    writerName: string;
    hookLine: string;
    qaScore: number | null;
    qaDecision: string | null;
  }[];
  selectedDraftId?: string | null;
}

export function buildUnifiedApprovalQueue(params: {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  researchState: ResearchState;
  contentState: ContentProductionState;
}): UnifiedApprovalItem[] {
  const { orgState, workflowState, researchState, contentState } = params;
  const empName = (id: string | null | undefined): string => {
    if (!id) return '-';
    if (id === orgState.owner.id) return orgState.owner.name;
    return orgState.employees.find((e) => e.id === id)?.name ?? id;
  };
  const divName = (divId: string | null | undefined): string => {
    if (!divId) return 'Lintas Divisi';
    return orgState.divisions.find((d) => d.id === divId)?.name ?? divId;
  };

  const items: UnifiedApprovalItem[] = [];
  const handledWorkflowApprovalIds = new Set<string>();

  // 1. Research Product Approvals
  for (const apr of researchState.approvalRecords) {
    if (apr.workflowApprovalId) {
      handledWorkflowApprovalIds.add(apr.workflowApprovalId);
    }
    const cand = researchState.candidates.find((c) => c.id === apr.productId);
    const sess = apr.sessionId
      ? researchState.sessions.find((s) => s.id === apr.sessionId)
      : undefined;
    const wfApp = workflowState.approvals.find((a) => a.id === apr.workflowApprovalId);

    items.push({
      unifiedId: `uni_prod_${apr.id}`,
      sourceKind: 'product_approval',
      sourceId: apr.productId,
      workflowApprovalId: apr.workflowApprovalId,
      productId: apr.productId,
      campaignName: `Kampanye: ${apr.productName}`,
      itemTitle: `Persetujuan Produk Shopee: ${apr.productName}`,
      divisionName: 'Research Division',
      involvedEmployees: Array.from(
        new Set(
          [
            sess ? empName(sess.assignedResearcherId) : null,
            apr.reviewedByManager ? empName(apr.reviewedByManager) : null,
            apr.reviewedByDirector ? empName(apr.reviewedByDirector) : null,
          ].filter((v): v is string => Boolean(v && v !== '-')),
        ),
      ),
      workSummary: `Kategori ${apr.category} | Skor ${apr.totalScore}/100 | Completeness ${apr.dataCompleteness}% | Confidence ${apr.confidenceLevel}. ${cand?.productSource === 'manual' ? '(Jalur Manual Input Owner)' : '(Jalur Research Dossier)'}`,
      directorRecommendation:
        sess?.directorReviewNotes ||
        wfApp?.summary ||
        apr.recommendationReason ||
        'Diajukan untuk keputusan akhir Owner.',
      revisionHistorySummary:
        cand?.status === 'Revision Requested'
          ? 'Pernah diminta revisi sebelumnya.'
          : 'Tidak ada revisi tertunda.',
      submissionReason: apr.recommendationReason || 'Kandidat memenuhi kelayakan evaluasi produk.',
      status: apr.status,
      requestedAt: apr.requestedAt,
      decidedBy: apr.decidedBy,
      decidedAt: apr.decidedAt,
      decisionNotes: apr.decisionNotes,
    });
  }

  // 2. Content Owner Approvals
  for (const proj of contentState.projects) {
    const wfContentApp = workflowState.approvals.find(
      (a) => a.taskId === proj.workflowTaskId && a.type === 'content_publication',
    );
    if (wfContentApp) {
      handledWorkflowApprovalIds.add(wfContentApp.id);
    }

    const shouldShow =
      proj.status === 'Awaiting Owner Approval' ||
      proj.status === 'Owner Revision Requested' ||
      proj.status === 'Approved' ||
      proj.status === 'Rejected' ||
      proj.status === 'Ready for Manual Publishing' ||
      proj.ownerDecision !== null;

    if (!shouldShow) continue;

    const projDrafts = contentState.drafts.filter((d) => d.projectId === proj.id);
    const projRevisions = contentState.revisions.filter((r) => r.projectId === proj.id);
    const draftOptions = projDrafts
      .filter((d) => d.status !== 'Failed' && d.threadPosts.length >= 5)
      .map((d) => {
        const rev = contentState.qualityReviews.find((r) => r.id === d.latestReviewId);
        return {
          draftId: d.id,
          writerName: d.writerName,
          hookLine: d.hookLine,
          qaScore: rev?.overallScore ?? null,
          qaDecision: rev?.decision ?? null,
        };
      });

    const mappedStatus: UnifiedApprovalItem['status'] =
      proj.status === 'Awaiting Owner Approval'
        ? 'Pending'
        : proj.status === 'Owner Revision Requested'
          ? 'Revision Requested'
          : proj.ownerDecision === 'Approved' || proj.status === 'Ready for Manual Publishing'
            ? 'Approved'
            : proj.ownerDecision === 'Rejected'
              ? 'Rejected'
              : 'Pending';

    items.push({
      unifiedId: `uni_cnt_${proj.id}`,
      sourceKind: 'content_approval',
      sourceId: proj.id,
      workflowApprovalId: wfContentApp?.id ?? null,
      productId: proj.productId,
      campaignName: `Kampanye: ${proj.productName}`,
      itemTitle: `Persetujuan Konten Threads aff_1: ${proj.productName}`,
      divisionName: 'Creative & Content Studio',
      involvedEmployees: Array.from(
        new Set([
          empName('sora'),
          ...projDrafts.map((d) => d.writerName),
          empName('elena'),
        ]),
      ),
      workSummary: `${draftOptions.length} draf Threads siap dipilih Owner. Catatan Manager: ${proj.managerReviewNotes || '-'}`,
      directorRecommendation:
        proj.directorReviewNotes ||
        'Central Director memverifikasi kepatuhan standar aff_1 untuk pilihan final Owner.',
      revisionHistorySummary: `${projRevisions.length} revisi terarah tercatat pada draf proyek ini.`,
      submissionReason: `Proyek konten selesai QA Manager (${draftOptions.filter((d) => d.qaDecision === 'Pass').length} draf Pass) dan menunggu pilihan final Owner.`,
      status: mappedStatus,
      requestedAt: proj.updatedAt,
      decidedBy: proj.ownerDecisionBy,
      decidedAt: proj.ownerDecisionAt,
      decisionNotes: proj.ownerDecisionNotes,
      availableDraftOptions: draftOptions,
      selectedDraftId: proj.selectedDraftId ?? draftOptions[0]?.draftId ?? null,
    });
  }

  // 3. Remaining General Workflow Approvals
  for (const wfApp of workflowState.approvals) {
    if (handledWorkflowApprovalIds.has(wfApp.id)) continue;
    const task = workflowState.tasks.find((t) => t.taskId === wfApp.taskId);
    items.push({
      unifiedId: `uni_wf_${wfApp.id}`,
      sourceKind: 'workflow_approval',
      sourceId: wfApp.id,
      workflowApprovalId: wfApp.id,
      productId: task?.linkedProductId ?? null,
      campaignName: task?.linkedProductId ? `Produk ${task.linkedProductId}` : divName(wfApp.divisionId),
      itemTitle: wfApp.title,
      divisionName: divName(wfApp.divisionId),
      involvedEmployees: Array.from(
        new Set(
          [
            wfApp.requestedByName,
            task?.assignedTo ? empName(task.assignedTo) : null,
          ].filter((v): v is string => Boolean(v)),
        ),
      ),
      workSummary: task?.result || wfApp.summary,
      directorRecommendation: wfApp.summary,
      revisionHistorySummary: `${task?.statusHistory.filter((s) => s.toStatus === 'Revision').length ?? 0} siklus revisi tugas.`,
      submissionReason: wfApp.summary,
      status: wfApp.status,
      requestedAt: wfApp.requestedAt,
      decidedBy: wfApp.decidedBy,
      decidedAt: wfApp.decidedAt,
      decisionNotes: wfApp.decisionNotes,
    });
  }

  return items.sort((a, b) => {
    const aPending = a.status === 'Pending' ? 0 : 1;
    const bPending = b.status === 'Pending' ? 0 : 1;
    if (aPending !== bPending) return aPending - bPending;
    return b.requestedAt - a.requestedAt;
  });
}

export function decideUnifiedApprovalOwnerOnly(params: {
  item: UnifiedApprovalItem;
  decision: Exclude<ApprovalStatus, 'Pending'>;
  notes: string;
  selectedDraftId?: string | null;
  actorId: string;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  researchState: ResearchState;
  contentState: ContentProductionState;
}): {
  ok: boolean;
  workflowState: WorkflowState;
  researchState: ResearchState;
  contentState: ContentProductionState;
  message: string;
  error?: string;
} {
  const { item, decision, notes, selectedDraftId, actorId, orgState } = params;
  const ownerCheck = canExecuteOwnerDecision(orgState, actorId, `approval "${item.itemTitle}"`);
  if (!ownerCheck.allowed) {
    return {
      ok: false,
      workflowState: params.workflowState,
      researchState: params.researchState,
      contentState: params.contentState,
      message: ownerCheck.reason ?? 'Hanya Owner yang berwenang memutuskan persetujuan.',
      error: ownerCheck.reason,
    };
  }

  if (item.sourceKind === 'product_approval') {
    const res = decideProductApprovalOwnerOnly({
      researchState: params.researchState,
      workflowState: params.workflowState,
      orgState,
      actorId,
      productId: item.sourceId,
      decision,
      decisionNotes: notes,
    });
    return {
      ok: res.ok,
      workflowState: res.workflowState,
      researchState: res.researchState,
      contentState: params.contentState,
      message: res.message,
      error: res.error,
    };
  }

  if (item.sourceKind === 'content_approval') {
    const res = decideContentOwnerApproval({
      contentState: params.contentState,
      workflowState: params.workflowState,
      orgState,
      actorId,
      projectId: item.sourceId,
      decision,
      selectedDraftId:
        decision === 'Approved'
          ? (selectedDraftId ?? item.selectedDraftId ?? item.availableDraftOptions?.[0]?.draftId ?? null)
          : null,
      notes,
    });
    return {
      ok: res.ok,
      workflowState: res.workflowState,
      researchState: params.researchState,
      contentState: res.contentState,
      message: res.message,
      error: res.error,
    };
  }

  const wfRes = decideApproval(
    params.workflowState,
    orgState,
    actorId,
    item.sourceId,
    decision,
    notes || `${decision} oleh Owner melalui Unified Approval Center.`,
  );

  return {
    ok: wfRes.ok,
    workflowState: wfRes.state,
    researchState: params.researchState,
    contentState: params.contentState,
    message: wfRes.ok ? `Approval "${item.itemTitle}" diputuskan: ${decision}.` : (wfRes.error ?? 'Gagal.'),
    error: wfRes.error,
  };
}
