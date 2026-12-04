import { IDB_STORES, openVirtualOfficeDb } from '../../storage/virtualOfficeDb';
import { createDefaultContentState } from '../data/defaultContentState';
import { ContentProductionState } from '../types';

const LS_CONTENT_KEY = 'virtual_office_pc_content_v1';
const LS_META_IDB_KEY = 'content_meta_v1';

function isValidContentState(raw: unknown): raw is ContentProductionState {
  if (!raw || typeof raw !== 'object') return false;
  const c = raw as Partial<ContentProductionState>;
  return (
    typeof c.schemaVersion === 'number' &&
    Array.isArray(c.projects) &&
    Array.isArray(c.briefs) &&
    Array.isArray(c.drafts) &&
    Array.isArray(c.revisions) &&
    Array.isArray(c.qualityReviews) &&
    Array.isArray(c.similarityReports)
  );
}

export function reconcileContentConsistency(input: ContentProductionState): ContentProductionState {
  const projectIds = new Set(input.projects.map((p) => p.id));
  const cleanBriefs = input.briefs.filter((b) => projectIds.has(b.projectId));
  const cleanDrafts = input.drafts.filter((d) => projectIds.has(d.projectId));
  const cleanRevisions = input.revisions.filter((r) => projectIds.has(r.projectId));
  const cleanReviews = input.qualityReviews.filter((r) => projectIds.has(r.projectId));
  const cleanSimilarity = input.similarityReports.filter((r) => projectIds.has(r.projectId));

  const briefByProject = new Map<string, string>();
  for (const b of cleanBriefs) {
    briefByProject.set(b.projectId, b.id);
  }

  const projectSourceById = new Map<string, 'research' | 'manual'>();
  const cleanProjects = input.projects.map((p) => {
    const productSource = p.productSource ?? 'research';
    projectSourceById.set(p.id, productSource);
    return {
      ...p,
      productSource,
      briefId: p.briefId && briefByProject.has(p.id) ? p.briefId : (briefByProject.get(p.id) ?? null),
      draftIds: cleanDrafts.filter((d) => d.projectId === p.id).map((d) => d.id),
    };
  });

  const reconciledBriefs = cleanBriefs.map((b) => ({
    ...b,
    productSource: b.productSource ?? projectSourceById.get(b.projectId) ?? 'research',
  }));

  const reconciledDrafts = cleanDrafts.map((d) => ({
    ...d,
    productSource: d.productSource ?? projectSourceById.get(d.projectId) ?? 'research',
  }));

  return {
    ...input,
    schemaVersion: 1,
    projects: cleanProjects,
    briefs: reconciledBriefs,
    drafts: reconciledDrafts,
    revisions: cleanRevisions,
    qualityReviews: cleanReviews,
    similarityReports: cleanSimilarity,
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

async function readContentFromIndexedDb(): Promise<{
  state: ContentProductionState | null;
  error?: string;
}> {
  const { db, error } = await openVirtualOfficeDb();
  if (!db) return { state: null, error };

  return new Promise((resolve) => {
    try {
      const storeNames = [
        IDB_STORES.CONTENT_PROJECTS,
        IDB_STORES.CONTENT_BRIEFS,
        IDB_STORES.CONTENT_DRAFTS,
        IDB_STORES.CONTENT_REVISIONS,
        IDB_STORES.CONTENT_QUALITY_REVIEWS,
        IDB_STORES.CONTENT_SIMILARITY_REPORTS,
        IDB_STORES.WORKFLOW_META,
      ];
      const tx = db.transaction(storeNames, 'readonly');
      const metaReq = tx.objectStore(IDB_STORES.WORKFLOW_META).get(LS_META_IDB_KEY);

      Promise.all([
        readStoreAll<ContentProductionState['projects'][number]>(tx, IDB_STORES.CONTENT_PROJECTS),
        readStoreAll<ContentProductionState['briefs'][number]>(tx, IDB_STORES.CONTENT_BRIEFS),
        readStoreAll<ContentProductionState['drafts'][number]>(tx, IDB_STORES.CONTENT_DRAFTS),
        readStoreAll<ContentProductionState['revisions'][number]>(tx, IDB_STORES.CONTENT_REVISIONS),
        readStoreAll<ContentProductionState['qualityReviews'][number]>(
          tx,
          IDB_STORES.CONTENT_QUALITY_REVIEWS,
        ),
        readStoreAll<ContentProductionState['similarityReports'][number]>(
          tx,
          IDB_STORES.CONTENT_SIMILARITY_REPORTS,
        ),
        new Promise<{ lastSavedAt?: number } | undefined>((res) => {
          metaReq.onsuccess = () => res(metaReq.result as { lastSavedAt?: number } | undefined);
          metaReq.onerror = () => res(undefined);
        }),
      ])
        .then(([projects, briefs, drafts, revisions, qualityReviews, similarityReports, meta]) => {
          db.close();
          if (projects.length === 0 && briefs.length === 0 && !meta?.lastSavedAt) {
            resolve({ state: null });
            return;
          }
          resolve({
            state: reconcileContentConsistency({
              schemaVersion: 1,
              projects,
              briefs,
              drafts,
              revisions,
              qualityReviews,
              similarityReports,
              lastSavedAt: meta?.lastSavedAt ?? Date.now(),
            }),
          });
        })
        .catch((err) => {
          db.close();
          resolve({
            state: null,
            error:
              err instanceof Error ? err.message : 'Failed reading content stores from IndexedDB.',
          });
        });
    } catch (err) {
      db.close();
      resolve({
        state: null,
        error: err instanceof Error ? err.message : 'IndexedDB content read error.',
      });
    }
  });
}

async function writeContentToIndexedDb(
  state: ContentProductionState,
): Promise<{ ok: boolean; error?: string }> {
  const { db, error } = await openVirtualOfficeDb();
  if (!db) return { ok: false, error };

  return new Promise((resolve) => {
    try {
      const storeNames = [
        IDB_STORES.CONTENT_PROJECTS,
        IDB_STORES.CONTENT_BRIEFS,
        IDB_STORES.CONTENT_DRAFTS,
        IDB_STORES.CONTENT_REVISIONS,
        IDB_STORES.CONTENT_QUALITY_REVIEWS,
        IDB_STORES.CONTENT_SIMILARITY_REPORTS,
        IDB_STORES.WORKFLOW_META,
      ];
      const tx = db.transaction(storeNames, 'readwrite');
      replaceStoreRecords(tx, IDB_STORES.CONTENT_PROJECTS, state.projects);
      replaceStoreRecords(tx, IDB_STORES.CONTENT_BRIEFS, state.briefs);
      replaceStoreRecords(tx, IDB_STORES.CONTENT_DRAFTS, state.drafts);
      replaceStoreRecords(tx, IDB_STORES.CONTENT_REVISIONS, state.revisions);
      replaceStoreRecords(tx, IDB_STORES.CONTENT_QUALITY_REVIEWS, state.qualityReviews);
      replaceStoreRecords(tx, IDB_STORES.CONTENT_SIMILARITY_REPORTS, state.similarityReports);
      tx.objectStore(IDB_STORES.WORKFLOW_META).put(
        { lastSavedAt: state.lastSavedAt },
        LS_META_IDB_KEY,
      );

      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        const msg = tx.error?.message ?? 'Failed writing content state to IndexedDB.';
        db.close();
        resolve({ ok: false, error: msg });
      };
    } catch (err) {
      db.close();
      resolve({
        ok: false,
        error: err instanceof Error ? err.message : 'IndexedDB content write failed.',
      });
    }
  });
}

function saveContentSyncMirror(state: ContentProductionState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LS_CONTENT_KEY, JSON.stringify(state));
  } catch {
    // Graceful fallback if localStorage quota exceeded
  }
}

export function loadContentSync(): ContentProductionState {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(LS_CONTENT_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isValidContentState(parsed)) {
          return reconcileContentConsistency(parsed);
        }
      }
    } catch {
      // Fallback to default seed
    }
  }
  const seeded = reconcileContentConsistency(createDefaultContentState());
  saveContentSyncMirror(seeded);
  return seeded;
}

export async function hydrateContentDurable(
  current: ContentProductionState,
): Promise<{ state: ContentProductionState; storageWarning?: string }> {
  const { state: idbState, error } = await readContentFromIndexedDb();
  if (idbState && idbState.lastSavedAt >= current.lastSavedAt) {
    saveContentSyncMirror(idbState);
    return { state: idbState };
  }
  const writeRes = await writeContentToIndexedDb(current);
  return {
    state: current,
    storageWarning: error ?? (writeRes.ok ? undefined : writeRes.error),
  };
}

export function persistContentState(
  state: ContentProductionState,
  onError?: (err: string) => void,
): ContentProductionState {
  const stamped: ContentProductionState = {
    ...reconcileContentConsistency(state),
    lastSavedAt: Date.now(),
  };
  saveContentSyncMirror(stamped);
  void writeContentToIndexedDb(stamped).then((res) => {
    if (!res.ok && res.error && onError) {
      onError(res.error);
    }
  });
  return stamped;
}

export function resetContentStorage(): ContentProductionState {
  const fresh = reconcileContentConsistency(createDefaultContentState());
  return persistContentState(fresh);
}
