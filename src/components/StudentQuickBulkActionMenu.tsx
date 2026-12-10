import React, { useState, useRef, useEffect } from 'react';
import {
  CheckSquare,
  Square,
  Users,
  Send,
  Download,
  RefreshCw,
  X,
  Check,
  AlertTriangle,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  FileCheck2,
  Award,
  ShieldAlert,
  ShieldCheck,
  CreditCard,
  MessageSquare,
  CalendarCheck,
  GraduationCap
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { SchoolStoreData, Student, StudentStatus, UserRole } from '../types';
import { generateStudentDirectoryPdf } from '../utils/studentExportPdf';
import { recordAuditLog } from '../services/auditService';
import { useTheme } from '../context/ThemeContext';
import { apiClient } from '../services/apiClient';
import { getActiveEvaluatedPlan, PLAN_RANKS, CanonicalPlan, hasFeature, assertFeatureAccess } from '../services/licenseService';

interface StudentQuickBulkActionMenuProps {
  selectedStudentIds: string[];
  allStudents: Student[];
  filteredStudents: Student[];
  currentRole?: UserRole;
  store: SchoolStoreData;
  onClearSelection: () => void;
  onSelectAllFiltered: () => void;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onRefreshStudents?: () => Promise<any> | void;
  onTriggerSmsBroadcast: (
    template: 'Fee Reminder' | 'Event Update' | 'Exam Schedule' | 'Transport Notice' | 'Custom Announcement',
    targetStudents: Student[]
  ) => void;
}

export const StudentQuickBulkActionMenu: React.FC<StudentQuickBulkActionMenuProps> = ({
  selectedStudentIds,
  allStudents,
  filteredStudents,
  currentRole = 'Super Admin',
  store,
  onClearSelection,
  onSelectAllFiltered,
  onUpdateStore,
  onRefreshStudents,
  onTriggerSmsBroadcast
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeMenu, setActiveMenu] = useState<'status' | 'sms' | 'export' | null>(null);
  const [confirmStatusModal, setConfirmStatusModal] = useState<StudentStatus | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [isMinimized, setIsMinimized] = useState(false);
  const [evaluatedPlan, setEvaluatedPlan] = useState<CanonicalPlan>(() => getActiveEvaluatedPlan());

  useEffect(() => {
    const handlePlanChange = () => setEvaluatedPlan(getActiveEvaluatedPlan());
    window.addEventListener('teqverse-preview-plan-changed', handlePlanChange);
    return () => window.removeEventListener('teqverse-preview-plan-changed', handlePlanChange);
  }, []);

  const canSms = hasFeature('sms', evaluatedPlan);
  const canBulkExport = hasFeature('bulkExport', evaluatedPlan);

  const menuRef = useRef<HTMLDivElement>(null);

  // Close menus on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setActiveMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const showToast = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  const selectedStudents = allStudents.filter(s => selectedStudentIds.includes(s.id));
  const count = selectedStudentIds.length;

  // Authorization Helpers
  const normalizedRole = (currentRole || 'Super Admin').toLowerCase();

  const isStatusUpdateAuthorized =
    normalizedRole.includes('admin') ||
    normalizedRole.includes('principal') ||
    normalizedRole.includes('coordinator');

  const isSmsAuthorized =
    normalizedRole.includes('admin') ||
    normalizedRole.includes('principal') ||
    normalizedRole.includes('coordinator') ||
    normalizedRole.includes('teacher');

  const isExportAuthorized =
    normalizedRole.includes('admin') ||
    normalizedRole.includes('principal') ||
    normalizedRole.includes('coordinator') ||
    normalizedRole.includes('teacher') ||
    normalizedRole.includes('accountant');

  // 1. Status Update Execution
  const handleExecuteStatusUpdate = async (newStatus: StudentStatus) => {
    if (!isStatusUpdateAuthorized) {
      showToast(
        `Access Denied: Role '${currentRole}' is not authorized to perform mass student status updates. Requires Super Admin or Principal.`,
        'error'
      );
      setConfirmStatusModal(null);
      setActiveMenu(null);
      return;
    }

    setIsUpdatingStatus(true);
    try {
      const results = await Promise.all(
        selectedStudentIds.map(async id => {
          const res = await apiClient.updateStudent(id, { status: newStatus });
          return { id, ok: res.status === 200 && Boolean(res.data?.student), error: res.error };
        })
      );
      const succeededIds = results.filter(r => r.ok).map(r => r.id);
      const failed = results.filter(r => !r.ok);

      if (succeededIds.length === 0) {
        showToast(failed[0]?.error || 'Failed to update student status on the school server.', 'error');
        return;
      }

      if (onRefreshStudents) {
        await onRefreshStudents();
      } else {
        onUpdateStore(prev => ({
          ...prev,
          students: prev.students.map(s =>
            succeededIds.includes(s.id) ? { ...s, status: newStatus } : s
          )
        }));
      }

      recordAuditLog(
        store,
        onUpdateStore,
        'usr-op',
        currentRole || 'Super Admin',
        currentRole || 'Super Admin',
        'STATUS_CHANGE',
        'students',
        `bulk-${Date.now()}`,
        `Mass Status: ${succeededIds.length} scholars to ${newStatus}`,
        null,
        { count: succeededIds.length, newStatus, studentIds: succeededIds },
        false
      );

      if (failed.length > 0) {
        showToast(`Updated ${succeededIds.length} scholars, but ${failed.length} failed (${failed[0]?.error || 'server error'}).`, 'error');
      } else {
        showToast(`Successfully updated status of ${succeededIds.length} scholars to '${newStatus}'!`, 'success');
      }
    } finally {
      setIsUpdatingStatus(false);
      setConfirmStatusModal(null);
      setActiveMenu(null);
    }
  };

  // 2. SMS Broadcast Trigger
  const handleTriggerSms = (
    template: 'Fee Reminder' | 'Event Update' | 'Exam Schedule' | 'Transport Notice' | 'Custom Announcement'
  ) => {
    try {
      assertFeatureAccess('sms', evaluatedPlan);
    } catch (err: any) {
      window.dispatchEvent(
        new CustomEvent('open-feature-locked-modal', {
          detail: {
            featureKey: 'sms',
            featureName: 'SMS Broadcast',
            requiredPlan: 'PRO',
            currentPlan: evaluatedPlan
          }
        })
      );
      showToast(`Feature Locked: SMS Broadcast requires Professional (PRO) Plan.`, 'error');
      setActiveMenu(null);
      return;
    }

    if (!isSmsAuthorized) {
      showToast(
        `Access Denied: Role '${currentRole}' is not authorized to trigger bulk SMS broadcasts.`,
        'error'
      );
      setActiveMenu(null);
      return;
    }

    if (selectedStudents.length === 0) {
      showToast('Please select at least one student for SMS broadcast.', 'info');
      return;
    }

    onTriggerSmsBroadcast(template, selectedStudents);
    setActiveMenu(null);
  };

  // 3. Document Exports
  const handleExportExcel = () => {
    try {
      assertFeatureAccess('bulkExport', evaluatedPlan);
    } catch (err: any) {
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
      showToast(`Feature Locked: Bulk Excel Export requires Professional (PRO) Plan.`, 'error');
      return;
    }

    if (!isExportAuthorized) {
      showToast(`Access Denied: Role '${currentRole}' cannot export student records.`, 'error');
      return;
    }

    try {
      const dataRows = selectedStudents.map((s, idx) => {
        const parent = store.parents?.find(p => p.studentIds?.includes(s.id));
        return {
          'S.No': idx + 1,
          'Admission No': s.admissionNo || '',
          'Roll No': s.rollNo || '',
          'Full Name': `${s.firstName} ${s.lastName}`,
          'Class Grade': s.classGrade,
          Section: s.section || '',
          Gender: s.gender,
          DOB: s.dob,
          'Blood Group': s.bloodGroup || '',
          Status: s.status,
          'Commute Type': s.commuteType || '',
          'Father Name': s.fatherName || parent?.fatherName || '',
          'Mother Name': s.motherName || parent?.motherName || '',
          'Primary Phone': s.parentPhone || s.fatherPhone || parent?.phone || '',
          Email: s.parentEmail || s.fatherEmail || parent?.email || '',
          Address: s.address || parent?.address || ''
        };
      });

      const ws = XLSX.utils.json_to_sheet(dataRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Selected Scholars');

      const dateStr = new Date().toISOString().split('T')[0];
      XLSX.writeFile(wb, `TEQVERSE_Scholars_BulkExport_${dateStr}.xlsx`);

      recordAuditLog(
        store,
        onUpdateStore,
        'usr-op',
        currentRole || 'Super Admin',
        currentRole || 'Super Admin',
        'UPDATE',
        'students',
        `export-${Date.now()}`,
        `Exported Excel sheet of ${count} scholars`,
        null,
        { count, format: 'xlsx' },
        false
      );

      showToast(`Excel export completed for ${count} scholars!`, 'success');
      setActiveMenu(null);
    } catch (e) {
      showToast('Failed to export Excel file. Please try again.', 'error');
    }
  };

  const handleExportCsv = () => {
    try {
      assertFeatureAccess('bulkExport', evaluatedPlan);
    } catch (err: any) {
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
      showToast(`Feature Locked: CSV Export requires Professional (PRO) Plan.`, 'error');
      return;
    }

    if (!isExportAuthorized) {
      showToast(`Access Denied: Role '${currentRole}' cannot export student records.`, 'error');
      return;
    }

    try {
      const headers = ['Admission No', 'Roll No', 'Full Name', 'Class', 'Section', 'Gender', 'DOB', 'Status', 'Phone'];
      const rows = selectedStudents.map(s => {
        const parent = store.parents?.find(p => p.studentIds?.includes(s.id));
        return [
          s.admissionNo || '',
          s.rollNo || '',
          `"${s.firstName} ${s.lastName}"`,
          s.classGrade,
          s.section || '',
          s.gender,
          s.dob,
          s.status,
          s.parentPhone || s.fatherPhone || parent?.phone || ''
        ].join(',');
      });

      const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `TEQVERSE_Scholars_${count}_${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast(`CSV export completed for ${count} scholars!`, 'success');
      setActiveMenu(null);
    } catch (e) {
      showToast('Failed to export CSV. Please try again.', 'error');
    }
  };

  const handleExportPdf = () => {
    if (!isExportAuthorized) {
      showToast(`Access Denied: Role '${currentRole}' cannot export student records.`, 'error');
      return;
    }

    try {
      const ok = generateStudentDirectoryPdf({
        title: `Official Roster - ${count} Selected Scholars`,
        subtitle: `Selected Cohort Export (${store.profile.academicYear || '2026-2027'})`,
        filterSummary: `Selection of ${count} scholars across active classes`,
        schoolProfile: store.profile,
        students: selectedStudents,
        filename: `TEQVERSE_Directory_Selected_${count}.pdf`
      });

      if (ok) {
        showToast(`PDF Directory successfully generated for ${count} scholars!`, 'success');
      } else {
        showToast('PDF generation could not complete.', 'error');
      }
      setActiveMenu(null);
    } catch (e) {
      showToast('Failed to generate PDF.', 'error');
    }
  };

  const handleExportBonafideManifest = () => {
    if (!isExportAuthorized) {
      showToast(`Access Denied: Role '${currentRole}' cannot export student records.`, 'error');
      return;
    }

    try {
      const dataRows = selectedStudents.map((s, idx) => {
        const parent = store.parents?.find(p => p.studentIds?.includes(s.id));
        return {
          'Certificate Token': `BON-${Date.now().toString().slice(-4)}-${idx + 1}`,
          'Scholar Name': `${s.firstName} ${s.lastName}`,
          'Admission No': s.admissionNo,
          'Class & Section': `${s.classGrade} - ${s.section || 'A'}`,
          'Father Name': s.fatherName || parent?.fatherName || '',
          'Mother Name': s.motherName || parent?.motherName || '',
          'Date of Birth': s.dob,
          'Academic Session': store.profile.academicYear,
          'Affiliation Board': store.profile.board,
          Status: s.status,
          'Issued Date': new Date().toLocaleDateString('en-IN')
        };
      });

      const ws = XLSX.utils.json_to_sheet(dataRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Bonafide Manifest');
      XLSX.writeFile(wb, `TEQVERSE_Bonafide_Certificate_Manifest_${count}.xlsx`);

      showToast(`Bonafide Certificate Manifest exported for ${count} scholars!`, 'success');
      setActiveMenu(null);
    } catch {
      showToast('Export failed.', 'error');
    }
  };

  // If no students are selected, render an un-obtrusive floating shortcut pill
  if (count === 0) {
    return (
      <div className="fixed bottom-6 right-6 z-30 print:hidden select-none animate-in fade-in duration-200">
        <button
          onClick={onSelectAllFiltered}
          className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border shadow-lg cursor-pointer transition-all duration-150 hover:scale-102 ${
            isDark
              ? 'bg-[#031838] border-sky-500/30 text-sky-300 hover:bg-[#062657] hover:border-sky-400'
              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50 hover:border-sky-500'
          }`}
          title="Select all filtered students for bulk action"
        >
          <CheckSquare className="w-3.5 h-3.5 text-sky-400" />
          <span>Quick Bulk Select ({filteredStudents.length})</span>
        </button>
      </div>
    );
  }

  return (
    <div
      ref={menuRef}
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 print:hidden select-none max-w-4xl w-[96%] sm:w-auto animate-in slide-in-from-bottom-4 duration-200"
    >
      {/* Toast Notification Banner */}
      {toastMessage && (
        <div
          className={`mb-2 mx-auto px-4 py-2 rounded-xl text-xs font-bold shadow-xl flex items-center justify-center gap-2 transition-all ${
            toastMessage.type === 'error'
              ? 'bg-rose-600 text-white'
              : toastMessage.type === 'info'
              ? 'bg-sky-600 text-white'
              : 'bg-emerald-600 text-white'
          }`}
        >
          {toastMessage.type === 'error' ? (
            <ShieldAlert className="w-4 h-4" />
          ) : (
            <Check className="w-4 h-4" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Main Floating Action Container */}
      <div
        className={`rounded-2xl border shadow-2xl p-2 sm:p-2.5 backdrop-blur-xl transition-all ${
          isDark
            ? 'bg-[#03152e]/95 border-sky-500/30 shadow-sky-950/40 text-slate-100'
            : 'bg-white/95 border-slate-300 shadow-slate-900/15 text-slate-900'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          {/* Selected Count Indicator */}
          <div className="flex items-center gap-2 pl-2">
            <div className="w-7 h-7 rounded-lg bg-sky-500/20 text-sky-400 border border-sky-500/30 flex items-center justify-center font-black text-xs">
              {count}
            </div>
            <div className="text-xs font-bold whitespace-nowrap">
              <span>{count} {count === 1 ? 'Scholar' : 'Scholars'}</span>
              <span className={`hidden md:inline ml-1 text-[11px] font-normal ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Selected
              </span>
            </div>
          </div>

          {/* Action Buttons Group */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* 1. Mass Status Update Dropdown */}
            <div className="relative">
              <button
                onClick={() => setActiveMenu(activeMenu === 'status' ? null : 'status')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  activeMenu === 'status'
                    ? 'bg-sky-500 text-white shadow-md shadow-sky-500/25'
                    : isDark
                    ? 'bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 border border-slate-700/60'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                }`}
              >
                <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
                <span>Mass Status</span>
                <ChevronUp className={`w-3.5 h-3.5 transition-transform ${activeMenu === 'status' ? 'rotate-180' : ''}`} />
              </button>

              {/* Status Dropdown Popover */}
              {activeMenu === 'status' && (
                <div
                  className={`absolute bottom-full mb-2 left-0 sm:left-auto sm:right-0 w-64 rounded-xl border shadow-2xl p-2 z-50 animate-in zoom-in-95 ${
                    isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 text-slate-400 border-b border-slate-700/40 mb-1 flex items-center justify-between">
                    <span>Update {count} Scholars</span>
                    {isStatusUpdateAuthorized ? (
                      <span className="text-emerald-400 flex items-center gap-1"><ShieldCheck className="w-3 h-3" /> Authorized</span>
                    ) : (
                      <span className="text-rose-400 flex items-center gap-1"><ShieldAlert className="w-3 h-3" /> Locked</span>
                    )}
                  </div>

                  <div className="space-y-0.5">
                    {[
                      { status: 'Active' as StudentStatus, label: 'Mark as Active', color: 'text-emerald-500', desc: 'Current attending scholars' },
                      { status: 'Inactive' as StudentStatus, label: 'Mark as Inactive', color: 'text-amber-500', desc: 'Temporarily on hold' },
                      { status: 'Suspended' as StudentStatus, label: 'Mark as Suspended', color: 'text-rose-500', desc: 'Disciplinary suspension' },
                      { status: 'Promoted' as StudentStatus, label: 'Mark as Promoted', color: 'text-sky-500', desc: 'Promoted to next grade' },
                      { status: 'Graduated' as StudentStatus, label: 'Mark as Graduated', color: 'text-purple-500', desc: 'Passed final school board' },
                      { status: 'Alumni' as StudentStatus, label: 'Mark as Alumni', color: 'text-indigo-500', desc: 'Registered in alumni network' },
                      { status: 'TC Issued' as StudentStatus, label: 'Mark as TC Issued', color: 'text-orange-500', desc: 'Transfer Certificate given' },
                      { status: 'Left School' as StudentStatus, label: 'Mark as Left School', color: 'text-slate-400', desc: 'Withdrawn from register' }
                    ].map(item => (
                      <button
                        key={item.status}
                        onClick={() => setConfirmStatusModal(item.status)}
                        className={`w-full flex items-start gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs font-semibold cursor-pointer transition-colors ${
                          isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full mt-1 shrink-0 ${item.color.replace('text-', 'bg-')}`} />
                        <div className="flex-1 truncate">
                          <div className={item.color}>{item.label}</div>
                          <div className="text-[10px] text-slate-400 font-normal truncate">{item.desc}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 2. SMS Broadcast Trigger */}
            <div className="relative">
              <button
                onClick={() => {
                  if (!canSms) {
                    window.dispatchEvent(
                      new CustomEvent('open-feature-locked-modal', {
                        detail: {
                          featureKey: 'sms',
                          featureName: 'SMS Broadcast',
                          requiredPlan: 'PRO',
                          currentPlan: evaluatedPlan
                        }
                      })
                    );
                    return;
                  }
                  setActiveMenu(activeMenu === 'sms' ? null : 'sms');
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  activeMenu === 'sms'
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-600/25'
                    : isDark
                    ? 'bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 border border-slate-700/60'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 text-purple-400" />
                <span>SMS Broadcast</span>
                {!canSms ? (
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    🔒 PRO
                  </span>
                ) : (
                  <ChevronUp className={`w-3.5 h-3.5 transition-transform ${activeMenu === 'sms' ? 'rotate-180' : ''}`} />
                )}
              </button>

              {/* SMS Templates Popover */}
              {activeMenu === 'sms' && (
                <div
                  className={`absolute bottom-full mb-2 left-0 sm:left-auto sm:right-0 w-64 rounded-xl border shadow-2xl p-2 z-50 animate-in zoom-in-95 ${
                    isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 text-slate-400 border-b border-slate-700/40 mb-1 flex items-center justify-between">
                    <span>Broadcast to {count} Parents</span>
                    <span className="text-purple-400 font-mono">SMS + WhatsApp</span>
                  </div>

                  <div className="space-y-0.5">
                    {[
                      { template: 'Fee Reminder' as const, label: 'Fee Reminder Notice', icon: CreditCard, color: 'text-amber-400' },
                      { template: 'Transport Notice' as const, label: 'Transport / Bus Alert', icon: CalendarCheck, color: 'text-sky-400' },
                      { template: 'Exam Schedule' as const, label: 'Exam Timetable & Passes', icon: FileCheck2, color: 'text-emerald-400' },
                      { template: 'Event Update' as const, label: 'School Event & PTM Notice', icon: Users, color: 'text-indigo-400' },
                      { template: 'Custom Announcement' as const, label: 'Custom Message Broadcast', icon: Send, color: 'text-purple-400' }
                    ].map(item => (
                      <button
                        key={item.template}
                        onClick={() => handleTriggerSms(item.template)}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs font-semibold cursor-pointer transition-colors ${
                          isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                        }`}
                      >
                        <item.icon className={`w-3.5 h-3.5 ${item.color}`} />
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 3. Document Exports Dropdown */}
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
                  setActiveMenu(activeMenu === 'export' ? null : 'export');
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  activeMenu === 'export'
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/25'
                    : isDark
                    ? 'bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 border border-slate-700/60'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                }`}
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span>Export Documents</span>
                {!canBulkExport ? (
                  <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    🔒 PRO
                  </span>
                ) : (
                  <ChevronUp className={`w-3.5 h-3.5 transition-transform ${activeMenu === 'export' ? 'rotate-180' : ''}`} />
                )}
              </button>

              {/* Exports Popover */}
              {activeMenu === 'export' && (
                <div
                  className={`absolute bottom-full mb-2 right-0 w-64 rounded-xl border shadow-2xl p-2 z-50 animate-in zoom-in-95 ${
                    isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider px-2 py-1 text-slate-400 border-b border-slate-700/40 mb-1">
                    Export {count} Scholars
                  </div>

                  <div className="space-y-0.5">
                    <button
                      onClick={handleExportExcel}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-xs font-semibold cursor-pointer transition-colors ${
                        isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Export to Excel (.xlsx)</span>
                      </div>
                      <span className="text-[9px] font-mono text-emerald-400">Excel</span>
                    </button>

                    <button
                      onClick={handleExportCsv}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-xs font-semibold cursor-pointer transition-colors ${
                        isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-sky-400" />
                        <span>Export Raw CSV</span>
                      </div>
                      <span className="text-[9px] font-mono text-sky-400">CSV</span>
                    </button>

                    <button
                      onClick={handleExportPdf}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-xs font-semibold cursor-pointer transition-colors ${
                        isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <FileCheck2 className="w-3.5 h-3.5 text-rose-400" />
                        <span>Export PDF Directory</span>
                      </div>
                      <span className="text-[9px] font-mono text-rose-400">PDF</span>
                    </button>

                    <button
                      onClick={handleExportBonafideManifest}
                      className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-xs font-semibold cursor-pointer transition-colors ${
                        isDark ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Award className="w-3.5 h-3.5 text-amber-400" />
                        <span>Bonafide Certificate Table</span>
                      </div>
                      <span className="text-[9px] font-mono text-amber-400">Cert</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Select All Filtered Button */}
            {selectedStudentIds.length < filteredStudents.length && (
              <button
                onClick={onSelectAllFiltered}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                  isDark
                    ? 'hover:bg-slate-800 text-sky-400'
                    : 'hover:bg-slate-100 text-sky-600'
                }`}
                title="Select all currently filtered scholars"
              >
                All ({filteredStudents.length})
              </button>
            )}

            {/* Clear Selection Button */}
            <button
              onClick={onClearSelection}
              className={`p-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                isDark
                  ? 'hover:bg-rose-500/20 text-slate-400 hover:text-rose-400'
                  : 'hover:bg-rose-50 text-slate-400 hover:text-rose-600'
              }`}
              title="Clear selection"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modal for Mass Status Update */}
      {confirmStatusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className={`w-full max-w-md rounded-2xl border shadow-2xl p-5 space-y-4 animate-in zoom-in-95 ${
              isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold">Confirm Mass Status Change</h3>
                <p className="text-xs text-slate-400">
                  You are about to modify <strong className="text-sky-400">{count} scholars</strong> simultaneously.
                </p>
              </div>
            </div>

            <div className={`p-3 rounded-xl border text-xs space-y-1.5 ${
              isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}>
              <div className="flex justify-between">
                <span className="text-slate-400">Target Cohort:</span>
                <span className="font-semibold">{count} selected scholars</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Target Status:</span>
                <span className="font-bold text-sky-400">{confirmStatusModal}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Authorized Operator:</span>
                <span className="font-semibold text-emerald-400">{currentRole}</span>
              </div>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              This action will be recorded in the security audit logs and will update roll call rosters and student directory visibility immediately.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                disabled={isUpdatingStatus}
                onClick={() => setConfirmStatusModal(null)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  isDark ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-100 text-slate-600'
                }`}
              >
                Cancel
              </button>
              <button
                disabled={isUpdatingStatus}
                onClick={() => handleExecuteStatusUpdate(confirmStatusModal)}
                className="px-4 py-1.5 rounded-xl text-xs font-bold bg-sky-500 hover:bg-sky-400 text-white shadow-lg shadow-sky-500/25 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isUpdatingStatus ? `Updating ${count} Scholars...` : `Confirm & Update ${count} Scholars`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
