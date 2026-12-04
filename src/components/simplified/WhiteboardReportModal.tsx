import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Columns2,
  Copy,
  Eye,
  FileText,
  Filter,
  Link2,
  Lock,
  PenTool,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import { AiSystemState } from '../../ai/types';
import { ContentProductionState } from '../../content/types';
import { ManagementState } from '../../management/types';
import { OrganizationState } from '../../organization/types';
import { ResearchState } from '../../research/types';
import {
  LEGACY_WORKFLOW_LABEL,
  SIMPLIFIED_WORKFLOW_ENABLED,
  SIMPLIFIED_WORKFLOW_LABEL,
} from '../../simplified/featureFlag';
import { validateManualShopeeUrlStrict } from '../../simplified/logic/simplifiedDiscovery';
import {
  SimplifiedResearchRecommendationItem,
  SimplifiedTaskRecord,
  SimplifiedTaskStage,
  SimplifiedWorkflowState,
  SimplifiedWriterReportEntry,
} from '../../simplified/types';
import { WorkflowState } from '../../workflow/types';

export type WhiteboardModalTab = 'research' | 'writing' | 'compare';
export type WhiteboardModeFilter = 'all' | 'auto' | 'manual';

interface WhiteboardReportModalProps {
  isOpen: boolean;
  initialTab?: WhiteboardModalTab;
  focusedTaskId?: string | null;
  simplifiedState: SimplifiedWorkflowState;
  orgState: OrganizationState;
  aiState: AiSystemState;
  legacyWorkflowState: WorkflowState;
  legacyResearchState: ResearchState;
  legacyContentState: ContentProductionState;
  legacyManagementState: ManagementState;
  activeActorId: string;
  isBusy: boolean;
  storageWarning: string | null;
  onClose: () => void;
  onChangeActor: (actorId: string) => void;
  onCreateAutoAffiliateTask: () => Promise<{ ok: boolean; message?: string }> | void;
  onCreateManualAffiliateTask: (
    manualUrl: string,
  ) => Promise<{ ok: boolean; message?: string }>;
  onSelectProduct: (
    simplifiedTaskId: string,
    productId: string,
  ) => Promise<{ ok: boolean; message: string }>;
  onRetryFailedWriter: (
    simplifiedTaskId: string,
    writerId: 'writer_1' | 'writer_2' | 'writer_3',
  ) => Promise<{ ok: boolean; message: string }>;
  onDecideWriterReport: (params: {
    simplifiedTaskId: string;
    writerId: 'writer_1' | 'writer_2' | 'writer_3';
    decision: 'Approved' | 'Revision Requested' | 'Rejected';
    notes?: string;
  }) => Promise<{ ok: boolean; message: string }>;
  onMarkNotificationsRead: (notificationId?: string) => void;
  onOpenLegacyResearch: () => void;
  onOpenLegacyContent: () => void;
  onOpenLegacyManagement: () => void;
  onResetSimplified: () => void;
}

const ORDERED_STAGES: SimplifiedTaskStage[] = [
  'Processing Research',
  'Research Report Ready',
  'Waiting for Product Selection',
  'Content Production',
  'Writing Report Ready',
  'Completed',
];

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export const WhiteboardReportModal: React.FC<WhiteboardReportModalProps> = ({
  isOpen,
  initialTab = 'research',
  focusedTaskId = null,
  simplifiedState,
  orgState,
  aiState,
  legacyWorkflowState,
  legacyResearchState,
  legacyContentState,
  legacyManagementState,
  activeActorId,
  isBusy,
  storageWarning,
  onClose,
  onChangeActor,
  onCreateAutoAffiliateTask,
  onCreateManualAffiliateTask,
  onSelectProduct,
  onRetryFailedWriter,
  onDecideWriterReport,
  onMarkNotificationsRead,
  onOpenLegacyResearch,
  onOpenLegacyContent,
  onOpenLegacyManagement,
  onResetSimplified,
}) => {
  const [activeTab, setActiveTab] = useState<WhiteboardModalTab>(initialTab);
  const [modeFilter, setModeFilter] = useState<WhiteboardModeFilter>('all');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(
    () => focusedTaskId ?? simplifiedState.tasks[0]?.simplifiedTaskId ?? null,
  );
  const [expandedWriterId, setExpandedWriterId] = useState<
    'writer_1' | 'writer_2' | 'writer_3' | null
  >(null);
  const [revisionNoteByWriter, setRevisionNoteByWriter] = useState<Record<string, string>>({});
  const [showRevisionInputFor, setShowRevisionInputFor] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [emptyManualUrl, setEmptyManualUrl] = useState('');
  const [emptyManualError, setEmptyManualError] = useState<string | null>(null);

  const latestTaskId = simplifiedState.tasks[0]?.simplifiedTaskId ?? null;

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      if (focusedTaskId && simplifiedState.tasks.some((t) => t.simplifiedTaskId === focusedTaskId)) {
        setSelectedTaskId(focusedTaskId);
      } else if (
        !selectedTaskId ||
        !simplifiedState.tasks.some((t) => t.simplifiedTaskId === selectedTaskId)
      ) {
        setSelectedTaskId(latestTaskId);
      }
    }
  }, [isOpen, initialTab, focusedTaskId, latestTaskId, selectedTaskId, simplifiedState.tasks]);

  // Whenever a brand-new task is prepended via New Task, auto-focus it cleanly
  React.useEffect(() => {
    if (focusedTaskId && simplifiedState.tasks.some((t) => t.simplifiedTaskId === focusedTaskId)) {
      setSelectedTaskId(focusedTaskId);
      setModeFilter('all');
    }
  }, [focusedTaskId, simplifiedState.tasks]);

  const filteredTasks = useMemo(() => {
    if (modeFilter === 'all') return simplifiedState.tasks;
    return simplifiedState.tasks.filter((t) => t.researchMode === modeFilter);
  }, [simplifiedState.tasks, modeFilter]);

  const activeTask: SimplifiedTaskRecord | null = useMemo(() => {
    if (filteredTasks.length === 0) return null;
    return (
      filteredTasks.find((t) => t.simplifiedTaskId === selectedTaskId) ?? filteredTasks[0]
    );
  }, [filteredTasks, selectedTaskId]);

  const researchReport = useMemo(() => {
    if (!activeTask) return null;
    return (
      simplifiedState.researchReports.find(
        (r) => r.simplifiedTaskId === activeTask.simplifiedTaskId,
      ) ?? null
    );
  }, [activeTask, simplifiedState.researchReports]);

  const writingReport = useMemo(() => {
    if (!activeTask) return null;
    return (
      simplifiedState.writingReports.find(
        (r) => r.simplifiedTaskId === activeTask.simplifiedTaskId,
      ) ?? null
    );
  }, [activeTask, simplifiedState.writingReports]);

  const autoReportCount = simplifiedState.tasks.filter((t) => t.researchMode === 'auto').length;
  const manualReportCount = simplifiedState.tasks.filter((t) => t.researchMode === 'manual').length;

  if (!isOpen) return null;

  const isOwnerActor = activeActorId === orgState.owner.id;
  const unreadNotifications = simplifiedState.notifications.filter((n) => !n.read);

  const handleCopy = (key: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1600);
  };

  const renderStageStepper = (stage: SimplifiedTaskStage) => {
    const failed = stage === 'Failed / Paused';
    const currentIdx = ORDERED_STAGES.indexOf(stage);
    return (
      <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-[#3b332b]">
            Progress Tugas:{' '}
            <span className={failed ? 'text-[#b54d37]' : 'text-[#2d6a4f]'}>{stage}</span>
          </div>
          {failed && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#f8e1dc] px-2 py-0.5 text-[11px] font-semibold text-[#9a3826]">
              <AlertTriangle className="h-3 w-3" />
              <span>Tertunda / Perlu Tinjauan</span>
            </span>
          )}
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-6">
          {ORDERED_STAGES.map((st, idx) => {
            const reached = !failed && currentIdx >= idx;
            const current = !failed && st === stage;
            return (
              <div
                key={st}
                className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                  current
                    ? 'border-[#5c8d6d] bg-[#5c8d6d] text-white'
                    : reached
                      ? 'border-[#b9d4c2] bg-[#edf5ef] text-[#2d6a4f]'
                      : 'border-[#dfd4c0] bg-[#fffcf5] text-[#7c6e5e]'
                }`}
              >
                {st}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderRecommendationCard = (
    rec: SimplifiedResearchRecommendationItem,
    isSelected: boolean,
    report: NonNullable<typeof researchReport>,
  ) => (
    <div
      key={rec.productId}
      className={`flex flex-col rounded-2xl border p-4 shadow-xs ${
        isSelected
          ? 'border-[#5c8d6d] bg-[#f4faf5]'
          : 'border-[#dfd4c0] bg-[#fffcf5]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-[11px] font-semibold text-[#6e6357]">{rec.category}</span>
          <h4 className="mt-0.5 text-sm font-bold text-[#3b332b]">{rec.productName}</h4>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${
              report.researchMode === 'manual'
                ? 'bg-[#f5ebd9] text-[#9a4626]'
                : 'bg-[#e6efe8] text-[#2d6a4f]'
            }`}
          >
            {report.researchMode === 'manual' ? 'Manual URL' : 'Auto Discovery'}
          </span>
          {isSelected && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[#5c8d6d] px-2 py-0.5 text-[10px] font-bold text-white whitespace-nowrap">
              <CheckCircle2 className="h-3 w-3" />
              <span>Dipilih Owner</span>
            </span>
          )}
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-[#faf4e8] p-3 text-[11px]">
        <div>
          <dt className="text-[#6e6357]">Harga</dt>
          <dd className="font-semibold text-[#3b332b] tabular-nums">{rec.priceLabel}</dd>
        </div>
        <div>
          <dt className="text-[#6e6357]">Komisi</dt>
          <dd className="font-semibold text-[#3b332b] tabular-nums">{rec.commissionLabel}</dd>
        </div>
        <div>
          <dt className="text-[#6e6357]">Penjualan</dt>
          <dd className="font-semibold text-[#3b332b] tabular-nums">{rec.salesVolumeLabel}</dd>
        </div>
        <div>
          <dt className="text-[#6e6357]">Rating / Review</dt>
          <dd className="font-semibold text-[#3b332b] tabular-nums">
            {rec.ratingLabel} · {rec.reviewCountLabel}
          </dd>
        </div>
        <div>
          <dt className="text-[#6e6357]">Status Data</dt>
          <dd className="font-semibold text-[#3b332b]">{rec.dataStatus}</dd>
        </div>
        <div>
          <dt className="text-[#6e6357]">Suitability Score</dt>
          <dd className="font-semibold text-[#3b332b] tabular-nums">
            {rec.suitabilityScore}/100 ({rec.confidenceLevel}) · {rec.dataCompleteness}% data
          </dd>
        </div>
      </dl>

      {/* Provenance Separation Box */}
      <div className="mt-3 rounded-xl border border-[#ebe3d3] bg-[#faf4e8]/70 p-2.5 text-[10px] text-[#5c5146]">
        <div className="font-bold text-[#3b332b]">Sumber &amp; Provenance Data</div>
        <div className="mt-1 grid grid-cols-2 gap-1">
          <span>URL: <strong>{rec.provenanceBreakdown.urlSource}</strong></span>
          <span>Judul: <strong>{rec.provenanceBreakdown.titleSource}</strong></span>
          <span>Metrik: <strong>{rec.provenanceBreakdown.metricsSource}</strong></span>
          <span>Analisis: <strong>{rec.provenanceBreakdown.analysisSource}</strong></span>
        </div>
      </div>

      <div className="mt-3 space-y-2 text-xs">
        <div>
          <span className="font-semibold text-[#3b332b]">Link Shopee:</span>
          <div className="mt-0.5 flex items-center justify-between gap-2 rounded-lg border border-[#ebe3d3] bg-[#faf4e8] px-2.5 py-1.5 text-[11px]">
            <span className="truncate text-[#5c8d6d]">{rec.shopeeUrl}</span>
            <button
              type="button"
              onClick={() => handleCopy(rec.productId, rec.shopeeUrl)}
              className="shrink-0 font-semibold text-[#3b332b] hover:underline"
            >
              {copiedKey === rec.productId ? 'Tersalin' : 'Salin'}
            </button>
          </div>
        </div>

        <div>
          <span className="font-semibold text-[#3b332b]">Analisis Produk (AI Inference):</span>
          <p className="mt-0.5 text-[11px] leading-relaxed text-[#5c5146]">
            {rec.productAnalysisSummary}
          </p>
        </div>

        <div>
          <span className="font-semibold text-[#3b332b]">Alasan Rekomendasi:</span>
          <p className="mt-0.5 text-[11px] leading-relaxed text-[#5c5146]">
            {rec.recommendationReason}
          </p>
        </div>

        {rec.missingDataFields.length > 0 && (
          <div className="rounded-lg border border-[#e5d5b5] bg-[#fff8ea] px-2.5 py-1.5 text-[11px] text-[#7c5318]">
            <strong>Data belum tersedia:</strong> {rec.missingDataFields.join(', ')}
          </div>
        )}

        {rec.publicLimitationNote && (
          <div className="rounded-lg border border-[#e0b8ab] bg-[#fdf5f3] px-2.5 py-1.5 text-[11px] text-[#8f2d1b]">
            <strong>Catatan keterbatasan Shopee:</strong> {rec.publicLimitationNote}
          </div>
        )}
      </div>

      <div className="mt-auto pt-4">
        <button
          type="button"
          disabled={isBusy || !isOwnerActor || Boolean(report.selectedProductId)}
          onClick={async () => {
            const res = await onSelectProduct(report.simplifiedTaskId, rec.productId);
            setFeedbackBanner({ ok: res.ok, text: res.message });
            if (res.ok) setActiveTab('writing');
          }}
          className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
            isSelected
              ? 'border border-[#5c8d6d] bg-[#edf5ef] text-[#2d6a4f]'
              : 'bg-[#c87653] text-white hover:bg-[#b56644] disabled:opacity-50'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>
            {isSelected
              ? 'Produk Dipilih — Produksi Selesai'
              : report.selectedProductId
                ? 'Produk Lain Sudah Dipilih'
                : 'Pilih Produk'}
          </span>
        </button>
      </div>
    </div>
  );

  const renderWriterCard = (entry: SimplifiedWriterReportEntry) => {
    const isExpanded = expandedWriterId === entry.writerId;
    const isFailed = entry.status === 'Gagal';
    const revisionKey = `${writingReport?.id ?? ''}_${entry.writerId}`;
    const showRevForm = showRevisionInputFor === revisionKey;

    return (
      <div
        key={entry.writerId}
        className={`flex flex-col rounded-2xl border p-4 shadow-xs ${
          entry.status === 'Disetujui Owner'
            ? 'border-[#5c8d6d] bg-[#f4faf5]'
            : isFailed
              ? 'border-[#d67a67] bg-[#fdf5f3]'
              : 'border-[#dfd4c0] bg-[#fffcf5]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[#3b332b]">{entry.writerName}</h4>
            <p className="text-[11px] text-[#6e6357]">{entry.personaTitle}</p>
          </div>
          <span
            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
              entry.status === 'Disetujui Owner'
                ? 'bg-[#5c8d6d] text-white'
                : isFailed
                  ? 'bg-[#c85a45] text-white'
                  : entry.status === 'Perlu Revisi'
                    ? 'bg-[#e9c46a] text-[#3b332b]'
                    : entry.status === 'Ditolak'
                      ? 'bg-[#8d584d] text-white'
                      : 'bg-[#ebe3d3] text-[#3b332b]'
            }`}
          >
            {entry.status}
          </span>
        </div>

        <div className="mt-3 space-y-2 text-xs text-[#4f453b]">
          <div>
            <span className="font-semibold text-[#3b332b]">Judul / Hook:</span>{' '}
            <span>{entry.title}</span>
          </div>
          <div>
            <span className="font-semibold text-[#3b332b]">Link Shopee:</span>{' '}
            <span className="break-all text-[#5c8d6d]">{entry.shopeeUrlUsed}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#6e6357]">
            <span>
              Quality Review:{' '}
              <strong className="text-[#3b332b]">
                {entry.qaScore !== null
                  ? `${entry.qaScore}/100 (${entry.qaDecision})`
                  : entry.qaDecision}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>Model: {entry.modelUsed}</span>
            {entry.isMockSimulated && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#b86f23]">MOCK / SIMULATED</span>
              </>
            )}
          </div>
          {entry.qaSummary && (
            <p className="rounded-lg bg-[#faf4e8] p-2 text-[11px] leading-relaxed text-[#5c5146]">
              {entry.qaSummary}
            </p>
          )}
        </div>

        {isFailed && entry.errorMessage && (
          <div className="mt-3 rounded-xl border border-[#e09f91] bg-[#fae8e4] p-2.5 text-xs text-[#8f2d1b]">
            <p className="font-semibold">Gagal menghasilkan tulisan:</p>
            <p className="mt-0.5 text-[11px]">{entry.errorMessage}</p>
            {activeTask && (
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  const res = await onRetryFailedWriter(
                    activeTask.simplifiedTaskId,
                    entry.writerId,
                  );
                  setFeedbackBanner({ ok: res.ok, text: res.message });
                }}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#b54d37] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#9b3d29] disabled:opacity-60"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry {entry.writerName.split(' ')[0]}</span>
              </button>
            )}
          </div>
        )}

        {isExpanded && entry.threadsPosts.length > 0 && (
          <div className="mt-3 space-y-2 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#3b332b]">
                Threads Series ({entry.threadsPosts.length} Post · aff_1)
              </span>
              <button
                type="button"
                onClick={() =>
                  handleCopy(entry.writerId, entry.threadsPosts.join('\n\n---\n\n'))
                }
                className="inline-flex items-center gap-1 rounded-md border border-[#dfd4c0] bg-[#fffcf5] px-2 py-0.5 text-[10px] font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
              >
                <Copy className="h-3 w-3" />
                <span>{copiedKey === entry.writerId ? 'Tersalin' : 'Salin Draf'}</span>
              </button>
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {entry.threadsPosts.map((post, pIdx) => (
                <div
                  key={pIdx}
                  className="rounded-lg border border-[#ebe3d3] bg-[#fffcf5] p-2 text-xs leading-relaxed text-[#3b332b]"
                >
                  <span className="mr-1.5 font-bold text-[#5c8d6d]">Post {pIdx + 1}:</span>
                  <span>{post}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {showRevForm && activeTask && (
          <div className="mt-3 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2.5">
            <label className="block text-[11px] font-semibold text-[#3b332b]">
              Catatan Revisi untuk {entry.writerName}
            </label>
            <textarea
              rows={2}
              value={revisionNoteByWriter[revisionKey] ?? ''}
              onChange={(e) =>
                setRevisionNoteByWriter((prev) => ({ ...prev, [revisionKey]: e.target.value }))
              }
              placeholder="Contoh: Perjelas manfaat harian sebelum menyebut link Shopee..."
              className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowRevisionInputFor(null)}
                className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1 text-[11px] font-medium text-[#5c5146]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  const res = await onDecideWriterReport({
                    simplifiedTaskId: activeTask.simplifiedTaskId,
                    writerId: entry.writerId,
                    decision: 'Revision Requested',
                    notes: revisionNoteByWriter[revisionKey],
                  });
                  setFeedbackBanner({ ok: res.ok, text: res.message });
                  if (res.ok) setShowRevisionInputFor(null);
                }}
                className="rounded-lg bg-[#d99b26] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#bf861d] disabled:opacity-60"
              >
                Kirim Revisi
              </button>
            </div>
          </div>
        )}

        <div className="mt-auto pt-3">
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[#ebe3d3] pt-3">
            {entry.threadsPosts.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setExpandedWriterId((prev) =>
                    prev === entry.writerId ? null : entry.writerId,
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-[11px] font-semibold text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap"
              >
                <Eye className="h-3 w-3" />
                <span>{isExpanded ? 'Tutup Hasil' : 'Lihat Hasil'}</span>
              </button>
            )}

            {!isFailed && activeTask && (
              <>
                <button
                  type="button"
                  disabled={isBusy || !isOwnerActor}
                  onClick={async () => {
                    const res = await onDecideWriterReport({
                      simplifiedTaskId: activeTask.simplifiedTaskId,
                      writerId: entry.writerId,
                      decision: 'Approved',
                    });
                    setFeedbackBanner({ ok: res.ok, text: res.message });
                  }}
                  title={
                    isOwnerActor
                      ? 'Setujui hasil tulisan ini (Publikasi tetap manual)'
                      : 'Hanya Owner yang berhak menyetujui'
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50 whitespace-nowrap"
                >
                  <ThumbsUp className="h-3 w-3" />
                  <span>Setujui</span>
                </button>

                <button
                  type="button"
                  disabled={isBusy || !isOwnerActor}
                  onClick={() =>
                    setShowRevisionInputFor((prev) =>
                      prev === revisionKey ? null : revisionKey,
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#d99b26] bg-[#fff8ea] px-2.5 py-1.5 text-[11px] font-semibold text-[#8a5d0c] hover:bg-[#fcedce] disabled:opacity-50 whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Minta Revisi</span>
                </button>

                <button
                  type="button"
                  disabled={isBusy || !isOwnerActor}
                  onClick={async () => {
                    const res = await onDecideWriterReport({
                      simplifiedTaskId: activeTask.simplifiedTaskId,
                      writerId: entry.writerId,
                      decision: 'Rejected',
                    });
                    setFeedbackBanner({ ok: res.ok, text: res.message });
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#d67a67] bg-[#fdf5f3] px-2.5 py-1.5 text-[11px] font-semibold text-[#9a3826] hover:bg-[#fae4df] disabled:opacity-50 whitespace-nowrap"
                >
                  <ThumbsDown className="h-3 w-3" />
                  <span>Tolak</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#2c251e]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Whiteboard Report Center"
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-[#dfd4c0] bg-[#fffcf5] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfd4c0] bg-[#faf4e8] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#c87653] text-white">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#3b332b]">
                  Whiteboard Meeting Room — Owner Task Center
                </h2>
                <span className="rounded-md bg-[#ebe3d3] px-2 py-0.5 text-[11px] font-semibold text-[#5c5146]">
                  {SIMPLIFIED_WORKFLOW_LABEL}
                </span>
              </div>
              <p className="text-xs text-[#6e6357]">
                Pusat laporan riset Auto &amp; Manual URL serta tulisan Writer yang dikoordinasi Eteng Wowi
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#5c5146]">
              <span>Aktor:</span>
              <select
                value={activeActorId}
                onChange={(e) => onChangeActor(e.target.value)}
                className="bg-transparent font-semibold text-[#3b332b] focus:outline-none"
              >
                <option value={orgState.owner.id}>{orgState.owner.name} (Owner)</option>
                {orgState.employees
                  .filter(
                    (e) =>
                      e.isActive &&
                      ['elena', 'rina', 'sora', 'arjun', 'writer_1'].includes(e.id),
                  )
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.title})
                    </option>
                  ))}
              </select>
            </label>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Whiteboard"
              className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-2 text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Report Section Tabs + Mode Filter + Task Selector */}
        <div className="flex flex-col gap-2.5 border-b border-[#dfd4c0] bg-[#fffcf5] px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('research')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'research'
                    ? 'bg-[#c87653] text-white'
                    : 'bg-[#faf4e8] text-[#5c5146] hover:bg-[#f2e8d5]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Research Reports ({simplifiedState.researchReports.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('writing')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'writing'
                    ? 'bg-[#7c5295] text-white'
                    : 'bg-[#faf4e8] text-[#5c5146] hover:bg-[#f2e8d5]'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>Writing Reports ({simplifiedState.writingReports.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('compare')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeTab === 'compare'
                    ? 'bg-[#3b332b] text-white'
                    : 'bg-[#faf4e8] text-[#5c5146] hover:bg-[#f2e8d5]'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>Legacy vs Simplified</span>
              </button>
            </div>

            {filteredTasks.length > 0 && activeTab !== 'compare' && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#6e6357]">Task Aktif:</span>
                <select
                  value={activeTask?.simplifiedTaskId ?? ''}
                  onChange={(e) => setSelectedTaskId(e.target.value)}
                  className="max-w-xs rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
                >
                  {filteredTasks.map((t) => (
                    <option key={t.simplifiedTaskId} value={t.simplifiedTaskId}>
                      [{t.researchMode.toUpperCase()}] {t.title} — {t.currentStage}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {activeTab !== 'compare' && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#6e6357]">
                <Filter className="h-3 w-3" />
                <span>Filter Mode:</span>
              </span>
              {(
                [
                  { id: 'all', label: `All (${simplifiedState.tasks.length})` },
                  { id: 'auto', label: `Auto (${autoReportCount})` },
                  { id: 'manual', label: `Manual (${manualReportCount})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setModeFilter(opt.id)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                    modeFilter === opt.id
                      ? 'bg-[#3b332b] text-white'
                      : 'bg-[#faf4e8] text-[#5c5146] hover:bg-[#f2e8d5]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {!isOwnerActor && (
            <div className="flex items-center gap-2 rounded-xl border border-[#e09f91] bg-[#fdf5f3] px-4 py-2.5 text-xs text-[#8f2d1b]">
              <Lock className="h-4 w-4 shrink-0" />
              <span>
                Mode Pratinjau Non-Owner aktif: tombol <strong>Pilih Produk</strong>,{' '}
                <strong>Setujui</strong>, <strong>Minta Revisi</strong>, dan{' '}
                <strong>Tolak</strong> hanya dapat dieksekusi oleh Owner ({orgState.owner.name}).
              </span>
            </div>
          )}

          {storageWarning && (
            <div className="rounded-xl border border-[#d99b26] bg-[#fff8ea] px-4 py-2 text-xs text-[#8a5d0c]">
              {storageWarning}
            </div>
          )}

          {feedbackBanner && (
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
                feedbackBanner.ok
                  ? 'border-[#5c8d6d] bg-[#edf5ef] text-[#23543e]'
                  : 'border-[#d67a67] bg-[#fdf5f3] text-[#8f2d1b]'
              }`}
            >
              <span>{feedbackBanner.text}</span>
              <button
                type="button"
                onClick={() => setFeedbackBanner(null)}
                className="rounded p-0.5 hover:bg-black/5"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {unreadNotifications.length > 0 && (
            <div className="rounded-2xl border border-[#c87653]/40 bg-[#fff7f0] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#9a4626]">
                  <Bell className="h-4 w-4" />
                  <span>Notifikasi Whiteboard ({unreadNotifications.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => onMarkNotificationsRead()}
                  className="text-[11px] font-semibold text-[#5c8d6d] hover:underline"
                >
                  Tandai semua dibaca
                </button>
              </div>
              <div className="mt-2 space-y-1.5">
                {unreadNotifications.slice(0, 3).map((notif) => (
                  <div
                    key={notif.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#fffcf5] px-3 py-2 text-xs text-[#3b332b]"
                  >
                    <div>
                      <span className="font-semibold">{notif.title}: </span>
                      <span className="text-[#5c5146]">{notif.message}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onMarkNotificationsRead(notif.id);
                        setModeFilter('all');
                        setSelectedTaskId(notif.simplifiedTaskId);
                        setActiveTab(notif.kind === 'writing_ready' ? 'writing' : 'research');
                      }}
                      className="rounded-lg bg-[#faf4e8] px-2.5 py-1 text-[11px] font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                    >
                      Buka Laporan
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTask && activeTab !== 'compare' && renderStageStepper(activeTask.currentStage)}

          {/* TAB A: RESEARCH REPORTS */}
          {activeTab === 'research' && (
            <>
              {!researchReport ? (
                <div className="rounded-2xl border border-dashed border-[#dfd4c0] bg-[#faf4e8] p-7">
                  <div className="mx-auto max-w-xl text-center">
                    <Sparkles className="mx-auto h-8 w-8 text-[#c87653]" />
                    <h3 className="mt-3 text-sm font-bold text-[#3b332b]">
                      {modeFilter !== 'all'
                        ? `Belum Ada Laporan Riset Mode ${modeFilter === 'auto' ? 'Auto' : 'Manual'}`
                        : 'Belum Ada Laporan Riset di Whiteboard'}
                    </h3>
                    <p className="mt-1 text-xs text-[#6e6357]">
                      Pilih metode <strong>Auto Discovery</strong> atau masukkan{' '}
                      <strong>URL Produk Shopee Manual</strong> untuk memulai riset baru bersama Eteng Wowi &amp; Rina.
                    </p>

                    <div className="mt-5 grid gap-3 text-left sm:grid-cols-2">
                      <div className="rounded-2xl border border-[#5c8d6d]/40 bg-[#fffcf5] p-4">
                        <p className="text-xs font-bold text-[#3b332b]">Metode Auto</p>
                        <p className="mt-1 text-[11px] text-[#6e6357]">
                          Rina menjalankan Product Discovery &amp; Phase 3.4 Analysis untuk sesi baru.
                        </p>
                        <button
                          type="button"
                          disabled={isBusy || !isOwnerActor}
                          onClick={() => void onCreateAutoAffiliateTask()}
                          className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Mulai Mode Auto</span>
                        </button>
                      </div>

                      <div className="rounded-2xl border border-[#c87653]/40 bg-[#fffcf5] p-4">
                        <p className="text-xs font-bold text-[#3b332b]">Metode Manual URL</p>
                        <input
                          type="url"
                          value={emptyManualUrl}
                          onChange={(e) => {
                            setEmptyManualUrl(e.target.value);
                            if (emptyManualError) setEmptyManualError(null);
                          }}
                          placeholder="https://shopee.co.id/Produk-i.123.456"
                          className="mt-2 w-full rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b] focus:border-[#c87653] focus:outline-none"
                        />
                        {emptyManualError && (
                          <p className="mt-1 text-[11px] text-[#9a3826]">{emptyManualError}</p>
                        )}
                        <button
                          type="button"
                          disabled={isBusy || !isOwnerActor}
                          onClick={async () => {
                            const check = validateManualShopeeUrlStrict(emptyManualUrl);
                            if (!check.valid) {
                              setEmptyManualError(check.error ?? 'URL Shopee tidak valid.');
                              return;
                            }
                            setEmptyManualError(null);
                            const res = await onCreateManualAffiliateTask(emptyManualUrl);
                            if (!res.ok) {
                              setEmptyManualError(res.message ?? 'URL ditolak.');
                            } else {
                              setEmptyManualUrl('');
                            }
                          }}
                          className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-[#c87653] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#b56644] disabled:opacity-50"
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          <span>Riset URL Manual</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Metadata Header Card */}
                  <div className="rounded-2xl border border-[#dfd4c0] bg-[#faf4e8] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#6e6357]">
                          <span className="font-bold text-[#3b332b]">{researchReport.taskName}</span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                              researchReport.researchMode === 'manual'
                                ? 'bg-[#f5ebd9] text-[#9a4626]'
                                : 'bg-[#e6efe8] text-[#2d6a4f]'
                            }`}
                          >
                            {researchReport.researchMode}
                          </span>
                          <span className="rounded-md bg-[#ebe3d3] px-2 py-0.5 text-[10px] font-semibold text-[#3b332b]">
                            {researchReport.reportStatus}
                          </span>
                          {researchReport.isMockSimulated && (
                            <span className="rounded-md bg-[#fff3d6] px-2 py-0.5 text-[10px] font-bold text-[#9a5b13]">
                              MOCK / SIMULATED
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6e6357] tabular-nums">
                          <span>Task ID: <strong className="font-mono text-[#3b332b]">{researchReport.simplifiedTaskId}</strong></span>
                          <span>Session ID: <strong className="font-mono text-[#3b332b]">{researchReport.sessionId}</strong></span>
                          <span>Report ID: <strong className="font-mono text-[#3b332b]">{researchReport.id}</strong></span>
                          <span>Tanggal: <strong className="text-[#3b332b]">{formatDateTime(researchReport.createdAt)}</strong></span>
                          <span>Dianalisis: <strong className="text-[#3b332b]">{researchReport.analyzedProductCount} produk</strong></span>
                        </div>

                        <p className="pt-1 text-xs leading-relaxed text-[#4f453b]">
                          {researchReport.researchSummary}
                        </p>
                      </div>

                      <div className="text-right text-[11px] text-[#6e6357]">
                        <div>Koordinator: <strong className="text-[#3b332b]">{researchReport.directorName}</strong></div>
                        <div>Researcher: <strong className="text-[#3b332b]">{researchReport.researcherName}</strong></div>
                      </div>
                    </div>

                    {researchReport.shortfallExplanation && (
                      <div className="mt-3 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] px-3 py-2 text-[11px] text-[#5c5146]">
                        <strong>Catatan Sumber &amp; Target:</strong> {researchReport.shortfallExplanation}
                      </div>
                    )}
                  </div>

                  {/* Product Recommendations Grid */}
                  <div
                    className={`grid gap-4 ${
                      researchReport.recommendations.length === 1
                        ? 'grid-cols-1 max-w-2xl'
                        : 'md:grid-cols-2 lg:grid-cols-3'
                    }`}
                  >
                    {researchReport.recommendations.map((rec) =>
                      renderRecommendationCard(
                        rec,
                        researchReport.selectedProductId === rec.productId,
                        researchReport,
                      ),
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB B: WRITING REPORTS */}
          {activeTab === 'writing' && (
            <>
              {!writingReport ? (
                <div className="rounded-2xl border border-dashed border-[#dfd4c0] bg-[#faf4e8] p-8 text-center">
                  <PenTool className="mx-auto h-8 w-8 text-[#7c5295]" />
                  <h3 className="mt-3 text-sm font-bold text-[#3b332b]">
                    Belum Ada Laporan Hasil Tulisan
                  </h3>
                  <p className="mx-auto mt-1 max-w-md text-xs text-[#6e6357]">
                    Pilih salah satu produk pada tab <strong>Research Reports</strong> terlebih dahulu agar Eteng Wowi menugaskan Sora &amp; ketiga Writer (Nadya, Bima, Tari) menulis secara paralel.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('research')}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#c87653] px-4 py-2 text-xs font-semibold text-white hover:bg-[#b56644]"
                  >
                    <span>Lihat Research Reports</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-[#dfd4c0] bg-[#faf4e8] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#6e6357]">
                          <span className="font-bold text-[#3b332b]">{writingReport.productName}</span>
                          <span className="rounded-md bg-[#ebe3d3] px-2 py-0.5 text-[10px] font-bold uppercase text-[#3b332b]">
                            {writingReport.researchMode}
                          </span>
                          <span className="font-semibold text-[#3b332b]">Status: {writingReport.overallStatus}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6e6357] tabular-nums">
                          <span>Task ID: <strong className="font-mono text-[#3b332b]">{writingReport.simplifiedTaskId}</strong></span>
                          <span>Report ID: <strong className="font-mono text-[#3b332b]">{writingReport.id}</strong></span>
                          <span>Selesai: <strong className="text-[#3b332b]">{formatDateTime(writingReport.completedAt)}</strong></span>
                        </div>
                        <p className="text-[11px] text-[#5c5146]">
                          Content Manager: <strong>{writingReport.contentManagerName}</strong> · Koordinator:{' '}
                          <strong>{writingReport.directorName}</strong> · Standar: <strong>aff_1 (5–7 Threads)</strong>
                        </p>
                      </div>

                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#5c8d6d]/40 bg-[#edf5ef] px-3 py-1.5 text-[11px] font-semibold text-[#23543e]">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        <span>
                          {writingReport.readyForManualPublish
                            ? 'Ready for Manual Publishing (Auto-publish diblokir)'
                            : 'Auto-publish diblokir — wajib persetujuan Owner'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-3">
                    {writingReport.writerEntries.map((entry) => renderWriterCard(entry))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB C: COMPARISON MODE */}
          {activeTab === 'compare' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#dfd4c0] bg-[#faf4e8] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#3b332b]">
                      Perbandingan Workflow &amp; Isolasi Data (Zero Regression)
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6e6357]">
                      Feature flag{' '}
                      <code className="rounded bg-[#ebe3d3] px-1.5 py-0.5 font-mono text-[11px]">
                        SIMPLIFIED_WORKFLOW_ENABLED = {String(SIMPLIFIED_WORKFLOW_ENABLED)}
                      </code>{' '}
                      memastikan kedua jalur berjalan terpisah tanpa menimpa modul lama.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onResetSimplified();
                      setFeedbackBanner({
                        ok: true,
                        text: 'Storage Simplified Workflow direset tanpa menyentuh data Legacy Phase 3.1–3.6.',
                      });
                    }}
                    className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    Reset Prototype Simplified
                  </button>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-[#3b332b]">{LEGACY_WORKFLOW_LABEL}</h4>
                    <span className="rounded-md bg-[#3b332b] px-2 py-0.5 text-[10px] font-semibold text-white">
                      Modul Utama Tetap Utuh
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#6e6357]">
                    Kontrol granular multi-tahap untuk riset Shopee, Content Studio 10-kategori QA, Approval Center, dan Manajemen Kampanye Phase 3.6.
                  </p>
                  <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#faf4e8] p-3 text-xs tabular-nums">
                    <div>
                      <dt className="text-[#6e6357]">Legacy Tasks</dt>
                      <dd className="font-bold text-[#3b332b]">{legacyWorkflowState.tasks.length}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6e6357]">Sesi Riset Legacy</dt>
                      <dd className="font-bold text-[#3b332b]">{legacyResearchState.sessions.length}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6e6357]">Proyek Konten Legacy</dt>
                      <dd className="font-bold text-[#3b332b]">{legacyContentState.projects.length}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6e6357]">Kampanye Phase 3.6</dt>
                      <dd className="font-bold text-[#3b332b]">{legacyManagementState.campaigns.length}</dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLegacyResearch();
                      }}
                      className="rounded-xl bg-[#c87653] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#b56644]"
                    >
                      Buka Product Research Legacy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLegacyContent();
                      }}
                      className="rounded-xl bg-[#7c5295] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#694380]"
                    >
                      Buka Content Studio Legacy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLegacyManagement();
                      }}
                      className="rounded-xl bg-[#2d6a4f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23543e]"
                    >
                      Buka Management Legacy
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#5c8d6d] bg-[#f4faf5] p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-[#3b332b]">{SIMPLIFIED_WORKFLOW_LABEL}</h4>
                    <span className="rounded-md bg-[#5c8d6d] px-2 py-0.5 text-[10px] font-semibold text-white">
                      Storage Terpisah
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#4f453b]">
                    Alur ringkas Owner dengan pilihan metode Auto Discovery atau Manual Shopee URL, laporan dinamis per sesi, dan penulisan paralel Nadya/Bima/Tari.
                  </p>
                  <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#fffcf5] p-3 text-xs tabular-nums">
                    <div>
                      <dt className="text-[#6e6357]">Simplified Tasks</dt>
                      <dd className="font-bold text-[#3b332b]">{simplifiedState.tasks.length}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6e6357]">Laporan Riset (Auto / Manual)</dt>
                      <dd className="font-bold text-[#3b332b]">
                        {autoReportCount} Auto / {manualReportCount} Manual
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#6e6357]">Laporan Tulisan</dt>
                      <dd className="font-bold text-[#3b332b]">{simplifiedState.writingReports.length}</dd>
                    </div>
                    <div>
                      <dt className="text-[#6e6357]">Zero-Cost Bridge</dt>
                      <dd className="font-bold text-[#2d6a4f]">
                        {aiState.config.providerKind === 'mock_local' ? 'Mock AI Rp0' : 'Gemini Free Rp0'}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-4 text-[11px] text-[#5c5146]">
                    Namespace IDB:{' '}
                    <code className="rounded bg-[#e6efe8] px-1 py-0.5 font-mono">
                      virtual_office_simplified_workflow_v1
                    </code>{' '}
                    · Personality &amp; prompt Nadya, Bima, Tari, dan aturan{' '}
                    <code className="rounded bg-[#e6efe8] px-1 py-0.5 font-mono">aff_1</code> tetap terkunci identik dengan Legacy.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
