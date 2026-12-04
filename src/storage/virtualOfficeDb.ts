export const VIRTUAL_OFFICE_DB_NAME = 'virtual_office_pc_db';
export const VIRTUAL_OFFICE_DB_VERSION = 6;

export const IDB_STORES = {
  ORGANIZATION: 'organization_store',
  TASKS: 'tasks_store',
  MESSAGES: 'task_messages_store',
  APPROVALS: 'approvals_store',
  ACTIVITY_LOGS: 'activity_logs_store',
  WORKFLOW_META: 'workflow_meta_store',
  AI_STATE: 'ai_state_store',
  PRODUCT_CANDIDATES: 'product_candidates',
  PRODUCT_RESEARCH_SESSIONS: 'product_research_sessions',
  PRODUCT_RESEARCH_DOSSIERS: 'product_research_dossiers',
  PRODUCT_SOURCES: 'product_sources',
  PRODUCT_SCORING_CONFIGS: 'product_scoring_configs',
  PRODUCT_APPROVAL_RECORDS: 'product_approval_records',
  CONTENT_PROJECTS: 'content_projects',
  CONTENT_BRIEFS: 'content_briefs',
  CONTENT_DRAFTS: 'content_drafts',
  CONTENT_REVISIONS: 'content_revisions',
  CONTENT_QUALITY_REVIEWS: 'content_quality_reviews',
  CONTENT_SIMILARITY_REPORTS: 'content_similarity_reports',
  CAMPAIGNS: 'campaign_store',
  CAMPAIGN_PUBLICATIONS: 'campaign_publications_store',
  PERFORMANCE_RECORDS: 'performance_records_store',
  PERFORMANCE_IMPORTS: 'performance_imports_store',
  PERFORMANCE_FEEDBACK: 'performance_feedback_store',
  DIRECTOR_REPORTS: 'director_reports_store',
} as const;

export interface DbOpenResult {
  db: IDBDatabase | null;
  error?: string;
}

/**
 * Opens the single shared Virtual Office IndexedDB instance (schema v6).
 * Safe additive upgrade from Phase 3.1-3.5: preserves all existing v1-v5 stores untouched
 * while adding structured stores for Phase 3.6 Management & Performance Feedback Engine.
 */
export function openVirtualOfficeDb(): Promise<DbOpenResult> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve({ db: null, error: 'IndexedDB is unavailable in this environment.' });
  }

  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VIRTUAL_OFFICE_DB_NAME, VIRTUAL_OFFICE_DB_VERSION);

      req.onupgradeneeded = () => {
        const db = req.result;

        if (!db.objectStoreNames.contains(IDB_STORES.ORGANIZATION)) {
          db.createObjectStore(IDB_STORES.ORGANIZATION);
        }

        if (!db.objectStoreNames.contains(IDB_STORES.TASKS)) {
          const taskStore = db.createObjectStore(IDB_STORES.TASKS, { keyPath: 'taskId' });
          taskStore.createIndex('divisionId', 'divisionId', { unique: false });
          taskStore.createIndex('assignedTo', 'assignedTo', { unique: false });
          taskStore.createIndex('status', 'status', { unique: false });
          taskStore.createIndex('parentTaskId', 'parentTaskId', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.MESSAGES)) {
          const msgStore = db.createObjectStore(IDB_STORES.MESSAGES, { keyPath: 'id' });
          msgStore.createIndex('taskId', 'taskId', { unique: false });
          msgStore.createIndex('createdAt', 'createdAt', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.APPROVALS)) {
          const appStore = db.createObjectStore(IDB_STORES.APPROVALS, { keyPath: 'id' });
          appStore.createIndex('taskId', 'taskId', { unique: false });
          appStore.createIndex('type', 'type', { unique: false });
          appStore.createIndex('status', 'status', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.ACTIVITY_LOGS)) {
          const logStore = db.createObjectStore(IDB_STORES.ACTIVITY_LOGS, { keyPath: 'id' });
          logStore.createIndex('timestamp', 'timestamp', { unique: false });
          logStore.createIndex('actorId', 'actorId', { unique: false });
          logStore.createIndex('divisionId', 'divisionId', { unique: false });
          logStore.createIndex('activityType', 'activityType', { unique: false });
          logStore.createIndex('taskId', 'taskId', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.WORKFLOW_META)) {
          db.createObjectStore(IDB_STORES.WORKFLOW_META);
        }

        if (!db.objectStoreNames.contains(IDB_STORES.AI_STATE)) {
          db.createObjectStore(IDB_STORES.AI_STATE);
        }

        if (!db.objectStoreNames.contains(IDB_STORES.PRODUCT_CANDIDATES)) {
          const store = db.createObjectStore(IDB_STORES.PRODUCT_CANDIDATES, { keyPath: 'id' });
          store.createIndex('canonicalKey', 'canonicalKey', { unique: false });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('sessionId', 'sessionId', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.PRODUCT_RESEARCH_SESSIONS)) {
          const store = db.createObjectStore(IDB_STORES.PRODUCT_RESEARCH_SESSIONS, { keyPath: 'id' });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('taskId', 'taskId', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.PRODUCT_RESEARCH_DOSSIERS)) {
          const store = db.createObjectStore(IDB_STORES.PRODUCT_RESEARCH_DOSSIERS, { keyPath: 'id' });
          store.createIndex('productId', 'productId', { unique: false });
          store.createIndex('sessionId', 'sessionId', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.PRODUCT_SOURCES)) {
          const store = db.createObjectStore(IDB_STORES.PRODUCT_SOURCES, { keyPath: 'id' });
          store.createIndex('productId', 'productId', { unique: false });
          store.createIndex('sourceType', 'sourceType', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.PRODUCT_SCORING_CONFIGS)) {
          const store = db.createObjectStore(IDB_STORES.PRODUCT_SCORING_CONFIGS, { keyPath: 'id' });
          store.createIndex('version', 'version', { unique: false });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.PRODUCT_APPROVAL_RECORDS)) {
          const store = db.createObjectStore(IDB_STORES.PRODUCT_APPROVAL_RECORDS, { keyPath: 'id' });
          store.createIndex('productId', 'productId', { unique: false });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('workflowApprovalId', 'workflowApprovalId', { unique: false });
        }

        // Phase 3.5 Content Production stores
        if (!db.objectStoreNames.contains(IDB_STORES.CONTENT_PROJECTS)) {
          const store = db.createObjectStore(IDB_STORES.CONTENT_PROJECTS, { keyPath: 'id' });
          store.createIndex('productId', 'productId', { unique: false });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.CONTENT_BRIEFS)) {
          const store = db.createObjectStore(IDB_STORES.CONTENT_BRIEFS, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
          store.createIndex('productId', 'productId', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.CONTENT_DRAFTS)) {
          const store = db.createObjectStore(IDB_STORES.CONTENT_DRAFTS, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
          store.createIndex('writerId', 'writerId', { unique: false });
          store.createIndex('status', 'status', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.CONTENT_REVISIONS)) {
          const store = db.createObjectStore(IDB_STORES.CONTENT_REVISIONS, { keyPath: 'id' });
          store.createIndex('draftId', 'draftId', { unique: false });
          store.createIndex('projectId', 'projectId', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.CONTENT_QUALITY_REVIEWS)) {
          const store = db.createObjectStore(IDB_STORES.CONTENT_QUALITY_REVIEWS, { keyPath: 'id' });
          store.createIndex('draftId', 'draftId', { unique: false });
          store.createIndex('projectId', 'projectId', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.CONTENT_SIMILARITY_REPORTS)) {
          const store = db.createObjectStore(IDB_STORES.CONTENT_SIMILARITY_REPORTS, { keyPath: 'id' });
          store.createIndex('projectId', 'projectId', { unique: false });
        }

        // Phase 3.6 Management & Performance Feedback stores
        if (!db.objectStoreNames.contains(IDB_STORES.CAMPAIGNS)) {
          const store = db.createObjectStore(IDB_STORES.CAMPAIGNS, { keyPath: 'campaignId' });
          store.createIndex('productId', 'productId', { unique: false });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.CAMPAIGN_PUBLICATIONS)) {
          const store = db.createObjectStore(IDB_STORES.CAMPAIGN_PUBLICATIONS, { keyPath: 'id' });
          store.createIndex('campaignId', 'campaignId', { unique: false });
          store.createIndex('contentProjectId', 'contentProjectId', { unique: false });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('platform', 'platform', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.PERFORMANCE_RECORDS)) {
          const store = db.createObjectStore(IDB_STORES.PERFORMANCE_RECORDS, { keyPath: 'id' });
          store.createIndex('campaignId', 'campaignId', { unique: false });
          store.createIndex('productId', 'productId', { unique: false });
          store.createIndex('writerId', 'writerId', { unique: false });
          store.createIndex('contentId', 'contentId', { unique: false });
          store.createIndex('platform', 'platform', { unique: false });
          store.createIndex('measurementDate', 'measurementDate', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.PERFORMANCE_IMPORTS)) {
          const store = db.createObjectStore(IDB_STORES.PERFORMANCE_IMPORTS, { keyPath: 'id' });
          store.createIndex('importedAt', 'importedAt', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.PERFORMANCE_FEEDBACK)) {
          const store = db.createObjectStore(IDB_STORES.PERFORMANCE_FEEDBACK, { keyPath: 'id' });
          store.createIndex('ownerDecision', 'ownerDecision', { unique: false });
          store.createIndex('targetDivisionId', 'targetDivisionId', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }

        if (!db.objectStoreNames.contains(IDB_STORES.DIRECTOR_REPORTS)) {
          const store = db.createObjectStore(IDB_STORES.DIRECTOR_REPORTS, { keyPath: 'id' });
          store.createIndex('periodType', 'periodType', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };

      req.onsuccess = () => resolve({ db: req.result });
      req.onerror = () =>
        resolve({ db: null, error: req.error?.message || 'Failed to open IndexedDB.' });
      req.onblocked = () =>
        resolve({ db: null, error: 'IndexedDB upgrade blocked by another active tab.' });
    } catch (err) {
      resolve({
        db: null,
        error: err instanceof Error ? err.message : 'Unexpected IndexedDB initialization error.',
      });
    }
  });
}
