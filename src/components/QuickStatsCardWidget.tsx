import React, { useMemo, useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  AreaChart,
  Area,
  Line,
  CartesianGrid
} from 'recharts';
import {
  CreditCard,
  CalendarCheck,
  Calendar,
  ArrowUpRight,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  Sparkles,
  Award,
  ChevronRight,
  Zap,
  Users
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { useTheme } from '../context/ThemeContext';
import { apiClient } from '../services/apiClient';

interface QuickStatsCardWidgetProps {
  store: SchoolStoreData;
  onNavigate: (tab: any) => void;
}

export const QuickStatsCardWidget: React.FC<QuickStatsCardWidgetProps> = ({
  store,
  onNavigate
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // Financial KPIs are sourced only from the tenant-scoped PostgreSQL fee ledger.
  // Never infer assessed fees by summing payment rows: that can double-count installments
  // and cannot represent unpaid invoices that have no payment row yet.
  const [feeSummary, setFeeSummary] = useState<{
    assessed: number;
    collected: number;
    outstanding: number;
    realizationRate: number;
    source: string;
  } | null>(null);
  const [feeSummaryStatus, setFeeSummaryStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    let active = true;
    setFeeSummaryStatus('loading');
    apiClient.get<any>('/api/v1/fees/ledger/summary').then(response => {
      if (!active) return;
      const data = response.data;
      if (
        response.status === 200 &&
        data?.source === 'postgresql_fee_invoices_and_payment_allocations' &&
        Number.isFinite(Number(data.assessed)) &&
        Number.isFinite(Number(data.collected)) &&
        Number.isFinite(Number(data.outstanding))
      ) {
        setFeeSummary({
          assessed: Number(data.assessed),
          collected: Number(data.collected),
          outstanding: Number(data.outstanding),
          realizationRate: Number(data.realizationRate || 0),
          source: data.source
        });
        setFeeSummaryStatus('ready');
      } else {
        setFeeSummary(null);
        setFeeSummaryStatus('unavailable');
      }
    }).catch(() => {
      if (active) {
        setFeeSummary(null);
        setFeeSummaryStatus('unavailable');
      }
    });
    return () => { active = false; };
  }, [store.profile?.academicYear]);

  const totalFeesCollected = feeSummary?.collected ?? 0;
  const totalFeesPending = feeSummary?.outstanding ?? 0;
  const totalFeesDemanded = feeSummary?.assessed ?? 0;
  const realizationRate = feeSummary?.realizationRate ?? 0;
  const pendingDefaultersCount = 0;
  const feeChartData = useMemo(() => [
    { name: 'Collected', value: totalFeesCollected, color: '#10b981' },
    { name: 'Pending Dues', value: totalFeesPending, color: '#f59e0b' }
  ], [totalFeesCollected, totalFeesPending]);

  // 2. DYNAMIC ATTENDANCE & TEACHER-STUDENT RATIO COMPUTATIONS
  const totalStudents = store.students.length;
  const activeStudents = store.students.filter(s => s.status === 'Active').length;

  const teachingStaff = useMemo(() => {
    const list = (store.staff || []).filter(s =>
      s.role === 'Teacher' ||
      (s.department && s.department.toLowerCase().includes('teach')) ||
      (s.designation && s.designation.toLowerCase().includes('teach'))
    );
    return list.length > 0 ? list : (store.staff || []).length > 0 ? store.staff : [];
  }, [store.staff]);

  const teacherCount = teachingStaff.length;
  const teacherStudentRatio = teacherCount > 0 ? (activeStudents / teacherCount).toFixed(1) : '—';
  const todayKey = new Date().toISOString().slice(0, 10);
  const todayStudentRows = (store.attendanceRecords || []).filter((row: any) => String(row.date || row.attendance_date || row.attendanceDate || '').slice(0, 10) === todayKey);
  const todayStaffRows = (store.staffAttendance || []).filter((row: any) => String(row.date || row.attendance_date || row.attendanceDate || '').slice(0, 10) === todayKey);
  const presentCount = todayStudentRows.filter((row: any) => ['present','late','half day','half-day'].includes(String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase())).length;
  const absentCount = todayStudentRows.filter((row: any) => String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase() === 'absent').length;
  const lateCount = todayStudentRows.filter((row: any) => String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase() === 'late').length;
  const attendanceRate = todayStudentRows.length ? Number((presentCount / todayStudentRows.length * 100).toFixed(1)) : 0;

  // Only recorded attendance is charted. Empty days remain absent rather than being simulated.
  const attendanceTrendData = useMemo(() => {
    const isPresent = (row: any) =>
      ['present', 'late', 'half day', 'half-day'].includes(
        String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase()
      );
    const byDate = new Map<string, { sTotal: number; sPresent: number; tTotal: number; tPresent: number }>();
    for (const row of store.attendanceRecords || []) {
      const date = String((row as any).date || (row as any).attendance_date || (row as any).attendanceDate || '').slice(0, 10);
      if (!date) continue;
      const entry = byDate.get(date) || { sTotal: 0, sPresent: 0, tTotal: 0, tPresent: 0 };
      entry.sTotal += 1;
      if (isPresent(row)) entry.sPresent += 1;
      byDate.set(date, entry);
    }
    for (const row of store.staffAttendance || []) {
      const date = String((row as any).date || (row as any).attendance_date || (row as any).attendanceDate || '').slice(0, 10);
      if (!date) continue;
      const entry = byDate.get(date) || { sTotal: 0, sPresent: 0, tTotal: 0, tPresent: 0 };
      entry.tTotal += 1;
      if (isPresent(row)) entry.tPresent += 1;
      byDate.set(date, entry);
    }
    return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-5).map(([date, value]) => ({
      day: new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short' }),
      rate: value.sTotal > 0 ? Number(((value.sPresent / value.sTotal) * 100).toFixed(1)) : 0,
      teacherRate: value.tTotal > 0 ? Number(((value.tPresent / value.tTotal) * 100).toFixed(1)) : 0,
      ratio: value.tPresent > 0 ? Number((value.sPresent / value.tPresent).toFixed(1)) : 0,
      present: value.sPresent
    }));
  }, [store.attendanceRecords, store.staffAttendance]);

  // 3. UPCOMING EVENTS & EXAMINATIONS COMPUTATIONS
  const upcomingEventsList = useMemo(() => {
    const events = (store.events || []).map(e => ({
      id: e.id,
      title: e.title,
      date: e.date,
      category: e.category,
      type: 'Event'
    }));

    const exams = (store.exams || []).map(ex => ({
      id: ex.id,
      title: ex.name,
      date: ex.startDate,
      category: 'Exams',
      type: 'Exam'
    }));

    const meetings = (store.meetings || []).map(m => ({
      id: m.id,
      title: m.title,
      date: m.date,
      category: 'PTM / Meeting',
      type: 'Meeting'
    }));

    // API/imported records can omit dates. Normalize before comparing so one
    // incomplete event, exam, or meeting cannot crash the entire dashboard.
    return [...events, ...exams, ...meetings].sort((a, b) => {
      const dateA = typeof a.date === 'string' ? a.date : '';
      const dateB = typeof b.date === 'string' ? b.date : '';

      // Keep records without a usable date after dated records.
      if (!dateA && dateB) return 1;
      if (dateA && !dateB) return -1;
      return dateA.localeCompare(dateB);
    });
  }, [store.events, store.exams, store.meetings]);

  const totalUpcomingCount = upcomingEventsList.length;

  // Category distribution for Events Recharts BarChart (strictly from real records)
  const eventDistributionData = useMemo(() => {
    const sportsCount = (store.events || []).filter((e: any) =>
      String(e?.category || e?.title || '').toLowerCase().includes('sport')
    ).length;
    return [
      { name: 'Exams', count: store.exams?.length || 0, fill: '#38bdf8' },
      { name: 'Events', count: store.events?.length || 0, fill: '#a855f7' },
      { name: 'Meetings', count: store.meetings?.length || 0, fill: '#f43f5e' },
      { name: 'Sports', count: sportsCount, fill: '#10b981' }
    ];
  }, [store.exams, store.events, store.meetings]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-sky-500 animate-ping" />
          <h3 className={`text-xs font-black uppercase tracking-wider font-['Outfit'] ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Operational Quick Stats
          </h3>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-400 border border-sky-500/20">
            Realtime Analytics
          </span>
        </div>
        <span className={`text-[11px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          Live Telemetry • Term 1
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* CARD 1: PENDING FEES REALIZATION */}
        <div
          onClick={() => onNavigate('fees')}
          className={`border rounded-2xl p-4.5 transition-all cursor-pointer group relative overflow-hidden flex flex-col justify-between shadow-xs hover:scale-[1.01] ${
            isDark
              ? 'bg-[#031124] border-slate-800 hover:border-amber-500/50 hover:shadow-amber-500/5'
              : 'bg-white border-slate-200 hover:border-amber-500/50 hover:shadow-md'
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <CreditCard className="w-4 h-4" />
                </div>
                <div>
                  <h4 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    Pending Fees Realization
                  </h4>
                  <span className="text-[10px] text-amber-500 font-bold">
                    {feeSummaryStatus === 'loading' ? 'Loading ledger…' : feeSummaryStatus === 'ready' ? 'Verified PostgreSQL ledger' : 'Ledger unavailable'}
                  </span>
                </div>
              </div>
              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> {realizationRate}% Paid
              </span>
            </div>

            {/* Main Stats Display */}
            <div className="flex items-end justify-between pt-1">
              <div>
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Total Outstanding Dues
                </div>
                <div className="text-2xl font-black text-amber-500 font-['Outfit'] tracking-tight">
                  {feeSummaryStatus === 'ready' ? `₹${totalFeesPending.toLocaleString()}` : '—'}
                </div>
                <div className={`text-[10.5px] ${isDark ? 'text-slate-400' : 'text-slate-600'} mt-0.5`}>
                  Realized: <strong className="text-emerald-500">{feeSummaryStatus === 'ready' ? `₹${totalFeesCollected.toLocaleString()}` : '—'}</strong>
                </div>
              </div>

              {/* Render a financial chart only after authoritative ledger reconciliation. */}
              <div className="w-20 h-20 shrink-0 relative flex items-center justify-center">
                {feeSummaryStatus === 'ready' && totalFeesDemanded > 0 ? (
                  <>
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
                        <Pie data={feeChartData} cx="50%" cy="50%" innerRadius={22} outerRadius={36} paddingAngle={3} dataKey="value">
                          {feeChartData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} />)}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <span className="text-[10px] font-black text-emerald-400 font-mono">{realizationRate}%</span>
                    </div>
                  </>
                ) : (
                  <div className="text-center text-[9px] leading-tight text-slate-400 px-1">
                    {feeSummaryStatus === 'loading' ? 'Loading' : feeSummaryStatus === 'ready' ? 'No fee data' : 'Unavailable'}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className={`pt-3 mt-3 border-t flex items-center justify-between text-xs font-bold ${
            isDark ? 'border-slate-800/80 text-amber-400 group-hover:text-amber-300' : 'border-slate-100 text-amber-600 group-hover:text-amber-700'
          }`}>
            <span>Collect Pending Fees</span>
            <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </div>
        </div>

        {/* CARD 2: DAILY ATTENDANCE & TEACHER-STUDENT RATIO */}
        <div
          onClick={() => onNavigate('attendance')}
          className={`border rounded-2xl p-4.5 transition-all cursor-pointer group relative overflow-hidden flex flex-col justify-between shadow-xs hover:scale-[1.01] ${
            isDark
              ? 'bg-[#031124] border-slate-800 hover:border-emerald-500/50 hover:shadow-emerald-500/5'
              : 'bg-white border-slate-200 hover:border-emerald-500/50 hover:shadow-md'
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <CalendarCheck className="w-4 h-4" />
                </div>
                <div>
                  <h4 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    Attendance &amp; T:S Ratio
                  </h4>
                  <span className="text-[10px] text-emerald-400 font-bold">
                    Biometric &amp; Faculty Ratio
                  </span>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 font-mono">
                <CheckCircle2 className="w-3 h-3" /> 1 : {teacherStudentRatio} Ratio
              </span>
            </div>

            {/* Main Stats Display */}
            <div className="flex items-end justify-between pt-1">
              <div>
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Today's Scholar Presence
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black text-emerald-400 font-['Outfit'] tracking-tight">
                    {attendanceRate}%
                  </span>
                  <span className="text-[11px] font-bold font-mono text-purple-400">
                    1 : {teacherStudentRatio} T:S
                  </span>
                </div>
                <div className="text-[10.5px] space-x-1.5 mt-0.5">
                  <span className="text-emerald-500 font-semibold">{presentCount} Present</span>
                  <span className="text-slate-400">•</span>
                  <span className="text-sky-400 font-semibold">{teacherCount} Teachers</span>
                </div>
              </div>

              {/* Mini Recharts Area + Line Sparkline */}
              <div className="w-24 h-16 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={attendanceTrendData} margin={{ top: 5, right: 0, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="attendGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.6}/>
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.0}/>
                      </linearGradient>
                    </defs>
                    <Tooltip
                      formatter={(val: any, name: any) => {
                        if (name === 'rate') return [`${val}%`, 'Students'];
                        if (name === 'teacherRate') return [`${val}%`, 'Teachers'];
                        return [val, name];
                      }}
                      contentStyle={{
                        backgroundColor: isDark ? '#041226' : '#ffffff',
                        borderColor: isDark ? '#1e293b' : '#cbd5e1',
                        borderRadius: '8px',
                        fontSize: '10px'
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="rate"
                      stroke="#10b981"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#attendGradient)"
                    />
                    <Line
                      type="monotone"
                      dataKey="teacherRate"
                      stroke="#0ea5e9"
                      strokeWidth={1.5}
                      dot={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className={`pt-3 mt-3 border-t flex items-center justify-between text-xs font-bold ${
            isDark ? 'border-slate-800/80 text-emerald-400 group-hover:text-emerald-300' : 'border-slate-100 text-emerald-600 group-hover:text-emerald-700'
          }`}>
            <span>Roll Call &amp; Faculty Ratio</span>
            <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </div>
        </div>

        {/* CARD 3: UPCOMING EVENTS & MILESTONES */}
        <div
          onClick={() => onNavigate('events')}
          className={`border rounded-2xl p-4.5 transition-all cursor-pointer group relative overflow-hidden flex flex-col justify-between shadow-xs hover:scale-[1.01] ${
            isDark
              ? 'bg-[#031124] border-slate-800 hover:border-purple-500/50 hover:shadow-purple-500/5'
              : 'bg-white border-slate-200 hover:border-purple-500/50 hover:shadow-md'
          }`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <h4 className={`text-xs font-black uppercase tracking-wider ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    Upcoming Events & Exams
                  </h4>
                  <span className="text-[10px] text-purple-400 font-bold">
                    Next 30 Days Milestones
                  </span>
                </div>
              </div>
              <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-400 border border-purple-500/30 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> {totalUpcomingCount} Scheduled
              </span>
            </div>

            {/* Main Stats Display */}
            <div className="flex items-end justify-between pt-1">
              <div>
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Upcoming Milestones
                </div>
                <div className="text-2xl font-black text-purple-400 font-['Outfit'] tracking-tight">
                  {totalUpcomingCount} <span className={`text-xs font-normal font-sans ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Events</span>
                </div>
                <div className="text-[10.5px] text-slate-400 truncate max-w-[150px] mt-0.5">
                  {upcomingEventsList[0]?.title || 'No upcoming events scheduled'}
                </div>
              </div>

              {/* Mini Recharts BarChart */}
              <div className="w-24 h-16 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={eventDistributionData} margin={{ top: 5, right: 2, left: 2, bottom: 0 }}>
                    <Tooltip
                      formatter={(val: any) => [val, 'Count']}
                      contentStyle={{
                        backgroundColor: isDark ? '#041226' : '#ffffff',
                        borderColor: isDark ? '#1e293b' : '#cbd5e1',
                        borderRadius: '8px',
                        fontSize: '10px'
                      }}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className={`pt-3 mt-3 border-t flex items-center justify-between text-xs font-bold ${
            isDark ? 'border-slate-800/80 text-purple-400 group-hover:text-purple-300' : 'border-slate-100 text-purple-600 group-hover:text-purple-700'
          }`}>
            <span>View All Events & Exams</span>
            <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </div>
        </div>
      </div>
    </div>
  );
};
