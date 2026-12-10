import React, { useState, useMemo } from 'react';
import {
  ShieldCheck,
  UserPlus,
  Lock,
  Unlock,
  KeyRound,
  ShieldAlert,
  UserX,
  Power,
  Plus,
  Search,
  Printer,
  X,
  Edit3,
  Trash2,
  Eye,
  Check,
  Sliders,
  Sparkles,
  Info,
  CheckSquare,
  Square,
  FolderOpen,
  DollarSign,
  GraduationCap,
  Building,
  UserCheck,
  Download,
  Filter,
  Smartphone,
  Copy,
  ArrowRight,
  Send,
  Share2,
  CheckCircle2,
  History,
  Clock,
  FileText,
  RotateCcw,
  Flame,
  AlertTriangle,
  Zap,
  Settings,
  Upload,
  RefreshCw,
  FileSpreadsheet,
  CheckCircle,
  Mail,
  HelpCircle as QuestionIcon
} from 'lucide-react';
import {
  AppUser,
  CustomRole,
  RoleModulePermission,
  SchoolStoreData,
  AuditLogEntry,
  IdentityPolicy,
  BulkProvisionRow,
  BulkProvisionResult,
  UserAuditEvent
} from '../types';
import { recordAuditLog } from '../services/auditService';
import { printElementOrWindow } from '../utils/pdfExport';
import { identityService } from '../services/identityService';
import { validateUsername } from '../utils/usernameValidation';
import { IdentityOnboardingHub } from '../components/IdentityOnboardingHub';

interface UserRolesViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

interface ModuleDefinition {
  key: string;
  label: string;
  category: 'academics' | 'finance' | 'campus' | 'admin';
  categoryLabel: string;
  descriptions: Record<string, string>;
}

const ALL_MODULES: ModuleDefinition[] = [
  {
    key: 'dashboard',
    label: 'Dashboard & Analytics',
    category: 'admin',
    categoryLabel: 'Administration & System',
    descriptions: {
      view: 'View Analytics & KPI Metrics',
      create: 'Add Dashboard Widgets',
      edit: 'Customize Dashboard Layout',
      delete: 'Remove Widgets / Shortcuts',
      print: 'Print Executive Summary',
      export: 'Export KPI Statistics'
    }
  },
  {
    key: 'students',
    label: 'Students & Admissions',
    category: 'academics',
    categoryLabel: 'Academics & Scholars',
    descriptions: {
      view: 'View Student Directory',
      create: 'Enroll / Register Students',
      edit: 'Edit Student Profiles & Status',
      delete: 'Delete / Purge Student Record',
      print: 'Print Student Profile / ID Card',
      export: 'Export Student Records'
    }
  },
  {
    key: 'classes',
    label: 'Classes & Sections',
    category: 'academics',
    categoryLabel: 'Academics & Scholars',
    descriptions: {
      view: 'View Classes & Sections',
      create: 'Add New Class / Section',
      edit: 'Edit Class Capacity & Timetable',
      delete: 'Delete Class / Section',
      print: 'Print Class Roster & Roll List',
      export: 'Export Class Grade Sheets'
    }
  },
  {
    key: 'attendance',
    label: 'Attendance Registry',
    category: 'academics',
    categoryLabel: 'Academics & Scholars',
    descriptions: {
      view: 'View Attendance Records',
      create: 'Mark Daily Attendance',
      edit: 'Edit / Override Attendance',
      delete: 'Delete Attendance Logs',
      print: 'Print Monthly Attendance Sheet',
      export: 'Export Attendance Reports'
    }
  },
  {
    key: 'fees',
    label: 'Fee Treasury & Billing',
    category: 'finance',
    categoryLabel: 'Finance & Accounts',
    descriptions: {
      view: 'View Fee Structure & Dues',
      create: 'Generate Invoices & Demands',
      edit: 'Edit / Collect Fee Payments',
      delete: 'Void / Cancel Fee Receipts',
      print: 'Print Official Fee Receipts',
      export: 'Export Fee Collection Reports'
    }
  },
  {
    key: 'accounts',
    label: 'Accounts & Daybook',
    category: 'finance',
    categoryLabel: 'Finance & Accounts',
    descriptions: {
      view: 'View Daybook & Ledgers',
      create: 'Record Income / Expense Vouchers',
      edit: 'Edit Accounting Entries',
      delete: 'Delete / Reverse Vouchers',
      print: 'Print Payment Vouchers',
      export: 'Export Financial Statements'
    }
  },
  {
    key: 'hostel',
    label: 'Hostel & Boarding',
    category: 'campus',
    categoryLabel: 'Campus & Facilities',
    descriptions: {
      view: 'View Hostel Rooms & Scholars',
      create: 'Allot Hostel Beds',
      edit: 'Edit Allotments / Status',
      delete: 'Vacate / Remove Allotment',
      print: 'Print Hostel Gate Pass',
      export: 'Export Hostel Occupancy'
    }
  },
  {
    key: 'transport',
    label: 'Transport & Fleet',
    category: 'campus',
    categoryLabel: 'Campus & Facilities',
    descriptions: {
      view: 'View Bus Routes & Telemetry',
      create: 'Add Route / Vehicle',
      edit: 'Edit Route Stops & Driver Info',
      delete: 'Delete Bus Route',
      print: 'Print Bus Route Pass',
      export: 'Export Transport Allocation'
    }
  },
  {
    key: 'staff',
    label: 'Staff Directory & HR',
    category: 'admin',
    categoryLabel: 'Administration & System',
    descriptions: {
      view: 'View Staff Directory',
      create: 'Add Staff Member',
      edit: 'Edit Staff Profile & Payroll',
      delete: 'Terminate / Remove Staff Record',
      print: 'Print Staff Profile / ID Card',
      export: 'Export Staff Roster'
    }
  },
  {
    key: 'exams',
    label: 'Examinations & Marks',
    category: 'academics',
    categoryLabel: 'Academics & Scholars',
    descriptions: {
      view: 'View Exam Schedules & Grades',
      create: 'Create Exam Timetable',
      edit: 'Enter / Edit Student Marks',
      delete: 'Delete Exam Schedule',
      print: 'Print Student Report Cards',
      export: 'Export Exam Marksheets'
    }
  },
  {
    key: 'certificates',
    label: 'Certificates & Documents',
    category: 'academics',
    categoryLabel: 'Academics & Scholars',
    descriptions: {
      view: 'View Issued Certificates',
      create: 'Generate Transfer / Bonafide',
      edit: 'Edit Certificate Content',
      delete: 'Revoke Certificate',
      print: 'Print Official Certificates',
      export: 'Export Certificate Register'
    }
  },
  {
    key: 'library',
    label: 'Library Management',
    category: 'campus',
    categoryLabel: 'Campus & Facilities',
    descriptions: {
      view: 'View Book Catalog & Status',
      create: 'Add New Book Title',
      edit: 'Issue / Return Books',
      delete: 'Remove Book from Catalog',
      print: 'Print Book Barcode / Card',
      export: 'Export Circulation Data'
    }
  },
  {
    key: 'inventory',
    label: 'Inventory & Assets',
    category: 'campus',
    categoryLabel: 'Campus & Facilities',
    descriptions: {
      view: 'View Inventory Registry',
      create: 'Add Stock / Item',
      edit: 'Edit Quantities & Stock Value',
      delete: 'Write-off / Delete Asset',
      print: 'Print Stock Report',
      export: 'Export Inventory Ledger'
    }
  },
  {
    key: 'roles',
    label: 'User Roles & System RBAC',
    category: 'admin',
    categoryLabel: 'Administration & System',
    descriptions: {
      view: 'View System Roles & Permissions',
      create: 'Create Custom Roles',
      edit: 'Edit Role Permission Matrix',
      delete: 'Delete Custom Roles',
      print: 'Print Access Matrix Report',
      export: 'Export Security Audit'
    }
  }
];

export type PermissionActionKey =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'export'
  | 'print'
  | 'import'
  | 'approve'
  | 'manage'
  | 'configure';

const PERMISSION_ACTIONS: Array<{ key: PermissionActionKey; label: string; color: string }> = [
  { key: 'view', label: 'View', color: 'text-sky-600 dark:text-sky-400' },
  { key: 'create', label: 'Add', color: 'text-emerald-600 dark:text-emerald-400' },
  { key: 'edit', label: 'Edit', color: 'text-amber-600 dark:text-amber-400' },
  { key: 'delete', label: 'Delete', color: 'text-rose-600 dark:text-rose-400' },
  { key: 'export', label: 'Export', color: 'text-purple-600 dark:text-purple-400' },
  { key: 'print', label: 'Print', color: 'text-indigo-600 dark:text-indigo-400' },
  { key: 'import', label: 'Import', color: 'text-teal-600 dark:text-teal-400' },
  { key: 'approve', label: 'Approve', color: 'text-blue-600 dark:text-blue-400' },
  { key: 'manage', label: 'Manage', color: 'text-violet-600 dark:text-violet-400' },
  { key: 'configure', label: 'Configure', color: 'text-fuchsia-600 dark:text-fuchsia-400' }
];

export const UserRolesView: React.FC<UserRolesViewProps> = ({ store, onUpdateStore }) => {
  const [activeTab, setActiveTab] = useState<'matrix' | 'roles' | 'users' | 'onboarding' | 'history' | 'policy'>('matrix');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');

  // Audit History Tab Filter State
  const [historySearchTerm, setHistorySearchTerm] = useState('');
  const [historyRoleFilter, setHistoryRoleFilter] = useState('All');
  const [historyTimeFilter, setHistoryTimeFilter] = useState<'all' | 'today' | 'week'>('all');

  // Interactive Visual Permission Matrix State
  const [selectedMatrixRoleId, setSelectedMatrixRoleId] = useState<string>('role-cashier');
  const [matrixViewMode, setMatrixViewMode] = useState<'single' | 'compare' | 'heatmap'>('single');
  const [matrixCategoryFilter, setMatrixCategoryFilter] = useState<string>('all');
  const [matrixSearchKeyword, setMatrixSearchKeyword] = useState<string>('');
  const [matrixNotice, setMatrixNotice] = useState<string | null>(null);

  // Central Identity Policy State
  const [identityPolicy, setIdentityPolicy] = useState<IdentityPolicy>({
    institutionId: store.profile?.id || 'inst-teqverse-main',
    studentPrefix: 'STU',
    teacherPrefix: 'TCH',
    staffPrefix: 'STF',
    parentPrefix: 'PAR',
    usernameFormat: '{PREFIX}-{YEAR}-{SEQUENCE}',
    sequencePadding: 4,
    autoProvisionStudents: true,
    autoProvisionTeachers: true,
    autoProvisionStaff: true,
    autoProvisionParents: false,
    requireActivation: true,
    activationTokenExpiryHours: 48,
    passwordMinLength: 8
  });
  const [isPolicySaving, setIsPolicySaving] = useState(false);
  const [policySaveNotice, setPolicySaveNotice] = useState<string | null>(null);

  // Live Server Users & Audit Logs
  const [serverUsers, setServerUsers] = useState<AppUser[]>([]);
  const [serverAuditLogs, setServerAuditLogs] = useState<UserAuditEvent[]>([]);
  const [isLoadingIdentity, setIsLoadingIdentity] = useState(false);

  // Bulk Provisioning Wizard State
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkStep, setBulkStep] = useState<'input' | 'preview' | 'result'>('input');
  const [bulkCsvText, setBulkCsvText] = useState('');
  const [bulkCreateParents, setBulkCreateParents] = useState(false);
  const [bulkPreviewData, setBulkPreviewData] = useState<{
    totalRows: number;
    validCount: number;
    duplicateCount: number;
    invalidCount: number;
    preview: BulkProvisionRow[];
  } | null>(null);
  const [bulkCommitResult, setBulkCommitResult] = useState<BulkProvisionResult | null>(null);
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  // Admin-Triggered Password Reset Token Modal State
  const [resetTokenData, setResetTokenData] = useState<{
    username: string;
    fullName: string;
    resetToken: string;
    expiresAt: string;
  } | null>(null);
  const [sendCredTarget, setSendCredTarget] = useState<AppUser | null>(null);
  const [sendCredEmail, setSendCredEmail] = useState('');
  const [sendCredBusy, setSendCredBusy] = useState(false);
  const [sendCredError, setSendCredError] = useState<string | null>(null);
  const [sendCredResult, setSendCredResult] = useState<{
    username: string;
    email: string;
    emailSent: boolean;
    emailStatus: string;
    initialPassword?: string;
    fullName: string;
    role: string;
  } | null>(null);
  const [copiedSendCred, setCopiedSendCred] = useState(false);
  const [isTokenCopied, setIsTokenCopied] = useState(false);

  // Account Status Change Confirmation Modal State
  const [statusConfirmData, setStatusConfirmData] = useState<{
    user: AppUser;
    newStatus: 'Active' | 'Suspended' | 'Deactivated';
    reason: string;
  } | null>(null);

  // Modals
  const [isAddUserModalOpen, setIsAddUserModalOpen] = useState(false);
  const [isAddRoleModalOpen, setIsAddRoleModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [selectedLinkStaffId, setSelectedLinkStaffId] = useState('');
  const [selectedParentStudentIds, setSelectedParentStudentIds] = useState<string[]>([]);
  const [isLinkingDirectoryRecord, setIsLinkingDirectoryRecord] = useState(false);
  const [directoryLinkMessage, setDirectoryLinkMessage] = useState<string | null>(null);
  const [directoryLinkError, setDirectoryLinkError] = useState<string | null>(null);
  const [editingRole, setEditingRole] = useState<CustomRole | null>(null);
  const [selectedAuditRole, setSelectedAuditRole] = useState<CustomRole | null>(null);

  // New User Form State
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newUserDesignation, setNewUserDesignation] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newUserProvisionMode, setNewUserProvisionMode] = useState<'password' | 'activation'>('password');
  const [newUserRole, setNewUserRole] = useState<string>('School Admin');
  const [isCreatingUser, setIsCreatingUser] = useState(false);
  const [mobileRoleError, setMobileRoleError] = useState<string | null>(null);
  const [isSavingMobileRole, setIsSavingMobileRole] = useState(false);
  const [newStaffDirectorySearch, setNewStaffDirectorySearch] = useState('');
  const [newStaffDirectoryType, setNewStaffDirectoryType] = useState<'All' | 'Teacher' | 'Staff'>('All');
  const [newStaffDirectoryDepartmentFilter, setNewStaffDirectoryDepartmentFilter] = useState('All');
  const [newStaffDirectoryDesignationFilter, setNewStaffDirectoryDesignationFilter] = useState('All');
  const [selectedNewStaffDirectoryId, setSelectedNewStaffDirectoryId] = useState('');
  const [newDirectorySelectionError, setNewDirectorySelectionError] = useState<string | null>(null);
  const [pendingEditDirectoryLinkId, setPendingEditDirectoryLinkId] = useState('');
  const [isSavingUserEdit, setIsSavingUserEdit] = useState(false);
  const [userEditError, setUserEditError] = useState<string | null>(null);

  // Staff directory records available for account creation and account linking.
  const staffDirectoryLinkOptions = useMemo(() => (
    (store.staff || []).map((person: any) => {
      const staffText = [
        person.staffType, person.staff_type, person.type, person.role, person.designation
      ].filter(Boolean).join(' ').toLowerCase();
      const isTeacher = Boolean(person.isTeacher || person.is_teacher) ||
        /teacher|teaching|faculty|professor|lecturer|instructor|educator|academic staff|\btgt\b|\bpgt\b/.test(staffText);
      return {
        id: String(person.id || person.staffId || person.staff_id || '').trim(),
        linkedEntityType: isTeacher ? 'Teacher' as const : 'Staff' as const,
        name: String(person.name || person.fullName || person.full_name || `${person.firstName || ''} ${person.lastName || ''}`.trim() || 'Staff member').trim(),
        employeeId: String(person.empId || person.emp_id || person.employeeId || person.employee_id || '').trim(),
        designation: String(person.designation || person.role || '').trim(),
        department: String(person.department || '').trim(),
        email: String(person.email || '').trim(),
        phone: String(person.phone || person.mobile || person.mobileNumber || '').trim(),
        status: String(person.status || person.employmentStatus || person.employment_status || 'Active'),
        isDeleted: Boolean(person.isDeleted || person.is_deleted || person.deleted)
      };
    }).filter((person: any) => Boolean(person.id) && !person.isDeleted)
  ), [store.staff]);

  React.useEffect(() => {
    setSelectedLinkStaffId(
      String((editingUser as any)?.linkedEntityId || (editingUser as any)?.linked_entity_id || pendingEditDirectoryLinkId || '')
    );
    setPendingEditDirectoryLinkId('');
    setDirectoryLinkMessage(null);
    setDirectoryLinkError(null);
    setUserEditError(null);
    const rawLinks = (editingUser as any)?.linkedStudentIds || (editingUser as any)?.linked_student_ids || [];
    let parsedLinks: any[] = [];
    try { parsedLinks = Array.isArray(rawLinks) ? rawLinks : JSON.parse(String(rawLinks || '[]')); } catch { parsedLinks = []; }
    setSelectedParentStudentIds(parsedLinks.map((value: any) => String(value?.id || value?.studentId || value)).filter(Boolean));
  }, [editingUser?.id]);

  // Mobile Role Creation & Mandatory Permission Matrix State
  const [isMobileRoleModalOpen, setIsMobileRoleModalOpen] = useState(false);
  const [mobileRolePhone, setMobileRolePhone] = useState('');
  const [mobileRoleFullName, setMobileRoleFullName] = useState('');
  const [mobileRoleTitle, setMobileRoleTitle] = useState('');
  const [mobileRoleDesignation, setMobileRoleDesignation] = useState('');
  const [mobileRoleEmail, setMobileRoleEmail] = useState('');
  const [mobileRoleStep, setMobileRoleStep] = useState<1 | 2>(1);
  const [mobileRolePermissions, setMobileRolePermissions] = useState<RoleModulePermission[]>(() =>
    ALL_MODULES.map(m => ({
      module: m.key,
      label: m.label,
      view: false,
      create: false,
      edit: false,
      delete: false,
      print: false,
      export: false,
      import: false,
      approve: false,
      manage: false,
      configure: false
    }))
  );

  // New Role Form State
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [modalCategoryFilter, setModalCategoryFilter] = useState<string>('all');
  const [modalSearchKeyword, setModalSearchKeyword] = useState<string>('');
  const [newPermissions, setNewPermissions] = useState<RoleModulePermission[]>(() =>
    ALL_MODULES.map(m => ({
      module: m.key,
      label: m.label,
      view: false,
      create: false,
      edit: false,
      delete: false,
      print: false,
      export: false,
      import: false,
      approve: false,
      manage: false,
      configure: false
    }))
  );

  // Generated Credentials Display Modal State
  const [generatedCredentials, setGeneratedCredentials] = useState<{
    username: string;
    tempPassword: string;
    fullName: string;
    roleName: string;
    mobileNumber: string;
    activationMode?: boolean;
    invitationSent?: boolean;
    activationUrl?: string | null;
    activationToken?: string | null;
  } | null>(null);
  const [isCopiedNotice, setIsCopiedNotice] = useState(false);

  // Load identity policy, live server users, and audit logs on component mount
  React.useEffect(() => {
    let isMounted = true;
    async function loadIdentityData() {
      setIsLoadingIdentity(true);
      try {
        const [policy, users, logs] = await Promise.all([
          identityService.getPolicy(),
          identityService.getUsers(),
          identityService.getAuditLogs()
        ]);
        if (isMounted) {
          if (policy) setIdentityPolicy(policy);
          if (users && users.length > 0) setServerUsers(users);
          if (logs && logs.length > 0) setServerAuditLogs(logs);
        }
      } catch (e) {
        console.warn('Identity data loading error, falling back to local store:', e);
      } finally {
        if (isMounted) setIsLoadingIdentity(false);
      }
    }
    loadIdentityData();
    return () => {
      isMounted = false;
    };
  }, []);

  // Compute merged users from authoritative server users + local store fallback
  const appUsers = useMemo(() => {
    if (serverUsers.length === 0) return store.appUsers || [];
    const map = new Map<string, AppUser>();
    (store.appUsers || []).forEach(u => map.set(u.id, u));
    serverUsers.forEach(u => map.set(u.id, u));
    return Array.from(map.values());
  }, [serverUsers, store.appUsers]);

  const newStaffDirectoryChoices = useMemo(() => {
    const normalizedPhone = (value: any) => String(value || '').replace(/[^0-9]/g, '');
    return staffDirectoryLinkOptions.map((person: any) => {
      const linkedUser = appUsers.find(user => {
        const userType = String((user as any).linkedEntityType || (user as any).linked_entity_type || '').toLowerCase();
        const userId = String((user as any).linkedEntityId || (user as any).linked_entity_id || '');
        const sameLink = userType === person.linkedEntityType.toLowerCase() && userId === person.id;
        const sameEmail = Boolean(person.email && String(user.email || '').trim().toLowerCase() === person.email.toLowerCase());
        const samePhone = Boolean(person.phone && normalizedPhone(user.phone) && normalizedPhone(user.phone) === normalizedPhone(person.phone));
        const loginRole = String(user.role || '').toLowerCase();
        return sameLink || (
          ['teacher', 'staff'].includes(loginRole) && (sameEmail || samePhone)
        );
      }) || null;
      const unavailable = ['inactive', 'suspended', 'terminated', 'resigned', 'deactivated'].includes(String(person.status || 'Active').toLowerCase());
      return { ...person, linkedUser, isUnavailable: unavailable };
    });
  }, [staffDirectoryLinkOptions, appUsers]);

  const filteredNewStaffDirectoryChoices = useMemo(() => {
    const query = newStaffDirectorySearch.trim().toLowerCase();
    return newStaffDirectoryChoices.filter((person: any) => {
      if (newStaffDirectoryType !== 'All' && person.linkedEntityType !== newStaffDirectoryType) return false;
      if (person.isDeleted) return false;
      if (query) {
        const haystack = [
          person.name, person.employeeId, person.department, person.designation,
          person.email, person.phone, person.id, person.linkedEntityType
        ].join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (newStaffDirectoryDepartmentFilter !== 'All' && person.department !== newStaffDirectoryDepartmentFilter) return false;
      if (newStaffDirectoryDesignationFilter !== 'All' && person.designation !== newStaffDirectoryDesignationFilter) return false;
      return true;
    });
  }, [newStaffDirectoryChoices, newStaffDirectoryType, newStaffDirectorySearch, newStaffDirectoryDepartmentFilter, newStaffDirectoryDesignationFilter]);

  const selectedNewStaffDirectoryRecord = useMemo(
    () => newStaffDirectoryChoices.find((person: any) => person.id === selectedNewStaffDirectoryId) || null,
    [newStaffDirectoryChoices, selectedNewStaffDirectoryId]
  );


  // Default system roles template if store roles are incomplete
  const defaultStandardRoles: CustomRole[] = useMemo(() => [
    {
      id: 'role-super-admin',
      name: 'Super Admin',
      description: 'Master Administrator with unrestricted root access across all modules.',
      isSystem: true,
      isActive: true,
      createdAt: '2026-01-01',
      permissions: ALL_MODULES.map(m => ({
        module: m.key, label: m.label, view: true, create: true, edit: true, delete: true, print: true, export: true, import: true, approve: true, manage: true, configure: true
      }))
    },
    {
      id: 'role-cashier',
      name: 'Cashier',
      description: 'Fee treasury counter & cash register. Access restricted strictly to Fee Collection, Daybook, and Scholar Search.',
      isSystem: false,
      isActive: true,
      createdAt: '2026-01-01',
      permissions: ALL_MODULES.map(m => {
        const isFinance = ['fees', 'accounts', 'students', 'dashboard'].includes(m.key);
        return {
          module: m.key, label: m.label, view: isFinance, create: ['fees', 'accounts'].includes(m.key), edit: ['fees', 'accounts'].includes(m.key), delete: false, print: isFinance, export: isFinance, import: false, approve: false, manage: false, configure: false
        };
      })
    },
    {
      id: 'role-staff',
      name: 'Staff',
      description: 'Standard non-teaching staff access. Directory-linked account with least-privilege access to staff, attendance, meetings and service requests.',
      isSystem: false,
      isActive: true,
      createdAt: '2026-01-01',
      permissions: ALL_MODULES.map(m => {
        const canView = ['dashboard', 'staff', 'attendance', 'meetings', 'requests'].includes(m.key);
        return {
          module: m.key,
          label: m.label,
          view: canView,
          create: ['attendance', 'requests'].includes(m.key),
          edit: ['attendance', 'requests'].includes(m.key),
          delete: false,
          print: ['staff', 'attendance'].includes(m.key),
          export: false,
          import: false,
          approve: false,
          manage: false,
          configure: false
        };
      })
    },
    {
      id: 'role-teacher',
      name: 'Teacher',
      description: 'Academic instructor role. Access restricted to Attendance, Examinations, Marks Entry, Class Timetable, and Central Library.',
      isSystem: false,
      isActive: true,
      createdAt: '2026-01-01',
      permissions: ALL_MODULES.map(m => {
        const isAcademic = ['attendance', 'exams', 'classes', 'students', 'library', 'dashboard', 'timetable'].includes(m.key);
        return {
          module: m.key, label: m.label, view: isAcademic, create: ['attendance', 'exams'].includes(m.key), edit: ['attendance', 'exams'].includes(m.key), delete: false, print: isAcademic, export: false, import: false, approve: false, manage: false, configure: false
        };
      })
    },
    {
      id: 'role-accountant',
      name: 'Accountant',
      description: 'Financial controller role with access to Fee Treasury, Daybook Ledgers, Voucher Posting, and P&L Statements.',
      isSystem: false,
      isActive: true,
      createdAt: '2026-01-01',
      permissions: ALL_MODULES.map(m => {
        const isFinance = ['fees', 'accounts', 'students', 'staff', 'dashboard', 'payroll'].includes(m.key);
        return {
          module: m.key, label: m.label, view: isFinance, create: isFinance, edit: isFinance, delete: false, print: isFinance, export: isFinance, import: false, approve: ['accounts', 'fees'].includes(m.key), manage: false, configure: false
        };
      })
    }
  ], []);

  const customRoles = useMemo(() => {
    const currentRoles = store.roles || [];
    if (currentRoles.length === 0) return defaultStandardRoles;
    // Ensure standard Cashier/Teacher/Accountant exist in list if missing
    const existingIds = new Set(currentRoles.map(r => r.id));
    const missing = defaultStandardRoles.filter(d => !existingIds.has(d.id) && !currentRoles.some(r => r.name.toLowerCase() === d.name.toLowerCase()));
    return [...currentRoles, ...missing];
  }, [store.roles, defaultStandardRoles]);

  // Helper to record role audit log entry in store
  const appendAuditLogToStore = (prevStore: SchoolStoreData, roleName: string, roleId: string, summary: string): AuditLogEntry[] => {
    const newEntry: AuditLogEntry = {
      id: `audit-role-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      userId: 'usr-root-admin',
      userName: 'Root Administrator (@admin)',
      userRole: 'Super Admin',
      action: 'UPDATE',
      module: 'User Roles',
      recordId: roleId,
      recordName: roleName,
      newValue: summary,
      timestamp: new Date().toISOString(),
      reversible: true,
      isReversed: false
    };
    return [newEntry, ...(prevStore.auditLogs || [])].slice(0, 500);
  };

  const defaultAuditSeedLogs: AuditLogEntry[] = useMemo(() => [
    {
      id: 'audit-hist-1',
      userId: 'usr-admin-1',
      userName: 'Root Administrator (@admin)',
      userRole: 'Super Admin',
      action: 'UPDATE',
      module: 'User Roles',
      recordId: 'role-cashier',
      recordName: 'Cashier',
      oldValue: 'Full Access to Accounts',
      newValue: 'Restricted Accounts & Staff modules to Read-Only; Granted Fee Collection & Receipt Generation',
      timestamp: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
      reversible: true,
      isReversed: false
    },
    {
      id: 'audit-hist-2',
      userId: 'usr-admin-1',
      userName: 'Root Administrator (@admin)',
      userRole: 'Super Admin',
      action: 'UPDATE',
      module: 'User Roles',
      recordId: 'role-teacher',
      recordName: 'Teacher',
      oldValue: 'Default Permissions',
      newValue: 'Applied ACADEMICS preset: Granted Attendance, Exams, Classes & Student Directory view/edit',
      timestamp: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
      reversible: true,
      isReversed: false
    },
    {
      id: 'audit-hist-3',
      userId: 'usr-admin-1',
      userName: 'Root Administrator (@admin)',
      userRole: 'Super Admin',
      action: 'CREATE',
      module: 'User Roles',
      recordId: 'role-hostel-warden',
      recordName: 'Hostel Warden',
      oldValue: 'None',
      newValue: 'Created Custom Role with Hostel & Transport Management privileges',
      timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
      reversible: true,
      isReversed: false
    },
    {
      id: 'audit-hist-4',
      userId: 'usr-admin-1',
      userName: 'Root Administrator (@admin)',
      userRole: 'Super Admin',
      action: 'UPDATE',
      module: 'User Roles',
      recordId: 'role-accountant',
      recordName: 'Accountant',
      oldValue: 'Standard Cashier Permissions',
      newValue: 'Granted Approve Vouchers & Ledger Edit permissions in Financial Accounts',
      timestamp: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
      reversible: true,
      isReversed: false
    }
  ], []);

  const historyLogs = useMemo(() => {
    const storeLogs = (store.auditLogs || []).filter(l => l.module === 'User Roles' || (l.recordName && l.recordName.toLowerCase().includes('role')));
    const combined = [...storeLogs, ...defaultAuditSeedLogs];
    const seen = new Set<string>();
    return combined.filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [store.auditLogs, defaultAuditSeedLogs]);

  const filteredHistoryLogs = useMemo(() => {
    const q = historySearchTerm.toLowerCase();
    const rf = historyRoleFilter.toLowerCase();
    return historyLogs.filter(log => {
      const matchSearch =
        !historySearchTerm ||
        (log.recordName || '').toLowerCase().includes(q) ||
        (log.userName || '').toLowerCase().includes(q) ||
        String(log.newValue || '').toLowerCase().includes(q);

      const matchRole =
        historyRoleFilter === 'All' ||
        (log.recordName || '').toLowerCase() === rf ||
        (log.recordId || '').toLowerCase() === rf;

      let matchTime = true;
      if (historyTimeFilter === 'today') {
        const logDate = new Date(log.timestamp).toDateString();
        const todayDate = new Date().toDateString();
        matchTime = logDate === todayDate;
      } else if (historyTimeFilter === 'week') {
        const logTime = new Date(log.timestamp).getTime();
        const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
        matchTime = logTime >= weekAgo;
      }

      return matchSearch && matchRole && matchTime;
    });
  }, [historyLogs, historySearchTerm, historyRoleFilter, historyTimeFilter]);

  // Risk Score & Over-Privilege Analysis Engine for Heatmap View
  const getRoleRiskMetrics = (role: CustomRole) => {
    const isSuperAdmin = role.id === 'role-super-admin' || role.name === 'Super Admin';
    if (isSuperAdmin) {
      return {
        score: 100,
        level: 'ROOT',
        label: 'Root Super Admin',
        color: 'bg-sky-500/10 text-sky-400 border-sky-500/30',
        badgeBg: 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300',
        isOverPrivileged: false,
        remediation: null,
        warnings: ['Protected root system administrator possessing complete unrestricted authority.']
      };
    }

    const permissions = role.permissions || [];
    let totalGranted = 0;
    let sensitiveCount = 0;
    const warnings: string[] = [];

    permissions.forEach(p => {
      const grantedInMod = [p.view, p.create, p.edit, p.delete, p.export, p.print, p.import, p.approve, p.manage, p.configure].filter(Boolean).length;
      totalGranted += grantedInMod;

      if (p.delete) sensitiveCount += 2;
      if (p.approve) sensitiveCount += 2;
      if (p.manage) sensitiveCount += 2;
      if (p.configure) sensitiveCount += 2;

      const isRoleCashier = (role.name || '').toLowerCase().includes('cashier');
      const isRoleTeacher = (role.name || '').toLowerCase().includes('teacher');

      if (isRoleCashier) {
        if (['staff', 'classes', 'library'].includes(p.module) && p.view) {
          warnings.push(`Cashier has unneeded access to ${p.label}`);
        }
        if (['accounts', 'fees'].includes(p.module) && p.delete) {
          warnings.push(`Cashier possesses DELETE rights on ${p.label}`);
        }
      }

      if (isRoleTeacher) {
        if (['accounts', 'fees', 'payroll'].includes(p.module) && (p.edit || p.create || p.delete)) {
          warnings.push(`Teacher possesses financial edit rights on ${p.label}`);
        }
      }
    });

    const maxTotal = ALL_MODULES.length * 10;
    const rawScore = Math.round((totalGranted / maxTotal) * 100);
    const isOverPrivileged = rawScore > 35 || sensitiveCount > 6 || warnings.length > 0;

    let level: 'CRITICAL' | 'ELEVATED' | 'BALANCED' = 'BALANCED';
    let label = 'Least Privilege Compliant';
    let color = 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    let badgeBg = 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300';
    let remediation: 'teacher' | 'cashier' | 'warden' | 'readonly' = 'readonly';

    if ((role.name || '').toLowerCase().includes('cashier')) remediation = 'cashier';
    else if ((role.name || '').toLowerCase().includes('teacher')) remediation = 'teacher';
    else if ((role.name || '').toLowerCase().includes('warden')) remediation = 'warden';

    if (isOverPrivileged || rawScore > 45) {
      level = 'CRITICAL';
      label = 'OVER-PRIVILEGED RISK';
      color = 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40';
      badgeBg = 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300';
    } else if (rawScore > 20 || sensitiveCount > 2) {
      level = 'ELEVATED';
      label = 'Elevated Write Rights';
      color = 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40';
      badgeBg = 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300';
    }

    return {
      score: rawScore,
      level,
      label,
      color,
      badgeBg,
      isOverPrivileged,
      remediation,
      warnings,
      totalGranted,
      sensitiveCount
    };
  };

  // Interactive Matrix Handlers (Live Auto-save to store)
  const triggerMatrixNotice = (msg: string) => {
    setMatrixNotice(msg);
    setTimeout(() => setMatrixNotice(null), 3500);
  };

  const toggleMatrixPermission = (roleId: string, moduleKey: string, action: PermissionActionKey) => {
    onUpdateStore(prev => {
      const existing = prev.roles && prev.roles.length > 0 ? prev.roles : defaultStandardRoles;
      const targetExists = existing.some(r => r.id === roleId);
      const rolesList = targetExists ? existing : [...existing, ...defaultStandardRoles.filter(d => d.id === roleId)];

      let actionDesc = '';
      let targetRoleName = '';

      const updated = rolesList.map(r => {
        if (r.id !== roleId) return r;
        targetRoleName = r.name;
        const permissions = ALL_MODULES.map(m => {
          const current = r.permissions?.find(p => p.module === m.key) || {
            module: m.key, label: m.label, view: false, create: false, edit: false, delete: false, export: false, print: false, import: false, approve: false, manage: false, configure: false
          };
          if (m.key !== moduleKey) return current;
          const nextVal = !current[action];
          actionDesc = `Toggled '${action}' permission on '${m.label}' module to ${nextVal ? 'GRANTED' : 'REVOKED'}`;
          return { ...current, [action]: nextVal };
        });
        return { ...r, permissions };
      });

      const updatedLogs = appendAuditLogToStore(prev, targetRoleName || roleId, roleId, actionDesc);
      return { ...prev, roles: updated, auditLogs: updatedLogs };
    });
    triggerMatrixNotice(`Permission '${action}' for module '${moduleKey}' updated.`);
  };

  const setRowPermissionsMatrix = (roleId: string, moduleKey: string, mode: 'all' | 'readonly' | 'none') => {
    onUpdateStore(prev => {
      const existing = prev.roles && prev.roles.length > 0 ? prev.roles : defaultStandardRoles;
      const targetExists = existing.some(r => r.id === roleId);
      const rolesList = targetExists ? existing : [...existing, ...defaultStandardRoles.filter(d => d.id === roleId)];

      let targetRoleName = '';
      const updated = rolesList.map(r => {
        if (r.id !== roleId) return r;
        targetRoleName = r.name;
        const permissions = ALL_MODULES.map(m => {
          const current = r.permissions?.find(p => p.module === m.key) || {
            module: m.key, label: m.label, view: false, create: false, edit: false, delete: false, export: false, print: false, import: false, approve: false, manage: false, configure: false
          };
          if (m.key !== moduleKey) return current;
          if (mode === 'all') {
            return { ...current, view: true, create: true, edit: true, delete: true, export: true, print: true, import: true, approve: true, manage: true, configure: true };
          }
          if (mode === 'readonly') {
            return { ...current, view: true, create: false, edit: false, delete: false, export: true, print: true, import: false, approve: false, manage: false, configure: false };
          }
          return { ...current, view: false, create: false, edit: false, delete: false, export: false, print: false, import: false, approve: false, manage: false, configure: false };
        });
        return { ...r, permissions };
      });

      const actionDesc = `Set all permissions on '${moduleKey}' module to ${mode.toUpperCase()}`;
      const updatedLogs = appendAuditLogToStore(prev, targetRoleName || roleId, roleId, actionDesc);
      return { ...prev, roles: updated, auditLogs: updatedLogs };
    });
    triggerMatrixNotice(`Row permissions for '${moduleKey}' updated to ${mode.toUpperCase()}.`);
  };

  const toggleColumnMatrix = (roleId: string, action: PermissionActionKey) => {
    onUpdateStore(prev => {
      const existing = prev.roles && prev.roles.length > 0 ? prev.roles : defaultStandardRoles;
      const targetExists = existing.some(r => r.id === roleId);
      const rolesList = targetExists ? existing : [...existing, ...defaultStandardRoles.filter(d => d.id === roleId)];

      const roleObj = rolesList.find(r => r.id === roleId);
      if (!roleObj) return prev;

      const allChecked = ALL_MODULES.every(m => {
        const perm = roleObj.permissions?.find(p => p.module === m.key);
        return Boolean(perm?.[action]);
      });

      const newStatus = !allChecked;
      const updated = rolesList.map(r => {
        if (r.id !== roleId) return r;
        const permissions = ALL_MODULES.map(m => {
          const current = r.permissions?.find(p => p.module === m.key) || {
            module: m.key, label: m.label, view: false, create: false, edit: false, delete: false, export: false, print: false, import: false, approve: false, manage: false, configure: false
          };
          return { ...current, [action]: newStatus };
        });
        return { ...r, permissions };
      });

      const actionDesc = `Batch toggled '${action}' action across all ERP modules to ${newStatus ? 'ENABLED' : 'DISABLED'}`;
      const updatedLogs = appendAuditLogToStore(prev, roleObj.name, roleId, actionDesc);
      return { ...prev, roles: updated, auditLogs: updatedLogs };
    });
    triggerMatrixNotice(`Batch '${action}' permissions toggled for role.`);
  };

  const applyPresetToMatrixRole = (roleId: string, preset: 'all' | 'readonly' | 'teacher' | 'cashier' | 'warden' | 'clear') => {
    onUpdateStore(prev => {
      const existing = prev.roles && prev.roles.length > 0 ? prev.roles : defaultStandardRoles;
      const targetExists = existing.some(r => r.id === roleId);
      const rolesList = targetExists ? existing : [...existing, ...defaultStandardRoles.filter(d => d.id === roleId)];

      let targetRoleName = '';
      const updated = rolesList.map(r => {
        if (r.id !== roleId) return r;
        targetRoleName = r.name;
        const permissions = ALL_MODULES.map(m => {
          if (preset === 'all') {
            return { module: m.key, label: m.label, view: true, create: true, edit: true, delete: true, export: true, print: true, import: true, approve: true, manage: true, configure: true };
          }
          if (preset === 'readonly') {
            return { module: m.key, label: m.label, view: true, create: false, edit: false, delete: false, export: true, print: true, import: false, approve: false, manage: false, configure: false };
          }
          if (preset === 'teacher') {
            const isAcademic = ['attendance', 'exams', 'classes', 'students', 'library', 'dashboard', 'timetable'].includes(m.key);
            return { module: m.key, label: m.label, view: isAcademic, create: ['attendance', 'exams'].includes(m.key), edit: ['attendance', 'exams'].includes(m.key), delete: false, print: isAcademic, export: false, import: false, approve: false, manage: false, configure: false };
          }
          if (preset === 'cashier') {
            const isFinance = ['fees', 'accounts', 'students', 'dashboard'].includes(m.key);
            return { module: m.key, label: m.label, view: isFinance, create: ['fees', 'accounts'].includes(m.key), edit: ['fees', 'accounts'].includes(m.key), delete: false, print: isFinance, export: isFinance, import: false, approve: false, manage: false, configure: false };
          }
          if (preset === 'warden') {
            const isCampus = ['hostel', 'transport', 'students', 'dashboard'].includes(m.key);
            return { module: m.key, label: m.label, view: isCampus, create: ['hostel', 'transport'].includes(m.key), edit: ['hostel', 'transport'].includes(m.key), delete: false, print: isCampus, export: isCampus, import: false, approve: false, manage: false, configure: false };
          }
          return { module: m.key, label: m.label, view: false, create: false, edit: false, delete: false, export: false, print: false, import: false, approve: false, manage: false, configure: false };
        });
        return { ...r, permissions };
      });

      const actionDesc = `Applied '${preset.toUpperCase()}' permission preset matrix`;
      const updatedLogs = appendAuditLogToStore(prev, targetRoleName || roleId, roleId, actionDesc);
      return { ...prev, roles: updated, auditLogs: updatedLogs };
    });
    triggerMatrixNotice(`Applied '${preset.toUpperCase()}' permission preset.`);
  };

  const filteredUsers = appUsers.filter(u => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      (u.username || '').toLowerCase().includes(q) ||
      (u.fullName || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.role || '').toLowerCase().includes(q);
    const matchesRole = roleFilter === 'All' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  // Preset permissions for Mobile Role Creation Workflow
  const applyPresetToMobileRole = (preset: 'all' | 'readonly' | 'standard' | 'teacher' | 'cashier' | 'warden' | 'clear') => {
    setMobileRolePermissions(
      ALL_MODULES.map(m => {
        if (preset === 'all') {
          return {
            module: m.key,
            label: m.label,
            view: true, create: true, edit: true, delete: true, export: true, print: true, import: true, approve: true, manage: true, configure: true
          };
        }
        if (preset === 'readonly') {
          return {
            module: m.key, label: m.label, view: true, create: false, edit: false, delete: false, export: true, print: true, import: false, approve: false, manage: false, configure: false
          };
        }
        if (preset === 'standard') {
          return {
            module: m.key, label: m.label, view: true, create: true, edit: true, delete: false, export: false, print: true, import: false, approve: false, manage: false, configure: false
          };
        }
        if (preset === 'teacher') {
          const isAcademic = ['attendance', 'exams', 'classes', 'students', 'library', 'dashboard'].includes(m.key);
          return {
            module: m.key, label: m.label, view: isAcademic, create: ['attendance', 'exams'].includes(m.key), edit: ['attendance', 'exams'].includes(m.key), delete: false, print: isAcademic, export: false, import: false, approve: false, manage: false, configure: false
          };
        }
        if (preset === 'cashier') {
          const isFinance = ['fees', 'accounts', 'students', 'dashboard'].includes(m.key);
          return {
            module: m.key, label: m.label, view: isFinance, create: ['fees', 'accounts'].includes(m.key), edit: ['fees', 'accounts'].includes(m.key), delete: false, print: isFinance, export: isFinance, import: false, approve: false, manage: false, configure: false
          };
        }
        if (preset === 'warden') {
          const isCampus = ['hostel', 'transport', 'students', 'dashboard'].includes(m.key);
          return {
            module: m.key, label: m.label, view: isCampus, create: ['hostel', 'transport'].includes(m.key), edit: ['hostel', 'transport'].includes(m.key), delete: false, print: isCampus, export: isCampus, import: false, approve: false, manage: false, configure: false
          };
        }
        return {
          module: m.key, label: m.label, view: false, create: false, edit: false, delete: false, export: false, print: false, import: false, approve: false, manage: false, configure: false
        };
      })
    );
  };

  const toggleMobileRolePermission = (moduleKey: string, action: PermissionActionKey) => {
    setMobileRolePermissions(prev =>
      prev.map(p => (p.module === moduleKey ? { ...p, [action]: !p[action] } : p))
    );
  };

  const setRowPermissionsMobile = (moduleKey: string, mode: 'all' | 'readonly' | 'none') => {
    setMobileRolePermissions(prev =>
      prev.map(p => {
        if (p.module !== moduleKey) return p;
        if (mode === 'all') {
          return { ...p, view: true, create: true, edit: true, delete: true, export: true, print: true, import: true, approve: true, manage: true, configure: true };
        }
        if (mode === 'readonly') {
          return { ...p, view: true, create: false, edit: false, delete: false, export: true, print: true, import: false, approve: false, manage: false, configure: false };
        }
        return { ...p, view: false, create: false, edit: false, delete: false, export: false, print: false, import: false, approve: false, manage: false, configure: false };
      })
    );
  };

  const toggleColumnMobile = (action: PermissionActionKey) => {
    const allChecked = mobileRolePermissions.every(p => p[action]);
    setMobileRolePermissions(prev => prev.map(p => ({ ...p, [action]: !allChecked })));
  };

  const handleCreateMobileRoleUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMobileRoleError(null);

    if (!mobileRolePhone.trim()) {
      setMobileRoleError('Please enter user mobile number.');
      return;
    }
    if (!mobileRoleFullName.trim()) {
      setMobileRoleError('Please enter user full name.');
      return;
    }
    if (!mobileRoleTitle.trim()) {
      setMobileRoleError('Please enter role title (e.g. School Admin, Academic Coordinator).');
      return;
    }

    const hasAnyPermission = mobileRolePermissions.some(
      p => p.view || p.create || p.edit || p.delete || p.print || p.export || p.import || p.approve || p.manage || p.configure
    );

    if (!hasAnyPermission) {
      setMobileRoleError('Mandatory Permission Matrix: Please grant at least one permission capability before saving the role.');
      return;
    }

    setIsSavingMobileRole(true);
    try {
      const cleanPhoneDigits = mobileRolePhone.replace(/\D/g, '');
      const roleName = mobileRoleTitle.trim();

      // 1. Persist role definition on backend (skip if standard system role already exists)
      let savedRoleId = customRoles.find(r => r.name.toLowerCase() === roleName.toLowerCase())?.id || `role-${Date.now()}`;
      try {
        const existingRole = customRoles.find(r => r.name.toLowerCase() === roleName.toLowerCase());
        if (!existingRole) {
          const roleRes = await identityService.createRoleDefinition({
            name: roleName,
            description: `Custom role (${roleName}) configured via Role & Account wizard`,
            permissions: mobileRolePermissions
          });
          if (roleRes.data?.role?.id) {
            savedRoleId = roleRes.data.role.id;
          }
        }
      } catch {
        // Standard system roles (e.g. School Admin, Accountant) are resolved server-side when creating the user
      }

      // 2. Generate initial credentials and persist user AUTHORITATIVELY in backend database
      const namePart = mobileRoleFullName.trim().toLowerCase().replace(/[^a-z]/g, '').slice(0, 8);
      const phonePart = cleanPhoneDigits.length >= 4 ? cleanPhoneDigits.slice(-4) : String(Math.floor(1000 + Math.random() * 9000));
      const autoUsername = namePart ? `${namePart}${phonePart}` : `user${cleanPhoneDigits || phonePart}`;
      const randomPin = Math.floor(1000 + Math.random() * 9000);
      const autoTempPassword = `TeqVerse@${randomPin}!`;

      const response = await identityService.createUser({
        fullName: mobileRoleFullName.trim(),
        role: roleName,
        customUsername: autoUsername,
        email: mobileRoleEmail.trim() || undefined,
        phone: mobileRolePhone.trim(),
        designation: mobileRoleDesignation.trim() || roleName,
        permissions: mobileRolePermissions,
        password: autoTempPassword,
        requireActivation: false
      });

      const created = response.data?.user;
      if (!created) {
        throw new Error(response.error || 'Server did not confirm user account creation.');
      }

      const targetRole: CustomRole = {
        id: savedRoleId,
        name: roleName,
        description: `Role (${roleName}) configured with granular permissions`,
        isSystem: false,
        isActive: true,
        createdAt: new Date().toISOString().split('T')[0],
        permissions: mobileRolePermissions
      };

      const persistedUser: AppUser = {
        ...created,
        roleId: savedRoleId,
        mobileNumber: created.phone || mobileRolePhone.trim(),
        designation: mobileRoleDesignation.trim() || created.designation || roleName,
        isFirstLogin: true,
        status: (created as any).status || 'Active'
      };

      onUpdateStore(prev => {
        const existingRoles = prev.roles || [];
        const roleExists = existingRoles.some(r => r.name.toLowerCase() === roleName.toLowerCase());
        const updatedRoles = roleExists
          ? existingRoles.map(r => (r.name.toLowerCase() === roleName.toLowerCase() ? { ...r, permissions: mobileRolePermissions } : r))
          : [...existingRoles, targetRole];

        return {
          ...prev,
          roles: updatedRoles,
          appUsers: [persistedUser, ...(prev.appUsers || []).filter(u => u.id !== persistedUser.id)]
        };
      });
      setServerUsers(prev => [persistedUser, ...prev.filter(u => u.id !== persistedUser.id)]);

      setIsMobileRoleModalOpen(false);
      setMobileRoleStep(1);
      setGeneratedCredentials({
        username: persistedUser.username,
        tempPassword: autoTempPassword,
        fullName: persistedUser.fullName,
        roleName: persistedUser.role,
        mobileNumber: persistedUser.phone || mobileRolePhone.trim(),
        activationMode: false,
        invitationSent: response.data?.invitation?.sent === true
      });

      setMobileRolePhone('');
      setMobileRoleFullName('');
      setMobileRoleTitle('');
      setMobileRoleDesignation('');
      setMobileRoleEmail('');
    } catch (error: any) {
      setMobileRoleError(error?.message || 'Failed to create account on server. No local-only credentials were generated.');
    } finally {
      setIsSavingMobileRole(false);
    }
  };

  // Generate preview of next automatic username according to identity policy
  const autoGeneratedUsernamePreview = useMemo(() => {
    let prefix = (identityPolicy.studentPrefix || 'stu').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
    const roleLower = newUserRole.toLowerCase();
    if (roleLower.includes('teacher')) prefix = (identityPolicy.teacherPrefix || 'tch').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
    else if (roleLower.includes('staff')) prefix = (identityPolicy.staffPrefix || 'stf').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
    else if (roleLower.includes('parent')) prefix = (identityPolicy.parentPrefix || 'par').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
    else if (roleLower.includes('principal')) prefix = 'prn';
    else if (roleLower.includes('cashier') || roleLower.includes('accountant')) prefix = 'acc';
    else if (roleLower.includes('admin')) prefix = 'adm';

    const currentYear = new Date().getFullYear().toString();
    const padding = identityPolicy.sequencePadding || 4;
    const count = appUsers.filter(u => u.username.toLowerCase().startsWith(prefix.toLowerCase())).length + 1;
    return `${prefix}.${currentYear}.${String(count).padStart(padding, '0')}`;
  }, [identityPolicy, newUserRole, appUsers]);

  const handleCloseCreateUserModal = () => {
    setIsAddUserModalOpen(false);
    setSelectedNewStaffDirectoryId('');
    setNewStaffDirectorySearch('');
    setNewStaffDirectoryType('All');
    setNewStaffDirectoryDepartmentFilter('All');
    setNewStaffDirectoryDesignationFilter('All');
    setNewDirectorySelectionError(null);
    setNewUsername('');
    setNewFullName('');
    setNewEmail('');
    setNewPhone('');
    setNewUserDesignation('');
    setNewUserRole('Staff');
  };

  const handleSelectNewStaffDirectoryRecord = (person: any) => {
    setNewDirectorySelectionError(null);
    if (person.linkedUser) {
      setIsAddUserModalOpen(false);
      setPendingEditDirectoryLinkId(person.id);
      setEditingUser(person.linkedUser);
      return;
    }

    setSelectedNewStaffDirectoryId(person.id);
    setNewUserRole(person.linkedEntityType);
    setNewFullName(person.name);
    setNewEmail(person.email || '');
    setNewPhone(person.phone || '');
    setNewUserDesignation(person.designation || person.linkedEntityType);
    // Let the server generate a unique login ID from the selected person's name/role.
    setNewUsername('');
    setNewDirectorySelectionError(null);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewDirectorySelectionError(null);

    if (!newFullName.trim()) {
      setNewDirectorySelectionError('Select an existing directory record or enter a full name.');
      return;
    }
    if (newUsername.trim()) {
      const check = validateUsername(newUsername.trim());
      if (!check.valid) {
        setNewDirectorySelectionError(`Invalid Username: ${check.error || 'Please enter a valid username.'}`);
        return;
      }
    }

    const useActivation = newUserProvisionMode === 'activation';
    if (!useActivation && newPassword.trim().length < 8) {
      setNewDirectorySelectionError('Initial password must be at least 8 characters when creating an active login.');
      return;
    }
    if (useActivation && !newEmail.trim()) {
      setNewDirectorySelectionError('Official email is required for email activation mode (or switch to Set Initial Password).');
      return;
    }

    const linkedDirectoryRecord = selectedNewStaffDirectoryRecord;
    const normalizedRole = newUserRole.trim().toLowerCase();
    if (['teacher', 'staff'].includes(normalizedRole) && !linkedDirectoryRecord) {
      setNewDirectorySelectionError('Select an existing Teacher or Staff record from the directory before creating this login.');
      return;
    }
    if (linkedDirectoryRecord?.linkedUser) {
      setNewDirectorySelectionError('This directory record already has a login. Select it again to open that existing account for editing.');
      return;
    }
    if (linkedDirectoryRecord?.isUnavailable) {
      setNewDirectorySelectionError('This staff directory record is inactive or separated and cannot receive a new login.');
      return;
    }
    if (linkedDirectoryRecord && newUserRole !== linkedDirectoryRecord.linkedEntityType) {
      setNewDirectorySelectionError(`The selected directory record requires the ${linkedDirectoryRecord.linkedEntityType} role.`);
      return;
    }

    const matchedRole = customRoles.find(role => role.name.toLowerCase() === newUserRole.toLowerCase());
    setIsCreatingUser(true);

    try {
      const response = await identityService.createUser({
        fullName: newFullName.trim(),
        role: newUserRole,
        customUsername: newUsername.trim() || undefined,
        email: newEmail.trim() || undefined,
        phone: newPhone.trim() || undefined,
        designation: newUserDesignation.trim() || linkedDirectoryRecord?.designation || newUserRole,
        linkedEntityType: linkedDirectoryRecord?.linkedEntityType,
        linkedEntityId: linkedDirectoryRecord?.id,
        permissions: matchedRole?.permissions,
        password: useActivation ? undefined : newPassword.trim(),
        requireActivation: useActivation
      });

      const created = response.data?.user;
      if (!created) {
        throw new Error(response.error || 'The server did not confirm creation of this user account.');
      }

      const createdUser: AppUser = {
        ...created,
        linkedEntityType: linkedDirectoryRecord?.linkedEntityType || (created as any).linkedEntityType,
        linkedEntityId: linkedDirectoryRecord?.id || (created as any).linkedEntityId,
        designation: newUserDesignation.trim() || linkedDirectoryRecord?.designation || created.designation,
        status: (created as any).status || (useActivation ? 'Pending Activation' : 'Active')
      };
      onUpdateStore(prev => ({
        ...prev,
        appUsers: [createdUser, ...(prev.appUsers || []).filter(existing => existing.id !== createdUser.id)]
      }));
      setServerUsers(prev => [createdUser, ...prev.filter(existing => existing.id !== createdUser.id)]);

      setGeneratedCredentials({
        username: createdUser.username,
        tempPassword: useActivation ? 'Set password using the secure activation link' : newPassword.trim(),
        fullName: createdUser.fullName,
        roleName: createdUser.role,
        mobileNumber: createdUser.phone || '',
        activationMode: useActivation,
        invitationSent: (response.data as any)?.invitation?.sent === true,
        activationUrl: response.data?.activationUrl || null,
        activationToken: response.data?.activationToken || null
      });

      setIsAddUserModalOpen(false);
      setSelectedNewStaffDirectoryId('');
      setNewStaffDirectorySearch('');
      setNewStaffDirectoryType('All');
      setNewStaffDirectoryDepartmentFilter('All');
      setNewStaffDirectoryDesignationFilter('All');
      setNewDirectorySelectionError(null);
      setNewUsername('');
      setNewFullName('');
      setNewEmail('');
      setNewPhone('');
      setNewPassword('');
      setNewUserDesignation('');
      setNewUserRole('School Admin');
    } catch (error: any) {
      setNewDirectorySelectionError(error?.message || 'Account provisioning failed. No local-only login was created.');
    } finally {
      setIsCreatingUser(false);
    }
  };

  const handlePreviewBulk = async () => {
    if (!bulkCsvText.trim()) {
      setBulkError('Please paste or upload CSV data.');
      return;
    }
    setBulkError(null);
    setIsBulkProcessing(true);

    try {
      const lines = bulkCsvText.trim().split('\n').filter(l => l.trim().length > 0);
      const rows: Partial<BulkProvisionRow>[] = [];
      const startIndex = lines[0].toLowerCase().includes('name') ? 1 : 0;

      for (let i = startIndex; i < lines.length; i++) {
        const parts = lines[i].split(',').map(p => p.trim().replace(/^"|"$/g, ''));
        if (parts.length >= 2) {
          rows.push({
            rowNumber: i + 1,
            fullName: parts[0] || '',
            role: parts[1] || 'Student',
            email: parts[2] || undefined,
            phone: parts[3] || undefined,
            admissionNo: parts[4] || undefined,
            classGrade: parts[5] || undefined,
            parentPhone: parts[6] || undefined
          });
        }
      }

      if (rows.length === 0) {
        setBulkError('No valid rows found in CSV. Format: Full Name, Role, Email, Phone, Admission/Emp ID, Class/Grade, Parent Phone');
        setIsBulkProcessing(false);
        return;
      }

      const res = await identityService.previewBulk(rows);
      if (res.data) {
        setBulkPreviewData(res.data);
        setBulkStep('preview');
      } else {
        setBulkError(res.error || 'Failed to parse and validate rows.');
      }
    } catch (err: any) {
      setBulkError(err.message || 'Error processing CSV rows.');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleCommitBulk = async () => {
    if (!bulkPreviewData || bulkPreviewData.preview.length === 0) return;
    setIsBulkProcessing(true);
    setBulkError(null);

    try {
      const res = await identityService.commitBulk(bulkPreviewData.preview, bulkCreateParents);
      if (res.data) {
        setBulkCommitResult(res.data);
        setBulkStep('result');
        const updatedUsers = await identityService.getUsers();
        if (updatedUsers && updatedUsers.length > 0) {
          setServerUsers(updatedUsers);
          onUpdateStore(prev => ({
            ...prev,
            appUsers: updatedUsers
          }));
        }
      } else {
        setBulkError(res.error || 'Bulk provisioning commit failed.');
      }
    } catch (err: any) {
      setBulkError(err.message || 'Error committing bulk user accounts.');
    } finally {
      setIsBulkProcessing(false);
    }
  };

  const handleLinkExistingUserToDirectory = async () => {
    if (!editingUser) return;
    const role = String(editingUser.role || '').trim().toLowerCase();
    const linkedEntityType = role === 'teacher' ? 'Teacher' : role === 'staff' ? 'Staff' : null;
    if (!linkedEntityType) {
      setDirectoryLinkError('Only an account with the Teacher or Staff role can be linked to a staff directory record.');
      return;
    }
    if (!selectedLinkStaffId) {
      setDirectoryLinkError('Select the correct person from the staff directory first.');
      return;
    }

    setIsLinkingDirectoryRecord(true);
    setDirectoryLinkMessage(null);
    setDirectoryLinkError(null);
    try {
      const response = await identityService.linkUserToDirectory(
        editingUser.id,
        linkedEntityType,
        selectedLinkStaffId
      );
      if (!response.data?.success) {
        setDirectoryLinkError(response.error || 'The login account could not be linked. Check its role and directory record.');
        return;
      }

      const updatedUser = {
        ...editingUser,
        linkedEntityType,
        linkedEntityId: selectedLinkStaffId,
        linked_entity_type: linkedEntityType,
        linked_entity_id: selectedLinkStaffId
      } as AppUser;
      setEditingUser(updatedUser);
      setServerUsers(current => current.map(user => user.id === editingUser.id ? updatedUser : user));
      onUpdateStore(prev => ({
        ...prev,
        appUsers: (prev.appUsers || []).map(user => user.id === editingUser.id ? updatedUser : user)
      }));
      setDirectoryLinkMessage(response.data.message || 'Existing login successfully linked to the staff directory record.');
    } catch (error: any) {
      setDirectoryLinkError(error?.message || 'Failed to link the existing login to the staff directory.');
    } finally {
      setIsLinkingDirectoryRecord(false);
    }
  };

  const handleLinkParentToStudents = async () => {
    if (!editingUser || String(editingUser.role || '').toLowerCase() !== 'parent') return;
    if (selectedParentStudentIds.length === 0) {
      setDirectoryLinkError('Select at least one student linked to this parent/guardian.');
      return;
    }
    setIsLinkingDirectoryRecord(true);
    setDirectoryLinkMessage(null);
    setDirectoryLinkError(null);
    try {
      const response = await identityService.linkParentToStudents(editingUser.id, selectedParentStudentIds);
      if (!response.data?.success) {
        setDirectoryLinkError(response.error || 'Could not link this Parent account to the selected students.');
        return;
      }
      const updatedUser = {
        ...editingUser,
        studentId: selectedParentStudentIds[0],
        student_id: selectedParentStudentIds[0],
        linkedEntityType: 'Parent',
        linked_entity_type: 'Parent',
        linkedEntityId: selectedParentStudentIds[0],
        linked_entity_id: selectedParentStudentIds[0],
        linkedStudentIds: selectedParentStudentIds,
        linked_student_ids: selectedParentStudentIds
      } as AppUser;
      setEditingUser(updatedUser);
      setServerUsers(current => current.map(user => user.id === editingUser.id ? updatedUser : user));
      onUpdateStore(prev => ({
        ...prev,
        appUsers: (prev.appUsers || []).map(user => user.id === editingUser.id ? updatedUser : user)
      }));
      setDirectoryLinkMessage(response.data.message || 'Parent account linked successfully. Ask the parent to sign out and sign in again.');
    } catch (error: any) {
      setDirectoryLinkError(error?.message || 'Failed to link the Parent account to student records.');
    } finally {
      setIsLinkingDirectoryRecord(false);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setIsSavingUserEdit(true);
    setUserEditError(null);
    try {
      const profileResponse = await identityService.updateProfile(editingUser.id, {
        fullName: String(editingUser.fullName || '').trim(),
        email: String(editingUser.email || '').trim(),
        phone: String((editingUser as any).phone || '').trim(),
        designation: String((editingUser as any).designation || '').trim()
      });
      if (!profileResponse.data?.success) {
        throw new Error(profileResponse.error || 'The server did not save the user profile.');
      }

      const originalUser = appUsers.find(user => user.id === editingUser.id);
      if (originalUser && String(originalUser.role) !== String(editingUser.role)) {
        const roleResponse = await identityService.updateRole(editingUser.id, {
          role: editingUser.role,
          roleId: (editingUser as any).roleId,
          permissions: (editingUser as any).permissions,
          designation: String((editingUser as any).designation || '')
        });
        if (!roleResponse.data?.success) {
          throw new Error(roleResponse.error || 'The server did not save the assigned role.');
        }
      }

      if (originalUser && String(originalUser.status || 'Active') !== String(editingUser.status || 'Active')) {
        const statusResponse = await identityService.updateStatus(
          editingUser.id,
          editingUser.status as 'Active' | 'Suspended' | 'Deactivated',
          'Updated from User Management edit form'
        );
        if (!statusResponse.data?.success) {
          throw new Error(statusResponse.error || 'The server did not save the account status.');
        }
      }

      const refreshedUsers = await identityService.getUsers();
      const updatedUser = refreshedUsers.find(user => user.id === editingUser.id) || editingUser;
      if (refreshedUsers.length) setServerUsers(refreshedUsers);
      onUpdateStore(prev => ({
        ...prev,
        appUsers: (prev.appUsers || []).map(user => user.id === editingUser.id ? updatedUser : user)
      }));
      setEditingUser(null);
    } catch (error: any) {
      setUserEditError(error?.message || 'Failed to save user changes.');
    } finally {
      setIsSavingUserEdit(false);
    }
  };

  const handleDeleteUser = (userId: string) => {
    const userToDelete = appUsers.find(u => u.id === userId);
    if (userToDelete?.username === 'admin') {
      alert('The root system admin account (@admin) cannot be deleted.');
      return;
    }
    if (window.confirm('Delete this user account permanently?')) {
      onUpdateStore(prev => ({
        ...prev,
        appUsers: (prev.appUsers || []).filter(u => u.id !== userId)
      }));
    }
  };

  // Preset permission appliers
  const applyPresetToNewRole = (preset: 'all' | 'readonly' | 'standard' | 'teacher' | 'cashier' | 'warden' | 'clear') => {
    setNewPermissions(
      ALL_MODULES.map(m => {
        if (preset === 'all') {
          return {
            module: m.key,
            label: m.label,
            view: true,
            create: true,
            edit: true,
            delete: true,
            export: true,
            print: true,
            import: true,
            approve: true,
            manage: true,
            configure: true
          };
        }
        if (preset === 'readonly') {
          return {
            module: m.key,
            label: m.label,
            view: true,
            create: false,
            edit: false,
            delete: false,
            export: true,
            print: true,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        if (preset === 'standard') {
          return {
            module: m.key,
            label: m.label,
            view: true,
            create: true,
            edit: true,
            delete: false,
            export: false,
            print: true,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        if (preset === 'teacher') {
          const isAcademic = ['attendance', 'exams', 'classes', 'students', 'library', 'dashboard'].includes(m.key);
          return {
            module: m.key,
            label: m.label,
            view: isAcademic,
            create: ['attendance', 'exams'].includes(m.key),
            edit: ['attendance', 'exams'].includes(m.key),
            delete: false,
            print: isAcademic,
            export: false,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        if (preset === 'cashier') {
          const isFinance = ['fees', 'accounts', 'students', 'dashboard'].includes(m.key);
          return {
            module: m.key,
            label: m.label,
            view: isFinance,
            create: ['fees', 'accounts'].includes(m.key),
            edit: ['fees', 'accounts'].includes(m.key),
            delete: false,
            print: isFinance,
            export: isFinance,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        if (preset === 'warden') {
          const isCampus = ['hostel', 'transport', 'students', 'dashboard'].includes(m.key);
          return {
            module: m.key,
            label: m.label,
            view: isCampus,
            create: ['hostel', 'transport'].includes(m.key),
            edit: ['hostel', 'transport'].includes(m.key),
            delete: false,
            print: isCampus,
            export: isCampus,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        return {
          module: m.key,
          label: m.label,
          view: false,
          create: false,
          edit: false,
          delete: false,
          print: false,
          export: false,
          import: false,
          approve: false,
          manage: false,
          configure: false
        };
      })
    );
  };

  const applyPresetToEditingRole = (preset: 'all' | 'readonly' | 'standard' | 'teacher' | 'cashier' | 'warden' | 'clear') => {
    if (!editingRole) return;
    setEditingRole({
      ...editingRole,
      permissions: ALL_MODULES.map(m => {
        if (preset === 'all') {
          return {
            module: m.key,
            label: m.label,
            view: true,
            create: true,
            edit: true,
            delete: true,
            export: true,
            print: true,
            import: true,
            approve: true,
            manage: true,
            configure: true
          };
        }
        if (preset === 'readonly') {
          return {
            module: m.key,
            label: m.label,
            view: true,
            create: false,
            edit: false,
            delete: false,
            export: true,
            print: true,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        if (preset === 'standard') {
          return {
            module: m.key,
            label: m.label,
            view: true,
            create: true,
            edit: true,
            delete: false,
            export: false,
            print: true,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        if (preset === 'teacher') {
          const isAcademic = ['attendance', 'exams', 'classes', 'students', 'library', 'dashboard'].includes(m.key);
          return {
            module: m.key,
            label: m.label,
            view: isAcademic,
            create: ['attendance', 'exams'].includes(m.key),
            edit: ['attendance', 'exams'].includes(m.key),
            delete: false,
            print: isAcademic,
            export: false,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        if (preset === 'cashier') {
          const isFinance = ['fees', 'accounts', 'students', 'dashboard'].includes(m.key);
          return {
            module: m.key,
            label: m.label,
            view: isFinance,
            create: ['fees', 'accounts'].includes(m.key),
            edit: ['fees', 'accounts'].includes(m.key),
            delete: false,
            print: isFinance,
            export: isFinance,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        if (preset === 'warden') {
          const isCampus = ['hostel', 'transport', 'students', 'dashboard'].includes(m.key);
          return {
            module: m.key,
            label: m.label,
            view: isCampus,
            create: ['hostel', 'transport'].includes(m.key),
            edit: ['hostel', 'transport'].includes(m.key),
            delete: false,
            print: isCampus,
            export: isCampus,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        return {
          module: m.key,
          label: m.label,
          view: false,
          create: false,
          edit: false,
          delete: false,
          print: false,
          export: false,
          import: false,
          approve: false,
          manage: false,
          configure: false
        };
      })
    });
  };

  const toggleNewPermission = (moduleKey: string, action: PermissionActionKey) => {
    setNewPermissions(prev =>
      prev.map(p => (p.module === moduleKey ? { ...p, [action]: !p[action] } : p))
    );
  };

  const toggleEditingPermission = (moduleKey: string, action: PermissionActionKey) => {
    if (!editingRole) return;
    setEditingRole({
      ...editingRole,
      permissions: editingRole.permissions.map(p =>
        p.module === moduleKey ? { ...p, [action]: !p[action] } : p
      )
    });
  };

  // Row quick-toggle actions
  const setRowPermissionsNew = (moduleKey: string, mode: 'all' | 'readonly' | 'none') => {
    setNewPermissions(prev =>
      prev.map(p => {
        if (p.module !== moduleKey) return p;
        if (mode === 'all') {
          return {
            ...p,
            view: true,
            create: true,
            edit: true,
            delete: true,
            export: true,
            print: true,
            import: true,
            approve: true,
            manage: true,
            configure: true
          };
        }
        if (mode === 'readonly') {
          return {
            ...p,
            view: true,
            create: false,
            edit: false,
            delete: false,
            export: true,
            print: true,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        return {
          ...p,
          view: false,
          create: false,
          edit: false,
          delete: false,
          export: false,
          print: false,
          import: false,
          approve: false,
          manage: false,
          configure: false
        };
      })
    );
  };

  const setRowPermissionsEditing = (moduleKey: string, mode: 'all' | 'readonly' | 'none') => {
    if (!editingRole) return;
    setEditingRole({
      ...editingRole,
      permissions: editingRole.permissions.map(p => {
        if (p.module !== moduleKey) return p;
        if (mode === 'all') {
          return {
            ...p,
            view: true,
            create: true,
            edit: true,
            delete: true,
            export: true,
            print: true,
            import: true,
            approve: true,
            manage: true,
            configure: true
          };
        }
        if (mode === 'readonly') {
          return {
            ...p,
            view: true,
            create: false,
            edit: false,
            delete: false,
            export: true,
            print: true,
            import: false,
            approve: false,
            manage: false,
            configure: false
          };
        }
        return {
          ...p,
          view: false,
          create: false,
          edit: false,
          delete: false,
          export: false,
          print: false,
          import: false,
          approve: false,
          manage: false,
          configure: false
        };
      })
    });
  };

  // Column master toggle
  const toggleColumnNew = (action: PermissionActionKey) => {
    const allChecked = newPermissions.every(p => p[action]);
    setNewPermissions(prev => prev.map(p => ({ ...p, [action]: !allChecked })));
  };

  const toggleColumnEditing = (action: PermissionActionKey) => {
    if (!editingRole) return;
    const allChecked = editingRole.permissions.every(p => p[action]);
    setEditingRole({
      ...editingRole,
      permissions: editingRole.permissions.map(p => ({ ...p, [action]: !allChecked }))
    });
  };

  const handleCreateRole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) {
      alert('Please provide a name for the role.');
      return;
    }

    if (customRoles.some(r => r.name.toLowerCase() === newRoleName.trim().toLowerCase())) {
      alert(`A role named "${newRoleName.trim()}" already exists. Please choose a different title.`);
      return;
    }

    const createdRole: CustomRole = {
      id: `role-${Date.now()}`,
      name: newRoleName.trim(),
      description: newRoleDesc.trim() || 'Custom administrative role configured by Super Admin',
      isSystem: false,
      isActive: true,
      createdAt: new Date().toISOString().split('T')[0],
      permissions: newPermissions
    };

    onUpdateStore(prev => ({
      ...prev,
      roles: [...(prev.roles || []), createdRole]
    }));

    setIsAddRoleModalOpen(false);
    setNewRoleName('');
    setNewRoleDesc('');
  };

  const handleSaveEditedRole = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole) return;

    if (!editingRole.name.trim()) {
      alert('Please enter a role name.');
      return;
    }

    const previousRole = customRoles.find(r => r.id === editingRole.id);
    const oldName = previousRole?.name;
    const newName = editingRole.name.trim();

    onUpdateStore(prev => ({
      ...prev,
      roles: (prev.roles || []).map(r => (r.id === editingRole.id ? { ...editingRole, name: newName } : r)),
      // Automatically synchronize role rename to all assigned users
      appUsers: oldName && oldName !== newName
        ? (prev.appUsers || []).map(u => (u.role === oldName ? { ...u, role: newName } : u))
        : prev.appUsers
    }));

    setEditingRole(null);
  };

  const handleToggleRoleActive = (roleId: string, roleName: string) => {
    if (roleId === 'role-super-admin' || roleName === 'Super Admin') {
      alert('Super Admin is the protected root system role and cannot be deactivated.');
      return;
    }
    onUpdateStore(prev => ({
      ...prev,
      roles: (prev.roles || []).map(r =>
        r.id === roleId ? { ...r, isActive: r.isActive === false ? true : false } : r
      )
    }));
  };

  const handleResetPassword = async (userId: string, username: string) => {
    const targetUser = appUsers.find(u => u.id === userId);
    setResetTokenData(null);
    setIsTokenCopied(false);

    try {
      const res = await identityService.resetUserPassword(userId);
      if (!res.data?.resetToken) {
        throw new Error(res.error || 'The server did not issue a password-reset token.');
      }

      setResetTokenData({
        username,
        fullName: targetUser?.fullName || username,
        resetToken: res.data.resetToken,
        expiresAt: res.data.expiresAt || new Date(Date.now() + 2 * 3600 * 1000).toISOString()
      });
    } catch (err: any) {
      // Reset tokens must be generated and persisted by the server. Never
      // fabricate a client-only token that cannot authenticate a reset.
      console.error('Server password reset failed:', err);
      triggerMatrixNotice(`Password reset failed: ${err?.message || 'The server could not issue a reset token. Please retry.'}`);
    }
  };

  const openSendCredentialsModal = (user: AppUser) => {
    setSendCredTarget(user);
    setSendCredEmail(user.email || '');
    setSendCredError(null);
    setSendCredResult(null);
    setCopiedSendCred(false);
  };

  const handleConfirmSendCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendCredTarget) return;
    const cleanEmail = sendCredEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSendCredError('Please enter a valid recipient email address.');
      return;
    }

    setSendCredBusy(true);
    setSendCredError(null);
    try {
      const res = await identityService.sendCredentials(sendCredTarget.id, cleanEmail);
      if (!res.data?.success) {
        setSendCredError(res.error || 'Failed to send login credentials.');
        return;
      }

      setSendCredResult({
        username: res.data.username,
        email: res.data.email,
        emailSent: res.data.emailSent,
        emailStatus: res.data.emailStatus,
        initialPassword: res.data.initialPassword,
        fullName: sendCredTarget.fullName,
        role: sendCredTarget.role
      });

      const refreshed = await identityService.getUsers();
      if (refreshed.length > 0) {
        setServerUsers(refreshed);
        onUpdateStore(prev => ({
          ...prev,
          appUsers: refreshed
        }));
      } else {
        setServerUsers(prev =>
          prev.map(u => (u.id === sendCredTarget.id ? { ...u, email: res.data!.email, status: 'Active' } : u))
        );
        onUpdateStore(prev => ({
          ...prev,
          appUsers: (prev.appUsers || []).map(u =>
            u.id === sendCredTarget.id ? { ...u, email: res.data!.email, status: 'Active' } : u
          )
        }));
      }
      triggerMatrixNotice(
        res.data.emailSent
          ? `Credentials emailed to ${res.data.email} for @${res.data.username}.`
          : `Credentials activated for @${res.data.username}. Share the one-time password from the dialog.`
      );
    } catch (err: any) {
      setSendCredError(err?.message || 'Could not generate and send login credentials.');
    } finally {
      setSendCredBusy(false);
    }
  };

  const handleToggleLockUser = async (userId: string) => {
    const target = appUsers.find(u => u.id === userId);
    if (target?.username === 'admin' || target?.username === 'admin@teqverse.edu') {
      alert('Master admin account cannot be locked.');
      return;
    }
    const newLocked = !target?.isLocked;
    const newStatus = newLocked ? 'Suspended' : 'Active';

    try {
      await identityService.updateStatus(userId, newStatus, newLocked ? 'Locked by Administrator' : 'Unlocked by Administrator');
    } catch (e) {
      console.warn('Server lock update error:', e);
    }

    onUpdateStore(prev => ({
      ...prev,
      appUsers: (prev.appUsers || []).map(u =>
        u.id === userId ? { ...u, isLocked: newLocked, status: newStatus } : u
      )
    }));
    setServerUsers(prev =>
      prev.map(u => (u.id === userId ? { ...u, isLocked: newLocked, status: newStatus } : u))
    );
  };

  const handleRevokeAccess = (userId: string, username: string) => {
    if (username === 'admin' || username === 'admin@teqverse.edu') {
      alert('Cannot revoke access for master admin account.');
      return;
    }
    const target = appUsers.find(u => u.id === userId);
    if (!target) return;
    setStatusConfirmData({
      user: target,
      newStatus: 'Suspended',
      reason: 'Revoked by School Administration'
    });
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsPolicySaving(true);
    setPolicySaveNotice(null);

    try {
      const res = await identityService.updatePolicy(identityPolicy);
      if (res.data?.policy) {
        setIdentityPolicy(res.data.policy);
        setPolicySaveNotice('Central identity policy updated and synchronized successfully across all platforms.');
      } else {
        throw new Error(res.error || 'The server did not confirm that the identity policy was saved.');
      }
    } catch (err: any) {
      // The identity policy is institution-scoped server state. Do not report
      // a local-only change as saved or synchronized across platforms.
      setPolicySaveNotice(null);
      alert(`Failed to save identity policy: ${err?.message || 'Server request failed. Please retry.'}`);
    } finally {
      setIsPolicySaving(false);
      setTimeout(() => setPolicySaveNotice(null), 4000);
    }
  };

  const handleDeleteRole = (roleId: string, roleName: string) => {
    if (roleId === 'role-super-admin' || roleName === 'Super Admin') {
      alert('Super Admin is the protected root system role and cannot be deleted.');
      return;
    }

    if (
      window.confirm(
        `Are you sure you want to delete the role "${roleName}"?\n\nAny staff accounts assigned to "${roleName}" will automatically be migrated to "Super Admin".`
      )
    ) {
      onUpdateStore(prev => ({
        ...prev,
        roles: (prev.roles || []).filter(r => r.id !== roleId),
        appUsers: (prev.appUsers || []).map(u =>
          u.role === roleName ? { ...u, role: 'Super Admin', roleId: 'role-super-admin' } : u
        )
      }));

      if (selectedAuditRole?.id === roleId) {
        setSelectedAuditRole(null);
      }
      if (editingRole?.id === roleId) {
        setEditingRole(null);
      }
    }
  };

  // Filtered module list for the role modal
  const filteredModalModules = useMemo(() => {
    return ALL_MODULES.filter(m => {
      const matchCategory = modalCategoryFilter === 'all' || m.category === modalCategoryFilter;
      const q = (modalSearchKeyword || '').toLowerCase();
      const matchKeyword =
        q === '' ||
        (m.label || '').toLowerCase().includes(q) ||
        (m.descriptions ? Object.values(m.descriptions).some(d => typeof d === 'string' && d.toLowerCase().includes(q)) : false);
      return matchCategory && matchKeyword;
    });
  }, [modalCategoryFilter, modalSearchKeyword]);

  return (
    <div className="space-y-6">
      {/* Super Admin Privileges Master Banner */}
      <div className="bg-gradient-to-r from-sky-900 via-indigo-900 to-slate-900 text-white p-5 rounded-2xl shadow-lg border border-sky-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold tracking-tight font-['Outfit']">
                Super Admin Role & Granular Permission Control
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-black text-[10px] uppercase tracking-wider">
                Root Authority
              </span>
            </div>
            <p className="text-xs text-sky-200/80 mt-0.5">
              Super Admin possesses unrestricted root authority. Define customized staff roles with pinpoint granular toggles (e.g. <em>View Attendance, Edit Fees, Record Daybook, Vacate Hostel, Print Receipts</em>).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => {
              applyPresetToMobileRole('standard');
              setMobileRoleStep(1);
              setIsMobileRoleModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-md shadow-emerald-500/20 cursor-pointer transition-all"
          >
            <Smartphone className="w-4 h-4" />
            Create Role via Mobile
          </button>
          <button
            type="button"
            onClick={() => {
              setBulkStep('input');
              setBulkCsvText('');
              setBulkPreviewData(null);
              setBulkCommitResult(null);
              setBulkError(null);
              setIsBulkModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600/30 hover:bg-purple-600/50 text-purple-200 font-bold text-xs border border-purple-400/40 cursor-pointer transition-all"
          >
            <FileSpreadsheet className="w-4 h-4 text-purple-300" />
            Bulk CSV Provision
          </button>
          <button
            onClick={() => {
              setNewUserRole('Staff');
              setSelectedNewStaffDirectoryId('');
              setNewStaffDirectorySearch('');
              setNewStaffDirectoryType('All');
              setNewStaffDirectoryDepartmentFilter('All');
              setNewStaffDirectoryDesignationFilter('All');
              setNewDirectorySelectionError(null);
              setNewUsername('');
              setNewFullName('');
              setNewEmail('');
              setNewPhone('');
              setNewUserDesignation('');
              setIsAddUserModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs shadow-md shadow-sky-500/30 cursor-pointer transition-all"
          >
            <UserPlus className="w-4 h-4" />
            Auto-Provision User
          </button>
          <button
            onClick={() => {
              applyPresetToNewRole('standard');
              setModalCategoryFilter('all');
              setModalSearchKeyword('');
              setIsAddRoleModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/20 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            Define Custom Role
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 gap-4 sm:gap-6 overflow-x-auto custom-scrollbar">
        {[
          { key: 'matrix', label: `Visual Permission Matrix (Interactive)` },
          { key: 'roles', label: `Role Definitions & Overview (${customRoles.length})` },
          { key: 'users', label: `Staff & User Accounts (${appUsers.length})` },
          { key: 'onboarding', label: `Identity & Onboarding Hub` },
          { key: 'policy', label: `Identity & Username Policy` },
          { key: 'history', label: `Permission Audit History (${historyLogs.length})` }
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={`pb-3 text-xs font-bold transition-colors cursor-pointer border-b-2 -mb-[2px] whitespace-nowrap flex items-center gap-2 ${
              activeTab === tab.key
                ? 'border-sky-600 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {tab.key === 'matrix' && <Sliders className="w-4 h-4 text-sky-500" />}
            {tab.key === 'roles' && <ShieldCheck className="w-4 h-4 text-emerald-500" />}
            {tab.key === 'users' && <UserCheck className="w-4 h-4 text-indigo-500" />}
            {tab.key === 'onboarding' && <ShieldAlert className="w-4 h-4 text-teal-500" />}
            {tab.key === 'policy' && <Settings className="w-4 h-4 text-amber-500" />}
            {tab.key === 'history' && <History className="w-4 h-4 text-purple-500" />}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: VISUAL PERMISSION MATRIX (INTERACTIVE) */}
      {activeTab === 'matrix' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Live Notification Banner */}
          {matrixNotice && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between shadow-xs animate-in slide-in-from-top-1 duration-150">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{matrixNotice} — Permissions synchronized and active.</span>
              </div>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">Live Auto-Saved</span>
            </div>
          )}

          {/* Header Controls & Mode Switcher */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sliders className="w-5 h-5 text-sky-600" />
                    Visual Permission Matrix
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-bold text-[10px] uppercase tracking-wider">
                    Interactive Grid
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Directly toggle checkboxes to grant or restrict specific module actions (View, Add, Edit, Delete, Print, Export) for roles like <strong>Cashier</strong> or <strong>Teacher</strong>.
                </p>
              </div>

              {/* View Mode Toggle: Single Role vs Compare All vs Quick Heatmap */}
              <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800 shrink-0 overflow-x-auto">
                <button
                  onClick={() => setMatrixViewMode('single')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    matrixViewMode === 'single'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Single Role Matrix
                </button>
                <button
                  onClick={() => setMatrixViewMode('compare')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    matrixViewMode === 'compare'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Compare All Roles
                </button>
                <button
                  onClick={() => setMatrixViewMode('heatmap')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                    matrixViewMode === 'heatmap'
                      ? 'bg-gradient-to-r from-rose-600 via-amber-600 to-rose-600 text-white shadow-md shadow-rose-600/20 font-extrabold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0 animate-pulse" />
                  <span>Quick Heatmap (Risk Alert)</span>
                </button>
              </div>
            </div>

            {/* SINGLE ROLE MATRIX MODE */}
            {matrixViewMode === 'single' && (
              <>
                {/* Role Selector Pills */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Select Role to Configure Permissions:
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Changes apply in real-time to active sessions
                    </span>
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto custom-scrollbar pb-1">
                    {customRoles.map(role => {
                      const isSelected = role.id === selectedMatrixRoleId || role.name === selectedMatrixRoleId;
                      const isSuperAdmin = role.id === 'role-super-admin' || role.name === 'Super Admin';
                      const assignedUsers = appUsers.filter(u => u.role === role.name).length;

                      return (
                        <button
                          key={role.id}
                          onClick={() => setSelectedMatrixRoleId(role.id)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all flex items-center gap-2 shrink-0 border ${
                            isSelected
                              ? 'bg-sky-600 text-white border-sky-600 shadow-md shadow-sky-600/20 ring-2 ring-sky-500/30'
                              : 'bg-slate-50 dark:bg-slate-950/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                          }`}
                        >
                          <ShieldCheck className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-sky-500'}`} />
                          <span>{role.name}</span>
                          <span
                            className={`text-[9.5px] font-mono px-1.5 py-0.2 rounded-full ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {assignedUsers} user{assignedUsers !== 1 ? 's' : ''}
                          </span>
                        </button>
                      );
                    })}

                    <button
                      onClick={() => {
                        applyPresetToNewRole('standard');
                        setModalCategoryFilter('all');
                        setModalSearchKeyword('');
                        setIsAddRoleModalOpen(true);
                      }}
                      className="px-3 py-2 rounded-xl text-xs font-bold border border-dashed border-sky-400 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 cursor-pointer flex items-center gap-1.5 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add New Custom Role
                    </button>
                  </div>
                </div>

                {/* Selected Role Card Details & Presets */}
                {(() => {
                  const activeRole = customRoles.find(r => r.id === selectedMatrixRoleId || r.name === selectedMatrixRoleId) || customRoles[0];
                  if (!activeRole) return null;

                  const isSuperAdmin = activeRole.id === 'role-super-admin' || activeRole.name === 'Super Admin';
                  const assignedCount = appUsers.filter(u => u.role === activeRole.name).length;

                  return (
                    <div className="bg-slate-50 dark:bg-slate-950 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                              Active Matrix Role: {activeRole.name}
                            </h4>
                            {isSuperAdmin ? (
                              <span className="px-2 py-0.2 rounded bg-amber-500/20 text-amber-500 border border-amber-500/30 text-[9.5px] font-black uppercase">
                                Unrestricted Root Master
                              </span>
                            ) : (
                              <span className="px-2 py-0.2 rounded bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 text-[9.5px] font-bold uppercase">
                                Customizable Access Role
                              </span>
                            )}
                          </div>
                          <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                            {activeRole.description} ({assignedCount} active staff account{assignedCount !== 1 ? 's' : ''} assigned)
                          </p>
                        </div>

                        {/* Presets Toolbar */}
                        {!isSuperAdmin && (
                          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mr-1">
                              Apply Presets:
                            </span>
                            <button
                              type="button"
                              onClick={() => applyPresetToMatrixRole(activeRole.id, 'cashier')}
                              className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-300 font-bold text-[10.5px] cursor-pointer transition-colors border border-amber-300 dark:border-amber-800"
                              title="Grant Fee Collection & Accounts Access"
                            >
                              Cashier Preset
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPresetToMatrixRole(activeRole.id, 'teacher')}
                              className="px-2.5 py-1 rounded-lg bg-indigo-100 hover:bg-indigo-200 dark:bg-indigo-950 dark:hover:bg-indigo-900 text-indigo-800 dark:text-indigo-300 font-bold text-[10.5px] cursor-pointer transition-colors border border-indigo-300 dark:border-indigo-800"
                              title="Grant Attendance, Exams & Class Roster Access"
                            >
                              Teacher Preset
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPresetToMatrixRole(activeRole.id, 'warden')}
                              className="px-2.5 py-1 rounded-lg bg-teal-100 hover:bg-teal-200 dark:bg-teal-950 dark:hover:bg-teal-900 text-teal-800 dark:text-teal-300 font-bold text-[10.5px] cursor-pointer transition-colors border border-teal-300 dark:border-teal-800"
                              title="Grant Hostel & Transport Logistics Access"
                            >
                              Hostel / Transport
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPresetToMatrixRole(activeRole.id, 'readonly')}
                              className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-[10.5px] cursor-pointer transition-colors border border-slate-300 dark:border-slate-700"
                              title="Read-Only Access across all views"
                            >
                              Read-Only
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPresetToMatrixRole(activeRole.id, 'all')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-300 font-bold text-[10.5px] cursor-pointer transition-colors border border-emerald-300 dark:border-emerald-800"
                              title="Full Master Access"
                            >
                              Full Access
                            </button>
                            <button
                              type="button"
                              onClick={() => applyPresetToMatrixRole(activeRole.id, 'clear')}
                              className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-950 dark:hover:bg-rose-900 text-rose-800 dark:text-rose-300 font-bold text-[10.5px] cursor-pointer transition-colors border border-rose-300 dark:border-rose-800"
                              title="Revoke all capabilities"
                            >
                              Clear All
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Filter Bar for Single Role Matrix */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                  <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar w-full sm:w-auto pb-1 sm:pb-0">
                    {[
                      { id: 'all', label: 'All Modules' },
                      { id: 'academics', label: 'Academics & Scholars' },
                      { id: 'finance', label: 'Finance & Accounts' },
                      { id: 'campus', label: 'Campus Operations' },
                      { id: 'admin', label: 'Administration' }
                    ].map(cat => (
                      <button
                        key={cat.id}
                        onClick={() => setMatrixCategoryFilter(cat.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all whitespace-nowrap ${
                          matrixCategoryFilter === cat.id
                            ? 'bg-sky-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-64 shrink-0">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-2 text-slate-400" />
                    <input
                      type="text"
                      value={matrixSearchKeyword}
                      onChange={e => setMatrixSearchKeyword(e.target.value)}
                      placeholder="Search module e.g. Fees, Attendance..."
                      className="w-full pl-8 pr-3 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                {/* Interactive Matrix Table for Selected Role */}
                {(() => {
                  const activeRole = customRoles.find(r => r.id === selectedMatrixRoleId || r.name === selectedMatrixRoleId) || customRoles[0];
                  if (!activeRole) return null;

                  const isSuperAdmin = activeRole.id === 'role-super-admin' || activeRole.name === 'Super Admin';

                  const filteredModules = ALL_MODULES.filter(m => {
                    const matchCategory = matrixCategoryFilter === 'all' || m.category === matrixCategoryFilter;
                    const q = (matrixSearchKeyword || '').toLowerCase();
                    const matchSearch =
                      q === '' ||
                      (m.label || '').toLowerCase().includes(q) ||
                      (m.descriptions ? Object.values(m.descriptions).some(d => typeof d === 'string' && d.toLowerCase().includes(q)) : false);
                    return matchCategory && matchSearch;
                  });

                  return (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs bg-white dark:bg-slate-900">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 dark:bg-slate-950/80 text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="px-4 py-3 min-w-[220px]">ERP Module & Capabilities</th>
                              {PERMISSION_ACTIONS.map(act => {
                                const allChecked = filteredModules.every(m => {
                                  const p = activeRole.permissions?.find(perm => perm.module === m.key);
                                  return Boolean(p?.[act.key]);
                                });

                                return (
                                  <th key={act.key} className="px-2 py-3 text-center min-w-[70px]">
                                    <div className="flex flex-col items-center gap-1">
                                      <span className={act.color}>{act.label}</span>
                                      {!isSuperAdmin && (
                                        <button
                                          type="button"
                                          onClick={() => toggleColumnMatrix(activeRole.id, act.key)}
                                          title={`Toggle all ${act.label} permissions for ${activeRole.name}`}
                                          className="text-[9px] text-slate-500 hover:text-sky-600 font-mono font-normal underline cursor-pointer"
                                        >
                                          {allChecked ? 'Uncheck' : 'All'}
                                        </button>
                                      )}
                                    </div>
                                  </th>
                                );
                              })}
                              <th className="px-4 py-3 text-right min-w-[120px]">Row Quick Toggles</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {filteredModules.map(m => {
                              const perm = activeRole.permissions?.find(p => p.module === m.key) || {
                                module: m.key,
                                label: m.label,
                                view: isSuperAdmin,
                                create: isSuperAdmin,
                                edit: isSuperAdmin,
                                delete: isSuperAdmin,
                                export: isSuperAdmin,
                                print: isSuperAdmin,
                                import: isSuperAdmin,
                                approve: isSuperAdmin,
                                manage: isSuperAdmin,
                                configure: isSuperAdmin
                              };

                              return (
                                <tr key={m.key} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                                  <td className="px-4 py-3">
                                    <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                                      <span>{m.label}</span>
                                      <span className="text-[9px] font-normal px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                                        {m.categoryLabel}
                                      </span>
                                    </div>
                                    <div className="text-[10.5px] text-slate-400 mt-0.5 font-normal">
                                      {m.descriptions.view || `Access to ${m.label}`}
                                    </div>
                                  </td>

                                  {PERMISSION_ACTIONS.map(act => {
                                    const isChecked = Boolean((perm as any)[act.key]);

                                    return (
                                      <td key={act.key} className="px-2 py-3 text-center">
                                        {isSuperAdmin ? (
                                          <div className="inline-flex items-center justify-center p-1 rounded text-emerald-500" title="Super Admin has master access">
                                            <CheckCircle2 className="w-4 h-4" />
                                          </div>
                                        ) : (
                                          <label
                                            className="inline-flex flex-col items-center justify-center p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
                                            title={m.descriptions[act.key] || `${act.label} ${m.label}`}
                                          >
                                            <input
                                              type="checkbox"
                                              checked={isChecked}
                                              onChange={() => toggleMatrixPermission(activeRole.id, m.key, act.key)}
                                              className="w-4 h-4 rounded border-slate-400 text-sky-600 focus:ring-0 cursor-pointer"
                                            />
                                          </label>
                                        )}
                                      </td>
                                    );
                                  })}

                                  <td className="px-4 py-3 text-right">
                                    {!isSuperAdmin ? (
                                      <div className="flex items-center justify-end gap-1">
                                        <button
                                          type="button"
                                          onClick={() => setRowPermissionsMatrix(activeRole.id, m.key, 'all')}
                                          className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold cursor-pointer transition-colors border border-emerald-200 dark:border-emerald-800"
                                          title="Grant all capabilities for this module"
                                        >
                                          Full
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setRowPermissionsMatrix(activeRole.id, m.key, 'readonly')}
                                          className="px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 text-sky-700 dark:text-sky-300 text-[10px] font-bold cursor-pointer transition-colors border border-sky-200 dark:border-sky-800"
                                          title="Grant View and Print only"
                                        >
                                          Read
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setRowPermissionsMatrix(activeRole.id, m.key, 'none')}
                                          className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-[10px] font-bold cursor-pointer transition-colors border border-rose-200 dark:border-rose-800"
                                          title="Clear all access"
                                        >
                                          None
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                        Root Access
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })()}
              </>
            )}

            {/* COMPARE ALL ROLES SIDE-BY-SIDE MODE */}
            {matrixViewMode === 'compare' && (
              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    ERP Module Permission Matrix Across All Roles:
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Click any role header to edit permissions directly
                  </span>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs bg-white dark:bg-slate-900">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-3 min-w-[200px]">System Module</th>
                          {customRoles.map(role => (
                            <th key={role.id} className="px-3 py-3 text-center min-w-[130px]">
                              <button
                                onClick={() => {
                                  setSelectedMatrixRoleId(role.id);
                                  setMatrixViewMode('single');
                                }}
                                className="font-bold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer block mx-auto text-[11px]"
                                title={`Edit ${role.name} matrix`}
                              >
                                {role.name}
                              </button>
                              <span className="text-[9px] font-normal text-slate-400 block font-mono">
                                {appUsers.filter(u => u.role === role.name).length} user(s)
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {ALL_MODULES.map(m => (
                          <tr key={m.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                            <td className="px-4 py-3 font-bold text-slate-900 dark:text-slate-100">
                              <div>{m.label}</div>
                              <span className="text-[9.5px] font-normal text-slate-400 block">{m.categoryLabel}</span>
                            </td>

                            {customRoles.map(role => {
                              const isSuperAdmin = role.id === 'role-super-admin' || role.name === 'Super Admin';
                              const perm = role.permissions?.find(p => p.module === m.key);

                              if (isSuperAdmin) {
                                return (
                                  <td key={role.id} className="px-3 py-3 text-center">
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">
                                      Full Authority
                                    </span>
                                  </td>
                                );
                              }

                              if (!perm || (!perm.view && !perm.create && !perm.edit && !perm.delete && !perm.print && !perm.export)) {
                                return (
                                  <td key={role.id} className="px-3 py-3 text-center">
                                    <span className="px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-medium text-[10px]">
                                      Blocked
                                    </span>
                                  </td>
                                );
                              }

                              const isFull = perm.view && perm.create && perm.edit && perm.delete;
                              const isReadOnly = perm.view && !perm.create && !perm.edit && !perm.delete;

                              return (
                                <td key={role.id} className="px-3 py-3 text-center">
                                  {isFull ? (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold text-[10px]">
                                      Full Access
                                    </span>
                                  ) : isReadOnly ? (
                                    <span className="px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 font-bold text-[10px]">
                                      Read Only
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold text-[10px] space-x-1">
                                      {perm.view && <span>View</span>}
                                      {perm.create && <span>• Add</span>}
                                      {perm.edit && <span>• Edit</span>}
                                      {perm.print && <span>• Print</span>}
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* QUICK OVER-PRIVILEGE HEATMAP VIEW */}
            {matrixViewMode === 'heatmap' && (
              <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800 animate-in fade-in duration-150">
                {/* Heatmap Legend & Summary Header */}
                <div className="bg-gradient-to-r from-rose-950/80 via-slate-900 to-amber-950/80 p-4 rounded-2xl border border-rose-500/30 text-white space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                        <Flame className="w-6 h-6 animate-pulse" />
                      </div>
                      <div>
                        <h4 className="text-sm font-extrabold font-['Outfit'] text-white flex items-center gap-2">
                          Quick Access & Over-Privilege Heatmap
                        </h4>
                        <p className="text-xs text-rose-200/80">
                          Identifies excessive permissions, unauthorized domain overlaps, and non-compliant roles at a glance using visual color-coded risk intensity.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      {(() => {
                        const overPrivilegedRoles = customRoles.filter(r => getRoleRiskMetrics(r).isOverPrivileged);
                        return (
                          <div className="flex items-center gap-2">
                            <span className="px-3 py-1 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 font-bold text-xs flex items-center gap-1.5">
                              <AlertTriangle className="w-4 h-4 text-rose-400" />
                              {overPrivilegedRoles.length} Over-Privileged Role(s) Flagged
                            </span>
                            {overPrivilegedRoles.length > 0 && (
                              <button
                                onClick={() => {
                                  overPrivilegedRoles.forEach(r => {
                                    const m = getRoleRiskMetrics(r);
                                    if (m.remediation) {
                                      applyPresetToMatrixRole(r.id, m.remediation);
                                    }
                                  });
                                  triggerMatrixNotice('Remediated all flagged over-privileged roles to least-privilege compliance.');
                                }}
                                className="px-3 py-1 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-400 hover:to-amber-400 text-slate-950 font-black text-xs shadow-md shadow-rose-500/20 cursor-pointer transition-all flex items-center gap-1"
                              >
                                <Zap className="w-3.5 h-3.5" />
                                Auto-Remediate All
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Heatmap Cell Color Legend */}
                  <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-4 text-[11px] font-medium text-slate-300">
                    <span className="font-bold text-white uppercase text-[10px] tracking-wider">Access Intensity Legend:</span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded bg-rose-600 border border-rose-400 shrink-0" />
                      <strong className="text-rose-300">Full Control / Excessive Access</strong> (View + Add + Edit + Delete)
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded bg-amber-500 border border-amber-300 shrink-0" />
                      <strong className="text-amber-300">Write / Modify Rights</strong> (View + Add/Edit)
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded bg-emerald-600 border border-emerald-400 shrink-0" />
                      <strong className="text-emerald-300">Strict Read-Only</strong> (View Only)
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded bg-slate-800 border border-slate-700 shrink-0" />
                      <span className="text-slate-400">Blocked Access</span> (No Rights)
                    </span>
                  </div>
                </div>

                {/* Per-Role Risk & Over-Privilege Analysis Cards */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {customRoles.map(role => {
                    const metrics = getRoleRiskMetrics(role);
                    const isSuperAdmin = role.id === 'role-super-admin' || role.name === 'Super Admin';
                    const assignedCount = appUsers.filter(u => u.role === role.name).length;

                    return (
                      <div
                        key={role.id}
                        className={`p-3.5 rounded-2xl border transition-all ${
                          metrics.isOverPrivileged
                            ? 'bg-rose-500/5 dark:bg-rose-950/20 border-rose-500/40 shadow-xs'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div>
                            <div className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{role.name}</span>
                              <span className="text-[10px] font-mono font-normal text-slate-400">
                                ({assignedCount} user{assignedCount !== 1 ? 's' : ''})
                              </span>
                            </div>
                            <span className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full border mt-1 ${metrics.color}`}>
                              {metrics.label}
                            </span>
                          </div>

                          <div className="text-right">
                            <div className="text-base font-black font-mono text-slate-800 dark:text-slate-100">
                              {metrics.score}%
                            </div>
                            <span className="text-[9px] font-semibold text-slate-400 uppercase tracking-wider block">
                              Access Score
                            </span>
                          </div>
                        </div>

                        {/* Progress Bar for Privilege Intensity */}
                        <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden mb-2.5">
                          <div
                            className={`h-full transition-all duration-300 ${
                              isSuperAdmin
                                ? 'bg-sky-500'
                                : metrics.isOverPrivileged
                                ? 'bg-gradient-to-r from-rose-500 to-amber-500'
                                : metrics.score > 20
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(8, metrics.score))}%` }}
                          />
                        </div>

                        {/* Over-privilege Risk Warnings */}
                        {metrics.warnings.length > 0 && (
                          <div className="mb-2.5 p-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-[10.5px] text-rose-700 dark:text-rose-300 space-y-1">
                            {metrics.warnings.map((w, idx) => (
                              <div key={idx} className="flex items-start gap-1 font-medium leading-tight">
                                <AlertTriangle className="w-3 h-3 text-rose-500 shrink-0 mt-0.5" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Quick Remediation Button */}
                        {!isSuperAdmin && metrics.isOverPrivileged && metrics.remediation && (
                          <button
                            type="button"
                            onClick={() => applyPresetToMatrixRole(role.id, metrics.remediation!)}
                            className="w-full py-1.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shadow-xs cursor-pointer transition-all flex items-center justify-center gap-1.5"
                          >
                            <Zap className="w-3.5 h-3.5 text-amber-300" />
                            <span>Enforce Least Privilege Guardrails</span>
                          </button>
                        )}
                        {!isSuperAdmin && !metrics.isOverPrivileged && (
                          <div className="text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Compliant with Least Privilege Standard</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Heatmap Visual Matrix Grid Table */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs bg-white dark:bg-slate-900">
                  <div className="p-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <Flame className="w-4 h-4 text-rose-500" />
                      ERP Module Heatmap Matrix Across Roles
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Hover over any heat cell to inspect granular capability permissions
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-100 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-4 py-3 min-w-[200px]">System Module</th>
                          {customRoles.map(role => {
                            const metrics = getRoleRiskMetrics(role);
                            return (
                              <th key={role.id} className="px-3 py-3 text-center min-w-[125px] border-l border-slate-200 dark:border-slate-800">
                                <button
                                  onClick={() => {
                                    setSelectedMatrixRoleId(role.id);
                                    setMatrixViewMode('single');
                                  }}
                                  className="font-bold text-slate-900 dark:text-slate-100 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer block mx-auto text-xs"
                                >
                                  {role.name}
                                </button>
                                <span className={`inline-block mt-1 px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${metrics.badgeBg}`}>
                                  {metrics.level}
                                </span>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-medium">
                        {ALL_MODULES.map(m => (
                          <tr key={m.key} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                            <td className="px-4 py-3 font-bold text-slate-900 dark:text-slate-100 bg-slate-50/50 dark:bg-slate-950/40">
                              <div>{m.label}</div>
                              <span className="text-[9.5px] font-normal text-slate-400 block">{m.categoryLabel}</span>
                            </td>

                            {customRoles.map(role => {
                              const isSuperAdmin = role.id === 'role-super-admin' || role.name === 'Super Admin';
                              const perm = role.permissions?.find(p => p.module === m.key);

                              if (isSuperAdmin) {
                                return (
                                  <td key={role.id} className="px-3 py-3 text-center border-l border-slate-200 dark:border-slate-800 bg-sky-500/10 dark:bg-sky-950/20">
                                    <span className="text-[10px] font-extrabold text-sky-600 dark:text-sky-400">
                                      ROOT ACCESS
                                    </span>
                                  </td>
                                );
                              }

                              if (!perm || (!perm.view && !perm.create && !perm.edit && !perm.delete && !perm.print && !perm.export)) {
                                return (
                                  <td key={role.id} className="px-3 py-3 text-center border-l border-slate-200 dark:border-slate-800 bg-slate-100/50 dark:bg-slate-950/80">
                                    <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                                      Restricted
                                    </span>
                                  </td>
                                );
                              }

                              const isFullControl = perm.view && (perm.create || perm.edit) && (perm.delete || perm.manage || perm.configure);
                              const isWriteAccess = perm.view && (perm.create || perm.edit || perm.print || perm.export);
                              const isReadOnly = perm.view && !perm.create && !perm.edit && !perm.delete && !perm.manage;

                              let cellBg = 'bg-slate-100 dark:bg-slate-900';
                              let badgeColor = 'text-slate-600 dark:text-slate-300';
                              let cellLabel = 'Custom';

                              if (isFullControl) {
                                cellBg = 'bg-rose-500/20 dark:bg-rose-950/60 border-2 border-rose-500/40';
                                badgeColor = 'text-rose-700 dark:text-rose-300 font-extrabold';
                                cellLabel = '🔴 Full Control';
                              } else if (isWriteAccess) {
                                cellBg = 'bg-amber-500/20 dark:bg-amber-950/50';
                                badgeColor = 'text-amber-800 dark:text-amber-200 font-bold';
                                cellLabel = '🟡 Modify Access';
                              } else if (isReadOnly) {
                                cellBg = 'bg-emerald-500/15 dark:bg-emerald-950/40';
                                badgeColor = 'text-emerald-800 dark:text-emerald-300 font-semibold';
                                cellLabel = '🟢 Read Only';
                              }

                              return (
                                <td
                                  key={role.id}
                                  className={`px-3 py-3 text-center border-l border-slate-200 dark:border-slate-800 transition-colors ${cellBg}`}
                                  title={`${role.name} on ${m.label}: View=${perm.view}, Add=${perm.create}, Edit=${perm.edit}, Delete=${perm.delete}`}
                                >
                                  <span className={`text-[10px] inline-block ${badgeColor}`}>
                                    {cellLabel}
                                  </span>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 1: Roles & Permissions Matrix */}
      {activeTab === 'roles' && (
        <div className="space-y-4">
          <div className="bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/50 p-4 rounded-xl flex items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Info className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold text-sky-900 dark:text-sky-200">
                  Granular Permission Management Policy
                </h4>
                <p className="text-[11px] text-sky-700 dark:text-sky-300/80 mt-0.5 leading-relaxed">
                  Only <strong>Super Admin</strong> is pre-provisioned by default. Click <strong>Define Custom Role</strong> or <strong>Edit</strong> on any role to configure specific granular capabilities such as <em>View Attendance</em>, <em>Edit Fees</em>, <em>Print Report Cards</em>, and <em>Export Accounting Ledgers</em>.
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                applyPresetToNewRole('standard');
                setModalCategoryFilter('all');
                setModalSearchKeyword('');
                setIsAddRoleModalOpen(true);
              }}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-xs flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Role
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {customRoles.map(role => {
              const assignedUsersCount = appUsers.filter(u => u.role === role.name).length;
              const isSuperAdmin = role.id === 'role-super-admin' || role.name === 'Super Admin';

              // Summarize enabled actions across all 10 granular actions
              const totalPerms = role.permissions.reduce(
                (acc, p) =>
                  acc +
                  (p.view ? 1 : 0) +
                  (p.create ? 1 : 0) +
                  (p.edit ? 1 : 0) +
                  (p.delete ? 1 : 0) +
                  (p.export ? 1 : 0) +
                  (p.print ? 1 : 0) +
                  (p.import ? 1 : 0) +
                  (p.approve ? 1 : 0) +
                  (p.manage ? 1 : 0) +
                  (p.configure ? 1 : 0),
                0
              );
              const maxPossiblePerms = ALL_MODULES.length * 10;

              // Notable granular capabilities
              const attendancePerm = role.permissions.find(p => p.module === 'attendance');
              const feesPerm = role.permissions.find(p => p.module === 'fees');
              const studentsPerm = role.permissions.find(p => p.module === 'students');
              const accountsPerm = role.permissions.find(p => p.module === 'accounts');

              return (
                <div
                  key={role.id}
                  className={`bg-white dark:bg-slate-900 border rounded-2xl p-5 shadow-xs space-y-4 flex flex-col justify-between transition-all ${
                    isSuperAdmin
                      ? 'border-sky-500/40 ring-1 ring-sky-500/20 shadow-sky-500/5'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <ShieldCheck
                            className={`w-4 h-4 ${
                              isSuperAdmin ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500'
                            }`}
                          />
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {role.name}
                          </h3>
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono mt-0.5 block">
                          {assignedUsersCount} active staff user{assignedUsersCount !== 1 ? 's' : ''}
                        </span>
                      </div>

                      {isSuperAdmin ? (
                        <span className="text-[9.5px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 uppercase">
                          Root Master
                        </span>
                      ) : (
                        <span
                          className={`text-[9.5px] font-bold px-2 py-0.5 rounded-full uppercase ${
                            role.isActive !== false
                              ? 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                              : 'bg-rose-100 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          {role.isActive !== false ? 'Active' : 'Deactivated'}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed min-h-[32px]">
                      {role.description}
                    </p>

                    {/* Operational Limits Badges */}
                    {role.limits && role.limits.length > 0 && (
                      <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl space-y-1.5 text-[10.5px]">
                        <span className="font-bold text-amber-500 dark:text-amber-400 block uppercase tracking-wider text-[10px]">
                          Operational Limits & Guardrails:
                        </span>
                        <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                          {role.limits.map((limit, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <span className="text-amber-500 shrink-0 mt-0.5">•</span>
                              <span className="leading-snug">{limit}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Key Granular Toggles Status Badges */}
                    <div className="p-2.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl space-y-2 border border-slate-100 dark:border-slate-800/80 text-[10.5px]">
                      <div className="flex items-center justify-between font-semibold text-slate-700 dark:text-slate-300 text-[10px] uppercase tracking-wider">
                        <span>Granular Permissions:</span>
                        <span className="font-mono text-sky-600 dark:text-sky-400 font-bold">
                          {totalPerms} / {maxPossiblePerms}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {attendancePerm?.view && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 text-[9.5px] font-medium flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" /> View Attendance
                          </span>
                        )}
                        {attendancePerm?.edit && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[9.5px] font-medium flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" /> Edit Attendance
                          </span>
                        )}
                        {feesPerm?.view && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[9.5px] font-medium flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" /> View Fees
                          </span>
                        )}
                        {feesPerm?.edit && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300 text-[9.5px] font-medium flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" /> Edit Fees
                          </span>
                        )}
                        {studentsPerm?.create && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300 text-[9.5px] font-medium flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" /> Enroll Students
                          </span>
                        )}
                        {accountsPerm?.create && (
                          <span className="px-1.5 py-0.5 rounded bg-teal-100 dark:bg-teal-950 text-teal-800 dark:text-teal-300 text-[9.5px] font-medium flex items-center gap-1">
                            <Check className="w-2.5 h-2.5" /> Post Vouchers
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      onClick={() => setSelectedAuditRole(role)}
                      className="text-xs text-sky-600 dark:text-sky-400 font-bold hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Granular Matrix
                    </button>

                    <div className="flex items-center gap-1">
                      {!isSuperAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleRoleActive(role.id, role.name)}
                            className={`p-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                              role.isActive !== false
                                ? 'border-emerald-300 dark:border-emerald-800 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                : 'border-slate-300 dark:border-slate-700 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                            title={role.isActive !== false ? 'Deactivate Role' : 'Activate Role'}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              setEditingRole(role);
                              setModalCategoryFilter('all');
                              setModalSearchKeyword('');
                            }}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
                            title="Edit Granular Permissions"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                          </button>
                          <button
                            onClick={() => handleDeleteRole(role.id, role.name)}
                            className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 cursor-pointer"
                            title="Delete Custom Role"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      {isSuperAdmin && (
                        <span className="text-[10px] text-slate-400 font-semibold px-2 py-1 bg-slate-100 dark:bg-slate-800/80 rounded-md">
                          Protected Root Authority
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Staff & User Accounts */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          {/* Institutional Identity & Cross-Platform Security Status */}
          <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">Centralized Identity &amp; RBAC Directory: </span>
                <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold text-[10.5px]">
                  Authoritative Cloud Sync Active
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Policy: <strong>{identityPolicy.usernameFormat}</strong></span>
              <span>•</span>
              <button
                type="button"
                onClick={() => setActiveTab('policy')}
                className="text-sky-600 dark:text-sky-400 font-bold hover:underline cursor-pointer"
              >
                Configure Rules
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3.5 border border-slate-200 dark:border-slate-800 rounded-xl">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search accounts by username, full name, email, or role..."
                className="w-full pl-9 pr-3.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:border-sky-500"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <select
                value={roleFilter}
                onChange={e => setRoleFilter(e.target.value)}
                className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 outline-none font-medium"
              >
                <option value="All">All Roles</option>
                {customRoles.map(r => (
                  <option key={r.id} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  setBulkStep('input');
                  setBulkCsvText('');
                  setBulkPreviewData(null);
                  setBulkCommitResult(null);
                  setBulkError(null);
                  setIsBulkModalOpen(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5 shrink-0 shadow-xs"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Bulk CSV</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNewUserRole('Staff');
              setSelectedNewStaffDirectoryId('');
              setNewStaffDirectorySearch('');
              setNewStaffDirectoryType('All');
              setNewStaffDirectoryDepartmentFilter('All');
              setNewStaffDirectoryDesignationFilter('All');
              setNewDirectorySelectionError(null);
              setNewUsername('');
              setNewFullName('');
              setNewEmail('');
              setNewPhone('');
              setNewUserDesignation('');
                  setIsAddUserModalOpen(true);
                }}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5 shrink-0 shadow-xs"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add User</span>
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Username & Full Name</th>
                    <th className="px-4 py-3">Assigned Role</th>
                    <th className="px-4 py-3">Designation & Role Limits</th>
                    <th className="px-4 py-3">Email & Contact</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredUsers.map(user => (
                    <tr key={user.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-bold flex items-center justify-center text-xs">
                            {user.fullName.charAt(0)}
                          </div>
                          <div>
                            <div>{user.fullName}</div>
                            <div className="text-[10.5px] text-slate-400 font-mono font-normal">
                              @{user.username}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                            user.role === 'Super Admin'
                              ? 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                              : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {user.role}
                        </span>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        {user.designation && (
                          <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                            {user.designation}
                          </div>
                        )}
                        {user.limits && user.limits.length > 0 ? (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 space-y-0.5 mt-0.5">
                            {user.limits.slice(0, 2).map((l, i) => (
                              <div key={i} className="flex items-center gap-1">
                                <span className="w-1 h-1 rounded-full bg-amber-500 shrink-0" />
                                <span className="line-clamp-1">{l}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-400 italic">Standard role limits</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[11px]">
                        <div>{user.email}</div>
                        <div className="text-slate-400 font-mono text-[10px]">{user.phone}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          {user.status === 'Active' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              Active
                            </span>
                          )}
                          {user.status === 'Pending Activation' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              Pending Activation
                            </span>
                          )}
                          {user.status === 'Suspended' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                              Suspended
                            </span>
                          )}
                          {(user.status === 'Deactivated' || user.status === 'Inactive' || !user.status) && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                              Deactivated
                            </span>
                          )}
                          {user.isLocked && (
                            <span className="px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 text-[9px] font-bold uppercase tracking-wider flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5" /> Locked
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400 text-[11px]">
                        {user.createdDate}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleLockUser(user.id)}
                            className={`p-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                              user.isLocked
                                ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-600'
                                : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                            title={user.isLocked ? 'Unlock Account' : 'Lock Account'}
                          >
                            {user.isLocked ? <Lock className="w-3.5 h-3.5 text-amber-500" /> : <Unlock className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => openSendCredentialsModal(user)}
                            className="p-1.5 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-700 dark:text-sky-300 text-xs font-semibold cursor-pointer"
                            title="Email Username & Temporary Password"
                          >
                            <Mail className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetPassword(user.id, user.username)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                            title="Trigger Password Reset (Single-use Expiring Token)"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-indigo-500" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokeAccess(user.id, user.username)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-600 text-xs font-semibold cursor-pointer"
                            title="Revoke Access (Deactivate & Lock)"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingUser(user)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold cursor-pointer"
                            title="Edit User Role & Status"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-sky-600" />
                          </button>
                          {user.username !== 'admin' && (
                            <button
                              onClick={() => handleDeleteUser(user.id)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-rose-50 text-rose-600 text-xs font-semibold cursor-pointer"
                              title="Delete User"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PERMISSION CHANGE HISTORY & AUDIT LOGS */}
      {activeTab === 'history' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Audit History Header Summary */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 rounded-2xl shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <History className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                    Permission Change Audit History
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-bold text-[10px] uppercase tracking-wider">
                    Timestamped Logs
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Comprehensive, immutable timeline of permission matrix updates, preset applications, and role modifications made by administrators.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => printElementOrWindow()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-sky-600" />
                  Print Audit Log
                </button>
              </div>
            </div>

            {/* Filter Toolbar */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
              {/* Search */}
              <div className="relative flex-1 w-full">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={historySearchTerm}
                  onChange={e => setHistorySearchTerm(e.target.value)}
                  placeholder="Filter logs by role, admin username, or permission summary..."
                  className="w-full pl-9 pr-3.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl outline-none focus:border-purple-500"
                />
              </div>

              {/* Role & Time Quick Filters */}
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <select
                  value={historyRoleFilter}
                  onChange={e => setHistoryRoleFilter(e.target.value)}
                  className="text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 outline-none font-medium text-slate-800 dark:text-slate-200"
                >
                  <option value="All">All Roles</option>
                  {customRoles.map(r => (
                    <option key={r.id} value={r.name}>
                      {r.name}
                    </option>
                  ))}
                </select>

                <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
                  <button
                    onClick={() => setHistoryTimeFilter('all')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      historyTimeFilter === 'all'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                    }`}
                  >
                    All
                  </button>
                  <button
                    onClick={() => setHistoryTimeFilter('today')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      historyTimeFilter === 'today'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    onClick={() => setHistoryTimeFilter('week')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                      historyTimeFilter === 'week'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                    }`}
                  >
                    7 Days
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Audit Logs Table List */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Timestamp & Relative</th>
                    <th className="px-4 py-3">Administrator</th>
                    <th className="px-4 py-3">Target Role</th>
                    <th className="px-4 py-3">Action Type</th>
                    <th className="px-4 py-3">Permission Change Details</th>
                    <th className="px-4 py-3 text-right">Verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {filteredHistoryLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        <History className="w-8 h-8 mx-auto mb-2 opacity-50 text-slate-400" />
                        <p className="font-bold">No permission change logs found matching filter criteria.</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">Try resetting search keywords or selecting "All Roles".</p>
                      </td>
                    </tr>
                  ) : (
                    filteredHistoryLogs.map(log => {
                      const logDate = new Date(log.timestamp);
                      const formattedTime = isNaN(logDate.getTime())
                        ? log.timestamp
                        : logDate.toLocaleString('en-US', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit'
                          });

                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-mono font-bold text-slate-900 dark:text-slate-100 text-[11px] flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                              {formattedTime}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5">ID: {log.id}</div>
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                              {log.userName}
                            </div>
                            <span className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold uppercase">
                              {log.userRole || 'Super Admin'}
                            </span>
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="px-2.5 py-1 rounded-lg bg-sky-100 dark:bg-sky-950/80 border border-sky-300 dark:border-sky-800 text-sky-800 dark:text-sky-300 font-bold text-xs inline-flex items-center gap-1">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              {log.recordName}
                            </span>
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase tracking-wider ${
                                log.action === 'CREATE'
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                                  : log.action === 'DELETE'
                                  ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800'
                                  : 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800'
                              }`}
                            >
                              {log.action === 'CREATE' ? 'ROLE_CREATED' : log.action === 'DELETE' ? 'ROLE_DELETED' : 'MATRIX_UPDATE'}
                            </span>
                          </td>

                          <td className="px-4 py-3">
                            <div className="text-xs text-slate-800 dark:text-slate-200 font-medium leading-snug">
                              {log.newValue || log.oldValue || 'Updated granular permissions matrix.'}
                            </div>
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap text-right">
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/80 px-2 py-0.5 rounded-md">
                              <CheckCircle2 className="w-3 h-3" />
                              Verified & Active
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4B: IDENTITY & ONBOARDING HUB */}
      {activeTab === 'onboarding' && <IdentityOnboardingHub />}

      {/* TAB 5: CENTRALIZED IDENTITY & USERNAME POLICY */}
      {activeTab === 'policy' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          {/* Header Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Settings className="w-5 h-5 text-amber-500" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Centralized Identity &amp; Auto-Username Generation Policy
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold text-[10px] uppercase tracking-wider">
                  School-Scoped Rule Engine
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
                Configure institutional username sequencing, category-based auto-provisioning rules, token expiry duration, and password security policies across Web, Windows Electron, and Android APK.
              </p>
            </div>

            <button
              type="button"
              onClick={handleSavePolicy}
              disabled={isPolicySaving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs shadow-md shadow-amber-500/20 cursor-pointer disabled:opacity-60 transition-all shrink-0"
            >
              {isPolicySaving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-slate-950" />
                  <span>Saving Policy...</span>
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" />
                  <span>Save &amp; Apply Policy</span>
                </>
              )}
            </button>
          </div>

          {policySaveNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-2 shadow-xs animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{policySaveNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Card 1: Role Prefix & Username Formatting */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <UserCheck className="w-4 h-4 text-sky-500" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  1. Automatic Username Formatting &amp; Prefixes
                </h4>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Student Prefix
                  </label>
                  <input
                    type="text"
                    value={identityPolicy.studentPrefix}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, studentPrefix: e.target.value.toUpperCase().trim() })}
                    className="w-full font-mono font-bold uppercase p-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl outline-none focus:border-sky-500"
                    placeholder="STU"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    e.g. {identityPolicy.studentPrefix}-2026-0001
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Teacher Prefix
                  </label>
                  <input
                    type="text"
                    value={identityPolicy.teacherPrefix}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, teacherPrefix: e.target.value.toUpperCase().trim() })}
                    className="w-full font-mono font-bold uppercase p-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl outline-none focus:border-sky-500"
                    placeholder="TCH"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    e.g. {identityPolicy.teacherPrefix}-2026-0001
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Staff Prefix
                  </label>
                  <input
                    type="text"
                    value={identityPolicy.staffPrefix}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, staffPrefix: e.target.value.toUpperCase().trim() })}
                    className="w-full font-mono font-bold uppercase p-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl outline-none focus:border-sky-500"
                    placeholder="STF"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    e.g. {identityPolicy.staffPrefix}-2026-0001
                  </span>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Parent Prefix
                  </label>
                  <input
                    type="text"
                    value={identityPolicy.parentPrefix}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, parentPrefix: e.target.value.toUpperCase().trim() })}
                    className="w-full font-mono font-bold uppercase p-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl outline-none focus:border-sky-500"
                    placeholder="PAR"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    e.g. {identityPolicy.parentPrefix}-2026-0001
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Sequence Padding Width
                  </label>
                  <select
                    value={identityPolicy.sequencePadding}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, sequencePadding: Number(e.target.value) })}
                    className="w-full p-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl outline-none font-medium"
                  >
                    <option value={3}>3 Digits (e.g. 001 - 999)</option>
                    <option value={4}>4 Digits (e.g. 0001 - 9999)</option>
                    <option value={5}>5 Digits (e.g. 00001 - 99999)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Username Template
                  </label>
                  <input
                    type="text"
                    value={identityPolicy.usernameFormat}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, usernameFormat: e.target.value })}
                    className="w-full font-mono text-xs p-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl outline-none"
                    placeholder="{PREFIX}-{YEAR}-{SEQUENCE}"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-100 dark:bg-slate-950 rounded-xl text-xs space-y-1">
                <span className="font-bold text-slate-700 dark:text-slate-300 block text-[11px] uppercase tracking-wider">
                  Live Generated Sample Previews
                </span>
                <div className="flex flex-wrap gap-2 text-xs font-mono font-bold">
                  <span className="px-2 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300">
                    {identityPolicy.studentPrefix}-2026-{'1'.padStart(identityPolicy.sequencePadding, '0')}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300">
                    {identityPolicy.teacherPrefix}-2026-{'1'.padStart(identityPolicy.sequencePadding, '0')}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300">
                    {identityPolicy.staffPrefix}-2026-{'1'.padStart(identityPolicy.sequencePadding, '0')}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                    {identityPolicy.parentPrefix}-2026-{'1'.padStart(identityPolicy.sequencePadding, '0')}
                  </span>
                </div>
              </div>
            </div>

            {/* Card 2: Auto-Provisioning by Category */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <Sliders className="w-4 h-4 text-emerald-500" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  2. Account Auto-Provisioning by Category
                </h4>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Administrators control which categories automatically receive login accounts upon creation or admission. Only authorized stakeholder categories will have credentials generated.
              </p>

              <div className="space-y-3">
                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Auto-Provision Student Accounts
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Generate login ID upon admission registration in Students module
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={identityPolicy.autoProvisionStudents}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, autoProvisionStudents: e.target.checked })}
                    className="w-4 h-4 text-sky-600 rounded cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Auto-Provision Teacher Accounts
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Generate teacher credentials upon faculty hiring in HR module
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={identityPolicy.autoProvisionTeachers}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, autoProvisionTeachers: e.target.checked })}
                    className="w-4 h-4 text-sky-600 rounded cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Auto-Provision General Staff Accounts
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Generate staff login upon creation of cashiers, librarians, wardens
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={identityPolicy.autoProvisionStaff}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, autoProvisionStaff: e.target.checked })}
                    className="w-4 h-4 text-sky-600 rounded cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Auto-Provision Linked Parent Accounts
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Generate guardian portal accounts linked to scholar records
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={identityPolicy.autoProvisionParents}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, autoProvisionParents: e.target.checked })}
                    className="w-4 h-4 text-sky-600 rounded cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Card 3: Security, Activation & Tokens */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <Lock className="w-4 h-4 text-purple-500" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  3. Secure Activation &amp; Password Requirements
                </h4>
              </div>

              <div className="space-y-4 text-xs">
                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Mandatory First-Login Account Activation
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Forces private password selection on initial login using single-use token
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={identityPolicy.requireActivation}
                    onChange={e => setIdentityPolicy({ ...identityPolicy, requireActivation: e.target.checked })}
                    className="w-4 h-4 text-sky-600 rounded cursor-pointer"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Activation Token Expiry
                    </label>
                    <select
                      value={identityPolicy.activationTokenExpiryHours}
                      onChange={e => setIdentityPolicy({ ...identityPolicy, activationTokenExpiryHours: Number(e.target.value) })}
                      className="w-full p-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl outline-none font-medium"
                    >
                      <option value={24}>24 Hours</option>
                      <option value={48}>48 Hours (Recommended)</option>
                      <option value={72}>72 Hours</option>
                      <option value={168}>7 Days</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Minimum Password Length
                    </label>
                    <input
                      type="number"
                      min={6}
                      max={32}
                      value={identityPolicy.passwordMinLength}
                      onChange={e => setIdentityPolicy({ ...identityPolicy, passwordMinLength: Number(e.target.value) })}
                      className="w-full p-2 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl outline-none font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Card 4: Architecture & Integrity Guarantees */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  4. Multi-Platform Security &amp; Tenant Isolation
                </h4>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-slate-900 dark:text-white">Strict Multi-Tenant Isolation</strong>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Every user record is strictly bound to institution ID ({store.profile?.id || 'inst-teqverse-main'}). Cross-tenant queries are blocked at the database engine level.
                    </p>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-slate-900 dark:text-white">Unified Identity Across 3 Platforms</strong>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      The same login credentials and active JWT session are recognized across Web Browser, Windows Electron EXE, and Android APK.
                    </p>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-slate-900 dark:text-white">Offline Windows Boundary &amp; Idempotent Sync</strong>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Windows workstations permit cached offline logins. Queued transactions re-validate authorization upon server reconnect; revoked or suspended users are halted immediately.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create Staff User */}
      {isAddUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-sky-600" />
                Create Staff User Account
              </h3>
              <button onClick={handleCloseCreateUserModal} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/25 p-3">
                <div className="text-[11px] font-bold text-sky-800 dark:text-sky-200">Select existing staff directory data</div>
                <p className="text-[10px] text-sky-700 dark:text-sky-300 mt-0.5">
                  Search by employee name, employee ID, department, designation, email or phone. Selecting a record fills the account form from existing data.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_150px] gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input type="search" value={newStaffDirectorySearch}
                    onChange={event => setNewStaffDirectorySearch(event.target.value)}
                    placeholder="Filter staff name, employee ID, department, designation, email or phone..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl outline-none focus:border-sky-500" />
                </div>
                <select value={newStaffDirectoryType}
                  onChange={event => setNewStaffDirectoryType(event.target.value as 'All' | 'Teacher' | 'Staff')}
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl">
                  <option value="All">All Teachers & Staff</option>
                  <option value="Teacher">Teachers only</option>
                  <option value="Staff">Non-teaching Staff</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select value={newStaffDirectoryDepartmentFilter}
                  onChange={event => {
                    setNewStaffDirectoryDepartmentFilter(event.target.value);
                    setNewStaffDirectoryDesignationFilter('All');
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl">
                  <option value="All">All Departments</option>
                  {Array.from(new Set(newStaffDirectoryChoices.map((person: any) => person.department).filter(Boolean))).sort().map((value: any) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
                <select value={newStaffDirectoryDesignationFilter}
                  onChange={event => setNewStaffDirectoryDesignationFilter(event.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl">
                  <option value="All">All Designations</option>
                  {Array.from(new Set(newStaffDirectoryChoices
                    .filter((person: any) => newStaffDirectoryDepartmentFilter === 'All' || person.department === newStaffDirectoryDepartmentFilter)
                    .map((person: any) => person.designation).filter(Boolean))).sort().map((value: any) => (
                      <option key={value} value={value}>{value}</option>
                    ))}
                </select>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500">
                <span>{filteredNewStaffDirectoryChoices.length} matching directory record(s)</span>
                <span>Choose a record to auto-fill</span>
              </div>
              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {filteredNewStaffDirectoryChoices.length === 0 ? (
                  <div className="p-4 text-center text-[11px] text-slate-500">
                    No matching staff records. Add the person to the Staff Directory first or adjust the filters.
                  </div>
                ) : filteredNewStaffDirectoryChoices.map((person: any) => {
                  const selected = selectedNewStaffDirectoryId === person.id;
                  return (
                    <button key={person.id} type="button"
                      disabled={person.isUnavailable && !person.linkedUser}
                      onClick={() => handleSelectNewStaffDirectoryRecord(person)}
                      className={`w-full px-3 py-2.5 text-left flex items-center gap-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 disabled:opacity-50 disabled:cursor-not-allowed ${selected ? 'bg-sky-50 dark:bg-sky-950/30 ring-1 ring-inset ring-sky-500' : ''}`}>
                      <span className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
                        {person.linkedEntityType === 'Teacher' ? <UserCheck className="w-4 h-4" /> : <Building className="w-4 h-4" />}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{person.name}</span>
                          <span className="text-[9px] rounded-full px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">{person.linkedEntityType}</span>
                          {person.linkedUser
                            ? <span className="text-[9px] rounded-full px-1.5 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">LOGIN EXISTS · EDIT</span>
                            : person.isUnavailable
                              ? <span className="text-[9px] rounded-full px-1.5 py-0.5 bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300">{person.status.toUpperCase()}</span>
                              : <span className="text-[9px] rounded-full px-1.5 py-0.5 bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300">AVAILABLE</span>}
                        </span>
                        <span className="block text-[10px] text-slate-500 truncate mt-0.5">
                          {[person.employeeId || 'No employee ID', person.designation, person.department].filter(Boolean).join(' · ')}
                        </span>
                        <span className="block text-[10px] text-slate-400 truncate mt-0.5">
                          {[person.email, person.phone].filter(Boolean).join(' · ') || 'No email or phone saved'}
                        </span>
                      </span>
                      {selected ? <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" /> : <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              {selectedNewStaffDirectoryRecord && !selectedNewStaffDirectoryRecord.linkedUser && (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/25 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">Selected existing directory record</div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{selectedNewStaffDirectoryRecord.name} · {selectedNewStaffDirectoryRecord.linkedEntityType}</div>
                    <div className="text-[10px] text-slate-500">Name, contact, designation and linked directory ID are filled from the record.</div>
                  </div>
                  <button type="button" onClick={() => {
                    setSelectedNewStaffDirectoryId('');
                    setNewFullName('');
                    setNewEmail('');
                    setNewPhone('');
                    setNewUserDesignation('');
                    setNewUsername('');
                    setNewDirectorySelectionError(null);
                    setNewUserRole('Staff');
                  }} className="text-[10px] font-bold text-rose-600 dark:text-rose-400 shrink-0">Clear</button>
                </div>
              )}
              {newDirectorySelectionError && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
                  {newDirectorySelectionError}
                </div>
              )}
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Username (Login ID) <span className="text-slate-400 font-normal">— leave blank to auto-generate</span>
                </label>
                <input
                  type="text"
                  value={newUsername}
                  onChange={e => setNewUsername(e.target.value)}
                  placeholder="e.g. j.sharma, accounts.lead"
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Staff Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={newFullName}
                  readOnly={Boolean(selectedNewStaffDirectoryRecord)}
                  onChange={e => setNewFullName(e.target.value)}
                  placeholder="e.g. Mrs. Jayashree Sundaram"
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Assigned Role *
                  </label>
                  <select
                    value={newUserRole}
                    disabled={Boolean(selectedNewStaffDirectoryRecord)}
                    onChange={e => setNewUserRole(e.target.value)}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                  >
                    {['School Admin', 'Principal', 'Vice Principal', 'Accountant', 'Cashier', 'HR/Staff Admin', 'Librarian', 'Transport Manager', 'Hostel Warden', 'Receptionist', 'Teacher', 'Staff'].map(stdRole => (
                      <option key={stdRole} value={stdRole}>{stdRole}</option>
                    ))}
                    {customRoles
                      .filter(r => !['super admin', 'school admin', 'principal', 'vice principal', 'accountant', 'cashier', 'hr/staff admin', 'librarian', 'transport manager', 'hostel warden', 'receptionist', 'teacher', 'staff'].includes(r.name.toLowerCase()))
                      .map(r => (
                        <option key={r.id} value={r.name}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Account Activation Mode *
                  </label>
                  <select
                    value={newUserProvisionMode}
                    onChange={e => setNewUserProvisionMode(e.target.value as 'password' | 'activation')}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                  >
                    <option value="password">Active Immediately (Set Initial Password)</option>
                    <option value="activation">Send Email Activation Link</option>
                  </select>
                </div>
              </div>

              {newUserProvisionMode === 'password' ? (
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Initial Password * <span className="text-slate-400 font-normal">(min 8 chars, user will be prompted to change on first login)</span>
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="Enter a secure temporary password (min 8 chars)"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-mono"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                  Account will be created in <strong>Pending Activation</strong> state. The user sets their own password via the secure activation link before signing in.
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Department / Designation</label>
                <input type="text" value={newUserDesignation}
                  onChange={e => setNewUserDesignation(e.target.value)}
                  placeholder="e.g. Accounts & Treasury"
                  readOnly={Boolean(selectedNewStaffDirectoryRecord)}
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Official Email
                  </label>
                  <input
                    type="email"
                    value={newEmail}
                    readOnly={Boolean(selectedNewStaffDirectoryRecord?.email)}
                    onChange={e => setNewEmail(e.target.value)}
                    placeholder="staff@teqverse.in"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={newPhone}
                    readOnly={Boolean(selectedNewStaffDirectoryRecord?.phone)}
                    onChange={e => setNewPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleCloseCreateUserModal}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingUser}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold cursor-pointer hover:bg-sky-500 disabled:opacity-60"
                >
                  {isCreatingUser ? 'Provisioning Account...' : (selectedNewStaffDirectoryRecord ? 'Create Linked Login Account' : 'Create User Account')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit User — same core fields as creation plus account management options */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Edit User Account
                </h3>
                <p className="text-[10px] text-slate-500 mt-0.5">Edit the same account details used during creation, plus status, directory linking and security actions.</p>
              </div>
              <button type="button" onClick={() => setEditingUser(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateUser} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Username (Login ID)</label>
                <input
                  type="text"
                  readOnly
                  value={editingUser.username || ''}
                  className="w-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950/70 text-slate-500 rounded-xl px-3 py-2 outline-none font-mono"
                />
                <p className="text-[10px] text-slate-500 mt-1">Login ID is kept fixed to protect existing sign-in references.</p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editingUser.fullName || ''}
                  onChange={e => setEditingUser({ ...editingUser, fullName: e.target.value })}
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Assigned Role *</label>
                  <select
                    value={editingUser.role}
                    onChange={e => setEditingUser({ ...editingUser, role: e.target.value })}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                  >
                    {!customRoles.some(role => role.name === editingUser.role) && <option value={editingUser.role}>{editingUser.role}</option>}
                    {customRoles.map(role => <option key={role.id} value={role.name}>{role.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Account Status *</label>
                  <select
                    value={editingUser.status === 'Inactive' ? 'Suspended' : editingUser.status || 'Active'}
                    onChange={e => setEditingUser({ ...editingUser, status: e.target.value as any })}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-medium"
                  >
                    <option value="Active">Active</option>
                    <option value="Suspended">Suspended / Inactive</option>
                    <option value="Deactivated">Deactivated</option>
                    <option value="Pending Activation">Pending Activation</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Official Email</label>
                  <input
                    type="email"
                    value={editingUser.email || ''}
                    onChange={e => setEditingUser({ ...editingUser, email: e.target.value })}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={(editingUser as any).phone || ''}
                    onChange={e => setEditingUser({ ...editingUser, phone: e.target.value } as AppUser)}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Department / Designation</label>
                <input
                  type="text"
                  value={(editingUser as any).designation || ''}
                  onChange={e => setEditingUser({ ...editingUser, designation: e.target.value } as AppUser)}
                  className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                />
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <div className="font-bold text-slate-800 dark:text-slate-200">Directory link & account relationship</div>
                    <p className="text-[10px] text-slate-500 mt-0.5">Attach this existing login to the correct Teacher/Staff directory record. No duplicate account is created.</p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => openSendCredentialsModal(editingUser)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 font-bold hover:bg-sky-50 dark:hover:bg-sky-950/40 cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" /> Send Credentials
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResetPassword(editingUser.id, editingUser.username)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 dark:border-indigo-900 text-indigo-600 dark:text-indigo-300 font-bold hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" /> Reset Password
                    </button>
                  </div>
                </div>
                {String(editingUser.role || '').toLowerCase() === 'parent' ? (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-600 dark:text-slate-400">Choose the children this parent/guardian is authorised to view. Only records from this school can be linked.</p>
                    <select
                      multiple
                      value={selectedParentStudentIds}
                      onChange={e => {
                        setSelectedParentStudentIds(Array.from(e.target.selectedOptions).map(option => option.value));
                        setDirectoryLinkMessage(null);
                        setDirectoryLinkError(null);
                      }}
                      className="w-full min-h-36 border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none text-sm"
                    >
                      {(store.students || []).filter((student: any) => !student.isDeleted && !student.is_deleted).map((student: any) => {
                        const id = String(student.id || student.admissionNo || student.admission_no || '');
                        const name = `${student.firstName || student.first_name || ''} ${student.lastName || student.last_name || ''}`.trim();
                        return <option key={id} value={id}>{name || 'Student'} · {student.admissionNo || student.admission_no || id} · {student.classGrade || student.class_grade || ''}-{student.section || ''}</option>;
                      })}
                    </select>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-500">{selectedParentStudentIds.length} child record(s) selected</span>
                      <button
                        type="button"
                        disabled={!selectedParentStudentIds.length || isLinkingDirectoryRecord}
                        onClick={() => void handleLinkParentToStudents()}
                        className="px-3 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {isLinkingDirectoryRecord ? 'Linking...' : 'Link Parent to Children'}
                      </button>
                    </div>
                    {directoryLinkMessage && <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">{directoryLinkMessage}</p>}
                    {directoryLinkError && <p className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold">{directoryLinkError}</p>}
                  </div>
                ) : ['teacher', 'staff'].includes(String(editingUser.role || '').toLowerCase()) ? (
                  <>
                    <select
                      value={selectedLinkStaffId}
                      onChange={e => {
                        setSelectedLinkStaffId(e.target.value);
                        setDirectoryLinkMessage(null);
                        setDirectoryLinkError(null);
                      }}
                      className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                    >
                      <option value="">Select Teacher / Staff directory record</option>
                      {staffDirectoryLinkOptions.filter((person: any) => person.linkedEntityType.toLowerCase() === String(editingUser.role).toLowerCase()).map((person: any) => (
                        <option key={person.id} value={person.id}>
                          {person.name}{person.employeeId ? ` · ${person.employeeId}` : ''}{person.designation ? ` · ${person.designation}` : ''}{person.department ? ` · ${person.department}` : ''}
                        </option>
                      ))}
                    </select>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-500">
                        {(editingUser as any).linkedEntityId || (editingUser as any).linked_entity_id
                          ? `Currently linked ID: ${(editingUser as any).linkedEntityId || (editingUser as any).linked_entity_id}`
                          : 'Currently not linked'}
                      </span>
                      <button
                        type="button"
                        disabled={!selectedLinkStaffId || isLinkingDirectoryRecord}
                        onClick={() => void handleLinkExistingUserToDirectory()}
                        className="px-3 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {isLinkingDirectoryRecord ? 'Linking...' : 'Link Existing Account'}
                      </button>
                    </div>
                    {directoryLinkMessage && <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">{directoryLinkMessage}</p>}
                    {directoryLinkError && <p className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold">{directoryLinkError}</p>}
                    {staffDirectoryLinkOptions.length === 0 && <p className="text-[10px] text-amber-600 dark:text-amber-400">No staff directory records are loaded. Refresh the directory and reopen this account.</p>}
                  </>
                ) : (
                  <p className="text-[10px] text-slate-500">Directory linking is available for Teacher and Staff login roles.</p>
                )}
              </div>

              {userEditError && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300">
                  {userEditError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingUserEdit}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold cursor-pointer hover:bg-sky-500 disabled:opacity-50"
                >
                  {isSavingUserEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Define Custom Role & Granular Permissions */}
      {isAddRoleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-sky-600" />
                  Define New Custom Role & Granular Permissions
                </h3>
                <p className="text-[11px] text-slate-500">
                  Super Admin authority: Define specific granular permission toggles for this customized staff role.
                </p>
              </div>
              <button onClick={() => setIsAddRoleModalOpen(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateRole} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Role Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={newRoleName}
                    onChange={e => setNewRoleName(e.target.value)}
                    placeholder="e.g. Examination Head, Accountant, Transport Lead, Class Teacher"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Role Description & Scope
                  </label>
                  <input
                    type="text"
                    value={newRoleDesc}
                    onChange={e => setNewRoleDesc(e.target.value)}
                    placeholder="e.g. Responsible for attendance recording, fee vouchers, marks entry"
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
              </div>

              {/* 1-Click Role Presets */}
              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    Quick Role Presets:
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => applyPresetToNewRole('all')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-300 font-bold text-[10.5px] cursor-pointer transition-colors"
                    >
                      Grant Full Access
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToNewRole('teacher')}
                      className="px-2.5 py-1 rounded-lg bg-indigo-100 hover:bg-indigo-200 dark:bg-indigo-950 dark:hover:bg-indigo-900 text-indigo-800 dark:text-indigo-300 font-bold text-[10.5px] cursor-pointer transition-colors"
                    >
                      Academic / Teacher
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToNewRole('cashier')}
                      className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-300 font-bold text-[10.5px] cursor-pointer transition-colors"
                    >
                      Finance & Fee Cashier
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToNewRole('warden')}
                      className="px-2.5 py-1 rounded-lg bg-teal-100 hover:bg-teal-200 dark:bg-teal-950 dark:hover:bg-teal-900 text-teal-800 dark:text-teal-300 font-bold text-[10.5px] cursor-pointer transition-colors"
                    >
                      Hostel & Transport
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToNewRole('standard')}
                      className="px-2.5 py-1 rounded-lg bg-sky-100 hover:bg-sky-200 dark:bg-sky-950 dark:hover:bg-sky-900 text-sky-800 dark:text-sky-300 font-bold text-[10.5px] cursor-pointer transition-colors"
                    >
                      Standard Staff (No Delete)
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToNewRole('readonly')}
                      className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 font-bold text-[10.5px] cursor-pointer transition-colors"
                    >
                      Read-Only
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToNewRole('clear')}
                      className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-950 dark:hover:bg-rose-900 text-rose-800 dark:text-rose-300 font-bold text-[10.5px] cursor-pointer transition-colors"
                    >
                      Clear All
                    </button>
                  </div>
                </div>
              </div>

              {/* Search & Category Filter for Granular Modules */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-1">
                <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                  {[
                    { id: 'all', label: 'All Modules' },
                    { id: 'academics', label: 'Academics & Scholars' },
                    { id: 'finance', label: 'Finance & Accounts' },
                    { id: 'campus', label: 'Campus & Facilities' },
                    { id: 'admin', label: 'Administration' }
                  ].map(cat => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setModalCategoryFilter(cat.id)}
                      className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold cursor-pointer transition-all whitespace-nowrap ${
                        modalCategoryFilter === cat.id
                          ? 'bg-sky-600 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                  <input
                    type="text"
                    value={modalSearchKeyword}
                    onChange={e => setModalSearchKeyword(e.target.value)}
                    placeholder="Search e.g. Attendance, Fees..."
                    className="w-full pl-8 pr-3 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* Granular Permission Matrix Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3.5 py-2.5 w-1/3">Module & Specific Actions</th>
                      {PERMISSION_ACTIONS.map(act => {
                        const allChecked = newPermissions.every(p => p[act.key]);
                        return (
                          <th key={act.key} className="px-2 py-2.5 text-center">
                            <div className="flex flex-col items-center gap-1">
                              <span className={act.color}>{act.label}</span>
                              <button
                                type="button"
                                onClick={() => toggleColumnNew(act.key)}
                                title={`Toggle all ${act.label} permissions`}
                                className="text-[9px] text-slate-500 hover:text-sky-600 font-mono font-normal underline cursor-pointer"
                              >
                                {allChecked ? 'Uncheck' : 'All'}
                              </button>
                            </div>
                          </th>
                        );
                      })}
                      <th className="px-3 py-2.5 text-right">Row Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredModalModules.map(m => {
                      const perm = newPermissions.find(p => p.module === m.key) || {
                        module: m.key,
                        label: m.label,
                        view: false,
                        create: false,
                        edit: false,
                        delete: false,
                        print: false,
                        export: false
                      };

                      return (
                        <tr key={m.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-3.5 py-2.5">
                            <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                              <span>{m.label}</span>
                              <span className="text-[9px] font-normal px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                                {m.category}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 space-x-1">
                              <span>Toggles:</span>
                              {perm.view && <span className="text-sky-600 font-medium">View •</span>}
                              {perm.edit && <span className="text-amber-600 font-medium">Edit •</span>}
                              {perm.create && <span className="text-emerald-600 font-medium">Create •</span>}
                              {perm.delete && <span className="text-rose-600 font-medium">Delete •</span>}
                              {perm.print && <span className="text-indigo-600 font-medium">Print •</span>}
                              {perm.export && <span className="text-purple-600 font-medium">Export</span>}
                              {!perm.view && !perm.create && !perm.edit && !perm.delete && !perm.print && !perm.export && (
                                <span className="text-slate-400 italic">No access</span>
                              )}
                            </div>
                          </td>

                          {PERMISSION_ACTIONS.map(act => (
                            <td key={act.key} className="px-2 py-2.5 text-center">
                              <label
                                className="inline-flex flex-col items-center justify-center p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                title={m.descriptions[act.key] || `${act.label} ${m.label}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(perm[act.key])}
                                  onChange={() => toggleNewPermission(m.key, act.key)}
                                  className="w-4 h-4 rounded border-slate-400 text-sky-600 focus:ring-0 cursor-pointer"
                                />
                                <span className="text-[8.5px] text-slate-400 hidden sm:block mt-0.5 max-w-[60px] truncate">
                                  {act.label}
                                </span>
                              </label>
                            </td>
                          ))}

                          <td className="px-3 py-2.5 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setRowPermissionsNew(m.key, 'all')}
                                className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 text-[10px] font-bold cursor-pointer"
                                title="Grant all actions for this module"
                              >
                                Full
                              </button>
                              <button
                                type="button"
                                onClick={() => setRowPermissionsNew(m.key, 'readonly')}
                                className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 text-[10px] font-bold cursor-pointer"
                                title="View & Print only"
                              >
                                Read
                              </button>
                              <button
                                type="button"
                                onClick={() => setRowPermissionsNew(m.key, 'none')}
                                className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-600 text-[10px] font-bold cursor-pointer"
                                title="Clear all actions"
                              >
                                None
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddRoleModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold cursor-pointer hover:bg-sky-500 shadow-md shadow-sky-500/20"
                >
                  Save Custom Role & Granular Permissions
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Custom Role & Permissions */}
      {editingRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Edit3 className="w-5 h-5 text-sky-600" />
                  Edit Role & Granular Permissions: {editingRole.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Update role details and adjust granular permission toggles (e.g. View Attendance, Edit Fees, Delete Records).
                </p>
              </div>
              <button onClick={() => setEditingRole(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditedRole} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Role Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingRole.name}
                    onChange={e => setEditingRole({ ...editingRole, name: e.target.value })}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Role Description & Scope
                  </label>
                  <input
                    type="text"
                    value={editingRole.description}
                    onChange={e => setEditingRole({ ...editingRole, description: e.target.value })}
                    className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2 outline-none"
                  />
                </div>
              </div>

              {/* Presets */}
              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    Quick Role Presets:
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => applyPresetToEditingRole('all')}
                      className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-300 font-bold text-[10.5px] cursor-pointer"
                    >
                      Grant Full Access
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToEditingRole('teacher')}
                      className="px-2.5 py-1 rounded-lg bg-indigo-100 hover:bg-indigo-200 dark:bg-indigo-950 dark:hover:bg-indigo-900 text-indigo-800 dark:text-indigo-300 font-bold text-[10.5px] cursor-pointer"
                    >
                      Academic / Teacher
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToEditingRole('cashier')}
                      className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-300 font-bold text-[10.5px] cursor-pointer"
                    >
                      Finance & Fee Cashier
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToEditingRole('warden')}
                      className="px-2.5 py-1 rounded-lg bg-teal-100 hover:bg-teal-200 dark:bg-teal-950 dark:hover:bg-teal-900 text-teal-800 dark:text-teal-300 font-bold text-[10.5px] cursor-pointer"
                    >
                      Hostel & Transport
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToEditingRole('standard')}
                      className="px-2.5 py-1 rounded-lg bg-sky-100 hover:bg-sky-200 dark:bg-sky-950 dark:hover:bg-sky-900 text-sky-800 dark:text-sky-300 font-bold text-[10.5px] cursor-pointer"
                    >
                      Standard Staff
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToEditingRole('readonly')}
                      className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 font-bold text-[10.5px] cursor-pointer"
                    >
                      Read-Only
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetToEditingRole('clear')}
                      className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-950 dark:hover:bg-rose-900 text-rose-800 dark:text-rose-300 font-bold text-[10.5px] cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>
              </div>

              {/* Search & Category Filter for Granular Modules */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-1">
                <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
                  {[
                    { id: 'all', label: 'All Modules' },
                    { id: 'academics', label: 'Academics & Scholars' },
                    { id: 'finance', label: 'Finance & Accounts' },
                    { id: 'campus', label: 'Campus & Facilities' },
                    { id: 'admin', label: 'Administration' }
                  ].map(cat => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setModalCategoryFilter(cat.id)}
                      className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold cursor-pointer transition-all whitespace-nowrap ${
                        modalCategoryFilter === cat.id
                          ? 'bg-sky-600 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                  <input
                    type="text"
                    value={modalSearchKeyword}
                    onChange={e => setModalSearchKeyword(e.target.value)}
                    placeholder="Search e.g. Attendance, Fees..."
                    className="w-full pl-8 pr-3 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* Permission Matrix Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3.5 py-2.5 w-1/3">Module & Specific Actions</th>
                      {PERMISSION_ACTIONS.map(act => {
                        const allChecked = editingRole.permissions.every(p => p[act.key]);
                        return (
                          <th key={act.key} className="px-2 py-2.5 text-center">
                            <div className="flex flex-col items-center gap-1">
                              <span className={act.color}>{act.label}</span>
                              <button
                                type="button"
                                onClick={() => toggleColumnEditing(act.key)}
                                title={`Toggle all ${act.label} permissions`}
                                className="text-[9px] text-slate-500 hover:text-sky-600 font-mono font-normal underline cursor-pointer"
                              >
                                {allChecked ? 'Uncheck' : 'All'}
                              </button>
                            </div>
                          </th>
                        );
                      })}
                      <th className="px-3 py-2.5 text-right">Row Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredModalModules.map(m => {
                      const perm = editingRole.permissions.find(p => p.module === m.key) || {
                        module: m.key,
                        label: m.label,
                        view: false,
                        create: false,
                        edit: false,
                        delete: false,
                        print: false,
                        export: false
                      };

                      return (
                        <tr key={m.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-3.5 py-2.5">
                            <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                              <span>{m.label}</span>
                              <span className="text-[9px] font-normal px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                                {m.category}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 space-x-1">
                              <span>Toggles:</span>
                              {perm.view && <span className="text-sky-600 font-medium">View •</span>}
                              {perm.edit && <span className="text-amber-600 font-medium">Edit •</span>}
                              {perm.create && <span className="text-emerald-600 font-medium">Create •</span>}
                              {perm.delete && <span className="text-rose-600 font-medium">Delete •</span>}
                              {perm.print && <span className="text-indigo-600 font-medium">Print •</span>}
                              {perm.export && <span className="text-purple-600 font-medium">Export</span>}
                              {!perm.view && !perm.create && !perm.edit && !perm.delete && !perm.print && !perm.export && (
                                <span className="text-slate-400 italic">No access</span>
                              )}
                            </div>
                          </td>

                          {PERMISSION_ACTIONS.map(act => (
                            <td key={act.key} className="px-2 py-2.5 text-center">
                              <label
                                className="inline-flex flex-col items-center justify-center p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                title={m.descriptions[act.key] || `${act.label} ${m.label}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(perm[act.key])}
                                  onChange={() => toggleEditingPermission(m.key, act.key)}
                                  className="w-4 h-4 rounded border-slate-400 text-sky-600 focus:ring-0 cursor-pointer"
                                />
                                <span className="text-[8.5px] text-slate-400 hidden sm:block mt-0.5 max-w-[60px] truncate">
                                  {act.label}
                                </span>
                              </label>
                            </td>
                          ))}

                          <td className="px-3 py-2.5 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setRowPermissionsEditing(m.key, 'all')}
                                className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 text-[10px] font-bold cursor-pointer"
                                title="Grant all actions for this module"
                              >
                                Full
                              </button>
                              <button
                                type="button"
                                onClick={() => setRowPermissionsEditing(m.key, 'readonly')}
                                className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 text-[10px] font-bold cursor-pointer"
                                title="View & Print only"
                              >
                                Read
                              </button>
                              <button
                                type="button"
                                onClick={() => setRowPermissionsEditing(m.key, 'none')}
                                className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-600 text-[10px] font-bold cursor-pointer"
                                title="Clear all actions"
                              >
                                None
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingRole(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold cursor-pointer hover:bg-sky-500 shadow-md shadow-sky-500/20"
                >
                  Save Granular Permissions
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: View Audit Granular Role Matrix */}
      {selectedAuditRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-3xl p-6 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-sky-600" />
                  Granular Permissions Audit: {selectedAuditRole.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{selectedAuditRole.description}</p>
              </div>
              <button onClick={() => setSelectedAuditRole(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
              <table className="w-full text-left">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 font-bold text-[10px] uppercase">
                  <tr>
                    <th className="px-3.5 py-2.5">Module Name</th>
                    <th className="px-2 py-2.5 text-center">View</th>
                    <th className="px-2 py-2.5 text-center">Create</th>
                    <th className="px-2 py-2.5 text-center">Edit</th>
                    <th className="px-2 py-2.5 text-center">Delete</th>
                    <th className="px-2 py-2.5 text-center">Print</th>
                    <th className="px-2 py-2.5 text-center">Export</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ALL_MODULES.map(m => {
                    const p = selectedAuditRole.permissions.find(perm => perm.module === m.key) || {
                      module: m.key,
                      label: m.label,
                      view: false,
                      create: false,
                      edit: false,
                      delete: false,
                      print: false,
                      export: false
                    };

                    return (
                      <tr key={m.key} className="hover:bg-slate-50/40 dark:hover:bg-slate-800/20">
                        <td className="px-3.5 py-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{m.label}</span>
                          <span className="text-[10px] text-slate-400 block">{m.categoryLabel}</span>
                        </td>
                        <td className="px-2 py-2 text-center" title={m.descriptions.view}>
                          {p.view ? <span className="text-emerald-600 font-bold">✅ Yes</span> : <span className="text-slate-300 dark:text-slate-700">❌</span>}
                        </td>
                        <td className="px-2 py-2 text-center" title={m.descriptions.create}>
                          {p.create ? <span className="text-emerald-600 font-bold">✅ Yes</span> : <span className="text-slate-300 dark:text-slate-700">❌</span>}
                        </td>
                        <td className="px-2 py-2 text-center" title={m.descriptions.edit}>
                          {p.edit ? <span className="text-emerald-600 font-bold">✅ Yes</span> : <span className="text-slate-300 dark:text-slate-700">❌</span>}
                        </td>
                        <td className="px-2 py-2 text-center" title={m.descriptions.delete}>
                          {p.delete ? <span className="text-emerald-600 font-bold">✅ Yes</span> : <span className="text-slate-300 dark:text-slate-700">❌</span>}
                        </td>
                        <td className="px-2 py-2 text-center" title={m.descriptions.print}>
                          {p.print ? <span className="text-emerald-600 font-bold">✅ Yes</span> : <span className="text-slate-300 dark:text-slate-700">❌</span>}
                        </td>
                        <td className="px-2 py-2 text-center" title={m.descriptions.export}>
                          {p.export ? <span className="text-emerald-600 font-bold">✅ Yes</span> : <span className="text-slate-300 dark:text-slate-700">❌</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-slate-400 font-mono">
                System Role ID: {selectedAuditRole.id}
              </span>
              <button
                onClick={() => setSelectedAuditRole(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create Role via Mobile & Mandatory Permission Matrix Chart */}
      {isMobileRoleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 font-['Outfit']">
                    Create Role & User via Mobile Number
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Step {mobileRoleStep} of 2: {mobileRoleStep === 1 ? 'Mobile Number & Role Profile' : 'Mandatory Permission Matrix Chart'}
                  </p>
                </div>
              </div>
              <button onClick={() => setIsMobileRoleModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Stepper Tabs */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setMobileRoleStep(1)}
                className={`p-2.5 rounded-xl border flex items-center justify-center gap-2 font-bold transition-all cursor-pointer ${
                  mobileRoleStep === 1
                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-emerald-500 text-slate-950 text-[10px] flex items-center justify-center font-black">1</span>
                <span>User & Mobile Details</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!mobileRolePhone.trim() || !mobileRoleFullName.trim() || !mobileRoleTitle.trim()) {
                    alert('Please complete Mobile Number, Full Name, and Role Title in Step 1 first.');
                    return;
                  }
                  setMobileRoleStep(2);
                }}
                className={`p-2.5 rounded-xl border flex items-center justify-center gap-2 font-bold transition-all cursor-pointer ${
                  mobileRoleStep === 2
                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-500'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-emerald-500 text-slate-950 text-[10px] flex items-center justify-center font-black">2</span>
                <span>Mandatory Permission Matrix Chart</span>
              </button>
            </div>

            <form onSubmit={handleCreateMobileRoleUser} className="space-y-4 text-xs">
              {mobileRoleStep === 1 && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-emerald-900 dark:text-emerald-200 space-y-1">
                    <div className="flex items-center gap-2 font-bold">
                      <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Mobile Number Role Assignment & Security Reset Workflow</span>
                    </div>
                    <p className="text-[11px] text-emerald-800 dark:text-emerald-300/80 leading-relaxed">
                      Registering a role user via mobile number automatically configures the mandatory permission matrix and generates login credentials. On first login, the user will be forced to complete mobile verification, DOB, security phrases, and private password setup.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        User Registered Mobile Number *
                      </label>
                      <input
                        type="text"
                        required
                        value={mobileRolePhone}
                        onChange={e => setMobileRolePhone(e.target.value)}
                        placeholder="e.g. +91 98765 43210"
                        className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2.5 outline-none font-mono font-bold"
                      />
                      <span className="text-[10px] text-slate-400 mt-1 block">
                        Used for first-time SMS credentials and mobile verification logic.
                      </span>
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        User Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={mobileRoleFullName}
                        onChange={e => setMobileRoleFullName(e.target.value)}
                        placeholder="e.g. Suresh Kumar"
                        className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2.5 outline-none font-semibold"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Role Title / Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={mobileRoleTitle}
                        onChange={e => setMobileRoleTitle(e.target.value)}
                        placeholder="e.g. Academic Coordinator / Fee Cashier"
                        className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2.5 outline-none font-semibold text-sky-600 dark:text-sky-400"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Department / Designation
                      </label>
                      <input
                        type="text"
                        value={mobileRoleDesignation}
                        onChange={e => setMobileRoleDesignation(e.target.value)}
                        placeholder="e.g. Accounts & Treasury"
                        className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2.5 outline-none"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                        Official School Email Address (Optional)
                      </label>
                      <input
                        type="email"
                        value={mobileRoleEmail}
                        onChange={e => setMobileRoleEmail(e.target.value)}
                        placeholder="e.g. suresh@teqverse.edu (Leave blank to auto-generate)"
                        className="w-full border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 rounded-xl px-3 py-2.5 outline-none font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        if (!mobileRolePhone.trim() || !mobileRoleFullName.trim() || !mobileRoleTitle.trim()) {
                          alert('Please enter Mobile Number, Full Name, and Role Title.');
                          return;
                        }
                        setMobileRoleStep(2);
                      }}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold cursor-pointer shadow-md shadow-emerald-600/20 flex items-center gap-2"
                    >
                      <span>Proceed to Mandatory Permission Matrix</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {mobileRoleStep === 2 && (
                <div className="space-y-4">
                  {/* Preset Buttons */}
                  <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        Granular Permission Matrix Presets:
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => applyPresetToMobileRole('all')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-300 font-bold text-[10.5px] cursor-pointer"
                        >
                          Full Access
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPresetToMobileRole('teacher')}
                          className="px-2.5 py-1 rounded-lg bg-indigo-100 hover:bg-indigo-200 dark:bg-indigo-950 dark:hover:bg-indigo-900 text-indigo-800 dark:text-indigo-300 font-bold text-[10.5px] cursor-pointer"
                        >
                          Academic / Teacher
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPresetToMobileRole('cashier')}
                          className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-300 font-bold text-[10.5px] cursor-pointer"
                        >
                          Finance & Fee Cashier
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPresetToMobileRole('warden')}
                          className="px-2.5 py-1 rounded-lg bg-teal-100 hover:bg-teal-200 dark:bg-teal-950 dark:hover:bg-teal-900 text-teal-800 dark:text-teal-300 font-bold text-[10.5px] cursor-pointer"
                        >
                          Hostel & Transport
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPresetToMobileRole('standard')}
                          className="px-2.5 py-1 rounded-lg bg-sky-100 hover:bg-sky-200 dark:bg-sky-950 dark:hover:bg-sky-900 text-sky-800 dark:text-sky-300 font-bold text-[10.5px] cursor-pointer"
                        >
                          Standard Staff
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPresetToMobileRole('readonly')}
                          className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-300 font-bold text-[10.5px] cursor-pointer"
                        >
                          Read-Only
                        </button>
                        <button
                          type="button"
                          onClick={() => applyPresetToMobileRole('clear')}
                          className="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 dark:bg-rose-950 dark:hover:bg-rose-900 text-rose-800 dark:text-rose-300 font-bold text-[10.5px] cursor-pointer"
                        >
                          Clear All
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Permission Table */}
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px] border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="px-3.5 py-2.5 w-1/3">Module & Specific Actions</th>
                          {PERMISSION_ACTIONS.map(act => {
                            const allChecked = mobileRolePermissions.every(p => p[act.key]);
                            return (
                              <th key={act.key} className="px-2 py-2.5 text-center">
                                <div className="flex flex-col items-center gap-1">
                                  <span className={act.color}>{act.label}</span>
                                  <button
                                    type="button"
                                    onClick={() => toggleColumnMobile(act.key)}
                                    className="text-[9px] text-slate-500 hover:text-sky-600 font-mono font-normal underline cursor-pointer"
                                  >
                                    {allChecked ? 'Uncheck' : 'All'}
                                  </button>
                                </div>
                              </th>
                            );
                          })}
                          <th className="px-3 py-2.5 text-right">Row Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {ALL_MODULES.map(m => {
                          const perm = mobileRolePermissions.find(p => p.module === m.key) || {
                            module: m.key,
                            label: m.label,
                            view: false, create: false, edit: false, delete: false, print: false, export: false
                          };

                          return (
                            <tr key={m.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="px-3.5 py-2.5">
                                <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                                  <span>{m.label}</span>
                                  <span className="text-[9px] font-normal px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">
                                    {m.category}
                                  </span>
                                </div>
                              </td>

                              {PERMISSION_ACTIONS.map(act => (
                                <td key={act.key} className="px-2 py-2.5 text-center">
                                  <label className="inline-flex flex-col items-center justify-center p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(perm[act.key])}
                                      onChange={() => toggleMobileRolePermission(m.key, act.key)}
                                      className="w-4 h-4 rounded border-slate-400 text-emerald-600 focus:ring-0 cursor-pointer"
                                    />
                                  </label>
                                </td>
                              ))}

                              <td className="px-3 py-2.5 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setRowPermissionsMobile(m.key, 'all')}
                                    className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 text-[10px] font-bold cursor-pointer"
                                  >
                                    Full
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRowPermissionsMobile(m.key, 'readonly')}
                                    className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 text-[10px] font-bold cursor-pointer"
                                  >
                                    Read
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRowPermissionsMobile(m.key, 'none')}
                                    className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-600 text-[10px] font-bold cursor-pointer"
                                  >
                                    None
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {mobileRoleError && (
                    <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                      {mobileRoleError}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setMobileRoleStep(1)}
                      className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                    >
                      ← Back to User Details
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingMobileRole}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold cursor-pointer shadow-md shadow-emerald-600/20 flex items-center gap-2 disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {isSavingMobileRole ? 'Saving to Server...' : 'Save Role & Generate Credentials'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* Modal: Credentials Generated & Forwarding Instructions */}
      {generatedCredentials && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4 relative">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-500 flex items-center justify-center font-bold">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-['Outfit']">
                    Credentials Auto-Generated
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Role and account created for <strong>{generatedCredentials.fullName}</strong>
                  </p>
                </div>
              </div>
              <button onClick={() => setGeneratedCredentials(null)} className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Account & Credentials Card */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-800">
                <span className="text-slate-500">Assigned Role:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{generatedCredentials.roleName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Registered Mobile:</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{generatedCredentials.mobileNumber}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">System Username:</span>
                <span className="font-mono font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 rounded border border-sky-200 dark:border-sky-800">
                  {generatedCredentials.username}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">{generatedCredentials.activationMode ? 'Account Activation:' : 'Initial Password:'}</span>
                <span className={generatedCredentials.activationMode ? 'font-bold text-xs text-amber-700 dark:text-amber-300 text-right' : 'font-mono font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800'}>
                  {generatedCredentials.activationMode
                    ? (generatedCredentials.invitationSent ? 'Email sent — user must verify and set password' : 'Manual activation link generated below')
                    : generatedCredentials.tempPassword}
                </span>
              </div>
              {generatedCredentials.activationMode && generatedCredentials.activationUrl && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                  <span className="text-[11px] font-bold text-slate-500 block">Direct Activation Link (share securely):</span>
                  <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[10px] break-all select-all text-sky-600 dark:text-sky-400">
                    {generatedCredentials.activationUrl}
                  </div>
                </div>
              )}
            </div>

            {/* Mandatory First-Time Login Notice */}
            <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 text-sky-900 dark:text-sky-200 text-[11px] space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>{generatedCredentials.activationMode ? 'Account Pending Activation' : 'Account Active & Persisted in Database'}</span>
              </div>
              <p className="text-sky-700 dark:text-sky-300/80 leading-relaxed">
                {generatedCredentials.activationMode
                  ? <><strong>{generatedCredentials.fullName}</strong> must open their activation link to set a private password before signing in.</>
                  : <><strong>{generatedCredentials.fullName}</strong> can sign in immediately with username <span className="font-mono font-bold">{generatedCredentials.username}</span> (or registered email) and the initial password above, then set their private password on first login.</>}
              </p>
            </div>

            {/* Copyable Invitation Message */}
            <div className="space-y-2">
              <label className="block text-[11px] font-bold text-slate-500 uppercase">
                Forward Credentials Message (SMS / WhatsApp)
              </label>
              <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 leading-relaxed select-all">
                {generatedCredentials.activationMode
                  ? `Dear ${generatedCredentials.fullName}, your TEQVERSE account username is ${generatedCredentials.username}. ${generatedCredentials.invitationSent ? 'Please check your registered email for the secure verification and password setup link.' : (generatedCredentials.activationUrl ? `Activate your account and set your password here: ${generatedCredentials.activationUrl}` : 'Please contact your school administrator for your activation link.')}`
                  : `Dear ${generatedCredentials.fullName}, your TEQVERSE ERP login credentials for role "${generatedCredentials.roleName}" are: Username: ${generatedCredentials.username} | Temporary Password: ${generatedCredentials.tempPassword}. Please sign in and set your private password.`}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  const messageText = generatedCredentials.activationMode
                    ? `Dear ${generatedCredentials.fullName}, your TEQVERSE account username is ${generatedCredentials.username}. ${generatedCredentials.invitationSent ? 'Please check your registered email for the secure verification and password setup link.' : (generatedCredentials.activationUrl ? `Activate your account and set your password here: ${generatedCredentials.activationUrl}` : 'Please contact your school administrator for your activation link.')}`
                    : `Dear ${generatedCredentials.fullName}, your TEQVERSE ERP login credentials for role "${generatedCredentials.roleName}" are: Username: ${generatedCredentials.username} | Temporary Password: ${generatedCredentials.tempPassword}. Please sign in and set your private password.`;
                  navigator.clipboard.writeText(messageText);
                  setIsCopiedNotice(true);
                  setTimeout(() => setIsCopiedNotice(false), 2500);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-800 dark:text-slate-200 font-bold text-xs cursor-pointer flex items-center gap-1.5"
              >
                <Copy className="w-4 h-4" />
                <span>{isCopiedNotice ? 'Copied to Clipboard!' : 'Copy Invitation Text'}</span>
              </button>

              <button
                type="button"
                onClick={() => setGeneratedCredentials(null)}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs cursor-pointer shadow-md shadow-sky-600/20"
              >
                Done &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Send Username & Temporary Password via Email */}
      {sendCredTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {sendCredResult ? 'Credentials Issued' : 'Email Login Credentials'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {sendCredTarget.fullName} ({sendCredTarget.role}) • @{sendCredTarget.username}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSendCredTarget(null);
                  setSendCredResult(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sendCredResult ? (
              <div className="space-y-3 text-xs">
                <div className={`p-3 rounded-xl border ${sendCredResult.emailSent ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300'}`}>
                  {sendCredResult.emailSent
                    ? `Login credentials emailed to ${sendCredResult.email}. User will be prompted to set a private password on first login.`
                    : `Account activated for @${sendCredResult.username}. Email service is not configured here — copy and share the one-time temporary password below.`}
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Username:</span>
                    <span className="font-mono font-bold text-sky-600 dark:text-sky-400">{sendCredResult.username}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Recipient Email:</span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{sendCredResult.email}</span>
                  </div>
                  {sendCredResult.initialPassword && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] uppercase font-bold text-slate-400">One-Time Temporary Password</div>
                        <div className="font-mono font-bold text-amber-600 dark:text-amber-400">{sendCredResult.initialPassword}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(
                            `TEQVERSE Login — Username: ${sendCredResult.username} | Password: ${sendCredResult.initialPassword}`
                          );
                          setCopiedSendCred(true);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-600 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        {copiedSendCred ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedSendCred ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSendCredTarget(null);
                    setSendCredResult(null);
                  }}
                  className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirmSendCredentials} className="space-y-3 text-xs">
                {sendCredError && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 font-semibold">
                    {sendCredError}
                  </div>
                )}
                <p className="text-slate-500">
                  Generates a secure temporary password for <strong>@{sendCredTarget.username}</strong> only, activates login access, and delivers username &amp; password to the email address below.
                </p>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Recipient Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={sendCredEmail}
                    onChange={e => setSendCredEmail(e.target.value)}
                    placeholder="user@school.edu"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 outline-none focus:border-sky-500"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSendCredTarget(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sendCredBusy}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {sendCredBusy ? 'Sending...' : 'Issue & Send Credentials'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
