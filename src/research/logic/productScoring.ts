import { OrganizationState } from '../../organization/types';
import {
  ConfidenceLevel,
  CriterionScoreBreakdown,
  DataProvenance,
  ProductCandidate,
  ProductScoreResult,
  ScoringConfigRecord,
  ScoringWeights,
} from '../types';

export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  trendGrowth: 25,
  commissionPotential: 20,
  demandSignal: 20,
  competition: 15,
  ratingReviews: 10,
  contentPotential: 10,
};

export const SCORING_HEURISTIC_DISCLAIMER =
  'Skor merupakan evaluasi heuristik berbobot berdasarkan data yang tersedia (bukan jaminan performa pasar). Metrik tanpa data diberi nilai 0 dan menurunkan tingkat kelengkapan serta kepercayaan.';

export function validateScoringWeights(weights: ScoringWeights): {
  valid: boolean;
  sum: number;
  error?: string;
} {
  const keys: (keyof ScoringWeights)[] = [
    'trendGrowth',
    'commissionPotential',
    'demandSignal',
    'competition',
    'ratingReviews',
    'contentPotential',
  ];
  let sum = 0;
  for (const key of keys) {
    const val = weights[key];
    if (typeof val !== 'number' || Number.isNaN(val) || val < 0 || val > 100) {
      return { valid: false, sum: 0, error: `Bobot "${key}" harus bernilai antara 0 sampai 100.` };
    }
    sum += val;
  }
  const rounded = Math.round(sum * 100) / 100;
  if (Math.abs(rounded - 100) > 0.01) {
    return {
      valid: false,
      sum: rounded,
      error: `Total seluruh bobot scoring harus tepat 100% (saat ini ${rounded}%).`,
    };
  }
  return { valid: true, sum: rounded };
}

export function getActiveScoringConfig(configs: ScoringConfigRecord[]): ScoringConfigRecord {
  if (configs.length === 0) {
    return {
      id: 'score_cfg_v1',
      version: 1,
      weights: { ...DEFAULT_SCORING_WEIGHTS },
      updatedBy: 'owner_primary',
      updatedAt: Date.now(),
      note: 'Bobot standar Phase 3.4 (Trend 25%, Komisi 20%, Permintaan 20%, Kompetisi 15%, Rating & Ulasan 10%, Potensi Konten 10%).',
    };
  }
  return [...configs].sort((a, b) => b.version - a.version)[0];
}

export function updateScoringConfigOwnerOnly(
  configs: ScoringConfigRecord[],
  org: OrganizationState,
  actorId: string,
  newWeights: ScoringWeights,
  note: string,
): { ok: boolean; configs: ScoringConfigRecord[]; active?: ScoringConfigRecord; error?: string } {
  if (actorId !== org.owner.id) {
    return {
      ok: false,
      configs,
      error: `Akses ditolak: Hanya Owner (${org.owner.name}) yang dapat mengubah bobot scoring produk.`,
    };
  }
  const check = validateScoringWeights(newWeights);
  if (!check.valid) {
    return { ok: false, configs, error: check.error };
  }

  const current = getActiveScoringConfig(configs);
  const now = Date.now();
  const nextConfig: ScoringConfigRecord = {
    id: `score_cfg_v${current.version + 1}_${now.toString(36)}`,
    version: current.version + 1,
    weights: {
      trendGrowth: Number(newWeights.trendGrowth),
      commissionPotential: Number(newWeights.commissionPotential),
      demandSignal: Number(newWeights.demandSignal),
      competition: Number(newWeights.competition),
      ratingReviews: Number(newWeights.ratingReviews),
      contentPotential: Number(newWeights.contentPotential),
    },
    updatedBy: actorId,
    updatedAt: now,
    note: note.trim() || `Pembaruan bobot scoring v${current.version + 1} oleh Owner.`,
  };

  return {
    ok: true,
    configs: [nextConfig, ...configs],
    active: nextConfig,
  };
}

function clamp100(val: number): number {
  return Math.max(0, Math.min(100, Math.round(val)));
}

function scoreFieldPresent<T>(field: { value: T | null; provenance: DataProvenance }): boolean {
  if (field.value === null || field.value === undefined) return false;
  if (field.provenance === 'unknown') return false;
  if (typeof field.value === 'string') return field.value.trim().length > 0;
  if (Array.isArray(field.value)) return field.value.length > 0;
  return true;
}

function provenanceTrustFactor(prov: DataProvenance): number {
  switch (prov) {
    case 'verified_fact':
      return 1.0;
    case 'public_source':
      return 0.85;
    case 'user_provided':
      return 0.78;
    case 'ai_inference':
      return 0.35;
    case 'unknown':
    default:
      return 0;
  }
}

export function calculateDataCompleteness(candidate: ProductCandidate): number {
  const checks = [
    Boolean(candidate.name.trim()),
    Boolean(candidate.category.trim() && candidate.category !== 'Tidak tersedia'),
    Boolean(candidate.productUrl.trim()),
    scoreFieldPresent(candidate.priceIdr) || scoreFieldPresent(candidate.priceRangeLabel),
    scoreFieldPresent(candidate.sellerName),
    scoreFieldPresent(candidate.salesVolumeMonthly),
    scoreFieldPresent(candidate.commissionRatePercent) || scoreFieldPresent(candidate.estimatedCommissionIdr),
    scoreFieldPresent(candidate.rating),
    scoreFieldPresent(candidate.reviewCount),
    scoreFieldPresent(candidate.trendSignalScore),
    scoreFieldPresent(candidate.competitorCount),
  ];
  const present = checks.filter(Boolean).length;
  return Math.round((present / checks.length) * 100);
}

/**
 * Deterministic scoring engine:
 * - Missing data criteria receive rawScore = 0 (never inflated or assumed to 100).
 * - Calculates completeness (0..100%) and confidenceScore/confidenceLevel transparently.
 */
export function scoreProductCandidate(
  candidate: ProductCandidate,
  config: ScoringConfigRecord,
  options?: { contentAngleScoreOverride?: number; now?: number },
): ProductScoreResult {
  const now = options?.now ?? Date.now();
  const w = config.weights;

  // 1. Trend Growth (25%)
  const hasTrend =
    scoreFieldPresent(candidate.trendSignalScore) &&
    typeof candidate.trendSignalScore.value === 'number';
  const trendRaw = hasTrend ? clamp100(candidate.trendSignalScore.value!) : 0;
  const trendReason = hasTrend
    ? `Sinyal tren tercatat ${trendRaw}/100 (${candidate.trendSignalScore.sourceLabel}).`
    : 'Data tren tidak tersedia — diberi skor 0 agar tidak mengarang pertumbuhan.';

  // 2. Commission Potential (20%)
  const hasRate =
    scoreFieldPresent(candidate.commissionRatePercent) &&
    typeof candidate.commissionRatePercent.value === 'number';
  const hasCommIdr =
    scoreFieldPresent(candidate.estimatedCommissionIdr) &&
    typeof candidate.estimatedCommissionIdr.value === 'number';
  const hasCommission = hasRate || hasCommIdr;
  let commRaw = 0;
  if (hasRate) {
    const rate = candidate.commissionRatePercent.value!;
    // Typical Shopee Affiliate commission ranges 1%..15%+
    const rateComponent = Math.min(80, (rate / 12) * 80);
    const bonusIdr = hasCommIdr ? Math.min(20, (candidate.estimatedCommissionIdr.value! / 15_000) * 20) : 10;
    commRaw = clamp100(rateComponent + bonusIdr);
  } else if (hasCommIdr) {
    commRaw = clamp100((candidate.estimatedCommissionIdr.value! / 20_000) * 100);
  }
  const commProv: DataProvenance = hasRate
    ? candidate.commissionRatePercent.provenance
    : hasCommIdr
      ? candidate.estimatedCommissionIdr.provenance
      : 'unknown';
  const commReason = hasCommission
    ? `Komisi ${hasRate ? `${candidate.commissionRatePercent.value}%` : 'Belum diverifikasi'}${hasCommIdr ? ` (~Rp${candidate.estimatedCommissionIdr.value!.toLocaleString('id-ID')})` : ''}.`
    : 'Komisi affiliate tidak tersedia — diberi skor 0.';

  // 3. Demand Signal (20%)
  const hasSales =
    scoreFieldPresent(candidate.salesVolumeMonthly) &&
    typeof candidate.salesVolumeMonthly.value === 'number';
  let demandRaw = 0;
  if (hasSales) {
    const sales = Math.max(0, candidate.salesVolumeMonthly.value!);
    if (sales >= 5000) demandRaw = 95;
    else if (sales >= 2000) demandRaw = 85;
    else if (sales >= 500) demandRaw = 72;
    else if (sales >= 100) demandRaw = 56;
    else if (sales >= 20) demandRaw = 38;
    else if (sales > 0) demandRaw = 20;
    else demandRaw = 5;
  }
  const demandReason = hasSales
    ? `Volume penjualan/permintaan tercatat ${candidate.salesVolumeMonthly.value!.toLocaleString('id-ID')}/bulan.`
    : 'Data volume penjualan tidak tersedia — diberi skor 0.';

  // 4. Competition (15%) — lower competition yields higher score
  const hasComp =
    scoreFieldPresent(candidate.competitorCount) &&
    typeof candidate.competitorCount.value === 'number';
  let compRaw = 0;
  if (hasComp) {
    const comp = Math.max(0, candidate.competitorCount.value!);
    if (comp <= 10) compRaw = 90;
    else if (comp <= 30) compRaw = 75;
    else if (comp <= 80) compRaw = 55;
    else if (comp <= 200) compRaw = 38;
    else compRaw = 22;
  }
  const compReason = hasComp
    ? `Jumlah kompetitor teridentifikasi: ${candidate.competitorCount.value} listing sejenis.`
    : 'Data jumlah kompetitor tidak tersedia — diberi skor 0.';

  // 5. Rating & Reviews (10%)
  const hasRating =
    scoreFieldPresent(candidate.rating) && typeof candidate.rating.value === 'number';
  const hasReviews =
    scoreFieldPresent(candidate.reviewCount) && typeof candidate.reviewCount.value === 'number';
  const hasRatingReviews = hasRating || hasReviews;
  let rrRaw = 0;
  if (hasRating && hasReviews) {
    const rScore = Math.max(0, Math.min(70, ((candidate.rating.value! - 3.5) / 1.5) * 70));
    const vScore = Math.min(30, (Math.log10(Math.max(1, candidate.reviewCount.value!) + 1) / 3.5) * 30);
    rrRaw = clamp100(rScore + vScore);
  } else if (hasRating) {
    rrRaw = clamp100(((candidate.rating.value! - 3.5) / 1.5) * 70);
  } else if (hasReviews) {
    rrRaw = clamp100((Math.log10(Math.max(1, candidate.reviewCount.value!) + 1) / 3.5) * 55);
  }
  const rrProv: DataProvenance = hasRating
    ? candidate.rating.provenance
    : hasReviews
      ? candidate.reviewCount.provenance
      : 'unknown';
  const rrReason = hasRatingReviews
    ? `Rating ${hasRating ? candidate.rating.value : 'N/A'} | Ulasan ${hasReviews ? candidate.reviewCount.value!.toLocaleString('id-ID') : 'N/A'}.`
    : 'Rating dan jumlah ulasan tidak tersedia — diberi skor 0.';

  // 6. Content Potential (10%) — derived transparently from clear title/category/problem clarity (or explicit override)
  const hasBasicContentContext =
    Boolean(candidate.name.trim()) &&
    Boolean(candidate.category.trim()) &&
    candidate.category !== 'Tidak tersedia';
  const hasVisualOrNotes =
    hasBasicContentContext &&
    (candidate.rawNotes.trim().length >= 15 ||
      scoreFieldPresent(candidate.priceRangeLabel) ||
      scoreFieldPresent(candidate.priceIdr) ||
      scoreFieldPresent(candidate.variations));
  const contentRaw =
    typeof options?.contentAngleScoreOverride === 'number'
      ? clamp100(options.contentAngleScoreOverride)
      : hasVisualOrNotes
        ? 72
        : hasBasicContentContext
          ? 45
          : 0;
  const contentProv: DataProvenance = hasBasicContentContext ? 'ai_inference' : 'unknown';
  const contentReason = hasBasicContentContext
    ? 'Evaluasi potensi sudut edukasi/demonstrasi konten berdasarkan kategori & deskripsi produk (AI Inference/Heuristik).'
    : 'Informasi produk belum cukup untuk menilai potensi konten — diberi skor 0.';

  const breakdown: CriterionScoreBreakdown[] = [
    {
      key: 'trendGrowth',
      label: 'Trend Growth',
      weightPercent: w.trendGrowth,
      hasData: hasTrend,
      rawScore: trendRaw,
      weightedScore: Number(((trendRaw * w.trendGrowth) / 100).toFixed(2)),
      provenance: hasTrend ? candidate.trendSignalScore.provenance : 'unknown',
      reason: trendReason,
    },
    {
      key: 'commissionPotential',
      label: 'Commission Potential',
      weightPercent: w.commissionPotential,
      hasData: hasCommission,
      rawScore: commRaw,
      weightedScore: Number(((commRaw * w.commissionPotential) / 100).toFixed(2)),
      provenance: commProv,
      reason: commReason,
    },
    {
      key: 'demandSignal',
      label: 'Demand Signal',
      weightPercent: w.demandSignal,
      hasData: hasSales,
      rawScore: demandRaw,
      weightedScore: Number(((demandRaw * w.demandSignal) / 100).toFixed(2)),
      provenance: hasSales ? candidate.salesVolumeMonthly.provenance : 'unknown',
      reason: demandReason,
    },
    {
      key: 'competition',
      label: 'Competition',
      weightPercent: w.competition,
      hasData: hasComp,
      rawScore: compRaw,
      weightedScore: Number(((compRaw * w.competition) / 100).toFixed(2)),
      provenance: hasComp ? candidate.competitorCount.provenance : 'unknown',
      reason: compReason,
    },
    {
      key: 'ratingReviews',
      label: 'Rating & Reviews',
      weightPercent: w.ratingReviews,
      hasData: hasRatingReviews,
      rawScore: rrRaw,
      weightedScore: Number(((rrRaw * w.ratingReviews) / 100).toFixed(2)),
      provenance: rrProv,
      reason: rrReason,
    },
    {
      key: 'contentPotential',
      label: 'Content Potential',
      weightPercent: w.contentPotential,
      hasData: hasBasicContentContext,
      rawScore: contentRaw,
      weightedScore: Number(((contentRaw * w.contentPotential) / 100).toFixed(2)),
      provenance: contentProv,
      reason: contentReason,
    },
  ];

  const totalScore = Number(
    breakdown.reduce((acc, item) => acc + item.weightedScore, 0).toFixed(1),
  );
  const dataCompleteness = calculateDataCompleteness(candidate);

  // Confidence considers both completeness and provenance reliability of scored criteria
  const weightedTrust = breakdown.reduce((acc, item) => {
    const factor = item.hasData ? provenanceTrustFactor(item.provenance) : 0;
    return acc + factor * (item.weightPercent / 100);
  }, 0);
  const confidenceScore = clamp100(dataCompleteness * 0.55 + weightedTrust * 100 * 0.45);
  const confidenceLevel: ConfidenceLevel =
    confidenceScore >= 75 && dataCompleteness >= 70
      ? 'High'
      : confidenceScore >= 45 && dataCompleteness >= 40
        ? 'Medium'
        : 'Low';

  const missingCriteria = breakdown.filter((b) => !b.hasData).map((b) => b.label);
  const strongCriteria = breakdown
    .filter((b) => b.hasData && b.rawScore >= 65)
    .map((b) => `${b.label} (${b.rawScore})`);

  let recommendationReason = '';
  if (missingCriteria.length >= 4) {
    recommendationReason = `Skor terbatas (${totalScore}/100) karena ${missingCriteria.length} kriteria utama belum memiliki data (${missingCriteria.join(', ')}). Lengkapi dari Shopee Affiliate Dashboard sebelum rekomendasi.`;
  } else if (totalScore >= 68 && confidenceLevel !== 'Low') {
    recommendationReason = `Kandidat kuat (${totalScore}/100, kelengkapan ${dataCompleteness}%): unggul pada ${strongCriteria.join(', ') || 'keseimbangan metrik'}.`;
  } else if (totalScore >= 45) {
    recommendationReason = `Potensi menengah (${totalScore}/100, confidence ${confidenceLevel})${missingCriteria.length ? `; kekurangan data pada ${missingCriteria.join(', ')}` : ''}.`;
  } else {
    recommendationReason = `Skor masih rendah (${totalScore}/100, kelengkapan ${dataCompleteness}%). Belum memadai untuk direkomendasikan tanpa verifikasi data tambahan.`;
  }

  return {
    totalScore,
    dataCompleteness,
    confidenceScore,
    confidenceLevel,
    breakdown,
    recommendationReason,
    heuristicDisclaimer: SCORING_HEURISTIC_DISCLAIMER,
    scoredAt: now,
    scoringConfigVersion: config.version,
  };
}
