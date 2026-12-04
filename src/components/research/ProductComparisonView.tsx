import React, { useMemo, useState } from 'react';
import { Scale } from 'lucide-react';
import { ProductCandidate, ProductResearchDossier } from '../../research/types';
import {
  ConfidenceBadge,
  formatTrackedValue,
  ProductStatusBadge,
  ProvenanceBadge,
} from './ResearchBadgeHelpers';

interface ProductComparisonViewProps {
  candidates: ProductCandidate[];
  dossiers: ProductResearchDossier[];
  onOpenDossier: (productId: string) => void;
}

export const ProductComparisonView: React.FC<ProductComparisonViewProps> = ({
  candidates,
  dossiers,
  onOpenDossier,
}) => {
  const sorted = useMemo(
    () => [...candidates].sort((a, b) => b.scoreResult.totalScore - a.scoreResult.totalScore),
    [candidates],
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    sorted.slice(0, 3).map((c) => c.id),
  );

  const toggleCandidate = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const compared = useMemo(
    () => sorted.filter((c) => selectedIds.includes(c.id)),
    [selectedIds, sorted],
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
        <div className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-[#5c8d6d]" />
          <h3 className="text-sm font-bold text-[#3b332b]">
            Perbandingan Kandidat Produk (Maksimal 4 Produk Berdampingan)
          </h3>
        </div>
        <p className="mt-1 text-xs text-[#5c5146]">
          Bandingkan skor, kelengkapan data, tingkat kepercayaan, komisi, penjualan, kompetitor, kelebihan/kekurangan, dan risiko secara transparan.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {sorted.map((c) => {
            const active = selectedIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggleCandidate(c.id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[#5c8d6d] bg-[#5c8d6d] text-white'
                    : 'border-[#dfd4c0] bg-[#faf4e8] text-[#3b332b] hover:bg-[#f2e8d5]'
                }`}
              >
                {c.name.slice(0, 36)} ({c.scoreResult.totalScore})
              </button>
            );
          })}
        </div>
      </div>

      {compared.length === 0 ? (
        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-6 text-center text-xs text-[#6e6357]">
          Pilih minimal 1 kandidat di atas untuk dibandingkan.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#dfd4c0] bg-[#fffcf5]">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#dfd4c0] bg-[#faf4e8]">
                <th className="w-44 p-3 font-bold text-[#3b332b]">Dimensi Riset</th>
                {compared.map((c) => (
                  <th key={c.id} className="p-3 align-top">
                    <div className="font-bold text-[#3b332b]">{c.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <ProductStatusBadge status={c.status} />
                      <button
                        type="button"
                        onClick={() => onOpenDossier(c.id)}
                        className="text-[11px] font-semibold text-[#5c8d6d] hover:underline"
                      >
                        Dossier →
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ece3d2]">
              <tr>
                <td className="p-3 font-semibold text-[#5c5146]">Total Skor</td>
                {compared.map((c) => (
                  <td key={c.id} className="p-3 font-bold text-[#3b332b] tabular-nums">
                    {c.scoreResult.totalScore} / 100
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-semibold text-[#5c5146]">Kelengkapan Data &amp; Confidence</td>
                {compared.map((c) => (
                  <td key={c.id} className="p-3 space-y-1">
                    <div className="font-semibold text-[#3b332b] tabular-nums">
                      {c.scoreResult.dataCompleteness}% lengkap
                    </div>
                    <ConfidenceBadge level={c.scoreResult.confidenceLevel} score={c.scoreResult.confidenceScore} />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-semibold text-[#5c5146]">Harga</td>
                {compared.map((c) => (
                  <td key={c.id} className="p-3 space-y-1">
                    <div className="font-medium text-[#3b332b]">{formatTrackedValue(c.priceRangeLabel)}</div>
                    <ProvenanceBadge provenance={c.priceRangeLabel.provenance} />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-semibold text-[#5c5146]">Komisi Affiliate</td>
                {compared.map((c) => (
                  <td key={c.id} className="p-3 space-y-1">
                    <div className="font-medium text-[#3b332b] tabular-nums">
                      {formatTrackedValue(c.commissionRatePercent, (v) => `${v}%`)}{' '}
                      {c.estimatedCommissionIdr.value ? `(~Rp${c.estimatedCommissionIdr.value.toLocaleString('id-ID')})` : ''}
                    </div>
                    <ProvenanceBadge provenance={c.commissionRatePercent.provenance} />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-semibold text-[#5c5146]">Penjualan Bulanan</td>
                {compared.map((c) => (
                  <td key={c.id} className="p-3 space-y-1">
                    <div className="font-medium text-[#3b332b] tabular-nums">
                      {formatTrackedValue(c.salesVolumeMonthly, (v) => `${v.toLocaleString('id-ID')} terjual`)}
                    </div>
                    <ProvenanceBadge provenance={c.salesVolumeMonthly.provenance} />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-semibold text-[#5c5146]">Rating &amp; Ulasan</td>
                {compared.map((c) => (
                  <td key={c.id} className="p-3 space-y-1 tabular-nums">
                    <div>
                      {formatTrackedValue(c.rating, (v) => `${v}/5`)} ·{' '}
                      {formatTrackedValue(c.reviewCount, (v) => `${v.toLocaleString('id-ID')} ulasan`)}
                    </div>
                    <ProvenanceBadge provenance={c.rating.provenance} />
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-semibold text-[#5c5146]">Kompetitor &amp; Penjual</td>
                {compared.map((c) => (
                  <td key={c.id} className="p-3 space-y-1">
                    <div>Kompetitor: {formatTrackedValue(c.competitorCount, (v) => `${v} listing`)}</div>
                    <div className="text-[11px] text-[#6e6357]">Penjual: {formatTrackedValue(c.sellerName)}</div>
                  </td>
                ))}
              </tr>
              <tr>
                <td className="p-3 font-semibold text-[#5c5146]">Kelebihan &amp; Risiko (Dossier)</td>
                {compared.map((c) => {
                  const dos = dossiers.find((d) => d.productId === c.id);
                  return (
                    <td key={c.id} className="p-3 align-top text-[11px] text-[#4f453b]">
                      {dos ? (
                        <div className="space-y-1">
                          <div>
                            <strong>Pro:</strong> {dos.pros[0]?.statement ?? 'Belum ada'}
                          </div>
                          <div>
                            <strong>Kontra:</strong> {dos.cons[0]?.statement ?? 'Belum ada'}
                          </div>
                          <div>
                            <strong>Risiko Utama:</strong> {dos.risks[0]?.risk ?? 'Belum ada'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[#8c7d6b]">Dossier belum disusun. Jalankan analisis di Queue.</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
