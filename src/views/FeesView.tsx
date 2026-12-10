import React, { useState, useMemo, useEffect } from 'react';
import {
  CreditCard,
  Plus,
  Printer,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  X,
  FileText,
  Building,
  Receipt,
  Filter,
  Check,
  ToggleLeft,
  ToggleRight,
  Eye,
  EyeOff,
  Layers,
  ChevronDown,
  ChevronUp,
  Bus,
  BookOpen,
  Shirt,
  Sparkles,
  Compass,
  DollarSign,
  ArrowUpDown,
  Download,
  Calendar,
  User,
  CheckSquare,
  Square,
  RefreshCw,
  BarChart3,
  PieChart,
  FileSpreadsheet,
  HelpCircle,
  TrendingUp,
  LineChart as LineChartIcon,
  Lock,
  Upload,
  MessageSquare,
  Send,
  Bell,
  Edit3
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { FeePayment, FeePaymentItem, SchoolStoreData, Student, FeeHead } from '../types';
import { ReceiptGenerator } from '../components/ReceiptGenerator';
import { D3FeePaymentTrendsChart } from '../components/D3FeePaymentTrendsChart';
import { ModuleIcon } from '../components/common/ModuleIcon';
import { DataTableView, DataTableColumn } from '../components/DataTableView';
import { exportToCsv } from '../services/schoolStore';
import { FeesCsvImportModal } from '../components/FeesCsvImportModal';
import { PlanGate } from '../components/PlanGate';
import { getActiveEvaluatedPlan, PLAN_RANKS, CanonicalPlan } from '../services/licenseService';
import { WhatsAppDispatchModal } from '../components/WhatsAppDispatchModal';
import { WhatsAppRecipient } from '../services/whatsappService';
import { PrintReportButton } from '../components/PrintReportButton';
import { PrintableFeeSummaryReport } from '../components/reports/PrintableFeeSummaryReport';
import { AutomatedFeeReminderModal } from '../components/AutomatedFeeReminderModal';
import { apiClient } from '../services/apiClient';
import { computeStudentFeeSnapshot } from '../utils/feeCalculator';

interface FeesViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  initialTab?: FeeViewTab;
  currentRole?: string;
}

export type FeeViewTab = 'matrix' | 'trends' | 'reports' | 'transactions' | 'statement';

// Supported Fee Head categories for toggling
export interface FeeColumnConfig {
  key: string;
  label: string;
  shortLabel: string;
  defaultAmount: number;
  iconName: 'id' | 'bus' | 'book' | 'uniform' | 'expense' | 'event' | 'tour' | 'tuition';
  category: string;
  description: string;
  defaultVisible: boolean;
}

export const FEE_COLUMNS: FeeColumnConfig[] = [
  { key: 'tuition', label: 'Tuition Fee', shortLabel: 'Tuition', defaultAmount: 0, iconName: 'tuition', category: 'Tuition Fee', description: 'Academic instruction & term faculty syllabus fees', defaultVisible: true },
  { key: 'idCard', label: 'ID Card Fee', shortLabel: 'ID Card', defaultAmount: 0, iconName: 'id', category: 'ID Card Fee', description: 'Smart RFID encoded pass, PVC holder & branded lanyard', defaultVisible: true },
  { key: 'busFee', label: 'Bus Fee', shortLabel: 'Bus Fee', defaultAmount: 0, iconName: 'bus', category: 'Bus Transport Fee', description: 'GPS-monitored campus bus fleet route transportation', defaultVisible: true },
  { key: 'books', label: 'Books Fee', shortLabel: 'Books', defaultAmount: 0, iconName: 'book', category: 'Books & Material Fee', description: 'Prescribed curriculum textbooks, notebooks & worksheets', defaultVisible: true },
  { key: 'uniform', label: 'Uniform Fee', shortLabel: 'Uniform Fee', defaultAmount: 0, iconName: 'uniform', category: 'Uniform & Kit Fee', description: 'Standard school uniform sets, house t-shirt & sports kit', defaultVisible: true },
  { key: 'expenses', label: 'Expenses / Lab', shortLabel: 'Expenses', defaultAmount: 0, iconName: 'expense', category: 'Expenses & Lab Fee', description: 'STEM science lab consumables, workshop & practical gear', defaultVisible: true },
  { key: 'events', label: 'Events Fee', shortLabel: 'Events', defaultAmount: 0, iconName: 'event', category: 'Events & Activities Fee', description: 'Annual day celebrations, sports gala, stage drama & awards', defaultVisible: true },
  { key: 'tour', label: 'Tour Fee', shortLabel: 'Tour', defaultAmount: 0, iconName: 'tour', category: 'Tour & Excursion Fee', description: 'Annual educational field trips & outstation botanical excursion', defaultVisible: true },
];

export const FeesView: React.FC<FeesViewProps> = ({ store, onUpdateStore, initialTab = 'matrix', currentRole }) => {
  const [activeTab, setActiveTab] = useState<FeeViewTab>(initialTab);
  const [evaluatedPlan, setEvaluatedPlan] = useState<CanonicalPlan>(() => getActiveEvaluatedPlan());

  // Listen to plan preview changes in Super Admin test mode
  useEffect(() => {
    const handlePlanChange = () => {
      setEvaluatedPlan(getActiveEvaluatedPlan());
    };
    window.addEventListener('teqverse-preview-plan-changed', handlePlanChange);
    return () => window.removeEventListener('teqverse-preview-plan-changed', handlePlanChange);
  }, []);

  // Sync initialTab when prop changes
  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const canPro = (PLAN_RANKS[evaluatedPlan] || 4) >= (PLAN_RANKS['PRO'] || 2);
  const canPremium = (PLAN_RANKS[evaluatedPlan] || 4) >= (PLAN_RANKS['PREMIUM'] || 3);
  const [searchTerm, setSearchTerm] = useState('');
  const [gradeFilter, setGradeFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [residencyFilter, setResidencyFilter] = useState('All');

  // Advanced Filter States
  const [academicSessionFilter, setAcademicSessionFilter] = useState('All');
  const [feeCategoryFilter, setFeeCategoryFilter] = useState('All');
  const [feeHeadFilter, setFeeHeadFilter] = useState('All');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('All');
  const [paymentModeFilter, setPaymentModeFilter] = useState('All');
  const [studentCategoryFilter, setStudentCategoryFilter] = useState('All');
  const [transportRouteFilter, setTransportRouteFilter] = useState('All');
  const [transportVehicleFilter, setTransportVehicleFilter] = useState('All');

  // WhatsApp Messaging Modal State
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [isAutomatedReminderOpen, setIsAutomatedReminderOpen] = useState(false);
  const [showDuesOnly, setShowDuesOnly] = useState(true);
  const [whatsAppModalRecipients, setWhatsAppModalRecipients] = useState<WhatsAppRecipient[]>([]);
  const [whatsAppModalTemplate, setWhatsAppModalTemplate] = useState<'fee_reminder' | 'fee_receipt'>('fee_reminder');

  // Date Range Filtering (Day, Week, Month, Year, Custom)
  const [dateFilterPreset, setDateFilterPreset] = useState<'all' | 'today' | 'week' | 'month' | 'year' | 'custom'>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Bulk Selection States
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<string[]>([]);

  // Report specific category filter
  const [reportCategoryFilter, setReportCategoryFilter] = useState<string>('All');

  // Column Visibility Toggles for Fee Matrix (per-category toggles)
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>({
    tuition: true,
    idCard: true,
    busFee: true,
    books: true,
    uniform: true,
    expenses: true,
    events: true,
    tour: true,
  });

  // Modals
  const [isCollectModalOpen, setIsCollectModalOpen] = useState(false);
  const [isAddFeeStructureModalOpen, setIsAddFeeStructureModalOpen] = useState(false);
  const [isSavingFeeStructure, setIsSavingFeeStructure] = useState(false);
  const [feeStructureError, setFeeStructureError] = useState<string | null>(null);
  const [feeStructForm, setFeeStructForm] = useState({
    name: '',
    category: 'Tuition Fee',
    academicYear: store.profile?.academicYear || '2026-2027',
    classGrade: 'All',
    section: 'All',
    amount: '',
    frequency: 'ANNUAL',
    dueDate: '',
    lateFeeAmount: '0',
    lateFeeGraceDays: '0',
    concessionRules: '',
    description: ''
  });
  const [isCsvImportModalOpen, setIsCsvImportModalOpen] = useState(false);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [exportBanner, setExportBanner] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<FeePayment | null>(null);

  // Per-Student Editable Fee Assignment Modal State
  const [isEditFeeModalOpen, setIsEditFeeModalOpen] = useState(false);
  const [editFeeStudent, setEditFeeStudent] = useState<Student | null>(null);
  const [editFeeBreakdown, setEditFeeBreakdown] = useState<Record<string, number>>({});
  const [editFeeCustomTotal, setEditFeeCustomTotal] = useState<string>('');
  const [editFeeUseCustomTotal, setEditFeeUseCustomTotal] = useState(false);
  const [editFeeConcession, setEditFeeConcession] = useState<string>('0');
  const [editFeeNotes, setEditFeeNotes] = useState<string>('');
  const [isSavingEditFee, setIsSavingEditFee] = useState(false);
  const [editFeeError, setEditFeeError] = useState<string | null>(null);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);

  const resolvedRole = useMemo(() => {
    if (currentRole) return String(currentRole).trim().toLowerCase();
    try {
      const token = apiClient.getToken();
      if (token && token.split('.').length >= 2) {
        const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        if (payload?.role) return String(payload.role).trim().toLowerCase();
      }
    } catch {}
    return '';
  }, [currentRole]);
  const canManageFeeStructures = ['super admin', 'platform owner', 'school admin', 'principal'].includes(resolvedRole);
  const canEditStudentFees = ['super admin', 'platform owner', 'school admin', 'principal', 'vice principal', 'accountant'].includes(resolvedRole);

  const handleSaveFeeStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeeStructureError(null);
    const amountNum = Number(feeStructForm.amount);
    if (!feeStructForm.name.trim() || !Number.isFinite(amountNum) || amountNum < 0) {
      setFeeStructureError('Please enter a valid fee title and non-negative amount.');
      return;
    }
    setIsSavingFeeStructure(true);
    try {
      const res = await apiClient.post<{ success: boolean; structure: any }>('/api/v1/fee-ledger/structures', {
        name: feeStructForm.name.trim(),
        category: feeStructForm.category,
        academicYear: feeStructForm.academicYear,
        classGrade: feeStructForm.classGrade,
        section: feeStructForm.section,
        amount: amountNum,
        frequency: feeStructForm.frequency,
        dueDate: feeStructForm.dueDate || undefined,
        lateFeeAmount: Number(feeStructForm.lateFeeAmount || 0),
        lateFeeGraceDays: Number(feeStructForm.lateFeeGraceDays || 0),
        concessionRules: feeStructForm.concessionRules.trim() || undefined,
        description: feeStructForm.description.trim() || undefined
      });
      if (res.status < 200 || res.status >= 300 || !res.data?.structure) {
        throw new Error(res.error || 'Could not save fee structure on server.');
      }
      const saved = res.data.structure;
      const newHead: FeeHead = {
        id: saved.id || `fh-${Date.now()}`,
        title: saved.name || feeStructForm.name.trim(),
        category: saved.category || feeStructForm.category,
        amount: Number(saved.amount ?? amountNum),
        frequency: (saved.frequency || feeStructForm.frequency) as any,
        classGrade: feeStructForm.classGrade,
        dueDate: feeStructForm.dueDate || undefined,
        description: feeStructForm.description.trim() || undefined
      } as any;
      onUpdateStore(prev => ({
        ...prev,
        feeHeads: [newHead, ...(prev.feeHeads || []).filter(h => h.id !== newHead.id)]
      }));
      setIsAddFeeStructureModalOpen(false);
      setFeeStructForm({
        name: '',
        category: 'Tuition Fee',
        academicYear: store.profile?.academicYear || '2026-2027',
        classGrade: 'All',
        section: 'All',
        amount: '',
        frequency: 'ANNUAL',
        dueDate: '',
        lateFeeAmount: '0',
        lateFeeGraceDays: '0',
        concessionRules: '',
        description: ''
      });
      setExportBanner({ msg: `Fee structure "${newHead.title}" saved to database.`, type: 'success' });
      setTimeout(() => setExportBanner(null), 4000);
    } catch (err: any) {
      setFeeStructureError(err?.message || 'Failed to save fee structure.');
    } finally {
      setIsSavingFeeStructure(false);
    }
  };

  // Student-specific Fee Overrides / Opt-in state (persisted locally or in session)
  const [studentFeeOptIns, setStudentFeeOptIns] = useState<Record<string, Record<string, boolean>>>({});

  // Dynamic sections based on selected grade
  const currentClassObj = store.classes.find(c => c.name === gradeFilter);
  const availableSections = useMemo(() => {
    if (currentClassObj) return currentClassObj.sections;
    return Array.from(new Set(store.students.map(s => s.section))).filter(Boolean).sort();
  }, [currentClassObj, store.students]);

  // Available Class Grades
  const availableGrades = useMemo(() => {
    if (store.classes && store.classes.length > 0) {
      return store.classes.map(c => c.name);
    }
    return Array.from(new Set(store.students.map(s => s.classGrade))).filter(Boolean).sort();
  }, [store.classes, store.students]);

  // Dynamic Academic Sessions
  const availableAcademicSessions = useMemo(() => {
    const list = store.students.map(s => s.academicYear).filter(Boolean);
    const defaults = ['2026-2027', '2025-2026', '2024-2025'];
    return Array.from(new Set([...list, ...defaults])).sort().reverse();
  }, [store.students]);

  // Dynamic Transport Routes & Vehicles
  const availableTransportRoutes = useMemo(() => {
    const fromVehicles = store.vehicles.map(v => v.routeName).filter(Boolean);
    const fromStudents = store.students.map(s => s.busRoute || s.busRouteNo).filter(Boolean);
    return Array.from(new Set([...fromVehicles, ...fromStudents])).sort();
  }, [store.vehicles, store.students]);

  const availableTransportVehicles = useMemo(() => {
    const fromVehicles = store.vehicles.map(v => v.busNumber).filter(Boolean);
    const fromStudents = store.students.map(s => s.busNumber).filter(Boolean);
    return Array.from(new Set([...fromVehicles, ...fromStudents])).sort();
  }, [store.vehicles, store.students]);

  // Resolve real per-student fee head amount from saved breakdown or configured fee structures
  const getStudentHeadAmount = (student: Student, colKey: string): number => {
    const bd = student.feeBreakdown || (student as any).fee_breakdown;
    if (bd && typeof bd === 'object' && bd[colKey] !== undefined && bd[colKey] !== null) {
      const val = Number(bd[colKey]);
      return Number.isFinite(val) && val >= 0 ? val : 0;
    }
    if (studentFeeOptIns[student.id]?.[colKey] === true) {
      const col = FEE_COLUMNS.find(c => c.key === colKey);
      const head = col
        ? store.feeHeads.find(
            h => h.category === col.category || Boolean((h.title || h.name) && String(h.title || h.name).toLowerCase().includes(col.key.toLowerCase()))
          )
        : null;
      return head ? Number(head.amount ?? head.defaultAmount ?? 0) : 0;
    }
    return 0;
  };

  // Helper to determine fee status per student and fee head
  const getStudentFeeStatus = (student: Student, colKey: string) => {
    const bd = student.feeBreakdown || (student as any).fee_breakdown;
    if (bd && typeof bd === 'object' && Object.prototype.hasOwnProperty.call(bd, colKey)) {
      return Number(bd[colKey] || 0) > 0;
    }
    if (studentFeeOptIns[student.id]?.[colKey] !== undefined) {
      return studentFeeOptIns[student.id][colKey] === true;
    }
    return false;
  };

  const toggleStudentFeeHead = (studentId: string, colKey: string) => {
    const student = store.students.find(s => s.id === studentId);
    if (!student) return;

    const currentVal = getStudentFeeStatus(student, colKey);
    setStudentFeeOptIns(prev => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [colKey]: !currentVal
      }
    }));
  };

  // Compute authoritative student financial summary (Total Assigned, Concession, Net Fee, Paid, Remaining Balance)
  const getStudentFinancials = (student: Student) => {
    const snap = computeStudentFeeSnapshot(
      student,
      store.payments || [],
      store.feeHeads || [],
      studentFeeOptIns[student.id]
    );
    const isOverdue = snap.remainingBalance > 0 && (snap.remainingBalance > 5000 || student.status === 'Active');
    return {
      totalAssigned: snap.totalAssigned,
      concession: snap.concession,
      totalApplicable: snap.netFee,
      totalPaid: snap.totalPaid,
      balanceDue: snap.remainingBalance,
      status: snap.status === 'Not Assigned' ? 'Pending' : snap.status,
      isOverdue,
      paymentsCount: snap.paymentsCount
    };
  };

  // Comprehensive Student Balance Map for Reports
  const studentBalances = useMemo(() => {
    const map: Record<string, { totalExpected: number; totalPaid: number; balance: number; status: string; lastPaymentDate?: string }> = {};
    store.students.forEach(s => {
      const fin = getStudentFinancials(s);
      const studentPayments = store.payments.filter(p => p.studentId === s.id || p.admissionNo === s.admissionNo);
      const lastPayment = studentPayments[studentPayments.length - 1];
      map[s.id] = {
        totalExpected: fin.totalApplicable,
        totalPaid: fin.totalPaid,
        balance: fin.balanceDue,
        status: fin.status,
        lastPaymentDate: lastPayment ? lastPayment.date : undefined
      };
    });
    return map;
  }, [store.students, store.payments, store.feeHeads, studentFeeOptIns]);

  // Filtered Students with Comprehensive Filter Matrix
  const filteredStudents = useMemo(() => {
    return store.students.filter(s => {
      const q = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !q ||
        s.firstName.toLowerCase().includes(q) ||
        s.lastName.toLowerCase().includes(q) ||
        (s.admissionNo && s.admissionNo.toLowerCase().includes(q)) ||
        (s.studentId && s.studentId.toLowerCase().includes(q)) ||
        (s.rollNo && s.rollNo.toLowerCase().includes(q));

      // Academic Session filter
      const matchesSession = academicSessionFilter === 'All' || s.academicYear === academicSessionFilter || (!s.academicYear && academicSessionFilter === store.profile.academicYear);

      // Class and Section filters
      const matchesGrade = gradeFilter === 'All' || s.classGrade === gradeFilter;
      const matchesSection = sectionFilter === 'All' || s.section === sectionFilter;
      const matchesStatus = statusFilter === 'All' || s.status === statusFilter;

      // Student Category / Commute filter
      const isHostel = s.commuteType === 'Hosteler';
      const isBus = s.commuteType === 'Day Scholar (Bus)' || Boolean(s.transportOpted) || Boolean(s.busRoute) || Boolean(s.busNumber);
      const isOwnTransport = s.commuteType === 'Day Scholar (Own Transport)';
      const matchesStudentCategory =
        studentCategoryFilter === 'All' ||
        (studentCategoryFilter === 'Hosteler' && isHostel) ||
        (studentCategoryFilter === 'Day Scholar' && !isHostel) ||
        (studentCategoryFilter === 'Transport' && isBus) ||
        (studentCategoryFilter === 'Day Scholar (Bus)' && isBus) ||
        (studentCategoryFilter === 'Day Scholar (Own Transport)' && isOwnTransport) ||
        (studentCategoryFilter === s.commuteType);

      // Legacy residency filter fallback
      const matchesResidency =
        residencyFilter === 'All' ||
        (residencyFilter === 'Hosteler' && isHostel) ||
        (residencyFilter === 'Day Scholar' && !isHostel);

      // Transport Route & Vehicle filters
      const matchesRoute = transportRouteFilter === 'All' || s.busRoute === transportRouteFilter || s.busRouteNo === transportRouteFilter;
      const matchesVehicle = transportVehicleFilter === 'All' || s.busNumber === transportVehicleFilter;

      // Fee Category filter
      let matchesFeeCategory = true;
      if (feeCategoryFilter !== 'All') {
        matchesFeeCategory = getStudentFeeStatus(s, feeCategoryFilter);
      }

      // Payment Status filter (Paid, Partially Paid, Pending, Overdue)
      let matchesPaymentStatus = true;
      if (paymentStatusFilter !== 'All') {
        const fin = getStudentFinancials(s);
        if (paymentStatusFilter === 'Paid') {
          matchesPaymentStatus = fin.status === 'Paid';
        } else if (paymentStatusFilter === 'Partial' || paymentStatusFilter === 'Partially Paid') {
          matchesPaymentStatus = fin.status === 'Partial';
        } else if (paymentStatusFilter === 'Pending') {
          matchesPaymentStatus = fin.status === 'Pending';
        } else if (paymentStatusFilter === 'Overdue') {
          matchesPaymentStatus = fin.status === 'Overdue' || fin.isOverdue;
        }
      }

      // Filter for scholars with dues only if toggle is active
      if (showDuesOnly) {
        const fin = getStudentFinancials(s);
        if (fin.balanceDue <= 0) return false;
      }

      return matchesSearch && matchesSession && matchesGrade && matchesSection && matchesStatus && matchesStudentCategory && matchesResidency && matchesRoute && matchesVehicle && matchesFeeCategory && matchesPaymentStatus;
    });
  }, [
    store.students,
    searchTerm,
    academicSessionFilter,
    gradeFilter,
    sectionFilter,
    statusFilter,
    studentCategoryFilter,
    residencyFilter,
    transportRouteFilter,
    transportVehicleFilter,
    feeCategoryFilter,
    paymentStatusFilter,
    studentFeeOptIns,
    store.payments,
    store.feeHeads,
    store.profile.academicYear
  ]);

  // Fee Matrix Sorting
  type FeeSortField = 'name' | 'grade' | 'due' | 'payable' | 'paid';
  const [feeSortField, setFeeSortField] = useState<FeeSortField>('name');
  const [feeSortOrder, setFeeSortOrder] = useState<'asc' | 'desc'>('asc');
  const [isColumnDropdownOpen, setIsColumnDropdownOpen] = useState(false);

  const handleFeeSort = (field: FeeSortField) => {
    if (feeSortField === field) {
      setFeeSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setFeeSortField(field);
      setFeeSortOrder('asc');
    }
  };

  const sortedFeeStudents = useMemo(() => {
    return [...filteredStudents].sort((a, b) => {
      let valA: any = '';
      let valB: any = '';
      if (feeSortField === 'name') {
        valA = `${a.firstName} ${a.lastName}`.toLowerCase();
        valB = `${b.firstName} ${b.lastName}`.toLowerCase();
      } else if (feeSortField === 'grade') {
        valA = `${a.classGrade} ${a.section}`.toLowerCase();
        valB = `${b.classGrade} ${b.section}`.toLowerCase();
      } else if (feeSortField === 'due') {
        valA = getStudentFinancials(a).balanceDue;
        valB = getStudentFinancials(b).balanceDue;
      } else if (feeSortField === 'payable') {
        valA = getStudentFinancials(a).totalApplicable;
        valB = getStudentFinancials(b).totalApplicable;
      } else if (feeSortField === 'paid') {
        valA = getStudentFinancials(a).totalPaid;
        valB = getStudentFinancials(b).totalPaid;
      }

      if (valA < valB) return feeSortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return feeSortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredStudents, feeSortField, feeSortOrder]);

  // Filtered Payment Transactions with Comprehensive Multi-Criteria Filtering
  const filteredPayments = useMemo(() => {
    return store.payments.filter(p => {
      const q = (searchTerm || '').toLowerCase().trim();
      const matchesSearch =
        !q ||
        (p.studentName || '').toLowerCase().includes(q) ||
        (p.receiptNo || '').toLowerCase().includes(q) ||
        (p.admissionNo || '').toLowerCase().includes(q) ||
        Boolean(p.transactionRef && p.transactionRef.toLowerCase().includes(q)) ||
        Boolean(p.feeHead && p.feeHead.toLowerCase().includes(q));

      const matchesGrade = gradeFilter === 'All' || p.classGrade === gradeFilter;
      const matchesSection = sectionFilter === 'All' || p.section === sectionFilter;

      // Payment Method filter
      const matchesPaymentMode = paymentModeFilter === 'All' || p.paymentMode === paymentModeFilter;

      // Fee Category filter
      const matchesCategory =
        feeCategoryFilter === 'All' ||
        p.category === feeCategoryFilter ||
        (p.feeHead && p.feeHead.toLowerCase().includes(feeCategoryFilter.toLowerCase())) ||
        (p.items && p.items.some(it => it.category === feeCategoryFilter));

      // Payment Status filter on transactions
      let matchesStatus = true;
      if (paymentStatusFilter !== 'All') {
        if (paymentStatusFilter === 'Paid') matchesStatus = p.status === 'Paid';
        else if (paymentStatusFilter === 'Partial' || paymentStatusFilter === 'Partially Paid') matchesStatus = p.status === 'Partial';
        else if (paymentStatusFilter === 'Pending') matchesStatus = p.status === 'Pending';
      }

      // Date Range Matching
      let matchesDate = true;
      const today = new Date().toISOString().split('T')[0];
      if (dateFilterPreset === 'today') {
        matchesDate = p.date === today;
      } else if (dateFilterPreset === 'week') {
        const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        matchesDate = p.date >= weekAgo;
      } else if (dateFilterPreset === 'month') {
        const curMonth = today.slice(0, 7);
        matchesDate = p.date.startsWith(curMonth);
      } else if (dateFilterPreset === 'year') {
        const curYear = today.slice(0, 4);
        matchesDate = p.date.startsWith(curYear);
      } else if (dateFilterPreset === 'custom') {
        if (customStartDate && p.date < customStartDate) matchesDate = false;
        if (customEndDate && p.date > customEndDate) matchesDate = false;
      }

      return matchesSearch && matchesGrade && matchesSection && matchesPaymentMode && matchesCategory && matchesStatus && matchesDate;
    });
  }, [
    store.payments,
    searchTerm,
    gradeFilter,
    sectionFilter,
    paymentModeFilter,
    feeCategoryFilter,
    paymentStatusFilter,
    dateFilterPreset,
    customStartDate,
    customEndDate
  ]);

  const paymentColumns: DataTableColumn<FeePayment>[] = React.useMemo(() => [
    {
      key: 'receiptNo',
      header: 'Receipt No',
      sortable: true,
      sortValue: p => p.receiptNo,
      render: p => (
        <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{p.receiptNo}</span>
      )
    },
    {
      key: 'studentName',
      header: 'Student Name',
      sortable: true,
      sortValue: p => p.studentName,
      render: p => (
        <div>
          <div className="font-bold text-slate-900 dark:text-white">{p.studentName}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {p.admissionNo} • {p.classGrade} - {p.section}
          </div>
        </div>
      )
    },
    {
      key: 'feeHead',
      header: 'Fee Particulars',
      sortable: true,
      sortValue: p => p.feeHead,
      render: p => (
        <div className="truncate max-w-[200px] text-slate-700 dark:text-slate-300 font-medium" title={p.feeHead}>
          {p.feeHead}
        </div>
      )
    },
    {
      key: 'date',
      header: 'Date',
      sortable: true,
      sortValue: p => p.date,
      render: p => <span className="text-slate-500 dark:text-slate-400">{p.date}</span>
    },
    {
      key: 'paidAmount',
      header: 'Paid Amount',
      sortable: true,
      sortValue: p => p.paidAmount,
      render: p => (
        <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
          ₹{p.paidAmount.toLocaleString()}
        </span>
      )
    },
    {
      key: 'dueAmount',
      header: 'Balance Due',
      sortable: true,
      sortValue: p => p.dueAmount,
      render: p => (
        <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
          ₹{p.dueAmount.toLocaleString()}
        </span>
      )
    },
    {
      key: 'paymentMode',
      header: 'Payment Mode',
      sortable: true,
      sortValue: p => p.paymentMode,
      render: p => <span className="text-slate-700 dark:text-slate-300">{p.paymentMode}</span>
    },
    {
      key: 'actions',
      header: 'Tax Invoice',
      align: 'right',
      render: p => (
        <button
          onClick={() => setSelectedReceipt(p)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/70 dark:hover:bg-sky-900 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[11px] font-bold cursor-pointer transition-colors"
        >
          <Receipt className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          Generate Receipt & PDF
        </button>
      )
    }
  ], []);

  // Bulk Export Handlers using Generic exportToCsv
  const handleExportFeeMatrixCsv = (mode: 'selected' | 'filtered' | 'all' = 'filtered') => {
    let list = filteredStudents;
    if (mode === 'selected') {
      list = filteredStudents.filter(s => selectedStudentIds.includes(s.id));
      if (list.length === 0) {
        alert('Please select at least one scholar row using the checkboxes.');
        return;
      }
    } else if (mode === 'all') {
      list = store.students;
    }

    if (list.length === 0) {
      setExportBanner({ msg: 'No student records found to export.', type: 'error' });
      return;
    }

    const rows = list.map(s => {
      const fin = getStudentFinancials(s);
      return {
        'Admission No': s.admissionNo,
        'Student Name': `${s.firstName} ${s.lastName}`,
        'Class': s.classGrade,
        'Section': s.section || 'A',
        'Roll No': s.rollNo || '',
        'Parent Phone': s.parentPhone || '',
        'Tuition Fee (₹)': getStudentHeadAmount(s, 'tuition'),
        'ID Card Fee (₹)': getStudentHeadAmount(s, 'idCard'),
        'Bus Fee (₹)': getStudentHeadAmount(s, 'busFee'),
        'Books Fee (₹)': getStudentHeadAmount(s, 'books'),
        'Uniform Fee (₹)': getStudentHeadAmount(s, 'uniform'),
        'Expenses / Lab (₹)': getStudentHeadAmount(s, 'expenses'),
        'Events Fee (₹)': getStudentHeadAmount(s, 'events'),
        'Tour Fee (₹)': getStudentHeadAmount(s, 'tour'),
        'Assigned Total (₹)': fin.totalAssigned,
        'Concession (₹)': fin.concession,
        'Net Fee (₹)': fin.totalApplicable,
        'Total Paid (₹)': fin.totalPaid,
        'Balance Due (₹)': fin.balanceDue,
        'Payment Status': fin.status
      };
    });

    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `Fee_Matrix_${mode}_${dateStr}.csv`;
    exportToCsv(rows, filename);

    setIsExportDropdownOpen(false);
    setExportBanner({
      msg: `Exported ${list.length} student fee ledger records as CSV (${filename})`,
      type: 'success'
    });
    setTimeout(() => setExportBanner(null), 4000);
  };

  const handleExportPaymentsCsv = (mode: 'selected' | 'filtered' | 'all' = 'filtered') => {
    let list = filteredPayments;
    if (mode === 'selected') {
      list = filteredPayments.filter(p => selectedPaymentIds.includes(p.id));
      if (list.length === 0) {
        setExportBanner({ msg: 'Please select at least one transaction receipt row.', type: 'error' });
        return;
      }
    } else if (mode === 'all') {
      list = store.payments;
    }

    if (list.length === 0) {
      setExportBanner({ msg: 'No payment transaction receipts found to export.', type: 'error' });
      return;
    }

    const rows = list.map(p => ({
      'Receipt No': p.receiptNo,
      'Payment Date': p.date,
      'Student Name': p.studentName,
      'Admission No': p.admissionNo,
      'Class': p.classGrade,
      'Section': p.section,
      'Fee Particulars': p.feeHead,
      'Category': p.category,
      'Paid Amount (₹)': p.paidAmount,
      'Balance Due (₹)': p.dueAmount,
      'Payment Mode': p.paymentMode,
      'Transaction Ref': p.transactionRef || '',
      'Status': p.status,
      'Collected By': p.collectedBy || 'Accounts'
    }));

    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `Fee_Receipts_${mode}_${dateStr}.csv`;
    exportToCsv(rows, filename);

    setIsExportDropdownOpen(false);
    setExportBanner({
      msg: `Exported ${list.length} tax receipts as CSV (${filename})`,
      type: 'success'
    });
    setTimeout(() => setExportBanner(null), 4000);
  };

  const handleExportDefaultersCsv = () => {
    const defaulters = store.students.map(s => {
      const fin = getStudentFinancials(s);
      return { student: s, fin };
    }).filter(item => item.fin.balanceDue > 0);

    if (defaulters.length === 0) {
      alert('Great news! No students currently have outstanding fee balances.');
      return;
    }

    const rows = defaulters.map(d => ({
      'Admission No': d.student.admissionNo,
      'Student Name': `${d.student.firstName} ${d.student.lastName}`,
      'Class': d.student.classGrade,
      'Section': d.student.section || 'A',
      'Roll No': d.student.rollNo || '',
      'Parent Name': d.student.fatherName || d.student.motherName || 'Parent',
      'Parent Phone': d.student.parentPhone || '',
      'Parent Email': d.student.parentEmail || '',
      'Total Applicable (₹)': d.fin.totalApplicable,
      'Total Paid (₹)': d.fin.totalPaid,
      'Outstanding Due (₹)': d.fin.balanceDue,
      'Status': d.fin.status
    }));

    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `Fee_Defaulters_Outstanding_${dateStr}.csv`;
    exportToCsv(rows, filename);

    setIsExportDropdownOpen(false);
    setExportBanner({
      msg: `Exported ${defaulters.length} outstanding fee defaulter records (${filename})`,
      type: 'success'
    });
    setTimeout(() => setExportBanner(null), 4000);
  };

  const handleExportSelectedStudents = (format: 'excel' | 'csv' = 'excel') => {
    if (format === 'csv') {
      handleExportFeeMatrixCsv('selected');
      return;
    }
    const list = filteredStudents.filter(s => selectedStudentIds.includes(s.id));
    if (list.length === 0) {
      alert('Please select at least one scholar row using the checkboxes.');
      return;
    }

    const rows = list.map(s => {
      const fin = getStudentFinancials(s);
      return {
        'Admission No': s.admissionNo,
        'Student Name': `${s.firstName} ${s.lastName}`,
        'Class': s.classGrade,
        'Section': s.section,
        'Roll No': s.rollNo || '',
        'Parent Phone': s.parentPhone,
        'Tuition (₹35k)': getStudentFeeStatus(s, 'tuition') ? 'Yes' : 'No',
        'ID Card (₹650)': getStudentFeeStatus(s, 'idCard') ? 'Yes' : 'No',
        'Bus Fee (₹14k)': getStudentFeeStatus(s, 'busFee') ? 'Yes' : 'No',
        'Total Applicable': fin.totalApplicable,
        'Total Paid': fin.totalPaid,
        'Balance Due': fin.balanceDue,
        'Status': fin.status
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Selected Scholars');
    const dateStr = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Fee_Matrix_Selected_${dateStr}.xlsx`);
  };

  const handleExportSelectedPayments = (format: 'excel' | 'csv' = 'excel') => {
    if (format === 'csv') {
      handleExportPaymentsCsv('selected');
      return;
    }
    const list = filteredPayments.filter(p => selectedPaymentIds.includes(p.id));
    if (list.length === 0) {
      alert('Please select at least one transaction receipt row.');
      return;
    }

    const rows = list.map(p => ({
      'Receipt No': p.receiptNo,
      'Date': p.date,
      'Student Name': p.studentName,
      'Admission No': p.admissionNo,
      'Class': p.classGrade,
      'Section': p.section,
      'Particulars': p.feeHead,
      'Paid Amount (₹)': p.paidAmount,
      'Balance Due (₹)': p.dueAmount,
      'Payment Mode': p.paymentMode,
      'Txn Reference': p.transactionRef || '',
      'Status': p.status
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Selected Receipts');
    const dateStr = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Fee_Receipts_Selected_${dateStr}.xlsx`);
  };

  // Grade-wise & Section-wise aggregate metrics
  const gradeWiseSummary = useMemo(() => {
    let expected = 0;
    let collected = 0;
    let count = 0;

    filteredStudents.forEach(s => {
      const fin = getStudentFinancials(s);
      expected += fin.totalApplicable;
      collected += fin.totalPaid;
      count++;
    });

    const pending = Math.max(0, expected - collected);
    const rate = expected > 0 ? Math.round((collected / expected) * 100) : 0;

    return { expected, collected, pending, count, rate };
  }, [filteredStudents, studentFeeOptIns, store.payments, store.feeHeads]);

  // Comprehensive Category-Wise Reports Data
  const categoryReports = useMemo(() => {
    return FEE_COLUMNS.map(col => {
      const head = store.feeHeads.find(h => h.category === col.category);
      const unitAmount = head ? head.amount : col.defaultAmount;

      let enrolledCount = 0;
      let totalExpected = 0;

      filteredStudents.forEach(s => {
        if (getStudentFeeStatus(s, col.key)) {
          enrolledCount++;
          totalExpected += unitAmount;
        }
      });

      // Find payments specifically tagged with this category or itemized
      const catPayments = store.payments.filter(p => {
        if (p.category === col.category) return true;
        if (p.feeHead && p.feeHead.toLowerCase().includes(col.key.toLowerCase())) return true;
        if (p.items && p.items.some(it => it.category === col.category)) return true;
        return false;
      });

      const actualCollectedFromPayments = catPayments.reduce((acc, p) => acc + (Number(p.paidAmount) || 0), 0);
      const actualPendingFromPayments = catPayments.reduce((acc, p) => acc + (Number(p.dueAmount) || 0), 0);
      const effectiveExpected = totalExpected > 0 ? totalExpected : actualCollectedFromPayments + actualPendingFromPayments;
      const estimatedCollected = actualCollectedFromPayments;

      const totalPending = totalExpected > 0
        ? Math.max(0, totalExpected - actualCollectedFromPayments)
        : actualPendingFromPayments;
      const rate = effectiveExpected > 0 ? Math.round((estimatedCollected / effectiveExpected) * 100) : 0;

      return {
        ...col,
        unitAmount,
        enrolledCount,
        totalExpected,
        totalCollected: estimatedCollected,
        totalPending,
        rate,
        status: rate >= 90 ? 'Healthy' : rate >= 60 ? 'Moderate' : 'Follow-up Needed'
      };
    });
  }, [filteredStudents, studentFeeOptIns, store.feeHeads, store.payments, store.students.length]);

  // Filter category reports based on reportCategoryFilter
  const filteredCategoryReports = useMemo(() => {
    if (reportCategoryFilter === 'All') return categoryReports;
    return categoryReports.filter(c => c.key === reportCategoryFilter || c.category === reportCategoryFilter);
  }, [categoryReports, reportCategoryFilter]);

  // Toggle Column Visibility
  const toggleColumnVisibility = (key: string) => {
    setVisibleColumns(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleAllColumns = (state: boolean) => {
    const updated: Record<string, boolean> = {};
    FEE_COLUMNS.forEach(c => (updated[c.key] = state));
    setVisibleColumns(updated);
  };

  // Multi-Head Collect Form State
  const [selectedStudentForCollect, setSelectedStudentForCollect] = useState<Student | null>(null);
  const [selectedFeeToggles, setSelectedFeeToggles] = useState<Record<string, boolean>>({
    tuition: true,
    idCard: true,
    busFee: true,
    books: true,
    uniform: true,
    expenses: true,
    events: true,
    tour: false
  });
  const [customFeeAmounts, setCustomFeeAmounts] = useState<Record<string, number>>({});
  const [discountAmount, setDiscountAmount] = useState(0);
  const [paidNowAmount, setPaidNowAmount] = useState<number | null>(null);
  const [paymentMode, setPaymentMode] = useState<any>('UPI / QR');
  const [transactionRef, setTransactionRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [showPastHistoryInModal, setShowPastHistoryInModal] = useState(false);

  // Past payments for currently selected student in collect modal
  const selectedStudentPastPayments = useMemo(() => {
    if (!selectedStudentForCollect) return [];
    return store.payments.filter(
      p => p.studentId === selectedStudentForCollect.id || p.admissionNo === selectedStudentForCollect.admissionNo
    );
  }, [selectedStudentForCollect, store.payments]);

  // ID Card Fee Paid Amount Check
  const idCardPaidAmount = useMemo(() => {
    if (!selectedStudentPastPayments.length) return 0;
    return selectedStudentPastPayments.reduce((acc, p) => {
      if (p.category === 'ID Card Fee' || (p.feeHead && p.feeHead.toLowerCase().includes('id card'))) {
        return acc + p.paidAmount;
      }
      if (p.items && p.items.length > 0) {
        const idItem = p.items.find(
          (it: any) =>
            it.category === 'ID Card Fee' ||
            String(it.title || it.name || '').toLowerCase().includes('id card')
        );
        if (idItem) return acc + idItem.amount;
      }
      return acc;
    }, 0);
  }, [selectedStudentPastPayments]);

  const isIdCardPaidComplete = idCardPaidAmount >= 650;

  const handleOpenEditFeeModal = (student: Student) => {
    setEditFeeStudent(student);
    setEditFeeError(null);
    const existingBd = student.feeBreakdown || (student as any).fee_breakdown || {};
    const initialBd: Record<string, number> = {};
    let bdSum = 0;
    FEE_COLUMNS.forEach(col => {
      const val = Number(existingBd[col.key] ?? 0);
      const cleanVal = Number.isFinite(val) && val > 0 ? val : 0;
      initialBd[col.key] = cleanVal;
      bdSum += cleanVal;
    });
    const currentAssigned = Number(student.feeTotalAssigned ?? (student as any).fee_total_assigned ?? 0);
    setEditFeeBreakdown(initialBd);
    const hasOverride = currentAssigned > 0 && bdSum === 0;
    setEditFeeUseCustomTotal(hasOverride);
    setEditFeeCustomTotal(currentAssigned > 0 ? String(currentAssigned) : '');
    setEditFeeConcession(String(Number(student.feeConcession ?? (student as any).fee_concession ?? 0)));
    setEditFeeNotes(String(student.feeNotes || (student as any).fee_notes || ''));
    setIsEditFeeModalOpen(true);
  };

  const editFeeBreakdownSum = useMemo(
    () => Object.values(editFeeBreakdown).reduce((acc, v) => acc + (Number(v) > 0 ? Number(v) : 0), 0),
    [editFeeBreakdown]
  );

  const handleSaveStudentFeeAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFeeStudent) return;
    setEditFeeError(null);
    const totalFeeNum = editFeeUseCustomTotal ? Number(editFeeCustomTotal || 0) : editFeeBreakdownSum;
    const concessionNum = Math.max(0, Number(editFeeConcession || 0));
    if (!Number.isFinite(totalFeeNum) || totalFeeNum < 0) {
      setEditFeeError('Total assigned fee must be a valid non-negative number.');
      return;
    }
    if (concessionNum > totalFeeNum) {
      setEditFeeError('Concession cannot exceed the total assigned fee.');
      return;
    }

    setIsSavingEditFee(true);
    try {
      const cleanBreakdown: Record<string, number> = {};
      Object.entries(editFeeBreakdown).forEach(([k, v]) => {
        if (Number(v) > 0) cleanBreakdown[k] = Number(v);
      });

      const res = await apiClient.put<{ success: boolean; summary: any }>(
        `/api/v1/fee-ledger/students/${encodeURIComponent(String(editFeeStudent.id))}/assignment`,
        {
          breakdown: cleanBreakdown,
          totalFee: totalFeeNum,
          concession: concessionNum,
          notes: editFeeNotes.trim() || undefined,
          academicYear: editFeeStudent.academicYear || store.profile?.academicYear
        }
      );

      if (res.status < 200 || res.status >= 300 || !res.data?.summary) {
        throw new Error(res.error || 'Could not update student fee assignment on server.');
      }

      const summary = res.data.summary;
      const resolvedTotalAssigned = summary.totalFeeAssigned ?? summary.totalFee ?? totalFeeNum;
      const resolvedBreakdown = summary.feeBreakdown || summary.breakdown || cleanBreakdown;
      const resolvedNotes = summary.notes ?? summary.feeNotes ?? editFeeNotes.trim() ?? '';
      onUpdateStore(prev => ({
        ...prev,
        students: prev.students.map(s =>
          s.id === editFeeStudent.id
            ? {
                ...s,
                feeTotalAssigned: resolvedTotalAssigned,
                feeConcession: summary.concession,
                feeBreakdown: resolvedBreakdown,
                feeNotes: resolvedNotes,
                feeBalance: summary.remainingBalance,
                feeUpdatedAt: new Date().toISOString()
              }
            : s
        )
      }));

      setIsEditFeeModalOpen(false);
      setExportBanner({
        msg: `Updated custom fee for ${editFeeStudent.firstName} ${editFeeStudent.lastName}: Total ₹${Number(resolvedTotalAssigned).toLocaleString('en-IN')}, Remaining ₹${Number(summary.remainingBalance).toLocaleString('en-IN')}.`,
        type: 'success'
      });
      setTimeout(() => setExportBanner(null), 5000);
    } catch (err: any) {
      setEditFeeError(err?.message || 'Failed to save student fee assignment.');
    } finally {
      setIsSavingEditFee(false);
    }
  };

  const handleOpenCollectModal = (student?: Student) => {
    const target = student || filteredStudents[0] || store.students[0];
    setSelectedStudentForCollect(target);
    setCollectError(null);

    if (target) {
      const targetFin = getStudentFinancials(target);
      const existingBd = target.feeBreakdown || (target as any).fee_breakdown || {};
      const toggles: Record<string, boolean> = {};
      const amounts: Record<string, number> = {};

      let anyAssignedHead = false;
      FEE_COLUMNS.forEach(col => {
        const bdAmt = Number(existingBd[col.key] ?? 0);
        if (bdAmt > 0) {
          toggles[col.key] = true;
          amounts[col.key] = bdAmt;
          anyAssignedHead = true;
        } else {
          const isOpted = getStudentFeeStatus(target, col.key);
          toggles[col.key] = isOpted;
          const head = store.feeHeads.find(h => h.category === col.category);
          amounts[col.key] = head ? Number(head.amount ?? head.defaultAmount ?? 0) : 0;
        }
      });

      // If student has a totalFeeAssigned without per-head breakdown, pre-fill Tuition Fee toggle with net assigned fee
      if (!anyAssignedHead && targetFin.totalApplicable > 0) {
        toggles.tuition = true;
        amounts.tuition = targetFin.totalApplicable;
      }

      setSelectedFeeToggles(toggles);
      setCustomFeeAmounts(amounts);
      setDiscountAmount(targetFin.concession);
      setPaidNowAmount(targetFin.balanceDue > 0 ? targetFin.balanceDue : targetFin.totalApplicable > 0 ? targetFin.totalApplicable : 0);
      setTransactionRef('');
      setRemarks('');
      setShowPastHistoryInModal(false);
    }

    setIsCollectModalOpen(true);
  };

  const collectSubtotal = useMemo(() => {
    let sub = 0;
    FEE_COLUMNS.forEach(col => {
      if (selectedFeeToggles[col.key]) {
        const amt = customFeeAmounts[col.key] !== undefined ? customFeeAmounts[col.key] : 0;
        sub += Number(amt) || 0;
      }
    });
    if (selectedStudentForCollect) {
      const snap = computeStudentFeeSnapshot(selectedStudentForCollect, store.payments || [], store.feeHeads || []);
      if (snap.totalAssigned > 0 && sub === 0) {
        return snap.totalAssigned;
      }
    }
    return sub;
  }, [selectedFeeToggles, customFeeAmounts, selectedStudentForCollect, store.payments, store.feeHeads]);

  const selectedStudentFinSnapshot = useMemo(() => {
    if (!selectedStudentForCollect) return null;
    return getStudentFinancials(selectedStudentForCollect);
  }, [selectedStudentForCollect, store.payments, store.feeHeads, studentFeeOptIns]);

  const collectAlreadyPaid = selectedStudentFinSnapshot?.totalPaid ?? 0;
  const collectTotalMentioned = selectedStudentFinSnapshot && selectedStudentFinSnapshot.totalAssigned > 0
    ? selectedStudentFinSnapshot.totalAssigned
    : collectSubtotal;
  const collectNetPayable = Math.max(0, collectTotalMentioned - discountAmount);
  const collectOutstandingBeforeNow = Math.max(0, collectNetPayable - collectAlreadyPaid);
  const effectivePaidNow = Math.max(0, paidNowAmount !== null ? paidNowAmount : collectOutstandingBeforeNow);
  const collectDueRemaining = Math.max(0, collectNetPayable - (collectAlreadyPaid + effectivePaidNow));

  const handleRecordPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStudentForCollect) return;
    setCollectError(null);

    const items: FeePaymentItem[] = [];
    const includedHeadTitles: string[] = [];

    FEE_COLUMNS.forEach(col => {
      if (selectedFeeToggles[col.key]) {
        const amt = customFeeAmounts[col.key] !== undefined ? Number(customFeeAmounts[col.key]) : 0;
        if (amt > 0) {
          items.push({
            title: col.label,
            category: col.category as any,
            amount: amt
          });
          includedHeadTitles.push(col.shortLabel);
        }
      }
    });

    if (items.length === 0 && collectTotalMentioned > 0) {
      items.push({
        title: 'Assigned Student Fee',
        category: 'Tuition Fee' as any,
        amount: collectNetPayable
      });
      includedHeadTitles.push('Assigned Fee');
    }

    if (!Number.isFinite(effectivePaidNow) || effectivePaidNow <= 0) {
      setCollectError('Please enter a valid positive Present Pay Amount.');
      return;
    }

    const feeHeadSummary =
      includedHeadTitles.length > 3
        ? `${includedHeadTitles.slice(0, 3).join(', ')} +${includedHeadTitles.length - 3} more`
        : includedHeadTitles.join(', ') || 'Tuition Fee';

    const paymentDate = new Date().toISOString().split('T')[0];
    const generatedReceiptNo = `${store.profile?.receiptPrefix || 'RCP'}-${String((store.payments || []).length + 101).padStart(4, '0')}`;
    const generatedTxRef = transactionRef || `TXN-${Date.now().toString(36).toUpperCase()}`;

    setIsSubmittingPayment(true);
    try {
      const apiRes = await apiClient.post<{ success: boolean; payment: any; feeSummary: any }>(
        '/api/v1/fee-ledger/payments',
        {
          studentId: selectedStudentForCollect.id,
          amountPaid: effectivePaidNow,
          totalFee: collectNetPayable > 0 ? collectNetPayable : effectivePaidNow,
          paymentMode,
          category: items[0]?.category || 'Tuition Fee',
          feeHead: feeHeadSummary,
          date: paymentDate,
          transactionRef: generatedTxRef,
          receiptNo: generatedReceiptNo,
          remarks: remarks || `Fee payment collected for ${selectedStudentForCollect.classGrade} - ${selectedStudentForCollect.section}`,
          feeHeadsBreakdown: items.map(it => ({ head: it.title, category: it.category, amount: it.amount }))
        }
      );

      if (apiRes.status < 200 || apiRes.status >= 300 || !apiRes.data?.payment) {
        throw new Error(apiRes.error || 'Unable to record fee payment on server.');
      }

      const savedPay = apiRes.data.payment;
      const summary = apiRes.data.feeSummary;
      const finalRemaining = summary ? Number(summary.remainingBalance ?? collectDueRemaining) : collectDueRemaining;

      const normalizedPayment: FeePayment = {
        id: String(savedPay.id || `pay-${Date.now()}`),
        receiptNo: String(savedPay.receipt_no || savedPay.receiptNo || generatedReceiptNo),
        studentId: selectedStudentForCollect.id,
        studentName: `${selectedStudentForCollect.firstName} ${selectedStudentForCollect.lastName}`,
        admissionNo: selectedStudentForCollect.admissionNo,
        classGrade: selectedStudentForCollect.classGrade,
        section: selectedStudentForCollect.section,
        date: String(savedPay.payment_date || savedPay.date || paymentDate).slice(0, 10),
        feeHead: String(savedPay.fee_head || savedPay.feeHead || feeHeadSummary),
        category: String(savedPay.category || items[0]?.category || 'Tuition Fee'),
        items,
        totalAmount: summary ? Number(summary.netFee) : collectNetPayable,
        discount: discountAmount,
        fine: 0,
        paidAmount: Number(savedPay.amount_paid ?? savedPay.paidAmount ?? effectivePaidNow),
        dueAmount: finalRemaining,
        paymentMode,
        transactionRef: String(savedPay.transaction_ref || savedPay.transactionRef || generatedTxRef),
        status: finalRemaining === 0 ? 'Paid' : 'Partial',
        collectedBy: String(savedPay.collected_by_name || savedPay.collected_by || 'Accounts Desk'),
        remarks: remarks || `Fee payment collected for Grade ${selectedStudentForCollect.classGrade} - ${selectedStudentForCollect.section}`
      };

      onUpdateStore(prev => ({
        ...prev,
        payments: [normalizedPayment, ...(prev.payments || []).filter(p => p.id !== normalizedPayment.id)],
        students: prev.students.map(s =>
          s.id === selectedStudentForCollect.id
            ? {
                ...s,
                feeBalance: finalRemaining,
                ...((summary?.totalFeeAssigned ?? summary?.totalFee) !== undefined
                  ? { feeTotalAssigned: summary.totalFeeAssigned ?? summary.totalFee }
                  : {}),
                ...(summary?.concession !== undefined ? { feeConcession: summary.concession } : {})
              }
            : s
        )
      }));

      setIsCollectModalOpen(false);
      setSelectedReceipt(normalizedPayment);
      setExportBanner({
        msg: `Payment ₹${normalizedPayment.paidAmount.toLocaleString('en-IN')} recorded. Remaining: ₹${finalRemaining.toLocaleString('en-IN')}. Parent notification sent.`,
        type: 'success'
      });
      setTimeout(() => setExportBanner(null), 5000);
    } catch (err: any) {
      setCollectError(err?.message || 'Fee payment failed. Please check details and try again.');
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const renderCategoryIcon = (iconName: string, className = 'w-3.5 h-3.5') => {
    switch (iconName) {
      case 'id':
        return <CreditCard className={className} />;
      case 'bus':
        return <Bus className={className} />;
      case 'book':
        return <BookOpen className={className} />;
      case 'uniform':
        return <Shirt className={className} />;
      case 'expense':
        return <DollarSign className={className} />;
      case 'event':
        return <Sparkles className={className} />;
      case 'tour':
        return <Compass className={className} />;
      default:
        return <Building className={className} />;
    }
  };

  // WhatsApp Reminder Dispatch Handler
  const handleOpenWhatsAppReminders = () => {
    const recipients: WhatsAppRecipient[] = filteredStudents
      .map(s => {
        const fin = getStudentFinancials(s);
        if (fin.balanceDue <= 0) return null;
        return {
          name: `${s.firstName} ${s.lastName}`,
          phone: s.parentPhone || '',
          role: 'Parent',
          studentId: s.id,
          admissionNo: s.admissionNo,
          classGrade: s.classGrade,
          section: s.section,
          extraVars: {
            FEE_DUE: fin.balanceDue.toLocaleString(),
            DUE_DATE: new Date(Date.now() + 7 * 86400000).toLocaleDateString()
          }
        };
      })
      .filter(Boolean) as WhatsAppRecipient[];

    if (recipients.length === 0) {
      alert('No scholars with outstanding dues in the current filtered view.');
      return;
    }

    setWhatsAppModalRecipients(recipients);
    setWhatsAppModalTemplate('fee_reminder');
    setIsWhatsAppModalOpen(true);
  };

  const handleOpenAutomatedReminders = () => {
    const recipients: WhatsAppRecipient[] = filteredStudents
      .map(s => {
        const fin = getStudentFinancials(s);
        if (fin.balanceDue <= 0) return null;
        return {
          name: `${s.firstName} ${s.lastName}`,
          phone: s.parentPhone || '',
          role: 'Parent',
          studentId: s.id,
          admissionNo: s.admissionNo,
          classGrade: s.classGrade,
          section: s.section,
          extraVars: {
            FEE_DUE: fin.balanceDue.toLocaleString(),
            DUE_DATE: new Date(Date.now() + 7 * 86400000).toLocaleDateString()
          }
        };
      })
      .filter(Boolean) as WhatsAppRecipient[];

    if (recipients.length === 0) {
      alert('No scholars with outstanding dues in the current filtered view.');
      return;
    }

    setWhatsAppModalRecipients(recipients);
    setIsAutomatedReminderOpen(true);
  };

  const handleSendReminderForStudent = (student: Student) => {
    const fin = getStudentFinancials(student);
    if (fin.balanceDue <= 0) return;

    const recipient: WhatsAppRecipient = {
      name: `${student.firstName} ${student.lastName}`,
      phone: student.parentPhone || '',
      role: 'Parent',
      studentId: student.id,
      admissionNo: student.admissionNo,
      classGrade: student.classGrade,
      section: student.section,
      extraVars: {
        FEE_DUE: fin.balanceDue.toLocaleString(),
        DUE_DATE: new Date(Date.now() + 7 * 86400000).toLocaleDateString()
      }
    };

    setWhatsAppModalRecipients([recipient]);
    setIsAutomatedReminderOpen(true);
  };

  const handleClearAllFilters = () => {
    setGradeFilter('All');
    setSectionFilter('All');
    setSearchTerm('');
    setResidencyFilter('All');
    setStatusFilter('All');
    setAcademicSessionFilter('All');
    setFeeCategoryFilter('All');
    setFeeHeadFilter('All');
    setPaymentStatusFilter('All');
    setPaymentModeFilter('All');
    setStudentCategoryFilter('All');
    setTransportRouteFilter('All');
    setTransportVehicleFilter('All');
    setDateFilterPreset('all');
    setCustomStartDate('');
    setCustomEndDate('');
    setShowDuesOnly(false);
  };

  const hasActiveFilters =
    gradeFilter !== 'All' ||
    sectionFilter !== 'All' ||
    searchTerm !== '' ||
    residencyFilter !== 'All' ||
    statusFilter !== 'All' ||
    academicSessionFilter !== 'All' ||
    feeCategoryFilter !== 'All' ||
    paymentStatusFilter !== 'All' ||
    paymentModeFilter !== 'All' ||
    studentCategoryFilter !== 'All' ||
    transportRouteFilter !== 'All' ||
    transportVehicleFilter !== 'All' ||
    dateFilterPreset !== 'all' ||
    showDuesOnly;

  return (
    <div className="tv-module-page tv-module-fees space-y-5">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5 font-['Outfit']">
            <ModuleIcon name="fees" size="sm" />
            <span>Fee Management</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Track collections, pending dues, receipts and student fee balances.
          </p>
        </div>

        <div className="flex flex-row flex-wrap items-center justify-start xl:justify-end gap-2 w-full min-w-0">
          {canManageFeeStructures && (
            <button
              type="button"
              onClick={() => {
                setFeeStructureError(null);
                setIsAddFeeStructureModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Fee</span>
            </button>
          )}
          {/* Main Navigation Tabs */}
          <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex-wrap gap-1 max-w-full">
            {/* 1. Collect Fee */}
            <button
              onClick={() => setActiveTab('matrix')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'matrix'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>Collect Fee</span>
              <span className="text-[10px] text-emerald-500 font-bold">✓</span>
            </button>

            {/* 2. Print Receipt */}
            <button
              onClick={() => {
                if (store.payments.length > 0) {
                  setSelectedReceipt(store.payments[0]);
                } else {
                  alert('No transactions recorded yet to print receipt.');
                }
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            >
              <Receipt className="w-3.5 h-3.5 text-sky-500" />
              <span>Print Receipt</span>
              <span className="text-[10px] text-emerald-500 font-bold">✓</span>
            </button>

            {/* 3. Payment History (🔒 PRO) */}
            <button
              onClick={() => {
                if (!canPro) {
                  window.dispatchEvent(
                    new CustomEvent('open-feature-locked-modal', {
                      detail: {
                        featureKey: 'feePaymentHistory',
                        featureName: 'Payment History',
                        requiredPlan: 'PRO',
                        currentPlan: evaluatedPlan
                      }
                    })
                  );
                  return;
                }
                setActiveTab('transactions');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'transactions'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>Payment History</span>
              {!canPro ? (
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  🔒 PRO
                </span>
              ) : (
                <span className="text-[10px] text-emerald-500 font-bold">✓</span>
              )}
            </button>

            {/* 4. Statement (🔒 PRO) */}
            <button
              onClick={() => {
                if (!canPro) {
                  window.dispatchEvent(
                    new CustomEvent('open-feature-locked-modal', {
                      detail: {
                        featureKey: 'feeStatement',
                        featureName: 'Fee Statement',
                        requiredPlan: 'PRO',
                        currentPlan: evaluatedPlan
                      }
                    })
                  );
                  return;
                }
                setActiveTab('statement');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'statement'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>Statement</span>
              {!canPro ? (
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  🔒 PRO
                </span>
              ) : (
                <span className="text-[10px] text-emerald-500 font-bold">✓</span>
              )}
            </button>

            {/* 5. Advanced Fee Reports (🔒 PRO) */}
            <button
              onClick={() => {
                if (!canPro) {
                  window.dispatchEvent(
                    new CustomEvent('open-feature-locked-modal', {
                      detail: {
                        featureKey: 'feeAdvancedReports',
                        featureName: 'Advanced Fee Reports',
                        requiredPlan: 'PRO',
                        currentPlan: evaluatedPlan
                      }
                    })
                  );
                  return;
                }
                setActiveTab('reports');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'reports'
                  ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>Advanced Fee Reports</span>
              {!canPro ? (
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  🔒 PRO
                </span>
              ) : (
                <span className="text-[10px] text-emerald-500 font-bold">✓</span>
              )}
            </button>

            {/* 6. Advanced Export (🔒 PRO) */}
            <button
              onClick={() => {
                if (!canPro) {
                  window.dispatchEvent(
                    new CustomEvent('open-feature-locked-modal', {
                      detail: {
                        featureKey: 'bulkExport',
                        featureName: 'Advanced Export',
                        requiredPlan: 'PRO',
                        currentPlan: evaluatedPlan
                      }
                    })
                  );
                  return;
                }
                setIsExportDropdownOpen(!isExportDropdownOpen);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                isExportDropdownOpen
                  ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              <span>Advanced Export</span>
              {!canPro ? (
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  🔒 PRO
                </span>
              ) : (
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExportDropdownOpen ? 'rotate-180' : ''}`} />
              )}
            </button>

            {/* 7. Analytics (🔒 PREMIUM) */}
            <button
              onClick={() => {
                if (!canPremium) {
                  window.dispatchEvent(
                    new CustomEvent('open-feature-locked-modal', {
                      detail: {
                        featureKey: 'advancedAnalytics',
                        featureName: 'Analytics',
                        requiredPlan: 'PREMIUM',
                        currentPlan: evaluatedPlan
                      }
                    })
                  );
                  return;
                }
                setActiveTab('trends');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'trends'
                  ? 'bg-white dark:bg-slate-900 text-purple-600 dark:text-purple-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-purple-500" />
              <span>Analytics</span>
              {!canPremium ? (
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  🔒 PREMIUM
                </span>
              ) : (
                <span className="text-[10px] text-emerald-500 font-bold">✓</span>
              )}
            </button>
          </div>

          {/* Export Data Dropdown */}
          <div className="relative">
            <button
              onClick={() => setIsExportDropdownOpen(!isExportDropdownOpen)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer border border-slate-200 dark:border-slate-700 shadow-xs"
              title="Download CSV or Excel reports for fees, matrix, receipts, or defaulters"
            >
              <Download className="w-4 h-4 text-emerald-500" />
              <span>Export Data</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExportDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isExportDropdownOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-2 z-50 text-xs space-y-2 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-bold text-[11px] text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Export Financial Data
                  </span>
                  <span className="text-[10px] text-emerald-600 font-mono">
                    CSV & Excel
                  </span>
                </div>

                {/* Fee Matrix Ledgers */}
                <div className="space-y-1">
                  <div className="px-2.5 py-0.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-sky-500" />
                    <span>Fee Matrix & Student Ledgers</span>
                  </div>
                  <button
                    onClick={() => handleExportFeeMatrixCsv('filtered')}
                    className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <span className="font-medium">Filtered Matrix ({filteredStudents.length} Scholars)</span>
                    <span className="text-[10px] text-emerald-600 font-mono">.csv</span>
                  </button>
                  <button
                    onClick={() => handleExportFeeMatrixCsv('all')}
                    className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <span className="font-medium">All Scholars Full Matrix</span>
                    <span className="text-[10px] text-emerald-600 font-mono">.csv</span>
                  </button>
                </div>

                {/* Tax Invoices & Receipts */}
                <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <div className="px-2.5 py-0.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                    <Receipt className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Payment Receipts</span>
                  </div>
                  <button
                    onClick={() => handleExportPaymentsCsv('filtered')}
                    className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <span className="font-medium">Filtered Period ({filteredPayments.length} Txns)</span>
                    <span className="text-[10px] text-emerald-600 font-mono">.csv</span>
                  </button>
                  <button
                    onClick={() => handleExportPaymentsCsv('all')}
                    className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <span className="font-medium">All Payment Receipts ({store.payments.length})</span>
                    <span className="text-[10px] text-emerald-600 font-mono">.csv</span>
                  </button>
                </div>

                {/* Defaulters Report */}
                <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <div className="px-2.5 py-0.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                    <span>Outstanding Due Defaulters</span>
                  </div>
                  <button
                    onClick={handleExportDefaultersCsv}
                    className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <span className="font-medium">Defaulters List with Balances</span>
                    <span className="text-[10px] text-amber-600 font-mono">.csv</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Standardized Print Report Button */}
          <PrintReportButton
            onClick={() => window.print()}
            label="Print Report"
            tooltip="Print official institutional fee collection & dues summary report (browser print dialog)"
            variant="outline"
          />

          <button
            onClick={() => setIsCsvImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer border border-slate-200 dark:border-slate-700 shadow-xs"
            title="Import bank collection spreadsheets or point-of-sale registers"
          >
            <Upload className="w-4 h-4 text-sky-500" />
            <span className="hidden sm:inline">Import CSV</span>
          </button>

          <button
            onClick={() => handleOpenCollectModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-500/20 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            Collect Fee (Multi-Head)
          </button>
        </div>
      </div>

      {/* Export / Import Banner */}
      {exportBanner && (
        <div
          className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold animate-in fade-in ${
            exportBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{exportBanner.msg}</span>
          </div>
          <button onClick={() => setExportBanner(null)} className="text-slate-400 hover:text-slate-600">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Grade & Section KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
              {gradeFilter === 'All' ? 'Total Expected Revenue' : `${gradeFilter} Expected Fees`}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {gradeWiseSummary.count} Scholars
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white font-['Outfit'] mt-1.5">
            ₹{gradeWiseSummary.expected.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {sectionFilter !== 'All' ? `Section ${sectionFilter} Ledger` : 'Across all 8 fee categories'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
            Total Collected Realized
          </span>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-['Outfit'] mt-1.5">
            ₹{gradeWiseSummary.collected.toLocaleString()}
          </div>
          <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5 font-semibold flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {gradeWiseSummary.rate}% Collection Realization Rate
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
            Outstanding Installments
          </span>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 font-['Outfit'] mt-1.5">
            ₹{gradeWiseSummary.pending.toLocaleString()}
          </div>
          <div className="text-xs text-amber-600 dark:text-amber-400 mt-0.5 font-medium">Pending collection balance</div>
        </div>

        <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-4 rounded-xl shadow-xs">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
            Fee Categories Configured
          </span>
          <div className="text-2xl font-black text-sky-600 dark:text-sky-400 font-['Outfit'] mt-1.5">
            {FEE_COLUMNS.length} Categories
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            ID Card, Bus, Books, Uniform, Tour & more
          </div>
        </div>
      </div>

      {/* FILTER CONTROLS (Grade, Section, Residency, Status, Search) */}
      <details className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        <summary className="cursor-pointer list-none flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <span className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white"><Filter className="w-4 h-4 text-sky-500" /> Filters & fee categories <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300">{filteredStudents.length} matching students</span></span>
          <span className="text-xs text-slate-500">Search, filter, reminders and category visibility</span>
        </summary>
        <div className="px-4 pb-4 pt-1 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Filter className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Advanced Fee Management Filters
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
              {filteredStudents.length} Matching Scholars
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              {filteredPayments.length} Transactions
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleOpenWhatsAppReminders}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
              title="Send WhatsApp Fee Reminders to all filtered scholars with outstanding dues"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>WhatsApp Reminders</span>
            </button>

            <button
              onClick={handleOpenAutomatedReminders}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
              title="Automated Fee Reminder Workflow (WhatsApp, Push, Inbox)"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Automated Workflow</span>
            </button>

            {hasActiveFilters && (
              <button
                onClick={handleClearAllFilters}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Clear All Filters
              </button>
            )}
          </div>
        </div>

        {/* ROW 1: Search, Academic Session, Class/Grade, Section, Payment Status */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Scholar name, admission no, ID..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:border-sky-500 outline-none"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Academic Session Filter */}
          <select
            value={academicSessionFilter}
            onChange={e => setAcademicSessionFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
          >
            <option value="All">All Academic Sessions</option>
            {availableAcademicSessions.map(sess => (
              <option key={sess} value={sess}>
                Session {sess}
              </option>
            ))}
          </select>

          {/* Grade / Class Filter */}
          <select
            value={gradeFilter}
            onChange={e => {
              setGradeFilter(e.target.value);
              setSectionFilter('All');
            }}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
          >
            <option value="All">All Classes (Grades)</option>
            {availableGrades.map(g => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          {/* Section Filter */}
          <select
            value={sectionFilter}
            onChange={e => setSectionFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
          >
            <option value="All">All Sections</option>
            {availableSections.map(sec => (
              <option key={sec} value={sec}>
                Section {sec}
              </option>
            ))}
          </select>

          {/* Payment Status Filter */}
          <select
            value={paymentStatusFilter}
            onChange={e => setPaymentStatusFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
          >
            <option value="All">All Payment Statuses</option>
            <option value="Paid">Paid in Full</option>
            <option value="Partial">Partially Paid</option>
            <option value="Pending">Pending Dues</option>
            <option value="Overdue">Overdue Balance</option>
          </select>
        </div>

        {/* ROW 2: Fee Category, Payment Method, Student Category, Transport Route, Transport Vehicle */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1">
          {/* Fee Category Filter */}
          <select
            value={feeCategoryFilter}
            onChange={e => setFeeCategoryFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
          >
            <option value="All">All Fee Categories</option>
            {FEE_COLUMNS.map(col => (
              <option key={col.key} value={col.key}>
                {col.label}
              </option>
            ))}
          </select>

          {/* Payment Method / Mode Filter */}
          <select
            value={paymentModeFilter}
            onChange={e => setPaymentModeFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
          >
            <option value="All">All Payment Methods</option>
            <option value="Cash">Cash</option>
            <option value="UPI / QR">UPI / QR</option>
            <option value="Net Banking">Net Banking / NEFT</option>
            <option value="Cheque">Cheque</option>
            <option value="Card">Card</option>
          </select>

          {/* Student Category (Day Scholar / Hosteler / Transport) */}
          <select
            value={studentCategoryFilter}
            onChange={e => setStudentCategoryFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
          >
            <option value="All">All Scholar Categories</option>
            <option value="Day Scholar">Day Scholar (Any)</option>
            <option value="Day Scholar (Bus)">Day Scholar (Bus Transport)</option>
            <option value="Day Scholar (Own Transport)">Day Scholar (Own Transport)</option>
            <option value="Hosteler">Hosteler</option>
            <option value="Transport">Transport Opted</option>
          </select>

          {/* Transport Route Filter */}
          <select
            value={transportRouteFilter}
            onChange={e => setTransportRouteFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
          >
            <option value="All">All Transport Routes</option>
            {availableTransportRoutes.map(rt => (
              <option key={rt} value={rt}>
                {rt}
              </option>
            ))}
          </select>

          {/* Transport Vehicle Filter */}
          <select
            value={transportVehicleFilter}
            onChange={e => setTransportVehicleFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
          >
            <option value="All">All Fleet Vehicles</option>
            {availableTransportVehicles.map(veh => (
              <option key={veh} value={veh}>
                {veh}
              </option>
            ))}
          </select>
        </div>

        {/* Dues Only Toggle */}
        <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-900/20 w-fit">
          <input
            type="checkbox"
            id="duesOnly"
            checked={showDuesOnly}
            onChange={e => setShowDuesOnly(e.target.checked)}
            className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
          />
          <label htmlFor="duesOnly" className="text-xs font-bold text-amber-800 dark:text-amber-200 cursor-pointer flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5" />
            Show Scholars with Outstanding Dues Only
          </label>
        </div>

        {/* DATE RANGE FILTER CONTROLS (Day, Week, Month, Year, Custom Range) */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-sky-500" />
              Payment Date Range:
            </span>
            <div className="flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-bold">
              {(['all', 'today', 'week', 'month', 'year', 'custom'] as const).map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDateFilterPreset(preset)}
                  className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                    dateFilterPreset === preset
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {preset === 'all'
                    ? 'All Time'
                    : preset === 'today'
                    ? 'Day (Today)'
                    : preset === 'week'
                    ? 'This Week'
                    : preset === 'month'
                    ? 'This Month'
                    : preset === 'year'
                    ? 'This Year'
                    : 'Custom Range'}
                </button>
              ))}
            </div>
          </div>

          {dateFilterPreset === 'custom' && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 text-[11px] font-medium">From:</span>
              <input
                type="date"
                value={customStartDate}
                onChange={e => setCustomStartDate(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-white outline-none"
              />
              <span className="text-slate-500 text-[11px] font-medium">To:</span>
              <input
                type="date"
                value={customEndDate}
                onChange={e => setCustomEndDate(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-white outline-none"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleExportFeeMatrixCsv('filtered')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300 transition-colors"
              title="Export filtered records as CSV"
            >
              <Download className="w-3 h-3 text-sky-500" />
              <span>Export Filtered CSV</span>
            </button>
            <PrintReportButton
              onClick={() => window.print()}
              label="Print Report"
              tooltip="Print official fee collection & dues summary report (browser print dialog)"
              size="sm"
            />
          </div>
        </div>

        {/* PER-CATEGORY COLUMN VISIBILITY TOGGLES (ID Card, Bus Fee, Books, Uniform Fee, Expenses, Events, Tour, Tuition) */}
        {activeTab === 'matrix' && (
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-500" />
                Per-Category Toggles (ID Card, Bus Fee, Books, Uniform Fee, Expenses, Events, Tour, Tuition):
              </span>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleAllColumns(true)}
                  className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Show All (8)
                </button>
                <span className="text-slate-300 dark:text-slate-700">•</span>
                <button
                  onClick={() => toggleAllColumns(false)}
                  className="text-[10px] font-bold text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
                >
                  Hide All
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FEE_COLUMNS.map(col => {
                const isVisible = visibleColumns[col.key];
                return (
                  <button
                    key={col.key}
                    onClick={() => toggleColumnVisibility(col.key)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      isVisible
                        ? 'bg-sky-50 dark:bg-sky-950/70 border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300 shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 opacity-60'
                    }`}
                  >
                    {renderCategoryIcon(col.iconName, 'w-3 h-3')}
                    <span>{col.label}</span>
                    {isVisible ? (
                      <Check className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                    ) : (
                      <EyeOff className="w-3 h-3 text-slate-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        </div>
      </details>

      {/* TAB 1: GRADE & SECTION FEE MATRIX TABLE */}
      {activeTab === 'matrix' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-xs text-slate-900 dark:text-white">
                Scholar Fee Breakdown Matrix ({filteredStudents.length} Students)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                • Click any badge to toggle student enrollment in specific fee items
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-400 font-medium">
                Class: <strong>{gradeFilter}</strong> {sectionFilter !== 'All' && `(Sec ${sectionFilter})`}
              </span>
            </div>
          </div>

          {/* BULK SELECTION ACTION TOOLBAR */}
          {selectedStudentIds.length > 0 && (
            <div className="p-3 bg-sky-50 dark:bg-sky-950/70 border-b border-sky-200 dark:border-sky-800 flex flex-wrap items-center justify-between gap-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-900 dark:text-sky-200">
                <CheckSquare className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>{selectedStudentIds.length} Scholars Selected</span>
                <button
                  type="button"
                  onClick={() => setSelectedStudentIds([])}
                  className="text-[11px] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 ml-1 underline cursor-pointer"
                >
                  Clear Selection
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleExportSelectedStudents('excel')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Selected (Excel)
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSelectedStudents('csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs shadow-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Selected
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="px-3 py-3 w-8 text-center">
                    <input
                      type="checkbox"
                      checked={
                        filteredStudents.length > 0 &&
                        selectedStudentIds.length === filteredStudents.length
                      }
                      onChange={e => {
                        if (e.target.checked) {
                          setSelectedStudentIds(filteredStudents.map(s => s.id));
                        } else {
                          setSelectedStudentIds([]);
                        }
                      }}
                      className="rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                      title="Select all filtered scholars"
                    />
                  </th>
                  <th
                    className="px-3.5 py-3 cursor-pointer select-none hover:text-sky-500 transition-colors"
                    onClick={() => handleFeeSort('name')}
                    title="Click to sort by Scholar Name"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Scholar Details</span>
                      {feeSortField === 'name' ? (
                        feeSortOrder === 'asc' ? <ChevronUp className="w-3.5 h-3.5 text-sky-500" /> : <ChevronDown className="w-3.5 h-3.5 text-sky-500" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-60" />
                      )}
                    </div>
                  </th>
                  <th
                    className="px-3 py-3 cursor-pointer select-none hover:text-sky-500 transition-colors"
                    onClick={() => handleFeeSort('grade')}
                    title="Click to sort by Grade / Section"
                  >
                    <div className="flex items-center gap-1.5">
                      <span>Grade / Sec</span>
                      {feeSortField === 'grade' ? (
                        feeSortOrder === 'asc' ? <ChevronUp className="w-3.5 h-3.5 text-sky-500" /> : <ChevronDown className="w-3.5 h-3.5 text-sky-500" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 text-slate-400 opacity-60" />
                      )}
                    </div>
                  </th>

                  {/* Dynamic Fee Columns based on Visibility Toggles */}
                  {visibleColumns.tuition && <th className="px-2.5 py-3 text-center">Tuition Fee</th>}
                  {visibleColumns.idCard && <th className="px-2.5 py-3 text-center">ID Card</th>}
                  {visibleColumns.busFee && <th className="px-2.5 py-3 text-center">Bus Fee</th>}
                  {visibleColumns.books && <th className="px-2.5 py-3 text-center">Books</th>}
                  {visibleColumns.uniform && <th className="px-2.5 py-3 text-center">Uniform</th>}
                  {visibleColumns.expenses && <th className="px-2.5 py-3 text-center">Expenses</th>}
                  {visibleColumns.events && <th className="px-2.5 py-3 text-center">Events</th>}
                  {visibleColumns.tour && <th className="px-2.5 py-3 text-center">Tour</th>}

                  <th className="px-3.5 py-3 text-right">Total Payable</th>
                  <th className="px-3.5 py-3 text-right">Paid Amount</th>
                  <th className="px-3.5 py-3 text-right">Balance Due</th>
                  <th className="px-3.5 py-3 text-center">Status</th>
                  <th className="px-3.5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {sortedFeeStudents.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No scholars found matching the selected grade, section, or search filters.
                    </td>
                  </tr>
                ) : (
                  sortedFeeStudents.map(student => {
                    const fin = getStudentFinancials(student);
                    const isHostel = student.commuteType === 'Hosteler';

                    return (
                      <tr key={student.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                        {/* Checkbox Selection Cell */}
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={selectedStudentIds.includes(student.id)}
                            onChange={e => {
                              if (e.target.checked) {
                                setSelectedStudentIds(prev => [...prev, student.id]);
                              } else {
                                setSelectedStudentIds(prev => prev.filter(id => id !== student.id));
                              }
                            }}
                            className="rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                          />
                        </td>

                        {/* Student Name & Roll */}
                        <td className="px-3.5 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {student.firstName} {student.lastName}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                            {student.admissionNo} • Roll: {student.rollNo || 'N/A'}
                          </div>
                        </td>

                        {/* Grade & Section & Residency */}
                        <td className="px-3 py-3">
                          <div className="font-bold text-slate-800 dark:text-slate-200">
                            {student.classGrade} - {student.section}
                          </div>
                          <span
                            className={`inline-block text-[9px] font-bold px-1.5 py-0.2 rounded mt-0.5 ${
                              isHostel
                                ? 'bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300'
                                : 'bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300'
                            }`}
                          >
                            {isHostel ? 'Hostel' : 'Day Scholar'}
                          </span>
                        </td>

                        {/* Dynamic Real Fee Head Columns */}
                        {FEE_COLUMNS.map(col => {
                          if (!visibleColumns[col.key]) return null;
                          const headAmt = getStudentHeadAmount(student, col.key);
                          const isActive = getStudentFeeStatus(student, col.key) || headAmt > 0;
                          return (
                            <td key={col.key} className="px-2.5 py-3 text-center">
                              <button
                                onClick={() => canEditStudentFees ? handleOpenEditFeeModal(student) : toggleStudentFeeHead(student.id, col.key)}
                                className={`px-2 py-1 rounded text-[10px] font-mono font-bold tabular-nums transition-all cursor-pointer ${
                                  isActive
                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                                }`}
                                title={canEditStudentFees ? `Click to edit ${col.label} for ${student.firstName}` : `Click to toggle ${col.label}`}
                              >
                                {headAmt > 0 ? `₹${headAmt.toLocaleString('en-IN')}` : isActive ? 'Included' : '—'}
                              </button>
                            </td>
                          );
                        })}

                        {/* Total Expected */}
                        <td className="px-3.5 py-3 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                          ₹{fin.totalApplicable.toLocaleString('en-IN')}
                        </td>

                        {/* Paid Amount */}
                        <td className="px-3.5 py-3 text-right font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          ₹{fin.totalPaid.toLocaleString('en-IN')}
                        </td>

                        {/* Balance Due */}
                        <td className="px-3.5 py-3 text-right font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
                          ₹{fin.balanceDue.toLocaleString('en-IN')}
                        </td>

                        {/* Status */}
                        <td className="px-3.5 py-3 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              fin.status === 'Paid'
                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                : fin.status === 'Partial'
                                ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                                : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
                            }`}
                          >
                            {fin.status}
                          </span>
                        </td>

                        {/* Collect, Edit Fee & Receipt Action */}
                        <td className="px-3.5 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {canEditStudentFees && (
                              <button
                                onClick={() => handleOpenEditFeeModal(student)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10.5px] font-bold cursor-pointer transition-colors"
                                title="Edit Student Total Fee & Breakdown"
                              >
                                <Edit3 className="w-3 h-3" />
                                Edit Fee
                              </button>
                            )}
                            {fin.paymentsCount > 0 && (
                              <button
                                onClick={() => {
                                  const latestPayment = store.payments.find(
                                    p => p.studentId === student.id || p.admissionNo === student.admissionNo
                                  );
                                  if (latestPayment) setSelectedReceipt(latestPayment);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:hover:bg-emerald-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10.5px] font-bold cursor-pointer transition-colors"
                                title="Generate & Print PDF Fee Receipt"
                              >
                                <Receipt className="w-3 h-3" />
                                Receipt
                              </button>
                            )}
                             {fin.balanceDue > 0 && (
                              <button
                                onClick={() => handleSendReminderForStudent(student)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-50 hover:bg-amber-100 dark:bg-amber-950 dark:hover:bg-amber-900 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[11px] font-bold cursor-pointer transition-colors"
                                title="Send Fee Reminder (WhatsApp & App Notification)"
                              >
                                <Send className="w-3 h-3" />
                                Reminder
                              </button>
                            )}
                            <button
                              onClick={() => handleOpenCollectModal(student)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-50 hover:bg-sky-100 dark:bg-sky-950 dark:hover:bg-sky-900 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[11px] font-bold cursor-pointer transition-colors"
                            >
                              <CreditCard className="w-3 h-3" />
                              Collect
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: D3.js FEE PAYMENT TRENDS & MONTHLY BENCHMARK */}
      {activeTab === 'trends' && (
        !canPremium ? (
          <PlanGate
            featureName="Financial Analytics & Predictive Revenue Curves"
            requiredPlan="PREMIUM"
            currentPlan={evaluatedPlan}
            onUpgradeClick={() => window.dispatchEvent(new CustomEvent('navigate-to-subscription'))}
          />
        ) : (
          <D3FeePaymentTrendsChart
            store={store}
            onOpenCollectModal={() => handleOpenCollectModal()}
          />
        )
      )}

      {/* TAB 2: CATEGORY FINANCIAL REPORTS & COLLECTION AUDIT */}
      {activeTab === 'reports' && (
        !canPro ? (
          <PlanGate
            featureName="Advanced Fee Realization & Category Audit Reports"
            requiredPlan="PRO"
            currentPlan={evaluatedPlan}
            onUpgradeClick={() => window.dispatchEvent(new CustomEvent('navigate-to-subscription'))}
          />
        ) : (
        <div className="space-y-5">
          {/* Report Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-xs">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Category-Wise Collection & Dues Audit Report
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Itemized financial realization rates for ID Card, Bus Fee, Books, Uniform, Expenses, Events, Tour, and Tuition.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-xs cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Category Report
              </button>
            </div>
          </div>

          {/* Category Cards Overview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {categoryReports.map(cat => (
              <div
                key={cat.key}
                onClick={() => setReportCategoryFilter(reportCategoryFilter === cat.key ? 'All' : cat.key)}
                className={`p-4 rounded-2xl border transition-all cursor-pointer shadow-xs ${
                  reportCategoryFilter === cat.key
                    ? 'bg-sky-50 dark:bg-sky-950/80 border-sky-400 dark:border-sky-700 ring-2 ring-sky-400/20'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white">
                    {renderCategoryIcon(cat.iconName, 'w-4 h-4 text-sky-500')}
                    <span>{cat.label}</span>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    ₹{cat.unitAmount.toLocaleString()}/ea
                  </span>
                </div>

                <div className="space-y-1.5 text-xs mt-3">
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-[11px]">
                    <span>Expected Total:</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">
                      ₹{cat.totalExpected.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 text-[11px]">
                    <span>Realized:</span>
                    <span className="font-mono font-bold">
                      ₹{cat.totalCollected.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 text-[11px]">
                    <span>Pending Balance:</span>
                    <span className="font-mono font-bold">
                      ₹{cat.totalPending.toLocaleString()}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px]">
                    <span className="font-bold text-slate-600 dark:text-slate-400">Realization Rate:</span>
                    <span className="font-bold text-sky-600 dark:text-sky-400">{cat.rate}%</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Category Detail Breakdown Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-3.5 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-950/40 flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white uppercase tracking-wider">
                Category Itemization Breakdown (Showing {filteredCategoryReports.length} Categories)
              </span>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">Filter Category:</span>
                <select
                  value={reportCategoryFilter}
                  onChange={e => setReportCategoryFilter(e.target.value)}
                  className="bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-white font-medium outline-none cursor-pointer"
                >
                  <option value="All">All Categories (8)</option>
                  {FEE_COLUMNS.map(c => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Fee Category</th>
                    <th className="px-4 py-3">Fee Scope / Purpose</th>
                    <th className="px-3 py-3 text-right">Standard Rate</th>
                    <th className="px-3 py-3 text-center">Enrolled Scholars</th>
                    <th className="px-3.5 py-3 text-right">Total Expected</th>
                    <th className="px-3.5 py-3 text-right">Total Realized</th>
                    <th className="px-3.5 py-3 text-right">Outstanding Dues</th>
                    <th className="px-3 py-3 text-center">Collection %</th>
                    <th className="px-3 py-3 text-center">Audit Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredCategoryReports.map(cat => (
                    <tr key={cat.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                          {renderCategoryIcon(cat.iconName, 'w-4 h-4 text-sky-600 dark:text-sky-400')}
                          <span>{cat.label}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">{cat.category}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 text-xs">
                        {cat.description}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                        ₹{cat.unitAmount.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-center font-bold text-slate-800 dark:text-slate-200">
                        {cat.enrolledCount} Scholars
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono font-bold text-slate-900 dark:text-white">
                        ₹{cat.totalExpected.toLocaleString()}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        ₹{cat.totalCollected.toLocaleString()}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono font-bold text-amber-600 dark:text-amber-400">
                        ₹{cat.totalPending.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className="font-bold text-sky-600 dark:text-sky-400">{cat.rate}%</span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            cat.rate >= 85
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                              : cat.rate >= 50
                              ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                              : 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          {cat.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        )
      )}

      {/* TAB 3: TRANSACTIONS & TAX RECEIPTS */}
      {activeTab === 'transactions' && (
        !canPro ? (
          <PlanGate
            featureName="Payment History & Ledger Auditing"
            requiredPlan="PRO"
            currentPlan={evaluatedPlan}
            onUpgradeClick={() => window.dispatchEvent(new CustomEvent('navigate-to-subscription'))}
          />
        ) : (
        <DataTableView<FeePayment>
          data={filteredPayments}
          columns={paymentColumns}
          searchPlaceholder="Search fee transactions by student name, receipt no, admission no..."
          searchableFields={[
            p => p.studentName,
            p => p.receiptNo,
            p => p.admissionNo,
            p => p.feeHead,
            p => p.paymentMode
          ]}
          filters={[
            {
              id: 'paymentMode',
              label: 'Payment Mode',
              options: [
                { label: 'Cash', value: 'Cash' },
                { label: 'UPI / QR', value: 'UPI / QR' },
                { label: 'Bank Transfer', value: 'Bank Transfer' },
                { label: 'Cheque', value: 'Cheque' },
                { label: 'Card', value: 'Card' }
              ],
              filterFn: (p, val) => p.paymentMode === val
            },
            {
              id: 'status',
              label: 'Status',
              options: [
                { label: 'Paid', value: 'Paid' },
                { label: 'Partial', value: 'Partial' }
              ],
              filterFn: (p, val) => p.status === val
            }
          ]}
          enableDragAndDrop={true}
          onReorder={reorderedPayments => {
            if (onUpdateStore) {
              onUpdateStore(prev => ({
                ...prev,
                payments: reorderedPayments
              }));
            }
          }}
          selectable={true}
          selectedIds={selectedPaymentIds}
          onSelectionChange={setSelectedPaymentIds}
          title="Fee Invoices & Payment Ledger"
          subtitle="View, search, sort, and reorder payment receipt transactions."
        />
        )
      )}

      {/* TAB 4: STUDENT FEE STATEMENT & ACCOUNT LEDGER */}
      {activeTab === 'statement' && (
        !canPro ? (
          <PlanGate
            featureName="Student Fee Statements & Dues Aging Breakdown"
            requiredPlan="PRO"
            currentPlan={evaluatedPlan}
            onUpgradeClick={() => window.dispatchEvent(new CustomEvent('navigate-to-subscription'))}
          />
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                  Official Student Fee Statements & Ledger Balance
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Itemized debit/credit statements with dues aging, payment reconciliation, and printable ledger summaries.
                </p>
              </div>
              <button
                onClick={() => handleExportFeeMatrixCsv('filtered')}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-sm transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Statement CSV</span>
              </button>
            </div>

            {/* Quick Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Total Active Cohort Billed</div>
                <div className="text-lg font-black text-slate-900 dark:text-white font-mono mt-1">
                  ₹{gradeWiseSummary.expected.toLocaleString()}
                </div>
              </div>
              <div className="p-3.5 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">Total Realized Collections</div>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1">
                  ₹{gradeWiseSummary.collected.toLocaleString()}
                </div>
              </div>
              <div className="p-3.5 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">Cumulative Balance Due</div>
                <div className="text-lg font-black text-amber-600 dark:text-amber-400 font-mono mt-1">
                  ₹{gradeWiseSummary.pending.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Statement Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-950/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Admission No</th>
                    <th className="px-4 py-3">Scholar Name</th>
                    <th className="px-4 py-3">Class & Sec</th>
                    <th className="px-4 py-3 text-right">Total Debit</th>
                    <th className="px-4 py-3 text-right">Total Credit (Paid)</th>
                    <th className="px-4 py-3 text-right">Balance Due</th>
                    <th className="px-4 py-3 text-center">Aging Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredStudents.slice(0, 15).map(s => {
                    const fin = getStudentFinancials(s);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/60">
                        <td className="px-4 py-3 font-mono font-bold text-sky-600 dark:text-sky-400">{s.admissionNo}</td>
                        <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{s.firstName} {s.lastName}</td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{s.classGrade} - {s.section}</td>
                        <td className="px-4 py-3 text-right font-mono text-slate-800 dark:text-slate-200">₹{fin.totalApplicable.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">₹{fin.totalPaid.toLocaleString()}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-amber-600 dark:text-amber-400">₹{fin.balanceDue.toLocaleString()}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            fin.balanceDue === 0
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}>
                            {fin.balanceDue === 0 ? 'Clear' : 'Pending'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => handleOpenCollectModal(s)}
                            className="px-2.5 py-1 rounded bg-sky-50 hover:bg-sky-100 dark:bg-sky-950 dark:hover:bg-sky-900 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 font-bold text-[11px] cursor-pointer"
                          >
                            Statement Receipt
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* PROFESSIONAL RECEIPT GENERATOR MODAL */}
      {selectedReceipt && (
        <ReceiptGenerator
          receipt={selectedReceipt}
          store={store}
          student={store.students.find(
            s => s.id === selectedReceipt.studentId || s.admissionNo === selectedReceipt.admissionNo
          )}
          onClose={() => setSelectedReceipt(null)}
        />
      )}

      {/* MULTI-HEAD FEE COLLECTION MODAL WITH TOGGLES */}
      {isCollectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Multi-Head Fee Collection & Tax Invoice
                </h3>
              </div>
              <button
                onClick={() => setIsCollectModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRecordPaymentSubmit} className="space-y-4 text-xs">
              {/* Select Scholar */}
              <div>
                <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                  Select Scholar (Grade & Section) *
                </label>
                <select
                  value={selectedStudentForCollect?.id || ''}
                  onChange={e => {
                    const st = store.students.find(s => s.id === e.target.value);
                    if (st) handleOpenCollectModal(st);
                  }}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
                >
                  {store.students.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.admissionNo} • {s.classGrade} - {s.section})
                    </option>
                  ))}
                </select>
              </div>

              {/* Fee Head Toggles Checklist */}
              <div className="p-3.5 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="font-bold text-slate-900 dark:text-white text-xs uppercase tracking-wider">
                    Toggle Fee Heads to Collect in this Invoice:
                  </span>
                  <div className="flex items-center gap-2 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        const updated: Record<string, boolean> = {};
                        FEE_COLUMNS.forEach(c => (updated[c.key] = true));
                        setSelectedFeeToggles(updated);
                      }}
                      className="text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => {
                        const updated: Record<string, boolean> = {};
                        FEE_COLUMNS.forEach(c => (updated[c.key] = false));
                        setSelectedFeeToggles(updated);
                      }}
                      className="text-slate-500 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FEE_COLUMNS.map(col => {
                    const isChecked = Boolean(selectedFeeToggles[col.key]);
                    const currentAmt = customFeeAmounts[col.key] !== undefined ? customFeeAmounts[col.key] : col.defaultAmount;
                    const isIdCard = col.key === 'idCard';
                    const isLocked = isIdCard && isIdCardPaidComplete;

                    return (
                      <div
                        key={col.key}
                        onClick={() => {
                          if (isLocked) return;
                          setSelectedFeeToggles(prev => ({ ...prev, [col.key]: !isChecked }));
                        }}
                        className={`flex items-center justify-between p-2.5 rounded-lg border transition-all ${
                          isLocked
                            ? 'bg-slate-100 dark:bg-slate-900/60 border-emerald-500/40 opacity-75 cursor-not-allowed'
                            : isChecked
                            ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-300 dark:border-sky-800 text-slate-900 dark:text-white cursor-pointer'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {isLocked ? (
                            <Lock className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {}}
                              className="rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                            />
                          )}
                          <div className="flex items-center gap-1.5 font-bold">
                            {renderCategoryIcon(col.iconName, 'w-3.5 h-3.5 text-sky-500')}
                            <span>{col.label}</span>
                            {isLocked && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                Paid & Locked
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="font-mono font-bold text-xs">
                          {isLocked ? (
                            <span className="text-emerald-600 dark:text-emerald-400 line-through">
                              ₹{currentAmt.toLocaleString()}
                            </span>
                          ) : (
                            `₹${currentAmt.toLocaleString()}`
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Scholar Account Lifetime Summary */}
              {selectedStudentForCollect && (
                (() => {
                  const studentFin = getStudentFinancials(selectedStudentForCollect);
                  return (
                    <div className="p-3 bg-slate-50 dark:bg-slate-950/50 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                      <div>
                        <span className="text-slate-500 text-[10px] uppercase font-bold block">Lifetime Fee Ledger</span>
                        <div className="font-bold text-slate-800 dark:text-slate-200">
                          Total Fee: <span className="font-mono">₹{studentFin.totalApplicable.toLocaleString()}</span> • Paid so far: <span className="font-mono text-emerald-600 dark:text-emerald-400">₹{studentFin.totalPaid.toLocaleString()}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 text-[10px] uppercase font-bold block">Current Balance Due</span>
                        <div className="text-sm font-mono font-black text-amber-600 dark:text-amber-400">
                          ₹{studentFin.balanceDue.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}

              {/* Past Payments History Toggle Section */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowPastHistoryInModal(!showPastHistoryInModal)}
                  className="w-full p-2.5 bg-slate-100 dark:bg-slate-950 text-left font-bold text-xs flex items-center justify-between text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-sky-500" />
                    Past Payments History ({selectedStudentPastPayments.length} Transactions)
                  </span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${showPastHistoryInModal ? 'rotate-180' : ''}`} />
                </button>

                {showPastHistoryInModal && (
                  <div className="p-2.5 max-h-40 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-[11px]">
                    {selectedStudentPastPayments.length === 0 ? (
                      <div className="text-center py-3 text-slate-400">
                        No previous payment transactions recorded for this student.
                      </div>
                    ) : (
                      selectedStudentPastPayments.map(p => (
                        <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{p.receiptNo}</span>
                            <span className="text-slate-400 ml-2">({p.date})</span>
                            <div className="text-slate-600 dark:text-slate-300 truncate max-w-[240px]">{p.feeHead}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              ₹{p.paidAmount.toLocaleString()}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setIsCollectModalOpen(false);
                                setSelectedReceipt(p);
                              }}
                              className="px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-bold text-[10px] hover:underline cursor-pointer"
                            >
                              Receipt
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {collectError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {collectError}
                </div>
              )}

              {/* Authoritative Total Fee / Paid / Remaining Math Card */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 tabular-nums">
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-500">Total Fee (Mentioned)</span>
                  <span className="text-sm font-black font-mono text-slate-900 dark:text-white">
                    ₹{collectTotalMentioned.toLocaleString('en-IN')}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-500">Net Fee (After Conc.)</span>
                  <span className="text-sm font-black font-mono text-sky-600 dark:text-sky-400">
                    ₹{collectNetPayable.toLocaleString('en-IN')}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-500">Already Paid</span>
                  <span className="text-sm font-black font-mono text-emerald-600 dark:text-emerald-400">
                    ₹{collectAlreadyPaid.toLocaleString('en-IN')}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase text-slate-500">Remaining Balance</span>
                  <span className="text-sm font-black font-mono text-amber-600 dark:text-amber-400">
                    ₹{collectDueRemaining.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Payment Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-700 dark:text-slate-300 font-bold">
                      Present Pay Amount (₹) *
                    </label>
                    <button
                      type="button"
                      onClick={() => setPaidNowAmount(collectOutstandingBeforeNow > 0 ? collectOutstandingBeforeNow : collectNetPayable)}
                      className="text-[10px] font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Pay Full Due (₹{(collectOutstandingBeforeNow > 0 ? collectOutstandingBeforeNow : collectNetPayable).toLocaleString('en-IN')})
                    </button>
                  </div>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={paidNowAmount !== null ? paidNowAmount : collectOutstandingBeforeNow}
                    onChange={e => setPaidNowAmount(Math.max(0, Number(e.target.value)))}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm focus:border-sky-500 outline-none tabular-nums"
                    required
                  />
                  <div className="text-[10px] text-amber-600 dark:text-amber-400 font-bold mt-1 tabular-nums">
                    Remaining After Payment: ₹{collectDueRemaining.toLocaleString('en-IN')}
                  </div>
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">
                    Payment Channel / Mode *
                  </label>
                  <select
                    value={paymentMode}
                    onChange={e => setPaymentMode(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-white font-medium focus:border-sky-500 outline-none cursor-pointer"
                  >
                    <option value="UPI / QR">UPI / QR Code (PhonePe, GPay, Paytm)</option>
                    <option value="Cash">Cash at Counter</option>
                    <option value="Net Banking">Net Banking / NEFT / RTGS</option>
                    <option value="Cheque">Bank Cheque</option>
                    <option value="Card">Debit / Credit Card POS</option>
                  </select>
                </div>
              </div>

              {/* Reference & Remarks */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">
                    Transaction / Cheque Reference
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. UPI/88391204891 or CHQ-99120"
                    value={transactionRef}
                    onChange={e => setTransactionRef(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:border-sky-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 dark:text-slate-400 font-medium mb-1">
                    Remarks / Notes
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Cleared with sibling discount"
                    value={remarks}
                    onChange={e => setRemarks(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:border-sky-500 outline-none"
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCollectModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPayment}
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-500/20 disabled:opacity-60"
                >
                  {isSubmittingPayment ? 'Recording & Notifying...' : 'Record Payment & Notify Parent'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Modal: Add Fee Structure */}
      {isAddFeeStructureModalOpen && canManageFeeStructures && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Add Fee Structure</h3>
                <p className="text-xs text-slate-500">Define class/section fees, frequency, due date, late fee and concession rules.</p>
              </div>
              <button type="button" onClick={() => setIsAddFeeStructureModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            {feeStructureError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {feeStructureError}
              </div>
            )}
            <form onSubmit={handleSaveFeeStructure} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Fee Title *</label>
                  <input
                    type="text"
                    required
                    value={feeStructForm.name}
                    onChange={e => setFeeStructForm(f => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. Term 1 Tuition Fee"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Fee Category *</label>
                  <input
                    type="text"
                    required
                    list="teqverse-fee-category-options"
                    value={feeStructForm.category}
                    onChange={e => setFeeStructForm(f => ({ ...f, category: e.target.value }))}
                    placeholder="e.g. Tuition Fee, Tie, Uniform, ID Card"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  />
                  <datalist id="teqverse-fee-category-options">
                    {FEE_COLUMNS.map(col => <option key={col.key} value={col.category} />)}
                    <option value="Tie Fee" />
                    <option value="Uniform Fee" />
                    <option value="ID Card Fee" />
                    <option value="Books & Material Fee" />
                    <option value="Custom Fee" />
                  </datalist>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Academic Year *</label>
                  <select
                    value={feeStructForm.academicYear}
                    onChange={e => setFeeStructForm(f => ({ ...f, academicYear: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  >
                    {availableAcademicSessions.map(ay => <option key={ay} value={ay}>{ay}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Class</label>
                  <select
                    value={feeStructForm.classGrade}
                    onChange={e => setFeeStructForm(f => ({ ...f, classGrade: e.target.value, section: 'All' }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  >
                    <option value="All">All Classes</option>
                    {availableGrades.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Section</label>
                  <select
                    value={feeStructForm.section}
                    onChange={e => setFeeStructForm(f => ({ ...f, section: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  >
                    <option value="All">All Sections</option>
                    {(store.classes.find(c => c.name === feeStructForm.classGrade)?.sections || []).map(sec => (
                      <option key={sec} value={sec}>{sec}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={feeStructForm.amount}
                    onChange={e => setFeeStructForm(f => ({ ...f, amount: e.target.value }))}
                    placeholder="e.g. 15000"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Billing Frequency *</label>
                  <select
                    value={feeStructForm.frequency}
                    onChange={e => setFeeStructForm(f => ({ ...f, frequency: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  >
                    <option value="ONE_TIME">One-Time</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="QUARTERLY">Quarterly</option>
                    <option value="TERM">Term</option>
                    <option value="ANNUAL">Annual</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={feeStructForm.dueDate}
                    onChange={e => setFeeStructForm(f => ({ ...f, dueDate: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Late Fee Penalty (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={feeStructForm.lateFeeAmount}
                    onChange={e => setFeeStructForm(f => ({ ...f, lateFeeAmount: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Grace Period (Days)</label>
                  <input
                    type="number"
                    min="0"
                    value={feeStructForm.lateFeeGraceDays}
                    onChange={e => setFeeStructForm(f => ({ ...f, lateFeeGraceDays: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Concession / Scholarship Rules (Optional)</label>
                <input
                  type="text"
                  value={feeStructForm.concessionRules}
                  onChange={e => setFeeStructForm(f => ({ ...f, concessionRules: e.target.value }))}
                  placeholder="e.g. 10% sibling discount, 25% merit scholarship"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddFeeStructureModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingFeeStructure}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {isSavingFeeStructure ? 'Saving...' : 'Save Fee Structure'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Modal: Edit Custom Student Fee Assignment */}
      {isEditFeeModalOpen && editFeeStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Edit Student Fee — {editFeeStudent.firstName} {editFeeStudent.lastName}
                </h3>
                <p className="text-xs text-slate-500">
                  {editFeeStudent.admissionNo} • {editFeeStudent.classGrade} - {editFeeStudent.section}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditFeeModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editFeeError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {editFeeError}
              </div>
            )}

            <form onSubmit={handleSaveStudentFeeAssignment} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FEE_COLUMNS.map(col => (
                  <div key={col.key}>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      {col.label} (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={editFeeBreakdown[col.key] ?? 0}
                      onChange={e => {
                        const val = Math.max(0, Number(e.target.value || 0));
                        setEditFeeBreakdown(prev => ({ ...prev, [col.key]: val }));
                      }}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none font-mono tabular-nums"
                    />
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-3">
                <label className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editFeeUseCustomTotal}
                    onChange={e => setEditFeeUseCustomTotal(e.target.checked)}
                    className="rounded text-sky-600"
                  />
                  <span>Override Total Mentioned Fee manually</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Total Mentioned Fee (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={!editFeeUseCustomTotal}
                      value={editFeeUseCustomTotal ? editFeeCustomTotal : editFeeBreakdownSum}
                      onChange={e => setEditFeeCustomTotal(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 outline-none font-mono font-bold tabular-nums disabled:opacity-75"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Concession / Discount (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={editFeeConcession}
                      onChange={e => setEditFeeConcession(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 outline-none font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>

                {(() => {
                  const gross = editFeeUseCustomTotal ? Number(editFeeCustomTotal || 0) : editFeeBreakdownSum;
                  const conc = Math.max(0, Number(editFeeConcession || 0));
                  const net = Math.max(0, gross - conc);
                  const alreadyPaid = getStudentFinancials(editFeeStudent).totalPaid;
                  const nextRem = Math.max(0, net - alreadyPaid);
                  return (
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] tabular-nums">
                      <div>
                        <span className="text-slate-500 block">Net Fee</span>
                        <strong className="font-mono text-sky-600 dark:text-sky-400">₹{net.toLocaleString('en-IN')}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Already Paid</span>
                        <strong className="font-mono text-emerald-600 dark:text-emerald-400">₹{alreadyPaid.toLocaleString('en-IN')}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Remaining Due</span>
                        <strong className="font-mono text-amber-600 dark:text-amber-400">₹{nextRem.toLocaleString('en-IN')}</strong>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Remarks / Concession Note (Optional)
                </label>
                <input
                  type="text"
                  value={editFeeNotes}
                  onChange={e => setEditFeeNotes(e.target.value)}
                  placeholder="e.g. Merit concession applied for AY 2026-27"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditFeeModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEditFee}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {isSavingEditFee ? 'Saving...' : 'Save Student Fee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Bulk Treasury Import Modal */}
      <FeesCsvImportModal
        isOpen={isCsvImportModalOpen}
        onClose={() => setIsCsvImportModalOpen(false)}
        store={store}
        onUpdateStore={onUpdateStore}
        onImportSuccess={count => {
          setExportBanner({
            msg: `Successfully imported ${count} fee payment receipts from CSV!`,
            type: 'success'
          });
          setTimeout(() => setExportBanner(null), 4000);
        }}
      />

      {/* Official WhatsApp Dispatch Modal for Fee Reminders & Receipts */}
      <WhatsAppDispatchModal
        isOpen={isWhatsAppModalOpen}
        onClose={() => setIsWhatsAppModalOpen(false)}
        title="Send WhatsApp Fee Reminder / Receipt"
        templateType={whatsAppModalTemplate}
        recipients={whatsAppModalRecipients}
        store={store}
        onUpdateStore={onUpdateStore}
      />

      <AutomatedFeeReminderModal
        isOpen={isAutomatedReminderOpen}
        onClose={() => setIsAutomatedReminderOpen(false)}
        recipients={whatsAppModalRecipients}
        store={store}
        onUpdateStore={onUpdateStore}
      />

      {/* Standardized Printable Fee Summary & Audit Report */}
      <PrintableFeeSummaryReport
        schoolProfile={store.profile}
        gradeWiseSummary={gradeWiseSummary}
        students={filteredStudents}
        studentBalances={studentBalances}
        filters={{
          gradeFilter,
          sectionFilter,
          statusFilter,
          searchTerm
        }}
      />
    </div>
  );
};
