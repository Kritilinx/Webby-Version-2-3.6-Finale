import { ContentProductionState } from '../../content/types';
import { OrganizationState } from '../../organization/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import { ActivityLogEntry, WorkflowState } from '../../workflow/types';
import {
  CampaignPublicationRecord,
  ManagementState,
  ManualPublicationStatus,
  PublishingPlatform,
} from '../types';
import { canRecordManualPublication } from './managementPermissions';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function appendPubLog(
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
        id: makeId('log_pub'),
        timestamp: now,
        actorId: actor?.id ?? actorId,
        actorName: actor?.name ?? actorId,
        actorTier: actor?.tier ?? 'owner',
        divisionId: 'div_creative',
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

export interface RecordManualPublicationInput {
  contentProjectId: string;
  platform: PublishingPlatform;
  publishedUrl: string;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  status: ManualPublicationStatus;
  notes?: string;
}

/**
 * Records or updates manual content publishing status strictly AFTER Owner Content Approval.
 * Auto-publishing is permanently disabled in Phase 3.6.
 */
export function recordManualPublication(params: {
  managementState: ManagementState;
  contentState: ContentProductionState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  input: RecordManualPublicationInput;
}): {
  ok: boolean;
  publication?: CampaignPublicationRecord;
  managementState: ManagementState;
  workflowState: WorkflowState;
  error?: string;
} {
  const perm = canRecordManualPublication(params.orgState, params.actorId);
  if (!perm.allowed) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: perm.reason,
    };
  }

  const project = params.contentState.projects.find(
    (p) => p.id === params.input.contentProjectId,
  );
  if (!project) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: 'Proyek konten tidak ditemukan.',
    };
  }

  const hasOwnerApproval =
    project.ownerDecision === 'Approved' &&
    project.ownerDecisionBy === params.orgState.owner.id &&
    Boolean(project.selectedDraftId) &&
    (project.status === 'Approved' || project.status === 'Ready for Manual Publishing');

  if (!hasOwnerApproval) {
    const err = `Publikasi manual ditolak: konten "${project.productName}" belum memiliki Owner Content Approval resmi.`;
    const loggedWf = appendPubLog(
      params.workflowState,
      params.actorId,
      params.orgState,
      'content_publish_blocked',
      `Pencatatan publikasi manual ditolak untuk "${project.productName}"`,
      err,
    );
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: loggedWf,
      error: err,
    };
  }

  if (params.input.status === 'Published' && !params.input.publishedUrl.trim()) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: 'URL hasil publikasi wajib diisi ketika status diubah ke Published.',
    };
  }

  const selectedDraft = params.contentState.drafts.find(
    (d) => d.id === project.selectedDraftId,
  );
  const linkedCampaign = params.managementState.campaigns.find(
    (c) =>
      c.relatedContentProjectIds.includes(project.id) || c.productId === project.productId,
  );
  const campaignId = linkedCampaign?.campaignId ?? `cmp_${project.productId}`;
  const now = Date.now();
  const isoNow = new Date(now).toISOString().slice(0, 10);

  const existing = params.managementState.publications.find(
    (pub) =>
      pub.contentProjectId === project.id &&
      pub.platform === params.input.platform &&
      pub.selectedDraftId === project.selectedDraftId,
  );

  const record: CampaignPublicationRecord = existing
    ? {
        ...existing,
        campaignId,
        publishedUrl: params.input.publishedUrl.trim(),
        scheduledAt: params.input.scheduledAt?.trim() || null,
        publishedAt:
          params.input.status === 'Published'
            ? (params.input.publishedAt?.trim() || existing.publishedAt || isoNow)
            : (params.input.publishedAt?.trim() || null),
        status: params.input.status,
        notes: (params.input.notes ?? '').trim(),
        recordedBy: params.actorId,
        updatedAt: now,
        autoPublishAttempted: false,
      }
    : {
        id: makeId('mpub'),
        campaignId,
        contentProjectId: project.id,
        selectedDraftId: project.selectedDraftId!,
        productId: project.productId,
        productName: project.productName,
        writerId: selectedDraft?.writerId ?? 'unknown_writer',
        writerName: selectedDraft?.writerName ?? 'Writer Terpilih',
        platform: params.input.platform,
        publishedUrl: params.input.publishedUrl.trim(),
        scheduledAt: params.input.scheduledAt?.trim() || null,
        publishedAt:
          params.input.status === 'Published'
            ? (params.input.publishedAt?.trim() || isoNow)
            : (params.input.publishedAt?.trim() || null),
        status: params.input.status,
        notes: (params.input.notes ?? '').trim(),
        recordedBy: params.actorId,
        createdAt: now,
        updatedAt: now,
        autoPublishAttempted: false,
      };

  const nextPublications = existing
    ? params.managementState.publications.map((p) => (p.id === existing.id ? record : p))
    : [record, ...params.managementState.publications];

  const nextCampaigns = params.managementState.campaigns.map((c) => {
    if (c.campaignId !== campaignId) return c;
    const nextPubIds = Array.from(new Set([...c.publicationIds, record.id]));
    const shouldMoveToPublished =
      params.input.status === 'Published' &&
      c.status !== 'Performance Monitoring' &&
      c.status !== 'Completed' &&
      c.status !== 'Paused' &&
      c.status !== 'Cancelled';
    return {
      ...c,
      publicationIds: nextPubIds,
      status: shouldMoveToPublished ? ('Published' as const) : c.status,
      statusHistory: shouldMoveToPublished
        ? [
            ...c.statusHistory,
            {
              id: makeId('ctrans'),
              fromStatus: c.status,
              toStatus: 'Published' as const,
              changedAt: now,
              changedBy: params.actorId,
              reason: `Publikasi manual dicatat pada ${record.platform} (${record.publishedUrl}).`,
            },
          ]
        : c.statusHistory,
      updatedAt: now,
    };
  });

  const nextWf = appendPubLog(
    params.workflowState,
    params.actorId,
    params.orgState,
    'manual_publication_recorded',
    `Publikasi manual "${project.productName}" dicatat: ${record.status} (${record.platform})`,
    record.publishedUrl ? `URL: ${record.publishedUrl}` : record.notes || 'Tanpa URL',
    now,
  );

  return {
    ok: true,
    publication: record,
    managementState: {
      ...params.managementState,
      publications: nextPublications,
      campaigns: nextCampaigns,
      lastSavedAt: now,
    },
    workflowState: nextWf,
  };
}

/**
 * Explicit runtime guard verifying that Phase 3.6 never permits automatic publishing.
 */
export function attemptAutomatedPublishBlocked(params: {
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  projectName: string;
}): { ok: false; workflowState: WorkflowState; error: string } {
  const error =
    'Auto-publishing diblokir: sistem Virtual Office AI beroperasi 100% tanpa integrasi auto-posting media sosial dan mewajibkan publikasi manual oleh manusia.';
  const actor = resolveActorIdentity(params.orgState, params.actorId);
  const now = Date.now();
  const nextWf: WorkflowState = {
    ...params.workflowState,
    activityLogs: [
      {
        id: makeId('log_autopub_blk'),
        timestamp: now,
        actorId: actor?.id ?? params.actorId,
        actorName: actor?.name ?? params.actorId,
        actorTier: actor?.tier ?? 'employee',
        divisionId: 'div_creative',
        taskId: null,
        approvalId: null,
        activityType: 'content_publish_blocked',
        summary: `Percobaan auto-publishing diblokir untuk "${params.projectName}"`,
        details: error,
      },
      ...params.workflowState.activityLogs,
    ],
    lastSavedAt: now,
  };
  return { ok: false, workflowState: nextWf, error };
}
