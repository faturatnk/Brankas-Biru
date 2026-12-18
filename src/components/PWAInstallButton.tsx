import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ModalPortal } from './ModalPortal';

interface PWAInstallButtonProps {
  compact?: boolean;
  lang?: 'id' | 'en';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false, lang = 'id' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className="flex items-center justify-center gap-2 rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-95 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white shadow-sm shadow-sky-600/25 transition-all whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4" />
        {!compact && <span>{lang === 'id' ? 'Pasang Aplikasi' : 'Install App'}</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center justify-center gap-2 rounded-2xl softglass px-3.5 py-2 min-h-[44px] text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-white/90 dark:hover:bg-slate-800/80 active:scale-95 transition-all whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          {!compact && <span>{lang === 'id' ? 'Pasang di iOS' : 'Install on iOS'}</span>}
        </button>

        {showIOSGuide && (
          <ModalPortal>
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4">
              <div className="w-full max-w-sm max-h-full rounded-3xl softglass-elevated p-5 sm:p-6 overflow-y-auto">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    {lang === 'id' ? 'Pasang di iPhone / iPad' : 'Install on iPhone / iPad'}
                  </h3>
                  <button
                    onClick={() => setShowIOSGuide(false)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-800/60"
                    aria-label="Tutup"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="mt-3 space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  <p className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300 text-xs font-bold">1</span>
                    <span>
                      {lang === 'id' ? 'Ketuk tombol' : 'Tap the'} <Share className="inline w-4 h-4 text-sky-600 mx-0.5" /> <strong>Share</strong> {lang === 'id' ? 'di Safari.' : 'button in Safari.'}
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300 text-xs font-bold">2</span>
                    <span>
                      {lang === 'id' ? 'Pilih' : 'Tap'} <strong>Add to Home Screen</strong>.
                    </span>
                  </p>
                </div>
                <button
                  onClick={() => setShowIOSGuide(false)}
                  className="mt-5 w-full min-h-[44px] rounded-2xl bg-sky-600 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 transition-colors"
                >
                  {lang === 'id' ? 'Mengerti' : 'Got it'}
                </button>
              </div>
            </div>
          </ModalPortal>
        )}
      </>
    );
  }

  return null;
};
