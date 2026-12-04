import { IDB_STORES, openVirtualOfficeDb } from '../../storage/virtualOfficeDb';
import { createDefaultResearchState } from '../data/defaultResearchState';
import { ResearchState } from '../types';

const LS_RESEARCH_KEY = 'virtual_office_pc_research_v1';
const LS_META_IDB_KEY = 'research_meta_v1';

function isValidResearchState(raw: unknown): raw is ResearchState {
  if (!raw || typeof raw !== 'object') return false;
  const c = raw as Partial<ResearchState>;
  return (
    typeof c.schemaVersion === 'number' &&
    Array.isArray(c.candidates) &&
    Array.isArray(c.sessions) &&
    Array.isArray(c.dossiers) &&
    Array.isArray(c.sources) &&
    Array.isArray(c.scoringConfigs) &&
    Array.isArray(c.approvalRecords)
  );
}

export function reconcileResearchConsistency(input: ResearchState): ResearchState {
  const candidateIds = new Set(input.candidates.map((c) => c.id));
  const cleanDossiers = input.dossiers.filter((d) => candidateIds.has(d.productId));
  const cleanSources = input.sources.filter((s) => candidateIds.has(s.productId));
  const cleanApprovals = input.approvalRecords.filter((a) => candidateIds.has(a.productId));

  const dossierByProduct = new Map<string, string>();
  for (const d of cleanDossiers) {
    dossierByProduct.set(d.productId, d.id);
  }

  const sourceByProduct = new Map<string, 'research' | 'manual'>();
  const cleanCandidates = input.candidates.map((c) => {
    const resolvedSource = c.productSource ?? 'research';
    sourceByProduct.set(c.id, resolvedSource);
    return {
      ...c,
      productSource: resolvedSource,
      originalUrl: c.originalUrl ?? c.productUrl,
      dossierId: c.dossierId && dossierByProduct.has(c.id) ? c.dossierId : (dossierByProduct.get(c.id) ?? null),
    };
  });

  const reconciledApprovals = cleanApprovals.map((a) => ({
    ...a,
    productSource: a.productSource ?? sourceByProduct.get(a.productId) ?? 'research',
  }));

  return {
    ...input,
    candidates: cleanCandidates,
    dossiers: cleanDossiers,
    sources: cleanSources,
    approvalRecords: reconciledApprovals,
    scoringConfigs:
      input.scoringConfigs.length > 0
        ? [...input.scoringConfigs].sort((a, b) => b.version - a.version)
        : createDefaultResearchState().scoringConfigs,
    settings: input.settings ?? createDefaultResearchState().settings,
    lastSavedAt: input.lastSavedAt || Date.now(),
  };
}

function readStoreAll<T>(tx: IDBTransaction, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error(`Failed to read ${storeName}`));
  });
}

function replaceStoreRecords<T>(tx: IDBTransaction, storeName: string, records: T[]): void {
  const store = tx.objectStore(storeName);
  store.clear();
  for (const rec of records) {
    store.put(rec);
  }
}

async function readResearchFromIndexedDb(): Promise<{ state: ResearchState | null; error?: string }> {
  const { db, error } = await openVirtualOfficeDb();
  if (!db) return { state: null, error };

  return new Promise((resolve) => {
    try {
      const storeNames = [
        IDB_STORES.PRODUCT_CANDIDATES,
        IDB_STORES.PRODUCT_RESEARCH_SESSIONS,
        IDB_STORES.PRODUCT_RESEARCH_DOSSIERS,
        IDB_STORES.PRODUCT_SOURCES,
        IDB_STORES.PRODUCT_SCORING_CONFIGS,
        IDB_STORES.PRODUCT_APPROVAL_RECORDS,
        IDB_STORES.WORKFLOW_META,
      ];
      const tx = db.transaction(storeNames, 'readonly');
      const metaReq = tx.objectStore(IDB_STORES.WORKFLOW_META).get(LS_META_IDB_KEY);

      Promise.all([
        readStoreAll<ResearchState['candidates'][number]>(tx, IDB_STORES.PRODUCT_CANDIDATES),
        readStoreAll<ResearchState['sessions'][number]>(tx, IDB_STORES.PRODUCT_RESEARCH_SESSIONS),
        readStoreAll<ResearchState['dossiers'][number]>(tx, IDB_STORES.PRODUCT_RESEARCH_DOSSIERS),
        readStoreAll<ResearchState['sources'][number]>(tx, IDB_STORES.PRODUCT_SOURCES),
        readStoreAll<ResearchState['scoringConfigs'][number]>(tx, IDB_STORES.PRODUCT_SCORING_CONFIGS),
        readStoreAll<ResearchState['approvalRecords'][number]>(tx, IDB_STORES.PRODUCT_APPROVAL_RECORDS),
        new Promise<{ lastSavedAt?: number; settings?: ResearchState['settings'] } | undefined>((res) => {
          metaReq.onsuccess = () => res(metaReq.result as { lastSavedAt?: number; settings?: ResearchState['settings'] } | undefined);
          metaReq.onerror = () => res(undefined);
        }),
      ])
        .then(([candidates, sessions, dossiers, sources, scoringConfigs, approvalRecords, meta]) => {
          db.close();
          if (
            candidates.length === 0 &&
            sessions.length === 0 &&
            scoringConfigs.length === 0 &&
            !meta?.lastSavedAt
          ) {
            resolve({ state: null });
            return;
          }
          const defaults = createDefaultResearchState();
          resolve({
            state: reconcileResearchConsistency({
              schemaVersion: 1,
              candidates,
              sessions,
              dossiers,
              sources,
              scoringConfigs: scoringConfigs.length > 0 ? scoringConfigs : defaults.scoringConfigs,
              approvalRecords,
              settings: meta?.settings ?? defaults.settings,
              lastSavedAt: meta?.lastSavedAt ?? Date.now(),
            }),
          });
        })
        .catch((err) => {
          db.close();
          resolve({
            state: null,
            error: err instanceof Error ? err.message : 'Failed reading research stores from IndexedDB.',
          });
        });
    } catch (err) {
      db.close();
      resolve({
        state: null,
        error: err instanceof Error ? err.message : 'IndexedDB read error.',
      });
    }
  });
}

async function writeResearchToIndexedDb(state: ResearchState): Promise<{ ok: boolean; error?: string }> {
  const { db, error } = await openVirtualOfficeDb();
  if (!db) return { ok: false, error };

  return new Promise((resolve) => {
    try {
      const storeNames = [
        IDB_STORES.PRODUCT_CANDIDATES,
        IDB_STORES.PRODUCT_RESEARCH_SESSIONS,
        IDB_STORES.PRODUCT_RESEARCH_DOSSIERS,
        IDB_STORES.PRODUCT_SOURCES,
        IDB_STORES.PRODUCT_SCORING_CONFIGS,
        IDB_STORES.PRODUCT_APPROVAL_RECORDS,
        IDB_STORES.WORKFLOW_META,
      ];
      const tx = db.transaction(storeNames, 'readwrite');
      replaceStoreRecords(tx, IDB_STORES.PRODUCT_CANDIDATES, state.candidates);
      replaceStoreRecords(tx, IDB_STORES.PRODUCT_RESEARCH_SESSIONS, state.sessions);
      replaceStoreRecords(tx, IDB_STORES.PRODUCT_RESEARCH_DOSSIERS, state.dossiers);
      replaceStoreRecords(tx, IDB_STORES.PRODUCT_SOURCES, state.sources);
      replaceStoreRecords(tx, IDB_STORES.PRODUCT_SCORING_CONFIGS, state.scoringConfigs);
      replaceStoreRecords(tx, IDB_STORES.PRODUCT_APPROVAL_RECORDS, state.approvalRecords);
      tx.objectStore(IDB_STORES.WORKFLOW_META).put(
        { lastSavedAt: state.lastSavedAt, settings: state.settings },
        LS_META_IDB_KEY,
      );

      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        const msg = tx.error?.message ?? 'Failed writing research state to IndexedDB.';
        db.close();
        resolve({ ok: false, error: msg });
      };
    } catch (err) {
      db.close();
      resolve({
        ok: false,
        error: err instanceof Error ? err.message : 'IndexedDB write failed.',
      });
    }
  });
}

function saveResearchSyncMirror(state: ResearchState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LS_RESEARCH_KEY, JSON.stringify(state));
  } catch {
    // Graceful fallback if localStorage quota exceeded
  }
}

export function loadResearchSync(): ResearchState {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(LS_RESEARCH_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isValidResearchState(parsed)) {
          return reconcileResearchConsistency(parsed);
        }
      }
    } catch {
      // Fallback to default seed
    }
  }
  const seeded = reconcileResearchConsistency(createDefaultResearchState());
  saveResearchSyncMirror(seeded);
  return seeded;
}

export async function hydrateResearchDurable(
  current: ResearchState,
): Promise<{ state: ResearchState; storageWarning?: string }> {
  const { state: idbState, error } = await readResearchFromIndexedDb();
  if (idbState && idbState.lastSavedAt >= current.lastSavedAt) {
    saveResearchSyncMirror(idbState);
    return { state: idbState };
  }
  const writeRes = await writeResearchToIndexedDb(current);
  return {
    state: current,
    storageWarning: error ?? (writeRes.ok ? undefined : writeRes.error),
  };
}

export function persistResearchState(
  state: ResearchState,
  onError?: (err: string) => void,
): ResearchState {
  const stamped: ResearchState = {
    ...reconcileResearchConsistency(state),
    lastSavedAt: Date.now(),
  };
  saveResearchSyncMirror(stamped);
  void writeResearchToIndexedDb(stamped).then((res) => {
    if (!res.ok && res.error && onError) {
      onError(res.error);
    }
  });
  return stamped;
}

export function resetResearchStorage(): ResearchState {
  const fresh = reconcileResearchConsistency(createDefaultResearchState());
  return persistResearchState(fresh);
}
