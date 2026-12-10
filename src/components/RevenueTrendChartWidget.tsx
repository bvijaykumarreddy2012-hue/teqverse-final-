import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Area,
  ComposedChart
} from 'recharts';
import { TrendingUp, ArrowUpRight, CheckCircle2, AlertCircle, Layers, Download, RefreshCw } from 'lucide-react';
import { SchoolStoreData } from '../types';
import { useTheme } from '../context/ThemeContext';
import { apiClient } from '../services/apiClient';
import { exportToCsv } from '../services/schoolStore';
import { computeStoreFeeTotals } from '../utils/feeCalculator';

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
  monthKey?: string;
  month: string;
  shortMonth: string;
  collected: number;
  pending: number;
  totalExpected: number;
  transactionsCount: number;
}

interface ReconciliationResponse {
  source: string;
  academicYear: string;
  category: string;
  reconciledAt: string;
  totals: {
    assessed: number;
    collected: number;
    grossCollected: number;
    refunded: number;
    pending: number;
    collectionEfficiency: number;
    transactionsCount: number;
    excludedNonCollectedCount: number;
  };
  peakInflowMonth: { month: string; amount: number } | null;
  monthlyTrend: MonthlyDataPoint[];
}

const NON_COLLECTED_STATUSES = new Set(['CANCELLED', 'VOID', 'FAILED', 'PENDING', 'REVERSED', 'REFUNDED']);
const isCollectedPayment = (p: any): boolean => {
  if (!p) return false;
  if (p.isCancelled || p.is_cancelled) return false;
  const status = String(p.status || 'Paid').trim().toUpperCase();
  return !NON_COLLECTED_STATUSES.has(status);
};

export const RevenueTrendChartWidget: React.FC<RevenueTrendChartWidgetProps> = ({
  store,
  onNavigateToFees
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('All');
  const [serverReconciliation, setServerReconciliation] = useState<ReconciliationResponse | null>(null);
  const [reconcileLoading, setReconcileLoading] = useState(false);
  const [reconcileError, setReconcileError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const academicYear = String(store.profile?.academicYear || '').trim();

  const studentsFeeSignature = useMemo(
    () =>
      (Array.isArray(store.students) ? store.students : [])
        .map((s: any) => `${s?.id}:${s?.feeTotalAssigned ?? ''}:${s?.feeConcession ?? ''}:${s?.feeBalance ?? ''}`)
        .join('|'),
    [store.students]
  );

  // Fetch authoritative backend ledger reconciliation whenever academic year, category, payments, or assigned fees change
  useEffect(() => {
    let active = true;
    const fetchReconciliation = async () => {
      setReconcileLoading(true);
      setReconcileError(null);
      try {
        const params = new URLSearchParams();
        if (academicYear) params.set('academicYear', academicYear);
        if (selectedCategory !== 'All') params.set('category', selectedCategory);
        const res = await apiClient.get<ReconciliationResponse>(`/api/v1/fee-ledger/reconciliation?${params.toString()}`);
        if (!active) return;
        if (res.status >= 200 && res.status < 300 && res.data && Array.isArray(res.data.monthlyTrend)) {
          setServerReconciliation(res.data);
          setReconcileError(null);
        } else if (res.status === 401 || res.status === 403) {
          setServerReconciliation(null);
          setReconcileError('Financial revenue figures require authorized fee-view permissions.');
        } else {
          setServerReconciliation(null);
          setReconcileError(res.error || 'Authoritative ledger reconciliation is currently unavailable.');
        }
      } catch (err: any) {
        if (!active) return;
        setServerReconciliation(null);
        setReconcileError(err?.message || 'Unable to verify financial ledger with backend server.');
      } finally {
        if (active) setReconcileLoading(false);
      }
    };
    fetchReconciliation();
    return () => { active = false; };
  }, [academicYear, selectedCategory, (store.payments || []).length, studentsFeeSignature, refreshTick]);

  // Academic year months in chronological order derived from institution profile
  const academicMonths = useMemo(() => {
    const match = academicYear.match(/^(\d{4})\s*[-/]\s*(\d{2,4})$/);
    const now = new Date();
    const defaultStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const startYear = match ? Number(match[1]) : defaultStart;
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
  }, [academicYear]);

  // Compute monthly data strictly from authoritative backend ledger or verified non-cancelled real payments
  const monthlyData: MonthlyDataPoint[] = useMemo(() => {
    if (serverReconciliation?.monthlyTrend) {
      return serverReconciliation.monthlyTrend;
    }

    const allPayments = (Array.isArray(store.payments) ? store.payments : []).filter(isCollectedPayment);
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
  }, [serverReconciliation, store.payments, selectedCategory, academicMonths]);

  const storeFeeFallback = useMemo(
    () => computeStoreFeeTotals(store),
    [store.students, store.payments, store.feePayments, store.feeHeads]
  );

  // Authoritative aggregate KPI metrics
  const totalCollectedSum = serverReconciliation
    ? serverReconciliation.totals.collected
    : monthlyData.reduce((acc, d) => acc + d.collected, 0);
  const totalPendingSum = serverReconciliation
    ? serverReconciliation.totals.pending
    : (selectedCategory === 'All'
      ? storeFeeFallback.outstanding
      : monthlyData.reduce((acc, d) => acc + d.pending, 0));
  const totalTransactions = serverReconciliation
    ? serverReconciliation.totals.transactionsCount
    : monthlyData.reduce((acc, d) => acc + d.transactionsCount, 0);
  const hasRealFeeData = totalCollectedSum > 0 || totalPendingSum > 0 || totalTransactions > 0;
  const collectionRate = serverReconciliation
    ? Math.round(serverReconciliation.totals.collectionEfficiency)
    : (totalCollectedSum + totalPendingSum > 0
      ? Math.round((totalCollectedSum / (totalCollectedSum + totalPendingSum)) * 100)
      : 0);

  const highestMonth = useMemo(() => {
    if (serverReconciliation?.peakInflowMonth) {
      return { month: serverReconciliation.peakInflowMonth.month, collected: serverReconciliation.peakInflowMonth.amount };
    }
    const peak = monthlyData.reduce((max, d) => (d.collected > max.collected ? d : max), monthlyData[0]);
    return peak && peak.collected > 0 ? peak : null;
  }, [serverReconciliation, monthlyData]);

  const handleExportReconciliationCsv = () => {
    const rows = monthlyData.map(m => ({
      'Academic Year': academicYear || 'Active',
      'Fee Category': selectedCategory,
      'Month': m.month,
      'Collected (INR)': m.collected,
      'Pending Dues (INR)': m.pending,
      'Total Expected (INR)': m.totalExpected,
      'Settled Receipts Count': m.transactionsCount
    }));
    rows.push({
      'Academic Year': academicYear || 'Active',
      'Fee Category': selectedCategory,
      'Month': 'TOTAL (RECONCILED)',
      'Collected (INR)': totalCollectedSum,
      'Pending Dues (INR)': totalPendingSum,
      'Total Expected (INR)': totalCollectedSum + totalPendingSum,
      'Settled Receipts Count': totalTransactions
    });
    exportToCsv(rows, `TEQVERSE_Revenue_Reconciliation_${selectedCategory.replace(/\s+/g, '_')}.csv`);
  };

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

  const CustomTooltip = ({ active, payload }: any) => {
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
              <span>Settled Receipts:</span>
              <span className="font-mono font-bold text-slate-300">
                {data.transactionsCount}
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
                Reconciled from settled fee payments only (excludes cancelled, failed, pending &amp; refunded entries)
              </p>
            </div>
          </div>
        </div>

        {/* Category Filter & Actions */}
        <div className="flex flex-wrap items-center gap-2">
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

          <button
            type="button"
            onClick={() => setRefreshTick(t => t + 1)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
              isDark ? 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white' : 'bg-slate-50 border-slate-200 text-slate-700 hover:text-slate-900'
            }`}
            title="Re-verify totals with server ledger"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reconcileLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleExportReconciliationCsv}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
              isDark ? 'bg-slate-900 border-slate-700 text-slate-200 hover:border-sky-500' : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-sky-500'
            }`}
            title="Export reconciled ledger CSV matching Fee Registry totals"
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" />
            <span>Export CSV</span>
          </button>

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

      {/* Explicit Ledger Error State (never hides backend failure behind fake numbers) */}
      {reconcileError && (
        <div className="mb-4 p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{reconcileError}</span>
          </div>
          <button
            type="button"
            onClick={() => setRefreshTick(t => t + 1)}
            className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 font-bold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Micro Metrics Bar (click to drill down to Fee Registry) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <button
          type="button"
          onClick={onNavigateToFees}
          className={`text-left p-3 rounded-2xl border transition-all cursor-pointer ${
            isDark ? 'bg-slate-950/60 border-slate-800/80 hover:border-emerald-500/40' : 'bg-slate-50 border-slate-200 hover:border-emerald-400'
          }`}
        >
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
            Total Collected ({selectedCategory.replace(' Fee', '')})
          </span>
          <div className="text-xl font-black font-mono text-emerald-500">
            ₹{totalCollectedSum.toLocaleString()}
          </div>
          <span className="text-[10px] text-slate-400">{totalTransactions} settled receipt{totalTransactions === 1 ? '' : 's'}</span>
        </button>

        <button
          type="button"
          onClick={onNavigateToFees}
          className={`text-left p-3 rounded-2xl border transition-all cursor-pointer ${
            isDark ? 'bg-slate-950/60 border-slate-800/80 hover:border-amber-500/40' : 'bg-slate-50 border-slate-200 hover:border-amber-400'
          }`}
        >
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
            Pending Dues
          </span>
          <div className="text-xl font-black font-mono text-amber-500">
            ₹{totalPendingSum.toLocaleString()}
          </div>
          <span className="text-[10px] text-slate-400">From billed balances</span>
        </button>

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
            No settled fee collections recorded yet{selectedCategory !== 'All' ? ` for ${selectedCategory}` : ''}
          </div>
          <p className="text-xs max-w-md">
            Monthly revenue curves and collection metrics appear automatically from verified database receipts.
          </p>
          {onNavigateToFees && (
            <button
              onClick={onNavigateToFees}
              className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition-colors cursor-pointer"
            >
              <span>Open Fee Registry</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="w-full h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={monthlyData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }} onClick={() => onNavigateToFees?.()}>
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
