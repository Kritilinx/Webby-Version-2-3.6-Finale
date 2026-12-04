import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRightLeft,
  FolderKanban,
  Lock,
  PlusCircle,
  Search,
} from 'lucide-react';
import { ContentProductionState } from '../../content/types';
import {
  filterCampaigns,
  resolveCampaignRelations,
} from '../../management/logic/campaignEngine';
import {
  canManageCampaignStatus,
  filterCampaignsByRole,
} from '../../management/logic/managementPermissions';
import {
  CAMPAIGN_STATUS_ORDER,
  CampaignPerformanceTier,
  CampaignStatus,
  ManagementState,
} from '../../management/types';
import { OrganizationState } from '../../organization/types';
import { ResearchState } from '../../research/types';
import { WorkflowState } from '../../workflow/types';

export interface CampaignManagementViewProps {
  mode: 'active' | 'archive';
  activeActorId: string;
  orgState: OrganizationState;
  workflowState: WorkflowState;
  researchState: ResearchState;
  contentState: ContentProductionState;
  managementState: ManagementState;
  onCreateCampaign: (input: {
    name: string;
    productId: string;
    productName: string;
    productCategory: string;
    initialStatus?: CampaignStatus;
    notes?: string;
  }) => { ok: boolean; error?: string };
  onTransitionStatus: (
    campaignId: string,
    nextStatus: CampaignStatus,
    reason: string,
  ) => { ok: boolean; error?: string };
  onArchiveCampaign: (
    campaignId: string,
    reason: string,
  ) => { ok: boolean; error?: string };
}

export const CampaignManagementView: React.FC<CampaignManagementViewProps> = ({
  mode,
  activeActorId,
  orgState,
  workflowState,
  researchState,
  contentState,
  managementState,
  onCreateCampaign,
  onTransitionStatus,
  onArchiveCampaign,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CampaignStatus | 'all'>('all');
  const [productFilter, setProductFilter] = useState<string>('all');
  const [writerFilter, setWriterFilter] = useState<string>('all');
  const [perfFilter, setPerfFilter] = useState<CampaignPerformanceTier | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(
    () => managementState.campaigns[0]?.campaignId ?? null,
  );

  // Create form state
  const [newName, setNewName] = useState('');
  const [newProductId, setNewProductId] = useState(
    () => researchState.candidates[0]?.id ?? '',
  );
  const [newNotes, setNewNotes] = useState('');

  // Status transition state
  const [nextStatusPick, setNextStatusPick] = useState<CampaignStatus>('Performance Monitoring');
  const [transitionReason, setTransitionReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const perm = useMemo(
    () => canManageCampaignStatus(orgState, activeActorId),
    [activeActorId, orgState],
  );

  const roleScopedCampaigns = useMemo(
    () => filterCampaignsByRole(orgState, activeActorId, managementState.campaigns),
    [activeActorId, managementState.campaigns, orgState],
  );

  const filteredCampaigns = useMemo(
    () =>
      filterCampaigns(roleScopedCampaigns, {
        search,
        status: statusFilter,
        productId: productFilter,
        writerId: writerFilter,
        performanceTier: perfFilter,
        dateFromIso: dateFrom || undefined,
        dateToIso: dateTo || undefined,
        archiveMode: mode === 'archive' ? 'archived_only' : 'active_only',
      }),
    [
      dateFrom,
      dateTo,
      mode,
      perfFilter,
      productFilter,
      roleScopedCampaigns,
      search,
      statusFilter,
      writerFilter,
    ],
  );

  const selectedCampaign =
    filteredCampaigns.find((c) => c.campaignId === selectedCampaignId) ??
    filteredCampaigns[0] ??
    null;

  const relations = useMemo(() => {
    if (!selectedCampaign) return null;
    return resolveCampaignRelations({
      campaign: selectedCampaign,
      managementState,
      researchState,
      contentState,
      workflowState,
    });
  }, [contentState, managementState, researchState, selectedCampaign, workflowState]);

  const writers = useMemo(
    () => orgState.employees.filter((e) => e.divisionId === 'div_creative' && e.roleTier === 'employee'),
    [orgState.employees],
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const cand = researchState.candidates.find((c) => c.id === newProductId);
    if (!cand) {
      setFeedback({ ok: false, text: 'Pilih kandidat produk terlebih dahulu.' });
      return;
    }
    const res = onCreateCampaign({
      name: newName.trim() || `Kampanye: ${cand.name}`,
      productId: cand.id,
      productName: cand.name,
      productCategory: cand.category,
      notes: newNotes,
    });
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error ?? 'Gagal membuat kampanye.' });
      return;
    }
    setFeedback({ ok: true, text: `Kampanye baru untuk "${cand.name}" dibuat.` });
    setNewName('');
    setNewNotes('');
  };

  return (
    <div className="space-y-4">
      {/* Header & Filters */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {mode === 'archive' ? (
              <Archive className="h-4 w-4 text-[#7c5295]" />
            ) : (
              <FolderKanban className="h-4 w-4 text-[#5c8d6d]" />
            )}
            <div>
              <div className="text-xs font-bold text-[#3b332b]">
                {mode === 'archive'
                  ? 'Campaign Archive & Histori Lengkap'
                  : 'Campaign Management (Siklus 13 Tahap)'}
              </div>
              <div className="text-[11px] text-[#6e6357]">
                {mode === 'archive'
                  ? 'Telusuri kampanye selesai, dibatalkan, atau diarsipkan tanpa menghapus relasi riset, draf, persetujuan, atau performa.'
                  : 'Menghubungkan Product Candidate, Research Dossier, Content Brief, Drafts, Quality Review, Owner Approval, Manual Publishing, Performa & AI Feedback.'}
              </div>
            </div>
          </div>
          <span className="text-xs font-mono text-[#5c5146] tabular-nums">
            {filteredCampaigns.length} / {roleScopedCampaigns.length} kampanye
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#8c7e6f]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama kampanye / ID / produk..."
              className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] py-1.5 pl-8 pr-2.5 text-xs text-[#3b332b]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as CampaignStatus | 'all')}
            className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b]"
          >
            <option value="all">Semua Status (13)</option>
            {CAMPAIGN_STATUS_ORDER.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <select
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
            className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b]"
          >
            <option value="all">Semua Produk</option>
            {researchState.candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={writerFilter}
            onChange={(e) => setWriterFilter(e.target.value)}
            className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b]"
          >
            <option value="all">Semua Writer</option>
            {writers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <select
            value={perfFilter}
            onChange={(e) => setPerfFilter(e.target.value as CampaignPerformanceTier | 'all')}
            className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b]"
          >
            <option value="all">Semua Performa</option>
            <option value="High">High</option>
            <option value="Moderate">Moderate</option>
            <option value="Low">Low</option>
            <option value="No Data">No Data</option>
          </select>
        </div>

        {mode === 'archive' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#6e6357]">Rentang Tanggal Dibuat:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2 py-1 text-xs font-mono"
            />
            <span className="text-[#6e6357]">s.d.</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2 py-1 text-xs font-mono"
            />
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2 text-xs ${
            feedback.ok
              ? 'border-[#b9d7c2] bg-[#eef7f0] text-[#285939]'
              : 'border-[#efc4c4] bg-[#fdf1f1] text-[#8f2929]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {mode === 'active' && perm.allowed && researchState.candidates.length > 0 && (
        <form
          onSubmit={handleCreate}
          className="flex flex-wrap items-end gap-2 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-3"
        >
          <div className="min-w-[180px] flex-1">
            <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6e6357]">
              Nama Kampanye Baru
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Contoh: Kampanye Threads Batch Q2..."
              className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="min-w-[180px] flex-1">
            <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6e6357]">
              Produk Terkait
            </label>
            <select
              value={newProductId}
              onChange={(e) => setNewProductId(e.target.value)}
              className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs"
            >
              {researchState.candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.status})
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[160px] flex-1">
            <label className="mb-1 block text-[10px] font-semibold uppercase text-[#6e6357]">
              Catatan
            </label>
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Catatan kampanye..."
              className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] whitespace-nowrap"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>Buat Kampanye</span>
          </button>
        </form>
      )}

      {/* Campaign List + Inspector */}
      {filteredCampaigns.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#d8cbb4] bg-[#faf4e8]/50 px-4 py-8 text-center text-xs text-[#6e6357]">
          {mode === 'archive'
            ? 'Belum ada kampanye yang selesai, dibatalkan, atau diarsipkan.'
            : 'Belum ada kampanye aktif yang cocok dengan filter.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-2 max-h-[480px] overflow-y-auto pr-1">
            {filteredCampaigns.map((cmp) => {
              const active = selectedCampaign?.campaignId === cmp.campaignId;
              return (
                <button
                  key={cmp.campaignId}
                  type="button"
                  onClick={() => setSelectedCampaignId(cmp.campaignId)}
                  className={`w-full rounded-xl border p-3 text-left text-xs transition-colors ${
                    active
                      ? 'border-[#5c8d6d] bg-[#eef7f0]/70'
                      : 'border-[#dfd4c0] bg-[#fffcf5] hover:bg-[#faf4e8]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-[#3b332b]">{cmp.name}</div>
                    <span className="rounded bg-[#faf4e8] px-1.5 py-0.5 text-[10px] font-semibold text-[#5c5146] whitespace-nowrap">
                      {cmp.status}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-[#6e6357]">
                    {cmp.productName} • {cmp.productCategory}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#5c5146] tabular-nums">
                    <span>
                      Komisi: Rp{' '}
                      {cmp.performanceSummary.totalCommissionIdr.toLocaleString('id-ID')}
                    </span>
                    <span>
                      Proyek: {cmp.relatedContentProjectIds.length} • Pub:{' '}
                      {cmp.publicationIds.length}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {selectedCampaign && relations && (
            <div className="lg:col-span-7 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#eee5d3] pb-3">
                <div>
                  <div className="font-mono text-[10px] text-[#6e6357]">
                    {selectedCampaign.campaignId}
                  </div>
                  <h4 className="text-base font-bold text-[#3b332b]">
                    {selectedCampaign.name}
                  </h4>
                  <div className="text-xs text-[#6e6357]">
                    Produk: {selectedCampaign.productName} ({selectedCampaign.productCategory}) •
                    Dibuat{' '}
                    <span className="tabular-nums">
                      {new Date(selectedCampaign.createdAt).toLocaleDateString('id-ID')}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="rounded-lg bg-[#faf4e8] border border-[#dfd4c0] px-2.5 py-1 text-xs font-bold text-[#3b332b]">
                    {selectedCampaign.status}
                  </div>
                  {selectedCampaign.isArchived && (
                    <div className="mt-1 text-[10px] font-semibold text-[#7c5295]">
                      Diarsipkan
                    </div>
                  )}
                </div>
              </div>

              {/* Linked Entities Grid */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs">
                {[
                  {
                    label: 'Kandidat & Dossier',
                    val: `${relations.candidate ? '1' : '0'} Kandidat / ${relations.dossiers.length} Dossier`,
                  },
                  {
                    label: 'Product Approval',
                    val: `${relations.productApprovals.length} Record`,
                  },
                  {
                    label: 'Brief & Content',
                    val: `${relations.briefs.length} Brief / ${relations.contentProjects.length} Proyek`,
                  },
                  {
                    label: 'Draft & Quality Review',
                    val: `${relations.drafts.length} Draft / ${relations.qualityReviews.length} QA`,
                  },
                  {
                    label: 'Publikasi Manual',
                    val: `${relations.publications.length} Catatan`,
                  },
                  {
                    label: 'Performa & Feedback',
                    val: `${relations.performanceRecords.length} Metrik / ${relations.feedbackRecords.length} AI FB`,
                  },
                ].map((box) => (
                  <div
                    key={box.label}
                    className="rounded-lg border border-[#eee5d3] bg-[#faf4e8]/60 px-2.5 py-2"
                  >
                    <div className="text-[10px] text-[#6e6357]">{box.label}</div>
                    <div className="mt-0.5 font-semibold text-[#3b332b] tabular-nums">
                      {box.val}
                    </div>
                  </div>
                ))}
              </div>

              {/* Performance Strip */}
              <div className="rounded-lg border border-[#eee5d3] bg-[#faf4e8]/50 p-3 text-xs">
                <div className="mb-1.5 font-semibold text-[#5c5146]">
                  Ringkasan Performa Kampanye ({selectedCampaign.performanceSummary.tier})
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 font-mono tabular-nums">
                  <div>
                    <div className="text-[10px] text-[#6e6357]">Views</div>
                    <div className="font-bold">
                      {selectedCampaign.performanceSummary.totalViews.toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#6e6357]">Clicks</div>
                    <div className="font-bold">
                      {selectedCampaign.performanceSummary.totalClicks.toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#6e6357]">Orders</div>
                    <div className="font-bold">
                      {selectedCampaign.performanceSummary.totalOrders.toLocaleString('id-ID')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#6e6357]">CTR / Conv</div>
                    <div className="font-bold">
                      {selectedCampaign.performanceSummary.ctrPercent ?? 'N/A'}% /{' '}
                      {selectedCampaign.performanceSummary.conversionRatePercent ?? 'N/A'}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#6e6357]">Komisi</div>
                    <div className="font-bold text-[#285939]">
                      Rp{' '}
                      {selectedCampaign.performanceSummary.totalCommissionIdr.toLocaleString('id-ID')}
                    </div>
                  </div>
                </div>
              </div>

              {/* Status Controls */}
              {perm.allowed ? (
                <div className="flex flex-wrap items-center gap-2 border-t border-[#eee5d3] pt-3">
                  <select
                    value={nextStatusPick}
                    onChange={(e) => setNextStatusPick(e.target.value as CampaignStatus)}
                    className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs"
                  >
                    {CAMPAIGN_STATUS_ORDER.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={transitionReason}
                    onChange={(e) => setTransitionReason(e.target.value)}
                    placeholder="Alasan perubahan status / pengarsipan..."
                    className="min-w-[180px] flex-1 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const res = onTransitionStatus(
                        selectedCampaign.campaignId,
                        nextStatusPick,
                        transitionReason || `Transisi ke ${nextStatusPick}`,
                      );
                      setFeedback({
                        ok: res.ok,
                        text: res.ok
                          ? `Status kampanye diperbarui ke ${nextStatusPick}.`
                          : (res.error ?? 'Gagal.'),
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#3b332b] px-3 py-1.5 text-xs font-semibold text-[#fffcf5] hover:bg-[#52473c] whitespace-nowrap"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    <span>Ubah Status</span>
                  </button>
                  {!selectedCampaign.isArchived && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = onArchiveCampaign(
                          selectedCampaign.campaignId,
                          transitionReason || 'Diarsipkan untuk histori manajemen.',
                        );
                        setFeedback({
                          ok: res.ok,
                          text: res.ok
                            ? 'Kampanye diarsipkan dengan seluruh relasi tetap utuh.'
                            : (res.error ?? 'Gagal.'),
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#7c5295] bg-[#fffcf5] px-3 py-1.5 text-xs font-semibold text-[#7c5295] hover:bg-[#f6effa] whitespace-nowrap"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>Arsipkan</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[11px] text-[#8a5a19]">
                  <Lock className="h-3.5 w-3.5" />
                  <span>{perm.reason}</span>
                </div>
              )}

              {/* Status History */}
              <div className="space-y-1.5 border-t border-[#eee5d3] pt-3">
                <div className="text-[11px] font-bold uppercase text-[#6e6357]">
                  Riwayat Status ({selectedCampaign.statusHistory.length})
                </div>
                <div className="max-h-32 space-y-1 overflow-y-auto text-[11px]">
                  {[...selectedCampaign.statusHistory].reverse().map((h) => (
                    <div
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#faf4e8]/60 px-2.5 py-1"
                    >
                      <span>
                        <strong>{h.fromStatus ?? 'Start'}</strong> →{' '}
                        <strong>{h.toStatus}</strong> ({h.reason})
                      </span>
                      <span className="font-mono text-[10px] text-[#6e6357] tabular-nums">
                        {new Date(h.changedAt).toLocaleString('id-ID')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
