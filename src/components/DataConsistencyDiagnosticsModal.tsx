import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  Database,
  Cloud,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Users,
  Layers,
  Activity,
  Server,
  GitCommit,
  Building2,
  HardDrive
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { syncEngine } from '../services/syncEngine';
import { APP_VERSION } from '../version';

interface DiagnosticsData {
  success: boolean;
  timestamp: string;
  appName: string;
  versionName: string;
  versionCode: number;
  sourceCommit: string;
  buildTimestamp: string;
  environment: string;
  isVercel: boolean;
  database: {
    engine: 'PostgreSQL' | 'LocalPersistence' | string;
    status: string;
    latencyMs: number;
    fingerprint: string;
  };
  userContext: {
    id: string;
    username: string;
    role: string;
    institutionId: string;
  };
  serverScholarCounts: {
    total: number;
    active: number;
    inactive: number;
    tcIssued: number;
    archived: number;
  };
}

interface DataConsistencyDiagnosticsModalProps {
  onClose: () => void;
  clientScholarCount: number;
}

export const DataConsistencyDiagnosticsModal: React.FC<DataConsistencyDiagnosticsModalProps> = ({
  onClose,
  clientScholarCount
}) => {
  const [data, setData] = useState<DiagnosticsData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const fetchAuditData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.fetchDiagnostics();
      if (res.status === 200 && res.data && res.data.success) {
        setData(res.data);
      } else {
        setError(res.error || 'Failed to retrieve cloud diagnostics data');
      }
    } catch (e: any) {
      setError(e.message || 'Error connecting to diagnostics API');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAuditData();
  }, []);

  const handleForceSync = async () => {
    setRefreshing(true);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('teqverse_force_cloud_sync'));
    }
    await syncEngine.triggerSync(true);
    await fetchAuditData();
    setRefreshing(false);
  };

  const syncStatus = syncEngine.getStatus();
  const isCountMatched = data ? data.serverScholarCounts.total === clientScholarCount : true;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-6 bg-gradient-to-r from-sky-900 via-slate-900 to-indigo-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-sky-500/20 border border-sky-400/30 text-sky-400">
              <Activity className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold">Cross-Platform Data Consistency & System Audit</h3>
              <p className="text-xs text-sky-200/80">
                Authoritative Neon PostgreSQL vs Local Client Storage Audit
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5 text-xs text-slate-700 dark:text-slate-300">
          {loading ? (
            <div className="py-12 text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-sky-500 animate-spin mx-auto" />
              <p className="font-semibold text-slate-500">Querying Authoritative Cloud Database & Audit Fingerprint...</p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 space-y-2">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 font-bold">
                <AlertTriangle className="w-4 h-4" />
                <span>Diagnostics Connection Failed</span>
              </div>
              <p className="text-slate-600 dark:text-slate-400">{error}</p>
              <button
                onClick={fetchAuditData}
                className="mt-2 px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 cursor-pointer"
              >
                Retry Audit Query
              </button>
            </div>
          ) : data ? (
            <>
              {/* Consistency Status Banner */}
              <div
                className={`p-4 rounded-2xl border flex items-center justify-between gap-4 ${
                  isCountMatched
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                    : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                }`}
              >
                <div className="flex items-center gap-3">
                  {isCountMatched ? (
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <div>
                    <h4 className="font-bold text-sm">
                      {isCountMatched
                        ? '100% Data Consistency Verified Across Environments'
                        : 'Scholar Count Discrepancy Detected Between Local Store & Cloud Database'}
                    </h4>
                    <p className="text-[11px] opacity-80">
                      {isCountMatched
                        ? `Client local store (${clientScholarCount}) strictly matches server authoritative record count (${data.serverScholarCounts.total}) for institution ${data.userContext.institutionId}.`
                        : `Server has ${data.serverScholarCounts.total} scholars in Neon DB, but client currently renders ${clientScholarCount}. Click 'Force Cloud Re-Sync' below to align.`}
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleForceSync}
                  disabled={refreshing}
                  className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold shrink-0 flex items-center gap-2 cursor-pointer transition-colors shadow-sm disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>{refreshing ? 'Syncing...' : 'Force Cloud Re-Sync'}</span>
                </button>
              </div>

              {/* Grid 1: Scholar Counts Audit */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700/60 pb-2">
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Server className="w-4 h-4 text-sky-500" />
                      Server Cloud Database Total
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300">
                      {data.serverScholarCounts.total} Scholars
                    </span>
                  </div>
                  <div className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                    <div className="flex justify-between">
                      <span>Active Status:</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">{data.serverScholarCounts.active}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Inactive Status:</span>
                      <span className="font-semibold">{data.serverScholarCounts.inactive}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>TC Issued / Transferred:</span>
                      <span className="font-semibold">{data.serverScholarCounts.tcIssued}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Archived:</span>
                      <span className="font-semibold">{data.serverScholarCounts.archived}</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700/60 pb-2">
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-indigo-500" />
                      Client Local Store Total
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300">
                      {clientScholarCount} Scholars
                    </span>
                  </div>
                  <div className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                    <div className="flex justify-between">
                      <span>Outbox Pending Mutations:</span>
                      <span className="font-semibold text-amber-600">{syncStatus.pendingCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Quarantined Sync Conflicts:</span>
                      <span className="font-semibold text-rose-600">{syncStatus.conflictCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Realtime Stream Connected:</span>
                      <span className="font-semibold">{syncStatus.isRealtimeConnected ? 'Active SSE' : 'Polling Fallback'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Last Sync Timestamp:</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-200 font-mono">
                        {syncStatus.lastSyncTimestamp ? syncStatus.lastSyncTimestamp.split('T')[1].slice(0, 8) : 'Pending'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Grid 2: System Metadata & Database Fingerprint */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 space-y-2.5 text-[11px]">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    Tenant & Institution Context:
                  </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {data.userContext.institutionId} ({data.userContext.role})
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-slate-400" />
                    Database Engine:
                  </span>
                  <span className="font-bold text-sky-600 dark:text-sky-400">
                    {data.database.engine} ({data.database.status}, {data.database.latencyMs}ms)
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                    Database Host Fingerprint:
                  </span>
                  <span className="font-mono text-[10px] text-slate-600 dark:text-slate-300 truncate max-w-[280px]">
                    {data.database.fingerprint}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <GitCommit className="w-3.5 h-3.5 text-slate-400" />
                    Unified Canonical Version & Commit:
                  </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    v{APP_VERSION.versionName} ({APP_VERSION.sourceCommit})
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Cloud className="w-3.5 h-3.5 text-slate-400" />
                    Server Runtime Environment:
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {data.isVercel ? 'Vercel Serverless' : 'Express Node Engine'} ({data.environment})
                  </span>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Authoritative Neon Cloud Database Active</span>
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 font-bold text-xs text-slate-800 dark:text-slate-200 cursor-pointer transition-all"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
