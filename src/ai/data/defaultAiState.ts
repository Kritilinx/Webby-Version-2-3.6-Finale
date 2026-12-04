import { AiSystemState, FreeGeminiModelId } from '../types';

export const FREE_GEMINI_MODEL_OPTIONS: {
  id: FreeGeminiModelId;
  label: string;
  description: string;
}[] = [
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite (Verified Rp0 Free Tier Default)',
    description:
      'Verified Rp0 Free-Tier Gemini model for Product Research, AI Content Production (3 Writers), planning, analysis, and manager reviews.',
  },
];

export const DISABLED_UNVERIFIED_MODELS: { id: string; label: string; reason: string }[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Disabled — Unverified Rp0 Status)',
    reason: 'Disabled in Phase 3.4 Rp0 audit; automatic fallback to paid/unverified models is blocked.',
  },
];

function todayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

const SEED_TS = 1764752000000;

export function createDefaultAiState(now = Date.now()): AiSystemState {
  return {
    schemaVersion: 2,
    config: {
      providerKind: 'gemini_free',
      modelId: 'gemini-3.1-flash-lite',
      thinkingLevel: 'LOW',
      timeoutMs: 25_000,
      maxRequestsPerDay: 200,
      maxRequestsPerMinute: 10,
      maxRequestsPerEmployeePerDay: 30,
      maxTokensPerDay: 250_000,
      maxConcurrency: 3,
      allowMockFallback: true,
      isPaused: false,
      pauseReason: null,
    },
    connectionStatus: {
      checkedAt: null,
      connected: false,
      hasApiKey: false,
      providerKind: 'gemini_free',
      modelId: 'gemini-3.1-flash-lite',
      freeTierStatus: 'Unverified',
      zeroCostMode: true,
      message: 'Click "Check Connection" to verify local server Gemini Free Tier (gemini-3.1-flash-lite) status.',
    },
    usage: {
      totalRequests: 0,
      successfulRequests: 0,
      errorCount: 0,
      rateLimitHits: 0,
      quotaExhaustedHits: 0,
      estimatedPromptTokens: 0,
      estimatedOutputTokens: 0,
      estimatedTotalTokens: 0,
      dailyWindowDate: todayKey(now),
      requestsToday: 0,
      recentRequestTimestamps: [],
      perEmployeeToday: {},
      lastError: null,
      lastRequestAt: null,
    },
    employeeStatuses: {},
    workingMemories: [
      {
        id: 'mem_seed_arjun_1',
        employeeId: 'arjun',
        kind: 'preference',
        content: 'Always list Rp0 tooling assumptions and verification gaps explicitly at the top of feasibility briefs.',
        verified: true,
        createdAt: SEED_TS,
      },
      {
        id: 'mem_seed_noah_1',
        employeeId: 'noah',
        kind: 'correction_lesson',
        content: 'Keep IndexedDB schema upgrades additive on virtual_office_pc_db so Phase 3.1/3.2 stores remain intact.',
        sourceTaskId: 'task_eng_sub_audit_ui',
        verified: true,
        createdAt: SEED_TS,
      },
      {
        id: 'mem_seed_sora_1',
        employeeId: 'sora',
        kind: 'preference',
        content: 'Audit every aff_1 Threads draft across all 10 quality criteria and keep Owner approval mandatory before publishing.',
        sourceTaskId: 'task_creative_editorial_draft',
        verified: true,
        createdAt: SEED_TS,
      },
      {
        id: 'mem_seed_writer1_1',
        employeeId: 'writer_1',
        kind: 'preference',
        content: 'Start from an everyday phenomenon, explain the surprising science or history clearly, and bridge organically under aff_1.',
        verified: true,
        createdAt: SEED_TS,
      },
      {
        id: 'mem_seed_writer2_1',
        employeeId: 'writer_2',
        kind: 'preference',
        content: 'Open with an empathetic daily-life story without inventing testimonials, unpack root cause, then offer a gentle solution.',
        verified: true,
        createdAt: SEED_TS,
      },
      {
        id: 'mem_seed_writer3_1',
        employeeId: 'writer_3',
        kind: 'preference',
        content: 'Expose common misconceptions and compare practical value using only verified brief facts under aff_1.',
        verified: true,
        createdAt: SEED_TS,
      },
    ],
    companyKnowledge: [
      {
        id: 'know_rp0_policy',
        title: 'Rp0 Zero-Cost Operational Mandate',
        summary:
          'All tools, storage, and AI usage must remain at Rp0 using Google Gemini Free Tier or local browser IndexedDB.',
        divisionId: null,
        verified: true,
        verifiedBy: 'owner_primary',
        updatedAt: SEED_TS,
      },
      {
        id: 'know_owner_gates',
        title: 'Mandatory Owner Product & Publication Approvals',
        summary:
          'Owner must approve every product before content production begins and every written piece prior to publication. Completed status never implies publish permission.',
        divisionId: null,
        verified: true,
        verifiedBy: 'owner_primary',
        updatedAt: SEED_TS,
      },
      {
        id: 'know_unverified_note',
        title: 'Pending Benchmark Hypothesis: Weekend Readership Peak',
        summary:
          'Preliminary hypothesis suggesting weekend release cadence may improve readership; not yet verified by Research.',
        divisionId: 'div_research',
        verified: false,
        verifiedBy: null,
        updatedAt: SEED_TS,
      },
    ],
    executions: [],
    queue: [],
    lastSavedAt: now,
  };
}
