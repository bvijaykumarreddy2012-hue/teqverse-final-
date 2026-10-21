/**
 * TEQVERSE School Management ERP — Canonical Version & Release Configuration
 * Single source of truth shared by Frontend, Backend API, and Android APK wrapper.
 */
import versionConfig from '../version.json';

export type ReleaseLifecycleState =
  | 'BUILDING'
  | 'VALIDATING'
  | 'DEPLOYING'
  | 'VERIFYING'
  | 'RELEASED'
  | 'FAILED';

export interface AppVersionMetadata {
  appName: string;
  appId: string;
  versionName: string;
  versionCode: number;
  apiCompatVersion: string;
  minSupportedVersionCode: number;
  schemaVersion: number;
  minSdkVersion: number;
  targetSdkVersion: number;
  canonicalBranch: string;
  productionOrigin: string;
  sourceCommit: string;
  buildTimestamp: string;
}

const envCommit =
  (typeof process !== 'undefined' &&
    (process.env?.BUILD_COMMIT_SHA ||
      process.env?.VERCEL_GIT_COMMIT_SHA ||
      process.env?.GITHUB_SHA)) ||
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_BUILD_COMMIT_SHA) ||
  'workspace-head';

const envBuildTime =
  (typeof process !== 'undefined' && process.env?.BUILD_TIMESTAMP) ||
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_BUILD_TIMESTAMP) ||
  '2026-10-21T05:50:00.000Z';

export const APP_VERSION: AppVersionMetadata = {
  appName: versionConfig.appName,
  appId: versionConfig.appId,
  versionName: versionConfig.versionName,
  versionCode: versionConfig.versionCode,
  apiCompatVersion: versionConfig.apiCompatVersion,
  minSupportedVersionCode: versionConfig.minSupportedVersionCode,
  schemaVersion: versionConfig.schemaVersion,
  minSdkVersion: versionConfig.minSdkVersion,
  targetSdkVersion: versionConfig.targetSdkVersion,
  canonicalBranch: versionConfig.canonicalBranch,
  productionOrigin: versionConfig.productionOrigin,
  sourceCommit: String(envCommit).slice(0, 12),
  buildTimestamp: String(envBuildTime)
};

export default APP_VERSION;
