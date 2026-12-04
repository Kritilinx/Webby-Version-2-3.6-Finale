import { createDefaultOrganizationState } from '../data/defaultOrganization';
import { reconcileOrganizationHierarchy } from '../logic/organizationService';
import { OrganizationState } from '../types';
import { IDB_STORES, openVirtualOfficeDb } from '../../storage/virtualOfficeDb';

const LS_KEY = 'virtual_office_pc_org_state_v1';
const IDB_STORE = IDB_STORES.ORGANIZATION;
const IDB_RECORD_KEY = 'company_org_v1';

function isValidOrganizationState(raw: unknown): raw is OrganizationState {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<OrganizationState>;
  return (
    typeof candidate.schemaVersion === 'number' &&
    !!candidate.company &&
    !!candidate.owner &&
    Array.isArray(candidate.divisions) &&
    Array.isArray(candidate.employees)
  );
}

async function readFromIndexedDb(): Promise<OrganizationState | null> {
  const { db } = await openVirtualOfficeDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_RECORD_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(isValidOrganizationState(req.result) ? req.result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeToIndexedDb(state: OrganizationState): Promise<void> {
  const { db } = await openVirtualOfficeDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(state, IDB_RECORD_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Synchronous initial load from localStorage mirror (fast zero-flicker hydration)
 * with guaranteed reconciled hierarchy invariants.
 */
export function loadOrganizationSync(): OrganizationState {
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidOrganizationState(parsed)) {
        return reconcileOrganizationHierarchy(parsed);
      }
    }
  } catch {
    // Fall back to defaults cleanly
  }
  const seeded = reconcileOrganizationHierarchy(createDefaultOrganizationState());
  saveOrganizationSyncOnly(seeded);
  return seeded;
}

function saveOrganizationSyncOnly(state: OrganizationState): void {
  try {
    window.localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch {
    // Quota or private mode fallback
  }
}

/**
 * Reconciles durable IndexedDB storage on startup (picking newer timestamp between IDB & localStorage).
 */
export async function hydrateOrganizationDurable(current: OrganizationState): Promise<OrganizationState> {
  const idbState = await readFromIndexedDb();
  if (idbState && idbState.lastSavedAt >= current.lastSavedAt) {
    const clean = reconcileOrganizationHierarchy(idbState);
    saveOrganizationSyncOnly(clean);
    return clean;
  }
  await writeToIndexedDb(current);
  return current;
}

/**
 * Persists OrganizationState immediately to localStorage + durably to IndexedDB.
 */
export function persistOrganizationState(state: OrganizationState): OrganizationState {
  const stamped: OrganizationState = {
    ...state,
    lastSavedAt: Date.now(),
  };
  saveOrganizationSyncOnly(stamped);
  void writeToIndexedDb(stamped);
  return stamped;
}

/**
 * Resets saved organization back to initial studio defaults.
 */
export function resetOrganizationStorage(): OrganizationState {
  const fresh = reconcileOrganizationHierarchy(createDefaultOrganizationState());
  return persistOrganizationState(fresh);
}
