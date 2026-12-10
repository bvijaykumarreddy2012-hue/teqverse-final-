import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  GraduationCap,
  CalendarCheck,
  CreditCard,
  FileCheck2,
  Calendar,
  Bus,
  BookOpen,
  ArrowUpRight,
  TrendingUp,
  AlertCircle,
  Plus,
  Printer,
  Sparkles,
  ShieldCheck,
  Activity,
  Layers,
  FileSpreadsheet,
  Zap,
  Bell,
  Cake,
  Clock,
  Award,
  CheckCircle2,
  UserCheck,
  Package,
  BookMarked,
  Smartphone,
  Download,
  QrCode,
  SlidersHorizontal,
  RotateCcw,
  Check,
  GripVertical,
  Eye,
  EyeOff
} from 'lucide-react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { LicenseInfo, SchoolStoreData, Student, UserRole, StickyNote } from '../types';
import { countActiveStudents } from '../services/licenseService';
import { computeStoreFeeTotals } from '../utils/feeCalculator';
import { TeqverseLogo } from '../components/TeqverseLogo';
import { useTheme } from '../context/ThemeContext';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { StickyNotesWidget } from '../components/StickyNotesWidget';
const RevenueTrendChartWidget = React.lazy(() => import('../components/RevenueTrendChartWidget').then(module => ({ default: module.RevenueTrendChartWidget })));
import { QuickStatsCardWidget } from '../components/QuickStatsCardWidget';
import { StaffDailyChecklistWidget } from '../components/StaffDailyChecklistWidget';
import { QuickActionsWidget } from '../components/QuickActionsWidget';
import { QuickActionsFloatingMenu } from '../components/QuickActionsFloatingMenu';
import { DailyDigestCardWidget } from '../components/DailyDigestCardWidget';
import {
  DashboardSortableWidget,
  DashboardWidgetConfig
} from '../components/DashboardSortableWidget';

import { ReferenceDashboardOverview } from '../components/ReferenceDashboardOverview';
import { AttendanceRatioTrendCard } from '../components/AttendanceRatioTrendCard';
import { AttendanceDefaultersAlertWidget } from '../components/AttendanceDefaultersAlertWidget';

interface DashboardViewProps {
  store: SchoolStoreData;
  license: LicenseInfo;
  onNavigate: (tab: any) => void;
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onOpenApkModal?: () => void;
  isSuperAdminUser?: boolean;
}

const DEFAULT_WIDGETS: DashboardWidgetConfig[] = [
  {
    id: 'reference-overview',
    title: 'TEQVERSE Executive Dashboard & Feature Matrix',
    description: 'Reference design summary cards, Student Strength, Fee Collection gauge, Recent Activities, and Powerful Modules',
    category: 'Summary',
    visible: true
  },
  {
    id: 'daily-digest',
    title: 'Daily Operational Digest & Activity Snapshot',
    description: 'Real-time overview of new scholar registrations, pending fee payments, and today’s calendar events',
    category: 'Summary',
    visible: true
  },
  {
    id: 'kpi-cards',
    title: 'Primary Institutional KPIs & Attendance',
    description: 'Enrolled students, teaching faculty, biometric attendance rates, and fee realization',
    category: 'KPIs',
    visible: true
  },
  {
    id: 'quick-stats-charts',
    title: 'Recharts Quick Stats & Milestone Tracking',
    description: 'Fee collection doughnut, daily attendance rate percentage, and exam milestone tracker',
    category: 'Analytics',
    visible: true
  },
  {
    id: 'attendance-ratio-trend',
    title: 'Daily Attendance & Teacher-Student Ratio Analytics',
    description: 'Visual summary card displaying daily attendance percentage trends using Recharts to visualize teacher-student ratios, staff coverage, and RTE compliance benchmark',
    category: 'Analytics',
    visible: true
  },
  {
    id: 'hero-banner',
    title: 'Institutional Overview Banner',
    description: 'Campus branding, board affiliation credentials, and primary quick collect/roll-call actions',
    category: 'Overview',
    visible: true
  },
  {
    id: 'quick-actions-widget',
    title: 'Quick Actions Operations Matrix',
    description: 'One-click shortcuts to admit students, issue hall tickets, take roll-call, and record fees',
    category: 'Operations',
    visible: true
  },
  {
    id: 'revenue-trend-chart',
    title: 'Monthly Revenue & Cash Flow Trend Chart',
    description: 'Interactive area curve charting monthly fee inflows against projected budgets',
    category: 'Finance',
    visible: true
  },
  {
    id: 'operations-hub-grid',
    title: 'Quick Operations Hub, Upcoming Exams & Circulars',
    description: '1-Click operations matrix, examination timeline, and official institutional circulars',
    category: 'Academics',
    visible: true
  },
  {
    id: 'staff-checklist',
    title: 'Staff Daily SOP Checklist Widget',
    description: 'Role-based operational workflow checklists with progress indicators',
    category: 'Operations',
    visible: true
  },
  {
    id: 'sticky-notes',
    title: 'Executive Sticky Notes & Staff Reminders',
    description: 'Persistent administrative reminders and color-coded executive notes',
    category: 'Collaboration',
    visible: true
  },
  {
    id: 'fleet-library-strip',
    title: 'Transport Fleet, Central Library & Birthdays',
    description: 'GPS telemetry status, library volume catalog, and student birthdays for this week',
    category: 'Campus',
    visible: true
  }
];

const STORAGE_KEY = 'teqverse_dashboard_widget_layout_v3';

export const DashboardView: React.FC<DashboardViewProps> = ({
  store,
  license,
  onNavigate,
  currentRole,
  onRoleChange,
  onUpdateStore,
  onOpenApkModal,
  isSuperAdminUser = true
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // Customizable Layout State
  const [isCustomizingLayout, setIsCustomizingLayout] = useState(false);
  const [widgets, setWidgets] = useState<DashboardWidgetConfig[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: DashboardWidgetConfig[] = JSON.parse(saved);
        // Ensure any newly added widgets are included
        const existingIds = new Set(parsed.map(w => w.id));
        const missing = DEFAULT_WIDGETS.filter(w => !existingIds.has(w.id));
        return [...parsed, ...missing];
      }
    } catch {
      // Fallback
    }
    return DEFAULT_WIDGETS;
  });

  // Save layout changes to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(widgets));
    } catch {
      // Ignore storage errors
    }
  }, [widgets]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5
      }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setWidgets(items => {
        const oldIndex = items.findIndex(item => item.id === active.id);
        const newIndex = items.findIndex(item => item.id === over.id);
        return arrayMove(items, oldIndex, newIndex);
      });
    }
  };

  const handleToggleWidgetVisibility = (id: string) => {
    setWidgets(prev =>
      prev.map(w => (w.id === id ? { ...w, visible: !w.visible } : w))
    );
  };

  const handleMoveWidget = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= widgets.length) return;
    setWidgets(prev => arrayMove(prev, index, targetIndex));
  };

  const handleResetLayout = () => {
    setWidgets(DEFAULT_WIDGETS);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  };

  const handleToggleAllVisibility = (visible: boolean) => {
    setWidgets(prev => prev.map(w => ({ ...w, visible })));
  };

  const activeStudents = countActiveStudents(store.students || []);
  const totalStudents = (store.students || []).length;
  const boysCount = (store.students || []).filter(s => s.gender === 'Male').length;
  const girlsCount = (store.students || []).filter(s => s.gender === 'Female').length;

  const totalStaff = (store.staff || []).length;
  const teachersCount = (store.staff || []).filter(
    s => s.role === 'Teacher' || s.role === 'Class Teacher' || Boolean(s.department && s.department.includes('Academic'))
  ).length;
  const nonTeachingCount = totalStaff - teachersCount;

  const storeFeeTotals = useMemo(
    () => computeStoreFeeTotals(store),
    [store.students, store.payments, store.feePayments, store.feeHeads]
  );
  const totalFeesCollected = storeFeeTotals.collected;
  const totalFeesPending = storeFeeTotals.outstanding;
  const dashboardToday = new Date().toISOString().slice(0, 10);
  const todayAttendanceRows = (store.attendanceRecords || []).filter((row: any) => String(row.date || row.attendance_date || row.attendanceDate || '').slice(0, 10) === dashboardToday);
  const todayAttendance = {
    total: todayAttendanceRows.length,
    present: todayAttendanceRows.filter((row: any) => ['present','late','half day','half-day'].includes(String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase())).length,
    absent: todayAttendanceRows.filter((row: any) => String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase() === 'absent').length,
    late: todayAttendanceRows.filter((row: any) => String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase() === 'late').length,
    rate: todayAttendanceRows.length ? Number((todayAttendanceRows.filter((row: any) => ['present','late','half day','half-day'].includes(String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase())).length / todayAttendanceRows.length * 100).toFixed(1)) : 0
  };

  const activeRoles: string[] =
    store.roles && store.roles.length > 0 ? store.roles.map(r => r.name) : ['Super Admin'];

  // Real notices derived from store.events or official circulars
  const schoolNotices = useMemo(() => {
    const eventsList = store.events || [];
    return eventsList.map((ev, idx) => ({
      id: ev.id || `not-${idx}`,
      title: ev.title,
      date: ev.startDate ? new Date(ev.startDate).toLocaleDateString([], { month: 'short', day: 'numeric' }) : 'Scheduled',
      priority: ev.type === 'Holiday' ? 'High' : 'Normal',
      category: ev.type || 'Notice'
    }));
  }, [store.events]);

  // Real upcoming student birthdays derived from store.students
  const birthdays = useMemo(() => {
    const today = new Date();
    const currentMonth = today.getMonth() + 1;
    return (store.students || [])
      .filter(s => {
        if (!s.dob) return false;
        const parts = s.dob.split('-');
        return Number(parts[1]) === currentMonth;
      })
      .slice(0, 5)
      .map(s => ({
        name: `${s.firstName} ${s.lastName}`,
        class: `${s.classGrade || 'Class'} - ${s.section || 'A'}`,
        date: s.dob
      }));
  }, [store.students]);

  // Render individual widget contents by ID
  const renderWidgetContent = (widgetId: string) => {
    switch (widgetId) {
      case 'reference-overview':
        return (
          <ReferenceDashboardOverview
            store={store}
            onNavigate={onNavigate}
            currentRole={currentRole}
            onRoleChange={onRoleChange}
            onOpenApkModal={onOpenApkModal}
            isSuperAdminUser={isSuperAdminUser}
          />
        );

      case 'daily-digest':
        return (
          <DailyDigestCardWidget
            store={store}
            onNavigate={onNavigate}
          />
        );

      case 'kpi-cards':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Metric 1: Students Enrolled */}
            <div
              onClick={() => onNavigate('students')}
              className={`border p-5 rounded-2xl transition-all cursor-pointer group shadow-sm ${
                isDark
                  ? 'bg-[#041226] border-slate-800/90 hover:border-sky-500/40'
                  : 'bg-white border-slate-200 hover:border-sky-500/50'
              }`}
            >
              <div className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                <span>STUDENTS ENROLLED</span>
                <Users className="w-4 h-4 text-sky-400" />
              </div>
              <div className="text-3xl font-black text-sky-400 font-['Outfit'] tracking-tight">
                {activeStudents} <span className={`text-xs font-normal font-sans ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Active</span>
              </div>
              <div className={`flex items-center justify-between text-xs font-medium mt-1.5 pt-1 border-t ${isDark ? 'text-slate-300 border-slate-800' : 'text-slate-600 border-slate-100'}`}>
                <span>Boys: <strong className={isDark ? 'text-white' : 'text-slate-900'}>{boysCount}</strong></span>
                <span>Girls: <strong className={isDark ? 'text-white' : 'text-slate-900'}>{girlsCount}</strong></span>
                <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Total: {totalStudents}</span>
              </div>
            </div>

            {/* Metric 2: Faculty & Staff */}
            <div
              onClick={() => onNavigate('staff')}
              className={`border p-5 rounded-2xl transition-all cursor-pointer group shadow-sm ${
                isDark
                  ? 'bg-[#041226] border-slate-800/90 hover:border-emerald-500/40'
                  : 'bg-white border-slate-200 hover:border-emerald-500/50'
              }`}
            >
              <div className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                <span>TEACHING &amp; STAFF</span>
                <GraduationCap className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-3xl font-black text-emerald-400 font-['Outfit'] tracking-tight">
                {totalStaff} <span className={`text-xs font-normal font-sans ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Staff</span>
              </div>
              <div className={`flex items-center justify-between text-xs font-medium mt-1.5 pt-1 border-t ${isDark ? 'text-slate-300 border-slate-800' : 'text-slate-600 border-slate-100'}`}>
                <span>Teachers: <strong className={isDark ? 'text-white' : 'text-slate-900'}>{teachersCount}</strong></span>
                <span>Admin/Ops: <strong className={isDark ? 'text-white' : 'text-slate-900'}>{nonTeachingCount}</strong></span>
                <span className="text-emerald-400 text-[10px]">Active</span>
              </div>
            </div>

            {/* Metric 3: Today's Attendance */}
            <div
              onClick={() => onNavigate('attendance')}
              className={`border p-5 rounded-2xl transition-all cursor-pointer group shadow-sm ${
                isDark
                  ? 'bg-[#041226] border-slate-800/90 hover:border-purple-500/40'
                  : 'bg-white border-slate-200 hover:border-purple-500/50'
              }`}
            >
              <div className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                <span>TODAY'S ATTENDANCE</span>
                <CalendarCheck className="w-4 h-4 text-purple-400" />
              </div>
              <div className="text-3xl font-black text-purple-400 font-['Outfit'] tracking-tight tabular-nums">
                {todayAttendance.rate}%
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex">
                <div
                  className="bg-emerald-500 h-full transition-all"
                  style={{ width: `${todayAttendance.total > 0 ? Math.round((todayAttendance.present / todayAttendance.total) * 100) : 0}%` }}
                />
                <div
                  className="bg-rose-500 h-full transition-all"
                  style={{ width: `${todayAttendance.total > 0 ? Math.round((todayAttendance.absent / todayAttendance.total) * 100) : 0}%` }}
                />
              </div>
              <div className={`flex items-center justify-between text-[11px] font-medium mt-1.5 pt-1 border-t tabular-nums ${isDark ? 'text-slate-300 border-slate-800' : 'text-slate-600 border-slate-100'}`}>
                <span className="text-emerald-400 font-semibold">Present: {todayAttendance.present}</span>
                <span className="text-rose-400 font-semibold">Absent: {todayAttendance.absent}</span>
                <span className="text-amber-400 font-semibold">Late: {todayAttendance.late}</span>
              </div>
            </div>

            {/* Metric 4: Fee Realization */}
            <div
              onClick={() => onNavigate('fees')}
              className={`border p-5 rounded-2xl transition-all cursor-pointer group shadow-sm ${
                isDark
                  ? 'bg-[#041226] border-slate-800/90 hover:border-blue-500/40'
                  : 'bg-white border-slate-200 hover:border-blue-500/50'
              }`}
            >
              <div className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-wider mb-2 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                <span>FEE REALIZATION</span>
                <CreditCard className="w-4 h-4 text-blue-400" />
              </div>
              <div className={`text-3xl font-black font-['Outfit'] tracking-tight tabular-nums ${isDark ? 'text-white' : 'text-slate-900'}`}>
                ₹{totalFeesCollected.toLocaleString('en-IN')}
              </div>
              <div className={`flex items-center justify-between text-xs font-medium mt-1.5 pt-1 border-t tabular-nums ${isDark ? 'text-amber-400 border-slate-800' : 'text-amber-600 border-slate-100'}`}>
                <span>Pending Dues ({storeFeeTotals.realizationRate}% Paid):</span>
                <span className="font-mono font-bold">₹{totalFeesPending.toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>
        );

      case 'quick-stats-charts':
        return <QuickStatsCardWidget store={store} onNavigate={onNavigate} />;

      case 'attendance-ratio-trend':
        return <AttendanceRatioTrendCard store={store} onNavigate={onNavigate} />;

      case 'hero-banner':
        return (
          <div
            className={`relative overflow-hidden rounded-3xl p-7 transition-all border ${
              isDark
                ? 'bg-gradient-to-r from-[#03152d] via-[#041d3d] to-[#05244c] border-sky-900/60 shadow-2xl'
                : 'bg-gradient-to-r from-sky-50 via-blue-50 to-indigo-50 border-sky-200 shadow-sm'
            }`}
          >
            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 max-w-3xl">
                <div className="flex items-center gap-3 flex-wrap">
                  <TeqverseLogo variant={isDark ? 'white' : 'normal'} size="sm" showTagline={false} />
                  <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full font-mono tracking-wider border ${
                    isDark
                      ? 'bg-sky-500/25 text-sky-300 border-sky-400/40'
                      : 'bg-sky-100 text-sky-800 border-sky-300'
                  }`}>
                    Teqverse School Management (v1.0.0)
                  </span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    isDark
                      ? 'bg-slate-900 text-slate-300 border-slate-700'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}>
                    {store.profile.board} Affiliated • {store.profile.affiliationNo}
                  </span>
                </div>

                <h1 className={`text-2xl lg:text-3xl font-black font-['Outfit'] tracking-tight ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}>
                  {store.profile.name}
                </h1>

                <p className={`text-xs leading-relaxed max-w-2xl ${
                  isDark ? 'text-slate-300' : 'text-slate-600'
                }`}>
                  Complete K-12 Teqverse School Management, Smart Academic Scheduling, Automated Exam Processing,
                  Fleet GPS Telemetry, and Parent-Teacher Collaborative Operations.
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  onClick={() => onNavigate('fees')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-lg shadow-sky-600/25 transition-all cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  Collect Fee
                </button>
                <button
                  onClick={() => onNavigate('attendance')}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer border ${
                    isDark
                      ? 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                      : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300 shadow-xs'
                  }`}
                >
                  <CalendarCheck className="w-4 h-4 text-emerald-500" />
                  Take Attendance
                </button>
              </div>
            </div>
          </div>
        );

      case 'quick-actions-widget':
        return <QuickActionsWidget store={store} currentRole={currentRole} onNavigate={onNavigate} />;

      case 'revenue-trend-chart':
        return (
          <React.Suspense
            fallback={
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-5 text-xs text-slate-500 dark:text-slate-400">
                Loading revenue analytics…
              </div>
            }
          >
            <RevenueTrendChartWidget
              store={store}
              onNavigateToFees={() => onNavigate('fees')}
            />
          </React.Suspense>
        );

      case 'operations-hub-grid':
        return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Quick Actions Matrix */}
            <div
              className={`border rounded-2xl p-5 ${
                isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className={`text-sm font-bold uppercase tracking-wider flex items-center gap-2 ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}>
                  <Zap className="w-4 h-4 text-amber-400 fill-amber-400" /> Quick Actions
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20">
                  1-Click Operations
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => onNavigate('attendance')}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer group hover:scale-[1.02] ${
                    isDark
                      ? 'bg-slate-950/70 hover:bg-slate-800/90 border-slate-800 hover:border-emerald-500/40'
                      : 'bg-slate-50 hover:bg-emerald-50/60 border-slate-200 hover:border-emerald-300'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 group-hover:bg-emerald-500/25">
                    <CalendarCheck className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className={`text-xs font-bold truncate ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                      Mark Attendance
                    </div>
                    <div className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Daily roll-call
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => onNavigate('fees')}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer group hover:scale-[1.02] ${
                    isDark
                      ? 'bg-slate-950/70 hover:bg-slate-800/90 border-slate-800 hover:border-blue-500/40'
                      : 'bg-slate-50 hover:bg-blue-50/60 border-slate-200 hover:border-blue-300'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0 group-hover:bg-blue-500/25">
                    <CreditCard className="w-4 h-4 text-blue-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className={`text-xs font-bold truncate ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                      Add Fee Payment
                    </div>
                    <div className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Collect receipt
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => onNavigate('meetings')}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer group hover:scale-[1.02] ${
                    isDark
                      ? 'bg-slate-950/70 hover:bg-slate-800/90 border-slate-800 hover:border-purple-500/40'
                      : 'bg-slate-50 hover:bg-purple-50/60 border-slate-200 hover:border-purple-300'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center shrink-0 group-hover:bg-purple-500/25">
                    <Calendar className="w-4 h-4 text-purple-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className={`text-xs font-bold truncate ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                      Create Meeting
                    </div>
                    <div className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Schedule PTM
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => {
                    onNavigate('students');
                    setTimeout(() => window.dispatchEvent(new CustomEvent('open-add-student')), 80);
                  }}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer group hover:scale-[1.02] ${
                    isDark
                      ? 'bg-slate-950/70 hover:bg-slate-800/90 border-slate-800 hover:border-sky-500/40'
                      : 'bg-slate-50 hover:bg-sky-50/60 border-slate-200 hover:border-sky-300'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0 group-hover:bg-sky-500/25">
                    <Users className="w-4 h-4 text-sky-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className={`text-xs font-bold truncate ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                      Admit Student
                    </div>
                    <div className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Register scholar
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Upcoming Examinations */}
            <div
              className={`border rounded-2xl p-5 ${
                isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className={`text-sm font-bold uppercase tracking-wider flex items-center gap-2 ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}>
                  <FileCheck2 className="w-4 h-4 text-sky-400" /> Upcoming Examinations
                </h3>
                <button
                  onClick={() => onNavigate('exams')}
                  className="text-xs text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                >
                  View Schedule
                </button>
              </div>

              <div className="space-y-3">
                {(store?.exams || []).length === 0 ? (
                  <div className={`text-xs py-4 text-center ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                    No upcoming examinations scheduled.
                  </div>
                ) : (
                  (store?.exams || []).map(exam => (
                    <div
                      key={exam.id}
                      className={`p-3 rounded-xl border flex items-center justify-between ${
                        isDark
                          ? 'bg-slate-950/60 border-slate-800/80'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div>
                        <div className={`text-xs font-bold ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                          {exam.name}
                        </div>
                        <div className={`text-[11px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {exam.startDate} to {exam.endDate}
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-400 border border-sky-500/30">
                        {exam.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Notices & Circulars */}
            <div
              className={`border rounded-2xl p-5 ${
                isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className={`text-sm font-bold uppercase tracking-wider flex items-center gap-2 ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}>
                  <Bell className="w-4 h-4 text-amber-400" /> Official Notices
                </h3>
                <button
                  onClick={() => onNavigate('events')}
                  className="text-xs text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                >
                  All Circulars
                </button>
              </div>

              <div className="space-y-2.5">
                {schoolNotices.length === 0 ? (
                  <div className={`text-xs py-4 text-center ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                    No official circulars published yet.
                  </div>
                ) : (
                  schoolNotices.map(notice => (
                    <div
                      key={notice.id}
                      className={`p-2.5 rounded-xl border text-xs ${
                        isDark
                          ? 'bg-slate-950/60 border-slate-800/80'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
                          {notice.category}
                        </span>
                        <span className={`text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{notice.date}</span>
                      </div>
                      <div className={`font-semibold leading-snug ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                        {notice.title}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        );

      case 'staff-checklist':
        return (
          <StaffDailyChecklistWidget
            checklist={store.staffChecklist || []}
            currentRole={currentRole}
            onUpdateChecklist={newChecklist => {
              if (onUpdateStore) {
                onUpdateStore(prev => ({
                  ...prev,
                  staffChecklist: newChecklist
                }));
              }
            }}
            onNavigate={onNavigate}
            userName={store.profile?.principalName?.split(',')?.[0] || 'Administrator'}
          />
        );

      case 'sticky-notes':
        return (
          <ErrorBoundary fallbackTitle="Sticky Notes Board" onReset={() => onNavigate('dashboard')}>
            <StickyNotesWidget
              notes={Array.isArray(store.stickyNotes) ? store.stickyNotes : (Array.isArray((store as any).notes) ? (store as any).notes : [])}
              onUpdateNotes={newNotes => {
                if (onUpdateStore) {
                  onUpdateStore(prev => ({
                    ...prev,
                    stickyNotes: newNotes,
                    notes: newNotes
                  }));
                }
              }}
              currentRole={currentRole}
              authorName={store.profile?.principalName?.split(',')?.[0] || 'Administrator'}
            />
          </ErrorBoundary>
        );

      case 'fleet-library-strip':
        return (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Campus Transport Overview */}
            <div
              onClick={() => onNavigate('transport')}
              className={`border rounded-2xl p-5 transition-all cursor-pointer ${
                isDark
                  ? 'bg-[#031124] border-slate-800 hover:border-slate-700'
                  : 'bg-white border-slate-200 shadow-xs hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Bus className="w-4 h-4 text-amber-400" />
                  <h4 className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    Transport Fleet Status
                  </h4>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  {(store.vehicles || []).filter(v => v.status === 'Active' || (v.status as string) === 'On Route').length}/{(store.vehicles || []).length} Active
                </span>
              </div>
              <div className={`text-sm font-bold ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                {(store.vehicles || []).length} School Buses Registered
              </div>
              <div className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Real-time GPS telemetry broadcasting on school network.
              </div>
            </div>

            {/* Central Library Status */}
            <div
              onClick={() => onNavigate('library')}
              className={`border rounded-2xl p-5 transition-all cursor-pointer ${
                isDark
                  ? 'bg-[#031124] border-slate-800 hover:border-slate-700'
                  : 'bg-white border-slate-200 shadow-xs hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-sky-400" />
                  <h4 className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    Central Library Stats
                  </h4>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20">
                  {(store.books || []).length} Titles
                </span>
              </div>
              <div className={`text-sm font-bold ${isDark ? 'text-slate-200' : 'text-slate-900'}`}>
                {(store.books || []).reduce((acc, b) => acc + (b?.totalCopies || 0), 0)} Total Volumes in Stock
              </div>
              <div className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Circulation active across Grades 1 through 10.
              </div>
            </div>

            {/* Student Birthdays */}
            <div
              className={`border rounded-2xl p-5 ${
                isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Cake className="w-4 h-4 text-pink-400" />
                  <h4 className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    Upcoming Birthdays
                  </h4>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-pink-500/10 text-pink-400 border border-pink-500/20">
                  This Month
                </span>
              </div>
              <div className="space-y-1.5 text-xs">
                {birthdays.length === 0 ? (
                  <div className={`py-2 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                    No student birthdays recorded this month.
                  </div>
                ) : (
                  birthdays.map((b, i) => (
                    <div key={i} className={`flex items-center justify-between ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      <span className={`font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>{b.name} ({b.class})</span>
                      <span className="text-[10.5px] text-pink-400 font-medium">{b.date}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      {/* Dynamic Workspace Control Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl border transition-colors ${
          isDark
            ? 'bg-[#031124] border-slate-800'
            : 'bg-white border-slate-200 shadow-xs'
        }`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="w-2.5 h-2.5 rounded-full bg-sky-400 animate-pulse" />
          <span className={`text-xs font-bold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
            Active Workspace Role:
          </span>
          <span className="text-xs font-black px-2.5 py-0.5 rounded-lg bg-sky-500/20 text-sky-400 border border-sky-500/30">
            {currentRole}
          </span>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-400">
            Persistent Store: {(store?.students || []).length} Scholars • {(store?.staff || []).length} Staff
          </span>
        </div>

        {/* Action Controls & Layout Customizer Button */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Jump to Today's Live Briefing */}
          <button
            onClick={() => onNavigate('today')}
            className="px-3 py-1.5 rounded-xl font-bold text-xs bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white shadow-sm flex items-center gap-1.5 cursor-pointer transition-all"
            title="Open Today's Operations Briefing & Actions"
          >
            <Calendar className="w-3.5 h-3.5 text-amber-300" />
            <span>Today's Briefing</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
          </button>

          {/* Dashboard Layout Customizer Toggle */}
          <button
            onClick={() => setIsCustomizingLayout(!isCustomizingLayout)}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
              isCustomizingLayout
                ? 'bg-gradient-to-r from-sky-600 to-indigo-600 text-white shadow-md shadow-sky-600/25'
                : isDark
                ? 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
            }`}
            title="Drag & drop or reorder summary widgets for personalized accessibility"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
            <span>{isCustomizingLayout ? 'Done Customizing' : 'Dashboard Layout'}</span>
          </button>

          {/* Switch Role View Pills - Only visible to Super Admin */}
          {isSuperAdminUser && currentRole === 'Super Admin' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className={`text-[10px] font-bold uppercase tracking-wider mr-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                ROLE:
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {activeRoles.map(role => (
                  <button
                    key={role}
                    onClick={() => onRoleChange(role)}
                    className={`px-2 py-0.5 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                      currentRole === role
                        ? 'bg-sky-600 text-white shadow-sm'
                        : isDark
                        ? 'bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-white border border-slate-800'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 hover:text-slate-900 border border-slate-200'
                    }`}
                  >
                    {role === 'Super Admin' && <ShieldCheck className="w-3 h-3 text-sky-300" />}
                    {role}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Layout Customization Toolbar Banner when Active */}
      {isCustomizingLayout && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-sky-950/70 via-indigo-950/70 to-slate-950/80 border-2 border-sky-500/50 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fadeIn text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center text-sky-400 shrink-0">
              <GripVertical className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black tracking-tight text-white flex items-center gap-2">
                Customizable Dashboard Layout Mode
                <span className="px-2 py-0.2 rounded-full text-[9px] font-black uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  Active
                </span>
              </h3>
              <p className="text-xs text-sky-200/80">
                Drag widgets by the handle icon or use the arrows to reorder. Toggle visibility to hide/show sections.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
            <button
              onClick={() => handleToggleAllVisibility(true)}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Show All
            </button>
            <button
              onClick={handleResetLayout}
              className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Default</span>
            </button>
            <button
              onClick={() => setIsCustomizingLayout(false)}
              className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black shadow-md cursor-pointer flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>Save &amp; Finish</span>
            </button>
          </div>
        </div>
      )}

      {/* Role-Specific Dashboard Banner & Context */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-400 flex items-center justify-center font-bold">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className={`text-lg font-black font-['Outfit'] tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {currentRole === 'Parent'
                  ? 'Parent Portal'
                  : currentRole === 'Student'
                  ? 'Student Portal'
                  : currentRole === 'Teacher' || currentRole === 'Class Teacher'
                  ? 'Teacher Dashboard'
                  : currentRole === 'Accountant'
                  ? 'Finance Dashboard'
                  : currentRole === 'Librarian'
                  ? 'Library Dashboard'
                  : currentRole === 'Transport Manager' || currentRole === 'Driver'
                  ? 'Transport Dashboard'
                  : currentRole === 'Receptionist'
                  ? 'Reception Dashboard'
                  : currentRole === 'Principal' || currentRole === 'Vice Principal'
                  ? 'Principal Dashboard'
                  : 'Admin Dashboard'}
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/20 text-sky-400 border border-sky-500/30">
                {currentRole.toUpperCase()}
              </span>
            </div>
            <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {currentRole === 'Parent'
                ? 'Review child attendance records, term fee invoices, report cards, and notices'
                : currentRole === 'Student'
                ? 'Check today periods, homework assignments, upcoming board exams, and timetable'
                : currentRole === 'Accountant'
                ? 'Collect tuition fees, issue GST-compliant receipts, and audit pending defaulters'
                : currentRole === 'Teacher' || currentRole === 'Class Teacher'
                ? 'Conduct roll-call, submit marks entries, and manage classroom lesson plans'
                : 'Campus-wide biometric attendance, staff occupancy, and operational governance telemetry'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('requests')}
            className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Feedback, Complaints & Document Requests</span>
          </button>
          <div className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs font-bold flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{todayAttendance.total ? `Attendance recorded: ${todayAttendance.rate}%` : 'Attendance: No records for today'}</span>
          </div>
        </div>
      </div>

      {/* Statutory Attendance Defaulters Alert Warning Widget (<75%) */}
      <AttendanceDefaultersAlertWidget store={store} onNavigate={onNavigate} />

      {/* Sortable Drag-and-Drop Dashboard Widgets Grid Container */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={widgets.map(w => w.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-6">
            {widgets.map((widget, index) => (
              <DashboardSortableWidget
                key={widget.id}
                widget={widget}
                isCustomizing={isCustomizingLayout}
                onToggleVisibility={handleToggleWidgetVisibility}
                onMoveUp={() => handleMoveWidget(index, 'up')}
                onMoveDown={() => handleMoveWidget(index, 'down')}
                isFirst={index === 0}
                isLast={index === widgets.length - 1}
              >
                {renderWidgetContent(widget.id)}
              </DashboardSortableWidget>
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {/* Role-Based Quick Actions Floating Hub with Show/Hide Toggle */}
      <QuickActionsFloatingMenu
        store={store}
        currentRole={currentRole}
        onNavigate={onNavigate}
      />
    </div>
  );
};
