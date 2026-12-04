import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { ContentProductionState } from '../../content/types';
import { canExecuteOwnerDecision } from '../../management/logic/managementPermissions';
import {
  buildUnifiedApprovalQueue,
  UnifiedApprovalItem,
} from '../../management/logic/unifiedApprovalService';
import { OrganizationState } from '../../organization/types';
import { ResearchState } from '../../research/types';
import { ApprovalStatus, WorkflowState } from '../../workflow/types';

export interface UnifiedApprovalCenterViewProps {
  activeActorId: string;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  researchState: ResearchState;
  contentState: ContentProductionState;
  onDecideApproval: (params: {
    item: UnifiedApprovalItem;
    decision: Exclude<ApprovalStatus, 'Pending'>;
    notes: string;
    selectedDraftId?: string | null;
  }) => { ok: boolean; message?: string; error?: string };
}

export const UnifiedApprovalCenterView: React.FC<UnifiedApprovalCenterViewProps> = ({
  activeActorId,
  orgState,
  workflowState,
  researchState,
  contentState,
  onDecideApproval,
}) => {
  const [filterStatus, setFilterStatus] = useState<'all' | 'Pending' | 'Resolved'>('all');
  const [notesByItem, setNotesByItem] = useState<Record<string, string>>({});
  const [draftPickByItem, setDraftPickByItem] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const items = useMemo(
    () =>
      buildUnifiedApprovalQueue({
        orgState,
        workflowState,
        researchState,
        contentState,
      }),
    [contentState, orgState, researchState, workflowState],
  );

  const ownerAuth = useMemo(
    () => canExecuteOwnerDecision(orgState, activeActorId, 'keputusan Unified Approval Center'),
    [activeActorId, orgState],
  );

  const filteredItems = items.filter((item) => {
    if (filterStatus === 'Pending') return item.status === 'Pending';
    if (filterStatus === 'Resolved') return item.status !== 'Pending';
    return true;
  });

  const handleAction = (
    item: UnifiedApprovalItem,
    decision: Exclude<ApprovalStatus, 'Pending'>,
  ) => {
    const notes = notesByItem[item.unifiedId] ?? '';
    const selectedDraftId =
      draftPickByItem[item.unifiedId] ??
      item.selectedDraftId ??
      item.availableDraftOptions?.[0]?.draftId ??
      null;
    const res = onDecideApproval({
      item,
      decision,
      notes,
      selectedDraftId,
    });
    setFeedback({
      ok: res.ok,
      text: res.ok
        ? (res.message ?? `Keputusan "${decision}" tersimpan.`)
        : (res.error ?? res.message ?? 'Keputusan ditolak.'),
    });
  };

  const pendingCount = items.filter((i) => i.status === 'Pending').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 text-[#5c8d6d] shrink-0" />
          <div>
            <div className="text-xs font-semibold text-[#3b332b]">
              Unified Owner Approval Center ({pendingCount} Menunggu Keputusan Owner)
            </div>
            <div className="text-[11px] text-[#6e6357]">
              Menyatukan persetujuan Produk Riset, Persetujuan Konten Threads, dan Persetujuan Operasional. AI maupun Director dilarang menyetujui atas nama Owner.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] p-0.5 text-xs">
          {(['all', 'Pending', 'Resolved'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilterStatus(tab)}
              className={`rounded-md px-2.5 py-1 font-medium whitespace-nowrap ${
                filterStatus === tab
                  ? 'bg-[#3b332b] text-[#fffcf5]'
                  : 'text-[#5c5146] hover:text-[#3b332b]'
              }`}
            >
              {tab === 'all' ? 'Semua' : tab === 'Pending' ? 'Menunggu' : 'Riwayat'}
            </button>
          ))}
        </div>
      </div>

      {!ownerAuth.allowed && (
        <div className="flex items-center gap-2 rounded-xl border border-[#e6c99b] bg-[#fdf6e7] px-3.5 py-2.5 text-xs text-[#8a5a19]">
          <Lock className="h-4 w-4 shrink-0" />
          <span>{ownerAuth.reason}</span>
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
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#d8cbb4] bg-[#faf4e8]/50 px-4 py-8 text-center text-xs text-[#6e6357]">
          Tidak ada item persetujuan pada filter ini.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const isPending = item.status === 'Pending';
            const chosenDraftId =
              draftPickByItem[item.unifiedId] ??
              item.selectedDraftId ??
              item.availableDraftOptions?.[0]?.draftId ??
              '';
            return (
              <div
                key={item.unifiedId}
                className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#eee5d3] pb-2.5">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6e6357]">
                      {item.divisionName} • {item.campaignName}
                    </div>
                    <h4 className="text-sm font-bold text-[#3b332b]">{item.itemTitle}</h4>
                    <div className="mt-0.5 text-[11px] text-[#6e6357]">
                      Karyawan terkait: {item.involvedEmployees.join(', ') || '-'} • Diajukan{' '}
                      <span className="tabular-nums">
                        {new Date(item.requestedAt).toLocaleString('id-ID')}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${
                      item.status === 'Pending'
                        ? 'bg-[#fef3c7] text-[#92400e]'
                        : item.status === 'Approved'
                          ? 'bg-[#dcfce7] text-[#166534]'
                          : 'bg-[#fee2e2] text-[#991b1b]'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 text-xs md:grid-cols-2">
                  <div className="rounded-lg border border-[#eee5d3] bg-[#faf4e8]/70 p-2.5 space-y-1">
                    <div className="font-semibold text-[#5c5146]">Ringkasan Pekerjaan & Alasan</div>
                    <div className="text-[#3b332b]">{item.workSummary}</div>
                    <div className="text-[11px] text-[#6e6357]">{item.submissionReason}</div>
                  </div>
                  <div className="rounded-lg border border-[#eee5d3] bg-[#faf4e8]/70 p-2.5 space-y-1">
                    <div className="font-semibold text-[#5c5146]">
                      Rekomendasi Director & Riwayat Revisi
                    </div>
                    <div className="text-[#3b332b]">{item.directorRecommendation}</div>
                    <div className="text-[11px] text-[#6e6357]">{item.revisionHistorySummary}</div>
                  </div>
                </div>

                {item.sourceKind === 'content_approval' &&
                  item.availableDraftOptions &&
                  item.availableDraftOptions.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#5c5146]">
                        Pilih Draf Terbaik Owner (untuk Approved):
                      </div>
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                        {item.availableDraftOptions.map((opt) => {
                          const picked = chosenDraftId === opt.draftId;
                          return (
                            <button
                              key={opt.draftId}
                              type="button"
                              disabled={!isPending || !ownerAuth.allowed}
                              onClick={() =>
                                setDraftPickByItem((prev) => ({
                                  ...prev,
                                  [item.unifiedId]: opt.draftId,
                                }))
                              }
                              className={`rounded-lg border p-2 text-left text-xs transition-colors ${
                                picked
                                  ? 'border-[#5c8d6d] bg-[#eef7f0] text-[#1f472e]'
                                  : 'border-[#dfd4c0] bg-[#faf4e8] text-[#3b332b]'
                              }`}
                            >
                              <div className="flex items-center justify-between font-semibold">
                                <span>{opt.writerName}</span>
                                <span className="font-mono text-[11px] tabular-nums">
                                  {opt.qaScore !== null ? `QA ${opt.qaScore}/100` : 'No QA'}
                                </span>
                              </div>
                              <div className="mt-1 line-clamp-2 text-[11px] text-[#5c5146]">
                                {opt.hookLine}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {isPending ? (
                  <div className="flex flex-col gap-2 border-t border-[#eee5d3] pt-2.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={notesByItem[item.unifiedId] ?? ''}
                      onChange={(e) =>
                        setNotesByItem((prev) => ({
                          ...prev,
                          [item.unifiedId]: e.target.value,
                        }))
                      }
                      placeholder="Catatan keputusan Owner (wajib diisi saat Revisi/Tolak)..."
                      className="flex-1 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-3 py-1.5 text-xs text-[#3b332b]"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={!ownerAuth.allowed}
                        onClick={() => handleAction(item, 'Approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4c795b] disabled:opacity-45 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        disabled={!ownerAuth.allowed}
                        onClick={() => handleAction(item, 'Revision Requested')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#c87653] bg-[#fffcf5] px-3 py-1.5 text-xs font-semibold text-[#9a4d2c] hover:bg-[#fdf3ee] disabled:opacity-45 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Request Revision</span>
                      </button>
                      <button
                        type="button"
                        disabled={!ownerAuth.allowed}
                        onClick={() => handleAction(item, 'Rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#dc2626] bg-[#fffcf5] px-3 py-1.5 text-xs font-semibold text-[#b91c1c] hover:bg-[#fef2f2] disabled:opacity-45 whitespace-nowrap"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="border-t border-[#eee5d3] pt-2 text-[11px] text-[#6e6357]">
                    Diputuskan oleh {item.decidedBy ?? '-'} • Catatan:{' '}
                    {item.decisionNotes || '-'}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
