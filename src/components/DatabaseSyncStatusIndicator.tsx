import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Database,
  Cloud,
  CloudOff,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Wifi,
  WifiOff,
  ChevronDown,
  HardDrive,
  Clock,
  Activity,
  X,
  Server
} from 'lucide-react';
import { syncEngine, SyncEngineStatus } from '../services/syncEngine';
import { useTheme } from '../context/ThemeContext';

interface DatabaseSyncStatusIndicatorProps {
  className?: string;
  onOpenConflictModal?: () => void;
  onOpenDiagnostics?: () => void;
}

export const DatabaseSyncStatusIndicator: React.FC<DatabaseSyncStatusIndicatorProps> = ({
  className = '',
  onOpenConflictModal,
  onOpenDiagnostics
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [status, setStatus] = useState<SyncEngineStatus>(() => syncEngine.getStatus());
  const [isOpen, setIsOpen] = useState(false);
  const [justSynced, setJustSynced] = useState(false);
  const [panelTop, setPanelTop] = useState<number>(84);
  const triggerContainerRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  const updateDrawerPosition = useCallback(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const headerEl = document.getElementById('teqverse-app-header') || document.querySelector('header');
    if (headerEl) {
      const rect = headerEl.getBoundingClientRect();
      setPanelTop(Math.max(Math.round(rect.bottom + 6), 56));
    } else if (triggerContainerRef.current) {
      const rect = triggerContainerRef.current.getBoundingClientRect();
      setPanelTop(Math.max(Math.round(rect.bottom + 8), 56));
    }
  }, []);

  // Subscribe to syncEngine status updates
  useEffect(() => {
    const handleSyncUpdate = (e: any) => {
      const newStatus = e.detail || syncEngine.getStatus();
      setStatus(newStatus);
    };

    const handleOnline = () => {
      setStatus(syncEngine.getStatus());
    };

    const handleOffline = () => {
      setStatus(syncEngine.getStatus());
    };

    window.addEventListener('teqverse_sync_updated', handleSyncUpdate);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('teqverse_sync_updated', handleSyncUpdate);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Position calculation, outside click, and Escape key handling when drawer is open
  useEffect(() => {
    if (!isOpen) return;
    updateDrawerPosition();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerContainerRef.current &&
        !triggerContainerRef.current.contains(target) &&
        drawerRef.current &&
        !drawerRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    window.addEventListener('resize', updateDrawerPosition);
    window.addEventListener('scroll', updateDrawerPosition, true);
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('resize', updateDrawerPosition);
      window.removeEventListener('scroll', updateDrawerPosition, true);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, updateDrawerPosition]);

  const handleManualSync = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (status.isSyncing) return;
    setJustSynced(false);
    const res = await syncEngine.triggerSync(true);
    if (res.success) {
      setJustSynced(true);
      setTimeout(() => setJustSynced(false), 3500);
    }
  };

  const handleRetryFailed = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (status.isSyncing) return;
    await syncEngine.retryFailedOperations();
  };

  // Format last sync timestamp ONLY after a verified authenticated exchange
  const formatSyncTime = (isoString: string | null) => {
    if (!isoString) return 'No verified sync yet';
    try {
      const date = new Date(isoString);
      if (isNaN(date.getTime())) return 'No verified sync yet';
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return 'No verified sync yet';
    }
  };

  const hasIssues = status.conflictCount > 0 || status.failedCount > 0;
  const hasPending = status.pendingCount > 0;
  const isVerified = status.verifiedRecordCount > 0 && Boolean(status.lastSyncTimestamp);

  // Determine visual color scheme based on truthful syncEngine state
  const getBadgeStyle = () => {
    if (status.conflictCount > 0 || status.failedCount > 0) {
      return isDark
        ? 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/40 text-rose-300'
        : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-800';
    }
    if (status.isSyncing) {
      return isDark
        ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/40 text-sky-300'
        : 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-800';
    }
    if (!status.isOnline) {
      return isDark
        ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-300'
        : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900';
    }
    if (status.pendingCount > 0 || !isVerified) {
      return isDark
        ? 'bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-500/40 text-indigo-300'
        : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-300 text-indigo-800';
    }
    // Online & Verified
    return isDark
      ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
      : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800';
  };

  // Truthful Outbox Summary Text (Requirement C7: Never say "All Changes Pushed" when pending, failed, or conflict remain)
  const getOutboxSummaryLabel = () => {
    if (status.conflictCount > 0) {
      return (
        <span className="text-rose-400 font-mono">
          {status.conflictCount} conflict{status.conflictCount === 1 ? '' : 's'} active
        </span>
      );
    }
    if (status.failedCount > 0) {
      return (
        <span className="text-rose-400 font-mono">
          {status.failedCount} failed in outbox
        </span>
      );
    }
    if (status.pendingCount > 0) {
      return (
        <span className="text-amber-400 font-mono">
          {status.pendingCount} pending in outbox
        </span>
      );
    }
    if (!isVerified) {
      return <span className="text-sky-400">Outbox Empty (Unverified)</span>;
    }
    return <span className="text-emerald-400">All Changes Pushed</span>;
  };

  // Truthful Verification Banner Message (Requirement C8: Never say "Synced with Cloud DB (0 records verified)")
  const getVerificationMessage = () => {
    if (status.lastSyncMessage) {
      if (status.lastSyncMessage.includes('(0 records verified)')) {
        return 'Connected — no records verified';
      }
      return status.lastSyncMessage;
    }
    if (status.verifiedRecordCount > 0) {
      return `Synced with Cloud DB (${status.verifiedRecordCount} records verified)`;
    }
    return 'Connected — no records verified';
  };

  const syncPanelContent = isOpen ? (
    <div
      ref={drawerRef}
      role="dialog"
      aria-label="Cloud Sync Diagnostics Panel"
      data-testid="cloud-sync-diagnostics-panel"
      style={{ top: `${panelTop}px`, zIndex: 9990 }}
      className={`fixed left-2 right-2 sm:left-auto sm:right-4 sm:w-96 max-w-[calc(100vw-1rem)] max-h-[calc(100vh-5.5rem)] overflow-y-auto rounded-2xl border shadow-2xl p-4 animate-in fade-in zoom-in-95 duration-150 ${
        isDark
          ? 'bg-[#041226] border-slate-700 text-slate-100 shadow-slate-950/95'
          : 'bg-white border-slate-200 text-slate-900 shadow-slate-400/40'
      }`}
    >
      {/* Header Strip */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800/80 mb-3 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              hasIssues
                ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                : status.isOnline
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
            }`}
          >
            <Database className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-bold font-['Outfit'] flex items-center gap-1.5 flex-wrap">
              <span>Database Sync Engine</span>
              {status.isOnline ? (
                <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  Online
                </span>
              ) : (
                <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  Offline
                </span>
              )}
            </h4>
            <p className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Authoritative PostgreSQL &amp; Durable Outbox
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Quick Trigger Button */}
          <button
            type="button"
            onClick={handleManualSync}
            disabled={status.isSyncing}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              status.isSyncing
                ? 'bg-sky-500/20 text-sky-400 border-sky-500/30 opacity-70 cursor-not-allowed'
                : isDark
                ? 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border-sky-500/40'
                : 'bg-sky-50 hover:bg-sky-100 text-sky-700 border-sky-200'
            }`}
            title="Trigger backend cloud sync now"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${status.isSyncing ? 'animate-spin text-sky-400' : ''}`} />
            <span className="text-[10px]">Sync Now</span>
          </button>

          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Close Sync Diagnostics Panel"
            className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
              isDark
                ? 'border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800'
                : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Requirement C10: Explicit Pending, Synced, Failed, and Conflict Counts */}
      <div className="grid grid-cols-4 gap-1.5 text-center mb-3" data-testid="sync-counts-grid">
        <div
          className={`p-2 rounded-xl border ${
            isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="text-[9px] uppercase font-bold text-slate-400">Pending</div>
          <div
            data-testid="sync-pending-count"
            className={`text-xs font-black font-mono mt-0.5 ${
              status.pendingCount > 0 ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            {status.pendingCount}
          </div>
        </div>
        <div
          className={`p-2 rounded-xl border ${
            isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="text-[9px] uppercase font-bold text-slate-400">Synced</div>
          <div
            data-testid="sync-synced-count"
            className="text-xs font-black font-mono mt-0.5 text-emerald-400"
          >
            {status.syncedCount}
          </div>
        </div>
        <div
          className={`p-2 rounded-xl border ${
            isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="text-[9px] uppercase font-bold text-slate-400">Failed</div>
          <div
            data-testid="sync-failed-count"
            className={`text-xs font-black font-mono mt-0.5 ${
              status.failedCount > 0 ? 'text-rose-400' : 'text-slate-400'
            }`}
          >
            {status.failedCount}
          </div>
        </div>
        <div
          className={`p-2 rounded-xl border ${
            isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="text-[9px] uppercase font-bold text-slate-400">Conflicts</div>
          <div
            data-testid="sync-conflict-count"
            className={`text-xs font-black font-mono mt-0.5 ${
              status.conflictCount > 0 ? 'text-rose-400' : 'text-slate-400'
            }`}
          >
            {status.conflictCount}
          </div>
        </div>
      </div>

      {/* Sync Engine Metrics Grid */}
      <div className="grid grid-cols-2 gap-2 text-xs mb-3">
        {/* Status 1: Network & Streaming */}
        <div
          className={`p-2.5 rounded-xl border ${
            isDark ? 'bg-slate-900/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1">
            {status.isOnline ? (
              <Wifi className="w-3 h-3 text-emerald-400" />
            ) : (
              <WifiOff className="w-3 h-3 text-amber-400" />
            )}
            <span>Real-Time Stream</span>
          </div>
          <div className="font-bold text-[11px] truncate">
            {status.isRealtimeConnected ? (
              <span className="text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                SSE Connected
              </span>
            ) : status.isOnline ? (
              <span className="text-sky-400">Polling (20s)</span>
            ) : (
              <span className="text-amber-400">Disconnected</span>
            )}
          </div>
        </div>

        {/* Status 2: Outbox Queue State */}
        <div
          className={`p-2.5 rounded-xl border ${
            isDark ? 'bg-slate-900/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1">
            <HardDrive className="w-3 h-3 text-sky-400" />
            <span>Outbox State</span>
          </div>
          <div className="font-bold text-[11px] truncate" data-testid="sync-outbox-state-label">
            {getOutboxSummaryLabel()}
          </div>
        </div>

        {/* Status 3: Database Backend */}
        <div
          className={`p-2.5 rounded-xl border ${
            isDark ? 'bg-slate-900/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1">
            <Cloud className="w-3 h-3 text-blue-400" />
            <span>Authoritative DB</span>
          </div>
          <div className="font-bold text-[11px] truncate">
            PostgreSQL ({status.verifiedRecordCount} verified)
          </div>
        </div>

        {/* Status 4: Last Verified Sync Time */}
        <div
          className={`p-2.5 rounded-xl border ${
            isDark ? 'bg-slate-900/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1">
            <Clock className="w-3 h-3 text-cyan-400" />
            <span>Last Verified Sync</span>
          </div>
          <div className="font-mono text-[10px] truncate" data-testid="sync-last-verified-time">
            {formatSyncTime(status.lastSyncTimestamp)}
          </div>
        </div>
      </div>

      {/* Requirement C11: Sanitized Diagnostic Telemetry (No Tokens, Secrets, or Student PII) */}
      <div
        data-testid="sync-sanitized-diagnostics"
        className={`mb-3 p-2.5 rounded-xl border text-[10px] space-y-1 font-mono ${
          isDark ? 'bg-slate-950/70 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-slate-400 flex items-center gap-1">
            <Server className="w-3 h-3 text-sky-400" />
            API Host:
          </span>
          <span className="font-bold truncate max-w-[185px]">{status.diagnostics?.apiHost || 'same-origin'}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400">App Version:</span>
          <span className="font-bold">v{status.diagnostics?.appVersion || '1.0.1 (101)'}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-400">Last HTTP / Error:</span>
          <span className="font-bold">
            {status.diagnostics?.lastHttpStatus ? `HTTP ${status.diagnostics.lastHttpStatus}` : 'N/A'}
            {status.diagnostics?.lastErrorCode ? ` (${status.diagnostics.lastErrorCode})` : ' (OK)'}
          </span>
        </div>
      </div>

      {/* Sync Engine Actionable Error Alert */}
      {(status.lastError || status.failedCount > 0) && !justSynced && (
        <div className="mb-3 p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="text-[11px] leading-tight font-semibold">
              {status.lastError || `${status.failedCount} outbox operation(s) failed`}
            </span>
          </div>
          {status.lastError &&
          (status.lastError.toLowerCase().includes('authentication') ||
            status.lastError.toLowerCase().includes('session expired')) ? (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                window.dispatchEvent(new CustomEvent('teqverse_reauth_requested'));
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] shrink-0 cursor-pointer transition-colors"
            >
              Sign In
            </button>
          ) : status.failedCount > 0 ? (
            <button
              type="button"
              onClick={handleRetryFailed}
              className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[10px] shrink-0 cursor-pointer transition-colors"
            >
              Retry
            </button>
          ) : null}
        </div>
      )}

      {/* Conflict Quarantine Alert if applicable */}
      {status.conflictCount > 0 && (
        <div className="mb-3 p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="text-[11px] font-bold">
              {status.conflictCount} sync conflict{status.conflictCount === 1 ? '' : 's'} quarantined
            </span>
          </div>
          {onOpenConflictModal && (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onOpenConflictModal();
              }}
              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-[10px] cursor-pointer"
            >
              Resolve
            </button>
          )}
        </div>
      )}

      {/* Truthful Sync Verification Status Banner */}
      {!status.lastError && status.failedCount === 0 && status.conflictCount === 0 && (
        <div
          data-testid="sync-verification-banner"
          className={`mb-3 p-2 rounded-xl border text-xs flex items-center gap-2 animate-in fade-in ${
            status.verifiedRecordCount > 0
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : 'bg-sky-500/15 border-sky-500/30 text-sky-300'
          }`}
        >
          <CheckCircle2
            className={`w-3.5 h-3.5 shrink-0 ${
              status.verifiedRecordCount > 0 ? 'text-emerald-400' : 'text-sky-400'
            }`}
          />
          <span className="text-[11px] font-bold">{getVerificationMessage()}</span>
        </div>
      )}

      {/* Diagnostics Button */}
      {onOpenDiagnostics && (
        <button
          type="button"
          onClick={() => {
            setIsOpen(false);
            onOpenDiagnostics();
          }}
          className="w-full mb-2.5 py-1.5 px-3 rounded-xl bg-sky-600/10 hover:bg-sky-600/20 text-sky-600 dark:text-sky-400 font-bold text-[11px] border border-sky-500/20 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Run Cross-Platform Data Audit &amp; Diagnostics</span>
        </button>
      )}

      {/* Footer Explanatory Note */}
      <div
        className={`p-2.5 rounded-xl text-[10px] leading-relaxed border ${
          isDark ? 'bg-slate-950/60 border-slate-900 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'
        }`}
      >
        <strong>Offline-First Guarantee:</strong> When offline, all fee payments, attendance roll calls, and student edits are securely saved in your local outbox and automatically synchronized when connectivity returns.
      </div>
    </div>
  ) : null;

  const totalActionableOutbox = status.pendingCount + status.failedCount;

  return (
    <div className={`relative flex items-center gap-1 ${className}`} ref={triggerContainerRef}>
      {/* One-Tap Direct Manual Cloud Sync Trigger Button (Always accessible on APK & Web) */}
      <button
        type="button"
        onClick={handleManualSync}
        disabled={status.isSyncing}
        className={`flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all border shadow-xs select-none ${
          status.isSyncing
            ? isDark
              ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
              : 'bg-sky-100 border-sky-300 text-sky-800'
            : justSynced && !hasIssues && !hasPending
            ? isDark
              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
              : 'bg-emerald-100 border-emerald-300 text-emerald-800'
            : isDark
            ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/30 text-sky-300'
            : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-700'
        }`}
        title="Manually synchronize with authoritative Cloud Backend"
        aria-label="Manual Cloud Sync"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${status.isSyncing ? 'animate-spin text-sky-400' : ''}`} />
        <span className="text-[11px] font-bold">
          {status.isSyncing ? 'Syncing' : justSynced && isVerified ? 'Synced!' : 'Sync'}
        </span>
      </button>

      {/* Primary Header Indicator Pill */}
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all border shadow-xs select-none ${getBadgeStyle()}`}
        title={`Database Sync Status: ${
          status.isSyncing
            ? 'Syncing with cloud database...'
            : status.conflictCount > 0
            ? `${status.conflictCount} conflicts detected`
            : status.failedCount > 0
            ? `${status.failedCount} failed operations in outbox`
            : !status.isOnline
            ? `Offline mode (${status.pendingCount} pending mutations)`
            : !isVerified
            ? 'Connected — no records verified yet'
            : status.isRealtimeConnected
            ? `Live Real-time SSE Connected (${status.verifiedRecordCount} records verified)`
            : `Online & Synced (${status.verifiedRecordCount} records verified)`
        }`}
        aria-label="Database Sync Status"
        aria-expanded={isOpen}
      >
        {/* Animated Status Dot */}
        <span className="relative flex h-2 w-2">
          {status.isSyncing ? (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75" />
          ) : status.isOnline && !hasIssues ? (
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-50" />
          ) : null}
          <span
            className={`relative inline-flex rounded-full h-2 w-2 ${
              status.conflictCount > 0 || status.failedCount > 0
                ? 'bg-rose-500'
                : status.isSyncing
                ? 'bg-sky-400'
                : !status.isOnline
                ? 'bg-amber-400'
                : !isVerified
                ? 'bg-indigo-400'
                : 'bg-emerald-500'
            }`}
          />
        </span>

        {/* Dynamic Icon */}
        {status.isSyncing ? (
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-sky-400 shrink-0" />
        ) : status.conflictCount > 0 || status.failedCount > 0 ? (
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
        ) : !status.isOnline ? (
          <CloudOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
        ) : (
          <Database className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
        )}

        {/* Text Label */}
        <span className="font-bold text-[11px] hidden sm:inline">
          {status.isSyncing ? (
            'Syncing...'
          ) : status.conflictCount > 0 ? (
            `${status.conflictCount} Conflicts`
          ) : status.failedCount > 0 ? (
            `${status.failedCount} Failed`
          ) : !status.isOnline ? (
            'Offline'
          ) : status.pendingCount > 0 ? (
            `${status.pendingCount} Outbox`
          ) : !isVerified ? (
            'Unverified'
          ) : status.isRealtimeConnected ? (
            'Live DB'
          ) : (
            'Synced'
          )}
        </span>

        {/* Small pending/failed badge if items are queued */}
        {totalActionableOutbox > 0 && !status.isSyncing && (
          <span
            className={`text-[9px] font-black px-1.5 py-0.2 rounded-full font-mono ${
              status.failedCount > 0
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                : !status.isOnline
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
            }`}
          >
            {totalActionableOutbox}
          </span>
        )}

        <ChevronDown
          className={`w-3 h-3 transition-transform duration-150 opacity-70 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {/* Portal-rendered Sync Diagnostics Panel so it NEVER renders behind Header, Nav, or Search Bar */}
      {isOpen && typeof document !== 'undefined' && document.body
        ? createPortal(syncPanelContent, document.body)
        : syncPanelContent}
    </div>
  );
};

