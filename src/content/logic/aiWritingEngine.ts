import { AiProvider, assertFreeTierModel } from '../../ai/providers/aiProvider';
import { buildAiEmployeeSystemPrompt } from '../../ai/logic/employeeRuntime';
import {
  checkQuotaAvailability,
  recordRequestFailure,
  recordRequestSuccess,
} from '../../ai/logic/quotaManager';
import { AiExecutionRecord, AiProviderErrorCode, AiSystemState } from '../../ai/types';
import { EmployeeRecord, OrganizationState } from '../../organization/types';
import { AFF_1_EDITORIAL_RULES, getWriterPersonaSpec } from '../data/writerPersonas';
import {
  ContentBrief,
  ContentDraft,
  ContentProject,
  ContentRevisionRecord,
  ContentThreadPost,
  QualityCriterionKey,
} from '../types';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface GenerateWriterDraftParams {
  project: ContentProject;
  brief: ContentBrief;
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  orgState: OrganizationState;
  aiState: AiSystemState;
  provider: AiProvider;
  existingDraft?: ContentDraft | null;
  revisionInstructions?: string;
  targetAreas?: QualityCriterionKey[];
  now?: number;
}

export interface GenerateWriterDraftResult {
  ok: boolean;
  draft: ContentDraft;
  aiState: AiSystemState;
  errorCode?: AiProviderErrorCode;
  errorMessage?: string;
}

interface ParsedAiThreadPayload {
  hookLine: string;
  angleSummary: string;
  narrativeStructureLabel: string;
  coreArgument: string;
  creativeApproach: string;
  posts: ContentThreadPost[];
  verifiedFactsUsed: string[];
  unknownItemsNoted: string[];
  summaryOfChanges?: string;
}

function buildIsolatedWriterPrompt(params: {
  brief: ContentBrief;
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  revisionInstructions?: string;
  targetAreas?: QualityCriterionKey[];
  previousDraft?: ContentDraft | null;
}): string {
  const { brief, writerId, revisionInstructions, targetAreas, previousDraft } = params;
  const spec = getWriterPersonaSpec(writerId);
  const guidance = brief.writerGuidances.find((g) => g.writerId === writerId);

  const factsSection = brief.verifiedProductFacts
    .map((f) => `- ${f.label}: ${f.value} [provenance: ${f.provenance}]`)
    .join('\n');

  const lines: string[] = [
    'TUGAS PENULISAN THREADS SERIES (STRICTLY ISOLATED WORKSPACE)',
    `Model wajib: gemini-3.1-flash-lite | Standar Editorial: ${brief.editorialStandardCode}`,
    'PERINGATAN ISOLASI: Anda bekerja secara independen. Anda tidak memiliki akses ke draf penulis lain dan dilarang meniru penulis lain.',
    '',
    `IDENTITAS WRITER: ${spec?.displayName ?? writerId} (${spec?.title ?? ''})`,
    `KEAHLIAN: ${(spec?.expertise ?? []).join(', ')}`,
    `SUDUT PANDANG WAJIB: ${spec?.angleFocus ?? ''}`,
    `STRUKTUR NARASI WAJIB: ${(spec?.narrativeStructure ?? []).join(' -> ')}`,
    '',
    'CONTENT BRIEF PRODUK (OWNER APPROVED):',
    `Jalur Sumber Produk: ${brief.productSource === 'manual' ? 'Manual Product (Input Langsung Owner)' : 'Research Product (Phase 3.4)'}`,
    `Produk: ${brief.productName}`,
    `Kategori: ${brief.category}`,
    `Target Audiens: ${brief.targetAudience}`,
    `Masalah Konsumen: ${brief.consumerProblems.join(' | ')}`,
    `Manfaat Utama: ${brief.keyBenefits.join(' | ')}`,
    `Arahan Khusus Content Manager untuk Anda: ${guidance?.anglePrompt ?? brief.managerEditorialNotes}`,
    `Catatan Fokus: ${guidance?.focusNotes ?? ''}`,
    '',
    'FAKTA PRODUK TERCATAT (PATUHI PROVENANCE; DILARANG MENGARANG DI LUAR DATA INI):',
    factsSection,
    '',
    `DATA YANG BELUM TERSEDIA / UNKNOWN: ${
      brief.unknownProductFields.length > 0 ? brief.unknownProductFields.join(', ') : 'Tidak ada'
    }`,
    '',
    'ATURAN EDITORIAL aff_1:',
    ...AFF_1_EDITORIAL_RULES,
    '',
    'LARANGAN KLAIM:',
    ...brief.forbiddenClaims.map((c) => `- ${c}`),
  ];

  if (revisionInstructions && previousDraft) {
    lines.push(
      '',
      'INSTRUKSI REVISI TERARAH DARI MANAGER / OWNER:',
      `Catatan revisi: ${revisionInstructions}`,
      `Area target perbaikan: ${targetAreas && targetAreas.length > 0 ? targetAreas.join(', ') : 'Perjelas hook, akurasi fakta, & alur aff_1'}`,
      `Draf Anda sebelumnya (versi ${previousDraft.version}) untuk diperbaiki:`,
      previousDraft.rawText,
    );
  }

  lines.push(
    '',
    'KELUARKAN JSON VALID DENGAN FORMAT:',
    '{"hookLine":"...","angleSummary":"...","narrativeStructureLabel":"...","coreArgument":"...","creativeApproach":"...","posts":[{"order":1,"postRole":"hook","text":"..."}],"verifiedFactsUsed":["..."],"unknownItemsNoted":["..."]}',
    'Jumlah posts WAJIB antara 5 sampai 7 postingan Threads bahasa Indonesia.',
  );

  return lines.join('\n');
}

function buildPersonaMockPayload(params: {
  brief: ContentBrief;
  writerId: 'writer_1' | 'writer_2' | 'writer_3';
  revisionInstructions?: string;
  version: number;
}): ParsedAiThreadPayload {
  const { brief, writerId, revisionInstructions, version } = params;
  const spec = getWriterPersonaSpec(writerId);
  const priceFact = brief.verifiedProductFacts.find((f) => f.label === 'Harga' && f.isAvailable);
  const ratingFact = brief.verifiedProductFacts.find((f) => f.label === 'Rating Produk' && f.isAvailable);
  const sellerFact = brief.verifiedProductFacts.find((f) => f.label === 'Nama Toko' && f.isAvailable);
  const firstProblem =
    brief.consumerProblems[0] ?? `tantangan harian dalam kategori ${brief.category}`;
  const firstBenefit =
    brief.keyBenefits[0] ?? `fungsi praktis ${brief.productName} dalam rutinitas harian`;

  const verifiedFactsUsed = brief.verifiedProductFacts
    .filter((f) => f.isAvailable)
    .slice(0, 5)
    .map((f) => `${f.label}: ${f.value}`);

  const unknownItemsNoted =
    brief.unknownProductFields.length > 0
      ? brief.unknownProductFields.map((u) => `${u}: Tidak disebutkan secara spekulatif`)
      : ['Semua kolom utama tersedia pada brief terverifikasi'];

  const revisionTag = revisionInstructions
    ? ` (Disesuaikan dengan catatan revisi v${version}: ${revisionInstructions.slice(0, 80)})`
    : '';

  if (writerId === 'writer_1') {
    const hookLine = `Pernah kepikiran kenapa detail kecil di kategori ${brief.category} justru paling menentukan kenyamanan aktivitas harian kita?`;
    const posts: ContentThreadPost[] = [
      {
        order: 1,
        postRole: 'hook',
        text: `${hookLine} Banyak orang mengira semua perlengkapan serupa bekerja dengan cara yang sama, padahal ada mekanisme menarik di baliknya.${revisionTag}`,
      },
      {
        order: 2,
        postRole: 'context',
        text: `Fakta menariknya, dalam studi desain ergonomi & sejarah alat harian, efisiensi penggunaan sering kali bukan ditentukan oleh ukuran besar, melainkan bagaimana alat itu meminimalkan gesekan dan beban berulang saat dipakai setiap hari.`,
      },
      {
        order: 3,
        postRole: 'insight',
        text: `Secara sederhana, otak kita cepat merasa lelah ketika berhadapan dengan peralatan yang tidak stabil atau sulit dirawat. Akibatnya, masalah seperti "${firstProblem.toLowerCase()}" terus berulang tanpa disadari.`,
      },
      {
        order: 4,
        postRole: 'insight',
        text: `Insight pentingnya: sebelum memilih perlengkapan ${brief.category}, periksa kesesuaian fungsi inti dengan ritme pemakaianmu sendiri—mulai dari ketahanan struktur hingga kemudahan dibersihkan setiap selesai dipakai.`,
      },
      {
        order: 5,
        postRole: 'bridge',
        text: `Pendekatan fungsional inilah yang relevan saat melihat ${brief.productName}. Berfokus pada ${firstBenefit.toLowerCase()}${priceFact ? `, dengan catatan harga terdata ${priceFact.value}` : ''}${ratingFact ? ` serta rating ${ratingFact.value}` : ''}, tanpa perlu klaim berlebihan.`,
      },
      {
        order: 6,
        postRole: 'cta',
        text: `Kalau kamu perhatikan barang di kategori ${brief.category} yang ada di rumah sekarang, detail kecil apa yang paling sering bikin repot? Yuk cerita di komentar, siapa tahu sudut pandang sains sederhana bisa bantu cari polanya.`,
      },
    ];

    return {
      hookLine,
      angleSummary: `Eksplorasi mekanisme fenomena harian & prinsip sains di balik efisiensi ${brief.category}.`,
      narrativeStructureLabel: spec?.narrativeStructure.join(' -> ') ?? 'Fenomena -> Fakta -> Penjelasan -> Insight -> Produk',
      coreArgument: `Kenyamanan dan efisiensi di kategori ${brief.category} lahir dari prinsip fungsi yang tepat guna, bukan sekadar tampilan luar.`,
      creativeApproach: 'The Curious Mind — edukasi berbasis fenomena sains & pengetahuan umum sebelum menjembatani produk secara rasional.',
      posts,
      verifiedFactsUsed,
      unknownItemsNoted,
      summaryOfChanges: revisionInstructions ? `Mempertajam curiosity hook & kejelasan penjelasan ilmiah sesuai catatan: ${revisionInstructions}` : undefined,
    };
  }

  if (writerId === 'writer_2') {
    const hookLine = `Ada satu momen kecil di rumah yang bikin mood pagi berantakan, padahal penyebabnya sering kita anggap sepele.`;
    const posts: ContentThreadPost[] = [
      {
        order: 1,
        postRole: 'hook',
        text: `${hookLine} Terutama ketika berhadapan dengan ${firstProblem.toLowerCase()}.${revisionTag}`,
      },
      {
        order: 2,
        postRole: 'context',
        text: `Bayangkan pagi yang sudah mepet waktu, lalu peralatan ${brief.category} yang dipakai malah bikin kerjaan terasa dua kali lebih lama. Cerita kecil seperti ini sering terjadi dan pelan-pelan menguras energi mental sebelum hari benar-benar dimulai.`,
      },
      {
        order: 3,
        postRole: 'insight',
        text: `Kalau ditelusuri, penyebabnya bukan karena kita kurang rapi, melainkan karena alat yang ada belum mendukung kebiasaan harian di ruang terbatas dan ritme keluarga masa kini.`,
      },
      {
        order: 4,
        postRole: 'insight',
        text: `Solusi paling realistis bukan menambah banyak barang, cukup memilih satu perlengkapan yang memang dirancang menjawab kebutuhan inti: praktis, mudah dijangkau, dan tidak menambah beban beres-beres setelah dipakai.`,
      },
      {
        order: 5,
        postRole: 'bridge',
        text: `Di titik inilah ${brief.productName} terasa nyambung dengan kebutuhan sehari-hari karena fokus utamanya pada ${firstBenefit.toLowerCase()}${sellerFact ? ` (tercatat di ${sellerFact.value})` : ''}. Cukup jadi opsi tenang untuk dipakai sesuai kebutuhan rumah tanggamu.`,
      },
      {
        order: 6,
        postRole: 'cta',
        text: `Kebiasaan kecil di rumah apa nih yang dulu sempat bikin kamu kewalahan sampai akhirnya ketemu alur yang lebih nyaman? Sharing yuk di balasan di bawah.`,
      },
    ];

    return {
      hookLine,
      angleSummary: `Storytelling empatik tentang dinamika masalah rumah tangga seputar ${brief.category}.`,
      narrativeStructureLabel: spec?.narrativeStructure.join(' -> ') ?? 'Masalah sehari-hari -> Cerita -> Penyebab -> Solusi -> Produk',
      coreArgument: `Beban energi mental di rumah bisa berkurang drastis ketika perlengkapan harian selaras dengan kebiasaan pengguna.`,
      creativeApproach: 'The Storyteller — narasi hangat berbasis psikologi konsumen & empati keseharian tanpa testimoni fiktif.',
      posts,
      verifiedFactsUsed,
      unknownItemsNoted,
      summaryOfChanges: revisionInstructions ? `Menghaluskan transisi cerita dan menjaga kejujuran skenario sesuai instruksi: ${revisionInstructions}` : undefined,
    };
  }

  // writer_3 — The Insight Hunter
  const hookLine = `Kesalahan paling umum saat memilih perlengkapan ${brief.category}: terlalu fokus pada tampilan luar, lupa mengecek efisiensi pemakaian jangka panjang.`;
  const posts: ContentThreadPost[] = [
    {
      order: 1,
      postRole: 'hook',
      text: `${hookLine}${revisionTag}`,
    },
    {
      order: 2,
      postRole: 'context',
      text: `Faktanya, produk yang terlihat mirip di etalase bisa memberi pengalaman sangat berbeda setelah dipakai rutin. Ketidaksesuaian spesifikasi fungsional sering menjadi sumber "${firstProblem.toLowerCase()}".`,
    },
    {
      order: 3,
      postRole: 'insight',
      text: `Dari analisis kebutuhan konsumen, ada 3 parameter praktis yang layak dicek sebelum membandingkan opsi: kesesuaian fungsi utama (${firstBenefit.toLowerCase()}), kejelasan informasi toko, serta kemudahan integrasi ke rutinitas harian.`,
    },
    {
      order: 4,
      postRole: 'insight',
      text: `Insight praktisnya: hindari membeli barang hanya karena ramai dibicarakan. Cocokkan daftar kebutuhanmu dengan fakta produk yang benar-benar terverifikasi, dan abaikan klaim yang tidak punya dasar jelas.`,
    },
    {
      order: 5,
      postRole: 'bridge',
      text: `Dalam konteks tersebut, ${brief.productName} menonjol secara fungsional untuk kategori ${brief.category}${priceFact ? ` di kisaran ${priceFact.value}` : ''}${ratingFact ? ` dengan data rating ${ratingFact.value}` : ''}. Pilih hanya jika spesifikasi nyatanya memang cocok dengan kebutuhanmu.`,
    },
    {
      order: 6,
      postRole: 'cta',
      text: `Menurutmu faktor apa yang paling sering bikin orang salah pilih saat beli perlengkapan ${brief.category} secara online? Tulis pengamatanmu di komentar ya.`,
    },
  ];

  return {
    hookLine,
    angleSummary: `Analisis kesalahpahaman umum konsumen dan komparasi parameter efisiensi di kategori ${brief.category}.`,
    narrativeStructureLabel: spec?.narrativeStructure.join(' -> ') ?? 'Kesalahpahaman -> Fakta -> Analisis -> Insight -> Produk',
    coreArgument: `Keputusan pembelian cerdas berawal dari menyaring parameter efisiensi terverifikasi, bukan asumsi pemasaran.`,
    creativeApproach: 'The Insight Hunter — pembedahan miskonsepsi, parameter komparasi jujur, dan insight aplikatif yang tajam.',
    posts,
    verifiedFactsUsed,
    unknownItemsNoted,
    summaryOfChanges: revisionInstructions ? `Memperkuat ketajaman analisis efisiensi & kepatuhan fakta brief: ${revisionInstructions}` : undefined,
  };
}

function parseProviderPayload(
  rawText: string,
  fallback: ParsedAiThreadPayload,
): ParsedAiThreadPayload {
  try {
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned) as Partial<ParsedAiThreadPayload>;
    if (
      parsed &&
      Array.isArray(parsed.posts) &&
      parsed.posts.length >= 5 &&
      parsed.posts.length <= 7
    ) {
      const normalizedPosts: ContentThreadPost[] = parsed.posts.map((p, idx) => ({
        order: typeof p.order === 'number' ? p.order : idx + 1,
        postRole:
          p.postRole === 'hook' ||
          p.postRole === 'context' ||
          p.postRole === 'insight' ||
          p.postRole === 'bridge' ||
          p.postRole === 'cta'
            ? p.postRole
            : idx === 0
              ? 'hook'
              : idx === parsed.posts!.length - 1
                ? 'cta'
                : idx === parsed.posts!.length - 2
                  ? 'bridge'
                  : 'insight',
        text: String(p.text ?? '').trim(),
      }));

      if (normalizedPosts.every((p) => p.text.length > 15)) {
        return {
          hookLine: parsed.hookLine?.trim() || normalizedPosts[0].text,
          angleSummary: parsed.angleSummary?.trim() || fallback.angleSummary,
          narrativeStructureLabel:
            parsed.narrativeStructureLabel?.trim() || fallback.narrativeStructureLabel,
          coreArgument: parsed.coreArgument?.trim() || fallback.coreArgument,
          creativeApproach: parsed.creativeApproach?.trim() || fallback.creativeApproach,
          posts: normalizedPosts,
          verifiedFactsUsed: Array.isArray(parsed.verifiedFactsUsed)
            ? parsed.verifiedFactsUsed.map(String)
            : fallback.verifiedFactsUsed,
          unknownItemsNoted: Array.isArray(parsed.unknownItemsNoted)
            ? parsed.unknownItemsNoted.map(String)
            : fallback.unknownItemsNoted,
          summaryOfChanges: parsed.summaryOfChanges,
        };
      }
    }
  } catch {
    // Non-JSON response fallback
  }

  return fallback;
}

function buildRawTextFromPosts(posts: ContentThreadPost[]): string {
  return posts.map((p) => `[${p.order}/${posts.length}] ${p.text}`).join('\n\n');
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export async function generateWriterDraft(
  params: GenerateWriterDraftParams,
): Promise<GenerateWriterDraftResult> {
  const {
    project,
    brief,
    writerId,
    orgState,
    aiState,
    provider,
    existingDraft,
    revisionInstructions,
    targetAreas,
  } = params;
  const now = params.now ?? Date.now();
  const spec = getWriterPersonaSpec(writerId);
  const employee: EmployeeRecord | undefined = orgState.employees.find((e) => e.id === writerId);

  const writerName = employee?.name ?? spec?.displayName ?? writerId;
  const personaTitle = employee?.title ?? spec?.title ?? writerId;
  const personaKey = spec?.personaKey ?? 'curious_mind';
  const modelId = assertFreeTierModel(aiState.config.modelId);
  const nextVersion = existingDraft ? existingDraft.version + 1 : 1;

  const quota = checkQuotaAvailability(aiState.config, aiState.usage, writerId, now);
  if (!quota.allowed) {
    const errorCode = quota.errorCode ?? 'PAUSED';
    const errorMessage = quota.reason ?? 'AI processing paused due to quota/rate rules.';
    const updatedAi = recordRequestFailure(aiState, writerId, errorCode, errorMessage, now);

    const execRecord: AiExecutionRecord = {
      id: makeId('aiexec'),
      taskId: project.writerTaskIds[writerId] ?? project.id,
      taskTitle: `[Content] ${brief.productName} (${personaTitle})`,
      employeeId: writerId,
      employeeName: writerName,
      actionType: 'execute_task',
      providerUsed: provider.id,
      modelId,
      status: errorCode === 'RATE_LIMITED' || errorCode === 'QUOTA_EXHAUSTED' || errorCode === 'PAUSED' ? 'waiting_quota' : 'failed',
      startedAt: now,
      finishedAt: now,
      durationMs: 0,
      planSummary: `${writerName} tertunda sebelum penulisan draf karena batas kuota/pause.`,
      outputText: errorMessage,
      tokenUsage: { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
      errorCode,
      errorMessage,
    };

    const draft: ContentDraft = existingDraft
      ? {
          ...existingDraft,
          status: 'Failed',
          errorMessage,
          generationAttempts: existingDraft.generationAttempts + 1,
          updatedAt: now,
        }
      : {
          id: makeId('cdraft'),
          projectId: project.id,
          briefId: brief.id,
          productId: brief.productId,
          productSource: brief.productSource ?? project.productSource ?? 'research',
          writerId,
          writerName,
          personaKey,
          personaTitle,
          modelId,
          editorialStandardCode: 'aff_1',
          version: 1,
          status: 'Failed',
          hookLine: '',
          angleSummary: '',
          narrativeStructureLabel: spec?.narrativeStructure.join(' -> ') ?? '',
          coreArgument: '',
          creativeApproach: '',
          threadPosts: [],
          rawText: '',
          verifiedFactsUsed: [],
          unknownItemsNoted: [],
          postCount: 0,
          wordCount: 0,
          promptIsolated: true,
          generationAttempts: 1,
          latestReviewId: null,
          errorMessage,
          createdAt: now,
          updatedAt: now,
        };

    return {
      ok: false,
      draft,
      errorCode,
      errorMessage,
      aiState: {
        ...updatedAi,
        employeeStatuses: {
          ...updatedAi.employeeStatuses,
          [writerId]: 'waiting_quota',
        },
        executions: [execRecord, ...updatedAi.executions].slice(0, 60),
      },
    };
  }

  const systemInstruction = employee
    ? buildAiEmployeeSystemPrompt(employee, orgState)
    : `${writerName} (${personaTitle}) — Follow aff_1 rules and Rp0 limits.`;

  const prompt = buildIsolatedWriterPrompt({
    brief,
    writerId,
    revisionInstructions,
    targetAreas,
    previousDraft: existingDraft,
  });

  const startedAt = Date.now();
  const res = await provider.generate({
    modelId,
    thinkingLevel: aiState.config.thinkingLevel,
    timeoutMs: aiState.config.timeoutMs,
    systemInstruction,
    prompt,
    jsonMode: true,
    employeeId: writerId,
    roleTier: employee?.roleTier ?? 'employee',
    actionType: 'execute_task',
    allowMockFallback: aiState.config.allowMockFallback,
    mockHint: {
      actionType: 'execute_task',
      employeeName: writerName,
      roleTitle: personaTitle,
      taskTitle: `Threads aff_1 (${brief.productName})`,
      divisionId: 'div_creative',
    },
  });
  const finishedAt = Date.now();

  if (!res.ok) {
    const errorCode = res.errorCode ?? 'PROVIDER_ERROR';
    const errorMessage = res.errorMessage ?? 'AI provider failed generating writer draft.';
    const updatedAi = recordRequestFailure(aiState, writerId, errorCode, errorMessage, finishedAt);
    const execRecord: AiExecutionRecord = {
      id: makeId('aiexec'),
      taskId: project.writerTaskIds[writerId] ?? project.id,
      taskTitle: `[Content] ${brief.productName} (${personaTitle})`,
      employeeId: writerId,
      employeeName: writerName,
      actionType: 'execute_task',
      providerUsed: provider.id,
      modelId,
      status: errorCode === 'QUOTA_EXHAUSTED' ? 'waiting_quota' : 'failed',
      startedAt,
      finishedAt,
      durationMs: res.durationMs,
      planSummary: `${writerName} gagal menghasilkan draf (${errorCode}).`,
      outputText: errorMessage,
      tokenUsage: res.tokenUsage,
      errorCode,
      errorMessage,
    };

    const failedDraft: ContentDraft = existingDraft
      ? {
          ...existingDraft,
          status: 'Failed',
          errorMessage,
          generationAttempts: existingDraft.generationAttempts + 1,
          updatedAt: finishedAt,
        }
      : {
          id: makeId('cdraft'),
          projectId: project.id,
          briefId: brief.id,
          productId: brief.productId,
          productSource: brief.productSource ?? project.productSource ?? 'research',
          writerId,
          writerName,
          personaKey,
          personaTitle,
          modelId,
          editorialStandardCode: 'aff_1',
          version: 1,
          status: 'Failed',
          hookLine: '',
          angleSummary: '',
          narrativeStructureLabel: spec?.narrativeStructure.join(' -> ') ?? '',
          coreArgument: '',
          creativeApproach: '',
          threadPosts: [],
          rawText: '',
          verifiedFactsUsed: [],
          unknownItemsNoted: [],
          postCount: 0,
          wordCount: 0,
          promptIsolated: true,
          generationAttempts: 1,
          latestReviewId: null,
          errorMessage,
          createdAt: finishedAt,
          updatedAt: finishedAt,
        };

    return {
      ok: false,
      draft: failedDraft,
      errorCode,
      errorMessage,
      aiState: {
        ...updatedAi,
        employeeStatuses: {
          ...updatedAi.employeeStatuses,
          [writerId]: errorCode === 'QUOTA_EXHAUSTED' ? 'waiting_quota' : 'failed',
        },
        executions: [execRecord, ...updatedAi.executions].slice(0, 60),
      },
    };
  }

  const personaFallback = buildPersonaMockPayload({
    brief,
    writerId,
    revisionInstructions,
    version: nextVersion,
  });

  const usedProvider = res.usedFallbackMock ? 'mock_local' : provider.id;
  const isMock = usedProvider === 'mock_local' || Boolean(res.isMockSimulated);

  const payload =
    isMock
      ? personaFallback
      : parseProviderPayload(res.text, personaFallback);

  const rawText = buildRawTextFromPosts(payload.posts);
  const wordCount = countWords(rawText);

  const draft: ContentDraft = {
    id: existingDraft?.id ?? makeId('cdraft'),
    projectId: project.id,
    briefId: brief.id,
    productId: brief.productId,
    productSource: brief.productSource ?? project.productSource ?? 'research',
    writerId,
    writerName,
    personaKey,
    personaTitle,
    modelId,
    editorialStandardCode: 'aff_1',
    version: nextVersion,
    status: 'Submitted',
    hookLine: payload.hookLine,
    angleSummary: payload.angleSummary,
    narrativeStructureLabel: payload.narrativeStructureLabel,
    coreArgument: payload.coreArgument,
    creativeApproach: isMock
      ? `[MOCK / SIMULATED] ${payload.creativeApproach}`
      : payload.creativeApproach,
    threadPosts: payload.posts,
    rawText,
    verifiedFactsUsed: payload.verifiedFactsUsed,
    unknownItemsNoted: payload.unknownItemsNoted,
    postCount: payload.posts.length,
    wordCount,
    promptIsolated: true,
    generationAttempts: (existingDraft?.generationAttempts ?? 0) + 1,
    latestReviewId: existingDraft?.latestReviewId ?? null,
    errorMessage: null,
    createdAt: existingDraft?.createdAt ?? finishedAt,
    updatedAt: finishedAt,
  };

  const updatedAi = recordRequestSuccess(aiState, writerId, res.tokenUsage, finishedAt);
  const execRecord: AiExecutionRecord = {
    id: makeId('aiexec'),
    taskId: project.writerTaskIds[writerId] ?? project.id,
    taskTitle: `[Content] ${brief.productName} (${personaTitle})`,
    employeeId: writerId,
    employeeName: writerName,
    actionType: 'execute_task',
    providerUsed: usedProvider,
    modelId,
    status: 'success',
    startedAt,
    finishedAt,
    durationMs: res.durationMs,
    planSummary: `${isMock ? '[MOCK / SIMULATED] ' : ''}${writerName} menyelesaikan draf Threads v${draft.version} (${draft.postCount} post) secara terisolasi.`,
    outputText: rawText,
    tokenUsage: res.tokenUsage,
  };

  return {
    ok: true,
    draft,
    aiState: {
      ...updatedAi,
      employeeStatuses: {
        ...updatedAi.employeeStatuses,
        [writerId]: 'awaiting_review',
      },
      executions: [execRecord, ...updatedAi.executions].slice(0, 60),
    },
  };
}

export interface GenerateParallelWriterDraftsParams {
  project: ContentProject;
  brief: ContentBrief;
  orgState: OrganizationState;
  aiState: AiSystemState;
  providerForWriter: (writerId: 'writer_1' | 'writer_2' | 'writer_3') => AiProvider;
  existingDrafts: ContentDraft[];
  writerIds?: ('writer_1' | 'writer_2' | 'writer_3')[];
}

export interface GenerateParallelWriterDraftsResult {
  drafts: ContentDraft[];
  succeededWriterIds: ('writer_1' | 'writer_2' | 'writer_3')[];
  failedWriterIds: ('writer_1' | 'writer_2' | 'writer_3')[];
  aiState: AiSystemState;
  errorsByWriter: Record<string, string>;
  partialFailure: boolean;
}

/**
 * Runs up to all 3 AI Writers in parallel using Promise.allSettled.
 * Strictly isolated: each Writer receives ONLY the ContentBrief + its own spec,
 * NEVER peer drafts. Partial failures keep successful drafts intact.
 */
export async function generateParallelWriterDrafts(
  params: GenerateParallelWriterDraftsParams,
): Promise<GenerateParallelWriterDraftsResult> {
  const { project, brief, orgState, aiState, providerForWriter, existingDrafts } = params;
  const targetWriters = params.writerIds ?? project.assignedWriterIds;

  // Snapshot quota pre-allocation sequentially so parallel calls never accidentally bypass RPM/daily caps
  let preflightAi = aiState;
  const writerPreflight = new Map<string, { allowed: boolean; errorCode?: AiProviderErrorCode; reason?: string }>();
  const now = Date.now();
  for (const wid of targetWriters) {
    const q = checkQuotaAvailability(preflightAi.config, preflightAi.usage, wid, now);
    writerPreflight.set(wid, q);
    if (q.allowed) {
      // Reserve 1 slot in snapshot usage check for remaining parallel writers
      preflightAi = {
        ...preflightAi,
        usage: {
          ...preflightAi.usage,
          requestsToday: preflightAi.usage.requestsToday + 1,
          recentRequestTimestamps: [...preflightAi.usage.recentRequestTimestamps, now],
          perEmployeeToday: {
            ...preflightAi.usage.perEmployeeToday,
            [wid]: (preflightAi.usage.perEmployeeToday[wid] ?? 0) + 1,
          },
        },
      };
    }
  }

  const settled = await Promise.allSettled(
    targetWriters.map((writerId) => {
      const gate = writerPreflight.get(writerId);
      const existing = existingDrafts.find(
        (d) => d.projectId === project.id && d.writerId === writerId,
      );
      // Pass an isolated per-writer aiState reflecting its exact preflight slot
      const isolatedAiState: AiSystemState =
        gate && !gate.allowed
          ? {
              ...aiState,
              config: {
                ...aiState.config,
                isPaused: gate.errorCode === 'PAUSED' ? true : aiState.config.isPaused,
                pauseReason: gate.reason ?? aiState.config.pauseReason,
              },
              usage: preflightAi.usage,
            }
          : {
              ...aiState,
              config: { ...aiState.config },
              usage: { ...aiState.usage },
            };

      return generateWriterDraft({
        project,
        brief,
        writerId,
        orgState,
        aiState: isolatedAiState,
        provider: providerForWriter(writerId),
        existingDraft: existing ?? null,
      });
    }),
  );

  let nextAi = aiState;
  const drafts: ContentDraft[] = [];
  const succeededWriterIds: ('writer_1' | 'writer_2' | 'writer_3')[] = [];
  const failedWriterIds: ('writer_1' | 'writer_2' | 'writer_3')[] = [];
  const errorsByWriter: Record<string, string> = {};

  settled.forEach((item, index) => {
    const wid = targetWriters[index];
    if (item.status === 'fulfilled') {
      const res = item.value;
      drafts.push(res.draft);
      if (res.ok) {
        succeededWriterIds.push(wid);
        const latestExec = res.aiState.executions[0];
        if (latestExec) {
          nextAi = recordRequestSuccess(nextAi, wid, latestExec.tokenUsage, latestExec.finishedAt);
          nextAi = {
            ...nextAi,
            employeeStatuses: {
              ...nextAi.employeeStatuses,
              [wid]: 'awaiting_review',
            },
            executions: [latestExec, ...nextAi.executions].slice(0, 60),
          };
        }
      } else {
        failedWriterIds.push(wid);
        errorsByWriter[wid] = res.errorMessage ?? 'Penulisan gagal.';
        const latestExec = res.aiState.executions[0];
        nextAi = recordRequestFailure(
          nextAi,
          wid,
          res.errorCode ?? 'PROVIDER_ERROR',
          res.errorMessage ?? 'Penulisan gagal.',
          latestExec?.finishedAt ?? Date.now(),
        );
        if (latestExec) {
          nextAi = {
            ...nextAi,
            employeeStatuses: {
              ...nextAi.employeeStatuses,
              [wid]: res.errorCode === 'QUOTA_EXHAUSTED' || res.errorCode === 'PAUSED' ? 'waiting_quota' : 'failed',
            },
            executions: [latestExec, ...nextAi.executions].slice(0, 60),
          };
        }
      }
    } else {
      const msg =
        item.reason instanceof Error ? item.reason.message : 'Unexpected writer execution error.';
      failedWriterIds.push(wid);
      errorsByWriter[wid] = msg;
      nextAi = recordRequestFailure(nextAi, wid, 'PROVIDER_ERROR', msg);
    }
  });

  return {
    drafts,
    succeededWriterIds,
    failedWriterIds,
    aiState: nextAi,
    errorsByWriter,
    partialFailure: succeededWriterIds.length > 0 && failedWriterIds.length > 0,
  };
}

export interface ReviseContentDraftParams {
  project: ContentProject;
  brief: ContentBrief;
  draft: ContentDraft;
  requestedByActorId: string;
  requestedByRole: string;
  revisionInstructions: string;
  targetAreas?: QualityCriterionKey[];
  orgState: OrganizationState;
  aiState: AiSystemState;
  provider: AiProvider;
}

export interface ReviseContentDraftResult {
  ok: boolean;
  draft: ContentDraft;
  revisionRecord?: ContentRevisionRecord;
  aiState: AiSystemState;
  errorCode?: AiProviderErrorCode;
  errorMessage?: string;
}

export async function reviseContentDraft(
  params: ReviseContentDraftParams,
): Promise<ReviseContentDraftResult> {
  const {
    project,
    brief,
    draft,
    requestedByActorId,
    requestedByRole,
    revisionInstructions,
    targetAreas = [],
    orgState,
    aiState,
    provider,
  } = params;

  const previousPosts = [...draft.threadPosts];
  const previousHookLine = draft.hookLine;
  const versionBefore = draft.version;

  const genRes = await generateWriterDraft({
    project,
    brief,
    writerId: draft.writerId,
    orgState,
    aiState,
    provider,
    existingDraft: draft,
    revisionInstructions,
    targetAreas,
  });

  if (!genRes.ok) {
    return {
      ok: false,
      draft: genRes.draft,
      aiState: genRes.aiState,
      errorCode: genRes.errorCode,
      errorMessage: genRes.errorMessage,
    };
  }

  const now = Date.now();
  const revisionRecord: ContentRevisionRecord = {
    id: makeId('crev'),
    projectId: project.id,
    draftId: genRes.draft.id,
    writerId: draft.writerId,
    versionBefore,
    versionAfter: genRes.draft.version,
    requestedByActorId,
    requestedByRole,
    revisionInstructions,
    targetAreas,
    summaryOfChanges: `Revisi v${versionBefore} -> v${genRes.draft.version} berdasarkan catatan ${requestedByRole}: ${revisionInstructions}`,
    previousHookLine,
    previousPosts,
    revisedPosts: [...genRes.draft.threadPosts],
    requestedAt: now,
    completedAt: now,
  };

  return {
    ok: true,
    draft: genRes.draft,
    revisionRecord,
    aiState: genRes.aiState,
  };
}
