import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, Lock, RotateCcw, ShieldCheck, X } from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import {
  ActorIdentity,
  ApprovalRecord,
  ApprovalStatus,
  ApprovalType,
  WorkflowState,
} from '../../workflow/types';
import { formatDateTimeShort, resolveDivisionLabel } from './TaskStatusBadge';

interface ApprovalCenterViewProps {
  orgState: OrganizationState;
  workflowState: WorkflowState;
  actor: ActorIdentity;
  onOpenTaskDetail: (taskId: string) => void;
  onDecideApproval: (
    approvalId: string,
    decision: Exclude<ApprovalStatus, 'Pending'>,
    decisionNotes: string,
  ) => { ok: boolean; error?: string };
}

function approvalTypeLabel(type: ApprovalType): string {
  switch (type) {
    case 'product_approval':
      return 'Product Approval (Pre-Production)';
    case 'content_publication':
      return 'Content Publication Approval';
    case 'owner_special_approval':
      return 'Owner Special Approval';
  }
}

export const ApprovalCenterView: React.FC<ApprovalCenterViewProps> = ({
  orgState,
  workflowState,
  actor,
  onOpenTaskDetail,
  onDecideApproval,
}) => {
  const [notesByApproval, setNotesByApproval] = useState<Record<string, string>>({});
  const [filterType, setFilterType] = useState<ApprovalType | 'all'>('all');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const isOwner = actor.tier === 'owner';

  const filteredApprovals = useMemo(
    () =>
      workflowState.approvals
        .filter((a) => filterType === 'all' || a.type === filterType)
        .sort((a, b) => b.requestedAt - a.requestedAt),
    [filterType, workflowState.approvals],
  );

  const pendingApprovals = filteredApprovals.filter((a) => a.status === 'Pending');
  const resolvedApprovals = filteredApprovals.filter((a) => a.status !== 'Pending');

  const handleDecision = (
    apr: ApprovalRecord,
    decision: Exclude<ApprovalStatus, 'Pending'>,
  ) => {
    const res = onDecideApproval(apr.id, decision, notesByApproval[apr.id] ?? '');
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.error ?? 'Approval decision rejected by business rules.' });
      return;
    }
    setFeedback({
      type: 'ok',
      text: `${apr.title} marked as ${decision} by ${actor.name}.`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Governance Header Banner */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#c87653]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#3b332b]">Approval Center — Owner Final Authority</h3>
            </div>
            <p className="mt-1 text-xs text-[#6e6357]">
              Product approvals before content production and publication approvals for written work belong exclusively to{' '}
              <strong className="text-[#3b332b]">{orgState.owner.name}</strong>. Automatic publishing is forbidden, and Completed status does not authorize publishing.
            </p>
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as ApprovalType | 'all')}
            aria-label="Filter approval requests by type"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs text-[#3b332b]"
          >
            <option value="all">All Approval Gates</option>
            <option value="product_approval">Product Approvals</option>
            <option value="content_publication">Publication Approvals</option>
            <option value="owner_special_approval">Special Owner Approvals</option>
          </select>
        </div>

        {!isOwner && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#e5cd99] bg-[#fcf3df] px-3 py-2 text-xs text-[#7a4b0b]">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Currently acting as <strong>{actor.name} ({actor.title})</strong>. Only the Owner can approve or reject these gates. Switch &ldquo;Acting As&rdquo; to Owner to execute approvals.
            </span>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-[#b9d6c1] bg-[#eef7f0] text-[#2f5d3e]'
              : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Pending Owner Decisions */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-[#ece3d2] pb-2.5">
          <h4 className="text-sm font-bold text-[#3b332b] tabular-nums">
            Pending Owner Approvals ({pendingApprovals.length})
          </h4>
        </div>

        {pendingApprovals.length === 0 ? (
          <p className="py-4 text-xs text-[#6e6357]">No pending approval requests.</p>
        ) : (
          <div className="space-y-3">
            {pendingApprovals.map((apr) => {
              const linkedTask = workflowState.tasks.find((t) => t.taskId === apr.taskId);
              return (
                <div
                  key={apr.id}
                  className="rounded-xl border border-[#e5cd99] bg-[#faf4e8] p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold text-[#824d0b]">
                        {approvalTypeLabel(apr.type)} · {resolveDivisionLabel(orgState, apr.divisionId)}
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-[#3b332b]">{apr.title}</div>
                      <div className="mt-0.5 text-[11px] text-[#6e6357] tabular-nums">
                        Requested by {apr.requestedByName} · {formatDateTimeShort(apr.requestedAt)}
                        {linkedTask && ` · Task Status: ${linkedTask.status}`}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenTaskDetail(apr.taskId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
                    >
                      <span>Inspect Task</span>
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>

                  <p className="text-xs leading-relaxed text-[#4f453b]">{apr.summary}</p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={notesByApproval[apr.id] ?? ''}
                      onChange={(e) =>
                        setNotesByApproval((prev) => ({ ...prev, [apr.id]: e.target.value }))
                      }
                      placeholder="Owner decision notes (mandatory for Revision / Reject)…"
                      className="flex-1 min-w-[220px] rounded-lg border border-[#dfd4c0] bg-white px-3 py-1.5 text-xs text-[#3b332b]"
                    />
                    <button
                      type="button"
                      onClick={() => handleDecision(apr, 'Approved')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-3.5 py-1.5 font-semibold text-white hover:bg-[#4e7a5d]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(apr, 'Revision Requested')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#eabfb0] bg-[#fcede7] px-3 py-1.5 font-semibold text-[#8d3f1e]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Request Revision</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(apr, 'Rejected')}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#e8b6ae] bg-[#fdf0ed] px-3 py-1.5 font-semibold text-[#8d2d20]"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Historical Owner Decisions */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-3">
        <h4 className="text-sm font-bold text-[#3b332b] tabular-nums">
          Approval Decision Archive ({resolvedApprovals.length})
        </h4>

        {resolvedApprovals.length === 0 ? (
          <p className="text-xs text-[#6e6357]">No resolved approval decisions recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#f2eadb]">
            {resolvedApprovals.map((apr) => (
              <div
                key={apr.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[#3b332b]">{apr.title}</div>
                  <div className="mt-0.5 text-[11px] text-[#6e6357] tabular-nums">
                    {approvalTypeLabel(apr.type)} · Decided by {apr.decidedByName ?? 'Unknown'} ·{' '}
                    {apr.decidedAt ? formatDateTimeShort(apr.decidedAt) : ''}
                  </div>
                  {apr.decisionNotes && (
                    <div className="mt-1 text-xs text-[#4f453b]">Notes: {apr.decisionNotes}</div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                      apr.status === 'Approved'
                        ? 'border-[#b9d6c1] bg-[#eaf5ee] text-[#255b38]'
                        : apr.status === 'Revision Requested'
                          ? 'border-[#eabfb0] bg-[#fcede7] text-[#8d3f1e]'
                          : 'border-[#e8b6ae] bg-[#fdf0ed] text-[#8d2d20]'
                    }`}
                  >
                    {apr.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenTaskDetail(apr.taskId)}
                    className="text-xs font-medium text-[#5c8d6d] hover:underline"
                  >
                    Task
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
