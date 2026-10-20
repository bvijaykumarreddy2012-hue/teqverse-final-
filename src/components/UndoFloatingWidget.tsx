import React, { useState } from 'react';
import { RotateCcw, X, Check, ShieldAlert, History } from 'lucide-react';
import { SchoolStoreData } from '../types';
import { getReversibleActions, undoAction } from '../services/auditService';

interface UndoFloatingWidgetProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const UndoFloatingWidget: React.FC<UndoFloatingWidgetProps> = ({
  store,
  onUpdateStore
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const reversibleList = getReversibleActions(store);

  if (reversibleList.length === 0) {
    return null;
  }

  const handleUndo = (actionId: string, recordName: string, moduleName: string) => {
    const ok = undoAction(actionId, store, onUpdateStore);
    if (ok) {
      setSuccessToast(`Successfully restored ${recordName} in ${moduleName}`);
      setTimeout(() => setSuccessToast(null), 3500);
    }
  };

  const latestAction = reversibleList[0];

  return (
    <div className="fixed bottom-20 left-6 z-40 select-none print:hidden flex flex-col items-start gap-2">
      {successToast && (
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold shadow-xl animate-in slide-in-from-bottom-2">
          <Check className="w-4 h-4" />
          <span>{successToast}</span>
        </div>
      )}

      {isOpen ? (
        <div className="w-80 sm:w-96 rounded-2xl bg-slate-900 text-white border border-slate-700 shadow-2xl p-4 space-y-3 animate-in zoom-in-95">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-sky-400" />
              <span className="text-xs font-bold uppercase tracking-wider">
                Reversible Actions ({reversibleList.length})
              </span>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {reversibleList.map(action => (
              <div
                key={action.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 hover:border-slate-700 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate text-slate-200">
                    Deleted {action.recordName}
                  </div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                    <span className="uppercase text-sky-400 font-semibold">{action.module}</span>
                    <span>•</span>
                    <span>{new Date(action.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                </div>

                <button
                  onClick={() => handleUndo(action.id, action.recordName, action.module)}
                  className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer shrink-0 transition-colors shadow-sm"
                  title="Undo and restore record"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Undo</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <button
          onClick={() => setIsOpen(true)}
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-900/95 hover:bg-slate-800 text-slate-200 border border-slate-700 shadow-xl hover:shadow-2xl transition-all cursor-pointer text-xs font-semibold backdrop-blur-md"
          title={`Undo recent changes (${reversibleList.length} reversible)`}
        >
          <div className="relative">
            <RotateCcw className="w-4 h-4 text-sky-400" />
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
          </div>
          <span className="font-bold">Undo:</span>
          <span className="text-slate-400 truncate max-w-[120px]">{latestAction.recordName}</span>
          <span className="px-1.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 font-mono text-[10px]">
            {reversibleList.length}
          </span>
        </button>
      )}
    </div>
  );
};
