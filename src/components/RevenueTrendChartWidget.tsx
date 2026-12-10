import React, { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Area,
  ComposedChart
} from 'recharts';
import { TrendingUp, DollarSign, Calendar, Filter, ArrowUpRight, CheckCircle2, AlertCircle, Layers } from 'lucide-react';
import { SchoolStoreData, FeePayment } from '../types';
import { useTheme } from '../context/ThemeContext';

interface RevenueTrendChartWidgetProps {
  store: SchoolStoreData;
  onNavigateToFees?: () => void;
}

type CategoryFilter =
  | 'All'
  | 'Tuition Fee'
  | 'ID Card Fee'
  | 'Bus Transport Fee'
  | 'Books & Material Fee'
  | 'Uniform & Kit Fee'
  | 'Expenses & Lab Fee'
  | 'Events & Activities Fee'
  | 'Tour & Excursion Fee';

interface MonthlyDataPoint {
  month: string;
  shortMonth: string;
  collected: number;
  pending: number;
  totalExpected: number;
  transactionsCount: number;
}

export const RevenueTrendChartWidget: React.FC<RevenueTrendChartWidgetProps> = ({
  store,
  onNavigateToFees
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('All');
  const [chartType, setChartType] = useState<'line' | 'area'>('area');

  // Academic year months in chronological order derived from institution profile
  const academicMonths = useMemo(() => {
    const rawYear = String(store.profile?.academicYear || '').trim();
    const match = rawYear.match(/^(\d{4})\s*[-/]\s*(\d{2,4})$/);
    const startYear = match ? Number(match[1]) : new Date().getFullYear();
    const endYear = match
      ? (match[2].length === 2 ? Math.floor(startYear / 100) * 100 + Number(match[2]) : Number(match[2]))
      : startYear + 1;

    return [
      { key: '04', name: `Apr ${startYear}`, short: 'Apr' },
      { key: '05', name: `May ${startYear}`, short: 'May' },
      { key: '06', name: `Jun ${startYear}`, short: 'Jun' },
      { key: '07', name: `Jul ${startYear}`, short: 'Jul' },
      { key: '08', name: `Aug ${startYear}`, short: 'Aug' },
      { key: '09', name: `Sep ${startYear}`, short: 'Sep' },
      { key: '10', name: `Oct ${startYear}`, short: 'Oct' },
      { key: '11', name: `Nov ${startYear}`, short: 'Nov' },
      { key: '12', name: `Dec ${startYear}`, short: 'Dec' },
      { key: '01', name: `Jan ${endYear}`, short: 'Jan' },
      { key: '02', name: `Feb ${endYear}`, short: 'Feb' },
      { key: '03', name: `Mar ${endYear}`, short: 'Mar' },
    ];
  }, [store.profile?.academicYear]);

  // Compute monthly data strictly from real recorded store payments (zero synthetic baselines)
  const monthlyData: MonthlyDataPoint[] = useMemo(() => {
    const allPayments = Array.isArray(store.payments) ? store.payments : [];
    const relevantPayments = allPayments.filter(p => {
      if (selectedCategory === 'All') return true;
      if (p.category === selectedCategory) return true;
      if (p.feeHead && p.feeHead.toLowerCase().includes(selectedCategory.toLowerCase().replace(' fee', ''))) return true;
      if (p.items && p.items.some(it => it.category === selectedCategory)) return true;
      return false;
    });

    return academicMonths.map(m => {
      const actualInMonth = relevantPayments.filter(p => {
        if (!p.date) return false;
        const parts = String(p.date).split('-');
        return parts[1] === m.key;
      });

      const actualCollected = actualInMonth.reduce((acc, p) => acc + (Number(p.paidAmount) || 0), 0);
      const actualDue = actualInMonth.reduce((acc, p) => acc + (Number(p.dueAmount) || 0), 0);

      return {
        month: m.name,
        shortMonth: m.short,
        collected: actualCollected,
        pending: actualDue,
        totalExpected: actualCollected + actualDue,
        transactionsCount: actualInMonth.length
      };
    });
  }, [store.payments, selectedCategory, academicMonths]);

  // Aggregate KPI metrics from real records only
  const totalCollectedSum = useMemo(() => monthlyData.reduce((acc, d) => acc + d.collected, 0), [monthlyData]);
  const totalPendingSum = useMemo(() => monthlyData.reduce((acc, d) => acc + d.pending, 0), [monthlyData]);
  const totalTransactions = useMemo(() => monthlyData.reduce((acc, d) => acc + d.transactionsCount, 0), [monthlyData]);
  const hasRealFeeData = totalCollectedSum > 0 || totalPendingSum > 0 || totalTransactions > 0;
  const collectionRate = totalCollectedSum + totalPendingSum > 0
    ? Math.round((totalCollectedSum / (totalCollectedSum + totalPendingSum)) * 100)
    : 0;

  const highestMonth = useMemo(() => {
    const peak = monthlyData.reduce((max, d) => (d.collected > max.collected ? d : max), monthlyData[0]);
    return peak && peak.collected > 0 ? peak : null;
  }, [monthlyData]);

  const categoryOptions: { label: string; value: CategoryFilter }[] = [
    { label: 'All Categories', value: 'All' },
    { label: 'Tuition Fee', value: 'Tuition Fee' },
    { label: 'ID Card Fee', value: 'ID Card Fee' },
    { label: 'Bus Fee', value: 'Bus Transport Fee' },
    { label: 'Books Fee', value: 'Books & Material Fee' },
    { label: 'Uniform Fee', value: 'Uniform & Kit Fee' },
    { label: 'Expenses / Lab', value: 'Expenses & Lab Fee' },
    { label: 'Events Fee', value: 'Events & Activities Fee' },
    { label: 'Tour Fee', value: 'Tour & Excursion Fee' },
  ];

  // Custom Chart Tooltip
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload as MonthlyDataPoint;
      return (
        <div className={`p-3.5 rounded-xl border shadow-xl text-xs ${
          isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'
        }`}>
          <div className="font-bold text-sm border-b pb-1.5 mb-2 border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <span>{data.month}</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/20 text-sky-400 font-bold">
              {selectedCategory}
            </span>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-emerald-500 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Fees Collected:
              </span>
              <span className="font-mono font-bold text-emerald-500">
                ₹{data.collected.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-amber-500 font-medium">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Pending Dues:
              </span>
              <span className="font-mono font-bold text-amber-500">
                ₹{data.pending.toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 pt-1.5 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
              <span>Total Expected:</span>
              <span className="font-mono font-bold text-slate-300">
                ₹{data.totalExpected.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div
      className={`border rounded-3xl p-6 transition-all shadow-sm ${
        isDark ? 'bg-[#031124] border-slate-800/90' : 'bg-white border-slate-200'
      }`}
    >
      {/* Widget Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 pb-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className={`text-base font-bold font-['Outfit'] tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Monthly Revenue Trend & Collection Ledger
              </h3>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Tracking total fee collections vs. outstanding dues across all fee categories
              </p>
            </div>
          </div>
        </div>

        {/* Category Filter & Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Category Dropdown */}
          <div className="relative">
            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value as CategoryFilter)}
              className={`text-xs font-bold rounded-xl px-3 py-2 border outline-none cursor-pointer transition-all ${
                isDark
                  ? 'bg-slate-900 border-slate-700 text-white focus:border-sky-500'
                  : 'bg-slate-50 border-slate-300 text-slate-800 focus:border-sky-500'
              }`}
            >
              {categoryOptions.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {onNavigateToFees && (
            <button
              onClick={onNavigateToFees}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-500/20 transition-all cursor-pointer"
            >
              <span>Fee Registry</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* KPI Micro Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className={`p-3 rounded-2xl border ${isDark ? 'bg-slate-950/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
            Total Collected ({selectedCategory.replace(' Fee', '')})
          </span>
          <div className="text-xl font-black font-mono text-emerald-500">
            ₹{totalCollectedSum.toLocaleString()}
          </div>
        </div>

        <div className={`p-3 rounded-2xl border ${isDark ? 'bg-slate-950/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
            Pending Dues
          </span>
          <div className="text-xl font-black font-mono text-amber-500">
            ₹{totalPendingSum.toLocaleString()}
          </div>
        </div>

        <div className={`p-3 rounded-2xl border ${isDark ? 'bg-slate-950/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
            Collection Efficiency
          </span>
          <div className="text-xl font-black text-sky-400 flex items-center gap-1">
            <span>{collectionRate}%</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
        </div>

        <div className={`p-3 rounded-2xl border ${isDark ? 'bg-slate-950/60 border-slate-800/80' : 'bg-slate-50 border-slate-200'}`}>
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
            Peak Inflow Month
          </span>
          <div className={`text-sm font-black truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
            {highestMonth ? highestMonth.month : '—'}
          </div>
          <span className="text-[10px] text-emerald-400 font-mono font-bold">
            {highestMonth ? `₹${highestMonth.collected.toLocaleString()}` : 'No collections yet'}
          </span>
        </div>
      </div>

      {/* Category Fast-Pill Toggles */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-4 scrollbar-thin">
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
          <Layers className="w-3 h-3 text-sky-400" /> Quick Category:
        </span>
        {categoryOptions.map(opt => (
          <button
            key={opt.value}
            onClick={() => setSelectedCategory(opt.value)}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 transition-all cursor-pointer border ${
              selectedCategory === opt.value
                ? 'bg-sky-500/20 text-sky-400 border-sky-500/40 shadow-xs'
                : isDark
                ? 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-white'
                : 'bg-slate-100 text-slate-600 border-slate-200 hover:text-slate-900'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Recharts Trend Line & Area Visualization */}
      {!hasRealFeeData ? (
        <div
          className={`w-full h-72 rounded-2xl border border-dashed flex flex-col items-center justify-center text-center px-6 gap-2 ${
            isDark
              ? 'border-slate-800 bg-slate-950/40 text-slate-400'
              : 'border-slate-200 bg-slate-50/70 text-slate-500'
          }`}
        >
          <AlertCircle className="w-8 h-8 text-sky-400/80" />
          <div className={`text-sm font-bold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
            No fee collection records yet{selectedCategory !== 'All' ? ` for ${selectedCategory}` : ''}
          </div>
          <p className="text-xs max-w-md">
            Monthly revenue curves and collection metrics appear automatically as soon as real student fee payments are recorded.
          </p>
          {onNavigateToFees && (
            <button
              onClick={onNavigateToFees}
              className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition-colors cursor-pointer"
            >
              <span>Record First Fee Payment</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : (
      <div className="w-full h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={monthlyData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="collectedGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="pendingGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
              </linearGradient>
            </defs>

            <CartesianGrid
              strokeDasharray="3 3"
              stroke={isDark ? '#1e293b' : '#e2e8f0'}
              vertical={false}
            />

            <XAxis
              dataKey="shortMonth"
              stroke={isDark ? '#64748b' : '#94a3b8'}
              tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 11, fontWeight: 600 }}
              axisLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
              tickLine={false}
            />

            <YAxis
              stroke={isDark ? '#64748b' : '#94a3b8'}
              tick={{ fill: isDark ? '#94a3b8' : '#64748b', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={value => `₹${(value / 1000).toFixed(0)}k`}
            />

            <Tooltip content={<CustomTooltip />} />

            <Legend
              verticalAlign="top"
              align="right"
              wrapperStyle={{ paddingBottom: '12px', fontSize: 11, fontWeight: 700 }}
            />

            {/* Collected Area & Line */}
            <Area
              type="monotone"
              dataKey="collected"
              name="Total Fees Collected (₹)"
              stroke="#10b981"
              strokeWidth={3}
              fillOpacity={1}
              fill="url(#collectedGradient)"
              dot={{ r: 4, fill: '#10b981', strokeWidth: 2, stroke: '#ffffff' }}
              activeDot={{ r: 6, fill: '#10b981', stroke: '#ffffff', strokeWidth: 2 }}
            />

            {/* Pending Dues Line */}
            <Line
              type="monotone"
              dataKey="pending"
              name="Pending Dues (₹)"
              stroke="#f59e0b"
              strokeWidth={2.5}
              strokeDasharray="4 4"
              dot={{ r: 3, fill: '#f59e0b', strokeWidth: 2, stroke: '#ffffff' }}
              activeDot={{ r: 5, fill: '#f59e0b', stroke: '#ffffff', strokeWidth: 2 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      )}
    </div>
  );
};
