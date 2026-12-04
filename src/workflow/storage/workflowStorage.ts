import { IDB_STORES, openVirtualOfficeDb } from '../../storage/virtualOfficeDb';
import { createDefaultWorkflowState } from '../data/defaultWorkflow';
import { reconcileWorkflowConsistency } from '../logic/workflowService';
import {
  ActivityLogEntry,
  ApprovalRecord,
  TaskMessage,
  TaskRecord,
  WorkflowState,
} from '../types';

const LS_WORKFLOW_KEY = 'virtual_office_pc_workflow_v1';
const META_KEY = 'workflow_meta_v2';

interface WorkflowMetaRecord {
  schemaVersion: number;
  lastSavedAt: number;
}

function isValidWorkflowState(raw: unknown): raw is WorkflowState {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<WorkflowState>;
  return (
    typeof candidate.schemaVersion === 'number' &&
    Array.isArray(candidate.tasks) &&
    Array.isArray(candidate.messages) &&
    Array.isArray(candidate.approvals) &&
    Array.isArray(candidate.activityLogs)
  );
}

function readAllFromStore<T>(store: IDBObjectStore): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB getAll error'));
  });
}

function readMetaFromStore(store: IDBObjectStore): Promise<WorkflowMetaRecord | null> {
  return new Promise((resolve, reject) => {
    const req = store.get(META_KEY);
    req.onsuccess = () => resolve((req.result as WorkflowMetaRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB meta error'));
  });
}

async function readWorkflowFromIndexedDb(): Promise<{ state: WorkflowState | null; error?: string }> {
  const { db, error } = await openVirtualOfficeDb();
  if (!db) return { state: null, error };

  try {
    const tx = db.transaction(
      [
        IDB_STORES.TASKS,
        IDB_STORES.MESSAGES,
        IDB_STORES.APPROVALS,
        IDB_STORES.ACTIVITY_LOGS,
        IDB_STORES.WORKFLOW_META,
      ],
      'readonly',
    );

    const [tasks, messages, approvals, activityLogs, meta] = await Promise.all([
      readAllFromStore<TaskRecord>(tx.objectStore(IDB_STORES.TASKS)),
      readAllFromStore<TaskMessage>(tx.objectStore(IDB_STORES.MESSAGES)),
      readAllFromStore<ApprovalRecord>(tx.objectStore(IDB_STORES.APPROVALS)),
      readAllFromStore<ActivityLogEntry>(tx.objectStore(IDB_STORES.ACTIVITY_LOGS)),
      readMetaFromStore(tx.objectStore(IDB_STORES.WORKFLOW_META)),
    ]);

    db.close();
    if (!meta) return { state: null };

    const reconstructed: WorkflowState = {
      schemaVersion: meta.schemaVersion,
      tasks,
      messages,
      approvals,
      activityLogs,
      lastSavedAt: meta.lastSavedAt,
    };

    return {
      state: isValidWorkflowState(reconstructed) ? reconcileWorkflowConsistency(reconstructed) : null,
    };
  } catch (err) {
    db.close();
    return {
      state: null,
      error: err instanceof Error ? err.message : 'Failed to read workflow data from IndexedDB.',
    };
  }
}

export async function writeWorkflowToIndexedDb(state: WorkflowState): Promise<{ ok: boolean; error?: string }> {
  const { db, error } = await openVirtualOfficeDb();
  if (!db) return { ok: false, error: error ?? 'IndexedDB unavailable' };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(
        [
          IDB_STORES.TASKS,
          IDB_STORES.MESSAGES,
          IDB_STORES.APPROVALS,
          IDB_STORES.ACTIVITY_LOGS,
          IDB_STORES.WORKFLOW_META,
        ],
        'readwrite',
      );

      const taskStore = tx.objectStore(IDB_STORES.TASKS);
      const msgStore = tx.objectStore(IDB_STORES.MESSAGES);
      const appStore = tx.objectStore(IDB_STORES.APPROVALS);
      const logStore = tx.objectStore(IDB_STORES.ACTIVITY_LOGS);
      const metaStore = tx.objectStore(IDB_STORES.WORKFLOW_META);

      taskStore.clear();
      for (const task of state.tasks) taskStore.put(task);

      msgStore.clear();
      for (const msg of state.messages) msgStore.put(msg);

      appStore.clear();
      for (const apr of state.approvals) appStore.put(apr);

      logStore.clear();
      for (const log of state.activityLogs) logStore.put(log);

      metaStore.put(
        { schemaVersion: state.schemaVersion, lastSavedAt: state.lastSavedAt },
        META_KEY,
      );

      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        const msg = tx.error?.message ?? 'IndexedDB transaction failed.';
        db.close();
        resolve({ ok: false, error: msg });
      };
      tx.onabort = () => {
        const msg = tx.error?.message ?? 'IndexedDB transaction aborted.';
        db.close();
        resolve({ ok: false, error: msg });
      };
    } catch (err) {
      db.close();
      resolve({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to persist workflow state.',
      });
    }
  });
}

function saveWorkflowSyncMirror(state: WorkflowState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LS_WORKFLOW_KEY, JSON.stringify(state));
  } catch {
    // Graceful fallback if localStorage quota is exceeded or blocked
  }
}

export function loadWorkflowSync(): WorkflowState {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(LS_WORKFLOW_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isValidWorkflowState(parsed)) {
          return reconcileWorkflowConsistency(parsed);
        }
      }
    } catch {
      // Fall through to seeded default state
    }
  }
  const seeded = reconcileWorkflowConsistency(createDefaultWorkflowState());
  saveWorkflowSyncMirror(seeded);
  return seeded;
}

export async function hydrateWorkflowDurable(
  current: WorkflowState,
): Promise<{ state: WorkflowState; storageWarning?: string }> {
  const { state: idbState, error } = await readWorkflowFromIndexedDb();
  if (idbState && idbState.lastSavedAt >= current.lastSavedAt) {
    const clean = reconcileWorkflowConsistency(idbState);
    saveWorkflowSyncMirror(clean);
    return { state: clean };
  }

  const writeRes = await writeWorkflowToIndexedDb(current);
  return {
    state: current,
    storageWarning: error ?? (writeRes.ok ? undefined : writeRes.error),
  };
}

export function persistWorkflowState(
  state: WorkflowState,
  onPersistError?: (error: string) => void,
): WorkflowState {
  const stamped = reconcileWorkflowConsistency({
    ...state,
    lastSavedAt: Date.now(),
  });
  saveWorkflowSyncMirror(stamped);
  void writeWorkflowToIndexedDb(stamped).then((res) => {
    if (!res.ok && res.error && onPersistError) {
      onPersistError(res.error);
    }
  });
  return stamped;
}

export function resetWorkflowStorage(): WorkflowState {
  const fresh = reconcileWorkflowConsistency(createDefaultWorkflowState());
  return persistWorkflowState(fresh);
}
