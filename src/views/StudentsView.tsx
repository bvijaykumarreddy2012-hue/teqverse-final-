import React, { useState } from 'react';
import {
  Users,
  Search,
  Filter,
  Plus,
  Printer,
  FileText,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  X,
  Phone,
  Mail,
  MapPin,
  Bus,
  Droplet,
  Upload,
  Download,
  FileSpreadsheet,
  Home,
  Navigation,
  Edit3,
  Trash2,
  Award,
  IdCard,
  CreditCard,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
  Sparkles,
  Camera,
  ZoomIn,
  Eye,
  FileCheck2,
  GraduationCap,
  HeartPulse,
  MessageSquare,
  RotateCcw,
  Fingerprint,
  Wrench,
  ShieldAlert
} from 'lucide-react';
import { CommuteType, LicenseInfo, SchoolStoreData, Student, StudentStatus, StudentDocument } from '../types';
import { countActiveStudents, getActiveEvaluatedPlan, CanonicalPlan, hasFeature, assertFeatureAccess } from '../services/licenseService';
import { DataImportExportModal } from '../components/DataImportExportModal';
import { BulkDataImportExportWizard } from '../components/BulkDataImportExportWizard';
import { BiometricAttendanceModal } from '../components/BiometricAttendanceModal';
import { ExportDataDropdown } from '../components/ExportDataDropdown';
import { generateStudentDirectoryPdf } from '../utils/studentExportPdf';
import { StudentDocumentScannerModal } from '../components/StudentDocumentScannerModal';
import { BulkStudentPromotionModal } from '../components/BulkStudentPromotionModal';
import { StudentMedicalRecordsSection } from '../components/StudentMedicalRecordsSection';
import { BulkParentCommunicationModal } from '../components/BulkParentCommunicationModal';
import { StudentQuickBulkActionMenu } from '../components/StudentQuickBulkActionMenu';
import { recordAuditLog } from '../services/auditService';
import { DataTableView, DataTableColumn } from '../components/DataTableView';
import { exportToCsv } from '../services/schoolStore';
import { downloadStudentCsvTemplate } from '../utils/csvExport';
import { AdmissionApplicationForm } from '../components/AdmissionApplicationForm';
import { StudentProfileModal } from '../components/StudentProfileModal';
import { StudentDataQualityDiagnosticView } from '../components/StudentDataQualityDiagnosticView';
import { ModuleIcon } from '../components/common/ModuleIcon';
import { PrintReportButton } from '../components/PrintReportButton';
import { PrintableStudentDemographicsReport } from '../components/reports/PrintableStudentDemographicsReport';
import { apiClient } from '../services/apiClient';
import { UserRole } from '../types';

interface StudentsViewProps {
  store: SchoolStoreData;
  license: LicenseInfo;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onOpenLicense: () => void;
  currentRole?: UserRole;
}

export const StudentsView: React.FC<StudentsViewProps> = ({
  store,
  license,
  onUpdateStore,
  onOpenLicense,
  currentRole = 'Super Admin'
}) => {
  // Render the already tenant-scoped local roster immediately; refresh from PostgreSQL in the background.
  const [apiStudents, setApiStudents] = useState<Student[]>(() => store.students || []);
  const [studentsLoading, setStudentsLoading] = useState(() => !(store.students || []).length);
  const [studentsLoadError, setStudentsLoadError] = useState<string | null>(null);

  const refreshStudentsFromApi = React.useCallback(async () => {
    try {
      const response = await apiClient.fetchStudents();
      if (response.status !== 200 || !Array.isArray(response.data?.students)) {
        setStudentsLoadError(response.error || 'Unable to load students from the school server.');
        return false;
      }
      setApiStudents(response.data.students as Student[]);
      setStudentsLoadError(null);
      return true;
    } catch (error) {
      setStudentsLoadError(error instanceof Error ? error.message : 'Unable to load students from the school server.');
      return false;
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    const load = async () => {
      if (!(store.students || []).length) setStudentsLoading(true);
      try {
        const response = await apiClient.fetchStudents();
        if (!active) return;
        if (response.status !== 200 || !Array.isArray(response.data?.students)) {
          setStudentsLoadError(response.error || 'Unable to load students from the school server.');
          return;
        }
        setApiStudents(response.data.students as Student[]);
        setStudentsLoadError(null);
      } catch (error) {
        if (!active) return;
        setStudentsLoadError(error instanceof Error ? error.message : 'Unable to load students from the school server.');
      } finally {
        if (active) setStudentsLoading(false);
      }
    };
    void load();
    const intervalId = window.setInterval(() => {
      if (active && document.visibilityState !== 'hidden') void refreshStudentsFromApi();
    }, 45000);
    const handleFocus = () => {
      if (active && document.visibilityState !== 'hidden') void refreshStudentsFromApi();
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [refreshStudentsFromApi, store.students]);

  const apiStore = React.useMemo(
    () => ({ ...store, students: apiStudents }),
    [store, apiStudents]
  );


  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  React.useEffect(() => {
    const studentId = selectedStudent?.id;
    if (!studentId) return;
    let active = true;
    const loadStudentDocuments = async () => {
      try {
        const response = await apiClient.get<{ documents?: any[] }>(
          `/api/v1/documents?entityType=student&entityId=${encodeURIComponent(studentId)}`
        );
        if (!active || response.status !== 200 || !Array.isArray(response.data?.documents)) return;
        const documents: StudentDocument[] = response.data.documents.map((item: any) => ({
          id: String(item.id),
          title: String(item.title || item.file_name || 'Student document'),
          category: item.category || 'Other',
          type: item.mime_type || item.mimeType || 'application/octet-stream',
          fileType: item.mime_type || item.mimeType || 'application/octet-stream',
          mimeType: item.mime_type || item.mimeType || 'application/octet-stream',
          fileName: item.file_name || item.original_filename || 'document',
          fileSizeBytes: Number(item.size_bytes || 0),
          url: item.downloadUrl,
          downloadUrl: item.downloadUrl,
          uploadedAt: item.created_at || item.uploaded_at || '',
          uploadDate: item.created_at ? new Date(item.created_at).toISOString().slice(0, 10) : '',
          isVerified: false
        }));
        setSelectedStudent(current => current?.id === studentId ? { ...current, documents } : current);
        setApiStudents(current => current.map(student => student.id === studentId ? { ...student, documents } : student));
      } catch (error) {
        console.warn('[StudentsView] Unable to load student documents from the document vault:', error);
      }
    };
    void loadStudentDocuments();
    return () => { active = false; };
  }, [selectedStudent?.id]);

  const [searchTerm, setSearchTerm] = useState('');
  const [classFilter, setClassFilter] = useState('All');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [residencyFilter, setResidencyFilter] = useState('All');

  // Modals & Full-Screen Views
  const [isFullScreenApplicationOpen, setIsFullScreenApplicationOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isBulkWizardOpen, setIsBulkWizardOpen] = useState(false);
  const [isBiometricModalOpen, setIsBiometricModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [printableStudent, setPrintableStudent] = useState<Student | null>(null);
  const [idCardStudent, setIdCardStudent] = useState<Student | null>(null);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [exportBanner, setExportBanner] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerTargetStudent, setScannerTargetStudent] = useState<Student | null>(null);
  const [previewingDocument, setPreviewingDocument] = useState<{ doc: StudentDocument; studentName: string } | null>(null);
  const [isPromotionModalOpen, setIsPromotionModalOpen] = useState(false);
  const [isCommunicationModalOpen, setIsCommunicationModalOpen] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [smsTargetStudents, setSmsTargetStudents] = useState<Student[] | undefined>(undefined);
  const [smsInitialTemplate, setSmsInitialTemplate] = useState<'Fee Reminder' | 'Event Update' | 'Exam Schedule' | 'Transport Notice' | 'Custom Announcement'>('Fee Reminder');
  const [activeTab, setActiveTab] = useState<'directory' | 'medical' | 'behavior' | 'alumni' | 'trash' | 'diagnostics'>('directory');

  // Diagnostic tally of students with missing critical mandatory fields
  const missingMandatoryCount = React.useMemo(() => {
    return (apiStudents || []).filter(s =>
      !s.isDeleted && (
        !s.admissionNo?.trim() ||
        !s.parentPhone?.trim() ||
        !s.dob ||
        (!s.fatherName?.trim() && !s.parentName?.trim()) ||
        !s.section?.trim() ||
        !s.gender ||
        !s.address?.trim()
      )
    ).length;
  }, [apiStudents]);

  React.useEffect(() => {
    const handleOpenDiagnostics = () => setActiveTab('diagnostics');
    window.addEventListener('open-student-diagnostics', handleOpenDiagnostics);
    return () => window.removeEventListener('open-student-diagnostics', handleOpenDiagnostics);
  }, []);

  const [behaviorForm, setBehaviorForm] = useState({
    studentId: apiStudents[0]?.id || '',
    category: 'Merit / Commendation' as 'Merit / Commendation' | 'Counseling Session' | 'Disciplinary Notice',
    title: '',
    remarks: '',
    recordedBy: 'Principal / Counselor'
  });

  const [evaluatedPlan, setEvaluatedPlan] = useState<CanonicalPlan>(() => getActiveEvaluatedPlan(license));

  React.useEffect(() => {
    const handlePlanChange = () => setEvaluatedPlan(getActiveEvaluatedPlan(license));
    window.addEventListener('teqverse-preview-plan-changed', handlePlanChange);
    return () => window.removeEventListener('teqverse-preview-plan-changed', handlePlanChange);
  }, [license]);

  const canBulkExport = hasFeature('bulkExport', evaluatedPlan);
  const canSms = hasFeature('sms', evaluatedPlan);
  const canOcr = hasFeature('advancedDocumentProcessing', evaluatedPlan);

  const activeCount = countActiveStudents(apiStudents);
  const planLimit = license.studentLimit || 50000;
  const isLimitReached = false; // Unrestricted admissions capacity

  // Safe Deletion & Restore Confirmation State
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);
  const [isDeletingStudent, setIsDeletingStudent] = useState<boolean>(false);
  const [studentToPurge, setStudentToPurge] = useState<Student | null>(null);
  const [isPurgingStudent, setIsPurgingStudent] = useState<boolean>(false);
  const [deleteNotification, setDeleteNotification] = useState<{
    type: 'success' | 'error';
    message: string;
    undoStudentId?: string;
  } | null>(null);

  const toggleSelectAll = () => {
    if (selectedStudentIds.length === filteredStudents.length) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(filteredStudents.map(s => s.id));
    }
  };

  const toggleSelectStudent = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedStudentIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleOpenBulkSms = (template: 'Fee Reminder' | 'Custom Announcement') => {
    const targets = apiStudents.filter(s => selectedStudentIds.includes(s.id));
    if (targets.length === 0) {
      alert('Please select one or more students using the checkboxes first.');
      return;
    }
    setSmsTargetStudents(targets);
    setSmsInitialTemplate(template);
    setIsCommunicationModalOpen(true);
  };

  const handleOpenSingleSms = (student: Student, e: React.MouseEvent) => {
    e.stopPropagation();
    setSmsTargetStudents([student]);
    setSmsInitialTemplate('Fee Reminder');
    setIsCommunicationModalOpen(true);
  };

  // Global event listener to open Add Student via shortcuts & Voice dictation
  React.useEffect(() => {
    const handleOpenAdd = () => setIsFullScreenApplicationOpen(true);
    const handleVoiceDataEntry = (e: CustomEvent) => {
      setIsFullScreenApplicationOpen(true);
      if (e.detail) {
        const d = e.detail;
        let fName = '';
        let lName = '';
        if (d.name) {
          const parts = d.name.trim().split(/\s+/);
          fName = parts[0] || '';
          lName = parts.slice(1).join(' ') || '';
        }
        setNewStudent(prev => ({
          ...prev,
          firstName: fName || prev.firstName,
          lastName: lName || prev.lastName,
          classGrade: d.classGrade || prev.classGrade,
          section: d.section || prev.section,
          parentPhone: d.phone || prev.parentPhone
        }));
      }
    };

    window.addEventListener('open-add-student', handleOpenAdd as EventListener);
    window.addEventListener('voice-data-entry-student', handleVoiceDataEntry as EventListener);
    return () => {
      window.removeEventListener('open-add-student', handleOpenAdd as EventListener);
      window.removeEventListener('voice-data-entry-student', handleVoiceDataEntry as EventListener);
    };
  }, []);

  // Available sections based on selected class
  const currentClassObj = store.classes.find(c => c.name === classFilter);
  const availableSections = currentClassObj
    ? currentClassObj.sections
    : Array.from(new Set(apiStudents.map(s => s.section))).filter(Boolean).sort();

  // New Student Form State
  const [newStudent, setNewStudent] = useState<Partial<Student>>({
    admissionNo: `TV-2026-${String(apiStudents.length + 101).padStart(4, '0')}`,
    studentId: `STU${apiStudents.length + 1001}`,
    rollNo: '10A-05',
    firstName: '',
    lastName: '',
    dob: '2011-05-15',
    gender: 'Male',
    bloodGroup: 'B+',
    address: '',
    city: store.profile.city,
    state: store.profile.state,
    pincode: store.profile.pincode,
    fatherName: '',
    motherName: '',
    parentPhone: '',
    parentEmail: '',
    emergencyContact: '',
    classGrade: 'Grade 10',
    section: 'A',
    commuteType: 'Day Scholar (Own Transport)',
    transportOpted: false,
    status: 'Active'
  });

  // Debounced search term for high-performance instant filtering (>1000 records)
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');

  React.useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 200);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  // Pre-calculated lowercased search index for sub-millisecond filtering across large student rosters
  const indexedStudentList = React.useMemo(() => {
    return apiStudents.map(s => {
      const searchKey = [
        s.firstName,
        s.middleName,
        s.lastName,
        s.admissionNo,
        s.studentId,
        s.rollNo !== undefined && s.rollNo !== null ? String(s.rollNo) : '',
        s.fatherName,
        s.motherName,
        s.parentName,
        s.parentPhone,
        s.parentEmail,
        s.aadhaarNo,
        s.classGrade,
        s.section,
        s.commuteType
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return {
        student: s,
        searchKey
      };
    });
  }, [apiStudents]);

  const filteredStudents = React.useMemo(() => {
    const qLower = (debouncedSearchTerm || '').trim().toLowerCase();
    const hasSearch = qLower.length > 0;

    return indexedStudentList
      .filter(({ student: s, searchKey }) => {
        const matchesDeleted = activeTab === 'trash' ? Boolean(s.isDeleted) : !s.isDeleted;
        if (!matchesDeleted) return false;

        if (hasSearch && !searchKey.includes(qLower)) {
          return false;
        }

        if (classFilter !== 'All' && s.classGrade !== classFilter) return false;
        if (sectionFilter !== 'All' && s.section !== sectionFilter) return false;
        if (statusFilter !== 'All' && s.status !== statusFilter) return false;

        const isHostel = s.commuteType === 'Hosteler';
        if (residencyFilter === 'Hosteler' && !isHostel) return false;
        if (residencyFilter === 'Day Scholar' && isHostel) return false;

        return true;
      })
      .map(item => item.student);
  }, [indexedStudentList, debouncedSearchTerm, classFilter, sectionFilter, statusFilter, residencyFilter, activeTab]);

  // Table Column Sorting State
  type StudentSortField = 'name' | 'admissionNo' | 'classGrade' | 'parentName' | 'commuteType' | 'status';
  const [sortField, setSortField] = useState<StudentSortField>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const handleSort = (field: StudentSortField) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const sortedStudents = React.useMemo(() => {
    return [...filteredStudents].sort((a, b) => {
      let valA = '';
      let valB = '';

      if (sortField === 'name') {
        valA = `${a.firstName || ''} ${a.lastName || ''}`.toLowerCase();
        valB = `${b.firstName || ''} ${b.lastName || ''}`.toLowerCase();
      } else if (sortField === 'admissionNo') {
        valA = (a.admissionNo || a.studentId || '').toLowerCase();
        valB = (b.admissionNo || b.studentId || '').toLowerCase();
      } else if (sortField === 'classGrade') {
        valA = `${a.classGrade || ''} ${a.section || ''}`.toLowerCase();
        valB = `${b.classGrade || ''} ${b.section || ''}`.toLowerCase();
      } else if (sortField === 'parentName') {
        valA = (a.fatherName || a.parentPhone || '').toLowerCase();
        valB = (b.fatherName || b.parentPhone || '').toLowerCase();
      } else if (sortField === 'commuteType') {
        valA = (a.commuteType || '').toLowerCase();
        valB = (b.commuteType || '').toLowerCase();
      } else if (sortField === 'status') {
        valA = (a.status || '').toLowerCase();
        valB = (b.status || '').toLowerCase();
      }

      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredStudents, sortField, sortOrder]);

  const studentColumns: DataTableColumn<Student>[] = React.useMemo(() => [
    {
      key: 'name',
      header: 'STUDENT NAME',
      sortable: true,
      sortValue: s => `${s.firstName || ''} ${s.lastName || ''}`.trim(),
      render: (student) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-sky-500 to-blue-600 text-white font-bold flex items-center justify-center text-xs shrink-0 overflow-hidden">
            {student.photoUrl ? (
              <img src={student.photoUrl} alt={student.firstName || 'Student'} className="w-full h-full object-cover" />
            ) : (
              <span>{student?.firstName?.[0] || student?.lastName?.[0] || 'S'}</span>
            )}
          </div>
          <div>
            <div className="font-bold text-slate-900 dark:text-slate-100">
              {student.firstName || ''} {student.lastName || ''}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <span>Roll: {student.rollNo || '—'}</span>
              <span className="text-amber-600 dark:text-amber-400 flex items-center gap-0.5">
                <Droplet className="w-2.5 h-2.5" />
                {student.bloodGroup || '—'}
              </span>
            </div>
          </div>
        </div>
      )
    },
    {
      key: 'admissionNo',
      header: 'ADM / STUDENT ID',
      sortable: true,
      sortValue: s => s.admissionNo || s.studentId || '',
      render: (student) => (
        <div>
          <div className="font-mono text-slate-800 dark:text-slate-200">{student.admissionNo}</div>
          <div className="text-[10px] text-slate-500 font-mono">{student.studentId}</div>
        </div>
      )
    },
    {
      key: 'classGrade',
      header: 'CLASS & SECTION',
      sortable: true,
      sortValue: s => `${s.classGrade || ''} ${s.section || ''}`.trim(),
      render: (student) => (
        <div>
          <div className="font-semibold text-slate-800 dark:text-slate-200">{student.classGrade}</div>
          <div className="text-[11px] text-sky-600 dark:text-sky-400 font-bold">Section {student.section || 'A'}</div>
        </div>
      )
    },
    {
      key: 'parentName',
      header: 'PARENT & CONTACT',
      sortable: true,
      sortValue: s => s.fatherName || s.parentPhone || '',
      render: (student) => (
        <div>
          <div className="text-slate-800 dark:text-slate-200 font-medium">{student.fatherName}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
            <Phone className="w-3 h-3 text-slate-400 dark:text-slate-500" />
            {student.parentPhone}
          </div>
        </div>
      )
    },
    {
      key: 'commuteType',
      header: 'DAY SCHOLAR / HOSTEL',
      sortable: true,
      sortValue: s => s.commuteType || '',
      render: (student) => {
        const isHosteler = student.commuteType === 'Hosteler';
        return isHosteler ? (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
            <Home className="w-3 h-3" />
            <span>Hosteler</span>
            {student.hostelRoomNo && <span className="text-[10px] opacity-80">({student.hostelRoomNo})</span>}
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
            <Navigation className="w-3 h-3" />
            <span>Day Scholar</span>
            {student.transportOpted && student.busRouteNo && (
              <span className="text-[10px] text-sky-600 font-mono">({student.busRouteNo})</span>
            )}
          </div>
        );
      }
    },
    {
      key: 'status',
      header: 'STATUS',
      sortable: true,
      sortValue: s => s.status || '',
      render: (student) => (
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
            student.status === 'Active'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
              : student.status === 'TC Issued'
              ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
          }`}
        >
          {student.status}
        </span>
      )
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (student) => (
        <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
          {activeTab === 'trash' || student.isDeleted ? (
            <>
              <button
                type="button"
                onClick={() => handleRestoreStudent(student.id)}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer transition-all shadow-xs"
                title="Restore Student Record"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore</span>
              </button>
              <button
                type="button"
                onClick={() => setStudentToPurge(student)}
                className="p-1.5 rounded-lg border border-rose-300 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 text-xs font-semibold cursor-pointer"
                title="Permanently Purge Student"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <>
              <button
                onClick={(e) => {
                  if (!canSms) {
                    e.stopPropagation();
                    window.dispatchEvent(
                      new CustomEvent('open-feature-locked-modal', {
                        detail: {
                          featureKey: 'sms',
                          featureName: 'Direct SMS Gateway',
                          requiredPlan: 'PRO',
                          currentPlan: evaluatedPlan
                        }
                      })
                    );
                    return;
                  }
                  handleOpenSingleSms(student, e);
                }}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 text-xs font-semibold cursor-pointer relative"
                title={!canSms ? 'Direct SMS Gateway requires Professional (PRO) Plan' : `Send Instant SMS to Parent (${student.parentPhone})`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                {!canSms && (
                  <span className="absolute -top-1 -right-1 text-[8px] font-black px-1 py-0.2 rounded bg-amber-500 text-slate-950">
                    PRO
                  </span>
                )}
              </button>
              <button
                onClick={() => setEditingStudent(student)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-sky-600 text-xs font-semibold cursor-pointer"
                title="Modify Student Details"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setPrintableStudent(student)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                title="Print Student Dossier"
              >
                <Printer className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setIdCardStudent(student)}
                className="px-2 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold cursor-pointer"
                title="Generate Student ID Card"
              >
                ID CARD
              </button>
              {student.status === 'Active' && (
                <button
                  onClick={() => handleIssueTC(student.id)}
                  className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-[10px] font-bold cursor-pointer"
                  title="Issue Transfer Certificate"
                >
                  TC
                </button>
              )}
              <button
                type="button"
                onClick={() => setStudentToDelete(student)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-rose-50 text-rose-600 text-xs font-semibold cursor-pointer"
                title="Move to Trash"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      )
    }
  ], [activeTab]);

  const handleCreateStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudent.firstName || !newStudent.lastName) {
      alert('Please provide student first and last name.');
      return;
    }

    if (isLimitReached) {
      alert(
        `Active student capacity limit of ${planLimit} reached on your current license. Please upgrade plan to admit more active scholars or issue TC to outgoing students.`
      );
      onOpenLicense();
      return;
    }

    const commute = newStudent.commuteType || 'Day Scholar (Own Transport)';
    const created: Student = {
      id: `std-${Date.now()}`,
      admissionNo: newStudent.admissionNo || `TV-${Date.now()}`,
      studentId: newStudent.studentId || `STU${Date.now()}`,
      rollNo: newStudent.rollNo || '01',
      firstName: newStudent.firstName || '',
      lastName: newStudent.lastName || '',
      dob: newStudent.dob || '2011-01-01',
      gender: newStudent.gender as any,
      bloodGroup: newStudent.bloodGroup || 'O+',
      address: newStudent.address || '',
      city: newStudent.city || store.profile.city,
      state: newStudent.state || store.profile.state,
      pincode: newStudent.pincode || store.profile.pincode,
      fatherName: newStudent.fatherName || '',
      motherName: newStudent.motherName || '',
      parentPhone: newStudent.parentPhone || '',
      parentEmail: newStudent.parentEmail || '',
      emergencyContact: newStudent.emergencyContact || '',
      classGrade: newStudent.classGrade || 'Grade 10',
      section: newStudent.section || 'A',
      admissionDate: new Date().toISOString().split('T')[0],
      academicYear: store.profile.academicYear,
      status: (newStudent.status as StudentStatus) || 'Active',
      commuteType: commute,
      transportOpted: commute === 'Day Scholar (Bus)',
      busRoute: commute === 'Day Scholar (Bus)' ? (newStudent.busRoute || 'Route 04') : undefined,
      busRouteNo: commute === 'Day Scholar (Bus)' ? (newStudent.busRouteNo || 'Route 04') : undefined,
      busStop: commute === 'Day Scholar (Bus)' ? (newStudent.busStop || 'Main Gate') : undefined,
      hostelBlock: commute === 'Hosteler' ? (newStudent.hostelBlock || '') : undefined,
      hostelRoomNo: commute === 'Hosteler' ? (newStudent.hostelRoomNo || '101') : undefined,
      hostelBedNo: commute === 'Hosteler' ? (newStudent.hostelBedNo || 'Bed 1') : undefined
    };

    onUpdateStore(prev => ({
      ...prev,
      students: [created, ...prev.students]
    }));

    recordAuditLog(
      store,
      onUpdateStore,
      'usr-admin',
      'Super Admin',
      'Super Admin',
      'CREATE',
      'students',
      created.id,
      `${created.firstName} ${created.lastName}`,
      null,
      created,
      false
    );

    setIsFullScreenApplicationOpen(false);
  };

  const handleUpdateStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;

    const oldStudent = apiStudents.find(s => s.id === editingStudent.id);

    onUpdateStore(prev => ({
      ...prev,
      students: prev.students.map(s => (s.id === editingStudent.id ? editingStudent : s))
    }));

    recordAuditLog(
      store,
      onUpdateStore,
      'usr-admin',
      'Super Admin',
      'Super Admin',
      'UPDATE',
      'students',
      editingStudent.id,
      `${editingStudent.firstName} ${editingStudent.lastName}`,
      oldStudent,
      editingStudent,
      false
    );

    setEditingStudent(null);
  };

  const handleIssueTC = async (studentId: string) => {
    const student = apiStudents.find(s => s.id === studentId);
    if (!student) return;
    if (!window.confirm('Issue Transfer Certificate (TC) to this student? The student will be marked as "TC Issued".')) return;

    const response = await apiClient.put(`/api/v1/students/${studentId}`, { status: 'TC Issued' });
    if (response.status !== 200 || !response.data?.student) {
      setDeleteNotification({
        type: 'error',
        message: response.error || 'Transfer Certificate status was not saved. Please try again.'
      });
      return;
    }

    await refreshStudentsFromApi();
    recordAuditLog(
      store, onUpdateStore, 'usr-admin', 'Super Admin', currentRole,
      'UPDATE', 'students', studentId,
      `${student.firstName} ${student.lastName}`,
      student, { ...student, status: 'TC Issued' }, false
    );
  };

  const handleDeleteStudent = (studentId: string) => {
    const student = apiStudents.find(s => s.id === studentId);
    if (!student) return;
    setStudentToDelete(student);
  };

  const handleConfirmDeleteStudent = async () => {
    if (!studentToDelete) return;
    setIsDeletingStudent(true);
    setDeleteNotification(null);

    const target = studentToDelete;

    try {
      // 1. Authenticated server soft-delete request
      const res = await apiClient.delete(`/api/v1/students/${target.id}`);
      if (res.status === 200 || res.status === 204 || res.data?.success) {
        // Refresh the authoritative roster; do not mutate a local student snapshot.
        await refreshStudentsFromApi();

        // Record audit log
        recordAuditLog(
          store,
          onUpdateStore,
          'usr-admin',
          'Super Admin',
          currentRole,
          'DELETE',
          'students',
          target.id,
          `${target.firstName} ${target.lastName}`,
          target,
          { ...target, isDeleted: true, deletedAt: new Date().toISOString() },
          true
        );

        if (selectedStudent?.id === target.id) setSelectedStudent(null);
        setStudentToDelete(null);
        setDeleteNotification({
          type: 'success',
          message: `${target.firstName} ${target.lastName} was moved to Trash. You can restore them anytime from the Trash tab.`,
          undoStudentId: target.id
        });
      } else {
        setDeleteNotification({
          type: 'error',
          message: res.error || 'Failed to soft-delete student on authoritative server. Please check your network connection.'
        });
      }
    } catch (err: any) {
      setDeleteNotification({
        type: 'error',
        message: err.message || 'An unexpected error occurred while moving student to Trash.'
      });
    } finally {
      setIsDeletingStudent(false);
    }
  };

  const handleRestoreStudent = async (studentId: string) => {
    const student = apiStudents.find(s => s.id === studentId);
    if (!student) return;
    setDeleteNotification(null);

    try {
      const res = await apiClient.post(`/api/v1/students/${studentId}/restore`);
      if (res.status === 200 || res.status === 204 || res.data?.success) {
        await refreshStudentsFromApi();

        recordAuditLog(
          store,
          onUpdateStore,
          'usr-admin',
          'Super Admin',
          currentRole,
          'RESTORE',
          'students',
          student.id,
          `${student.firstName} ${student.lastName}`,
          null,
          student,
          false
        );

        setDeleteNotification({
          type: 'success',
          message: `${student.firstName} ${student.lastName} was restored successfully to active enrollment.`
        });
      } else {
        setDeleteNotification({
          type: 'error',
          message: res.error || 'Failed to restore student from authoritative server.'
        });
      }
    } catch (err: any) {
      setDeleteNotification({
        type: 'error',
        message: err.message || 'Failed to restore student.'
      });
    }
  };

  const handlePermanentPurgeStudent = (studentId: string) => {
    const student = apiStudents.find(s => s.id === studentId);
    if (!student) return;
    setStudentToPurge(student);
  };

  const handleConfirmPurgeStudent = async () => {
    if (!studentToPurge) return;
    setIsPurgingStudent(true);
    setDeleteNotification(null);

    const target = studentToPurge;
    try {
      const res = await apiClient.delete(`/api/v1/students/${target.id}?permanent=true`);
      if (res.status === 200 || res.status === 204 || res.data?.success) {
        await refreshStudentsFromApi();

        recordAuditLog(
          store,
          onUpdateStore,
          'usr-admin',
          'Super Admin',
          currentRole,
          'PERMANENT_PURGE',
          'students',
          target.id,
          `${target.firstName} ${target.lastName}`,
          target,
          null,
          true
        );

        if (selectedStudent?.id === target.id) setSelectedStudent(null);
        setStudentToPurge(null);
        setDeleteNotification({
          type: 'success',
          message: `${target.firstName} ${target.lastName} was permanently purged from the database.`
        });
      } else {
        setDeleteNotification({
          type: 'error',
          message: res.error || 'Failed to permanently purge student.'
        });
      }
    } catch (err: any) {
      setDeleteNotification({
        type: 'error',
        message: err.message || 'Error occurred while permanently purging student.'
      });
    } finally {
      setIsPurgingStudent(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedStudentIds.length === 0) return;
    const ids = [...selectedStudentIds];
    if (!window.confirm(`Move ${ids.length} selected students to Trash?`)) return;

    const results = await Promise.all(ids.map(async id => {
      const response = await apiClient.delete(`/api/v1/students/${encodeURIComponent(id)}`);
      return { id, ok: response.status === 200 && Boolean(response.data?.success), error: response.error };
    }));
    const succeeded = results.filter(result => result.ok).map(result => result.id);
    if (succeeded.length > 0) {
      await refreshStudentsFromApi();
    }
    const failed = results.length - succeeded.length;
    setSelectedStudentIds(failed ? results.filter(result => !result.ok).map(result => result.id) : []);
    setDeleteNotification({
      type: failed ? 'error' : 'success',
      message: failed
        ? `${succeeded.length} students moved to Trash; ${failed} failed. Failed records remain selected. ${results.find(result => !result.ok)?.error || ''}`
        : `${succeeded.length} students moved to Trash successfully.`
    });
  };

  const handleBulkRestore = async () => {
    if (selectedStudentIds.length === 0) return;
    const ids = [...selectedStudentIds];
    const results = await Promise.all(ids.map(async id => {
      const response = await apiClient.post(`/api/v1/students/${encodeURIComponent(id)}/restore`);
      return { id, ok: response.status === 200 && Boolean(response.data?.success), error: response.error };
    }));
    const succeeded = results.filter(result => result.ok).map(result => result.id);
    if (succeeded.length > 0) {
      await refreshStudentsFromApi();
    }
    const failed = results.length - succeeded.length;
    setSelectedStudentIds(failed ? results.filter(result => !result.ok).map(result => result.id) : []);
    setDeleteNotification({
      type: failed ? 'error' : 'success',
      message: failed
        ? `${succeeded.length} students restored; ${failed} failed. Failed records remain selected. ${results.find(result => !result.ok)?.error || ''}`
        : `${succeeded.length} students restored successfully.`
    });
  };

  const handleBulkPurge = async () => {
    const ids = [...selectedStudentIds];
    if (ids.length === 0 || !window.confirm(`Permanently purge ${ids.length} students from the database? This cannot be undone.`)) return;
    const results = await Promise.all(ids.map(async id => {
      const response = await apiClient.delete(`/api/v1/students/${encodeURIComponent(id)}?permanent=true`);
      return { id, ok: response.status === 200 && Boolean(response.data?.success), error: response.error };
    }));
    const succeeded = results.filter(result => result.ok).map(result => result.id);
    if (succeeded.length > 0) {
      await refreshStudentsFromApi();
      if (selectedStudent && succeeded.includes(selectedStudent.id)) setSelectedStudent(null);
    }
    const failed = results.length - succeeded.length;
    setSelectedStudentIds(failed ? results.filter(result => !result.ok).map(result => result.id) : []);
    setDeleteNotification({
      type: failed ? 'error' : 'success',
      message: failed
        ? `${succeeded.length} students permanently deleted; ${failed} failed. Failed records remain selected. ${results.find(result => !result.ok)?.error || ''}`
        : `${succeeded.length} students permanently deleted from the server.`
    });
  };

  const getExportList = (mode: 'selected' | 'filtered' | 'all' | boolean) => {
    if (mode === 'selected' || (typeof mode === 'boolean' && mode && selectedStudentIds.length > 0)) {
      const selectedList = apiStudents.filter(s => selectedStudentIds.includes(s.id));
      if (selectedList.length > 0) return selectedList;
    }
    if (mode === 'filtered' || mode === true) return filteredStudents;
    return apiStudents;
  };

  const handleExportCsv = (mode: 'selected' | 'filtered' | 'all' | boolean = 'filtered') => {
    const list = getExportList(mode);
    if (list.length === 0) {
      alert('No student records selected or matching query to export.');
      return;
    }

    const rows = list.map(s => ({
      'Admission No': s.admissionNo,
      'Student ID': s.studentId,
      'Roll No': s.rollNo || '',
      'First Name': s.firstName,
      'Last Name': s.lastName,
      'Class': s.classGrade,
      'Section': s.section || 'A',
      'Gender': s.gender,
      'Date of Birth': s.dob,
      'Blood Group': s.bloodGroup || '',
      'Father Name': s.fatherName || '',
      'Mother Name': s.motherName || '',
      'Parent Phone': s.parentPhone || '',
      'Parent Email': s.parentEmail || '',
      'Emergency Contact': s.emergencyContact || '',
      'Address': s.address || '',
      'City': s.city || '',
      'State': s.state || '',
      'Pincode': s.pincode || '',
      'Commute Type': s.commuteType || '',
      'Transport Opted': s.transportOpted ? 'Yes' : 'No',
      'Bus Route': s.busRouteNo || '',
      'Hostel Room': s.hostelRoomNo || '',
      'Hostel Bed': s.hostelBedNo || '',
      'Status': s.status,
      'Admission Date': s.admissionDate,
      'Academic Year': s.academicYear || ''
    }));

    const dateStr = new Date().toISOString().split('T')[0];
    const modeLabel = typeof mode === 'string' ? mode : mode ? 'Filtered' : 'Full';
    const filename = `TEQVERSE_Students_${modeLabel}_${dateStr}.csv`;

    exportToCsv(rows, filename);

    setIsExportDropdownOpen(false);
    setExportBanner({
      msg: `Exported ${list.length} student records as CSV (${filename})`,
      type: 'success'
    });
    setTimeout(() => setExportBanner(null), 4000);
  };

  const handleExportExcel = async (mode: 'selected' | 'filtered' | 'all' = 'filtered') => {
    const list = getExportList(mode);
    if (list.length === 0) {
      alert('No student records selected or matching query to export.');
      return;
    }

    const rows = list.map(s => ({
      'Admission No': s.admissionNo,
      'Student ID': s.studentId,
      'Roll No': s.rollNo || '',
      'First Name': s.firstName,
      'Last Name': s.lastName,
      'Class': s.classGrade,
      'Section': s.section,
      'Gender': s.gender,
      'Date of Birth': s.dob,
      'Blood Group': s.bloodGroup || '',
      'Father Name': s.fatherName || '',
      'Mother Name': s.motherName || '',
      'Parent Phone': s.parentPhone,
      'Parent Email': s.parentEmail || '',
      'Address': s.address || '',
      'Residency': s.commuteType,
      'Status': s.status
    }));

    const XLSX = await import('xlsx');
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Scholars');
    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `TEQVERSE_Students_${mode}_${dateStr}.xlsx`;
    XLSX.writeFile(wb, filename);

    setIsExportDropdownOpen(false);
    setExportBanner({
      msg: `Exported ${list.length} student records as Excel (${filename})`,
      type: 'success'
    });
    setTimeout(() => setExportBanner(null), 4000);
  };

  const handleExportPdf = (mode: 'selected' | 'filtered' | 'all' | boolean = 'filtered') => {
    const list = getExportList(mode);
    if (list.length === 0) {
      alert('No student records selected or matching query to export.');
      return;
    }

    const modeLabel = typeof mode === 'string' ? mode : mode ? 'Filtered' : 'Full';
    const filterDesc = mode === 'selected'
      ? `Selected ${list.length} Scholars`
      : `Class: ${classFilter}, Sec: ${sectionFilter}, Status: ${statusFilter}, Residency: ${residencyFilter}${searchTerm ? `, Search: "${searchTerm}"` : ''}`;

    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `TEQVERSE_Students_${modeLabel}_${dateStr}.pdf`;

    const success = generateStudentDirectoryPdf({
      title: `Student Directory - ${modeLabel} (${list.length} Scholars)`,
      filterSummary: filterDesc,
      schoolProfile: store.profile,
      students: list,
      filename: filename
    });

    setIsExportDropdownOpen(false);
    if (success) {
      setExportBanner({
        msg: `Generated official PDF roster for ${list.length} scholars (${filename})`,
        type: 'success'
      });
      setTimeout(() => setExportBanner(null), 4000);
    }
  };

  const handlePrintSelected = () => {
    if (selectedStudentIds.length === 0) {
      alert('Please select at least one student checkbox to print.');
      return;
    }
    window.print();
  };

  const handleSaveDocument = async (studentId: string, doc: StudentDocument) => {
    // The scanner calls this only after the document API confirms the durable upload.
    onUpdateStore(prev => ({
      ...prev,
      students: prev.students.map(s => s.id !== studentId ? s : {
        ...s,
        documents: [doc, ...(s.documents || []).filter(existing => existing.id !== doc.id)]
      })
    }));

    setApiStudents(prev => prev.map(s => s.id !== studentId ? s : {
      ...s,
      documents: [doc, ...(s.documents || []).filter(existing => existing.id !== doc.id)]
    }));
    setSelectedStudent(prev => prev?.id === studentId
      ? { ...prev, documents: [doc, ...(prev.documents || []).filter(existing => existing.id !== doc.id)] }
      : prev);

    setExportBanner({
      msg: `Document "${doc.title}" (${doc.category}) uploaded to the secure student document vault.`,
      type: 'success'
    });
    setTimeout(() => setExportBanner(null), 4500);
  };

  const handlePreviewDocument = async (doc: StudentDocument, studentName: string) => {
    try {
      const response = await apiClient.get<{ signedUrl?: string }>(
        `/api/v1/documents/${encodeURIComponent(doc.id)}/signed-url?expiresIn=3600`
      );
      const signedUrl = response.data?.signedUrl;
      if (response.status !== 200 || !signedUrl) {
        throw new Error(response.error || 'Unable to generate a secure preview link.');
      }
      const fullUrl = signedUrl.startsWith('http') ? signedUrl : `${apiClient.getBaseUrl()}${signedUrl}`;
      setPreviewingDocument({
        doc: { ...doc, url: fullUrl, downloadUrl: fullUrl },
        studentName
      });
    } catch (error: any) {
      setExportBanner({ msg: error?.message || 'Unable to open this document. Please retry.', type: 'error' });
      setTimeout(() => setExportBanner(null), 5000);
    }
  };

  const handleDeleteDocument = async (studentId: string, docId: string) => {
    if (!window.confirm('Are you sure you want to delete this digitized document?')) return;
    try {
      const response = await apiClient.delete(`/api/v1/documents/${encodeURIComponent(docId)}`);
      if (response.status < 200 || response.status >= 300) {
        throw new Error(response.error || 'The server did not confirm document deletion.');
      }

      onUpdateStore(prev => ({
        ...prev,
        students: prev.students.map(s => s.id !== studentId ? s : {
          ...s,
          documents: (s.documents || []).filter(d => d.id !== docId)
        })
      }));
      setApiStudents(prev => prev.map(s => s.id !== studentId ? s : {
        ...s,
        documents: (s.documents || []).filter(d => d.id !== docId)
      }));
      setSelectedStudent(prev => prev?.id === studentId
        ? { ...prev, documents: (prev.documents || []).filter(d => d.id !== docId) }
        : prev);
    } catch (error: any) {
      setExportBanner({ msg: error?.message || 'Document deletion failed. The document was not removed.', type: 'error' });
      setTimeout(() => setExportBanner(null), 5000);
    }
  };

  if (isFullScreenApplicationOpen || editingStudent) {
    const targetEditStudent = editingStudent;
    return (
      <AdmissionApplicationForm
        store={apiStore}
        initialStudent={targetEditStudent}
        onBack={() => {
          setIsFullScreenApplicationOpen(false);
          setEditingStudent(null);
        }}
        onSaveStudent={async (savedStudent) => {
          if (targetEditStudent) {
            const oldStudent = apiStudents.find(s => s.id === savedStudent.id);
            let finalStudent = {
              ...savedStudent,
              version: ((oldStudent as any)?.version || 1) + 1
            };
            try {
              const res = await apiClient.put(`/api/v1/students/${savedStudent.id}`, finalStudent);
              if (res.status !== 200 || !res.data?.student) {
                setExportBanner({ msg: res.error || 'Student update failed. No changes were saved.', type: 'error' });
                throw new Error(res.error || 'Student update failed. No changes were saved.');
              }
              finalStudent = {
                ...finalStudent,
                ...res.data.student,
                version: res.data.student.version || finalStudent.version
              };
            } catch (e) {
              console.error('[StudentsView] Student update was not saved:', e);
              setExportBanner({ msg: (e as Error)?.message || 'Student update failed. No local changes were applied.', type: 'error' });
              throw e;
            }

            await refreshStudentsFromApi();

            recordAuditLog(
              store,
              onUpdateStore,
              'usr-admin',
              'Super Admin',
              currentRole,
              'UPDATE',
              'students',
              finalStudent.id,
              `${finalStudent.firstName} ${finalStudent.lastName}`,
              oldStudent,
              finalStudent,
              false
            );

            setEditingStudent(null);
            setExportBanner({
              msg: `Scholar dossier for ${finalStudent.firstName} ${finalStudent.lastName} (${finalStudent.admissionNo}) updated across all sections.`,
              type: 'success'
            });
            setTimeout(() => setExportBanner(null), 4000);
          } else {
            let finalCreated = { ...savedStudent, version: 1 };
            try {
              const res = await apiClient.post('/api/v1/students', finalCreated);
              if ((res.status !== 200 && res.status !== 201) || !res.data?.student) {
                setExportBanner({ msg: res.error || 'Student creation failed. No record was saved.', type: 'error' });
                throw new Error(res.error || 'Student creation failed. No record was saved.');
              }
              finalCreated = {
                ...finalCreated,
                ...res.data.student,
                version: res.data.student.version || 1
              };
            } catch (e) {
              console.error('[StudentsView] Student creation was not saved:', e);
              setExportBanner({ msg: (e as Error)?.message || 'Student creation failed. No local changes were applied.', type: 'error' });
              throw e;
            }
            await refreshStudentsFromApi();
            setIsFullScreenApplicationOpen(false);
          }
        }}
        onViewStudent={(student) => {
          setIsFullScreenApplicationOpen(false);
          setEditingStudent(null);
          setSelectedStudent(student);
        }}
      />
    );
  }

  return (
    <>
      {(studentsLoading || studentsLoadError) && (
        <div className={`mx-4 mt-3 rounded-xl border px-4 py-3 text-xs font-semibold ${studentsLoadError ? 'border-rose-300 bg-rose-50 text-rose-700' : 'border-sky-200 bg-sky-50 text-sky-700'}`} role="status">
          {studentsLoadError ? `Student data unavailable: ${studentsLoadError}` : 'Loading students from the school server…'}
        </div>
      )}
      {!studentsLoading && studentsLoadError && (
        <div className="mx-4 mt-2 flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300" role="alert">
          <span>The directory could not refresh. Existing records are preserved on screen; retry when the server is available.</span>
          <button type="button" onClick={() => { setStudentsLoading(true); void refreshStudentsFromApi().finally(() => setStudentsLoading(false)); }} className="shrink-0 rounded-lg border border-rose-300 px-3 py-1.5 font-bold hover:bg-rose-50 dark:hover:bg-rose-950/40">Retry</button>
        </div>
      )}
      <div>
    <div className="tv-module-page tv-module-students space-y-5">
      {/* Header & Plan Meter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2.5 font-['Outfit']">
            <ModuleIcon name="students" size="sm" />
            <span>Students Directory & Biographical Records</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Manage comprehensive scholar lifecycle records, section allotments, and Day Scholar / Hosteler status.
          </p>
        </div>

        {/* Active Student Quota Box & Export Action Bar */}
        <div className="flex flex-col items-start gap-3">
          <div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Active Scholars:{' '}
              <span className="text-sky-600 dark:text-sky-400 font-extrabold">
                {activeCount} / {planLimit.toLocaleString()}
              </span>
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {filteredStudents.length !== apiStudents.length ? (
                <span className="text-sky-600 dark:text-sky-400 font-semibold">
                  Showing {filteredStudents.length} of {apiStudents.length} filtered
                </span>
              ) : (
                'Alumni & TC issued records do not count against limits.'
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsFullScreenApplicationOpen(true)}
            disabled={isLimitReached}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-sky-500/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Student
          </button>
          <details className="w-full">
            <summary className="list-none cursor-pointer inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-500">
              <ChevronDown className="w-4 h-4" />
              More tools
              <span className="text-[10px] text-slate-400">Import, export, notify, promotion, scanning and reports</span>
            </summary>
            <div className="mt-2 flex items-center gap-2 relative flex-wrap">
            {/* Standardized Print Report Button */}
            <PrintReportButton
              onClick={() => window.print()}
              label="Print Report"
              tooltip="Print official student demographics & roster report (browser print dialog)"
              variant="outline"
            />

            {/* Direct CSV / PDF Export Dropdown */}
            <div className="relative">
              <button
                onClick={() => {
                  if (!canBulkExport) {
                    window.dispatchEvent(
                      new CustomEvent('open-feature-locked-modal', {
                        detail: {
                          featureKey: 'bulkExport',
                          featureName: 'Bulk Excel & CSV Exports',
                          requiredPlan: 'PRO',
                          currentPlan: evaluatedPlan
                        }
                      })
                    );
                    return;
                  }
                  setIsExportDropdownOpen(!isExportDropdownOpen);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-sm cursor-pointer transition-all"
                title="Download CSV or PDF student roster"
              >
                <Download className="w-4 h-4" />
                <span>Export Directory</span>
                {!canBulkExport ? (
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    🔒 PRO
                  </span>
                ) : (
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExportDropdownOpen ? 'rotate-180' : ''}`} />
                )}
              </button>

              {isExportDropdownOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-2 z-50 text-xs space-y-2 animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="font-bold text-[11px] text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                      Export Options
                    </span>
                    <span className="text-[10px] text-sky-600 font-mono">
                      {filteredStudents.length} records
                    </span>
                  </div>

                  {/* CSV Export Section */}
                  <div className="space-y-1">
                    <div className="px-2.5 py-0.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                      <span>CSV Spreadsheet</span>
                    </div>
                    <button
                      onClick={() => handleExportCsv(true)}
                      className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <span className="font-medium">Filtered List ({filteredStudents.length})</span>
                      <span className="text-[10px] text-emerald-600 font-mono">.csv</span>
                    </button>
                    <button
                      onClick={() => handleExportCsv(false)}
                      className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <span className="font-medium">All Students ({apiStudents.length})</span>
                      <span className="text-[10px] text-emerald-600 font-mono">.csv</span>
                    </button>
                  </div>

                  {/* PDF Export Section */}
                  <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <div className="px-2.5 py-0.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5 text-rose-500" />
                      <span>Official PDF Report</span>
                    </div>
                    <button
                      onClick={() => handleExportPdf(true)}
                      className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <span className="font-medium">Filtered Roster PDF ({filteredStudents.length})</span>
                      <span className="text-[10px] text-rose-600 font-mono">.pdf</span>
                    </button>
                    <button
                      onClick={() => handleExportPdf(false)}
                      className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <span className="font-medium">Complete Directory PDF ({apiStudents.length})</span>
                      <span className="text-[10px] text-rose-600 font-mono">.pdf</span>
                    </button>
                  </div>

                  {/* Bulk Import Templates Section */}
                  <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <div className="px-2.5 py-0.5 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                      <Download className="w-3.5 h-3.5 text-teal-500" />
                      <span>Import Sample Templates</span>
                    </div>
                    <button
                      onClick={() => {
                        downloadStudentCsvTemplate();
                        setIsExportDropdownOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center justify-between text-teal-700 dark:text-teal-300 transition-colors font-medium"
                    >
                      <span>Download Student CSV Template</span>
                      <span className="text-[10px] text-teal-600 font-mono">.csv</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => {
                if (!canSms) {
                  window.dispatchEvent(
                    new CustomEvent('open-feature-locked-modal', {
                      detail: {
                        featureKey: 'sms',
                        featureName: 'Bulk Notify Parents (SMS)',
                        requiredPlan: 'PRO',
                        currentPlan: evaluatedPlan
                      }
                    })
                  );
                  return;
                }
                setIsCommunicationModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-bold text-xs shadow-md shadow-teal-600/20 cursor-pointer transition-all"
              title="Send bulk SMS or Email notifications & fee reminders to parents"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Bulk Notify Parents</span>
              {!canSms && (
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  🔒 PRO
                </span>
              )}
            </button>

            <button
              onClick={() => setIsPromotionModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 text-white font-bold text-xs shadow-md shadow-indigo-600/20 cursor-pointer transition-all"
              title="Promote scholars to next academic grade level in batch"
            >
              <GraduationCap className="w-4 h-4" />
              <span>Bulk Promotion</span>
            </button>

            <button
              onClick={() => {
                if (!canOcr) {
                  window.dispatchEvent(
                    new CustomEvent('open-feature-locked-modal', {
                      detail: {
                        featureKey: 'advancedDocumentProcessing',
                        featureName: 'Universal OCR & Doc Intelligence',
                        requiredPlan: 'PREMIUM',
                        currentPlan: evaluatedPlan
                      }
                    })
                  );
                  return;
                }
                window.dispatchEvent(new CustomEvent('open-ocr-modal'));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
              title="Universal OCR: Extract Aadhaar, Marksheets, TC & auto-fill fields"
            >
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>Universal OCR</span>
              {!canOcr && (
                <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  🔒 PREMIUM
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setScannerTargetStudent(null);
                setIsScannerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shadow-md shadow-purple-600/20 cursor-pointer transition-all"
              title="Scan student birth certificates, TC, or national IDs with device camera"
            >
              <Camera className="w-4 h-4" />
              <span>Document Scanner</span>
            </button>

            <button
              onClick={() => setIsBiometricModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer transition-all"
              title="Biometric Fingerprint Scanner: Interface with external USB scanners for student gate attendance & enrollment"
            >
              <Fingerprint className="w-4 h-4 text-emerald-200 animate-pulse" />
              <span>Biometric Scanner</span>
            </button>

            <button
              onClick={() => setIsBulkWizardOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
              title="Guided CSV/Excel Import & Export Wizard with cell data validation"
            >
              <FileSpreadsheet className="w-4 h-4 text-sky-200" />
              <span>Bulk CSV/Excel Wizard</span>
            </button>

            <button
              onClick={() => setActiveTab('diagnostics')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white font-bold text-xs shadow-md cursor-pointer transition-all ${
                activeTab === 'diagnostics'
                  ? 'bg-amber-600 ring-2 ring-amber-400'
                  : 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 shadow-amber-600/20'
              }`}
              title="Launch Data Quality Diagnostic & Bulk Edit Tool"
            >
              <Wrench className="w-4 h-4 text-amber-200" />
              <span>Data Diagnostics</span>
              {missingMandatoryCount > 0 && (
                <span className="text-[10px] bg-rose-500 text-white font-black px-1.5 py-0.2 rounded-full">
                  {missingMandatoryCount}
                </span>
              )}
            </button>

            </div>
          </details>
        </div>
      </div>

      {/* Sub-Navigation Tabs: Directory vs Medical Records vs Diagnostics */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 flex-wrap">
        <button
          onClick={() => setActiveTab('directory')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
            activeTab === 'directory'
              ? 'bg-sky-600 text-white shadow-md shadow-sky-600/20'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Scholar Directory & Lifecycle</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
            activeTab === 'directory' ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
          }`}>
            {apiStudents.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('diagnostics')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
            activeTab === 'diagnostics'
              ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white shadow-md shadow-amber-600/20'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
          title="Data Quality Diagnostics & Spreadsheet Bulk Edit"
        >
          <ShieldAlert className="w-4 h-4 text-amber-500" />
          <span>Data Quality Diagnostics</span>
          {missingMandatoryCount > 0 ? (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeTab === 'diagnostics'
                ? 'bg-white text-amber-700'
                : 'bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 animate-pulse'
            }`}>
              {missingMandatoryCount} Incomplete
            </span>
          ) : (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              activeTab === 'diagnostics'
                ? 'bg-white text-emerald-700'
                : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
            }`}>
              100% Health
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('medical')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
            activeTab === 'medical'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/20'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <HeartPulse className="w-4 h-4" />
          <span>Health & Emergency Medical Records</span>
          {apiStudents.filter(s => s.hasMedicalAlert || (s.allergies && s.allergies.length > 0)).length > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-rose-500 text-white animate-pulse">
              {apiStudents.filter(s => s.hasMedicalAlert || (s.allergies && s.allergies.length > 0)).length} Alerts
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('behavior')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
            activeTab === 'behavior'
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Behavior &amp; Counseling</span>
        </button>

        <button
          onClick={() => setActiveTab('alumni')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
            activeTab === 'alumni'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>Alumni Network</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
            activeTab === 'alumni' ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
          }`}>
            {apiStudents.filter(s => s.status === 'Graduated' || s.status === 'TC Issued').length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('trash')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
            activeTab === 'trash'
              ? 'bg-amber-600 text-white shadow-md shadow-amber-600/20'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
          }`}
        >
          <RotateCcw className="w-4 h-4" />
          <span>Trash &amp; Deleted Archive</span>
          {apiStudents.filter(s => s.isDeleted).length > 0 && (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
              activeTab === 'trash' ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold'
            }`}>
              {apiStudents.filter(s => s.isDeleted).length}
            </span>
          )}
        </button>
      </div>

      {/* Export Success Notification Banner */}
      {exportBanner && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in duration-150">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{exportBanner.msg}</span>
          </div>
          <button
            onClick={() => setExportBanner(null)}
            className="p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded text-emerald-700 dark:text-emerald-300 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Delete / Restore Notification Toast Banner */}
      {deleteNotification && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 animate-in fade-in duration-150 ${
            deleteNotification.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {deleteNotification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span>{deleteNotification.message}</span>
          </div>
          <div className="flex items-center gap-2">
            {deleteNotification.undoStudentId && (
              <button
                type="button"
                onClick={() => {
                  const id = deleteNotification.undoStudentId!;
                  handleRestoreStudent(id);
                }}
                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold hover:bg-emerald-500 cursor-pointer flex items-center gap-1 shadow-xs"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Undo</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDeleteNotification(null)}
              className="p-1 hover:bg-slate-200 dark:hover:bg-slate-800 rounded text-slate-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main View Area: Medical Records, Behavior & Counseling, Alumni Network, OR Directory Table */}
      {activeTab === 'medical' ? (
        <StudentMedicalRecordsSection
          store={apiStore}
          onSelectStudent={setSelectedStudent}
        />
      ) : activeTab === 'behavior' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-indigo-500" />
              Log Merit, Counseling or Disciplinary Entry
            </h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!behaviorForm.title.trim()) return;
                const targetStu = apiStudents.find(s => s.id === behaviorForm.studentId) || apiStudents[0];
                if (!targetStu) return;
                const entry = {
                  id: `beh-${Date.now()}`,
                  studentId: targetStu.id,
                  studentName: `${targetStu.firstName} ${targetStu.lastName}`,
                  admissionNo: targetStu.admissionNo,
                  classGrade: targetStu.classGrade,
                  section: targetStu.section,
                  category: behaviorForm.category,
                  title: behaviorForm.title.trim(),
                  remarks: behaviorForm.remarks.trim(),
                  recordedBy: behaviorForm.recordedBy,
                  date: new Date().toISOString().split('T')[0]
                };
                onUpdateStore(prev => ({
                  ...prev,
                  studentBehaviorRecords: [entry, ...((prev as any).studentBehaviorRecords || [])]
                }));
                setBehaviorForm(prev => ({ ...prev, title: '', remarks: '' }));
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Select Scholar</label>
                <select
                  value={behaviorForm.studentId}
                  onChange={e => setBehaviorForm({ ...behaviorForm, studentId: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-semibold outline-none"
                >
                  {apiStudents.filter(s => !s.isDeleted).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.classGrade}-{s.section} • {s.admissionNo})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Record Type</label>
                <select
                  value={behaviorForm.category}
                  onChange={e => setBehaviorForm({ ...behaviorForm, category: e.target.value as any })}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-semibold outline-none"
                >
                  <option value="Merit / Commendation">Merit / Commendation</option>
                  <option value="Counseling Session">Counseling Session</option>
                  <option value="Disciplinary Notice">Disciplinary Notice</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Headline / Award / Incident Title *</label>
                <input
                  type="text"
                  required
                  value={behaviorForm.title}
                  onChange={e => setBehaviorForm({ ...behaviorForm, title: e.target.value })}
                  placeholder="e.g. Science Olympiad Gold Medalist / Career Counseling"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 dark:text-slate-400 mb-1">Counselor / Teacher Remarks</label>
                <textarea
                  rows={3}
                  value={behaviorForm.remarks}
                  onChange={e => setBehaviorForm({ ...behaviorForm, remarks: e.target.value })}
                  placeholder="Enter detailed observations, parent follow-up, or appreciation notes..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs cursor-pointer shadow-sm"
              >
                Save Behavior / Counseling Record
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Scholar Behavior, Merit &amp; Counseling Logbook
                </h3>
                <p className="text-xs text-slate-500">
                  Comprehensive tracking of student achievements, counseling sessions, and disciplinary actions.
                </p>
              </div>
            </div>
            <div className="space-y-2.5">
              {(!Array.isArray((store as any).studentBehaviorRecords) || (store as any).studentBehaviorRecords.length === 0) ? (
                <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                  No student conduct, merit, or counseling records logged yet.
                </div>
              ) : (
                ((store as any).studentBehaviorRecords as any[]).map((rec: any) => (
                  <div
                    key={rec.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            rec.category === 'Merit / Commendation'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                              : rec.category === 'Counseling Session'
                              ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20'
                              : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                          }`}
                        >
                          {rec.category}
                        </span>
                        <span className="text-xs font-bold text-slate-900 dark:text-white">{rec.title}</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{rec.remarks}</p>
                      <div className="text-[11px] text-slate-400">
                        Scholar: <strong>{rec.studentName}</strong> ({rec.classGrade}-{rec.section} • {rec.admissionNo}) • Logged by {rec.recordedBy} on {rec.date}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : activeTab === 'alumni' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-emerald-500" />
                TEQVERSE Alumni Network &amp; Graduated Scholars Registry
              </h3>
              <p className="text-xs text-slate-500">
                Track graduated batches, higher-education placements, and TC-issued alumni records.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Admission No</th>
                  <th className="px-4 py-3">Alumni Name</th>
                  <th className="px-4 py-3">Graduated Class</th>
                  <th className="px-4 py-3">Academic Batch</th>
                  <th className="px-4 py-3">Contact Phone</th>
                  <th className="px-4 py-3">Current Status</th>
                  <th className="px-4 py-3 text-right">Dossier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {apiStudents.filter(s => s.status === 'Graduated' || s.status === 'TC Issued' || s.status === 'Transferred').length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No scholars are currently marked as Graduated / Alumni. Use Bulk Promotion or edit a student status to &quot;Graduated&quot; to add them to the Alumni Network.
                    </td>
                  </tr>
                ) : (
                  apiStudents
                    .filter(s => s.status === 'Graduated' || s.status === 'TC Issued' || s.status === 'Transferred')
                    .map(alu => (
                      <tr key={alu.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-bold text-emerald-600">{alu.admissionNo}</td>
                        <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                          {alu.firstName} {alu.lastName}
                        </td>
                        <td className="px-4 py-3">{alu.classGrade} - {alu.section}</td>
                        <td className="px-4 py-3 font-mono">{alu.academicYear || store.profile.academicYear}</td>
                        <td className="px-4 py-3">{alu.parentPhone}</td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                            {alu.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => setSelectedStudent(alu)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer"
                          >
                            View Profile
                          </button>
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'diagnostics' ? (
        <StudentDataQualityDiagnosticView
          store={apiStore}
          onUpdateStore={onUpdateStore}
          currentRole={currentRole}
          onClose={() => setActiveTab('directory')}
        />
      ) : (
        <>
          {/* Filter and Search Bar with Section and Day Scholar / Hosteler Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-3.5 rounded-xl shadow-xs">
        <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
          <div className="relative w-full max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search student name, roll no, admission no..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:border-sky-500 outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Class Filter */}
          <select
            value={classFilter}
            onChange={e => {
              setClassFilter(e.target.value);
              setSectionFilter('All');
            }}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 font-medium outline-none cursor-pointer"
          >
            <option value="All">All Classes</option>
            {store.classes.map(c => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Section Filter */}
          <select
            value={sectionFilter}
            onChange={e => setSectionFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 font-medium outline-none cursor-pointer"
          >
            <option value="All">All Sections</option>
            {availableSections.map(sec => (
              <option key={sec} value={sec}>
                Section {sec}
              </option>
            ))}
          </select>

          {/* Day Scholar / Hostel Column Filter */}
          <select
            value={residencyFilter}
            onChange={e => setResidencyFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 font-bold outline-none cursor-pointer text-sky-700 dark:text-sky-400"
          >
            <option value="All">All (Day Scholar / Hostel)</option>
            <option value="Day Scholar">Day Scholar</option>
            <option value="Hosteler">Hosteler</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 font-medium outline-none cursor-pointer"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
            <option value="Transferred">Transferred</option>
            <option value="TC Issued">TC Issued</option>
            <option value="Graduated">Graduated</option>
          </select>
        </div>
      </div>

      {/* Bulk Action Toolbar for SMS & Notifications */}
      {selectedStudentIds.length > 0 && (
        <div className="bg-gradient-to-r from-sky-900 to-indigo-900 text-white p-3.5 rounded-xl flex items-center justify-between gap-3 text-xs flex-wrap shadow-lg animate-in fade-in duration-200 border border-sky-500/30">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-bold text-sky-200">
              {selectedStudentIds.length} scholars selected
            </span>
            <span className="text-slate-300 text-[11px] hidden sm:inline">
              (out of {filteredStudents.length} matching filter)
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {activeTab === 'trash' ? (
              <>
                <button
                  type="button"
                  onClick={handleBulkRestore}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                  title="Restore selected students from Trash"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore Selected ({selectedStudentIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={handleBulkPurge}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                  title="Purge selected students permanently"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Purge Selected</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleExportCsv('selected')}
                  className="px-3 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 font-black flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                  title="Export selected student records to CSV"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Selected CSV ({selectedStudentIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportExcel('selected')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                  title="Export selected student records to Excel"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Export Selected Excel ({selectedStudentIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPdf('selected')}
                  className="px-3 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-black flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                  title="Export selected student records to vector PDF"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Export Selected PDF ({selectedStudentIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintSelected}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                  title="Print selected student records"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Selected ({selectedStudentIds.length})</span>
                </button>
                <button
                  onClick={() => handleOpenBulkSms('Custom Announcement')}
                  className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                  title="Send custom SMS message to parents of selected students"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>SMS Alert ({selectedStudentIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={handleBulkDelete}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1.5 cursor-pointer shadow-sm text-xs transition-all"
                  title="Move selected students to Trash"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Trash ({selectedStudentIds.length})</span>
                </button>
              </>
            )}
            <button
              onClick={() => setSelectedStudentIds([])}
              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer text-xs transition-all"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Students DataTableView Component */}
      <DataTableView<Student>
        data={filteredStudents}
        columns={studentColumns}
        searchPlaceholder="Search student records..."
        enableDragAndDrop={true}
        onReorder={reorderedStudents => {
          if (onUpdateStore) {
            onUpdateStore(prev => ({
              ...prev,
              students: reorderedStudents
            }));
          }
        }}
        selectable={true}
        selectedIds={selectedStudentIds}
        onSelectionChange={setSelectedStudentIds}
        onRowClick={student => setSelectedStudent(student)}
        title="Student list"
        subtitle="Select a student to view their profile. Use the filters above to narrow the list."
      />
      </>
      )}

      {/* Modal: View Student Profile */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 custom-scrollbar">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800 mb-5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-sky-500 text-white font-bold flex items-center justify-center text-lg overflow-hidden shrink-0">
                  {selectedStudent.photoUrl ? (
                    <img
                      src={selectedStudent.photoUrl}
                      alt={selectedStudent.firstName || 'Student'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{selectedStudent?.firstName?.[0] || selectedStudent?.lastName?.[0] || 'S'}</span>
                  )}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {selectedStudent.firstName} {selectedStudent.lastName}
                  </h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Admission No: {selectedStudent.admissionNo} • Class: {selectedStudent.classGrade} (Section: {selectedStudent.section})
                  </div>
                </div>
              </div>

              <button
                onClick={() => setSelectedStudent(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 block mb-0.5">Class & Section</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {selectedStudent.classGrade} - Section {selectedStudent.section}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 block mb-0.5">Day Scholar / Hostel</span>
                <span className="font-bold text-sky-700 dark:text-sky-400">
                  {selectedStudent.commuteType === 'Hosteler' ? 'Hosteler (Residential)' : 'Day Scholar'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 block mb-0.5">Date of Birth</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{selectedStudent.dob}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 block mb-0.5">Blood Group & Gender</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {selectedStudent.bloodGroup} • {selectedStudent.gender}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 block mb-0.5">Father's Name</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{selectedStudent.fatherName}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 block mb-0.5">Parent Phone</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{selectedStudent.parentPhone}</span>
              </div>

              <div className="col-span-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 block mb-0.5">Residential Address</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {selectedStudent.address}, {selectedStudent.city}, {selectedStudent.state} -{' '}
                  {selectedStudent.pincode}
                </span>
              </div>

              {/* Digitized Documents & Certificates Gallery Section */}
              <div className="col-span-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                    <h4 className="font-bold text-slate-900 dark:text-white text-xs">
                      Digitized Documents & Certificates ({selectedStudent.documents?.length || 0})
                    </h4>
                  </div>
                  <button
                    onClick={() => {
                      setScannerTargetStudent(selectedStudent);
                      setIsScannerOpen(true);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[10.5px] cursor-pointer shadow-xs flex items-center gap-1.5 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Scan & Attach Document</span>
                  </button>
                </div>

                {(!selectedStudent.documents || selectedStudent.documents.length === 0) ? (
                  <div className="text-center py-4 bg-white dark:bg-slate-900/60 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="w-8 h-8 rounded-full bg-purple-500/10 text-purple-500 flex items-center justify-center mx-auto">
                      <Camera className="w-4 h-4" />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      No digitized documents scanned for this student yet.
                    </div>
                    <button
                      onClick={() => {
                        setScannerTargetStudent(selectedStudent);
                        setIsScannerOpen(true);
                      }}
                      className="text-xs text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer"
                    >
                      + Digitize Birth Certificate / TC with Camera
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {selectedStudent.documents.map(doc => (
                      <div
                        key={doc.id}
                        className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 flex flex-col justify-between hover:border-purple-400/50 transition-all shadow-2xs"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-1.5">
                            <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                              {doc.category}
                            </span>
                            {doc.isVerified && (
                              <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                                <CheckCircle2 className="w-3 h-3" /> Verified
                              </span>
                            )}
                          </div>
                          <div className="font-bold text-slate-900 dark:text-white text-xs mt-1.5 leading-snug">
                            {doc.title}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                            Reg: {doc.documentNo || 'N/A'} • {doc.uploadDate}
                          </div>
                        </div>

                        {/* Thumbnail / Scan Preview snippet */}
                        {(doc.downloadUrl || doc.url) && (
                          <div
                            onClick={() => void handlePreviewDocument(doc, `${selectedStudent.firstName} ${selectedStudent.lastName}`)}
                            className="h-20 rounded-lg overflow-hidden bg-slate-950/40 relative group cursor-pointer border border-slate-200 dark:border-slate-800 flex items-center justify-center"
                          >
                            {(doc.mimeType || doc.fileType || doc.type || '').startsWith('image/') ? (
                              <img src={doc.downloadUrl || doc.url} alt={doc.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                            ) : (
                              <div className="flex flex-col items-center gap-1 text-slate-400">
                                <FileText className="w-7 h-7" />
                                <span className="text-[9px] uppercase">{(doc.mimeType || doc.fileType || doc.type || 'document').split('/').pop()}</span>
                              </div>
                            )}
                            <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-[11px] font-bold gap-1 transition-opacity">
                              <ZoomIn className="w-4 h-4" /> Inspect Document
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800 text-[10.5px]">
                          <button
                            type="button"
                            onClick={() => setPreviewingDocument({ doc, studentName: `${selectedStudent.firstName} ${selectedStudent.lastName}` })}
                            className="text-sky-600 dark:text-sky-400 font-bold hover:underline cursor-pointer flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteDocument(selectedStudent.id, doc.id)}
                            className="text-rose-500 hover:text-rose-700 font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between pt-5 mt-5 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => handleDeleteStudent(selectedStudent.id)}
                className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
              >
                Delete Student Record
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setPrintableStudent(selectedStudent);
                    setSelectedStudent(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Record
                </button>
                <button
                  onClick={() => {
                    setEditingStudent(selectedStudent);
                    setSelectedStudent(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                >
                  Modify / Edit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-screen AdmissionApplicationForm handles both New Admission and Edit Scholar Dossier */}

      {/* Student Profile & Complete Lifecycle History Modal */}
      {selectedStudent && (
        <StudentProfileModal
          student={selectedStudent}
          isOpen={!!selectedStudent}
          onClose={() => setSelectedStudent(null)}
          store={apiStore}
          currentRole={currentRole}
          onUpdateStore={onUpdateStore}
        />
      )}

      {/* PRINT PREVIEW: Student Official Dossier */}
      {idCardStudent && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl bg-white p-5 text-slate-900 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-sm font-black">Student Identity Card</h3>
                <p className="text-[11px] text-slate-500">Review the card and print it on an ID-card printer or card stock.</p>
              </div>
              <button onClick={() => setIdCardStudent(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close ID card preview"><X className="h-4 w-4" /></button>
            </div>
            <div className="student-id-card-print mx-auto w-full max-w-[340px] overflow-hidden rounded-xl border-2 border-slate-800 bg-white shadow-sm">
              <div className="bg-slate-900 px-4 py-3 text-center text-white">
                <div className="text-sm font-black uppercase tracking-wide">{store.profile.name}</div>
                <div className="mt-0.5 text-[9px]">{store.profile.address}{store.profile.city ? `, ${store.profile.city}` : ''}</div>
                <div className="mt-2 text-[10px] font-bold tracking-[0.2em]">STUDENT IDENTITY CARD</div>
              </div>
              <div className="flex gap-3 p-4">
                <div className="flex h-24 w-20 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-300 bg-slate-100">
                  {idCardStudent.photoUrl ? <img src={idCardStudent.photoUrl} alt="Student" className="h-full w-full object-cover" /> : <Users className="h-8 w-8 text-slate-400" />}
                </div>
                <div className="min-w-0 space-y-1 text-[10px]">
                  <div className="text-sm font-black">{idCardStudent.firstName} {idCardStudent.lastName}</div>
                  <div><b>Admission No:</b> {idCardStudent.admissionNo || '—'}</div>
                  <div><b>Student ID:</b> {idCardStudent.studentId || idCardStudent.id}</div>
                  <div><b>Class:</b> {idCardStudent.classGrade || '—'} / {idCardStudent.section || '—'}</div>
                  <div><b>Roll No:</b> {idCardStudent.rollNo || '—'}</div>
                  <div><b>Blood Group:</b> {idCardStudent.bloodGroup || '—'}</div>
                </div>
              </div>
              <div className="border-t border-slate-300 px-4 py-2 text-center text-[9px]">
                <div><b>Parent Contact:</b> {idCardStudent.parentPhone || '—'}</div>
                <div className="mt-1 flex justify-between"><span>Principal Signature</span><span>School Seal</span></div>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setIdCardStudent(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Close</button>
              <button onClick={() => window.print()} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white"><Printer className="mr-1 inline h-3.5 w-3.5" />Print ID Card</button>
            </div>
          </div>
        </div>
      )}

      {printableStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-xl p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-700">
                Scholar Official Dossier Sheet
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button onClick={() => setPrintableStudent(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="border-2 border-slate-900 rounded-xl p-5 space-y-4 text-xs">
              <div className="text-center border-b pb-3">
                <h2 className="text-lg font-black uppercase text-slate-900 font-['Outfit']">
                  {store.profile.name}
                </h2>
                <p className="text-[11px] text-slate-600">{store.profile.address}, {store.profile.city}</p>
                <span className="inline-block mt-1 px-3 py-0.5 rounded-full bg-slate-900 text-white font-bold text-[10px] uppercase tracking-widest">
                  Academic Scholar Dossier
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-500 text-[10px] block">Student Name:</span>
                  <strong className="text-sm">{printableStudent.firstName} {printableStudent.lastName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Admission Number:</span>
                  <strong className="font-mono">{printableStudent.admissionNo}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Class & Section:</span>
                  <strong className="text-sky-800">{printableStudent.classGrade} - Section {printableStudent.section} (Roll: {printableStudent.rollNo})</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Day Scholar / Hostel:</span>
                  <strong className="text-indigo-800">
                    {printableStudent.commuteType === 'Hosteler' ? 'Hostel (Residential Scholar)' : 'Day Scholar'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Father's Name:</span>
                  <strong>{printableStudent.fatherName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Mother's Name:</span>
                  <strong>{printableStudent.motherName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Parent Phone:</span>
                  <span className="font-mono">{printableStudent.parentPhone}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] block">Blood Group & Gender:</span>
                  <span>{printableStudent.bloodGroup} • {printableStudent.gender}</span>
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-slate-500 text-[10px] block">Residential Address:</span>
                <div>{printableStudent.address}, {printableStudent.city}, {printableStudent.state} - {printableStudent.pincode}</div>
              </div>

              <div className="pt-6 flex justify-between items-center text-[10px] text-slate-500 border-t">
                <div>Class Teacher Sign</div>
                <div>Registrar / Principal Signature & Seal</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Render Guided Bulk CSV/Excel Wizard */}
      <BulkDataImportExportWizard
        isOpen={isBulkWizardOpen}
        onClose={() => setIsBulkWizardOpen(false)}
        store={apiStore}
        onUpdateStore={onUpdateStore}
        initialEntity="students"
        initialFlow="import"
      />

      {/* Render Biometric USB Fingerprint Attendance Modal */}
      <BiometricAttendanceModal
        isOpen={isBiometricModalOpen}
        onClose={() => setIsBiometricModalOpen(false)}
        store={apiStore}
        onUpdateStore={onUpdateStore}
        initialMode="STUDENTS"
      />

      {/* Render Legacy Data Import/Export Modal */}
      <DataImportExportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        store={apiStore}
        onUpdateStore={onUpdateStore}
        initialModule="students"
      />

      {/* Render Document Scanner Modal */}
      {isScannerOpen && (
        <StudentDocumentScannerModal
          isOpen={isScannerOpen}
          store={apiStore}
          initialStudent={scannerTargetStudent || selectedStudent}
          onClose={() => {
            setIsScannerOpen(false);
            setScannerTargetStudent(null);
          }}
          onSaveDocument={handleSaveDocument}
        />
      )}

      {/* Render High-Res Document Preview / Lightbox Modal */}
      {previewingDocument && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-4xl max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/60">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-500">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-sm">
                    {previewingDocument.doc.title}
                  </h3>
                  <div className="text-[11px] text-slate-500 flex items-center gap-2">
                    <span>Scholar: <strong>{previewingDocument.studentName}</strong></span>
                    <span>•</span>
                    <span>Category: <strong>{previewingDocument.doc.category}</strong></span>
                    <span>•</span>
                    <span>Reg No: <strong>{previewingDocument.doc.documentNo || 'N/A'}</strong></span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {(previewingDocument.doc.downloadUrl || previewingDocument.doc.url) && (
                  <a
                    href={previewingDocument.doc.downloadUrl || previewingDocument.doc.url}
                    download={`DOC_${previewingDocument.doc.category.replace(/[^a-zA-Z0-9]/g, '_')}_${previewingDocument.studentName.replace(/[^a-zA-Z0-9]/g, '_')}.jpg`}
                    className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer flex items-center gap-1.5 text-xs font-bold"
                    title="Download Scanned Document Image"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                )}
                <button
                  onClick={() => setPreviewingDocument(null)}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-4 bg-slate-950/90 flex items-center justify-center min-h-[360px]">
              {(previewingDocument.doc.downloadUrl || previewingDocument.doc.url) ? (
                (previewingDocument.doc.mimeType || previewingDocument.doc.fileType || previewingDocument.doc.type || '').startsWith('image/') ? (
                  <img
                    src={previewingDocument.doc.downloadUrl || previewingDocument.doc.url}
                    alt={previewingDocument.doc.title}
                    className="max-h-[70vh] max-w-full object-contain rounded-xl shadow-2xl border border-slate-800"
                  />
                ) : (previewingDocument.doc.mimeType || previewingDocument.doc.fileType || previewingDocument.doc.type) === 'application/pdf' ? (
                  <iframe
                    title={previewingDocument.doc.title || 'Student document'}
                    src={previewingDocument.doc.downloadUrl || previewingDocument.doc.url}
                    className="w-full h-[70vh] bg-white rounded-xl"
                  />
                ) : (
                  <div className="text-slate-400 text-xs">Preview is not available for this file type. Use Download to open it.</div>
                )
              ) : (
                <div className="text-slate-400 text-xs">No stored document URL is available.</div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between text-xs text-slate-500">
              <div className="flex items-center gap-3">
                <span>Verified: {previewingDocument.doc.isVerified ? '✅ Official Original Verified' : '⏳ Pending'}</span>
                <span>•</span>
                <span>Issuing Authority: {previewingDocument.doc.issuingAuthority || 'Municipal Registry'}</span>
              </div>
              <button
                onClick={() => setPreviewingDocument(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Quick Bulk Action Floating Menu */}
      <StudentQuickBulkActionMenu
        selectedStudentIds={selectedStudentIds}
        allStudents={apiStudents}
        filteredStudents={filteredStudents}
        currentRole={currentRole}
        store={apiStore}
        onClearSelection={() => setSelectedStudentIds([])}
        onSelectAllFiltered={() => setSelectedStudentIds(filteredStudents.map(s => s.id))}
        onUpdateStore={onUpdateStore}
        onTriggerSmsBroadcast={(template, targets) => {
          setSmsTargetStudents(targets);
          setSmsInitialTemplate(template);
          setIsCommunicationModalOpen(true);
        }}
      />

      {/* Bulk Student Academic Promotion Modal */}
      <BulkStudentPromotionModal
        isOpen={isPromotionModalOpen}
        onClose={() => setIsPromotionModalOpen(false)}
        store={apiStore}
        onUpdateStore={onUpdateStore}
        initialSourceClass={classFilter !== 'All' ? classFilter : undefined}
        initialSourceSection={sectionFilter !== 'All' ? sectionFilter : undefined}
      />

      {/* Bulk Parent Communication & Notification Dispatch Modal */}
      <BulkParentCommunicationModal
        isOpen={isCommunicationModalOpen}
        onClose={() => {
          setIsCommunicationModalOpen(false);
          setSmsTargetStudents(undefined);
        }}
        store={apiStore}
        onUpdateStore={onUpdateStore}
        initialTemplate={smsInitialTemplate}
        targetStudents={smsTargetStudents}
      />

      {/* Student Soft Delete Confirmation Dialog */}
      {studentToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Move Student to Trash?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  You are about to soft-delete this scholar. Their attendance, marks, receipts, and documents will be preserved. You can restore this student anytime from the Trash tab.
                </p>
              </div>
            </div>

            {/* Scholar Identity Summary Card */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Scholar Name:</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {studentToDelete.firstName} {studentToDelete.lastName}
                </span>
              </div>
              <div className="flex justify-between items-center font-mono text-[11px]">
                <span className="text-slate-500">Admission No:</span>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {studentToDelete.admissionNo}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Class & Section:</span>
                <span className="font-semibold text-sky-600 dark:text-sky-400">
                  {studentToDelete.classGrade} ({studentToDelete.section || 'A'})
                </span>
              </div>
              {studentToDelete.fatherName && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Parent:</span>
                  <span className="text-slate-700 dark:text-slate-300">
                    {studentToDelete.fatherName}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isDeletingStudent}
                onClick={() => setStudentToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingStudent}
                onClick={handleConfirmDeleteStudent}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm shadow-rose-600/30 disabled:opacity-50"
              >
                {isDeletingStudent ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                    <span>Moving to Trash...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirm Move to Trash</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Student Permanent Purge Confirmation Dialog */}
      {studentToPurge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-900/60 rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-rose-600 dark:text-rose-400">
                  Permanently Purge Student?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  <strong>Warning:</strong> This action cannot be undone. This will permanently remove the scholar record from the database and storage.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Scholar Name:</span>
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {studentToPurge.firstName} {studentToPurge.lastName}
                </span>
              </div>
              <div className="flex justify-between items-center font-mono text-[11px]">
                <span className="text-slate-500">Admission No:</span>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {studentToPurge.admissionNo}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isPurgingStudent}
                onClick={() => setStudentToPurge(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPurgingStudent}
                onClick={handleConfirmPurgeStudent}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shadow-sm shadow-rose-600/30 disabled:opacity-50"
              >
                {isPurgingStudent ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                    <span>Purging Permanently...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Purge Permanently</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Standardized Printable Student Demographics & Enrollment Report */}
      <PrintableStudentDemographicsReport
        schoolProfile={store.profile}
        students={filteredStudents}
        totalSchoolStudentsCount={apiStudents.length}
        filters={{
          classFilter,
          sectionFilter,
          residencyFilter,
          statusFilter,
          searchTerm
        }}
      />
    </div>
      </div>
    </>
  );
};
