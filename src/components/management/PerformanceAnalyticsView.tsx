import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart2,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  PlusCircle,
  TrendingUp,
} from 'lucide-react';
import { canRecordPerformanceMetrics } from '../../management/logic/managementPermissions';
import {
  aggregatePerformanceDashboard,
  CsvImportPreview,
  ManualPerformanceInput,
  previewPerformanceCsvImport,
} from '../../management/logic/performanceAnalyticsEngine';
import {
  CsvColumnMapping,
  ManagementState,
  PublishingPlatform,
} from '../../management/types';
import { OrganizationState } from '../../organization/types';

export interface PerformanceAnalyticsViewProps {
  activeActorId: string;
  orgState: OrganizationState;
  managementState: ManagementState;
  onAddManualPerformance: (input: ManualPerformanceInput) => {
    ok: boolean;
    error?: string;
  };
  onImportPerformanceCsv: (params: {
    fileName: string;
    csvText: string;
    mapping?: CsvColumnMapping;
    defaultCampaignId?: string;
    defaultProductId?: string;
    defaultContentId?: string;
    defaultWriterId?: string;
  }) => {
    ok: boolean;
    error?: string;
    importedRows?: number;
    duplicateRows?: number;
    invalidRows?: number;
  };
}

type PerfSubTab =
  | 'overview'
  | 'manual_input'
  | 'csv_import'
  | 'records_log';

export const PerformanceAnalyticsView: React.FC<PerformanceAnalyticsViewProps> = ({
  activeActorId,
  orgState,
  managementState,
  onAddManualPerformance,
  onImportPerformanceCsv,
}) => {
  const [subTab, setSubTab] = useState<PerfSubTab>('overview');
  const [breakdownTab, setBreakdownTab] = useState<
    'campaign' | 'product' | 'writer' | 'platform'
  >('campaign');
  const [compareCampaignA, setCompareCampaignA] = useState<string>(
    () => managementState.campaigns[0]?.campaignId ?? '',
  );
  const [compareCampaignB, setCompareCampaignB] = useState<string>(
    () => managementState.campaigns[1]?.campaignId ?? '',
  );
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Manual Entry form state
  const [mCampaignId, setMCampaignId] = useState(
    () => managementState.campaigns[0]?.campaignId ?? '',
  );
  const [mProductId, setMProductId] = useState(
    () => managementState.campaigns[0]?.productId ?? '',
  );
  const [mContentId, setMContentId] = useState(
    () => managementState.campaigns[0]?.relatedContentProjectIds[0] ?? 'draft_manual',
  );
  const [mWriterId, setMWriterId] = useState('writer_1');
  const [mPlatform, setMPlatform] = useState<PublishingPlatform>('Threads');
  const [mUrl, setMUrl] = useState('');
  const [mPubDate, setMPubDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mMeasDate, setMMeasDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mViews, setMViews] = useState('');
  const [mClicks, setMClicks] = useState('');
  const [mOrders, setMOrders] = useState('');
  const [mCommission, setMCommission] = useState('');
  const [mRevenue, setMRevenue] = useState('');
  const [mNotes, setMNotes] = useState('');

  // CSV Import state
  const [csvFileName, setCsvFileName] = useState('shopee_affiliate_report.csv');
  const [csvText, setCsvText] = useState('');
  const [csvMapping, setCsvMapping] = useState<CsvColumnMapping>({});
  const [csvPreview, setCsvPreview] = useState<CsvImportPreview | null>(null);

  const perm = useMemo(
    () => canRecordPerformanceMetrics(orgState, activeActorId),
    [activeActorId, orgState],
  );

  const dashboard = useMemo(
    () =>
      aggregatePerformanceDashboard({
        records: managementState.performanceRecords,
        campaigns: managementState.campaigns,
        orgState,
      }),
    [managementState.campaigns, managementState.performanceRecords, orgState],
  );

  const writers = useMemo(
    () =>
      orgState.employees.filter(
        (e) => e.divisionId === 'div_creative' && e.roleTier === 'employee',
      ),
    [orgState.employees],
  );

  const handleSelectManualCampaign = (cid: string) => {
    setMCampaignId(cid);
    const found = managementState.campaigns.find((c) => c.campaignId === cid);
    if (found) {
      setMProductId(found.productId);
      if (found.relatedContentProjectIds[0]) {
        setMContentId(found.relatedContentProjectIds[0]);
      }
      if (found.writerIds[0]) {
        setMWriterId(found.writerIds[0]);
      }
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numOrNull = (val: string) => (val.trim() === '' ? null : Number(val));
    const res = onAddManualPerformance({
      campaignId: mCampaignId,
      productId: mProductId,
      contentId: mContentId,
      writerId: mWriterId,
      platform: mPlatform,
      publishedUrl: mUrl,
      publicationDate: mPubDate,
      measurementDate: mMeasDate,
      views: numOrNull(mViews),
      clicks: numOrNull(mClicks),
      orders: numOrNull(mOrders),
      commission: numOrNull(mCommission),
      revenue: numOrNull(mRevenue),
      notes: mNotes,
    });
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error ?? 'Gagal menyimpan data performa.' });
      return;
    }
    setFeedback({
      ok: true,
      text: 'Data performa manual tersimpan dan CTR / Conversion Rate / EPC dihitung ulang.',
    });
    setMViews('');
    setMClicks('');
    setMOrders('');
    setMCommission('');
    setMRevenue('');
    setMNotes('');
    setSubTab('overview');
  };

  const handlePreviewCsv = (raw: string, customMapping?: CsvColumnMapping) => {
    const preview = previewPerformanceCsvImport({
      csvText: raw,
      mapping: customMapping ?? csvMapping,
      existingRecords: managementState.performanceRecords,
      campaigns: managementState.campaigns,
      actorId: activeActorId,
      defaultCampaignId: managementState.campaigns[0]?.campaignId,
      defaultProductId: managementState.campaigns[0]?.productId,
      defaultContentId: managementState.campaigns[0]?.relatedContentProjectIds[0] ?? 'csv_content',
      defaultWriterId: writers[0]?.id ?? 'writer_1',
    });
    setCsvMapping(preview.mapping);
    setCsvPreview(preview);
  };

  const handleCommitCsv = () => {
    const res = onImportPerformanceCsv({
      fileName: csvFileName,
      csvText,
      mapping: csvMapping,
      defaultCampaignId: managementState.campaigns[0]?.campaignId,
      defaultProductId: managementState.campaigns[0]?.productId,
      defaultContentId: managementState.campaigns[0]?.relatedContentProjectIds[0] ?? 'csv_content',
      defaultWriterId: writers[0]?.id ?? 'writer_1',
    });
    if (!res.ok) {
      setFeedback({ ok: false, text: res.error ?? 'Import CSV gagal.' });
      return;
    }
    setFeedback({
      ok: true,
      text: `Import CSV selesai: ${res.importedRows ?? 0} baris disimpan, ${res.duplicateRows ?? 0} duplikat dilewati, ${res.invalidRows ?? 0} invalid ditolak.`,
    });
    setCsvPreview(null);
    setCsvText('');
    setSubTab('overview');
  };

  const activeRows =
    breakdownTab === 'campaign'
      ? dashboard.byCampaign
      : breakdownTab === 'product'
        ? dashboard.byProduct
        : breakdownTab === 'writer'
          ? dashboard.byWriter
          : dashboard.byPlatform;

  const cmpAStats = dashboard.byCampaign.find((c) => c.key === compareCampaignA);
  const cmpBStats = dashboard.byCampaign.find((c) => c.key === compareCampaignB);

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'overview', label: 'Analytics Dashboard' },
            { id: 'manual_input', label: 'Manual Data Entry' },
            { id: 'csv_import', label: 'Import CSV Shopee' },
            { id: 'records_log', label: `Data & Import Log (${managementState.performanceRecords.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as PerfSubTab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[#3b332b] text-[#fffcf5]'
                  : 'border border-[#dfd4c0] bg-[#fffcf5] text-[#5c5146] hover:text-[#3b332b]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="text-[11px] text-[#5c5146] tabular-nums">
          Kelengkapan Data: <strong>{dashboard.summary.completenessPercent}%</strong>
        </div>
      </div>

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

      {subTab === 'overview' && (
        <div className="space-y-5">
          {/* 7 Required KPI Tiles */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {[
              {
                label: 'Total Views',
                val: dashboard.summary.totalViews.toLocaleString('id-ID'),
              },
              {
                label: 'Total Clicks',
                val: dashboard.summary.totalClicks.toLocaleString('id-ID'),
              },
              {
                label: 'Total Orders',
                val: dashboard.summary.totalOrders.toLocaleString('id-ID'),
              },
              {
                label: 'Total Komisi',
                val: `Rp ${dashboard.summary.totalCommissionIdr.toLocaleString('id-ID')}`,
              },
              {
                label: 'Rata-rata CTR',
                val:
                  dashboard.summary.averageCtrPercent === null
                    ? 'N/A'
                    : `${dashboard.summary.averageCtrPercent.toFixed(2)}%`,
              },
              {
                label: 'Conv. Rate',
                val:
                  dashboard.summary.averageConversionRatePercent === null
                    ? 'N/A'
                    : `${dashboard.summary.averageConversionRatePercent.toFixed(2)}%`,
              },
              {
                label: 'EPC (Komisi/Klik)',
                val:
                  dashboard.summary.epcIdr === null
                    ? 'N/A'
                    : `Rp ${Math.round(dashboard.summary.epcIdr).toLocaleString('id-ID')}`,
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] px-3 py-2.5"
              >
                <div className="text-[11px] font-medium text-[#6e6357]">{kpi.label}</div>
                <div className="mt-1 font-mono text-base font-bold text-[#3b332b] tabular-nums">
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#eee5d3] bg-[#faf4e8]/70 px-3.5 py-2 text-[11px] text-[#5c5146]">
            Kelengkapan metrik: <strong>{dashboard.summary.completenessPercent}%</strong> —{' '}
            {dashboard.summary.missingFieldsNote}.{' '}
            {dashboard.summary.totalRevenueIdr !== null
              ? `Total Revenue tercatat terpisah: Rp ${dashboard.summary.totalRevenueIdr.toLocaleString('id-ID')}.`
              : ''}
          </div>

          {managementState.performanceRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#d8cbb4] bg-[#faf4e8]/50 px-4 py-8 text-center space-y-3">
              <div className="text-xs text-[#5c5146]">
                Belum ada catatan performa aktual. Sistem tidak membuat angka performa palsu.
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubTab('manual_input')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>Input Performa Manual</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('csv_import')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-3 py-1.5 text-xs font-semibold text-[#3b332b]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Import CSV Shopee</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* SVG Actual Trend Chart */}
              <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-bold text-[#3b332b]">
                    <TrendingUp className="h-4 w-4 text-[#5c8d6d]" />
                    <span>Tren Komisi & Klik Harian (Data Aktual)</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#6e6357] tabular-nums">
                    {dashboard.byDate.length} titik tanggal
                  </span>
                </div>
                <div className="flex items-end gap-2 overflow-x-auto pt-3 pb-1">
                  {(() => {
                    const maxComm = Math.max(
                      1,
                      ...dashboard.byDate.map((d) => d.commissionIdr),
                    );
                    return dashboard.byDate.map((point) => {
                      const heightPct = Math.max(
                        8,
                        Math.round((point.commissionIdr / maxComm) * 100),
                      );
                      return (
                        <div
                          key={point.key}
                          className="flex min-w-[68px] flex-col items-center gap-1"
                        >
                          <div className="font-mono text-[10px] font-semibold text-[#285939] tabular-nums">
                            Rp {Math.round(point.commissionIdr / 1000)}k
                          </div>
                          <div className="flex h-24 w-7 items-end rounded bg-[#faf4e8] p-0.5">
                            <div
                              className="w-full rounded-sm bg-[#5c8d6d]"
                              style={{ height: `${heightPct}%` }}
                              title={`${point.label}: ${point.clicks} klik, Komisi Rp ${point.commissionIdr.toLocaleString('id-ID')}`}
                            />
                          </div>
                          <div className="font-mono text-[10px] text-[#6e6357] tabular-nums">
                            {point.label.slice(5)}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              {/* Period Comparisons */}
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                {[
                  dashboard.comparisons.todayVsYesterday,
                  dashboard.comparisons.thisWeekVsLastWeek,
                  dashboard.comparisons.thisMonthVsLastMonth,
                ].map((cmp) => (
                  <div
                    key={cmp.label}
                    className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-3 text-xs space-y-1"
                  >
                    <div className="font-bold text-[#3b332b]">{cmp.label}</div>
                    <div className="font-mono text-[11px] text-[#5c5146] tabular-nums">
                      Komisi: Rp {cmp.currentCommissionIdr.toLocaleString('id-ID')} vs Rp{' '}
                      {cmp.previousCommissionIdr.toLocaleString('id-ID')} (
                      {cmp.commissionDeltaPercent === null
                        ? 'N/A'
                        : `${cmp.commissionDeltaPercent > 0 ? '+' : ''}${cmp.commissionDeltaPercent}%`}
                      )
                    </div>
                    <div className="font-mono text-[11px] text-[#6e6357] tabular-nums">
                      Klik: {cmp.currentClicks} vs {cmp.previousClicks} • Order:{' '}
                      {cmp.currentOrders} vs {cmp.previousOrders}
                    </div>
                  </div>
                ))}
              </div>

              {/* Campaign vs Campaign Comparison */}
              {managementState.campaigns.length >= 2 && (
                <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8]/60 p-3 text-xs space-y-2">
                  <div className="font-bold text-[#3b332b]">
                    Perbandingan Antar Kampanye
                  </div>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {[
                      {
                        label: 'Kampanye A',
                        val: compareCampaignA,
                        onChange: setCompareCampaignA,
                        stats: cmpAStats,
                      },
                      {
                        label: 'Kampanye B',
                        val: compareCampaignB,
                        onChange: setCompareCampaignB,
                        stats: cmpBStats,
                      },
                    ].map((side) => (
                      <div
                        key={side.label}
                        className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] p-2.5 space-y-1.5"
                      >
                        <select
                          value={side.val}
                          onChange={(e) => side.onChange(e.target.value)}
                          className="w-full rounded border border-[#dfd4c0] bg-[#faf4e8] px-2 py-1 text-xs font-semibold"
                        >
                          {managementState.campaigns.map((c) => (
                            <option key={c.campaignId} value={c.campaignId}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                        <div className="font-mono text-[11px] text-[#5c5146] tabular-nums">
                          {side.stats
                            ? `Klik ${side.stats.clicks} | Order ${side.stats.orders} | CTR ${side.stats.ctrPercent ?? 'N/A'}% | Conv ${side.stats.conversionRatePercent ?? 'N/A'}% | Komisi Rp ${side.stats.commissionIdr.toLocaleString('id-ID')}`
                            : 'Belum ada data performa untuk kampanye ini.'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Dimension Breakdown Table */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <BarChart2 className="h-4 w-4 text-[#5c8d6d]" />
                  {(
                    [
                      { id: 'campaign', label: 'Per Kampanye' },
                      { id: 'product', label: 'Per Produk' },
                      { id: 'writer', label: 'Per Writer' },
                      { id: 'platform', label: 'Per Platform' },
                    ] as const
                  ).map((bt) => (
                    <button
                      key={bt.id}
                      type="button"
                      onClick={() => setBreakdownTab(bt.id)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        breakdownTab === bt.id
                          ? 'bg-[#5c8d6d] text-white'
                          : 'border border-[#dfd4c0] bg-[#fffcf5] text-[#5c5146]'
                      }`}
                    >
                      {bt.label}
                    </button>
                  ))}
                </div>
                <div className="overflow-x-auto rounded-xl border border-[#dfd4c0] bg-[#fffcf5]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#dfd4c0] bg-[#faf4e8] text-[11px] font-semibold text-[#5c5146]">
                      <tr>
                        <th className="px-3 py-2">Dimensi</th>
                        <th className="px-3 py-2 text-right">Baris</th>
                        <th className="px-3 py-2 text-right">Views</th>
                        <th className="px-3 py-2 text-right">Clicks</th>
                        <th className="px-3 py-2 text-right">Orders</th>
                        <th className="px-3 py-2 text-right">CTR</th>
                        <th className="px-3 py-2 text-right">Conv. Rate</th>
                        <th className="px-3 py-2 text-right">EPC</th>
                        <th className="px-3 py-2 text-right">Komisi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eee5d3] font-mono tabular-nums">
                      {activeRows.map((row) => (
                        <tr key={row.key} className="hover:bg-[#faf4e8]/60">
                          <td className="px-3 py-2 font-sans font-semibold text-[#3b332b]">
                            {row.label}
                          </td>
                          <td className="px-3 py-2 text-right">{row.recordsCount}</td>
                          <td className="px-3 py-2 text-right">
                            {row.views.toLocaleString('id-ID')}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {row.clicks.toLocaleString('id-ID')}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {row.orders.toLocaleString('id-ID')}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {row.ctrPercent === null ? 'N/A' : `${row.ctrPercent}%`}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {row.conversionRatePercent === null
                              ? 'N/A'
                              : `${row.conversionRatePercent}%`}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {row.epcIdr === null
                              ? 'N/A'
                              : `Rp ${Math.round(row.epcIdr).toLocaleString('id-ID')}`}
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-[#285939]">
                            Rp {row.commissionIdr.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {subTab === 'manual_input' && (
        <form
          onSubmit={handleManualSubmit}
          className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6e6357]">
              Manual Data Entry Performa Konten
            </h4>
            {!perm.allowed && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#8a5a19]">
                <Lock className="h-3.5 w-3.5" />
                <span>{perm.reason}</span>
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Kampanye</label>
              <select
                value={mCampaignId}
                onChange={(e) => handleSelectManualCampaign(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5"
              >
                <option value="">-- Pilih / Ketik Manual --</option>
                {managementState.campaigns.map((c) => (
                  <option key={c.campaignId} value={c.campaignId}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Campaign ID</label>
              <input
                type="text"
                required
                value={mCampaignId}
                onChange={(e) => setMCampaignId(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Product ID</label>
              <input
                type="text"
                required
                value={mProductId}
                onChange={(e) => setMProductId(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Content / Draft ID</label>
              <input
                type="text"
                required
                value={mContentId}
                onChange={(e) => setMContentId(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Writer</label>
              <select
                value={mWriterId}
                onChange={(e) => setMWriterId(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5"
              >
                {writers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.id})
                  </option>
                ))}
                <option value="unknown_writer">Unknown / Lainnya</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Platform</label>
              <select
                value={mPlatform}
                onChange={(e) => setMPlatform(e.target.value as PublishingPlatform)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5"
              >
                {(['Threads', 'Instagram', 'TikTok', 'Facebook', 'YouTube Shorts', 'Shopee Video', 'Other'] as const).map(
                  (p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Tanggal Pengukuran</label>
              <input
                type="date"
                required
                value={mMeasDate}
                onChange={(e) => setMMeasDate(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Tanggal Publikasi</label>
              <input
                type="date"
                value={mPubDate}
                onChange={(e) => setMPubDate(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Published URL</label>
              <input
                type="text"
                value={mUrl}
                onChange={(e) => setMUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Views (opsional)</label>
              <input
                type="number"
                min={0}
                value={mViews}
                onChange={(e) => setMViews(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Clicks (opsional)</label>
              <input
                type="number"
                min={0}
                value={mClicks}
                onChange={(e) => setMClicks(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Orders (opsional)</label>
              <input
                type="number"
                min={0}
                value={mOrders}
                onChange={(e) => setMOrders(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Komisi IDR (opsional)</label>
              <input
                type="number"
                min={0}
                value={mCommission}
                onChange={(e) => setMCommission(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">
                Revenue IDR (opsional, terpisah dari Komisi)
              </label>
              <input
                type="number"
                min={0}
                value={mRevenue}
                onChange={(e) => setMRevenue(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#5c5146]">Catatan</label>
              <input
                type="text"
                value={mNotes}
                onChange={(e) => setMNotes(e.target.value)}
                className="w-full rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={!perm.allowed}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4c795b] disabled:opacity-45"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>Simpan Metrik Performa</span>
          </button>
        </form>
      )}

      {subTab === 'csv_import' && (
        <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#6e6357]">
                Impor CSV Laporan Resmi Shopee Affiliate (Tanpa Login / Scraping)
              </h4>
              <p className="text-[11px] text-[#6e6357]">
                Mendukung preview sebelum simpan, mapping kolom eksplisit, deteksi duplikat, dan penolakan baris invalid tanpa menghapus data lama.
              </p>
            </div>
            <label className="cursor-pointer rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]">
              Pilih File CSV
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setCsvFileName(file.name);
                  void file.text().then((txt) => {
                    setCsvText(txt);
                    handlePreviewCsv(txt);
                  });
                }}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={csvFileName}
              onChange={(e) => setCsvFileName(e.target.value)}
              placeholder="Nama sumber file CSV"
              className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => handlePreviewCsv(csvText)}
              disabled={!csvText.trim()}
              className="rounded-lg border border-[#3b332b] bg-[#3b332b] px-3 py-1.5 text-xs font-semibold text-[#fffcf5] disabled:opacity-45"
            >
              Analisis & Preview CSV
            </button>
          </div>

          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="Tempel isi CSV (mis. campaignId,productId,contentId,writerId,platform,measurementDate,views,clicks,orders,commission)..."
            className="w-full rounded-lg border border-[#dfd4c0] bg-[#faf4e8]/50 p-2.5 font-mono text-[11px]"
          />

          {csvPreview && (
            <div className="space-y-3 rounded-xl border border-[#dfd4c0] bg-[#faf4e8]/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-semibold text-[#3b332b]">
                  Preview: <span className="text-[#166534]">{csvPreview.validRows.length} Valid</span> •{' '}
                  <span className="text-[#92400e]">{csvPreview.duplicateRows.length} Duplikat</span> •{' '}
                  <span className="text-[#991b1b]">{csvPreview.invalidRows.length} Invalid</span>
                </div>
                <button
                  type="button"
                  disabled={!perm.allowed || csvPreview.validRows.length === 0}
                  onClick={handleCommitCsv}
                  className="rounded-lg bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-45"
                >
                  Simpan {csvPreview.validRows.length} Baris Valid
                </button>
              </div>

              {csvPreview.headers.length > 0 && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7 text-[11px]">
                  {(
                    [
                      ['campaignId', 'Campaign'],
                      ['productId', 'Product'],
                      ['measurementDate', 'Tanggal'],
                      ['views', 'Views'],
                      ['clicks', 'Clicks'],
                      ['orders', 'Orders'],
                      ['commission', 'Komisi'],
                    ] as const
                  ).map(([field, label]) => (
                    <div key={field}>
                      <div className="mb-0.5 font-semibold text-[#5c5146]">{label}</div>
                      <select
                        value={csvMapping[field] ?? ''}
                        onChange={(e) => {
                          const updated = { ...csvMapping, [field]: e.target.value || undefined };
                          setCsvMapping(updated);
                          handlePreviewCsv(csvText, updated);
                        }}
                        className="w-full rounded border border-[#dfd4c0] bg-[#fffcf5] px-1.5 py-1"
                      >
                        <option value="">(Auto / Default)</option>
                        {csvPreview.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}

              {csvPreview.warnings.length > 0 && (
                <div className="text-[11px] text-[#8a5a19]">
                  {csvPreview.warnings.join(' | ')}
                </div>
              )}

              <div className="max-h-40 overflow-y-auto rounded-lg border border-[#dfd4c0] bg-[#fffcf5]">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-[#dfd4c0] bg-[#faf4e8]">
                    <tr>
                      <th className="px-2 py-1">Baris</th>
                      <th className="px-2 py-1">Status</th>
                      <th className="px-2 py-1">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eee5d3]">
                    {csvPreview.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="px-2 py-1 font-mono">#{r.rowNumber}</td>
                        <td className="px-2 py-1 font-semibold">
                          {r.status === 'valid'
                            ? 'Valid'
                            : r.status === 'duplicate'
                              ? 'Duplikat'
                              : 'Invalid'}
                        </td>
                        <td className="px-2 py-1 text-[#5c5146]">
                          {r.reason ?? r.rawPreview}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'records_log' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-[#dfd4c0] bg-[#fffcf5]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#dfd4c0] bg-[#faf4e8] text-[11px] font-semibold text-[#5c5146]">
                <tr>
                  <th className="px-3 py-2">Tanggal</th>
                  <th className="px-3 py-2">Campaign / Konten</th>
                  <th className="px-3 py-2">Writer / Platform</th>
                  <th className="px-3 py-2 text-right">Views</th>
                  <th className="px-3 py-2 text-right">Clicks</th>
                  <th className="px-3 py-2 text-right">Orders</th>
                  <th className="px-3 py-2 text-right">CTR</th>
                  <th className="px-3 py-2 text-right">Conv.</th>
                  <th className="px-3 py-2 text-right">Komisi</th>
                  <th className="px-3 py-2">Sumber</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee5d3] font-mono tabular-nums">
                {managementState.performanceRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2">{r.measurementDate}</td>
                    <td className="px-3 py-2 font-sans">
                      <div className="font-semibold text-[#3b332b]">{r.campaignId}</div>
                      <div className="text-[10px] text-[#6e6357]">{r.contentId}</div>
                    </td>
                    <td className="px-3 py-2 font-sans">
                      {r.writerId} • {r.platform}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {r.views === null ? 'N/A' : r.views.toLocaleString('id-ID')}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {r.clicks === null ? 'N/A' : r.clicks.toLocaleString('id-ID')}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {r.orders === null ? 'N/A' : r.orders.toLocaleString('id-ID')}
                    </td>
                    <td className="px-3 py-2 text-right">{r.ctr === null ? 'N/A' : `${r.ctr}%`}</td>
                    <td className="px-3 py-2 text-right">
                      {r.conversionRate === null ? 'N/A' : `${r.conversionRate}%`}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-[#285939]">
                      {r.commission === null
                        ? 'N/A'
                        : `Rp ${r.commission.toLocaleString('id-ID')}`}
                    </td>
                    <td className="px-3 py-2 font-sans text-[11px]">{r.dataSource}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {managementState.performanceImports.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase text-[#6e6357]">
                Riwayat Impor CSV ({managementState.performanceImports.length})
              </div>
              <div className="space-y-1.5">
                {managementState.performanceImports.map((imp) => (
                  <div
                    key={imp.id}
                    className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap justify-between gap-2 font-semibold text-[#3b332b]">
                      <span>{imp.fileName}</span>
                      <span className="font-mono text-[11px] tabular-nums">
                        {new Date(imp.importedAt).toLocaleString('id-ID')}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#5c5146] tabular-nums">
                      Total {imp.totalRows} • Valid {imp.importedRows} • Duplikat{' '}
                      {imp.duplicateRows} • Invalid {imp.invalidRows}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
