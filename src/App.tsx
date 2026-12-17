import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  Archive,
  Bell,
  FileText,
  FileUp,
  Folder,
  Home,
  ImagePlus,
  Lock,
  MoreVertical,
  Plus,
  RotateCcw,
  ScanLine,
  Search,
  Settings,
  Trash2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { AddDocumentModal } from './components/AddDocumentModal';
import { AppUpdateModal } from './components/AppUpdateModal';
import { BerandaView } from './components/BerandaView';
import { BrankasView } from './components/BrankasView';
import { DocumentPreviewModal } from './components/DocumentPreviewModal';
import { ModalPortal } from './components/ModalPortal';
import { OnboardingFlow, OnboardingResult } from './components/OnboardingFlow';
import { PaketView } from './components/PaketView';
import { PdfStudioModal } from './components/PdfStudioModal';
import { PengaturanView } from './components/PengaturanView';
import { PengingatView } from './components/PengingatView';
import { PinLockscreen } from './components/PinLockscreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuickSearchModal } from './components/QuickSearchModal';
import { ActiveToolModal, AllToolsSheet, ToolKey } from './components/ToolsSheetAndModals';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  AvailableAppUpdate,
  checkForAppUpdate,
  loadUpdateConfig,
  subscribePwaUpdateReady,
} from './utils/appUpdater';
import { saveBlobCrossPlatform } from './utils/nativeDownload';
import { PdfToolId } from './utils/pdfStudio';
import {
  ActiveTab,
  CustomReminder,
  DocumentPackage,
  FamilyMember,
  UserProfile,
  VaultDocument,
  VaultSettings,
  WidgetConfig,
} from './types/vault';
import {
  changeVaultPin,
  completeOnboardingSetup,
  ensureVaultInitialized,
  exportEncryptedBackup,
  removeEncryptedDocument,
  resetPinWithSecurityAnswer,
  restoreEncryptedBackup,
  saveEncryptedDocument,
  saveVaultMeta,
  togglePinProtection,
  unlockWithoutPin,
  updateSecurityQuestion,
  VaultMetaRecord,
  verifyAndUnlockVault,
} from './utils/storage';

export default function App() {
  const isOnline = useOnlineStatus();

  const [isBooting, setIsBooting] = useState(true);
  const [isLocked, setIsLocked] = useState(true);
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [masterKeyB64, setMasterKeyB64] = useState<string>('');
  const [meta, setMeta] = useState<VaultMetaRecord | null>(null);
  const [documents, setDocuments] = useState<VaultDocument[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('beranda');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [selectedMemberId, setSelectedMemberId] = useState<string>('all');
  const [previewDoc, setPreviewDoc] = useState<VaultDocument | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [showAddDoc, setShowAddDoc] = useState(false);
  const [showAllTools, setShowAllTools] = useState(false);
  const [activeTool, setActiveTool] = useState<ToolKey | null>(null);
  const [pdfStudioTool, setPdfStudioTool] = useState<PdfToolId | null>(null);
  const [settingsSubModal, setSettingsSubModal] = useState<'backup' | 'widgets' | null>(null);
  const [showTour, setShowTour] = useState(false);
  const [showBrankasMenu, setShowBrankasMenu] = useState(false);
  const [showTrashModal, setShowTrashModal] = useState(false);
  const [initialImportFiles, setInitialImportFiles] = useState<File[] | null>(null);
  const [paketCustomTrigger, setPaketCustomTrigger] = useState(0);
  const [pengingatAddTrigger, setPengingatAddTrigger] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<AvailableAppUpdate | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const navDragStartRef = useRef<{ x: number; y: number; lastTab: ActiveTab } | null>(null);
  const brankasMenuRef = useRef<HTMLDivElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const mobileNavOrder: ActiveTab[] = useMemo(
    () => ['beranda', 'brankas', 'paket', 'pengingat'],
    []
  );

  const selectTab = useCallback(
    (nextTab: ActiveTab) => {
      setShowBrankasMenu(false);
      if (nextTab === activeTab) return;
      setPaketCustomTrigger(0);
      setPengingatAddTrigger(0);
      const curIdx = mobileNavOrder.indexOf(activeTab);
      const nextIdx = mobileNavOrder.indexOf(nextTab);
      if (curIdx !== -1 && nextIdx !== -1) {
        setTabDirection(nextIdx > curIdx ? 1 : -1);
      } else {
        setTabDirection(nextTab === 'pengaturan' ? 1 : -1);
      }
      setActiveTab(nextTab);
    },
    [activeTab, mobileNavOrder]
  );

  useEffect(() => {
    if (!showBrankasMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (brankasMenuRef.current && !brankasMenuRef.current.contains(e.target as Node)) {
        setShowBrankasMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowBrankasMenu(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showBrankasMenu]);

  const handleMainTouchStart = useCallback((e: React.TouchEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('.overflow-x-auto, input, textarea, select, [role="slider"], canvas')
    ) {
      swipeStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    if (!t) return;
    swipeStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  }, []);

  const handleMainTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const start = swipeStartRef.current;
      swipeStartRef.current = null;
      if (!start) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      const dt = Date.now() - start.time;
      if (dt > 550 || Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
      const idx = mobileNavOrder.indexOf(activeTab);
      if (idx === -1) return;
      if (dx < 0 && idx < mobileNavOrder.length - 1) {
        selectTab(mobileNavOrder[idx + 1]);
      } else if (dx > 0 && idx > 0) {
        selectTab(mobileNavOrder[idx - 1]);
      }
    },
    [activeTab, mobileNavOrder, selectTab]
  );

  const handleDockTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const t = e.touches[0];
      if (!t) return;
      navDragStartRef.current = { x: t.clientX, y: t.clientY, lastTab: activeTab };
    },
    [activeTab]
  );

  const handleDockTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const drag = navDragStartRef.current;
      const t = e.touches[0];
      if (!drag || !t) return;
      if (Math.abs(t.clientX - drag.x) < 12) return;
      const el = document.elementFromPoint(t.clientX, t.clientY) as HTMLElement | null;
      const btn = el?.closest('[data-nav-tab]') as HTMLElement | null;
      const hitTab = btn?.dataset.navTab as ActiveTab | undefined;
      if (hitTab && hitTab !== drag.lastTab) {
        drag.lastTab = hitTab;
        selectTab(hitTab);
      }
    },
    [selectTab]
  );

  const handleDockTouchEnd = useCallback(() => {
    navDragStartRef.current = null;
  }, []);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Initialize IndexedDB seed metadata on load (auto-open if PIN is disabled/removed)
  useEffect(() => {
    ensureVaultInitialized()
      .then(async (initialMeta) => {
        setMeta(initialMeta);
        if (!initialMeta.settings.pinEnabled) {
          const unlocked = await unlockWithoutPin();
          if (unlocked) {
            setVaultKey(unlocked.key);
            setMasterKeyB64(unlocked.masterKeyB64);
            setMeta(unlocked.meta);
            setDocuments(unlocked.documents);
            setIsLocked(false);
          }
        }
        setIsBooting(false);
      })
      .catch(() => {
        setIsBooting(false);
      });
  }, []);

  // Auto Dark Mode + Theme sync
  useEffect(() => {
    const theme = meta?.settings.theme || 'auto';
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldDark = theme === 'dark' || (theme === 'auto' && media.matches);
      document.documentElement.classList.toggle('dark', shouldDark);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', shouldDark ? '#070D19' : '#0A58CA');
      }
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [meta?.settings.theme]);

  // Auto-check for GitHub APK / PWA updates when unlocked and onboarding is done
  useEffect(() => {
    if (isLocked || !meta || !meta.onboardingCompleted) return;
    let cancelled = false;

    const runUpdateCheck = async () => {
      const cfg = loadUpdateConfig();
      if (!cfg.autoCheck) return;
      const res = await checkForAppUpdate();
      if (!cancelled && res.update) {
        setAvailableUpdate(res.update);
      }
    };

    const timer = setTimeout(() => {
      void runUpdateCheck();
    }, 1800);

    const unsubSw = subscribePwaUpdateReady(() => {
      void runUpdateCheck();
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      unsubSw();
    };
  }, [isLocked, meta]);

  // Global Cmd+K / Ctrl+K shortcut for quick search
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (!isLocked && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearch(true);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isLocked]);

  // Onboarding completion handler
  const handleCompleteOnboarding = async (result: OnboardingResult) => {
    const res = await completeOnboardingSetup(result);
    setVaultKey(res.key);
    setMasterKeyB64(res.masterKeyB64);
    setMeta(res.meta);
    setDocuments(res.documents);
    setIsLocked(false);
    notify(
      res.meta.settings.language === 'id'
        ? `Selamat datang, ${res.meta.profile.nickname}!`
        : `Welcome, ${res.meta.profile.nickname}!`
    );
  };

  // Unlock handler
  const handleUnlockWithPin = async (pin: string): Promise<boolean> => {
    const res = await verifyAndUnlockVault(pin);
    if (!res) return false;
    setVaultKey(res.key);
    setMasterKeyB64(res.masterKeyB64);
    setMeta(res.meta);
    setDocuments(res.documents);
    setIsLocked(false);
    return true;
  };

  const handleBiometricUnlock = async () => {
    if (meta?.isDefaultPin) {
      await handleUnlockWithPin('123456');
      notify('Brankas dibuka dengan Biometrik');
    }
  };

  const handleResetPinWithAnswer = async (answer: string, newPin: string): Promise<boolean> => {
    const res = await resetPinWithSecurityAnswer(answer, newPin);
    if (!res) {
      notify('Jawaban pertanyaan keamanan tidak cocok');
      return false;
    }
    setVaultKey(res.key);
    setMasterKeyB64(res.masterKeyB64);
    setMeta(res.meta);
    setDocuments(res.documents);
    setIsLocked(false);
    notify('PIN berhasil direset & brankas dibuka');
    return true;
  };

  const updateMetaState = async (nextMeta: VaultMetaRecord) => {
    setMeta(nextMeta);
    await saveVaultMeta(nextMeta);
  };

  const handleSaveDoc = async (doc: VaultDocument) => {
    if (!vaultKey || !meta) return;
    await saveEncryptedDocument(doc, vaultKey, meta.settings.emergencyEnabled);
    setDocuments((prev) => {
      const exists = prev.some((d) => d.id === doc.id);
      return exists ? prev.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...prev];
    });
    notify(`${doc.title} dienkripsi & disimpan`);
  };

  const handleToggleFavorite = async (doc: VaultDocument) => {
    if (!vaultKey || !meta) return;
    const updated: VaultDocument = {
      ...doc,
      isFavorite: !doc.isFavorite,
      updatedAt: new Date().toISOString(),
    };
    await saveEncryptedDocument(updated, vaultKey, meta.settings.emergencyEnabled);
    setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    notify(
      updated.isFavorite
        ? lang === 'id'
          ? 'Ditambahkan ke Favorit'
          : 'Added to Favorites'
        : lang === 'id'
        ? 'Dihapus dari Favorit'
        : 'Removed from Favorites'
    );
  };

  const handleSoftDeleteDoc = async (docId: string) => {
    if (!vaultKey || !meta) return;
    const target = documents.find((d) => d.id === docId);
    if (!target) return;
    const updated: VaultDocument = { ...target, deletedAt: new Date().toISOString() };
    await saveEncryptedDocument(updated, vaultKey, meta.settings.emergencyEnabled);
    setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
    notify(`${target.title} dipindahkan ke Sampah`);
  };

  const handleRestoreDeletedDoc = async (docId: string) => {
    if (!vaultKey || !meta) return;
    const target = documents.find((d) => d.id === docId);
    if (!target) return;
    const updated: VaultDocument = { ...target, deletedAt: undefined };
    await saveEncryptedDocument(updated, vaultKey, meta.settings.emergencyEnabled);
    setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
    notify(`${target.title} dipulihkan`);
  };

  const handlePermanentDeleteDoc = async (docId: string) => {
    await removeEncryptedDocument(docId);
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    notify('Dokumen dihapus permanen');
  };

  const handleChangePin = async (newPin: string) => {
    if (!meta || !masterKeyB64) return;
    const { newMeta } = await changeVaultPin(newPin, masterKeyB64, meta);
    setMeta(newMeta);
    notify('PIN berhasil diperbarui & diaktifkan');
  };

  const handleTogglePinEnabled = async (enabled: boolean) => {
    if (!meta || !masterKeyB64) return;
    const nextMeta = await togglePinProtection(enabled, masterKeyB64, meta, false);
    setMeta(nextMeta);
    notify(enabled ? 'Kunci PIN diaktifkan' : 'Kunci PIN dinonaktifkan');
  };

  const handleRemovePin = async () => {
    if (!meta || !masterKeyB64) return;
    const nextMeta = await togglePinProtection(false, masterKeyB64, meta, true);
    setMeta(nextMeta);
    notify('PIN berhasil dihapus');
  };

  const handleUpdateSecurityQuestion = async (question: string, answer: string) => {
    if (!meta || !masterKeyB64) return;
    const nextMeta = await updateSecurityQuestion(question, answer, masterKeyB64, meta);
    setMeta(nextMeta);
    notify('Pertanyaan keamanan unik disimpan');
  };

  const handleExportBackup = async (password: string) => {
    if (!meta) return;
    const blob = await exportEncryptedBackup(meta, documents, password);
    await saveBlobCrossPlatform(
      blob,
      `BrankasBiru_Backup_${new Date().toISOString().split('T')[0]}.brankas`
    );

    const nextMeta: VaultMetaRecord = {
      ...meta,
      settings: { ...meta.settings, lastBackupAt: new Date().toISOString() },
    };
    await updateMetaState(nextMeta);
    notify('File backup terenkripsi berhasil diunduh');
  };

  const handleRestoreBackup = async (fileText: string, password: string) => {
    if (!vaultKey || !meta) return;
    try {
      const res = await restoreEncryptedBackup(fileText, password, vaultKey, meta);
      setMeta(res.meta);
      setDocuments(res.documents);
      notify(`Berhasil memulihkan ${res.documents.length} dokumen`);
    } catch {
      notify('Kata sandi backup salah atau file tidak valid');
    }
  };

  const lang = meta?.settings.language || 'id';
  const deletedDocs = useMemo(() => documents.filter((d) => Boolean(d.deletedAt)), [documents]);

  const formattedToday = useMemo(() => {
    return new Date().toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }, [lang]);

  if (isBooting || !meta) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F2F6FC] dark:bg-[#070D19]">
        <div className="h-10 w-10 rounded-full border-3 border-sky-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!meta.onboardingCompleted) {
    return (
      <OnboardingFlow
        lang={lang}
        initialNickname={meta.profile.nickname}
        initialFullName={meta.profile.fullName}
        onComplete={handleCompleteOnboarding}
      />
    );
  }

  if (isLocked && meta.settings.pinEnabled) {
    return (
      <PinLockscreen
        isDefaultPin={meta.isDefaultPin}
        biometricEnabled={meta.settings.biometricEnabled}
        emergencyEnabled={meta.settings.emergencyEnabled}
        securityQuestion={meta.securityQuestion}
        isDefaultSecurityAnswer={meta.isDefaultSecurityAnswer}
        lang={lang}
        onUnlockWithPin={handleUnlockWithPin}
        onBiometricUnlock={handleBiometricUnlock}
        onResetPinWithAnswer={handleResetPinWithAnswer}
      />
    );
  }

  const navItems: { id: ActiveTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'beranda', label: lang === 'id' ? 'Beranda' : 'Home', icon: Home },
    { id: 'brankas', label: lang === 'id' ? 'Brankas' : 'Vault', icon: Folder },
    { id: 'paket', label: lang === 'id' ? 'Paket' : 'Bundles', icon: Archive },
    { id: 'pengingat', label: lang === 'id' ? 'Pengingat' : 'Alerts', icon: Bell },
    { id: 'pengaturan', label: lang === 'id' ? 'Pengaturan' : 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F2F6FC] dark:bg-[#070D19] text-slate-900 dark:text-slate-100 relative overflow-x-clip">

      <div className="relative z-10 flex min-h-screen max-w-7xl mx-auto">
        {/* Desktop Left Softglass Navigation Rail */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 p-5 sticky top-0 h-screen">
          <div className="softglass rounded-3xl p-4 flex-1 flex flex-col justify-between">
            <div className="space-y-6">
              <div className="flex items-center gap-3 px-2 pt-1">
                <img src="/icon.svg" alt="BrankasBiru" className="h-9 w-9 rounded-xl shadow-sm" />
                <div>
                  <div className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                    BrankasBiru
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {lang === 'id' ? 'Brankas Offline AES-256' : 'Offline AES-256 Vault'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowAddDoc(true)}
                className="w-full min-h-[46px] rounded-2xl bg-sky-600 hover:bg-sky-700 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-md shadow-sky-600/25 transition-all"
              >
                <ScanLine className="w-4 h-4" />
                <span>{lang === 'id' ? 'Pindai / Tambah' : 'Scan / Add'}</span>
              </button>

              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-semibold transition-all ${
                        active
                          ? 'bg-sky-600/12 dark:bg-sky-400/15 text-sky-700 dark:text-sky-300'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setPdfStudioTool('hub')}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl flex items-center gap-3 text-sm font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 transition-all"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>{lang === 'id' ? 'Studio PDF' : 'PDF Studio'}</span>
                </button>
              </nav>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-slate-200/70 dark:border-slate-700/50">
              <PWAInstallButton lang={lang} />
              <button
                type="button"
                onClick={() => setIsLocked(true)}
                className="w-full min-h-[42px] rounded-2xl bg-slate-200/70 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Kunci Brankas' : 'Lock Vault'}</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <div className="flex-1 flex flex-col min-w-0 pb-28 lg:pb-10">
          {/* Compact Top Header */}
          <header
            className={`px-4 sm:px-6 lg:px-8 pt-[calc(env(safe-area-inset-top,0px)+1rem)] sm:pt-[calc(env(safe-area-inset-top,0px)+1.5rem)] flex items-center justify-between gap-3 z-20 transition-colors ${
              activeTab !== 'beranda'
                ? 'sticky top-0 pb-3 bg-[#F2F6FC] dark:bg-[#070D19]'
                : 'relative pb-2'
            }`}
          >
            {activeTab === 'brankas' ? (
              <>
                <div className="min-w-0 flex-1">
                  <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                    {lang === 'id' ? 'Brankas' : 'Vault'}
                  </h1>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowSearch(true)}
                    aria-label={lang === 'id' ? 'Pencarian cepat' : 'Quick search'}
                    className="min-h-[44px] min-w-[44px] rounded-2xl softglass flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
                  >
                    <Search className="w-5 h-5" />
                  </button>

                  <div ref={brankasMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setShowBrankasMenu((v) => !v)}
                      aria-label={lang === 'id' ? 'Opsi Brankas' : 'Vault options'}
                      aria-expanded={showBrankasMenu}
                      className={`min-h-[44px] min-w-[44px] rounded-2xl flex items-center justify-center active:scale-95 transition-all ${
                        showBrankasMenu
                          ? 'bg-sky-600 text-white shadow-sm shadow-sky-600/25'
                          : 'softglass text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800'
                      }`}
                    >
                      <MoreVertical className="w-5 h-5" />
                    </button>

                    <AnimatePresence>
                      {showBrankasMenu && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.95, y: -6 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.95, y: -6 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="absolute right-0 top-full mt-2 w-56 rounded-2xl softglass-elevated p-1.5 shadow-2xl z-50"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setShowBrankasMenu(false);
                              galleryInputRef.current?.click();
                            }}
                            className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-sky-500/12 transition-colors text-left"
                          >
                            <ImagePlus className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                            <span className="whitespace-nowrap">
                              {lang === 'id' ? 'Import dari Gallery' : 'Import from Gallery'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowBrankasMenu(false);
                              pdfInputRef.current?.click();
                            }}
                            className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-sky-500/12 transition-colors text-left"
                          >
                            <FileUp className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                            <span className="whitespace-nowrap">
                              {lang === 'id' ? 'Import PDF' : 'Import PDF'}
                            </span>
                          </button>

                          <div className="my-1 border-t border-slate-200/70 dark:border-slate-700/60" />

                          <button
                            type="button"
                            onClick={() => {
                              setShowBrankasMenu(false);
                              setActiveTool('family');
                            }}
                            className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-sky-500/12 transition-colors text-left"
                          >
                            <Users className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                            <span className="whitespace-nowrap">Family</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowBrankasMenu(false);
                              setShowTrashModal(true);
                            }}
                            className="w-full min-h-[44px] px-3 rounded-xl flex items-center justify-between gap-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-rose-500/10 transition-colors text-left"
                          >
                            <span className="flex items-center gap-3">
                              <Trash2 className="w-4 h-4 text-rose-500 shrink-0" />
                              <span className="whitespace-nowrap">Trash</span>
                            </span>
                            {deletedDocs.length > 0 && (
                              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                                {deletedDocs.length}
                              </span>
                            )}
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </>
            ) : activeTab === 'paket' ? (
              <>
                <div className="min-w-0 flex-1">
                  <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                    {lang === 'id' ? 'Paket' : 'Bundles'}
                  </h1>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowSearch(true)}
                    aria-label={lang === 'id' ? 'Pencarian cepat' : 'Quick search'}
                    className="min-h-[44px] min-w-[44px] rounded-2xl softglass flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
                  >
                    <Search className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaketCustomTrigger((c) => c + 1)}
                    aria-label={lang === 'id' ? 'Tambah template sendiri' : 'Create custom template'}
                    title={lang === 'id' ? 'Tambah template sendiri' : 'Create custom template'}
                    className="min-h-[44px] min-w-[44px] rounded-2xl softglass flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
              </>
            ) : activeTab === 'pengingat' ? (
              <>
                <div className="min-w-0 flex-1">
                  <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                    {lang === 'id' ? 'Pengingat' : 'Reminders'}
                  </h1>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPengingatAddTrigger((c) => c + 1)}
                    aria-label={lang === 'id' ? 'Tambah pengingat' : 'Add reminder'}
                    title={lang === 'id' ? 'Tambah pengingat' : 'Add reminder'}
                    className="min-h-[44px] min-w-[44px] rounded-2xl softglass flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
                  >
                    <Plus className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => selectTab('pengaturan')}
                    aria-label={lang === 'id' ? 'Pengaturan' : 'Settings'}
                    title={lang === 'id' ? 'Pengaturan' : 'Settings'}
                    className="min-h-[44px] min-w-[44px] rounded-2xl softglass flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
                  >
                    <Settings className="w-5 h-5" />
                  </button>
                </div>
              </>
            ) : activeTab === 'pengaturan' ? (
              <>
                <div className="min-w-0 flex-1">
                  <h1 className="text-[26px] sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
                    {lang === 'id' ? 'Pengaturan' : 'Settings'}
                  </h1>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="lg:hidden">
                    <PWAInstallButton compact lang={lang} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSearch(true)}
                    aria-label={lang === 'id' ? 'Pencarian cepat' : 'Quick search'}
                    className="min-h-[44px] min-w-[44px] rounded-2xl softglass flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
                  >
                    <Search className="w-5 h-5" />
                  </button>
                  {meta.settings.pinEnabled && meta.hasPinConfigured && (
                    <button
                      type="button"
                      onClick={() => setIsLocked(true)}
                      aria-label={lang === 'id' ? 'Kunci Brankas' : 'Lock Vault'}
                      className="lg:hidden min-h-[44px] min-w-[44px] rounded-2xl softglass flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
                    >
                      <Lock className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 capitalize">
                    {formattedToday}
                  </div>
                  <div className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 dark:text-white truncate">
                    {lang === 'id' ? `Halo, ${meta.profile.nickname}` : `Hello, ${meta.profile.nickname}`}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="lg:hidden">
                    <PWAInstallButton compact lang={lang} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSearch(true)}
                    aria-label="Pencarian cepat"
                    className="min-h-[44px] min-w-[44px] rounded-2xl softglass flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
                  >
                    <Search className="w-5 h-5" />
                  </button>
                  {meta.settings.pinEnabled && meta.hasPinConfigured && (
                    <button
                      type="button"
                      onClick={() => setIsLocked(true)}
                      aria-label="Kunci Brankas"
                      className="lg:hidden min-h-[44px] min-w-[44px] rounded-2xl softglass flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
                    >
                      <Lock className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => selectTab('pengaturan')}
                    aria-label="Pengaturan"
                    className="min-h-[44px] min-w-[44px] rounded-2xl softglass flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 active:scale-95 transition-all"
                  >
                    <Settings className="w-5 h-5" />
                  </button>
                </div>
              </>
            )}
          </header>

          {/* Offline Mode Banner (only when offline) */}
          {!isOnline && (
            <div className="mx-4 sm:mx-6 lg:mx-8 mt-2 rounded-2xl bg-sky-600/12 border border-sky-500/25 px-3.5 py-2 flex items-center gap-2 text-xs font-medium text-sky-800 dark:text-sky-200">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'id'
                  ? 'Mode Offline — Seluruh berkas terenkripsi tetap dapat diakses penuh.'
                  : 'Offline Mode — All encrypted documents remain fully accessible.'}
              </span>
            </div>
          )}

          {/* Tab Content with Smooth Directional Slide Transitions */}
          <main
            onTouchStart={handleMainTouchStart}
            onTouchEnd={handleMainTouchEnd}
            className="flex-1 px-4 sm:px-6 lg:px-8 pt-4 overflow-x-hidden"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, x: tabDirection * 22 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -tabDirection * 22 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'beranda' && (
                  <BerandaView
                    profile={meta.profile}
                    settings={meta.settings}
                    documents={documents}
                    members={meta.members}
                    widgets={meta.widgets}
                    selectedMemberId={selectedMemberId}
                    lang={lang}
                    onSelectMember={setSelectedMemberId}
                    onNavigateTab={(t) => selectTab(t)}
                    onOpenBackup={() => {
                      setSettingsSubModal('backup');
                      selectTab('pengaturan');
                    }}
                    onOpenAllTools={() => setShowAllTools(true)}
                    onOpenTool={(tool) => setActiveTool(tool)}
                    onOpenPdfTool={(pdfTool) => setPdfStudioTool(pdfTool)}
                    onPreviewDoc={setPreviewDoc}
                    onOpenAddDoc={() => setShowAddDoc(true)}
                    onOpenWidgetSettings={() => {
                      setSettingsSubModal('widgets');
                      selectTab('pengaturan');
                    }}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'brankas' && (
                  <BrankasView
                    documents={documents}
                    members={meta.members}
                    selectedMemberId={selectedMemberId}
                    lang={lang}
                    onSelectMember={setSelectedMemberId}
                    onPreviewDoc={setPreviewDoc}
                    onOpenAddDoc={() => setShowAddDoc(true)}
                    onOpenFamily={() => setActiveTool('family')}
                    onToggleFavorite={handleToggleFavorite}
                    onNotify={notify}
                  />
                )}

                {activeTab === 'paket' && (
                  <PaketView
                    packages={meta.packages}
                    documents={documents}
                    lang={lang}
                    openCustomTrigger={paketCustomTrigger}
                    onUpdatePackages={(next: DocumentPackage[]) =>
                      updateMetaState({ ...meta, packages: next })
                    }
                    onNotify={notify}
                  />
                )}

                {activeTab === 'pengingat' && (
                  <PengingatView
                    documents={documents}
                    reminders={meta.reminders}
                    lang={lang}
                    openAddTrigger={pengingatAddTrigger}
                    onUpdateReminders={(next: CustomReminder[]) =>
                      updateMetaState({ ...meta, reminders: next })
                    }
                    onPreviewDoc={setPreviewDoc}
                  />
                )}

                {activeTab === 'pengaturan' && (
                  <PengaturanView
                    profile={meta.profile}
                    settings={meta.settings}
                    documents={documents}
                    members={meta.members}
                    widgets={meta.widgets}
                    deletedDocs={deletedDocs}
                    isDefaultPin={meta.isDefaultPin}
                    hasPinConfigured={meta.hasPinConfigured}
                    securityQuestion={meta.securityQuestion}
                    isDefaultSecurityAnswer={meta.isDefaultSecurityAnswer}
                    initialSubModal={settingsSubModal}
                    onClearInitialSubModal={() => setSettingsSubModal(null)}
                    onUpdateProfile={(next: UserProfile) =>
                      updateMetaState({ ...meta, profile: next })
                    }
                    onUpdateSettings={(next: VaultSettings) =>
                      updateMetaState({ ...meta, settings: next })
                    }
                    onUpdateMembers={(next: FamilyMember[]) =>
                      updateMetaState({ ...meta, members: next })
                    }
                    onUpdateWidgets={(next: WidgetConfig[]) =>
                      updateMetaState({ ...meta, widgets: next })
                    }
                    onChangePin={handleChangePin}
                    onTogglePinEnabled={handleTogglePinEnabled}
                    onRemovePin={handleRemovePin}
                    onUpdateSecurityQuestion={handleUpdateSecurityQuestion}
                    onResetPinWithAnswer={handleResetPinWithAnswer}
                    onLockNow={() => setIsLocked(true)}
                    onExportBackup={handleExportBackup}
                    onRestoreBackup={handleRestoreBackup}
                    onRestoreDeletedDoc={handleRestoreDeletedDoc}
                    onPermanentDeleteDoc={handlePermanentDeleteDoc}
                    onStartTour={() => setShowTour(true)}
                    onTriggerAppUpdate={(u) => setAvailableUpdate(u)}
                    onNotify={notify}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>

      {/* Mobile Floating Pill Dock (Slideable between menus + Prominent Center Scan Button) */}
      <nav className="lg:hidden fixed bottom-3 left-2.5 right-2.5 z-30 pb-safe pointer-events-none flex justify-center overflow-visible">
        <LayoutGroup id="mobile-nav">
          <div
            onTouchStart={handleDockTouchStart}
            onTouchMove={handleDockTouchMove}
            onTouchEnd={handleDockTouchEnd}
            className="pointer-events-auto w-full max-w-[430px] rounded-full softglass-elevated px-1.5 py-1.5 flex items-center justify-between gap-1 shadow-2xl overflow-visible touch-pan-y select-none"
          >
            {[
              { id: 'beranda' as ActiveTab, label: lang === 'id' ? 'Beranda' : 'Home', icon: Home },
              { id: 'brankas' as ActiveTab, label: lang === 'id' ? 'Brankas' : 'Vault', icon: Folder },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-nav-tab={item.id}
                  onClick={() => selectTab(item.id)}
                  className={`relative flex-1 min-w-0 min-h-[46px] px-1 py-1 rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    active
                      ? 'text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-sky-500/10'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-nav-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-sky-600 shadow-sm shadow-sky-600/30"
                    />
                  )}
                  <Icon className="relative z-10 w-[18px] h-[18px] shrink-0" />
                  <span className="relative z-10 text-[10px] font-semibold leading-none truncate max-w-full">
                    {item.label}
                  </span>
                </button>
              );
            })}

            {/* Center Prominent Scan Button */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={() => setShowAddDoc(true)}
              aria-label="Pindai atau tambah dokumen"
              className="relative z-10 h-[62px] w-[62px] -mt-4 shrink-0 mx-1 rounded-full bg-gradient-to-br from-sky-500 via-sky-600 to-blue-700 text-white shadow-xl shadow-sky-600/40 ring-4 ring-white/95 dark:ring-slate-900/95 flex items-center justify-center"
            >
              <ScanLine className="w-7 h-7" />
            </motion.button>

            {[
              { id: 'paket' as ActiveTab, label: lang === 'id' ? 'Paket' : 'Bundles', icon: Archive },
              { id: 'pengingat' as ActiveTab, label: lang === 'id' ? 'Pengingat' : 'Alerts', icon: Bell },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-nav-tab={item.id}
                  onClick={() => selectTab(item.id)}
                  className={`relative flex-1 min-w-0 min-h-[46px] px-1 py-1 rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    active
                      ? 'text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-sky-500/10'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-nav-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-sky-600 shadow-sm shadow-sky-600/30"
                    />
                  )}
                  <Icon className="relative z-10 w-[18px] h-[18px] shrink-0" />
                  <span className="relative z-10 text-[10px] font-semibold leading-none truncate max-w-full">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
      </nav>

      {/* Modals */}
      <AnimatePresence>
        {previewDoc && (
          <DocumentPreviewModal
            doc={previewDoc}
            members={meta.members}
            lang={lang}
            onClose={() => setPreviewDoc(null)}
            onUpdateDoc={async (updated) => {
              await handleSaveDoc(updated);
              setPreviewDoc(updated);
            }}
            onDeleteDoc={handleSoftDeleteDoc}
            onNotify={notify}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAddDoc && (
          <AddDocumentModal
            members={meta.members}
            askScanType={meta.settings.askScanType}
            smartCamera={meta.settings.smartCamera}
            lang={lang}
            initialFiles={initialImportFiles}
            onConsumeInitialFiles={() => setInitialImportFiles(null)}
            onClose={() => {
              setShowAddDoc(false);
              setInitialImportFiles(null);
            }}
            onSaveDocument={handleSaveDoc}
          />
        )}
      </AnimatePresence>

      {/* Hidden Direct Gallery & PDF Import Inputs for Brankas 3-dot Menu */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (picked.length > 0) {
            setInitialImportFiles(picked);
            setShowAddDoc(true);
          }
        }}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files ? Array.from(e.target.files) : [];
          e.target.value = '';
          if (picked.length > 0) {
            setInitialImportFiles(picked);
            setShowAddDoc(true);
          }
        }}
      />

      {/* Trash Modal accessible from Brankas 3-dot Menu */}
      <ModalPortal>
        <AnimatePresence>
          {showTrashModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowTrashModal(false)}
              className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-3 sm:p-4"
            >
              <motion.div
                initial={{ y: 20, opacity: 0, scale: 0.97 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 20, opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-lg max-h-[calc(100dvh-2rem)] rounded-3xl softglass-elevated flex flex-col overflow-hidden"
              >
                <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-700/60 shrink-0">
                  <div>
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                      {lang === 'id' ? 'Sampah' : 'Trash'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {deletedDocs.length}{' '}
                      {lang === 'id' ? 'berkas · disimpan 30 hari' : 'items · kept 30 days'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTrashModal(false)}
                    aria-label={lang === 'id' ? 'Tutup' : 'Close'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full hover:bg-slate-200/60 dark:hover:bg-slate-800"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="p-4 sm:p-5 overflow-y-auto flex-1 min-h-0 space-y-2.5">
                  {deletedDocs.length === 0 ? (
                    <div className="py-10 text-center space-y-2">
                      <Trash2 className="w-9 h-9 text-slate-400 mx-auto" />
                      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                        {lang === 'id' ? 'Sampah kosong.' : 'Trash is empty.'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {lang === 'id'
                          ? 'Dokumen yang dihapus akan muncul di sini selama 30 hari.'
                          : 'Deleted documents stay here for 30 days.'}
                      </p>
                    </div>
                  ) : (
                    deletedDocs.map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 p-3 rounded-2xl bg-white/75 dark:bg-slate-800/65 border border-slate-200/70 dark:border-slate-700/50"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="h-11 w-11 rounded-xl bg-sky-50/90 dark:bg-slate-900 p-1 flex items-center justify-center shrink-0 border border-slate-200/70 dark:border-slate-700/60">
                            {d.pages[0] ? (
                              <img
                                src={d.pages[0]}
                                alt={d.title}
                                className="max-h-full max-w-full object-contain rounded"
                              />
                            ) : (
                              <FileText className="w-5 h-5 text-sky-600" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug break-words">
                              {d.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {d.pages.length} {lang === 'id' ? 'hal' : 'pages'}
                            </div>
                          </div>
                        </div>

                        <div className="ml-auto sm:ml-0 flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleRestoreDeletedDoc(d.id)}
                            className="min-h-[38px] px-3 rounded-xl bg-sky-500/12 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-semibold flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{lang === 'id' ? 'Pulihkan' : 'Restore'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePermanentDeleteDoc(d.id)}
                            className="min-h-[38px] px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold"
                          >
                            {lang === 'id' ? 'Hapus' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </ModalPortal>

      <AnimatePresence>
        {showSearch && (
          <QuickSearchModal
            documents={documents}
            lang={lang}
            onClose={() => setShowSearch(false)}
            onPreviewDoc={setPreviewDoc}
            onNotify={notify}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAllTools && (
          <AllToolsSheet
            lang={lang}
            onClose={() => setShowAllTools(false)}
            onOpenPaket={() => selectTab('paket')}
            onSelectTool={(t) => setActiveTool(t)}
            onSelectPdfTool={(pdfTool) => setPdfStudioTool(pdfTool)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {activeTool && (
          <ActiveToolModal
            tool={activeTool}
            documents={documents}
            members={meta.members}
            selectedMemberId={selectedMemberId}
            profile={meta.profile}
            signatureDataUrl={meta.signatureDataUrl}
            lang={lang}
            onClose={() => setActiveTool(null)}
            onSaveSignature={(sig) => updateMetaState({ ...meta, signatureDataUrl: sig })}
            onUpdateDocument={handleSaveDoc}
            onUpdateMembers={(next) => updateMetaState({ ...meta, members: next })}
            onOpenBrankasForMember={(memberId) => {
              setSelectedMemberId(memberId);
              selectTab('brankas');
            }}
            onOpenPengingat={() => selectTab('pengingat')}
            onPreviewDoc={setPreviewDoc}
            onNotify={notify}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pdfStudioTool && (
          <PdfStudioModal
            initialTool={pdfStudioTool}
            documents={documents}
            members={meta.members}
            lang={lang}
            onClose={() => setPdfStudioTool(null)}
            onSaveToVault={handleSaveDoc}
            onNotify={notify}
          />
        )}
      </AnimatePresence>

      {/* Feature Tour Overlay */}
      <AnimatePresence>
        {showTour && (
          <OnboardingFlow
            lang={lang}
            tourOnly
            onCloseTour={() => setShowTour(false)}
            onComplete={async () => setShowTour(false)}
          />
        )}
      </AnimatePresence>

      {/* In-App Auto-Update Modal */}
      <AppUpdateModal
        update={availableUpdate}
        lang={lang}
        onClose={() => setAvailableUpdate(null)}
      />

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-[90] rounded-2xl bg-slate-900/90 dark:bg-sky-600/95 backdrop-blur-md text-white px-4 py-2.5 text-xs font-semibold shadow-xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
