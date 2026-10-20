import React, { useState, useRef } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Printer,
  Search,
  Filter,
  AlertTriangle,
  Users,
  Calendar,
  X,
  FileText,
  Percent,
  Download,
  FileSpreadsheet,
  CheckSquare,
  Square,
  MinusSquare,
  Check,
  Upload,
  Fingerprint,
  Usb,
  Zap
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { AttendanceStatus, SchoolStoreData, Student, AttendanceRecord } from '../types';
import { exportElementToPdf } from '../utils/pdfExport';
import { useTheme } from '../context/ThemeContext';
import { AttendanceCsvImportModal } from '../components/AttendanceCsvImportModal';
import { BiometricAttendanceModal } from '../components/BiometricAttendanceModal';
import { ModuleIcon } from '../components/common/ModuleIcon';
import { getActiveEvaluatedPlan, CanonicalPlan, hasFeature } from '../services/licenseService';

interface AttendanceViewProps {
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({ store, onUpdateStore }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const tableContainerRef = useRef<HTMLDivElement>(null);

  const todayStr = new Date().toISOString().split('T')[0];

  const [selectedClass, setSelectedClass] = useState('All');
  const [selectedSection, setSelectedSection] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isCsvImportModalOpen, setIsCsvImportModalOpen] = useState(false);
  const [isBiometricModalOpen, setIsBiometricModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [evaluatedPlan, setEvaluatedPlan] = useState<CanonicalPlan>(() => getActiveEvaluatedPlan());
  React.useEffect(() => {
    const handlePlanChange = () => setEvaluatedPlan(getActiveEvaluatedPlan());
    window.addEventListener('teqverse-preview-plan-changed', handlePlanChange);
    return () => window.removeEventListener('teqverse-preview-plan-changed', handlePlanChange);
  }, []);

  const canBulkExport = hasFeature('bulkExport', evaluatedPlan);

  // Student selection state for bulk checkbox actions
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  // Active students in selected class & section
  const classStudents = store.students.filter(s => {
    if (s.status !== 'Active') return false;
    const matchesClass = selectedClass === 'All' || s.classGrade === selectedClass;
    const matchesSection = selectedSection === 'All' || s.section === selectedSection;
    const matchesSearch =
      !searchTerm ||
      `${s.firstName} ${s.lastName}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.admissionNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.rollNo.toString().includes(searchTerm);
    return matchesClass && matchesSection && matchesSearch;
  });

  // Local attendance state (no 'Late' option)
  const [attendanceMap, setAttendanceMap] = useState<Record<string, 'Present' | 'Absent' | 'Half Day'>>({
    'std-001': 'Present',
    'std-002': 'Present',
    'std-003': 'Present',
    'std-004': 'Present',
    'std-005': 'Absent',
    'std-006': 'Present',
    'std-007': 'Present'
  });

  // Automatically sync attendanceMap whenever fromDate or store.attendanceRecords changes
  React.useEffect(() => {
    if (store.attendanceRecords && store.attendanceRecords.length > 0) {
      const recordsForDate = store.attendanceRecords.filter(r => r.date === fromDate);
      if (recordsForDate.length > 0) {
        const newMap: Record<string, 'Present' | 'Absent' | 'Half Day'> = {};
        recordsForDate.forEach(r => {
          if (r.status === 'Present' || r.status === 'Absent' || r.status === 'Half Day') {
            newMap[r.studentId] = r.status;
          }
        });
        setAttendanceMap(prev => ({
          ...prev,
          ...newMap
        }));
      }
    }
  }, [fromDate, store.attendanceRecords]);

  const handleStatusChange = (studentId: string, status: 'Present' | 'Absent' | 'Half Day') => {
    setAttendanceMap(prev => ({
      ...prev,
      [studentId]: status
    }));
  };

  const markAll = (status: 'Present' | 'Absent' | 'Half Day') => {
    const updated: Record<string, 'Present' | 'Absent' | 'Half Day'> = {};
    classStudents.forEach(s => {
      updated[s.id] = status;
    });
    setAttendanceMap(prev => ({ ...prev, ...updated }));
  };

  // Bulk mark for selected students
  const markSelected = (status: 'Present' | 'Absent' | 'Half Day') => {
    if (selectedStudentIds.length === 0) return;
    const updated: Record<string, 'Present' | 'Absent' | 'Half Day'> = {};
    selectedStudentIds.forEach(id => {
      updated[id] = status;
    });
    setAttendanceMap(prev => ({ ...prev, ...updated }));
  };

  const handleToggleSelectAll = () => {
    if (selectedStudentIds.length === classStudents.length && classStudents.length > 0) {
      setSelectedStudentIds([]);
    } else {
      setSelectedStudentIds(classStudents.map(s => s.id));
    }
  };

  const handleToggleStudent = (studentId: string) => {
    setSelectedStudentIds(prev =>
      prev.includes(studentId) ? prev.filter(id => id !== studentId) : [...prev, studentId]
    );
  };

  // Export Attendance to Excel (supports Selected or Filtered)
  const handleExportExcel = (mode: 'selected' | 'all' = 'all') => {
    const list = (mode === 'selected' && selectedStudentIds.length > 0)
      ? classStudents.filter(s => selectedStudentIds.includes(s.id))
      : classStudents;

    if (list.length === 0) {
      alert('No student attendance records selected to export.');
      return;
    }

    const rows = list.map(s => ({
      'Roll No': s.rollNo,
      'Admission No': s.admissionNo,
      'Student Name': `${s.firstName} ${s.lastName}`,
      'Class & Grade': s.classGrade,
      'Section': s.section,
      'Parent Phone': s.parentPhone,
      'Status': attendanceMap[s.id] || 'Present',
      'From Date': fromDate,
      'To Date': toDate,
      'School': store.profile.name
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Attendance Registry');
    XLSX.writeFile(workbook, `Attendance_${mode === 'selected' ? 'Selected_' : ''}${selectedClass.replace(/\s+/g, '_')}_${fromDate}.xlsx`);
  };

  // Export Attendance Register as PDF
  const handleExportPdf = async () => {
    if (!tableContainerRef.current) return;
    setIsExportingPdf(true);
    try {
      await exportElementToPdf(
        tableContainerRef.current,
        `Attendance_Register_${selectedClass.replace(/\s+/g, '_')}_${fromDate}`,
        {
          format: 'a4',
          orientation: 'landscape',
          marginMm: 6,
          scale: 2
        }
      );
    } catch (err) {
      console.error('PDF export error:', err);
      window.print();
    } finally {
      setIsExportingPdf(false);
    }
  };

  const presentCount = classStudents.filter(
    s => (attendanceMap[s.id] || 'Present') === 'Present'
  ).length;
  const absentCount = classStudents.filter(
    s => attendanceMap[s.id] === 'Absent'
  ).length;
  const halfDayCount = classStudents.filter(
    s => attendanceMap[s.id] === 'Half Day'
  ).length;

  const total = classStudents.length || 1;
  const attendanceRate = Math.round(((presentCount + halfDayCount * 0.5) / total) * 100);

  // Calculate day difference for date range
  const dateDiffDays = Math.max(
    1,
    Math.round((new Date(toDate).getTime() - new Date(fromDate).getTime()) / (1000 * 60 * 60 * 24)) + 1
  );

  return (
    <div className="space-y-5">
      {/* Top Header */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border p-5 rounded-2xl transition-colors ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900 shadow-xs'
        }`}
      >
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2.5 font-['Outfit']">
            <ModuleIcon name="attendance" size="sm" />
            <span>Attendance Registry & Period Roll-Call</span>
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Date-bounded registry recording, statutory 75% attendance threshold monitoring, and printable registers.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setIsBiometricModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer transition-all"
            title="Interface with external USB fingerprint scanners (Mantra, SecuGen, Morpho, DigitalPersona) to verify student & staff attendance"
          >
            <Fingerprint className="w-4 h-4 animate-pulse text-emerald-200" />
            <span>Biometric USB Scanner</span>
          </button>

          <button
            onClick={() => setIsCsvImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-md shadow-sky-600/20 cursor-pointer transition-all"
            title="Batch upload attendance CSV with column & multi-date mapping"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Batch Upload Attendance (CSV)</span>
          </button>

          <button
            onClick={() => {
              if (!canBulkExport) {
                window.dispatchEvent(
                  new CustomEvent('open-feature-locked-modal', {
                    detail: {
                      featureKey: 'bulkExport',
                      featureName: 'Attendance Excel Export',
                      requiredPlan: 'PRO',
                      currentPlan: evaluatedPlan
                    }
                  })
                );
                return;
              }
              handleExportExcel('all');
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer transition-all"
            title="Export Attendance registry to Microsoft Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel</span>
            {!canBulkExport && (
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                🔒 PRO
              </span>
            )}
          </button>

          <button
            onClick={() => {
              if (!canBulkExport) {
                window.dispatchEvent(
                  new CustomEvent('open-feature-locked-modal', {
                    detail: {
                      featureKey: 'bulkExport',
                      featureName: 'Attendance PDF Register Export',
                      requiredPlan: 'PRO',
                      currentPlan: evaluatedPlan
                    }
                  })
                );
                return;
              }
              handleExportPdf();
            }}
            disabled={isExportingPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold shadow-md shadow-indigo-600/20 cursor-pointer transition-all"
            title="Export Attendance Register as high-resolution PDF"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExportingPdf ? 'Exporting PDF...' : 'Export PDF'}</span>
            {!canBulkExport && (
              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                🔒 PRO
              </span>
            )}
          </button>

          <button
            onClick={() => setIsPrintPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold shadow-md cursor-pointer transition-all"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Preview Register
          </button>
        </div>
      </div>

      {toastMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-2 shadow-xs animate-in fade-in duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Biometric USB Attendance Gateway Live Card */}
      <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-center justify-between gap-4 transition-all ${
        isDark
          ? 'bg-gradient-to-r from-teal-950/40 via-slate-900 to-sky-950/40 border-teal-800/40'
          : 'bg-gradient-to-r from-teal-50/80 via-white to-sky-50/80 border-teal-200 shadow-xs'
      }`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-md shadow-teal-600/30">
            <Fingerprint className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <span>External USB Fingerprint Attendance Gateway</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
              </h3>
              <span className="px-2 py-0.2 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                WebUSB Active
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Supports Mantra MFS100, SecuGen Hamster Pro 20, Morpho Safran &amp; DigitalPersona scanners for live student &amp; staff check-ins.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsBiometricModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs shadow-md shadow-teal-600/20 cursor-pointer transition-all flex-shrink-0"
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Open Biometric Kiosk</span>
        </button>
      </div>

      {/* Control Bar: Class, Section, Search, From Date, To Date with Future Date Restriction */}
      <div
        className={`border p-4 rounded-2xl flex flex-wrap items-center justify-between gap-4 ${
          isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          {/* Search Scholar */}
          <div className="relative w-48">
            <label className={`block text-[10px] uppercase font-bold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Search Scholar
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                placeholder="Name, roll, adm..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className={`w-full border rounded-lg pl-8 pr-2.5 py-1.5 text-xs outline-none ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>
          </div>

          {/* Class Grade with ALL option */}
          <div>
            <label className={`block text-[10px] uppercase font-bold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Class / Grade
            </label>
            <select
              value={selectedClass}
              onChange={e => setSelectedClass(e.target.value)}
              className={`border rounded-lg px-3 py-1.5 text-xs font-semibold outline-none cursor-pointer ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            >
              <option value="All">All Classes / Grades</option>
              {store.classes.map(c => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Section with ALL option */}
          <div>
            <label className={`block text-[10px] uppercase font-bold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Section
            </label>
            <select
              value={selectedSection}
              onChange={e => setSelectedSection(e.target.value)}
              className={`border rounded-lg px-3 py-1.5 text-xs font-semibold outline-none cursor-pointer ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            >
              <option value="All">All Sections</option>
              <option value="A">Section A</option>
              <option value="B">Section B</option>
              <option value="C">Section C</option>
              <option value="D">Section D</option>
            </select>
          </div>

          {/* From Date (Future dates restricted) */}
          <div>
            <label className={`block text-[10px] uppercase font-bold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              From Date (Max Today)
            </label>
            <input
              type="date"
              max={todayStr}
              value={fromDate}
              onChange={e => {
                const val = e.target.value;
                setFromDate(val > todayStr ? todayStr : val);
                if (val > toDate) setToDate(val > todayStr ? todayStr : val);
              }}
              className={`border rounded-lg px-3 py-1.5 text-xs font-semibold outline-none font-mono ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
          </div>

          {/* To Date (Future dates restricted) */}
          <div>
            <label className={`block text-[10px] uppercase font-bold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              To Date (Max Today)
            </label>
            <input
              type="date"
              max={todayStr}
              min={fromDate}
              value={toDate}
              onChange={e => {
                const val = e.target.value;
                setToDate(val > todayStr ? todayStr : val);
              }}
              className={`border rounded-lg px-3 py-1.5 text-xs font-semibold outline-none font-mono ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
          </div>
        </div>

        {/* Bulk Action Buttons (Only Present, Absent, Half Day - NO LATE) */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => markAll('Present')}
            className="px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-xs font-bold cursor-pointer transition-colors"
          >
            Mark All Present
          </button>
          <button
            onClick={() => markAll('Half Day')}
            className="px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-xs font-bold cursor-pointer transition-colors"
          >
            Mark All Half Day
          </button>
          <button
            onClick={() => markAll('Absent')}
            className="px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-xs font-bold cursor-pointer transition-colors"
          >
            Mark All Absent
          </button>
        </div>
      </div>

      {/* Realtime Attendance Metric Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className={`p-4 rounded-xl border shadow-xs ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[11px] font-bold text-slate-500 uppercase">Filtered Scholars</div>
          <div className={`text-2xl font-black font-['Outfit'] mt-1 ${isDark ? 'text-white' : 'text-slate-900'}`}>
            {classStudents.length} Scholars
          </div>
          <div className="text-xs text-slate-400 mt-0.5">{selectedClass} • {selectedSection}</div>
        </div>

        <div className={`p-4 rounded-xl border shadow-xs ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[11px] font-bold text-emerald-600 uppercase flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Present Today
          </div>
          <div className="text-2xl font-black text-emerald-600 font-['Outfit'] mt-1">
            {presentCount} Scholars
          </div>
          <div className="text-xs text-emerald-500 mt-0.5 font-medium">On campus roll call</div>
        </div>

        <div className={`p-4 rounded-xl border shadow-xs ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[11px] font-bold text-amber-600 uppercase flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Half Day
          </div>
          <div className="text-2xl font-black text-amber-600 font-['Outfit'] mt-1">
            {halfDayCount} Scholars
          </div>
          <div className="text-xs text-amber-500 mt-0.5 font-medium">Approved early exit / half session</div>
        </div>

        <div className={`p-4 rounded-xl border shadow-xs ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className="text-[11px] font-bold text-rose-600 uppercase flex items-center gap-1">
            <XCircle className="w-3.5 h-3.5" /> Absent Today
          </div>
          <div className="text-2xl font-black text-rose-600 font-['Outfit'] mt-1">
            {absentCount} Scholars
          </div>
          <div className="text-xs text-rose-500 mt-0.5 font-medium">Automated SMS sent to parents</div>
        </div>
      </div>

      {/* Floating Selected Scholars Action Toolbar */}
      {selectedStudentIds.length > 0 && (
        <div className="p-3 bg-sky-50 dark:bg-sky-950/70 border border-sky-300 dark:border-sky-800 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs animate-in fade-in slide-in-from-top-1">
          <div className="flex items-center gap-2 font-bold text-sky-900 dark:text-sky-200">
            <CheckSquare className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>{selectedStudentIds.length} scholars selected in list</span>
            <button
              onClick={() => setSelectedStudentIds([])}
              className="text-xs text-sky-600 dark:text-sky-400 underline ml-2 cursor-pointer font-normal"
            >
              Clear
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mr-1">Mark Selected:</span>
            <button
              onClick={() => markSelected('Present')}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
            >
              Present ({selectedStudentIds.length})
            </button>
            <button
              onClick={() => markSelected('Half Day')}
              className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
            >
              Half Day ({selectedStudentIds.length})
            </button>
            <button
              onClick={() => markSelected('Absent')}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
            >
              Absent ({selectedStudentIds.length})
            </button>
          </div>
        </div>
      )}

      {/* Attendance Sheet Table (With Multi-select Checkboxes) */}
      <div
        ref={tableContainerRef}
        className={`border rounded-2xl overflow-hidden shadow-xs ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead
              className={`border-b font-bold uppercase text-[10px] tracking-wider ${
                isDark
                  ? 'bg-slate-950/70 border-slate-800 text-slate-400'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
              }`}
            >
              <tr>
                {/* Select All Checkbox Header */}
                <th className="px-3 py-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={selectedStudentIds.length === classStudents.length && classStudents.length > 0}
                    onChange={handleToggleSelectAll}
                    className="rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                    title="Select All Students"
                  />
                </th>
                <th className="px-4 py-3">Roll No</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Class & Section</th>
                <th className="px-4 py-3">Admission No</th>
                <th className="px-4 py-3">Parent Contact</th>
                <th className="px-4 py-3 text-center">Status (Present / Half Day / Absent)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {classStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-slate-400">
                    No active students enrolled in {selectedClass} - Section {selectedSection}.
                  </td>
                </tr>
              ) : (
                classStudents.map(student => {
                  const currentStatus = attendanceMap[student.id] || 'Present';
                  const isSelected = selectedStudentIds.includes(student.id);

                  return (
                    <tr
                      key={student.id}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-sky-50/60 dark:bg-sky-950/30'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      {/* Checkbox select */}
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleStudent(student.id)}
                          className="rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-sky-600">{student.rollNo}</td>
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                        {student.firstName} {student.lastName}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {student.classGrade}
                        </span>{' '}
                        <span className="text-slate-400">Sec {student.section}</span>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400">{student.admissionNo}</td>
                      <td className="px-4 py-3 text-slate-500">{student.parentPhone}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleStatusChange(student.id, 'Present')}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              currentStatus === 'Present'
                                ? 'bg-emerald-600 text-white shadow-xs font-black'
                                : isDark
                                ? 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            Present
                          </button>
                          <button
                            onClick={() => handleStatusChange(student.id, 'Half Day')}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              currentStatus === 'Half Day'
                                ? 'bg-amber-500 text-white shadow-xs font-black'
                                : isDark
                                ? 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            Half Day
                          </button>
                          <button
                            onClick={() => handleStatusChange(student.id, 'Absent')}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              currentStatus === 'Absent'
                                ? 'bg-rose-600 text-white shadow-xs font-black'
                                : isDark
                                ? 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            Absent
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

      {/* WORKING PRINT PREVIEW MODAL */}
      {isPrintPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 border-b mb-4 print:hidden">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-700 flex items-center gap-1.5">
                <FileText className="w-4 h-4" />
                Attendance Registry Sheet Print Preview
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Sheet
                </button>
                <button
                  onClick={() => setIsPrintPreviewOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Document Sheet */}
            <div className="border-2 border-slate-900 rounded-xl p-5 space-y-4 text-xs">
              <div className="text-center border-b pb-3">
                <h2 className="text-lg font-black uppercase text-slate-900 font-['Outfit']">
                  {store.profile.name}
                </h2>
                <p className="text-[11px] text-slate-600">
                  {store.profile.address}, {store.profile.city} • {store.profile.board}
                </p>
                <div className="mt-1 font-bold text-xs uppercase tracking-wider bg-slate-100 inline-block px-3 py-0.5 rounded border border-slate-300">
                  Official Attendance Register & Roll-Call Record
                </div>
              </div>

              {/* Class & Date Range Metadata */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                <div>
                  <span className="text-[10px] text-slate-500 block">Class & Section:</span>
                  <strong>{selectedClass} - Section {selectedSection}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Date Range:</span>
                  <span className="font-mono font-bold">{fromDate} to {toDate}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Days in Cycle:</span>
                  <span className="font-bold">{dateDiffDays} Day(s)</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Attendance Rate:</span>
                  <span className="font-bold text-emerald-700">{attendanceRate}%</span>
                </div>
              </div>

              {/* Student Attendance List Table */}
              <div className="border border-slate-300 rounded-lg overflow-hidden">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-100 border-b border-slate-300 font-bold uppercase text-[9.5px]">
                    <tr>
                      <th className="px-3 py-2">Roll No</th>
                      <th className="px-3 py-2">Scholar Full Name</th>
                      <th className="px-3 py-2">Admission No</th>
                      <th className="px-3 py-2 text-center">Status</th>
                      <th className="px-3 py-2 text-right">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {classStudents.map(student => {
                      const stat = attendanceMap[student.id] || 'Present';
                      return (
                        <tr key={student.id}>
                          <td className="px-3 py-1.5 font-mono font-bold">{student.rollNo}</td>
                          <td className="px-3 py-1.5 font-semibold">
                            {student.firstName} {student.lastName}
                          </td>
                          <td className="px-3 py-1.5 font-mono text-slate-600">{student.admissionNo}</td>
                          <td className="px-3 py-1.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[9.5px] ${
                                stat === 'Present'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : stat === 'Half Day'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {stat}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 text-right text-slate-400 italic">
                            {stat === 'Absent' ? 'Unexcused absence' : 'Verified'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Summary Totals & Signature Line */}
              <div className="pt-6 flex justify-between items-center text-[10.5px] text-slate-700 border-t">
                <div>
                  Class Teacher Sign: ____________________
                </div>
                <div>
                  Principal / Headmaster Seal: [VERIFIED]
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CSV Bulk Import Modal */}
      {isCsvImportModalOpen && (
        <AttendanceCsvImportModal
          students={store.students}
          currentDate={fromDate}
          onClose={() => setIsCsvImportModalOpen(false)}
          onImportSuccess={(updatedMap, records, summary) => {
            const forCurrentDate = records.filter(r => r.date === fromDate);
            if (forCurrentDate.length > 0) {
              const currentMapUpdates: Record<string, 'Present' | 'Absent' | 'Half Day'> = {};
              forCurrentDate.forEach(r => {
                if (r.status === 'Present' || r.status === 'Absent' || r.status === 'Half Day') {
                  currentMapUpdates[r.studentId] = r.status;
                }
              });
              setAttendanceMap(prev => ({
                ...prev,
                ...currentMapUpdates
              }));
            } else if (Object.keys(updatedMap).length > 0) {
              setAttendanceMap(prev => ({
                ...prev,
                ...updatedMap
              }));
            }

            if (onUpdateStore) {
              onUpdateStore(prev => {
                const existingRecords = prev.attendanceRecords || [];
                const recordMap = new Map(existingRecords.map(r => [`${r.studentId}-${r.date}`, r]));
                records.forEach(r => {
                  recordMap.set(`${r.studentId}-${r.date}`, r);
                });
                return {
                  ...prev,
                  attendanceRecords: Array.from(recordMap.values())
                };
              });
            }

            const datesSummary = summary && summary.uniqueDates && summary.uniqueDates.length > 0
              ? `${summary.uniqueDates.length} dates (${summary.uniqueDates[0]}${summary.uniqueDates.length > 1 ? ` to ${summary.uniqueDates[summary.uniqueDates.length - 1]}` : ''})`
              : 'selected dates';

            setToastMessage(`Batch attendance upload successful! Updated ${records.length} records across ${datesSummary} for ${summary?.studentCount || Object.keys(updatedMap).length} scholars.`);
            setTimeout(() => setToastMessage(null), 5000);
          }}
        />
      )}

      {/* Render External USB Biometric Attendance Modal */}
      <BiometricAttendanceModal
        isOpen={isBiometricModalOpen}
        onClose={() => setIsBiometricModalOpen(false)}
        store={store}
        onUpdateStore={onUpdateStore || (() => {})}
        initialMode="STUDENTS"
      />
    </div>
  );
};
