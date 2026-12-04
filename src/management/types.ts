import { ConfidenceLevel } from '../research/types';

export type CampaignStatus =
  | 'Research'
  | 'Awaiting Product Approval'
  | 'Ready for Content Production'
  | 'Content Production'
  | 'Awaiting Quality Review'
  | 'Awaiting Director Review'
  | 'Awaiting Owner Approval'
  | 'Ready for Manual Publishing'
  | 'Published'
  | 'Performance Monitoring'
  | 'Completed'
  | 'Paused'
  | 'Cancelled';

export const CAMPAIGN_STATUS_ORDER: CampaignStatus[] = [
  'Research',
  'Awaiting Product Approval',
  'Ready for Content Production',
  'Content Production',
  'Awaiting Quality Review',
  'Awaiting Director Review',
  'Awaiting Owner Approval',
  'Ready for Manual Publishing',
  'Published',
  'Performance Monitoring',
  'Completed',
  'Paused',
  'Cancelled',
];

export interface CampaignStatusTransition {
  id: string;
  fromStatus: CampaignStatus | null;
  toStatus: CampaignStatus;
  changedAt: number;
  changedBy: string;
  reason: string;
}

export type CampaignPerformanceTier = 'High' | 'Moderate' | 'Low' | 'No Data';

export interface CampaignPerformanceSummary {
  totalViews: number;
  totalClicks: number;
  totalOrders: number;
  totalCommissionIdr: number;
  totalRevenueIdr: number | null;
  ctrPercent: number | null;
  conversionRatePercent: number | null;
  epcIdr: number | null;
  recordCount: number;
  lastMeasurementDate: string | null;
  tier: CampaignPerformanceTier;
}

export interface CampaignRecord {
  campaignId: string;
  name: string;
  productId: string;
  productName: string;
  productCategory: string;
  status: CampaignStatus;
  ownerId: string;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
  relatedTaskIds: string[];
  relatedContentProjectIds: string[];
  relatedDossierIds: string[];
  relatedProductApprovalIds: string[];
  writerIds: string[];
  publicationIds: string[];
  feedbackIds: string[];
  performanceSummary: CampaignPerformanceSummary;
  statusHistory: CampaignStatusTransition[];
  isArchived: boolean;
  archivedAt: number | null;
  archiveReason: string;
  notes: string;
}

export type ManualPublicationStatus =
  | 'Ready to Publish'
  | 'Scheduled Manually'
  | 'Published'
  | 'Publication Failed'
  | 'Cancelled';

export type PublishingPlatform = 'Threads' | 'Instagram' | 'TikTok' | 'Facebook' | 'YouTube Shorts' | 'Shopee Video' | 'Other';

export interface CampaignPublicationRecord {
  id: string;
  campaignId: string;
  contentProjectId: string;
  selectedDraftId: string;
  productId: string;
  productName: string;
  writerId: string;
  writerName: string;
  platform: PublishingPlatform;
  publishedUrl: string;
  scheduledAt: string | null;
  publishedAt: string | null;
  status: ManualPublicationStatus;
  notes: string;
  recordedBy: string;
  createdAt: number;
  updatedAt: number;
  /** Phase 3.6 invariant: automatic publishing is forbidden. */
  autoPublishAttempted: false;
}

export type PerformanceDataSource =
  | 'Manual Entry'
  | 'CSV Import'
  | 'Shopee Affiliate Official Report';

export interface PerformanceRecord {
  id: string;
  campaignId: string;
  productId: string;
  contentId: string;
  writerId: string;
  platform: PublishingPlatform;
  publishedUrl: string;
  publicationDate: string;
  measurementDate: string;
  views: number | null;
  clicks: number | null;
  orders: number | null;
  conversionRate: number | null;
  ctr: number | null;
  epc: number | null;
  commission: number | null;
  /** Optional revenue kept strictly separate from commission (never assumed equal). */
  revenue: number | null;
  dataSource: PerformanceDataSource;
  importBatchId: string | null;
  dedupeKey: string;
  notes: string;
  recordedBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface CsvColumnMapping {
  campaignId?: string;
  productId?: string;
  contentId?: string;
  writerId?: string;
  platform?: string;
  publishedUrl?: string;
  publicationDate?: string;
  measurementDate?: string;
  views?: string;
  clicks?: string;
  orders?: string;
  commission?: string;
  revenue?: string;
  notes?: string;
}

export interface PerformanceCsvRowError {
  rowNumber: number;
  reason: string;
  rawPreview: string;
}

export interface PerformanceImportRecord {
  id: string;
  fileName: string;
  importedAt: number;
  importedBy: string;
  totalRows: number;
  importedRows: number;
  duplicateRows: number;
  invalidRows: number;
  warnings: string[];
  rowErrors: PerformanceCsvRowError[];
  columnMapping: CsvColumnMapping;
}

export type AiFeedbackOwnerDecision =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'Further Analysis Requested';

export type FeedbackTargetScope =
  | 'research_division'
  | 'content_studio'
  | 'writer_1'
  | 'writer_2'
  | 'writer_3';

export interface PerformanceFeedbackSupportingMetrics {
  totalRecords: number;
  totalViews: number;
  totalClicks: number;
  totalOrders: number;
  totalCommissionIdr: number;
  ctrPercent: number | null;
  conversionRatePercent: number | null;
  epcIdr: number | null;
  completenessPercent: number;
}

export interface PerformanceFeedbackRecord {
  id: string;
  sourceCampaignIds: string[];
  sourcePerformancePeriod: string;
  supportingMetrics: PerformanceFeedbackSupportingMetrics;
  analysisMode: 'gemini_free' | 'mock_local' | 'deterministic';
  isMockSimulated: boolean;
  aiAnalysis: string;
  confidenceLevel: ConfidenceLevel;
  sampleSize: number;
  insufficientDataWarning: string | null;
  dataLimitations: string[];
  facts: string[];
  hypotheses: string[];
  recommendedAction: string;
  targetDivisionId: string;
  targetEmployeeId: string | null;
  targetScope: FeedbackTargetScope;
  createdAt: number;
  createdBy: string;
  ownerDecision: AiFeedbackOwnerDecision;
  decisionNotes: string;
  decidedBy: string | null;
  decidedAt: number | null;
}

export type DirectorReportPeriodType = 'Daily' | 'Weekly' | 'Monthly';

export interface DirectorCompanyOverviewMetrics {
  totalCampaigns: number;
  activeCampaigns: number;
  awaitingOwnerApproval: number;
  readyToPublish: number;
  publishedCampaigns: number;
  completedCampaigns: number;
  problematicCampaigns: number;
}

export interface DirectorDepartmentPerformanceRow {
  divisionId: string;
  divisionName: string;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  revisionCount: number;
  avgCompletionHours: number | null;
  qaPassedDrafts: number;
  totalReviewedDrafts: number;
  qaPassRatePercent: number | null;
}

export interface DirectorEmployeePerformanceRow {
  employeeId: string;
  employeeName: string;
  title: string;
  divisionId: string;
  divisionName: string;
  totalTasks: number;
  completedTasks: number;
  onTimeCount: number;
  onTimeRatePercent: number | null;
  revisionCount: number;
  qualityScoreAvg: number | null;
  qualityLabel: string;
  campaignContributionCount: number;
  totalCommissionIdr: number;
}

export interface DirectorReportRecord {
  id: string;
  periodType: DirectorReportPeriodType;
  periodLabel: string;
  startDate: string;
  endDate: string;
  generatedBy: string;
  generatedByName: string;
  createdAt: number;
  companyOverview: DirectorCompanyOverviewMetrics;
  departmentPerformance: DirectorDepartmentPerformanceRow[];
  employeePerformance: DirectorEmployeePerformanceRow[];
  keyFindings: string[];
  actionableSummary: string;
  isGroundedInActualDb: true;
}

export interface ManagementState {
  schemaVersion: number;
  campaigns: CampaignRecord[];
  publications: CampaignPublicationRecord[];
  performanceRecords: PerformanceRecord[];
  performanceImports: PerformanceImportRecord[];
  feedbackRecords: PerformanceFeedbackRecord[];
  directorReports: DirectorReportRecord[];
  lastSavedAt: number;
}

export type ManagementWorkspaceTab =
  | 'director_dashboard'
  | 'campaign_management'
  | 'campaign_archive'
  | 'unified_approvals'
  | 'performance_analytics'
  | 'ai_feedback_center'
  | 'manual_publishing';
