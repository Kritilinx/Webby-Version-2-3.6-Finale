import assert from 'node:assert/strict';
import { createDefaultOrganizationState } from '../../organization/data/defaultOrganization';
import {
  ALL_LOCAL_STORAGE_MIRROR_KEYS,
  BACKUP_APP_ID,
  PRE_MIGRATION_SAFETY_KEY,
  exportAllVirtualOfficeData,
  getSavedPreMigrationSafetyBackup,
  inspectBackupPayload,
  restoreBackupSnapshot,
} from '../dataBackupService';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

async function runTests() {
  const orgState = createDefaultOrganizationState();
  const ceo = orgState.employees.find((e) => e.id === 'elena');
  assert.ok(ceo, 'Director record must exist');
  assert.equal(ceo.name, 'Eteng Wowi');
  assert.equal(ceo.employeeId, 'Eteng Wowi');

  const sourceStorage = createMemoryStorage({
    virtual_office_pc_org_state_v1: JSON.stringify(orgState),
    vo_graphics_quality_v1: 'medium',
    virtual_office_pc_workflow_v1: JSON.stringify({
      tasks: [{ id: 'task-1', title: 'Audit Produk Skincare' }],
      approvals: [{ id: 'appr-1', status: 'pending' }],
    }),
  });

  // 1. Export produces valid checksum, summary & preserves CEO identity
  const exported = await exportAllVirtualOfficeData({ orgState }, sourceStorage);
  assert.equal(exported.appId, BACKUP_APP_ID);
  assert.equal(exported.summary.ceoName, 'Eteng Wowi');
  assert.equal(exported.summary.ceoEmployeeId, 'Eteng Wowi');
  assert.equal(exported.summary.employeesCount, orgState.employees.length);
  assert.equal(exported.summary.tasksCount, 1);
  assert.equal(exported.summary.approvalsCount, 1);
  assert.ok(exported.integrityHash.startsWith('vo_'));

  const inspectedOk = inspectBackupPayload(JSON.stringify(exported));
  assert.equal(inspectedOk.valid, true);
  assert.equal(inspectedOk.summary?.ceoName, 'Eteng Wowi');

  // 2. Tamper detection rejects modified payload
  const tampered = {
    ...exported,
    localStorageMirrors: {
      ...exported.localStorageMirrors,
      vo_graphics_quality_v1: 'high',
    },
  };
  const inspectedTampered = inspectBackupPayload(JSON.stringify(tampered));
  assert.equal(inspectedTampered.valid, false);
  assert.ok(inspectedTampered.error?.includes('Checksum'));

  // 3. Restore refuses if confirmOverwrite is false
  const targetStorage = createMemoryStorage({
    vo_graphics_quality_v1: 'low',
    virtual_office_pc_workflow_v1: JSON.stringify({
      tasks: [{ id: 'old-task', title: 'Old Data Before Migration' }],
      approvals: [],
    }),
  });

  const deniedRestore = await restoreBackupSnapshot(exported, {
    confirmOverwrite: false,
    storageOverride: targetStorage,
  });
  assert.equal(deniedRestore.ok, false);
  assert.equal(targetStorage.getItem('vo_graphics_quality_v1'), 'low');

  // 4. Approved restore writes safety backup first & restores target mirrors
  let desktopHookFile = '';
  const approvedRestore = await restoreBackupSnapshot(exported, {
    confirmOverwrite: true,
    storageOverride: targetStorage,
    writeDesktopBackupHook: async (fileName) => {
      desktopHookFile = fileName;
    },
  });
  assert.equal(approvedRestore.ok, true);
  assert.equal(approvedRestore.safetySnapshotCreated, true);
  assert.ok(desktopHookFile.startsWith('safety-pre-migration-'));
  assert.equal(targetStorage.getItem('vo_graphics_quality_v1'), 'medium');

  // Verify pre-migration safety backup captured the previous state ('low' + 'old-task')
  assert.ok(targetStorage.getItem(PRE_MIGRATION_SAFETY_KEY));
  const safetyPayload = getSavedPreMigrationSafetyBackup(targetStorage);
  assert.ok(safetyPayload);
  assert.equal(safetyPayload.localStorageMirrors.vo_graphics_quality_v1, 'low');

  // 5. Rollback using safety snapshot restores pre-migration state cleanly
  const rollbackResult = await restoreBackupSnapshot(safetyPayload, {
    confirmOverwrite: true,
    storageOverride: targetStorage,
  });
  assert.equal(rollbackResult.ok, true);
  assert.equal(targetStorage.getItem('vo_graphics_quality_v1'), 'low');
  assert.ok(ALL_LOCAL_STORAGE_MIRROR_KEYS.includes('virtual_office_pc_org_state_v1'));

  console.log('✓ dataBackupService.test.ts passed');
}

void runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
