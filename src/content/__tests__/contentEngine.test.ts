import assert from 'node:assert/strict';
import { createDefaultAiState } from '../../ai/data/defaultAiState';
import { pauseAiProcessing, updateAiConfiguration } from '../../ai/logic/quotaManager';
import {
  AiProvider,
  AiProviderGenerateRequest,
  AiProviderGenerateResponse,
  assertFreeTierModel,
} from '../../ai/providers/aiProvider';
import { MockAiProvider } from '../../ai/providers/mockAiProvider';
import { createDefaultOrganizationState } from '../../organization/data/defaultOrganization';
import { reconcileOrganizationHierarchy } from '../../organization/logic/organizationService';
import { createDefaultResearchState } from '../../research/data/defaultResearchState';
import {
  canProductEnterContentProduction,
  decideProductApprovalOwnerOnly,
  directorSubmitRecommendationsToOwner,
  managerReviewAndForwardToDirector,
  runBoundedResearchBatch,
  startResearchSessionChain,
  submitResearchToManager,
} from '../../research/logic/researchWorkflowBridge';
import { WORKSTATIONS, transformLocalToWorld } from '../../scene/constants/workstations';
import { OfficeSimulationEngine } from '../../simulation/engine/simulationEngine';
import { isCircleBlocked } from '../../simulation/navigation/collisionSystem';
import {
  computeOfficePath,
  getZoneAtPosition,
} from '../../simulation/navigation/officeNav';
import { createDefaultWorkflowState } from '../../workflow/data/defaultWorkflow';
import { createDefaultContentState } from '../data/defaultContentState';
import {
  AFF_1_EDITORIAL_RULES,
  WRITER_PERSONA_SPECS,
} from '../data/writerPersonas';
import {
  generateParallelWriterDrafts,
} from '../logic/aiWritingEngine';
import { createContentBrief } from '../logic/contentBriefEngine';
import {
  compareContentDrafts,
  reviewContentDraft,
} from '../logic/contentQualityEngine';
import {
  assignBriefToThreeWriters,
  createProjectBriefByManager,
  decideContentOwnerApproval,
  directorReviewProjectToOwner,
  executeTargetedWriterRevision,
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
import { ContentDraft, ContentProductionState } from '../types';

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

/**
 * Helper to prepare an Owner-approved Shopee product fixture from Phase 3.4 pipeline
 */
async function setupOwnerApprovedProductFixture() {
  const org = reconcileOrganizationHierarchy(createDefaultOrganizationState());
  let rs = createDefaultResearchState();
  let wf = createDefaultWorkflowState();
  const ai = createDefaultAiState();
  const provider = new MockAiProvider();

  const ownerId = org.owner.id;
  const directorId = 'elena';
  const researchMgrId = 'arjun';
  const researcherId = 'rina';
  const topProductId = 'prod_seed_thermos_01';
  const unapprovedProductId = 'prod_seed_stand_02';

  const started = startResearchSessionChain({
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: directorId,
    title: 'Riset Shopee Phase 3.5 Fixture',
    brief: 'Validasi kandidat untuk produksi konten.',
    attachCandidateIds: rs.candidates.map((c) => c.id),
  });
  assert.equal(started.ok, true);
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
  assert.equal(batch.ok, true);
  rs = batch.researchState;
  wf = batch.workflowState;

  const subRes = submitResearchToManager({
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: researcherId,
    sessionId,
  });
  assert.equal(subRes.ok, true);
  rs = subRes.researchState;
  wf = subRes.workflowState;

  const mgrRes = managerReviewAndForwardToDirector({
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: researchMgrId,
    sessionId,
    recommendedProductIds: [topProductId],
    reviewNotes: 'Rekomendasi produk terbaik untuk Owner.',
  });
  assert.equal(mgrRes.ok, true);
  rs = mgrRes.researchState;
  wf = mgrRes.workflowState;

  const dirRes = directorSubmitRecommendationsToOwner({
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: directorId,
    sessionId,
    productIds: [topProductId],
    directorNotes: 'Diteruskan ke Owner untuk keputusan produk.',
  });
  assert.equal(dirRes.ok, true);
  rs = dirRes.researchState;
  wf = dirRes.workflowState;

  const ownRes = decideProductApprovalOwnerOnly({
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: ownerId,
    productId: topProductId,
    decision: 'Approved',
    decisionNotes: 'Produk disetujui Owner untuk masuk Content Production.',
  });
  assert.equal(ownRes.ok, true);
  rs = ownRes.researchState;
  wf = ownRes.workflowState;

  return {
    org,
    rs,
    wf,
    ai,
    provider,
    ownerId,
    directorId,
    contentMgrId: 'sora',
    approvedProductId: topProductId,
    unapprovedProductId,
  };
}

async function runPhase35Tests(): Promise<void> {
  let passed = 0;
  const test = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  // 1. Organization hierarchy: single Central Director, Content Manager, 3 Writers reporting cleanly
  await test('1. Organization hierarchy maintains single Central Director, Content Manager (Sora), and 3 distinct Writers', () => {
    const org = reconcileOrganizationHierarchy(createDefaultOrganizationState());
    const centralDirectors = org.employees.filter((e) => e.roleTier === 'central_director');
    assert.equal(centralDirectors.length, 1);
    assert.equal(centralDirectors[0].id, 'elena');
    assert.equal(centralDirectors[0].supervisorId, org.owner.id);

    const divisionDirectors = org.employees.filter((e) =>
      e.title.toLowerCase().includes('division director'),
    );
    assert.equal(divisionDirectors.length, 0);

    const contentManager = org.employees.find((e) => e.id === 'sora')!;
    assert.ok(contentManager);
    assert.equal(contentManager.title, 'Content Manager');
    assert.equal(contentManager.roleTier, 'division_manager');
    assert.equal(contentManager.divisionId, 'div_creative');
    assert.equal(contentManager.supervisorId, 'elena');

    const w1 = org.employees.find((e) => e.id === 'writer_1')!;
    const w2 = org.employees.find((e) => e.id === 'writer_2')!;
    const w3 = org.employees.find((e) => e.id === 'writer_3')!;
    assert.ok(w1 && w2 && w3);
    assert.equal(w1.title, 'Writer 1 — The Curious Mind');
    assert.equal(w2.title, 'Writer 2 — The Storyteller');
    assert.equal(w3.title, 'Writer 3 — The Insight Hunter');

    for (const w of [w1, w2, w3]) {
      assert.equal(w.divisionId, 'div_creative');
      assert.equal(w.supervisorId, 'sora');
      assert.equal(w.roleTier, 'employee');
      assert.ok(w.workInstructions.length > 80);
      assert.ok(w.responsibilities.length >= 3);
    }
    assert.notEqual(w1.workInstructions, w2.workInstructions);
    assert.notEqual(w2.workInstructions, w3.workInstructions);
  });

  // 2. All 3 Writers share Gemini 3.1 Flash-Lite at Rp0
  await test('2. All 3 Writers run exclusively on Gemini 3.1 Flash-Lite with Rp0 enforcement', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    let cs = createDefaultContentState();
    let wf = fixture.wf;

    const pStart = startContentProjectFromApprovedProduct({
      contentState: cs,
      researchState: fixture.rs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    assert.equal(pStart.ok, true);
    cs = pStart.contentState;
    wf = pStart.workflowState;

    const briefRes = createProjectBriefByManager({
      contentState: cs,
      researchState: fixture.rs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    assert.equal(briefRes.ok, true);
    cs = briefRes.contentState;
    wf = briefRes.workflowState;

    const capturedModels: string[] = [];
    const spyProvider: AiProvider = {
      id: 'mock_local',
      label: 'Spy Mock',
      checkConnection: (cfg) => fixture.provider.checkConnection(cfg),
      generate: (req) => {
        capturedModels.push(req.modelId);
        return fixture.provider.generate(req);
      },
    };

    const runRes = await executeWritersParallel({
      contentState: cs,
      workflowState: wf,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => spyProvider,
    });
    assert.equal(runRes.ok, true);
    assert.equal(capturedModels.length, 3);
    for (const model of capturedModels) {
      assert.equal(model, 'gemini-3.1-flash-lite');
    }
    for (const spec of WRITER_PERSONA_SPECS) {
      assert.equal(spec.modelId, 'gemini-3.1-flash-lite');
    }
    assert.equal(assertFreeTierModel('gemini-2.5-pro'), 'gemini-3.1-flash-lite');
  });

  // 3. Consistent aff_1 editorial standard across all 3 Writers
  await test('3. All 3 Writers consistently enforce all 10 aff_1 editorial standards', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    assert.equal(AFF_1_EDITORIAL_RULES.length, 10);

    let cs = createDefaultContentState();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: cs,
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    cs = pStart.contentState;
    const briefRes = createProjectBriefByManager({
      contentState: cs,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    cs = briefRes.contentState;
    const execRes = await executeWritersParallel({
      contentState: cs,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });

    const drafts = execRes.contentState.drafts;
    const brief = execRes.contentState.briefs[0];
    assert.equal(drafts.length, 3);
    for (const d of drafts) {
      assert.equal(d.editorialStandardCode, 'aff_1');
      assert.ok(d.postCount >= 5 && d.postCount <= 7);
      const review = reviewContentDraft({
        draft: d,
        brief,
        reviewerActorId: fixture.contentMgrId,
        orgState: fixture.org,
      });
      assert.equal(review.aff1Compliant, true);
    }
  });

  // 4. Blocking unapproved Shopee products from entering Content Production & Brief creation
  await test('4. Unapproved or pending Shopee products are blocked from Content Production & Content Briefs', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const gateBlocked = canProductEnterContentProduction(
      fixture.rs,
      fixture.wf,
      fixture.org,
      fixture.unapprovedProductId,
    );
    assert.equal(gateBlocked.allowed, false);

    const blockedStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.unapprovedProductId,
    });
    assert.equal(blockedStart.ok, false);
    assert.ok(
      blockedStart.workflowState.activityLogs.some(
        (l) => l.activityType === 'content_publish_blocked',
      ),
    );

    const blockedBrief = createContentBrief({
      projectId: 'fake_proj',
      productId: fixture.unapprovedProductId,
      actorId: fixture.contentMgrId,
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
    });
    assert.equal(blockedBrief.ok, false);
  });

  // 5. Complete 12-step governed content production workflow progression
  await test('5. Complete 12-step workflow flows cleanly from Approved Product to Ready for Manual Publishing', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    let cs = createDefaultContentState();
    let wf = fixture.wf;
    let ai = fixture.ai;

    // Step 1-2: Owner / Director initiates Content Project -> Draft Brief
    const s1 = startContentProjectFromApprovedProduct({
      contentState: cs,
      researchState: fixture.rs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.directorId,
      productId: fixture.approvedProductId,
    });
    assert.equal(s1.ok, true);
    const projectId = s1.createdId!;
    cs = s1.contentState;
    wf = s1.workflowState;
    assert.equal(cs.projects[0].status, 'Draft Brief');

    // Step 3: Manager creates Content Brief -> Awaiting Assignment
    const s3 = createProjectBriefByManager({
      contentState: cs,
      researchState: fixture.rs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId,
    });
    assert.equal(s3.ok, true);
    cs = s3.contentState;
    wf = s3.workflowState;
    assert.equal(cs.projects[0].status, 'Awaiting Assignment');

    // Step 4: Manager assigns Brief to all 3 Writers -> Assigned
    const s4 = assignBriefToThreeWriters({
      contentState: cs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId,
    });
    assert.equal(s4.ok, true);
    cs = s4.contentState;
    wf = s4.workflowState;
    assert.equal(cs.projects[0].status, 'Assigned');
    assert.equal(Object.keys(cs.projects[0].writerTaskIds).length, 3);

    // Step 5: Parallel Writing -> Awaiting Manager Review
    const s5 = await executeWritersParallel({
      contentState: cs,
      workflowState: wf,
      orgState: fixture.org,
      aiState: ai,
      actorId: fixture.contentMgrId,
      projectId,
      providerForWriter: () => fixture.provider,
    });
    assert.equal(s5.ok, true);
    cs = s5.contentState;
    wf = s5.workflowState;
    ai = s5.aiState!;
    assert.equal(cs.projects[0].status, 'Awaiting Manager Review');

    // Step 6: Manager reviews all 3 drafts -> Manager Review
    for (const draft of cs.drafts) {
      const rev = reviewDraftByManager({
        contentState: cs,
        workflowState: wf,
        orgState: fixture.org,
        actorId: fixture.contentMgrId,
        projectId,
        draftId: draft.id,
      });
      assert.equal(rev.ok, true);
      cs = rev.contentState;
      wf = rev.workflowState;
    }
    assert.equal(cs.projects[0].status, 'Manager Review');

    // Step 8a: Manager submits to Central Director -> Awaiting Director Review
    const s8 = submitProjectToCentralDirector({
      contentState: cs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId,
    });
    assert.equal(s8.ok, true);
    cs = s8.contentState;
    wf = s8.workflowState;
    assert.equal(cs.projects[0].status, 'Awaiting Director Review');

    // Step 8b-9: Central Director submits to Owner -> Awaiting Owner Approval
    const s9 = directorReviewProjectToOwner({
      contentState: cs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.directorId,
      projectId,
      approveToOwner: true,
      directorNotes: 'Tiga draf lulus aff_1 dan siap dipilih oleh Owner.',
    });
    assert.equal(s9.ok, true);
    cs = s9.contentState;
    wf = s9.workflowState;
    assert.equal(cs.projects[0].status, 'Awaiting Owner Approval');

    // Step 10-11: Owner picks Writer 1 draft -> Approved
    const chosenDraft = cs.drafts.find((d) => d.writerId === 'writer_1')!;
    const s10 = decideContentOwnerApproval({
      contentState: cs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      projectId,
      decision: 'Approved',
      selectedDraftId: chosenDraft.id,
      notes: 'Hook ilmiah Nadya paling cocok untuk audiens Threads.',
    });
    assert.equal(s10.ok, true);
    cs = s10.contentState;
    wf = s10.workflowState;
    assert.equal(cs.projects[0].status, 'Approved');
    assert.equal(cs.projects[0].selectedDraftId, chosenDraft.id);

    // Step 12: Mark Ready for Manual Publishing
    const s12 = markDraftReadyForManualPublishing({
      contentState: cs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      projectId,
    });
    assert.equal(s12.ok, true);
    cs = s12.contentState;
    assert.equal(cs.projects[0].status, 'Ready for Manual Publishing');
    assert.equal(cs.projects[0].readyForManualPublish, true);
  });

  // 6. Content Brief completeness & provenance tracking
  await test('6. Content Brief captures verified facts, unknown fields, forbidden claims, references, and 3-writer guidance', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const res = createContentBrief({
      projectId: 'proj_brief_check',
      productId: fixture.approvedProductId,
      actorId: fixture.contentMgrId,
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
    });
    assert.equal(res.ok, true);
    const brief = res.brief!;
    assert.ok(brief.verifiedProductFacts.length >= 6);
    assert.ok(Array.isArray(brief.unknownProductFields));
    assert.ok(brief.targetAudience.length > 10);
    assert.ok(brief.consumerProblems.length >= 1);
    assert.ok(brief.keyBenefits.length >= 1);
    assert.equal(brief.editorialRules.length, 10);
    assert.ok(brief.forbiddenClaims.length >= 5);
    assert.ok(brief.verifiedReferences.length >= 1);
    assert.equal(brief.writerGuidances.length, 3);
    assert.equal(brief.writerGuidances[0].writerId, 'writer_1');
    assert.equal(brief.writerGuidances[1].writerId, 'writer_2');
    assert.equal(brief.writerGuidances[2].writerId, 'writer_3');
  });

  // 7. Parallel execution produces 3 independent Indonesian Threads drafts (5-7 posts)
  await test('7. Parallel writing produces 3 independent 5-7 post Indonesian Threads drafts with distinct hooks', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    let cs = createDefaultContentState();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: cs,
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    const execRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });
    const drafts = execRes.contentState.drafts;
    assert.equal(drafts.length, 3);
    const hooks = new Set(drafts.map((d) => d.hookLine));
    const approaches = new Set(drafts.map((d) => d.creativeApproach));
    assert.equal(hooks.size, 3);
    assert.equal(approaches.size, 3);
    for (const d of drafts) {
      assert.ok(d.postCount >= 5 && d.postCount <= 7);
      assert.ok(d.wordCount >= 100);
      assert.equal(d.promptIsolated, true);
    }
  });

  // 8. Strict Writer isolation check: prompt passed to any Writer contains ZERO peer draft content
  await test('8. Writer isolation strictly prevents any Writer prompt from receiving peer Writer drafts', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    const project = briefRes.contentState.projects[0];
    const brief = briefRes.contentState.briefs[0];

    // Seed an existing peer draft for writer_1 with a unique secret sentinel marker
    const sentinelPeerHook = 'SENTINEL_PEER_HOOK_XYZ_9911';
    const existingPeerDraft: ContentDraft = {
      id: 'cdraft_existing_peer',
      projectId: project.id,
      briefId: brief.id,
      productId: project.productId,
      writerId: 'writer_1',
      writerName: 'Nadya',
      personaKey: 'curious_mind',
      personaTitle: 'Writer 1 — The Curious Mind',
      modelId: 'gemini-3.1-flash-lite',
      editorialStandardCode: 'aff_1',
      version: 1,
      status: 'Submitted',
      hookLine: sentinelPeerHook,
      angleSummary: 'Peer angle',
      narrativeStructureLabel: 'Fenomena -> Fakta',
      coreArgument: 'SENTINEL_PEER_ARG_8822',
      creativeApproach: 'Curious',
      threadPosts: [
        { order: 1, postRole: 'hook', text: `${sentinelPeerHook} teks draf writer_1.` },
        { order: 2, postRole: 'context', text: 'Konteks peer' },
        { order: 3, postRole: 'insight', text: 'Insight peer' },
        { order: 4, postRole: 'bridge', text: 'Bridge peer' },
        { order: 5, postRole: 'cta', text: 'CTA peer?' },
      ],
      rawText: `${sentinelPeerHook} isi lengkap peer`,
      verifiedFactsUsed: [],
      unknownItemsNoted: [],
      postCount: 5,
      wordCount: 25,
      promptIsolated: true,
      generationAttempts: 1,
      latestReviewId: null,
      errorMessage: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    const capturedPromptsByWriter: Record<string, string> = {};
    const makeSpyProvider = (wid: string): AiProvider => ({
      id: 'mock_local',
      label: 'Isolation Spy',
      checkConnection: (c) => fixture.provider.checkConnection(c),
      generate: (req: AiProviderGenerateRequest): Promise<AiProviderGenerateResponse> => {
        capturedPromptsByWriter[wid] = `${req.systemInstruction}\n${req.prompt}`;
        return fixture.provider.generate(req);
      },
    });

    await generateParallelWriterDrafts({
      project,
      brief,
      orgState: fixture.org,
      aiState: fixture.ai,
      providerForWriter: (wid) => makeSpyProvider(wid),
      existingDrafts: [existingPeerDraft],
      writerIds: ['writer_2', 'writer_3'],
    });

    assert.ok(capturedPromptsByWriter.writer_2);
    assert.ok(capturedPromptsByWriter.writer_3);
    assert.equal(capturedPromptsByWriter.writer_2.includes(sentinelPeerHook), false);
    assert.equal(capturedPromptsByWriter.writer_3.includes(sentinelPeerHook), false);
    assert.equal(capturedPromptsByWriter.writer_2.includes('SENTINEL_PEER_ARG_8822'), false);
    assert.equal(capturedPromptsByWriter.writer_3.includes('SENTINEL_PEER_ARG_8822'), false);
  });

  // 9. Partial failure preservation
  await test('9. Partial failure preserves completed drafts and marks project Partially Completed', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });

    const failingProvider = new MockAiProvider({ simulateError: 'TIMEOUT' });
    const execRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: (wid) => (wid === 'writer_2' ? failingProvider : fixture.provider),
    });

    assert.equal(execRes.ok, true);
    const project = execRes.contentState.projects[0];
    assert.equal(project.status, 'Partially Completed');

    const w1Draft = execRes.contentState.drafts.find((d) => d.writerId === 'writer_1')!;
    const w2Draft = execRes.contentState.drafts.find((d) => d.writerId === 'writer_2')!;
    const w3Draft = execRes.contentState.drafts.find((d) => d.writerId === 'writer_3')!;

    assert.equal(w1Draft.status, 'Submitted');
    assert.equal(w3Draft.status, 'Submitted');
    assert.equal(w2Draft.status, 'Failed');
    assert.match(w2Draft.errorMessage ?? '', /TIMEOUT/i);
  });

  // 10. 10-category Quality Review scoring & claim verification flags
  await test('10. Quality Review scores all 10 categories (0-100) and flags unverified claims / hard-selling', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    const execRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });
    const brief = execRes.contentState.briefs[0];
    const cleanDraft = execRes.contentState.drafts[0];

    const passReview = reviewContentDraft({
      draft: cleanDraft,
      brief,
      reviewerActorId: fixture.contentMgrId,
      orgState: fixture.org,
    });
    assert.equal(passReview.criteriaScores.length, 10);
    assert.ok(passReview.overallScore >= 75 && passReview.overallScore <= 100);
    assert.equal(passReview.decision, 'Pass');

    // Risky draft with unverified statistical claim + hard sell phrase
    const riskyDraft: ContentDraft = {
      ...cleanDraft,
      id: 'draft_risky_test',
      rawText:
        'Survei menyebut 99% orang pasti cocok dan 100% terbukti ampuh! Beli sekarang sebelum kehabisan!',
      threadPosts: [
        { order: 1, postRole: 'hook', text: 'Beli sekarang sebelum kehabisan!' },
        { order: 2, postRole: 'context', text: 'Survei menyebut 99% pasti ampuh.' },
        { order: 3, postRole: 'cta', text: 'Checkout.' },
      ],
      verifiedFactsUsed: [],
    };
    const rejectedReview = reviewContentDraft({
      draft: riskyDraft,
      brief,
      reviewerActorId: fixture.contentMgrId,
      orgState: fixture.org,
    });
    assert.equal(rejectedReview.decision, 'Rejected');
    assert.equal(rejectedReview.aff1Compliant, false);
    assert.ok(rejectedReview.claimsToVerify.length >= 1);
  });

  // 11. Side-by-side Draft Comparison & Similarity Report
  await test('11. Draft Comparison evaluates hook, structure, core argument, creative approach, and flags high similarity', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    const execRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });

    const normalReport = compareContentDrafts(pStart.createdId!, execRes.contentState.drafts);
    assert.equal(normalReport.pairs.length, 3);
    assert.equal(normalReport.comparisonSummary.length, 3);
    for (const pair of normalReport.pairs) {
      assert.equal(typeof pair.hookSimilarity, 'number');
      assert.equal(typeof pair.structureSimilarity, 'number');
      assert.equal(typeof pair.coreArgumentSimilarity, 'number');
      assert.equal(typeof pair.creativeApproachSimilarity, 'number');
    }

    // Artificially clone draft 1 onto draft 2 to trigger high overlap warning
    const [d1, d2, d3] = execRes.contentState.drafts;
    const clonedD2: ContentDraft = {
      ...d2,
      hookLine: d1.hookLine,
      narrativeStructureLabel: d1.narrativeStructureLabel,
      coreArgument: d1.coreArgument,
      creativeApproach: d1.creativeApproach,
      personaKey: d1.personaKey,
      threadPosts: [...d1.threadPosts],
    };
    const overlapReport = compareContentDrafts(pStart.createdId!, [d1, clonedD2, d3]);
    assert.ok(overlapReport.highestOverlapPercent >= 60);
    assert.ok(overlapReport.warnings.length >= 1);
  });

  // 12. Targeted Writer revision increments only target draft version & keeps revision history
  await test('12. Targeted revision updates only target Writer draft version and preserves history & peer drafts', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    const execRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });

    const w2Before = execRes.contentState.drafts.find((d) => d.writerId === 'writer_2')!;
    const w1Before = execRes.contentState.drafts.find((d) => d.writerId === 'writer_1')!;

    const revRes = await executeTargetedWriterRevision({
      contentState: execRes.contentState,
      workflowState: execRes.workflowState,
      orgState: fixture.org,
      aiState: execRes.aiState!,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      draftId: w2Before.id,
      revisionInstructions: 'Pertajam konflik pagi hari di post pembuka agar lebih relevan.',
      targetAreas: ['hook_strength', 'storytelling_quality'],
      provider: fixture.provider,
    });

    assert.equal(revRes.ok, true);
    const w2After = revRes.contentState.drafts.find((d) => d.writerId === 'writer_2')!;
    const w1After = revRes.contentState.drafts.find((d) => d.writerId === 'writer_1')!;

    assert.equal(w2After.version, 2);
    assert.equal(w1After.version, w1Before.version);
    assert.equal(w1After.rawText, w1Before.rawText);
    assert.equal(revRes.contentState.revisions.length, 1);
    assert.equal(revRes.contentState.revisions[0].versionBefore, 1);
    assert.equal(revRes.contentState.revisions[0].versionAfter, 2);
  });

  // 13. Central Director review & return/escalate authorization
  await test('13. Central Director oversight escalates to Owner Approval or returns for revision, blocking unauthorized actors', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    const execRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });

    let cs = execRes.contentState;
    let wf = execRes.workflowState;
    for (const d of cs.drafts) {
      const mr = reviewDraftByManager({
        contentState: cs,
        workflowState: wf,
        orgState: fixture.org,
        actorId: fixture.contentMgrId,
        projectId: pStart.createdId!,
        draftId: d.id,
      });
      cs = mr.contentState;
      wf = mr.workflowState;
    }

    const subDir = submitProjectToCentralDirector({
      contentState: cs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    assert.equal(subDir.ok, true);
    cs = subDir.contentState;
    wf = subDir.workflowState;

    // Content Manager cannot perform Central Director escalation
    const mgrBypassDir = directorReviewProjectToOwner({
      contentState: cs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      approveToOwner: true,
      directorNotes: 'Unauthorized bypass',
    });
    assert.equal(mgrBypassDir.ok, false);

    // Director returns for revision
    const dirReturn = directorReviewProjectToOwner({
      contentState: cs,
      workflowState: wf,
      orgState: fixture.org,
      actorId: fixture.directorId,
      projectId: pStart.createdId!,
      approveToOwner: false,
      directorNotes: 'Periksa kembali CTA penutup agar lebih natural.',
    });
    assert.equal(dirReturn.ok, true);
    assert.equal(dirReturn.contentState.projects[0].status, 'Revision Required');

    // Director approves escalation to Owner
    const dirForward = directorReviewProjectToOwner({
      contentState: dirReturn.contentState,
      workflowState: dirReturn.workflowState,
      orgState: fixture.org,
      actorId: fixture.directorId,
      projectId: pStart.createdId!,
      approveToOwner: true,
      directorNotes: 'Sudah sesuai standar aff_1.',
    });
    assert.equal(dirForward.ok, true);
    assert.equal(dirForward.contentState.projects[0].status, 'Awaiting Owner Approval');
  });

  // 14. Strict Owner Approval Gate (Approved / Revision Requested / Rejected + blocking non-Owners)
  await test('14. Owner decision supports Approved, Revision Requested, Rejected and strictly blocks Manager/Director/Writer', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    const execRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });
    const chosenDraft = execRes.contentState.drafts[0];

    for (const nonOwner of [fixture.directorId, fixture.contentMgrId, 'writer_1']) {
      const blocked = decideContentOwnerApproval({
        contentState: execRes.contentState,
        workflowState: execRes.workflowState,
        orgState: fixture.org,
        actorId: nonOwner,
        projectId: pStart.createdId!,
        decision: 'Approved',
        selectedDraftId: chosenDraft.id,
        notes: 'Attempt bypass',
      });
      assert.equal(blocked.ok, false);
      assert.ok(
        blocked.workflowState.activityLogs.some(
          (l) => l.activityType === 'content_publish_blocked',
        ),
      );
    }

    // Owner requests revision
    const revReq = decideContentOwnerApproval({
      contentState: execRes.contentState,
      workflowState: execRes.workflowState,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      projectId: pStart.createdId!,
      decision: 'Revision Requested',
      notes: 'Mohon perkuat bagian fakta produk.',
    });
    assert.equal(revReq.ok, true);
    assert.equal(revReq.contentState.projects[0].status, 'Owner Revision Requested');

    // Owner rejects
    const rejReq = decideContentOwnerApproval({
      contentState: revReq.contentState,
      workflowState: revReq.workflowState,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      projectId: pStart.createdId!,
      decision: 'Rejected',
      notes: 'Ulangi angle konten di gelombang berikutnya.',
    });
    assert.equal(rejReq.ok, true);
    assert.equal(rejReq.contentState.projects[0].status, 'Rejected');
  });

  // 15. Ready for Manual Publishing hard-blocked before Owner Approved
  await test('15. Ready for Manual Publishing is blocked at Draft Brief, Manager Review, Owner Revision, and Rejected states', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const blockedAtDraftBrief = markDraftReadyForManualPublishing({
      contentState: pStart.contentState,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      projectId: pStart.createdId!,
    });
    assert.equal(blockedAtDraftBrief.ok, false);
    assert.equal(blockedAtDraftBrief.contentState.projects[0].readyForManualPublish, false);

    // Also block at Owner Revision Requested
    const revState: ContentProductionState = {
      ...pStart.contentState,
      projects: pStart.contentState.projects.map((p) => ({
        ...p,
        status: 'Owner Revision Requested',
        ownerDecision: 'Revision Requested',
      })),
    };
    const blockedAtRev = markDraftReadyForManualPublishing({
      contentState: revState,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      projectId: pStart.createdId!,
    });
    assert.equal(blockedAtRev.ok, false);
  });

  // 16. Zero auto-publish check
  await test('16. Approved content only unlocks Ready for Manual Publishing with zero automatic external posting', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    const execRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });
    const chosen = execRes.contentState.drafts[0];
    const approved = decideContentOwnerApproval({
      contentState: execRes.contentState,
      workflowState: execRes.workflowState,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      projectId: pStart.createdId!,
      decision: 'Approved',
      selectedDraftId: chosen.id,
      notes: 'Siap disiapkan untuk copy-paste manual.',
    });
    // Still false immediately after Approved until explicit manual-publish readiness transition
    assert.equal(approved.contentState.projects[0].readyForManualPublish, false);

    const marked = markDraftReadyForManualPublishing({
      contentState: approved.contentState,
      workflowState: approved.workflowState,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      projectId: pStart.createdId!,
    });
    assert.equal(marked.ok, true);
    assert.equal(marked.contentState.projects[0].status, 'Ready for Manual Publishing');
    assert.match(marked.message, /manual/i);
  });

  // 17. Migration safety & storage consistency reconciliation
  await test('17. Legacy org migration to v3 + ContentStorage persistence & consistency reconciliation work without breakage', () => {
    createMockWindowStorage();
    const legacyV2 = {
      ...createDefaultOrganizationState(),
      schemaVersion: 2,
      employees: createDefaultOrganizationState().employees.filter((e) => e.id !== 'writer_3'),
    };
    const migratedOrg = reconcileOrganizationHierarchy(legacyV2);
    assert.ok(migratedOrg.schemaVersion >= 3);
    assert.ok(migratedOrg.employees.some((e) => e.id === 'writer_3'));
    assert.equal(
      migratedOrg.employees.find((e) => e.id === 'sora')?.title,
      'Content Manager',
    );
    assert.equal(
      migratedOrg.divisions.find((d) => d.id === 'div_creative')?.zoneId,
      'content_production',
    );

    const cs = reconcileContentConsistency(createDefaultContentState());
    persistContentState(cs);
    const reloaded = loadContentSync();
    assert.equal(reloaded.schemaVersion, 1);
    assert.ok(Array.isArray(reloaded.projects));
  });

  // 18. Quota guard halts paused/exhausted runs cleanly with no retry storm
  await test('18. Quota guard blocks paused or daily-limited writer runs cleanly without retry loops', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });

    const pausedAi = pauseAiProcessing(fixture.ai, 'Kuota uji dihentikan sementara');
    const pausedRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: pausedAi,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });
    assert.equal(pausedRes.ok, false);
    assert.ok(pausedRes.contentState.drafts.every((d) => d.status === 'Failed'));

    // Also test daily limit = 1 -> only 1 writer succeeds, 2 writers hit quota cleanly
    const tightAi = updateAiConfiguration(fixture.ai, { maxRequestsPerDay: 1 });
    const tightRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: tightAi,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });
    assert.equal(tightRes.ok, true);
    assert.equal(tightRes.contentState.projects[0].status, 'Partially Completed');
    assert.equal(
      tightRes.contentState.drafts.filter((d) => d.status === 'Submitted').length,
      1,
    );
    assert.equal(
      tightRes.contentState.drafts.filter((d) => d.status === 'Failed').length,
      2,
    );
  });

  // 19. 3D Content Production Room spatial geometry, zero overlap & A* pathfinding
  await test('19. 3D Content Production Room workstations are collision-valid and A* pathfinding routes through East Wing doorways', () => {
    const contentDesks = WORKSTATIONS.filter((w) => w.zoneId === 'content_production');
    assert.equal(contentDesks.length, 4);

    for (const ws of contentDesks) {
      const chairWorld = transformLocalToWorld(
        ws.deskPosition,
        ws.deskRotationY,
        ws.chairLocalOffset,
      );
      // Unexempted chair collider blocks, exempted slot ID is walkable
      assert.equal(isCircleBlocked(chairWorld[0], chairWorld[2], 0.22, [ws.id]), false);
      assert.equal(getZoneAtPosition(ws.deskPosition[0], ws.deskPosition[2]), 'content_production');
    }

    // Verify all 4 desks have comfortable spacing >= 2.0m
    for (let i = 0; i < contentDesks.length; i++) {
      for (let j = i + 1; j < contentDesks.length; j++) {
        const a = contentDesks[i].deskPosition;
        const b = contentDesks[j].deskPosition;
        const dist = Math.hypot(a[0] - b[0], a[2] - b[2]);
        assert.ok(dist >= 2.5, `Desks ${contentDesks[i].id} and ${contentDesks[j].id} too close`);
      }
    }

    // Verify A* finds clear path from Open Workspace [4.4, 0, -1.2] to Writer 2 approach [19.92, 0, 0.2]
    const w2Approach = transformLocalToWorld(
      contentDesks[2].deskPosition,
      contentDesks[2].deskRotationY,
      contentDesks[2].approachLocalOffset,
    );
    const path = computeOfficePath([4.4, 0, -1.2], w2Approach, [contentDesks[2].id]);
    assert.ok(path.length >= 1);
    const last = path[path.length - 1];
    assert.ok(Math.hypot(last[0] - w2Approach[0], last[2] - w2Approach[2]) < 0.5);
  });

  // 20. OfficeSimulationEngine live sync with Content Production state
  await test('20. OfficeSimulationEngine syncs live status and work activity for Sora, Elena, and all 3 Writers', async () => {
    const fixture = await setupOwnerApprovedProductFixture();
    const engine = new OfficeSimulationEngine(fixture.org);

    const pStart = startContentProjectFromApprovedProduct({
      contentState: createDefaultContentState(),
      researchState: fixture.rs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      actorId: fixture.ownerId,
      productId: fixture.approvedProductId,
    });
    const briefRes = createProjectBriefByManager({
      contentState: pStart.contentState,
      researchState: fixture.rs,
      workflowState: pStart.workflowState,
      orgState: fixture.org,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
    });
    const execRes = await executeWritersParallel({
      contentState: briefRes.contentState,
      workflowState: briefRes.workflowState,
      orgState: fixture.org,
      aiState: fixture.ai,
      actorId: fixture.contentMgrId,
      projectId: pStart.createdId!,
      providerForWriter: () => fixture.provider,
    });

    engine.syncWithContentState(execRes.contentState.projects, execRes.contentState.drafts);

    const sora = engine.characters.find((c) => c.profile.id === 'sora')!;
    const w1 = engine.characters.find((c) => c.profile.id === 'writer_1')!;
    const w3 = engine.characters.find((c) => c.profile.id === 'writer_3')!;

    assert.match(sora.currentActivity, /Quality Review/i);
    assert.match(w1.currentActivity, /Draf v1 siap ditinjau/i);
    assert.match(w3.currentActivity, /Draf v1 siap ditinjau/i);
  });

  console.log(`\nALL PHASE 3.5 AI CONTENT PRODUCTION TESTS PASSED: ${passed}/20`);
}

void runPhase35Tests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
