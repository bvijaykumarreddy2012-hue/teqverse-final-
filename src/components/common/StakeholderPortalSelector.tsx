import React from 'react';
import { UserRole } from '../../types';
import { useTheme } from '../../context/ThemeContext';
import { NavItemKey } from '../Sidebar';
import {
  ShieldCheck,
  GraduationCap,
  Calculator,
  BookOpen,
  UsersRound,
  User,
  HeartHandshake,
  Check
} from 'lucide-react';

interface StakeholderPortalSelectorProps {
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  onNavigate: (tab: NavItemKey) => void;
  className?: string;
}

interface StakeholderItem {
  role: UserRole;
  title: string;
  subtitle: string;
  icon: React.ElementType;
  color: string;
  targetTab: NavItemKey;
}

const STAKEHOLDERS: StakeholderItem[] = [
  {
    role: 'Super Admin',
    title: 'Admin',
    subtitle: 'Complete Control & Insights',
    icon: ShieldCheck,
    color: 'from-blue-600 to-indigo-700',
    targetTab: 'dashboard'
  },
  {
    role: 'Principal',
    title: 'Principal',
    subtitle: 'Academic Oversight & Reports',
    icon: GraduationCap,
    color: 'from-amber-500 to-orange-600',
    targetTab: 'advanced-reports'
  },
  {
    role: 'Accountant',
    title: 'Cashier / Accountant',
    subtitle: 'Fee Collection & Finance',
    icon: Calculator,
    color: 'from-emerald-500 to-teal-700',
    targetTab: 'fees'
  },
  {
    role: 'Teacher',
    title: 'Teachers',
    subtitle: 'Attendance, Marks & Classes',
    icon: BookOpen,
    color: 'from-purple-500 to-indigo-600',
    targetTab: 'attendance'
  },
  {
    role: 'Staff',
    title: 'Staff',
    subtitle: 'HR, Payroll & Operations',
    icon: UsersRound,
    color: 'from-rose-500 to-pink-600',
    targetTab: 'staff'
  },
  {
    role: 'Student',
    title: 'Students',
    subtitle: 'Academic Details & Progress',
    icon: User,
    color: 'from-cyan-500 to-blue-600',
    targetTab: 'students'
  },
  {
    role: 'Parent',
    title: 'Parents',
    subtitle: "Child's Attendance, Fees & Results",
    icon: HeartHandshake,
    color: 'from-fuchsia-500 to-rose-600',
    targetTab: 'fees'
  }
];

export const StakeholderPortalSelector: React.FC<StakeholderPortalSelectorProps> = ({
  currentRole,
  onRoleChange,
  onNavigate,
  className = ''
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <div className={`space-y-3.5 ${className}`}>
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            <h2 className="text-xs font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 font-['Outfit']">
              FOR EVERY STAKEHOLDER
            </h2>
          </div>
          <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
            Role-Based Workspaces & Portals
          </p>
        </div>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Click any role to preview perspective
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {STAKEHOLDERS.map(item => {
          const Icon = item.icon;
          const isSelected =
            currentRole === item.role ||
            (item.role === 'Super Admin' && currentRole === 'Super Admin') ||
            (item.role === 'Staff' && (currentRole === 'Staff' || currentRole === 'Clerk'));

          return (
            <button
              key={item.title}
              type="button"
              onClick={() => {
                onRoleChange(item.role);
                onNavigate(item.targetTab);
              }}
              className={`p-3 rounded-2xl border text-center flex flex-col items-center transition-all duration-200 cursor-pointer relative ${
                isSelected
                  ? isDark
                    ? 'bg-blue-950/40 border-blue-500 ring-2 ring-blue-500/30'
                    : 'bg-blue-50/70 border-blue-500 ring-2 ring-blue-500/20 shadow-sm'
                  : isDark
                  ? 'bg-[#041226] border-slate-800 hover:border-slate-700 hover:bg-[#071b36]'
                  : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              {isSelected && (
                <div className="absolute top-2 right-2 w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </div>
              )}

              <div
                className={`w-11 h-11 rounded-full bg-gradient-to-tr ${item.color} text-white flex items-center justify-center mb-2 shadow-sm shrink-0`}
              >
                <Icon className="w-5 h-5 stroke-[2.2]" />
              </div>

              <div className="w-full space-y-0.5">
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {item.title}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight">
                  {item.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
