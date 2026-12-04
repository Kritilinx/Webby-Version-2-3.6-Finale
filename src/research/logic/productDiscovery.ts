import {
  DataProvenance,
  DiscoveryInputMethod,
  ProductCandidate,
  ProductSourceRecord,
  ScoringConfigRecord,
  TrackedField,
} from '../types';
import { scoreProductCandidate } from './productScoring';
import { desktopApiFetch } from '../../services/desktopApiClient';

export function unknownField<T>(note = 'Tidak tersedia / Belum diverifikasi'): TrackedField<T> {
  return {
    value: null,
    provenance: 'unknown',
    sourceLabel: 'Tidak tersedia',
    retrievedAt: null,
    note,
  };
}

export function trackedField<T>(
  value: T | null | undefined,
  provenance: DataProvenance,
  sourceLabel: string,
  retrievedAt = Date.now(),
  note?: string,
): TrackedField<T> {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
    return unknownField<T>(note);
  }
  return {
    value,
    provenance: provenance === 'unknown' ? 'user_provided' : provenance,
    sourceLabel,
    retrievedAt,
    note,
  };
}

export interface ParsedShopeeUrlResult {
  valid: boolean;
  canonicalUrl: string;
  canonicalKey: string;
  shopId: string | null;
  itemId: string | null;
  slugTitle: string | null;
  error?: string;
}

const VALID_SHOPEE_DOMAINS = new Set([
  'shopee.co.id',
  'www.shopee.co.id',
  'shopee.com',
  'www.shopee.com',
  'shp.ee',
  's.shopee.co.id',
]);

export function parseShopeeUrl(rawUrl: string): ParsedShopeeUrlResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      canonicalUrl: '',
      canonicalKey: '',
      shopId: null,
      itemId: null,
      slugTitle: null,
      error: 'URL produk Shopee wajib diisi.',
    };
  }

  let parsed: URL;
  try {
    const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
    const candidateUrl = hasScheme ? trimmed : `https://${trimmed}`;
    parsed = new URL(candidateUrl);
  } catch {
    return {
      valid: false,
      canonicalUrl: '',
      canonicalKey: '',
      shopId: null,
      itemId: null,
      slugTitle: null,
      error: 'Format URL tidak valid.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      canonicalUrl: '',
      canonicalKey: '',
      shopId: null,
      itemId: null,
      slugTitle: null,
      error: 'Hanya protokol HTTP/HTTPS yang didukung.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      canonicalUrl: '',
      canonicalKey: '',
      shopId: null,
      itemId: null,
      slugTitle: null,
      error: 'URL dengan kredensial ditolak.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!VALID_SHOPEE_DOMAINS.has(host)) {
    return {
      valid: false,
      canonicalUrl: '',
      canonicalKey: '',
      shopId: null,
      itemId: null,
      slugTitle: null,
      error: 'Domain harus berasal dari Shopee resmi (shopee.co.id, shopee.com, shp.ee, s.shopee.co.id).',
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const canonicalUrl = `https://${host}${cleanPath}`;

  let shopId: string | null = null;
  let itemId: string | null = null;
  let slugTitle: string | null = null;

  const iMatch = cleanPath.match(/^\/(.+?)-i\.(\d+)\.(\d+)$/);
  if (iMatch) {
    slugTitle = decodeURIComponent(iMatch[1]).replace(/[-_]+/g, ' ').trim();
    shopId = iMatch[2];
    itemId = iMatch[3];
  } else {
    const prodMatch = cleanPath.match(/\/product\/(\d+)\/(\d+)/);
    if (prodMatch) {
      shopId = prodMatch[1];
      itemId = prodMatch[2];
    } else {
      const anyIdMatch = cleanPath.match(/-i\.(\d+)\.(\d+)/);
      if (anyIdMatch) {
        shopId = anyIdMatch[1];
        itemId = anyIdMatch[2];
      }
    }
  }

  const canonicalKey =
    shopId && itemId
      ? `shopee:${shopId}:${itemId}`
      : `url:${host}${cleanPath.toLowerCase()}`;

  return {
    valid: true,
    canonicalUrl,
    canonicalKey,
    shopId,
    itemId,
    slugTitle: slugTitle || null,
  };
}

export interface AddProductCandidateInput {
  sessionId?: string | null;
  inputMethod: DiscoveryInputMethod;
  provenance?: DataProvenance;
  sourceName?: string;
  productUrl?: string;
  name?: string;
  category?: string;
  priceIdr?: number | null;
  priceRangeLabel?: string | null;
  variations?: string[];
  sellerName?: string | null;
  sellerType?: string | null;
  salesVolumeMonthly?: number | null;
  commissionRatePercent?: number | null;
  estimatedCommissionIdr?: number | null;
  rating?: number | null;
  reviewCount?: number | null;
  trendSignalScore?: number | null;
  competitorCount?: number | null;
  sellerQualityNote?: string | null;
  rawNotes?: string;
  createdBy: string;
  publicMetaCheckedAt?: number | null;
}

export interface DiscoveryMutationResult {
  ok: boolean;
  candidates: ProductCandidate[];
  sources: ProductSourceRecord[];
  addedCandidate?: ProductCandidate;
  addedSource?: ProductSourceRecord;
  duplicateOfId?: string;
  error?: string;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function registerProductCandidate(
  existingCandidates: ProductCandidate[],
  existingSources: ProductSourceRecord[],
  scoringConfig: ScoringConfigRecord,
  input: AddProductCandidateInput,
  now = Date.now(),
): DiscoveryMutationResult {
  let canonicalUrl = '';
  let canonicalKey = '';
  let shopId: string | null = null;
  let itemId: string | null = null;
  let derivedName = '';

  if (input.productUrl && input.productUrl.trim()) {
    const parsed = parseShopeeUrl(input.productUrl);
    if (!parsed.valid) {
      return {
        ok: false,
        candidates: existingCandidates,
        sources: existingSources,
        error: parsed.error ?? 'URL Shopee tidak valid.',
      };
    }
    canonicalUrl = parsed.canonicalUrl;
    canonicalKey = parsed.canonicalKey;
    shopId = parsed.shopId;
    itemId = parsed.itemId;
    derivedName = parsed.slugTitle ?? '';
  }

  const cleanName = (input.name ?? derivedName).trim();
  if (!cleanName && !canonicalUrl) {
    return {
      ok: false,
      candidates: existingCandidates,
      sources: existingSources,
      error: 'Nama produk atau Link Shopee valid wajib diisi.',
    };
  }

  const finalName = cleanName || `Produk Shopee (${shopId && itemId ? `${shopId}.${itemId}` : canonicalUrl})`;
  if (!canonicalKey) {
    const slug = finalName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    canonicalKey = `manual:${slug || 'item'}`;
  }

  // Deduplicate by canonicalKey or normalized URL
  const dup = existingCandidates.find(
    (c) =>
      c.canonicalKey === canonicalKey ||
      (canonicalUrl && c.productUrl && c.productUrl.toLowerCase() === canonicalUrl.toLowerCase()),
  );
  if (dup) {
    return {
      ok: false,
      candidates: existingCandidates,
      sources: existingSources,
      duplicateOfId: dup.id,
      error: `Duplikasi terdeteksi: produk ini sudah tercatat sebagai "${dup.name}" (${dup.canonicalKey}).`,
    };
  }

  const prov: DataProvenance = input.provenance ?? (input.inputMethod === 'public_source' ? 'public_source' : 'user_provided');
  const srcName =
    input.sourceName?.trim() ||
    (input.inputMethod === 'csv_import'
      ? 'Shopee Affiliate Dashboard CSV'
      : input.inputMethod === 'shopee_url'
        ? 'Input Link Shopee oleh Pengguna'
        : input.inputMethod === 'public_source'
          ? 'Sumber Publik Terbuka'
          : 'Input Manual Pengguna');
  const retrievedAt = input.publicMetaCheckedAt ?? now;

  const priceNum = typeof input.priceIdr === 'number' && Number.isFinite(input.priceIdr) && input.priceIdr > 0 ? input.priceIdr : null;
  const priceLabel =
    input.priceRangeLabel?.trim() ||
    (priceNum !== null ? `Rp${priceNum.toLocaleString('id-ID')}` : null);
  const variationsArr = (input.variations ?? []).map((v) => v.trim()).filter(Boolean);

  const fieldsProvided: string[] = ['name'];
  if (canonicalUrl) fieldsProvided.push('productUrl');
  if (input.category?.trim()) fieldsProvided.push('category');
  if (priceNum !== null) fieldsProvided.push('priceIdr');
  if (priceLabel) fieldsProvided.push('priceRangeLabel');
  if (variationsArr.length > 0) fieldsProvided.push('variations');
  if (input.sellerName?.trim()) fieldsProvided.push('sellerName');
  if (typeof input.salesVolumeMonthly === 'number') fieldsProvided.push('salesVolumeMonthly');
  if (typeof input.commissionRatePercent === 'number') fieldsProvided.push('commissionRatePercent');
  if (typeof input.estimatedCommissionIdr === 'number') fieldsProvided.push('estimatedCommissionIdr');
  if (typeof input.rating === 'number') fieldsProvided.push('rating');
  if (typeof input.reviewCount === 'number') fieldsProvided.push('reviewCount');
  if (typeof input.trendSignalScore === 'number') fieldsProvided.push('trendSignalScore');
  if (typeof input.competitorCount === 'number') fieldsProvided.push('competitorCount');

  const productId = makeId('prod');
  const draftCandidate: ProductCandidate = {
    id: productId,
    sessionId: input.sessionId ?? null,
    canonicalKey,
    productUrl: canonicalUrl,
    shopId,
    itemId,
    inputMethod: input.inputMethod,
    name: finalName,
    category: input.category?.trim() || 'Tidak tersedia',
    priceIdr: trackedField(priceNum, prov, srcName, retrievedAt),
    priceRangeLabel: trackedField(priceLabel, prov, srcName, retrievedAt),
    variations: variationsArr.length > 0 ? trackedField(variationsArr, prov, srcName, retrievedAt) : unknownField(),
    sellerName: trackedField(input.sellerName?.trim() ?? null, prov, srcName, retrievedAt),
    sellerType: trackedField(input.sellerType?.trim() ?? null, prov, srcName, retrievedAt),
    salesVolumeMonthly: trackedField(
      typeof input.salesVolumeMonthly === 'number' && Number.isFinite(input.salesVolumeMonthly) && input.salesVolumeMonthly >= 0
        ? input.salesVolumeMonthly
        : null,
      prov,
      srcName,
      retrievedAt,
    ),
    commissionRatePercent: trackedField(
      typeof input.commissionRatePercent === 'number' && Number.isFinite(input.commissionRatePercent) && input.commissionRatePercent >= 0
        ? input.commissionRatePercent
        : null,
      prov,
      srcName,
      retrievedAt,
    ),
    estimatedCommissionIdr: trackedField(
      typeof input.estimatedCommissionIdr === 'number' && Number.isFinite(input.estimatedCommissionIdr) && input.estimatedCommissionIdr >= 0
        ? input.estimatedCommissionIdr
        : null,
      prov,
      srcName,
      retrievedAt,
    ),
    rating: trackedField(
      typeof input.rating === 'number' && Number.isFinite(input.rating) && input.rating >= 0 && input.rating <= 5
        ? Number(input.rating.toFixed(2))
        : null,
      prov,
      srcName,
      retrievedAt,
    ),
    reviewCount: trackedField(
      typeof input.reviewCount === 'number' && Number.isFinite(input.reviewCount) && input.reviewCount >= 0
        ? Math.round(input.reviewCount)
        : null,
      prov,
      srcName,
      retrievedAt,
    ),
    trendSignalScore: trackedField(
      typeof input.trendSignalScore === 'number' && Number.isFinite(input.trendSignalScore) && input.trendSignalScore >= 0
        ? Math.min(100, Math.round(input.trendSignalScore))
        : null,
      prov,
      srcName,
      retrievedAt,
    ),
    competitorCount: trackedField(
      typeof input.competitorCount === 'number' && Number.isFinite(input.competitorCount) && input.competitorCount >= 0
        ? Math.round(input.competitorCount)
        : null,
      prov,
      srcName,
      retrievedAt,
    ),
    sellerQualityNote: trackedField(input.sellerQualityNote?.trim() ?? null, prov, srcName, retrievedAt),
    status: 'Candidate',
    scoreResult: undefined as unknown as ProductCandidate['scoreResult'],
    dossierId: null,
    workflowTaskId: null,
    workflowApprovalId: null,
    createdBy: input.createdBy,
    createdAt: now,
    updatedAt: now,
    rawNotes: input.rawNotes?.trim() ?? '',
  };

  draftCandidate.scoreResult = scoreProductCandidate(draftCandidate, scoringConfig, { now });

  const sourceRecord: ProductSourceRecord = {
    id: makeId('src'),
    productId,
    sourceType: input.inputMethod,
    provenance: prov,
    sourceName: srcName,
    sourceUrl: canonicalUrl || null,
    retrievedAt,
    rawSnippet: (input.rawNotes || canonicalUrl || finalName).slice(0, 320),
    fieldsProvided,
  };

  return {
    ok: true,
    candidates: [draftCandidate, ...existingCandidates],
    sources: [sourceRecord, ...existingSources],
    addedCandidate: draftCandidate,
    addedSource: sourceRecord,
  };
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseOptionalNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/rp/gi, '').replace(/%/g, '').replace(/[,\s]/g, '').trim();
  if (!cleaned) return null;
  // Support Indonesian thousands separator like "125.000" when there are >=2 digits after dot and no decimal sense
  const normalized = /^\d{1,3}(\.\d{3})+$/.test(cleaned)
    ? cleaned.replace(/\./g, '')
    : cleaned;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export interface CsvImportSummary {
  candidates: ProductCandidate[];
  sources: ProductSourceRecord[];
  importedCount: number;
  skippedDuplicateCount: number;
  errors: string[];
}

export function importShopeeAffiliateCsv(
  csvText: string,
  existingCandidates: ProductCandidate[],
  existingSources: ProductSourceRecord[],
  scoringConfig: ScoringConfigRecord,
  options: { createdBy: string; sessionId?: string | null; now?: number },
): CsvImportSummary {
  const now = options.now ?? Date.now();
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      candidates: existingCandidates,
      sources: existingSources,
      importedCount: 0,
      skippedDuplicateCount: 0,
      errors: ['CSV harus memiliki minimal 1 baris header dan 1 baris data produk.'],
    };
  }

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());

  const colIndex = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.some((a) => h.includes(a)));

  const idxName = colIndex(['nama produk', 'product name', 'nama', 'title']);
  const idxUrl = colIndex(['link produk', 'product url', 'url', 'link']);
  const idxCategory = colIndex(['kategori', 'category']);
  const idxPrice = colIndex(['harga', 'price']);
  const idxSales = colIndex(['penjualan', 'terjual', 'sales', 'sold']);
  const idxCommRate = colIndex(['komisi %', 'commission rate', 'komisi', 'commission']);
  const idxCommIdr = colIndex(['estimasi komisi', 'komisi rp', 'estimated commission']);
  const idxRating = colIndex(['rating']);
  const idxReviews = colIndex(['ulasan', 'review']);
  const idxSeller = colIndex(['toko', 'penjual', 'seller', 'shop']);
  const idxSellerType = colIndex(['tipe toko', 'shop type', 'mall', 'star']);
  const idxTrend = colIndex(['trend', 'tren']);
  const idxComp = colIndex(['kompetitor', 'competitor']);
  const idxNotes = colIndex(['catatan', 'notes', 'deskripsi']);

  let workingCandidates = existingCandidates;
  let workingSources = existingSources;
  let importedCount = 0;
  let skippedDuplicateCount = 0;
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    const name = idxName >= 0 ? cols[idxName] : '';
    const url = idxUrl >= 0 ? cols[idxUrl] : '';

    if (!name && !url) {
      errors.push(`Baris ${i + 1}: dilewati karena tidak ada nama maupun link produk.`);
      continue;
    }

    const res = registerProductCandidate(
      workingCandidates,
      workingSources,
      scoringConfig,
      {
        sessionId: options.sessionId ?? null,
        inputMethod: 'csv_import',
        provenance: 'user_provided',
        sourceName: 'Impor CSV Shopee Affiliate Dashboard',
        productUrl: url || undefined,
        name: name || undefined,
        category: idxCategory >= 0 ? cols[idxCategory] : undefined,
        priceIdr: idxPrice >= 0 ? parseOptionalNumber(cols[idxPrice]) : null,
        salesVolumeMonthly: idxSales >= 0 ? parseOptionalNumber(cols[idxSales]) : null,
        commissionRatePercent: idxCommRate >= 0 ? parseOptionalNumber(cols[idxCommRate]) : null,
        estimatedCommissionIdr: idxCommIdr >= 0 ? parseOptionalNumber(cols[idxCommIdr]) : null,
        rating: idxRating >= 0 ? parseOptionalNumber(cols[idxRating]) : null,
        reviewCount: idxReviews >= 0 ? parseOptionalNumber(cols[idxReviews]) : null,
        sellerName: idxSeller >= 0 ? cols[idxSeller] : undefined,
        sellerType: idxSellerType >= 0 ? cols[idxSellerType] : undefined,
        trendSignalScore: idxTrend >= 0 ? parseOptionalNumber(cols[idxTrend]) : null,
        competitorCount: idxComp >= 0 ? parseOptionalNumber(cols[idxComp]) : null,
        rawNotes: idxNotes >= 0 ? cols[idxNotes] : 'Diimpor dari CSV resmi Shopee Affiliate Dashboard.',
        createdBy: options.createdBy,
      },
      now + i,
    );

    if (res.ok) {
      workingCandidates = res.candidates;
      workingSources = res.sources;
      importedCount += 1;
    } else if (res.duplicateOfId) {
      skippedDuplicateCount += 1;
    } else if (res.error) {
      errors.push(`Baris ${i + 1}: ${res.error}`);
    }
  }

  return {
    candidates: workingCandidates,
    sources: workingSources,
    importedCount,
    skippedDuplicateCount,
    errors,
  };
}

export interface PublicShopeeInspectResponse {
  ok: boolean;
  available: boolean;
  canonicalUrl?: string;
  shopId?: string | null;
  itemId?: string | null;
  publicTitle?: string | null;
  publicDescription?: string | null;
  checkedAt?: number;
  message: string;
}

export async function inspectPublicShopeeUrl(url: string): Promise<PublicShopeeInspectResponse> {
  const localParse = parseShopeeUrl(url);
  if (!localParse.valid) {
    return {
      ok: false,
      available: false,
      message: localParse.error ?? 'URL Shopee tidak valid.',
    };
  }
  try {
    const res = await desktopApiFetch('/api/research/inspect-public-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: localParse.canonicalUrl }),
    });
    const payload = (await res.json()) as PublicShopeeInspectResponse;
    return payload;
  } catch {
    return {
      ok: true,
      available: false,
      canonicalUrl: localParse.canonicalUrl,
      shopId: localParse.shopId,
      itemId: localParse.itemId,
      checkedAt: Date.now(),
      message:
        'Tidak tersedia / Belum diverifikasi (server lokal tidak merespons; parsing URL tetap berjalan secara lokal tanpa bypass).',
    };
  }
}

export function formatProvenanceLabel(provenance: DataProvenance): string {
  switch (provenance) {
    case 'verified_fact':
      return 'Verified Fact';
    case 'user_provided':
      return 'User Provided';
    case 'public_source':
      return 'Public Source';
    case 'ai_inference':
      return 'AI Inference';
    case 'unknown':
    default:
      return 'Unknown';
  }
}
