import React, { useState, useMemo } from 'react';
import {
  CreditCard,
  Filter,
  Calendar,
  ArrowUpRight,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  Building,
  RefreshCw,
  PieChart,
  Layers,
  ChevronRight,
  Users
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { useTheme } from '../context/ThemeContext';

interface ExecutiveFeeDashboardWidgetProps {
  store: SchoolStoreData;
  onNavigate: (tab: any) => void;
}

export const ExecutiveFeeDashboardWidget: React.FC<ExecutiveFeeDashboardWidgetProps> = ({
  store,
  onNavigate
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // Filters
  const [selectedSession, setSelectedSession] = useState<string>('All');
  const [selectedClass, setSelectedClass] = useState<string>('All');
  const [selectedResidency, setSelectedResidency] = useState<string>('All');
  const [dateRangePreset, setDateRangePreset] = useState<'all' | 'today' | 'week' | 'month' | 'fy' | 'custom'>('all');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  // Available sessions & classes
  const availableSessions = useMemo(() => {
    const list = store.students.map(s => s.academicYear).filter(Boolean);
    const defaults = ['2026-2027', '2025-2026', '2024-2025'];
    return Array.from(new Set([...list, ...defaults])).sort().reverse();
  }, [store.students]);

  const availableClasses = useMemo(() => {
    if (store.classes && store.classes.length > 0) return store.classes.map(c => c.name);
    return Array.from(new Set(store.students.map(s => s.classGrade))).filter(Boolean).sort();
  }, [store.classes, store.students]);

  // Filtered Students
  const filteredStudents = useMemo(() => {
    return store.students.filter(s => {
      if (selectedSession !== 'All' && s.academicYear !== selectedSession) return false;
      if (selectedClass !== 'All' && s.classGrade !== selectedClass) return false;

      const isHostel = s.commuteType === 'Hosteler';
      const isTransport = s.commuteType === 'Day Scholar (Bus)' || Boolean(s.transportOpted) || Boolean(s.busRoute);

      if (selectedResidency === 'Hosteler' && !isHostel) return false;
      if (selectedResidency === 'Day Scholar' && isHostel) return false;
      if (selectedResidency === 'Transport' && !isTransport) return false;

      return true;
    });
  }, [store.students, selectedSession, selectedClass, selectedResidency]);

  // Filtered Payments by Date Range
  const filteredPayments = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    return store.payments.filter(p => {
      if (selectedClass !== 'All' && p.classGrade !== selectedClass) return false;

      if (dateRangePreset === 'today') return p.date === today;
      if (dateRangePreset === 'week') {
        const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
        return p.date >= weekAgo;
      }
      if (dateRangePreset === 'month') {
        const curMonth = today.slice(0, 7);
        return p.date.startsWith(curMonth);
      }
      if (dateRangePreset === 'fy') {
        return p.date.startsWith('2026');
      }
      if (dateRangePreset === 'custom') {
        if (customStartDate && p.date < customStartDate) return false;
        if (customEndDate && p.date > customEndDate) return false;
      }
      return true;
    });
  }, [store.payments, selectedClass, dateRangePreset, customStartDate, customEndDate]);

  // Aggregate Metrics strictly from real recorded payments & student fee balances
  const feeMetrics = useMemo(() => {
    let totalExpected = 0;
    let totalCollected = 0;
    let paidCount = 0;
    let partialCount = 0;
    let pendingCount = 0;
    let overdueCount = 0;
    let overdueAmount = 0;

    filteredStudents.forEach(s => {
      const studentPayments = filteredPayments.filter(
        p => p.studentId === s.id || (s.admissionNo && p.admissionNo === s.admissionNo)
      );
      const studentPaid = studentPayments.reduce((acc, p) => acc + (Number(p.paidAmount) || 0), 0);
      const paymentDue = studentPayments.reduce((acc, p) => acc + (Number(p.dueAmount) || 0), 0);
      const ledgerBalance = Number((s as any).feeBalance ?? (s as any).fee_balance ?? 0);
      const balance = Math.max(0, paymentDue > 0 ? paymentDue : ledgerBalance);
      const studentExpected = studentPaid + balance;

      totalExpected += studentExpected;
      totalCollected += studentPaid;

      if (studentExpected === 0) {
        // No fee demand assigned yet
      } else if (balance === 0) {
        paidCount++;
      } else if (studentPaid > 0) {
        partialCount++;
      } else {
        pendingCount++;
      }

      if (balance > 0 && studentPayments.some(p => p.status === 'Overdue')) {
        overdueCount++;
        overdueAmount += balance;
      }
    });

    const pendingAmount = Math.max(0, totalExpected - totalCollected);
    const realizationRate = totalExpected > 0 ? Math.round((totalCollected / totalExpected) * 100) : 0;

    return {
      totalExpected,
      totalCollected,
      pendingAmount,
      overdueAmount,
      realizationRate,
      paidCount,
      partialCount,
      pendingCount,
      overdueCount,
      matchedScholars: filteredStudents.length,
      matchedPayments: filteredPayments.length
    };
  }, [filteredStudents, filteredPayments]);

  // Class-wise breakdown strictly from real recorded payments & student fee balances
  const classBreakdown = useMemo(() => {
    const map: Record<string, { name: string; count: number; expected: number; collected: number }> = {};
    filteredStudents.forEach(s => {
      const cls = s.classGrade || 'Other';
      if (!map[cls]) {
        map[cls] = { name: cls, count: 0, expected: 0, collected: 0 };
      }
      map[cls].count++;

      const studentPayments = filteredPayments.filter(
        p => p.studentId === s.id || (s.admissionNo && p.admissionNo === s.admissionNo)
      );
      const studentPaid = studentPayments.reduce((acc, p) => acc + (Number(p.paidAmount) || 0), 0);
      const paymentDue = studentPayments.reduce((acc, p) => acc + (Number(p.dueAmount) || 0), 0);
      const ledgerBalance = Number((s as any).feeBalance ?? (s as any).fee_balance ?? 0);
      const balance = Math.max(0, paymentDue > 0 ? paymentDue : ledgerBalance);

      map[cls].collected += studentPaid;
      map[cls].expected += studentPaid + balance;
    });

    return Object.values(map).slice(0, 6);
  }, [filteredStudents, filteredPayments]);

  return (
    <div className={`border rounded-2xl p-5 transition-all shadow-xs space-y-4 ${
      isDark ? 'bg-[#041226] border-slate-800' : 'bg-white border-slate-200'
    }`}>
      {/* Header & Drill-down */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4 border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-500 flex items-center justify-center font-bold">
              <CreditCard className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Executive Fee Intelligence & Multi-Filter Summary
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300">
                  Verified Realization
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Institutional collection trends, overdue dues, and class-wise realization across sessions
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigate('fees')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition-colors shadow-sm cursor-pointer"
          >
            <span>Open Fee Management</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* FILTER BAR: Session, Class, Residency, Date Presets */}
      <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {/* Session Filter */}
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            Academic Session
          </label>
          <select
            value={selectedSession}
            onChange={e => setSelectedSession(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
          >
            <option value="All">All Academic Sessions</option>
            {availableSessions.map(s => (
              <option key={s} value={s}>Session {s}</option>
            ))}
          </select>
        </div>

        {/* Class Filter */}
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            Class / Grade Level
          </label>
          <select
            value={selectedClass}
            onChange={e => setSelectedClass(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
          >
            <option value="All">All Classes (Grades)</option>
            {availableClasses.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        {/* Residency Filter */}
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            Student Category
          </label>
          <select
            value={selectedResidency}
            onChange={e => setSelectedResidency(e.target.value)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
          >
            <option value="All">All Categories (Day Scholar / Hosteler)</option>
            <option value="Day Scholar">Day Scholar Only</option>
            <option value="Hosteler">Hosteler Only</option>
            <option value="Transport">Transport Opted</option>
          </select>
        </div>

        {/* Date Range Preset */}
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            Date Range Period
          </label>
          <select
            value={dateRangePreset}
            onChange={e => setDateRangePreset(e.target.value as any)}
            className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
          >
            <option value="all">All-Time Cumulative</option>
            <option value="today">Today (Day)</option>
            <option value="week">Past 7 Days</option>
            <option value="month">Current Month</option>
            <option value="fy">Financial Year 2026-27</option>
            <option value="custom">Custom Date Range</option>
          </select>
        </div>
      </div>

      {/* KPI Cards: Total Expected, Realized, Pending, Overdue */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
          <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">Total Expected Budget</div>
          <div className="text-xl font-black text-slate-900 dark:text-white font-['Outfit'] mt-1">
            ₹{feeMetrics.totalExpected.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {feeMetrics.matchedScholars} scholars enrolled
          </div>
        </div>

        <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20">
          <div className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Total Collected Realized</div>
          <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-['Outfit'] mt-1">
            ₹{feeMetrics.totalCollected.toLocaleString()}
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-0.5 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {feeMetrics.realizationRate}% Realization Rate
          </div>
        </div>

        <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20">
          <div className="text-[11px] font-bold uppercase text-amber-700 dark:text-amber-400">Pending Installments</div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 font-['Outfit'] mt-1">
            ₹{feeMetrics.pendingAmount.toLocaleString()}
          </div>
          <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5 font-medium">
            {feeMetrics.pendingCount + feeMetrics.partialCount} scholars with balances
          </div>
        </div>

        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/20">
          <div className="text-[11px] font-bold uppercase text-rose-700 dark:text-rose-400">Overdue Balances</div>
          <div className="text-xl font-black text-rose-600 dark:text-rose-400 font-['Outfit'] mt-1">
            ₹{feeMetrics.overdueAmount.toLocaleString()}
          </div>
          <div className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5 font-medium">
            {feeMetrics.overdueCount} critical defaulters flagged
          </div>
        </div>
      </div>

      {/* Class-wise collection realization mini-table */}
      <div className="pt-2">
        <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 flex items-center justify-between">
          <span>Class-Wise Collection Realization</span>
          <span className="text-[11px] text-slate-500 font-normal">Consistent with Fee Treasury Records</span>
        </div>
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-2.5">Class / Grade</th>
                <th className="p-2.5">Enrolled</th>
                <th className="p-2.5">Expected (₹)</th>
                <th className="p-2.5">Collected (₹)</th>
                <th className="p-2.5">Collection Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
              {classBreakdown.map((row, i) => {
                const rate = row.expected > 0 ? Math.round((row.collected / row.expected) * 100) : 0;
                return (
                  <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="p-2.5 font-bold text-slate-900 dark:text-white">{row.name}</td>
                    <td className="p-2.5 text-slate-500">{row.count}</td>
                    <td className="p-2.5 font-mono">₹{row.expected.toLocaleString()}</td>
                    <td className="p-2.5 font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                      ₹{row.collected.toLocaleString()}
                    </td>
                    <td className="p-2.5">
                      <div className="flex items-center gap-2">
                        <div className="w-20 bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="bg-emerald-500 h-full rounded-full"
                            style={{ width: `${Math.min(100, rate)}%` }}
                          />
                        </div>
                        <span className="font-bold font-mono text-[11px] text-slate-700 dark:text-slate-300">{rate}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
