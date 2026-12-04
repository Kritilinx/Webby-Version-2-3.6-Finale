import React, { useState } from 'react';
import { Lock, Save, Sliders, UserCheck } from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import {
  getActiveScoringConfig,
  validateScoringWeights,
} from '../../research/logic/productScoring';
import { ResearchSettings, ResearchState, ScoringWeights } from '../../research/types';
import { ActorIdentity } from '../../workflow/types';
import { formatTimestampId } from './ResearchBadgeHelpers';

interface ResearchSettingsViewProps {
  researchState: ResearchState;
  orgState: OrganizationState;
  actor: ActorIdentity;
  onSaveScoringWeights: (weights: ScoringWeights, note: string) => { ok: boolean; error?: string };
  onUpdateSettings: (patch: Partial<ResearchSettings>) => void;
}

export const ResearchSettingsView: React.FC<ResearchSettingsViewProps> = ({
  researchState,
  orgState,
  actor,
  onSaveScoringWeights,
  onUpdateSettings,
}) => {
  const activeConfig = getActiveScoringConfig(researchState.scoringConfigs);
  const [weights, setWeights] = useState<ScoringWeights>({ ...activeConfig.weights });
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const isOwner = actor.tier === 'owner';
  const validation = validateScoringWeights(weights);

  const researcher = orgState.employees.find(
    (e) => e.id === 'rina' || e.title.toLowerCase().includes('product researcher'),
  );

  const handleSaveWeights = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = onSaveScoringWeights(weights, note);
    setFeedback({
      ok: res.ok,
      text: res.ok
        ? 'Bobot scoring baru disimpan oleh Owner dan seluruh kandidat dihitung ulang.'
        : (res.error ?? 'Gagal menyimpan bobot.'),
    });
    if (res.ok) setNote('');
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            feedback.ok
              ? 'border-[#b9d6c1] bg-[#eef7f0] text-[#255b38]'
              : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Owner-Only Configurable Scoring Weights */}
        <form
          onSubmit={handleSaveWeights}
          className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ece3d2] pb-2.5">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[#5c8d6d]" />
              <h3 className="text-sm font-bold text-[#3b332b]">
                Bobot Scoring Produk (Khusus Owner — Total Wajib 100%)
              </h3>
            </div>
            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                validation.valid
                  ? 'border-[#b9d6c1] bg-[#eef7f0] text-[#255b38]'
                  : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
              }`}
            >
              Total: {validation.sum}%
            </span>
          </div>

          {!isOwner && (
            <div className="flex items-center gap-2 rounded-lg border border-[#e6c299] bg-[#fdf1e3] px-3 py-2 text-xs text-[#874813]">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Hanya Owner yang diizinkan mengubah bobot scoring produk.</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {(
              [
                ['trendGrowth', 'Trend Growth (%)'],
                ['commissionPotential', 'Commission Potential (%)'],
                ['demandSignal', 'Demand Signal (%)'],
                ['competition', 'Competition (%)'],
                ['ratingReviews', 'Rating & Reviews (%)'],
                ['contentPotential', 'Content Potential (%)'],
              ] as [keyof ScoringWeights, string][]
            ).map(([key, label]) => (
              <label key={key} className="text-xs">
                <span className="font-semibold text-[#3b332b]">{label}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  disabled={!isOwner}
                  value={weights[key]}
                  onChange={(e) =>
                    setWeights((prev) => ({
                      ...prev,
                      [key]: Number(e.target.value) || 0,
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] disabled:opacity-60 tabular-nums"
                />
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              disabled={!isOwner}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Alasan penyesuaian bobot (tercatat di riwayat)..."
              className="min-w-[220px] flex-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!isOwner || !validation.valid}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-45"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Simpan Bobot v{activeConfig.version + 1}</span>
            </button>
          </div>

          <div className="border-t border-[#ece3d2] pt-3">
            <div className="text-xs font-bold text-[#3b332b]">Riwayat Konfigurasi Scoring</div>
            <div className="mt-1.5 max-h-36 space-y-1.5 overflow-y-auto text-[11px] text-[#5c5146]">
              {researchState.scoringConfigs.map((cfg) => (
                <div key={cfg.id} className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-2.5 py-1.5">
                  <div className="flex items-center justify-between font-semibold text-[#3b332b]">
                    <span>Versi {cfg.version}</span>
                    <span>{formatTimestampId(cfg.updatedAt)}</span>
                  </div>
                  <div>{cfg.note}</div>
                </div>
              ))}
            </div>
          </div>
        </form>

        {/* Bounded Targets & Product Researcher Profile */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#3b332b]">
              Target Proses &amp; Batas Eksekusi AI (Bounded)
            </h3>
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <label>
                <span className="font-semibold text-[#3b332b]">Target Temuan</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  disabled={!isOwner}
                  value={researchState.settings.defaultDiscoveryTarget}
                  onChange={(e) =>
                    onUpdateSettings({ defaultDiscoveryTarget: Number(e.target.value) || 20 })
                  }
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 tabular-nums disabled:opacity-60"
                />
              </label>
              <label>
                <span className="font-semibold text-[#3b332b]">Target Analisis</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  disabled={!isOwner}
                  value={researchState.settings.defaultDeepAnalysisTarget}
                  onChange={(e) =>
                    onUpdateSettings({ defaultDeepAnalysisTarget: Number(e.target.value) || 10 })
                  }
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 tabular-nums disabled:opacity-60"
                />
              </label>
              <label>
                <span className="font-semibold text-[#3b332b]">Target Rekomendasi</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  disabled={!isOwner}
                  value={researchState.settings.defaultRecommendationTarget}
                  onChange={(e) =>
                    onUpdateSettings({ defaultRecommendationTarget: Number(e.target.value) || 3 })
                  }
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 tabular-nums disabled:opacity-60"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label>
                <span className="font-semibold text-[#3b332b]">Maks AI Calls / Sesi</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  disabled={!isOwner}
                  value={researchState.settings.defaultMaxAiCalls}
                  onChange={(e) =>
                    onUpdateSettings({ defaultMaxAiCalls: Number(e.target.value) || 10 })
                  }
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 tabular-nums disabled:opacity-60"
                />
              </label>
              <label>
                <span className="font-semibold text-[#3b332b]">Maks Token / Sesi</span>
                <input
                  type="number"
                  min={1000}
                  max={100000}
                  step={1000}
                  disabled={!isOwner}
                  value={researchState.settings.defaultMaxTokens}
                  onChange={(e) =>
                    onUpdateSettings({ defaultMaxTokens: Number(e.target.value) || 20000 })
                  }
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 tabular-nums disabled:opacity-60"
                />
              </label>
            </div>
          </div>

          {researcher && (
            <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#3b332b]">
                <UserCheck className="h-4 w-4 text-[#5c8d6d]" />
                <span>Profil AI Employee: {researcher.name} ({researcher.title})</span>
              </div>
              <p className="text-[11px] text-[#5c5146]">{researcher.jobDescription}</p>
              <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5 text-[11px] text-[#4f453b]">
                <strong>Batas Otonomi:</strong> Berjalan otonom hanya di dalam tugas riset yang diberikan Manager; dilarang menyetujui produk sendiri, mengubah status Owner, memproduksi konten final, menerbitkan konten, atau mengakses divisi lain.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
