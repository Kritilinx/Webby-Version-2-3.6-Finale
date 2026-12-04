import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Globe,
  Link2,
  Plus,
  Search,
} from 'lucide-react';
import {
  AddProductCandidateInput,
  inspectPublicShopeeUrl,
  parseShopeeUrl,
} from '../../research/logic/productDiscovery';
import { DiscoveryInputMethod, ProductCandidate, ProductSourceRecord } from '../../research/types';
import {
  ConfidenceBadge,
  formatTimestampId,
  formatTrackedValue,
  ProductStatusBadge,
} from './ResearchBadgeHelpers';

interface ProductDiscoveryViewProps {
  candidates: ProductCandidate[];
  sources: ProductSourceRecord[];
  activeActorId: string;
  activeSessionId: string | null;
  onAddCandidate: (input: AddProductCandidateInput) => { ok: boolean; error?: string };
  onImportCsv: (csvText: string) => {
    importedCount: number;
    skippedDuplicateCount: number;
    errors: string[];
  };
  onOpenDossier: (productId: string) => void;
}

const SAMPLE_CSV = `Nama Produk,Link Produk,Kategori,Harga,Penjualan Bulanan,Komisi %,Estimasi Komisi Rp,Rating,Ulasan,Toko,Tipe Toko,Kompetitor,Trend
Set Kotak Bekal Kaca Anti Tumpah 3 Sekat,https://shopee.co.id/Set-Kotak-Bekal-Kaca-Anti-Tumpah-i.44556677.112233445,Perlengkapan Dapur,125000,980,7.5,9375,4.8,610,DapurMinimalis Official,Shopee Mall,42,74
Lamp Meja Belajar LED Fleksibel USB,https://shopee.co.id/Lampu-Meja-Belajar-LED-USB-i.55667788.998877665,Elektronik Rumah,68000,2100,6.0,4080,4.7,1350,LumenHome ID,Star Seller,65,80`;

export const ProductDiscoveryView: React.FC<ProductDiscoveryViewProps> = ({
  candidates,
  sources,
  activeActorId,
  activeSessionId,
  onAddCandidate,
  onImportCsv,
  onOpenDossier,
}) => {
  const [mode, setMode] = useState<'url_manual' | 'csv'>('url_manual');
  const [inputMethod, setInputMethod] = useState<DiscoveryInputMethod>('shopee_url');
  const [productUrl, setProductUrl] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [priceIdr, setPriceIdr] = useState('');
  const [salesMonthly, setSalesMonthly] = useState('');
  const [commissionPct, setCommissionPct] = useState('');
  const [rating, setRating] = useState('');
  const [reviewCount, setReviewCount] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [competitorCount, setCompetitorCount] = useState('');
  const [trendScore, setTrendScore] = useState('');
  const [rawNotes, setRawNotes] = useState('');
  const [publicMetaCheckedAt, setPublicMetaCheckedAt] = useState<number | null>(null);
  const [isCheckingUrl, setIsCheckingUrl] = useState(false);

  const [csvText, setCsvText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleCheckPublicUrl = async () => {
    setFeedback(null);
    const parsed = parseShopeeUrl(productUrl);
    if (!parsed.valid) {
      setFeedback({ ok: false, text: parsed.error ?? 'Format URL Shopee tidak valid.' });
      return;
    }

    setIsCheckingUrl(true);
    try {
      const res = await inspectPublicShopeeUrl(productUrl);
      if (!name.trim() && (res.publicTitle || parsed.slugTitle)) {
        setName(res.publicTitle || parsed.slugTitle || '');
      }
      if (!rawNotes.trim() && res.publicDescription) {
        setRawNotes(res.publicDescription);
      }
      setPublicMetaCheckedAt(res.checkedAt ?? Date.now());
      setInputMethod(res.available ? 'public_source' : 'shopee_url');
      setFeedback({
        ok: res.ok,
        text: `${res.message}${parsed.shopId && parsed.itemId ? ` (ID terdeteksi: ${parsed.shopId}.${parsed.itemId})` : ''}`,
      });
    } finally {
      setIsCheckingUrl(false);
    }
  };

  const toNumOrNull = (val: string): number | null => {
    if (!val.trim()) return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  const handleSubmitProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = onAddCandidate({
      sessionId: activeSessionId,
      inputMethod,
      provenance: inputMethod === 'public_source' ? 'public_source' : 'user_provided',
      productUrl: productUrl.trim() || undefined,
      name: name.trim() || undefined,
      category: category.trim() || undefined,
      priceIdr: toNumOrNull(priceIdr),
      salesVolumeMonthly: toNumOrNull(salesMonthly),
      commissionRatePercent: toNumOrNull(commissionPct),
      estimatedCommissionIdr:
        toNumOrNull(priceIdr) !== null && toNumOrNull(commissionPct) !== null
          ? Math.round((toNumOrNull(priceIdr)! * toNumOrNull(commissionPct)!) / 100)
          : null,
      rating: toNumOrNull(rating),
      reviewCount: toNumOrNull(reviewCount),
      sellerName: sellerName.trim() || null,
      competitorCount: toNumOrNull(competitorCount),
      trendSignalScore: toNumOrNull(trendScore),
      rawNotes,
      createdBy: activeActorId,
      publicMetaCheckedAt,
    });

    if (!res.ok) {
      setFeedback({ ok: false, text: res.error ?? 'Gagal menambahkan kandidat produk.' });
      return;
    }

    setFeedback({
      ok: true,
      text: 'Kandidat produk ditambahkan ke daftar riset dengan sumber dan timestamp tercatat.',
    });
    setProductUrl('');
    setName('');
    setCategory('');
    setPriceIdr('');
    setSalesMonthly('');
    setCommissionPct('');
    setRating('');
    setReviewCount('');
    setSellerName('');
    setCompetitorCount('');
    setTrendScore('');
    setRawNotes('');
    setPublicMetaCheckedAt(null);
  };

  const handleImportCsvSubmit = () => {
    setFeedback(null);
    if (!csvText.trim()) {
      setFeedback({ ok: false, text: 'Tempel data CSV Shopee Affiliate Dashboard terlebih dahulu.' });
      return;
    }
    const res = onImportCsv(csvText);
    setFeedback({
      ok: res.importedCount > 0,
      text: `Impor CSV selesai: ${res.importedCount} kandidat masuk, ${res.skippedDuplicateCount} duplikat dilewati${
        res.errors.length > 0 ? `. Catatan: ${res.errors[0]}` : '.'
      }`,
    });
    if (res.importedCount > 0) setCsvText('');
  };

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const filteredCandidates = candidates.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.productUrl.toLowerCase().includes(q) ||
      c.canonicalKey.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#3b332b]">
              Product Discovery Engine (Hybrid Sah &amp; Tanpa Scraping Ilegal)
            </h3>
            <p className="text-xs text-[#5c5146]">
              Mendukung input Link Shopee, pemeriksaan metadata publik sah, input manual metrik dari Shopee Affiliate Dashboard, dan impor CSV. Data kosong tetap ditandai &quot;Tidak tersedia&quot; (tidak pernah dikarang).
            </p>
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-1">
            <button
              type="button"
              onClick={() => setMode('url_manual')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                mode === 'url_manual' ? 'bg-[#3b332b] text-white' : 'text-[#5c5146] hover:text-[#3b332b]'
              }`}
            >
              Link Shopee &amp; Manual
            </button>
            <button
              type="button"
              onClick={() => setMode('csv')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                mode === 'csv' ? 'bg-[#3b332b] text-white' : 'text-[#5c5146] hover:text-[#3b332b]'
              }`}
            >
              Impor CSV Dashboard
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
              feedback.ok
                ? 'border-[#b9d6c1] bg-[#eef7f0] text-[#255b38]'
                : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
            }`}
          >
            {feedback.ok ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {mode === 'url_manual' ? (
          <form onSubmit={handleSubmitProduct} className="mt-4 space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[260px] flex-1 text-xs">
                <span className="flex items-center gap-1 font-semibold text-[#3b332b]">
                  <Link2 className="h-3.5 w-3.5 text-[#5c8d6d]" />
                  <span>Link Produk Shopee (Deduplikasi Otomatis)</span>
                </span>
                <input
                  type="url"
                  value={productUrl}
                  onChange={(e) => setProductUrl(e.target.value)}
                  placeholder="https://shopee.co.id/Nama-Produk-i.123456.789012"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b]"
                />
              </label>
              <button
                type="button"
                disabled={isCheckingUrl || !productUrl.trim()}
                onClick={() => void handleCheckPublicUrl()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] disabled:opacity-50"
              >
                <Globe className="h-3.5 w-3.5 text-[#5c8d6d]" />
                <span>{isCheckingUrl ? 'Memeriksa…' : 'Cek Metadata Publik'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Nama Produk</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Kosongkan jika ingin ekstrak dari URL"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
                />
              </label>
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Kategori</span>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Opsional (mis. Perlengkapan Rumah)"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
                />
              </label>
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Nama Toko / Penjual</span>
                <input
                  type="text"
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  placeholder="Opsional (User Provided)"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Harga (Rp)</span>
                <input
                  type="number"
                  min={0}
                  value={priceIdr}
                  onChange={(e) => setPriceIdr(e.target.value)}
                  placeholder="Kosong = Unknown"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs tabular-nums"
                />
              </label>
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Komisi (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={commissionPct}
                  onChange={(e) => setCommissionPct(e.target.value)}
                  placeholder="Kosong = Unknown"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs tabular-nums"
                />
              </label>
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Penjualan/Bln</span>
                <input
                  type="number"
                  min={0}
                  value={salesMonthly}
                  onChange={(e) => setSalesMonthly(e.target.value)}
                  placeholder="Unknown"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs tabular-nums"
                />
              </label>
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Rating (0-5)</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step="0.1"
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                  placeholder="Unknown"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs tabular-nums"
                />
              </label>
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Jml Ulasan</span>
                <input
                  type="number"
                  min={0}
                  value={reviewCount}
                  onChange={(e) => setReviewCount(e.target.value)}
                  placeholder="Unknown"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs tabular-nums"
                />
              </label>
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Kompetitor</span>
                <input
                  type="number"
                  min={0}
                  value={competitorCount}
                  onChange={(e) => setCompetitorCount(e.target.value)}
                  placeholder="Unknown"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs tabular-nums"
                />
              </label>
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Tren (0-100)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={trendScore}
                  onChange={(e) => setTrendScore(e.target.value)}
                  placeholder="Unknown"
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs tabular-nums"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-[240px] flex-1 text-xs">
                <span className="font-semibold text-[#3b332b]">Catatan Sumber / Konteks Konsumen</span>
                <input
                  type="text"
                  value={rawNotes}
                  onChange={(e) => setRawNotes(e.target.value)}
                  placeholder="Catatan dari Shopee Affiliate Dashboard atau observasi manual..."
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
                />
              </label>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Simpan Kandidat Produk</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-[#5c8d6d]" />
                <span className="font-semibold text-[#3b332b]">
                  Unggah atau Tempel CSV Ekspor Shopee Affiliate Dashboard
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCsvText(SAMPLE_CSV)}
                  className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1 text-[11px] font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                >
                  Muat Contoh CSV
                </button>
                <label className="cursor-pointer rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1 text-[11px] font-semibold text-[#3b332b] hover:bg-[#f2e8d5]">
                  <span>Pilih File .csv</span>
                  <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="hidden" />
                </label>
              </div>
            </div>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="Nama Produk,Link Produk,Kategori,Harga,Penjualan Bulanan,Komisi %,Rating,Ulasan,Toko..."
              className="w-full rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-3 font-mono text-[11px] text-[#3b332b]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleImportCsvSubmit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Impor Kandidat CSV</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Candidate Repository List */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-[#3b332b]">
            Daftar Kandidat Produk ({filteredCandidates.length})
          </h4>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#8c7d6b]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari produk, kategori, URL..."
              className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] py-1.5 pr-3 pl-8 text-xs text-[#3b332b]"
            />
          </div>
        </div>

        <div className="space-y-2.5">
          {filteredCandidates.map((cand) => {
            const latestSrc = sources.find((s) => s.productId === cand.id);
            return (
              <div
                key={cand.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3.5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#3b332b]">{cand.name}</span>
                    <ProductStatusBadge status={cand.status} />
                    <span className="rounded-md border border-[#dfd4c0] bg-white px-1.5 py-0.5 text-[10px] text-[#6e6357]">
                      {cand.category}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5c5146] tabular-nums">
                    <span>
                      Harga: <strong>{formatTrackedValue(cand.priceRangeLabel)}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Komisi:{' '}
                      <strong>
                        {formatTrackedValue(cand.commissionRatePercent, (v) => `${v}%`)}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      Terjual/Bln:{' '}
                      <strong>
                        {formatTrackedValue(cand.salesVolumeMonthly, (v) => v.toLocaleString('id-ID'))}
                      </strong>
                    </span>
                    <span>·</span>
                    <span>
                      Rating: <strong>{formatTrackedValue(cand.rating, (v) => `${v}/5`)}</strong>
                    </span>
                  </div>
                  <div className="text-[10px] text-[#7c6e5e]">
                    Sumber: {latestSrc?.sourceName ?? 'Input Pengguna'} · Diambil:{' '}
                    {formatTimestampId(latestSrc?.retrievedAt ?? cand.createdAt)} · Key:{' '}
                    <code>{cand.canonicalKey}</code>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="rounded-lg border border-[#dfd4c0] bg-white px-2.5 py-1 text-xs font-bold text-[#3b332b] tabular-nums">
                    Skor {cand.scoreResult.totalScore}
                  </span>
                  <ConfidenceBadge
                    level={cand.scoreResult.confidenceLevel}
                    score={cand.scoreResult.dataCompleteness}
                  />
                  <button
                    type="button"
                    onClick={() => onOpenDossier(cand.id)}
                    className="rounded-lg bg-[#3b332b] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#52473c]"
                  >
                    Detail Dossier
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
