import React, { useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  PauseCircle,
  Play,
  Plus,
  Send,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { OrganizationState } from '../../organization/types';
import { ProductCandidate, ProductResearchSession } from '../../research/types';
import { ActorIdentity } from '../../workflow/types';
import { ProductStatusBadge } from './ResearchBadgeHelpers';

interface ResearchQueueViewProps {
  sessions: ProductResearchSession[];
  candidates: ProductCandidate[];
  orgState: OrganizationState;
  actor: ActorIdentity;
  isBusy: boolean;
  onStartSession: (input: { title: string; brief: string }) => { ok: boolean; error?: string };
  onRunBoundedBatch: (sessionId: string, useAi: boolean) => Promise<{ ok: boolean; message: string }>;
  onStopOrResumeSession: (sessionId: string, action: 'stop' | 'resume') => { ok: boolean; error?: string };
  onSubmitToManager: (sessionId: string) => { ok: boolean; error?: string };
  onManagerRecommendToDirector: (
    sessionId: string,
    productIds: string[],
    notes: string,
  ) => { ok: boolean; error?: string };
  onDirectorSubmitToOwner: (
    sessionId: string,
    productIds: string[],
    notes: string,
  ) => { ok: boolean; error?: string };
  onOpenDossier: (productId: string) => void;
}

export const ResearchQueueView: React.FC<ResearchQueueViewProps> = ({
  sessions,
  candidates,
  orgState,
  actor,
  isBusy,
  onStartSession,
  onRunBoundedBatch,
  onStopOrResumeSession,
  onSubmitToManager,
  onManagerRecommendToDirector,
  onDirectorSubmitToOwner,
  onOpenDossier,
}) => {
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.id ?? '');
  const [newTitle, setNewTitle] = useState('');
  const [newBrief, setNewBrief] = useState('');
  const [pickedForRec, setPickedForRec] = useState<string[]>([]);
  const [reviewNotes, setReviewNotes] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? sessions[0] ?? null,
    [selectedSessionId, sessions],
  );

  const sessionCandidates = useMemo(() => {
    if (!activeSession) return [];
    return candidates
      .filter((c) => c.sessionId === activeSession.id || activeSession.selectedCandidateIds.includes(c.id))
      .sort((a, b) => b.scoreResult.totalScore - a.scoreResult.totalScore);
  }, [activeSession, candidates]);

  const togglePick = (id: string) => {
    setPickedForRec((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreateSession = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = onStartSession({ title: newTitle, brief: newBrief });
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error ?? 'Gagal membuat sesi riset.' });
      return;
    }
    setNewTitle('');
    setNewBrief('');
    setFeedback({ ok: true, text: 'Sesi riset baru ditugaskan ke Product Researcher.' });
  };

  const employeeName = (id: string) =>
    orgState.employees.find((e) => e.id === id)?.name ?? orgState.owner.name;

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            feedback.ok
              ? 'border-[#b9d6c1] bg-[#eef7f0] text-[#255b38]'
              : 'border-[#e8bdb0] bg-[#fdf1ee] text-[#8d3826]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Assign New Research Session */}
      <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
        <h3 className="text-sm font-bold text-[#3b332b]">
          Tugaskan Sesi Riset Baru (Owner / Direktur Pusat / Manager Research → Product Researcher)
        </h3>
        <form onSubmit={handleCreateSession} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-12">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Judul riset (mis. Batch Skincares / Peralatan Meja Kerja)"
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] sm:col-span-4"
          />
          <input
            type="text"
            value={newBrief}
            onChange={(e) => setNewBrief(e.target.value)}
            placeholder="Instruksi & target segmen konsumen..."
            className="rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] sm:col-span-6"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#5c8d6d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] sm:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tugaskan</span>
          </button>
        </form>
      </div>

      {/* Session Selector & Controls */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-2 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 lg:col-span-4">
          <h4 className="text-xs font-bold uppercase tracking-wide text-[#6e6357]">
            Sesi Riset ({sessions.length})
          </h4>
          <div className="space-y-2">
            {sessions.map((s) => {
              const selected = activeSession?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedSessionId(s.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? 'border-[#5c8d6d] bg-[#eef7f0]'
                      : 'border-[#ece3d2] bg-[#faf4e8] hover:bg-[#f2e8d5]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-[#3b332b]">{s.title}</span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#5c5146]">
                      {s.status}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-[#6e6357] tabular-nums">
                    Kandidat: {s.counters.discoveredCount}/{s.targets.discoveryTarget} · Dossier:{' '}
                    {s.counters.analyzedCount}/{s.targets.deepAnalysisTarget} · AI Calls:{' '}
                    {s.counters.aiCallsUsed}/{s.limits.maxAiCalls}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-4 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 lg:col-span-8">
          {!activeSession ? (
            <p className="text-xs text-[#6e6357]">Pilih sesi riset untuk melihat antrean.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ece3d2] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[#3b332b]">{activeSession.title}</h3>
                  <p className="mt-0.5 text-xs text-[#5c5146]">{activeSession.brief}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6e6357]">
                    <span>Researcher: <strong>{employeeName(activeSession.assignedResearcherId)}</strong></span>
                    <span>·</span>
                    <span>Manager: <strong>{employeeName(activeSession.managerId)}</strong></span>
                    <span>·</span>
                    <span>Direktur: <strong>{employeeName(activeSession.directorId)}</strong></span>
                    <span>·</span>
                    <span>Status: <strong className="text-[#3b332b]">{activeSession.status}</strong></span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy || activeSession.status === 'Stopped'}
                    onClick={() => void onRunBoundedBatch(activeSession.id, false).then((r) => setFeedback({ ok: r.ok, text: r.message }))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5 text-[#5c8d6d]" />
                    <span>Analisis &amp; Skor (Lokal Rp0)</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || activeSession.status === 'Stopped'}
                    onClick={() => void onRunBoundedBatch(activeSession.id, true).then((r) => setFeedback({ ok: r.ok, text: r.message }))}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-50"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    <span>{isBusy ? 'Memproses…' : 'Analisis AI Terbatas (Rp0)'}</span>
                  </button>
                  {activeSession.status === 'Stopped' ? (
                    <button
                      type="button"
                      onClick={() => {
                        const res = onStopOrResumeSession(activeSession.id, 'resume');
                        setFeedback({ ok: res.ok, text: res.error ?? 'Sesi dilanjutkan.' });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#b9d6c1] bg-[#eef7f0] px-3 py-1.5 text-xs font-semibold text-[#255b38]"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Resume</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        const res = onStopOrResumeSession(activeSession.id, 'stop');
                        setFeedback({ ok: res.ok, text: res.error ?? 'Sesi dihentikan sementara.' });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#e6c299] bg-[#fdf1e3] px-3 py-1.5 text-xs font-semibold text-[#874813]"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>Stop</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Candidate Selection Table */}
              <div className="space-y-2">
                {sessionCandidates.map((cand) => {
                  const checked = pickedForRec.includes(cand.id);
                  return (
                    <div
                      key={cand.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ece3d2] bg-[#faf4e8] px-3 py-2"
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePick(cand.id)}
                          className="rounded border-[#dfd4c0]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-xs font-bold text-[#3b332b]">{cand.name}</span>
                            <ProductStatusBadge status={cand.status} />
                          </div>
                          <div className="text-[11px] text-[#6e6357] tabular-nums">
                            Skor {cand.scoreResult.totalScore}/100 · Data {cand.scoreResult.dataCompleteness}% ·{' '}
                            {cand.dossierId ? 'Dossier Siap' : 'Belum dianalisis'}
                          </div>
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={() => onOpenDossier(cand.id)}
                        className="rounded-lg border border-[#dfd4c0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                      >
                        Lihat Dossier
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Hierarchy Escalation Actions */}
              <div className="space-y-3 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-3.5">
                <div className="text-xs font-bold text-[#3b332b]">
                  Eskalasi Berjenjang (Bertindak sebagai: {actor.name} — {actor.title})
                </div>
                <input
                  type="text"
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Catatan review Manager / rekomendasi Direktur Pusat..."
                  className="w-full rounded-lg border border-[#dfd4c0] bg-white px-3 py-1.5 text-xs text-[#3b332b]"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const res = onSubmitToManager(activeSession.id);
                      setFeedback({
                        ok: res.ok,
                        text: res.error ?? 'Dossier dikirim ke Manager Divisi Research untuk review.',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfd4c0] bg-white px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    <Send className="h-3.5 w-3.5 text-[#5c8d6d]" />
                    <span>1. Researcher → Kirim ke Manager</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const ids =
                        pickedForRec.length > 0
                          ? pickedForRec
                          : sessionCandidates.filter((c) => Boolean(c.dossierId)).slice(0, 3).map((c) => c.id);
                      const res = onManagerRecommendToDirector(activeSession.id, ids, reviewNotes);
                      setFeedback({
                        ok: res.ok,
                        text: res.error ?? `Manager merekomendasikan ${ids.length} produk ke Direktur Pusat.`,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#4e7a5d] bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>2. Manager → Rekomendasikan ke Direktur</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const ids =
                        pickedForRec.length > 0
                          ? pickedForRec
                          : activeSession.recommendedProductIds.length > 0
                            ? activeSession.recommendedProductIds
                            : sessionCandidates.filter((c) => Boolean(c.dossierId)).slice(0, 3).map((c) => c.id);
                      const res = onDirectorSubmitToOwner(activeSession.id, ids, reviewNotes);
                      setFeedback({
                        ok: res.ok,
                        text: res.error ?? `Direktur Pusat mengajukan ${ids.length} produk ke Owner Approval Center.`,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2c251e] bg-[#3b332b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#52473c]"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>3. Direktur → Ajukan ke Owner</span>
                  </button>
                </div>
                {activeSession.shortfallExplanation && (
                  <p className="text-[11px] text-[#6e6357]">
                    <CheckCircle2 className="mr-1 inline h-3 w-3 text-[#5c8d6d]" />
                    {activeSession.shortfallExplanation}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
