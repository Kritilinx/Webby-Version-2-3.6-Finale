export type DataProvenance =
  | 'verified_fact'
  | 'user_provided'
  | 'public_source'
  | 'ai_inference'
  | 'unknown';

export interface TrackedField<T> {
  value: T | null;
  provenance: DataProvenance;
  sourceLabel: string;
  retrievedAt: number | null;
  note?: string;
}

export type ProductLifecycleStatus =
  | 'Candidate'
  | 'Researching'
  | 'Under Review'
  | 'Recommended'
  | 'Awaiting Owner Approval'
  | 'Approved'
  | 'Rejected'
  | 'Revision Requested'
  | 'Archived';

export type DiscoveryInputMethod =
  | 'shopee_url'
  | 'manual'
  | 'csv_import'
  | 'public_source';

export type ProductSourceOrigin = 'research' | 'manual';

export type ConfidenceLevel = 'Low' | 'Medium' | 'High';

export interface ScoringWeights {
  trendGrowth: number;
  commissionPotential: number;
  demandSignal: number;
  competition: number;
  ratingReviews: number;
  contentPotential: number;
}

export interface ScoringConfigRecord {
  id: string;
  version: number;
  weights: ScoringWeights;
  updatedBy: string;
  updatedAt: number;
  note: string;
}

export interface CriterionScoreBreakdown {
  key: keyof ScoringWeights;
  label: string;
  weightPercent: number;
  hasData: boolean;
  rawScore: number;
  weightedScore: number;
  provenance: DataProvenance;
  reason: string;
}

export interface ProductScoreResult {
  totalScore: number;
  dataCompleteness: number;
  confidenceScore: number;
  confidenceLevel: ConfidenceLevel;
  breakdown: CriterionScoreBreakdown[];
  recommendationReason: string;
  heuristicDisclaimer: string;
  scoredAt: number;
  scoringConfigVersion: number;
}

export interface ProductCandidate {
  id: string;
  sessionId: string | null;
  productSource?: ProductSourceOrigin;
  canonicalKey: string;
  originalUrl?: string;
  productUrl: string;
  shopId: string | null;
  itemId: string | null;
  inputMethod: DiscoveryInputMethod;
  name: string;
  category: string;
  description?: TrackedField<string>;
  manualBenefits?: TrackedField<string[]>;
  targetConsumer?: TrackedField<string>;
  fieldProvenanceMap?: {
    name?: DataProvenance;
    category?: DataProvenance;
    url?: DataProvenance;
  };
  priceIdr: TrackedField<number>;
  priceRangeLabel: TrackedField<string>;
  variations: TrackedField<string[]>;
  sellerName: TrackedField<string>;
  sellerType: TrackedField<string>;
  salesVolumeMonthly: TrackedField<number>;
  commissionRatePercent: TrackedField<number>;
  estimatedCommissionIdr: TrackedField<number>;
  rating: TrackedField<number>;
  reviewCount: TrackedField<number>;
  trendSignalScore: TrackedField<number>;
  competitorCount: TrackedField<number>;
  sellerQualityNote: TrackedField<string>;
  status: ProductLifecycleStatus;
  scoreResult: ProductScoreResult;
  dossierId: string | null;
  workflowTaskId: string | null;
  workflowApprovalId: string | null;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  rawNotes: string;
}

export interface ProductSourceRecord {
  id: string;
  productId: string;
  sourceType: DiscoveryInputMethod;
  provenance: DataProvenance;
  sourceName: string;
  sourceUrl: string | null;
  retrievedAt: number;
  rawSnippet: string;
  fieldsProvided: string[];
}

export interface ProvenancedTextItem {
  statement: string;
  provenance: DataProvenance;
}

export interface DossierCompetitorEntry {
  name: string;
  priceLabel: string;
  differentiator: string;
  provenance: DataProvenance;
}

export interface DossierRiskEntry {
  risk: string;
  mitigation: string;
  severity: 'Low' | 'Medium' | 'High';
  provenance: DataProvenance;
}

export interface DossierContentAngles {
  education: string;
  curiosityHook: string;
  storytelling: string;
  demonstration: string;
  everydayKnowledge: string;
  softSelling: string;
  provenance: DataProvenance;
}

export interface ProductResearchDossier {
  id: string;
  productId: string;
  sessionId: string | null;
  createdAt: number;
  updatedAt: number;
  // 1-4: Basic Product Info
  productName: string;
  category: string;
  productUrl: string;
  priceSummary: TrackedField<string>;
  // 5: Commission Analysis
  commissionAnalysis: {
    ratePercent: TrackedField<number>;
    estimatedIdr: TrackedField<number>;
    assessment: string;
    provenance: DataProvenance;
  };
  // 6: Demand Signals
  demandSignals: {
    salesVolume: TrackedField<number>;
    trendSignal: TrackedField<number>;
    demandSummary: string;
    provenance: DataProvenance;
  };
  // 7: Rating & Reviews Summary
  ratingAndReviewsSummary: {
    rating: TrackedField<number>;
    reviewCount: TrackedField<number>;
    sentimentNote: string;
    provenance: DataProvenance;
  };
  // 8: Seller Quality Summary
  sellerQualitySummary: {
    sellerName: TrackedField<string>;
    sellerType: TrackedField<string>;
    qualityNote: string;
    provenance: DataProvenance;
  };
  // 9: Competitor Comparison
  competitorComparison: DossierCompetitorEntry[];
  // 10: Consumer Problems Solved
  consumerProblemsSolved: ProvenancedTextItem[];
  // 11: Key Benefits
  keyBenefits: ProvenancedTextItem[];
  // 12: Content Angles
  contentAngles: DossierContentAngles;
  // 13: Recommended Content Formats
  recommendedFormats: string[];
  // 14: Content Hooks
  contentHooks: ProvenancedTextItem[];
  // 15-17: Pros, Cons, Risks
  pros: ProvenancedTextItem[];
  cons: ProvenancedTextItem[];
  risks: DossierRiskEntry[];
  // 18-21: Score Breakdown, Completeness, Confidence
  totalScore: number;
  scoreBreakdown: CriterionScoreBreakdown[];
  dataCompleteness: number;
  confidenceLevel: ConfidenceLevel;
  confidenceScore: number;
  // 22: Conclusion & Recommendation
  conclusionAndRecommendation: string;
  // Traceability & AI disclosure
  dataSources: {
    sourceId: string;
    sourceName: string;
    provenance: DataProvenance;
    retrievedAt: number;
    fieldsProvided: string[];
  }[];
  analysisMode: 'deterministic' | 'ai_assisted';
  aiInferenceNotes: string[];
  lastAnalysisSummary: string;
}

export type ResearchSessionStatus =
  | 'Draft'
  | 'Assigned'
  | 'Discovering'
  | 'Analyzing'
  | 'Stopped'
  | 'Quota Paused'
  | 'Manager Review'
  | 'Director Review'
  | 'Awaiting Owner Approval'
  | 'Completed';

export interface ResearchSessionTargets {
  discoveryTarget: number;
  deepAnalysisTarget: number;
  recommendationTarget: number;
}

export interface ResearchSessionLimits {
  maxCandidates: number;
  maxAiCalls: number;
  maxTokens: number;
}

export interface ProductResearchSession {
  id: string;
  title: string;
  brief: string;
  taskId: string | null;
  assignedResearcherId: string;
  managerId: string;
  directorId: string;
  status: ResearchSessionStatus;
  targets: ResearchSessionTargets;
  limits: ResearchSessionLimits;
  counters: {
    discoveredCount: number;
    analyzedCount: number;
    recommendedCount: number;
    aiCallsUsed: number;
    tokensUsed: number;
  };
  shortfallExplanation: string;
  selectedCandidateIds: string[];
  recommendedProductIds: string[];
  managerReviewNotes: string;
  directorReviewNotes: string;
  ownerDecisionNotes: string;
  stopReason: string | null;
  appliedFeedbackIds?: string[];
  approvedFeedbackContext?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface ProductApprovalRecord {
  id: string;
  productId: string;
  productSource?: ProductSourceOrigin;
  sessionId: string | null;
  dossierId: string | null;
  workflowTaskId: string | null;
  workflowApprovalId: string;
  productName: string;
  category: string;
  totalScore: number;
  dataCompleteness: number;
  confidenceLevel: ConfidenceLevel;
  recommendationReason: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Revision Requested' | 'Superseded';
  requestedBy: string;
  requestedAt: number;
  reviewedByManager: string | null;
  reviewedByDirector: string | null;
  decidedBy: string | null;
  decidedAt: number | null;
  decisionNotes: string;
}

export interface ResearchSettings {
  defaultDiscoveryTarget: number;
  defaultDeepAnalysisTarget: number;
  defaultRecommendationTarget: number;
  defaultMaxCandidates: number;
  defaultMaxAiCalls: number;
  defaultMaxTokens: number;
}

export interface ResearchState {
  schemaVersion: number;
  candidates: ProductCandidate[];
  sessions: ProductResearchSession[];
  dossiers: ProductResearchDossier[];
  sources: ProductSourceRecord[];
  scoringConfigs: ScoringConfigRecord[];
  approvalRecords: ProductApprovalRecord[];
  settings: ResearchSettings;
  lastSavedAt: number;
}
