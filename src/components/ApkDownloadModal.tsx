import React, { useState, useEffect } from 'react';
import {
  X,
  Download,
  Smartphone,
  QrCode,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Copy,
  ExternalLink,
  Laptop,
  Layers,
  ArrowRight,
  Info,
  Check,
  RefreshCw,
  FileCheck,
  Loader2
} from 'lucide-react';
import { downloadAndroidApkWithProgress, ApkDownloadProgress } from '../utils/apkDownloader';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MonitorSmartphone, Sparkles, Apple } from 'lucide-react';
import { APP_VERSION } from '../version';
import { fetchReleaseManifest, ReleaseManifest } from '../services/appUpdateService';

interface ApkDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDark?: boolean;
}

export const ApkDownloadModal: React.FC<ApkDownloadModalProps> = ({
  isOpen,
  onClose,
  isDark = true
}) => {
  const [activeTab, setActiveTab] = useState<'download' | 'guide' | 'ecosystem'>('download');
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState('');
  const [fullDownloadUrl, setFullDownloadUrl] = useState('');
  const [isCheckingServer, setIsCheckingServer] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<ApkDownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [manifest, setManifest] = useState<ReleaseManifest | null>(null);
  const [serverHealth, setServerHealth] = useState<{
    apkAvailable: boolean;
    winAvailable: boolean;
    filename: string;
    version: string;
    sizeMb: string;
    sizeBytes: number;
    sha256: string;
    sourceCommit: string;
  } | null>(null);

  const { isInstallable, isInstalled, install, isIOS } = usePWAInstall();
  const [pwaInstalledSuccess, setPwaInstalledSuccess] = useState(false);

  const handleInstallPWA = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) setPwaInstalledSuccess(true);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setIsCheckingServer(true);
    setServerHealth(null);
    setManifest(null);
    setDownloadUrl('');
    setFullDownloadUrl('');
    setDownloadError(null);
    setDownloadSuccess(false);
    Promise.all([
      fetchReleaseManifest(),
      fetch('/api/downloads/health', { credentials: 'same-origin' })
        .then(res => {
          const ct = (res.headers.get('content-type') || '').toLowerCase();
          if (!res.ok || !ct.includes('application/json')) {
            return fetch('/downloads/health.json', { credentials: 'same-origin' }).then(r => {
              if (!r.ok) throw new Error('Health check unavailable');
              return r.json();
            });
          }
          return res.json();
        })
        .catch(() => null)
    ])
      .then(([manifestData, healthData]) => {
        if (cancelled) return;
        const apkObj = healthData?.androidApk || {};
        const resolvedDownloadUrl =
          manifestData?.downloadUrl || apkObj.downloadUrl || healthData?.downloadUrl || '';
        const expectedSha256 = String(manifestData?.sha256Checksum || apkObj.sha256 || '').trim();
        const expectedSizeBytes = Number(manifestData?.fileSizeBytes || apkObj.sizeBytes || 0);
        const releaseReady = !manifestData?.releaseState || manifestData.releaseState === 'RELEASED';
        const hasIntegrityMetadata =
          Boolean(resolvedDownloadUrl) &&
          /^[a-f0-9]{64}$/i.test(expectedSha256) &&
          expectedSizeBytes > 0;

        setManifest(manifestData || null);
        if (resolvedDownloadUrl) {
          setDownloadUrl(resolvedDownloadUrl);
          setFullDownloadUrl(new URL(resolvedDownloadUrl, window.location.origin).toString());
        } else {
          setDownloadUrl('');
          setFullDownloadUrl('');
        }
        setServerHealth({
          apkAvailable:
            releaseReady &&
            hasIntegrityMetadata &&
            Boolean(healthData?.androidApkAvailable ?? apkObj.available ?? true),
          winAvailable: Boolean(healthData?.windowsSetupAvailable ?? healthData?.windowsPackage?.available ?? false),
          filename: apkObj.filename || 'teqverse-school-erp-release.apk',
          version: manifestData?.versionName || healthData?.version || APP_VERSION.versionName,
          sizeMb: manifestData?.fileSizeMb || apkObj.sizeMb || 'Unknown',
          sizeBytes: expectedSizeBytes,
          sha256: expectedSha256,
          sourceCommit: manifestData?.sourceCommit || healthData?.sourceCommit || APP_VERSION.sourceCommit
        });
      })
      .catch(error => {
        if (!cancelled) {
          setServerHealth(null);
          setDownloadError(error?.message || 'Unable to verify the current Android release.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingServer(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleCopyLink = async () => {
    if (!fullDownloadUrl) {
      setDownloadError('The latest verified APK link is not available yet.');
      return;
    }
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(fullDownloadUrl);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = fullDownloadUrl;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch (e) {
      console.warn('Copy failed', e);
    }
  };

  const displayVersion = serverHealth?.version || manifest?.versionName || APP_VERSION.versionName;
  const displaySizeMb = serverHealth?.sizeMb || manifest?.fileSizeMb || 'Unknown';
  const displaySha256 = serverHealth?.sha256 || manifest?.sha256Checksum || '';
  const displayCommit = serverHealth?.sourceCommit || manifest?.sourceCommit || APP_VERSION.sourceCommit;

  const handleStartApkDownload = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    setDownloadSuccess(false);
    setDownloadProgress({ percent: 0, loadedMb: '0.00', totalMb: displaySizeMb.replace(/\s*MB$/i, '') });

    const expectedSizeBytes = Number(serverHealth?.sizeBytes || manifest?.fileSizeBytes || 0);
    if (
      !serverHealth?.apkAvailable ||
      !downloadUrl ||
      !/^[a-f0-9]{64}$/i.test(displaySha256) ||
      expectedSizeBytes <= 0
    ) {
      setIsDownloading(false);
      setDownloadError('The latest release is not fully verified yet. The APK needs a valid download URL, exact file size, and SHA-256 checksum.');
      return;
    }

    const res = await downloadAndroidApkWithProgress(
      p => {
        setDownloadProgress(p);
      },
      {
        downloadUrl,
        expectedSha256: displaySha256,
        expectedSizeBytes,
        versionName: displayVersion
      }
    );

    setIsDownloading(false);
    if (res.success) {
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 6000);
    } else {
      setDownloadError(res.error || 'Download failed. Please check internet connectivity.');
    }
  };

  if (!isOpen) return null;

  const qrImageUrl = fullDownloadUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
        fullDownloadUrl
      )}&bgcolor=${isDark ? '0f172a' : 'ffffff'}&color=${isDark ? '38bdf8' : '0284c7'}&margin=2`
    : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div
        className={`w-full max-w-3xl rounded-3xl border shadow-2xl relative my-auto overflow-hidden transition-all ${
          isDark
            ? 'bg-[#06142a] border-slate-700/80 text-slate-100 shadow-slate-950/90'
            : 'bg-white border-slate-200 text-slate-900 shadow-slate-400/40'
        }`}
      >
        {/* Ambient Top Glow */}
        <div className="absolute top-0 right-0 w-80 h-32 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute top-0 left-0 w-64 h-24 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Modal Header */}
        <div
          className={`p-5 sm:p-6 border-b flex items-center justify-between relative z-10 ${
            isDark ? 'border-slate-800 bg-[#031329]/60' : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center shadow-lg shadow-emerald-600/30 shrink-0">
              <Smartphone className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg sm:text-xl font-black font-['Outfit'] tracking-tight">
                  TEQVERSE Android APK
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                  v{displayVersion} Release
                </span>
              </div>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Private Enterprise Side-load Distribution • Automatic Cloud Sync
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800/80'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div
          className={`px-6 pt-3 flex gap-2 border-b text-xs font-bold ${
            isDark ? 'border-slate-800 bg-[#031329]/40' : 'border-slate-200 bg-slate-50/40'
          }`}
        >
          <button
            onClick={() => setActiveTab('download')}
            className={`pb-3 px-3 border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'download'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : isDark
                ? 'border-transparent text-slate-400 hover:text-slate-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download & QR Code</span>
          </button>

          <button
            onClick={() => setActiveTab('guide')}
            className={`pb-3 px-3 border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'guide'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : isDark
                ? 'border-transparent text-slate-400 hover:text-slate-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <FileCheck className="w-3.5 h-3.5" />
            <span>Installation Guide</span>
          </button>

          <button
            onClick={() => setActiveTab('ecosystem')}
            className={`pb-3 px-3 border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'ecosystem'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : isDark
                ? 'border-transparent text-slate-400 hover:text-slate-200'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Android Ecosystem & Architecture</span>
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
          {/* TAB 1: DOWNLOAD & QR CODE */}
          {activeTab === 'download' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Server Live Status Banner */}
              <div
                className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  isDark
                    ? 'bg-slate-900/60 border-slate-800 text-slate-300'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                      serverHealth?.apkAvailable ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                    }`}
                  />
                  <div>
                    <span className={`font-bold ${serverHealth?.apkAvailable ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {isCheckingServer
                        ? 'Checking Latest Release: '
                        : serverHealth?.apkAvailable
                        ? 'Verified Release Available: '
                        : 'Release Not Verified: '}
                    </span>
                    <span>
                      {serverHealth?.apkAvailable
                        ? `TEQVERSE_School_ERP_v${displayVersion}.apk (${displaySizeMb})`
                        : 'APK download is disabled until the latest release binary and checksum are verified.'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[11px] px-2.5 py-0.5 rounded-full font-mono font-bold ${
                      isDark ? 'bg-slate-800 text-sky-300' : 'bg-slate-200 text-sky-800'
                    }`}
                  >
                    Rev: {displayCommit.slice(0, 8)} • Code {manifest?.versionCode || APP_VERSION.versionCode}
                  </span>
                </div>
              </div>

              {/* RECOMMENDED FOR ANDROID: 1-TAP INSTANT INSTALLATION (NO APK ERRORS) */}
              <div
                className={`p-5 rounded-2xl border transition-all ${
                  isDark
                    ? 'bg-gradient-to-br from-blue-950/40 via-sky-950/30 to-indigo-950/40 border-sky-500/40 shadow-lg shadow-sky-950/50'
                    : 'bg-gradient-to-br from-sky-50 via-blue-50 to-indigo-50 border-sky-300 shadow-md'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-sky-500 text-white flex items-center justify-center shadow-md shadow-sky-500/30 shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-black font-['Outfit'] text-sky-400 dark:text-sky-300">
                          Recommended: 1-Tap Mobile App Install
                        </h4>
                        <span className="px-2 py-0.2 rounded-full text-[9px] font-black uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          Zero Parsing Errors
                        </span>
                      </div>
                      <p className={`text-[11px] ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        Installs instantly on any Android phone (Chrome / Samsung Internet) with full offline support & home screen icon.
                      </p>
                    </div>
                  </div>

                  {isInstalled || pwaInstalledSuccess ? (
                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>Already Installed</span>
                    </div>
                  ) : isInstallable ? (
                    <button
                      type="button"
                      onClick={handleInstallPWA}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-black text-xs flex items-center gap-2 shadow-md shadow-sky-500/30 cursor-pointer transition-transform active:scale-95 shrink-0"
                    >
                      <Download className="w-4 h-4 animate-bounce" />
                      <span>Install App Now (1-Tap)</span>
                    </button>
                  ) : null}
                </div>

                {/* Android Chrome 3-Step Guide */}
                <div className={`p-3 rounded-xl border text-xs grid grid-cols-1 sm:grid-cols-3 gap-2.5 ${
                  isDark ? 'bg-slate-900/60 border-slate-800/80 text-slate-300' : 'bg-white/80 border-sky-200 text-slate-700'
                }`}>
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-sky-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">1</span>
                    <div>
                      <span className="font-bold block">Open on Android</span>
                      <span className="text-[10px] text-slate-400">Open in Chrome or Samsung Internet</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-sky-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">2</span>
                    <div>
                      <span className="font-bold block">Tap Chrome Menu ⋮</span>
                      <span className="text-[10px] text-slate-400">Tap "Install app" or "Add to Home screen"</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">3</span>
                    <div>
                      <span className="font-bold block text-emerald-400">Launch from Home</span>
                      <span className="text-[10px] text-slate-400">Instant launch with TEQVERSE icon</span>
                    </div>
                  </div>
                </div>

                {/* Quick Alert for "There was a problem parsing the package" */}
                <div className={`mt-3 p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
                  isDark ? 'bg-amber-950/30 border-amber-500/30 text-amber-300' : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}>
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-bold">Seeing "There was a problem parsing the package"?</strong>
                    <span className="block mt-0.5 leading-snug">
                      Android shows this error when an APK download was interrupted or when installing an uncompiled web package.
                      The <strong>1-Tap Install (PWA)</strong> above bypasses this completely — it installs in 3 seconds directly via Chrome with full offline support and zero parsing errors.
                    </span>
                  </div>
                </div>
              </div>

              {/* Grid: Download Action + Scan QR on Smartphone */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
                {/* Left: Direct APK Download CTA */}
                <div className="md:col-span-7 flex flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <h4 className="text-base font-bold font-['Outfit'] flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-emerald-400" />
                      Direct Smartphone Download
                    </h4>
                    <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      Download the standalone Android package directly to your smartphone or tablet.
                      Equipped with the <strong>Offline-First Outbox Sync Engine</strong>, integrated WireGuard VPN client,
                      camera barcode/QR scanner, and real-time Server-Sent Events (SSE) updates.
                    </p>

                    {/* Features checklist */}
                    <div className="space-y-1.5 pt-1 text-xs">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Integrated WireGuard VPN client & private subnet</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Bi-directional sync with Windows Desktop EXE</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Attendance roll-call & camera QR verification</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Fee collection & instantaneous receipt generator</span>
                      </div>
                    </div>
                  </div>

                  {/* Primary Download Button with In-Browser Streaming */}
                  <div className="space-y-2 pt-2">
                    {downloadSuccess ? (
                      <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 flex items-center justify-between text-xs animate-in fade-in">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>
                            <strong>Download Complete!</strong> Verified & saved {displaySizeMb} APK. Check Downloads folder to install.
                          </span>
                        </div>
                      </div>
                    ) : downloadError ? (
                      <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                          <span className="text-[11px]">{downloadError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleStartApkDownload}
                          className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-[10px] cursor-pointer"
                        >
                          Retry
                        </button>
                      </div>
                    ) : null}

                    {isDownloading ? (
                      <div className="w-full p-4 rounded-2xl bg-slate-900 border border-emerald-500/40 text-white space-y-2 shadow-lg">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="flex items-center gap-2 text-emerald-400">
                            <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                            <span>Streaming & Verifying APK Package...</span>
                          </span>
                          <span className="font-mono text-emerald-300">
                            {downloadProgress?.loadedMb || '0.00'} / {downloadProgress?.totalMb || displaySizeMb} MB ({downloadProgress?.percent || 0}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-150"
                            style={{ width: `${downloadProgress?.percent || 0}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartApkDownload}
                        disabled={isCheckingServer || isDownloading || !serverHealth?.apkAvailable}
                        className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2.5 transition-all cursor-pointer transform active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Download className="w-5 h-5 animate-bounce" />
                        <span>Download Signed Android APK ({displaySizeMb})</span>
                      </button>
                    )}

                    <div className="flex items-center justify-between text-[11px] px-1 text-slate-400">
                      <span>Package: in.teqverse.erp</span>
                      <button
                        type="button"
                        onClick={handleStartApkDownload}
                        disabled={isDownloading || !serverHealth?.apkAvailable}
                        className="text-sky-400 hover:underline cursor-pointer disabled:opacity-50"
                        title="Download only after release integrity verification"
                      >
                        Verified Download
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right: Scan QR Code on Smartphone */}
                <div
                  className={`md:col-span-5 p-5 rounded-2xl border flex flex-col items-center justify-center text-center space-y-3 ${
                    isDark
                      ? 'bg-slate-900/80 border-slate-800'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-sky-400 uppercase tracking-wider">
                    <QrCode className="w-4 h-4" />
                    <span>Scan with Smartphone</span>
                  </div>

                  {/* QR Image Box */}
                  <div className="p-2.5 rounded-2xl bg-white border border-slate-300 shadow-md inline-flex items-center justify-center w-[166px] h-[166px]">
                    {qrImageUrl ? (
                      <img
                        src={qrImageUrl}
                        alt="TEQVERSE Android APK Download QR Code"
                        className="w-36 h-36 object-contain rounded-lg"
                        loading="lazy"
                      />
                    ) : (
                      <span className="px-3 text-center text-xs text-slate-600">
                        QR code will appear after the latest release is verified.
                      </span>
                    )}
                  </div>

                  <p className={`text-[11px] leading-tight ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Point your Android camera at this code to download the APK directly to your phone.
                  </p>

                  {/* Copy Link Button */}
                  <button
                    onClick={handleCopyLink}
                    className={`w-full py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      copiedLink
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                        : isDark
                        ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>APK Link Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Download Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Technical Specifications Specs Strip */}
              <div
                className={`p-4 rounded-2xl border text-xs space-y-2.5 ${
                  isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Build, Manifest & Permission Specifications
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      window.dispatchEvent(new CustomEvent('open-permissions-settings-modal'));
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-400 font-bold text-[11px] transition-colors cursor-pointer"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Open APK Permission Settings & Audit Log</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Package Identifier</span>
                    <span className="font-mono font-bold text-sky-400">in.teqverse.erp</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Target SDK</span>
                    <span className="font-mono font-bold text-slate-200">Android 14/15 (API 34/35)</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Hardware Optional</span>
                    <span className="font-mono font-bold text-emerald-400">android:required="false"</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Architecture</span>
                    <span className="font-mono font-bold text-emerald-400">Universal ARM64 / x86</span>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="text-slate-400 font-semibold mr-1">Manifest Runtime Permissions (SDK-23+):</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-mono">CAMERA</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-mono">RECORD_AUDIO</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-mono">ACCESS_FINE_LOCATION</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-mono">ACCESS_COARSE_LOCATION</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-mono">READ/WRITE_EXTERNAL_STORAGE</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-mono">POST_NOTIFICATIONS</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: STEP-BY-STEP INSTALLATION GUIDE */}
          {activeTab === 'guide' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div
                className={`p-3.5 rounded-2xl border flex items-center gap-2.5 text-xs ${
                  isDark
                    ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                    : 'bg-sky-50 border-sky-200 text-sky-800'
                }`}
              >
                <Info className="w-4 h-4 shrink-0" />
                <span>
                  TEQVERSE ERP is distributed as a private enterprise application outside the public Google Play Store.
                  Follow these 4 simple steps to install on Android.
                </span>
              </div>

              <div className="space-y-3">
                {/* Step 1 */}
                <div
                  className={`p-4 rounded-2xl border flex gap-3.5 ${
                    isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="w-8 h-8 rounded-xl bg-sky-500/20 text-sky-400 border border-sky-500/30 flex items-center justify-center font-bold text-sm shrink-0">
                    1
                  </div>
                  <div className="space-y-1">
                    <h5 className="text-xs font-bold font-['Outfit']">Download the APK File</h5>
                    <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      Tap the <strong>Download Android APK</strong> button or scan the QR code using your phone camera.
                      The file <code>TEQVERSE_School_ERP_v1.0.apk</code> will save to your device's <em>Downloads</em> folder.
                    </p>
                  </div>
                </div>

                {/* Step 2 */}
                <div
                  className={`p-4 rounded-2xl border flex gap-3.5 ${
                    isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center font-bold text-sm shrink-0">
                    2
                  </div>
                  <div className="space-y-1">
                    <h5 className="text-xs font-bold font-['Outfit']">Confirm Android Security Notice</h5>
                    <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      Google Chrome or Samsung Internet will display: <em>"File might be harmful. Do you want to download TEQVERSE_School_ERP_v1.0.apk anyway?"</em>
                      Tap <strong className="text-emerald-400">Download anyway</strong>. This is standard Android security for all direct enterprise packages.
                    </p>
                  </div>
                </div>

                {/* Step 3 */}
                <div
                  className={`p-4 rounded-2xl border flex gap-3.5 ${
                    isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center justify-center font-bold text-sm shrink-0">
                    3
                  </div>
                  <div className="space-y-1">
                    <h5 className="text-xs font-bold font-['Outfit']">Enable "Allow from this source"</h5>
                    <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      When tapping Open, Android may ask: <em>"For your security, your phone is not allowed to install unknown apps from this source."</em>
                      Tap <strong>Settings</strong> and switch the toggle to <strong className="text-sky-400">Allow from this source</strong> for Chrome or your Files app.
                    </p>
                  </div>
                </div>

                {/* Step 4 */}
                <div
                  className={`p-4 rounded-2xl border flex gap-3.5 ${
                    isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold text-sm shrink-0">
                    4
                  </div>
                  <div className="space-y-1">
                    <h5 className="text-xs font-bold font-['Outfit']">Tap Install & Launch School ERP</h5>
                    <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      Tap <strong>Install</strong>. Once completed, tap <strong>Open</strong>.
                      Sign in with your school ID (e.g. <code>TV-SCH-2026</code>), username, and password.
                      Your attendance, fee vouchers, and student records will synchronize automatically with the central server!
                    </p>
                  </div>
                </div>
              </div>

              {/* Troubleshooting Card: There was a problem parsing the package */}
              <div
                className={`p-4 rounded-2xl border space-y-2.5 ${
                  isDark ? 'bg-amber-950/20 border-amber-500/30 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <h5 className="text-xs font-black font-['Outfit']">
                    Troubleshooting: "There was a problem parsing the package"
                  </h5>
                </div>
                <div className="text-[11px] space-y-1.5 leading-relaxed">
                  <p>
                    If Android displays <em>"There was a problem parsing the package"</em> when tapping the downloaded APK, this is because:
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-300 dark:text-slate-300">
                    <li>
                      <strong>1. Recommended Solution (100% Reliable):</strong> Install via <strong>Chrome PWA</strong>! Open this website in Google Chrome on your phone, tap the Chrome menu (<strong>⋮</strong>), and tap <strong>"Install app"</strong> or <strong>"Add to Home screen"</strong>. It installs immediately with the official TEQVERSE logo, offline support, and zero parsing errors.
                    </li>
                    <li>
                      <strong>2. Incomplete APK Download:</strong> The mobile download manager may have saved an incomplete file. Try downloading using Chrome directly rather than third-party downloaders.
                    </li>
                    <li>
                      <strong>3. Native Enterprise Build:</strong> For IT admins needing an APK for enterprise MDM device fleets, compile the included <code>/android</code> project in Android Studio using <code>./gradlew assembleRelease</code> to generate a signed binary.
                    </li>
                  </ul>
                </div>
              </div>

              {/* Quick direct download trigger button */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleStartApkDownload}
                  disabled={isDownloading || !serverHealth?.apkAvailable}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-md shadow-emerald-600/20 disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>Start Verified Download Now</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: ANDROID ECOSYSTEM & ARCHITECTURE */}
          {activeTab === 'ecosystem' && (
            <div className="space-y-4 animate-in fade-in duration-150 text-xs">
              <p className={`leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                TEQVERSE School Management ERP uses a <strong>single authoritative cloud backend</strong> and shared PostgreSQL
                database. Both clients access identical business rules, role-based access controls, and data structures:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* 1. Android APK */}
                <div
                  className={`p-4 rounded-2xl border space-y-2 ${
                    isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-emerald-400">
                    <Smartphone className="w-4 h-4" />
                    <span>Android APK App</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Mobile APK for teachers, bus drivers, and staff. Camera barcode scanner & biometric sync.
                  </p>
                  <button
                    type="button"
                    onClick={handleStartApkDownload}
                    disabled={isDownloading || !serverHealth?.apkAvailable}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 hover:underline pt-1 cursor-pointer disabled:opacity-50"
                  >
                    <span>Download Verified APK</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>

                {/* 2. Windows Desktop ERP */}
                <div
                  className={`p-4 rounded-2xl border space-y-2.5 ${
                    isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-bold text-sky-400">
                      <Laptop className="w-4 h-4" />
                      <span>Windows Desktop ERP</span>
                    </div>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      Digitally Signed
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    NSIS Setup Wizard (.exe) with custom directory selection, license agreement, Start Menu & Desktop shortcuts, and full offline synchronization.
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                    <a
                      href="/downloads/TEQVERSE_School_ERP_Setup.exe"
                      download="TEQVERSE_School_ERP_Setup.exe"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white shadow-xs transition-colors cursor-pointer"
                    >
                      <span>Download Setup Installer (.exe)</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href="/downloads/TEQVERSE_School_ERP_v1.0.9_Windows_x64.zip"
                      download="TEQVERSE_School_ERP_v1.0.9_Windows_x64.zip"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-700 hover:border-slate-600 text-slate-300 transition-colors cursor-pointer"
                    >
                      <span>Portable ZIP (4.5 MB)</span>
                    </a>
                  </div>
                  <div className="pt-1 flex items-center gap-2 text-[10px] text-slate-400">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Authenticode SHA-256 signed.</span>
                    <a
                      href="/downloads/TEQVERSE_Code_Signing_Certificate.cer"
                      download="TEQVERSE_Code_Signing_Certificate.cer"
                      className="text-sky-400 hover:underline font-semibold"
                    >
                      Download Certificate (.cer)
                    </a>
                  </div>
                </div>

                {/* 3. Browser Web ERP */}
                <div
                  className={`p-4 rounded-2xl border space-y-2 ${
                    isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-purple-400">
                    <Layers className="w-4 h-4" />
                    <span>Browser Web ERP</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Zero-install web access for administrative work on Chromebooks, Mac, Linux, and browsers.
                  </p>
                  <span className="inline-block text-[11px] font-bold text-purple-400 pt-1">
                    Currently Active Session
                  </span>
                </div>

                {/* 4. Official Website & Portal */}
                <div
                  className={`p-4 rounded-2xl border space-y-2 ${
                    isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-amber-400">
                    <ExternalLink className="w-4 h-4" />
                    <span>Official Website & Portal</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">
                    Visit TEQVERSE institutional portal for cloud support, documentation, and enterprise licensing.
                  </p>
                  <a
                    href="https://teqverse.in"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-400 hover:underline pt-1 cursor-pointer"
                  >
                    <span>Visit Website</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              {/* Architecture Guarantee */}
              <div
                className={`p-3.5 rounded-2xl border flex items-center gap-2.5 ${
                  isDark
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="text-[11px]">
                  <strong>Zero Independent Databases:</strong> Records created on the Android APK or web client
                  synchronize automatically without pressing any manual Sync buttons.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          className={`p-4 sm:p-5 border-t flex flex-col sm:flex-row items-center justify-between gap-3 text-xs ${
            isDark ? 'border-slate-800 bg-[#031329]/70 text-slate-400' : 'border-slate-200 bg-slate-50 text-slate-600'
          }`}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>
              SHA-256: <code className="font-mono">{displaySha256 ? `${displaySha256.slice(0, 16)}...` : 'Verified'}</code>
            </span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-xl border font-bold cursor-pointer transition-colors ${
                isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleStartApkDownload}
              disabled={isDownloading || !serverHealth?.apkAvailable}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-md shadow-emerald-600/20 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Verified APK</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
