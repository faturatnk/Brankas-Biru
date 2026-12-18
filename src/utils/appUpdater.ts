import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface ApkDownloadProgress {
  progress: number;
  receivedBytes: number;
  totalBytes: number;
}

interface ApkInstallerNativePlugin {
  downloadAndInstallApk(options: {
    url: string;
    fileName?: string;
    token?: string;
  }): Promise<{
    installLaunched: boolean;
    needsInstallPermission: boolean;
    fileName: string;
  }>;
  installDownloadedApk(options: { fileName?: string }): Promise<{
    installLaunched: boolean;
    needsInstallPermission: boolean;
  }>;
  getInstalledApkInfo(): Promise<{
    versionCode: number;
    versionName: string;
    isDebuggable: boolean;
  }>;
  canRequestPackageInstalls(): Promise<{ allowed: boolean }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (data: ApkDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const ApkInstaller = registerPlugin<ApkInstallerNativePlugin>('ApkInstaller');

const UPDATE_CONFIG_STORAGE_KEY = 'brankasbiru_update_config_v1';
const DISMISSED_UPDATE_KEY = 'brankasbiru_dismissed_update_v1';

export interface AppUpdateConfig {
  githubRepo: string; // e.g. "faturatnk/BrankasBiru"
  githubToken?: string; // optional PAT for private repos
  autoCheck: boolean;
}

export interface AvailableAppUpdate {
  source: 'github-apk' | 'pwa-sw';
  latestVersion: string;
  buildNumber: number;
  releaseTitle: string;
  releaseNotes: string;
  publishedAt?: string;
  apkDownloadUrl?: string;
  apkAssetApiUrl?: string;
  apkFileName?: string;
  apkSizeBytes?: number;
  releasePageUrl?: string;
}

export const CURRENT_APP_VERSION: string =
  import.meta.env.VITE_APP_VERSION || '1.0.0';

export const CURRENT_BUILD_NUMBER: number = (() => {
  const raw = Number(import.meta.env.VITE_BUILD_NUMBER || '0');
  return Number.isFinite(raw) ? raw : 0;
})();

const DEFAULT_GITHUB_REPO: string =
  import.meta.env.VITE_GITHUB_REPO || '';

let swNeedRefreshHandler: ((reloadPage?: boolean) => Promise<void>) | null = null;
const swListeners = new Set<() => void>();

export function registerPwaUpdateTrigger(
  triggerFn: (reloadPage?: boolean) => Promise<void>
): void {
  swNeedRefreshHandler = triggerFn;
  swListeners.forEach((cb) => cb());
}

export function subscribePwaUpdateReady(cb: () => void): () => void {
  swListeners.add(cb);
  if (swNeedRefreshHandler) cb();
  return () => {
    swListeners.delete(cb);
  };
}

export function hasPendingPwaUpdate(): boolean {
  return Boolean(swNeedRefreshHandler);
}

export async function applyPendingPwaUpdate(): Promise<void> {
  if (swNeedRefreshHandler) {
    await swNeedRefreshHandler(true);
  } else {
    window.location.reload();
  }
}

export function loadUpdateConfig(): AppUpdateConfig {
  try {
    const raw = localStorage.getItem(UPDATE_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppUpdateConfig>;
      return {
        githubRepo: (parsed.githubRepo || DEFAULT_GITHUB_REPO || '').trim(),
        githubToken: parsed.githubToken || '',
        autoCheck: parsed.autoCheck !== false,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    githubRepo: DEFAULT_GITHUB_REPO,
    githubToken: '',
    autoCheck: true,
  };
}

export function saveUpdateConfig(cfg: AppUpdateConfig): void {
  try {
    localStorage.setItem(
      UPDATE_CONFIG_STORAGE_KEY,
      JSON.stringify({
        githubRepo: cfg.githubRepo.trim(),
        githubToken: cfg.githubToken?.trim() || '',
        autoCheck: cfg.autoCheck,
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function markUpdateDismissed(versionKey: string): void {
  try {
    sessionStorage.setItem(DISMISSED_UPDATE_KEY, versionKey);
  } catch {
    // ignore
  }
}

export function isUpdateDismissed(versionKey: string): boolean {
  try {
    return sessionStorage.getItem(DISMISSED_UPDATE_KEY) === versionKey;
  } catch {
    return false;
  }
}

export function isNativeAndroidApk(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

function parseVersionNumbers(versionStr: string): number[] {
  const clean = versionStr.replace(/^[^\d]*/, '');
  const parts = clean.split('.').map((n) => parseInt(n.replace(/\D/g, ''), 10) || 0);
  return parts;
}

export function extractBuildNumberFromText(text: string): number {
  const buildMatch = text.match(/build[-_\s#]+(\d+)/i);
  if (buildMatch) {
    const num = parseInt(buildMatch[1], 10);
    if (Number.isFinite(num) && num > 0) return num;
  }
  const legacyMatch = text.match(/v?1\.0\.(\d+)/i);
  if (legacyMatch) {
    const num = parseInt(legacyMatch[1], 10);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return 0;
}

function isRemoteVersionNewer(
  remoteVersion: string,
  remoteBuildNumber: number,
  currentBuildOverride?: number
): boolean {
  const effectiveCurrentBuild =
    currentBuildOverride && currentBuildOverride > 0
      ? currentBuildOverride
      : CURRENT_BUILD_NUMBER;
  if (remoteBuildNumber > 0 && effectiveCurrentBuild > 0) {
    return remoteBuildNumber > effectiveCurrentBuild;
  }
  if (remoteBuildNumber > 0 && effectiveCurrentBuild === 0) {
    return true;
  }
  const rParts = parseVersionNumbers(remoteVersion);
  const cParts = parseVersionNumbers(CURRENT_APP_VERSION);
  const maxLen = Math.max(rParts.length, cParts.length);
  for (let i = 0; i < maxLen; i++) {
    const r = rParts[i] || 0;
    const c = cParts[i] || 0;
    if (r > c) return true;
    if (r < c) return false;
  }
  return false;
}

interface GitHubReleaseAsset {
  id: number;
  name: string;
  url: string;
  browser_download_url: string;
  size: number;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

export async function checkForAppUpdate(opts?: {
  ignoreDismissed?: boolean;
  configOverride?: AppUpdateConfig;
}): Promise<{ update: AvailableAppUpdate | null; error?: string }> {
  // 1. If Web/PWA has a waiting Service Worker update, prioritize it when not in native APK
  if (!isNativeAndroidApk() && hasPendingPwaUpdate()) {
    const pwaKey = `pwa-${Date.now()}`;
    return {
      update: {
        source: 'pwa-sw',
        latestVersion: 'Terbaru',
        buildNumber: CURRENT_BUILD_NUMBER + 1,
        releaseTitle: 'Pembaruan Web App Tersedia',
        releaseNotes: 'Versi terbaru BrankasBiru sudah siap dipasang langsung di aplikasi.',
      },
      ...(isUpdateDismissed(pwaKey) ? {} : {}),
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { update: null, error: 'offline' };
  }

  const cfg = opts?.configOverride || loadUpdateConfig();
  const repo = cfg.githubRepo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/+$/, '');

  if (!repo || !repo.includes('/')) {
    return { update: null };
  }

  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
    };
    if (cfg.githubToken?.trim()) {
      headers.Authorization = `Bearer ${cfg.githubToken.trim()}`;
    }

    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers,
      cache: 'no-store',
    });

    if (res.status === 404) {
      return {
        update: null,
        error: cfg.githubToken?.trim()
          ? 'Rilis latest belum ditemukan di repositori ini.'
          : 'Repositori bersifat privat atau rilis latest belum tersedia. Isi token akses atau ubah rilis menjadi publik.',
      };
    }
    if (!res.ok) {
      return { update: null, error: `Gagal memeriksa update (HTTP ${res.status})` };
    }

    let installedInfo: { versionCode: number; versionName: string; isDebuggable: boolean } | null =
      null;
    if (isNativeAndroidApk()) {
      try {
        installedInfo = await ApkInstaller.getInstalledApkInfo();
      } catch {
        // Older APK builds before getInstalledApkInfo was added
      }
    }

    const data = (await res.json()) as GitHubReleaseResponse;
    const assets = data.assets || [];
    const apkAsset =
      installedInfo?.isDebuggable === true
        ? assets.find((a) => /debug\.apk$/i.test(a.name)) ||
          assets.find((a) => /\.apk$/i.test(a.name))
        : installedInfo?.isDebuggable === false
        ? assets.find((a) => /release\.apk$/i.test(a.name)) ||
          assets.find((a) => /\.apk$/i.test(a.name))
        : assets.find((a) => /release\.apk$/i.test(a.name)) ||
          assets.find((a) => /\.apk$/i.test(a.name));

    const versionFromTitle = data.name || data.tag_name || '';
    const buildNum = extractBuildNumberFromText(`${versionFromTitle} ${data.body || ''}`);
    const latestVersionMatch = versionFromTitle.match(/v?(\d+\.\d+\.\d+)/);
    const latestVersion = latestVersionMatch
      ? latestVersionMatch[1]
      : buildNum > 0
      ? `1.0.${buildNum}`
      : data.tag_name || 'Terbaru';

    const newer = isRemoteVersionNewer(latestVersion, buildNum, installedInfo?.versionCode);
    if (!newer) {
      return { update: null };
    }

    const dismissKey = `${latestVersion}-${buildNum}`;
    if (!opts?.ignoreDismissed && isUpdateDismissed(dismissKey)) {
      return { update: null };
    }

    return {
      update: {
        source: 'github-apk',
        latestVersion,
        buildNumber: buildNum,
        releaseTitle: data.name || `BrankasBiru v${latestVersion}`,
        releaseNotes:
          (data.body || '').trim() ||
          'Pembaruan aplikasi terbaru tersedia dari GitHub.',
        publishedAt: data.published_at,
        apkDownloadUrl: apkAsset?.browser_download_url,
        apkAssetApiUrl: apkAsset?.url,
        apkFileName: apkAsset?.name || `BrankasBiru-v${latestVersion}.apk`,
        apkSizeBytes: apkAsset?.size,
        releasePageUrl: data.html_url,
      },
    };
  } catch {
    return { update: null, error: 'Tidak dapat terhubung ke GitHub untuk memeriksa pembaruan.' };
  }
}

export async function downloadAndInstallInAppUpdate(
  update: AvailableAppUpdate,
  onProgress: (p: ApkDownloadProgress) => void
): Promise<{
  status: 'installed-launched' | 'needs-permission' | 'reloaded' | 'fallback-browser';
  fileName?: string;
}> {
  if (update.source === 'pwa-sw') {
    onProgress({ progress: 50, receivedBytes: 0, totalBytes: 0 });
    await applyPendingPwaUpdate();
    onProgress({ progress: 100, receivedBytes: 0, totalBytes: 0 });
    return { status: 'reloaded' };
  }

  const cfg = loadUpdateConfig();
  const hasToken = Boolean(cfg.githubToken?.trim());
  const targetUrl =
    hasToken && update.apkAssetApiUrl ? update.apkAssetApiUrl : update.apkDownloadUrl;

  if (!targetUrl) {
    throw new Error('Berkas APK belum tersedia pada rilis ini.');
  }

  if (isNativeAndroidApk()) {
    const fileName = update.apkFileName || 'BrankasBiru-update.apk';
    const listener = await ApkInstaller.addListener('downloadProgress', (ev) => {
      onProgress(ev);
    });
    try {
      const result = await ApkInstaller.downloadAndInstallApk({
        url: targetUrl,
        fileName,
        token: cfg.githubToken?.trim() || '',
      });
      if (result.needsInstallPermission) {
        return { status: 'needs-permission', fileName: result.fileName || fileName };
      }
      return { status: 'installed-launched', fileName: result.fileName || fileName };
    } finally {
      await listener.remove();
    }
  }

  // Browser / PWA fallback: stream download with progress bar right inside the app, then trigger save
  const headers: Record<string, string> = {};
  if (hasToken && update.apkAssetApiUrl) {
    headers.Authorization = `Bearer ${cfg.githubToken!.trim()}`;
    headers.Accept = 'application/octet-stream';
  }
  const response = await fetch(targetUrl, { headers });
  if (!response.ok) {
    throw new Error(`Gagal mengunduh APK (HTTP ${response.status})`);
  }

  const totalBytes = Number(response.headers.get('content-length') || update.apkSizeBytes || 0);
  const reader = response.body?.getReader();

  if (reader) {
    const chunks: Uint8Array[] = [];
    let receivedBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        receivedBytes += value.length;
        const progress =
          totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 50;
        onProgress({ progress, receivedBytes, totalBytes });
      }
    }
    onProgress({ progress: 100, receivedBytes, totalBytes: totalBytes || receivedBytes });
    const blobParts = chunks.map((c) => new Uint8Array(c));
    const blob = new Blob(blobParts, { type: 'application/vnd.android.package-archive' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = update.apkFileName || 'BrankasBiru-debug.apk';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { status: 'fallback-browser', fileName: a.download };
  }

  const blob = await response.blob();
  onProgress({ progress: 100, receivedBytes: blob.size, totalBytes: blob.size });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = update.apkFileName || 'BrankasBiru-debug.apk';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { status: 'fallback-browser', fileName: a.download };
}

export async function retryInstallDownloadedApk(
  fileName = 'BrankasBiru-update.apk'
): Promise<'installed-launched' | 'needs-permission'> {
  if (!isNativeAndroidApk()) return 'needs-permission';
  const res = await ApkInstaller.installDownloadedApk({ fileName });
  return res.needsInstallPermission ? 'needs-permission' : 'installed-launched';
}

export async function checkNativeInstallPermissionAllowed(): Promise<boolean> {
  if (!isNativeAndroidApk()) return false;
  try {
    const res = await ApkInstaller.canRequestPackageInstalls();
    return Boolean(res.allowed);
  } catch {
    return false;
  }
}
