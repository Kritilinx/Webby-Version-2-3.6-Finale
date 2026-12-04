import {
  AiBridgeStatusSnapshot,
  AiConfiguration,
  AiConnectionStatus,
  AiProviderErrorCode,
  GeminiFreeTierStatus,
} from '../types';
import {
  validateModelForZeroCost,
  validateProviderForZeroCost,
} from '../zeroCostConfig';
import {
  AiProvider,
  AiProviderGenerateRequest,
  AiProviderGenerateResponse,
} from './aiProvider';
import { buildDesktopApiHeaders, resolveDesktopApiUrl } from '../../services/desktopApiClient';

interface ServerHealthPayload {
  ok?: boolean;
  hasApiKey?: boolean;
  defaultModel?: string;
  endpointBase?: string;
  zeroCostMode?: boolean;
  geminiFreeTierStatus?: GeminiFreeTierStatus;
}

interface ServerConnectionPayload {
  connected?: boolean;
  hasApiKey?: boolean;
  latencyMs?: number;
  message?: string;
  code?: string;
  geminiFreeTierStatus?: GeminiFreeTierStatus;
  zeroCostMode?: boolean;
}

interface ServerGeneratePayload {
  ok?: boolean;
  text?: string;
  durationMs?: number;
  providerUsed?: string;
  isMockSimulated?: boolean;
  usedFallbackMock?: boolean;
  fallbackReason?: string;
  retryAfterSeconds?: number | null;
  attempts?: number;
  geminiFreeTierStatus?: GeminiFreeTierStatus;
  usage?: {
    promptTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  code?: string;
  upstreamStatus?: number | null;
  message?: string;
}

interface ServerBridgePayload {
  ok?: boolean;
  code?: string;
  message?: string;
  clearedFailedCount?: number;
  bridge?: AiBridgeStatusSnapshot;
}

function resolveAiUrl(baseUrl: string, endpointPath: string): string {
  return resolveDesktopApiUrl(baseUrl, endpointPath);
}

function toProviderErrorCode(code: unknown, httpStatus?: number): AiProviderErrorCode {
  switch (code) {
    case 'MISSING_API_KEY':
    case 'INVALID_API_KEY':
    case 'RATE_LIMITED':
    case 'QUOTA_EXHAUSTED':
    case 'TIMEOUT':
    case 'MODEL_NOT_FOUND':
    case 'PAID_MODEL_BLOCKED':
    case 'FORBIDDEN_PROVIDER_BLOCKED':
    case 'PAUSED':
    case 'NETWORK_ERROR':
      return code;
    default:
      if (httpStatus === 408 || httpStatus === 504) return 'TIMEOUT';
      if (httpStatus === 429) return 'QUOTA_EXHAUSTED';
      if (httpStatus === 401 || httpStatus === 403) return 'INVALID_API_KEY';
      if (httpStatus === 404) return 'MODEL_NOT_FOUND';
      return 'PROVIDER_ERROR';
  }
}

async function parseJsonSafely<T>(res: Response): Promise<
  | { ok: true; data: T }
  | { ok: false; contentType: string; rawPreview: string }
> {
  const contentType = res.headers.get('content-type') ?? 'unknown';
  const rawText = await res.text();
  try {
    const parsed = JSON.parse(rawText) as T;
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      contentType,
      rawPreview: rawText.replace(/\s+/g, ' ').trim().slice(0, 140),
    };
  }
}

export async function fetchServerAiHealth(baseUrl = ''): Promise<{
  reachable: boolean;
  hasApiKey: boolean;
  zeroCostMode: boolean;
  geminiFreeTierStatus?: GeminiFreeTierStatus;
}> {
  try {
    const headers = buildDesktopApiHeaders();
    const res = await fetch(resolveAiUrl(baseUrl, '/api/ai/health'), headers ? { headers } : undefined);
    if (!res.ok) return { reachable: false, hasApiKey: false, zeroCostMode: true };
    const parsed = await parseJsonSafely<ServerHealthPayload>(res);
    if (!parsed.ok) return { reachable: false, hasApiKey: false, zeroCostMode: true };
    return {
      reachable: Boolean(parsed.data.ok),
      hasApiKey: Boolean(parsed.data.hasApiKey),
      zeroCostMode: parsed.data.zeroCostMode ?? true,
      geminiFreeTierStatus: parsed.data.geminiFreeTierStatus,
    };
  } catch {
    return { reachable: false, hasApiKey: false, zeroCostMode: true };
  }
}

export async function fetchAiBridgeStatus(baseUrl = ''): Promise<AiBridgeStatusSnapshot | null> {
  try {
    const headers = buildDesktopApiHeaders();
    const res = await fetch(resolveAiUrl(baseUrl, '/api/ai/bridge/status'), headers ? { headers } : undefined);
    if (!res.ok) return null;
    const parsed = await parseJsonSafely<ServerBridgePayload>(res);
    if (!parsed.ok || !parsed.data.bridge) return null;
    return parsed.data.bridge;
  } catch {
    return null;
  }
}

export async function pauseAiBridge(
  reason: string,
  baseUrl = '',
): Promise<{ ok: boolean; bridge: AiBridgeStatusSnapshot | null; error?: string }> {
  try {
    const res = await fetch(resolveAiUrl(baseUrl, '/api/ai/bridge/pause'), {
      method: 'POST',
      headers: buildDesktopApiHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ reason }),
    });
    const parsed = await parseJsonSafely<ServerBridgePayload>(res);
    if (!parsed.ok) return { ok: false, bridge: null, error: 'Invalid server response.' };
    return { ok: Boolean(parsed.data.ok), bridge: parsed.data.bridge ?? null };
  } catch (err) {
    return { ok: false, bridge: null, error: err instanceof Error ? err.message : 'Network error.' };
  }
}

export async function resumeAiBridge(
  baseUrl = '',
): Promise<{ ok: boolean; bridge: AiBridgeStatusSnapshot | null; error?: string }> {
  try {
    const res = await fetch(resolveAiUrl(baseUrl, '/api/ai/bridge/resume'), {
      method: 'POST',
      headers: buildDesktopApiHeaders({ 'Content-Type': 'application/json' }),
    });
    const parsed = await parseJsonSafely<ServerBridgePayload>(res);
    if (!parsed.ok) return { ok: false, bridge: null, error: 'Invalid server response.' };
    return { ok: Boolean(parsed.data.ok), bridge: parsed.data.bridge ?? null };
  } catch (err) {
    return { ok: false, bridge: null, error: err instanceof Error ? err.message : 'Network error.' };
  }
}

export async function switchAiBridgeProvider(
  providerKind: string,
  baseUrl = '',
): Promise<{ ok: boolean; bridge: AiBridgeStatusSnapshot | null; code?: AiProviderErrorCode; error?: string }> {
  const localCheck = validateProviderForZeroCost(providerKind);
  if (!localCheck.ok) {
    return { ok: false, bridge: null, code: localCheck.code, error: localCheck.message };
  }
  try {
    const res = await fetch(resolveAiUrl(baseUrl, '/api/ai/bridge/provider'), {
      method: 'POST',
      headers: buildDesktopApiHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ providerKind: localCheck.providerId }),
    });
    const parsed = await parseJsonSafely<ServerBridgePayload>(res);
    if (!parsed.ok) return { ok: false, bridge: null, error: 'Invalid server response.' };
    if (!res.ok || !parsed.data.ok) {
      return {
        ok: false,
        bridge: parsed.data.bridge ?? null,
        code: toProviderErrorCode(parsed.data.code, res.status),
        error: parsed.data.message ?? `HTTP ${res.status}`,
      };
    }
    return { ok: true, bridge: parsed.data.bridge ?? null };
  } catch (err) {
    return { ok: false, bridge: null, error: err instanceof Error ? err.message : 'Network error.' };
  }
}

export async function syncAiBridgeConfig(
  patch: Partial<AiConfiguration>,
  baseUrl = '',
): Promise<{ ok: boolean; bridge: AiBridgeStatusSnapshot | null; error?: string }> {
  try {
    const res = await fetch(resolveAiUrl(baseUrl, '/api/ai/bridge/config'), {
      method: 'POST',
      headers: buildDesktopApiHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(patch),
    });
    const parsed = await parseJsonSafely<ServerBridgePayload>(res);
    if (!parsed.ok) return { ok: false, bridge: null, error: 'Invalid server response.' };
    return {
      ok: Boolean(res.ok && parsed.data.ok),
      bridge: parsed.data.bridge ?? null,
      error: parsed.data.message,
    };
  } catch (err) {
    return { ok: false, bridge: null, error: err instanceof Error ? err.message : 'Network error.' };
  }
}

export async function retryAiBridgeFailed(
  baseUrl = '',
): Promise<{ ok: boolean; clearedFailedCount: number; bridge: AiBridgeStatusSnapshot | null; error?: string }> {
  try {
    const res = await fetch(resolveAiUrl(baseUrl, '/api/ai/bridge/retry-failed'), {
      method: 'POST',
      headers: buildDesktopApiHeaders({ 'Content-Type': 'application/json' }),
    });
    const parsed = await parseJsonSafely<ServerBridgePayload>(res);
    if (!parsed.ok) return { ok: false, clearedFailedCount: 0, bridge: null, error: 'Invalid server response.' };
    return {
      ok: Boolean(parsed.data.ok),
      clearedFailedCount: parsed.data.clearedFailedCount ?? 0,
      bridge: parsed.data.bridge ?? null,
    };
  } catch (err) {
    return { ok: false, clearedFailedCount: 0, bridge: null, error: err instanceof Error ? err.message : 'Network error.' };
  }
}

/**
 * Browser-side adapter that communicates strictly with our Express AI Bridge (/api/ai/*).
 * Never communicates directly with Google Gemini API and never receives, stores, or logs GEMINI_API_KEY.
 */
export class GeminiFreeTierProvider implements AiProvider {
  public readonly id = 'gemini_free' as const;
  public readonly label = 'Google Gemini Free Tier (AI Bridge Proxy)';
  private readonly baseUrl: string;

  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
  }

  public async checkConnection(config: AiConfiguration): Promise<AiConnectionStatus> {
    const modelCheck = validateModelForZeroCost(config.modelId);
    if (!modelCheck.ok) {
      return {
        checkedAt: Date.now(),
        connected: false,
        hasApiKey: false,
        providerKind: 'gemini_free',
        modelId: 'gemini-3.1-flash-lite',
        freeTierStatus: 'Unavailable',
        zeroCostMode: true,
        message: modelCheck.message,
      };
    }

    const modelId = modelCheck.modelId;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(Math.max(config.timeoutMs, 10_000), 22_000));

    let res: Response;
    try {
      res = await fetch(resolveAiUrl(this.baseUrl, '/api/ai/check-connection'), {
        method: 'POST',
        headers: buildDesktopApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ model: modelId, provider: 'gemini_free' }),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      return {
        checkedAt: Date.now(),
        connected: false,
        hasApiKey: false,
        providerKind: 'gemini_free',
        modelId,
        freeTierStatus: 'Unavailable',
        zeroCostMode: true,
        message: isTimeout
          ? 'Connection check timed out waiting for AI Bridge server.'
          : `Network error reaching local AI server endpoint${detail}.`,
      };
    }

    try {
      const parsed = await parseJsonSafely<ServerConnectionPayload>(res);
      if (!parsed.ok) {
        return {
          checkedAt: Date.now(),
          connected: false,
          hasApiKey: false,
          providerKind: 'gemini_free',
          modelId,
          freeTierStatus: 'Unavailable',
          zeroCostMode: true,
          message: `HTTP ${res.status} (${parsed.contentType}): AI server did not return valid JSON.`,
        };
      }
      const payload = parsed.data;
      const connected = Boolean(payload.connected);
      return {
        checkedAt: Date.now(),
        connected,
        hasApiKey: Boolean(payload.hasApiKey),
        providerKind: 'gemini_free',
        modelId,
        freeTierStatus: payload.geminiFreeTierStatus ?? (connected ? 'Verified' : 'Unavailable'),
        zeroCostMode: payload.zeroCostMode ?? true,
        latencyMs: payload.latencyMs,
        message: payload.message ?? `Connection check returned HTTP ${res.status}.`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public async generate(request: AiProviderGenerateRequest): Promise<AiProviderGenerateResponse> {
    const modelCheck = validateModelForZeroCost(request.modelId);
    if (!modelCheck.ok) {
      return {
        ok: false,
        text: '',
        durationMs: 0,
        tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
        errorCode: 'PAID_MODEL_BLOCKED',
        errorMessage: modelCheck.message,
      };
    }

    const modelId = modelCheck.modelId;
    const started = Date.now();
    const controller = new AbortController();
    const timeoutMs = Math.max(3000, request.timeoutMs);
    const timer = setTimeout(() => controller.abort(), timeoutMs + 8000);

    let res: Response;
    try {
      res = await fetch(resolveAiUrl(this.baseUrl, '/api/ai/generate'), {
        method: 'POST',
        headers: buildDesktopApiHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          provider: 'gemini_free',
          model: modelId,
          thinkingLevel: request.thinkingLevel,
          timeoutMs,
          systemInstruction: request.systemInstruction,
          prompt: request.prompt,
          jsonMode: Boolean(request.jsonMode),
          employeeId: request.employeeId,
          roleTier: request.roleTier,
          actionType: request.actionType,
          allowMockFallback: request.allowMockFallback,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      return {
        ok: false,
        text: '',
        durationMs: Date.now() - started,
        tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
        errorCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        errorMessage: isTimeout
          ? 'AI request timed out waiting for Gemini Free Tier response.'
          : `Network error communicating with local AI server endpoint${detail}.`,
      };
    }

    try {
      const parsed = await parseJsonSafely<ServerGeneratePayload>(res);
      if (!parsed.ok) {
        return {
          ok: false,
          text: '',
          durationMs: Date.now() - started,
          tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
          errorCode: 'PROVIDER_ERROR',
          errorMessage: `HTTP ${res.status} (${parsed.contentType}) from AI endpoint — invalid non-JSON response.`,
        };
      }

      const payload = parsed.data;
      if (!res.ok || !payload.ok) {
        const errorCode =
          res.status === 429 && payload.code !== 'RATE_LIMITED'
            ? 'QUOTA_EXHAUSTED'
            : toProviderErrorCode(payload.code, res.status);
        return {
          ok: false,
          text: '',
          durationMs: Date.now() - started,
          tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
          retryAfterSeconds: payload.retryAfterSeconds ?? null,
          attempts: payload.attempts,
          errorCode,
          errorMessage: payload.message ?? `AI server returned HTTP ${res.status}.`,
        };
      }

      const usage = payload.usage ?? {};
      const promptTokens = usage.promptTokens ?? 0;
      const outputTokens = usage.outputTokens ?? 0;
      return {
        ok: true,
        text: (payload.text ?? '').trim(),
        durationMs: payload.durationMs ?? Date.now() - started,
        isMockSimulated: Boolean(payload.isMockSimulated),
        usedFallbackMock: Boolean(payload.usedFallbackMock),
        fallbackReason: payload.fallbackReason,
        attempts: payload.attempts ?? 1,
        tokenUsage: {
          promptTokens,
          outputTokens,
          totalTokens: usage.totalTokens ?? promptTokens + outputTokens,
        },
      };
    } catch (err) {
      return {
        ok: false,
        text: '',
        durationMs: Date.now() - started,
        tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
        errorCode: 'PROVIDER_ERROR',
        errorMessage:
          err instanceof Error
            ? `Failed reading AI server response: ${err.message}`
            : 'Failed reading AI server response.',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
