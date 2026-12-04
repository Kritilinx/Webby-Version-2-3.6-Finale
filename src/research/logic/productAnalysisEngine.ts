import { buildAiEmployeeSystemPrompt } from '../../ai/logic/employeeRuntime';
import {
  checkQuotaAvailability,
  recordRequestFailure,
  recordRequestSuccess,
} from '../../ai/logic/quotaManager';
import { AiProvider, assertFreeTierModel } from '../../ai/providers/aiProvider';
import { AiExecutionRecord, AiSystemState } from '../../ai/types';
import { OrganizationState } from '../../organization/types';
import {
  DataProvenance,
  DossierCompetitorEntry,
  DossierContentAngles,
  DossierRiskEntry,
  ProductCandidate,
  ProductResearchDossier,
  ProductSourceRecord,
  ProvenancedTextItem,
  ScoringConfigRecord,
} from '../types';
import { scoreProductCandidate } from './productScoring';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function summarizePriceField(c: ProductCandidate) {
  if (c.priceRangeLabel.value && c.priceRangeLabel.provenance !== 'unknown') {
    return c.priceRangeLabel;
  }
  if (typeof c.priceIdr.value === 'number' && c.priceIdr.provenance !== 'unknown') {
    return {
      value: `Rp${c.priceIdr.value.toLocaleString('id-ID')}`,
      provenance: c.priceIdr.provenance,
      sourceLabel: c.priceIdr.sourceLabel,
      retrievedAt: c.priceIdr.retrievedAt,
    };
  }
  return {
    value: 'Tidak tersedia',
    provenance: 'unknown' as DataProvenance,
    sourceLabel: 'Tidak tersedia',
    retrievedAt: null,
  };
}

function defaultDeterministicAngles(c: ProductCandidate): DossierContentAngles {
  const cat = c.category !== 'Tidak tersedia' ? c.category : 'kebutuhan harian';
  return {
    education: `Edukasi fungsi inti ${c.name} untuk membantu kebutuhan ${cat} sehari-hari berdasarkan spesifikasi yang tercatat (AI Inference).`,
    curiosityHook: `Mengapa pengguna kategori ${cat} sering membandingkan efisiensi dan daya tahan sebelum memilih produk seperti ${c.name}? (AI Inference)`,
    storytelling: `Cerita skenario pemakaian nyata sehari-hari ketika masalah umum pada kategori ${cat} terbantu oleh fungsi dasar produk ini (AI Inference).`,
    demonstration: `Demonstrasi visual fitur utama & variasi yang terdata agar calon pembeli memahami ukuran, bahan, dan penggunaan secara objektif (AI Inference).`,
    everydayKnowledge: `Tips merawat dan mengevaluasi produk kategori ${cat} sebelum membeli agar terhindar dari ekspektasi keliru (AI Inference).`,
    softSelling: `Rangkuman nilai guna plus ajakan membaca ulasan pembeli asli di Shopee sebelum mengambil keputusan (AI Inference).`,
    provenance: 'ai_inference',
  };
}

interface ParsedAiResearchJson {
  consumerProblems?: string[];
  keyBenefits?: string[];
  contentAngles?: Partial<Omit<DossierContentAngles, 'provenance'>>;
  recommendedFormats?: string[];
  contentHooks?: string[];
  pros?: string[];
  cons?: string[];
  risks?: Array<{ risk?: string; mitigation?: string; severity?: string }>;
  conclusionNote?: string;
}

function tryParseAiResearchJson(text: string): ParsedAiResearchJson | null {
  try {
    const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed: unknown = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as ParsedAiResearchJson;
  } catch {
    return null;
  }
}

export function buildDeterministicDossier(
  candidate: ProductCandidate,
  sources: ProductSourceRecord[],
  scoringConfig: ScoringConfigRecord,
  options?: {
    aiParsed?: ParsedAiResearchJson | null;
    existingDossierId?: string | null;
    analysisMode?: 'deterministic' | 'ai_assisted';
    now?: number;
  },
): { candidate: ProductCandidate; dossier: ProductResearchDossier } {
  const now = options?.now ?? Date.now();
  const scoreResult = scoreProductCandidate(candidate, scoringConfig, { now });
  const updatedCandidate: ProductCandidate = {
    ...candidate,
    scoreResult,
    updatedAt: now,
  };

  const productSources = sources.filter((s) => s.productId === candidate.id);
  const priceSummary = summarizePriceField(updatedCandidate);

  const hasCommission =
    (updatedCandidate.commissionRatePercent.value !== null &&
      updatedCandidate.commissionRatePercent.provenance !== 'unknown') ||
    (updatedCandidate.estimatedCommissionIdr.value !== null &&
      updatedCandidate.estimatedCommissionIdr.provenance !== 'unknown');

  const commissionProv: DataProvenance =
    updatedCandidate.commissionRatePercent.provenance !== 'unknown'
      ? updatedCandidate.commissionRatePercent.provenance
      : updatedCandidate.estimatedCommissionIdr.provenance;

  const commissionAssessment = hasCommission
    ? `Komisi tercatat ${
        updatedCandidate.commissionRatePercent.value !== null
          ? `${updatedCandidate.commissionRatePercent.value}%`
          : 'persentase tidak tersedia'
      }${
        updatedCandidate.estimatedCommissionIdr.value !== null
          ? ` (estimasi Rp${updatedCandidate.estimatedCommissionIdr.value.toLocaleString('id-ID')})`
          : ''
      } dari sumber "${updatedCandidate.commissionRatePercent.sourceLabel || updatedCandidate.estimatedCommissionIdr.sourceLabel}".`
    : 'Tidak tersedia — data komisi affiliate belum dimasukkan dari Shopee Affiliate Dashboard.';

  const hasSales =
    updatedCandidate.salesVolumeMonthly.value !== null &&
    updatedCandidate.salesVolumeMonthly.provenance !== 'unknown';
  const hasTrend =
    updatedCandidate.trendSignalScore.value !== null &&
    updatedCandidate.trendSignalScore.provenance !== 'unknown';
  const demandProv: DataProvenance = hasSales
    ? updatedCandidate.salesVolumeMonthly.provenance
    : hasTrend
      ? updatedCandidate.trendSignalScore.provenance
      : 'unknown';
  const demandSummary =
    hasSales || hasTrend
      ? `Permintaan tercatat: ${
          hasSales
            ? `${updatedCandidate.salesVolumeMonthly.value!.toLocaleString('id-ID')} terjual/bulan`
            : 'volume penjualan belum tersedia'
        }; ${
          hasTrend
            ? `sinyal tren ${updatedCandidate.trendSignalScore.value}/100`
            : 'pertumbuhan tren belum diverifikasi'
        }.`
      : 'Tidak tersedia — belum ada data penjualan maupun tren yang diverifikasi.';

  const hasRating =
    updatedCandidate.rating.value !== null && updatedCandidate.rating.provenance !== 'unknown';
  const hasReviews =
    updatedCandidate.reviewCount.value !== null &&
    updatedCandidate.reviewCount.provenance !== 'unknown';
  const rrProv: DataProvenance = hasRating
    ? updatedCandidate.rating.provenance
    : hasReviews
      ? updatedCandidate.reviewCount.provenance
      : 'unknown';
  const sentimentNote =
    hasRating || hasReviews
      ? `Rating ${hasRating ? `${updatedCandidate.rating.value}/5` : 'Tidak tersedia'} dari ${
          hasReviews
            ? `${updatedCandidate.reviewCount.value!.toLocaleString('id-ID')} ulasan`
            : 'jumlah ulasan tidak tersedia'
        }.`
      : 'Tidak tersedia — belum ada data rating dan jumlah ulasan.';

  const hasSeller =
    updatedCandidate.sellerName.value !== null &&
    updatedCandidate.sellerName.provenance !== 'unknown';
  const sellerQualityNote = hasSeller
    ? `${updatedCandidate.sellerName.value} (${updatedCandidate.sellerType.value ?? 'Tipe toko belum diverifikasi'}). ${
        updatedCandidate.sellerQualityNote.value ?? ''
      }`.trim()
    : 'Belum diverifikasi — nama dan kualitas penjual tidak tersedia.';

  const competitorComparison: DossierCompetitorEntry[] =
    updatedCandidate.competitorCount.value !== null &&
    updatedCandidate.competitorCount.provenance !== 'unknown'
      ? [
          {
            name: `Ringkasan Kompetitor Kategori (${updatedCandidate.competitorCount.value} listing terdata)`,
            priceLabel: priceSummary.value ?? 'Tidak tersedia',
            differentiator:
              'Perlu perbandingan manual harga, bonus paket, dan rating penjual sejenis sebelum produksi konten.',
            provenance: updatedCandidate.competitorCount.provenance,
          },
        ]
      : [
          {
            name: 'Data kompetitor spesifik belum tersedia',
            priceLabel: 'Tidak tersedia',
            differentiator:
              'Lengkapi jumlah & nama kompetitor dari riset manual Shopee agar perbandingan akurat.',
            provenance: 'unknown',
          },
        ];

  const ai = options?.aiParsed;
  const consumerProblemsSolved: ProvenancedTextItem[] =
    ai?.consumerProblems && ai.consumerProblems.length > 0
      ? ai.consumerProblems.slice(0, 4).map((statement) => ({
          statement: statement.trim(),
          provenance: 'ai_inference' as DataProvenance,
        }))
      : [
          {
            statement: `Membantu konsumen mengatasi kebutuhan praktis pada kategori ${
              updatedCandidate.category !== 'Tidak tersedia' ? updatedCandidate.category : 'harian'
            } secara lebih terstruktur (AI Inference — perlu validasi ulasan nyata).`,
            provenance: 'ai_inference',
          },
        ];

  const keyBenefits: ProvenancedTextItem[] =
    ai?.keyBenefits && ai.keyBenefits.length > 0
      ? ai.keyBenefits.slice(0, 4).map((statement) => ({
          statement: statement.trim(),
          provenance: 'ai_inference' as DataProvenance,
        }))
      : [
          {
            statement: `Nilai guna fungsional untuk kategori ${updatedCandidate.category} sesuai informasi produk yang tersedia (AI Inference).`,
            provenance: 'ai_inference',
          },
        ];

  const baseAngles = defaultDeterministicAngles(updatedCandidate);
  const contentAngles: DossierContentAngles = {
    education: ai?.contentAngles?.education?.trim() || baseAngles.education,
    curiosityHook: ai?.contentAngles?.curiosityHook?.trim() || baseAngles.curiosityHook,
    storytelling: ai?.contentAngles?.storytelling?.trim() || baseAngles.storytelling,
    demonstration: ai?.contentAngles?.demonstration?.trim() || baseAngles.demonstration,
    everydayKnowledge: ai?.contentAngles?.everydayKnowledge?.trim() || baseAngles.everydayKnowledge,
    softSelling: ai?.contentAngles?.softSelling?.trim() || baseAngles.softSelling,
    provenance: 'ai_inference',
  };

  const recommendedFormats =
    ai?.recommendedFormats && ai.recommendedFormats.length > 0
      ? ai.recommendedFormats.slice(0, 4)
      : [
          'Artikel Edukasi & Perbandingan Spesifikasi',
          'Threads Curiosity Hook & Tips Harian',
          'Checklist Sebelum Membeli (Soft-Selling)',
        ];

  const contentHooks: ProvenancedTextItem[] =
    ai?.contentHooks && ai.contentHooks.length > 0
      ? ai.contentHooks.slice(0, 4).map((hook) => ({
          statement: hook.trim(),
          provenance: 'ai_inference' as DataProvenance,
        }))
      : [
          {
            statement: `3 hal yang sering terlewat sebelum memilih ${updatedCandidate.name} (AI Inference).`,
            provenance: 'ai_inference',
          },
          {
            statement: `Kapan produk kategori ${updatedCandidate.category} benar-benar dibutuhkan vs sekadar tren? (AI Inference).`,
            provenance: 'ai_inference',
          },
        ];

  const pros: ProvenancedTextItem[] = [];
  if (hasCommission && (updatedCandidate.commissionRatePercent.value ?? 0) >= 5) {
    pros.push({
      statement: `Komisi affiliate tercatat ${updatedCandidate.commissionRatePercent.value}% (cukup menarik).`,
      provenance: commissionProv,
    });
  }
  if (hasRating && (updatedCandidate.rating.value ?? 0) >= 4.7) {
    pros.push({
      statement: `Rating produk tercatat tinggi (${updatedCandidate.rating.value}/5).`,
      provenance: rrProv,
    });
  }
  if (ai?.pros && ai.pros.length > 0) {
    for (const p of ai.pros.slice(0, 3)) {
      pros.push({ statement: p.trim(), provenance: 'ai_inference' });
    }
  } else if (pros.length === 0) {
    pros.push({
      statement: `Judul & konteks produk cukup jelas untuk diuji sebagai topik edukasi (${updatedCandidate.name}).`,
      provenance: 'ai_inference',
    });
  }

  const cons: ProvenancedTextItem[] = [];
  const missingList = scoreResult.breakdown.filter((b) => !b.hasData).map((b) => b.label);
  if (missingList.length > 0) {
    cons.push({
      statement: `Data belum lengkap pada kriteria: ${missingList.join(', ')} (berisiko menurunkan akurasi keputusan).`,
      provenance: 'verified_fact',
    });
  }
  if (ai?.cons && ai.cons.length > 0) {
    for (const cItem of ai.cons.slice(0, 3)) {
      cons.push({ statement: cItem.trim(), provenance: 'ai_inference' });
    }
  }

  const risks: DossierRiskEntry[] = [];
  if (scoreResult.dataCompleteness < 60) {
    risks.push({
      risk: `Kelengkapan data masih ${scoreResult.dataCompleteness}% sehingga confidence berada di level ${scoreResult.confidenceLevel}.`,
      mitigation: 'Verifikasi harga, komisi aktual, dan performa toko lewat Shopee Affiliate Dashboard sebelum produksi konten.',
      severity: 'High',
      provenance: 'verified_fact',
    });
  }
  if (ai?.risks && ai.risks.length > 0) {
    for (const r of ai.risks.slice(0, 3)) {
      if (r.risk?.trim()) {
        const sev =
          r.severity === 'High' || r.severity === 'Medium' || r.severity === 'Low'
            ? r.severity
            : 'Medium';
        risks.push({
          risk: r.risk.trim(),
          mitigation: r.mitigation?.trim() || 'Pantau ulang sebelum persetujuan Owner.',
          severity: sev,
          provenance: 'ai_inference',
        });
      }
    }
  } else {
    risks.push({
      risk: 'Perubahan tarif komisi Shopee Affiliate atau stok penjual dapat terjadi sewaktu-waktu.',
      mitigation: 'Konfirmasi ulang link & rate komisi tepat sebelum Owner memberi persetujuan akhir.',
      severity: 'Medium',
      provenance: 'ai_inference',
    });
  }

  const conclusionAndRecommendation =
    ai?.conclusionNote?.trim()
      ? `${scoreResult.recommendationReason} Catatan analisis: ${ai.conclusionNote.trim()} (Analisis kualitatif diberi label AI Inference; keputusan akhir tetap milik Owner).`
      : `${scoreResult.recommendationReason} Status riset: ${
          scoreResult.totalScore >= 65 && scoreResult.confidenceLevel !== 'Low'
            ? 'Layak dipertimbangkan Manager & Direktur Pusat untuk direkomendasikan ke Owner.'
            : 'Perlu verifikasi data tambahan atau disimpan sebagai kandidat pembanding.'
        }`;

  const dossierId = options?.existingDossierId ?? candidate.dossierId ?? makeId('dos');
  const dossier: ProductResearchDossier = {
    id: dossierId,
    productId: updatedCandidate.id,
    sessionId: updatedCandidate.sessionId,
    createdAt: candidate.dossierId ? candidate.createdAt : now,
    updatedAt: now,
    productName: updatedCandidate.name,
    category: updatedCandidate.category,
    productUrl: updatedCandidate.productUrl || 'Tidak tersedia',
    priceSummary,
    commissionAnalysis: {
      ratePercent: updatedCandidate.commissionRatePercent,
      estimatedIdr: updatedCandidate.estimatedCommissionIdr,
      assessment: commissionAssessment,
      provenance: commissionProv,
    },
    demandSignals: {
      salesVolume: updatedCandidate.salesVolumeMonthly,
      trendSignal: updatedCandidate.trendSignalScore,
      demandSummary,
      provenance: demandProv,
    },
    ratingAndReviewsSummary: {
      rating: updatedCandidate.rating,
      reviewCount: updatedCandidate.reviewCount,
      sentimentNote,
      provenance: rrProv,
    },
    sellerQualitySummary: {
      sellerName: updatedCandidate.sellerName,
      sellerType: updatedCandidate.sellerType,
      qualityNote: sellerQualityNote,
      provenance: hasSeller ? updatedCandidate.sellerName.provenance : 'unknown',
    },
    competitorComparison,
    consumerProblemsSolved,
    keyBenefits,
    contentAngles,
    recommendedFormats,
    contentHooks,
    pros,
    cons,
    risks,
    totalScore: scoreResult.totalScore,
    scoreBreakdown: scoreResult.breakdown,
    dataCompleteness: scoreResult.dataCompleteness,
    confidenceLevel: scoreResult.confidenceLevel,
    confidenceScore: scoreResult.confidenceScore,
    conclusionAndRecommendation,
    dataSources: productSources.map((s) => ({
      sourceId: s.id,
      sourceName: s.sourceName,
      provenance: s.provenance,
      retrievedAt: s.retrievedAt,
      fieldsProvided: s.fieldsProvided,
    })),
    analysisMode: options?.analysisMode ?? 'deterministic',
    aiInferenceNotes: [
      'Bagian consumerProblemsSolved, keyBenefits, contentAngles, contentHooks, serta catatan kualitatif berlabel AI Inference bersifat hipotesis/rekomendasi kreatif dan bukan klaim fakta pasar.',
      'Angka harga, penjualan, komisi, rating, ulasan, tren, dan kompetitor HANYA diambil dari input terverifikasi/user/publik — tidak pernah dikarang.',
    ],
    lastAnalysisSummary: `Skor ${scoreResult.totalScore}/100 · Kelengkapan ${scoreResult.dataCompleteness}% · Confidence ${scoreResult.confidenceLevel}`,
  };

  updatedCandidate.dossierId = dossier.id;
  return { candidate: updatedCandidate, dossier };
}

export interface AnalyzeCandidateAiOutcome {
  ok: boolean;
  candidate: ProductCandidate;
  dossier: ProductResearchDossier;
  aiState: AiSystemState;
  tokensUsed: number;
  aiCallAttempted: boolean;
  quotaStopped: boolean;
  message: string;
}

export async function analyzeProductCandidateWithAi(params: {
  orgState: OrganizationState;
  aiState: AiSystemState;
  provider: AiProvider;
  researcherId: string;
  candidate: ProductCandidate;
  sources: ProductSourceRecord[];
  scoringConfig: ScoringConfigRecord;
  existingDossierId?: string | null;
  taskId?: string | null;
}): Promise<AnalyzeCandidateAiOutcome> {
  const { orgState, aiState, provider, researcherId, candidate, sources, scoringConfig } = params;
  const now = Date.now();
  const researcher = orgState.employees.find((e) => e.id === researcherId && e.isActive);

  if (!researcher) {
    const det = buildDeterministicDossier(candidate, sources, scoringConfig, {
      existingDossierId: params.existingDossierId,
      analysisMode: 'deterministic',
      now,
    });
    return {
      ok: false,
      candidate: det.candidate,
      dossier: det.dossier,
      aiState,
      tokensUsed: 0,
      aiCallAttempted: false,
      quotaStopped: false,
      message: 'Product Researcher aktif tidak ditemukan; menggunakan analisis deterministik lokal.',
    };
  }

  const quota = checkQuotaAvailability(aiState.config, aiState.usage, researcher.id, now);
  if (!quota.allowed) {
    const det = buildDeterministicDossier(candidate, sources, scoringConfig, {
      existingDossierId: params.existingDossierId,
      analysisMode: 'deterministic',
      now,
    });
    return {
      ok: false,
      candidate: det.candidate,
      dossier: det.dossier,
      aiState: {
        ...aiState,
        employeeStatuses: {
          ...aiState.employeeStatuses,
          [researcher.id]: quota.errorCode === 'QUOTA_EXHAUSTED' ? 'waiting_quota' : 'idle',
        },
      },
      tokensUsed: 0,
      aiCallAttempted: false,
      quotaStopped: quota.errorCode === 'QUOTA_EXHAUSTED' || quota.errorCode === 'PAUSED' || quota.errorCode === 'RATE_LIMITED',
      message: quota.reason ?? 'Kuota AI habis atau sistem dijeda.',
    };
  }

  const safeModelId = assertFreeTierModel(aiState.config.modelId);
  const systemInstruction = buildAiEmployeeSystemPrompt(researcher, orgState);

  const factsPayload = {
    name: candidate.name,
    category: candidate.category,
    productUrl: candidate.productUrl || 'Tidak tersedia',
    priceIdr: candidate.priceIdr.value ?? 'Tidak tersedia',
    salesVolumeMonthly: candidate.salesVolumeMonthly.value ?? 'Tidak tersedia',
    commissionRatePercent: candidate.commissionRatePercent.value ?? 'Tidak tersedia',
    rating: candidate.rating.value ?? 'Tidak tersedia',
    reviewCount: candidate.reviewCount.value ?? 'Tidak tersedia',
    trendSignalScore: candidate.trendSignalScore.value ?? 'Tidak tersedia',
    competitorCount: candidate.competitorCount.value ?? 'Tidak tersedia',
    sellerName: candidate.sellerName.value ?? 'Belum diverifikasi',
    rawNotes: candidate.rawNotes || 'Tidak ada catatan tambahan',
  };

  const prompt = [
    'TUGAS ANALISIS PRODUK SHOPEE AFFILIATE (PHASE 3.4)',
    'Aturan ketat:',
    '- DILARANG mengarang angka harga, penjualan, komisi, rating, ulasan, tren, atau statistik kompetitor.',
    '- Angka yang "Tidak tersedia" tetap tidak tersedia.',
    '- Fokuskan output Anda pada analisis kualitatif masalah konsumen, manfaat, sudut konten edukasi, hook, kelebihan/kekurangan, risiko, dan kesimpulan singkat (AI Inference).',
    '- Kembalikan JSON VALID saja dengan key:',
    '  "consumerProblems" (array string 2-3 item),',
    '  "keyBenefits" (array string 2-3 item),',
    '  "contentAngles": { "education", "curiosityHook", "storytelling", "demonstration", "everydayKnowledge", "softSelling" },',
    '  "recommendedFormats" (array string 2-3 item),',
    '  "contentHooks" (array string 2-3 item),',
    '  "pros" (array string 1-3 item),',
    '  "cons" (array string 1-3 item),',
    '  "risks": [{ "risk", "mitigation", "severity": "Low"|"Medium"|"High" }],',
    '  "conclusionNote" (string singkat).',
    '',
    'DATA TERKUMPUL SAAT INI:',
    JSON.stringify(factsPayload, null, 2),
  ].join('\n');

  const response = await provider.generate({
    modelId: safeModelId,
    thinkingLevel: aiState.config.thinkingLevel,
    timeoutMs: aiState.config.timeoutMs,
    systemInstruction,
    prompt,
    jsonMode: true,
    employeeId: researcher.id,
    roleTier: researcher.roleTier,
    actionType: 'execute_task',
    allowMockFallback: aiState.config.allowMockFallback,
    mockHint: {
      actionType: 'execute_task',
      employeeName: researcher.name,
      roleTitle: researcher.title,
      taskTitle: `Riset Produk Shopee: ${candidate.name}`,
      divisionId: researcher.divisionId,
    },
  });

  if (!response.ok) {
    const failedAi = recordRequestFailure(
      aiState,
      researcher.id,
      response.errorCode ?? 'PROVIDER_ERROR',
      response.errorMessage ?? 'Analisis AI gagal.',
      Date.now(),
    );
    const det = buildDeterministicDossier(candidate, sources, scoringConfig, {
      existingDossierId: params.existingDossierId,
      analysisMode: 'deterministic',
      now: Date.now(),
    });
    const isQuotaStop =
      response.errorCode === 'QUOTA_EXHAUSTED' ||
      response.errorCode === 'RATE_LIMITED' ||
      response.errorCode === 'PAUSED';
    return {
      ok: false,
      candidate: det.candidate,
      dossier: det.dossier,
      aiState: {
        ...failedAi,
        employeeStatuses: {
          ...failedAi.employeeStatuses,
          [researcher.id]: isQuotaStop ? 'waiting_quota' : 'failed',
        },
      },
      tokensUsed: 0,
      aiCallAttempted: true,
      quotaStopped: isQuotaStop,
      message: response.errorMessage ?? 'Permintaan AI gagal.',
    };
  }

  let nextAi = recordRequestSuccess(aiState, researcher.id, response.tokenUsage, Date.now());
  const parsedJson = tryParseAiResearchJson(response.text);
  const built = buildDeterministicDossier(candidate, sources, scoringConfig, {
    aiParsed: parsedJson,
    existingDossierId: params.existingDossierId,
    analysisMode: 'ai_assisted',
    now: Date.now(),
  });

  const usedProvider = response.usedFallbackMock ? 'mock_local' : provider.id;
  const isMock = usedProvider === 'mock_local' || Boolean(response.isMockSimulated);
  if (isMock) {
    built.dossier.aiInferenceNotes = [
      '[MOCK / SIMULATED] Dihasilkan oleh MockAiProvider offline — BUKAN hasil riset pasar online terverifikasi.',
      ...built.dossier.aiInferenceNotes,
    ];
  }

  const execRecord: AiExecutionRecord = {
    id: makeId('exec_res'),
    taskId: params.taskId ?? candidate.workflowTaskId ?? `research_${candidate.id}`,
    taskTitle: `Riset Produk: ${candidate.name}`,
    employeeId: researcher.id,
    employeeName: researcher.name,
    actionType: 'execute_task',
    providerUsed: usedProvider,
    modelId: safeModelId,
    status: 'success',
    startedAt: now,
    finishedAt: Date.now(),
    durationMs: response.durationMs,
    planSummary: `${isMock ? '[MOCK / SIMULATED] ' : ''}Menyusun Research Dossier untuk ${candidate.name} (${built.dossier.lastAnalysisSummary}).`,
    outputText: built.dossier.conclusionAndRecommendation,
    tokenUsage: response.tokenUsage,
  };

  nextAi = {
    ...nextAi,
    employeeStatuses: {
      ...nextAi.employeeStatuses,
      [researcher.id]: 'idle',
    },
    executions: [execRecord, ...nextAi.executions].slice(0, 60),
  };

  return {
    ok: true,
    candidate: built.candidate,
    dossier: built.dossier,
    aiState: nextAi,
    tokensUsed: response.tokenUsage.totalTokens,
    aiCallAttempted: true,
    quotaStopped: false,
    message: `Dossier riset "${candidate.name}" selesai dianalisis (${built.dossier.lastAnalysisSummary}).`,
  };
}
