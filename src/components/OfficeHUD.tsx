import React, { useState } from 'react';
import {
  Bot,
  Briefcase,
  Building2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Crosshair,
  HardDrive,
  LogOut,
  MapPin,
  MessageCircle,
  Monitor,
  Moon,
  Orbit,
  Pause,
  PenTool,
  Play,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Sun,
  Sunset,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { WallpaperConfig } from '../wallpaper/types';
import { DesktopWorkspaceTab } from './desktop/DesktopWorkspaceModal';
import { GraphicsQuality } from '../scene/constants/graphicsSettings';
import { ManagementWorkspaceTab } from '../management/types';
import { LightingMood, OFFICE_ZONES, ZoneId } from '../scene/constants/officeData';
import { SIMPLIFIED_WORKFLOW_ENABLED } from '../simplified/featureFlag';
import { SimplifiedWorkflowState } from '../simplified/types';
import { BubbleDisplayMode, CharacterSnapshot } from '../simulation/types';
import { LiveWeatherData } from '../services/weatherService';
import { AiStudioTab } from './ai/AiStudioWorkspaceModal';
import { AiEmployeeStatusBadge } from './ai/AiStatusBadge';
import { ContentWorkspaceTab } from './content/ContentProductionWorkspaceModal';
import { OrganizationTab } from './organization/OrganizationWorkspaceModal';
import { ResearchWorkspaceTab } from './research/ProductResearchWorkspaceModal';
import { NewTaskCard } from './simplified/NewTaskCard';
import { WhiteboardModalTab } from './simplified/WhiteboardReportModal';
import { OperationsTab } from './workflow/OperationsWorkspaceModal';

interface OfficeHUDProps {
  selectedZone: ZoneId | null;
  hoveredZone: ZoneId | null;
  hoveredWhiteboard?: boolean;
  hoveredReceptionDesk?: boolean;
  selectedCharacterId: string | null;
  hoveredCharacterId: string | null;
  snapshots: CharacterSnapshot[];
  clockInfo: { time: string; period: string; dateLabel: string };
  weather: LiveWeatherData | null;
  isWeatherLoading: boolean;
  simSpeed: 1 | 2 | 4;
  isPaused: boolean;
  bubbleMode: BubbleDisplayMode;
  lightingMood: LightingMood;
  dockCollapsed: boolean;
  companyName: string;
  activeDivisionCount: number;
  pendingApprovalCount: number;
  pendingProductApprovalCount?: number;
  pendingContentApprovalCount?: number;
  pendingUnifiedApprovalCount?: number;
  aiPaused: boolean;
  aiQueueCount: number;
  simplifiedState?: SimplifiedWorkflowState;
  isRunningSimplifiedAction?: boolean;
  newTaskMenuOpen?: boolean;
  newTaskOpenSignal?: number;
  onNewTaskMenuOpenChange?: (open: boolean) => void;
  onCreateSimplifiedAutoTask?: () => Promise<{ ok: boolean; message?: string }> | void;
  onCreateSimplifiedManualTask?: (
    manualUrl: string,
  ) => Promise<{ ok: boolean; message?: string }>;
  onOpenWhiteboard?: (initialTab?: WhiteboardModalTab, taskId?: string | null) => void;
  onSelectZone: (id: ZoneId | null) => void;
  onSelectCharacter: (id: string | null) => void;
  onFocusCharacter: (id: string) => void;
  onOpenOrganization: (tab?: OrganizationTab, employeeId?: string | null) => void;
  onOpenOperations: (tab?: OperationsTab, taskId?: string | null, actorId?: string) => void;
  onOpenAiStudio: (tab?: AiStudioTab, employeeId?: string | null) => void;
  onOpenResearch: (tab?: ResearchWorkspaceTab, productId?: string | null) => void;
  onOpenContentProduction: (tab?: ContentWorkspaceTab, projectId?: string | null) => void;
  onOpenManagement: (tab?: ManagementWorkspaceTab) => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: 1 | 2 | 4) => void;
  onSetBubbleMode: (mode: BubbleDisplayMode) => void;
  onRefreshWeather: () => void;
  onResetSimulation: () => void;
  onToggleMood: () => void;
  onResetView: () => void;
  onToggleDock: () => void;
  wallpaperConfig: WallpaperConfig;
  onOpenWallpaperSetup: () => void;
  onExitWallpaperMode: () => void;
  onToggleWallpaperAutoOrbit: () => void;
  graphicsQuality?: GraphicsQuality;
  isDesktopRuntime?: boolean;
  onOpenDesktopCenter?: (tab?: DesktopWorkspaceTab) => void;
}

export const OfficeHUD: React.FC<OfficeHUDProps> = ({
  selectedZone,
  hoveredZone,
  hoveredWhiteboard = false,
  hoveredReceptionDesk = false,
  selectedCharacterId,
  hoveredCharacterId,
  snapshots,
  clockInfo,
  weather,
  isWeatherLoading,
  simSpeed,
  isPaused,
  bubbleMode,
  lightingMood,
  dockCollapsed,
  companyName,
  activeDivisionCount,
  pendingApprovalCount,
  pendingProductApprovalCount = 0,
  pendingContentApprovalCount = 0,
  pendingUnifiedApprovalCount = 0,
  aiPaused,
  aiQueueCount,
  simplifiedState,
  isRunningSimplifiedAction = false,
  newTaskMenuOpen,
  newTaskOpenSignal = 0,
  onNewTaskMenuOpenChange,
  onCreateSimplifiedAutoTask,
  onCreateSimplifiedManualTask,
  onOpenWhiteboard,
  onSelectZone,
  onSelectCharacter,
  onFocusCharacter,
  onOpenOrganization,
  onOpenOperations,
  onOpenAiStudio,
  onOpenResearch,
  onOpenContentProduction,
  onOpenManagement,
  onTogglePause,
  onSetSpeed,
  onSetBubbleMode,
  onRefreshWeather,
  onResetSimulation,
  onToggleMood,
  onResetView,
  onToggleDock,
  wallpaperConfig,
  onOpenWallpaperSetup,
  onExitWallpaperMode,
  onToggleWallpaperAutoOrbit,
  graphicsQuality = 'high',
  onOpenDesktopCenter,
}) => {
  const [teamOpen, setTeamOpen] = useState(false);
  const [wallpaperDrawerOpen, setWallpaperDrawerOpen] = useState(false);
  const [hoverHudActive, setHoverHudActive] = useState(false);

  const isCompactWallpaperHud = wallpaperConfig.enabled && wallpaperConfig.hudStyle !== 'full';

  React.useEffect(() => {
    if (!isCompactWallpaperHud || wallpaperConfig.hudStyle !== 'hover') {
      setHoverHudActive(false);
      return;
    }
    let timer: number | undefined;
    const bump = () => {
      setHoverHudActive(true);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setHoverHudActive(false);
      }, 3200);
    };
    window.addEventListener('pointermove', bump, { passive: true });
    window.addEventListener('pointerdown', bump, { passive: true });
    return () => {
      window.removeEventListener('pointermove', bump);
      window.removeEventListener('pointerdown', bump);
      if (timer) window.clearTimeout(timer);
    };
  }, [isCompactWallpaperHud, wallpaperConfig.hudStyle]);

  const activeCharacter = selectedCharacterId ? snapshots.find((c) => c.id === selectedCharacterId) : null;
  const hoverCharacter =
    !activeCharacter && hoveredCharacterId ? snapshots.find((c) => c.id === hoveredCharacterId) : null;
  const activeZoneInfo = !activeCharacter && selectedZone ? OFFICE_ZONES.find((z) => z.id === selectedZone) : null;
  const hoverZoneInfo =
    !activeCharacter && !activeZoneInfo && !hoverCharacter && hoveredZone
      ? OFFICE_ZONES.find((z) => z.id === hoveredZone)
      : null;

  const getEnergyBarColor = (energy: number) => {
    if (energy >= 60) return '#5c8d6d';
    if (energy >= 35) return '#d99b26';
    return '#c87653';
  };

  const renderWeatherIcon = () => {
    if (!weather) return <CloudSun className="h-3.5 w-3.5 text-[#6e6357]" />;
    switch (weather.condition) {
      case 'clear':
        return weather.isDay ? (
          <Sun className="h-3.5 w-3.5 text-[#d99b26]" />
        ) : (
          <Moon className="h-3.5 w-3.5 text-[#5b69a6]" />
        );
      case 'partly_cloudy':
        return weather.isDay ? (
          <CloudSun className="h-3.5 w-3.5 text-[#d99b26]" />
        ) : (
          <Cloud className="h-3.5 w-3.5 text-[#68799c]" />
        );
      case 'cloudy':
        return <Cloud className="h-3.5 w-3.5 text-[#758494]" />;
      case 'fog':
        return <CloudFog className="h-3.5 w-3.5 text-[#7c8a96]" />;
      case 'rain':
        return <CloudRain className="h-3.5 w-3.5 text-[#4a7ba8]" />;
      case 'thunderstorm':
        return <CloudLightning className="h-3.5 w-3.5 text-[#4f5d8c]" />;
      case 'snow':
        return <CloudSnow className="h-3.5 w-3.5 text-[#6b9ac4]" />;
    }
  };

  const renderWallpaperHud = () => {
    const showClockWidget =
      wallpaperConfig.hudStyle === 'clock' ||
      (wallpaperConfig.hudStyle === 'hover' && (hoverHudActive || wallpaperDrawerOpen)) ||
      wallpaperDrawerOpen;
    const showTopActions =
      wallpaperConfig.hudStyle === 'clock' ||
      (wallpaperConfig.hudStyle === 'hover' && (hoverHudActive || wallpaperDrawerOpen || newTaskMenuOpen)) ||
      wallpaperDrawerOpen ||
      Boolean(newTaskMenuOpen);
    const showHoverTooltip =
      Boolean(hoverCharacter || hoveredWhiteboard || hoveredReceptionDesk || hoverZoneInfo);

    return (
      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
        {/* Top Row */}
        <div className="flex items-start justify-between gap-4">
          <div
            className={`transition-opacity duration-300 ${
              showClockWidget ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <div className="rounded-2xl border border-[#dfd4c0]/90 bg-[#fffcf5]/88 px-4 py-3 shadow-sm backdrop-blur-md">
              <div className="flex items-baseline justify-between gap-4">
                <span className="text-2xl font-bold tracking-tight text-[#3b332b] tabular-nums">
                  {clockInfo.time}
                </span>
                <span className="text-xs font-semibold text-[#5c8d6d] whitespace-nowrap">
                  {snapshots.length} Staff Active
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-[#6e6357] whitespace-nowrap">
                <span className="font-medium text-[#3b332b]">{companyName}</span>
                <span aria-hidden="true">·</span>
                <span>{clockInfo.period}</span>
                <span aria-hidden="true">·</span>
                <span>{clockInfo.dateLabel}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#6e6357] whitespace-nowrap">
                {renderWeatherIcon()}
                {weather ? (
                  <>
                    <span className="font-semibold text-[#3b332b] tabular-nums">{weather.temperatureC}°C</span>
                    <span>{weather.label}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-[#8c7d6b]" aria-hidden="true" />
                      <span>{weather.locationName}</span>
                    </span>
                  </>
                ) : (
                  <span>Syncing local weather…</span>
                )}
                <button
                  type="button"
                  onClick={onRefreshWeather}
                  title="Refresh local weather"
                  aria-label="Refresh local weather"
                  className="ml-0.5 rounded-md p-0.5 text-[#7c6e5e] hover:bg-[#f2e8d5] hover:text-[#3b332b] transition-colors"
                >
                  <RefreshCw className={`h-3 w-3 ${isWeatherLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            {SIMPLIFIED_WORKFLOW_ENABLED &&
              simplifiedState &&
              onCreateSimplifiedAutoTask &&
              onCreateSimplifiedManualTask &&
              onOpenWhiteboard && (
                <div
                  className={`transition-opacity duration-300 ${
                    showTopActions
                      ? 'pointer-events-auto opacity-100'
                      : 'pointer-events-none opacity-0'
                  }`}
                >
                  <NewTaskCard
                    simplifiedState={simplifiedState}
                    isBusy={isRunningSimplifiedAction}
                    isMenuOpen={newTaskMenuOpen}
                    openSignal={newTaskOpenSignal}
                    onMenuOpenChange={onNewTaskMenuOpenChange}
                    onCreateAutoAffiliateTask={onCreateSimplifiedAutoTask}
                    onCreateManualAffiliateTask={onCreateSimplifiedManualTask}
                    onOpenWhiteboard={onOpenWhiteboard}
                  />
                </div>
              )}

            {showHoverTooltip && (
              <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5]/95 px-3.5 py-2 shadow-sm transition-opacity duration-150">
                {hoverCharacter ? (
                  <div className="flex items-center gap-2 text-xs text-[#3b332b] whitespace-nowrap">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: hoverCharacter.accentColor }}
                    />
                    <span className="font-semibold">{hoverCharacter.name}</span>
                    <span className="text-[#6e6357]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#6e6357]">{hoverCharacter.currentActivity}</span>
                  </div>
                ) : hoveredWhiteboard ? (
                  <div className="flex items-center gap-2 text-xs text-[#3b332b] whitespace-nowrap">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm shrink-0 bg-[#c87653]" />
                    <span className="font-semibold">Whiteboard Meeting Room</span>
                    <span className="text-[#6e6357]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#6e6357]">Klik untuk buka Laporan</span>
                  </div>
                ) : hoveredReceptionDesk ? (
                  <div className="flex items-center gap-2 text-xs text-[#3b332b] whitespace-nowrap">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm shrink-0 bg-[#5c8d6d]" />
                    <span className="font-semibold">Curved Reception Desk</span>
                    <span className="text-[#6e6357]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#6e6357]">Klik untuk buka New Task</span>
                  </div>
                ) : hoverZoneInfo ? (
                  <div className="flex items-center gap-2 text-xs text-[#3b332b] whitespace-nowrap">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: hoverZoneInfo.accentColor }}
                    />
                    <span className="font-semibold">{hoverZoneInfo.name}</span>
                    <span className="text-[#6e6357]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#6e6357]">Click to inspect</span>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Area: Character/Zone Inspectors + Discreet Desktop Control Drawer */}
        <div className="flex flex-col items-center gap-2.5">
          {activeCharacter && (
            <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-[#dfd4c0] bg-[#fffcf5]/96 px-5 py-3.5 shadow-md">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#6e6357]">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: activeCharacter.accentColor }}
                    />
                    <span className="font-medium text-[#3b332b]">{activeCharacter.role}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeCharacter.department}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <h2 className="text-base font-bold text-[#3b332b]">{activeCharacter.name}</h2>
                      <span className="font-mono text-[11px] text-[#8d8072]">
                        ID: {activeCharacter.employeeId ?? activeCharacter.id}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-[#5c8d6d]">{activeCharacter.workStatus}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5c5146]">
                    <span>
                      <strong className="font-semibold text-[#3b332b]">Activity:</strong>{' '}
                      {activeCharacter.currentActivity}
                    </span>
                    <span aria-hidden="true" className="text-[#b8ab99]">
                      ·
                    </span>
                    <span>
                      <strong className="font-semibold text-[#3b332b]">Location:</strong>{' '}
                      {activeCharacter.currentLocationName}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenAiStudio('profiles', activeCharacter.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    <Bot className="h-3.5 w-3.5 text-[#5c8d6d]" />
                    <span>AI</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenOperations(
                        activeCharacter.activeTaskId ? 'task_detail' : 'my_tasks',
                        activeCharacter.activeTaskId ?? null,
                        activeCharacter.id,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-[#3b332b] px-2.5 py-2 text-xs font-semibold text-white hover:bg-[#52473c]"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    <span>Tasks</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenOrganization('profile', activeCharacter.id)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#5c8d6d] px-2.5 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectCharacter(null)}
                    aria-label="Close character inspector"
                    className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2 text-[#5c5146] hover:bg-[#f2e8d5]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeZoneInfo && (
            <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-[#dfd4c0] bg-[#fffcf5]/96 px-5 py-3.5 shadow-md">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-[#6e6357]">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: activeZoneInfo.accentColor }}
                    />
                    <span className="font-medium text-[#3b332b]">Zone {activeZoneInfo.code}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeZoneInfo.department}</span>
                  </div>
                  <h2 className="mt-0.5 text-base font-bold text-[#3b332b]">{activeZoneInfo.name}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#6e6357]">{activeZoneInfo.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectZone(null)}
                  aria-label="Return to full office overview"
                  className="shrink-0 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2 text-[#5c5146] hover:bg-[#f2e8d5]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Full Function Drawer in Wallpaper Mode */}
          {wallpaperDrawerOpen && (
            <div className="pointer-events-auto flex max-w-[94vw] flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-[#dfd4c0] bg-[#fffcf5]/96 p-3 shadow-lg backdrop-blur-md">
              <button
                type="button"
                onClick={() => onOpenResearch('dashboard')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#c87653] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#b56644]"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>
                  {pendingProductApprovalCount > 0
                    ? `Product Research (${pendingProductApprovalCount})`
                    : 'Product Research'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenContentProduction('dashboard')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#7c5295] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#694380]"
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>
                  {pendingContentApprovalCount > 0
                    ? `Content Studio (${pendingContentApprovalCount})`
                    : 'Content Studio'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAiStudio('monitor')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
              >
                <Bot className="h-3.5 w-3.5 text-[#5c8d6d]" />
                <span>AI Studio</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenOperations('dashboard')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#3b332b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#52473c]"
              >
                <ClipboardList className="h-3.5 w-3.5" />
                <span>{pendingApprovalCount > 0 ? `Operations (${pendingApprovalCount})` : 'Operations'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenManagement('director_dashboard')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2d6a4f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23543e]"
              >
                <Briefcase className="h-3.5 w-3.5" />
                <span>
                  {pendingUnifiedApprovalCount > 0
                    ? `Management (${pendingUnifiedApprovalCount})`
                    : 'Management'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenOrganization('overview')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d]"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>Organization</span>
              </button>
              <button
                type="button"
                onClick={onTogglePause}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
              >
                {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span>{isPaused ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleMood}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
              >
                {lightingMood === 'morning' ? (
                  <Sun className="h-3.5 w-3.5 text-[#d99b26]" />
                ) : (
                  <Sunset className="h-3.5 w-3.5 text-[#d9825b]" />
                )}
                <span>{lightingMood === 'morning' ? 'Morning' : 'Golden'}</span>
              </button>
              <button
                type="button"
                onClick={onResetView}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset View</span>
              </button>
            </div>
          )}

          {/* Discreet Corner Launcher */}
          <div className="flex w-full items-center justify-end">
            <div
              className={`pointer-events-auto flex items-center gap-1.5 rounded-2xl border border-[#dfd4c0]/80 bg-[#fffcf5]/80 p-1.5 shadow-sm backdrop-blur-md transition-opacity duration-300 ${
                wallpaperConfig.hudStyle === 'clean' && !wallpaperDrawerOpen
                  ? 'opacity-35 hover:opacity-100 focus-within:opacity-100'
                  : wallpaperConfig.hudStyle === 'hover' && !hoverHudActive && !wallpaperDrawerOpen
                    ? 'opacity-25 hover:opacity-100 focus-within:opacity-100'
                    : 'opacity-95 hover:opacity-100'
              }`}
            >
              <button
                type="button"
                onClick={() => setWallpaperDrawerOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  wallpaperDrawerOpen
                    ? 'bg-[#3b332b] text-white'
                    : 'text-[#3b332b] hover:bg-[#f2e8d5]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#5c8d6d]" />
                <span>Kontrol Kantor</span>
              </button>
              <button
                type="button"
                onClick={onToggleWallpaperAutoOrbit}
                title="Toggle Auto-Orbit 360°"
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  wallpaperConfig.autoOrbit
                    ? 'bg-[#5c8d6d] text-white'
                    : 'text-[#5c5146] hover:bg-[#f2e8d5]'
                }`}
              >
                <Orbit className="h-3.5 w-3.5" />
                <span>Orbit</span>
              </button>
              <button
                type="button"
                onClick={onOpenWallpaperSetup}
                title="Pengaturan & Ekspor Wallpaper PC (W)"
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap"
              >
                <Monitor className="h-3.5 w-3.5 text-[#c87653]" />
                <span>Wallpaper PC</span>
              </button>
              {onOpenDesktopCenter && (
                <button
                  type="button"
                  onClick={() => onOpenDesktopCenter('performance')}
                  title="Performa 3D, Backup & Migrasi Data Desktop"
                  className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] whitespace-nowrap"
                >
                  <HardDrive className="h-3.5 w-3.5 text-[#5c8d6d]" />
                  <span>Desktop ({graphicsQuality.toUpperCase()})</span>
                </button>
              )}
              <button
                type="button"
                onClick={onExitWallpaperMode}
                title="Kembali ke Tampilan Penuh"
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b] whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar Wallpaper</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  if (isCompactWallpaperHud) {
    return renderWallpaperHud();
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Row: Minimal Brand Mark + Live Computer Clock & Real Local Weather */}
      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto rounded-2xl border border-[#dfd4c0] bg-[#fffcf5]/95 px-4 py-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-base font-bold tracking-tight text-[#3b332b] whitespace-nowrap">
              {companyName}
            </h1>
            <button
              type="button"
              onClick={() => onOpenOrganization('overview')}
              className="text-[11px] font-semibold text-[#5c8d6d] hover:underline whitespace-nowrap shrink-0"
            >
              {activeDivisionCount} Divisions
            </button>
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-[#6e6357] whitespace-nowrap tabular-nums">
            <span className="font-semibold text-[#3b332b]">{clockInfo.time}</span>
            <span aria-hidden="true">·</span>
            <span>{clockInfo.period}</span>
            <span aria-hidden="true">·</span>
            <span>{clockInfo.dateLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{snapshots.length} Staff Active</span>
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#6e6357] whitespace-nowrap">
            {renderWeatherIcon()}
            {weather ? (
              <>
                <span className="font-semibold text-[#3b332b] tabular-nums">{weather.temperatureC}°C</span>
                <span>{weather.label}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-[#8c7d6b]" aria-hidden="true" />
                  <span>{weather.locationName}</span>
                </span>
              </>
            ) : (
              <span>Syncing local weather…</span>
            )}
            <button
              type="button"
              onClick={onRefreshWeather}
              title="Refresh local weather"
              aria-label="Refresh local weather"
              className="ml-0.5 rounded-md p-0.5 text-[#7c6e5e] hover:bg-[#f2e8d5] hover:text-[#3b332b] transition-colors"
            >
              <RefreshCw className={`h-3 w-3 ${isWeatherLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          {SIMPLIFIED_WORKFLOW_ENABLED &&
            simplifiedState &&
            onCreateSimplifiedAutoTask &&
            onCreateSimplifiedManualTask &&
            onOpenWhiteboard && (
              <NewTaskCard
                simplifiedState={simplifiedState}
                isBusy={isRunningSimplifiedAction}
                isMenuOpen={newTaskMenuOpen}
                openSignal={newTaskOpenSignal}
                onMenuOpenChange={onNewTaskMenuOpenChange}
                onCreateAutoAffiliateTask={onCreateSimplifiedAutoTask}
                onCreateManualAffiliateTask={onCreateSimplifiedManualTask}
                onOpenWhiteboard={onOpenWhiteboard}
              />
            )}

          {(hoverCharacter || hoveredWhiteboard || hoveredReceptionDesk || hoverZoneInfo) && (
            <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5]/95 px-3.5 py-2 shadow-sm transition-opacity duration-150">
              {hoverCharacter ? (
                <div className="flex items-center gap-2 text-xs text-[#3b332b] whitespace-nowrap">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: hoverCharacter.accentColor }}
                  />
                  <span className="font-semibold">{hoverCharacter.name}</span>
                  <span className="text-[#6e6357]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#6e6357]">{hoverCharacter.currentActivity}</span>
                </div>
              ) : hoveredWhiteboard ? (
                <div className="flex items-center gap-2 text-xs text-[#3b332b] whitespace-nowrap">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm shrink-0 bg-[#c87653]" />
                  <span className="font-semibold">Whiteboard Meeting Room</span>
                  <span className="text-[#6e6357]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#6e6357]">Klik untuk buka Laporan</span>
                </div>
              ) : hoveredReceptionDesk ? (
                <div className="flex items-center gap-2 text-xs text-[#3b332b] whitespace-nowrap">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm shrink-0 bg-[#5c8d6d]" />
                  <span className="font-semibold">Curved Reception Desk</span>
                  <span className="text-[#6e6357]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#6e6357]">Klik untuk buka New Task</span>
                </div>
              ) : hoverZoneInfo ? (
                <div className="flex items-center gap-2 text-xs text-[#3b332b] whitespace-nowrap">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: hoverZoneInfo.accentColor }}
                  />
                  <span className="font-semibold">{hoverZoneInfo.name}</span>
                  <span className="text-[#6e6357]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#6e6357]">Click to inspect</span>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Dock Container (100% unobstructed center viewport) */}
      <div className="flex flex-col items-center gap-2.5">
        {/* Character Inspector Card */}
        {activeCharacter && !dockCollapsed && (
          <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-[#dfd4c0] bg-[#fffcf5]/96 px-5 py-3.5 shadow-md">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6e6357]">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: activeCharacter.accentColor }}
                  />
                  <span className="font-medium text-[#3b332b]">{activeCharacter.role}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeCharacter.department}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeCharacter.personalityLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeCharacter.outfitLabel}</span>
                </div>

                <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h2 className="text-base font-bold text-[#3b332b]">{activeCharacter.name}</h2>
                    <span className="font-mono text-[11px] text-[#8d8072]">
                      ID: {activeCharacter.employeeId ?? activeCharacter.id}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-[#5c8d6d]">{activeCharacter.workStatus}</span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5c5146]">
                  <span>
                    <strong className="font-semibold text-[#3b332b]">Activity:</strong>{' '}
                    {activeCharacter.currentActivity}
                  </span>
                  <span aria-hidden="true" className="text-[#b8ab99]">
                    ·
                  </span>
                  <span>
                    <strong className="font-semibold text-[#3b332b]">Location:</strong>{' '}
                    {activeCharacter.currentLocationName}
                  </span>
                </div>

                {activeCharacter.activeTaskTitle && (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#4f453b]">
                    <span>
                      <strong className="font-semibold text-[#3b332b]">Task:</strong>{' '}
                      {activeCharacter.activeTaskTitle} ({activeCharacter.activeTaskStatus})
                    </span>
                    {activeCharacter.aiStatus && activeCharacter.aiStatus !== 'idle' && (
                      <AiEmployeeStatusBadge status={activeCharacter.aiStatus} />
                    )}
                  </div>
                )}

                {/* Energy Bar */}
                <div className="mt-2.5 flex items-center gap-3">
                  <span className="text-xs font-medium text-[#6e6357] whitespace-nowrap">Energy</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#ebe3d3]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${activeCharacter.energy}%`,
                        backgroundColor: getEnergyBarColor(activeCharacter.energy),
                      }}
                    />
                  </div>
                  <span className="w-9 text-right text-xs font-semibold text-[#3b332b] tabular-nums">
                    {activeCharacter.energy}%
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {(activeCharacter.id === 'sora' ||
                  activeCharacter.id === 'writer_1' ||
                  activeCharacter.id === 'writer_2' ||
                  activeCharacter.id === 'writer_3') && (
                  <button
                    type="button"
                    onClick={() => onOpenContentProduction('writers')}
                    title="Open AI Content Production Workspace"
                    className="inline-flex items-center gap-1 rounded-xl border border-[#8e63a8] bg-[#7c5295] px-2.5 py-2 text-xs font-semibold text-white hover:bg-[#694380] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
                  >
                    <PenTool className="h-3.5 w-3.5" />
                    <span>Content</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenAiStudio('profiles', activeCharacter.id)}
                  title="Open AI Employee prompt & memory"
                  className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
                >
                  <Bot className="h-3.5 w-3.5 text-[#5c8d6d]" />
                  <span>AI</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOpenOperations(
                      activeCharacter.activeTaskId ? 'task_detail' : 'my_tasks',
                      activeCharacter.activeTaskId ?? null,
                      activeCharacter.id,
                    )
                  }
                  title="Open employee tasks & workflow"
                  className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#3b332b] px-2.5 py-2 text-xs font-semibold text-white hover:bg-[#52473c] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
                >
                  <ClipboardList className="h-3.5 w-3.5" />
                  <span>Tasks</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenOrganization('profile', activeCharacter.id)}
                  title="Open employee intelligence profile"
                  className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#5c8d6d] px-2.5 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Full Profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => onFocusCharacter(activeCharacter.id)}
                  title="Focus camera on character"
                  className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-2 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>Focus</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectCharacter(null)}
                  aria-label="Close character inspector"
                  className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2 text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b] transition-colors focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Selected Zone Inspector Strip */}
        {activeZoneInfo && !dockCollapsed && (
          <div className="pointer-events-auto w-full max-w-2xl rounded-2xl border border-[#dfd4c0] bg-[#fffcf5]/96 px-5 py-3.5 shadow-md">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-[#6e6357]">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: activeZoneInfo.accentColor }}
                  />
                  <span className="font-medium text-[#3b332b]">Zone {activeZoneInfo.code}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeZoneInfo.department}</span>
                </div>
                <h2 className="mt-0.5 text-base font-bold text-[#3b332b]">{activeZoneInfo.name}</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#6e6357]">{activeZoneInfo.description}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5c5146]">
                  {activeZoneInfo.highlights.map((item, idx) => (
                    <React.Fragment key={item}>
                      {idx > 0 && (
                        <span className="text-[#b8ab99]" aria-hidden="true">
                          ·
                        </span>
                      )}
                      <span>{item}</span>
                    </React.Fragment>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectZone(null)}
                aria-label="Return to full office overview"
                className="shrink-0 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-2 text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b] transition-colors focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Quick Team Roster Drawer */}
        {teamOpen && !dockCollapsed && (
          <div className="pointer-events-auto flex max-w-[94vw] flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-[#dfd4c0] bg-[#fffcf5]/96 px-3 py-2 shadow-md">
            {snapshots.map((char) => {
              const selected = selectedCharacterId === char.id;
              return (
                <button
                  key={char.id}
                  type="button"
                  onClick={() => {
                    onSelectZone(null);
                    onSelectCharacter(char.id);
                    onFocusCharacter(char.id);
                  }}
                  className={`inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d] ${
                    selected
                      ? 'bg-[#3b332b] text-[#fffcf5]'
                      : 'bg-[#faf4e8] text-[#3b332b] hover:bg-[#f2e8d5]'
                  }`}
                >
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: char.accentColor }}
                  />
                  <span>{char.id === 'elena' ? char.name : char.name.split(' ')[0]}</span>
                  <span className={`tabular-nums ${selected ? 'text-[#e8dcc8]' : 'text-[#6e6357]'}`}>
                    {char.energy}%
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Collapse / Expand Toggle Tab */}
        <button
          type="button"
          onClick={onToggleDock}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#fffcf5]/95 px-3 py-1.5 text-xs font-medium text-[#5c5146] shadow-sm hover:bg-[#faf4e8] hover:text-[#3b332b] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Show Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {/* Unified Bottom Dock */}
        {!dockCollapsed && (
          <div className="pointer-events-auto flex max-w-[95vw] flex-wrap items-center justify-center gap-2 rounded-2xl border border-[#dfd4c0] bg-[#fffcf5]/96 px-3 py-2.5 shadow-md">
            {/* Zone Navigation Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onSelectCharacter(null);
                  onSelectZone(null);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d] ${
                  selectedZone === null && selectedCharacterId === null
                    ? 'bg-[#5c8d6d] text-white shadow-xs'
                    : 'text-[#5c5146] hover:bg-[#f3ebdb] hover:text-[#3b332b]'
                }`}
              >
                Full Office
              </button>

              {OFFICE_ZONES.map((zone) => {
                const active = selectedZone === zone.id && !selectedCharacterId;
                return (
                  <button
                    key={zone.id}
                    type="button"
                    onClick={() => {
                      onSelectCharacter(null);
                      onSelectZone(active ? null : zone.id);
                    }}
                    className={`rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d] ${
                      active
                        ? 'bg-[#3b332b] text-[#fffcf5] shadow-xs'
                        : 'text-[#5c5146] hover:bg-[#f3ebdb] hover:text-[#3b332b]'
                    }`}
                  >
                    {zone.name.replace(' Area', '').replace(' Corner', '').replace(' Room', '')}
                  </button>
                );
              })}
            </div>

            <div className="hidden h-5 w-px bg-[#dfd4c0] lg:block" aria-hidden="true" />

            {/* Simulation, Organization, Team, Lighting & Camera Controls */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onOpenResearch('dashboard')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#c87653] bg-[#c87653] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#b56644] transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                <ShoppingBag className="h-3.5 w-3.5" />
                <span>
                  {pendingProductApprovalCount > 0
                    ? `Product Research (${pendingProductApprovalCount})`
                    : 'Product Research'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenContentProduction('dashboard')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#7c5295] bg-[#7c5295] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#694380] transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>
                  {pendingContentApprovalCount > 0
                    ? `Content Studio (${pendingContentApprovalCount})`
                    : 'Content Studio'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenAiStudio('monitor')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                <Bot className="h-3.5 w-3.5 text-[#5c8d6d]" />
                <span>
                  AI Studio{aiPaused ? ' (Paused)' : aiQueueCount > 0 ? ` (${aiQueueCount})` : ''}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenOperations('dashboard')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2c251e] bg-[#3b332b] px-3 py-1.5 text-xs font-semibold text-[#fffcf5] hover:bg-[#52473c] transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                <ClipboardList className="h-3.5 w-3.5" />
                <span>{pendingApprovalCount > 0 ? `Operations (${pendingApprovalCount})` : 'Operations'}</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenManagement('director_dashboard')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d6a4f] bg-[#2d6a4f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#23543e] transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                <Briefcase className="h-3.5 w-3.5" />
                <span>
                  {pendingUnifiedApprovalCount > 0
                    ? `Management (${pendingUnifiedApprovalCount})`
                    : 'Management'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onOpenOrganization('overview')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#4e7a5d] bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#4e7a5d] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                <Building2 className="h-3.5 w-3.5" />
                <span>Organization</span>
              </button>

              <button
                type="button"
                onClick={() => setTeamOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d] ${
                  teamOpen
                    ? 'border-[#3b332b] bg-[#3b332b] text-[#fffcf5]'
                    : 'border-[#dfd4c0] bg-[#faf4e8] text-[#3b332b] hover:bg-[#f2e8d5]'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Team</span>
              </button>

              <button
                type="button"
                onClick={onTogglePause}
                aria-label={isPaused ? 'Resume simulation' : 'Pause simulation'}
                className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span>{isPaused ? 'Resume' : 'Pause'}</span>
              </button>

              <div
                role="group"
                aria-label="Simulation speed"
                className="inline-flex items-center rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-0.5 shrink-0"
              >
                {([1, 2, 4] as const).map((speed) => {
                  const active = simSpeed === speed;
                  return (
                    <button
                      key={speed}
                      type="button"
                      onClick={() => onSetSpeed(speed)}
                      className={`rounded-lg px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap tabular-nums focus-visible:outline-2 focus-visible:outline-[#5c8d6d] ${
                        active
                          ? 'bg-[#3b332b] text-[#fffcf5]'
                          : 'text-[#5c5146] hover:text-[#3b332b]'
                      }`}
                    >
                      {speed}x
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onResetSimulation}
                title="Reset character simulation to morning shift"
                className="inline-flex items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reset Sim</span>
              </button>

              <button
                type="button"
                onClick={onToggleMood}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                {lightingMood === 'morning' ? (
                  <>
                    <Sun className="h-3.5 w-3.5 text-[#d99b26]" />
                    <span>Morning</span>
                  </>
                ) : (
                  <>
                    <Sunset className="h-3.5 w-3.5 text-[#d9825b]" />
                    <span>Golden</span>
                  </>
                )}
              </button>

              <div
                role="group"
                aria-label="Activity bubbles mode"
                title="Activity bubbles display mode"
                className="inline-flex items-center gap-0.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-0.5 shrink-0"
              >
                <MessageCircle className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-[#5c5146] shrink-0" aria-hidden="true" />
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'activity', label: 'Activity' },
                    { id: 'none', label: 'Off' },
                  ] as const
                ).map((opt) => {
                  const active = bubbleMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSetBubbleMode(opt.id)}
                      className={`rounded-lg px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5c8d6d] ${
                        active
                          ? 'bg-[#5c8d6d] text-white'
                          : 'text-[#5c5146] hover:text-[#3b332b]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onResetView}
                title="Reset camera framing"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset View</span>
              </button>

              <button
                type="button"
                onClick={onOpenWallpaperSetup}
                title="Pasang kantor sebagai Wallpaper PC (W)"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d] ${
                  wallpaperConfig.enabled
                    ? 'border-[#5c8d6d] bg-[#5c8d6d] text-white'
                    : 'border-[#dfd4c0] bg-[#faf4e8] text-[#3b332b] hover:bg-[#f2e8d5]'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Wallpaper PC</span>
              </button>

              {onOpenDesktopCenter && (
                <button
                  type="button"
                  onClick={() => onOpenDesktopCenter('performance')}
                  title="Performa 3D (Low/Med/High), Backup & Migrasi Desktop"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
                >
                  <HardDrive className="h-3.5 w-3.5 text-[#5c8d6d]" />
                  <span>Desktop ({graphicsQuality.toUpperCase()})</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
