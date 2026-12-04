import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileSearch,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import { getActiveScoringConfig } from '../../research/logic/productScoring';
import { ResearchState } from '../../research/types';
import { ConfidenceBadge, ProductStatusBadge } from './ResearchBadgeHelpers';
import type { ResearchWorkspaceTab } from './ProductResearchWorkspaceModal';

interface ProductResearchDashboardViewProps {
  researchState: ResearchState;
  orgState: OrganizationState;
  onChangeTab: (tab: ResearchWorkspaceTab) => void;
  onSelectProduct: (productId: string) => void;
}

export const ProductResearchDashboardView: React.FC<ProductResearchDashboardViewProps> = ({
  researchState,
  orgState,
  onChangeTab,
  onSelectProduct,
}) => {
  const totalCandidates = researchState.candidates.length;
  const analyzedCount = researchState.candidates.filter((c) => Boolean(c.dossierId)).length;
  const recommendedCount = researchState.candidates.filter(
    (c) =>
      c.status === 'Recommended' ||
      c.status === 'Awaiting Owner Approval' ||
      c.status === 'Approved',
  ).length;
  const awaitingOwnerCount = researchState.candidates.filter(
    (c) => c.status === 'Awaiting Owner Approval',
  ).length;
  const approvedCount = researchState.candidates.filter((c) => c.status === 'Approved').length;

  const activeSession = researchState.sessions[0] ?? null;
  const activeScoring = getActiveScoringConfig(researchState.scoringConfigs);
  const researcher = orgState.employees.find(
    (e) => e.id === 'rina' || e.title.toLowerCase().includes('product researcher'),
  );
  const researchManager = orgState.employees.find(
    (e) => e.divisionId === 'div_research' && e.roleTier === 'division_manager',
  );

  const discoveryTarget = activeSession?.targets.discoveryTarget ?? researchState.settings.defaultDiscoveryTarget;
  const deepTarget = activeSession?.targets.deepAnalysisTarget ?? researchState.settings.defaultDeepAnalysisTarget;
  const recTarget = activeSession?.targets.recommendationTarget ?? researchState.settings.defaultRecommendationTarget;

  const topRanked = [...researchState.candidates]
    .sort((a, b) => b.scoreResult.totalScore - a.scoreResult.totalScore)
    .slice(0, 5);

  return (
    <div className="space-y-5">
      {/* Mandate & Governance Notice */}
      <div className="rounded-xl border border-[#d6cbb7] bg-[#fffcf5] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#b9d6c1] bg-[#eef7f0] px-2.5 py-0.5 text-[11px] font-semibold text-[#255b38]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Rp0 Verified Mode (gemini-3.1-flash-lite / Mock)
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#e6c299] bg-[#fdf1e3] px-2.5 py-0.5 text-[11px] font-semibold text-[#874813]">
                <ShieldAlert className="h-3.5 w-3.5" />
                Owner Approval Gate Wajib Sebelum Produksi Konten
              </span>
            </div>
            <h3 className="text-sm font-bold text-[#3b332b]">
              Alur Organisasi Phase 3.4: Owner → Direktur Pusat → Manager Research ({researchManager?.name ?? 'Arjun'}) → Product Researcher ({researcher?.name ?? 'Rina'}) → Manager → Direktur Pusat → Owner
            </h3>
            <p className="text-xs text-[#5c5146]">
              Fokus fase ini hanya pada riset &amp; persetujuan kandidat produk Shopee Affiliate. Tidak ada klaim akses Shopee Official API dan metrik kosong wajib tampil sebagai &quot;Tidak tersedia / Belum diverifikasi&quot;.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChangeTab('discovery')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Tambah Kandidat</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('queue')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2c251e] bg-[#3b332b] px-3.5 py-2 text-xs font-semibold text-[#fffcf5] hover:bg-[#52473c]"
            >
              <FileSearch className="h-3.5 w-3.5" />
              <span>Jalankan Antrean Riset</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: 'Kandidat Tercatat', value: totalCandidates, target: `Target ${discoveryTarget}`, icon: Database },
          { label: 'Dossier Dianalisis', value: analyzedCount, target: `Target ${deepTarget}`, icon: FileSearch },
          { label: 'Direkomendasikan', value: recommendedCount, target: `Target ${recTarget}`, icon: BarChart3 },
          { label: 'Menunggu Owner', value: awaitingOwnerCount, target: 'Approval Gate', icon: ShieldAlert },
          { label: 'Disetujui Owner', value: approvedCount, target: 'Siap ke Konten', icon: ClipboardCheck },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-3.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#6e6357]">
                <span>{card.label}</span>
                <Icon className="h-3.5 w-3.5 text-[#5c8d6d]" />
              </div>
              <div className="mt-1 text-2xl font-bold text-[#3b332b] tabular-nums">{card.value}</div>
              <div className="mt-0.5 text-[11px] text-[#7c6e5e]">{card.target}</div>
            </div>
          );
        })}
      </div>

      {/* Research Funnel Progress (20 / 10 / 3) */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-[#3b332b]">Corong Target Riset (Process Targets 20 → 10 → 3)</h4>
            <p className="text-[11px] text-[#6e6357]">
              Target proses merupakan acuan kerja; sistem melaporkan angka aktual secara jujur bila data belum mencukupi.
            </p>
          </div>
          <span className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1 text-[11px] font-semibold text-[#3b332b]">
            Scoring Config v{activeScoring.version}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            { label: '1. Discovery Kandidat', actual: totalCandidates, target: discoveryTarget, color: '#5c8d6d' },
            { label: '2. Analisis Mendalam (Dossier)', actual: analyzedCount, target: deepTarget, color: '#4a7ba8' },
            { label: '3. Rekomendasi ke Owner', actual: recommendedCount, target: recTarget, color: '#c87653' },
          ].map((step) => {
            const pct = Math.min(100, Math.round((step.actual / Math.max(1, step.target)) * 100));
            return (
              <div key={step.label} className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-3">
                <div className="flex items-center justify-between text-xs font-semibold text-[#3b332b]">
                  <span>{step.label}</span>
                  <span className="tabular-nums">
                    {step.actual}/{step.target} ({pct}%)
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e6dcc9]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, backgroundColor: step.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {activeSession?.shortfallExplanation && (
          <div className="flex items-start gap-2 rounded-lg border border-[#e6c299] bg-[#fdf8ef] px-3 py-2 text-xs text-[#6c4217]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#c87653]" />
            <span>
              <strong>Laporan Aktual Target:</strong> {activeSession.shortfallExplanation}
            </span>
          </div>
        )}
      </div>

      {/* Top Ranked Candidates Snapshot */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h4 className="text-sm font-bold text-[#3b332b]">Peringkat Kandidat Saat Ini</h4>
          <button
            type="button"
            onClick={() => onChangeTab('comparison')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#5c8d6d] hover:underline"
          >
            <span>Bandingkan Kandidat</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {topRanked.length === 0 ? (
          <p className="text-xs text-[#6e6357]">Belum ada kandidat produk tercatat.</p>
        ) : (
          <div className="space-y-2">
            {topRanked.map((cand, idx) => (
              <div
                key={cand.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ece3d2] bg-[#faf4e8] px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#3b332b] text-[11px] font-bold text-white tabular-nums">
                      #{idx + 1}
                    </span>
                    <span className="truncate text-xs font-bold text-[#3b332b]">{cand.name}</span>
                    <ProductStatusBadge status={cand.status} />
                  </div>
                  <p className="mt-1 text-[11px] text-[#5c5146]">{cand.scoreResult.recommendationReason}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="rounded-lg border border-[#dfd4c0] bg-white px-2.5 py-1 text-xs font-bold text-[#3b332b] tabular-nums">
                    {cand.scoreResult.totalScore}/100
                  </span>
                  <span className="text-[11px] text-[#6e6357] tabular-nums">
                    Data {cand.scoreResult.dataCompleteness}%
                  </span>
                  <ConfidenceBadge level={cand.scoreResult.confidenceLevel} />
                  <button
                    type="button"
                    onClick={() => {
                      onSelectProduct(cand.id);
                      onChangeTab('dossier');
                    }}
                    className="rounded-lg border border-[#dfd4c0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    Buka Dossier
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
