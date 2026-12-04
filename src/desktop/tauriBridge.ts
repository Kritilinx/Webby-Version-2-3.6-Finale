import { configureDesktopApiClient } from '../services/desktopApiClient';

export type DesktopRuntimeMode = 'installer' | 'portable' | 'web';
export type DesktopBackendStatus = 'starting' | 'ready' | 'error' | 'web';

export interface DesktopRuntimeInfo {
  isDesktop: boolean;
  runtimeMode: DesktopRuntimeMode;
  appVersion: string;
  backendUrl: string | null;
  backendPort: number | null;
  backendToken: string | null;
  backendStatus: DesktopBackendStatus;
  backendError: string | null;
  dataDir: string | null;
  logsDir: string | null;
  backupsDir: string | null;
  envFilePath: string | null;
  webview2Version: string | null;
  isMinimized: boolean;
  isFocused: boolean;
  isFullscreen: boolean;
}

export interface DesktopBackupFileEntry {
  name: string;
  sizeBytes: number;
  modifiedMs: number;
}

interface TauriInternalsLike {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInternals(): TauriInternalsLike | null {
  if (typeof window === 'undefined') return null;
  const internals = (window as unknown as { __TAURI_INTERNALS__?: TauriInternalsLike })
    .__TAURI_INTERNALS__;
  if (internals && typeof internals.invoke === 'function') {
    return internals;
  }
  return null;
}

export function isTauriDesktopRuntime(): boolean {
  return getTauriInternals() !== null;
}

export const DEFAULT_WEB_RUNTIME_INFO: DesktopRuntimeInfo = {
  isDesktop: false,
  runtimeMode: 'web',
  appVersion: '3.6.0-web',
  backendUrl: null,
  backendPort: null,
  backendToken: null,
  backendStatus: 'web',
  backendError: null,
  dataDir: null,
  logsDir: null,
  backupsDir: null,
  envFilePath: null,
  webview2Version: null,
  isMinimized: false,
  isFocused: true,
  isFullscreen: false,
};

export async function invokeDesktopCommand<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T | null> {
  const internals = getTauriInternals();
  if (!internals) return null;
  return internals.invoke<T>(cmd, args);
}

export async function initializeDesktopRuntime(): Promise<DesktopRuntimeInfo> {
  if (!isTauriDesktopRuntime()) {
    return DEFAULT_WEB_RUNTIME_INFO;
  }
  try {
    const info = await invokeDesktopCommand<DesktopRuntimeInfo>('get_desktop_runtime_info');
    if (!info) return DEFAULT_WEB_RUNTIME_INFO;

    configureDesktopApiClient({
      apiBaseUrl: info.backendUrl,
      desktopToken: info.backendToken,
    });

    return info;
  } catch (err) {
    return {
      ...DEFAULT_WEB_RUNTIME_INFO,
      isDesktop: true,
      backendStatus: 'error',
      backendError:
        err instanceof Error
          ? err.message
          : 'Gagal membaca konfigurasi runtime desktop dari Tauri.',
    };
  }
}

export async function refreshDesktopRuntimeInfo(): Promise<DesktopRuntimeInfo> {
  return initializeDesktopRuntime();
}

export async function restartDesktopBackend(): Promise<DesktopRuntimeInfo> {
  if (!isTauriDesktopRuntime()) return DEFAULT_WEB_RUNTIME_INFO;
  try {
    const info = await invokeDesktopCommand<DesktopRuntimeInfo>('restart_backend_sidecar');
    if (!info) return DEFAULT_WEB_RUNTIME_INFO;
    configureDesktopApiClient({
      apiBaseUrl: info.backendUrl,
      desktopToken: info.backendToken,
    });
    return info;
  } catch (err) {
    return {
      ...DEFAULT_WEB_RUNTIME_INFO,
      isDesktop: true,
      backendStatus: 'error',
      backendError:
        err instanceof Error ? err.message : 'Gagal me-restart backend sidecar lokal.',
    };
  }
}

export async function setDesktopCloseGuard(
  hasPendingWork: boolean,
  reason: string,
): Promise<void> {
  if (!isTauriDesktopRuntime()) return;
  await invokeDesktopCommand('set_close_guard', {
    hasPendingWork,
    reason,
  }).catch(() => undefined);
}

export async function confirmDesktopAppClose(): Promise<void> {
  if (!isTauriDesktopRuntime()) return;
  await invokeDesktopCommand('confirm_app_close').catch(() => undefined);
}

export async function toggleDesktopFullscreen(targetState?: boolean): Promise<boolean> {
  if (isTauriDesktopRuntime()) {
    const next = await invokeDesktopCommand<boolean>('toggle_fullscreen', {
      fullscreen: targetState,
    });
    if (typeof next === 'boolean') return next;
  }
  if (typeof document !== 'undefined') {
    const currentlyFs = Boolean(document.fullscreenElement);
    const desired = targetState ?? !currentlyFs;
    if (desired && !currentlyFs) {
      await document.documentElement.requestFullscreen?.().catch(() => undefined);
    } else if (!desired && currentlyFs) {
      await document.exitFullscreen?.().catch(() => undefined);
    }
    return Boolean(document.fullscreenElement);
  }
  return false;
}

export async function openDesktopDataDirectory(): Promise<boolean> {
  if (!isTauriDesktopRuntime()) return false;
  try {
    await invokeDesktopCommand('open_data_dir');
    return true;
  } catch {
    return false;
  }
}

export async function writeDesktopBackupFile(
  fileName: string,
  jsonContent: string,
): Promise<{ ok: boolean; path?: string; error?: string }> {
  if (!isTauriDesktopRuntime()) {
    return { ok: false, error: 'Hanya tersedia pada mode Desktop Windows.' };
  }
  try {
    const path = await invokeDesktopCommand<string>('write_desktop_backup', {
      fileName,
      jsonContent,
    });
    return path ? { ok: true, path } : { ok: false, error: 'Gagal menyimpan file backup.' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menulis file backup ke folder data.',
    };
  }
}

export async function listDesktopBackupFiles(): Promise<DesktopBackupFileEntry[]> {
  if (!isTauriDesktopRuntime()) return [];
  try {
    const items = await invokeDesktopCommand<DesktopBackupFileEntry[]>('list_desktop_backups');
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function readDesktopBackupFile(fileName: string): Promise<string | null> {
  if (!isTauriDesktopRuntime()) return null;
  try {
    return await invokeDesktopCommand<string>('read_desktop_backup', { fileName });
  } catch {
    return null;
  }
}
