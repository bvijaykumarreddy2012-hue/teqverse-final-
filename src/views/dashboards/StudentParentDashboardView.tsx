import React, { useMemo, useState } from 'react';
import {
  UserRound, CalendarCheck, BookOpen, Award, MessageSquare,
  IdCard, ReceiptText, School, CalendarDays, ChevronDown,
  ShieldCheck, AlertCircle, Send, Printer
} from 'lucide-react';
import { SchoolStoreData, Student, UserRole } from '../../types';

type PortalModule =
  | 'overview' | 'profile' | 'attendance' | 'marks' | 'exams'
  | 'results' | 'feedback' | 'id-card' | 'fee-history' | 'class' | 'timetable';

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
  const values = role === 'Parent'
    ? [
        account.linkedStudentIds, account.linked_student_ids,
        account.studentIds, account.student_ids, account.childrenIds,
        account.children_ids, account.studentId, account.student_id,
        account.linkedEntityId, account.linked_entity_id
      ]
    : [
        account.studentId, account.student_id,
        account.linkedEntityId, account.linked_entity_id
      ];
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
  return normalizedValues.map(value => {
    if (value && typeof value === 'object') {
      return String(value.studentId || value.student_id || value.id || value.admissionNo || value.admission_no || '').trim();
    }
    return String(value).trim();
  }).filter(Boolean);
};

const belongsToInstitution = (row: any, student: Student): boolean => {
  const studentTenant = String((student as any).institutionId || (student as any).institution_id || '').trim();
  const rowTenant = String(row?.institutionId || row?.institution_id || '').trim();
  // Missing tenant metadata is not proof of ownership: fail closed rather than
  // risk matching another school's repeated admission number or class label.
  return Boolean(studentTenant && rowTenant && studentTenant === rowTenant);
};

const belongsToStudent = (row: any, student: Student): boolean => {
  if (!belongsToInstitution(row, student)) return false;
  const ids = [student.id, student.studentId].filter(Boolean).map(String);
  const rowIds = [row?.studentId, row?.student_id, row?.studentID, row?.student?.id]
    .filter(Boolean).map(String);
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
  { key: 'profile', label: 'Student Information', icon: UserRound, description: 'Personal details, admission number and contact information' },
  { key: 'attendance', label: 'Attendance', icon: CalendarCheck, description: 'Daily attendance records and status' },
  { key: 'marks', label: 'Marks', icon: BookOpen, description: 'Subject-wise marks and assessments' },
  { key: 'exams', label: 'Exams', icon: CalendarDays, description: 'Exam schedule and examination details' },
  { key: 'results', label: 'Results', icon: Award, description: 'Published examination performance' },
  { key: 'feedback', label: 'Feedback', icon: MessageSquare, description: 'Send feedback to the school' },
  { key: 'id-card', label: 'ID Card', icon: IdCard, description: 'View and print student identity card' },
  { key: 'fee-history', label: 'Fee History', icon: ReceiptText, description: 'Payments, receipts and outstanding balance' },
  { key: 'class', label: 'Class & Section', icon: School, description: 'Current class, section and roll number' },
  { key: 'timetable', label: 'Timetable', icon: CalendarDays, description: 'Class timetable and subject schedule' }
];

export const StudentParentDashboardView: React.FC<Props> = ({
  store, currentRole, currentUserHandle, currentUserIdentity, onUpdateStore
}) => {
  const [activeModule, setActiveModule] = useState<PortalModule>('overview');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [feedbackNotice, setFeedbackNotice] = useState('');

  const account = useMemo(() => {
    const handle = normal(currentUserHandle);
    const localAccount = (store.appUsers || []).find((user: any) =>
      normal(user.username) === handle ||
      normal(user.userName) === handle ||
      normal(user.email) === handle ||
      normal(user.mobileNumber || user.phone) === handle
    );
    // Prefer signed-in server identity, while retaining explicitly provisioned local linkage metadata.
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

  const authorizedStudents = useMemo(() => {
    const ids = linkedIdsFromAccount(account, currentRole);
    const institutionId = String(account?.institutionId || account?.institution_id || '').trim();
    if (!ids.length || !institutionId) return [];
    return (store.students || []).filter((student: any) =>
      !student.isDeleted &&
      String(student.institutionId || student.institution_id || '').trim() === institutionId &&
      ids.some(id => [student.id, student.studentId, student.admissionNo]
        .filter(Boolean).map(String).includes(id))
    );
  }, [store.students, account, currentRole]);

  const activeStudent = useMemo(() => {
    if (!authorizedStudents.length) return null;
    return authorizedStudents.find((student: any) =>
      String(student.id || student.studentId || student.admissionNo) === selectedStudentId
    ) || authorizedStudents[0];
  }, [authorizedStudents, selectedStudentId]);

  const attendance = useMemo(() =>
    (store.attendanceRecords || []).filter((row: any) => activeStudent && belongsToStudent(row, activeStudent)),
    [store.attendanceRecords, activeStudent]
  );
  const marks = useMemo(() =>
    (store.marks || []).filter((row: any) => activeStudent && belongsToStudent(row, activeStudent)),
    [store.marks, activeStudent]
  );
  const exams = useMemo(() => {
    if (!activeStudent) return [];
    return (store.examSchedules || store.exams || []).filter((row: any) => {
      if (!belongsToInstitution(row, activeStudent)) return false;
      if (row.studentId || row.student_id || row.admissionNo || row.admission_no) {
        return belongsToStudent(row, activeStudent);
      }
      const className = normal(row.classGrade ?? row.class_grade ?? row.className);
      const section = normal(row.section);
      return className === normal(activeStudent.classGrade) &&
        (!section || section === normal(activeStudent.section));
    });
  }, [store.examSchedules, store.exams, activeStudent]);
  const payments = useMemo(() =>
    (store.payments || store.feePayments || []).filter((row: any) =>
      activeStudent && belongsToStudent(row, activeStudent)),
    [store.payments, store.feePayments, activeStudent]
  );
  const timetable = useMemo(() => {
    if (!activeStudent) return [];
    return (store.timetable || store.timetableSlots || []).filter((row: any) =>
      belongsToInstitution(row, activeStudent) &&
      normal(row.classGrade ?? row.class_grade ?? row.className) === normal(activeStudent.classGrade) &&
      (!row.section || normal(row.section) === normal(activeStudent.section))
    );
  }, [store.timetable, store.timetableSlots, activeStudent]);

  const openModule = (module: PortalModule) => setActiveModule(module);
  const title = moduleItems.find(item => item.key === activeModule)?.label || 'Dashboard';

  const submitFeedback = (event: React.FormEvent) => {
    event.preventDefault();
    if (!feedback.trim() || !activeStudent) return;
    const entry = {
      id: `portal-feedback-${Date.now()}`,
      institutionId: (account as any).institutionId || (account as any).institution_id,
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
    setFeedbackNotice('Feedback submitted.');
  };

  const rowsTable = (rows: any[], columns: Array<[string, string]>, empty: string) => (
    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
      <table className="w-full text-left text-xs">
        <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
          <tr>{columns.map(([key, label]) => <th key={key} className="px-3 py-3 font-bold">{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.length ? rows.map((row, index) => (
            <tr key={row.id || index}>
              {columns.map(([key]) => <td key={key} className="px-3 py-3 text-slate-700 dark:text-slate-200">{displayValue(row[key])}</td>)}
            </tr>
          )) : <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-slate-500">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );

  if (!account || authorizedStudents.length === 0 || !activeStudent) {
    return (
      <div className="max-w-3xl mx-auto mt-8 rounded-2xl border border-amber-300/60 dark:border-amber-700/50 bg-white dark:bg-slate-900 p-6 space-y-3">
        <div className="w-11 h-11 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center"><AlertCircle className="w-6 h-6" /></div>
        <h1 className="text-lg font-black text-slate-900 dark:text-white">{currentRole === 'Parent' ? 'Parent account needs child linking' : 'Student account linking required'}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {currentRole === 'Parent' ? 'This parent/guardian login is not linked to a child yet. For privacy, TEQVERSE will not display the school-wide student list or another family\'s information.' : 'This student login is not linked to its own student record yet. For privacy, TEQVERSE will not display another student\'s information.'}
        </p>
        <p className="text-xs text-slate-500">Please ask the school administrator to open User Roles & Permissions, edit this account, and link the correct student record(s). Then sign out and sign in again.</p>
      </div>
    );
  }

  const studentName = `${activeStudent.firstName || ''} ${activeStudent.middleName || ''} ${activeStudent.lastName || ''}`.replace(/\s+/g, ' ').trim();

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-sky-600"><ShieldCheck className="w-4 h-4" /> SECURE {currentRole.toUpperCase()} PORTAL</div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white mt-2">{activeModule === 'overview' ? `Welcome, ${studentName}` : title}</h1>
          <p className="text-sm text-slate-500 mt-1">{activeStudent.classGrade} · Section {activeStudent.section} · Admission No. {activeStudent.admissionNo}</p>
        </div>
        {currentRole === 'Parent' && authorizedStudents.length > 1 && (
          <label className="text-xs font-semibold text-slate-500 flex flex-col gap-1">
            Select child
            <select value={String(activeStudent.id || activeStudent.studentId || activeStudent.admissionNo)} onChange={e => setSelectedStudentId(e.target.value)} className="min-w-48 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm text-slate-900 dark:text-white">
              {authorizedStudents.map((student: any) => <option key={student.id || student.studentId} value={student.id || student.studentId || student.admissionNo}>{student.firstName} {student.lastName} · {student.classGrade}-{student.section}</option>)}
            </select>
          </label>
        )}
      </section>

      <nav className="flex flex-wrap gap-2">
        <button onClick={() => openModule('overview')} className={`rounded-xl px-3 py-2 text-xs font-bold ${activeModule === 'overview' ? 'bg-blue-600 text-white' : 'border border-slate-200 dark:border-slate-700'}`}>Dashboard</button>
        {moduleItems.map(item => <button key={item.key} onClick={() => openModule(item.key)} className={`rounded-xl px-3 py-2 text-xs font-bold ${activeModule === item.key ? 'bg-blue-600 text-white' : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'}`}>{item.label}</button>)}
      </nav>

      {activeModule === 'overview' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {moduleItems.map(item => {
            const Icon = item.icon;
            return <button key={item.key} onClick={() => openModule(item.key)} className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-sky-400 transition-colors">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 flex items-center justify-center"><Icon className="w-5 h-5" /></div>
              <div className="font-bold text-sm text-slate-900 dark:text-white mt-3">{item.label}</div>
              <div className="text-xs text-slate-500 mt-1">{item.description}</div>
            </button>;
          })}
        </div>
      )}

      {activeModule === 'profile' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="font-black mb-4">Student Information</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
            {[
              ['Student Name', studentName], ['Admission Number', activeStudent.admissionNo],
              ['Date of Birth', activeStudent.dob], ['Gender', activeStudent.gender],
              ['Class', activeStudent.classGrade], ['Section', activeStudent.section],
              ['Roll Number', activeStudent.rollNo], ['Parent / Guardian', activeStudent.parentName || activeStudent.fatherName],
              ['Contact Number', activeStudent.parentPhone || activeStudent.fatherPhone]
            ].map(([label, value]) => <div key={label}><div className="text-xs text-slate-500">{label}</div><div className="font-semibold mt-1">{displayValue(value)}</div></div>)}
          </div>
        </section>
      )}
      {activeModule === 'attendance' && <section className="space-y-3"><h2 className="font-bold">Attendance Records</h2>{rowsTable(attendance, [['date','Date'],['status','Status'],['punchTime','Time'],['remarks','Remarks']], 'No attendance records found for this student.')}</section>}
      {activeModule === 'marks' && <section className="space-y-3"><h2 className="font-bold">Subject Marks</h2>{rowsTable(marks, [['examName','Exam'],['subject','Subject'],['marksObtained','Marks'],['maxMarks','Maximum Marks'],['grade','Grade']], 'No marks have been published for this student.')}</section>}
      {activeModule === 'exams' && <section className="space-y-3"><h2 className="font-bold">Exam Schedule</h2>{rowsTable(exams, [['examName','Exam'],['subject','Subject'],['date','Date'],['startTime','Start Time'],['room','Room']], 'No exam schedule is available for this class.')}</section>}
      {activeModule === 'results' && <section className="space-y-3"><h2 className="font-bold">Published Results</h2>{rowsTable(marks.filter((row: any) => row.published !== false && row.isPublished !== false), [['examName','Exam'],['subject','Subject'],['marksObtained','Marks'],['maxMarks','Maximum Marks'],['grade','Grade'],['result','Result']], 'No published results are available yet.')}</section>}
      {activeModule === 'feedback' && <section className="max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"><h2 className="font-bold">Feedback to School</h2>{feedbackNotice && <p className="text-xs text-emerald-600">{feedbackNotice}</p>}<form onSubmit={submitFeedback} className="space-y-3"><textarea value={feedback} onChange={e => setFeedback(e.target.value)} required rows={5} maxLength={2000} placeholder="Write your feedback..." className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent p-3 text-sm" /><button type="submit" className="inline-flex items-center gap-2 rounded-xl bg-blue-600 text-white px-4 py-2 text-sm font-bold"><Send className="w-4 h-4" /> Submit Feedback</button></form></section>}
      {activeModule === 'id-card' && <section className="max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"><div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center"><div className="text-xs font-bold text-sky-600">{store.profile.name}</div>{activeStudent.photoUrl ? <img src={activeStudent.photoUrl} alt="Student" className="w-20 h-20 object-cover rounded-full mx-auto my-3" /> : <UserRound className="w-16 h-16 mx-auto my-3 text-slate-400" />}<div className="font-black">{studentName}</div><div className="text-xs text-slate-500 mt-1">{activeStudent.classGrade} · {activeStudent.section}</div><div className="text-xs mt-2">Admission No: {activeStudent.admissionNo}</div></div><button onClick={() => window.print()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 text-white px-4 py-2 text-sm font-bold"><Printer className="w-4 h-4" /> Print ID Card</button></section>}
      {activeModule === 'fee-history' && <section className="space-y-3"><h2 className="font-bold">Fee Payment History</h2>{rowsTable(payments, [['receiptNo','Receipt No'],['date','Date'],['feeHead','Fee Head'],['paidAmount','Paid'],['paymentMode','Payment Mode'],['status','Status']], 'No fee payments found for this student.')}</section>}
      {activeModule === 'class' && <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">{[['Class',activeStudent.classGrade],['Section',activeStudent.section],['Roll Number',activeStudent.rollNo],['Academic Year',store.profile.academicYear]].map(([label,value]) => <div key={label}><div className="text-xs text-slate-500">{label}</div><div className="font-bold mt-1">{displayValue(value)}</div></div>)}</section>}
      {activeModule === 'timetable' && <section className="space-y-3"><h2 className="font-bold">Class Timetable</h2>{rowsTable(timetable, [['day','Day'],['period','Period'],['startTime','Start'],['endTime','End'],['subject','Subject'],['teacherName','Teacher']], 'No timetable has been published for this class.')}</section>}
    </div>
  );
};

export default StudentParentDashboardView;
