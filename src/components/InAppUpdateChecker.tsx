import React, { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  Download,
  X,
  ShieldCheck,
  AlertCircle,
  Smartphone,
  RefreshCw,
  Settings as SettingsIcon,
  PackageCheck
} from 'lucide-react';
import {
  ApkDownloadProgressEvent,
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

interface InAppUpdateCheckerProps {
  currentVersionCode?: number;
  isDark?: boolean;
}

export const InAppUpdateChecker: React.FC<InAppUpdateCheckerProps> = ({
  currentVersionCode = 100,
  isDark = true
}) => {
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [webUpdate, setWebUpdate] = useState<WebBuildUpdateCheck | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isWebBannerDismissed, setIsWebBannerDismissed] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [installState, setInstallState] = useState<'idle' | 'downloading' | 'verifying' | 'permission_required' | 'installing' | 'error'>('idle');
  const [progress, setProgress] = useState<ApkDownloadProgressEvent | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  const runningOnAndroid = isCapacitorAndroid() || updateResult?.platform === 'android';

  const checkUpdates = useCallback(async () => {
    try {
      const [appRes, webRes] = await Promise.all([
        checkForAppUpdate(currentVersionCode),
        checkForWebBuildUpdate()
      ]);
      setUpdateResult(appRes);
      if (webRes?.hasNewWebVersion) {
        setWebUpdate(webRes);
      }
    } catch (e) {
      console.warn('In-App update check failed', e);
    }
  }, [currentVersionCode]);

  useEffect(() => {
    void checkUpdates();

    const handleOnline = () => void checkUpdates();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkUpdates();
      }
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkUpdates();
      }
    }, 5 * 60 * 1000);

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [checkUpdates]);

  const handleNativeInPlaceUpdate = async () => {
    if (!updateResult?.manifest) return;
    setInstallError(null);
    setInstallState('downloading');
    setProgress({ stage: 'DOWNLOADING', percent: 0, bytesDownloaded: 0, totalBytes: updateResult.manifest.fileSizeBytes || 0 });

    try {
      const res = await downloadAndInstallAndroidApk(updateResult.manifest, (evt) => {
        setProgress(evt);
        if (evt.stage === 'VERIFYING') setInstallState('verifying');
        else if (evt.stage === 'INSTALLING') setInstallState('installing');
      });
      if (res.requiresPermission || res.status === 'PERMISSION_REQUIRED') {
        setInstallState('permission_required');
      } else {
        setInstallState('installing');
      }
    } catch (err: any) {
      setInstallState('error');
      setInstallError(err?.message || 'In-place update failed.');
    }
  };

  const handleContinueCachedInstall = async () => {
    if (!updateResult?.manifest) return;
    setInstallError(null);
    setInstallState('installing');
    try {
      const res = await installCachedAndroidApk(updateResult.manifest);
      if (res.requiresPermission || res.status === 'PERMISSION_REQUIRED') {
        setInstallState('permission_required');
      }
    } catch (err: any) {
      setInstallState('error');
      setInstallError(err?.message || 'Unable to launch cached APK installer.');
    }
  };

  const showWebBanner = Boolean(!runningOnAndroid && webUpdate?.hasNewWebVersion && !isWebBannerDismissed);
  const showApkBanner = Boolean(updateResult && updateResult.hasUpdate && !isDismissed && updateResult.manifest);

  if (!showWebBanner && !showApkBanner) {
    return null;
  }

  const manifest = updateResult?.manifest;

  return (
    <>
      {/* Non-Disruptive Web "New version available – Refresh" Banner */}
      {showWebBanner && webUpdate && (
        <div
          className={`fixed bottom-5 left-5 z-50 max-w-md px-4 py-3 rounded-2xl border shadow-2xl backdrop-blur-xl transition-all animate-in slide-in-from-bottom-5 duration-300 ${
            isDark
              ? 'bg-slate-900/95 border-indigo-500/40 text-slate-100 shadow-indigo-950/50'
              : 'bg-white/95 border-indigo-300 text-slate-900 shadow-slate-300/50'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 shrink-0">
              <RefreshCw className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-bold">
                New version available (v{webUpdate.serverVersionName})
              </div>
              <div className="text-[11px] opacity-80">
                Refresh to load updates while keeping your session active.
              </div>
            </div>
            <button
              type="button"
              onClick={() => void safeReloadPreservingSession()}
              className="px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-xs shrink-0 cursor-pointer transition-colors"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setIsWebBannerDismissed(true)}
              className="text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              title="Dismiss refresh notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Floating Android / Release Update Banner */}
      {showApkBanner && manifest && updateResult && (
        <>
          <div
            className={`fixed bottom-5 right-5 z-50 max-w-md p-4 rounded-2xl border shadow-2xl backdrop-blur-xl transition-all animate-in slide-in-from-bottom-5 duration-300 ${
              isDark
                ? 'bg-gradient-to-r from-sky-950/90 via-slate-900/95 to-slate-950/90 border-sky-500/40 text-slate-100 shadow-sky-950/50'
                : 'bg-gradient-to-r from-sky-50 via-white to-slate-50 border-sky-300 text-slate-900 shadow-slate-300/50'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30 shrink-0">
                <Sparkles className="w-5 h-5 animate-pulse" />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5" /> TEQVERSE App Update Available
                  </span>
                  {!updateResult.forceUpdate && (
                    <button
                      type="button"
                      onClick={() => setIsDismissed(true)}
                      className="text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                      title="Dismiss update notice"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <h4 className="font-bold text-sm mt-0.5">
                  New Version v{manifest.versionName} Available
                </h4>
                <p className="text-xs opacity-80 mt-1 line-clamp-2">
                  {manifest.releaseNotes?.[0] || 'Enhanced features, stability improvements, and security updates.'}
                </p>

                {installError && (
                  <p className="text-[11px] text-rose-400 mt-1.5">{installError}</p>
                )}

                {(installState === 'downloading' || installState === 'verifying') && progress && (
                  <div className="mt-2 space-y-1">
                    <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-400 transition-all duration-200"
                        style={{ width: `${Math.max(5, Math.min(100, progress.percent || 0))}%` }}
                      />
                    </div>
                    <div className="text-[10px] text-sky-300">
                      {progress.stage === 'VERIFYING' ? 'Verifying SHA-256 integrity...' : `Downloading ${progress.percent}%`}
                    </div>
                  </div>
                )}

                {installState === 'permission_required' ? (
                  <div className="flex items-center gap-2 mt-3">
                    <button
                      type="button"
                      onClick={() => void openAndroidInstallPermissionSettings()}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <SettingsIcon className="w-3.5 h-3.5" /> Allow Install
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleContinueCachedInstall()}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <PackageCheck className="w-3.5 h-3.5" /> Install Now
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 mt-3">
                    {runningOnAndroid ? (
                      <button
                        type="button"
                        onClick={() => void handleNativeInPlaceUpdate()}
                        disabled={installState === 'downloading' || installState === 'verifying'}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-sky-500/20 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> Update In Place ({manifest.fileSizeMb})
                      </button>
                    ) : (
                      <a
                        href={resolveAbsoluteDownloadUrl(manifest.downloadUrl)}
                        download={`TEQVERSE_School_ERP_v${manifest.versionName}.apk`}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-sky-500/20"
                      >
                        <Download className="w-3.5 h-3.5" /> Download APK ({manifest.fileSizeMb})
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition-colors cursor-pointer"
                    >
                      Details
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Full Update Details Modal */}
          {isModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
              <div
                className={`w-full max-w-lg rounded-2xl border p-6 relative shadow-2xl transition-all ${
                  isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="absolute top-4 right-4 p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>

                <div className="flex items-center gap-3 mb-4">
                  <div className="p-3 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30">
                    <Smartphone className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-lg">TEQVERSE ERP Update Available</h3>
                    <p className="text-xs text-slate-400">
                      Current: v{updateResult.currentVersionName} (Code {updateResult.currentVersionCode}) → Latest: v{manifest.versionName} (Code {manifest.versionCode})
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 text-xs space-y-1.5 mb-4">
                  <div className="flex justify-between text-slate-300">
                    <span>Release Date:</span>
                    <span className="font-semibold text-slate-100">{manifest.releaseDate}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>File Size:</span>
                    <span className="font-semibold text-slate-100">{manifest.fileSizeMb}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>Min Android Requirement:</span>
                    <span className="font-semibold text-slate-100">{manifest.minAndroidVersion}</span>
                  </div>
                  <div className="flex justify-between text-slate-300">
                    <span>Integrity Verification:</span>
                    <span className="font-mono text-[11px] text-emerald-300">
                      {manifest.sha256Checksum ? `SHA-256 ${manifest.sha256Checksum.slice(0, 14)}…` : 'Required'}
                    </span>
                  </div>
                </div>

                <h4 className="font-bold text-xs uppercase tracking-wider text-slate-400 mb-2">
                  What&apos;s New in v{manifest.versionName}:
                </h4>
                <ul className="space-y-2 mb-6">
                  {manifest.releaseNotes.map((note, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs text-slate-200">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>

                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-2 mb-6">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {manifest.entitlementRequirement} Updating in place preserves all existing school data, offline records, and login credentials without uninstalling.
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  {!updateResult.forceUpdate && (
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="flex-1 py-2.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 font-bold text-xs transition-colors cursor-pointer"
                    >
                      Later
                    </button>
                  )}
                  {runningOnAndroid ? (
                    <button
                      type="button"
                      onClick={() => void handleNativeInPlaceUpdate()}
                      disabled={installState === 'downloading' || installState === 'verifying'}
                      className="flex-1 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 transition-colors shadow-lg shadow-sky-500/20 cursor-pointer"
                    >
                      <Download className="w-4 h-4" /> Install Update In Place
                    </button>
                  ) : (
                    <a
                      href={resolveAbsoluteDownloadUrl(manifest.downloadUrl)}
                      download={`TEQVERSE_School_ERP_v${manifest.versionName}.apk`}
                      className="flex-1 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 transition-colors shadow-lg shadow-sky-500/20"
                    >
                      <Download className="w-4 h-4" /> Update Now (Download APK)
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
};
