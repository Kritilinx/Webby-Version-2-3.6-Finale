import { createDefaultContentState } from '../../content/data/defaultContentState';
import {
  DEFAULT_RESEARCH_SETTINGS,
  createDefaultScoringConfig,
} from '../../research/data/defaultResearchState';
import { ResearchState } from '../../research/types';
import { createDefaultWorkflowState } from '../../workflow/data/defaultWorkflow';
import { SIMPLIFIED_WORKFLOW_ENABLED } from '../featureFlag';
import {
  SimplifiedResearchReport,
  SimplifiedTaskRecord,
  SimplifiedWorkflowState,
  SimplifiedWritingReport,
} from '../types';

export const SIMPLIFIED_WORKFLOW_DB_NAME = 'virtual_office_simplified_workflow_v1';
export const SIMPLIFIED_WORKFLOW_DB_VERSION = 1;
export const SIMPLIFIED_WORKFLOW_STORE_NAME = 'simplified_state_store';
export const SIMPLIFIED_WORKFLOW_STORAGE_KEY = 'virtual_office_simplified_workflow_v1';
const RECORD_KEY = 'singleton_simplified_state';

/**
 * Clean, seed-free sandbox ResearchState for Simplified Workflow so Auto tasks
 * never fall back to static 2-product dummy seeds from earlier versions.
 */
export function createCleanSimplifiedResearchState(now = Date.now()): ResearchState {
  return {
    schemaVersion: 1,
    candidates: [],
    sessions: [],
    dossiers: [],
    sources: [],
    scoringConfigs: [createDefaultScoringConfig(now)],
    approvalRecords: [],
    settings: { ...DEFAULT_RESEARCH_SETTINGS },
    lastSavedAt: now,
  };
}

export function createDefaultSimplifiedWorkflowState(now = Date.now()): SimplifiedWorkflowState {
  return {
    schemaVersion: 1,
    featureFlagEnabled: SIMPLIFIED_WORKFLOW_ENABLED,
    tasks: [],
    researchReports: [],
    writingReports: [],
    notifications: [],
    sandboxResearch: createCleanSimplifiedResearchState(now),
    sandboxContent: createDefaultContentState(now),
    sandboxWorkflow: createDefaultWorkflowState(),
    lastSavedAt: now,
  };
}

function normalizeTaskRecord(raw: SimplifiedTaskRecord): SimplifiedTaskRecord {
  const directorName =
    raw.directorId === 'elena' && raw.directorName === 'Elena Vance'
      ? 'Eteng Wowi'
      : raw.directorName;
  return {
    ...raw,
    directorName,
    researchMode: raw.researchMode ?? 'auto',
    sourceData: raw.sourceData ?? {
      mode: raw.researchMode ?? 'auto',
      originLabel: 'Auto Discovery',
      manualUrl: null,
    },
    researchReportId: raw.researchReportId ?? raw.reportIds?.[0] ?? null,
  };
}

function normalizeResearchReport(raw: SimplifiedResearchReport): SimplifiedResearchReport {
  const directorName =
    raw.directorId === 'elena' && raw.directorName === 'Elena Vance'
      ? 'Eteng Wowi'
      : raw.directorName;
  return {
    ...raw,
    directorName,
    researchMode: raw.researchMode ?? 'auto',
    reportStatus:
      raw.reportStatus ??
      (raw.selectedProductId ? 'Produk Sudah Dipilih' : 'Siap Diperiksa'),
    targetDiscoveryCount: raw.targetDiscoveryCount ?? 20,
    targetAnalysisCount: raw.targetAnalysisCount ?? 10,
    shortfallExplanation: raw.shortfallExplanation ?? '',
    sourceSummary: raw.sourceSummary ?? '',
    recommendations: Array.isArray(raw.recommendations)
      ? raw.recommendations.map((rec) => ({
          ...rec,
          reviewCountLabel: rec.reviewCountLabel ?? 'Tidak Tersedia',
          productAnalysisSummary:
            rec.productAnalysisSummary ?? rec.recommendationReason ?? '',
          suitabilityScore: rec.suitabilityScore ?? rec.totalScore ?? 0,
          provenanceBreakdown: rec.provenanceBreakdown ?? {
            urlSource: rec.dataStatus === 'Simulated / Mock' ? 'Simulated / Mock' : 'Owner Provided',
            titleSource: rec.dataStatus === 'Simulated / Mock' ? 'Simulated / Mock' : 'Owner Provided',
            metricsSource: rec.dataStatus,
            analysisSource: 'AI Inference',
          },
          missingDataFields: Array.isArray(rec.missingDataFields)
            ? rec.missingDataFields
            : [],
          publicLimitationNote: rec.publicLimitationNote ?? null,
        }))
      : [],
  };
}

function normalizeWritingReport(raw: SimplifiedWritingReport): SimplifiedWritingReport {
  const directorName =
    raw.directorId === 'elena' && raw.directorName === 'Elena Vance'
      ? 'Eteng Wowi'
      : raw.directorName;
  return {
    ...raw,
    directorName,
    researchMode: raw.researchMode ?? 'auto',
  };
}

function normalizeSimplifiedState(
  raw: unknown,
  fallbackNow = Date.now(),
): SimplifiedWorkflowState {
  const defaults = createDefaultSimplifiedWorkflowState(fallbackNow);
  if (!raw || typeof raw !== 'object') return defaults;
  const candidate = raw as Partial<SimplifiedWorkflowState>;
  return {
    schemaVersion: 1,
    featureFlagEnabled: SIMPLIFIED_WORKFLOW_ENABLED,
    tasks: Array.isArray(candidate.tasks)
      ? candidate.tasks.map(normalizeTaskRecord)
      : defaults.tasks,
    researchReports: Array.isArray(candidate.researchReports)
      ? candidate.researchReports.map(normalizeResearchReport)
      : defaults.researchReports,
    writingReports: Array.isArray(candidate.writingReports)
      ? candidate.writingReports.map(normalizeWritingReport)
      : defaults.writingReports,
    notifications: Array.isArray(candidate.notifications)
      ? candidate.notifications
      : defaults.notifications,
    sandboxResearch:
      candidate.sandboxResearch && Array.isArray(candidate.sandboxResearch.candidates)
        ? candidate.sandboxResearch
        : defaults.sandboxResearch,
    sandboxContent:
      candidate.sandboxContent && Array.isArray(candidate.sandboxContent.projects)
        ? candidate.sandboxContent
        : defaults.sandboxContent,
    sandboxWorkflow:
      candidate.sandboxWorkflow && Array.isArray(candidate.sandboxWorkflow.tasks)
        ? candidate.sandboxWorkflow
        : defaults.sandboxWorkflow,
    lastSavedAt:
      typeof candidate.lastSavedAt === 'number' ? candidate.lastSavedAt : defaults.lastSavedAt,
  };
}

function openSimplifiedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(SIMPLIFIED_WORKFLOW_DB_NAME, SIMPLIFIED_WORKFLOW_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SIMPLIFIED_WORKFLOW_STORE_NAME)) {
        db.createObjectStore(SIMPLIFIED_WORKFLOW_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed opening Simplified IDB'));
  });
}

async function readIdbRecord(): Promise<SimplifiedWorkflowState | null> {
  if (typeof indexedDB === 'undefined') return null;
  let db: IDBDatabase | null = null;
  try {
    db = await openSimplifiedDb();
    return await new Promise<SimplifiedWorkflowState | null>((resolve) => {
      const tx = db!.transaction(SIMPLIFIED_WORKFLOW_STORE_NAME, 'readonly');
      const store = tx.objectStore(SIMPLIFIED_WORKFLOW_STORE_NAME);
      const req = store.get(RECORD_KEY);
      req.onsuccess = () => {
        if (!req.result) {
          resolve(null);
          return;
        }
        resolve(normalizeSimplifiedState(req.result));
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

async function writeIdbRecord(state: SimplifiedWorkflowState): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  let db: IDBDatabase | null = null;
  try {
    db = await openSimplifiedDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(SIMPLIFIED_WORKFLOW_STORE_NAME, 'readwrite');
      tx.objectStore(SIMPLIFIED_WORKFLOW_STORE_NAME).put(state, RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed writing Simplified IDB'));
    });
  } finally {
    db?.close();
  }
}

export function loadSimplifiedStateSync(): SimplifiedWorkflowState {
  if (typeof localStorage === 'undefined') {
    return createDefaultSimplifiedWorkflowState();
  }
  try {
    const raw = localStorage.getItem(SIMPLIFIED_WORKFLOW_STORAGE_KEY);
    if (!raw) return createDefaultSimplifiedWorkflowState();
    return normalizeSimplifiedState(JSON.parse(raw));
  } catch {
    return createDefaultSimplifiedWorkflowState();
  }
}

export async function hydrateSimplifiedDurable(
  currentSync: SimplifiedWorkflowState,
): Promise<{ state: SimplifiedWorkflowState; storageWarning: string | null }> {
  const fromIdb = await readIdbRecord();
  if (fromIdb && fromIdb.lastSavedAt > currentSync.lastSavedAt) {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(SIMPLIFIED_WORKFLOW_STORAGE_KEY, JSON.stringify(fromIdb));
      } catch {
        // Ignore quota warning on secondary mirror
      }
    }
    return { state: fromIdb, storageWarning: null };
  }
  void writeIdbRecord(currentSync).catch(() => undefined);
  return { state: currentSync, storageWarning: null };
}

export function persistSimplifiedState(
  next: SimplifiedWorkflowState,
  onError?: (message: string) => void,
): SimplifiedWorkflowState {
  const stamped: SimplifiedWorkflowState = {
    ...next,
    featureFlagEnabled: SIMPLIFIED_WORKFLOW_ENABLED,
    lastSavedAt: Date.now(),
  };

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SIMPLIFIED_WORKFLOW_STORAGE_KEY, JSON.stringify(stamped));
    } catch (err) {
      onError?.(
        err instanceof Error
          ? `Penyimpanan lokal Simplified Workflow penuh: ${err.message}`
          : 'Gagal menyimpan Simplified Workflow ke localStorage.',
      );
    }
  }

  void writeIdbRecord(stamped).catch((err) => {
    onError?.(
      err instanceof Error
        ? `Gagal menyimpan Simplified Workflow ke IndexedDB: ${err.message}`
        : 'Gagal menyimpan Simplified Workflow ke IndexedDB.',
    );
  });

  return stamped;
}

export function resetSimplifiedStorage(now = Date.now()): SimplifiedWorkflowState {
  const fresh = createDefaultSimplifiedWorkflowState(now);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SIMPLIFIED_WORKFLOW_STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // Ignore
    }
  }
  void writeIdbRecord(fresh).catch(() => undefined);
  return fresh;
}
