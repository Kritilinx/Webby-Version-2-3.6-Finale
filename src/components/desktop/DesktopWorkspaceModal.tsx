import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  FolderOpen,
  HardDrive,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { AiSystemState } from '../../ai/types';
import type { ContentProductionState } from '../../content/types';
import {
  DesktopBackupFileEntry,
  DesktopRuntimeInfo,
  listDesktopBackupFiles,
  openDesktopDataDirectory,
  readDesktopBackupFile,
  writeDesktopBackupFile,
} from '../../desktop/tauriBridge';
import type { ManagementState } from '../../management/types';
import type { OrganizationState } from '../../organization/types';
import type { ResearchState } from '../../research/types';
import {
  GRAPHICS_QUALITY_PRESETS,
  GraphicsQuality,
} from '../../scene/constants/graphicsSettings';
import {
  disposeOfficeSceneCaches,
  getOfficeSceneCacheStats,
  OfficeSceneCacheStats,
} from '../../scene/utils/resourceCleanup';
import {
  DesktopBackendMetrics,
  fetchDesktopBackendMetrics,
} from '../../services/desktopApiClient';
import type { SimplifiedWorkflowState } from '../../simplified/types';
import {
  buildBackupSummary,
  exportAllVirtualOfficeData,
  getSavedPreMigrationSafetyBackup,
  inspectBackupPayload,
  restoreBackupSnapshot,
  VirtualOfficeBackupPayload,
} from '../../storage/dataBackupService';
import type { WorkflowState } from '../../workflow/types';

export type DesktopWorkspaceTab = 'performance' | 'migration' | 'runtime';

interface DesktopWorkspaceModalProps {
  isOpen: boolean;
  initialTab?: DesktopWorkspaceTab;
  runtimeInfo: DesktopRuntimeInfo;
  graphicsQuality: GraphicsQuality;
  effectiveFps: number;
  isWindowMinimized: boolean;
  isWindowFocused: boolean;
  liveStates: {
    orgState: OrganizationState;
    workflowState: WorkflowState;
    aiState: AiSystemState;
    researchState: ResearchState;
    contentState: ContentProductionState;
    managementState: ManagementState;
    simplifiedState: SimplifiedWorkflowState;
  };
  onChangeGraphicsQuality: (quality: GraphicsQuality) => void;
  onRestartBackend: () => Promise<void>;
  onToggleFullscreen: () => Promise<void>;
  onAfterDataRestored: () => Promise<void>;
  onClose: () => void;
}

function formatBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readBrowserHeapStats(): { usedBytes: number; limitBytes: number } | null {
  if (typeof performance === 'undefined') return null;
  const mem = (
    performance as unknown as {
      memory?: { usedJSHeapSize?: number; jsHeapSizeLimit?: number };
    }
  ).memory;
  if (!mem || typeof mem.usedJSHeapSize !== 'number') return null;
  return {
    usedBytes: mem.usedJSHeapSize,
    limitBytes: mem.jsHeapSizeLimit ?? 0,
  };
}

export const DesktopWorkspaceModal: React.FC<DesktopWorkspaceModalProps> = ({
  isOpen,
  initialTab = 'performance',
  runtimeInfo,
  graphicsQuality,
  effectiveFps,
  isWindowMinimized,
  isWindowFocused,
  liveStates,
  onChangeGraphicsQuality,
  onRestartBackend,
  onToggleFullscreen,
  onAfterDataRestored,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<DesktopWorkspaceTab>(initialTab);
  const [backendMetrics, setBackendMetrics] = useState<DesktopBackendMetrics | null>(null);
  const [cacheStats, setCacheStats] = useState<OfficeSceneCacheStats>(() => getOfficeSceneCacheStats());
  const [browserHeap, setBrowserHeap] = useState<{ usedBytes: number; limitBytes: number } | null>(() =>
    readBrowserHeapStats(),
  );
  const [isRefreshingMetrics, setIsRefreshingMetrics] = useState(false);
  const [isRestartingBackend, setIsRestartingBackend] = useState(false);

  // Migration & Backup State
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [pendingImport, setPendingImport] = useState<VirtualOfficeBackupPayload | null>(null);
  const [pendingFileName, setPendingFileName] = useState<string>('');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [desktopBackups, setDesktopBackups] = useState<DesktopBackupFileEntry[]>([]);
  const [safetyBackup, setSafetyBackup] = useState<VirtualOfficeBackupPayload | null>(() =>
    getSavedPreMigrationSafetyBackup(),
  );

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [initialTab, isOpen]);

  const refreshAllTelemetry = useCallback(async () => {
    setIsRefreshingMetrics(true);
    try {
      setCacheStats(getOfficeSceneCacheStats());
      setBrowserHeap(readBrowserHeapStats());
      setSafetyBackup(getSavedPreMigrationSafetyBackup());
      const [metrics, files] = await Promise.all([
        fetchDesktopBackendMetrics(),
        runtimeInfo.isDesktop ? listDesktopBackupFiles() : Promise.resolve([]),
      ]);
      setBackendMetrics(metrics);
      setDesktopBackups(files);
    } finally {
      setIsRefreshingMetrics(false);
    }
  }, [runtimeInfo.isDesktop]);

  useEffect(() => {
    if (!isOpen) return;
    void refreshAllTelemetry();
    const timer = window.setInterval(() => {
      setCacheStats(getOfficeSceneCacheStats());
      setBrowserHeap(readBrowserHeapStats());
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isOpen, refreshAllTelemetry]);

  if (!isOpen) return null;

  const liveSummary = buildBackupSummary({
    mainStores: {},
    simplifiedRecords: [],
    localStorageMirrors: {},
    liveStatesFallback: liveStates,
  });

  const handleExportBackup = async () => {
    setIsExporting(true);
    setStatusMessage(null);
    try {
      const payload = await exportAllVirtualOfficeData(liveStates);
      const serialized = JSON.stringify(payload, null, 2);
      const stamp = new Date(payload.exportedAt).toISOString().replace(/[:.]/g, '-');
      const fileName = `virtual-office-backup-${stamp}.json`;

      const blob = new Blob([serialized], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      let desktopNote = '';
      if (runtimeInfo.isDesktop) {
        const res = await writeDesktopBackupFile(fileName, serialized);
        if (res.ok) {
          desktopNote = ` Salinan juga disimpan ke folder data desktop (${fileName}).`;
          const files = await listDesktopBackupFiles();
          setDesktopBackups(files);
        }
      }

      setStatusMessage({
        ok: true,
        text: `Backup penuh berhasil diekspor (${payload.summary.employeesCount} karyawan, ${payload.summary.tasksCount} task, ${payload.summary.candidatesCount} produk).${desktopNote}`,
      });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal mengekspor backup.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleParseBackupText = (fileName: string, rawText: string) => {
    setStatusMessage(null);
    setConfirmOverwrite(false);
    const inspected = inspectBackupPayload(rawText);
    if (!inspected.valid || !inspected.payload) {
      setPendingImport(null);
      setPendingFileName('');
      setStatusMessage({
        ok: false,
        text: inspected.error ?? 'File backup tidak valid.',
      });
      return;
    }
    setPendingImport(inspected.payload);
    setPendingFileName(fileName);
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      handleParseBackupText(file.name, text);
    } catch {
      setStatusMessage({ ok: false, text: 'Gagal membaca file backup dari disk.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleRestorePending = async () => {
    if (!pendingImport) return;
    setIsRestoring(true);
    setStatusMessage(null);
    try {
      const result = await restoreBackupSnapshot(pendingImport, {
        confirmOverwrite,
        currentLiveStates: liveStates,
        writeDesktopBackupHook: runtimeInfo.isDesktop
          ? async (name, json) => {
              await writeDesktopBackupFile(name, json);
            }
          : undefined,
      });
      if (!result.ok) {
        setStatusMessage({ ok: false, text: result.error ?? 'Pemulihan gagal.' });
        return;
      }
      setSafetyBackup(getSavedPreMigrationSafetyBackup());
      setPendingImport(null);
      setPendingFileName('');
      setConfirmOverwrite(false);
      await onAfterDataRestored();
      await refreshAllTelemetry();
      setStatusMessage({
        ok: true,
        text: `Migrasi/pemulihan berhasil (${result.restoredStoreCount} store IndexedDB, ${result.restoredMirrorCount} mirror). Backup pengaman pra-migrasi tersimpan otomatis.`,
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const handleRollbackSafety = async () => {
    if (!safetyBackup) return;
    setIsRestoring(true);
    setStatusMessage(null);
    try {
      const res = await restoreBackupSnapshot(safetyBackup, {
        confirmOverwrite: true,
        currentLiveStates: liveStates,
      });
      if (!res.ok) {
        setStatusMessage({ ok: false, text: res.error ?? 'Gagal rollback ke snapshot pengaman.' });
        return;
      }
      await onAfterDataRestored();
      await refreshAllTelemetry();
      setStatusMessage({
        ok: true,
        text: 'Berhasil mengembalikan kondisi data ke salinan pengaman sebelum migrasi.',
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const preset = GRAPHICS_QUALITY_PRESETS[graphicsQuality];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2c251e]/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Desktop Optimization, Migration & Runtime Center"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e8decb] bg-[#faf4e8] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3b332b] text-[#fffcf5]">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#3b332b]">
                Virtual Office Desktop — Performa, Migrasi & Runtime
              </h2>
              <p className="text-xs text-[#6e6357]">
                {runtimeInfo.isDesktop
                  ? `Mode Desktop Windows (${runtimeInfo.runtimeMode === 'portable' ? 'Portable ZIP' : 'Installer'}) · WebView2`
                  : 'Mode Web Preview · Siap Ekspor Data untuk Migrasi ke Desktop Windows'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onToggleFullscreen()}
              title="Toggle Layar Penuh (F11)"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
            >
              {runtimeInfo.isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Keluar Fullscreen</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Fullscreen (F11)</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-2 text-[#5c5146] hover:bg-[#f2e8d5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#e8decb] bg-[#fdfaf2] px-6 py-2.5">
          {[
            { id: 'performance' as const, label: 'Performa & Kualitas 3D', icon: Cpu },
            { id: 'migration' as const, label: 'Migrasi & Backup Data', icon: Database },
            { id: 'runtime' as const, label: 'Sidecar Backend & Keamanan', icon: Server },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#3b332b] text-[#fffcf5]'
                    : 'border border-[#dfd4c0] bg-[#faf4e8] text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {statusMessage && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs ${
                statusMessage.ok
                  ? 'border-[#5c8d6d]/40 bg-[#eef6f0] text-[#295138]'
                  : 'border-[#c87653]/50 bg-[#fdf1eb] text-[#7a3519]'
              }`}
            >
              {statusMessage.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#5c8d6d]" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#c87653]" />
              )}
              <span className="leading-relaxed">{statusMessage.text}</span>
            </div>
          )}

          {activeTab === 'performance' && (
            <div className="space-y-5">
              {/* Quality Presets */}
              <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8]/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#3b332b]">
                      Preset Kualitas Grafis 3D (Low / Medium / High)
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6e6357]">
                      Semua 11 karakter AI, seluruh ruangan, navigasi A*, dan fitur bisnis tetap berjalan penuh pada semua level kualitas.
                    </p>
                  </div>
                  <span className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1 text-xs font-semibold text-[#5c8d6d] tabular-nums">
                    Scheduler: {isWindowMinimized ? '0 FPS (Minimized)' : `${effectiveFps} FPS`}
                  </span>
                </div>

                <div className="mt-3.5 grid gap-3 sm:grid-cols-3">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((level) => {
                    const p = GRAPHICS_QUALITY_PRESETS[level];
                    const selected = graphicsQuality === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() => onChangeGraphicsQuality(level)}
                        className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-all ${
                          selected
                            ? 'border-[#5c8d6d] bg-[#eef6f0] shadow-xs'
                            : 'border-[#dfd4c0] bg-[#fffcf5] hover:border-[#b9ab94]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="text-sm font-bold text-[#3b332b]">{p.shortLabel}</span>
                          <span className="rounded-md bg-[#3b332b]/8 px-2 py-0.5 text-[11px] font-semibold text-[#3b332b] tabular-nums">
                            {p.maxFpsActive} FPS
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-[#5c5146]">
                          {p.description}
                        </p>
                        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] text-[#6e6357] tabular-nums">
                          <span className="rounded-md border border-[#dfd4c0] bg-[#fffcf5] px-1.5 py-0.5">
                            DPR {Array.isArray(p.dpr) ? `${p.dpr[0]}-${p.dpr[1]}` : p.dpr}
                          </span>
                          <span className="rounded-md border border-[#dfd4c0] bg-[#fffcf5] px-1.5 py-0.5">
                            Shadow {p.shadows ? `${p.shadowMapSize}px` : 'Off'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Adaptive Lifecycle Telemetry */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#5c5146]">
                      <Activity className="h-3.5 w-3.5 text-[#5c8d6d]" />
                      <span>Penghematan Render Adaptif</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => void refreshAllTelemetry()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2 py-1 text-[11px] font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
                    >
                      <RefreshCw className={`h-3 w-3 ${isRefreshingMetrics ? 'animate-spin' : ''}`} />
                      <span>Segarkan</span>
                    </button>
                  </div>
                  <div className="space-y-1.5 text-xs text-[#4f453b]">
                    <div className="flex justify-between">
                      <span>Status Fokus Jendela</span>
                      <span className="font-semibold text-[#3b332b]">
                        {isWindowMinimized
                          ? 'Minimized (0 FPS Paused)'
                          : isWindowFocused
                            ? `Aktif (Maks ${preset.maxFpsActive} FPS)`
                            : `Background (${preset.maxFpsUnfocused} FPS)`}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Cache Geometri Three.js</span>
                      <span className="font-semibold tabular-nums">{cacheStats.geometries} buffer</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Cache Material Standar</span>
                      <span className="font-semibold tabular-nums">{cacheStats.materials} material</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Cache Tekstur Canvas</span>
                      <span className="font-semibold tabular-nums">
                        {cacheStats.textures + cacheStats.weatherTextures} tekstur
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      disposeOfficeSceneCaches();
                      setCacheStats(getOfficeSceneCacheStats());
                      setStatusMessage({
                        ok: true,
                        text: 'Cache buffer geometri/material tidak terpakai telah dilepas dari memori GPU.',
                      });
                    }}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[#dfd4c0] bg-[#faf4e8] px-2.5 py-1.5 text-xs font-medium text-[#3b332b] hover:bg-[#f2e8d5]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Bersihkan Cache Resource 3D</span>
                  </button>
                </div>

                <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-2.5">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#5c5146]">
                    <Cpu className="h-3.5 w-3.5 text-[#c87653]" />
                    <span>Metrik Memori Terukur (Real-Time)</span>
                  </h4>
                  <div className="space-y-1.5 text-xs text-[#4f453b] tabular-nums">
                    <div className="flex justify-between">
                      <span>Frontend JS Heap</span>
                      <span className="font-semibold text-[#3b332b]">
                        {browserHeap
                          ? `${formatBytes(browserHeap.usedBytes)} / ${formatBytes(browserHeap.limitBytes)}`
                          : 'Tidak diekspos oleh WebView ini'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Sidecar Backend RSS</span>
                      <span className="font-semibold text-[#3b332b]">
                        {backendMetrics ? formatBytes(backendMetrics.memory.rssBytes) : 'Tidak terhubung'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Sidecar V8 Heap Used</span>
                      <span className="font-semibold text-[#3b332b]">
                        {backendMetrics ? formatBytes(backendMetrics.memory.heapUsedBytes) : '-'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Sidecar External / Buffers</span>
                      <span className="font-semibold text-[#3b332b]">
                        {backendMetrics ? formatBytes(backendMetrics.memory.externalBytes) : '-'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'migration' && (
            <div className="space-y-4">
              {/* Storage Isolation & Live Count Card */}
              <div className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8]/80 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#3b332b]">
                      Migrasi Web Browser ke Aplikasi Desktop & Backup Penuh
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#5c5146]">
                      Mencakup seluruh 25 store <code className="rounded bg-[#ebe2cf] px-1">virtual_office_pc_db</code>,
                      Simplified Workflow, histori AI, riset Shopee, draf penulis, kampanye, dan identitas CEO{' '}
                      <strong>{liveSummary.ceoName}</strong>. Data di browser asli tidak pernah dihapus.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => void handleExportBackup()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4e7a5d] disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{isExporting ? 'Mengekspor...' : 'Ekspor Backup Penuh (.JSON)'}</span>
                  </button>
                </div>

                <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs tabular-nums">
                  <div className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] p-2.5">
                    <div className="text-[11px] text-[#6e6357]">Karyawan & CEO</div>
                    <div className="mt-0.5 font-bold text-[#3b332b]">
                      {liveSummary.employeesCount} · {liveSummary.ceoName}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] p-2.5">
                    <div className="text-[11px] text-[#6e6357]">Tasks / Approvals</div>
                    <div className="mt-0.5 font-bold text-[#3b332b]">
                      {liveSummary.tasksCount} / {liveSummary.approvalsCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] p-2.5">
                    <div className="text-[11px] text-[#6e6357]">Produk / Konten</div>
                    <div className="mt-0.5 font-bold text-[#3b332b]">
                      {liveSummary.candidatesCount} / {liveSummary.contentProjectsCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#dfd4c0] bg-[#fffcf5] p-2.5">
                    <div className="text-[11px] text-[#6e6357]">Simplified Tasks</div>
                    <div className="mt-0.5 font-bold text-[#3b332b]">
                      {liveSummary.simplifiedTasksCount}
                    </div>
                  </div>
                </div>
              </div>

              {/* Import & Preview Box */}
              <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wide text-[#5c5146]">
                      Impor / Pulihkan Data dari Backup Web atau Desktop
                    </h4>
                    <p className="mt-0.5 text-xs text-[#6e6357]">
                      Validasi checksum otomatis + backup pengaman pra-migrasi dibuat sebelum menimpa data lokal.
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#3b332b] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#52473c]">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Pilih File Backup (.JSON)</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleFileInput(e)}
                      className="hidden"
                    />
                  </label>
                </div>

                {pendingImport && (
                  <div className="rounded-xl border border-[#c87653]/40 bg-[#fdf7f2] p-3.5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#3b332b]">
                        Pratinjau File: {pendingFileName}
                      </span>
                      <span className="rounded-md bg-[#eef6f0] px-2 py-0.5 font-mono text-[11px] text-[#295138]">
                        Checksum Valid · Origin: {pendingImport.exportedFromOrigin}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-[11px] text-[#4f453b] tabular-nums">
                      <div>CEO: <strong>{pendingImport.summary.ceoName}</strong></div>
                      <div>Karyawan: <strong>{pendingImport.summary.employeesCount}</strong></div>
                      <div>Tasks: <strong>{pendingImport.summary.tasksCount}</strong></div>
                      <div>Produk: <strong>{pendingImport.summary.candidatesCount}</strong></div>
                      <div>Proyek Konten: <strong>{pendingImport.summary.contentProjectsCount}</strong></div>
                      <div>Draf Penulis: <strong>{pendingImport.summary.contentDraftsCount}</strong></div>
                      <div>Kampanye: <strong>{pendingImport.summary.campaignsCount}</strong></div>
                      <div>Simplified: <strong>{pendingImport.summary.simplifiedTasksCount}</strong></div>
                    </div>

                    <label className="flex items-start gap-2 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] p-2.5 text-xs text-[#3b332b]">
                      <input
                        type="checkbox"
                        checked={confirmOverwrite}
                        onChange={(e) => setConfirmOverwrite(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        Saya mengonfirmasi penggantian data lokal dengan file backup ini (salinan pengaman data saat ini akan disimpan otomatis sebelum ditimpa).
                      </span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!confirmOverwrite || isRestoring}
                        onClick={() => void handleRestorePending()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#c87653] px-4 py-2 text-xs font-semibold text-white hover:bg-[#b56644] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isRestoring ? 'Memulihkan...' : 'Terapkan Migrasi & Reload State'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPendingImport(null);
                          setPendingFileName('');
                          setConfirmOverwrite(false);
                        }}
                        className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs font-medium text-[#5c5146] hover:bg-[#f2e8d5]"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}

                {/* Pre-migration Safety Rollback */}
                {safetyBackup && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] p-3 text-xs">
                    <div>
                      <span className="font-semibold text-[#3b332b]">
                        Salinan Pengaman Pra-Migrasi Tersedia
                      </span>
                      <p className="text-[11px] text-[#6e6357]">
                        Disimpan pada {new Date(safetyBackup.exportedAt).toLocaleString()} ({safetyBackup.summary.tasksCount} task, {safetyBackup.summary.candidatesCount} produk)
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isRestoring}
                      onClick={() => void handleRollbackSafety()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#c87653]/60 bg-[#fffcf5] px-3 py-1.5 text-xs font-semibold text-[#9a4623] hover:bg-[#fdf1eb]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Rollback ke Sebelum Migrasi</span>
                    </button>
                  </div>
                )}

                {/* Desktop Data Folder Backups */}
                {runtimeInfo.isDesktop && desktopBackups.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-semibold text-[#5c5146]">
                      Snapshot di Folder Data Desktop ({desktopBackups.length}):
                    </div>
                    <div className="max-h-32 overflow-y-auto space-y-1">
                      {desktopBackups.map((item) => (
                        <div
                          key={item.name}
                          className="flex items-center justify-between rounded-lg border border-[#e6dcc9] bg-[#faf4e8] px-3 py-1.5 text-xs"
                        >
                          <span className="font-mono text-[11px] text-[#3b332b]">{item.name}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-[#6e6357] tabular-nums">
                              {formatBytes(item.sizeBytes)}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                const text = await readDesktopBackupFile(item.name);
                                if (text) handleParseBackupText(item.name, text);
                              }}
                              className="rounded-md bg-[#3b332b] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#52473c]"
                            >
                              Pratinjau
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'runtime' && (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-2.5 text-xs">
                  <h4 className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-[#5c5146]">
                    <Server className="h-3.5 w-3.5 text-[#5c8d6d]" />
                    <span>Sidecar Express Lokal (127.0.0.1 Only)</span>
                  </h4>
                  <div className="space-y-1.5 text-[#4f453b]">
                    <div className="flex justify-between">
                      <span>Status Sidecar</span>
                      <span className="font-semibold text-[#3b332b]">{runtimeInfo.backendStatus}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Loopback URL</span>
                      <span className="font-mono text-[11px] text-[#3b332b]">
                        {runtimeInfo.backendUrl ?? 'Same-Origin (Web)'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Auth Token Sesi IPC</span>
                      <span className="font-semibold text-[#5c8d6d]">
                        {runtimeInfo.backendToken ? 'Aktif (X-VO-Desktop-Token)' : 'Mode Web'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Zero-Cost AI Policy</span>
                      <span className="font-semibold text-[#5c8d6d]">
                        Gemini Free Tier + Mock Offline (Rp0)
                      </span>
                    </div>
                  </div>
                  {runtimeInfo.backendError && (
                    <div className="rounded-lg border border-[#c87653]/50 bg-[#fdf1eb] p-2.5 text-[11px] text-[#7a3519]">
                      {runtimeInfo.backendError}
                    </div>
                  )}
                  {runtimeInfo.isDesktop && (
                    <button
                      type="button"
                      disabled={isRestartingBackend}
                      onClick={async () => {
                        setIsRestartingBackend(true);
                        try {
                          await onRestartBackend();
                          await refreshAllTelemetry();
                        } finally {
                          setIsRestartingBackend(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#3b332b] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#52473c] disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isRestartingBackend ? 'animate-spin' : ''}`} />
                      <span>{isRestartingBackend ? 'Memulai Ulang...' : 'Restart Sidecar Backend'}</span>
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-4 space-y-2.5 text-xs">
                  <h4 className="flex items-center gap-1.5 font-bold uppercase tracking-wide text-[#5c5146]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#5c8d6d]" />
                    <span>Isolasi Data & Keamanan Lingkungan Desktop</span>
                  </h4>
                  <div className="space-y-1.5 text-[#4f453b]">
                    <div className="flex justify-between">
                      <span>Mode Distribusi</span>
                      <span className="font-semibold text-[#3b332b]">
                        {runtimeInfo.runtimeMode === 'portable'
                          ? 'Portable (Zero Registry / Data Lokal)'
                          : runtimeInfo.runtimeMode === 'installer'
                            ? 'Windows Installer (AppData Terisolasi)'
                            : 'Browser Web'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6e6357]">Direktori Data Terisolasi:</span>
                      <div className="mt-0.5 break-all rounded-md bg-[#faf4e8] px-2 py-1 font-mono text-[11px] text-[#3b332b]">
                        {runtimeInfo.dataDir ?? 'Origin IndexedDB Browser'}
                      </div>
                    </div>
                    <div>
                      <span className="text-[#6e6357]">Konfigurasi GEMINI_API_KEY Backend (.env):</span>
                      <div className="mt-0.5 break-all rounded-md bg-[#faf4e8] px-2 py-1 font-mono text-[11px] text-[#3b332b]">
                        {runtimeInfo.envFilePath ?? '.env (Server-Side Only — Tidak Pernah di UI)'}
                      </div>
                    </div>
                  </div>
                  {runtimeInfo.isDesktop && (
                    <button
                      type="button"
                      onClick={() => void openDesktopDataDirectory()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-[#c87653]" />
                      <span>Buka Folder Data di Explorer</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
