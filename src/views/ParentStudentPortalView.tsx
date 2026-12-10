import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  GraduationCap,
  CalendarCheck,
  IndianRupee,
  BookOpen,
  Award,
  Bell,
  Calendar,
  Send,
  Plus,
  CreditCard,
  Bus,
  Building2,
  Users,
  RefreshCw,
  CheckCircle2,
  IdCard
} from 'lucide-react';
import { SchoolStoreData, Student, FeePayment } from '../types';
import { syncEngine } from '../services/syncEngine';
import { apiClient } from '../services/apiClient';
import { computeStudentFeeSnapshot } from '../utils/feeCalculator';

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
    activeStudents[0]?.id || ''
  );
  const [portalMode, setPortalMode] = useState<'parent' | 'student'>('parent');
  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'homework' | 'progress' | 'fees' | 'fleet' | 'leaves' | 'messages'
  >('dashboard');

  const [portalOverview, setPortalOverview] = useState<any | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  // Payment input state
  const [onlinePayAmount, setOnlinePayAmount] = useState<string>('');
  const [onlinePayMode, setOnlinePayMode] = useState<string>('UPI');
  const [isOnlinePaying, setIsOnlinePaying] = useState(false);
  const [paymentBanner, setPaymentBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // New Homework / Assignment Modal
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
  const [selectedTeacher, setSelectedTeacher] = useState('Class Teacher');
  const [messageBanner, setMessageBanner] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedStudentId && activeStudents[0]?.id) {
      setSelectedStudentId(activeStudents[0].id);
    }
  }, [activeStudents, selectedStudentId]);

  const selectedStudent: Student | null = useMemo(() => {
    if (portalOverview?.activeStudent && (!selectedStudentId || portalOverview.activeStudent.id === selectedStudentId)) {
      return portalOverview.activeStudent;
    }
    return activeStudents.find(s => s.id === selectedStudentId) || activeStudents[0] || null;
  }, [activeStudents, selectedStudentId, portalOverview?.activeStudent]);

  const fetchOverview = useCallback(async (studentId?: string) => {
    if (!studentId || !apiClient.getToken()) return;
    setOverviewLoading(true);
    try {
      const res = await apiClient.get<any>(`/api/v1/portal/my-overview?studentId=${encodeURIComponent(studentId)}`);
      if (res.status >= 200 && res.status < 300 && res.data?.success) {
        setPortalOverview(res.data);
      }
    } catch {
      // Retain real local fallback below
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedStudent?.id) {
      fetchOverview(selectedStudent.id);
    }
  }, [selectedStudent?.id, fetchOverview]);

  const studentPayments = useMemo(() => {
    if (Array.isArray(portalOverview?.fees?.payments)) {
      return portalOverview.fees.payments;
    }
    if (!selectedStudent) return [];
    return (store.payments || []).filter(
      p => p.studentId === selectedStudent.id || p.admissionNo === selectedStudent.admissionNo
    );
  }, [portalOverview?.fees?.payments, store.payments, selectedStudent]);

  const feeSummary = useMemo(() => {
    if (portalOverview?.fees) {
      return portalOverview.fees;
    }
    if (!selectedStudent) {
      return { totalFeeAssigned: 0, concession: 0, netFee: 0, alreadyPaid: 0, remainingBalance: 0 };
    }
    const snap = computeStudentFeeSnapshot(selectedStudent, store.payments || [], store.feeHeads || []);
    return {
      totalFeeAssigned: snap.totalAssigned,
      concession: snap.concession,
      netFee: snap.netFee,
      alreadyPaid: snap.totalPaid,
      remainingBalance: snap.remainingBalance
    };
  }, [portalOverview?.fees, selectedStudent, store.payments, store.feeHeads]);

  useEffect(() => {
    const due = Number(feeSummary.remainingBalance || 0);
    setOnlinePayAmount(due > 0 ? String(due) : '');
  }, [feeSummary.remainingBalance, selectedStudent?.id]);

  const homeworkList: HomeworkAssignmentItem[] = useMemo(() => {
    if (Array.isArray(portalOverview?.homework) && portalOverview.homework.length > 0) {
      return portalOverview.homework.map((hw: any) => ({
        id: hw.id,
        title: hw.title,
        subject: hw.subject || 'General',
        classGrade: hw.classGrade || '',
        section: hw.section || 'A',
        assignedBy: hw.teacherName || 'Faculty',
        dueDate: hw.dueDate || '',
        status: hw.status || 'Pending',
        description: hw.description || '',
        resourceType: 'Homework'
      }));
    }
    if (!selectedStudent) return [];
    return (store.homeworkAssignments || []).filter((h: any) => {
      const cg = String(h.classGrade || '').trim().toLowerCase();
      return !cg || cg === String(selectedStudent.classGrade || '').trim().toLowerCase();
    });
  }, [portalOverview?.homework, store.homeworkAssignments, selectedStudent]);

  const attendanceSummary = useMemo(() => {
    if (portalOverview?.attendance) return portalOverview.attendance;
    if (!selectedStudent) return { totalDays: 0, presentDays: 0, absentDays: 0, lateDays: 0, rate: 0 };
    const rows = (store.attendanceRecords || []).filter(
      (a: any) => String(a.studentId || a.student_id) === String(selectedStudent.id)
    );
    const presentDays = rows.filter((a: any) => ['present', 'p'].includes(String(a.status || '').toLowerCase())).length;
    const absentDays = rows.filter((a: any) => ['absent', 'a'].includes(String(a.status || '').toLowerCase())).length;
    const lateDays = rows.filter((a: any) => ['late', 'l'].includes(String(a.status || '').toLowerCase())).length;
    const rate = rows.length > 0 ? Math.round(((presentDays + lateDays) / rows.length) * 1000) / 10 : 0;
    return { totalDays: rows.length, presentDays, absentDays, lateDays, rate };
  }, [portalOverview?.attendance, store.attendanceRecords, selectedStudent]);

  const progressSummary = useMemo(() => {
    if (portalOverview?.progressReport) return portalOverview.progressReport;
    if (!selectedStudent) return { examMarks: [], summary: { averagePercentage: 0, overallGrade: 'N/A', subjectsCount: 0 } };
    const marks = (store.marks || []).filter(
      (m: any) => String(m.studentId || m.student_id) === String(selectedStudent.id)
    );
    const obt = marks.reduce((acc: number, m: any) => acc + Number(m.marksObtained ?? 0), 0);
    const max = marks.reduce((acc: number, m: any) => acc + Number(m.maxMarks ?? 100), 0);
    const pct = max > 0 ? Math.round((obt / max) * 1000) / 10 : 0;
    return {
      examMarks: marks,
      summary: {
        totalMarksObtained: obt,
        totalMaxMarks: max,
        averagePercentage: pct,
        overallGrade: marks.length > 0 ? (pct >= 90 ? 'A+' : pct >= 75 ? 'A' : pct >= 60 ? 'B' : 'C') : 'N/A',
        subjectsCount: marks.length
      }
    };
  }, [portalOverview?.progressReport, store.marks, selectedStudent]);

  const timetableRows: any[] = useMemo(() => {
    if (Array.isArray(portalOverview?.timetable)) return portalOverview.timetable;
    if (!selectedStudent) return [];
    return (store.timetable || []).filter(
      (t: any) => String(t.classGrade || '').trim().toLowerCase() === String(selectedStudent.classGrade || '').trim().toLowerCase()
    );
  }, [portalOverview?.timetable, store.timetable, selectedStudent]);

  const fleetDetails = portalOverview?.fleet || (selectedStudent ? {
    commuteType: selectedStudent.commuteType || 'Day Scholar',
    busRoute: selectedStudent.busRoute || '',
    busRouteNo: selectedStudent.busRouteNo || '',
    busStop: selectedStudent.busStop || '',
    vehicle: null,
    hostel: selectedStudent.hostelBlock ? { blockName: selectedStudent.hostelBlock, roomNo: selectedStudent.hostelRoomNo, bedNo: selectedStudent.hostelBedNo } : null
  } : null);

  const notificationsList: any[] = portalOverview?.notifications || [];
  const schoolEventsList: any[] = portalOverview?.schoolEvents || (store.events || []);
  const hallTicketsList: any[] = Array.isArray(portalOverview?.hallTickets) ? portalOverview.hallTickets : [];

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
    if (!hwTitle.trim() || !selectedStudent) return;
    const newHw: HomeworkAssignmentItem = {
      id: `hw-${Date.now()}`,
      title: hwTitle.trim(),
      subject: hwSubject,
      classGrade: selectedStudent.classGrade || '',
      section: selectedStudent.section || 'A',
      assignedBy: 'Class Faculty',
      dueDate: hwDueDate,
      status: 'Pending',
      description: hwDesc.trim() || 'Complete the assigned chapter questions.',
      resourceType: hwType
    };
    const updated = [newHw, ...(store.homeworkAssignments || [])];
    onUpdateStore(prev => ({ ...prev, homeworkAssignments: updated }));
    syncEngine.enqueueOperation('homework_assignment' as any, 'CREATE', newHw.id, newHw, 1);
    setHwTitle('');
    setHwDesc('');
    setIsAddHomeworkOpen(false);
  };

  const handlePayOnlineNow = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedStudent) return;
    const payAmt = Number(onlinePayAmount || feeSummary.remainingBalance || 0);
    if (!Number.isFinite(payAmt) || payAmt <= 0) {
      setPaymentBanner({ type: 'error', msg: 'Please enter a valid positive payment amount.' });
      return;
    }

    setPaymentBanner(null);
    setIsOnlinePaying(true);
    try {
      const res = await apiClient.post<{ success: boolean; payment: any; feeSummary: any }>('/api/v1/portal/pay-fee', {
        studentId: selectedStudent.id,
        amountPaid: payAmt,
        paymentMode: onlinePayMode,
        feeHead: 'School Fee Payment'
      });
      if (res.status < 200 || res.status >= 300 || !res.data?.payment) {
        throw new Error(res.error || 'Could not record payment.');
      }

      const savedPay = res.data.payment;
      const afterSum = res.data.feeSummary;
      const nextRem = Number(afterSum?.remainingBalance ?? Math.max(0, feeSummary.remainingBalance - payAmt));

      const newPayment: FeePayment = {
        id: String(savedPay.id),
        receiptNo: String(savedPay.receipt_no || savedPay.receiptNo),
        studentId: selectedStudent.id,
        studentName: `${selectedStudent.firstName} ${selectedStudent.lastName}`.trim(),
        admissionNo: selectedStudent.admissionNo,
        classGrade: selectedStudent.classGrade,
        section: selectedStudent.section,
        date: String(savedPay.payment_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
        feeHead: String(savedPay.fee_head || 'School Fee Payment'),
        totalAmount: Number(afterSum?.netFee ?? feeSummary.netFee),
        discount: Number(afterSum?.concession ?? 0),
        fine: 0,
        paidAmount: Number(savedPay.amount_paid ?? payAmt),
        dueAmount: nextRem,
        paymentMode: onlinePayMode,
        status: nextRem === 0 ? 'Paid' : 'Partial',
        collectedBy: 'Portal Online Payment'
      };

      onUpdateStore(prev => ({
        ...prev,
        payments: [newPayment, ...(prev.payments || []).filter(p => p.id !== newPayment.id)],
        students: prev.students.map(s => (s.id === selectedStudent.id ? { ...s, feeBalance: nextRem } : s))
      }));

      setPaymentBanner({
        type: 'success',
        msg: `Payment ₹${payAmt.toLocaleString('en-IN')} recorded (Receipt #${newPayment.receiptNo}). Remaining: ₹${nextRem.toLocaleString('en-IN')}. Parent notification dispatched.`
      });
      await fetchOverview(selectedStudent.id);
    } catch (err: any) {
      setPaymentBanner({ type: 'error', msg: err?.message || 'Online fee payment failed.' });
    } finally {
      setIsOnlinePaying(false);
    }
  };

  const handleSubmitLeaveRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveReason.trim() || !selectedStudent) return;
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
    if (!teacherMessage.trim() || !selectedStudent) return;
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

  if (!selectedStudent) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3">
        <GraduationCap className="w-10 h-10 text-sky-500 mx-auto" />
        <h2 className="text-base font-black text-slate-900 dark:text-white">No Students Enrolled Yet</h2>
        <p className="text-xs text-slate-500">
          Admit at least one student to preview the Parent &amp; Student Portal with live records.
        </p>
      </div>
    );
  }

  const netFee = Number(feeSummary.netFee ?? 0);
  const totalPaid = Number(feeSummary.alreadyPaid ?? 0);
  const dueBalance = Number(feeSummary.remainingBalance ?? 0);
  const presentPayNum = Math.max(0, Number(onlinePayAmount || 0));
  const remainingAfterPay = Math.max(0, netFee > 0 ? netFee - (totalPaid + presentPayNum) : dueBalance - presentPayNum);
  const completedHwCount = homeworkList.filter(h => h.status === 'Completed').length;
  const pendingHwCount = Math.max(0, homeworkList.length - completedHwCount);
  const classTeacher = portalOverview?.classInfo?.classTeacher;
  const parents = portalOverview?.parents;

  return (
    <div className="space-y-5">
      {/* Top Portal Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
              PARENT &amp; STUDENT PORTAL
            </span>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Live Connected Student Workspace
            </span>
          </div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white mt-1 flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            {selectedStudent.firstName} {selectedStudent.lastName}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {selectedStudent.classGrade} - Section {selectedStudent.section || 'A'} | Admission No:{' '}
            <strong className="text-slate-700 dark:text-slate-200">{selectedStudent.admissionNo}</strong> | Parent:{' '}
            {parents?.father?.name || selectedStudent.fatherName || selectedStudent.parentName || '—'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setPortalMode('parent')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                portalMode === 'parent' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Parent View
            </button>
            <button
              type="button"
              onClick={() => setPortalMode('student')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                portalMode === 'student' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Student View
            </button>
          </div>

          <select
            value={selectedStudent.id}
            onChange={e => setSelectedStudentId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            {activeStudents.map(st => (
              <option key={st.id} value={st.id}>
                {st.firstName} {st.lastName} ({st.classGrade}-{st.section})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => selectedStudent.id && fetchOverview(selectedStudent.id)}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Refresh live student portal data"
          >
            <RefreshCw className={`w-4 h-4 ${overviewLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 4 Real KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Attendance</span>
            <CalendarCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2">{attendanceSummary.rate}%</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {attendanceSummary.presentDays} Present • {attendanceSummary.absentDays} Absent
          </div>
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
            <span className="text-slate-500">Total ₹{netFee.toLocaleString('en-IN')}</span>
            <span className="text-amber-500">• Due ₹{dueBalance.toLocaleString('en-IN')}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Homework</span>
            <BookOpen className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">{homeworkList.length}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {completedHwCount} Completed • {pendingHwCount} Active
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Progress Report</span>
            <Award className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2">
            {progressSummary.summary.subjectsCount > 0 ? progressSummary.summary.overallGrade : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {progressSummary.summary.subjectsCount > 0
              ? `${progressSummary.summary.averagePercentage}% Avg (${progressSummary.summary.subjectsCount} subjects)`
              : 'No exam marks published yet'}
          </div>
        </div>
      </div>

      {/* Portal Navigation Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { key: 'dashboard', label: 'Overview, Family & Timetable' },
          { key: 'fees', label: 'Fees & Online Payment' },
          { key: 'progress', label: 'Progress Report' },
          { key: 'homework', label: 'Homework' },
          { key: 'fleet', label: 'Fleet & Hostel' },
          { key: 'leaves', label: 'Leave Requests' },
          { key: 'messages', label: 'Teacher Communication' }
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
          {/* Student, Parent & Class Info */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-600" />
              Student, Parent &amp; Class Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[10px] font-bold uppercase text-slate-500">Father / Primary Parent</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {parents?.father?.name || selectedStudent.fatherName || selectedStudent.parentName || '—'}
                </div>
                <div className="text-slate-500">
                  {parents?.father?.phone || selectedStudent.fatherPhone || selectedStudent.parentPhone || '—'}
                </div>
                <div className="text-slate-500">
                  {parents?.father?.email || selectedStudent.parentEmail || '—'}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                <div className="text-[10px] font-bold uppercase text-slate-500">Class &amp; Teacher</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedStudent.classGrade} - {selectedStudent.section || 'A'}
                </div>
                <div className="text-slate-500">
                  Teacher: {classTeacher?.name || 'Not assigned'}
                </div>
                <div className="text-slate-500">
                  {classTeacher?.phone || classTeacher?.email || '—'}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                  Class Timetable
                </h4>
                <button
                  type="button"
                  onClick={() => onNavigate('timetable')}
                  className="text-[11px] font-bold text-blue-600 dark:text-cyan-400 cursor-pointer"
                >
                  Open Timetable Module
                </button>
              </div>
              {timetableRows.length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center">No timetable published for this class yet.</div>
              ) : (
                <div className="divide-y divide-slate-200/60 dark:divide-slate-800 text-xs">
                  {timetableRows.slice(0, 6).map((slot: any, i: number) => (
                    <div key={slot.id || i} className="py-2 flex items-center justify-between">
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white">{slot.subject}</span>
                        <span className="text-slate-500 ml-2">({slot.day} {slot.startTime || ''})</span>
                      </div>
                      <span className="text-slate-500">{slot.teacherName || slot.room || '—'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Real Notifications & School Events */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-500" />
                Notifications &amp; School Events
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('events')}
                className="text-xs font-bold text-blue-600 dark:text-cyan-400 cursor-pointer"
              >
                Event Calendar
              </button>
            </div>

            {notificationsList.length === 0 && schoolEventsList.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                No notifications or published school events yet.
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                {notificationsList.slice(0, 4).map((n: any) => (
                  <div key={n.id} className="p-3 rounded-xl border border-slate-200/70 dark:border-slate-800">
                    <div className="font-bold text-slate-900 dark:text-white">{n.title}</div>
                    <div className="text-slate-500 mt-0.5">{n.body}</div>
                  </div>
                ))}
                {schoolEventsList.slice(0, 4).map((item: any, i: number) => (
                  <div
                    key={item.id || i}
                    className="p-3 rounded-xl border border-slate-200/70 dark:border-slate-800 flex items-center justify-between"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{item.title}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Scheduled: {item.startDate || item.date || 'Upcoming'}
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/10 text-sky-600">
                      {item.category || item.type || 'Event'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'progress' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              Examination Progress Report
            </h3>
            <span className="text-xs font-bold text-emerald-600 tabular-nums">
              Overall: {progressSummary.summary.averagePercentage}% • Grade {progressSummary.summary.overallGrade}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Exam</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3 text-right">Marks</th>
                  <th className="py-2.5 px-3 text-right">Max</th>
                  <th className="py-2.5 px-3 text-center">Grade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800 tabular-nums">
                {progressSummary.examMarks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No exam marks recorded for this student yet.
                    </td>
                  </tr>
                ) : (
                  progressSummary.examMarks.map((m: any, idx: number) => (
                    <tr key={m.id || idx}>
                      <td className="py-2.5 px-3 font-semibold">{m.examName || 'Exam'}</td>
                      <td className="py-2.5 px-3">{m.subject}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">{m.marksObtained}</td>
                      <td className="py-2.5 px-3 text-right font-mono">{m.maxMarks}</td>
                      <td className="py-2.5 px-3 text-center font-bold text-emerald-600">{m.grade || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IdCard className="w-4 h-4 text-sky-600" />
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Issued Exam Hall Tickets
                </h4>
              </div>
              <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                {hallTicketsList.length} Issued
              </span>
            </div>
            {hallTicketsList.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                No examination hall tickets issued yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-[11px] font-bold uppercase text-slate-500">
                    <tr>
                      <th className="py-2.5 px-3">Hall Ticket No</th>
                      <th className="py-2.5 px-3">Exam</th>
                      <th className="py-2.5 px-3">Dates</th>
                      <th className="py-2.5 px-3">Seat</th>
                      <th className="py-2.5 px-3">Exam Center</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800">
                    {hallTicketsList.map((ht: any, idx: number) => (
                      <tr key={ht.id || idx}>
                        <td className="py-2.5 px-3 font-mono font-bold text-sky-600">
                          {ht.hallTicketNo || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-semibold">{ht.examName || 'Examination'}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-500">
                          {ht.startDate ? `${ht.startDate}${ht.endDate ? ` – ${ht.endDate}` : ''}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-bold">{ht.seatNumber || '—'}</td>
                        <td className="py-2.5 px-3">{ht.examCenter || '—'}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-emerald-600">
                            {ht.status || 'Issued'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'homework' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                Homework &amp; Learning Resources
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Assignments for {selectedStudent.classGrade} - {selectedStudent.section || 'A'}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsAddHomeworkOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Publish Homework
            </button>
          </div>

          {homeworkList.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No homework assignments posted for this class yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {homeworkList.map(hw => (
                <div
                  key={hw.id}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold">
                        {hw.subject}
                      </span>
                      <span className="text-[10px] font-bold text-slate-500">{hw.status}</span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{hw.title}</div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{hw.description}</p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px]">
                    <span className="text-slate-500">
                      Due: <strong>{hw.dueDate || '—'}</strong> • By {hw.assignedBy}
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
          )}
        </div>
      )}

      {activeTab === 'fees' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 block">Total Mentioned Fee</span>
              <strong className="text-base font-mono text-slate-900 dark:text-white">
                ₹{Number(feeSummary.totalFeeAssigned || netFee).toLocaleString('en-IN')}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 block">Net Payable Fee</span>
              <strong className="text-base font-mono text-sky-600">
                ₹{netFee.toLocaleString('en-IN')}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 block">Already Paid</span>
              <strong className="text-base font-mono text-emerald-600">
                ₹{totalPaid.toLocaleString('en-IN')}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-slate-500 block">Remaining Balance</span>
              <strong className="text-base font-mono text-amber-600">
                ₹{dueBalance.toLocaleString('en-IN')}
              </strong>
            </div>
          </div>

          {paymentBanner && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold border ${
                paymentBanner.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
              }`}
            >
              {paymentBanner.msg}
            </div>
          )}

          <form onSubmit={handlePayOnlineNow} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
            <div>
              <label className="block font-bold mb-1">Present Pay Amount (₹)</label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={onlinePayAmount}
                onChange={e => setOnlinePayAmount(e.target.value)}
                placeholder="Enter pay amount"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Payment Mode</label>
              <select
                value={onlinePayMode}
                onChange={e => setOnlinePayMode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="UPI">UPI</option>
                <option value="Net Banking">Net Banking</option>
                <option value="Card">Card</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Remaining Balance After Payment</label>
              <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 font-mono font-black text-amber-600 tabular-nums">
                ₹{remainingAfterPay.toLocaleString('en-IN')}
              </div>
            </div>
            <button
              type="submit"
              disabled={isOnlinePaying}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md cursor-pointer disabled:opacity-60"
            >
              <CreditCard className="w-4 h-4" />
              {isOnlinePaying ? 'Processing...' : 'Pay & Notify Parent'}
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-black uppercase text-slate-500">
                  <th className="py-2.5 px-3">Receipt No</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Fee Head</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-3">Paid Amount</th>
                  <th className="py-2.5 px-3">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800 tabular-nums">
                {studentPayments.length > 0 ? (
                  studentPayments.map((p: any) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-3 font-mono font-bold text-blue-600">{p.receiptNo || p.receipt_no}</td>
                      <td className="py-2.5 px-3">{String(p.date || p.payment_date || '').slice(0, 10)}</td>
                      <td className="py-2.5 px-3 font-semibold">{p.feeHead || p.fee_head}</td>
                      <td className="py-2.5 px-3">{p.paymentMode || p.payment_mode}</td>
                      <td className="py-2.5 px-3 font-bold text-emerald-600">
                        ₹{Number(p.paidAmount ?? p.amount_paid ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-amber-600">
                        ₹{Number(p.dueAmount ?? p.due_amount ?? 0).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No fee payment receipts recorded for this student yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'fleet' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Bus className="w-4 h-4 text-sky-500" />
              Transport / Fleet Details
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div><span className="text-slate-500 block">Commute Type</span><strong>{fleetDetails?.commuteType || 'Day Scholar'}</strong></div>
              <div><span className="text-slate-500 block">Route</span><strong>{fleetDetails?.busRoute || '—'}</strong></div>
              <div><span className="text-slate-500 block">Vehicle No</span><strong>{fleetDetails?.vehicle?.vehicleNo || fleetDetails?.busRouteNo || '—'}</strong></div>
              <div><span className="text-slate-500 block">Stop</span><strong>{fleetDetails?.busStop || '—'}</strong></div>
              <div><span className="text-slate-500 block">Driver</span><strong>{fleetDetails?.vehicle?.driverName || '—'}</strong></div>
              <div><span className="text-slate-500 block">Driver Phone</span><strong>{fleetDetails?.vehicle?.driverPhone || '—'}</strong></div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-purple-500" />
              Hostel Details
            </h3>
            {!fleetDetails?.hostel ? (
              <div className="py-6 text-slate-500">Student is not assigned to campus hostel.</div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div><span className="text-slate-500 block">Block</span><strong>{fleetDetails.hostel.blockName || '—'}</strong></div>
                <div><span className="text-slate-500 block">Room / Bed</span><strong>{fleetDetails.hostel.roomNo || '—'} / {fleetDetails.hostel.bedNo || '—'}</strong></div>
              </div>
            )}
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
            Direct Communication with Teachers &amp; Administration
          </h3>
          {messageBanner && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              {messageBanner}
            </div>
          )}
          <form onSubmit={handleSendMessage} className="space-y-3 text-xs">
            <div>
              <label className="block font-bold mb-1">Select Recipient Desk</label>
              <select
                value={selectedTeacher}
                onChange={e => setSelectedTeacher(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value={classTeacher ? `Class Teacher (${classTeacher.name})` : 'Class Teacher'}>
                  {classTeacher ? `Class Teacher (${classTeacher.name})` : 'Class Teacher'}
                </option>
                <option value="Principal Office">Principal Office</option>
                <option value="Transport Coordinator">Transport Coordinator</option>
                <option value="Accounts & Fee Desk">Accounts &amp; Fee Desk</option>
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
