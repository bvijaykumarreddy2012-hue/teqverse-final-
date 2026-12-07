import React, { useState, useMemo } from 'react';
import {
  UserPlus,
  Users,
  FileCheck,
  Clock,
  CheckCircle2,
  Plus,
  Search,
  Filter,
  ArrowRight,
  Phone,
  Mail,
  Calendar,
  Building,
  FileText,
  Sparkles,
  Eye,
  Trash2,
  Printer,
  Check,
  AlertTriangle,
  ShieldCheck,
  GraduationCap
} from 'lucide-react';
import { SchoolStoreData, Student, UserRole } from '../types';
import { AdmissionApplicationForm } from '../components/AdmissionApplicationForm';
import { apiClient } from '../services/apiClient';
import { syncEngine } from '../services/syncEngine';

export interface AdmissionEnquiryRecord {
  id: string;
  enquiryNo: string;
  studentName: string;
  applyingClass: string;
  section: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  channel: 'Online Portal' | 'Walk-In Desk' | 'Mobile App' | 'Phone Enquiry';
  applicationDate: string;
  stage:
    | '1. Enquiry'
    | '2. Application'
    | '3. Document Verification'
    | '4. Seat Allocation'
    | '5. Fee Payment'
    | '6. Confirmed';
  status: 'Approved' | 'Pending' | 'Verified' | 'Document Pending' | 'Waiting List';
  documentsSubmitted: string[];
  remarks?: string;
}

const DEFAULT_ENQUIRIES: AdmissionEnquiryRecord[] = [
  {
    id: 'enq-001',
    enquiryNo: 'ADM2026001',
    studentName: 'Aadhya Reddy',
    applyingClass: 'Grade 1',
    section: 'A',
    parentName: 'Srinivas Reddy',
    parentPhone: '+91 98765 43210',
    parentEmail: 'srinivas.reddy@example.com',
    channel: 'Online Portal',
    applicationDate: '2026-06-12',
    stage: '6. Confirmed',
    status: 'Approved',
    documentsSubmitted: ['Birth Certificate', 'Aadhaar Card', 'Passport Size Photo', 'Address Proof'],
    remarks: 'Admission fee paid via UPI. Roll number allotted.'
  },
  {
    id: 'enq-002',
    enquiryNo: 'ADM2026002',
    studentName: 'Rohan Kumar',
    applyingClass: 'Grade 4',
    section: 'A',
    parentName: 'Mahesh Kumar',
    parentPhone: '+91 98450 11223',
    parentEmail: 'mahesh.k@example.com',
    channel: 'Walk-In Desk',
    applicationDate: '2026-06-11',
    stage: '2. Application',
    status: 'Pending',
    documentsSubmitted: ['Birth Certificate', 'Aadhaar Card', 'Passport Size Photo'],
    remarks: 'Scheduled for campus interaction tomorrow at 10:30 AM.'
  },
  {
    id: 'enq-003',
    enquiryNo: 'ADM2026003',
    studentName: 'Meera Sharma',
    applyingClass: 'Grade 6',
    section: 'B',
    parentName: 'Vikram Sharma',
    parentPhone: '+91 99001 22334',
    parentEmail: 'vikram.sharma@example.com',
    channel: 'Mobile App',
    applicationDate: '2026-06-10',
    stage: '4. Seat Allocation',
    status: 'Verified',
    documentsSubmitted: [
      'Birth Certificate',
      'Aadhaar Card',
      'Previous School TC',
      'Mark Sheets',
      'Passport Size Photo',
      'Address Proof'
    ],
    remarks: 'All 6 statutory documents verified by Registrar.'
  },
  {
    id: 'enq-004',
    enquiryNo: 'ADM2026004',
    studentName: 'Sai Teja',
    applyingClass: 'Grade 8',
    section: 'A',
    parentName: 'Ramesh Babu',
    parentPhone: '+91 94401 55667',
    parentEmail: 'ramesh.babu@example.com',
    channel: 'Online Portal',
    applicationDate: '2026-06-09',
    stage: '3. Document Verification',
    status: 'Document Pending',
    documentsSubmitted: ['Birth Certificate', 'Aadhaar Card', 'Mark Sheets'],
    remarks: 'Previous School Original TC pending submission.'
  },
  {
    id: 'enq-005',
    enquiryNo: 'ADM2026005',
    studentName: 'Keerthi Patel',
    applyingClass: 'Grade 3',
    section: 'A',
    parentName: 'Harish Patel',
    parentPhone: '+91 98860 77889',
    parentEmail: 'harish.patel@example.com',
    channel: 'Walk-In Desk',
    applicationDate: '2026-06-08',
    stage: '6. Confirmed',
    status: 'Approved',
    documentsSubmitted: [
      'Birth Certificate',
      'Aadhaar Card',
      'Previous School TC',
      'Mark Sheets',
      'Passport Size Photo',
      'Address Proof'
    ],
    remarks: 'Enrolled and assigned to Grade 3 - Section A.'
  },
  {
    id: 'enq-006',
    enquiryNo: 'ADM2026006',
    studentName: 'Devansh Nair',
    applyingClass: 'Grade 1',
    section: 'B',
    parentName: 'Arun Nair',
    parentPhone: '+91 97400 33445',
    parentEmail: 'arun.nair@example.com',
    channel: 'Phone Enquiry',
    applicationDate: '2026-06-07',
    stage: '4. Seat Allocation',
    status: 'Waiting List',
    documentsSubmitted: ['Birth Certificate', 'Aadhaar Card', 'Passport Size Photo'],
    remarks: 'Waitlisted #1 for Grade 1 Section A.'
  }
];

const SUPPORTED_DOCUMENTS = [
  'Birth Certificate',
  'Aadhaar Card',
  'Previous School TC',
  'Mark Sheets',
  'Passport Size Photo',
  'Address Proof'
];

const ADMISSION_STEPS = [
  { step: 1, title: 'Enquiry', subtitle: 'Receive enquiries online/offline' },
  { step: 2, title: 'Application', subtitle: 'Fill admission form' },
  { step: 3, title: 'Document Verification', subtitle: 'Verify documents & eligibility' },
  { step: 4, title: 'Seat Allocation', subtitle: 'Assign class, section & roll no' },
  { step: 5, title: 'Fee Payment', subtitle: 'Collect admission fees' },
  { step: 6, title: 'Confirmation', subtitle: 'Generate admission no & receipt' }
];

interface AdmissionsEnrolmentsViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onNavigate: (tab: any) => void;
  currentRole?: UserRole;
}

export const AdmissionsEnrolmentsView: React.FC<AdmissionsEnrolmentsViewProps> = ({
  store,
  onUpdateStore,
  onNavigate
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'enquiries' | 'seats' | 'new-application'>('overview');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [classFilter, setClassFilter] = useState('All');
  const [isNewEnquiryOpen, setIsNewEnquiryOpen] = useState(false);
  const [convertingEnquiry, setConvertingEnquiry] = useState<AdmissionEnquiryRecord | null>(null);

  // New Enquiry Form State
  const [enqStudentName, setEnqStudentName] = useState('');
  const [enqClass, setEnqClass] = useState('Grade 1');
  const [enqSection, setEnqSection] = useState('A');
  const [enqParentName, setEnqParentName] = useState('');
  const [enqParentPhone, setEnqParentPhone] = useState('');
  const [enqParentEmail, setEnqParentEmail] = useState('');
  const [enqChannel, setEnqChannel] = useState<AdmissionEnquiryRecord['channel']>('Walk-In Desk');
  const [enqDocs, setEnqDocs] = useState<string[]>(['Birth Certificate', 'Aadhaar Card', 'Passport Size Photo']);
  const [enqRemarks, setEnqRemarks] = useState('');

  const enquiries: AdmissionEnquiryRecord[] = useMemo(() => {
    if (Array.isArray(store.admissionEnquiries) && store.admissionEnquiries.length > 0) {
      return store.admissionEnquiries;
    }
    return DEFAULT_ENQUIRIES;
  }, [store.admissionEnquiries]);

  const filteredEnquiries = useMemo(() => {
    return enquiries.filter(e => {
      const q = searchTerm.toLowerCase();
      const matchesSearch =
        !q ||
        e.studentName.toLowerCase().includes(q) ||
        e.enquiryNo.toLowerCase().includes(q) ||
        e.parentName.toLowerCase().includes(q) ||
        e.parentPhone.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'All' || e.status === statusFilter;
      const matchesClass = classFilter === 'All' || e.applyingClass === classFilter;
      return matchesSearch && matchesStatus && matchesClass;
    });
  }, [enquiries, searchTerm, statusFilter, classFilter]);

  const seatMatrix = useMemo(() => {
    const classes = store.classes || [];
    return classes.map(cls => {
      const capacity = Number(cls.maxStudents || 40) * (Array.isArray(cls.sections) ? cls.sections.length : 1);
      const enrolled = (store.students || []).filter(
        s => !s.isDeleted && s.classGrade === cls.name && (s.status || 'Active') === 'Active'
      ).length;
      const waitlisted = enquiries.filter(
        e => e.applyingClass === cls.name && e.status === 'Waiting List'
      ).length;
      const available = Math.max(0, capacity - enrolled);
      return {
        id: cls.id || cls.name,
        className: cls.name,
        sections: Array.isArray(cls.sections) ? cls.sections.join(', ') : 'A',
        capacity,
        enrolled,
        available,
        waitlisted,
        utilizationPct: capacity > 0 ? Math.min(100, Math.round((enrolled / capacity) * 100)) : 0
      };
    });
  }, [store.classes, store.students, enquiries]);

  const persistEnquiries = (updatedList: AdmissionEnquiryRecord[]) => {
    onUpdateStore(prev => ({
      ...prev,
      admissionEnquiries: updatedList
    }));
    syncEngine.enqueueOperation(
      'admission_enquiry' as any,
      'UPDATE',
      updatedList[0]?.id || `enq-sync-${Date.now()}`,
      { enquiries: updatedList },
      1
    );
    apiClient.post('/api/erp/admissions-enquiries', { enquiries: updatedList }).catch(() => {});
  };

  const handleCreateEnquiry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!enqStudentName.trim() || !enqParentPhone.trim()) return;
    const nextEnq: AdmissionEnquiryRecord = {
      id: `enq-${Date.now()}`,
      enquiryNo: `ADM2026${String(enquiries.length + 101).padStart(3, '0')}`,
      studentName: enqStudentName.trim(),
      applyingClass: enqClass,
      section: enqSection,
      parentName: enqParentName.trim() || 'Parent / Guardian',
      parentPhone: enqParentPhone.trim(),
      parentEmail: enqParentEmail.trim(),
      channel: enqChannel,
      applicationDate: new Date().toISOString().split('T')[0],
      stage: enqDocs.length >= 4 ? '3. Document Verification' : '1. Enquiry',
      status: enqDocs.length >= 4 ? 'Verified' : 'Pending',
      documentsSubmitted: enqDocs,
      remarks: enqRemarks.trim() || 'New admission enquiry registered.'
    };
    persistEnquiries([nextEnq, ...enquiries]);
    setEnqStudentName('');
    setEnqParentName('');
    setEnqParentPhone('');
    setEnqParentEmail('');
    setEnqRemarks('');
    setIsNewEnquiryOpen(false);
  };

  const handleAdvanceStage = (enq: AdmissionEnquiryRecord) => {
    const stages: AdmissionEnquiryRecord['stage'][] = [
      '1. Enquiry',
      '2. Application',
      '3. Document Verification',
      '4. Seat Allocation',
      '5. Fee Payment',
      '6. Confirmed'
    ];
    const currIdx = stages.indexOf(enq.stage);
    const nextStage = stages[Math.min(stages.length - 1, currIdx + 1)];
    const nextStatus: AdmissionEnquiryRecord['status'] =
      nextStage === '6. Confirmed'
        ? 'Approved'
        : nextStage === '4. Seat Allocation' || nextStage === '5. Fee Payment'
        ? 'Verified'
        : nextStage === '3. Document Verification'
        ? 'Document Pending'
        : 'Pending';

    const updated = enquiries.map(item =>
      item.id === enq.id ? { ...item, stage: nextStage, status: nextStatus } : item
    );
    persistEnquiries(updated);
  };

  const handleConvertEnquiryToAdmission = (enq: AdmissionEnquiryRecord) => {
    setConvertingEnquiry(enq);
    setActiveSubTab('new-application');
  };

  if (activeSubTab === 'new-application') {
    const initialStudentData: Student | null = convertingEnquiry
      ? {
          id: `std-${Date.now()}`,
          firstName: convertingEnquiry.studentName.split(' ')[0] || convertingEnquiry.studentName,
          lastName: convertingEnquiry.studentName.split(' ').slice(1).join(' ') || '',
          admissionNo: convertingEnquiry.enquiryNo,
          classGrade: convertingEnquiry.applyingClass,
          section: convertingEnquiry.section || 'A',
          fatherName: convertingEnquiry.parentName,
          parentName: convertingEnquiry.parentName,
          parentPhone: convertingEnquiry.parentPhone,
          fatherPhone: convertingEnquiry.parentPhone,
          parentEmail: convertingEnquiry.parentEmail,
          status: 'Active'
        }
      : null;

    return (
      <AdmissionApplicationForm
        store={store}
        initialStudent={initialStudentData}
        onBack={() => {
          setConvertingEnquiry(null);
          setActiveSubTab('overview');
        }}
        onSaveStudent={async newStudent => {
          const response = await apiClient.post('/api/v1/students', { ...newStudent, version: 1 });
          if ((response.status !== 200 && response.status !== 201) || !response.data?.student) {
            throw new Error(response.error || 'Admission was not saved to the school database. Please try again.');
          }
          const persistedStudent = {
            ...newStudent,
            ...response.data.student,
            version: response.data.student.version || 1
          };
          const updatedEnquiries = enquiries.map(item =>
            convertingEnquiry && item.id === convertingEnquiry.id
              ? { ...item, stage: '6. Confirmed' as const, status: 'Approved' as const }
              : item
          );
          onUpdateStore(prev => ({
            ...prev,
            students: [persistedStudent, ...prev.students.filter(student => student.id !== persistedStudent.id)],
            admissionEnquiries: updatedEnquiries
          }));
          setConvertingEnquiry(null);
          onNavigate('students');
        }}
        onViewStudent={() => {
          setConvertingEnquiry(null);
          onNavigate('students');
        }}
      />
    );
  }

  const totalEnquiriesCount = enquiries.length;
  const applicationsCount = enquiries.filter(e => e.stage !== '1. Enquiry').length;
  const admittedCount =
    enquiries.filter(e => e.status === 'Approved').length +
    (store.students || []).filter(s => !s.isDeleted).length;
  const waitingCount = enquiries.filter(e => e.status === 'Waiting List').length;

  return (
    <div className="tv-module-page tv-module-admissions space-y-5">
      {/* Top Module Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-cyan-300 border border-blue-500/20">
              MODULE 04
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Simplify • Automate • Enrol Faster
            </span>
          </div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white mt-1 flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-blue-600 dark:text-cyan-400" />
            Admissions & Enrolments Hub
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage the complete admission lifecycle from enquiry to enrolment with digital document verification, seat allocation & fee confirmation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsNewEnquiryOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
            Log Walk-In / Online Enquiry
          </button>
          <button
            type="button"
            onClick={() => {
              setConvertingEnquiry(null);
              setActiveSubTab('new-application');
            }}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-blue-600/20 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            + New Admission Application
          </button>
        </div>
      </div>

      {/* KPI Summary Cards (Matching Catalogue Page 5) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Total Enquiries</span>
            <span className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <FileText className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">{totalEnquiriesCount}</div>
          <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            ↑ 12% from last month (Web, App & Walk-in)
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Applications Processed</span>
            <span className="p-2 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <FileCheck className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">{applicationsCount}</div>
          <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            ↑ 18% application conversion rate
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Admitted Students</span>
            <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">{admittedCount}</div>
          <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-1">
            ↑ 25% enrolled with Admission No
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Waiting List</span>
            <span className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">{waitingCount}</div>
          <div className="text-[11px] font-bold text-amber-600 dark:text-amber-400 mt-1">
            Auto-allocated as seat quota opens
          </div>
        </div>
      </div>

      {/* 6-Step Admission Process Flow Banner (Matching Catalogue Page 5) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-3 min-w-0">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
            6-Step Digital Admission Process Flow
          </h2>
          <span className="max-w-full sm:max-w-[58%] whitespace-normal break-words text-left sm:text-right text-[11px] text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
            Supported Documents: {SUPPORTED_DOCUMENTS.join(' • ')}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {ADMISSION_STEPS.map(s => (
            <div
              key={s.step}
              className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center">
                  {s.step}
                </span>
                {s.step < 6 && <ArrowRight className="w-3.5 h-3.5 text-slate-400" />}
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">{s.title}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{s.subtitle}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { key: 'overview', label: 'Recent Applications & Enquiries' },
          { key: 'seats', label: 'Seat Management & Waiting List' }
        ].map(t => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveSubTab(t.key as any)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === t.key
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeSubTab === 'overview' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-4">
          {/* Search & Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search by applicant name, ADM number, parent or phone..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <option value="All">All Statuses</option>
                <option value="Approved">Approved</option>
                <option value="Verified">Verified</option>
                <option value="Pending">Pending</option>
                <option value="Document Pending">Document Pending</option>
                <option value="Waiting List">Waiting List</option>
              </select>

              <select
                value={classFilter}
                onChange={e => setClassFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                <option value="All">All Classes</option>
                {(store.classes || []).map(c => (
                  <option key={c.id || c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Applications & Enquiries Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-black uppercase text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-3">App / Enquiry No</th>
                  <th className="py-2.5 px-3">Student Name</th>
                  <th className="py-2.5 px-3">Class</th>
                  <th className="py-2.5 px-3">Parent & Contact</th>
                  <th className="py-2.5 px-3">Channel & Date</th>
                  <th className="py-2.5 px-3">Verified Documents</th>
                  <th className="py-2.5 px-3">Pipeline Stage</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800 text-xs">
                {filteredEnquiries.map(enq => (
                  <tr key={enq.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3 font-mono font-bold text-blue-600 dark:text-cyan-400">
                      {enq.enquiryNo}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">{enq.studentName}</div>
                      {enq.remarks && (
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {enq.remarks}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-700 dark:text-slate-300">
                      {enq.applyingClass} ({enq.section})
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">{enq.parentName}</div>
                      <div className="text-[10px] text-slate-500">{enq.parentPhone}</div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
                        {enq.channel}
                      </span>
                      <div className="text-[10px] text-slate-400 mt-0.5">{enq.applicationDate}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        {enq.documentsSubmitted.length} / 6 Docs
                      </div>
                      <div className="text-[10px] text-slate-500 truncate max-w-[160px]">
                        {enq.documentsSubmitted.join(', ')}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-cyan-300 text-[10px] font-bold">
                        {enq.stage}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          enq.status === 'Approved' || enq.status === 'Verified'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : enq.status === 'Document Pending'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {enq.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {enq.stage !== '6. Confirmed' && (
                          <button
                            type="button"
                            onClick={() => handleAdvanceStage(enq)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[10px] cursor-pointer"
                            title="Advance to next admission stage"
                          >
                            Next Step
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleConvertEnquiryToAdmission(enq)}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[10px] cursor-pointer"
                        >
                          {enq.status === 'Approved' ? 'View Form' : 'Enrol Student'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeSubTab === 'seats' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Class-Wise Seat Intake Capacity & Waiting List
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time seat utilization across all classes and sections for Academic Year {store.profile.academicYear || '2026-2027'}.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {seatMatrix.map(row => (
              <div
                key={row.id}
                className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-black text-slate-900 dark:text-white">{row.className}</div>
                    <div className="text-[10px] text-slate-500">Sections: {row.sections}</div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-600 dark:text-cyan-300">
                    {row.utilizationPct}% Filled
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full"
                    style={{ width: `${row.utilizationPct}%` }}
                  />
                </div>

                <div className="grid grid-cols-4 gap-2 pt-1 text-center">
                  <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-400">Intake</div>
                    <div className="text-xs font-black text-slate-800 dark:text-slate-200">{row.capacity}</div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-400">Admitted</div>
                    <div className="text-xs font-black text-emerald-600">{row.enrolled}</div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-400">Available</div>
                    <div className="text-xs font-black text-blue-600">{row.available}</div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800">
                    <div className="text-[10px] text-slate-400">Waitlist</div>
                    <div className="text-xs font-black text-amber-600">{row.waitlisted}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New Walk-in / Online Enquiry Modal */}
      {isNewEnquiryOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-blue-600" />
                Register New Admission Enquiry
              </h3>
              <button
                type="button"
                onClick={() => setIsNewEnquiryOpen(false)}
                className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleCreateEnquiry} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Student Full Name *</label>
                  <input
                    type="text"
                    required
                    value={enqStudentName}
                    onChange={e => setEnqStudentName(e.target.value)}
                    placeholder="e.g. Aadhya Reddy"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Applying Class</label>
                  <select
                    value={enqClass}
                    onChange={e => setEnqClass(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  >
                    {(store.classes || []).map(c => (
                      <option key={c.id || c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Parent / Guardian Name</label>
                  <input
                    type="text"
                    value={enqParentName}
                    onChange={e => setEnqParentName(e.target.value)}
                    placeholder="e.g. Srinivas Reddy"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Parent Mobile *</label>
                  <input
                    type="text"
                    required
                    value={enqParentPhone}
                    onChange={e => setEnqParentPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Enquiry Channel</label>
                  <select
                    value={enqChannel}
                    onChange={e => setEnqChannel(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  >
                    <option value="Walk-In Desk">Walk-In Desk</option>
                    <option value="Online Portal">Online Portal</option>
                    <option value="Mobile App">Mobile App</option>
                    <option value="Phone Enquiry">Phone Enquiry</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Preferred Section</label>
                  <input
                    type="text"
                    value={enqSection}
                    onChange={e => setEnqSection(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Documents Presented for Verification
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {SUPPORTED_DOCUMENTS.map(doc => {
                    const checked = enqDocs.includes(doc);
                    return (
                      <label
                        key={doc}
                        className="flex items-center gap-1.5 p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setEnqDocs(prev =>
                              checked ? prev.filter(d => d !== doc) : [...prev, doc]
                            )
                          }
                        />
                        <span className="text-[11px]">{doc}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Counselor Remarks</label>
                <input
                  type="text"
                  value={enqRemarks}
                  onChange={e => setEnqRemarks(e.target.value)}
                  placeholder="Optional counsellor note or follow-up date"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewEnquiryOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                >
                  Save Enquiry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
