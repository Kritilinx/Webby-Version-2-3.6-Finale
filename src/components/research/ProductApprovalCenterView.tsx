import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  CheckCircle2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import { canProductEnterContentProduction } from '../../research/logic/researchWorkflowBridge';
import { ResearchState } from '../../research/types';
import { ActorIdentity, ApprovalStatus, WorkflowState } from '../../workflow/types';
import {
  ConfidenceBadge,
  formatTimestampId,
  ProductStatusBadge,
} from './ResearchBadgeHelpers';

interface ProductApprovalCenterViewProps {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actor: ActorIdentity;
  onOwnerDecision: (
    productId: string,
    decision: Exclude<ApprovalStatus, 'Pending'> | 'Select Another',
    notes: string,
    alternativeProductId?: string,
  ) => { ok: boolean; error?: string };
  onSendApprovedToContent: (productId: string) => { ok: boolean; error?: string };
  onOpenDossier: (productId: string) => void;
}

export const ProductApprovalCenterView: React.FC<ProductApprovalCenterViewProps> = ({
  researchState,
  workflowState,
  orgState,
  actor,
  onOwnerDecision,
  onSendApprovedToContent,
  onOpenDossier,
}) => {
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [altById, setAltById] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const isOwner = actor.tier === 'owner';

  const relevantCandidates = useMemo(
    () =>
      researchState.candidates.filter(
        (c) =>
          c.status === 'Awaiting Owner Approval' ||
          c.status === 'Approved' ||
          c.status === 'Rejected' ||
          c.status === 'Revision Requested' ||
          c.status === 'Recommended',
      ),
    [researchState.candidates],
  );

  const alternativePool = useMemo(
    () =>
      researchState.candidates.filter(
        (c) =>
          Boolean(c.dossierId) &&
          c.status !== 'Awaiting Owner Approval' &&
          c.status !== 'Approved' &&
          c.status !== 'Archived',
      ),
    [researchState.candidates],
  );

  const handleDecision = (
    productId: string,
    decision: Exclude<ApprovalStatus, 'Pending'> | 'Select Another',
  ) => {
    setFeedback(null);
    const note = notesById[productId] ?? '';
    const altId = altById[productId];
    const res = onOwnerDecision(productId, decision, note, altId);
    setFeedback({
      ok: res.ok,
      text: res.ok ? `Keputusan Owner (${decision}) tersimpan.` : (res.error ?? 'Aksi ditolak.'),
    });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#5c8d6d]" />
              <h3 className="text-sm font-bold text-[#3b332b]">
                Product Approval Center (Otoritas Eksklusif Owner)
              </h3>
            </div>
            <p className="mt-1 text-xs text-[#5c5146]">
              Produk hasil riset hanya dapat masuk ke divisi Content Writer / produksi konten setelah Owner memberikan persetujuan resmi (<code>product_approval</code>).
            </p>
          </div>
          {!isOwner && (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6c299] bg-[#fdf1e3] px-3 py-1.5 text-xs font-semibold text-[#874813]">
              <Lock className="h-3.5 w-3.5" />
              Mode Baca Saja ({actor.title} — Ganti ke Owner untuk memutuskan)
            </span>
          )}
        </div>

        {feedback && (
          <div
            className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
              feedback.ok
                ? 'border-[#b9d6c1] bg-[#eef7f0] text-[#255b38]'
                : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {relevantCandidates.length === 0 ? (
        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-6 text-center text-xs text-[#6e6357]">
          Belum ada rekomendasi produk yang diteruskan Direktur Pusat ke Owner Approval Center. Gunakan tab <strong>Research Queue</strong> untuk menjalankan eskalasi.
        </div>
      ) : (
        <div className="space-y-3">
          {relevantCandidates.map((cand) => {
            const apr = researchState.approvalRecords.find((a) => a.productId === cand.id);
            const gate = canProductEnterContentProduction(researchState, workflowState, orgState, cand.id);
            const noteVal = notesById[cand.id] ?? '';
            const altVal = altById[cand.id] ?? (alternativePool[0]?.id ?? '');

            return (
              <div
                key={cand.id}
                className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#3b332b]">{cand.name}</span>
                      <ProductStatusBadge status={cand.status} />
                      <ConfidenceBadge
                        level={cand.scoreResult.confidenceLevel}
                        score={cand.scoreResult.dataCompleteness}
                      />
                    </div>
                    <div className="text-xs text-[#5c5146]">
                      Skor: <strong className="tabular-nums">{cand.scoreResult.totalScore}/100</strong> ·{' '}
                      {cand.scoreResult.recommendationReason}
                    </div>
                    {apr && (
                      <div className="text-[11px] text-[#6e6357]">
                        Diajukan: {formatTimestampId(apr.requestedAt)}
                        {apr.decidedAt ? ` · Diputuskan: ${formatTimestampId(apr.decidedAt)} (${apr.decisionNotes})` : ''}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenDossier(cand.id)}
                    className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    Buka Dossier Lengkap
                  </button>
                </div>

                {/* Owner Decision Controls */}
                <div className="rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3 space-y-2.5">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <input
                      type="text"
                      value={noteVal}
                      disabled={!isOwner}
                      onChange={(e) => setNotesById((prev) => ({ ...prev, [cand.id]: e.target.value }))}
                      placeholder={
                        isOwner
                          ? 'Catatan keputusan Owner (wajib jika Reject / Revisi / Ganti Produk)...'
                          : 'Hanya Owner yang dapat mengisi catatan keputusan'
                      }
                      className="rounded-lg border border-[#dfd4c0] bg-white px-3 py-1.5 text-xs text-[#3b332b] disabled:opacity-60 sm:col-span-7"
                    />
                    <select
                      value={altVal}
                      disabled={!isOwner || alternativePool.length === 0}
                      onChange={(e) => setAltById((prev) => ({ ...prev, [cand.id]: e.target.value }))}
                      className="rounded-lg border border-[#dfd4c0] bg-white px-2.5 py-1.5 text-xs text-[#3b332b] disabled:opacity-60 sm:col-span-5"
                    >
                      {alternativePool.length === 0 ? (
                        <option value="">Tidak ada kandidat pengganti berdossier</option>
                      ) : (
                        alternativePool.map((alt) => (
                          <option key={alt.id} value={alt.id}>
                            Pengganti: {alt.name.slice(0, 34)} ({alt.scoreResult.totalScore})
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!isOwner || cand.status !== 'Awaiting Owner Approval'}
                        onClick={() => handleDecision(cand.id, 'Approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-45"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Approve Product</span>
                      </button>

                      <button
                        type="button"
                        disabled={!isOwner || cand.status !== 'Awaiting Owner Approval'}
                        onClick={() => handleDecision(cand.id, 'Revision Requested')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#e6c299] bg-[#fdf1e3] px-3 py-1.5 text-xs font-semibold text-[#874813] disabled:opacity-45"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Request Revision</span>
                      </button>

                      <button
                        type="button"
                        disabled={!isOwner || cand.status !== 'Awaiting Owner Approval'}
                        onClick={() => handleDecision(cand.id, 'Rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#e8bdb0] bg-[#fdf1ee] px-3 py-1.5 text-xs font-semibold text-[#8d3826] disabled:opacity-45"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Reject Product</span>
                      </button>

                      <button
                        type="button"
                        disabled={!isOwner || alternativePool.length === 0 || cand.status !== 'Awaiting Owner Approval'}
                        onClick={() => handleDecision(cand.id, 'Select Another')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-white px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] disabled:opacity-45"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Select Another Product</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={!gate.allowed}
                      onClick={() => {
                        const res = onSendApprovedToContent(cand.id);
                        setFeedback({
                          ok: res.ok,
                          text: res.ok
                            ? `Brief produksi konten dibuat untuk "${cand.name}" (tetap butuh Owner publication approval).`
                            : (res.error ?? 'Diblokir oleh Product Approval Gate.'),
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#3b332b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#52473c] disabled:opacity-40"
                    >
                      <ArrowRightCircle className="h-3.5 w-3.5" />
                      <span>
                        {gate.allowed ? 'Teruskan ke Antrean Konten Creative' : 'Produksi Konten Terkunci'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
