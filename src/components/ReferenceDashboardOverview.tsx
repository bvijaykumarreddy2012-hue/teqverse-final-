import React, { useMemo, useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  Users,
  GraduationCap,
  CalendarCheck,
  IndianRupee,
  ClipboardCheck,
  UsersRound,
  ChartColumnIncreasing,
  ArrowUpRight,
  Clock,
  CheckCircle2,
  Bell,
  Sparkles,
  TrendingUp,
  CreditCard
} from 'lucide-react';
import { SchoolStoreData, UserRole } from '../types';
import { useTheme } from '../context/ThemeContext';
import { NavItemKey } from './Sidebar';
import { ModuleIcon } from './common/ModuleIcon';
import { ModuleLauncher } from './common/ModuleLauncher';
import { StakeholderPortalSelector } from './common/StakeholderPortalSelector';
import { PlatformCapabilitiesBanner } from './common/PlatformCapabilitiesBanner';
import { hasPermission } from '../services/permissionService';
import { apiClient } from '../services/apiClient';
import { computeStoreFeeTotals } from '../utils/feeCalculator';

interface ReferenceDashboardOverviewProps {
  store: SchoolStoreData;
  onNavigate: (tab: NavItemKey) => void;
  currentRole: UserRole;
  onRoleChange: (role: UserRole) => void;
  onOpenApkModal?: () => void;
  isSuperAdminUser?: boolean;
}

export const ReferenceDashboardOverview: React.FC<ReferenceDashboardOverviewProps> = ({
  store,
  onNavigate,
  currentRole,
  onRoleChange,
  onOpenApkModal,
  isSuperAdminUser = true
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // 1. Core Metrics Computation with defensive array checks (strictly real store counts)
  const safeStudents = Array.isArray(store?.students) ? store.students : [];
  const safeStaff = Array.isArray(store?.staff) ? store.staff : [];
  const safeClasses = Array.isArray(store?.classes) ? store.classes : [];
  const safePayments = Array.isArray(store?.payments) ? store.payments : [];

  const totalStudents = safeStudents.length;
  const activeStudents = safeStudents.filter(s => s?.status === 'Active').length;
  const totalStaff = safeStaff.length;
  const totalClasses = safeClasses.length;

  const storeFeeFallback = useMemo(() => computeStoreFeeTotals(store), [store.students, store.payments, store.feePayments, store.feeHeads]);
  const studentsFeeFingerprint = useMemo(
    () =>
      safeStudents
        .map((s: any) => `${s?.id}:${s?.feeTotalAssigned ?? ''}:${s?.feeConcession ?? ''}:${s?.feeBalance ?? ''}`)
        .join('|'),
    [safeStudents]
  );

  const [feeSummary, setFeeSummary] = useState<{ assessed: number; collected: number; outstanding: number; realizationRate: number; source: string } | null>(null);
  const [feeSummaryStatus, setFeeSummaryStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    let active = true;
    setFeeSummaryStatus('loading');
    apiClient.get('/api/v1/fees/ledger/summary').then(response => {
      if (!active) return;
      const data = response.data;
      const validSource =
        data?.source === 'postgresql_fee_invoices_and_payment_allocations' ||
        data?.source === 'local_fee_ledger';
      if (response.status === 200 && validSource && data) {
        setFeeSummary({
          assessed: Number(data.assessed || 0),
          collected: Number(data.collected || 0),
          outstanding: Number(data.outstanding || 0),
          realizationRate: Number(data.realizationRate || 0),
          source: data.source
        });
        setFeeSummaryStatus('ready');
      } else {
        setFeeSummary(null);
        setFeeSummaryStatus('unavailable');
      }
    }).catch(() => {
      if (active) { setFeeSummary(null); setFeeSummaryStatus('unavailable'); }
    });
    return () => { active = false; };
  }, [store.profile?.academicYear, safePayments.length, studentsFeeFingerprint]);

  // Prefer authoritative tenant ledger summary, falling back cleanly to live computed store totals.
  const totalFeesCollected = feeSummaryStatus === 'ready' && feeSummary ? feeSummary.collected : storeFeeFallback.collected;
  const totalFeesPending = feeSummaryStatus === 'ready' && feeSummary ? feeSummary.outstanding : storeFeeFallback.outstanding;
  const realizationRate = feeSummaryStatus === 'ready' && feeSummary ? feeSummary.realizationRate : storeFeeFallback.realizationRate;

  // 2. Student Strength Bar Chart Data by real institution classes & enrolled grades
  const studentStrengthData = useMemo(() => {
    const countsByGrade = new Map<string, number>();
    (store.classes || []).forEach((cls: any) => {
      const name = String(cls?.name || '').trim();
      if (name && !countsByGrade.has(name)) {
        countsByGrade.set(name, 0);
      }
    });
    safeStudents.forEach(s => {
      const cg = String(s?.classGrade || 'Unassigned').trim() || 'Unassigned';
      countsByGrade.set(cg, (countsByGrade.get(cg) || 0) + 1);
    });
    return [...countsByGrade.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
      .map(([grade, students]) => ({ grade, students }));
  }, [store.classes, safeStudents]);

  // 3. Fee Collection Donut Data
  const feeDonutData = useMemo(() => ([
    { name: 'Collected', value: totalFeesCollected, color: '#10b981' },
    { name: 'Pending', value: totalFeesPending, color: '#f59e0b' }
  ]), [totalFeesCollected, totalFeesPending]);

  // 4. Real Recent Activities Feed derived from live store records
  const recentActivities = useMemo(() => {
    const items: Array<{
      id: string | number;
      title: string;
      subtitle: string;
      time: string;
      color: 'blue' | 'green' | 'orange' | 'purple';
      icon: any;
      tab: NavItemKey;
    }> = [];

    if (safeStudents.length > 0) {
      const latestStudent = safeStudents[0];
      items.push({
        id: `stu-${latestStudent.id}`,
        title: `Student Enrolled - ${latestStudent.classGrade || 'Class'}`,
        subtitle: `${latestStudent.firstName} ${latestStudent.lastName} • Adm #${latestStudent.admissionNo || 'N/A'}`,
        time: latestStudent.admissionDate || 'Recorded',
        color: 'blue',
        icon: GraduationCap,
        tab: 'students'
      });
    }

    if (safePayments.length > 0) {
      const latestPayment = safePayments[0];
      items.push({
        id: `pay-${latestPayment.id}`,
        title: 'Fee Payment Recorded',
        subtitle: `₹${(latestPayment.paidAmount || 0).toLocaleString()} ${latestPayment.feeHeadName || 'Fee'} • ${latestPayment.receiptNo || ''}`,
        time: latestPayment.date || 'Recorded',
        color: 'green',
        icon: IndianRupee,
        tab: 'fees'
      });
    }

    const safeExams = Array.isArray(store?.exams) ? store.exams : [];
    if (safeExams.length > 0) {
      const latestExam = safeExams[0];
      items.push({
        id: `exm-${latestExam.id}`,
        title: `Examination (${latestExam.status || 'Scheduled'})`,
        subtitle: `${latestExam.name} • ${latestExam.classGrade || 'All Grades'}`,
        time: latestExam.startDate || 'Scheduled',
        color: 'purple',
        icon: ClipboardCheck,
        tab: 'exams'
      });
    }

    const safeLogs = Array.isArray(store?.auditLogs) ? store.auditLogs : [];
    if (safeLogs.length > 0) {
      const latestLog = safeLogs[0];
      items.push({
        id: `log-${latestLog.id}`,
        title: latestLog.action || 'System Audit Event',
        subtitle: `${latestLog.details || latestLog.module} • ${latestLog.performedBy || 'Admin'}`,
        time: latestLog.timestamp ? new Date(latestLog.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recent',
        color: 'orange',
        icon: CalendarCheck,
        tab: 'attendance'
      });
    }

    return items;
  }, [safeStudents, safePayments, store?.exams, store?.auditLogs]);

  // 5. Six Quick Action Launchers matching reference image filtered by role permission
  const quickLauncherItems = [
    { key: 'students' as NavItemKey, label: 'Students', color: 'blue' as const },
    { key: 'attendance' as NavItemKey, label: 'Attendance', color: 'green' as const },
    { key: 'fees' as NavItemKey, label: 'Fees', color: 'orange' as const },
    { key: 'exams' as NavItemKey, label: 'Exams', color: 'purple' as const },
    { key: 'staff' as NavItemKey, label: 'Staff', color: 'pink' as const },
    { key: 'advanced-reports' as NavItemKey, label: 'Reports', color: 'teal' as const }
  ].filter(item => hasPermission(store, currentRole, item.key, 'view'));

  return (
    <div className="space-y-6">
      {/* ========================================================
          1. TOP 4 COLOURFUL SUMMARY CARDS (REFERENCE IMAGE MOCKUP)
          ======================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Students (Bright Blue) */}
        <div
          onClick={() => onNavigate('students')}
          className="relative overflow-hidden rounded-2xl p-5 bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-800 text-white shadow-lg shadow-blue-600/25 cursor-pointer transition-all duration-200 hover:scale-[1.02] group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-black uppercase tracking-wider text-blue-100 font-['Outfit']">
              Total Students
            </span>
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white shadow-inner">
              <GraduationCap className="w-5 h-5 stroke-[2.2]" />
            </div>
          </div>
          <div className="text-3xl sm:text-4xl font-black font-['Outfit'] tracking-tight mb-2">
            {totalStudents.toLocaleString()}
          </div>
          <div className="flex items-center justify-between text-xs text-blue-100 pt-2 border-t border-white/15">
            <span>Active: <strong>{activeStudents}</strong></span>
            <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-full font-bold">{totalStudents ? Math.round(activeStudents / totalStudents * 100) : 0}% Active</span>
          </div>
        </div>

        {/* Card 2: Total Staff (Emerald Green) */}
        <div
          onClick={() => onNavigate('staff')}
          className="relative overflow-hidden rounded-2xl p-5 bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-700 text-white shadow-lg shadow-emerald-600/25 cursor-pointer transition-all duration-200 hover:scale-[1.02] group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-black uppercase tracking-wider text-emerald-100 font-['Outfit']">
              Total Staff
            </span>
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white shadow-inner">
              <UsersRound className="w-5 h-5 stroke-[2.2]" />
            </div>
          </div>
          <div className="text-3xl sm:text-4xl font-black font-['Outfit'] tracking-tight mb-2">
            {totalStaff}
          </div>
          <div className="flex items-center justify-between text-xs text-emerald-100 pt-2 border-t border-white/15">
            <span>Faculty &amp; Operations</span>
            <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-full font-bold">Active</span>
          </div>
        </div>

        {/* Card 3: Total Classes (Royal Purple) */}
        <div
          onClick={() => onNavigate('classes')}
          className="relative overflow-hidden rounded-2xl p-5 bg-gradient-to-br from-purple-600 via-indigo-600 to-violet-800 text-white shadow-lg shadow-purple-600/25 cursor-pointer transition-all duration-200 hover:scale-[1.02] group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-black uppercase tracking-wider text-purple-100 font-['Outfit']">
              Total Classes
            </span>
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white shadow-inner">
              <ClipboardCheck className="w-5 h-5 stroke-[2.2]" />
            </div>
          </div>
          <div className="text-3xl sm:text-4xl font-black font-['Outfit'] tracking-tight mb-2">
            {totalClasses}
          </div>
          <div className="flex items-center justify-between text-xs text-purple-100 pt-2 border-t border-white/15">
            <span>{new Set(safeClasses.flatMap((item: any) => Array.isArray(item.sections) ? item.sections : [])).size} Sections</span>
            <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-full font-bold">{store.profile?.academicYear || 'Academic year not set'}</span>
          </div>
        </div>

        {/* Card 4: Total Fees (Amber / Orange) */}
        <div
          onClick={() => onNavigate('fees')}
          className="relative overflow-hidden rounded-2xl p-5 bg-gradient-to-br from-amber-500 via-orange-500 to-amber-600 text-white shadow-lg shadow-orange-500/25 cursor-pointer transition-all duration-200 hover:scale-[1.02] group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-black uppercase tracking-wider text-amber-100 font-['Outfit']">
              Total Fees
            </span>
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-white shadow-inner">
              <IndianRupee className="w-5 h-5 stroke-[2.2]" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-black font-['Outfit'] tracking-tight tabular-nums mb-2 truncate">
            ₹ {totalFeesCollected.toLocaleString('en-IN')}
          </div>
          <div className="flex items-center justify-between text-xs text-amber-100 pt-2 border-t border-white/15 tabular-nums">
            <span>Pending: <strong>₹ {totalFeesPending.toLocaleString('en-IN')}</strong></span>
            <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-full font-bold">{realizationRate}% Paid</span>
          </div>
        </div>
      </div>

      {/* ========================================================
          2. CORE ANALYTICS ROW (STUDENT STRENGTH + FEE GAUGE + RECENT ACTIVITIES)
          ======================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Panel 1: Student Strength Chart (5 cols) */}
        <div
          className={`lg:col-span-4 rounded-2xl p-5 border flex flex-col justify-between transition-colors shadow-xs ${
            isDark ? 'bg-[#041226] border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className={`text-sm font-black font-['Outfit'] tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Student Strength
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Enrolment count across grades
                </p>
              </div>
              <button
                onClick={() => onNavigate('students')}
                className="text-xs font-bold text-blue-600 dark:text-cyan-400 hover:underline flex items-center gap-1"
              >
                <span>View All</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={studentStrengthData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                  <XAxis
                    dataKey="grade"
                    stroke={isDark ? '#64748b' : '#94a3b8'}
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke={isDark ? '#64748b' : '#94a3b8'}
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    formatter={(val: any) => [`${val} Students`, 'Strength']}
                    contentStyle={{
                      backgroundColor: isDark ? '#041226' : '#ffffff',
                      borderColor: isDark ? '#1e293b' : '#cbd5e1',
                      borderRadius: '8px',
                      fontSize: '11px',
                      color: isDark ? '#ffffff' : '#000000'
                    }}
                  />
                  <Bar dataKey="students" fill="#1769E0" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Average per class: <strong>{totalClasses > 0 ? Math.round(totalStudents / totalClasses) : 0} scholars</strong></span>
            <span className="text-emerald-500 font-bold">{totalStudents > 0 ? 'Active Enrolment' : 'Ready for Enrolment'}</span>
          </div>
        </div>

        {/* Panel 2: Fee Collection Donut (3 cols) */}
        <div
          className={`lg:col-span-3 rounded-2xl p-5 border flex flex-col justify-between transition-colors shadow-xs ${
            isDark ? 'bg-[#041226] border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className={`text-sm font-black font-['Outfit'] tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Fee Collection
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                Active Term
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
              Cash flow &amp; realization gauge
            </p>

            <div className="h-44 w-full relative flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    formatter={(val: any) => [`₹${Number(val).toLocaleString()}`, 'Amount']}
                    contentStyle={{
                      backgroundColor: isDark ? '#041226' : '#ffffff',
                      borderColor: isDark ? '#1e293b' : '#cbd5e1',
                      borderRadius: '8px',
                      fontSize: '11px'
                    }}
                  />
                  <Pie
                    data={feeDonutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={68}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {feeDonutData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-2xl font-black font-['Outfit'] text-slate-900 dark:text-white">
                  {realizationRate}%
                </span>
                <span className="text-[10px] uppercase font-bold text-slate-400">Realized</span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 space-y-1 text-xs">
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>Collected:</span>
              </span>
              <strong className="text-emerald-500">₹{totalFeesCollected.toLocaleString()}</strong>
            </div>
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>Pending:</span>
              </span>
              <strong className="text-amber-500">₹{totalFeesPending.toLocaleString()}</strong>
            </div>
          </div>
        </div>

        {/* Panel 3: Recent Activities Feed (5 cols) */}
        <div
          className={`lg:col-span-5 rounded-2xl p-5 border flex flex-col justify-between transition-colors shadow-xs ${
            isDark ? 'bg-[#041226] border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className={`text-sm font-black font-['Outfit'] tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Recent Activities
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Real-time operational event stream
                </p>
              </div>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            </div>

            <div className="space-y-2.5">
              {recentActivities.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                  No recent operational events recorded yet. Enrol students or record payments to see live activity.
                </div>
              ) : (
                recentActivities.map(act => (
                  <div
                    key={act.id}
                    onClick={() => onNavigate(act.tab)}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-slate-900/60 border-slate-800 hover:bg-slate-900 hover:border-slate-700'
                        : 'bg-slate-50/70 border-slate-200/80 hover:bg-slate-100 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ModuleIcon
                        name={act.tab}
                        color={act.color}
                        size="sm"
                        shadow={false}
                      />
                      <div className="truncate">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {act.title}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {act.subtitle}
                        </div>
                      </div>
                    </div>

                    <span className="text-[10px] font-medium text-slate-400 shrink-0 whitespace-nowrap">
                      {act.time}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500">
            <span>Audit trail logging active</span>
            <button
              onClick={() => onNavigate('today')}
              className="font-bold text-blue-600 dark:text-cyan-400 hover:underline"
            >
              Today's Log →
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================
          3. QUICK-ACTION SHORTCUT TILES (6-MODULE BAR FROM LAPTOP SCREEN)
          ======================================================== */}
      <div
        className={`p-4 rounded-2xl border transition-colors ${
          isDark ? 'bg-[#030e20] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
        }`}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white font-['Outfit']">
              Quick Operations Launcher
            </h3>
          </div>
          <span className="text-[10px] font-medium text-slate-400">Primary Daily Routines</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          {quickLauncherItems.map(item => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.key)}
              className={`flex flex-col items-center justify-center p-3 rounded-xl border text-center transition-all duration-200 cursor-pointer group ${
                isDark
                  ? 'bg-slate-900/60 border-slate-800 hover:bg-slate-800 hover:border-slate-700 shadow-xs'
                  : 'bg-slate-50/80 border-slate-200 hover:bg-white hover:shadow-md hover:border-blue-300'
              }`}
            >
              <div className="mb-2 transition-transform duration-200 group-hover:scale-110">
                <ModuleIcon name={item.key} color={item.color} size="md" shadow={true} />
              </div>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-cyan-400 transition-colors">
                {item.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* ========================================================
          4. "POWERFUL FEATURES" FULL 21-MODULE GRID LAUNCHER
          ======================================================== */}
      <ModuleLauncher onNavigate={onNavigate} />

      {/* ========================================================
          5. "FOR EVERY STAKEHOLDER" ROLE-BASED WORKSPACE SELECTOR (ONLY SUPER ADMIN)
          ======================================================== */}
      {(isSuperAdminUser && (currentRole === 'Super Admin' || currentRole === 'School Admin')) && (
        <StakeholderPortalSelector
          currentRole={currentRole}
          onRoleChange={onRoleChange}
          onNavigate={onNavigate}
        />
      )}

      {/* ========================================================
          6. "PLATFORM CAPABILITIES" BOTTOM FEATURE BANNER
          ======================================================== */}
      <PlatformCapabilitiesBanner onOpenApkModal={onOpenApkModal} />
    </div>
  );
};
