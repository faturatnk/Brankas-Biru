import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Delete, Fingerprint, HelpCircle, Lock, ShieldAlert, X } from 'lucide-react';
import { getEmergencyDocsSnapshot } from '../utils/storage';

interface PinLockscreenProps {
  isDefaultPin: boolean;
  biometricEnabled: boolean;
  emergencyEnabled: boolean;
  securityQuestion: string;
  isDefaultSecurityAnswer: boolean;
  lang: 'id' | 'en';
  onUnlockWithPin: (pin: string) => Promise<boolean>;
  onBiometricUnlock: () => Promise<void>;
  onResetPinWithAnswer: (answer: string, newPin: string) => Promise<boolean>;
}

export const PinLockscreen: React.FC<PinLockscreenProps> = ({
  isDefaultPin,
  biometricEnabled,
  emergencyEnabled,
  securityQuestion,
  isDefaultSecurityAnswer,
  lang,
  onUnlockWithPin,
  onBiometricUnlock,
  onResetPinWithAnswer,
}) => {
  const [pin, setPin] = useState('');
  const [errorShake, setErrorShake] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [showEmergency, setShowEmergency] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetAnswer, setResetAnswer] = useState('');
  const [resetNewPin, setResetNewPin] = useState('');
  const [resetError, setResetError] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [emergencyDocs, setEmergencyDocs] = useState<
    { id: string; title: string; docNumber: string; page: string }[]
  >([]);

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
    <div className="fixed inset-0 z-50 h-[100dvh] flex flex-col items-center justify-center overflow-hidden [@media(max-height:520px)]:overflow-y-auto bg-gradient-to-br from-[#071D42] via-[#0B3578] to-[#05122B] text-white px-4 sm:px-5 py-3 sm:py-6 pb-safe">
      {/* Ambient softglass light orbs */}
      <div className="pointer-events-none fixed -top-28 -left-24 h-80 w-80 rounded-full bg-sky-400/25 blur-3xl" />
      <div className="pointer-events-none fixed -bottom-32 -right-20 h-96 w-96 rounded-full bg-blue-500/25 blur-3xl" />

      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex w-full max-w-sm flex-col items-center my-auto"
      >
        <div className="flex h-11 w-11 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-xl border border-white/25 shadow-lg">
          <Lock className="h-5 w-5 sm:h-6 sm:w-6 text-sky-100" />
        </div>

        <h1 className="mt-2.5 sm:mt-4 text-xl sm:text-2xl font-bold tracking-tight text-white">BrankasBiru</h1>
        <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-sky-100/80 text-center">
          {lang === 'id'
            ? 'Masukkan 6-digit PIN untuk membuka brankas'
            : 'Enter 6-digit PIN to unlock vault'}
        </p>

        {/* PIN Dots */}
        <motion.div
          animate={errorShake ? { x: [-10, 10, -8, 8, -4, 4, 0] } : { x: 0 }}
          transition={{ duration: 0.4 }}
          className="mt-4 sm:mt-6 flex items-center gap-3.5 sm:gap-4"
        >
          {[0, 1, 2, 3, 4, 5].map((idx) => {
            const filled = idx < pin.length;
            return (
              <motion.div
                key={idx}
                animate={{
                  scale: filled ? 1.15 : 1,
                  backgroundColor: filled ? '#FFFFFF' : 'rgba(255,255,255,0.18)',
                }}
                transition={{ type: 'spring', stiffness: 420, damping: 25 }}
                className="h-3.5 w-3.5 rounded-full border border-white/40"
              />
            );
          })}
        </motion.div>

        <div className="mt-2 sm:mt-3 min-h-[20px] text-center px-2">
          {errorText ? (
            <span className="text-xs font-medium text-rose-300">{errorText}</span>
          ) : isDefaultPin ? (
            <button
              type="button"
              onClick={() => submitPin('123456')}
              className="text-[11px] sm:text-xs text-sky-200/90 hover:text-white underline underline-offset-4 transition-colors tabular-nums"
            >
              {lang === 'id'
                ? 'PIN bawaan: 123456 (Ketuk untuk masuk cepat)'
                : 'Default PIN: 123456 (Tap for quick unlock)'}
            </button>
          ) : null}
        </div>

        {/* iOS Softglass Numeric Keypad */}
        <div className="mt-3.5 sm:mt-5 grid grid-cols-3 gap-3 sm:gap-5">
          {digits.map((num) => (
            <motion.button
              key={num}
              type="button"
              whileTap={{ scale: 0.9, backgroundColor: 'rgba(255,255,255,0.34)' }}
              onClick={() => handleDigit(num)}
              className="flex h-[56px] w-[56px] sm:h-[70px] sm:w-[70px] flex-col items-center justify-center rounded-full bg-white/14 backdrop-blur-xl border border-white/20 text-xl sm:text-2xl font-semibold text-white shadow-sm hover:bg-white/22 transition-colors select-none tabular-nums"
            >
              {num}
            </motion.button>
          ))}

          {/* Bottom left: Biometric / Touch ID */}
          {biometricEnabled && isDefaultPin ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={onBiometricUnlock}
              title={lang === 'id' ? 'Buka dengan Biometrik' : 'Biometric Unlock'}
              className="flex h-[56px] w-[56px] sm:h-[70px] sm:w-[70px] flex-col items-center justify-center rounded-full bg-sky-400/20 backdrop-blur-xl border border-sky-300/35 text-sky-100 hover:bg-sky-400/30 transition-colors"
            >
              <Fingerprint className="h-6 w-6 sm:h-7 sm:w-7" />
            </motion.button>
          ) : (
            <div className="h-[56px] w-[56px] sm:h-[70px] sm:w-[70px]" />
          )}

          {/* 0 */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.9, backgroundColor: 'rgba(255,255,255,0.34)' }}
            onClick={() => handleDigit('0')}
            className="flex h-[56px] w-[56px] sm:h-[70px] sm:w-[70px] items-center justify-center rounded-full bg-white/14 backdrop-blur-xl border border-white/20 text-xl sm:text-2xl font-semibold text-white shadow-sm hover:bg-white/22 transition-colors select-none tabular-nums"
          >
            0
          </motion.button>

          {/* Backspace */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={handleBackspace}
            aria-label="Hapus digit"
            className="flex h-[56px] w-[56px] sm:h-[70px] sm:w-[70px] items-center justify-center rounded-full text-white/80 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Delete className="h-5 w-5 sm:h-6 sm:w-6" />
          </motion.button>
        </div>

        {/* Bottom Actions: Reset PIN + Emergency Docs */}
        <div className="mt-4 sm:mt-6 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              setResetAnswer('');
              setResetNewPin('');
              setResetError('');
              setShowResetModal(true);
            }}
            className="flex items-center gap-1.5 rounded-2xl bg-white/10 hover:bg-white/18 border border-white/15 px-3 sm:px-3.5 py-2 min-h-[40px] sm:min-h-[42px] text-xs font-semibold text-sky-100 transition-colors"
          >
            <HelpCircle className="h-4 w-4 text-sky-300 shrink-0" />
            <span>{lang === 'id' ? 'Lupa / Reset PIN' : 'Forgot / Reset PIN'}</span>
          </button>

          {emergencyEnabled && emergencyDocs.length > 0 && (
            <button
              type="button"
              onClick={() => setShowEmergency(true)}
              className="flex items-center gap-1.5 rounded-2xl bg-white/12 hover:bg-white/20 border border-white/20 backdrop-blur-md px-3 sm:px-3.5 py-2 min-h-[40px] sm:min-h-[42px] text-xs font-semibold text-sky-100 transition-colors"
            >
              <ShieldAlert className="h-4 w-4 text-sky-300 shrink-0" />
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
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-3 sm:p-4"
          >
            <motion.form
              initial={{ y: 24, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 24, opacity: 0, scale: 0.98 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleResetSubmit}
              className="w-full max-w-md max-h-[calc(100dvh-2rem)] rounded-3xl bg-slate-900/95 border border-white/15 text-white shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
                <h2 className="text-base font-bold">
                  {lang === 'id' ? 'Verifikasi Reset PIN' : 'Verify PIN Reset'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowResetModal(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto">
                <div className="rounded-2xl bg-sky-500/15 border border-sky-400/25 p-3.5">
                  <div className="text-[11px] font-semibold text-sky-300">
                    {lang === 'id' ? 'Pertanyaan Keamanan Unik' : 'Unique Security Question'}
                  </div>
                  <div className="mt-1 text-sm font-bold text-white">{securityQuestion}</div>
                  {isDefaultSecurityAnswer && (
                    <div className="mt-1.5 text-[11px] text-sky-200/80">
                      {lang === 'id'
                        ? 'Jawaban bawaan: bandung (dapat diubah di Pengaturan)'
                        : 'Default answer: bandung'}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {lang === 'id' ? 'Jawaban Anda' : 'Your Answer'}
                  </label>
                  <input
                    type="text"
                    value={resetAnswer}
                    onChange={(e) => setResetAnswer(e.target.value)}
                    placeholder={lang === 'id' ? 'Ketik jawaban...' : 'Enter answer...'}
                    className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/10 border border-white/20 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {lang === 'id' ? 'PIN Baru (6 Digit Angka)' : 'New 6-Digit PIN'}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={resetNewPin}
                    onChange={(e) => setResetNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="6 digit angka"
                    className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/10 border border-white/20 text-sm text-white placeholder:text-slate-400 tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-400"
                  />
                </div>

                {resetError && <p className="text-xs font-medium text-rose-300">{resetError}</p>}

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
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-3 sm:p-4"
          >
            <motion.div
              initial={{ y: 24, opacity: 0, scale: 0.98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 24, opacity: 0, scale: 0.98 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[calc(100dvh-2rem)] rounded-3xl bg-slate-900/95 border border-white/15 text-white shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
                <div>
                  <h2 className="text-base font-bold">
                    {lang === 'id' ? 'Dokumen Darurat' : 'Emergency Documents'}
                  </h2>
                  <p className="text-xs text-slate-300">
                    {lang === 'id'
                      ? 'Mode baca cepat tanpa membuka seluruh brankas'
                      : 'Quick read-only mode'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEmergency(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="p-4 space-y-4 overflow-y-auto">
                {emergencyDocs.map((doc) => (
                  <div key={doc.id} className="rounded-2xl bg-white/5 border border-white/10 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="min-w-0 flex-1 text-sm font-semibold leading-snug break-words">{doc.title}</span>
                      <span className="text-xs text-sky-300 tabular-nums shrink-0 break-all">
                        {doc.docNumber}
                      </span>
                    </div>
                    <img
                      src={doc.page}
                      alt={doc.title}
                      className="w-full max-h-56 rounded-xl object-contain bg-white p-1"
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
