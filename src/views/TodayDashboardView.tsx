import React, { useState } from 'react';
import {
  Calendar,
  Sparkles,
  Users,
  CreditCard,
  GraduationCap,
  CalendarCheck,
  FileCheck2,
  Bell,
  Bus,
  Clock,
  Printer,
  Download,
  ArrowUpRight,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Zap,
  RefreshCw,
  FileText,
  UserPlus,
  Send,
  Camera,
  Layers,
  Award,
  ChevronRight,
  ShieldCheck,
  Building,
  Coffee,
  Check
} from 'lucide-react';
import { SchoolStoreData, UserRole } from '../types';
import { useTheme } from '../context/ThemeContext';
import { NavItemKey } from '../components/Sidebar';
import {
  generateTodaySchoolReport,
  TodaySchoolReportData
} from '../services/geminiAiService';

interface TodayDashboardViewProps {
  store: SchoolStoreData;
  onNavigate: (tab: NavItemKey) => void;
  currentRole: UserRole;
  onOpenOcrModal?: () => void;
  onOpenAiAssistant?: () => void;
}

export const TodayDashboardView: React.FC<TodayDashboardViewProps> = ({
  store,
  onNavigate,
  currentRole,
  onOpenOcrModal,
  onOpenAiAssistant
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [reportData, setReportData] = useState<TodaySchoolReportData | null>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'actions' | 'report'>('overview');

  const today = new Date();
  const todayDateStr = today.toISOString().split('T')[0];
  const formattedToday = today.toLocaleDateString('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });

  // Calculate live daily numbers
  const totalStudents = store.students.length;
  const todayAttendanceRows = (store.attendanceRecords || []).filter((row: any) => String(row.date || row.attendance_date || row.attendanceDate || '').slice(0, 10) === todayDateStr);
  const presentCount = todayAttendanceRows.filter((row: any) => ['present','late','half day','half-day'].includes(String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase())).length;
  const absentCount = todayAttendanceRows.filter((row: any) => String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase() === 'absent').length;
  const lateCount = todayAttendanceRows.filter((row: any) => String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase() === 'late').length;

  const payments = store.payments || [];
  const totalFeePending = payments.reduce((acc, p) => acc + (p.dueAmount || 0), 0);
  const todayFeeCollection = payments.filter((p: any) => String(p.paymentDate || p.payment_date || p.paidAt || p.createdAt || p.created_at || '').slice(0, 10) === todayDateStr)
    .reduce((acc, p) => acc + (p.paidAmount || 0), 0);

  const todayEvents = (store.events || []).filter(e => e.date >= todayDateStr).slice(0, 3);
  const todayMeetings = (store.meetings || []).filter(m => m.date >= todayDateStr).slice(0, 3);
  const activeExams = (store.exams || []).slice(0, 2);
  const recentRegistrations = store.students.filter((student: any) => String(student.createdAt || student.created_at || student.admissionDate || student.admission_date || '').slice(0, 10) === todayDateStr).slice(-4);

  const handleGenerateReport = () => {
    setIsGeneratingReport(true);
    setTimeout(() => {
      const generated = generateTodaySchoolReport(store);
      setReportData(generated);
      setIsGeneratingReport(false);
      setActiveTab('report');
    }, 700);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner: Master "TODAY" Control Header */}
      <div
        className={`p-6 rounded-3xl border transition-all ${
          isDark
            ? 'bg-gradient-to-r from-[#031124] via-[#041a38] to-[#03152d] border-sky-900/60 shadow-xl'
            : 'bg-gradient-to-r from-sky-50 via-indigo-50/50 to-white border-sky-200 shadow-sm'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-sky-500 text-white shadow-xs">
                TODAY ON CAMPUS
              </span>
              <span className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {formattedToday}
              </span>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-emerald-400 text-xs font-bold">Live Operations Active</span>
            </div>

            <h1 className={`text-2xl sm:text-3xl font-black font-['Outfit'] tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {store.profile.name} — Daily Operations Briefing
            </h1>

            <p className={`text-xs max-w-2xl ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              Comprehensive daily telemetry tracking real-time student attendance, fee collections, exam timelines, faculty assignments, and pending institutional approvals.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={handleGenerateReport}
              disabled={isGeneratingReport}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-black text-xs shadow-md shadow-sky-600/20 cursor-pointer flex items-center gap-2 transition-all"
            >
              <Sparkles className={`w-4 h-4 ${isGeneratingReport ? 'animate-spin' : ''}`} />
              <span>{isGeneratingReport ? 'Compiling AI Report...' : "Generate Today's School Report"}</span>
            </button>

            {onOpenAiAssistant && (
              <button
                onClick={onOpenAiAssistant}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md shadow-indigo-600/20 cursor-pointer flex items-center gap-1.5 transition-all"
              >
                <Zap className="w-4 h-4 text-amber-300" />
                <span>Ask TEQVERSE AI</span>
              </button>
            )}

            <button
              onClick={() => window.print()}
              className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                isDark
                  ? 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
              title="Print Today's Briefing"
            >
              <Printer className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Pills */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          onClick={() => setActiveTab('overview')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'overview'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
          }`}
        >
          Daily Overview &amp; Telemetry
        </button>
        <button
          onClick={() => setActiveTab('actions')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'actions'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
          }`}
        >
          One-Click Daily Action Hub
        </button>
        {reportData && (
          <button
            onClick={() => setActiveTab('report')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'report'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-xs'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Today's Principal Report (Generated)</span>
          </button>
        )}
      </div>

      {/* TAB 1: OVERVIEW & TELEMETRY */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* 4 Core Primary Telemetry Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Today's Scholar Attendance */}
            <div
              onClick={() => onNavigate('attendance')}
              className={`p-5 rounded-2xl border transition-all cursor-pointer group shadow-sm ${
                isDark
                  ? 'bg-[#031124] border-slate-800 hover:border-sky-500/50'
                  : 'bg-white border-slate-200 hover:border-sky-400'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                <span>TODAY'S ATTENDANCE</span>
                <CalendarCheck className="w-4 h-4 text-sky-400" />
              </div>
              <div className="text-3xl font-black text-sky-400 font-['Outfit']">
                {todayAttendanceRows.length ? `${(presentCount / todayAttendanceRows.length * 100).toFixed(1)}%` : '—'}
              </div>
              <div className="flex items-center justify-between text-xs mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-slate-500">
                <span className="text-emerald-400 font-bold">{presentCount} Present</span>
                <span className="text-rose-400 font-bold">{absentCount} Absent</span>
                <span className="text-slate-400">Total: {totalStudents}</span>
              </div>
            </div>

            {/* 2. Today's Fee Realization */}
            <div
              onClick={() => onNavigate('fees')}
              className={`p-5 rounded-2xl border transition-all cursor-pointer group shadow-sm ${
                isDark
                  ? 'bg-[#031124] border-slate-800 hover:border-emerald-500/50'
                  : 'bg-white border-slate-200 hover:border-emerald-400'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                <span>TODAY'S FEE COLLECTION</span>
                <CreditCard className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-3xl font-black text-emerald-400 font-['Outfit']">
                ₹{todayFeeCollection.toLocaleString()}
              </div>
              <div className="flex items-center justify-between text-xs mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-slate-500">
                <span>Pending Dues:</span>
                <span className="font-bold text-amber-500">₹{totalFeePending.toLocaleString()}</span>
              </div>
            </div>

            {/* 3. Today's Admissions & Enrolment */}
            <div
              onClick={() => onNavigate('students')}
              className={`p-5 rounded-2xl border transition-all cursor-pointer group shadow-sm ${
                isDark
                  ? 'bg-[#031124] border-slate-800 hover:border-indigo-500/50'
                  : 'bg-white border-slate-200 hover:border-indigo-400'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                <span>NEW SCHOLAR ADMISSIONS</span>
                <UserPlus className="w-4 h-4 text-indigo-400" />
              </div>
              <div className="text-3xl font-black text-indigo-400 font-['Outfit']">
                +{recentRegistrations.length} Today
              </div>
              <div className="flex items-center justify-between text-xs mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-slate-500">
                <span>Active Scholars:</span>
                <span className="font-bold text-slate-700 dark:text-slate-200">{store.students.length}</span>
              </div>
            </div>

            {/* 4. Faculty & Operations On-Duty */}
            <div
              onClick={() => onNavigate('staff')}
              className={`p-5 rounded-2xl border transition-all cursor-pointer group shadow-sm ${
                isDark
                  ? 'bg-[#031124] border-slate-800 hover:border-purple-500/50'
                  : 'bg-white border-slate-200 hover:border-purple-400'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                <span>STAFF ON CAMPUS</span>
                <GraduationCap className="w-4 h-4 text-purple-400" />
              </div>
              <div className="text-3xl font-black text-purple-400 font-['Outfit']">
                {(store.staffAttendance || []).filter((row: any) => String(row.date || row.attendance_date || row.attendanceDate || '').slice(0, 10) === todayDateStr).length ? `${(((store.staffAttendance || []).filter((row: any) => String(row.date || row.attendance_date || row.attendanceDate || '').slice(0, 10) === todayDateStr && ['present','late','half day','half-day'].includes(String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase())).length / (store.staffAttendance || []).filter((row: any) => String(row.date || row.attendance_date || row.attendanceDate || '').slice(0, 10) === todayDateStr).length) * 100).toFixed(1)}%` : '—'}
              </div>
              <div className="flex items-center justify-between text-xs mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-slate-500">
                <span className="text-emerald-400 font-bold">{store.staff.length} Present</span>
                <span className="text-slate-400">{(store.staffAttendance || []).filter((row: any) => String(row.date || row.attendance_date || row.attendanceDate || '').slice(0, 10) === todayDateStr && String(row.status || row.attendance_status || '').toLowerCase() === 'leave').length} on Leave</span>
              </div>
            </div>
          </div>

          {/* Middle 3 Columns: Today's Exams, Events & Defaulter Watch */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Column 1: Today's Examinations & Schedules */}
            <div className={`p-5 rounded-2xl border ${isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'}`}>
              <div className="flex items-center justify-between mb-4">
                <h3 className={`text-sm font-bold uppercase tracking-wider flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  <FileCheck2 className="w-4 h-4 text-sky-400" />
                  Examinations Schedule
                </h3>
                <button
                  onClick={() => onNavigate('exams')}
                  className="text-xs text-sky-500 hover:underline font-bold cursor-pointer"
                >
                  View Schedule
                </button>
              </div>

              <div className="space-y-2.5">
                {activeExams.map(exam => (
                  <div
                    key={exam.id}
                    onClick={() => onNavigate('exams')}
                    className={`p-3 rounded-xl border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      isDark ? 'bg-slate-950/60 border-slate-800 hover:bg-slate-900' : 'bg-slate-50 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <div>
                      <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {exam.name}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {exam.startDate} to {exam.endDate}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 border border-sky-500/30">
                      {exam.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Column 2: Today's Events & PTMs */}
            <div className={`p-5 rounded-2xl border ${isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'}`}>
              <div className="flex items-center justify-between mb-4">
                <h3 className={`text-sm font-bold uppercase tracking-wider flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  <Calendar className="w-4 h-4 text-indigo-400" />
                  Events &amp; Agendas
                </h3>
                <button
                  onClick={() => onNavigate('events')}
                  className="text-xs text-indigo-500 hover:underline font-bold cursor-pointer"
                >
                  Calendar
                </button>
              </div>

              <div className="space-y-2.5">
                {todayEvents.length > 0 ? (
                  todayEvents.map(event => (
                    <div
                      key={event.id}
                      onClick={() => onNavigate('events')}
                      className={`p-3 rounded-xl border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                        isDark ? 'bg-slate-950/60 border-slate-800 hover:bg-slate-900' : 'bg-slate-50 border-slate-200 hover:bg-white'
                      }`}
                    >
                      <div>
                        <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                          {event.title}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {event.time} • {event.venue}
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
                        {event.category}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="p-3 text-center text-xs text-slate-400">
                    No special campus events scheduled for today. Regular classes ongoing.
                  </div>
                )}
              </div>
            </div>

            {/* Column 3: Outstanding Defaulter Alert */}
            <div className={`p-5 rounded-2xl border ${isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'}`}>
              <div className="flex items-center justify-between mb-4">
                <h3 className={`text-sm font-bold uppercase tracking-wider flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Priority Dues Follow-Up
                </h3>
                <button
                  onClick={() => onNavigate('fees')}
                  className="text-xs text-amber-500 hover:underline font-bold cursor-pointer"
                >
                  Fee Ledger
                </button>
              </div>

              <div className="space-y-2.5">
                {store.payments.filter(p => p.dueAmount > 0).slice(0, 3).map((p, idx) => (
                  <div
                    key={idx}
                    onClick={() => onNavigate('fees')}
                    className={`p-2.5 rounded-xl border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      isDark ? 'bg-slate-950/60 border-slate-800 hover:bg-slate-900' : 'bg-slate-50 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <div>
                      <div className={`font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {p.studentName}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Class {p.classGrade} • {p.feeHead}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-amber-500 font-mono">₹{p.dueAmount.toLocaleString()}</div>
                      <span className="text-[9px] text-rose-400 font-semibold">Overdue</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ONE-CLICK DAILY ACTION HUB */}
      {activeTab === 'actions' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className={`text-base font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              One-Click Daily Action Hub
            </h3>
            <span className="text-xs text-slate-400">Instant workflow launchers for daily campus operations</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Action 1: Mark Attendance */}
            <button
              onClick={() => onNavigate('attendance')}
              className={`p-5 rounded-2xl border text-left transition-all cursor-pointer group hover:scale-[1.02] shadow-sm ${
                isDark
                  ? 'bg-[#031124] border-slate-800 hover:border-emerald-500/50'
                  : 'bg-white border-slate-200 hover:border-emerald-400'
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mb-3 group-hover:bg-emerald-500/25">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <h4 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Mark Scholar Attendance
              </h4>
              <p className="text-xs text-slate-400 mt-1">
                Conduct daily roll-call across Grade 1 to 10 sections.
              </p>
            </button>

            {/* Action 2: Collect Fee */}
            <button
              onClick={() => onNavigate('fees')}
              className={`p-5 rounded-2xl border text-left transition-all cursor-pointer group hover:scale-[1.02] shadow-sm ${
                isDark
                  ? 'bg-[#031124] border-slate-800 hover:border-blue-500/50'
                  : 'bg-white border-slate-200 hover:border-blue-400'
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center mb-3 group-hover:bg-blue-500/25">
                <CreditCard className="w-5 h-5" />
              </div>
              <h4 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Collect &amp; Issue Fee Receipt
              </h4>
              <p className="text-xs text-slate-400 mt-1">
                Record cash/UPI payments and print GST-compliant receipts.
              </p>
            </button>

            {/* Action 3: Add Student */}
            <button
              onClick={() => {
                onNavigate('students');
                setTimeout(() => window.dispatchEvent(new CustomEvent('open-add-student')), 80);
              }}
              className={`p-5 rounded-2xl border text-left transition-all cursor-pointer group hover:scale-[1.02] shadow-sm ${
                isDark
                  ? 'bg-[#031124] border-slate-800 hover:border-indigo-500/50'
                  : 'bg-white border-slate-200 hover:border-indigo-400'
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-400 flex items-center justify-center mb-3 group-hover:bg-indigo-500/25">
                <UserPlus className="w-5 h-5" />
              </div>
              <h4 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Admit New Student
              </h4>
              <p className="text-xs text-slate-400 mt-1">
                Register admission, allocate roll number, and assign section.
              </p>
            </button>

            {/* Action 4: Scan Document / Universal OCR */}
            <button
              onClick={() => onOpenOcrModal && onOpenOcrModal()}
              className={`p-5 rounded-2xl border text-left transition-all cursor-pointer group hover:scale-[1.02] shadow-sm ${
                isDark
                  ? 'bg-[#031124] border-slate-800 hover:border-sky-500/50'
                  : 'bg-white border-slate-200 hover:border-sky-400'
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 flex items-center justify-center mb-3 group-hover:bg-sky-500/25">
                <Camera className="w-5 h-5" />
              </div>
              <h4 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Universal Document OCR
              </h4>
              <p className="text-xs text-slate-400 mt-1">
                Extract Aadhaar, TC, Marksheets &amp; auto-fill school database.
              </p>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: TODAY'S PRINCIPAL REPORT (AI GENERATED) */}
      {activeTab === 'report' && reportData && (
        <div className={`p-7 rounded-3xl border ${isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-md'} space-y-6 animate-fadeIn`}>
          {/* Report Top Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  Official Principal Briefing
                </span>
                <span className="text-xs text-slate-400">Generated: {reportData.generatedAt}</span>
              </div>
              <h2 className={`text-xl font-black font-['Outfit'] mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                TEQVERSE Daily Institutional Operations Report
              </h2>
              <p className="text-xs text-slate-400">{reportData.reportDate}</p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-xs cursor-pointer flex items-center gap-1.5 transition-all"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Official Report</span>
              </button>
            </div>
          </div>

          {/* Executive Summary */}
          <div className="p-4 rounded-2xl bg-sky-50/50 dark:bg-sky-950/20 border border-sky-200/80 dark:border-sky-900/40">
            <h4 className="text-xs font-black uppercase tracking-wider text-sky-600 dark:text-sky-400 mb-1">
              Executive Summary
            </h4>
            <p className={`text-xs sm:text-sm leading-relaxed ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
              {reportData.executiveSummary}
            </p>
          </div>

          {/* Key Numbers Grid */}
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-3">
              Important Daily Numbers &amp; Metrics
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                <span className="text-[10px] font-bold text-slate-400 block uppercase">Student Attendance</span>
                <span className="text-xl font-black text-sky-400">{reportData.importantNumbers.studentAttendanceRate}</span>
              </div>
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                <span className="text-[10px] font-bold text-slate-400 block uppercase">Faculty Attendance</span>
                <span className="text-xl font-black text-emerald-400">{reportData.importantNumbers.staffAttendanceRate}</span>
              </div>
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                <span className="text-[10px] font-bold text-slate-400 block uppercase">Today Fee Collection</span>
                <span className="text-xl font-black text-emerald-400">₹{reportData.importantNumbers.todayFeeCollected.toLocaleString()}</span>
              </div>
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                <span className="text-[10px] font-bold text-slate-400 block uppercase">Active Bus Fleet</span>
                <span className="text-xl font-black text-indigo-400">{reportData.importantNumbers.activeBusesCount} Buses</span>
              </div>
            </div>
          </div>

          {/* 3 Columns: Problems, Pending Actions, Recommended Actions */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Problems */}
            <div className="p-4 rounded-2xl border border-rose-200 dark:border-rose-950/80 bg-rose-50/30 dark:bg-rose-950/20">
              <h4 className="text-xs font-black uppercase text-rose-500 mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Operational Problems Detected
              </h4>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                {reportData.problems.map((p, i) => (
                  <li key={i} className="flex items-start gap-1.5 leading-snug">
                    <span className="text-rose-500 font-bold">•</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Pending Actions */}
            <div className="p-4 rounded-2xl border border-amber-200 dark:border-amber-950/80 bg-amber-50/30 dark:bg-amber-950/20">
              <h4 className="text-xs font-black uppercase text-amber-500 mb-2 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Pending Actions
              </h4>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                {reportData.pendingActions.map((a, i) => (
                  <li key={i} className="flex items-start gap-1.5 leading-snug">
                    <span className="text-amber-500 font-bold">•</span>
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Recommended Actions */}
            <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-950/80 bg-emerald-50/30 dark:bg-emerald-950/20">
              <h4 className="text-xs font-black uppercase text-emerald-500 mb-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Recommended Actions
              </h4>
              <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
                {reportData.recommendedActions.map((r, i) => (
                  <li key={i} className="flex items-start gap-1.5 leading-snug">
                    <span className="text-emerald-500 font-bold">•</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
