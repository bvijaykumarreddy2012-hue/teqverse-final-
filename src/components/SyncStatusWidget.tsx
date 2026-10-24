import React, { useState, useEffect } from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Database,
  Cloud,
  ChevronDown
} from 'lucide-react';
import { syncEngine, SyncEngineStatus } from '../services/syncEngine';

interface SyncStatusWidgetProps {
  onOpenConflictModal?: () => void;
  compact?: boolean;
}

export const SyncStatusWidget: React.FC<SyncStatusWidgetProps> = ({ onOpenConflictModal, compact = false }) => {
  const [status, setStatus] = useState<SyncEngineStatus>(() => syncEngine.getStatus());

  useEffect(() => {
    const handleUpdate = (e: any) => {
      setStatus(e.detail || syncEngine.getStatus());
    };

    window.addEventListener('teqverse_sync_updated', handleUpdate);
    return () => window.removeEventListener('teqverse_sync_updated', handleUpdate);
  }, []);

  const handleManualSync = (e: React.MouseEvent) => {
    e.stopPropagation();
    syncEngine.triggerSync(true);
  };

  if (compact) {
    return (
      <div className="flex items-center gap-1.5">
        <button
          onClick={handleManualSync}
          disabled={status.isSyncing}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
            status.conflictCount > 0
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-300 hover:bg-rose-500/25'
              : status.isSyncing
              ? 'bg-sky-500/15 border-sky-500/30 text-sky-300'
              : status.isOnline
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20'
              : 'bg-amber-500/15 border-amber-500/30 text-amber-300 hover:bg-amber-500/25'
          }`}
          title={
            status.conflictCount > 0
              ? `${status.conflictCount} Sync Conflicts Detected — Click to Resolve`
              : status.isOnline
              ? `Connected to Authoritative Cloud (${status.pendingCount} pending)`
              : `Operating Offline — ${status.pendingCount} pending outbox operations`
          }
        >
          {status.isSyncing ? (
            <RefreshCw className="w-3 h-3 animate-spin text-sky-400" />
          ) : status.conflictCount > 0 ? (
            <AlertTriangle className="w-3 h-3 text-rose-400" />
          ) : status.isOnline ? (
            <Wifi className="w-3 h-3 text-emerald-400" />
          ) : (
            <WifiOff className="w-3 h-3 text-amber-400" />
          )}

          <span>
            {status.isSyncing
              ? 'Syncing...'
              : status.conflictCount > 0
              ? `${status.conflictCount} Conflicts`
              : status.pendingCount > 0
              ? `${status.pendingCount} Outbox`
              : status.isRealtimeConnected
              ? 'Live Cloud'
              : status.isOnline
              ? 'Auto Sync'
              : 'Offline Mode'}
          </span>
        </button>

        {status.conflictCount > 0 && onOpenConflictModal && (
          <button
            onClick={onOpenConflictModal}
            className="px-2 py-0.5 rounded text-[10px] font-black bg-rose-600 hover:bg-rose-500 text-white cursor-pointer shadow-xs"
          >
            Resolve
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-xs space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Cloud className="w-4 h-4 text-sky-400" />
          <span className="font-bold text-white uppercase tracking-wider text-[11px]">
            Durable Cloud Sync Engine
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${status.isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          <span className="font-bold text-[11px] text-slate-300">
            {status.isOnline ? 'Cloud Reachable' : 'Offline Persistence Active'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-[10px] text-slate-400 font-semibold">Pending</div>
          <div className="text-sm font-black text-amber-400 font-mono mt-0.5">{status.pendingCount}</div>
        </div>
        <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-[10px] text-slate-400 font-semibold">Synced</div>
          <div className="text-sm font-black text-emerald-400 font-mono mt-0.5">{status.syncedCount}</div>
        </div>
        <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-[10px] text-slate-400 font-semibold">Failed</div>
          <div className={`text-sm font-black font-mono mt-0.5 ${status.failedCount > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
            {status.failedCount}
          </div>
        </div>
        <div className="p-2 rounded-lg bg-slate-950 border border-slate-800">
          <div className="text-[10px] text-slate-400 font-semibold">Conflicts</div>
          <div className={`text-sm font-black font-mono mt-0.5 ${status.conflictCount > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
            {status.conflictCount}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
        <span className="text-[10px] text-slate-400">
          Last Verified Sync: {status.lastSyncTimestamp ? new Date(status.lastSyncTimestamp).toLocaleTimeString() : 'No verified sync yet'}
        </span>
        <button
          onClick={handleManualSync}
          disabled={status.isSyncing}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${status.isSyncing ? 'animate-spin' : ''}`} />
          {status.isSyncing ? 'Syncing...' : 'Sync Now'}
        </button>
      </div>
    </div>
  );
};
