import { ContentProductionState } from '../types';

export function createDefaultContentState(now = Date.now()): ContentProductionState {
  return {
    schemaVersion: 1,
    projects: [],
    briefs: [],
    drafts: [],
    revisions: [],
    qualityReviews: [],
    similarityReports: [],
    lastSavedAt: now,
  };
}
