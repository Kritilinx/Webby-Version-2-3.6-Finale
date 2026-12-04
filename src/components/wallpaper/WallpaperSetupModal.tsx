import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderArchive,
  Laptop,
  Loader2,
  Monitor,
  Orbit,
  Sparkles,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import {
  SHARED_APP_WALLPAPER_URL,
  WallpaperConfig,
  WallpaperHudStyle,
} from '../../wallpaper/types';
import {
  buildWallpaperUrl,
  getDefaultWallpaperBaseUrl,
  isDevPreviewOrigin,
} from '../../wallpaper/wallpaperUrl';
import {
  buildWindowsAppLauncherBat,
  createWallpaperPackageZip,
} from '../../wallpaper/wallpaperExporter';

type InstallGuideTab = 'lively' | 'wallpaper_engine' | 'windows_bat' | 'macos_plash';

interface WallpaperSetupModalProps {
  isOpen: boolean;
  config: WallpaperConfig;
  onUpdateConfig: (patch: Partial<WallpaperConfig>) => void;
  onToggleWallpaperMode: (enabled: boolean) => void;
  onCaptureWallpaperPng: (width?: number, height?: number) => boolean;
  onClose: () => void;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const WallpaperSetupModal: React.FC<WallpaperSetupModalProps> = ({
  isOpen,
  config,
  onUpdateConfig,
  onToggleWallpaperMode,
  onCaptureWallpaperPng,
  onClose,
}) => {
  const currentOrigin = useMemo(() => getDefaultWallpaperBaseUrl(), []);
  const isDevOrigin = useMemo(() => isDevPreviewOrigin(currentOrigin), [currentOrigin]);
  const [targetBaseUrl, setTargetBaseUrl] = useState<string>(() =>
    isDevOrigin ? SHARED_APP_WALLPAPER_URL : currentOrigin,
  );
  const [guideTab, setGuideTab] = useState<InstallGuideTab>('lively');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [urlCheckStatus, setUrlCheckStatus] = useState<{
    checking: boolean;
    reachable: boolean | null;
    requiresLogin: boolean;
    status: number | null;
  }>({ checking: false, reachable: null, requiresLogin: false, status: null });
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActionMessage(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const trimmed = targetBaseUrl.trim();
    if (!trimmed) return;
    setUrlCheckStatus((prev) => ({ ...prev, checking: true }));
    const timer = window.setTimeout(() => {
      void fetch(`/api/wallpaper/check-target?url=${encodeURIComponent(trimmed)}`)
        .then(async (res) => {
          if (!res.ok) return null;
          return (await res.json()) as {
            reachable?: boolean;
            requiresLogin?: boolean;
            status?: number | null;
          };
        })
        .then((data) => {
          if (!active) return;
          if (!data) {
            setUrlCheckStatus({
              checking: false,
              reachable: null,
              requiresLogin: false,
              status: null,
            });
            return;
          }
          setUrlCheckStatus({
            checking: false,
            reachable: Boolean(data.reachable),
            requiresLogin: Boolean(data.requiresLogin),
            status: data.status ?? null,
          });
        })
        .catch(() => {
          if (!active) return;
          setUrlCheckStatus({
            checking: false,
            reachable: null,
            requiresLogin: false,
            status: null,
          });
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isOpen, targetBaseUrl]);

  const generatedWallpaperUrl = useMemo(() => {
    try {
      return buildWallpaperUrl(targetBaseUrl, config);
    } catch {
      return buildWallpaperUrl(SHARED_APP_WALLPAPER_URL, config);
    }
  }, [config, targetBaseUrl]);

  if (!isOpen) return null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(generatedWallpaperUrl);
      setCopiedUrl(true);
      setActionMessage('URL Live Wallpaper disalin ke clipboard.');
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      setActionMessage('Tidak bisa menyalin otomatis — silakan salin URL langsung dari kolom teks.');
    }
  };

  const handleDownloadZip = async () => {
    setIsDownloadingZip(true);
    try {
      const params = new URLSearchParams({
        hud: config.hudStyle,
        orbit: config.autoOrbit ? '1' : '0',
        orbitSpeed: String(config.autoOrbitSpeed),
        mood: config.lightingSync === 'auto' ? 'auto' : config.manualMood,
        speed: String(config.simSpeed),
        bubbles: config.bubbleMode,
        baseUrl: targetBaseUrl,
      });
      const res = await fetch(`/api/wallpaper/standalone.zip?${params.toString()}`);
      if (res.ok && res.headers.get('content-type')?.includes('zip')) {
        const blob = await res.blob();
        triggerBlobDownload(blob, 'VirtualOffice-EtengWowi-LiveWallpaper.zip');
        setActionMessage(
          'Paket Standalone (.zip) berhasil diunduh — berisi aplikasi 3D kantor lengkap yang jalan langsung di Lively Wallpaper tanpa error Page Not Found.',
        );
        return;
      }
      throw new Error('Standalone endpoint unavailable');
    } catch {
      const zipBlob = createWallpaperPackageZip(targetBaseUrl, config);
      triggerBlobDownload(zipBlob, 'VirtualOffice-EtengWowi-LiveWallpaper.zip');
      setActionMessage(
        'Paket ZIP berhasil diunduh. Pastikan URL tujuan sudah di-Share/aktif sebelum membuka di Lively Wallpaper.',
      );
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const handleDownloadBat = () => {
    const batContent = buildWindowsAppLauncherBat(targetBaseUrl, config);
    const blob = new Blob([batContent], { type: 'application/x-bat;charset=utf-8' });
    triggerBlobDownload(blob, 'VirtualOffice-Desktop-Launcher.bat');
    setActionMessage('Launcher Windows (.bat) berhasil diunduh.');
  };

  const handleCapturePng = (resolution: '4k' | '1080p') => {
    const ok =
      resolution === '4k'
        ? onCaptureWallpaperPng(3840, 2160)
        : onCaptureWallpaperPng(1920, 1080);
    setActionMessage(
      ok
        ? `Snapshot kantor ${resolution === '4k' ? '4K UHD (3840×2160)' : 'Full HD (1920×1080)'} berhasil diunduh.`
        : 'Viewport 3D sedang sibuk; coba lagi dalam sekejap.',
    );
  };

  const hudOptions: Array<{ id: WallpaperHudStyle; label: string; desc: string }> = [
    {
      id: 'clock',
      label: 'Clock + Widget',
      desc: 'Jam desktop, cuaca real-time, & tombol kontrol ringkas',
    },
    {
      id: 'hover',
      label: 'Hover Reveal',
      desc: 'Kontrol muncul saat kursor digerakkan dan meredup saat diam',
    },
    {
      id: 'clean',
      label: 'Clean 3D Only',
      desc: 'Layar bersih penuh kantor 3D + tombol menu kecil di pojok',
    },
    {
      id: 'full',
      label: 'Full HUD',
      desc: 'Semua bar Studio & kontrol lengkap tetap tampil',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2a241d]/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallpaper-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#ebe3d3] bg-[#faf4e8] px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#5c8d6d] text-white">
              <Monitor className="h-4 w-4" />
            </div>
            <div>
              <h2 id="wallpaper-modal-title" className="text-base font-bold text-[#3b332b]">
                Pasang Kantor Sebagai Wallpaper PC
              </h2>
              <p className="mt-0.5 text-xs text-[#6e6357]">
                Kantor 3D interaktif (Eteng Wowi &amp; tim) berjalan langsung di desktop PC beserta seluruh fungsi AI &amp; workflow.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan wallpaper"
            className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-2 text-[#5c5146] hover:bg-[#f2e8d5] hover:text-[#3b332b] transition-colors focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {actionMessage && (
            <div className="rounded-xl border border-[#5c8d6d]/40 bg-[#f1f8f3] px-4 py-2.5 text-xs font-medium text-[#2d573c]">
              {actionMessage}
            </div>
          )}

          {/* Section 1: Instant Mode & Live Preferences */}
          <section className="rounded-2xl border border-[#dfd4c0] bg-[#faf4e8]/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#3b332b]">1. Mode Wallpaper Interaktif</h3>
                <p className="text-xs text-[#6e6357]">
                  Pratinjau langsung tampilan wallpaper di jendela ini — klik karakter, whiteboard, atau New Task tetap aktif.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleWallpaperMode(!config.enabled)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#5c8d6d] ${
                  config.enabled
                    ? 'bg-[#3b332b] text-[#fffcf5] hover:bg-[#52473c]'
                    : 'bg-[#5c8d6d] text-white hover:bg-[#4e7a5d]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{config.enabled ? 'Keluar Mode Wallpaper' : 'Aktifkan Mode Wallpaper'}</span>
              </button>
            </div>

            {/* HUD Style Selector */}
            <div className="mt-4">
              <p className="text-xs font-semibold text-[#3b332b]">Tampilan HUD di Desktop</p>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {hudOptions.map((opt) => {
                  const active = config.hudStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateConfig({ hudStyle: opt.id })}
                      className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#5c8d6d] ${
                        active
                          ? 'border-[#5c8d6d] bg-[#eff7f1]'
                          : 'border-[#dfd4c0] bg-[#fffcf5] hover:bg-[#f6efe0]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#3b332b]">{opt.label}</span>
                        {active && <Check className="h-3.5 w-3.5 text-[#5c8d6d]" />}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#6e6357]">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Orbit, Lighting, Speed, Bubbles */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3b332b]">
                    <Orbit className="h-3.5 w-3.5 text-[#5c8d6d]" />
                    <span>Auto-Orbit Kamera 360°</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateConfig({ autoOrbit: !config.autoOrbit })}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      config.autoOrbit
                        ? 'bg-[#5c8d6d] text-white'
                        : 'border border-[#dfd4c0] bg-[#faf4e8] text-[#5c5146]'
                    }`}
                  >
                    {config.autoOrbit ? 'Aktif' : 'Mati'}
                  </button>
                </div>
                <div className="mt-2.5 flex items-center gap-2">
                  <label htmlFor="orbit-speed-range" className="text-[11px] text-[#6e6357] whitespace-nowrap">
                    Kecepatan
                  </label>
                  <input
                    id="orbit-speed-range"
                    type="range"
                    min={0.15}
                    max={1.2}
                    step={0.05}
                    disabled={!config.autoOrbit}
                    value={config.autoOrbitSpeed}
                    onChange={(e) =>
                      onUpdateConfig({ autoOrbitSpeed: Number(e.target.value) })
                    }
                    className="w-full accent-[#5c8d6d]"
                  />
                  <span className="w-9 text-right text-[11px] font-semibold tabular-nums text-[#3b332b]">
                    {config.autoOrbitSpeed.toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3b332b]">
                    <Sun className="h-3.5 w-3.5 text-[#d99b26]" />
                    <span>Pencahayaan Kantor</span>
                  </span>
                  <div className="inline-flex rounded-lg border border-[#dfd4c0] bg-[#faf4e8] p-0.5">
                    {(
                      [
                        { id: 'auto', label: 'Ikut Jam PC' },
                        { id: 'morning', label: 'Morning' },
                        { id: 'golden', label: 'Golden' },
                      ] as const
                    ).map((opt) => {
                      const active =
                        opt.id === 'auto'
                          ? config.lightingSync === 'auto'
                          : config.lightingSync === 'manual' && config.manualMood === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (opt.id === 'auto') {
                              onUpdateConfig({ lightingSync: 'auto' });
                            } else {
                              onUpdateConfig({ lightingSync: 'manual', manualMood: opt.id });
                            }
                          }}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#3b332b] text-white'
                              : 'text-[#5c5146] hover:text-[#3b332b]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1">
                    <span className="text-[#6e6357]">Simulasi:</span>
                    {([1, 2, 4] as const).map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => onUpdateConfig({ simSpeed: sp })}
                        className={`rounded-md px-1.5 py-0.5 font-semibold tabular-nums ${
                          config.simSpeed === sp
                            ? 'bg-[#3b332b] text-white'
                            : 'bg-[#faf4e8] text-[#5c5146]'
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[#6e6357]">Bubble:</span>
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'activity', label: 'Activity' },
                        { id: 'none', label: 'Off' },
                      ] as const
                    ).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => onUpdateConfig({ bubbleMode: b.id })}
                        className={`rounded-md px-1.5 py-0.5 font-semibold ${
                          config.bubbleMode === b.id
                            ? 'bg-[#5c8d6d] text-white'
                            : 'bg-[#faf4e8] text-[#5c5146]'
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Section 2: Export & Install on PC */}
          <section className="rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-4">
            <h3 className="text-sm font-bold text-[#3b332b]">
              2. Unduh Paket &amp; Tautan Live Wallpaper PC
            </h3>
            <p className="mt-0.5 text-xs text-[#6e6357]">
              Browser tidak bisa menimpa wallpaper Windows secara langsung, jadi gunakan paket atau URL di bawah ini ke Lively Wallpaper (Gratis), Wallpaper Engine, Plash, atau Launcher Windows.
            </p>

            {/* Target URL picker */}
            <div className="mt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6e6357]">
                <label htmlFor="wallpaper-base-url" className="font-semibold text-[#3b332b]">
                  Alamat Server Kantor untuk Wallpaper
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setTargetBaseUrl(SHARED_APP_WALLPAPER_URL)}
                    className={`font-semibold hover:underline ${
                      targetBaseUrl === SHARED_APP_WALLPAPER_URL
                        ? 'text-[#5c8d6d]'
                        : 'text-[#6e6357]'
                    }`}
                  >
                    Gunakan Shared URL (Permanen)
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setTargetBaseUrl(currentOrigin)}
                    className={`font-semibold hover:underline ${
                      targetBaseUrl === currentOrigin ? 'text-[#5c8d6d]' : 'text-[#6e6357]'
                    }`}
                  >
                    Origin Saat Ini
                  </button>
                </div>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <input
                  id="wallpaper-base-url"
                  type="url"
                  value={targetBaseUrl}
                  onChange={(e) => setTargetBaseUrl(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 font-mono text-xs text-[#3b332b] focus:border-[#5c8d6d] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3.5 py-2 text-xs font-semibold text-[#3b332b] hover:bg-[#f2e8d5] transition-colors whitespace-nowrap"
                >
                  {copiedUrl ? (
                    <Check className="h-3.5 w-3.5 text-[#5c8d6d]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedUrl ? 'Tersalin' : 'Salin URL Wallpaper'}</span>
                </button>
              </div>
              <p className="mt-1.5 break-all font-mono text-[10px] text-[#7c6e5e]">
                URL Lengkap: {generatedWallpaperUrl}
              </p>

              {!urlCheckStatus.checking && urlCheckStatus.status === 404 && (
                <div className="mt-2 rounded-xl border border-[#d67a67]/60 bg-[#fdf5f3] px-3 py-2 text-[11px] leading-snug text-[#8f2d1b]">
                  <strong>Shared URL masih 404 (Page Not Found)</strong> karena aplikasi belum di-Share di AI Studio. Klik{' '}
                  <strong>Download Paket Standalone (.zip)</strong> di bawah untuk langsung pasang ke Lively secara lokal (bebas Page Not Found), atau klik tombol{' '}
                  <strong>Share</strong> di kanan atas AI Studio terlebih dahulu jika ingin memakai mode URL online.
                </div>
              )}

              {!urlCheckStatus.checking && urlCheckStatus.requiresLogin && (
                <div className="mt-2 rounded-xl border border-[#d99b26]/50 bg-[#fefaf0] px-3 py-2 text-[11px] leading-snug text-[#735111]">
                  Origin preview dev memerlukan login Google (cocok untuk <strong>Windows Launcher .bat</strong> di browser Anda, sedangkan untuk Lively Wallpaper gunakan{' '}
                  <strong>Paket Standalone (.zip)</strong> di bawah).
                </div>
              )}

              {!urlCheckStatus.checking && urlCheckStatus.reachable && (
                <p className="mt-1.5 text-[11px] font-medium text-[#2d573c]">
                  URL online aktif dan siap dipakai langsung di Lively / Wallpaper Engine / Plash.
                </p>
              )}
            </div>

            {/* Download action buttons */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={isDownloadingZip}
                onClick={() => void handleDownloadZip()}
                className="flex items-center justify-between gap-3 rounded-xl bg-[#5c8d6d] px-4 py-3 text-left text-white hover:bg-[#4e7a5d] disabled:opacity-70 transition-colors focus-visible:outline-2 focus-visible:outline-[#3b332b]"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold">
                    {isDownloadingZip
                      ? 'Menyiapkan Paket Standalone (.zip)...'
                      : 'Download Paket Standalone (.zip)'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#e7f3eb]">
                    Isi 3D kantor lengkap di dalam ZIP — langsung jalan di Lively tanpa Page Not Found
                  </p>
                </div>
                {isDownloadingZip ? (
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin" />
                ) : (
                  <FolderArchive className="h-5 w-5 shrink-0" />
                )}
              </button>

              <button
                type="button"
                onClick={handleDownloadBat}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#dfd4c0] bg-[#3b332b] px-4 py-3 text-left text-[#fffcf5] hover:bg-[#52473c] transition-colors focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold">Download Windows Launcher (.bat)</p>
                  <p className="mt-0.5 text-[11px] text-[#dcd0be]">
                    Buka di Edge/Chrome App Mode tanpa instal aplikasi lain
                  </p>
                </div>
                <Terminal className="h-5 w-5 shrink-0" />
              </button>
            </div>

            {/* Static 4K PNG fallback export */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ebe3d3] bg-[#faf4e8]/70 px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-xs text-[#5c5146]">
                <Camera className="h-4 w-4 text-[#c87653]" />
                <span>Butuh gambar statis juga? Simpan tangkapan layar 3D kantor:</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCapturePng('1080p')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#dfd4c0] bg-[#fffcf5] px-2.5 py-1 text-[11px] font-semibold text-[#3b332b] hover:bg-[#f2e8d5]"
                >
                  <Download className="h-3 w-3" />
                  <span>Full HD PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCapturePng('4k')}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#c87653] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#b56644]"
                >
                  <Download className="h-3 w-3" />
                  <span>4K UHD PNG</span>
                </button>
              </div>
            </div>
          </section>

          {/* Section 3: Platform Guide */}
          <section className="rounded-2xl border border-[#dfd4c0] bg-[#faf4e8]/55 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#3b332b]">
                3. Panduan Pemasangan &amp; Kontrol Interaktif
              </h3>
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#dfd4c0] bg-[#fffcf5] p-1">
                {(
                  [
                    { id: 'lively', label: 'Lively Wallpaper (Gratis)' },
                    { id: 'wallpaper_engine', label: 'Wallpaper Engine' },
                    { id: 'windows_bat', label: 'Windows .bat' },
                    { id: 'macos_plash', label: 'macOS Plash' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGuideTab(tab.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      guideTab === tab.id
                        ? 'bg-[#3b332b] text-white'
                        : 'text-[#5c5146] hover:text-[#3b332b]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {guideTab === 'lively' && (
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-[#4f453b]">
                <li>
                  Instal <strong>Lively Wallpaper</strong> (gratis di Microsoft Store atau{' '}
                  <a
                    href="https://www.rocksdanister.com/lively/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-semibold text-[#5c8d6d] hover:underline"
                  >
                    <span>rocksdanister.com/lively</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  ).
                </li>
                <li>
                  Klik <strong>Download Paket Standalone (.zip)</strong> di atas — file{' '}
                  <code className="rounded bg-[#ebe3d3] px-1">VirtualOffice-EtengWowi-LiveWallpaper.zip</code>{' '}
                  berisi seluruh kantor 3D lengkap sehingga langsung berjalan lokal di Lively tanpa error <em>Page Not Found</em>.
                </li>
                <li>
                  Seret (<em>drag &amp; drop</em>) file <code className="rounded bg-[#ebe3d3] px-1">.zip</code> tersebut ke jendela Lively Wallpaper (atau klik <strong>+ Add Wallpaper</strong> &rarr; pilih file <code className="rounded bg-[#ebe3d3] px-1">.zip</code>).
                </li>
                <li>
                  <strong>Agar semua fungsi kantor bisa diklik langsung di desktop:</strong> klik kanan ikon Lively di pojok kanan bawah taskbar &rarr;{' '}
                  <strong>Interaction</strong> &rarr; pilih <strong>Mouse</strong> atau <strong>Keyboard + Mouse</strong>.
                </li>
                <li>
                  Klik kanan wallpaper di Lively &rarr; <strong>Customize Wallpaper</strong> untuk mengatur Auto-Orbit, HUD, kecepatan tim, dan pencahayaan langsung dari Lively.
                </li>
              </ol>
            )}

            {guideTab === 'wallpaper_engine' && (
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-[#4f453b]">
                <li>
                  Unduh dan ekstrak file <code className="rounded bg-[#ebe3d3] px-1">VirtualOffice-EtengWowi-LiveWallpaper.zip</code> ke folder permanen di PC Anda.
                </li>
                <li>
                  Buka <strong>Wallpaper Engine</strong> (Steam) &rarr; klik <strong>Open Wallpaper</strong> / <strong>Create Wallpaper</strong> &rarr; pilih file{' '}
                  <code className="rounded bg-[#ebe3d3] px-1">index.html</code>.
                </li>
                <li>
                  Pastikan <strong>Web interaction</strong> diaktifkan agar klik pada Eteng Wowi, Reception Desk (New Task), Whiteboard, serta seluruh modal AI &amp; Shopee Affiliate berjalan penuh di desktop.
                </li>
              </ol>
            )}

            {guideTab === 'windows_bat' && (
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-[#4f453b]">
                <li>
                  Klik <strong>Download Windows Launcher (.bat)</strong> di atas — tidak perlu menginstal software tambahan apa pun.
                </li>
                <li>
                  Klik dua kali <code className="rounded bg-[#ebe3d3] px-1">VirtualOffice-Desktop-Launcher.bat</code> untuk membuka kantor dalam mode jendela aplikasi bersih (Edge/Chrome App Mode).
                </li>
                <li>
                  Jika ingin otomatis jalan saat menyalakan PC, tekan <code className="rounded bg-[#ebe3d3] px-1">Win + R</code>, ketik{' '}
                  <code className="rounded bg-[#ebe3d3] px-1">shell:startup</code>, lalu pindahkan file <code className="rounded bg-[#ebe3d3] px-1">.bat</code> ke folder tersebut.
                </li>
              </ol>
            )}

            {guideTab === 'macos_plash' && (
              <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-[#4f453b]">
                <li>
                  Unduh aplikasi gratis <strong>Plash</strong> dari Mac App Store.
                </li>
                <li>
                  Klik ikon Plash di menu bar atas &rarr; <strong>Add Website…</strong> &rarr; tempel URL yang disalin dari bagian 2.
                </li>
                <li>
                  Aktifkan <strong>Browsing Mode</strong> dari menu Plash kapan pun ingin mengklik karakter, papan tulis, atau membuka Studio Research/Content/AI.
                </li>
              </ol>
            )}

            <div className="mt-3 flex items-center gap-2 border-t border-[#dfd4c0] pt-2.5 text-[11px] text-[#6e6357]">
              <Laptop className="h-3.5 w-3.5 shrink-0 text-[#5c8d6d]" />
              <span>
                Semua data tugas, riset produk Shopee, draft konten, dan catatan AI tersimpan di penyimpanan lokal peramban wallpaper sehingga tetap utuh saat PC dinyalakan ulang.
              </span>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[#ebe3d3] bg-[#faf4e8] px-6 py-3">
          <span className="text-[11px] text-[#6e6357]">
            Pintasan keyboard: <strong className="text-[#3b332b]">W</strong> untuk Pengaturan Wallpaper ·{' '}
            <strong className="text-[#3b332b]">H</strong> untuk sembunyikan/tampilkan kontrol
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#3b332b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#52473c] transition-colors"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
