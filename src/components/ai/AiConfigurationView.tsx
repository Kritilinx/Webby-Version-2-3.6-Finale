import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Cpu,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { DISABLED_UNVERIFIED_MODELS, FREE_GEMINI_MODEL_OPTIONS } from '../../ai/data/defaultAiState';
import { normalizeDailyUsageWindow } from '../../ai/logic/quotaManager';
import {
  AiBridgeStatusSnapshot,
  AiConfiguration,
  AiConnectionStatus,
  AiProviderKind,
  AiThinkingLevel,
  AiUsageStats,
  FreeGeminiModelId,
} from '../../ai/types';
import { DEFAULT_ZERO_COST_QUOTA, FREE_TIER_QUOTA_NOTICE, ZERO_COST_MODE } from '../../ai/zeroCostConfig';
import { formatTimeShort } from './AiStatusBadge';

interface AiConfigurationViewProps {
  config: AiConfiguration;
  connectionStatus: AiConnectionStatus;
  usageInput: AiUsageStats;
  queueLength: number;
  failedContentDraftCount: number;
  bridgeStatus: AiBridgeStatusSnapshot | null;
  isCheckingConnection: boolean;
  isRunningAction: boolean;
  onUpdateConfig: (patch: Partial<AiConfiguration>) => void;
  onCheckConnection: () => void;
  onPauseAi: (reason: string) => void;
  onResumeAi: () => void;
  onSwitchProvider: (providerKind: AiProviderKind) => void;
  onRetryFailedTasks: () => void;
  onRefreshBridgeStatus: () => void;
}

export const AiConfigurationView: React.FC<AiConfigurationViewProps> = ({
  config,
  connectionStatus,
  usageInput,
  queueLength,
  failedContentDraftCount,
  bridgeStatus,
  isCheckingConnection,
  isRunningAction,
  onUpdateConfig,
  onCheckConnection,
  onPauseAi,
  onResumeAi,
  onSwitchProvider,
  onRetryFailedTasks,
  onRefreshBridgeStatus,
}) => {
  const [pauseNote, setPauseNote] = useState(config.pauseReason ?? 'Paused manually by Owner.');
  const usage = normalizeDailyUsageWindow(usageInput);

  const zeroCostOn = bridgeStatus?.zeroCostMode ?? ZERO_COST_MODE;
  const activeProvider = bridgeStatus?.activeProvider ?? config.providerKind;
  const activeModel = bridgeStatus?.activeModel ?? config.modelId;
  const apiKeyConfigured = bridgeStatus?.apiKeyConfigured ?? connectionStatus.hasApiKey;
  const freeTierStatus =
    bridgeStatus?.geminiFreeTierStatus ??
    connectionStatus.freeTierStatus ??
    (connectionStatus.connected && activeProvider === 'gemini_free' ? 'Verified' : apiKeyConfigured ? 'Unverified' : 'Unavailable');

  const providerConnectionLabel =
    bridgeStatus?.providerConnection ??
    (activeProvider === 'mock_local'
      ? 'Mock Offline'
      : connectionStatus.connected
        ? 'Connected'
        : 'Disconnected');

  const maxTokensPerDay = config.maxTokensPerDay ?? bridgeStatus?.maxTokensPerDay ?? DEFAULT_ZERO_COST_QUOTA.maxTokensPerDay;
  const maxConcurrency = config.maxConcurrency ?? bridgeStatus?.maxConcurrency ?? DEFAULT_ZERO_COST_QUOTA.maxConcurrency;
  const requestsToday = Math.max(usage.requestsToday, bridgeStatus?.requestsToday ?? 0);
  const tokensToday = Math.max(usage.estimatedTotalTokens, bridgeStatus?.tokensToday ?? 0);
  const failedRequestsCount = Math.max(usage.errorCount, bridgeStatus?.failedRequestCount ?? 0);
  const retriableCount = queueLength + failedContentDraftCount + (bridgeStatus?.retriableFailedCount ?? 0);
  const lastError = usage.lastError ?? bridgeStatus?.lastError ?? null;
  const mockAiStatus =
    bridgeStatus?.mockAiStatus ??
    (activeProvider === 'mock_local'
      ? 'Active'
      : config.allowMockFallback
        ? 'Fallback Ready'
        : 'Standby');

  return (
    <div className="space-y-5">
      {/* AI Bridge Dashboard Telemetry & Controls */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ece3d2] pb-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#3d7a52] shrink-0" />
              <h3 className="text-sm font-bold text-[#3b332b]">
                AI Bridge Zero-Cost Dashboard (Local Express Backend)
              </h3>
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                  zeroCostOn ? 'bg-[#eef7f0] text-[#255b38] border border-[#b9d6c1]' : 'bg-[#fdf1ee] text-[#8d3826]'
                }`}
              >
                Zero-Cost Mode: {zeroCostOn ? 'ON (Rp0)' : 'OFF'}
              </span>
            </div>
            <p className="text-[11px] text-[#5c5146]">
              {bridgeStatus?.freeTierQuotaNotice ?? FREE_TIER_QUOTA_NOTICE}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isCheckingConnection}
              onClick={() => {
                onCheckConnection();
                onRefreshBridgeStatus();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isCheckingConnection ? 'animate-spin' : ''}`} />
              <span>{isCheckingConnection ? 'Testing…' : 'Test Connection'}</span>
            </button>

            {config.isPaused || bridgeStatus?.isPaused ? (
              <button
                type="button"
                onClick={onResumeAi}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#3d7a52] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2f6040] whitespace-nowrap"
              >
                <PlayCircle className="h-3.5 w-3.5" />
                <span>Resume AI</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onPauseAi(pauseNote)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#c87653] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#b26241] whitespace-nowrap"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                <span>Pause AI</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onSwitchProvider(activeProvider === 'mock_local' ? 'gemini_free' : 'mock_local')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3.5 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap"
            >
              <Bot className="h-3.5 w-3.5 text-[#5c8d6d]" />
              <span>
                {activeProvider === 'mock_local' ? 'Switch to Gemini Free Tier' : 'Switch to Mock AI'}
              </span>
            </button>

            <button
              type="button"
              disabled={isRunningAction}
              onClick={onRetryFailedTasks}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3.5 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] disabled:opacity-50 whitespace-nowrap"
            >
              <RotateCw className="h-3.5 w-3.5 text-[#c87653]" />
              <span>Retry Failed Tasks{retriableCount > 0 ? ` (${retriableCount})` : ''}</span>
            </button>
          </div>
        </div>

        {/* 13 Dashboard Status Metrics Grid */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 text-xs">
          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Zero-Cost Mode</div>
            <div className="mt-0.5 font-bold text-[#255b38]">{zeroCostOn ? 'ON (Rp0 Enforced)' : 'OFF'}</div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Active Provider</div>
            <div className="mt-0.5 font-bold text-[#3b332b]">
              {activeProvider === 'gemini_free' ? 'Gemini Free Tier' : 'MockAiProvider'}
            </div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Active Model (Shared)</div>
            <div className="mt-0.5 font-bold text-[#3b332b]">{activeModel}</div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Provider Connection</div>
            <div className="mt-0.5 flex items-center gap-1 font-bold text-[#3b332b]">
              {providerConnectionLabel === 'Connected' ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-[#3d7a52] shrink-0" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-[#b35c3b] shrink-0" />
              )}
              <span>{providerConnectionLabel}</span>
            </div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">API Key Configured</div>
            <div className="mt-0.5 font-bold text-[#3b332b]">
              {apiKeyConfigured ? 'YES (Server Env Only)' : 'NO'}
            </div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Gemini Free Tier Status</div>
            <div
              className={`mt-0.5 font-bold ${
                freeTierStatus === 'Verified'
                  ? 'text-[#255b38]'
                  : freeTierStatus === 'Unverified'
                    ? 'text-[#874813]'
                    : 'text-[#8d3826]'
              }`}
            >
              {freeTierStatus}
            </div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Request Usage</div>
            <div className="mt-0.5 font-bold text-[#3b332b] tabular-nums">
              {requestsToday} today · {usage.recentRequestTimestamps.length}/{config.maxRequestsPerMinute} RPM
            </div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Token Usage</div>
            <div className="mt-0.5 font-bold text-[#3b332b] tabular-nums">
              {tokensToday.toLocaleString()} / {maxTokensPerDay.toLocaleString()}
            </div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Daily Quota</div>
            <div className="mt-0.5 font-bold text-[#3b332b] tabular-nums">
              {requestsToday} / {config.maxRequestsPerDay} ({Math.max(0, config.maxRequestsPerDay - requestsToday)} left)
            </div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Queue Status</div>
            <div className="mt-0.5 font-bold text-[#3b332b] tabular-nums">
              {queueLength} queued · {bridgeStatus?.activeConcurrency ?? 0}/{maxConcurrency} active
            </div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Failed Requests</div>
            <div className="mt-0.5 font-bold text-[#8d3826] tabular-nums">
              {failedRequestsCount} errors ({failedContentDraftCount} writer drafts failed)
            </div>
          </div>

          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[10px] font-medium text-[#6e6357]">Mock AI Status</div>
            <div className="mt-0.5 font-bold text-[#3b332b]">
              {mockAiStatus} (Labeled MOCK / SIMULATED)
            </div>
          </div>
        </div>

        {/* Last Error + Connection Message */}
        <div className="space-y-2">
          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-3 py-2 text-[11px] text-[#4f453b] flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="text-[#3b332b]">Connection Notice:</strong> {connectionStatus.message}
            </span>
            <span className="tabular-nums text-[#6e6357]">
              Checked: {formatTimeShort(connectionStatus.checkedAt)}
              {connectionStatus.latencyMs !== undefined ? ` · ${connectionStatus.latencyMs} ms` : ''}
            </span>
          </div>

          <div
            className={`rounded-lg border px-3 py-2 text-[11px] flex items-start gap-2 ${
              lastError
                ? 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
                : 'border-[#ece3d2] bg-[#faf4e8] text-[#5c5146]'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
            <div>
              <strong>Last Error:</strong> {lastError ?? 'None — no active AI Bridge errors.'}
            </div>
          </div>
        </div>
      </div>

      {/* Provider & Shared Model Config */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-7">
          <div className="flex items-center gap-2 border-b border-[#ece3d2] pb-2.5">
            <Cpu className="h-4 w-4 text-[#5c8d6d]" />
            <h3 className="text-sm font-bold text-[#3b332b]">Shared Company AI Model &amp; Provider</h3>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold text-[#3b332b]">Execution Provider (Allowed Rp0 Only)</div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {(
                [
                  {
                    id: 'gemini_free' as AiProviderKind,
                    title: 'Google Gemini Free Tier',
                    desc: 'Express AI Bridge (@google/genai Free Tier, Rp0, server GEMINI_API_KEY only).',
                  },
                  {
                    id: 'mock_local' as AiProviderKind,
                    title: 'MockAiProvider (Offline Fallback)',
                    desc: 'Deterministic Rp0 simulation labeled MOCK / SIMULATED (works without API key).',
                  },
                ] as const
              ).map((opt) => {
                const selected = config.providerKind === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSwitchProvider(opt.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      selected
                        ? 'border-[#5c8d6d] bg-[#eef7f0]'
                        : 'border-[#dfd4c0] bg-[#faf4e8] hover:bg-[#f2e8d5]'
                    }`}
                  >
                    <div className="text-xs font-bold text-[#3b332b]">{opt.title}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-[#5c5146]">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-[#6e6357]">
              Forbidden providers (OpenAI API, OpenAI Responses API, Anthropic, Groq, paid Cloudflare Workers AI) are strictly blocked on backend and client.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#3b332b]">
              Shared Free-Tier Model (Applied to All AI Employees via System Prompt)
              <select
                value={config.modelId}
                onChange={(e) => onUpdateConfig({ modelId: e.target.value as FreeGeminiModelId })}
                className="mt-1.5 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs font-semibold text-[#3b332b]"
              >
                {FREE_GEMINI_MODEL_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
                {DISABLED_UNVERIFIED_MODELS.map((m) => (
                  <option key={m.id} value={m.id} disabled>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-1 text-[11px] text-[#6e6357]">
              {FREE_GEMINI_MODEL_OPTIONS.find((m) => m.id === config.modelId)?.description} Unallowlisted or paid models are rejected without automatic paid fallback.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs">
              <span className="font-semibold text-[#3b332b]">Reasoning Thinking Level</span>
              <select
                value={config.thinkingLevel}
                onChange={(e) => onUpdateConfig({ thinkingLevel: e.target.value as AiThinkingLevel })}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
              >
                <option value="MINIMAL">MINIMAL (Lowest Latency)</option>
                <option value="LOW">LOW (Fast &amp; Low Quota Cost)</option>
                <option value="MEDIUM">MEDIUM (Balanced)</option>
                <option value="HIGH">HIGH (Deep Reasoning)</option>
              </select>
            </label>

            <label className="text-xs">
              <span className="font-semibold text-[#3b332b]">Request Timeout (ms)</span>
              <input
                type="number"
                min={3000}
                max={60000}
                step={1000}
                value={config.timeoutMs}
                onChange={(e) => onUpdateConfig({ timeoutMs: Number(e.target.value) || 25000 })}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] tabular-nums"
              />
            </label>
          </div>

          <label className="flex items-start gap-2 rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-3 py-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.allowMockFallback)}
              onChange={(e) => onUpdateConfig({ allowMockFallback: e.target.checked })}
              className="mt-0.5 rounded border-[#dfd4c0]"
            />
            <span>
              <strong className="text-[#3b332b]">Allow Explicit Mock AI Fallback when Key Missing / Tier Unverified</strong>
              <span className="block text-[11px] text-[#6e6357]">
                If enabled, stops online calls and returns explicitly labeled <code>[MOCK / SIMULATED]</code> output rather than verified facts. Never performs silent switching to paid models.
              </span>
            </span>
          </label>
        </div>

        {/* Quota Caps & Manual Pause/Resume */}
        <div className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-5">
          <div className="flex items-center gap-2 border-b border-[#ece3d2] pb-2.5">
            <ShieldAlert className="h-4 w-4 text-[#c87653]" />
            <h3 className="text-sm font-bold text-[#3b332b]">Free Tier Quota &amp; Concurrency Guardrails</h3>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <label className="text-xs">
              <span className="font-semibold text-[#3b332b]">Company Daily Request Cap</span>
              <input
                type="number"
                min={1}
                max={1500}
                value={config.maxRequestsPerDay}
                onChange={(e) => onUpdateConfig({ maxRequestsPerDay: Number(e.target.value) || 200 })}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] tabular-nums"
              />
            </label>

            <label className="text-xs">
              <span className="font-semibold text-[#3b332b]">Per-Employee Daily Cap</span>
              <input
                type="number"
                min={1}
                max={500}
                value={config.maxRequestsPerEmployeePerDay}
                onChange={(e) =>
                  onUpdateConfig({ maxRequestsPerEmployeePerDay: Number(e.target.value) || 30 })
                }
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] tabular-nums"
              />
            </label>

            <label className="text-xs">
              <span className="font-semibold text-[#3b332b]">Per-Minute Rate Cap (RPM)</span>
              <input
                type="number"
                min={1}
                max={30}
                value={config.maxRequestsPerMinute}
                onChange={(e) => onUpdateConfig({ maxRequestsPerMinute: Number(e.target.value) || 10 })}
                className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] tabular-nums"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Daily Token Cap</span>
                <input
                  type="number"
                  min={1000}
                  max={2000000}
                  step={5000}
                  value={maxTokensPerDay}
                  onChange={(e) => onUpdateConfig({ maxTokensPerDay: Number(e.target.value) || 250000 })}
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] tabular-nums"
                />
              </label>

              <label className="text-xs">
                <span className="font-semibold text-[#3b332b]">Concurrency Limit</span>
                <input
                  type="number"
                  min={1}
                  max={6}
                  value={maxConcurrency}
                  onChange={(e) => onUpdateConfig({ maxConcurrency: Number(e.target.value) || 3 })}
                  className="mt-1 w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b] tabular-nums"
                />
              </label>
            </div>
          </div>

          <div
            className={`rounded-xl border p-3.5 text-xs ${
              config.isPaused
                ? 'border-[#e6c299] bg-[#fdf1e3] text-[#874813]'
                : 'border-[#b9d6c1] bg-[#eef7f0] text-[#255b38]'
            }`}
          >
            <div className="font-bold">
              Processing State: {config.isPaused ? 'PAUSED (Requests Queued)' : 'ACTIVE (Ready)'}
            </div>
            {config.isPaused && config.pauseReason && (
              <p className="mt-1 text-[11px]">{config.pauseReason}</p>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {config.isPaused ? (
                <button
                  type="button"
                  onClick={onResumeAi}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  <span>Resume AI Processing</span>
                </button>
              ) : (
                <>
                  <input
                    type="text"
                    value={pauseNote}
                    onChange={(e) => setPauseNote(e.target.value)}
                    placeholder="Pause reason…"
                    className="flex-1 rounded-lg border border-[#dfd4c0] bg-white px-2.5 py-1 text-xs text-[#3b332b]"
                  />
                  <button
                    type="button"
                    onClick={() => onPauseAi(pauseNote)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#c87653] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#b26241]"
                  >
                    <PauseCircle className="h-3.5 w-3.5" />
                    <span>Pause AI</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
