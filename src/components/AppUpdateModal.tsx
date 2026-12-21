import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ApkDownloadProgress,
  AvailableAppUpdate,
  checkNativeInstallPermissionAllowed,
  CURRENT_APP_VERSION,
  downloadAndInstallInAppUpdate,
  markUpdateDismissed,
  retryInstallDownloadedApk,
} from '../utils/appUpdater';
import { ModalPortal } from './ModalPortal';

interface AppUpdateModalProps {
  update: AvailableAppUpdate | null;
  lang?: 'id' | 'en';
  onClose: () => void;
}

type UpdateStage =
  | 'prompt'
  | 'downloading'
  | 'installing'
  | 'needs_permission'
  | 'done_browser'
  | 'error';

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  update,
  lang = 'id',
  onClose,
}) => {
  const [stage, setStage] = useState<UpdateStage>('prompt');
  const [progress, setProgress] = useState<ApkDownloadProgress>({
    progress: 0,
    receivedBytes: 0,
    totalBytes: 0,
  });
  const [downloadedFileName, setDownloadedFileName] = useState('BrankasBiru-update.apk');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (update) {
      setStage('prompt');
      setProgress({ progress: 0, receivedBytes: 0, totalBytes: update.apkSizeBytes || 0 });
      setErrorMsg(null);
    }
  }, [update]);

  // Auto-resume install as soon as user returns from Android "Install unknown apps" permission screen
  useEffect(() => {
    if (stage !== 'needs_permission') return;

    const tryAutoResume = async () => {
      const allowed = await checkNativeInstallPermissionAllowed();
      if (allowed) {
        setStage('installing');
        const res = await retryInstallDownloadedApk(downloadedFileName);
        if (res === 'installed-launched') {
          onClose();
        } else {
          setStage('needs_permission');
        }
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void tryAutoResume();
      }
    };
    window.addEventListener('focus', tryAutoResume);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', tryAutoResume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [stage, downloadedFileName, onClose]);

  if (!update) return null;

  const dismissKey = `${update.latestVersion}-${update.buildNumber}`;

  const handleDismiss = () => {
    if (stage === 'downloading' || stage === 'installing') return;
    markUpdateDismissed(dismissKey);
    onClose();
  };

  const handleStartUpdate = async () => {
    setStage('downloading');
    setErrorMsg(null);
    setProgress({ progress: 2, receivedBytes: 0, totalBytes: update.apkSizeBytes || 0 });

    try {
      const result = await downloadAndInstallInAppUpdate(update, (p) => {
        setProgress(p);
      });

      if (result.fileName) {
        setDownloadedFileName(result.fileName);
      }

      if (result.status === 'needs-permission') {
        setStage('needs_permission');
        return;
      }

      if (result.status === 'fallback-browser') {
        setStage('done_browser');
        return;
      }

      // 'installed-launched' or 'reloaded'
      setStage('installing');
      if (result.status === 'installed-launched') {
        setTimeout(() => {
          onClose();
        }, 600);
      }
    } catch (err) {
      setStage('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengunduh pembaruan aplikasi.'
      );
    }
  };

  const handleRetryInstall = async () => {
    setStage('installing');
    const res = await retryInstallDownloadedApk(downloadedFileName);
    if (res === 'installed-launched') {
      onClose();
    } else {
      setStage('needs_permission');
    }
  };

  const formattedLatest = /^\d/.test(update.latestVersion)
    ? `v${update.latestVersion}`
    : update.latestVersion;
  const versionText =
    update.latestVersion === CURRENT_APP_VERSION
      ? `v${CURRENT_APP_VERSION}`
      : `v${CURRENT_APP_VERSION} → ${formattedLatest}`;

  return (
    <ModalPortal>
      <AnimatePresence>
        <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-sm max-h-full rounded-3xl softglass-elevated p-5 overflow-y-auto shadow-2xl space-y-4"
          >
            {/* Header — Version Only */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-11 w-11 rounded-2xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-sky-600/25">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-tight">
                    {lang === 'id' ? 'Pembaruan Tersedia' : 'Update Available'}
                  </h3>
                  <p className="text-xs font-semibold text-sky-700 dark:text-sky-300 tabular-nums mt-0.5">
                    {versionText}
                    {update.apkSizeBytes ? ` · ${formatBytes(update.apkSizeBytes)}` : ''}
                  </p>
                </div>
              </div>

              {stage !== 'downloading' && stage !== 'installing' && (
                <button
                  type="button"
                  onClick={handleDismiss}
                  aria-label={lang === 'id' ? 'Tutup' : 'Close'}
                  className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-500 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Download / Install Progress */}
            {(stage === 'downloading' || stage === 'installing') && (
              <div className="rounded-2xl bg-sky-500/10 border border-sky-300/60 dark:border-sky-800 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-sky-800 dark:text-sky-200 tabular-nums">
                  <span className="flex items-center gap-1.5 min-w-0 flex-1">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span className="leading-snug">
                      {stage === 'installing'
                        ? lang === 'id'
                          ? 'Memasang...'
                          : 'Installing...'
                        : lang === 'id'
                        ? 'Mengunduh...'
                        : 'Downloading...'}
                    </span>
                  </span>
                  <span className="shrink-0">{progress.progress}%</span>
                </div>
                <div className="h-2 rounded-full bg-sky-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-600 transition-all duration-150 rounded-full"
                    style={{ width: `${Math.max(4, progress.progress)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Android Permission Step */}
            {stage === 'needs_permission' && (
              <div className="rounded-2xl bg-amber-500/12 border border-amber-300/60 dark:border-amber-800 p-3 flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'id'
                    ? 'Aktifkan izin pemasangan lalu ketuk Pasang.'
                    : 'Allow install permission, then tap Install.'}
                </span>
              </div>
            )}

            {/* Browser Download Done */}
            {stage === 'done_browser' && (
              <div className="rounded-2xl bg-emerald-500/12 border border-emerald-300/60 dark:border-emerald-800 p-3 flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{downloadedFileName}</span>
              </div>
            )}

            {/* Error State */}
            {stage === 'error' && errorMsg && (
              <div className="rounded-2xl bg-rose-500/12 border border-rose-300/60 dark:border-rose-800 p-3 text-xs text-rose-800 dark:text-rose-200">
                {errorMsg}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-2.5">
              {(stage === 'prompt' || stage === 'error') && (
                <>
                  <button
                    type="button"
                    onClick={handleStartUpdate}
                    className="flex-1 min-h-[44px] px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm shadow-sky-600/25 transition-all"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {stage === 'error'
                        ? lang === 'id'
                          ? 'Coba Lagi'
                          : 'Retry'
                        : lang === 'id'
                        ? 'Perbarui'
                        : 'Update'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="min-h-[44px] px-4 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold"
                  >
                    {lang === 'id' ? 'Nanti' : 'Later'}
                  </button>
                </>
              )}

              {stage === 'needs_permission' && (
                <>
                  <button
                    type="button"
                    onClick={handleRetryInstall}
                    className="flex-1 min-h-[44px] px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>{lang === 'id' ? 'Pasang' : 'Install'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDismiss}
                    className="min-h-[44px] px-4 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold"
                  >
                    {lang === 'id' ? 'Tutup' : 'Close'}
                  </button>
                </>
              )}

              {stage === 'done_browser' && (
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
                >
                  {lang === 'id' ? 'Selesai' : 'Done'}
                </button>
              )}
            </div>
          </motion.div>
        </div>
      </AnimatePresence>
    </ModalPortal>
  );
};
