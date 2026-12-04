import React from 'react';
import { Bot, ExternalLink, FileCheck2, RefreshCw } from 'lucide-react';
import {
  ProductCandidate,
  ProductResearchDossier,
  ProductSourceRecord,
} from '../../research/types';
import {
  ConfidenceBadge,
  formatTimestampId,
  formatTrackedValue,
  ProductStatusBadge,
  ProvenanceBadge,
} from './ResearchBadgeHelpers';

interface ResearchDossierViewProps {
  candidates: ProductCandidate[];
  dossiers: ProductResearchDossier[];
  sources: ProductSourceRecord[];
  selectedProductId: string | null;
  isBusy: boolean;
  onSelectProduct: (productId: string) => void;
  onAnalyzeSingle: (productId: string, useAi: boolean) => Promise<void>;
}

export const ResearchDossierView: React.FC<ResearchDossierViewProps> = ({
  candidates,
  dossiers,
  sources,
  selectedProductId,
  isBusy,
  onSelectProduct,
  onAnalyzeSingle,
}) => {
  const activeCandidate =
    candidates.find((c) => c.id === selectedProductId) ?? candidates[0] ?? null;
  const activeDossier = activeCandidate
    ? dossiers.find((d) => d.productId === activeCandidate.id) ?? null
    : null;
  const productSources = activeCandidate
    ? sources.filter((s) => s.productId === activeCandidate.id)
    : [];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left Selector */}
      <div className="space-y-2 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 lg:col-span-4">
        <h3 className="text-xs font-bold uppercase tracking-wide text-[#6e6357]">
          Pilih Produk ({candidates.length})
        </h3>
        <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
          {candidates.map((c) => {
            const selected = activeCandidate?.id === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectProduct(c.id)}
                className={`w-full rounded-xl border p-3 text-left transition-colors ${
                  selected
                    ? 'border-[#5c8d6d] bg-[#eef7f0]'
                    : 'border-[#ece3d2] bg-[#faf4e8] hover:bg-[#f2e8d5]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-bold text-[#3b332b]">{c.name}</span>
                  <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-bold text-[#3b332b] tabular-nums">
                    {c.scoreResult.totalScore}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <ProductStatusBadge status={c.status} />
                  <span className="text-[10px] text-[#6e6357]">
                    {c.dossierId ? 'Dossier Tersedia' : 'Belum Dianalisis'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Full 22-Section Dossier */}
      <div className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-8">
        {!activeCandidate ? (
          <p className="text-xs text-[#6e6357]">Belum ada kandidat produk.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ece3d2] pb-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-[#3b332b]">{activeCandidate.name}</h3>
                  <ProductStatusBadge status={activeCandidate.status} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5c5146]">
                  <span>Kategori: <strong>{activeCandidate.category}</strong></span>
                  <span>·</span>
                  <span>Skor: <strong className="tabular-nums">{activeCandidate.scoreResult.totalScore}/100</strong></span>
                  <span>·</span>
                  <span>Kelengkapan: <strong className="tabular-nums">{activeCandidate.scoreResult.dataCompleteness}%</strong></span>
                  <ConfidenceBadge
                    level={activeCandidate.scoreResult.confidenceLevel}
                    score={activeCandidate.scoreResult.confidenceScore}
                  />
                </div>
                {activeCandidate.productUrl && (
                  <div className="flex items-center gap-1 text-[11px] text-[#5c8d6d] break-all">
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    <span>{activeCandidate.productUrl}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onAnalyzeSingle(activeCandidate.id, false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#5c8d6d]" />
                  <span>Susun / Perbarui Dossier (Lokal)</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onAnalyzeSingle(activeCandidate.id, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50"
                >
                  <Bot className="h-3.5 w-3.5" />
                  <span>{isBusy ? 'Menganalisis…' : 'Analisis AI (Rp0)'}</span>
                </button>
              </div>
            </div>

            {!activeDossier ? (
              <div className="rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-5 text-center space-y-2">
                <FileCheck2 className="mx-auto h-6 w-6 text-[#5c8d6d]" />
                <p className="text-xs font-semibold text-[#3b332b]">
                  Research Dossier 22-Bagian belum dibuat untuk kandidat ini.
                </p>
                <p className="text-[11px] text-[#6e6357]">
                  Klik &quot;Susun / Perbarui Dossier (Lokal)&quot; atau &quot;Analisis AI (Rp0)&quot; di kanan atas untuk menghasilkan dossier lengkap.
                </p>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                {/* Sections 1-8: Core Metrics with Provenance */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#3b332b]">1–4. Informasi &amp; Harga Produk</span>
                      <ProvenanceBadge provenance={activeDossier.priceSummary.provenance} />
                    </div>
                    <div>Harga: <strong>{activeDossier.priceSummary.value ?? 'Tidak tersedia'}</strong></div>
                    <div>Variasi: <strong>{formatTrackedValue(activeCandidate.variations)}</strong></div>
                    <div className="text-[11px] text-[#6e6357]">URL: {activeDossier.productUrl}</div>
                  </div>

                  <div className="rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#3b332b]">5. Analisis Komisi Affiliate</span>
                      <ProvenanceBadge provenance={activeDossier.commissionAnalysis.provenance} />
                    </div>
                    <p className="text-[#4f453b]">{activeDossier.commissionAnalysis.assessment}</p>
                  </div>

                  <div className="rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#3b332b]">6. Sinyal Permintaan &amp; Tren</span>
                      <ProvenanceBadge provenance={activeDossier.demandSignals.provenance} />
                    </div>
                    <p className="text-[#4f453b]">{activeDossier.demandSignals.demandSummary}</p>
                  </div>

                  <div className="rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#3b332b]">7–8. Rating, Ulasan &amp; Kualitas Toko</span>
                      <ProvenanceBadge provenance={activeDossier.ratingAndReviewsSummary.provenance} />
                    </div>
                    <p className="text-[#4f453b]">{activeDossier.ratingAndReviewsSummary.sentimentNote}</p>
                    <p className="text-[11px] text-[#6e6357]">{activeDossier.sellerQualitySummary.qualityNote}</p>
                  </div>
                </div>

                {/* Section 9: Competitor Comparison */}
                <div className="rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3.5 space-y-2">
                  <div className="font-bold text-[#3b332b]">9. Perbandingan Kompetitor</div>
                  {activeDossier.competitorComparison.map((comp, idx) => (
                    <div key={idx} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
                      <div>
                        <div className="font-semibold text-[#3b332b]">{comp.name}</div>
                        <div className="text-[11px] text-[#5c5146]">{comp.differentiator} (Harga: {comp.priceLabel})</div>
                      </div>
                      <ProvenanceBadge provenance={comp.provenance} />
                    </div>
                  ))}
                </div>

                {/* Sections 10-14: Consumer Problems, Benefits, Content Angles, Formats, Hooks */}
                <div className="rounded-xl border border-[#e6c299] bg-[#fdfaf3] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#3b332b]">
                      10–14. Insight Konsumen, Manfaat &amp; Peluang Konten Affiliate
                    </span>
                    <ProvenanceBadge provenance={activeDossier.contentAngles.provenance} />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <div className="font-semibold text-[#3b332b]">10. Masalah Konsumen</div>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-[#4f453b]">
                        {activeDossier.consumerProblemsSolved.map((p, i) => (
                          <li key={i}>{p.statement}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold text-[#3b332b]">11. Manfaat Utama Produk</div>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-[#4f453b]">
                        {activeDossier.keyBenefits.map((b, i) => (
                          <li key={i}>{b.statement}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div>
                    <div className="font-semibold text-[#3b332b]">12. Enam Sudut Konten (Content Angles)</div>
                    <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {[
                        ['Edukasi', activeDossier.contentAngles.education],
                        ['Curiosity Hook', activeDossier.contentAngles.curiosityHook],
                        ['Storytelling', activeDossier.contentAngles.storytelling],
                        ['Demonstrasi', activeDossier.contentAngles.demonstration],
                        ['Pengetahuan Sehari-hari', activeDossier.contentAngles.everydayKnowledge],
                        ['Soft-Selling', activeDossier.contentAngles.softSelling],
                      ].map(([lbl, txt]) => (
                        <div key={lbl} className="rounded-lg border border-[#ece3d2] bg-white p-2.5">
                          <div className="text-[11px] font-bold text-[#3b332b]">{lbl}</div>
                          <p className="mt-0.5 text-[11px] text-[#5c5146]">{txt}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <div className="font-semibold text-[#3b332b]">13. Format Konten Disarankan</div>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-[#4f453b]">
                        {activeDossier.recommendedFormats.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold text-[#3b332b]">14. Contoh Hook Konten</div>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-[#4f453b]">
                        {activeDossier.contentHooks.map((h, i) => (
                          <li key={i}>{h.statement}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                {/* Sections 15-17: Pros, Cons, Risks */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#b9d6c1] bg-[#f4faf6] p-3">
                    <div className="font-bold text-[#255b38]">15. Kelebihan (Pros)</div>
                    <ul className="mt-1.5 space-y-1 text-[11px] text-[#2f4f3a]">
                      {activeDossier.pros.map((p, i) => (
                        <li key={i} className="flex items-start justify-between gap-1">
                          <span>• {p.statement}</span>
                          <ProvenanceBadge provenance={p.provenance} />
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-[#e6c299] bg-[#fdf8ef] p-3">
                    <div className="font-bold text-[#874813]">16. Kekurangan (Cons)</div>
                    <ul className="mt-1.5 space-y-1 text-[11px] text-[#6c4217]">
                      {activeDossier.cons.map((c, i) => (
                        <li key={i} className="flex items-start justify-between gap-1">
                          <span>• {c.statement}</span>
                          <ProvenanceBadge provenance={c.provenance} />
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-[#e8bdb0] bg-[#fdf5f3] p-3">
                    <div className="font-bold text-[#8d3826]">17. Risiko &amp; Mitigasi</div>
                    <ul className="mt-1.5 space-y-1.5 text-[11px] text-[#6d2d20]">
                      {activeDossier.risks.map((r, i) => (
                        <li key={i}>
                          <div>
                            <strong>[{r.severity}]</strong> {r.risk}
                          </div>
                          <div className="text-[#5c5146]">Mitigasi: {r.mitigation}</div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Sections 18-22: Score Breakdown, Completeness, Confidence, Conclusion */}
                <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#3b332b]">
                      18–21. Rincian Skor ({activeDossier.totalScore}/100), Kelengkapan ({activeDossier.dataCompleteness}%) &amp; Confidence ({activeDossier.confidenceLevel})
                    </span>
                    <span className="text-[11px] text-[#6e6357]">
                      Mode: {activeDossier.analysisMode === 'ai_assisted' ? 'AI-Assisted + Provenance Guard' : 'Deterministik Lokal'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeDossier.scoreBreakdown.map((b) => (
                      <div key={b.key} className="rounded-lg border border-[#ece3d2] bg-white p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#3b332b]">
                            {b.label} ({b.weightPercent}%)
                          </span>
                          <div className="flex items-center gap-1.5">
                            <ProvenanceBadge provenance={b.provenance} />
                            <span className="font-bold text-[#3b332b] tabular-nums">
                              {b.weightedScore.toFixed(1)}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1 text-[11px] text-[#5c5146]">{b.reason}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] italic text-[#6e6357]">
                    {activeCandidate.scoreResult.heuristicDisclaimer}
                  </p>
                  <div className="rounded-lg border border-[#b9d6c1] bg-[#eef7f0] p-3">
                    <div className="font-bold text-[#255b38]">22. Kesimpulan &amp; Rekomendasi</div>
                    <p className="mt-1 text-[#255b38]">{activeDossier.conclusionAndRecommendation}</p>
                  </div>
                </div>

                {/* Traceable Sources */}
                <div className="rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3">
                  <div className="font-bold text-[#3b332b]">Riwayat Sumber Data &amp; Timestamp</div>
                  <div className="mt-1.5 space-y-1 text-[11px] text-[#5c5146]">
                    {productSources.map((src) => (
                      <div key={src.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>{src.sourceName}</strong> ({src.fieldsProvided.join(', ')})
                        </span>
                        <div className="flex items-center gap-2">
                          <ProvenanceBadge provenance={src.provenance} />
                          <span>{formatTimestampId(src.retrievedAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
