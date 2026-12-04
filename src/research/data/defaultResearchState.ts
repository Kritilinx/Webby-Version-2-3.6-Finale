import {
  DEFAULT_SCORING_WEIGHTS,
  scoreProductCandidate,
} from '../logic/productScoring';
import { trackedField, unknownField } from '../logic/productDiscovery';
import {
  ProductCandidate,
  ProductResearchSession,
  ProductSourceRecord,
  ResearchSettings,
  ResearchState,
  ScoringConfigRecord,
} from '../types';

const SEED_TS = 1764754000000;

export const DEFAULT_RESEARCH_SETTINGS: ResearchSettings = {
  defaultDiscoveryTarget: 20,
  defaultDeepAnalysisTarget: 10,
  defaultRecommendationTarget: 3,
  defaultMaxCandidates: 25,
  defaultMaxAiCalls: 10,
  defaultMaxTokens: 20_000,
};

export function createDefaultScoringConfig(now = SEED_TS): ScoringConfigRecord {
  return {
    id: 'score_cfg_v1',
    version: 1,
    weights: { ...DEFAULT_SCORING_WEIGHTS },
    updatedBy: 'owner_primary',
    updatedAt: now,
    note: 'Konfigurasi bobot standar Phase 3.4 (Trend Growth 25%, Commission Potential 20%, Demand Signal 20%, Competition 15%, Rating & Reviews 10%, Content Potential 10%).',
  };
}

export function createDefaultResearchState(now = Date.now()): ResearchState {
  const scoringConfig = createDefaultScoringConfig(SEED_TS);

  const sessionId = 'rsess_shopee_q4_seed';
  const seedSession: ProductResearchSession = {
    id: sessionId,
    title: 'Riset Shopee Affiliate Batch #1 — Kebutuhan Rumah Tangga & Edukasi Harian',
    brief:
      'Menemukan kandidat produk Shopee Affiliate yang legal, bermanfaat bagi audiens harian, memiliki komisi & permintaan terverifikasi dari input Owner/CSV Dashboard, dan layak diajukan ke Owner sebelum produksi konten.',
    taskId: null,
    assignedResearcherId: 'rina',
    managerId: 'arjun',
    directorId: 'elena',
    status: 'Discovering',
    targets: {
      discoveryTarget: 20,
      deepAnalysisTarget: 10,
      recommendationTarget: 3,
    },
    limits: {
      maxCandidates: 25,
      maxAiCalls: 10,
      maxTokens: 20_000,
    },
    counters: {
      discoveredCount: 2,
      analyzedCount: 0,
      recommendedCount: 0,
      aiCallsUsed: 0,
      tokensUsed: 0,
    },
    shortfallExplanation:
      'Target awal 20 kandidat belum tercapai (saat ini baru 2 contoh kandidat berlabel User Provided). Tambahkan link produk Shopee, input manual, atau impor CSV Shopee Affiliate Dashboard untuk melengkapi riset.',
    selectedCandidateIds: ['prod_seed_thermos_01', 'prod_seed_stand_02'],
    recommendedProductIds: [],
    managerReviewNotes: '',
    directorReviewNotes: '',
    ownerDecisionNotes: '',
    stopReason: null,
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
  };

  // Seed candidates strictly labeled User Provided / Unknown (never claiming live Shopee API facts)
  const cand1Base: Omit<ProductCandidate, 'scoreResult'> = {
    id: 'prod_seed_thermos_01',
    sessionId,
    productSource: 'research',
    canonicalKey: 'shopee:12345678:901234567',
    productUrl: 'https://shopee.co.id/Botol-Minum-Tumbler-Stainless-Vacuum-500ml-i.12345678.901234567',
    shopId: '12345678',
    itemId: '901234567',
    inputMethod: 'manual',
    name: 'Botol Minum Tumbler Stainless Vacuum 500ml (Contoh Input Owner)',
    category: 'Perlengkapan Rumah & Dapur',
    priceIdr: trackedField(89000, 'user_provided', 'Contoh Input Manual Owner', SEED_TS),
    priceRangeLabel: trackedField('Rp89.000', 'user_provided', 'Contoh Input Manual Owner', SEED_TS),
    variations: trackedField(['Hitam Matte', 'Sage Green', 'Cream'], 'user_provided', 'Contoh Input Manual Owner', SEED_TS),
    sellerName: trackedField('HomeLiving Official Store', 'user_provided', 'Contoh Input Manual Owner', SEED_TS),
    sellerType: trackedField('Shopee Mall', 'user_provided', 'Contoh Input Manual Owner', SEED_TS),
    salesVolumeMonthly: trackedField(1400, 'user_provided', 'Contoh Input Affiliate Dashboard', SEED_TS),
    commissionRatePercent: trackedField(8.5, 'user_provided', 'Contoh Input Affiliate Dashboard', SEED_TS),
    estimatedCommissionIdr: trackedField(7565, 'user_provided', 'Contoh Input Affiliate Dashboard', SEED_TS),
    rating: trackedField(4.9, 'user_provided', 'Contoh Input Manual Owner', SEED_TS),
    reviewCount: trackedField(820, 'user_provided', 'Contoh Input Manual Owner', SEED_TS),
    trendSignalScore: unknownField('Belum diverifikasi dari sumber tren eksternal'),
    competitorCount: unknownField('Jumlah kompetitor belum diukur'),
    sellerQualityNote: trackedField('Toko terdata sebagai Shopee Mall oleh pengguna', 'user_provided', 'Contoh Input Manual Owner', SEED_TS),
    status: 'Candidate',
    dossierId: null,
    workflowTaskId: null,
    workflowApprovalId: null,
    createdBy: 'owner_primary',
    createdAt: SEED_TS,
    updatedAt: SEED_TS,
    rawNotes: 'Contoh kandidat awal dari input pengguna; metrik tren & kompetitor sengaja dibiarkan Unknown agar transparan.',
  };

  const cand2Base: Omit<ProductCandidate, 'scoreResult'> = {
    id: 'prod_seed_stand_02',
    sessionId,
    productSource: 'research',
    canonicalKey: 'shopee:22334455:778899001',
    productUrl: 'https://shopee.co.id/Stand-Laptop-Aluminium-Ergonomis-Lipat-i.22334455.778899001',
    shopId: '22334455',
    itemId: '778899001',
    inputMethod: 'shopee_url',
    name: 'Stand Laptop Aluminium Ergonomis Lipat (Link Saja — Data Belum Lengkap)',
    category: 'Komputer & Aksesoris',
    priceIdr: unknownField(),
    priceRangeLabel: unknownField(),
    variations: unknownField(),
    sellerName: unknownField(),
    sellerType: unknownField(),
    salesVolumeMonthly: unknownField(),
    commissionRatePercent: unknownField(),
    estimatedCommissionIdr: unknownField(),
    rating: unknownField(),
    reviewCount: unknownField(),
    trendSignalScore: unknownField(),
    competitorCount: unknownField(),
    sellerQualityNote: unknownField(),
    status: 'Candidate',
    dossierId: null,
    workflowTaskId: null,
    workflowApprovalId: null,
    createdBy: 'rina',
    createdAt: SEED_TS + 1000,
    updatedAt: SEED_TS + 1000,
    rawNotes: 'Contoh kandidat baru berupa URL saja tanpa data metrik: sistem memberi penalti kelengkapan dan menolak skor penuh.',
  };

  const candidates: ProductCandidate[] = [
    {
      ...cand1Base,
      scoreResult: scoreProductCandidate(cand1Base as ProductCandidate, scoringConfig, { now: SEED_TS }),
    },
    {
      ...cand2Base,
      scoreResult: scoreProductCandidate(cand2Base as ProductCandidate, scoringConfig, { now: SEED_TS + 1000 }),
    },
  ];

  const sources: ProductSourceRecord[] = [
    {
      id: 'src_seed_01',
      productId: 'prod_seed_thermos_01',
      sourceType: 'manual',
      provenance: 'user_provided',
      sourceName: 'Contoh Input Manual Owner / Affiliate Dashboard',
      sourceUrl: cand1Base.productUrl,
      retrievedAt: SEED_TS,
      rawSnippet: 'Contoh catatan produk tumbler 500ml dengan sebagian metrik dari input pengguna.',
      fieldsProvided: [
        'name',
        'category',
        'priceIdr',
        'sellerName',
        'salesVolumeMonthly',
        'commissionRatePercent',
        'rating',
        'reviewCount',
      ],
    },
    {
      id: 'src_seed_02',
      productId: 'prod_seed_stand_02',
      sourceType: 'shopee_url',
      provenance: 'user_provided',
      sourceName: 'Input Link Shopee oleh Product Researcher',
      sourceUrl: cand2Base.productUrl,
      retrievedAt: SEED_TS + 1000,
      rawSnippet: cand2Base.productUrl,
      fieldsProvided: ['name', 'productUrl'],
    },
  ];

  return {
    schemaVersion: 1,
    candidates,
    sessions: [seedSession],
    dossiers: [],
    sources,
    scoringConfigs: [scoringConfig],
    approvalRecords: [],
    settings: { ...DEFAULT_RESEARCH_SETTINGS },
    lastSavedAt: now,
  };
}
