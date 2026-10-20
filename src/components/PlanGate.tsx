import React from 'react';
import { Lock, Sparkles, Check, ArrowRight, ShieldAlert } from 'lucide-react';
import { CanonicalPlan, PlanType } from '../types';
import { ANNUAL_PER_STUDENT_PRICING, normalizePlan } from '../services/licenseService';

interface PlanGateProps {
  featureName: string;
  requiredPlan: PlanType | CanonicalPlan;
  currentPlan: PlanType | CanonicalPlan;
  onUpgradeClick: () => void;
  children?: React.ReactNode;
}

export const PlanGate: React.FC<PlanGateProps> = ({
  featureName,
  requiredPlan,
  currentPlan,
  onUpgradeClick
}) => {
  const normRequired: CanonicalPlan = normalizePlan(requiredPlan);
  const normCurrent: CanonicalPlan = normalizePlan(currentPlan);
  const pricing = ANNUAL_PER_STUDENT_PRICING[normRequired];

  const planTitle =
    normRequired === 'PRO'
      ? 'PROFESSIONAL FEATURE'
      : normRequired === 'PREMIUM'
      ? 'PREMIUM FEATURE'
      : normRequired === 'ENTERPRISE'
      ? 'ENTERPRISE FEATURE'
      : 'BASIC FEATURE';

  const badgeText = normRequired === 'ENTERPRISE' ? 'ENT' : normRequired;

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center bg-white dark:bg-[#03152e]/80 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl backdrop-blur-sm">
      <div className="relative mb-5">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500 dark:text-amber-400">
          <Lock className="w-8 h-8" />
        </div>
        <div className="absolute -bottom-1.5 -right-1.5 bg-sky-500 text-white rounded-full p-1.5 shadow-md">
          <Sparkles className="w-3.5 h-3.5" />
        </div>
      </div>

      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-black uppercase tracking-wider mb-2">
        <span>🔒 {planTitle}</span>
      </div>

      <h2 className="text-2xl font-black text-slate-900 dark:text-slate-100 font-['Outfit'] mb-2">
        {featureName}
      </h2>

      <div className="flex items-center justify-center gap-4 text-xs text-slate-500 dark:text-slate-400 mb-5">
        <div>
          Available from:{' '}
          <strong className="text-sky-600 dark:text-sky-400 font-bold uppercase">{badgeText}</strong>
        </div>
        <span>•</span>
        <div>
          Current Plan:{' '}
          <strong className="text-slate-800 dark:text-slate-200 font-bold uppercase">{normCurrent}</strong>
        </div>
        <span>•</span>
        <div className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
          {pricing.perText}
        </div>
      </div>

      <div className="bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 rounded-xl p-4 max-w-md w-full mb-6 text-left">
        <div className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-sky-500" /> Included in {pricing.title}:
        </div>
        <ul className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
          <li className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Complete institutional module access with real-time sync</span>
          </li>
          <li className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Pay only for active enrolled students in your school database</span>
          </li>
          <li className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Audit logs, report card exports & administrative permissions</span>
          </li>
        </ul>
      </div>

      <div className="flex items-center justify-center gap-3">
        <button
          onClick={onUpgradeClick}
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold text-xs shadow-lg shadow-sky-500/25 transition-all cursor-pointer"
        >
          <span>Upgrade to {badgeText}</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
