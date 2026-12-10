export type PlanType = 'FREE' | 'STARTER' | 'BASIC' | 'PROFESSIONAL' | 'PRO' | 'PREMIUM' | 'ENTERPRISE';
export type CanonicalPlan = 'BASIC' | 'PRO' | 'PREMIUM' | 'ENTERPRISE';

export type UserRole =
  | 'Platform Owner'
  | 'Developer'
  | 'Super Admin'
  | 'School Admin'
  | 'Principal'
  | 'Vice Principal'
  | 'Cashier'
  | 'Accountant'
  | 'Staff'
  | 'Teacher'
  | 'Class Teacher'
  | 'Librarian'
  | 'Transport Manager'
  | 'Driver'
  | 'Receptionist'
  | 'Student'
  | 'Parent'
  | (string & {});

export type StudentStatus = 'Active' | 'Inactive' | 'Suspended' | 'Alumni' | 'Transferred' | 'Withdrawn' | string;
export type CommuteType = 'Day Scholar' | 'Hosteler' | 'Day Scholar (Bus)' | 'Day Scholar (Own Transport)' | string;
export type DocumentCategory = 'Admission' | 'Identity' | 'Academic' | 'Medical' | 'Transfer' | 'Financial' | 'Other' | string;
export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Half-Day' | 'Leave' | 'Excused' | string;
export type DailyAttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'ON_LEAVE' | 'HOLIDAY' | string;
export type StickyNoteColor = 'yellow' | 'blue' | 'green' | 'pink' | 'purple' | 'amber' | string;
export type FeeCategory = string;

export interface StudentDocument {
  id: string;
  name?: string;
  title?: string;
  type?: string;
  fileType?: string;
  category?: DocumentCategory;
  url?: string;
  uploadedAt?: string;
  uploadDate?: string;
  documentNo?: string;
  issueDate?: string;
  issuingAuthority?: string;
  verifiedBy?: string;
  isVerified?: boolean;
  verifiedDate?: string;
  notes?: string;
  fileSizeBytes?: number;
  [key: string]: any;
}

export interface Student {
  id?: string;
  publicId?: string;
  studentId?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  admissionNo: string;
  classGrade: string;
  section: string;
  rollNo?: string;
  parentPhone?: string;
  parentEmail?: string;
  parentName?: string;
  fatherName?: string;
  fatherPhone?: string;
  motherName?: string;
  motherPhone?: string;
  emergencyContact?: string;
  aadhaarNo?: string;
  dob?: string;
  city?: string;
  state?: string;
  pincode?: string;
  status?: StudentStatus;
  gender?: 'Male' | 'Female' | 'Other' | string;
  commuteType?: CommuteType;
  busRoute?: string;
  busRouteNo?: string;
  busStop?: string;
  bloodGroup?: string;
  address?: string;
  medicalAlerts?: string;
  photoUrl?: string;
  documents?: StudentDocument[];
  feeTotalAssigned?: number;
  feeConcession?: number;
  feeBreakdown?: Record<string, number>;
  feeNotes?: string;
  feeBalance?: number;
  feeUpdatedAt?: string;
  isDeleted?: boolean;
  createdAt?: string;
  [key: string]: any;
}

export interface TamperState {
  isTampered: boolean;
  reason?: string;
  recoveryCode?: string;
  [key: string]: any;
}

export interface LicenseInfo {
  schoolName: string;
  institutionId?: string;
  licenseHolder?: string;
  plan: PlanType;
  studentLimit?: number;
  adminLimit?: number;
  staffLimit?: number;
  machineId: string;
  expiryDate: string;
  status: 'Active' | 'Trial' | 'Expired' | 'Suspended' | 'Invalid' | string;
  licenseId: string;
  issuedDate: string;
  isEvaluation?: boolean;
  daysRemaining: number;
  signature?: string;
  product?: string;
  version?: string;
  tamperState?: TamperState;
  [key: string]: any;
}

export interface PlanLimitConfig {
  title: string;
  maxStudents: number;
  maxAdminUsers: number;
  maxStaff: number;
  maxClasses: number;
  pricePerYearInr: number;
  features: string[];
  [key: string]: any;
}

export interface SchoolProfile {
  id?: string;
  name: string;
  code?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  phone?: string;
  email?: string;
  website?: string;
  affiliationNo?: string;
  board?: string;
  logoUrl?: string;
  academicYear?: string;
  principalName?: string;
  fontFamily?: string;
  [key: string]: any;
}

export interface StickyNote {
  id: string;
  title: string;
  content: string;
  color: StickyNoteColor;
  createdAt: string;
  [key: string]: any;
}

/** One guardian identity per school; a guardian may be linked to multiple students. */
export interface GuardianProfile {
  id: string;
  publicId: string;
  institutionId: string;
  fullName: string;
  phone?: string;
  email?: string;
  aadhaarLast4?: string;
  aadhaarVerificationStatus: 'NOT_VERIFIED' | 'OFFLINE_VERIFIED' | 'NOT_REQUIRED';
  aadhaarVerifiedAt?: string;
  createdAt?: string;
}

/** Relationship record joining one guardian to one student. */
export interface StudentGuardian {
  id: string;
  institutionId: string;
  studentId: string;
  guardianId: string;
  relationship: string;
  isPrimary: boolean;
  canReceiveNotifications: boolean;
}

export type TeacherStaff = Record<string, any> & { id?: string; publicId?: string; empId?: string };
export type FeePayment = Record<string, any>;
export type FeePaymentItem = Record<string, any>;
export type FeeHead = Record<string, any>;
export type AttendanceRecord = Record<string, any>;
export type StaffAttendanceRecord = Record<string, any>;
export type StaffLeaveRequest = Record<string, any>;
export type StaffSalaryStructure = Record<string, any>;
export type StaffChecklistItem = Record<string, any>;
export type PayrollRecord = Record<string, any>;
export type PayrollPunctualityPolicy = Record<string, any>;
export type GeneratedMonthlyPayroll = Record<string, any>;
export type ItemizedSalaryDeduction = Record<string, any>;
export type HalfDayApprovalRequest = Record<string, any>;
export type AttendanceCorrectionRequest = Record<string, any>;
export type RawBiometricPunch = Record<string, any>;
export type ProcessedDailyAttendance = Record<string, any>;
export type ClassGrade = Record<string, any>;
export type Subject = Record<string, any>;
export type SyllabusItem = Record<string, any>;
export type TimetableSlot = Record<string, any>;
export type Exam = Record<string, any>;
export type ExamScheduleItem = Record<string, any>;
export type MarkEntry = Record<string, any>;
export type BoardQuestionPaper = Record<string, any>;
export type BoardExamSection = Record<string, any>;
export type BoardExamQuestion = Record<string, any>;
export type Book = Record<string, any>;
export type BookIssue = Record<string, any>;
export type InventoryItem = Record<string, any>;
export type InventoryTransaction = Record<string, any>;
export type ItemDistributionRecord = Record<string, any>;
export type Vehicle = Record<string, any>;
export type BusRoute = Record<string, any>;
export type HostelBlock = Record<string, any>;
export type HostelRoom = Record<string, any>;
export type HostelStudent = Record<string, any>;
export type HostelLeave = Record<string, any>;
export type AccountVoucher = Record<string, any>;
export type CertificateRecord = Record<string, any>;
export type CommunicationLog = Record<string, any>;
export type WhatsAppMessage = Record<string, any>;
export type SchoolEvent = Record<string, any>;
export type AcademicCalendarEvent = Record<string, any>;
export type Meeting = Record<string, any>;
export type Parent = Record<string, any>;
export type PromotionHistoryRecord = Record<string, any>;
export type AppUser = Record<string, any>;
export type CustomRole = Record<string, any>;
export type RoleModulePermission = Record<string, any>;
export type AuditLogEntry = Record<string, any>;
export type UserAuditEvent = Record<string, any>;
export type IdentityPolicy = Record<string, any>;
export type BulkProvisionRow = Record<string, any>;
export type BulkProvisionResult = Record<string, any>;
export type AiControlConfig = Record<string, any>;
export type AiAuditRecord = Record<string, any>;
export type OcrExtractedDocument = Record<string, any>;
export type OcrExtractedField = Record<string, any>;

export interface SchoolStoreData {
  profile: SchoolProfile;
  students: Student[];
  staff: TeacherStaff[];
  feePayments?: FeePayment[];
  payments?: FeePayment[];
  attendanceRecords?: AttendanceRecord[];
  staffAttendance?: StaffAttendanceRecord[];
  staffAppraisals?: Record<string, any>[];
  classes?: ClassGrade[];
  subjects?: Subject[];
  exams?: Exam[];
  examSchedules?: ExamScheduleItem[];
  marks?: MarkEntry[];
  books?: Book[];
  bookIssues?: BookIssue[];
  inventory?: InventoryItem[];
  vehicles?: Vehicle[];
  busRoutes?: BusRoute[];
  hostelBlocks?: HostelBlock[];
  hostelRooms?: HostelRoom[];
  hostelStudents?: HostelStudent[];
  vouchers?: AccountVoucher[];
  roles?: CustomRole[];
  appUsers?: AppUser[];
  auditLogs?: AuditLogEntry[];
  permissionAuditLogs?: Record<string, any>[];
  aiSettings?: AiControlConfig;
  [key: string]: any;
}
