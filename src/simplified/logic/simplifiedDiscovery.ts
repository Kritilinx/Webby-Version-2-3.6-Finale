import { AiProvider } from '../../ai/providers/aiProvider';
import {
  AddProductCandidateInput,
  ParsedShopeeUrlResult,
  PublicShopeeInspectResponse,
  inspectPublicShopeeUrl,
  parseShopeeUrl,
  registerProductCandidate,
} from '../../research/logic/productDiscovery';
import {
  ProductCandidate,
  ProductSourceRecord,
  ScoringConfigRecord,
} from '../../research/types';
import { SimplifiedResearchReport } from '../types';

export interface StrictShopeeProductUrlCheck extends ParsedShopeeUrlResult {
  isProductUrl: boolean;
}

export function validateManualShopeeUrlStrict(rawUrl: string): StrictShopeeProductUrlCheck {
  const base = parseShopeeUrl(rawUrl);
  if (!base.valid) {
    return { ...base, isProductUrl: false };
  }

  let parsed: URL;
  try {
    const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(rawUrl.trim());
    parsed = new URL(hasScheme ? rawUrl.trim() : `https://${rawUrl.trim()}`);
  } catch {
    return {
      valid: false,
      isProductUrl: false,
      canonicalUrl: '',
      canonicalKey: '',
      shopId: null,
      itemId: null,
      slugTitle: null,
      error: 'Format URL tidak valid.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (!cleanPath || cleanPath === '/') {
    return {
      valid: false,
      isProductUrl: false,
      canonicalUrl: '',
      canonicalKey: '',
      shopId: null,
      itemId: null,
      slugTitle: null,
      error: 'URL mengarah ke beranda Shopee, bukan tautan produk spesifik.',
    };
  }

  const nonProductPrefix = /^\/(search|cart|checkout|user|buyer|flash_sale|mall|m|webchat|daily_discover|notifications)(\/|$)/i;
  if (nonProductPrefix.test(cleanPath)) {
    return {
      valid: false,
      isProductUrl: false,
      canonicalUrl: '',
      canonicalKey: '',
      shopId: null,
      itemId: null,
      slugTitle: null,
      error: 'URL bukan halaman produk Shopee (terdeteksi URL pencarian/keranjang/promo).',
    };
  }

  if (host === 'shp.ee' || host === 's.shopee.co.id') {
    if (!/^\/[A-Za-z0-9_-]{4,64}$/.test(cleanPath)) {
      return {
        valid: false,
        isProductUrl: false,
        canonicalUrl: '',
        canonicalKey: '',
        shopId: null,
        itemId: null,
        slugTitle: null,
        error: 'Shortlink Shopee tidak memiliki kode produk yang valid.',
      };
    }
    return { ...base, isProductUrl: true };
  }

  if (!base.shopId || !base.itemId) {
    return {
      valid: false,
      isProductUrl: false,
      canonicalUrl: '',
      canonicalKey: '',
      shopId: null,
      itemId: null,
      slugTitle: null,
      error:
        'URL Shopee harus menyertakan ID produk spesifik (-i.<shopId>.<itemId> atau /product/<shopId>/<itemId>).',
    };
  }

  return { ...base, isProductUrl: true };
}

export interface AutoDiscoveryCandidateSeed {
  productUrl: string;
  name: string;
  category: string;
  priceIdr?: number | null;
  priceRangeLabel?: string | null;
  sellerName?: string | null;
  sellerType?: string | null;
  salesVolumeMonthly?: number | null;
  commissionRatePercent?: number | null;
  estimatedCommissionIdr?: number | null;
  rating?: number | null;
  reviewCount?: number | null;
  rawNotes?: string;
  sourceName?: string;
  provenance?: AddProductCandidateInput['provenance'];
}

export interface SimplifiedAutoDiscoveryOptions {
  sessionId: string;
  actorId: string;
  scoringConfig: ScoringConfigRecord;
  previousReports: SimplifiedResearchReport[];
  existingCandidates: ProductCandidate[];
  existingSources: ProductSourceRecord[];
  provider: AiProvider;
  useAi: boolean;
  maxCandidates: number;
  discoveryBatch?: AutoDiscoveryCandidateSeed[];
  allowSimulatedFallback?: boolean;
  excludePriorTaskProducts?: boolean;
  now?: number;
}

export interface SimplifiedAutoDiscoveryResult {
  candidates: ProductCandidate[];
  sources: ProductSourceRecord[];
  discoveredCandidateIds: string[];
  duplicatesSkipped: number;
  priorRepeatedSkipped: number;
  isMockSimulated: boolean;
  discoveryNote: string;
  aiTokensUsed: number;
  aiRequestsMade: number;
}

/**
 * Distinct offline simulated batches used ONLY when MockAiProvider runs in offline Rp0 mode
 * and no caller-provided discoveryBatch was supplied.
 * Notice: Numeric commercial metrics remain null/Unknown ("Tidak Tersedia") so nothing fake is claimed.
 */
const SIMULATED_AUTO_DISCOVERY_BATCHES: AutoDiscoveryCandidateSeed[][] = [
  [
    {
      productUrl: 'https://shopee.co.id/Dispenser-Sabun-Sensor-Otomatis-USB-i.41120001.90010011',
      name: 'Dispenser Sabun Sensor Otomatis USB',
      category: 'Perlengkapan Rumah & Dapur',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #1; metrik komersial menunggu input CSV/Shopee Dashboard.',
    },
    {
      productUrl: 'https://shopee.co.id/Rak-Organizer-Bumbu-Dapur-Putar-360-i.41120002.90010012',
      name: 'Rak Organizer Bumbu Dapur Putar 360',
      category: 'Perlengkapan Rumah & Dapur',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #1; metrik komersial menunggu verifikasi.',
    },
    {
      productUrl: 'https://shopee.co.id/Lampu-Sensor-Gerak-Lemari-LED-Rechargeable-i.41120003.90010013',
      name: 'Lampu Sensor Gerak Lemari LED Rechargeable',
      category: 'Pencahayaan & Rumah',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #1; cocok untuk sudut pandang hemat energi.',
    },
    {
      productUrl: 'https://shopee.co.id/Timbangan-Dapur-Digital-Stainless-Akurat-i.41120004.90010014',
      name: 'Timbangan Dapur Digital Stainless Akurat',
      category: 'Perlengkapan Rumah & Dapur',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #1; data penjualan/rating belum diverifikasi.',
    },
    {
      productUrl: 'https://shopee.co.id/Kotak-Penyimpanan-Kabel-Charger-Anti-Kusut-i.41120005.90010015',
      name: 'Kotak Penyimpanan Kabel Charger Anti Kusut',
      category: 'Aksesoris Meja & Kerja',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #1; data harga/komisi belum tersedia.',
    },
  ],
  [
    {
      productUrl: 'https://shopee.co.id/Holder-HP-Lipat-Aluminium-Meja-Kerja-i.52230001.81020021',
      name: 'Holder HP Lipat Aluminium Meja Kerja',
      category: 'Komputer & Aksesoris',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #2; berbeda topik dari batch sebelumnya.',
    },
    {
      productUrl: 'https://shopee.co.id/Cleaning-Kit-Keyboard-Laptop-7-in-1-i.52230002.81020022',
      name: 'Cleaning Kit Keyboard Laptop 7 in 1',
      category: 'Komputer & Aksesoris',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #2; potensial untuk edukasi perawatan gadget.',
    },
    {
      productUrl: 'https://shopee.co.id/Mousepad-Deskmat-Kulit-PU-Dual-Side-i.52230003.81020023',
      name: 'Mousepad Deskmat Kulit PU Dual Side',
      category: 'Aksesoris Meja & Kerja',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #2; metrik penjualan belum tersedia.',
    },
    {
      productUrl: 'https://shopee.co.id/Hub-USB-Type-C-5-in-1-Aluminum-i.52230004.81020024',
      name: 'Hub USB Type-C 5 in 1 Aluminum',
      category: 'Komputer & Aksesoris',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #2; data harga/komisi menunggu input resmi.',
    },
    {
      productUrl: 'https://shopee.co.id/Klip-Kabel-Silikon-Magnetik-Meja-i.52230005.81020025',
      name: 'Klip Kabel Silikon Magnetik Meja',
      category: 'Aksesoris Meja & Kerja',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #2.',
    },
    {
      productUrl: 'https://shopee.co.id/Pelindung-Layar-Laptop-Anti-Blue-Light-i.52230006.81020026',
      name: 'Pelindung Layar Laptop Anti Blue Light',
      category: 'Komputer & Aksesoris',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #2.',
    },
  ],
  [
    {
      productUrl: 'https://shopee.co.id/Tas-Pouch-Organizer-Travel-Anti-Air-i.63340001.72030031',
      name: 'Tas Pouch Organizer Travel Anti Air',
      category: 'Travel & Organizer',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #3.',
    },
    {
      productUrl: 'https://shopee.co.id/Botol-Semprot-Minyak-Masak-Kaca-200ml-i.63340002.72030032',
      name: 'Botol Semprot Minyak Masak Kaca 200ml',
      category: 'Perlengkapan Rumah & Dapur',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #3.',
    },
    {
      productUrl: 'https://shopee.co.id/Payung-Lipat-Otomatis-UV-Protection-i.63340003.72030033',
      name: 'Payung Lipat Otomatis UV Protection',
      category: 'Fashion & Harian',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #3.',
    },
    {
      productUrl: 'https://shopee.co.id/Kipas-Angin-Mini-Portable-Leher-USB-i.63340004.72030034',
      name: 'Kipas Angin Mini Portable Leher USB',
      category: 'Elektronik Portable',
      rawNotes: '[MOCK / SIMULATED] Kandidat simulasi batch #3.',
    },
  ],
];

function buildPriorReportedKeySet(previousReports: SimplifiedResearchReport[]): Set<string> {
  const keys = new Set<string>();
  for (const rep of previousReports) {
    for (const rec of rep.recommendations) {
      const parsed = parseShopeeUrl(rec.shopeeUrl);
      if (parsed.valid) {
        keys.add(parsed.canonicalKey);
        keys.add(parsed.canonicalUrl.toLowerCase());
      }
    }
  }
  return keys;
}

function tryParseAiDiscoveryJson(rawText: string): AutoDiscoveryCandidateSeed[] {
  const trimmed = rawText.trim();
  const jsonMatch = trimmed.match(/\[[\s\S]*\]/);
  if (!jsonMatch) return [];
  try {
    const parsed = JSON.parse(jsonMatch[0]) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: AutoDiscoveryCandidateSeed[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const name = typeof obj.name === 'string' ? obj.name.trim() : '';
      const category = typeof obj.category === 'string' ? obj.category.trim() : 'Kebutuhan Harian';
      const url = typeof obj.productUrl === 'string' ? obj.productUrl.trim() : '';
      if (!name || !url) continue;
      const urlCheck = validateManualShopeeUrlStrict(url);
      if (!urlCheck.valid) continue;
      out.push({
        productUrl: urlCheck.canonicalUrl,
        name,
        category,
        // Never allow LLM to inject unverified numeric metrics as factual numbers
        priceIdr: null,
        salesVolumeMonthly: null,
        commissionRatePercent: null,
        rating: null,
        reviewCount: null,
        rawNotes:
          typeof obj.angle === 'string'
            ? `[AI Inference] ${obj.angle}`
            : '[AI Inference] Usulan kandidat riset dari Zero-Cost AI Bridge; metrik komersial menunggu verifikasi.',
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function runSimplifiedAutoDiscovery(
  options: SimplifiedAutoDiscoveryOptions,
): Promise<SimplifiedAutoDiscoveryResult> {
  const now = options.now ?? Date.now();
  const priorKeys = options.excludePriorTaskProducts === false
    ? new Set<string>()
    : buildPriorReportedKeySet(options.previousReports);

  let workingCandidates = [...options.existingCandidates];
  let workingSources = [...options.existingSources];
  // Track session-scoped candidates separately so deduplication is strictly per discovery batch/session
  let sessionCandidates: ProductCandidate[] = [];
  let sessionSources: ProductSourceRecord[] = [];

  let isMockSimulated = options.provider.id === 'mock_local';
  let aiTokensUsed = 0;
  let aiRequestsMade = 0;
  let discoverySeeds: AutoDiscoveryCandidateSeed[] = [];
  let discoveryNote = '';

  if (options.discoveryBatch) {
    // Caller-provided explicit batch (CSV/feed/test)
    discoverySeeds = options.discoveryBatch;
    isMockSimulated = false;
    discoveryNote = `Auto Discovery memproses ${options.discoveryBatch.length} kandidat dari sumber batch aktif.`;
  } else if (options.useAi && options.provider.id === 'gemini_free') {
    const excludedList = Array.from(priorKeys).slice(0, 12).join(', ');
    const prompt = [
      `Susun daftar 4 sampai 6 kandidat produk Shopee Affiliate Indonesia yang berbeda dan layak diriset oleh Rina Hartono (batch ke-${options.previousReports.length + 1}).`,
      excludedList ? `Hindari produk yang sudah pernah muncul: ${excludedList}.` : '',
      'Kembalikan HANYA JSON array berisi objek dengan key: name, category, productUrl (format valid https://shopee.co.id/<Slug-Produk>-i.<angka>.<angka>), angle.',
      'JANGAN mengarang angka harga, komisi, rating, atau jumlah terjual.',
    ]
      .filter(Boolean)
      .join('\n');

    const aiRes = await options.provider.generate({
      employeeId: 'rina',
      actionType: 'research_analyze_product',
      systemInstruction:
        'Kamu adalah Rina Hartono (Product Researcher). Kamu hanya mengusulkan kandidat kategori & ide produk tanpa mengarang angka penjualan/harga/komisi.',
      prompt,
      modelId: 'gemini-3.1-flash-lite',
      jsonMode: true,
      timeoutMs: 25_000,
      thinkingLevel: 'LOW',
    });

    aiRequestsMade = 1;
    aiTokensUsed = aiRes.tokenUsage?.totalTokens ?? 0;
    const looksMock =
      Boolean(aiRes.usedFallbackMock) ||
      Boolean(aiRes.isMockSimulated) ||
      (aiRes.text ?? '').includes('MOCK / SIMULATED');
    if (looksMock) isMockSimulated = true;

    const aiParsed = aiRes.ok ? tryParseAiDiscoveryJson(aiRes.text) : [];
    if (aiParsed.length > 0) {
      discoverySeeds = aiParsed;
      discoveryNote = isMockSimulated
        ? `MOCK / SIMULATED — Gemini Free Bridge jatuh ke fallback offline; ${aiParsed.length} kandidat simulasi disusun tanpa klaim metrik live.`
        : `Gemini Free Tier Bridge menyusun ${aiParsed.length} ide kandidat produk (AI Inference — metrik harga/komisi tetap "Tidak Tersedia" hingga diverifikasi).`;
    } else if (options.allowSimulatedFallback !== false) {
      isMockSimulated = true;
      const batchIdx = options.previousReports.length % SIMULATED_AUTO_DISCOVERY_BATCHES.length;
      discoverySeeds = SIMULATED_AUTO_DISCOVERY_BATCHES[batchIdx];
      discoveryNote =
        'MOCK / SIMULATED — Shopee Official API tidak tersedia dan output AI terstruktur kosong; menggunakan batch simulasi lokal berbeda dari task sebelumnya.';
    } else {
      discoverySeeds = [];
      discoveryNote =
        'Shopee Official API tidak tersedia dan tidak ada kandidat baru yang tervalidasi.';
    }
  } else if (options.allowSimulatedFallback !== false) {
    isMockSimulated = true;
    // Pick the first batch with candidates not already seen in prior reports
    let chosenBatch: AutoDiscoveryCandidateSeed[] = [];
    for (let offset = 0; offset < SIMULATED_AUTO_DISCOVERY_BATCHES.length; offset += 1) {
      const idx = (options.previousReports.length + offset) % SIMULATED_AUTO_DISCOVERY_BATCHES.length;
      const candidateBatch = SIMULATED_AUTO_DISCOVERY_BATCHES[idx];
      const freshItems = candidateBatch.filter((seed) => {
        const parsed = parseShopeeUrl(seed.productUrl);
        return !parsed.valid || (!priorKeys.has(parsed.canonicalKey) && !priorKeys.has(parsed.canonicalUrl.toLowerCase()));
      });
      if (freshItems.length > 0) {
        chosenBatch = freshItems;
        break;
      }
    }
    discoverySeeds = chosenBatch;
    discoveryNote =
      discoverySeeds.length > 0
        ? `MOCK / SIMULATED — Mode offline Rp0 menemukan ${discoverySeeds.length} kandidat simulasi baru (batch #${options.previousReports.length + 1}); metrik komersial yang belum diverifikasi tetap bertanda "Tidak Tersedia".`
        : 'MOCK / SIMULATED — Seluruh batch simulasi lokal sudah pernah ditugaskan pada sesi sebelumnya.';
  } else {
    discoveryNote = 'Tidak ada kandidat dari sumber input atau API Shopee resmi yang tersedia.';
  }

  let duplicatesSkipped = 0;
  let priorRepeatedSkipped = 0;
  const discoveredIds: string[] = [];

  for (let i = 0; i < discoverySeeds.length; i += 1) {
    if (discoveredIds.length >= options.maxCandidates) break;
    const seed = discoverySeeds[i];
    const parsed = validateManualShopeeUrlStrict(seed.productUrl);
    if (!parsed.valid) continue;

    if (
      options.excludePriorTaskProducts !== false &&
      (priorKeys.has(parsed.canonicalKey) || priorKeys.has(parsed.canonicalUrl.toLowerCase()))
    ) {
      priorRepeatedSkipped += 1;
      continue;
    }

    const regRes = registerProductCandidate(
      sessionCandidates,
      sessionSources,
      options.scoringConfig,
      {
        sessionId: options.sessionId,
        inputMethod: isMockSimulated ? 'public_source' : 'shopee_url',
        provenance:
          seed.provenance ?? (isMockSimulated ? 'ai_inference' : 'user_provided'),
        sourceName:
          seed.sourceName ??
          (isMockSimulated
            ? 'MOCK / SIMULATED Auto Discovery (Offline Rp0)'
            : 'Auto Discovery Pipeline'),
        productUrl: parsed.canonicalUrl,
        name: seed.name,
        category: seed.category,
        priceIdr: seed.priceIdr ?? null,
        priceRangeLabel: seed.priceRangeLabel ?? null,
        sellerName: seed.sellerName ?? null,
        sellerType: seed.sellerType ?? null,
        salesVolumeMonthly: seed.salesVolumeMonthly ?? null,
        commissionRatePercent: seed.commissionRatePercent ?? null,
        estimatedCommissionIdr: seed.estimatedCommissionIdr ?? null,
        rating: seed.rating ?? null,
        reviewCount: seed.reviewCount ?? null,
        rawNotes: seed.rawNotes ?? '',
        createdBy: options.actorId,
      },
      now + i,
    );

    if (!regRes.ok || !regRes.addedCandidate) {
      if (regRes.duplicateOfId) {
        duplicatesSkipped += 1;
      }
      continue;
    }

    sessionCandidates = regRes.candidates;
    sessionSources = regRes.sources;
    discoveredIds.push(regRes.addedCandidate.id);
  }

  // Merge newly discovered session candidates & sources cleanly without overwriting prior task history
  const mergedCandidates = [...sessionCandidates, ...workingCandidates];
  const mergedSources = [...sessionSources, ...workingSources];

  return {
    candidates: mergedCandidates,
    sources: mergedSources,
    discoveredCandidateIds: discoveredIds,
    duplicatesSkipped,
    priorRepeatedSkipped,
    isMockSimulated,
    discoveryNote,
    aiTokensUsed,
    aiRequestsMade,
  };
}

export interface ManualInspectionOutcome {
  urlCheck: StrictShopeeProductUrlCheck;
  publicInspect: PublicShopeeInspectResponse;
  resolvedName: string;
  titleProvenanceLabel: 'Public Source' | 'Owner Provided';
  publicLimitationNote: string | null;
  candidate: ProductCandidate;
  source: ProductSourceRecord;
}

export async function inspectAndBuildManualCandidate(params: {
  sessionId: string;
  manualUrl: string;
  actorId: string;
  scoringConfig: ScoringConfigRecord;
  inspectUrlFn?: (url: string) => Promise<PublicShopeeInspectResponse>;
  manualHintName?: string;
  manualHintCategory?: string;
  now?: number;
}): Promise<{ ok: true; data: ManualInspectionOutcome } | { ok: false; error: string }> {
  const now = params.now ?? Date.now();
  const urlCheck = validateManualShopeeUrlStrict(params.manualUrl);
  if (!urlCheck.valid) {
    return {
      ok: false,
      error: urlCheck.error ?? 'URL produk Shopee tidak valid.',
    };
  }

  const inspector = params.inspectUrlFn ?? inspectPublicShopeeUrl;
  const publicInspect = await inspector(urlCheck.canonicalUrl);
  if (!publicInspect.ok) {
    return {
      ok: false,
      error: publicInspect.message || 'Validasi URL Shopee oleh backend ditolak.',
    };
  }

  const hasPublicTitle = Boolean(publicInspect.available && publicInspect.publicTitle?.trim());
  const resolvedName =
    (hasPublicTitle ? publicInspect.publicTitle?.trim() : null) ||
    params.manualHintName?.trim() ||
    urlCheck.slugTitle ||
    `Produk Shopee (${urlCheck.shopId && urlCheck.itemId ? `${urlCheck.shopId}.${urlCheck.itemId}` : urlCheck.canonicalUrl})`;

  const publicLimitationNote = publicInspect.available
    ? null
    : publicInspect.message ||
      'Shopee membatasi pengambilan halaman publik otomatis tanpa API resmi; hanya URL Owner & metadata dasar yang dapat diverifikasi secara legal.';

  const reg = registerProductCandidate(
    [],
    [],
    params.scoringConfig,
    {
      sessionId: params.sessionId,
      inputMethod: hasPublicTitle ? 'public_source' : 'shopee_url',
      provenance: hasPublicTitle ? 'public_source' : 'user_provided',
      sourceName: hasPublicTitle
        ? 'Public Metadata Shopee + Input URL Owner'
        : 'Owner Provided Shopee URL (Metadata Publik Terbatas)',
      productUrl: urlCheck.canonicalUrl,
      name: resolvedName,
      category: params.manualHintCategory?.trim() || 'Tidak Tersedia (Perlu Kategorisasi)',
      rawNotes: [
        `Owner Provided URL: ${urlCheck.canonicalUrl}`,
        publicInspect.publicDescription ? `Public Description: ${publicInspect.publicDescription}` : '',
        publicLimitationNote ? `Keterbatasan Akses Publik: ${publicLimitationNote}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      createdBy: params.actorId,
      publicMetaCheckedAt: publicInspect.checkedAt ?? now,
    },
    now,
  );

  if (!reg.ok || !reg.addedCandidate || !reg.addedSource) {
    return {
      ok: false,
      error: reg.error ?? 'Gagal mendaftarkan produk dari URL manual.',
    };
  }

  // Override productSource so legacy/shared guards know it came from Owner URL intake if needed,
  // while keeping research dossier flow active!
  const candidate: ProductCandidate = {
    ...reg.addedCandidate,
    productSource: 'research',
  };

  return {
    ok: true,
    data: {
      urlCheck,
      publicInspect,
      resolvedName,
      titleProvenanceLabel: hasPublicTitle ? 'Public Source' : 'Owner Provided',
      publicLimitationNote,
      candidate,
      source: reg.addedSource,
    },
  };
}
