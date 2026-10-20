import React from 'react';
import { ShieldAlert, Clock, LogOut, CheckCircle2 } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface IdleTimeoutWarningModalProps {
  isOpen: boolean;
  secondsRemaining: number;
  onStaySignedIn: () => void;
  onLogoutNow: () => void;
}

export const IdleTimeoutWarningModal: React.FC<IdleTimeoutWarningModalProps> = ({
  isOpen,
  secondsRemaining,
  onStaySignedIn,
  onLogoutNow
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl p-6 text-center animate-in zoom-in-95 duration-150">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center mx-auto mb-4">
          <ShieldAlert className="w-8 h-8 animate-pulse" />
        </div>

        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1.5 font-['Outfit']">
          Inactivity Security Lock
        </h3>

        <p className="text-xs text-slate-600 dark:text-slate-400 mb-4 leading-relaxed">
          For school administrative security and data privacy, your session will automatically lock after <strong>15 minutes of inactivity</strong>.
        </p>

        {/* Countdown Badge */}
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 font-mono text-sm font-bold mb-6">
          <Clock className="w-4 h-4 text-amber-500" />
          <span>Auto-locking in {secondsRemaining} seconds</span>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={onLogoutNow}
            className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-colors flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Lock Now
          </button>

          <button
            onClick={onStaySignedIn}
            className="flex-1 py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer transition-all shadow-md shadow-sky-500/20 flex items-center justify-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Stay Signed In
          </button>
        </div>
      </div>
    </div>
  );
};
