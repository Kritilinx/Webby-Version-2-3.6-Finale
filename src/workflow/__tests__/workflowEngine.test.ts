import assert from 'node:assert/strict';
import { createDefaultOrganizationState } from '../../organization/data/defaultOrganization';
import { reconcileOrganizationHierarchy } from '../../organization/logic/organizationService';
import { createDefaultWorkflowState } from '../data/defaultWorkflow';
import { getVisibleTasks } from '../logic/permissions';
import {
  acceptAssignedTask,
  assignTask,
  attemptPublishTask,
  cancelTask,
  createTask,
  decideApproval,
  filterActivityLogs,
  getTaskMessages,
  getTaskSubtasks,
  postTaskMessage,
  rejectAssignedTask,
  requestApproval,
  reviewTaskSubmission,
  submitTaskProgress,
  submitTaskResult,
  transitionTaskStatus,
} from '../logic/workflowService';
import { isStatusTransitionAllowed } from '../logic/workflowTransitions';
import { loadWorkflowSync, persistWorkflowState } from '../storage/workflowStorage';
import { OfficeSimulationEngine } from '../../simulation/engine/simulationEngine';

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

function runAllTests(): void {
  let passed = 0;
  const test = (name: string, fn: () => void) => {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  const org = reconcileOrganizationHierarchy(createDefaultOrganizationState());
  const ownerId = org.owner.id; // 'owner_primary'
  const directorId = 'elena'; // Central Director
  const engMgrId = 'liam'; // div_engineering Manager
  const opsMgrId = 'maya'; // div_operations Manager
  const engEmpId = 'noah'; // div_engineering Employee
  const opsEmpId = 'clara'; // div_operations Employee

  // 1. Role permissions & Task assignment
  test('Role permissions: Employee cannot create or assign tasks', () => {
    const wf = createDefaultWorkflowState();
    const res = createTask(wf, org, engEmpId, {
      title: 'Unauthorized Employee Task',
      description: 'Should be blocked',
      taskType: 'general_operation',
      divisionId: 'div_engineering',
      assignedTo: engEmpId,
      priority: 'Normal',
      expectedOutput: 'None',
    });
    assert.equal(res.ok, false);
    assert.match(res.error ?? '', /Employees cannot create/i);
  });

  test('Role permissions: Division Manager cannot assign outside own division or upward', () => {
    const wf = createDefaultWorkflowState();
    const crossDiv = createTask(wf, org, engMgrId, {
      title: 'Cross Division Attempt',
      description: 'Eng manager trying to create in Ops',
      taskType: 'general_operation',
      divisionId: 'div_operations',
      assignedTo: opsEmpId,
      priority: 'Normal',
      expectedOutput: 'Blocked',
    });
    assert.equal(crossDiv.ok, false);

    const upward = assignTask(wf, org, engMgrId, 'task_eng_workflow_schema', directorId);
    assert.equal(upward.ok, false);
    assert.match(upward.error ?? '', /cannot assign tasks to Central Director or Owner/i);
  });

  test('Role permissions: Owner & Central Director can create and assign across divisions', () => {
    let wf = createDefaultWorkflowState();
    const ownerCreate = createTask(wf, org, ownerId, {
      title: 'Owner Strategic Brief',
      description: 'Direct instruction from Owner to Director',
      taskType: 'general_operation',
      divisionId: null,
      assignedTo: directorId,
      priority: 'High',
      expectedOutput: 'Executive plan',
    });
    assert.equal(ownerCreate.ok, true);
    wf = ownerCreate.state;

    const dirCreate = createTask(wf, org, directorId, {
      title: 'Director Cross-Division Audit',
      description: 'Assigned to Operations Manager',
      taskType: 'division_coordination',
      divisionId: 'div_operations',
      assignedTo: opsMgrId,
      priority: 'Normal',
      expectedOutput: 'Ops summary',
    });
    assert.equal(dirCreate.ok, true);
  });

  test('Division Manager can reject Central Director task with mandatory reason', () => {
    let wf = createDefaultWorkflowState();
    const created = createTask(wf, org, directorId, {
      title: 'Verify Ops Schedule',
      description: 'Check studio hours',
      taskType: 'division_coordination',
      divisionId: 'div_operations',
      assignedTo: opsMgrId,
      priority: 'Normal',
      expectedOutput: 'Confirmed roster',
    });
    assert.equal(created.ok, true);
    wf = created.state;
    const taskId = created.createdId!;

    const missingReason = rejectAssignedTask(wf, org, opsMgrId, taskId, '   ');
    assert.equal(missingReason.ok, false);

    const rejected = rejectAssignedTask(wf, org, opsMgrId, taskId, 'Insufficient capacity this sprint');
    assert.equal(rejected.ok, true);
    const updatedTask = rejected.state.tasks.find((t) => t.taskId === taskId)!;
    assert.equal(updatedTask.status, 'Rejected');
  });

  // 2. Task visibility
  test('Task visibility strictly scopes Manager to own division and Employee to own assignments', () => {
    const wf = createDefaultWorkflowState();
    const ownerVisible = getVisibleTasks(org, ownerId, wf.tasks);
    const dirVisible = getVisibleTasks(org, directorId, wf.tasks);
    const engMgrVisible = getVisibleTasks(org, engMgrId, wf.tasks);
    const opsEmpVisible = getVisibleTasks(org, opsEmpId, wf.tasks);

    assert.equal(ownerVisible.length, wf.tasks.length);
    assert.equal(dirVisible.length, wf.tasks.length);
    assert.ok(engMgrVisible.every((t) => t.divisionId === 'div_engineering'));
    assert.ok(opsEmpVisible.every((t) => t.assignedTo === opsEmpId || t.createdBy === opsEmpId));
    assert.equal(opsEmpVisible.some((t) => t.taskId === 'task_eng_sub_audit_ui'), false);
  });

  // 3. Status transitions validation
  test('Workflow state machine blocks illegal status transitions', () => {
    assert.equal(isStatusTransitionAllowed('Draft', 'Completed'), false);
    assert.equal(isStatusTransitionAllowed('Assigned', 'Approved'), false);
    assert.equal(isStatusTransitionAllowed('In Progress', 'Completed'), false);
    assert.equal(isStatusTransitionAllowed('Rejected', 'Completed'), false);
    assert.equal(isStatusTransitionAllowed('Failed', 'Approved'), false);
    assert.equal(isStatusTransitionAllowed('Under Review', 'Approved'), true);
    assert.equal(isStatusTransitionAllowed('Approved', 'Completed'), true);

    let wf = createDefaultWorkflowState();
    const created = createTask(wf, org, engMgrId, {
      title: 'Check Status Rules',
      description: 'Draft task',
      taskType: 'engineering_build',
      divisionId: 'div_engineering',
      assignedTo: engEmpId,
      priority: 'Normal',
      expectedOutput: 'Output',
      asDraft: true,
    });
    assert.equal(created.ok, true);
    wf = created.state;
    const taskId = created.createdId!;

    const illegal = transitionTaskStatus(wf, org, engMgrId, taskId, 'Completed', 'Skipping workflow');
    assert.equal(illegal.ok, false);
    assert.match(illegal.error ?? '', /Illegal status transition/i);
  });

  // 4. Anti-self-approval
  test('Self-approval is strictly forbidden across Employees, Managers, and Director', () => {
    let wf = createDefaultWorkflowState();
    // Submit Noah's subtask for review
    const subRes = submitTaskResult(wf, org, engEmpId, 'task_eng_sub_audit_ui', 'Finished DB migration');
    assert.equal(subRes.ok, true);
    wf = subRes.state;

    // Noah tries to approve his own submission -> blocked!
    const selfApproveEmp = reviewTaskSubmission(wf, org, engEmpId, 'task_eng_sub_audit_ui', 'Approved', 'Looks great to me');
    assert.equal(selfApproveEmp.ok, false);

    // Even if Manager assigns task to himself and submits it, Manager cannot self-approve!
    const mgrSelfTask = createTask(wf, org, directorId, {
      title: 'Manager Personal Spec',
      description: 'Assigned to Liam directly',
      taskType: 'engineering_build',
      divisionId: 'div_engineering',
      assignedTo: engMgrId,
      priority: 'Normal',
      expectedOutput: 'Spec doc',
    });
    assert.equal(mgrSelfTask.ok, true);
    wf = mgrSelfTask.state;
    const tid = mgrSelfTask.createdId!;
    wf = acceptAssignedTask(wf, org, engMgrId, tid).state;
    wf = submitTaskResult(wf, org, engMgrId, tid, 'Self-written spec').state;

    const mgrSelfApprove = reviewTaskSubmission(wf, org, engMgrId, tid, 'Approved', 'Self OK');
    assert.equal(mgrSelfApprove.ok, false);
    assert.match(mgrSelfApprove.error ?? '', /Self-approval is forbidden/i);

    // Central Director CAN review Liam's submission cleanly
    const dirApprove = reviewTaskSubmission(wf, org, directorId, tid, 'Approved', 'Verified by Director');
    assert.equal(dirApprove.ok, true);
  });

  // 5. Approval permissions & Owner-only gates
  test('Only Owner can grant Product Approval and Content Publication Approval', () => {
    const wf = createDefaultWorkflowState();
    const pendingProductAprId = 'apr_product_planner_01';

    const byDirector = decideApproval(wf, org, directorId, pendingProductAprId, 'Approved', 'Director tries approving');
    assert.equal(byDirector.ok, false);
    assert.match(byDirector.error ?? '', /Only the Owner can grant/i);

    const byManager = decideApproval(wf, org, opsMgrId, pendingProductAprId, 'Approved', 'Manager tries approving');
    assert.equal(byManager.ok, false);

    const byEmployee = decideApproval(wf, org, opsEmpId, pendingProductAprId, 'Approved', 'Employee tries approving');
    assert.equal(byEmployee.ok, false);

    const byOwner = decideApproval(wf, org, ownerId, pendingProductAprId, 'Approved', 'Owner approves product concept');
    assert.equal(byOwner.ok, true);
    const updatedApr = byOwner.state.approvals.find((a) => a.id === pendingProductAprId)!;
    assert.equal(updatedApr.status, 'Approved');
    assert.equal(updatedApr.decidedByTier, 'owner');
  });

  // 6. Content production gate + No publish without Owner approval even if Completed
  test('Completed status does NOT authorize publication without Owner approval; content production requires Owner product approval', () => {
    let wf = createDefaultWorkflowState();
    // Seeded task_creative_editorial_draft is already Completed operationally, but publicationApproved = false!
    const blockedPub = attemptPublishTask(wf, org, directorId, 'task_creative_editorial_draft');
    assert.equal(blockedPub.ok, false);
    assert.match(blockedPub.error ?? '', /"Completed" status alone does not authorize publishing/i);
    // Blocked attempt must be audited in activityLogs
    wf = blockedPub.state;
    assert.equal(wf.activityLogs[0].activityType, 'publication_blocked');

    // Now Owner grants content_publication approval -> publish succeeds!
    const ownerPubApproval = decideApproval(
      wf,
      org,
      ownerId,
      'apr_publish_handbook_01',
      'Approved',
      'Ready for studio release',
    );
    assert.equal(ownerPubApproval.ok, true);
    wf = ownerPubApproval.state;

    const allowedPub = attemptPublishTask(wf, org, directorId, 'task_creative_editorial_draft');
    assert.equal(allowedPub.ok, true);
    assert.equal(
      allowedPub.state.tasks.find((t) => t.taskId === 'task_creative_editorial_draft')?.isPublished,
      true,
    );

    // Content Production without Owner product approval must be blocked from starting
    const unapprovedContent = createTask(wf, org, directorId, {
      title: 'Produce Launch Video Without Product Approval',
      description: 'Should not enter In Progress without Owner product approval',
      taskType: 'content_production',
      divisionId: 'div_creative',
      assignedTo: 'sora',
      priority: 'High',
      expectedOutput: 'Promo pack',
    });
    assert.equal(unapprovedContent.ok, true);
    wf = unapprovedContent.state;
    const blockedStart = acceptAssignedTask(wf, org, 'sora', unapprovedContent.createdId!);
    assert.equal(blockedStart.ok, false);
    assert.match(blockedStart.error ?? '', /Owner must approve the product concept/i);
  });

  // 7. Subtask relationships
  test('Subtask relationship links parent and division cleanly', () => {
    let wf = createDefaultWorkflowState();
    const subtasksInitial = getTaskSubtasks(wf.tasks, 'task_eng_workflow_schema');
    assert.equal(subtasksInitial.length, 1);
    assert.equal(subtasksInitial[0].taskId, 'task_eng_sub_audit_ui');

    const newSub = createTask(wf, org, engMgrId, {
      title: 'Add Filter Unit Tests',
      description: 'Subtask under engineering schema',
      taskType: 'engineering_build',
      divisionId: null,
      assignedTo: engEmpId,
      parentTaskId: 'task_eng_workflow_schema',
      priority: 'Normal',
      expectedOutput: 'Green tests',
    });
    assert.equal(newSub.ok, true);
    wf = newSub.state;
    const child = wf.tasks.find((t) => t.taskId === newSub.createdId!)!;
    assert.equal(child.divisionId, 'div_engineering');
    assert.equal(getTaskSubtasks(wf.tasks, 'task_eng_workflow_schema').length, 2);
  });

  // 8. Separated Communication & Activity Log + Cancellation Audit Trail
  test('Communication messages stay separated from statusHistory and cancellation logs cleanly', () => {
    let wf = createDefaultWorkflowState();
    const beforeHistoryCount = wf.tasks.find((t) => t.taskId === 'task_eng_sub_audit_ui')!.statusHistory.length;

    const prog = submitTaskProgress(wf, org, engEmpId, 'task_eng_sub_audit_ui', 85, 'Completed index checks');
    assert.equal(prog.ok, true);
    wf = prog.state;

    const msgRes = postTaskMessage(wf, org, engEmpId, 'task_eng_sub_audit_ui', 'clarification', 'Should we index dueDate too?');
    assert.equal(msgRes.ok, true);
    wf = msgRes.state;

    const taskAfter = wf.tasks.find((t) => t.taskId === 'task_eng_sub_audit_ui')!;
    assert.equal(taskAfter.statusHistory.length, beforeHistoryCount); // No status pollution
    const thread = getTaskMessages(wf.messages, 'task_eng_sub_audit_ui');
    assert.ok(thread.some((m) => m.kind === 'clarification' && m.content.includes('dueDate')));

    const cancelled = cancelTask(wf, org, engMgrId, 'task_eng_sub_audit_ui', 'Merged into main schema deliverable');
    assert.equal(cancelled.ok, true);
    wf = cancelled.state;
    assert.equal(wf.tasks.find((t) => t.taskId === 'task_eng_sub_audit_ui')?.isCancelled, true);

    const cancelLogs = filterActivityLogs(wf.activityLogs, { activityType: 'task_cancelled' });
    assert.equal(cancelLogs.length, 1);
  });

  // 9. Persistence & 3D Simulation integration
  test('Persistence round-trip and 3D simulation task sync work reliably', () => {
    createMockWindowStorage();
    let wf = loadWorkflowSync();
    const reqRes = requestApproval(wf, org, directorId, {
      taskId: 'task_eng_workflow_schema',
      type: 'owner_special_approval',
      summary: 'Confirm milestone sign-off',
    });
    assert.equal(reqRes.ok, true);
    wf = persistWorkflowState(reqRes.state);

    const reloaded = loadWorkflowSync();
    assert.ok(reloaded.approvals.some((a) => a.taskId === 'task_eng_workflow_schema' && a.type === 'owner_special_approval'));

    const engine = new OfficeSimulationEngine(org);
    engine.syncWithTasks(reloaded.tasks);
    const snapshots = engine.getSnapshots();
    const noahSnap = snapshots.find((s) => s.id === engEmpId)!;
    assert.equal(noahSnap.activeTaskId, 'task_eng_sub_audit_ui');
    assert.equal(noahSnap.activeTaskStatus, 'In Progress');
  });

  console.log(`\nALL ${passed} PHASE 3.2 WORKFLOW TESTS PASSED`);
}

runAllTests();
