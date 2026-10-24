import React, { useState, useEffect } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle2,
  RefreshCw
} from 'lucide-react';
import { syncEngine } from '../services/syncEngine';
import { apiClient } from '../services/apiClient';

interface SyncConflictModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SyncConflictModal: React.FC<SyncConflictModalProps> = ({ isOpen, onClose }) => {
  const [conflicts, setConflicts] = useState<any[]>(() => syncEngine.getConflicts());
  const [selectedConflictId, setSelectedConflictId] = useState<string>('');
  const [isResolving, setIsResolving] = useState<boolean>(false);
  const [resolutionNotice, setResolutionNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [confirmStrategy, setConfirmStrategy] = useState<'KEEP_SERVER' | 'APPLY_LOCAL' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorNotice(null);
    setConfirmStrategy(null);
    const localConflicts = syncEngine.getConflicts();
    setConflicts(localConflicts);
    if (localConflicts.length > 0) {
      const firstId =
        localConflicts[0].id ||
        localConflicts[0].conflictId ||
        localConflicts[0].operationId ||
        localConflicts[0].operation_id ||
        '';
      setSelectedConflictId(firstId);
    }

    let cancelled = false;
    apiClient
      .get('/api/v1/sync/conflicts')
      .then(res => {
        if (cancelled) return;
        if (res.status === 200 && Array.isArray(res.data?.conflicts)) {
          const serverItems = res.data.conflicts;
          const combined = [...localConflicts];
          const seen = new Set(
            combined.map(c => c.id || c.conflictId || c.operationId || c.operation_id)
          );
          for (const sc of serverItems) {
            const key = sc.id || sc.conflictId || sc.operation_id || sc.operationId;
            if (key && !seen.has(key)) {
              combined.push(sc);
              seen.add(key);
            }
          }
          setConflicts(combined);
          if (combined.length > 0 && !selectedConflictId) {
            const firstId =
              combined[0].id ||
              combined[0].conflictId ||
              combined[0].operationId ||
              combined[0].operation_id ||
              '';
            setSelectedConflictId(firstId);
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const getConflictKey = (c: any) =>
    c?.id || c?.conflictId || c?.operationId || c?.operation_id || '';

  const activeConflict =
    conflicts.find(c => getConflictKey(c) === selectedConflictId) || conflicts[0];

  const executeResolution = async (strategy: 'KEEP_SERVER' | 'APPLY_LOCAL') => {
    setIsResolving(true);
    setConfirmStrategy(null);
    setErrorNotice(null);
    const targetId = getConflictKey(activeConflict);
    try {
      if (targetId) {
        await syncEngine.resolveConflict(targetId, strategy);
      } else {
        await syncEngine.resolveAllConflicts(strategy);
      }
      const remaining = syncEngine.getConflicts();
      setConflicts(remaining);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('teqverse_force_cloud_sync'));
      }
      setResolutionNotice(`Conflict resolved using strategy: ${strategy}`);
      setTimeout(() => {
        setResolutionNotice(null);
        if (remaining.length === 0) {
          onClose();
        }
      }, 900);
    } catch (err: any) {
      setErrorNotice(`Resolution error: ${err?.message || 'Unable to complete conflict resolution'}`);
    } finally {
      setIsResolving(false);
    }
  };

  const handleResolveAll = async (strategy: 'KEEP_SERVER' | 'APPLY_LOCAL') => {
    setIsResolving(true);
    setErrorNotice(null);
    try {
      await syncEngine.resolveAllConflicts(strategy);
      setConflicts([]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('teqverse_force_cloud_sync'));
      }
      setResolutionNotice(`All sync conflicts resolved (${strategy}).`);
      setTimeout(() => {
        setResolutionNotice(null);
        onClose();
      }, 800);
    } catch (err: any) {
      setErrorNotice(err?.message || 'Failed to resolve all conflicts');
    } finally {
      setIsResolving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-fadeIn">
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between bg-slate-950">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                Sync Conflict Adjudication Workbench
              </h2>
              <p className="text-xs text-slate-400">
                Review concurrent modifications quarantined by authoritative cloud rules.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {conflicts.length > 0 && (
              <button
                type="button"
                onClick={() => handleResolveAll('APPLY_LOCAL')}
                disabled={isResolving}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isResolving ? 'animate-spin' : ''}`} />
                <span>Resolve All (Apply Local)</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {resolutionNotice && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{resolutionNotice}</span>
            </div>
          )}

          {errorNotice && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorNotice}</span>
            </div>
          )}

          {/* Confirmation Overlay prompt */}
          {confirmStrategy && (
            <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-200 text-xs space-y-3 animate-in fade-in">
              <div className="font-bold text-sm text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span>Confirm Conflict Resolution Strategy</span>
              </div>
              <p>
                Are you sure you want to resolve this conflict by applying{' '}
                <strong className="text-amber-400 font-mono">{confirmStrategy}</strong>? This operation will be securely committed to the authoritative cloud PostgreSQL database.
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => executeResolution(confirmStrategy)}
                  disabled={isResolving}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer transition-colors"
                >
                  {isResolving ? 'Executing...' : 'Yes, Confirm & Apply'}
                </button>
                <button
                  onClick={() => setConfirmStrategy(null)}
                  disabled={isResolving}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {conflicts.length === 0 ? (
            <div className="p-8 text-center text-slate-400 space-y-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <div className="font-bold text-white text-sm">All Records Fully Synchronized</div>
              <p className="text-xs">There are no pending or quarantined sync conflicts in the system.</p>
              <button
                type="button"
                onClick={() => handleResolveAll('KEEP_SERVER')}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Refresh &amp; Clear Status
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {conflicts.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {conflicts.map((c, idx) => {
                    const key = getConflictKey(c) || `conflict-${idx}`;
                    const isSelected = key === getConflictKey(activeConflict);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedConflictId(key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        Conflict #{idx + 1} ({c.entity_type || c.entityType || 'Record'})
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs leading-relaxed">
                <span className="font-bold">Conflict Reason:</span>{' '}
                {activeConflict?.conflict_reason ||
                  activeConflict?.reason ||
                  'Concurrent modification detected during synchronization batch.'}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Local Client Version */}
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                      Workstation Local Edit
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono">Client Outbox</span>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto p-2 rounded bg-slate-900 border border-slate-850 max-h-48">
                    {JSON.stringify(
                      activeConflict?.local_version || activeConflict?.localVersion || activeConflict,
                      null,
                      2
                    )}
                  </pre>
                  <button
                    onClick={() => executeResolution('APPLY_LOCAL')}
                    disabled={isResolving}
                    className="w-full py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-xs transition-colors cursor-pointer"
                  >
                    {isResolving ? 'Applying...' : 'Force Overwrite Cloud With Local'}
                  </button>
                </div>

                {/* Cloud Server Version */}
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="text-xs font-bold text-sky-400 uppercase tracking-wider">
                      Authoritative Cloud Record
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono">Server Central</span>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-300 overflow-x-auto p-2 rounded bg-slate-900 border border-slate-850 max-h-48">
                    {JSON.stringify(
                      activeConflict?.server_version ||
                        activeConflict?.serverVersion || { status: 'Preserved in Cloud Database' },
                      null,
                      2
                    )}
                  </pre>
                  <button
                    onClick={() => executeResolution('KEEP_SERVER')}
                    disabled={isResolving}
                    className="w-full py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition-colors cursor-pointer"
                  >
                    {isResolving ? 'Applying...' : 'Keep Authoritative Cloud Record'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>Idempotent transactional quarantine ensures zero data loss.</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

