import { OrganizationState } from '../../organization/types';
import {
  CampaignRecord,
  CsvColumnMapping,
  PerformanceCsvRowError,
  PerformanceDataSource,
  PerformanceImportRecord,
  PerformanceRecord,
  PublishingPlatform,
} from '../types';
import { canRecordPerformanceMetrics } from './managementPermissions';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface DeterministicPerformanceMetrics {
  ctrPercent: number | null;
  conversionRatePercent: number | null;
  epcIdr: number | null;
  ctrLabel: string;
  conversionRateLabel: string;
  epcLabel: string;
}

/**
 * Computes CTR, Conversion Rate, and EPC strictly using local deterministic arithmetic.
 * Zero-denominator or unavailable inputs MUST return null and display "N/A" (never 0 or Infinity).
 * Revenue is NEVER assumed equal to Commission.
 */
export function computeDeterministicMetrics(input: {
  views: number | null | undefined;
  clicks: number | null | undefined;
  orders: number | null | undefined;
  commission: number | null | undefined;
}): DeterministicPerformanceMetrics {
  const views = typeof input.views === 'number' && Number.isFinite(input.views) ? input.views : null;
  const clicks = typeof input.clicks === 'number' && Number.isFinite(input.clicks) ? input.clicks : null;
  const orders = typeof input.orders === 'number' && Number.isFinite(input.orders) ? input.orders : null;
  const commission =
    typeof input.commission === 'number' && Number.isFinite(input.commission)
      ? input.commission
      : null;

  const ctrPercent =
    views !== null && views > 0 && clicks !== null && clicks >= 0
      ? Number(((clicks / views) * 100).toFixed(2))
      : null;

  const conversionRatePercent =
    clicks !== null && clicks > 0 && orders !== null && orders >= 0
      ? Number(((orders / clicks) * 100).toFixed(2))
      : null;

  const epcIdr =
    clicks !== null && clicks > 0 && commission !== null && commission >= 0
      ? Number((commission / clicks).toFixed(2))
      : null;

  return {
    ctrPercent,
    conversionRatePercent,
    epcIdr,
    ctrLabel: ctrPercent === null ? 'N/A' : `${ctrPercent.toFixed(2)}%`,
    conversionRateLabel:
      conversionRatePercent === null ? 'N/A' : `${conversionRatePercent.toFixed(2)}%`,
    epcLabel:
      epcIdr === null ? 'N/A' : `Rp ${Math.round(epcIdr).toLocaleString('id-ID')}`,
  };
}

export function buildPerformanceDedupeKey(input: {
  campaignId: string;
  contentId: string;
  platform: string;
  measurementDate: string;
  publishedUrl: string;
}): string {
  return [
    input.campaignId.trim().toLowerCase(),
    input.contentId.trim().toLowerCase(),
    input.platform.trim().toLowerCase(),
    input.measurementDate.trim(),
    input.publishedUrl.trim().toLowerCase(),
  ].join('|');
}

function normalizePlatform(raw: string | undefined): PublishingPlatform {
  const val = (raw ?? '').trim().toLowerCase();
  if (val.includes('thread')) return 'Threads';
  if (val.includes('insta') || val === 'ig') return 'Instagram';
  if (val.includes('tiktok')) return 'TikTok';
  if (val.includes('facebook') || val === 'fb') return 'Facebook';
  if (val.includes('youtube') || val.includes('short')) return 'YouTube Shorts';
  if (val.includes('shopee')) return 'Shopee Video';
  return 'Threads';
}

function parseOptionalNonNegNumber(raw: unknown): { ok: boolean; value: number | null; reason?: string } {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) {
      return { ok: false, value: null, reason: 'Angka tidak boleh negatif atau NaN.' };
    }
    return { ok: true, value: raw };
  }
  const str = String(raw).trim();
  if (!str || /^(-|n\/a|na|null|unknown|tidak tersedia)$/i.test(str)) {
    return { ok: true, value: null };
  }
  const cleaned = str.replace(/rp/gi, '').replace(/[\s,]/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '');
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { ok: false, value: null, reason: `Nilai numerik tidak valid: "${str}"` };
  }
  return { ok: true, value: parsed };
}

function normalizeIsoDate(raw: string | undefined): { ok: boolean; iso: string } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return { ok: false, iso: '' };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return { ok: true, iso: trimmed };
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) {
    return { ok: false, iso: '' };
  }
  return { ok: true, iso: new Date(parsed).toISOString().slice(0, 10) };
}

export interface ManualPerformanceInput {
  campaignId: string;
  productId: string;
  contentId: string;
  writerId: string;
  platform: PublishingPlatform;
  publishedUrl: string;
  publicationDate: string;
  measurementDate: string;
  views: number | null;
  clicks: number | null;
  orders: number | null;
  commission: number | null;
  revenue?: number | null;
  dataSource?: PerformanceDataSource;
  notes?: string;
}

export function recordManualPerformanceEntry(params: {
  orgState: OrganizationState;
  actorId: string;
  existingRecords: PerformanceRecord[];
  input: ManualPerformanceInput;
  now?: number;
}): {
  ok: boolean;
  record?: PerformanceRecord;
  records: PerformanceRecord[];
  error?: string;
} {
  const perm = canRecordPerformanceMetrics(params.orgState, params.actorId);
  if (!perm.allowed) {
    return { ok: false, records: params.existingRecords, error: perm.reason };
  }

  const { input } = params;
  if (!input.campaignId.trim() || !input.productId.trim() || !input.contentId.trim()) {
    return {
      ok: false,
      records: params.existingRecords,
      error: 'Campaign ID, Product ID, dan Content ID wajib diisi.',
    };
  }
  const measDate = normalizeIsoDate(input.measurementDate);
  if (!measDate.ok) {
    return {
      ok: false,
      records: params.existingRecords,
      error: 'Tanggal pengukuran performa (measurementDate) harus valid (YYYY-MM-DD).',
    };
  }
  const pubDate = normalizeIsoDate(input.publicationDate || measDate.iso);

  const viewsCheck = parseOptionalNonNegNumber(input.views);
  const clicksCheck = parseOptionalNonNegNumber(input.clicks);
  const ordersCheck = parseOptionalNonNegNumber(input.orders);
  const commCheck = parseOptionalNonNegNumber(input.commission);
  const revCheck = parseOptionalNonNegNumber(input.revenue ?? null);
  for (const chk of [viewsCheck, clicksCheck, ordersCheck, commCheck, revCheck]) {
    if (!chk.ok) {
      return {
        ok: false,
        records: params.existingRecords,
        error: chk.reason ?? 'Nilai metrik tidak boleh negatif.',
      };
    }
  }

  if (
    viewsCheck.value === null &&
    clicksCheck.value === null &&
    ordersCheck.value === null &&
    commCheck.value === null &&
    revCheck.value === null
  ) {
    return {
      ok: false,
      records: params.existingRecords,
      error: 'Minimal satu metrik performa (views, clicks, orders, commission, atau revenue) wajib tersedia.',
    };
  }

  const dedupeKey = buildPerformanceDedupeKey({
    campaignId: input.campaignId,
    contentId: input.contentId,
    platform: input.platform,
    measurementDate: measDate.iso,
    publishedUrl: input.publishedUrl,
  });

  const duplicate = params.existingRecords.find((r) => r.dedupeKey === dedupeKey);
  if (duplicate) {
    return {
      ok: false,
      records: params.existingRecords,
      error: `Duplikat terdeteksi: data performa untuk konten ${input.contentId} di ${input.platform} pada tanggal ${measDate.iso} sudah tercatat.`,
    };
  }

  const metrics = computeDeterministicMetrics({
    views: viewsCheck.value,
    clicks: clicksCheck.value,
    orders: ordersCheck.value,
    commission: commCheck.value,
  });

  const now = params.now ?? Date.now();
  const rec: PerformanceRecord = {
    id: makeId('perf'),
    campaignId: input.campaignId.trim(),
    productId: input.productId.trim(),
    contentId: input.contentId.trim(),
    writerId: input.writerId.trim() || 'unknown_writer',
    platform: input.platform,
    publishedUrl: input.publishedUrl.trim(),
    publicationDate: pubDate.ok ? pubDate.iso : measDate.iso,
    measurementDate: measDate.iso,
    views: viewsCheck.value,
    clicks: clicksCheck.value,
    orders: ordersCheck.value,
    conversionRate: metrics.conversionRatePercent,
    ctr: metrics.ctrPercent,
    epc: metrics.epcIdr,
    commission: commCheck.value,
    revenue: revCheck.value ?? null,
    dataSource: input.dataSource ?? 'Manual Entry',
    importBatchId: null,
    dedupeKey,
    notes: (input.notes ?? '').trim(),
    recordedBy: params.actorId,
    createdAt: now,
    updatedAt: now,
  };

  return {
    ok: true,
    record: rec,
    records: [rec, ...params.existingRecords],
  };
}

// =============================================================================
// Official Shopee Affiliate / Performance CSV Import Engine
// =============================================================================

export function parseCsvMatrix(csvText: string): { headers: string[]; rows: string[][] } {
  const cleanText = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleanText) return { headers: [], rows: [] };

  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        lines.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
      if (ch === '\r') i += 1;
    } else if (ch !== '\r') {
      currentCell += ch;
    }
  }
  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    lines.push(currentRow);
  }

  if (lines.length === 0) return { headers: [], rows: [] };
  return {
    headers: lines[0],
    rows: lines.slice(1),
  };
}

export function suggestPerformanceCsvMapping(headers: string[]): CsvColumnMapping {
  const findCol = (patterns: RegExp[]): string | undefined =>
    headers.find((h) => patterns.some((p) => p.test(h.toLowerCase())));

  return {
    campaignId: findCol([/campaign/, /kampanye/]),
    productId: findCol([/product[\s_]?id/, /item[\s_]?id/, /produk/]),
    contentId: findCol([/content[\s_]?id/, /draft/, /konten/]),
    writerId: findCol([/writer/, /penulis/, /author/]),
    platform: findCol([/platform/, /channel/, /sosmed/]),
    publishedUrl: findCol([/url/, /link/, /tautan/]),
    publicationDate: findCol([/pub.*date/, /publish.*date/, /tanggal.*publikasi/]),
    measurementDate: findCol([/measure.*date/, /report.*date/, /date/, /tanggal/]),
    views: findCol([/view/, /impres/, /tayang/]),
    clicks: findCol([/click/, /klik/]),
    orders: findCol([/order/, /pesanan/, /konversi/, /qty/]),
    commission: findCol([/commis/, /komisi/, /fee/]),
    revenue: findCol([/revenue/, /gmv/, /omzet/, /penjualan/]),
    notes: findCol([/note/, /catatan/, /ket/]),
  };
}

export interface CsvPreviewRowResult {
  rowNumber: number;
  status: 'valid' | 'duplicate' | 'invalid';
  reason?: string;
  record?: PerformanceRecord;
  rawPreview: string;
}

export interface CsvImportPreview {
  headers: string[];
  mapping: CsvColumnMapping;
  totalRows: number;
  validRows: PerformanceRecord[];
  duplicateRows: CsvPreviewRowResult[];
  invalidRows: CsvPreviewRowResult[];
  rows: CsvPreviewRowResult[];
  warnings: string[];
}

export function previewPerformanceCsvImport(params: {
  csvText: string;
  mapping?: CsvColumnMapping;
  existingRecords: PerformanceRecord[];
  campaigns: CampaignRecord[];
  actorId: string;
  defaultCampaignId?: string;
  defaultProductId?: string;
  defaultContentId?: string;
  defaultWriterId?: string;
  importBatchId?: string;
}): CsvImportPreview {
  const { headers, rows } = parseCsvMatrix(params.csvText);
  const autoMap = suggestPerformanceCsvMapping(headers);
  const mapping: CsvColumnMapping = { ...autoMap, ...(params.mapping ?? {}) };

  const headerIndex = new Map<string, number>();
  headers.forEach((h, idx) => headerIndex.set(h, idx));

  const readCell = (row: string[], colName: string | undefined): string => {
    if (!colName) return '';
    const idx = headerIndex.get(colName);
    if (idx === undefined) return '';
    return (row[idx] ?? '').trim();
  };

  const existingKeys = new Set(params.existingRecords.map((r) => r.dedupeKey));
  const batchKeys = new Set<string>();
  const validRows: PerformanceRecord[] = [];
  const duplicateRows: CsvPreviewRowResult[] = [];
  const invalidRows: CsvPreviewRowResult[] = [];
  const allResults: CsvPreviewRowResult[] = [];
  const warnings: string[] = [];

  if (headers.length === 0 || rows.length === 0) {
    warnings.push('CSV kosong atau tidak memiliki baris data setelah header.');
  }

  const now = Date.now();
  const batchId = params.importBatchId ?? makeId('pimp');

  rows.forEach((row, index) => {
    const rowNumber = index + 2;
    const rawPreview = row.join(', ').slice(0, 140);

    const rawCampaignId = readCell(row, mapping.campaignId) || params.defaultCampaignId || '';
    const linkedCampaign = params.campaigns.find(
      (c) =>
        c.campaignId === rawCampaignId ||
        c.name.toLowerCase() === rawCampaignId.toLowerCase() ||
        c.productId === readCell(row, mapping.productId),
    );
    const campaignId = linkedCampaign?.campaignId || rawCampaignId;
    const productId = readCell(row, mapping.productId) || linkedCampaign?.productId || params.defaultProductId || '';
    const contentId =
      readCell(row, mapping.contentId) ||
      linkedCampaign?.relatedContentProjectIds[0] ||
      params.defaultContentId ||
      '';
    const writerId =
      readCell(row, mapping.writerId) ||
      linkedCampaign?.writerIds[0] ||
      params.defaultWriterId ||
      'unknown_writer';

    if (!campaignId || !productId || !contentId) {
      const item: CsvPreviewRowResult = {
        rowNumber,
        status: 'invalid',
        reason: 'Baris kehilangan mapping Campaign ID, Product ID, atau Content ID.',
        rawPreview,
      };
      invalidRows.push(item);
      allResults.push(item);
      return;
    }

    const measDate = normalizeIsoDate(readCell(row, mapping.measurementDate));
    if (!measDate.ok) {
      const item: CsvPreviewRowResult = {
        rowNumber,
        status: 'invalid',
        reason: 'Kolom tanggal pengukuran tidak valid atau kosong.',
        rawPreview,
      };
      invalidRows.push(item);
      allResults.push(item);
      return;
    }

    const pubDate = normalizeIsoDate(readCell(row, mapping.publicationDate) || measDate.iso);
    const platform = normalizePlatform(readCell(row, mapping.platform));
    const publishedUrl = readCell(row, mapping.publishedUrl);

    const viewsChk = parseOptionalNonNegNumber(readCell(row, mapping.views));
    const clicksChk = parseOptionalNonNegNumber(readCell(row, mapping.clicks));
    const ordersChk = parseOptionalNonNegNumber(readCell(row, mapping.orders));
    const commChk = parseOptionalNonNegNumber(readCell(row, mapping.commission));
    const revChk = parseOptionalNonNegNumber(readCell(row, mapping.revenue));

    const numericErrors = [viewsChk, clicksChk, ordersChk, commChk, revChk]
      .filter((c) => !c.ok)
      .map((c) => c.reason)
      .filter(Boolean);

    if (numericErrors.length > 0) {
      const item: CsvPreviewRowResult = {
        rowNumber,
        status: 'invalid',
        reason: numericErrors.join(' '),
        rawPreview,
      };
      invalidRows.push(item);
      allResults.push(item);
      return;
    }

    if (
      viewsChk.value === null &&
      clicksChk.value === null &&
      ordersChk.value === null &&
      commChk.value === null &&
      revChk.value === null
    ) {
      const item: CsvPreviewRowResult = {
        rowNumber,
        status: 'invalid',
        reason: 'Semua kolom metrik numerik kosong pada baris ini.',
        rawPreview,
      };
      invalidRows.push(item);
      allResults.push(item);
      return;
    }

    const dedupeKey = buildPerformanceDedupeKey({
      campaignId,
      contentId,
      platform,
      measurementDate: measDate.iso,
      publishedUrl,
    });

    if (existingKeys.has(dedupeKey) || batchKeys.has(dedupeKey)) {
      const item: CsvPreviewRowResult = {
        rowNumber,
        status: 'duplicate',
        reason: `Duplikat terdeteksi (${campaignId} / ${contentId} / ${platform} / ${measDate.iso}).`,
        rawPreview,
      };
      duplicateRows.push(item);
      allResults.push(item);
      return;
    }

    batchKeys.add(dedupeKey);
    const metrics = computeDeterministicMetrics({
      views: viewsChk.value,
      clicks: clicksChk.value,
      orders: ordersChk.value,
      commission: commChk.value,
    });

    const rec: PerformanceRecord = {
      id: makeId('perf'),
      campaignId,
      productId,
      contentId,
      writerId,
      platform,
      publishedUrl,
      publicationDate: pubDate.ok ? pubDate.iso : measDate.iso,
      measurementDate: measDate.iso,
      views: viewsChk.value,
      clicks: clicksChk.value,
      orders: ordersChk.value,
      conversionRate: metrics.conversionRatePercent,
      ctr: metrics.ctrPercent,
      epc: metrics.epcIdr,
      commission: commChk.value,
      revenue: revChk.value ?? null,
      dataSource: 'Shopee Affiliate Official Report',
      importBatchId: batchId,
      dedupeKey,
      notes: readCell(row, mapping.notes),
      recordedBy: params.actorId,
      createdAt: now,
      updatedAt: now,
    };

    validRows.push(rec);
    allResults.push({
      rowNumber,
      status: 'valid',
      record: rec,
      rawPreview,
    });
  });

  if (duplicateRows.length > 0) {
    warnings.push(`${duplicateRows.length} baris duplikat dilewati untuk menjaga integritas data.`);
  }
  if (invalidRows.length > 0) {
    warnings.push(`${invalidRows.length} baris invalid ditolak tanpa menghapus data yang sudah tersimpan.`);
  }

  return {
    headers,
    mapping,
    totalRows: rows.length,
    validRows,
    duplicateRows,
    invalidRows,
    rows: allResults,
    warnings,
  };
}

export function commitPerformanceCsvImport(params: {
  orgState: OrganizationState;
  actorId: string;
  fileName: string;
  csvText: string;
  mapping?: CsvColumnMapping;
  existingRecords: PerformanceRecord[];
  existingImports: PerformanceImportRecord[];
  campaigns: CampaignRecord[];
  defaultCampaignId?: string;
  defaultProductId?: string;
  defaultContentId?: string;
  defaultWriterId?: string;
}): {
  ok: boolean;
  records: PerformanceRecord[];
  imports: PerformanceImportRecord[];
  importRecord?: PerformanceImportRecord;
  preview?: CsvImportPreview;
  error?: string;
} {
  const perm = canRecordPerformanceMetrics(params.orgState, params.actorId);
  if (!perm.allowed) {
    return {
      ok: false,
      records: params.existingRecords,
      imports: params.existingImports,
      error: perm.reason,
    };
  }

  const batchId = makeId('pimp');
  const preview = previewPerformanceCsvImport({
    csvText: params.csvText,
    mapping: params.mapping,
    existingRecords: params.existingRecords,
    campaigns: params.campaigns,
    actorId: params.actorId,
    defaultCampaignId: params.defaultCampaignId,
    defaultProductId: params.defaultProductId,
    defaultContentId: params.defaultContentId,
    defaultWriterId: params.defaultWriterId,
    importBatchId: batchId,
  });

  const rowErrors: PerformanceCsvRowError[] = [
    ...preview.invalidRows.map((r) => ({
      rowNumber: r.rowNumber,
      reason: r.reason ?? 'Baris invalid',
      rawPreview: r.rawPreview,
    })),
    ...preview.duplicateRows.map((r) => ({
      rowNumber: r.rowNumber,
      reason: r.reason ?? 'Baris duplikat',
      rawPreview: r.rawPreview,
    })),
  ];

  const importRecord: PerformanceImportRecord = {
    id: batchId,
    fileName: params.fileName.trim() || 'shopee_affiliate_report.csv',
    importedAt: Date.now(),
    importedBy: params.actorId,
    totalRows: preview.totalRows,
    importedRows: preview.validRows.length,
    duplicateRows: preview.duplicateRows.length,
    invalidRows: preview.invalidRows.length,
    warnings: preview.warnings,
    rowErrors,
    columnMapping: preview.mapping,
  };

  // Preserve ALL existing records and append valid new rows cleanly
  const nextRecords = [...preview.validRows, ...params.existingRecords];
  const nextImports = [importRecord, ...params.existingImports];

  if (preview.validRows.length === 0) {
    return {
      ok: false,
      records: params.existingRecords,
      imports: nextImports,
      importRecord,
      preview,
      error:
        preview.totalRows === 0
          ? 'File CSV kosong.'
          : 'Tidak ada baris valid baru yang diimpor (seluruh baris invalid atau duplikat).',
    };
  }

  return {
    ok: true,
    records: nextRecords,
    imports: nextImports,
    importRecord,
    preview,
  };
}

// =============================================================================
// Aggregations, Breakdowns & Period Comparisons
// =============================================================================

export interface PerformanceAggregateSummary {
  recordCount: number;
  totalViews: number;
  totalClicks: number;
  totalOrders: number;
  totalCommissionIdr: number;
  totalRevenueIdr: number | null;
  averageCtrPercent: number | null;
  averageConversionRatePercent: number | null;
  epcIdr: number | null;
  completenessPercent: number;
  missingFieldsNote: string;
}

export interface PerformanceDimensionBreakdown {
  key: string;
  label: string;
  recordsCount: number;
  views: number;
  clicks: number;
  orders: number;
  commissionIdr: number;
  revenueIdr: number | null;
  ctrPercent: number | null;
  conversionRatePercent: number | null;
  epcIdr: number | null;
}

export interface PeriodDeltaComparison {
  label: string;
  currentLabel: string;
  previousLabel: string;
  currentCommissionIdr: number;
  previousCommissionIdr: number;
  commissionDeltaPercent: number | null;
  currentClicks: number;
  previousClicks: number;
  clicksDeltaPercent: number | null;
  currentOrders: number;
  previousOrders: number;
}

export interface PerformanceDashboardSnapshot {
  summary: PerformanceAggregateSummary;
  byProduct: PerformanceDimensionBreakdown[];
  byCampaign: PerformanceDimensionBreakdown[];
  byWriter: PerformanceDimensionBreakdown[];
  byPlatform: PerformanceDimensionBreakdown[];
  byDate: PerformanceDimensionBreakdown[];
  comparisons: {
    todayVsYesterday: PeriodDeltaComparison;
    thisWeekVsLastWeek: PeriodDeltaComparison;
    thisMonthVsLastMonth: PeriodDeltaComparison;
  };
}

export function summarizePerformanceRecords(records: PerformanceRecord[]): PerformanceAggregateSummary {
  if (records.length === 0) {
    return {
      recordCount: 0,
      totalViews: 0,
      totalClicks: 0,
      totalOrders: 0,
      totalCommissionIdr: 0,
      totalRevenueIdr: null,
      averageCtrPercent: null,
      averageConversionRatePercent: null,
      epcIdr: null,
      completenessPercent: 0,
      missingFieldsNote: 'Belum ada data performa yang tercatat.',
    };
  }

  let totalViews = 0;
  let totalClicks = 0;
  let totalOrders = 0;
  let totalCommissionIdr = 0;
  let totalRevenueIdr = 0;
  let hasAnyViews = false;
  let hasAnyClicks = false;
  let hasAnyOrders = false;
  let hasAnyCommission = false;
  let hasAnyRevenue = false;

  let populatedMetricSlots = 0;
  const totalMetricSlots = records.length * 5; // views, clicks, orders, commission, revenue
  let missingViewsCount = 0;
  let missingClicksCount = 0;
  let missingOrdersCount = 0;
  let missingCommissionCount = 0;

  for (const r of records) {
    if (r.views !== null) {
      totalViews += r.views;
      hasAnyViews = true;
      populatedMetricSlots += 1;
    } else {
      missingViewsCount += 1;
    }
    if (r.clicks !== null) {
      totalClicks += r.clicks;
      hasAnyClicks = true;
      populatedMetricSlots += 1;
    } else {
      missingClicksCount += 1;
    }
    if (r.orders !== null) {
      totalOrders += r.orders;
      hasAnyOrders = true;
      populatedMetricSlots += 1;
    } else {
      missingOrdersCount += 1;
    }
    if (r.commission !== null) {
      totalCommissionIdr += r.commission;
      hasAnyCommission = true;
      populatedMetricSlots += 1;
    } else {
      missingCommissionCount += 1;
    }
    if (r.revenue !== null) {
      totalRevenueIdr += r.revenue;
      hasAnyRevenue = true;
      populatedMetricSlots += 1;
    }
  }

  const metrics = computeDeterministicMetrics({
    views: hasAnyViews ? totalViews : null,
    clicks: hasAnyClicks ? totalClicks : null,
    orders: hasAnyOrders ? totalOrders : null,
    commission: hasAnyCommission ? totalCommissionIdr : null,
  });

  const missingNotes: string[] = [];
  if (missingViewsCount > 0) missingNotes.push(`${missingViewsCount} baris tanpa Views`);
  if (missingClicksCount > 0) missingNotes.push(`${missingClicksCount} baris tanpa Clicks`);
  if (missingOrdersCount > 0) missingNotes.push(`${missingOrdersCount} baris tanpa Orders`);
  if (missingCommissionCount > 0) missingNotes.push(`${missingCommissionCount} baris tanpa Komisi`);
  if (!hasAnyRevenue) missingNotes.push('Revenue opsional belum tersedia (tetap dipisah dari Komisi)');

  return {
    recordCount: records.length,
    totalViews,
    totalClicks,
    totalOrders,
    totalCommissionIdr,
    totalRevenueIdr: hasAnyRevenue ? totalRevenueIdr : null,
    averageCtrPercent: metrics.ctrPercent,
    averageConversionRatePercent: metrics.conversionRatePercent,
    epcIdr: metrics.epcIdr,
    completenessPercent: Math.round((populatedMetricSlots / totalMetricSlots) * 100),
    missingFieldsNote:
      missingNotes.length > 0
        ? missingNotes.join(' | ')
        : 'Seluruh metrik utama & opsional terisi lengkap.',
  };
}

function groupBreakdown(
  records: PerformanceRecord[],
  keyFn: (r: PerformanceRecord) => { key: string; label: string },
  sortDescendingMetric = true,
): PerformanceDimensionBreakdown[] {
  const map = new Map<string, { label: string; rows: PerformanceRecord[] }>();
  for (const r of records) {
    const { key, label } = keyFn(r);
    const existing = map.get(key);
    if (existing) {
      existing.rows.push(r);
    } else {
      map.set(key, { label, rows: [r] });
    }
  }

  const result: PerformanceDimensionBreakdown[] = [];
  for (const [key, entry] of map.entries()) {
    const agg = summarizePerformanceRecords(entry.rows);
    result.push({
      key,
      label: entry.label,
      recordsCount: entry.rows.length,
      views: agg.totalViews,
      clicks: agg.totalClicks,
      orders: agg.totalOrders,
      commissionIdr: agg.totalCommissionIdr,
      revenueIdr: agg.totalRevenueIdr,
      ctrPercent: agg.averageCtrPercent,
      conversionRatePercent: agg.averageConversionRatePercent,
      epcIdr: agg.epcIdr,
    });
  }

  if (sortDescendingMetric) {
    result.sort((a, b) => b.commissionIdr - a.commissionIdr || b.clicks - a.clicks);
  } else {
    result.sort((a, b) => a.key.localeCompare(b.key));
  }
  return result;
}

function computeDeltaPercent(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function buildPeriodComparison(
  records: PerformanceRecord[],
  label: string,
  currentLabel: string,
  previousLabel: string,
  curStartIso: string,
  curEndIso: string,
  prevStartIso: string,
  prevEndIso: string,
): PeriodDeltaComparison {
  const curRows = records.filter(
    (r) => r.measurementDate >= curStartIso && r.measurementDate <= curEndIso,
  );
  const prevRows = records.filter(
    (r) => r.measurementDate >= prevStartIso && r.measurementDate <= prevEndIso,
  );
  const curAgg = summarizePerformanceRecords(curRows);
  const prevAgg = summarizePerformanceRecords(prevRows);

  return {
    label,
    currentLabel,
    previousLabel,
    currentCommissionIdr: curAgg.totalCommissionIdr,
    previousCommissionIdr: prevAgg.totalCommissionIdr,
    commissionDeltaPercent: computeDeltaPercent(
      curAgg.totalCommissionIdr,
      prevAgg.totalCommissionIdr,
    ),
    currentClicks: curAgg.totalClicks,
    previousClicks: prevAgg.totalClicks,
    clicksDeltaPercent: computeDeltaPercent(curAgg.totalClicks, prevAgg.totalClicks),
    currentOrders: curAgg.totalOrders,
    previousOrders: prevAgg.totalOrders,
  };
}

export function aggregatePerformanceDashboard(params: {
  records: PerformanceRecord[];
  campaigns: CampaignRecord[];
  orgState: OrganizationState;
  referenceDateIso?: string;
}): PerformanceDashboardSnapshot {
  const { records, campaigns, orgState } = params;
  const campaignNameMap = new Map(campaigns.map((c) => [c.campaignId, c.name]));
  const productNameMap = new Map(campaigns.map((c) => [c.productId, c.productName]));
  const employeeNameMap = new Map(orgState.employees.map((e) => [e.id, e.name]));

  const summary = summarizePerformanceRecords(records);

  const byProduct = groupBreakdown(records, (r) => ({
    key: r.productId,
    label: productNameMap.get(r.productId) ?? r.productId,
  }));
  const byCampaign = groupBreakdown(records, (r) => ({
    key: r.campaignId,
    label: campaignNameMap.get(r.campaignId) ?? r.campaignId,
  }));
  const byWriter = groupBreakdown(records, (r) => ({
    key: r.writerId,
    label: employeeNameMap.get(r.writerId) ?? r.writerId,
  }));
  const byPlatform = groupBreakdown(records, (r) => ({
    key: r.platform,
    label: r.platform,
  }));
  const byDate = groupBreakdown(
    records,
    (r) => ({
      key: r.measurementDate,
      label: r.measurementDate,
    }),
    false,
  );

  const refDate = params.referenceDateIso
    ? new Date(`${params.referenceDateIso}T00:00:00.000Z`)
    : new Date();
  const isoDay = (offsetDays: number) =>
    new Date(refDate.getTime() + offsetDays * 86_400_000).toISOString().slice(0, 10);

  const todayIso = isoDay(0);
  const yesterdayIso = isoDay(-1);
  const weekStartIso = isoDay(-6);
  const prevWeekStartIso = isoDay(-13);
  const prevWeekEndIso = isoDay(-7);
  const monthStartIso = isoDay(-29);
  const prevMonthStartIso = isoDay(-59);
  const prevMonthEndIso = isoDay(-30);

  return {
    summary,
    byProduct,
    byCampaign,
    byWriter,
    byPlatform,
    byDate,
    comparisons: {
      todayVsYesterday: buildPeriodComparison(
        records,
        'Hari Ini vs Kemarin',
        todayIso,
        yesterdayIso,
        todayIso,
        todayIso,
        yesterdayIso,
        yesterdayIso,
      ),
      thisWeekVsLastWeek: buildPeriodComparison(
        records,
        '7 Hari Ini vs 7 Hari Lalu',
        `${weekStartIso}..${todayIso}`,
        `${prevWeekStartIso}..${prevWeekEndIso}`,
        weekStartIso,
        todayIso,
        prevWeekStartIso,
        prevWeekEndIso,
      ),
      thisMonthVsLastMonth: buildPeriodComparison(
        records,
        '30 Hari Ini vs 30 Hari Lalu',
        `${monthStartIso}..${todayIso}`,
        `${prevMonthStartIso}..${prevMonthEndIso}`,
        monthStartIso,
        todayIso,
        prevMonthStartIso,
        prevMonthEndIso,
      ),
    },
  };
}
