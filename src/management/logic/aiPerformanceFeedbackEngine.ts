import { AiProvider, assertFreeTierModel } from '../../ai/providers/aiProvider';
import {
  checkQuotaAvailability,
  enqueueQuotaRequest,
  recordRequestFailure,
  recordRequestSuccess,
} from '../../ai/logic/quotaManager';
import { AiSystemState } from '../../ai/types';
import { ContentProductionState } from '../../content/types';
import { OrganizationState } from '../../organization/types';
import { ResearchState } from '../../research/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import { WorkflowState } from '../../workflow/types';
import {
  AiFeedbackOwnerDecision,
  FeedbackTargetScope,
  ManagementState,
  PerformanceFeedbackRecord,
  PerformanceRecord,
} from '../types';
import {
  canExecuteOwnerDecision,
  canRunAiPerformanceFeedback,
} from './managementPermissions';
import {
  aggregatePerformanceDashboard,
  computeDeterministicMetrics,
} from './performanceAnalyticsEngine';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface PerformanceAnalysisExecutionResult {
  ok: boolean;
  managementState: ManagementState;
  workflowState: WorkflowState;
  aiState: AiSystemState;
  createdFeedbacks: PerformanceFeedbackRecord[];
  queued?: boolean;
  message: string;
  error?: string;
}

function buildDeterministicScopeRecommendations(params: {
  records: PerformanceRecord[];
  orgState: OrganizationState;
  researchState: ResearchState;
  contentState: ContentProductionState;
  managementState: ManagementState;
}): {
  facts: string[];
  hypotheses: string[];
  limitations: string[];
  perScope: {
    targetScope: FeedbackTargetScope;
    targetDivisionId: string;
    targetEmployeeId: string | null;
    analysis: string;
    recommendedAction: string;
  }[];
} {
  const { records, orgState, researchState, contentState, managementState } = params;
  const dashboard = aggregatePerformanceDashboard({
    records,
    campaigns: managementState.campaigns,
    orgState,
  });

  const sortedContent = [...records].sort((a, b) => (b.commission ?? 0) - (a.commission ?? 0));
  const topContent = sortedContent[0];
  const worstContent = sortedContent[sortedContent.length - 1];

  const highClickLowOrder = records.filter(
    (r) =>
      (r.clicks ?? 0) >= 20 &&
      (r.orders ?? 0) === 0,
  );

  const lowCtrItems = records.filter(
    (r) => r.ctr !== null && r.ctr < 1.5,
  );

  const facts: string[] = [
    `Sampel aktual: ${records.length} catatan performa, Total Views ${dashboard.summary.totalViews.toLocaleString('id-ID')}, Total Clicks ${dashboard.summary.totalClicks.toLocaleString('id-ID')}, Total Orders ${dashboard.summary.totalOrders.toLocaleString('id-ID')}, Total Komisi Rp ${dashboard.summary.totalCommissionIdr.toLocaleString('id-ID')}.`,
    `CTR rata-rata: ${dashboard.summary.averageCtrPercent === null ? 'N/A' : `${dashboard.summary.averageCtrPercent}%`} | Conversion Rate rata-rata: ${dashboard.summary.averageConversionRatePercent === null ? 'N/A' : `${dashboard.summary.averageConversionRatePercent}%`} | EPC: ${dashboard.summary.epcIdr === null ? 'N/A' : `Rp ${Math.round(dashboard.summary.epcIdr).toLocaleString('id-ID')}`}.`,
  ];

  if (topContent) {
    facts.push(
      `Konten komisi tertinggi: ${topContent.contentId} (Writer ${topContent.writerId}, Platform ${topContent.platform}, Komisi Rp ${(topContent.commission ?? 0).toLocaleString('id-ID')}, Orders ${topContent.orders ?? 'N/A'}).`,
    );
  }
  if (worstContent && worstContent.id !== topContent?.id) {
    facts.push(
      `Konten komisi terendah: ${worstContent.contentId} (Writer ${worstContent.writerId}, Clicks ${worstContent.clicks ?? 'N/A'}, Orders ${worstContent.orders ?? 'N/A'}, Komisi Rp ${(worstContent.commission ?? 0).toLocaleString('id-ID')}).`,
    );
  }

  const writerRanking = dashboard.byWriter
    .map(
      (w) =>
        `${w.label}: Komisi Rp ${w.commissionIdr.toLocaleString('id-ID')}, CTR ${w.ctrPercent ?? 'N/A'}%, Conv ${w.conversionRatePercent ?? 'N/A'}%`,
    )
    .join(' | ');
  if (writerRanking) {
    facts.push(`Perbandingan performa antar Writer: ${writerRanking}.`);
  }

  const categoryPerf = new Map<string, { commission: number; clicks: number; orders: number }>();
  for (const r of records) {
    const cand = researchState.candidates.find((c) => c.id === r.productId);
    const cat = cand?.category ?? 'Kategori Umum';
    const cur = categoryPerf.get(cat) ?? { commission: 0, clicks: 0, orders: 0 };
    categoryPerf.set(cat, {
      commission: cur.commission + (r.commission ?? 0),
      clicks: cur.clicks + (r.clicks ?? 0),
      orders: cur.orders + (r.orders ?? 0),
    });
  }
  const topCategory = [...categoryPerf.entries()].sort((a, b) => b[1].commission - a[1].commission)[0];

  const hypotheses: string[] = [
    lowCtrItems.length > 0
      ? `Hipotesis CTR rendah (${lowCtrItems.length} item < 1.5%): hook pembuka belum cukup spesifik memicu rasa ingin tahu audiens sebelum mereka melakukan klik.`
      : 'Hipotesis CTR: pola hook pembuka saat ini relatif konsisten menarik klik awal, perlu pengujian variasi topik baru.',
    highClickLowOrder.length > 0
      ? `Hipotesis konversi rendah (${highClickLowOrder.length} item dengan >=20 klik namun 0 order): kemungkinan ketidaksesuaian ekspektasi antara narasi konten dengan harga/ulasan produk di halaman Shopee.`
      : 'Hipotesis konversi: jembatan edukasi menuju produk perlu mempertahankan kecocokan masalah-solusi tanpa hard selling (standar aff_1).',
    'Korelasi antara gaya penulisan dan komisi tidak otomatis berarti kausalitas tunggal; faktor harga produk, stok toko, dan jam posting turut memengaruhi.',
  ];

  const limitations: string[] = [];
  if (records.length < 5) {
    limitations.push(
      `Ukuran sampel kecil (${records.length} baris < 5): kesimpulan bersifat indikatif awal dan belum cukup kuat secara statistik.`,
    );
  }
  if (dashboard.summary.completenessPercent < 90) {
    limitations.push(
      `Kelengkapan data performa ${dashboard.summary.completenessPercent}% (${dashboard.summary.missingFieldsNote}).`,
    );
  }
  limitations.push('Data eksternal marketplace (stok real-time, perubahan promo Shopee) tidak di-scrape otomatis.');

  const getDraftPatternNote = (writerId: string) => {
    const drafts = contentState.drafts.filter((d) => d.writerId === writerId);
    const latestHook = drafts[0]?.hookLine;
    return latestHook ? `Contoh hook terkini: "${latestHook.slice(0, 90)}"` : 'Belum ada draf aktif di studio.';
  };

  const perScope: {
    targetScope: FeedbackTargetScope;
    targetDivisionId: string;
    targetEmployeeId: string | null;
    analysis: string;
    recommendedAction: string;
  }[] = [
    {
      targetScope: 'research_division',
      targetDivisionId: 'div_research',
      targetEmployeeId: 'rina',
      analysis: [
        `Evaluasi produk lintas ${records.length} catatan performa:`,
        topCategory
          ? `- Kategori komisi tertinggi saat ini: ${topCategory[0]} (Komisi Rp ${topCategory[1].commission.toLocaleString('id-ID')}, ${topCategory[1].clicks} klik, ${topCategory[1].orders} order).`
          : '- Belum ada kategori unggul teridentifikasi.',
        highClickLowOrder.length > 0
          ? `- Peringatan produk klik tinggi namun konversi rendah: ${highClickLowOrder.map((r) => r.productId).join(', ')}. Periksa ulang daya saing harga & review toko.`
          : '- Tidak ditemukan anomali klik tinggi tanpa order pada sampel saat ini.',
      ].join('\n'),
      recommendedAction: topCategory
        ? `Prioritaskan pencarian kandidat produk di kategori "${topCategory[0]}" dengan validasi harga kompetitif dan rating >= 4.7 untuk sesi riset berikutnya (Arjun & Rina).`
        : 'Kumpulkan minimal 5 data performa produk tambahan sebelum mengubah prioritas kategori riset (Arjun & Rina).',
    },
    {
      targetScope: 'content_studio',
      targetDivisionId: 'div_creative',
      targetEmployeeId: 'sora',
      analysis: [
        `Ringkasan Content Studio (kepatuhan standar aff_1):`,
        `- CTR agregat: ${dashboard.summary.averageCtrPercent === null ? 'N/A' : `${dashboard.summary.averageCtrPercent}%`} | Conversion: ${dashboard.summary.averageConversionRatePercent === null ? 'N/A' : `${dashboard.summary.averageConversionRatePercent}%`}.`,
        writerRanking ? `- Perbandingan Writer: ${writerRanking}.` : '- Belum ada data pembanding antar Writer.',
      ].join('\n'),
      recommendedAction:
        'Content Manager (Sora) menyusun eksperimen A/B pada brief Threads berikutnya: bandingkan hook berbasis fakta tak terduga vs cerita masalah keseharian tanpa melanggar aturan non-hard-selling aff_1.',
    },
    {
      targetScope: 'writer_1',
      targetDivisionId: 'div_creative',
      targetEmployeeId: 'writer_1',
      analysis: `Evaluasi Nadya (The Curious Mind — Hook rasa ingin tahu & fakta edukatif): ${getDraftPatternNote('writer_1')}`,
      recommendedAction:
        'Nadya: pertajam kalimat pertama dengan pertanyaan fenomena sehari-hari berbasis fakta brief terverifikasi untuk mendorong CTR klik pertama di Threads (aff_1).',
    },
    {
      targetScope: 'writer_2',
      targetDivisionId: 'div_creative',
      targetEmployeeId: 'writer_2',
      analysis: `Evaluasi Bima (The Storyteller — Alur masalah harian & solusi natural): ${getDraftPatternNote('writer_2')}`,
      recommendedAction:
        'Bima: jaga jembatan empati menuju spesifikasi nyata produk agar audiens yang mengklik memiliki ekspektasi akurat sebelum menuju Shopee (mendukung konversi tanpa hype).',
    },
    {
      targetScope: 'writer_3',
      targetDivisionId: 'div_creative',
      targetEmployeeId: 'writer_3',
      analysis: `Evaluasi Tari (The Insight Hunter — Tips praktis & efisiensi manfaat): ${getDraftPatternNote('writer_3')}`,
      recommendedAction:
        'Tari: sajikan poin perbandingan parameter fungsional yang konkret dari brief/dossier agar pembaca lebih yakin mengambil keputusan pembelian.',
    },
  ];

  return { facts, hypotheses, limitations, perScope };
}

export async function analyzePerformanceWithAi(params: {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  researchState: ResearchState;
  contentState: ContentProductionState;
  managementState: ManagementState;
  aiState: AiSystemState;
  provider: AiProvider;
  actorId: string;
  campaignIds?: string[];
  periodLabel?: string;
}): Promise<PerformanceAnalysisExecutionResult> {
  const {
    orgState,
    workflowState,
    researchState,
    contentState,
    managementState,
    aiState,
    provider,
    actorId,
  } = params;

  const perm = canRunAiPerformanceFeedback(orgState, actorId);
  if (!perm.allowed) {
    return {
      ok: false,
      managementState,
      workflowState,
      aiState,
      createdFeedbacks: [],
      message: perm.reason ?? 'Akses analisis ditolak.',
      error: perm.reason,
    };
  }

  const targetCampaignIds =
    params.campaignIds && params.campaignIds.length > 0
      ? params.campaignIds
      : managementState.campaigns.map((c) => c.campaignId);

  const scopedRecords =
    targetCampaignIds.length > 0
      ? managementState.performanceRecords.filter((r) =>
          targetCampaignIds.includes(r.campaignId),
        )
      : managementState.performanceRecords;

  const records = scopedRecords.length > 0 ? scopedRecords : managementState.performanceRecords;
  const now = Date.now();
  const dates = records.map((r) => r.measurementDate).sort();
  const analysisPeriod =
    params.periodLabel?.trim() ||
    (dates.length > 0 ? `${dates[0]} s.d. ${dates[dates.length - 1]}` : 'Belum ada data periode');

  const dashboard = aggregatePerformanceDashboard({
    records,
    campaigns: managementState.campaigns,
    orgState,
  });

  const det = buildDeterministicScopeRecommendations({
    records,
    orgState,
    researchState,
    contentState,
    managementState,
  });

  // Never hallucinate metrics when 0 records exist — immediately generate an explicit Low-confidence insufficient-data diagnostic
  if (records.length === 0) {
    const emptyFeedback: PerformanceFeedbackRecord = {
      id: makeId('pfb'),
      sourceCampaignIds: targetCampaignIds,
      sourcePerformancePeriod: analysisPeriod,
      supportingMetrics: {
        totalRecords: 0,
        totalViews: 0,
        totalClicks: 0,
        totalOrders: 0,
        totalCommissionIdr: 0,
        ctrPercent: null,
        conversionRatePercent: null,
        epcIdr: null,
        completenessPercent: 0,
      },
      analysisMode: 'deterministic',
      isMockSimulated: false,
      aiAnalysis:
        'Data performa belum tersedia (0 catatan). AI Performance Analyst menahan kesimpulan dan rekomendasi strategis untuk menghindari fabrikasi angka.',
      confidenceLevel: 'Low',
      sampleSize: 0,
      insufficientDataWarning:
        'Peringatan Sampel Tidak Memadai: Belum ada data performa aktual (views, clicks, orders, atau komisi) untuk dianalisis.',
      dataLimitations: ['0 baris performa tercatat di database lokal.'],
      facts: ['Jumlah catatan performa aktual = 0.'],
      hypotheses: [],
      recommendedAction:
        'Input data performa manual atau impor CSV laporan resmi Shopee Affiliate terlebih dahulu sebelum menyetujui perubahan strategi konten/riset.',
      targetDivisionId: 'div_creative',
      targetEmployeeId: 'sora',
      targetScope: 'content_studio',
      createdAt: now,
      createdBy: actorId,
      ownerDecision: 'Pending',
      decisionNotes: '',
      decidedBy: null,
      decidedAt: null,
    };

    return {
      ok: true,
      managementState: {
        ...managementState,
        feedbackRecords: [emptyFeedback, ...managementState.feedbackRecords],
        lastSavedAt: now,
      },
      workflowState,
      aiState,
      createdFeedbacks: [emptyFeedback],
      message: 'Analisis selesai dengan peringatan sampel data belum memadai (0 catatan performa).',
    };
  }

  // Quota check for AI Bridge call (uses Central Director Elena as AI Analyst worker, NEVER 'owner')
  const analystEmployeeId =
    orgState.employees.find((e) => e.roleTier === 'central_director' && e.isActive)?.id ?? 'elena';
  const quotaCheck = checkQuotaAvailability(aiState.config, aiState.usage, analystEmployeeId, now);
  if (!quotaCheck.allowed) {
    const queuedAi = enqueueQuotaRequest(aiState, {
      taskId: `perf_analysis_${now}`,
      employeeId: analystEmployeeId,
      actionType: 'execute_task',
      triggeredByActorId: actorId,
      customInstruction: `Analisis performa Shopee Affiliate periode ${analysisPeriod}`,
      reason: quotaCheck.reason ?? 'Kuota AI Bridge sementara penuh.',
    });
    return {
      ok: false,
      managementState,
      workflowState,
      aiState: queuedAi,
      createdFeedbacks: [],
      queued: true,
      message: `Analisis AI ditunda aman ke antrean kuota: ${quotaCheck.reason}`,
      error: quotaCheck.reason,
    };
  }

  const safeModel = assertFreeTierModel(aiState.config.modelId);
  const analystEmployee = orgState.employees.find((e) => e.id === analystEmployeeId);

  const systemInstruction = [
    analystEmployee?.workInstructions ?? 'Anda adalah AI Performance Analyst Virtual Office Shopee Affiliate.',
    'ATURAN WAJIB ANALISIS PERFORMA PHASE 3.6:',
    '1. Gunakan HANYA angka faktual dari ringkasan metrik yang diberikan. JANGAN mengarang angka baru.',
    '2. Pisahkan secara tegas antara FAKTA DATA dan HIPOTESIS ANALITIS.',
    '3. Jangan pernah mengklaim kausalitas mutlak hanya dari korelasi.',
    '4. Jika sampleSize < 5, wajib nyatakan peringatan sampel kecil.',
    '5. Semua saran untuk Content Studio wajib mematuhi standar edukasi/storytelling aff_1 (tanpa hard selling).',
    '6. AI hanya memberi rekomendasi; keputusan final tetap di Owner.',
  ].join('\n');

  const prompt = [
    `Periode Analisis: ${analysisPeriod}`,
    `Sample Size: ${records.length} catatan`,
    `Fakta Agregat: ${det.facts.join(' | ')}`,
    `Keterbatasan Data: ${det.limitations.join(' | ')}`,
    'Jawab 10 fokus evaluasi: konten terbaik/terburuk, perbandingan writer, pola hook, pola storytelling, relevansi produk, penyebab CTR rendah, penyebab konversi rendah, eksperimen konten berikutnya, kategori produk riset berikutnya.',
    'Keluar sebagai JSON ringkas dengan key: executiveSummary, facts (string[]), hypotheses (string[]), researchRecommendation, contentStudioRecommendation, writer1Tip, writer2Tip, writer3Tip.',
  ].join('\n\n');

  const genRes = await provider.generate({
    modelId: safeModel,
    thinkingLevel: aiState.config.thinkingLevel,
    timeoutMs: aiState.config.timeoutMs,
    systemInstruction,
    prompt,
    jsonMode: true,
    employeeId: analystEmployeeId,
    roleTier: 'central_director',
    actionType: 'performance_analysis',
    allowMockFallback: aiState.config.providerKind === 'mock_local',
  });

  let nextAi = aiState;
  let aiNotes: {
    executiveSummary?: string;
    facts?: string[];
    hypotheses?: string[];
    researchRecommendation?: string;
    contentStudioRecommendation?: string;
    writer1Tip?: string;
    writer2Tip?: string;
    writer3Tip?: string;
  } | null = null;
  let isMockSimulated = provider.id === 'mock_local' || Boolean(genRes.isMockSimulated);

  if (genRes.ok) {
    nextAi = recordRequestSuccess(aiState, analystEmployeeId, genRes.tokenUsage, now);
    try {
      const cleaned = genRes.text
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '');
      const parsed = JSON.parse(cleaned) as Record<string, unknown>;
      aiNotes = {
        executiveSummary:
          typeof parsed.executiveSummary === 'string' ? parsed.executiveSummary : undefined,
        facts: Array.isArray(parsed.facts)
          ? parsed.facts.filter((x): x is string => typeof x === 'string')
          : undefined,
        hypotheses: Array.isArray(parsed.hypotheses)
          ? parsed.hypotheses.filter((x): x is string => typeof x === 'string')
          : undefined,
        researchRecommendation:
          typeof parsed.researchRecommendation === 'string'
            ? parsed.researchRecommendation
            : undefined,
        contentStudioRecommendation:
          typeof parsed.contentStudioRecommendation === 'string'
            ? parsed.contentStudioRecommendation
            : undefined,
        writer1Tip: typeof parsed.writer1Tip === 'string' ? parsed.writer1Tip : undefined,
        writer2Tip: typeof parsed.writer2Tip === 'string' ? parsed.writer2Tip : undefined,
        writer3Tip: typeof parsed.writer3Tip === 'string' ? parsed.writer3Tip : undefined,
      };
    } catch {
      aiNotes = { executiveSummary: genRes.text.slice(0, 500) };
    }
  } else {
    nextAi = recordRequestFailure(
      aiState,
      analystEmployeeId,
      genRes.errorCode ?? 'PROVIDER_ERROR',
      genRes.errorMessage ?? 'AI Performance Analyst gagal sementara.',
      now,
    );
  }

  const metricsSummary = computeDeterministicMetrics({
    views: dashboard.summary.totalViews > 0 ? dashboard.summary.totalViews : null,
    clicks: dashboard.summary.totalClicks > 0 ? dashboard.summary.totalClicks : null,
    orders: dashboard.summary.totalOrders >= 0 ? dashboard.summary.totalOrders : null,
    commission: dashboard.summary.totalCommissionIdr,
  });

  const confidenceLevel: PerformanceFeedbackRecord['confidenceLevel'] =
    records.length >= 10 && dashboard.summary.completenessPercent >= 80
      ? 'High'
      : records.length >= 5
        ? 'Medium'
        : 'Low';

  const insufficientDataWarning =
    records.length < 5
      ? `Peringatan Sampel Kecil: Analisis didasarkan pada ${records.length} catatan (< 5). Gunakan sebagai evaluasi awal, bukan kepastian statistik.`
      : null;

  const mockBanner = isMockSimulated
    ? '[MOCK / SIMULATED — Ringkasan teks AI disimulasikan offline, sedangkan angka metrik dihitung deterministik dari database lokal] '
    : '';

  const analysisMode: PerformanceFeedbackRecord['analysisMode'] = !genRes.ok
    ? 'deterministic'
    : isMockSimulated
      ? 'mock_local'
      : 'gemini_free';

  const createdFeedbacks: PerformanceFeedbackRecord[] = det.perScope.map((scope) => {
    const scopeOverrideAction =
      scope.targetScope === 'research_division'
        ? aiNotes?.researchRecommendation
        : scope.targetScope === 'content_studio'
          ? aiNotes?.contentStudioRecommendation
          : scope.targetScope === 'writer_1'
            ? aiNotes?.writer1Tip
            : scope.targetScope === 'writer_2'
              ? aiNotes?.writer2Tip
              : aiNotes?.writer3Tip;

    const mergedFacts = Array.from(
      new Set([...det.facts, ...(aiNotes?.facts ?? [])]),
    ).slice(0, 6);
    const mergedHypotheses = Array.from(
      new Set([...det.hypotheses, ...(aiNotes?.hypotheses ?? [])]),
    ).slice(0, 5);

    return {
      id: makeId('pfb'),
      sourceCampaignIds: Array.from(new Set(records.map((r) => r.campaignId))),
      sourcePerformancePeriod: analysisPeriod,
      supportingMetrics: {
        totalRecords: records.length,
        totalViews: dashboard.summary.totalViews,
        totalClicks: dashboard.summary.totalClicks,
        totalOrders: dashboard.summary.totalOrders,
        totalCommissionIdr: dashboard.summary.totalCommissionIdr,
        ctrPercent: metricsSummary.ctrPercent,
        conversionRatePercent: metricsSummary.conversionRatePercent,
        epcIdr: metricsSummary.epcIdr,
        completenessPercent: dashboard.summary.completenessPercent,
      },
      analysisMode,
      isMockSimulated,
      aiAnalysis: `${mockBanner}${scope.analysis}${aiNotes?.executiveSummary ? `\n\nCatatan Analis: ${aiNotes.executiveSummary}` : ''}`,
      confidenceLevel,
      sampleSize: records.length,
      insufficientDataWarning,
      dataLimitations: det.limitations,
      facts: mergedFacts,
      hypotheses: mergedHypotheses,
      recommendedAction:
        scopeOverrideAction && !isMockSimulated
          ? scopeOverrideAction
          : scope.recommendedAction,
      targetDivisionId: scope.targetDivisionId,
      targetEmployeeId: scope.targetEmployeeId,
      targetScope: scope.targetScope,
      createdAt: now,
      createdBy: actorId,
      ownerDecision: 'Pending',
      decisionNotes: '',
      decidedBy: null,
      decidedAt: null,
    };
  });

  const actor = resolveActorIdentity(orgState, actorId);
  const nextWf: WorkflowState = {
    ...workflowState,
    activityLogs: [
      {
        id: makeId('log_pfb'),
        timestamp: now,
        actorId: actor?.id ?? actorId,
        actorName: actor?.name ?? actorId,
        actorTier: actor?.tier ?? 'owner',
        divisionId: null,
        taskId: null,
        approvalId: null,
        activityType: 'ai_feedback_generated',
        summary: `AI Performance Feedback menghasilkan ${createdFeedbacks.length} rekomendasi (${analysisMode}, sampel ${records.length})`,
        details: insufficientDataWarning ?? `Periode: ${analysisPeriod}`,
      },
      ...workflowState.activityLogs,
    ],
    lastSavedAt: now,
  };

  return {
    ok: true,
    managementState: {
      ...managementState,
      feedbackRecords: [...createdFeedbacks, ...managementState.feedbackRecords],
      lastSavedAt: now,
    },
    workflowState: nextWf,
    aiState: nextAi,
    createdFeedbacks,
    message: genRes.ok
      ? `Berhasil menyusun ${createdFeedbacks.length} rekomendasi feedback untuk Research & Content Studio (${isMockSimulated ? 'Mock Offline' : 'Gemini Free Tier'}). Menunggu keputusan Owner.`
      : `AI Bridge fallback ke kalkulasi deterministik Rp0 (${genRes.errorMessage ?? 'offline'}); ${createdFeedbacks.length} rekomendasi tetap tersusun dengan angka DB aktual.`,
  };
}

/**
 * STRICT OWNER-ONLY FEEDBACK GOVERNANCE:
 * AI may only recommend. Owner approves, rejects, or requests further analysis.
 * NEVER auto-modifies EmployeeRecord.workInstructions, ScoringWeights, or aff_1 rules.
 */
export function decideFeedbackRecommendationOwnerOnly(params: {
  orgState: OrganizationState;
  managementState: ManagementState;
  workflowState: WorkflowState;
  actorId: string;
  feedbackId: string;
  decision: Exclude<AiFeedbackOwnerDecision, 'Pending'>;
  notes: string;
}): {
  ok: boolean;
  managementState: ManagementState;
  workflowState: WorkflowState;
  error?: string;
} {
  const perm = canExecuteOwnerDecision(
    params.orgState,
    params.actorId,
    'keputusan rekomendasi AI Feedback',
  );
  if (!perm.allowed) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: perm.reason,
    };
  }

  const target = params.managementState.feedbackRecords.find(
    (f) => f.id === params.feedbackId,
  );
  if (!target) {
    return {
      ok: false,
      managementState: params.managementState,
      workflowState: params.workflowState,
      error: 'Catatan AI Feedback tidak ditemukan.',
    };
  }

  const now = Date.now();
  const cleanNotes =
    params.notes.trim() ||
    (params.decision === 'Approved'
      ? 'Disetujui Owner untuk diterapkan pada Content Brief / Research Session berikutnya.'
      : params.decision === 'Further Analysis Requested'
        ? 'Owner meminta analisis lebih lanjut dengan data tambahan.'
        : 'Rekomendasi ditolak oleh Owner.');

  const updatedFeedback: PerformanceFeedbackRecord = {
    ...target,
    ownerDecision: params.decision,
    decisionNotes: cleanNotes,
    decidedBy: params.actorId,
    decidedAt: now,
  };

  const nextManagementState: ManagementState = {
    ...params.managementState,
    feedbackRecords: params.managementState.feedbackRecords.map((f) =>
      f.id === target.id ? updatedFeedback : f,
    ),
    lastSavedAt: now,
  };

  const nextWf: WorkflowState = {
    ...params.workflowState,
    activityLogs: [
      {
        id: makeId('log_fbdec'),
        timestamp: now,
        actorId: params.orgState.owner.id,
        actorName: params.orgState.owner.name,
        actorTier: 'owner',
        divisionId: target.targetDivisionId,
        taskId: null,
        approvalId: null,
        activityType: 'ai_feedback_decided',
        summary: `Owner memutuskan AI Feedback (${target.targetScope}): ${params.decision}`,
        details: cleanNotes,
      },
      ...params.workflowState.activityLogs,
    ],
    lastSavedAt: now,
  };

  return {
    ok: true,
    managementState: nextManagementState,
    workflowState: nextWf,
  };
}

/**
 * Extracts strictly Owner-approved feedback items ready for selective context injection
 * into future ContentBriefs or ProductResearchSessions.
 */
export function extractApprovedFeedbackForScope(
  feedbackRecords: PerformanceFeedbackRecord[],
  scopeGroup: 'research' | 'content',
): { id: string; summary: string; targetScope: FeedbackTargetScope }[] {
  return feedbackRecords
    .filter((f) => f.ownerDecision === 'Approved')
    .filter((f) =>
      scopeGroup === 'research'
        ? f.targetScope === 'research_division'
        : f.targetScope !== 'research_division',
    )
    .map((f) => ({
      id: f.id,
      targetScope: f.targetScope,
      summary: `[${f.targetScope}] ${f.recommendedAction}`,
    }));
}
