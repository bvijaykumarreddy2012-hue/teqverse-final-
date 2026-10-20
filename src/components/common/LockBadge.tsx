import React from 'react';
import { CanonicalPlan, PlanType } from '../../types';
import { normalizePlan } from '../../services/licenseService';

interface LockBadgeProps {
  requiredPlan: CanonicalPlan | PlanType;
  className?: string;
  size?: 'xs' | 'sm';
}

export const LockBadge: React.FC<LockBadgeProps> = ({
  requiredPlan,
  className = '',
  size = 'xs'
}) => {
  const norm = normalizePlan(requiredPlan);
  const badgeText = norm === 'ENTERPRISE' ? 'ENT' : norm;
  const label = `🔒 ${badgeText}`;

  const sizeClasses =
    size === 'sm'
      ? 'text-[10px] px-2 py-0.5 rounded font-black font-mono'
      : 'text-[9px] px-1.5 py-0.2 rounded font-black font-mono';

  return (
    <span
      className={`inline-flex items-center gap-1 bg-amber-500/15 text-amber-400 border border-amber-500/30 uppercase tracking-wider shrink-0 select-none ${sizeClasses} ${className}`}
      title={`Feature requires ${norm} Plan`}
    >
      {label}
    </span>
  );
};
