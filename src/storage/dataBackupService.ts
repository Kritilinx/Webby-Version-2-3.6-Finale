import type { AiSystemState } from '../ai/types';
import type { ContentProductionState } from '../content/types';
import type { ManagementState } from '../management/types';
import type { OrganizationState } from '../organization/types';
import type { ResearchState } from '../research/types';
import type { SimplifiedWorkflowState } from '../simplified/types';
import {
  SIMPLIFIED_WORKFLOW_DB_NAME,
  SIMPLIFIED_WORKFLOW_DB_VERSION,
  SIMPLIFIED_WORKFLOW_STORAGE_KEY,
  SIMPLIFIED_WORKFLOW_STORE_NAME,
} from '../simplified/storage/simplifiedStorage';
import type { WorkflowState } from '../workflow/types';
import { IDB_STORES, openVirtualOfficeDb, VIRTUAL_OFFICE_DB_NAME, VIRTUAL_OFFICE_DB_VERSION } from './virtualOfficeDb';

export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_APP_ID = 'virtual-office-ai-desktop';
export const PRE_MIGRATION_SAFETY_KEY = 'vo_pre_migration_safety_backup_v1';

export const ALL_LOCAL_STORAGE_MIRROR_KEYS = [
  'virtual_office_pc_org_state_v1',
  'virtual_office_pc_workflow_v1',
  'virtual_office_pc_ai_v1',
  'virtual_office_pc_research_v1',
  'virtual_office_pc_content_v1',
  'virtual_office_pc_management_v1',
  SIMPLIFIED_WORKFLOW_STORAGE_KEY,
  'vo_wallpaper_config_v1',
  'vo_graphics_quality_v1',
] as const;

export interface IdStoreDumpEntry {
  key: IDBValidKey;
  value: unknown;
}

export interface BackupSummary {
  employeesCount: number;
  ceoName: string;
  ceoEmployeeId: string;
  tasksCount: number;
  approvalsCount: number;
  candidatesCount: number;
  contentProjectsCount: number;
  contentDraftsCount: number;
  campaignsCount: number;
  performanceRecordsCount: number;
  simplifiedTasksCount: number;
  idbStoreCount: number;
  totalIdbRecords: number;
  localStorageKeyCount: number;
}

export interface VirtualOfficeBackupPayload {
  appId: typeof BACKUP_APP_ID;
  formatVersion: typeof BACKUP_FORMAT_VERSION;
  exportedAt: number;
  exportedFromOrigin: string;
  dbSchemaVersion: number;
  integrityHash: string;
  indexedDb: {
    mainDbName: string;
    mainStores: Record<string, IdStoreDumpEntry[]>;
    simplifiedDbName: string;
    simplifiedRecords: IdStoreDumpEntry[];
  };
  localStorageMirrors: Record<string, string>;
  liveStatesFallback?: {
    orgState?: OrganizationState;
    workflowState?: WorkflowState;
    aiState?: AiSystemState;
    researchState?: ResearchState;
    contentState?: ContentProductionState;
    managementState?: ManagementState;
    simplifiedState?: SimplifiedWorkflowState;
  };
  summary: BackupSummary;
}

export interface InspectedBackupResult {
  valid: boolean;
  error?: string;
  payload?: VirtualOfficeBackupPayload;
  summary?: BackupSummary;
}

function stableChecksum(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `vo_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function computePayloadDigest(payload: Omit<VirtualOfficeBackupPayload, 'integrityHash'>): string {
  const canonical = JSON.stringify({
    appId: payload.appId,
    formatVersion: payload.formatVersion,
    exportedAt: payload.exportedAt,
    dbSchemaVersion: payload.dbSchemaVersion,
    indexedDb: payload.indexedDb,
    localStorageMirrors: payload.localStorageMirrors,
  });
  return stableChecksum(canonical);
}

function readAllFromStore(store: IDBObjectStore): Promise<IdStoreDumpEntry[]> {
  return new Promise((resolve) => {
    const entries: IdStoreDumpEntry[] = [];
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve(entries);
        return;
      }
      entries.push({ key: cursor.key, value: cursor.value });
      cursor.continue();
    };
    req.onerror = () => resolve(entries);
  });
}

async function dumpMainIndexedDb(): Promise<Record<string, IdStoreDumpEntry[]>> {
  const out: Record<string, IdStoreDumpEntry[]> = {};
  const { db } = await openVirtualOfficeDb();
  if (!db) return out;
  try {
    const storeNames = Object.values(IDB_STORES).filter((name) =>
      db.objectStoreNames.contains(name),
    );
    if (storeNames.length === 0) return out;

    const tx = db.transaction(storeNames, 'readonly');
    await Promise.all(
      storeNames.map(async (storeName) => {
        out[storeName] = await readAllFromStore(tx.objectStore(storeName));
      }),
    );
    return out;
  } catch {
    return out;
  } finally {
    db.close();
  }
}

function openSimplifiedDbSafe(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SIMPLIFIED_WORKFLOW_DB_NAME, SIMPLIFIED_WORKFLOW_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SIMPLIFIED_WORKFLOW_STORE_NAME)) {
          db.createObjectStore(SIMPLIFIED_WORKFLOW_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function dumpSimplifiedIndexedDb(): Promise<IdStoreDumpEntry[]> {
  const db = await openSimplifiedDbSafe();
  if (!db) return [];
  try {
    if (!db.objectStoreNames.contains(SIMPLIFIED_WORKFLOW_STORE_NAME)) return [];
    const tx = db.transaction(SIMPLIFIED_WORKFLOW_STORE_NAME, 'readonly');
    return await readAllFromStore(tx.objectStore(SIMPLIFIED_WORKFLOW_STORE_NAME));
  } catch {
    return [];
  } finally {
    db.close();
  }
}

export function buildBackupSummary(params: {
  mainStores: Record<string, IdStoreDumpEntry[]>;
  simplifiedRecords: IdStoreDumpEntry[];
  localStorageMirrors: Record<string, string>;
  liveStatesFallback?: VirtualOfficeBackupPayload['liveStatesFallback'];
}): BackupSummary {
  const { mainStores, simplifiedRecords, localStorageMirrors, liveStatesFallback } = params;

  const parseMirror = <T,>(key: string): T | null => {
    try {
      const raw = localStorageMirrors[key];
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  };

  const orgFromStore = mainStores[IDB_STORES.ORGANIZATION]?.[0]?.value as OrganizationState | undefined;
  const org = orgFromStore ?? parseMirror<OrganizationState>('virtual_office_pc_org_state_v1') ?? liveStatesFallback?.orgState;
  const director = org?.employees?.find((e) => e.id === 'elena' || e.roleTier === 'central_director');

  const wfMirror = parseMirror<WorkflowState>('virtual_office_pc_workflow_v1') ?? liveStatesFallback?.workflowState;
  const tasksCount =
    mainStores[IDB_STORES.TASKS]?.length || wfMirror?.tasks?.length || 0;
  const approvalsCount =
    mainStores[IDB_STORES.APPROVALS]?.length || wfMirror?.approvals?.length || 0;

  const resMirror = parseMirror<ResearchState>('virtual_office_pc_research_v1') ?? liveStatesFallback?.researchState;
  const candidatesCount =
    mainStores[IDB_STORES.PRODUCT_CANDIDATES]?.length || resMirror?.candidates?.length || 0;

  const csMirror = parseMirror<ContentProductionState>('virtual_office_pc_content_v1') ?? liveStatesFallback?.contentState;
  const contentProjectsCount =
    mainStores[IDB_STORES.CONTENT_PROJECTS]?.length || csMirror?.projects?.length || 0;
  const contentDraftsCount =
    mainStores[IDB_STORES.CONTENT_DRAFTS]?.length || csMirror?.drafts?.length || 0;

  const mgmtMirror = parseMirror<ManagementState>('virtual_office_pc_management_v1') ?? liveStatesFallback?.managementState;
  const campaignsCount =
    mainStores[IDB_STORES.CAMPAIGNS]?.length || mgmtMirror?.campaigns?.length || 0;
  const performanceRecordsCount =
    mainStores[IDB_STORES.PERFORMANCE_RECORDS]?.length || mgmtMirror?.performanceRecords?.length || 0;

  const simpStore = simplifiedRecords[0]?.value as SimplifiedWorkflowState | undefined;
  const simpMirror = parseMirror<SimplifiedWorkflowState>(SIMPLIFIED_WORKFLOW_STORAGE_KEY) ?? liveStatesFallback?.simplifiedState;
  const simplifiedTasksCount = (simpStore ?? simpMirror)?.tasks?.length ?? 0;

  const totalIdbRecords =
    Object.values(mainStores).reduce((acc, list) => acc + list.length, 0) + simplifiedRecords.length;

  return {
    employeesCount: org?.employees?.length ?? 0,
    ceoName: director?.name ?? 'Eteng Wowi',
    ceoEmployeeId: director?.employeeId ?? 'Eteng Wowi',
    tasksCount,
    approvalsCount,
    candidatesCount,
    contentProjectsCount,
    contentDraftsCount,
    campaignsCount,
    performanceRecordsCount,
    simplifiedTasksCount,
    idbStoreCount: Object.keys(mainStores).length + (simplifiedRecords.length > 0 ? 1 : 0),
    totalIdbRecords,
    localStorageKeyCount: Object.keys(localStorageMirrors).length,
  };
}

export async function exportAllVirtualOfficeData(
  liveStatesFallback?: VirtualOfficeBackupPayload['liveStatesFallback'],
  storageOverride?: Pick<Storage, 'getItem'>,
): Promise<VirtualOfficeBackupPayload> {
  const [mainStores, simplifiedRecords] = await Promise.all([
    dumpMainIndexedDb(),
    dumpSimplifiedIndexedDb(),
  ]);

  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage ? window.localStorage : undefined);

  const localStorageMirrors: Record<string, string> = {};
  if (storage) {
    for (const key of ALL_LOCAL_STORAGE_MIRROR_KEYS) {
      try {
        const val = storage.getItem(key);
        if (typeof val === 'string' && val.length > 0) {
          localStorageMirrors[key] = val;
        }
      } catch {
        // Ignore read error for optional key
      }
    }
  }

  // Ensure live React states are always included in mirrors if localStorage lacked any key
  if (liveStatesFallback?.orgState && !localStorageMirrors.virtual_office_pc_org_state_v1) {
    localStorageMirrors.virtual_office_pc_org_state_v1 = JSON.stringify(liveStatesFallback.orgState);
  }
  if (liveStatesFallback?.workflowState && !localStorageMirrors.virtual_office_pc_workflow_v1) {
    localStorageMirrors.virtual_office_pc_workflow_v1 = JSON.stringify(liveStatesFallback.workflowState);
  }
  if (liveStatesFallback?.aiState && !localStorageMirrors.virtual_office_pc_ai_v1) {
    localStorageMirrors.virtual_office_pc_ai_v1 = JSON.stringify(liveStatesFallback.aiState);
  }
  if (liveStatesFallback?.researchState && !localStorageMirrors.virtual_office_pc_research_v1) {
    localStorageMirrors.virtual_office_pc_research_v1 = JSON.stringify(liveStatesFallback.researchState);
  }
  if (liveStatesFallback?.contentState && !localStorageMirrors.virtual_office_pc_content_v1) {
    localStorageMirrors.virtual_office_pc_content_v1 = JSON.stringify(liveStatesFallback.contentState);
  }
  if (liveStatesFallback?.managementState && !localStorageMirrors.virtual_office_pc_management_v1) {
    localStorageMirrors.virtual_office_pc_management_v1 = JSON.stringify(liveStatesFallback.managementState);
  }
  if (liveStatesFallback?.simplifiedState && !localStorageMirrors[SIMPLIFIED_WORKFLOW_STORAGE_KEY]) {
    localStorageMirrors[SIMPLIFIED_WORKFLOW_STORAGE_KEY] = JSON.stringify(liveStatesFallback.simplifiedState);
  }

  const basePayload: Omit<VirtualOfficeBackupPayload, 'integrityHash'> = {
    appId: BACKUP_APP_ID,
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAt: Date.now(),
    exportedFromOrigin:
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'desktop-local',
    dbSchemaVersion: VIRTUAL_OFFICE_DB_VERSION,
    indexedDb: {
      mainDbName: VIRTUAL_OFFICE_DB_NAME,
      mainStores,
      simplifiedDbName: SIMPLIFIED_WORKFLOW_DB_NAME,
      simplifiedRecords,
    },
    localStorageMirrors,
    liveStatesFallback,
    summary: buildBackupSummary({
      mainStores,
      simplifiedRecords,
      localStorageMirrors,
      liveStatesFallback,
    }),
  };

  return {
    ...basePayload,
    integrityHash: computePayloadDigest(basePayload),
  };
}

export function inspectBackupPayload(rawJsonText: string): InspectedBackupResult {
  const trimmed = rawJsonText.trim();
  if (!trimmed) {
    return { valid: false, error: 'File backup kosong.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { valid: false, error: 'Format file backup bukan JSON yang valid.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Struktur backup tidak dikenali.' };
  }

  const candidate = parsed as Partial<VirtualOfficeBackupPayload>;
  if (candidate.appId !== BACKUP_APP_ID || candidate.formatVersion !== BACKUP_FORMAT_VERSION) {
    return {
      valid: false,
      error: 'File ini bukan backup resmi Virtual Office AI atau versinya tidak kompatibel.',
    };
  }
  if (!candidate.indexedDb || typeof candidate.indexedDb !== 'object' || !candidate.localStorageMirrors) {
    return { valid: false, error: 'Data store atau mirror penyimpanan tidak lengkap di file backup.' };
  }

  const expectedHash = computePayloadDigest({
    appId: candidate.appId,
    formatVersion: candidate.formatVersion,
    exportedAt: candidate.exportedAt ?? 0,
    exportedFromOrigin: candidate.exportedFromOrigin ?? '',
    dbSchemaVersion: candidate.dbSchemaVersion ?? VIRTUAL_OFFICE_DB_VERSION,
    indexedDb: candidate.indexedDb,
    localStorageMirrors: candidate.localStorageMirrors,
    liveStatesFallback: candidate.liveStatesFallback,
    summary: candidate.summary ?? buildBackupSummary({
      mainStores: candidate.indexedDb.mainStores ?? {},
      simplifiedRecords: candidate.indexedDb.simplifiedRecords ?? [],
      localStorageMirrors: candidate.localStorageMirrors,
      liveStatesFallback: candidate.liveStatesFallback,
    }),
  });

  if (candidate.integrityHash !== expectedHash) {
    return {
      valid: false,
      error: 'Checksum integritas backup tidak cocok. File mungkin rusak atau terpotong.',
    };
  }

  const summary = buildBackupSummary({
    mainStores: candidate.indexedDb.mainStores ?? {},
    simplifiedRecords: candidate.indexedDb.simplifiedRecords ?? [],
    localStorageMirrors: candidate.localStorageMirrors,
    liveStatesFallback: candidate.liveStatesFallback,
  });

  return {
    valid: true,
    payload: { ...(candidate as VirtualOfficeBackupPayload), summary },
    summary,
  };
}

export async function createPreMigrationSafetyBackup(
  liveStatesFallback?: VirtualOfficeBackupPayload['liveStatesFallback'],
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>,
  writeDesktopBackupHook?: (fileName: string, jsonContent: string) => Promise<void>,
): Promise<VirtualOfficeBackupPayload> {
  const snapshot = await exportAllVirtualOfficeData(liveStatesFallback, storageOverride);
  const serialized = JSON.stringify(snapshot);
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage ? window.localStorage : undefined);

  if (storage) {
    try {
      storage.setItem(PRE_MIGRATION_SAFETY_KEY, serialized);
    } catch {
      // If localStorage is near quota, desktop hook below still preserves file backup
    }
  }

  if (writeDesktopBackupHook) {
    const stamp = new Date(snapshot.exportedAt).toISOString().replace(/[:.]/g, '-');
    await writeDesktopBackupHook(`safety-pre-migration-${stamp}.json`, serialized).catch(() => undefined);
  }

  return snapshot;
}

export function getSavedPreMigrationSafetyBackup(
  storageOverride?: Pick<Storage, 'getItem'>,
): VirtualOfficeBackupPayload | null {
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage ? window.localStorage : undefined);
  if (!storage) return null;
  try {
    const raw = storage.getItem(PRE_MIGRATION_SAFETY_KEY);
    if (!raw) return null;
    const inspected = inspectBackupPayload(raw);
    return inspected.valid && inspected.payload ? inspected.payload : null;
  } catch {
    return null;
  }
}

async function restoreMainIndexedDb(
  mainStores: Record<string, IdStoreDumpEntry[]>,
): Promise<void> {
  const { db } = await openVirtualOfficeDb();
  if (!db) return;
  try {
    const storeNames = Object.values(IDB_STORES).filter((name) =>
      db.objectStoreNames.contains(name),
    );
    if (storeNames.length === 0) return;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeNames, 'readwrite');
      for (const storeName of storeNames) {
        const store = tx.objectStore(storeName);
        store.clear();
        const entries = mainStores[storeName] ?? [];
        const hasInLineKey = store.keyPath !== null;
        for (const entry of entries) {
          if (hasInLineKey) {
            store.put(entry.value);
          } else {
            store.put(entry.value, entry.key);
          }
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menulis ulang IndexedDB utama.'));
    });
  } finally {
    db.close();
  }
}

async function restoreSimplifiedIndexedDb(records: IdStoreDumpEntry[]): Promise<void> {
  const db = await openSimplifiedDbSafe();
  if (!db) return;
  try {
    if (!db.objectStoreNames.contains(SIMPLIFIED_WORKFLOW_STORE_NAME)) return;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SIMPLIFIED_WORKFLOW_STORE_NAME, 'readwrite');
      const store = tx.objectStore(SIMPLIFIED_WORKFLOW_STORE_NAME);
      store.clear();
      const hasInLineKey = store.keyPath !== null;
      for (const entry of records) {
        if (hasInLineKey) {
          store.put(entry.value);
        } else {
          store.put(entry.value, entry.key);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Gagal menulis ulang Simplified IndexedDB.'));
    });
  } finally {
    db.close();
  }
}

export interface RestoreBackupOptions {
  confirmOverwrite: boolean;
  currentLiveStates?: VirtualOfficeBackupPayload['liveStatesFallback'];
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  writeDesktopBackupHook?: (fileName: string, jsonContent: string) => Promise<void>;
}

export interface RestoreBackupResult {
  ok: boolean;
  error?: string;
  safetySnapshotCreated: boolean;
  restoredStoreCount: number;
  restoredMirrorCount: number;
  summary?: BackupSummary;
}

export async function restoreBackupSnapshot(
  payload: VirtualOfficeBackupPayload,
  options: RestoreBackupOptions,
): Promise<RestoreBackupResult> {
  if (!options.confirmOverwrite) {
    return {
      ok: false,
      error: 'Konfirmasi penimpaan data wajib disetujui sebelum memulihkan backup.',
      safetySnapshotCreated: false,
      restoredStoreCount: 0,
      restoredMirrorCount: 0,
    };
  }

  // Verify integrity before touching any live data
  const verified = inspectBackupPayload(JSON.stringify(payload));
  if (!verified.valid || !verified.payload) {
    return {
      ok: false,
      error: verified.error ?? 'Backup gagal validasi integritas.',
      safetySnapshotCreated: false,
      restoredStoreCount: 0,
      restoredMirrorCount: 0,
    };
  }

  const storage =
    options.storageOverride ??
    (typeof window !== 'undefined' && window.localStorage ? window.localStorage : undefined);

  // Create automatic safety backup BEFORE overwriting live stores
  let safetyCreated = false;
  try {
    await createPreMigrationSafetyBackup(
      options.currentLiveStates,
      storage,
      options.writeDesktopBackupHook,
    );
    safetyCreated = true;
  } catch {
    safetyCreated = false;
  }

  const validPayload = verified.payload;

  // Restore IndexedDB stores (no-op safely in Node tests without indexedDB)
  await restoreMainIndexedDb(validPayload.indexedDb.mainStores ?? {});
  await restoreSimplifiedIndexedDb(validPayload.indexedDb.simplifiedRecords ?? []);

  // Restore localStorage mirrors safely
  let restoredMirrorCount = 0;
  if (storage) {
    for (const key of ALL_LOCAL_STORAGE_MIRROR_KEYS) {
      const val = validPayload.localStorageMirrors[key];
      if (typeof val === 'string') {
        storage.setItem(key, val);
        restoredMirrorCount += 1;
      } else {
        storage.removeItem(key);
      }
    }
  }

  return {
    ok: true,
    safetySnapshotCreated: safetyCreated,
    restoredStoreCount: Object.keys(validPayload.indexedDb.mainStores ?? {}).length,
    restoredMirrorCount,
    summary: validPayload.summary,
  };
}
