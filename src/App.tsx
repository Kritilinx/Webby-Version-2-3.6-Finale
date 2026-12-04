import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LightingMood, OFFICE_ZONES, ZoneId } from './scene/constants/officeData';
import {
  GraphicsQuality,
  loadGraphicsQualitySync,
  persistGraphicsQuality,
} from './scene/constants/graphicsSettings';
import { OfficeCaptureFn, OfficeScene } from './scene/OfficeScene';
import { OfficeHUD } from './components/OfficeHUD';
import { WallpaperSetupModal } from './components/wallpaper/WallpaperSetupModal';
import {
  DesktopWorkspaceModal,
  DesktopWorkspaceTab,
} from './components/desktop/DesktopWorkspaceModal';
import {
  confirmDesktopAppClose,
  DEFAULT_WEB_RUNTIME_INFO,
  DesktopRuntimeInfo,
  initializeDesktopRuntime,
  isTauriDesktopRuntime,
  refreshDesktopRuntimeInfo,
  restartDesktopBackend,
  setDesktopCloseGuard,
  toggleDesktopFullscreen,
} from './desktop/tauriBridge';
import {
  resolveAutoLightingMood,
  WallpaperConfig,
  WallpaperHudStyle,
} from './wallpaper/types';
import {
  loadWallpaperConfigSync,
  parseWallpaperConfigFromSearch,
  persistWallpaperConfig,
} from './wallpaper/wallpaperUrl';
import {
  AiStudioTab,
  AiStudioWorkspaceModal,
} from './components/ai/AiStudioWorkspaceModal';
import {
  OrganizationTab,
  OrganizationWorkspaceModal,
} from './components/organization/OrganizationWorkspaceModal';
import {
  OperationsTab,
  OperationsWorkspaceModal,
} from './components/workflow/OperationsWorkspaceModal';
import {
  ProductResearchWorkspaceModal,
  ResearchWorkspaceTab,
} from './components/research/ProductResearchWorkspaceModal';
import {
  ContentProductionWorkspaceModal,
  ContentWorkspaceTab,
} from './components/content/ContentProductionWorkspaceModal';
import { ManagementWorkspaceModal } from './components/management/ManagementWorkspaceModal';
import {
  WhiteboardModalTab,
  WhiteboardReportModal,
} from './components/simplified/WhiteboardReportModal';
import { SIMPLIFIED_WORKFLOW_ENABLED } from './simplified/featureFlag';
import {
  createSimplifiedAffiliateTask,
  decideWriterReportOwnerOnly,
  markSimplifiedNotificationsRead,
  retryFailedWriterInSimplifiedTask,
  selectProductOwnerOnly,
} from './simplified/logic/directorOrchestrator';
import {
  hydrateSimplifiedDurable,
  loadSimplifiedStateSync,
  persistSimplifiedState,
  resetSimplifiedStorage,
} from './simplified/storage/simplifiedStorage';
import { SimplifiedWorkflowState } from './simplified/types';
import {
  analyzePerformanceWithAi,
  decideFeedbackRecommendationOwnerOnly,
  extractApprovedFeedbackForScope,
} from './management/logic/aiPerformanceFeedbackEngine';
import {
  archiveCampaignRecord,
  createCampaignRecord,
  synchronizeCampaignsWithAppState,
  transitionCampaignStatus,
} from './management/logic/campaignEngine';
import { generateDirectorReport } from './management/logic/directorAnalyticsEngine';
import { recordManualPublication } from './management/logic/manualPublishingEngine';
import {
  commitPerformanceCsvImport,
  recordManualPerformanceEntry,
} from './management/logic/performanceAnalyticsEngine';
import {
  buildUnifiedApprovalQueue,
  decideUnifiedApprovalOwnerOnly,
} from './management/logic/unifiedApprovalService';
import {
  hydrateManagementDurable,
  loadManagementSync,
  persistManagementState,
} from './management/storage/managementStorage';
import { ManagementState, ManagementWorkspaceTab } from './management/types';
import {
  assignBriefToThreeWriters,
  ContentMutationResult,
  createProjectBriefByManager,
  decideContentOwnerApproval,
  directorReviewProjectToOwner,
  executeTargetedWriterRevision,
  executeWritersParallel,
  markDraftReadyForManualPublishing,
  reviewDraftByManager,
  startContentProjectFromApprovedProduct,
  submitProjectToCentralDirector,
} from './content/logic/contentWorkflowBridge';
import {
  hydrateContentDurable,
  loadContentSync,
  persistContentState,
  resetContentStorage,
} from './content/storage/contentStorage';
import { ContentProductionState } from './content/types';
import {
  analyzeProductCandidateWithAi,
  buildDeterministicDossier,
} from './research/logic/productAnalysisEngine';
import {
  AddProductCandidateInput,
  importShopeeAffiliateCsv,
  registerProductCandidate,
} from './research/logic/productDiscovery';
import { getActiveScoringConfig } from './research/logic/productScoring';
import {
  computeTargetShortfallExplanation,
  decideProductApprovalOwnerOnly,
  directorSubmitRecommendationsToOwner,
  findResearchHierarchyActors,
  managerReviewAndForwardToDirector,
  ResearchMutationResult,
  runBoundedResearchBatch,
  startResearchSessionChain,
  stopOrResumeResearchSession,
  submitResearchToManager,
  updateScoringConfigWithRescore,
} from './research/logic/researchWorkflowBridge';
import {
  ManualShopeeProductInput,
  ManualShopeeProductPatch,
  saveManualShopeeProduct,
  submitManualProductForOwnerApproval,
  updateManualShopeeProduct,
} from './research/logic/manualProductIntake';
import {
  hydrateResearchDurable,
  loadResearchSync,
  persistResearchState,
  resetResearchStorage,
} from './research/storage/researchStorage';
import { ResearchSettings, ResearchState, ScoringWeights } from './research/types';
import {
  addCompanyKnowledgeItem,
  addWorkingMemoryItem,
  deleteCompanyKnowledgeItem,
  deleteWorkingMemoryItem,
  executeTaskWithAi,
  processAiQueueBatch,
  runDirectorPlanWithAi,
  runManagerBreakdownWithAi,
  runManagerReviewDraftWithAi,
  toggleVerifyCompanyKnowledge,
} from './ai/logic/aiWorkflowExecutor';
import {
  pauseAiProcessing,
  resumeAiProcessing,
  updateAiConfiguration,
} from './ai/logic/quotaManager';
import {
  fetchAiBridgeStatus,
  fetchServerAiHealth,
  GeminiFreeTierProvider,
  pauseAiBridge,
  resumeAiBridge,
  retryAiBridgeFailed,
  switchAiBridgeProvider,
  syncAiBridgeConfig,
} from './ai/providers/geminiProvider';
import { MockAiProvider } from './ai/providers/mockAiProvider';
import {
  hydrateAiStateDurable,
  loadAiStateSync,
  persistAiState,
  resetAiStorage,
} from './ai/storage/aiStorage';
import {
  AiBridgeStatusSnapshot,
  AiConfiguration,
  AiEmployeeStatus,
  AiExecutionActionType,
  AiProviderKind,
  AiSystemState,
  EmployeeWorkingMemoryItem,
} from './ai/types';
import {
  createDivision,
  createEmployee,
  DivisionInput,
  EmployeeInput,
  moveEmployeeDivision,
  toggleDivisionActive,
  toggleEmployeeActive,
  updateCompanyAndOwner,
  updateDivision,
  updateEmployee,
} from './organization/logic/organizationService';
import {
  hydrateOrganizationDurable,
  loadOrganizationSync,
  persistOrganizationState,
  resetOrganizationStorage,
} from './organization/storage/orgStorage';
import { OrganizationMutationResult, OrganizationState } from './organization/types';
import {
  acceptAssignedTask,
  assignTask,
  attemptPublishTask,
  cancelTask,
  createTask,
  CreateTaskInput,
  decideApproval,
  postTaskMessage,
  rejectAssignedTask,
  requestApproval,
  reviewTaskSubmission,
  submitTaskProgress,
  submitTaskResult,
  transitionTaskStatus,
  updateTaskDetails,
  UpdateTaskPatch,
} from './workflow/logic/workflowService';
import {
  hydrateWorkflowDurable,
  loadWorkflowSync,
  persistWorkflowState,
  resetWorkflowStorage,
} from './workflow/storage/workflowStorage';
import {
  ApprovalStatus,
  ApprovalType,
  TaskAttachmentMeta,
  TaskMessageKind,
  TaskStatus,
  WorkflowMutationResult,
  WorkflowState,
} from './workflow/types';
import { OfficeSimulationEngine } from './simulation/engine/simulationEngine';
import { BubbleDisplayMode, CharacterSnapshot } from './simulation/types';
import { fetchLocalWeather, LiveWeatherData } from './services/weatherService';

function getComputerClockInfo(): { time: string; period: string; dateLabel: string } {
  const now = new Date();
  const h = now.getHours();
  const period =
    h >= 5 && h < 12 ? 'Morning' : h >= 12 && h < 17 ? 'Afternoon' : h >= 17 && h < 21 ? 'Evening' : 'Night';
  return {
    time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    period,
    dateLabel: now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
  };
}

export default function App() {
  const [orgState, setOrgState] = useState<OrganizationState>(() => loadOrganizationSync());
  const [workflowState, setWorkflowState] = useState<WorkflowState>(() => loadWorkflowSync());
  const [aiState, setAiState] = useState<AiSystemState>(() => loadAiStateSync());
  const [researchState, setResearchState] = useState<ResearchState>(() => loadResearchSync());
  const [contentState, setContentState] = useState<ContentProductionState>(() => loadContentSync());
  const [managementState, setManagementState] = useState<ManagementState>(() => loadManagementSync());
  const [simplifiedState, setSimplifiedState] = useState<SimplifiedWorkflowState>(() =>
    loadSimplifiedStateSync(),
  );
  const [workflowStorageWarning, setWorkflowStorageWarning] = useState<string | null>(null);
  const [aiStorageWarning, setAiStorageWarning] = useState<string | null>(null);
  const [researchStorageWarning, setResearchStorageWarning] = useState<string | null>(null);
  const [contentStorageWarning, setContentStorageWarning] = useState<string | null>(null);
  const [managementStorageWarning, setManagementStorageWarning] = useState<string | null>(null);
  const [simplifiedStorageWarning, setSimplifiedStorageWarning] = useState<string | null>(null);

  const engine = useMemo(() => {
    const sim = new OfficeSimulationEngine(orgState);
    sim.syncWithTasks(workflowState.tasks);
    sim.syncWithAiStatuses(aiState.employeeStatuses);
    sim.syncWithContentState(contentState.projects, contentState.drafts);
    return sim;
  }, []);

  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [orgActiveTab, setOrgActiveTab] = useState<OrganizationTab>('overview');
  const [orgSelectedEmployeeId, setOrgSelectedEmployeeId] = useState<string | null>(
    () => orgState.employees[0]?.id ?? null,
  );

  const [opsModalOpen, setOpsModalOpen] = useState(false);
  const [opsActiveTab, setOpsActiveTab] = useState<OperationsTab>('dashboard');
  const [opsSelectedTaskId, setOpsSelectedTaskId] = useState<string | null>(
    () => workflowState.tasks[0]?.taskId ?? null,
  );
  const [opsActiveActorId, setOpsActiveActorId] = useState<string>(() => orgState.owner.id);

  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiActiveTab, setAiActiveTab] = useState<AiStudioTab>('monitor');
  const [aiSelectedEmployeeId, setAiSelectedEmployeeId] = useState<string | null>(
    () => orgState.employees[0]?.id ?? null,
  );
  const [aiSelectedExecutionId, setAiSelectedExecutionId] = useState<string | null>(null);
  const [isCheckingAiConnection, setIsCheckingAiConnection] = useState(false);
  const [isRunningAiAction, setIsRunningAiAction] = useState(false);
  const [aiActionFeedback, setAiActionFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [aiBridgeStatus, setAiBridgeStatus] = useState<AiBridgeStatusSnapshot | null>(null);

  const [researchModalOpen, setResearchModalOpen] = useState(false);
  const [researchActiveTab, setResearchActiveTab] = useState<ResearchWorkspaceTab>('dashboard');
  const [researchSelectedProductId, setResearchSelectedProductId] = useState<string | null>(
    () => researchState.candidates[0]?.id ?? null,
  );
  const [isRunningResearchAction, setIsRunningResearchAction] = useState(false);

  const [contentModalOpen, setContentModalOpen] = useState(false);
  const [contentActiveTab, setContentActiveTab] = useState<ContentWorkspaceTab>('dashboard');
  const [contentSelectedProjectId, setContentSelectedProjectId] = useState<string | null>(
    () => contentState.projects[0]?.id ?? null,
  );
  const [isRunningContentAction, setIsRunningContentAction] = useState(false);

  const [managementModalOpen, setManagementModalOpen] = useState(false);
  const [managementActiveTab, setManagementActiveTab] =
    useState<ManagementWorkspaceTab>('director_dashboard');
  const [isRunningManagementAction, setIsRunningManagementAction] = useState(false);

  const [whiteboardModalOpen, setWhiteboardModalOpen] = useState(false);
  const [whiteboardInitialTab, setWhiteboardInitialTab] = useState<WhiteboardModalTab>('research');
  const [whiteboardFocusedTaskId, setWhiteboardFocusedTaskId] = useState<string | null>(null);
  const [isRunningSimplifiedAction, setIsRunningSimplifiedAction] = useState(false);
  const [hoveredWhiteboard, setHoveredWhiteboard] = useState(false);
  const [hoveredReceptionDesk, setHoveredReceptionDesk] = useState(false);
  const [newTaskMenuOpen, setNewTaskMenuOpen] = useState(false);
  const [newTaskOpenSignal, setNewTaskOpenSignal] = useState(0);

  const [selectedZone, setSelectedZone] = useState<ZoneId | null>(null);
  const [hoveredZone, setHoveredZone] = useState<ZoneId | null>(null);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [hoveredCharacterId, setHoveredCharacterId] = useState<string | null>(null);
  const [characterFocusTarget, setCharacterFocusTarget] = useState<{
    pos: [number, number, number];
    trigger: number;
  } | null>(null);

  const [snapshots, setSnapshots] = useState<CharacterSnapshot[]>(() => engine.getSnapshots());
  const [clockInfo, setClockInfo] = useState<{ time: string; period: string; dateLabel: string }>(() =>
    getComputerClockInfo(),
  );
  const [weather, setWeather] = useState<LiveWeatherData | null>(null);
  const [isWeatherLoading, setIsWeatherLoading] = useState(true);

  const initialWallpaperResolution = useMemo(() => {
    const stored = loadWallpaperConfigSync();
    if (typeof window === 'undefined') {
      return { config: stored, hasUrlOverrides: false };
    }
    return parseWallpaperConfigFromSearch(window.location.search, stored);
  }, []);

  const [wallpaperConfig, setWallpaperConfig] = useState<WallpaperConfig>(
    () => initialWallpaperResolution.config,
  );
  const [wallpaperModalOpen, setWallpaperModalOpen] = useState(false);
  const sceneCaptureRef = useRef<OfficeCaptureFn | null>(null);

  const [simSpeed, setSimSpeed] = useState<1 | 2 | 4>(() =>
    initialWallpaperResolution.config.enabled || initialWallpaperResolution.hasUrlOverrides
      ? initialWallpaperResolution.config.simSpeed
      : 1,
  );
  const [isPaused, setIsPaused] = useState(false);
  const [bubbleMode, setBubbleMode] = useState<BubbleDisplayMode>(() =>
    initialWallpaperResolution.config.enabled || initialWallpaperResolution.hasUrlOverrides
      ? initialWallpaperResolution.config.bubbleMode
      : 'all',
  );

  const [lightingMood, setLightingMood] = useState<LightingMood>(() => {
    const cfg = initialWallpaperResolution.config;
    if (cfg.enabled || initialWallpaperResolution.hasUrlOverrides) {
      return cfg.lightingSync === 'auto' ? resolveAutoLightingMood() : cfg.manualMood;
    }
    return 'morning';
  });
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [resetTrigger, setResetTrigger] = useState(0);

  const [desktopRuntime, setDesktopRuntime] = useState<DesktopRuntimeInfo>(
    () => DEFAULT_WEB_RUNTIME_INFO,
  );
  const [desktopModalOpen, setDesktopModalOpen] = useState(false);
  const [desktopActiveTab, setDesktopActiveTab] = useState<DesktopWorkspaceTab>('performance');
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>(() =>
    loadGraphicsQualitySync(isTauriDesktopRuntime()),
  );
  const [isWindowMinimized, setIsWindowMinimized] = useState(false);
  const [isWindowFocused, setIsWindowFocused] = useState<boolean>(
    typeof document !== 'undefined' ? document.hasFocus() : true,
  );
  const [effectiveFps, setEffectiveFps] = useState<number>(60);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);

  // Reconcile durable IndexedDB storage on startup for Organization, Workflow & AI State
  useEffect(() => {
    let active = true;
    void hydrateOrganizationDurable(orgState).then((hydrated) => {
      if (!active) return;
      if (hydrated.lastSavedAt !== orgState.lastSavedAt) {
        setOrgState(hydrated);
        engine.syncWithOrganization(hydrated);
        setSnapshots(engine.getSnapshots());
      }
    });
    void hydrateWorkflowDurable(workflowState).then(({ state: hydrated, storageWarning }) => {
      if (!active) return;
      if (storageWarning) {
        setWorkflowStorageWarning(storageWarning);
      }
      if (hydrated.lastSavedAt !== workflowState.lastSavedAt) {
        setWorkflowState(hydrated);
        engine.syncWithTasks(hydrated.tasks);
        setSnapshots(engine.getSnapshots());
      }
    });
    void hydrateAiStateDurable(aiState).then(({ state: hydrated, warning }) => {
      if (!active) return;
      if (warning) {
        setAiStorageWarning(warning);
      }
      if (hydrated.lastSavedAt !== aiState.lastSavedAt) {
        setAiState(hydrated);
        engine.syncWithAiStatuses(hydrated.employeeStatuses);
        setSnapshots(engine.getSnapshots());
      }
    });
    void hydrateResearchDurable(researchState).then(({ state: hydrated, storageWarning }) => {
      if (!active) return;
      if (storageWarning) {
        setResearchStorageWarning(storageWarning);
      }
      if (hydrated.lastSavedAt !== researchState.lastSavedAt) {
        setResearchState(hydrated);
      }
    });
    void hydrateContentDurable(contentState).then(({ state: hydrated, storageWarning }) => {
      if (!active) return;
      if (storageWarning) {
        setContentStorageWarning(storageWarning);
      }
      if (hydrated.lastSavedAt !== contentState.lastSavedAt) {
        setContentState(hydrated);
        engine.syncWithContentState(hydrated.projects, hydrated.drafts);
        setSnapshots(engine.getSnapshots());
      }
    });
    void hydrateManagementDurable(managementState).then(({ state: hydrated, storageWarning }) => {
      if (!active) return;
      if (storageWarning) {
        setManagementStorageWarning(storageWarning);
      }
      if (hydrated.lastSavedAt !== managementState.lastSavedAt) {
        setManagementState(hydrated);
      }
    });
    void hydrateSimplifiedDurable(simplifiedState).then(({ state: hydrated, storageWarning }) => {
      if (!active) return;
      if (storageWarning) {
        setSimplifiedStorageWarning(storageWarning);
      }
      if (hydrated.lastSavedAt !== simplifiedState.lastSavedAt) {
        setSimplifiedState(hydrated);
      }
    });
    void fetchServerAiHealth().then((health) => {
      if (!active) return;
      const isStandaloneOffline =
        !health.reachable &&
        Boolean(
          (window as unknown as { __VO_STANDALONE_WALLPAPER__?: unknown })
            .__VO_STANDALONE_WALLPAPER__,
        );
      setAiState((prev) => ({
        ...prev,
        config: isStandaloneOffline
          ? { ...prev.config, providerKind: 'mock_local' }
          : prev.config,
        connectionStatus: {
          ...prev.connectionStatus,
          hasApiKey: health.hasApiKey,
          zeroCostMode: health.zeroCostMode,
          freeTierStatus: health.geminiFreeTierStatus ?? prev.connectionStatus.freeTierStatus,
        },
      }));
    });
    void fetchAiBridgeStatus().then((snap) => {
      if (!active || !snap) return;
      setAiBridgeStatus(snap);
    });
    void initializeDesktopRuntime().then(async (rt) => {
      if (!active) return;
      setDesktopRuntime(rt);
      setIsWindowMinimized(rt.isMinimized);
      setIsWindowFocused(rt.isFocused);

      // Re-sync AI bridge health & status once desktop sidecar URL & token are configured
      if (rt.isDesktop) {
        let info = rt;
        if (info.backendStatus === 'starting') {
          for (let i = 0; i < 10; i += 1) {
            await new Promise((r) => setTimeout(r, 300));
            if (!active) return;
            info = await refreshDesktopRuntimeInfo();
            setDesktopRuntime(info);
            if (info.backendStatus !== 'starting') break;
          }
        }
        const [health, snap] = await Promise.all([fetchServerAiHealth(), fetchAiBridgeStatus()]);
        if (!active) return;
        setAiState((prev) => ({
          ...prev,
          connectionStatus: {
            ...prev.connectionStatus,
            hasApiKey: health.hasApiKey,
            zeroCostMode: health.zeroCostMode,
            freeTierStatus: health.geminiFreeTierStatus ?? prev.connectionStatus.freeTierStatus,
          },
        }));
        if (snap) setAiBridgeStatus(snap);
      }
    });
    return () => {
      active = false;
    };
  }, [engine]);

  // Track window focus / minimize / fullscreen & Tauri native events cleanly
  useEffect(() => {
    const onFocus = () => setIsWindowFocused(true);
    const onBlur = () => setIsWindowFocused(false);
    const onResizeOrVis = () => {
      const hidden = typeof document !== 'undefined' ? document.hidden : false;
      const zeroSized =
        typeof window !== 'undefined' && (window.outerWidth === 0 || window.outerHeight === 0);
      setIsWindowMinimized(hidden || zeroSized);
    };
    const onDesktopWinState = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        isMinimized?: boolean;
        isFocused?: boolean;
        isFullscreen?: boolean;
      }>).detail;
      if (!detail) return;
      if (typeof detail.isMinimized === 'boolean') setIsWindowMinimized(detail.isMinimized);
      if (typeof detail.isFocused === 'boolean') setIsWindowFocused(detail.isFocused);
      if (typeof detail.isFullscreen === 'boolean') {
        setDesktopRuntime((prev) => ({ ...prev, isFullscreen: Boolean(detail.isFullscreen) }));
      }
    };
    const onDesktopCloseRequested = () => {
      setCloseConfirmOpen(true);
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResizeOrVis);
    document.addEventListener('visibilitychange', onResizeOrVis);
    window.addEventListener('vo-desktop:window-state', onDesktopWinState);
    window.addEventListener('vo-desktop:close-requested', onDesktopCloseRequested);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResizeOrVis);
      document.removeEventListener('visibilitychange', onResizeOrVis);
      window.removeEventListener('vo-desktop:window-state', onDesktopWinState);
      window.removeEventListener('vo-desktop:close-requested', onDesktopCloseRequested);
    };
  }, []);

  const hasPendingDesktopWork =
    isRunningAiAction ||
    isRunningResearchAction ||
    isRunningContentAction ||
    isRunningManagementAction ||
    isRunningSimplifiedAction ||
    isCheckingAiConnection ||
    (aiBridgeStatus?.activeConcurrency ?? 0) > 0;

  useEffect(() => {
    void setDesktopCloseGuard(
      hasPendingDesktopWork,
      hasPendingDesktopWork
        ? 'Proses AI / riset / penulisan konten sedang berjalan di latar belakang.'
        : '',
    );
    if (!hasPendingDesktopWork) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasPendingDesktopWork]);

  const reloadAllStatesFromStorage = useCallback(async () => {
    const syncOrg = loadOrganizationSync();
    const syncWf = loadWorkflowSync();
    const syncAi = loadAiStateSync();
    const syncRes = loadResearchSync();
    const syncContent = loadContentSync();
    const syncMgmt = loadManagementSync();
    const syncSimp = loadSimplifiedStateSync();

    const [orgDur, wfDur, aiDur, resDur, csDur, mgmtDur, simpDur] = await Promise.all([
      hydrateOrganizationDurable(syncOrg),
      hydrateWorkflowDurable(syncWf),
      hydrateAiStateDurable(syncAi),
      hydrateResearchDurable(syncRes),
      hydrateContentDurable(syncContent),
      hydrateManagementDurable(syncMgmt),
      hydrateSimplifiedDurable(syncSimp),
    ]);

    setOrgState(orgDur);
    setWorkflowState(wfDur.state);
    setAiState(aiDur.state);
    setResearchState(resDur.state);
    setContentState(csDur.state);
    setManagementState(mgmtDur.state);
    setSimplifiedState(simpDur.state);

    engine.syncWithOrganization(orgDur);
    engine.syncWithTasks(wfDur.state.tasks);
    engine.syncWithAiStatuses(aiDur.state.employeeStatuses);
    engine.syncWithContentState(csDur.state.projects, csDur.state.drafts);
    setSnapshots(engine.getSnapshots());
    setGraphicsQuality(loadGraphicsQualitySync(desktopRuntime.isDesktop));
  }, [desktopRuntime.isDesktop, engine]);

  const commitAiState = useCallback(
    (next: AiSystemState): AiSystemState => {
      const persisted = persistAiState(next, (err) => setAiStorageWarning(err));
      setAiState(persisted);
      engine.syncWithAiStatuses(persisted.employeeStatuses);
      setSnapshots(engine.getSnapshots());
      return persisted;
    },
    [engine],
  );

  const commitResearchState = useCallback((next: ResearchState): ResearchState => {
    const persisted = persistResearchState(next, (err) => setResearchStorageWarning(err));
    setResearchState(persisted);
    return persisted;
  }, []);

  const commitContentState = useCallback(
    (next: ContentProductionState): ContentProductionState => {
      const persisted = persistContentState(next, (err) => setContentStorageWarning(err));
      setContentState(persisted);
      engine.syncWithContentState(persisted.projects, persisted.drafts);
      setSnapshots(engine.getSnapshots());
      return persisted;
    },
    [engine],
  );

  const commitManagementState = useCallback((next: ManagementState): ManagementState => {
    const persisted = persistManagementState(next, (err) => setManagementStorageWarning(err));
    setManagementState(persisted);
    return persisted;
  }, []);

  const commitSimplifiedState = useCallback(
    (next: SimplifiedWorkflowState): SimplifiedWorkflowState => {
      const persisted = persistSimplifiedState(next, (err) => setSimplifiedStorageWarning(err));
      setSimplifiedState(persisted);
      return persisted;
    },
    [],
  );

  // Auto-synchronize Phase 3.6 Campaigns non-destructively when Research, Content, Workflow, or Metrics update
  useEffect(() => {
    const synced = synchronizeCampaignsWithAppState({
      managementState,
      orgState,
      workflowState,
      researchState,
      contentState,
    });
    if (synced !== managementState) {
      commitManagementState(synced);
    }
  }, [
    commitManagementState,
    contentState,
    managementState,
    orgState,
    researchState,
    workflowState,
  ]);

  const getAiProvider = useCallback((providerKind: AiSystemState['config']['providerKind']) => {
    return providerKind === 'mock_local' ? new MockAiProvider() : new GeminiFreeTierProvider();
  }, []);

  // Apply and persist any OrganizationState mutation + live-sync 3D office
  const applyMutation = useCallback(
    (result: OrganizationMutationResult): { ok: boolean; error?: string } => {
      if (!result.ok) {
        return { ok: false, error: result.error };
      }
      const persisted = persistOrganizationState(result.state);
      setOrgState(persisted);
      engine.syncWithOrganization(persisted);
      engine.syncWithTasks(workflowState.tasks);
      engine.syncWithAiStatuses(aiState.employeeStatuses);
      setSnapshots(engine.getSnapshots());
      return { ok: true };
    },
    [aiState.employeeStatuses, engine, workflowState.tasks],
  );

  // Apply and persist any WorkflowState mutation + live-sync 3D office
  const applyWorkflowMutation = useCallback(
    (result: WorkflowMutationResult): { ok: boolean; error?: string; createdId?: string } => {
      // Notice: blocked publication attempts still log to activityLogs even when ok === false
      if (result.state !== workflowState) {
        const persisted = persistWorkflowState(result.state, (err) => setWorkflowStorageWarning(err));
        setWorkflowState(persisted);
        engine.syncWithTasks(persisted.tasks);
        setSnapshots(engine.getSnapshots());
      }
      if (!result.ok) {
        return { ok: false, error: result.error };
      }
      return { ok: true, createdId: result.createdId };
    },
    [engine, workflowState],
  );

  const applyResearchMutation = useCallback(
    (result: ResearchMutationResult): { ok: boolean; error?: string; message: string; createdId?: string } => {
      if (result.researchState !== researchState) {
        commitResearchState(result.researchState);
      }
      if (result.workflowState !== workflowState) {
        const persistedWf = persistWorkflowState(result.workflowState, (err) => setWorkflowStorageWarning(err));
        setWorkflowState(persistedWf);
        engine.syncWithTasks(persistedWf.tasks);
        setSnapshots(engine.getSnapshots());
      }
      if (result.aiState && result.aiState !== aiState) {
        commitAiState(result.aiState);
      }
      return {
        ok: result.ok,
        error: result.error,
        message: result.message,
        createdId: result.createdId,
      };
    },
    [aiState, commitAiState, commitResearchState, engine, researchState, workflowState],
  );

  const applyContentMutation = useCallback(
    (result: ContentMutationResult): { ok: boolean; error?: string; message: string; createdId?: string } => {
      if (result.contentState !== contentState) {
        commitContentState(result.contentState);
      }
      if (result.workflowState !== workflowState) {
        const persistedWf = persistWorkflowState(result.workflowState, (err) => setWorkflowStorageWarning(err));
        setWorkflowState(persistedWf);
        engine.syncWithTasks(persistedWf.tasks);
        setSnapshots(engine.getSnapshots());
      }
      if (result.aiState && result.aiState !== aiState) {
        commitAiState(result.aiState);
      }
      return {
        ok: result.ok,
        error: result.error,
        message: result.message,
        createdId: result.createdId,
      };
    },
    [aiState, commitAiState, commitContentState, contentState, engine, workflowState],
  );

  // Sync top-left clock strictly to user's computer local time
  useEffect(() => {
    setClockInfo(getComputerClockInfo());
    const timer = window.setInterval(() => {
      setClockInfo(getComputerClockInfo());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Auto-sync lighting mood to local computer hour when Wallpaper Mode uses auto lighting
  useEffect(() => {
    if (!wallpaperConfig.enabled || wallpaperConfig.lightingSync !== 'auto') return;
    const syncMood = () => {
      const nextMood = resolveAutoLightingMood();
      setLightingMood((prev) => (prev === nextMood ? prev : nextMood));
    };
    syncMood();
    const timer = window.setInterval(syncMood, 60_000);
    return () => window.clearInterval(timer);
  }, [wallpaperConfig.enabled, wallpaperConfig.lightingSync]);

  const handleUpdateWallpaperConfig = useCallback((patch: Partial<WallpaperConfig>) => {
    setWallpaperConfig((prev) => {
      const next: WallpaperConfig = { ...prev, ...patch };
      persistWallpaperConfig(next);
      return next;
    });
    if (patch.simSpeed !== undefined) {
      setSimSpeed(patch.simSpeed);
    }
    if (patch.bubbleMode !== undefined) {
      setBubbleMode(patch.bubbleMode);
    }
    if (patch.lightingSync === 'auto') {
      setLightingMood(resolveAutoLightingMood());
    } else if (patch.manualMood !== undefined) {
      setLightingMood(patch.manualMood);
    }
  }, []);

  const handleToggleWallpaperMode = useCallback(
    (enabled: boolean) => {
      setWallpaperConfig((prev) => {
        const next: WallpaperConfig = { ...prev, enabled };
        persistWallpaperConfig(next);
        if (enabled) {
          setSimSpeed(next.simSpeed);
          setBubbleMode(next.bubbleMode);
          setLightingMood(next.lightingSync === 'auto' ? resolveAutoLightingMood() : next.manualMood);
        } else {
          setDockCollapsed(false);
        }
        return next;
      });
    },
    [],
  );

  const handleRegisterCaptureFn = useCallback((fn: OfficeCaptureFn | null) => {
    sceneCaptureRef.current = fn;
  }, []);

  const handleCaptureWallpaperPng = useCallback((width?: number, height?: number): boolean => {
    const fn = sceneCaptureRef.current;
    if (!fn) return false;
    const dataUrl = fn(width, height);
    if (!dataUrl) return false;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download =
      width && width >= 3840
        ? 'virtual-office-eteng-wowi-4k.png'
        : 'virtual-office-eteng-wowi-wallpaper.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }, []);

  // Bridge live updates from Lively Wallpaper, Wallpaper Engine, or wrapper index.html postMessage
  useEffect(() => {
    const applyExternalProperty = (key: string, value: unknown) => {
      if (key === 'hudStyle') {
        const v = String(value) as WallpaperHudStyle;
        if (v === 'clock' || v === 'hover' || v === 'clean' || v === 'full') {
          handleUpdateWallpaperConfig({ hudStyle: v });
        }
      } else if (key === 'autoOrbit') {
        handleUpdateWallpaperConfig({ autoOrbit: Boolean(value) });
      } else if (key === 'autoOrbitSpeed') {
        const num = Number(value);
        if (Number.isFinite(num) && num >= 0.1 && num <= 2.5) {
          handleUpdateWallpaperConfig({ autoOrbitSpeed: num });
        }
      } else if (key === 'lightingMode') {
        if (value === 'auto') {
          handleUpdateWallpaperConfig({ lightingSync: 'auto' });
        } else if (value === 'morning' || value === 'golden') {
          handleUpdateWallpaperConfig({ lightingSync: 'manual', manualMood: value });
        }
      } else if (key === 'simSpeed') {
        const num = Number(value);
        if (num === 1 || num === 2 || num === 4) {
          handleUpdateWallpaperConfig({ simSpeed: num });
        }
      } else if (key === 'bubbleMode') {
        if (value === 'all' || value === 'activity' || value === 'none') {
          handleUpdateWallpaperConfig({ bubbleMode: value });
        }
      }
    };

    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; key?: string; value?: unknown } | null;
      if (data?.type === 'VO_WALLPAPER_PROPERTY' && data.key) {
        applyExternalProperty(data.key, data.value);
      }
    };

    const win = window as unknown as {
      livelyPropertyListener?: (name: string, val: unknown) => void;
      wallpaperPropertyListener?: {
        applyUserProperties?: (props: Record<string, { value?: unknown }>) => void;
      };
    };

    const prevLively = win.livelyPropertyListener;
    win.livelyPropertyListener = (name: string, val: unknown) => {
      if (name === 'hudStyle') {
        const map = ['clock', 'hover', 'clean', 'full'] as const;
        applyExternalProperty('hudStyle', map[Number(val)] ?? 'clock');
      } else if (name === 'autoOrbit') {
        applyExternalProperty('autoOrbit', Boolean(val));
      } else if (name === 'autoOrbitSpeed') {
        applyExternalProperty('autoOrbitSpeed', Number(val));
      } else if (name === 'lightingMode') {
        const idx = Number(val);
        applyExternalProperty('lightingMode', idx === 2 ? 'golden' : idx === 1 ? 'morning' : 'auto');
      } else if (name === 'simSpeed') {
        const idx = Number(val);
        applyExternalProperty('simSpeed', idx === 2 ? 4 : idx === 1 ? 2 : 1);
      } else if (name === 'bubbleMode') {
        const bMap = ['all', 'activity', 'none'] as const;
        applyExternalProperty('bubbleMode', bMap[Number(val)] ?? 'activity');
      }
      prevLively?.(name, val);
    };

    win.wallpaperPropertyListener = {
      applyUserProperties: (properties) => {
        if (!properties) return;
        if (properties.hudstyle?.value !== undefined) {
          applyExternalProperty('hudStyle', properties.hudstyle.value);
        }
        if (properties.autoorbit?.value !== undefined) {
          applyExternalProperty('autoOrbit', properties.autoorbit.value);
        }
        if (properties.lightingsync?.value !== undefined) {
          applyExternalProperty('lightingMode', properties.lightingsync.value);
        }
        if (properties.simspeed?.value !== undefined) {
          applyExternalProperty('simSpeed', properties.simspeed.value);
        }
        if (properties.bubblemode?.value !== undefined) {
          applyExternalProperty('bubbleMode', properties.bubblemode.value);
        }
      },
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      win.livelyPropertyListener = prevLively;
    };
  }, [handleUpdateWallpaperConfig]);

  const refreshWeather = useCallback(async () => {
    setIsWeatherLoading(true);
    try {
      const next = await fetchLocalWeather();
      setWeather(next);
    } finally {
      setIsWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshWeather();
    const timer = window.setInterval(() => {
      void refreshWeather();
    }, 600_000);
    return () => window.clearInterval(timer);
  }, [refreshWeather]);

  const handleSnapshotsUpdate = useCallback((nextSnapshots: CharacterSnapshot[]) => {
    setSnapshots(nextSnapshots);
  }, []);

  const handleSelectZone = useCallback((id: ZoneId | null) => {
    setCharacterFocusTarget(null);
    setSelectedZone(id);
  }, []);

  const handleFocusCharacter = useCallback(
    (id: string) => {
      const char = engine.characters.find((c) => c.profile.id === id);
      if (char) {
        setSelectedZone(null);
        setSelectedCharacterId(id);
        setCharacterFocusTarget((prev) => ({
          pos: [char.x, char.y, char.z],
          trigger: (prev?.trigger ?? 0) + 1,
        }));
      }
    },
    [engine],
  );

  const handleOpenOrganization = useCallback((tab: OrganizationTab = 'overview', employeeId?: string | null) => {
    setOpsModalOpen(false);
    setAiModalOpen(false);
    setResearchModalOpen(false);
    setContentModalOpen(false);
    setManagementModalOpen(false);
    if (employeeId !== undefined) {
      setOrgSelectedEmployeeId(employeeId);
    }
    setOrgActiveTab(tab);
    setOrgModalOpen(true);
  }, []);

  const handleOpenOperations = useCallback(
    (tab: OperationsTab = 'dashboard', taskId?: string | null, actorId?: string) => {
      setOrgModalOpen(false);
      setAiModalOpen(false);
      setResearchModalOpen(false);
      setContentModalOpen(false);
      setManagementModalOpen(false);
      if (taskId !== undefined) {
        setOpsSelectedTaskId(taskId);
      }
      if (actorId) {
        setOpsActiveActorId(actorId);
      }
      setOpsActiveTab(tab);
      setOpsModalOpen(true);
    },
    [],
  );

  const handleOpenAiStudio = useCallback(
    (tab: AiStudioTab = 'monitor', employeeId?: string | null) => {
      setOrgModalOpen(false);
      setOpsModalOpen(false);
      setResearchModalOpen(false);
      setContentModalOpen(false);
      setManagementModalOpen(false);
      if (employeeId !== undefined) {
        setAiSelectedEmployeeId(employeeId);
      }
      setAiActiveTab(tab);
      setAiModalOpen(true);
    },
    [],
  );

  const handleOpenResearch = useCallback(
    (tab: ResearchWorkspaceTab = 'dashboard', productId?: string | null) => {
      setOrgModalOpen(false);
      setOpsModalOpen(false);
      setAiModalOpen(false);
      setContentModalOpen(false);
      setManagementModalOpen(false);
      if (productId !== undefined) {
        setResearchSelectedProductId(productId);
      }
      setResearchActiveTab(tab);
      setResearchModalOpen(true);
    },
    [],
  );

  const handleOpenContentProduction = useCallback(
    (tab: ContentWorkspaceTab = 'dashboard', projectId?: string | null) => {
      setOrgModalOpen(false);
      setOpsModalOpen(false);
      setAiModalOpen(false);
      setResearchModalOpen(false);
      setManagementModalOpen(false);
      if (projectId !== undefined) {
        setContentSelectedProjectId(projectId);
      }
      setContentActiveTab(tab);
      setContentModalOpen(true);
    },
    [],
  );

  const handleOpenManagement = useCallback((tab: ManagementWorkspaceTab = 'director_dashboard') => {
    setOrgModalOpen(false);
    setOpsModalOpen(false);
    setAiModalOpen(false);
    setResearchModalOpen(false);
    setContentModalOpen(false);
    setManagementActiveTab(tab);
    setManagementModalOpen(true);
  }, []);

  const refreshBridgeSnapshot = useCallback(async () => {
    const snap = await fetchAiBridgeStatus();
    if (snap) {
      setAiBridgeStatus(snap);
    }
  }, []);

  const handleCheckAiConnection = useCallback(async () => {
    setIsCheckingAiConnection(true);
    try {
      const provider = getAiProvider(aiState.config.providerKind);
      const status = await provider.checkConnection(aiState.config);
      commitAiState({
        ...aiState,
        connectionStatus: status,
      });
      await refreshBridgeSnapshot();
    } finally {
      setIsCheckingAiConnection(false);
    }
  }, [aiState, commitAiState, getAiProvider, refreshBridgeSnapshot]);

  const handlePauseAi = useCallback(
    async (reason: string) => {
      const pausedLocal = commitAiState(pauseAiProcessing(aiState, reason));
      const bridgeRes = await pauseAiBridge(reason);
      if (bridgeRes.bridge) {
        setAiBridgeStatus(bridgeRes.bridge);
      }
      setAiActionFeedback({ ok: true, text: `AI paused: ${pausedLocal.config.pauseReason ?? reason}` });
    },
    [aiState, commitAiState],
  );

  const handleResumeAi = useCallback(async () => {
    commitAiState(resumeAiProcessing(aiState));
    const bridgeRes = await resumeAiBridge();
    if (bridgeRes.bridge) {
      setAiBridgeStatus(bridgeRes.bridge);
    }
    setAiActionFeedback({ ok: true, text: 'AI processing resumed cleanly.' });
  }, [aiState, commitAiState]);

  const handleSwitchAiProvider = useCallback(
    async (providerKind: AiProviderKind) => {
      const res = await switchAiBridgeProvider(providerKind);
      if (!res.ok) {
        setAiActionFeedback({ ok: false, text: res.error ?? 'Provider switch blocked by Zero-Cost Guard.' });
        return;
      }
      if (res.bridge) {
        setAiBridgeStatus(res.bridge);
      }
      const nextAi = commitAiState(updateAiConfiguration(aiState, { providerKind }));
      const provider = getAiProvider(providerKind);
      const conn = await provider.checkConnection(nextAi.config);
      commitAiState({ ...nextAi, connectionStatus: conn });
      await refreshBridgeSnapshot();
      setAiActionFeedback({
        ok: true,
        text:
          providerKind === 'mock_local'
            ? 'Switched to MockAiProvider (Offline Rp0 — outputs labeled MOCK / SIMULATED).'
            : 'Switched to Google Gemini Free Tier (Express AI Bridge).',
      });
    },
    [aiState, commitAiState, getAiProvider, refreshBridgeSnapshot],
  );

  const handleRetryFailedTasks = useCallback(async () => {
    setIsRunningAiAction(true);
    try {
      let currentAi = aiState;
      let retriedItems = 0;
      const notes: string[] = [];

      // 1. Clear/acknowledge retriable errors on backend bridge
      const bridgeRetry = await retryAiBridgeFailed();
      if (bridgeRetry.bridge) {
        setAiBridgeStatus(bridgeRetry.bridge);
      }

      // 2. If paused on transient error, resume only if user clicked Retry Failed Tasks
      if (currentAi.config.isPaused) {
        currentAi = commitAiState(resumeAiProcessing(currentAi));
        await resumeAiBridge();
      }

      const provider = getAiProvider(currentAi.config.providerKind);

      // 3. Process queued AI task executions if any
      if (currentAi.queue.length > 0) {
        const qRes = await processAiQueueBatch({
          orgState,
          workflowState,
          aiState: currentAi,
          provider,
          maxItems: 3,
        });
        if (qRes.workflowState !== workflowState) {
          const persistedWf = persistWorkflowState(qRes.workflowState, (err) => setWorkflowStorageWarning(err));
          setWorkflowState(persistedWf);
          engine.syncWithTasks(persistedWf.tasks);
        }
        currentAi = commitAiState(qRes.aiState);
        retriedItems += qRes.processedCount;
        if (qRes.lastError) notes.push(qRes.lastError);
      }

      // 4. Retry ONLY failed Content Writer drafts (preserve all succeeded drafts intact)
      let currentCs = contentState;
      let currentWf = workflowState;
      for (const proj of currentCs.projects) {
        const failedDrafts = currentCs.drafts.filter(
          (d) => d.projectId === proj.id && d.status === 'Failed',
        );
        if (failedDrafts.length === 0) continue;
        const failedWriterIds = failedDrafts.map((d) => d.writerId);
        const writerRes = await executeWritersParallel({
          contentState: currentCs,
          workflowState: currentWf,
          orgState,
          aiState: currentAi,
          actorId: opsActiveActorId,
          projectId: proj.id,
          writerIds: failedWriterIds,
          providerForWriter: () => getAiProvider(currentAi.config.providerKind),
        });
        currentCs = writerRes.contentState;
        currentWf = writerRes.workflowState;
        if (writerRes.aiState) currentAi = writerRes.aiState;
        retriedItems += failedWriterIds.length;
        if (!writerRes.ok && writerRes.error) {
          notes.push(writerRes.error);
        }
      }
      if (currentCs !== contentState) commitContentState(currentCs);
      if (currentWf !== workflowState) {
        const persistedWf = persistWorkflowState(currentWf, (err) => setWorkflowStorageWarning(err));
        setWorkflowState(persistedWf);
        engine.syncWithTasks(persistedWf.tasks);
      }
      if (currentAi !== aiState) commitAiState(currentAi);

      await refreshBridgeSnapshot();
      setAiActionFeedback({
        ok: notes.length === 0,
        text:
          notes.length > 0
            ? `Retried ${retriedItems} task(s); notice: ${notes[0]}`
            : retriedItems > 0
              ? `Retried ${retriedItems} failed/queued AI task(s) successfully (existing valid drafts preserved).`
              : 'No pending queued or failed writer tasks found; bridge failed flags cleared.',
      });
    } finally {
      setIsRunningAiAction(false);
    }
  }, [
    aiState,
    commitAiState,
    commitContentState,
    contentState,
    engine,
    getAiProvider,
    opsActiveActorId,
    orgState,
    refreshBridgeSnapshot,
    workflowState,
  ]);

  const handleRunAiAction = useCallback(
    async (input: {
      actionType: AiExecutionActionType;
      taskId: string;
      customInstruction?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      setIsRunningAiAction(true);
      setAiActionFeedback(null);
      try {
        const provider = getAiProvider(aiState.config.providerKind);
        const onStatus = (empId: string, status: AiEmployeeStatus) => {
          const updatedStatuses = { ...aiState.employeeStatuses, [empId]: status };
          engine.syncWithAiStatuses(updatedStatuses);
          setSnapshots(engine.getSnapshots());
        };
        const runner =
          input.actionType === 'director_plan'
            ? runDirectorPlanWithAi
            : input.actionType === 'manager_breakdown'
              ? runManagerBreakdownWithAi
              : input.actionType === 'manager_review_draft'
                ? runManagerReviewDraftWithAi
                : executeTaskWithAi;

        const outcome = await runner({
          orgState,
          workflowState,
          aiState,
          provider,
          triggeredByActorId: opsActiveActorId,
          taskId: input.taskId,
          customInstruction: input.customInstruction,
          onAiStatusChange: onStatus,
        });

        if (outcome.workflowState !== workflowState) {
          const persistedWf = persistWorkflowState(outcome.workflowState, (err) =>
            setWorkflowStorageWarning(err),
          );
          setWorkflowState(persistedWf);
          engine.syncWithTasks(persistedWf.tasks);
        }
        commitAiState(outcome.aiState);
        if (outcome.executionRecord) {
          setAiSelectedExecutionId(outcome.executionRecord.id);
        }

        if (outcome.ok) {
          const text =
            input.actionType === 'execute_task'
              ? 'AI execution succeeded and submitted deliverable to Under Review.'
              : input.actionType === 'director_plan'
                ? `AI Director plan created ${outcome.createdTaskIds?.length ?? 0} division task(s).`
                : input.actionType === 'manager_breakdown'
                  ? `AI Manager created ${outcome.createdTaskIds?.length ?? 0} division subtask(s).`
                  : 'AI Supervisor drafted a pre-review note (human approval still required).';
          setAiActionFeedback({ ok: true, text });
          return { ok: true };
        }

        const errText = outcome.error ?? 'AI execution could not complete.';
        setAiActionFeedback({ ok: false, text: errText });
        return { ok: false, error: errText };
      } finally {
        setIsRunningAiAction(false);
      }
    },
    [aiState, commitAiState, engine, getAiProvider, opsActiveActorId, orgState, workflowState],
  );

  const handleProcessAiQueue = useCallback(async () => {
    setIsRunningAiAction(true);
    try {
      const provider = getAiProvider(aiState.config.providerKind);
      const res = await processAiQueueBatch({
        orgState,
        workflowState,
        aiState,
        provider,
        maxItems: 3,
      });
      if (res.workflowState !== workflowState) {
        const persistedWf = persistWorkflowState(res.workflowState, (err) =>
          setWorkflowStorageWarning(err),
        );
        setWorkflowState(persistedWf);
        engine.syncWithTasks(persistedWf.tasks);
      }
      commitAiState(res.aiState);
      setAiActionFeedback({
        ok: res.processedCount > 0 && !res.lastError,
        text: res.lastError
          ? `Processed ${res.processedCount} queued item(s); stopped: ${res.lastError}`
          : `Processed ${res.processedCount} queued AI request(s).`,
      });
    } finally {
      setIsRunningAiAction(false);
    }
  }, [aiState, commitAiState, engine, getAiProvider, orgState, workflowState]);

  const handleResetView = useCallback(() => {
    setSelectedZone(null);
    setSelectedCharacterId(null);
    setCharacterFocusTarget(null);
    setResetTrigger((prev) => prev + 1);
  }, []);

  const handleResetSimulation = useCallback(() => {
    engine.resetSimulation(orgState);
    engine.syncWithTasks(workflowState.tasks);
    engine.syncWithAiStatuses(aiState.employeeStatuses);
    engine.syncWithContentState(contentState.projects, contentState.drafts);
    setSnapshots(engine.getSnapshots());
    setCharacterFocusTarget(null);
    setIsPaused(false);
  }, [aiState.employeeStatuses, contentState.drafts, contentState.projects, engine, orgState, workflowState.tasks]);

  const handleResetOrganization = useCallback(() => {
    const fresh = resetOrganizationStorage();
    setOrgState(fresh);
    setOrgSelectedEmployeeId(fresh.employees[0]?.id ?? null);
    engine.syncWithOrganization(fresh);
    engine.syncWithTasks(workflowState.tasks);
    engine.syncWithAiStatuses(aiState.employeeStatuses);
    engine.syncWithContentState(contentState.projects, contentState.drafts);
    setSnapshots(engine.getSnapshots());
  }, [aiState.employeeStatuses, contentState.drafts, contentState.projects, engine, workflowState.tasks]);

  const handleResetWorkflow = useCallback(() => {
    const fresh = resetWorkflowStorage();
    setWorkflowState(fresh);
    setOpsSelectedTaskId(fresh.tasks[0]?.taskId ?? null);
    engine.syncWithTasks(fresh.tasks);
    setSnapshots(engine.getSnapshots());
  }, [engine]);

  const handleResetAiState = useCallback(() => {
    const fresh = resetAiStorage();
    setAiState(fresh);
    setAiSelectedExecutionId(null);
    setAiActionFeedback(null);
    engine.syncWithAiStatuses(fresh.employeeStatuses);
    setSnapshots(engine.getSnapshots());
  }, [engine]);

  const handleResetResearch = useCallback(() => {
    const fresh = resetResearchStorage();
    setResearchState(fresh);
    setResearchSelectedProductId(fresh.candidates[0]?.id ?? null);
  }, []);

  const handleResetContent = useCallback(() => {
    const fresh = resetContentStorage();
    setContentState(fresh);
    setContentSelectedProjectId(null);
    engine.syncWithContentState(fresh.projects, fresh.drafts);
    setSnapshots(engine.getSnapshots());
  }, [engine]);

  const syncSessionsAfterDiscovery = useCallback(
    (nextCandidates: ResearchState['candidates'], nextSources: ResearchState['sources']): ResearchState => {
      const now = Date.now();
      const nextSessions = researchState.sessions.map((sess) => {
        const sessCands = nextCandidates.filter((c) => c.sessionId === sess.id);
        const updated: typeof sess = {
          ...sess,
          selectedCandidateIds: Array.from(new Set([...sess.selectedCandidateIds, ...sessCands.map((c) => c.id)])),
          counters: {
            ...sess.counters,
            discoveredCount: sessCands.length,
            analyzedCount: sessCands.filter((c) => Boolean(c.dossierId)).length,
            recommendedCount: sessCands.filter(
              (c) => c.status === 'Recommended' || c.status === 'Awaiting Owner Approval' || c.status === 'Approved',
            ).length,
          },
          updatedAt: now,
        };
        updated.shortfallExplanation = computeTargetShortfallExplanation(updated, sessCands);
        return updated;
      });
      return commitResearchState({
        ...researchState,
        candidates: nextCandidates,
        sources: nextSources,
        sessions: nextSessions,
        lastSavedAt: now,
      });
    },
    [commitResearchState, researchState],
  );

  const handleAddResearchCandidate = useCallback(
    (input: AddProductCandidateInput): { ok: boolean; error?: string } => {
      const activeConfig = getActiveScoringConfig(researchState.scoringConfigs);
      const res = registerProductCandidate(researchState.candidates, researchState.sources, activeConfig, input);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      syncSessionsAfterDiscovery(res.candidates, res.sources);
      if (res.addedCandidate) {
        setResearchSelectedProductId(res.addedCandidate.id);
      }
      return { ok: true };
    },
    [researchState.candidates, researchState.scoringConfigs, researchState.sources, syncSessionsAfterDiscovery],
  );

  const handleImportResearchCsv = useCallback(
    (csvText: string) => {
      const activeConfig = getActiveScoringConfig(researchState.scoringConfigs);
      const summary = importShopeeAffiliateCsv(
        csvText,
        researchState.candidates,
        researchState.sources,
        activeConfig,
        {
          createdBy: opsActiveActorId,
          sessionId: researchState.sessions[0]?.id ?? null,
        },
      );
      if (summary.importedCount > 0) {
        syncSessionsAfterDiscovery(summary.candidates, summary.sources);
      }
      return {
        importedCount: summary.importedCount,
        skippedDuplicateCount: summary.skippedDuplicateCount,
        errors: summary.errors,
      };
    },
    [
      opsActiveActorId,
      researchState.candidates,
      researchState.scoringConfigs,
      researchState.sessions,
      researchState.sources,
      syncSessionsAfterDiscovery,
    ],
  );

  const handleAnalyzeSingleProduct = useCallback(
    async (productId: string, useAi: boolean) => {
      const cand = researchState.candidates.find((c) => c.id === productId);
      if (!cand) return;
      setIsRunningResearchAction(true);
      try {
        const activeConfig = getActiveScoringConfig(researchState.scoringConfigs);
        const existingDossier = researchState.dossiers.find((d) => d.productId === cand.id);
        const actors = findResearchHierarchyActors(orgState);
        const researcherId = actors.productResearcherId ?? 'rina';
        const now = Date.now();

        if (useAi) {
          const provider = getAiProvider(aiState.config.providerKind);
          const aiRes = await analyzeProductCandidateWithAi({
            orgState,
            aiState,
            provider,
            researcherId,
            candidate: cand,
            sources: researchState.sources,
            scoringConfig: activeConfig,
            existingDossierId: existingDossier?.id ?? null,
            taskId: cand.workflowTaskId,
          });
          commitAiState(aiRes.aiState);
          const updatedCand = {
            ...aiRes.candidate,
            status:
              aiRes.candidate.status === 'Candidate' || aiRes.candidate.status === 'Revision Requested'
                ? ('Researching' as const)
                : aiRes.candidate.status,
          };
          const nextCandidates = researchState.candidates.map((c) => (c.id === cand.id ? updatedCand : c));
          const nextDossiers = [
            aiRes.dossier,
            ...researchState.dossiers.filter((d) => d.id !== aiRes.dossier.id && d.productId !== cand.id),
          ];
          const nextSessions = researchState.sessions.map((sess) => {
            if (sess.id !== updatedCand.sessionId) return sess;
            const sessCands = nextCandidates.filter((c) => c.sessionId === sess.id);
            const updatedSess = {
              ...sess,
              counters: {
                ...sess.counters,
                discoveredCount: sessCands.length,
                analyzedCount: sessCands.filter((c) => Boolean(c.dossierId)).length,
                aiCallsUsed: sess.counters.aiCallsUsed + (aiRes.aiCallAttempted ? 1 : 0),
                tokensUsed: sess.counters.tokensUsed + aiRes.tokensUsed,
              },
              updatedAt: now,
            };
            updatedSess.shortfallExplanation = computeTargetShortfallExplanation(updatedSess, sessCands);
            return updatedSess;
          });
          commitResearchState({
            ...researchState,
            candidates: nextCandidates,
            dossiers: nextDossiers,
            sessions: nextSessions,
            lastSavedAt: now,
          });
        } else {
          const det = buildDeterministicDossier(cand, researchState.sources, activeConfig, {
            existingDossierId: existingDossier?.id ?? null,
            analysisMode: 'deterministic',
            now,
          });
          const updatedCand = {
            ...det.candidate,
            status:
              det.candidate.status === 'Candidate' || det.candidate.status === 'Revision Requested'
                ? ('Researching' as const)
                : det.candidate.status,
          };
          const nextCandidates = researchState.candidates.map((c) => (c.id === cand.id ? updatedCand : c));
          const nextDossiers = [
            det.dossier,
            ...researchState.dossiers.filter((d) => d.id !== det.dossier.id && d.productId !== cand.id),
          ];
          const nextSessions = researchState.sessions.map((sess) => {
            if (sess.id !== updatedCand.sessionId) return sess;
            const sessCands = nextCandidates.filter((c) => c.sessionId === sess.id);
            const updatedSess = {
              ...sess,
              counters: {
                ...sess.counters,
                discoveredCount: sessCands.length,
                analyzedCount: sessCands.filter((c) => Boolean(c.dossierId)).length,
              },
              updatedAt: now,
            };
            updatedSess.shortfallExplanation = computeTargetShortfallExplanation(updatedSess, sessCands);
            return updatedSess;
          });
          commitResearchState({
            ...researchState,
            candidates: nextCandidates,
            dossiers: nextDossiers,
            sessions: nextSessions,
            lastSavedAt: now,
          });
        }
      } finally {
        setIsRunningResearchAction(false);
      }
    },
    [aiState, commitAiState, commitResearchState, getAiProvider, orgState, researchState],
  );

  const handleRunResearchBatch = useCallback(
    async (sessionId: string, useAi: boolean): Promise<{ ok: boolean; message: string }> => {
      setIsRunningResearchAction(true);
      try {
        const provider = getAiProvider(aiState.config.providerKind);
        const res = await runBoundedResearchBatch({
          researchState,
          workflowState,
          aiState,
          orgState,
          provider,
          actorId: opsActiveActorId,
          sessionId,
          useAi,
        });
        const applied = applyResearchMutation(res);
        return { ok: applied.ok, message: applied.message };
      } finally {
        setIsRunningResearchAction(false);
      }
    },
    [aiState, applyResearchMutation, getAiProvider, opsActiveActorId, orgState, researchState, workflowState],
  );

  const handleOpenWhiteboard = useCallback(
    (tab: WhiteboardModalTab = 'research', taskId?: string | null) => {
      setWhiteboardInitialTab(tab);
      if (taskId !== undefined) {
        setWhiteboardFocusedTaskId(taskId);
      }
      setWhiteboardModalOpen(true);
    },
    [],
  );

  const handleOpenNewTask = useCallback(() => {
    if (!SIMPLIFIED_WORKFLOW_ENABLED) return;
    setNewTaskMenuOpen(true);
    setNewTaskOpenSignal((prev) => prev + 1);
  }, []);

  const handleCreateSimplifiedAutoTask = useCallback(async (): Promise<{
    ok: boolean;
    message?: string;
  }> => {
    if (!SIMPLIFIED_WORKFLOW_ENABLED) {
      return { ok: false, message: 'Simplified Workflow sedang nonaktif.' };
    }
    setIsRunningSimplifiedAction(true);
    try {
      const provider = getAiProvider(aiState.config.providerKind);
      const res = await createSimplifiedAffiliateTask({
        simplifiedState,
        orgState,
        aiState,
        actorId: orgState.owner.id,
        provider,
        researchMode: 'auto',
        legacyWorkflowTaskIds: workflowState.tasks.map((t) => t.taskId),
      });
      commitSimplifiedState(res.simplifiedState);
      if (res.aiState !== aiState) {
        commitAiState(res.aiState);
      }
      if (res.task?.simplifiedTaskId) {
        setWhiteboardFocusedTaskId(res.task.simplifiedTaskId);
      }
      setWhiteboardInitialTab('research');
      setWhiteboardModalOpen(true);
      return { ok: res.ok, message: res.message };
    } finally {
      setIsRunningSimplifiedAction(false);
    }
  }, [
    aiState,
    commitAiState,
    commitSimplifiedState,
    getAiProvider,
    orgState,
    simplifiedState,
    workflowState.tasks,
  ]);

  const handleCreateSimplifiedManualTask = useCallback(
    async (manualUrl: string): Promise<{ ok: boolean; message?: string }> => {
      if (!SIMPLIFIED_WORKFLOW_ENABLED) {
        return { ok: false, message: 'Simplified Workflow sedang nonaktif.' };
      }
      setIsRunningSimplifiedAction(true);
      try {
        const provider = getAiProvider(aiState.config.providerKind);
        const res = await createSimplifiedAffiliateTask({
          simplifiedState,
          orgState,
          aiState,
          actorId: orgState.owner.id,
          provider,
          researchMode: 'manual',
          manualUrl,
          legacyWorkflowTaskIds: workflowState.tasks.map((t) => t.taskId),
        });
        if (!res.ok && res.simplifiedState === simplifiedState) {
          return { ok: false, message: res.error ?? res.message };
        }
        commitSimplifiedState(res.simplifiedState);
        if (res.aiState !== aiState) {
          commitAiState(res.aiState);
        }
        if (res.task?.simplifiedTaskId) {
          setWhiteboardFocusedTaskId(res.task.simplifiedTaskId);
        }
        setWhiteboardInitialTab('research');
        setWhiteboardModalOpen(true);
        return { ok: res.ok, message: res.message };
      } finally {
        setIsRunningSimplifiedAction(false);
      }
    },
    [
      aiState,
      commitAiState,
      commitSimplifiedState,
      getAiProvider,
      orgState,
      simplifiedState,
      workflowState.tasks,
    ],
  );

  const handleSelectProductSimplified = useCallback(
    async (simplifiedTaskId: string, productId: string): Promise<{ ok: boolean; message: string }> => {
      setIsRunningSimplifiedAction(true);
      try {
        const res = await selectProductOwnerOnly({
          simplifiedState,
          orgState,
          aiState,
          actorId: opsActiveActorId,
          simplifiedTaskId,
          productId,
          providerForWriter: () => getAiProvider(aiState.config.providerKind),
        });
        if (res.simplifiedState !== simplifiedState) {
          commitSimplifiedState(res.simplifiedState);
        }
        if (res.aiState !== aiState) {
          commitAiState(res.aiState);
        }
        return { ok: res.ok, message: res.message };
      } finally {
        setIsRunningSimplifiedAction(false);
      }
    },
    [aiState, commitAiState, commitSimplifiedState, getAiProvider, opsActiveActorId, orgState, simplifiedState],
  );

  const handleRetryFailedWriterSimplified = useCallback(
    async (
      simplifiedTaskId: string,
      writerId: 'writer_1' | 'writer_2' | 'writer_3',
    ): Promise<{ ok: boolean; message: string }> => {
      setIsRunningSimplifiedAction(true);
      try {
        const res = await retryFailedWriterInSimplifiedTask({
          simplifiedState,
          orgState,
          aiState,
          actorId: opsActiveActorId,
          simplifiedTaskId,
          writerId,
          providerForWriter: () => getAiProvider(aiState.config.providerKind),
        });
        if (res.simplifiedState !== simplifiedState) {
          commitSimplifiedState(res.simplifiedState);
        }
        if (res.aiState !== aiState) {
          commitAiState(res.aiState);
        }
        return { ok: res.ok, message: res.message };
      } finally {
        setIsRunningSimplifiedAction(false);
      }
    },
    [aiState, commitAiState, commitSimplifiedState, getAiProvider, opsActiveActorId, orgState, simplifiedState],
  );

  const handleDecideWriterReportSimplified = useCallback(
    async (input: {
      simplifiedTaskId: string;
      writerId: 'writer_1' | 'writer_2' | 'writer_3';
      decision: 'Approved' | 'Revision Requested' | 'Rejected';
      notes?: string;
    }): Promise<{ ok: boolean; message: string }> => {
      setIsRunningSimplifiedAction(true);
      try {
        const res = await decideWriterReportOwnerOnly({
          simplifiedState,
          orgState,
          aiState,
          actorId: opsActiveActorId,
          simplifiedTaskId: input.simplifiedTaskId,
          writerId: input.writerId,
          decision: input.decision,
          notes: input.notes,
          provider: getAiProvider(aiState.config.providerKind),
        });
        if (res.simplifiedState !== simplifiedState) {
          commitSimplifiedState(res.simplifiedState);
        }
        if (res.aiState !== aiState) {
          commitAiState(res.aiState);
        }
        return { ok: res.ok, message: res.message };
      } finally {
        setIsRunningSimplifiedAction(false);
      }
    },
    [aiState, commitAiState, commitSimplifiedState, getAiProvider, opsActiveActorId, orgState, simplifiedState],
  );

  const anyModalOpen =
    orgModalOpen ||
    opsModalOpen ||
    aiModalOpen ||
    researchModalOpen ||
    contentModalOpen ||
    managementModalOpen ||
    whiteboardModalOpen ||
    wallpaperModalOpen ||
    desktopModalOpen ||
    closeConfirmOpen;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
        e.preventDefault();
        void toggleDesktopFullscreen().then((nextFs) => {
          setDesktopRuntime((prev) => ({ ...prev, isFullscreen: nextFs }));
        });
        return;
      }
      if (e.key === 'Escape' && closeConfirmOpen) {
        setCloseConfirmOpen(false);
        return;
      }
      if (e.key === 'Escape' && desktopModalOpen) {
        setDesktopModalOpen(false);
        return;
      }
      if (e.key === 'Escape' && wallpaperModalOpen) {
        setWallpaperModalOpen(false);
        return;
      }
      if (e.key === 'Escape' && whiteboardModalOpen) {
        setWhiteboardModalOpen(false);
        return;
      }
      if (e.key === 'Escape' && managementModalOpen) {
        setManagementModalOpen(false);
        return;
      }
      if (e.key === 'Escape' && contentModalOpen) {
        setContentModalOpen(false);
        return;
      }
      if (e.key === 'Escape' && researchModalOpen) {
        setResearchModalOpen(false);
        return;
      }
      if (e.key === 'Escape' && aiModalOpen) {
        setAiModalOpen(false);
        return;
      }
      if (e.key === 'Escape' && opsModalOpen) {
        setOpsModalOpen(false);
        return;
      }
      if (e.key === 'Escape' && orgModalOpen) {
        setOrgModalOpen(false);
        return;
      }
      if (anyModalOpen) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'w' || e.key === 'W') {
        setWallpaperModalOpen(true);
      } else if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((p) => !p);
      } else if (e.key === 'Escape') {
        setNewTaskMenuOpen(false);
        setSelectedZone(null);
        setSelectedCharacterId(null);
        setCharacterFocusTarget(null);
      } else if (e.key >= '1' && e.key <= '9') {
        const idx = Number(e.key) - 1;
        const zone = OFFICE_ZONES[idx];
        if (zone) {
          setSelectedCharacterId(null);
          setCharacterFocusTarget(null);
          setSelectedZone(zone.id);
        }
      } else if (e.key === '0') {
        handleResetView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyModalOpen, handleResetView, aiModalOpen, closeConfirmOpen, contentModalOpen, desktopModalOpen, managementModalOpen, opsModalOpen, orgModalOpen, researchModalOpen, wallpaperModalOpen, whiteboardModalOpen]);

  const activeDivisionCount = orgState.divisions.filter((d) => d.isActive).length;
  const pendingApprovalCount = workflowState.approvals.filter((a) => a.status === 'Pending').length;
  const pendingProductApprovalCount = researchState.candidates.filter(
    (c) => c.status === 'Awaiting Owner Approval',
  ).length;
  const pendingContentApprovalCount = contentState.projects.filter(
    (p) => p.status === 'Awaiting Owner Approval',
  ).length;
  const pendingUnifiedApprovalCount = useMemo(
    () =>
      buildUnifiedApprovalQueue({
        orgState,
        workflowState,
        researchState,
        contentState,
      }).filter((item) => item.status === 'Pending').length,
    [contentState, orgState, researchState, workflowState],
  );

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      <OfficeScene
        engine={engine}
        simSpeed={simSpeed}
        isPaused={isPaused}
        bubbleMode={bubbleMode}
        selectedZone={selectedZone}
        hoveredZone={hoveredZone}
        selectedCharacterId={selectedCharacterId}
        hoveredCharacterId={hoveredCharacterId}
        characterFocusTarget={characterFocusTarget}
        lightingMood={lightingMood}
        weather={weather}
        resetTrigger={resetTrigger}
        whiteboardHasUnread={simplifiedState.notifications.some((n) => !n.read)}
        autoOrbit={wallpaperConfig.enabled && wallpaperConfig.autoOrbit}
        autoOrbitSpeed={wallpaperConfig.autoOrbitSpeed}
        pauseAutoOrbit={anyModalOpen || newTaskMenuOpen}
        graphicsQuality={graphicsQuality}
        isWindowMinimized={isWindowMinimized}
        isWindowFocused={isWindowFocused}
        onEffectiveFpsChange={setEffectiveFps}
        onRegisterCaptureFn={handleRegisterCaptureFn}
        onSelectZone={handleSelectZone}
        onHoverZone={setHoveredZone}
        onSelectCharacter={setSelectedCharacterId}
        onHoverCharacter={setHoveredCharacterId}
        onOpenWhiteboard={() => handleOpenWhiteboard('research')}
        onHoverWhiteboard={setHoveredWhiteboard}
        onOpenNewTask={handleOpenNewTask}
        onHoverReceptionDesk={setHoveredReceptionDesk}
        onSnapshotsUpdate={handleSnapshotsUpdate}
      />

      <OfficeHUD
        selectedZone={selectedZone}
        hoveredZone={hoveredZone}
        hoveredWhiteboard={hoveredWhiteboard}
        hoveredReceptionDesk={hoveredReceptionDesk}
        selectedCharacterId={selectedCharacterId}
        hoveredCharacterId={hoveredCharacterId}
        snapshots={snapshots}
        clockInfo={clockInfo}
        weather={weather}
        isWeatherLoading={isWeatherLoading}
        simSpeed={simSpeed}
        isPaused={isPaused}
        bubbleMode={bubbleMode}
        lightingMood={lightingMood}
        dockCollapsed={dockCollapsed}
        companyName={orgState.company.name}
        activeDivisionCount={activeDivisionCount}
        pendingApprovalCount={pendingApprovalCount}
        pendingProductApprovalCount={pendingProductApprovalCount}
        pendingContentApprovalCount={pendingContentApprovalCount}
        pendingUnifiedApprovalCount={pendingUnifiedApprovalCount}
        aiPaused={aiState.config.isPaused}
        aiQueueCount={aiState.queue.length}
        simplifiedState={simplifiedState}
        isRunningSimplifiedAction={isRunningSimplifiedAction}
        newTaskMenuOpen={newTaskMenuOpen}
        newTaskOpenSignal={newTaskOpenSignal}
        onNewTaskMenuOpenChange={setNewTaskMenuOpen}
        onCreateSimplifiedAutoTask={handleCreateSimplifiedAutoTask}
        onCreateSimplifiedManualTask={handleCreateSimplifiedManualTask}
        onOpenWhiteboard={handleOpenWhiteboard}
        onSelectZone={handleSelectZone}
        onSelectCharacter={(id) => {
          setSelectedCharacterId(id);
          if (!id) setCharacterFocusTarget(null);
        }}
        onFocusCharacter={handleFocusCharacter}
        onOpenOrganization={handleOpenOrganization}
        onOpenOperations={handleOpenOperations}
        onOpenAiStudio={handleOpenAiStudio}
        onOpenResearch={handleOpenResearch}
        onOpenContentProduction={handleOpenContentProduction}
        onOpenManagement={handleOpenManagement}
        onTogglePause={() => setIsPaused((p) => !p)}
        onSetSpeed={(speed) => setSimSpeed(speed)}
        onSetBubbleMode={(mode) => setBubbleMode(mode)}
        onRefreshWeather={() => {
          void refreshWeather();
        }}
        onResetSimulation={handleResetSimulation}
        onToggleMood={() => setLightingMood((m) => (m === 'morning' ? 'golden' : 'morning'))}
        onResetView={handleResetView}
        onToggleDock={() => setDockCollapsed((c) => !c)}
        wallpaperConfig={wallpaperConfig}
        onOpenWallpaperSetup={() => setWallpaperModalOpen(true)}
        onExitWallpaperMode={() => handleToggleWallpaperMode(false)}
        onToggleWallpaperAutoOrbit={() =>
          handleUpdateWallpaperConfig({ autoOrbit: !wallpaperConfig.autoOrbit })
        }
        graphicsQuality={graphicsQuality}
        isDesktopRuntime={desktopRuntime.isDesktop}
        onOpenDesktopCenter={(tab = 'performance') => {
          setDesktopActiveTab(tab);
          setDesktopModalOpen(true);
        }}
      />

      {/* Desktop Sidecar Error Recovery Banner */}
      {desktopRuntime.isDesktop && desktopRuntime.backendStatus === 'error' && (
        <div className="fixed left-1/2 top-4 z-40 flex max-w-xl -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-[#c87653] bg-[#fff5ef] px-4 py-2.5 text-xs text-[#6e2d13] shadow-lg">
          <span>
            <strong>Sidecar Backend Lokal Bermasalah:</strong>{' '}
            {desktopRuntime.backendError ?? 'Gagal terhubung ke server AI lokal.'}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={async () => {
                const updated = await restartDesktopBackend();
                setDesktopRuntime(updated);
                if (updated.backendStatus === 'ready') {
                  const snap = await fetchAiBridgeStatus();
                  if (snap) setAiBridgeStatus(snap);
                }
              }}
              className="rounded-lg bg-[#c87653] px-2.5 py-1 font-semibold text-white hover:bg-[#b56644]"
            >
              Restart Sidecar
            </button>
            <button
              type="button"
              onClick={() => {
                setDesktopActiveTab('runtime');
                setDesktopModalOpen(true);
              }}
              className="rounded-lg border border-[#c87653]/50 bg-white px-2.5 py-1 font-semibold text-[#6e2d13]"
            >
              Detail
            </button>
          </div>
        </div>
      )}

      <OrganizationWorkspaceModal
        isOpen={orgModalOpen}
        activeTab={orgActiveTab}
        selectedEmployeeId={orgSelectedEmployeeId}
        orgState={orgState}
        onClose={() => setOrgModalOpen(false)}
        onChangeTab={setOrgActiveTab}
        onSelectEmployee={setOrgSelectedEmployeeId}
        onUpdateCompanyAndOwner={(companyPatch, ownerPatch) =>
          applyMutation(updateCompanyAndOwner(orgState, companyPatch, ownerPatch))
        }
        onCreateDivision={(input: DivisionInput) => applyMutation(createDivision(orgState, input))}
        onUpdateDivision={(divId: string, patch: Partial<DivisionInput>) =>
          applyMutation(updateDivision(orgState, divId, patch))
        }
        onToggleDivisionActive={(divId: string) =>
          applyMutation(toggleDivisionActive(orgState, divId))
        }
        onCreateEmployee={(input: EmployeeInput) => applyMutation(createEmployee(orgState, input))}
        onUpdateEmployee={(empId: string, input: EmployeeInput) =>
          applyMutation(updateEmployee(orgState, empId, input))
        }
        onMoveDivision={(empId: string, targetDivId: string) =>
          applyMutation(moveEmployeeDivision(orgState, empId, targetDivId))
        }
        onToggleEmployeeActive={(empId: string) =>
          applyMutation(toggleEmployeeActive(orgState, empId))
        }
        onResetOrganization={handleResetOrganization}
        onFocusCharacterIn3D={handleFocusCharacter}
      />

      <OperationsWorkspaceModal
        isOpen={opsModalOpen}
        activeTab={opsActiveTab}
        selectedTaskId={opsSelectedTaskId}
        activeActorId={opsActiveActorId}
        orgState={orgState}
        workflowState={workflowState}
        storageWarning={workflowStorageWarning}
        onClose={() => setOpsModalOpen(false)}
        onChangeTab={setOpsActiveTab}
        onSelectTask={setOpsSelectedTaskId}
        onChangeActor={setOpsActiveActorId}
        onCreateTask={(input: CreateTaskInput) =>
          applyWorkflowMutation(createTask(workflowState, orgState, opsActiveActorId, input))
        }
        onUpdateDetails={(taskId: string, patch: UpdateTaskPatch) =>
          applyWorkflowMutation(updateTaskDetails(workflowState, orgState, opsActiveActorId, taskId, patch))
        }
        onAssignTask={(taskId: string, targetAssigneeId: string, note?: string) =>
          applyWorkflowMutation(assignTask(workflowState, orgState, opsActiveActorId, taskId, targetAssigneeId, note))
        }
        onAcceptTask={(taskId: string, note?: string) =>
          applyWorkflowMutation(acceptAssignedTask(workflowState, orgState, opsActiveActorId, taskId, note))
        }
        onRejectTask={(taskId: string, reason: string) =>
          applyWorkflowMutation(rejectAssignedTask(workflowState, orgState, opsActiveActorId, taskId, reason))
        }
        onTransitionStatus={(taskId: string, toStatus: TaskStatus, note?: string) =>
          applyWorkflowMutation(transitionTaskStatus(workflowState, orgState, opsActiveActorId, taskId, toStatus, note))
        }
        onSubmitProgress={(taskId: string, progress: number, message: string) =>
          applyWorkflowMutation(submitTaskProgress(workflowState, orgState, opsActiveActorId, taskId, progress, message))
        }
        onSubmitResult={(
          taskId: string,
          resultText: string,
          attachment?: Omit<TaskAttachmentMeta, 'id' | 'addedBy' | 'addedAt'> | null,
          note?: string,
        ) =>
          applyWorkflowMutation(submitTaskResult(workflowState, orgState, opsActiveActorId, taskId, resultText, attachment, note))
        }
        onReviewTask={(
          taskId: string,
          decision: 'Approved' | 'Revision' | 'Awaiting Approval' | 'Rejected' | 'Completed',
          reviewNotes: string,
          escalateApprovalType?: ApprovalType,
        ) =>
          applyWorkflowMutation(
            reviewTaskSubmission(workflowState, orgState, opsActiveActorId, taskId, decision, reviewNotes, escalateApprovalType),
          )
        }
        onCancelTask={(taskId: string, reason: string) =>
          applyWorkflowMutation(cancelTask(workflowState, orgState, opsActiveActorId, taskId, reason))
        }
        onPostMessage={(taskId: string, kind: TaskMessageKind, content: string) =>
          applyWorkflowMutation(postTaskMessage(workflowState, orgState, opsActiveActorId, taskId, kind, content))
        }
        onRequestApproval={(input: { taskId: string; type: ApprovalType; summary: string }) =>
          applyWorkflowMutation(requestApproval(workflowState, orgState, opsActiveActorId, input))
        }
        onDecideApproval={(
          approvalId: string,
          decision: Exclude<ApprovalStatus, 'Pending'>,
          decisionNotes: string,
        ) =>
          applyWorkflowMutation(decideApproval(workflowState, orgState, opsActiveActorId, approvalId, decision, decisionNotes))
        }
        onAttemptPublish={(taskId: string) =>
          applyWorkflowMutation(attemptPublishTask(workflowState, orgState, opsActiveActorId, taskId))
        }
        onRunAiAction={(actionType, taskId) => handleRunAiAction({ actionType, taskId })}
        isRunningAiAction={isRunningAiAction}
        onResetWorkflow={handleResetWorkflow}
      />

      <AiStudioWorkspaceModal
        isOpen={aiModalOpen}
        activeTab={aiActiveTab}
        selectedEmployeeId={aiSelectedEmployeeId}
        selectedExecutionId={aiSelectedExecutionId}
        activeActorId={opsActiveActorId}
        orgState={orgState}
        workflowState={workflowState}
        aiState={aiState}
        bridgeStatus={aiBridgeStatus}
        failedContentDraftCount={contentState.drafts.filter((d) => d.status === 'Failed').length}
        storageWarning={aiStorageWarning}
        isCheckingConnection={isCheckingAiConnection}
        isRunningAction={isRunningAiAction}
        lastFeedback={aiActionFeedback}
        onClose={() => setAiModalOpen(false)}
        onChangeTab={setAiActiveTab}
        onSelectEmployee={setAiSelectedEmployeeId}
        onSelectExecution={setAiSelectedExecutionId}
        onChangeActor={setOpsActiveActorId}
        onUpdateConfig={(patch: Partial<AiConfiguration>) => {
          const updated = commitAiState(updateAiConfiguration(aiState, patch));
          void syncAiBridgeConfig(updated.config).then((res) => {
            if (res.bridge) setAiBridgeStatus(res.bridge);
          });
        }}
        onCheckConnection={() => {
          void handleCheckAiConnection();
        }}
        onPauseAi={(reason: string) => {
          void handlePauseAi(reason);
        }}
        onResumeAi={() => {
          void handleResumeAi();
        }}
        onSwitchProvider={(providerKind: AiProviderKind) => {
          void handleSwitchAiProvider(providerKind);
        }}
        onRetryFailedTasks={() => {
          void handleRetryFailedTasks();
        }}
        onRefreshBridgeStatus={() => {
          void refreshBridgeSnapshot();
        }}
        onRunAiAction={(input) => {
          void handleRunAiAction(input).then(() => refreshBridgeSnapshot());
        }}
        onProcessQueue={() => {
          void handleProcessAiQueue().then(() => refreshBridgeSnapshot());
        }}
        onAddMemory={(input: {
          employeeId: string;
          kind: EmployeeWorkingMemoryItem['kind'];
          content: string;
        }) => commitAiState(addWorkingMemoryItem(aiState, input))}
        onDeleteMemory={(memoryId: string) => commitAiState(deleteWorkingMemoryItem(aiState, memoryId))}
        onAddKnowledge={(input: {
          title: string;
          summary: string;
          divisionId: string | null;
          verified: boolean;
        }) =>
          commitAiState(
            addCompanyKnowledgeItem(aiState, {
              ...input,
              verifiedBy: input.verified ? opsActiveActorId : null,
            }),
          )
        }
        onToggleVerifyKnowledge={(knowledgeId: string, verified: boolean) =>
          commitAiState(toggleVerifyCompanyKnowledge(aiState, knowledgeId, opsActiveActorId, verified))
        }
        onDeleteKnowledge={(knowledgeId: string) =>
          commitAiState(deleteCompanyKnowledgeItem(aiState, knowledgeId))
        }
        onOpenWorkflowTask={(taskId: string) => handleOpenOperations('task_detail', taskId)}
        onResetAiState={handleResetAiState}
      />

      <ProductResearchWorkspaceModal
        isOpen={researchModalOpen}
        activeTab={researchActiveTab}
        selectedProductId={researchSelectedProductId}
        activeActorId={opsActiveActorId}
        orgState={orgState}
        workflowState={workflowState}
        researchState={researchState}
        storageWarning={researchStorageWarning}
        isBusy={isRunningResearchAction}
        onClose={() => setResearchModalOpen(false)}
        onChangeTab={setResearchActiveTab}
        onSelectProduct={setResearchSelectedProductId}
        onChangeActor={setOpsActiveActorId}
        onAddCandidate={handleAddResearchCandidate}
        onImportCsv={handleImportResearchCsv}
        onAnalyzeSingle={handleAnalyzeSingleProduct}
        onStartSession={(input) =>
          applyResearchMutation(
            startResearchSessionChain({
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              title: input.title,
              brief: input.brief,
              approvedFeedback: extractApprovedFeedbackForScope(
                managementState.feedbackRecords,
                'research',
              ),
            }),
          )
        }
        onRunBoundedBatch={handleRunResearchBatch}
        onStopOrResumeSession={(sessionId, action) =>
          applyResearchMutation(
            stopOrResumeResearchSession({
              researchState,
              workflowState,
              sessionId,
              action,
            }),
          )
        }
        onSubmitToManager={(sessionId) =>
          applyResearchMutation(
            submitResearchToManager({
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              sessionId,
            }),
          )
        }
        onManagerRecommendToDirector={(sessionId, productIds, notes) =>
          applyResearchMutation(
            managerReviewAndForwardToDirector({
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              sessionId,
              recommendedProductIds: productIds,
              reviewNotes: notes,
            }),
          )
        }
        onDirectorSubmitToOwner={(sessionId, productIds, notes) =>
          applyResearchMutation(
            directorSubmitRecommendationsToOwner({
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              sessionId,
              productIds,
              directorNotes: notes,
            }),
          )
        }
        onOwnerDecision={(productId, decision, notes, alternativeProductId) =>
          applyResearchMutation(
            decideProductApprovalOwnerOnly({
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              productId,
              decision,
              decisionNotes: notes,
              alternativeProductId,
            }),
          )
        }
        onSendApprovedToContent={(productId) => {
          const started = startContentProjectFromApprovedProduct({
            contentState,
            researchState,
            workflowState,
            orgState,
            actorId: opsActiveActorId,
            productId,
          });
          const applied = applyContentMutation(started);
          if (applied.ok && applied.createdId) {
            setResearchModalOpen(false);
            handleOpenContentProduction('projects', applied.createdId);
          }
          return { ok: applied.ok, error: applied.error };
        }}
        onSaveScoringWeights={(weights: ScoringWeights, note: string) =>
          applyResearchMutation(
            updateScoringConfigWithRescore({
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              weights,
              note,
            }),
          )
        }
        onUpdateSettings={(patch: Partial<ResearchSettings>) =>
          commitResearchState({
            ...researchState,
            settings: { ...researchState.settings, ...patch },
          })
        }
        onResetResearch={handleResetResearch}
      />

      <ContentProductionWorkspaceModal
        isOpen={contentModalOpen}
        activeTab={contentActiveTab}
        selectedProjectId={contentSelectedProjectId}
        activeActorId={opsActiveActorId}
        orgState={orgState}
        workflowState={workflowState}
        aiState={aiState}
        researchState={researchState}
        contentState={contentState}
        storageWarning={contentStorageWarning}
        isBusy={isRunningContentAction}
        onClose={() => setContentModalOpen(false)}
        onChangeTab={setContentActiveTab}
        onSelectProject={setContentSelectedProjectId}
        onChangeActor={setOpsActiveActorId}
        onStartProjectFromProduct={(productId) =>
          applyContentMutation(
            startContentProjectFromApprovedProduct({
              contentState,
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              productId,
            }),
          )
        }
        onSaveManualProduct={(input: ManualShopeeProductInput) =>
          applyResearchMutation(
            saveManualShopeeProduct({
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              input,
            }),
          )
        }
        onUpdateManualProduct={(productId: string, patch: ManualShopeeProductPatch) =>
          applyResearchMutation(
            updateManualShopeeProduct({
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              productId,
              patch,
            }),
          )
        }
        onSubmitManualProductForApproval={(productId: string, notes?: string) =>
          applyResearchMutation(
            submitManualProductForOwnerApproval({
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              productId,
              notes,
            }),
          )
        }
        onDecideManualProductApproval={(productId, decision, notes) =>
          applyResearchMutation(
            decideProductApprovalOwnerOnly({
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              productId,
              decision,
              decisionNotes: notes,
            }),
          )
        }
        onCreateBrief={(input) =>
          applyContentMutation(
            createProjectBriefByManager({
              contentState,
              researchState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              ...input,
              approvedFeedback: extractApprovedFeedbackForScope(
                managementState.feedbackRecords,
                'content',
              ),
            }),
          )
        }
        onAssignWriters={(projectId) =>
          applyContentMutation(
            assignBriefToThreeWriters({
              contentState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              projectId,
            }),
          )
        }
        onRunParallelWriters={async (projectId, writerIds) => {
          setIsRunningContentAction(true);
          try {
            const res = await executeWritersParallel({
              contentState,
              workflowState,
              orgState,
              aiState,
              actorId: opsActiveActorId,
              projectId,
              writerIds,
              providerForWriter: () => getAiProvider(aiState.config.providerKind),
            });
            return applyContentMutation(res);
          } finally {
            setIsRunningContentAction(false);
          }
        }}
        onReviewDraft={(input) =>
          applyContentMutation(
            reviewDraftByManager({
              contentState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              ...input,
            }),
          )
        }
        onRequestWriterRevision={async (input) => {
          setIsRunningContentAction(true);
          try {
            const res = await executeTargetedWriterRevision({
              contentState,
              workflowState,
              orgState,
              aiState,
              actorId: opsActiveActorId,
              projectId: input.projectId,
              draftId: input.draftId,
              revisionInstructions: input.revisionInstructions,
              targetAreas: input.targetAreas,
              provider: getAiProvider(aiState.config.providerKind),
            });
            return applyContentMutation(res);
          } finally {
            setIsRunningContentAction(false);
          }
        }}
        onSubmitToDirector={(projectId, notes) =>
          applyContentMutation(
            submitProjectToCentralDirector({
              contentState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              projectId,
              managerReviewNotes: notes,
            }),
          )
        }
        onDirectorReviewToOwner={(projectId, approveToOwner, notes) =>
          applyContentMutation(
            directorReviewProjectToOwner({
              contentState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              projectId,
              approveToOwner,
              directorNotes: notes,
            }),
          )
        }
        onOwnerDecision={(input) =>
          applyContentMutation(
            decideContentOwnerApproval({
              contentState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              ...input,
            }),
          )
        }
        onMarkReadyManualPublish={(projectId) =>
          applyContentMutation(
            markDraftReadyForManualPublishing({
              contentState,
              workflowState,
              orgState,
              actorId: opsActiveActorId,
              projectId,
            }),
          )
        }
        onResetContentState={handleResetContent}
      />

      <ManagementWorkspaceModal
        isOpen={managementModalOpen}
        activeTab={managementActiveTab}
        activeActorId={opsActiveActorId}
        orgState={orgState}
        workflowState={workflowState}
        aiState={aiState}
        researchState={researchState}
        contentState={contentState}
        managementState={managementState}
        storageWarning={managementStorageWarning}
        isBusy={isRunningManagementAction}
        onClose={() => setManagementModalOpen(false)}
        onChangeTab={setManagementActiveTab}
        onChangeActor={setOpsActiveActorId}
        onGenerateDirectorReport={(periodType) => {
          const res = generateDirectorReport({
            orgState,
            workflowState,
            contentState,
            managementState,
            actorId: opsActiveActorId,
            periodType,
          });
          if (res.managementState !== managementState) commitManagementState(res.managementState);
          if (res.workflowState !== workflowState) {
            const persistedWf = persistWorkflowState(res.workflowState, (err) =>
              setWorkflowStorageWarning(err),
            );
            setWorkflowState(persistedWf);
          }
          return {
            ok: res.ok,
            error: res.error,
            message: res.report?.periodLabel,
          };
        }}
        onCreateCampaign={(input) => {
          const res = createCampaignRecord({
            managementState,
            orgState,
            workflowState,
            actorId: opsActiveActorId,
            ...input,
          });
          if (res.managementState !== managementState) commitManagementState(res.managementState);
          if (res.workflowState !== workflowState) {
            const persistedWf = persistWorkflowState(res.workflowState, (err) =>
              setWorkflowStorageWarning(err),
            );
            setWorkflowState(persistedWf);
          }
          return { ok: res.ok, error: res.error };
        }}
        onTransitionCampaignStatus={(campaignId, nextStatus, reason) => {
          const res = transitionCampaignStatus({
            managementState,
            orgState,
            workflowState,
            actorId: opsActiveActorId,
            campaignId,
            nextStatus,
            reason,
          });
          if (res.managementState !== managementState) commitManagementState(res.managementState);
          if (res.workflowState !== workflowState) {
            const persistedWf = persistWorkflowState(res.workflowState, (err) =>
              setWorkflowStorageWarning(err),
            );
            setWorkflowState(persistedWf);
          }
          return { ok: res.ok, error: res.error };
        }}
        onArchiveCampaign={(campaignId, reason) => {
          const res = archiveCampaignRecord({
            managementState,
            orgState,
            workflowState,
            actorId: opsActiveActorId,
            campaignId,
            reason,
          });
          if (res.managementState !== managementState) commitManagementState(res.managementState);
          if (res.workflowState !== workflowState) {
            const persistedWf = persistWorkflowState(res.workflowState, (err) =>
              setWorkflowStorageWarning(err),
            );
            setWorkflowState(persistedWf);
          }
          return { ok: res.ok, error: res.error };
        }}
        onDecideUnifiedApproval={({ item, decision, notes, selectedDraftId }) => {
          const res = decideUnifiedApprovalOwnerOnly({
            item,
            decision,
            notes,
            selectedDraftId,
            actorId: opsActiveActorId,
            orgState,
            workflowState,
            researchState,
            contentState,
          });
          if (res.researchState !== researchState) commitResearchState(res.researchState);
          if (res.contentState !== contentState) commitContentState(res.contentState);
          if (res.workflowState !== workflowState) {
            const persistedWf = persistWorkflowState(res.workflowState, (err) =>
              setWorkflowStorageWarning(err),
            );
            setWorkflowState(persistedWf);
            engine.syncWithTasks(persistedWf.tasks);
            setSnapshots(engine.getSnapshots());
          }
          return { ok: res.ok, message: res.message, error: res.error };
        }}
        onRecordManualPublication={(input) => {
          const res = recordManualPublication({
            managementState,
            contentState,
            workflowState,
            orgState,
            actorId: opsActiveActorId,
            input,
          });
          if (res.managementState !== managementState) commitManagementState(res.managementState);
          if (res.workflowState !== workflowState) {
            const persistedWf = persistWorkflowState(res.workflowState, (err) =>
              setWorkflowStorageWarning(err),
            );
            setWorkflowState(persistedWf);
          }
          return { ok: res.ok, error: res.error };
        }}
        onAddManualPerformance={(input) => {
          const res = recordManualPerformanceEntry({
            orgState,
            actorId: opsActiveActorId,
            existingRecords: managementState.performanceRecords,
            input,
          });
          if (res.ok) {
            const now = Date.now();
            const nextMgmt: ManagementState = {
              ...managementState,
              performanceRecords: res.records,
              lastSavedAt: now,
            };
            const synced = synchronizeCampaignsWithAppState({
              managementState: nextMgmt,
              orgState,
              workflowState,
              researchState,
              contentState,
              now,
            });
            commitManagementState(synced);
          }
          return { ok: res.ok, error: res.error };
        }}
        onImportPerformanceCsv={(params) => {
          const res = commitPerformanceCsvImport({
            orgState,
            actorId: opsActiveActorId,
            fileName: params.fileName,
            csvText: params.csvText,
            mapping: params.mapping,
            existingRecords: managementState.performanceRecords,
            existingImports: managementState.performanceImports,
            campaigns: managementState.campaigns,
            defaultCampaignId: params.defaultCampaignId,
            defaultProductId: params.defaultProductId,
            defaultContentId: params.defaultContentId,
            defaultWriterId: params.defaultWriterId,
          });
          if (res.records !== managementState.performanceRecords || res.imports !== managementState.performanceImports) {
            const now = Date.now();
            const nextMgmt: ManagementState = {
              ...managementState,
              performanceRecords: res.records,
              performanceImports: res.imports,
              lastSavedAt: now,
            };
            const synced = synchronizeCampaignsWithAppState({
              managementState: nextMgmt,
              orgState,
              workflowState,
              researchState,
              contentState,
              now,
            });
            commitManagementState(synced);
          }
          return {
            ok: res.ok,
            error: res.error,
            importedRows: res.importRecord?.importedRows,
            duplicateRows: res.importRecord?.duplicateRows,
            invalidRows: res.importRecord?.invalidRows,
          };
        }}
        onRunPerformanceAnalysis={async (campaignIds) => {
          setIsRunningManagementAction(true);
          try {
            const provider = getAiProvider(aiState.config.providerKind);
            const res = await analyzePerformanceWithAi({
              orgState,
              workflowState,
              researchState,
              contentState,
              managementState,
              aiState,
              provider,
              actorId: opsActiveActorId,
              campaignIds,
            });
            if (res.managementState !== managementState) commitManagementState(res.managementState);
            if (res.workflowState !== workflowState) {
              const persistedWf = persistWorkflowState(res.workflowState, (err) =>
                setWorkflowStorageWarning(err),
              );
              setWorkflowState(persistedWf);
            }
            if (res.aiState !== aiState) commitAiState(res.aiState);
            return { ok: res.ok, message: res.message, error: res.error };
          } finally {
            setIsRunningManagementAction(false);
          }
        }}
        onDecideFeedback={({ feedbackId, decision, notes }) => {
          const res = decideFeedbackRecommendationOwnerOnly({
            orgState,
            managementState,
            workflowState,
            actorId: opsActiveActorId,
            feedbackId,
            decision,
            notes,
          });
          if (res.managementState !== managementState) commitManagementState(res.managementState);
          if (res.workflowState !== workflowState) {
            const persistedWf = persistWorkflowState(res.workflowState, (err) =>
              setWorkflowStorageWarning(err),
            );
            setWorkflowState(persistedWf);
          }
          return { ok: res.ok, error: res.error };
        }}
      />

      {SIMPLIFIED_WORKFLOW_ENABLED && (
        <WhiteboardReportModal
          isOpen={whiteboardModalOpen}
          initialTab={whiteboardInitialTab}
          focusedTaskId={whiteboardFocusedTaskId}
          simplifiedState={simplifiedState}
          orgState={orgState}
          aiState={aiState}
          legacyWorkflowState={workflowState}
          legacyResearchState={researchState}
          legacyContentState={contentState}
          legacyManagementState={managementState}
          activeActorId={opsActiveActorId}
          isBusy={isRunningSimplifiedAction}
          storageWarning={simplifiedStorageWarning}
          onClose={() => setWhiteboardModalOpen(false)}
          onChangeActor={setOpsActiveActorId}
          onCreateAutoAffiliateTask={handleCreateSimplifiedAutoTask}
          onCreateManualAffiliateTask={handleCreateSimplifiedManualTask}
          onSelectProduct={handleSelectProductSimplified}
          onRetryFailedWriter={handleRetryFailedWriterSimplified}
          onDecideWriterReport={handleDecideWriterReportSimplified}
          onMarkNotificationsRead={(notifId) =>
            commitSimplifiedState(markSimplifiedNotificationsRead(simplifiedState, notifId))
          }
          onOpenLegacyResearch={() => {
            setResearchActiveTab('dashboard');
            setResearchModalOpen(true);
          }}
          onOpenLegacyContent={() => {
            setContentActiveTab('dashboard');
            setContentModalOpen(true);
          }}
          onOpenLegacyManagement={() => {
            setManagementActiveTab('director_dashboard');
            setManagementModalOpen(true);
          }}
          onResetSimplified={() => {
            const fresh = resetSimplifiedStorage();
            setSimplifiedState(fresh);
          }}
        />
      )}
      <WallpaperSetupModal
        isOpen={wallpaperModalOpen}
        config={wallpaperConfig}
        onUpdateConfig={handleUpdateWallpaperConfig}
        onToggleWallpaperMode={handleToggleWallpaperMode}
        onCaptureWallpaperPng={handleCaptureWallpaperPng}
        onClose={() => setWallpaperModalOpen(false)}
      />

      <DesktopWorkspaceModal
        isOpen={desktopModalOpen}
        initialTab={desktopActiveTab}
        runtimeInfo={desktopRuntime}
        graphicsQuality={graphicsQuality}
        effectiveFps={effectiveFps}
        isWindowMinimized={isWindowMinimized}
        isWindowFocused={isWindowFocused}
        liveStates={{
          orgState,
          workflowState,
          aiState,
          researchState,
          contentState,
          managementState,
          simplifiedState,
        }}
        onChangeGraphicsQuality={(q) => {
          setGraphicsQuality(q);
          persistGraphicsQuality(q);
        }}
        onRestartBackend={async () => {
          const updated = await restartDesktopBackend();
          setDesktopRuntime(updated);
          if (updated.backendStatus === 'ready') {
            const snap = await fetchAiBridgeStatus();
            if (snap) setAiBridgeStatus(snap);
          }
        }}
        onToggleFullscreen={async () => {
          const nextFs = await toggleDesktopFullscreen();
          setDesktopRuntime((prev) => ({ ...prev, isFullscreen: nextFs }));
        }}
        onAfterDataRestored={reloadAllStatesFromStorage}
        onClose={() => setDesktopModalOpen(false)}
      />

      {closeConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#2c251e]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Tutup Aplikasi Desktop"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-5 shadow-2xl">
            <h3 className="text-base font-bold text-[#3b332b]">
              Pekerjaan Masih Berjalan di Latar Belakang
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-[#5c5146]">
              Saat ini ada proses AI / riset / penulisan konten yang sedang berlangsung. Menutup aplikasi sekarang akan menghentikan tugas tersebut dan mematikan backend sidecar lokal.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCloseConfirmOpen(false)}
                className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3.5 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
              >
                Lanjutkan Kerja
              </button>
              <button
                type="button"
                onClick={() => {
                  setCloseConfirmOpen(false);
                  void confirmDesktopAppClose();
                }}
                className="rounded-xl bg-[#c87653] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#b56644]"
              >
                Tetap Tutup Aplikasi
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
