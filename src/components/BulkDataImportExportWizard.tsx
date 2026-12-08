import React, { useState, useRef, useMemo } from 'react';
import {
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  X,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  Users,
  UserCheck,
  Check,
  RefreshCw,
  Eye,
  FileText,
  Filter,
  Info,
  ShieldCheck,
  AlertCircle,
  HelpCircle,
  Wrench,
  Search,
  ExternalLink
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  SchoolStoreData,
  Student,
  TeacherStaff,
  StudentStatus,
  UserRole
} from '../types';
import { useTheme } from '../context/ThemeContext';
import { recordAuditLog } from '../services/auditService';
import { apiClient } from '../services/apiClient';

export type WizardEntity = 'students' | 'staff';
export type WizardFlow = 'import' | 'export';

interface BulkDataImportExportWizardProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  initialEntity?: WizardEntity;
  initialFlow?: WizardFlow;
}

interface ColumnDefinition {
  key: string;
  label: string;
  required: boolean;
  type: 'string' | 'number' | 'date' | 'phone' | 'email' | 'enum';
  enumValues?: string[];
  description: string;
  sampleValue: string;
  aliases: string[];
}

const STUDENT_COLUMNS: ColumnDefinition[] = [
  {
    key: 'admissionNo',
    label: 'Admission Number',
    required: true,
    type: 'string',
    description: 'Unique school admission ID (e.g. TV-2026-0105)',
    sampleValue: 'TV-2026-0105',
    aliases: ['admissionno', 'admission_no', 'adm_no', 'admno', 'admission number', 'regno', 'reg_no', 'enrollment_no']
  },
  {
    key: 'firstName',
    label: 'First Name',
    required: true,
    type: 'string',
    description: 'Scholar legal first name',
    sampleValue: 'Aarav',
    aliases: ['firstname', 'first_name', 'fname', 'first name', 'given name']
  },
  {
    key: 'lastName',
    label: 'Last Name',
    required: true,
    type: 'string',
    description: 'Scholar surname or family name',
    sampleValue: 'Sharma',
    aliases: ['lastname', 'last_name', 'lname', 'last name', 'surname']
  },
  {
    key: 'classGrade',
    label: 'Class / Grade',
    required: true,
    type: 'string',
    description: 'Assigned grade (e.g. Grade 10, Grade 9, Nursery)',
    sampleValue: 'Grade 10',
    aliases: ['classgrade', 'class_grade', 'grade', 'class', 'standard']
  },
  {
    key: 'section',
    label: 'Section',
    required: false,
    type: 'string',
    description: 'Section division (A, B, C)',
    sampleValue: 'A',
    aliases: ['section', 'sec', 'division', 'sec_name']
  },
  {
    key: 'rollNo',
    label: 'Roll Number',
    required: false,
    type: 'string',
    description: 'Class roll number identifier',
    sampleValue: '10A-05',
    aliases: ['rollno', 'roll_no', 'roll number', 'roll']
  },
  {
    key: 'gender',
    label: 'Gender',
    required: true,
    type: 'enum',
    enumValues: ['Male', 'Female', 'Other'],
    description: 'Male / Female / Other',
    sampleValue: 'Male',
    aliases: ['gender', 'sex']
  },
  {
    key: 'dob',
    label: 'Date of Birth',
    required: true,
    type: 'date',
    description: 'Date of birth (YYYY-MM-DD or DD/MM/YYYY)',
    sampleValue: '2011-05-15',
    aliases: ['dob', 'date_of_birth', 'birthdate', 'birth_date']
  },
  {
    key: 'fatherName',
    label: 'Father / Guardian Name',
    required: true,
    type: 'string',
    description: 'Primary guardian full name',
    sampleValue: 'Rajesh Sharma',
    aliases: ['fathername', 'father_name', 'guardian_name', 'father name', 'parent_name']
  },
  {
    key: 'parentPhone',
    label: 'Guardian Phone Number',
    required: true,
    type: 'phone',
    description: '10-digit mobile contact number',
    sampleValue: '9876543210',
    aliases: ['parentphone', 'parent_phone', 'fatherphone', 'father_phone', 'guardian_phone', 'phone', 'mobile']
  },
  {
    key: 'parentEmail',
    label: 'Guardian Email',
    required: false,
    type: 'email',
    description: 'Email address of parent',
    sampleValue: 'rajesh.sharma@example.com',
    aliases: ['parentemail', 'parent_email', 'email', 'email_address']
  },
  {
    key: 'aadhaarNo',
    label: 'Aadhaar / National ID',
    required: false,
    type: 'string',
    description: '12-digit Aadhaar number',
    sampleValue: '5678-1234-9012',
    aliases: ['aadhaar', 'aadhaarno', 'aadhaar_no', 'uidai', 'national_id']
  },
  {
    key: 'bloodGroup',
    label: 'Blood Group',
    required: false,
    type: 'string',
    description: 'A+, B+, O+, AB+, etc.',
    sampleValue: 'O+',
    aliases: ['bloodgroup', 'blood_group', 'blood']
  },
  {
    key: 'address',
    label: 'Residential Address',
    required: false,
    type: 'string',
    description: 'Full residential street address',
    sampleValue: 'Flat 402, Oakwood Residency, Bengaluru',
    aliases: ['address', 'residential_address', 'home_address']
  },
  {
    key: 'commuteType',
    label: 'Commute Type',
    required: false,
    type: 'string',
    description: 'Day Scholar (Bus) / Day Scholar (Own) / Hosteler',
    sampleValue: 'Day Scholar (Bus)',
    aliases: ['commutetype', 'commute_type', 'residency', 'transport_type']
  },
  {
    key: 'status',
    label: 'Scholar Status',
    required: false,
    type: 'enum',
    enumValues: ['Active', 'Inactive', 'Transferred', 'TC Issued', 'Graduated'],
    description: 'Default is Active',
    sampleValue: 'Active',
    aliases: ['status', 'student_status', 'state']
  }
];

const STAFF_COLUMNS: ColumnDefinition[] = [
  {
    key: 'empId',
    label: 'Employee ID',
    required: true,
    type: 'string',
    description: 'Employee identification code (e.g. STF-2026-105)',
    sampleValue: 'STF-2026-105',
    aliases: ['empid', 'emp_id', 'staffid', 'staff_id', 'employee_id']
  },
  {
    key: 'name',
    label: 'Full Legal Name',
    required: true,
    type: 'string',
    description: 'Faculty / Staff full name',
    sampleValue: 'Dr. Priya Nambiar',
    aliases: ['name', 'fullname', 'full_name', 'employee_name', 'staff_name']
  },
  {
    key: 'designation',
    label: 'Designation / Title',
    required: true,
    type: 'string',
    description: 'Job designation (Senior PGT Maths, Accountant)',
    sampleValue: 'Senior PGT Mathematics',
    aliases: ['designation', 'role_title', 'position', 'job_title']
  },
  {
    key: 'department',
    label: 'Department',
    required: true,
    type: 'string',
    description: 'Academic or admin department',
    sampleValue: 'Mathematics & Computing',
    aliases: ['department', 'dept', 'division']
  },
  {
    key: 'phone',
    label: 'Mobile Phone',
    required: true,
    type: 'phone',
    description: '10-digit mobile number',
    sampleValue: '9845012345',
    aliases: ['phone', 'mobile', 'contact', 'phone_number']
  },
  {
    key: 'email',
    label: 'Email Address',
    required: true,
    type: 'email',
    description: 'Official faculty email address',
    sampleValue: 'priya.nambiar@teqverseschool.edu',
    aliases: ['email', 'email_address', 'mail']
  },
  {
    key: 'role',
    label: 'System Access Role',
    required: false,
    type: 'string',
    description: 'Teacher / Admin / Bursar / Principal',
    sampleValue: 'Teacher',
    aliases: ['role', 'user_role', 'system_role']
  },
  {
    key: 'salaryBasic',
    label: 'Basic Salary (₹)',
    required: false,
    type: 'number',
    description: 'Monthly basic salary in Rupees',
    sampleValue: '45000',
    aliases: ['salarybasic', 'basic_salary', 'basic', 'salary']
  },
  {
    key: 'salaryHra',
    label: 'HRA (₹)',
    required: false,
    type: 'number',
    description: 'House rent allowance',
    sampleValue: '12000',
    aliases: ['salaryhra', 'hra', 'house_rent']
  },
  {
    key: 'salaryAllowances',
    label: 'Allowances (₹)',
    required: false,
    type: 'number',
    description: 'Other monthly allowances',
    sampleValue: '8000',
    aliases: ['salaryallowances', 'allowances', 'special_allowance']
  },
  {
    key: 'accountNumber',
    label: 'Bank Account Number',
    required: false,
    type: 'string',
    description: 'Salary bank account number',
    sampleValue: '109201994825',
    aliases: ['accountnumber', 'account_number', 'bank_account', 'bank_acc']
  },
  {
    key: 'ifscCode',
    label: 'Bank IFSC Code',
    required: false,
    type: 'string',
    description: 'Bank branch IFSC code',
    sampleValue: 'CNRB0002811',
    aliases: ['ifsc', 'ifsccode', 'ifsc_code']
  },
  {
    key: 'panNo',
    label: 'PAN Number',
    required: false,
    type: 'string',
    description: '10-character Income Tax PAN',
    sampleValue: 'ABCDE1234F',
    aliases: ['pan', 'panno', 'pan_no', 'pan_number']
  },
  {
    key: 'aadhaarNo',
    label: 'Aadhaar Number',
    required: false,
    type: 'string',
    description: '12-digit Aadhaar ID',
    sampleValue: '4455-6677-8899',
    aliases: ['aadhaar', 'aadhaarno', 'aadhaar_no']
  },
  {
    key: 'status',
    label: 'Employment Status',
    required: false,
    type: 'enum',
    enumValues: ['Active', 'On Leave', 'Resigned'],
    description: 'Active / On Leave / Resigned',
    sampleValue: 'Active',
    aliases: ['status', 'employment_status']
  }
];

interface ValidatedRow {
  rowNumber: number;
  data: Record<string, any>;
  errors: Record<string, string>; // fieldKey -> error message
  warnings: Record<string, string>;
  isValid: boolean;
}

export const BulkDataImportExportWizard: React.FC<BulkDataImportExportWizardProps> = ({
  isOpen,
  onClose,
  store,
  onUpdateStore,
  initialEntity = 'students',
  initialFlow = 'import'
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [entity, setEntity] = useState<WizardEntity>(initialEntity);
  const [flow, setFlow] = useState<WizardFlow>(initialFlow);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // Import State
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({}); // schemaKey -> csvHeader
  const [validatedRows, setValidatedRows] = useState<ValidatedRow[]>([]);
  const [validationFilter, setValidationFilter] = useState<'ALL' | 'ERRORS' | 'VALID'>('ALL');
  const [importConflictStrategy, setImportConflictStrategy] = useState<'upsert' | 'append_only' | 'strict'>('upsert');
  const [executionStats, setExecutionStats] = useState<{ imported: number; updated: number; skipped: number; failed: number } | null>(null);

  // Inline cell editor state
  const [editingCell, setEditingCell] = useState<{ rowIdx: number; fieldKey: string } | null>(null);
  const [cellEditValue, setCellEditValue] = useState<string>('');

  // Export State
  const [exportSelectedFields, setExportSelectedFields] = useState<string[]>(() => {
    return (initialEntity === 'students' ? STUDENT_COLUMNS : STAFF_COLUMNS).map(c => c.key);
  });
  const [exportFilterClass, setExportFilterClass] = useState<string>('All');
  const [exportFilterStatus, setExportFilterStatus] = useState<string>('All');
  const [exportFilterDept, setExportFilterDept] = useState<string>('All');
  const [exportFormat, setExportFormat] = useState<'excel' | 'csv'>('excel');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const columns = useMemo(() => {
    return entity === 'students' ? STUDENT_COLUMNS : STAFF_COLUMNS;
  }, [entity]);

  if (!isOpen) return null;

  // Auto-map headers when file parsed
  const autoMapHeaders = (detectedHeaders: string[], targetColumns: ColumnDefinition[]): Record<string, string> => {
    const mapping: Record<string, string> = {};
    const normalizedDetected = detectedHeaders.map(h => ({
      original: h,
      clean: h.toLowerCase().replace(/[^a-z0-9]/g, '')
    }));

    targetColumns.forEach(col => {
      const colClean = col.key.toLowerCase().replace(/[^a-z0-9]/g, '');
      const labelClean = col.label.toLowerCase().replace(/[^a-z0-9]/g, '');

      // 1. Direct key match
      let match = normalizedDetected.find(h => h.clean === colClean || h.clean === labelClean);

      // 2. Alias match
      if (!match) {
        match = normalizedDetected.find(h =>
          col.aliases.some(alias => h.clean === alias.toLowerCase().replace(/[^a-z0-9]/g, ''))
        );
      }

      // 3. Partial inclusion
      if (!match) {
        match = normalizedDetected.find(h => h.clean.includes(colClean) || colClean.includes(h.clean));
      }

      if (match) {
        mapping[col.key] = match.original;
      }
    });

    return mapping;
  };

  // Validate all rows
  const validateRows = (
    rows: Record<string, any>[],
    mapping: Record<string, string>,
    targetColumns: ColumnDefinition[],
    entityType: WizardEntity
  ): ValidatedRow[] => {
    const seenIdsInFile = new Set<string>();

    const existingDbIds = new Set(
      entityType === 'students'
        ? store.students.map(s => s.admissionNo.toLowerCase())
        : store.staff.map(s => s.empId.toLowerCase())
    );

    const existingClassNames = new Set(store.classes.map(c => c.name.toLowerCase()));

    return rows.map((rawRow, idx) => {
      const data: Record<string, any> = {};
      const errors: Record<string, string> = {};
      const warnings: Record<string, string> = {};

      // Transform raw row by mapping. Excel commonly stores dates as serial numbers;
      // normalize them to YYYY-MM-DD before API validation and persistence.
      targetColumns.forEach(col => {
        const mappedHeader = mapping[col.key];
        const rawVal = mappedHeader ? rawRow[mappedHeader] : undefined;
        let valStr = rawVal !== undefined && rawVal !== null ? String(rawVal).trim() : '';

        if (col.key === 'dob' && valStr) {
          if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
            const excelEpoch = Date.UTC(1899, 11, 30);
            const parsed = new Date(excelEpoch + Math.round(rawVal) * 86400000);
            valStr = Number.isNaN(parsed.getTime()) ? valStr : parsed.toISOString().slice(0, 10);
          } else {
            const dmy = valStr.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
            if (dmy) {
              const day = Number(dmy[1]);
              const month = Number(dmy[2]);
              const year = Number(dmy[3]);
              const parsed = new Date(Date.UTC(year, month - 1, day));
              if (parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day) {
                valStr = parsed.toISOString().slice(0, 10);
              }
            }
          }
        }

        if (col.type === 'number') {
          const num = Number(valStr.replace(/[^0-9.-]/g, ''));
          data[col.key] = isNaN(num) ? 0 : num;
        } else {
          data[col.key] = valStr;
        }
      });

      // 1. Required Fields Check
      targetColumns.forEach(col => {
        if (col.required) {
          const val = data[col.key];
          if (!val || String(val).trim() === '') {
            errors[col.key] = `${col.label} is required and cannot be empty.`;
          }
        }
      });

      // 2. Identifier uniqueness & format checks
      if (entityType === 'students') {
        const admNo = String(data.admissionNo || '').trim().toLowerCase();
        if (admNo) {
          if (seenIdsInFile.has(admNo)) {
            errors.admissionNo = `Duplicate Admission No '${data.admissionNo}' within this upload file.`;
          } else {
            seenIdsInFile.add(admNo);
          }

          if (existingDbIds.has(admNo)) {
            warnings.admissionNo = `Admission No '${data.admissionNo}' already exists in database (will be updated if Upsert is active).`;
          }
        }

        // Phone check
        const phone = String(data.parentPhone || '').replace(/[^0-9]/g, '');
        if (data.parentPhone && phone.length !== 10) {
          errors.parentPhone = `Phone number must be exactly 10 digits (got '${data.parentPhone}').`;
        }

        // Class validation
        const classGrade = String(data.classGrade || '').trim().toLowerCase();
        if (classGrade && !existingClassNames.has(classGrade)) {
          warnings.classGrade = `Class '${data.classGrade}' does not exist in school yet (will be auto-created).`;
        }
      } else {
        const empId = String(data.empId || '').trim().toLowerCase();
        if (empId) {
          if (seenIdsInFile.has(empId)) {
            errors.empId = `Duplicate Employee ID '${data.empId}' within this upload file.`;
          } else {
            seenIdsInFile.add(empId);
          }

          if (existingDbIds.has(empId)) {
            warnings.empId = `Emp ID '${data.empId}' already exists in database (will be updated if Upsert is active).`;
          }
        }

        // Phone check
        const phone = String(data.phone || '').replace(/[^0-9]/g, '');
        if (data.phone && phone.length !== 10) {
          errors.phone = `Phone number must be exactly 10 digits (got '${data.phone}').`;
        }
      }

      // 3. Email format regex check
      const emailField = entityType === 'students' ? 'parentEmail' : 'email';
      const emailVal = String(data[emailField] || '').trim();
      if (emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) {
        errors[emailField] = `Invalid email address format ('${emailVal}').`;
      }

      // 4. Date format check
      if (data.dob) {
        const dobStr = String(data.dob).trim();
        const dateParsed = /^\d{4}-\d{2}-\d{2}$/.test(dobStr) ? new Date(`${dobStr}T00:00:00.000Z`) : new Date('invalid');
        if (Number.isNaN(dateParsed.getTime()) || dateParsed.toISOString().slice(0, 10) !== dobStr) {
          errors.dob = `Invalid Date of Birth. Use YYYY-MM-DD, DD/MM/YYYY, or a valid Excel date cell.`;
        }
      }

      return {
        rowNumber: idx + 1,
        data,
        errors,
        warnings,
        isValid: Object.keys(errors).length === 0
      };
    });
  };

  // Handle file upload (CSV or Excel)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedFileName(file.name);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, { defval: '' });

      if (jsonRows.length === 0) {
        alert('Uploaded file contains no data rows.');
        return;
      }

      const detectedHeaders = Object.keys(jsonRows[0]);
      setRawHeaders(detectedHeaders);
      setRawRows(jsonRows);

      const mapping = autoMapHeaders(detectedHeaders, columns);
      setColumnMapping(mapping);

      const validated = validateRows(jsonRows, mapping, columns, entity);
      setValidatedRows(validated);

      setStep(3); // Proceed to Column Mapping Step
    } catch (err: any) {
      alert(`Failed to parse file: ${err?.message || 'Unknown error'}`);
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  // Download official sample templates
  const handleDownloadTemplate = (format: 'xlsx' | 'csv') => {
    const sampleRows = entity === 'students'
      ? [
          {
            'Admission Number': 'TV-2026-0105',
            'First Name': 'Aarav',
            'Last Name': 'Sharma',
            'Class / Grade': 'Grade 10',
            'Section': 'A',
            'Roll Number': '10A-05',
            'Gender': 'Male',
            'Date of Birth': '2011-05-15',
            'Father / Guardian Name': 'Rajesh Sharma',
            'Guardian Phone Number': '9876543210',
            'Guardian Email': 'rajesh.sharma@example.com',
            'Aadhaar / National ID': '5678-1234-9012',
            'Blood Group': 'O+',
            'Residential Address': 'Flat 402, Oakwood Residency, Bengaluru',
            'Commute Type': 'Day Scholar (Bus)',
            'Scholar Status': 'Active'
          },
          {
            'Admission Number': 'TV-2026-0106',
            'First Name': 'Ananya',
            'Last Name': 'Iyer',
            'Class / Grade': 'Grade 10',
            'Section': 'B',
            'Roll Number': '10B-02',
            'Gender': 'Female',
            'Date of Birth': '2011-08-22',
            'Father / Guardian Name': 'Venkat Iyer',
            'Guardian Phone Number': '9845011990',
            'Guardian Email': 'venkat.iyer@example.com',
            'Aadhaar / National ID': '4092-8819-0105',
            'Blood Group': 'B+',
            'Residential Address': 'Plot 12, Indiranagar 1st Stage, Bengaluru',
            'Commute Type': 'Day Scholar (Own)',
            'Scholar Status': 'Active'
          }
        ]
      : [
          {
            'Employee ID': 'STF-2026-105',
            'Full Legal Name': 'Dr. Priya Nambiar',
            'Designation / Title': 'Senior PGT Mathematics',
            'Department': 'Mathematics & Computing',
            'Mobile Phone': '9845012345',
            'Email Address': 'priya.nambiar@teqverseschool.edu',
            'System Access Role': 'Teacher',
            'Basic Salary (₹)': '45000',
            'HRA (₹)': '12000',
            'Allowances (₹)': '8000',
            'Bank Account Number': '109201994825',
            'Bank IFSC Code': 'CNRB0002811',
            'PAN Number': 'ABCDE1234F',
            'Aadhaar Number': '4455-6677-8899',
            'Employment Status': 'Active'
          },
          {
            'Employee ID': 'STF-2026-106',
            'Full Legal Name': 'Rajeshwar Sen',
            'Designation / Title': 'Senior PGT Physics',
            'Department': 'Physics & Sciences',
            'Mobile Phone': '9840123456',
            'Email Address': 'rajeshwar.sen@school.edu',
            'System Access Role': 'Teacher',
            'Basic Salary (₹)': '42000',
            'HRA (₹)': '11000',
            'Allowances (₹)': '7000',
            'Bank Account Number': '109201994826',
            'Bank IFSC Code': 'HDFC0001024',
            'PAN Number': 'ABCDE5678G',
            'Aadhaar Number': '5566-7788-9900',
            'Employment Status': 'Active'
          }
        ];

    const filename = `TEQVERSE_${entity === 'students' ? 'Students' : 'Staff'}_Template.${format}`;

    if (format === 'xlsx') {
      const ws = XLSX.utils.json_to_sheet(sampleRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Sample_Data');
      XLSX.writeFile(wb, filename);
    } else {
      const headers = Object.keys(sampleRows[0]);
      const csvContent = [
        headers.join(','),
        ...sampleRows.map(r => headers.map(h => `"${(r as any)[h] || ''}"`).join(','))
      ].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  // Re-run validation on mapping change
  const handleMappingChange = (fieldKey: string, newHeader: string) => {
    const updated = { ...columnMapping, [fieldKey]: newHeader };
    setColumnMapping(updated);
    const revalidated = validateRows(rawRows, updated, columns, entity);
    setValidatedRows(revalidated);
  };

  // In-place inline cell editing save
  const handleSaveCellEdit = (rowIdx: number, fieldKey: string) => {
    const updatedRaw = [...rawRows];
    const targetHeader = columnMapping[fieldKey];
    if (targetHeader) {
      updatedRaw[rowIdx][targetHeader] = cellEditValue;
    } else {
      updatedRaw[rowIdx][fieldKey] = cellEditValue;
    }
    setRawRows(updatedRaw);

    const revalidated = validateRows(updatedRaw, columnMapping, columns, entity);
    setValidatedRows(revalidated);
    setEditingCell(null);
  };

  // Auto sanitize common formats (strip non-digits from phone, trim whitespace)
  const handleAutoSanitize = () => {
    const sanitized = rawRows.map(row => {
      const next = { ...row };
      Object.keys(next).forEach(k => {
        if (typeof next[k] === 'string') {
          next[k] = next[k].trim();
        }
      });
      return next;
    });
    setRawRows(sanitized);
    const revalidated = validateRows(sanitized, columnMapping, columns, entity);
    setValidatedRows(revalidated);
  };

  // Persist imports through the authenticated API so records are shared across devices.
  const handleExecuteImport = async () => {
    const validItems = validatedRows.filter(r => r.isValid).map(r => r.data);
    if (validItems.length === 0) {
      alert('No valid rows available to import. Please rectify data errors first.');
      return;
    }

    if (!apiClient.getToken()) {
      alert('Your session has expired. Please sign in again before importing.');
      return;
    }

    const listResponse = entity === 'students'
      ? await apiClient.fetchStudents()
      : await apiClient.get<{ staff: any[] }>('/api/v1/staff');

    if (listResponse.status !== 200) {
      alert(listResponse.error || 'Could not load existing records from the server. Nothing was imported.');
      return;
    }

    const serverRecords: any[] = entity === 'students'
      ? (listResponse.data as any)?.students || []
      : (listResponse.data as any)?.staff || [];
    const keyFor = (item: any) => String(entity === 'students' ? item.admissionNo || item.admission_no : item.empId || item.emp_id || item.employeeCode || '').trim().toLowerCase();
    const existingByKey = new Map<string, any>();
    serverRecords.forEach(record => {
      const key = keyFor(record);
      if (key) existingByKey.set(key, record);
    });

    const conflicts = validItems.filter(item => existingByKey.has(keyFor(item)));
    if (importConflictStrategy === 'strict' && conflicts.length > 0) {
      alert(`Strict mode stopped the import: ${conflicts.length} record(s) already exist on the server. No records were changed.`);
      return;
    }

    let importedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    const failures: string[] = [];

    for (const item of validItems) {
      const key = keyFor(item);
      const existing = existingByKey.get(key);

      if (existing && importConflictStrategy === 'append_only') {
        skippedCount++;
        continue;
      }

      const payload = entity === 'students'
        ? {
            admissionNo: item.admissionNo,
            firstName: item.firstName,
            lastName: item.lastName,
            classGrade: item.classGrade,
            section: item.section || 'A',
            rollNo: item.rollNo || '',
            gender: item.gender || 'Other',
            dob: item.dob || null,
            fatherName: item.fatherName || '',
            parentName: item.fatherName || '',
            parentPhone: item.parentPhone || '',
            parentEmail: item.parentEmail || '',
            motherName: item.motherName || '',
            emergencyContact: item.parentPhone || '',
            address: item.address || '',
            bloodGroup: item.bloodGroup || '',
            commuteType: item.commuteType || 'Self',
            status: item.status || 'Active'
          }
        : {
            empId: item.empId,
            name: item.name,
            role: item.role || 'Teacher',
            designation: item.designation || 'Faculty',
            department: item.department || 'General',
            phone: item.phone || '',
            email: item.email || '',
            qualification: item.qualification || '',
            joiningDate: item.joiningDate || new Date().toISOString().slice(0, 10),
            salaryBasic: Number(item.salaryBasic) || 0,
            status: item.status || 'Active',
            provisionAccount: false
          };

      const response = existing
        ? await apiClient.put(
            entity === 'students'
              ? `/api/v1/students/${encodeURIComponent(String(existing.id))}`
              : `/api/v1/staff/${encodeURIComponent(String(existing.id))}`,
            payload
          )
        : await apiClient.post(
            entity === 'students' ? '/api/v1/students' : '/api/v1/staff',
            payload
          );

      const requestSucceeded = response.status >= 200 && response.status < 300;
      if (!requestSucceeded) {
        failedCount++;
        failures.push(`${key || '(missing identifier)'}: ${response.error || `HTTP ${response.status}`}`);
        continue;
      }

      if (existing) updatedCount++;
      else importedCount++;
    }

    if (importedCount + updatedCount > 0 && typeof window !== 'undefined') {
      // Each successful API mutation is authoritative and audited server-side.
      // Trigger the normal refresh without writing a fabricated local admin audit event.
      window.dispatchEvent(new CustomEvent('teqverse_force_cloud_sync'));
    }

    setExecutionStats({ imported: importedCount, updated: updatedCount, skipped: skippedCount, failed: failedCount });
    setStep(5);

    if (failures.length > 0) {
      alert(`Import finished with ${failedCount} failed row(s). The successful records were saved to the server.\n\n${failures.slice(0, 8).join('\n')}${failures.length > 8 ? '\n…and more. Export the validation report for details.' : ''}`);
    }
  };

  // Execute Export
  const handleExecuteExport = () => {
    let sourceList: any[] = entity === 'students' ? store.students : store.staff;

    // Apply filters
    if (entity === 'students') {
      if (exportFilterClass !== 'All') {
        sourceList = sourceList.filter(s => s.classGrade === exportFilterClass);
      }
      if (exportFilterStatus !== 'All') {
        sourceList = sourceList.filter(s => s.status === exportFilterStatus);
      }
    } else {
      if (exportFilterDept !== 'All') {
        sourceList = sourceList.filter(st => st.department === exportFilterDept);
      }
      if (exportFilterStatus !== 'All') {
        sourceList = sourceList.filter(st => st.status === exportFilterStatus);
      }
    }

    if (sourceList.length === 0) {
      alert('No records matched the selected export filter criteria.');
      return;
    }

    const colDefs = columns.filter(c => exportSelectedFields.includes(c.key));

    const exportRows = sourceList.map(item => {
      const row: Record<string, any> = {};
      colDefs.forEach(col => {
        row[col.label] = item[col.key] !== undefined && item[col.key] !== null ? item[col.key] : '';
      });
      return row;
    });

    const dateStr = new Date().toISOString().split('T')[0];
    const filename = `TEQVERSE_${entity === 'students' ? 'Students' : 'Staff'}_Export_${dateStr}.${exportFormat === 'excel' ? 'xlsx' : 'csv'}`;

    if (exportFormat === 'excel') {
      const ws = XLSX.utils.json_to_sheet(exportRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, `${entity === 'students' ? 'Students' : 'Staff'}_Data`);
      XLSX.writeFile(wb, filename);
    } else {
      const headers = colDefs.map(c => c.label);
      const csvLines = [
        headers.join(','),
        ...exportRows.map(r => headers.map(h => `"${String(r[h] || '').replace(/"/g, '""')}"`).join(','))
      ].join('\n');
      const blob = new Blob([csvLines], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }

    alert(`Successfully generated and downloaded ${sourceList.length} records to ${filename}!`);
    onClose();
  };

  const validRowsCount = validatedRows.filter(r => r.isValid).length;
  const invalidRowsCount = validatedRows.length - validRowsCount;
  const warningsCount = validatedRows.filter(r => Object.keys(r.warnings).length > 0).length;

  const filteredDisplayRows = validatedRows.filter(r => {
    if (validationFilter === 'ERRORS') return !r.isValid;
    if (validationFilter === 'VALID') return r.isValid;
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
      <div
        className={`w-full max-w-5xl max-h-[92vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden transition-colors ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Header with Guided Step Progress */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap bg-gradient-to-r from-sky-500/10 via-teal-500/5 to-indigo-500/10">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-sky-600 text-white shadow-xs">
                <FileSpreadsheet className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-lg font-black tracking-tight">
                  Guided CSV / Excel {flow === 'import' ? 'Import' : 'Export'} Wizard
                </h2>
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Bulk management for {entity === 'students' ? 'Students & Scholars' : 'Faculty & Staff HR'} with schema verification and data integrity rules.
                </p>
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Wizard Step Tracker */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 overflow-x-auto">
          <div className="flex items-center justify-between min-w-[550px]">
            {[
              { num: 1, label: 'Entity & Flow' },
              { num: 2, label: flow === 'import' ? 'Template & Upload' : 'Filter Scope' },
              { num: 3, label: flow === 'import' ? 'Column Mapping' : 'Field Checklist' },
              { num: 4, label: flow === 'import' ? 'Data Validation' : 'Download File' },
              { num: 5, label: 'Execution & Done' }
            ].map(s => {
              const isActive = step === s.num;
              const isPassed = step > s.num;
              return (
                <div key={s.num} className="flex items-center gap-2">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs transition-all ${
                      isActive
                        ? 'bg-sky-600 text-white ring-4 ring-sky-500/20'
                        : isPassed
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {isPassed ? <Check className="w-3.5 h-3.5" /> : s.num}
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      isActive
                        ? 'text-sky-600 dark:text-sky-400'
                        : isPassed
                        ? 'text-slate-700 dark:text-slate-300'
                        : 'text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    {s.label}
                  </span>
                  {s.num < 5 && <div className="w-8 h-0.5 bg-slate-200 dark:bg-slate-800 mx-1" />}
                </div>
              );
            })}
          </div>
        </div>

        {/* Main Content Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* STEP 1: ENTITY & FLOW SELECTION */}
          {step === 1 && (
            <div className="max-w-2xl mx-auto space-y-6 py-4">
              <div className="text-center space-y-1">
                <h3 className="text-lg font-black">Choose What You Want to Manage</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select whether you are importing or exporting, and choose the target directory.
                </p>
              </div>

              {/* Target Entity */}
              <div className="grid grid-cols-2 gap-4">
                <div
                  onClick={() => setEntity('students')}
                  className={`p-5 rounded-2xl border-2 cursor-pointer transition-all ${
                    entity === 'students'
                      ? 'border-sky-500 bg-sky-500/10 shadow-lg shadow-sky-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div className="p-2.5 rounded-xl bg-sky-600 text-white">
                      <Users className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm">Students &amp; Scholars</h4>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {store.students.length} current scholars
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Admission numbers, class &amp; section allotments, parent contacts, DOB, and transport details.
                  </p>
                </div>

                <div
                  onClick={() => setEntity('staff')}
                  className={`p-5 rounded-2xl border-2 cursor-pointer transition-all ${
                    entity === 'staff'
                      ? 'border-teal-500 bg-teal-500/10 shadow-lg shadow-teal-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div className="p-2.5 rounded-xl bg-teal-600 text-white">
                      <UserCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm">Faculty &amp; Staff HR</h4>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {store.staff.length} staff records
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Employee IDs, academic designations, department mappings, salary structures, and contacts.
                  </p>
                </div>
              </div>

              {/* Operation Direction */}
              <div className="grid grid-cols-2 gap-4">
                <div
                  onClick={() => setFlow('import')}
                  className={`p-5 rounded-2xl border-2 cursor-pointer transition-all ${
                    flow === 'import'
                      ? 'border-indigo-500 bg-indigo-500/10 shadow-lg shadow-indigo-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div className="p-2.5 rounded-xl bg-indigo-600 text-white">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm">Bulk Import (Upload)</h4>
                      <span className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
                        Excel (.xlsx) or CSV
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Upload spreadsheets with column auto-mapping and cell-by-cell data integrity validation.
                  </p>
                </div>

                <div
                  onClick={() => setFlow('export')}
                  className={`p-5 rounded-2xl border-2 cursor-pointer transition-all ${
                    flow === 'export'
                      ? 'border-emerald-500 bg-emerald-500/10 shadow-lg shadow-emerald-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div className="p-2.5 rounded-xl bg-emerald-600 text-white">
                      <Download className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-sm">Bulk Export (Download)</h4>
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                        Custom Roster
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Select custom fields, apply class/department filters, and generate styled Excel or CSV reports.
                  </p>
                </div>
              </div>

              <div className="flex justify-end pt-4">
                <button
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
                >
                  <span>Continue to Next Step</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: TEMPLATE & UPLOAD (IMPORT FLOW) */}
          {step === 2 && flow === 'import' && (
            <div className="max-w-2xl mx-auto space-y-6 py-2">
              <div className="p-4 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-start gap-3">
                <Info className="w-5 h-5 text-sky-500 flex-shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <h4 className="font-bold text-sky-800 dark:text-sky-300">
                    Step 1: Download Sample Template (Recommended)
                  </h4>
                  <p className="text-sky-700 dark:text-sky-400">
                    Use our pre-formatted template with valid sample records to ensure 100% data compatibility with Indian school board norms.
                  </p>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      onClick={() => handleDownloadTemplate('xlsx')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer shadow-xs"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Download Excel Template (.xlsx)</span>
                    </button>
                    <button
                      onClick={() => handleDownloadTemplate('csv')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold text-xs cursor-pointer shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download CSV Template (.csv)</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Upload Dropzone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-400 rounded-3xl p-10 text-center cursor-pointer transition-all bg-slate-50/50 dark:bg-slate-900/50 group"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv, .xlsx, .xls"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <div className="w-16 h-16 rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto mb-4 group-hover:scale-110 transition-transform">
                  <Upload className="w-8 h-8" />
                </div>
                <h4 className="font-black text-base">Click to Select or Drop Spreadsheet File</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Supports Microsoft Excel (.xlsx, .xls) and Comma-Separated Values (.csv) up to 50,000 rows.
                </p>
              </div>

              <div className="flex items-center justify-between pt-4">
                <button
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: GUIDED COLUMN MAPPING (IMPORT FLOW) */}
          {step === 3 && flow === 'import' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h3 className="text-base font-bold flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-sky-500" />
                    <span>Map Spreadsheet Columns to ERP Fields</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    File: <b className="text-slate-800 dark:text-slate-200">{uploadedFileName}</b> • Detected {rawRows.length} data rows and {rawHeaders.length} columns.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const mapping = autoMapHeaders(rawHeaders, columns);
                      setColumnMapping(mapping);
                      const reval = validateRows(rawRows, mapping, columns, entity);
                      setValidatedRows(reval);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reset Auto-Mapping</span>
                  </button>
                </div>
              </div>

              {/* Mapping Grid */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800/80 font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                      <th className="p-3">ERP Target Field</th>
                      <th className="p-3">Requirement</th>
                      <th className="p-3">Your Spreadsheet Column</th>
                      <th className="p-3">Sample Preview from File</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {columns.map(col => {
                      const currentMappedHeader = columnMapping[col.key];
                      const sampleVal = currentMappedHeader && rawRows[0] ? rawRows[0][currentMappedHeader] : '';
                      const isMapped = !!currentMappedHeader;

                      return (
                        <tr
                          key={col.key}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                            col.required && !isMapped ? 'bg-rose-500/5' : ''
                          }`}
                        >
                          <td className="p-3">
                            <div className="font-bold flex items-center gap-1.5">
                              <span>{col.label}</span>
                              {col.required && <span className="text-rose-500 font-bold">*</span>}
                            </div>
                            <div className="text-[10px] text-slate-400 font-normal">{col.description}</div>
                          </td>

                          <td className="p-3">
                            {col.required ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400">
                                Required
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                                Optional
                              </span>
                            )}
                          </td>

                          <td className="p-3">
                            <select
                              value={currentMappedHeader || ''}
                              onChange={e => handleMappingChange(col.key, e.target.value)}
                              className={`w-full max-w-xs py-1.5 px-2.5 rounded-xl border text-xs font-semibold outline-none ${
                                isMapped
                                  ? 'border-emerald-500/40 bg-emerald-500/5 text-slate-800 dark:text-slate-200'
                                  : col.required
                                  ? 'border-rose-400 bg-rose-500/5 text-rose-600'
                                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                              }`}
                            >
                              <option value="">-- Do Not Map / Skip --</option>
                              {rawHeaders.map(h => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="p-3 font-mono text-slate-500 truncate max-w-xs">
                            {sampleVal ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">{String(sampleVal)}</span>
                            ) : (
                              <span className="text-slate-400 italic">No value in row 1</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between pt-4">
                <button
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                <button
                  onClick={() => {
                    // Ensure all required fields mapped
                    const missingRequired = columns.filter(c => c.required && !columnMapping[c.key]);
                    if (missingRequired.length > 0) {
                      alert(`Please map all required columns before proceeding: ${missingRequired.map(c => c.label).join(', ')}`);
                      return;
                    }
                    setStep(4);
                  }}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
                >
                  <span>Proceed to Data Validation</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: DATA VALIDATION & CELL EDITING (IMPORT FLOW) */}
          {step === 4 && flow === 'import' && (
            <div className="space-y-5">
              {/* Validation Summary Stat Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40">
                  <div className="text-[11px] font-bold text-slate-500 uppercase">Total Rows</div>
                  <div className="text-xl font-black mt-0.5">{validatedRows.length}</div>
                </div>

                <div className="p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                  <div className="text-[11px] font-bold uppercase flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Ready to Import</span>
                  </div>
                  <div className="text-xl font-black mt-0.5">{validRowsCount}</div>
                </div>

                <div className="p-3.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400">
                  <div className="text-[11px] font-bold uppercase flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Invalid Rows (Errors)</span>
                  </div>
                  <div className="text-xl font-black mt-0.5">{invalidRowsCount}</div>
                </div>

                <div className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400">
                  <div className="text-[11px] font-bold uppercase flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Warnings</span>
                  </div>
                  <div className="text-xl font-black mt-0.5">{warningsCount}</div>
                </div>
              </div>

              {/* Filter & Conflict Strategy Toolbar */}
              <div className="flex items-center justify-between gap-4 flex-wrap text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-500 uppercase tracking-wider text-[11px]">View:</span>
                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 font-bold">
                    <button
                      onClick={() => setValidationFilter('ALL')}
                      className={`px-3 py-1 rounded-lg transition-all ${
                        validationFilter === 'ALL' ? 'bg-sky-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      All Rows ({validatedRows.length})
                    </button>
                    <button
                      onClick={() => setValidationFilter('ERRORS')}
                      className={`px-3 py-1 rounded-lg transition-all ${
                        validationFilter === 'ERRORS' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Errors Only ({invalidRowsCount})
                    </button>
                    <button
                      onClick={() => setValidationFilter('VALID')}
                      className={`px-3 py-1 rounded-lg transition-all ${
                        validationFilter === 'VALID' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Valid Only ({validRowsCount})
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={handleAutoSanitize}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold"
                    title="Trim whitespaces and sanitize text values"
                  >
                    <Wrench className="w-3.5 h-3.5 text-sky-500" />
                    <span>Auto-Sanitize Values</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-500">Conflict Action:</span>
                    <select
                      value={importConflictStrategy}
                      onChange={e => setImportConflictStrategy(e.target.value as any)}
                      className="py-1 px-2.5 rounded-lg border text-xs font-semibold bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                    >
                      <option value="upsert">Update Existing Records (Upsert)</option>
                      <option value="append_only">Skip Existing (New Only)</option>
                      <option value="strict">Strict (Fail on Any Conflict)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Data Table with In-Place Cell Editing */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto max-h-96">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                      <th className="p-2.5 w-12 text-center">Row</th>
                      <th className="p-2.5 w-20">Status</th>
                      {columns.slice(0, 6).map(col => (
                        <th key={col.key} className="p-2.5">{col.label}</th>
                      ))}
                      <th className="p-2.5">Validation Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredDisplayRows.slice(0, 50).map((row, rIdx) => {
                      const hasErr = !row.isValid;
                      return (
                        <tr
                          key={row.rowNumber}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                            hasErr ? 'bg-rose-500/5' : ''
                          }`}
                        >
                          <td className="p-2.5 font-mono text-center text-slate-400">{row.rowNumber}</td>
                          <td className="p-2.5">
                            {row.isValid ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                Valid
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400">
                                Error
                              </span>
                            )}
                          </td>

                          {columns.slice(0, 6).map(col => {
                            const val = row.data[col.key];
                            const cellError = row.errors[col.key];
                            const isEditing = editingCell?.rowIdx === row.rowNumber - 1 && editingCell?.fieldKey === col.key;

                            return (
                              <td
                                key={col.key}
                                onDoubleClick={() => {
                                  setEditingCell({ rowIdx: row.rowNumber - 1, fieldKey: col.key });
                                  setCellEditValue(String(val || ''));
                                }}
                                className={`p-2.5 truncate max-w-xs cursor-pointer ${
                                  cellError ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold' : ''
                                }`}
                                title={cellError || 'Double-click to edit cell directly'}
                              >
                                {isEditing ? (
                                  <input
                                    autoFocus
                                    type="text"
                                    value={cellEditValue}
                                    onChange={e => setCellEditValue(e.target.value)}
                                    onBlur={() => handleSaveCellEdit(row.rowNumber - 1, col.key)}
                                    onKeyDown={e => {
                                      if (e.key === 'Enter') handleSaveCellEdit(row.rowNumber - 1, col.key);
                                      if (e.key === 'Escape') setEditingCell(null);
                                    }}
                                    className="w-full p-1 text-xs border border-sky-500 bg-white dark:bg-slate-900 rounded outline-none"
                                  />
                                ) : (
                                  <span>{String(val || '—')}</span>
                                )}
                              </td>
                            );
                          })}

                          <td className="p-2.5 text-[11px]">
                            {Object.keys(row.errors).length > 0 ? (
                              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                {Object.values(row.errors).join('; ')}
                              </span>
                            ) : Object.keys(row.warnings).length > 0 ? (
                              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                {Object.values(row.warnings).join('; ')}
                              </span>
                            ) : (
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">Ready</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-between pt-4">
                <button
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Mapping</span>
                </button>

                <div className="flex items-center gap-3">
                  <button
                    onClick={handleExecuteImport}
                    disabled={validRowsCount === 0}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer transition-all"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {invalidRowsCount > 0
                        ? `Import ${validRowsCount} Valid Rows (Skip ${invalidRowsCount} Invalid)`
                        : `Import All ${validRowsCount} Rows`}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: EXECUTION SUMMARY (IMPORT FLOW) */}
          {step === 5 && executionStats && (
            <div className="max-w-md mx-auto text-center space-y-5 py-6">
              <div className="w-16 h-16 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/20">
                <CheckCircle2 className="w-10 h-10" />
              </div>

              <div className="space-y-1">
                <h3 className="text-xl font-black">Data Import Processing Finished</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  The {entity === 'students' ? 'scholar directory' : 'faculty staff records'} have been updated and validated.
                </p>
              </div>

              <div className="grid grid-cols-4 gap-2 bg-slate-50 dark:bg-slate-950 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Created</div>
                  <div className="text-lg font-black text-emerald-600">{executionStats.imported}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Updated</div>
                  <div className="text-lg font-black text-sky-600">{executionStats.updated}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Skipped</div>
                  <div className="text-lg font-black text-slate-400">{executionStats.skipped}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Failed</div>
                  <div className="text-lg font-black text-rose-600">{executionStats.failed}</div>
                </div>
              </div>

              <div className="pt-4">
                <button
                  onClick={onClose}
                  className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer"
                >
                  Done &amp; Close Wizard
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: EXPORT FILTER SCOPE (EXPORT FLOW) */}
          {step === 2 && flow === 'export' && (
            <div className="max-w-xl mx-auto space-y-6 py-2">
              <div className="text-center space-y-1">
                <h3 className="text-base font-bold">Configure Export Filters &amp; Scope</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Filter which {entity === 'students' ? 'scholars' : 'staff members'} will be included in the exported spreadsheet.
                </p>
              </div>

              <div className="space-y-4 bg-slate-50 dark:bg-slate-950/40 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs">
                {entity === 'students' ? (
                  <>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Class / Grade Filter:
                      </label>
                      <select
                        value={exportFilterClass}
                        onChange={e => setExportFilterClass(e.target.value)}
                        className="w-full p-2 rounded-xl border bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                      >
                        <option value="All">All Classes ({store.students.length} scholars)</option>
                        {store.classes.map(c => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Enrollment Status Filter:
                      </label>
                      <select
                        value={exportFilterStatus}
                        onChange={e => setExportFilterStatus(e.target.value)}
                        className="w-full p-2 rounded-xl border bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                      >
                        <option value="All">All Statuses (Active, Inactive, TC Issued)</option>
                        <option value="Active">Active Scholars Only</option>
                        <option value="TC Issued">TC Issued</option>
                        <option value="Graduated">Graduated Alumni</option>
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Department Filter:
                      </label>
                      <select
                        value={exportFilterDept}
                        onChange={e => setExportFilterDept(e.target.value)}
                        className="w-full p-2 rounded-xl border bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                      >
                        <option value="All">All Departments ({store.staff.length} staff)</option>
                        {Array.from(new Set(store.staff.map(s => s.department))).map(d => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="font-bold text-slate-600 dark:text-slate-300 block mb-1">
                        Employment Status:
                      </label>
                      <select
                        value={exportFilterStatus}
                        onChange={e => setExportFilterStatus(e.target.value)}
                        className="w-full p-2 rounded-xl border bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
                      >
                        <option value="All">All Statuses</option>
                        <option value="Active">Active Faculty Only</option>
                        <option value="On Leave">On Leave</option>
                        <option value="Resigned">Resigned</option>
                      </select>
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center justify-between pt-4">
                <button
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                <button
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer"
                >
                  <span>Next: Select Fields</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: EXPORT FIELD CHECKLIST (EXPORT FLOW) */}
          {step === 3 && flow === 'export' && (
            <div className="max-w-2xl mx-auto space-y-6 py-2">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold">Choose Columns to Export</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Check the fields you want to appear in the exported spreadsheet.
                  </p>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <button
                    onClick={() => setExportSelectedFields(columns.map(c => c.key))}
                    className="text-sky-600 font-bold hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <span>•</span>
                  <button
                    onClick={() => setExportSelectedFields(columns.filter(c => c.required).map(c => c.key))}
                    className="text-slate-500 font-medium hover:underline cursor-pointer"
                  >
                    Required Only
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 max-h-80 overflow-y-auto">
                {columns.map(col => {
                  const isChecked = exportSelectedFields.includes(col.key);
                  return (
                    <label
                      key={col.key}
                      className={`flex items-center gap-2.5 p-2 rounded-xl border cursor-pointer transition-colors ${
                        isChecked
                          ? 'border-sky-500/40 bg-sky-500/5'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={e => {
                          if (e.target.checked) {
                            setExportSelectedFields([...exportSelectedFields, col.key]);
                          } else {
                            setExportSelectedFields(exportSelectedFields.filter(k => k !== col.key));
                          }
                        }}
                        className="rounded text-sky-600 focus:ring-sky-500"
                      />
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{col.label}</span>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-4">
                <button
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                <button
                  onClick={() => {
                    if (exportSelectedFields.length === 0) {
                      alert('Please select at least 1 column to export.');
                      return;
                    }
                    setStep(4);
                  }}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer"
                >
                  <span>Next: Choose Format</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: EXPORT FORMAT & DOWNLOAD (EXPORT FLOW) */}
          {step === 4 && flow === 'export' && (
            <div className="max-w-md mx-auto space-y-6 py-4 text-center">
              <div className="space-y-1">
                <h3 className="text-base font-bold">Choose Export Format &amp; Download</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select between Excel workbook or Comma-Separated Values file.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div
                  onClick={() => setExportFormat('excel')}
                  className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                    exportFormat === 'excel'
                      ? 'border-emerald-500 bg-emerald-500/10 shadow-md'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <FileSpreadsheet className="w-8 h-8 mx-auto text-emerald-600 mb-2" />
                  <div className="font-bold text-xs">Microsoft Excel</div>
                  <span className="text-[10px] text-slate-400 font-mono">.xlsx</span>
                </div>

                <div
                  onClick={() => setExportFormat('csv')}
                  className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                    exportFormat === 'csv'
                      ? 'border-sky-500 bg-sky-500/10 shadow-md'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <FileText className="w-8 h-8 mx-auto text-sky-600 mb-2" />
                  <div className="font-bold text-xs">CSV Text File</div>
                  <span className="text-[10px] text-slate-400 font-mono">.csv</span>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-between">
                <button
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-slate-600 dark:text-slate-400 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back</span>
                </button>

                <button
                  onClick={handleExecuteExport}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Generate &amp; Download File</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
