import React from 'react';
import {
  Users,
  ClipboardCheck,
  CreditCard,
  HelpCircle,
  Calendar,
  Clock,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  Building,
  Bus,
  Library,
  Sparkles
} from 'lucide-react';
import { SchoolStoreData, UserRole } from '../../types';
import { useTheme } from '../../context/ThemeContext';

interface StaffDashboardViewProps {
  store: SchoolStoreData;
  onNavigate: (tab: any) => void;
  currentRole: UserRole;
}

export const StaffDashboardView: React.FC<StaffDashboardViewProps> = ({
  store,
  onNavigate,
  currentRole
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const todayStr = new Date().toISOString().split('T')[0];
  const supportTickets = Array.isArray((store as any).supportTickets) ? (store as any).supportTickets : [];

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-300">
      {/* 1. Header Banner */}
      <div className={`p-6 rounded-3xl border shadow-lg relative overflow-hidden transition-all ${
        isDark
          ? 'bg-gradient-to-r from-purple-950/80 via-slate-900 to-slate-900 border-purple-800/40 text-white'
          : 'bg-gradient-to-r from-purple-600 via-indigo-600 to-slate-800 border-purple-500 text-white'
      }`}>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold tracking-wide uppercase">
                {currentRole} Workplace
              </span>
              <span className="text-xs opacity-80 font-medium">AY {store.profile?.academicYear || '2025-2026'}</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
              Staff Self-Service Portal 💼
            </h1>
            <p className="text-xs md:text-sm opacity-90 max-w-xl">
              View attendance and payroll information available to your account, submit service requests, and review school events.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => onNavigate('attendance')}
              className="px-4 py-2.5 rounded-2xl bg-white text-purple-700 hover:bg-purple-50 font-bold text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4 text-purple-600" />
              <span>Biometric Attendance</span>
            </button>
            <button
              onClick={() => onNavigate('requests')}
              className="px-4 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-md text-white font-bold text-xs border border-white/20 transition-all flex items-center gap-2 cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
              <span>Service Request</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Key Staff Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Today's Attendance Status</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg font-black text-slate-500 dark:text-slate-400">Not loaded</div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1">Attendance status is shown when a verified record is available</p>
        </div>

        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Monthly Payslip</span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg font-black text-slate-500 dark:text-slate-400">Not loaded</div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1">Payroll records are shown when available to your account</p>
        </div>

        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Service Tickets</span>
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <HelpCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black">{supportTickets.length}</div>
          <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium mt-1">
            Active Requests
          </p>
        </div>

        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Upcoming Events</span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black">—</div>
          <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-1">
            Institutional Meetings
          </p>
        </div>
      </div>

      {/* 3. Staff Quick Actions */}
      <div className={`p-5 rounded-2xl border ${
        isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200/90 shadow-sm'
      }`}>
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
          Staff Quick Actions
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            onClick={() => onNavigate('attendance')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-purple-50/60'
            }`}
          >
            <ClipboardCheck className="w-5 h-5 text-emerald-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Attendance Log</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Biometric history</div>
          </button>

          <button
            onClick={() => onNavigate('payroll')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-purple-50/60'
            }`}
          >
            <CreditCard className="w-5 h-5 text-purple-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">My Payslips</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Download Salary slips</div>
          </button>

          <button
            onClick={() => onNavigate('requests')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-purple-50/60'
            }`}
          >
            <HelpCircle className="w-5 h-5 text-blue-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Service Requests</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">File leave or maintenance</div>
          </button>

          <button
            onClick={() => onNavigate('events')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-purple-50/60'
            }`}
          >
            <Calendar className="w-5 h-5 text-amber-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Events & Meetings</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">School Calendar</div>
          </button>
        </div>
      </div>

      {/* 4. Service Requests & Notices */}
      <div className={`p-5 rounded-2xl border ${
        isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
      }`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-purple-500" />
            <span>My Service & Support Requests</span>
          </h3>
          <button
            onClick={() => onNavigate('requests')}
            className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>View All</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-3">
          {supportTickets.map((st: any, idx: number) => (
            <div
              key={st.id || idx}
              className={`p-3.5 rounded-xl border flex items-center justify-between text-xs ${
                isDark ? 'bg-slate-800/40 border-slate-800' : 'bg-slate-50 border-slate-100'
              }`}
            >
              <div className="space-y-1">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  {st.subject}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Submitted on {st.date || todayStr}
                </div>
              </div>

              <span className={`text-[10px] font-bold px-2.5 py-1 rounded-lg ${
                st.status === 'Approved'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              }`}>
                {st.status}
              </span>
            </div>
          ))}
          {supportTickets.length === 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">No service requests are currently available for this account.</p>
          )}
        </div>
      </div>
    </div>
  );
};
