import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  UserRound,
  CalendarCheck,
  BookOpen,
  Award,
  MessageSquare,
  IdCard,
  ReceiptText,
  School,
  CalendarDays,
  ShieldCheck,
  AlertCircle,
  Send,
  Printer,
  Bus,
  Building2,
  Bell,
  Phone,
  Mail,
  CreditCard,
  CheckCircle2,
  RefreshCw,
  Users
} from 'lucide-react';
import { FeePayment, SchoolStoreData, Student, UserRole } from '../../types';
import { apiClient } from '../../services/apiClient';
import { computeStudentFeeSnapshot } from '../../utils/feeCalculator';
import { ReceiptGenerator } from '../../components/ReceiptGenerator';

type PortalModule =
  | 'overview'
  | 'profile'
  | 'class'
  | 'fees'
  | 'progress'
  | 'attendance'
  | 'homework'
  | 'fleet'
  | 'notifications'
  | 'id-card'
  | 'feedback';

interface Props {
  store: SchoolStoreData;
  currentRole: UserRole;
  currentUserHandle: string;
  currentUserIdentity?: any;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

const normal = (value: unknown) => String(value ?? '').trim().toLowerCase();

const linkedIdsFromAccount = (account: any, role: UserRole): string[] => {
  if (!account) return [];
  const values =
    role === 'Parent'
      ? [
          account.linkedStudentIds,
          account.linked_student_ids,
          account.studentIds,
          account.student_ids,
          account.childrenIds,
          account.children_ids,
          account.studentId,
          account.student_id,
          account.linkedEntityId,
          account.linked_entity_id
        ]
      : [account.studentId, account.student_id, account.linkedEntityId, account.linked_entity_id];
  const normalizedValues = values.flatMap(value => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string' && value.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [value];
      } catch {
        return [value];
      }
    }
    return value ? [value] : [];
  });
  return normalizedValues
    .map(value => {
      if (value && typeof value === 'object') {
        return String(value.studentId || value.student_id || value.id || value.admissionNo || value.admission_no || '').trim();
      }
      return String(value).trim();
    })
    .filter(Boolean);
};

const belongsToInstitution = (row: any, student: Student): boolean => {
  const studentTenant = String((student as any).institutionId || (student as any).institution_id || '').trim();
  const rowTenant = String(row?.institutionId || row?.institution_id || '').trim();
  if (!studentTenant && !rowTenant) return true;
  return Boolean(studentTenant && rowTenant && studentTenant === rowTenant);
};

const belongsToStudent = (row: any, student: Student): boolean => {
  if (!belongsToInstitution(row, student)) return false;
  const ids = [student.id, student.studentId].filter(Boolean).map(String);
  const rowIds = [row?.studentId, row?.student_id, row?.studentID, row?.student?.id].filter(Boolean).map(String);
  const admission = normal(student.admissionNo);
  const rowAdmission = normal(row?.admissionNo ?? row?.admission_no);
  return rowIds.some(id => ids.includes(id)) || Boolean(admission && rowAdmission === admission);
};

const displayValue = (value: any): string => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return String(value.name || value.title || value.label || '—');
  return String(value);
};

const moduleItems: Array<{ key: PortalModule; label: string; icon: React.ElementType; description: string }> = [
  { key: 'overview', label: 'Overview', icon: ShieldCheck, description: 'All details at a glance' },
  { key: 'profile', label: 'Student & Parent', icon: UserRound, description: 'Personal & guardian dossier' },
  { key: 'class', label: 'Class & Timetable', icon: School, description: 'Class teacher & schedule' },
  { key: 'fees', label: 'Fees & Pay Online', icon: ReceiptText, description: 'Total, paid, remaining & receipts' },
  { key: 'progress', label: 'Progress Report', icon: Award, description: 'Exam marks, percentage & grades' },
  { key: 'attendance', label: 'Attendance', icon: CalendarCheck, description: 'Daily attendance history' },
  { key: 'homework', label: 'Homework', icon: BookOpen, description: 'Class assignments & notes' },
  { key: 'fleet', label: 'Fleet & Hostel', icon: Bus, description: 'Bus route, driver & hostel details' },
  { key: 'notifications', label: 'Notifications', icon: Bell, description: 'Fee alerts & school circulars' },
  { key: 'id-card', label: 'ID Card', icon: IdCard, description: 'Digital identity card' },
  { key: 'feedback', label: 'Feedback', icon: MessageSquare, description: 'Message school desk' }
];

export const StudentParentDashboardView: React.FC<Props> = ({
  store,
  currentRole,
  currentUserHandle,
  currentUserIdentity,
  onUpdateStore
}) => {
  const [activeModule, setActiveModule] = useState<PortalModule>('overview');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [portalData, setPortalData] = useState<any | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);

  // Fee Payment State
  const [payAmountInput, setPayAmountInput] = useState<string>('');
  const [payMode, setPayMode] = useState<string>('UPI');
  const [payRef, setPayRef] = useState<string>('');
  const [isPaying, setIsPaying] = useState(false);
  const [payBanner, setPayBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<FeePayment | null>(null);

  // Feedback State
  const [feedback, setFeedback] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState('');

  const account = useMemo(() => {
    const handle = normal(currentUserHandle);
    const localAccount = (store.appUsers || []).find(
      (user: any) =>
        normal(user.username) === handle ||
        normal(user.userName) === handle ||
        normal(user.email) === handle ||
        normal(user.mobileNumber || user.phone) === handle
    );
    if (!localAccount && !currentUserIdentity) return null;
    const identity = currentUserIdentity || {};
    return {
      ...(localAccount || {}),
      ...identity,
      studentId: identity.studentId || identity.student_id || localAccount?.studentId || localAccount?.student_id,
      linkedEntityId: identity.linkedEntityId || identity.linked_entity_id || localAccount?.linkedEntityId || localAccount?.linked_entity_id,
      linkedStudentIds:
        (Array.isArray(identity.linkedStudentIds) && identity.linkedStudentIds.length ? identity.linkedStudentIds : undefined) ||
        identity.linked_student_ids ||
        identity.linkedStudentIds ||
        localAccount?.linkedStudentIds ||
        localAccount?.linked_student_ids ||
        localAccount?.studentIds ||
        localAccount?.student_ids
    };
  }, [store.appUsers, currentUserHandle, currentUserIdentity]);

  const lastLoadedStudentIdRef = React.useRef<string | null>(null);

  const fetchPortalOverview = useCallback(async (targetStudentId?: string) => {
    if (!apiClient.getToken()) return;
    setPortalLoading(true);
    setPortalError(null);
    try {
      const qs = targetStudentId ? `?studentId=${encodeURIComponent(targetStudentId)}` : '';
      const res = await apiClient.get<any>(`/api/v1/portal/my-overview${qs}`);
      if (res.status >= 200 && res.status < 300 && res.data?.success) {
        const resolvedId = res.data.activeStudent?.id ? String(res.data.activeStudent.id) : null;
        if (resolvedId) {
          lastLoadedStudentIdRef.current = resolvedId;
        }
        setPortalData(res.data);
        if (!targetStudentId && resolvedId) {
          setSelectedStudentId(resolvedId);
        }
      } else if (res.status === 403) {
        setPortalError(res.error || 'Access denied to this student record.');
      }
    } catch (err: any) {
      setPortalError(err?.message || null);
    } finally {
      setPortalLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedStudentId && lastLoadedStudentIdRef.current === selectedStudentId) {
      return;
    }
    fetchPortalOverview(selectedStudentId || undefined);
  }, [fetchPortalOverview, selectedStudentId]);

  const localAuthorizedStudents = useMemo(() => {
    const ids = linkedIdsFromAccount(account, currentRole);
    const institutionId = String(account?.institutionId || account?.institution_id || '').trim();
    if (!ids.length || !institutionId) return [];
    return (store.students || []).filter(
      (student: any) =>
        !student.isDeleted &&
        String(student.institutionId || student.institution_id || '').trim() === institutionId &&
        ids.some(id => [student.id, student.studentId, student.admissionNo].filter(Boolean).map(String).includes(id))
    );
  }, [store.students, account, currentRole]);

  const portalChildrenList: any[] = useMemo(() => {
    if (Array.isArray(portalData?.children) && portalData.children.length > 0) {
      return portalData.children;
    }
    return localAuthorizedStudents.map((s: any) => ({
      id: s.id || s.studentId,
      name: `${s.firstName || ''} ${s.lastName || ''}`.trim(),
      admissionNo: s.admissionNo,
      classGrade: s.classGrade,
      section: s.section,
      rollNo: s.rollNo,
      photoUrl: s.photoUrl
    }));
  }, [portalData?.children, localAuthorizedStudents]);

  const activeStudent: Student | null = useMemo(() => {
    if (portalData?.activeStudent) return portalData.activeStudent;
    if (!localAuthorizedStudents.length) return null;
    return (
      localAuthorizedStudents.find(
        (student: any) => String(student.id || student.studentId || student.admissionNo) === selectedStudentId
      ) || localAuthorizedStudents[0]
    );
  }, [portalData?.activeStudent, localAuthorizedStudents, selectedStudentId]);

  // Fallback computed slices when server overview is offline
  const localAttendance = useMemo(
    () => (store.attendanceRecords || []).filter((row: any) => activeStudent && belongsToStudent(row, activeStudent)),
    [store.attendanceRecords, activeStudent]
  );
  const localMarks = useMemo(
    () => (store.marks || []).filter((row: any) => activeStudent && belongsToStudent(row, activeStudent)),
    [store.marks, activeStudent]
  );
  const localPayments = useMemo(
    () => (store.payments || store.feePayments || []).filter((row: any) => activeStudent && belongsToStudent(row, activeStudent)),
    [store.payments, store.feePayments, activeStudent]
  );
  const localHomework = useMemo(() => {
    if (!activeStudent) return [];
    return (store.homeworkAssignments || []).filter((hw: any) => {
      if (!belongsToInstitution(hw, activeStudent)) return false;
      const cg = normal(hw.classGrade ?? hw.class_grade);
      return !cg || cg === normal(activeStudent.classGrade);
    });
  }, [store.homeworkAssignments, activeStudent]);
  const localTimetable = useMemo(() => {
    if (!activeStudent) return [];
    return (store.timetable || store.timetableSlots || []).filter(
      (row: any) =>
        belongsToInstitution(row, activeStudent) &&
        normal(row.classGrade ?? row.class_grade ?? row.className) === normal(activeStudent.classGrade) &&
        (!row.section || normal(row.section) === normal(activeStudent.section))
    );
  }, [store.timetable, store.timetableSlots, activeStudent]);

  // Resolved authoritative sections (API first, local fallback second)
  const feeSummary = useMemo(() => {
    if (portalData?.fees) return portalData.fees;
    if (!activeStudent) return null;
    const snap = computeStudentFeeSnapshot(activeStudent, localPayments, store.feeHeads || []);
    return {
      totalFeeAssigned: snap.totalAssigned,
      concession: snap.concession,
      netFee: snap.netFee,
      alreadyPaid: snap.totalPaid,
      remainingBalance: snap.remainingBalance,
      feeBreakdown: activeStudent.feeBreakdown || {},
      notes: activeStudent.feeNotes || '',
      payments: localPayments
    };
  }, [portalData?.fees, activeStudent, localPayments, store.feeHeads]);

  useEffect(() => {
    if (feeSummary && payAmountInput === '') {
      setPayAmountInput(feeSummary.remainingBalance > 0 ? String(feeSummary.remainingBalance) : '');
    }
  }, [feeSummary?.remainingBalance]);

  const parents = useMemo(() => {
    if (portalData?.parents) return portalData.parents;
    if (!activeStudent) return null;
    return {
      father: {
        name: activeStudent.fatherName || activeStudent.parentName || '',
        phone: activeStudent.fatherPhone || activeStudent.parentPhone || '',
        email: activeStudent.fatherEmail || activeStudent.parentEmail || '',
        occupation: activeStudent.fatherOccupation || ''
      },
      mother: {
        name: activeStudent.motherName || '',
        phone: activeStudent.motherPhone || '',
        email: activeStudent.motherEmail || '',
        occupation: activeStudent.motherOccupation || ''
      },
      guardian: {
        name: activeStudent.guardianName || '',
        relation: activeStudent.guardianRelation || '',
        phone: activeStudent.guardianPhone || ''
      },
      guardians: []
    };
  }, [portalData?.parents, activeStudent]);

  const classInfo = useMemo(() => {
    if (portalData?.classInfo) return portalData.classInfo;
    if (!activeStudent) return null;
    return {
      className: activeStudent.classGrade,
      section: activeStudent.section || 'A',
      rollNo: activeStudent.rollNo || '',
      academicYear: activeStudent.academicYear || store.profile?.academicYear || '',
      roomNumber: '',
      classTeacher: null
    };
  }, [portalData?.classInfo, activeStudent, store.profile?.academicYear]);

  const progressReport = useMemo(() => {
    if (portalData?.progressReport) return portalData.progressReport;
    const totalObtained = localMarks.reduce((a: number, m: any) => a + Number(m.marksObtained ?? m.marks_obtained ?? 0), 0);
    const totalMax = localMarks.reduce((a: number, m: any) => a + Number(m.maxMarks ?? m.max_marks ?? 100), 0);
    const avgPct = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;
    return {
      exams: [],
      examMarks: localMarks,
      summary: {
        totalMarksObtained: totalObtained,
        totalMaxMarks: totalMax,
        averagePercentage: avgPct,
        overallGrade: localMarks.length > 0 ? (avgPct >= 90 ? 'A+' : avgPct >= 75 ? 'A' : avgPct >= 60 ? 'B' : 'C') : 'N/A',
        subjectsCount: localMarks.length,
        passedSubjects: localMarks.filter((m: any) => Number(m.marksObtained ?? 0) >= 33).length
      }
    };
  }, [portalData?.progressReport, localMarks]);

  const attendanceData = useMemo(() => {
    if (portalData?.attendance) return portalData.attendance;
    const present = localAttendance.filter((a: any) => ['present', 'p'].includes(normal(a.status))).length;
    const absent = localAttendance.filter((a: any) => ['absent', 'a'].includes(normal(a.status))).length;
    const late = localAttendance.filter((a: any) => ['late', 'l', 'half-day', 'half day'].includes(normal(a.status))).length;
    const total = localAttendance.length;
    return {
      totalDays: total,
      presentDays: present,
      absentDays: absent,
      lateDays: late,
      rate: total > 0 ? Math.round(((present + late) / total) * 1000) / 10 : 0,
      recentRecords: localAttendance
    };
  }, [portalData?.attendance, localAttendance]);

  const homeworkList: any[] = portalData?.homework || localHomework;
  const timetableList: any[] = portalData?.timetable || localTimetable;
  const fleetData = useMemo(() => {
    if (portalData?.fleet) return portalData.fleet;
    if (!activeStudent) return null;
    const matchedVehicle = (store.vehicles || []).find(
      (v: any) =>
        (activeStudent.busRoute && normal(v.routeName || v.route_name) === normal(activeStudent.busRoute)) ||
        (activeStudent.busRouteNo && normal(v.vehicleNo || v.busNumber) === normal(activeStudent.busRouteNo))
    );
    return {
      commuteType: activeStudent.commuteType || 'Day Scholar',
      transportOpted: Boolean(activeStudent.transportOpted),
      busRoute: activeStudent.busRoute || matchedVehicle?.routeName || '',
      busRouteNo: activeStudent.busRouteNo || matchedVehicle?.busNumber || '',
      busStop: activeStudent.busStop || '',
      vehicle: matchedVehicle
        ? {
            vehicleNo: matchedVehicle.busNumber || matchedVehicle.vehicleNo || '',
            routeName: matchedVehicle.routeName || '',
            driverName: matchedVehicle.driverName || '',
            driverPhone: matchedVehicle.driverPhone || '',
            emergencyContact: matchedVehicle.emergencyContact || '',
            stops: matchedVehicle.stops || [],
            status: matchedVehicle.status || 'Active'
          }
        : null,
      hostel:
        activeStudent.hostelBlock || activeStudent.hostelRoomNo
          ? {
              blockName: activeStudent.hostelBlock || '',
              roomNo: activeStudent.hostelRoomNo || '',
              bedNo: activeStudent.hostelBedNo || '',
              status: 'Active'
            }
          : null
    };
  }, [portalData?.fleet, activeStudent, store.vehicles]);

  const notificationsList: any[] = portalData?.notifications || [];
  const schoolEventsList: any[] = portalData?.schoolEvents || [];
  const hallTicketsList: any[] = Array.isArray(portalData?.hallTickets) ? portalData.hallTickets : [];

  const handlePortalPayFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStudent || !feeSummary) return;
    setPayBanner(null);
    const payAmt = Number(payAmountInput || 0);
    if (!Number.isFinite(payAmt) || payAmt <= 0) {
      setPayBanner({ type: 'error', msg: 'Enter a valid positive payment amount.' });
      return;
    }

    setIsPaying(true);
    try {
      const res = await apiClient.post<{ success: boolean; payment: any; feeSummary: any }>('/api/v1/portal/pay-fee', {
        studentId: activeStudent.id,
        amountPaid: payAmt,
        paymentMode: payMode,
        feeHead: 'School Fee Payment',
        transactionRef: payRef.trim() || undefined
      });
      if (res.status < 200 || res.status >= 300 || !res.data?.payment) {
        throw new Error(res.error || 'Online fee payment failed.');
      }

      const savedPay = res.data.payment;
      const afterSum = res.data.feeSummary;
      const remaining = Number(afterSum?.remainingBalance ?? Math.max(0, feeSummary.remainingBalance - payAmt));

      setPayBanner({
        type: 'success',
        msg: `Payment ₹${payAmt.toLocaleString('en-IN')} successful! Receipt #${savedPay.receipt_no || savedPay.receiptNo}. Remaining balance: ₹${remaining.toLocaleString('en-IN')}.`
      });
      setPayAmountInput(remaining > 0 ? String(remaining) : '');
      setPayRef('');

      const normalizedPay: FeePayment = {
        id: String(savedPay.id),
        receiptNo: String(savedPay.receipt_no || savedPay.receiptNo),
        studentId: activeStudent.id,
        studentName: `${activeStudent.firstName} ${activeStudent.lastName}`.trim(),
        admissionNo: activeStudent.admissionNo,
        classGrade: activeStudent.classGrade,
        section: activeStudent.section,
        date: String(savedPay.payment_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
        feeHead: String(savedPay.fee_head || 'School Fee Payment'),
        totalAmount: Number(afterSum?.netFee ?? feeSummary.netFee),
        paidAmount: Number(savedPay.amount_paid ?? payAmt),
        dueAmount: remaining,
        paymentMode: payMode,
        status: remaining === 0 ? 'Paid' : 'Partial'
      };
      onUpdateStore(prev => ({
        ...prev,
        payments: [normalizedPay, ...(prev.payments || []).filter(p => p.id !== normalizedPay.id)],
        students: prev.students.map(s => (s.id === activeStudent.id ? { ...s, feeBalance: remaining } : s))
      }));

      await fetchPortalOverview(String(activeStudent.id));
    } catch (err: any) {
      setPayBanner({ type: 'error', msg: err?.message || 'Payment could not be completed.' });
    } finally {
      setIsPaying(false);
    }
  };

  const submitFeedback = (event: React.FormEvent) => {
    event.preventDefault();
    if (!feedback.trim() || !activeStudent) return;
    const entry = {
      id: `portal-feedback-${Date.now()}`,
      institutionId: (account as any)?.institutionId || (account as any)?.institution_id,
      studentId: activeStudent.id || activeStudent.studentId,
      studentName: `${activeStudent.firstName} ${activeStudent.lastName}`.trim(),
      admissionNo: activeStudent.admissionNo,
      message: feedback.trim(),
      submittedBy: currentRole,
      submittedAt: new Date().toISOString(),
      status: 'Submitted'
    };
    onUpdateStore(prev => ({ ...prev, parentFeedback: [entry, ...((prev as any).parentFeedback || [])] }));
    setFeedback('');
    setFeedbackNotice('Feedback submitted to school administration.');
  };

  if (portalLoading && !activeStudent) {
    return (
      <div className="max-w-4xl mx-auto mt-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
        <RefreshCw className="w-6 h-6 animate-spin text-sky-500 mx-auto mb-3" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">Loading your school portal...</p>
      </div>
    );
  }

  if (!account || !activeStudent) {
    return (
      <div className="max-w-3xl mx-auto mt-8 rounded-2xl border border-amber-300/60 dark:border-amber-700/50 bg-white dark:bg-slate-900 p-6 space-y-3">
        <div className="w-11 h-11 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-black text-slate-900 dark:text-white">
          {currentRole === 'Parent' ? 'Parent account needs child linking' : 'Student account linking required'}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {portalError ||
            (currentRole === 'Parent'
              ? "This parent/guardian login is not linked to a child yet. For privacy, TEQVERSE will not display the school-wide student list or another family's information."
              : "This student login is not linked to its own student record yet. For privacy, TEQVERSE will not display another student's information.")}
        </p>
        <p className="text-xs text-slate-500">
          Please ask the school administrator to link this account to the student record, then sign in again.
        </p>
      </div>
    );
  }

  const studentName = `${activeStudent.firstName || ''} ${activeStudent.middleName || ''} ${activeStudent.lastName || ''}`
    .replace(/\s+/g, ' ')
    .trim();
  const netFee = Number(feeSummary?.netFee ?? 0);
  const alreadyPaid = Number(feeSummary?.alreadyPaid ?? 0);
  const remainingNow = Number(feeSummary?.remainingBalance ?? 0);
  const payNowNumeric = Math.max(0, Number(payAmountInput || 0));
  const remainingAfterPay = Math.max(0, netFee > 0 ? netFee - (alreadyPaid + payNowNumeric) : remainingNow - payNowNumeric);

  const feePaymentsList: any[] = Array.isArray(feeSummary?.payments) ? feeSummary.payments : localPayments;
  const instName = portalData?.institution?.name || store.profile?.name || 'TEQVERSE School';

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      {/* Header Banner */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {activeStudent.photoUrl ? (
            <img
              src={activeStudent.photoUrl}
              alt={studentName}
              className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-sky-500/10 text-sky-600 flex items-center justify-center shrink-0">
              <UserRound className="w-7 h-7" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-sky-600">
              <ShieldCheck className="w-4 h-4" />
              <span>SECURE {currentRole.toUpperCase()} PORTAL • {instName}</span>
            </div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white mt-1">{studentName}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {activeStudent.classGrade} • Sec {activeStudent.section || 'A'} • Roll {activeStudent.rollNo || '—'} • Adm #{activeStudent.admissionNo}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {currentRole === 'Parent' && portalChildrenList.length > 1 && (
            <select
              value={String(activeStudent.id)}
              onChange={e => setSelectedStudentId(e.target.value)}
              className="min-w-48 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
            >
              {portalChildrenList.map((child: any) => (
                <option key={child.id} value={child.id}>
                  {child.name} ({child.classGrade}-{child.section})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => fetchPortalOverview(String(activeStudent.id))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${portalLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </section>

      {/* Navigation Tabs (Mobile-friendly scrollable wrap for Web & APK) */}
      <nav className="flex flex-wrap gap-1.5">
        {moduleItems.map(item => {
          const Icon = item.icon;
          const badgeCount =
            item.key === 'notifications'
              ? notificationsList.filter((n: any) => !n.isRead).length
              : item.key === 'homework'
                ? homeworkList.length
                : 0;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveModule(item.key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold cursor-pointer transition-colors ${
                activeModule === item.key
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-sky-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
              {badgeCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-amber-500 text-white">
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* OVERVIEW DASHBOARD */}
      {activeModule === 'overview' && (
        <div className="space-y-5">
          {/* 4 Live KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <button
              type="button"
              onClick={() => setActiveModule('fees')}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-sky-400 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>FEES REMAINING</span>
                <CreditCard className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-black text-amber-500 mt-2">
                ₹{remainingNow.toLocaleString('en-IN')}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Total: ₹{netFee.toLocaleString('en-IN')} • Paid: ₹{alreadyPaid.toLocaleString('en-IN')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('attendance')}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-emerald-400 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>ATTENDANCE</span>
                <CalendarCheck className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-black text-emerald-500 mt-2">{attendanceData.rate}%</div>
              <div className="text-[11px] text-slate-500 mt-1">
                {attendanceData.presentDays} Present • {attendanceData.absentDays} Absent ({attendanceData.totalDays} days)
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('progress')}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-purple-400 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>PROGRESS REPORT</span>
                <Award className="w-4 h-4 text-purple-500" />
              </div>
              <div className="text-2xl font-black text-purple-500 mt-2">
                {progressReport.summary.subjectsCount > 0
                  ? `${progressReport.summary.averagePercentage}% (${progressReport.summary.overallGrade})`
                  : 'No Marks Yet'}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {progressReport.summary.subjectsCount} Subjects Assessed
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('homework')}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-blue-400 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>HOMEWORK</span>
                <BookOpen className="w-4 h-4 text-blue-500" />
              </div>
              <div className="text-2xl font-black text-blue-500 mt-2">{homeworkList.length}</div>
              <div className="text-[11px] text-slate-500 mt-1">Assigned for {activeStudent.classGrade}</div>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Student, Parent & Class Teacher Summary */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-500" />
                  Family, Class &amp; Transport Details
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveModule('profile')}
                  className="text-xs font-bold text-sky-600 cursor-pointer hover:underline"
                >
                  Full Profile
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Father / Guardian</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">{displayValue(parents?.father?.name || parents?.guardian?.name)}</div>
                  <div className="text-slate-500 mt-0.5">{displayValue(parents?.father?.phone || parents?.guardian?.phone)}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Mother</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">{displayValue(parents?.mother?.name)}</div>
                  <div className="text-slate-500 mt-0.5">{displayValue(parents?.mother?.phone)}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Class &amp; Class Teacher</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                    {classInfo?.className} - {classInfo?.section}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {classInfo?.classTeacher ? `${classInfo.classTeacher.name} (${classInfo.classTeacher.phone || classInfo.classTeacher.email || 'Faculty'})` : 'Class teacher not assigned'}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Fleet / Commute</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">{displayValue(fleetData?.commuteType)}</div>
                  <div className="text-slate-500 mt-0.5">
                    {fleetData?.busRoute
                      ? `${fleetData.busRoute}${fleetData.busStop ? ` • Stop: ${fleetData.busStop}` : ''}`
                      : fleetData?.hostel
                        ? `Hostel ${fleetData.hostel.blockName} • Room ${fleetData.hostel.roomNo}`
                        : 'Own commute / No route assigned'}
                  </div>
                </div>
              </div>
            </div>

            {/* Live Notifications & Events */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-500" />
                  Notifications &amp; School Circulars
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveModule('notifications')}
                  className="text-xs font-bold text-sky-600 cursor-pointer hover:underline"
                >
                  View All
                </button>
              </div>
              {notificationsList.length === 0 && schoolEventsList.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">No notifications or circulars yet.</div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {notificationsList.slice(0, 4).map((n: any) => (
                    <div
                      key={n.id}
                      className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">{n.title}</span>
                        <span className="text-[10px] font-bold text-sky-600">{n.category || 'ALERT'}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 mt-1">{n.body}</p>
                    </div>
                  ))}
                  {schoolEventsList.slice(0, 3).map((ev: any) => (
                    <div
                      key={ev.id}
                      className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 text-xs flex items-center justify-between"
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{ev.title}</div>
                        <div className="text-[10px] text-slate-500">
                          {ev.startDate} {ev.venue ? `• ${ev.venue}` : ''}
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-purple-500">{ev.category}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* STUDENT & PARENT DETAILS */}
      {activeModule === 'profile' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-black text-slate-900 dark:text-white mb-4">Student Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              {[
                ['Full Name', studentName],
                ['Admission No', activeStudent.admissionNo],
                ['Class & Section', `${activeStudent.classGrade} - ${activeStudent.section || 'A'}`],
                ['Roll No', activeStudent.rollNo],
                ['Date of Birth', activeStudent.dob],
                ['Gender', activeStudent.gender],
                ['Blood Group', activeStudent.bloodGroup],
                ['Email', activeStudent.email],
                ['Address', [activeStudent.address, activeStudent.city, activeStudent.state, activeStudent.pincode].filter(Boolean).join(', ')]
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <div className="text-slate-500">{label}</div>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5">{displayValue(value)}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-black text-slate-900 dark:text-white mb-4">Parent &amp; Guardian Details</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-1">
                <div className="text-[10px] font-bold uppercase text-sky-600">Father</div>
                <div className="font-bold text-sm text-slate-900 dark:text-white">{displayValue(parents?.father?.name)}</div>
                <div className="text-slate-500">Phone: {displayValue(parents?.father?.phone)}</div>
                <div className="text-slate-500">Email: {displayValue(parents?.father?.email)}</div>
                <div className="text-slate-500">Occupation: {displayValue(parents?.father?.occupation)}</div>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-1">
                <div className="text-[10px] font-bold uppercase text-purple-600">Mother</div>
                <div className="font-bold text-sm text-slate-900 dark:text-white">{displayValue(parents?.mother?.name)}</div>
                <div className="text-slate-500">Phone: {displayValue(parents?.mother?.phone)}</div>
                <div className="text-slate-500">Email: {displayValue(parents?.mother?.email)}</div>
                <div className="text-slate-500">Occupation: {displayValue(parents?.mother?.occupation)}</div>
              </div>
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-1">
                <div className="text-[10px] font-bold uppercase text-emerald-600">Emergency / Guardian</div>
                <div className="font-bold text-sm text-slate-900 dark:text-white">
                  {displayValue(parents?.guardian?.name || parents?.guardians?.[0]?.fullName)}
                </div>
                <div className="text-slate-500">Relation: {displayValue(parents?.guardian?.relation || parents?.guardians?.[0]?.relationship)}</div>
                <div className="text-slate-500">Phone: {displayValue(parents?.guardian?.phone || parents?.guardians?.[0]?.phone || activeStudent.emergencyContact)}</div>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* CLASS & TIMETABLE */}
      {activeModule === 'class' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-sm font-black text-slate-900 dark:text-white mb-4">Class &amp; Faculty Details</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-500">Class</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">{displayValue(classInfo?.className)}</div>
              </div>
              <div>
                <div className="text-slate-500">Section &amp; Room</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  Sec {displayValue(classInfo?.section)} {classInfo?.roomNumber ? `(Room ${classInfo.roomNumber})` : ''}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Class Teacher</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {classInfo?.classTeacher?.name || 'Not assigned'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Teacher Contact</div>
                <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                  {classInfo?.classTeacher?.phone || classInfo?.classTeacher?.email || '—'}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-black text-slate-900 dark:text-white">Class Timetable</h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">Day</th>
                    <th className="px-3 py-2.5 font-bold">Period</th>
                    <th className="px-3 py-2.5 font-bold">Timing</th>
                    <th className="px-3 py-2.5 font-bold">Subject</th>
                    <th className="px-3 py-2.5 font-bold">Faculty</th>
                    <th className="px-3 py-2.5 font-bold">Room</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {timetableList.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                        No class timetable has been published yet.
                      </td>
                    </tr>
                  ) : (
                    timetableList.map((slot: any, idx: number) => (
                      <tr key={slot.id || idx}>
                        <td className="px-3 py-2.5 font-bold">{displayValue(slot.day)}</td>
                        <td className="px-3 py-2.5">{displayValue(slot.period)}</td>
                        <td className="px-3 py-2.5 font-mono">
                          {slot.startTime || slot.endTime ? `${slot.startTime || ''} - ${slot.endTime || ''}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-sky-600 dark:text-sky-400">{displayValue(slot.subject)}</td>
                        <td className="px-3 py-2.5">{displayValue(slot.teacherName)}</td>
                        <td className="px-3 py-2.5">{displayValue(slot.room)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* FEES & ONLINE PAYMENT */}
      {activeModule === 'fees' && (
        <div className="space-y-5">
          {/* Fee Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Total Assigned Fee</div>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                ₹{Number(feeSummary?.totalFeeAssigned ?? 0).toLocaleString('en-IN')}
              </div>
              {Number(feeSummary?.concession ?? 0) > 0 && (
                <div className="text-[11px] text-emerald-600 mt-0.5">
                  Concession: ₹{Number(feeSummary?.concession).toLocaleString('en-IN')}
                </div>
              )}
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Net Fee Payable</div>
              <div className="text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
                ₹{netFee.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Total Paid</div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                ₹{alreadyPaid.toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Remaining Balance</div>
              <div className="text-2xl font-black text-amber-500 mt-1">
                ₹{remainingNow.toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {/* Itemized Fee Heads */}
          {feeSummary?.feeBreakdown && Object.keys(feeSummary.feeBreakdown).length > 0 && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-sm font-black text-slate-900 dark:text-white mb-3">Assigned Fee Breakdown</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                {Object.entries(feeSummary.feeBreakdown).map(([k, v]) => (
                  <div key={k} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
                    <div className="text-slate-500 capitalize">{k.replace(/([A-Z])/g, ' $1')}</div>
                    <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                      ₹{Number(v || 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Pay Fee Online Box */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">Pay School Fee</h3>
                <p className="text-xs text-slate-500">
                  Instant receipt &amp; parent email/app notification are sent immediately upon payment.
                </p>
              </div>
              {remainingNow === 0 && netFee > 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600">
                  <CheckCircle2 className="w-4 h-4" /> All Fees Cleared
                </span>
              )}
            </div>

            {payBanner && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold border ${
                  payBanner.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                }`}
              >
                {payBanner.msg}
              </div>
            )}

            <form onSubmit={handlePortalPayFee} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Present Pay Amount (₹)
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={payAmountInput}
                  onChange={e => setPayAmountInput(e.target.value)}
                  placeholder="Enter amount"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">Payment Mode</label>
                <select
                  value={payMode}
                  onChange={e => setPayMode(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-semibold"
                >
                  <option value="UPI">UPI / QR</option>
                  <option value="Net Banking">Net Banking</option>
                  <option value="Card">Debit / Credit Card</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Remaining After Payment
                </label>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-3 py-2 font-mono font-black text-amber-600 dark:text-amber-400 tabular-nums">
                  ₹{remainingAfterPay.toLocaleString('en-IN')}
                </div>
              </div>
              <button
                type="submit"
                disabled={isPaying}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-60"
              >
                {isPaying ? 'Processing...' : 'Pay Now'}
              </button>
            </form>
          </section>

          {/* Payment History Table */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Payment Receipts History</h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">Receipt No</th>
                    <th className="px-3 py-2.5 font-bold">Date</th>
                    <th className="px-3 py-2.5 font-bold">Fee Head</th>
                    <th className="px-3 py-2.5 font-bold">Mode</th>
                    <th className="px-3 py-2.5 font-bold text-right">Paid</th>
                    <th className="px-3 py-2.5 font-bold text-right">Balance</th>
                    <th className="px-3 py-2.5 font-bold text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {feePaymentsList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-slate-500">
                        No fee payments recorded yet.
                      </td>
                    </tr>
                  ) : (
                    feePaymentsList.map((p: any, idx: number) => (
                      <tr key={p.id || idx}>
                        <td className="px-3 py-2.5 font-mono font-bold text-sky-600">{p.receiptNo || p.receipt_no}</td>
                        <td className="px-3 py-2.5">{String(p.date || p.payment_date || '').slice(0, 10)}</td>
                        <td className="px-3 py-2.5">{p.feeHead || p.fee_head || p.category || 'School Fee'}</td>
                        <td className="px-3 py-2.5">{p.paymentMode || p.payment_mode}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-600">
                          ₹{Number(p.paidAmount ?? p.amount_paid ?? 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-amber-600">
                          ₹{Number(p.dueAmount ?? p.due_amount ?? 0).toLocaleString('en-IN')}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedReceipt({
                                ...p,
                                receiptNo: p.receiptNo || p.receipt_no,
                                studentId: activeStudent.id,
                                studentName,
                                admissionNo: activeStudent.admissionNo,
                                classGrade: activeStudent.classGrade,
                                section: activeStudent.section,
                                date: String(p.date || p.payment_date || '').slice(0, 10),
                                feeHead: p.feeHead || p.fee_head || 'School Fee',
                                totalAmount: Number(p.totalAmount ?? p.total_fee ?? netFee),
                                paidAmount: Number(p.paidAmount ?? p.amount_paid ?? 0),
                                dueAmount: Number(p.dueAmount ?? p.due_amount ?? 0),
                                paymentMode: p.paymentMode || p.payment_mode || 'Online',
                                status: 'Paid'
                              })
                            }
                            className="text-sky-600 font-bold hover:underline cursor-pointer"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* PROGRESS REPORT */}
      {activeModule === 'progress' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Average Score</div>
              <div className="text-2xl font-black text-sky-600 mt-1">{progressReport.summary.averagePercentage}%</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Overall Grade</div>
              <div className="text-2xl font-black text-emerald-600 mt-1">{progressReport.summary.overallGrade}</div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Marks Obtained</div>
              <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
                {progressReport.summary.totalMarksObtained} / {progressReport.summary.totalMaxMarks}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Subjects Passed</div>
              <div className="text-2xl font-black text-purple-600 mt-1">
                {progressReport.summary.passedSubjects} / {progressReport.summary.subjectsCount}
              </div>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-black text-slate-900 dark:text-white">Subject-Wise Marks &amp; Teacher Remarks</h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">Exam</th>
                    <th className="px-3 py-2.5 font-bold">Subject</th>
                    <th className="px-3 py-2.5 font-bold text-right">Marks</th>
                    <th className="px-3 py-2.5 font-bold text-right">Max</th>
                    <th className="px-3 py-2.5 font-bold text-right">%</th>
                    <th className="px-3 py-2.5 font-bold text-center">Grade</th>
                    <th className="px-3 py-2.5 font-bold">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                  {progressReport.examMarks.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-8 text-center text-slate-500">
                        No examination marks published yet.
                      </td>
                    </tr>
                  ) : (
                    progressReport.examMarks.map((m: any, idx: number) => (
                      <tr key={m.id || idx}>
                        <td className="px-3 py-2.5 font-semibold">{displayValue(m.examName)}</td>
                        <td className="px-3 py-2.5">{displayValue(m.subject)}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold">{displayValue(m.marksObtained)}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{displayValue(m.maxMarks)}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-sky-600">{displayValue(m.percentage)}%</td>
                        <td className="px-3 py-2.5 text-center font-bold text-emerald-600">{displayValue(m.grade)}</td>
                        <td className="px-3 py-2.5 text-slate-500">{displayValue(m.teacherRemarks)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IdCard className="w-4 h-4 text-sky-600" />
                <h2 className="text-sm font-black text-slate-900 dark:text-white">
                  Examination Hall Tickets &amp; Admit Cards
                </h2>
              </div>
              <span className="text-xs font-bold text-slate-500 tabular-nums">
                {hallTicketsList.length} Issued
              </span>
            </div>
            {hallTicketsList.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                No examination hall tickets have been issued yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {hallTicketsList.map((ht: any, idx: number) => (
                  <div
                    key={ht.id || idx}
                    className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-sky-600">
                        {displayValue(ht.hallTicketNo)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-emerald-600">
                        {displayValue(ht.status || 'Issued')}
                      </span>
                    </div>
                    <div className="text-sm font-black text-slate-900 dark:text-white">
                      {displayValue(ht.examName)}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                      <div>
                        <span className="text-slate-400">Seat:</span>{' '}
                        <span className="font-bold text-slate-800 dark:text-slate-200">
                          {displayValue(ht.seatNumber)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400">Dates:</span>{' '}
                        <span className="font-mono">
                          {ht.startDate ? `${ht.startDate}${ht.endDate ? ` to ${ht.endDate}` : ''}` : '—'}
                        </span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-slate-400">Exam Center:</span>{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {displayValue(ht.examCenter)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ATTENDANCE */}
      {activeModule === 'attendance' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              Attendance Log ({attendanceData.rate}% Present)
            </h2>
            <div className="flex gap-4 text-xs font-bold tabular-nums">
              <span className="text-emerald-600">Present: {attendanceData.presentDays}</span>
              <span className="text-rose-600">Absent: {attendanceData.absentDays}</span>
              <span className="text-amber-600">Late: {attendanceData.lateDays}</span>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 font-bold">Date</th>
                  <th className="px-3 py-2.5 font-bold">Status</th>
                  <th className="px-3 py-2.5 font-bold">Punch Time</th>
                  <th className="px-3 py-2.5 font-bold">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {attendanceData.recentRecords.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-slate-500">
                      No attendance records found for this student.
                    </td>
                  </tr>
                ) : (
                  attendanceData.recentRecords.map((a: any, idx: number) => (
                    <tr key={a.id || idx}>
                      <td className="px-3 py-2.5 font-mono">{String(a.date || '').slice(0, 10)}</td>
                      <td className="px-3 py-2.5 font-bold">{displayValue(a.status)}</td>
                      <td className="px-3 py-2.5 font-mono">{displayValue(a.punchTime)}</td>
                      <td className="px-3 py-2.5 text-slate-500">{displayValue(a.remarks)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* HOMEWORK */}
      {activeModule === 'homework' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">
            Homework &amp; Class Assignments ({activeStudent.classGrade} - {activeStudent.section || 'A'})
          </h2>
          {homeworkList.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">No homework assignments posted for your class yet.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {homeworkList.map((hw: any) => (
                <div
                  key={hw.id}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sky-600">{hw.subject || 'Subject'}</span>
                    <span className="text-slate-500 font-mono">Due: {hw.dueDate || '—'}</span>
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{hw.title}</div>
                  <p className="text-slate-600 dark:text-slate-400">{hw.description || 'No additional instructions'}</p>
                  <div className="text-[11px] text-slate-500 pt-1">
                    Assigned by: {hw.teacherName || 'Faculty'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* FLEET / TRANSPORT & HOSTEL */}
      {activeModule === 'fleet' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Bus className="w-4 h-4 text-sky-500" />
              Transport &amp; Fleet Details
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Commute Type</div>
                <div className="font-bold mt-0.5">{displayValue(fleetData?.commuteType)}</div>
              </div>
              <div>
                <div className="text-slate-500">Bus Route</div>
                <div className="font-bold mt-0.5">{displayValue(fleetData?.busRoute)}</div>
              </div>
              <div>
                <div className="text-slate-500">Vehicle / Route No</div>
                <div className="font-bold mt-0.5">{displayValue(fleetData?.vehicle?.vehicleNo || fleetData?.busRouteNo)}</div>
              </div>
              <div>
                <div className="text-slate-500">Boarding Stop</div>
                <div className="font-bold mt-0.5">{displayValue(fleetData?.busStop)}</div>
              </div>
              <div>
                <div className="text-slate-500">Driver Name</div>
                <div className="font-bold mt-0.5">{displayValue(fleetData?.vehicle?.driverName)}</div>
              </div>
              <div>
                <div className="text-slate-500">Driver / Emergency Phone</div>
                <div className="font-bold mt-0.5">
                  {displayValue(fleetData?.vehicle?.driverPhone || fleetData?.vehicle?.emergencyContact)}
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-purple-500" />
              Hostel Allocation
            </h2>
            {!fleetData?.hostel ? (
              <div className="py-6 text-xs text-slate-500">Not enrolled in campus hostel accommodation.</div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Block / Building</div>
                  <div className="font-bold mt-0.5">{displayValue(fleetData.hostel.blockName)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Room &amp; Bed No</div>
                  <div className="font-bold mt-0.5">
                    Room {displayValue(fleetData.hostel.roomNo)} • Bed {displayValue(fleetData.hostel.bedNo)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Status</div>
                  <div className="font-bold text-emerald-600 mt-0.5">{displayValue(fleetData.hostel.status)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Warden / Guardian Phone</div>
                  <div className="font-bold mt-0.5">{displayValue(fleetData.hostel.guardianPhone)}</div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* NOTIFICATIONS & EVENTS */}
      {activeModule === 'notifications' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">Alerts, Fee Receipts &amp; School Events</h2>
          {notificationsList.length === 0 && schoolEventsList.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">No notifications recorded yet.</div>
          ) : (
            <div className="space-y-2.5 text-xs">
              {notificationsList.map((n: any) => (
                <div key={n.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 dark:text-white">{n.title}</span>
                    <span className="text-[10px] font-bold text-sky-600">{n.category}</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 mt-1">{n.body}</p>
                  {n.createdAt && <div className="text-[10px] text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString()}</div>}
                </div>
              ))}
              {schoolEventsList.map((ev: any) => (
                <div key={ev.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="font-bold text-slate-900 dark:text-white">{ev.title}</div>
                  <div className="text-slate-500 mt-0.5">{ev.startDate} {ev.venue ? `• ${ev.venue}` : ''}</div>
                  {ev.description && <p className="text-slate-600 dark:text-slate-400 mt-1">{ev.description}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ID CARD */}
      {activeModule === 'id-card' && (
        <section className="max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center">
            <div className="text-xs font-bold text-sky-600">{instName}</div>
            {activeStudent.photoUrl ? (
              <img src={activeStudent.photoUrl} alt="Student" className="w-20 h-20 object-cover rounded-full mx-auto my-3" />
            ) : (
              <UserRound className="w-16 h-16 mx-auto my-3 text-slate-400" />
            )}
            <div className="font-black text-slate-900 dark:text-white">{studentName}</div>
            <div className="text-xs text-slate-500 mt-1">
              {activeStudent.classGrade} · Sec {activeStudent.section || 'A'}
            </div>
            <div className="text-xs mt-2 font-mono">Admission No: {activeStudent.admissionNo}</div>
            <div className="text-xs text-slate-500 mt-1">
              Guardian: {displayValue(parents?.father?.name || parents?.guardian?.name)} ({displayValue(parents?.father?.phone || parents?.guardian?.phone)})
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 text-white px-4 py-2 text-xs font-bold cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print ID Card
          </button>
        </section>
      )}

      {/* FEEDBACK */}
      {activeModule === 'feedback' && (
        <section className="max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="font-bold text-sm text-slate-900 dark:text-white">Feedback to School</h2>
          {feedbackNotice && <p className="text-xs text-emerald-600 font-semibold">{feedbackNotice}</p>}
          <form onSubmit={submitFeedback} className="space-y-3">
            <textarea
              value={feedback}
              onChange={e => setFeedback(e.target.value)}
              required
              rows={4}
              maxLength={2000}
              placeholder="Write your feedback or query..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent p-3 text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 text-white px-4 py-2 text-xs font-bold cursor-pointer"
            >
              <Send className="w-4 h-4" /> Submit Feedback
            </button>
          </form>
        </section>
      )}

      {selectedReceipt && (
        <ReceiptGenerator
          receipt={selectedReceipt}
          store={store}
          student={activeStudent}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </div>
  );
};

export default StudentParentDashboardView;
