import React from 'react';
import { Lock, Sparkles, X, Check, ArrowRight, ShieldAlert, Zap } from 'lucide-react';
import { CanonicalPlan, PlanType } from '../types';
import {
  ANNUAL_PER_STUDENT_PRICING,
  checkFeatureAccess,
  FeatureKey,
  formatInr
} from '../services/licenseService';
import { useTheme } from '../context/ThemeContext';

interface FeatureLockedUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  featureKey?: FeatureKey;
  featureName?: string;
  requiredPlan?: CanonicalPlan;
  currentPlan?: PlanType | CanonicalPlan;
  activeStudentCount?: number;
  onUpgradeClick?: () => void;
}

export const FeatureLockedUpgradeModal: React.FC<FeatureLockedUpgradeModalProps> = ({
  isOpen,
  onClose,
  featureKey,
  featureName,
  requiredPlan = 'PRO',
  currentPlan = 'BASIC',
  activeStudentCount = 15,
  onUpgradeClick
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  if (!isOpen) return null;

  // Retrieve metadata from feature entitlement registry if key provided
  const accessMeta = featureKey ? checkFeatureAccess(featureKey, currentPlan) : null;
  const targetPlan: CanonicalPlan = accessMeta ? accessMeta.requiredPlan : requiredPlan;
  const resolvedFeatureName = featureName || accessMeta?.label || 'Advanced Commercial Feature';
  const targetBadge = accessMeta?.planBadge || (targetPlan === 'ENTERPRISE' ? 'ENT' : targetPlan);
  const lockBadgeText = accessMeta?.lockBadgeText || `🔒 ${targetBadge}`;

  const planPricing = ANNUAL_PER_STUDENT_PRICING[targetPlan];

  // Specific unlocked benefits per plan
  const benefits = accessMeta?.unlockedBenefits || (
    targetPlan === 'PRO'
      ? [
          'Payment History & Ledger Auditing',
          'Fee Statements & Invoicing Breakdown',
          'Advanced Fee & Progress Reports',
          'Bulk Excel Export & Parent SMS/WhatsApp'
        ]
      : targetPlan === 'PREMIUM'
      ? [
          'TEQVERSE AI Personal School Assistant',
          'Advanced Financial & Academic Analytics',
          'Automated Workflows & Scheduled Backups',
          'Universal Document Intelligence & OCR'
        ]
      : [
          'Multi-Campus Central Management',
          'Enterprise REST API & Webhooks',
          'Custom Workflows & Dedicated Deployment',
          'Enterprise SLA Support & Bespoke Branding'
        ]
  );

  const priceCalculation = planPricing.ratePerStudent
    ? `${activeStudentCount} active students × ₹${planPricing.ratePerStudent} = ${formatInr(
        activeStudentCount * planPricing.ratePerStudent
      )}/year`
    : 'Custom institutional quote';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-150">
      <div
        className={`w-full max-w-lg rounded-2xl border shadow-2xl p-6 relative overflow-hidden animate-in zoom-in-95 ${
          isDark
            ? 'bg-[#03152e] border-sky-500/30 text-slate-100 shadow-sky-950/50'
            : 'bg-white border-slate-200 text-slate-900 shadow-slate-900/20'
        }`}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className={`absolute top-4 right-4 p-1.5 rounded-xl cursor-pointer transition-colors ${
            isDark ? 'hover:bg-slate-800 text-slate-400 hover:text-white' : 'hover:bg-slate-100 text-slate-400 hover:text-slate-700'
          }`}
          aria-label="Close dialog"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Top Lock Header */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                FEATURE LOCKED
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-sky-500/20 text-sky-400 border border-sky-500/30">
                {lockBadgeText}
              </span>
            </div>
            <h2 className="text-lg font-bold font-['Outfit'] mt-0.5">
              {resolvedFeatureName}
            </h2>
          </div>
        </div>

        {/* Plan requirement context */}
        <p className="text-xs text-slate-400 mb-4 leading-relaxed">
          This feature is available in the{' '}
          <strong className="text-sky-400">{targetPlan === 'PRO' ? 'Professional (PRO)' : targetPlan} Plan</strong>.
          Your current school plan is operating on{' '}
          <span className="px-1.5 py-0.2 rounded font-bold uppercase bg-slate-800 text-slate-200">
            {currentPlan}
          </span>
          .
        </p>

        {/* Unlock Benefits Card */}
        <div
          className={`p-4 rounded-xl border mb-4 space-y-2.5 ${
            isDark ? 'bg-[#020b18] border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            Upgrade to {targetBadge} to unlock:
          </div>

          <ul className="space-y-1.5">
            {benefits.map((benefit, i) => (
              <li key={i} className="flex items-start gap-2 text-xs">
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>{benefit}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Rate & Real Calculation */}
        <div
          className={`p-3 rounded-xl border mb-5 flex items-center justify-between ${
            isDark ? 'bg-sky-500/10 border-sky-500/20' : 'bg-sky-50 border-sky-100'
          }`}
        >
          <div>
            <div className="text-[11px] text-slate-400">Annual Active-Student Rate</div>
            <div className="text-sm font-black text-sky-400 font-['Outfit']">
              {planPricing.perText}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] text-slate-400">Current Cohort Estimate</div>
            <div className="text-xs font-bold text-emerald-400 font-mono">
              {priceCalculation}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
          <button
            onClick={onClose}
            className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              isDark ? 'hover:bg-slate-800 text-slate-400 hover:text-slate-200' : 'hover:bg-slate-100 text-slate-600'
            }`}
          >
            Cancel
          </button>

          <button
            onClick={() => {
              onClose();
              if (onUpgradeClick) onUpgradeClick();
            }}
            className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white shadow-lg shadow-sky-500/25 cursor-pointer transition-all"
          >
            <span>Upgrade to {targetBadge}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
