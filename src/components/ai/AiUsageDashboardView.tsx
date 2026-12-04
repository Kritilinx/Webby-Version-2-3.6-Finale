import React from 'react';
import { Activity, AlertTriangle, Bot, Gauge, PauseCircle, PlayCircle, RotateCw } from 'lucide-react';
import { normalizeDailyUsageWindow } from '../../ai/logic/quotaManager';
import { AiBridgeStatusSnapshot, AiConfiguration, AiProviderKind, AiUsageStats } from '../../ai/types';
import { DEFAULT_ZERO_COST_QUOTA, ZERO_COST_MODE } from '../../ai/zeroCostConfig';
import { OrganizationState } from '../../organization/types';
import { formatTimeShort } from './AiStatusBadge';

interface AiUsageDashboardViewProps {
  orgState: OrganizationState;
  config: AiConfiguration;
  usageInput: AiUsageStats;
  queueLength: number;
  failedContentDraftCount: number;
  bridgeStatus: AiBridgeStatusSnapshot | null;
  onPauseAi: (reason: string) => void;
  onResumeAi: () => void;
  onSwitchProvider: (providerKind: AiProviderKind) => void;
  onRetryFailedTasks: () => void;
}

export const AiUsageDashboardView: React.FC<AiUsageDashboardViewProps> = ({
  orgState,
  config,
  usageInput,
  queueLength,
  failedContentDraftCount,
  bridgeStatus,
  onPauseAi,
  onResumeAi,
  onSwitchProvider,
  onRetryFailedTasks,
}) => {
  const usage = normalizeDailyUsageWindow(usageInput);
  const requestsToday = Math.max(usage.requestsToday, bridgeStatus?.requestsToday ?? 0);
  const dailyPct = Math.min(100, Math.round((requestsToday / Math.max(1, config.maxRequestsPerDay)) * 100));
  const maxTokensPerDay = config.maxTokensPerDay ?? bridgeStatus?.maxTokensPerDay ?? DEFAULT_ZERO_COST_QUOTA.maxTokensPerDay;
  const maxConcurrency = config.maxConcurrency ?? bridgeStatus?.maxConcurrency ?? DEFAULT_ZERO_COST_QUOTA.maxConcurrency;
  const activeEmployees = orgState.employees.filter((e) => e.isActive);
  const retriableCount = queueLength + failedContentDraftCount + (bridgeStatus?.retriableFailedCount ?? 0);

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
          <div className="text-[11px] font-medium text-[#6e6357]">Daily Quota (Free Tier)</div>
          <div className="mt-1 text-xl font-bold text-[#3b332b] tabular-nums">
            {requestsToday} / {config.maxRequestsPerDay}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#ebe3d3]">
            <div
              className="h-full rounded-full bg-[#5c8d6d] transition-all"
              style={{ width: `${dailyPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
          <div className="text-[11px] font-medium text-[#6e6357]">Successful AI Runs</div>
          <div className="mt-1 text-xl font-bold text-[#255b38] tabular-nums">
            {usage.successfulRequests} / {usage.totalRequests}
          </div>
          <div className="mt-1 text-[11px] text-[#6e6357] tabular-nums">
            Last run: {formatTimeShort(usage.lastRequestAt)}
          </div>
        </div>

        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
          <div className="text-[11px] font-medium text-[#6e6357]">Errors / Rate / Quota Hits</div>
          <div className="mt-1 text-xl font-bold text-[#8d3826] tabular-nums">
            {Math.max(usage.errorCount, bridgeStatus?.failedRequestCount ?? 0)} / {usage.rateLimitHits} / {usage.quotaExhaustedHits}
          </div>
          <div className="mt-1 text-[11px] text-[#6e6357]">
            Queue: {queueLength} queued · Concurrency: {bridgeStatus?.activeConcurrency ?? 0}/{maxConcurrency}
          </div>
        </div>

        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
          <div className="text-[11px] font-medium text-[#6e6357]">Token Usage (Cap: {maxTokensPerDay.toLocaleString()})</div>
          <div className="mt-1 text-xl font-bold text-[#3b332b] tabular-nums">
            {Math.max(usage.estimatedTotalTokens, bridgeStatus?.tokensToday ?? 0).toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[#6e6357] tabular-nums">
            In: {usage.estimatedPromptTokens.toLocaleString()} · Out: {usage.estimatedOutputTokens.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Processing Status & Quick Bridge Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
        <div className="flex items-center gap-2.5 text-xs">
          <Gauge className="h-4 w-4 text-[#5c8d6d]" />
          <div>
            <div className="font-bold text-[#3b332b]">
              ZERO_COST_MODE={ZERO_COST_MODE ? 'TRUE' : 'FALSE'} · Provider:{' '}
              {config.providerKind === 'gemini_free' ? 'Gemini Free Tier' : 'Mock AI'} · RPM Used (60s):{' '}
              <span className="tabular-nums">
                {usage.recentRequestTimestamps.length}/{config.maxRequestsPerMinute}
              </span>
            </div>
            <div className="text-[11px] text-[#6e6357]">
              {config.isPaused
                ? `Paused: ${config.pauseReason ?? 'Manual pause active.'}`
                : 'Active and guarded against paid API usage (Free Tier quota limits apply).'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSwitchProvider(config.providerKind === 'mock_local' ? 'gemini_free' : 'mock_local')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
          >
            <Bot className="h-3.5 w-3.5 text-[#5c8d6d]" />
            <span>{config.providerKind === 'mock_local' ? 'Use Gemini Free Tier' : 'Switch to Mock AI'}</span>
          </button>

          <button
            type="button"
            onClick={onRetryFailedTasks}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
          >
            <RotateCw className="h-3.5 w-3.5 text-[#c87653]" />
            <span>Retry Failed{retriableCount > 0 ? ` (${retriableCount})` : ''}</span>
          </button>

          {config.isPaused ? (
            <button
              type="button"
              onClick={onResumeAi}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
            >
              <PlayCircle className="h-3.5 w-3.5" />
              <span>Resume AI</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onPauseAi('Paused manually from Usage Dashboard.')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#c87653] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#b26241]"
            >
              <PauseCircle className="h-3.5 w-3.5" />
              <span>Pause AI</span>
            </button>
          )}
        </div>
      </div>

      {(usage.lastError || bridgeStatus?.lastError) && (
        <div className="flex items-start gap-2 rounded-xl border border-[#e8bdb0] bg-[#fdf1ee] px-4 py-3 text-xs text-[#8d3826]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-bold">Latest Provider / AI Bridge Error</div>
            <div className="mt-0.5">{usage.lastError ?? bridgeStatus?.lastError}</div>
          </div>
        </div>
      )}

      {/* Per-Employee Daily Quota Breakdown */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-3">
        <div className="flex items-center gap-2 border-b border-[#ece3d2] pb-2">
          <Activity className="h-4 w-4 text-[#5c8d6d]" />
          <h3 className="text-sm font-bold text-[#3b332b]">
            Per-Employee Daily Request Usage (Cap: {config.maxRequestsPerEmployeePerDay}/day)
          </h3>
        </div>

        <div className="space-y-2.5">
          {activeEmployees.map((emp) => {
            const count = usage.perEmployeeToday[emp.id] ?? 0;
            const pct = Math.min(
              100,
              Math.round((count / Math.max(1, config.maxRequestsPerEmployeePerDay)) * 100),
            );
            return (
              <div key={emp.id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#3b332b]">
                    {emp.name} <span className="font-normal text-[#6e6357]">({emp.title})</span>
                  </span>
                  <span className="font-semibold text-[#3b332b] tabular-nums">
                    {count} / {config.maxRequestsPerEmployeePerDay}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#ebe3d3]">
                  <div
                    className="h-full rounded-full bg-[#5c8d6d] transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
