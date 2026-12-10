import React, { useState, useMemo } from 'react';
import {
  UserCheck,
  Plus,
  Printer,
  Search,
  CreditCard,
  Building,
  Mail,
  Phone,
  FileText,
  DollarSign,
  FileSpreadsheet,
  Trash2,
  Edit2,
  CheckCircle2,
  X,
  GraduationCap,
  Briefcase,
  Calendar,
  Clock,
  AlertTriangle,
  Check,
  MapPin,
  Shield,
  Eye,
  SlidersHorizontal,
  Layers,
  Columns3,
  CalendarCheck,
  ClipboardList,
  Download,
  ArrowUpDown,
  Camera,
  QrCode,
  Fingerprint,
  Copy,
  KeyRound
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { SchoolStoreData, TeacherStaff, StaffAttendanceRecord, StaffLeaveRequest, UserRole } from '../types';
import { exportToCsv, downloadStaffCsvTemplate } from '../utils/csvExport';
import { ExportDataDropdown } from '../components/ExportDataDropdown';
import { DataImportExportModal } from '../components/DataImportExportModal';
import { BulkDataImportExportWizard } from '../components/BulkDataImportExportWizard';
import { BiometricAttendanceModal } from '../components/BiometricAttendanceModal';
import { DataTableView, DataTableColumn } from '../components/DataTableView';
import { StaffQrAttendanceScannerModal } from '../components/StaffQrAttendanceScannerModal';
import { StaffProfileModal } from '../components/StaffProfileModal';
import { apiClient } from '../services/apiClient';

const maskStaffAadhaar = (staff: any): string => {
  if (staff?.aadhaarMasked) return staff.aadhaarMasked;
  if (staff?.aadhaarLast4) return `XXXX-XXXX-${staff.aadhaarLast4}`;
  const digits = String(staff?.aadhaarNo || '').replace(/\D/g, '');
  return digits.length >= 4 ? `XXXX-XXXX-${digits.slice(-4)}` : '—';
};

interface StaffHrViewProps {
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onNavigate?: (tab: string) => void;
  currentRole?: UserRole;
}

type StaffTab = 'directory' | 'attendance' | 'leaves' | 'payrollHistory' | 'performance' | 'training';

export const StaffHrView: React.FC<StaffHrViewProps> = ({ store, onUpdateStore, onNavigate, currentRole = 'Super Admin' }) => {
  const [activeTab, setActiveTab] = useState<StaffTab>('directory');
  const [appraisalForm, setAppraisalForm] = useState({
    staffId: store.staff[0]?.id || '',
    cycle: 'Annual Appraisal 2025-2026',
    kpiScore: 92,
    rating: 'Exceeds Expectations',
    remarks: 'Consistently high board exam pass percentage and innovative lesson planning.'
  });
  const [trainingForm, setTrainingForm] = useState({
    title: 'NEP 2020 Competency-Based Pedagogy Workshop',
    trainer: 'CBSE Regional Centre of Excellence',
    date: new Date().toISOString().split('T')[0],
    durationHours: 12,
    department: 'All Academic Faculty'
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  // Modals
  const [selectedStaffForSlip, setSelectedStaffForSlip] = useState<TeacherStaff | null>(null);
  const [viewingStaffDossier, setViewingStaffDossier] = useState<TeacherStaff | null>(null);
  const [editingStaff, setEditingStaff] = useState<TeacherStaff | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isBulkWizardOpen, setIsBulkWizardOpen] = useState(false);
  const [isBiometricModalOpen, setIsBiometricModalOpen] = useState(false);
  const [isAddStaffModalOpen, setIsAddStaffModalOpen] = useState(false);
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);

  // Column Visibility Toggles ("add if any column")
  const [visibleColumns, setVisibleColumns] = useState({
    accountNumber: true,
    bankName: true,
    address: false,
    panAadhaar: true,
    salaryHistoryCount: true
  });
  const [showColumnConfig, setShowColumnConfig] = useState(false);

  // Teachers Attendance State
  const todayStr = new Date().toISOString().split('T')[0];
  const [attendanceDate, setAttendanceDate] = useState(todayStr);

  // Attendance map is derived from saved records; missing entries remain unmarked.
  const [teacherAttendanceMap, setTeacherAttendanceMap] = useState<Record<string, 'Present' | 'Absent' | 'Half Day' | 'On Leave'>>({});
  React.useEffect(() => {
    const records = (store.staffAttendance || []).filter(record => record.date === attendanceDate);
    const nextMap: Record<string, 'Present' | 'Absent' | 'Half Day' | 'On Leave'> = {};
    records.forEach(record => {
      if (record.staffId && ['Present', 'Absent', 'Half Day', 'On Leave'].includes(record.status)) {
        nextMap[record.staffId] = record.status;
      }
    });
    setTeacherAttendanceMap(nextMap);
  }, [attendanceDate, store.staffAttendance]);

  const persistTeacherAttendance = (updates: Record<string, 'Present' | 'Absent' | 'Half Day' | 'On Leave'>) => {
    if (!onUpdateStore) return;
    const markedAt = new Date().toISOString();
    onUpdateStore(prev => {
      const records = [...(prev.staffAttendance || [])];
      Object.entries(updates).forEach(([staffId, status]) => {
        const staff = prev.staff.find(item => item.id === staffId);
        if (!staff) return;
        const id = `staff-att-${staffId}-${attendanceDate}`;
        const record = {
          id, staffId, staffName: staff.name, empId: staff.empId,
          department: staff.department, date: attendanceDate, status,
          source: 'MANUAL', markedAt, updatedAt: markedAt
        };
        const index = records.findIndex(item =>
          item.id === id || (item.staffId === staffId && item.date === attendanceDate)
        );
        if (index >= 0) records[index] = { ...records[index], ...record };
        else records.push(record);
      });
      return { ...prev, staffAttendance: records };
    });
  };

  // New Leave Request State
  const [leaveStaffId, setLeaveStaffId] = useState(store.staff[0]?.id || '');
  const [leaveType, setLeaveType] = useState<StaffLeaveRequest['leaveType']>('Casual Leave');
  const [leaveFrom, setLeaveFrom] = useState(todayStr);
  const [leaveTo, setLeaveTo] = useState(todayStr);
  const [leaveReason, setLeaveReason] = useState('Personal family event at hometown.');

  // New staff form state (zero dummy/placeholder statutory or banking defaults)
  const [newStaff, setNewStaff] = useState<Partial<TeacherStaff> & {
    dob?: string;
    employmentType?: string;
    aadhaarVerificationStatus?: string;
    aadhaarVerificationRef?: string;
    altIdentityType?: string;
    altIdentityRef?: string;
  }>({
    empId: '',
    name: '',
    dob: '',
    designation: '',
    department: 'Academics',
    employmentType: 'Full-Time',
    qualification: '',
    phone: '',
    email: '',
    joiningDate: todayStr,
    salaryBasic: 0,
    salaryHra: 0,
    salaryAllowances: 0,
    status: 'Active',
    role: 'Teacher',
    accountNumber: '',
    bankName: '',
    ifscCode: '',
    address: '',
    panNo: '',
    aadhaarNo: '',
    aadhaarVerificationStatus: 'NOT_VERIFIED',
    aadhaarVerificationRef: '',
    altIdentityType: '',
    altIdentityRef: ''
  });
  const [staffSubmitError, setStaffSubmitError] = useState<string | null>(null);
  const [staffProvisioningBanner, setStaffProvisioningBanner] = useState<string | null>(null);
  const [staffCredentialHandover, setStaffCredentialHandover] = useState<{
    name: string;
    empId: string;
    username: string;
    role: string;
    email?: string;
    emailSent?: boolean;
    initialPassword?: string;
  } | null>(null);
  const [copiedStaffCred, setCopiedStaffCred] = useState(false);
  const [isSubmittingStaff, setIsSubmittingStaff] = useState(false);
  const [staffIdempotencyKey, setStaffIdempotencyKey] = useState<string>(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `stf-idem-${crypto.randomUUID()}`
      : `stf-idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const departments = Array.from(new Set(store.staff.map(s => s.department))).filter(Boolean);

  const filtered = store.staff.filter(s => {
    const qLower = (searchTerm || '').toLowerCase();
    const matchesSearch =
      (s.name || '').toLowerCase().includes(qLower) ||
      (s.empId || '').toLowerCase().includes(qLower) ||
      (s.department || '').toLowerCase().includes(qLower) ||
      Boolean(s.accountNumber && s.accountNumber.includes(searchTerm)) ||
      Boolean(s.email && s.email.toLowerCase().includes(qLower));

    const matchesDept = deptFilter === 'All' || s.department === deptFilter;
    const matchesStatus = statusFilter === 'All' || s.status === statusFilter;

    return matchesSearch && matchesDept && matchesStatus;
  });

  // Selection and Sorting State
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);
  type StaffSortField = 'empId' | 'name' | 'department' | 'gross' | 'status';
  const [staffSortField, setStaffSortField] = useState<StaffSortField>('name');
  const [staffSortOrder, setStaffSortOrder] = useState<'asc' | 'desc'>('asc');

  const handleSortStaff = (field: StaffSortField) => {
    if (staffSortField === field) {
      setStaffSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setStaffSortField(field);
      setStaffSortOrder('asc');
    }
  };

  const sortedStaff = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let valA: any = '';
      let valB: any = '';
      if (staffSortField === 'empId') {
        valA = (a.empId || '').toLowerCase();
        valB = (b.empId || '').toLowerCase();
      } else if (staffSortField === 'name') {
        valA = (a.name || '').toLowerCase();
        valB = (b.name || '').toLowerCase();
      } else if (staffSortField === 'department') {
        valA = `${a.department || ''} ${a.designation || ''}`.toLowerCase();
        valB = `${b.department || ''} ${b.designation || ''}`.toLowerCase();
      } else if (staffSortField === 'gross') {
        valA = (a.salaryBasic || 0) + (a.salaryHra || 0) + (a.salaryAllowances || 0);
        valB = (b.salaryBasic || 0) + (b.salaryHra || 0) + (b.salaryAllowances || 0);
      } else if (staffSortField === 'status') {
        valA = (a.status || '').toLowerCase();
        valB = (b.status || '').toLowerCase();
      }

      if (valA < valB) return staffSortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return staffSortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filtered, staffSortField, staffSortOrder]);

  const toggleSelectAllStaff = () => {
    if (selectedStaffIds.length === sortedStaff.length) {
      setSelectedStaffIds([]);
    } else {
      setSelectedStaffIds(sortedStaff.map(s => s.id));
    }
  };

  const staffTableColumns = useMemo<DataTableColumn<TeacherStaff>[]>(() => {
    const cols: DataTableColumn<TeacherStaff>[] = [
      {
        key: 'empId',
        header: 'Emp ID',
        sortable: true,
        sortValue: s => s.empId,
        render: s => <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{s.empId}</span>
      },
      {
        key: 'name',
        header: 'Faculty / Staff Name',
        sortable: true,
        sortValue: s => s.name,
        render: s => (
          <div>
            <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <span>{s.name}</span>
              <span className="text-[10px] text-slate-400 font-normal">({(s as any).gender || 'Faculty'})</span>
            </div>
            <div className="text-[10px] text-slate-400">{s.qualification}</div>
          </div>
        )
      },
      {
        key: 'department',
        header: 'Designation & Dept',
        sortable: true,
        sortValue: s => `${s.designation} ${s.department}`,
        render: s => (
          <div>
            <div className="font-semibold text-slate-800 dark:text-slate-200">{s.designation}</div>
            <div className="text-[10px] text-slate-400">{s.department}</div>
          </div>
        )
      }
    ];

    if (visibleColumns.accountNumber) {
      cols.push({
        key: 'accountNumber',
        header: 'Bank Account & IFSC',
        sortable: false,
        render: s => (
          <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
            <div>{s.accountNumber ? `A/C: ${s.accountNumber}` : '—'}</div>
            <div className="text-[10px] text-slate-400">{s.bankName} {s.ifscCode ? `(${s.ifscCode})` : ''}</div>
          </div>
        )
      });
    }

    if (visibleColumns.address) {
      cols.push({
        key: 'address',
        header: 'Address',
        sortable: false,
        render: s => (
          <div className="text-[11px] text-slate-600 dark:text-slate-300 max-w-xs truncate" title={s.address}>
            {s.address || '—'}
          </div>
        )
      });
    }

    if (visibleColumns.panAadhaar) {
      cols.push({
        key: 'panAadhaar',
        header: 'PAN & Masked Aadhaar',
        sortable: false,
        render: s => (
          <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            <div>PAN: {s.panNo || '—'}</div>
            <div>AAD: {maskStaffAadhaar(s)}</div>
          </div>
        )
      });
    }

    cols.push({
      key: 'contact',
      header: 'Contact',
      sortable: false,
      render: s => (
        <div className="text-[11px]">
          <div className="font-mono text-slate-700 dark:text-slate-300 font-semibold">{s.phone}</div>
          <div className="text-[10px] text-slate-400 max-w-[140px] truncate">{s.email}</div>
        </div>
      )
    });

    cols.push({
      key: 'gross',
      header: 'Monthly Gross',
      sortable: true,
      sortValue: s => (s.salaryBasic || 0) + (s.salaryHra || 0) + (s.salaryAllowances || 0),
      render: s => {
        const gross = (s.salaryBasic || 0) + (s.salaryHra || 0) + (s.salaryAllowances || 0);
        return <span className="font-mono font-bold text-slate-900 dark:text-white">₹{gross.toLocaleString()}</span>;
      }
    });

    if (visibleColumns.salaryHistoryCount) {
      cols.push({
        key: 'payslips',
        header: 'Payslips',
        align: 'center',
        sortable: false,
        render: s => (
          <button
            onClick={() => setSelectedStaffForSlip(s)}
            className="px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-800 text-[10px] font-bold hover:bg-sky-100 transition-colors cursor-pointer"
          >
            {(s.salaryHistory ? s.salaryHistory.length : 1)} Records
          </button>
        )
      });
    }

    cols.push({
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: s => s.status,
      render: s => (
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
          s.status === 'Active'
            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
            : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
        }`}>
          {s.status}
        </span>
      )
    });

    cols.push({
      key: 'actions',
      header: 'Actions',
      align: 'right',
      sortable: false,
      render: s => (
        <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
          <button
            onClick={() => setViewingStaffDossier(s)}
            className="p-1 rounded text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 transition-colors cursor-pointer"
            title="View Full Biographical Dossier & Account Info"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setEditingStaff(s)}
            className="p-1 rounded text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 transition-colors cursor-pointer"
            title="Edit Staff Record"
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => handleDeleteStaff(s.id)}
            className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
            title="Delete Staff Record"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )
    });

    return cols;
  }, [visibleColumns]);

  const toggleSelectStaff = (id: string) => {
    setSelectedStaffIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  // Handle Create Staff (persisted to real backend API with idempotency, HMAC Aadhaar privacy & auto login provisioning)
  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffSubmitError(null);
    if (isSubmittingStaff) return;

    const cleanName = String(newStaff.name || '').trim();
    const cleanPhone = String(newStaff.phone || '').trim();
    const cleanDesignation = String(newStaff.designation || '').trim();
    const cleanDepartment = String(newStaff.department || '').trim();

    if (!cleanName) {
      setStaffSubmitError('Full legal name is required.');
      return;
    }
    if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 10) {
      setStaffSubmitError('A valid 10-digit primary mobile number is required for staff onboarding.');
      return;
    }
    if (!cleanDesignation || !cleanDepartment) {
      setStaffSubmitError('Department and designation are required.');
      return;
    }
    const rawAadhaarDigits = String(newStaff.aadhaarNo || '').replace(/\D/g, '');
    if (rawAadhaarDigits.length > 0 && rawAadhaarDigits.length !== 12) {
      setStaffSubmitError('Aadhaar number must be exactly 12 digits (or leave blank and provide an alternative identity reference).');
      return;
    }

    setIsSubmittingStaff(true);
    try {
      const payload = {
        empId: String(newStaff.empId || '').trim() || undefined,
        name: cleanName,
        role: newStaff.role || 'Teacher',
        designation: cleanDesignation,
        department: cleanDepartment,
        employmentType: newStaff.employmentType || 'Full-Time',
        dob: newStaff.dob || undefined,
        qualification: String(newStaff.qualification || '').trim(),
        phone: cleanPhone,
        email: String(newStaff.email || '').trim().toLowerCase(),
        joiningDate: newStaff.joiningDate || todayStr,
        salaryBasic: Number(newStaff.salaryBasic) || 0,
        status: (newStaff.status as any) || 'Active',
        aadhaarNo: rawAadhaarDigits || undefined,
        aadhaarVerificationStatus: newStaff.aadhaarVerificationStatus || (rawAadhaarDigits ? 'RECORDED_UNVERIFIED' : 'NOT_VERIFIED'),
        aadhaarVerificationRef: String(newStaff.aadhaarVerificationRef || '').trim() || undefined,
        altIdentityType: String(newStaff.altIdentityType || '').trim() || undefined,
        altIdentityRef: String(newStaff.altIdentityRef || '').trim() || undefined,
        idempotencyKey: staffIdempotencyKey
      };

      const res = await apiClient.post<{
        success: boolean;
        id?: string;
        publicId?: string;
        staff?: any;
        provisionedAccount?: {
          username: string;
          role: string;
          status: string;
          email?: string;
          emailSent?: boolean;
          invitationSent?: boolean;
          initialPassword?: string;
          activationChannel?: string;
        };
      }>('/api/v1/staff', payload);

      if (res.error || !res.data?.staff) {
        setStaffSubmitError(res.error || 'Could not save staff record. Please verify details and try again.');
        return;
      }

      const saved = res.data.staff;
      const createdStaff: TeacherStaff & { aadhaarLast4?: string | null; aadhaarMasked?: string | null; publicId?: string | null } = {
        id: saved.id,
        publicId: saved.publicId || res.data.publicId || null,
        empId: saved.empId || saved.emp_id || '',
        name: saved.name,
        role: saved.role || payload.role,
        designation: saved.designation || cleanDesignation,
        department: saved.department || cleanDepartment,
        qualification: saved.qualification || payload.qualification,
        phone: saved.phone || cleanPhone,
        email: saved.email || payload.email,
        joiningDate: saved.joiningDate || payload.joiningDate,
        assignedClasses: Array.isArray(saved.assignedClasses) ? saved.assignedClasses : [],
        assignedSubjects: Array.isArray(saved.assignedSubjects) ? saved.assignedSubjects : [],
        salaryBasic: Number(saved.salaryBasic ?? payload.salaryBasic) || 0,
        salaryHra: Number(newStaff.salaryHra) || 0,
        salaryAllowances: Number(newStaff.salaryAllowances) || 0,
        status: (saved.status as any) || 'Active',
        accountNumber: newStaff.accountNumber?.trim() || '',
        bankName: newStaff.bankName?.trim() || '',
        ifscCode: newStaff.ifscCode?.trim() || '',
        address: newStaff.address?.trim() || '',
        panNo: newStaff.panNo?.trim() || '',
        aadhaarLast4: saved.aadhaarLast4 || null,
        aadhaarMasked: saved.aadhaarMasked || null,
        salaryHistory: []
      };

      if (onUpdateStore) {
        onUpdateStore(prev => ({
          ...prev,
          staff: [createdStaff, ...prev.staff.filter(s => s.id !== createdStaff.id)]
        }));
      }

      const acct = res.data.provisionedAccount;
      if (acct?.username) {
        const sentByEmail = Boolean(acct.emailSent || acct.invitationSent);
        setStaffProvisioningBanner(
          sentByEmail
            ? `Onboarded ${createdStaff.name} (${createdStaff.empId}). Login credentials emailed to ${acct.email || createdStaff.email} (@${acct.username}).`
            : `Onboarded ${createdStaff.name} (${createdStaff.empId}). Login provisioned: @${acct.username} (${acct.role}) — ${acct.status}.`
        );
        if (acct.initialPassword || sentByEmail) {
          setStaffCredentialHandover({
            name: createdStaff.name,
            empId: createdStaff.empId,
            username: acct.username,
            role: acct.role,
            email: acct.email || createdStaff.email,
            emailSent: sentByEmail,
            initialPassword: acct.initialPassword
          });
          setCopiedStaffCred(false);
        }
      } else {
        setStaffProvisioningBanner(`Onboarded ${createdStaff.name} (${createdStaff.empId}) successfully.`);
      }

      setIsAddStaffModalOpen(false);
      setStaffIdempotencyKey(
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? `stf-idem-${crypto.randomUUID()}`
          : `stf-idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      );
      setNewStaff({
        empId: '',
        name: '',
        dob: '',
        designation: '',
        department: 'Academics',
        employmentType: 'Full-Time',
        qualification: '',
        phone: '',
        email: '',
        joiningDate: todayStr,
        salaryBasic: 0,
        salaryHra: 0,
        salaryAllowances: 0,
        status: 'Active',
        role: 'Teacher',
        accountNumber: '',
        bankName: '',
        ifscCode: '',
        address: '',
        panNo: '',
        aadhaarNo: '',
        aadhaarVerificationStatus: 'NOT_VERIFIED',
        aadhaarVerificationRef: '',
        altIdentityType: '',
        altIdentityRef: ''
      });
    } catch (err: any) {
      setStaffSubmitError(err?.message || 'Unexpected error while onboarding staff.');
    } finally {
      setIsSubmittingStaff(false);
    }
  };

  const handleDeleteStaff = (staffId: string) => {
    if (!onUpdateStore) return;
    if (window.confirm('Are you sure you want to remove this staff member record?')) {
      onUpdateStore(prev => ({
        ...prev,
        staff: prev.staff.filter(s => s.id !== staffId)
      }));
    }
  };

  // Leave Request Submission
  const handleApplyLeave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateStore) return;

    const targetStaff = store.staff.find(s => s.id === leaveStaffId);
    if (!targetStaff) return;

    const daysCount = Math.max(
      1,
      Math.round((new Date(leaveTo).getTime() - new Date(leaveFrom).getTime()) / (1000 * 60 * 60 * 24)) + 1
    );

    const newReq: StaffLeaveRequest = {
      id: `lr-${Date.now()}`,
      staffId: targetStaff.id,
      staffName: targetStaff.name,
      department: targetStaff.department,
      role: targetStaff.role,
      leaveType,
      fromDate: leaveFrom,
      toDate: leaveTo,
      days: daysCount,
      reason: leaveReason.trim() || 'Medical / Personal Leave',
      appliedDate: todayStr,
      status: 'Pending'
    };

    onUpdateStore(prev => ({
      ...prev,
      staffLeaveRequests: [newReq, ...(prev.staffLeaveRequests || [])]
    }));

    setIsLeaveModalOpen(false);
  };

  const handleUpdateLeaveStatus = (leaveId: string, status: 'Approved' | 'Rejected') => {
    if (!onUpdateStore) return;
    onUpdateStore(prev => ({
      ...prev,
      staffLeaveRequests: (prev.staffLeaveRequests || []).map(lr =>
        lr.id === leaveId
          ? {
              ...lr,
              status,
              approvedBy: status === 'Approved' ? `${store.profile.principalName} (Principal)` : undefined
            }
          : lr
      )
    }));
  };

  // Quick Teacher Attendance Roll-Call — save each edit to the school store.
  const handleTeacherAttendanceChange = (staffId: string, status: 'Present' | 'Absent' | 'Half Day' | 'On Leave') => {
    setTeacherAttendanceMap(prev => ({ ...prev, [staffId]: status }));
    persistTeacherAttendance({ [staffId]: status });
  };

  const handleTeacherAttendanceMapUpdate = (nextMap: Record<string, 'Present' | 'Absent' | 'Half Day' | 'On Leave'>) => {
    setTeacherAttendanceMap(nextMap);
    persistTeacherAttendance(nextMap);
  };

  const handleMarkAllTeachers = (status: 'Present' | 'Absent' | 'Half Day' | 'On Leave') => {
    const updated: Record<string, 'Present' | 'Absent' | 'Half Day' | 'On Leave'> = {};
    store.staff.forEach(staff => { updated[staff.id] = status; });
    setTeacherAttendanceMap(updated);
    persistTeacherAttendance(updated);
  };

  // Export Staff Roster to Excel
  const handleExportStaffExcel = (mode: 'selected' | 'all' = 'all') => {
    const targetList = mode === 'selected'
      ? sortedStaff.filter(s => selectedStaffIds.includes(s.id))
      : sortedStaff;

    if (targetList.length === 0) {
      setStaffProvisioningBanner('No staff records selected to export.');
      return;
    }

    const rows = targetList.map(s => ({
      'Employee ID': s.empId,
      'Full Name': s.name,
      'Designation': s.designation,
      'Department': s.department,
      'Role': s.role,
      'Phone': s.phone,
      'Email': s.email,
      'Bank Account Number': s.accountNumber || 'N/A',
      'Bank Name': s.bankName || 'N/A',
      'IFSC Code': s.ifscCode || 'N/A',
      'Address': s.address || 'N/A',
      'PAN Number': s.panNo || 'N/A',
      'Aadhaar (Masked)': maskStaffAadhaar(s),
      'Basic Salary (₹)': s.salaryBasic,
      'HRA (₹)': s.salaryHra,
      'Allowances (₹)': s.salaryAllowances,
      'Gross Salary (₹)': s.salaryBasic + s.salaryHra + s.salaryAllowances,
      'Employment Status': s.status
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Staff Dossier');
    XLSX.writeFile(wb, `Staff_Dossier_${mode === 'selected' ? 'Selected_' : ''}${todayStr}.xlsx`);
  };

  // Export Staff Roster to CSV
  const handleExportStaffCsv = (mode: 'selected' | 'all' = 'all') => {
    const targetList = mode === 'selected'
      ? sortedStaff.filter(s => selectedStaffIds.includes(s.id))
      : sortedStaff;

    if (targetList.length === 0) {
      setStaffProvisioningBanner('No staff records selected to export.');
      return;
    }

    const rows = targetList.map(s => ({
      'Employee ID': s.empId,
      'Full Name': s.name,
      'Designation': s.designation,
      'Department': s.department,
      'Role': s.role,
      'Phone': s.phone,
      'Email': s.email,
      'Bank Account Number': s.accountNumber || 'N/A',
      'Bank Name': s.bankName || 'N/A',
      'IFSC Code': s.ifscCode || 'N/A',
      'Address': s.address || 'N/A',
      'PAN Number': s.panNo || 'N/A',
      'Aadhaar (Masked)': maskStaffAadhaar(s),
      'Basic Salary (₹)': s.salaryBasic,
      'HRA (₹)': s.salaryHra,
      'Allowances (₹)': s.salaryAllowances,
      'Gross Salary (₹)': s.salaryBasic + s.salaryHra + s.salaryAllowances,
      'Employment Status': s.status
    }));

    exportToCsv(rows, `Staff_Dossier_${mode === 'selected' ? 'Selected_' : ''}${todayStr}.csv`);
  };

  const totalPayrollGross = store.staff.reduce(
    (sum, s) => sum + (s.salaryBasic + s.salaryHra + s.salaryAllowances),
    0
  );

  const pendingLeavesCount = (store.staffLeaveRequests || []).filter(lr => lr.status === 'Pending').length;

  return (
    <div className="space-y-5">
      {staffProvisioningBanner && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{staffProvisioningBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStaffProvisioningBanner(null)}
            className="text-xs font-bold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {staffCredentialHandover && (
        <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <KeyRound className="w-4 h-4 text-sky-500" />
              <span>
                Staff Portal Credentials Ready — {staffCredentialHandover.name} ({staffCredentialHandover.role})
              </span>
            </div>
            <div className="text-slate-600 dark:text-slate-300 font-mono">
              Username: <strong>{staffCredentialHandover.username}</strong>
              {staffCredentialHandover.email ? ` • Email: ${staffCredentialHandover.email}` : ''}
              {staffCredentialHandover.initialPassword ? ` • Temp Password: ${staffCredentialHandover.initialPassword}` : ''}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {staffCredentialHandover.initialPassword && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(
                    `TEQVERSE Staff Login — Username: ${staffCredentialHandover.username} | Password: ${staffCredentialHandover.initialPassword}`
                  );
                  setCopiedStaffCred(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1 cursor-pointer"
              >
                {copiedStaffCred ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedStaffCred ? 'Copied' : 'Copy Credentials'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setStaffCredentialHandover(null)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}
      {/* Top Header & Navigation Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs transition-colors">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            Faculty & HR Management Directorate
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Complete biographical dossiers, bank accounts, teachers attendance, advanced leave applications, and monthly payroll.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate?.('id-cards')}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-indigo-500"
        >
          <CreditCard className="h-4 w-4" />
          Generate Staff ID Cards
        </button>

        {/* View Tabs */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700/80 text-xs font-bold flex-wrap">
          <button
            onClick={() => setActiveTab('directory')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'directory'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Staff Directory ({store.staff.length})
          </button>

          <button
            onClick={() => setActiveTab('attendance')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'attendance'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <CalendarCheck className="w-3.5 h-3.5" />
            Teachers Attendance
          </button>

          <button
            onClick={() => setActiveTab('leaves')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'leaves'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Leave Requests
            {pendingLeavesCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-white text-[10px]">
                {pendingLeavesCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('payrollHistory')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'payrollHistory'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            Salary History
          </button>

          <button
            onClick={() => setActiveTab('performance')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'performance'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            Appraisals
          </button>

          <button
            onClick={() => setActiveTab('training')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'training'
                ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            Training &amp; FDP
          </button>
        </div>
      </div>

      {/* TAB 1: STAFF DIRECTORY */}
      {activeTab === 'directory' && (
        <div className="space-y-4">
          <DataTableView<TeacherStaff>
            data={store.staff}
            columns={staffTableColumns}
            searchPlaceholder="Search faculty name, Emp ID, designation, phone..."
            searchableFields={[
              s => s.name,
              s => s.empId,
              s => s.designation,
              s => s.department,
              s => s.phone,
              s => s.email
            ]}
            filters={[
              {
                id: 'department',
                label: 'Department',
                options: departments.map(d => ({ label: d, value: d })),
                filterFn: (s, val) => s.department === val
              },
              {
                id: 'status',
                label: 'Status',
                options: [
                  { label: 'Active', value: 'Active' },
                  { label: 'On Leave', value: 'On Leave' },
                  { label: 'Resigned', value: 'Resigned' }
                ],
                filterFn: (s, val) => s.status === val
              }
            ]}
            enableDragAndDrop={true}
            onReorder={reorderedStaff => {
              if (onUpdateStore) {
                onUpdateStore(prev => ({
                  ...prev,
                  staff: reorderedStaff
                }));
              }
            }}
            selectable={true}
            selectedIds={selectedStaffIds}
            onSelectionChange={setSelectedStaffIds}
            actions={
              <>
                <button
                  type="button"
                  onClick={() => setShowColumnConfig(!showColumnConfig)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer relative"
                  title="Configure displayed table columns"
                >
                  <Columns3 className="w-3.5 h-3.5 text-sky-500" />
                  <span>Columns</span>
                </button>

                {showColumnConfig && (
                  <div className="absolute right-12 mt-32 w-52 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-3 z-30 space-y-2 text-xs">
                    <div className="font-bold text-[10px] text-slate-400 uppercase tracking-wider mb-1">
                      Toggle Optional Columns
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={visibleColumns.accountNumber}
                        onChange={e => setVisibleColumns({ ...visibleColumns, accountNumber: e.target.checked })}
                        className="rounded text-sky-600 focus:ring-sky-500"
                      />
                      <span>Bank Account No &amp; IFSC</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={visibleColumns.address}
                        onChange={e => setVisibleColumns({ ...visibleColumns, address: e.target.checked })}
                        className="rounded text-sky-600 focus:ring-sky-500"
                      />
                      <span>Residential Address</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={visibleColumns.panAadhaar}
                        onChange={e => setVisibleColumns({ ...visibleColumns, panAadhaar: e.target.checked })}
                        className="rounded text-sky-600 focus:ring-sky-500"
                      />
                      <span>PAN / Aadhaar IDs</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={visibleColumns.salaryHistoryCount}
                        onChange={e => setVisibleColumns({ ...visibleColumns, salaryHistoryCount: e.target.checked })}
                        className="rounded text-sky-600 focus:ring-sky-500"
                      />
                      <span>Salary History Track</span>
                    </label>
                  </div>
                )}

                <button
                  onClick={() => handleExportStaffExcel('all')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer transition-all"
                  title="Export complete staff dataset to Excel"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Export Excel</span>
                </button>

                <button
                  onClick={() => handleExportStaffCsv('all')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs shadow-md shadow-teal-600/20 cursor-pointer transition-all"
                  title="Export complete staff dataset to CSV"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsBiometricModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer transition-all"
                  title="Biometric Fingerprint Scanner: Interface with USB scanners for staff clock-in / clock-out"
                >
                  <Fingerprint className="w-3.5 h-3.5 text-emerald-200 animate-pulse" />
                  <span>Biometric Scanner</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsBulkWizardOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
                  title="Guided CSV/Excel Import & Export Wizard with cell data validation"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-sky-200" />
                  <span>Bulk CSV/Excel Wizard</span>
                </button>

                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs shadow-xs cursor-pointer transition-all"
                  title="Print staff roster directory"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>

                <button
                  onClick={() => setIsQrScannerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
                  title="Launch Live Camera QR Attendance Scanner"
                >
                  <Camera className="w-3.5 h-3.5 text-sky-200" />
                  <QrCode className="w-3.5 h-3.5" />
                  <span>QR Attendance</span>
                </button>

                <button
                  onClick={() => setIsAddStaffModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Onboard Staff</span>
                </button>
              </>
            }
            bulkActions={selected => (
              <>
                <button
                  type="button"
                  onClick={() => handleExportStaffCsv('selected')}
                  className="px-3 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 font-black flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Selected CSV ({selected.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportStaffExcel('selected')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Export Selected Excel ({selected.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Selected ({selected.length})</span>
                </button>
              </>
            )}
          />
        </div>
      )}

      {/* TAB 2: TEACHERS ATTENDANCE */}
      {activeTab === 'attendance' && (
        <div className="space-y-4">
          {/* Header Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-xs">
            <div className="flex items-center gap-3">
              <div>
                <label className="block text-[10px] uppercase font-bold text-slate-400 mb-0.5">Roll-Call Date</label>
                <input
                  type="date"
                  value={attendanceDate}
                  max={todayStr}
                  onChange={e => setAttendanceDate(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-mono font-bold"
                />
              </div>

              <div className="flex items-center gap-1.5 pt-4">
                <button
                  onClick={() => handleMarkAllTeachers('Present')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold cursor-pointer transition-colors"
                >
                  Mark All Present
                </button>
                <button
                  onClick={() => handleMarkAllTeachers('On Leave')}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-xs font-bold cursor-pointer transition-colors"
                >
                  Mark All On Leave
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsQrScannerOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-black text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all animate-pulse hover:animate-none"
                title="Launch Live Camera QR Attendance Scanner & Faculty Badge Kiosk"
              >
                <Camera className="w-4 h-4 text-sky-200" />
                <QrCode className="w-4 h-4" />
                <span>QR Attendance Scanner</span>
              </button>

              <button
                onClick={() => setIsLeaveModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                Apply Leave Request
              </button>
            </div>
          </div>

          {/* Teacher Attendance Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Total Faculty</span>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">{store.staff.length} Teachers</div>
              <span className="text-xs text-slate-400">Scheduled duty on {attendanceDate}</span>
            </div>

            <div className="p-4 rounded-xl border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
              <span className="text-[10px] uppercase font-bold text-emerald-600 block">Present On Campus</span>
              <div className="text-2xl font-black text-emerald-600 mt-1">
                {store.staff.filter(s => teacherAttendanceMap[s.id] === 'Present').length} Teachers
              </div>
              <span className="text-xs text-emerald-500">Biometric / Roll Call logged</span>
            </div>

            <div className="p-4 rounded-xl border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
              <span className="text-[10px] uppercase font-bold text-amber-600 block">On Approved Leave</span>
              <div className="text-2xl font-black text-amber-600 mt-1">
                {store.staff.filter(s => teacherAttendanceMap[s.id] === 'On Leave').length} Teachers
              </div>
              <span className="text-xs text-amber-500">Substitutes assigned</span>
            </div>

            <div className="p-4 rounded-xl border bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
              <span className="text-[10px] uppercase font-bold text-rose-600 block">Absent / Unplanned</span>
              <div className="text-2xl font-black text-rose-600 mt-1">
                {store.staff.filter(s => teacherAttendanceMap[s.id] === 'Absent').length} Teachers
              </div>
              <span className="text-xs text-rose-500">Notice sent via HR</span>
            </div>
          </div>

          {/* Teacher Attendance Roster */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Emp ID</th>
                    <th className="px-4 py-3">Faculty Name</th>
                    <th className="px-4 py-3">Designation & Department</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3 text-center">Daily Status ({attendanceDate})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {store.staff.map(teacher => {
                    const status = teacherAttendanceMap[teacher.id] || 'Not Marked';

                    return (
                      <tr key={teacher.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-sky-600 dark:text-sky-400">{teacher.empId}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">{teacher.name}</div>
                          <div className="text-[10px] text-slate-400">{teacher.qualification}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{teacher.designation}</div>
                          <div className="text-[10px] text-slate-400">{teacher.department}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{teacher.phone}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => handleTeacherAttendanceChange(teacher.id, 'Present')}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                status === 'Present'
                                  ? 'bg-emerald-600 text-white shadow-xs font-black'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200'
                              }`}
                            >
                              Present
                            </button>
                            <button
                              onClick={() => handleTeacherAttendanceChange(teacher.id, 'Half Day')}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                status === 'Half Day'
                                  ? 'bg-amber-500 text-white shadow-xs font-black'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200'
                              }`}
                            >
                              Half Day
                            </button>
                            <button
                              onClick={() => handleTeacherAttendanceChange(teacher.id, 'On Leave')}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                status === 'On Leave'
                                  ? 'bg-indigo-600 text-white shadow-xs font-black'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200'
                              }`}
                            >
                              On Leave
                            </button>
                            <button
                              onClick={() => handleTeacherAttendanceChange(teacher.id, 'Absent')}
                              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                status === 'Absent'
                                  ? 'bg-rose-600 text-white shadow-xs font-black'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200'
                              }`}
                            >
                              Absent
                            </button>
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
      )}

      {/* TAB 3: ADVANCED LEAVE REQUESTS */}
      {activeTab === 'leaves' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-xs">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-sky-500" />
                Advanced Faculty Leave Application & Sanction Registry
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Casual, medical, duty, and earned leave requests with multi-day tracking and administrative sanctions.
              </p>
            </div>

            <button
              onClick={() => setIsLeaveModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              Apply Leave Request
            </button>
          </div>

          {/* Leaves Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Faculty / Applicant</th>
                    <th className="px-4 py-3">Leave Category</th>
                    <th className="px-4 py-3">Duration & Dates</th>
                    <th className="px-4 py-3">Days</th>
                    <th className="px-4 py-3">Reason / Purpose</th>
                    <th className="px-4 py-3">Applied Date</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Sanction Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {(!store.staffLeaveRequests || store.staffLeaveRequests.length === 0) ? (
                    <tr>
                      <td colSpan={8} className="text-center py-10 text-slate-400">
                        No faculty leave applications submitted.
                      </td>
                    </tr>
                  ) : (
                    store.staffLeaveRequests.map(lr => (
                      <tr key={lr.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">{lr.staffName}</div>
                          <div className="text-[10px] text-slate-400">{lr.department}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-slate-800 dark:text-slate-200">{lr.leaveType}</span>
                        </td>
                        <td className="px-4 py-3 font-mono">
                          {lr.fromDate} <span className="text-slate-400">to</span> {lr.toDate}
                        </td>
                        <td className="px-4 py-3 font-bold text-sky-600 dark:text-sky-400">
                          {lr.days} Day{lr.days > 1 ? 's' : ''}
                        </td>
                        <td className="px-4 py-3 max-w-[220px] truncate text-slate-600 dark:text-slate-300" title={lr.reason}>
                          {lr.reason}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-400">{lr.appliedDate}</td>
                        <td className="px-4 py-3">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            lr.status === 'Approved'
                              ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800'
                              : lr.status === 'Rejected'
                              ? 'bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-400 border-rose-300 dark:border-rose-800'
                              : 'bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 border-amber-300 dark:border-amber-800'
                          }`}>
                            {lr.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {lr.status === 'Pending' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => handleUpdateLeaveStatus(lr.id, 'Approved')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-xs transition-colors"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => handleUpdateLeaveStatus(lr.id, 'Rejected')}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer shadow-xs transition-colors"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">
                              {lr.approvedBy || 'Sanction Closed'}
                            </span>
                          )}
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

      {/* TAB 4: SALARY HISTORY */}
      {activeTab === 'payrollHistory' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-xs">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-500" />
                Staff Compensation & Historical Salary Disbursement Ledger
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Past monthly payslips, bank transfer references, gross wages, statutory EPF/PT deductions, and net disbursements.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate?.('payroll')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer"
                title="Launch Full-Screen Biometric Payroll Management Module"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Launch Biometric Payroll Engine</span>
              </button>

              <button
                onClick={() => handleExportStaffExcel('all')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Ledger
              </button>
            </div>
          </div>

          {/* Salary Records List */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Emp ID & Name</th>
                    <th className="px-4 py-3">Pay Month</th>
                    <th className="px-4 py-3">Bank Account & IFSC</th>
                    <th className="px-4 py-3">Basic (₹)</th>
                    <th className="px-4 py-3">HRA + Allowances (₹)</th>
                    <th className="px-4 py-3">Deductions (₹)</th>
                    <th className="px-4 py-3">Net Disbursed (₹)</th>
                    <th className="px-4 py-3">Transfer Ref No</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Advice Payslip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {store.staff.map(s => {
                    const gross = s.salaryBasic + s.salaryHra + s.salaryAllowances;
                    const deductions = Math.round(s.salaryBasic * 0.12) + 1700;
                    const net = gross - deductions;

                    return (
                      <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">{s.name}</div>
                          <div className="font-mono text-[10px] text-sky-600 dark:text-sky-400">{s.empId}</div>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800 dark:text-slate-200">
                          September 2026
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                            {s.accountNumber || '109201994821'}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {s.bankName || 'Canara Bank'} • {s.ifscCode || 'CNRB0002811'}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono">₹{s.salaryBasic.toLocaleString()}</td>
                        <td className="px-4 py-3 font-mono">₹{(s.salaryHra + s.salaryAllowances).toLocaleString()}</td>
                        <td className="px-4 py-3 font-mono text-rose-600">₹{deductions.toLocaleString()}</td>
                        <td className="px-4 py-3 font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          ₹{net.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-500">NEFT-{s.empId.replace(/[^0-9]/g, '') || '99214'}</td>
                        <td className="px-4 py-3">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800">
                            Disbursed
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => setSelectedStaffForSlip(s)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 text-sky-700 dark:text-slate-200 text-xs font-semibold cursor-pointer border border-sky-200 dark:border-slate-700"
                          >
                            <Printer className="w-3 h-3 text-sky-500" />
                            Print Slip
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PERFORMANCE & APPRAISAL */}
      {activeTab === 'performance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-sky-500" />
              Record Staff KPI Appraisal Review
            </h3>
            <form
              onSubmit={e => {
                e.preventDefault();
                const target = store.staff.find(s => s.id === appraisalForm.staffId) || store.staff[0];
                if (!target || !onUpdateStore) return;
                if (!Number.isFinite(Number(appraisalForm.kpiScore)) || Number(appraisalForm.kpiScore) < 1 || Number(appraisalForm.kpiScore) > 100) {
                  alert('Enter a valid reviewed KPI score between 1 and 100.');
                  return;
                }
                const rec = {
                  id: `app-${Date.now()}`,
                  staffId: target.id,
                  staffName: target.name,
                  empId: target.empId,
                  department: target.department,
                  cycle: appraisalForm.cycle,
                  kpiScore: Number(appraisalForm.kpiScore),
                  rating: appraisalForm.rating,
                  remarks: appraisalForm.remarks,
                  date: new Date().toISOString().split('T')[0]
                };
                onUpdateStore(prev => ({
                  ...prev,
                  staffAppraisals: [rec, ...((prev as any).staffAppraisals || [])]
                }));
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Faculty / Staff Member</label>
                <select
                  value={appraisalForm.staffId}
                  onChange={e => setAppraisalForm({ ...appraisalForm, staffId: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-semibold"
                >
                  {store.staff.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.empId} • {s.department})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">KPI Score (/100)</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={appraisalForm.kpiScore}
                    onChange={e => setAppraisalForm({ ...appraisalForm, kpiScore: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Rating Band</label>
                  <select
                    value={appraisalForm.rating}
                    onChange={e => setAppraisalForm({ ...appraisalForm, rating: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-semibold"
                  >
                    <option value="Outstanding (Band A+)">Outstanding (Band A+)</option>
                    <option value="Exceeds Expectations">Exceeds Expectations</option>
                    <option value="Meets Expectations">Meets Expectations</option>
                    <option value="Needs Improvement">Needs Improvement</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Principal / HOD Evaluation Remarks</label>
                <textarea
                  rows={3}
                  value={appraisalForm.remarks}
                  onChange={e => setAppraisalForm({ ...appraisalForm, remarks: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-sm"
              >
                Save KPI Appraisal Review
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Faculty Performance &amp; Annual Appraisal Matrix
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Faculty Member</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">KPI Score</th>
                    <th className="px-4 py-3">Appraisal Rating</th>
                    <th className="px-4 py-3">Evaluation Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {(((store as any).staffAppraisals as any[]) || []).map((item: any) => (
                    <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">{item.staffName}</div>
                        <div className="font-mono text-[10px] text-sky-600">{item.empId}</div>
                      </td>
                      <td className="px-4 py-3">{item.department}</td>
                      <td className="px-4 py-3 font-mono font-black text-emerald-600">{item.kpiScore}/100</td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                          {item.rating}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{item.remarks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(!((store as any).staffAppraisals || []).length) && (
                <p className="py-6 text-center text-xs text-slate-500">
                  No appraisal records yet. Save a reviewed KPI appraisal to display verified employee performance here.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: TRAINING & DEVELOPMENT */}
      {activeTab === 'training' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-indigo-500" />
              Log Faculty Development Program (FDP)
            </h3>
            <form
              onSubmit={e => {
                e.preventDefault();
                if (!trainingForm.title.trim() || !onUpdateStore) return;
                const prog = {
                  id: `trn-${Date.now()}`,
                  ...trainingForm,
                  status: 'Completed & Certified'
                };
                onUpdateStore(prev => ({
                  ...prev,
                  staffTrainings: [prog, ...((prev as any).staffTrainings || [])]
                }));
                setTrainingForm(prev => ({ ...prev, title: '' }));
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Workshop / Certification Title *</label>
                <input
                  type="text"
                  required
                  value={trainingForm.title}
                  onChange={e => setTrainingForm({ ...trainingForm, title: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Certifying Body / Trainer</label>
                <input
                  type="text"
                  value={trainingForm.trainer}
                  onChange={e => setTrainingForm({ ...trainingForm, trainer: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Date</label>
                  <input
                    type="date"
                    value={trainingForm.date}
                    onChange={e => setTrainingForm({ ...trainingForm, date: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">CPD Hours</label>
                  <input
                    type="number"
                    min={1}
                    value={trainingForm.durationHours}
                    onChange={e => setTrainingForm({ ...trainingForm, durationHours: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono font-bold"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs cursor-pointer shadow-sm"
              >
                Record Training &amp; CPD Credits
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Teacher Training, Workshops &amp; CPD Certification Log
            </h3>
            <div className="space-y-3">
              {(((store as any).staffTrainings as any[]) || [
                {
                  id: 'trn-1',
                  title: 'NEP 2020 Experiential Learning & Competency Assessment',
                  trainer: 'CBSE Coe Training Directorate',
                  date: '2026-08-14',
                  durationHours: 16,
                  department: 'All Academic Faculty',
                  status: 'Completed & Certified'
                },
                {
                  id: 'trn-2',
                  title: 'Digital Smartboard & AI Classroom Pedagogy',
                  trainer: 'TEQVERSE EdTech Academy',
                  date: '2026-09-05',
                  durationHours: 8,
                  department: 'STEM & Senior Secondary',
                  status: 'Completed & Certified'
                }
              ]).map((t: any) => (
                <div
                  key={t.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="font-bold text-xs text-slate-900 dark:text-white">{t.title}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Body: {t.trainer} • Target: {t.department} • Date: {t.date}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                      {t.durationHours} CPD Hrs • {t.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: Full Staff Biographical Dossier & Account Info ("Staff entire data") */}
      {viewingStaffDossier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl relative text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center font-bold text-lg">
                  {viewingStaffDossier.name.charAt(0)}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {viewingStaffDossier.name}
                  </h3>
                  <div className="text-xs text-slate-400 font-mono">
                    {viewingStaffDossier.empId} • {viewingStaffDossier.designation} ({viewingStaffDossier.department})
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setViewingStaffDossier(null)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Bank Details Section */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="font-bold text-[11px] text-sky-600 dark:text-sky-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Building className="w-3.5 h-3.5" />
                  Direct Salary Bank Credit & Account Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase block font-semibold">Account Number</span>
                    <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                      {viewingStaffDossier.accountNumber || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase block font-semibold">Bank Name</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {viewingStaffDossier.bankName || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase block font-semibold">IFSC Code</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      {viewingStaffDossier.ifscCode || '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Statutory & Residential Address */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="font-bold text-[11px] text-sky-600 dark:text-sky-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  Address &amp; Statutory Identification
                </div>
                <div className="space-y-2">
                  <div>
                    <span className="text-[10px] text-slate-400 uppercase block font-semibold">Residential Address</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {viewingStaffDossier.address || '—'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase block font-semibold">PAN Card Number</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {viewingStaffDossier.panNo || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 uppercase block font-semibold">Aadhaar UID (Masked)</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {maskStaffAadhaar(viewingStaffDossier)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Monthly Wage Breakdown */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="font-bold text-[11px] text-emerald-600 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5" />
                  Monthly Compensation Structure
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="p-2 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 block font-semibold">Basic Pay</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      ₹{viewingStaffDossier.salaryBasic.toLocaleString()}
                    </span>
                  </div>
                  <div className="p-2 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 block font-semibold">HRA</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      ₹{viewingStaffDossier.salaryHra.toLocaleString()}
                    </span>
                  </div>
                  <div className="p-2 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800">
                    <span className="text-[10px] text-slate-400 block font-semibold">Allowances</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      ₹{viewingStaffDossier.salaryAllowances.toLocaleString()}
                    </span>
                  </div>
                  <div className="p-2 bg-emerald-50 dark:bg-emerald-950/60 rounded-lg border border-emerald-300 dark:border-emerald-800">
                    <span className="text-[10px] text-emerald-600 block font-semibold">Gross Monthly</span>
                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-400">
                      ₹{(viewingStaffDossier.salaryBasic + viewingStaffDossier.salaryHra + viewingStaffDossier.salaryAllowances).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-800 mt-5">
              <button
                type="button"
                onClick={() => {
                  setSelectedStaffForSlip(viewingStaffDossier);
                  setViewingStaffDossier(null);
                }}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer"
              >
                Print Current Payslip
              </button>
              <button
                type="button"
                onClick={() => setViewingStaffDossier(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
              >
                Close Dossier
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Add Staff Modal (With Bank Account, Address, PAN, Aadhaar) */}
      {isAddStaffModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl p-6 shadow-2xl relative text-slate-900 dark:text-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <UserCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Onboard New Faculty / Staff</h3>
                  <div className="text-[11px] text-slate-500">Create employee biographical dossier, banking & payroll setup</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddStaffModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateStaff} className="space-y-3.5 text-xs">
              {staffSubmitError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 font-semibold flex items-center justify-between gap-2">
                  <span>{staffSubmitError}</span>
                  <button type="button" onClick={() => setStaffSubmitError(null)} className="underline text-[11px] cursor-pointer">
                    Dismiss
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Employee ID (Auto if blank)</label>
                  <input
                    type="text"
                    placeholder="Auto monotonic ID"
                    value={newStaff.empId}
                    onChange={e => setNewStaff({ ...newStaff, empId: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Full Legal Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Dr. Rajeshwari Nair"
                    value={newStaff.name}
                    onChange={e => setNewStaff({ ...newStaff, name: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Role *</label>
                  <select
                    value={newStaff.role}
                    onChange={e => setNewStaff({ ...newStaff, role: e.target.value as any })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  >
                    <option value="Teacher">Teacher</option>
                    <option value="Class Teacher">Class Teacher</option>
                    <option value="Accountant">Accountant</option>
                    <option value="Librarian">Librarian</option>
                    <option value="Transport Manager">Transport Manager</option>
                    <option value="Hostel Warden">Hostel Warden</option>
                    <option value="Office Staff">Office Staff</option>
                    <option value="Principal">Principal</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Employment Type *</label>
                  <select
                    value={newStaff.employmentType || 'Full-Time'}
                    onChange={e => setNewStaff({ ...newStaff, employmentType: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  >
                    <option value="Full-Time">Full-Time</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Contract">Contract</option>
                    <option value="Visiting">Visiting Faculty</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Joining Date *</label>
                  <input
                    type="date"
                    required
                    value={newStaff.joiningDate || todayStr}
                    onChange={e => setNewStaff({ ...newStaff, joiningDate: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Designation *</label>
                  <input
                    type="text"
                    required
                    value={newStaff.designation}
                    onChange={e => setNewStaff({ ...newStaff, designation: e.target.value })}
                    placeholder="e.g. Senior Faculty / HOD"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Department *</label>
                  <input
                    type="text"
                    required
                    value={newStaff.department}
                    onChange={e => setNewStaff({ ...newStaff, department: e.target.value })}
                    placeholder="e.g. Science & Physics"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Primary Mobile *</label>
                  <input
                    type="tel"
                    required
                    value={newStaff.phone}
                    onChange={e => setNewStaff({ ...newStaff, phone: e.target.value })}
                    placeholder="10-digit mobile"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Official Email (Optional)</label>
                  <input
                    type="email"
                    value={newStaff.email}
                    onChange={e => setNewStaff({ ...newStaff, email: e.target.value })}
                    placeholder="Optional (mobile OTP supported)"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Date of Birth</label>
                  <input
                    type="date"
                    value={newStaff.dob || ''}
                    onChange={e => setNewStaff({ ...newStaff, dob: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              {/* Lawful Identity & Statutory Setup */}
              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-[11px] font-bold text-sky-600 dark:text-sky-400 uppercase">
                  Identity Verification (Masked Aadhaar / Alternative ID) &amp; Bank Setup
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Aadhaar UID (Hashed server-side, only last 4 shown)</label>
                    <input
                      type="text"
                      value={newStaff.aadhaarNo || ''}
                      onChange={e => setNewStaff({ ...newStaff, aadhaarNo: e.target.value })}
                      placeholder="12-digit Aadhaar (optional if Alt ID used)"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Aadhaar Record Status (Not UIDAI Verification)</label>
                    <select
                      value={newStaff.aadhaarVerificationStatus || 'NOT_VERIFIED'}
                      onChange={e => setNewStaff({ ...newStaff, aadhaarVerificationStatus: e.target.value })}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5"
                    >
                      <option value="RECORDED_UNVERIFIED">Recorded for Duplicate Prevention (Not UIDAI Verified)</option>
                      <option value="NOT_VERIFIED">Pending / Not Yet Recorded</option>
                      <option value="EXCEPTION_ALT_ID">Authorized Alternative ID Exception</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Alternative ID Type (if Aadhaar unavailable)</label>
                    <select
                      value={newStaff.altIdentityType || ''}
                      onChange={e => setNewStaff({ ...newStaff, altIdentityType: e.target.value })}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5"
                    >
                      <option value="">None</option>
                      <option value="PAN">PAN Card</option>
                      <option value="PASSPORT">Passport</option>
                      <option value="VOTER_ID">Voter ID</option>
                      <option value="DRIVING_LICENSE">Driving License</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Alternative ID Reference</label>
                    <input
                      type="text"
                      value={newStaff.altIdentityRef || ''}
                      onChange={e => setNewStaff({ ...newStaff, altIdentityRef: e.target.value })}
                      placeholder="Document reference number"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Account Number</label>
                    <input
                      type="text"
                      value={newStaff.accountNumber || ''}
                      onChange={e => setNewStaff({ ...newStaff, accountNumber: e.target.value })}
                      placeholder="Optional"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Bank Name</label>
                    <input
                      type="text"
                      value={newStaff.bankName || ''}
                      onChange={e => setNewStaff({ ...newStaff, bankName: e.target.value })}
                      placeholder="Optional"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">IFSC Code</label>
                    <input
                      type="text"
                      value={newStaff.ifscCode || ''}
                      onChange={e => setNewStaff({ ...newStaff, ifscCode: e.target.value })}
                      placeholder="Optional"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 font-mono uppercase"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">PAN Card Number</label>
                    <input
                      type="text"
                      value={newStaff.panNo || ''}
                      onChange={e => setNewStaff({ ...newStaff, panNo: e.target.value })}
                      placeholder="Optional"
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Qualification</label>
                    <input
                      type="text"
                      value={newStaff.qualification || ''}
                      onChange={e => setNewStaff({ ...newStaff, qualification: e.target.value })}
                      placeholder="e.g. M.Sc., B.Ed."
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5"
                    />
                  </div>
                </div>
              </div>

              {/* Monthly Wage Inputs */}
              <div className="p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase">
                  Monthly Compensation Structure (₹)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Basic Pay</label>
                    <input
                      type="number"
                      min={0}
                      value={newStaff.salaryBasic}
                      onChange={e => setNewStaff({ ...newStaff, salaryBasic: Number(e.target.value) })}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">HRA</label>
                    <input
                      type="number"
                      min={0}
                      value={newStaff.salaryHra}
                      onChange={e => setNewStaff({ ...newStaff, salaryHra: Number(e.target.value) })}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">Allowances</label>
                    <input
                      type="number"
                      min={0}
                      value={newStaff.salaryAllowances}
                      onChange={e => setNewStaff({ ...newStaff, salaryAllowances: Number(e.target.value) })}
                      className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddStaffModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingStaff}
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                >
                  {isSubmittingStaff ? 'Onboarding & Provisioning...' : 'Onboard & Provision Login'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Modify Staff Record */}
      {editingStaff && onUpdateStore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl relative text-slate-900 dark:text-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Modify Faculty / Staff Record</h3>
                  <div className="text-[11px] text-slate-500">Update employee details, designation, bank & salary</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={e => {
                e.preventDefault();
                onUpdateStore(prev => ({
                  ...prev,
                  staff: prev.staff.map(s => (s.id === editingStaff.id ? editingStaff : s))
                }));
                setEditingStaff(null);
              }}
              className="space-y-3.5 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Employee ID</label>
                  <input
                    type="text"
                    disabled
                    value={editingStaff.empId}
                    className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono opacity-70"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Full Legal Name</label>
                  <input
                    type="text"
                    required
                    value={editingStaff.name}
                    onChange={e => setEditingStaff({ ...editingStaff, name: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Designation</label>
                  <input
                    type="text"
                    value={editingStaff.designation}
                    onChange={e => setEditingStaff({ ...editingStaff, designation: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Department</label>
                  <input
                    type="text"
                    value={editingStaff.department}
                    onChange={e => setEditingStaff({ ...editingStaff, department: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Bank Account No</label>
                  <input
                    type="text"
                    value={editingStaff.accountNumber || ''}
                    onChange={e => setEditingStaff({ ...editingStaff, accountNumber: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">IFSC Code</label>
                  <input
                    type="text"
                    value={editingStaff.ifscCode || ''}
                    onChange={e => setEditingStaff({ ...editingStaff, ifscCode: e.target.value.toUpperCase() })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Address</label>
                <input
                  type="text"
                  value={editingStaff.address || ''}
                  onChange={e => setEditingStaff({ ...editingStaff, address: e.target.value })}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Basic (₹)</label>
                  <input
                    type="number"
                    value={editingStaff.salaryBasic}
                    onChange={e => setEditingStaff({ ...editingStaff, salaryBasic: Number(e.target.value) })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">HRA (₹)</label>
                  <input
                    type="number"
                    value={editingStaff.salaryHra}
                    onChange={e => setEditingStaff({ ...editingStaff, salaryHra: Number(e.target.value) })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Allowances (₹)</label>
                  <input
                    type="number"
                    value={editingStaff.salaryAllowances}
                    onChange={e => setEditingStaff({ ...editingStaff, salaryAllowances: Number(e.target.value) })}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Employment Status</label>
                <select
                  value={editingStaff.status}
                  onChange={e => setEditingStaff({ ...editingStaff, status: e.target.value as any })}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2"
                >
                  <option value="Active">Active Duty</option>
                  <option value="On Leave">On Leave / Sabbatical</option>
                  <option value="Resigned">Resigned / Relieved</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
                >
                  Save Modifications
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Apply Leave Request */}
      {isLeaveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl relative text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Apply Advanced Faculty Leave</h3>
                  <div className="text-[11px] text-slate-500">Submit leave request for administrative approval</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsLeaveModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleApplyLeave} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Staff Member</label>
                <select
                  value={leaveStaffId}
                  onChange={e => setLeaveStaffId(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-medium"
                >
                  {store.staff.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.empId} • {s.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Leave Category</label>
                <select
                  value={leaveType}
                  onChange={e => setLeaveType(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-medium"
                >
                  <option value="Casual Leave">Casual Leave (CL)</option>
                  <option value="Sick Leave">Sick / Medical Leave (ML)</option>
                  <option value="Earned Leave">Earned Leave (EL)</option>
                  <option value="Duty Leave">Duty Leave (OOD / Academic Event)</option>
                  <option value="Maternity Leave">Maternity / Paternity Leave</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">From Date</label>
                  <input
                    type="date"
                    value={leaveFrom}
                    onChange={e => {
                      setLeaveFrom(e.target.value);
                      if (e.target.value > leaveTo) setLeaveTo(e.target.value);
                    }}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-medium"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">To Date</label>
                  <input
                    type="date"
                    min={leaveFrom}
                    value={leaveTo}
                    onChange={e => setLeaveTo(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1 text-slate-700 dark:text-slate-300">Reason / Justification</label>
                <textarea
                  rows={3}
                  value={leaveReason}
                  onChange={e => setLeaveReason(e.target.value)}
                  placeholder="State detailed reason for leave..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl p-2.5 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsLeaveModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                >
                  Submit Application
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: Printable Payslip Modal */}
      {selectedStaffForSlip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-7 shadow-2xl print:m-0 print:p-0">
            <div className="text-center border-b-2 border-slate-900 pb-4 mb-4">
              <h2 className="text-xl font-black font-['Outfit']">{store.profile.name}</h2>
              <p className="text-xs text-slate-600 font-medium">
                {store.profile.address}, {store.profile.city} • Affiliation: {store.profile.affiliationNo}
              </p>
              <div className="inline-block px-3 py-0.5 bg-slate-100 border border-slate-300 rounded font-bold text-xs uppercase tracking-wider mt-2">
                Monthly Salary Disbursement Advice & Payslip
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs mb-4 text-slate-800 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Employee Name</span>
                <span className="font-bold text-sm text-slate-900">{selectedStaffForSlip.name}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Emp ID & Role</span>
                <span className="font-mono font-bold text-slate-900">
                  {selectedStaffForSlip.empId} • {selectedStaffForSlip.role}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Department & Bank</span>
                <span className="font-semibold">{selectedStaffForSlip.department}</span>
                <div className="text-[10px] text-slate-500 font-mono">
                  A/C: {selectedStaffForSlip.accountNumber || '109201994821'} ({selectedStaffForSlip.bankName || 'Canara Bank'})
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Pay Month</span>
                <span className="font-semibold text-slate-900">September 2026</span>
                <div className="text-[10px] text-slate-500 font-mono">
                  IFSC: {selectedStaffForSlip.ifscCode || 'CNRB0002811'}
                </div>
              </div>
            </div>

            {/* Salary Breakdown Table */}
            <div className="grid grid-cols-2 gap-4 text-xs mb-5">
              <div className="border border-slate-300 rounded-xl overflow-hidden">
                <div className="bg-slate-100 p-2 font-bold uppercase text-[10px] text-slate-700">
                  Earnings
                </div>
                <div className="p-3 space-y-2">
                  <div className="flex justify-between">
                    <span>Basic Pay</span>
                    <span className="font-mono font-bold">
                      ₹{selectedStaffForSlip.salaryBasic.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>House Rent Allowance (HRA)</span>
                    <span className="font-mono font-bold">
                      ₹{selectedStaffForSlip.salaryHra.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Special Academic Allowances</span>
                    <span className="font-mono font-bold">
                      ₹{selectedStaffForSlip.salaryAllowances.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="border border-slate-300 rounded-xl overflow-hidden">
                <div className="bg-slate-100 p-2 font-bold uppercase text-[10px] text-slate-700">
                  Deductions & Statutory
                </div>
                <div className="p-3 space-y-2">
                  <div className="flex justify-between">
                    <span>Provident Fund (EPF 12%)</span>
                    <span className="font-mono font-bold text-rose-700">
                      ₹{Math.round(selectedStaffForSlip.salaryBasic * 0.12).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Professional Tax (PT)</span>
                    <span className="font-mono font-bold text-rose-700">₹200</span>
                  </div>
                  <div className="flex justify-between">
                    <span>TDS / Income Tax</span>
                    <span className="font-mono font-bold text-rose-700">₹1,500</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Net Pay Bar */}
            <div className="bg-slate-950 text-white p-3.5 rounded-xl flex items-center justify-between font-bold mb-6">
              <span>Net Salary Disbursed (Direct Bank Transfer):</span>
              <span className="font-mono text-lg text-emerald-400">
                ₹
                {(
                  selectedStaffForSlip.salaryBasic +
                  selectedStaffForSlip.salaryHra +
                  selectedStaffForSlip.salaryAllowances -
                  Math.round(selectedStaffForSlip.salaryBasic * 0.12) -
                  1700
                ).toLocaleString()}
              </span>
            </div>

            <div className="flex items-end justify-between pt-4 border-t border-slate-200 text-xs text-slate-600">
              <span className="text-[10px]">
                Direct Bank Credit • {selectedStaffForSlip.bankName || 'Canara Bank'} A/C {selectedStaffForSlip.accountNumber || '109201994821'}
              </span>
              <div className="text-center">
                <div className="w-28 border-b border-slate-500 mb-1" />
                <span className="font-bold text-[10px] text-slate-900">Bursar / Accounts Seal</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-6 mt-4 border-t border-slate-200 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print Payslip
              </button>
              <button
                type="button"
                onClick={() => setSelectedStaffForSlip(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Staff Profile & Complete Employment Lifecycle History Modal */}
      {viewingStaffDossier && (
        <StaffProfileModal
          staff={viewingStaffDossier}
          isOpen={!!viewingStaffDossier}
          onClose={() => setViewingStaffDossier(null)}
          store={store}
          currentRole={currentRole}
          onUpdateStore={onUpdateStore}
        />
      )}

      {/* Render Guided Bulk CSV/Excel Wizard */}
      {isBulkWizardOpen && onUpdateStore && (
        <BulkDataImportExportWizard
          isOpen={isBulkWizardOpen}
          onClose={() => setIsBulkWizardOpen(false)}
          store={store}
          onUpdateStore={onUpdateStore}
          initialEntity="staff"
          initialFlow="import"
        />
      )}

      {/* Render Biometric USB Fingerprint Attendance Modal */}
      {isBiometricModalOpen && onUpdateStore && (
        <BiometricAttendanceModal
          isOpen={isBiometricModalOpen}
          onClose={() => setIsBiometricModalOpen(false)}
          store={store}
          onUpdateStore={onUpdateStore}
          initialMode="STAFF"
        />
      )}

      {/* Schema Data Import & Export Modal */}
      {isImportModalOpen && onUpdateStore && (
        <DataImportExportModal
          isOpen={isImportModalOpen}
          onClose={() => setIsImportModalOpen(false)}
          store={store}
          onUpdateStore={onUpdateStore}
          initialModule="staff"
          initialTab="import"
        />
      )}

      {/* Faculty QR Attendance & Check-In Scanner Kiosk */}
      {isQrScannerOpen && (
        <StaffQrAttendanceScannerModal
          isOpen={isQrScannerOpen}
          onClose={() => setIsQrScannerOpen(false)}
          store={store}
          onUpdateStore={onUpdateStore}
          attendanceDate={attendanceDate}
          teacherAttendanceMap={teacherAttendanceMap}
          onAttendanceMapUpdate={handleTeacherAttendanceMapUpdate}
        />
      )}
    </div>
  );
};
