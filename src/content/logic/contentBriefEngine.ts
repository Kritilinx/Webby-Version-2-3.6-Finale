import { OrganizationState } from '../../organization/types';
import {
  ProductCandidate,
  ProductResearchDossier,
  ProductSourceRecord,
  ResearchState,
} from '../../research/types';
import { canProductEnterContentProduction } from '../../research/logic/researchWorkflowBridge';
import { WorkflowState } from '../../workflow/types';
import {
  AFF_1_EDITORIAL_RULES,
  WRITER_PERSONA_SPECS,
} from '../data/writerPersonas';
import {
  ContentBrief,
  ContentBriefFactItem,
  ContentBriefWriterGuidance,
} from '../types';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface CreateContentBriefParams {
  projectId: string;
  productId: string;
  actorId: string;
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  targetAudience?: string;
  managerEditorialNotes?: string;
  customForbiddenClaims?: string[];
  approvedFeedback?: { id: string; summary: string }[];
}

export interface CreateContentBriefResult {
  ok: boolean;
  brief?: ContentBrief;
  error?: string;
}

function formatFactValue(
  label: string,
  value: string | number | string[] | null | undefined,
  provenance: ContentBriefFactItem['provenance'],
  formatter?: (val: string | number | string[]) => string,
): { fact: ContentBriefFactItem; unknownField?: string } {
  if (
    value === null ||
    value === undefined ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === 'string' && value.trim().length === 0)
  ) {
    return {
      fact: {
        label,
        value: 'Tidak tersedia / Belum diverifikasi',
        provenance: 'unknown',
        isAvailable: false,
      },
      unknownField: label,
    };
  }

  return {
    fact: {
      label,
      value: formatter ? formatter(value) : Array.isArray(value) ? value.join(', ') : String(value),
      provenance,
      isAvailable: provenance !== 'unknown',
    },
  };
}

function buildWriterGuidanceForSpec(
  candidate: ProductCandidate,
  dossier: ProductResearchDossier | undefined,
  problems: string[],
  benefits: string[],
): ContentBriefWriterGuidance[] {
  const firstProblem =
    problems[0] ??
    `Ketidaknyamanan atau pemborosan waktu saat memakai perlengkapan ${candidate.category.toLowerCase()} yang kurang tepat.`;
  const firstBenefit =
    benefits[0] ??
    `${candidate.name} membantu menjawab kebutuhan fungsional pada kategori ${candidate.category}.`;

  return WRITER_PERSONA_SPECS.map((spec) => {
    if (spec.employeeId === 'writer_1') {
      return {
        writerId: spec.employeeId,
        personaKey: spec.personaKey,
        writerName: spec.displayName,
        angleTitle: `Fenomena & Sains di Balik ${candidate.category}`,
        anglePrompt:
          dossier?.contentAngles.curiosityHook ||
          `Angkat fenomena harian yang jarang disadari di kategori ${candidate.category}, jelaskan mekanisme atau sejarah ringkasnya, lalu hubungkan secara halus dengan ${candidate.name}.`,
        mandatoryStructure: [...spec.narrativeStructure],
        focusNotes: `Gunakan fakta terverifikasi tentang ${candidate.name}. Jangan membahas harga/komisi jika bertanda Tidak tersedia. Soroti fungsi: ${firstBenefit}`,
      };
    }

    if (spec.employeeId === 'writer_2') {
      return {
        writerId: spec.employeeId,
        personaKey: spec.personaKey,
        writerName: spec.displayName,
        angleTitle: `Cerita Keseharian: ${firstProblem.slice(0, 64)}`,
        anglePrompt:
          dossier?.contentAngles.storytelling ||
          `Mulai dari skenario rumah tangga/keseharian nyata terkait "${firstProblem}", bangun empati yang hangat, uraikan penyebab umumnya, dan tutup dengan transisi natural ke ${candidate.name}.`,
        mandatoryStructure: [...spec.narrativeStructure],
        focusNotes:
          'Dilarang mengarang tokoh fiktif yang diklaim sebagai testimoni pembeli nyata. Gunakan skenario observasi sehari-hari yang jujur.',
      };
    }

    return {
      writerId: spec.employeeId,
      personaKey: spec.personaKey,
      writerName: spec.displayName,
      angleTitle: `Kesalahpahaman Umum & Analisis Efisiensi ${candidate.category}`,
      anglePrompt:
        dossier?.contentAngles.education ||
        `Bongkar kesalahan umum konsumen saat memilih ${candidate.category}, sajikan fakta praktis & analisis manfaat ${candidate.name}, lalu beri insight efisiensi yang tajam.`,
      mandatoryStructure: [...spec.narrativeStructure],
      focusNotes:
        'Fokus pada perbandingan parameter fungsional yang ada di brief. Jika data kompetitor atau rating tidak tersedia, nyatakan fokus ke prinsip pemilihan produk yang cerdas.',
    };
  });
}

/**
 * Content Manager builds a structured, factual Content Brief ONLY for products
 * carrying an explicit Owner Product Approval (either Research Product Phase 3.4 or Manual Product).
 */
export function createContentBrief(params: CreateContentBriefParams): CreateContentBriefResult {
  const {
    projectId,
    productId,
    actorId,
    researchState,
    workflowState,
    orgState,
    targetAudience,
    managerEditorialNotes,
    customForbiddenClaims,
  } = params;

  const gate = canProductEnterContentProduction(researchState, workflowState, orgState, productId);
  if (!gate.allowed) {
    return { ok: false, error: gate.reason };
  }

  const candidate = researchState.candidates.find((c) => c.id === productId);
  if (!candidate) {
    return { ok: false, error: 'Kandidat produk tidak ditemukan pada Research State.' };
  }

  const productSource = candidate.productSource ?? 'research';
  const dossier =
    productSource === 'research'
      ? (researchState.dossiers.find((d) => d.id === candidate.dossierId) ??
        researchState.dossiers.find((d) => d.productId === candidate.id))
      : undefined;
  const sources: ProductSourceRecord[] = researchState.sources.filter(
    (s) => s.productId === candidate.id,
  );

  const nameProv = candidate.fieldProvenanceMap?.name ?? 'user_provided';
  const nameVal =
    nameProv === 'unknown' || candidate.name === 'Produk Shopee (Unknown)' ? null : candidate.name;

  const catProv = candidate.fieldProvenanceMap?.category ?? 'user_provided';
  const catVal =
    catProv === 'unknown' || candidate.category === 'Unknown' || candidate.category === 'Tidak tersedia'
      ? null
      : candidate.category;

  const factPairs = [
    formatFactValue('Nama Produk', nameVal, nameProv),
    formatFactValue(
      'Jalur Sumber Produk',
      productSource === 'manual'
        ? 'Manual Product (Input URL Owner)'
        : 'Research Product (Phase 3.4)',
      'user_provided',
    ),
    formatFactValue(
      'URL Produk Shopee',
      candidate.productUrl,
      candidate.fieldProvenanceMap?.url ?? 'user_provided',
    ),
    formatFactValue('Kategori', catVal, catProv),
    formatFactValue(
      'Harga',
      candidate.priceIdr.value,
      candidate.priceIdr.provenance,
      (v) => `Rp ${Number(v).toLocaleString('id-ID')}`,
    ),
    formatFactValue('Nama Toko', candidate.sellerName.value, candidate.sellerName.provenance),
    formatFactValue(
      'Deskripsi Produk',
      candidate.description?.value ?? null,
      candidate.description?.provenance ?? 'unknown',
    ),
    formatFactValue(
      'Manfaat Produk',
      candidate.manualBenefits?.value ?? null,
      candidate.manualBenefits?.provenance ?? 'unknown',
      (v) => (Array.isArray(v) ? v.join('; ') : String(v)),
    ),
    formatFactValue(
      'Target Konsumen',
      candidate.targetConsumer?.value ?? null,
      candidate.targetConsumer?.provenance ?? 'unknown',
    ),
    formatFactValue(
      'Catatan Khusus Owner',
      candidate.rawNotes?.trim() || null,
      candidate.rawNotes?.trim() ? 'user_provided' : 'unknown',
    ),
  ];

  if (productSource === 'research') {
    factPairs.push(
      formatFactValue('Rentang Harga', candidate.priceRangeLabel.value, candidate.priceRangeLabel.provenance),
      formatFactValue('Variasi', candidate.variations.value, candidate.variations.provenance),
      formatFactValue('Tipe Penjual', candidate.sellerType.value, candidate.sellerType.provenance),
      formatFactValue(
        'Rating Produk',
        candidate.rating.value,
        candidate.rating.provenance,
        (v) => `${v}/5.0`,
      ),
      formatFactValue(
        'Jumlah Ulasan',
        candidate.reviewCount.value,
        candidate.reviewCount.provenance,
        (v) => `${Number(v).toLocaleString('id-ID')} ulasan`,
      ),
      formatFactValue(
        'Estimasi Penjualan Bulanan',
        candidate.salesVolumeMonthly.value,
        candidate.salesVolumeMonthly.provenance,
        (v) => `${Number(v).toLocaleString('id-ID')} terjual/bulan`,
      ),
      formatFactValue(
        'Skor Riset Phase 3.4',
        candidate.scoreResult.totalScore,
        'verified_fact',
        (v) => `${v}/100 (Completeness ${candidate.scoreResult.dataCompleteness}%, Confidence ${candidate.scoreResult.confidenceLevel})`,
      ),
    );
  }

  const verifiedProductFacts = factPairs.map((p) => p.fact);
  const unknownProductFields = factPairs
    .map((p) => p.unknownField)
    .filter((f): f is string => Boolean(f));

  const consumerProblems =
    dossier && dossier.consumerProblemsSolved.length > 0
      ? dossier.consumerProblemsSolved.map((item) => item.statement)
      : candidate.targetConsumer?.value
        ? [
            `Kebutuhan solusi praktis bagi ${candidate.targetConsumer.value} pada kategori ${catVal ?? 'Shopee'}.`,
            'Kebingungan konsumen membandingkan spesifikasi fungsional sebelum membeli secara online.',
          ]
        : [
            `Kebutuhan solusi yang praktis dan terukur pada kategori ${catVal ?? 'produk harian'}.`,
            'Kebingungan konsumen membandingkan kualitas produk sebelum membeli di marketplace.',
          ];

  const manualBenefitsList = candidate.manualBenefits?.value ?? [];
  const keyBenefits =
    dossier && dossier.keyBenefits.length > 0
      ? dossier.keyBenefits.map((item) => item.statement)
      : manualBenefitsList.length > 0
        ? manualBenefitsList
        : candidate.description?.value
          ? [candidate.description.value]
          : [
              `Fungsionalitas relevan dari ${candidate.name} sesuai catatan Owner.`,
              candidate.rawNotes?.trim() || 'Menunjang efisiensi aktivitas harian pengguna.',
            ];

  const defaultForbiddenClaims = [
    'Dilarang mengarang statistik persentase riset pasar, survei, atau jumlah penjualan yang tidak ada di brief.',
    'Dilarang menyebut klaim kesehatan/medis ekstrem ("menyembuhkan", "100% ampuh", "terbukti klinis") tanpa sertifikasi resmi pada data terverifikasi.',
    'Dilarang membuat testimoni pembeli palsu atau menyatakan pengalaman penggunaan fiktif sebagai fakta nyata.',
    'Dilarang menggunakan teknik hard selling / urgensi palsu ("beli sekarang sebelum kehabisan", "diskon hari ini saja").',
    'Dilarang mengutip harga, rating, atau angka komisi apabila berstatus "Tidak tersedia / Belum diverifikasi".',
    'Dilarang melabeli klaim manual produk (User Provided / Public Source) sebagai hasil uji klinis atau riset pasar yang tidak tercantum di brief.',
    ...(customForbiddenClaims ?? []).filter((c) => c.trim().length > 0),
  ];

  const verifiedReferences =
    sources.length > 0
      ? sources.map((src) => ({
          sourceName: src.sourceName,
          provenance: src.provenance,
          note: src.rawSnippet.slice(0, 180) || `Dicatat via ${src.sourceType}`,
        }))
      : [
          {
            sourceName:
              productSource === 'manual'
                ? 'Input Manual Owner (Owner Approved)'
                : 'Product Candidate & Dossier Internal (Owner Approved)',
            provenance: productSource === 'manual' ? ('user_provided' as const) : ('verified_fact' as const),
            note: `Disetujui Owner via approval ${gate.workflowApprovalId ?? 'approved'}.`,
          },
        ];

  const now = Date.now();
  const resolvedAudience =
    targetAudience?.trim() ||
    candidate.targetConsumer?.value?.trim() ||
    `Audiens Indonesia usia 22–40 tahun yang aktif di Threads, menyukai insight edukatif/cerita ringan, dan membutuhkan solusi di kategori ${catVal ?? 'produk harian'}.`;

  const feedbackItems = (params.approvedFeedback ?? []).filter(
    (f) => f.id.trim().length > 0 && f.summary.trim().length > 0,
  );
  const feedbackIds = feedbackItems.map((f) => f.id);
  const feedbackContext = feedbackItems.map((f) => f.summary.trim());
  const baseNotes =
    managerEditorialNotes?.trim() ||
    (productSource === 'manual'
      ? `Brief disusun dari Manual Shopee Product yang telah disetujui Owner untuk ${candidate.name}. Ketiga Writer bekerja paralel secara terisolasi, patuh provenance (Public Source / User Provided / Unknown), dan mengikuti standar aff_1.`
      : `Brief disusun dari hasil riset terverifikasi untuk ${candidate.name}. Ketiga Writer bekerja paralel secara terisolasi sesuai sudut pandang persona masing-masing dan standar aff_1.`);

  const combinedNotes =
    feedbackContext.length > 0
      ? `${baseNotes}\n\n[Feedback Performa Disetujui Owner]:\n${feedbackContext.map((c) => `- ${c}`).join('\n')}`
      : baseNotes;

  const brief: ContentBrief = {
    id: makeId('cbrief'),
    projectId,
    productId: candidate.id,
    productSource,
    dossierId: dossier?.id ?? null,
    productName: candidate.name,
    category: candidate.category,
    productUrl: candidate.productUrl,
    editorialStandardCode: 'aff_1',
    createdByActorId: actorId,
    createdAt: now,
    updatedAt: now,
    verifiedProductFacts,
    unknownProductFields,
    targetAudience: resolvedAudience,
    consumerProblems,
    keyBenefits,
    editorialRules: [...AFF_1_EDITORIAL_RULES],
    forbiddenClaims: defaultForbiddenClaims,
    verifiedReferences,
    managerEditorialNotes: combinedNotes,
    appliedFeedbackIds: feedbackIds.length > 0 ? feedbackIds : undefined,
    approvedFeedbackContext: feedbackContext.length > 0 ? feedbackContext : undefined,
    writerGuidances: buildWriterGuidanceForSpec(candidate, dossier, consumerProblems, keyBenefits),
  };

  return { ok: true, brief };
}
