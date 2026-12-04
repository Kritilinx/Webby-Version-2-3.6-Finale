import { ManagementState } from '../types';

export function createDefaultManagementState(now = Date.now()): ManagementState {
  return {
    schemaVersion: 1,
    campaigns: [],
    publications: [],
    performanceRecords: [],
    performanceImports: [],
    feedbackRecords: [],
    directorReports: [],
    lastSavedAt: now,
  };
}
