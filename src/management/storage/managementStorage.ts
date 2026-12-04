import { IDB_STORES, openVirtualOfficeDb } from '../../storage/virtualOfficeDb';
import { createDefaultManagementState } from '../data/defaultManagementState';
import { ManagementState } from '../types';

const LS_MANAGEMENT_KEY = 'virtual_office_pc_management_v1';
const LS_META_IDB_KEY = 'management_meta_v1';

function isValidManagementState(raw: unknown): raw is ManagementState {
  if (!raw || typeof raw !== 'object') return false;
  const m = raw as Partial<ManagementState>;
  return (
    typeof m.schemaVersion === 'number' &&
    Array.isArray(m.campaigns) &&
    Array.isArray(m.publications) &&
    Array.isArray(m.performanceRecords) &&
    Array.isArray(m.performanceImports) &&
    Array.isArray(m.feedbackRecords) &&
    Array.isArray(m.directorReports)
  );
}

export function reconcileManagementConsistency(input: ManagementState): ManagementState {
  const seenCampaignIds = new Set<string>();
  const cleanCampaigns = input.campaigns.filter((c) => {
    if (!c.campaignId || seenCampaignIds.has(c.campaignId)) return false;
    seenCampaignIds.add(c.campaignId);
    return true;
  });

  const seenPubIds = new Set<string>();
  const cleanPublications = input.publications
    .filter((p) => {
      if (!p.id || seenPubIds.has(p.id)) return false;
      seenPubIds.add(p.id);
      return true;
    })
    .map((p) => ({
      ...p,
      autoPublishAttempted: false as const,
    }));

  const seenPerfIds = new Set<string>();
  const cleanPerfRecords = input.performanceRecords.filter((r) => {
    if (!r.id || seenPerfIds.has(r.id)) return false;
    seenPerfIds.add(r.id);
    return true;
  });

  return {
    ...input,
    schemaVersion: 1,
    campaigns: cleanCampaigns,
    publications: cleanPublications,
    performanceRecords: cleanPerfRecords,
    performanceImports: input.performanceImports,
    feedbackRecords: input.feedbackRecords,
    directorReports: input.directorReports,
    lastSavedAt: input.lastSavedAt || Date.now(),
  };
}

function readStoreAll<T>(tx: IDBTransaction, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error(`Failed reading ${storeName}`));
  });
}

function replaceStoreRecords<T>(tx: IDBTransaction, storeName: string, records: T[]): void {
  const store = tx.objectStore(storeName);
  store.clear();
  for (const rec of records) {
    store.put(rec);
  }
}

async function readManagementFromIndexedDb(): Promise<{
  state: ManagementState | null;
  error?: string;
}> {
  const { db, error } = await openVirtualOfficeDb();
  if (!db) return { state: null, error };

  return new Promise((resolve) => {
    try {
      const storeNames = [
        IDB_STORES.CAMPAIGNS,
        IDB_STORES.CAMPAIGN_PUBLICATIONS,
        IDB_STORES.PERFORMANCE_RECORDS,
        IDB_STORES.PERFORMANCE_IMPORTS,
        IDB_STORES.PERFORMANCE_FEEDBACK,
        IDB_STORES.DIRECTOR_REPORTS,
        IDB_STORES.WORKFLOW_META,
      ];
      const tx = db.transaction(storeNames, 'readonly');
      const metaReq = tx.objectStore(IDB_STORES.WORKFLOW_META).get(LS_META_IDB_KEY);

      Promise.all([
        readStoreAll<ManagementState['campaigns'][number]>(tx, IDB_STORES.CAMPAIGNS),
        readStoreAll<ManagementState['publications'][number]>(tx, IDB_STORES.CAMPAIGN_PUBLICATIONS),
        readStoreAll<ManagementState['performanceRecords'][number]>(
          tx,
          IDB_STORES.PERFORMANCE_RECORDS,
        ),
        readStoreAll<ManagementState['performanceImports'][number]>(
          tx,
          IDB_STORES.PERFORMANCE_IMPORTS,
        ),
        readStoreAll<ManagementState['feedbackRecords'][number]>(
          tx,
          IDB_STORES.PERFORMANCE_FEEDBACK,
        ),
        readStoreAll<ManagementState['directorReports'][number]>(tx, IDB_STORES.DIRECTOR_REPORTS),
        new Promise<{ lastSavedAt?: number } | undefined>((res) => {
          metaReq.onsuccess = () => res(metaReq.result as { lastSavedAt?: number } | undefined);
          metaReq.onerror = () => res(undefined);
        }),
      ])
        .then(
          ([
            campaigns,
            publications,
            performanceRecords,
            performanceImports,
            feedbackRecords,
            directorReports,
            meta,
          ]) => {
            db.close();
            if (
              campaigns.length === 0 &&
              publications.length === 0 &&
              performanceRecords.length === 0 &&
              performanceImports.length === 0 &&
              feedbackRecords.length === 0 &&
              directorReports.length === 0 &&
              !meta?.lastSavedAt
            ) {
              resolve({ state: null });
              return;
            }
            resolve({
              state: reconcileManagementConsistency({
                schemaVersion: 1,
                campaigns,
                publications,
                performanceRecords,
                performanceImports,
                feedbackRecords,
                directorReports,
                lastSavedAt: meta?.lastSavedAt ?? Date.now(),
              }),
            });
          },
        )
        .catch((err) => {
          db.close();
          resolve({
            state: null,
            error:
              err instanceof Error
                ? err.message
                : 'Failed reading Phase 3.6 management stores from IndexedDB.',
          });
        });
    } catch (err) {
      db.close();
      resolve({
        state: null,
        error: err instanceof Error ? err.message : 'IndexedDB management read error.',
      });
    }
  });
}

async function writeManagementToIndexedDb(
  state: ManagementState,
): Promise<{ ok: boolean; error?: string }> {
  const { db, error } = await openVirtualOfficeDb();
  if (!db) return { ok: false, error };

  return new Promise((resolve) => {
    try {
      const storeNames = [
        IDB_STORES.CAMPAIGNS,
        IDB_STORES.CAMPAIGN_PUBLICATIONS,
        IDB_STORES.PERFORMANCE_RECORDS,
        IDB_STORES.PERFORMANCE_IMPORTS,
        IDB_STORES.PERFORMANCE_FEEDBACK,
        IDB_STORES.DIRECTOR_REPORTS,
        IDB_STORES.WORKFLOW_META,
      ];
      const tx = db.transaction(storeNames, 'readwrite');
      replaceStoreRecords(tx, IDB_STORES.CAMPAIGNS, state.campaigns);
      replaceStoreRecords(tx, IDB_STORES.CAMPAIGN_PUBLICATIONS, state.publications);
      replaceStoreRecords(tx, IDB_STORES.PERFORMANCE_RECORDS, state.performanceRecords);
      replaceStoreRecords(tx, IDB_STORES.PERFORMANCE_IMPORTS, state.performanceImports);
      replaceStoreRecords(tx, IDB_STORES.PERFORMANCE_FEEDBACK, state.feedbackRecords);
      replaceStoreRecords(tx, IDB_STORES.DIRECTOR_REPORTS, state.directorReports);
      tx.objectStore(IDB_STORES.WORKFLOW_META).put(
        { lastSavedAt: state.lastSavedAt },
        LS_META_IDB_KEY,
      );

      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        const msg = tx.error?.message ?? 'Failed writing Phase 3.6 state to IndexedDB.';
        db.close();
        resolve({ ok: false, error: msg });
      };
    } catch (err) {
      db.close();
      resolve({
        ok: false,
        error: err instanceof Error ? err.message : 'IndexedDB management write failed.',
      });
    }
  });
}

function saveManagementSyncMirror(state: ManagementState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LS_MANAGEMENT_KEY, JSON.stringify(state));
  } catch {
    // Graceful fallback if localStorage quota exceeded
  }
}

export function loadManagementSync(): ManagementState {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(LS_MANAGEMENT_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isValidManagementState(parsed)) {
          return reconcileManagementConsistency(parsed);
        }
      }
    } catch {
      // Fallback to default clean seed
    }
  }
  const seeded = reconcileManagementConsistency(createDefaultManagementState());
  saveManagementSyncMirror(seeded);
  return seeded;
}

export async function hydrateManagementDurable(
  current: ManagementState,
): Promise<{ state: ManagementState; storageWarning?: string }> {
  const { state: idbState, error } = await readManagementFromIndexedDb();
  if (idbState && idbState.lastSavedAt >= current.lastSavedAt) {
    saveManagementSyncMirror(idbState);
    return { state: idbState };
  }
  const writeRes = await writeManagementToIndexedDb(current);
  return {
    state: current,
    storageWarning: error ?? (writeRes.ok ? undefined : writeRes.error),
  };
}

export function persistManagementState(
  state: ManagementState,
  onError?: (err: string) => void,
): ManagementState {
  const stamped: ManagementState = {
    ...reconcileManagementConsistency(state),
    lastSavedAt: Date.now(),
  };
  saveManagementSyncMirror(stamped);
  void writeManagementToIndexedDb(stamped).then((res) => {
    if (!res.ok && res.error && onError) {
      onError(res.error);
    }
  });
  return stamped;
}

export function resetManagementStorage(): ManagementState {
  const fresh = reconcileManagementConsistency(createDefaultManagementState());
  return persistManagementState(fresh);
}
