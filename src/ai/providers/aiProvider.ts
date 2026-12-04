import {
  AiConfiguration,
  AiConnectionStatus,
  AiProviderErrorCode,
  AiProviderKind,
  AiThinkingLevel,
  AiTokenUsage,
  FreeGeminiModelId,
} from '../types';
import {
  FREE_MODEL_ALLOWLIST,
  ZERO_COST_MODE,
  validateModelForZeroCost,
  validateProviderForZeroCost,
} from '../zeroCostConfig';

export {
  FREE_MODEL_ALLOWLIST,
  ZERO_COST_MODE,
  validateModelForZeroCost,
  validateProviderForZeroCost,
};

export function assertFreeTierModel(modelId: string): FreeGeminiModelId {
  if (FREE_MODEL_ALLOWLIST.has(modelId as FreeGeminiModelId)) {
    return modelId as FreeGeminiModelId;
  }
  return 'gemini-3.1-flash-lite';
}

export interface AiProviderGenerateRequest {
  modelId: FreeGeminiModelId;
  thinkingLevel: AiThinkingLevel;
  timeoutMs: number;
  systemInstruction: string;
  prompt: string;
  jsonMode?: boolean;
  employeeId?: string;
  roleTier?: string;
  actionType?: string;
  allowMockFallback?: boolean;
  /** Context tag used solely by mock provider to emit realistic deterministic plans */
  mockHint?: {
    actionType: 'execute_task' | 'director_plan' | 'manager_breakdown' | 'manager_review_draft';
    employeeName: string;
    roleTitle: string;
    taskTitle: string;
    divisionId: string | null;
  };
}

export interface AiProviderGenerateResponse {
  ok: boolean;
  text: string;
  durationMs: number;
  tokenUsage: AiTokenUsage;
  isMockSimulated?: boolean;
  usedFallbackMock?: boolean;
  fallbackReason?: string;
  retryAfterSeconds?: number | null;
  attempts?: number;
  errorCode?: AiProviderErrorCode;
  errorMessage?: string;
}

export interface AiProvider {
  readonly id: AiProviderKind;
  readonly label: string;
  checkConnection(config: AiConfiguration): Promise<AiConnectionStatus>;
  generate(request: AiProviderGenerateRequest): Promise<AiProviderGenerateResponse>;
}
