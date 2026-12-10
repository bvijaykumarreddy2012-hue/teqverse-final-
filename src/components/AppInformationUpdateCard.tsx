import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Info,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Settings as SettingsIcon,
  Globe
} from 'lucide-react';
import {
  ApkDownloadProgressEvent,
  CURRENT_APP_VERSION,
  UpdateCheckResult,
  WebBuildUpdateCheck,
  checkForAppUpdate,
  checkForWebBuildUpdate,
  downloadAndInstallAndroidApk,
  installCachedAndroidApk,
  isCapacitorAndroid,
  openAndroidInstallPermissionSettings,
  resolveAbsoluteDownloadUrl,
  safeReloadPreservingSession
} from '../services/appUpdateService';
import { APP_VERSION } from '../version';

export const AppInformationUpdateCard: React.FC = () => {
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [webBuildCheck, setWebBuildCheck] = useState<WebBuildUpdateCheck | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const [installState, setInstallState] = useState<
    'idle' | 'downloading' | 'verifying' | 'permission_required' | 'installing' | 'error'
  >('idle');
  const [progress, setProgress] = useState<ApkDownloadProgressEvent | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runningOnAndroid = isCapacitorAndroid() || updateResult?.platform === 'android';

  const handleCheckForUpdates = useCallback(async () => {
    setIsChecking(true);
    setErrorMessage(null);
    try {
      const [appRes, webRes] = await Promise.all([
        checkForAppUpdate(CURRENT_APP_VERSION.versionCode),
        checkForWebBuildUpdate()
      ]);
      setUpdateResult(appRes);
      setWebBuildCheck(webRes);
      setLastCheckedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      if (appRes.error) {
        setErrorMessage(appRes.error);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to reach the TEQVERSE update server.');
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    void handleCheckForUpdates();
  }, [handleCheckForUpdates]);

  const handleStartInPlaceAndroidUpdate = async () => {
    if (!updateResult?.manifest) return;
    setErrorMessage(null);
    setStatusMessage('Downloading verified TEQVERSE APK update...');
    setInstallState('downloading');
    setProgress({ stage: 'DOWNLOADING', percent: 0, bytesDownloaded: 0, totalBytes: updateResult.manifest.fileSizeBytes || 0 });

    try {
      const res = await downloadAndInstallAndroidApk(updateResult.manifest, (evt) => {
        setProgress(evt);
        if (evt.stage === 'VERIFYING') {
          setInstallState('verifying');
          setStatusMessage('Verifying SHA-256 checksum & package signature...');
        } else if (evt.stage === 'INSTALLING') {
          setInstallState('installing');
          setStatusMessage('Launching Android package installer for in-place upgrade...');
        }
      });

      if (res.requiresPermission || res.status === 'PERMISSION_REQUIRED') {
        setInstallState('permission_required');
        setStatusMessage(
          'APK downloaded and SHA-256 verified. Enable "Allow from this source" in Android settings, then tap Continue Installation.'
        );
      } else {
        setInstallState('installing');
        setStatusMessage(
          'Android installer opened. Confirm Update to upgrade in place without uninstalling or losing any data.'
        );
      }
    } catch (err: any) {
      setInstallState('error');
      setErrorMessage(err?.message || 'In-place update failed. Please retry.');
    }
  };

  const handleOpenInstallSettings = async () => {
    try {
      await openAndroidInstallPermissionSettings();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to open Android install permission settings.');
    }
  };

  const handleInstallCachedApk = async () => {
    if (!updateResult?.manifest) return;
    setErrorMessage(null);
    setInstallState('installing');
    setStatusMessage('Re-verifying cached APK and launching installer...');
    try {
      const res = await installCachedAndroidApk(updateResult.manifest);
      if (res.requiresPermission || res.status === 'PERMISSION_REQUIRED') {
        setInstallState('permission_required');
        setStatusMessage('Install permission is still disabled. Enable "Allow from this source" first.');
      } else {
        setStatusMessage('Android installer opened. Confirm Update to finish upgrading in place.');
      }
    } catch (err: any) {
      setInstallState('error');
      setErrorMessage(err?.message || 'Unable to launch cached APK installer.');
    }
  };

  const manifest = updateResult?.manifest;
  const hasApkUpdate = Boolean(updateResult?.hasUpdate && manifest);
  const hasWebUpdate = Boolean(!runningOnAndroid && webBuildCheck?.hasNewWebVersion);
  const checksumShort = manifest?.sha256Checksum
    ? `${manifest.sha256Checksum.slice(0, 12)}…${manifest.sha256Checksum.slice(-12)}`
    : 'Not published';

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header & Installed App Identity */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
              <Info className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                App Information &amp; Latest Updates
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Inspect installed software metadata, verify cryptographic integrity, and install updates in place without uninstalling.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCheckForUpdates()}
            disabled={isChecking}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
            <span>{isChecking ? 'Checking for Updates...' : 'Check for Updates'}</span>
          </button>
        </div>

        {/* Metadata Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Application &amp; Package ID
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              {APP_VERSION.appName}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
              {updateResult?.installedPackageName || APP_VERSION.appId}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Installed Version
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              v{updateResult?.currentVersionName || CURRENT_APP_VERSION.versionName}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Version Code: {updateResult?.currentVersionCode ?? CURRENT_APP_VERSION.versionCode}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Latest Release
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">
              {manifest ? `v${manifest.versionName}` : `v${CURRENT_APP_VERSION.versionName}`}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {manifest ? `Code ${manifest.versionCode} • ${manifest.releaseDate}` : 'Manifest pending'}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Platform &amp; Sync Channel
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white mt-1 flex items-center gap-1.5">
              {runningOnAndroid ? (
                <>
                  <Smartphone className="w-4 h-4 text-emerald-500" />
                  <span>Android Native APK</span>
                </>
              ) : (
                <>
                  <Globe className="w-4 h-4 text-sky-500" />
                  <span>Web Application</span>
                </>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {lastCheckedAt ? `Checked at ${lastCheckedAt}` : 'Ready to check'}
            </div>
          </div>
        </div>

        {/* Status / Error Feedback */}
        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => void handleCheckForUpdates()}
              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {statusMessage && (
          <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30 text-sky-800 dark:text-sky-200 text-xs space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="w-4 h-4 text-sky-500 shrink-0" />
              <span>{statusMessage}</span>
            </div>
            {(installState === 'downloading' || installState === 'verifying') && progress && (
              <div className="space-y-1">
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-500 transition-all duration-200"
                    style={{ width: `${Math.max(4, Math.min(100, progress.percent || 0))}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{progress.stage}</span>
                  <span>{progress.percent >= 0 ? `${progress.percent}%` : 'In progress'}</span>
                </div>
              </div>
            )}
            {installState === 'permission_required' && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleOpenInstallSettings()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  <SettingsIcon className="w-3.5 h-3.5" />
                  Allow App Installs in Android Settings
                </button>
                <button
                  type="button"
                  onClick={() => void handleInstallCachedApk()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  Continue Installation
                </button>
              </div>
            )}
          </div>
        )}

        {/* Latest Update Section */}
        {hasWebUpdate && webBuildCheck && (
          <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  New Web Version Available (v{webBuildCheck.serverVersionName})
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Refresh safely to load the newest web build. Your active login session and saved data remain intact.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void safeReloadPreservingSession()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Now
            </button>
          </div>
        )}

        {hasApkUpdate && manifest ? (
          <div className="p-5 rounded-2xl bg-gradient-to-br from-sky-50 via-white to-emerald-50/40 dark:from-sky-950/40 dark:via-slate-900 dark:to-emerald-950/20 border border-sky-200 dark:border-sky-500/30 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  <Sparkles className="w-3.5 h-3.5" />
                  Latest Update Available
                </span>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                  TEQVERSE School ERP v{manifest.versionName} (Code {manifest.versionCode})
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Signed in-place upgrade ({manifest.fileSizeMb}) • Preserves existing login, database &amp; offline queue.
                </p>
              </div>

              {runningOnAndroid ? (
                <button
                  type="button"
                  onClick={() => void handleStartInPlaceAndroidUpdate()}
                  disabled={installState === 'downloading' || installState === 'verifying'}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {installState === 'downloading'
                      ? 'Downloading...'
                      : installState === 'verifying'
                      ? 'Verifying SHA-256...'
                      : 'Download & Install Update'}
                  </span>
                </button>
              ) : (
                <a
                  href={resolveAbsoluteDownloadUrl(manifest.downloadUrl)}
                  download={`TEQVERSE_School_ERP_v${manifest.versionName}.apk`}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Verified APK ({manifest.fileSizeMb})</span>
                </a>
              )}
            </div>

            {manifest.releaseNotes?.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Release Notes
                </div>
                <ul className="space-y-1.5">
                  {manifest.releaseNotes.map((note, idx) => (
                    <li key={idx} className="text-xs text-slate-700 dark:text-slate-200 flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          !isChecking && !errorMessage && (
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-xs font-bold">You are on the latest version</div>
                  <div className="text-[11px] opacity-85">
                    v{updateResult?.currentVersionName || CURRENT_APP_VERSION.versionName} (Code{' '}
                    {updateResult?.currentVersionCode ?? CURRENT_APP_VERSION.versionCode}) matches the latest published release.
                  </div>
                </div>
              </div>
            </div>
          )
        )}

        {/* Verification Metadata Footer */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>
              SHA-256 Checksum: <code className="font-mono text-slate-700 dark:text-slate-300">{checksumShort}</code>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-sky-500 shrink-0" />
            <span>
              Signing Key: {manifest?.signingKeyType || 'Production Release Keystore (In-Place Upgrade Compatible)'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
