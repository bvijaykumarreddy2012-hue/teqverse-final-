import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  ShieldCheck,
  CreditCard,
  Award,
  Calendar,
  Package,
  Clock,
  FileText,
  Search,
  Filter,
  Download,
  Printer,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Building,
  Phone,
  Mail,
  MapPin,
  Eye,
  EyeOff,
  RefreshCw,
  Plus,
  TrendingUp,
  Target,
  Star,
  Zap,
  GraduationCap,
  Sparkles,
  BarChart3,
  Medal,
  Flag,
  ArrowRight,
  CheckSquare,
  Square,
  Trash2,
  PlusCircle,
  CalendarDays,
  Edit3,
  Camera
} from 'lucide-react';
import { Student, SchoolStoreData, UserRole, StudentDocument } from '../types';
import { apiClient } from '../services/apiClient';
import { DocumentViewerModal } from './DocumentViewerModal';
import { ProfilePhotoUploader } from './common/ProfilePhotoUploader';
import { StudentBehaviourCounsellingSection } from './StudentBehaviourCounsellingSection';

interface StudentProfileModalProps {
  student: Student;
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  currentRole: UserRole;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onRefreshStudents?: () => Promise<any> | void;
  onEditStudent?: (student: Student) => void;
  onDeleteStudent?: (student: Student) => void;
  onPrintStudent?: (student: Student) => void;
  onOpenScanner?: (student: Student) => void;
  onDeleteDocument?: (studentId: string, docId: string) => void;
}

type TabType = 'overview' | 'progress' | 'parents' | 'reports' | 'schemes' | 'fees' | 'exams' | 'issued_items' | 'attendance' | 'documents' | 'timeline' | 'behaviour_counselling';

export const StudentProfileModal: React.FC<StudentProfileModalProps> = ({
  student,
  isOpen,
  onClose,
  store,
  currentRole,
  onUpdateStore,
  onRefreshStudents,
  onEditStudent,
  onDeleteStudent,
  onPrintStudent,
  onOpenScanner,
  onDeleteDocument
}) => {
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [showSensitiveAadhaar, setShowSensitiveAadhaar] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<StudentDocument | null>(null);
  const [photoSaveError, setPhotoSaveError] = useState<string | null>(null);

  // Date Range Filters for Fees, Attendance, and Timeline
  const [startDate, setStartDate] = useState<string>('2026-01-01');
  const [endDate, setEndDate] = useState<string>(new Date().toISOString().split('T')[0]);

  // Real Database Data State
  const [schemes, setSchemes] = useState<any[]>([]);
  const [issuedItems, setIssuedItems] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [examMarks, setExamMarks] = useState<any[]>([]);
  const [hallTickets, setHallTickets] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [lifecycleLoadError, setLifecycleLoadError] = useState<string | null>(null);

  // Fetch complete real student lifecycle data from backend
  useEffect(() => {
    if (!isOpen || !student?.id) return;

    setIsLoadingData(true);
    apiClient
      .get<{
        success: boolean;
        schemes: any[];
        issuedItems: any[];
        payments: any[];
        examMarks: any[];
        hallTickets: any[];
        attendance: any[];
        certificates?: any[];
      }>(`/api/v1/students/${student.id}/lifecycle?startDate=${startDate}&endDate=${endDate}`)
      .then(res => {
        const payload = res.data;
        if (res.status !== 200 || !payload) {
          setSchemes([]);
          setIssuedItems([]);
          setPayments([]);
          setExamMarks([]);
          setHallTickets([]);
          setAttendanceRecords([]);
          setCertificates([]);
          setLifecycleLoadError(res.error || 'Unable to load this student profile from the school server.');
          return;
        }
        setSchemes(payload.schemes || []);
        setIssuedItems(payload.issuedItems || []);
        setPayments(payload.payments || []);
        setExamMarks(payload.examMarks || []);
        setHallTickets(payload.hallTickets || []);
        setAttendanceRecords(payload.attendance || []);
        setCertificates(payload.certificates || []);
        setLifecycleLoadError(null);
      })
      .catch(() => {
        setSchemes([]);
        setIssuedItems([]);
        setPayments([]);
        setExamMarks([]);
        setHallTickets([]);
        setAttendanceRecords([]);
        setCertificates([]);
        setLifecycleLoadError('Unable to load this student profile from the school server.');
      })
      .finally(() => setIsLoadingData(false));
  }, [isOpen, student?.id, startDate, endDate]);

  if (!isOpen || !student) return null;
  
  const getDocDownloadName = (doc: StudentDocument) => {
    const studentName = `${student.firstName} ${student.lastName}`.trim();
    const className = student.classGrade || 'General';
    const category = doc.category || 'Document';
    return `${studentName} ${className} ${category}`.trim();
  };

  // Mask sensitive Aadhaar Number (P11 Protection)
  const formatAadhaar = (raw?: string) => {
    if (!raw) return 'Not recorded';
    if (showSensitiveAadhaar) return raw;
    const clean = raw.replace(/\D/g, '');
    if (clean.length >= 8) {
      return `XXXX-XXXX-${clean.slice(-4)}`;
    }
    return 'XXXX-XXXX-****';
  };

  // Derived Totals
  const totalPaid = payments.reduce((acc, p) => acc + Number(p.amountPaid || p.amount_paid || 0), 0);
  const currentFeeBalance = student.feeBalance !== undefined && student.feeBalance !== null ? Number(student.feeBalance) : null;

  // Derived Attendance & Academic Progress Metrics
  const totalAttRecords = attendanceRecords.length;
  const presentAttRecords = attendanceRecords.filter(a => (a.status || '').toUpperCase() === 'PRESENT').length;
  const lateAttRecords = attendanceRecords.filter(a => (a.status || '').toUpperCase() === 'LATE').length;
  const absentAttRecords = attendanceRecords.filter(a => (a.status || '').toUpperCase() === 'ABSENT').length;
  const calculatedAttendancePct = totalAttRecords > 0
    ? Math.min(100, Math.round(((presentAttRecords + lateAttRecords * 0.8) / totalAttRecords) * 100))
    : null;

  const totalExamMarksObtained = examMarks.reduce((acc, m) => acc + Number(m.marks_obtained || m.marksObtained || 0), 0);
  const totalExamMaxMarks = examMarks.reduce((acc, m) => acc + Number(m.max_marks || m.maxMarks || 100), 0);
  const calculatedAcademicPct = totalExamMaxMarks > 0
    ? Math.round((totalExamMarksObtained / totalExamMaxMarks) * 100)
    : null;
  const monthlyAttendance = Object.values(attendanceRecords.reduce((groups: Record<string, any>, row: any) => {
    const rawDate = row.date || row.attendance_date || row.created_at;
    if (!rawDate) return groups;
    const date = new Date(rawDate);
    if (Number.isNaN(date.getTime())) return groups;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    if (!groups[key]) groups[key] = { key, month: date.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }), total: 0, present: 0 };
    groups[key].total += 1;
    const status = String(row.status || '').toUpperCase();
    if (['PRESENT', 'LATE', 'HALF_DAY'].includes(status)) groups[key].present += status === 'HALF_DAY' ? 0.5 : status === 'LATE' ? 0.8 : 1;
    return groups;
  }, {})).sort((a: any, b: any) => a.key.localeCompare(b.key));
  const subjectPerformance = Object.values(examMarks.reduce((groups: Record<string, any>, row: any) => {
    const subject = String(row.subject_name || row.subjectName || row.subject_id || row.subjectId || 'Subject');
    if (!groups[subject]) groups[subject] = { subject, obtained: 0, maximum: 0 };
    groups[subject].obtained += Number(row.marks_obtained ?? row.marksObtained ?? 0);
    groups[subject].maximum += Number(row.max_marks ?? row.maxMarks ?? 100);
    return groups;
  }, {})).map((item: any) => ({ ...item, percentage: item.maximum > 0 ? Math.round(item.obtained / item.maximum * 100) : 0 }));

  // Daily Milestones & Goal Tracker State
  const [selectedMilestoneDate, setSelectedMilestoneDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState<string>('');
  
  interface DailyMilestoneItem {
    id: string;
    title: string;
    category: string;
    completed: boolean;
    completedBy?: string;
    completedAt?: string;
  }

  const DEFAULT_DAILY_MILESTONES: DailyMilestoneItem[] = [];

  const milestoneStorageKey = `teqverse_daily_milestones_${student?.id}_${selectedMilestoneDate}`;

  const [dailyMilestones, setDailyMilestones] = useState<DailyMilestoneItem[]>(() => {
    if (!student?.id) return [];
    try {
      const saved = localStorage.getItem(`teqverse_daily_milestones_${student?.id}_${new Date().toISOString().split('T')[0]}`);
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  useEffect(() => {
    if (!student?.id) return;
    try {
      const saved = localStorage.getItem(milestoneStorageKey);
      if (saved) {
        setDailyMilestones(JSON.parse(saved));
      } else {
        setDailyMilestones([]);
      }
    } catch {
      setDailyMilestones([]);
    }
  }, [student?.id, selectedMilestoneDate]);

  const saveMilestones = (updated: DailyMilestoneItem[]) => {
    setDailyMilestones(updated);
    try {
      localStorage.setItem(milestoneStorageKey, JSON.stringify(updated));
    } catch {}
  };

  const toggleMilestone = (id: string) => {
    const updated = dailyMilestones.map(m => {
      if (m.id === id) {
        const nextState = !m.completed;
        return {
          ...m,
          completed: nextState,
          completedBy: nextState ? (currentRole || 'Administrator') : undefined,
          completedAt: nextState ? new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : undefined
        };
      }
      return m;
    });
    saveMilestones(updated);
  };

  const handleAddCustomMilestone = (titleText?: string, categoryName: string = 'General') => {
    const title = (titleText || newMilestoneTitle).trim();
    if (!title) return;
    const newItem: DailyMilestoneItem = {
      id: `m-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      category: categoryName,
      completed: false
    };
    const updated = [...dailyMilestones, newItem];
    saveMilestones(updated);
    setNewMilestoneTitle('');
  };

  const handleDeleteMilestone = (id: string) => {
    const updated = dailyMilestones.filter(m => m.id !== id);
    saveMilestones(updated);
  };

  const handleResetMilestones = () => {
    saveMilestones([]);
  };

  const milestoneCompletedCount = dailyMilestones.filter(m => m.completed).length;
  const milestoneTotalCount = dailyMilestones.length;
  const milestoneProgressPct = milestoneTotalCount > 0 ? Math.round((milestoneCompletedCount / milestoneTotalCount) * 100) : 0;
  const isAdminOrTeacher = ['Super Admin', 'School Admin', 'Admin', 'Principal', 'Teacher', 'Class Teacher', 'Staff', 'Accountant'].includes(currentRole);

  return (
    <div className="fixed inset-0 z-[9990] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-5xl my-auto overflow-hidden flex flex-col max-h-[92vh]">
        {(isLoadingData || lifecycleLoadError || photoSaveError) && (
          <div className={`px-4 py-2 text-xs font-semibold ${lifecycleLoadError || photoSaveError ? 'bg-rose-50 text-rose-700' : 'bg-sky-50 text-sky-700'}`} role="status">
            {photoSaveError || lifecycleLoadError || 'Loading student lifecycle records from the school server…'}
          </div>
        )}
        
        {/* Header Summary Card */}
        <div className="bg-gradient-to-r from-sky-900 via-indigo-900 to-slate-900 text-white p-5 shrink-0 relative">
          <button
            onClick={onClose}
            aria-label="Close student profile"
            className="absolute top-4 right-4 p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pr-10">
            <ProfilePhotoUploader
              currentPhoto={student.photoUrl}
              onUpload={async (photoUrl) => {
                setPhotoSaveError(null);
                const res = await apiClient.updateStudent(student.id, { photoUrl });
                if (res.status !== 200 || !res.data?.student) {
                  setPhotoSaveError(res.error || 'Unable to save student photo to the server.');
                  return;
                }
                if (onRefreshStudents) {
                  await onRefreshStudents();
                } else if (onUpdateStore) {
                  onUpdateStore((prev) => ({
                    ...prev,
                    students: prev.students.map((s) =>
                      s.id === student.id ? { ...s, photoUrl } : s
                    ),
                  }));
                }
              }}
            />

            <div className="space-y-1 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-white">
                  {student.firstName} {student.middleName ? student.middleName + ' ' : ''}{student.lastName}
                </h1>
                <span className="px-2.5 py-0.5 text-xs font-semibold rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/30">
                  {student.status || 'Active'}
                </span>
                <span className="px-2.5 py-0.5 text-xs font-mono rounded-full bg-white/10 text-slate-200">
                  ADM: {student.admissionNo || student.studentId}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                <span>Class: <strong className="text-white">{student.classGrade} {student.section}</strong></span>
                <span>Roll No: <strong className="text-white">{student.rollNo || 'Not Assigned'}</strong></span>
                <span>Commute: <strong className="text-white">{student.commuteType || 'Day Scholar'}</strong></span>
                <span>Parent Phone: <strong className="text-white">{student.parentPhone || 'Not recorded'}</strong></span>
              </div>

              {isAdminOrTeacher && !student.isDeleted && (
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {onEditStudent && (
                    <button
                      type="button"
                      onClick={() => onEditStudent(student)}
                      className="px-3 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Modify / Edit</span>
                    </button>
                  )}
                  {onOpenScanner && (
                    <button
                      type="button"
                      onClick={() => onOpenScanner(student)}
                      className="px-3 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Scan Document</span>
                    </button>
                  )}
                  {onPrintStudent && (
                    <button
                      type="button"
                      onClick={() => onPrintStudent(student)}
                      className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Dossier</span>
                    </button>
                  )}
                  {onDeleteStudent && (
                    <button
                      type="button"
                      onClick={() => onDeleteStudent(student)}
                      className="px-3 py-1 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white font-bold text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Move to Trash</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Compact Tab Navigation Bar */}
          <div className="flex items-center gap-1 mt-5 pt-3 border-t border-white/10 overflow-x-auto scrollbar-none text-xs font-medium">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'overview' ? 'bg-white text-slate-900 font-bold' : 'text-slate-300 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Overview & Identity
            </button>

            <button
              onClick={() => setActiveTab('progress')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'progress' ? 'bg-amber-400 text-slate-950 font-extrabold shadow-xs' : 'text-amber-300 hover:text-white bg-amber-500/15 border border-amber-500/30 font-semibold'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-amber-400 group-hover:text-amber-300" />
              Progress & Milestones
            </button>

            <button
              onClick={() => setActiveTab('parents')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${activeTab === 'parents' ? 'bg-white text-slate-900 font-bold' : 'text-slate-300 hover:text-white'}`}
            >
              <User className="w-3.5 h-3.5" /> Parents & Guardians
            </button>
            <button
              onClick={() => setActiveTab('reports')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${activeTab === 'reports' ? 'bg-white text-slate-900 font-bold' : 'text-slate-300 hover:text-white'}`}
            >
              <FileText className="w-3.5 h-3.5" /> Reports
            </button>
            <button
              onClick={() => setActiveTab('schemes')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'schemes' ? 'bg-white text-slate-900 font-bold' : 'text-slate-300 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Government Schemes ({schemes.length})
            </button>

            <button
              onClick={() => setActiveTab('fees')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'fees' ? 'bg-white text-slate-900 font-bold' : 'text-slate-300 hover:text-white'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              Fee Ledger ({payments.length})
            </button>

            <button
              onClick={() => setActiveTab('exams')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'exams' ? 'bg-white text-slate-900 font-bold' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              Exams & Marks
            </button>

            <button
              onClick={() => setActiveTab('issued_items')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'issued_items' ? 'bg-white text-slate-900 font-bold' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Issued Items ({issuedItems.length})
            </button>

            <button
              onClick={() => setActiveTab('attendance')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'attendance' ? 'bg-white text-slate-900 font-bold' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Attendance
            </button>

            <button
              onClick={() => setActiveTab('behaviour_counselling')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${activeTab === 'behaviour_counselling' ? 'bg-white text-slate-900 font-bold' : 'text-slate-300 hover:text-white'}`}
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Behaviour & Counselling
            </button>

            <button
              onClick={() => setActiveTab('timeline')}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'timeline' ? 'bg-white text-slate-900 font-bold' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Timeline
            </button>
          </div>
        </div>

        {/* Scrollable Tab Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">

          {/* TAB 1: OVERVIEW & IDENTITY */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              
              {/* Visual Attendance & Academic Progress Summary Card */}
              <div className="p-4 rounded-xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-slate-700/60 text-white shadow-md">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3 pb-3 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-amber-500/20 border border-amber-500/30 text-amber-400">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white">Visual Scholar Progress & Milestone Tracker</h3>
                      <p className="text-[11px] text-slate-300">Live academic trajectory, attendance compliance & honor achievements</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('progress')}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs shrink-0"
                  >
                    <span>View Full Progress Dashboard</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { label: 'Attendance rate', value: calculatedAttendancePct === null ? 'No data' : `${calculatedAttendancePct}%`, detail: `${totalAttRecords} attendance entries` },
                    { label: 'Academic average', value: calculatedAcademicPct === null ? 'No data' : `${calculatedAcademicPct}%`, detail: `${examMarks.length} mark entries` },
                    { label: 'Payments recorded', value: String(payments.length), detail: `₹${totalPaid.toLocaleString('en-IN')} paid in selected range` },
                    { label: 'Documents', value: String((student.documents || []).length), detail: `${certificates.length} certificates recorded` }
                  ].map(metric => (
                    <div key={metric.label} className="p-3 bg-white/5 rounded-lg border border-white/10 space-y-1">
                      <div className="text-xs text-slate-300 font-medium">{metric.label}</div>
                      <div className="text-xl font-extrabold text-white">{metric.value}</div>
                      <div className="text-[10px] text-slate-400">{metric.detail}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Scholar Particulars</div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between"><span className="text-slate-500">Date of Birth:</span><span className="font-semibold text-slate-900 dark:text-slate-100">{student.dob || 'Not recorded'}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Gender:</span><span className="font-semibold text-slate-900 dark:text-slate-100">{student.gender || 'Not recorded'}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Blood Group:</span><span className="font-semibold text-slate-900 dark:text-slate-100">{student.bloodGroup || 'Not recorded'}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">City / State:</span><span className="font-semibold text-slate-900 dark:text-slate-100">{[student.city, student.state].filter(Boolean).join(', ') || 'Not recorded'}</span></div>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Parent & Guardian Contact</div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between"><span className="text-slate-500">Father / Guardian:</span><span className="font-semibold text-slate-900 dark:text-slate-100">{student.fatherName || student.parentName || 'Not recorded'}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Mother Name:</span><span className="font-semibold text-slate-900 dark:text-slate-100">{student.motherName || 'Not recorded'}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Primary Phone:</span><span className="font-semibold text-slate-900 dark:text-slate-100">{student.parentPhone || 'Not recorded'}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Emergency Phone:</span><span className="font-semibold text-slate-900 dark:text-slate-100">{student.emergencyContact || student.parentPhone || 'Not recorded'}</span></div>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Aadhaar & Identity Safeguards</div>
                  <div className="space-y-2 text-xs">
                    <div>
                      <span className="text-slate-500 block">Aadhaar Number:</span>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                          {formatAadhaar(student.aadhaarNo)}
                        </span>
                        {student.aadhaarNo && (
                          <button
                            onClick={() => setShowSensitiveAadhaar(!showSensitiveAadhaar)}
                            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                            title={showSensitiveAadhaar ? "Mask Aadhaar Number" : "Unmask Aadhaar Number"}
                          >
                            {showSensitiveAadhaar ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      PII Safeguard: Identity numbers are masked by default according to government privacy guidelines.
                    </div>
                  </div>
                </div>
              </div>

              {/* Supporting Documents Section */}
              <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Attached Verified Supporting Documents</div>
                  <span className="text-xs font-semibold text-teal-600 dark:text-teal-400">{(student.documents || []).length} Attached</span>
                </div>

                {(student.documents || []).length === 0 ? (
                  <div className="text-center py-6 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-400">
                    No supporting documents uploaded yet for this student.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {student.documents.map(doc => (
                      <div key={doc.id} className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 overflow-hidden w-full sm:w-auto">
                          <FileText className="w-5 h-5 text-sky-500 shrink-0" />
                          <div className="truncate">
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{doc.title}</div>
                            <div className="text-[10px] text-slate-400">{doc.category} — {doc.uploadDate || 'Verified'}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
                          <button
                            type="button"
                            onClick={() => setViewingDoc(doc)}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-sky-50 dark:hover:bg-slate-800 text-sky-600 dark:text-sky-400 font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                            title="View Document"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setViewingDoc(doc)}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                            title="Print Document"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print</span>
                          </button>

                          <a
                            href={doc.fileUrl || doc.downloadUrl || doc.url || `/api/v1/documents/${encodeURIComponent(doc.id)}/download`}
                            download={getDocDownloadName(doc)}
                            className="p-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                            title="Download Document"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>

                          {isAdminOrTeacher && onDeleteDocument && (
                            <button
                              type="button"
                              onClick={() => onDeleteDocument(student.id, doc.id)}
                              className="p-1 rounded-lg border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                              title="Delete Document"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {viewingDoc && (
                <DocumentViewerModal
                  documentId={viewingDoc.id}
                  title={viewingDoc.title}
                  fileName={viewingDoc.title}
                  mimeType={viewingDoc.mimeType || viewingDoc.fileType || 'application/octet-stream'}
                  category={viewingDoc.category}
                  sha256={viewingDoc.documentNo}
                  uploadDate={viewingDoc.uploadDate}
                  initialDownloadUrl={viewingDoc.fileUrl || viewingDoc.downloadUrl || viewingDoc.url}
                  isOpen={!!viewingDoc}
                  onClose={() => setViewingDoc(null)}
                  student={student}
                />
              )}
            </div>
          )}

          {/* TAB 2: DATA-DRIVEN STUDENT PROGRESS */}
          {activeTab === 'progress' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4"><div className="text-xs text-slate-500">Attendance rate</div><div className="text-2xl font-black text-teal-600">{calculatedAttendancePct === null ? '—' : `${calculatedAttendancePct}%`}</div><div className="text-xs text-slate-500">{totalAttRecords} recorded attendance entries</div></div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4"><div className="text-xs text-slate-500">Exam average</div><div className="text-2xl font-black text-indigo-600">{calculatedAcademicPct === null ? '—' : `${calculatedAcademicPct}%`}</div><div className="text-xs text-slate-500">{examMarks.length} recorded mark entries</div></div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4"><div className="text-xs text-slate-500">Fee balance</div><div className="text-2xl font-black text-amber-600">{currentFeeBalance === null ? 'Not recorded' : `₹${currentFeeBalance.toLocaleString('en-IN')}`}</div><div className="text-xs text-slate-500">As recorded in the student profile</div></div>
              </div>
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div><h3 className="font-bold text-sm">Monthly attendance trend</h3><p className="text-xs text-slate-500">Calculated from this student's recorded attendance entries only</p></div>
                {monthlyAttendance.length ? <div className="space-y-2">{monthlyAttendance.map((month: any) => { const pct = month.total ? Math.round(month.present / month.total * 100) : 0; return <div key={month.key} className="grid grid-cols-[70px_1fr_48px] items-center gap-3 text-xs"><span className="text-slate-500">{month.month}</span><div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div className="h-full rounded-full bg-teal-500" style={{ width: `${pct}%` }} /></div><strong className="text-right">{pct}%</strong></div>; })}</div> : <p className="py-6 text-center text-xs text-slate-500">No attendance history is available for this student in the selected date range.</p>}
              </section>
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div><h3 className="font-bold text-sm">Subject-wise academic performance</h3><p className="text-xs text-slate-500">Aggregated from recorded examination marks; no estimated grades are shown</p></div>
                {subjectPerformance.length ? <div className="space-y-3">{subjectPerformance.map((item: any) => <div key={item.subject} className="space-y-1"><div className="flex justify-between text-xs"><span className="font-semibold">{item.subject}</span><span>{item.obtained} / {item.maximum} · {item.percentage}%</span></div><div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.max(0, Math.min(100, item.percentage))}%` }} /></div></div>)}</div> : <p className="py-6 text-center text-xs text-slate-500">No published examination marks are available for this student.</p>}
              </section>
            </div>
          )}

          {activeTab === 'parents' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { title: 'Father / Primary Guardian', name: student.fatherName || student.parentName, phone: student.fatherPhone || student.parentPhone, email: student.fatherEmail || student.parentEmail, occupation: student.fatherOccupation, relation: student.fatherOccupation ? 'Father' : 'Primary contact' },
                  { title: 'Mother / Secondary Guardian', name: student.motherName, phone: student.motherPhone, email: student.motherEmail, occupation: student.motherOccupation, relation: 'Mother' }
                ].map((guardian, index) => (
                  <section key={guardian.title} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                    <h3 className="font-bold text-sm">{guardian.title}</h3>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between gap-3"><span className="text-slate-500">Name</span><strong>{guardian.name || 'Not recorded'}</strong></div>
                      <div className="flex justify-between gap-3"><span className="text-slate-500">Phone</span><strong>{guardian.phone || 'Not recorded'}</strong></div>
                      <div className="flex justify-between gap-3"><span className="text-slate-500">Email</span><strong className="break-all">{guardian.email || 'Not recorded'}</strong></div>
                      <div className="flex justify-between gap-3"><span className="text-slate-500">Occupation</span><strong>{guardian.occupation || 'Not recorded'}</strong></div>
                    </div>
                    {guardian.phone && <a className="inline-flex text-xs font-bold text-sky-600" href={`tel:${guardian.phone}`}>Call contact</a>}
                    {guardian.email && <a className="ml-3 inline-flex text-xs font-bold text-sky-600" href={`mailto:${guardian.email}`}>Email contact</a>}
                  </section>
                ))}
              </div>
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <h3 className="font-bold text-sm">Emergency & residential details</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div><span className="text-slate-500">Emergency contact</span><p className="font-semibold">{student.emergencyContact || 'Not recorded'}</p></div>
                  <div><span className="text-slate-500">Alternate contact</span><p className="font-semibold">{student.alternateContact || student.guardianAlternatePhone || 'Not recorded'}</p></div>
                  <div className="sm:col-span-2"><span className="text-slate-500">Residential address</span><p className="font-semibold">{[student.address, student.city, student.state, student.pincode].filter(Boolean).join(', ') || 'Not recorded'}</p></div>
                </div>
              </section>
              <p className="text-[11px] text-slate-500">Only guardian details stored in this student's school record are shown. Add or correct missing contact details in the student admission/edit form.</p>
            </div>
          )}
          {activeTab === 'reports' && (
            <div className="space-y-4">
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h3 className="font-bold text-sm">Student report & certificates</h3>
                  <button type="button" onClick={() => window.print()} className="px-3 py-2 rounded-lg bg-sky-600 text-white text-xs font-bold">Print portfolio</button>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div><span className="text-slate-500">Attendance</span><p className="text-lg font-black">{calculatedAttendancePct === null ? '—' : `${calculatedAttendancePct}%`}</p></div>
                  <div><span className="text-slate-500">Academic average</span><p className="text-lg font-black">{calculatedAcademicPct === null ? '—' : `${calculatedAcademicPct}%`}</p></div>
                  <div><span className="text-slate-500">Payments in range</span><p className="text-lg font-black">{payments.length}</p></div>
                  <div><span className="text-slate-500">Certificates</span><p className="text-lg font-black">{certificates.length}</p></div>
                </div>
              </section>
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <h3 className="font-bold text-sm">Certificates & official records</h3>
                {certificates.length ? certificates.map((record: any, index: number) => <div key={record.id || index} className="flex justify-between gap-3 border-b border-slate-100 dark:border-slate-800 py-2 text-xs"><span>{record.certificate_type || record.certificateType || record.title || 'Certificate'}</span><span className="text-slate-500">{record.issue_date || record.issueDate || record.created_at || 'Date not recorded'}</span></div>) : <p className="text-xs text-slate-500 py-4 text-center">No certificate records found for this student.</p>}
              </section>
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <h3 className="font-bold text-sm">Data completeness checklist</h3>
                {[
                  ['Admission number', student.admissionNo],
                  ['Date of birth', student.dob],
                  ['Parent / guardian name', student.fatherName || student.parentName],
                  ['Parent phone', student.parentPhone || student.fatherPhone],
                  ['Address', student.address],
                  ['Student photo', student.photoUrl],
                  ['Supporting documents', (student.documents || []).length > 0]
                ].map(([label, value]: any) => <div key={label} className="flex justify-between gap-3 text-xs py-1"><span>{label}</span><strong className={value ? 'text-emerald-600' : 'text-amber-600'}>{value ? 'Recorded' : 'Missing'}</strong></div>)}
              </section>
            </div>
          )}
          {/* TAB 3: GOVERNMENT SCHEMES & BENEFITS */}
          {activeTab === 'schemes' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Government Schemes & Welfare Benefits</h3>
                <span className="text-xs text-slate-500">Eligibility verified via official institution policy</span>
              </div>

              {schemes.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-slate-400 text-xs">
                  No government scheme or subsidy applications recorded for this scholar.
                </div>
              ) : (
                <div className="space-y-3">
                  {schemes.map((s, idx) => (
                    <div key={s.id || idx} className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="font-bold text-sm text-slate-900 dark:text-slate-100">{s.scheme_name || s.schemeName}</div>
                        <span className={`px-2.5 py-0.5 text-xs font-bold rounded-full ${
                          s.status === 'Approved' ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300' :
                          s.status === 'Eligible' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300' :
                          'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}>
                          {s.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <div>Category: <strong className="text-slate-900 dark:text-slate-100">{s.category || 'State Welfare'}</strong></div>
                        <div>Application No: <strong className="text-slate-900 dark:text-slate-100">{s.application_no || s.applicationNo || '—'}</strong></div>
                        <div>Benefit Amount: <strong className="text-slate-900 dark:text-slate-100">₹{Number(s.benefit_amount || s.benefitAmount || 0).toLocaleString('en-IN')}</strong></div>
                        <div>Authorized By: <strong className="text-slate-900 dark:text-slate-100">{s.authorized_by || s.authorizedBy || 'District Officer'}</strong></div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: FEE LEDGER & PAYMENT HISTORY */}
          {activeTab === 'fees' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/60 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-4">
                  <div>
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Total Payments Made</div>
                    <div className="text-lg font-extrabold text-green-600 dark:text-green-400">₹{totalPaid.toLocaleString('en-IN')}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Current Outstanding Balance</div>
                    <div className="text-lg font-extrabold text-amber-600 dark:text-amber-400">{currentFeeBalance === null ? 'Not recorded' : `₹${currentFeeBalance.toLocaleString('en-IN')}`}</div>
                  </div>
                </div>

                {/* Date Filter */}
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={startDate}
                    onChange={e => setStartDate(e.target.value)}
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                  <span className="text-xs text-slate-400">to</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={e => setEndDate(e.target.value)}
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {payments.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-slate-400 text-xs">
                  No payment records found in selected date range.
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                      <tr>
                        <th className="p-3">RECEIPT NO</th>
                        <th className="p-3">DATE</th>
                        <th className="p-3">MODE</th>
                        <th className="p-3">REF / TXN</th>
                        <th className="p-3 text-right">AMOUNT PAID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {payments.map((p, idx) => (
                        <tr key={p.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="p-3 font-mono font-bold text-slate-900 dark:text-slate-100">{p.receiptNo || p.receipt_no}</td>
                          <td className="p-3 text-slate-600 dark:text-slate-400">{p.paymentDate || p.payment_date}</td>
                          <td className="p-3 text-slate-600 dark:text-slate-400">{p.paymentMode || p.payment_mode}</td>
                          <td className="p-3 font-mono text-slate-500">{p.transactionRef || p.transaction_ref || 'Cash Counter'}</td>
                          <td className="p-3 text-right font-extrabold text-green-600 dark:text-green-400">₹{Number(p.amountPaid || p.amount_paid || 0).toLocaleString('en-IN')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: EXAMS & HALL TICKETS */}
          {activeTab === 'exams' && (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="font-bold text-xs text-slate-800 dark:text-slate-200 mb-2">Academic Examination Results</div>
                {examMarks.length === 0 ? (
                  <div className="text-xs text-slate-400 py-4 text-center">No published exam results found for this student.</div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {examMarks.map((m, idx) => (
                      <div key={m.id || idx} className="p-3 bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{m.subject_id || m.subjectId || 'Subject'}</div>
                        <div className="text-sm font-extrabold text-sky-600 dark:text-sky-400 mt-1">
                          {m.marks_obtained || m.marksObtained} / {m.max_marks || m.maxMarks || 100} ({m.grade || 'A1'})
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: ISSUED ITEMS & ACKNOWLEDGEMENTS */}
          {activeTab === 'issued_items' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Uniforms, Shoes, ID Cards & Books Issued</h3>
                <span className="text-xs text-slate-500">Real verified issuance ledger</span>
              </div>

              {issuedItems.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-slate-400 text-xs">
                  No uniform sets, shoes, or ID cards recorded as issued yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {issuedItems.map((item, idx) => (
                    <div key={item.id || idx} className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-sm text-slate-900 dark:text-slate-100">{item.item_name || item.itemName}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Type: {item.item_type || item.itemType} | Size: {item.size || 'Standard'} | Qty: {item.quantity || 1}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1">
                          Issued by: {item.issued_by || item.issuedBy} on {item.issued_date ? new Date(item.issued_date).toLocaleDateString('en-IN') : 'Recent'}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">
                        {item.status || 'Issued'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: ACTUAL ATTENDANCE RECORDS */}
          {activeTab === 'attendance' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[['Total records', totalAttRecords], ['Present', presentAttRecords], ['Absent', absentAttRecords], ['Late', lateAttRecords]].map(([label, value]) => <div key={String(label)} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3"><div className="text-slate-500">{label}</div><div className="text-xl font-black">{value}</div></div>)}
                <div className="col-span-2 sm:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 p-4"><div className="font-bold">Overall recorded attendance</div><div className="text-xl font-black text-teal-600">{calculatedAttendancePct === null ? 'No data' : `${calculatedAttendancePct}%`}</div></div>
              </div>
              {attendanceRecords.length ? <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800"><table className="w-full text-left"><thead className="bg-slate-100 dark:bg-slate-800"><tr><th className="p-3">Date</th><th className="p-3">Status</th><th className="p-3">Remarks</th></tr></thead><tbody>{attendanceRecords.map((row: any, index: number) => <tr key={row.id || index} className="border-t border-slate-100 dark:border-slate-800"><td className="p-3">{row.date || row.attendance_date || row.created_at || '—'}</td><td className="p-3 font-bold">{row.status || '—'}</td><td className="p-3">{row.remarks || row.remark || '—'}</td></tr>)}</tbody></table></div> : <p className="py-8 text-center text-slate-500">No attendance records found for this student in the selected date range.</p>}
            </div>
          )}

          {activeTab === 'behaviour_counselling' && (
            <StudentBehaviourCounsellingSection
              studentId={student.id}
              currentRole={String(currentRole)}
            />
          )}

          {/* TAB 7: TIMELINE */}
          {activeTab === 'timeline' && (
            <div className="space-y-4">
              <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Chronological Event Feed</div>
              <div className="relative border-l-2 border-slate-200 dark:border-slate-700 ml-3 space-y-4 pl-4">
                <div className="relative">
                  <div className="absolute -left-[21px] top-1.5 w-3 h-3 rounded-full bg-sky-500" />
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Scholar Enrolled into {student.classGrade}</div>
                  <div className="text-[10px] text-slate-400">Admission No: {student.admissionNo || student.studentId}</div>
                </div>
              </div>
            </div>
          )}

        </div>
        {/* No ProfilePhotoCropperModal needed here as it's inside ProfilePhotoUploader */}
      </div>
    </div>
  );
};
