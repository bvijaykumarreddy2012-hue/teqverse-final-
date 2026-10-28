import React, { useState } from 'react';
import {
  Zap,
  UserPlus,
  CreditCard,
  Receipt,
  FileCheck2,
  CalendarCheck,
  Award,
  FileText,
  Users,
  Calendar,
  Bus,
  BookOpen,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  Printer
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { NavItemKey } from './Sidebar';
import { SchoolStoreData, UserRole } from '../types';
import { hasPermission } from '../services/permissionService';

interface QuickActionsWidgetProps {
  onNavigate: (tab: NavItemKey) => void;
  store?: SchoolStoreData;
  currentRole?: UserRole;
}

interface QuickActionItem {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  tab: NavItemKey;
  category: 'Frequent' | 'Academics' | 'Finance' | 'Operations';
  badge?: string;
  colorClass: {
    bg: string;
    border: string;
    text: string;
    hoverBg: string;
    hoverBorder: string;
  };
  onClick?: () => void;
}

export const QuickActionsWidget: React.FC<QuickActionsWidgetProps> = ({ onNavigate, store, currentRole }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [selectedCategory, setSelectedCategory] = useState<'All' | 'Frequent' | 'Academics' | 'Finance' | 'Operations'>('All');

  const actions: QuickActionItem[] = [
    {
      id: 'reg-student',
      title: 'Register Student',
      description: 'Admit new scholar with photo & KYC',
      icon: UserPlus,
      tab: 'students',
      category: 'Frequent',
      badge: 'Admission',
      colorClass: {
        bg: isDark ? 'bg-sky-500/10' : 'bg-sky-50',
        border: isDark ? 'border-sky-500/30' : 'border-sky-200',
        text: 'text-sky-500',
        hoverBg: isDark ? 'hover:bg-sky-500/20' : 'hover:bg-sky-100',
        hoverBorder: 'hover:border-sky-400'
      },
      onClick: () => {
        onNavigate('students');
        setTimeout(() => window.dispatchEvent(new CustomEvent('open-add-student')), 80);
      }
    },
    {
      id: 'issue-hall-ticket',
      title: 'Issue Hall Ticket',
      description: 'Generate board exam admit card',
      icon: FileCheck2,
      tab: 'hall-tickets',
      category: 'Frequent',
      badge: 'Admit Card',
      colorClass: {
        bg: isDark ? 'bg-purple-500/10' : 'bg-purple-50',
        border: isDark ? 'border-purple-500/30' : 'border-purple-200',
        text: 'text-purple-500',
        hoverBg: isDark ? 'hover:bg-purple-500/20' : 'hover:bg-purple-100',
        hoverBorder: 'hover:border-purple-400'
      }
    },
    {
      id: 'record-fee',
      title: 'Record Fee',
      description: 'Collect tuition & issue receipt',
      icon: CreditCard,
      tab: 'fees',
      category: 'Frequent',
      badge: 'Treasury',
      colorClass: {
        bg: isDark ? 'bg-emerald-500/10' : 'bg-emerald-50',
        border: isDark ? 'border-emerald-500/30' : 'border-emerald-200',
        text: 'text-emerald-500',
        hoverBg: isDark ? 'hover:bg-emerald-500/20' : 'hover:bg-emerald-100',
        hoverBorder: 'hover:border-emerald-400'
      }
    },
    {
      id: 'add-expense',
      title: 'Add Expense',
      description: 'Record voucher & ledger entry',
      icon: Receipt,
      tab: 'accounts',
      category: 'Finance',
      badge: 'Ledger',
      colorClass: {
        bg: isDark ? 'bg-amber-500/10' : 'bg-amber-50',
        border: isDark ? 'border-amber-500/30' : 'border-amber-200',
        text: 'text-amber-500',
        hoverBg: isDark ? 'hover:bg-amber-500/20' : 'hover:bg-amber-100',
        hoverBorder: 'hover:border-amber-400'
      }
    },
    {
      id: 'mark-attendance',
      title: 'Mark Attendance',
      description: 'Daily scholar roll-call registry',
      icon: CalendarCheck,
      tab: 'attendance',
      category: 'Academics',
      badge: 'Daily',
      colorClass: {
        bg: isDark ? 'bg-teal-500/10' : 'bg-teal-50',
        border: isDark ? 'border-teal-500/30' : 'border-teal-200',
        text: 'text-teal-500',
        hoverBg: isDark ? 'hover:bg-teal-500/20' : 'hover:bg-teal-100',
        hoverBorder: 'hover:border-teal-400'
      }
    },
    {
      id: 'enter-marks',
      title: 'Enter Exam Marks',
      description: 'Gradebook & report card sync',
      icon: FileText,
      tab: 'exams',
      category: 'Academics',
      badge: 'Exams',
      colorClass: {
        bg: isDark ? 'bg-indigo-500/10' : 'bg-indigo-50',
        border: isDark ? 'border-indigo-500/30' : 'border-indigo-200',
        text: 'text-indigo-500',
        hoverBg: isDark ? 'hover:bg-indigo-500/20' : 'hover:bg-indigo-100',
        hoverBorder: 'hover:border-indigo-400'
      }
    },
    {
      id: 'generate-id-card',
      title: 'Print Student ID',
      description: 'ISO-standard RFID student badges',
      icon: Award,
      tab: 'id-cards',
      category: 'Operations',
      badge: 'Badges',
      colorClass: {
        bg: isDark ? 'bg-amber-500/10' : 'bg-amber-50',
        border: isDark ? 'border-amber-500/30' : 'border-amber-200',
        text: 'text-amber-500',
        hoverBg: isDark ? 'hover:bg-amber-500/20' : 'hover:bg-amber-100',
        hoverBorder: 'hover:border-amber-400'
      }
    },
    {
      id: 'issue-certificate',
      title: 'Issue Certificate',
      description: 'Generate TC & Bonafide documents',
      icon: Award,
      tab: 'certificates',
      category: 'Operations',
      badge: 'TC / Bonafide',
      colorClass: {
        bg: isDark ? 'bg-rose-500/10' : 'bg-rose-50',
        border: isDark ? 'border-rose-500/30' : 'border-rose-200',
        text: 'text-rose-500',
        hoverBg: isDark ? 'hover:bg-rose-500/20' : 'hover:bg-rose-100',
        hoverBorder: 'hover:border-rose-400'
      }
    },
    {
      id: 'schedule-ptm',
      title: 'Schedule PTM',
      description: 'Parent-Teacher conference & MoM',
      icon: Calendar,
      tab: 'meetings',
      category: 'Academics',
      badge: 'Meeting',
      colorClass: {
        bg: isDark ? 'bg-cyan-500/10' : 'bg-cyan-50',
        border: isDark ? 'border-cyan-500/30' : 'border-cyan-200',
        text: 'text-cyan-500',
        hoverBg: isDark ? 'hover:bg-cyan-500/20' : 'hover:bg-cyan-100',
        hoverBorder: 'hover:border-cyan-400'
      }
    }
  ];

  const filteredActions = actions.filter(
    a => (selectedCategory === 'All' || a.category === selectedCategory) &&
         (!store || !currentRole || hasPermission(store, currentRole, a.tab, 'view'))
  );

  return (
    <div
      className={`border rounded-3xl p-5 transition-all ${
        isDark ? 'bg-[#031124] border-slate-800 shadow-sm' : 'bg-white border-slate-200 shadow-xs'
      }`}
    >
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 font-black">
            <Zap className="w-4 h-4 fill-amber-500" />
          </div>
          <div>
            <h3 className={`text-sm font-extrabold uppercase tracking-wider ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {currentRole && currentRole !== 'Super Admin' && currentRole !== 'School Admin' ? `${currentRole} Quick Actions` : 'Administrator Quick Actions'}
            </h3>
            <p className="text-[11px] text-slate-400">
              One-click direct workflows for frequently executed institutional tasks
            </p>
          </div>
        </div>

        {/* Category Pills Filter */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-950 p-1 rounded-xl text-[10px] font-bold self-start sm:self-auto overflow-x-auto">
          {(['All', 'Frequent', 'Academics', 'Finance', 'Operations'] as const).map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                selectedCategory === cat
                  ? 'bg-white dark:bg-slate-800 text-sky-600 dark:text-sky-400 shadow-xs font-black'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Grid of Action Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {filteredActions.map(action => {
          const Icon = action.icon;
          return (
            <button
              key={action.id}
              onClick={() => {
                if (action.onClick) {
                  action.onClick();
                } else {
                  onNavigate(action.tab);
                }
              }}
              className={`flex items-start gap-3 p-3.5 rounded-2xl border text-left transition-all cursor-pointer group hover:scale-[1.02] ${
                isDark
                  ? 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-900/90'
                  : 'bg-slate-50/70 border-slate-200/80 hover:bg-white hover:shadow-md'
              } ${action.colorClass.hoverBorder}`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-110 border ${action.colorClass.bg} ${action.colorClass.border} ${action.colorClass.text}`}
              >
                <Icon className="w-5 h-5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className={`text-xs font-bold truncate group-hover:text-sky-500 transition-colors ${
                    isDark ? 'text-slate-100' : 'text-slate-900'
                  }`}>
                    {action.title}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-500 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0" />
                </div>

                <p className="text-[10.5px] text-slate-400 line-clamp-1 mt-0.5">
                  {action.description}
                </p>

                {action.badge && (
                  <span className={`inline-block mt-2 text-[9px] font-extrabold px-2 py-0.5 rounded-full border ${action.colorClass.bg} ${action.colorClass.border} ${action.colorClass.text}`}>
                    {action.badge}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
