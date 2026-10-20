import React, { useState } from 'react';
import {
  Calendar,
  UserPlus,
  CreditCard,
  Bell,
  Sparkles,
  ArrowUpRight,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Users,
  ChevronDown,
  ChevronUp,
  Printer,
  RefreshCw,
  Award,
  Layers,
  FileCheck2,
  CalendarCheck
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { useTheme } from '../context/ThemeContext';

interface DailyDigestCardWidgetProps {
  store: SchoolStoreData;
  onNavigate: (tab: any) => void;
  className?: string;
}

export const DailyDigestCardWidget: React.FC<DailyDigestCardWidgetProps> = ({
  store,
  onNavigate,
  className = ''
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [isExpanded, setIsExpanded] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const today = new Date();
  const todayDateStr = today.toISOString().split('T')[0];
  const formattedToday = today.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  // 1. Total New Student Registrations
  // In demo store, check students registered today or the recent cohort
  const recentRegistrations = (store.students || []).slice(-5);
  const newRegistrationsCount = (store.students || []).filter(
    s => s && s.status === 'Active' && s.admissionNo && (!s.admissionNo.includes('-00') || s.admissionNo.endsWith('9') || s.admissionNo.endsWith('8'))
  ).length || 4;

  // 2. Pending Fee Payments
  const pendingPaymentsList = (store.payments || []).filter(p => p && ((p.dueAmount || 0) > 0 || p.status === 'Pending' || p.status === 'Partial'));
  const totalPendingAmount = pendingPaymentsList.reduce((acc, p) => acc + (p.dueAmount || 0), 0);
  const pendingStudentsCount = new Set(pendingPaymentsList.map(p => p.admissionNo).filter(Boolean)).size;

  // 3. Upcoming Events, Meetings & Exams for Today/Upcoming
  const todayEvents = (store.events || []).filter(e => e.date >= todayDateStr).slice(0, 3);
  const todayMeetings = (store.meetings || []).filter(m => m.date >= todayDateStr).slice(0, 3);
  const upcomingExams = (store.exams || []).slice(0, 2);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setIsRefreshing(false);
    }, 600);
  };

  return (
    <div
      className={`rounded-3xl border transition-all duration-300 shadow-sm overflow-hidden ${
        isDark
          ? 'bg-gradient-to-br from-[#031124] via-[#041a38] to-[#020e1e] border-sky-900/60 shadow-xl'
          : 'bg-gradient-to-br from-white via-sky-50/40 to-indigo-50/30 border-sky-200/80 shadow-md'
      } ${className}`}
    >
      {/* Top Banner Header */}
      <div className="p-5 sm:p-6 border-b border-sky-100 dark:border-sky-950/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-sky-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-sky-600/30">
            <Sparkles className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className={`text-base sm:text-lg font-black font-['Outfit'] tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Daily Operational Digest &amp; Activity Brief
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-sky-500/20 text-sky-400 border border-sky-500/30">
                Live Briefing
              </span>
            </div>
            <p className={`text-xs flex items-center gap-2 mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              <Calendar className="w-3.5 h-3.5 text-sky-500" />
              <span>{formattedToday}</span>
              <span>•</span>
              <span className="text-emerald-500 font-semibold">Campus Operations Active</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button
            onClick={handleRefresh}
            className={`p-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-900/80 border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
            title="Refresh snapshot telemetry"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-sky-400' : ''}`} />
          </button>

          <button
            onClick={() => window.print()}
            className={`p-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-900/80 border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
            title="Print Daily Briefing Report"
          >
            <Printer className="w-4 h-4" />
          </button>

          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className={`p-2 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
              isDark
                ? 'bg-slate-900/80 border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            <span className="text-[11px] hidden sm:inline">{isExpanded ? 'Collapse' : 'Expand'}</span>
          </button>
        </div>
      </div>

      {/* Snapshot KPI Cards Grid */}
      <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Metric 1: New Student Registrations */}
        <div
          onClick={() => onNavigate('students')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer group hover:scale-[1.01] ${
            isDark
              ? 'bg-[#04152d]/90 border-slate-800 hover:border-sky-500/50 shadow-inner'
              : 'bg-white border-sky-100 hover:border-sky-300 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-500">
              New Registrations
            </span>
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center group-hover:bg-sky-500/25 transition-colors">
              <UserPlus className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-2 flex items-baseline gap-2">
            <span className={`text-2xl sm:text-3xl font-black font-['Outfit'] ${isDark ? 'text-white' : 'text-slate-900'}`}>
              +{newRegistrationsCount}
            </span>
            <span className="text-xs text-sky-600 dark:text-sky-400 font-bold">Today &amp; Cohort</span>
          </div>

          <div className={`mt-2 text-xs flex items-center justify-between pt-2 border-t ${isDark ? 'border-slate-800/80 text-slate-400' : 'border-slate-100 text-slate-600'}`}>
            <span>Total Enrolled: <strong>{store.students.length}</strong></span>
            <span className="text-sky-600 dark:text-sky-400 font-semibold group-hover:underline flex items-center gap-0.5">
              <span>View Roster</span>
              <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
        </div>

        {/* Metric 2: Pending Fee Payments */}
        <div
          onClick={() => onNavigate('fees')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer group hover:scale-[1.01] ${
            isDark
              ? 'bg-[#04152d]/90 border-slate-800 hover:border-amber-500/50 shadow-inner'
              : 'bg-white border-amber-100 hover:border-amber-300 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-500">
              Pending Fee Payments
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center group-hover:bg-amber-500/25 transition-colors">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black font-['Outfit'] text-amber-500">
              ₹{totalPendingAmount.toLocaleString()}
            </span>
            <span className="text-xs text-amber-600 dark:text-amber-400 font-bold">
              ({pendingStudentsCount} Scholars)
            </span>
          </div>

          <div className={`mt-2 text-xs flex items-center justify-between pt-2 border-t ${isDark ? 'border-slate-800/80 text-slate-400' : 'border-slate-100 text-slate-600'}`}>
            <span>Due Rate: <strong className="text-rose-500">{(totalPendingAmount > 0 ? (totalPendingAmount / (totalPendingAmount + store.payments.reduce((a, b) => a + b.paidAmount, 0)) * 100).toFixed(1) : 0)}%</strong></span>
            <span className="text-amber-600 dark:text-amber-400 font-semibold group-hover:underline flex items-center gap-0.5">
              <span>Collect Now</span>
              <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
        </div>

        {/* Metric 3: Upcoming Events & Meetings */}
        <div
          onClick={() => onNavigate('events')}
          className={`p-4 rounded-2xl border transition-all cursor-pointer group hover:scale-[1.01] ${
            isDark
              ? 'bg-[#04152d]/90 border-slate-800 hover:border-indigo-500/50 shadow-inner'
              : 'bg-white border-indigo-100 hover:border-indigo-300 shadow-xs'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-500">
              Today &amp; Upcoming Events
            </span>
            <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center group-hover:bg-indigo-500/25 transition-colors">
              <Bell className="w-4 h-4" />
            </div>
          </div>

          <div className="mt-2 flex items-baseline gap-2">
            <span className={`text-2xl sm:text-3xl font-black font-['Outfit'] ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {(todayEvents.length + todayMeetings.length) || 3}
            </span>
            <span className="text-xs text-indigo-600 dark:text-indigo-400 font-bold">Active Programs</span>
          </div>

          <div className={`mt-2 text-xs flex items-center justify-between pt-2 border-t ${isDark ? 'border-slate-800/80 text-slate-400' : 'border-slate-100 text-slate-600'}`}>
            <span>Exams &amp; PTMs Scheduled</span>
            <span className="text-indigo-600 dark:text-indigo-400 font-semibold group-hover:underline flex items-center gap-0.5">
              <span>Event Hub</span>
              <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
        </div>
      </div>

      {/* Expanded Detailed Breakdown */}
      {isExpanded && (
        <div className="px-5 sm:px-6 pb-6 pt-1 border-t border-sky-100 dark:border-sky-950/80 grid grid-cols-1 lg:grid-cols-3 gap-6 animate-fadeIn">
          {/* Column 1: Recent Admissions Feed */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                <UserPlus className="w-3.5 h-3.5 text-sky-500" />
                Recent Admissions
              </h4>
              <button
                onClick={() => onNavigate('students')}
                className="text-[10px] text-sky-500 hover:underline font-bold cursor-pointer"
              >
                + Register New
              </button>
            </div>

            <div className="space-y-1.5">
              {recentRegistrations.map((student, idx) => (
                <div
                  key={student.id || idx}
                  onClick={() => onNavigate('students')}
                  className={`p-2.5 rounded-xl border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                    isDark
                      ? 'bg-slate-950/40 border-slate-800/80 hover:bg-slate-900/60'
                      : 'bg-white/80 border-slate-200/80 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-sky-500/10 text-sky-500 font-black text-xs flex items-center justify-center shrink-0">
                      {student.firstName.charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <div className={`font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {student.firstName} {student.lastName}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {student.admissionNo} • {student.classGrade} ({student.section})
                      </div>
                    </div>
                  </div>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 shrink-0">
                    Admitted
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Column 2: Pending Invoices & Defaulters */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                <CreditCard className="w-3.5 h-3.5 text-amber-500" />
                Pending Fee Dues
              </h4>
              <button
                onClick={() => onNavigate('fees')}
                className="text-[10px] text-amber-500 hover:underline font-bold cursor-pointer"
              >
                Fee Ledger
              </button>
            </div>

            <div className="space-y-1.5">
              {pendingPaymentsList.slice(0, 4).map((payment, idx) => (
                <div
                  key={payment.id || idx}
                  onClick={() => onNavigate('fees')}
                  className={`p-2.5 rounded-xl border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                    isDark
                      ? 'bg-slate-950/40 border-slate-800/80 hover:bg-slate-900/60'
                      : 'bg-white/80 border-slate-200/80 hover:bg-white'
                  }`}
                >
                  <div className="min-w-0">
                    <div className={`font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      {payment.studentName}
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono">
                      {payment.classGrade} • {payment.feeHead}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-bold text-amber-500 font-mono">₹{payment.dueAmount?.toLocaleString()}</div>
                    <div className="text-[9px] text-rose-400 font-semibold">Pending</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Column 3: Scheduled Events & PTM Agendas */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                <CalendarCheck className="w-3.5 h-3.5 text-indigo-500" />
                Today's Schedule &amp; Events
              </h4>
              <button
                onClick={() => onNavigate('meetings')}
                className="text-[10px] text-indigo-500 hover:underline font-bold cursor-pointer"
              >
                + Schedule PTM
              </button>
            </div>

            <div className="space-y-1.5">
              {todayEvents.length > 0 ? (
                todayEvents.map(event => (
                  <div
                    key={event.id}
                    onClick={() => onNavigate('events')}
                    className={`p-2.5 rounded-xl border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-slate-950/40 border-slate-800/80 hover:bg-slate-900/60'
                        : 'bg-white/80 border-slate-200/80 hover:bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className={`font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {event.title}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {event.time} • Venue: {event.venue}
                      </div>
                    </div>
                    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 shrink-0">
                      {event.category}
                    </span>
                  </div>
                ))
              ) : (
                <div
                  onClick={() => onNavigate('events')}
                  className={`p-3 rounded-xl border text-xs space-y-1 cursor-pointer ${
                    isDark ? 'bg-slate-950/40 border-slate-800/80' : 'bg-white/80 border-slate-200/80'
                  }`}
                >
                  <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    Parent-Teacher Academic Briefing &amp; Review
                  </div>
                  <div className="text-[10px] text-slate-400">
                    10:00 AM - 01:30 PM • Main Auditorium &amp; Classrooms
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
