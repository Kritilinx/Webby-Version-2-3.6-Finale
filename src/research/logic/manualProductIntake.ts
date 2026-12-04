import { OrganizationState } from '../../organization/types';
import { resolveActorIdentity } from '../../workflow/logic/permissions';
import { createTask, requestApproval } from '../../workflow/logic/workflowService';
import { WorkflowState } from '../../workflow/types';
import {
  DataProvenance,
  ProductApprovalRecord,
  ProductCandidate,
  ProductSourceRecord,
  ResearchState,
  TrackedField,
} from '../types';
import {
  parseShopeeUrl,
  PublicShopeeInspectResponse,
  trackedField,
  unknownField,
} from './productDiscovery';
import { getActiveScoringConfig, scoreProductCandidate } from './productScoring';
import { ResearchMutationResult } from './researchWorkflowBridge';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export interface ManualShopeeProductInput {
  productUrl: string;
  name?: string;
  sellerName?: string;
  priceIdr?: number | null;
  description?: string;
  category?: string;
  benefits?: string[];
  targetConsumer?: string;
  ownerNotes?: string;
  publicInspectResult?: PublicShopeeInspectResponse | null;
}

export type ManualShopeeProductPatch = Partial<Omit<ManualShopeeProductInput, 'publicInspectResult'>> & {
  publicInspectResult?: PublicShopeeInspectResponse | null;
};

export interface ManualProductMutationResult extends ResearchMutationResult {
  productId?: string;
  duplicateOfId?: string;
}

function normalizeBenefits(raw?: string[] | string | null): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(/\r?\n|;/);
  return items.map((s) => s.trim()).filter(Boolean);
}

function normalizePrice(raw: number | null | undefined): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null;
  return Math.round(raw);
}

function isUnknownPlaceholder(value?: string | null): boolean {
  if (!value) return true;
  const low = value.trim().toLowerCase();
  return !low || low === 'unknown' || low === 'tidak tersedia' || low === 'not available';
}

function resolveOptionalTextField(
  manualValue: string | undefined,
  publicValue: string | null | undefined,
  publicCheckedAt: number,
  now: number,
  unknownNote: string,
): TrackedField<string> {
  const cleanManual = manualValue?.trim() ?? '';
  const cleanPublic = publicValue?.trim() ?? '';
  if (cleanManual && !isUnknownPlaceholder(cleanManual)) {
    if (cleanPublic && cleanManual === cleanPublic) {
      return trackedField(cleanPublic, 'public_source', 'Shopee Public Page Metadata', publicCheckedAt);
    }
    return trackedField(cleanManual, 'user_provided', 'Input Manual Owner', now);
  }
  if (cleanPublic) {
    return trackedField(cleanPublic, 'public_source', 'Shopee Public Page Metadata', publicCheckedAt);
  }
  return unknownField<string>(unknownNote);
}

/**
 * Owner-only intake of a manual Shopee product URL directly from Content Studio.
 * Bypasses Phase 3.4 Research Passed requirement while preserving provenance,
 * URL validation, duplicate detection, and strict Owner Product Approval gate.
 */
export function saveManualShopeeProduct(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  input: ManualShopeeProductInput;
  now?: number;
}): ManualProductMutationResult {
  const { researchState, workflowState, orgState, actorId, input } = params;
  const now = params.now ?? Date.now();
  const actor = resolveActorIdentity(orgState, actorId);

  if (!actor || actor.tier !== 'owner') {
    const err =
      'Otorisasi ditolak: hanya Owner yang berhak menambahkan produk Shopee manual langsung di Content Studio.';
    const loggedWf: WorkflowState = {
      ...workflowState,
      activityLogs: [
        {
          id: makeId('log_mblk'),
          timestamp: now,
          actorId: actor?.id ?? actorId,
          actorName: actor?.name ?? actorId,
          actorTier: actor?.tier ?? 'employee',
          divisionId: 'div_creative',
          taskId: null,
          approvalId: null,
          activityType: 'content_publish_blocked',
          summary: `Percobaan input Manual Shopee Product oleh ${actor?.name ?? actorId} ditolak`,
          details: err,
        },
        ...workflowState.activityLogs,
      ],
      lastSavedAt: now,
    };
    return { ok: false, researchState, workflowState: loggedWf, message: err, error: err };
  }

  const parsed = parseShopeeUrl(input.productUrl);
  if (!parsed.valid) {
    const err = parsed.error ?? 'URL Shopee tidak valid.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const duplicate = researchState.candidates.find(
    (c) =>
      c.canonicalKey === parsed.canonicalKey ||
      (c.productUrl && c.productUrl.toLowerCase() === parsed.canonicalUrl.toLowerCase()),
  );
  if (duplicate) {
    const err = `Duplikasi terdeteksi: URL produk Shopee ini sudah terdaftar sebagai "${duplicate.name}" (${duplicate.productSource === 'manual' ? 'Manual Product' : 'Research Product'}).`;
    return {
      ok: false,
      researchState,
      workflowState,
      duplicateOfId: duplicate.id,
      message: err,
      error: err,
    };
  }

  const inspect = input.publicInspectResult;
  const publicCheckedAt = inspect?.checkedAt ?? now;
  const publicTitle = inspect?.available && inspect.publicTitle?.trim() ? inspect.publicTitle.trim() : null;
  const publicDesc =
    inspect?.available && inspect.publicDescription?.trim() ? inspect.publicDescription.trim() : null;

  const cleanInputName = input.name?.trim() ?? '';
  let resolvedName: string;
  let nameProvenance: DataProvenance;

  if (cleanInputName && !isUnknownPlaceholder(cleanInputName)) {
    resolvedName = cleanInputName;
    nameProvenance = publicTitle && cleanInputName === publicTitle ? 'public_source' : 'user_provided';
  } else if (publicTitle) {
    resolvedName = publicTitle;
    nameProvenance = 'public_source';
  } else if (parsed.slugTitle) {
    resolvedName = parsed.slugTitle;
    nameProvenance = 'user_provided';
  } else {
    resolvedName = 'Produk Shopee (Unknown)';
    nameProvenance = 'unknown';
  }

  const cleanCat = input.category?.trim() ?? '';
  const hasCategory = !isUnknownPlaceholder(cleanCat);
  const resolvedCategory = hasCategory ? cleanCat : 'Unknown';
  const categoryProvenance: DataProvenance = hasCategory ? 'user_provided' : 'unknown';

  const priceNum = normalizePrice(input.priceIdr);
  const priceField =
    priceNum !== null
      ? trackedField(priceNum, 'user_provided', 'Input Manual Owner', now)
      : unknownField<number>('Unknown / Tidak tersedia');
  const priceLabelField =
    priceNum !== null
      ? trackedField(`Rp${priceNum.toLocaleString('id-ID')}`, 'user_provided', 'Input Manual Owner', now)
      : unknownField<string>('Unknown / Tidak tersedia');

  const sellerField = resolveOptionalTextField(
    input.sellerName,
    null,
    publicCheckedAt,
    now,
    'Unknown / Tidak tersedia',
  );
  const descField = resolveOptionalTextField(
    input.description,
    publicDesc,
    publicCheckedAt,
    now,
    'Unknown / Tidak tersedia',
  );
  const targetConsumerField = resolveOptionalTextField(
    input.targetConsumer,
    null,
    publicCheckedAt,
    now,
    'Unknown / Tidak tersedia',
  );

  const benefitsList = normalizeBenefits(input.benefits);
  const benefitsField =
    benefitsList.length > 0
      ? trackedField(benefitsList, 'user_provided', 'Input Manual Owner', now)
      : unknownField<string[]>('Unknown / Tidak tersedia');

  const ownerNotes = input.ownerNotes?.trim() ?? '';
  const productId = makeId('prod_man');
  const activeScoringConfig = getActiveScoringConfig(researchState.scoringConfigs);

  const candidateBase: ProductCandidate = {
    id: productId,
    sessionId: null,
    productSource: 'manual',
    canonicalKey: parsed.canonicalKey,
    originalUrl: input.productUrl.trim(),
    productUrl: parsed.canonicalUrl,
    shopId: parsed.shopId,
    itemId: parsed.itemId,
    inputMethod: 'manual',
    name: resolvedName,
    category: resolvedCategory,
    description: descField,
    manualBenefits: benefitsField,
    targetConsumer: targetConsumerField,
    fieldProvenanceMap: {
      name: nameProvenance,
      category: categoryProvenance,
      url: 'user_provided',
    },
    priceIdr: priceField,
    priceRangeLabel: priceLabelField,
    variations: unknownField<string[]>('Tidak tersedia (jalur Manual Product)'),
    sellerName: sellerField,
    sellerType: unknownField<string>('Tidak tersedia (jalur Manual Product)'),
    salesVolumeMonthly: unknownField<number>('Tidak tersedia (jalur Manual Product)'),
    commissionRatePercent: unknownField<number>('Tidak tersedia (jalur Manual Product)'),
    estimatedCommissionIdr: unknownField<number>('Tidak tersedia (jalur Manual Product)'),
    rating: unknownField<number>('Tidak tersedia (jalur Manual Product)'),
    reviewCount: unknownField<number>('Tidak tersedia (jalur Manual Product)'),
    trendSignalScore: unknownField<number>('Tidak tersedia (jalur Manual Product)'),
    competitorCount: unknownField<number>('Tidak tersedia (jalur Manual Product)'),
    sellerQualityNote: unknownField<string>('Tidak tersedia (jalur Manual Product)'),
    status: 'Candidate',
    scoreResult: undefined as unknown as ProductCandidate['scoreResult'],
    dossierId: null,
    workflowTaskId: null,
    workflowApprovalId: null,
    createdBy: actor.id,
    createdAt: now,
    updatedAt: now,
    rawNotes: ownerNotes,
  };

  candidateBase.scoreResult = scoreProductCandidate(candidateBase, activeScoringConfig, { now });

  const ownerProvidedFields: string[] = ['productUrl'];
  if (nameProvenance === 'user_provided') ownerProvidedFields.push('name');
  if (categoryProvenance === 'user_provided') ownerProvidedFields.push('category');
  if (priceField.provenance === 'user_provided') ownerProvidedFields.push('priceIdr');
  if (sellerField.provenance === 'user_provided') ownerProvidedFields.push('sellerName');
  if (descField.provenance === 'user_provided') ownerProvidedFields.push('description');
  if (benefitsField.provenance === 'user_provided') ownerProvidedFields.push('benefits');
  if (targetConsumerField.provenance === 'user_provided') ownerProvidedFields.push('targetConsumer');
  if (ownerNotes) ownerProvidedFields.push('ownerNotes');

  const newSources: ProductSourceRecord[] = [
    {
      id: makeId('src_man'),
      productId,
      sourceType: 'manual',
      provenance: 'user_provided',
      sourceName: 'Manual Shopee Product Intake (Owner)',
      sourceUrl: parsed.canonicalUrl,
      retrievedAt: now,
      rawSnippet: (ownerNotes || parsed.canonicalUrl).slice(0, 320),
      fieldsProvided: ownerProvidedFields,
    },
  ];

  if (inspect?.available && (publicTitle || publicDesc)) {
    const publicFields: string[] = [];
    if (publicTitle) publicFields.push('publicTitle');
    if (publicDesc) publicFields.push('publicDescription');
    newSources.push({
      id: makeId('src_pub'),
      productId,
      sourceType: 'public_source',
      provenance: 'public_source',
      sourceName: 'Shopee Public Metadata Inspection',
      sourceUrl: inspect.canonicalUrl ?? parsed.canonicalUrl,
      retrievedAt: publicCheckedAt,
      rawSnippet: `${publicTitle ?? ''} ${publicDesc ?? ''}`.trim().slice(0, 320),
      fieldsProvided: publicFields,
    });
  }

  const nextWf: WorkflowState = {
    ...workflowState,
    activityLogs: [
      {
        id: makeId('log_madd'),
        timestamp: now,
        actorId: actor.id,
        actorName: actor.name,
        actorTier: actor.tier,
        divisionId: 'div_creative',
        taskId: null,
        approvalId: null,
        activityType: 'research_candidate_added',
        summary: `${actor.name} menyimpan Manual Shopee Product "${resolvedName}" (menunggu Owner Approval sebelum masuk AI Writing)`,
        details: `URL: ${parsed.canonicalUrl} | Provenance nama: ${nameProvenance}`,
      },
      ...workflowState.activityLogs,
    ],
    lastSavedAt: now,
  };

  return {
    ok: true,
    createdId: productId,
    productId,
    researchState: {
      ...researchState,
      candidates: [candidateBase, ...researchState.candidates],
      sources: [...newSources, ...researchState.sources],
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `Manual Shopee Product "${resolvedName}" disimpan sebagai Candidate. Ajukan & setujui di Owner Approval untuk membuka Content Production.`,
  };
}

/**
 * Owner-only update of a Manual Shopee Product's editable metadata.
 * Preserves public_source provenance when unchanged and updates modified fields to user_provided / unknown.
 */
export function updateManualShopeeProduct(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  productId: string;
  patch: ManualShopeeProductPatch;
  now?: number;
}): ManualProductMutationResult {
  const { researchState, workflowState, orgState, actorId, productId, patch } = params;
  const now = params.now ?? Date.now();
  const actor = resolveActorIdentity(orgState, actorId);

  if (!actor || actor.tier !== 'owner') {
    const err = 'Otorisasi ditolak: hanya Owner yang dapat memperbarui metadata Manual Shopee Product.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const existing = researchState.candidates.find((c) => c.id === productId);
  if (!existing) {
    const err = 'Produk manual tidak ditemukan.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }
  if ((existing.productSource ?? 'research') !== 'manual') {
    const err = 'Hanya produk dari jalur Manual Product yang dapat diedit langsung dari form ini.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  let nextOriginalUrl = existing.originalUrl ?? existing.productUrl;
  let nextCanonicalUrl = existing.productUrl;
  let nextCanonicalKey = existing.canonicalKey;
  let nextShopId = existing.shopId;
  let nextItemId = existing.itemId;
  let urlChanged = false;

  if (patch.productUrl !== undefined && patch.productUrl.trim() !== nextCanonicalUrl && patch.productUrl.trim() !== nextOriginalUrl) {
    const parsed = parseShopeeUrl(patch.productUrl);
    if (!parsed.valid) {
      const err = parsed.error ?? 'URL Shopee tidak valid.';
      return { ok: false, researchState, workflowState, message: err, error: err };
    }
    const dup = researchState.candidates.find(
      (c) =>
        c.id !== productId &&
        (c.canonicalKey === parsed.canonicalKey ||
          (c.productUrl && c.productUrl.toLowerCase() === parsed.canonicalUrl.toLowerCase())),
    );
    if (dup) {
      const err = `Duplikasi terdeteksi: URL baru sudah dipakai oleh "${dup.name}".`;
      return { ok: false, researchState, workflowState, duplicateOfId: dup.id, message: err, error: err };
    }
    nextOriginalUrl = patch.productUrl.trim();
    nextCanonicalUrl = parsed.canonicalUrl;
    nextCanonicalKey = parsed.canonicalKey;
    nextShopId = parsed.shopId;
    nextItemId = parsed.itemId;
    urlChanged = true;
  }

  let nextName = existing.name;
  let nextNameProv: DataProvenance = existing.fieldProvenanceMap?.name ?? 'user_provided';
  if (patch.name !== undefined) {
    const clean = patch.name.trim();
    if (isUnknownPlaceholder(clean) || clean === 'Produk Shopee (Unknown)') {
      nextName = 'Produk Shopee (Unknown)';
      nextNameProv = 'unknown';
    } else if (clean !== existing.name) {
      nextName = clean;
      nextNameProv =
        patch.publicInspectResult?.available &&
        patch.publicInspectResult.publicTitle?.trim() === clean
          ? 'public_source'
          : 'user_provided';
    }
  }

  let nextCategory = existing.category;
  let nextCatProv: DataProvenance = existing.fieldProvenanceMap?.category ?? 'user_provided';
  if (patch.category !== undefined) {
    const clean = patch.category.trim();
    if (isUnknownPlaceholder(clean)) {
      nextCategory = 'Unknown';
      nextCatProv = 'unknown';
    } else {
      nextCategory = clean;
      nextCatProv = 'user_provided';
    }
  }

  const nextSeller =
    patch.sellerName !== undefined
      ? isUnknownPlaceholder(patch.sellerName)
        ? unknownField<string>('Unknown / Tidak tersedia')
        : trackedField(patch.sellerName.trim(), 'user_provided', 'Input Manual Owner', now)
      : existing.sellerName;

  let nextPriceIdr = existing.priceIdr;
  let nextPriceLabel = existing.priceRangeLabel;
  if (patch.priceIdr !== undefined) {
    const p = normalizePrice(patch.priceIdr);
    if (p === null) {
      nextPriceIdr = unknownField<number>('Unknown / Tidak tersedia');
      nextPriceLabel = unknownField<string>('Unknown / Tidak tersedia');
    } else {
      nextPriceIdr = trackedField(p, 'user_provided', 'Input Manual Owner', now);
      nextPriceLabel = trackedField(`Rp${p.toLocaleString('id-ID')}`, 'user_provided', 'Input Manual Owner', now);
    }
  }

  let nextDescription = existing.description ?? unknownField<string>('Unknown / Tidak tersedia');
  if (patch.description !== undefined) {
    const clean = patch.description.trim();
    if (isUnknownPlaceholder(clean)) {
      nextDescription = unknownField<string>('Unknown / Tidak tersedia');
    } else if (
      nextDescription.provenance === 'public_source' &&
      nextDescription.value === clean
    ) {
      // Preserve existing public_source provenance when value was not modified
    } else if (
      patch.publicInspectResult?.available &&
      patch.publicInspectResult.publicDescription?.trim() === clean
    ) {
      nextDescription = trackedField(
        clean,
        'public_source',
        'Shopee Public Page Metadata',
        patch.publicInspectResult.checkedAt ?? now,
      );
    } else {
      nextDescription = trackedField(clean, 'user_provided', 'Input Manual Owner', now);
    }
  }

  let nextBenefits = existing.manualBenefits ?? unknownField<string[]>('Unknown / Tidak tersedia');
  if (patch.benefits !== undefined) {
    const ben = normalizeBenefits(patch.benefits);
    nextBenefits =
      ben.length > 0
        ? trackedField(ben, 'user_provided', 'Input Manual Owner', now)
        : unknownField<string[]>('Unknown / Tidak tersedia');
  }

  let nextTargetConsumer = existing.targetConsumer ?? unknownField<string>('Unknown / Tidak tersedia');
  if (patch.targetConsumer !== undefined) {
    nextTargetConsumer = isUnknownPlaceholder(patch.targetConsumer)
      ? unknownField<string>('Unknown / Tidak tersedia')
      : trackedField(patch.targetConsumer.trim(), 'user_provided', 'Input Manual Owner', now);
  }

  const nextOwnerNotes = patch.ownerNotes !== undefined ? patch.ownerNotes.trim() : existing.rawNotes;

  // If an Approved manual product has core metadata altered, require fresh Owner re-approval
  const coreModified =
    urlChanged ||
    nextName !== existing.name ||
    nextDescription.value !== existing.description?.value ||
    JSON.stringify(nextBenefits.value ?? []) !== JSON.stringify(existing.manualBenefits?.value ?? []);
  const shouldResetApproval = existing.status === 'Approved' && coreModified;

  const activeConfig = getActiveScoringConfig(researchState.scoringConfigs);
  const updatedCandidate: ProductCandidate = {
    ...existing,
    originalUrl: nextOriginalUrl,
    productUrl: nextCanonicalUrl,
    canonicalKey: nextCanonicalKey,
    shopId: nextShopId,
    itemId: nextItemId,
    name: nextName,
    category: nextCategory,
    sellerName: nextSeller,
    priceIdr: nextPriceIdr,
    priceRangeLabel: nextPriceLabel,
    description: nextDescription,
    manualBenefits: nextBenefits,
    targetConsumer: nextTargetConsumer,
    fieldProvenanceMap: {
      name: nextNameProv,
      category: nextCatProv,
      url: 'user_provided',
    },
    rawNotes: nextOwnerNotes,
    status: shouldResetApproval ? 'Candidate' : existing.status,
    updatedAt: now,
  };
  updatedCandidate.scoreResult = scoreProductCandidate(updatedCandidate, activeConfig, { now });

  const nextApprovalRecords = shouldResetApproval
    ? researchState.approvalRecords.map((a) =>
        a.productId === productId && a.status === 'Approved'
          ? {
              ...a,
              status: 'Superseded' as const,
              decisionNotes: 'Metadata produk manual diubah Owner; perlu persetujuan ulang.',
            }
          : a,
      )
    : researchState.approvalRecords;

  return {
    ok: true,
    productId,
    researchState: {
      ...researchState,
      candidates: researchState.candidates.map((c) => (c.id === productId ? updatedCandidate : c)),
      approvalRecords: nextApprovalRecords,
      lastSavedAt: now,
    },
    workflowState,
    message: shouldResetApproval
      ? `Metadata "${updatedCandidate.name}" diperbarui. Karena detail produk diubah, status kembali ke Candidate untuk persetujuan ulang Owner.`
      : `Metadata Manual Product "${updatedCandidate.name}" berhasil diperbarui.`,
  };
}

/**
 * Owner submits a saved Manual Shopee Product into the official Owner Approval Gate
 * (`WorkflowState.approvals` + `ResearchState.approvalRecords`), without requiring Phase 3.4 Research Passed.
 */
export function submitManualProductForOwnerApproval(params: {
  researchState: ResearchState;
  workflowState: WorkflowState;
  orgState: OrganizationState;
  actorId: string;
  productId: string;
  notes?: string;
  now?: number;
}): ManualProductMutationResult {
  const { researchState, workflowState, orgState, actorId, productId, notes } = params;
  const now = params.now ?? Date.now();
  const actor = resolveActorIdentity(orgState, actorId);

  if (!actor || actor.tier !== 'owner') {
    const err = 'Otorisasi ditolak: hanya Owner yang dapat mengajukan Manual Shopee Product ke Owner Approval.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const candidate = researchState.candidates.find((c) => c.id === productId);
  if (!candidate) {
    const err = 'Produk manual tidak ditemukan.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }
  if ((candidate.productSource ?? 'research') !== 'manual') {
    const err = 'Produk dari jalur Research Phase 3.4 harus mengikuti jalur review Manager -> Central Director -> Owner.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }
  if (candidate.status === 'Approved') {
    const err = 'Produk manual ini sudah disetujui Owner dan siap masuk Content Production.';
    return { ok: false, researchState, workflowState, message: err, error: err };
  }

  const existingPending = researchState.approvalRecords.find(
    (a) => a.productId === productId && a.status === 'Pending',
  );
  if (existingPending && candidate.status === 'Awaiting Owner Approval') {
    return {
      ok: true,
      productId,
      createdId: existingPending.workflowApprovalId,
      researchState,
      workflowState,
      message: `Produk "${candidate.name}" sudah menunggu keputusan Owner Approval.`,
    };
  }

  const cleanNotes = notes?.trim() || candidate.rawNotes || 'Diajukan dari Manual Shopee Product Intake di Content Studio.';

  let nextWf = workflowState;
  const existingTask = candidate.workflowTaskId
    ? nextWf.tasks.find((t) => t.taskId === candidate.workflowTaskId)
    : undefined;
  let taskIdForApproval = '';

  if (!existingTask || existingTask.status === 'Rejected' || existingTask.isCancelled) {
    const createdTask = createTask(nextWf, orgState, actor.id, {
      title: `Proposal Produk Manual Shopee: ${candidate.name}`,
      description: `Pengajuan produk manual langsung oleh Owner dari Content Studio.\nURL: ${candidate.productUrl}\nCatatan Owner: ${cleanNotes}`,
      taskType: 'product_proposal',
      divisionId: 'div_research',
      assignedTo: actor.id,
      linkedProductId: candidate.id,
      priority: 'High',
      expectedOutput: `Persetujuan Owner untuk Manual Shopee Product "${candidate.name}".`,
    });
    if (!createdTask.ok || !createdTask.createdId) {
      const err = createdTask.error ?? 'Gagal membuat task pengajuan Manual Product.';
      return { ok: false, researchState, workflowState: nextWf, message: err, error: err };
    }
    nextWf = createdTask.state;
    taskIdForApproval = createdTask.createdId;
  } else {
    taskIdForApproval = existingTask.taskId;
  }

  const reqApr = requestApproval(nextWf, orgState, actor.id, {
    taskId: taskIdForApproval,
    type: 'product_approval',
    title: `Manual Shopee Product Approval: ${candidate.name}`,
    summary: `${cleanNotes} (Jalur Manual Product — tidak mensyaratkan Research Passed Phase 3.4, wajib disetujui Owner).`,
  });

  if (!reqApr.ok || !reqApr.createdId) {
    const err = reqApr.error ?? 'Gagal mengajukan Manual Shopee Product ke Owner Approval Center.';
    return { ok: false, researchState, workflowState: nextWf, message: err, error: err };
  }
  nextWf = reqApr.state;

  const approvalRecord: ProductApprovalRecord = {
    id: makeId('papr_man'),
    productId: candidate.id,
    productSource: 'manual',
    sessionId: null,
    dossierId: null,
    workflowTaskId: taskIdForApproval,
    workflowApprovalId: reqApr.createdId,
    productName: candidate.name,
    category: candidate.category,
    totalScore: candidate.scoreResult.totalScore,
    dataCompleteness: candidate.scoreResult.dataCompleteness,
    confidenceLevel: candidate.scoreResult.confidenceLevel,
    recommendationReason: `Input Manual Owner (${candidate.productUrl})`,
    status: 'Pending',
    requestedBy: actor.id,
    requestedAt: now,
    reviewedByManager: null,
    reviewedByDirector: null,
    decidedBy: null,
    decidedAt: null,
    decisionNotes: '',
  };

  const nextCandidates = researchState.candidates.map((c) =>
    c.id === candidate.id
      ? {
          ...c,
          status: 'Awaiting Owner Approval' as const,
          workflowTaskId: taskIdForApproval,
          workflowApprovalId: reqApr.createdId ?? null,
          updatedAt: now,
        }
      : c,
  );

  nextWf = {
    ...nextWf,
    activityLogs: [
      {
        id: makeId('log_msub'),
        timestamp: now,
        actorId: actor.id,
        actorName: actor.name,
        actorTier: actor.tier,
        divisionId: 'div_creative',
        taskId: taskIdForApproval,
        approvalId: reqApr.createdId,
        activityType: 'research_recommendation_sent',
        summary: `${actor.name} mengajukan Manual Shopee Product "${candidate.name}" ke Owner Approval Gate`,
        details: `URL: ${candidate.productUrl}`,
      },
      ...nextWf.activityLogs,
    ],
    lastSavedAt: now,
  };

  return {
    ok: true,
    productId: candidate.id,
    createdId: reqApr.createdId,
    researchState: {
      ...researchState,
      candidates: nextCandidates,
      approvalRecords: [approvalRecord, ...researchState.approvalRecords],
      lastSavedAt: now,
    },
    workflowState: nextWf,
    message: `Manual Product "${candidate.name}" diajukan ke Owner Approval Gate (status: Awaiting Owner Approval).`,
  };
}
