import assert from 'node:assert/strict';
import { createDefaultAiState } from '../../ai/data/defaultAiState';
import { assertFreeTierModel } from '../../ai/providers/aiProvider';
import { MockAiProvider } from '../../ai/providers/mockAiProvider';
import { createDefaultOrganizationState } from '../../organization/data/defaultOrganization';
import { reconcileOrganizationHierarchy } from '../../organization/logic/organizationService';
import { createDefaultResearchState } from '../../research/data/defaultResearchState';
import {
  saveManualShopeeProduct,
  submitManualProductForOwnerApproval,
  updateManualShopeeProduct,
} from '../../research/logic/manualProductIntake';
import { PublicShopeeInspectResponse } from '../../research/logic/productDiscovery';
import {
  canProductEnterContentProduction,
  decideProductApprovalOwnerOnly,
  directorSubmitRecommendationsToOwner,
  managerReviewAndForwardToDirector,
  runBoundedResearchBatch,
  startResearchSessionChain,
  submitResearchToManager,
} from '../../research/logic/researchWorkflowBridge';
import {
  loadResearchSync,
  persistResearchState,
  reconcileResearchConsistency,
} from '../../research/storage/researchStorage';
import { createDefaultWorkflowState } from '../../workflow/data/defaultWorkflow';
import { createTask } from '../../workflow/logic/workflowService';
import { createDefaultContentState } from '../data/defaultContentState';
import { createContentBrief } from '../logic/contentBriefEngine';
import { reviewContentDraft } from '../logic/contentQualityEngine';
import {
  assignBriefToThreeWriters,
  createProjectBriefByManager,
  decideContentOwnerApproval,
  directorReviewProjectToOwner,
  executeWritersParallel,
  markDraftReadyForManualPublishing,
  reviewDraftByManager,
  startContentProjectFromApprovedProduct,
  submitProjectToCentralDirector,
} from '../logic/contentWorkflowBridge';
import {
  loadContentSync,
  persistContentState,
  reconcileContentConsistency,
} from '../storage/contentStorage';
import { ContentBrief, ContentProject } from '../types';

function createMockWindowStorage(): void {
  const store = new Map<string, string>();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };
}

function createBaseContext() {
  const org = reconcileOrganizationHierarchy(createDefaultOrganizationState());
  const rs = createDefaultResearchState();
  const wf = createDefaultWorkflowState();
  const cs = createDefaultContentState();
  const ai = createDefaultAiState();
  const provider = new MockAiProvider();
  return {
    org,
    rs,
    wf,
    cs,
    ai,
    provider,
    ownerId: org.owner.id,
    directorId: 'elena',
    contentMgrId: 'sora',
    researchMgrId: 'arjun',
    researcherId: 'rina',
    writerId: 'writer_1',
  };
}

async function runManualProductIntakeTests(): Promise<void> {
  let passed = 0;
  const test = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  // 1. Valid manual Shopee URL intake by Owner
  await test('1. Owner saves valid manual Shopee URL without requiring Phase 3.4 Research Passed', () => {
    const ctx = createBaseContext();
    const res = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/Lampu-Meja-Belajar-LED-Minimalis-i.1122.3344?sp_atk=abc',
        name: 'Lampu Meja Belajar LED Minimalis',
        sellerName: 'Sinar Rumah Official',
        priceIdr: 89000,
        description: 'Lampu baca meja dengan leher fleksibel dan tiga tingkat kecerahan.',
        category: 'Perlengkapan Rumah',
        benefits: ['Mengurangi silau saat membaca malam', 'Hemat daya USB'],
        targetConsumer: 'Mahasiswa & pekerja WFH',
        ownerNotes: 'Fokuskan pada kenyamanan mata saat kerja malam.',
      },
    });

    assert.equal(res.ok, true);
    assert.ok(res.productId);
    const saved = res.researchState.candidates.find((c) => c.id === res.productId)!;
    assert.ok(saved);
    assert.equal(saved.productSource, 'manual');
    assert.equal(saved.sessionId, null);
    assert.equal(saved.dossierId, null);
    assert.equal(saved.status, 'Candidate');
    assert.equal(saved.canonicalKey, 'shopee:1122:3344');
    assert.equal(
      saved.originalUrl,
      'https://shopee.co.id/Lampu-Meja-Belajar-LED-Minimalis-i.1122.3344?sp_atk=abc',
    );
    assert.equal(
      saved.productUrl,
      'https://shopee.co.id/Lampu-Meja-Belajar-LED-Minimalis-i.1122.3344',
    );
    assert.equal(saved.createdBy, ctx.ownerId);
    assert.equal(saved.fieldProvenanceMap?.name, 'user_provided');
    assert.equal(saved.description?.provenance, 'user_provided');
    assert.deepEqual(saved.manualBenefits?.value, [
      'Mengurangi silau saat membaca malam',
      'Hemat daya USB',
    ]);
    assert.equal(saved.targetConsumer?.value, 'Mahasiswa & pekerja WFH');
  });

  // 2. Reject invalid / non-Shopee / credential / non-HTTPS URLs
  await test('2. Rejects invalid, non-Shopee, non-HTTP(S), and credentialed URLs cleanly', () => {
    const ctx = createBaseContext();
    const badUrls = [
      '',
      'https://evil-site.com/shopee-fake-i.1.2',
      'https://tokopedia.com/shop/produk-keren',
      'javascript:alert(1)',
      'https://user:pass@shopee.co.id/Produk-Test-i.123.456',
      'ftp://shopee.co.id/Produk-Test-i.123.456',
    ];

    for (const badUrl of badUrls) {
      const res = saveManualShopeeProduct({
        researchState: ctx.rs,
        workflowState: ctx.wf,
        orgState: ctx.org,
        actorId: ctx.ownerId,
        input: { productUrl: badUrl },
      });
      assert.equal(res.ok, false, `Expected URL "${badUrl}" to be rejected`);
      assert.ok(res.error && res.error.length > 0);
    }
  });

  // 3. Unavailable metadata remains Unknown / never fabricated
  await test('3. Unavailable public metadata remains Unknown and is never fabricated', () => {
    const ctx = createBaseContext();
    const failedInspect: PublicShopeeInspectResponse = {
      ok: true,
      available: false,
      canonicalUrl: 'https://shopee.co.id/product/5566/7788',
      shopId: '5566',
      itemId: '7788',
      publicTitle: null,
      publicDescription: null,
      checkedAt: Date.now(),
      message: 'Tidak tersedia / Belum diverifikasi',
    };

    const res = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/product/5566/7788',
        publicInspectResult: failedInspect,
      },
    });

    assert.equal(res.ok, true);
    const saved = res.researchState.candidates.find((c) => c.id === res.productId)!;
    assert.equal(saved.name, 'Produk Shopee (Unknown)');
    assert.equal(saved.fieldProvenanceMap?.name, 'unknown');
    assert.equal(saved.category, 'Unknown');
    assert.equal(saved.fieldProvenanceMap?.category, 'unknown');
    assert.equal(saved.priceIdr.value, null);
    assert.equal(saved.priceIdr.provenance, 'unknown');
    assert.equal(saved.sellerName.value, null);
    assert.equal(saved.sellerName.provenance, 'unknown');
    assert.equal(saved.description?.value, null);
    assert.equal(saved.description?.provenance, 'unknown');
    assert.equal(saved.manualBenefits?.value, null);
    assert.equal(saved.manualBenefits?.provenance, 'unknown');
    assert.equal(saved.targetConsumer?.value, null);
    assert.equal(saved.targetConsumer?.provenance, 'unknown');
    // Marketplace metrics also remain unknown
    assert.equal(saved.rating.value, null);
    assert.equal(saved.rating.provenance, 'unknown');
    assert.equal(saved.salesVolumeMonthly.value, null);
    assert.equal(saved.salesVolumeMonthly.provenance, 'unknown');
  });

  // 4. Owner updates metadata preserving public_source provenance & resetting Approved if core details change
  await test('4. Owner edits metadata, preserves public_source fields, and resets Approved when core details change', () => {
    const ctx = createBaseContext();
    const pubInspect: PublicShopeeInspectResponse = {
      ok: true,
      available: true,
      canonicalUrl: 'https://shopee.co.id/product/6611/8822',
      shopId: '6611',
      itemId: '8822',
      publicTitle: 'Botol Minum Olahraga Tritan 1L',
      publicDescription: 'Botol minum bebas BPA kapasitas 1 liter dengan penanda waktu.',
      checkedAt: 1700000000000,
      message: 'Metadata publik tersedia',
    };

    const created = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/product/6611/8822',
        publicInspectResult: pubInspect,
      },
    });
    assert.equal(created.ok, true);
    const pid = created.productId!;
    const initCand = created.researchState.candidates.find((c) => c.id === pid)!;
    assert.equal(initCand.fieldProvenanceMap?.name, 'public_source');
    assert.equal(initCand.description?.provenance, 'public_source');

    // Submit & Approve by Owner first
    const sub = submitManualProductForOwnerApproval({
      researchState: created.researchState,
      workflowState: created.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
    });
    assert.equal(sub.ok, true);
    const apr = decideProductApprovalOwnerOnly({
      researchState: sub.researchState,
      workflowState: sub.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
      decision: 'Approved',
      decisionNotes: 'Disetujui Owner.',
    });
    assert.equal(apr.ok, true);

    // Owner now completes category & benefits while keeping public_source description untouched, AND updates name
    const upd = updateManualShopeeProduct({
      researchState: apr.researchState,
      workflowState: apr.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
      patch: {
        name: 'Botol Minum Tritan 1L Time Marker',
        category: 'Olahraga & Outdoor',
        priceIdr: 65000,
        description: 'Botol minum bebas BPA kapasitas 1 liter dengan penanda waktu.',
        benefits: ['Pengingat hidrasi harian', 'Material ringan dibawa'],
        targetConsumer: 'Pekerja kantoran & pelajar',
      },
    });
    assert.equal(upd.ok, true);
    const after = upd.researchState.candidates.find((c) => c.id === pid)!;
    assert.equal(after.name, 'Botol Minum Tritan 1L Time Marker');
    assert.equal(after.fieldProvenanceMap?.name, 'user_provided');
    assert.equal(after.category, 'Olahraga & Outdoor');
    assert.equal(after.fieldProvenanceMap?.category, 'user_provided');
    assert.equal(after.priceIdr.value, 65000);
    assert.equal(after.priceIdr.provenance, 'user_provided');
    // Unmodified public description retains public_source provenance
    assert.equal(after.description?.provenance, 'public_source');
    // Core modification after Approved resets product status to Candidate and supersedes old approval
    assert.equal(after.status, 'Candidate');
    assert.ok(upd.researchState.approvalRecords.some((a) => a.productId === pid && a.status === 'Superseded'));
  });

  // 5. Submit & Owner Approval updates both ResearchState.approvalRecords and WorkflowState.approvals
  await test('5. Manual product submission & Owner approval updates both ResearchState and WorkflowState', () => {
    const ctx = createBaseContext();
    const saved = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/Rak-Buku-Lipat-Portable-i.7711.9922',
        name: 'Rak Buku Lipat Portable',
        category: 'Penyimpanan Rumah',
        priceIdr: 120000,
        benefits: ['Praktis tanpa baut'],
      },
    });
    assert.equal(saved.ok, true);
    const pid = saved.productId!;

    const submitted = submitManualProductForOwnerApproval({
      researchState: saved.researchState,
      workflowState: saved.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
      notes: 'Prioritas produksi minggu ini.',
    });
    assert.equal(submitted.ok, true);
    const pendingCand = submitted.researchState.candidates.find((c) => c.id === pid)!;
    assert.equal(pendingCand.status, 'Awaiting Owner Approval');
    assert.ok(pendingCand.workflowApprovalId);
    assert.ok(
      submitted.workflowState.approvals.some(
        (a) => a.id === pendingCand.workflowApprovalId && a.type === 'product_approval' && a.status === 'Pending',
      ),
    );

    const approved = decideProductApprovalOwnerOnly({
      researchState: submitted.researchState,
      workflowState: submitted.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
      decision: 'Approved',
      decisionNotes: 'Lolos kurasi Owner untuk Content Studio.',
    });
    assert.equal(approved.ok, true);
    const appCand = approved.researchState.candidates.find((c) => c.id === pid)!;
    assert.equal(appCand.status, 'Approved');
    assert.ok(
      approved.researchState.approvalRecords.some(
        (a) => a.productId === pid && a.status === 'Approved' && a.productSource === 'manual' && a.decidedBy === ctx.ownerId,
      ),
    );
    assert.ok(
      approved.workflowState.approvals.some(
        (a) => a.id === appCand.workflowApprovalId && a.status === 'Approved' && a.decidedBy === ctx.ownerId,
      ),
    );
  });

  // 6. Unapproved manual products hard-blocked across all entry points (gate, brief, project, task, AI execution)
  await test('6. Unapproved manual products (Candidate, Pending, Revision, Rejected) are hard-blocked everywhere', async () => {
    const ctx = createBaseContext();
    const saved = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/Diffuser-Aromaterapi-Kayu-i.8811.2233',
        name: 'Diffuser Aromaterapi Kayu',
        category: 'Dekorasi Rumah',
      },
    });
    const pid = saved.productId!;

    // Candidate status blocked
    assert.equal(canProductEnterContentProduction(saved.researchState, saved.workflowState, ctx.org, pid).allowed, false);
    assert.equal(
      createContentBrief({
        projectId: 'p_blk',
        productId: pid,
        actorId: ctx.contentMgrId,
        researchState: saved.researchState,
        workflowState: saved.workflowState,
        orgState: ctx.org,
      }).ok,
      false,
    );
    const blkStart = startContentProjectFromApprovedProduct({
      contentState: ctx.cs,
      researchState: saved.researchState,
      workflowState: saved.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
    });
    assert.equal(blkStart.ok, false);
    assert.ok(blkStart.workflowState.activityLogs.some((l) => l.activityType === 'content_publish_blocked'));

    // Submit -> Awaiting Owner Approval still blocked
    const sub = submitManualProductForOwnerApproval({
      researchState: saved.researchState,
      workflowState: saved.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
    });
    assert.equal(canProductEnterContentProduction(sub.researchState, sub.workflowState, ctx.org, pid).allowed, false);

    // Direct createTask(content_production) with unapproved linkedProductId blocked
    const taskBlk = createTask(sub.workflowState, ctx.org, ctx.ownerId, {
      title: 'Bypass Content Task',
      description: 'Should fail',
      taskType: 'content_production',
      divisionId: 'div_creative',
      assignedTo: ctx.contentMgrId,
      priority: 'Normal',
      expectedOutput: 'Draf',
      linkedProductId: pid,
      linkedProductApprovalId: sub.createdId,
    });
    assert.equal(taskBlk.ok, false);

    // Revision Requested & Rejected blocked
    const rev = decideProductApprovalOwnerOnly({
      researchState: sub.researchState,
      workflowState: sub.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
      decision: 'Revision Requested',
      decisionNotes: 'Lengkapi deskripsi terlebih dahulu.',
    });
    assert.equal(canProductEnterContentProduction(rev.researchState, rev.workflowState, ctx.org, pid).allowed, false);

    const rej = decideProductApprovalOwnerOnly({
      researchState: rev.researchState,
      workflowState: rev.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
      decision: 'Rejected',
      decisionNotes: 'Tidak sesuai kampanye bulan ini.',
    });
    assert.equal(canProductEnterContentProduction(rej.researchState, rej.workflowState, ctx.org, pid).allowed, false);

    // Defense-in-depth: executeWritersParallel blocks even if forced Project+Brief without Approved product_approval
    const forcedProject: ContentProject = {
      id: 'cproj_forced',
      productId: pid,
      productSource: 'manual',
      productName: 'Diffuser Aromaterapi Kayu',
      productCategory: 'Dekorasi Rumah',
      dossierId: null,
      workflowApprovalId: sub.createdId!,
      workflowTaskId: 'task_missing',
      writerTaskIds: {},
      briefId: 'cbrief_forced',
      assignedWriterIds: ['writer_1', 'writer_2', 'writer_3'],
      status: 'Assigned',
      draftIds: [],
      latestSimilarityReportId: null,
      selectedDraftId: null,
      managerReviewNotes: '',
      directorReviewNotes: '',
      ownerDecision: null,
      ownerDecisionBy: null,
      ownerDecisionAt: null,
      ownerDecisionNotes: '',
      readyForManualPublish: false,
      manualPublishMarkedAt: null,
      manualPublishMarkedBy: null,
      createdByActorId: ctx.ownerId,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const forcedBrief: ContentBrief = {
      id: 'cbrief_forced',
      projectId: 'cproj_forced',
      productId: pid,
      productSource: 'manual',
      dossierId: null,
      productName: 'Diffuser Aromaterapi Kayu',
      category: 'Dekorasi Rumah',
      productUrl: 'https://shopee.co.id/Diffuser-Aromaterapi-Kayu-i.8811.2233',
      editorialStandardCode: 'aff_1',
      createdByActorId: ctx.contentMgrId,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      verifiedProductFacts: [],
      unknownProductFields: ['Harga'],
      targetAudience: 'Pekerja kantoran',
      consumerProblems: ['Ruangan kering'],
      keyBenefits: ['Aroma menenangkan'],
      editorialRules: [],
      forbiddenClaims: [],
      verifiedReferences: [],
      managerEditorialNotes: '',
      writerGuidances: [],
    };
    const aiBlock = await executeWritersParallel({
      contentState: { ...ctx.cs, projects: [forcedProject], briefs: [forcedBrief] },
      workflowState: rej.workflowState,
      orgState: ctx.org,
      aiState: ctx.ai,
      actorId: ctx.contentMgrId,
      projectId: 'cproj_forced',
      providerForWriter: () => ctx.provider,
    });
    assert.equal(aiBlock.ok, false);
    assert.ok(aiBlock.workflowState.activityLogs.some((l) => l.activityType === 'content_publish_blocked'));
  });

  // 7. Owner-approved manual product enters Content Brief cleanly with accurate provenance (zero verified_fact fabrication)
  await test('7. Approved manual product enters Content Brief without Phase 3.4 dossier and preserves provenance', () => {
    const ctx = createBaseContext();
    const pubInspect: PublicShopeeInspectResponse = {
      ok: true,
      available: true,
      canonicalUrl: 'https://shopee.co.id/Alas-Potong-Silikon-Lipat-i.9911.4455',
      shopId: '9911',
      itemId: '4455',
      publicTitle: 'Alas Potong Silikon Lipat Dapur',
      publicDescription: 'Talenan silikon food-grade yang dapat dilipat untuk dapur minimalis.',
      checkedAt: Date.now(),
      message: 'Metadata publik tersedia',
    };

    const saved = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/Alas-Potong-Silikon-Lipat-i.9911.4455',
        category: 'Peralatan Dapur',
        benefits: ['Hemat ruang penyimpanan dapur kecil'],
        targetConsumer: 'Penghuni apartemen & kos',
        ownerNotes: 'Tonjolkan kepraktisan untuk dapur sempit.',
        publicInspectResult: pubInspect,
      },
    });
    const pid = saved.productId!;
    const sub = submitManualProductForOwnerApproval({
      researchState: saved.researchState,
      workflowState: saved.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
    });
    const apr = decideProductApprovalOwnerOnly({
      researchState: sub.researchState,
      workflowState: sub.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
      decision: 'Approved',
      decisionNotes: 'Approved untuk produksi.',
    });

    const gate = canProductEnterContentProduction(apr.researchState, apr.workflowState, ctx.org, pid);
    assert.equal(gate.allowed, true);
    assert.equal(gate.productSource, 'manual');

    const briefRes = createContentBrief({
      projectId: 'proj_manual_brief',
      productId: pid,
      actorId: ctx.contentMgrId,
      researchState: apr.researchState,
      workflowState: apr.workflowState,
      orgState: ctx.org,
    });
    assert.equal(briefRes.ok, true);
    const brief = briefRes.brief!;
    assert.equal(brief.productSource, 'manual');
    assert.equal(brief.dossierId, null);

    // Zero verified_fact fabrication for manual products
    assert.equal(
      brief.verifiedProductFacts.some((f) => f.provenance === 'verified_fact'),
      false,
    );
    assert.equal(
      brief.verifiedReferences.some((r) => r.provenance === 'verified_fact'),
      false,
    );

    const nameFact = brief.verifiedProductFacts.find((f) => f.label === 'Nama Produk')!;
    const descFact = brief.verifiedProductFacts.find((f) => f.label === 'Deskripsi Produk')!;
    const benFact = brief.verifiedProductFacts.find((f) => f.label === 'Manfaat Produk')!;
    const priceFact = brief.verifiedProductFacts.find((f) => f.label === 'Harga')!;

    assert.equal(nameFact.provenance, 'public_source');
    assert.equal(descFact.provenance, 'public_source');
    assert.equal(benFact.provenance, 'user_provided');
    assert.equal(priceFact.provenance, 'unknown');
    assert.ok(brief.unknownProductFields.includes('Harga'));
    assert.ok(brief.unknownProductFields.includes('Nama Toko'));
    assert.equal(brief.writerGuidances.length, 3);
  });

  // 8. End-to-end 3-Writer aff_1 production & manual-publish approval on approved manual product
  await test('8. All 3 Writers produce distinct aff_1 Threads drafts from manual product and complete Owner approval cleanly', async () => {
    const ctx = createBaseContext();
    const saved = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/Organizer-Kabel-Meja-Kerja-i.4455.6677',
        name: 'Organizer Kabel Meja Kerja',
        category: 'Aksesoris Meja Kerja',
        sellerName: 'RapiDesk Indonesia',
        priceIdr: 45000,
        description: 'Klip silikon penahan kabel charger agar tidak jatuh ke kolong meja.',
        benefits: ['Meja kerja tetap rapi', 'Kabel lebih awet tidak tertekuk'],
        targetConsumer: 'Pekerja remote dan pelajar',
      },
    });
    const pid = saved.productId!;
    const sub = submitManualProductForOwnerApproval({
      researchState: saved.researchState,
      workflowState: saved.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
    });
    const apr = decideProductApprovalOwnerOnly({
      researchState: sub.researchState,
      workflowState: sub.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
      decision: 'Approved',
      decisionNotes: 'Approved.',
    });

    let cs = ctx.cs;
    let wf = apr.workflowState;

    const pStart = startContentProjectFromApprovedProduct({
      contentState: cs,
      researchState: apr.researchState,
      workflowState: wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
    });
    assert.equal(pStart.ok, true);
    const projectId = pStart.createdId!;
    cs = pStart.contentState;
    wf = pStart.workflowState;
    assert.equal(cs.projects[0].productSource, 'manual');
    assert.equal(cs.projects[0].dossierId, null);

    const briefRes = createProjectBriefByManager({
      contentState: cs,
      researchState: apr.researchState,
      workflowState: wf,
      orgState: ctx.org,
      actorId: ctx.contentMgrId,
      projectId,
    });
    assert.equal(briefRes.ok, true);
    cs = briefRes.contentState;
    wf = briefRes.workflowState;

    const assignRes = assignBriefToThreeWriters({
      contentState: cs,
      workflowState: wf,
      orgState: ctx.org,
      actorId: ctx.contentMgrId,
      projectId,
    });
    assert.equal(assignRes.ok, true);
    cs = assignRes.contentState;
    wf = assignRes.workflowState;

    const capturedPrompts: string[] = [];
    const spyProvider = new MockAiProvider();
    const wrappedProvider = {
      id: spyProvider.id,
      label: spyProvider.label,
      checkConnection: (cfg: Parameters<MockAiProvider['checkConnection']>[0]) =>
        spyProvider.checkConnection(cfg),
      generate: (req: Parameters<MockAiProvider['generate']>[0]) => {
        assert.equal(req.modelId, 'gemini-3.1-flash-lite');
        capturedPrompts.push(req.prompt);
        return spyProvider.generate(req);
      },
    };

    const execRes = await executeWritersParallel({
      contentState: cs,
      workflowState: wf,
      orgState: ctx.org,
      aiState: ctx.ai,
      actorId: ctx.contentMgrId,
      projectId,
      providerForWriter: () => wrappedProvider,
    });
    assert.equal(execRes.ok, true);
    assert.equal(capturedPrompts.length, 3);
    assert.ok(capturedPrompts.every((p) => p.includes('Manual Product')));
    cs = execRes.contentState;
    wf = execRes.workflowState;

    assert.equal(cs.drafts.length, 3);
    const hooks = new Set(cs.drafts.map((d) => d.hookLine));
    assert.equal(hooks.size, 3);

    const brief = cs.briefs[0];
    for (const draft of cs.drafts) {
      assert.equal(draft.productSource, 'manual');
      assert.equal(draft.editorialStandardCode, 'aff_1');
      assert.ok(draft.postCount >= 5 && draft.postCount <= 7);
      const q = reviewContentDraft({
        draft,
        brief,
        reviewerActorId: ctx.contentMgrId,
        orgState: ctx.org,
      });
      assert.equal(q.aff1Compliant, true);
      const mr = reviewDraftByManager({
        contentState: cs,
        workflowState: wf,
        orgState: ctx.org,
        actorId: ctx.contentMgrId,
        projectId,
        draftId: draft.id,
      });
      assert.equal(mr.ok, true);
      cs = mr.contentState;
      wf = mr.workflowState;
    }

    const subDir = submitProjectToCentralDirector({
      contentState: cs,
      workflowState: wf,
      orgState: ctx.org,
      actorId: ctx.contentMgrId,
      projectId,
    });
    assert.equal(subDir.ok, true);

    const dirOwn = directorReviewProjectToOwner({
      contentState: subDir.contentState,
      workflowState: subDir.workflowState,
      orgState: ctx.org,
      actorId: ctx.directorId,
      projectId,
      approveToOwner: true,
      directorNotes: 'Tiga draf dari Manual Product siap diseleksi Owner.',
    });
    assert.equal(dirOwn.ok, true);

    const chosen = dirOwn.contentState.drafts.find((d) => d.writerId === 'writer_3')!;
    const ownDec = decideContentOwnerApproval({
      contentState: dirOwn.contentState,
      workflowState: dirOwn.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      projectId,
      decision: 'Approved',
      selectedDraftId: chosen.id,
      notes: 'Angle Insight Hunter dipilih Owner.',
    });
    assert.equal(ownDec.ok, true);
    assert.equal(ownDec.contentState.projects[0].readyForManualPublish, false);

    const marked = markDraftReadyForManualPublishing({
      contentState: ownDec.contentState,
      workflowState: ownDec.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      projectId,
    });
    assert.equal(marked.ok, true);
    assert.equal(marked.contentState.projects[0].status, 'Ready for Manual Publishing');
    assert.equal(marked.contentState.projects[0].readyForManualPublish, true);
  });

  // 9. Research Product Phase 3.4 pathway stays intact and still enforces dossierId
  await test('9. Existing Phase 3.4 Research Product pipeline remains intact and enforces Research Dossier requirement', async () => {
    const ctx = createBaseContext();
    let rs = ctx.rs;
    let wf = ctx.wf;
    const pid = 'prod_seed_thermos_01';

    const s0 = startResearchSessionChain({
      researchState: rs,
      workflowState: wf,
      orgState: ctx.org,
      actorId: ctx.directorId,
      title: 'Regresi Phase 3.4',
      brief: 'Uji jalur riset',
      attachCandidateIds: [pid],
    });
    assert.equal(s0.ok, true);
    const batch = await runBoundedResearchBatch({
      researchState: s0.researchState,
      workflowState: s0.workflowState,
      aiState: ctx.ai,
      orgState: ctx.org,
      provider: ctx.provider,
      actorId: ctx.researcherId,
      sessionId: s0.createdId!,
      useAi: false,
    });
    const sub = submitResearchToManager({
      researchState: batch.researchState,
      workflowState: batch.workflowState,
      orgState: ctx.org,
      actorId: ctx.researcherId,
      sessionId: s0.createdId!,
    });
    const mgr = managerReviewAndForwardToDirector({
      researchState: sub.researchState,
      workflowState: sub.workflowState,
      orgState: ctx.org,
      actorId: ctx.researchMgrId,
      sessionId: s0.createdId!,
      recommendedProductIds: [pid],
      reviewNotes: 'Rekomendasi riset.',
    });
    const dir = directorSubmitRecommendationsToOwner({
      researchState: mgr.researchState,
      workflowState: mgr.workflowState,
      orgState: ctx.org,
      actorId: ctx.directorId,
      sessionId: s0.createdId!,
      productIds: [pid],
      directorNotes: 'Diteruskan ke Owner.',
    });
    const own = decideProductApprovalOwnerOnly({
      researchState: dir.researchState,
      workflowState: dir.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
      decision: 'Approved',
      decisionNotes: 'Approved.',
    });
    assert.equal(own.ok, true);
    const gate = canProductEnterContentProduction(own.researchState, own.workflowState, ctx.org, pid);
    assert.equal(gate.allowed, true);
    assert.equal(gate.productSource, 'research');

    // Removing dossierId on a research product MUST block entry even if Approved
    const strippedRs = {
      ...own.researchState,
      candidates: own.researchState.candidates.map((c) => (c.id === pid ? { ...c, dossierId: null } : c)),
    };
    assert.equal(canProductEnterContentProduction(strippedRs, own.workflowState, ctx.org, pid).allowed, false);
  });

  // 10. Non-Owner actors cannot add, edit, submit, or approve manual Shopee products
  await test('10. Non-Owner actors (Writer, Content Manager, Central Director) cannot add, update, submit, or approve manual products', () => {
    const ctx = createBaseContext();
    const ownerSaved = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/Pouch-Kabel-Travel-i.3311.5599',
        name: 'Pouch Kabel Travel',
      },
    });
    assert.equal(ownerSaved.ok, true);
    const pid = ownerSaved.productId!;

    for (const nonOwner of [ctx.writerId, ctx.contentMgrId, ctx.directorId]) {
      const addTry = saveManualShopeeProduct({
        researchState: ctx.rs,
        workflowState: ctx.wf,
        orgState: ctx.org,
        actorId: nonOwner,
        input: { productUrl: 'https://shopee.co.id/Produk-Bypass-i.12.34' },
      });
      assert.equal(addTry.ok, false);
      assert.ok(addTry.workflowState.activityLogs.some((l) => l.activityType === 'content_publish_blocked'));

      const updTry = updateManualShopeeProduct({
        researchState: ownerSaved.researchState,
        workflowState: ownerSaved.workflowState,
        orgState: ctx.org,
        actorId: nonOwner,
        productId: pid,
        patch: { name: 'Bypass Edit' },
      });
      assert.equal(updTry.ok, false);

      const subTry = submitManualProductForOwnerApproval({
        researchState: ownerSaved.researchState,
        workflowState: ownerSaved.workflowState,
        orgState: ctx.org,
        actorId: nonOwner,
        productId: pid,
      });
      assert.equal(subTry.ok, false);

      const aprTry = decideProductApprovalOwnerOnly({
        researchState: ownerSaved.researchState,
        workflowState: ownerSaved.workflowState,
        orgState: ctx.org,
        actorId: nonOwner,
        productId: pid,
        decision: 'Approved',
        decisionNotes: 'Bypass approval',
      });
      assert.equal(aprTry.ok, false);
    }
  });

  // 11. Duplicate Shopee URL / canonicalKey detection across both research and manual pathways
  await test('11. Duplicate Shopee URL & canonicalKey detection spans both Research and Manual products', () => {
    const ctx = createBaseContext();
    const seedResearch = ctx.rs.candidates.find((c) => c.id === 'prod_seed_thermos_01')!;

    // Attempt manual input matching existing research product URL/canonicalKey
    const dupResearch = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: seedResearch.productUrl,
        name: 'Duplikat Research',
      },
    });
    assert.equal(dupResearch.ok, false);
    assert.equal(dupResearch.duplicateOfId, seedResearch.id);

    // Save first manual product with -i.shop.item syntax, then block /product/shop/item variant
    const m1 = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/Standing-Desk-Converter-i.2468.1357',
        name: 'Standing Desk Converter',
      },
    });
    assert.equal(m1.ok, true);

    const dupManual = saveManualShopeeProduct({
      researchState: m1.researchState,
      workflowState: m1.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/product/2468/1357',
        name: 'Standing Desk Converter (Duplicate Variant)',
      },
    });
    assert.equal(dupManual.ok, false);
    assert.equal(dupManual.duplicateOfId, m1.productId);
  });

  // 12. Persistence & consistency reconciliation round-trip
  await test('12. Storage reconciliation and sync round-trip preserve Manual Product metadata & legacy Research backfill', () => {
    createMockWindowStorage();
    const ctx = createBaseContext();

    const saved = saveManualShopeeProduct({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/Mousepad-Kulit-Sintetis-i.9090.1010?ref=owner',
        name: 'Mousepad Kulit Sintetis',
        category: 'Aksesoris Komputer',
        description: 'Alas mouse anti-selip permukaan halus.',
        benefits: ['Tahan cipratan air', 'Nyaman untuk pergelangan tangan'],
        targetConsumer: 'Pekerja kantor & desainer',
      },
    });
    const pid = saved.productId!;
    const sub = submitManualProductForOwnerApproval({
      researchState: saved.researchState,
      workflowState: saved.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
    });
    const apr = decideProductApprovalOwnerOnly({
      researchState: sub.researchState,
      workflowState: sub.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
      decision: 'Approved',
      decisionNotes: 'Approved',
    });

    // Simulate legacy candidate lacking productSource/originalUrl -> reconciled as 'research'
    const withLegacy = {
      ...apr.researchState,
      candidates: apr.researchState.candidates.map((c) => {
        if (c.id === 'prod_seed_stand_02') {
          const clone = { ...c };
          delete clone.productSource;
          delete clone.originalUrl;
          return clone;
        }
        return c;
      }),
    };

    const reconciledRs = reconcileResearchConsistency(withLegacy);
    assert.equal(
      reconciledRs.candidates.find((c) => c.id === 'prod_seed_stand_02')?.productSource,
      'research',
    );
    persistResearchState(reconciledRs);
    const reloadedRs = loadResearchSync();
    const reloadedManual = reloadedRs.candidates.find((c) => c.id === pid)!;
    const reloadedLegacy = reloadedRs.candidates.find((c) => c.id === 'prod_seed_stand_02')!;

    assert.equal(reloadedManual.productSource, 'manual');
    assert.equal(
      reloadedManual.originalUrl,
      'https://shopee.co.id/Mousepad-Kulit-Sintetis-i.9090.1010?ref=owner',
    );
    assert.equal(reloadedManual.description?.value, 'Alas mouse anti-selip permukaan halus.');
    assert.equal(reloadedManual.targetConsumer?.value, 'Pekerja kantor & desainer');
    assert.equal(reloadedLegacy.productSource, 'research');
    assert.equal(reloadedLegacy.originalUrl, reloadedLegacy.productUrl);

    const pStart = startContentProjectFromApprovedProduct({
      contentState: ctx.cs,
      researchState: reloadedRs,
      workflowState: apr.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: pid,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: reloadedRs,
      workflowState: pStart.workflowState,
      orgState: ctx.org,
      actorId: ctx.contentMgrId,
      projectId: pStart.createdId!,
    });

    persistContentState(reconcileContentConsistency(briefRes.contentState));
    const reloadedCs = loadContentSync();
    assert.equal(reloadedCs.projects[0].productSource, 'manual');
    assert.equal(reloadedCs.briefs[0].productSource, 'manual');
  });

  // 13. Dual-pathway coexistence & Rp0 enforcement check
  await test('13. Research Product and Manual Product coexist in Content Production with strict Rp0 model enforcement', async () => {
    const ctx = createBaseContext();

    // Path A: Research product approved
    const s0 = startResearchSessionChain({
      researchState: ctx.rs,
      workflowState: ctx.wf,
      orgState: ctx.org,
      actorId: ctx.directorId,
      title: 'Dual Path Check',
      brief: 'Coexistence check',
      attachCandidateIds: ['prod_seed_thermos_01'],
    });
    const batch = await runBoundedResearchBatch({
      researchState: s0.researchState,
      workflowState: s0.workflowState,
      aiState: ctx.ai,
      orgState: ctx.org,
      provider: ctx.provider,
      actorId: ctx.researcherId,
      sessionId: s0.createdId!,
      useAi: false,
    });
    const sub = submitResearchToManager({
      researchState: batch.researchState,
      workflowState: batch.workflowState,
      orgState: ctx.org,
      actorId: ctx.researcherId,
      sessionId: s0.createdId!,
    });
    const mgr = managerReviewAndForwardToDirector({
      researchState: sub.researchState,
      workflowState: sub.workflowState,
      orgState: ctx.org,
      actorId: ctx.researchMgrId,
      sessionId: s0.createdId!,
      recommendedProductIds: ['prod_seed_thermos_01'],
      reviewNotes: 'OK',
    });
    const dir = directorSubmitRecommendationsToOwner({
      researchState: mgr.researchState,
      workflowState: mgr.workflowState,
      orgState: ctx.org,
      actorId: ctx.directorId,
      sessionId: s0.createdId!,
      productIds: ['prod_seed_thermos_01'],
      directorNotes: 'OK',
    });
    const ownResearch = decideProductApprovalOwnerOnly({
      researchState: dir.researchState,
      workflowState: dir.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: 'prod_seed_thermos_01',
      decision: 'Approved',
      decisionNotes: 'OK',
    });

    // Path B: Manual product approved
    const manSave = saveManualShopeeProduct({
      researchState: ownResearch.researchState,
      workflowState: ownResearch.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      input: {
        productUrl: 'https://shopee.co.id/Klip-Penyegel-Snack-Magnet-i.7373.8484',
        name: 'Klip Penyegel Snack Magnet',
        category: 'Perlengkapan Dapur',
      },
    });
    const manSub = submitManualProductForOwnerApproval({
      researchState: manSave.researchState,
      workflowState: manSave.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: manSave.productId!,
    });
    const ownBoth = decideProductApprovalOwnerOnly({
      researchState: manSub.researchState,
      workflowState: manSub.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: manSave.productId!,
      decision: 'Approved',
      decisionNotes: 'OK Manual',
    });

    const pRes = startContentProjectFromApprovedProduct({
      contentState: ctx.cs,
      researchState: ownBoth.researchState,
      workflowState: ownBoth.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: 'prod_seed_thermos_01',
    });
    const pMan = startContentProjectFromApprovedProduct({
      contentState: pRes.contentState,
      researchState: ownBoth.researchState,
      workflowState: pRes.workflowState,
      orgState: ctx.org,
      actorId: ctx.ownerId,
      productId: manSave.productId!,
    });

    assert.equal(pMan.contentState.projects.length, 2);
    assert.ok(pMan.contentState.projects.some((p) => p.productSource === 'research'));
    assert.ok(pMan.contentState.projects.some((p) => p.productSource === 'manual'));
    assert.equal(assertFreeTierModel('gemini-2.5-flash'), 'gemini-3.1-flash-lite');
  });

  console.log(`\nALL MANUAL SHOPEE PRODUCT INTAKE TESTS PASSED (${passed}/${passed})`);
}

void runManualProductIntakeTests().catch((err) => {
  console.error('MANUAL SHOPEE PRODUCT INTAKE TEST FAILURE:', err);
  process.exit(1);
});
