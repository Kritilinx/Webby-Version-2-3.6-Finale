import { ContentProductionState, ContentProject } from '../../content/types';
import { OrganizationState } from '../../organization/types';
import { ProductCandidate, ResearchState } from '../../research/types';
import { ActivityLogEntry, WorkflowState } from '../../workflow/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import {
  CampaignPerformanceSummary,
  CampaignPerformanceTier,
  CampaignPublicationRecord,
  CampaignRecord,
  CampaignStatus,
  CampaignStatusTransition,
  ManagementState,
  PerformanceFeedbackRecord,
  PerformanceRecord,
} from '../types';
import { canManageCampaignStatus } from './managementPermissions';
import { summarizePerformanceRecords } from './performanceAnalyticsEngine';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function appendCampaignLog(
  wf: WorkflowState,
  actorId: string,
  orgState: OrganizationState,
  activityType: ActivityLogEntry['activityType'],
  summary: string,
  details?: string,
  now = Date.now(),
): WorkflowState {
  const actor = resolveActorIdentity(orgState, actorId);
  return {
    ...wf,
    activityLogs: [
      {
        id: makeId('log_cmp'),
        timestamp: now,
        actorId: actor?.id ?? actorId,
        actorName: actor?.name ?? actorId,
        actorTier: actor?.tier ?? 'owner',
        divisionId: actor?.divisionId ?? null,
        taskId: null,
        approvalId: null,
        activityType,
        summary,
        details,
      },
      ...wf.activityLogs,
    ],
    lastSavedAt: now,
  };
}

export function computeCampaignPerformanceSummary(
  campaignId: string,
  records: PerformanceRecord[],
): CampaignPerformanceSummary {
  const matching = records.filter((r) => r.campaignId === campaignId);
  const agg = summarizePerformanceRecords(matching);

  let tier: CampaignPerformanceTier = 'No Data';
  if (matching.length > 0) {
    if (
      agg.totalOrders >= 10 ||
      agg.totalCommissionIdr >= 250_000 ||
      (agg.averageConversionRatePercent !== null && agg.averageConversionRatePercent >= 3)
    ) {
      tier = 'High';
    } else if (agg.totalOrders >= 1 || agg.totalClicks >= 25 || agg.totalCommissionIdr > 0) {
      tier = 'Moderate';
    } else {
      tier = 'Low';
    }
  }

  const dates = matching.map((r) => r.measurementDate).sort();

  return {
    totalViews: agg.totalViews,
    totalClicks: agg.totalClicks,
    totalOrders: agg.totalOrders,
    totalCommissionIdr: agg.totalCommissionIdr,
    totalRevenueIdr: agg.totalRevenueIdr,
    ctrPercent: agg.averageCtrPercent,
    conversionRatePercent: agg.averageConversionRatePercent,
    epcIdr: agg.epcIdr,
    recordCount: matching.length,
    lastMeasurementDate: dates.length > 0 ? dates[dates.length - 1] : null,
    tier,
  };
}

export function deriveCampaignStatusFromEntities(params: {
  existingStatus?: CampaignStatus;
  candidate: ProductCandidate;
  contentProjects: ContentProject[];
  publications: CampaignPublicationRecord[];
  performanceRecords: PerformanceRecord[];
}): CampaignStatus {
  const { existingStatus, candidate, contentProjects, publications, performanceRecords } = params;

  // Respect terminal or explicit manual pause/cancel/completed states unless user overrides
  if (
    existingStatus === 'Paused' ||
    existingStatus === 'Cancelled' ||
    existingStatus === 'Completed'
  ) {
    return existingStatus;
  }

  if (candidate.status === 'Rejected') {
    return 'Cancelled';
  }

  const activeProjects = contentProjects.filter((p) => p.productId === candidate.id);
  const publishedRecords = publications.filter((p) => p.status === 'Published');
  const hasPerformance = performanceRecords.some(
    (r) => r.productId === candidate.id || activeProjects.some((p) => p.id === r.contentId),
  );

  if (hasPerformance && publishedRecords.length > 0) {
    return 'Performance Monitoring';
  }

  if (publishedRecords.length > 0) {
    return 'Published';
  }

  if (activeProjects.some((p) => p.readyForManualPublish || p.status === 'Ready for Manual Publishing')) {
    return 'Ready for Manual Publishing';
  }

  if (activeProjects.some((p) => p.status === 'Approved')) {
    return 'Ready for Manual Publishing';
  }

  if (activeProjects.some((p) => p.status === 'Awaiting Owner Approval')) {
    return 'Awaiting Owner Approval';
  }

  if (activeProjects.some((p) => p.status === 'Awaiting Director Review')) {
    return 'Awaiting Director Review';
  }

  if (
    activeProjects.some(
      (p) =>
        p.status === 'Awaiting Manager Review' ||
        p.status === 'Manager Review' ||
        p.status === 'Revision Required' ||
        p.status === 'Owner Revision Requested',
    )
  ) {
    return 'Awaiting Quality Review';
  }

  if (activeProjects.length > 0) {
    return 'Content Production';
  }

  if (candidate.status === 'Approved') {
    return 'Ready for Content Production';
  }

  if (candidate.status === 'Awaiting Owner Approval' || candidate.status === 'Recommended') {
    return 'Awaiting Product Approval';
  }

  return 'Research';
}

export function createCampaignRecord(params: {
  managementState: ManagementState;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  actorId: string;
  name: string;
  productId: string;
  productName: string;
  productCategory: string;
  initialStatus?: CampaignStatus;
  notes?: string;
}): {
  ok: boolean;
  campaign?: CampaignRecord;
  managementState: ManagementState;
  workflowState: WorkflowState;
  error?: string;
} {
  const perm = canManageCampaignStatus(params.orgState, params.actorId);
  if (!perm.allowed) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: perm.reason,
    };
  }

  const duplicateProduct = params.managementState.campaigns.find(
    (c) => c.productId === params.productId && c.status !== 'Cancelled' && !c.isArchived,
  );
  if (duplicateProduct) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: `Kampanye aktif untuk produk "${params.productName}" sudah tersedia (${duplicateProduct.campaignId}).`,
    };
  }

  const now = Date.now();
  const status: CampaignStatus = params.initialStatus ?? 'Research';
  const campaignId = makeId('cmp');
  const transition: CampaignStatusTransition = {
    id: makeId('ctrans'),
    fromStatus: null,
    toStatus: status,
    changedAt: now,
    changedBy: params.actorId,
    reason: 'Kampanye dibuat.',
  };

  const campaign: CampaignRecord = {
    campaignId,
    name: params.name.trim() || `Kampanye ${params.productName}`,
    productId: params.productId,
    productName: params.productName,
    productCategory: params.productCategory,
    status,
    ownerId: params.orgState.owner.id,
    createdAt: now,
    updatedAt: now,
    completedAt: status === 'Completed' ? now : null,
    relatedTaskIds: [],
    relatedContentProjectIds: [],
    relatedDossierIds: [],
    relatedProductApprovalIds: [],
    writerIds: [],
    publicationIds: [],
    feedbackIds: [],
    performanceSummary: computeCampaignPerformanceSummary(
      campaignId,
      params.managementState.performanceRecords,
    ),
    statusHistory: [transition],
    isArchived: false,
    archivedAt: null,
    archiveReason: '',
    notes: (params.notes ?? '').trim(),
  };

  const nextManagementState: ManagementState = {
    ...params.managementState,
    campaigns: [campaign, ...params.managementState.campaigns],
    lastSavedAt: now,
  };

  const nextWorkflowState = appendCampaignLog(
    params.workflowState,
    params.actorId,
    params.orgState,
    'campaign_created',
    `Kampanye "${campaign.name}" dibuat (${status})`,
    `Product ID: ${campaign.productId}`,
    now,
  );

  return {
    ok: true,
    campaign,
    managementState: nextManagementState,
    workflowState: nextWorkflowState,
  };
}

/**
 * Synchronizes Campaign Management records non-destructively against existing Phase 3.2-3.5 states.
 * Never deletes existing campaigns, status history, performance records, or manual Pause/Cancel states.
 */
export function synchronizeCampaignsWithAppState(params: {
  managementState: ManagementState;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  researchState: ResearchState;
  contentState: ContentProductionState;
  now?: number;
}): ManagementState {
  const { managementState, orgState, workflowState, researchState, contentState } = params;
  const now = params.now ?? Date.now();
  const nextCampaigns = [...managementState.campaigns];
  let mutated = false;

  const updatePerformanceFor = (campaign: CampaignRecord): CampaignPerformanceSummary =>
    computeCampaignPerformanceSummary(campaign.campaignId, managementState.performanceRecords);

  // Ensure every candidate that reached Research/Approval/Content has a linked Campaign
  for (const candidate of researchState.candidates) {
    const prodProjects = contentState.projects.filter((p) => p.productId === candidate.id);
    const prodApprovals = researchState.approvalRecords.filter((a) => a.productId === candidate.id);
    const prodDossiers = researchState.dossiers.filter((d) => d.productId === candidate.id);
    const prodPubs = managementState.publications.filter((p) => p.productId === candidate.id);
    const prodPerf = managementState.performanceRecords.filter((r) => r.productId === candidate.id);
    const prodTasks = workflowState.tasks.filter(
      (t) =>
        t.linkedProductId === candidate.id ||
        t.taskId === candidate.workflowTaskId ||
        prodProjects.some(
          (cp) => cp.workflowTaskId === t.taskId || Object.values(cp.writerTaskIds).includes(t.taskId),
        ),
    );
    const writerIds = Array.from(
      new Set(
        prodProjects.flatMap((cp) => {
          const draftWriters = contentState.drafts
            .filter((d) => d.projectId === cp.id)
            .map((d) => d.writerId);
          return [...cp.assignedWriterIds, ...draftWriters];
        }),
      ),
    );

    const existingIdx = nextCampaigns.findIndex((c) => c.productId === candidate.id);
    const derivedStatus = deriveCampaignStatusFromEntities({
      existingStatus: existingIdx >= 0 ? nextCampaigns[existingIdx].status : undefined,
      candidate,
      contentProjects: prodProjects,
      publications: prodPubs,
      performanceRecords: prodPerf,
    });

    if (existingIdx < 0) {
      const campaignId = `cmp_${candidate.id}`;
      const feedbackIds = managementState.feedbackRecords
        .filter((f) => f.sourceCampaignIds.includes(campaignId))
        .map((f) => f.id);
      const perfSummary = computeCampaignPerformanceSummary(
        campaignId,
        managementState.performanceRecords,
      );

      const newCampaign: CampaignRecord = {
        campaignId,
        name: `Kampanye: ${candidate.name}`,
        productId: candidate.id,
        productName: candidate.name,
        productCategory: candidate.category,
        status: derivedStatus,
        ownerId: orgState.owner.id,
        createdAt: candidate.createdAt || now,
        updatedAt: now,
        completedAt: derivedStatus === 'Completed' ? now : null,
        relatedTaskIds: prodTasks.map((t) => t.taskId),
        relatedContentProjectIds: prodProjects.map((p) => p.id),
        relatedDossierIds: prodDossiers.map((d) => d.id),
        relatedProductApprovalIds: prodApprovals.map((a) => a.id),
        writerIds,
        publicationIds: prodPubs.map((p) => p.id),
        feedbackIds,
        performanceSummary: perfSummary,
        statusHistory: [
          {
            id: makeId('ctrans'),
            fromStatus: null,
            toStatus: derivedStatus,
            changedAt: candidate.createdAt || now,
            changedBy: orgState.owner.id,
            reason: 'Sinkronisasi otomatis dari siklus Riset & Produksi Konten.',
          },
        ],
        isArchived: false,
        archivedAt: null,
        archiveReason: '',
        notes: candidate.rawNotes || '',
      };
      nextCampaigns.unshift(newCampaign);
      mutated = true;
    } else {
      const prev = nextCampaigns[existingIdx];
      const nextTaskIds = Array.from(
        new Set([...prev.relatedTaskIds, ...prodTasks.map((t) => t.taskId)]),
      );
      const nextProjIds = Array.from(
        new Set([...prev.relatedContentProjectIds, ...prodProjects.map((p) => p.id)]),
      );
      const nextDossierIds = Array.from(
        new Set([...prev.relatedDossierIds, ...prodDossiers.map((d) => d.id)]),
      );
      const nextApprovalIds = Array.from(
        new Set([...prev.relatedProductApprovalIds, ...prodApprovals.map((a) => a.id)]),
      );
      const nextPubIds = Array.from(
        new Set([
          ...prev.publicationIds,
          ...managementState.publications
            .filter((p) => p.campaignId === prev.campaignId || p.productId === candidate.id)
            .map((p) => p.id),
        ]),
      );
      const nextFeedbackIds = Array.from(
        new Set([
          ...prev.feedbackIds,
          ...managementState.feedbackRecords
            .filter((f) => f.sourceCampaignIds.includes(prev.campaignId))
            .map((f) => f.id),
        ]),
      );
      const nextWriters = Array.from(new Set([...prev.writerIds, ...writerIds]));
      const nextPerf = updatePerformanceFor(prev);

      const statusChanged = prev.status !== derivedStatus;
      const metaChanged =
        prev.productName !== candidate.name ||
        prev.productCategory !== candidate.category ||
        nextTaskIds.length !== prev.relatedTaskIds.length ||
        nextProjIds.length !== prev.relatedContentProjectIds.length ||
        nextDossierIds.length !== prev.relatedDossierIds.length ||
        nextApprovalIds.length !== prev.relatedProductApprovalIds.length ||
        nextPubIds.length !== prev.publicationIds.length ||
        nextFeedbackIds.length !== prev.feedbackIds.length ||
        nextWriters.length !== prev.writerIds.length ||
        nextPerf.recordCount !== prev.performanceSummary.recordCount ||
        nextPerf.totalCommissionIdr !== prev.performanceSummary.totalCommissionIdr;

      if (statusChanged || metaChanged) {
        nextCampaigns[existingIdx] = {
          ...prev,
          productName: candidate.name,
          productCategory: candidate.category,
          status: derivedStatus,
          completedAt:
            derivedStatus === 'Completed'
              ? (prev.completedAt ?? now)
              : prev.status === 'Completed'
                ? prev.completedAt
                : null,
          relatedTaskIds: nextTaskIds,
          relatedContentProjectIds: nextProjIds,
          relatedDossierIds: nextDossierIds,
          relatedProductApprovalIds: nextApprovalIds,
          writerIds: nextWriters,
          publicationIds: nextPubIds,
          feedbackIds: nextFeedbackIds,
          performanceSummary: nextPerf,
          statusHistory: statusChanged
            ? [
                ...prev.statusHistory,
                {
                  id: makeId('ctrans'),
                  fromStatus: prev.status,
                  toStatus: derivedStatus,
                  changedAt: now,
                  changedBy: orgState.owner.id,
                  reason: `Transisi terhubung dari modul Riset/Konten/Publikasi/Performa.`,
                },
              ]
            : prev.statusHistory,
          updatedAt: now,
        };
        mutated = true;
      }
    }
  }

  // Also refresh performance summaries on any manual/standalone campaigns not matching candidates
  for (let i = 0; i < nextCampaigns.length; i += 1) {
    const c = nextCampaigns[i];
    const perf = computeCampaignPerformanceSummary(c.campaignId, managementState.performanceRecords);
    const pubIds = Array.from(
      new Set([
        ...c.publicationIds,
        ...managementState.publications
          .filter((p) => p.campaignId === c.campaignId)
          .map((p) => p.id),
      ]),
    );
    const fbIds = Array.from(
      new Set([
        ...c.feedbackIds,
        ...managementState.feedbackRecords
          .filter((f) => f.sourceCampaignIds.includes(c.campaignId))
          .map((f) => f.id),
      ]),
    );

    if (
      perf.recordCount !== c.performanceSummary.recordCount ||
      perf.totalCommissionIdr !== c.performanceSummary.totalCommissionIdr ||
      perf.totalClicks !== c.performanceSummary.totalClicks ||
      pubIds.length !== c.publicationIds.length ||
      fbIds.length !== c.feedbackIds.length
    ) {
      nextCampaigns[i] = {
        ...c,
        publicationIds: pubIds,
        feedbackIds: fbIds,
        performanceSummary: perf,
        updatedAt: now,
      };
      mutated = true;
    }
  }

  if (!mutated) return managementState;

  return {
    ...managementState,
    campaigns: nextCampaigns,
    lastSavedAt: now,
  };
}

export function transitionCampaignStatus(params: {
  managementState: ManagementState;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  actorId: string;
  campaignId: string;
  nextStatus: CampaignStatus;
  reason: string;
  archive?: boolean;
}): {
  ok: boolean;
  managementState: ManagementState;
  workflowState: WorkflowState;
  error?: string;
} {
  const perm = canManageCampaignStatus(params.orgState, params.actorId);
  if (!perm.allowed) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: perm.reason,
    };
  }

  const campaign = params.managementState.campaigns.find((c) => c.campaignId === params.campaignId);
  if (!campaign) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: 'Kampanye tidak ditemukan.',
    };
  }

  const now = Date.now();
  const cleanReason = params.reason.trim() || `Perubahan status ke ${params.nextStatus}`;
  const transition: CampaignStatusTransition = {
    id: makeId('ctrans'),
    fromStatus: campaign.status,
    toStatus: params.nextStatus,
    changedAt: now,
    changedBy: params.actorId,
    reason: cleanReason,
  };

  const shouldArchive =
    typeof params.archive === 'boolean'
      ? params.archive
      : campaign.isArchived;

  const updatedCampaign: CampaignRecord = {
    ...campaign,
    status: params.nextStatus,
    completedAt: params.nextStatus === 'Completed' ? (campaign.completedAt ?? now) : campaign.completedAt,
    isArchived: shouldArchive,
    archivedAt: shouldArchive ? (campaign.archivedAt ?? now) : campaign.archivedAt,
    archiveReason: shouldArchive ? (campaign.archiveReason || cleanReason) : campaign.archiveReason,
    statusHistory: [...campaign.statusHistory, transition],
    updatedAt: now,
  };

  const nextManagementState: ManagementState = {
    ...params.managementState,
    campaigns: params.managementState.campaigns.map((c) =>
      c.campaignId === campaign.campaignId ? updatedCampaign : c,
    ),
    lastSavedAt: now,
  };

  const nextWf = appendCampaignLog(
    params.workflowState,
    params.actorId,
    params.orgState,
    'campaign_status_updated',
    `Kampanye "${campaign.name}" beralih ${campaign.status} -> ${params.nextStatus}`,
    cleanReason,
    now,
  );

  return {
    ok: true,
    managementState: nextManagementState,
    workflowState: nextWf,
  };
}

export function archiveCampaignRecord(params: {
  managementState: ManagementState;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  actorId: string;
  campaignId: string;
  reason: string;
}): {
  ok: boolean;
  managementState: ManagementState;
  workflowState: WorkflowState;
  error?: string;
} {
  const campaign = params.managementState.campaigns.find((c) => c.campaignId === params.campaignId);
  if (!campaign) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: 'Kampanye tidak ditemukan.',
    };
  }
  const perm = canManageCampaignStatus(params.orgState, params.actorId);
  if (!perm.allowed) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: perm.reason,
    };
  }

  const now = Date.now();
  const cleanReason = params.reason.trim() || 'Diarsipkan untuk histori manajemen.';
  const updated: CampaignRecord = {
    ...campaign,
    isArchived: true,
    archivedAt: now,
    archiveReason: cleanReason,
    updatedAt: now,
  };

  return {
    ok: true,
    managementState: {
      ...params.managementState,
      campaigns: params.managementState.campaigns.map((c) =>
        c.campaignId === campaign.campaignId ? updated : c,
      ),
      lastSavedAt: now,
    },
    workflowState: appendCampaignLog(
      params.workflowState,
      params.actorId,
      params.orgState,
      'campaign_status_updated',
      `Kampanye "${campaign.name}" diarsipkan (seluruh relasi & riwayat tetap utuh)`,
      cleanReason,
      now,
    ),
  };
}

export interface CampaignFilterCriteria {
  search?: string;
  status?: CampaignStatus | 'all';
  productId?: string | 'all';
  writerId?: string | 'all';
  performanceTier?: CampaignPerformanceTier | 'all';
  dateFromIso?: string;
  dateToIso?: string;
  archiveMode?: 'all' | 'active_only' | 'archived_only';
}

export function filterCampaigns(
  campaigns: CampaignRecord[],
  criteria: CampaignFilterCriteria = {},
): CampaignRecord[] {
  return campaigns.filter((c) => {
    if (criteria.archiveMode === 'active_only' && c.isArchived) return false;
    if (criteria.archiveMode === 'archived_only' && !c.isArchived && c.status !== 'Completed' && c.status !== 'Cancelled') {
      return false;
    }
    if (criteria.status && criteria.status !== 'all' && c.status !== criteria.status) {
      return false;
    }
    if (criteria.productId && criteria.productId !== 'all' && c.productId !== criteria.productId) {
      return false;
    }
    if (
      criteria.writerId &&
      criteria.writerId !== 'all' &&
      !c.writerIds.includes(criteria.writerId)
    ) {
      return false;
    }
    if (
      criteria.performanceTier &&
      criteria.performanceTier !== 'all' &&
      c.performanceSummary.tier !== criteria.performanceTier
    ) {
      return false;
    }
    if (criteria.dateFromIso) {
      const fromTs = Date.parse(`${criteria.dateFromIso}T00:00:00.000Z`);
      if (Number.isFinite(fromTs) && c.createdAt < fromTs) return false;
    }
    if (criteria.dateToIso) {
      const toTs = Date.parse(`${criteria.dateToIso}T23:59:59.999Z`);
      if (Number.isFinite(toTs) && c.createdAt > toTs) return false;
    }
    if (criteria.search?.trim()) {
      const q = criteria.search.trim().toLowerCase();
      const hay = `${c.campaignId} ${c.name} ${c.productName} ${c.productCategory} ${c.notes}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export interface ResolvedCampaignRelations {
  campaign: CampaignRecord;
  candidate: ProductCandidate | null;
  dossiers: ResearchState['dossiers'];
  productApprovals: ResearchState['approvalRecords'];
  contentProjects: ContentProductionState['projects'];
  briefs: ContentProductionState['briefs'];
  drafts: ContentProductionState['drafts'];
  qualityReviews: ContentProductionState['qualityReviews'];
  tasks: WorkflowState['tasks'];
  publications: CampaignPublicationRecord[];
  performanceRecords: PerformanceRecord[];
  feedbackRecords: PerformanceFeedbackRecord[];
}

export function resolveCampaignRelations(params: {
  campaign: CampaignRecord;
  managementState: ManagementState;
  researchState: ResearchState;
  contentState: ContentProductionState;
  workflowState: WorkflowState;
}): ResolvedCampaignRelations {
  const { campaign, managementState, researchState, contentState, workflowState } = params;
  const contentProjects = contentState.projects.filter(
    (p) =>
      campaign.relatedContentProjectIds.includes(p.id) || p.productId === campaign.productId,
  );
  const projIds = new Set(contentProjects.map((p) => p.id));

  return {
    campaign,
    candidate: researchState.candidates.find((c) => c.id === campaign.productId) ?? null,
    dossiers: researchState.dossiers.filter(
      (d) => d.productId === campaign.productId || campaign.relatedDossierIds.includes(d.id),
    ),
    productApprovals: researchState.approvalRecords.filter(
      (a) => a.productId === campaign.productId || campaign.relatedProductApprovalIds.includes(a.id),
    ),
    contentProjects,
    briefs: contentState.briefs.filter((b) => projIds.has(b.projectId)),
    drafts: contentState.drafts.filter((d) => projIds.has(d.projectId)),
    qualityReviews: contentState.qualityReviews.filter((r) => projIds.has(r.projectId)),
    tasks: workflowState.tasks.filter(
      (t) => campaign.relatedTaskIds.includes(t.taskId) || t.linkedProductId === campaign.productId,
    ),
    publications: managementState.publications.filter(
      (p) => p.campaignId === campaign.campaignId || projIds.has(p.contentProjectId),
    ),
    performanceRecords: managementState.performanceRecords.filter(
      (r) => r.campaignId === campaign.campaignId || r.productId === campaign.productId,
    ),
    feedbackRecords: managementState.feedbackRecords.filter(
      (f) => f.sourceCampaignIds.includes(campaign.campaignId) || campaign.feedbackIds.includes(f.id),
    ),
  };
}
