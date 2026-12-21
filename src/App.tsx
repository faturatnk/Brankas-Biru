import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { AnimatePresence, LayoutGroup, motion, MotionConfig } from 'motion/react';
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
import { BerandaView } from './components/BerandaView';
import { BrankasView } from './components/BrankasView';
import { ModalPortal } from './components/ModalPortal';
import type { OnboardingResult } from './components/OnboardingFlow';
import { PaketView } from './components/PaketView';
import { PengaturanView } from './components/PengaturanView';
import { PengingatView } from './components/PengingatView';
import { PWAInstallButton } from './components/PWAInstallButton';
import type { ToolKey } from './components/ToolsSheetAndModals';

const AddDocumentModal = lazy(() =>
  import('./components/AddDocumentModal').then((m) => ({ default: m.AddDocumentModal }))
);
const AppUpdateModal = lazy(() =>
  import('./components/AppUpdateModal').then((m) => ({ default: m.AppUpdateModal }))
);
const CamScannerModal = lazy(() =>
  import('./components/CamScannerModal').then((m) => ({ default: m.CamScannerModal }))
);
const DocumentPreviewModal = lazy(() =>
  import('./components/DocumentPreviewModal').then((m) => ({ default: m.DocumentPreviewModal }))
);
const EditDocumentModal = lazy(() =>
  import('./components/EditDocumentModal').then((m) => ({ default: m.EditDocumentModal }))
);
const OnboardingFlow = lazy(() =>
  import('./components/OnboardingFlow').then((m) => ({ default: m.OnboardingFlow }))
);
const PdfStudioModal = lazy(() =>
  import('./components/PdfStudioModal').then((m) => ({ default: m.PdfStudioModal }))
);
const PinLockscreen = lazy(() =>
  import('./components/PinLockscreen').then((m) => ({ default: m.PinLockscreen }))
);
const QuickSearchModal = lazy(() =>
  import('./components/QuickSearchModal').then((m) => ({ default: m.QuickSearchModal }))
);
const ActiveToolModal = lazy(() =>
  import('./components/ToolsSheetAndModals').then((m) => ({ default: m.ActiveToolModal }))
);
const AllToolsSheet = lazy(() =>
  import('./components/ToolsSheetAndModals').then((m) => ({ default: m.AllToolsSheet }))
);
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  AvailableAppUpdate,
  checkForAppUpdate,
  loadUpdateConfig,
  subscribePwaUpdateReady,
} from './utils/appUpdater';
import { dispatchBackHandler, useBackHandler } from './utils/backHandler';
import { saveBlobCrossPlatform } from './utils/nativeDownload';
import { OCRReadResult } from './utils/ocrReader';
import { PdfToolId } from './utils/pdfStudio';
import {
  ActiveTab,
  AppLanguage,
  CustomReminder,
  DocumentPackage,
  FamilyMember,
  resolveAppLanguage,
  resolveSystemLanguage,
  UserProfile,
  VaultDocument,
  VaultSettings,
  WidgetConfig,
} from './types/vault';
import {
  changeVaultPin,
  completeOnboardingSetup,
  disableVaultBiometric,
  enableVaultBiometric,
  ensureVaultInitialized,
  exportEncryptedBackup,
  removeEncryptedDocument,
  resetPinWithSecurityAnswer,
  restoreEncryptedBackup,
  saveEncryptedDocument,
  saveVaultMeta,
  testVaultBiometric,
  togglePinProtection,
  unlockVaultWithBiometric,
  unlockWithoutPin,
  updateSecurityQuestion,
  VaultMetaRecord,
  verifyAndUnlockVault,
} from './utils/storage';
import type { BiometricActionResult, BiometricMethod } from './utils/biometric';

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
  const [editingDoc, setEditingDoc] = useState<VaultDocument | null>(null);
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
  const [showDirectScanner, setShowDirectScanner] = useState(false);
  const [initialScanResult, setInitialScanResult] = useState<{
    pages: string[];
    ocrResult?: OCRReadResult;
    suggestedFilename?: string;
  } | null>(null);
  const [paketCustomTrigger, setPaketCustomTrigger] = useState(0);
  const [pengingatAddTrigger, setPengingatAddTrigger] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<AvailableAppUpdate | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const navDragStartRef = useRef<{ x: number; y: number; lastTab: ActiveTab; lastMoveTs: number } | null>(null);
  const updateCheckedSessionRef = useRef(false);
  const brankasMenuRef = useRef<HTMLDivElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const mobileNavOrder: ActiveTab[] = useMemo(
    () => ['beranda', 'brankas', 'paket', 'pengingat'],
    []
  );

  const activeTabRef = useRef<ActiveTab>(activeTab);
  activeTabRef.current = activeTab;
  const tabHistoryRef = useRef<ActiveTab[]>([]);
  const lastBackExitRef = useRef<number>(0);

  const navigateToTab = useCallback(
    (nextTab: ActiveTab, pushHistory: boolean) => {
      setShowBrankasMenu(false);
      const prevTab = activeTabRef.current;
      if (nextTab === prevTab) return;
      if (pushHistory) {
        const hist = tabHistoryRef.current;
        if (hist[hist.length - 1] !== prevTab) {
          hist.push(prevTab);
          if (hist.length > 12) hist.shift();
        }
      }
      setPaketCustomTrigger(0);
      setPengingatAddTrigger(0);
      const curIdx = mobileNavOrder.indexOf(prevTab);
      const nextIdx = mobileNavOrder.indexOf(nextTab);
      if (curIdx !== -1 && nextIdx !== -1) {
        setTabDirection(nextIdx > curIdx ? 1 : -1);
      } else {
        setTabDirection(nextTab === 'pengaturan' ? 1 : -1);
      }
      setActiveTab(nextTab);
    },
    [mobileNavOrder]
  );

  const selectTab = useCallback(
    (nextTab: ActiveTab) => navigateToTab(nextTab, true),
    [navigateToTab]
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
      navDragStartRef.current = { x: t.clientX, y: t.clientY, lastTab: activeTab, lastMoveTs: 0 };
    },
    [activeTab]
  );

  const handleDockTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const drag = navDragStartRef.current;
      const t = e.touches[0];
      if (!drag || !t) return;
      if (Math.abs(t.clientX - drag.x) < 14) return;
      const now = performance.now();
      if (now - drag.lastMoveTs < 55) return;
      drag.lastMoveTs = now;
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

  // Theme mode (default: Light) + Status bar icon contrast sync on native
  useEffect(() => {
    const theme = meta?.settings.theme || 'light';
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const syncStatusBarContrast = (appIsDark: boolean) => {
      if (!Capacitor.isNativePlatform()) return;
      const darkScreenActive = appIsDark || showDirectScanner;
      SystemBars.setStyle({
        bar: SystemBarType.StatusBar,
        style: darkScreenActive ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
      }).catch(() => {});
    };

    const applyTheme = () => {
      const shouldDark = theme === 'dark' || (theme === 'auto' && media.matches);
      document.documentElement.classList.toggle('dark', shouldDark);
      syncStatusBarContrast(shouldDark);
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [meta?.settings.theme, showDirectScanner]);

  const [systemLang, setSystemLang] = useState<AppLanguage>(() => resolveSystemLanguage());

  useEffect(() => {
    const onLangChange = () => setSystemLang(resolveSystemLanguage());
    window.addEventListener('languagechange', onLangChange);
    return () => window.removeEventListener('languagechange', onLangChange);
  }, []);

  // Auto-check for GitHub APK / PWA updates once per unlock session (never re-fires on meta edits)
  const onboardingDone = Boolean(meta?.onboardingCompleted);
  useEffect(() => {
    if (isLocked) {
      updateCheckedSessionRef.current = false;
      return;
    }
    if (!onboardingDone || updateCheckedSessionRef.current) return;
    updateCheckedSessionRef.current = true;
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
    }, 2200);

    const unsubSw = subscribePwaUpdateReady(() => {
      void runUpdateCheck();
    });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      unsubSw();
    };
  }, [isLocked, onboardingDone]);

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
    let finalMeta = res.meta;
    const resolvedLang = resolveAppLanguage(finalMeta.settings.language);

    if (result.enableBiometric && result.customPin) {
      const bioRes = await enableVaultBiometric({
        masterKeyB64: res.masterKeyB64,
        meta: finalMeta,
        lang: resolvedLang,
      });
      if (bioRes.ok && bioRes.data) {
        finalMeta = bioRes.data;
      } else if (!bioRes.cancelled && bioRes.message) {
        notify(bioRes.message);
      }
    }

    setVaultKey(res.key);
    setMasterKeyB64(res.masterKeyB64);
    metaRef.current = finalMeta;
    setMeta(finalMeta);
    setDocuments(res.documents);
    setIsLocked(false);
    notify(
      resolvedLang === 'id'
        ? finalMeta.settings.biometricEnabled
          ? `Selamat datang, ${finalMeta.profile.nickname}! PIN & biometrik aktif.`
          : `Selamat datang, ${finalMeta.profile.nickname}!`
        : finalMeta.settings.biometricEnabled
        ? `Welcome, ${finalMeta.profile.nickname}! PIN & biometrics enabled.`
        : `Welcome, ${finalMeta.profile.nickname}!`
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

  const handleBiometricUnlock = async (): Promise<{
    ok: boolean;
    cancelled?: boolean;
    message?: string;
  }> => {
    const curLang = resolveAppLanguage(metaRef.current?.settings.language);
    const res = await unlockVaultWithBiometric(curLang);
    if (!res.ok || !res.data) {
      if (res.errorCode === 'key_invalidated') {
        const refreshed = await ensureVaultInitialized();
        metaRef.current = refreshed;
        setMeta(refreshed);
      }
      return { ok: false, cancelled: res.cancelled, message: res.message };
    }
    setVaultKey(res.data.key);
    setMasterKeyB64(res.data.masterKeyB64);
    metaRef.current = res.data.meta;
    setMeta(res.data.meta);
    documentsRef.current = res.data.documents;
    setDocuments(res.data.documents);
    setIsLocked(false);
    notify(
      curLang === 'id'
        ? `Brankas dibuka dengan ${res.data.meta.biometric?.label || 'Biometrik'}`
        : `Vault unlocked with ${res.data.meta.biometric?.label || 'Biometrics'}`
    );
    return { ok: true };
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

  const lang: AppLanguage = useMemo(() => {
    const pref = meta?.settings.language;
    if (pref === 'en') return 'en';
    if (pref === 'id') return 'id';
    return systemLang;
  }, [meta?.settings.language, systemLang]);
  const langRef = useRef<AppLanguage>(lang);
  langRef.current = lang;
  const isLockedRef = useRef(isLocked);
  isLockedRef.current = isLocked;
  const vaultKeyRef = useRef(vaultKey);
  vaultKeyRef.current = vaultKey;
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const documentsRef = useRef(documents);
  documentsRef.current = documents;

  // Register app-level overlays with LIFO back-button stack
  useBackHandler(showBrankasMenu, () => setShowBrankasMenu(false));
  useBackHandler(showAllTools, () => setShowAllTools(false));
  useBackHandler(Boolean(activeTool), () => setActiveTool(null));
  useBackHandler(Boolean(pdfStudioTool), () => setPdfStudioTool(null));
  useBackHandler(showSearch, () => setShowSearch(false));
  useBackHandler(showTrashModal, () => setShowTrashModal(false));
  useBackHandler(showAddDoc, () => {
    setShowAddDoc(false);
    setInitialImportFiles(null);
    setInitialScanResult(null);
  });
  useBackHandler(showDirectScanner, () => setShowDirectScanner(false));
  useBackHandler(Boolean(previewDoc), () => setPreviewDoc(null));
  useBackHandler(showTour, () => setShowTour(false));
  useBackHandler(Boolean(availableUpdate), () => setAvailableUpdate(null));

  // Hardware Back / Swipe-Back handler (Android Capacitor + Web/PWA popstate)
  useEffect(() => {
    const handleBackStep = (): boolean => {
      // 1. Close topmost open modal, dialog, menu, scanner, or fullscreen viewer
      if (dispatchBackHandler()) {
        lastBackExitRef.current = 0;
        return true;
      }

      // 2. If unlocked inside main app and not on Beranda, go back in tab history (or to Beranda)
      const curMeta = metaRef.current;
      const inMainApp = Boolean(curMeta?.onboardingCompleted) && (!isLockedRef.current || !curMeta?.settings.pinEnabled);
      if (inMainApp && activeTabRef.current !== 'beranda') {
        lastBackExitRef.current = 0;
        let prevTab: ActiveTab | undefined;
        while (tabHistoryRef.current.length > 0) {
          const candidate = tabHistoryRef.current.pop();
          if (candidate && candidate !== activeTabRef.current) {
            prevTab = candidate;
            break;
          }
        }
        const target = prevTab || 'beranda';
        if (target === 'beranda') {
          tabHistoryRef.current = [];
        }
        navigateToTab(target, false);
        return true;
      }

      // 3. Root screen: double-back within 2.2s to exit
      const now = Date.now();
      if (now - lastBackExitRef.current < 2200) {
        return false; // Signal exit
      }
      lastBackExitRef.current = now;
      notify(
        langRef.current === 'id'
          ? 'Tekan kembali sekali lagi untuk keluar'
          : 'Press back again to exit'
      );
      return true;
    };

    if (Capacitor.isNativePlatform()) {
      let handle: { remove: () => Promise<void> } | null = null;
      let disposed = false;

      CapacitorApp.addListener('backButton', () => {
        const consumed = handleBackStep();
        if (!consumed) {
          void CapacitorApp.exitApp();
        }
      })
        .then((h) => {
          if (disposed) {
            void h.remove();
          } else {
            handle = h;
          }
        })
        .catch(() => {});

      return () => {
        disposed = true;
        if (handle) {
          void handle.remove();
        }
      };
    }

    // Web / PWA fallback using history guard state
    let allowExit = false;
    window.history.pushState({ brankasGuard: true }, '');
    const onPopState = () => {
      if (allowExit) return;
      const consumed = handleBackStep();
      if (consumed) {
        window.history.pushState({ brankasGuard: true }, '');
      } else {
        allowExit = true;
        window.history.back();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [navigateToTab, notify]);

  const updateMetaState = useCallback(async (nextMeta: VaultMetaRecord) => {
    setMeta(nextMeta);
    await saveVaultMeta(nextMeta);
  }, []);

  const updateMetaFields = useCallback((patch: Partial<VaultMetaRecord>) => {
    setMeta((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      void saveVaultMeta(next);
      return next;
    });
  }, []);

  const handleSaveDoc = useCallback(
    async (doc: VaultDocument) => {
      const key = vaultKeyRef.current;
      const curMeta = metaRef.current;
      if (!key || !curMeta) return;
      await saveEncryptedDocument(doc, key, curMeta.settings.emergencyEnabled);
      setDocuments((prev) => {
        const exists = prev.some((d) => d.id === doc.id);
        return exists ? prev.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...prev];
      });
      notify(`${doc.title} dienkripsi & disimpan`);
    },
    [notify]
  );

  const handleToggleFavorite = useCallback(
    async (doc: VaultDocument) => {
      const key = vaultKeyRef.current;
      const curMeta = metaRef.current;
      if (!key || !curMeta) return;
      const updated: VaultDocument = {
        ...doc,
        isFavorite: !doc.isFavorite,
        updatedAt: new Date().toISOString(),
      };
      await saveEncryptedDocument(updated, key, curMeta.settings.emergencyEnabled);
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
    },
    [lang, notify]
  );

  const handleSoftDeleteDoc = useCallback(
    async (docId: string) => {
      const key = vaultKeyRef.current;
      const curMeta = metaRef.current;
      if (!key || !curMeta) return;
      const target = documentsRef.current.find((d) => d.id === docId);
      if (!target) return;
      const updated: VaultDocument = { ...target, deletedAt: new Date().toISOString() };
      await saveEncryptedDocument(updated, key, curMeta.settings.emergencyEnabled);
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      notify(`${target.title} dipindahkan ke Sampah`);
    },
    [notify]
  );

  const handleRestoreDeletedDoc = useCallback(
    async (docId: string) => {
      const key = vaultKeyRef.current;
      const curMeta = metaRef.current;
      if (!key || !curMeta) return;
      const target = documentsRef.current.find((d) => d.id === docId);
      if (!target) return;
      const updated: VaultDocument = { ...target, deletedAt: undefined };
      await saveEncryptedDocument(updated, key, curMeta.settings.emergencyEnabled);
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      notify(`${target.title} dipulihkan`);
    },
    [notify]
  );

  const handlePermanentDeleteDoc = useCallback(
    async (docId: string) => {
      await removeEncryptedDocument(docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      notify('Dokumen dihapus permanen');
    },
    [notify]
  );

  const handleChangePin = useCallback(
    async (newPin: string) => {
      const curMeta = metaRef.current;
      if (!curMeta || !masterKeyB64) return;
      const { newMeta } = await changeVaultPin(newPin, masterKeyB64, curMeta);
      setMeta(newMeta);
      notify('PIN berhasil diperbarui & diaktifkan');
    },
    [masterKeyB64, notify]
  );

  const handleTogglePinEnabled = useCallback(
    async (enabled: boolean) => {
      const curMeta = metaRef.current;
      if (!curMeta || !masterKeyB64) return;
      const nextMeta = await togglePinProtection(enabled, masterKeyB64, curMeta, false);
      setMeta(nextMeta);
      notify(enabled ? 'Kunci PIN diaktifkan' : 'Kunci PIN dinonaktifkan');
    },
    [masterKeyB64, notify]
  );

  const handleRemovePin = useCallback(async () => {
    const curMeta = metaRef.current;
    if (!curMeta || !masterKeyB64) return;
    const nextMeta = await togglePinProtection(false, masterKeyB64, curMeta, true);
    metaRef.current = nextMeta;
    setMeta(nextMeta);
    notify('PIN berhasil dihapus');
  }, [masterKeyB64, notify]);

  const handleEnableBiometric = useCallback(
    async (preferredMethod?: BiometricMethod): Promise<BiometricActionResult<void>> => {
      const curMeta = metaRef.current;
      const curLang = langRef.current;
      if (!curMeta || !masterKeyB64) {
        return {
          ok: false,
          errorCode: 'failed',
          message:
            curLang === 'id'
              ? 'Brankas belum siap. Coba lagi.'
              : 'Vault not ready. Please try again.',
        };
      }
      const res = await enableVaultBiometric({
        masterKeyB64,
        meta: curMeta,
        lang: curLang,
        preferredMethod,
      });
      if (!res.ok || !res.data) {
        if (!res.cancelled && res.message) {
          notify(res.message);
        }
        return {
          ok: false,
          cancelled: res.cancelled,
          errorCode: res.errorCode,
          message: res.message,
        };
      }
      metaRef.current = res.data;
      setMeta(res.data);
      notify(
        curLang === 'id'
          ? `${res.data.biometric?.label || 'Biometrik'} berhasil diaktifkan`
          : `${res.data.biometric?.label || 'Biometrics'} enabled`
      );
      return { ok: true };
    },
    [masterKeyB64, notify]
  );

  const handleDisableBiometric = useCallback(async () => {
    const curMeta = metaRef.current;
    const curLang = langRef.current;
    if (!curMeta) return;
    const nextMeta = await disableVaultBiometric(curMeta);
    metaRef.current = nextMeta;
    setMeta(nextMeta);
    notify(curLang === 'id' ? 'Kunci biometrik dinonaktifkan' : 'Biometric unlock disabled');
  }, [notify]);

  const handleTestBiometric = useCallback(async (): Promise<BiometricActionResult<void>> => {
    const curMeta = metaRef.current;
    const curLang = langRef.current;
    if (!curMeta) {
      return { ok: false, errorCode: 'not_enrolled' };
    }
    const res = await testVaultBiometric(curMeta, curLang);
    if (res.ok) {
      notify(
        curLang === 'id'
          ? `Biometrik ${curMeta.biometric?.label || ''} berfungsi normal!`
          : `${curMeta.biometric?.label || 'Biometrics'} verified successfully!`
      );
    } else if (!res.cancelled && res.message) {
      notify(res.message);
    }
    return res;
  }, [notify]);

  const handleUpdateSecurityQuestion = useCallback(
    async (question: string, answer: string) => {
      const curMeta = metaRef.current;
      if (!curMeta || !masterKeyB64) return;
      const nextMeta = await updateSecurityQuestion(question, answer, masterKeyB64, curMeta);
      setMeta(nextMeta);
      notify('Pertanyaan keamanan unik disimpan');
    },
    [masterKeyB64, notify]
  );

  const handleExportBackup = useCallback(
    async (
      password: string
    ): Promise<{ ok: boolean; error?: string; cancelled?: boolean }> => {
      const curMeta = metaRef.current;
      if (!curMeta) {
        return { ok: false, error: 'Brankas belum siap. Coba lagi.' };
      }
      try {
        const blob = await exportEncryptedBackup(curMeta, documentsRef.current, password);
        await saveBlobCrossPlatform(
          blob,
          `BrankasBiru_Backup_${new Date().toISOString().split('T')[0]}.brankas`
        );

        const nextMeta: VaultMetaRecord = {
          ...curMeta,
          settings: { ...curMeta.settings, lastBackupAt: new Date().toISOString() },
        };
        await updateMetaState(nextMeta);
        notify('File backup terenkripsi berhasil dibuat');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/cancel/i.test(msg)) {
          return { ok: false, cancelled: true, error: 'Penyimpanan file dibatalkan.' };
        }
        const finalMsg = msg || 'Gagal membuat file backup. Coba lagi.';
        notify(finalMsg);
        return { ok: false, error: finalMsg };
      }
    },
    [notify, updateMetaState]
  );

  const handleRestoreBackup = useCallback(
    async (
      fileText: string,
      password: string
    ): Promise<{ ok: boolean; count?: number; error?: string }> => {
      const key = vaultKeyRef.current;
      const curMeta = metaRef.current;
      if (!key || !curMeta) {
        return { ok: false, error: 'Brankas belum terbuka. Silakan buka kunci terlebih dahulu.' };
      }
      try {
        const res = await restoreEncryptedBackup(fileText, password, key, curMeta);
        metaRef.current = res.meta;
        documentsRef.current = res.documents;
        setMeta(res.meta);
        setDocuments(res.documents);

        const parts = [`${res.summary.docCount} dokumen`];
        if (res.summary.memberCount > 0) parts.push(`${res.summary.memberCount} keluarga`);
        if (res.summary.packageCount > 0) parts.push(`${res.summary.packageCount} paket`);
        if (res.summary.reminderCount > 0) parts.push(`${res.summary.reminderCount} pengingat`);
        if (res.summary.hasSignature) parts.push('tanda tangan');
        parts.push('profil & pengaturan');
        notify(`Dipulihkan: ${parts.join(', ')}`);
        return { ok: true, count: res.summary.docCount };
      } catch (err) {
        const finalMsg =
          err instanceof Error && err.message
            ? err.message
            : 'Kata sandi backup salah atau file tidak valid.';
        notify(finalMsg);
        return { ok: false, error: finalMsg };
      }
    },
    [notify]
  );

  const handleOpenBackup = useCallback(() => {
    setSettingsSubModal('backup');
    selectTab('pengaturan');
  }, [selectTab]);

  const handleOpenAllTools = useCallback(() => setShowAllTools(true), []);
  const handleOpenTool = useCallback((tool: ToolKey) => setActiveTool(tool), []);
  const handleOpenPdfTool = useCallback((pdfTool: PdfToolId) => setPdfStudioTool(pdfTool), []);
  const handleOpenAddDoc = useCallback(() => setShowAddDoc(true), []);
  const handleOpenFamily = useCallback(() => setActiveTool('family'), []);
  const handleOpenWidgetSettings = useCallback(() => {
    setSettingsSubModal('widgets');
    selectTab('pengaturan');
  }, [selectTab]);
  const handleClearInitialSubModal = useCallback(() => setSettingsSubModal(null), []);
  const handleUpdatePackages = useCallback(
    (next: DocumentPackage[]) => updateMetaFields({ packages: next }),
    [updateMetaFields]
  );
  const handleUpdateReminders = useCallback(
    (next: CustomReminder[]) => updateMetaFields({ reminders: next }),
    [updateMetaFields]
  );
  const handleUpdateProfile = useCallback(
    (next: UserProfile) => updateMetaFields({ profile: next }),
    [updateMetaFields]
  );
  const handleUpdateSettings = useCallback(
    (next: VaultSettings) => updateMetaFields({ settings: next }),
    [updateMetaFields]
  );
  const handleUpdateMembers = useCallback(
    (next: FamilyMember[]) => updateMetaFields({ members: next }),
    [updateMetaFields]
  );
  const handleUpdateWidgets = useCallback(
    (next: WidgetConfig[]) => updateMetaFields({ widgets: next }),
    [updateMetaFields]
  );
  const handleLockNow = useCallback(() => setIsLocked(true), []);
  const handleStartTour = useCallback(() => setShowTour(true), []);
  const handleTriggerAppUpdate = useCallback((u: AvailableAppUpdate) => setAvailableUpdate(u), []);

  const deletedDocs = useMemo(() => documents.filter((d) => Boolean(d.deletedAt)), [documents]);

  const formattedToday = useMemo(() => {
    return new Date().toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  }, [lang]);

  const bootFallback = (
    <div className="min-h-[100dvh] pt-[var(--safe-top)] pb-[var(--safe-bottom)] flex items-center justify-center bg-[#F2F6FC] dark:bg-[#070D19]">
      <div className="h-10 w-10 rounded-full border-3 border-sky-600 border-t-transparent animate-spin" />
    </div>
  );

  const toastNode = (
    <ModalPortal>
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-[calc(var(--safe-top)+0.75rem)] left-1/2 -translate-x-1/2 z-[90] max-w-[calc(100vw-2rem)] rounded-2xl bg-slate-900 dark:bg-sky-600 text-white px-4 py-2.5 text-xs font-semibold shadow-xl text-center"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </ModalPortal>
  );

  if (isBooting || !meta) {
    return bootFallback;
  }

  if (!meta.onboardingCompleted) {
    return (
      <Suspense fallback={bootFallback}>
        <OnboardingFlow
          lang={lang}
          initialNickname={meta.profile.nickname}
          initialFullName={meta.profile.fullName}
          onComplete={handleCompleteOnboarding}
        />
        {toastNode}
      </Suspense>
    );
  }

  if (isLocked && meta.settings.pinEnabled) {
    return (
      <Suspense fallback={bootFallback}>
        <PinLockscreen
          isDefaultPin={meta.isDefaultPin}
          biometricEnabled={meta.settings.biometricEnabled && Boolean(meta.biometric)}
          biometricLabel={meta.biometric?.label}
          biometricMethod={meta.biometric?.method}
          biometricKind={meta.biometric?.kind}
          biometricIconPreference={meta.settings.biometricIconPreference}
          biometricAutoPrompt={meta.settings.biometricAutoPrompt}
          emergencyEnabled={meta.settings.emergencyEnabled}
          securityQuestion={meta.securityQuestion}
          isDefaultSecurityAnswer={meta.isDefaultSecurityAnswer}
          lang={lang}
          onUnlockWithPin={handleUnlockWithPin}
          onBiometricUnlock={handleBiometricUnlock}
          onResetPinWithAnswer={handleResetPinWithAnswer}
        />
        {toastNode}
      </Suspense>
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
    <MotionConfig reducedMotion="user">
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
                onClick={() => setShowDirectScanner(true)}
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
        <div className="flex-1 flex flex-col min-w-0 pb-[calc(var(--safe-bottom)+7rem)] lg:pb-10">
          {/* Compact Top Header */}
          <header
            className={`px-4 sm:px-6 lg:px-8 pt-[calc(var(--safe-top)+1rem)] sm:pt-[calc(var(--safe-top)+1.5rem)] flex items-center justify-between gap-3 z-20 transition-colors ${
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
                    {meta.profile.nickname
                      ? lang === 'id'
                        ? `Halo, ${meta.profile.nickname}`
                        : `Hello, ${meta.profile.nickname}`
                      : lang === 'id'
                      ? 'Halo!'
                      : 'Hello!'}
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

          {/* Tab Content with Instant Non-Blocking Directional Slide */}
          <main
            onTouchStart={handleMainTouchStart}
            onTouchEnd={handleMainTouchEnd}
            className="flex-1 px-4 sm:px-6 lg:px-8 pt-4 overflow-x-hidden"
          >
            <motion.div
              key={activeTab}
              initial={{ opacity: 0.96, x: tabDirection * 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.1, ease: [0.16, 1, 0.3, 1] }}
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
                  onNavigateTab={selectTab}
                  onOpenBackup={handleOpenBackup}
                  onOpenAllTools={handleOpenAllTools}
                  onOpenTool={handleOpenTool}
                  onOpenPdfTool={handleOpenPdfTool}
                  onPreviewDoc={setPreviewDoc}
                  onOpenAddDoc={handleOpenAddDoc}
                  onOpenWidgetSettings={handleOpenWidgetSettings}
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
                  onEditDoc={setEditingDoc}
                  onOpenAddDoc={handleOpenAddDoc}
                  onOpenFamily={handleOpenFamily}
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
                  onUpdatePackages={handleUpdatePackages}
                  onNotify={notify}
                />
              )}

              {activeTab === 'pengingat' && (
                <PengingatView
                  documents={documents}
                  reminders={meta.reminders}
                  lang={lang}
                  openAddTrigger={pengingatAddTrigger}
                  onUpdateReminders={handleUpdateReminders}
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
                  biometricLabel={meta.biometric?.label}
                  biometricMethod={meta.biometric?.method}
                  biometricKind={meta.biometric?.kind}
                  securityQuestion={meta.securityQuestion}
                  isDefaultSecurityAnswer={meta.isDefaultSecurityAnswer}
                  initialSubModal={settingsSubModal}
                  onClearInitialSubModal={handleClearInitialSubModal}
                  onUpdateProfile={handleUpdateProfile}
                  onUpdateSettings={handleUpdateSettings}
                  onUpdateMembers={handleUpdateMembers}
                  onUpdateWidgets={handleUpdateWidgets}
                  onChangePin={handleChangePin}
                  onTogglePinEnabled={handleTogglePinEnabled}
                  onRemovePin={handleRemovePin}
                  onEnableBiometric={handleEnableBiometric}
                  onDisableBiometric={handleDisableBiometric}
                  onTestBiometric={handleTestBiometric}
                  onUpdateSecurityQuestion={handleUpdateSecurityQuestion}
                  onResetPinWithAnswer={handleResetPinWithAnswer}
                  onLockNow={handleLockNow}
                  onExportBackup={handleExportBackup}
                  onRestoreBackup={handleRestoreBackup}
                  onRestoreDeletedDoc={handleRestoreDeletedDoc}
                  onPermanentDeleteDoc={handlePermanentDeleteDoc}
                  onStartTour={handleStartTour}
                  onTriggerAppUpdate={handleTriggerAppUpdate}
                  onNotify={notify}
                />
              )}
            </motion.div>
          </main>
        </div>
      </div>

      {/* Mobile Floating Pill Dock (Slideable between menus + Prominent Center Scan Button) */}
      <nav className="lg:hidden fixed bottom-[calc(var(--safe-bottom)+0.75rem)] left-2.5 right-2.5 z-30 pointer-events-none flex justify-center overflow-visible">
        <LayoutGroup id="mobile-nav">
          <div
            onTouchStart={handleDockTouchStart}
            onTouchMove={handleDockTouchMove}
            onTouchEnd={handleDockTouchEnd}
            className="pointer-events-auto w-full max-w-[430px] rounded-full bg-white/97 dark:bg-slate-900/97 border border-slate-200/90 dark:border-slate-700/70 px-1.5 py-1.5 flex items-center justify-between gap-0.5 shadow-lg overflow-visible touch-pan-y select-none"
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
                  className={`relative flex-1 min-w-0 min-h-[48px] px-0.5 py-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    active
                      ? 'text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-sky-500/10'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-nav-pill"
                      transition={{ type: 'spring', stiffness: 620, damping: 42 }}
                      className="absolute inset-0 rounded-full bg-sky-600 shadow-sm shadow-sky-600/25"
                    />
                  )}
                  <Icon className="relative z-10 w-[18px] h-[18px] shrink-0" />
                  <span className="relative z-10 text-[10px] font-semibold tracking-[-0.01em] leading-[1.35] whitespace-nowrap">
                    {item.label}
                  </span>
                </button>
              );
            })}

            {/* Center Prominent Scan Button */}
            <button
              type="button"
              onClick={() => setShowDirectScanner(true)}
              aria-label="Pindai atau tambah dokumen"
              className="relative z-10 h-[60px] w-[60px] -mt-4 shrink-0 mx-0.5 rounded-full bg-gradient-to-br from-sky-500 via-sky-600 to-blue-700 text-white shadow-lg shadow-sky-600/35 ring-4 ring-white dark:ring-slate-900 flex items-center justify-center active:scale-92 transition-transform duration-100"
            >
              <ScanLine className="w-7 h-7" />
            </button>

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
                  className={`relative flex-1 min-w-0 min-h-[48px] px-0.5 py-1.5 rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    active
                      ? 'text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-sky-500/10'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-nav-pill"
                      transition={{ type: 'spring', stiffness: 620, damping: 42 }}
                      className="absolute inset-0 rounded-full bg-sky-600 shadow-sm shadow-sky-600/25"
                    />
                  )}
                  <Icon className="relative z-10 w-[18px] h-[18px] shrink-0" />
                  <span className="relative z-10 text-[10px] font-semibold tracking-[-0.01em] leading-[1.35] whitespace-nowrap">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </LayoutGroup>
      </nav>

      {/* Modals (Code-Split Lazy Chunks) */}
      <Suspense fallback={null}>
        <AnimatePresence>
          {previewDoc && (
            <DocumentPreviewModal
              doc={previewDoc}
              members={meta.members}
              lang={lang}
              onClose={() => setPreviewDoc(null)}
              onEditDoc={(d) => setEditingDoc(d)}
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
          {editingDoc && (
            <EditDocumentModal
              doc={editingDoc}
              members={meta.members}
              lang={lang}
              onClose={() => setEditingDoc(null)}
              onSave={async (updated) => {
                await handleSaveDoc(updated);
                setPreviewDoc((prev) => (prev && prev.id === updated.id ? updated : prev));
              }}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showDirectScanner && (
            <CamScannerModal
              lang={lang}
              smartCamera={meta.settings.smartCamera}
              onClose={() => setShowDirectScanner(false)}
              onComplete={(res) => {
                setShowDirectScanner(false);
                setInitialScanResult(res);
                setShowAddDoc(true);
              }}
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
              initialScanResult={initialScanResult}
              onConsumeInitialScanResult={() => setInitialScanResult(null)}
              onClose={() => {
                setShowAddDoc(false);
                setInitialImportFiles(null);
                setInitialScanResult(null);
              }}
              onSaveDocument={handleSaveDoc}
            />
          )}
        </AnimatePresence>
      </Suspense>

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
              className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 pt-[calc(var(--safe-top)+0.75rem)] pb-[calc(var(--safe-bottom)+0.75rem)] px-3 sm:px-4"
            >
              <motion.div
                initial={{ y: 20, opacity: 0, scale: 0.97 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 20, opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-lg max-h-full rounded-3xl softglass-elevated flex flex-col overflow-hidden"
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
                                loading="lazy"
                                decoding="async"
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

      <Suspense fallback={null}>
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
              onSaveSignature={(sig) => updateMetaFields({ signatureDataUrl: sig })}
              onUpdateDocument={handleSaveDoc}
              onUpdateMembers={(next) => updateMetaFields({ members: next })}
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

        {/* In-App Auto-Update Modal (only load lazy chunk when update exists) */}
        {availableUpdate && (
          <AppUpdateModal
            update={availableUpdate}
            lang={lang}
            onClose={() => setAvailableUpdate(null)}
          />
        )}
      </Suspense>

      {/* Toast Notification */}
      {toastNode}
    </div>
    </MotionConfig>
  );
}
