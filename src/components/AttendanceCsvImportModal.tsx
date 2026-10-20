import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Users,
  Calendar,
  Check,
  FileText,
  HelpCircle,
  ArrowRight,
  ArrowLeft,
  Settings2,
  Columns,
  RefreshCw,
  Search,
  CheckSquare,
  Square,
  Sparkles,
  Info
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Student, AttendanceRecord, AttendanceStatus } from '../types';

interface AttendanceCsvImportModalProps {
  students: Student[];
  onClose: () => void;
  onImportSuccess: (
    updatedMap: Record<string, 'Present' | 'Absent' | 'Half Day'>,
    records: AttendanceRecord[],
    summary: {
      totalRecords: number;
      uniqueDates: string[];
      studentCount: number;
      presentCount: number;
      absentCount: number;
      halfDayCount: number;
    }
  ) => void;
  currentDate: string;
}

export type ImportFormatMode = 'matrix' | 'transactional';

interface DateColumnConfig {
  columnIndex: number;
  headerName: string;
  assignedDate: string; // YYYY-MM-DD
  included: boolean;
  sampleValues: string[];
}

interface ColumnMappingConfig {
  studentIdCol: number; // index of column
  studentMatchBy: 'admissionNo' | 'rollNo' | 'name' | 'auto';
  classCol: number; // -1 if unmapped
  sectionCol: number; // -1 if unmapped
  // For transactional mode
  dateCol: number;
  statusCol: number;
  remarksCol: number;
}

interface StatusMappingConfig {
  presentAliases: string;
  absentAliases: string;
  halfDayAliases: string;
  blankCellFallback: 'Present' | 'Absent' | 'Skip';
}

interface ProcessedAttendanceItem {
  id: string;
  rowNumber: number;
  colName?: string;
  date: string;
  rawIdentifier: string;
  rawName: string;
  rawClass?: string;
  rawSection?: string;
  rawStatus: string;
  rawRemarks?: string;
  matchedStudent: Student | null;
  resolvedStatus: 'Present' | 'Absent' | 'Half Day' | null;
  validationError: string | null;
  isValid: boolean;
}

// Utility: Normalize raw string to standard YYYY-MM-DD date
const tryParseDateString = (input: string, fallbackYear = 2026): string | null => {
  if (!input) return null;
  const s = input.trim();

  // Pattern 1: ISO YYYY-MM-DD
  const isoMatch = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Pattern 2: DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    const d = dmyMatch[1].padStart(2, '0');
    const m = dmyMatch[2].padStart(2, '0');
    const y = dmyMatch[3];
    return `${y}-${m}-${d}`;
  }

  // Pattern 3: Month name format: e.g. 01-Oct-2026, Oct 1 2026, 1 Oct
  const monthNames: Record<string, string> = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  };

  const monthRegex = /(?:(\d{1,2})[-/\s]+)?([a-zA-Z]{3,9})[-/\s]+(?:(\d{1,2})[-/\s,]+)?(?:(\d{4}))?/;
  const mMatch = s.match(monthRegex);
  if (mMatch) {
    const rawMonthStr = (mMatch[2] || '').toLowerCase().substring(0, 3);
    const monthNum = monthNames[rawMonthStr];
    if (monthNum) {
      const dayVal = mMatch[1] || mMatch[3] || '01';
      const yearVal = mMatch[4] || fallbackYear.toString();
      const d = dayVal.padStart(2, '0');
      return `${yearVal}-${monthNum}-${d}`;
    }
  }

  // Fallback: Javascript Date parsing
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime()) && parsed.getFullYear() > 2000 && parsed.getFullYear() < 2100) {
    return parsed.toISOString().split('T')[0];
  }

  return null;
};

export const AttendanceCsvImportModal: React.FC<AttendanceCsvImportModalProps> = ({
  students,
  onClose,
  onImportSuccess,
  currentDate
}) => {
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [file, setFile] = useState<File | null>(null);
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [formatMode, setFormatMode] = useState<ImportFormatMode>('matrix');
  const [isProcessingFile, setIsProcessingFile] = useState(false);

  // Column Mappings
  const [columnMapping, setColumnMapping] = useState<ColumnMappingConfig>({
    studentIdCol: -1,
    studentMatchBy: 'auto',
    classCol: -1,
    sectionCol: -1,
    dateCol: -1,
    statusCol: -1,
    remarksCol: -1
  });

  // Date Columns for Matrix Format
  const [dateColumns, setDateColumns] = useState<DateColumnConfig[]>([]);

  // Status mapping aliases
  const [statusMapping, setStatusMapping] = useState<StatusMappingConfig>({
    presentAliases: 'P, Present, 1, Yes, Y, Attended, On-Time',
    absentAliases: 'A, Absent, 0, No, N, Leave, Unexcused, Ab',
    halfDayAliases: 'H, Half, Half Day, Half-Day, HD, 0.5',
    blankCellFallback: 'Present'
  });

  // Preview filtering
  const [previewFilter, setPreviewFilter] = useState<'all' | 'valid' | 'invalid'>('all');
  const [selectedPreviewDate, setSelectedPreviewDate] = useState<string>('all');
  const [previewSearch, setPreviewSearch] = useState('');
  const [skipInvalidRows, setSkipInvalidRows] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Status resolver based on configured aliases
  const resolveStatus = (
    val: string,
    fallback: 'Present' | 'Absent' | 'Skip'
  ): 'Present' | 'Absent' | 'Half Day' | null => {
    const clean = (val || '').trim().toLowerCase();
    if (!clean) {
      if (fallback === 'Skip') return null;
      return fallback;
    }

    const presents = statusMapping.presentAliases.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    const absents = statusMapping.absentAliases.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    const halfDays = statusMapping.halfDayAliases.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

    if (presents.includes(clean)) return 'Present';
    if (absents.includes(clean)) return 'Absent';
    if (halfDays.includes(clean)) return 'Half Day';

    // Flexible fallback checks
    if (['p', 'present', '1', 'yes', 'y'].includes(clean)) return 'Present';
    if (['a', 'absent', '0', 'no', 'n'].includes(clean)) return 'Absent';
    if (['h', 'hd', 'half'].includes(clean)) return 'Half Day';

    return null;
  };

  // Helper: Find student from database
  const matchStudent = (
    identifier: string,
    matchBy: 'admissionNo' | 'rollNo' | 'name' | 'auto',
    classFilter?: string,
    sectionFilter?: string
  ): Student | null => {
    if (!identifier) return null;
    const cleanId = identifier.trim().toLowerCase();

    if (matchBy === 'admissionNo' || matchBy === 'auto') {
      const match = students.find(
        s => s.admissionNo.toLowerCase() === cleanId || s.id.toLowerCase() === cleanId
      );
      if (match) return match;
    }

    if (matchBy === 'rollNo' || matchBy === 'auto') {
      const match = students.find(s => {
        const matchesRoll = s.rollNo.toString().toLowerCase() === cleanId;
        const matchesClass = !classFilter || s.classGrade.toLowerCase() === classFilter.trim().toLowerCase();
        const matchesSec = !sectionFilter || s.section.toLowerCase() === sectionFilter.trim().toLowerCase();
        return matchesRoll && matchesClass && matchesSec;
      });
      if (match) return match;
    }

    if (matchBy === 'name' || matchBy === 'auto') {
      const match = students.find(s => {
        const fullName = `${s.firstName} ${s.lastName}`.toLowerCase();
        return (
          fullName === cleanId ||
          s.firstName.toLowerCase() === cleanId ||
          fullName.includes(cleanId)
        );
      });
      if (match) return match;
    }

    return null;
  };

  // Process raw parsed sheet into headers, rows, and auto-configure mappings
  const handleSheetLoaded = (headers: string[], rows: string[][], fileName: string) => {
    setRawHeaders(headers);
    setRawRows(rows);

    const lowerHeaders = headers.map(h => (h || '').trim().toLowerCase());

    // 1. Identify Student Identifier Column
    const idIdx = lowerHeaders.findIndex(h =>
      ['admission', 'adm', 'student id', 'scholar id', 'admission_no', 'adm_no', 'roll', 'roll no', 'student name', 'name'].some(k => h.includes(k))
    );
    const initialStudentCol = idIdx !== -1 ? idIdx : 0;

    // 2. Identify Class & Section
    const classIdx = lowerHeaders.findIndex(h => ['class', 'grade', 'standard'].some(k => h.includes(k)));
    const secIdx = lowerHeaders.findIndex(h => ['section', 'sec'].some(k => h.includes(k)));

    // 3. Scan for Date Columns (Multi-date Matrix detection)
    const detectedDateCols: DateColumnConfig[] = [];
    const dateHeadersCount = lowerHeaders.filter((h, idx) => {
      if (idx === initialStudentCol || idx === classIdx || idx === secIdx) return false;
      const parsed = tryParseDateString(h);
      return parsed !== null;
    }).length;

    // Auto-detect format mode: if 2 or more headers look like dates, default to Matrix mode!
    const isLikelyMatrix = dateHeadersCount >= 2;
    setFormatMode(isLikelyMatrix ? 'matrix' : 'transactional');

    // Build date column configurations
    headers.forEach((header, idx) => {
      if (idx === initialStudentCol || idx === classIdx || idx === secIdx) return;
      const parsedDate = tryParseDateString(header);
      const sampleVals: string[] = [];
      for (let r = 0; r < Math.min(rows.length, 5); r++) {
        const val = rows[r]?.[idx];
        if (val) sampleVals.push(val);
      }

      detectedDateCols.push({
        columnIndex: idx,
        headerName: header || `Column ${idx + 1}`,
        assignedDate: parsedDate || currentDate,
        included: parsedDate !== null || isLikelyMatrix,
        sampleValues: sampleVals
      });
    });

    setDateColumns(detectedDateCols);

    // 4. Identify transactional date, status, remarks columns
    const transDateIdx = lowerHeaders.findIndex(h => ['date', 'attendance date', 'day'].some(k => h.includes(k)));
    const transStatusIdx = lowerHeaders.findIndex(h => ['status', 'attendance', 'present', 'p/a'].some(k => h.includes(k)));
    const transRemarksIdx = lowerHeaders.findIndex(h => ['remark', 'remarks', 'note', 'comment', 'reason'].some(k => h.includes(k)));

    setColumnMapping({
      studentIdCol: initialStudentCol,
      studentMatchBy: 'auto',
      classCol: classIdx,
      sectionCol: secIdx,
      dateCol: transDateIdx !== -1 ? transDateIdx : (headers.length > 2 ? 2 : -1),
      statusCol: transStatusIdx !== -1 ? transStatusIdx : (headers.length > 3 ? 3 : -1),
      remarksCol: transRemarksIdx !== -1 ? transRemarksIdx : -1
    });

    setCurrentStep(2);
  };

  // File Upload handler via SheetJS / text fallback
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;

    setFile(uploadedFile);
    setIsProcessingFile(true);

    const reader = new FileReader();

    reader.onload = evt => {
      try {
        const buffer = evt.target?.result as ArrayBuffer;
        const workbook = XLSX.read(buffer, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];

        const rawJson = XLSX.utils.sheet_to_json<string[]>(worksheet, {
          header: 1,
          defval: ''
        });

        if (!rawJson || rawJson.length < 2) {
          alert('The uploaded spreadsheet has no data rows. Please upload a valid CSV or Excel file.');
          setIsProcessingFile(false);
          return;
        }

        const headers = (rawJson[0] || []).map(h => String(h || '').trim());
        const dataRows = rawJson.slice(1).map(r => r.map(c => String(c || '').trim())).filter(r => r.some(c => c.length > 0));

        handleSheetLoaded(headers, dataRows, uploadedFile.name);
      } catch (err) {
        console.error('Failed to parse spreadsheet with SheetJS, attempting CSV text fallback:', err);
        // Fallback to text reading
        const textReader = new FileReader();
        textReader.onload = textEvt => {
          const text = textEvt.target?.result as string;
          if (!text) {
            alert('Could not read file.');
            setIsProcessingFile(false);
            return;
          }
          const lines = text.split(/\r\n|\n|\r/).filter(l => l.trim().length > 0);
          if (lines.length < 2) {
            alert('The file is empty.');
            setIsProcessingFile(false);
            return;
          }
          const headers = lines[0].split(',').map(h => h.trim().replace(/^["']|["']$/g, ''));
          const dataRows = lines.slice(1).map(l => {
            return l.split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
          });
          handleSheetLoaded(headers, dataRows, uploadedFile.name);
          setIsProcessingFile(false);
        };
        textReader.readAsText(uploadedFile);
        return;
      }
      setIsProcessingFile(false);
    };

    reader.onerror = () => {
      alert('Error reading uploaded file.');
      setIsProcessingFile(false);
    };

    reader.readAsArrayBuffer(uploadedFile);
  };

  // Download Multi-Date Matrix Template
  const handleDownloadMatrixTemplate = () => {
    // Generate dates: 5 recent weekdays
    const dates: string[] = [];
    const now = new Date();
    for (let i = 4; i >= 0; i--) {
      const d = new Date();
      d.setDate(now.getDate() - i);
      // Skip weekend if preferred, or keep calendar days
      dates.push(d.toISOString().split('T')[0]);
    }

    const headers = ['Admission No', 'Roll No', 'Student Name', 'Class', 'Section', ...dates];

    const sampleRows = students.slice(0, 15).map((s, idx) => {
      const statuses = dates.map((_, dIdx) => {
        if ((idx + dIdx) % 11 === 0) return 'A';
        if ((idx + dIdx) % 7 === 0) return 'H';
        return 'P';
      });
      return [s.admissionNo, s.rollNo, `"${s.firstName} ${s.lastName}"`, s.classGrade, s.section, ...statuses].join(',');
    });

    const csvContent = headers.join(',') + '\n' + sampleRows.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Batch_Attendance_MultiDate_Matrix_Template.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Download Multi-Date Transactional Template
  const handleDownloadTransactionalTemplate = () => {
    const dates: string[] = [];
    const now = new Date();
    for (let i = 2; i >= 0; i--) {
      const d = new Date();
      d.setDate(now.getDate() - i);
      dates.push(d.toISOString().split('T')[0]);
    }

    const headers = ['Admission No', 'Roll No', 'Student Name', 'Class', 'Section', 'Date', 'Status', 'Remarks'];
    const rows: string[] = [];

    students.slice(0, 8).forEach((s, idx) => {
      dates.forEach((dt, dtIdx) => {
        const status = (idx + dtIdx) % 9 === 0 ? 'Absent' : (idx + dtIdx) % 5 === 0 ? 'Half Day' : 'Present';
        const remark = status === 'Present' ? 'Regular Attendance' : status === 'Absent' ? 'Medical Unwell' : 'Early Leave Approved';
        rows.push([s.admissionNo, s.rollNo, `"${s.firstName} ${s.lastName}"`, s.classGrade, s.section, dt, status, `"${remark}"`].join(','));
      });
    });

    const csvContent = headers.join(',') + '\n' + rows.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Batch_Attendance_MultiDate_Transactional_Template.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Compile and validate all attendance records from raw rows
  const processedRecords = useMemo((): ProcessedAttendanceItem[] => {
    if (!rawHeaders.length || !rawRows.length) return [];

    const items: ProcessedAttendanceItem[] = [];

    if (formatMode === 'matrix') {
      const activeDateCols = dateColumns.filter(c => c.included && c.assignedDate);

      rawRows.forEach((row, rowIdx) => {
        const rawId = columnMapping.studentIdCol >= 0 ? (row[columnMapping.studentIdCol] || '') : '';
        const rawCls = columnMapping.classCol >= 0 ? (row[columnMapping.classCol] || '') : '';
        const rawSec = columnMapping.sectionCol >= 0 ? (row[columnMapping.sectionCol] || '') : '';

        // Attempt student matching
        const student = matchStudent(rawId, columnMapping.studentMatchBy, rawCls, rawSec);

        activeDateCols.forEach(dCol => {
          const rawCell = row[dCol.columnIndex] || '';
          const resolved = resolveStatus(rawCell, statusMapping.blankCellFallback);

          let error: string | null = null;
          if (!student) {
            error = `Scholar "${rawId || 'Empty'}" not recognized in roll directory`;
          } else if (!resolved) {
            error = `Unrecognized attendance mark "${rawCell}" for date ${dCol.assignedDate}`;
          }

          items.push({
            id: `matrix-${rowIdx}-${dCol.columnIndex}-${dCol.assignedDate}`,
            rowNumber: rowIdx + 2,
            colName: dCol.headerName,
            date: dCol.assignedDate,
            rawIdentifier: rawId,
            rawName: student ? `${student.firstName} ${student.lastName}` : (rawId || 'Unknown'),
            rawClass: rawCls,
            rawSection: rawSec,
            rawStatus: rawCell || '(blank)',
            matchedStudent: student,
            resolvedStatus: resolved,
            validationError: error,
            isValid: !error && student !== null && resolved !== null
          });
        });
      });
    } else {
      // Transactional Mode
      rawRows.forEach((row, rowIdx) => {
        const rawId = columnMapping.studentIdCol >= 0 ? (row[columnMapping.studentIdCol] || '') : '';
        const rawCls = columnMapping.classCol >= 0 ? (row[columnMapping.classCol] || '') : '';
        const rawSec = columnMapping.sectionCol >= 0 ? (row[columnMapping.sectionCol] || '') : '';
        const rawDate = columnMapping.dateCol >= 0 ? (row[columnMapping.dateCol] || '') : '';
        const rawStat = columnMapping.statusCol >= 0 ? (row[columnMapping.statusCol] || '') : '';
        const rawRem = columnMapping.remarksCol >= 0 ? (row[columnMapping.remarksCol] || '') : '';

        const student = matchStudent(rawId, columnMapping.studentMatchBy, rawCls, rawSec);
        const parsedDate = tryParseDateString(rawDate) || rawDate || currentDate;
        const resolved = resolveStatus(rawStat, statusMapping.blankCellFallback);

        let error: string | null = null;
        if (!student) {
          error = `Scholar "${rawId || 'Empty'}" not found in system`;
        } else if (!parsedDate || !/^\d{4}-\d{2}-\d{2}$/.test(parsedDate)) {
          error = `Invalid date format "${rawDate}". Expected YYYY-MM-DD or DD/MM/YYYY`;
        } else if (!resolved) {
          error = `Unrecognized status "${rawStat}". Expected Present, Absent, or Half Day`;
        }

        items.push({
          id: `trans-${rowIdx}-${parsedDate}`,
          rowNumber: rowIdx + 2,
          date: parsedDate,
          rawIdentifier: rawId,
          rawName: student ? `${student.firstName} ${student.lastName}` : rawId,
          rawClass: rawCls,
          rawSection: rawSec,
          rawStatus: rawStat,
          rawRemarks: rawRem,
          matchedStudent: student,
          resolvedStatus: resolved,
          validationError: error,
          isValid: !error && student !== null && resolved !== null
        });
      });
    }

    return items;
  }, [rawHeaders, rawRows, formatMode, columnMapping, dateColumns, statusMapping, students, currentDate]);

  // Derived Metrics
  const totalCount = processedRecords.length;
  const validRecords = useMemo(() => processedRecords.filter(r => r.isValid), [processedRecords]);
  const invalidRecords = useMemo(() => processedRecords.filter(r => !r.isValid), [processedRecords]);

  const uniqueDates = useMemo(() => {
    const set = new Set<string>();
    validRecords.forEach(r => {
      if (r.date) set.add(r.date);
    });
    return Array.from(set).sort();
  }, [validRecords]);

  const uniqueMatchedStudents = useMemo(() => {
    const set = new Set<string>();
    validRecords.forEach(r => {
      if (r.matchedStudent) set.add(r.matchedStudent.id);
    });
    return Array.from(set);
  }, [validRecords]);

  const presentCount = useMemo(() => validRecords.filter(r => r.resolvedStatus === 'Present').length, [validRecords]);
  const absentCount = useMemo(() => validRecords.filter(r => r.resolvedStatus === 'Absent').length, [validRecords]);
  const halfDayCount = useMemo(() => validRecords.filter(r => r.resolvedStatus === 'Half Day').length, [validRecords]);

  // Filtered preview records
  const displayedRecords = useMemo(() => {
    return processedRecords.filter(item => {
      if (previewFilter === 'valid' && !item.isValid) return false;
      if (previewFilter === 'invalid' && item.isValid) return false;
      if (selectedPreviewDate !== 'all' && item.date !== selectedPreviewDate) return false;
      if (previewSearch) {
        const q = previewSearch.toLowerCase();
        const matchesName = item.rawName.toLowerCase().includes(q);
        const matchesId = item.rawIdentifier.toLowerCase().includes(q);
        const matchesDate = item.date.includes(q);
        return matchesName || matchesId || matchesDate;
      }
      return true;
    });
  }, [processedRecords, previewFilter, selectedPreviewDate, previewSearch]);

  // Handle Apply Batch Import
  const handleApplyBatchImport = () => {
    const recordsToCommit = skipInvalidRows ? validRecords : (invalidRecords.length === 0 ? validRecords : []);

    if (recordsToCommit.length === 0) {
      alert('There are no valid attendance records ready to import.');
      return;
    }

    // Prepare updatedMap (especially for the active view date)
    const updatedMap: Record<string, 'Present' | 'Absent' | 'Half Day'> = {};
    const attendanceRecords: AttendanceRecord[] = [];

    recordsToCommit.forEach(item => {
      if (!item.matchedStudent || !item.resolvedStatus) return;
      const s = item.matchedStudent;

      if (item.date === currentDate) {
        updatedMap[s.id] = item.resolvedStatus;
      }

      attendanceRecords.push({
        id: `att-${s.id}-${item.date}`,
        date: item.date,
        studentId: s.id,
        studentName: `${s.firstName} ${s.lastName}`,
        rollNo: s.rollNo.toString(),
        classGrade: s.classGrade,
        section: s.section,
        status: item.resolvedStatus,
        remarks: item.rawRemarks || (formatMode === 'matrix' ? `Batch Matrix Upload (${item.colName})` : 'Batch CSV Upload')
      });
    });

    onImportSuccess(updatedMap, attendanceRecords, {
      totalRecords: attendanceRecords.length,
      uniqueDates,
      studentCount: uniqueMatchedStudents.length,
      presentCount,
      absentCount,
      halfDayCount
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-5xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-slate-50 via-sky-50/30 to-indigo-50/20 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-sky-600 text-white flex items-center justify-center font-bold shadow-md shadow-sky-600/30">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Batch Attendance Upload & Column Mapper
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-sky-100 text-sky-700 dark:bg-sky-950/80 dark:text-sky-300 border border-sky-300 dark:border-sky-800">
                  Multi-Date Enabled
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Upload CSV or Excel sheets, map student identifier & date columns, and update multiple dates at once.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Wizard Step Progression Bar */}
        <div className="px-6 py-2.5 bg-slate-100/70 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 sm:gap-6 flex-wrap">
            <button
              onClick={() => file && setCurrentStep(1)}
              className={`flex items-center gap-2 font-bold cursor-pointer transition-colors ${
                currentStep === 1
                  ? 'text-sky-600 dark:text-sky-400'
                  : currentStep > 1
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-400'
              }`}
            >
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                currentStep === 1
                  ? 'bg-sky-600 text-white'
                  : currentStep > 1
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}>
                {currentStep > 1 ? <Check className="w-3.5 h-3.5" /> : '1'}
              </div>
              <span>Upload CSV</span>
            </button>

            <span className="text-slate-300 dark:text-slate-700 font-bold">→</span>

            <button
              onClick={() => file && rawHeaders.length > 0 && setCurrentStep(2)}
              disabled={!file}
              className={`flex items-center gap-2 font-bold cursor-pointer transition-colors ${
                currentStep === 2
                  ? 'text-sky-600 dark:text-sky-400'
                  : currentStep > 2
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-400'
              }`}
            >
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                currentStep === 2
                  ? 'bg-sky-600 text-white'
                  : currentStep > 2
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}>
                {currentStep > 2 ? <Check className="w-3.5 h-3.5" /> : '2'}
              </div>
              <span>Map Columns & Dates</span>
            </button>

            <span className="text-slate-300 dark:text-slate-700 font-bold">→</span>

            <button
              onClick={() => file && rawHeaders.length > 0 && setCurrentStep(3)}
              disabled={!file}
              className={`flex items-center gap-2 font-bold cursor-pointer transition-colors ${
                currentStep === 3
                  ? 'text-sky-600 dark:text-sky-400'
                  : currentStep > 3
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-400'
              }`}
            >
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                currentStep === 3
                  ? 'bg-sky-600 text-white'
                  : currentStep > 3
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}>
                {currentStep > 3 ? <Check className="w-3.5 h-3.5" /> : '3'}
              </div>
              <span>Validate & Preview</span>
            </button>

            <span className="text-slate-300 dark:text-slate-700 font-bold">→</span>

            <button
              onClick={() => file && validRecords.length > 0 && setCurrentStep(4)}
              disabled={validRecords.length === 0}
              className={`flex items-center gap-2 font-bold cursor-pointer transition-colors ${
                currentStep === 4
                  ? 'text-sky-600 dark:text-sky-400'
                  : 'text-slate-400'
              }`}
            >
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                currentStep === 4
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}>
                4
              </div>
              <span>Commit & Apply</span>
            </button>
          </div>

          {rawRows.length > 0 && (
            <div className="hidden md:flex items-center gap-2 text-slate-500 font-medium text-[11px]">
              <span className="font-bold text-slate-800 dark:text-slate-200">{rawRows.length}</span> rows loaded
              <span>•</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{rawHeaders.length}</span> columns
            </div>
          )}
        </div>

        {/* Wizard Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          {/* STEP 1: Upload CSV & Choose Format */}
          {currentStep === 1 && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Template Download Banners */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/80 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold text-sky-900 dark:text-sky-200 flex items-center gap-1.5">
                        <Columns className="w-4 h-4 text-sky-600" />
                        Multi-Date Matrix Template
                      </span>
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-sky-200/80 dark:bg-sky-900 text-sky-800 dark:text-sky-300">
                        Popular
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Ideal for weekly/monthly rosters. Each student is a row, and each date (e.g. 2026-10-01, 2026-10-02) is a separate column.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadMatrixTemplate}
                    className="mt-3 w-fit px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300 font-bold hover:bg-sky-100 dark:hover:bg-slate-700 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-sky-600" />
                    <span>Download Matrix Template (.csv)</span>
                  </button>
                </div>

                <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/80 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-indigo-600" />
                        Transactional List Template
                      </span>
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-indigo-200/80 dark:bg-indigo-900 text-indigo-800 dark:text-indigo-300">
                        Log Format
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Ideal for biometric machine export logs. Columns: Admission No, Student Name, Date, Status, Remarks.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadTransactionalTemplate}
                    className="mt-3 w-fit px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 font-bold hover:bg-indigo-100 dark:hover:bg-slate-700 transition-all flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Download List Template (.csv)</span>
                  </button>
                </div>
              </div>

              {/* Upload Drop Zone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-3xl p-8 text-center cursor-pointer transition-all ${
                  file
                    ? 'border-emerald-500 bg-emerald-50/20 dark:bg-emerald-950/20'
                    : 'border-slate-300 dark:border-slate-700 hover:border-sky-500 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  accept=".csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <div className="w-14 h-14 mx-auto rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center mb-3">
                  <Upload className="w-7 h-7" />
                </div>
                <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                  {file ? file.name : 'Select or Drag & Drop Attendance CSV / Excel File'}
                </h4>
                <p className="text-slate-500 dark:text-slate-400 text-xs mt-1 max-w-md mx-auto">
                  Supports .csv and .xlsx files. Supports both multi-date matrix sheets and single-column date logs.
                </p>
                {file && (
                  <span className="mt-3 inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-100 dark:bg-emerald-950 px-3 py-1 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    File Loaded: {(file.size / 1024).toFixed(1)} KB
                  </span>
                )}
              </div>

              {/* Raw File Preview (if file loaded) */}
              {rawHeaders.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <FileText className="w-4 h-4 text-sky-500" />
                      Raw Data Preview (First {Math.min(5, rawRows.length)} rows)
                    </span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Proceed to Column Mapping</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto max-h-56">
                    <table className="w-full text-left text-xs whitespace-nowrap">
                      <thead className="bg-slate-100 dark:bg-slate-950 font-bold uppercase text-[10px] text-slate-500 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-2 px-3">#</th>
                          {rawHeaders.map((h, i) => (
                            <th key={i} className="py-2 px-3">
                              {h || `Col ${i + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                        {rawRows.slice(0, 5).map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2 px-3 font-mono text-slate-400">{rIdx + 1}</td>
                            {rawHeaders.map((_, cIdx) => (
                              <td key={cIdx} className="py-2 px-3 text-slate-700 dark:text-slate-300">
                                {row[cIdx] || '—'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: Map Columns & Dates */}
          {currentStep === 2 && (
            <div className="space-y-6 animate-in fade-in duration-150">
              {/* Format Switcher */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                      Select Attendance Layout Format
                    </h4>
                    <p className="text-slate-500 dark:text-slate-400 text-[11px]">
                      How is attendance structured in your CSV file?
                    </p>
                  </div>
                  <div className="inline-flex p-1 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setFormatMode('matrix')}
                      className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                        formatMode === 'matrix'
                          ? 'bg-sky-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-sky-600'
                      }`}
                    >
                      <Columns className="w-3.5 h-3.5" />
                      <span>Multi-Date Matrix (Columns as Dates)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormatMode('transactional')}
                      className={`px-3 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                        formatMode === 'transactional'
                          ? 'bg-sky-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-sky-600'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Transactional List (Rows as Dates)</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Student Identification Mapping */}
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-800/20 border border-slate-200 dark:border-slate-800 space-y-4">
                <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-xs uppercase tracking-wider text-sky-700 dark:text-sky-400">
                  <Users className="w-4 h-4" />
                  1. Scholar Identification & Matching Fields
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {/* Primary Student ID Column */}
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                      <span>Student Identifier Column *</span>
                      <span className="text-[10px] text-rose-500 font-bold">Required</span>
                    </label>
                    <select
                      value={columnMapping.studentIdCol}
                      onChange={e => setColumnMapping(prev => ({ ...prev, studentIdCol: parseInt(e.target.value) }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none"
                    >
                      {rawHeaders.map((h, i) => (
                        <option key={i} value={i}>
                          Col {i + 1}: {h} {rawRows[0]?.[i] ? `(e.g. "${rawRows[0][i]}")` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Matching Strategy */}
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-300">
                      Match Scholar In Directory By
                    </label>
                    <select
                      value={columnMapping.studentMatchBy}
                      onChange={e => setColumnMapping(prev => ({ ...prev, studentMatchBy: e.target.value as any }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none"
                    >
                      <option value="auto">Auto-Detect (Admission No / Roll / Name)</option>
                      <option value="admissionNo">Admission No / Scholar ID only</option>
                      <option value="rollNo">Roll Number only</option>
                      <option value="name">Student Full Name</option>
                    </select>
                  </div>

                  {/* Optional Class Column */}
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700 dark:text-slate-300">
                      Class / Grade Column (Optional)
                    </label>
                    <select
                      value={columnMapping.classCol}
                      onChange={e => setColumnMapping(prev => ({ ...prev, classCol: parseInt(e.target.value) }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none"
                    >
                      <option value="-1">— None / Not in CSV —</option>
                      {rawHeaders.map((h, i) => (
                        <option key={i} value={i}>
                          Col {i + 1}: {h}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* FORMAT MODE SPECIFIC MAPPING */}
              {formatMode === 'matrix' ? (
                /* Matrix Mode: Map Multiple Date Columns */
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800/20 border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-xs uppercase tracking-wider text-sky-700 dark:text-sky-400">
                        <Calendar className="w-4 h-4" />
                        2. Select Date Columns & Verify Calendar Dates
                      </h4>
                      <p className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">
                        Select which columns represent dates. You can confirm or edit the exact calendar date assigned to each column.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setDateColumns(prev => prev.map(c => ({ ...c, included: true })));
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[11px] cursor-pointer"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDateColumns(prev => prev.map(c => ({ ...c, included: false })));
                        }}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[11px] cursor-pointer"
                      >
                        Clear All
                      </button>
                    </div>
                  </div>

                  {/* Grid of candidate date columns */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {dateColumns.map(col => {
                      return (
                        <div
                          key={col.columnIndex}
                          className={`p-3 rounded-2xl border transition-all ${
                            col.included
                              ? 'bg-sky-50/50 dark:bg-sky-950/20 border-sky-300 dark:border-sky-800'
                              : 'bg-slate-50/60 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 opacity-60'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-900 dark:text-white">
                              <input
                                type="checkbox"
                                checked={col.included}
                                onChange={e => {
                                  const checked = e.target.checked;
                                  setDateColumns(prev =>
                                    prev.map(c => (c.columnIndex === col.columnIndex ? { ...c, included: checked } : c))
                                  );
                                }}
                                className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
                              />
                              <span className="truncate max-w-[160px]" title={col.headerName}>
                                {col.headerName}
                              </span>
                            </label>
                            <span className="text-[10px] text-slate-400 font-mono">Col #{col.columnIndex + 1}</span>
                          </div>

                          <div className="space-y-1.5 mt-2">
                            <label className="block text-[10px] uppercase font-bold text-slate-500">
                              Assigned Date (YYYY-MM-DD)
                            </label>
                            <input
                              type="date"
                              value={col.assignedDate}
                              disabled={!col.included}
                              onChange={e => {
                                const val = e.target.value;
                                setDateColumns(prev =>
                                  prev.map(c => (c.columnIndex === col.columnIndex ? { ...c, assignedDate: val } : c))
                                );
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold text-xs"
                            />
                          </div>

                          {col.sampleValues.length > 0 && (
                            <div className="mt-2 text-[10px] text-slate-500 flex items-center gap-1 truncate">
                              <span className="font-semibold text-slate-400">Samples:</span>
                              <span className="font-mono bg-white dark:bg-slate-800 px-1 rounded text-slate-700 dark:text-slate-300">
                                {col.sampleValues.slice(0, 3).join(', ')}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="text-[11px] text-sky-600 dark:text-sky-400 font-bold flex items-center gap-1.5">
                    <Info className="w-4 h-4" />
                    <span>
                      {dateColumns.filter(c => c.included).length} date columns selected. Will process{' '}
                      {dateColumns.filter(c => c.included).length * rawRows.length} attendance records across multiple dates!
                    </span>
                  </div>
                </div>
              ) : (
                /* Transactional Mode Column Mapping */
                <div className="p-4 rounded-2xl bg-white dark:bg-slate-800/20 border border-slate-200 dark:border-slate-800 space-y-4">
                  <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-xs uppercase tracking-wider text-sky-700 dark:text-sky-400">
                    <Calendar className="w-4 h-4" />
                    2. Date, Status & Remarks Columns Mapping
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                        <span>Attendance Date Column *</span>
                        <span className="text-[10px] text-rose-500 font-bold">Required</span>
                      </label>
                      <select
                        value={columnMapping.dateCol}
                        onChange={e => setColumnMapping(prev => ({ ...prev, dateCol: parseInt(e.target.value) }))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none"
                      >
                        {rawHeaders.map((h, i) => (
                          <option key={i} value={i}>
                            Col {i + 1}: {h} {rawRows[0]?.[i] ? `(e.g. "${rawRows[0][i]}")` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                        <span>Attendance Status Column *</span>
                        <span className="text-[10px] text-rose-500 font-bold">Required</span>
                      </label>
                      <select
                        value={columnMapping.statusCol}
                        onChange={e => setColumnMapping(prev => ({ ...prev, statusCol: parseInt(e.target.value) }))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none"
                      >
                        {rawHeaders.map((h, i) => (
                          <option key={i} value={i}>
                            Col {i + 1}: {h} {rawRows[0]?.[i] ? `(e.g. "${rawRows[0][i]}")` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="font-bold text-slate-700 dark:text-slate-300">
                        Remarks / Comments Column (Optional)
                      </label>
                      <select
                        value={columnMapping.remarksCol}
                        onChange={e => setColumnMapping(prev => ({ ...prev, remarksCol: parseInt(e.target.value) }))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold outline-none"
                      >
                        <option value="-1">— None —</option>
                        {rawHeaders.map((h, i) => (
                          <option key={i} value={i}>
                            Col {i + 1}: {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Status Value Translation & Aliases */}
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-800/20 border border-slate-200 dark:border-slate-800 space-y-4">
                <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-2 text-xs uppercase tracking-wider text-sky-700 dark:text-sky-400">
                  <Settings2 className="w-4 h-4" />
                  3. Status Value Translation & Empty Cell Handling
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      "Present" Values (Comma separated)
                    </label>
                    <input
                      type="text"
                      value={statusMapping.presentAliases}
                      onChange={e => setStatusMapping(prev => ({ ...prev, presentAliases: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-medium"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1">
                      <XCircle className="w-3.5 h-3.5" />
                      "Absent" Values (Comma separated)
                    </label>
                    <input
                      type="text"
                      value={statusMapping.absentAliases}
                      onChange={e => setStatusMapping(prev => ({ ...prev, absentAliases: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-medium"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      "Half Day" Values (Comma separated)
                    </label>
                    <input
                      type="text"
                      value={statusMapping.halfDayAliases}
                      onChange={e => setStatusMapping(prev => ({ ...prev, halfDayAliases: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-medium"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3">
                  <div className="space-y-0.5">
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      Empty / Blank Cell Default Rule
                    </span>
                    <p className="text-[11px] text-slate-500">
                      When a student's date cell is left empty or blank in the spreadsheet:
                    </p>
                  </div>
                  <select
                    value={statusMapping.blankCellFallback}
                    onChange={e => setStatusMapping(prev => ({ ...prev, blankCellFallback: e.target.value as any }))}
                    className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold outline-none cursor-pointer"
                  >
                    <option value="Present">Default to Present (Standard)</option>
                    <option value="Absent">Default to Absent</option>
                    <option value="Skip">Skip Cell (Do not mark)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Validate & Preview Multi-Date Records */}
          {currentStep === 3 && (
            <div className="space-y-5 animate-in fade-in duration-150">
              {/* Metric KPI Overview */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Total Records</div>
                  <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5 font-['Outfit']">
                    {totalCount}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 font-medium">To be processed</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
                  <div className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-400 flex items-center gap-1">
                    <Calendar className="w-3 h-3" /> Distinct Dates
                  </div>
                  <div className="text-xl font-black text-indigo-700 dark:text-indigo-300 mt-0.5 font-['Outfit']">
                    {uniqueDates.length} Dates
                  </div>
                  <div className="text-[10px] text-indigo-500 dark:text-indigo-400 mt-0.5 truncate font-medium">
                    {uniqueDates[0] || '—'} {uniqueDates.length > 1 ? `to ${uniqueDates[uniqueDates.length - 1]}` : ''}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                  <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Present
                  </div>
                  <div className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5 font-['Outfit']">
                    {presentCount}
                  </div>
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5 font-medium">
                    {validRecords.length > 0 ? Math.round((presentCount / validRecords.length) * 100) : 0}% of valid
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
                  <div className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400 flex items-center gap-1">
                    <XCircle className="w-3 h-3" /> Absent
                  </div>
                  <div className="text-xl font-black text-rose-700 dark:text-rose-300 mt-0.5 font-['Outfit']">
                    {absentCount}
                  </div>
                  <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5 font-medium">
                    {validRecords.length > 0 ? Math.round((absentCount / validRecords.length) * 100) : 0}% of valid
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> Issues / Errors
                  </div>
                  <div className={`text-xl font-black mt-0.5 font-['Outfit'] ${
                    invalidRecords.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'
                  }`}>
                    {invalidRecords.length}
                  </div>
                  <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5 font-medium">
                    {invalidRecords.length > 0 ? 'Can skip invalid' : 'All clear'}
                  </div>
                </div>
              </div>

              {/* Unique Dates Pill Bar */}
              {uniqueDates.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap p-2.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800">
                  <span className="text-[11px] font-bold text-slate-500 mr-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-sky-500" />
                    Impacted Dates:
                  </span>
                  {uniqueDates.map(d => {
                    const count = validRecords.filter(r => r.date === d).length;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setSelectedPreviewDate(selectedPreviewDate === d ? 'all' : d)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer ${
                          selectedPreviewDate === d
                            ? 'bg-sky-600 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-sky-400'
                        }`}
                      >
                        {d} ({count})
                      </button>
                    );
                  })}
                  {selectedPreviewDate !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedPreviewDate('all')}
                      className="text-[10px] text-sky-600 dark:text-sky-400 underline ml-1 cursor-pointer font-bold"
                    >
                      Show All Dates
                    </button>
                  )}
                </div>
              )}

              {/* Filter & Search Bar */}
              <div className="flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('all')}
                    className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                      previewFilter === 'all'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    All ({totalCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('valid')}
                    className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                      previewFilter === 'valid'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    Valid ({validRecords.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('invalid')}
                    className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                      previewFilter === 'invalid'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    <XCircle className="w-3 h-3" />
                    Issues ({invalidRecords.length})
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      placeholder="Filter student or date..."
                      value={previewSearch}
                      onChange={e => setPreviewSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs outline-none"
                    />
                  </div>

                  <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={skipInvalidRows}
                      onChange={e => setSkipInvalidRows(e.target.checked)}
                      className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
                    />
                    <span>Skip invalid rows on import</span>
                  </label>
                </div>
              </div>

              {/* Preview Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 font-bold uppercase text-[10px] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Row</th>
                      <th className="py-2.5 px-3">CSV Identifier</th>
                      <th className="py-2.5 px-3">Matched Scholar</th>
                      <th className="py-2.5 px-3 text-center">Mapped Status</th>
                      <th className="py-2.5 px-3">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                    {displayedRecords.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center py-8 text-slate-400">
                          No records match current filter criteria.
                        </td>
                      </tr>
                    ) : (
                      displayedRecords.map(item => {
                        return (
                          <tr
                            key={item.id}
                            className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                              !item.isValid ? 'bg-rose-50/40 dark:bg-rose-950/20' : ''
                            }`}
                          >
                            <td className="py-2 px-3 font-mono font-bold text-sky-600 dark:text-sky-400">
                              {item.date}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-400">
                              #{item.rowNumber} {item.colName ? `(${item.colName})` : ''}
                            </td>
                            <td className="py-2 px-3">
                              <span className="font-bold text-slate-800 dark:text-slate-200">
                                {item.rawIdentifier || '—'}
                              </span>
                              <span className="text-[10px] text-slate-400 block font-mono">
                                raw: "{item.rawStatus}"
                              </span>
                            </td>
                            <td className="py-2 px-3">
                              {item.matchedStudent ? (
                                <div>
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {item.matchedStudent.firstName} {item.matchedStudent.lastName}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    {item.matchedStudent.classGrade} - {item.matchedStudent.section} (Roll #{item.matchedStudent.rollNo} • {item.matchedStudent.admissionNo})
                                  </div>
                                </div>
                              ) : (
                                <span className="text-rose-500 font-bold italic text-[11px]">Unmatched</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-center">
                              {item.resolvedStatus ? (
                                <span
                                  className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                                    item.resolvedStatus === 'Present'
                                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                      : item.resolvedStatus === 'Absent'
                                      ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                                      : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                                  }`}
                                >
                                  {item.resolvedStatus}
                                </span>
                              ) : (
                                <span className="text-rose-500 font-bold text-[10px]">Unresolved</span>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              {item.isValid ? (
                                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                                  <Check className="w-3.5 h-3.5" />
                                  Ready
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-bold text-[11px]">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate max-w-[200px]" title={item.validationError || ''}>
                                    {item.validationError}
                                  </span>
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
            </div>
          )}

          {/* STEP 4: Final Confirmation */}
          {currentStep === 4 && (
            <div className="space-y-6 py-4 animate-in fade-in duration-150">
              <div className="p-6 rounded-3xl bg-gradient-to-br from-emerald-500/10 via-sky-500/10 to-indigo-500/10 border border-emerald-500/30 text-center max-w-xl mx-auto space-y-4">
                <div className="w-16 h-16 mx-auto rounded-3xl bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-600/30">
                  <Sparkles className="w-8 h-8" />
                </div>

                <div className="space-y-1">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    Ready to Apply Batch Attendance Update
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    The parsed data has been verified against your active student directory.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Total Records to Commit:</span>
                    <span className="font-bold text-slate-900 dark:text-white">{validRecords.length} records</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Unique Dates Covered:</span>
                    <span className="font-bold text-indigo-600 dark:text-indigo-400">
                      {uniqueDates.length} distinct dates ({uniqueDates[0]} to {uniqueDates[uniqueDates.length - 1]})
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-slate-500">Unique Scholars Matched:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {uniqueMatchedStudents.length} scholars
                    </span>
                  </div>
                  <div className="flex justify-between py-1">
                    <span className="text-slate-500">Status Breakdown:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {presentCount} Present • {absentCount} Absent • {halfDayCount} Half Day
                    </span>
                  </div>
                </div>

                {invalidRecords.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                    {skipInvalidRows
                      ? `Note: ${invalidRecords.length} invalid rows with missing scholars will be safely skipped.`
                      : `Warning: ${invalidRecords.length} invalid rows exist.`}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950">
          <div>
            {currentStep > 1 && (
              <button
                type="button"
                onClick={() => setCurrentStep((currentStep - 1) as any)}
                className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer transition-all flex items-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold cursor-pointer transition-all"
            >
              Cancel
            </button>

            {currentStep < 3 && (
              <button
                type="button"
                disabled={!file || (currentStep === 2 && formatMode === 'matrix' && dateColumns.filter(c => c.included).length === 0)}
                onClick={() => setCurrentStep((currentStep + 1) as any)}
                className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-bold cursor-pointer transition-all shadow-md shadow-sky-600/20 flex items-center gap-1.5"
              >
                <span>Continue to {currentStep === 1 ? 'Mapping' : 'Validation'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {currentStep === 3 && (
              <button
                type="button"
                disabled={validRecords.length === 0}
                onClick={() => setCurrentStep(4)}
                className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-bold cursor-pointer transition-all shadow-md shadow-sky-600/20 flex items-center gap-1.5"
              >
                <span>Proceed to Commit ({validRecords.length} Records)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {currentStep === 4 && (
              <button
                type="button"
                onClick={handleApplyBatchImport}
                disabled={validRecords.length === 0}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold cursor-pointer transition-all shadow-lg shadow-emerald-600/30 flex items-center gap-2"
              >
                <Check className="w-5 h-5" />
                <span>Apply & Update Attendance Database</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
