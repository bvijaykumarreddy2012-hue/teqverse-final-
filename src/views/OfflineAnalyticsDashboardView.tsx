import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  BarChart,
  PieChart,
  Area,
  Bar,
  Line,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine
} from 'recharts';
import {
  BarChart3,
  TrendingUp,
  CalendarCheck,
  CreditCard,
  Users,
  GraduationCap,
  Download,
  Printer,
  ShieldCheck,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Calendar,
  Layers,
  ArrowUpRight,
  ArrowDownRight,
  PieChart as PieChartIcon,
  RefreshCw,
  Sparkles,
  FileText
} from 'lucide-react';
import { SchoolStoreData, Student } from '../types';
import { useTheme } from '../context/ThemeContext';
import { NavItemKey } from '../components/Sidebar';
import { generateOfflineAnalyticsPdf, printPdfBlobDirectly } from '../utils/clientPdfGenerator';

interface OfflineAnalyticsDashboardViewProps {
  store: SchoolStoreData;
  onNavigate: (tab: NavItemKey) => void;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

type Timeframe = '7d' | '30d' | 'term' | 'academic-year';

export const OfflineAnalyticsDashboardView: React.FC<OfflineAnalyticsDashboardViewProps> = ({
  store,
  onNavigate
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [timeframe, setTimeframe] = useState<Timeframe>('30d');
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<string>('All');
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Compute real school demographics strictly from store (zero fallback baselines)
  const allStudents = useMemo(() => store.students || [], [store.students]);
  const activeStudents = useMemo(
    () => allStudents.filter(s => !s.isDeleted && s.status !== 'Alumni' && s.status !== 'Transferred'),
    [allStudents]
  );
  const totalStudentsCount = activeStudents.length;

  // Grade groupings derived strictly from real classes & enrolled students
  const gradeList = useMemo(() => {
    const set = new Set<string>();
    (store.classes || []).forEach((c: any) => {
      if (c?.name) set.add(String(c.name));
    });
    activeStudents.forEach(s => {
      if (s.classGrade) set.add(s.classGrade);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [store.classes, activeStudents]);

  // Real teaching staff count
  const allStaff = store.staff || [];
  const teachingStaff = useMemo(() => {
    return allStaff.filter(s =>
      s.role === 'Teacher' ||
      s.role === 'Class Teacher' ||
      (s.department && s.department.toLowerCase().includes('teach'))
    );
  }, [allStaff]);
  const teacherCount = teachingStaff.length;

  const isPresentStatus = (status: unknown) =>
    ['present', 'late', 'half day', 'half-day'].includes(String(status || '').toLowerCase());

  // 1. Real Attendance Trend Dataset strictly from store.attendanceRecords & store.staffAttendance
  const attendanceTrendData = useMemo(() => {
    const now = new Date();
    const lookbackDays = timeframe === '7d' ? 7 : timeframe === '30d' ? 30 : timeframe === 'term' ? 120 : 365;
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - lookbackDays + 1);

    const byDate = new Map<string, { sTotal: number; sPresent: number; sAbsent: number; tTotal: number; tPresent: number }>();

    (store.attendanceRecords || []).forEach((row: any) => {
      const dateStr = String(row?.date || row?.attendance_date || row?.attendanceDate || '').slice(0, 10);
      if (!dateStr) return;
      const d = new Date(dateStr + 'T00:00:00');
      if (Number.isNaN(d.getTime()) || d < cutoff || d > now) return;
      const entry = byDate.get(dateStr) || { sTotal: 0, sPresent: 0, sAbsent: 0, tTotal: 0, tPresent: 0 };
      entry.sTotal += 1;
      if (isPresentStatus(row?.status || row?.attendance_status || row?.attendanceStatus)) {
        entry.sPresent += 1;
      } else {
        entry.sAbsent += 1;
      }
      byDate.set(dateStr, entry);
    });

    (store.staffAttendance || []).forEach((row: any) => {
      const dateStr = String(row?.date || row?.attendance_date || row?.attendanceDate || '').slice(0, 10);
      if (!dateStr) return;
      const d = new Date(dateStr + 'T00:00:00');
      if (Number.isNaN(d.getTime()) || d < cutoff || d > now) return;
      const entry = byDate.get(dateStr) || { sTotal: 0, sPresent: 0, sAbsent: 0, tTotal: 0, tPresent: 0 };
      entry.tTotal += 1;
      if (isPresentStatus(row?.status || row?.attendance_status || row?.attendanceStatus)) {
        entry.tPresent += 1;
      }
      byDate.set(dateStr, entry);
    });

    return [...byDate.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([dateStr, entry]) => {
        const d = new Date(dateStr + 'T00:00:00');
        const label = timeframe === '7d'
          ? d.toLocaleDateString('en-IN', { weekday: 'short' })
          : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
        return {
          label,
          date: dateStr,
          studentRate: entry.sTotal > 0 ? Number(((entry.sPresent / entry.sTotal) * 100).toFixed(1)) : 0,
          teacherRate: entry.tTotal > 0 ? Number(((entry.tPresent / entry.tTotal) * 100).toFixed(1)) : 0,
          present: entry.sPresent,
          absent: entry.sAbsent
        };
      });
  }, [store.attendanceRecords, store.staffAttendance, timeframe]);

  // Overall average attendance from real attendance records
  const avgAttendanceStats = useMemo(() => {
    const records = store.attendanceRecords || [];
    if (records.length === 0) {
      return { avgRate: 0, todayPresent: 0, todayTotal: 0, hasRecords: false };
    }
    const presentAll = records.filter((r: any) =>
      isPresentStatus(r?.status || r?.attendance_status || r?.attendanceStatus)
    ).length;
    const todayKey = new Date().toISOString().slice(0, 10);
    const todayRecs = records.filter(
      (r: any) => String(r?.date || r?.attendance_date || r?.attendanceDate || '').slice(0, 10) === todayKey
    );
    const todayPresent = todayRecs.filter((r: any) =>
      isPresentStatus(r?.status || r?.attendance_status || r?.attendanceStatus)
    ).length;
    return {
      avgRate: Number(((presentAll / records.length) * 100).toFixed(1)),
      todayPresent,
      todayTotal: todayRecs.length,
      hasRecords: true
    };
  }, [store.attendanceRecords]);

  // 2. Grade-wise Attendance Comparison Bar Chart strictly from real records
  const gradeAttendanceData = useMemo(() => {
    const studentGradeById = new Map<string, string>();
    activeStudents.forEach(s => studentGradeById.set(s.id, s.classGrade || 'Unassigned'));

    return gradeList.map(g => {
      const classStudents = activeStudents.filter(s => s.classGrade === g);
      const classStudentIds = new Set(classStudents.map(s => s.id));
      const gradeRecords = (store.attendanceRecords || []).filter((r: any) => {
        const sid = String(r?.studentId || r?.student_id || '');
        const recGrade = String(r?.classGrade || r?.class_grade || studentGradeById.get(sid) || '');
        return classStudentIds.has(sid) || recGrade === g;
      });
      const presentCount = gradeRecords.filter((r: any) =>
        isPresentStatus(r?.status || r?.attendance_status || r?.attendanceStatus)
      ).length;
      const rate = gradeRecords.length > 0 ? Number(((presentCount / gradeRecords.length) * 100).toFixed(1)) : 0;
      return {
        grade: g,
        rate,
        present: presentCount,
        total: classStudents.length
      };
    });
  }, [gradeList, activeStudents, store.attendanceRecords]);

  // 3. Roll Call Status Breakdown Pie strictly from real records
  const rollCallStatusData = useMemo(() => {
    const records = store.attendanceRecords || [];
    let present = 0;
    let late = 0;
    let leave = 0;
    let absent = 0;
    records.forEach((r: any) => {
      const st = String(r?.status || r?.attendance_status || r?.attendanceStatus || '').toLowerCase();
      if (st === 'present') present++;
      else if (st === 'late') late++;
      else if (st === 'leave' || st === 'medical' || st === 'half day' || st === 'half-day') leave++;
      else if (st) absent++;
    });
    const total = present + late + leave + absent;
    const pct = (v: number) => (total > 0 ? Number(((v / total) * 100).toFixed(1)) : 0);
    return [
      { name: 'Present On-Time', value: present, percent: pct(present), color: '#10b981' },
      { name: 'Late Arrival', value: late, percent: pct(late), color: '#f59e0b' },
      { name: 'Medical / Leave', value: leave, percent: pct(leave), color: '#0284c7' },
      { name: 'Unexcused Absent', value: absent, percent: pct(absent), color: '#ef4444' }
    ];
  }, [store.attendanceRecords]);

  // 4. Fee Collections strictly from real store payments & student fee balances
  const feePayments = useMemo(
    () => (Array.isArray(store.feePayments) && store.feePayments.length > 0 ? store.feePayments : (store.payments || [])),
    [store.feePayments, store.payments]
  );
  const realizedCollection = useMemo(() => {
    return feePayments.reduce((acc, p: any) => acc + (Number(p?.paidAmount ?? p?.amount ?? 0) || 0), 0);
  }, [feePayments]);

  const paymentPendingTotal = useMemo(() => {
    return feePayments.reduce((acc, p: any) => acc + (Number(p?.dueAmount ?? 0) || 0), 0);
  }, [feePayments]);

  const studentBalanceTotal = useMemo(() => {
    return activeStudents.reduce((acc, s: any) => acc + Math.max(0, Number(s?.feeBalance ?? s?.fee_balance ?? 0) || 0), 0);
  }, [activeStudents]);

  const pendingDues = Math.max(paymentPendingTotal, studentBalanceTotal);
  const targetCollectionToDate = realizedCollection + pendingDues;
  const collectionEfficiency = targetCollectionToDate > 0
    ? Number(((realizedCollection / targetCollectionToDate) * 100).toFixed(1))
    : 0;

  // 5. Monthly Fee Velocity Data strictly from real payments
  const monthlyFeeTrend = useMemo(() => {
    const byMonth = new Map<string, { label: string; target: number; collected: number }>();
    feePayments.forEach((p: any) => {
      const dateStr = String(p?.date || p?.payment_date || '').slice(0, 7);
      if (!dateStr || !/^\d{4}-\d{2}$/.test(dateStr)) return;
      const d = new Date(`${dateStr}-01T00:00:00`);
      const label = Number.isNaN(d.getTime())
        ? dateStr
        : d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      const entry = byMonth.get(dateStr) || { label, target: 0, collected: 0 };
      const paid = Number(p?.paidAmount ?? p?.amount ?? 0) || 0;
      const due = Number(p?.dueAmount ?? 0) || 0;
      entry.collected += paid;
      entry.target += paid + due;
      byMonth.set(dateStr, entry);
    });

    return [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, entry]) => ({
        month: entry.label,
        target: entry.target,
        collected: entry.collected,
        rate: entry.target > 0 ? Number(((entry.collected / entry.target) * 100).toFixed(1)) : 0
      }));
  }, [feePayments]);

  // 6. Payment Modes Distribution strictly from real payments
  const paymentModesData = useMemo(() => {
    const palette = ['#0ea5e9', '#10b981', '#6366f1', '#f59e0b', '#a855f7', '#14b8a6'];
    const totals = new Map<string, number>();
    feePayments.forEach((p: any) => {
      const mode = String(p?.paymentMode || p?.mode || p?.payment_mode || 'Unspecified').trim() || 'Unspecified';
      const paid = Number(p?.paidAmount ?? p?.amount ?? 0) || 0;
      if (paid > 0) {
        totals.set(mode, (totals.get(mode) || 0) + paid);
      }
    });
    const sum = [...totals.values()].reduce((a, b) => a + b, 0);
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, value], idx) => ({
        name,
        value,
        percent: sum > 0 ? Number(((value / sum) * 100).toFixed(1)) : 0,
        color: palette[idx % palette.length]
      }));
  }, [feePayments]);

  // 7. Fee Heads Distribution strictly from real payments
  const feeHeadsData = useMemo(() => {
    const heads = new Map<string, { collected: number; pending: number }>();
    feePayments.forEach((p: any) => {
      const head = String(p?.category || p?.feeHeadName || p?.feeHead || 'General Fee').trim() || 'General Fee';
      const entry = heads.get(head) || { collected: 0, pending: 0 };
      entry.collected += Number(p?.paidAmount ?? p?.amount ?? 0) || 0;
      entry.pending += Number(p?.dueAmount ?? 0) || 0;
      heads.set(head, entry);
    });
    return [...heads.entries()]
      .sort((a, b) => b[1].collected - a[1].collected)
      .map(([head, vals]) => ({
        head,
        collected: vals.collected,
        pending: vals.pending
      }));
  }, [feePayments]);

  // 8. Class-wise Fee Matrix Table strictly from real students & payments
  const classFeeMatrix = useMemo(() => {
    return gradeList.map(g => {
      const classStudents = activeStudents.filter(s => s.classGrade === g);
      const classStudentIds = new Set(classStudents.map(s => s.id));
      const classAdmNos = new Set(classStudents.map(s => s.admissionNo).filter(Boolean));
      const classPayments = feePayments.filter((p: any) =>
        classStudentIds.has(p?.studentId) ||
        (p?.admissionNo && classAdmNos.has(p.admissionNo)) ||
        p?.classGrade === g
      );
      const collected = classPayments.reduce((acc, p: any) => acc + (Number(p?.paidAmount ?? p?.amount ?? 0) || 0), 0);
      const payDues = classPayments.reduce((acc, p: any) => acc + (Number(p?.dueAmount ?? 0) || 0), 0);
      const stuDues = classStudents.reduce((acc, s: any) => acc + Math.max(0, Number(s?.feeBalance ?? s?.fee_balance ?? 0) || 0), 0);
      const dues = Math.max(payDues, stuDues);
      const demand = collected + dues;
      const colRate = demand > 0 ? Number(((collected / demand) * 100).toFixed(1)) : 0;
      return {
        grade: g,
        scholars: classStudents.length,
        demand,
        collected,
        dues,
        colRate
      };
    });
  }, [gradeList, activeStudents, feePayments]);

  // Client-Side PDF Export Handler
  const handleExportAnalyticsPdf = (autoPrint = false) => {
    setIsExportingPdf(true);
    try {
      const doc = generateOfflineAnalyticsPdf(
        {
          schoolProfile: store.profile,
          totalStudents: totalStudentsCount,
          averageAttendance: avgAttendanceStats.avgRate,
          totalFeesCollected: realizedCollection,
          totalFeesPending: pendingDues,
          collectionRate: collectionEfficiency,
          attendanceByGrade: gradeAttendanceData,
          feesByHead: feeHeadsData,
          monthlyFeeTrend: monthlyFeeTrend
        },
        { autoPrint }
      );

      if (!autoPrint) {
        doc.save(`TEQVERSE_Offline_Analytics_${new Date().toISOString().split('T')[0]}.pdf`);
      }
    } catch (err) {
      console.error('PDF export failed:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="p-2 rounded-xl bg-sky-500/10 text-sky-500 border border-sky-500/20">
                <BarChart3 className="w-5 h-5" />
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                Local-First Offline Analytics Engine
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                100% Offline Cache Active
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-2xl">
              High-resolution visual intelligence for daily roll-call attendance trends and fee revenue recovery. Operating directly from in-memory and local SQLite/IndexedDB storage without external network calls.
            </p>
          </div>

          {/* Timeframe & Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Timeframe filter pills */}
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
              {(['7d', '30d', 'term', 'academic-year'] as Timeframe[]).map(tf => (
                <button
                  key={tf}
                  onClick={() => setTimeframe(tf)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    timeframe === tf
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tf === '7d' ? '7 Days' : tf === '30d' ? '30 Days' : tf === 'term' ? 'Term' : 'Year'}
                </button>
              ))}
            </div>

            {/* Client-Side jsPDF Export Button */}
            <button
              onClick={() => handleExportAnalyticsPdf(false)}
              disabled={isExportingPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              title="Generate vector PDF directly in browser via jsPDF"
            >
              <Download className="w-4 h-4" />
              <span>{isExportingPdf ? 'Generating...' : 'Export PDF'}</span>
            </button>

            {/* Direct Print Button */}
            <button
              onClick={() => handleExportAnalyticsPdf(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shadow-xs transition-colors cursor-pointer"
              title="Print directly via client iframe without server calls"
            >
              <Printer className="w-4 h-4 text-slate-400" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4 Primary KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Attendance Rate */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Avg School Attendance
            </span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <CalendarCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {avgAttendanceStats.hasRecords ? `${avgAttendanceStats.avgRate}%` : '—'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {avgAttendanceStats.todayTotal > 0
              ? `${avgAttendanceStats.todayPresent} of ${avgAttendanceStats.todayTotal} marked present today`
              : totalStudentsCount > 0
                ? `No attendance marked today (${totalStudentsCount} active scholars)`
                : 'No students or attendance records yet'}
          </p>
        </div>

        {/* KPI 2: Realized Fee Revenue */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Fees Realized To Date
            </span>
            <div className="p-2 rounded-xl bg-sky-500/10 text-sky-400 border border-sky-500/20">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              ₹ {(realizedCollection / 100000).toFixed(2)} Lakh
            </span>
            <span className="text-xs font-bold text-sky-500">
              {collectionEfficiency}%
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Target demand: ₹ {(targetCollectionToDate / 100000).toFixed(2)} Lakh (Term 2)
          </p>
        </div>

        {/* KPI 3: Outstanding Dues */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Outstanding Fee Dues
            </span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              ₹ {(pendingDues / 100000).toFixed(2)} Lakh
            </span>
            <span className="text-xs font-bold text-amber-500">
              {targetCollectionToDate > 0 ? `${(100 - collectionEfficiency).toFixed(1)}% due` : '0.0% due'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Across {activeStudents.filter((s: any) => Number(s?.feeBalance ?? s?.fee_balance ?? 0) > 0).length || feePayments.filter((p: any) => Number(p?.dueAmount || 0) > 0).length} pending accounts
          </p>
        </div>

        {/* KPI 4: Teacher-to-Scholar Ratio */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Teacher-to-Scholar Ratio
            </span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {teacherCount > 0 ? `1 : ${(totalStudentsCount / teacherCount).toFixed(1)}` : '—'}
            </span>
            {teacherCount > 0 && (
              <span className="text-xs font-bold text-purple-400 px-1.5 py-0.5 rounded bg-purple-500/15">
                {totalStudentsCount / teacherCount <= 25 ? 'RTE Compliant' : 'High Ratio'}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {teacherCount} faculty members for {totalStudentsCount} scholars
          </p>
        </div>
      </div>

      {/* Section 1: ATTENDANCE TRENDS (Area & Line Recharts) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Attendance Velocity Area Chart */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-500" />
                Attendance Velocity & Roll-Call Trajectory
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Daily student attendance percentage vs faculty attendance with 85% statutory guideline
              </p>
            </div>
            <button
              onClick={() => onNavigate('attendance')}
              className="text-xs font-bold text-sky-500 hover:text-sky-400 cursor-pointer flex items-center gap-1"
            >
              <span>Roll-Call Sheet</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-64 sm:h-72 w-full mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendanceTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="studentGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="teacherGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0284c7" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#0284c7" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} />
                <XAxis dataKey="label" stroke={isDark ? '#94a3b8' : '#64748b'} fontSize={11} />
                <YAxis domain={[0, 100]} stroke={isDark ? '#94a3b8' : '#64748b'} fontSize={11} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#cbd5e1',
                    borderRadius: '12px',
                    fontSize: '12px'
                  }}
                  formatter={(val: any, name: any) => [`${val}%`, name === 'studentRate' ? 'Students' : 'Teachers']}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                <ReferenceLine y={85} stroke="#ef4444" strokeDasharray="4 4" label={{ value: '85% Minimum Pass', fill: '#ef4444', fontSize: 10 }} />
                <Area type="monotone" dataKey="studentRate" name="Student Attendance %" stroke="#10b981" strokeWidth={2.5} fillOpacity={1} fill="url(#studentGradient)" />
                <Area type="monotone" dataKey="teacherRate" name="Faculty Attendance %" stroke="#0284c7" strokeWidth={2} fillOpacity={1} fill="url(#teacherGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Roll-Call Status Distribution Donut */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
              <PieChartIcon className="w-4 h-4 text-sky-500" />
              Daily Status Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Roll call distribution for today across all classes
            </p>

            <div className="h-48 w-full mt-2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={rollCallStatusData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {rollCallStatusData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#cbd5e1',
                      borderRadius: '12px',
                      fontSize: '11px'
                    }}
                    formatter={(val: any, name: any) => [`${val} scholars`, name]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Custom status legend list */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            {rollCallStatusData.map((s, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="truncate text-slate-600 dark:text-slate-400">{s.name}:</span>
                <span className="font-bold text-slate-900 dark:text-white">{s.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Grade-wise Attendance Comparison Bar Chart */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-purple-500" />
              Class-by-Class Attendance Rates
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Benchmarked across all enrolled standards
            </p>
          </div>
        </div>

        <div className="h-60 w-full mt-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={gradeAttendanceData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} />
              <XAxis dataKey="grade" stroke={isDark ? '#94a3b8' : '#64748b'} fontSize={11} />
              <YAxis domain={[85, 100]} stroke={isDark ? '#94a3b8' : '#64748b'} fontSize={11} unit="%" />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? '#0f172a' : '#ffffff',
                  borderColor: isDark ? '#334155' : '#cbd5e1',
                  borderRadius: '12px',
                  fontSize: '11px'
                }}
                formatter={(val: any) => [`${val}% attendance`, 'Rate']}
              />
              <Bar dataKey="rate" name="Attendance %" fill="#0284c7" radius={[6, 6, 0, 0]}>
                {gradeAttendanceData.map((entry, index) => (
                  <Cell
                    key={`bar-${index}`}
                    fill={entry.rate >= 96 ? '#10b981' : entry.rate >= 94 ? '#0284c7' : '#f59e0b'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Section 2: FEE COLLECTION RECOVERY & STATUS (Composed & Pie Recharts) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Fee Collection Velocity (Composed Target vs Realized) */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-sky-500" />
                Monthly Revenue Velocity (Target vs Realized)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Comparing scheduled collection demand against actual receipts cleared
              </p>
            </div>
            <button
              onClick={() => onNavigate('fees')}
              className="text-xs font-bold text-sky-500 hover:text-sky-400 cursor-pointer flex items-center gap-1"
            >
              <span>Fee Register</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-64 sm:h-72 w-full mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlyFeeTrend} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} />
                <XAxis dataKey="month" stroke={isDark ? '#94a3b8' : '#64748b'} fontSize={11} />
                <YAxis
                  yAxisId="left"
                  stroke={isDark ? '#94a3b8' : '#64748b'}
                  fontSize={10}
                  tickFormatter={(val: number) => `₹ ${(val / 100000).toFixed(1)}L`}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[70, 100]}
                  stroke={isDark ? '#94a3b8' : '#64748b'}
                  fontSize={10}
                  unit="%"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#cbd5e1',
                    borderRadius: '12px',
                    fontSize: '11px'
                  }}
                  formatter={(val: any, name: any) => [
                    name === 'rate' ? `${val}%` : `₹ ${Number(val).toLocaleString('en-IN')}`,
                    name === 'target' ? 'Target' : name === 'collected' ? 'Realized' : 'Efficiency'
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                <Bar yAxisId="left" dataKey="target" name="Target Demand" fill={isDark ? '#334155' : '#cbd5e1'} radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="collected" name="Realized Receipts" fill="#0284c7" radius={[4, 4, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="rate" name="Recovery %" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Payment Modes Distribution Donut */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
              <PieChartIcon className="w-4 h-4 text-emerald-500" />
              Receipt Channel Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Distribution of incoming fee payments by channel
            </p>

            <div className="h-48 w-full mt-2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paymentModesData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={75}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {paymentModesData.map((entry, index) => (
                      <Cell key={`mode-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#cbd5e1',
                      borderRadius: '12px',
                      fontSize: '11px'
                    }}
                    formatter={(val: any, name: any) => [`₹ ${Number(val).toLocaleString('en-IN')}`, name]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
            {paymentModesData.map((m, idx) => (
              <div key={idx} className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                  <span className="text-slate-600 dark:text-slate-400 truncate">{m.name}</span>
                </div>
                <div className="flex items-center gap-2 font-mono font-bold text-slate-900 dark:text-white">
                  <span>{m.percent}%</span>
                  <span className="text-[10px] text-slate-400 font-normal">
                    (₹{(m.value / 100000).toFixed(1)}L)
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Class-by-Class Fee Collection Matrix Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-500" />
              Class-Wise Fee Recovery & Defaulter Audit
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Live breakdown of scheduled demand, cleared payments, and pending dues per class
            </p>
          </div>
        </div>

        <div className="overflow-x-auto mt-3">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase">
                <th className="py-2.5 px-3">Class / Grade</th>
                <th className="py-2.5 px-3">Enrolled</th>
                <th className="py-2.5 px-3">Scheduled Demand</th>
                <th className="py-2.5 px-3">Realized Collection</th>
                <th className="py-2.5 px-3">Outstanding Dues</th>
                <th className="py-2.5 px-3">Recovery Progress</th>
                <th className="py-2.5 px-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {classFeeMatrix.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                  <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                    {row.grade}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                    {row.scholars} scholars
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
                    ₹ {row.demand.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    ₹ {row.collected.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 font-mono font-bold text-amber-600 dark:text-amber-400">
                    ₹ {row.dues.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 w-40">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${row.colRate}%`,
                            backgroundColor: row.colRate >= 95 ? '#10b981' : row.colRate >= 90 ? '#0284c7' : '#f59e0b'
                          }}
                        />
                      </div>
                      <span className="font-mono font-bold text-[11px] text-slate-700 dark:text-slate-300">
                        {row.colRate}%
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        row.colRate >= 95
                          ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                          : row.colRate >= 90
                          ? 'bg-sky-500/15 text-sky-500 border border-sky-500/30'
                          : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                      }`}
                    >
                      {row.colRate >= 95 ? 'Excellent' : row.colRate >= 90 ? 'Healthy' : 'Action Required'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
