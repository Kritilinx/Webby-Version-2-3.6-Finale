import { IDB_STORES, openVirtualOfficeDb } from '../../storage/virtualOfficeDb';
import { createDefaultAiState } from '../data/defaultAiState';
import { AiSystemState } from '../types';

const LS_AI_KEY = 'virtual_office_pc_ai_v1';
const IDB_AI_KEY = 'ai_system_v1';

function isValidAiState(raw: unknown): raw is AiSystemState {
  if (!raw || typeof raw !== 'object') return false;
  const c = raw as Partial<AiSystemState>;
  return (
    typeof c.schemaVersion === 'number' &&
    Boolean(c.config) &&
    Boolean(c.usage) &&
    Array.isArray(c.workingMemories) &&
    Array.isArray(c.companyKnowledge) &&
    Array.isArray(c.executions) &&
    Array.isArray(c.queue)
  );
}

export function sanitizeAiState(state: AiSystemState): AiSystemState {
  const allowedModel =
    state.config.modelId === 'gemini-3.1-flash-lite'
      ? state.config.modelId
      : 'gemini-3.1-flash-lite';
  const allowedProvider =
    state.config.providerKind === 'gemini_free' || state.config.providerKind === 'mock_local'
      ? state.config.providerKind
      : 'gemini_free';

  // Reset transient in-flight statuses on fresh page load so UI accurately reflects resting/ready state
  const cleanedStatuses: AiSystemState['employeeStatuses'] = {};
  for (const [empId, st] of Object.entries(state.employeeStatuses ?? {})) {
    cleanedStatuses[empId] = st === 'thinking' || st === 'working' ? 'idle' : st;
  }

  return {
    ...state,
    config: {
      ...state.config,
      providerKind: allowedProvider,
      modelId: allowedModel,
      maxTokensPerDay: state.config.maxTokensPerDay ?? 250_000,
      maxConcurrency: state.config.maxConcurrency ?? 3,
      allowMockFallback: state.config.allowMockFallback ?? true,
    },
    connectionStatus: state.connectionStatus
      ? {
          ...state.connectionStatus,
          providerKind: allowedProvider,
          modelId: allowedModel,
          zeroCostMode: true,
          freeTierStatus:
            state.connectionStatus.freeTierStatus ??
            (state.connectionStatus.connected && allowedProvider === 'gemini_free' ? 'Verified' : 'Unverified'),
        }
      : createDefaultAiState().connectionStatus,
    employeeStatuses: cleanedStatuses,
  };
}

async function readAiFromIndexedDb(): Promise<{ state: AiSystemState | null; error?: string }> {
  const { db, error } = await openVirtualOfficeDb();
  if (!db) return { state: null, error };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORES.AI_STATE, 'readonly');
      const store = tx.objectStore(IDB_STORES.AI_STATE);
      const req = store.get(IDB_AI_KEY);
      req.onsuccess = () => {
        db.close();
        const raw = req.result;
        resolve({ state: isValidAiState(raw) ? sanitizeAiState(raw) : null });
      };
      req.onerror = () => {
        db.close();
        resolve({ state: null, error: req.error?.message ?? 'Failed to read AI state.' });
      };
    } catch (err) {
      db.close();
      resolve({
        state: null,
        error: err instanceof Error ? err.message : 'Failed to read AI state from IndexedDB.',
      });
    }
  });
}

async function writeAiToIndexedDb(state: AiSystemState): Promise<{ ok: boolean; error?: string }> {
  const { db, error } = await openVirtualOfficeDb();
  if (!db) return { ok: false, error };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORES.AI_STATE, 'readwrite');
      const store = tx.objectStore(IDB_STORES.AI_STATE);
      store.put(state, IDB_AI_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        const msg = tx.error?.message ?? 'IndexedDB write failed.';
        db.close();
        resolve({ ok: false, error: msg });
      };
    } catch (err) {
      db.close();
      resolve({ ok: false, error: err instanceof Error ? err.message : 'Failed to persist AI state.' });
    }
  });
}

function saveAiSyncMirror(state: AiSystemState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LS_AI_KEY, JSON.stringify(state));
  } catch {
    // Graceful fallback if localStorage quota is full
  }
}

export function loadAiStateSync(): AiSystemState {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(LS_AI_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isValidAiState(parsed)) {
          return sanitizeAiState(parsed);
        }
      }
    } catch {
      // Fall back cleanly
    }
  }
  const seeded = createDefaultAiState();
  saveAiSyncMirror(seeded);
  return seeded;
}

export async function hydrateAiStateDurable(
  current: AiSystemState,
): Promise<{ state: AiSystemState; warning?: string }> {
  const { state: idbState, error } = await readAiFromIndexedDb();
  if (idbState && idbState.lastSavedAt >= current.lastSavedAt) {
    saveAiSyncMirror(idbState);
    return { state: idbState };
  }
  const res = await writeAiToIndexedDb(current);
  return {
    state: current,
    warning: error ?? (res.ok ? undefined : res.error),
  };
}

export function persistAiState(
  state: AiSystemState,
  onError?: (err: string) => void,
): AiSystemState {
  const stamped: AiSystemState = {
    ...state,
    lastSavedAt: Date.now(),
  };
  saveAiSyncMirror(stamped);
  void writeAiToIndexedDb(stamped).then((res) => {
    if (!res.ok && res.error && onError) {
      onError(res.error);
    }
  });
  return stamped;
}

export function resetAiStorage(): AiSystemState {
  const fresh = createDefaultAiState();
  return persistAiState(fresh);
}
