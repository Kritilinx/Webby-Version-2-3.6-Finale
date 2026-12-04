import { ContentProductionState } from '../content/types';
import { ResearchState } from '../research/types';
import { WorkflowState } from '../workflow/types';

export type SimplifiedTaskType = 'affiliate_shopee';

export type SimplifiedResearchMode = 'auto' | 'manual';

export type SimplifiedTaskStage =
  | 'Processing Research'
  | 'Research Report Ready'
  | 'Waiting for Product Selection'
  | 'Content Production'
  | 'Writing Report Ready'
  | 'Completed'
  | 'Failed / Paused';

export type SimplifiedProductDataStatus =
  | 'Verified'
  | 'User Provided'
  | 'Partially Available'
  | 'Simulated / Mock'
  | 'Unknown / Tidak Tersedia';

export interface SimplifiedTaskSourceData {
  mode: SimplifiedResearchMode;
  originLabel: string;
  manualUrl?: string | null;
  canonicalKey?: string | null;
  publicInspectionAvailable?: boolean | null;
  publicLimitationNote?: string | null;
  discoveryBatchCount?: number;
}

export interface SimplifiedOwnerDecisionRecord {
  id: string;
  stage: 'product_selection' | 'content_approval';
  decision: 'Selected Product' | 'Approved' | 'Revision Requested' | 'Rejected';
  actorId: string;
  actorName: string;
  targetId: string;
  notes: string;
  decidedAt: number;
}

export interface SimplifiedRecommendationProvenanceBreakdown {
  urlSource: string;
  titleSource: string;
  metricsSource: string;
  analysisSource: string;
}

export interface SimplifiedResearchRecommendationItem {
  productId: string;
  productName: string;
  category: string;
  shopeeUrl: string;
  priceLabel: string;
  commissionLabel: string;
  salesVolumeLabel: string;
  ratingLabel: string;
  reviewCountLabel: string;
  recommendationReason: string;
  productAnalysisSummary: string;
  dataStatus: SimplifiedProductDataStatus;
  scoreLabel: string;
  suitabilityScore: number;
  totalScore: number;
  confidenceLevel: string;
  dataCompleteness: number;
  provenanceBreakdown: SimplifiedRecommendationProvenanceBreakdown;
  missingDataFields: string[];
  publicLimitationNote: string | null;
}

export interface SimplifiedResearchReport {
  id: string;
  simplifiedTaskId: string;
  sessionId: string;
  researchMode: SimplifiedResearchMode;
  reportStatus: 'Siap Diperiksa' | 'Produk Sudah Dipilih' | 'Tertunda';
  taskName: string;
  researchDate: number;
  researcherId: string;
  researcherName: string;
  directorId: string;
  directorName: string;
  analyzedProductCount: number;
  targetDiscoveryCount: number;
  targetAnalysisCount: number;
  shortfallExplanation: string;
  sourceSummary: string;
  publicInspectionAvailable?: boolean | null;
  publicLimitationNote?: string | null;
  recommendations: SimplifiedResearchRecommendationItem[];
  researchSummary: string;
  providerMode: 'gemini_free' | 'mock_local' | 'deterministic';
  isMockSimulated: boolean;
  selectedProductId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface SimplifiedWriterReportEntry {
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  writerName: string;
  personaTitle: string;
  personaAngle: string;
  draftId: string | null;
  status: 'Selesai' | 'Gagal' | 'Perlu Revisi' | 'Disetujui Owner' | 'Ditolak';
  title: string;
  threadsPosts: string[];
  shopeeUrlUsed: string;
  qaScore: number | null;
  qaDecision: string;
  qaSummary: string;
  modelUsed: string;
  providerMode: 'gemini_free' | 'mock_local' | 'deterministic';
  isMockSimulated: boolean;
  errorMessage: string | null;
  updatedAt: number;
}

export interface SimplifiedWritingReport {
  id: string;
  simplifiedTaskId: string;
  researchMode: SimplifiedResearchMode;
  projectId: string;
  productId: string;
  productName: string;
  completedAt: number;
  contentManagerId: string;
  contentManagerName: string;
  directorId: string;
  directorName: string;
  overallStatus:
    | 'Siap Diperiksa'
    | 'Sebagian Gagal'
    | 'Perlu Revisi'
    | 'Disetujui Owner'
    | 'Ditolak';
  approvedDraftId: string | null;
  readyForManualPublish: boolean;
  autoPublishBlocked: true;
  writerEntries: SimplifiedWriterReportEntry[];
  createdAt: number;
  updatedAt: number;
}

export interface SimplifiedNotification {
  id: string;
  simplifiedTaskId: string;
  kind: 'research_ready' | 'writing_ready' | 'task_paused';
  title: string;
  message: string;
  reportId: string | null;
  read: boolean;
  createdAt: number;
}

export interface SimplifiedTaskRecord {
  simplifiedTaskId: string;
  taskType: SimplifiedTaskType;
  researchMode: SimplifiedResearchMode;
  executionMode: 'simplified';
  title: string;
  directorId: string;
  directorName: string;
  researcherId: string;
  contentManagerId: string;
  currentStage: SimplifiedTaskStage;
  statusNote: string;
  errorDetail: string | null;
  sourceData: SimplifiedTaskSourceData;
  relatedResearchSessionId: string | null;
  researchReportId: string | null;
  selectedProductId: string | null;
  relatedContentProjectId: string | null;
  writerDraftIds: string[];
  reportIds: string[];
  ownerDecisions: SimplifiedOwnerDecisionRecord[];
  createdAt: number;
  updatedAt: number;
}

/**
 * Isolated Simplified Workflow store state.
 * Holds its own namespaced sandbox slices for Research, Content, and Workflow execution
 * so Legacy Phase 3.1-3.6 tables & records are never mutated or duplicated across workflows.
 */
export interface SimplifiedWorkflowState {
  schemaVersion: 1;
  featureFlagEnabled: boolean;
  tasks: SimplifiedTaskRecord[];
  researchReports: SimplifiedResearchReport[];
  writingReports: SimplifiedWritingReport[];
  notifications: SimplifiedNotification[];
  sandboxResearch: ResearchState;
  sandboxContent: ContentProductionState;
  sandboxWorkflow: WorkflowState;
  lastSavedAt: number;
}
