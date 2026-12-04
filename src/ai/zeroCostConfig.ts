import type { AiProviderKind, FreeGeminiModelId } from './types.ts';

/**
 * Centralized Zero-Cost Guard (Absolute Rp0 Mandate).
 * When true:
 * - Only Gemini Free Tier ('gemini_free') and Local Offline Mock ('mock_local') are permitted.
 * - OpenAI, Anthropic, Groq, paid Cloudflare Workers AI, and all paid providers are strictly blocked.
 * - Paid/unverified models are rejected; no automatic upgrades or silent paid fallbacks exist.
 */
export const ZERO_COST_MODE = true as const;

export const ALLOWED_AI_PROVIDERS: readonly AiProviderKind[] = ['gemini_free', 'mock_local'] as const;

export const FORBIDDEN_AI_PROVIDER_KEYWORDS = [
  'openai',
  'openai_responses',
  'chatgpt',
  'gpt-',
  'anthropic',
  'claude',
  'groq',
  'cloudflare',
  'workers_ai',
  'cohere',
  'mistral',
  'perplexity',
  'together',
  'replicate',
  'bedrock',
  'azure_openai',
  'paid',
  'billing',
] as const;

export const FREE_MODEL_ALLOWLIST = new Set<FreeGeminiModelId>(['gemini-3.1-flash-lite']);

export const DEFAULT_FREE_MODEL: FreeGeminiModelId = 'gemini-3.1-flash-lite';

export const DEFAULT_ZERO_COST_QUOTA = {
  maxRequestsPerDay: 200,
  maxRequestsPerEmployeePerDay: 30,
  maxRequestsPerMinute: 10,
  maxTokensPerDay: 250_000,
  maxConcurrency: 3,
} as const;

export const FREE_TIER_QUOTA_NOTICE =
  'Gemini Free Tier has strict daily request (RPD), per-minute (RPM), concurrency, and token limits. Billing & auto top-up are disabled under ZERO_COST_MODE = true.';

export function isForbiddenProvider(providerId: unknown): boolean {
  if (typeof providerId !== 'string') return false;
  const normalized = providerId.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized === 'gemini_free' || normalized === 'mock_local') return false;
  if (FORBIDDEN_AI_PROVIDER_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return true;
  }
  return !ALLOWED_AI_PROVIDERS.includes(normalized as AiProviderKind);
}

export function validateProviderForZeroCost(providerId: unknown):
  | { ok: true; providerId: AiProviderKind }
  | { ok: false; code: 'FORBIDDEN_PROVIDER_BLOCKED'; message: string } {
  if (typeof providerId !== 'string' || !providerId.trim()) {
    return { ok: true, providerId: 'gemini_free' };
  }
  const normalized = providerId.trim().toLowerCase();
  if (ZERO_COST_MODE) {
    if (normalized === 'gemini_free' || normalized === 'mock_local') {
      return { ok: true, providerId: normalized };
    }
    return {
      ok: false,
      code: 'FORBIDDEN_PROVIDER_BLOCKED',
      message: `Provider "${providerId}" is blocked by ZERO_COST_MODE. Only Gemini Free Tier (gemini_free) and offline Mock AI (mock_local) are allowed.`,
    };
  }
  return {
    ok: false,
    code: 'FORBIDDEN_PROVIDER_BLOCKED',
    message: `Unsupported provider "${providerId}".`,
  };
}

export function validateModelForZeroCost(modelId: unknown):
  | { ok: true; modelId: FreeGeminiModelId }
  | { ok: false; code: 'PAID_MODEL_BLOCKED'; message: string } {
  if (typeof modelId !== 'string' || !modelId.trim()) {
    return { ok: true, modelId: DEFAULT_FREE_MODEL };
  }
  const normalized = modelId.trim();
  if (FREE_MODEL_ALLOWLIST.has(normalized as FreeGeminiModelId)) {
    return { ok: true, modelId: normalized as FreeGeminiModelId };
  }
  return {
    ok: false,
    code: 'PAID_MODEL_BLOCKED',
    message: `Model "${normalized}" is not in the verified Rp0 Free Tier allowlist (${Array.from(FREE_MODEL_ALLOWLIST).join(', ')}). Automatic paid upgrade is blocked.`,
  };
}
