import React from 'react';
import { ModuleIcon, ModuleIconColor } from './ModuleIcon';
import { useTheme } from '../../context/ThemeContext';
import { LucideIcon } from 'lucide-react';

interface PageHeaderProps {
  moduleName?: string;
  icon?: LucideIcon;
  iconColor?: ModuleIconColor;
  title: string;
  subtitle?: string;
  badge?: string;
  badgeColor?: string;
  breadcrumbs?: string[];
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  moduleName,
  icon,
  iconColor,
  title,
  subtitle,
  badge,
  badgeColor,
  breadcrumbs,
  actions,
  children,
  className = ''
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <div
      className={`rounded-2xl border p-5 transition-colors shadow-xs ${
        isDark ? 'bg-[#041226] border-slate-800' : 'bg-white border-slate-200'
      } ${className}`}
    >
      {/* Breadcrumbs if provided */}
      {breadcrumbs && breadcrumbs.length > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-2 font-medium">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <span className="text-slate-500">/</span>}
              <span className={idx === breadcrumbs.length - 1 ? (isDark ? 'text-white font-semibold' : 'text-slate-900 font-semibold') : ''}>
                {crumb}
              </span>
            </React.Fragment>
          ))}
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Title Lockup with Colorful Module Icon */}
        <div className="flex items-center gap-3.5">
          <ModuleIcon
            name={moduleName}
            icon={icon}
            color={iconColor}
            size="md"
            shadow={true}
          />

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className={`text-xl font-black font-['Outfit'] tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {title}
              </h1>
              {badge && (
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    badgeColor || (isDark ? 'bg-sky-500/20 text-sky-400 border-sky-500/30' : 'bg-sky-100 text-sky-700 border-sky-200')
                  }`}
                >
                  {badge}
                </span>
              )}
            </div>
            {subtitle && (
              <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {/* Right Action Buttons */}
        {actions && (
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {actions}
          </div>
        )}
      </div>

      {/* Children (e.g., metric strips or filter controls) */}
      {children && <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80">{children}</div>}
    </div>
  );
};
