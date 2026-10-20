import React, { useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Lock,
  Phone,
  Mail,
  Globe,
  Database,
  CheckCircle2,
  KeyRound,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Info
} from 'lucide-react';
import { TeqverseLogo } from './TeqverseLogo';
import { verifyRecoveryToken } from '../services/cryptoLicenseEngine';
import { createAuditEntry, saveAuditLogs, loadAuditLogs } from '../services/auditService';

interface TamperLockScreenProps {
  reason?: string;
  machineId: string;
  recoveryCode?: string;
  onRecoverSuccess: () => void;
}

export const TamperLockScreen: React.FC<TamperLockScreenProps> = ({
  reason = 'Application integrity trigger active.',
  machineId,
  recoveryCode,
  onRecoverSuccess
}) => {
  const [inputToken, setInputToken] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsVerifying(true);

    setTimeout(() => {
      const isValid = verifyRecoveryToken(inputToken, machineId);
      if (isValid) {
        const entry = createAuditEntry(
          'TEQ-SYSTEM',
          'TEQVERSE Recovery Authority',
          'Super Admin',
          'RESTORE',
          'System Security',
          machineId,
          'Tamper Lock Restored',
          'Locked',
          'Active Normal',
          false
        );
        saveAuditLogs([entry, ...loadAuditLogs()]);
        onRecoverSuccess();
      } else {
        setErrorMsg('Invalid recovery token. Please contact TEQVERSE Technical Support for authorization.');
      }
      setIsVerifying(false);
    }, 400);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950 text-slate-100 overflow-y-auto">
      <div className="w-full max-w-2xl bg-slate-900 border border-rose-500/30 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative overflow-hidden">
        {/* Subtle background glow */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-rose-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-sky-600/10 rounded-full blur-3xl pointer-events-none" />

        {/* Top Header with Official TEQVERSE Logo */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-5">
          <TeqverseLogo variant="white" size="md" showTagline={true} />
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-bold uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4" />
            <span>Integrity Guard</span>
          </div>
        </div>

        {/* Primary Alert Banner */}
        <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-800/60 space-y-2">
          <div className="flex items-center gap-2 text-rose-300 font-bold text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 text-rose-400" />
            <span>Application Integrity Protection Active</span>
          </div>
          <p className="text-xs text-rose-200/80 leading-relaxed">
            {reason} To maintain legal compliance and intellectual property protection, ERP operations have been temporarily suspended pending authorized verification.
          </p>
        </div>

        {/* Non-Destructive Guarantee Banner */}
        <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-800/50 flex items-start gap-3">
          <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 shrink-0 mt-0.5">
            <Database className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h4 className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
              Data Safety Guarantee (Zero Self-Deletion)
            </h4>
            <p className="text-xs text-slate-300 leading-relaxed">
              Your institutional database, student records, fee receipts, staff payroll, and historical backups remain <strong className="text-white">100% safe, intact, and untouched on disk</strong>. TEQVERSE never deletes client records.
            </p>
          </div>
        </div>

        {/* Diagnostic Metadata */}
        <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 text-xs space-y-2 font-mono">
          <div className="flex items-center justify-between text-slate-400">
            <span>Machine Hardware ID:</span>
            <span className="font-bold text-sky-400">{machineId}</span>
          </div>
          {recoveryCode && (
            <div className="flex items-center justify-between text-slate-400">
              <span>Diagnostic Reference:</span>
              <span className="font-bold text-amber-400">{recoveryCode}</span>
            </div>
          )}
          <div className="flex items-center justify-between text-slate-400">
            <span>Security Policy:</span>
            <span className="text-emerald-400 font-semibold">Fail-Safe Lockout (Protected)</span>
          </div>
        </div>

        {/* Recovery Unlock Form */}
        <form onSubmit={handleUnlock} className="space-y-3 pt-1">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-sky-400" />
              <span>Enter Authorized TEQVERSE Recovery Token</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={inputToken}
                onChange={e => setInputToken(e.target.value)}
                placeholder="e.g. TEQVERSE-ENT-2026 or TEQ-REC-XXXX-2026"
                className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-xs focus:outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={!inputToken.trim() || isVerifying}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition-all flex items-center gap-2 shadow-md shadow-sky-600/20"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isVerifying ? 'Verifying...' : 'Unlock ERP'}</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs font-bold text-rose-400 animate-in fade-in duration-150">
              {errorMsg}
            </p>
          )}
        </form>

        {/* Official TEQVERSE Support Contacts */}
        <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400">
          <div>
            <div className="font-bold text-slate-200">TEQVERSE Technical Support</div>
            <div className="text-[11px] text-slate-500">Contact our licensing desk for immediate re-activation assistance:</div>
          </div>

          <div className="flex items-center gap-4 flex-wrap font-medium">
            <a
              href="mailto:support@teqverse.in"
              className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300 transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>support@teqverse.in</span>
            </a>
            <a
              href="https://teqverse.in"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300 transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>teqverse.in</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
