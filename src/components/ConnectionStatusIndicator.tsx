import React, { useState, useEffect, useRef } from 'react';
import {
  Wifi,
  WifiOff,
  Database,
  CheckCircle2,
  HardDrive,
  RefreshCw,
  ChevronDown,
  Save,
  Cloud,
  AlertTriangle
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { syncEngine, SyncEngineStatus } from '../services/syncEngine';

export const ConnectionStatusIndicator: React.FC = () => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [status, setStatus] = useState<SyncEngineStatus>(() => syncEngine.getStatus());
  const [isOpen, setIsOpen] = useState(false);
  const [justSynced, setJustSynced] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleSyncUpdate = (e: any) => {
      const newStatus = e.detail || syncEngine.getStatus();
      setStatus(newStatus);
    };

    window.addEventListener('teqverse_sync_updated', handleSyncUpdate);

    // Close popover when clicking outside
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      window.removeEventListener('teqverse_sync_updated', handleSyncUpdate);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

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

  const isOnline = status.isOnline;
  const tooltipText = `Cloud Sync: ${isOnline ? 'Online & Reachable' : 'Offline / Backend Unreachable'} • Pending: ${status.pendingCount}`;

  return (
    <div className="relative" ref={popoverRef}>
      {/* Sync Status Indicator Button with Tooltip */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold cursor-pointer transition-all border shadow-xs ${
          isOnline
            ? isDark
              ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
              : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
            : isDark
            ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-300 animate-pulse'
            : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900 animate-pulse'
        }`}
        title={tooltipText}
        aria-label="Sync Status"
      >
        <span
          className={`w-2 h-2 rounded-full ${
            isOnline ? 'bg-emerald-400' : 'bg-amber-400'
          }`}
        />
        {isOnline ? (
          <>
            <Wifi className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="hidden xl:inline text-[11px] font-bold">Online</span>
            <span className="hidden 2xl:inline text-[10px] opacity-80">• Cloud DB</span>
          </>
        ) : (
          <>
            <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="text-[11px] font-bold">Offline</span>
            <span className="hidden sm:inline text-[10px] opacity-85">• Local Outbox</span>
          </>
        )}
        <ChevronDown className="w-3 h-3 opacity-60 ml-0.5" />
      </button>

      {/* Popover Card */}
      {isOpen && (
        <div
          className={`absolute left-0 sm:left-auto sm:right-0 mt-2 w-72 sm:w-80 rounded-2xl border shadow-2xl p-4 z-50 animate-in fade-in duration-100 ${
            isDark
              ? 'bg-[#030d1d] border-slate-700 text-slate-100 shadow-slate-950/90'
              : 'bg-white border-slate-200 text-slate-900 shadow-slate-300/60'
          }`}
        >
          {/* Status Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-3">
            <div className="flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                  isOnline
                    ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                }`}
              >
                {isOnline ? <Wifi className="w-4 h-4" /> : <HardDrive className="w-4 h-4" />}
              </div>
              <div>
                <div className="font-bold text-xs flex items-center gap-1.5">
                  <span>{isOnline ? 'Cloud Enclave Connected' : 'Offline Local Storage'}</span>
                  <span
                    className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
                      isOnline
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-amber-500/20 text-amber-400'
                    }`}
                  >
                    {isOnline ? 'ONLINE' : 'OFFLINE'}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {isOnline
                    ? 'Connected to authoritative cloud backend'
                    : 'Queuing mutations in local outbox'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleManualSync}
              disabled={status.isSyncing}
              className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                status.isSyncing
                  ? 'bg-sky-500/20 text-sky-400 border-sky-500/30'
                  : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/30'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${status.isSyncing ? 'animate-spin' : ''}`} />
              <span>{status.isSyncing ? 'Syncing' : justSynced ? 'Synced!' : 'Sync Now'}</span>
            </button>
          </div>

          {/* Details List */}
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800/80">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 text-[11px]">
                <Database className="w-3.5 h-3.5 text-sky-500" />
                Backend Sync Engine:
              </span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 text-[11px] flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                {status.isRealtimeConnected ? 'Live SSE Active' : 'Polling Ready'}
              </span>
            </div>

            <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800/80">
              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 text-[11px]">
                <HardDrive className="w-3.5 h-3.5 text-amber-500" />
                Pending Outbox:
              </span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-200 text-[11px]">
                {status.pendingCount} record{status.pendingCount === 1 ? '' : 's'}
              </span>
            </div>

            {status.lastError && (
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                <span className="leading-tight">{status.lastError}</span>
              </div>
            )}

            <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/20 text-[11px] leading-relaxed text-sky-800 dark:text-sky-300">
              <strong className="block font-bold mb-0.5">Bidirectional Synchronization:</strong>
              When online, web app and Android APK synchronize instantly with the shared authoritative database.
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
            <span>Sync Node: TQ-SRV-2026</span>
            <button
              onClick={() => setIsOpen(false)}
              className="text-sky-600 dark:text-sky-400 font-bold hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
