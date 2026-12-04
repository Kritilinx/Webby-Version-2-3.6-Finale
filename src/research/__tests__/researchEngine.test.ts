import assert from 'node:assert/strict';
import { createDefaultAiState } from '../../ai/data/defaultAiState';
import { updateAiConfiguration } from '../../ai/logic/quotaManager';
import { assertFreeTierModel } from '../../ai/providers/aiProvider';
import { MockAiProvider } from '../../ai/providers/mockAiProvider';
import { createDefaultOrganizationState } from '../../organization/data/defaultOrganization';
import { reconcileOrganizationHierarchy } from '../../organization/logic/organizationService';
import { createDefaultWorkflowState } from '../../workflow/data/defaultWorkflow';
import { createTask } from '../../workflow/logic/workflowService';
import { createDefaultResearchState } from '../data/defaultResearchState';
import { buildDeterministicDossier } from '../logic/productAnalysisEngine';
import {
  importShopeeAffiliateCsv,
  parseShopeeUrl,
  registerProductCandidate,
} from '../logic/productDiscovery';
import {
  getActiveScoringConfig,
  scoreProductCandidate,
  validateScoringWeights,
} from '../logic/productScoring';
import {
  canProductEnterContentProduction,
  createContentProductionForApprovedProduct,
  decideProductApprovalOwnerOnly,
  directorSubmitRecommendationsToOwner,
  managerReviewAndForwardToDirector,
  runBoundedResearchBatch,
  startResearchSessionChain,
  stopOrResumeResearchSession,
  submitResearchToManager,
  updateScoringConfigWithRescore,
} from '../logic/researchWorkflowBridge';
import { loadResearchSync, persistResearchState } from '../storage/researchStorage';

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

async function runPhase34Tests(): Promise<void> {
  let passed = 0;
  const test = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  const org = reconcileOrganizationHierarchy(createDefaultOrganizationState());
  const ownerId = org.owner.id;
  const directorId = 'elena';
  const researchMgrId = 'arjun';
  const researcherId = 'rina';
  const engMgrId = 'liam';
  const creativeMgrId = 'sora';

  // 1. Organization integrity & Product Researcher migration check
  await test('1. Organization hierarchy preserves single Central Director + migrates Product Researcher Rina cleanly', () => {
    const directors = org.employees.filter((e) => e.roleTier === 'central_director');
    assert.equal(directors.length, 1);
    assert.equal(directors[0].id, directorId);

    const rina = org.employees.find((e) => e.id === researcherId);
    assert.ok(rina);
    assert.equal(rina.title, 'Product Researcher');
    assert.equal(rina.divisionId, 'div_research');
    assert.equal(rina.supervisorId, researchMgrId);

    // Simulate legacy v1 org snapshot without rina -> reconcileOrganizationHierarchy adds rina safely
    const legacyV1 = {
      ...createDefaultOrganizationState(),
      schemaVersion: 1,
      employees: createDefaultOrganizationState().employees.filter((e) => e.id !== 'rina'),
    };
    const migrated = reconcileOrganizationHierarchy(legacyV1);
    assert.ok(migrated.schemaVersion >= 2);
    assert.ok(migrated.employees.some((e) => e.id === 'rina'));
  });

  // 2. Rp0 AI model audit enforcement
  await test('2. Rp0 AI audit strictly enforces gemini-3.1-flash-lite and blocks paid/unverified models', () => {
    const ai = createDefaultAiState();
    assert.equal(ai.config.modelId, 'gemini-3.1-flash-lite');
    assert.equal(assertFreeTierModel('gemini-3.1-flash-lite'), 'gemini-3.1-flash-lite');
    assert.equal(assertFreeTierModel('gemini-4-hydrogen'), 'gemini-3.1-flash-lite');
    assert.equal(assertFreeTierModel('gemini-2.5-pro'), 'gemini-3.1-flash-lite');
  });

  // 3. Shopee URL parsing & validation + SSRF/domain checks
  await test('3. Shopee URL parser accepts official Shopee URLs and rejects invalid/non-Shopee domains', () => {
    const valid = parseShopeeUrl(
      'https://shopee.co.id/Lampu-Meja-Belajar-LED-Minimalis-i.55667788.1122334455?sp_atk=xyz',
    );
    assert.equal(valid.valid, true);
    assert.equal(valid.shopId, '55667788');
    assert.equal(valid.itemId, '1122334455');
    assert.equal(valid.canonicalKey, 'shopee:55667788:1122334455');
    assert.equal(valid.slugTitle, 'Lampu Meja Belajar LED Minimalis');

    const badDomain = parseShopeeUrl('https://evil-localhost.test/product-i.1.2');
    assert.equal(badDomain.valid, false);

    const empty = parseShopeeUrl('   ');
    assert.equal(empty.valid, false);
  });

  // 4. Candidate creation + deduplication + source persistence
  await test('4. Discovery engine records candidates, persists sources/timestamps, and prevents duplicates', () => {
    const rs = createDefaultResearchState();
    const cfg = getActiveScoringConfig(rs.scoringConfigs);

    const add1 = registerProductCandidate(rs.candidates, rs.sources, cfg, {
      sessionId: rs.sessions[0].id,
      inputMethod: 'shopee_url',
      productUrl: 'https://shopee.co.id/Rak-Buku-Kayu-Meja-i.99887766.44556677',
      category: 'Perlengkapan Rumah & Dapur',
      priceIdr: 125000,
      commissionRatePercent: 9,
      salesVolumeMonthly: 1800,
      rating: 4.9,
      reviewCount: 640,
      createdBy: researcherId,
    });
    assert.equal(add1.ok, true);
    assert.ok(add1.addedCandidate);
    assert.ok(add1.addedSource);
    assert.ok(add1.addedSource.retrievedAt > 0);
    assert.equal(add1.addedSource.provenance, 'user_provided');

    // Duplicate same shopId/itemId with query params or different slug MUST be blocked
    const dupAttempt = registerProductCandidate(add1.candidates, add1.sources, cfg, {
      sessionId: rs.sessions[0].id,
      inputMethod: 'shopee_url',
      productUrl: 'https://shopee.co.id/product/99887766/44556677',
      createdBy: ownerId,
    });
    assert.equal(dupAttempt.ok, false);
    assert.equal(dupAttempt.duplicateOfId, add1.addedCandidate.id);
    assert.match(dupAttempt.error ?? '', /Duplikasi terdeteksi/i);
  });

  // 5. Shopee Affiliate CSV import & dedup
  await test('5. CSV import parses Shopee Affiliate Dashboard columns, preserves provenance, and skips duplicates', () => {
    const rs = createDefaultResearchState();
    const cfg = getActiveScoringConfig(rs.scoringConfigs);
    const csv = [
      'Nama Produk,Link Produk,Kategori,Harga,Penjualan/Bulan,Komisi %,Rating,Ulasan,Toko',
      'Dispenser Sabun Otomatis,https://shopee.co.id/Dispenser-Sabun-Otomatis-i.331122.990011,Rumah Tangga,145000,2400,10,4.85,950,CleanHome ID',
      'Botol Minum Duplikat,https://shopee.co.id/Botol-Minum-Tumbler-Stainless-Vacuum-500ml-i.12345678.901234567,Dapur,89000,1400,8.5,4.9,820,HomeLiving Official Store',
      'Organizer Kabel Meja,https://shopee.co.id/Organizer-Kabel-Meja-i.331122.990022,Aksesoris Meja,35000,900,7,4.8,310,DeskNeat',
    ].join('\n');

    const res = importShopeeAffiliateCsv(csv, rs.candidates, rs.sources, cfg, {
      createdBy: ownerId,
      sessionId: rs.sessions[0].id,
    });
    assert.equal(res.importedCount, 2);
    assert.equal(res.skippedDuplicateCount, 1);
    const imported = res.candidates.find((c) => c.itemId === '990011')!;
    assert.equal(imported.commissionRatePercent.value, 10);
    assert.equal(imported.commissionRatePercent.provenance, 'user_provided');
    assert.equal(imported.trendSignalScore.provenance, 'unknown');
  });

  // 6. Anti-fabrication & missing data score penalty
  await test('6. Missing metrics remain Unknown/Tidak tersedia and incomplete products cannot achieve perfect score', () => {
    const rs = createDefaultResearchState();
    const cfg = getActiveScoringConfig(rs.scoringConfigs);
    const urlOnly = rs.candidates.find((c) => c.id === 'prod_seed_stand_02')!;
    assert.equal(urlOnly.priceIdr.value, null);
    assert.equal(urlOnly.priceIdr.provenance, 'unknown');
    assert.equal(urlOnly.commissionRatePercent.value, null);
    assert.equal(urlOnly.rating.value, null);
    assert.ok(urlOnly.scoreResult.totalScore < 20);
    assert.ok(urlOnly.scoreResult.dataCompleteness < 40);
    assert.equal(urlOnly.scoreResult.confidenceLevel, 'Low');

    const scoredCompleteCheck = scoreProductCandidate(urlOnly, cfg);
    assert.equal(scoredCompleteCheck.breakdown.find((b) => b.key === 'commissionPotential')?.rawScore, 0);
    assert.equal(scoredCompleteCheck.breakdown.find((b) => b.key === 'demandSignal')?.rawScore, 0);
  });

  // 7. Scoring weights validation + Owner-only update + immutable config version history
  await test('7. Scoring weights validate sum=100%, reject non-Owner edits, and preserve version history', () => {
    const rs = createDefaultResearchState();
    const wf = createDefaultWorkflowState();

    const badSum = validateScoringWeights({
      trendGrowth: 50,
      commissionPotential: 50,
      demandSignal: 20,
      competition: 10,
      ratingReviews: 10,
      contentPotential: 10,
    });
    assert.equal(badSum.valid, false);

    // Researcher & Manager & Director blocked from editing weights
    const empAttempt = updateScoringConfigWithRescore({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: researcherId,
      weights: { trendGrowth: 20, commissionPotential: 25, demandSignal: 20, competition: 15, ratingReviews: 10, contentPotential: 10 },
      note: 'Unauthorized edit',
    });
    assert.equal(empAttempt.ok, false);
    assert.match(empAttempt.error ?? '', /Hanya Owner/i);

    // Owner edit succeeds & appends new version
    const ownerUpd = updateScoringConfigWithRescore({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: ownerId,
      weights: { trendGrowth: 15, commissionPotential: 30, demandSignal: 20, competition: 15, ratingReviews: 10, contentPotential: 10 },
      note: 'Prioritaskan komisi affiliate',
    });
    assert.equal(ownerUpd.ok, true);
    assert.equal(ownerUpd.researchState.scoringConfigs.length, 2);
    assert.equal(ownerUpd.researchState.scoringConfigs[0].version, 2);
    assert.ok(ownerUpd.workflowState.activityLogs.some((l) => l.activityType === 'product_scoring_updated'));
  });

  // 8. Full 22-section Research Dossier & strict AI Inference separation
  await test('8. Deterministic & AI-assisted dossiers populate all sections with explicit AI Inference provenance', () => {
    const rs = createDefaultResearchState();
    const cfg = getActiveScoringConfig(rs.scoringConfigs);
    const cand = rs.candidates[0];
    const det = buildDeterministicDossier(cand, rs.sources, cfg);
    const d = det.dossier;

    assert.ok(d.id);
    assert.ok(d.productName);
    assert.ok(d.commissionAnalysis.assessment);
    assert.ok(d.demandSignals.demandSummary);
    assert.ok(d.ratingAndReviewsSummary.sentimentNote);
    assert.ok(d.sellerQualitySummary.qualityNote);
    assert.ok(d.competitorComparison.length >= 1);
    assert.ok(d.consumerProblemsSolved.length >= 1);
    assert.ok(d.keyBenefits.length >= 1);
    assert.equal(d.contentAngles.provenance, 'ai_inference');
    assert.ok(d.recommendedFormats.length >= 1);
    assert.ok(d.contentHooks.length >= 1);
    assert.ok(d.pros.length >= 1);
    assert.ok(d.cons.length >= 1);
    assert.ok(d.risks.length >= 1);
    assert.ok(d.conclusionAndRecommendation.length > 0);
    assert.ok(d.dataSources.length >= 1);
    assert.ok(d.aiInferenceNotes.length >= 2);
  });

  // 9. Bounded workflow chain (Owner -> Director -> Manager -> Researcher), shortfall honesty, stop/resume & quota guard
  await test('9. Full workflow chain, honest target shortfall reporting, stop/resume, and quota-safe batch halting work properly', async () => {
    let rs = createDefaultResearchState();
    let wf = createDefaultWorkflowState();
    let ai = updateAiConfiguration(createDefaultAiState(), {
      providerKind: 'mock_local',
      maxRequestsPerDay: 1,
    });
    const provider = new MockAiProvider();

    // Cross-division manager blocked from starting research session
    const crossStart = startResearchSessionChain({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: engMgrId,
      title: 'Unauthorized Cross Division Research',
      brief: 'Should fail',
    });
    assert.equal(crossStart.ok, false);

    // Director starts session cleanly -> delegates to Research Manager -> Product Researcher
    const started = startResearchSessionChain({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: directorId,
      title: 'Riset Produk Ergonomi Kerja',
      brief: 'Evaluasi 3 kandidat meja kerja harian.',
      attachCandidateIds: rs.candidates.map((c) => c.id),
    });
    assert.equal(started.ok, true);
    rs = started.researchState;
    wf = started.workflowState;
    const sessionId = started.createdId!;
    const createdSession = rs.sessions.find((s) => s.id === sessionId)!;
    assert.equal(createdSession.assignedResearcherId, researcherId);
    assert.match(createdSession.shortfallExplanation, /2\/20/);

    // Stop & resume guard
    const stopped = stopOrResumeResearchSession({
      researchState: rs,
      workflowState: wf,
      sessionId,
      action: 'stop',
      reason: 'Verifikasi manual',
    });
    assert.equal(stopped.ok, true);
    const blockedWhileStopped = await runBoundedResearchBatch({
      researchState: stopped.researchState,
      workflowState: stopped.workflowState,
      aiState: ai,
      orgState: org,
      provider,
      actorId: researcherId,
      sessionId,
      useAi: false,
    });
    assert.equal(blockedWhileStopped.ok, false);

    const resumed = stopOrResumeResearchSession({
      researchState: stopped.researchState,
      workflowState: stopped.workflowState,
      sessionId,
      action: 'resume',
    });
    rs = resumed.researchState;

    // Cross-division actor blocked from running Research batch
    const crossRun = await runBoundedResearchBatch({
      researchState: rs,
      workflowState: wf,
      aiState: ai,
      orgState: org,
      provider,
      actorId: engMgrId,
      sessionId,
      useAi: false,
    });
    assert.equal(crossRun.ok, false);
    assert.match(crossRun.error ?? '', /Isolasi divisi/i);

    // AI batch with maxRequestsPerDay=1 stops cleanly after 1st item on quota exhaustion without losing first dossier!
    const aiBatch = await runBoundedResearchBatch({
      researchState: rs,
      workflowState: wf,
      aiState: ai,
      orgState: org,
      provider,
      actorId: researcherId,
      sessionId,
      useAi: true,
    });
    assert.equal(aiBatch.ok, false);
    assert.equal(aiBatch.researchState.sessions.find((s) => s.id === sessionId)?.status, 'Quota Paused');
    assert.equal(aiBatch.researchState.dossiers.length, 1);

    // Deterministic batch completes remaining candidates at Rp0 without using AI quota
    const detBatch = await runBoundedResearchBatch({
      researchState: stopOrResumeResearchSession({
        researchState: aiBatch.researchState,
        workflowState: aiBatch.workflowState,
        sessionId,
        action: 'resume',
      }).researchState,
      workflowState: aiBatch.workflowState,
      aiState: aiBatch.aiState!,
      orgState: org,
      provider,
      actorId: researcherId,
      sessionId,
      useAi: false,
    });
    assert.equal(detBatch.ok, true);
    assert.equal(detBatch.researchState.dossiers.length, 2);
  });

  // 10. Anti-self-approval, Manager -> Director -> Owner approval gate & MANDATORY CONTENT PRODUCTION LOCK
  await test('10. Anti-self-approval, Owner-only Product Approval, and strict Content Production Lock enforcement', async () => {
    let rs = createDefaultResearchState();
    let wf = createDefaultWorkflowState();
    const provider = new MockAiProvider();
    const ai = createDefaultAiState();

    const started = startResearchSessionChain({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: ownerId,
      title: 'Batch Validasi Gate Konten',
      brief: 'Pastikan produk belum disetujui Owner tidak pernah masuk Creative.',
      attachCandidateIds: rs.candidates.map((c) => c.id),
    });
    rs = started.researchState;
    wf = started.workflowState;
    const sessionId = started.createdId!;

    const batch = await runBoundedResearchBatch({
      researchState: rs,
      workflowState: wf,
      aiState: ai,
      orgState: org,
      provider,
      actorId: researcherId,
      sessionId,
      useAi: false,
    });
    rs = batch.researchState;
    wf = batch.workflowState;

    const topProductId = 'prod_seed_thermos_01';
    const altProductId = 'prod_seed_stand_02';

    // Content gate MUST block while product is Researching
    const gateEarly = canProductEnterContentProduction(rs, wf, org, topProductId);
    assert.equal(gateEarly.allowed, false);

    // Researcher submits to Manager
    const subMgr = submitResearchToManager({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: researcherId,
      sessionId,
    });
    assert.equal(subMgr.ok, true);
    rs = subMgr.researchState;
    wf = subMgr.workflowState;

    // Researcher CANNOT review/recommend own research to Director
    const selfReview = managerReviewAndForwardToDirector({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: researcherId,
      sessionId,
      recommendedProductIds: [topProductId],
      reviewNotes: 'Self approval attempt',
    });
    assert.equal(selfReview.ok, false);
    assert.match(selfReview.error ?? '', /tidak boleh mereview/i);

    // Cross-division Manager (Creative/Engineering) CANNOT review Research Division
    const crossMgrReview = managerReviewAndForwardToDirector({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: creativeMgrId,
      sessionId,
      recommendedProductIds: [topProductId],
      reviewNotes: 'Cross division attempt',
    });
    assert.equal(crossMgrReview.ok, false);

    // Research Manager reviews & recommends to Director
    const mgrOk = managerReviewAndForwardToDirector({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: researchMgrId,
      sessionId,
      recommendedProductIds: [topProductId],
      reviewNotes: 'Tumbler 500ml paling lengkap datanya.',
    });
    assert.equal(mgrOk.ok, true);
    rs = mgrOk.researchState;
    wf = mgrOk.workflowState;

    // Manager CANNOT directly submit official escalation to Owner (must go via Direktur Pusat)
    const mgrSkipDirector = directorSubmitRecommendationsToOwner({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: researchMgrId,
      sessionId,
      productIds: [topProductId],
      directorNotes: 'Skip director',
    });
    assert.equal(mgrSkipDirector.ok, false);

    // Direktur Pusat escalates to Owner Approval Center
    const dirOk = directorSubmitRecommendationsToOwner({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: directorId,
      sessionId,
      productIds: [topProductId],
      directorNotes: 'Direkomendasikan untuk persetujuan Owner.',
    });
    assert.equal(dirOk.ok, true);
    rs = dirOk.researchState;
    wf = dirOk.workflowState;
    assert.equal(rs.candidates.find((c) => c.id === topProductId)?.status, 'Awaiting Owner Approval');

    // Content gate STILL MUST BLOCK while Awaiting Owner Approval
    const gatePending = canProductEnterContentProduction(rs, wf, org, topProductId);
    assert.equal(gatePending.allowed, false);
    const blockedDirectCreate = createTask(wf, org, directorId, {
      title: 'Bypass Content Task',
      description: 'Try linking pending product',
      taskType: 'content_production',
      divisionId: 'div_creative',
      assignedTo: creativeMgrId,
      priority: 'Normal',
      expectedOutput: 'Should be blocked.',
      linkedProductId: topProductId,
    });
    assert.equal(blockedDirectCreate.ok, false);

    // Central Director, Research Manager, and Researcher CANNOT decide Owner Product Approval!
    for (const nonOwner of [directorId, researchMgrId, researcherId]) {
      const blockedDec = decideProductApprovalOwnerOnly({
        researchState: rs,
        workflowState: wf,
        orgState: org,
        actorId: nonOwner,
        productId: topProductId,
        decision: 'Approved',
        decisionNotes: 'Attempt bypass',
      });
      assert.equal(blockedDec.ok, false);
    }

    // Owner requests revision first -> remains blocked for Content Production
    const revRes = decideProductApprovalOwnerOnly({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: ownerId,
      productId: topProductId,
      decision: 'Revision Requested',
      decisionNotes: 'Mohon verifikasi jumlah kompetitor.',
    });
    assert.equal(revRes.ok, true);
    assert.equal(canProductEnterContentProduction(revRes.researchState, revRes.workflowState, org, topProductId).allowed, false);

    // Also test Owner "Select Another" option cleanly switches candidate
    const selectAlt = decideProductApprovalOwnerOnly({
      researchState: revRes.researchState,
      workflowState: revRes.workflowState,
      orgState: org,
      actorId: ownerId,
      productId: topProductId,
      decision: 'Select Another',
      decisionNotes: 'Coba evaluasi Stand Laptop sebagai gantinya.',
      alternativeProductId: altProductId,
    });
    assert.equal(selectAlt.ok, true);
    assert.equal(selectAlt.researchState.candidates.find((c) => c.id === altProductId)?.status, 'Awaiting Owner Approval');

    // Owner finally Approves altProductId -> unlocks Content Production creation!
    const approved = decideProductApprovalOwnerOnly({
      researchState: selectAlt.researchState,
      workflowState: selectAlt.workflowState,
      orgState: org,
      actorId: ownerId,
      productId: altProductId,
      decision: 'Approved',
      decisionNotes: 'Disetujui Owner untuk diproses divisi Creative.',
    });
    assert.equal(approved.ok, true);
    rs = approved.researchState;
    wf = approved.workflowState;

    const gateAfter = canProductEnterContentProduction(rs, wf, org, altProductId);
    assert.equal(gateAfter.allowed, true);
    assert.ok(gateAfter.workflowApprovalId);

    const contentTask = createContentProductionForApprovedProduct({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: ownerId,
      productId: altProductId,
    });
    assert.equal(contentTask.ok, true);
    assert.ok(contentTask.createdId);
    const createdWfTask = contentTask.workflowState.tasks.find((t) => t.taskId === contentTask.createdId)!;
    assert.equal(createdWfTask.divisionId, 'div_creative');
    assert.equal(createdWfTask.linkedProductId, altProductId);
    assert.equal(createdWfTask.linkedProductApprovalId, gateAfter.workflowApprovalId);
  });

  // 11. Local persistence round-trip
  await test('11. Research state persists cleanly across save & reload cycles', () => {
    createMockWindowStorage();
    const rs = createDefaultResearchState();
    const cfg = getActiveScoringConfig(rs.scoringConfigs);
    const add = registerProductCandidate(rs.candidates, rs.sources, cfg, {
      inputMethod: 'manual',
      name: 'Pengharum Ruangan Reed Diffuser 100ml',
      category: 'Dekorasi Rumah',
      priceIdr: 65000,
      commissionRatePercent: 11,
      createdBy: ownerId,
    });
    assert.equal(add.ok, true);
    persistResearchState({
      ...rs,
      candidates: add.candidates,
      sources: add.sources,
    });

    const reloaded = loadResearchSync();
    assert.ok(reloaded.candidates.some((c) => c.name.includes('Reed Diffuser')));
    assert.equal(reloaded.scoringConfigs.length >= 1, true);
  });

  console.log(`\nALL PHASE 3.4 PRODUCT RESEARCH ENGINE TESTS PASSED: ${passed}/11`);
}

void runPhase34Tests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
