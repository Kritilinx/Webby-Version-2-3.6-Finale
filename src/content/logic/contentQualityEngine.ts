import { OrganizationState } from '../../organization/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import {
  ContentBrief,
  ContentDraft,
  ContentQualityReview,
  ContentSimilarityPair,
  ContentSimilarityReport,
  QualityCriterionKey,
  QualityCriterionScore,
  QualityReviewDecision,
} from '../types';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const HARD_SELL_PATTERNS = [
  /beli sekarang/i,
  /checkout sekarang/i,
  /sebelum kehabisan/i,
  /promo terakhir/i,
  /diskon gila/i,
  /wajib punya/i,
  /klik keranjang sekarang/i,
];

const UNVERIFIED_CLAIM_PATTERNS = [
  /100%\s*(ampuh|terbukti|berhasil|pasti)/i,
  /terbukti klinis/i,
  /dijamin sembuh/i,
  /riset membuktikan \d+%/i,
  /survei menyebut \d+%/i,
];

const CRITERION_LABELS: Record<QualityCriterionKey, { label: string; weightPercent: number }> = {
  product_accuracy: { label: 'Product Accuracy', weightPercent: 12 },
  factual_accuracy: { label: 'Factual Accuracy', weightPercent: 12 },
  source_quality: { label: 'Source Quality', weightPercent: 8 },
  hook_strength: { label: 'Hook Strength', weightPercent: 12 },
  editorial_aff_1_compliance: { label: 'Editorial aff_1 Compliance', weightPercent: 14 },
  thread_flow: { label: 'Thread Flow', weightPercent: 10 },
  storytelling_quality: { label: 'Storytelling Quality', weightPercent: 10 },
  natural_product_integration: { label: 'Natural Product Integration', weightPercent: 10 },
  engagement_potential: { label: 'Engagement Potential', weightPercent: 6 },
  originality: { label: 'Originality', weightPercent: 6 },
};

function tokenizeWords(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f\s]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3);
  return new Set(cleaned);
}

function jaccardPercent(a: string, b: string): number {
  const setA = tokenizeWords(a);
  const setB = tokenizeWords(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const word of setA) {
    if (setB.has(word)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? Math.round((intersection / union) * 100) : 0;
}

export interface ReviewContentDraftParams {
  draft: ContentDraft;
  brief: ContentBrief;
  reviewerActorId: string;
  orgState: OrganizationState;
  otherDrafts?: ContentDraft[];
  manualDecisionOverride?: QualityReviewDecision;
  manualNotes?: string;
}

/**
 * Evaluates a Writer draft against the ContentBrief across all 10 required quality categories (0-100),
 * checks editorial aff_1 rules, flags any risky/unverified claims, and records a formal review decision.
 */
export function reviewContentDraft(params: ReviewContentDraftParams): ContentQualityReview {
  const {
    draft,
    brief,
    reviewerActorId,
    orgState,
    otherDrafts = [],
    manualDecisionOverride,
    manualNotes,
  } = params;
  const actor = resolveActorIdentity(orgState, reviewerActorId);
  const raw = draft.rawText;
  const posts = draft.threadPosts;
  const firstPost = posts[0]?.text ?? draft.hookLine;
  const lastPost = posts[posts.length - 1]?.text ?? '';

  const mentionsProduct = raw.toLowerCase().includes(brief.productName.toLowerCase().slice(0, 12));
  const hasHardSell = HARD_SELL_PATTERNS.some((rx) => rx.test(raw));
  const hasUnverifiedClaims = UNVERIFIED_CLAIM_PATTERNS.some((rx) => rx.test(raw));
  const postCountValid = posts.length >= 5 && posts.length <= 7;
  const hasQuestionOrDiscussionCta =
    lastPost.includes('?') || /komentar|sharing|cerita|pendapat|menurutmu|yuk/i.test(lastPost);
  const hasHookQuestionOrCuriosity =
    firstPost.includes('?') || /pernah|kesalahan|kenapa|tahukah|fakta|bayangkan/i.test(firstPost);

  // Check whether product is introduced organically after post 3 instead of hard-pitched in post 1
  const firstProductPostIndex = posts.findIndex((p) =>
    p.text.toLowerCase().includes(brief.productName.toLowerCase().slice(0, 12)),
  );
  const organicPlacement = firstProductPostIndex >= 3;

  // Check originality against peer drafts if present
  let maxPeerSim = 0;
  for (const peer of otherDrafts) {
    if (peer.id === draft.id || peer.threadPosts.length === 0) continue;
    const sim = jaccardPercent(raw, peer.rawText);
    if (sim > maxPeerSim) maxPeerSim = sim;
  }

  const claimsToVerify: string[] = [];
  if (hasUnverifiedClaims) {
    claimsToVerify.push('Terdeteksi klaim absolut/statistik tinggi yang tidak ada pada brief terverifikasi.');
  }
  if (draft.verifiedFactsUsed.length === 0) {
    claimsToVerify.push('Draft belum melampirkan daftar fakta terverifikasi yang dikutip.');
  }
  if (!mentionsProduct) {
    claimsToVerify.push(`Nama produk "${brief.productName}" tidak muncul eksplisit pada rangkaian post.`);
  }

  // Score each of 10 categories (0-100)
  const rawScores: Record<QualityCriterionKey, { score: number; notes: string }> = {
    product_accuracy: {
      score: mentionsProduct ? (brief.unknownProductFields.length > 0 && draft.unknownItemsNoted.length === 0 ? 74 : 90) : 45,
      notes: mentionsProduct
        ? `Menyebut "${brief.productName}" konsisten dengan kategori ${brief.category}.`
        : `Nama produk "${brief.productName}" tidak tercantum jelas.`,
    },
    factual_accuracy: {
      score: hasUnverifiedClaims ? 42 : draft.verifiedFactsUsed.length > 0 ? 89 : 72,
      notes: hasUnverifiedClaims
        ? 'Mengandung klaim absolut/angka yang tidak terverifikasi di brief.'
        : 'Tidak ditemukan fabrikasi statistik atau testimoni palsu.',
    },
    source_quality: {
      score:
        brief.verifiedReferences.length > 0 && draft.verifiedFactsUsed.length > 0
          ? 86
          : 64,
      notes: `Mengacu pada ${brief.verifiedReferences.length} referensi terverifikasi dari brief.`,
    },
    hook_strength: {
      score: hasHookQuestionOrCuriosity && firstPost.length >= 45 ? 88 : firstPost.length >= 30 ? 74 : 52,
      notes: hasHookQuestionOrCuriosity
        ? 'Pembuka memancing rasa ingin tahu tanpa clickbait berlebihan.'
        : 'Hook pembuka masih datar dan perlu dipertajam.',
    },
    editorial_aff_1_compliance: {
      score:
        (postCountValid ? 35 : 10) +
        (!hasHardSell ? 35 : 5) +
        (hasQuestionOrDiscussionCta ? 30 : 12),
      notes: `${posts.length} post Threads${hasHardSell ? ' (terdeteksi nada hard selling)' : ' (soft & edukatif aff_1)'}.`,
    },
    thread_flow: {
      score: postCountValid && posts.every((p) => p.text.length >= 40) ? 87 : 62,
      notes: `Alur mengikuti struktur ${draft.narrativeStructureLabel || 'persona'}.`,
    },
    storytelling_quality: {
      score: draft.wordCount >= 110 && draft.wordCount <= 420 ? 86 : 70,
      notes: `Total ${draft.wordCount} kata dengan gaya bahasa Indonesia yang komunikatif.`,
    },
    natural_product_integration: {
      score: !mentionsProduct ? 48 : organicPlacement && !hasHardSell ? 90 : 64,
      notes: organicPlacement
        ? `Produk diperkenalkan secara organik pada post #${firstProductPostIndex + 1} setelah wawasan utama.`
        : 'Penyebutan produk terlalu awal atau terasa mendadak.',
    },
    engagement_potential: {
      score: hasQuestionOrDiscussionCta ? 87 : 60,
      notes: hasQuestionOrDiscussionCta
        ? 'Penutup mengundang diskusi alami pembaca.'
        : 'Ajakan diskusi penutup belum cukup memancing balasan.',
    },
    originality: {
      score: Math.max(40, 94 - Math.round(maxPeerSim * 0.65)),
      notes:
        otherDrafts.length > 0
          ? `Kemiripan maksimum terhadap draf lain ${maxPeerSim}%.`
          : 'Sudut pandang konsisten dengan persona unik penulis.',
    },
  };

  const criteriaScores: QualityCriterionScore[] = (
    Object.keys(CRITERION_LABELS) as QualityCriterionKey[]
  ).map((key) => ({
    key,
    label: CRITERION_LABELS[key].label,
    score: Math.max(0, Math.min(100, Math.round(rawScores[key].score))),
    weightPercent: CRITERION_LABELS[key].weightPercent,
    notes: rawScores[key].notes,
  }));

  const overallScore = Math.round(
    criteriaScores.reduce((acc, c) => acc + (c.score * c.weightPercent) / 100, 0),
  );

  const recommendedRevisionTargets = criteriaScores
    .filter((c) => c.score < 72)
    .map((c) => c.key);

  const aff1Compliant =
    postCountValid && !hasHardSell && !hasUnverifiedClaims && hasQuestionOrDiscussionCta;

  const computedDecision: QualityReviewDecision =
    hasUnverifiedClaims || overallScore < 55
      ? 'Rejected'
      : !aff1Compliant || recommendedRevisionTargets.length > 0 || overallScore < 75
        ? 'Revision Required'
        : 'Pass';

  const decision = manualDecisionOverride ?? computedDecision;

  const strengths = criteriaScores
    .filter((c) => c.score >= 82)
    .map((c) => `${c.label} (${c.score}/100): ${c.notes}`);

  const weaknesses = criteriaScores
    .filter((c) => c.score < 75)
    .map((c) => `${c.label} (${c.score}/100): ${c.notes}`);

  const editorialComplianceNotes = [
    `Format Threads: ${posts.length} postingan (${postCountValid ? 'memenuhi 5–7 post aff_1' : 'di luar rentang 5–7 post'})`,
    hasHardSell
      ? 'Peringatan aff_1: Terdeteksi frasa bernada hard selling/urgensi.'
      : 'Nada edukatif: Bebas hard selling & urgensi palsu.',
    hasQuestionOrDiscussionCta
      ? 'CTA diskusi penutup hadir dengan wajar.'
      : 'Perlu ajakan diskusi terbuka di post penutup.',
  ];

  return {
    id: makeId('cqrev'),
    projectId: draft.projectId,
    draftId: draft.id,
    writerId: draft.writerId,
    draftVersion: draft.version,
    reviewedByActorId: actor?.id ?? reviewerActorId,
    reviewedByName: actor?.name ?? 'Content Manager',
    reviewedAt: Date.now(),
    criteriaScores,
    overallScore,
    decision,
    aff1Compliant,
    editorialComplianceNotes,
    strengths: strengths.length > 0 ? strengths : ['Struktur dasar draf sudah lengkap sesuai brief.'],
    weaknesses,
    claimsToVerify,
    recommendedRevisionTargets,
    managerNotes:
      manualNotes?.trim() ||
      (decision === 'Pass'
        ? `Draf ${draft.writerName} lolos seluruh 10 kategori audit kualitas (${overallScore}/100) dan patuh aff_1.`
        : decision === 'Revision Required'
          ? `Perlu revisi terarah pada: ${recommendedRevisionTargets.join(', ') || 'alur & kepatuhan aff_1'}.`
          : 'Draf ditolak karena tidak memenuhi ambang akurasi/kepatuhan aff_1.'),
  };
}

/**
 * Compares all completed drafts in a project across hook, narrative structure,
 * core argument, and creative approach, returning pairwise similarity metrics and warnings.
 */
export function compareContentDrafts(
  projectId: string,
  drafts: ContentDraft[],
): ContentSimilarityReport {
  const readyDrafts = drafts.filter(
    (d) => d.projectId === projectId && d.status !== 'Failed' && d.threadPosts.length > 0,
  );

  const pairs: ContentSimilarityPair[] = [];
  const warnings: string[] = [];
  let highestOverlapPercent = 0;

  for (let i = 0; i < readyDrafts.length; i++) {
    for (let j = i + 1; j < readyDrafts.length; j++) {
      const a = readyDrafts[i];
      const b = readyDrafts[j];

      const hookSimilarity = jaccardPercent(
        `${a.hookLine} ${a.threadPosts[0]?.text ?? ''}`,
        `${b.hookLine} ${b.threadPosts[0]?.text ?? ''}`,
      );
      const structureSimilarity =
        a.narrativeStructureLabel === b.narrativeStructureLabel
          ? 88
          : Math.min(60, jaccardPercent(a.narrativeStructureLabel, b.narrativeStructureLabel));
      const coreArgumentSimilarity = jaccardPercent(
        `${a.coreArgument} ${a.threadPosts.slice(1, 4).map((p) => p.text).join(' ')}`,
        `${b.coreArgument} ${b.threadPosts.slice(1, 4).map((p) => p.text).join(' ')}`,
      );
      const creativeApproachSimilarity =
        a.personaKey === b.personaKey
          ? 85
          : jaccardPercent(a.creativeApproach, b.creativeApproach);

      const overallSimilarity = Math.round(
        hookSimilarity * 0.3 +
          structureSimilarity * 0.25 +
          coreArgumentSimilarity * 0.25 +
          creativeApproachSimilarity * 0.2,
      );

      if (overallSimilarity > highestOverlapPercent) {
        highestOverlapPercent = overallSimilarity;
      }

      const riskLevel: ContentSimilarityPair['riskLevel'] =
        overallSimilarity >= 60 ? 'High' : overallSimilarity >= 38 ? 'Medium' : 'Low';

      if (riskLevel === 'High') {
        warnings.push(
          `Kemiripan tinggi (${overallSimilarity}%) antara ${a.writerName} dan ${b.writerName}: perlu diferensiasi hook/argumen.`,
        );
      } else if (riskLevel === 'Medium') {
        warnings.push(
          `Kemiripan moderat (${overallSimilarity}%) antara ${a.writerName} dan ${b.writerName}: periksa variasi sudut pandang.`,
        );
      }

      pairs.push({
        draftAId: a.id,
        draftBId: b.id,
        writerAName: a.writerName,
        writerBName: b.writerName,
        hookSimilarity,
        structureSimilarity,
        coreArgumentSimilarity,
        creativeApproachSimilarity,
        overallSimilarity,
        riskLevel,
        notes:
          riskLevel === 'Low'
            ? 'Hook, struktur narasi, argumen inti, dan pendekatan kreatif berbeda dengan sehat.'
            : 'Perlu pengecekan apakah angle dan pembuka cukup unik.',
      });
    }
  }

  const avgSim =
    pairs.length > 0
      ? Math.round(pairs.reduce((acc, p) => acc + p.overallSimilarity, 0) / pairs.length)
      : 0;

  return {
    id: makeId('csim'),
    projectId,
    generatedAt: Date.now(),
    comparedDraftIds: readyDrafts.map((d) => d.id),
    pairs,
    highestOverlapPercent,
    overallDiversityScore: Math.max(0, 100 - avgSim),
    warnings,
    comparisonSummary: readyDrafts.map((d) => ({
      draftId: d.id,
      writerId: d.writerId,
      writerName: d.writerName,
      personaTitle: d.personaTitle,
      hookFocus: d.hookLine,
      narrativeStructure: d.narrativeStructureLabel,
      coreArgument: d.coreArgument,
      creativeApproach: d.creativeApproach,
    })),
  };
}
