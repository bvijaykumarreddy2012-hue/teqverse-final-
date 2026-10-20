import { SchoolStoreData, Student, TeacherStaff, FeePayment, Book, InventoryItem } from '../types';
import * as XLSX from 'xlsx';

export type ImportModule = 'students' | 'staff' | 'payments' | 'books' | 'inventory';

export interface FieldDefinition {
  key: string;
  label: string;
  required: boolean;
  type: 'string' | 'number' | 'date' | 'boolean' | 'enum';
  enumValues?: string[];
  description: string;
  sampleValue: string | number;
  aliases: string[]; // For auto-mapping detected CSV columns
}

export interface ModuleSchema {
  id: ImportModule;
  title: string;
  singular: string;
  description: string;
  uniqueKey: string;
  fields: FieldDefinition[];
}

export const MODULE_SCHEMAS: Record<ImportModule, ModuleSchema> = {
  students: {
    id: 'students',
    title: 'Students & Scholars Directory',
    singular: 'Student',
    description: 'Student admissions, demographic profiles, academic grades, and guardian contacts.',
    uniqueKey: 'admissionNo',
    fields: [
      {
        key: 'admissionNo',
        label: 'Admission Number',
        required: true,
        type: 'string',
        description: 'Unique school admission or registration ID (e.g. TV-2026-0105)',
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
        aliases: ['lastname', 'last_name', 'lname', 'last name', 'surname', 'family name']
      },
      {
        key: 'classGrade',
        label: 'Class / Grade',
        required: true,
        type: 'string',
        description: 'Assigned standard or grade (e.g. Grade 10, Grade 9, LKG)',
        sampleValue: 'Grade 10',
        aliases: ['classgrade', 'class_grade', 'grade', 'class', 'standard', 'standard_grade']
      },
      {
        key: 'section',
        label: 'Section',
        required: true,
        type: 'string',
        description: 'Section division (A, B, C, etc.)',
        sampleValue: 'A',
        aliases: ['section', 'sec', 'division', 'classroom']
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
        description: 'Gender identity (Male, Female, Other)',
        sampleValue: 'Male',
        aliases: ['gender', 'sex']
      },
      {
        key: 'dob',
        label: 'Date of Birth',
        required: true,
        type: 'date',
        description: 'Date of birth in YYYY-MM-DD format',
        sampleValue: '2011-05-15',
        aliases: ['dob', 'date_of_birth', 'birthdate', 'birth_date', 'date of birth']
      },
      {
        key: 'fatherName',
        label: 'Father / Guardian Name',
        required: true,
        type: 'string',
        description: 'Primary guardian or father name',
        sampleValue: 'Rajesh Sharma',
        aliases: ['fathername', 'father_name', 'guardian_name', 'father name', 'parent_name']
      },
      {
        key: 'parentPhone',
        label: 'Guardian Phone Number',
        required: true,
        type: 'string',
        description: '10-digit mobile contact number',
        sampleValue: '9876543210',
        aliases: ['parentphone', 'parent_phone', 'fatherphone', 'father_phone', 'guardian_phone', 'phone', 'mobile', 'contact_number', 'parent_phone']
      },
      {
        key: 'motherName',
        label: 'Mother Name',
        required: false,
        type: 'string',
        description: 'Mother legal name',
        sampleValue: 'Sunita Sharma',
        aliases: ['mothername', 'mother_name', 'mother name']
      },
      {
        key: 'parentEmail',
        label: 'Guardian Email Address',
        required: false,
        type: 'string',
        description: 'Guardian email address',
        sampleValue: 'rajesh.sharma@example.com',
        aliases: ['parentemail', 'parent_email', 'email', 'email_address', 'guardian_email']
      },
      {
        key: 'address',
        label: 'Residential Address',
        required: false,
        type: 'string',
        description: 'Street address, city, and pincode',
        sampleValue: 'Flat 402, Green Glen Layout, Bellandur, Bengaluru',
        aliases: ['address', 'residential_address', 'home_address', 'city']
      },
      {
        key: 'bloodGroup',
        label: 'Blood Group',
        required: false,
        type: 'string',
        description: 'Blood group (A+, B+, O+, AB+, etc.)',
        sampleValue: 'O+',
        aliases: ['bloodgroup', 'blood_group', 'blood group', 'blood']
      },
      {
        key: 'status',
        label: 'Admission Status',
        required: false,
        type: 'enum',
        enumValues: ['Active', 'Inactive', 'Transferred', 'TC Issued', 'Graduated'],
        description: 'Current status (Active, Inactive, Graduated)',
        sampleValue: 'Active',
        aliases: ['status', 'student_status', 'state']
      },
      {
        key: 'transportOpted',
        label: 'Transport Opted',
        required: false,
        type: 'boolean',
        description: 'School bus service required (true/false)',
        sampleValue: 'true',
        aliases: ['transportopted', 'transport_opted', 'bus_opted', 'bus', 'transport']
      }
    ]
  },

  staff: {
    id: 'staff',
    title: 'Staff & Faculty HR Records',
    singular: 'Staff Member',
    description: 'Teachers, administrative staff, and school operations personnel.',
    uniqueKey: 'empId',
    fields: [
      {
        key: 'empId',
        label: 'Employee ID',
        required: true,
        type: 'string',
        description: 'Employee ID code (e.g. STF-2026-101)',
        sampleValue: 'STF-2026-101',
        aliases: ['empid', 'emp_id', 'staffid', 'staff_id', 'employee_id', 'staff id']
      },
      {
        key: 'name',
        label: 'Full Name',
        required: true,
        type: 'string',
        description: 'Employee full legal name',
        sampleValue: 'Dr. Priya Nambiar',
        aliases: ['name', 'fullname', 'full_name', 'employee_name', 'staff_name', 'full name']
      },
      {
        key: 'designation',
        label: 'Designation / Title',
        required: true,
        type: 'string',
        description: 'Role designation (Senior PGT Mathematics, Accountant, etc.)',
        sampleValue: 'Senior PGT Mathematics',
        aliases: ['designation', 'role', 'title', 'job_title', 'position']
      },
      {
        key: 'department',
        label: 'Department',
        required: true,
        type: 'string',
        description: 'Academic or Operations Department',
        sampleValue: 'Science & Mathematics',
        aliases: ['department', 'dept', 'division']
      },
      {
        key: 'phone',
        label: 'Contact Phone',
        required: true,
        type: 'string',
        description: 'Mobile phone number',
        sampleValue: '9845012345',
        aliases: ['phone', 'mobile', 'contact', 'phone_number', 'contact_number']
      },
      {
        key: 'email',
        label: 'Email Address',
        required: true,
        type: 'string',
        description: 'Official or personal email address',
        sampleValue: 'priya.nambiar@teqverseschool.edu',
        aliases: ['email', 'email_address', 'mail']
      },
      {
        key: 'qualification',
        label: 'Educational Qualification',
        required: false,
        type: 'string',
        description: 'Highest degree obtained (M.Sc, B.Ed, Ph.D)',
        sampleValue: 'M.Sc (Maths), B.Ed',
        aliases: ['qualification', 'degree', 'education']
      },
      {
        key: 'joiningDate',
        label: 'Date of Joining',
        required: false,
        type: 'date',
        description: 'Joining date in YYYY-MM-DD format',
        sampleValue: '2021-06-01',
        aliases: ['joiningdate', 'joining_date', 'date_of_joining', 'join_date']
      },
      {
        key: 'salaryBasic',
        label: 'Monthly Basic Salary (INR)',
        required: false,
        type: 'number',
        description: 'Monthly basic salary figure',
        sampleValue: 45000,
        aliases: ['salarybasic', 'salary_basic', 'salary', 'gross_salary', 'pay', 'monthly_salary']
      },
      {
        key: 'status',
        label: 'Employment Status',
        required: false,
        type: 'enum',
        enumValues: ['Active', 'On Leave', 'Resigned'],
        description: 'Status (Active, On Leave, Resigned)',
        sampleValue: 'Active',
        aliases: ['status', 'employment_status', 'state']
      }
    ]
  },

  payments: {
    id: 'payments',
    title: 'Fee Payments & Collections Ledger',
    singular: 'Payment',
    description: 'Tuition and institutional fee collection records with invoice receipts.',
    uniqueKey: 'receiptNo',
    fields: [
      {
        key: 'receiptNo',
        label: 'Receipt Number',
        required: true,
        type: 'string',
        description: 'Unique fee receipt reference (e.g. REC-2026-0501)',
        sampleValue: 'REC-2026-0501',
        aliases: ['receiptno', 'receipt_no', 'invoice_no', 'receipt number', 'bill_no']
      },
      {
        key: 'admissionNo',
        label: 'Student Admission No',
        required: true,
        type: 'string',
        description: 'Scholar admission number',
        sampleValue: 'TV-2026-0101',
        aliases: ['admissionno', 'admission_no', 'adm_no', 'student_id', 'student_admission_no']
      },
      {
        key: 'studentName',
        label: 'Student Name',
        required: true,
        type: 'string',
        description: 'Name of the enrolled student',
        sampleValue: 'Aarav Sharma',
        aliases: ['studentname', 'student_name', 'name', 'scholar_name']
      },
      {
        key: 'paidAmount',
        label: 'Paid Amount (INR)',
        required: true,
        type: 'number',
        description: 'Total fee amount collected in INR',
        sampleValue: 35000,
        aliases: ['paidamount', 'paid_amount', 'amount', 'fee_amount', 'total_amount', 'fee']
      },
      {
        key: 'date',
        label: 'Payment Date',
        required: true,
        type: 'date',
        description: 'Date payment was received (YYYY-MM-DD)',
        sampleValue: '2026-09-20',
        aliases: ['date', 'paymentdate', 'payment_date', 'paid_on', 'transaction_date']
      },
      {
        key: 'paymentMode',
        label: 'Payment Mode',
        required: true,
        type: 'enum',
        enumValues: ['UPI / QR', 'Cash', 'Net Banking', 'Cheque', 'Card'],
        description: 'Method of payment',
        sampleValue: 'UPI / QR',
        aliases: ['paymentmode', 'payment_mode', 'mode', 'method', 'pay_type']
      },
      {
        key: 'feeHead',
        label: 'Fee Head Description',
        required: false,
        type: 'string',
        description: 'Fee category (Tuition & Development Fee, Transport Fee, Lab Fee)',
        sampleValue: 'Tuition & Development Fee (Term 1)',
        aliases: ['feehead', 'fee_head', 'term', 'quarter', 'installment', 'category']
      },
      {
        key: 'status',
        label: 'Payment Status',
        required: false,
        type: 'enum',
        enumValues: ['Paid', 'Partial', 'Pending'],
        description: 'Transaction status',
        sampleValue: 'Paid',
        aliases: ['status', 'payment_status', 'state']
      }
    ]
  },

  books: {
    id: 'books',
    title: 'Central Library Catalog',
    singular: 'Book Title',
    description: 'Library book registry, ISBN catalog, author info, and circulation copies.',
    uniqueKey: 'isbn',
    fields: [
      {
        key: 'isbn',
        label: 'ISBN / Book Code',
        required: true,
        type: 'string',
        description: 'Unique ISBN or catalog accession code',
        sampleValue: '978-0134685991',
        aliases: ['isbn', 'book_code', 'accession_no', 'code', 'book_id']
      },
      {
        key: 'title',
        label: 'Book Title',
        required: true,
        type: 'string',
        description: 'Full title of the publication',
        sampleValue: 'Concepts of Modern Physics (CBSE Reference)',
        aliases: ['title', 'book_title', 'name', 'publication_title']
      },
      {
        key: 'author',
        label: 'Author(s)',
        required: true,
        type: 'string',
        description: 'Book author or editor name(s)',
        sampleValue: 'Dr. Arthur Beiser',
        aliases: ['author', 'authors', 'written_by', 'writer']
      },
      {
        key: 'category',
        label: 'Category / Subject',
        required: true,
        type: 'string',
        description: 'Genre or subject category',
        sampleValue: 'Science & Physics',
        aliases: ['category', 'genre', 'subject', 'department']
      },
      {
        key: 'totalCopies',
        label: 'Total Copies in Stock',
        required: true,
        type: 'number',
        description: 'Total physical copies owned by library',
        sampleValue: 20,
        aliases: ['totalcopies', 'total_copies', 'copies', 'quantity', 'stock']
      },
      {
        key: 'availableCopies',
        label: 'Available Copies',
        required: false,
        type: 'number',
        description: 'Currently available on shelves',
        sampleValue: 18,
        aliases: ['availablecopies', 'available_copies', 'in_stock', 'available']
      },
      {
        key: 'publisher',
        label: 'Publisher',
        required: false,
        type: 'string',
        description: 'Publishing house name',
        sampleValue: 'McGraw Hill Education',
        aliases: ['publisher', 'publication', 'press']
      }
    ]
  },

  inventory: {
    id: 'inventory',
    title: 'Campus Assets & Lab Inventory',
    singular: 'Inventory Item',
    description: 'School physical equipment, lab supplies, sports gear, and IT hardware.',
    uniqueKey: 'itemCode',
    fields: [
      {
        key: 'itemCode',
        label: 'Asset / Item Code',
        required: true,
        type: 'string',
        description: 'Unique asset tag or inventory code',
        sampleValue: 'INV-IT-0042',
        aliases: ['itemcode', 'item_code', 'asset_code', 'asset_id', 'code', 'barcode']
      },
      {
        key: 'name',
        label: 'Item Name',
        required: true,
        type: 'string',
        description: 'Asset or consumable supply name',
        sampleValue: 'Dell OptiPlex Core i7 Desktop',
        aliases: ['name', 'item_name', 'asset_name', 'description', 'title']
      },
      {
        key: 'category',
        label: 'Asset Category',
        required: true,
        type: 'enum',
        enumValues: ['Stationery', 'Sports', 'Science Lab', 'Computer Lab', 'Furniture', 'Uniform'],
        description: 'Category (Computer Lab, Science Lab, Sports, Furniture, Stationery)',
        sampleValue: 'Computer Lab',
        aliases: ['category', 'type', 'dept', 'department']
      },
      {
        key: 'totalQuantity',
        label: 'Total Quantity',
        required: true,
        type: 'number',
        description: 'Total quantity in stock',
        sampleValue: 35,
        aliases: ['totalquantity', 'total_quantity', 'quantity', 'qty', 'count', 'units']
      },
      {
        key: 'unit',
        label: 'Unit of Measure',
        required: false,
        type: 'string',
        description: 'Unit (Units, Sets, Boxes, Pairs)',
        sampleValue: 'Units',
        aliases: ['unit', 'uom', 'unit_of_measure']
      },
      {
        key: 'supplier',
        label: 'Supplier / Vendor',
        required: false,
        type: 'string',
        description: 'Vendor or equipment supplier name',
        sampleValue: 'Dell Enterprise Solutions',
        aliases: ['supplier', 'vendor', 'dealer', 'purchased_from']
      },
      {
        key: 'reorderLevel',
        label: 'Reorder Level Threshold',
        required: false,
        type: 'number',
        description: 'Minimum stock alert threshold',
        sampleValue: 5,
        aliases: ['reorderlevel', 'reorder_level', 'threshold', 'min_stock']
      }
    ]
  }
};

/**
 * Generate CSV template string with headers and 2 sample rows
 */
export function generateCsvTemplate(moduleKey: ImportModule): string {
  const schema = MODULE_SCHEMAS[moduleKey];
  if (!schema) return '';

  const headers = schema.fields.map(f => f.key);
  const row1 = schema.fields.map(f => {
    const val = f.sampleValue !== undefined ? String(f.sampleValue) : '';
    return val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val;
  });

  // Second row with slightly altered sample
  const row2 = schema.fields.map(f => {
    if (f.key === 'admissionNo') return 'TV-2026-0106';
    if (f.key === 'empId') return 'STF-2026-102';
    if (f.key === 'receiptNo') return 'REC-2026-0502';
    if (f.key === 'isbn') return '978-0131103627';
    if (f.key === 'itemCode') return 'INV-IT-0043';
    if (f.key === 'firstName') return 'Diya';
    if (f.key === 'lastName') return 'Kulkarni';
    if (f.key === 'name') return 'Rameshwar Reddy';
    if (f.key === 'studentName') return 'Diya Kulkarni';
    if (f.key === 'gender') return 'Female';
    if (f.key === 'rollNo') return '10A-06';
    if (f.key === 'paidAmount') return '42000';
    if (f.key === 'totalQuantity') return '15';
    const val = f.sampleValue !== undefined ? String(f.sampleValue) : '';
    return val.includes(',') || val.includes('"') ? `"${val.replace(/"/g, '""')}"` : val;
  });

  return [headers.join(','), row1.join(','), row2.join(',')].join('\n');
}

/**
 * Generate JSON template string
 */
export function generateJsonTemplate(moduleKey: ImportModule): string {
  const schema = MODULE_SCHEMAS[moduleKey];
  if (!schema) return '[]';

  const record1: Record<string, any> = {};
  const record2: Record<string, any> = {};

  schema.fields.forEach(f => {
    record1[f.key] = f.sampleValue;
    if (f.key === 'admissionNo') record2[f.key] = 'TV-2026-0106';
    else if (f.key === 'firstName') record2[f.key] = 'Diya';
    else if (f.key === 'lastName') record2[f.key] = 'Kulkarni';
    else if (f.key === 'gender') record2[f.key] = 'Female';
    else record2[f.key] = f.sampleValue;
  });

  return JSON.stringify([record1, record2], null, 2);
}

/**
 * Robust CSV line tokenizer that handles quotes, escaped quotes, and commas
 */
export function parseCsvLines(csvText: string): string[][] {
  const lines: string[][] = [];
  const rows = csvText.split(/\r?\n/);

  for (let rawRow of rows) {
    if (!rawRow.trim()) continue;

    const row: string[] = [];
    let insideQuotes = false;
    let currentField = '';

    for (let i = 0; i < rawRow.length; i++) {
      const char = rawRow[i];
      const nextChar = rawRow[i + 1];

      if (char === '"') {
        if (insideQuotes && nextChar === '"') {
          currentField += '"';
          i++; // skip escaped quote
        } else {
          insideQuotes = !insideQuotes;
        }
      } else if (char === ',' && !insideQuotes) {
        row.push(currentField.trim());
        currentField = '';
      } else {
        currentField += char;
      }
    }
    row.push(currentField.trim());
    lines.push(row);
  }

  return lines;
}

export interface ParsedImportRow {
  index: number;
  data: Record<string, any>;
  isValid: boolean;
  missingRequiredFields: string[];
  warnings: string[];
}

export interface ParseResult {
  headers: string[];
  columnMapping: Record<string, string>; // csvHeader -> schemaFieldKey
  rows: ParsedImportRow[];
  totalRows: number;
  validRowsCount: number;
  invalidRowsCount: number;
}

/**
 * Match detected CSV column headers to schema fields using known aliases
 */
export function autoMapHeaders(
  csvHeaders: string[],
  schema: ModuleSchema
): Record<string, string> {
  const mapping: Record<string, string> = {};

  csvHeaders.forEach(header => {
    const cleanHeader = header.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    let matchedField: string | null = null;

    for (const field of schema.fields) {
      const cleanKey = field.key.toLowerCase().replace(/[^a-z0-9]/g, '');
      const cleanLabel = field.label.toLowerCase().replace(/[^a-z0-9]/g, '');

      if (cleanHeader === cleanKey || cleanHeader === cleanLabel) {
        matchedField = field.key;
        break;
      }

      if (field.aliases.some(alias => alias.toLowerCase().replace(/[^a-z0-9]/g, '') === cleanHeader)) {
        matchedField = field.key;
        break;
      }
    }

    if (matchedField) {
      mapping[header] = matchedField;
    }
  });

  return mapping;
}

/**
 * Validate and transform raw records based on mapped schema fields
 */
export function validateAndTransformRecords(
  rawRows: Record<string, any>[],
  columnMapping: Record<string, string>,
  schema: ModuleSchema
): ParsedImportRow[] {
  const requiredFields = schema.fields.filter(f => f.required);

  return rawRows.map((rawRow, idx) => {
    const data: Record<string, any> = {};
    const missingRequired: string[] = [];
    const warnings: string[] = [];

    // Map columns
    Object.entries(columnMapping).forEach(([csvHeader, schemaKey]) => {
      if (schemaKey && rawRow[csvHeader] !== undefined) {
        let val = rawRow[csvHeader];
        const fieldDef = schema.fields.find(f => f.key === schemaKey);

        if (fieldDef) {
          if (fieldDef.type === 'number') {
            const num = Number(String(val).replace(/[^0-9.-]+/g, ''));
            val = isNaN(num) ? 0 : num;
          } else if (fieldDef.type === 'boolean') {
            const strVal = String(val).toLowerCase().trim();
            val = strVal === 'true' || strVal === '1' || strVal === 'yes' || strVal === 'y';
          } else {
            val = String(val).trim();
          }
        }
        data[schemaKey] = val;
      }
    });

    // Check required fields
    requiredFields.forEach(req => {
      const val = data[req.key];
      if (val === undefined || val === null || val === '') {
        missingRequired.push(req.label);
      }
    });

    // Auto-generate missing unique keys if format allows
    if (!data[schema.uniqueKey] && schema.id === 'students') {
      data.admissionNo = `TV-2026-IMP${String(idx + 1).padStart(3, '0')}`;
    }

    const isValid = missingRequired.length === 0;

    return {
      index: idx + 1,
      data,
      isValid,
      missingRequiredFields: missingRequired,
      warnings
    };
  });
}

/**
 * Convert store collection into formatted CSV string for export
 */
export function exportCollectionToCsv(
  moduleKey: ImportModule,
  items: any[],
  selectedFieldKeys?: string[],
  customFilename?: string
): string {
  const schema = MODULE_SCHEMAS[moduleKey];
  if (!schema || !items || items.length === 0) return '';

  const fieldsToExport = selectedFieldKeys && selectedFieldKeys.length > 0
    ? schema.fields.filter(f => selectedFieldKeys.includes(f.key))
    : schema.fields;

  const headerRow = fieldsToExport.map(f => `"${f.label.replace(/"/g, '""')}"`).join(',');

  const dataRows = items.map(item => {
    return fieldsToExport
      .map(f => {
        const val = item[f.key];
        if (val === undefined || val === null) return '""';
        const strVal = String(val);
        return `"${strVal.replace(/"/g, '""')}"`;
      })
      .join(',');
  });

  const csvContent = '\uFEFF' + [headerRow, ...dataRows].join('\n');
  
  if (customFilename) {
    triggerFileDownload(csvContent, customFilename, 'text/csv;charset=utf-8;');
  }

  return csvContent;
}

/**
 * Export collection as real Excel (.xlsx) workbook with formatted headers and column widths
 */
export function exportCollectionToExcel(
  moduleKey: ImportModule,
  items: any[],
  selectedFieldKeys?: string[],
  customFilename?: string
): void {
  const schema = MODULE_SCHEMAS[moduleKey];
  if (!schema || !items || items.length === 0) return;

  const fieldsToExport = selectedFieldKeys && selectedFieldKeys.length > 0
    ? schema.fields.filter(f => selectedFieldKeys.includes(f.key))
    : schema.fields;

  // Build row objects with clean user-friendly labels
  const dataForExcel = items.map(item => {
    const rowObj: Record<string, any> = {};
    fieldsToExport.forEach(f => {
      let val = item[f.key];
      if (val === undefined || val === null) {
        val = '';
      }
      rowObj[f.label] = val;
    });
    return rowObj;
  });

  const worksheet = XLSX.utils.json_to_sheet(dataForExcel);

  // Auto-calculate column widths
  const colWidths = fieldsToExport.map(f => {
    const headerLen = f.label.length;
    let maxContentLen = headerLen;
    items.slice(0, 150).forEach(item => {
      const valStr = item[f.key] !== undefined && item[f.key] !== null ? String(item[f.key]) : '';
      if (valStr.length > maxContentLen) {
        maxContentLen = valStr.length;
      }
    });
    return { wch: Math.min(Math.max(maxContentLen + 3, 14), 50) };
  });

  worksheet['!cols'] = colWidths;

  const workbook = XLSX.utils.book_new();
  const sheetName = schema.title.replace(/[^a-zA-Z0-9 ]/g, '').slice(0, 31) || 'Records';
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  const dateStr = new Date().toISOString().split('T')[0];
  const filename = customFilename || `TEQVERSE_${schema.id}_records_${dateStr}.xlsx`;

  XLSX.writeFile(workbook, filename);
}

/**
 * Export Students Directory in either CSV or Excel format
 */
export function exportStudentsData(
  students: Student[],
  format: 'csv' | 'excel' = 'excel',
  selectedFieldKeys?: string[]
): void {
  const dateStr = new Date().toISOString().split('T')[0];
  if (format === 'excel') {
    exportCollectionToExcel('students', students, selectedFieldKeys, `TEQVERSE_Students_Directory_${dateStr}.xlsx`);
  } else {
    exportCollectionToCsv('students', students, selectedFieldKeys, `TEQVERSE_Students_Directory_${dateStr}.csv`);
  }
}

/**
 * Export Faculty & Staff Directory in either CSV or Excel format
 */
export function exportStaffData(
  staff: TeacherStaff[],
  format: 'csv' | 'excel' = 'excel',
  selectedFieldKeys?: string[]
): void {
  const dateStr = new Date().toISOString().split('T')[0];
  if (format === 'excel') {
    exportCollectionToExcel('staff', staff, selectedFieldKeys, `TEQVERSE_Staff_Faculty_Directory_${dateStr}.xlsx`);
  } else {
    exportCollectionToCsv('staff', staff, selectedFieldKeys, `TEQVERSE_Staff_Faculty_Directory_${dateStr}.csv`);
  }
}

/**
 * Export complete institutional multi-worksheet Excel workbook
 */
export function exportFullSchoolDataToExcel(store: SchoolStoreData): void {
  const workbook = XLSX.utils.book_new();
  const dateStr = new Date().toISOString().split('T')[0];

  const modules: { key: ImportModule; name: string; items: any[] }[] = [
    { key: 'students', name: 'Students Directory', items: store.students },
    { key: 'staff', name: 'Faculty & HR', items: store.staff },
    { key: 'payments', name: 'Fee Ledger', items: store.payments },
    { key: 'books', name: 'Library Catalog', items: store.books },
    { key: 'inventory', name: 'Campus Inventory', items: store.inventory }
  ];

  modules.forEach(mod => {
    const schema = MODULE_SCHEMAS[mod.key];
    if (mod.items && mod.items.length > 0) {
      const dataForExcel = mod.items.map(item => {
        const rowObj: Record<string, any> = {};
        schema.fields.forEach(f => {
          let val = item[f.key];
          if (val === undefined || val === null) val = '';
          rowObj[f.label] = val;
        });
        return rowObj;
      });

      const worksheet = XLSX.utils.json_to_sheet(dataForExcel);
      worksheet['!cols'] = schema.fields.map(f => ({ wch: Math.max(f.label.length + 3, 14) }));
      XLSX.utils.book_append_sheet(workbook, worksheet, mod.name);
    }
  });

  XLSX.writeFile(workbook, `TEQVERSE_Complete_School_Database_${dateStr}.xlsx`);
}

/**
 * Trigger browser file download
 */
export function triggerFileDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
