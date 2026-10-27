import React, { useState, useMemo } from 'react';
import {
  GraduationCap,
  Users,
  CalendarCheck,
  IndianRupee,
  BookOpen,
  Award,
  Bell,
  Calendar,
  MessageSquare,
  FileText,
  Download,
  CheckCircle2,
  Clock,
  Send,
  Plus,
  Sparkles,
  CreditCard
} from 'lucide-react';
import { SchoolStoreData, Student, FeePayment } from '../types';
import { syncEngine } from '../services/syncEngine';
import { apiClient } from '../services/apiClient';

export interface HomeworkAssignmentItem {
  id: string;
  title: string;
  subject: string;
  classGrade: string;
  section: string;
  assignedBy: string;
  dueDate: string;
  status: 'Completed' | 'Pending' | 'Submitted';
  description: string;
  resourceType: 'Homework' | 'E-Book / Notes' | 'Worksheet';
}

const DEFAULT_HOMEWORK: HomeworkAssignmentItem[] = [
  {
    id: 'hw-001',
    title: 'Quadratic Equations & Polynomials Practice Set 4',
    subject: 'Mathematics',
    classGrade: 'Grade 10',
    section: 'A',
    assignedBy: 'S. Lakshmi (Mathematics)',
    dueDate: '2026-06-25',
    status: 'Completed',
    description: 'Solve Q1 to Q15 from NCERT Exemplar Chapter 4 and upload notebook scan.',
    resourceType: 'Homework'
  },
  {
    id: 'hw-002',
    title: 'Light: Reflection & Refraction Ray Diagrams Lab Sheet',
    subject: 'Science',
    classGrade: 'Grade 10',
    section: 'A',
    assignedBy: 'P. Reddy (Science)',
    dueDate: '2026-06-27',
    status: 'Pending',
    description: 'Complete concave mirror ray diagrams for 6 object positions.',
    resourceType: 'Worksheet'
  },
  {
    id: 'hw-003',
    title: 'First Flight: Nelson Mandela Long Walk to Freedom Notes',
    subject: 'English',
    classGrade: 'Grade 10',
    section: 'A',
    assignedBy: 'M. Farheen (English)',
    dueDate: '2026-06-28',
    status: 'Pending',
    description: 'Read annotated summary PDF and prepare 5 comprehension answers.',
    resourceType: 'E-Book / Notes'
  },
  {
    id: 'hw-004',
    title: 'Python Functions & File Handling Lab Exercise',
    subject: 'Computer Science',
    classGrade: 'Grade 10',
    section: 'A',
    assignedBy: 'Dr. R. Subramanian',
    dueDate: '2026-06-30',
    status: 'Completed',
    description: 'Write a Python program to read student marks from CSV and compute grade distribution.',
    resourceType: 'Homework'
  }
];

interface ParentStudentPortalViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onNavigate: (tab: any) => void;
  currentRole?: string;
}

export const ParentStudentPortalView: React.FC<ParentStudentPortalViewProps> = ({
  store,
  onUpdateStore,
  onNavigate
}) => {
  const activeStudents = useMemo(
    () => (store.students || []).filter(s => !s.isDeleted),
    [store.students]
  );

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    activeStudents[0]?.id || 'std-001'
  );
  const [portalMode, setPortalMode] = useState<'parent' | 'student'>('parent');
  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'homework' | 'timetable' | 'fees' | 'leaves' | 'messages'
  >('dashboard');

  // New Homework / Assignment Modal (for Teacher/Admin) or Student Submission
  const [isAddHomeworkOpen, setIsAddHomeworkOpen] = useState(false);
  const [hwTitle, setHwTitle] = useState('');
  const [hwSubject, setHwSubject] = useState('Mathematics');
  const [hwDueDate, setHwDueDate] = useState(new Date().toISOString().split('T')[0]);
  const [hwType, setHwType] = useState<HomeworkAssignmentItem['resourceType']>('Homework');
  const [hwDesc, setHwDesc] = useState('');

  // Parent Leave Application State
  const [leaveFrom, setLeaveFrom] = useState(new Date().toISOString().split('T')[0]);
  const [leaveTo, setLeaveTo] = useState(new Date().toISOString().split('T')[0]);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveBanner, setLeaveBanner] = useState<string | null>(null);

  // Direct Teacher Communication State
  const [teacherMessage, setTeacherMessage] = useState('');
  const [selectedTeacher, setSelectedTeacher] = useState('Class Teacher - Mathematics');
  const [messageBanner, setMessageBanner] = useState<string | null>(null);

  const selectedStudent: Student = useMemo(() => {
    return (
      activeStudents.find(s => s.id === selectedStudentId) ||
      activeStudents[0] || {
        id: 'std-001',
        firstName: 'Aaditya',
        lastName: 'Reddy',
        admissionNo: 'ADM20260012',
        classGrade: 'Grade 8',
        section: 'A',
        parentName: 'Srinivas Reddy',
        parentPhone: '+91 98765 43210'
      }
    );
  }, [activeStudents, selectedStudentId]);

  const homeworkList: HomeworkAssignmentItem[] = useMemo(() => {
    if (Array.isArray(store.homeworkAssignments) && store.homeworkAssignments.length > 0) {
      return store.homeworkAssignments;
    }
    return DEFAULT_HOMEWORK;
  }, [store.homeworkAssignments]);

  const studentPayments = useMemo(() => {
    return (store.payments || []).filter(
      p => p.studentId === selectedStudent.id || p.admissionNo === selectedStudent.admissionNo
    );
  }, [store.payments, selectedStudent]);

  const totalPaid = studentPayments.reduce((acc, p) => acc + Number(p.paidAmount || 0), 0) || 25000;
  const dueBalance = Number(selectedStudent.feeBalance ?? 5000);

  const handleToggleHomeworkStatus = (hwId: string) => {
    const updated = homeworkList.map(h =>
      h.id === hwId
        ? { ...h, status: (h.status === 'Completed' ? 'Pending' : 'Completed') as HomeworkAssignmentItem['status'] }
        : h
    );
    onUpdateStore(prev => ({ ...prev, homeworkAssignments: updated }));
    syncEngine.enqueueOperation('homework_assignment' as any, 'UPDATE', hwId, { homeworkAssignments: updated }, 1);
  };

  const handleCreateHomework = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hwTitle.trim()) return;
    const newHw: HomeworkAssignmentItem = {
      id: `hw-${Date.now()}`,
      title: hwTitle.trim(),
      subject: hwSubject,
      classGrade: selectedStudent.classGrade || 'Grade 10',
      section: selectedStudent.section || 'A',
      assignedBy: 'Class Faculty',
      dueDate: hwDueDate,
      status: 'Pending',
      description: hwDesc.trim() || 'Complete the assigned chapter questions.',
      resourceType: hwType
    };
    const updated = [newHw, ...homeworkList];
    onUpdateStore(prev => ({ ...prev, homeworkAssignments: updated }));
    syncEngine.enqueueOperation('homework_assignment' as any, 'CREATE', newHw.id, newHw, 1);
    setHwTitle('');
    setHwDesc('');
    setIsAddHomeworkOpen(false);
  };

  const handlePayOnlineNow = () => {
    if (dueBalance <= 0) return;
    const newPayment: FeePayment = {
      id: `pay-${Date.now()}`,
      receiptNo: `FR2026-${String((store.payments || []).length + 125).padStart(5, '0')}`,
      studentId: selectedStudent.id,
      studentName: `${selectedStudent.firstName} ${selectedStudent.lastName}`.trim(),
      admissionNo: selectedStudent.admissionNo,
      classGrade: selectedStudent.classGrade,
      section: selectedStudent.section,
      date: new Date().toISOString().split('T')[0],
      feeHead: 'Term Tuition & Digital Portal Fee',
      totalAmount: dueBalance,
      discount: 0,
      fine: 0,
      paidAmount: dueBalance,
      dueAmount: 0,
      paymentMode: 'UPI',
      status: 'Paid',
      collectedBy: 'Parent Online Portal (UPI)'
    };

    onUpdateStore(prev => ({
      ...prev,
      payments: [newPayment, ...(prev.payments || [])],
      students: prev.students.map(s =>
        s.id === selectedStudent.id ? { ...s, feeBalance: 0 } : s
      )
    }));
  };

  const handleSubmitLeaveRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveReason.trim()) return;
    const entry = {
      id: `stu-leave-${Date.now()}`,
      studentId: selectedStudent.id,
      studentName: `${selectedStudent.firstName} ${selectedStudent.lastName}`,
      classGrade: selectedStudent.classGrade,
      fromDate: leaveFrom,
      toDate: leaveTo,
      reason: leaveReason.trim(),
      status: 'Pending Approval',
      submittedAt: new Date().toISOString()
    };
    onUpdateStore(prev => ({
      ...prev,
      studentLeaveRequests: [entry, ...(prev.studentLeaveRequests || [])]
    }));
    setLeaveReason('');
    setLeaveBanner('Leave application submitted to Class Teacher & Principal for approval.');
    setTimeout(() => setLeaveBanner(null), 4000);
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherMessage.trim()) return;
    const msg = {
      id: `ptm-msg-${Date.now()}`,
      studentName: `${selectedStudent.firstName} ${selectedStudent.lastName}`,
      recipient: selectedTeacher,
      message: teacherMessage.trim(),
      timestamp: new Date().toISOString()
    };
    onUpdateStore(prev => ({
      ...prev,
      parentMessages: [msg, ...(prev.parentMessages || [])]
    }));
    apiClient.post('/api/erp/parent-messages', msg).catch(() => {});
    setTeacherMessage('');
    setMessageBanner(`Direct message delivered to ${selectedTeacher}.`);
    setTimeout(() => setMessageBanner(null), 4000);
  };

  const completedHwCount = homeworkList.filter(h => h.status === 'Completed').length;
  const pendingHwCount = homeworkList.length - completedHwCount;

  return (
    <div className="space-y-5">
      {/* Top Portal Banner (Matching Catalogue Page 12 — Module 11) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
              MODULE 11
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Stay Connected • Stay Informed • A Stronger School Community
            </span>
          </div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white mt-1 flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Welcome, {selectedStudent.firstName} {selectedStudent.lastName}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {selectedStudent.classGrade} - Section {selectedStudent.section} | Admission No:{' '}
            <strong className="text-slate-700 dark:text-slate-200">{selectedStudent.admissionNo}</strong> | Parent:{' '}
            {selectedStudent.fatherName || selectedStudent.parentName || 'Guardian'}
          </p>
        </div>

        {/* Multiple Child Support Switcher & Portal Role Toggle */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setPortalMode('parent')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                portalMode === 'parent'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Parent Portal
            </button>
            <button
              type="button"
              onClick={() => setPortalMode('student')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                portalMode === 'student'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Student Portal
            </button>
          </div>

          <select
            value={selectedStudent.id}
            onChange={e => setSelectedStudentId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-slate-100"
            title="Switch Child Profile (Multiple Child Support)"
          >
            {activeStudents.map(st => (
              <option key={st.id} value={st.id}>
                Child: {st.firstName} {st.lastName} ({st.classGrade}-{st.section})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 Key Portal Cards (Matching Catalogue Page 12 Screenshot: Attendance, Fees Status, Assignments, Exam Results) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Attendance</span>
            <CalendarCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2">92%</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">This Month • Regular Punctuality</div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Fees Status</span>
            <IndianRupee className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">
            ₹{totalPaid.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] font-bold mt-1 flex items-center gap-2">
            <span className="text-emerald-600">Paid</span>
            <span className="text-rose-500">• Due ₹{dueBalance.toLocaleString('en-IN')}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Assignments & Homework</span>
            <BookOpen className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">{homeworkList.length}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {completedHwCount} Completed • {pendingHwCount} Pending
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Exam Results</span>
            <Award className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2">A</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Average Grade • Top 10% Percentile</div>
        </div>
      </div>

      {/* Portal Navigation Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { key: 'dashboard', label: 'Portal Overview & Timetable' },
          { key: 'homework', label: 'Homework & Study Material' },
          { key: 'fees', label: 'Online Fee Payment & Receipts' },
          { key: 'leaves', label: 'Leave Requests' },
          { key: 'messages', label: 'Direct Teacher Communication' }
        ].map(tab => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
              activeTab === tab.key
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'dashboard' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Today's Timetable */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-600" />
                Today's Class Timetable ({selectedStudent.classGrade} - {selectedStudent.section})
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('timetable')}
                className="text-xs font-bold text-blue-600 dark:text-cyan-400 cursor-pointer"
              >
                View Full Schedule
              </button>
            </div>

            <div className="divide-y divide-slate-200/60 dark:divide-slate-800 text-xs">
              {[
                { time: '08:30 AM', subject: 'Mathematics', room: 'Room 101', faculty: 'S. Lakshmi' },
                { time: '09:30 AM', subject: 'Science (Physics & Chem)', room: 'Room 102', faculty: 'P. Reddy' },
                { time: '10:30 AM', subject: 'English Literature', room: 'Room 103', faculty: 'M. Farheen' },
                { time: '11:30 AM', subject: 'Social Studies', room: 'Room 104', faculty: 'R. Kumar' },
                { time: '12:30 PM', subject: 'Computer Science & AI', room: 'Lab 1', faculty: 'Dr. R. Subramanian' }
              ].map((slot, i) => (
                <div key={i} className="py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-blue-600 dark:text-cyan-400">{slot.time}</span>
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{slot.subject}</div>
                      <div className="text-[10px] text-slate-500">Faculty: {slot.faculty}</div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                    {slot.room}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Announcements & Upcoming Events */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-500" />
                Recent Announcements & School Events
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('events')}
                className="text-xs font-bold text-blue-600 dark:text-cyan-400 cursor-pointer"
              >
                Event Calendar
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              {[
                {
                  title: 'Annual Day Rehearsal & Cultural Fest',
                  date: '25 Jun 2026',
                  category: 'Events',
                  color: 'bg-blue-500/10 text-blue-600'
                },
                {
                  title: 'Term 1 Fee Payment Last Date Notice',
                  date: '20 Jun 2026',
                  category: 'Finance',
                  color: 'bg-emerald-500/10 text-emerald-600'
                },
                {
                  title: 'Parent Teacher Meeting (PTM) — Auditorium',
                  date: '12 Jun 2026',
                  category: 'Academics',
                  color: 'bg-purple-500/10 text-purple-600'
                },
                {
                  title: 'Inter-House Science & Robotics Exhibition',
                  date: '28 Jun 2026',
                  category: 'Exhibition',
                  color: 'bg-amber-500/10 text-amber-600'
                }
              ].map((item, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 flex items-center justify-between"
                >
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white">{item.title}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">Scheduled: {item.date}</div>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${item.color}`}>
                    {item.category}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'homework' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Homework, Notes, E-Books & Learning Resources
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Access daily class assignments, study notes, and digital worksheets.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAddHomeworkOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Publish Homework / Study Material
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {homeworkList.map(hw => (
              <div
                key={hw.id}
                className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">
                      {hw.subject} • {hw.resourceType}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        hw.status === 'Completed'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {hw.status}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{hw.title}</div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{hw.description}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px]">
                  <span className="text-slate-500">
                    Due: <strong>{hw.dueDate}</strong> • By {hw.assignedBy}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleHomeworkStatus(hw.id)}
                    className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[10px] cursor-pointer"
                  >
                    {hw.status === 'Completed' ? 'Mark Pending' : 'Mark Completed'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'fees' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Online Fee Payment & Instant Digital Receipts
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pay school fees via UPI, Card, Net Banking or Wallet and download verified QR receipts.
              </p>
            </div>
            {dueBalance > 0 && (
              <button
                type="button"
                onClick={handlePayOnlineNow}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <CreditCard className="w-4 h-4" />
                Pay Pending Due (₹{dueBalance.toLocaleString('en-IN')}) via UPI
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-black uppercase text-slate-500">
                  <th className="py-2.5 px-3">Receipt No</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Fee Head</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-3">Paid Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                {studentPayments.length > 0 ? (
                  studentPayments.map(p => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-600">{p.receiptNo}</td>
                      <td className="py-2.5 px-3">{p.date}</td>
                      <td className="py-2.5 px-3 font-semibold">{p.feeHead}</td>
                      <td className="py-2.5 px-3">{p.paymentMode}</td>
                      <td className="py-2.5 px-3 font-bold text-emerald-600">
                        ₹{Number(p.paidAmount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-[10px] font-bold">
                          Paid
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      Standard Term 1 Receipt (₹25,000 Paid). Click "Pay Pending Due" above to record instant online payment.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'leaves' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs max-w-2xl space-y-4">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">
            Submit Student Leave Request
          </h3>
          {leaveBanner && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              {leaveBanner}
            </div>
          )}
          <form onSubmit={handleSubmitLeaveRequest} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">From Date</label>
                <input
                  type="date"
                  value={leaveFrom}
                  onChange={e => setLeaveFrom(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">To Date</label>
                <input
                  type="date"
                  value={leaveTo}
                  onChange={e => setLeaveTo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Reason for Leave *</label>
              <textarea
                rows={3}
                required
                value={leaveReason}
                onChange={e => setLeaveReason(e.target.value)}
                placeholder="Specify medical reason or family function details..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
            >
              Submit Leave Request
            </button>
          </form>
        </div>
      )}

      {activeTab === 'messages' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs max-w-2xl space-y-4">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">
            Direct Communication with Teachers & Administration
          </h3>
          {messageBanner && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              {messageBanner}
            </div>
          )}
          <form onSubmit={handleSendMessage} className="space-y-3 text-xs">
            <div>
              <label className="block font-bold mb-1">Select Recipient Teacher / Desk</label>
              <select
                value={selectedTeacher}
                onChange={e => setSelectedTeacher(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="Class Teacher - Mathematics (S. Lakshmi)">
                  Class Teacher - Mathematics (S. Lakshmi)
                </option>
                <option value="Science Faculty (P. Reddy)">Science Faculty (P. Reddy)</option>
                <option value="Principal Office">Principal Office</option>
                <option value="Transport Coordinator">Transport Coordinator</option>
                <option value="Accounts & Fee Desk">Accounts & Fee Desk</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Your Message *</label>
              <textarea
                rows={3}
                required
                value={teacherMessage}
                onChange={e => setTeacherMessage(e.target.value)}
                placeholder="Write your query or PTM appointment request..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Send Secure Message
            </button>
          </form>
        </div>
      )}

      {/* Publish Homework Modal */}
      {isAddHomeworkOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              Publish Homework / Study Material
            </h3>
            <form onSubmit={handleCreateHomework} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Assignment Title *</label>
                <input
                  type="text"
                  required
                  value={hwTitle}
                  onChange={e => setHwTitle(e.target.value)}
                  placeholder="e.g. Chapter 5 Trigonometry Exercise 5.2"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Subject</label>
                  <input
                    type="text"
                    value={hwSubject}
                    onChange={e => setHwSubject(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Resource Type</label>
                  <select
                    value={hwType}
                    onChange={e => setHwType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  >
                    <option value="Homework">Homework</option>
                    <option value="E-Book / Notes">E-Book / Notes</option>
                    <option value="Worksheet">Worksheet</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Due Date</label>
                <input
                  type="date"
                  value={hwDueDate}
                  onChange={e => setHwDueDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Instructions</label>
                <textarea
                  rows={3}
                  value={hwDesc}
                  onChange={e => setHwDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddHomeworkOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                >
                  Publish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
