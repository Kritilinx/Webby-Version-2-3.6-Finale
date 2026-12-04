import React, { useMemo, useState } from 'react';
import { BookOpen, Brain, CheckCircle2, Plus, Shield, Trash2 } from 'lucide-react';
import { createAiEmployeeRuntime } from '../../ai/logic/employeeRuntime';
import { AiSystemState, EmployeeWorkingMemoryItem } from '../../ai/types';
import { OrganizationState } from '../../organization/types';
import { ActorIdentity } from '../../workflow/types';
import { AiEmployeeStatusBadge } from './AiStatusBadge';

interface AiEmployeeProfileViewProps {
  orgState: OrganizationState;
  aiState: AiSystemState;
  actor: ActorIdentity;
  selectedEmployeeId: string | null;
  onSelectEmployee: (empId: string) => void;
  onAddMemory: (input: {
    employeeId: string;
    kind: EmployeeWorkingMemoryItem['kind'];
    content: string;
  }) => void;
  onDeleteMemory: (memoryId: string) => void;
  onAddKnowledge: (input: {
    title: string;
    summary: string;
    divisionId: string | null;
    verified: boolean;
  }) => void;
  onToggleVerifyKnowledge: (knowledgeId: string, verified: boolean) => void;
  onDeleteKnowledge: (knowledgeId: string) => void;
}

export const AiEmployeeProfileView: React.FC<AiEmployeeProfileViewProps> = ({
  orgState,
  aiState,
  actor,
  selectedEmployeeId,
  onSelectEmployee,
  onAddMemory,
  onDeleteMemory,
  onAddKnowledge,
  onToggleVerifyKnowledge,
  onDeleteKnowledge,
}) => {
  const activeEmployees = orgState.employees.filter((e) => e.isActive);
  const employee =
    activeEmployees.find((e) => e.id === selectedEmployeeId) ?? activeEmployees[0];

  const [memKind, setMemKind] = useState<EmployeeWorkingMemoryItem['kind']>('task_note');
  const [memContent, setMemContent] = useState('');

  const [knowTitle, setKnowTitle] = useState('');
  const [knowSummary, setKnowSummary] = useState('');
  const [knowDivId, setKnowDivId] = useState<string>('');
  const [knowVerified, setKnowVerified] = useState(false);

  const runtime = useMemo(
    () => (employee ? createAiEmployeeRuntime(employee, orgState, aiState.config) : null),
    [aiState.config, employee, orgState],
  );

  if (!employee || !runtime) {
    return (
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-8 text-center text-xs text-[#6e6357]">
        No active employee records found.
      </div>
    );
  }

  const employeeMemories = aiState.workingMemories.filter((m) => m.employeeId === employee.id);
  const canVerifyKnowledge = actor.tier === 'owner' || actor.tier === 'central_director' || actor.tier === 'division_manager';

  return (
    <div className="space-y-5">
      {/* Employee Selector Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-[#6e6357]">Inspecting AI Profile:</span>
          <select
            value={employee.id}
            onChange={(e) => onSelectEmployee(e.target.value)}
            className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1 text-xs font-semibold text-[#3b332b]"
          >
            {activeEmployees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name} — {emp.title}
              </option>
            ))}
          </select>
        </div>
        <AiEmployeeStatusBadge status={aiState.employeeStatuses[employee.id] ?? 'idle'} />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Runtime Config + Synthesized System Prompt */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-3">
            <div className="flex items-center gap-2 border-b border-[#ece3d2] pb-2">
              <Brain className="h-4 w-4 text-[#5c8d6d]" />
              <h3 className="text-sm font-bold text-[#3b332b]">
                Synthesized Dynamic System Prompt
              </h3>
            </div>
            <p className="text-[11px] text-[#6e6357]">
              Generated dynamically from <code>EmployeeRecord</code> (title, division, supervisor, personality, skills, and unique work instructions).
            </p>
            <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[#ece3d2] bg-[#faf4e8] p-3.5 font-mono text-[11px] leading-relaxed text-[#3b332b]">
              {runtime.systemPrompt}
            </pre>
          </div>

          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-2.5">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#c87653]" />
              <h3 className="text-sm font-bold text-[#3b332b]">Execution Configuration &amp; Guardrails</h3>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
              <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
                <div className="text-[11px] text-[#6e6357]">Shared Model</div>
                <div className="font-semibold text-[#3b332b]">{runtime.executionConfiguration.modelId}</div>
              </div>
              <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
                <div className="text-[11px] text-[#6e6357]">Delegate Authority</div>
                <div className="font-semibold text-[#3b332b]">
                  {runtime.executionConfiguration.canDelegateToSubordinates ? 'Yes (Subordinates)' : 'No'}
                </div>
              </div>
              <div className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5">
                <div className="text-[11px] text-[#6e6357]">Owner Final Gates</div>
                <div className="font-semibold text-[#8d3826]">Forbidden (Owner Only)</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Employee Working Memory + Company Knowledge */}
        <div className="space-y-4 lg:col-span-5">
          {/* Working Memory */}
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#ece3d2] pb-2">
              <h3 className="text-sm font-bold text-[#3b332b]">
                Working Memory ({employeeMemories.length})
              </h3>
              <span className="text-[11px] text-[#6e6357]">Private to {employee.name}</span>
            </div>

            {employeeMemories.length === 0 ? (
              <p className="text-xs text-[#6e6357]">No personal working memory notes recorded yet.</p>
            ) : (
              <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                {employeeMemories.map((mem) => (
                  <div
                    key={mem.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-[#ece3d2] bg-[#faf4e8] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-[#5c8d6d]">
                        {mem.kind.replace('_', ' ')} · {mem.verified ? 'Verified' : 'Task Note'}
                      </div>
                      <p className="mt-0.5 text-[#3b332b]">{mem.content}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteMemory(mem.id)}
                      title="Delete memory item"
                      className="shrink-0 rounded p-1 text-[#8d8072] hover:bg-[#f2e8d5] hover:text-[#8d3826]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 border-t border-[#ece3d2] pt-2.5 text-xs">
              <div className="flex gap-2">
                <select
                  value={memKind}
                  onChange={(e) => setMemKind(e.target.value as EmployeeWorkingMemoryItem['kind'])}
                  className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2 py-1.5 text-xs text-[#3b332b]"
                >
                  <option value="task_note">Task Note</option>
                  <option value="preference">Preference</option>
                  <option value="correction_lesson">Correction Lesson</option>
                </select>
                <input
                  type="text"
                  value={memContent}
                  onChange={(e) => setMemContent(e.target.value)}
                  placeholder={`Add memory note for ${employee.name}…`}
                  className="flex-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
                />
                <button
                  type="button"
                  disabled={!memContent.trim()}
                  onClick={() => {
                    onAddMemory({ employeeId: employee.id, kind: memKind, content: memContent });
                    setMemContent('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d6d] px-3 py-1.5 font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>

          {/* Company Knowledge Base (Verified vs Unverified) */}
          <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-5 space-y-3">
            <div className="flex items-center gap-2 border-b border-[#ece3d2] pb-2">
              <BookOpen className="h-4 w-4 text-[#5c8d6d]" />
              <h3 className="text-sm font-bold text-[#3b332b]">
                Company Knowledge ({aiState.companyKnowledge.length})
              </h3>
            </div>

            <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
              {aiState.companyKnowledge.map((k) => (
                <div
                  key={k.id}
                  className="rounded-lg border border-[#ece3d2] bg-[#faf4e8] p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-[#3b332b]">{k.title}</div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        k.verified
                          ? 'bg-[#eef7f0] text-[#255b38]'
                          : 'bg-[#fdf1e3] text-[#874813]'
                      }`}
                    >
                      {k.verified ? 'VERIFIED FACT' : 'UNVERIFIED'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#4f453b]">{k.summary}</p>
                  <div className="flex items-center justify-between pt-1 text-[10px] text-[#6e6357]">
                    <span>
                      Scope: {k.divisionId ? orgState.divisions.find((d) => d.id === k.divisionId)?.name ?? k.divisionId : 'Company-Wide'}
                    </span>
                    <div className="flex items-center gap-2">
                      {canVerifyKnowledge && (
                        <button
                          type="button"
                          onClick={() => onToggleVerifyKnowledge(k.id, !k.verified)}
                          className="inline-flex items-center gap-0.5 font-semibold text-[#5c8d6d] hover:underline"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{k.verified ? 'Mark Unverified' : 'Verify Fact'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteKnowledge(k.id)}
                        className="text-[#8d3826] hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-[#ece3d2] pt-2.5 text-xs">
              <input
                type="text"
                value={knowTitle}
                onChange={(e) => setKnowTitle(e.target.value)}
                placeholder="Knowledge entry title…"
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
              />
              <textarea
                rows={2}
                value={knowSummary}
                onChange={(e) => setKnowSummary(e.target.value)}
                placeholder="Fact summary or unverified hypothesis…"
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs text-[#3b332b]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={knowDivId}
                  onChange={(e) => setKnowDivId(e.target.value)}
                  className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2 py-1.5 text-xs text-[#3b332b]"
                >
                  <option value="">Company-Wide</option>
                  {orgState.divisions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                {canVerifyKnowledge && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-[#3b332b]">
                    <input
                      type="checkbox"
                      checked={knowVerified}
                      onChange={(e) => setKnowVerified(e.target.checked)}
                    />
                    <span>Verified Fact</span>
                  </label>
                )}
                <button
                  type="button"
                  disabled={!knowTitle.trim() || !knowSummary.trim()}
                  onClick={() => {
                    onAddKnowledge({
                      title: knowTitle,
                      summary: knowSummary,
                      divisionId: knowDivId || null,
                      verified: canVerifyKnowledge ? knowVerified : false,
                    });
                    setKnowTitle('');
                    setKnowSummary('');
                    setKnowVerified(false);
                  }}
                  className="rounded-lg bg-[#3b332b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#52473c] disabled:opacity-50"
                >
                  Save Entry
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
