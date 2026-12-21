import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { AnimatePresence, motion } from 'motion/react';
import { Delete, Fingerprint, HelpCircle, KeyRound, Loader2, Lock, LockKeyhole, ScanFace, ShieldAlert, X } from 'lucide-react';
import { BiometricKind, BiometricMethod, resolveBiometricKind } from '../utils/biometric';
import { useBackHandler } from '../utils/backHandler';
import { getEmergencyDocsSnapshot } from '../utils/storage';

export interface BiometricUnlockUIResult {
  ok: boolean;
  cancelled?: boolean;
  message?: string;
}

interface PinLockscreenProps {
  isDefaultPin: boolean;
  biometricEnabled: boolean;
  biometricLabel?: string;
  biometricMethod?: BiometricMethod;
  biometricKind?: BiometricKind;
  biometricIconPreference?: 'auto' | 'fingerprint' | 'face';
  biometricAutoPrompt?: boolean;
  emergencyEnabled: boolean;
  securityQuestion: string;
  isDefaultSecurityAnswer: boolean;
  lang: 'id' | 'en';
  onUnlockWithPin: (pin: string) => Promise<boolean>;
  onBiometricUnlock: () => Promise<BiometricUnlockUIResult>;
  onResetPinWithAnswer: (answer: string, newPin: string) => Promise<boolean>;
}

export const PinLockscreen: React.FC<PinLockscreenProps> = ({
  isDefaultPin,
  biometricEnabled,
  biometricLabel,
  biometricMethod,
  biometricKind,
  biometricIconPreference,
  biometricAutoPrompt = true,
  emergencyEnabled,
  securityQuestion,
  isDefaultSecurityAnswer,
  lang,
  onUnlockWithPin,
  onBiometricUnlock,
  onResetPinWithAnswer,
}) => {
  const effectiveBioKind = resolveBiometricKind(
    biometricKind,
    biometricLabel,
    biometricMethod,
    biometricIconPreference
  );
  const [pin, setPin] = useState('');
  const [errorShake, setErrorShake] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isBioChecking, setIsBioChecking] = useState(false);
  const [showEmergency, setShowEmergency] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetAnswer, setResetAnswer] = useState('');
  const [resetNewPin, setResetNewPin] = useState('');
  const [resetError, setResetError] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [emergencyDocs, setEmergencyDocs] = useState<
    { id: string; title: string; docNumber: string; page: string }[]
  >([]);
  const autoPromptedRef = useRef(false);

  useBackHandler(showEmergency, () => setShowEmergency(false));
  useBackHandler(showResetModal, () => setShowResetModal(false));

  const triggerBiometric = useCallback(async () => {
    if (!biometricEnabled || isBioChecking || isVerifying) return;
    setIsBioChecking(true);
    setErrorText('');
    try {
      const res = await onBiometricUnlock();
      if (!res.ok && !res.cancelled && res.message) {
        setErrorText(res.message);
      }
    } finally {
      setIsBioChecking(false);
    }
  }, [biometricEnabled, isBioChecking, isVerifying, onBiometricUnlock]);

  useEffect(() => {
    if (!biometricEnabled || !biometricAutoPrompt || autoPromptedRef.current) return;
    // Auto-trigger biometric dialog seamlessly on native Android without looping
    if (!Capacitor.isNativePlatform()) return;
    autoPromptedRef.current = true;
    const timer = setTimeout(() => {
      void triggerBiometric();
    }, 280);
    return () => clearTimeout(timer);
  }, [biometricAutoPrompt, biometricEnabled, triggerBiometric]);

  useEffect(() => {
    if (emergencyEnabled) {
      getEmergencyDocsSnapshot().then(setEmergencyDocs).catch(() => {});
    }
  }, [emergencyEnabled]);

  const submitPin = useCallback(
    async (candidate: string) => {
      if (candidate.length !== 6 || isVerifying) return;
      setIsVerifying(true);
      setErrorText('');
      const ok = await onUnlockWithPin(candidate);
      if (!ok) {
        setErrorShake(true);
        setErrorText(lang === 'id' ? 'PIN salah. Coba lagi.' : 'Incorrect PIN. Try again.');
        setTimeout(() => {
          setErrorShake(false);
          setPin('');
        }, 480);
      }
      setIsVerifying(false);
    },
    [isVerifying, lang, onUnlockWithPin]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (isVerifying || pin.length >= 6) return;
      const next = pin + digit;
      setPin(next);
      setErrorText('');
      if (next.length === 6) {
        submitPin(next);
      }
    },
    [isVerifying, pin, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (isVerifying) return;
    setPin((prev) => prev.slice(0, -1));
    setErrorText('');
  }, [isVerifying]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showEmergency || showResetModal) return;
      if (/^[0-9]$/.test(e.key)) {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleDigit, showEmergency, showResetModal]);

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    if (!resetAnswer.trim()) {
      setResetError(lang === 'id' ? 'Jawaban pertanyaan wajib diisi.' : 'Answer is required.');
      return;
    }
    if (resetNewPin.length !== 6) {
      setResetError(lang === 'id' ? 'PIN baru harus 6 digit angka.' : 'New PIN must be 6 digits.');
      return;
    }
    setIsResetting(true);
    const ok = await onResetPinWithAnswer(resetAnswer, resetNewPin);
    setIsResetting(false);
    if (!ok) {
      setResetError(
        lang === 'id'
          ? 'Jawaban pertanyaan keamanan tidak cocok.'
          : 'Security answer does not match.'
      );
    } else {
      setShowResetModal(false);
    }
  };

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="fixed inset-0 z-50 h-[100dvh] flex flex-col items-center justify-center overflow-hidden [@media(max-height:560px)]:overflow-y-auto bg-[#F2F6FC] dark:bg-[#070D19] text-slate-900 dark:text-slate-100 px-4 sm:px-5 pt-[calc(var(--safe-top)+clamp(0.75rem,2.4dvh,1.75rem))] pb-[calc(var(--safe-bottom)+clamp(0.75rem,2.4dvh,1.75rem))] transition-colors">

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex w-full max-w-sm flex-col items-center my-auto"
      >
        <div className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-sky-600/12 dark:bg-sky-400/15 border border-sky-500/25 dark:border-sky-400/25 shadow-sm">
          <Lock className="h-5 w-5 sm:h-6 sm:w-6 text-sky-700 dark:text-sky-300" />
        </div>

        <h1 className="mt-3 sm:mt-4 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          BrankasBiru
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 text-center">
          {lang === 'id'
            ? 'Masukkan 6-digit PIN untuk membuka brankas'
            : 'Enter 6-digit PIN to unlock vault'}
        </p>

        {/* PIN Dots */}
        <motion.div
          animate={errorShake ? { x: [-10, 10, -8, 8, -4, 4, 0] } : { x: 0 }}
          transition={{ duration: 0.4 }}
          className="mt-[clamp(1rem,2.6dvh,1.75rem)] flex items-center gap-4"
        >
          {[0, 1, 2, 3, 4, 5].map((idx) => {
            const filled = idx < pin.length;
            return (
              <motion.div
                key={idx}
                animate={{ scale: filled ? 1.15 : 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 25 }}
                className={`h-4 w-4 rounded-full border-2 transition-colors ${
                  errorShake
                    ? 'bg-rose-500 border-rose-500'
                    : filled
                    ? 'bg-sky-600 border-sky-600 dark:bg-sky-400 dark:border-sky-400 shadow-sm shadow-sky-500/40'
                    : 'border-slate-300 dark:border-slate-600 bg-white/70 dark:bg-slate-900/40'
                }`}
              />
            );
          })}
        </motion.div>

        <div className="mt-2.5 min-h-[20px] text-center px-2">
          {errorText ? (
            <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">{errorText}</span>
          ) : isDefaultPin ? (
            <button
              type="button"
              onClick={() => submitPin('123456')}
              className="text-xs font-medium text-sky-700 dark:text-sky-300 hover:text-sky-800 dark:hover:text-sky-200 underline underline-offset-4 transition-colors tabular-nums"
            >
              {lang === 'id'
                ? 'PIN bawaan: 123456 (Ketuk untuk masuk cepat)'
                : 'Default PIN: 123456 (Tap for quick unlock)'}
            </button>
          ) : null}
        </div>

        {/* Native Lockscreen-Sized Numeric Keypad */}
        <div className="mt-[clamp(0.85rem,2.4dvh,1.5rem)] grid grid-cols-3 gap-x-5 gap-y-3.5 sm:gap-6">
          {digits.map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleDigit(num)}
              className="flex h-[clamp(66px,9.2dvh,80px)] w-[clamp(66px,9.2dvh,80px)] flex-col items-center justify-center rounded-full softglass-elevated text-[clamp(1.75rem,4.2dvh,2.2rem)] font-medium text-slate-900 dark:text-white hover:bg-white dark:hover:bg-slate-800/90 active:scale-90 active:bg-sky-500/15 dark:active:bg-slate-700/80 transition-transform duration-75 select-none tabular-nums"
            >
              {num}
            </button>
          ))}

          {/* Bottom left: Cross-Device Biometric / Face ID / Touch ID / Windows Hello */}
          {biometricEnabled ? (
            <button
              type="button"
              disabled={isBioChecking}
              onClick={() => void triggerBiometric()}
              aria-label={
                biometricLabel
                  ? `${lang === 'id' ? 'Buka dengan' : 'Unlock with'} ${biometricLabel}`
                  : lang === 'id'
                  ? 'Buka dengan Biometrik'
                  : 'Biometric Unlock'
              }
              title={
                biometricLabel
                  ? `${lang === 'id' ? 'Buka dengan' : 'Unlock with'} ${biometricLabel}`
                  : lang === 'id'
                  ? 'Buka dengan Biometrik'
                  : 'Biometric Unlock'
              }
              className="flex h-[clamp(66px,9.2dvh,80px)] w-[clamp(66px,9.2dvh,80px)] flex-col items-center justify-center rounded-full bg-sky-600/12 dark:bg-sky-400/20 border border-sky-500/35 dark:border-sky-300/40 text-sky-700 dark:text-sky-200 hover:bg-sky-600/20 dark:hover:bg-sky-400/30 active:scale-90 disabled:opacity-60 transition-transform duration-75"
            >
              {isBioChecking ? (
                <Loader2 className="h-7 w-7 sm:h-8 sm:w-8 animate-spin" />
              ) : effectiveBioKind === 'face' ? (
                <ScanFace className="h-7 w-7 sm:h-8 sm:w-8" />
              ) : effectiveBioKind === 'security-key' ? (
                <KeyRound className="h-6 w-6 sm:h-7 sm:w-7" />
              ) : effectiveBioKind === 'credential' ? (
                <LockKeyhole className="h-6 w-6 sm:h-7 sm:w-7" />
              ) : (
                <Fingerprint className="h-7 w-7 sm:h-8 sm:w-8" />
              )}
            </button>
          ) : (
            <div className="h-[clamp(66px,9.2dvh,80px)] w-[clamp(66px,9.2dvh,80px)]" />
          )}

          {/* 0 */}
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="flex h-[clamp(66px,9.2dvh,80px)] w-[clamp(66px,9.2dvh,80px)] items-center justify-center rounded-full softglass-elevated text-[clamp(1.75rem,4.2dvh,2.2rem)] font-medium text-slate-900 dark:text-white hover:bg-white dark:hover:bg-slate-800/90 active:scale-90 active:bg-sky-500/15 dark:active:bg-slate-700/80 transition-transform duration-75 select-none tabular-nums"
          >
            0
          </button>

          {/* Backspace */}
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Hapus digit"
            className="flex h-[clamp(66px,9.2dvh,80px)] w-[clamp(66px,9.2dvh,80px)] items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-slate-800/60 active:scale-90 transition-transform duration-75"
          >
            <Delete className="h-7 w-7" />
          </button>
        </div>

        {/* Bottom Actions: Reset PIN + Emergency Docs */}
        <div className="mt-[clamp(1rem,2.6dvh,1.75rem)] flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              setResetAnswer('');
              setResetNewPin('');
              setResetError('');
              setShowResetModal(true);
            }}
            className="flex items-center gap-1.5 rounded-2xl softglass hover:bg-white dark:hover:bg-slate-800/80 px-3.5 py-2 min-h-[42px] text-xs font-semibold text-slate-700 dark:text-sky-100 transition-colors"
          >
            <HelpCircle className="h-4 w-4 text-sky-600 dark:text-sky-300 shrink-0" />
            <span>{lang === 'id' ? 'Lupa / Reset PIN' : 'Forgot / Reset PIN'}</span>
          </button>

          {emergencyEnabled && emergencyDocs.length > 0 && (
            <button
              type="button"
              onClick={() => setShowEmergency(true)}
              className="flex items-center gap-1.5 rounded-2xl softglass hover:bg-white dark:hover:bg-slate-800/80 px-3.5 py-2 min-h-[42px] text-xs font-semibold text-slate-700 dark:text-sky-100 transition-colors"
            >
              <ShieldAlert className="h-4 w-4 text-sky-600 dark:text-sky-300 shrink-0" />
              <span>{lang === 'id' ? 'Dokumen Darurat' : 'Emergency Docs'}</span>
            </button>
          )}
        </div>
      </motion.div>

      {/* Reset PIN via Unique Security Question Modal */}
      <AnimatePresence>
        {showResetModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowResetModal(false)}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 dark:bg-slate-950/75 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
          >
            <motion.form
              initial={{ y: 24, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 24, opacity: 0, scale: 0.98 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleResetSubmit}
              className="w-full max-w-md max-h-full rounded-3xl softglass-elevated text-slate-900 dark:text-white shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70 dark:border-slate-700/60">
                <h2 className="text-base font-bold">
                  {lang === 'id' ? 'Verifikasi Reset PIN' : 'Verify PIN Reset'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowResetModal(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-600 dark:text-slate-300"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="rounded-2xl bg-sky-500/10 dark:bg-sky-500/15 border border-sky-500/20 dark:border-sky-400/25 p-3.5">
                  <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                    {lang === 'id' ? 'Pertanyaan Keamanan Unik' : 'Unique Security Question'}
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{securityQuestion}</div>
                  {isDefaultSecurityAnswer && (
                    <div className="mt-1.5 text-[11px] text-sky-700/80 dark:text-sky-200/80">
                      {lang === 'id'
                        ? 'Jawaban bawaan: bandung (dapat diubah di Pengaturan)'
                        : 'Default answer: bandung'}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'id' ? 'Jawaban Anda' : 'Your Answer'}
                  </label>
                  <input
                    type="text"
                    value={resetAnswer}
                    onChange={(e) => setResetAnswer(e.target.value)}
                    placeholder={lang === 'id' ? 'Ketik jawaban...' : 'Enter answer...'}
                    className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {lang === 'id' ? 'PIN Baru (6 Digit Angka)' : 'New 6-Digit PIN'}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={resetNewPin}
                    onChange={(e) => setResetNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6 digit angka"
                    className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                {resetError && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{resetError}</p>
                )}

                <button
                  type="submit"
                  disabled={isResetting}
                  className="w-full min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {isResetting
                    ? lang === 'id'
                      ? 'Memverifikasi...'
                      : 'Verifying...'
                    : lang === 'id'
                    ? 'Reset PIN & Buka Brankas'
                    : 'Reset PIN & Unlock'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Emergency Quick Viewer Modal */}
      <AnimatePresence>
        {showEmergency && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowEmergency(false)}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 dark:bg-slate-950/75 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
          >
            <motion.div
              initial={{ y: 24, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 24, opacity: 0, scale: 0.98 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-full rounded-3xl softglass-elevated text-slate-900 dark:text-white shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200/70 dark:border-slate-700/60">
                <div>
                  <h2 className="text-base font-bold">
                    {lang === 'id' ? 'Dokumen Darurat' : 'Emergency Documents'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'id'
                      ? 'Mode baca cepat tanpa membuka seluruh brankas'
                      : 'Quick read-only mode'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEmergency(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-slate-200/70 dark:hover:bg-slate-800/70 text-slate-600 dark:text-slate-300"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="p-4 space-y-4 overflow-y-auto">
                {emergencyDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="min-w-0 flex-1 text-sm font-semibold leading-snug break-words">{doc.title}</span>
                      <span className="text-xs text-sky-700 dark:text-sky-300 tabular-nums shrink-0 break-all">
                        {doc.docNumber}
                      </span>
                    </div>
                    <img
                      src={doc.page}
                      alt={doc.title}
                      className="w-full max-h-56 rounded-xl object-contain bg-white p-1 border border-slate-200/60 dark:border-transparent"
                    />
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
