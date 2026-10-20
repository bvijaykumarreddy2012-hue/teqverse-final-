import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Download,
  X,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
  ExternalLink,
  Smartphone,
  RefreshCw
} from 'lucide-react';
import { checkForAppUpdate, UpdateCheckResult, ReleaseManifest } from '../services/appUpdateService';

interface InAppUpdateCheckerProps {
  currentVersionCode?: number;
  isDark?: boolean;
}

export const InAppUpdateChecker: React.FC<InAppUpdateCheckerProps> = ({
  currentVersionCode = 100,
  isDark = true
}) => {
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isChecking, setIsChecking] = useState(false);

  const checkUpdates = async () => {
    setIsChecking(true);
    try {
      const res = await checkForAppUpdate(currentVersionCode);
      setUpdateResult(res);
    } catch (e) {
      console.warn('In-App update check failed', e);
    } finally {
      setIsChecking(false);
    }
  };

  useEffect(() => {
    checkUpdates();

    const handleOnline = () => checkUpdates();
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [currentVersionCode]);

  if (!updateResult || !updateResult.hasUpdate || isDismissed || !updateResult.manifest) {
    return null;
  }

  const manifest = updateResult.manifest;

  return (
    <>
      {/* Floating In-App Update Banner */}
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
              <button
                onClick={() => setIsDismissed(true)}
                className="text-slate-400 hover:text-slate-200 transition-colors"
                title="Dismiss update notice"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h4 className="font-bold text-sm text-slate-100 mt-0.5">
              New Version v{manifest.versionName} Available
            </h4>
            <p className="text-xs text-slate-300 mt-1 line-clamp-2">
              {manifest.releaseNotes?.[0] || 'Enhanced features, stability improvements, and security updates.'}
            </p>

            <div className="flex items-center gap-2 mt-3">
              <a
                href={manifest.downloadUrl}
                download={`TEQVERSE_School_ERP_v${manifest.versionName}.apk`}
                className="flex-1 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-sky-500/20"
              >
                <Download className="w-3.5 h-3.5" /> Download APK ({manifest.fileSizeMb})
              </a>
              <button
                onClick={() => setIsModalOpen(true)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition-colors"
              >
                Details
              </button>
            </div>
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
              onClick={() => setIsModalOpen(false)}
              className="absolute top-4 right-4 p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors"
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
                  Current Version: v{updateResult.currentVersionName} (Code {updateResult.currentVersionCode}) → Latest: v{manifest.versionName} (Code {manifest.versionCode})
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
            </div>

            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-400 mb-2">
              What's New in v{manifest.versionName}:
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
                {manifest.entitlementRequirement} Downloading and updating the app will preserve all existing offline data and school configuration.
              </span>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsModalOpen(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 font-bold text-xs transition-colors"
              >
                Later
              </button>
              <a
                href={manifest.downloadUrl}
                download={`TEQVERSE_School_ERP_v${manifest.versionName}.apk`}
                className="flex-1 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 transition-colors shadow-lg shadow-sky-500/20"
              >
                <Download className="w-4 h-4" /> Update Now (Download APK)
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
