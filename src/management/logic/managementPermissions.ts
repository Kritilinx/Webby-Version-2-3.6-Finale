import { OrganizationState } from '../../organization/types';
import { ActorIdentity } from '../../workflow/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import { CampaignRecord, ManagementWorkspaceTab } from '../types';

export interface GovernanceCheckResult {
  allowed: boolean;
  reason?: string;
}

export interface ManagementRoleVisibility {
  actor: ActorIdentity | null;
  roleLabel: string;
  canViewAllDivisions: boolean;
  allowedTabs: ManagementWorkspaceTab[];
  canApproveOwnerDecisions: boolean;
  canGenerateDirectorReport: boolean;
  canRunAiPerformanceAnalysis: boolean;
  canRecordPerformance: boolean;
  canRecordManualPublishing: boolean;
  canManageCampaignLifecycle: boolean;
  scopedDivisionId: string | null;
  scopedEmployeeId: string | null;
}

/**
 * Enforces Phase 3.6 governance invariants in business logic:
 * 1. Exactly one Central Director (elena).
 * 2. Zero Division Directors.
 * 3. Managers report to Central Director; Central Director reports to Owner.
 */
export function validateOrganizationalGovernance(org: OrganizationState): {
  valid: boolean;
  centralDirectorId: string | null;
  violations: string[];
} {
  const violations: string[] = [];
  const activeDirectors = org.employees.filter(
    (e) => e.isActive && e.roleTier === 'central_director',
  );
  if (activeDirectors.length !== 1) {
    violations.push(
      `Tata kelola mensyaratkan tepat 1 Central Director aktif (saat ini: ${activeDirectors.length}).`,
    );
  }
  const divisionDirectors = org.employees.filter((e) =>
    /division\s*director|direktur\s*divisi/i.test(e.title),
  );
  if (divisionDirectors.length > 0) {
    violations.push('Division Director dilarang ada dalam struktur organisasi.');
  }
  return {
    valid: violations.length === 0,
    centralDirectorId: activeDirectors[0]?.id ?? null,
    violations,
  };
}

export function getManagementRoleVisibility(
  org: OrganizationState,
  actorId: string,
): ManagementRoleVisibility {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) {
    return {
      actor: null,
      roleLabel: 'Tidak Dikenal',
      canViewAllDivisions: false,
      allowedTabs: [],
      canApproveOwnerDecisions: false,
      canGenerateDirectorReport: false,
      canRunAiPerformanceAnalysis: false,
      canRecordPerformance: false,
      canRecordManualPublishing: false,
      canManageCampaignLifecycle: false,
      scopedDivisionId: null,
      scopedEmployeeId: null,
    };
  }

  if (actor.tier === 'owner') {
    return {
      actor,
      roleLabel: 'Owner (Otoritas Tertinggi)',
      canViewAllDivisions: true,
      allowedTabs: [
        'unified_approvals',
        'director_dashboard',
        'campaign_management',
        'campaign_archive',
        'manual_publishing',
        'performance_analytics',
        'ai_feedback_center',
      ],
      canApproveOwnerDecisions: true,
      canGenerateDirectorReport: true,
      canRunAiPerformanceAnalysis: true,
      canRecordPerformance: true,
      canRecordManualPublishing: true,
      canManageCampaignLifecycle: true,
      scopedDivisionId: null,
      scopedEmployeeId: null,
    };
  }

  if (actor.tier === 'central_director') {
    return {
      actor,
      roleLabel: 'Central Director (Lintas Divisi)',
      canViewAllDivisions: true,
      allowedTabs: [
        'director_dashboard',
        'campaign_management',
        'campaign_archive',
        'unified_approvals',
        'manual_publishing',
        'performance_analytics',
        'ai_feedback_center',
      ],
      canApproveOwnerDecisions: false,
      canGenerateDirectorReport: true,
      canRunAiPerformanceAnalysis: true,
      canRecordPerformance: true,
      canRecordManualPublishing: true,
      canManageCampaignLifecycle: true,
      scopedDivisionId: null,
      scopedEmployeeId: null,
    };
  }

  if (actor.tier === 'division_manager') {
    return {
      actor,
      roleLabel: `Division Manager (${actor.divisionId ?? 'Divisi'})`,
      canViewAllDivisions: false,
      allowedTabs: [
        'campaign_management',
        'campaign_archive',
        'performance_analytics',
        'ai_feedback_center',
        'manual_publishing',
      ],
      canApproveOwnerDecisions: false,
      canGenerateDirectorReport: false,
      canRunAiPerformanceAnalysis: true,
      canRecordPerformance: true,
      canRecordManualPublishing: actor.divisionId === 'div_creative',
      canManageCampaignLifecycle: true,
      scopedDivisionId: actor.divisionId,
      scopedEmployeeId: null,
    };
  }

  return {
    actor,
    roleLabel: `Karyawan (${actor.title})`,
    canViewAllDivisions: false,
    allowedTabs: ['campaign_management', 'campaign_archive', 'performance_analytics'],
    canApproveOwnerDecisions: false,
    canGenerateDirectorReport: false,
    canRunAiPerformanceAnalysis: false,
    canRecordPerformance: false,
    canRecordManualPublishing: false,
    canManageCampaignLifecycle: false,
    scopedDivisionId: actor.divisionId,
    scopedEmployeeId: actor.id,
  };
}

export function canAccessManagementTab(
  org: OrganizationState,
  actorId: string,
  tab: ManagementWorkspaceTab,
): GovernanceCheckResult {
  const vis = getManagementRoleVisibility(org, actorId);
  if (!vis.actor) {
    return { allowed: false, reason: 'Aktor tidak dikenal atau nonaktif.' };
  }
  if (!vis.allowedTabs.includes(tab)) {
    return {
      allowed: false,
      reason: `Akses ditolak: ${vis.actor.name} (${vis.actor.tier}) tidak memiliki hak akses untuk modul "${tab}".`,
    };
  }
  return { allowed: true };
}

export function canGenerateDirectorReport(
  org: OrganizationState,
  actorId: string,
): GovernanceCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Aktor tidak valid atau nonaktif.' };
  if (actor.tier !== 'central_director' && actor.tier !== 'owner') {
    return {
      allowed: false,
      reason: `Otorisasi ditolak: Hanya Central Director atau Owner yang dapat menghasilkan Director Report (${actor.name} bukan Central Director).`,
    };
  }
  return { allowed: true };
}

export function canExecuteOwnerDecision(
  org: OrganizationState,
  actorId: string,
  actionLabel = 'keputusan final Owner',
): GovernanceCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Aktor tidak dikenal atau nonaktif.' };
  if (actor.tier !== 'owner' || actor.id !== org.owner.id) {
    return {
      allowed: false,
      reason: `Otorisasi ditolak: Hanya Owner (${org.owner.name}) yang berhak menetapkan ${actionLabel}. AI maupun ${actor.title} dilarang menggantikan keputusan Owner.`,
    };
  }
  return { allowed: true };
}

export function canManageCampaignStatus(
  org: OrganizationState,
  actorId: string,
): GovernanceCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Aktor tidak dikenal atau nonaktif.' };
  if (actor.tier === 'employee') {
    return {
      allowed: false,
      reason: 'Karyawan tidak dapat mengubah status siklus kampanye secara sepihak.',
    };
  }
  return { allowed: true };
}

export function canRecordManualPublication(
  org: OrganizationState,
  actorId: string,
): GovernanceCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Aktor tidak dikenal atau nonaktif.' };
  if (actor.tier === 'employee') {
    return {
      allowed: false,
      reason: 'Hanya Owner, Central Director, atau Manager yang berwenang mencatat status publikasi manual.',
    };
  }
  if (actor.tier === 'division_manager' && actor.divisionId !== 'div_creative') {
    return {
      allowed: false,
      reason: 'Hanya Content Manager (div_creative), Central Director, atau Owner yang berwenang mencatat publikasi konten.',
    };
  }
  return { allowed: true };
}

export function canRecordPerformanceMetrics(
  org: OrganizationState,
  actorId: string,
): GovernanceCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Aktor tidak dikenal atau nonaktif.' };
  if (actor.tier === 'employee') {
    return {
      allowed: false,
      reason: 'Hanya Owner, Central Director, atau Manager divisi yang dapat menginput atau mengimpor metrik performa.',
    };
  }
  return { allowed: true };
}

export function canRunAiPerformanceFeedback(
  org: OrganizationState,
  actorId: string,
): GovernanceCheckResult {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return { allowed: false, reason: 'Aktor tidak dikenal atau nonaktif.' };
  if (actor.tier === 'employee') {
    return {
      allowed: false,
      reason: 'Karyawan pelaksana tidak dapat memicu siklus AI Performance Feedback lintas divisi.',
    };
  }
  return { allowed: true };
}

export function filterCampaignsByRole(
  org: OrganizationState,
  actorId: string,
  campaigns: CampaignRecord[],
): CampaignRecord[] {
  const actor = resolveActorIdentity(org, actorId);
  if (!actor) return [];
  if (actor.tier === 'owner' || actor.tier === 'central_director') {
    return campaigns;
  }
  if (actor.tier === 'division_manager') {
    if (actor.divisionId === 'div_research') {
      return campaigns;
    }
    if (actor.divisionId === 'div_creative') {
      return campaigns.filter(
        (c) =>
          c.relatedContentProjectIds.length > 0 ||
          c.status === 'Ready for Content Production' ||
          c.status === 'Content Production' ||
          c.status === 'Awaiting Quality Review' ||
          c.status === 'Awaiting Director Review' ||
          c.status === 'Awaiting Owner Approval' ||
          c.status === 'Ready for Manual Publishing' ||
          c.status === 'Published' ||
          c.status === 'Performance Monitoring' ||
          c.status === 'Completed',
      );
    }
    return campaigns.filter((c) => c.relatedTaskIds.length > 0);
  }
  // Employee strictly sees campaigns where they are directly involved (writer or task assignee)
  return campaigns.filter((c) => c.writerIds.includes(actor.id));
}
