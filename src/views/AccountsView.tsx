import React, { useState } from 'react';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  CreditCard,
  Plus,
  Search,
  Filter,
  Printer,
  Calendar,
  FileText,
  Building,
  CheckCircle2,
  Receipt,
  Download,
  DollarSign,
  ArrowUpRight,
  ArrowDownLeft,
  X,
  PieChart,
  Layers
} from 'lucide-react';
import { AccountVoucher, FeeCategory, SchoolStoreData } from '../types';
import { exportElementToPdf } from '../utils/pdfExport';
import { apiClient } from '../services/apiClient';

interface AccountsViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const AccountsView: React.FC<AccountsViewProps> = ({ store, onUpdateStore }) => {
  const [activeTab, setActiveTab] = useState<'daybook' | 'categories' | 'statements' | 'budgets'>('daybook');
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [isAddVoucherModalOpen, setIsAddVoucherModalOpen] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState<AccountVoucher | null>(null);

  // New Voucher Form
  const [vchType, setVchType] = useState<AccountVoucher['type'] | ''>('');
  const [vchCategory, setVchCategory] = useState('');
  const [vchAmount, setVchAmount] = useState<number | ''>('');
  const [vchPaymentMode, setVchPaymentMode] = useState<AccountVoucher['paymentMode'] | ''>('');
  const [vchAccountHead, setVchAccountHead] = useState('');
  const [vchPartyName, setVchPartyName] = useState('');
  const [vchDescription, setVchDescription] = useState('');
  const [vchReferenceNo, setVchReferenceNo] = useState('');

  const resetVoucherForm = () => {
    setVchType('');
    setVchCategory('');
    setVchAmount('');
    setVchPaymentMode('');
    setVchAccountHead('');
    setVchPartyName('');
    setVchDescription('');
    setVchReferenceNo('');
  };

  const vouchers = store.vouchers || [];
  const payments = store.payments || [];

  // Financial calculations
  const totalIncomeVouchers = vouchers
    .filter(v => v.type === 'Income / Receipt' || v.type === 'Fee Collection')
    .reduce((acc, v) => acc + v.amount, 0);

  const totalExpenseVouchers = vouchers
    .filter(v => v.type === 'Expense / Payment' || v.type === 'Vendor Payment')
    .reduce((acc, v) => acc + v.amount, 0);

  const totalFeeCollections = payments.reduce((acc, p) => acc + p.paidAmount, 0);
  const totalGrossInflow = totalIncomeVouchers;
  const netSurplus = totalGrossInflow - totalExpenseVouchers;

  // Fee category breakdown
  const categoryBreakdown: { [key in FeeCategory]?: number } = {};
  payments.forEach(p => {
    const head = store.feeHeads.find(h => h.title === p.feeHead);
    const cat = p.category || head?.category || 'Tuition Fee';
    categoryBreakdown[cat] = (categoryBreakdown[cat] || 0) + p.paidAmount;
  });

  const filteredVouchers = vouchers.filter(v => {
    const matchesSearch =
      v.voucherNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.partyName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      v.accountHead.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = typeFilter === 'All' || v.type === typeFilter;
    return matchesSearch && matchesType;
  });

  const handleCreateVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vchType || !vchCategory.trim() || !vchAmount || Number(vchAmount) <= 0 || !vchPaymentMode || !vchAccountHead.trim() || !vchPartyName.trim()) {
      alert('Please complete voucher type, category, amount, payment mode, account head and recipient/payer details.');
      return;
    }

    const newVoucher: AccountVoucher = {
      id: `vch-${Date.now()}`,
      voucherNo: `VCH-2026-${String(vouchers.length + 101).padStart(4, '0')}`,
      date: new Date().toISOString().split('T')[0],
      type: vchType as AccountVoucher['type'],
      category: vchCategory,
      amount: Number(vchAmount),
      paymentMode: vchPaymentMode as AccountVoucher['paymentMode'],
      accountHead: vchAccountHead,
      partyName: vchPartyName,
      description: vchDescription || `${vchCategory} transaction recorded`,
      referenceNo: vchReferenceNo || `REF-${Date.now().toString(36).toUpperCase()}`,
      recordedBy: 'Manoj Kumar Sahu (Accountant)'
    };

    onUpdateStore(prev => ({
      ...prev,
      vouchers: [newVoucher, ...(prev.vouchers || [])]
    }));

    apiClient.post('/api/accounts/campus-vouchers', newVoucher).catch(err => {
      console.warn('[AccountsView] Background voucher persist to server warning:', err.message);
    });

    setIsAddVoucherModalOpen(false);
    setSelectedVoucher(newVoucher);
  };

  return (
    <div className="tv-module-page tv-module-accounts space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5">
            <Wallet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            Accounts, Ledgers & Financial Treasury
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            General daybook, income/expense vouchers, bus/books/uniform/hostel fees allocation, and financial statements.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => { resetVoucherForm(); setIsAddVoucherModalOpen(true); }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Record Voucher
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-slate-500" />
            Print Ledger
          </button>
        </div>
      </div>

      {/* Financial Health KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-500" />
            Total Inflow / Receipts
          </span>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-['Outfit'] mt-1">
            ₹{totalGrossInflow.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Fees & general receipts</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1">
            <ArrowDownLeft className="w-3.5 h-3.5 text-rose-500" />
            Total Outflow / Expenses
          </span>
          <div className="text-2xl font-black text-rose-600 dark:text-rose-400 font-['Outfit'] mt-1">
            ₹{totalExpenseVouchers.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Fleet, utilities, provisions</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5 text-sky-500" />
            Net Treasury Balance
          </span>
          <div className={`text-2xl font-black font-['Outfit'] mt-1 ${netSurplus >= 0 ? 'text-sky-600 dark:text-sky-400' : 'text-rose-600'}`}>
            ₹{netSurplus.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Operational surplus reserve</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-indigo-500" />
            Total Vouchers Recorded
          </span>
          <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400 font-['Outfit'] mt-1">
            {vouchers.length} Vouchers
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Audited & GST aligned</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-6 flex-wrap">
        {[
          { key: 'daybook', label: `General Daybook & Vouchers (${vouchers.length})` },
          { key: 'categories', label: 'Fee Breakdown (Tuition, Bus, Books, Uniform, Hostel)' },
          { key: 'budgets', label: 'Budget & Financial Planning (Department Allocations)' },
          { key: 'statements', label: 'Financial Summary & Audit Report' }
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={`pb-3 text-xs font-bold transition-colors cursor-pointer border-b-2 -mb-[2px] ${
              activeTab === tab.key
                ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab: Budget & Financial Planning */}
      {activeTab === 'budgets' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <PieChart className="w-4 h-4 text-emerald-500" />
                Annual Institutional Budget &amp; Variance Planning ({store.profile.academicYear})
              </h2>
              <p className="text-xs text-slate-500">
                Track planned annual allocations vs. actual voucher utilization across school departments.
              </p>
            </div>
          </div>
          {(() => {
            const deptMap = new Map<string, { spent: number; receipts: number; count: number }>();
            vouchers.forEach((v: any) => {
              const head = String(v?.accountHead || v?.category || 'General Operations').trim() || 'General Operations';
              const entry = deptMap.get(head) || { spent: 0, receipts: 0, count: 0 };
              const amt = Number(v?.amount || 0) || 0;
              if (v?.type === 'Payment' || v?.type === 'Expense') entry.spent += amt;
              else if (v?.type === 'Receipt' || v?.type === 'Income') entry.receipts += amt;
              entry.count += 1;
              deptMap.set(head, entry);
            });
            const entries = [...deptMap.entries()].sort((a, b) => b[1].spent - a[1].spent);
            const totalSpentAll = entries.reduce((sum, [, e]) => sum + e.spent, 0);

            if (entries.length === 0) {
              return (
                <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-1.5">
                  <div className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    No departmental voucher activity recorded yet
                  </div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Record Payment or Receipt vouchers in the Daybook to view real departmental spending and budget utilization here.
                  </p>
                </div>
              );
            }

            return (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {entries.map(([dept, stats]) => {
                  const sharePct = totalSpentAll > 0 ? Math.min(100, Math.round((stats.spent / totalSpentAll) * 100)) : 0;
                  return (
                    <div
                      key={dept}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                        <span>{dept}</span>
                        <span className="font-mono text-emerald-600 dark:text-emerald-400">{sharePct}% of Spend</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${sharePct > 50 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                          style={{ width: `${sharePct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                        <span>Actual Spent: ₹{stats.spent.toLocaleString('en-IN')}</span>
                        <span>Receipts: ₹{stats.receipts.toLocaleString('en-IN')}</span>
                        <span>Vouchers: {stats.count}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* Tab 1: Daybook & Vouchers */}
      {activeTab === 'daybook' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3.5 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search vouchers by number, party name, account head, description..."
                className="w-full pl-9 pr-3.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                value={typeFilter}
                onChange={e => setTypeFilter(e.target.value)}
                className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 outline-none font-medium"
              >
                <option value="All">All Voucher Types</option>
                <option value="Income / Receipt">Income / Receipt</option>
                <option value="Expense / Payment">Expense / Payment</option>
                <option value="Fee Collection">Fee Collection</option>
                <option value="Vendor Payment">Vendor Payment</option>
              </select>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Voucher No & Date</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Party Name / Beneficiary</th>
                    <th className="px-4 py-3">Account Head & Category</th>
                    <th className="px-4 py-3">Payment Mode</th>
                    <th className="px-4 py-3 text-right">Amount (₹)</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredVouchers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-slate-400 text-xs">
                        No financial vouchers found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredVouchers.map(vch => {
                      const isIncome = vch.type === 'Income / Receipt' || vch.type === 'Fee Collection';
                      return (
                        <tr key={vch.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900 dark:text-slate-100 font-mono">
                              {vch.voucherNo}
                            </div>
                            <div className="text-[10.5px] text-slate-400">{vch.date}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                isIncome
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              }`}
                            >
                              {vch.type}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-200">
                            <div>{vch.partyName}</div>
                            <div className="text-[10.5px] text-slate-400 font-normal truncate max-w-[200px]">
                              {vch.description}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{vch.accountHead}</div>
                            <div className="text-[10px] text-slate-400">{vch.category}</div>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-600 dark:text-slate-300">
                            {vch.paymentMode}
                          </td>
                          <td className={`px-4 py-3 text-right font-black font-mono text-sm ${isIncome ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {isIncome ? '+' : '-'}₹{vch.amount.toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => setSelectedVoucher(vch)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                              title="Print Official Voucher"
                            >
                              <Printer className="w-3.5 h-3.5 text-emerald-600" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Category Breakdown (Tuition, Bus, Books, Uniform, Hostel) */}
      {activeTab === 'categories' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                title: 'Tuition & Academic Term Fee',
                category: 'Tuition Fee' as FeeCategory,
                desc: 'Core academic instruction, faculty salary support, and classroom technology',
                color: 'sky'
              },
              {
                title: 'Campus Bus Transport Fee',
                category: 'Bus Transport Fee' as FeeCategory,
                desc: 'GPS fleet maintenance, diesel fuel pool, route coordination, and driver staff',
                color: 'amber'
              },
              {
                title: 'Books & Academic Stationery Fee',
                category: 'Books & Material Fee' as FeeCategory,
                desc: 'CBSE / State textbooks, laboratory manuals, examination booklets, and study modules',
                color: 'indigo'
              },
              {
                title: 'Uniform & Sports Kit Fee',
                category: 'Uniform & Kit Fee' as FeeCategory,
                desc: 'School regular uniform, house athletic kits, winter blazers, and identification ties',
                color: 'purple'
              },
              {
                title: 'Hostel Accommodation & Mess Fee',
                category: 'Hostel & Mess Fee' as FeeCategory,
                desc: 'Residential room boarding, residential wardens, dining mess nutrition, and 24/7 security',
                color: 'emerald'
              },
              {
                title: 'Science & Computer Lab Fee',
                category: 'Science & Computer Lab Fee' as FeeCategory,
                desc: 'Physics, Chemistry, Biology apparatus, STEM consumables, and high-speed internet lab',
                color: 'teal'
              }
            ].map(cat => {
              const collected = categoryBreakdown[cat.category] || 0;
              return (
                <div
                  key={cat.title}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                      {cat.category}
                    </span>
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{cat.title}</h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      {cat.desc}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center">
                    <span className="text-xs font-semibold text-slate-500">Collected Realized:</span>
                    <span className="text-base font-black font-mono text-emerald-600 dark:text-emerald-400">
                      ₹{collected.toLocaleString()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Statements */}
      {activeTab === 'statements' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between border-b pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Income & Expenditure Balance Summary
              </h2>
              <p className="text-xs text-slate-500">Academic Financial Year {store.profile.academicYear}</p>
            </div>
            <button
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Audit Report
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase text-emerald-600 tracking-wider">
                Revenue & Inflow Heads
              </h3>
              <div className="p-4 bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-800/40 rounded-xl space-y-2 text-xs">
                <div className="flex justify-between">
                  <span>Student Fee Collections (Tuition, Bus, Books, Uniform, Hostel)</span>
                  <span className="font-mono font-bold">₹{totalFeeCollections.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Other Miscellaneous Receipts</span>
                  <span className="font-mono font-bold">₹{(totalGrossInflow - totalFeeCollections > 0 ? totalGrossInflow - totalFeeCollections : 0).toLocaleString()}</span>
                </div>
                <div className="pt-2 border-t border-emerald-200 flex justify-between font-bold text-emerald-800 dark:text-emerald-300">
                  <span>Total Gross Inflow</span>
                  <span className="font-mono">₹{totalGrossInflow.toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase text-rose-600 tracking-wider">
                Operating Outflow & Expenses
              </h3>
              <div className="p-4 bg-rose-50/40 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-800/40 rounded-xl space-y-2 text-xs">
                <div className="flex justify-between">
                  <span>Staff & Faculty Salaries</span>
                  <span className="font-mono font-bold">₹{(store.staff.reduce((a, s) => a + s.salaryBasic + s.salaryHra + s.salaryAllowances, 0)).toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span>Fleet Diesel, Utilities & Provisions</span>
                  <span className="font-mono font-bold">₹{totalExpenseVouchers.toLocaleString()}</span>
                </div>
                <div className="pt-2 border-t border-rose-200 flex justify-between font-bold text-rose-800 dark:text-rose-300">
                  <span>Total Operating Outflow</span>
                  <span className="font-mono">₹{totalExpenseVouchers.toLocaleString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Voucher */}
      {isAddVoucherModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Receipt className="w-5 h-5 text-emerald-600" />
                Record Financial Account Voucher
              </h3>
              <button onClick={() => setIsAddVoucherModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateVoucher} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Voucher Type *</label>
                  <select
                    value={vchType}
                    onChange={e => setVchType(e.target.value as any)}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                  >
                    <option value="Expense / Payment">Expense / Payment</option>
                    <option value="Income / Receipt">Income / Receipt</option>
                    <option value="Fee Collection">Fee Collection</option>
                    <option value="Vendor Payment">Vendor Payment</option>
                    <option value="Contra">Contra / Bank Transfer</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={vchAmount}
                    onChange={e => setVchAmount(Number(e.target.value))}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-mono font-bold text-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Recipient / Payer Name (Party Name) *
                </label>
                <input
                  type="text"
                  required
                  value={vchPartyName}
                  onChange={e => setVchPartyName(e.target.value)}
                  placeholder="e.g. BESCOM Karnataka, Green Fresh Agro, Student Name..."
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Account Head *</label>
                  <input
                    type="text"
                    required
                    value={vchAccountHead}
                    onChange={e => setVchAccountHead(e.target.value)}
                    placeholder="e.g. Electricity, Transport Diesel, Mess Provisions"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Payment Mode</label>
                  <select
                    value={vchPaymentMode}
                    onChange={e => setVchPaymentMode(e.target.value as any)}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                  >
                    <option value="Bank Transfer / NEFT">Bank Transfer / NEFT</option>
                    <option value="UPI / QR">UPI / QR</option>
                    <option value="Cash">Cash Voucher</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Card">Debit / Credit Card</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Description & Details
                </label>
                <textarea
                  rows={2}
                  value={vchDescription}
                  onChange={e => setVchDescription(e.target.value)}
                  placeholder="Detailed purpose of the transaction..."
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl p-2.5 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddVoucherModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                >
                  Record Voucher & Print
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PRINT PREVIEW: Account Voucher */}
      {selectedVoucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150 print:static print:p-0 print:bg-white print:overflow-visible">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-lg p-6 shadow-2xl relative print:border-none print:shadow-none print:w-full print:max-w-none print:p-6 print:m-0">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Official Financial Voucher
              </span>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  onClick={async () => {
                    const el = document.getElementById('printable-voucher-card');
                    if (el && selectedVoucher) {
                      await exportElementToPdf(el, `Voucher_${selectedVoucher.voucherNo}`, { scale: 2.5 });
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>

                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Voucher
                </button>
                <button onClick={() => setSelectedVoucher(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Voucher printable sheet */}
            <div id="printable-voucher-card" className="border-2 border-emerald-900/40 rounded-xl p-5 space-y-4 bg-emerald-50/20 text-xs">
              <div className="text-center border-b pb-3">
                <h2 className="text-lg font-black uppercase text-emerald-950 font-['Outfit']">
                  {store.profile.name}
                </h2>
                <p className="text-[11px] text-slate-600 font-medium">Bursar & Accounts Directorate</p>
                <div className="mt-1 font-mono font-bold text-sm text-slate-800">
                  VOUCHER: {selectedVoucher.voucherNo}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 text-[10px] block">Voucher Type:</span>
                  <strong className="text-emerald-800">{selectedVoucher.type}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Date:</span>
                  <span className="font-mono font-bold">{selectedVoucher.date}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Party / Payee:</span>
                  <strong className="text-sm">{selectedVoucher.partyName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Account Head:</span>
                  <strong>{selectedVoucher.accountHead}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Payment Mode:</span>
                  <span>{selectedVoucher.paymentMode}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Reference No:</span>
                  <span className="font-mono">{selectedVoucher.referenceNo}</span>
                </div>
              </div>

              <div className="p-3 bg-white border border-emerald-200 rounded-xl">
                <div className="text-slate-500 text-[10px]">Description:</div>
                <div className="font-medium text-slate-800 mt-0.5">{selectedVoucher.description}</div>
              </div>

              <div className="p-3 bg-emerald-100/70 rounded-xl flex justify-between items-center">
                <span className="font-bold text-slate-800 text-sm">TOTAL AMOUNT:</span>
                <span className="text-xl font-black font-mono text-emerald-900">
                  ₹{selectedVoucher.amount.toLocaleString()}
                </span>
              </div>

              <div className="pt-6 flex justify-between items-center text-[10px] text-slate-500 border-t">
                <div>Recorded By: <strong>{selectedVoucher.recordedBy}</strong></div>
                <div>Accounts Officer / Principal Stamp</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
