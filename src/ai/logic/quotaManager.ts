import { assertFreeTierModel } from '../providers/aiProvider';
import {
  DEFAULT_ZERO_COST_QUOTA,
  validateModelForZeroCost,
  validateProviderForZeroCost,
} from '../zeroCostConfig';
import {
  AiConfiguration,
  AiExecutionActionType,
  AiProviderErrorCode,
  AiQueuedRequest,
  AiSystemState,
  AiTokenUsage,
  AiUsageStats,
} from '../types';

export interface QuotaCheckResult {
  allowed: boolean;
  reason?: string;
  errorCode?: AiProviderErrorCode;
}

function getDateKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function normalizeDailyUsageWindow(usage: AiUsageStats, now = Date.now()): AiUsageStats {
  const today = getDateKey(now);
  const oneMinuteAgo = now - 60_000;
  const recent = usage.recentRequestTimestamps.filter((ts) => ts >= oneMinuteAgo);

  if (usage.dailyWindowDate !== today) {
    return {
      ...usage,
      dailyWindowDate: today,
      requestsToday: 0,
      perEmployeeToday: {},
      recentRequestTimestamps: recent,
    };
  }

  return {
    ...usage,
    recentRequestTimestamps: recent,
  };
}

export function checkQuotaAvailability(
  config: AiConfiguration,
  usageInput: AiUsageStats,
  employeeId: string,
  now = Date.now(),
  activeConcurrency = 0,
): QuotaCheckResult {
  const providerCheck = validateProviderForZeroCost(config.providerKind);
  if (!providerCheck.ok) {
    return {
      allowed: false,
      errorCode: 'FORBIDDEN_PROVIDER_BLOCKED',
      reason: providerCheck.message,
    };
  }

  const modelCheck = validateModelForZeroCost(config.modelId);
  if (!modelCheck.ok) {
    return {
      allowed: false,
      errorCode: 'PAID_MODEL_BLOCKED',
      reason: modelCheck.message,
    };
  }

  if (config.isPaused) {
    return {
      allowed: false,
      errorCode: 'PAUSED',
      reason: config.pauseReason || 'AI processing is paused. Resume manually in AI Configuration or Usage Dashboard.',
    };
  }

  const usage = normalizeDailyUsageWindow(usageInput, now);
  const maxConcurrency = config.maxConcurrency ?? DEFAULT_ZERO_COST_QUOTA.maxConcurrency;
  if (activeConcurrency >= maxConcurrency) {
    return {
      allowed: false,
      errorCode: 'RATE_LIMITED',
      reason: `Concurrency limit reached (${activeConcurrency}/${maxConcurrency} active requests).`,
    };
  }

  if (usage.requestsToday >= config.maxRequestsPerDay) {
    return {
      allowed: false,
      errorCode: 'QUOTA_EXHAUSTED',
      reason: `Free Tier daily company cap reached (${usage.requestsToday}/${config.maxRequestsPerDay} requests). Processing paused to keep cost at Rp0.`,
    };
  }

  const maxTokensPerDay = config.maxTokensPerDay ?? DEFAULT_ZERO_COST_QUOTA.maxTokensPerDay;
  if (usage.dailyWindowDate === getDateKey(now) && usage.estimatedTotalTokens >= maxTokensPerDay && usage.requestsToday > 0) {
    return {
      allowed: false,
      errorCode: 'QUOTA_EXHAUSTED',
      reason: `Daily token budget cap reached (${usage.estimatedTotalTokens.toLocaleString()}/${maxTokensPerDay.toLocaleString()} tokens). Processing paused at Rp0.`,
    };
  }

  const empToday = usage.perEmployeeToday[employeeId] ?? 0;
  if (empToday >= config.maxRequestsPerEmployeePerDay) {
    return {
      allowed: false,
      errorCode: 'QUOTA_EXHAUSTED',
      reason: `Per-employee daily request limit reached (${empToday}/${config.maxRequestsPerEmployeePerDay}).`,
    };
  }

  if (usage.recentRequestTimestamps.length >= config.maxRequestsPerMinute) {
    return {
      allowed: false,
      errorCode: 'RATE_LIMITED',
      reason: `Free Tier per-minute rate limit reached (${usage.recentRequestTimestamps.length}/${config.maxRequestsPerMinute} RPM). Wait briefly or queue request.`,
    };
  }

  return { allowed: true };
}

export function updateAiConfiguration(
  state: AiSystemState,
  patch: Partial<AiConfiguration>,
): AiSystemState {
  const providerCheck =
    patch.providerKind !== undefined
      ? validateProviderForZeroCost(patch.providerKind)
      : { ok: true as const, providerId: state.config.providerKind };

  const safeProvider = providerCheck.ok ? providerCheck.providerId : state.config.providerKind;

  const nextConfig: AiConfiguration = {
    ...state.config,
    ...patch,
    providerKind: safeProvider,
    modelId: patch.modelId ? assertFreeTierModel(patch.modelId) : state.config.modelId,
    timeoutMs: Math.max(3000, Math.min(60_000, patch.timeoutMs ?? state.config.timeoutMs)),
    maxRequestsPerDay: Math.max(1, Math.min(1500, patch.maxRequestsPerDay ?? state.config.maxRequestsPerDay)),
    maxRequestsPerMinute: Math.max(1, Math.min(30, patch.maxRequestsPerMinute ?? state.config.maxRequestsPerMinute)),
    maxRequestsPerEmployeePerDay: Math.max(
      1,
      Math.min(500, patch.maxRequestsPerEmployeePerDay ?? state.config.maxRequestsPerEmployeePerDay),
    ),
    maxTokensPerDay: Math.max(
      1000,
      Math.min(2_000_000, patch.maxTokensPerDay ?? state.config.maxTokensPerDay ?? DEFAULT_ZERO_COST_QUOTA.maxTokensPerDay),
    ),
    maxConcurrency: Math.max(
      1,
      Math.min(6, patch.maxConcurrency ?? state.config.maxConcurrency ?? DEFAULT_ZERO_COST_QUOTA.maxConcurrency),
    ),
    allowMockFallback: patch.allowMockFallback ?? state.config.allowMockFallback ?? true,
  };

  return {
    ...state,
    config: nextConfig,
    lastSavedAt: Date.now(),
  };
}

export function pauseAiProcessing(state: AiSystemState, reason: string): AiSystemState {
  return updateAiConfiguration(state, {
    isPaused: true,
    pauseReason: reason.trim() || 'Paused manually.',
  });
}

export function resumeAiProcessing(state: AiSystemState): AiSystemState {
  const nextStatuses = { ...state.employeeStatuses };
  for (const [id, st] of Object.entries(nextStatuses)) {
    if (st === 'waiting_quota') {
      nextStatuses[id] = 'idle';
    }
  }
  return {
    ...updateAiConfiguration(state, {
      isPaused: false,
      pauseReason: null,
    }),
    employeeStatuses: nextStatuses,
  };
}

export function recordRequestSuccess(
  state: AiSystemState,
  employeeId: string,
  tokenUsage: AiTokenUsage,
  now = Date.now(),
): AiSystemState {
  const cleanUsage = normalizeDailyUsageWindow(state.usage, now);
  const prevEmpCount = cleanUsage.perEmployeeToday[employeeId] ?? 0;

  return {
    ...state,
    usage: {
      ...cleanUsage,
      totalRequests: cleanUsage.totalRequests + 1,
      successfulRequests: cleanUsage.successfulRequests + 1,
      estimatedPromptTokens: cleanUsage.estimatedPromptTokens + tokenUsage.promptTokens,
      estimatedOutputTokens: cleanUsage.estimatedOutputTokens + tokenUsage.outputTokens,
      estimatedTotalTokens: cleanUsage.estimatedTotalTokens + tokenUsage.totalTokens,
      requestsToday: cleanUsage.requestsToday + 1,
      recentRequestTimestamps: [...cleanUsage.recentRequestTimestamps, now],
      perEmployeeToday: {
        ...cleanUsage.perEmployeeToday,
        [employeeId]: prevEmpCount + 1,
      },
      lastError: null,
      lastRequestAt: now,
    },
    lastSavedAt: now,
  };
}

export function recordRequestFailure(
  state: AiSystemState,
  employeeId: string,
  errorCode: AiProviderErrorCode,
  errorMessage: string,
  now = Date.now(),
): AiSystemState {
  const cleanUsage = normalizeDailyUsageWindow(state.usage, now);
  const isQuota = errorCode === 'QUOTA_EXHAUSTED';
  const isRate = errorCode === 'RATE_LIMITED';

  const shouldAutoPause = isQuota;
  return {
    ...state,
    config: shouldAutoPause
      ? {
          ...state.config,
          isPaused: true,
          pauseReason: errorMessage,
        }
      : state.config,
    usage: {
      ...cleanUsage,
      totalRequests: cleanUsage.totalRequests + 1,
      errorCount: cleanUsage.errorCount + 1,
      rateLimitHits: cleanUsage.rateLimitHits + (isRate ? 1 : 0),
      quotaExhaustedHits: cleanUsage.quotaExhaustedHits + (isQuota ? 1 : 0),
      requestsToday: cleanUsage.requestsToday + (isQuota ? 0 : 1),
      recentRequestTimestamps: isQuota
        ? cleanUsage.recentRequestTimestamps
        : [...cleanUsage.recentRequestTimestamps, now],
      perEmployeeToday: {
        ...cleanUsage.perEmployeeToday,
        [employeeId]: cleanUsage.perEmployeeToday[employeeId] ?? 0,
      },
      lastError: errorMessage,
      lastRequestAt: now,
    },
    lastSavedAt: now,
  };
}

export function enqueueQuotaRequest(
  state: AiSystemState,
  input: {
    taskId: string;
    employeeId: string;
    triggeredByActorId: string;
    actionType: AiExecutionActionType;
    reason: string;
    customInstruction?: string;
  },
  now = Date.now(),
): AiSystemState {
  const duplicate = state.queue.some(
    (q) =>
      q.taskId === input.taskId &&
      q.employeeId === input.employeeId &&
      q.actionType === input.actionType,
  );
  if (duplicate) {
    return {
      ...state,
      employeeStatuses: {
        ...state.employeeStatuses,
        [input.employeeId]: 'waiting_quota',
      },
    };
  }

  const entry: AiQueuedRequest = {
    id: `aiq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    taskId: input.taskId,
    employeeId: input.employeeId,
    triggeredByActorId: input.triggeredByActorId,
    actionType: input.actionType,
    queuedAt: now,
    reason: input.reason,
    customInstruction: input.customInstruction,
  };

  return {
    ...state,
    queue: [...state.queue, entry],
    employeeStatuses: {
      ...state.employeeStatuses,
      [input.employeeId]: 'waiting_quota',
    },
    lastSavedAt: now,
  };
}
