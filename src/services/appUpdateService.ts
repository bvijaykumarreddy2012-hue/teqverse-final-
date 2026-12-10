/**
 * TEQVERSE School Management ERP - App Update & Release Manifest Service
 * Manages version manifest retrieval, update detection, strict SHA-256 verification,
 * native Android in-place APK upgrades (via TeqverseAppUpdater Capacitor plugin),
 * and non-disruptive Web build refresh preserving active authentication sessions.
 */
import { APP_VERSION, ReleaseLifecycleState } from '../version';
import { apiClient } from './apiClient';

export interface ReleaseManifest {
  appName: string;
  appId: string;
  versionName: string;
  versionCode: number;
  apiCompatVersion?: string;
  minSupportedVersionCode?: number;
  schemaVersion?: number;
  sourceCommit?: string;
  buildTimestamp?: string;
  releaseState?: ReleaseLifecycleState;
  releaseDate: string;
  downloadUrl: string;
  fileSizeBytes: number;
  fileSizeMb: string;
  minSdkVersion: number;
  minAndroidVersion: string;
  targetSdkVersion: number;
  sha256Checksum: string;
  signingKeyType: string;
  windowsSetupUrl?: string;
  windowsSetupSizeBytes?: number;
  windowsSetupSizeMb?: string;
  windowsSetupSha256?: string;
  windowsZipUrl?: string;
  windowsZipSizeBytes?: number;
  windowsZipSizeMb?: string;
  windowsZipSha256?: string;
  publisher: string;
  releaseNotes: string[];
  entitlementRequirement: string;
  rollbackSupported: boolean;
  previousVersions?: Array<{
    versionName: string;
    versionCode: number;
    releaseDate: string;
    downloadUrl: string;
  }>;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  isCompatible: boolean;
  forceUpdate: boolean;
  currentVersionCode: number;
  latestVersionCode: number;
  currentVersionName: string;
  latestVersionName: string;
  platform: 'android' | 'web';
  installedPackageName: string;
  canRequestPackageInstalls?: boolean;
  sourceCommit?: string;
  releaseState?: ReleaseLifecycleState;
  manifest: ReleaseManifest | null;
  error?: string;
}

export interface InstalledNativeAppInfo {
  packageName: string;
  versionName: string;
  versionCode: number;
  canRequestPackageInstalls: boolean;
  sdkInt?: number;
}

export interface ApkDownloadProgressEvent {
  stage: 'DOWNLOADING' | 'VERIFYING' | 'INSTALLING';
  percent: number;
  bytesDownloaded: number;
  totalBytes: number;
}

export interface NativeApkInstallResult {
  status: 'INSTALLER_LAUNCHED' | 'PERMISSION_REQUIRED';
  requiresPermission: boolean;
  verifiedSha256: string;
}

export interface WebBuildUpdateCheck {
  hasNewWebVersion: boolean;
  runningVersionName: string;
  runningVersionCode: number;
  serverVersionName: string;
  serverVersionCode: number;
  serverBuildTimestamp?: string;
}

interface TeqverseAppUpdaterBridge {
  getInstalledAppInfo: () => Promise<InstalledNativeAppInfo>;
  openInstallPermissionSettings: () => Promise<{ opened: boolean }>;
  downloadAndInstallApk: (opts: {
    downloadUrl: string;
    expectedSha256: string;
  }) => Promise<NativeApkInstallResult>;
  installCachedApk: (opts: {
    expectedSha256: string;
  }) => Promise<NativeApkInstallResult>;
  addListener?: (
    eventName: 'downloadProgress',
    listenerFunc: (event: ApkDownloadProgressEvent) => void
  ) => Promise<{ remove: () => Promise<void> }>;
}

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/i;

export const CURRENT_APP_VERSION = {
  versionName: APP_VERSION.versionName,
  versionCode: APP_VERSION.versionCode,
  apiCompatVersion: APP_VERSION.apiCompatVersion,
  sourceCommit: APP_VERSION.sourceCommit
};

function getNativeUpdaterPlugin(): TeqverseAppUpdaterBridge | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as any).Capacitor;
  if (!cap) return null;
  const plugin = cap.Plugins?.TeqverseAppUpdater;
  return plugin && typeof plugin.getInstalledAppInfo === 'function' ? plugin : null;
}

export function isCapacitorAndroid(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (!cap) return false;
  if (typeof cap.getPlatform === 'function') {
    return cap.getPlatform() === 'android';
  }
  return Boolean(cap.isNativePlatform?.() && /android/i.test(navigator.userAgent));
}

export async function getInstalledNativeAppInfo(): Promise<InstalledNativeAppInfo | null> {
  const plugin = getNativeUpdaterPlugin();
  if (!plugin) return null;
  try {
    return await plugin.getInstalledAppInfo();
  } catch {
    return null;
  }
}

export async function openAndroidInstallPermissionSettings(): Promise<boolean> {
  const plugin = getNativeUpdaterPlugin();
  if (!plugin) return false;
  const res = await plugin.openInstallPermissionSettings();
  return Boolean(res?.opened);
}

export function resolveAbsoluteDownloadUrl(downloadUrl: string): string {
  const trimmed = String(downloadUrl || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const baseUrl = apiClient.getBaseUrl();
  if (baseUrl) {
    return `${baseUrl.replace(/\/+$/, '')}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
  }
  return trimmed;
}

/**
 * Triggers verified native Android in-place APK download + SHA-256 verification + FileProvider installer.
 * Preserves existing application data, database, and login session without uninstalling.
 */
export async function downloadAndInstallAndroidApk(
  manifest: ReleaseManifest,
  onProgress?: (evt: ApkDownloadProgressEvent) => void
): Promise<NativeApkInstallResult> {
  const plugin = getNativeUpdaterPlugin();
  if (!plugin) {
    throw new Error('Native Android in-place updater is only available inside the installed TEQVERSE Android APK.');
  }
  const sha = String(manifest.sha256Checksum || '').trim();
  if (!SHA256_HEX_REGEX.test(sha)) {
    throw new Error('Release manifest is missing a valid SHA-256 checksum. Update blocked for security.');
  }

  let listenerHandle: { remove: () => Promise<void> } | null = null;
  if (onProgress && typeof plugin.addListener === 'function') {
    listenerHandle = await plugin.addListener('downloadProgress', onProgress);
  }

  try {
    const resolvedUrl = resolveAbsoluteDownloadUrl(manifest.downloadUrl);
    return await plugin.downloadAndInstallApk({
      downloadUrl: resolvedUrl,
      expectedSha256: sha
    });
  } finally {
    if (listenerHandle) {
      await listenerHandle.remove().catch(() => undefined);
    }
  }
}

/**
 * Installs a previously downloaded and verified cached APK after the user grants
 * Android "Install unknown apps" permission.
 */
export async function installCachedAndroidApk(manifest: ReleaseManifest): Promise<NativeApkInstallResult> {
  const plugin = getNativeUpdaterPlugin();
  if (!plugin) {
    throw new Error('Native Android updater plugin unavailable.');
  }
  const sha = String(manifest.sha256Checksum || '').trim();
  if (!SHA256_HEX_REGEX.test(sha)) {
    throw new Error('Invalid SHA-256 checksum in release manifest.');
  }
  return plugin.installCachedApk({ expectedSha256: sha });
}

/**
 * Fetches the authoritative release manifest from /api/downloads/manifest or /release-manifest.json.
 * Only treats a release as eligible when releaseState is omitted or 'RELEASED'.
 */
export async function fetchReleaseManifest(): Promise<ReleaseManifest | null> {
  const baseUrl = apiClient.getBaseUrl();
  const candidateUrls = [
    `${baseUrl}/api/downloads/manifest`,
    `${baseUrl}/release-manifest.json`,
    '/release-manifest.json'
  ];

  const uniqueUrls = Array.from(new Set(candidateUrls));

  for (const url of uniqueUrls) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && ct.includes('application/json')) {
        const raw = await res.json();
        if (raw && raw.versionName && typeof raw.versionCode === 'number') {
          const manifest: ReleaseManifest = {
            appName: raw.appName || APP_VERSION.appName,
            appId: raw.appId || APP_VERSION.appId,
            versionName: raw.versionName,
            versionCode: Number(raw.versionCode),
            apiCompatVersion: raw.apiCompatVersion || APP_VERSION.apiCompatVersion,
            minSupportedVersionCode: Number(raw.minSupportedVersionCode || APP_VERSION.minSupportedVersionCode),
            schemaVersion: Number(raw.schemaVersion || APP_VERSION.schemaVersion),
            sourceCommit: raw.sourceCommit || APP_VERSION.sourceCommit,
            buildTimestamp: raw.buildTimestamp || APP_VERSION.buildTimestamp,
            releaseState: raw.releaseState || 'RELEASED',
            releaseDate: raw.releaseDate || new Date().toISOString().split('T')[0],
            downloadUrl: raw.downloadUrl || '/downloads/teqverse-school-erp-release.apk',
            fileSizeBytes: Number(raw.fileSizeBytes || 0),
            fileSizeMb: raw.fileSizeMb || '0.0 MB',
            minSdkVersion: Number(raw.minSdkVersion || APP_VERSION.minSdkVersion),
            minAndroidVersion: raw.minAndroidVersion || '6.0 (Marshmallow)+',
            targetSdkVersion: Number(raw.targetSdkVersion || APP_VERSION.targetSdkVersion),
            sha256Checksum: raw.sha256Checksum || raw.sha256 || '',
            signingKeyType: raw.signingKeyType || 'Android SDK apksigner RSA-2048 (v1 JAR + v2 Signed)',
            windowsSetupUrl: raw.windowsSetupUrl,
            windowsSetupSizeBytes: raw.windowsSetupSizeBytes,
            windowsSetupSizeMb: raw.windowsSetupSizeMb,
            windowsSetupSha256: raw.windowsSetupSha256,
            windowsZipUrl: raw.windowsZipUrl,
            windowsZipSizeBytes: raw.windowsZipSizeBytes,
            windowsZipSizeMb: raw.windowsZipSizeMb,
            windowsZipSha256: raw.windowsZipSha256,
            publisher: raw.publisher || 'TEQVERSE Technologies (teqverse.in)',
            releaseNotes: Array.isArray(raw.releaseNotes)
              ? raw.releaseNotes
              : typeof raw.releaseNotes === 'string'
              ? [raw.releaseNotes]
              : [`Full synchronization with TEQVERSE ERP Cloud v${raw.versionName}`],
            entitlementRequirement:
              raw.entitlementRequirement ||
              'Requires active school subscription on account login.',
            rollbackSupported: Boolean(raw.rollbackSupported ?? true),
            previousVersions: raw.previousVersions
          };
          return manifest;
        }
      }
    } catch {
      // Continue to next candidate endpoint
    }
  }

  return null;
}

/**
 * Compares current installed version code (native APK versionCode when on Android,
 * or bundled web versionCode on Web) against the latest released manifest version code.
 */
export async function checkForAppUpdate(
  fallbackVersionCode: number = CURRENT_APP_VERSION.versionCode
): Promise<UpdateCheckResult> {
  const nativeInfo = await getInstalledNativeAppInfo();
  const isAndroid = isCapacitorAndroid() || Boolean(nativeInfo);
  const currentVersionCode = nativeInfo?.versionCode ?? fallbackVersionCode;
  const currentVersionName = nativeInfo?.versionName ?? CURRENT_APP_VERSION.versionName;
  const installedPackageName = nativeInfo?.packageName ?? APP_VERSION.appId;

  const manifest = await fetchReleaseManifest();

  if (!manifest) {
    return {
      hasUpdate: false,
      isCompatible: true,
      forceUpdate: false,
      currentVersionCode,
      latestVersionCode: currentVersionCode,
      currentVersionName,
      latestVersionName: currentVersionName,
      platform: isAndroid ? 'android' : 'web',
      installedPackageName,
      canRequestPackageInstalls: nativeInfo?.canRequestPackageInstalls,
      manifest: null,
      error: 'Unable to connect to release update server'
    };
  }

  const isReleased = !manifest.releaseState || manifest.releaseState === 'RELEASED';
  const minSupported = manifest.minSupportedVersionCode || APP_VERSION.minSupportedVersionCode;
  const isCompatible = currentVersionCode >= minSupported;
  const hasUpdate = isReleased && manifest.versionCode > currentVersionCode;

  return {
    hasUpdate,
    isCompatible,
    forceUpdate: !isCompatible,
    currentVersionCode,
    latestVersionCode: manifest.versionCode,
    currentVersionName,
    latestVersionName: manifest.versionName,
    platform: isAndroid ? 'android' : 'web',
    installedPackageName,
    canRequestPackageInstalls: nativeInfo?.canRequestPackageInstalls,
    sourceCommit: manifest.sourceCommit,
    releaseState: manifest.releaseState,
    manifest
  };
}

/**
 * Checks whether the live backend is serving a newer web build than the active browser tab.
 */
export async function checkForWebBuildUpdate(): Promise<WebBuildUpdateCheck | null> {
  if (isCapacitorAndroid()) return null;
  const baseUrl = apiClient.getBaseUrl();
  const healthUrl = `${baseUrl}/api/health`;
  try {
    const res = await fetch(healthUrl, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    const serverCode = Number(data?.versionCode || data?.appVersionCode || 0);
    const serverName = String(data?.version || data?.versionName || '').trim();
    const serverBuildTimestamp = typeof data?.buildTimestamp === 'string' ? data.buildTimestamp : undefined;

    if (serverCode > 0 && serverCode > CURRENT_APP_VERSION.versionCode) {
      return {
        hasNewWebVersion: true,
        runningVersionName: CURRENT_APP_VERSION.versionName,
        runningVersionCode: CURRENT_APP_VERSION.versionCode,
        serverVersionName: serverName || String(serverCode),
        serverVersionCode: serverCode,
        serverBuildTimestamp
      };
    }

    if (
      serverBuildTimestamp &&
      APP_VERSION.buildTimestamp &&
      serverBuildTimestamp !== APP_VERSION.buildTimestamp &&
      serverName &&
      serverName !== CURRENT_APP_VERSION.versionName
    ) {
      return {
        hasNewWebVersion: true,
        runningVersionName: CURRENT_APP_VERSION.versionName,
        runningVersionCode: CURRENT_APP_VERSION.versionCode,
        serverVersionName: serverName,
        serverVersionCode: serverCode || CURRENT_APP_VERSION.versionCode,
        serverBuildTimestamp
      };
    }
    return {
      hasNewWebVersion: false,
      runningVersionName: CURRENT_APP_VERSION.versionName,
      runningVersionCode: CURRENT_APP_VERSION.versionCode,
      serverVersionName: serverName || CURRENT_APP_VERSION.versionName,
      serverVersionCode: serverCode || CURRENT_APP_VERSION.versionCode,
      serverBuildTimestamp
    };
  } catch {
    return null;
  }
}

/**
 * Safely refreshes the Web application bundle to the newest deployment while
 * preserving active user authentication sessions, tokens, and cached school records.
 */
export async function safeReloadPreservingSession(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          try {
            await reg.update();
            if (reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
          } catch {
            // Ignore SW update errors
          }
        })
      );
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => !key.toLowerCase().includes('auth') && !key.toLowerCase().includes('session'))
          .map((key) => caches.delete(key).catch(() => false))
      );
    }
  } finally {
    window.location.reload();
  }
}

/**
 * Calculates SHA-256 checksum for ArrayBuffer using Web Crypto API
 */
export async function calculateSha256Buffer(buffer: ArrayBuffer): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  return '';
}

/**
 * Verifies downloaded APK file integrity against expected SHA-256 checksum.
 * Fails closed whenever expectedChecksum is missing/malformed or WebCrypto is unavailable.
 */
export async function verifyApkChecksum(
  fileBuffer: ArrayBuffer,
  expectedChecksum: string
): Promise<boolean> {
  const normalizedExpected = String(expectedChecksum || '').trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(normalizedExpected)) {
    return false;
  }
  const calculated = await calculateSha256Buffer(fileBuffer);
  if (!calculated || !SHA256_HEX_REGEX.test(calculated)) {
    return false;
  }
  return calculated.toLowerCase() === normalizedExpected;
}
