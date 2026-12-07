import React, { useState, useEffect } from 'react';
import { X, RefreshCw, CheckCircle2, AlertTriangle, Cloud, Clock, Wifi, WifiOff } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { syncEngine } from '../services/syncEngine';

interface DiagnosticsData {
  success: boolean;
}

interface DataConsistencyDiagnosticsModalProps {
  onClose: () => void;
  clientScholarCount: number;
}

export const DataConsistencyDiagnosticsModal: React.FC<DataConsistencyDiagnosticsModalProps> = ({ onClose }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncTimestamp, setLastSyncTimestamp] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState(() => syncEngine.getStatus());

  const refreshStatus = () => {
    setSyncStatus(syncEngine.getStatus());
    setLastSyncTimestamp(syncEngine.getStatus().lastSyncTimestamp || null);
  };

  const fetchAuditData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.fetchDiagnostics();
      if (res.status !== 200 || !res.data?.success) {
        setError(res.error || 'Unable to check cloud sync service');
      }
    } catch (e: any) {
      setError(e?.message || 'Unable to connect to the sync service');
    } finally {
      refreshStatus();
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchAuditData();
  }, []);

  const handleForceSync = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setError(null);
    try {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('teqverse_force_cloud_sync'));
      }
      await syncEngine.triggerSync(true);
      refreshStatus();
      await fetchAuditData();
    } catch (e: any) {
      setError(e?.message || 'Cloud sync could not be completed');
    } finally {
      refreshStatus();
      setRefreshing(false);
    }
  };

  const pendingCount = syncStatus.pendingCount ?? 0;
  const conflictCount = syncStatus.conflictCount ?? 0;
  const isRealtimeConnected = Boolean(syncStatus.isRealtimeConnected);
  const lastSync = lastSyncTimestamp
    ? new Date(lastSyncTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : 'Not synced yet';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-sky-100 p-2.5 text-sky-600 dark:bg-sky-950 dark:text-sky-400">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Cloud Sync</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Keep this device up to date</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close sync panel" className="rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                {conflictCount > 0 ? <AlertTriangle className="h-5 w-5 text-amber-500" /> : <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
                Sync status
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${conflictCount > 0 ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'}`}>
                {conflictCount > 0 ? 'Needs attention' : refreshing ? 'Syncing' : 'Ready'}
              </span>
            </div>
            {loading ? (
              <p className="mt-3 text-sm text-slate-500">Checking sync service...</p>
            ) : error ? (
              <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>
            ) : (
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Use cloud sync to refresh the latest school data on this device.</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
              <p className="text-xs text-slate-500">Pending changes</p>
              <p className="mt-1 text-2xl font-bold text-amber-600">{pendingCount}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
              <p className="text-xs text-slate-500">Sync conflicts</p>
              <p className={`mt-1 text-2xl font-bold ${conflictCount ? 'text-rose-600' : 'text-emerald-600'}`}>{conflictCount}</p>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 dark:border-slate-800">
            <span className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              {isRealtimeConnected ? <Wifi className="h-4 w-4 text-emerald-500" /> : <WifiOff className="h-4 w-4 text-amber-500" />}
              Live sync connection
            </span>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{isRealtimeConnected ? 'Connected' : 'Polling mode'}</span>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 dark:border-slate-800">
            <span className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <Clock className="h-4 w-4" /> Last successful sync
            </span>
            <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">{lastSync}</span>
          </div>

          <button
            onClick={handleForceSync}
            disabled={refreshing || loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
          <button onClick={onClose} className="rounded-xl bg-slate-200 px-5 py-2 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
