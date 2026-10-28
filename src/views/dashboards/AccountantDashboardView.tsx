import React from 'react';
import {
  Wallet,
  CreditCard,
  FileSpreadsheet,
  Printer,
  ArrowUpRight,
  TrendingUp,
  DollarSign,
  CheckCircle2,
  AlertCircle,
  FileText,
  Clock,
  Search,
  Users
} from 'lucide-react';
import { SchoolStoreData, UserRole } from '../../types';
import { useTheme } from '../../context/ThemeContext';

interface AccountantDashboardViewProps {
  store: SchoolStoreData;
  onNavigate: (tab: any) => void;
  currentRole: UserRole;
}

export const AccountantDashboardView: React.FC<AccountantDashboardViewProps> = ({
  store,
  onNavigate,
  currentRole
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const todayStr = new Date().toISOString().split('T')[0];
  const payments = store.payments || [];

  // Financial calculations
  const todayPayments = payments.filter(p => p.date === todayStr);
  const todayCollection = todayPayments.reduce((acc, p) => acc + (p.paidAmount || p.totalAmount || 0), 0);
  const totalMonthlyCollection = payments.reduce((acc, p) => acc + (p.paidAmount || p.totalAmount || 0), 0);

  // Defaulters calculation
  const totalStudents = store.students ? store.students.filter(s => s.status === 'Active') : [];
  const pendingFeeStudents = totalStudents.filter(s => (s.feeBalance || 0) > 0);
  const totalPendingBalance = pendingFeeStudents.reduce((acc, s) => acc + (s.feeBalance || 0), 0);

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-300">
      {/* 1. Header Financial Banner */}
      <div className={`p-6 rounded-3xl border shadow-lg relative overflow-hidden transition-all ${
        isDark
          ? 'bg-gradient-to-r from-emerald-950/80 via-teal-950/70 to-slate-900 border-emerald-800/40 text-white'
          : 'bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-700 border-emerald-500 text-white'
      }`}>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold tracking-wide uppercase">
                {currentRole} Treasury Hub
              </span>
              <span className="text-xs opacity-80 font-medium">AY {store.profile?.academicYear || '2025-2026'}</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
              Finance & Accounts Dashboard 💳
            </h1>
            <p className="text-xs md:text-sm opacity-90 max-w-xl">
              Process student fee collections, generate official computerised receipts, audit daybook transactions, and manage payroll records.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => onNavigate('fees')}
              className="px-4 py-2.5 rounded-2xl bg-white text-emerald-800 hover:bg-emerald-50 font-bold text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer"
            >
              <Wallet className="w-4 h-4 text-emerald-600" />
              <span>Collect Student Fees</span>
            </button>
            <button
              onClick={() => onNavigate('fee-statement')}
              className="px-4 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-md text-white font-bold text-xs border border-white/20 transition-all flex items-center gap-2 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              <span>Fee Statements</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Key Treasury Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Today's Fee Collection</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
            ₹{todayCollection.toLocaleString('en-IN')}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1">
            {todayPayments.length} receipts issued today
          </p>
        </div>

        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Receipts Count</span>
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black">{payments.length}</div>
          <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium mt-1">
            Processed Payments
          </p>
        </div>

        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Outstanding Fee Dues</span>
            <div className="p-2 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400">
            ₹{totalPendingBalance.toLocaleString('en-IN')}
          </div>
          <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium mt-1">
            Across {pendingFeeStudents.length} student accounts
          </p>
        </div>

        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Term Revenue</span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black">
            ₹{totalMonthlyCollection.toLocaleString('en-IN')}
          </div>
          <p className="text-[11px] text-purple-600 dark:text-purple-400 font-medium mt-1">
            Verified Fee Ledger
          </p>
        </div>
      </div>

      {/* 3. Accountant Quick Action Modules */}
      <div className={`p-5 rounded-2xl border ${
        isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200/90 shadow-sm'
      }`}>
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
          Accountant Treasury Shortcuts
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <button
            onClick={() => onNavigate('fees')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-emerald-50/60'
            }`}
          >
            <Wallet className="w-5 h-5 text-emerald-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Fee Structures</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Setup & Head Fees</div>
          </button>

          <button
            onClick={() => onNavigate('fee-statement')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-emerald-50/60'
            }`}
          >
            <Users className="w-5 h-5 text-teal-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Student Fees</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Individual Fee Ledger</div>
          </button>

          <button
            onClick={() => onNavigate('fee-history')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-emerald-50/60'
            }`}
          >
            <CreditCard className="w-5 h-5 text-blue-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Payment History</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Receipts log & reprints</div>
          </button>

          <button
            onClick={() => onNavigate('fee-reports')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-emerald-50/60'
            }`}
          >
            <FileSpreadsheet className="w-5 h-5 text-indigo-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Fee Reports</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Defaulters & Daybook</div>
          </button>

          <button
            onClick={() => onNavigate('accounts')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-emerald-50/60'
            }`}
          >
            <TrendingUp className="w-5 h-5 text-purple-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Accounts & Ledger</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Income & Expense log</div>
          </button>

          <button
            onClick={() => onNavigate('payroll')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-emerald-50/60'
            }`}
          >
            <DollarSign className="w-5 h-5 text-amber-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">HR & Payroll</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Staff Salaries & Slips</div>
          </button>
        </div>
      </div>

      {/* 4. Recent Fee Receipts Table */}
      <div className={`p-5 rounded-2xl border ${
        isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
      }`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-emerald-500" />
            <span>Recent Fee Receipts</span>
          </h3>
          <button
            onClick={() => onNavigate('fee-history')}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>View All Receipts</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            No fee collection receipts recorded yet. Click "Collect Student Fees" to issue your first payment receipt.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className={`border-b text-[11px] font-semibold uppercase ${
                  isDark ? 'border-slate-800 text-slate-400 bg-slate-950/40' : 'border-slate-200 text-slate-500 bg-slate-50'
                }`}>
                  <th className="py-2.5 px-3">Receipt No</th>
                  <th className="py-2.5 px-3">Student Name</th>
                  <th className="py-2.5 px-3">Fee Head</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Payment Mode</th>
                  <th className="py-2.5 px-3 text-right">Amount Paid</th>
                  <th className="py-2.5 px-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {payments.slice(0, 5).map(p => (
                  <tr key={p.id} className={isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                    <td className="py-2.5 px-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {p.receiptNo}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                      {p.studentName}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                      {p.feeHead || 'Tuition Fee'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">
                      {p.date}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded font-bold text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {p.paymentMode || 'Cash'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-slate-900 dark:text-slate-100">
                      ₹{(p.paidAmount || p.totalAmount || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        onClick={() => onNavigate('fee-history')}
                        className="p-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-emerald-500 cursor-pointer"
                        title="Print Receipt"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
