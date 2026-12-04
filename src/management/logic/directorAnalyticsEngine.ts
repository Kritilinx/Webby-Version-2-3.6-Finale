import { ContentProductionState } from '../../content/types';
import { OrganizationState } from '../../organization/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import { WorkflowState } from '../../workflow/types';
import {
  DirectorCompanyOverviewMetrics,
  DirectorDepartmentPerformanceRow,
  DirectorEmployeePerformanceRow,
  DirectorReportPeriodType,
  DirectorReportRecord,
  ManagementState,
} from '../types';
import { canGenerateDirectorReport } from './managementPermissions';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function computeDirectorCompanyOverview(
  managementState: ManagementState,
): DirectorCompanyOverviewMetrics {
  const campaigns = managementState.campaigns;
  return {
    totalCampaigns: campaigns.length,
    activeCampaigns: campaigns.filter(
      (c) =>
        !c.isArchived &&
        c.status !== 'Completed' &&
        c.status !== 'Paused' &&
        c.status !== 'Cancelled',
    ).length,
    awaitingOwnerApproval: campaigns.filter(
      (c) => c.status === 'Awaiting Product Approval' || c.status === 'Awaiting Owner Approval',
    ).length,
    readyToPublish: campaigns.filter((c) => c.status === 'Ready for Manual Publishing').length,
    publishedCampaigns: campaigns.filter(
      (c) => c.status === 'Published' || c.status === 'Performance Monitoring',
    ).length,
    completedCampaigns: campaigns.filter((c) => c.status === 'Completed').length,
    problematicCampaigns: campaigns.filter(
      (c) => c.status === 'Paused' || c.status === 'Cancelled',
    ).length,
  };
}

export function computeDepartmentPerformance(params: {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  contentState: ContentProductionState;
  windowStartTs?: number;
  windowEndTs?: number;
}): DirectorDepartmentPerformanceRow[] {
  const { orgState, workflowState, contentState, windowStartTs, windowEndTs } = params;
  const inWindow = (ts: number) =>
    (windowStartTs === undefined || ts >= windowStartTs) &&
    (windowEndTs === undefined || ts <= windowEndTs);

  const tasksInWindow = workflowState.tasks.filter((t) => inWindow(t.updatedAt));
  const reviewsInWindow = contentState.qualityReviews.filter((r) => inWindow(r.reviewedAt));

  return orgState.divisions
    .filter((d) => d.isActive)
    .map((div) => {
      const divTasks = tasksInWindow.filter((t) => t.divisionId === div.id);
      const completedTasks = divTasks.filter(
        (t) => t.status === 'Completed' || t.status === 'Approved',
      );
      const pendingTasks = divTasks.filter(
        (t) =>
          t.status !== 'Completed' &&
          t.status !== 'Approved' &&
          t.status !== 'Rejected' &&
          t.status !== 'Failed' &&
          !t.isCancelled,
      );
      const revisionCount = divTasks.reduce(
        (sum, t) => sum + t.statusHistory.filter((s) => s.toStatus === 'Revision').length,
        0,
      );

      const durationsHours = completedTasks
        .map((t) => {
          const doneTransition = [...t.statusHistory]
            .reverse()
            .find((s) => s.toStatus === 'Completed' || s.toStatus === 'Approved');
          const endTs = doneTransition?.timestamp ?? t.updatedAt;
          return endTs >= t.createdAt ? (endTs - t.createdAt) / 3_600_000 : null;
        })
        .filter((h): h is number => h !== null);

      const avgCompletionHours =
        durationsHours.length > 0
          ? Number(
              (durationsHours.reduce((a, b) => a + b, 0) / durationsHours.length).toFixed(1),
            )
          : null;

      const isCreative = div.id === 'div_creative';
      const totalReviewedDrafts = isCreative ? reviewsInWindow.length : 0;
      const qaPassedDrafts = isCreative
        ? reviewsInWindow.filter((r) => r.decision === 'Pass').length
        : 0;
      const qaPassRatePercent =
        totalReviewedDrafts > 0
          ? Math.round((qaPassedDrafts / totalReviewedDrafts) * 100)
          : null;

      return {
        divisionId: div.id,
        divisionName: div.name,
        totalTasks: divTasks.length,
        completedTasks: completedTasks.length,
        pendingTasks: pendingTasks.length,
        revisionCount,
        avgCompletionHours,
        qaPassedDrafts,
        totalReviewedDrafts,
        qaPassRatePercent,
      };
    });
}

export function computeEmployeePerformance(params: {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  contentState: ContentProductionState;
  managementState: ManagementState;
  windowStartTs?: number;
  windowEndTs?: number;
}): DirectorEmployeePerformanceRow[] {
  const { orgState, workflowState, contentState, managementState, windowStartTs, windowEndTs } =
    params;
  const inWindow = (ts: number) =>
    (windowStartTs === undefined || ts >= windowStartTs) &&
    (windowEndTs === undefined || ts <= windowEndTs);

  const tasksInWindow = workflowState.tasks.filter((t) => inWindow(t.updatedAt));
  const divNameMap = new Map(orgState.divisions.map((d) => [d.id, d.name]));

  return orgState.employees
    .filter((e) => e.isActive)
    .map((emp) => {
      const empTasks = tasksInWindow.filter((t) => t.assignedTo === emp.id);
      const completedTasks = empTasks.filter(
        (t) => t.status === 'Completed' || t.status === 'Approved',
      );
      const tasksWithDue = completedTasks.filter((t) => t.dueDate !== null);
      const onTimeCount = tasksWithDue.filter((t) => {
        const doneTransition = [...t.statusHistory]
          .reverse()
          .find((s) => s.toStatus === 'Completed' || s.toStatus === 'Approved');
        const finishedAt = doneTransition?.timestamp ?? t.updatedAt;
        return t.dueDate !== null && finishedAt <= t.dueDate;
      }).length;

      const onTimeRatePercent =
        tasksWithDue.length > 0 ? Math.round((onTimeCount / tasksWithDue.length) * 100) : null;

      const taskRevisions = empTasks.reduce(
        (sum, t) => sum + t.statusHistory.filter((s) => s.toStatus === 'Revision').length,
        0,
      );
      const draftRevisions = contentState.revisions.filter(
        (r) => r.writerId === emp.id && inWindow(r.requestedAt),
      ).length;
      const revisionCount = taskRevisions + draftRevisions;

      const writerReviews = contentState.qualityReviews.filter(
        (r) => r.writerId === emp.id && inWindow(r.reviewedAt),
      );
      const qualityScoreAvg =
        writerReviews.length > 0
          ? Number(
              (
                writerReviews.reduce((sum, r) => sum + r.overallScore, 0) / writerReviews.length
              ).toFixed(1),
            )
          : completedTasks.length > 0
            ? Number(
                Math.max(
                  40,
                  95 - taskRevisions * 10,
                ).toFixed(1),
              )
            : null;

      // Never equate quantity with quality: label comes strictly from quality metrics
      const qualityLabel =
        qualityScoreAvg === null
          ? 'Belum Ada Penilaian'
          : writerReviews.length > 0
            ? qualityScoreAvg >= 80
              ? `Tinggi (QA ${qualityScoreAvg}/100)`
              : qualityScoreAvg >= 65
                ? `Cukup (QA ${qualityScoreAvg}/100)`
                : `Perlu Perbaikan (QA ${qualityScoreAvg}/100)`
            : `${completedTasks.length} tugas selesai (${revisionCount} revisi)`;

      const campaignContributions = managementState.campaigns.filter(
        (c) =>
          c.writerIds.includes(emp.id) ||
          c.relatedTaskIds.some((tid) => empTasks.some((et) => et.taskId === tid)),
      ).length;

      const totalCommissionIdr = managementState.performanceRecords
        .filter((r) => r.writerId === emp.id && r.commission !== null)
        .reduce((sum, r) => sum + (r.commission ?? 0), 0);

      return {
        employeeId: emp.id,
        employeeName: emp.name,
        title: emp.title,
        divisionId: emp.divisionId ?? 'executive',
        divisionName: emp.divisionId ? (divNameMap.get(emp.divisionId) ?? emp.divisionId) : 'Lintas Divisi',
        totalTasks: empTasks.length,
        completedTasks: completedTasks.length,
        onTimeCount,
        onTimeRatePercent,
        revisionCount,
        qualityScoreAvg,
        qualityLabel,
        campaignContributionCount: campaignContributions,
        totalCommissionIdr,
      };
    });
}

export function generateDirectorReport(params: {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  contentState: ContentProductionState;
  managementState: ManagementState;
  actorId: string;
  periodType: DirectorReportPeriodType;
  now?: number;
}): {
  ok: boolean;
  report?: DirectorReportRecord;
  managementState: ManagementState;
  workflowState: WorkflowState;
  error?: string;
} {
  const perm = canGenerateDirectorReport(params.orgState, params.actorId);
  if (!perm.allowed) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: perm.reason,
    };
  }

  const actor = resolveActorIdentity(params.orgState, params.actorId)!;
  const now = params.now ?? Date.now();
  const daysBack = params.periodType === 'Daily' ? 1 : params.periodType === 'Weekly' ? 7 : 30;
  const windowStartTs = now - daysBack * 86_400_000;
  const startDate = new Date(windowStartTs).toISOString().slice(0, 10);
  const endDate = new Date(now).toISOString().slice(0, 10);

  const companyOverview = computeDirectorCompanyOverview(params.managementState);
  const departmentPerformance = computeDepartmentPerformance({
    orgState: params.orgState,
    workflowState: params.workflowState,
    contentState: params.contentState,
    windowStartTs,
    windowEndTs: now,
  });
  const employeePerformance = computeEmployeePerformance({
    orgState: params.orgState,
    workflowState: params.workflowState,
    contentState: params.contentState,
    managementState: params.managementState,
    windowStartTs,
    windowEndTs: now,
  });

  const researchDept = departmentPerformance.find((d) => d.divisionId === 'div_research');
  const creativeDept = departmentPerformance.find((d) => d.divisionId === 'div_creative');

  const keyFindings: string[] = [
    `Total kampanye tercatat: ${companyOverview.totalCampaigns} (${companyOverview.activeCampaigns} aktif, ${companyOverview.awaitingOwnerApproval} menunggu Owner Approval, ${companyOverview.readyToPublish} siap publish manual, ${companyOverview.publishedCampaigns} sudah publish/monitoring, ${companyOverview.completedCampaigns} selesai, ${companyOverview.problematicCampaigns} pause/batal).`,
    researchDept
      ? `Research Division: ${researchDept.completedTasks} selesai, ${researchDept.pendingTasks} tertunda, ${researchDept.revisionCount} revisi.`
      : 'Research Division belum memiliki data tugas pada periode ini.',
    creativeDept
      ? `Creative & Content Studio: ${creativeDept.completedTasks} selesai, ${creativeDept.pendingTasks} tertunda, ${creativeDept.qaPassedDrafts}/${creativeDept.totalReviewedDrafts} draf lolos Quality Review.`
      : 'Creative & Content Studio belum memiliki data tugas pada periode ini.',
  ];

  const report: DirectorReportRecord = {
    id: makeId('drep'),
    periodType: params.periodType,
    periodLabel: `${params.periodType} Report (${startDate} s.d. ${endDate})`,
    startDate,
    endDate,
    generatedBy: actor.id,
    generatedByName: actor.name,
    createdAt: now,
    companyOverview,
    departmentPerformance,
    employeePerformance,
    keyFindings,
    actionableSummary: `Disusun oleh ${actor.name} strictly berdasarkan data aktual database (${params.workflowState.tasks.length} tugas, ${params.managementState.campaigns.length} kampanye, ${params.managementState.performanceRecords.length} catatan performa).`,
    isGroundedInActualDb: true,
  };

  const nextManagementState: ManagementState = {
    ...params.managementState,
    directorReports: [report, ...params.managementState.directorReports],
    lastSavedAt: now,
  };

  const nextWorkflowState: WorkflowState = {
    ...params.workflowState,
    activityLogs: [
      {
        id: makeId('log_drep'),
        timestamp: now,
        actorId: actor.id,
        actorName: actor.name,
        actorTier: actor.tier,
        divisionId: null,
        taskId: null,
        approvalId: null,
        activityType: 'director_report_generated',
        summary: `${actor.name} menghasilkan ${report.periodLabel}`,
        details: keyFindings[0],
      },
      ...params.workflowState.activityLogs,
    ],
    lastSavedAt: now,
  };

  return {
    ok: true,
    report,
    managementState: nextManagementState,
    workflowState: nextWorkflowState,
  };
}
