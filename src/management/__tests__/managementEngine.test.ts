import assert from 'node:assert/strict';
import http from 'node:http';
import { createAiBridgeApp } from '../../../server.ts';
import { createDefaultAiState } from '../../ai/data/defaultAiState';
import { MockAiProvider } from '../../ai/providers/mockAiProvider';
import { GeminiFreeTierProvider } from '../../ai/providers/geminiProvider';
import {
  ZERO_COST_MODE,
  validateModelForZeroCost,
  validateProviderForZeroCost,
} from '../../ai/zeroCostConfig';
import { createDefaultContentState } from '../../content/data/defaultContentState';
import { AFF_1_EDITORIAL_RULES } from '../../content/data/writerPersonas';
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
} from '../../content/logic/contentWorkflowBridge';
import { createDefaultOrganizationState } from '../../organization/data/defaultOrganization';
import { reconcileOrganizationHierarchy } from '../../organization/logic/organizationService';
import { createDefaultResearchState } from '../../research/data/defaultResearchState';
import {
  saveManualShopeeProduct,
  submitManualProductForOwnerApproval,
} from '../../research/logic/manualProductIntake';
import {
  decideProductApprovalOwnerOnly,
  startResearchSessionChain,
} from '../../research/logic/researchWorkflowBridge';
import { IDB_STORES, VIRTUAL_OFFICE_DB_VERSION } from '../../storage/virtualOfficeDb';
import { createDefaultWorkflowState } from '../../workflow/data/defaultWorkflow';
import { createTask, requestApproval } from '../../workflow/logic/workflowService';
import { createDefaultManagementState } from '../data/defaultManagementState';
import {
  analyzePerformanceWithAi,
  decideFeedbackRecommendationOwnerOnly,
  extractApprovedFeedbackForScope,
} from '../logic/aiPerformanceFeedbackEngine';
import {
  archiveCampaignRecord,
  createCampaignRecord,
  filterCampaigns,
  resolveCampaignRelations,
  synchronizeCampaignsWithAppState,
  transitionCampaignStatus,
} from '../logic/campaignEngine';
import {
  computeDepartmentPerformance,
  computeDirectorCompanyOverview,
  computeEmployeePerformance,
  generateDirectorReport,
} from '../logic/directorAnalyticsEngine';
import {
  canAccessManagementTab,
  canExecuteOwnerDecision,
  canGenerateDirectorReport,
  canRunAiPerformanceFeedback,
  filterCampaignsByRole,
  validateOrganizationalGovernance,
} from '../logic/managementPermissions';
import {
  attemptAutomatedPublishBlocked,
  recordManualPublication,
} from '../logic/manualPublishingEngine';
import {
  aggregatePerformanceDashboard,
  commitPerformanceCsvImport,
  computeDeterministicMetrics,
  previewPerformanceCsvImport,
  recordManualPerformanceEntry,
} from '../logic/performanceAnalyticsEngine';
import {
  buildUnifiedApprovalQueue,
  decideUnifiedApprovalOwnerOnly,
} from '../logic/unifiedApprovalService';
import { loadManagementSync, persistManagementState } from '../storage/managementStorage';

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

function createBaseFixture() {
  const org = reconcileOrganizationHierarchy(createDefaultOrganizationState());
  const wf = createDefaultWorkflowState();
  const rs = createDefaultResearchState();
  const cs = createDefaultContentState();
  const ai = createDefaultAiState();
  const mgmt = createDefaultManagementState();
  const provider = new MockAiProvider();

  return {
    org,
    wf,
    rs,
    cs,
    ai,
    mgmt,
    provider,
    ownerId: org.owner.id,
    directorId: 'elena',
    researchMgrId: 'arjun',
    contentMgrId: 'sora',
    researcherId: 'rina',
    writer1Id: 'writer_1',
    writer2Id: 'writer_2',
    writer3Id: 'writer_3',
  };
}

async function buildApprovedContentFixture(withOwnerContentApproval = true) {
  const fx = createBaseFixture();

  // 1. Add manual Shopee product & submit for Owner approval
  const saved = saveManualShopeeProduct({
    researchState: fx.rs,
    workflowState: fx.wf,
    orgState: fx.org,
    actorId: fx.ownerId,
    input: {
      productUrl: 'https://shopee.co.id/Botol-Minum-Termal-Stainless-i.1001.2002',
      name: 'Botol Minum Termal Stainless 750ml',
      sellerName: 'Toko Hidrasi Resmi',
      priceIdr: 149000,
      description: 'Menjaga suhu minuman dingin hingga 18 jam dan panas hingga 10 jam.',
      category: 'Perlengkapan Rumah',
      benefits: ['Food grade 304', 'Tutup anti bocor'],
      targetConsumer: 'Pekerja kantor & mahasiswa',
    },
  });
  assert.equal(saved.ok, true);
  assert.ok(saved.productId);
  let rs = saved.researchState;
  let wf = saved.workflowState;

  const submitted = submitManualProductForOwnerApproval({
    researchState: rs,
    workflowState: wf,
    orgState: fx.org,
    actorId: fx.ownerId,
    productId: saved.productId!,
    notes: 'Siap dievaluasi Owner.',
  });
  assert.equal(submitted.ok, true);
  rs = submitted.researchState;
  wf = submitted.workflowState;

  const approvedProd = decideProductApprovalOwnerOnly({
    researchState: rs,
    workflowState: wf,
    orgState: fx.org,
    actorId: fx.ownerId,
    productId: saved.productId!,
    decision: 'Approved',
    decisionNotes: 'Disetujui untuk kampanye Phase 3.6.',
  });
  assert.equal(approvedProd.ok, true);
  rs = approvedProd.researchState;
  wf = approvedProd.workflowState;

  // 2. Start Content Project + Brief + Parallel 3 Writers
  const startedProj = startContentProjectFromApprovedProduct({
    contentState: fx.cs,
    researchState: rs,
    workflowState: wf,
    orgState: fx.org,
    actorId: fx.directorId,
    productId: saved.productId!,
  });
  assert.equal(startedProj.ok, true);
  let cs = startedProj.contentState;
  wf = startedProj.workflowState;
  const projectId = startedProj.createdId!;

  const briefRes = createProjectBriefByManager({
    contentState: cs,
    researchState: rs,
    workflowState: wf,
    orgState: fx.org,
    actorId: fx.contentMgrId,
    projectId,
    targetAudience: 'Pekerja aktif dan mahasiswa Indonesia',
  });
  assert.equal(briefRes.ok, true);
  cs = briefRes.contentState;
  wf = briefRes.workflowState;

  const assignRes = assignBriefToThreeWriters({
    contentState: cs,
    workflowState: wf,
    orgState: fx.org,
    actorId: fx.contentMgrId,
    projectId,
  });
  assert.equal(assignRes.ok, true);
  cs = assignRes.contentState;
  wf = assignRes.workflowState;

  const parallelRes = await executeWritersParallel({
    contentState: cs,
    workflowState: wf,
    orgState: fx.org,
    aiState: fx.ai,
    actorId: fx.contentMgrId,
    projectId,
    providerForWriter: () => fx.provider,
  });
  assert.equal(parallelRes.ok, true);
  cs = parallelRes.contentState;
  wf = parallelRes.workflowState;
  const ai = parallelRes.aiState ?? fx.ai;

  // 3. Manager QA review on each draft
  const projDrafts = cs.drafts.filter((d) => d.projectId === projectId);
  for (const draft of projDrafts) {
    const revRes = reviewDraftByManager({
      contentState: cs,
      workflowState: wf,
      orgState: fx.org,
      actorId: fx.contentMgrId,
      projectId,
      draftId: draft.id,
      manualDecisionOverride: 'Pass',
      manualNotes: 'Lolos QA aff_1.',
    });
    assert.equal(revRes.ok, true);
    cs = revRes.contentState;
    wf = revRes.workflowState;
  }

  const toDir = submitProjectToCentralDirector({
    contentState: cs,
    workflowState: wf,
    orgState: fx.org,
    actorId: fx.contentMgrId,
    projectId,
    managerReviewNotes: '3 draf siap ditinjau Eteng Wowi.',
  });
  assert.equal(toDir.ok, true);
  cs = toDir.contentState;
  wf = toDir.workflowState;

  const toOwner = directorReviewProjectToOwner({
    contentState: cs,
    workflowState: wf,
    orgState: fx.org,
    actorId: fx.directorId,
    projectId,
    approveToOwner: true,
    directorNotes: 'Diteruskan ke Owner untuk keputusan akhir.',
  });
  assert.equal(toOwner.ok, true);
  cs = toOwner.contentState;
  wf = toOwner.workflowState;

  const chosenDraftId = projDrafts[0].id;
  if (withOwnerContentApproval) {
    const ownerDec = decideContentOwnerApproval({
      contentState: cs,
      workflowState: wf,
      orgState: fx.org,
      actorId: fx.ownerId,
      projectId,
      decision: 'Approved',
      selectedDraftId: chosenDraftId,
      notes: 'Pilih draf Nadya untuk manual publishing.',
    });
    assert.equal(ownerDec.ok, true);
    cs = ownerDec.contentState;
    wf = ownerDec.workflowState;

    const readyManual = markDraftReadyForManualPublishing({
      contentState: cs,
      workflowState: wf,
      orgState: fx.org,
      actorId: fx.contentMgrId,
      projectId,
    });
    assert.equal(readyManual.ok, true);
    cs = readyManual.contentState;
    wf = readyManual.workflowState;
  }

  return {
    ...fx,
    rs,
    wf,
    cs,
    ai,
    productId: saved.productId!,
    projectId,
    chosenDraftId,
  };
}

async function runManagementTests(): Promise<void> {
  createMockWindowStorage();
  let passed = 0;
  const test = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  // Test 1
  await test('1. Campaign creation & full entity linking (product, dossier, approval, brief, drafts, QA, pub, perf, feedback)', async () => {
    const fx = await buildApprovedContentFixture(true);
    let mgmt = synchronizeCampaignsWithAppState({
      managementState: fx.mgmt,
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
    });
    assert.ok(mgmt.campaigns.length >= 1);
    const cmp = mgmt.campaigns.find((c) => c.productId === fx.productId)!;
    assert.ok(cmp);
    assert.equal(cmp.productId, fx.productId);
    assert.equal(cmp.status, 'Ready for Manual Publishing');
    assert.ok(cmp.relatedProductApprovalIds.length >= 1);
    assert.ok(cmp.relatedContentProjectIds.includes(fx.projectId));
    assert.ok(cmp.writerIds.includes(fx.writer1Id));

    const rel = resolveCampaignRelations({
      campaign: cmp,
      managementState: mgmt,
      researchState: fx.rs,
      contentState: fx.cs,
      workflowState: fx.wf,
    });
    assert.equal(rel.candidate?.id, fx.productId);
    assert.equal(rel.contentProjects.length, 1);
    assert.equal(rel.briefs.length, 1);
    assert.equal(rel.drafts.length, 3);
    assert.equal(rel.qualityReviews.length, 3);
    assert.ok(rel.tasks.length >= 1);

    // Manual creation respects duplicate active product guard
    const dupRes = createCampaignRecord({
      managementState: mgmt,
      orgState: fx.org,
      workflowState: fx.wf,
      actorId: fx.directorId,
      name: 'Duplicate Campaign',
      productId: fx.productId,
      productName: 'Botol',
      productCategory: 'Perlengkapan Rumah',
    });
    assert.equal(dupRes.ok, false);
  });

  // Test 2
  await test('2. Campaign status synchronization across full lifecycle (Research -> Ready -> Published -> Performance Monitoring -> Completed)', async () => {
    const fx = await buildApprovedContentFixture(false);
    let mgmt = synchronizeCampaignsWithAppState({
      managementState: fx.mgmt,
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
    });
    let cmp = mgmt.campaigns.find((c) => c.productId === fx.productId)!;
    assert.ok(cmp);
    assert.equal(cmp.status, 'Awaiting Owner Approval');

    // Approve content
    const ownerDec = decideContentOwnerApproval({
      contentState: fx.cs,
      workflowState: fx.wf,
      orgState: fx.org,
      actorId: fx.ownerId,
      projectId: fx.projectId,
      decision: 'Approved',
      selectedDraftId: fx.chosenDraftId,
      notes: 'OK.',
    });
    const cs = ownerDec.contentState;
    let wf = ownerDec.workflowState;
    mgmt = synchronizeCampaignsWithAppState({
      managementState: mgmt,
      orgState: fx.org,
      workflowState: wf,
      researchState: fx.rs,
      contentState: cs,
    });
    cmp = mgmt.campaigns.find((c) => c.productId === fx.productId)!;
    assert.equal(cmp.status, 'Ready for Manual Publishing');

    // Record manual publication
    const pubRes = recordManualPublication({
      managementState: mgmt,
      contentState: cs,
      workflowState: wf,
      orgState: fx.org,
      actorId: fx.contentMgrId,
      input: {
        contentProjectId: fx.projectId,
        platform: 'Threads',
        publishedUrl: 'https://threads.net/@demo/post/1',
        status: 'Published',
        publishedAt: '2026-12-01',
      },
    });
    assert.equal(pubRes.ok, true);
    mgmt = pubRes.managementState;
    wf = pubRes.workflowState;
    cmp = mgmt.campaigns.find((c) => c.productId === fx.productId)!;
    assert.equal(cmp.status, 'Published');

    // Add performance record -> sync moves to Performance Monitoring
    const perfRes = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.contentMgrId,
      existingRecords: mgmt.performanceRecords,
      input: {
        campaignId: cmp.campaignId,
        productId: fx.productId,
        contentId: fx.chosenDraftId,
        writerId: fx.writer1Id,
        platform: 'Threads',
        publishedUrl: 'https://threads.net/@demo/post/1',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-02',
        views: 1500,
        clicks: 75,
        orders: 4,
        commission: 48000,
      },
    });
    assert.equal(perfRes.ok, true);
    mgmt = synchronizeCampaignsWithAppState({
      managementState: { ...mgmt, performanceRecords: perfRes.records },
      orgState: fx.org,
      workflowState: wf,
      researchState: fx.rs,
      contentState: cs,
    });
    cmp = mgmt.campaigns.find((c) => c.productId === fx.productId)!;
    assert.equal(cmp.status, 'Performance Monitoring');

    // Complete campaign explicitly
    const compRes = transitionCampaignStatus({
      managementState: mgmt,
      orgState: fx.org,
      workflowState: wf,
      actorId: fx.directorId,
      campaignId: cmp.campaignId,
      nextStatus: 'Completed',
      reason: 'Siklus kampanye selesai.',
    });
    assert.equal(compRes.ok, true);
    const compCmp = compRes.managementState.campaigns.find((c) => c.productId === fx.productId)!;
    assert.equal(compCmp.status, 'Completed');
    assert.ok(compCmp.completedAt !== null);
  });

  // Test 3
  await test('3. Campaign Archive filters cleanly by status, product, writer, performance tier, date, and search text', async () => {
    const fx = createBaseFixture();
    const c1 = createCampaignRecord({
      managementState: fx.mgmt,
      orgState: fx.org,
      workflowState: fx.wf,
      actorId: fx.directorId,
      name: 'Kampanye Blender Portable',
      productId: 'prod_blender',
      productName: 'Blender Mini USB',
      productCategory: 'Dapur',
      initialStatus: 'Completed',
    });
    let mgmt = c1.managementState;
    const c2 = createCampaignRecord({
      managementState: mgmt,
      orgState: fx.org,
      workflowState: c1.workflowState,
      actorId: fx.directorId,
      name: 'Kampanye Lampu Belajar',
      productId: 'prod_lampu',
      productName: 'Lampu Meja LED',
      productCategory: 'Elektronik',
      initialStatus: 'Paused',
    });
    mgmt = c2.managementState;
    mgmt = {
      ...mgmt,
      campaigns: mgmt.campaigns.map((c) =>
        c.productId === 'prod_blender'
          ? { ...c, writerIds: ['writer_1'], isArchived: true, archivedAt: Date.now() }
          : { ...c, writerIds: ['writer_2'] },
      ),
    };

    assert.equal(filterCampaigns(mgmt.campaigns, { search: 'Blender' }).length, 1);
    assert.equal(filterCampaigns(mgmt.campaigns, { writerId: 'writer_1' }).length, 1);
    assert.equal(filterCampaigns(mgmt.campaigns, { status: 'Paused' }).length, 1);
    assert.equal(filterCampaigns(mgmt.campaigns, { archiveMode: 'archived_only' }).length, 1);
    assert.equal(filterCampaigns(mgmt.campaigns, { archiveMode: 'active_only' }).length, 1);
  });

  // Test 4
  await test('4. Archiving a campaign preserves 100% of related records and status history without deletion', async () => {
    const fx = await buildApprovedContentFixture(true);
    const mgmt = synchronizeCampaignsWithAppState({
      managementState: fx.mgmt,
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
    });
    const targetId = mgmt.campaigns.find((c) => c.productId === fx.productId)!.campaignId;
    const archived = archiveCampaignRecord({
      managementState: mgmt,
      orgState: fx.org,
      workflowState: fx.wf,
      actorId: fx.directorId,
      campaignId: targetId,
      reason: 'Arsip Q4',
    });
    assert.equal(archived.ok, true);
    const camp = archived.managementState.campaigns.find((c) => c.campaignId === targetId)!;
    assert.equal(camp.isArchived, true);
    assert.ok(camp.relatedContentProjectIds.length >= 1);
    assert.ok(camp.relatedProductApprovalIds.length >= 1);
    assert.ok(camp.statusHistory.length >= 1);
    const rel = resolveCampaignRelations({
      campaign: camp,
      managementState: archived.managementState,
      researchState: fx.rs,
      contentState: fx.cs,
      workflowState: fx.wf,
    });
    assert.equal(rel.drafts.length, 3);
    assert.equal(rel.qualityReviews.length, 3);
  });

  // Test 5
  await test('5. Unified Approval Center aggregates Research Product, Content Owner, and general Workflow approvals', async () => {
    const fx = await buildApprovedContentFixture(false);
    // Add one general workflow approval
    const taskRes = createTask(fx.wf, fx.org, fx.ownerId, {
      title: 'Tinjau Anggaran Riset',
      description: 'Dokumen anggaran operasional',
      taskType: 'research_brief',
      divisionId: 'div_research',
      assignedTo: fx.researchMgrId,
      priority: 'Normal',
      expectedOutput: 'Laporan anggaran',
    });
    const reqApp = requestApproval(taskRes.state, fx.org, fx.directorId, {
      taskId: taskRes.createdId!,
      type: 'owner_special_approval',
      summary: 'Minta persetujuan Owner untuk kebijakan riset.',
    });
    const queue = buildUnifiedApprovalQueue({
      orgState: fx.org,
      workflowState: reqApp.state,
      researchState: fx.rs,
      contentState: fx.cs,
    });
    assert.ok(queue.some((i) => i.sourceKind === 'product_approval'));
    assert.ok(queue.some((i) => i.sourceKind === 'content_approval' && i.status === 'Pending'));
    assert.ok(queue.some((i) => i.sourceKind === 'workflow_approval' && i.status === 'Pending'));
  });

  // Test 6
  await test('6. Unified Approval Center strictly blocks Director, Managers, and Writers from deciding Owner approvals', async () => {
    const fx = await buildApprovedContentFixture(false);
    const queue = buildUnifiedApprovalQueue({
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
    });
    const pendingContent = queue.find((i) => i.sourceKind === 'content_approval' && i.status === 'Pending')!;
    assert.ok(pendingContent);

    for (const nonOwner of [fx.directorId, fx.contentMgrId, fx.researchMgrId, fx.writer1Id, 'ai_bot']) {
      const blocked = decideUnifiedApprovalOwnerOnly({
        item: pendingContent,
        decision: 'Approved',
        notes: 'Unauthorized try',
        selectedDraftId: fx.chosenDraftId,
        actorId: nonOwner,
        orgState: fx.org,
        workflowState: fx.wf,
        researchState: fx.rs,
        contentState: fx.cs,
      });
      assert.equal(blocked.ok, false, `Expected ${nonOwner} to be blocked`);
    }

    const allowed = decideUnifiedApprovalOwnerOnly({
      item: pendingContent,
      decision: 'Approved',
      notes: 'Disetujui Owner via Unified Approval Center.',
      selectedDraftId: fx.chosenDraftId,
      actorId: fx.ownerId,
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
    });
    assert.equal(allowed.ok, true);
    assert.equal(allowed.contentState.projects[0].ownerDecision, 'Approved');
  });

  // Test 7
  await test('7. Manual Publishing Tracker records Ready -> Scheduled -> Published transitions cleanly with URL & platform', async () => {
    const fx = await buildApprovedContentFixture(true);
    let mgmt = synchronizeCampaignsWithAppState({
      managementState: fx.mgmt,
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
    });

    const sched = recordManualPublication({
      managementState: mgmt,
      contentState: fx.cs,
      workflowState: fx.wf,
      orgState: fx.org,
      actorId: fx.contentMgrId,
      input: {
        contentProjectId: fx.projectId,
        platform: 'Threads',
        publishedUrl: '',
        scheduledAt: '2026-12-05T10:00',
        status: 'Scheduled Manually',
      },
    });
    assert.equal(sched.ok, true);
    assert.equal(sched.publication?.status, 'Scheduled Manually');
    assert.equal(sched.publication?.autoPublishAttempted, false);

    // Requires URL when Published
    const missingUrl = recordManualPublication({
      managementState: sched.managementState,
      contentState: fx.cs,
      workflowState: sched.workflowState,
      orgState: fx.org,
      actorId: fx.contentMgrId,
      input: {
        contentProjectId: fx.projectId,
        platform: 'Threads',
        publishedUrl: '',
        status: 'Published',
      },
    });
    assert.equal(missingUrl.ok, false);

    const published = recordManualPublication({
      managementState: sched.managementState,
      contentState: fx.cs,
      workflowState: sched.workflowState,
      orgState: fx.org,
      actorId: fx.contentMgrId,
      input: {
        contentProjectId: fx.projectId,
        platform: 'Threads',
        publishedUrl: 'https://threads.net/@demo/post/999',
        status: 'Published',
        publishedAt: '2026-12-05',
      },
    });
    assert.equal(published.ok, true);
    assert.equal(published.publication?.status, 'Published');
    assert.equal(published.publication?.autoPublishAttempted, false);
    assert.equal(
      published.managementState.campaigns.find((c) => c.productId === fx.productId)?.status,
      'Published',
    );
  });

  // Test 8
  await test('8. Manual Publishing Tracker strictly rejects recording publication for content without Owner Approval', async () => {
    const fx = await buildApprovedContentFixture(false);
    const res = recordManualPublication({
      managementState: fx.mgmt,
      contentState: fx.cs,
      workflowState: fx.wf,
      orgState: fx.org,
      actorId: fx.contentMgrId,
      input: {
        contentProjectId: fx.projectId,
        platform: 'Threads',
        publishedUrl: 'https://threads.net/@demo/post/unapproved',
        status: 'Published',
      },
    });
    assert.equal(res.ok, false);
    assert.match(res.error ?? '', /belum memiliki Owner Content Approval/i);
    assert.equal(res.workflowState.activityLogs[0].activityType, 'content_publish_blocked');
  });

  // Test 9
  await test('9. Automated publishing is permanently blocked and logged as rejected', () => {
    const fx = createBaseFixture();
    const blocked = attemptAutomatedPublishBlocked({
      workflowState: fx.wf,
      orgState: fx.org,
      actorId: fx.contentMgrId,
      projectName: 'Botol Termal',
    });
    assert.equal(blocked.ok, false);
    assert.match(blocked.error, /Auto-publishing diblokir/i);
    assert.equal(blocked.workflowState.activityLogs[0].activityType, 'content_publish_blocked');
  });

  // Test 10
  await test('10. Manual Performance Data Entry validates non-negative metrics, required IDs, and prevents duplicates', () => {
    const fx = createBaseFixture();
    const neg = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.contentMgrId,
      existingRecords: [],
      input: {
        campaignId: 'cmp_1',
        productId: 'prod_1',
        contentId: 'cnt_1',
        writerId: 'writer_1',
        platform: 'Threads',
        publishedUrl: 'https://threads.net/1',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-02',
        views: -10,
        clicks: 5,
        orders: 1,
        commission: 10000,
      },
    });
    assert.equal(neg.ok, false);

    const okRes = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.contentMgrId,
      existingRecords: [],
      input: {
        campaignId: 'cmp_1',
        productId: 'prod_1',
        contentId: 'cnt_1',
        writerId: 'writer_1',
        platform: 'Threads',
        publishedUrl: 'https://threads.net/1',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-02',
        views: 1000,
        clicks: 50,
        orders: 5,
        commission: 100000,
      },
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.records.length, 1);

    // Duplicate rejected
    const dupRes = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.contentMgrId,
      existingRecords: okRes.records,
      input: {
        campaignId: 'cmp_1',
        productId: 'prod_1',
        contentId: 'cnt_1',
        writerId: 'writer_1',
        platform: 'Threads',
        publishedUrl: 'https://threads.net/1',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-02',
        views: 1000,
        clicks: 50,
        orders: 5,
        commission: 100000,
      },
    });
    assert.equal(dupRes.ok, false);
  });

  // Test 11
  await test('11. Performance CSV Import parses official CSV headers, maps columns cleanly, and previews before commit', () => {
    const fx = createBaseFixture();
    const csv = [
      'Campaign ID,Product ID,Content ID,Writer ID,Platform,URL,Report Date,Views,Clicks,Orders,Commission,Revenue',
      'cmp_1,prod_1,cnt_a,writer_1,Threads,https://threads.net/a,2026-12-01,2000,100,5,75000,500000',
      'cmp_1,prod_1,cnt_b,writer_2,Instagram,https://instagram.com/p/b,2026-12-01,1000,25,1,20000,',
    ].join('\n');

    const preview = previewPerformanceCsvImport({
      csvText: csv,
      existingRecords: [],
      campaigns: [],
      actorId: fx.ownerId,
    });
    assert.equal(preview.validRows.length, 2);
    assert.equal(preview.duplicateRows.length, 0);
    assert.equal(preview.invalidRows.length, 0);
    assert.equal(preview.validRows[0].dataSource, 'Shopee Affiliate Official Report');
    assert.equal(preview.validRows[1].revenue, null);
  });

  // Test 12
  await test('12. Performance CSV duplicate handling skips duplicates cleanly without overwriting existing records', () => {
    const fx = createBaseFixture();
    const existing = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.ownerId,
      existingRecords: [],
      input: {
        campaignId: 'cmp_1',
        productId: 'prod_1',
        contentId: 'cnt_a',
        writerId: 'writer_1',
        platform: 'Threads',
        publishedUrl: 'https://threads.net/a',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-01',
        views: 999,
        clicks: 50,
        orders: 2,
        commission: 30000,
      },
    }).records;

    const csv = [
      'Campaign ID,Product ID,Content ID,Writer ID,Platform,URL,Report Date,Views,Clicks,Orders,Commission',
      'cmp_1,prod_1,cnt_a,writer_1,Threads,https://threads.net/a,2026-12-01,5000,200,10,99000',
      'cmp_1,prod_1,cnt_c,writer_3,Threads,https://threads.net/c,2026-12-02,1000,40,2,24000',
    ].join('\n');

    const commitRes = commitPerformanceCsvImport({
      orgState: fx.org,
      actorId: fx.ownerId,
      fileName: 'dup_test.csv',
      csvText: csv,
      existingRecords: existing,
      existingImports: [],
      campaigns: [],
    });
    assert.equal(commitRes.ok, true);
    assert.equal(commitRes.importRecord?.importedRows, 1);
    assert.equal(commitRes.importRecord?.duplicateRows, 1);
    // Original record views = 999 MUST remain untouched
    const original = commitRes.records.find((r) => r.contentId === 'cnt_a');
    assert.equal(original?.views, 999);
    assert.equal(original?.commission, 30000);
  });

  // Test 13
  await test('13. Performance CSV invalid row rejection preserves valid existing DB records and logs row errors', () => {
    const fx = createBaseFixture();
    const existing = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.ownerId,
      existingRecords: [],
      input: {
        campaignId: 'cmp_1',
        productId: 'prod_1',
        contentId: 'cnt_keep',
        writerId: 'writer_1',
        platform: 'Threads',
        publishedUrl: 'https://threads.net/keep',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-01',
        views: 500,
        clicks: 20,
        orders: 1,
        commission: 15000,
      },
    }).records;

    const csv = [
      'Campaign ID,Product ID,Content ID,Writer ID,Platform,URL,Report Date,Views,Clicks,Orders,Commission',
      'cmp_1,prod_1,cnt_bad1,writer_1,Threads,https://threads.net/bad1,invalid-date,100,10,1,5000',
      'cmp_1,prod_1,cnt_bad2,writer_1,Threads,https://threads.net/bad2,2026-12-02,-50,10,1,5000',
    ].join('\n');

    const commitRes = commitPerformanceCsvImport({
      orgState: fx.org,
      actorId: fx.ownerId,
      fileName: 'all_invalid.csv',
      csvText: csv,
      existingRecords: existing,
      existingImports: [],
      campaigns: [],
    });
    assert.equal(commitRes.ok, false);
    assert.equal(commitRes.importRecord?.invalidRows, 2);
    assert.equal(commitRes.records.length, 1);
    assert.equal(commitRes.records[0].contentId, 'cnt_keep');
  });

  // Test 14
  await test('14. Deterministic CTR formula: (clicks / views) * 100', () => {
    const m = computeDeterministicMetrics({ views: 4000, clicks: 150, orders: 6, commission: 90000 });
    assert.equal(m.ctrPercent, 3.75);
    assert.equal(m.ctrLabel, '3.75%');
  });

  // Test 15
  await test('15. Deterministic Conversion Rate formula: (orders / clicks) * 100', () => {
    const m = computeDeterministicMetrics({ views: 4000, clicks: 200, orders: 7, commission: 140000 });
    assert.equal(m.conversionRatePercent, 3.5);
    assert.equal(m.conversionRateLabel, '3.50%');
  });

  // Test 16
  await test('16. Deterministic EPC formula: commission / clicks', () => {
    const m = computeDeterministicMetrics({ views: 4000, clicks: 80, orders: 4, commission: 100000 });
    assert.equal(m.epcIdr, 1250);
  });

  // Test 17
  await test('17. Zero-denominator & missing fields yield null / N/A, never Infinity/NaN, and keep revenue distinct from commission', () => {
    const zeroViews = computeDeterministicMetrics({ views: 0, clicks: 0, orders: 0, commission: 0 });
    assert.equal(zeroViews.ctrPercent, null);
    assert.equal(zeroViews.ctrLabel, 'N/A');
    assert.equal(zeroViews.conversionRatePercent, null);
    assert.equal(zeroViews.conversionRateLabel, 'N/A');
    assert.equal(zeroViews.epcIdr, null);
    assert.equal(zeroViews.epcLabel, 'N/A');

    const fx = createBaseFixture();
    const rec = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.ownerId,
      existingRecords: [],
      input: {
        campaignId: 'cmp_sep',
        productId: 'prod_sep',
        contentId: 'cnt_sep',
        writerId: 'writer_1',
        platform: 'Threads',
        publishedUrl: 'https://threads.net/sep',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-02',
        views: 1000,
        clicks: 50,
        orders: 2,
        commission: 40000,
        revenue: null,
      },
    });
    assert.equal(rec.ok, true);
    assert.equal(rec.record?.revenue, null);
    const dash = aggregatePerformanceDashboard({
      records: rec.records,
      campaigns: [],
      orgState: fx.org,
    });
    assert.equal(dash.summary.totalCommissionIdr, 40000);
    assert.equal(dash.summary.totalRevenueIdr, null);
  });

  // Test 18
  await test('18. Multi-dimensional performance aggregations (product, campaign, writer, platform, date) & period comparisons', () => {
    const fx = createBaseFixture();
    let records = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.ownerId,
      existingRecords: [],
      input: {
        campaignId: 'cmp_A',
        productId: 'prod_A',
        contentId: 'cnt_1',
        writerId: 'writer_1',
        platform: 'Threads',
        publishedUrl: 'https://threads.net/1',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-02',
        views: 2000,
        clicks: 100,
        orders: 5,
        commission: 100000,
        revenue: 1000000,
      },
    }).records;
    records = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.ownerId,
      existingRecords: records,
      input: {
        campaignId: 'cmp_B',
        productId: 'prod_B',
        contentId: 'cnt_2',
        writerId: 'writer_2',
        platform: 'Instagram',
        publishedUrl: 'https://instagram.com/2',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-01',
        views: 1000,
        clicks: 20,
        orders: 1,
        commission: 20000,
        revenue: 250000,
      },
    }).records;

    const dash = aggregatePerformanceDashboard({
      records,
      campaigns: [],
      orgState: fx.org,
      referenceDateIso: '2026-12-02',
    });
    assert.equal(dash.summary.totalCommissionIdr, 120000);
    assert.equal(dash.summary.totalRevenueIdr, 1250000);
    assert.equal(dash.summary.completenessPercent, 100);
    assert.equal(dash.byProduct.length, 2);
    assert.equal(dash.byCampaign.length, 2);
    assert.equal(dash.byWriter[0].key, 'writer_1');
    assert.equal(dash.byPlatform.length, 2);
    assert.equal(dash.byDate.length, 2);
    assert.equal(dash.comparisons.todayVsYesterday.currentCommissionIdr, 100000);
    assert.equal(dash.comparisons.todayVsYesterday.previousCommissionIdr, 20000);
  });

  // Test 19
  await test('19. Director Dashboard Company Overview, Department Performance & Employee Quality-vs-Quantity distinction', async () => {
    const fx = await buildApprovedContentFixture(true);
    const mgmt = synchronizeCampaignsWithAppState({
      managementState: fx.mgmt,
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
    });
    const overview = computeDirectorCompanyOverview(mgmt);
    assert.equal(overview.totalCampaigns, mgmt.campaigns.length);
    assert.equal(overview.readyToPublish, 1);

    const depts = computeDepartmentPerformance({
      orgState: fx.org,
      workflowState: fx.wf,
      contentState: fx.cs,
    });
    const creative = depts.find((d) => d.divisionId === 'div_creative')!;
    assert.equal(creative.qaPassedDrafts, 3);
    assert.equal(creative.totalReviewedDrafts, 3);
    assert.equal(creative.qaPassRatePercent, 100);

    const employees = computeEmployeePerformance({
      orgState: fx.org,
      workflowState: fx.wf,
      contentState: fx.cs,
      managementState: mgmt,
    });
    const nadya = employees.find((e) => e.employeeId === 'writer_1')!;
    assert.ok(nadya.qualityScoreAvg !== null);
    assert.match(nadya.qualityLabel, /QA/i);
  });

  // Test 20
  await test('20. Director Reports (Daily/Weekly/Monthly) use actual DB records and reject non-Director/non-Owner actors', async () => {
    const fx = await buildApprovedContentFixture(true);
    const mgmt = synchronizeCampaignsWithAppState({
      managementState: fx.mgmt,
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
    });

    const blockedWriter = generateDirectorReport({
      orgState: fx.org,
      workflowState: fx.wf,
      contentState: fx.cs,
      managementState: mgmt,
      actorId: fx.writer1Id,
      periodType: 'Daily',
    });
    assert.equal(blockedWriter.ok, false);

    const blockedMgr = generateDirectorReport({
      orgState: fx.org,
      workflowState: fx.wf,
      contentState: fx.cs,
      managementState: mgmt,
      actorId: fx.contentMgrId,
      periodType: 'Weekly',
    });
    assert.equal(blockedMgr.ok, false);

    for (const periodType of ['Daily', 'Weekly', 'Monthly'] as const) {
      const okRep = generateDirectorReport({
        orgState: fx.org,
        workflowState: fx.wf,
        contentState: fx.cs,
        managementState: mgmt,
        actorId: fx.directorId,
        periodType,
      });
      assert.equal(okRep.ok, true);
      assert.equal(okRep.report?.isGroundedInActualDb, true);
      assert.equal(okRep.report?.companyOverview.totalCampaigns, mgmt.campaigns.length);
    }
  });

  // Test 21
  await test('21. AI Performance Analysis executes via MockAiProvider & GeminiFreeTierProviderBridge separating facts vs hypotheses', async () => {
    const fx = await buildApprovedContentFixture(true);
    let mgmt = synchronizeCampaignsWithAppState({
      managementState: fx.mgmt,
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
    });
    const cmpId = mgmt.campaigns[0].campaignId;
    let records = mgmt.performanceRecords;
    for (let i = 1; i <= 5; i += 1) {
      records = recordManualPerformanceEntry({
        orgState: fx.org,
        actorId: fx.ownerId,
        existingRecords: records,
        input: {
          campaignId: cmpId,
          productId: fx.productId,
          contentId: fx.chosenDraftId,
          writerId: i % 2 === 0 ? fx.writer2Id : fx.writer1Id,
          platform: 'Threads',
          publishedUrl: `https://threads.net/p/${i}`,
          publicationDate: '2026-12-01',
          measurementDate: `2026-12-0${i}`,
          views: 1000 * i,
          clicks: 50 * i,
          orders: i,
          commission: 25000 * i,
        },
      }).records;
    }
    mgmt = { ...mgmt, performanceRecords: records };

    // A) Offline MockAiProvider
    const mockRes = await analyzePerformanceWithAi({
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
      managementState: mgmt,
      aiState: { ...fx.ai, config: { ...fx.ai.config, providerKind: 'mock_local' } },
      provider: fx.provider,
      actorId: fx.directorId,
    });
    assert.equal(mockRes.ok, true);
    assert.equal(mockRes.createdFeedbacks.length, 5);
    assert.equal(mockRes.createdFeedbacks[0].isMockSimulated, true);
    assert.match(mockRes.createdFeedbacks[0].aiAnalysis, /MOCK \/ SIMULATED/i);
    assert.equal(mockRes.createdFeedbacks[0].confidenceLevel, 'Medium');
    assert.ok(mockRes.createdFeedbacks[0].facts.length >= 2);
    assert.ok(mockRes.createdFeedbacks[0].hypotheses.length >= 1);

    // B) Online GeminiFreeTierProvider via local Express AI Bridge
    const bridge = createAiBridgeApp({
      apiKeyProvider: () => 'test-key-not-exposed',
      geminiClientFactory: () => ({
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              executiveSummary: 'Performa stabil berbasis data aktual.',
              facts: ['Sampel 5 catatan dengan total klik 750.'],
              hypotheses: ['Variasi hook edukasi dapat diuji pada draf berikut.'],
              researchRecommendation: 'Pertahankan kategori Perlengkapan Rumah.',
              contentStudioRecommendation: 'Lanjutkan format edukasi aff_1 tanpa hard selling.',
              writer1Tip: 'Uji hook fenomena hidrasi.',
              writer2Tip: 'Pertajam cerita aktivitas harian.',
              writer3Tip: 'Tambahkan perbandingan efisiensi daya tahan suhu.',
            }),
            usageMetadata: {
              promptTokenCount: 120,
              candidatesTokenCount: 90,
              totalTokenCount: 210,
            },
          }),
        },
      }),
    });
    const server = http.createServer(bridge.app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    try {
      const geminiProvider = new GeminiFreeTierProvider(`http://127.0.0.1:${port}`);
      const gemRes = await analyzePerformanceWithAi({
        orgState: fx.org,
        workflowState: fx.wf,
        researchState: fx.rs,
        contentState: fx.cs,
        managementState: mgmt,
        aiState: { ...fx.ai, config: { ...fx.ai.config, providerKind: 'gemini_free' } },
        provider: geminiProvider,
        actorId: fx.directorId,
      });
      assert.equal(gemRes.ok, true);
      assert.equal(gemRes.createdFeedbacks[0].analysisMode, 'gemini_free');
      assert.equal(gemRes.createdFeedbacks[0].isMockSimulated, false);
      assert.equal(gemRes.createdFeedbacks[0].supportingMetrics.totalCommissionIdr, 375000);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  // Test 22
  await test('22. AI Performance Analysis emits explicit Low confidence & insufficient sample warning for 0 and <5 records', async () => {
    const fx = createBaseFixture();
    // 0 records
    const zeroRes = await analyzePerformanceWithAi({
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
      managementState: fx.mgmt,
      aiState: fx.ai,
      provider: fx.provider,
      actorId: fx.directorId,
    });
    assert.equal(zeroRes.ok, true);
    assert.equal(zeroRes.createdFeedbacks[0].confidenceLevel, 'Low');
    assert.equal(zeroRes.createdFeedbacks[0].sampleSize, 0);
    assert.ok(zeroRes.createdFeedbacks[0].insufficientDataWarning);

    // 2 records (<5)
    const twoRecs = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.ownerId,
      existingRecords: [],
      input: {
        campaignId: 'cmp_small',
        productId: 'prod_small',
        contentId: 'cnt_small',
        writerId: 'writer_1',
        platform: 'Threads',
        publishedUrl: 'https://threads.net/s1',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-02',
        views: 300,
        clicks: 12,
        orders: 0,
        commission: 0,
      },
    }).records;

    const smallRes = await analyzePerformanceWithAi({
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
      managementState: { ...fx.mgmt, performanceRecords: twoRecs },
      aiState: { ...fx.ai, config: { ...fx.ai.config, providerKind: 'mock_local' } },
      provider: fx.provider,
      actorId: fx.directorId,
    });
    assert.equal(smallRes.ok, true);
    assert.equal(smallRes.createdFeedbacks[0].confidenceLevel, 'Low');
    assert.match(smallRes.createdFeedbacks[0].insufficientDataWarning ?? '', /Sampel Kecil/i);
  });

  // Test 23
  await test('23. AI Feedback targets both Research Division (Arjun/Rina) and Content Studio (Sora/Nadya/Bima/Tari)', async () => {
    const fx = await buildApprovedContentFixture(true);
    const rec = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.ownerId,
      existingRecords: [],
      input: {
        campaignId: 'cmp_fb',
        productId: fx.productId,
        contentId: fx.chosenDraftId,
        writerId: fx.writer1Id,
        platform: 'Threads',
        publishedUrl: 'https://threads.net/fb',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-02',
        views: 1500,
        clicks: 60,
        orders: 2,
        commission: 42000,
      },
    }).records;

    const res = await analyzePerformanceWithAi({
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
      managementState: { ...fx.mgmt, performanceRecords: rec },
      aiState: { ...fx.ai, config: { ...fx.ai.config, providerKind: 'mock_local' } },
      provider: fx.provider,
      actorId: fx.directorId,
    });
    const scopes = res.createdFeedbacks.map((f) => f.targetScope);
    assert.ok(scopes.includes('research_division'));
    assert.ok(scopes.includes('content_studio'));
    assert.ok(scopes.includes('writer_1'));
    assert.ok(scopes.includes('writer_2'));
    assert.ok(scopes.includes('writer_3'));
    assert.ok(res.createdFeedbacks.every((f) => f.ownerDecision === 'Pending'));
  });

  // Test 24
  await test('24. Strict Owner-only AI Feedback decision gate (Approved / Rejected / Further Analysis Requested)', async () => {
    const fx = await buildApprovedContentFixture(true);
    const rec = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.ownerId,
      existingRecords: [],
      input: {
        campaignId: 'cmp_gate',
        productId: fx.productId,
        contentId: fx.chosenDraftId,
        writerId: fx.writer1Id,
        platform: 'Threads',
        publishedUrl: 'https://threads.net/g',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-02',
        views: 1000,
        clicks: 50,
        orders: 3,
        commission: 60000,
      },
    }).records;

    const analyzed = await analyzePerformanceWithAi({
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
      managementState: { ...fx.mgmt, performanceRecords: rec },
      aiState: { ...fx.ai, config: { ...fx.ai.config, providerKind: 'mock_local' } },
      provider: fx.provider,
      actorId: fx.directorId,
    });

    const fbId = analyzed.createdFeedbacks[0].id;
    for (const nonOwner of [fx.directorId, fx.contentMgrId, fx.researchMgrId, fx.writer1Id]) {
      const blocked = decideFeedbackRecommendationOwnerOnly({
        orgState: fx.org,
        managementState: analyzed.managementState,
        workflowState: analyzed.workflowState,
        actorId: nonOwner,
        feedbackId: fbId,
        decision: 'Approved',
        notes: 'Unauthorized',
      });
      assert.equal(blocked.ok, false);
    }

    const ownerApprove = decideFeedbackRecommendationOwnerOnly({
      orgState: fx.org,
      managementState: analyzed.managementState,
      workflowState: analyzed.workflowState,
      actorId: fx.ownerId,
      feedbackId: fbId,
      decision: 'Approved',
      notes: 'Disetujui untuk iterasi berikutnya.',
    });
    assert.equal(ownerApprove.ok, true);
    assert.equal(ownerApprove.managementState.feedbackRecords[0].ownerDecision, 'Approved');

    const secondFbId = analyzed.createdFeedbacks[1].id;
    const ownerFurther = decideFeedbackRecommendationOwnerOnly({
      orgState: fx.org,
      managementState: ownerApprove.managementState,
      workflowState: ownerApprove.workflowState,
      actorId: fx.ownerId,
      feedbackId: secondFbId,
      decision: 'Further Analysis Requested',
      notes: 'Butuh data 14 hari.',
    });
    assert.equal(ownerFurther.ok, true);
    assert.equal(
      ownerFurther.managementState.feedbackRecords.find((f) => f.id === secondFbId)?.ownerDecision,
      'Further Analysis Requested',
    );
  });

  // Test 25
  await test('25. Approved AI Feedback selectively injects into new ContentBrief & ResearchSession while excluding Pending/Rejected', async () => {
    const fx = await buildApprovedContentFixture(true);
    const rec = recordManualPerformanceEntry({
      orgState: fx.org,
      actorId: fx.ownerId,
      existingRecords: [],
      input: {
        campaignId: 'cmp_inj',
        productId: fx.productId,
        contentId: fx.chosenDraftId,
        writerId: fx.writer1Id,
        platform: 'Threads',
        publishedUrl: 'https://threads.net/inj',
        publicationDate: '2026-12-01',
        measurementDate: '2026-12-02',
        views: 1000,
        clicks: 40,
        orders: 2,
        commission: 40000,
      },
    }).records;

    const analyzed = await analyzePerformanceWithAi({
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
      managementState: { ...fx.mgmt, performanceRecords: rec },
      aiState: { ...fx.ai, config: { ...fx.ai.config, providerKind: 'mock_local' } },
      provider: fx.provider,
      actorId: fx.directorId,
    });

    const researchFb = analyzed.createdFeedbacks.find((f) => f.targetScope === 'research_division')!;
    const contentFb = analyzed.createdFeedbacks.find((f) => f.targetScope === 'content_studio')!;
    const writer1Fb = analyzed.createdFeedbacks.find((f) => f.targetScope === 'writer_1')!;

    // Approve research + content_studio, Reject writer_1
    let mgmt = decideFeedbackRecommendationOwnerOnly({
      orgState: fx.org,
      managementState: analyzed.managementState,
      workflowState: analyzed.workflowState,
      actorId: fx.ownerId,
      feedbackId: researchFb.id,
      decision: 'Approved',
      notes: 'Pakai untuk riset berikutnya.',
    }).managementState;
    mgmt = decideFeedbackRecommendationOwnerOnly({
      orgState: fx.org,
      managementState: mgmt,
      workflowState: analyzed.workflowState,
      actorId: fx.ownerId,
      feedbackId: contentFb.id,
      decision: 'Approved',
      notes: 'Pakai untuk brief konten.',
    }).managementState;
    mgmt = decideFeedbackRecommendationOwnerOnly({
      orgState: fx.org,
      managementState: mgmt,
      workflowState: analyzed.workflowState,
      actorId: fx.ownerId,
      feedbackId: writer1Fb.id,
      decision: 'Rejected',
      notes: 'Tidak diterapkan.',
    }).managementState;

    const resContext = extractApprovedFeedbackForScope(mgmt.feedbackRecords, 'research');
    const cntContext = extractApprovedFeedbackForScope(mgmt.feedbackRecords, 'content');
    assert.equal(resContext.length, 1);
    assert.equal(cntContext.length, 1);
    assert.equal(cntContext[0].id, contentFb.id);

    const newSession = startResearchSessionChain({
      researchState: fx.rs,
      workflowState: fx.wf,
      orgState: fx.org,
      actorId: fx.ownerId,
      title: 'Sesi Riset Iterasi 2',
      brief: 'Cari produk hidrasi',
      approvedFeedback: resContext,
    });
    assert.equal(newSession.ok, true);
    assert.deepEqual(newSession.researchState.sessions[0].appliedFeedbackIds, [researchFb.id]);

    const newProj = startContentProjectFromApprovedProduct({
      contentState: fx.cs,
      researchState: fx.rs,
      workflowState: fx.wf,
      orgState: fx.org,
      actorId: fx.directorId,
      productId: fx.productId,
    });
    const newBrief = createProjectBriefByManager({
      contentState: newProj.contentState,
      researchState: fx.rs,
      workflowState: newProj.workflowState,
      orgState: fx.org,
      actorId: fx.contentMgrId,
      projectId: newProj.createdId!,
      approvedFeedback: cntContext,
    });
    assert.equal(newBrief.ok, true);
    const createdBrief = newBrief.contentState.briefs.find((b) => b.projectId === newProj.createdId!);
    assert.deepEqual(createdBrief?.appliedFeedbackIds, [contentFb.id]);
    assert.equal(createdBrief?.approvedFeedbackContext?.length, 1);
  });

  // Test 26
  await test('26. Immutability guard: AI Feedback approval NEVER modifies employee workInstructions, ScoringWeights, or aff_1 rules', async () => {
    const fx = await buildApprovedContentFixture(true);
    const initialInstructions = fx.org.employees.map((e) => ({ id: e.id, instr: e.workInstructions }));
    const initialScoring = JSON.stringify(fx.rs.scoringConfigs);
    const initialAff1 = JSON.stringify(AFF_1_EDITORIAL_RULES);

    const analyzed = await analyzePerformanceWithAi({
      orgState: fx.org,
      workflowState: fx.wf,
      researchState: fx.rs,
      contentState: fx.cs,
      managementState: fx.mgmt,
      aiState: fx.ai,
      provider: fx.provider,
      actorId: fx.directorId,
    });
    const decided = decideFeedbackRecommendationOwnerOnly({
      orgState: fx.org,
      managementState: analyzed.managementState,
      workflowState: analyzed.workflowState,
      actorId: fx.ownerId,
      feedbackId: analyzed.createdFeedbacks[0].id,
      decision: 'Approved',
      notes: 'Approved safely.',
    });
    assert.equal(decided.ok, true);
    assert.deepEqual(
      fx.org.employees.map((e) => ({ id: e.id, instr: e.workInstructions })),
      initialInstructions,
    );
    assert.equal(JSON.stringify(fx.rs.scoringConfigs), initialScoring);
    assert.equal(JSON.stringify(AFF_1_EDITORIAL_RULES), initialAff1);
  });

  // Test 27
  await test('27. Strict Role-Based Access Control & Organizational Governance invariants (1 Central Director, 0 Division Directors)', () => {
    const fx = createBaseFixture();
    const gov = validateOrganizationalGovernance(fx.org);
    assert.equal(gov.valid, true);
    assert.equal(gov.centralDirectorId, 'elena');
    assert.equal(gov.violations.length, 0);

    // Detect Division Director violation
    const badOrg = {
      ...fx.org,
      employees: [
        ...fx.org.employees,
        {
          ...fx.org.employees[0],
          id: 'bad_div_dir',
          name: 'Bad Director',
          title: 'Division Director of Research',
        },
      ],
    };
    const badGov = validateOrganizationalGovernance(badOrg);
    assert.equal(badGov.valid, false);

    // Tab visibility & RBAC checks
    assert.equal(canAccessManagementTab(fx.org, fx.ownerId, 'unified_approvals').allowed, true);
    assert.equal(canAccessManagementTab(fx.org, fx.directorId, 'director_dashboard').allowed, true);
    assert.equal(canAccessManagementTab(fx.org, fx.contentMgrId, 'director_dashboard').allowed, false);
    assert.equal(canAccessManagementTab(fx.org, fx.writer1Id, 'ai_feedback_center').allowed, false);
    assert.equal(canGenerateDirectorReport(fx.org, fx.writer1Id).allowed, false);
    assert.equal(canRunAiPerformanceFeedback(fx.org, fx.researcherId).allowed, false);
    assert.equal(canExecuteOwnerDecision(fx.org, fx.directorId).allowed, false);

    const sampleCampaigns = [
      {
        ...createCampaignRecord({
          managementState: fx.mgmt,
          orgState: fx.org,
          workflowState: fx.wf,
          actorId: fx.directorId,
          name: 'C1',
          productId: 'p1',
          productName: 'P1',
          productCategory: 'Cat',
        }).campaign!,
        writerIds: ['writer_1'],
      },
      {
        ...createCampaignRecord({
          managementState: fx.mgmt,
          orgState: fx.org,
          workflowState: fx.wf,
          actorId: fx.directorId,
          name: 'C2',
          productId: 'p2',
          productName: 'P2',
          productCategory: 'Cat',
        }).campaign!,
        writerIds: ['writer_2'],
      },
    ];
    assert.equal(filterCampaignsByRole(fx.org, fx.writer1Id, sampleCampaigns).length, 1);
    assert.equal(filterCampaignsByRole(fx.org, fx.directorId, sampleCampaigns).length, 2);
  });

  // Test 28
  await test('28. IndexedDB v6 migration integrity (preserves v1-v5 stores) + local persistence + Zero-Cost Rp0 enforcement', () => {
    assert.equal(VIRTUAL_OFFICE_DB_VERSION, 6);
    // All v1-v5 stores preserved
    assert.ok(IDB_STORES.ORGANIZATION);
    assert.ok(IDB_STORES.TASKS);
    assert.ok(IDB_STORES.PRODUCT_CANDIDATES);
    assert.ok(IDB_STORES.CONTENT_PROJECTS);
    // All Phase 3.6 v6 stores defined
    assert.equal(IDB_STORES.CAMPAIGNS, 'campaign_store');
    assert.equal(IDB_STORES.CAMPAIGN_PUBLICATIONS, 'campaign_publications_store');
    assert.equal(IDB_STORES.PERFORMANCE_RECORDS, 'performance_records_store');
    assert.equal(IDB_STORES.PERFORMANCE_IMPORTS, 'performance_imports_store');
    assert.equal(IDB_STORES.PERFORMANCE_FEEDBACK, 'performance_feedback_store');
    assert.equal(IDB_STORES.DIRECTOR_REPORTS, 'director_reports_store');

    // Sync localStorage roundtrip
    const fx = createBaseFixture();
    const persisted = persistManagementState({
      ...fx.mgmt,
      directorReports: [],
    });
    assert.ok(persisted.lastSavedAt > 0);
    const loaded = loadManagementSync();
    assert.equal(loaded.schemaVersion, 1);

    // Zero-cost Rp0 Bridge guards
    assert.equal(ZERO_COST_MODE, true);
    assert.equal(validateModelForZeroCost('gemini-3.1-flash-lite').ok, true);
    assert.equal(validateProviderForZeroCost('openai').ok, false);
    assert.equal(validateProviderForZeroCost('anthropic').ok, false);
    assert.equal(validateProviderForZeroCost('groq').ok, false);
  });

  console.log(`\nALL ${passed}/28 PHASE 3.6 MANAGEMENT & PERFORMANCE FEEDBACK ENGINE TESTS PASSED.`);
}

void runManagementTests().catch((err) => {
  console.error('Management Engine test failure:', err);
  process.exit(1);
});
