import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ClipboardCheck,
  Columns2,
  Link2,
  Loader2,
  Plus,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { validateManualShopeeUrlStrict } from '../../simplified/logic/simplifiedDiscovery';
import { SimplifiedWorkflowState } from '../../simplified/types';

type PickerStep = 'job_type' | 'shopee_mode' | 'manual_form';

interface NewTaskCardProps {
  simplifiedState: SimplifiedWorkflowState;
  isBusy: boolean;
  isMenuOpen?: boolean;
  openSignal?: number;
  onMenuOpenChange?: (open: boolean) => void;
  onCreateAutoAffiliateTask: () => Promise<{ ok: boolean; message?: string }> | void;
  onCreateManualAffiliateTask: (
    manualUrl: string,
  ) => Promise<{ ok: boolean; message?: string }>;
  onOpenWhiteboard: (
    initialTab?: 'research' | 'writing' | 'compare',
    taskId?: string | null,
  ) => void;
}

export const NewTaskCard: React.FC<NewTaskCardProps> = ({
  simplifiedState,
  isBusy,
  isMenuOpen,
  openSignal = 0,
  onMenuOpenChange,
  onCreateAutoAffiliateTask,
  onCreateManualAffiliateTask,
  onOpenWhiteboard,
}) => {
  const [internalMenuOpen, setInternalMenuOpen] = useState(false);
  const [step, setStep] = useState<PickerStep>('job_type');
  const [manualUrl, setManualUrl] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const menuOpen = isMenuOpen ?? internalMenuOpen;

  const updateMenuOpen = (next: boolean) => {
    setInternalMenuOpen(next);
    onMenuOpenChange?.(next);
  };

  useEffect(() => {
    if (openSignal > 0) {
      setStep('job_type');
      setManualError(null);
      setInternalMenuOpen(true);
    }
  }, [openSignal]);

  const unreadCount = simplifiedState.notifications.filter((n) => !n.read).length;
  const latestTask = simplifiedState.tasks[0] ?? null;

  const openMenu = () => {
    const next = !menuOpen;
    if (next) {
      setStep('job_type');
      setManualError(null);
    }
    updateMenuOpen(next);
  };

  const closeMenu = () => {
    updateMenuOpen(false);
    setStep('job_type');
    setManualError(null);
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateManualShopeeUrlStrict(manualUrl);
    if (!check.valid) {
      setManualError(check.error ?? 'URL produk Shopee tidak valid.');
      return;
    }
    setManualError(null);
    const res = await onCreateManualAffiliateTask(manualUrl);
    if (!res.ok) {
      setManualError(res.message ?? 'Gagal memproses URL produk Shopee.');
      return;
    }
    setManualUrl('');
    closeMenu();
  };

  return (
    <div className="pointer-events-auto relative flex flex-col items-end gap-2">
      {/* Compact Top-Right Action Bar */}
      <div className="flex items-center gap-2 rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-1.5 shadow-sm">
        <button
          type="button"
          onClick={openMenu}
          disabled={isBusy}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#5c8d6d] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#4e7a5d] disabled:opacity-60 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#3b332b]"
        >
          {isBusy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Plus className="h-3.5 w-3.5" />
          )}
          <span>New Task</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-85" />
        </button>

        <button
          type="button"
          onClick={() =>
            onOpenWhiteboard(
              latestTask?.relatedContentProjectId ? 'writing' : 'research',
              latestTask?.simplifiedTaskId ?? null,
            )
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-semibold text-[#3b332b] transition-colors hover:bg-[#f2e8d5] whitespace-nowrap tabular-nums focus-visible:outline-2 focus-visible:outline-[#5c8d6d]"
          title="Buka Whiteboard Laporan (Simplified Workflow)"
        >
          <ClipboardCheck className="h-3.5 w-3.5 text-[#c87653]" />
          <span>Whiteboard</span>
          {unreadCount > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-md bg-[#c87653] px-1 text-[10px] font-bold text-white tabular-nums">
              {unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* Multi-Step Job & Mode Picker Popover */}
      {menuOpen && (
        <div className="w-80 rounded-2xl border border-[#dfd4c0] bg-[#fffcf5] p-3.5 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {step !== 'job_type' && (
                <button
                  type="button"
                  onClick={() => {
                    setManualError(null);
                    setStep(step === 'manual_form' ? 'shopee_mode' : 'job_type');
                  }}
                  aria-label="Kembali"
                  className="rounded-lg p-1 text-[#6e6357] hover:bg-[#f2e8d5] hover:text-[#3b332b]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
              )}
              <div>
                <p className="text-xs font-bold text-[#3b332b]">
                  {step === 'job_type'
                    ? 'Pilih Jenis Tugas'
                    : step === 'shopee_mode'
                      ? 'Affiliate Shopee — Pilih Metode'
                      : 'Shopee Affiliate Manual'}
                </p>
                <p className="text-[11px] text-[#6e6357]">
                  Simplified Workflow · Eteng Wowi
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={closeMenu}
              aria-label="Tutup menu New Task"
              className="rounded-lg p-1 text-[#6e6357] hover:bg-[#f2e8d5] hover:text-[#3b332b]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {step === 'job_type' && (
            <div className="mt-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setStep('shopee_mode')}
                className="flex w-full items-start gap-2.5 rounded-xl border border-[#c87653]/40 bg-[#faf4e8] p-3 text-left transition-colors hover:border-[#c87653] hover:bg-[#f5ebd9] disabled:opacity-60"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#c87653] text-white">
                  <ShoppingBag className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#3b332b]">Affiliate Shopee</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#6e6357]">
                    Pilih metode <strong>Auto</strong> atau <strong>Manual URL</strong> sebelum Rina memulai riset.
                  </p>
                </div>
              </button>
            </div>
          )}

          {step === 'shopee_mode' && (
            <div className="mt-3 space-y-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  closeMenu();
                  await onCreateAutoAffiliateTask();
                }}
                className="flex w-full items-start gap-2.5 rounded-xl border border-[#5c8d6d]/50 bg-[#f4faf5] p-3 text-left transition-colors hover:border-[#5c8d6d] hover:bg-[#e9f4ec] disabled:opacity-60"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#5c8d6d] text-white">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#3b332b]">Auto</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#5c5146]">
                    Eteng Wowi menugaskan Rina menjalankan Product Discovery &amp; Research Engine Phase 3.4 secara dinamis.
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setManualError(null);
                  setStep('manual_form');
                }}
                className="flex w-full items-start gap-2.5 rounded-xl border border-[#c87653]/50 bg-[#faf4e8] p-3 text-left transition-colors hover:border-[#c87653] hover:bg-[#f5ebd9] disabled:opacity-60"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#c87653] text-white">
                  <Link2 className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#3b332b]">Manual</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#5c5146]">
                    Masukkan URL produk Shopee pilihan Owner agar Rina memvalidasi dan membuat dossier analisis.
                  </p>
                </div>
              </button>
            </div>
          )}

          {step === 'manual_form' && (
            <form onSubmit={(e) => void handleSubmitManual(e)} className="mt-3 space-y-2.5">
              <div>
                <label
                  htmlFor="simplified-manual-shopee-url"
                  className="block text-[11px] font-semibold text-[#3b332b]"
                >
                  Shopee Product URL <span className="text-[#b54d37]">*</span>
                </label>
                <input
                  id="simplified-manual-shopee-url"
                  type="url"
                  required
                  value={manualUrl}
                  onChange={(e) => {
                    setManualUrl(e.target.value);
                    if (manualError) setManualError(null);
                  }}
                  placeholder="https://shopee.co.id/Nama-Produk-i.123456.789012"
                  className="mt-1 w-full rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-2 text-xs text-[#3b332b] placeholder:text-[#9a8c7a] focus:border-[#5c8d6d] focus:outline-none"
                />
                <p className="mt-1 text-[10px] leading-snug text-[#6e6357]">
                  Domain diizinkan: shopee.co.id, shopee.com, shp.ee, s.shopee.co.id (wajib URL halaman produk).
                </p>
              </div>

              {manualError && (
                <div className="rounded-xl border border-[#d67a67] bg-[#fdf5f3] px-2.5 py-2 text-[11px] text-[#8f2d1b]">
                  {manualError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setManualError(null);
                    setStep('shopee_mode');
                  }}
                  className="rounded-xl border border-[#dfd4c0] bg-[#faf4e8] px-3 py-1.5 text-xs font-medium text-[#5c5146] hover:bg-[#f2e8d5]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#c87653] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#b56644] disabled:opacity-60"
                >
                  {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                  <span>Submit</span>
                </button>
              </div>
            </form>
          )}

          <div className="mt-3 flex items-center justify-between border-t border-[#ebe3d3] pt-2.5 text-[11px] text-[#6e6357]">
            <span>Simplified Owner Center</span>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                onOpenWhiteboard('compare', latestTask?.simplifiedTaskId ?? null);
              }}
              className="inline-flex items-center gap-1 font-semibold text-[#5c8d6d] hover:underline whitespace-nowrap"
            >
              <Columns2 className="h-3 w-3" />
              <span>Bandingkan Legacy</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
