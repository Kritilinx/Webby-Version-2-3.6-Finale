import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  FileBarChart2,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ContentProductionState } from '../../content/types';
import {
  computeDepartmentPerformance,
  computeDirectorCompanyOverview,
  computeEmployeePerformance,
} from '../../management/logic/directorAnalyticsEngine';
import {
  canGenerateDirectorReport,
  validateOrganizationalGovernance,
} from '../../management/logic/managementPermissions';
import {
  DirectorReportPeriodType,
  ManagementState,
} from '../../management/types';
import {
  getCentralDirector,
  getDisplayEmployeeId,
} from '../../organization/logic/organizationService';
import { OrganizationState } from '../../organization/types';
import { WorkflowState } from '../../workflow/types';

export interface DirectorDashboardViewProps {
  activeActorId: string;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  contentState: ContentProductionState;
  managementState: ManagementState;
  onGenerateDirectorReport: (periodType: DirectorReportPeriodType) => {
    ok: boolean;
    error?: string;
    message?: string;
  };
}

export const DirectorDashboardView: React.FC<DirectorDashboardViewProps> = ({
  activeActorId,
  orgState,
  workflowState,
  contentState,
  managementState,
  onGenerateDirectorReport,
}) => {
  const [selectedReportId, setSelectedReportId] = useState<string | null>(
    () => managementState.directorReports[0]?.id ?? null,
  );
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const overview = useMemo(
    () => computeDirectorCompanyOverview(managementState),
    [managementState],
  );
  const departments = useMemo(
    () =>
      computeDepartmentPerformance({
        orgState,
        workflowState,
        contentState,
      }),
    [contentState, orgState, workflowState],
  );
  const employees = useMemo(
    () =>
      computeEmployeePerformance({
        orgState,
        workflowState,
        contentState,
        managementState,
      }),
    [contentState, managementState, orgState, workflowState],
  );
  const govCheck = useMemo(() => validateOrganizationalGovernance(orgState), [orgState]);
  const centralDirector = useMemo(() => getCentralDirector(orgState), [orgState]);
  const reportPerm = useMemo(
    () => canGenerateDirectorReport(orgState, activeActorId),
    [activeActorId, orgState],
  );

  const activeReport =
    managementState.directorReports.find((r) => r.id === selectedReportId) ??
    managementState.directorReports[0] ??
    null;

  const handleGenerate = (period: DirectorReportPeriodType) => {
    const res = onGenerateDirectorReport(period);
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error ?? 'Gagal membuat Director Report.' });
      return;
    }
    setFeedback({
      ok: true,
      text: res.message ?? `Laporan ${period} berhasil dibuat dari data aktual database.`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Governance Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 text-[#5c8d6d] shrink-0" />
          <div>
            <div className="text-xs font-semibold text-[#3b332b]">
              Director Command — {centralDirector?.name ?? 'Eteng Wowi'} (ID:{' '}
              {centralDirector ? getDisplayEmployeeId(centralDirector) : 'Eteng Wowi'} · Central Director)
            </div>
            <div className="text-[11px] text-[#6e6357]">
              {govCheck.valid
                ? 'Tata kelola valid: 1 Central Director, 0 Division Director, Manager melapor ke Central Director, Owner pemegang keputusan tertinggi.'
                : govCheck.violations.join(' ')}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['Daily', 'Weekly', 'Monthly'] as DirectorReportPeriodType[]).map((period) => (
            <button
              key={period}
              type="button"
              disabled={!reportPerm.allowed}
              onClick={() => handleGenerate(period)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {reportPerm.allowed ? (
                <FileBarChart2 className="h-3.5 w-3.5 text-[#5c8d6d]" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-[#9c8e7e]" />
              )}
              <span>Generate {period}</span>
            </button>
          ))}
        </div>
      </div>

      {!reportPerm.allowed && (
        <div className="rounded-xl border border-[#e6c99b] bg-[#fdf6e7] px-3.5 py-2.5 text-xs text-[#8a5a19]">
          {reportPerm.reason}
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            feedback.ok
              ? 'border-[#b9d7c2] bg-[#eef7f0] text-[#285939]'
              : 'border-[#efc4c4] bg-[#fdf1f1] text-[#8f2929]'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Company Overview */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#6e6357]">
          Company Overview (Data Kampanye Aktual)
        </h3>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { label: 'Total Kampanye', value: overview.totalCampaigns, tone: 'text-[#3b332b]' },
            { label: 'Kampanye Aktif', value: overview.activeCampaigns, tone: 'text-[#285939]' },
            { label: 'Menunggu Owner', value: overview.awaitingOwnerApproval, tone: 'text-[#b45309]' },
            { label: 'Siap Publish', value: overview.readyToPublish, tone: 'text-[#7c5295]' },
            { label: 'Sudah Publish', value: overview.publishedCampaigns, tone: 'text-[#1d4ed8]' },
            { label: 'Selesai', value: overview.completedCampaigns, tone: 'text-[#15803d]' },
            { label: 'Bermasalah / Pause', value: overview.problematicCampaigns, tone: 'text-[#b91c1c]' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] px-3 py-2.5"
            >
              <div className="text-[11px] font-medium text-[#6e6357]">{item.label}</div>
              <div className={`mt-1 text-xl font-bold tabular-nums ${item.tone}`}>
                {item.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Department Performance */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#6e6357]">
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Department Performance</span>
          </h3>
          <span className="text-[11px] text-[#6e6357]">
            Dihitung langsung dari catatan tugas & Quality Review aktual
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-[#dfd4c0] bg-[#fffcf5]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#dfd4c0] bg-[#faf4e8] text-[11px] font-semibold text-[#5c5146]">
              <tr>
                <th className="px-3 py-2.5">Divisi</th>
                <th className="px-3 py-2.5 text-right">Total Tugas</th>
                <th className="px-3 py-2.5 text-right">Selesai</th>
                <th className="px-3 py-2.5 text-right">Tertunda</th>
                <th className="px-3 py-2.5 text-right">Rata-rata Waktu</th>
                <th className="px-3 py-2.5 text-right">Revisi</th>
                <th className="px-3 py-2.5 text-right">Lolos Quality Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eee5d3]">
              {departments.map((dept) => (
                <tr key={dept.divisionId} className="hover:bg-[#faf4e8]/60">
                  <td className="px-3 py-2 font-semibold text-[#3b332b]">
                    {dept.divisionName}
                    <div className="text-[10px] font-normal text-[#6e6357]">{dept.divisionId}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{dept.totalTasks}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-[#285939]">
                    {dept.completedTasks}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-[#b45309]">
                    {dept.pendingTasks}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {dept.avgCompletionHours === null ? 'N/A' : `${dept.avgCompletionHours} jam`}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{dept.revisionCount}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {dept.totalReviewedDrafts > 0
                      ? `${dept.qaPassedDrafts}/${dept.totalReviewedDrafts} (${dept.qaPassRatePercent}%)`
                      : 'N/A'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Employee Performance */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#6e6357]">
            <Users className="h-3.5 w-3.5" />
            <span>Employee Performance (Kuantitas Dipisah dari Kualitas)</span>
          </h3>
          <span className="text-[11px] text-[#6e6357]">
            Penilaian kualitas bersumber dari QA Review & riwayat revisi, bukan jumlah tugas
          </span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-[#dfd4c0] bg-[#fffcf5]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#dfd4c0] bg-[#faf4e8] text-[11px] font-semibold text-[#5c5146]">
              <tr>
                <th className="px-3 py-2.5">Karyawan</th>
                <th className="px-3 py-2.5">Divisi</th>
                <th className="px-3 py-2.5 text-right">Tugas</th>
                <th className="px-3 py-2.5 text-right">Selesai</th>
                <th className="px-3 py-2.5 text-right">Ketepatan Waktu</th>
                <th className="px-3 py-2.5 text-right">Revisi</th>
                <th className="px-3 py-2.5">Kualitas Kerja</th>
                <th className="px-3 py-2.5 text-right">Kampanye</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eee5d3]">
              {employees.map((emp) => (
                <tr key={emp.employeeId} className="hover:bg-[#faf4e8]/60">
                  <td className="px-3 py-2">
                    <div className="font-semibold text-[#3b332b]">{emp.employeeName}</div>
                    <div className="text-[10px] text-[#6e6357]">{emp.title}</div>
                  </td>
                  <td className="px-3 py-2 text-[#5c5146]">{emp.divisionName}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{emp.totalTasks}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {emp.completedTasks}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {emp.onTimeRatePercent === null ? 'N/A' : `${emp.onTimeRatePercent}%`}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{emp.revisionCount}</td>
                  <td className="px-3 py-2 text-[#3b332b]">{emp.qualityLabel}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {emp.campaignContributionCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Director Periodic Reports History */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#6e6357]">
          Arsip Director Reports ({managementState.directorReports.length})
        </h3>
        {managementState.directorReports.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#d8cbb4] bg-[#faf4e8]/50 px-4 py-6 text-center text-xs text-[#6e6357]">
            Belum ada Director Report yang dibuat. Gunakan tombol Generate Daily / Weekly / Monthly di atas.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <div className="space-y-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2.5">
              {managementState.directorReports.map((rep) => {
                const active = activeReport?.id === rep.id;
                return (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => setSelectedReportId(rep.id)}
                    className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                      active
                        ? 'border-[#5c8d6d] bg-[#fffcf5] font-semibold text-[#3b332b]'
                        : 'border-transparent hover:bg-[#fffcf5]/70 text-[#5c5146]'
                    }`}
                  >
                    <div>{rep.periodLabel}</div>
                    <div className="mt-0.5 text-[10px] text-[#6e6357] tabular-nums">
                      Oleh {rep.generatedByName} •{' '}
                      {new Date(rep.createdAt).toLocaleString('id-ID')}
                    </div>
                  </button>
                );
              })}
            </div>
            {activeReport && (
              <div className="lg:col-span-2 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eee5d3] pb-2">
                  <div>
                    <div className="text-sm font-bold text-[#3b332b]">
                      {activeReport.periodLabel}
                    </div>
                    <div className="text-[11px] text-[#6e6357]">
                      Disusun oleh {activeReport.generatedByName} • Sumber: Database Aktual
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-[#285939] tabular-nums">
                    {activeReport.startDate} s.d. {activeReport.endDate}
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs text-[#3b332b]">
                  {activeReport.keyFindings.map((finding, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[#5c8d6d] shrink-0" />
                      <span>{finding}</span>
                    </li>
                  ))}
                </ul>
                <div className="rounded-lg border border-[#eee5d3] bg-[#faf4e8] px-3 py-2 text-[11px] text-[#5c5146]">
                  {activeReport.actionableSummary}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
