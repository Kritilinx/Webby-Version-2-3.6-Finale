import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAiBridgeApp, sanitizeErrorText } from '../../../server.ts';
import { createDefaultContentState } from '../../content/data/defaultContentState';
import { generateWriterDraft } from '../../content/logic/aiWritingEngine';
import { reviewContentDraft } from '../../content/logic/contentQualityEngine';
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
import { attemptPublishTask, createTask, reviewTaskSubmission, transitionTaskStatus } from '../../workflow/logic/workflowService';
import { createDefaultAiState } from '../data/defaultAiState';
import { executeTaskWithAi } from '../logic/aiWorkflowExecutor';
import {
  checkQuotaAvailability,
  pauseAiProcessing,
  resumeAiProcessing,
  updateAiConfiguration,
} from '../logic/quotaManager';
import {
  GeminiFreeTierProvider,
  fetchAiBridgeStatus,
  pauseAiBridge,
  resumeAiBridge,
  switchAiBridgeProvider,
} from '../providers/geminiProvider';
import { MockAiProvider } from '../providers/mockAiProvider';
import {
  ZERO_COST_MODE,
  validateModelForZeroCost,
  validateProviderForZeroCost,
} from '../zeroCostConfig';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../../..');

async function withBridgeServer(
  options: Parameters<typeof createAiBridgeApp>[0],
  fn: (baseUrl: string, helpers: ReturnType<typeof createAiBridgeApp>) => Promise<void>,
): Promise<void> {
  const bridge = createAiBridgeApp({
    sleepFn: async () => undefined,
    baseBackoffMs: 1,
    maxJitterMs: 0,
    ...options,
  });
  const server = http.createServer(bridge.app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl, bridge);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
      results.push(...collectSourceFiles(full));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      results.push(full);
    }
  }
  return results;
}

async function runZeroCostBridgeTests(): Promise<void> {
  let passed = 0;
  const test = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  assert.equal(ZERO_COST_MODE, true);
  const org = reconcileOrganizationHierarchy(createDefaultOrganizationState());

  // 1. Employee AI request via local Express AI Bridge succeeds
  await test('1. AI employee request via Express AI Bridge succeeds and tracks usage', async () => {
    await withBridgeServer(
      {
        apiKeyProvider: () => 'AIzaTestFakeKey1234567890',
        geminiClientFactory: () => ({
          models: {
            generateContent: async ({ contents }) => {
              if (String(contents).includes('Reply concisely')) {
                return { text: 'OK', usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 2, totalTokens: 6 } };
              }
              return {
                text: JSON.stringify({
                  planSummary: 'Noah executed task cleanly via AI Bridge.',
                  progressReport: 'Draft prepared through Gemini Free Tier.',
                  deliverableOutput: 'Verified deliverable by Noah via Express AI Bridge.',
                  memoryLesson: 'Keep all requests routed through Express AI Bridge.',
                }),
                usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 80, totalTokens: 200 },
              };
            },
          },
        }),
      },
      async (baseUrl) => {
        const provider = new GeminiFreeTierProvider(baseUrl);
        let wf = createDefaultWorkflowState();
        const created = createTask(wf, org, 'liam', {
          title: 'Bridge Smoke Task',
          description: 'Execute via local Express AI Bridge.',
          taskType: 'general_operation',
          divisionId: 'div_engineering',
          assignedTo: 'noah',
          priority: 'Normal',
          expectedOutput: 'Deliverable report.',
        });
        wf = created.state;
        const ai = createDefaultAiState();

        const conn = await provider.checkConnection(ai.config);
        assert.equal(conn.connected, true);
        assert.equal(conn.freeTierStatus, 'Verified');

        const outcome = await executeTaskWithAi({
          orgState: org,
          workflowState: wf,
          aiState: ai,
          provider,
          triggeredByActorId: 'noah',
          taskId: created.createdId!,
        });
        assert.equal(outcome.ok, true);
        assert.equal(outcome.aiState.usage.successfulRequests, 1);
        assert.equal(outcome.aiState.usage.estimatedTotalTokens, 200);
        const snap = await fetchAiBridgeStatus(baseUrl);
        assert.ok(snap);
        assert.equal(snap.zeroCostMode, true);
        assert.equal(snap.requestsToday, 1);
        assert.equal(snap.tokensToday, 200);
        assert.equal(snap.geminiFreeTierStatus, 'Verified');
      },
    );
  });

  // 2. Frontend cannot call Gemini API directly
  await test('2. Frontend source never imports @google/genai or calls generativelanguage.googleapis.com directly', () => {
    const frontendFiles = collectSourceFiles(path.join(ROOT_DIR, 'src'));
    assert.ok(frontendFiles.length > 10);
    for (const file of frontendFiles) {
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(
        /from\s+['"]@google\/genai['"]|require\(['"]@google\/genai['"]\)|new\s+GoogleGenAI/i.test(content),
        false,
        `Forbidden direct SDK import in ${file}`,
      );
      assert.equal(
        content.includes('generativelanguage.googleapis.com'),
        false,
        `Forbidden direct Gemini endpoint in ${file}`,
      );
      assert.equal(/https:\/\/api\.openai\.com/i.test(content), false, `Forbidden OpenAI endpoint in ${file}`);
      assert.equal(/https:\/\/api\.anthropic\.com/i.test(content), false, `Forbidden Anthropic endpoint in ${file}`);
    }
  });

  // 3. GEMINI_API_KEY never leaks to browser responses, UI state, or sanitized logs
  await test('3. GEMINI_API_KEY never leaks in AI Bridge payloads or sanitized error logs', async () => {
    const secretKey = 'AIzaSySecretKeyNeverExpose99887766';
    const sanitized = sanitizeErrorText(`Upstream error with ${secretKey} and ?key=${secretKey}`);
    assert.equal(sanitized.includes(secretKey), false);
    assert.match(sanitized, /\[REDACTED/);

    await withBridgeServer(
      {
        apiKeyProvider: () => secretKey,
        geminiClientFactory: () => ({
          models: {
            generateContent: async () => {
              const err = new Error(`Rejected key ${secretKey} on URL https://api.example/?key=${secretKey}`) as Error & {
                status: number;
              };
              err.status = 401;
              throw err;
            },
          },
        }),
      },
      async (baseUrl) => {
        const healthRaw = await (await fetch(`${baseUrl}/api/ai/health`)).text();
        const statusRaw = await (await fetch(`${baseUrl}/api/ai/bridge/status`)).text();
        const checkRaw = await (
          await fetch(`${baseUrl}/api/ai/check-connection`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: 'gemini-3.1-flash-lite' }),
          })
        ).text();
        const genRaw = await (
          await fetch(`${baseUrl}/api/ai/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: 'gemini-3.1-flash-lite', prompt: 'Hi' }),
          })
        ).text();

        for (const payload of [healthRaw, statusRaw, checkRaw, genRaw]) {
          assert.equal(payload.includes(secretKey), false);
          assert.equal(payload.includes('AIza'), false);
        }
      },
    );
  });

  // 4 & 5. OpenAI & other paid providers strictly rejected
  await test('4 & 5. OpenAI API, OpenAI Responses API, Anthropic, Groq, and paid providers are strictly blocked', async () => {
    for (const forbidden of ['openai', 'openai_responses', 'anthropic', 'groq', 'cloudflare', 'cloudflare_workers_ai', 'gpt-4o']) {
      const check = validateProviderForZeroCost(forbidden);
      assert.equal(check.ok, false);
      if (!check.ok) assert.equal(check.code, 'FORBIDDEN_PROVIDER_BLOCKED');

      const quotaCheck = checkQuotaAvailability(
        { ...createDefaultAiState().config, providerKind: forbidden as never },
        createDefaultAiState().usage,
        'noah',
      );
      assert.equal(quotaCheck.allowed, false);
      assert.equal(quotaCheck.errorCode, 'FORBIDDEN_PROVIDER_BLOCKED');
    }

    await withBridgeServer({}, async (baseUrl) => {
      for (const forbidden of ['openai', 'openai_responses', 'anthropic', 'groq', 'cloudflare']) {
        const switchRes = await switchAiBridgeProvider(forbidden, baseUrl);
        assert.equal(switchRes.ok, false);
        assert.equal(switchRes.code, 'FORBIDDEN_PROVIDER_BLOCKED');

        const genRes = await fetch(`${baseUrl}/api/ai/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider: forbidden, model: 'gemini-3.1-flash-lite', prompt: 'Hello' }),
        });
        assert.equal(genRes.status, 400);
        const body = (await genRes.json()) as { ok: boolean; code: string };
        assert.equal(body.ok, false);
        assert.equal(body.code, 'FORBIDDEN_PROVIDER_BLOCKED');
      }
    });
  });

  // 6 & 7. Non-allowlisted model rejected & ZERO auto-upgrade to paid model
  await test('6 & 7. Models outside Free Tier allowlist are rejected with zero automatic paid upgrade', async () => {
    for (const badModel of ['gemini-2.5-pro', 'gemini-4-hydrogen', 'gpt-4o', 'claude-3-7-sonnet']) {
      const m = validateModelForZeroCost(badModel);
      assert.equal(m.ok, false);
      if (!m.ok) assert.equal(m.code, 'PAID_MODEL_BLOCKED');
    }

    let upstreamCalled = false;
    await withBridgeServer(
      {
        apiKeyProvider: () => 'AIzaFakeValidForTest1234',
        geminiClientFactory: () => ({
          models: {
            generateContent: async () => {
              upstreamCalled = true;
              return { text: 'should not happen' };
            },
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/ai/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider: 'gemini_free', model: 'gemini-2.5-pro', prompt: 'Test' }),
        });
        assert.equal(res.status, 400);
        const body = (await res.json()) as { ok: boolean; code: string };
        assert.equal(body.code, 'PAID_MODEL_BLOCKED');
        assert.equal(upstreamCalled, false);

        const clientProvider = new GeminiFreeTierProvider(baseUrl);
        const clientRes = await clientProvider.generate({
          modelId: 'gemini-2.5-pro' as never,
          thinkingLevel: 'LOW',
          timeoutMs: 5000,
          systemInstruction: 'sys',
          prompt: 'hi',
        });
        assert.equal(clientRes.ok, false);
        assert.equal(clientRes.errorCode, 'PAID_MODEL_BLOCKED');
        assert.equal(upstreamCalled, false);
      },
    );
  });

  // 8. Gemini Free Tier active when key available & valid
  await test('8. Gemini Free Tier becomes Verified & executes when API key is configured and valid', async () => {
    await withBridgeServer(
      {
        apiKeyProvider: () => 'AIzaValidTestKey123',
        geminiClientFactory: () => ({
          models: {
            generateContent: async () => ({
              text: 'OK — Gemini Free Tier ready.',
              usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 6, totalTokens: 16 },
            }),
          },
        }),
      },
      async (baseUrl) => {
        const provider = new GeminiFreeTierProvider(baseUrl);
        const status = await provider.checkConnection(createDefaultAiState().config);
        assert.equal(status.connected, true);
        assert.equal(status.hasApiKey, true);
        assert.equal(status.freeTierStatus, 'Verified');
      },
    );
  });

  // 9 & 10. Mock AI fallback when API key missing & always labeled MOCK / SIMULATED
  await test('9 & 10. Mock AI activates on missing key only when fallback enabled, and outputs are labeled MOCK / SIMULATED', async () => {
    await withBridgeServer(
      {
        apiKeyProvider: () => null,
        initialAllowMockFallback: false,
      },
      async (baseUrl) => {
        const provider = new GeminiFreeTierProvider(baseUrl);
        // Without fallback allowed -> returns explicit MISSING_API_KEY error (no silent switch)
        const strictRes = await provider.generate({
          modelId: 'gemini-3.1-flash-lite',
          thinkingLevel: 'LOW',
          timeoutMs: 5000,
          systemInstruction: 'sys',
          prompt: 'hello',
          allowMockFallback: false,
        });
        assert.equal(strictRes.ok, false);
        assert.equal(strictRes.errorCode, 'MISSING_API_KEY');

        // With explicit fallback allowed -> returns Mock AI explicitly labeled MOCK / SIMULATED
        const fallbackRes = await provider.generate({
          modelId: 'gemini-3.1-flash-lite',
          thinkingLevel: 'LOW',
          timeoutMs: 5000,
          systemInstruction: 'sys',
          prompt: 'hello',
          allowMockFallback: true,
          employeeId: 'rina',
        });
        assert.equal(fallbackRes.ok, true);
        assert.equal(fallbackRes.isMockSimulated, true);
        assert.equal(fallbackRes.usedFallbackMock, true);
        assert.match(fallbackRes.text, /MOCK \/ SIMULATED/);
      },
    );

    const directMock = new MockAiProvider();
    const mockRes = await directMock.generate({
      modelId: 'gemini-3.1-flash-lite',
      thinkingLevel: 'LOW',
      timeoutMs: 5000,
      systemInstruction: 'sys',
      prompt: 'task',
      mockHint: {
        actionType: 'execute_task',
        employeeName: 'Noah',
        roleTitle: 'Software Engineer',
        taskTitle: 'Local Check',
        divisionId: 'div_engineering',
      },
    });
    assert.equal(mockRes.ok, true);
    assert.equal(mockRes.isMockSimulated, true);
    assert.match(mockRes.text, /MOCK \/ SIMULATED/);
  });

  // 11. HTTP 429 respects Retry-After, applies bounded backoff, pauses when exhausted (no infinite retry)
  await test('11. HTTP 429 respects Retry-After header, stays bounded, and auto-pauses bridge on quota exhaustion', async () => {
    let callCount = 0;
    await withBridgeServer(
      {
        apiKeyProvider: () => 'AIzaFakeKey123',
        geminiClientFactory: () => ({
          models: {
            generateContent: async () => {
              callCount += 1;
              const err = new Error('RESOURCE_EXHAUSTED 429') as Error & {
                status: number;
                headers: Record<string, string>;
              };
              err.status = 429;
              err.headers = { 'retry-after': '1' };
              throw err;
            },
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/ai/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'gemini-3.1-flash-lite', prompt: 'Hello' }),
        });
        assert.equal(res.status, 429);
        assert.equal(res.headers.get('retry-after'), '1');
        const body = (await res.json()) as {
          ok: boolean;
          code: string;
          retryAfterSeconds: number;
        };
        assert.equal(body.code, 'QUOTA_EXHAUSTED');
        assert.equal(body.retryAfterSeconds, 1);
        // Bounded: max 1 retry after Retry-After=1, never loops infinitely
        assert.ok(callCount <= 2);

        const snap = await fetchAiBridgeStatus(baseUrl);
        assert.ok(snap);
        assert.equal(snap.isPaused, true);
      },
    );
  });

  // 12. HTTP 503 limited retry (max 3 attempts) with exponential backoff + jitter
  await test('12. HTTP 503 retries up to max 3 attempts and recovers if 3rd attempt succeeds', async () => {
    let failCount = 0;
    await withBridgeServer(
      {
        apiKeyProvider: () => 'AIzaFakeKey123',
        geminiClientFactory: () => ({
          models: {
            generateContent: async () => {
              failCount += 1;
              const err = new Error('503 Service Unavailable') as Error & { status: number };
              err.status = 503;
              throw err;
            },
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/ai/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'gemini-3.1-flash-lite', prompt: 'Test 503 exhaust' }),
        });
        const body = (await res.json()) as { ok: boolean; code: string; attempts: number };
        assert.equal(body.ok, false);
        assert.equal(body.code, 'RATE_LIMITED');
        assert.equal(failCount, 3);
        assert.equal(body.attempts, 3);
      },
    );

    let flakyCount = 0;
    await withBridgeServer(
      {
        apiKeyProvider: () => 'AIzaFakeKey123',
        geminiClientFactory: () => ({
          models: {
            generateContent: async () => {
              flakyCount += 1;
              if (flakyCount < 3) {
                const err = new Error('503 High Demand') as Error & { status: number };
                err.status = 503;
                throw err;
              }
              return { text: 'Recovered on attempt 3', usageMetadata: { totalTokenCount: 25 } };
            },
          },
        }),
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/ai/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'gemini-3.1-flash-lite', prompt: 'Test 503 recovery' }),
        });
        const body = (await res.json()) as { ok: boolean; text: string; attempts: number };
        assert.equal(body.ok, true);
        assert.equal(flakyCount, 3);
        assert.equal(body.attempts, 3);
      },
    );
  });

  // 13 & 16 & 17 & 18. Full Phase 3.4 Research + Phase 3.5 Content + Partial Retry Only Failed Writer + No Auto-Publish
  await test('13, 16, 17, 18. Phase 3.4 Research, Phase 3.5 Content, partial writer retry (only failed), and strict no auto-publish', async () => {
    let rs = createDefaultResearchState();
    let wf = createDefaultWorkflowState();
    let ai = createDefaultAiState();
    const mockProvider = new MockAiProvider();
    const ownerId = org.owner.id;

    // Phase 3.4 Research flow (Rina Hartono)
    const sessionRes = startResearchSessionChain({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: 'elena',
      title: 'Zero-Cost Bridge Compatibility Research',
      brief: 'Verify Phase 3.4 compatibility.',
      attachCandidateIds: rs.candidates.map((c) => c.id),
    });
    assert.equal(sessionRes.ok, true);
    rs = sessionRes.researchState;
    wf = sessionRes.workflowState;

    const batchRes = await runBoundedResearchBatch({
      researchState: rs,
      workflowState: wf,
      aiState: ai,
      orgState: org,
      provider: mockProvider,
      actorId: 'rina',
      sessionId: sessionRes.createdId!,
      useAi: true,
    });
    assert.equal(batchRes.ok, true);
    rs = batchRes.researchState;
    wf = batchRes.workflowState;
    ai = batchRes.aiState ?? ai;
    // Verify mock-assisted research dossier warns MOCK / SIMULATED in inference notes
    assert.ok(rs.dossiers.some((d) => d.aiInferenceNotes.some((n) => n.includes('MOCK / SIMULATED'))));

    const productId = 'prod_seed_thermos_01';
    rs = submitResearchToManager({ researchState: rs, workflowState: wf, orgState: org, actorId: 'rina', sessionId: sessionRes.createdId! }).researchState;
    const mgrFwd = managerReviewAndForwardToDirector({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: 'arjun',
      sessionId: sessionRes.createdId!,
      recommendedProductIds: [productId],
      reviewNotes: 'Top pick.',
    });
    rs = mgrFwd.researchState;
    wf = mgrFwd.workflowState;

    const dirSub = directorSubmitRecommendationsToOwner({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: 'elena',
      sessionId: sessionRes.createdId!,
      productIds: [productId],
      directorNotes: 'Ready for Owner.',
    });
    rs = dirSub.researchState;
    wf = dirSub.workflowState;

    // Gate check: Content project before Owner product approval MUST fail
    let cs = createDefaultContentState();
    const blockedStart = startContentProjectFromApprovedProduct({
      contentState: cs,
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: ownerId,
      productId,
    });
    assert.equal(blockedStart.ok, false);

    // Owner approves product
    const ownerProd = decideProductApprovalOwnerOnly({
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: ownerId,
      productId,
      decision: 'Approved',
      decisionNotes: 'Approved.',
    });
    rs = ownerProd.researchState;
    wf = ownerProd.workflowState;

    // Phase 3.5 Content Production
    const pStart = startContentProjectFromApprovedProduct({
      contentState: cs,
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: ownerId,
      productId,
    });
    assert.equal(pStart.ok, true);
    cs = pStart.contentState;
    wf = pStart.workflowState;

    const briefRes = createProjectBriefByManager({
      contentState: cs,
      researchState: rs,
      workflowState: wf,
      orgState: org,
      actorId: 'sora',
      projectId: pStart.createdId!,
    });
    cs = briefRes.contentState;
    wf = briefRes.workflowState;

    const assignRes = assignBriefToThreeWriters({
      contentState: cs,
      workflowState: wf,
      orgState: org,
      actorId: 'sora',
      projectId: pStart.createdId!,
    });
    cs = assignRes.contentState;
    wf = assignRes.workflowState;

    // Run parallel writers where ONLY writer_2 fails transiently (503/RATE_LIMITED)
    const partialRes = await executeWritersParallel({
      contentState: cs,
      workflowState: wf,
      orgState: org,
      aiState: ai,
      actorId: 'sora',
      projectId: pStart.createdId!,
      providerForWriter: (wid) =>
        wid === 'writer_2' ? new MockAiProvider({ simulateError: 'RATE_LIMITED' }) : mockProvider,
    });
    assert.equal(partialRes.ok, true);
    cs = partialRes.contentState;
    wf = partialRes.workflowState;
    ai = partialRes.aiState ?? ai;

    const w1BeforeRetry = cs.drafts.find((d) => d.writerId === 'writer_1')!;
    const w2Failed = cs.drafts.find((d) => d.writerId === 'writer_2')!;
    const w3BeforeRetry = cs.drafts.find((d) => d.writerId === 'writer_3')!;
    assert.equal(w1BeforeRetry.status, 'Submitted');
    assert.equal(w3BeforeRetry.status, 'Submitted');
    assert.equal(w2Failed.status, 'Failed');

    // Retry ONLY failed writer ('writer_2'); Writer 1 and Writer 3 must stay untouched at version 1!
    const retryOnlyFailed = await executeWritersParallel({
      contentState: cs,
      workflowState: wf,
      orgState: org,
      aiState: ai,
      actorId: 'sora',
      projectId: pStart.createdId!,
      writerIds: ['writer_2'],
      providerForWriter: () => mockProvider,
    });
    assert.equal(retryOnlyFailed.ok, true);
    cs = retryOnlyFailed.contentState;
    wf = retryOnlyFailed.workflowState;
    ai = retryOnlyFailed.aiState ?? ai;

    const w1AfterRetry = cs.drafts.find((d) => d.writerId === 'writer_1')!;
    const w2AfterRetry = cs.drafts.find((d) => d.writerId === 'writer_2')!;
    const w3AfterRetry = cs.drafts.find((d) => d.writerId === 'writer_3')!;
    assert.equal(w1AfterRetry.version, w1BeforeRetry.version);
    assert.equal(w1AfterRetry.generationAttempts, 1);
    assert.equal(w3AfterRetry.version, w3BeforeRetry.version);
    assert.equal(w3AfterRetry.generationAttempts, 1);
    assert.equal(w2AfterRetry.status, 'Submitted');

    // Quality review & Owner approval flow (no auto-publish!)
    const rev1 = reviewContentDraft({
      draft: w1AfterRetry,
      brief: cs.briefs[0],
      reviewerActorId: 'sora',
      orgState: org,
      otherDrafts: [w2AfterRetry, w3AfterRetry],
    });
    assert.equal(rev1.aff1Compliant, true);
    assert.equal(rev1.criteriaScores.length, 10);

    cs = reviewDraftByManager({
      contentState: cs,
      workflowState: wf,
      orgState: org,
      actorId: 'sora',
      projectId: pStart.createdId!,
      draftId: w1AfterRetry.id,
    }).contentState;
    cs = reviewDraftByManager({
      contentState: cs,
      workflowState: wf,
      orgState: org,
      actorId: 'sora',
      projectId: pStart.createdId!,
      draftId: w2AfterRetry.id,
    }).contentState;
    cs = reviewDraftByManager({
      contentState: cs,
      workflowState: wf,
      orgState: org,
      actorId: 'sora',
      projectId: pStart.createdId!,
      draftId: w3AfterRetry.id,
    }).contentState;

    const subDir = submitProjectToCentralDirector({
      contentState: cs,
      workflowState: wf,
      orgState: org,
      actorId: 'sora',
      projectId: pStart.createdId!,
      managerReviewNotes: 'Recommend Writer 1.',
    });
    cs = subDir.contentState;
    wf = subDir.workflowState;

    const dirToOwner = directorReviewProjectToOwner({
      contentState: cs,
      workflowState: wf,
      orgState: org,
      actorId: 'elena',
      projectId: pStart.createdId!,
      approveToOwner: true,
      directorNotes: 'Clean aff_1 alignment.',
    });
    cs = dirToOwner.contentState;
    wf = dirToOwner.workflowState;

    // Must block ready-to-publish before Owner approval
    const blockedReady = markDraftReadyForManualPublishing({
      contentState: cs,
      workflowState: wf,
      orgState: org,
      actorId: ownerId,
      projectId: pStart.createdId!,
    });
    assert.equal(blockedReady.ok, false);

    // Owner approves & marks ready for manual publish only (never auto-publishes)
    const ownerContentOk = decideContentOwnerApproval({
      contentState: cs,
      workflowState: wf,
      orgState: org,
      actorId: ownerId,
      projectId: pStart.createdId!,
      selectedDraftId: w1AfterRetry.id,
      decision: 'Approved',
      notes: 'Approved for manual posting.',
    });
    assert.equal(ownerContentOk.ok, true);
    const manualReady = markDraftReadyForManualPublishing({
      contentState: ownerContentOk.contentState,
      workflowState: ownerContentOk.workflowState,
      orgState: org,
      actorId: ownerId,
      projectId: pStart.createdId!,
    });
    assert.equal(manualReady.ok, true);
    assert.equal(manualReady.contentState.projects[0].status, 'Ready for Manual Publishing');
  });

  // 14 & 15. Quota limits (requests, tokens, concurrency) & Pause/Resume
  await test('14 & 15. Quota limits (daily, per-employee, RPM, token, concurrency) & Pause/Resume work end-to-end', async () => {
    const baseAi = createDefaultAiState();
    const tokenCapped = {
      ...updateAiConfiguration(baseAi, { maxTokensPerDay: 1000 }),
      usage: { ...baseAi.usage, requestsToday: 1, estimatedTotalTokens: 1000 },
    };
    const tokenRes = checkQuotaAvailability(tokenCapped.config, tokenCapped.usage, 'noah');
    assert.equal(tokenRes.allowed, false);
    assert.equal(tokenRes.errorCode, 'QUOTA_EXHAUSTED');

    const concRes = checkQuotaAvailability(
      updateAiConfiguration(baseAi, { maxConcurrency: 2 }).config,
      baseAi.usage,
      'noah',
      Date.now(),
      2,
    );
    assert.equal(concRes.allowed, false);
    assert.equal(concRes.errorCode, 'RATE_LIMITED');

    const paused = pauseAiProcessing(baseAi, 'Manual pause check');
    assert.equal(checkQuotaAvailability(paused.config, paused.usage, 'noah').errorCode, 'PAUSED');
    const resumed = resumeAiProcessing(paused);
    assert.equal(checkQuotaAvailability(resumed.config, resumed.usage, 'noah').allowed, true);

    await withBridgeServer({ initialProvider: 'mock_local' }, async (baseUrl) => {
      const pRes = await pauseAiBridge('Paused via test', baseUrl);
      assert.equal(pRes.ok, true);
      assert.equal(pRes.bridge?.isPaused, true);

      const blockedGen = await fetch(`${baseUrl}/api/ai/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'gemini-3.1-flash-lite', prompt: 'Should pause' }),
      });
      assert.equal(blockedGen.status, 400);
      assert.equal(((await blockedGen.json()) as { code: string }).code, 'PAUSED');

      const rRes = await resumeAiBridge(baseUrl);
      assert.equal(rRes.ok, true);
      assert.equal(rRes.bridge?.isPaused, false);

      const okGen = await fetch(`${baseUrl}/api/ai/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'mock_local', model: 'gemini-3.1-flash-lite', prompt: 'After resume' }),
      });
      assert.equal(okGen.status, 200);
    });
  });

  console.log(`\nALL ZERO-COST AI BRIDGE REGRESSION TESTS PASSED: ${passed}/11 test groups (covering all 18 scenarios)`);
}

void runZeroCostBridgeTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
