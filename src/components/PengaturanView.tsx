import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  Eye,
  EyeOff,
  FileKey2,
  Fingerprint,
  FolderOpen,
  Globe,
  Info,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  LockKeyhole,
  Pencil,
  ScanFace,
  ScanLine,
  Shield,
  Smile,
  Sparkles,
  SunMoon,
  Trash2,
  Upload,
  User,
  Users,
  Vault,
  X,
} from 'lucide-react';
import {
  AppLanguage,
  FamilyMember,
  LanguagePreference,
  resolveAppLanguage,
  resolveSystemLanguage,
  ThemeMode,
  UserProfile,
  VaultDocument,
  VaultSettings,
  WidgetConfig,
} from '../types/vault';
import {
  AvailableAppUpdate,
  checkForAppUpdate,
  CURRENT_APP_VERSION,
  loadUpdateConfig,
  saveUpdateConfig,
} from '../utils/appUpdater';
import { useBackHandler } from '../utils/backHandler';
import {
  decodeIndonesianNik,
  extractKtpProfileFromImage,
  KtpParsedProfile,
} from '../utils/ocrReader';
import { importPDFFileToImages } from '../utils/pdfImporter';
import {
  BiometricActionResult,
  BiometricAvailability,
  BiometricKind,
  BiometricMethod,
  checkBiometricAvailability,
  resolveBiometricKind,
} from '../utils/biometric';
import { inspectBackupFileText, SECURITY_QUESTION_PRESETS } from '../utils/storage';
import { CustomSelect } from './CustomSelect';
import { ModalPortal } from './ModalPortal';
import { PWAInstallButton } from './PWAInstallButton';

interface PengaturanViewProps {
  profile: UserProfile;
  settings: VaultSettings;
  documents: VaultDocument[];
  members: FamilyMember[];
  widgets: WidgetConfig[];
  deletedDocs: VaultDocument[];
  isDefaultPin: boolean;
  hasPinConfigured: boolean;
  biometricLabel?: string;
  biometricMethod?: BiometricMethod;
  biometricKind?: BiometricKind;
  securityQuestion: string;
  isDefaultSecurityAnswer: boolean;
  initialSubModal?: 'backup' | 'widgets' | null;
  onClearInitialSubModal?: () => void;
  onUpdateProfile: (next: UserProfile) => void;
  onUpdateSettings: (next: VaultSettings) => void;
  onUpdateMembers: (next: FamilyMember[]) => void;
  onUpdateWidgets: (next: WidgetConfig[]) => void;
  onChangePin: (newPin: string) => Promise<void>;
  onTogglePinEnabled: (enabled: boolean) => Promise<void>;
  onRemovePin: () => Promise<void>;
  onEnableBiometric: (preferredMethod?: BiometricMethod) => Promise<BiometricActionResult<void>>;
  onDisableBiometric: () => Promise<void>;
  onTestBiometric: () => Promise<BiometricActionResult<void>>;
  onUpdateSecurityQuestion: (question: string, answer: string) => Promise<void>;
  onResetPinWithAnswer: (answer: string, newPin: string) => Promise<boolean>;
  onLockNow: () => void;
  onExportBackup: (
    password: string
  ) => Promise<{ ok: boolean; error?: string; cancelled?: boolean }>;
  onRestoreBackup: (
    fileText: string,
    password: string
  ) => Promise<{ ok: boolean; count?: number; error?: string }>;
  onRestoreDeletedDoc: (id: string) => void;
  onPermanentDeleteDoc: (id: string) => void;
  onStartTour: () => void;
  onTriggerAppUpdate?: (update: AvailableAppUpdate) => void;
  onNotify: (msg: string) => void;
}

type SettingsModal =
  | null
  | 'nickname'
  | 'profile'
  | 'members'
  | 'security'
  | 'backup'
  | 'trash'
  | 'theme'
  | 'language'
  | 'widgets'
  | 'about';

const EDUCATION_OPTIONS = [
  'SD / Sederajat',
  'SMP / Sederajat',
  'SMA / SMK / MA',
  'D1 / D2 / D3',
  'D4 / S1',
  'S2',
  'S3',
  'Lainnya',
];

function buildNormalizedProfileForm(p: UserProfile): UserProfile {
  const nikDecoded = decodeIndonesianNik(p.nik);
  let inferredPlace = p.birthPlace || '';
  if (!inferredPlace && p.birthPlaceDate) {
    inferredPlace = p.birthPlaceDate.split(',')[0]?.trim() || '';
  }
  return {
    ...p,
    birthPlace: inferredPlace,
    birthDate: p.birthDate || nikDecoded.birthDate || '',
    gender: p.gender || nikDecoded.gender || '',
    lastEducation: p.lastEducation || '',
  };
}

export const PengaturanView: React.FC<PengaturanViewProps> = React.memo(({
  profile,
  settings,
  documents,
  members,
  widgets,
  deletedDocs,
  isDefaultPin,
  hasPinConfigured,
  biometricLabel,
  biometricMethod,
  biometricKind,
  securityQuestion,
  isDefaultSecurityAnswer,
  initialSubModal,
  onClearInitialSubModal,
  onUpdateProfile,
  onUpdateSettings,
  onUpdateMembers,
  onUpdateWidgets,
  onChangePin,
  onTogglePinEnabled,
  onRemovePin,
  onEnableBiometric,
  onDisableBiometric,
  onTestBiometric,
  onUpdateSecurityQuestion,
  onResetPinWithAnswer,
  onLockNow,
  onExportBackup,
  onRestoreBackup,
  onRestoreDeletedDoc,
  onPermanentDeleteDoc,
  onStartTour,
  onTriggerAppUpdate,
  onNotify,
}) => {
  const [modal, setModal] = useState<SettingsModal>(initialSubModal || null);
  const [nicknameInput, setNicknameInput] = useState(profile.nickname);
  const [profileForm, setProfileForm] = useState<UserProfile>(() =>
    buildNormalizedProfileForm(profile)
  );
  const [showKtpAutoOptions, setShowKtpAutoOptions] = useState(false);
  const [showKtpVaultPicker, setShowKtpVaultPicker] = useState(false);
  const [ktpReadingPct, setKtpReadingPct] = useState<number | null>(null);
  const [ktpStatusMsg, setKtpStatusMsg] = useState<string | null>(null);
  const [ktpReadDetail, setKtpReadDetail] = useState<KtpParsedProfile | null>(null);
  const [showKtpRawDetail, setShowKtpRawDetail] = useState(false);
  const ktpFileInputRef = useRef<HTMLInputElement>(null);
  const ktpCameraInputRef = useRef<HTMLInputElement>(null);

  useBackHandler(Boolean(modal), () => setModal(null));
  useBackHandler(showKtpAutoOptions, () => setShowKtpAutoOptions(false));
  useBackHandler(showKtpVaultPicker, () => setShowKtpVaultPicker(false));

  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRel, setNewMemberRel] = useState('Keluarga');
  const [newPin, setNewPin] = useState('');
  const [secQInput, setSecQInput] = useState(securityQuestion);
  const [secAInput, setSecAInput] = useState('');
  const [resetAnswerInput, setResetAnswerInput] = useState('');
  const [resetNewPinInput, setResetNewPinInput] = useState('');
  const [showResetBox, setShowResetBox] = useState(false);
  const [confirmRemovePin, setConfirmRemovePin] = useState(false);
  const [backupTab, setBackupTab] = useState<'export' | 'restore'>('export');
  const [backupPass, setBackupPass] = useState('');
  const [showBackupPass, setShowBackupPass] = useState(false);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [restorePass, setRestorePass] = useState('');
  const [showRestorePass, setShowRestorePass] = useState(false);
  const [restoreText, setRestoreText] = useState('');
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restoreFileSize, setRestoreFileSize] = useState(0);
  const [restoreFileValid, setRestoreFileValid] = useState<boolean | null>(null);
  const [isReadingBackupFile, setIsReadingBackupFile] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [backupError, setBackupError] = useState<string | null>(null);
  const restoreFileInputRef = useRef<HTMLInputElement>(null);
  const [updateCfg, setUpdateCfg] = useState(() => loadUpdateConfig());
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateCheckInfo, setUpdateCheckInfo] = useState<string | null>(null);
  const [bioAvailability, setBioAvailability] = useState<BiometricAvailability | null>(null);
  const [isBioBusy, setIsBioBusy] = useState(false);
  const [bioFeedback, setBioFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (modal !== 'security') return;
    let active = true;
    setBioFeedback(null);
    checkBiometricAvailability()
      .then((info) => {
        if (active) setBioAvailability(info);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [modal]);

  const languagePref: LanguagePreference = settings.language || 'system';
  const lang: AppLanguage = resolveAppLanguage(languagePref);
  const activeVaultDocs = useMemo(
    () =>
      documents
        .filter((d) => !d.deletedAt && d.pages.length > 0)
        .slice()
        .sort((a, b) => {
          const aIsKtp = /ktp/i.test(a.title) || a.category === 'identitas' ? 0 : 1;
          const bIsKtp = /ktp/i.test(b.title) || b.category === 'identitas' ? 0 : 1;
          return aIsKtp - bIsKtp;
        }),
    [documents]
  );

  const applyKtpAutoFill = async (
    imageDataUrl: string,
    opts?: { existingOcrText?: string; fallbackDocNumber?: string; sourceLabel?: string }
  ) => {
    setKtpReadingPct(10);
    setKtpStatusMsg(null);
    setKtpReadDetail(null);
    setShowKtpRawDetail(false);
    try {
      const parsed = await extractKtpProfileFromImage(imageDataUrl, {
        existingOcrText: opts?.existingOcrText,
        fallbackDocNumber: opts?.fallbackDocNumber,
        onProgress: setKtpReadingPct,
      });

      const hasAnyField = Boolean(
        parsed.fullName ||
          parsed.nik ||
          parsed.birthPlace ||
          parsed.birthDate ||
          parsed.gender ||
          parsed.address
      );

      if (!hasAnyField) {
        setKtpReadDetail(parsed.rawText ? parsed : null);
        setKtpStatusMsg(
          lang === 'id'
            ? 'Teks KTP belum terbaca jelas. Coba gunakan foto KTP yang lebih terang & tidak buram.'
            : 'Could not read KTP fields clearly. Try a brighter, sharper photo.'
        );
        return;
      }

      setProfileForm((prev) => ({
        ...prev,
        fullName: parsed.fullName || prev.fullName,
        nik: parsed.nik || prev.nik,
        birthPlace: parsed.birthPlace || prev.birthPlace,
        birthDate: parsed.birthDate || prev.birthDate,
        gender: parsed.gender || prev.gender,
        address: parsed.address || prev.address,
      }));

      const filledFields: string[] = [];
      if (parsed.nik) filledFields.push('NIK');
      if (parsed.fullName) filledFields.push('Nama');
      if (parsed.birthPlace || parsed.birthDate) filledFields.push('TTL');
      if (parsed.gender) filledFields.push('Jenis Kelamin');
      if (parsed.address) filledFields.push('Alamat');

      setKtpReadDetail(parsed);
      setShowKtpAutoOptions(false);
      setShowKtpVaultPicker(false);
      setKtpStatusMsg(
        lang === 'id'
          ? `Terbaca dari ${opts?.sourceLabel || 'KTP'}: ${filledFields.join(', ')}. Periksa kembali lalu tekan Simpan.`
          : `Read from ${opts?.sourceLabel || 'KTP'}: ${filledFields.join(', ')}. Review and save.`
      );
      onNotify(lang === 'id' ? 'Data KTP berhasil disesuaikan otomatis' : 'Profile auto-filled from KTP');
    } finally {
      setKtpReadingPct(null);
    }
  };

  const handleKtpFileSelected = async (file?: File | null) => {
    if (!file) return;
    setKtpReadingPct(5);
    try {
      let imageDataUrl = '';
      let existingOcrText: string | undefined;
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const imported = await importPDFFileToImages(file, 2);
        imageDataUrl = imported.pages[0] || '';
        existingOcrText = imported.extractedText || undefined;
      } else {
        imageDataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Gagal membaca file'));
          reader.readAsDataURL(file);
        });
      }
      if (imageDataUrl) {
        await applyKtpAutoFill(imageDataUrl, {
          existingOcrText,
          sourceLabel: file.name,
        });
      }
    } catch {
      setKtpReadingPct(null);
      setKtpStatusMsg(
        lang === 'id' ? 'Gagal membuka file KTP yang dipilih.' : 'Failed to open KTP file.'
      );
    }
  };

  const resetBackupModalState = () => {
    setBackupPass('');
    setShowBackupPass(false);
    setRestorePass('');
    setShowRestorePass(false);
    setRestoreText('');
    setRestoreFileName('');
    setRestoreFileSize(0);
    setRestoreFileValid(null);
    setIsReadingBackupFile(false);
    setBackupError(null);
    if (restoreFileInputRef.current) {
      restoreFileInputRef.current.value = '';
    }
  };

  const readFileTextSafe = async (file: File): Promise<string> => {
    if (typeof file.text === 'function') {
      try {
        return await file.text();
      } catch {
        // Fallback to FileReader for older Android WebView builds
      }
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca file dari penyimpanan.'));
      reader.readAsText(file, 'utf-8');
    });
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleSelectRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    setBackupError(null);
    setRestoreText('');
    setRestoreFileValid(null);
    setRestoreFileName(file.name);
    setRestoreFileSize(file.size);
    setIsReadingBackupFile(true);
    try {
      const text = await readFileTextSafe(file);
      const check = inspectBackupFileText(text);
      if (!check.valid) {
        setRestoreFileValid(false);
        setBackupError(check.reason || 'Format file backup tidak valid.');
        return;
      }
      setRestoreText(text);
      setRestoreFileValid(true);
    } catch {
      setRestoreFileValid(false);
      setBackupError('Gagal membaca file backup. Coba pindahkan ke folder Download lalu pilih ulang.');
    } finally {
      setIsReadingBackupFile(false);
      if (restoreFileInputRef.current) {
        restoreFileInputRef.current.value = '';
      }
    }
  };

  const closeModal = () => {
    setModal(null);
    setShowKtpAutoOptions(false);
    setShowKtpVaultPicker(false);
    setKtpStatusMsg(null);
    setKtpReadDetail(null);
    setShowKtpRawDetail(false);
    resetBackupModalState();
    onClearInitialSubModal?.();
  };

  const themeLabels: Record<ThemeMode, string> = {
    light: lang === 'id' ? 'Terang' : 'Light',
    dark: lang === 'id' ? 'Gelap' : 'Dark',
    auto: lang === 'id' ? 'Ikuti Sistem' : 'Follow System',
  };

  const detectedSystemLang = resolveSystemLanguage() === 'id' ? 'Indonesia' : 'English';
  const languageLabels: Record<LanguagePreference, string> = {
    system:
      lang === 'id'
        ? `Ikuti Sistem (${detectedSystemLang})`
        : `Follow System (${detectedSystemLang})`,
    id: 'Indonesia',
    en: 'English',
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
          {lang === 'id'
            ? 'Kelola profil, PIN keamanan, tampilan, dan cadangan brankas.'
            : 'Manage profile, security PIN, appearance, and vault backups.'}
        </p>
        <PWAInstallButton lang={lang} />
      </div>

      {/* Profile Header Card */}
      <div className="softglass rounded-3xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div className="h-12 w-12 rounded-full bg-sky-600 text-white font-bold text-lg flex items-center justify-center shrink-0">
            {(profile.nickname || 'P').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-bold text-slate-900 dark:text-white leading-snug break-words">
              {profile.nickname || (lang === 'id' ? 'Pengguna' : 'User')}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'id'
                ? 'Nama panggilan · dipakai di sapaan Beranda'
                : 'Nickname · used in Home greeting'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setNicknameInput(profile.nickname);
            setModal('nickname');
          }}
          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-2xl hover:bg-sky-500/10 text-slate-600 dark:text-slate-300"
        >
          <Pencil className="w-4 h-4" />
        </button>
      </div>

      {/* Profil */}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200 px-1">
          {lang === 'id' ? 'Profil' : 'Profile'}
        </h2>
        <div className="softglass rounded-3xl divide-y divide-slate-200/70 dark:divide-slate-700/50 overflow-hidden">
          <button
            type="button"
            onClick={() => {
              setProfileForm(buildNormalizedProfileForm(profile));
              setShowKtpAutoOptions(false);
              setShowKtpVaultPicker(false);
              setKtpStatusMsg(null);
              setKtpReadDetail(null);
              setShowKtpRawDetail(false);
              setModal('profile');
            }}
            className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/50 dark:hover:bg-slate-800/40 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {lang === 'id' ? 'Data diri' : 'Personal data'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'id' ? 'Untuk mengisi surat otomatis' : 'Used for auto-filling letters'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setModal('members')}
            className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/50 dark:hover:bg-slate-800/40 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {lang === 'id' ? 'Anggota keluarga' : 'Family members'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {members.length} {lang === 'id' ? 'orang · pemilik berkas di Brankas' : 'members'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* Keamanan & data */}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200 px-1">
          {lang === 'id' ? 'Keamanan & data' : 'Security & data'}
        </h2>
        <div className="softglass rounded-3xl divide-y divide-slate-200/70 dark:divide-slate-700/50 overflow-hidden">
          <button
            type="button"
            onClick={() => {
              setSecQInput(securityQuestion);
              setSecAInput('');
              setShowResetBox(false);
              setConfirmRemovePin(false);
              setModal('security');
            }}
            className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/50 dark:hover:bg-slate-800/40 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {lang === 'id' ? 'Keamanan & PIN' : 'Security & PIN'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {!hasPinConfigured
                    ? lang === 'id'
                      ? 'PIN dihapus · Tidak terkunci'
                      : 'PIN removed · Unlocked'
                    : !settings.pinEnabled
                    ? lang === 'id'
                      ? 'Kunci PIN nonaktif · Aktifkan kapan saja'
                      : 'PIN lock disabled'
                    : settings.biometricEnabled && biometricLabel
                    ? lang === 'id'
                      ? `PIN & ${biometricLabel} aktif`
                      : `PIN & ${biometricLabel} active`
                    : isDefaultPin
                    ? lang === 'id'
                      ? 'PIN aktif (bawaan) · Ubah / aktifkan biometrik'
                      : 'Default PIN active · Change / enable biometrics'
                    : lang === 'id'
                    ? 'PIN aktif · Biometrik belum diaktifkan'
                    : 'PIN active · Biometrics not enabled'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <div className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <Shield className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {lang === 'id' ? 'Dokumen darurat' : 'Emergency documents'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'KTP/SIM cepat dibuka dari lockscreen'
                    : 'Quick ID access on lockscreen'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ ...settings, emergencyEnabled: !settings.emergencyEnabled })
              }
              className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${
                settings.emergencyEnabled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div
                className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  settings.emergencyEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setModal('backup')}
            className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/50 dark:hover:bg-slate-800/40 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <CloudUpload className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {lang === 'id' ? 'Backup & pulihkan' : 'Backup & restore'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {settings.lastBackupAt
                    ? lang === 'id'
                      ? `Terakhir: ${new Date(settings.lastBackupAt).toLocaleDateString('id-ID')}`
                      : `Last: ${new Date(settings.lastBackupAt).toLocaleDateString('en-US')}`
                    : lang === 'id'
                    ? 'Belum pernah backup'
                    : 'Never backed up'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setModal('trash')}
            className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/50 dark:hover:bg-slate-800/40 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {lang === 'id' ? 'Sampah' : 'Trash'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {deletedDocs.length}{' '}
                  {lang === 'id' ? 'berkas · disimpan 30 hari' : 'items · kept 30 days'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* Tampilan */}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200 px-1">
          {lang === 'id' ? 'Tampilan' : 'Appearance'}
        </h2>
        <div className="softglass rounded-3xl divide-y divide-slate-200/70 dark:divide-slate-700/50 overflow-hidden">
          <button
            type="button"
            onClick={() => setModal('theme')}
            className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/50 dark:hover:bg-slate-800/40 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <SunMoon className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {lang === 'id' ? 'Tema' : 'Theme'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {themeLabels[settings.theme]}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setModal('language')}
            className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/50 dark:hover:bg-slate-800/40 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {lang === 'id' ? 'Bahasa' : 'Language'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {languageLabels[languagePref]}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* Scan & Widget */}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200 px-1">
          {lang === 'id' ? 'Scan & widget' : 'Scan & widgets'}
        </h2>
        <div className="softglass rounded-3xl divide-y divide-slate-200/70 dark:divide-slate-700/50 overflow-hidden">
          <div className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <ScanLine className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {lang === 'id' ? 'Tanya jenis scan' : 'Ask scan type'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'Pilih Dokumen, Kartu, atau Buku sebelum menyimpan'
                    : 'Choose Card or Document mode before saving'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, askScanType: !settings.askScanType })}
              className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${
                settings.askScanType ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div
                className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  settings.askScanType ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <Camera className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                  {lang === 'id' ? 'Kamera mode Kartu' : 'Smart card camera'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'Optimasi kontras otomatis untuk KTP & SIM'
                    : 'Auto-enhance contrast for ID cards'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, smartCamera: !settings.smartCamera })}
              className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${
                settings.smartCamera ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div
                className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  settings.smartCamera ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setModal('widgets')}
            className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/50 dark:hover:bg-slate-800/40 text-left"
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                <LayoutGrid className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">Widget</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {lang === 'id'
                    ? 'Widget interaktif di layar utama Beranda'
                    : 'Interactive Home Screen widgets'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* Tour & About */}
      <section className="softglass rounded-3xl divide-y divide-slate-200/70 dark:divide-slate-700/50 overflow-hidden">
        <button
          type="button"
          onClick={onStartTour}
          className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/50 dark:hover:bg-slate-800/40 text-left"
        >
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
              <Smile className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                {lang === 'id' ? 'Ulangi tur fitur' : 'Replay feature tour'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'id'
                  ? 'Panduan singkat fitur BrankasBiru'
                  : 'Quick walkthrough of key features'}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => {
            setUpdateCfg(loadUpdateConfig());
            setUpdateCheckInfo(null);
            setModal('about');
          }}
          className="w-full p-4 flex items-center justify-between gap-3 hover:bg-white/50 dark:hover:bg-slate-800/40 text-left"
        >
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <div className="h-10 w-10 rounded-2xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
              <Info className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                {lang === 'id' ? 'Pembaruan & Tentang BrankasBiru' : 'Updates & About BrankasBiru'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {lang === 'id'
                  ? `Versi ${CURRENT_APP_VERSION} · Cek update otomatis`
                  : `Version ${CURRENT_APP_VERSION} · Auto-update settings`}
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
      </section>

      {/* Fullscreen Settings Sub-Pages */}
      <ModalPortal>
        <AnimatePresence>
          {modal && (
            <motion.div
              initial={{ opacity: 0, x: 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 28 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-0 z-[70] h-[100dvh] w-full bg-[#F2F6FC] dark:bg-[#070D19] text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden"
            >
              {/* Fullscreen Top Navigation Bar */}
              <div className="pt-[calc(var(--safe-top)+0.875rem)] pb-3.5 px-4 sm:px-6 border-b border-slate-200/70 dark:border-slate-800 bg-[#F2F6FC] dark:bg-[#070D19] shrink-0">
                <div className="max-w-2xl mx-auto flex items-center gap-3">
                  <button
                    type="button"
                    onClick={closeModal}
                    aria-label="Kembali ke Pengaturan"
                    className="min-h-[42px] min-w-[42px] rounded-2xl bg-slate-200/70 dark:bg-slate-800 hover:bg-sky-500/15 flex items-center justify-center text-slate-800 dark:text-slate-100 transition-colors shrink-0"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug break-words">
                      {modal === 'nickname' && 'Nama Panggilan'}
                      {modal === 'profile' && 'Data Diri'}
                      {modal === 'members' && 'Anggota Keluarga'}
                      {modal === 'security' && 'Keamanan & Kunci PIN'}
                      {modal === 'backup' && 'Backup & Pulihkan'}
                      {modal === 'trash' && 'Sampah (30 Hari)'}
                      {modal === 'theme' && (lang === 'id' ? 'Pilih Tema' : 'Choose Theme')}
                      {modal === 'language' && (lang === 'id' ? 'Pilih Bahasa' : 'Choose Language')}
                      {modal === 'widgets' && 'Atur Widget Beranda'}
                      {modal === 'about' && 'Tentang BrankasBiru'}
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {lang === 'id' ? 'Pengaturan BrankasBiru' : 'BrankasBiru Settings'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Fullscreen Scrollable Body */}
              <div className="flex-1 min-h-0 overflow-y-auto">
                <div className="max-w-2xl mx-auto w-full p-4 sm:p-6 pb-[calc(var(--safe-bottom)+3rem)] space-y-5">

              {modal === 'nickname' && (
                <div className="softglass rounded-3xl p-5 space-y-4">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {lang === 'id' ? 'Nama Panggilan di Beranda' : 'Display Nickname'}
                  </label>
                  <input
                    type="text"
                    value={nicknameInput}
                    onChange={(e) => setNicknameInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateProfile({
                        ...profile,
                        nickname: nicknameInput.trim() || (lang === 'id' ? 'Pengguna' : 'User'),
                      });
                      closeModal();
                    }}
                    className="w-full min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
                  >
                    Simpan
                  </button>
                </div>
              )}

              {modal === 'profile' && (
                <div className="space-y-4">
                  {/* Compact Auto-Fill from KTP Action */}
                  <div className="space-y-2">
                    <input
                      ref={ktpFileInputRef}
                      type="file"
                      accept="image/*,application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => {
                        handleKtpFileSelected(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <input
                      ref={ktpCameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        handleKtpFileSelected(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {lang === 'id' ? 'Lengkapi data identitas Anda' : 'Complete your identity details'}
                      </span>
                      <button
                        type="button"
                        disabled={ktpReadingPct !== null}
                        onClick={() => {
                          setShowKtpAutoOptions((v) => !v);
                          setShowKtpVaultPicker(false);
                        }}
                        className="h-9 px-3 rounded-xl bg-sky-600/12 hover:bg-sky-600/20 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>{lang === 'id' ? 'Isi Otomatis dari KTP' : 'Auto-fill from KTP'}</span>
                      </button>
                    </div>

                    {showKtpAutoOptions && (
                      <div className="rounded-2xl softglass p-2.5 space-y-2">
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            disabled={ktpReadingPct !== null}
                            onClick={() => setShowKtpVaultPicker((v) => !v)}
                            className="min-h-[38px] px-1.5 py-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-semibold leading-tight text-center flex items-center justify-center gap-1 disabled:opacity-50"
                          >
                            <Vault className="w-3.5 h-3.5 shrink-0" />
                            <span>{lang === 'id' ? 'Brankas' : 'Vault'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={ktpReadingPct !== null}
                            onClick={() => ktpFileInputRef.current?.click()}
                            className="min-h-[38px] px-1.5 py-1 rounded-xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[11px] font-semibold leading-tight text-center flex items-center justify-center gap-1 disabled:opacity-50"
                          >
                            <FolderOpen className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                            <span>{lang === 'id' ? 'Foto / File' : 'Photo'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={ktpReadingPct !== null}
                            onClick={() => ktpCameraInputRef.current?.click()}
                            className="min-h-[38px] px-1.5 py-1 rounded-xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[11px] font-semibold leading-tight text-center flex items-center justify-center gap-1 disabled:opacity-50"
                          >
                            <Camera className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                            <span>{lang === 'id' ? 'Kamera' : 'Camera'}</span>
                          </button>
                        </div>

                        {showKtpVaultPicker && (
                          <div className="rounded-xl bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700 p-2.5 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                                {lang === 'id' ? 'Pilih KTP dari brankas:' : 'Choose KTP:'}
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowKtpVaultPicker(false)}
                                className="text-[11px] font-semibold text-sky-700 dark:text-sky-300"
                              >
                                {lang === 'id' ? 'Tutup' : 'Close'}
                              </button>
                            </div>
                            {activeVaultDocs.length === 0 ? (
                              <p className="text-xs text-slate-500 py-1.5">
                                {lang === 'id' ? 'Belum ada dokumen di brankas.' : 'No documents found.'}
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
                                {activeVaultDocs.map((doc) => (
                                  <button
                                    key={doc.id}
                                    type="button"
                                    onClick={() =>
                                      applyKtpAutoFill(doc.pages[0], {
                                        existingOcrText: doc.ocrText,
                                        fallbackDocNumber: doc.docNumber,
                                        sourceLabel: doc.title,
                                      })
                                    }
                                    className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/40 border border-slate-200/70 dark:border-slate-700 text-left transition-colors"
                                  >
                                    <div className="h-9 w-11 rounded-lg bg-sky-50 dark:bg-slate-900 p-0.5 flex items-center justify-center shrink-0">
                                      <img
                                        src={doc.pages[0]}
                                        alt={doc.title}
                                        className="max-h-full max-w-full object-contain rounded"
                                      />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug break-words">
                                        {doc.title}
                                      </div>
                                      <div className="text-[11px] text-slate-500 tabular-nums break-all">
                                        {doc.docNumber || (lang === 'id' ? 'Tanpa nomor' : 'No number')}
                                      </div>
                                    </div>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {ktpReadingPct !== null && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                          <span>
                            {lang === 'id' ? 'Membaca data KTP secara lokal...' : 'Reading KTP...'}
                          </span>
                          <span>{ktpReadingPct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-sky-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-sky-600 transition-all duration-150"
                            style={{ width: `${ktpReadingPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {ktpStatusMsg && (
                      <div className="rounded-xl bg-sky-500/10 border border-sky-300/50 dark:border-sky-800 px-3 py-2 space-y-1.5 text-xs font-medium text-sky-800 dark:text-sky-200">
                        <div className="flex items-start justify-between gap-2">
                          <span>{ktpStatusMsg}</span>
                          {ktpReadDetail?.rawText && (
                            <button
                              type="button"
                              onClick={() => setShowKtpRawDetail((v) => !v)}
                              className="text-[11px] font-semibold underline underline-offset-2 shrink-0 text-sky-700 dark:text-sky-300"
                            >
                              {showKtpRawDetail
                                ? lang === 'id'
                                  ? 'Tutup detail'
                                  : 'Hide details'
                                : lang === 'id'
                                ? 'Lihat detail'
                                : 'Details'}
                            </button>
                          )}
                        </div>
                        {showKtpRawDetail && ktpReadDetail && (
                          <div className="rounded-lg bg-white/80 dark:bg-slate-900/75 p-2.5 text-[11px] text-slate-700 dark:text-slate-300 space-y-1 border border-sky-200/70 dark:border-slate-700">
                            {(ktpReadDetail.rtRw ||
                              ktpReadDetail.kelDesa ||
                              ktpReadDetail.kecamatan ||
                              ktpReadDetail.kotaKab) && (
                              <div className="flex flex-wrap gap-x-3 gap-y-0.5 pb-1 border-b border-slate-200/70 dark:border-slate-700/70">
                                {ktpReadDetail.rtRw && <span>RT/RW: {ktpReadDetail.rtRw}</span>}
                                {ktpReadDetail.kelDesa && <span>Kel: {ktpReadDetail.kelDesa}</span>}
                                {ktpReadDetail.kecamatan && (
                                  <span>Kec: {ktpReadDetail.kecamatan}</span>
                                )}
                                {ktpReadDetail.kotaKab && <span>{ktpReadDetail.kotaKab}</span>}
                              </div>
                            )}
                            <pre className="whitespace-pre-wrap font-sans leading-relaxed max-h-32 overflow-y-auto text-[11px] text-slate-600 dark:text-slate-400">
                              {ktpReadDetail.rawText}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Full 9-Field Personal Data Form */}
                  <div className="softglass rounded-3xl p-4 sm:p-5 space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        Nama Lengkap
                      </label>
                      <input
                        type="text"
                        value={profileForm.fullName}
                        onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                        placeholder="Masukkan nama lengkap sesuai KTP"
                        className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        NIK
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={16}
                        value={profileForm.nik}
                        onChange={(e) => {
                          const cleanNik = e.target.value.replace(/\D/g, '').slice(0, 16);
                          setProfileForm({ ...profileForm, nik: cleanNik });
                        }}
                        placeholder="16 digit NIK"
                        className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                          Tempat Lahir
                        </label>
                        <input
                          type="text"
                          value={profileForm.birthPlace || ''}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, birthPlace: e.target.value })
                          }
                          placeholder="Kota / Kabupaten"
                          className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                          Tanggal Lahir
                        </label>
                        <input
                          type="date"
                          value={profileForm.birthDate || ''}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, birthDate: e.target.value })
                          }
                          className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        Jenis Kelamin
                      </label>
                      <div className="grid grid-cols-2 gap-2.5">
                        {(['Laki-laki', 'Perempuan'] as const).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setProfileForm({ ...profileForm, gender: g })}
                            className={`min-h-[44px] rounded-2xl border text-sm font-semibold transition-all ${
                              profileForm.gender === g
                                ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                                : 'bg-white/85 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        Alamat
                      </label>
                      <textarea
                        rows={3}
                        value={profileForm.address}
                        onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                        placeholder="Alamat lengkap sesuai KTP"
                        className="w-full p-3.5 rounded-2xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                          Nomor Telepon
                        </label>
                        <input
                          type="tel"
                          value={profileForm.phone}
                          onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                          placeholder="08xx-xxxx-xxxx"
                          className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                          Email
                        </label>
                        <input
                          type="email"
                          value={profileForm.email}
                          onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                          placeholder="nama@email.com"
                          className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                        Pendidikan Terakhir
                      </label>
                      <CustomSelect
                        value={profileForm.lastEducation || ''}
                        onChange={(val) =>
                          setProfileForm({ ...profileForm, lastEducation: val })
                        }
                        title={lang === 'id' ? 'Pendidikan Terakhir' : 'Last Education'}
                        placeholder="Pilih pendidikan terakhir..."
                        options={[
                          { value: '', label: 'Pilih pendidikan terakhir...' },
                          ...EDUCATION_OPTIONS.map((opt) => ({ value: opt, label: opt })),
                        ]}
                        className="w-full min-h-[44px] px-3.5 rounded-2xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        let birthPlaceDate = profileForm.birthPlaceDate;
                        if (profileForm.birthPlace || profileForm.birthDate) {
                          const formattedDate = profileForm.birthDate
                            ? new Date(profileForm.birthDate + 'T00:00:00').toLocaleDateString(
                                'id-ID',
                                { day: 'numeric', month: 'long', year: 'numeric' }
                              )
                            : '';
                          birthPlaceDate = [profileForm.birthPlace, formattedDate]
                            .filter(Boolean)
                            .join(', ');
                        }
                        onUpdateProfile({
                          ...profileForm,
                          birthPlaceDate,
                        });
                        onNotify('Data diri diperbarui');
                        closeModal();
                      }}
                      className="w-full min-h-[48px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-md shadow-sky-600/20"
                    >
                      Simpan Data Diri
                    </button>
                  </div>
                </div>
              )}

              {modal === 'members' && (
                <div className="space-y-3">
                  {members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between p-3 rounded-2xl bg-white/70 dark:bg-slate-800/60"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-8 w-8 rounded-full text-white text-xs font-bold flex items-center justify-center"
                          style={{ backgroundColor: m.color }}
                        >
                          {m.name.charAt(0).toUpperCase()}
                        </span>
                        <div>
                          <div className="text-sm font-bold">{m.name}</div>
                          <div className="text-xs text-slate-500">{m.relation}</div>
                        </div>
                      </div>
                      {members.length > 1 && m.id !== 'member-fatur' && m.id !== 'member-primary' && (
                        <button
                          type="button"
                          onClick={() => onUpdateMembers(members.filter((x) => x.id !== m.id))}
                          className="text-xs text-rose-600 font-semibold"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  ))}
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/50 space-y-2">
                    <input
                      type="text"
                      value={newMemberName}
                      onChange={(e) => setNewMemberName(e.target.value)}
                      placeholder="Nama anggota baru..."
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                    />
                    <input
                      type="text"
                      value={newMemberRel}
                      onChange={(e) => setNewMemberRel(e.target.value)}
                      placeholder="Hubungan (Pasangan / Anak / Orang Tua)"
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newMemberName.trim()) return;
                        const palette = ['#0284C7', '#1D4ED8', '#0369A1', '#2563EB'];
                        onUpdateMembers([
                          ...members,
                          {
                            id: `member-${Date.now()}`,
                            name: newMemberName.trim(),
                            relation: newMemberRel.trim() || 'Keluarga',
                            color: palette[members.length % palette.length],
                          },
                        ]);
                        setNewMemberName('');
                      }}
                      className="w-full min-h-[42px] rounded-xl bg-sky-600 text-white text-sm font-semibold"
                    >
                      Tambah Anggota
                    </button>
                  </div>
                </div>
              )}

              {modal === 'security' && (
                <div className="space-y-4">
                  {/* Toggle PIN Aktif / Nonaktif */}
                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white/75 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/50">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {lang === 'id' ? 'Aktifkan Kunci PIN' : 'Enable PIN Lock'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {settings.pinEnabled
                          ? lang === 'id'
                            ? 'Lockscreen PIN aktif saat membuka brankas'
                            : 'PIN lockscreen active on launch'
                          : lang === 'id'
                          ? 'Brankas terbuka langsung tanpa lockscreen'
                          : 'Vault opens directly without PIN'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!settings.pinEnabled && !hasPinConfigured) {
                          onNotify(
                            lang === 'id'
                              ? 'Buat PIN 6 digit baru di bawah untuk mengaktifkan'
                              : 'Enter a new 6-digit PIN below to enable'
                          );
                          return;
                        }
                        await onTogglePinEnabled(!settings.pinEnabled);
                      }}
                      className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 ${
                        settings.pinEnabled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <div
                        className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                          settings.pinEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Buka dengan Biometrik (Cross-Device: Android BiometricPrompt, Face ID, Touch ID, Windows Hello, Passkey) */}
                  <div className="p-3.5 rounded-2xl bg-white/75 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/50 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="h-9 w-9 rounded-xl bg-sky-500/12 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0 mt-0.5">
                          {(() => {
                            const k = resolveBiometricKind(
                              settings.biometricEnabled ? biometricKind : bioAvailability?.kind,
                              settings.biometricEnabled ? biometricLabel : bioAvailability?.labelId,
                              settings.biometricEnabled ? biometricMethod : bioAvailability?.method,
                              settings.biometricEnabled ? settings.biometricIconPreference : undefined
                            );
                            if (k === 'face') return <ScanFace className="w-5 h-5" />;
                            if (k === 'security-key') return <KeyRound className="w-5 h-5" />;
                            if (k === 'credential') return <LockKeyhole className="w-5 h-5" />;
                            return <Fingerprint className="w-5 h-5" />;
                          })()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                            {settings.biometricEnabled && biometricLabel
                              ? biometricLabel
                              : bioAvailability
                              ? lang === 'id'
                                ? bioAvailability.labelId
                                : bioAvailability.labelEn
                              : lang === 'id'
                              ? 'Biometrik Perangkat'
                              : 'Device Biometrics'}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                            {settings.biometricEnabled && biometricLabel
                              ? lang === 'id'
                                ? 'Aktif & terhubung di perangkat ini · PIN tetap sebagai cadangan'
                                : 'Active on this device · PIN remains your backup'
                              : !bioAvailability
                              ? lang === 'id'
                                ? 'Memeriksa dukungan biometrik perangkat...'
                                : 'Checking device biometric support...'
                              : lang === 'id'
                              ? bioAvailability.detailId
                              : bioAvailability.detailEn}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={
                          isBioBusy ||
                          (!settings.biometricEnabled && !bioAvailability?.available)
                        }
                        onClick={async () => {
                          setBioFeedback(null);
                          if (settings.biometricEnabled) {
                            setIsBioBusy(true);
                            try {
                              await onDisableBiometric();
                            } finally {
                              setIsBioBusy(false);
                            }
                            return;
                          }
                          if (!hasPinConfigured || !settings.pinEnabled) {
                            setBioFeedback({
                              type: 'error',
                              text:
                                lang === 'id'
                                  ? 'Aktifkan atau pasang PIN 6 digit terlebih dahulu sebagai kunci cadangan.'
                                  : 'Enable or set a 6-digit PIN first as a backup unlock method.',
                            });
                            return;
                          }
                          setIsBioBusy(true);
                          try {
                            const res = await onEnableBiometric(bioAvailability?.method);
                            if (res.ok) {
                              setBioFeedback({
                                type: 'ok',
                                text:
                                  lang === 'id'
                                    ? 'Biometrik berhasil diaktifkan di perangkat ini.'
                                    : 'Biometrics enabled on this device.',
                              });
                            } else if (!res.cancelled && res.message) {
                              setBioFeedback({ type: 'error', text: res.message });
                            }
                          } finally {
                            setIsBioBusy(false);
                          }
                        }}
                        className={`w-12 h-7 rounded-full transition-colors p-1 shrink-0 disabled:opacity-40 ${
                          settings.biometricEnabled
                            ? 'bg-sky-600'
                            : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <div
                          className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            settings.biometricEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {settings.biometricEnabled && biometricLabel && (
                      <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/50">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            {lang === 'id'
                              ? 'Otomatis munculkan saat layar terkunci (APK)'
                              : 'Auto-prompt on lockscreen (APK)'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSettings({
                                ...settings,
                                biometricAutoPrompt: !(settings.biometricAutoPrompt ?? true),
                              })
                            }
                            className={`w-10 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                              (settings.biometricAutoPrompt ?? true)
                                ? 'bg-sky-600'
                                : 'bg-slate-300 dark:bg-slate-700'
                            }`}
                          >
                            <div
                              className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                                (settings.biometricAutoPrompt ?? true)
                                  ? 'translate-x-4'
                                  : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                            {lang === 'id' ? 'Ikon di layar kunci' : 'Lockscreen icon'}
                          </span>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { id: 'auto', label: lang === 'id' ? 'Otomatis' : 'Auto' },
                                { id: 'fingerprint', label: lang === 'id' ? 'Sidik Jari' : 'Fingerprint' },
                                { id: 'face', label: lang === 'id' ? 'Wajah' : 'Face ID' },
                              ] as const
                            ).map((opt) => {
                              const currentPref = settings.biometricIconPreference || 'auto';
                              const active = currentPref === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    onUpdateSettings({
                                      ...settings,
                                      biometricIconPreference: opt.id,
                                    })
                                  }
                                  className={`min-h-[34px] px-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                                    active
                                      ? 'bg-sky-600 text-white shadow-sm'
                                      : 'bg-slate-100 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-900'
                                  }`}
                                >
                                  {opt.id === 'fingerprint' && <Fingerprint className="w-3.5 h-3.5 shrink-0" />}
                                  {opt.id === 'face' && <ScanFace className="w-3.5 h-3.5 shrink-0" />}
                                  <span className="truncate">{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isBioBusy}
                            onClick={async () => {
                              setBioFeedback(null);
                              setIsBioBusy(true);
                              try {
                                const res = await onTestBiometric();
                                if (res.ok) {
                                  setBioFeedback({
                                    type: 'ok',
                                    text:
                                      lang === 'id'
                                        ? 'Verifikasi berhasil! Biometrik siap dipakai.'
                                        : 'Verification succeeded! Ready to unlock.',
                                  });
                                } else if (!res.cancelled && res.message) {
                                  setBioFeedback({ type: 'error', text: res.message });
                                }
                              } finally {
                                setIsBioBusy(false);
                              }
                            }}
                            className="flex-1 min-h-[38px] rounded-xl bg-sky-500/12 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-semibold disabled:opacity-50"
                          >
                            {isBioBusy
                              ? lang === 'id'
                                ? 'Memproses...'
                                : 'Processing...'
                              : lang === 'id'
                              ? 'Uji Biometrik'
                              : 'Test Biometrics'}
                          </button>
                          <button
                            type="button"
                            disabled={isBioBusy || !bioAvailability?.available}
                            onClick={async () => {
                              setBioFeedback(null);
                              setIsBioBusy(true);
                              try {
                                const res = await onEnableBiometric(bioAvailability?.method);
                                if (res.ok) {
                                  setBioFeedback({
                                    type: 'ok',
                                    text:
                                      lang === 'id'
                                        ? 'Biometrik berhasil didaftarkan ulang.'
                                        : 'Biometrics re-enrolled successfully.',
                                  });
                                } else if (!res.cancelled && res.message) {
                                  setBioFeedback({ type: 'error', text: res.message });
                                }
                              } finally {
                                setIsBioBusy(false);
                              }
                            }}
                            className="flex-1 min-h-[38px] rounded-xl bg-slate-200/75 dark:bg-slate-700/70 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold disabled:opacity-40"
                          >
                            {lang === 'id' ? 'Daftar Ulang' : 'Re-enroll'}
                          </button>
                        </div>
                      </div>
                    )}

                    {!settings.biometricEnabled &&
                      bioAvailability?.available &&
                      bioAvailability.method === 'webauthn-platform' && (
                        <button
                          type="button"
                          disabled={isBioBusy}
                          onClick={async () => {
                            setBioFeedback(null);
                            if (!hasPinConfigured || !settings.pinEnabled) {
                              setBioFeedback({
                                type: 'error',
                                text:
                                  lang === 'id'
                                    ? 'Aktifkan PIN 6 digit terlebih dahulu sebelum mengaktifkan Passkey.'
                                    : 'Enable a 6-digit PIN first before adding a Passkey.',
                              });
                              return;
                            }
                            setIsBioBusy(true);
                            try {
                              const res = await onEnableBiometric('webauthn-roaming');
                              if (res.ok) {
                                setBioFeedback({
                                  type: 'ok',
                                  text:
                                    lang === 'id'
                                      ? 'Passkey / Kunci Keamanan berhasil diaktifkan.'
                                      : 'Passkey / Security Key enabled.',
                                });
                              } else if (!res.cancelled && res.message) {
                                setBioFeedback({ type: 'error', text: res.message });
                              }
                            } finally {
                              setIsBioBusy(false);
                            }
                          }}
                          className="w-full min-h-[38px] rounded-xl bg-slate-100 dark:bg-slate-900/70 hover:bg-slate-200/80 dark:hover:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <KeyRound className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {lang === 'id'
                              ? 'Atau gunakan Passkey / Kunci Keamanan USB'
                              : 'Or use a Passkey / USB Security Key'}
                          </span>
                        </button>
                      )}

                    {bioFeedback && (
                      <p
                        className={`text-xs font-semibold leading-snug ${
                          bioFeedback.type === 'ok'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {bioFeedback.text}
                      </p>
                    )}
                  </div>

                  {/* Pasang / Ubah PIN */}
                  <div className="p-3.5 rounded-2xl bg-white/75 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/50 space-y-2">
                    <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                      {hasPinConfigured
                        ? lang === 'id'
                          ? 'Ubah PIN (6 digit angka)'
                          : 'Change PIN (6 digits)'
                        : lang === 'id'
                        ? 'Pasang PIN Baru (6 digit angka)'
                        : 'Set New PIN (6 digits)'}
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="password"
                        maxLength={6}
                        inputMode="numeric"
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6 digit angka"
                        className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm tabular-nums"
                      />
                      <button
                        type="button"
                        disabled={newPin.length !== 6}
                        onClick={async () => {
                          await onChangePin(newPin);
                          setNewPin('');
                        }}
                        className="px-4 min-h-[42px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-40 shrink-0"
                      >
                        {lang === 'id' ? 'Simpan' : 'Save'}
                      </button>
                    </div>
                  </div>

                  {/* Pertanyaan Keamanan Unik untuk Reset PIN */}
                  <div className="p-3.5 rounded-2xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/40 space-y-2.5">
                    <div className="text-xs font-bold text-sky-900 dark:text-sky-200">
                      {lang === 'id'
                        ? 'Pertanyaan Unik Verifikasi Reset PIN'
                        : 'Unique Security Question for PIN Reset'}
                    </div>
                    <CustomSelect
                      value={
                        SECURITY_QUESTION_PRESETS.includes(secQInput) ? secQInput : 'custom'
                      }
                      onChange={(val) => {
                        if (val !== 'custom') setSecQInput(val);
                      }}
                      title={
                        lang === 'id'
                          ? 'Pilih Pertanyaan Keamanan'
                          : 'Select Security Question'
                      }
                      options={[
                        ...SECURITY_QUESTION_PRESETS.map((q) => ({ value: q, label: q })),
                        {
                          value: 'custom',
                          label:
                            lang === 'id' ? 'Tulis pertanyaan sendiri...' : 'Custom question...',
                        },
                      ]}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={secQInput}
                      onChange={(e) => setSecQInput(e.target.value)}
                      placeholder={lang === 'id' ? 'Pertanyaan unik Anda...' : 'Your question...'}
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                    <input
                      type="text"
                      value={secAInput}
                      onChange={(e) => setSecAInput(e.target.value)}
                      placeholder={
                        isDefaultSecurityAnswer
                          ? 'Jawaban baru (bawaan: bandung)'
                          : 'Ketik jawaban rahasia baru...'
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                    />
                    <button
                      type="button"
                      disabled={!secQInput.trim() || !secAInput.trim()}
                      onClick={async () => {
                        await onUpdateSecurityQuestion(secQInput, secAInput);
                        setSecAInput('');
                      }}
                      className="w-full min-h-[40px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-40"
                    >
                      {lang === 'id'
                        ? 'Simpan Pertanyaan & Jawaban Unik'
                        : 'Save Security Question'}
                    </button>
                  </div>

                  {/* Reset PIN (Verifikasi Pertanyaan Unik) */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowResetBox((v) => !v)}
                      className="w-full min-h-[42px] rounded-2xl bg-slate-200/75 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100"
                    >
                      {lang === 'id'
                        ? 'Reset PIN (Verifikasi Pertanyaan Unik)'
                        : 'Reset PIN via Security Question'}
                    </button>

                    {showResetBox && (
                      <div className="p-3.5 rounded-2xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2.5">
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {securityQuestion}
                        </div>
                        <input
                          type="text"
                          value={resetAnswerInput}
                          onChange={(e) => setResetAnswerInput(e.target.value)}
                          placeholder={
                            isDefaultSecurityAnswer ? 'Jawaban (bawaan: bandung)' : 'Jawaban...'
                          }
                          className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
                        />
                        <input
                          type="password"
                          maxLength={6}
                          inputMode="numeric"
                          value={resetNewPinInput}
                          onChange={(e) =>
                            setResetNewPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="PIN baru 6 digit"
                          className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={!resetAnswerInput.trim() || resetNewPinInput.length !== 6}
                          onClick={async () => {
                            const ok = await onResetPinWithAnswer(
                              resetAnswerInput,
                              resetNewPinInput
                            );
                            if (ok) {
                              setResetAnswerInput('');
                              setResetNewPinInput('');
                              setShowResetBox(false);
                            }
                          }}
                          className="w-full min-h-[40px] rounded-xl bg-sky-600 text-white text-xs font-semibold disabled:opacity-40"
                        >
                          {lang === 'id' ? 'Verifikasi & Reset PIN' : 'Verify & Reset PIN'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Hapus PIN & Kunci Sekarang */}
                  <div className="flex flex-col gap-2">
                    {hasPinConfigured && !confirmRemovePin && (
                      <button
                        type="button"
                        onClick={() => setConfirmRemovePin(true)}
                        className="w-full min-h-[42px] rounded-2xl bg-rose-500/12 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-semibold"
                      >
                        {lang === 'id' ? 'Hapus PIN' : 'Remove PIN'}
                      </button>
                    )}

                    {confirmRemovePin && (
                      <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 space-y-2">
                        <p className="text-xs text-rose-800 dark:text-rose-200">
                          {lang === 'id'
                            ? 'Yakin hapus PIN? Brankas akan terbuka tanpa proteksi PIN sampai Anda memasang PIN baru.'
                            : 'Remove PIN protection? Vault will open without a PIN until you set one again.'}
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmRemovePin(false)}
                            className="flex-1 min-h-[38px] rounded-xl bg-white dark:bg-slate-800 text-xs font-semibold"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await onRemovePin();
                              setConfirmRemovePin(false);
                            }}
                            className="flex-1 min-h-[38px] rounded-xl bg-rose-600 text-white text-xs font-semibold"
                          >
                            Ya, Hapus PIN
                          </button>
                        </div>
                      </div>
                    )}

                    {settings.pinEnabled && hasPinConfigured && (
                      <button
                        type="button"
                        onClick={() => {
                          closeModal();
                          onLockNow();
                        }}
                        className="w-full min-h-[44px] rounded-2xl bg-slate-900 dark:bg-sky-600 text-white text-sm font-semibold"
                      >
                        {lang === 'id' ? 'Kunci Brankas Sekarang' : 'Lock Vault Now'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {modal === 'backup' && (
                <div className="space-y-3.5">
                  {/* Compact status strip */}
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-300">
                    <span className="truncate">
                      {settings.lastBackupAt
                        ? lang === 'id'
                          ? `Terakhir: ${new Date(settings.lastBackupAt).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}`
                          : `Last: ${new Date(settings.lastBackupAt).toLocaleDateString('en-US', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}`
                        : lang === 'id'
                        ? 'Belum pernah backup'
                        : 'No backup yet'}
                    </span>
                    <span className="font-semibold text-sky-700 dark:text-sky-300 shrink-0 tabular-nums">
                      {activeVaultDocs.length} {lang === 'id' ? 'dokumen' : 'docs'}
                    </span>
                  </div>

                  {/* Segmented Tab Switcher */}
                  <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
                    <button
                      type="button"
                      onClick={() => {
                        setBackupTab('export');
                        setBackupError(null);
                      }}
                      className={`min-h-[38px] rounded-xl text-xs font-semibold transition-all ${
                        backupTab === 'export'
                          ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {lang === 'id' ? 'Cadangkan' : 'Backup'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBackupTab('restore');
                        setBackupError(null);
                      }}
                      className={`min-h-[38px] rounded-xl text-xs font-semibold transition-all ${
                        backupTab === 'restore'
                          ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {lang === 'id' ? 'Pulihkan' : 'Restore'}
                    </button>
                  </div>

                  {/* Inline error feedback */}
                  {backupError && (
                    <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="leading-snug">{backupError}</span>
                    </div>
                  )}

                  {backupTab === 'export' ? (
                    <div className="space-y-3">
                      <div className="relative">
                        <input
                          type={showBackupPass ? 'text' : 'password'}
                          value={backupPass}
                          onChange={(e) => {
                            setBackupPass(e.target.value);
                            if (backupError) setBackupError(null);
                          }}
                          autoComplete="new-password"
                          placeholder={
                            lang === 'id'
                              ? 'Kata sandi backup (min. 4 karakter)'
                              : 'Backup password (min. 4 chars)'
                          }
                          className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                        />
                        <button
                          type="button"
                          onClick={() => setShowBackupPass((v) => !v)}
                          aria-label={showBackupPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          {showBackupPass ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={backupPass.trim().length < 4 || isExportingBackup}
                        onClick={async () => {
                          setBackupError(null);
                          setIsExportingBackup(true);
                          try {
                            const res = await onExportBackup(backupPass);
                            if (res.ok) {
                              closeModal();
                            } else if (!res.cancelled) {
                              setBackupError(res.error || 'Gagal membuat file backup.');
                            }
                          } finally {
                            setIsExportingBackup(false);
                          }
                        }}
                        className="w-full min-h-[44px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 transition-colors"
                      >
                        {isExportingBackup ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>{lang === 'id' ? 'Membuat backup...' : 'Creating backup...'}</span>
                          </>
                        ) : (
                          <>
                            <CloudUpload className="w-4 h-4" />
                            <span>
                              {lang === 'id'
                                ? 'Buat & Simpan Backup (.brankas)'
                                : 'Create & Save Backup (.brankas)'}
                            </span>
                          </>
                        )}
                      </button>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed text-center px-1">
                        {lang === 'id'
                          ? 'Mencakup semua dokumen (termasuk sampah), profil, keluarga, paket, pengingat, tanda tangan, jadwal pengingat & preferensi.'
                          : 'Includes all documents (incl. trash), profile, family, packages, reminders, signature, schedule & preferences.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Omit restrictive accept attr so Android file picker shows .brankas files */}
                      <input
                        ref={restoreFileInputRef}
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          void handleSelectRestoreFile(e.target.files?.[0]);
                        }}
                      />

                      {!restoreFileName ? (
                        <button
                          type="button"
                          onClick={() => restoreFileInputRef.current?.click()}
                          className="w-full min-h-[68px] px-4 py-3 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500/70 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                        >
                          <Upload className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                          <span>
                            {lang === 'id'
                              ? 'Pilih file backup (.brankas)'
                              : 'Choose backup file (.brankas)'}
                          </span>
                        </button>
                      ) : (
                        <div
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border ${
                            restoreFileValid
                              ? 'bg-emerald-500/10 border-emerald-500/25'
                              : restoreFileValid === false
                              ? 'bg-rose-500/10 border-rose-500/25'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {isReadingBackupFile ? (
                            <Loader2 className="w-4 h-4 animate-spin text-sky-600 shrink-0" />
                          ) : restoreFileValid ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <FileKey2 className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {restoreFileName}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {isReadingBackupFile
                                ? lang === 'id'
                                  ? 'Membaca file...'
                                  : 'Reading file...'
                                : `${formatFileSize(restoreFileSize)} · ${
                                    restoreFileValid
                                      ? lang === 'id'
                                        ? 'Siap dipulihkan'
                                        : 'Ready to restore'
                                      : lang === 'id'
                                      ? 'File tidak valid'
                                      : 'Invalid file'
                                  }`}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setRestoreText('');
                              setRestoreFileName('');
                              setRestoreFileSize(0);
                              setRestoreFileValid(null);
                              setBackupError(null);
                            }}
                            aria-label="Hapus file terpilih"
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      <div className="relative">
                        <input
                          type={showRestorePass ? 'text' : 'password'}
                          value={restorePass}
                          onChange={(e) => {
                            setRestorePass(e.target.value);
                            if (backupError) setBackupError(null);
                          }}
                          autoComplete="current-password"
                          placeholder={
                            lang === 'id'
                              ? 'Masukkan kata sandi file backup'
                              : 'Enter backup file password'
                          }
                          className="w-full min-h-[44px] pl-3.5 pr-11 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRestorePass((v) => !v)}
                          aria-label={showRestorePass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          {showRestorePass ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={
                          !restoreText ||
                          !restoreFileValid ||
                          !restorePass ||
                          isReadingBackupFile ||
                          isRestoringBackup
                        }
                        onClick={async () => {
                          setBackupError(null);
                          setIsRestoringBackup(true);
                          try {
                            const res = await onRestoreBackup(restoreText, restorePass);
                            if (res.ok) {
                              closeModal();
                            } else {
                              setBackupError(
                                res.error || 'Kata sandi backup salah atau file tidak valid.'
                              );
                            }
                          } finally {
                            setIsRestoringBackup(false);
                          }
                        }}
                        className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-700 text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 transition-colors"
                      >
                        {isRestoringBackup ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>{lang === 'id' ? 'Memulihkan...' : 'Restoring...'}</span>
                          </>
                        ) : (
                          <span>{lang === 'id' ? 'Pulihkan Data' : 'Restore Data'}</span>
                        )}
                      </button>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed text-center px-1">
                        {lang === 'id'
                          ? 'Data saat ini akan diganti dengan isi file backup setelah sandi terverifikasi.'
                          : 'Current data will be replaced once the backup password is verified.'}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {modal === 'trash' && (
                <div className="space-y-2.5">
                  {deletedDocs.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-4">Sampah kosong.</p>
                  ) : (
                    deletedDocs.map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-3 rounded-2xl bg-white/70 dark:bg-slate-800/60"
                      >
                        <span className="min-w-0 flex-1 text-sm font-semibold leading-snug break-words">
                          {d.title}
                        </span>
                        <div className="ml-auto sm:ml-0 flex gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onRestoreDeletedDoc(d.id)}
                            className="text-xs font-semibold text-sky-600"
                          >
                            Pulihkan
                          </button>
                          <button
                            type="button"
                            onClick={() => onPermanentDeleteDoc(d.id)}
                            className="text-xs font-semibold text-rose-600"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {modal === 'theme' && (
                <div className="space-y-2">
                  {(['light', 'dark', 'auto'] as ThemeMode[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        onUpdateSettings({ ...settings, theme: t });
                        closeModal();
                      }}
                      className={`w-full min-h-[46px] px-4 rounded-2xl text-sm font-semibold flex items-center justify-between ${
                        settings.theme === t
                          ? 'bg-sky-600 text-white'
                          : 'bg-white/70 dark:bg-slate-800/70'
                      }`}
                    >
                      <span>{themeLabels[t]}</span>
                      {settings.theme === t && <span>✓</span>}
                    </button>
                  ))}
                </div>
              )}

              {modal === 'language' && (
                <div className="space-y-2">
                  {(['system', 'id', 'en'] as LanguagePreference[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        onUpdateSettings({ ...settings, language: opt });
                        closeModal();
                      }}
                      className={`w-full min-h-[48px] px-4 rounded-2xl text-sm font-semibold flex items-center justify-between ${
                        languagePref === opt
                          ? 'bg-sky-600 text-white'
                          : 'bg-white/70 dark:bg-slate-800/70'
                      }`}
                    >
                      <span>{languageLabels[opt]}</span>
                      {languagePref === opt && <span>✓</span>}
                    </button>
                  ))}
                </div>
              )}

              {modal === 'widgets' && (
                <div className="space-y-3">
                  {widgets.map((w) => (
                    <div
                      key={w.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/70 dark:bg-slate-800/60"
                    >
                      <div>
                        <div className="text-sm font-semibold">{w.title}</div>
                        <div className="text-xs text-slate-500">{w.description}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateWidgets(
                            widgets.map((item) =>
                              item.id === w.id ? { ...item, enabled: !item.enabled } : item
                            )
                          )
                        }
                        className={`w-12 h-7 rounded-full p-1 shrink-0 transition-colors ${
                          w.enabled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <div
                          className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            w.enabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {modal === 'about' && (
                <div className="space-y-4">
                  <div className="softglass rounded-3xl p-5 space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-slate-900 dark:text-white">BrankasBiru</strong>
                      <span className="text-xs font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                        v{CURRENT_APP_VERSION}
                      </span>
                    </div>
                    <p>
                      Aplikasi brankas dokumen pribadi yang menyimpan seluruh berkas secara offline di
                      perangkat Anda menggunakan enkripsi AES-256-GCM dan derivasi kunci PBKDF2.
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Tidak ada dokumen yang dikirim ke server eksternal.
                    </p>
                  </div>

                  {/* In-App Auto-Update Settings & Manual Check */}
                  <div className="softglass rounded-3xl p-5 space-y-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          Pembaruan Otomatis (GitHub)
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Tampilkan popup update otomatis saat ada rilis baru
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...updateCfg, autoCheck: !updateCfg.autoCheck };
                          setUpdateCfg(next);
                          saveUpdateConfig(next);
                        }}
                        className={`w-12 h-7 rounded-full p-1 shrink-0 transition-colors ${
                          updateCfg.autoCheck ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <div
                          className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            updateCfg.autoCheck ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Repositori GitHub (owner/repo)
                      </label>
                      <input
                        type="text"
                        value={updateCfg.githubRepo}
                        onChange={(e) => {
                          const next = { ...updateCfg, githubRepo: e.target.value };
                          setUpdateCfg(next);
                          saveUpdateConfig(next);
                        }}
                        placeholder="contoh: faturatnk/BrankasBiru"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Token Akses GitHub (opsional — khusus repo privat)
                      </label>
                      <input
                        type="password"
                        value={updateCfg.githubToken || ''}
                        onChange={(e) => {
                          const next = { ...updateCfg, githubToken: e.target.value };
                          setUpdateCfg(next);
                          saveUpdateConfig(next);
                        }}
                        placeholder="Kosongkan jika repositori/rilis bersifat publik"
                        className="w-full min-h-[42px] px-3 rounded-xl bg-white/85 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                    </div>

                    {updateCheckInfo && (
                      <div className="rounded-xl bg-sky-500/10 border border-sky-300/50 dark:border-sky-800 px-3 py-2 text-xs text-sky-800 dark:text-sky-200">
                        {updateCheckInfo}
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={checkingUpdate}
                      onClick={async () => {
                        setCheckingUpdate(true);
                        setUpdateCheckInfo(null);
                        saveUpdateConfig(updateCfg);
                        try {
                          const res = await checkForAppUpdate({
                            ignoreDismissed: true,
                            configOverride: updateCfg,
                          });
                          if (res.update) {
                            closeModal();
                            onTriggerAppUpdate?.(res.update);
                          } else if (res.error === 'offline') {
                            setUpdateCheckInfo('Perangkat sedang offline. Hubungkan ke internet untuk memeriksa pembaruan.');
                          } else if (res.error) {
                            setUpdateCheckInfo(res.error);
                          } else {
                            setUpdateCheckInfo(`Aplikasi sudah menggunakan versi terbaru (v${CURRENT_APP_VERSION}).`);
                          }
                        } finally {
                          setCheckingUpdate(false);
                        }
                      }}
                      className="w-full min-h-[44px] rounded-2xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold disabled:opacity-50"
                    >
                      {checkingUpdate ? 'Memeriksa pembaruan...' : 'Periksa Pembaruan Sekarang'}
                    </button>
                  </div>
                </div>
              )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>
    </div>
  );
});
