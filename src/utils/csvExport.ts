import { Student, FeePayment, TeacherStaff, AttendanceRecord } from '../types';

/**
 * Generic RFC-4180 compliant CSV Exporter
 * Converts any array of objects or table rows into a downloadable .csv file
 * Includes UTF-8 BOM (\uFEFF) for seamless Microsoft Excel & Google Sheets compatibility.
 */
export function exportToCsv<T extends Record<string, any>>(
  data: T[],
  filename: string,
  columnMapping?: Partial<Record<keyof T | string, string>>
): boolean {
  try {
    if (!data || data.length === 0) {
      console.warn('exportToCsv: No data rows available for export.');
      return false;
    }

    // Determine headers
    const sample = data[0];
    const rawKeys = Object.keys(sample) as (keyof T)[];

    // Format Header Row
    const headers = rawKeys.map(key => {
      const customLabel = columnMapping ? columnMapping[key as string] : undefined;
      return customLabel || String(key);
    });

    const escapeCsvCell = (val: any): string => {
      if (val === null || val === undefined) return '""';
      if (typeof val === 'object') {
        val = JSON.stringify(val);
      } else {
        val = String(val);
      }
      // Escape double quotes by doubling them
      const escaped = val.replace(/"/g, '""');
      // If cell contains commas, quotes, or newlines, wrap in double quotes
      if (escaped.includes(',') || escaped.includes('\n') || escaped.includes('\r') || escaped.includes('"')) {
        return `"${escaped}"`;
      }
      return `"${escaped}"`;
    };

    const headerLine = headers.map(h => escapeCsvCell(h)).join(',');

    const dataLines = data.map(row => {
      return rawKeys
        .map(key => {
          const val = row[key];
          return escapeCsvCell(val);
        })
        .join(',');
    });

    // Add UTF-8 BOM (\uFEFF) so Excel opens accented & special characters properly
    const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    const cleanFilename = filename.toLowerCase().endsWith('.csv') ? filename : `${filename}.csv`;
    link.setAttribute('href', url);
    link.setAttribute('download', cleanFilename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    return true;
  } catch (error) {
    console.error('Error exporting data to CSV:', error);
    return false;
  }
}

/**
 * Convenience helper to export student table dataset to CSV
 */
export function exportStudentsToCsv(students: Student[], filename = 'Students_Directory_Export.csv') {
  const rows = students.map(s => ({
    'Admission No': s.admissionNo,
    'Roll No': s.rollNo,
    'First Name': s.firstName,
    'Last Name': s.lastName,
    'Class Grade': s.classGrade,
    'Section': s.section,
    'Status': s.status,
    'Gender': s.gender,
    'Father Name': s.fatherName || '',
    'Mother Name': s.motherName || '',
    'Parent Phone': s.parentPhone,
    'Parent Email': s.parentEmail || '',
    'Residency Type': s.commuteType || 'Day Scholar',
    'Bus Opted': s.transportOpted ? 'Yes' : 'No',
    'Hostel Opted': s.commuteType === 'Hosteler' ? 'Yes' : 'No'
  }));

  return exportToCsv(rows, filename);
}

/**
 * Convenience helper to export attendance records table to CSV
 */
export function exportAttendanceToCsv(
  students: Student[],
  attendanceMap: Record<string, string>,
  fromDate: string,
  toDate: string,
  filename = 'Attendance_Registry_Export.csv'
) {
  const rows = students.map(s => ({
    'Roll No': s.rollNo,
    'Admission No': s.admissionNo,
    'Student Name': `${s.firstName} ${s.lastName}`,
    'Class Grade': s.classGrade,
    'Section': s.section,
    'Parent Phone': s.parentPhone,
    'Status': attendanceMap[s.id] || 'Present',
    'From Date': fromDate,
    'To Date': toDate
  }));

  return exportToCsv(rows, filename);
}

/**
 * Convenience helper to export fee payments / transactions to CSV
 */
export function exportFeesToCsv(payments: FeePayment[], filename = 'Fee_Transactions_Export.csv') {
  const rows = payments.map(p => ({
    'Receipt No': p.receiptNo,
    'Date': p.date,
    'Admission No': p.admissionNo,
    'Student Name': p.studentName,
    'Class Grade': p.classGrade,
    'Section': p.section,
    'Fee Head': p.feeHead,
    'Category': p.category,
    'Total Amount (₹)': p.totalAmount,
    'Discount (₹)': p.discount,
    'Fine (₹)': p.fine,
    'Paid Amount (₹)': p.paidAmount,
    'Due Amount (₹)': p.dueAmount,
    'Payment Mode': p.paymentMode,
    'Transaction Ref': p.transactionRef || '',
    'Status': p.status,
    'Collected By': p.collectedBy || ''
  }));

  return exportToCsv(rows, filename);
}

/**
 * Downloads a ready-to-use CSV template for Students bulk import with proper headers, comments, and sample rows
 */
export function downloadStudentCsvTemplate(filename = 'Students_Bulk_Import_Template.csv'): boolean {
  const headers = [
    'admissionNo',
    'firstName',
    'lastName',
    'classGrade',
    'section',
    'rollNo',
    'gender',
    'dob',
    'fatherName',
    'motherName',
    'parentPhone',
    'parentEmail',
    'address',
    'bloodGroup',
    'commuteType',
    'transportOpted',
    'category'
  ];

  const sampleRows = [
    [
      'TV-2026-0105',
      'Aarav',
      'Sharma',
      'Grade 10',
      'A',
      '10A-05',
      'Male',
      '2011-05-15',
      'Rajesh Sharma',
      'Pooja Sharma',
      '+91 98765 43210',
      'rajesh.sharma@example.com',
      'Flat 402 Palm Heights Bengaluru',
      'O+',
      'Day Scholar',
      'Yes',
      'General'
    ],
    [
      'TV-2026-0106',
      'Diya',
      'Kulkarni',
      'Grade 10',
      'A',
      '10A-06',
      'Female',
      '2011-08-22',
      'Anand Kulkarni',
      'Meera Kulkarni',
      '+91 98765 11223',
      'anand.k@example.com',
      '12 MG Road Indiranagar Bengaluru',
      'B+',
      'Day Scholar',
      'No',
      'OBC'
    ],
    [
      'TV-2026-0107',
      'Rohan',
      'Verma',
      'Grade 9',
      'B',
      '9B-12',
      'Male',
      '2012-03-10',
      'Suresh Verma',
      'Sunita Verma',
      '+91 98765 99881',
      'suresh.v@example.com',
      'Villa 5 Green Meadows Bengaluru',
      'A+',
      'Hosteler',
      'No',
      'General'
    ]
  ];

  const escapeCsvVal = (val: string) => {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const headerLine = headers.map(escapeCsvVal).join(',');
  const rowLines = sampleRows.map(row => row.map(escapeCsvVal).join(','));
  const csvContent = '\uFEFF' + [headerLine, ...rowLines].join('\r\n');

  try {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
  } catch (err) {
    console.error('Failed to download student CSV template:', err);
    return false;
  }
}

/**
 * Downloads a ready-to-use CSV template for Staff / Faculty bulk import with proper headers, bank details, and sample rows
 */
export function downloadStaffCsvTemplate(filename = 'Staff_Faculty_Bulk_Import_Template.csv'): boolean {
  const headers = [
    'empId',
    'name',
    'designation',
    'department',
    'qualification',
    'phone',
    'email',
    'salaryBasic',
    'salaryHra',
    'salaryAllowances',
    'status',
    'role',
    'accountNumber',
    'bankName',
    'ifscCode',
    'panNo',
    'aadhaarNo',
    'address'
  ];

  const sampleRows = [
    [
      'STF-2026-101',
      'Dr. Rajeshwar Sen',
      'Senior Lecturer',
      'Mathematics & Computing',
      'M.Sc. Ph.D.',
      '+91 98765 00111',
      'rajeshwar.sen@school.edu',
      '45000',
      '12000',
      '8000',
      'Active',
      'Teacher',
      '109201994825',
      'Canara Bank',
      'CNRB0002811',
      'ABCDE1234F',
      '4455-6677-8899',
      'Apartment 402 Green Glen Layout Bellandur Bengaluru'
    ],
    [
      'STF-2026-102',
      'Priyanka Nair',
      'Head of Department',
      'Science & Biology',
      'M.Sc. B.Ed.',
      '+91 98765 00222',
      'priyanka.nair@school.edu',
      '48000',
      '14000',
      '9000',
      'Active',
      'Teacher',
      '109201994826',
      'State Bank of India',
      'SBIN0004123',
      'FGHIJ5678K',
      '5566-7788-9900',
      'Villa 18 Prestige Palms Whitefield Bengaluru'
    ],
    [
      'STF-2026-103',
      'Kavita Deshmukh',
      'Senior Accountant',
      'Administration & Finance',
      'M.Com. MBA',
      '+91 98765 00333',
      'kavita.accounts@school.edu',
      '40000',
      '10000',
      '6000',
      'Active',
      'Accountant',
      '109201994827',
      'HDFC Bank',
      'HDFC0001234',
      'KLMNO9012P',
      '6677-8899-0011',
      'Flat 201 Royal Residency Koramangala Bengaluru'
    ]
  ];

  const escapeCsvVal = (val: string) => {
    if (val.includes(',') || val.includes('"') || val.includes('\n')) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };

  const headerLine = headers.map(escapeCsvVal).join(',');
  const rowLines = sampleRows.map(row => row.map(escapeCsvVal).join(','));
  const csvContent = '\uFEFF' + [headerLine, ...rowLines].join('\r\n');

  try {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return true;
  } catch (err) {
    console.error('Failed to download staff CSV template:', err);
    return false;
  }
}

