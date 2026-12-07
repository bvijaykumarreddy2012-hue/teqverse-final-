import React, { useState, useMemo } from 'react';
import {
  Users,
  GraduationCap,
  CalendarCheck,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Shield,
  Lock,
  Eye,
  EyeOff,
  Filter,
  DollarSign,
  Download,
  ArrowUpRight,
  ChevronRight,
  Building,
  UserCheck
} from 'lucide-react';
import { SchoolStoreData, TeacherStaff, UserRole } from '../types';
import { useTheme } from '../context/ThemeContext';
import { hasPermission } from '../services/permissionService';

interface ExecutiveStaffReportsWidgetProps {
  store: SchoolStoreData;
  currentRole: UserRole;
  onNavigate: (tab: any) => void;
}

export const ExecutiveStaffReportsWidget: React.FC<ExecutiveStaffReportsWidgetProps> = ({
  store,
  currentRole,
  onNavigate
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // Sub-tab toggles: Attendance vs Authorized Salary Visibility
  const [activeSubTab, setActiveSubTab] = useState<'attendance' | 'salary'>('attendance');

  // Attendance Filters
  const [selectedDept, setSelectedDept] = useState<string>('All');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('All');
  const [attendanceDate, setAttendanceDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [attendanceStatusFilter, setAttendanceStatusFilter] = useState<string>('All');

  // Salary Filters
  const [selectedSalaryMonth, setSelectedSalaryMonth] = useState<string>('2026-10');
  const [selectedSalaryDept, setSelectedSalaryDept] = useState<string>('All');

  // Authorization Check for Sensitive Salary Data
  const canViewSalary = useMemo(() => {
    const roleLower = String(currentRole).toLowerCase().trim();
    if (roleLower === 'super admin' || roleLower === 'principal' || roleLower === 'school admin') {
      return true;
    }
    // Check custom permissions in store.roles
    return hasPermission(store, currentRole, 'payroll', 'view') || hasPermission(store, currentRole, 'staff', 'view');
  }, [currentRole, store]);

  const canExportSalary = useMemo(() => {
    const roleLower = String(currentRole).toLowerCase().trim();
    if (roleLower === 'super admin' || roleLower === 'principal') return true;
    return hasPermission(store, currentRole, 'payroll', 'export');
  }, [currentRole, store]);

  // Available departments
  const availableDepts = useMemo(() => {
    const list = store.staff.map(s => s.department).filter(Boolean);
    const defaults = ['Academic / Teaching', 'Science & Technology', 'Mathematics', 'Languages', 'Administration', 'Sports'];
    return Array.from(new Set([...list, ...defaults])).sort();
  }, [store.staff]);

  // Filtered Staff for Attendance
  const filteredStaffForAttendance = useMemo(() => {
    return store.staff.filter(st => {
      if (selectedDept !== 'All' && st.department !== selectedDept) return false;
      if (selectedStaffId !== 'All' && st.id !== selectedStaffId) return false;
      return true;
    });
  }, [store.staff, selectedDept, selectedStaffId]);

  // Attendance Metrics for selected date & filtered staff
  const attendanceMetrics = useMemo(() => {
    const staffAttendanceList = store.staffAttendance || [];
    let present = 0;
    let absent = 0;
    let onLeave = 0;
    let late = 0;
    let unmarked = 0;

    const matchedRecords = filteredStaffForAttendance.map(st => {
      const rec = staffAttendanceList.find(a => a.staffId === st.id && a.date === attendanceDate);
      const status = rec ? rec.status : 'Not Marked';
      if (!rec) unmarked++;
      if (status === 'Present') present++;
      else if (status === 'Absent') absent++;
      else if (status === 'On Leave' || status === 'Half Day') onLeave++;
      else if (status === 'Late') late++;
      return { staff: st, status, record: rec };
    });

    const total = filteredStaffForAttendance.length;
    const marked = total - unmarked;
    const rate = marked > 0 ? Math.round((present / marked) * 100) : 0;

    return { total, present, absent, onLeave, late, unmarked, rate, matchedRecords };
  }, [filteredStaffForAttendance, store.staffAttendance, attendanceDate]);

  // Salary & Payroll Metrics (Strictly authorized)
  const salaryMetrics = useMemo(() => {
    if (!canViewSalary) {
      return { totalBasic: 0, totalNet: 0, totalPaid: 0, totalPending: 0, staffRows: [] };
    }

    const filtered = store.staff.filter(st => {
      if (selectedSalaryDept !== 'All' && st.department !== selectedSalaryDept) return false;
      return st.status === 'Active';
    });

    let totalBasic = 0;
    let totalNet = 0;
    let totalPaid = 0;
    let totalPending = 0;

    const staffRows = filtered.map(st => {
      const basic = Number(st.salaryBasic || 45000);
      const hra = Number(st.salaryHra || basic * 0.2);
      const allowances = Number(st.salaryAllowances || 5000);
      const deductions = Number(st.salaryDeductions || 3500);
      const net = basic + hra + allowances - deductions;

      totalBasic += basic;
      totalNet += net;

      // Payment state is not inferred from an employee ID. A payroll transaction must confirm disbursement.
      totalPending += net;

      return {
        staff: st,
        basic,
        hra,
        allowances,
        deductions,
        net,
        status: 'Not Run'
      };
    });

    return { totalBasic, totalNet, totalPaid, totalPending, staffRows };
  }, [canViewSalary, store.staff, selectedSalaryDept]);

  const handleExportSalaryCsv = () => {
    if (!canExportSalary) {
      alert('Permission Denied: You do not have Payroll Export authorization.');
      return;
    }
    const headers = ['Emp ID', 'Staff Name', 'Department', 'Designation', 'Basic (₹)', 'HRA (₹)', 'Allowances (₹)', 'Deductions (₹)', 'Net Salary (₹)', 'Payment Status'];
    const rows = salaryMetrics.staffRows.map(r => [
      r.staff.empId,
      r.staff.name,
      r.staff.department,
      r.staff.designation,
      r.basic,
      r.hra,
      r.allowances,
      r.deductions,
      r.net,
      r.status
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers, ...rows].map(e => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Executive_Payroll_Summary_${selectedSalaryMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className={`border rounded-2xl p-5 transition-all shadow-xs space-y-4 ${
      isDark ? 'bg-[#041226] border-slate-800' : 'bg-white border-slate-200'
    }`}>
      {/* Header & Section Toggles */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4 border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center font-bold">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                Executive Staff Attendance & Authorized Salary Hub
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                  Role-Guarded
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Departmental daily attendance rate and executive salary liability breakdown
              </p>
            </div>
          </div>
        </div>

        {/* Sub-tab Pills */}
        <div className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-bold">
          <button
            onClick={() => setActiveSubTab('attendance')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubTab === 'attendance'
                ? 'bg-white dark:bg-slate-800 text-purple-600 dark:text-purple-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            <span>Staff Attendance</span>
          </button>
          <button
            onClick={() => setActiveSubTab('salary')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeSubTab === 'salary'
                ? 'bg-white dark:bg-slate-800 text-purple-600 dark:text-purple-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            <span>Authorized Salary</span>
            {!canViewSalary && <Lock className="w-3 h-3 text-amber-500" />}
          </button>
        </div>
      </div>

      {/* VIEW 1: STAFF ATTENDANCE */}
      {activeSubTab === 'attendance' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Department Filter
              </label>
              <select
                value={selectedDept}
                onChange={e => setSelectedDept(e.target.value)}
                className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
              >
                <option value="All">All Departments</option>
                {availableDepts.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Staff Member
              </label>
              <select
                value={selectedStaffId}
                onChange={e => setSelectedStaffId(e.target.value)}
                className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
              >
                <option value="All">All Staff Members ({store.staff.length})</option>
                {store.staff.map(st => (
                  <option key={st.id} value={st.id}>{st.name} ({st.empId})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Attendance Date
              </label>
              <input
                type="date"
                value={attendanceDate}
                onChange={e => setAttendanceDate(e.target.value)}
                className="w-full text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
              />
            </div>
          </div>

          {/* Attendance KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
              <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">Total Staff</div>
              <div className="text-xl font-black text-slate-900 dark:text-white font-['Outfit'] mt-1">
                {attendanceMetrics.total}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Teaching & Ops</div>
            </div>

            <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20">
              <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Present Today</div>
              <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-['Outfit'] mt-1">
                {attendanceMetrics.present}
              </div>
              <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold mt-0.5">
                {attendanceMetrics.rate}% Present Rate
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/40 dark:bg-rose-950/20">
              <div className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400">Absent</div>
              <div className="text-xl font-black text-rose-600 dark:text-rose-400 font-['Outfit'] mt-1">
                {attendanceMetrics.absent}
              </div>
              <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">Unexcused / Absent</div>
            </div>

            <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20">
              <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">On Leave / Half-Day</div>
              <div className="text-xl font-black text-amber-600 dark:text-amber-400 font-['Outfit'] mt-1">
                {attendanceMetrics.onLeave}
              </div>
              <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">Authorized Leave</div>
            </div>

            <div className="p-3.5 rounded-xl border border-purple-200 dark:border-purple-800/60 bg-purple-50/40 dark:bg-purple-950/20">
              <div className="text-[10px] font-bold uppercase text-purple-700 dark:text-purple-400">Late Punches</div>
              <div className="text-xl font-black text-purple-600 dark:text-purple-400 font-['Outfit'] mt-1">
                {attendanceMetrics.late}
              </div>
              <div className="text-[10px] text-purple-600 dark:text-purple-400 mt-0.5">Biometric After 08:30</div>
            </div>
          </div>

          {/* Drill-down link */}
          <div className="flex items-center justify-between text-xs pt-1">
            <span className="text-slate-500 dark:text-slate-400">
              Looking for biometric logs or leave approvals?
            </span>
            <button
              onClick={() => onNavigate('attendance')}
              className="inline-flex items-center gap-1 font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              <span>View Full Staff Attendance Registry</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* VIEW 2: AUTHORIZED SALARY & PAYROLL VISIBILITY */}
      {activeSubTab === 'salary' && (
        <div className="space-y-4">
          {!canViewSalary ? (
            /* Permission Denied Privacy Shield */
            <div className="p-8 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                  Executive Salary Access Restricted
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1">
                  Staff compensation and payroll structures are confidential institutional records. Viewing requires explicit <span className="font-mono text-amber-600 font-semibold">canViewSalary</span> permission or an Executive / Super Admin role.
                </p>
              </div>
              <div className="text-[11px] text-slate-400 font-mono">
                Current Role: <strong>{currentRole}</strong> • Unauthorized for Payroll Inspection
              </div>
            </div>
          ) : (
            /* Authorized Salary Dashboard */
            <div className="space-y-4">
              {/* Filter & Actions Bar */}
              <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Payroll Period
                    </label>
                    <select
                      value={selectedSalaryMonth}
                      onChange={e => setSelectedSalaryMonth(e.target.value)}
                      className="text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                    >
                      <option value="2026-10">October 2026</option>
                      <option value="2026-09">September 2026</option>
                      <option value="2026-08">August 2026</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                      Department
                    </label>
                    <select
                      value={selectedSalaryDept}
                      onChange={e => setSelectedSalaryDept(e.target.value)}
                      className="text-xs p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                    >
                      <option value="All">All Departments</option>
                      {availableDepts.map(d => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleExportSalaryCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                    title="Export payroll breakdown"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-500" />
                    <span>Export Summary (CSV)</span>
                  </button>

                  <button
                    onClick={() => onNavigate('payroll')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs transition-colors shadow-sm cursor-pointer"
                  >
                    <span>Full Payroll View</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Salary KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40">
                  <div className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                    Total Salary Liability ({selectedSalaryMonth})
                  </div>
                  <div className="text-xl font-black text-slate-900 dark:text-white font-['Outfit'] mt-1">
                    ₹{salaryMetrics.totalNet.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {salaryMetrics.staffRows.length} Faculty &amp; Staff Members
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20">
                  <div className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                    Confirmed Disbursed
                  </div>
                  <div className="text-xl font-black text-emerald-600 dark:text-emerald-400 font-['Outfit'] mt-1">
                    ₹{salaryMetrics.totalPaid.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-0.5">
                    Transferred to Bank Accounts
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20">
                  <div className="text-[11px] font-bold uppercase text-amber-700 dark:text-amber-400">
                    Pending Processing
                  </div>
                  <div className="text-xl font-black text-amber-600 dark:text-amber-400 font-['Outfit'] mt-1">
                    ₹{salaryMetrics.totalPending.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
                    Awaiting final payroll run approval
                  </div>
                </div>
              </div>

              {/* Staff-wise Salary Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="p-2.5">Staff Name &amp; Emp ID</th>
                      <th className="p-2.5">Department</th>
                      <th className="p-2.5">Basic (₹)</th>
                      <th className="p-2.5">Allowances (₹)</th>
                      <th className="p-2.5">Net Salary (₹)</th>
                      <th className="p-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                    {salaryMetrics.staffRows.slice(0, 6).map((row, i) => (
                      <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                        <td className="p-2.5">
                          <div className="font-bold text-slate-900 dark:text-white">{row.staff.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{row.staff.empId}</div>
                        </td>
                        <td className="p-2.5 text-slate-500">{row.staff.department}</td>
                        <td className="p-2.5 font-mono">₹{row.basic.toLocaleString()}</td>
                        <td className="p-2.5 font-mono">₹{(row.hra + row.allowances).toLocaleString()}</td>
                        <td className="p-2.5 font-mono font-bold text-slate-900 dark:text-white">
                          ₹{row.net.toLocaleString()}
                        </td>
                        <td className="p-2.5">
                          {row.status === 'Paid' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Paid
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                              <Clock className="w-3.5 h-3.5" /> Not Run
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
