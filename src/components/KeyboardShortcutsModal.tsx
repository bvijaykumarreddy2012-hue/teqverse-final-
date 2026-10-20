import React from 'react';
import {
  X,
  Keyboard,
  Search,
  Printer,
  UserPlus,
  CreditCard,
  CalendarCheck,
  SunMoon,
  Sparkles,
  Command
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  isOpen,
  onClose
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  if (!isOpen) return null;

  const shortcutGroups = [
    {
      title: 'Global Navigation & Actions',
      shortcuts: [
        {
          keys: ['Ctrl / ⌘', 'K'],
          description: 'Open Universal Search (scholars, fees, views, staff)',
          icon: Search,
          color: 'text-sky-500'
        },
        {
          keys: ['Ctrl / ⌘', 'P'],
          description: 'Print current page, official certificate, or invoice',
          icon: Printer,
          color: 'text-emerald-500'
        },
        {
          keys: ['Ctrl / ⌘', 'N'],
          description: 'Admit New Scholar (Open Student Registration Form)',
          icon: UserPlus,
          color: 'text-purple-500'
        },
        {
          keys: ['Ctrl / ⌘', 'Shift', 'D'],
          description: 'Toggle Light / Dark Mode',
          icon: SunMoon,
          color: 'text-amber-500'
        },
        {
          keys: ['Ctrl / ⌘', 'Shift', 'V'],
          description: 'Toggle Voice AI Navigation & Universal Search',
          icon: Sparkles,
          color: 'text-sky-500'
        }
      ]
    },
    {
      title: 'Direct Module Jump',
      shortcuts: [
        {
          keys: ['Ctrl / ⌘', 'Shift', 'F'],
          description: 'Jump to Fee Treasury & Collect Payments',
          icon: CreditCard,
          color: 'text-amber-500'
        },
        {
          keys: ['Ctrl / ⌘', 'Shift', 'A'],
          description: 'Jump to Attendance Registry & Daily Roll Call',
          icon: CalendarCheck,
          color: 'text-emerald-500'
        },
        {
          keys: ['Ctrl / ⌘', '/'],
          description: 'Show this Keyboard Shortcuts cheat sheet',
          icon: Keyboard,
          color: 'text-sky-400'
        },
        {
          keys: ['Esc'],
          description: 'Close active modal, search palette, or dropdown menu',
          icon: X,
          color: 'text-rose-500'
        }
      ]
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 custom-scrollbar animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                Keyboard Shortcuts & Productivity
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Accelerate administrative workflows with instant keyboard commands
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Shortcuts Groups */}
        <div className="space-y-5">
          {shortcutGroups.map(group => (
            <div key={group.title} className="space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                {group.title}
              </div>
              <div className="grid grid-cols-1 gap-2">
                {group.shortcuts.map((s, idx) => {
                  const Icon = s.icon;
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 pr-3">
                        <Icon className={`w-4 h-4 ${s.color} shrink-0`} />
                        <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                          {s.description}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {s.keys.map((k, kIdx) => (
                          <kbd
                            key={kIdx}
                            className="px-2 py-1 text-[11px] font-mono font-bold rounded-lg border bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700 shadow-xs"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-5 mt-5 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1.5 text-[11px]">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            Pro-Tip: Press <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-slate-100 dark:bg-slate-800 border rounded font-bold text-slate-700 dark:text-slate-300">Ctrl+K</kbd> anywhere to search and jump to any view.
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-xs"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
