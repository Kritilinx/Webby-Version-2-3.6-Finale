import assert from 'node:assert/strict';
import { createDefaultOrganizationState } from '../../organization/data/defaultOrganization';
import { reconcileOrganizationHierarchy } from '../../organization/logic/organizationService';
import { OfficeSimulationEngine } from '../../simulation/engine/simulationEngine';
import { createDefaultWorkflowState } from '../../workflow/data/defaultWorkflow';
import {
  attemptPublishTask,
  createTask,
  decideApproval,
  requestApproval,
  reviewTaskSubmission,
  transitionTaskStatus,
} from '../../workflow/logic/workflowService';
import { createDefaultAiState } from '../data/defaultAiState';
import {
  executeTaskWithAi,
  processAiQueueBatch,
  runDirectorPlanWithAi,
  runManagerBreakdownWithAi,
  runManagerReviewDraftWithAi,
} from '../logic/aiWorkflowExecutor';
import { buildEmployeeContextPacket, formatContextPacketPrompt } from '../logic/contextManager';
import { buildAiEmployeeSystemPrompt, createAiEmployeeRuntime } from '../logic/employeeRuntime';
import { resumeAiProcessing, updateAiConfiguration } from '../logic/quotaManager';
import { assertFreeTierModel } from '../providers/aiProvider';
import { MockAiProvider } from '../providers/mockAiProvider';
import { loadAiStateSync, persistAiState } from '../storage/aiStorage';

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

async function runAllAiTests(): Promise<void> {
  let passed = 0;
  const test = async (name: string, fn: () => void | Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  const org = reconcileOrganizationHierarchy(createDefaultOrganizationState());
  const ownerId = org.owner.id;
  const directorId = 'elena';
  const engMgrId = 'liam';
  const engEmpId = 'noah';
  const opsEmpId = 'clara';
  const creativeMgrId = 'sora';

  // 1. Dynamic distinct systemPrompt per employee + shared free-tier model enforcement
  await test('1. Distinct dynamic systemPrompt generated per employee and shared free-tier model enforced', () => {
    const ai = createDefaultAiState();
    const elena = org.employees.find((e) => e.id === directorId)!;
    const noah = org.employees.find((e) => e.id === engEmpId)!;
    const sora = org.employees.find((e) => e.id === creativeMgrId)!;

    const pElena = buildAiEmployeeSystemPrompt(elena, org);
    const pNoah = buildAiEmployeeSystemPrompt(noah, org);
    const pSora = buildAiEmployeeSystemPrompt(sora, org);

    assert.notEqual(pElena, pNoah);
    assert.notEqual(pNoah, pSora);
    assert.match(pNoah, new RegExp(noah.name));
    assert.match(pNoah, /Engineering & Systems/);
    assert.match(pSora, /Creative & Content Studio/);

    // Verify editing workInstructions dynamically changes systemPrompt
    const modifiedNoah = { ...noah, workInstructions: 'CUSTOM DIRECTIVE ALPHA-99' };
    assert.match(buildAiEmployeeSystemPrompt(modifiedNoah, org), /CUSTOM DIRECTIVE ALPHA-99/);

    // Verify paid and unverified models cannot be selected via runtime or config
    const rNoah = createAiEmployeeRuntime(noah, org, ai.config);
    assert.equal(rNoah.executionConfiguration.modelId, 'gemini-3.1-flash-lite');
    assert.equal(rNoah.executionConfiguration.canApproveFinalGates, false);
    assert.equal(assertFreeTierModel('gemini-4-neon'), 'gemini-3.1-flash-lite');
    assert.equal(assertFreeTierModel('gemini-4-hydrogen'), 'gemini-3.1-flash-lite');
  });

  // 2. Context isolation across divisions + verified vs unverified knowledge marking
  await test('2. Employee context packet isolates division tasks & working memory and marks verified vs unverified knowledge', () => {
    const wf = createDefaultWorkflowState();
    const ai = createDefaultAiState();

    // Find a task belonging to div_operations / Clara
    const claraTask = wf.tasks.find((t) => t.assignedTo === opsEmpId)!;
    assert.ok(claraTask);

    // Noah (div_engineering employee) MUST be blocked from building context for Clara's Operations task
    const crossDivCtx = buildEmployeeContextPacket(org, wf, ai, engEmpId, claraTask.taskId);
    assert.equal(crossDivCtx.ok, false);
    assert.match(crossDivCtx.error ?? '', /Permission isolation/i);

    // Noah CAN build context for his own Engineering task, and ONLY sees his own working memory
    const noahTask = wf.tasks.find((t) => t.assignedTo === engEmpId)!;
    assert.ok(noahTask);
    const noahCtx = buildEmployeeContextPacket(org, wf, ai, engEmpId, noahTask.taskId);
    assert.equal(noahCtx.ok, true);
    assert.ok(noahCtx.packet);
    assert.ok(noahCtx.packet.workingMemory.every((m) => m.employeeId === engEmpId));
    assert.ok(!noahCtx.packet.workingMemory.some((m) => m.employeeId === creativeMgrId));

    // Verify Central Director CAN see company knowledge including unverified Research notes, clearly tagged
    const dirCtx = buildEmployeeContextPacket(org, wf, ai, directorId, noahTask.taskId);
    assert.equal(dirCtx.ok, true);
    const formatted = formatContextPacketPrompt(dirCtx.packet!, 'execute_task');
    assert.match(formatted, /\[VERIFIED\]/);
    assert.match(formatted, /\[UNVERIFIED HYPOTHESIS/);
  });

  // 3. Role permissions remain enforced during AI execution, Director plan, and Manager breakdown
  await test('3. Role permissions remain strictly enforced for AI actions', async () => {
    const wf = createDefaultWorkflowState();
    const ai = createDefaultAiState();
    const provider = new MockAiProvider();
    const opsTask = wf.tasks.find((t) => t.assignedTo === opsEmpId)!;

    // Cross-division manager (Liam, Engineering) cannot trigger AI execution for Clara (Operations)
    const crossRun = await executeTaskWithAi({
      orgState: org,
      workflowState: wf,
      aiState: ai,
      provider,
      triggeredByActorId: engMgrId,
      taskId: opsTask.taskId,
    });
    assert.equal(crossRun.ok, false);
    assert.match(crossRun.error ?? '', /Permission denied|Authorization denied/i);

    // Regular employee cannot trigger AI Director Planning
    const empDirectorAttempt = await runDirectorPlanWithAi({
      orgState: org,
      workflowState: wf,
      aiState: ai,
      provider,
      triggeredByActorId: engEmpId,
      taskId: opsTask.taskId,
    });
    assert.equal(empDirectorAttempt.ok, false);
    assert.match(empDirectorAttempt.error ?? '', /only Owner or Central Director/i);

    // Operations employee cannot trigger Engineering Manager subtask breakdown
    const noahTask = wf.tasks.find((t) => t.assignedTo === engEmpId)!;
    const unauthBreakdown = await runManagerBreakdownWithAi({
      orgState: org,
      workflowState: wf,
      aiState: ai,
      provider,
      triggeredByActorId: opsEmpId,
      taskId: noahTask.taskId,
    });
    assert.equal(unauthBreakdown.ok, false);
    assert.match(unauthBreakdown.error ?? '', /Authorization denied/i);
  });

  // 4. AI submits progress + work result cleanly to Under Review & CANNOT self-approve
  await test('4. AI submits deliverable to Under Review and cannot self-approve', async () => {
    let wf = createDefaultWorkflowState();
    const ai = createDefaultAiState();
    const provider = new MockAiProvider();

    const created = createTask(wf, org, engMgrId, {
      title: 'Implement Rp0 Cache Helper',
      description: 'Build deterministic cache helper.',
      taskType: 'general_operation',
      divisionId: 'div_engineering',
      assignedTo: engEmpId,
      priority: 'High',
      expectedOutput: 'Cache utility implementation report.',
    });
    assert.equal(created.ok, true);
    wf = created.state;
    const taskId = created.createdId!;

    const outcome = await executeTaskWithAi({
      orgState: org,
      workflowState: wf,
      aiState: ai,
      provider,
      triggeredByActorId: engEmpId,
      taskId,
    });

    assert.equal(outcome.ok, true);
    const updatedTask = outcome.workflowState.tasks.find((t) => t.taskId === taskId)!;
    assert.equal(updatedTask.status, 'Under Review');
    assert.equal(updatedTask.progress, 100);
    assert.ok(updatedTask.result.includes('Noah'));
    assert.equal(updatedTask.publicationApproved, false);
    assert.equal(updatedTask.isPublished, false);
    assert.equal(outcome.aiState.employeeStatuses[engEmpId], 'awaiting_review');
    assert.ok(outcome.aiState.usage.successfulRequests === 1);
    assert.ok(outcome.aiState.usage.estimatedTotalTokens > 0);

    // Even if AI supervisor pre-review note is drafted, task CANNOT self-approve or become Approved automatically
    const selfReviewBlocked = reviewTaskSubmission(
      outcome.workflowState,
      org,
      engEmpId,
      taskId,
      'Approved',
      'Self approve attempt',
    );
    assert.equal(selfReviewBlocked.ok, false);
    assert.match(selfReviewBlocked.error ?? '', /cannot review|Self-approval/i);

    const draftNote = await runManagerReviewDraftWithAi({
      orgState: org,
      workflowState: outcome.workflowState,
      aiState: outcome.aiState,
      provider,
      triggeredByActorId: engMgrId,
      taskId,
    });
    assert.equal(draftNote.ok, true);
    const stillUnderReview = draftNote.workflowState.tasks.find((t) => t.taskId === taskId)!;
    assert.equal(stillUnderReview.status, 'Under Review');
  });

  // 5. AI cannot bypass Owner Product Approval or publish without Owner Publication Approval
  await test('5. AI respects Owner Product Approval gate and cannot publish without Owner sign-off', async () => {
    let wf = createDefaultWorkflowState();
    const ai = createDefaultAiState();
    const provider = new MockAiProvider();

    // Content production task WITHOUT Owner product approval must block AI execution before spending tokens
    const prodTask = createTask(wf, org, ownerId, {
      title: 'Produce Launch Video Script',
      description: 'Content production needing product approval.',
      taskType: 'content_production',
      divisionId: 'div_creative',
      assignedTo: creativeMgrId,
      priority: 'High',
      expectedOutput: 'Approved video script.',
    });
    assert.equal(prodTask.ok, true);
    wf = prodTask.state;

    const blockedAi = await executeTaskWithAi({
      orgState: org,
      workflowState: wf,
      aiState: ai,
      provider,
      triggeredByActorId: ownerId,
      taskId: prodTask.createdId!,
    });
    assert.equal(blockedAi.ok, false);
    assert.match(blockedAi.error ?? '', /Owner must approve the product concept/i);
    assert.equal(blockedAi.aiState.usage.totalRequests, 0);

    // Editorial task executed by AI still cannot be published without Owner publication approval
    const edTask = createTask(wf, org, directorId, {
      title: 'Weekly Product Journal Draft',
      description: 'Write editorial article.',
      taskType: 'editorial_writing',
      divisionId: 'div_creative',
      assignedTo: creativeMgrId,
      priority: 'Normal',
      expectedOutput: 'Editorial article draft.',
    });
    wf = edTask.state;
    const execEd = await executeTaskWithAi({
      orgState: org,
      workflowState: wf,
      aiState: ai,
      provider,
      triggeredByActorId: creativeMgrId,
      taskId: edTask.createdId!,
    });
    assert.equal(execEd.ok, true);

    // Director approves review -> Approved -> Completed, yet publication MUST remain blocked until Owner approves content_publication
    const dirApprove = reviewTaskSubmission(
      execEd.workflowState,
      org,
      directorId,
      edTask.createdId!,
      'Approved',
      'Editorial structure verified by Director.',
    );
    assert.equal(dirApprove.ok, true);
    const dirComplete = transitionTaskStatus(
      dirApprove.state,
      org,
      directorId,
      edTask.createdId!,
      'Completed',
      'Work completed pending Owner publication approval.',
    );
    assert.equal(dirComplete.ok, true);
    const blockedPublish = attemptPublishTask(dirComplete.state, org, directorId, edTask.createdId!);
    assert.equal(blockedPublish.ok, false);
    assert.match(blockedPublish.error ?? '', /Owner publication approval/i);

    // After Owner explicit publication approval, publishing succeeds
    const reqPub = requestApproval(blockedPublish.state, org, directorId, {
      taskId: edTask.createdId!,
      type: 'content_publication',
      summary: 'Ready for Owner publication sign-off.',
    });
    assert.equal(reqPub.ok, true);
    const ownerOk = decideApproval(reqPub.state, org, ownerId, reqPub.createdId!, 'Approved', 'Approved for release.');
    assert.equal(ownerOk.ok, true);
    const nowPub = attemptPublishTask(ownerOk.state, org, directorId, edTask.createdId!);
    assert.equal(nowPub.ok, true);
    assert.equal(nowPub.state.tasks.find((t) => t.taskId === edTask.createdId!)?.isPublished, true);
  });

  // 6. AI Central Director Plan & Division Manager Subtask Breakdown create real legal Workflow tasks
  await test('6. AI Director plan & Manager breakdown create legal division tasks and subtasks', async () => {
    let wf = createDefaultWorkflowState();
    const ai = createDefaultAiState();
    const provider = new MockAiProvider();

    const masterTask = createTask(wf, org, ownerId, {
      title: 'Q3 Zero-Cost Workflow Initiative',
      description: 'Owner strategic initiative for divisions.',
      taskType: 'general_operation',
      divisionId: null,
      assignedTo: directorId,
      priority: 'High',
      expectedOutput: 'Cross-division deliverables.',
    });
    assert.equal(masterTask.ok, true);
    wf = masterTask.state;

    const dirPlan = await runDirectorPlanWithAi({
      orgState: org,
      workflowState: wf,
      aiState: ai,
      provider,
      triggeredByActorId: ownerId,
      taskId: masterTask.createdId!,
    });
    assert.equal(dirPlan.ok, true);
    assert.ok((dirPlan.createdTaskIds?.length ?? 0) >= 1);

    const firstDivTaskId = dirPlan.createdTaskIds![0];
    const mgrBreakdown = await runManagerBreakdownWithAi({
      orgState: org,
      workflowState: dirPlan.workflowState,
      aiState: dirPlan.aiState,
      provider,
      triggeredByActorId: directorId,
      taskId: firstDivTaskId,
    });
    assert.equal(mgrBreakdown.ok, true);
    assert.ok((mgrBreakdown.createdTaskIds?.length ?? 0) >= 1);
  });

  // 7. API failure does NOT corrupt TaskRecord
  await test('7. API timeout / error does not corrupt TaskRecord status or deliverables', async () => {
    let wf = createDefaultWorkflowState();
    const ai = createDefaultAiState();
    const failingProvider = new MockAiProvider({ simulateError: 'TIMEOUT' });

    const created = createTask(wf, org, engMgrId, {
      title: 'Resilience Test Task',
      description: 'Ensure failed Gemini call leaves task untouched.',
      taskType: 'general_operation',
      divisionId: 'div_engineering',
      assignedTo: engEmpId,
      priority: 'Normal',
      expectedOutput: 'Verified resilience.',
    });
    wf = created.state;
    const taskId = created.createdId!;
    const beforeSnapshot = JSON.stringify(wf.tasks.find((t) => t.taskId === taskId));

    const res = await executeTaskWithAi({
      orgState: org,
      workflowState: wf,
      aiState: ai,
      provider: failingProvider,
      triggeredByActorId: engEmpId,
      taskId,
    });

    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'TIMEOUT');
    assert.equal(JSON.stringify(res.workflowState.tasks.find((t) => t.taskId === taskId)), beforeSnapshot);
    assert.equal(res.aiState.employeeStatuses[engEmpId], 'failed');
    assert.equal(res.aiState.usage.errorCount, 1);
  });

  // 8. Quota exhaustion stops processing, pauses AI, and queues requests cleanly
  await test('8. Quota exhaustion stops AI requests, pauses system, and queues tasks for later resume', async () => {
    let wf = createDefaultWorkflowState();
    let ai = updateAiConfiguration(createDefaultAiState(), { maxRequestsPerDay: 1 });
    const provider = new MockAiProvider();

    const t1 = createTask(wf, org, engMgrId, {
      title: 'Task One Within Cap',
      description: 'Uses 1st daily request.',
      taskType: 'general_operation',
      divisionId: 'div_engineering',
      assignedTo: engEmpId,
      priority: 'Normal',
      expectedOutput: 'Output 1',
    });
    wf = t1.state;
    const t2 = createTask(wf, org, engMgrId, {
      title: 'Task Two Exceeding Cap',
      description: 'Should be queued and trigger pause.',
      taskType: 'general_operation',
      divisionId: 'div_engineering',
      assignedTo: engEmpId,
      priority: 'Normal',
      expectedOutput: 'Output 2',
    });
    wf = t2.state;

    const r1 = await executeTaskWithAi({
      orgState: org,
      workflowState: wf,
      aiState: ai,
      provider,
      triggeredByActorId: engEmpId,
      taskId: t1.createdId!,
    });
    assert.equal(r1.ok, true);
    wf = r1.workflowState;
    ai = r1.aiState;

    const r2 = await executeTaskWithAi({
      orgState: org,
      workflowState: wf,
      aiState: ai,
      provider,
      triggeredByActorId: engEmpId,
      taskId: t2.createdId!,
    });
    assert.equal(r2.ok, false);
    assert.equal(r2.queued, true);
    assert.equal(r2.errorCode, 'QUOTA_EXHAUSTED');
    assert.equal(r2.aiState.config.isPaused, true);
    assert.equal(r2.aiState.queue.length, 1);
    assert.equal(r2.aiState.employeeStatuses[engEmpId], 'waiting_quota');

    // Also test upstream 429 QUOTA_EXHAUSTED error auto-pause
    const exhaustedProvider = new MockAiProvider({ simulateError: 'QUOTA_EXHAUSTED' });
    const unlockedAi = resumeAiProcessing(updateAiConfiguration(r2.aiState, { maxRequestsPerDay: 50 }));
    const r3 = await executeTaskWithAi({
      orgState: org,
      workflowState: r2.workflowState,
      aiState: unlockedAi,
      provider: exhaustedProvider,
      triggeredByActorId: engEmpId,
      taskId: t2.createdId!,
    });
    assert.equal(r3.ok, false);
    assert.equal(r3.aiState.config.isPaused, true);
    assert.equal(r3.aiState.usage.quotaExhaustedHits, 1);

    // Raise cap & resume -> process queue drains pending item cleanly with MockAiProvider
    const resumed = resumeAiProcessing(updateAiConfiguration(r2.aiState, { maxRequestsPerDay: 10 }));
    const drained = await processAiQueueBatch({
      orgState: org,
      workflowState: r2.workflowState,
      aiState: resumed,
      provider,
    });
    assert.equal(drained.processedCount, 1);
    assert.equal(drained.aiState.queue.length, 0);
    assert.equal(drained.workflowState.tasks.find((t) => t.taskId === t2.createdId!)?.status, 'Under Review');
  });

  // 9. MockAiProvider works end-to-end offline + 3D simulation reflects AI status safely
  await test('9. MockAiProvider works offline without API key & 3D simulation reflects AI statuses cleanly', async () => {
    const wf = createDefaultWorkflowState();
    const ai = createDefaultAiState();
    const provider = new MockAiProvider();
    const conn = await provider.checkConnection(ai.config);
    assert.equal(conn.connected, true);

    const engine = new OfficeSimulationEngine(org);
    engine.syncWithTasks(wf.tasks);
    engine.syncWithAiStatuses({ [engEmpId]: 'thinking', [opsEmpId]: 'waiting_quota' });
    engine.step(0.1);
    const snaps = engine.getSnapshots();
    const noahSnap = snaps.find((s) => s.id === engEmpId)!;
    const claraSnap = snaps.find((s) => s.id === opsEmpId)!;
    assert.equal(noahSnap.aiStatus, 'thinking');
    assert.match(noahSnap.currentActivity, /AI thinking/i);
    assert.equal(claraSnap.aiStatus, 'waiting_quota');
    assert.match(claraSnap.currentActivity, /Waiting AI quota/i);
  });

  // 10. AI state persistence round-trip
  await test('10. AI configuration, usage, executions, working memories, and queue persist cleanly', () => {
    createMockWindowStorage();
    let ai = createDefaultAiState();
    ai = updateAiConfiguration(ai, {
      providerKind: 'mock_local',
      modelId: 'gemini-3.1-flash-lite',
      thinkingLevel: 'MEDIUM',
    });
    ai = {
      ...ai,
      employeeStatuses: { [engEmpId]: 'thinking' },
    };
    persistAiState(ai);

    const reloaded = loadAiStateSync();
    assert.equal(reloaded.config.providerKind, 'mock_local');
    assert.equal(reloaded.config.modelId, 'gemini-3.1-flash-lite');
    assert.equal(reloaded.config.thinkingLevel, 'MEDIUM');
    // Transient thinking status resets safely to idle on fresh load
    assert.equal(reloaded.employeeStatuses[engEmpId], 'idle');
    assert.ok(reloaded.workingMemories.length >= 3);
    assert.ok(reloaded.companyKnowledge.length >= 3);
  });

  console.log(`\nALL PHASE 3.3 AI INTEGRATION TESTS PASSED: ${passed}/10`);
}

void runAllAiTests().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
