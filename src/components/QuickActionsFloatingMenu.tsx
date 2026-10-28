import React, { useState, useEffect, useRef } from 'react';
import {
  Zap,
  X,
  CalendarCheck,
  CreditCard,
  Receipt,
  UserPlus,
  FileCheck2,
  BookOpen,
  DollarSign,
  Plus,
  ArrowUpRight,
  Sparkles,
  ShieldCheck,
  ChevronUp,
  ChevronDown,
  Search,
  MessageSquare,
  Award,
  Bus,
  FileText,
  Users,
  Wallet,
  Clock,
  IdCard,
  Building2,
  HeartHandshake
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { UserRole, SchoolStoreData } from '../types';
import { NavItemKey } from './Sidebar';
import { hasPermission } from '../services/permissionService';

interface QuickActionsFloatingMenuProps {
  currentRole: UserRole;
  store?: SchoolStoreData;
  onNavigate: (tab: NavItemKey) => void;
  onOpenTeqverseAi?: () => void;
}

interface FloatingActionItem {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  tab: NavItemKey;
  roles?: string[]; // If undefined, available to all or Super Admin
  category: 'Daily Operations' | 'Finance & Fees' | 'Academics & Exams' | 'Administrative';
  badge?: string;
  color: {
    bg: string;
    text: string;
    border: string;
    hoverBg: string;
    glow: string;
  };
  onClick?: () => void;
}

export const QuickActionsFloatingMenu: React.FC<QuickActionsFloatingMenuProps> = ({
  currentRole,
  store,
  onNavigate,
  onOpenTeqverseAi
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Comprehensive master catalog of quick actions
  const allActions: FloatingActionItem[] = [
    // TEQVERSE AI Assistant
    {
      id: 'teqverse-ai-assistant',
      title: 'TEQVERSE AI Assistant',
      description: 'Ask questions from school database & generate reports',
      icon: Sparkles,
      tab: 'dashboard',
      category: 'Daily Operations',
      badge: 'Smart AI',
      onClick: () => {
        if (onOpenTeqverseAi) onOpenTeqverseAi();
      },
      color: {
        bg: isDark ? 'bg-indigo-500/10' : 'bg-indigo-50',
        text: 'text-indigo-400',
        border: isDark ? 'border-indigo-500/30' : 'border-indigo-200',
        hoverBg: isDark ? 'hover:bg-indigo-500/20' : 'hover:bg-indigo-100',
        glow: 'shadow-indigo-500/20'
      }
    },
    // Universal OCR & Document Intelligence
    {
      id: 'ocr-doc-intelligence',
      title: 'Universal OCR & Doc AI',
      description: 'Scan student documents, marksheets & auto-fill forms',
      icon: FileText,
      tab: 'ai-document-intelligence',
      category: 'Administrative',
      badge: 'OCR',
      color: {
        bg: isDark ? 'bg-purple-500/10' : 'bg-purple-50',
        text: 'text-purple-400',
        border: isDark ? 'border-purple-500/30' : 'border-purple-200',
        hoverBg: isDark ? 'hover:bg-purple-500/20' : 'hover:bg-purple-100',
        glow: 'shadow-purple-500/20'
      }
    },
    // Daily Operations
    {
      id: 'mark-attendance',
      title: "Mark Today's Attendance",
      description: 'Record student attendance and daily register',
      icon: CalendarCheck,
      tab: 'attendance',
      category: 'Daily Operations',
      badge: 'Daily',
      roles: ['Super Admin', 'Principal', 'Admin', 'Teacher', 'Class Teacher', 'Staff'],
      color: {
        bg: isDark ? 'bg-sky-500/10' : 'bg-sky-50',
        text: 'text-sky-500',
        border: isDark ? 'border-sky-500/30' : 'border-sky-200',
        hoverBg: isDark ? 'hover:bg-sky-500/20' : 'hover:bg-sky-100',
        glow: 'shadow-sky-500/20'
      }
    },
    {
      id: 'issue-fee-receipt',
      title: 'Issue Fee Receipt',
      description: 'Collect tuition or bus fee and generate print receipt',
      icon: CreditCard,
      tab: 'fees',
      category: 'Finance & Fees',
      badge: 'Treasury',
      roles: ['Super Admin', 'Principal', 'Admin', 'Accountant', 'Cashier', 'Finance Officer', 'Receptionist'],
      color: {
        bg: isDark ? 'bg-emerald-500/10' : 'bg-emerald-50',
        text: 'text-emerald-500',
        border: isDark ? 'border-emerald-500/30' : 'border-emerald-200',
        hoverBg: isDark ? 'hover:bg-emerald-500/20' : 'hover:bg-emerald-100',
        glow: 'shadow-emerald-500/20'
      }
    },
    {
      id: 'add-expense',
      title: 'Add Expense / Voucher',
      description: 'Record operational expense, utility bill or vendor payment',
      icon: Receipt,
      tab: 'accounts',
      category: 'Finance & Fees',
      badge: 'Accounts',
      roles: ['Super Admin', 'Principal', 'Admin', 'Accountant', 'Finance Officer'],
      color: {
        bg: isDark ? 'bg-amber-500/10' : 'bg-amber-50',
        text: 'text-amber-500',
        border: isDark ? 'border-amber-500/30' : 'border-amber-200',
        hoverBg: isDark ? 'hover:bg-amber-500/20' : 'hover:bg-amber-100',
        glow: 'shadow-amber-500/20'
      }
    },
    {
      id: 'register-student',
      title: 'Register Student',
      description: 'Enroll a new scholar with biographical KYC',
      icon: UserPlus,
      tab: 'students',
      category: 'Administrative',
      badge: 'Admission',
      roles: ['Super Admin', 'Principal', 'Admin', 'Admission Officer', 'Receptionist'],
      color: {
        bg: isDark ? 'bg-indigo-500/10' : 'bg-indigo-50',
        text: 'text-indigo-500',
        border: isDark ? 'border-indigo-500/30' : 'border-indigo-200',
        hoverBg: isDark ? 'hover:bg-indigo-500/20' : 'hover:bg-indigo-100',
        glow: 'shadow-indigo-500/20'
      }
    },
    {
      id: 'enter-exam-marks',
      title: 'Enter Exam Marks',
      description: 'Input scores with instant CBSE grade & percentage calculation',
      icon: Award,
      tab: 'exams',
      category: 'Academics & Exams',
      badge: 'Grades',
      roles: ['Super Admin', 'Principal', 'Admin', 'Teacher', 'Class Teacher', 'Exam Controller'],
      color: {
        bg: isDark ? 'bg-purple-500/10' : 'bg-purple-50',
        text: 'text-purple-500',
        border: isDark ? 'border-purple-500/30' : 'border-purple-200',
        hoverBg: isDark ? 'hover:bg-purple-500/20' : 'hover:bg-purple-100',
        glow: 'shadow-purple-500/20'
      }
    },
    {
      id: 'issue-hall-ticket',
      title: 'Issue Hall Ticket',
      description: 'Print Board exam admit cards with barcodes & rules',
      icon: FileCheck2,
      tab: 'hall-tickets',
      category: 'Academics & Exams',
      badge: 'Admit Card',
      roles: ['Super Admin', 'Principal', 'Admin', 'Exam Controller', 'Teacher', 'Receptionist'],
      color: {
        bg: isDark ? 'bg-rose-500/10' : 'bg-rose-50',
        text: 'text-rose-500',
        border: isDark ? 'border-rose-500/30' : 'border-rose-200',
        hoverBg: isDark ? 'hover:bg-rose-500/20' : 'hover:bg-rose-100',
        glow: 'shadow-rose-500/20'
      }
    },
    {
      id: 'bulk-promote',
      title: 'Bulk Promote Students',
      description: 'Transition whole class to next standard using exam results',
      icon: Sparkles,
      tab: 'exams',
      category: 'Academics & Exams',
      badge: 'Progression',
      roles: ['Super Admin', 'Principal', 'Admin', 'Exam Controller'],
      color: {
        bg: isDark ? 'bg-teal-500/10' : 'bg-teal-50',
        text: 'text-teal-500',
        border: isDark ? 'border-teal-500/30' : 'border-teal-200',
        hoverBg: isDark ? 'hover:bg-teal-500/20' : 'hover:bg-teal-100',
        glow: 'shadow-teal-500/20'
      }
    },
    {
      id: 'issue-id-card',
      title: 'Print Scholar ID Card',
      description: 'Generate barcode-enabled PVC format student identity badge',
      icon: IdCard,
      tab: 'id-cards',
      category: 'Administrative',
      badge: 'ID Card',
      roles: ['Super Admin', 'Principal', 'Admin', 'Receptionist', 'Staff'],
      color: {
        bg: isDark ? 'bg-cyan-500/10' : 'bg-cyan-50',
        text: 'text-cyan-500',
        border: isDark ? 'border-cyan-500/30' : 'border-cyan-200',
        hoverBg: isDark ? 'hover:bg-cyan-500/20' : 'hover:bg-cyan-100',
        glow: 'shadow-cyan-500/20'
      }
    },
    {
      id: 'send-parent-sms',
      title: 'Notify Parents (SMS/Email)',
      description: 'Broadcast urgent announcements, fee alerts or bus updates',
      icon: MessageSquare,
      tab: 'students',
      category: 'Daily Operations',
      badge: 'Broadcast',
      roles: ['Super Admin', 'Principal', 'Admin', 'Teacher', 'Class Teacher'],
      color: {
        bg: isDark ? 'bg-orange-500/10' : 'bg-orange-50',
        text: 'text-orange-500',
        border: isDark ? 'border-orange-500/30' : 'border-orange-200',
        hoverBg: isDark ? 'hover:bg-orange-500/20' : 'hover:bg-orange-100',
        glow: 'shadow-orange-500/20'
      }
    },
    {
      id: 'issue-certificate',
      title: 'Generate Transfer / Bonafide Certificate',
      description: 'Issue official student leaving certificate with serial number',
      icon: FileText,
      tab: 'certificates',
      category: 'Administrative',
      badge: 'Attestation',
      roles: ['Super Admin', 'Principal', 'Admin', 'Receptionist'],
      color: {
        bg: isDark ? 'bg-yellow-500/10' : 'bg-yellow-50',
        text: 'text-yellow-600',
        border: isDark ? 'border-yellow-500/30' : 'border-yellow-200',
        hoverBg: isDark ? 'hover:bg-yellow-500/20' : 'hover:bg-yellow-100',
        glow: 'shadow-yellow-500/20'
      }
    },
    {
      id: 'fleet-tracker',
      title: 'Transport Fleet & GPS Track',
      description: 'Review live school bus routes, drivers, and fuel logs',
      icon: Bus,
      tab: 'transport',
      category: 'Daily Operations',
      badge: 'Transport',
      roles: ['Super Admin', 'Principal', 'Admin', 'Transport Manager', 'Staff'],
      color: {
        bg: isDark ? 'bg-blue-500/10' : 'bg-blue-50',
        text: 'text-blue-500',
        border: isDark ? 'border-blue-500/30' : 'border-blue-200',
        hoverBg: isDark ? 'hover:bg-blue-500/20' : 'hover:bg-blue-100',
        glow: 'shadow-blue-500/20'
      }
    },
    {
      id: 'payroll-payslip',
      title: 'Process Staff Payroll',
      description: 'Generate monthly teacher payslips with deductions & EPF',
      icon: Wallet,
      tab: 'payroll',
      category: 'Finance & Fees',
      badge: 'HR & Pay',
      roles: ['Super Admin', 'Principal', 'Admin', 'Accountant', 'HR Manager'],
      color: {
        bg: isDark ? 'bg-emerald-500/10' : 'bg-emerald-50',
        text: 'text-emerald-500',
        border: isDark ? 'border-emerald-500/30' : 'border-emerald-200',
        hoverBg: isDark ? 'hover:bg-emerald-500/20' : 'hover:bg-emerald-100',
        glow: 'shadow-emerald-500/20'
      }
    }
  ];

  // Filter actions based on active logged-in role & module permission
  const roleFilteredActions = allActions.filter(act => {
    if (store && currentRole && !hasPermission(store, currentRole, act.tab, 'view')) return false;
    if (currentRole === 'Super Admin' || currentRole === 'School Admin' || currentRole === 'Principal') return true;
    if (!act.roles) return true;
    return act.roles.some(r => r.toLowerCase() === currentRole.toLowerCase());
  });

  // Filter actions by user search query
  const displayActions = roleFilteredActions.filter(act => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      act.title.toLowerCase().includes(q) ||
      act.description.toLowerCase().includes(q) ||
      act.category.toLowerCase().includes(q) ||
      (act.badge && act.badge.toLowerCase().includes(q))
    );
  });

  const handleActionClick = (action: FloatingActionItem) => {
    if (action.onClick) {
      action.onClick();
    } else {
      onNavigate(action.tab);
    }
    setIsOpen(false);
  };

  return (
    <div ref={menuRef} className="fixed bottom-6 right-6 z-40 select-none font-sans">
      
      {/* POPUP FLOATING MENU CARD */}
      {isOpen && (
        <div
          className={`absolute bottom-16 right-0 w-[340px] sm:w-[380px] max-h-[82vh] rounded-3xl border shadow-2xl overflow-hidden flex flex-col transition-all duration-200 animate-in fade-in zoom-in-95 slide-in-from-bottom-4 ${
            isDark
              ? 'bg-[#031124]/95 border-slate-700/80 backdrop-blur-md shadow-sky-950/50'
              : 'bg-white/95 border-slate-200 backdrop-blur-md shadow-slate-900/15'
          }`}
        >
          {/* Header */}
          <div
            className={`p-4 border-b flex items-center justify-between ${
              isDark
                ? 'bg-gradient-to-r from-sky-950/70 via-indigo-950/50 to-slate-900/80 border-slate-800'
                : 'bg-gradient-to-r from-sky-50 via-indigo-50/40 to-white border-slate-100'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-sky-500/30">
                <Zap className="w-4 h-4 fill-white" />
              </div>
              <div>
                <h3 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Quick Actions Hub
                </h3>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                    isDark ? 'bg-sky-500/20 text-sky-300' : 'bg-sky-100 text-sky-700'
                  }`}>
                    {currentRole}
                  </span>
                  <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    • {roleFilteredActions.length} shortcuts
                  </span>
                </div>
              </div>
            </div>

            <button
              onClick={() => setIsOpen(false)}
              className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
              }`}
              title="Close Quick Actions Menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Quick Search Input */}
          <div className={`p-2.5 border-b ${isDark ? 'border-slate-800/80 bg-slate-950/40' : 'border-slate-100 bg-slate-50/60'}`}>
            <div className="relative">
              <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${isDark ? 'text-slate-500' : 'text-slate-400'}`} />
              <input
                type="text"
                placeholder="Search action by name, task or department..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className={`w-full pl-8.5 pr-3 py-1.5 rounded-xl text-xs outline-none transition-all ${
                  isDark
                    ? 'bg-slate-900/90 border border-slate-800 text-white placeholder-slate-500 focus:border-sky-500 focus:ring-1 focus:ring-sky-500'
                    : 'bg-white border border-slate-200 text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:ring-1 focus:ring-sky-500'
                }`}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-[10px]"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Action List Items */}
          <div className="p-2 space-y-1.5 overflow-y-auto max-h-[50vh] custom-scrollbar">
            {displayActions.length === 0 ? (
              <div className="py-8 text-center px-4">
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  No quick actions found matching "{searchQuery}".
                </p>
              </div>
            ) : (
              displayActions.map(action => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.id}
                    onClick={() => handleActionClick(action)}
                    className={`w-full text-left p-2.5 rounded-2xl border transition-all duration-150 flex items-center justify-between group cursor-pointer ${
                      action.color.bg
                    } ${action.color.border} ${action.color.hoverBg} hover:scale-[1.01] hover:shadow-xs`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                          isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200 shadow-2xs'
                        } ${action.color.text}`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="truncate">
                        <div className="flex items-center gap-1.5 truncate">
                          <span className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {action.title}
                          </span>
                          {action.badge && (
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.2 rounded-md shrink-0 ${
                                isDark ? 'bg-slate-800/90 text-slate-300' : 'bg-slate-200/80 text-slate-700'
                              }`}
                            >
                              {action.badge}
                            </span>
                          )}
                        </div>
                        <p className={`text-[10px] truncate mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {action.description}
                        </p>
                      </div>
                    </div>

                    <ArrowUpRight
                      className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                        action.color.text
                      } opacity-70 group-hover:opacity-100`}
                    />
                  </button>
                );
              })
            )}
          </div>

          {/* Micro Footer */}
          <div
            className={`px-3.5 py-2 border-t text-[10px] flex items-center justify-between ${
              isDark ? 'bg-slate-950/60 border-slate-800/80 text-slate-400' : 'bg-slate-50 border-slate-100 text-slate-500'
            }`}
          >
            <span>One-click direct module routing</span>
            <span className="font-mono text-[9px]">Press ESC to close</span>
          </div>
        </div>
      )}

      {/* FLOATING ACTION TRIGGER BUTTON (TOGGLE HIDE & SHOW) */}
      <button
        onClick={() => setIsOpen(prev => !prev)}
        className={`group flex items-center gap-2.5 px-4 py-3 rounded-full font-bold text-xs shadow-xl cursor-pointer transition-all duration-200 select-none ${
          isOpen
            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 scale-105 ring-4 ring-sky-500/30'
            : 'bg-gradient-to-r from-sky-600 via-indigo-600 to-purple-600 text-white hover:shadow-sky-500/30 hover:scale-105 active:scale-95'
        }`}
        title={isOpen ? 'Hide Quick Actions Menu' : 'Show Quick Actions Menu'}
        aria-expanded={isOpen}
      >
        <div className="relative">
          <Zap
            className={`w-4 h-4 transition-transform duration-200 ${
              isOpen ? 'rotate-90 fill-current' : 'fill-current animate-bounce'
            }`}
          />
          {!isOpen && (
            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          )}
        </div>

        <span className="font-extrabold tracking-wide">
          {isOpen ? 'Close Actions' : 'Quick Actions'}
        </span>

        <span className="px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-white/20 text-white">
          {roleFilteredActions.length}
        </span>
      </button>
    </div>
  );
};
