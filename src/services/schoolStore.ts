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
  createDefaultSalaryStructure,
  processDailyBiometricAttendance,
  calculateStaffMonthlyPayroll
} from './biometricPayrollEngine';

export const INITIAL_SCHOOL_PROFILE: SchoolProfile = {
  name: 'TEQVERSE Model Public School',
  affiliationNo: 'CBSE / AFF-1930482',
  board: 'CBSE',
  establishedYear: '2012',
  address: 'Plot 42, Tech Knowledge Park, Electronic City Phase 1',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '560100',
  phone: '+91 80 2845 0000',
  email: 'school@teqverse.in',
  website: 'https://teqverse.in',
  principalName: 'Dr. K. S. Ramanathan, M.Sc., B.Ed., Ph.D.',
  academicYear: '2026-2027',
  currency: '₹',
  receiptPrefix: 'TV-REC-2026',
  admissionNoPrefix: 'TV-ADM-2026'
};

export const INITIAL_CLASSES: ClassGrade[] = [
  { id: 'c-nursery', name: 'Nursery', sections: ['A'], roomNumber: 'KG-01', maxStudents: 30 },
  { id: 'c-lkg', name: 'LKG', sections: ['A', 'B'], roomNumber: 'KG-02', maxStudents: 35 },
  { id: 'c-ukg', name: 'UKG', sections: ['A', 'B'], roomNumber: 'KG-03', maxStudents: 35 },
  { id: 'c-g1', name: 'Grade 1', sections: ['A', 'B'], roomNumber: '101', maxStudents: 40 },
  { id: 'c-g2', name: 'Grade 2', sections: ['A', 'B'], roomNumber: '102', maxStudents: 40 },
  { id: 'c-g3', name: 'Grade 3', sections: ['A', 'B'], roomNumber: '103', maxStudents: 40 },
  { id: 'c-g4', name: 'Grade 4', sections: ['A', 'B'], roomNumber: '201', maxStudents: 40 },
  { id: 'c-g5', name: 'Grade 5', sections: ['A', 'B'], roomNumber: '202', maxStudents: 40 },
  { id: 'c-g6', name: 'Grade 6', sections: ['A', 'B', 'C'], roomNumber: '203', maxStudents: 40 },
  { id: 'c-g7', name: 'Grade 7', sections: ['A', 'B', 'C'], roomNumber: '301', maxStudents: 40 },
  { id: 'c-g8', name: 'Grade 8', sections: ['A', 'B', 'C'], roomNumber: '302', maxStudents: 40 },
  { id: 'c-g9', name: 'Grade 9', sections: ['A', 'B'], roomNumber: '401', maxStudents: 45 },
  { id: 'c-g10', name: 'Grade 10', sections: ['A', 'B'], roomNumber: '402', maxStudents: 45 }
];

export const INITIAL_SUBJECTS: Subject[] = [
  { id: 's-eng', name: 'English Literature & Language', code: 'ENG-101', classGrade: 'Grade 10', totalMarks: 100, passingMarks: 35 },
  { id: 's-mat', name: 'Mathematics (Standard)', code: 'MAT-102', classGrade: 'Grade 10', totalMarks: 100, passingMarks: 35 },
  { id: 's-sci', name: 'Science (Physics, Chem, Bio)', code: 'SCI-103', classGrade: 'Grade 10', totalMarks: 100, passingMarks: 35 },
  { id: 's-soc', name: 'Social Studies & Civics', code: 'SST-104', classGrade: 'Grade 10', totalMarks: 100, passingMarks: 35 },
  { id: 's-hin', name: 'Second Language (Hindi)', code: 'HIN-105', classGrade: 'Grade 10', totalMarks: 100, passingMarks: 35 },
  { id: 's-com', name: 'Computer Applications & AI', code: 'CS-106', classGrade: 'Grade 10', totalMarks: 100, passingMarks: 35 }
];

export const INITIAL_HOSTEL_BLOCKS: HostelBlock[] = [
  {
    id: 'hb-1',
    name: 'Aravali Senior Boys Block',
    gender: 'Boys',
    wardenName: 'Capt. R. K. Nair',
    wardenPhone: '+91 98401 55661',
    totalRooms: 24,
    capacity: 72,
    location: 'North Campus Wing A'
  },
  {
    id: 'hb-2',
    name: 'Nilgiri Senior Girls Block',
    gender: 'Girls',
    wardenName: 'Dr. Pushpa Krishnan',
    wardenPhone: '+91 98401 55662',
    totalRooms: 24,
    capacity: 72,
    location: 'South Campus Wing B'
  }
];

export const INITIAL_HOSTEL_ROOMS: HostelRoom[] = [
  { id: 'hr-101', blockId: 'hb-1', blockName: 'Aravali Senior Boys Block', roomNumber: '101', floor: '1st Floor', capacity: 3, occupiedCount: 2, roomType: 'AC Deluxe', feePerTerm: 45000 },
  { id: 'hr-102', blockId: 'hb-1', blockName: 'Aravali Senior Boys Block', roomNumber: '102', floor: '1st Floor', capacity: 3, occupiedCount: 1, roomType: 'Non-AC Standard', feePerTerm: 32000 },
  { id: 'hr-201', blockId: 'hb-2', blockName: 'Nilgiri Senior Girls Block', roomNumber: '201', floor: '2nd Floor', capacity: 3, occupiedCount: 2, roomType: 'AC Deluxe', feePerTerm: 45000 },
  { id: 'hr-202', blockId: 'hb-2', blockName: 'Nilgiri Senior Girls Block', roomNumber: '202', floor: '2nd Floor', capacity: 3, occupiedCount: 1, roomType: 'Non-AC Standard', feePerTerm: 32000 }
];

export const INITIAL_HOSTEL_STUDENTS: HostelStudent[] = [
  {
    id: 'hs-001',
    studentId: 'std-003',
    admissionNo: 'TV-2026-0103',
    studentName: 'Rohan Verma',
    classGrade: 'Grade 10',
    section: 'A',
    blockId: 'hb-1',
    blockName: 'Aravali Senior Boys Block',
    roomNumber: '101',
    bedNumber: 'Bed A-1',
    messType: 'Veg',
    allotmentDate: '2026-06-15',
    wardenName: 'Capt. R. K. Nair',
    guardianName: 'Amit Verma',
    guardianPhone: '+91 98112 34567',
    emergencyPhone: '+91 98112 34567',
    status: 'Allotted',
    feeStatus: 'Paid',
    remarks: 'Medical alert: mild dust allergy'
  },
  {
    id: 'hs-002',
    studentId: 'std-006',
    admissionNo: 'TV-2026-0106',
    studentName: 'Sneha Kulkarni',
    classGrade: 'Grade 9',
    section: 'A',
    blockId: 'hb-2',
    blockName: 'Nilgiri Senior Girls Block',
    roomNumber: '201',
    bedNumber: 'Bed B-1',
    messType: 'Veg',
    allotmentDate: '2026-06-15',
    wardenName: 'Dr. Pushpa Krishnan',
    guardianName: 'Prasad Kulkarni',
    guardianPhone: '+91 94488 12345',
    emergencyPhone: '+91 94488 12345',
    status: 'Allotted',
    feeStatus: 'Paid'
  }
];

export const INITIAL_HOSTEL_LEAVES: HostelLeave[] = [
  {
    id: 'hl-001',
    hostelStudentId: 'hs-001',
    studentName: 'Rohan Verma',
    roomNumber: '101',
    blockName: 'Aravali Senior Boys Block',
    leaveFrom: '2026-10-15',
    leaveTo: '2026-10-18',
    reason: 'Family wedding event at native place',
    parentApproval: true,
    status: 'Approved',
    approvedBy: 'Capt. R. K. Nair (Warden)'
  }
];

export const SAMPLE_STUDENTS: Student[] = [
  {
    id: 'std-001',
    admissionNo: 'TV-2026-0101',
    studentId: 'STU1001',
    rollNo: '10A-01',
    firstName: 'Aarav',
    middleName: 'Kumar',
    lastName: 'Sharma',
    photoUrl: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&q=80&w=250',
    dob: '2011-04-14',
    gender: 'Male',
    bloodGroup: 'O+',
    aadhaarNo: '5678-1234-9012',
    address: 'Flat 402, Oakwood Residency, HSR Layout Sector 2',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560102',
    fatherName: 'Rajesh Sharma',
    motherName: 'Sunita Sharma',
    parentPhone: '+91 98765 43210',
    parentEmail: 'rajesh.sharma@example.com',
    emergencyContact: '+91 98765 43210',
    emergencyContactRelation: 'Father',
    emergencyDoctorName: 'Dr. Sunita Rao (Apollo)',
    emergencyDoctorPhone: '+91 98401 22334',
    allergies: ['Peanuts (Severe Anaphylactic)', 'Dust Mites'],
    medicalConditions: ['Mild Childhood Asthma'],
    regularMedications: 'Salbutamol Inhaler (PRN)',
    dietaryRestrictions: 'Strictly Nut-Free',
    hasMedicalAlert: true,
    vaccinationStatus: 'Up to Date',
    lastHealthCheckupDate: '2026-08-10',
    previousSchool: 'Delhi Public School',
    admissionDate: '2022-06-01',
    academicYear: '2026-2027',
    classGrade: 'Grade 10',
    section: 'A',
    house: 'Kaveri (Blue)',
    commuteType: 'Day Scholar (Bus)',
    transportOpted: true,
    busRoute: 'Route 4 (HSR - Silk Board)',
    busRouteNo: 'Route 04',
    busNumber: 'KA-01-EQ-4421',
    busStop: 'HSR BDA Complex',
    status: 'Active'
  },
  {
    id: 'std-002',
    admissionNo: 'TV-2026-0102',
    studentId: 'STU1002',
    rollNo: '10A-02',
    firstName: 'Ananya',
    lastName: 'Iyer',
    photoUrl: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&q=80&w=250',
    dob: '2011-08-22',
    gender: 'Female',
    bloodGroup: 'B+',
    address: 'Villa 12, Green Glen Layout, Bellandur',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560103',
    fatherName: 'Venkatesh Iyer',
    motherName: 'Meenakshi Iyer',
    parentPhone: '+91 98765 43210',
    parentEmail: 'venkat.iyer@example.com',
    emergencyContact: '+91 98765 43210',
    emergencyContactRelation: 'Mother',
    emergencyDoctorName: 'Dr. C. K. Narayanan',
    emergencyDoctorPhone: '+91 98402 77889',
    allergies: ['Penicillin'],
    medicalConditions: ['Vision Correction (Glasses)'],
    dietaryRestrictions: 'Pure Vegetarian',
    vaccinationStatus: 'Up to Date',
    lastHealthCheckupDate: '2026-07-20',
    admissionDate: '2021-06-10',
    academicYear: '2026-2027',
    classGrade: 'Grade 10',
    section: 'A',
    house: 'Ganga (Red)',
    commuteType: 'Day Scholar (Bus)',
    transportOpted: true,
    busRoute: 'Route 2 (Bellandur Express)',
    busRouteNo: 'Route 02',
    busNumber: 'KA-01-EQ-4420',
    busStop: 'Ecospace Tech Park',
    status: 'Active'
  },
  {
    id: 'std-003',
    admissionNo: 'TV-2026-0103',
    studentId: 'STU1003',
    rollNo: '10A-03',
    firstName: 'Rohan',
    lastName: 'Verma',
    photoUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=250',
    dob: '2011-01-19',
    gender: 'Male',
    bloodGroup: 'A+',
    address: 'Aravali Senior Boys Hostel, Room 101',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560100',
    fatherName: 'Amit Verma',
    motherName: 'Ritu Verma',
    parentPhone: '+91 98112 34567',
    parentEmail: 'amit.verma@example.com',
    emergencyContact: '+91 98112 34567',
    emergencyContactRelation: 'Father',
    emergencyDoctorName: 'Dr. R. K. Saxena (Manipal)',
    emergencyDoctorPhone: '+91 98403 99112',
    allergies: [],
    medicalConditions: ['None reported'],
    vaccinationStatus: 'Up to Date',
    lastHealthCheckupDate: '2026-08-01',
    admissionDate: '2023-06-05',
    academicYear: '2026-2027',
    classGrade: 'Grade 10',
    section: 'A',
    house: 'Yamuna (Yellow)',
    commuteType: 'Hosteler',
    transportOpted: false,
    hostelBlock: 'Aravali Senior Boys Block',
    hostelRoomNo: '101',
    hostelBedNo: 'Bed A-1',
    status: 'Active'
  },
  {
    id: 'std-004',
    admissionNo: 'TV-2026-0104',
    studentId: 'STU1004',
    rollNo: '10A-04',
    firstName: 'Diya',
    lastName: 'Nair',
    photoUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&q=80&w=250',
    dob: '2011-11-09',
    gender: 'Female',
    bloodGroup: 'AB+',
    address: 'Tower 3, Prestige Ferns, Marathahalli ORR',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560037',
    fatherName: 'Suresh Nair',
    motherName: 'Lakshmi Nair',
    parentPhone: '+91 97412 88990',
    parentEmail: 'suresh.nair@example.com',
    emergencyContact: '+91 97412 88990',
    emergencyContactRelation: 'Father',
    allergies: ['Shellfish / Prawns'],
    hasMedicalAlert: true,
    vaccinationStatus: 'Up to Date',
    lastHealthCheckupDate: '2026-09-02',
    admissionDate: '2020-06-15',
    academicYear: '2026-2027',
    classGrade: 'Grade 10',
    section: 'A',
    house: 'Godavari (Green)',
    commuteType: 'Day Scholar (Own Transport)',
    transportOpted: false,
    status: 'Active'
  },
  {
    id: 'std-005',
    admissionNo: 'TV-2026-0105',
    studentId: 'STU1005',
    rollNo: '10B-01',
    firstName: 'Vihaan',
    lastName: 'Patel',
    dob: '2011-03-30',
    gender: 'Male',
    bloodGroup: 'O-',
    address: 'Rowhouse 8, Palm Meadows, Whitefield',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560066',
    fatherName: 'Chetan Patel',
    motherName: 'Bhavna Patel',
    parentPhone: '+91 99001 22334',
    parentEmail: 'chetan.patel@example.com',
    emergencyContact: '+91 99001 22334',
    emergencyContactRelation: 'Father',
    allergies: ['Lactose Intolerance'],
    medicalConditions: ['Eczema'],
    dietaryRestrictions: 'Lactose-Free Dairy Only',
    vaccinationStatus: 'Up to Date',
    lastHealthCheckupDate: '2026-08-25',
    admissionDate: '2022-07-01',
    academicYear: '2026-2027',
    classGrade: 'Grade 10',
    section: 'B',
    house: 'Kaveri (Blue)',
    commuteType: 'Day Scholar (Bus)',
    transportOpted: true,
    busRoute: 'Route 5 (Whitefield)',
    busRouteNo: 'Route 05',
    busNumber: 'KA-01-EQ-4422',
    busStop: 'Hope Farm Junction',
    status: 'Active'
  },
  {
    id: 'std-006',
    admissionNo: 'TV-2026-0106',
    studentId: 'STU1006',
    rollNo: '09A-01',
    firstName: 'Sneha',
    lastName: 'Kulkarni',
    dob: '2012-07-12',
    gender: 'Female',
    bloodGroup: 'B-',
    address: 'Nilgiri Senior Girls Hostel, Room 201',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560100',
    fatherName: 'Prasad Kulkarni',
    motherName: 'Aparna Kulkarni',
    parentPhone: '+91 94488 12345',
    parentEmail: 'prasad.k@example.com',
    emergencyContact: '+91 94488 12345',
    admissionDate: '2021-06-01',
    academicYear: '2026-2027',
    classGrade: 'Grade 9',
    section: 'A',
    house: 'Ganga (Red)',
    commuteType: 'Hosteler',
    transportOpted: false,
    hostelBlock: 'Nilgiri Senior Girls Block',
    hostelRoomNo: '201',
    hostelBedNo: 'Bed B-1',
    status: 'Active'
  },
  {
    id: 'std-007',
    admissionNo: 'TV-2026-0107',
    studentId: 'STU1007',
    rollNo: '08A-01',
    firstName: 'Kabir',
    lastName: 'Das',
    dob: '2013-05-18',
    gender: 'Male',
    bloodGroup: 'A-',
    address: 'Apartment 102, Silver Spring, Kudlu Gate',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560068',
    fatherName: 'Joydeep Das',
    motherName: 'Mousumi Das',
    parentPhone: '+91 96112 55667',
    parentEmail: 'joydeep.das@example.com',
    emergencyContact: '+91 96112 55667',
    admissionDate: '2023-06-12',
    academicYear: '2026-2027',
    classGrade: 'Grade 8',
    section: 'A',
    house: 'Yamuna (Yellow)',
    commuteType: 'Day Scholar (Bus)',
    transportOpted: true,
    busRoute: 'Route 4 (HSR - Silk Board)',
    busRouteNo: 'Route 04',
    busNumber: 'KA-01-EQ-4421',
    busStop: 'Kudlu Gate Flyover',
    status: 'Active'
  }
];

export const SAMPLE_STAFF: TeacherStaff[] = [
  {
    id: 'stf-001',
    empId: 'TV-EMP-101',
    name: 'Dr. K. S. Ramanathan',
    role: 'Principal',
    department: 'Administration',
    designation: 'Principal & Senior Academic Director',
    phone: '+91 98765 43210',
    email: 'principal@teqverse.in',
    joiningDate: '2015-05-01',
    qualification: 'M.Sc., M.Ed., Ph.D.',
    assignedClasses: ['Grade 10'],
    assignedSubjects: ['Physics'],
    salaryBasic: 85000,
    salaryHra: 25000,
    salaryAllowances: 15000,
    status: 'Active',
    accountNumber: '409201992811',
    bankName: 'State Bank of India (SBI)',
    ifscCode: 'SBIN0040182',
    address: 'Plot 12, Senior Faculty Enclave, Electronic City Phase 1, Bengaluru',
    aadhaarNo: '5678-1234-1011',
    panNo: 'ABCPR1294K',
    bloodGroup: 'B+',
    emergencyContact: '+91 98765 43211',
    emergencyRelation: 'Spouse',
    salaryHistory: [
      { id: 'sal-01', month: 'September 2026', basicSalary: 85000, hra: 25000, allowances: 15000, deductions: 5000, netSalary: 120000, paymentDate: '2026-09-30', paymentMode: 'Direct Bank NEFT', referenceNo: 'NEFT-SBIN-88910', status: 'Paid' },
      { id: 'sal-02', month: 'August 2026', basicSalary: 85000, hra: 25000, allowances: 15000, deductions: 5000, netSalary: 120000, paymentDate: '2026-08-31', paymentMode: 'Direct Bank NEFT', referenceNo: 'NEFT-SBIN-77821', status: 'Paid' }
    ]
  },
  {
    id: 'stf-002',
    empId: 'TV-EMP-102',
    name: 'Mrs. Jayashree Sundaram',
    role: 'Vice Principal',
    department: 'Academics',
    designation: 'Vice Principal & Head of Sciences',
    phone: '+91 98401 22334',
    email: 'jayashree@teqverse.in',
    joiningDate: '2016-06-01',
    qualification: 'M.Sc. Chemistry, B.Ed.',
    assignedClasses: ['Grade 9', 'Grade 10'],
    assignedSubjects: ['Chemistry'],
    salaryBasic: 65000,
    salaryHra: 18000,
    salaryAllowances: 10000,
    status: 'Active',
    accountNumber: '501002938192',
    bankName: 'HDFC Bank Ltd.',
    ifscCode: 'HDFC0001822',
    address: 'Flat 304, Green Meadows, HSR Layout Sector 3, Bengaluru',
    aadhaarNo: '8821-4492-1022',
    panNo: 'AKKPS4481M',
    bloodGroup: 'O+',
    emergencyContact: '+91 98401 22335',
    emergencyRelation: 'Husband',
    salaryHistory: [
      { id: 'sal-03', month: 'September 2026', basicSalary: 65000, hra: 18000, allowances: 10000, deductions: 3500, netSalary: 89500, paymentDate: '2026-09-30', paymentMode: 'Direct Bank NEFT', referenceNo: 'NEFT-HDFC-99120', status: 'Paid' }
    ]
  },
  {
    id: 'stf-003',
    empId: 'TV-EMP-103',
    name: 'Mr. Arvind Swaminathan',
    role: 'Class Teacher',
    department: 'Mathematics',
    designation: 'Senior PGT Mathematics & 10-A Mentor',
    phone: '+91 98412 33445',
    email: 'arvind.math@teqverse.in',
    joiningDate: '2018-06-15',
    qualification: 'M.Sc. Mathematics, B.Ed.',
    assignedClasses: ['Grade 10'],
    assignedSubjects: ['Mathematics (Standard)'],
    salaryBasic: 52000,
    salaryHra: 15000,
    salaryAllowances: 8000,
    status: 'Active',
    accountNumber: '201992019284',
    bankName: 'ICICI Bank',
    ifscCode: 'ICIC0000291',
    address: 'No 45, 14th Cross, BTM 2nd Stage, Bengaluru',
    aadhaarNo: '7712-9901-1033',
    panNo: 'BRTPS9912J',
    bloodGroup: 'A+',
    emergencyContact: '+91 98412 33446',
    emergencyRelation: 'Brother',
    salaryHistory: [
      { id: 'sal-04', month: 'September 2026', basicSalary: 52000, hra: 15000, allowances: 8000, deductions: 3000, netSalary: 72000, paymentDate: '2026-09-30', paymentMode: 'Direct Bank NEFT', referenceNo: 'NEFT-ICIC-44129', status: 'Paid' }
    ]
  },
  {
    id: 'stf-004',
    empId: 'TV-EMP-104',
    name: 'Ms. Rebecca D\'Souza',
    role: 'Teacher',
    department: 'English & Humanities',
    designation: 'TGT English Literature',
    phone: '+91 98423 44556',
    email: 'rebecca.d@teqverse.in',
    joiningDate: '2019-07-01',
    qualification: 'M.A. English, B.Ed.',
    assignedClasses: ['Grade 8', 'Grade 9', 'Grade 10'],
    assignedSubjects: ['English Literature & Language'],
    salaryBasic: 45000,
    salaryHra: 12000,
    salaryAllowances: 6000,
    status: 'Active',
    accountNumber: '392019284711',
    bankName: 'Axis Bank',
    ifscCode: 'UTIB0001092',
    address: 'Villa 18, Rosewood Garden, Sarjapur Road, Bengaluru',
    aadhaarNo: '6612-4412-1044',
    panNo: 'CLPRD5521L',
    bloodGroup: 'AB+',
    emergencyContact: '+91 98423 44557',
    emergencyRelation: 'Mother',
    salaryHistory: [
      { id: 'sal-05', month: 'September 2026', basicSalary: 45000, hra: 12000, allowances: 6000, deductions: 2500, netSalary: 60500, paymentDate: '2026-09-30', paymentMode: 'Direct Bank NEFT', referenceNo: 'NEFT-AXIS-33120', status: 'Paid' }
    ]
  },
  {
    id: 'stf-005',
    empId: 'TV-EMP-105',
    name: 'Mr. Manoj Kumar Sahu',
    role: 'Accountant',
    department: 'Finance & Accounts',
    designation: 'Senior Bursar & Accounts Officer',
    phone: '+91 98434 55667',
    email: 'accounts@teqverse.in',
    joiningDate: '2017-04-10',
    qualification: 'M.Com, Inter CA',
    assignedClasses: [],
    assignedSubjects: [],
    salaryBasic: 48000,
    salaryHra: 14000,
    salaryAllowances: 7000,
    status: 'Active',
    accountNumber: '109201994821',
    bankName: 'Canara Bank',
    ifscCode: 'CNRB0002811',
    address: 'House 88, 5th Main, Bellandur, Bengaluru',
    aadhaarNo: '5512-3312-1055',
    panNo: 'DMKPS8812P',
    bloodGroup: 'O-',
    emergencyContact: '+91 98434 55668',
    emergencyRelation: 'Spouse',
    salaryHistory: [
      { id: 'sal-06', month: 'September 2026', basicSalary: 48000, hra: 14000, allowances: 7000, deductions: 2800, netSalary: 66200, paymentDate: '2026-09-30', paymentMode: 'Direct Bank NEFT', referenceNo: 'NEFT-CNRB-11928', status: 'Paid' }
    ]
  },
  {
    id: 'stf-006',
    empId: 'TV-EMP-106',
    name: 'Capt. R. K. Nair',
    role: 'Hostel Warden',
    department: 'Hostel & Residential Life',
    designation: 'Chief Hostel Warden & Discipline In-Charge',
    phone: '+91 98401 55661',
    email: 'warden@teqverse.in',
    joiningDate: '2018-02-01',
    qualification: 'Retd. Army / B.A.',
    assignedClasses: [],
    assignedSubjects: [],
    salaryBasic: 46000,
    salaryHra: 12000,
    salaryAllowances: 6000,
    status: 'Active'
  },
  {
    id: 'stf-007',
    empId: 'TV-EMP-107',
    name: 'Mr. Balaji Naidu',
    role: 'Transport Manager',
    department: 'Fleet & Logistics',
    designation: 'Fleet Logistics In-Charge',
    phone: '+91 98456 77889',
    email: 'transport@teqverse.in',
    joiningDate: '2019-02-15',
    qualification: 'Diploma Automobile Engg.',
    assignedClasses: [],
    assignedSubjects: [],
    salaryBasic: 38000,
    salaryHra: 9000,
    salaryAllowances: 5000,
    status: 'Active'
  }
];

export const SAMPLE_FEE_HEADS: FeeHead[] = [
  { id: 'fh-tui', title: 'Tuition & Academic Term Fee', category: 'Tuition Fee', amount: 35000, frequency: 'Term', mandatory: true, applicableClasses: ['All'] },
  { id: 'fh-idc', title: 'Smart RFID Identity Card & Lanyard Fee', category: 'ID Card Fee', amount: 650, frequency: 'Annual', mandatory: true, applicableClasses: ['All'] },
  { id: 'fh-tra', title: 'School Bus Route Transport Fee', category: 'Bus Transport Fee', amount: 14000, frequency: 'Term', mandatory: false, applicableClasses: ['Transport Opted'] },
  { id: 'fh-bok', title: 'Curriculum Books & Notebooks Material Fee', category: 'Books & Material Fee', amount: 6500, frequency: 'Annual', mandatory: true, applicableClasses: ['All'] },
  { id: 'fh-uni', title: 'Standard School Uniform & Sports Kit Fee', category: 'Uniform & Kit Fee', amount: 4800, frequency: 'Annual', mandatory: true, applicableClasses: ['All'] },
  { id: 'fh-exp', title: 'Practical Lab, Workshop & Maintenance Expenses', category: 'Expenses & Lab Fee', amount: 3200, frequency: 'Annual', mandatory: true, applicableClasses: ['All'] },
  { id: 'fh-eve', title: 'Annual Day, Sports Gala & Cultural Events Fee', category: 'Events & Activities Fee', amount: 2500, frequency: 'Annual', mandatory: true, applicableClasses: ['All'] },
  { id: 'fh-tou', title: 'Annual Educational Tour & Outstation Excursion Fee', category: 'Tour & Excursion Fee', amount: 7500, frequency: 'Annual', mandatory: false, applicableClasses: ['All'] },
  { id: 'fh-adm', title: 'One-Time Admission & Development Fund', category: 'Admission Fee', amount: 25000, frequency: 'One-Time', mandatory: true, applicableClasses: ['New Admissions'] },
  { id: 'fh-hos', title: 'Hostel Accommodation & Mess Boarding Fee', category: 'Hostel & Mess Fee', amount: 45000, frequency: 'Term', mandatory: false, applicableClasses: ['Hostel Scholars'] },
  { id: 'fh-lab', title: 'STEM, Physics & Computer Science Lab Fee', category: 'Science & Computer Lab Fee', amount: 4500, frequency: 'Annual', mandatory: true, applicableClasses: ['Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'] },
  { id: 'fh-exa', title: 'CBSE Board & Term Assessment Examination Fee', category: 'Board & Exam Fee', amount: 3000, frequency: 'Annual', mandatory: true, applicableClasses: ['All'] }
];

export const SAMPLE_PAYMENTS: FeePayment[] = [
  {
    id: 'pay-001',
    receiptNo: 'TV-REC-2026-0089',
    studentId: 'std-001',
    studentName: 'Aarav Sharma',
    admissionNo: 'TV-2026-0101',
    classGrade: 'Grade 10',
    section: 'A',
    date: '2026-08-10',
    feeHead: 'Tuition & Academic Term Fee',
    category: 'Tuition Fee',
    totalAmount: 35000,
    discount: 2000,
    fine: 0,
    paidAmount: 33000,
    dueAmount: 0,
    paymentMode: 'UPI / QR',
    transactionRef: 'TXN/UPI-HDFC-2026-4289',
    status: 'Paid',
    collectedBy: 'Manoj Kumar Sahu',
    remarks: 'Term 1 Fee Cleared with Merit Sibling Concession'
  },
  {
    id: 'pay-002',
    receiptNo: 'TV-REC-2026-0090',
    studentId: 'std-001',
    studentName: 'Aarav Sharma',
    admissionNo: 'TV-2026-0101',
    classGrade: 'Grade 10',
    section: 'A',
    date: '2026-08-10',
    feeHead: 'School Bus Route Transport Fee',
    category: 'Bus Transport Fee',
    totalAmount: 14000,
    discount: 0,
    fine: 0,
    paidAmount: 14000,
    dueAmount: 0,
    paymentMode: 'UPI / QR',
    transactionRef: 'TXN/UPI-HDFC-2026-4290',
    status: 'Paid',
    collectedBy: 'Manoj Kumar Sahu',
    remarks: 'Route 04 (HSR - Silk Board) Bus Fee Term 1'
  },
  {
    id: 'pay-003',
    receiptNo: 'TV-REC-2026-0091',
    studentId: 'std-002',
    studentName: 'Ananya Iyer',
    admissionNo: 'TV-2026-0102',
    classGrade: 'Grade 10',
    section: 'A',
    date: '2026-08-14',
    feeHead: 'Curriculum Books & Stationery Kit Fee',
    category: 'Books & Material Fee',
    totalAmount: 6500,
    discount: 0,
    fine: 0,
    paidAmount: 6500,
    dueAmount: 0,
    paymentMode: 'Net Banking',
    transactionRef: 'NEFT-SBIN2608149921',
    status: 'Paid',
    collectedBy: 'Manoj Kumar Sahu'
  },
  {
    id: 'pay-004',
    receiptNo: 'TV-REC-2026-0092',
    studentId: 'std-003',
    studentName: 'Rohan Verma',
    admissionNo: 'TV-2026-0103',
    classGrade: 'Grade 10',
    section: 'A',
    date: '2026-08-20',
    feeHead: 'Hostel Accommodation & Mess Boarding Fee',
    category: 'Hostel & Mess Fee',
    totalAmount: 45000,
    discount: 0,
    fine: 0,
    paidAmount: 45000,
    dueAmount: 0,
    paymentMode: 'Net Banking',
    transactionRef: 'NEFT-HDFC2608201199',
    status: 'Paid',
    collectedBy: 'Manoj Kumar Sahu',
    remarks: 'Aravali Hostel Term 1 Boarding & Mess Allotment'
  },
  {
    id: 'pay-005',
    receiptNo: 'TV-REC-2026-0093',
    studentId: 'std-004',
    studentName: 'Diya Nair',
    admissionNo: 'TV-2026-0104',
    classGrade: 'Grade 10',
    section: 'A',
    date: '2026-08-22',
    feeHead: 'Standard School Uniform & Sports Kit Fee',
    category: 'Uniform & Kit Fee',
    totalAmount: 4800,
    discount: 0,
    fine: 0,
    paidAmount: 4800,
    dueAmount: 0,
    paymentMode: 'UPI / QR',
    transactionRef: 'TXN/UPI-AXIS-2026-0112',
    status: 'Paid',
    collectedBy: 'Manoj Kumar Sahu'
  }
];

export const INITIAL_ACCOUNT_VOUCHERS: AccountVoucher[] = [
  {
    id: 'vch-001',
    voucherNo: 'VCH-2026-0101',
    date: '2026-08-10',
    type: 'Income / Receipt',
    category: 'Term Fee Collection',
    amount: 47000,
    paymentMode: 'UPI / QR',
    accountHead: 'Student Tuition & Transport Pool',
    partyName: 'Aarav Sharma (Adm No. TV-2026-0101)',
    description: 'Term 1 Tuition and Bus Route 04 fee collection',
    referenceNo: 'TV-REC-2026-0089',
    recordedBy: 'Manoj Kumar Sahu (Accountant)'
  },
  {
    id: 'vch-002',
    voucherNo: 'VCH-2026-0102',
    date: '2026-08-18',
    type: 'Expense / Payment',
    category: 'Campus Utilities & Electricity',
    amount: 32500,
    paymentMode: 'Bank Transfer / NEFT',
    accountHead: 'Electricity & High-Tension Substation Bill',
    partyName: 'BESCOM Karnataka Power',
    description: 'Campus electricity bill payment for July-August cycle',
    referenceNo: 'NEFT-BESCOM-99120',
    recordedBy: 'Manoj Kumar Sahu (Accountant)'
  },
  {
    id: 'vch-003',
    voucherNo: 'VCH-2026-0103',
    date: '2026-08-25',
    type: 'Expense / Payment',
    category: 'Hostel Mess Groceries & Supplies',
    amount: 68400,
    paymentMode: 'Cheque',
    accountHead: 'Hostel Boarding & Kitchen Supplies',
    partyName: 'Green Fresh Agro Traders',
    description: 'Bulk provisions for hostel residential kitchen (Aravali & Nilgiri Blocks)',
    referenceNo: 'CHQ-771204',
    recordedBy: 'Manoj Kumar Sahu (Accountant)'
  },
  {
    id: 'vch-004',
    voucherNo: 'VCH-2026-0104',
    date: '2026-09-02',
    type: 'Expense / Payment',
    category: 'Transport Fuel & Maintenance',
    amount: 42000,
    paymentMode: 'Bank Transfer / NEFT',
    accountHead: 'Fleet Diesel & Maintenance Reserve',
    partyName: 'Indian Oil Fleet Center',
    description: 'Diesel fuel replenishment for Bus 01, 02, 03, 04',
    referenceNo: 'NEFT-IOCL-88319',
    recordedBy: 'Balaji Naidu (Transport Manager)'
  }
];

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

export const INITIAL_APP_USERS: AppUser[] = [
  {
    id: 'usr-admin',
    username: 'admin@teqverse.edu',
    email: 'admin@teqverse.edu',
    fullName: 'Master System Administrator',
    role: 'Super Admin',
    roleId: 'role-super-admin',
    designation: 'Chief Technology Administrator',
    phone: '+91 98765 43210',
    status: 'Active',
    limits: [
      'Unrestricted Master System Access',
      'All Academic, Financial, and HR Modules Unlocked',
      'Commercial License & RBAC Authority'
    ],
    createdDate: '2026-01-01',
    lastLogin: '2026-09-29'
  }
];

export const SAMPLE_EXAMS: Exam[] = [
  {
    id: 'ex-t1',
    name: 'Mid-Term Board Examination 2026',
    academicYear: '2026-2027',
    startDate: '2026-10-12',
    endDate: '2026-10-24',
    status: 'Upcoming',
    applicableClasses: ['Grade 8', 'Grade 9', 'Grade 10']
  },
  {
    id: 'ex-pre',
    name: 'Periodic Assessment Test - 1',
    academicYear: '2026-2027',
    startDate: '2026-07-15',
    endDate: '2026-07-22',
    status: 'Completed',
    applicableClasses: ['All']
  }
];

export const SAMPLE_EXAM_SCHEDULES: ExamScheduleItem[] = [
  { id: 'sch-1', examId: 'ex-t1', classGrade: 'Grade 10', subject: 'Mathematics (Standard)', date: '2026-10-12', startTime: '09:30 AM', endTime: '12:30 PM', roomNumber: 'Hall 401', invigilator: 'Mr. Arvind Swaminathan', maxMarks: 100, passingMarks: 35 },
  { id: 'sch-2', examId: 'ex-t1', classGrade: 'Grade 10', subject: 'Science (Physics & Chem)', date: '2026-10-14', startTime: '09:30 AM', endTime: '12:30 PM', roomNumber: 'Hall 401', invigilator: 'Mrs. Jayashree Sundaram', maxMarks: 100, passingMarks: 35 },
  { id: 'sch-3', examId: 'ex-t1', classGrade: 'Grade 10', subject: 'English Literature', date: '2026-10-16', startTime: '09:30 AM', endTime: '12:30 PM', roomNumber: 'Hall 401', invigilator: 'Ms. Rebecca D\'Souza', maxMarks: 100, passingMarks: 35 },
  { id: 'sch-4', examId: 'ex-t1', classGrade: 'Grade 10', subject: 'Social Studies & Civics', date: '2026-10-19', startTime: '09:30 AM', endTime: '12:30 PM', roomNumber: 'Hall 401', invigilator: 'Mr. Suresh Menon', maxMarks: 100, passingMarks: 35 },
  { id: 'sch-5', examId: 'ex-t1', classGrade: 'Grade 10', subject: 'Computer Applications & AI', date: '2026-10-21', startTime: '09:30 AM', endTime: '11:30 AM', roomNumber: 'IT Lab 2', invigilator: 'Mrs. Priya Nair', maxMarks: 100, passingMarks: 35 }
];

export const SAMPLE_BOARD_QUESTION_PAPERS: BoardQuestionPaper[] = [
  {
    id: 'qp-mat-10',
    examId: 'ex-t1',
    title: 'Mid-Term Board Examination 2026 - Mathematics Standard',
    subject: 'Mathematics (Standard)',
    subjectCode: '041 / CBSE',
    classGrade: 'Grade 10',
    academicYear: '2026-2027',
    durationMinutes: 180,
    maxMarks: 80,
    generalInstructions: [
      'This question paper contains 38 questions in 5 Sections A, B, C, D and E.',
      'Section A comprises 20 Multiple Choice Questions (MCQs) of 1 mark each.',
      'Section B comprises 5 Short Answer Type-I (SA-I) questions of 2 marks each.',
      'Section C comprises 6 Short Answer Type-II (SA-II) questions of 3 marks each.',
      'Section D comprises 4 Long Answer (LA) questions of 5 marks each.',
      'Section E comprises 3 Case-Based integrated units of assessment (4 marks each) with sub-parts.',
      'All Questions are compulsory. However, an internal choice in 2 Qs of 5 marks, 2 Qs of 3 marks and 2 Qs of 2 marks has been provided.',
      'Use of calculators is strictly prohibited in the examination hall.'
    ],
    sections: [
      {
        id: 'sec-a',
        title: 'SECTION A - Objective & Multiple Choice Questions',
        instructions: 'Questions 1 to 20 carry 1 mark each. Select the correct option.',
        totalMarks: 20,
        questions: [
          {
            id: 'q1',
            questionNumber: 1,
            questionText: 'If two positive integers a and b are written as a = x³y² and b = xy³, where x, y are prime numbers, then HCF(a, b) is:',
            marks: 1,
            type: 'MCQ',
            options: ['(A) xy', '(B) xy²', '(C) x³y³', '(D) x²y²']
          },
          {
            id: 'q2',
            questionNumber: 2,
            questionText: 'The zeroes of the quadratic polynomial x² + 99x + 127 are:',
            marks: 1,
            type: 'MCQ',
            options: ['(A) both positive', '(B) both negative', '(C) one positive and one negative', '(D) both equal']
          },
          {
            id: 'q3',
            questionNumber: 3,
            questionText: 'The discriminant of the quadratic equation 2x² - 4x + 3 = 0 is:',
            marks: 1,
            type: 'MCQ',
            options: ['(A) -8', '(B) 10', '(C) -16', '(D) 8']
          },
          {
            id: 'q4',
            questionNumber: 4,
            questionText: 'If the nth term of an A.P. is 7 - 4n, then its common difference is:',
            marks: 1,
            type: 'MCQ',
            options: ['(A) 4', '(B) -4', '(C) 3', '(D) 11']
          }
        ]
      },
      {
        id: 'sec-b',
        title: 'SECTION B - Short Answer Type Questions (SA-I)',
        instructions: 'Questions 21 to 25 carry 2 marks each. Show all necessary working steps.',
        totalMarks: 10,
        questions: [
          {
            id: 'q21',
            questionNumber: 21,
            questionText: 'Prove that √5 is an irrational number by the method of contradiction.',
            marks: 2,
            type: 'Short Answer'
          },
          {
            id: 'q22',
            questionNumber: 22,
            questionText: 'Find the coordinates of the point which divides the line segment joining (4, -3) and (8, 5) in the ratio 3:1 internally.',
            marks: 2,
            type: 'Short Answer'
          }
        ]
      },
      {
        id: 'sec-c',
        title: 'SECTION C - Short Answer Type Questions (SA-II)',
        instructions: 'Questions 26 to 31 carry 3 marks each.',
        totalMarks: 18,
        questions: [
          {
            id: 'q26',
            questionNumber: 26,
            questionText: 'A motor boat whose speed is 18 km/h in still water takes 1 hour more to go 24 km upstream than to return downstream to the same spot. Find the speed of the stream.',
            marks: 3,
            type: 'Short Answer'
          },
          {
            id: 'q27',
            questionNumber: 27,
            questionText: 'Prove that the tangents drawn from an external point to a circle are equal in length.',
            marks: 3,
            type: 'Short Answer'
          }
        ]
      },
      {
        id: 'sec-d',
        title: 'SECTION D - Long Answer Type Questions (LA)',
        instructions: 'Questions 32 to 35 carry 5 marks each.',
        totalMarks: 20,
        questions: [
          {
            id: 'q32',
            questionNumber: 32,
            questionText: 'State and prove Basic Proportionality Theorem (Thales Theorem). Using this theorem, in a triangle ABC, if DE || BC intersecting AB at D and AC at E, prove that AD/DB = AE/EC.',
            marks: 5,
            type: 'Long Answer'
          },
          {
            id: 'q33',
            questionNumber: 33,
            questionText: 'A solid toy is in the form of a hemisphere surmounted by a right circular cone of the same radius. The height of the cone is 2 cm and the diameter of the base is 4 cm. Determine the volume of the toy. (Take π = 3.14).',
            marks: 5,
            type: 'Long Answer'
          }
        ]
      },
      {
        id: 'sec-e',
        title: 'SECTION E - Case Study & Competency-Based Questions',
        instructions: 'Questions 36 to 38 are Case-Based questions carrying 4 marks each with internal sub-parts.',
        totalMarks: 12,
        questions: [
          {
            id: 'q36',
            questionNumber: 36,
            questionText: 'Case Study: The Department of Parks is planning a parabolic arch entrance bridge for a botanical garden. The equation representing the arch path is given by y = -x² + 6x - 5.\n(i) Find the zeroes of the given quadratic polynomial representing the points where the arch touches the ground. (2 Marks)\n(ii) Find the maximum height achieved by the apex of the parabolic arch. (2 Marks)',
            marks: 4,
            type: 'Case Study'
          }
        ]
      }
    ],
    createdAt: '2026-09-15',
    createdBy: 'Mr. Arvind Swaminathan (PGT Mathematics)'
  },
  {
    id: 'qp-sci-10',
    examId: 'ex-t1',
    title: 'Mid-Term Board Examination 2026 - Science (Physics, Chemistry & Biology)',
    subject: 'Science (Physics, Chem, Bio)',
    subjectCode: '086 / CBSE',
    classGrade: 'Grade 10',
    academicYear: '2026-2027',
    durationMinutes: 180,
    maxMarks: 80,
    generalInstructions: [
      'This question paper consists of 39 questions in 5 sections.',
      'Section A consists of 20 objective type questions carrying 1 mark each.',
      'Section B consists of 6 Very Short questions carrying 2 marks each. Answers to these questions should in the range of 30 to 50 words.',
      'Section C consists of 7 Short Answer type questions carrying 3 marks each. Answers to these questions should in the range of 50 to 80 words.',
      'Section D consists of 3 Long Answer type questions carrying 5 marks each.',
      'Section E consists of 3 source-based/case-based units of assessment of 4 marks each with sub-parts.'
    ],
    sections: [
      {
        id: 'sec-sci-a',
        title: 'SECTION A - Objective & Assertion-Reason Questions',
        instructions: 'Questions 1 to 20 carry 1 mark each.',
        totalMarks: 20,
        questions: [
          {
            id: 'sq1',
            questionNumber: 1,
            questionText: 'When aqueous solution of potassium iodide is added to lead nitrate solution, a precipitate is formed. What is the color of the precipitate and the compound formed?',
            marks: 1,
            type: 'MCQ',
            options: ['(A) White, Lead iodide', '(B) Yellow, Lead iodide', '(C) Yellow, Potassium nitrate', '(D) White, Lead oxide']
          },
          {
            id: 'sq2',
            questionNumber: 2,
            questionText: 'The focal length of a concave mirror is 20 cm. At what distance from the mirror should an object be placed so as to form an image at 30 cm in front of the mirror?',
            marks: 1,
            type: 'MCQ',
            options: ['(A) -60 cm', '(B) -30 cm', '(C) -12 cm', '(D) -40 cm']
          }
        ]
      },
      {
        id: 'sec-sci-b',
        title: 'SECTION B - Short Answer Conceptual Questions',
        instructions: 'Questions 21 to 26 carry 2 marks each.',
        totalMarks: 12,
        questions: [
          {
            id: 'sq21',
            questionNumber: 21,
            questionText: 'Why do ionic compounds have high melting points? Explain with the help of sodium chloride structure.',
            marks: 2,
            type: 'Short Answer'
          },
          {
            id: 'sq22',
            questionNumber: 22,
            questionText: 'Name the hormones secreted by thyroid and pancreas glands. Mention one function of each.',
            marks: 2,
            type: 'Short Answer'
          }
        ]
      }
    ],
    createdAt: '2026-09-18',
    createdBy: 'Mrs. Jayashree Sundaram (Vice Principal & Head of Sciences)'
  }
];

export const SAMPLE_MEETINGS: Meeting[] = [
  {
    id: 'meet-001',
    title: 'Grade 10 Parent-Teacher Conference (PTM - 1)',
    type: 'Parent-Teacher Meeting',
    date: '2026-10-28',
    time: '09:00 AM - 01:30 PM',
    venue: 'Auditorium & Classrooms 401-405',
    participants: 'Grade 10 Parents, Class Teachers, Subject Mentors',
    agenda: 'Discussion on Mid-term performance, CBSE Board registration, remedial coaching schedule, and career guidance seminars.',
    status: 'Scheduled',
    organizedBy: 'Academics Directorate',
    meetingScope: 'Class',
    classGrade: 'Grade 10',
    section: 'A'
  },
  {
    id: 'meet-002',
    title: 'Individual Academic Counseling: Aarav Sharma',
    type: 'Parent-Teacher Meeting',
    date: '2026-10-15',
    time: '02:30 PM - 03:15 PM',
    venue: 'Conference Room B',
    participants: 'Mr. Rajesh Sharma (Father), Mr. Arvind Swaminathan (Class Teacher)',
    agenda: 'Review of advanced physics olympiad preparation and attendance regularity.',
    status: 'Scheduled',
    organizedBy: 'Grade 10-A Mentor',
    meetingScope: 'Individual',
    isIndividual: true,
    classGrade: 'Grade 10',
    section: 'A',
    studentId: 'std-001',
    studentName: 'Aarav Sharma',
    parentName: 'Rajesh Sharma',
    parentPhone: '+91 98765 43210'
  }
];

export const SAMPLE_STAFF_ATTENDANCE: StaffAttendanceRecord[] = [
  { id: 'sa-01', date: '2026-09-30', staffId: 'stf-001', empId: 'TV-EMP-101', staffName: 'Dr. K. S. Ramanathan', department: 'Administration', role: 'Principal', status: 'Present', checkIn: '08:15 AM', checkOut: '05:00 PM', remarks: 'On campus' },
  { id: 'sa-02', date: '2026-09-30', staffId: 'stf-002', empId: 'TV-EMP-102', staffName: 'Mrs. Jayashree Sundaram', department: 'Academics', role: 'Vice Principal', status: 'Present', checkIn: '08:25 AM', checkOut: '04:30 PM', remarks: 'On campus' },
  { id: 'sa-03', date: '2026-09-30', staffId: 'stf-003', empId: 'TV-EMP-103', staffName: 'Mr. Arvind Swaminathan', department: 'Mathematics', role: 'Class Teacher', status: 'Present', checkIn: '08:20 AM', checkOut: '04:15 PM', remarks: 'Class 10-A attendance logged' },
  { id: 'sa-04', date: '2026-09-30', staffId: 'stf-004', empId: 'TV-EMP-104', staffName: 'Ms. Rebecca D\'Souza', department: 'English & Humanities', role: 'Teacher', status: 'Present', checkIn: '08:28 AM', checkOut: '04:00 PM' },
  { id: 'sa-05', date: '2026-09-30', staffId: 'stf-005', empId: 'TV-EMP-105', staffName: 'Mr. Manoj Kumar Sahu', department: 'Finance & Accounts', role: 'Accountant', status: 'Present', checkIn: '08:45 AM', checkOut: '05:30 PM', remarks: 'Fee Treasury active' }
];

export const SAMPLE_STAFF_LEAVE_REQUESTS: StaffLeaveRequest[] = [
  {
    id: 'lr-01',
    staffId: 'stf-004',
    staffName: 'Ms. Rebecca D\'Souza',
    department: 'English & Humanities',
    role: 'Teacher',
    leaveType: 'Casual Leave',
    fromDate: '2026-10-08',
    toDate: '2026-10-09',
    days: 2,
    reason: 'Family personal commitment at hometown.',
    appliedDate: '2026-09-28',
    status: 'Pending'
  },
  {
    id: 'lr-02',
    staffId: 'stf-003',
    staffName: 'Mr. Arvind Swaminathan',
    department: 'Mathematics',
    role: 'Class Teacher',
    leaveType: 'Duty Leave',
    fromDate: '2026-10-18',
    toDate: '2026-10-18',
    days: 1,
    reason: 'CBSE Regional Mathematics Teachers Colloquium.',
    appliedDate: '2026-09-25',
    status: 'Approved',
    approvedBy: 'Dr. K. S. Ramanathan (Principal)'
  }
];

export const SAMPLE_RAW_BIOMETRIC_PUNCHES: RawBiometricPunch[] = [
  // Today's punches: 2026-10-07
  // stf-001 Dr. Ramanathan: 09:07 AM IN, 06:04 PM OUT (7 min late, within 10m grace period)
  { id: 'bio-001', deviceId: 'BIO-GATE-A1', deviceLocation: 'Main Academic Block Portal 1', biometricUserId: 'TV-EMP-101', staffId: 'stf-001', timestamp: '2026-10-07T09:07:22', punchType: 'IN', verificationMode: 'FINGERPRINT', syncTimestamp: '2026-10-07T09:07:25' },
  { id: 'bio-002', deviceId: 'BIO-GATE-A1', deviceLocation: 'Main Academic Block Portal 1', biometricUserId: 'TV-EMP-101', staffId: 'stf-001', timestamp: '2026-10-07T18:04:15', punchType: 'OUT', verificationMode: 'FINGERPRINT', syncTimestamp: '2026-10-07T18:04:18' },

  // stf-002 Mrs. Jayashree Sundaram: 08:56 AM IN, 06:00 PM OUT (On-time, early by 4 min)
  { id: 'bio-003', deviceId: 'BIO-GATE-A2', deviceLocation: 'Faculty Wing Turnstile 2', biometricUserId: 'TV-EMP-102', staffId: 'stf-002', timestamp: '2026-10-07T08:56:10', punchType: 'IN', verificationMode: 'FACE', syncTimestamp: '2026-10-07T08:56:12' },
  { id: 'bio-004', deviceId: 'BIO-GATE-A2', deviceLocation: 'Faculty Wing Turnstile 2', biometricUserId: 'TV-EMP-102', staffId: 'stf-002', timestamp: '2026-10-07T18:00:30', punchType: 'OUT', verificationMode: 'FACE', syncTimestamp: '2026-10-07T18:00:33' },

  // stf-003 Mr. Arvind Swaminathan: 09:14 AM IN, 06:03 PM OUT (14 min late, over 10m grace)
  { id: 'bio-005', deviceId: 'BIO-GATE-A1', deviceLocation: 'Main Academic Block Portal 1', biometricUserId: 'TV-EMP-103', staffId: 'stf-003', timestamp: '2026-10-07T09:14:48', punchType: 'IN', verificationMode: 'RFID', syncTimestamp: '2026-10-07T09:14:50' },
  { id: 'bio-006', deviceId: 'BIO-GATE-A1', deviceLocation: 'Main Academic Block Portal 1', biometricUserId: 'TV-EMP-103', staffId: 'stf-003', timestamp: '2026-10-07T18:03:02', punchType: 'OUT', verificationMode: 'RFID', syncTimestamp: '2026-10-07T18:03:05' },

  // stf-004 Ms. Rebecca D'Souza: 11:15 AM IN, 03:30 PM OUT (4h 15m working -> triggers Half-Day PENDING APPROVAL)
  { id: 'bio-007', deviceId: 'BIO-GATE-A1', deviceLocation: 'Main Academic Block Portal 1', biometricUserId: 'TV-EMP-104', staffId: 'stf-004', timestamp: '2026-10-07T11:15:30', punchType: 'IN', verificationMode: 'FINGERPRINT', syncTimestamp: '2026-10-07T11:15:35' },
  { id: 'bio-008', deviceId: 'BIO-GATE-A1', deviceLocation: 'Main Academic Block Portal 1', biometricUserId: 'TV-EMP-104', staffId: 'stf-004', timestamp: '2026-10-07T15:30:12', punchType: 'OUT', verificationMode: 'FINGERPRINT', syncTimestamp: '2026-10-07T15:30:15' },

  // stf-005 Mr. Manoj Kumar Sahu: 09:02 AM IN, Missing OUT punch -> triggers MISSING PUNCH
  { id: 'bio-009', deviceId: 'BIO-GATE-B1', deviceLocation: 'Admin & Treasury Wing', biometricUserId: 'TV-EMP-105', staffId: 'stf-005', timestamp: '2026-10-07T09:02:18', punchType: 'IN', verificationMode: 'FINGERPRINT', syncTimestamp: '2026-10-07T09:02:20' }
];

export const SAMPLE_HALF_DAY_APPROVALS: HalfDayApprovalRequest[] = [
  {
    id: 'hd-req-001',
    staffId: 'stf-004',
    empId: 'TV-EMP-104',
    staffName: "Ms. Rebecca D'Souza",
    department: 'English & Humanities',
    date: '2026-10-07',
    shift: '09:00 AM - 06:00 PM',
    firstIn: '11:15 AM',
    lastOut: '03:30 PM',
    workingMinutes: 255,
    expectedMinutes: 540,
    reason: 'Medical consultation at Apollo Hospital afternoon slot.',
    biometricEventsSummary: 'Punched IN 11:15 AM at Portal 1, Punched OUT 03:30 PM at Portal 1.',
    calculatedStatus: 'PENDING_APPROVAL',
    potentialDeductionPercentage: 50,
    status: 'PENDING'
  },
  {
    id: 'hd-req-002',
    staffId: 'stf-003',
    empId: 'TV-EMP-103',
    staffName: 'Mr. Arvind Swaminathan',
    department: 'Mathematics',
    date: '2026-10-02',
    shift: '09:00 AM - 06:00 PM',
    firstIn: '09:00 AM',
    lastOut: '01:30 PM',
    workingMinutes: 270,
    expectedMinutes: 540,
    reason: 'Approved half-day for university curriculum advisory board meeting.',
    biometricEventsSummary: 'Punched IN 09:00 AM, Punched OUT 01:30 PM.',
    calculatedStatus: 'HALF_DAY',
    potentialDeductionPercentage: 50,
    status: 'APPROVED',
    reviewedBy: 'Dr. K. S. Ramanathan (Principal)',
    reviewedAt: '2026-10-02T16:00:00',
    reviewNotes: 'Official half-day sanctioned as per college policy.',
    finalAttendanceStatus: 'HALF_DAY'
  }
];

export const SAMPLE_ATTENDANCE_CORRECTIONS: AttendanceCorrectionRequest[] = [
  {
    id: 'cor-req-001',
    staffId: 'stf-005',
    empId: 'TV-EMP-105',
    staffName: 'Mr. Manoj Kumar Sahu',
    date: '2026-10-06',
    originalIn: '08:45 AM',
    originalOut: undefined,
    originalStatus: 'MISSING_PUNCH',
    correctedIn: '08:45 AM',
    correctedOut: '06:05 PM',
    reason: 'Forgot biometric punch while closing cash vaults and reconciliation books.',
    status: 'PENDING',
    requestedAt: '2026-10-07T08:30:00'
  }
];

export const SAMPLE_ITEM_DISTRIBUTIONS: ItemDistributionRecord[] = [
  {
    id: 'dist-01',
    itemId: 'inv-1',
    itemCode: 'STN-101',
    itemName: 'A4 Examination Answer Booklets (32 Pages)',
    category: 'Stationery',
    studentId: 'std-001',
    studentName: 'Aarav Sharma',
    admissionNo: 'TV-2026-0101',
    classGrade: 'Grade 10',
    section: 'A',
    quantity: 4,
    distributedDate: '2026-09-20',
    status: 'Distributed',
    remarks: 'Pre-board examination bundle'
  },
  {
    id: 'dist-02',
    itemId: 'inv-1',
    itemCode: 'STN-101',
    itemName: 'A4 Examination Answer Booklets (32 Pages)',
    category: 'Stationery',
    studentId: 'std-002',
    studentName: 'Diya Nair',
    admissionNo: 'TV-2026-0102',
    classGrade: 'Grade 10',
    section: 'A',
    quantity: 4,
    distributedDate: '2026-09-20',
    status: 'Distributed'
  }
];

export const SAMPLE_EVENTS: SchoolEvent[] = [
  {
    id: 'ev-001',
    title: '14th Grand Annual Day & Cultural Extravaganza',
    category: 'Annual Day',
    date: '2026-12-18',
    time: '04:30 PM onwards',
    venue: 'TEQVERSE Open Air Amphitheatre',
    description: 'Celebration of school milestone with student drama, orchestra, award ceremonies, and folk dances.',
    chiefGuest: 'Prof. C. N. Narayana Swamy (Vice Chancellor, State Technological University)',
    targetAudience: 'All Students, Parents, Alumni & Patrons',
    programSchedule: [
      { time: '04:30 PM', activity: 'Lighting of Lamp & Invocation' },
      { time: '05:00 PM', activity: 'Principal Academic Report 2026' },
      { time: '05:45 PM', activity: 'Merit Scholarship & Excellence Awards' },
      { time: '06:30 PM', activity: 'Mega Musical Theatrical Production' },
      { time: '08:00 PM', activity: 'National Anthem' }
    ]
  }
];

export const SAMPLE_VEHICLES: Vehicle[] = [
  { id: 'v-1', busNumber: 'Bus 01', registrationNo: 'KA-01-EQ-4419', capacity: 42, driverName: 'Manjunath Gowda', driverPhone: '+91 98450 11990', helperName: 'Ramesh', routeName: 'Route 1 (Marathahalli)', gpsStatus: 'Live Online', currentSpeedKmH: 34, currentLocationName: 'Kudlu Junction Signal' },
  { id: 'v-2', busNumber: 'Bus 02', registrationNo: 'KA-01-EQ-4420', capacity: 42, driverName: 'Shivanna Naik', driverPhone: '+91 98450 11991', helperName: 'Nagaraj', routeName: 'Route 2 (Bellandur Express)', gpsStatus: 'Live Online', currentSpeedKmH: 28, currentLocationName: 'Ecospace Underpass' },
  { id: 'v-3', busNumber: 'Bus 03', registrationNo: 'KA-01-EQ-4421', capacity: 48, driverName: 'Venkatesh Babu', driverPhone: '+91 98450 11992', helperName: 'Gopal', routeName: 'Route 4 (HSR - Silk Board)', gpsStatus: 'Live Online', currentSpeedKmH: 38, currentLocationName: 'HSR 27th Main' },
  { id: 'v-4', busNumber: 'Bus 04', registrationNo: 'KA-01-EQ-4422', capacity: 48, driverName: 'Anand Kumar', driverPhone: '+91 98450 11993', helperName: 'Basavaraj', routeName: 'Route 5 (Whitefield)', gpsStatus: 'Idle', currentSpeedKmH: 0, currentLocationName: 'Campus Bus Bay 4' }
];

export const SAMPLE_BOOKS: Book[] = [
  { id: 'bk-1', isbn: '978-0199535569', title: 'The Oxford Guide to English Grammar', author: 'John Eastwood', publisher: 'Oxford University Press', category: 'Language', totalCopies: 15, availableCopies: 11, shelfLocation: 'A-12' },
  { id: 'bk-2', isbn: '978-8120340071', title: 'Fundamentals of Physics (Class 10)', author: 'Halliday & Resnick', publisher: 'Wiley India', category: 'Science', totalCopies: 25, availableCopies: 19, shelfLocation: 'S-04' },
  { id: 'bk-3', isbn: '978-0143330837', title: 'Malgudi Days', author: 'R. K. Narayan', publisher: 'Penguin Classics', category: 'Fiction', totalCopies: 30, availableCopies: 22, shelfLocation: 'L-08' },
  { id: 'bk-4', isbn: '978-9388371342', title: 'Secondary School Mathematics (RS Aggarwal)', author: 'R. S. Aggarwal', publisher: 'Bharati Bhawan', category: 'Mathematics', totalCopies: 40, availableCopies: 31, shelfLocation: 'M-01' }
];

export const SAMPLE_INVENTORY: InventoryItem[] = [
  { id: 'inv-1', itemCode: 'STN-101', name: 'A4 Examination Answer Booklets (32 Pages)', category: 'Stationery', totalQuantity: 5000, availableQuantity: 3450, unit: 'Booklets', reorderLevel: 1000, supplier: 'National Paper Mills Ltd.', lastRestockedDate: '2026-08-01' },
  { id: 'inv-2', itemCode: 'SCI-202', name: 'Glass Beakers & Test Tube Sets (Borosil)', category: 'Science Lab', totalQuantity: 120, availableQuantity: 94, unit: 'Sets', reorderLevel: 25, supplier: 'Scientific Apparatus Corp.', lastRestockedDate: '2026-07-15' },
  { id: 'inv-3', itemCode: 'SPT-303', name: 'Cosco FIFA Standard Footballs (Size 5)', category: 'Sports', totalQuantity: 50, availableQuantity: 38, unit: 'Balls', reorderLevel: 10, supplier: 'Sports Zone Bangalore', lastRestockedDate: '2026-06-20' },
  { id: 'inv-4', itemCode: 'IT-404', name: 'USB Optical Mice & Keyboard Sets', category: 'Computer Lab', totalQuantity: 60, availableQuantity: 52, unit: 'Units', reorderLevel: 15, supplier: 'CompTech Solutions', lastRestockedDate: '2026-08-10' }
];

export const SAMPLE_STICKY_NOTES: StickyNote[] = [
  {
    id: 'note-1',
    title: 'Mid-Term Exam Moderation',
    content: 'Ensure all Mathematics and Physics question papers for Grade 10 are sealed and delivered to the examination cell by Thursday afternoon.',
    color: 'yellow',
    author: 'Dr. K. S. Ramanathan',
    authorRole: 'Principal',
    pinned: true,
    priority: 'Urgent',
    tags: ['Exams', 'Academics'],
    dueDate: '2026-10-05',
    createdAt: '2026-09-25T09:30:00.000Z',
    updatedAt: '2026-09-25T09:30:00.000Z'
  },
  {
    id: 'note-2',
    title: 'Follow-up Fee Defaulters (Term 1)',
    content: 'Send automated SMS reminders to parents with balance fee dues over ₹20,000 before the upcoming quarterly audit.',
    color: 'amber',
    author: 'Manoj Kumar Sahu',
    authorRole: 'Accountant',
    pinned: true,
    priority: 'High',
    tags: ['Accounts', 'Fees'],
    dueDate: '2026-10-10',
    createdAt: '2026-09-26T11:15:00.000Z',
    updatedAt: '2026-09-26T11:15:00.000Z'
  }
];

export const SAMPLE_PARENTS: Parent[] = [
  {
    id: 'prt-001',
    fatherName: 'Rajesh Sharma',
    motherName: 'Sunita Sharma',
    phone: '+91 98765 43210',
    email: 'rajesh.sharma@example.com',
    address: 'Flat 402, Oakwood Residency, HSR Layout Sector 2, Bengaluru',
    occupation: 'Senior Technical Lead',
    studentIds: ['std-001'],
    fatherPhone: '+91 98765 43210',
    fatherAadhaar: '5678-1234-9012',
    motherPhone: '+91 98765 43211',
    motherOccupation: 'Chartered Accountant',
    emergencyContact: '+91 98765 43210',
    bankName: 'State Bank of India',
    accountNumber: '39485729104',
    ifscCode: 'SBIN0011234',
    createdAt: '2026-01-01'
  },
  {
    id: 'prt-002',
    fatherName: 'Venkatraman Iyer',
    motherName: 'Meenakshi Iyer',
    phone: '+91 98401 23456',
    email: 'venkat.iyer@example.com',
    address: 'Plot 18, 5th Cross, Koramangala 4th Block, Bengaluru',
    occupation: 'Professor of Mathematics',
    studentIds: ['std-002'],
    fatherPhone: '+91 98401 23456',
    motherPhone: '+91 98401 23457',
    emergencyContact: '+91 98401 23456',
    createdAt: '2026-01-01'
  }
];

export const SAMPLE_SYLLABUS: SyllabusItem[] = [
  {
    id: 'syl-01',
    academicYear: '2026-2027',
    classGrade: 'Grade 10',
    section: 'A',
    subject: 'Mathematics (Standard)',
    teacherName: 'Mr. Arvind Swaminathan',
    chapterNumber: 1,
    chapterTitle: 'Real Numbers & Fundamental Theorem of Arithmetic',
    topics: ['Euclid Division Lemma', 'Irrationality Proofs', 'Decimal Expansions'],
    completionPercentage: 100,
    completionDate: '2026-07-20',
    status: 'Completed',
    remarks: 'Covered and tested in Unit Test 1'
  },
  {
    id: 'syl-02',
    academicYear: '2026-2027',
    classGrade: 'Grade 10',
    section: 'A',
    subject: 'Mathematics (Standard)',
    teacherName: 'Mr. Arvind Swaminathan',
    chapterNumber: 2,
    chapterTitle: 'Polynomials & Quadratic Equations',
    topics: ['Zeroes of Polynomial', 'Factorization Method', 'Discriminant & Nature of Roots'],
    completionPercentage: 85,
    completionDate: '2026-08-30',
    status: 'In Progress',
    remarks: 'Word problem drills pending'
  },
  {
    id: 'syl-03',
    academicYear: '2026-2027',
    classGrade: 'Grade 10',
    section: 'A',
    subject: 'Science (Physics & Chemistry)',
    teacherName: 'Mrs. Jayashree Sundaram',
    chapterNumber: 1,
    chapterTitle: 'Chemical Reactions and Equations',
    topics: ['Combination & Decomposition', 'Displacement', 'Oxidation & Reduction'],
    completionPercentage: 100,
    completionDate: '2026-07-25',
    status: 'Completed',
    remarks: 'Laboratory experiments verified'
  },
  {
    id: 'syl-04',
    academicYear: '2026-2027',
    classGrade: 'Grade 10',
    section: 'A',
    subject: 'Science (Physics & Chemistry)',
    teacherName: 'Mrs. Jayashree Sundaram',
    chapterNumber: 2,
    chapterTitle: 'Acids, Bases and Salts',
    topics: ['pH Scale', 'Neutralization', 'Bleaching Powder & Baking Soda'],
    completionPercentage: 70,
    completionDate: '2026-09-15',
    status: 'In Progress',
    remarks: 'Salts synthesis pending in practicals'
  }
];

export const SAMPLE_CALENDAR_EVENTS: AcademicCalendarEvent[] = [
  {
    id: 'cal-01',
    title: 'School Reopening & Term 1 Orientation',
    date: '2026-06-01',
    type: 'Working Day',
    description: 'First instructional day for Academic Year 2026-2027',
    isHoliday: false,
    academicYear: '2026-2027'
  },
  {
    id: 'cal-02',
    title: 'Independence Day Celebrations',
    date: '2026-08-15',
    type: 'Govt Holiday',
    description: 'National Flag hoisting, parade, and cultural assembly',
    isHoliday: true,
    academicYear: '2026-2027'
  },
  {
    id: 'cal-03',
    title: 'Mid-Term Board Examination 2026',
    date: '2026-10-12',
    endDate: '2026-10-24',
    type: 'Examination',
    description: 'Comprehensive mid-term evaluation for Grades 6 through 10',
    isHoliday: false,
    academicYear: '2026-2027'
  },
  {
    id: 'cal-04',
    title: 'Gandhi Jayanti',
    date: '2026-10-02',
    type: 'Govt Holiday',
    description: 'National holiday honoring Mahatma Gandhi',
    isHoliday: true,
    academicYear: '2026-2027'
  },
  {
    id: 'cal-05',
    title: 'Annual Sports Meet & Athletic Championship',
    date: '2026-11-14',
    type: 'Event',
    description: 'Track and field events, relay races, and awards ceremony',
    isHoliday: false,
    academicYear: '2026-2027'
  },
  {
    id: 'cal-06',
    title: 'Winter Vacation / Christmas Recess',
    date: '2026-12-24',
    endDate: '2027-01-02',
    type: 'Vacation',
    description: 'Institutional winter holiday break',
    isHoliday: true,
    academicYear: '2026-2027'
  }
];

export const SAMPLE_INVENTORY_TRANSACTIONS: InventoryTransaction[] = [
  {
    id: 'itx-01',
    itemId: 'inv-1',
    itemCode: 'STN-101',
    itemName: 'A4 Examination Answer Booklets (32 Pages)',
    type: 'Stock In',
    quantity: 2000,
    date: '2026-08-01',
    recordedBy: 'Super Admin',
    remarks: 'Bulk procurement from National Paper Mills Ltd.'
  },
  {
    id: 'itx-02',
    itemId: 'inv-1',
    itemCode: 'STN-101',
    itemName: 'A4 Examination Answer Booklets (32 Pages)',
    type: 'Stock Out',
    quantity: 1550,
    date: '2026-09-15',
    recordedBy: 'Super Admin',
    remarks: 'Dispatched to Grade 10 Examination Cell'
  }
];

export const SAMPLE_ROLE_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'audit-role-001',
    userId: 'usr-admin',
    userName: 'Master System Administrator',
    userRole: 'Super Admin',
    action: 'UPDATE',
    module: 'user-roles',
    recordId: 'role-cashier',
    recordName: 'Cashier',
    changesSummary: 'Applied Cashier Preset: Granted View/Create/Edit on Fees & Daybook Accounts; Restricted Staff, HR Payroll & User Roles',
    timestamp: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
    reversible: true,
    isReversed: false
  },
  {
    id: 'audit-role-002',
    userId: 'usr-admin',
    userName: 'Master System Administrator',
    userRole: 'Super Admin',
    action: 'UPDATE',
    module: 'user-roles',
    recordId: 'role-cashier',
    recordName: 'Cashier',
    changesSummary: 'Restricted Staff Directory & HR Payroll view permissions for Cashier role',
    timestamp: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    reversible: true,
    isReversed: false
  },
  {
    id: 'audit-role-003',
    userId: 'usr-admin',
    userName: 'Master System Administrator',
    userRole: 'Super Admin',
    action: 'UPDATE',
    module: 'user-roles',
    recordId: 'role-teacher',
    recordName: 'Teacher',
    changesSummary: 'Applied Academic Teacher Preset: Granted Attendance, Exam Marks Entry & Class Timetable access; Restricted Fee Treasury',
    timestamp: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    reversible: true,
    isReversed: false
  },
  {
    id: 'audit-role-004',
    userId: 'usr-admin',
    userName: 'Master System Administrator',
    userRole: 'Super Admin',
    action: 'CREATE',
    module: 'user-roles',
    recordId: 'role-accountant',
    recordName: 'Accountant',
    changesSummary: 'Created Accountant Role with Fee Treasury, Daybook Ledgers, and Voucher Posting permissions',
    timestamp: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
    reversible: true,
    isReversed: false
  },
  {
    id: 'audit-role-005',
    userId: 'usr-admin',
    userName: 'Master System Administrator',
    userRole: 'Super Admin',
    action: 'CONFIG',
    module: 'user-roles',
    recordId: 'role-super-admin',
    recordName: 'Super Admin',
    changesSummary: 'Initial System Bootstrap: Initialized Super Admin root master authority across all 20 ERP modules',
    timestamp: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    reversible: false,
    isReversed: false
  }
];

export const SAMPLE_OCR_DOCUMENTS: OcrExtractedDocument[] = [
  {
    id: 'OCR-SAMPLE-01',
    documentType: 'Aadhaar / National ID',
    fileName: 'Aarav_Sharma_Aadhaar_Scan.pdf',
    fileSize: 312000,
    classification: 'Identity Document',
    confidence: 99,
    status: 'Approved',
    approvedBy: 'Super Admin (Registrar)',
    approvedAt: '2026-09-12T10:30:00Z',
    mappedStudentId: 'std-001',
    createdAt: '2026-09-12T10:28:00Z',
    rawText: 'GOVERNMENT OF INDIA\nUNIQUE IDENTIFICATION AUTHORITY OF INDIA\nName: Aarav Sharma\nDOB: 14/05/2012\nGender: Male\nAadhaar: 4892 1049 8812\nAddress: Flat 402, Royal Residency, Electronic City, Bengaluru - 560100',
    extractedFields: [
      { label: 'Scholar Name', fieldKey: 'studentName', value: 'Aarav Sharma', confidence: 99, category: 'Personal' },
      { label: 'Date of Birth', fieldKey: 'dob', value: '2012-05-14', confidence: 99, category: 'Personal' },
      { label: 'Gender', fieldKey: 'gender', value: 'Male', confidence: 99, category: 'Personal' },
      { label: 'Aadhaar Number', fieldKey: 'aadhaarNo', value: '4892 1049 8812', confidence: 98, category: 'Identity' },
      { label: 'Father Name', fieldKey: 'fatherName', value: 'Rajesh Sharma', confidence: 96, category: 'Parental' },
      { label: 'Residential Address', fieldKey: 'address', value: 'Flat 402, Royal Residency, Electronic City', confidence: 95, category: 'Contact' },
      { label: 'Pincode', fieldKey: 'pincode', value: '560100', confidence: 98, category: 'Contact' }
    ]
  },
  {
    id: 'OCR-SAMPLE-02',
    documentType: 'Academic Marksheet (10th / Board Memo)',
    fileName: 'Ananya_Iyer_Grade10_BoardMarksheet.pdf',
    fileSize: 450000,
    classification: 'Academic Document',
    confidence: 97,
    status: 'Approved',
    approvedBy: 'Super Admin (Registrar)',
    approvedAt: '2026-08-20T14:15:00Z',
    mappedStudentId: 'std-002',
    createdAt: '2026-08-20T14:10:00Z',
    rawText: 'CENTRAL BOARD OF SECONDARY EDUCATION\nSTATEMENT OF MARKS - SECONDARY SCHOOL EXAMINATION 2026\nRoll No: 2026104829 | Scholar: Ananya Iyer | School: TEQVERSE Model Public School\nSubjects:\nEnglish: 92 | Mathematics: 95 | Science: 91 | Social Science: 89 | Hindi: 88\nTotal Marks: 455 / 500 | Grade: A1 | Result: PASSED',
    extractedFields: [
      { label: 'Student Name', fieldKey: 'studentName', value: 'Ananya Iyer', confidence: 99, category: 'Academic' },
      { label: 'Roll Number', fieldKey: 'rollNo', value: '2026104829', confidence: 98, category: 'Academic' },
      { label: 'Total Marks', fieldKey: 'totalMarks', value: '455', confidence: 98, category: 'Performance' },
      { label: 'Max Marks', fieldKey: 'maxMarks', value: '500', confidence: 99, category: 'Performance' },
      { label: 'Overall Grade', fieldKey: 'grade', value: 'A1', confidence: 98, category: 'Performance' },
      { label: 'Percentage', fieldKey: 'percentage', value: '91.0%', confidence: 97, category: 'Performance' },
      { label: 'Result', fieldKey: 'result', value: 'PASSED (Distinction)', confidence: 99, category: 'Performance' }
    ],
    extractedTable: {
      headers: ['Subject Name', 'Max Marks', 'Marks Obtained', 'Grade'],
      rows: [
        ['English Communicative', '100', '92', 'A1'],
        ['Mathematics Standard', '100', '95', 'A1'],
        ['Science (Physics/Chem/Bio)', '100', '91', 'A1'],
        ['Social Science', '100', '89', 'A2'],
        ['Hindi Course-A', '100', '88', 'A2']
      ]
    }
  }
];

const STORAGE_KEY_SCHOOL_STORE = 'teqverse_school_store_v2';

export function loadSchoolStore(): SchoolStoreData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SCHOOL_STORE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!parsed.stickyNotes || !Array.isArray(parsed.stickyNotes)) {
        parsed.stickyNotes = SAMPLE_STICKY_NOTES;
      }
      if (!parsed.notes || !Array.isArray(parsed.notes)) {
        parsed.notes = SAMPLE_STICKY_NOTES;
      }
      if (!parsed.students || !Array.isArray(parsed.students)) {
        parsed.students = SAMPLE_STUDENTS;
      }
      if (!parsed.staff || !Array.isArray(parsed.staff)) {
        parsed.staff = SAMPLE_STAFF;
      }
      if (!parsed.exams || !Array.isArray(parsed.exams)) {
        parsed.exams = SAMPLE_EXAMS;
      }
      if (!parsed.classes || !Array.isArray(parsed.classes)) {
        parsed.classes = INITIAL_CLASSES;
      }
      if (!parsed.subjects || !Array.isArray(parsed.subjects)) {
        parsed.subjects = INITIAL_SUBJECTS;
      }
      if (!parsed.feeHeads || !Array.isArray(parsed.feeHeads)) {
        parsed.feeHeads = SAMPLE_FEE_HEADS;
      }
      if (!parsed.payments || !Array.isArray(parsed.payments)) {
        parsed.payments = SAMPLE_PAYMENTS;
      }
      if (!parsed.vehicles || !Array.isArray(parsed.vehicles)) {
        parsed.vehicles = SAMPLE_VEHICLES;
      }
      if (!parsed.books || !Array.isArray(parsed.books)) {
        parsed.books = SAMPLE_BOOKS;
      }
      if (!parsed.hostelBlocks || !Array.isArray(parsed.hostelBlocks)) {
        parsed.hostelBlocks = INITIAL_HOSTEL_BLOCKS;
      }
      if (!parsed.hostelRooms || !Array.isArray(parsed.hostelRooms)) {
        parsed.hostelRooms = INITIAL_HOSTEL_ROOMS;
      }
      if (!parsed.hostelStudents || !Array.isArray(parsed.hostelStudents)) {
        parsed.hostelStudents = INITIAL_HOSTEL_STUDENTS;
      }
      if (!parsed.hostelLeaves || !Array.isArray(parsed.hostelLeaves)) {
        parsed.hostelLeaves = INITIAL_HOSTEL_LEAVES;
      }
      if (!parsed.vouchers || !Array.isArray(parsed.vouchers)) {
        parsed.vouchers = INITIAL_ACCOUNT_VOUCHERS;
      }
      if (!parsed.staffAttendance || !Array.isArray(parsed.staffAttendance)) {
        parsed.staffAttendance = SAMPLE_STAFF_ATTENDANCE;
      }
      if (!parsed.staffLeaveRequests || !Array.isArray(parsed.staffLeaveRequests)) {
        parsed.staffLeaveRequests = SAMPLE_STAFF_LEAVE_REQUESTS;
      }
      if (!parsed.itemDistributions || !Array.isArray(parsed.itemDistributions)) {
        parsed.itemDistributions = SAMPLE_ITEM_DISTRIBUTIONS;
      }
      if (!parsed.parents || !Array.isArray(parsed.parents)) {
        parsed.parents = SAMPLE_PARENTS;
      }
      if (!parsed.syllabus || !Array.isArray(parsed.syllabus)) {
        parsed.syllabus = SAMPLE_SYLLABUS;
      }
      if (!parsed.calendarEvents || !Array.isArray(parsed.calendarEvents)) {
        parsed.calendarEvents = SAMPLE_CALENDAR_EVENTS;
      }
      if (!parsed.inventoryTransactions || !Array.isArray(parsed.inventoryTransactions)) {
        parsed.inventoryTransactions = SAMPLE_INVENTORY_TRANSACTIONS;
      }
      if (!parsed.questionPapers || !Array.isArray(parsed.questionPapers) || parsed.questionPapers.length === 0) {
        parsed.questionPapers = SAMPLE_BOARD_QUESTION_PAPERS;
      }
      if (!parsed.auditLogs || !Array.isArray(parsed.auditLogs) || parsed.auditLogs.length === 0) {
        parsed.auditLogs = SAMPLE_ROLE_AUDIT_LOGS;
      }
      
      // PURGE ALL PREDEFINED DEMO ROLES COMPLETELY (Preserve ONLY Super Admin and user-created custom roles)
      const legacyDemoRoleNames = ['Teacher', 'Accountant', 'HR Manager', 'Transport Manager', 'Transport Fleet Manager', 'Librarian', 'Principal', 'School Admin', 'Receptionist', 'Staff'];
      let existingRoles: CustomRole[] = Array.isArray(parsed.roles) && parsed.roles.length > 0 ? parsed.roles : INITIAL_CUSTOM_ROLES;
      existingRoles = existingRoles.filter(r => !legacyDemoRoleNames.includes(r.name));
      
      // Always ensure Super Admin is active with full 10 permissions
      if (!existingRoles.some(r => r.name === 'Super Admin')) {
        existingRoles.unshift(INITIAL_CUSTOM_ROLES[0]);
      } else {
        existingRoles = existingRoles.map(r => (r.name === 'Super Admin' ? INITIAL_CUSTOM_ROLES[0] : r));
      }
      parsed.roles = existingRoles;

      // Ensure appUsers respects deletions and contains only admin unless client created accounts
      let existingUsers: AppUser[] = Array.isArray(parsed.appUsers) && parsed.appUsers.length > 0 ? parsed.appUsers : INITIAL_APP_USERS;
      const legacyDemoEmails = ['teacher@teqverse.edu', 'accounts@teqverse.edu', 'hr@teqverse.edu', 'transport@teqverse.edu', 'librarian@teqverse.edu', 'principal@teqverse.edu'];
      existingUsers = existingUsers.filter(u => !legacyDemoEmails.includes(u.email.toLowerCase()));
      if (!existingUsers.some(u => u.username === 'admin@teqverse.edu' || u.username === 'admin')) {
        existingUsers.unshift(INITIAL_APP_USERS[0]);
      }
      parsed.appUsers = existingUsers;

      if (!parsed.aiSettings) {
        parsed.aiSettings = {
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
        };
      }
      if (!Array.isArray(parsed.ocrDocuments)) {
        parsed.ocrDocuments = SAMPLE_OCR_DOCUMENTS;
      }
      if (!Array.isArray(parsed.aiAuditLogs)) {
        parsed.aiAuditLogs = [];
      }
      if (!Array.isArray(parsed.rawBiometricPunches) || parsed.rawBiometricPunches.length === 0) {
        parsed.rawBiometricPunches = SAMPLE_RAW_BIOMETRIC_PUNCHES;
      }
      if (!Array.isArray(parsed.halfDayApprovals)) {
        parsed.halfDayApprovals = SAMPLE_HALF_DAY_APPROVALS;
      }
      if (!Array.isArray(parsed.attendanceCorrections)) {
        parsed.attendanceCorrections = SAMPLE_ATTENDANCE_CORRECTIONS;
      }
      if (!parsed.payrollPolicy) {
        parsed.payrollPolicy = DEFAULT_PAYROLL_POLICY;
      }
      if (!Array.isArray(parsed.salaryStructures) || parsed.salaryStructures.length === 0) {
        parsed.salaryStructures = (parsed.staff || SAMPLE_STAFF).map((s: TeacherStaff) => createDefaultSalaryStructure(s));
      }

      saveSchoolStore(parsed);
      return parsed;
    }
  } catch (e) {
    console.error('Failed to load school store from storage', e);
  }

  const initial: SchoolStoreData = {
    profile: INITIAL_SCHOOL_PROFILE,
    classes: INITIAL_CLASSES,
    subjects: INITIAL_SUBJECTS,
    students: SAMPLE_STUDENTS,
    staff: SAMPLE_STAFF,
    feeHeads: SAMPLE_FEE_HEADS,
    payments: SAMPLE_PAYMENTS,
    vouchers: INITIAL_ACCOUNT_VOUCHERS,
    hostelBlocks: INITIAL_HOSTEL_BLOCKS,
    hostelRooms: INITIAL_HOSTEL_ROOMS,
    hostelStudents: INITIAL_HOSTEL_STUDENTS,
    hostelLeaves: INITIAL_HOSTEL_LEAVES,
    roles: INITIAL_CUSTOM_ROLES,
    appUsers: INITIAL_APP_USERS,
    exams: SAMPLE_EXAMS,
    examSchedules: SAMPLE_EXAM_SCHEDULES,
    questionPapers: SAMPLE_BOARD_QUESTION_PAPERS,
    meetings: SAMPLE_MEETINGS,
    events: SAMPLE_EVENTS,
    vehicles: SAMPLE_VEHICLES,
    books: SAMPLE_BOOKS,
    inventory: SAMPLE_INVENTORY,
    itemDistributions: SAMPLE_ITEM_DISTRIBUTIONS,
    staffAttendance: SAMPLE_STAFF_ATTENDANCE,
    staffLeaveRequests: SAMPLE_STAFF_LEAVE_REQUESTS,
    rawBiometricPunches: SAMPLE_RAW_BIOMETRIC_PUNCHES,
    halfDayApprovals: SAMPLE_HALF_DAY_APPROVALS,
    attendanceCorrections: SAMPLE_ATTENDANCE_CORRECTIONS,
    payrollPolicy: DEFAULT_PAYROLL_POLICY,
    salaryStructures: SAMPLE_STAFF.map(s => createDefaultSalaryStructure(s)),
    stickyNotes: SAMPLE_STICKY_NOTES,
    parents: SAMPLE_PARENTS,
    syllabus: SAMPLE_SYLLABUS,
    calendarEvents: SAMPLE_CALENDAR_EVENTS,
    inventoryTransactions: SAMPLE_INVENTORY_TRANSACTIONS,
    auditLogs: SAMPLE_ROLE_AUDIT_LOGS,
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
    ocrDocuments: SAMPLE_OCR_DOCUMENTS,
    aiAuditLogs: [],
    certificates: [
      {
        id: 'cert-01',
        certificateNo: 'TV-BONA-2026-0041',
        studentId: 'std-001',
        studentName: 'Aarav Sharma',
        fatherName: 'Rajesh Sharma',
        admissionNo: 'TV-2026-0101',
        classGrade: 'Grade 10',
        section: 'A',
        type: 'Bonafide',
        issueDate: '2026-09-10',
        reason: 'Passport and Visa Application',
        conduct: 'Exemplary',
        academicYear: '2026-2027',
        issuedBy: 'Dr. K. S. Ramanathan'
      },
      {
        id: 'cert-02',
        certificateNo: 'TV-STUD-2026-0082',
        studentId: 'std-001',
        studentName: 'Aarav Sharma',
        fatherName: 'Rajesh Sharma',
        admissionNo: 'TV-2026-0101',
        classGrade: 'Grade 10',
        section: 'A',
        type: 'Study-cum-Conduct',
        fromClass: 'Grade 1',
        toClass: 'Grade 3',
        fromAcademicYear: '2023-2024',
        toAcademicYear: '2025-2026',
        dob: '2011-04-14',
        mediumOfInstruction: 'English',
        motherTongue: 'Hindi',
        issueDate: '2026-09-25',
        reason: 'Higher Admission & Residential State Certificate Verification',
        conduct: 'Exemplary & Diligent',
        academicYear: '2026-2027',
        issuedBy: 'Dr. K. S. Ramanathan'
      }
    ]
  };

  saveSchoolStore(initial);
  return initial;
}

export function getLastSaveTime(): string {
  try {
    const raw = localStorage.getItem('teqverse_last_save_time');
    if (raw) {
      const d = new Date(raw);
      if (!isNaN(d.getTime())) {
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
    }
  } catch (e) {
    // Ignore error
  }
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function saveSchoolStore(data: SchoolStoreData): void {
  try {
    localStorage.setItem(STORAGE_KEY_SCHOOL_STORE, JSON.stringify(data));
    const nowIso = new Date().toISOString();
    localStorage.setItem('teqverse_last_save_time', nowIso);
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('teqverse_store_saved', { detail: { timestamp: nowIso } }));
      }, 0);
    }
  } catch (e) {
    console.error('Failed to persist school store', e);
  }
}

export function resetToCleanSchool(schoolName = 'My School'): SchoolStoreData {
  const clean: SchoolStoreData = {
    profile: {
      ...INITIAL_SCHOOL_PROFILE,
      name: schoolName
    },
    classes: INITIAL_CLASSES,
    subjects: INITIAL_SUBJECTS,
    students: [],
    staff: [SAMPLE_STAFF[0]], // Leave admin/principal
    feeHeads: SAMPLE_FEE_HEADS,
    payments: [],
    vouchers: [],
    hostelBlocks: INITIAL_HOSTEL_BLOCKS,
    hostelRooms: INITIAL_HOSTEL_ROOMS,
    hostelStudents: [],
    hostelLeaves: [],
    roles: INITIAL_CUSTOM_ROLES,
    appUsers: INITIAL_APP_USERS,
    exams: [],
    examSchedules: [],
    meetings: [],
    events: [],
    vehicles: [],
    books: [],
    inventory: [],
    certificates: [],
    stickyNotes: []
  };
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

/**
 * Escapes a cell value for standard CSV compatibility
 */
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
  // If string contains comma, quote, or newline, escape double quotes and wrap
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return `"${str}"`;
}

/**
 * Generic CSV exporter that converts an array of objects to CSV format,
 * prepends UTF-8 BOM for Microsoft Excel compatibility, and triggers browser download.
 *
 * @param data Array of records to export
 * @param filename Name of the file (e.g., 'students_2026.csv')
 * @param columns Optional explicit column mappings with custom headers and formatters
 */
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
      // 1. Generate Headers from column definitions
      const headerRow = columns.map(c => escapeCsvCell(c.header)).join(',');
      csvContent += headerRow + '\r\n';

      // 2. Generate Data Rows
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
      // Auto-extract keys from the first object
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

    // Include UTF-8 BOM (\uFEFF) so Excel properly parses non-ASCII characters and currencies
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

/**
 * Generic simple CSV parser that converts a CSV string into an array of key-value objects
 */
export function parseCsvString<T = Record<string, string>>(csvText: string): T[] {
  if (!csvText || typeof csvText !== 'string') return [];

  const lines = csvText.split(/\r\n|\n|\r/).filter(l => l.trim().length > 0);
  if (lines.length < 2) return [];

  // Helper to split row by comma respecting quotes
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

