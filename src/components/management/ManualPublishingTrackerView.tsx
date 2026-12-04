import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Lock,
  SendHorizontal,
  ShieldAlert,
} from 'lucide-react';
import { ContentProductionState } from '../../content/types';
import { canRecordManualPublication } from '../../management/logic/managementPermissions';
import { RecordManualPublicationInput } from '../../management/logic/manualPublishingEngine';
import {
  ManagementState,
  ManualPublicationStatus,
  PublishingPlatform,
} from '../../management/types';
import { OrganizationState } from '../../organization/types';

export interface ManualPublishingTrackerViewProps {
  activeActorId: string;
  orgState: OrganizationState;
  contentState: ContentProductionState;
  managementState: ManagementState;
  onRecordPublication: (input: RecordManualPublicationInput) => {
    ok: boolean;
    error?: string;
  };
}

const PLATFORMS: PublishingPlatform[] = [
  'Threads',
  'Instagram',
  'TikTok',
  'Facebook',
  'YouTube Shorts',
  'Shopee Video',
  'Other',
];

const PUB_STATUSES: ManualPublicationStatus[] = [
  'Ready to Publish',
  'Scheduled Manually',
  'Published',
  'Publication Failed',
  'Cancelled',
];

export const ManualPublishingTrackerView: React.FC<ManualPublishingTrackerViewProps> = ({
  activeActorId,
  orgState,
  contentState,
  managementState,
  onRecordPublication,
}) => {
  const approvedProjects = useMemo(
    () =>
      contentState.projects.filter(
        (p) =>
          p.ownerDecision === 'Approved' &&
          p.ownerDecisionBy === orgState.owner.id &&
          Boolean(p.selectedDraftId) &&
          (p.status === 'Approved' || p.status === 'Ready for Manual Publishing'),
      ),
    [contentState.projects, orgState.owner.id],
  );

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    () => approvedProjects[0]?.id ?? '',
  );
  const [platform, setPlatform] = useState<PublishingPlatform>('Threads');
  const [status, setStatus] = useState<ManualPublicationStatus>('Published');
  const [publishedUrl, setPublishedUrl] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [publishedAt, setPublishedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const perm = useMemo(
    () => canRecordManualPublication(orgState, activeActorId),
    [activeActorId, orgState],
  );

  const activeProjId =
    approvedProjects.find((p) => p.id === selectedProjectId)?.id ??
    approvedProjects[0]?.id ??
    '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjId) {
      setFeedback({ ok: false, text: 'Pilih proyek konten yang sudah disetujui Owner terlebih dahulu.' });
      return;
    }
    const res = onRecordPublication({
      contentProjectId: activeProjId,
      platform,
      publishedUrl,
      scheduledAt: scheduledAt || null,
      publishedAt: publishedAt || null,
      status,
      notes,
    });
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error ?? 'Gagal mencatat publikasi manual.' });
      return;
    }
    setFeedback({
      ok: true,
      text: `Status publikasi manual (${status}) pada ${platform} tersimpan tanpa auto-posting.`,
    });
    setPublishedUrl('');
    setNotes('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-4 py-3">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-4 w-4 text-[#7c5295] shrink-0" />
          <div>
            <div className="text-xs font-semibold text-[#3b332b]">
              Manual Publishing Tracker (100% Tanpa Auto-Posting)
            </div>
            <div className="text-[11px] text-[#6e6357]">
              Setelah Owner menyetujui konten dan berstatus Ready for Manual Publishing, pengguna mengunggah secara manual ke platform lalu mencatat URL & tanggal rilis di sini.
            </div>
          </div>
        </div>
        <span className="text-[11px] font-semibold text-[#5c5146] tabular-nums">
          {approvedProjects.length} konten siap • {managementState.publications.length} catatan publikasi
        </span>
      </div>

      {!perm.allowed && (
        <div className="flex items-center gap-2 rounded-xl border border-[#e6c99b] bg-[#fdf6e7] px-3.5 py-2.5 text-xs text-[#8a5a19]">
          <Lock className="h-4 w-4 shrink-0" />
          <span>{perm.reason}</span>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            feedback.ok
              ? 'border-[#b9d7c2] bg-[#eef7f0] text-[#285939]'
              : 'border-[#efc4c4] bg-[#fdf1f1] text-[#8f2929]'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3"
      >
        <div className="text-xs font-bold uppercase tracking-wider text-[#6e6357]">
          Catat / Perbarui Status Publikasi Manual
        </div>

        {approvedProjects.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#d8cbb4] bg-[#faf4e8]/60 px-3 py-4 text-xs text-[#6e6357]">
            Belum ada proyek konten dengan status Approved / Ready for Manual Publishing. Selesaikan persetujuan Owner terlebih dahulu di Unified Approval Center atau Content Studio.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5c5146]">
                Konten Disetujui Owner
              </label>
              <select
                value={activeProjId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b]"
              >
                {approvedProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.productName} ({p.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5c5146]">Platform</label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as PublishingPlatform)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b]"
              >
                {PLATFORMS.map((pl) => (
                  <option key={pl} value={pl}>
                    {pl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5c5146]">
                Status Publikasi
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ManualPublicationStatus)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b]"
              >
                {PUB_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold text-[#5c5146]">
                Published URL (wajib saat Published)
              </label>
              <input
                type="url"
                value={publishedUrl}
                onChange={(e) => setPublishedUrl(e.target.value)}
                placeholder="https://www.threads.net/@akun/post/..."
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#5c5146]">
                Tanggal Publish / Jadwal Manual
              </label>
              <input
                type="date"
                value={status === 'Scheduled Manually' ? scheduledAt : publishedAt}
                onChange={(e) =>
                  status === 'Scheduled Manually'
                    ? setScheduledAt(e.target.value)
                    : setPublishedAt(e.target.value)
                }
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b] font-mono"
              />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-[11px] font-semibold text-[#5c5146]">
                Catatan Manual Publishing
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan waktu posting atau keterangan tautan Shopee Affiliate..."
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs text-[#3b332b]"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={!perm.allowed}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#7c5295] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#694380] disabled:opacity-45 whitespace-nowrap"
              >
                <SendHorizontal className="h-3.5 w-3.5" />
                <span>Simpan Catatan Manual</span>
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Recorded Publications Table */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#6e6357]">
          Riwayat Publikasi Manual ({managementState.publications.length})
        </h3>
        {managementState.publications.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#d8cbb4] bg-[#faf4e8]/50 px-4 py-6 text-center text-xs text-[#6e6357]">
            Belum ada catatan publikasi manual yang disimpan.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#dfd4c0] bg-[#fffcf5]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#dfd4c0] bg-[#faf4e8] text-[11px] font-semibold text-[#5c5146]">
                <tr>
                  <th className="px-3 py-2">Produk / Kampanye</th>
                  <th className="px-3 py-2">Writer</th>
                  <th className="px-3 py-2">Platform</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">URL</th>
                  <th className="px-3 py-2">Tanggal</th>
                  <th className="px-3 py-2">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee5d3]">
                {managementState.publications.map((pub) => (
                  <tr key={pub.id} className="hover:bg-[#faf4e8]/60">
                    <td className="px-3 py-2 font-semibold text-[#3b332b]">
                      {pub.productName}
                      <div className="text-[10px] font-mono text-[#6e6357]">{pub.campaignId}</div>
                    </td>
                    <td className="px-3 py-2 text-[#5c5146]">{pub.writerName}</td>
                    <td className="px-3 py-2 text-[#3b332b]">{pub.platform}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                          pub.status === 'Published'
                            ? 'bg-[#dcfce7] text-[#166534]'
                            : pub.status === 'Publication Failed' || pub.status === 'Cancelled'
                              ? 'bg-[#fee2e2] text-[#991b1b]'
                              : 'bg-[#fef3c7] text-[#92400e]'
                        }`}
                      >
                        {pub.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-[#5c5146]">
                      {pub.publishedUrl ? (
                        <span className="inline-flex items-center gap-1 break-all">
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span>{pub.publishedUrl.slice(0, 42)}</span>
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] tabular-nums">
                      {pub.publishedAt ?? pub.scheduledAt ?? '-'}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-[#6e6357]">{pub.notes || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
