import React from 'react';
import { Printer } from 'lucide-react';

interface PrintReportButtonProps {
  onClick?: () => void;
  label?: string;
  tooltip?: string;
  variant?: 'primary' | 'secondary' | 'dark' | 'outline';
  size?: 'sm' | 'md';
  className?: string;
}

export const PrintReportButton: React.FC<PrintReportButtonProps> = ({
  onClick,
  label = 'Print Report',
  tooltip = 'Print formatted institutional report (browser print dialog)',
  variant = 'secondary',
  size = 'md',
  className = ''
}) => {
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (onClick) {
      onClick();
    } else {
      window.print();
    }
  };

  const baseStyles = 'inline-flex items-center gap-1.5 font-bold rounded-xl transition-all cursor-pointer shadow-xs';
  const sizeStyles = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs';

  let variantStyles = 'bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700';

  if (variant === 'primary') {
    variantStyles = 'bg-sky-600 hover:bg-sky-500 text-white shadow-md shadow-sky-600/20 border border-sky-500';
  } else if (variant === 'dark') {
    variantStyles = 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 border border-slate-800 dark:border-slate-200';
  } else if (variant === 'outline') {
    variantStyles = 'bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700';
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`${baseStyles} ${sizeStyles} ${variantStyles} ${className} no-print`}
      title={tooltip}
    >
      <Printer className="w-4 h-4 text-sky-500 shrink-0" />
      <span>{label}</span>
    </button>
  );
};
