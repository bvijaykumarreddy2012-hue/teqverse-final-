import React, { useState, useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Wrench,
  Sparkles,
  Save,
  RotateCcw,
  Download,
  Filter,
  Search,
  Users,
  Phone,
  Calendar,
  MapPin,
  Check,
  X,
  FileSpreadsheet,
  ArrowRight,
  ShieldAlert,
  ChevronDown
} from 'lucide-react';
import { SchoolStoreData, Student, UserRole } from '../types';
import { recordAuditLog } from '../services/auditService';
import { syncEngine } from '../services/syncEngine';
import { apiClient } from '../services/apiClient';
import { exportToCsv } from '../services/schoolStore';

export interface StudentDataQualityDiagnosticViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onRefreshStudents?: () => Promise<any> | void;
  currentRole?: UserRole;
  onClose?: () => void;
}

export type MissingFieldKey =
  | 'admissionNo'
  | 'parentPhone'
  | 'dob'
  | 'fatherName'
  | 'section'
  | 'gender'
  | 'address';

export interface FieldIssue {
  key: MissingFieldKey;
  label: string;
  isMissing: boolean;
  severity: 'critical' | 'warning';
}

export interface StudentDiagnosticItem {
  student: Student;
  issues: FieldIssue[];
  missingCount: number;
  criticalMissingCount: number;
  isComplete: boolean;
}

export const StudentDataQualityDiagnosticView: React.FC<StudentDataQualityDiagnosticViewProps> = ({
  store,
  onUpdateStore,
  onRefreshStudents,
  currentRole = 'Super Admin',
  onClose
}) => {
  const [selectedIssueFilter, setSelectedIssueFilter] = useState<string>('all-issues');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  // In-memory staged edits: studentId -> partial updates
  const [pendingEdits, setPendingEdits] = useState<Record<string, Partial<Student>>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  // Bulk Apply Modal/Drawer State
  const [isBulkBatchModalOpen, setIsBulkBatchModalOpen] = useState(false);
  const [bulkFieldTarget, setBulkFieldTarget] = useState<MissingFieldKey>('section');
  const [bulkFieldValue, setBulkFieldValue] = useState<string>('');

  const activeStudents = useMemo(() => {
    return (store.students || []).filter(s => !s.isDeleted);
  }, [store.students]);

  // Evaluate completeness & missing fields for every student
  const diagnosticItems = useMemo<StudentDiagnosticItem[]>(() => {
    return activeStudents.map(student => {
      // Merge with pending edits if any exist
      const effective: Student = {
        ...student,
        ...(pendingEdits[student.id] || {})
      };

      const issues: FieldIssue[] = [
        {
          key: 'admissionNo',
          label: 'Admission Number',
          isMissing: !effective.admissionNo || effective.admissionNo.trim() === '' || effective.admissionNo.startsWith('TEMP-'),
          severity: 'critical'
        },
        {
          key: 'parentPhone',
          label: 'Parent Mobile Phone',
          isMissing: !effective.parentPhone || effective.parentPhone.trim() === '' || effective.parentPhone.trim().length < 8,
          severity: 'critical'
        },
        {
          key: 'fatherName',
          label: 'Father / Guardian Name',
          isMissing: (!effective.fatherName || effective.fatherName.trim() === '') && (!effective.parentName || effective.parentName.trim() === ''),
          severity: 'critical'
        },
        {
          key: 'dob',
          label: 'Date of Birth',
          isMissing: !effective.dob || effective.dob.trim() === '',
          severity: 'critical'
        },
        {
          key: 'section',
          label: 'Class Section',
          isMissing: !effective.section || effective.section.trim() === '',
          severity: 'warning'
        },
        {
          key: 'gender',
          label: 'Gender',
          isMissing: !effective.gender || effective.gender.trim() === '',
          severity: 'warning'
        },
        {
          key: 'address',
          label: 'Home Address',
          isMissing: !effective.address || effective.address.trim() === '',
          severity: 'warning'
        }
      ];

      const missingCount = issues.filter(i => i.isMissing).length;
      const criticalMissingCount = issues.filter(i => i.isMissing && i.severity === 'critical').length;

      return {
        student: effective,
        issues,
        missingCount,
        criticalMissingCount,
        isComplete: missingCount === 0
      };
    });
  }, [activeStudents, pendingEdits]);

  // Aggregate Quality Statistics
  const stats = useMemo(() => {
    const total = diagnosticItems.length;
    const clean = diagnosticItems.filter(d => d.isComplete).length;
    const withIssues = total - clean;
    const missingPhoneCount = diagnosticItems.filter(d => d.issues.some(i => i.key === 'parentPhone' && i.isMissing)).length;
    const missingAdmissionCount = diagnosticItems.filter(d => d.issues.some(i => i.key === 'admissionNo' && i.isMissing)).length;
    const missingDobCount = diagnosticItems.filter(d => d.issues.some(i => i.key === 'dob' && i.isMissing)).length;
    const missingFatherCount = diagnosticItems.filter(d => d.issues.some(i => i.key === 'fatherName' && i.isMissing)).length;
    const missingSectionCount = diagnosticItems.filter(d => d.issues.some(i => i.key === 'section' && i.isMissing)).length;
    const missingAddressCount = diagnosticItems.filter(d => d.issues.some(i => i.key === 'address' && i.isMissing)).length;

    const completenessPct = total > 0 ? Math.round((clean / total) * 100) : 100;

    return {
      total,
      clean,
      withIssues,
      completenessPct,
      missingPhoneCount,
      missingAdmissionCount,
      missingDobCount,
      missingFatherCount,
      missingSectionCount,
      missingAddressCount
    };
  }, [diagnosticItems]);

  // Filtered rows for diagnostic table
  const filteredDiagnosticItems = useMemo(() => {
    return diagnosticItems.filter(item => {
      // 1. Issue Type Filter
      if (selectedIssueFilter === 'all-issues' && item.isComplete) {
        return false;
      }
      if (selectedIssueFilter === 'clean' && !item.isComplete) {
        return false;
      }
      if (selectedIssueFilter === 'all-records') {
        // Show all
      } else if (selectedIssueFilter !== 'all-issues' && selectedIssueFilter !== 'clean') {
        const matchesField = item.issues.some(i => i.key === selectedIssueFilter && i.isMissing);
        if (!matchesField) return false;
      }

      // 2. Class Filter
      if (selectedClassFilter !== 'all' && item.student.classGrade !== selectedClassFilter) {
        return false;
      }

      // 3. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const fullName = `${item.student.firstName || ''} ${item.student.lastName || ''}`.toLowerCase();
        const adm = (item.student.admissionNo || '').toLowerCase();
        const phone = (item.student.parentPhone || '').toLowerCase();
        const guardian = (item.student.fatherName || item.student.parentName || '').toLowerCase();
        if (!fullName.includes(q) && !adm.includes(q) && !phone.includes(q) && !guardian.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [diagnosticItems, selectedIssueFilter, selectedClassFilter, searchQuery]);

  // Available classes in the school
  const classOptions = useMemo(() => {
    return Array.from(new Set(activeStudents.map(s => s.classGrade).filter(Boolean))).sort();
  }, [activeStudents]);

  // Stage inline cell edit
  const handleCellEdit = (studentId: string, field: keyof Student, value: string) => {
    setPendingEdits(prev => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [field]: value
      }
    }));
  };

  // Revert staged edit for one student
  const handleRevertStudent = (studentId: string) => {
    setPendingEdits(prev => {
      const next = { ...prev };
      delete next[studentId];
      return next;
    });
  };

  // Checkbox Selection
  const toggleSelectAll = () => {
    if (selectedStudentIds.length === filteredDiagnosticItems.length) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(filteredDiagnosticItems.map(d => d.student.id));
    }
  };

  const toggleSelectStudent = (id: string) => {
    setSelectedStudentIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  // Automated Quick Fix: Auto-Generate Valid Admission Numbers
  const handleAutoGenerateAdmissionNumbers = () => {
    const targetStudents = activeStudents.filter(s => {
      const pendingAdm = pendingEdits[s.id]?.admissionNo;
      const currentAdm = pendingAdm !== undefined ? pendingAdm : s.admissionNo;
      return !currentAdm || currentAdm.trim() === '' || currentAdm.startsWith('TEMP-');
    });

    if (targetStudents.length === 0) {
      setFeedbackBanner({
        type: 'info',
        message: 'All active student profiles already have valid admission numbers.'
      });
      return;
    }

    const currentYear = new Date().getFullYear();
    const existingAdmNumbers = new Set(activeStudents.map(s => s.admissionNo).filter(Boolean));

    let nextNumber = 101;
    const newEdits: Record<string, Partial<Student>> = { ...pendingEdits };

    targetStudents.forEach(student => {
      let candidate = `TV-${currentYear}-${String(nextNumber).padStart(4, '0')}`;
      while (existingAdmNumbers.has(candidate)) {
        nextNumber++;
        candidate = `TV-${currentYear}-${String(nextNumber).padStart(4, '0')}`;
      }
      existingAdmNumbers.add(candidate);
      newEdits[student.id] = {
        ...(newEdits[student.id] || {}),
        admissionNo: candidate
      };
      nextNumber++;
    });

    setPendingEdits(newEdits);
    setFeedbackBanner({
      type: 'success',
      message: `Generated standard sequence admission numbers for ${targetStudents.length} students. Click "Save All Fixes" to commit.`
    });
  };

  // Automated Quick Fix: Batch Fill Default Section 'A'
  const handleAutoAssignDefaultSection = () => {
    const targetStudents = activeStudents.filter(s => {
      const pendingSec = pendingEdits[s.id]?.section;
      const currentSec = pendingSec !== undefined ? pendingSec : s.section;
      return !currentSec || currentSec.trim() === '';
    });

    if (targetStudents.length === 0) {
      setFeedbackBanner({
        type: 'info',
        message: 'All students already have an assigned class section.'
      });
      return;
    }

    const newEdits: Record<string, Partial<Student>> = { ...pendingEdits };
    targetStudents.forEach(s => {
      newEdits[s.id] = {
        ...(newEdits[s.id] || {}),
        section: 'A'
      };
    });

    setPendingEdits(newEdits);
    setFeedbackBanner({
      type: 'success',
      message: `Assigned Section 'A' to ${targetStudents.length} students without sections. Click "Save All Fixes" to commit.`
    });
  };

  // Automated Quick Fix: Batch Set Default City/State/Pincode from School Profile
  const handleAutoFillDefaultAddress = () => {
    const defaultCity = store.profile?.city || 'Hyderabad';
    const defaultState = store.profile?.state || 'Telangana';
    const defaultPin = store.profile?.pincode || '500001';

    const targetStudents = activeStudents.filter(s => {
      const pendingCity = pendingEdits[s.id]?.city;
      const currentCity = pendingCity !== undefined ? pendingCity : s.city;
      return !currentCity || currentCity.trim() === '';
    });

    if (targetStudents.length === 0) {
      setFeedbackBanner({
        type: 'info',
        message: 'All students have address demographic details recorded.'
      });
      return;
    }

    const newEdits: Record<string, Partial<Student>> = { ...pendingEdits };
    targetStudents.forEach(s => {
      newEdits[s.id] = {
        ...(newEdits[s.id] || {}),
        city: defaultCity,
        state: defaultState,
        pincode: defaultPin,
        address: s.address || `${s.classGrade || 'Campus'} Student Residence, ${defaultCity}`
      };
    });

    setPendingEdits(newEdits);
    setFeedbackBanner({
      type: 'success',
      message: `Populated standard institutional address parameters for ${targetStudents.length} scholars.`
    });
  };

  // Apply Bulk Field Value to Selected Students
  const handleApplyBulkBatch = () => {
    if (selectedStudentIds.length === 0) {
      setFeedbackBanner({ type: 'error', message: 'Please select at least one student checkbox.' });
      return;
    }
    if (!bulkFieldValue.trim()) {
      setFeedbackBanner({ type: 'error', message: 'Please enter a replacement value.' });
      return;
    }

    const newEdits = { ...pendingEdits };
    selectedStudentIds.forEach(id => {
      newEdits[id] = {
        ...(newEdits[id] || {}),
        [bulkFieldTarget]: bulkFieldValue.trim()
      };
    });

    setPendingEdits(newEdits);
    setIsBulkBatchModalOpen(false);
    setBulkFieldValue('');
    setFeedbackBanner({
      type: 'success',
      message: `Staged bulk value update for ${selectedStudentIds.length} students. Click "Save All Fixes" to commit.`
    });
  };

  // Commit All Pending Edits to Server Backend and Local Store
  const handleSaveAllEdits = async () => {
    const editedIds = Object.keys(pendingEdits);
    if (editedIds.length === 0) {
      setFeedbackBanner({ type: 'info', message: 'No pending changes to save.' });
      return;
    }

    setIsSaving(true);
    setFeedbackBanner(null);

    try {
      const results = await Promise.all(
        editedIds.map(async id => {
          const original = store.students.find(s => s.id === id);
          if (!original) return { id, ok: false, error: 'Student not found', offline: false };
          const payload = {
            ...original,
            ...pendingEdits[id],
            version: ((original as any).version || 1) + 1
          };
          const res = await apiClient.updateStudent(id, payload);
          const isNetworkError = res.status === 0;
          if (res.status === 200 && res.data?.student) {
            return { id, ok: true, student: res.data.student, offline: false };
          }
          if (isNetworkError) {
            syncEngine.enqueueOperation('student', 'UPDATE', payload.id, payload, payload.version);
            return { id, ok: true, student: payload, offline: true };
          }
          return { id, ok: false, error: res.error || 'Server rejected update', offline: false };
        })
      );

      const succeeded = results.filter(r => r.ok);
      const failed = results.filter(r => !r.ok);

      if (succeeded.length === 0) {
        setFeedbackBanner({
          type: 'error',
          message: failed[0]?.error || 'Failed to persist student profile edits to server.'
        });
        return;
      }

      const updatedById = new Map(succeeded.map(r => [r.id, r.student]));
      onUpdateStore(prev => ({
        ...prev,
        students: prev.students.map(s => updatedById.get(s.id) || s)
      }));

      if (onRefreshStudents && succeeded.some(r => !r.offline)) {
        await onRefreshStudents();
      }

      const succeededIds = succeeded.map(r => r.id);
      recordAuditLog(
        store,
        onUpdateStore,
        'usr-admin',
        'Super Admin',
        currentRole,
        'BULK_DATA_QUALITY_FIX',
        'students',
        `BULK-${Date.now()}`,
        `Fixed missing mandatory fields across ${succeededIds.length} students`,
        null,
        { editedStudentCount: succeededIds.length, editedIds: succeededIds },
        false
      );

      setPendingEdits(prev => {
        const next = { ...prev };
        succeededIds.forEach(id => delete next[id]);
        return next;
      });
      setSelectedStudentIds(failed.map(f => f.id));

      if (failed.length > 0) {
        setFeedbackBanner({
          type: 'error',
          message: `Saved ${succeededIds.length} student fixes, but ${failed.length} failed (${failed[0]?.error || 'validation error'}).`
        });
      } else {
        setFeedbackBanner({
          type: 'success',
          message: `Successfully validated and committed fixes for ${succeededIds.length} scholar profiles!`
        });
      }
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        message: err.message || 'Failed to persist student profile edits.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Export Data Quality Discrepancy Audit Log
  const handleExportDiscrepancyReport = () => {
    const rows = diagnosticItems
      .filter(d => !d.isComplete)
      .map(d => ({
        'Student ID': d.student.studentId || d.student.id,
        'Admission No': d.student.admissionNo || 'MISSING',
        'First Name': d.student.firstName,
        'Last Name': d.student.lastName,
        'Class': d.student.classGrade,
        'Section': d.student.section || 'MISSING',
        'Parent Phone': d.student.parentPhone || 'MISSING',
        'Guardian / Father': d.student.fatherName || d.student.parentName || 'MISSING',
        'Date of Birth': d.student.dob || 'MISSING',
        'Gender': d.student.gender || 'MISSING',
        'Address': d.student.address || 'MISSING',
        'Total Missing Fields': d.missingCount,
        'Missing Critical Fields': d.issues.filter(i => i.isMissing).map(i => i.label).join('; ')
      }));

    if (rows.length === 0) {
      setFeedbackBanner({
        type: 'info',
        message: 'Great news! No data quality discrepancies found in active student records.'
      });
      return;
    }

    const dateStr = new Date().toISOString().split('T')[0];
    exportToCsv(rows, `TEQVERSE_Student_Data_Quality_Audit_${dateStr}.csv`);
    setFeedbackBanner({
      type: 'success',
      message: `Exported data quality discrepancy audit spreadsheet (${rows.length} incomplete records).`
    });
  };

  const pendingCount = Object.keys(pendingEdits).length;

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Top Banner & Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 border border-slate-800 text-white shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold font-['Outfit'] tracking-tight flex items-center gap-2">
                Student Data Quality & Missing Fields Diagnostics
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-amber-400 text-slate-950">
                  Audit Hub
                </span>
              </h2>
              <p className="text-xs text-slate-300">
                Identifies missing mandatory contact and demographic data with spreadsheet bulk-repair.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportDiscrepancyReport}
            className="px-3 py-1.5 rounded-xl border border-slate-700 bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Download CSV audit report of all incomplete student records"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
            <span>Export Audit Log</span>
          </button>

          {pendingCount > 0 && (
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveAllEdits}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-md shadow-emerald-500/20 transition-all cursor-pointer animate-pulse"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save {pendingCount} Fixes</span>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Real-time Feedback Banner */}
      {feedbackBanner && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in duration-150 ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : feedbackBanner.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
              : 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : feedbackBanner.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 text-sky-500 shrink-0" />
            )}
            <span>{feedbackBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="p-1 rounded opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Cards Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 shadow-xs">
          <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            Data Quality Score
          </div>
          <div className="flex items-baseline gap-1 mt-1">
            <span className={`text-xl font-black ${
              stats.completenessPct >= 90 ? 'text-emerald-500' : stats.completenessPct >= 70 ? 'text-amber-500' : 'text-rose-500'
            }`}>
              {stats.completenessPct}%
            </span>
            <span className="text-[10px] text-slate-400 font-semibold">health</span>
          </div>
          <div className="mt-1 text-[10px] text-slate-400">
            {stats.clean} of {stats.total} pristine
          </div>
        </div>

        <div
          onClick={() => setSelectedIssueFilter('parentPhone')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            selectedIssueFilter === 'parentPhone'
              ? 'border-rose-500 bg-rose-500/10 dark:bg-rose-950/30'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-slate-300'
          }`}
        >
          <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Missing Phone</span>
            <Phone className="w-3 h-3 text-rose-500" />
          </div>
          <div className="text-xl font-black text-rose-600 dark:text-rose-400 mt-1">
            {stats.missingPhoneCount}
          </div>
          <div className="mt-1 text-[10px] text-slate-400">No guardian contact</div>
        </div>

        <div
          onClick={() => setSelectedIssueFilter('admissionNo')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            selectedIssueFilter === 'admissionNo'
              ? 'border-amber-500 bg-amber-500/10 dark:bg-amber-950/30'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-slate-300'
          }`}
        >
          <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Missing Adm #</span>
            <ShieldAlert className="w-3 h-3 text-amber-500" />
          </div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {stats.missingAdmissionCount}
          </div>
          <div className="mt-1 text-[10px] text-slate-400">Unassigned roll/adm</div>
        </div>

        <div
          onClick={() => setSelectedIssueFilter('fatherName')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            selectedIssueFilter === 'fatherName'
              ? 'border-sky-500 bg-sky-500/10 dark:bg-sky-950/30'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-slate-300'
          }`}
        >
          <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Missing Guardian</span>
            <Users className="w-3 h-3 text-sky-500" />
          </div>
          <div className="text-xl font-black text-sky-600 dark:text-sky-400 mt-1">
            {stats.missingFatherCount}
          </div>
          <div className="mt-1 text-[10px] text-slate-400">No parent full name</div>
        </div>

        <div
          onClick={() => setSelectedIssueFilter('dob')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            selectedIssueFilter === 'dob'
              ? 'border-indigo-500 bg-indigo-500/10 dark:bg-indigo-950/30'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-slate-300'
          }`}
        >
          <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Missing DOB</span>
            <Calendar className="w-3 h-3 text-indigo-500" />
          </div>
          <div className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            {stats.missingDobCount}
          </div>
          <div className="mt-1 text-[10px] text-slate-400">Date of birth blank</div>
        </div>

        <div
          onClick={() => setSelectedIssueFilter('section')}
          className={`p-3.5 rounded-xl border transition-all cursor-pointer ${
            selectedIssueFilter === 'section'
              ? 'border-teal-500 bg-teal-500/10 dark:bg-teal-950/30'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-slate-300'
          }`}
        >
          <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Missing Section</span>
            <Filter className="w-3 h-3 text-teal-500" />
          </div>
          <div className="text-xl font-black text-teal-600 dark:text-teal-400 mt-1">
            {stats.missingSectionCount}
          </div>
          <div className="mt-1 text-[10px] text-slate-400">Unmapped class sec</div>
        </div>
      </div>

      {/* Automated Quick-Fix Action Toolbox */}
      <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Wrench className="w-4 h-4 text-amber-500" />
            <span>1-Click Auto-Fixers:</span>
          </span>

          <button
            type="button"
            onClick={handleAutoGenerateAdmissionNumbers}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1 cursor-pointer transition-colors"
            title="Auto-generate formatted sequential admission numbers for all scholars missing one"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Sequence Admission Numbers ({stats.missingAdmissionCount})</span>
          </button>

          <button
            type="button"
            onClick={handleAutoAssignDefaultSection}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1 cursor-pointer transition-colors"
            title="Assign default Section 'A' to all students missing section assignments"
          >
            <Filter className="w-3.5 h-3.5 text-teal-500" />
            <span>Assign Section 'A' ({stats.missingSectionCount})</span>
          </button>

          <button
            type="button"
            onClick={handleAutoFillDefaultAddress}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1 cursor-pointer transition-colors"
            title="Populate institution default city, state, and pincode"
          >
            <MapPin className="w-3.5 h-3.5 text-sky-500" />
            <span>Fill Default City/Pincode</span>
          </button>
        </div>

        {selectedStudentIds.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400">
              {selectedStudentIds.length} scholars selected
            </span>
            <button
              type="button"
              onClick={() => setIsBulkBatchModalOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1 cursor-pointer transition-all"
            >
              <span>Batch Update Selected</span>
            </button>
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search student name, admission #, phone..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-sky-500/40 text-xs"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Issue Filter Selector */}
          <div className="flex items-center gap-1">
            <span className="text-[10px] uppercase font-bold text-slate-400">Show:</span>
            <select
              value={selectedIssueFilter}
              onChange={e => setSelectedIssueFilter(e.target.value)}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
            >
              <option value="all-issues">⚠️ All Incomplete Records ({stats.withIssues})</option>
              <option value="parentPhone">📞 Missing Parent Phone ({stats.missingPhoneCount})</option>
              <option value="admissionNo">🏷️ Missing Admission No ({stats.missingAdmissionCount})</option>
              <option value="fatherName">👨‍👩‍👦 Missing Guardian Name ({stats.missingFatherCount})</option>
              <option value="dob">🎂 Missing Date of Birth ({stats.missingDobCount})</option>
              <option value="section">🏫 Missing Section ({stats.missingSectionCount})</option>
              <option value="address">📍 Missing Address ({stats.missingAddressCount})</option>
              <option value="all-records">📋 All Students ({stats.total})</option>
              <option value="clean">✅ 100% Complete Records ({stats.clean})</option>
            </select>
          </div>

          {/* Class Filter */}
          <div className="flex items-center gap-1">
            <span className="text-[10px] uppercase font-bold text-slate-400">Class:</span>
            <select
              value={selectedClassFilter}
              onChange={e => setSelectedClassFilter(e.target.value)}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-1.5 text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
            >
              <option value="all">All Classes</option>
              {classOptions.map(c => (
                <option key={c} value={c}>
                  Class {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Spreadsheet Inline Bulk Edit Table */}
      <div className="border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider select-none">
                <th className="py-3 px-3.5 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={
                      filteredDiagnosticItems.length > 0 &&
                      selectedStudentIds.length === filteredDiagnosticItems.length
                    }
                    onChange={toggleSelectAll}
                    className="rounded border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-0 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3 min-w-[150px]">Scholar Name</th>
                <th className="py-3 px-3 min-w-[130px]">Class &amp; Section</th>
                <th className="py-3 px-3 min-w-[160px]">
                  Admission No <span className="text-rose-500">*</span>
                </th>
                <th className="py-3 px-3 min-w-[170px]">
                  Parent Phone <span className="text-rose-500">*</span>
                </th>
                <th className="py-3 px-3 min-w-[170px]">Father / Guardian</th>
                <th className="py-3 px-3 min-w-[140px]">Date of Birth</th>
                <th className="py-3 px-3 min-w-[110px]">Gender</th>
                <th className="py-3 px-3 min-w-[180px]">Residential Address</th>
                <th className="py-3 px-3 min-w-[90px] text-center">Health</th>
                <th className="py-3 px-3.5 w-16 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredDiagnosticItems.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-slate-400">
                    <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500 mb-2 opacity-80" />
                    <p className="font-semibold text-sm text-slate-700 dark:text-slate-300">
                      No Records Matching Filter
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      {selectedIssueFilter === 'all-issues'
                        ? 'Congratulations! All student records in this selection meet mandatory data quality standards.'
                        : 'Try adjusting the issue category or search filter.'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredDiagnosticItems.map(item => {
                  const s = item.student;
                  const isModified = Boolean(pendingEdits[s.id]);
                  const isSelected = selectedStudentIds.includes(s.id);

                  const admMissing = item.issues.find(i => i.key === 'admissionNo')?.isMissing;
                  const phoneMissing = item.issues.find(i => i.key === 'parentPhone')?.isMissing;
                  const fatherMissing = item.issues.find(i => i.key === 'fatherName')?.isMissing;
                  const dobMissing = item.issues.find(i => i.key === 'dob')?.isMissing;
                  const secMissing = item.issues.find(i => i.key === 'section')?.isMissing;
                  const genderMissing = item.issues.find(i => i.key === 'gender')?.isMissing;
                  const addrMissing = item.issues.find(i => i.key === 'address')?.isMissing;

                  return (
                    <tr
                      key={s.id}
                      className={`transition-colors ${
                        isModified
                          ? 'bg-amber-50/40 dark:bg-amber-950/20'
                          : isSelected
                          ? 'bg-sky-50/50 dark:bg-sky-950/20'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      {/* Selection Checkbox */}
                      <td className="py-2 px-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectStudent(s.id)}
                          className="rounded border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-0 cursor-pointer"
                        />
                      </td>

                      {/* Student Name */}
                      <td className="py-2 px-3">
                        <div className="font-bold text-slate-900 dark:text-slate-100 leading-snug">
                          {s.firstName} {s.lastName}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          ID: {s.studentId || s.id}
                        </div>
                      </td>

                      {/* Class & Section */}
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {s.classGrade}
                          </span>
                          <span className="text-slate-400">-</span>
                          <input
                            type="text"
                            maxLength={3}
                            placeholder="Sec"
                            value={s.section || ''}
                            onChange={e => handleCellEdit(s.id, 'section', e.target.value.toUpperCase())}
                            className={`w-10 text-center font-bold uppercase rounded-lg border px-1 py-1 text-xs outline-none transition-colors ${
                              secMissing
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 text-amber-700 dark:text-amber-300 ring-1 ring-amber-400/50'
                                : 'bg-transparent border-slate-200 dark:border-slate-800 focus:border-sky-500'
                            }`}
                            title={secMissing ? 'Section is unassigned' : 'Class section'}
                          />
                        </div>
                      </td>

                      {/* Admission Number (Editable) */}
                      <td className="py-2 px-3">
                        <div className="relative">
                          <input
                            type="text"
                            placeholder="Enter Admission #"
                            value={s.admissionNo || ''}
                            onChange={e => handleCellEdit(s.id, 'admissionNo', e.target.value)}
                            className={`w-full font-mono text-xs rounded-lg border px-2 py-1 outline-none transition-colors ${
                              admMissing
                                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 text-rose-700 dark:text-rose-300 ring-1 ring-rose-400/50'
                                : 'bg-transparent border-slate-200 dark:border-slate-800 focus:border-sky-500'
                            }`}
                            title={admMissing ? 'Mandatory Admission Number missing' : 'Admission Number'}
                          />
                          {admMissing && (
                            <AlertTriangle className="w-3 h-3 text-rose-500 absolute right-2 top-2 pointer-events-none" />
                          )}
                        </div>
                      </td>

                      {/* Parent Phone (Editable) */}
                      <td className="py-2 px-3">
                        <div className="relative">
                          <input
                            type="tel"
                            placeholder="10-digit mobile"
                            value={s.parentPhone || ''}
                            onChange={e => handleCellEdit(s.id, 'parentPhone', e.target.value.replace(/[^\d+]/g, ''))}
                            className={`w-full font-mono text-xs rounded-lg border px-2 py-1 outline-none transition-colors ${
                              phoneMissing
                                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 text-rose-700 dark:text-rose-300 ring-1 ring-rose-400/50'
                                : 'bg-transparent border-slate-200 dark:border-slate-800 focus:border-sky-500'
                            }`}
                            title={phoneMissing ? 'Mandatory Parent Phone missing' : 'Parent Mobile Phone'}
                          />
                          {phoneMissing && (
                            <Phone className="w-3 h-3 text-rose-500 absolute right-2 top-2 pointer-events-none" />
                          )}
                        </div>
                      </td>

                      {/* Father / Guardian Name (Editable) */}
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          placeholder="Father/Guardian Name"
                          value={s.fatherName || s.parentName || ''}
                          onChange={e => {
                            handleCellEdit(s.id, 'fatherName', e.target.value);
                            handleCellEdit(s.id, 'parentName', e.target.value);
                          }}
                          className={`w-full text-xs rounded-lg border px-2 py-1 outline-none transition-colors ${
                            fatherMissing
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 text-amber-700 dark:text-amber-300 ring-1 ring-amber-400/50'
                              : 'bg-transparent border-slate-200 dark:border-slate-800 focus:border-sky-500'
                          }`}
                          title={fatherMissing ? 'Guardian Name is missing' : 'Father / Guardian Name'}
                        />
                      </td>

                      {/* Date of Birth (Editable) */}
                      <td className="py-2 px-3">
                        <input
                          type="date"
                          value={s.dob ? s.dob.split('T')[0] : ''}
                          onChange={e => handleCellEdit(s.id, 'dob', e.target.value)}
                          className={`w-full text-xs rounded-lg border px-2 py-1 outline-none transition-colors ${
                            dobMissing
                              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 text-rose-700 dark:text-rose-300 ring-1 ring-rose-400/50'
                              : 'bg-transparent border-slate-200 dark:border-slate-800 focus:border-sky-500'
                          }`}
                          title={dobMissing ? 'Date of birth is missing' : 'Date of Birth'}
                        />
                      </td>

                      {/* Gender (Editable) */}
                      <td className="py-2 px-3">
                        <select
                          value={s.gender || 'Male'}
                          onChange={e => handleCellEdit(s.id, 'gender', e.target.value as any)}
                          className={`w-full text-xs rounded-lg border px-1.5 py-1 outline-none cursor-pointer ${
                            genderMissing
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 text-amber-700 dark:text-amber-300'
                              : 'bg-transparent border-slate-200 dark:border-slate-800 focus:border-sky-500'
                          }`}
                        >
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </select>
                      </td>

                      {/* Residential Address (Editable) */}
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          placeholder="Street address, city"
                          value={s.address || ''}
                          onChange={e => handleCellEdit(s.id, 'address', e.target.value)}
                          className={`w-full text-xs rounded-lg border px-2 py-1 outline-none transition-colors ${
                            addrMissing
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 text-amber-700 dark:text-amber-300'
                              : 'bg-transparent border-slate-200 dark:border-slate-800 focus:border-sky-500'
                          }`}
                          title={addrMissing ? 'Address is unrecorded' : 'Residential Address'}
                        />
                      </td>

                      {/* Record Health Badge */}
                      <td className="py-2 px-3 text-center">
                        {item.isComplete ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                            <CheckCircle2 className="w-3 h-3" />
                            100%
                          </span>
                        ) : item.criticalMissingCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black text-rose-600 dark:text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded-full border border-rose-500/20">
                            <AlertTriangle className="w-3 h-3" />
                            -{item.missingCount}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                            -{item.missingCount}
                          </span>
                        )}
                      </td>

                      {/* Row Action: Revert if modified */}
                      <td className="py-2 px-3.5 text-center">
                        {isModified ? (
                          <button
                            type="button"
                            onClick={() => handleRevertStudent(s.id)}
                            className="p-1 rounded text-amber-600 hover:bg-amber-100 dark:hover:bg-amber-950/40 cursor-pointer"
                            title="Revert staged changes for this student"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-300 dark:text-slate-600 font-mono">
                            ok
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Table Summary Footer */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div>
            Showing <span className="font-bold text-slate-800 dark:text-slate-200">{filteredDiagnosticItems.length}</span> of {activeStudents.length} active scholars
            {pendingCount > 0 && (
              <span className="ml-2 font-bold text-amber-600 dark:text-amber-400">
                • {pendingCount} staged fixes ready to save
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => setPendingEdits({})}
                className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-600 dark:text-slate-300 cursor-pointer transition-colors"
              >
                Discard All
              </button>
            )}

            <button
              type="button"
              disabled={pendingCount === 0 || isSaving}
              onClick={handleSaveAllEdits}
              className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-sm transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Commit All Edits ({pendingCount})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Batch Field Replacement Modal */}
      {isBulkBatchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4 text-xs animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-indigo-500" />
                <span>Batch Apply to {selectedStudentIds.length} Selected Scholars</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsBulkBatchModalOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Select Field to Update
                </label>
                <select
                  value={bulkFieldTarget}
                  onChange={e => setBulkFieldTarget(e.target.value as MissingFieldKey)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 text-slate-900 dark:text-slate-100 outline-none"
                >
                  <option value="section">Class Section</option>
                  <option value="gender">Gender</option>
                  <option value="address">Address / City</option>
                  <option value="parentPhone">Parent Phone Default Prefix</option>
                  <option value="fatherName">Default Guardian Surname</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  New Value for Selected Scholars
                </label>
                {bulkFieldTarget === 'gender' ? (
                  <select
                    value={bulkFieldValue}
                    onChange={e => setBulkFieldValue(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 text-slate-900 dark:text-slate-100 outline-none"
                  >
                    <option value="">-- Choose Gender --</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder={`Enter value for ${bulkFieldTarget}...`}
                    value={bulkFieldValue}
                    onChange={e => setBulkFieldValue(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg p-2 text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500"
                  />
                )}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                This will stage the new value across all {selectedStudentIds.length} checked students. You will still be able to review before final commit.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsBulkBatchModalOpen(false)}
                className="px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApplyBulkBatch}
                className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer shadow-sm"
              >
                Apply to {selectedStudentIds.length} Students
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
