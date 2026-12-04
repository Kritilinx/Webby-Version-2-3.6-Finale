import assert from 'node:assert/strict';
import { createDefaultContentState } from '../../content/data/defaultContentState';
import { generateWriterDraft } from '../../content/logic/aiWritingEngine';
import {
  createProjectBriefByManager,
  executeWritersParallel,
  startContentProjectFromApprovedProduct,
} from '../../content/logic/contentWorkflowBridge';
import { createDefaultOrganizationState } from '../../organization/data/defaultOrganization';
import { reconcileOrganizationHierarchy } from '../../organization/logic/organizationService';
import { createDefaultResearchState } from '../../research/data/defaultResearchState';
import {
  decideProductApprovalOwnerOnly,
  directorSubmitRecommendationsToOwner,
  managerReviewAndForwardToDirector,
  runBoundedResearchBatch,
  startResearchSessionChain,
  submitResearchToManager,
} from '../../research/logic/researchWorkflowBridge';
import { createDefaultWorkflowState } from '../../workflow/data/defaultWorkflow';
import { createDefaultAiState } from '../data/defaultAiState';
import { updateAiConfiguration } from '../logic/quotaManager';
import { GeminiFreeTierProvider, fetchServerAiHealth } from '../providers/geminiProvider';
import { MockAiProvider } from '../providers/mockAiProvider';

async function withMockFetch(
  handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  fn: () => Promise<void>,
): Promise<void> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = handler as typeof fetch;
  try {
    await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function setupContentProjectFixture() {
  const org = reconcileOrganizationHierarchy(createDefaultOrganizationState());
  let rs = createDefaultResearchState();
  let wf = createDefaultWorkflowState();
  const ai = createDefaultAiState();
  const provider = new MockAiProvider();

  const ownerId = org.owner.id;
  const directorId = 'elena';
  const researchMgrId = 'arjun';
  const researcherId = 'rina';
  const contentMgrId = 'sora';
  const productId = 'prod_seed_thermos_01';

  const started = startResearchSessionChain({
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: directorId,
    title: 'Network Regression Fixture',
    brief: 'Fixture for Gemini proxy and parallel Writer tests.',
    attachCandidateIds: rs.candidates.map((c) => c.id),
  });
  rs = started.researchState;
  wf = started.workflowState;

  const batch = await runBoundedResearchBatch({
    researchState: rs,
    workflowState: wf,
    aiState: ai,
    orgState: org,
    provider,
    actorId: researcherId,
    sessionId: started.createdId!,
    useAi: false,
  });
  rs = batch.researchState;
  wf = batch.workflowState;

  const sub = submitResearchToManager({
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: researcherId,
    sessionId: started.createdId!,
  });
  rs = sub.researchState;
  wf = sub.workflowState;

  const mgr = managerReviewAndForwardToDirector({
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: researchMgrId,
    sessionId: started.createdId!,
    recommendedProductIds: [productId],
    reviewNotes: 'Approved by manager.',
  });
  rs = mgr.researchState;
  wf = mgr.workflowState;

  const dir = directorSubmitRecommendationsToOwner({
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: directorId,
    sessionId: started.createdId!,
    productIds: [productId],
    directorNotes: 'Forwarded to Owner.',
  });
  rs = dir.researchState;
  wf = dir.workflowState;

  const own = decideProductApprovalOwnerOnly({
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: ownerId,
    productId,
    decision: 'Approved',
    decisionNotes: 'Approved for Content Production.',
  });
  rs = own.researchState;
  wf = own.workflowState;

  const csInit = createDefaultContentState();
  const pStart = startContentProjectFromApprovedProduct({
    contentState: csInit,
    researchState: rs,
    workflowState: wf,
    orgState: org,
    actorId: ownerId,
    productId,
  });
  const briefRes = createProjectBriefByManager({
    contentState: pStart.contentState,
    researchState: rs,
    workflowState: pStart.workflowState,
    orgState: org,
    actorId: contentMgrId,
    projectId: pStart.createdId!,
  });

  return {
    org,
    ai,
    wf: briefRes.workflowState,
    cs: briefRes.contentState,
    projectId: pStart.createdId!,
    contentMgrId,
    mockProvider: provider,
  };
}

function makeValidWriterJsonPayload(tag: string): string {
  return JSON.stringify({
    hookLine: `Hook ${tag}: detail kecil pada botol termos ini paling menentukan kenyamanan harian.`,
    angleSummary: `Sudut pandang ${tag} berbasis fakta terverifikasi.`,
    narrativeStructureLabel: 'Hook -> Konteks -> Insight -> Jembatan -> CTA',
    coreArgument: `Argumen inti ${tag} mengutamakan kecocokan spesifikasi.`,
    creativeApproach: `Pendekatan ${tag} yang edukatif.`,
    posts: [
      { order: 1, postRole: 'hook', text: `Hook ${tag}: pernah merasa air cepat berubah suhu saat aktivitas harian?` },
      { order: 2, postRole: 'context', text: 'Faktor isolasi dinding ganda dan penutup rapat sangat memengaruhi stabilitas suhu.' },
      { order: 3, postRole: 'insight', text: 'Sebelum memilih wadah minum, periksa kapasitas dan kenyamanan pegangan sesuai rutinitas.' },
      { order: 4, postRole: 'bridge', text: 'Produk ini fokus pada kepraktisan harian berdasarkan data terverifikasi yang tersedia.' },
      { order: 5, postRole: 'cta', text: 'Fitur wadah minum apa yang paling penting buat aktivitasmu? Diskusi di komentar yuk.' },
    ],
    verifiedFactsUsed: ['Nama Produk'],
    unknownItemsNoted: ['Material detail dicatat sesuai data brief'],
  });
}

async function runProxyNetworkingTests(): Promise<void> {
  let passed = 0;
  const test = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  // 1. Strict error separation: Network Error vs Timeout vs HTML Proxy Response vs Rate Limit vs Quota Exhausted
  await test('1. GeminiFreeTierProvider strictly separates Network Error, HTML Proxy Error, Timeout, Rate Limit, and Quota Exhausted', async () => {
    const provider = new GeminiFreeTierProvider('http://localhost:8080');
    const baseReq = {
      modelId: 'gemini-3.1-flash-lite' as const,
      thinkingLevel: 'LOW' as const,
      timeoutMs: 8000,
      systemInstruction: 'Test system',
      prompt: 'Test prompt',
      jsonMode: true,
    };

    // 1a. Health endpoint parsing
    await withMockFetch(async (url) => {
      assert.equal(String(url), 'http://localhost:8080/api/ai/health');
      return new Response(
        JSON.stringify({ ok: true, status: 'ready', hasApiKey: true, port: 3000 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }, async () => {
      const health = await fetchServerAiHealth('http://localhost:8080');
      assert.equal(health.reachable, true);
      assert.equal(health.hasApiKey, true);
    });

    // 1b. Proxy returning HTML (e.g. nginx warmup.html on 200 or 502) MUST NOT be masked as NETWORK_ERROR
    await withMockFetch(async () => {
      return new Response('<!doctype html><html><body>Starting Server...</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    }, async () => {
      const res = await provider.generate(baseReq);
      assert.equal(res.ok, false);
      assert.equal(res.errorCode, 'PROVIDER_ERROR');
      assert.match(res.errorMessage ?? '', /non-JSON/i);
      assert.doesNotMatch(res.errorMessage ?? '', /Network error communicating/i);

      const conn = await provider.checkConnection(createDefaultAiState().config);
      assert.equal(conn.connected, false);
      assert.match(conn.message, /did not return valid JSON/i);
    });

    // 1c. True fetch network failure -> NETWORK_ERROR
    await withMockFetch(async () => {
      throw new TypeError('fetch failed');
    }, async () => {
      const res = await provider.generate(baseReq);
      assert.equal(res.ok, false);
      assert.equal(res.errorCode, 'NETWORK_ERROR');
      assert.match(res.errorMessage ?? '', /Network error communicating with local AI server endpoint/i);
    });

    // 1d. AbortError -> TIMEOUT
    await withMockFetch(async () => {
      const err = new Error('The operation was aborted');
      err.name = 'AbortError';
      throw err;
    }, async () => {
      const res = await provider.generate(baseReq);
      assert.equal(res.ok, false);
      assert.equal(res.errorCode, 'TIMEOUT');
    });

    // 1e. Upstream 503 high demand mapped cleanly to HTTP 500 RATE_LIMITED
    await withMockFetch(async () => {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'RATE_LIMITED',
          upstreamStatus: 503,
          message: 'Gemini Free Tier service temporarily busy (high demand).',
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      );
    }, async () => {
      const res = await provider.generate(baseReq);
      assert.equal(res.ok, false);
      assert.equal(res.errorCode, 'RATE_LIMITED');
      assert.match(res.errorMessage ?? '', /high demand/i);
    });

    // 1f. HTTP 429 -> QUOTA_EXHAUSTED
    await withMockFetch(async () => {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'QUOTA_EXHAUSTED',
          message: 'Google Gemini Free Tier quota reached.',
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      );
    }, async () => {
      const res = await provider.generate(baseReq);
      assert.equal(res.ok, false);
      assert.equal(res.errorCode, 'QUOTA_EXHAUSTED');
    });

    // 1g. HTTP 408 -> TIMEOUT, HTTP 401 -> MISSING_API_KEY
    await withMockFetch(async () => {
      return new Response(
        JSON.stringify({ ok: false, code: 'TIMEOUT', message: 'Gemini request timed out.' }),
        { status: 408, headers: { 'Content-Type': 'application/json' } },
      );
    }, async () => {
      const res = await provider.generate(baseReq);
      assert.equal(res.ok, false);
      assert.equal(res.errorCode, 'TIMEOUT');
    });
  });

  // 2. Single Writer execution (MockAiProvider & GeminiFreeTierProvider)
  await test('2. Single Writer execution works with MockAiProvider and preserves Gemini proxy errors accurately', async () => {
    const fixture = await setupContentProjectFixture();
    const project = fixture.cs.projects[0];
    const brief = fixture.cs.briefs[0];

    const mockSingle = await generateWriterDraft({
      project,
      brief,
      writerId: 'writer_1',
      orgState: fixture.org,
      aiState: fixture.ai,
      provider: fixture.mockProvider,
    });
    assert.equal(mockSingle.ok, true);
    assert.equal(mockSingle.draft.writerId, 'writer_1');
    assert.equal(mockSingle.draft.modelId, 'gemini-3.1-flash-lite');
    assert.equal(mockSingle.draft.editorialStandardCode, 'aff_1');
    assert.ok(mockSingle.draft.postCount >= 5 && mockSingle.draft.postCount <= 7);

    const geminiProvider = new GeminiFreeTierProvider('http://localhost:8080');
    await withMockFetch(async () => {
      return new Response(
        JSON.stringify({
          ok: true,
          text: makeValidWriterJsonPayload('SingleWriter'),
          durationMs: 412,
          usage: { promptTokens: 120, outputTokens: 180, totalTokens: 300 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }, async () => {
      const gemSingle = await generateWriterDraft({
        project,
        brief,
        writerId: 'writer_1',
        orgState: fixture.org,
        aiState: fixture.ai,
        provider: geminiProvider,
      });
      assert.equal(gemSingle.ok, true);
      assert.match(gemSingle.draft.hookLine, /SingleWriter/);
      assert.equal(gemSingle.draft.status, 'Submitted');
    });
  });

  // 3. Three Writers parallel execution via GeminiFreeTierProvider & MockAiProvider
  await test('3. Three Writers parallel execution completes cleanly via Promise.allSettled without HTML masking', async () => {
    const fixture = await setupContentProjectFixture();
    const geminiProvider = new GeminiFreeTierProvider('http://localhost:8080');
    let callIdx = 0;

    await withMockFetch(async () => {
      callIdx += 1;
      const tag = `Parallel_${callIdx}`;
      return new Response(
        JSON.stringify({
          ok: true,
          text: makeValidWriterJsonPayload(tag),
          durationMs: 320 + callIdx * 10,
          usage: { promptTokens: 100, outputTokens: 160, totalTokens: 260 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }, async () => {
      const exec = await executeWritersParallel({
        contentState: fixture.cs,
        workflowState: fixture.wf,
        orgState: fixture.org,
        aiState: fixture.ai,
        actorId: fixture.contentMgrId,
        projectId: fixture.projectId,
        providerForWriter: () => geminiProvider,
      });
      assert.equal(exec.ok, true);
      assert.equal(exec.contentState.projects[0].status, 'Awaiting Manager Review');
      assert.equal(exec.contentState.drafts.length, 3);
      assert.ok(exec.contentState.drafts.every((d) => d.status === 'Submitted'));
    });
  });

  // 4. Partial failure test across 3 parallel Writers with GeminiFreeTierProvider
  await test('4. Partial failure in 3 parallel Writers preserves 2 valid drafts and surfaces exact 3rd failure code', async () => {
    const fixture = await setupContentProjectFixture();
    const geminiProvider = new GeminiFreeTierProvider('http://localhost:8080');
    let requestNum = 0;

    await withMockFetch(async (_url, init) => {
      requestNum += 1;
      const bodyStr = typeof init?.body === 'string' ? init.body : '';
      if (bodyStr.includes('The Storyteller')) {
        return new Response(
          JSON.stringify({
            ok: false,
            code: 'RATE_LIMITED',
            upstreamStatus: 503,
            message: 'Gemini Free Tier service temporarily busy (high demand) for Writer 2.',
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          text: makeValidWriterJsonPayload(`Ok_${requestNum}`),
          durationMs: 350,
          usage: { promptTokens: 110, outputTokens: 150, totalTokens: 260 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }, async () => {
      const exec = await executeWritersParallel({
        contentState: fixture.cs,
        workflowState: fixture.wf,
        orgState: fixture.org,
        aiState: fixture.ai,
        actorId: fixture.contentMgrId,
        projectId: fixture.projectId,
        providerForWriter: () => geminiProvider,
      });
      assert.equal(exec.ok, true);
      assert.equal(exec.contentState.projects[0].status, 'Partially Completed');

      const w1 = exec.contentState.drafts.find((d) => d.writerId === 'writer_1')!;
      const w2 = exec.contentState.drafts.find((d) => d.writerId === 'writer_2')!;
      const w3 = exec.contentState.drafts.find((d) => d.writerId === 'writer_3')!;

      assert.equal(w1.status, 'Submitted');
      assert.equal(w3.status, 'Submitted');
      assert.equal(w2.status, 'Failed');
      assert.match(w2.errorMessage ?? '', /high demand/i);
      assert.doesNotMatch(w2.errorMessage ?? '', /Network error communicating/i);
      // Rate limit alone should increment rateLimitHits without triggering global quota pause
      assert.equal(exec.aiState!.usage.rateLimitHits, 1);
      assert.equal(exec.aiState!.config.isPaused, false);
    });
  });

  // 5. Quota exhaustion test (HTTP 429 + Daily cap)
  await test('5. Quota exhaustion (429 & daily cap) pauses AI cleanly and sets waiting_quota', async () => {
    const fixture = await setupContentProjectFixture();
    const geminiProvider = new GeminiFreeTierProvider('http://localhost:8080');

    // 5a. Upstream HTTP 429 triggers auto-pause and waiting_quota
    await withMockFetch(async () => {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'QUOTA_EXHAUSTED',
          message: 'Google Gemini Free Tier quota or rate limit reached.',
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      );
    }, async () => {
      const exec = await executeWritersParallel({
        contentState: fixture.cs,
        workflowState: fixture.wf,
        orgState: fixture.org,
        aiState: fixture.ai,
        actorId: fixture.contentMgrId,
        projectId: fixture.projectId,
        providerForWriter: () => geminiProvider,
      });
      assert.equal(exec.ok, false);
      assert.equal(exec.aiState!.config.isPaused, true);
      assert.ok(exec.aiState!.usage.quotaExhaustedHits >= 1);
      assert.equal(exec.aiState!.employeeStatuses.writer_1, 'waiting_quota');
      assert.equal(exec.aiState!.employeeStatuses.writer_2, 'waiting_quota');
      assert.equal(exec.aiState!.employeeStatuses.writer_3, 'waiting_quota');
      assert.match(exec.error ?? '', /quota/i);
    });

    // 5b. Daily cap = 2 lets 2 writers succeed and holds 3rd writer at waiting_quota
    const cappedAi = updateAiConfiguration(fixture.ai, { maxRequestsPerDay: 2 });
    const cappedExec = await executeWritersParallel({
      contentState: fixture.cs,
      workflowState: fixture.wf,
      orgState: fixture.org,
      aiState: cappedAi,
      actorId: fixture.contentMgrId,
      projectId: fixture.projectId,
      providerForWriter: () => fixture.mockProvider,
    });
    assert.equal(cappedExec.ok, true);
    assert.equal(cappedExec.contentState.projects[0].status, 'Partially Completed');
    assert.equal(
      cappedExec.contentState.drafts.filter((d) => d.status === 'Submitted').length,
      2,
    );
    assert.equal(
      cappedExec.contentState.drafts.filter((d) => d.status === 'Failed').length,
      1,
    );
    assert.equal(cappedExec.aiState!.employeeStatuses.writer_3, 'waiting_quota');
  });

  console.log(`\nALL GEMINI PROXY & NETWORK REGRESSION TESTS PASSED: ${passed}/5`);
}

void runProxyNetworkingTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
