import { FreeGeminiModelId } from '../ai/types';
import { DataProvenance, ProductSourceOrigin } from '../research/types';
import { WriterPersonaKey } from './data/writerPersonas';

export type ContentProjectStatus =
  | 'Draft Brief'
  | 'Awaiting Assignment'
  | 'Assigned'
  | 'Writing'
  | 'Partially Completed'
  | 'Awaiting Manager Review'
  | 'Manager Review'
  | 'Revision Required'
  | 'Awaiting Director Review'
  | 'Awaiting Owner Approval'
  | 'Owner Revision Requested'
  | 'Approved'
  | 'Rejected'
  | 'Ready for Manual Publishing';

export type ContentDraftStatus =
  | 'Pending'
  | 'Writing'
  | 'Failed'
  | 'Submitted'
  | 'Revision Required'
  | 'Reviewed'
  | 'Selected by Owner'
  | 'Rejected';

export type QualityReviewDecision = 'Pass' | 'Revision Required' | 'Rejected';

export type QualityCriterionKey =
  | 'product_accuracy'
  | 'factual_accuracy'
  | 'source_quality'
  | 'hook_strength'
  | 'editorial_aff_1_compliance'
  | 'thread_flow'
  | 'storytelling_quality'
  | 'natural_product_integration'
  | 'engagement_potential'
  | 'originality';

export interface ContentBriefFactItem {
  label: string;
  value: string;
  provenance: DataProvenance;
  isAvailable: boolean;
}

export interface ContentBriefWriterGuidance {
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  personaKey: WriterPersonaKey;
  writerName: string;
  angleTitle: string;
  anglePrompt: string;
  mandatoryStructure: string[];
  focusNotes: string;
}

export interface ContentBrief {
  id: string;
  projectId: string;
  productId: string;
  productSource?: ProductSourceOrigin;
  dossierId: string | null;
  productName: string;
  category: string;
  productUrl: string;
  editorialStandardCode: 'aff_1';
  createdByActorId: string;
  createdAt: number;
  updatedAt: number;
  verifiedProductFacts: ContentBriefFactItem[];
  unknownProductFields: string[];
  targetAudience: string;
  consumerProblems: string[];
  keyBenefits: string[];
  editorialRules: string[];
  forbiddenClaims: string[];
  verifiedReferences: {
    sourceName: string;
    provenance: DataProvenance;
    note: string;
  }[];
  managerEditorialNotes: string;
  appliedFeedbackIds?: string[];
  approvedFeedbackContext?: string[];
  writerGuidances: ContentBriefWriterGuidance[];
}

export interface ContentThreadPost {
  order: number;
  postRole: 'hook' | 'context' | 'insight' | 'bridge' | 'cta';
  text: string;
}

export interface ContentDraft {
  id: string;
  projectId: string;
  briefId: string;
  productId: string;
  productSource?: ProductSourceOrigin;
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  writerName: string;
  personaKey: WriterPersonaKey;
  personaTitle: string;
  modelId: FreeGeminiModelId;
  editorialStandardCode: 'aff_1';
  version: number;
  status: ContentDraftStatus;
  hookLine: string;
  angleSummary: string;
  narrativeStructureLabel: string;
  coreArgument: string;
  creativeApproach: string;
  threadPosts: ContentThreadPost[];
  rawText: string;
  verifiedFactsUsed: string[];
  unknownItemsNoted: string[];
  postCount: number;
  wordCount: number;
  promptIsolated: boolean;
  generationAttempts: number;
  latestReviewId: string | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ContentRevisionRecord {
  id: string;
  projectId: string;
  draftId: string;
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  versionBefore: number;
  versionAfter: number;
  requestedByActorId: string;
  requestedByRole: string;
  revisionInstructions: string;
  targetAreas: QualityCriterionKey[];
  summaryOfChanges: string;
  previousHookLine: string;
  previousPosts: ContentThreadPost[];
  revisedPosts: ContentThreadPost[];
  requestedAt: number;
  completedAt: number | null;
}

export interface QualityCriterionScore {
  key: QualityCriterionKey;
  label: string;
  score: number; // 0-100
  weightPercent: number;
  notes: string;
}

export interface ContentQualityReview {
  id: string;
  projectId: string;
  draftId: string;
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  draftVersion: number;
  reviewedByActorId: string;
  reviewedByName: string;
  reviewedAt: number;
  criteriaScores: QualityCriterionScore[];
  overallScore: number; // 0-100
  decision: QualityReviewDecision;
  aff1Compliant: boolean;
  editorialComplianceNotes: string[];
  strengths: string[];
  weaknesses: string[];
  claimsToVerify: string[];
  recommendedRevisionTargets: QualityCriterionKey[];
  managerNotes: string;
}

export interface ContentSimilarityPair {
  draftAId: string;
  draftBId: string;
  writerAName: string;
  writerBName: string;
  hookSimilarity: number; // 0-100
  structureSimilarity: number; // 0-100
  coreArgumentSimilarity: number; // 0-100
  creativeApproachSimilarity: number; // 0-100
  overallSimilarity: number; // 0-100
  riskLevel: 'Low' | 'Medium' | 'High';
  notes: string;
}

export interface ContentSimilarityReport {
  id: string;
  projectId: string;
  generatedAt: number;
  comparedDraftIds: string[];
  pairs: ContentSimilarityPair[];
  highestOverlapPercent: number;
  overallDiversityScore: number; // 0-100
  warnings: string[];
  comparisonSummary: {
    draftId: string;
    writerId: 'writer_1' | 'writer_2' | 'writer_3';
    writerName: string;
    personaTitle: string;
    hookFocus: string;
    narrativeStructure: string;
    coreArgument: string;
    creativeApproach: string;
  }[];
}

export interface ContentProject {
  id: string;
  productId: string;
  productSource?: ProductSourceOrigin;
  productName: string;
  productCategory: string;
  dossierId: string | null;
  workflowApprovalId: string;
  workflowTaskId: string | null;
  writerTaskIds: Record<string, string>;
  briefId: string | null;
  assignedWriterIds: ('writer_1' | 'writer_2' | 'writer_3')[];
  status: ContentProjectStatus;
  draftIds: string[];
  latestSimilarityReportId: string | null;
  selectedDraftId: string | null;
  managerReviewNotes: string;
  directorReviewNotes: string;
  ownerDecision: 'Approved' | 'Revision Requested' | 'Rejected' | null;
  ownerDecisionBy: string | null;
  ownerDecisionAt: number | null;
  ownerDecisionNotes: string;
  readyForManualPublish: boolean;
  manualPublishMarkedAt: number | null;
  manualPublishMarkedBy: string | null;
  createdByActorId: string;
  createdAt: number;
  updatedAt: number;
}

export interface ContentProductionState {
  schemaVersion: number;
  projects: ContentProject[];
  briefs: ContentBrief[];
  drafts: ContentDraft[];
  revisions: ContentRevisionRecord[];
  qualityReviews: ContentQualityReview[];
  similarityReports: ContentSimilarityReport[];
  lastSavedAt: number;
}
