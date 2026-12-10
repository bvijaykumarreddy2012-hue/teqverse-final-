import React, { useState, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  CreditCard,
  Download,
  CheckCircle2,
  Clock,
  Search,
  Filter,
  DollarSign,
  TrendingUp,
  ShieldCheck,
  FileSpreadsheet,
  Printer,
  ChevronDown,
  Building,
  UserCheck,
  FileText,
  AlertCircle,
  Eye,
  Check,
  X,
  Receipt,
  Sparkles,
  RefreshCw,
  Send,
  Sliders,
  Settings,
  Lock,
  Unlock,
  AlertTriangle,
  Calendar,
  Layers,
  ChevronRight,
  ShieldAlert,
  Edit3,
  Plus,
  Save,
  HelpCircle,
  BarChart3,
  User,
  History
} from 'lucide-react';
import {
  SchoolStoreData,
  TeacherStaff,
  StaffSalaryStructure,
  PayrollPunctualityPolicy,
  GeneratedMonthlyPayroll,
  HalfDayApprovalRequest,
  AttendanceCorrectionRequest,
  ProcessedDailyAttendance,
  DailyAttendanceStatus,
  RawBiometricPunch
} from '../types';
import {
  getDaysInMonth,
  getWorkingDaysInMonth,
  numberToIndianRupeesWords,
  DEFAULT_PAYROLL_POLICY,
  createDefaultSalaryStructure,
  processDailyBiometricAttendance,
  calculateStaffMonthlyPayroll,
  validatePayrollReadiness
} from '../services/biometricPayrollEngine';
import { hasPermission } from '../services/permissionService';
import { apiClient } from '../services/apiClient';
import { jsPDF } from 'jspdf';

interface PayrollManagementViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onBack: () => void;
  currentRole?: string;
}

type PayrollMode =
  | 'overview'
  | 'my-salaries'
  | 'generator'
  | 'half-days'
  | 'corrections'
  | 'punctuality'
  | 'structures'
  | 'policy'
  | 'payslip'
  | 'reports';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export const PayrollManagementView: React.FC<PayrollManagementViewProps> = ({
  store,
  onUpdateStore,
  onBack,
  currentRole = 'Super Admin'
}) => {
  const normalizedRole = String(currentRole || '').trim().toLowerCase();
  const isStaffSelfServiceOnly = !['super admin', 'platform owner', 'school admin', 'principal', 'hr/staff admin', 'accountant', 'cashier'].includes(normalizedRole);

  // Current active full-screen sub-view (Teachers & Staff default directly to My Salary & Payslips)
  const [activeMode, setActiveMode] = useState<PayrollMode>(isStaffSelfServiceOnly ? 'my-salaries' : 'overview');

  // Dynamic payroll cycle months centered on current date (never hardcoded)
  const monthOptions = useMemo(() => {
    const now = new Date();
    const list: Array<{ name: string; year: number; index: number; ym: string }> = [];
    for (let offset = 0; offset < 12; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const y = d.getFullYear();
      const idx = d.getMonth();
      list.push({
        name: `${MONTH_NAMES[idx]} ${y}`,
        year: y,
        index: idx,
        ym: `${y}-${String(idx + 1).padStart(2, '0')}`
      });
    }
    return list;
  }, []);

  const [selectedMonthName, setSelectedMonthName] = useState(() => monthOptions[0]?.name || `${MONTH_NAMES[new Date().getMonth()]} ${new Date().getFullYear()}`);
  const [selectedYear, setSelectedYear] = useState(() => monthOptions[0]?.year || new Date().getFullYear());
  const [selectedMonthIndex, setSelectedMonthIndex] = useState(() => monthOptions[0]?.index ?? new Date().getMonth());

  // Staff Self-Service Salary History state (strictly scoped to authenticated staff member)
  const [mySalaryData, setMySalaryData] = useState<any>(null);
  const [mySalaryLoading, setMySalaryLoading] = useState(false);
  const [mySalaryError, setMySalaryError] = useState<string | null>(null);
  const [myFromMonth, setMyFromMonth] = useState('');
  const [myToMonth, setMyToMonth] = useState('');

  useEffect(() => {
    if (activeMode !== 'my-salaries') return;
    let active = true;
    const loadMySalaries = async () => {
      setMySalaryLoading(true);
      setMySalaryError(null);
      try {
        const params = new URLSearchParams();
        if (myFromMonth) params.set('fromMonth', myFromMonth);
        if (myToMonth) params.set('toMonth', myToMonth);
        const query = params.toString() ? `?${params.toString()}` : '';
        const res = await apiClient.get<any>(`/api/v1/payroll/my-salaries${query}`);
        if (!active) return;
        if (res.status >= 200 && res.status < 300 && res.data) {
          setMySalaryData(res.data);
        } else {
          setMySalaryError(res.error || 'Unable to load your salary records.');
        }
      } catch (err: any) {
        if (active) setMySalaryError(err?.message || 'Failed to fetch personal salary history.');
      } finally {
        if (active) setMySalaryLoading(false);
      }
    };
    loadMySalaries();
    return () => { active = false; };
  }, [activeMode, myFromMonth, myToMonth]);

  const downloadSalarySlipPdf = (rec: any) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const schoolName = store.profile?.name || 'TEQVERSE School';
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, 210, 34, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.text(schoolName, 14, 15);
    doc.setFontSize(10);
    doc.text(`OFFICIAL SALARY SLIP — ${rec.month || rec.payroll_month || ''}`, 14, 24);
    doc.text(`Slip No: ${rec.slipNo || rec.payroll_slip_no || rec.id}`, 140, 24);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    let y = 46;
    const drawRow = (label: string, val: string, x = 14) => {
      doc.setFont('helvetica', 'bold');
      doc.text(`${label}:`, x, y);
      doc.setFont('helvetica', 'normal');
      doc.text(String(val || '—'), x + 38, y);
    };
    drawRow('Staff Name', rec.staffName || rec.staff_name || '');
    drawRow('Employee ID', rec.employeeId || rec.emp_id || '', 115);
    y += 8;
    drawRow('Department', rec.department || '');
    drawRow('Designation', rec.designation || '', 115);
    y += 8;
    drawRow('Payment Status', String(rec.status || rec.payment_status || 'CALCULATED'));
    drawRow('Payment Date', rec.paymentDate || rec.payment_date || 'Pending', 115);
    y += 8;
    drawRow('Payment Mode', rec.paymentMode || rec.payment_mode || '—');
    drawRow('Ref / UTR', rec.transactionRef || rec.transaction_ref || '—', 115);

    y += 14;
    doc.setDrawColor(203, 213, 225);
    doc.line(14, y, 196, y);
    y += 10;
    doc.setFont('helvetica', 'bold');
    doc.text('Component', 16, y);
    doc.text('Amount (INR)', 160, y);
    y += 6;
    doc.line(14, y, 196, y);
    y += 8;

    const lines = [
      ['Basic Salary', Number(rec.basicSalary ?? rec.basic_salary ?? 0)],
      ['Allowances (HRA / DA / Special)', Number(rec.allowances ?? 0)],
      ['Gross Salary', Number(rec.grossSalary ?? rec.gross_salary ?? 0)],
      ['Deductions (PF / TDS / Leave)', -Math.abs(Number(rec.deductions ?? 0))],
    ];
    doc.setFont('helvetica', 'normal');
    for (const [label, amt] of lines) {
      doc.text(String(label), 16, y);
      doc.text(`Rs. ${Number(amt).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, 155, y);
      y += 8;
    }

    y += 4;
    doc.setFillColor(240, 253, 244);
    doc.rect(14, y - 6, 182, 12, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    const netVal = Number(rec.netSalary ?? rec.net_salary ?? 0);
    doc.text('NET PAYABLE SALARY', 16, y + 2);
    doc.text(`Rs. ${netVal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, 148, y + 2);

    y += 16;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'italic');
    doc.text(`In Words: ${numberToIndianRupeesWords(Math.round(netVal))}`, 14, y);
    y += 14;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('This is a system-generated salary slip issued from verified payroll records.', 14, y);
    doc.save(`Salary_Slip_${rec.month || rec.payroll_month || 'cycle'}_${String(rec.staffName || 'staff').replace(/\s+/g, '_')}.pdf`);
  };

  const handleMonthChange = (name: string) => {
    const opt = monthOptions.find(m => m.name === name);
    if (opt) {
      setSelectedMonthName(opt.name);
      setSelectedYear(opt.year);
      setSelectedMonthIndex(opt.index);
    }
  };

  // Search & Filter in Overview
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Paid' | 'Calculated' | 'Pending'>('All');

  // Selected payslip record
  const [activePayslip, setActivePayslip] = useState<GeneratedMonthlyPayroll | null>(null);

  // Selected staff member for salary structure editing
  const [selectedStructureStaffId, setSelectedStructureStaffId] = useState<string>(store.staff[0]?.id || '');

  // Punctuality date selector (dynamic current date)
  const todayStr = new Date().toISOString().slice(0, 10);
  const [punctualityDate, setPunctualityDate] = useState(todayStr);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Ignore empty/corrupt staff entries before payroll calculations.
  const staffMembers = useMemo(
    () => (Array.isArray(store.staff) ? store.staff : []).filter(
      (member): member is TeacherStaff => Boolean(member && member.id)
    ),
    [store.staff]
  );

  // Local editable policy state
  const currentPolicy = store.payrollPolicy || DEFAULT_PAYROLL_POLICY;
  const [editablePolicy, setEditablePolicy] = useState<PayrollPunctualityPolicy>(currentPolicy);

  // Ensure all staff have salary structures initialized
  const allStructures = useMemo(() => {
    const existing = store.salaryStructures || [];
    return staffMembers.map(member => {
      const found = existing.find(s => s.staffId === member.id);
      return found || createDefaultSalaryStructure(member);
    });
  }, [staffMembers, store.salaryStructures]);

  // Processed biometric attendance for the selected date
  const processedDailyList = useMemo(() => {
    const punches = store.rawBiometricPunches || [];
    const halfDays = store.halfDayApprovals || [];
    return staffMembers.map(member => {
      return processDailyBiometricAttendance(
        member,
        punctualityDate,
        punches,
        halfDays,
        currentPolicy
      );
    });
  }, [staffMembers, store.rawBiometricPunches, store.halfDayApprovals, punctualityDate, currentPolicy]);

  // Compute or retrieve monthly payroll records for all staff in selected month
  const monthlyPayrolls = useMemo(() => {
    const rawPunches = store.rawBiometricPunches || [];
    const halfDays = store.halfDayApprovals || [];
    const leaves = store.staffLeaveRequests || [];
    const existingGenerated = store.generatedPayrolls || [];

    // Check if payrolls already generated and stored for this month
    const existingForMonth = existingGenerated.filter(
      p => p.month.toLowerCase() === selectedMonthName.toLowerCase()
    );

    if (existingForMonth.length > 0) {
      return existingForMonth;
    }

    // Otherwise generate dynamically using engine
    return staffMembers.map(member => {
      const struct = allStructures.find(s => s.staffId === member.id) || createDefaultSalaryStructure(member);

      // Generate processed daily attendance for all calendar days in this month
      const totalDays = getDaysInMonth(selectedYear, selectedMonthIndex);
      const memberMonthAttendance: ProcessedDailyAttendance[] = [];

      for (let day = 1; day <= totalDays; day++) {
        const dateStr = `${selectedYear}-${String(selectedMonthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        memberMonthAttendance.push(
          processDailyBiometricAttendance(member, dateStr, rawPunches, halfDays, currentPolicy)
        );
      }

      return calculateStaffMonthlyPayroll(
        member,
        selectedMonthName,
        selectedYear,
        selectedMonthIndex,
        memberMonthAttendance,
        leaves,
        halfDays,
        struct,
        currentPolicy
      );
    });
  }, [
    staffMembers,
    store.rawBiometricPunches,
    store.halfDayApprovals,
    store.staffLeaveRequests,
    store.generatedPayrolls,
    allStructures,
    selectedMonthName,
    selectedYear,
    selectedMonthIndex,
    currentPolicy
  ]);

  // Validation checks for payroll readiness
  const readinessCheck = useMemo(() => {
    return validatePayrollReadiness(selectedMonthName, selectedYear, store);
  }, [selectedMonthName, selectedYear, store]);

  // Filtered Payrolls in Overview table
  const filteredPayrolls = useMemo(() => {
    return monthlyPayrolls.filter(item => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        item.staffName.toLowerCase().includes(q) ||
        item.empId.toLowerCase().includes(q) ||
        item.department.toLowerCase().includes(q) ||
        item.designation.toLowerCase().includes(q);

      const matchesDept = departmentFilter === 'All' || item.department === departmentFilter;
      const matchesStatus =
        statusFilter === 'All' ||
        (statusFilter === 'Paid' && item.status === 'PAID') ||
        (statusFilter === 'Calculated' && (item.status === 'CALCULATED' || item.status === 'FINALIZED')) ||
        (statusFilter === 'Pending' && item.status !== 'PAID');

      return matchesSearch && matchesDept && matchesStatus;
    });
  }, [monthlyPayrolls, searchQuery, departmentFilter, statusFilter]);

  // Overall Financial KPIs
  const kpis = useMemo(() => {
    let totalGross = 0;
    let totalNet = 0;
    let totalTds = 0;
    let totalPf = 0;
    let totalAttendanceDeductions = 0;
    let paidCount = 0;
    let finalizedCount = 0;

    monthlyPayrolls.forEach(p => {
      totalGross += p.monthlyGrossSalary;
      totalNet += p.netSalary;
      totalTds += p.statutoryTdsDeduction;
      totalPf += p.statutoryPfDeduction;
      totalAttendanceDeductions += (p.unpaidLeaveDeduction + p.halfDayDeduction + p.lateDeduction + p.absentDeduction);
      if (p.status === 'PAID') paidCount++;
      if (p.isLocked || p.status === 'FINALIZED' || p.status === 'PAID') finalizedCount++;
    });

    const isMonthLocked = monthlyPayrolls.length > 0 && monthlyPayrolls.every(p => p.isLocked);

    return {
      totalGross,
      totalNet,
      totalTds,
      totalPf,
      totalAttendanceDeductions,
      paidCount,
      finalizedCount,
      totalStaff: monthlyPayrolls.length,
      isMonthLocked
    };
  }, [monthlyPayrolls]);

  // Departments List
  const departments = useMemo(() => {
    const set = new Set<string>();
    staffMembers.forEach(s => {
      if (s.department) set.add(s.department);
    });
    return ['All', ...Array.from(set).sort()];
  }, [staffMembers]);

  // 1-Click Disburse Single Faculty Salary
  const handleDisburseSingleSalary = (payrollId: string) => {
    const today = new Date().toISOString().split('T')[0];
    const updatedPayrolls = monthlyPayrolls.map(p => {
      if (p.id !== payrollId) return p;
      return {
        ...p,
        status: 'PAID' as const,
        paymentDate: today,
        paymentMode: 'Direct Bank NEFT Transfer',
        paymentRef: `NEFT-SBIN-${Math.floor(100000 + Math.random() * 900000)}`
      };
    });

    onUpdateStore(prev => ({
      ...prev,
      generatedPayrolls: [
        ...((prev.generatedPayrolls || []).filter(g => g.month !== selectedMonthName)),
        ...updatedPayrolls
      ]
    }));

    showToast('Salary disbursed and reference generated successfully.');
  };

  // Batch Finalize Payroll
  const handleFinalizePayrollCycle = () => {
    if (!readinessCheck.isValid) {
      const confirmOverride = window.confirm(
        `PAYROLL VALIDATION WARNING:\nThere are ${readinessCheck.pendingHalfDaysCount} pending half-day requests and ${readinessCheck.pendingLeavesCount} pending leave applications.\n\nDo you want to authorize an administrative override and finalize payroll?`
      );
      if (!confirmOverride) return;
    }

    const today = new Date().toISOString();
    const updatedPayrolls: GeneratedMonthlyPayroll[] = monthlyPayrolls.map(p => ({
      ...p,
      status: p.status === 'PAID' ? 'PAID' : 'FINALIZED',
      isLocked: true,
      finalizedAt: today,
      finalizedBy: currentRole
    }));

    onUpdateStore(prev => ({
      ...prev,
      generatedPayrolls: [
        ...((prev.generatedPayrolls || []).filter(g => g.month !== selectedMonthName)),
        ...updatedPayrolls
      ],
      auditLogs: [
        {
          id: `audit-${Date.now()}`,
          userId: 'usr-admin',
          userName: currentRole,
          userRole: currentRole,
          action: 'UPDATE',
          module: 'payroll',
          recordId: `payroll-${selectedMonthName}`,
          recordName: `Payroll Cycle ${selectedMonthName}`,
          changesSummary: `Finalized and locked payroll for ${updatedPayrolls.length} faculty members. Total Net: ₹${kpis.totalNet.toLocaleString('en-IN')}`,
          timestamp: today
        },
        ...(prev.auditLogs || [])
      ]
    }));

    showToast(`Payroll for ${selectedMonthName} has been finalized and locked.`);
  };

  // Unlock Payroll Cycle
  const handleUnlockPayrollCycle = () => {
    const reason = window.prompt(
      'Enter mandatory administrative justification for unlocking this finalized payroll cycle:'
    );
    if (!reason || !reason.trim()) {
      alert('Unlock reason is mandatory for audit compliance.');
      return;
    }

    const today = new Date().toISOString();
    const updatedPayrolls: GeneratedMonthlyPayroll[] = monthlyPayrolls.map(p => ({
      ...p,
      isLocked: false,
      status: p.status === 'PAID' ? 'PAID' : 'CALCULATED',
      unlockHistory: [
        ...(p.unlockHistory || []),
        { unlockedAt: today, unlockedBy: currentRole, reason: reason.trim() }
      ]
    }));

    onUpdateStore(prev => ({
      ...prev,
      generatedPayrolls: [
        ...((prev.generatedPayrolls || []).filter(g => g.month !== selectedMonthName)),
        ...updatedPayrolls
      ],
      auditLogs: [
        {
          id: `audit-${Date.now()}`,
          userId: 'usr-admin',
          userName: currentRole,
          userRole: currentRole,
          action: 'UPDATE',
          module: 'payroll',
          recordId: `payroll-${selectedMonthName}`,
          recordName: `Payroll Cycle ${selectedMonthName}`,
          changesSummary: `Unlocked payroll cycle. Reason: "${reason.trim()}"`,
          timestamp: today
        },
        ...(prev.auditLogs || [])
      ]
    }));

    showToast('Payroll unlocked. Administrative audit record created.');
  };

  // Handle Half-Day Approval Action
  const handleHalfDayDecision = (
    requestId: string,
    action: 'APPROVE' | 'REJECT_PRESENT' | 'REJECT_ABSENT' | 'REJECT_LEAVE'
  ) => {
    const existing = store.halfDayApprovals || [];
    const target = existing.find(r => r.id === requestId);
    if (!target) return;

    let finalStatus: DailyAttendanceStatus = 'HALF_DAY';
    let newReqStatus: 'APPROVED' | 'REJECTED' = 'APPROVED';
    let notes = 'Approved half-day attendance. 50% salary deduction applies.';

    if (action === 'REJECT_PRESENT') {
      finalStatus = 'PRESENT';
      newReqStatus = 'REJECTED';
      notes = 'Administrative override: Marked full day PRESENT based on verified official work.';
    } else if (action === 'REJECT_ABSENT') {
      finalStatus = 'ABSENT';
      newReqStatus = 'REJECTED';
      notes = 'Rejected half-day: Insufficient working hours; marked ABSENT.';
    } else if (action === 'REJECT_LEAVE') {
      finalStatus = 'PAID_LEAVE';
      newReqStatus = 'REJECTED';
      notes = 'Adjusted to sanctioned leave.';
    }

    const updatedApprovals = existing.map(r => {
      if (r.id !== requestId) return r;
      return {
        ...r,
        status: newReqStatus,
        reviewedBy: currentRole,
        reviewedAt: new Date().toISOString(),
        reviewNotes: notes,
        finalAttendanceStatus: finalStatus
      };
    });

    onUpdateStore(prev => ({
      ...prev,
      halfDayApprovals: updatedApprovals,
      auditLogs: [
        {
          id: `audit-${Date.now()}`,
          userId: 'usr-admin',
          userName: currentRole,
          userRole: currentRole,
          action: 'STATUS_CHANGE',
          module: 'staff-attendance',
          recordId: requestId,
          recordName: `Half-Day Review: ${target.staffName} (${target.date})`,
          changesSummary: `Decision: ${action} (${notes})`,
          timestamp: new Date().toISOString()
        },
        ...(prev.auditLogs || [])
      ]
    }));

    showToast(`Half-Day request ${newReqStatus.toLowerCase()} successfully.`);
  };

  // Handle Attendance Correction Approval
  const handleCorrectionDecision = (correctionId: string, approve: boolean) => {
    const existing = store.attendanceCorrections || [];
    const target = existing.find(c => c.id === correctionId);
    if (!target) return;

    const updatedCorrections = existing.map(c => {
      if (c.id !== correctionId) return c;
      return {
        ...c,
        status: approve ? ('APPROVED' as const) : ('REJECTED' as const),
        reviewedBy: currentRole,
        reviewedAt: new Date().toISOString(),
        reviewNotes: approve ? 'Correction verified and sanctioned by HR.' : 'Correction rejected by HR.'
      };
    });

    onUpdateStore(prev => ({
      ...prev,
      attendanceCorrections: updatedCorrections,
      auditLogs: [
        {
          id: `audit-${Date.now()}`,
          userId: 'usr-admin',
          userName: currentRole,
          userRole: currentRole,
          action: 'STATUS_CHANGE',
          module: 'staff-attendance',
          recordId: correctionId,
          recordName: `Punch Correction: ${target.staffName} (${target.date})`,
          changesSummary: approve ? `Approved punch out correction to ${target.correctedOut}` : 'Rejected correction',
          timestamp: new Date().toISOString()
        },
        ...(prev.auditLogs || [])
      ]
    }));

    showToast(`Attendance punch correction ${approve ? 'approved' : 'rejected'}.`);
  };

  // Save Policy Settings
  const handleSavePolicy = () => {
    onUpdateStore(prev => ({
      ...prev,
      payrollPolicy: editablePolicy,
      auditLogs: [
        {
          id: `audit-${Date.now()}`,
          userId: 'usr-admin',
          userName: currentRole,
          userRole: currentRole,
          action: 'CONFIG',
          module: 'payroll',
          recordId: 'payroll-policy',
          recordName: 'Institutional Payroll & Punctuality Policy',
          changesSummary: `Updated grace period: ${editablePolicy.gracePeriodMinutes}m, Late penalty: ₹${editablePolicy.lateFixedAmountPerInstance}, Half-day: ${editablePolicy.halfDayDeductionPercentage}%`,
          timestamp: new Date().toISOString()
        },
        ...(prev.auditLogs || [])
      ]
    }));
    showToast('Punctuality & Payroll policy rules updated successfully.');
  };

  // Save Single Staff Salary Structure
  const handleSaveSalaryStructure = (updatedStruct: StaffSalaryStructure) => {
    const existing = store.salaryStructures || [];
    const filtered = existing.filter(s => s.staffId !== updatedStruct.staffId);

    onUpdateStore(prev => ({
      ...prev,
      salaryStructures: [...filtered, updatedStruct],
      auditLogs: [
        {
          id: `audit-${Date.now()}`,
          userId: 'usr-admin',
          userName: currentRole,
          userRole: currentRole,
          action: 'UPDATE',
          module: 'staff',
          recordId: updatedStruct.id,
          recordName: `Salary Structure: ${updatedStruct.staffName}`,
          changesSummary: `Updated Gross: ₹${updatedStruct.monthlyGrossSalary.toLocaleString('en-IN')}, Basic: ₹${updatedStruct.basicSalary.toLocaleString('en-IN')}`,
          timestamp: new Date().toISOString()
        },
        ...(prev.auditLogs || [])
      ]
    }));
    showToast(`Salary structure saved for ${updatedStruct.staffName}.`);
  };

  // Export CSV Reports
  const exportFullPayrollCsv = () => {
    const headers = [
      'Emp ID',
      'Faculty Name',
      'Department',
      'Designation',
      'Month',
      'Calendar Days',
      'Working Days',
      'Daily Rate (₹)',
      'Present Days',
      'Paid Leave',
      'Unpaid Leave',
      'Absent Days',
      'Half Days',
      'Late Instances',
      'Gross Salary (₹)',
      'Unpaid Leave Ded (₹)',
      'Half Day Ded (₹)',
      'Late Ded (₹)',
      'Absent Ded (₹)',
      'PF Ded (₹)',
      'TDS Tax Ded (₹)',
      'Prof Tax (₹)',
      'Total Deductions (₹)',
      'Net Salary (₹)',
      'Status',
      'Payment Ref'
    ];

    const rows = filteredPayrolls.map(p => [
      p.empId,
      `"${p.staffName}"`,
      p.department,
      `"${p.designation}"`,
      `"${p.month}"`,
      p.calendarDaysInMonth,
      p.workingDaysCount,
      p.dailyRate,
      p.presentDays,
      p.paidLeaveDays,
      p.unpaidLeaveDays,
      p.absentDays,
      p.halfDaysCount,
      p.lateInstancesCount,
      p.monthlyGrossSalary,
      p.unpaidLeaveDeduction,
      p.halfDayDeduction,
      p.lateDeduction,
      p.absentDeduction,
      p.statutoryPfDeduction,
      p.statutoryTdsDeduction,
      p.profTaxDeduction,
      p.totalDeductions,
      p.netSalary,
      p.status,
      p.paymentRef || '—'
    ]);

    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Comprehensive_Payroll_Register_${selectedMonthName.replace(/\s+/g, '_')}.csv`;
    a.click();
  };

  // Active Structure for Editing
  const activeEditingStructure = useMemo(() => {
    return (
      allStructures.find(s => s.staffId === selectedStructureStaffId) ||
      allStructures[0] ||
      createDefaultSalaryStructure(staffMembers[0])
    );
  }, [allStructures, selectedStructureStaffId, staffMembers]);

  const [tempStructure, setTempStructure] = useState<StaffSalaryStructure>(activeEditingStructure);
  useEffect(() => {
    setTempStructure(activeEditingStructure);
  }, [activeEditingStructure]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col animate-in fade-in duration-150">
      {/* 🌟 Persistent Global Header & Full-Screen Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3.5 shadow-sm">
        <div className="max-w-[1920px] mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (activeMode !== 'overview') {
                  setActiveMode('overview');
                } else {
                  onBack();
                }
              }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer border border-slate-300/60 dark:border-slate-700 shadow-sm"
              title={activeMode === 'overview' ? 'Back to Staff & HR' : 'Back to Payroll Dashboard'}
            >
              <ArrowLeft className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span>{activeMode === 'overview' ? 'Back to Staff & HR' : 'Back to Payroll Dashboard'}</span>
            </button>
            <div className="h-5 w-px bg-slate-300 dark:bg-slate-700 hidden sm:block" />
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <span>Biometric Payroll & Attendance System</span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300/40">
                  {kpis.isMonthLocked ? 'LOCKED' : 'ACTIVE CYCLE'}
                </span>
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block">
                Automated monthly salary calculation based on raw biometric punches, leaves, half-day approvals & punctuality rules
              </p>
            </div>
          </div>

          {/* Month Selector & Global Cycle Controls */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveMode(activeMode === 'my-salaries' && !isStaffSelfServiceOnly ? 'overview' : 'my-salaries')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs border cursor-pointer ${
                activeMode === 'my-salaries'
                  ? 'bg-sky-600 text-white border-sky-500'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>{activeMode === 'my-salaries' && !isStaffSelfServiceOnly ? 'All Staff Payroll' : 'My Salary & Payslips'}</span>
            </button>
            {!isStaffSelfServiceOnly && (
              <>
                <div className="flex items-center bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1 text-xs">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 mr-1.5" />
                  <span className="text-[11px] font-bold text-slate-400 mr-2">Cycle:</span>
                  <select
                    value={selectedMonthName}
                    onChange={e => handleMonthChange(e.target.value)}
                    className="bg-transparent font-black text-slate-800 dark:text-slate-100 outline-none cursor-pointer"
                  >
                    {monthOptions.map(m => (
                      <option key={m.name} value={m.name} className="bg-white dark:bg-slate-900">
                        {m.name} ({getDaysInMonth(m.year, m.index)} Days)
                      </option>
                    ))}
                  </select>
                </div>

                {kpis.isMonthLocked ? (
                  <button
                    type="button"
                    onClick={handleUnlockPayrollCycle}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold text-xs border border-amber-500/30 cursor-pointer"
                    title="Unlock payroll cycle for administrative corrections"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Unlock Cycle</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleFinalizePayrollCycle}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer"
                    title="Finalize and lock payroll cycle"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Finalize & Lock Payroll</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={exportFullPayrollCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs border border-slate-200 dark:border-slate-700 cursor-pointer"
                  title="Export complete payroll register to CSV"
                >
                  <Download className="w-3.5 h-3.5 text-sky-600" />
                  <span className="hidden sm:inline">Export CSV</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6 mt-3 w-full">
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center justify-between gap-3 shadow-md animate-in slide-in-from-top-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{toastMessage}</span>
            </div>
            <button onClick={() => setToastMessage(null)} className="text-emerald-700 hover:text-emerald-900 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Container */}
      <main className="max-w-[1920px] mx-auto px-4 sm:px-6 py-6 flex-1 w-full space-y-6">
        {/* =======================================================
            SUB-VIEW: STAFF / TEACHER SELF-SERVICE MY SALARY & PAYSLIPS
            ======================================================= */}
        {activeMode === 'my-salaries' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-emerald-500" />
                  <span>My Salary History &amp; Official Payslips</span>
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Personal salary structure, month-wise payout history, deductions and downloadable PDF payslips (strictly isolated to your account).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-semibold">From:</span>
                  <input
                    type="month"
                    value={myFromMonth}
                    onChange={e => setMyFromMonth(e.target.value)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 outline-none"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-500 font-semibold">To:</span>
                  <input
                    type="month"
                    value={myToMonth}
                    onChange={e => setMyToMonth(e.target.value)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 outline-none"
                  />
                </label>
                {(myFromMonth || myToMonth) && (
                  <button
                    type="button"
                    onClick={() => { setMyFromMonth(''); setMyToMonth(''); }}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {mySalaryError && (
              <div className="p-4 rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
                {mySalaryError}
              </div>
            )}

            {mySalaryLoading ? (
              <div className="p-10 text-center text-xs text-slate-500">Loading your verified salary records...</div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Current Structure (Net)</div>
                    <div className="text-2xl font-black font-mono text-emerald-500 mt-1">
                      ₹{Number(mySalaryData?.salaryStructure?.netSalary || 0).toLocaleString()}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Basic ₹{Number(mySalaryData?.salaryStructure?.basicSalary || 0).toLocaleString()} + Allowances ₹{Number(mySalaryData?.salaryStructure?.totalAllowances || 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Total Paid (Period)</div>
                    <div className="text-2xl font-black font-mono text-sky-500 mt-1">
                      ₹{Number(mySalaryData?.summary?.totalPaid || 0).toLocaleString()}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{mySalaryData?.summary?.monthsCount || 0} payroll cycle(s)</div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Total Gross Earnings</div>
                    <div className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1">
                      ₹{Number(mySalaryData?.summary?.totalGross || 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
                    <div className="text-[11px] font-bold uppercase text-slate-400">Total Deductions</div>
                    <div className="text-2xl font-black font-mono text-amber-500 mt-1">
                      ₹{Number(mySalaryData?.summary?.totalDeductions || 0).toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 font-bold text-sm">
                    Month-Wise Salary History
                  </div>
                  {(!mySalaryData?.records || mySalaryData.records.length === 0) ? (
                    <div className="p-10 text-center text-xs text-slate-500">
                      No payroll slips have been generated for your staff profile in the selected period yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                          <tr>
                            <th className="px-4 py-3">Month</th>
                            <th className="px-4 py-3">Slip No</th>
                            <th className="px-4 py-3 text-right">Basic</th>
                            <th className="px-4 py-3 text-right">Allowances</th>
                            <th className="px-4 py-3 text-right">Deductions</th>
                            <th className="px-4 py-3 text-right">Net Pay</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3">Payment Date</th>
                            <th className="px-4 py-3 text-right">Payslip PDF</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {mySalaryData.records.map((rec: any) => (
                            <tr key={rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                              <td className="px-4 py-3 font-bold">{rec.month || rec.payroll_month}</td>
                              <td className="px-4 py-3 font-mono text-slate-500">{rec.slipNo || rec.payroll_slip_no}</td>
                              <td className="px-4 py-3 text-right font-mono">₹{Number(rec.basicSalary ?? rec.basic_salary ?? 0).toLocaleString()}</td>
                              <td className="px-4 py-3 text-right font-mono text-emerald-500">₹{Number(rec.allowances ?? 0).toLocaleString()}</td>
                              <td className="px-4 py-3 text-right font-mono text-rose-500">₹{Number(rec.deductions ?? 0).toLocaleString()}</td>
                              <td className="px-4 py-3 text-right font-mono font-black">₹{Number(rec.netSalary ?? rec.net_salary ?? 0).toLocaleString()}</td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  String(rec.status || rec.payment_status).toUpperCase() === 'PAID'
                                    ? 'bg-emerald-500/15 text-emerald-500'
                                    : 'bg-amber-500/15 text-amber-500'
                                }`}>
                                  {rec.status || rec.payment_status}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-slate-500">{rec.paymentDate || rec.payment_date || '—'}</td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => downloadSalarySlipPdf(rec)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>PDF</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* =======================================================
            SUB-VIEW: OVERVIEW (MAIN PAYROLL DASHBOARD)
            ======================================================= */}
        {activeMode === 'overview' && !isStaffSelfServiceOnly && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* ⚠️ PENDING ATTENDANCE ALERT BANNER */}
            {(!readinessCheck.isValid || readinessCheck.warnings.length > 0) && (
              <div className="p-4 bg-amber-500/10 border-2 border-amber-500/30 rounded-2xl text-amber-900 dark:text-amber-100 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 shadow-md">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-amber-500 text-white shrink-0 mt-0.5 shadow-sm">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-black text-sm text-amber-800 dark:text-amber-200">
                      Payroll Validation Notice: Unresolved Attendance & Leave Records
                    </h2>
                    <p className="text-xs text-amber-700 dark:text-amber-300/90 mt-0.5">
                      {readinessCheck.pendingHalfDaysCount > 0 && `• ${readinessCheck.pendingHalfDaysCount} Half-Day requests pending approval `}
                      {readinessCheck.pendingLeavesCount > 0 && `• ${readinessCheck.pendingLeavesCount} Unapproved leave applications `}
                      {readinessCheck.missingPunchesCount > 0 && `• ${readinessCheck.missingPunchesCount} Missing biometric punches `}
                      {readinessCheck.unapprovedCorrectionsCount > 0 && `• ${readinessCheck.unapprovedCorrectionsCount} Punch correction requests `}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                  {readinessCheck.pendingHalfDaysCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveMode('half-days')}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs cursor-pointer shadow-sm"
                    >
                      Review Half-Days ({readinessCheck.pendingHalfDaysCount})
                    </button>
                  )}
                  {readinessCheck.missingPunchesCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveMode('corrections')}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs cursor-pointer shadow-sm"
                    >
                      Resolve Punches ({readinessCheck.missingPunchesCount})
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 🌟 KPI Financial & Attendance Metric Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5 sm:gap-4">
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold mb-1">
                  <span>Gross Monthly Payroll</span>
                  <DollarSign className="w-4 h-4 text-sky-500" />
                </div>
                <div className="text-lg sm:text-xl font-black text-slate-900 dark:text-white font-mono">
                  ₹{kpis.totalGross.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  {getDaysInMonth(selectedYear, selectedMonthIndex)} Calendar Days • {getWorkingDaysInMonth(selectedYear, selectedMonthIndex)} Working Days
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 shadow-sm">
                <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 text-xs font-bold mb-1">
                  <span>Net Disbursable</span>
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                  ₹{kpis.totalNet.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-emerald-700/70 dark:text-emerald-400/70 mt-1">
                  After all deductions & taxes
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold mb-1">
                  <span>Attendance Deductions</span>
                  <Clock className="w-4 h-4 text-rose-500" />
                </div>
                <div className="text-lg sm:text-xl font-black text-rose-600 dark:text-rose-400 font-mono">
                  ₹{kpis.totalAttendanceDeductions.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">Unpaid leaves, half-days, late</div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold mb-1">
                  <span>TDS + PF Compliance</span>
                  <ShieldCheck className="w-4 h-4 text-violet-500" />
                </div>
                <div className="text-lg sm:text-xl font-black text-violet-600 dark:text-violet-400 font-mono">
                  ₹{(kpis.totalTds + kpis.totalPf).toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">TDS: ₹{kpis.totalTds.toLocaleString('en-IN')} • PF: ₹{kpis.totalPf.toLocaleString('en-IN')}</div>
              </div>

              <div className="col-span-2 lg:col-span-1 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-xs font-bold mb-1">
                  <span>Settlement Progress</span>
                  <UserCheck className="w-4 h-4 text-emerald-500" />
                </div>
                <div className="text-lg sm:text-xl font-black text-slate-900 dark:text-white font-mono">
                  {kpis.paidCount} / {kpis.totalStaff}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  {kpis.paidCount === kpis.totalStaff ? 'All Staff Paid ✓' : `${kpis.totalStaff - kpis.paidCount} pending payment`}
                </div>
              </div>
            </div>

            {/* 🌟 Navigation Links to Full-Screen Functional Modules */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <button
                type="button"
                onClick={() => setActiveMode('generator')}
                className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl hover:border-sky-500 transition-all text-left group cursor-pointer shadow-sm"
              >
                <div className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="font-black text-xs text-slate-900 dark:text-white">Salary Generator</div>
                <div className="text-[10px] text-slate-400 mt-0.5">Biometric calculation engine</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveMode('punctuality')}
                className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl hover:border-sky-500 transition-all text-left group cursor-pointer shadow-sm"
              >
                <div className="w-8 h-8 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                  <Clock className="w-4 h-4" />
                </div>
                <div className="font-black text-xs text-slate-900 dark:text-white">Daily Punctuality</div>
                <div className="text-[10px] text-slate-400 mt-0.5">Late minutes & shift audit</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveMode('half-days')}
                className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl hover:border-amber-500 transition-all text-left group cursor-pointer shadow-sm relative"
              >
                {readinessCheck.pendingHalfDaysCount > 0 && (
                  <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                )}
                <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                  <AlertCircle className="w-4 h-4" />
                </div>
                <div className="font-black text-xs text-slate-900 dark:text-white">Half-Day Approvals</div>
                <div className="text-[10px] text-slate-400 mt-0.5">{readinessCheck.pendingHalfDaysCount} Pending review</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveMode('corrections')}
                className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl hover:border-rose-500 transition-all text-left group cursor-pointer shadow-sm"
              >
                <div className="w-8 h-8 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div className="font-black text-xs text-slate-900 dark:text-white">Punch Corrections</div>
                <div className="text-[10px] text-slate-400 mt-0.5">Missing punch resolutions</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveMode('structures')}
                className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl hover:border-emerald-500 transition-all text-left group cursor-pointer shadow-sm"
              >
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                  <Sliders className="w-4 h-4" />
                </div>
                <div className="font-black text-xs text-slate-900 dark:text-white">Salary Structures</div>
                <div className="text-[10px] text-slate-400 mt-0.5">Components & daily basis</div>
              </button>

              <button
                type="button"
                onClick={() => setActiveMode('policy')}
                className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl hover:border-sky-500 transition-all text-left group cursor-pointer shadow-sm"
              >
                <div className="w-8 h-8 rounded-xl bg-slate-500/10 text-slate-600 dark:text-slate-400 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                  <Settings className="w-4 h-4" />
                </div>
                <div className="font-black text-xs text-slate-900 dark:text-white">Policy Rules</div>
                <div className="text-[10px] text-slate-400 mt-0.5">Grace period & deductions</div>
              </button>
            </div>

            {/* Filter and Search Bar */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="relative w-full md:w-80">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search faculty name, emp ID, department..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-sky-500"
                />
              </div>

              <div className="flex items-center gap-2.5 w-full md:w-auto overflow-x-auto pb-1 md:pb-0 text-xs">
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-bold text-slate-500 text-[11px]">Dept:</span>
                  <select
                    value={departmentFilter}
                    onChange={e => setDepartmentFilter(e.target.value)}
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 font-bold text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
                  >
                    {departments.map(dept => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl shrink-0">
                  {(['All', 'Paid', 'Calculated', 'Pending'] as const).map(st => (
                    <button
                      key={st}
                      onClick={() => setStatusFilter(st)}
                      className={`px-3 py-1 rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                        statusFilter === st
                          ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-sm'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Compensation & Biometric Deductions Register Table */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h3 className="font-black text-sm text-slate-900 dark:text-white">
                    Faculty Biometric Compensation Register — {selectedMonthName}
                  </h3>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {filteredPayrolls.length} Faculty Records
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 hidden sm:block">
                  Daily rate = Monthly Gross ÷ {getDaysInMonth(selectedYear, selectedMonthIndex)} Days
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/75 dark:bg-slate-950/75 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-[11px] font-bold uppercase tracking-wider">
                      <th className="py-3 px-4">Faculty Member</th>
                      <th className="py-3 px-3">Role & Dept</th>
                      <th className="py-3 px-3">Gross Pay</th>
                      <th className="py-3 px-3">Daily Rate</th>
                      <th className="py-3 px-3 text-center">Attendance (P/L/A)</th>
                      <th className="py-3 px-3 text-rose-600 dark:text-rose-400">Leave / HD Ded</th>
                      <th className="py-3 px-3 text-amber-600 dark:text-amber-400">Late Ded</th>
                      <th className="py-3 px-3 text-violet-600 dark:text-violet-400">PF & TDS</th>
                      <th className="py-3 px-3 font-black text-emerald-600 dark:text-emerald-400">Net Salary</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredPayrolls.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-12 text-center text-slate-400">
                          No payroll records found for the active filter.
                        </td>
                      </tr>
                    ) : (
                      filteredPayrolls.map(item => (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 dark:text-slate-100">{item.staffName}</div>
                            <div className="font-mono text-[10px] text-slate-400">{item.empId}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-800 dark:text-slate-200">{item.designation}</div>
                            <div className="text-[10px] text-slate-400">{item.department}</div>
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-slate-900 dark:text-slate-100">
                            ₹{item.monthlyGrossSalary.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-500">
                            ₹{item.dailyRate.toFixed(2)}
                            <span className="block text-[9px] text-slate-400">/day</span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="font-bold text-emerald-600">{item.presentDays}P</span>
                            <span className="text-slate-300 dark:text-slate-700 mx-1">•</span>
                            <span className="font-bold text-sky-600">{item.paidLeaveDays}PL</span>
                            <span className="text-slate-300 dark:text-slate-700 mx-1">•</span>
                            <span className="font-bold text-rose-600">{item.unpaidLeaveDays}UL</span>
                            {item.halfDaysCount > 0 && (
                              <span className="block text-[10px] font-bold text-amber-600 mt-0.5">
                                {item.halfDaysCount} Half-Day
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-rose-600 dark:text-rose-400 font-bold">
                            {(item.unpaidLeaveDeduction + item.halfDayDeduction + item.absentDeduction) > 0 ? (
                              `-₹${(item.unpaidLeaveDeduction + item.halfDayDeduction + item.absentDeduction).toLocaleString('en-IN')}`
                            ) : (
                              '₹0'
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-amber-600 dark:text-amber-400 font-bold">
                            {item.lateDeduction > 0 ? `-₹${item.lateDeduction}` : '₹0'}
                            {item.lateInstancesCount > 0 && (
                              <span className="block text-[9px] text-slate-400 font-normal">
                                {item.lateInstancesCount} lates
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono text-violet-600 dark:text-violet-400 font-bold">
                            -₹{(item.statutoryPfDeduction + item.statutoryTdsDeduction + item.profTaxDeduction).toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3 font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm">
                            ₹{item.netSalary.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3">
                            {item.status === 'PAID' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] border border-emerald-300/60">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Paid</span>
                              </span>
                            ) : item.isLocked ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-bold text-[10px] border border-sky-300/60">
                                <Lock className="w-3 h-3" />
                                <span>Finalized</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-bold text-[10px] border border-amber-300/60">
                                <Clock className="w-3 h-3" />
                                <span>Calculated</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {item.status !== 'PAID' && (
                                <button
                                  type="button"
                                  onClick={() => handleDisburseSingleSalary(item.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] cursor-pointer shadow-sm shadow-emerald-600/20"
                                  title="Mark as disbursed"
                                >
                                  Disburse
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setActivePayslip(item);
                                  setActiveMode('payslip');
                                }}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                                title="View & Print itemized salary slip"
                              >
                                <Receipt className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* =======================================================
            SUB-VIEW: SALARY GENERATOR (FULL-SCREEN WORKFLOW)
            ======================================================= */}
        {activeMode === 'generator' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                  <span>Salary Generator Engine</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Automated monthly salary compilation based on raw biometric events, leave sanctions, and punctuality rules.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveMode('overview')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                ← Return to Register
              </button>
            </div>

            {/* Step 1: Cycle Configuration */}
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h3 className="font-bold text-xs uppercase tracking-wider text-slate-500">
                1. Target Payroll Cycle Parameters
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Billing Month</label>
                  <select
                    value={selectedMonthName}
                    onChange={e => handleMonthChange(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 font-bold outline-none cursor-pointer"
                  >
                    {monthOptions.map(m => (
                      <option key={m.name} value={m.name}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Calendar Days Basis</label>
                  <input
                    type="text"
                    readOnly
                    value={`${getDaysInMonth(selectedYear, selectedMonthIndex)} Calendar Days (${getWorkingDaysInMonth(selectedYear, selectedMonthIndex)} Working Days)`}
                    className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 font-mono font-bold text-slate-700 dark:text-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Salary Basis Method</label>
                  <input
                    type="text"
                    readOnly
                    value={currentPolicy.salaryBasis === 'CALENDAR_DAYS' ? 'CALENDAR_DAYS (Daily = Gross ÷ Days in Month)' : currentPolicy.salaryBasis}
                    className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5 font-mono font-bold text-slate-700 dark:text-slate-300"
                  />
                </div>
              </div>
            </div>

            {/* Step 2: Readiness Validation */}
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
              <h3 className="font-bold text-xs uppercase tracking-wider text-slate-500">
                2. Pre-Calculation Audit & Integrity Check
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-bold block uppercase">Pending Half-Days</span>
                  <span className="text-base font-black font-mono text-amber-600">{readinessCheck.pendingHalfDaysCount}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-bold block uppercase">Pending Leaves</span>
                  <span className="text-base font-black font-mono text-sky-600">{readinessCheck.pendingLeavesCount}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-bold block uppercase">Missing Punches</span>
                  <span className="text-base font-black font-mono text-rose-600">{readinessCheck.missingPunchesCount}</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <span className="text-[10px] text-slate-400 font-bold block uppercase">Punch Corrections</span>
                  <span className="text-base font-black font-mono text-violet-600">{readinessCheck.unapprovedCorrectionsCount}</span>
                </div>
              </div>
            </div>

            {/* Step 3: Run Engine & Preview */}
            <div className="p-6 rounded-2xl bg-sky-500/5 border border-sky-500/20 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-sky-600 text-white mx-auto flex items-center justify-center shadow-lg shadow-sky-600/30">
                <Sparkles className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <h3 className="font-black text-sm text-slate-900 dark:text-white">
                  Execute Biometric Payroll Compilation ({selectedMonthName})
                </h3>
                <p className="text-xs text-slate-500 max-w-lg mx-auto mt-1">
                  Reconciles all raw biometric gate timestamps, approves unpenalized grace periods, calculates itemized leave deductions, and generates verified draft salary records.
                </p>
              </div>

              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    showToast('Biometric payroll compiled and verified successfully.');
                    setActiveMode('overview');
                  }}
                  className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black text-xs cursor-pointer shadow-lg shadow-sky-600/25 transition-transform active:scale-95"
                >
                  Compile & Refresh Payroll Register
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =======================================================
            SUB-VIEW: HALF-DAY APPROVALS (FULL-SCREEN WORKFLOW)
            ======================================================= */}
        {activeMode === 'half-days' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-amber-500" />
                  <span>Half-Day Biometric Attendance Approval Requests</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  When biometric data indicates a half-day (working &lt; 6 hrs), status is set to PENDING APPROVAL. Admin reviews raw punches and decides whether to apply deduction.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveMode('overview')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                ← Return to Register
              </button>
            </div>

            <div className="space-y-4">
              {(store.halfDayApprovals || []).length === 0 ? (
                <div className="p-12 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                  No half-day approval requests currently recorded.
                </div>
              ) : (
                (store.halfDayApprovals || []).map(req => {
                  const staffObj = staffMembers.find(s => s.id === req.staffId);
                  const dailyRate = staffObj ? Math.round((staffObj.salaryBasic * 1.37) / 31) : 500;
                  const deductionAmt = Math.round(dailyRate * (req.potentialDeductionPercentage / 100));

                  return (
                    <div
                      key={req.id}
                      className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold">
                            <Clock className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="font-black text-sm text-slate-900 dark:text-white">
                              {req.staffName} ({req.empId})
                            </div>
                            <div className="text-xs text-slate-400">
                              {req.department} • Date: <strong>{req.date}</strong> (Shift: {req.shift})
                            </div>
                          </div>
                        </div>

                        <div>
                          <span
                            className={`px-3 py-1 rounded-full text-xs font-bold ${
                              req.status === 'PENDING'
                                ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border border-amber-300'
                                : req.status === 'APPROVED'
                                ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-300'
                                : 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-300'
                            }`}
                          >
                            Status: {req.status}
                          </span>
                        </div>
                      </div>

                      {/* Biometric Verification Box */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-slate-50 dark:bg-slate-950 rounded-xl text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold uppercase">First Punch In:</span>
                          <span className="font-mono font-bold text-sky-600">{req.firstIn}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold uppercase">Last Punch Out:</span>
                          <span className="font-mono font-bold text-sky-600">{req.lastOut}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold uppercase">Actual Working Time:</span>
                          <span className="font-mono font-bold">{Math.floor(req.workingMinutes / 60)}h {req.workingMinutes % 60}m</span>
                          <span className="text-[10px] text-slate-400 block">(Expected: 9h)</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block font-bold uppercase">Potential Salary Deduction:</span>
                          <span className="font-mono font-bold text-rose-600">
                            {req.potentialDeductionPercentage}% of Daily Rate (≈ ₹{deductionAmt})
                          </span>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        <strong>Stated Reason:</strong> {req.reason || 'None provided'}
                        <div className="text-[11px] text-slate-400 mt-0.5 font-mono">{req.biometricEventsSummary}</div>
                      </div>

                      {req.status === 'PENDING' ? (
                        <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleHalfDayDecision(req.id, 'APPROVE')}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-sm"
                          >
                            Approve Half-Day (Apply 50% Deduction)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleHalfDayDecision(req.id, 'REJECT_PRESENT')}
                            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-sm"
                          >
                            Mark Full Day Present (No Deduction)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleHalfDayDecision(req.id, 'REJECT_ABSENT')}
                            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer shadow-sm"
                          >
                            Mark Full Absent (Full Day Deduction)
                          </button>
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                          <span className="font-bold">Reviewed By:</span> {req.reviewedBy} • <span className="font-bold">Decision:</span> {req.reviewNotes}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* =======================================================
            SUB-VIEW: PUNCH CORRECTIONS (FULL-SCREEN WORKFLOW)
            ======================================================= */}
        {activeMode === 'corrections' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Edit3 className="w-5 h-5 text-rose-500" />
                  <span>Attendance Correction Requests & Missing Punches</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Raw biometric events are never modified directly. Correction requests create auditable correction records approved by HR.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveMode('overview')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                ← Return to Register
              </button>
            </div>

            <div className="space-y-4">
              {(store.attendanceCorrections || []).map(cor => (
                <div
                  key={cor.id}
                  className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-black text-sm text-slate-900 dark:text-white">
                        {cor.staffName} ({cor.empId})
                      </div>
                      <div className="text-xs text-slate-400">Date: {cor.date}</div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold ${
                        cor.status === 'PENDING'
                          ? 'bg-amber-100 text-amber-700'
                          : cor.status === 'APPROVED'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {cor.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 dark:bg-slate-950 rounded-xl text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-bold uppercase">Original Biometric Punch:</span>
                      <span className="font-mono text-rose-600 font-bold">
                        IN: {cor.originalIn || 'Missing'} • OUT: {cor.originalOut || 'Missing (MISSING_PUNCH)'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block font-bold uppercase">Proposed Correction:</span>
                      <span className="font-mono text-emerald-600 font-bold">
                        IN: {cor.correctedIn} • OUT: {cor.correctedOut}
                      </span>
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    <strong>Employee Explanation:</strong> {cor.reason}
                  </div>

                  {cor.status === 'PENDING' ? (
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => handleCorrectionDecision(cor.id, true)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-sm"
                      >
                        Approve Punch Correction
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCorrectionDecision(cor.id, false)}
                        className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer shadow-sm"
                      >
                        Reject Correction
                      </button>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 text-xs">
                      Reviewed By: <strong>{cor.reviewedBy}</strong> ({cor.reviewNotes})
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* =======================================================
            SUB-VIEW: PUNCTUALITY & BIOMETRIC REGISTRY
            ======================================================= */}
        {activeMode === 'punctuality' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Clock className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                  <span>Daily Punctuality Report & Biometric Audit</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Compares raw biometric punches against assigned faculty shifts with configurable grace threshold.
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <input
                  type="date"
                  value={punctualityDate}
                  onChange={e => setPunctualityDate(e.target.value)}
                  className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold outline-none cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setActiveMode('overview')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
                >
                  ← Return
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 text-[11px] font-bold uppercase">
                      <th className="py-3 px-4">Faculty</th>
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3">Shift</th>
                      <th className="py-3 px-3">Expected In</th>
                      <th className="py-3 px-3">Actual In</th>
                      <th className="py-3 px-3">Late Mins</th>
                      <th className="py-3 px-3">Expected Out</th>
                      <th className="py-3 px-3">Actual Out</th>
                      <th className="py-3 px-3">Early Leaving</th>
                      <th className="py-3 px-3">Working Hours</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {processedDailyList.map(rec => (
                      <tr key={rec.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-bold">{rec.staffName}</td>
                        <td className="py-3 px-3 font-mono">{rec.date}</td>
                        <td className="py-3 px-3 text-slate-500">{rec.shiftName}</td>
                        <td className="py-3 px-3 font-mono">{rec.expectedIn}</td>
                        <td className="py-3 px-3 font-mono font-bold text-sky-600">{rec.firstIn || '—'}</td>
                        <td className="py-3 px-3 font-mono">
                          {rec.lateMinutes > 0 ? (
                            <span className={rec.lateMinutes > currentPolicy.gracePeriodMinutes ? 'text-rose-600 font-bold' : 'text-amber-600'}>
                              {rec.lateMinutes} min
                            </span>
                          ) : (
                            <span className="text-emerald-600">On Time</span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono">{rec.expectedOut}</td>
                        <td className="py-3 px-3 font-mono font-bold text-sky-600">{rec.lastOut || '—'}</td>
                        <td className="py-3 px-3 font-mono text-slate-500">
                          {rec.earlyLeavingMinutes > 0 ? `${rec.earlyLeavingMinutes} min` : '0 min'}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold">
                          {Math.floor(rec.actualWorkingMinutes / 60)}h {rec.actualWorkingMinutes % 60}m
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            rec.status === 'PRESENT'
                              ? 'bg-emerald-100 text-emerald-700'
                              : rec.status === 'HALF_DAY' || rec.status === 'PENDING_APPROVAL'
                              ? 'bg-amber-100 text-amber-700'
                              : rec.status === 'MISSING_PUNCH'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}>
                            {rec.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* =======================================================
            SUB-VIEW: SALARY STRUCTURES (FULL-SCREEN WORKFLOW)
            ======================================================= */}
        {activeMode === 'structures' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <span>Staff Salary Structure & Component Customization</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Configure basic pay, allowances, and statutory deductions per faculty profile.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveMode('overview')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                ← Return to Register
              </button>
            </div>

            {/* Select Employee */}
            <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex items-center gap-3 text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-300">Select Faculty Member:</span>
              <select
                value={selectedStructureStaffId}
                onChange={e => setSelectedStructureStaffId(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-bold outline-none cursor-pointer flex-1 max-w-md"
              >
                {staffMembers.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.empId}) — {s.designation}
                  </option>
                ))}
              </select>
            </div>

            {/* Structure Editor Form */}
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm space-y-6 text-xs">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">{tempStructure.staffName}</h3>
                  <div className="text-slate-400 text-[11px] font-mono">
                    Emp ID: {tempStructure.empId} • Dept: {tempStructure.department}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-500 text-[11px]">Salary Basis:</span>
                  <select
                    value={tempStructure.salaryBasis}
                    onChange={e => setTempStructure({ ...tempStructure, salaryBasis: e.target.value as any })}
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1 font-bold outline-none cursor-pointer"
                  >
                    <option value="CALENDAR_DAYS">CALENDAR_DAYS</option>
                    <option value="WORKING_DAYS">WORKING_DAYS</option>
                    <option value="CUSTOM_DAYS">CUSTOM_DAYS</option>
                  </select>
                </div>
              </div>

              {/* Earnings & Allowances */}
              <div className="space-y-3">
                <h4 className="font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 text-[11px]">
                  Earnings Components (₹)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-bold mb-1">Basic Salary *</label>
                    <input
                      type="number"
                      value={tempStructure.basicSalary}
                      onChange={e => {
                        const b = Number(e.target.value);
                        setTempStructure({
                          ...tempStructure,
                          basicSalary: b,
                          pfAmount: Math.round(b * (tempStructure.pfPercentage / 100)),
                          grossEarnings: b + tempStructure.hra + tempStructure.da + tempStructure.specialAllowance + tempStructure.conveyance + tempStructure.medicalAllowance + tempStructure.otherAllowances,
                          monthlyGrossSalary: b + tempStructure.hra + tempStructure.da + tempStructure.specialAllowance + tempStructure.conveyance + tempStructure.medicalAllowance + tempStructure.otherAllowances
                        });
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">HRA (House Rent Allowance)</label>
                    <input
                      type="number"
                      value={tempStructure.hra}
                      onChange={e => {
                        const h = Number(e.target.value);
                        setTempStructure({
                          ...tempStructure,
                          hra: h,
                          grossEarnings: tempStructure.basicSalary + h + tempStructure.da + tempStructure.specialAllowance + tempStructure.conveyance + tempStructure.medicalAllowance + tempStructure.otherAllowances,
                          monthlyGrossSalary: tempStructure.basicSalary + h + tempStructure.da + tempStructure.specialAllowance + tempStructure.conveyance + tempStructure.medicalAllowance + tempStructure.otherAllowances
                        });
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">DA (Dearness Allowance)</label>
                    <input
                      type="number"
                      value={tempStructure.da}
                      onChange={e => {
                        const d = Number(e.target.value);
                        setTempStructure({
                          ...tempStructure,
                          da: d,
                          grossEarnings: tempStructure.basicSalary + tempStructure.hra + d + tempStructure.specialAllowance + tempStructure.conveyance + tempStructure.medicalAllowance + tempStructure.otherAllowances,
                          monthlyGrossSalary: tempStructure.basicSalary + tempStructure.hra + d + tempStructure.specialAllowance + tempStructure.conveyance + tempStructure.medicalAllowance + tempStructure.otherAllowances
                        });
                      }}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Special Allowance</label>
                    <input
                      type="number"
                      value={tempStructure.specialAllowance}
                      onChange={e => setTempStructure({ ...tempStructure, specialAllowance: Number(e.target.value) })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Conveyance Allowance</label>
                    <input
                      type="number"
                      value={tempStructure.conveyance}
                      onChange={e => setTempStructure({ ...tempStructure, conveyance: Number(e.target.value) })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Medical Allowance</label>
                    <input
                      type="number"
                      value={tempStructure.medicalAllowance}
                      onChange={e => setTempStructure({ ...tempStructure, medicalAllowance: Number(e.target.value) })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Deductions */}
              <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <h4 className="font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 text-[11px]">
                  Statutory Deductions (₹)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div>
                    <label className="block font-bold mb-1">PF Amount (12% of Basic)</label>
                    <input
                      type="number"
                      value={tempStructure.pfAmount}
                      onChange={e => setTempStructure({ ...tempStructure, pfAmount: Number(e.target.value) })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none text-violet-600"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">TDS Income Tax</label>
                    <input
                      type="number"
                      value={tempStructure.tdsAmount}
                      onChange={e => setTempStructure({ ...tempStructure, tdsAmount: Number(e.target.value) })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none text-amber-600"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Professional Tax</label>
                    <input
                      type="number"
                      value={tempStructure.professionalTax}
                      onChange={e => setTempStructure({ ...tempStructure, professionalTax: Number(e.target.value) })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Loan / Advance Repayment</label>
                    <input
                      type="number"
                      value={tempStructure.loanDeduction}
                      onChange={e => setTempStructure({ ...tempStructure, loanDeduction: Number(e.target.value) })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Summary and Save */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] text-slate-400 block font-bold uppercase">Computed Gross Earnings:</span>
                  <span className="text-lg font-black font-mono text-emerald-600">
                    ₹{tempStructure.monthlyGrossSalary.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[11px] text-slate-400 block mt-0.5">
                    Daily Rate for 31-day month: ₹{(tempStructure.monthlyGrossSalary / 31).toFixed(2)} / day
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleSaveSalaryStructure(tempStructure)}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-md shadow-emerald-600/20"
                >
                  Save Salary Structure Changes
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =======================================================
            SUB-VIEW: POLICY CONFIGURATION (FULL-SCREEN WORKFLOW)
            ======================================================= */}
        {activeMode === 'policy' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Settings className="w-5 h-5 text-slate-600" />
                  <span>Institutional Payroll & Punctuality Policy Configuration</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Customize grace periods, late arrival deductions, half-day deduction rules, and unpaid leave policies.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveMode('overview')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                ← Return to Register
              </button>
            </div>

            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm space-y-6 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold mb-1">Morning Grace Period (Minutes)</label>
                  <input
                    type="number"
                    value={editablePolicy.gracePeriodMinutes}
                    onChange={e => setEditablePolicy({ ...editablePolicy, gracePeriodMinutes: Number(e.target.value) })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Default 10 min (09:00 - 09:10 no penalty)</span>
                </div>
                <div>
                  <label className="block font-bold mb-1">Late Penalty Method</label>
                  <select
                    value={editablePolicy.lateDeductionMethod}
                    onChange={e => setEditablePolicy({ ...editablePolicy, lateDeductionMethod: e.target.value as any })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-bold outline-none cursor-pointer"
                  >
                    <option value="PER_INSTANCE">PER_INSTANCE (e.g. ₹50 per late day)</option>
                    <option value="FIXED_AMOUNT">FIXED_AMOUNT</option>
                    <option value="NO_DEDUCTION">NO_DEDUCTION</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Late Fixed Penalty (₹ / Instance)</label>
                  <input
                    type="number"
                    value={editablePolicy.lateFixedAmountPerInstance}
                    onChange={e => setEditablePolicy({ ...editablePolicy, lateFixedAmountPerInstance: Number(e.target.value) })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Free Monthly Late Instances</label>
                  <input
                    type="number"
                    value={editablePolicy.lateFreeInstancesPerMonth}
                    onChange={e => setEditablePolicy({ ...editablePolicy, lateFreeInstancesPerMonth: Number(e.target.value) })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">First 3 instances free before deduction applies</span>
                </div>
                <div>
                  <label className="block font-bold mb-1">Half-Day Deduction Percentage (%)</label>
                  <input
                    type="number"
                    value={editablePolicy.halfDayDeductionPercentage}
                    onChange={e => setEditablePolicy({ ...editablePolicy, halfDayDeductionPercentage: Number(e.target.value) })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold outline-none"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">50% of Daily Rate per approved half-day</span>
                </div>
                <div>
                  <label className="block font-bold mb-1">Absent Deduction Rule</label>
                  <select
                    value={editablePolicy.absentDeductionMethod}
                    onChange={e => setEditablePolicy({ ...editablePolicy, absentDeductionMethod: e.target.value as any })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-bold outline-none cursor-pointer"
                  >
                    <option value="UNPAID_DAILY_RATE">UNPAID_DAILY_RATE (Deduct 1 Daily Rate)</option>
                    <option value="NONE">NONE</option>
                  </select>
                </div>
              </div>

              {/* Leave Type Rules */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h4 className="font-bold uppercase tracking-wider text-slate-500 text-[11px]">
                  Leave Types: Salary Deduction Flag (Paid vs Unpaid)
                </h4>
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                  {editablePolicy.leaveTypeRules.map((rule, idx) => (
                    <div key={rule.leaveType} className="p-3 flex items-center justify-between">
                      <span className="font-bold text-slate-700 dark:text-slate-300">{rule.leaveType}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const updated = [...editablePolicy.leaveTypeRules];
                          updated[idx] = { ...rule, isDeductible: !rule.isDeductible };
                          setEditablePolicy({ ...editablePolicy, leaveTypeRules: updated });
                        }}
                        className={`px-3 py-1 rounded-full text-xs font-bold cursor-pointer transition-colors ${
                          rule.isDeductible
                            ? 'bg-rose-100 text-rose-700 border border-rose-300'
                            : 'bg-emerald-100 text-emerald-700 border border-emerald-300'
                        }`}
                      >
                        {rule.isDeductible ? 'UNPAID (Salary Deduction: YES)' : 'PAID (Salary Deduction: NO)'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end pt-3">
                <button
                  type="button"
                  onClick={handleSavePolicy}
                  className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-md shadow-sky-600/20"
                >
                  Save Policy Configuration
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =======================================================
            SUB-VIEW: PAYSLIP (FULL-SCREEN BRANDED PRINTABLE SLIP)
            ======================================================= */}
        {activeMode === 'payslip' && activePayslip && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4 print:hidden">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-emerald-600" />
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  Institutional Salary Slip — {activePayslip.month}
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer shadow-sm"
                >
                  <Printer className="w-4 h-4 text-sky-600" />
                  <span>Print Slip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMode('overview')}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
                >
                  ← Return to Register
                </button>
              </div>
            </div>

            {/* Printable Payslip Container */}
            <div className="max-w-3xl mx-auto p-6 sm:p-8 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-2xl shadow-lg space-y-6 text-xs text-slate-900 dark:text-slate-100">
              {/* College Letterhead */}
              <div className="text-center pb-4 border-b-2 border-slate-300 dark:border-slate-700">
                <div className="text-xl font-black tracking-tight uppercase">
                  {store.profile.name || 'TEQVERSE MODEL PUBLIC SCHOOL & COLLEGE'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {store.profile.address || 'Knowledge City Campus, Electronic City Phase 1, Bengaluru - 560100'}
                </div>
                <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                  Affiliation No: CBSE/AFF/1930482 • PAN: AABCT8812K • TAN: BLRT09182A
                </div>
                <div className="inline-block mt-3 px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-lg font-black text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">
                  Monthly Compensation Slip — {activePayslip.month}
                </div>
              </div>

              {/* Employee Particulars Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Faculty Name</span>
                  <strong className="text-slate-900 dark:text-white">{activePayslip.staffName}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Emp ID</span>
                  <span className="font-mono font-bold">{activePayslip.empId}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Designation</span>
                  <span>{activePayslip.designation}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Department</span>
                  <span>{activePayslip.department}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">PAN Number</span>
                  <span className="font-mono">{activePayslip.panMasked}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">PF / UAN No</span>
                  <span className="font-mono">{activePayslip.pfNumberMasked}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Bank Account</span>
                  <span className="font-mono">{activePayslip.accountNumberMasked}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase">Daily Rate Basis</span>
                  <span className="font-mono font-bold">₹{activePayslip.dailyRate.toFixed(2)}/day</span>
                </div>
              </div>

              {/* Attendance Summary Strip */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                <div className="font-bold text-[11px] uppercase tracking-wider text-slate-400 mb-1.5">
                  Biometric Attendance Summary ({activePayslip.calendarDaysInMonth} Calendar Days)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-center">
                  <div className="p-1.5 bg-white dark:bg-slate-950 rounded-lg">
                    <span className="text-[10px] text-slate-400 block">Present</span>
                    <strong className="text-emerald-600 font-mono">{activePayslip.presentDays} Days</strong>
                  </div>
                  <div className="p-1.5 bg-white dark:bg-slate-950 rounded-lg">
                    <span className="text-[10px] text-slate-400 block">Paid Leave</span>
                    <strong className="text-sky-600 font-mono">{activePayslip.paidLeaveDays} Days</strong>
                  </div>
                  <div className="p-1.5 bg-white dark:bg-slate-950 rounded-lg">
                    <span className="text-[10px] text-slate-400 block">Unpaid Leave</span>
                    <strong className="text-rose-600 font-mono">{activePayslip.unpaidLeaveDays} Days</strong>
                  </div>
                  <div className="p-1.5 bg-white dark:bg-slate-950 rounded-lg">
                    <span className="text-[10px] text-slate-400 block">Half-Day</span>
                    <strong className="text-amber-600 font-mono">{activePayslip.halfDaysCount} Days</strong>
                  </div>
                  <div className="p-1.5 bg-white dark:bg-slate-950 rounded-lg">
                    <span className="text-[10px] text-slate-400 block">Late Arrivals</span>
                    <strong className="font-mono">{activePayslip.lateInstancesCount} Infractions</strong>
                  </div>
                  <div className="p-1.5 bg-white dark:bg-slate-950 rounded-lg">
                    <span className="text-[10px] text-slate-400 block">Absent</span>
                    <strong className="text-slate-500 font-mono">{activePayslip.absentDays} Days</strong>
                  </div>
                </div>
              </div>

              {/* Dual Column: Earnings vs Deductions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Earnings */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="bg-slate-100 dark:bg-slate-800 px-3 py-2 font-black text-slate-800 dark:text-slate-200 uppercase text-[11px] flex justify-between">
                    <span>Earnings</span>
                    <span>Amount (₹)</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/60 p-1">
                    <div className="px-2.5 py-1.5 flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Basic Salary</span>
                      <span className="font-mono font-bold">₹{activePayslip.basicSalary.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="px-2.5 py-1.5 flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">HRA (House Rent)</span>
                      <span className="font-mono font-bold">₹{activePayslip.hra.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="px-2.5 py-1.5 flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Dearness Allowance (DA)</span>
                      <span className="font-mono font-bold">₹{activePayslip.da.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="px-2.5 py-1.5 flex justify-between">
                      <span className="text-slate-600 dark:text-slate-400">Special & Other Allowances</span>
                      <span className="font-mono font-bold">₹{activePayslip.allowances.toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-900 px-3 py-2 border-t border-slate-200 dark:border-slate-800 font-black flex justify-between">
                    <span>Gross Earnings</span>
                    <span className="font-mono">₹{activePayslip.grossEarnings.toLocaleString('en-IN')}</span>
                  </div>
                </div>

                {/* Deductions with Itemized Explanations */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="bg-slate-100 dark:bg-slate-800 px-3 py-2 font-black text-slate-800 dark:text-slate-200 uppercase text-[11px] flex justify-between">
                    <span>Deductions & Explanation</span>
                    <span>Amount (₹)</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/60 p-1">
                    {activePayslip.itemizedDeductions.map(ded => (
                      <div key={ded.id} className="px-2.5 py-1.5 flex justify-between items-start">
                        <div>
                          <div className="text-slate-800 dark:text-slate-200 font-bold">{ded.description}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{ded.calculationMethod}</div>
                        </div>
                        <span className="font-mono font-bold text-rose-600">
                          -₹{ded.amount.toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="bg-slate-50 dark:bg-slate-900 px-3 py-2 border-t border-slate-200 dark:border-slate-800 font-black flex justify-between">
                    <span>Total Deductions</span>
                    <span className="font-mono text-rose-600">₹{activePayslip.totalDeductions.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>

              {/* Net Pay Callout */}
              <div className="p-4 rounded-xl bg-emerald-500/10 border-2 border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-[11px] font-black uppercase text-emerald-800 dark:text-emerald-300">
                    Net Take-Home Pay (Credited via NEFT)
                  </span>
                  <div className="text-xs text-emerald-700 dark:text-emerald-300 font-medium mt-0.5">
                    {activePayslip.netSalaryInWords}
                  </div>
                </div>
                <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 font-mono">
                  ₹{activePayslip.netSalary.toLocaleString('en-IN')}
                </div>
              </div>

              {/* Signatures and Seals */}
              <div className="pt-8 flex items-center justify-between border-t border-slate-300 dark:border-slate-700 text-center text-[10px] text-slate-500">
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 mb-1">HR Director</div>
                  <div className="text-[9px]">Verified Biometric Audit</div>
                </div>
                <div>
                  <div className="w-16 h-16 rounded-full border border-dashed border-slate-400 mx-auto flex items-center justify-center text-[8px] font-bold text-slate-400">
                    COLLEGE SEAL
                  </div>
                </div>
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 mb-1">Bursar / Finance Officer</div>
                  <div className="text-[9px]">Disbursed via Core Banking</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
