import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  BellRing,
  Check,
  Delete,
  FileCheck2,
  FileStack,
  Fingerprint,
  FolderLock,
  IdCard,
  KeyRound,
  Lock,
  LockKeyhole,
  ScanFace,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  BiometricAvailability,
  checkBiometricAvailability,
  resolveBiometricKind,
} from '../utils/biometric';
import { MascotSVG } from './MascotSVG';

export interface OnboardingResult {
  nickname: string;
  fullName: string;
  customPin: string | null;
  enableBiometric?: boolean;
}

interface OnboardingFlowProps {
  lang?: 'id' | 'en';
  initialNickname?: string;
  initialFullName?: string;
  tourOnly?: boolean;
  onCloseTour?: () => void;
  onComplete: (result: OnboardingResult) => Promise<void>;
}

type OnboardingPhase = 'welcome' | 'pin' | 'name';
type PinStage = 'create' | 'confirm';

interface FeatureRow {
  icon: React.FC<{ className?: string }>;
  title: string;
  desc: string;
}

interface WelcomeSlide {
  id: string;
  title: string;
  subtitle: string;
  features: FeatureRow[];
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  lang = 'id',
  initialNickname = '',
  initialFullName = '',
  tourOnly = false,
  onCloseTour,
  onComplete,
}) => {
  const [phase, setPhase] = useState<OnboardingPhase>('welcome');
  const [slideIdx, setSlideIdx] = useState(0);

  // PIN creation state
  const [pinStage, setPinStage] = useState<PinStage>('create');
  const [firstPin, setFirstPin] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinShake, setPinShake] = useState(false);
  const [selectedPin, setSelectedPin] = useState<string | null>(null);

  // Name entry state
  const [nickname, setNickname] = useState(
    initialNickname && initialNickname !== 'Fatur' ? initialNickname : ''
  );
  const [fullName, setFullName] = useState(
    initialFullName && initialFullName !== 'Fatur Rizky Pratama' ? initialFullName : ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [bioInfo, setBioInfo] = useState<BiometricAvailability | null>(null);
  const [enableBiometric, setEnableBiometric] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (phase !== 'name' || !selectedPin) return;
    let active = true;
    checkBiometricAvailability()
      .then((info) => {
        if (active) setBioInfo(info);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [phase, selectedPin]);

  const slides: WelcomeSlide[] = useMemo(
    () =>
      lang === 'id'
      ? [
          {
            id: 'vault',
            title: 'Semua Dokumen Penting di Satu Tempat',
            subtitle: 'Simpan dan temukan berkas pribadi maupun keluarga dalam hitungan detik.',
            features: [
              {
                icon: Users,
                title: 'Rapi Per Anggota Keluarga',
                desc: 'Kelompokkan e-KTP, KK, Akta, SIM, dan Ijazah tanpa bercampur.',
              },
              {
                icon: ShieldCheck,
                title: 'Enkripsi AES-256 Lokal',
                desc: 'Setiap halaman dikunci langsung di perangkat dengan kunci unik Anda.',
              },
              {
                icon: WifiOff,
                title: '100% Offline Tanpa Server',
                desc: 'Tidak butuh akun cloud — berkas Anda tidak pernah keluar dari HP ini.',
              },
            ],
          },
          {
            id: 'scan',
            title: 'Pindai Cerdas & Baca e-KTP Otomatis',
            subtitle: 'Jadikan kamera ponsel pemindai dokumen cepat sekaligus pengisi data.',
            features: [
              {
                icon: ScanLine,
                title: 'Auto-Capture & Rapikan Tepi',
                desc: 'Deteksi tepi kertas atau kartu otomatis dengan hasil tajam siap cetak.',
              },
              {
                icon: Sparkles,
                title: 'Ekstrak Data KTP (OCR Offline)',
                desc: 'NIK, nama, dan alamat terbaca otomatis ke profil tanpa koneksi internet.',
              },
              {
                icon: ShieldAlert,
                title: 'Akses Mode Darurat',
                desc: 'Tampilkan kartu darurat pilihan dari layar kunci saat keadaan mendesak.',
              },
            ],
          },
          {
            id: 'tools',
            title: 'Studio PDF, Paket Berkas & Pengingat',
            subtitle: 'Urus lamaran kerja, CPNS, hingga masa berlaku dokumen dalam satu brankas.',
            features: [
              {
                icon: FileStack,
                title: 'Studio PDF Serbaguna',
                desc: 'Gabung, pisah, kompres ukuran berkas, dan bubuhkan tanda tangan digital.',
              },
              {
                icon: Archive,
                title: 'Paket Berkas 1-Tap',
                desc: 'Pantau kelengkapan syarat CPNS, kerja, atau KPR dan ekspor sekaligus.',
              },
              {
                icon: BellRing,
                title: 'Radar Masa Berlaku & Backup',
                desc: 'Pengingat sebelum SIM atau Paspor habis, plus cadangan terenkripsi .brankas.',
              },
            ],
          },
        ]
      : [
          {
            id: 'vault',
            title: 'All Your Documents in One Safe Place',
            subtitle: 'Organize and access personal or family records in seconds.',
            features: [
              {
                icon: Users,
                title: 'Sorted by Family Member',
                desc: 'Keep IDs, family cards, licenses, and diplomas neatly separated.',
              },
              {
                icon: ShieldCheck,
                title: 'Local AES-256 Encryption',
                desc: 'Every page is encrypted directly on your device with your key.',
              },
              {
                icon: WifiOff,
                title: '100% Offline, Zero Cloud',
                desc: 'No servers or accounts required — documents never leave your phone.',
              },
            ],
          },
          {
            id: 'scan',
            title: 'Smart Scanner & Offline ID Reader',
            subtitle: 'Turn your camera into a fast edge-detecting scanner and auto-filler.',
            features: [
              {
                icon: ScanLine,
                title: 'Auto-Capture & Edge Crop',
                desc: 'Automatically frames documents and cards with crisp print-ready contrast.',
              },
              {
                icon: Sparkles,
                title: 'Offline e-KTP Text Reader',
                desc: 'Reads ID number, name, and address locally without internet.',
              },
              {
                icon: ShieldAlert,
                title: 'Lockscreen Emergency Card',
                desc: 'Keep critical emergency IDs reachable even when the vault is locked.',
              },
            ],
          },
          {
            id: 'tools',
            title: 'PDF Studio, Bundles & Expiry Radar',
            subtitle: 'Prepare job applications, merges, and renewal alerts effortlessly.',
            features: [
              {
                icon: FileStack,
                title: 'Built-in PDF Studio',
                desc: 'Merge, split, compress PDFs, and add your saved digital signature.',
              },
              {
                icon: Archive,
                title: '1-Tap Document Bundles',
                desc: 'Track checklists for applications or loans and export together.',
              },
              {
                icon: BellRing,
                title: 'Expiry Alerts & Backups',
                desc: 'Get notified before IDs expire plus encrypted .brankas backups.',
              },
            ],
          },
        ],
    [lang]
  );

  const goToSlide = (targetIdx: number) => {
    if (targetIdx < 0 || targetIdx >= slides.length) return;
    setSlideIdx(targetIdx);
  };

  const handleNextSlide = () => {
    if (slideIdx < slides.length - 1) {
      goToSlide(slideIdx + 1);
    } else if (tourOnly && onCloseTour) {
      onCloseTour();
    } else {
      setPhase('pin');
    }
  };

  const handleSkipWelcome = () => {
    if (tourOnly && onCloseTour) {
      onCloseTour();
      return;
    }
    setPhase('pin');
  };

  const triggerPinShake = useCallback((msg: string) => {
    setPinError(msg);
    setPinShake(true);
    setTimeout(() => {
      setPinShake(false);
      setPinInput('');
    }, 460);
  }, []);

  const handlePinDigit = useCallback(
    (digit: string) => {
      if (pinShake || pinInput.length >= 6) return;
      const next = pinInput + digit;
      setPinInput(next);
      setPinError('');

      if (next.length === 6) {
        if (pinStage === 'create') {
          setTimeout(() => {
            setFirstPin(next);
            setPinInput('');
            setPinStage('confirm');
          }, 180);
        } else {
          if (next === firstPin) {
            setTimeout(() => {
              setSelectedPin(next);
              setPhase('name');
            }, 180);
          } else {
            triggerPinShake(
              lang === 'id'
                ? 'PIN konfirmasi tidak sama. Coba ketik ulang.'
                : 'Confirmation PIN did not match. Try again.'
            );
          }
        }
      }
    },
    [firstPin, lang, pinInput, pinShake, pinStage, triggerPinShake]
  );

  const handlePinBackspace = useCallback(() => {
    if (pinShake) return;
    setPinInput((prev) => prev.slice(0, -1));
    setPinError('');
  }, [pinShake]);

  const handleSkipPin = () => {
    setSelectedPin(null);
    setPinStage('create');
    setFirstPin('');
    setPinInput('');
    setPinError('');
    setPhase('name');
  };

  const handlePinBack = () => {
    if (pinStage === 'confirm') {
      setPinStage('create');
      setFirstPin('');
      setPinInput('');
      setPinError('');
    } else {
      setPhase('welcome');
    }
  };

  useEffect(() => {
    if (phase !== 'pin') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) {
        handlePinDigit(e.key);
      } else if (e.key === 'Backspace') {
        handlePinBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePinBackspace, handlePinDigit, phase]);

  const handleFinishOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNick = nickname.trim();
    if (!cleanNick || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError('');
    try {
      await onComplete({
        nickname: cleanNick,
        fullName: fullName.trim(),
        customPin: selectedPin,
        enableBiometric: Boolean(selectedPin && bioInfo?.available && enableBiometric),
      });
    } catch {
      setSubmitError(
        lang === 'id'
          ? 'Terjadi kendala saat menyiapkan brankas. Coba lagi.'
          : 'Could not finalize vault setup. Please try again.'
      );
      setIsSubmitting(false);
    }
  };

  const keypadDigits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="fixed inset-0 z-50 h-[100dvh] overflow-hidden [@media(max-height:560px)]:overflow-y-auto bg-[#F2F6FC] dark:bg-[#070D19] text-slate-900 dark:text-slate-100">
      <div className="relative z-10 h-full min-h-0 [@media(max-height:560px)]:h-auto [@media(max-height:560px)]:min-h-[100dvh] max-w-lg mx-auto px-4 sm:px-6 pt-[calc(var(--safe-top)+clamp(0.65rem,1.6dvh,1.25rem))] pb-[calc(var(--safe-bottom)+clamp(0.75rem,1.8dvh,1.35rem))] flex flex-col">
        {/* PHASE 1: WELCOME FEATURE CAROUSEL */}
        {phase === 'welcome' && (
          <div className="animate-ob-in flex-1 min-h-0 flex flex-col justify-between gap-[clamp(0.5rem,1.5dvh,1.1rem)]">
            {/* Top Header */}
            <div className="flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/icon.svg"
                  alt="BrankasBiru"
                  className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl shadow-sm shrink-0"
                />
                <span className="text-[15px] sm:text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  BrankasBiru
                </span>
              </div>
              <button
                type="button"
                onClick={handleSkipWelcome}
                className="min-h-[42px] px-3 -mr-2 rounded-xl text-sm font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 active:scale-95 transition-transform duration-75 shrink-0"
              >
                {lang === 'id' ? 'Lewati' : 'Skip'}
              </button>
            </div>

            {/* Swipeable Slide Content (GPU-composited single flex track, zero unmount lag) */}
            <div
              className="flex-1 min-h-0 flex flex-col justify-center overflow-hidden touch-pan-y"
              onTouchStart={(e) => {
                const t = e.touches[0];
                if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
              }}
              onTouchEnd={(e) => {
                const start = touchStartRef.current;
                touchStartRef.current = null;
                const t = e.changedTouches[0];
                if (!start || !t) return;
                const dx = t.clientX - start.x;
                const dy = t.clientY - start.y;
                if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
                if (dx < 0 && slideIdx < slides.length - 1) goToSlide(slideIdx + 1);
                if (dx > 0 && slideIdx > 0) goToSlide(slideIdx - 1);
              }}
            >
              <div
                className="flex w-full transition-transform duration-200 ease-out will-change-transform"
                style={{ transform: `translate3d(-${slideIdx * 100}%, 0, 0)` }}
              >
                {slides.map((slide, idx) => (
                  <div
                    key={slide.id}
                    className="w-full shrink-0 space-y-[clamp(0.65rem,1.8dvh,1.25rem)] px-0.5"
                  >
                    {/* Visual Hero Stage */}
                    <div className="relative rounded-3xl bg-white dark:bg-[#111E35] border border-slate-200/90 dark:border-slate-700/60 shadow-sm p-[clamp(0.75rem,2dvh,1.25rem)] overflow-hidden">
                      {idx === 0 && (
                        <div className="relative flex flex-col items-center gap-[clamp(0.5rem,1.4dvh,0.875rem)]">
                          <div className="relative flex items-center justify-center w-full max-w-[330px] h-[clamp(118px,19dvh,164px)]">
                            <div className="h-[clamp(96px,14.5dvh,128px)] w-[clamp(96px,14.5dvh,128px)] rounded-full bg-gradient-to-br from-sky-500/20 to-blue-600/10 border border-sky-400/25 flex items-center justify-center">
                              <MascotSVG mood="wave" className="w-[78%] h-[78%]" />
                            </div>

                            <div className="absolute left-0 top-1 rounded-2xl bg-white/95 dark:bg-slate-800/95 border border-slate-200/90 dark:border-slate-700 px-2.5 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 shadow-sm">
                              <span className="h-2.5 w-2.5 rounded-full bg-sky-600 shrink-0" />
                              <span className="text-xs sm:text-[13px] font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                                e-KTP
                              </span>
                            </div>

                            <div className="absolute right-0 top-[34%] rounded-2xl bg-white/95 dark:bg-slate-800/95 border border-slate-200/90 dark:border-slate-700 px-2.5 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 shadow-sm">
                              <span className="h-2.5 w-2.5 rounded-full bg-blue-600 shrink-0" />
                              <span className="text-xs sm:text-[13px] font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                                Kartu Keluarga
                              </span>
                            </div>

                            <div className="absolute left-1 bottom-0.5 rounded-2xl bg-white/95 dark:bg-slate-800/95 border border-slate-200/90 dark:border-slate-700 px-2.5 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 sm:gap-2 shadow-sm">
                              <span className="h-2.5 w-2.5 rounded-full bg-indigo-500 shrink-0" />
                              <span className="text-xs sm:text-[13px] font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                                Ijazah & SIM
                              </span>
                            </div>
                          </div>

                          <div className="rounded-2xl bg-sky-600/10 dark:bg-sky-400/12 border border-sky-500/20 px-3.5 py-1.5 sm:py-2 text-center w-full max-w-[330px]">
                            <p className="text-xs sm:text-[13px] font-semibold text-sky-900 dark:text-sky-100 leading-snug">
                              {lang === 'id'
                                ? '“Halo! Aku Branky, penjaga brankas pribadimu.”'
                                : '“Hi! I’m Branky, guardian of your private vault.”'}
                            </p>
                          </div>
                        </div>
                      )}

                      {idx === 1 && (
                        <div className="relative flex flex-col items-center gap-[clamp(0.5rem,1.4dvh,0.875rem)]">
                          <div className="relative w-full max-w-[320px] h-[clamp(118px,19dvh,164px)] rounded-2xl blue-hero-glass px-4 py-3 sm:p-4 text-white overflow-hidden flex flex-col justify-between">
                            {slideIdx === 1 && (
                              <div className="animate-scan-beam pointer-events-none absolute top-0 left-3 right-3 h-0.5 bg-gradient-to-r from-transparent via-cyan-300 to-transparent" />
                            )}
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="text-[10px] sm:text-[11px] uppercase tracking-wider text-sky-200 font-semibold leading-none">
                                  Republik Indonesia
                                </div>
                                <div className="text-xs sm:text-sm font-bold tracking-tight mt-1">
                                  KARTU TANDA PENDUDUK
                                </div>
                              </div>
                              <IdCard className="w-5 h-5 sm:w-6 sm:h-6 text-sky-200 shrink-0" />
                            </div>
                            <div className="flex items-end justify-between gap-3">
                              <div className="space-y-1.5 flex-1 min-w-0">
                                <div className="text-xs sm:text-[13px] font-bold tracking-wider text-cyan-200 tabular-nums">
                                  3273 0114 0599 ••••
                                </div>
                                <div className="h-2 w-3/4 rounded bg-white/30" />
                                <div className="h-2 w-1/2 rounded bg-white/20" />
                              </div>
                              <div className="h-11 w-9 sm:h-14 sm:w-11 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                                <MascotSVG mood="happy" className="w-8 h-8 sm:w-9 sm:h-9" />
                              </div>
                            </div>
                          </div>

                          <div className="rounded-2xl bg-sky-600/10 dark:bg-sky-400/12 border border-sky-500/20 px-3.5 py-1.5 sm:py-2 text-center w-full max-w-[330px]">
                            <p className="text-xs sm:text-[13px] font-semibold text-sky-900 dark:text-sky-100 leading-snug">
                              {lang === 'id'
                                ? '“Foto KTP langsung rapi & terbaca otomatis!”'
                                : '“Scan IDs sharply & extract fields offline!”'}
                            </p>
                          </div>
                        </div>
                      )}

                      {idx === 2 && (
                        <div className="relative flex flex-col items-center gap-[clamp(0.5rem,1.4dvh,0.875rem)]">
                          <div className="w-full max-w-[330px] min-h-[clamp(118px,19dvh,164px)] flex flex-col justify-center gap-2">
                            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 px-3.5 py-2 sm:py-2.5 flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                                  <FileCheck2 className="w-4 h-4 sm:w-5 sm:h-5" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white leading-tight">
                                    {lang === 'id' ? 'Paket Lamaran / CPNS' : 'Application Bundle'}
                                  </div>
                                  <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                                    {lang === 'id' ? '4 dari 4 berkas lengkap' : '4 of 4 files ready'}
                                  </div>
                                </div>
                              </div>
                              <Check className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2 flex items-center gap-2">
                                <div className="h-7 w-7 sm:h-8 sm:w-8 rounded-xl bg-blue-600/15 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                                  <FolderLock className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                                    PDF Studio
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                                    {lang === 'id' ? 'Gabung & TTD' : 'Merge & Sign'}
                                  </div>
                                </div>
                              </div>

                              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2 flex items-center gap-2">
                                <div className="h-7 w-7 sm:h-8 sm:w-8 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                                  <BellRing className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                                    {lang === 'id' ? 'Pengingat' : 'Reminders'}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight tabular-nums mt-0.5">
                                    {lang === 'id' ? 'SIM · 30 hari' : 'License · 30d'}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="rounded-2xl bg-sky-600/10 dark:bg-sky-400/12 border border-sky-500/20 px-3.5 py-1.5 sm:py-2 text-center w-full max-w-[330px]">
                            <p className="text-xs sm:text-[13px] font-semibold text-sky-900 dark:text-sky-100 leading-snug">
                              {lang === 'id'
                                ? '“Ekspor PDF siap kirim kapan pun dibutuhkan.”'
                                : '“Export ready-to-send PDF bundles anytime.”'}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Title & Subtitle */}
                    <div className="text-center space-y-1 px-1">
                      <h1 className="text-[clamp(1.25rem,2.9dvh,1.625rem)] font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                        {slide.title}
                      </h1>
                      <p className="text-[clamp(0.8125rem,1.75dvh,0.9375rem)] text-slate-600 dark:text-slate-300 leading-snug">
                        {slide.subtitle}
                      </p>
                    </div>

                    {/* 3 Core Features per slide */}
                    <div className="bg-white/95 dark:bg-[#0F1A2E] border border-slate-200/85 dark:border-slate-700/60 shadow-sm rounded-3xl divide-y divide-slate-200/70 dark:divide-slate-700/50 overflow-hidden">
                      {slide.features.map((feat) => {
                        const Icon = feat.icon;
                        return (
                          <div
                            key={feat.title}
                            className="px-3.5 sm:px-4 py-[clamp(0.55rem,1.45dvh,0.95rem)] flex items-start gap-3"
                          >
                            <div className="h-[clamp(2.25rem,4.8dvh,2.625rem)] w-[clamp(2.25rem,4.8dvh,2.625rem)] rounded-2xl bg-sky-500/12 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0 mt-0.5">
                              <Icon className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-[clamp(0.8125rem,1.85dvh,0.9375rem)] font-bold text-slate-900 dark:text-white leading-snug">
                                {feat.title}
                              </div>
                              <p className="text-[clamp(0.75rem,1.6dvh,0.8125rem)] text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                                {feat.desc}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom Controls: Dots & Primary CTA */}
            <div className="space-y-[clamp(0.45rem,1.2dvh,0.75rem)] shrink-0">
              <div className="flex items-center justify-center gap-2">
                {slides.map((s, idx) => {
                  const active = idx === slideIdx;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => goToSlide(idx)}
                      aria-label={`Slide ${idx + 1}`}
                      className="min-h-[24px] px-1 flex items-center justify-center"
                    >
                      <span
                        className={`h-2 rounded-full transition-all duration-200 ${
                          active
                            ? 'w-7 bg-sky-600 dark:bg-sky-400'
                            : 'w-2 bg-slate-300 dark:bg-slate-700'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleNextSlide}
                className="w-full min-h-[clamp(46px,6.2dvh,54px)] rounded-2xl bg-gradient-to-r from-[#0A58CA] to-sky-600 hover:brightness-105 active:scale-[0.98] text-white text-[15px] font-bold shadow-md shadow-sky-600/20 transition-transform duration-75"
              >
                {slideIdx < slides.length - 1
                  ? lang === 'id'
                    ? 'Lanjut'
                    : 'Next'
                  : tourOnly
                  ? lang === 'id'
                    ? 'Selesai'
                    : 'Done'
                  : lang === 'id'
                  ? 'Atur Keamanan PIN'
                  : 'Set Security PIN'}
              </button>
            </div>
          </div>
        )}

        {/* PHASE 2: CREATE PIN (WITH EYE-COVERING MASCOT) */}
        {phase === 'pin' && (
          <div className="animate-ob-in flex-1 min-h-0 flex flex-col justify-between gap-[clamp(0.5rem,1.4dvh,1rem)]">
            {/* Top Bar */}
            <div className="flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={handlePinBack}
                aria-label={lang === 'id' ? 'Kembali' : 'Back'}
                className="min-h-[42px] min-w-[42px] -ml-2 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-slate-800/70 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {lang === 'id' ? 'Langkah 1 dari 2' : 'Step 1 of 2'}
              </span>
            </div>

            {/* Mascot Shy + Speech Bubble */}
            <div className="flex items-center gap-3 px-0.5 shrink-0">
              <div className="shrink-0">
                <MascotSVG mood="shy" className="w-14 h-14 sm:w-[72px] sm:h-[72px]" />
              </div>
              <div className="softglass-elevated rounded-2xl rounded-tl-md px-3.5 py-2.5 flex-1 min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                  {pinStage === 'create'
                    ? lang === 'id'
                      ? 'Tenang, mataku tertutup. Tidak mengintip!'
                      : "Don't worry, my eyes are covered. No peeking!"
                    : lang === 'id'
                    ? 'Ketik sekali lagi supaya PIN-mu benar-benar pas!'
                    : 'Enter it once more to make sure it matches!'}
                </p>
              </div>
            </div>

              {/* Heading + Dots */}
              <div className="text-center space-y-[clamp(0.4rem,1.2dvh,0.75rem)] my-auto">
                <div className="space-y-1">
                  <h1 className="text-[clamp(1.25rem,3dvh,1.5rem)] font-bold tracking-tight text-slate-900 dark:text-white">
                    {pinStage === 'create'
                      ? lang === 'id'
                        ? 'Buat PIN Brankas'
                        : 'Create a PIN'
                      : lang === 'id'
                      ? 'Konfirmasi PIN'
                      : 'Confirm Your PIN'}
                  </h1>
                  <p className="text-[13px] sm:text-sm text-slate-600 dark:text-slate-300 leading-snug px-2">
                    {pinStage === 'create'
                      ? lang === 'id'
                        ? '6 digit angka untuk membuka BrankasBiru. Hindari tanggal lahir.'
                        : '6 digits to open BrankasBiru. Avoid your birth date.'
                      : lang === 'id'
                      ? 'Masukkan ulang 6 digit PIN baru yang barusan dibuat.'
                      : 'Re-enter the 6-digit PIN you just created.'}
                  </p>
                </div>

                {/* 6 PIN Dots */}
                <div
                  className={`flex items-center justify-center gap-4 py-1 ${
                    pinShake ? 'animate-pin-shake' : ''
                  }`}
                >
                  {Array.from({ length: 6 }).map((_, idx) => {
                    const filled = idx < pinInput.length;
                    return (
                      <div
                        key={idx}
                        className={`h-4 w-4 rounded-full border-2 transition-transform duration-150 ${
                          filled ? 'scale-110' : 'scale-100'
                        } ${
                          pinShake
                            ? 'bg-rose-500 border-rose-500'
                            : filled
                            ? 'bg-sky-600 border-sky-600 dark:bg-sky-400 dark:border-sky-400 shadow-sm shadow-sky-500/40'
                            : 'border-slate-300 dark:border-slate-600 bg-white/60 dark:bg-slate-900/40'
                        }`}
                      />
                    );
                  })}
                </div>

                <p
                  className={`text-xs font-medium min-h-[16px] leading-snug px-2 ${
                    pinError
                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {pinError ||
                    (lang === 'id'
                      ? 'PIN dipakai untuk mengenkripsi semua berkas Anda di perangkat.'
                      : 'Your PIN encrypts all documents locally on this device.')}
                </p>
              </div>

              {/* Lockscreen-sized Numeric Keypad */}
              <div className="space-y-2.5 shrink-0">
                <div className="grid grid-cols-3 gap-x-4 gap-y-3 sm:gap-5 max-w-[272px] sm:max-w-[300px] mx-auto">
                  {keypadDigits.map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => handlePinDigit(digit)}
                      className="h-[clamp(60px,8.5dvh,76px)] w-[clamp(60px,8.5dvh,76px)] mx-auto rounded-full softglass-elevated flex items-center justify-center text-[clamp(1.75rem,4.1dvh,2.2rem)] font-medium text-slate-900 dark:text-white tabular-nums hover:bg-white dark:hover:bg-slate-800/90 active:scale-90 transition-transform duration-75 select-none"
                    >
                      {digit}
                    </button>
                  ))}

                  {/* Bottom-left reset shortcut when confirming */}
                  <div className="flex items-center justify-center">
                    {pinStage === 'confirm' && (
                      <button
                        type="button"
                        onClick={handlePinBack}
                        className="min-h-[44px] px-2 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:underline"
                      >
                        {lang === 'id' ? 'Ulangi' : 'Reset'}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePinDigit('0')}
                    className="h-[clamp(60px,8.5dvh,76px)] w-[clamp(60px,8.5dvh,76px)] mx-auto rounded-full softglass-elevated flex items-center justify-center text-[clamp(1.75rem,4.1dvh,2.2rem)] font-medium text-slate-900 dark:text-white tabular-nums hover:bg-white dark:hover:bg-slate-800/90 active:scale-90 transition-transform duration-75 select-none"
                  >
                    0
                  </button>

                  <button
                    type="button"
                    onClick={handlePinBackspace}
                    aria-label="Hapus digit"
                    className="h-[clamp(60px,8.5dvh,76px)] w-[clamp(60px,8.5dvh,76px)] mx-auto rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-slate-800/60 active:scale-90 transition-transform duration-75 select-none"
                  >
                    <Delete className="w-7 h-7" />
                  </button>
                </div>

                {/* Skip PIN option */}
                <div className="text-center">
                  <button
                    type="button"
                    onClick={handleSkipPin}
                    className="min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 active:scale-95 transition-transform duration-75"
                  >
                    {lang === 'id' ? 'Lewati sementara' : 'Skip for now'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PHASE 3: ENTER NAME ("YUK KENALAN DULU") */}
          {phase === 'name' && (
            <form
              onSubmit={handleFinishOnboarding}
              className="animate-ob-in flex-1 min-h-0 flex flex-col justify-between gap-3"
            >
              <div className="flex-1 min-h-0 overflow-y-auto space-y-[clamp(0.65rem,1.6dvh,1rem)] pr-0.5">
                {/* Top Bar */}
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setPinStage('create');
                      setFirstPin('');
                      setPinInput('');
                      setPinError('');
                      setPhase('pin');
                    }}
                    aria-label={lang === 'id' ? 'Kembali' : 'Back'}
                    className="min-h-[44px] min-w-[44px] -ml-2 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-slate-800/70 transition-colors"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {lang === 'id' ? 'Langkah 2 dari 2' : 'Step 2 of 2'}
                  </span>
                </div>

                {/* Mascot Wave + Speech Bubble */}
                <div className="flex items-center gap-3 px-0.5">
                  <div className="shrink-0">
                    <MascotSVG mood="wave" className="w-16 h-16 sm:w-20 sm:h-20" />
                  </div>
                  <div className="softglass-elevated rounded-2xl rounded-tl-md px-4 py-3 flex-1 min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                      {lang === 'id'
                        ? 'Halo! Aku Branky! Aku harus panggil kamu siapa?'
                        : "I'm Branky! What should I call you?"}
                    </p>
                  </div>
                </div>

                {/* Heading */}
                <div className="space-y-1.5">
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {lang === 'id' ? 'Yuk kenalan dulu' : "Let's get acquainted"}
                  </h1>
                  <p className="text-[13px] sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {lang === 'id'
                      ? 'Nama panggilan dipakai untuk menyapa kamu di Beranda. Semua data tetap tersimpan di HP ini.'
                      : 'Your nickname is used to greet you on Home. Everything stays privately on this phone.'}
                  </p>
                </div>

                {/* Inputs Card */}
                <div className="softglass rounded-3xl p-4 sm:p-5 space-y-4">
                  <div>
                    <label
                      htmlFor="onboarding-nickname"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
                    >
                      {lang === 'id' ? 'Nama panggilan' : 'Nickname'}
                    </label>
                    <input
                      id="onboarding-nickname"
                      type="text"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder={lang === 'id' ? 'Contoh: Fatur' : 'e.g. Rina'}
                      autoComplete="given-name"
                      maxLength={40}
                      className="w-full min-h-[48px] rounded-2xl bg-white/90 dark:bg-slate-900/75 border-2 border-sky-500/60 focus:border-sky-600 dark:focus:border-sky-400 px-4 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboarding-fullname"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
                    >
                      {lang === 'id' ? 'Nama lengkap (opsional)' : 'Full name (optional)'}
                    </label>
                    <input
                      id="onboarding-fullname"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={lang === 'id' ? 'Contoh: Fatur Rizky Pratama' : 'Your full legal name'}
                      autoComplete="name"
                      maxLength={80}
                      className="w-full min-h-[48px] rounded-2xl bg-white/75 dark:bg-slate-900/55 border border-slate-200/90 dark:border-slate-700/80 focus:border-sky-600 dark:focus:border-sky-400 px-4 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 outline-none transition-colors"
                    />
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-snug">
                      {lang === 'id'
                        ? 'Dipakai untuk isi surat atau berkas otomatis nanti. Bisa diubah kapan saja di Pengaturan.'
                        : 'Used to pre-fill forms later. You can change it anytime in Settings.'}
                    </p>
                  </div>
                </div>

                {/* Optional Biometric Quick-Unlock Card */}
                {selectedPin && bioInfo?.available && (
                  <div className="softglass rounded-3xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                        {(() => {
                          const k = resolveBiometricKind(
                            bioInfo.kind,
                            bioInfo.labelId,
                            bioInfo.method
                          );
                          if (k === 'face') return <ScanFace className="w-5 h-5" />;
                          if (k === 'security-key') return <KeyRound className="w-5 h-5" />;
                          if (k === 'credential') return <LockKeyhole className="w-5 h-5" />;
                          return <Fingerprint className="w-5 h-5" />;
                        })()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                          {lang === 'id'
                            ? `Aktifkan ${bioInfo.labelId}`
                            : `Enable ${bioInfo.labelEn}`}
                        </div>
                        <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 leading-snug">
                          {lang === 'id'
                            ? 'Buka brankas lebih cepat tanpa ketik PIN'
                            : 'Unlock your vault faster without typing PIN'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEnableBiometric((v) => !v)}
                      aria-pressed={enableBiometric}
                      className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${
                        enableBiometric ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <div
                        className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          enableBiometric ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                )}

                {/* Security Summary Note */}
                <div className="flex items-start gap-2 px-1 text-xs text-slate-600 dark:text-slate-300 leading-snug">
                  <Lock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                  <span>
                    {selectedPin
                      ? lang === 'id'
                        ? 'Kunci PIN 6 digit siap diaktifkan untuk melindungi brankas.'
                        : '6-digit PIN protection will be enabled for your vault.'
                      : lang === 'id'
                      ? 'PIN dilewati sementara — Anda dapat mengaktifkannya kapan saja di Pengaturan.'
                      : 'PIN skipped for now — you can enable it anytime in Settings.'}
                  </span>
                </div>

                {submitError && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 px-1">
                    {submitError}
                  </p>
                )}
              </div>

              {/* Submit Button */}
              <div className="shrink-0">
                <button
                  type="submit"
                  disabled={!nickname.trim() || isSubmitting}
                  className="w-full min-h-[48px] sm:min-h-[52px] rounded-2xl bg-gradient-to-r from-[#0A58CA] to-sky-600 hover:brightness-105 active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100 text-white text-sm font-bold shadow-lg shadow-sky-600/25 flex items-center justify-center gap-2 transition-all"
                >
                  {isSubmitting ? (
                    <>
                      <span className="h-4 w-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      <span>{lang === 'id' ? 'Menyiapkan Brankas...' : 'Preparing Vault...'}</span>
                    </>
                  ) : (
                    <span>
                      {lang === 'id' ? 'Mulai Gunakan BrankasBiru' : 'Start Using BrankasBiru'}
                    </span>
                  )}
                </button>
              </div>
            </form>
          )}
      </div>
    </div>
  );
};
