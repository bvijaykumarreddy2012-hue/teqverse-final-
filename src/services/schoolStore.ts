import {
  AttendanceRecord,
  Book,
  BookIssue,
  BusRoute,
  CertificateRecord,
  ClassGrade,
  Exam,
  ExamScheduleItem,
  FeeHead,
  FeePayment,
  InventoryItem,
  MarkEntry,
  Meeting,
  Parent,
  PayrollRecord,
  SchoolEvent,
  SchoolProfile,
  SchoolStoreData,
  Student,
  Subject,
  TeacherStaff,
  TimetableSlot,
  UserRole,
  Vehicle,
  StickyNote,
  AuditLogEntry,
  HostelBlock,
  HostelRoom,
  HostelStudent,
  HostelLeave,
  AccountVoucher,
  CustomRole,
  AppUser,
  StaffAttendanceRecord,
  StaffLeaveRequest,
  ItemDistributionRecord,
  SyllabusItem,
  AcademicCalendarEvent,
  InventoryTransaction,
  BoardQuestionPaper,
  OcrExtractedDocument,
  AiControlConfig,
  AiAuditRecord,
  RawBiometricPunch,
  ProcessedDailyAttendance,
  HalfDayApprovalRequest,
  AttendanceCorrectionRequest,
  StaffSalaryStructure,
  PayrollPunctualityPolicy,
  GeneratedMonthlyPayroll
} from '../types';
import {
  DEFAULT_PAYROLL_POLICY,
  createDefaultSalaryStructure
} from './biometricPayrollEngine';

// Clean, blank default school profile — populated from the authenticated institution's real DB record.
export const INITIAL_SCHOOL_PROFILE: SchoolProfile = {
  name: '',
  affiliationNo: '',
  board: '',
  establishedYear: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  phone: '',
  email: '',
  website: '',
  principalName: '',
  academicYear: '2026-2027',
  currency: '₹',
  receiptPrefix: 'REC',
  admissionNoPrefix: 'ADM'
};

// All operational modules start completely empty by default — zero demo or dummy records.
export const INITIAL_CLASSES: ClassGrade[] = [];
export const INITIAL_SUBJECTS: Subject[] = [];
export const INITIAL_HOSTEL_BLOCKS: HostelBlock[] = [];
export const INITIAL_HOSTEL_ROOMS: HostelRoom[] = [];
export const INITIAL_HOSTEL_STUDENTS: HostelStudent[] = [];
export const INITIAL_HOSTEL_LEAVES: HostelLeave[] = [];
export const SAMPLE_STUDENTS: Student[] = [];
export const SAMPLE_STAFF: TeacherStaff[] = [];
export const SAMPLE_FEE_HEADS: FeeHead[] = [];
export const SAMPLE_PAYMENTS: FeePayment[] = [];
export const INITIAL_ACCOUNT_VOUCHERS: AccountVoucher[] = [];

// System Super Admin role definition retained for RBAC permission fallback contracts.
export const INITIAL_CUSTOM_ROLES: CustomRole[] = [
  {
    id: 'role-super-admin',
    name: 'Super Admin',
    description: 'Master Root Administrator with unrestricted read, write, modify, export, print, and system configuration access.',
    isSystem: true,
    isActive: true,
    createdAt: '2026-01-01',
    limits: [
      'Unrestricted Master System Authority',
      'Full Read, Write, Delete, and Export across all academic, finance, and HR modules',
      'Commercial License, Machine ID, and Security RBAC configuration authority'
    ],
    permissions: [
      { module: 'dashboard', label: 'Dashboard & Intelligence', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'students', label: 'Students Directory & Admissions', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'classes', label: 'Classes & Sections', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'fees', label: 'Fees Treasury & Billing', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'accounts', label: 'Accounts & Daybook Vouchers', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'hostel', label: 'Hostel Management & Allotments', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'transport', label: 'Transport Fleet & GPS Telemetry', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'staff', label: 'Staff Directory & HR Payroll', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'attendance', label: 'Attendance Registry', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'exams', label: 'Exams, Marks & Syllabus', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'certificates', label: 'Certificates & Documents', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'library', label: 'Central Library', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'inventory', label: 'Inventory & Assets', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'meetings', label: 'School Meetings (PTM)', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'events', label: 'Events & Invitations', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'timetable', label: 'Class Timetable & Schedules', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'user-roles', label: 'User Roles & RBAC Management', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'backup-data', label: 'Backup & Audit Trail', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true },
      { module: 'subscription-license', label: 'License & Entitlements', view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true }
    ]
  }
];

export const INITIAL_APP_USERS: AppUser[] = [];
export const SAMPLE_EXAMS: Exam[] = [];
export const SAMPLE_EXAM_SCHEDULES: ExamScheduleItem[] = [];
export const SAMPLE_BOARD_QUESTION_PAPERS: BoardQuestionPaper[] = [];
export const SAMPLE_MEETINGS: Meeting[] = [];
export const SAMPLE_STAFF_ATTENDANCE: StaffAttendanceRecord[] = [];
export const SAMPLE_STAFF_LEAVE_REQUESTS: StaffLeaveRequest[] = [];
export const SAMPLE_RAW_BIOMETRIC_PUNCHES: RawBiometricPunch[] = [];
export const SAMPLE_HALF_DAY_APPROVALS: HalfDayApprovalRequest[] = [];
export const SAMPLE_ATTENDANCE_CORRECTIONS: AttendanceCorrectionRequest[] = [];
export const SAMPLE_ITEM_DISTRIBUTIONS: ItemDistributionRecord[] = [];
export const SAMPLE_EVENTS: SchoolEvent[] = [];
export const SAMPLE_VEHICLES: Vehicle[] = [];
export const SAMPLE_BOOKS: Book[] = [];
export const SAMPLE_INVENTORY: InventoryItem[] = [];
export const SAMPLE_STICKY_NOTES: StickyNote[] = [];
export const SAMPLE_PARENTS: Parent[] = [];
export const SAMPLE_SYLLABUS: SyllabusItem[] = [];
export const SAMPLE_CALENDAR_EVENTS: AcademicCalendarEvent[] = [];
export const SAMPLE_INVENTORY_TRANSACTIONS: InventoryTransaction[] = [];
export const SAMPLE_ROLE_AUDIT_LOGS: AuditLogEntry[] = [];
export const SAMPLE_OCR_DOCUMENTS: OcrExtractedDocument[] = [];

// Operational school data is held in memory only. PostgreSQL remains the
// authoritative persistent store; a browser refresh must never resurrect stale
// student, staff, fee, attendance, or class records from local device storage.
const TENANT_MEMORY_KEY_PREFIX = 'teqverse_school_memory:';
const schoolStoreMemory = new Map<string, { data: SchoolStoreData; savedAt: string }>();
let activeSchoolTenantId: string | null = null;
let lastSchoolStoreSaveAt = new Date().toISOString();

// Never migrate the old unscoped cache: its school ownership cannot be proven.
export function setActiveSchoolTenant(institutionId?: string | null): void {
  const normalized = String(institutionId || '').trim();
  activeSchoolTenantId = normalized || null;
}

function getSchoolStoreStorageKey(institutionId?: string | null): string {
  const tenantId = String(institutionId !== undefined ? institutionId || '' : activeSchoolTenantId || '').trim();
  return tenantId ? TENANT_MEMORY_KEY_PREFIX + encodeURIComponent(tenantId) : TENANT_MEMORY_KEY_PREFIX + 'unassigned';
}

function createEmptySchoolStore(schoolName = ''): SchoolStoreData {
  return {
    profile: {
      ...INITIAL_SCHOOL_PROFILE,
      ...(schoolName ? { name: schoolName } : {})
    },
    classes: [],
    subjects: [],
    students: [],
    staff: [],
    feeHeads: [],
    payments: [],
    vouchers: [],
    hostelBlocks: [],
    hostelRooms: [],
    hostelStudents: [],
    hostelLeaves: [],
    roles: [],
    appUsers: [],
    exams: [],
    examSchedules: [],
    questionPapers: [],
    meetings: [],
    events: [],
    vehicles: [],
    books: [],
    inventory: [],
    itemDistributions: [],
    staffAttendance: [],
    staffLeaveRequests: [],
    rawBiometricPunches: [],
    halfDayApprovals: [],
    attendanceCorrections: [],
    payrollPolicy: DEFAULT_PAYROLL_POLICY,
    salaryStructures: [],
    stickyNotes: [],
    parents: [],
    syllabus: [],
    calendarEvents: [],
    inventoryTransactions: [],
    auditLogs: [],
    aiSettings: {
      mode: 'Hybrid',
      aiAssistantEnabled: true,
      voiceControlEnabled: true,
      universalOcrEnabled: true,
      requireApprovalForOcr: true,
      requireApprovalForFinancial: true,
      requireApprovalForNotices: true,
      autoTranslateEnabled: true,
      preferredLanguage: 'English',
      documentRetentionDays: 365
    },
    ocrDocuments: [],
    aiAuditLogs: [],
    certificates: []
  };
}

export function loadSchoolStore(institutionId?: string | null): SchoolStoreData {
  if (institutionId !== undefined) setActiveSchoolTenant(institutionId);
  const storageKey = getSchoolStoreStorageKey(institutionId);
  try {
    const cached = schoolStoreMemory.get(storageKey);
    if (cached?.data) {
      const parsed: any = JSON.parse(JSON.stringify(cached.data));
      const arrayKeys = [
        'stickyNotes', 'notes', 'students', 'staff', 'exams', 'classes', 'subjects',
        'feeHeads', 'payments', 'vehicles', 'books', 'hostelBlocks', 'hostelRooms',
        'hostelStudents', 'hostelLeaves', 'vouchers', 'staffAttendance', 'staffLeaveRequests',
        'itemDistributions', 'parents', 'syllabus', 'calendarEvents', 'inventoryTransactions',
        'questionPapers', 'auditLogs', 'examSchedules', 'meetings', 'events', 'inventory',
        'certificates', 'roles', 'appUsers', 'ocrDocuments', 'aiAuditLogs',
        'rawBiometricPunches', 'halfDayApprovals', 'attendanceCorrections'
      ];
      for (const key of arrayKeys) {
        if (!Array.isArray(parsed[key])) parsed[key] = [];
      }
      if (!parsed.aiSettings) {
        parsed.aiSettings = createEmptySchoolStore().aiSettings;
      }
      if (!parsed.payrollPolicy) {
        parsed.payrollPolicy = DEFAULT_PAYROLL_POLICY;
      }
      if (!Array.isArray(parsed.salaryStructures)) {
        parsed.salaryStructures = (parsed.staff || []).map((s: TeacherStaff) => createDefaultSalaryStructure(s));
      }
      saveSchoolStore(parsed, institutionId);
      return parsed;
    }
  } catch (e) {
    console.error('Failed to load school store from memory', e);
  }

  const initial = createEmptySchoolStore();
  saveSchoolStore(initial, institutionId);
  return initial;
}

export function getLastSaveTime(): string {
  try {
    const raw = lastSchoolStoreSaveAt;
    if (raw) {
      const d = new Date(raw);
      if (!isNaN(d.getTime())) {
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
    }
  } catch {
    // Ignore error
  }
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function saveSchoolStore(data: SchoolStoreData, institutionId?: string | null): void {
  try {
    if (institutionId !== undefined) setActiveSchoolTenant(institutionId);
    const nowIso = new Date().toISOString();
    const storageKey = getSchoolStoreStorageKey(institutionId);
    schoolStoreMemory.set(storageKey, { data, savedAt: nowIso });
    lastSchoolStoreSaveAt = nowIso;
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('teqverse_store_saved', { detail: { timestamp: nowIso } }));
      }, 0);
    }
  } catch (e) {
    console.error('Failed to persist school store', e);
  }
}

export function resetToCleanSchool(schoolName = ''): SchoolStoreData {
  const clean = createEmptySchoolStore(schoolName);
  saveSchoolStore(clean);
  return clean;
}

/* =========================================================================
   GENERIC CSV EXPORT & IMPORT UTILITIES (RFC 4180 COMPLIANT WITH UTF-8 BOM)
   ========================================================================= */

export interface CsvColumnDef<T = any> {
  key: keyof T | string;
  header: string;
  formatter?: (val: any, row: T) => string | number | null | undefined;
}

function escapeCsvCell(val: any): string {
  if (val === null || val === undefined) return '""';
  if (typeof val === 'boolean') return val ? '"Yes"' : '"No"';
  if (typeof val === 'number') return String(val);
  if (Array.isArray(val)) {
    val = val.join('; ');
  } else if (typeof val === 'object') {
    try {
      val = JSON.stringify(val);
    } catch {
      val = '[Object]';
    }
  }

  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return `"${str}"`;
}

export function exportToCsv<T extends Record<string, any>>(
  data: T[],
  filename: string = 'export.csv',
  columns?: CsvColumnDef<T>[]
): boolean {
  try {
    if (!data || data.length === 0) {
      console.warn('exportToCsv called with empty data array.');
    }

    let csvContent = '';

    if (columns && columns.length > 0) {
      const headerRow = columns.map(c => escapeCsvCell(c.header)).join(',');
      csvContent += headerRow + '\r\n';

      data.forEach(row => {
        const line = columns
          .map(col => {
            const rawVal = col.key in row ? row[col.key] : (row as any)[col.key];
            const formatted = col.formatter ? col.formatter(rawVal, row) : rawVal;
            return escapeCsvCell(formatted);
          })
          .join(',');
        csvContent += line + '\r\n';
      });
    } else if (data.length > 0) {
      const keys = Object.keys(data[0]);
      const headerRow = keys.map(k => escapeCsvCell(k)).join(',');
      csvContent += headerRow + '\r\n';

      data.forEach(row => {
        const line = keys.map(k => escapeCsvCell(row[k])).join(',');
        csvContent += line + '\r\n';
      });
    } else {
      csvContent = '"No Data"\r\n';
    }

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const finalFilename = filename.toLowerCase().endsWith('.csv') ? filename : `${filename}.csv`;

    if (typeof window !== 'undefined') {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', finalFilename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }

    return true;
  } catch (error) {
    console.error('Failed to export CSV file:', error);
    return false;
  }
}

export function parseCsvString<T = Record<string, string>>(csvText: string): T[] {
  if (!csvText || typeof csvText !== 'string') return [];

  const lines = csvText.split(/\r\n|\n|\r/).filter(l => l.trim().length > 0);
  if (lines.length < 2) return [];

  const parseRow = (rowStr: string): string[] => {
    const result: string[] = [];
    let cur = '';
    let inQuotes = false;

    for (let i = 0; i < rowStr.length; i++) {
      const char = rowStr[i];
      if (char === '"') {
        if (inQuotes && rowStr[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += char;
      }
    }
    result.push(cur.trim());
    return result;
  };

  const headers = parseRow(lines[0]).map(h => h.replace(/^["']|["']$/g, '').trim());
  const rows: T[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseRow(lines[i]);
    if (values.length === 0 || (values.length === 1 && values[0] === '')) continue;

    const rowObj: any = {};
    headers.forEach((h, idx) => {
      rowObj[h] = values[idx] !== undefined ? values[idx].replace(/^["']|["']$/g, '').trim() : '';
    });
    rows.push(rowObj);
  }

  return rows;
}
