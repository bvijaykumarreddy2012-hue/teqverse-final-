import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine
} from 'recharts';
import {
  Users,
  GraduationCap,
  CalendarCheck,
  TrendingUp,
  CheckCircle2,
  ArrowUpRight,
  Sparkles,
  BarChart3,
  Activity,
  Layers,
  Calendar,
  CalendarRange,
  Clock,
  Filter,
  ChevronDown
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { useTheme } from '../context/ThemeContext';
import { NavItemKey } from './Sidebar';

interface AttendanceRatioTrendCardProps {
  store: SchoolStoreData;
  onNavigate: (tab: NavItemKey) => void;
  className?: string;
}

type ViewMode = 'combined' | 'attendance' | 'ratio';
export type TimeframeMode = '7d' | 'monthly' | 'term';

export const AttendanceRatioTrendCard: React.FC<AttendanceRatioTrendCardProps> = ({
  store,
  onNavigate,
  className = ''
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [viewMode, setViewMode] = useState<ViewMode>('combined');
  const [timeframe, setTimeframe] = useState<TimeframeMode>('7d');

  // Compute baseline numbers from store
  const totalStudents = store.students.length;
  const activeStudents = store.students.filter(s => s.status === 'Active').length;

  const allStaff = store.staff || [];
  const teachingStaff = useMemo(() => {
    const list = allStaff.filter(s =>
      s.role === 'Teacher' ||
      (s.department && s.department.toLowerCase().includes('teach')) ||
      (s.designation && s.designation.toLowerCase().includes('teach'))
    );
    return list.length > 0 ? list : allStaff.length > 0 ? allStaff : [];
  }, [allStaff]);

  const teacherCount = teachingStaff.length;
  const currentRatioNumber = teacherCount > 0 ? Number((activeStudents / teacherCount).toFixed(1)) : 0;
  const benchmarkRatio = 25;
  const todayKey = new Date().toISOString().slice(0,10);
  const todayRows = (store.attendanceRecords || []).filter((row: any) => String(row.date || row.attendance_date || row.attendanceDate || '').slice(0,10) === todayKey);
  const todayPresent = todayRows.filter((row: any) => ['present','late','half day','half-day'].includes(String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase())).length;
  const todayRate = todayRows.length ? Number((todayPresent / todayRows.length * 100).toFixed(1)) : 0;
  const todayStaffRows = (store.staffAttendance || []).filter((row: any) => String(row.date || row.attendance_date || row.attendanceDate || '').slice(0,10) === todayKey);
  const todayStaffPresent = todayStaffRows.filter((row: any) => ['present','late','half day','half-day'].includes(String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase())).length;
  const todayStaffRate = todayStaffRows.length ? Number((todayStaffPresent / todayStaffRows.length * 100).toFixed(1)) : 0;
  const trendData = useMemo(() => {
    const now = new Date();
    const days = timeframe === '7d' ? 7 : timeframe === 'monthly' ? 30 : 90;
    const cutoff = new Date(now);
    cutoff.setDate(cutoff.getDate() - days + 1);
    const isPresentStatus = (row: any) =>
      ['present', 'late', 'half day', 'half-day'].includes(
        String(row.status || row.attendance_status || row.attendanceStatus || '').toLowerCase()
      );
    const byDate = new Map<string, { sTotal: number; sPresent: number; tTotal: number; tPresent: number }>();

    for (const row of store.attendanceRecords || []) {
      const dateText = String((row as any).date || (row as any).attendance_date || (row as any).attendanceDate || '').slice(0, 10);
      if (!dateText) continue;
      const date = new Date(dateText + 'T00:00:00');
      if (Number.isNaN(date.getTime()) || date < cutoff || date > now) continue;
      const item = byDate.get(dateText) || { sTotal: 0, sPresent: 0, tTotal: 0, tPresent: 0 };
      item.sTotal += 1;
      if (isPresentStatus(row)) item.sPresent += 1;
      byDate.set(dateText, item);
    }

    for (const row of store.staffAttendance || []) {
      const dateText = String((row as any).date || (row as any).attendance_date || (row as any).attendanceDate || '').slice(0, 10);
      if (!dateText) continue;
      const date = new Date(dateText + 'T00:00:00');
      if (Number.isNaN(date.getTime()) || date < cutoff || date > now) continue;
      const item = byDate.get(dateText) || { sTotal: 0, sPresent: 0, tTotal: 0, tPresent: 0 };
      item.tTotal += 1;
      if (isPresentStatus(row)) item.tPresent += 1;
      byDate.set(dateText, item);
    }

    return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, item]) => {
      const studentRate = item.sTotal > 0 ? Number(((item.sPresent / item.sTotal) * 100).toFixed(1)) : 0;
      const teacherRate = item.tTotal > 0 ? Number(((item.tPresent / item.tTotal) * 100).toFixed(1)) : 0;
      const ratio = item.tPresent > 0 ? Number((item.sPresent / item.tPresent).toFixed(1)) : 0;
      return {
        day: new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short' }),
        date,
        studentRate,
        teacherRate,
        sPresent: item.sPresent,
        tPresent: item.tPresent,
        ratio,
        benchmark: benchmarkRatio,
        label: date
      };
    });
  }, [store.attendanceRecords, store.staffAttendance, timeframe]);


  // Aggregate averages for current active timeframe dataset
  const timeframeSummary = useMemo(() => {
    if (trendData.length === 0) return { avgStudentRate: 0, avgTeacherRate: 0, avgRatio: currentRatioNumber };
    const sumStudent = trendData.reduce((acc, curr) => acc + curr.studentRate, 0);
    const sumTeacher = trendData.reduce((acc, curr) => acc + curr.teacherRate, 0);
    const sumRatio = trendData.reduce((acc, curr) => acc + curr.ratio, 0);
    return {
      avgStudentRate: Number((sumStudent / trendData.length).toFixed(1)),
      avgTeacherRate: Number((sumTeacher / trendData.length).toFixed(1)),
      avgRatio: Number((sumRatio / trendData.length).toFixed(1))
    };
  }, [trendData, currentRatioNumber]);

  // Status assessment
  const isRatioOptimal = currentRatioNumber <= benchmarkRatio;

  return (
    <div
      className={`rounded-2xl border transition-all duration-200 overflow-hidden shadow-xs ${
        isDark
          ? 'bg-[#031124] border-slate-800 text-slate-100 hover:border-sky-500/30'
          : 'bg-white border-slate-200 text-slate-900 hover:border-sky-300 hover:shadow-md'
      } ${className}`}
    >
      {/* Top Header Strip */}
      <div className={`p-4 sm:p-5 border-b flex flex-col md:flex-row md:items-center justify-between gap-4 ${
        isDark ? 'border-slate-800/80 bg-slate-900/40' : 'border-slate-100 bg-slate-50/60'
      }`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-teal-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0 shadow-inner">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className={`text-base font-black font-['Outfit'] tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Daily Attendance &amp; Teacher-Student Ratio Analytics
              </h3>
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                isRatioOptimal
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
              }`}>
                {isRatioOptimal ? 'RTE Compliant (1:25 Optimal)' : 'High Density'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span>Biometric student presence correlated with teaching faculty coverage</span>
              <span className="text-slate-400">•</span>
              <span className="font-bold text-emerald-500 dark:text-emerald-400">
                Timeframe: {timeframe === '7d' ? 'Last 7 Days (Daily)' : timeframe === 'monthly' ? 'Monthly (4-Week Aggregated)' : 'Term-wise (Academic Terms)'}
              </span>
            </p>
          </div>
        </div>

        {/* Action Controls, Dropdown & View Mode Filter */}
        <div className="flex items-center gap-2 flex-wrap self-end md:self-auto">
          {/* Timeframe Dropdown Select Selector */}
          <div className="relative inline-flex items-center">
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all shadow-xs ${
              isDark ? 'bg-slate-900/90 border-slate-700 text-slate-200' : 'bg-white border-slate-300 text-slate-800'
            }`}>
              <CalendarRange className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as TimeframeMode)}
                className="bg-transparent font-bold text-xs cursor-pointer focus:outline-none appearance-none pr-4"
                aria-label="Filter Attendance Trend Timeframe"
              >
                <option value="7d" className={isDark ? 'bg-slate-900 text-slate-200' : 'bg-white text-slate-900'}>
                  Last 7 Days
                </option>
                <option value="monthly" className={isDark ? 'bg-slate-900 text-slate-200' : 'bg-white text-slate-900'}>
                  Monthly
                </option>
                <option value="term" className={isDark ? 'bg-slate-900 text-slate-200' : 'bg-white text-slate-900'}>
                  Term-wise
                </option>
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 -ml-3 pointer-events-none" />
            </div>
          </div>

          {/* Timeframe Segmented Toggle Buttons */}
          <div className={`hidden sm:inline-flex p-1 rounded-xl border text-xs font-bold ${
            isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200'
          }`}>
            <button
              onClick={() => setTimeframe('7d')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                timeframe === '7d'
                  ? 'bg-emerald-500 text-white shadow-xs'
                  : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Last 7 Days
            </button>
            <button
              onClick={() => setTimeframe('monthly')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                timeframe === 'monthly'
                  ? 'bg-emerald-500 text-white shadow-xs'
                  : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly
            </button>
            <button
              onClick={() => setTimeframe('term')}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                timeframe === 'term'
                  ? 'bg-emerald-500 text-white shadow-xs'
                  : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Term-wise
            </button>
          </div>

          {/* View Mode Toggle */}
          <div className={`inline-flex p-1 rounded-xl border text-xs font-bold ${
            isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200'
          }`}>
            <button
              onClick={() => setViewMode('combined')}
              className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer ${
                viewMode === 'combined'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Combined Trend & Ratio"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Combined</span>
            </button>
            <button
              onClick={() => setViewMode('attendance')}
              className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer ${
                viewMode === 'attendance'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Attendance Percentage Trends"
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              <span>Attendance %</span>
            </button>
            <button
              onClick={() => setViewMode('ratio')}
              className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer ${
                viewMode === 'ratio'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Teacher-to-Student Ratio"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>T-S Ratio</span>
            </button>
          </div>

          <button
            onClick={() => onNavigate('attendance')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>Roll Call</span>
          </button>
        </div>
      </div>

      {/* KPI Metric Highlights Strip */}
      <div className={`grid grid-cols-2 lg:grid-cols-4 gap-3 p-4 sm:p-5 border-b ${
        isDark ? 'border-slate-800/80 bg-slate-900/20' : 'border-slate-100 bg-slate-50/40'
      }`}>
        {/* KPI 1: Active Teacher-Student Ratio */}
        <div className={`p-3.5 rounded-xl border transition-all ${
          isDark ? 'bg-[#04142b] border-slate-800/80' : 'bg-white border-slate-200/80'
        }`}>
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Active T:S Ratio
            </span>
            <Users className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <div className="text-2xl font-black font-['Outfit'] text-sky-400 tracking-tight">
              1 : {currentRatioNumber}
            </div>
            <span className="text-[10px] text-slate-400 font-bold">
              ({teacherCount}T : {activeStudents}S)
            </span>
          </div>
          <div className="text-[10.5px] text-emerald-500 font-semibold mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> RTE Bench: 1 : {benchmarkRatio}
          </div>
        </div>

        {/* KPI 2: Today's Effective Ratio */}
        <div className={`p-3.5 rounded-xl border transition-all ${
          isDark ? 'bg-[#04142b] border-slate-800/80' : 'bg-white border-slate-200/80'
        }`}>
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Today's Effective Ratio
            </span>
            <Activity className="w-3.5 h-3.5 text-purple-400" />
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <div className="text-2xl font-black font-['Outfit'] text-purple-400 tracking-tight">
              1 : {teacherCount > 0 ? (activeStudents / teacherCount).toFixed(1) : '—'}
            </div>
            <span className="text-[10px] text-slate-400 font-bold">
              On-Campus
            </span>
          </div>
          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1">
            {todayPresent} Students / {todayStaffPresent} Faculty
          </div>
        </div>

        {/* KPI 3: Today's Student Attendance Rate */}
        <div className={`p-3.5 rounded-xl border transition-all ${
          isDark ? 'bg-[#04142b] border-slate-800/80' : 'bg-white border-slate-200/80'
        }`}>
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Student Attendance
            </span>
            <GraduationCap className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <div className="text-2xl font-black font-['Outfit'] text-emerald-400 tracking-tight">
              {todayRows.length ? `${todayRate}%` : '—'}
            </div>
            {todayRows.length > 0 && timeframeSummary.avgStudentRate > 0 && (
              <span className={`text-[10px] font-bold ${todayRate >= timeframeSummary.avgStudentRate ? 'text-emerald-500' : 'text-amber-500'}`}>
                {todayRate >= timeframeSummary.avgStudentRate ? '+' : ''}{(todayRate - timeframeSummary.avgStudentRate).toFixed(1)}% vs avg
              </span>
            )}
          </div>
          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1">
            {todayRows.length > 0
              ? `${todayPresent} Present • ${Math.max(0, todayRows.length - todayPresent)} Absent`
              : 'No attendance marked today'}
          </div>
        </div>

        {/* KPI 4: Faculty Presence */}
        <div className={`p-3.5 rounded-xl border transition-all ${
          isDark ? 'bg-[#04142b] border-slate-800/80' : 'bg-white border-slate-200/80'
        }`}>
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              Faculty Attendance
            </span>
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <div className="text-2xl font-black font-['Outfit'] text-amber-400 tracking-tight">
              {todayStaffRows.length ? `${todayStaffRate}%` : '—'}
            </div>
            {todayStaffRows.length > 0 && (
              <span className="text-[10px] text-emerald-500 font-bold">
                {todayStaffPresent}/{todayStaffRows.length} Active
              </span>
            )}
          </div>
          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1">
            {todayStaffRows.length > 0
              ? `${todayStaffPresent} of ${todayStaffRows.length} Staff recorded present`
              : 'No staff attendance marked today'}
          </div>
        </div>
      </div>

      {/* Main Recharts Visualization Canvas */}
      <div className="p-4 sm:p-5">
        {trendData.length === 0 ? (
          <div
            className={`h-72 w-full rounded-2xl border border-dashed flex flex-col items-center justify-center text-center px-6 gap-2 ${
              isDark
                ? 'border-slate-800 bg-slate-950/40 text-slate-400'
                : 'border-slate-200 bg-slate-50/70 text-slate-500'
            }`}
          >
            <CalendarCheck className="w-8 h-8 text-emerald-500/80" />
            <div className={`text-sm font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
              No attendance records in this timeframe
            </div>
            <p className="text-xs max-w-md">
              Student and faculty attendance trends will appear here once daily roll call or staff attendance is recorded.
            </p>
          </div>
        ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={trendData}
              margin={{ top: 15, right: 20, left: -10, bottom: 5 }}
            >
              <defs>
                <linearGradient id="studentAttGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="teacherAttGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.0} />
                </linearGradient>
              </defs>

              <CartesianGrid
                strokeDasharray="3 3"
                stroke={isDark ? '#1e293b' : '#f1f5f9'}
                vertical={false}
              />

              <XAxis
                dataKey="day"
                stroke={isDark ? '#64748b' : '#94a3b8'}
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
              />

              {/* Left Y-Axis for Attendance % */}
              <YAxis
                yAxisId="left"
                domain={[0, 100]}
                stroke={isDark ? '#64748b' : '#94a3b8'}
                fontSize={11}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `${v}%`}
              />

              {/* Right Y-Axis for Teacher-Student Ratio */}
              {(viewMode === 'combined' || viewMode === 'ratio') && (
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 35]}
                  stroke={isDark ? '#a855f7' : '#9333ea'}
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `1:${v}`}
                />
              )}

              <Tooltip
                content={({ active, payload, label }) => {
                  if (active && payload && payload.length) {
                    const data = payload[0].payload;
                    return (
                      <div className={`p-3 rounded-xl border shadow-xl text-xs space-y-2 backdrop-blur-md ${
                        isDark ? 'bg-[#041226]/95 border-slate-700 text-white' : 'bg-white/95 border-slate-200 text-slate-900'
                      }`}>
                        <div className="font-black text-sm border-b pb-1.5 flex items-center justify-between gap-4 border-slate-700/50">
                          <span>{data.date} ({data.day})</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400">
                            Effective Ratio 1 : {data.ratio}
                          </span>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-4 text-emerald-400">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                              Student Attendance:
                            </span>
                            <span className="font-black">{data.studentRate}% ({data.sPresent} scholars)</span>
                          </div>
                          <div className="flex items-center justify-between gap-4 text-sky-400">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-sky-400 inline-block" />
                              Faculty Attendance:
                            </span>
                            <span className="font-black">{data.teacherRate}% ({data.tPresent} teachers)</span>
                          </div>
                          <div className="flex items-center justify-between gap-4 text-purple-400 border-t pt-1 border-slate-700/50">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-purple-400 inline-block" />
                              Effective T:S Ratio:
                            </span>
                            <span className="font-black font-mono">1 Teacher for {data.ratio} Students</span>
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center justify-between pt-0.5">
                            <span>RTE Benchmark:</span>
                            <span className="font-mono text-amber-400">Max 1 : {data.benchmark}</span>
                          </div>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />

              <Legend
                verticalAlign="top"
                align="right"
                wrapperStyle={{ paddingBottom: '12px', fontSize: '11px' }}
              />

              {/* Reference line for benchmark ratio */}
              {(viewMode === 'combined' || viewMode === 'ratio') && (
                <ReferenceLine
                  yAxisId="right"
                  y={benchmarkRatio}
                  stroke="#f59e0b"
                  strokeDasharray="4 4"
                  label={{
                    value: 'RTE Norm (1:25)',
                    position: 'insideTopRight',
                    fill: '#f59e0b',
                    fontSize: 10,
                    fontWeight: 700
                  }}
                />
              )}

              {/* View mode renderers */}
              {(viewMode === 'combined' || viewMode === 'attendance') && (
                <Area
                  yAxisId="left"
                  type="monotone"
                  name="Student Attendance %"
                  dataKey="studentRate"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#studentAttGradient)"
                />
              )}

              {(viewMode === 'combined' || viewMode === 'attendance') && (
                <Line
                  yAxisId="left"
                  type="monotone"
                  name="Teacher Attendance %"
                  dataKey="teacherRate"
                  stroke="#0ea5e9"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: '#0ea5e9', strokeWidth: 1 }}
                />
              )}

              {(viewMode === 'combined' || viewMode === 'ratio') && (
                <Bar
                  yAxisId="right"
                  name="Teacher-Student Ratio (Students per Teacher)"
                  dataKey="ratio"
                  fill="#a855f7"
                  opacity={viewMode === 'combined' ? 0.35 : 0.85}
                  radius={[4, 4, 0, 0]}
                  barSize={viewMode === 'combined' ? 18 : 28}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        )}

        {/* Bottom Insights Footer */}
        <div className={`mt-4 pt-3.5 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
          isDark ? 'border-slate-800 text-slate-400' : 'border-slate-100 text-slate-600'
        }`}>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="flex items-center gap-1 font-semibold text-emerald-500">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
              Student Avg: {timeframeSummary.avgStudentRate}%
            </span>
            <span className="text-slate-500">•</span>
            <span className="flex items-center gap-1 font-semibold text-sky-500">
              <span className="w-2 h-2 rounded-full bg-sky-500 inline-block" />
              Faculty Avg: {timeframeSummary.avgTeacherRate}%
            </span>
            <span className="text-slate-500">•</span>
            <span className="flex items-center gap-1 font-semibold text-purple-500">
              <span className="w-2 h-2 rounded-full bg-purple-500 inline-block" />
              Mean Ratio: 1 : {timeframeSummary.avgRatio}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => onNavigate('analytics')}
              className="text-xs font-bold text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1"
            >
              <span>Offline Analytics</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onNavigate('staff')}
              className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline flex items-center gap-1"
            >
              <span>Faculty Directory</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onNavigate('attendance')}
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
            >
              <span>Attendance Registry</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
