import React, { useState, useEffect, useMemo } from 'react';
import {
  Keyboard,
  X,
  Search,
  LayoutGrid,
  Users,
  UserCheck,
  BookOpen,
  Bus,
  Building,
  FileText,
  Wrench,
  CreditCard,
  CalendarCheck,
  Award,
  IdCard,
  FileBadge,
  Sparkles,
  Library,
  Package,
  BarChart3,
  Video,
  ShieldCheck,
  Palette,
  Database,
  Cpu,
  Zap,
  Printer,
  Plus,
  Moon,
  Sun,
  ArrowRight,
  Command,
  Info
} from 'lucide-react';
import { NavItemKey } from './Sidebar';

export interface ShortcutItem {
  id: string;
  category: 'Core Modules' | 'Finance & HR' | 'Logistics & Campus' | 'AI & Governance' | 'Tools & Actions';
  keys: string[];
  label: string;
  description: string;
  targetTab?: NavItemKey;
  action?: () => void;
  actionType?: 'navigate' | 'modal' | 'system';
}

interface AltShortcutsOverlayModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: NavItemKey) => void;
  onOpenSearch?: () => void;
  onOpenAddStudent?: () => void;
  onOpenOcrModal?: () => void;
  onOpenAiAssistant?: () => void;
  onToggleTheme?: () => void;
  isDark?: boolean;
}

export const AltShortcutsOverlayModal: React.FC<AltShortcutsOverlayModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenSearch,
  onOpenAddStudent,
  onOpenOcrModal,
  onOpenAiAssistant,
  onToggleTheme,
  isDark = false
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  // Listen to Escape or Alt key press/release to dismiss
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        // Optional: toggle/close on Alt release
      }
    };

    window.addEventListener('keyup', handleKeyUp);
    return () => window.removeEventListener('keyup', handleKeyUp);
  }, [isOpen]);

  // Comprehensive master registry of shortcuts for ALL ERP modules & actions
  const shortcuts: ShortcutItem[] = useMemo(() => [
    // --- CORE MODULES ---
    {
      id: 'sc-dash',
      category: 'Core Modules',
      keys: ['Ctrl', 'D'],
      label: 'Executive Dashboard',
      description: 'Jump to main school executive metrics & KPIs',
      targetTab: 'dashboard',
      actionType: 'navigate'
    },
    {
      id: 'sc-stu',
      category: 'Core Modules',
      keys: ['Ctrl', 'S'],
      label: 'Students Directory',
      description: 'Open scholar roster & admission records',
      targetTab: 'students',
      actionType: 'navigate'
    },
    {
      id: 'sc-stf',
      category: 'Core Modules',
      keys: ['Ctrl', 'H'],
      label: 'Staff & HR Directory',
      description: 'Open faculty, staff profiles & designations',
      targetTab: 'staff',
      actionType: 'navigate'
    },
    {
      id: 'sc-cls',
      category: 'Core Modules',
      keys: ['Ctrl', 'C'],
      label: 'Classes & Sections',
      description: 'Open grade matrix & section allocations',
      targetTab: 'classes',
      actionType: 'navigate'
    },
    {
      id: 'sc-adm',
      category: 'Core Modules',
      keys: ['Ctrl', 'A'],
      label: 'Academics & Admissions',
      description: 'Open admissions enquiries & enrolment lifecycle',
      targetTab: 'admissions',
      actionType: 'navigate'
    },
    {
      id: 'sc-att',
      category: 'Core Modules',
      keys: ['Ctrl', 'Shift', 'A'],
      label: 'Student Attendance',
      description: 'Open daily roll-call attendance register',
      targetTab: 'attendance',
      actionType: 'navigate'
    },
    {
      id: 'sc-exm',
      category: 'Core Modules',
      keys: ['Ctrl', 'E'],
      label: 'Examinations & Marks',
      description: 'Open exam controller & marks entry',
      targetTab: 'exams',
      actionType: 'navigate'
    },
    {
      id: 'sc-hlt',
      category: 'Core Modules',
      keys: ['Ctrl', 'Shift', 'E'],
      label: 'Hall Tickets Generator',
      description: 'Generate board exam admit cards & hall tickets',
      targetTab: 'hall-tickets',
      actionType: 'navigate'
    },
    {
      id: 'sc-idc',
      category: 'Core Modules',
      keys: ['Ctrl', 'Shift', 'I'],
      label: 'Smart ID Cards Generator',
      description: 'Generate RFID student & staff identity cards',
      targetTab: 'id-cards',
      actionType: 'navigate'
    },
    {
      id: 'sc-crt',
      category: 'Core Modules',
      keys: ['Ctrl', 'Shift', 'O'],
      label: 'Official Certificates & TC',
      description: 'Issue Transfer Certificates & Bonafide documents',
      targetTab: 'certificates',
      actionType: 'navigate'
    },
    {
      id: 'sc-ttb',
      category: 'Core Modules',
      keys: ['Ctrl', 'Shift', 'P'],
      label: 'Class Timetable',
      description: 'View period routines & bell timing schedules',
      targetTab: 'timetable',
      actionType: 'navigate'
    },

    // --- FINANCE & HR ---
    {
      id: 'sc-fee',
      category: 'Finance & HR',
      keys: ['Ctrl', 'F'],
      label: 'Student Fees Treasury',
      description: 'Open fee collection & ledger balance counter',
      targetTab: 'fees',
      actionType: 'navigate'
    },
    {
      id: 'sc-fee-str',
      category: 'Finance & HR',
      keys: ['Ctrl', 'Shift', 'F'],
      label: 'Fee Structure & Billing',
      description: 'Manage fee heads, concessions & tax invoices',
      targetTab: 'fees',
      actionType: 'navigate'
    },
    {
      id: 'sc-acc',
      category: 'Finance & HR',
      keys: ['Ctrl', 'B'],
      label: 'Accounts & Daybook',
      description: 'Open financial vouchers, cashbook & daybook',
      targetTab: 'accounts',
      actionType: 'navigate'
    },
    {
      id: 'sc-pay',
      category: 'Finance & HR',
      keys: ['Ctrl', 'Shift', 'H'],
      label: 'Staff Payroll & Salary',
      description: 'Calculate salary structures & generate payslips',
      targetTab: 'payroll',
      actionType: 'navigate'
    },

    // --- LOGISTICS & CAMPUS ---
    {
      id: 'sc-trn',
      category: 'Logistics & Campus',
      keys: ['Ctrl', 'T'],
      label: 'Transport & GPS Fleet',
      description: 'Track bus vehicles, stops & driver details',
      targetTab: 'transport',
      actionType: 'navigate'
    },
    {
      id: 'sc-hst',
      category: 'Logistics & Campus',
      keys: ['Ctrl', 'L'],
      label: 'Hostel & Boarding',
      description: 'Manage hostel blocks, rooms & mess allotments',
      targetTab: 'hostel',
      actionType: 'navigate'
    },
    {
      id: 'sc-lib',
      category: 'Logistics & Campus',
      keys: ['Ctrl', 'G'],
      label: 'Central Library Catalog',
      description: 'Book catalog, circulation & borrow records',
      targetTab: 'library',
      actionType: 'navigate'
    },
    {
      id: 'sc-inv',
      category: 'Logistics & Campus',
      keys: ['Ctrl', 'M'],
      label: 'Maintenance & Inventory',
      description: 'Manage campus equipment, stock & lab assets',
      targetTab: 'inventory',
      actionType: 'navigate'
    },
    {
      id: 'sc-mtg',
      category: 'Logistics & Campus',
      keys: ['Ctrl', 'Shift', 'M'],
      label: 'Meetings & PTM Minutes',
      description: 'Schedule Parent-Teacher meetings & agenda',
      targetTab: 'meetings',
      actionType: 'navigate'
    },
    {
      id: 'sc-evt',
      category: 'Logistics & Campus',
      keys: ['Ctrl', 'Shift', 'V'],
      label: 'Events & Notice Circulars',
      description: 'Manage school calendar, invitations & notices',
      targetTab: 'events',
      actionType: 'navigate'
    },

    // --- AI & GOVERNANCE ---
    {
      id: 'sc-doc',
      category: 'AI & Governance',
      keys: ['Ctrl', 'Shift', 'D'],
      label: 'AI Document Intelligence',
      description: 'Open AI document vault, marksheets & verification',
      targetTab: 'ai-intelligence',
      actionType: 'navigate'
    },
    {
      id: 'sc-brd',
      category: 'AI & Governance',
      keys: ['Ctrl', 'Shift', 'S'],
      label: 'School Branding & Logo',
      description: 'Configure school profile, logo & identity',
      targetTab: 'school-branding',
      actionType: 'navigate'
    },
    {
      id: 'sc-rol',
      category: 'AI & Governance',
      keys: ['Ctrl', 'R'],
      label: 'User Roles & RBAC Matrix',
      description: 'Manage 15-role security matrix & permission heatmap',
      targetTab: 'user-roles',
      actionType: 'navigate'
    },
    {
      id: 'sc-bak',
      category: 'AI & Governance',
      keys: ['Ctrl', 'Shift', 'B'],
      label: 'Data Backup & Restore',
      description: 'Export JSON database snapshots & cloud backup',
      targetTab: 'backup-data',
      actionType: 'navigate'
    },
    {
      id: 'sc-prt',
      category: 'AI & Governance',
      keys: ['Ctrl', 'P'],
      label: 'Parent & Student Portal',
      description: 'Self-service parent-student portal dashboard',
      targetTab: 'parent-portal',
      actionType: 'navigate'
    },
    {
      id: 'sc-lic',
      category: 'AI & Governance',
      keys: ['Ctrl', 'Shift', 'L'],
      label: 'Commercial License & Support',
      description: 'View quota limits, machine ID & subscription plan',
      targetTab: 'subscription-license',
      actionType: 'navigate'
    },
    {
      id: 'sc-lan',
      category: 'AI & Governance',
      keys: ['Ctrl', 'Shift', 'X'],
      label: 'LAN & Offline Node Status',
      description: 'View local offline standalone connection status',
      targetTab: 'lan-offline',
      actionType: 'navigate'
    },
    {
      id: 'sc-utl',
      category: 'AI & Governance',
      keys: ['Ctrl', 'Shift', 'U'],
      label: 'Utilities & Diagnostics',
      description: 'Open system diagnostics & data integrity tools',
      targetTab: 'utilities',
      actionType: 'navigate'
    },
    {
      id: 'sc-aud',
      category: 'AI & Governance',
      keys: ['Ctrl', 'Shift', 'Z'],
      label: 'Audit Trail & Logs',
      description: 'Inspect system audit logs & security events',
      targetTab: 'audit-history',
      actionType: 'navigate'
    },

    // --- TOOLS & ACTIONS ---
    {
      id: 'sc-search',
      category: 'Tools & Actions',
      keys: ['Ctrl', 'K'],
      label: 'Universal Search Spotlight',
      description: 'Search students, staff, fees & navigation anywhere',
      action: onOpenSearch,
      actionType: 'modal'
    },
    {
      id: 'sc-add-stu',
      category: 'Tools & Actions',
      keys: ['Ctrl', 'N'],
      label: 'Admit New Student Form',
      description: 'Open new scholar admission registration modal',
      action: onOpenAddStudent,
      actionType: 'modal'
    },
    {
      id: 'sc-ai-ast',
      category: 'Tools & Actions',
      keys: ['Alt', 'I'],
      label: 'TEQVERSE AI Assistant',
      description: 'Open Multilingual AI School Copilot',
      action: onOpenAiAssistant,
      actionType: 'modal'
    },
    {
      id: 'sc-ocr',
      category: 'Tools & Actions',
      keys: ['Alt', 'O'],
      label: 'Universal Document OCR',
      description: 'Scan & extract data from Aadhaar, marksheet & TC',
      action: onOpenOcrModal,
      actionType: 'modal'
    },
    {
      id: 'sc-theme',
      category: 'Tools & Actions',
      keys: ['Ctrl', 'Shift', 'D'],
      label: 'Toggle Dark / Light Theme',
      description: 'Switch visual interface theme mode',
      action: onToggleTheme,
      actionType: 'system'
    },
    {
      id: 'sc-print',
      category: 'Tools & Actions',
      keys: ['Ctrl', 'P'],
      label: 'Print Active Screen',
      description: 'Trigger instant printing for current invoice or report',
      action: () => window.print(),
      actionType: 'system'
    }
  ], [onNavigate, onOpenSearch, onOpenAddStudent, onOpenAiAssistant, onOpenOcrModal, onToggleTheme]);

  // Categories list
  const categories = ['All', 'Core Modules', 'Finance & HR', 'Logistics & Campus', 'AI & Governance', 'Tools & Actions'];

  // Filter shortcuts
  const filteredShortcuts = useMemo(() => {
    return shortcuts.filter(sc => {
      if (selectedCategory !== 'All' && sc.category !== selectedCategory) return false;
      if (!searchTerm) return true;
      const term = searchTerm.toLowerCase();
      return (
        sc.label.toLowerCase().includes(term) ||
        sc.description.toLowerCase().includes(term) ||
        sc.keys.join(' ').toLowerCase().includes(term)
      );
    });
  }, [shortcuts, selectedCategory, searchTerm]);

  if (!isOpen) return null;

  const handleRunShortcut = (item: ShortcutItem) => {
    if (item.targetTab) {
      onNavigate(item.targetTab);
    } else if (item.action) {
      item.action();
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[9990] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150 select-none">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-5xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-sky-50 via-indigo-50/50 to-slate-50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 via-sky-600 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/20">
              <Keyboard className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  Heads-Up Keyboard Shortcuts Overlay
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 uppercase tracking-wider font-mono">
                  ALT Key HUD
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Press <strong>ALT</strong> key anytime to display hotkeys. Click any card or press shortcut keys to run instantly.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="px-6 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          {/* Category Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-all cursor-pointer text-[11px] ${
                  selectedCategory === cat
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-64 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search shortcut keys..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-sky-500 font-sans"
            />
          </div>
        </div>

        {/* Shortcuts Grid Body */}
        <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">
          {filteredShortcuts.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs">
              No shortcuts found for "{searchTerm}". Try searching "dashboard", "fees", or "Ctrl".
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredShortcuts.map(sc => (
                <button
                  key={sc.id}
                  onClick={() => handleRunShortcut(sc)}
                  className="group p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-500/50 hover:shadow-md transition-all text-left flex flex-col justify-between cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase font-mono tracking-wider text-slate-400">
                      {sc.category}
                    </span>

                    {/* Key Combination Badges */}
                    <div className="flex items-center gap-1 font-mono">
                      {sc.keys.map((k, i) => (
                        <React.Fragment key={i}>
                          <kbd className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-extrabold text-[10.5px] shadow-xs group-hover:border-sky-400 group-hover:bg-sky-500/10 transition-colors">
                            {k}
                          </kbd>
                          {i < sc.keys.length - 1 && <span className="text-slate-400 text-[10px]">+</span>}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-black text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors flex items-center justify-between">
                      <span>{sc.label}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-sky-500 group-hover:translate-x-1 transition-all" />
                    </h4>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                      {sc.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 px-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-500">
            <Info className="w-4 h-4 text-sky-500 shrink-0" />
            <span>Shortcuts work globally across all screens when not typing in text input fields.</span>
          </div>

          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
          >
            Close Overlay (Esc)
          </button>
        </div>

      </div>
    </div>
  );
};
