/**
 * TEQVERSE School Management ERP - App Update & Release Manifest Service
 * Manages version manifest retrieval, update detection, and download integrity verification.
 * Reads canonical version metadata from src/version.ts and authoritative server manifests.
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
  sourceCommit?: string;
  releaseState?: ReleaseLifecycleState;
  manifest: ReleaseManifest | null;
  error?: string;
}

export const CURRENT_APP_VERSION = {
  versionName: APP_VERSION.versionName,
  versionCode: APP_VERSION.versionCode,
  apiCompatVersion: APP_VERSION.apiCompatVersion,
  sourceCommit: APP_VERSION.sourceCommit
};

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

  // Deduplicate URLs when baseUrl is empty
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
 * Compares current version code with latest released manifest version code
 */
export async function checkForAppUpdate(
  currentVersionCode: number = CURRENT_APP_VERSION.versionCode
): Promise<UpdateCheckResult> {
  const manifest = await fetchReleaseManifest();

  if (!manifest) {
    return {
      hasUpdate: false,
      isCompatible: true,
      forceUpdate: false,
      currentVersionCode,
      latestVersionCode: currentVersionCode,
      currentVersionName: CURRENT_APP_VERSION.versionName,
      latestVersionName: CURRENT_APP_VERSION.versionName,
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
    currentVersionName: CURRENT_APP_VERSION.versionName,
    latestVersionName: manifest.versionName,
    sourceCommit: manifest.sourceCommit,
    releaseState: manifest.releaseState,
    manifest
  };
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
 * Verifies downloaded APK file integrity against expected SHA-256 checksum
 */
export async function verifyApkChecksum(
  fileBuffer: ArrayBuffer,
  expectedChecksum: string
): Promise<boolean> {
  if (!expectedChecksum) return true; // Skip if no checksum supplied
  const calculated = await calculateSha256Buffer(fileBuffer);
  if (!calculated) return true; // Skip if WebCrypto unavailable
  return calculated.toLowerCase() === expectedChecksum.trim().toLowerCase();
}
