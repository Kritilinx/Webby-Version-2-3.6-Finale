import React from 'react';
import { ArrowRight, CheckCircle2, Clock, FileWarning, Terminal } from 'lucide-react';
import { AiExecutionRecord } from '../../ai/types';
import { formatAiErrorLabel, formatTimeShort } from './AiStatusBadge';

interface AiTaskExecutionDetailViewProps {
  executions: AiExecutionRecord[];
  selectedExecutionId: string | null;
  onSelectExecution: (execId: string) => void;
  onOpenWorkflowTask: (taskId: string) => void;
}

export const AiTaskExecutionDetailView: React.FC<AiTaskExecutionDetailViewProps> = ({
  executions,
  selectedExecutionId,
  onSelectExecution,
  onOpenWorkflowTask,
}) => {
  const selected =
    executions.find((e) => e.id === selectedExecutionId) ?? executions[0] ?? null;

  if (executions.length === 0 || !selected) {
    return (
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-8 text-center text-xs text-[#6e6357]">
        No AI executions logged yet. Run a task from Execution Monitor or Task Detail to inspect AI output, token counts, and execution steps.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left Execution List */}
      <div className="space-y-2 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 lg:col-span-5">
        <h3 className="border-b border-[#ece3d2] pb-2 text-sm font-bold text-[#3b332b]">
          AI Execution History ({executions.length})
        </h3>
        <div className="max-h-[58vh] space-y-2 overflow-y-auto pr-1">
          {executions.map((rec) => {
            const active = rec.id === selected.id;
            return (
              <button
                key={rec.id}
                type="button"
                onClick={() => onSelectExecution(rec.id)}
                className={`w-full rounded-xl border p-3 text-left text-xs transition-colors ${
                  active
                    ? 'border-[#3b332b] bg-[#3b332b] text-[#fffcf5]'
                    : 'border-[#ece3d2] bg-[#faf4e8] text-[#3b332b] hover:bg-[#f2e8d5]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold truncate">{rec.taskTitle}</span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      rec.status === 'success'
                        ? active
                          ? 'bg-[#5c8d6d] text-white'
                          : 'bg-[#eef7f0] text-[#255b38]'
                        : rec.status === 'waiting_quota'
                          ? 'bg-[#fdf1e3] text-[#874813]'
                          : 'bg-[#fdf1ee] text-[#8d3826]'
                    }`}
                  >
                    {rec.status.replace('_', ' ')}
                  </span>
                </div>
                <div className={`mt-1 text-[11px] ${active ? 'text-[#dfd4c0]' : 'text-[#6e6357]'}`}>
                  {rec.employeeName} · {rec.actionType.replace(/_/g, ' ')} ·{' '}
                  <span className="tabular-nums">{formatTimeShort(rec.finishedAt)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Selected Detail */}
      <div className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ece3d2] pb-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#5c8d6d]">
              {selected.status === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-[#255b38]" />
              ) : selected.status === 'waiting_quota' ? (
                <Clock className="h-4 w-4 text-[#874813]" />
              ) : (
                <FileWarning className="h-4 w-4 text-[#8d3826]" />
              )}
              <span>{selected.actionType.replace(/_/g, ' ').toUpperCase()}</span>
            </div>
            <h3 className="mt-1 text-base font-bold text-[#3b332b]">{selected.taskTitle}</h3>
            <div className="mt-0.5 text-xs text-[#6e6357]">
              Employee: <strong className="text-[#3b332b]">{selected.employeeName}</strong> · Provider:{' '}
              <strong className="text-[#3b332b]">{selected.providerUsed}</strong> · Model:{' '}
              <strong className="text-[#3b332b]">{selected.modelId}</strong>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenWorkflowTask(selected.taskId)}
            className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
          >
            <span>Open Task in Operations</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[11px] text-[#6e6357]">Duration</div>
            <div className="font-bold text-[#3b332b] tabular-nums">{selected.durationMs} ms</div>
          </div>
          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[11px] text-[#6e6357]">Prompt Tokens</div>
            <div className="font-bold text-[#3b332b] tabular-nums">{selected.tokenUsage.promptTokens}</div>
          </div>
          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[11px] text-[#6e6357]">Output Tokens</div>
            <div className="font-bold text-[#3b332b] tabular-nums">{selected.tokenUsage.outputTokens}</div>
          </div>
          <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
            <div className="text-[11px] text-[#6e6357]">Total Tokens</div>
            <div className="font-bold text-[#3b332b] tabular-nums">{selected.tokenUsage.totalTokens}</div>
          </div>
        </div>

        <div className="rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3.5 text-xs">
          <div className="font-bold text-[#3b332b]">Plan / Execution Summary</div>
          <p className="mt-1 text-[#4f453b]">{selected.planSummary}</p>
        </div>

        {selected.errorMessage && (
          <div className="rounded-xl border border-[#e8bdb0] bg-[#fdf1ee] p-3.5 text-xs text-[#8d3826]">
            <div className="font-bold">Error ({formatAiErrorLabel(selected.errorCode)})</div>
            <p className="mt-1">{selected.errorMessage}</p>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#3b332b]">
            <Terminal className="h-3.5 w-3.5 text-[#5c8d6d]" />
            <span>AI Output Submitted to Workflow</span>
          </div>
          <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3.5 font-mono text-[11px] leading-relaxed text-[#3b332b]">
            {selected.outputText || '(No text output recorded for this run.)'}
          </pre>
        </div>
      </div>
    </div>
  );
};
