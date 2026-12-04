import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  HelpCircle,
  Lock,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { AiSystemState } from '../../ai/types';
import { extractApprovedFeedbackForScope } from '../../management/logic/aiPerformanceFeedbackEngine';
import {
  canExecuteOwnerDecision,
  canRunAiPerformanceFeedback,
} from '../../management/logic/managementPermissions';
import {
  AiFeedbackOwnerDecision,
  ManagementState,
} from '../../management/types';
import { OrganizationState } from '../../organization/types';

export interface AiFeedbackCenterViewProps {
  activeActorId: string;
  orgState: OrganizationState;
  aiState: AiSystemState;
  managementState: ManagementState;
  isBusy: boolean;
  onRunPerformanceAnalysis: (campaignIds?: string[]) => Promise<{
    ok: boolean;
    message: string;
    error?: string;
  }>;
  onDecideFeedback: (params: {
    feedbackId: string;
    decision: Exclude<AiFeedbackOwnerDecision, 'Pending'>;
    notes: string;
  }) => { ok: boolean; error?: string };
}

export const AiFeedbackCenterView: React.FC<AiFeedbackCenterViewProps> = ({
  activeActorId,
  orgState,
  aiState,
  managementState,
  isBusy,
  onRunPerformanceAnalysis,
  onDecideFeedback,
}) => {
  const [scopeFilter, setScopeFilter] = useState<'all' | 'research' | 'content'>('all');
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [feedbackBanner, setFeedbackBanner] = useState<{ ok: boolean; text: string } | null>(null);

  const runPerm = useMemo(
    () => canRunAiPerformanceFeedback(orgState, activeActorId),
    [activeActorId, orgState],
  );
  const ownerPerm = useMemo(
    () => canExecuteOwnerDecision(orgState, activeActorId, 'keputusan AI Feedback'),
    [activeActorId, orgState],
  );

  const approvedResearchCtx = useMemo(
    () => extractApprovedFeedbackForScope(managementState.feedbackRecords, 'research'),
    [managementState.feedbackRecords],
  );
  const approvedContentCtx = useMemo(
    () => extractApprovedFeedbackForScope(managementState.feedbackRecords, 'content'),
    [managementState.feedbackRecords],
  );

  const visibleRecords = managementState.feedbackRecords.filter((f) => {
    if (scopeFilter === 'research') return f.targetScope === 'research_division';
    if (scopeFilter === 'content') return f.targetScope !== 'research_division';
    return true;
  });

  const handleRunAnalysis = async () => {
    const res = await onRunPerformanceAnalysis();
    setFeedbackBanner({
      ok: res.ok,
      text: res.ok ? res.message : (res.error ?? res.message),
    });
  };

  const handleDecision = (
    feedbackId: string,
    decision: Exclude<AiFeedbackOwnerDecision, 'Pending'>,
  ) => {
    const res = onDecideFeedback({
      feedbackId,
      decision,
      notes: notesById[feedbackId] ?? '',
    });
    setFeedbackBanner({
      ok: res.ok,
      text: res.ok
        ? `Keputusan Owner (${decision}) tersimpan. System prompt permanen & bobot scoring tetap tidak diubah otomatis.`
        : (res.error ?? 'Gagal menyimpan keputusan.'),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
        <div className="flex items-start gap-2.5">
          <Bot className="mt-0.5 h-4 w-4 text-[#5c8d6d] shrink-0" />
          <div>
            <div className="text-xs font-semibold text-[#3b332b]">
              AI Performance Analyst & Feedback Loop (Provider: {aiState.config.providerKind === 'mock_local' ? 'Mock Offline Rp0' : `Gemini Free Tier (${aiState.config.modelId})`})
            </div>
            <div className="text-[11px] text-[#6e6357]">
              AI hanya menghasilkan analisis & rekomendasi berbasis data aktual. Owner menyetujui/menolak; sistem dilarang mengubah prompt permanen karyawan atau bobot scoring secara otomatis.
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={!runPerm.allowed || isBusy}
          onClick={() => void handleRunAnalysis()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4c795b] disabled:opacity-45 whitespace-nowrap shrink-0"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{isBusy ? 'Menganalisis...' : 'Jalankan AI Performance Analyst'}</span>
        </button>
      </div>

      {/* Approved Context Ready for Injection */}
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-3 text-xs">
          <div className="font-bold text-[#3b332b]">
            Konteks Disetujui untuk Research Division ({approvedResearchCtx.length})
          </div>
          <div className="mt-1 text-[11px] text-[#6e6357]">
            {approvedResearchCtx.length > 0
              ? approvedResearchCtx.map((c) => c.summary).join(' | ')
              : 'Belum ada feedback riset yang disetujui Owner.'}
          </div>
        </div>
        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-3 text-xs">
          <div className="font-bold text-[#3b332b]">
            Konteks Disetujui untuk Content Studio aff_1 ({approvedContentCtx.length})
          </div>
          <div className="mt-1 text-[11px] text-[#6e6357]">
            {approvedContentCtx.length > 0
              ? approvedContentCtx.map((c) => c.summary).join(' | ')
              : 'Belum ada feedback konten yang disetujui Owner.'}
          </div>
        </div>
      </div>

      {feedbackBanner && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs ${
            feedbackBanner.ok
              ? 'border-[#b9d7c2] bg-[#eef7f0] text-[#285939]'
              : 'border-[#efc4c4] bg-[#fdf1f1] text-[#8f2929]'
          }`}
        >
          {feedbackBanner.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'all', label: `Semua (${managementState.feedbackRecords.length})` },
            { id: 'research', label: 'Research Division' },
            { id: 'content', label: 'Creative & Writers (aff_1)' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScopeFilter(tab.id as 'all' | 'research' | 'content')}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                scopeFilter === tab.id
                  ? 'bg-[#3b332b] text-[#fffcf5]'
                  : 'border border-[#dfd4c0] bg-[#fffcf5] text-[#5c5146]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {!ownerPerm.allowed && (
          <span className="inline-flex items-center gap-1 text-[11px] text-[#8a5a19]">
            <Lock className="h-3.5 w-3.5" />
            <span>Hanya Owner yang berhak memutuskan rekomendasi AI.</span>
          </span>
        )}
      </div>

      {visibleRecords.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#d8cbb4] bg-[#faf4e8]/50 px-4 py-8 text-center text-xs text-[#6e6357]">
          Belum ada catatan AI Feedback. Klik "Jalankan AI Performance Analyst" untuk mengevaluasi data performa.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleRecords.map((fb) => (
            <div
              key={fb.id}
              className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#eee5d3] pb-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase text-[#5c5146]">
                    <span>Target: {fb.targetScope}</span>
                    <span>•</span>
                    <span>Confidence: {fb.confidenceLevel}</span>
                    <span>•</span>
                    <span className="font-mono tabular-nums">Sampel: {fb.sampleSize}</span>
                    {fb.isMockSimulated && (
                      <span className="rounded bg-[#fef3c7] px-1.5 py-0.5 text-[10px] text-[#92400e]">
                        MOCK / SIMULATED
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#6e6357]">
                    Periode: {fb.sourcePerformancePeriod} • Kelengkapan Data:{' '}
                    <span className="font-mono tabular-nums">
                      {fb.supportingMetrics.completenessPercent}%
                    </span>
                  </div>
                </div>
                <span
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${
                    fb.ownerDecision === 'Approved'
                      ? 'bg-[#dcfce7] text-[#166534]'
                      : fb.ownerDecision === 'Rejected'
                        ? 'bg-[#fee2e2] text-[#991b1b]'
                        : 'bg-[#fef3c7] text-[#92400e]'
                  }`}
                >
                  {fb.ownerDecision}
                </span>
              </div>

              {fb.insufficientDataWarning && (
                <div className="flex items-center gap-2 rounded-lg border border-[#e6c99b] bg-[#fdf6e7] px-3 py-2 text-xs text-[#8a5a19]">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{fb.insufficientDataWarning}</span>
                </div>
              )}

              <div className="text-xs whitespace-pre-line text-[#3b332b]">{fb.aiAnalysis}</div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 text-xs">
                <div className="rounded-lg border border-[#eee5d3] bg-[#faf4e8]/60 p-2.5 space-y-1">
                  <div className="font-bold text-[#285939]">Fakta Data Aktual</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[#3b332b]">
                    {fb.facts.map((fact, idx) => (
                      <li key={idx}>{fact}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-[#eee5d3] bg-[#faf4e8]/60 p-2.5 space-y-1">
                  <div className="font-bold text-[#7c5295]">Hipotesis & Keterbatasan</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-[#5c5146]">
                    {fb.hypotheses.map((hyp, idx) => (
                      <li key={idx}>{hyp}</li>
                    ))}
                    {fb.dataLimitations.map((lim, idx) => (
                      <li key={`lim_${idx}`} className="italic">
                        Limitasi: {lim}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="rounded-lg border border-[#b9d7c2] bg-[#eef7f0]/60 px-3 py-2 text-xs text-[#1f472e]">
                <strong>Rekomendasi Tindakan:</strong> {fb.recommendedAction}
              </div>

              {fb.ownerDecision === 'Pending' || fb.ownerDecision === 'Further Analysis Requested' ? (
                <div className="flex flex-col gap-2 border-t border-[#eee5d3] pt-2.5 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={notesById[fb.id] ?? ''}
                    onChange={(e) =>
                      setNotesById((prev) => ({ ...prev, [fb.id]: e.target.value }))
                    }
                    placeholder="Catatan keputusan Owner..."
                    className="flex-1 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-3 py-1.5 text-xs"
                  />
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!ownerPerm.allowed}
                      onClick={() => handleDecision(fb.id, 'Approved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4c795b] disabled:opacity-45 whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Approve Recommendation</span>
                    </button>
                    <button
                      type="button"
                      disabled={!ownerPerm.allowed}
                      onClick={() => handleDecision(fb.id, 'Further Analysis Requested')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#c87653] bg-[#fffcf5] px-3 py-1.5 text-xs font-semibold text-[#9a4d2c] disabled:opacity-45 whitespace-nowrap"
                    >
                      <HelpCircle className="h-3.5 w-3.5" />
                      <span>Analisis Lanjutan</span>
                    </button>
                    <button
                      type="button"
                      disabled={!ownerPerm.allowed}
                      onClick={() => handleDecision(fb.id, 'Rejected')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#dc2626] bg-[#fffcf5] px-3 py-1.5 text-xs font-semibold text-[#b91c1c] disabled:opacity-45 whitespace-nowrap"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="border-t border-[#eee5d3] pt-2 text-[11px] text-[#6e6357]">
                  Keputusan Owner: <strong>{fb.ownerDecision}</strong> • Catatan:{' '}
                  {fb.decisionNotes || '-'}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
