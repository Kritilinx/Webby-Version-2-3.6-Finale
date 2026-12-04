import { OrgRoleTier } from '../organization/types';
import { PersonalityTrait } from '../simulation/types';
import { TaskMessage, TaskRecord } from '../workflow/types';

export type AiProviderKind = 'gemini_free' | 'mock_local';

/**
 * Strictly limited to verified Rp0 Free-Tier-eligible Gemini models.
 * Unverified / paid models (gemini-4-hydrogen, gemini-4-neon, gemini-4-carbon, etc.) are disabled.
 */
export type FreeGeminiModelId = 'gemini-3.1-flash-lite';

export type AiThinkingLevel = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH';

export type AiEmployeeStatus =
  | 'idle'
  | 'thinking'
  | 'working'
  | 'waiting_quota'
  | 'failed'
  | 'awaiting_review';

export type AiProviderErrorCode =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'RATE_LIMITED'
  | 'QUOTA_EXHAUSTED'
  | 'TIMEOUT'
  | 'MODEL_NOT_FOUND'
  | 'PAID_MODEL_BLOCKED'
  | 'FORBIDDEN_PROVIDER_BLOCKED'
  | 'PAUSED'
  | 'NETWORK_ERROR'
  | 'PROVIDER_ERROR';

export type GeminiFreeTierStatus = 'Verified' | 'Unverified' | 'Unavailable';

export interface AiConfiguration {
  providerKind: AiProviderKind;
  modelId: FreeGeminiModelId;
  thinkingLevel: AiThinkingLevel;
  timeoutMs: number;
  maxRequestsPerDay: number;
  maxRequestsPerMinute: number;
  maxRequestsPerEmployeePerDay: number;
  maxTokensPerDay?: number;
  maxConcurrency?: number;
  allowMockFallback?: boolean;
  isPaused: boolean;
  pauseReason: string | null;
}

export interface AiConnectionStatus {
  checkedAt: number | null;
  connected: boolean;
  hasApiKey: boolean;
  providerKind: AiProviderKind;
  modelId: FreeGeminiModelId;
  freeTierStatus?: GeminiFreeTierStatus;
  zeroCostMode?: boolean;
  latencyMs?: number;
  message: string;
}

export interface AiBridgeFailedTaskEntry {
  id: string;
  employeeId?: string;
  actionType?: string;
  code: AiProviderErrorCode;
  message: string;
  occurredAt: number;
  retryCount: number;
  resolved?: boolean;
}

export interface AiBridgeStatusSnapshot {
  zeroCostMode: boolean;
  activeProvider: AiProviderKind;
  activeModel: FreeGeminiModelId;
  providerConnection: 'Connected' | 'Mock Offline' | 'Disconnected';
  apiKeyConfigured: boolean;
  geminiFreeTierStatus: GeminiFreeTierStatus;
  allowMockFallback: boolean;
  isPaused: boolean;
  pauseReason: string | null;
  requestsToday: number;
  maxRequestsPerDay: number;
  requestsLastMinute: number;
  maxRequestsPerMinute: number;
  tokensToday: number;
  maxTokensPerDay: number;
  activeConcurrency: number;
  maxConcurrency: number;
  queueLength: number;
  failedRequestCount: number;
  retriableFailedCount: number;
  recentFailedTasks: AiBridgeFailedTaskEntry[];
  mockAiStatus: 'Active' | 'Standby' | 'Fallback Ready' | 'Disabled';
  lastError: string | null;
  freeTierQuotaNotice: string;
  updatedAt: number;
}

export interface AiUsageStats {
  totalRequests: number;
  successfulRequests: number;
  errorCount: number;
  rateLimitHits: number;
  quotaExhaustedHits: number;
  estimatedPromptTokens: number;
  estimatedOutputTokens: number;
  estimatedTotalTokens: number;
  dailyWindowDate: string;
  requestsToday: number;
  recentRequestTimestamps: number[];
  perEmployeeToday: Record<string, number>;
  lastError: string | null;
  lastRequestAt: number | null;
}

export interface AiEmployeeExecutionConfig {
  modelId: FreeGeminiModelId;
  thinkingLevel: AiThinkingLevel;
  timeoutMs: number;
  canDelegateToSubordinates: boolean;
  canReviewSubordinates: boolean;
  canApproveFinalGates: false;
}

export interface AiEmployeeRuntimeProfile {
  employeeId: string;
  name: string;
  role: string;
  roleTier: Exclude<OrgRoleTier, 'owner'>;
  divisionId: string | null;
  divisionName: string;
  personality: PersonalityTrait;
  personalityLabel: string;
  expertise: string[];
  jobDescription: string;
  workInstructions: string;
  responsibilities: string[];
  communicationStyle: string;
  systemPrompt: string;
  executionConfiguration: AiEmployeeExecutionConfig;
}

export interface EmployeeWorkingMemoryItem {
  id: string;
  employeeId: string;
  kind: 'task_note' | 'preference' | 'correction_lesson';
  content: string;
  sourceTaskId?: string | null;
  verified: boolean;
  createdAt: number;
}

export interface CompanyKnowledgeItem {
  id: string;
  title: string;
  summary: string;
  divisionId: string | null;
  verified: boolean;
  verifiedBy: string | null;
  updatedAt: number;
}

export interface AiContextPacket {
  employeeProfile: {
    id: string;
    name: string;
    role: string;
    roleTier: Exclude<OrgRoleTier, 'owner'>;
    divisionName: string;
    personalityLabel: string;
    communicationStyle: string;
    expertise: string[];
    responsibilities: string[];
  };
  workInstructions: string;
  supervisor: { id: string; name: string; title: string };
  taskAssigner: { id: string; name: string; title: string } | null;
  task: Pick<
    TaskRecord,
    | 'taskId'
    | 'title'
    | 'description'
    | 'taskType'
    | 'priority'
    | 'status'
    | 'dueDate'
    | 'expectedOutput'
    | 'progress'
    | 'result'
    | 'reviewNotes'
  >;
  subtasks: Pick<TaskRecord, 'taskId' | 'title' | 'status' | 'assignedTo' | 'progress'>[];
  relevantPreviousResults: {
    taskId: string;
    title: string;
    status: string;
    resultSummary: string;
  }[];
  messagesAndClarifications: Pick<
    TaskMessage,
    'id' | 'senderName' | 'senderTier' | 'kind' | 'content' | 'createdAt'
  >[];
  authorityBoundaries: string[];
  workingMemory: EmployeeWorkingMemoryItem[];
  companyKnowledge: CompanyKnowledgeItem[];
}

export type AiExecutionActionType =
  | 'execute_task'
  | 'director_plan'
  | 'manager_breakdown'
  | 'manager_review_draft';

export interface AiTokenUsage {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface AiExecutionRecord {
  id: string;
  taskId: string;
  taskTitle: string;
  employeeId: string;
  employeeName: string;
  actionType: AiExecutionActionType;
  providerUsed: AiProviderKind;
  modelId: FreeGeminiModelId;
  status: 'success' | 'waiting_quota' | 'failed';
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  planSummary: string;
  outputText: string;
  tokenUsage: AiTokenUsage;
  errorCode?: AiProviderErrorCode;
  errorMessage?: string;
}

export interface AiQueuedRequest {
  id: string;
  taskId: string;
  employeeId: string;
  triggeredByActorId: string;
  actionType: AiExecutionActionType;
  queuedAt: number;
  reason: string;
  customInstruction?: string;
}

export interface AiSystemState {
  schemaVersion: number;
  config: AiConfiguration;
  connectionStatus: AiConnectionStatus;
  usage: AiUsageStats;
  employeeStatuses: Record<string, AiEmployeeStatus>;
  workingMemories: EmployeeWorkingMemoryItem[];
  companyKnowledge: CompanyKnowledgeItem[];
  executions: AiExecutionRecord[];
  queue: AiQueuedRequest[];
  lastSavedAt: number;
}
