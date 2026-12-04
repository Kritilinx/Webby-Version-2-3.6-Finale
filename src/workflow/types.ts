import { OrgRoleTier } from '../organization/types';

export type TaskPriority = 'Low' | 'Normal' | 'High' | 'Urgent';

export type TaskStatus =
  | 'Draft'
  | 'Assigned'
  | 'In Progress'
  | 'Under Review'
  | 'Awaiting Approval'
  | 'Approved'
  | 'Revision'
  | 'Completed'
  | 'Rejected'
  | 'Failed';

export type TaskType =
  | 'general_operation'
  | 'product_proposal'
  | 'research_brief'
  | 'content_production'
  | 'engineering_build'
  | 'editorial_writing'
  | 'division_coordination';

export interface TaskAttachmentMeta {
  id: string;
  name: string;
  kind: string;
  sizeLabel: string;
  addedBy: string;
  addedAt: number;
}

export interface StatusTransitionRecord {
  id: string;
  taskId: string;
  actorId: string;
  actorName: string;
  actorTier: OrgRoleTier;
  fromStatus: TaskStatus | null;
  toStatus: TaskStatus;
  timestamp: number;
  note?: string;
}

export interface TaskRecord {
  taskId: string;
  title: string;
  description: string;
  taskType: TaskType;
  createdBy: string;
  assignedBy: string | null;
  assignedTo: string | null;
  divisionId: string | null;
  parentTaskId: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  createdAt: number;
  updatedAt: number;
  dueDate: number | null;
  expectedOutput: string;
  progress: number;
  result: string;
  reviewNotes: string;
  attachments: TaskAttachmentMeta[];
  statusHistory: StatusTransitionRecord[];
  /** Audit-preserved cancellation state (status transitions to Rejected/Failed on cancel) */
  isCancelled: boolean;
  cancelledAt: number | null;
  cancelledBy: string | null;
  cancellationReason: string;
  /** Optional reference to an Owner-approved product proposal required prior to content production */
  linkedProductApprovalId: string | null;
  /** Optional reference to a Phase 3.4 Shopee researched product candidate ID */
  linkedProductId?: string | null;
  /** True only after explicit Owner content_publication approval */
  publicationApproved: boolean;
  /** True only if explicitly published after Owner approval */
  isPublished: boolean;
}

export type TaskMessageKind =
  | 'comment'
  | 'clarification'
  | 'progress_report'
  | 'work_submission'
  | 'manager_review'
  | 'director_note';

export interface TaskMessage {
  id: string;
  taskId: string;
  senderId: string;
  senderName: string;
  senderTier: OrgRoleTier;
  kind: TaskMessageKind;
  content: string;
  progressSnapshot?: number;
  createdAt: number;
}

export type ApprovalType =
  | 'product_approval'
  | 'content_publication'
  | 'owner_special_approval';

export type ApprovalStatus =
  | 'Pending'
  | 'Approved'
  | 'Rejected'
  | 'Revision Requested';

export interface ApprovalRecord {
  id: string;
  taskId: string;
  type: ApprovalType;
  title: string;
  summary: string;
  divisionId: string | null;
  requestedBy: string;
  requestedByName: string;
  requestedAt: number;
  status: ApprovalStatus;
  decidedBy: string | null;
  decidedByName: string | null;
  decidedByTier: OrgRoleTier | null;
  decidedAt: number | null;
  decisionNotes: string;
}

export type ActivityLogType =
  | 'task_created'
  | 'task_updated'
  | 'task_assigned'
  | 'task_accepted'
  | 'task_rejected'
  | 'status_changed'
  | 'progress_submitted'
  | 'result_submitted'
  | 'review_completed'
  | 'revision_requested'
  | 'approval_requested'
  | 'approval_granted'
  | 'approval_rejected'
  | 'approval_revision_requested'
  | 'communication_posted'
  | 'task_completed'
  | 'task_cancelled'
  | 'publication_blocked'
  | 'task_published'
  | 'research_candidate_added'
  | 'research_session_updated'
  | 'research_dossier_updated'
  | 'research_recommendation_sent'
  | 'product_scoring_updated'
  | 'content_project_created'
  | 'content_brief_created'
  | 'content_draft_generated'
  | 'content_quality_reviewed'
  | 'content_revision_requested'
  | 'content_owner_decided'
  | 'content_marked_manual_publish'
  | 'content_publish_blocked'
  | 'campaign_created'
  | 'campaign_status_updated'
  | 'manual_publication_recorded'
  | 'performance_record_added'
  | 'performance_csv_imported'
  | 'ai_performance_analyzed'
  | 'ai_feedback_generated'
  | 'ai_feedback_decided'
  | 'director_report_generated';

export interface ActivityLogEntry {
  id: string;
  timestamp: number;
  actorId: string;
  actorName: string;
  actorTier: OrgRoleTier;
  divisionId: string | null;
  taskId: string | null;
  approvalId: string | null;
  activityType: ActivityLogType;
  summary: string;
  details?: string;
}

export interface WorkflowState {
  schemaVersion: number;
  tasks: TaskRecord[];
  messages: TaskMessage[];
  approvals: ApprovalRecord[];
  activityLogs: ActivityLogEntry[];
  lastSavedAt: number;
}

export interface WorkflowMutationResult {
  ok: boolean;
  state: WorkflowState;
  error?: string;
  createdId?: string;
}

export interface ActorIdentity {
  id: string;
  name: string;
  title: string;
  tier: OrgRoleTier;
  divisionId: string | null;
  isActive: boolean;
}

export interface TaskFilterCriteria {
  search?: string;
  divisionId?: string | 'all';
  status?: TaskStatus | 'all';
  priority?: TaskPriority | 'all';
  taskType?: TaskType | 'all';
  assignedTo?: string | 'all';
  includeCancelled?: boolean;
  topLevelOnly?: boolean;
}

export interface ActivityFilterCriteria {
  timeRange?: 'all' | 'today' | '7d' | '30d';
  actorId?: string | 'all';
  divisionId?: string | 'all';
  activityType?: ActivityLogType | 'all';
  search?: string;
}
