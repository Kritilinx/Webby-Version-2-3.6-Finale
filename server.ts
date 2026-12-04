import dotenv from 'dotenv';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Express, Request, Response, NextFunction } from 'express';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  DEFAULT_FREE_MODEL,
  DEFAULT_ZERO_COST_QUOTA,
  FREE_MODEL_ALLOWLIST,
  FREE_TIER_QUOTA_NOTICE,
  ZERO_COST_MODE,
  validateModelForZeroCost,
  validateProviderForZeroCost,
} from './src/ai/zeroCostConfig.ts';
import type {
  AiBridgeFailedTaskEntry,
  AiBridgeStatusSnapshot,
  AiProviderErrorCode,
  AiProviderKind,
  FreeGeminiModelId,
  GeminiFreeTierStatus,
} from './src/ai/types.ts';
import { DEFAULT_WALLPAPER_CONFIG } from './src/wallpaper/types.ts';
import { parseWallpaperConfigFromSearch } from './src/wallpaper/wallpaperUrl.ts';
import {
  buildLivelyInfoJson,
  buildLivelyPropertiesJson,
  buildWallpaperEngineProjectJson,
  buildWallpaperReadmeTxt,
} from './src/wallpaper/wallpaperExporter.ts';
import { buildZipBytes } from './src/wallpaper/zipBuilder.ts';
import type { ZipFileEntry } from './src/wallpaper/zipBuilder.ts';

dotenv.config();

if (process.env.VO_DATA_DIR?.trim()) {
  const dataEnvPath = path.join(path.resolve(process.env.VO_DATA_DIR.trim()), '.env');
  if (fs.existsSync(dataEnvPath)) {
    dotenv.config({ path: dataEnvPath, override: false });
  }
}

function resolveRuntimeDirname(): string {
  if (typeof __dirname === 'string' && __dirname) {
    return __dirname;
  }
  if (typeof import.meta?.url === 'string' && import.meta.url) {
    return path.dirname(fileURLToPath(import.meta.url));
  }
  return process.cwd();
}

function resolveStaticDistDir(): string {
  if (process.env.VO_STATIC_DIST_DIR?.trim()) {
    return path.resolve(process.env.VO_STATIC_DIST_DIR.trim());
  }
  const baseDir = resolveRuntimeDirname();
  const candidates = [
    path.resolve(baseDir, 'dist'),
    path.resolve(baseDir, '..', 'dist'),
    path.resolve(process.cwd(), 'dist'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }
  return candidates[0];
}

const PORT = process.env.PORT !== undefined && process.env.PORT !== ''
  ? Number(process.env.PORT)
  : 3000;
const MAX_TRANSIENT_ATTEMPTS = 3;

const DESKTOP_ALLOWED_ORIGINS = new Set([
  'http://tauri.localhost',
  'https://tauri.localhost',
  'tauri://localhost',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

function constantTimeTokenMatch(expected: string, provided: string | undefined): boolean {
  if (!provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function resolveThinkingLevel(level: unknown): ThinkingLevel {
  if (level === 'MINIMAL') return ThinkingLevel.MINIMAL;
  if (level === 'LOW') return ThinkingLevel.LOW;
  if (level === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (level === 'HIGH') return ThinkingLevel.HIGH;
  return ThinkingLevel.LOW;
}

const ALLOWED_SHOPEE_HOSTS = new Set([
  'shopee.co.id',
  'www.shopee.co.id',
  'shopee.com',
  'www.shopee.com',
  'shp.ee',
  's.shopee.co.id',
]);

function extractShopeeIdsFromUrl(parsed: URL): { shopId: string | null; itemId: string | null } {
  const pathStr = parsed.pathname;
  const iMatch = pathStr.match(/-i\.(\d+)\.(\d+)/);
  if (iMatch) {
    return { shopId: iMatch[1], itemId: iMatch[2] };
  }
  const prodMatch = pathStr.match(/\/product\/(\d+)\/(\d+)/);
  if (prodMatch) {
    return { shopId: prodMatch[1], itemId: prodMatch[2] };
  }
  return { shopId: null, itemId: null };
}

export function validateShopeeProductUrlServer(rawUrl: string): {
  valid: boolean;
  parsed?: URL;
  host?: string;
  canonicalUrl?: string;
  shopId?: string | null;
  itemId?: string | null;
  error?: string;
} {
  const trimmed = rawUrl.trim().slice(0, 1024);
  if (!trimmed) {
    return { valid: false, error: 'URL produk wajib diisi.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Format URL tidak valid.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Hanya protokol HTTP/HTTPS yang diizinkan.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URL dengan kredensial ditolak.' };
  }

  const host = parsed.hostname.toLowerCase();
  // Reject IP literals, localhost, internal hostnames, and non-Shopee domains
  if (!ALLOWED_SHOPEE_HOSTS.has(host)) {
    return {
      valid: false,
      error:
        'Hanya domain Shopee resmi (shopee.co.id, shopee.com, shp.ee, s.shopee.co.id) yang diizinkan.',
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (!cleanPath || cleanPath === '/') {
    return {
      valid: false,
      error: 'URL mengarah ke beranda Shopee, bukan halaman produk Shopee.',
    };
  }

  const nonProductPrefix = /^\/(search|cart|checkout|user|buyer|flash_sale|mall|m|webchat|daily_discover|notifications)(\/|$)/i;
  if (nonProductPrefix.test(cleanPath)) {
    return {
      valid: false,
      error: 'URL bukan tautan produk Shopee (terdeteksi halaman pencarian/keranjang/sistem).',
    };
  }

  const { shopId, itemId } = extractShopeeIdsFromUrl(parsed);
  if (host === 'shp.ee' || host === 's.shopee.co.id') {
    if (!/^\/[A-Za-z0-9_-]{4,64}$/.test(cleanPath)) {
      return {
        valid: false,
        error: 'Shortlink Shopee tidak mengarah ke kode produk yang valid.',
      };
    }
  } else if (!shopId || !itemId) {
    return {
      valid: false,
      error:
        'URL Shopee harus berupa tautan produk spesifik (memuat ID produk -i.<shopId>.<itemId> atau /product/<shopId>/<itemId>).',
    };
  }

  const canonicalUrl = `https://${host}${cleanPath}`;
  return { valid: true, parsed, host, canonicalUrl, shopId, itemId };
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x10ffff ? String.fromCharCode(n) : '';
    });
}

function extractMetaTag(html: string, attrName: string, attrValue: string): string | null {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]*${attrName}=["']${escaped}["'][^>]*content=["']([^"']{1,400})["'][^>]*>`,
    'i',
  );
  const m1 = html.match(re1);
  if (m1?.[1]) return decodeHtmlEntities(m1[1].trim());
  const re2 = new RegExp(
    `<meta[^>]*content=["']([^"']{1,400})["'][^>]*${attrName}=["']${escaped}["'][^>]*>`,
    'i',
  );
  const m2 = html.match(re2);
  return m2?.[1] ? decodeHtmlEntities(m2[1].trim()) : null;
}

export function getConfiguredApiKey(env: Record<string, string | undefined> = process.env): string | null {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  return key;
}

export interface GeminiClientLike {
  models: {
    generateContent: (params: {
      model: string;
      contents: string;
      config?: {
        abortSignal?: AbortSignal;
        systemInstruction?: string;
        responseMimeType?: string;
        thinkingConfig?: {
          thinkingLevel: ThinkingLevel;
        };
      };
    }) => Promise<{
      text?: string;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        totalTokenCount?: number;
      };
    }>;
  };
}

function createServerGeminiClient(apiKey: string): GeminiClientLike {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function sanitizeErrorText(raw: string): string {
  return raw
    .replace(/AIza[0-9A-Za-z_-]{6,}/g, '[REDACTED_KEY]')
    .replace(/sk-[0-9A-Za-z_-]{6,}/g, '[REDACTED_KEY]')
    .replace(/key=[^&\s"']+/gi, 'key=[REDACTED]')
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, 300);
}

export function extractRetryAfterSeconds(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const errObj = err as {
    retryAfterSeconds?: unknown;
    headers?: unknown;
    response?: { headers?: unknown };
    message?: unknown;
  };

  if (typeof errObj.retryAfterSeconds === 'number' && Number.isFinite(errObj.retryAfterSeconds) && errObj.retryAfterSeconds > 0) {
    return Math.ceil(errObj.retryAfterSeconds);
  }

  const readHeader = (headersLike: unknown, headerName: string): string | null => {
    if (!headersLike || typeof headersLike !== 'object') return null;
    if (typeof (headersLike as { get?: unknown }).get === 'function') {
      const val = (headersLike as { get: (k: string) => string | null }).get(headerName);
      return val ? String(val) : null;
    }
    const rec = headersLike as Record<string, unknown>;
    for (const [k, v] of Object.entries(rec)) {
      if (k.toLowerCase() === headerName.toLowerCase() && typeof v === 'string') {
        return v;
      }
    }
    return null;
  };

  const headerRaw =
    readHeader(errObj.headers, 'retry-after') ??
    readHeader(errObj.response?.headers, 'retry-after');

  if (headerRaw) {
    const asNumber = Number(headerRaw.trim());
    if (Number.isFinite(asNumber) && asNumber > 0) {
      return Math.ceil(asNumber);
    }
    const parsedDate = Date.parse(headerRaw);
    if (Number.isFinite(parsedDate)) {
      const deltaSec = Math.ceil((parsedDate - Date.now()) / 1000);
      if (deltaSec > 0) return deltaSec;
    }
  }

  if (typeof errObj.message === 'string') {
    const match = errObj.message.match(/retry[- ]after[:\s]+(\d+)/i);
    if (match?.[1]) {
      const sec = Number(match[1]);
      if (Number.isFinite(sec) && sec > 0) return Math.ceil(sec);
    }
  }

  return null;
}

export function classifyGeminiError(err: unknown): {
  status: number;
  code: AiProviderErrorCode;
  message: string;
  upstreamStatus?: number;
  retryable: boolean;
  retryAfterSeconds: number | null;
} {
  const errObj = (err && typeof err === 'object' ? err : {}) as {
    name?: string;
    message?: string;
    status?: number;
    code?: string | number;
    cause?: { code?: string; message?: string };
  };
  const rawMessage = err instanceof Error ? err.message : String(err);
  const causeMsg = errObj.cause?.message ?? '';
  const causeCode = errObj.cause?.code ?? '';
  const combined = `${rawMessage} ${causeMsg} ${causeCode}`.trim();
  const lower = combined.toLowerCase();
  const upstreamStatus = typeof errObj.status === 'number' ? errObj.status : undefined;
  const retryAfterSeconds = extractRetryAfterSeconds(err);

  console.error(
    '[AI Bridge Error]',
    JSON.stringify({
      name: errObj.name ?? 'Error',
      upstreamStatus: upstreamStatus ?? null,
      causeCode: causeCode || null,
      retryAfterSeconds,
      message: sanitizeErrorText(combined),
    }),
  );

  // Use HTTP status codes that are never replaced with HTML by the reverse proxy
  // (proxy intercepts 403/502/503/504 and replaces JSON responses with warmup/forbidden HTML).
  if (
    errObj.name === 'AbortError' ||
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('etimedout')
  ) {
    return {
      status: 408,
      code: 'TIMEOUT',
      upstreamStatus,
      retryable: false,
      retryAfterSeconds: null,
      message: 'Gemini request timed out. Try again or increase request timeout.',
    };
  }
  if (
    upstreamStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota')
  ) {
    const retryNote = retryAfterSeconds ? ` Respecting Retry-After: ${retryAfterSeconds}s.` : '';
    return {
      status: 429,
      code: 'QUOTA_EXHAUSTED',
      upstreamStatus: upstreamStatus ?? 429,
      retryable: false,
      retryAfterSeconds,
      message: `Google Gemini Free Tier quota or rate limit reached.${retryNote} AI processing is paused to keep costs at Rp0.`,
    };
  }
  if (
    upstreamStatus === 401 ||
    upstreamStatus === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return {
      status: 401,
      code: 'INVALID_API_KEY',
      upstreamStatus: upstreamStatus ?? 403,
      retryable: false,
      retryAfterSeconds: null,
      message:
        'Gemini API key was rejected or lacks permission. Verify GEMINI_API_KEY in server configuration or switch to Mock AI.',
    };
  }
  if (upstreamStatus === 404 || lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      upstreamStatus: 404,
      retryable: false,
      retryAfterSeconds: null,
      message: `Selected Gemini model was not found. Use verified Rp0 model ${DEFAULT_FREE_MODEL}.`,
    };
  }
  if (
    upstreamStatus === 503 ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand')
  ) {
    return {
      status: 500,
      code: 'RATE_LIMITED',
      upstreamStatus: upstreamStatus ?? 503,
      retryable: true,
      retryAfterSeconds,
      message: `Gemini Free Tier service temporarily busy (high demand): ${sanitizeErrorText(rawMessage)}`,
    };
  }
  if (
    lower.includes('fetch failed') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('socket')
  ) {
    return {
      status: 500,
      code: 'NETWORK_ERROR',
      upstreamStatus,
      retryable: true,
      retryAfterSeconds: null,
      message: `Upstream network error contacting Gemini API: ${sanitizeErrorText(combined)}`,
    };
  }

  return {
    status: 500,
    code: 'PROVIDER_ERROR',
    upstreamStatus,
    retryable: false,
    retryAfterSeconds: null,
    message: `Gemini API request failed upstream${upstreamStatus ? ` (HTTP ${upstreamStatus})` : ''}: ${sanitizeErrorText(rawMessage)}`,
  };
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runAttemptWithAbort<T>(
  attemptFn: (signal: AbortSignal) => Promise<T>,
  attemptTimeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('Request timeout exceeded'));
    }, attemptTimeoutMs);
  });
  try {
    return await Promise.race([attemptFn(controller.signal), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface RetryExecutionResult<T> {
  value: T;
  attempts: number;
}

/**
 * Bounded retry executor:
 * - HTTP 503 / NETWORK_ERROR: max 3 total attempts (initial + 2 retries) with exponential backoff + jitter.
 * - HTTP 429: respects Retry-After if bounded (<= 2s and 1 bounded retry), otherwise stops immediately without infinite loop.
 * - 401/403 Invalid API key & 404 Model Not Found: zero retries.
 */
async function callGeminiWithRetry<T>(
  attemptFn: (signal: AbortSignal) => Promise<T>,
  totalTimeoutMs: number,
  options?: {
    sleepFn?: (ms: number) => Promise<void>;
    maxAttempts?: number;
    baseBackoffMs?: number;
    maxJitterMs?: number;
  },
): Promise<RetryExecutionResult<T>> {
  const safeTotalMs = Math.max(3_000, Math.min(60_000, totalTimeoutMs));
  const deadline = Date.now() + safeTotalMs;
  const maxAttempts = Math.min(MAX_TRANSIENT_ATTEMPTS, Math.max(1, options?.maxAttempts ?? MAX_TRANSIENT_ATTEMPTS));
  const sleepFn = options?.sleepFn ?? defaultSleep;
  const baseBackoffMs = options?.baseBackoffMs ?? 450;
  const maxJitterMs = options?.maxJitterMs ?? 350;
  let used429Retry = false;
  let attempts = 0;

  for (let attemptIndex = 0; attemptIndex < maxAttempts; attemptIndex += 1) {
    attempts = attemptIndex + 1;
    const remaining = deadline - Date.now();
    if (remaining <= 500) {
      const timeoutErr = new Error('Request timeout exceeded');
      timeoutErr.name = 'AbortError';
      throw timeoutErr;
    }

    try {
      const value = await runAttemptWithAbort(attemptFn, remaining);
      return { value, attempts };
    } catch (err) {
      const classified = classifyGeminiError(err);
      const timeLeftAfter = deadline - Date.now();
      const canRetry429Once =
        classified.code === 'QUOTA_EXHAUSTED' &&
        !used429Retry &&
        classified.retryAfterSeconds !== null &&
        classified.retryAfterSeconds <= 2 &&
        attemptIndex + 1 < maxAttempts &&
        timeLeftAfter > classified.retryAfterSeconds * 1000 + 600;

      if (canRetry429Once) {
        used429Retry = true;
        const waitMs = Math.max(baseBackoffMs, classified.retryAfterSeconds! * 1000);
        await sleepFn(waitMs);
        continue;
      }

      if (!classified.retryable || attemptIndex + 1 >= maxAttempts || timeLeftAfter < 600) {
        if (err && typeof err === 'object') {
          (err as { _bridgeAttempts?: number })._bridgeAttempts = attempts;
        }
        throw err;
      }

      const expDelay = baseBackoffMs * Math.pow(2, attemptIndex);
      const jitter = maxJitterMs > 0 ? Math.floor(Math.random() * maxJitterMs) : 0;
      const cappedDelay = Math.min(expDelay + jitter, Math.max(100, timeLeftAfter - 400));
      await sleepFn(cappedDelay);
    }
  }

  throw new Error('Gemini retry budget exhausted');
}

function buildServerMockFallbackText(params: {
  employeeId?: string;
  actionType?: string;
  prompt: string;
  reason: string;
}): string {
  const empLabel = params.employeeId ? `Employee ${params.employeeId}` : 'AI Employee';
  const payload = {
    isMockSimulated: true,
    mockLabel: 'MOCK / SIMULATED',
    warning:
      'SIMULATED / MOCK OUTPUT ONLY — NOT VERIFIED RESEARCH OR REAL GEMINI API OUTPUT.',
    fallbackReason: params.reason,
    planSummary: `[MOCK / SIMULATED] ${empLabel} (${params.actionType ?? 'execute_task'}) generated offline simulated deliverable.`,
    progressReport: '[MOCK / SIMULATED] Offline simulation completed without online Gemini token spend.',
    deliverableOutput: [
      `[MOCK / SIMULATED — Rp0 Offline Fallback]`,
      `Actor: ${empLabel}`,
      `Reason: ${params.reason}`,
      'Note: Simulated output must NEVER be treated as verified market facts.',
      `Prompt preview: ${params.prompt.slice(0, 120)}`,
    ].join('\n'),
    memoryLesson: '[MOCK / SIMULATED] Simulated run preserved local workflow integrity.',
  };
  return JSON.stringify(payload, null, 2);
}

interface BridgeRuntimeState {
  activeProvider: AiProviderKind;
  activeModel: FreeGeminiModelId;
  providerConnection: 'Connected' | 'Mock Offline' | 'Disconnected';
  geminiFreeTierStatus: GeminiFreeTierStatus;
  allowMockFallback: boolean;
  isPaused: boolean;
  pauseReason: string | null;
  retryAfterUntil: number | null;
  dailyWindowDate: string;
  requestsToday: number;
  tokensToday: number;
  perEmployeeToday: Record<string, number>;
  recentRequestTimestamps: number[];
  activeConcurrency: number;
  maxRequestsPerDay: number;
  maxRequestsPerMinute: number;
  maxRequestsPerEmployeePerDay: number;
  maxTokensPerDay: number;
  maxConcurrency: number;
  failedRequestCount: number;
  recentFailedTasks: AiBridgeFailedTaskEntry[];
  lastError: string | null;
  updatedAt: number;
}

export interface CreateAiBridgeOptions {
  apiKeyProvider?: () => string | null;
  geminiClientFactory?: (apiKey: string) => GeminiClientLike;
  sleepFn?: (ms: number) => Promise<void>;
  baseBackoffMs?: number;
  maxJitterMs?: number;
  initialProvider?: AiProviderKind;
  initialAllowMockFallback?: boolean;
  desktopToken?: string;
}

function todayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function createAiBridgeApp(options: CreateAiBridgeOptions = {}): {
  app: Express;
  getBridgeSnapshot: () => AiBridgeStatusSnapshot;
  resetBridgeStateForTest: () => void;
  setActivePort: (boundPort: number) => void;
} {
  const apiKeyProvider = options.apiKeyProvider ?? (() => getConfiguredApiKey());
  const geminiClientFactory = options.geminiClientFactory ?? createServerGeminiClient;

  const createInitialState = (): BridgeRuntimeState => {
    const hasKey = Boolean(apiKeyProvider());
    const initialProvider = options.initialProvider ?? 'gemini_free';
    return {
      activeProvider: initialProvider,
      activeModel: DEFAULT_FREE_MODEL,
      providerConnection: initialProvider === 'mock_local' ? 'Mock Offline' : 'Disconnected',
      geminiFreeTierStatus: hasKey ? 'Unverified' : 'Unavailable',
      allowMockFallback: options.initialAllowMockFallback ?? false,
      isPaused: false,
      pauseReason: null,
      retryAfterUntil: null,
      dailyWindowDate: todayKey(),
      requestsToday: 0,
      tokensToday: 0,
      perEmployeeToday: {},
      recentRequestTimestamps: [],
      activeConcurrency: 0,
      maxRequestsPerDay: DEFAULT_ZERO_COST_QUOTA.maxRequestsPerDay,
      maxRequestsPerMinute: DEFAULT_ZERO_COST_QUOTA.maxRequestsPerMinute,
      maxRequestsPerEmployeePerDay: DEFAULT_ZERO_COST_QUOTA.maxRequestsPerEmployeePerDay,
      maxTokensPerDay: DEFAULT_ZERO_COST_QUOTA.maxTokensPerDay,
      maxConcurrency: DEFAULT_ZERO_COST_QUOTA.maxConcurrency,
      failedRequestCount: 0,
      recentFailedTasks: [],
      lastError: null,
      updatedAt: Date.now(),
    };
  };

  let bridge = createInitialState();

  const normalizeWindow = (now = Date.now()) => {
    const today = todayKey(now);
    const oneMinuteAgo = now - 60_000;
    bridge.recentRequestTimestamps = bridge.recentRequestTimestamps.filter((ts) => ts >= oneMinuteAgo);
    if (bridge.dailyWindowDate !== today) {
      bridge.dailyWindowDate = today;
      bridge.requestsToday = 0;
      bridge.tokensToday = 0;
      bridge.perEmployeeToday = {};
    }
    if (bridge.retryAfterUntil && now >= bridge.retryAfterUntil && bridge.isPaused && /retry-after/i.test(bridge.pauseReason ?? '')) {
      bridge.retryAfterUntil = null;
    }
  };

  const recordFailedEntry = (params: {
    employeeId?: string;
    actionType?: string;
    code: AiProviderErrorCode;
    message: string;
  }) => {
    bridge.failedRequestCount += 1;
    bridge.lastError = params.message;
    const entry: AiBridgeFailedTaskEntry = {
      id: `bfail_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      employeeId: params.employeeId,
      actionType: params.actionType,
      code: params.code,
      message: sanitizeErrorText(params.message),
      occurredAt: Date.now(),
      retryCount: 0,
      resolved: false,
    };
    bridge.recentFailedTasks = [entry, ...bridge.recentFailedTasks].slice(0, 25);
    bridge.updatedAt = Date.now();
  };

  const getBridgeSnapshot = (): AiBridgeStatusSnapshot => {
    normalizeWindow();
    const apiKeyConfigured = Boolean(apiKeyProvider());
    if (!apiKeyConfigured && bridge.geminiFreeTierStatus === 'Verified') {
      bridge.geminiFreeTierStatus = 'Unverified';
    }
    if (!apiKeyConfigured && bridge.geminiFreeTierStatus === 'Unverified') {
      bridge.geminiFreeTierStatus = 'Unavailable';
    }

    const retriableFailedCount = bridge.recentFailedTasks.filter((t) => !t.resolved).length;
    const mockAiStatus: AiBridgeStatusSnapshot['mockAiStatus'] =
      bridge.activeProvider === 'mock_local'
        ? 'Active'
        : bridge.allowMockFallback
          ? 'Fallback Ready'
          : 'Standby';

    const providerConnection: AiBridgeStatusSnapshot['providerConnection'] =
      bridge.activeProvider === 'mock_local'
        ? 'Mock Offline'
        : bridge.geminiFreeTierStatus === 'Verified' && apiKeyConfigured
          ? 'Connected'
          : 'Disconnected';

    return {
      zeroCostMode: ZERO_COST_MODE,
      activeProvider: bridge.activeProvider,
      activeModel: bridge.activeModel,
      providerConnection,
      apiKeyConfigured,
      geminiFreeTierStatus: bridge.geminiFreeTierStatus,
      allowMockFallback: bridge.allowMockFallback,
      isPaused: bridge.isPaused,
      pauseReason: bridge.pauseReason,
      requestsToday: bridge.requestsToday,
      maxRequestsPerDay: bridge.maxRequestsPerDay,
      requestsLastMinute: bridge.recentRequestTimestamps.length,
      maxRequestsPerMinute: bridge.maxRequestsPerMinute,
      tokensToday: bridge.tokensToday,
      maxTokensPerDay: bridge.maxTokensPerDay,
      activeConcurrency: bridge.activeConcurrency,
      maxConcurrency: bridge.maxConcurrency,
      queueLength: retriableFailedCount,
      failedRequestCount: bridge.failedRequestCount,
      retriableFailedCount,
      recentFailedTasks: bridge.recentFailedTasks,
      mockAiStatus,
      lastError: bridge.lastError,
      freeTierQuotaNotice: FREE_TIER_QUOTA_NOTICE,
      updatedAt: bridge.updatedAt,
    };
  };

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const desktopToken = options.desktopToken ?? process.env.VO_DESKTOP_TOKEN?.trim() ?? '';
  const isDesktopMode = Boolean(desktopToken || process.env.VO_DESKTOP_MODE === '1' || process.env.VO_LOCAL_ONLY === '1');
  const isLocalOnly = process.env.VO_LOCAL_ONLY === '1' || Boolean(desktopToken);
  const runtimeMode: 'installer' | 'portable' | 'web' = !isDesktopMode
    ? 'web'
    : process.env.VO_PORTABLE_MODE === '1'
      ? 'portable'
      : 'installer';
  let activePort = PORT;

  // Strict CORS + Desktop Session Token verification for local sidecar protection
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.header('origin');
    if (origin && isDesktopMode) {
      if (!DESKTOP_ALLOWED_ORIGINS.has(origin)) {
        res.status(403).json({
          ok: false,
          code: 'FORBIDDEN_ORIGIN',
          message: 'Origin is not authorized to access local Virtual Office desktop backend.',
        });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-VO-Desktop-Token');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    // Minimal readiness probe remains available on loopback for Tauri startup health poll
    if (req.path === '/ai/health') {
      next();
      return;
    }

    if (desktopToken) {
      const provided = req.header('x-vo-desktop-token');
      if (!constantTimeTokenMatch(desktopToken, provided)) {
        res.status(401).json({
          ok: false,
          code: 'UNAUTHORIZED_DESKTOP_CLIENT',
          message: 'Valid X-VO-Desktop-Token header is required for local desktop backend calls.',
        });
        return;
      }
    }

    next();
  });

  // Safe local desktop runtime & memory telemetry (never exposes secrets or env keys)
  app.get('/api/desktop/metrics', (_req, res) => {
    const mem = process.memoryUsage();
    res.json({
      ok: true,
      pid: process.pid,
      uptimeSec: Math.round(process.uptime()),
      port: activePort,
      localOnly: isLocalOnly,
      desktopMode: isDesktopMode,
      runtimeMode,
      memory: {
        rssBytes: mem.rss,
        heapTotalBytes: mem.heapTotal,
        heapUsedBytes: mem.heapUsed,
        externalBytes: mem.external,
        arrayBuffersBytes: mem.arrayBuffers ?? 0,
      },
    });
  });

  // Health & safe configuration metadata (NEVER returns GEMINI_API_KEY)
  app.get('/api/ai/health', (_req, res) => {
    const snap = getBridgeSnapshot();
    res.json({
      ok: true,
      status: 'ready',
      zeroCostMode: ZERO_COST_MODE,
      provider: snap.activeProvider,
      activeProvider: snap.activeProvider,
      activeModel: snap.activeModel,
      geminiFreeTierStatus: snap.geminiFreeTierStatus,
      hasApiKey: snap.apiKeyConfigured,
      isPaused: snap.isPaused,
      port: activePort,
      localOnly: isLocalOnly,
      desktopMode: isDesktopMode,
      runtimeMode,
      endpointBase: '/api/ai',
      supportedFreeModels: Array.from(FREE_MODEL_ALLOWLIST),
      defaultModel: DEFAULT_FREE_MODEL,
    });
  });

  // Full AI Bridge status snapshot (zero secret exposure)
  app.get('/api/ai/bridge/status', (_req, res) => {
    res.json({
      ok: true,
      bridge: getBridgeSnapshot(),
    });
  });

  app.post('/api/ai/bridge/pause', (req, res) => {
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 240)
        : 'AI processing paused manually from AI Bridge.';
    bridge.isPaused = true;
    bridge.pauseReason = reason;
    bridge.updatedAt = Date.now();
    res.json({ ok: true, bridge: getBridgeSnapshot() });
  });

  app.post('/api/ai/bridge/resume', (_req, res) => {
    bridge.isPaused = false;
    bridge.pauseReason = null;
    bridge.retryAfterUntil = null;
    bridge.updatedAt = Date.now();
    res.json({ ok: true, bridge: getBridgeSnapshot() });
  });

  app.post('/api/ai/bridge/provider', (req, res) => {
    const check = validateProviderForZeroCost(req.body?.providerKind ?? req.body?.provider);
    if (!check.ok) {
      recordFailedEntry({
        code: 'FORBIDDEN_PROVIDER_BLOCKED',
        message: check.message,
      });
      res.status(400).json({
        ok: false,
        code: check.code,
        message: check.message,
        bridge: getBridgeSnapshot(),
      });
      return;
    }

    bridge.activeProvider = check.providerId;
    bridge.providerConnection = check.providerId === 'mock_local' ? 'Mock Offline' : bridge.geminiFreeTierStatus === 'Verified' ? 'Connected' : 'Disconnected';
    bridge.updatedAt = Date.now();
    res.json({
      ok: true,
      bridge: getBridgeSnapshot(),
    });
  });

  app.post('/api/ai/bridge/config', (req, res) => {
    if (req.body?.providerKind !== undefined || req.body?.provider !== undefined) {
      const pCheck = validateProviderForZeroCost(req.body?.providerKind ?? req.body?.provider);
      if (!pCheck.ok) {
        res.status(400).json({
          ok: false,
          code: pCheck.code,
          message: pCheck.message,
          bridge: getBridgeSnapshot(),
        });
        return;
      }
      bridge.activeProvider = pCheck.providerId;
    }

    if (req.body?.modelId !== undefined || req.body?.model !== undefined) {
      const mCheck = validateModelForZeroCost(req.body?.modelId ?? req.body?.model);
      if (!mCheck.ok) {
        res.status(400).json({
          ok: false,
          code: mCheck.code,
          message: mCheck.message,
          bridge: getBridgeSnapshot(),
        });
        return;
      }
      bridge.activeModel = mCheck.modelId;
    }

    if (typeof req.body?.maxRequestsPerDay === 'number') {
      bridge.maxRequestsPerDay = Math.max(1, Math.min(1500, Math.round(req.body.maxRequestsPerDay)));
    }
    if (typeof req.body?.maxRequestsPerMinute === 'number') {
      bridge.maxRequestsPerMinute = Math.max(1, Math.min(30, Math.round(req.body.maxRequestsPerMinute)));
    }
    if (typeof req.body?.maxRequestsPerEmployeePerDay === 'number') {
      bridge.maxRequestsPerEmployeePerDay = Math.max(1, Math.min(500, Math.round(req.body.maxRequestsPerEmployeePerDay)));
    }
    if (typeof req.body?.maxTokensPerDay === 'number') {
      bridge.maxTokensPerDay = Math.max(1000, Math.min(2_000_000, Math.round(req.body.maxTokensPerDay)));
    }
    if (typeof req.body?.maxConcurrency === 'number') {
      bridge.maxConcurrency = Math.max(1, Math.min(6, Math.round(req.body.maxConcurrency)));
    }
    if (typeof req.body?.allowMockFallback === 'boolean') {
      bridge.allowMockFallback = req.body.allowMockFallback;
    }
    bridge.updatedAt = Date.now();
    res.json({ ok: true, bridge: getBridgeSnapshot() });
  });

  app.post('/api/ai/bridge/retry-failed', (_req, res) => {
    const pending = bridge.recentFailedTasks.filter((t) => !t.resolved);
    bridge.recentFailedTasks = bridge.recentFailedTasks.map((t) => ({
      ...t,
      retryCount: t.resolved ? t.retryCount : t.retryCount + 1,
      resolved: true,
    }));
    bridge.lastError = null;
    bridge.updatedAt = Date.now();
    res.json({
      ok: true,
      clearedFailedCount: pending.length,
      bridge: getBridgeSnapshot(),
    });
  });

  // Connection verification endpoint
  app.post('/api/ai/check-connection', async (req, res) => {
    const providerCheck = validateProviderForZeroCost(req.body?.provider ?? bridge.activeProvider);
    if (!providerCheck.ok) {
      recordFailedEntry({ code: providerCheck.code, message: providerCheck.message });
      res.status(400).json({
        connected: false,
        hasApiKey: Boolean(apiKeyProvider()),
        code: providerCheck.code,
        geminiFreeTierStatus: bridge.geminiFreeTierStatus,
        message: providerCheck.message,
      });
      return;
    }

    const modelCheck = validateModelForZeroCost(req.body?.model ?? DEFAULT_FREE_MODEL);
    const apiKey = apiKeyProvider();
    if (!modelCheck.ok) {
      recordFailedEntry({ code: modelCheck.code, message: modelCheck.message });
      res.status(400).json({
        connected: false,
        hasApiKey: Boolean(apiKey),
        code: modelCheck.code,
        geminiFreeTierStatus: bridge.geminiFreeTierStatus,
        message: modelCheck.message,
      });
      return;
    }

    const requestedModel = modelCheck.modelId;

    if (providerCheck.providerId === 'mock_local') {
      bridge.providerConnection = 'Mock Offline';
      bridge.updatedAt = Date.now();
      res.json({
        connected: true,
        hasApiKey: Boolean(apiKey),
        providerKind: 'mock_local',
        modelId: requestedModel,
        geminiFreeTierStatus: apiKey ? bridge.geminiFreeTierStatus : 'Unavailable',
        zeroCostMode: ZERO_COST_MODE,
        latencyMs: 2,
        message: `Local Mock AI active offline (${requestedModel} simulation, Rp0).`,
      });
      return;
    }

    if (!apiKey) {
      bridge.geminiFreeTierStatus = 'Unavailable';
      bridge.providerConnection = 'Disconnected';
      bridge.updatedAt = Date.now();
      res.json({
        connected: false,
        hasApiKey: false,
        providerKind: 'gemini_free',
        modelId: requestedModel,
        geminiFreeTierStatus: 'Unavailable',
        zeroCostMode: ZERO_COST_MODE,
        code: 'MISSING_API_KEY',
        message:
          'GEMINI_API_KEY is not configured in server environment / Secrets. Switch to Mock AI for Rp0 offline simulation.',
      });
      return;
    }

    try {
      const ai = geminiClientFactory(apiKey);
      const started = Date.now();
      const { value: response } = await callGeminiWithRetry(
        (signal) =>
          ai.models.generateContent({
            model: requestedModel,
            contents: 'Reply concisely with OK.',
            config: {
              abortSignal: signal,
              thinkingConfig: {
                thinkingLevel: ThinkingLevel.MINIMAL,
              },
            },
          }),
        18_000,
        {
          sleepFn: options.sleepFn,
          baseBackoffMs: options.baseBackoffMs,
          maxJitterMs: options.maxJitterMs,
        },
      );
      const latencyMs = Date.now() - started;
      const connected = Boolean(response.text !== undefined);
      bridge.geminiFreeTierStatus = connected ? 'Verified' : 'Unverified';
      bridge.providerConnection = connected ? 'Connected' : 'Disconnected';
      bridge.lastError = null;
      bridge.updatedAt = Date.now();
      res.json({
        connected,
        hasApiKey: true,
        providerKind: 'gemini_free',
        modelId: requestedModel,
        geminiFreeTierStatus: bridge.geminiFreeTierStatus,
        zeroCostMode: ZERO_COST_MODE,
        latencyMs,
        message: `Verified Google Gemini Free Tier (${requestedModel}) in ${latencyMs}ms. Free Tier quota limits apply.`,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      bridge.geminiFreeTierStatus = 'Unavailable';
      bridge.providerConnection = 'Disconnected';
      recordFailedEntry({ code: classified.code, message: classified.message });
      if (classified.code === 'QUOTA_EXHAUSTED') {
        bridge.isPaused = true;
        bridge.pauseReason = classified.message;
        if (classified.retryAfterSeconds) {
          bridge.retryAfterUntil = Date.now() + classified.retryAfterSeconds * 1000;
          res.setHeader('Retry-After', String(classified.retryAfterSeconds));
        }
      }
      res.status(classified.status).json({
        connected: false,
        hasApiKey: true,
        providerKind: 'gemini_free',
        modelId: requestedModel,
        geminiFreeTierStatus: 'Unavailable',
        zeroCostMode: ZERO_COST_MODE,
        code: classified.code,
        retryAfterSeconds: classified.retryAfterSeconds,
        upstreamStatus: classified.upstreamStatus ?? null,
        message: classified.message,
      });
    }
  });

  // Server-side AI Bridge execution endpoint (Zero-Cost Guard + Quota + Retry + Gemini Free Tier / Mock AI)
  app.post('/api/ai/generate', async (req, res) => {
    const now = Date.now();
    normalizeWindow(now);

    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim().slice(0, 80) : undefined;
    const roleTier = typeof req.body?.roleTier === 'string' ? req.body.roleTier.trim() : undefined;
    const actionType = typeof req.body?.actionType === 'string' ? req.body.actionType.trim() : undefined;

    if (roleTier === 'owner') {
      res.status(400).json({
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Owner role is a human authority and cannot be executed as an AI employee.',
      });
      return;
    }

    const requestedProvider = req.body?.provider ?? req.body?.providerKind ?? bridge.activeProvider;
    const providerCheck = validateProviderForZeroCost(requestedProvider);
    if (!providerCheck.ok) {
      recordFailedEntry({
        employeeId,
        actionType,
        code: providerCheck.code,
        message: providerCheck.message,
      });
      res.status(400).json({
        ok: false,
        code: providerCheck.code,
        zeroCostMode: ZERO_COST_MODE,
        message: providerCheck.message,
      });
      return;
    }

    const modelCheck = validateModelForZeroCost(req.body?.model ?? bridge.activeModel);
    if (!modelCheck.ok) {
      recordFailedEntry({
        employeeId,
        actionType,
        code: modelCheck.code,
        message: modelCheck.message,
      });
      res.status(400).json({
        ok: false,
        code: modelCheck.code,
        zeroCostMode: ZERO_COST_MODE,
        message: modelCheck.message,
      });
      return;
    }
    const model = modelCheck.modelId;

    const systemInstruction =
      typeof req.body?.systemInstruction === 'string' ? req.body.systemInstruction.slice(0, 12_000) : '';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.slice(0, 24_000) : '';
    if (!prompt.trim()) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Prompt payload is required.',
      });
      return;
    }

    const allowMockFallback =
      typeof req.body?.allowMockFallback === 'boolean'
        ? req.body.allowMockFallback
        : bridge.allowMockFallback;

    // Enforce Pause & Cooldown on Bridge
    if (bridge.isPaused) {
      const msg = bridge.pauseReason || 'AI Bridge is paused. Resume manually before executing requests.';
      res.status(400).json({
        ok: false,
        code: 'PAUSED',
        retryAfterSeconds: bridge.retryAfterUntil
          ? Math.max(1, Math.ceil((bridge.retryAfterUntil - now) / 1000))
          : null,
        message: msg,
      });
      return;
    }

    // Enforce Concurrency Limit
    if (bridge.activeConcurrency >= bridge.maxConcurrency) {
      const msg = `AI Bridge concurrency limit reached (${bridge.activeConcurrency}/${bridge.maxConcurrency}).`;
      recordFailedEntry({ employeeId, actionType, code: 'RATE_LIMITED', message: msg });
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        message: msg,
      });
      return;
    }

    // Enforce Company Daily Request Cap
    if (bridge.requestsToday >= bridge.maxRequestsPerDay) {
      const msg = `Free Tier daily company cap reached (${bridge.requestsToday}/${bridge.maxRequestsPerDay}). Bridge paused at Rp0.`;
      bridge.isPaused = true;
      bridge.pauseReason = msg;
      recordFailedEntry({ employeeId, actionType, code: 'QUOTA_EXHAUSTED', message: msg });
      res.status(429).json({
        ok: false,
        code: 'QUOTA_EXHAUSTED',
        message: msg,
      });
      return;
    }

    // Enforce Daily Token Limit
    if (bridge.tokensToday >= bridge.maxTokensPerDay) {
      const msg = `Daily token budget limit reached (${bridge.tokensToday}/${bridge.maxTokensPerDay} tokens). Bridge paused at Rp0.`;
      bridge.isPaused = true;
      bridge.pauseReason = msg;
      recordFailedEntry({ employeeId, actionType, code: 'QUOTA_EXHAUSTED', message: msg });
      res.status(429).json({
        ok: false,
        code: 'QUOTA_EXHAUSTED',
        message: msg,
      });
      return;
    }

    // Enforce Per-Employee Daily Cap
    if (employeeId) {
      const empCount = bridge.perEmployeeToday[employeeId] ?? 0;
      if (empCount >= bridge.maxRequestsPerEmployeePerDay) {
        const msg = `Employee "${employeeId}" daily cap reached (${empCount}/${bridge.maxRequestsPerEmployeePerDay}).`;
        recordFailedEntry({ employeeId, actionType, code: 'QUOTA_EXHAUSTED', message: msg });
        res.status(429).json({
          ok: false,
          code: 'QUOTA_EXHAUSTED',
          message: msg,
        });
        return;
      }
    }

    // Enforce RPM Cap
    if (bridge.recentRequestTimestamps.length >= bridge.maxRequestsPerMinute) {
      const msg = `Free Tier per-minute rate limit reached (${bridge.recentRequestTimestamps.length}/${bridge.maxRequestsPerMinute} RPM).`;
      recordFailedEntry({ employeeId, actionType, code: 'RATE_LIMITED', message: msg });
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        retryAfterSeconds: 15,
        message: msg,
      });
      return;
    }

    // Explicit offline Mock Provider path
    if (providerCheck.providerId === 'mock_local') {
      const mockText = buildServerMockFallbackText({
        employeeId,
        actionType,
        prompt,
        reason: 'Mock AI Provider explicitly selected (Rp0 offline mode).',
      });
      const promptTokens = Math.max(40, Math.round((systemInstruction.length + prompt.length) / 4));
      const outputTokens = Math.max(30, Math.round(mockText.length / 4));
      const totalTokens = promptTokens + outputTokens;

      bridge.requestsToday += 1;
      bridge.tokensToday += totalTokens;
      bridge.recentRequestTimestamps.push(Date.now());
      if (employeeId) {
        bridge.perEmployeeToday[employeeId] = (bridge.perEmployeeToday[employeeId] ?? 0) + 1;
      }
      bridge.updatedAt = Date.now();

      res.json({
        ok: true,
        providerUsed: 'mock_local',
        modelId: model,
        isMockSimulated: true,
        usedFallbackMock: false,
        mockLabel: 'MOCK / SIMULATED',
        zeroCostMode: ZERO_COST_MODE,
        text: mockText,
        durationMs: 2,
        attempts: 1,
        usage: {
          promptTokens,
          outputTokens,
          totalTokens,
        },
      });
      return;
    }

    const apiKey = apiKeyProvider();
    if (!apiKey) {
      bridge.geminiFreeTierStatus = 'Unavailable';
      bridge.providerConnection = 'Disconnected';
      const missingMsg =
        'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY in Secrets/env or enable/switch to Mock AI.';

      if (allowMockFallback) {
        const mockText = buildServerMockFallbackText({
          employeeId,
          actionType,
          prompt,
          reason: missingMsg,
        });
        const promptTokens = Math.max(40, Math.round((systemInstruction.length + prompt.length) / 4));
        const outputTokens = Math.max(30, Math.round(mockText.length / 4));
        const totalTokens = promptTokens + outputTokens;
        bridge.lastError = missingMsg;
        bridge.updatedAt = Date.now();
        res.json({
          ok: true,
          providerUsed: 'mock_local',
          modelId: model,
          isMockSimulated: true,
          usedFallbackMock: true,
          fallbackReason: missingMsg,
          mockLabel: 'MOCK / SIMULATED',
          zeroCostMode: ZERO_COST_MODE,
          text: mockText,
          durationMs: 2,
          attempts: 0,
          usage: {
            promptTokens,
            outputTokens,
            totalTokens,
          },
        });
        return;
      }

      recordFailedEntry({ employeeId, actionType, code: 'MISSING_API_KEY', message: missingMsg });
      res.status(401).json({
        ok: false,
        code: 'MISSING_API_KEY',
        geminiFreeTierStatus: 'Unavailable',
        zeroCostMode: ZERO_COST_MODE,
        message: missingMsg,
      });
      return;
    }

    const timeoutMs = typeof req.body?.timeoutMs === 'number' ? req.body.timeoutMs : 25_000;
    const thinkingLevel = resolveThinkingLevel(req.body?.thinkingLevel);
    const jsonMode = req.body?.jsonMode === true;

    bridge.activeConcurrency += 1;
    bridge.updatedAt = Date.now();

    try {
      const ai = geminiClientFactory(apiKey);
      const started = Date.now();
      const { value: response, attempts } = await callGeminiWithRetry(
        (signal) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              abortSignal: signal,
              systemInstruction: systemInstruction || undefined,
              responseMimeType: jsonMode ? 'application/json' : undefined,
              thinkingConfig: {
                thinkingLevel,
              },
            },
          }),
        timeoutMs,
        {
          sleepFn: options.sleepFn,
          baseBackoffMs: options.baseBackoffMs,
          maxJitterMs: options.maxJitterMs,
        },
      );

      const text = (response.text ?? '').trim();
      const usage = response.usageMetadata;
      const promptTokens = usage?.promptTokenCount ?? 0;
      const outputTokens = usage?.candidatesTokenCount ?? 0;
      const totalTokens = usage?.totalTokenCount ?? promptTokens + outputTokens;

      bridge.geminiFreeTierStatus = 'Verified';
      bridge.providerConnection = 'Connected';
      bridge.requestsToday += 1;
      bridge.tokensToday += totalTokens;
      bridge.recentRequestTimestamps.push(Date.now());
      if (employeeId) {
        bridge.perEmployeeToday[employeeId] = (bridge.perEmployeeToday[employeeId] ?? 0) + 1;
      }
      bridge.lastError = null;
      bridge.updatedAt = Date.now();

      res.json({
        ok: true,
        providerUsed: 'gemini_free',
        modelId: model,
        isMockSimulated: false,
        usedFallbackMock: false,
        geminiFreeTierStatus: 'Verified',
        zeroCostMode: ZERO_COST_MODE,
        text,
        durationMs: Date.now() - started,
        attempts,
        usage: {
          promptTokens,
          outputTokens,
          totalTokens,
        },
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      const attempts =
        err && typeof err === 'object' && typeof (err as { _bridgeAttempts?: unknown })._bridgeAttempts === 'number'
          ? (err as { _bridgeAttempts: number })._bridgeAttempts
          : 1;

      if (classified.code === 'INVALID_API_KEY' || classified.code === 'MODEL_NOT_FOUND') {
        bridge.geminiFreeTierStatus = 'Unavailable';
        bridge.providerConnection = 'Disconnected';
      }
      if (classified.code === 'QUOTA_EXHAUSTED') {
        bridge.isPaused = true;
        bridge.pauseReason = classified.message;
        if (classified.retryAfterSeconds) {
          bridge.retryAfterUntil = Date.now() + classified.retryAfterSeconds * 1000;
          res.setHeader('Retry-After', String(classified.retryAfterSeconds));
        }
      }

      recordFailedEntry({
        employeeId,
        actionType,
        code: classified.code,
        message: classified.message,
      });

      const fallbackEligible =
        allowMockFallback &&
        (classified.code === 'INVALID_API_KEY' ||
          classified.code === 'MODEL_NOT_FOUND' ||
          classified.code === 'NETWORK_ERROR');

      if (fallbackEligible) {
        const mockText = buildServerMockFallbackText({
          employeeId,
          actionType,
          prompt,
          reason: classified.message,
        });
        const promptTokens = Math.max(40, Math.round((systemInstruction.length + prompt.length) / 4));
        const outputTokens = Math.max(30, Math.round(mockText.length / 4));
        res.json({
          ok: true,
          providerUsed: 'mock_local',
          modelId: model,
          isMockSimulated: true,
          usedFallbackMock: true,
          fallbackReason: classified.message,
          mockLabel: 'MOCK / SIMULATED',
          geminiFreeTierStatus: bridge.geminiFreeTierStatus,
          zeroCostMode: ZERO_COST_MODE,
          text: mockText,
          durationMs: 3,
          attempts,
          usage: {
            promptTokens,
            outputTokens,
            totalTokens: promptTokens + outputTokens,
          },
        });
        return;
      }

      res.status(classified.status).json({
        ok: false,
        code: classified.code,
        attempts,
        retryAfterSeconds: classified.retryAfterSeconds,
        upstreamStatus: classified.upstreamStatus ?? null,
        geminiFreeTierStatus: bridge.geminiFreeTierStatus,
        zeroCostMode: ZERO_COST_MODE,
        message: classified.message,
      });
    } finally {
      bridge.activeConcurrency = Math.max(0, bridge.activeConcurrency - 1);
      bridge.updatedAt = Date.now();
    }
  });

  // Lawful, SSRF-hardened Shopee public URL inspector (never bypasses auth/captcha or fabricates metrics)
  app.post('/api/research/inspect-public-url', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim().slice(0, 1024) : '';
    const check = validateShopeeProductUrlServer(rawUrl);
    if (!check.valid || !check.parsed || !check.canonicalUrl) {
      res.status(400).json({ ok: false, message: check.error ?? 'URL produk Shopee tidak valid.' });
      return;
    }

    const parsed = check.parsed;
    const canonicalUrl = check.canonicalUrl;
    const shopId = check.shopId ?? null;
    const itemId = check.itemId ?? null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml',
        },
      });

      if (response.status >= 300 || !response.ok) {
        res.json({
          ok: true,
          available: false,
          canonicalUrl,
          shopId,
          itemId,
          statusCode: response.status,
          checkedAt: Date.now(),
          message: `Tidak tersedia / Belum diverifikasi (HTTP ${response.status} — Shopee membatasi pengambilan halaman publik otomatis tanpa API resmi). Gunakan input manual atau impor CSV Shopee Affiliate Dashboard.`,
        });
        return;
      }

      const rawText = await response.text();
      const htmlSlice = rawText.slice(0, 64_000);
      const titleTag = htmlSlice.match(/<title[^>]*>([^<]{1,250})<\/title>/i)?.[1]?.trim() ?? null;
      const ogTitle = extractMetaTag(htmlSlice, 'property', 'og:title');
      const ogDescription = extractMetaTag(htmlSlice, 'property', 'og:description');
      const productName = ogTitle || (titleTag && !/shopee|captcha|verify/i.test(titleTag) ? titleTag : null);

      if (!productName) {
        res.json({
          ok: true,
          available: false,
          canonicalUrl,
          shopId,
          itemId,
          statusCode: response.status,
          checkedAt: Date.now(),
          message:
            'Tidak tersedia / Belum diverifikasi (halaman publik tidak memuat metadata produk statis). Lengkapi melalui input manual atau impor CSV.',
        });
        return;
      }

      res.json({
        ok: true,
        available: true,
        canonicalUrl,
        shopId,
        itemId,
        statusCode: response.status,
        checkedAt: Date.now(),
        publicTitle: productName,
        publicDescription: ogDescription,
        message: 'Metadata publik ringan berhasil dibaca tanpa bypass autentikasi.',
      });
    } catch {
      res.json({
        ok: true,
        available: false,
        canonicalUrl,
        shopId,
        itemId,
        statusCode: null,
        checkedAt: Date.now(),
        message:
          'Tidak tersedia / Belum diverifikasi (koneksi ke halaman publik Shopee gagal atau timeout). Silakan isi data dari dashboard Shopee Affiliate / input manual.',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  app.get('/api/wallpaper/check-target', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, reachable: false, status: null, message: 'URL wajib diisi.' });
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ ok: false, reachable: false, status: null, message: 'Format URL tidak valid.' });
      return;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      res.status(400).json({ ok: false, reachable: false, status: null, message: 'Protokol harus HTTP/HTTPS.' });
      return;
    }
    const host = parsed.hostname.toLowerCase();
    const isPrivateIp =
      /^(10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.|\[::1\])/i.test(host);
    if (isPrivateIp && host !== '127.0.0.1' && host !== 'localhost') {
      res.status(400).json({ ok: false, reachable: false, status: null, message: 'Host privat tidak diizinkan.' });
      return;
    }
    try {
      const upstream = await fetch(parsed.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(4500),
      });
      const isAuthRedirect = upstream.status >= 300 && upstream.status < 400;
      const isOk = upstream.status >= 200 && upstream.status < 300;
      res.json({
        ok: true,
        reachable: isOk,
        requiresLogin: isAuthRedirect,
        status: upstream.status,
      });
    } catch {
      res.json({
        ok: true,
        reachable: false,
        requiresLogin: false,
        status: null,
      });
    }
  });

  app.get('/api/wallpaper/standalone.zip', async (req, res) => {
    try {
      const queryIdx = req.originalUrl.indexOf('?');
      const searchStr = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';
      const parsed = parseWallpaperConfigFromSearch(searchStr, DEFAULT_WALLPAPER_CONFIG);
      const standaloneConfig = { ...parsed.config, enabled: true };

      const distDir = resolveStaticDistDir();
      const distIndex = path.join(distDir, 'index.html');
      if (!fs.existsSync(distIndex) && process.env.VO_DISABLE_VITE !== '1') {
        const { build } = await import('vite');
        await build({ logLevel: 'silent' });
      }

      if (!fs.existsSync(distIndex)) {
        res.status(500).json({ ok: false, message: 'Gagal menyiapkan build standalone wallpaper.' });
        return;
      }

      const entries: ZipFileEntry[] = [];
      const collectDistFiles = (dir: string, relBase = '') => {
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, item.name);
          const rel = relBase ? `${relBase}/${item.name}` : item.name;
          if (item.isDirectory()) {
            collectDistFiles(full, rel);
          } else if (item.isFile() && !item.name.endsWith('.map')) {
            if (rel === 'index.html') {
              let html = fs.readFileSync(full, 'utf8');
              html = html
                .replace(/(src|href)="\/assets\//g, '$1="./assets/')
                .replace(/(src|href)="\/src\/assets\//g, '$1="./src/assets/')
                .replace(/\s+crossorigin(?:="[^"]*")?/g, '');
              const injectScript = `<script>window.__VO_STANDALONE_WALLPAPER__=${JSON.stringify(
                standaloneConfig,
              )};</script>`;
              html = html.includes('</head>')
                ? html.replace('</head>', `  ${injectScript}\n  </head>`)
                : `${injectScript}\n${html}`;
              entries.push({ name: 'index.html', content: html });
            } else {
              entries.push({ name: rel, content: new Uint8Array(fs.readFileSync(full)) });
            }
          }
        }
      };

      collectDistFiles(distDir);

      const baseUrlForMeta =
        typeof req.query.baseUrl === 'string' && req.query.baseUrl.trim()
          ? req.query.baseUrl.trim()
          : `${req.protocol}://${req.get('host') ?? 'localhost:3000'}`;

      entries.push({ name: 'LivelyInfo.json', content: buildLivelyInfoJson(baseUrlForMeta) });
      entries.push({
        name: 'LivelyProperties.json',
        content: buildLivelyPropertiesJson(standaloneConfig),
      });
      entries.push({
        name: 'project.json',
        content: buildWallpaperEngineProjectJson(standaloneConfig),
      });
      entries.push({
        name: 'README-PASANG-WALLPAPER.txt',
        content: buildWallpaperReadmeTxt(baseUrlForMeta, standaloneConfig),
      });

      const zipBytes = buildZipBytes(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="VirtualOffice-EtengWowi-LiveWallpaper.zip"',
      );
      res.setHeader('Content-Length', String(zipBytes.byteLength));
      res.send(Buffer.from(zipBytes));
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: sanitizeErrorText(err instanceof Error ? err.message : 'Gagal membuat paket ZIP.'),
      });
    }
  });

  // Always return clean JSON errors for any /api/* route (prevents Express HTML error pages)
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const errObj = (err && typeof err === 'object' ? err : {}) as { status?: number; message?: string; type?: string };
    if (errObj.type === 'entity.parse.failed' || errObj.status === 400) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Malformed JSON payload sent to AI endpoint.',
      });
      return;
    }
    res.status(500).json({
      ok: false,
      code: 'PROVIDER_ERROR',
      message: sanitizeErrorText(errObj.message ?? 'Unexpected AI server error.'),
    });
  });

  return {
    app,
    getBridgeSnapshot,
    resetBridgeStateForTest: () => {
      bridge = createInitialState();
    },
    setActivePort: (boundPort: number) => {
      activePort = boundPort;
    },
  };
}

export async function startServer(): Promise<void> {
  const { app, setActivePort } = createAiBridgeApp();
  const isLocalOnly = process.env.VO_LOCAL_ONLY === '1' || Boolean(process.env.VO_DESKTOP_TOKEN);
  const disableStatic = process.env.VO_DISABLE_STATIC === '1';
  const bindHost = isLocalOnly ? '127.0.0.1' : '0.0.0.0';
  const distDir = resolveStaticDistDir();

  if (disableStatic) {
    app.get('/', (_req, res) => {
      res.json({ ok: true, mode: 'desktop-sidecar-api', localOnly: isLocalOnly });
    });
  } else if (process.env.NODE_ENV === 'production') {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = app.listen(PORT, bindHost, () => {
    const addr = httpServer.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : PORT;
    setActivePort(actualPort);
    const distNotice = !disableStatic && fs.existsSync(distDir) ? ' (dist present)' : '';
    console.log(
      `Virtual Office server running at http://${bindHost}:${actualPort}${distNotice} [ZERO_COST_MODE=${ZERO_COST_MODE}] [LOCAL_ONLY=${isLocalOnly}]`,
    );
  });
  httpServer.requestTimeout = 90_000;

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Virtual Office server gracefully...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection]', sanitizeErrorText(String(reason)));
});

const isMainEntry =
  process.env.VO_SIDECAR_AUTOSTART === '1' ||
  (typeof import.meta?.url === 'string' &&
    Boolean(process.argv[1]) &&
    path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url)));

if (isMainEntry) {
  void startServer();
}
