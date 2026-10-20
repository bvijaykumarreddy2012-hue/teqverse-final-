import React, { useState, useMemo } from 'react';
import {
  MessageSquare,
  Mail,
  Send,
  Smartphone,
  Users,
  CheckCircle2,
  AlertCircle,
  X,
  Sparkles,
  Search,
  Filter,
  CreditCard,
  Calendar,
  Layers,
  FileText,
  Clock,
  Phone,
  RotateCcw,
  Check,
  ChevronRight,
  Zap
} from 'lucide-react';
import { CommunicationLog, SchoolStoreData, Student } from '../types';

interface BulkParentCommunicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  initialTemplate?: 'Fee Reminder' | 'Event Update' | 'Exam Schedule' | 'Transport Notice' | 'Custom Announcement';
  targetStudents?: Student[];
}

export const TEMPLATES = {
  'Fee Reminder': {
    title: 'Urgent: Term 1 School Fee Due Notice',
    sms: 'Dear Parent, Tuition fee of ₹{FEE_DUE} for {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}) is pending. Kindly clear dues before {DATE} via school portal. - {SCHOOL_NAME}',
    emailSubject: 'Official Fee Payment Reminder - {STUDENT_NAME} ({ADMISSION_NO})',
    emailBody: `Dear {PARENT_NAME},

This is an official communication from {SCHOOL_NAME} regarding the pending fee balance for your ward, {STUDENT_NAME}, enrolled in {CLASS_GRADE}, Section {SECTION} (Admission No: {ADMISSION_NO}).

The current outstanding balance is: ₹{FEE_DUE}

We request you to kindly complete the remittance on or before {DATE} through the school online fee counter or at the school accounts office.

For any fee reconciliation queries, please contact accounts@teqverse.in.

Warm Regards,
Finance & Accounts Department
{SCHOOL_NAME}`
  },
  'Event Update': {
    title: 'Invitation: Annual Parent-Teacher Conference (PTM)',
    sms: 'Dear Parent, You are invited to the PTM for {STUDENT_NAME} ({CLASS_GRADE}) on Saturday, {DATE} from 09:30 AM to 01:00 PM. - {SCHOOL_NAME}',
    emailSubject: 'Invitation to Parent-Teacher Meeting (PTM) - {STUDENT_NAME}',
    emailBody: `Dear {PARENT_NAME},

We cordially invite you to the upcoming Parent-Teacher Conference (PTM) to review the academic and holistic progress of {STUDENT_NAME} ({CLASS_GRADE}-{SECTION}).

Date: Saturday, {DATE}
Time: 09:30 AM - 01:00 PM
Venue: Main Academic Block / Respective Homerooms

Your presence and collaboration are vital in supporting your child's educational journey.

Warm Regards,
Principal & Academic Faculty
{SCHOOL_NAME}`
  },
  'Exam Schedule': {
    title: 'CBSE Term Examination Schedule Released',
    sms: 'Dear Parent, Term-1 Examination schedule for {CLASS_GRADE} has been published. Please ensure {STUDENT_NAME} carries the official Hall Ticket. - {SCHOOL_NAME}',
    emailSubject: 'Official Examination Schedule & Guidelines - {STUDENT_NAME}',
    emailBody: `Dear {PARENT_NAME},

The official examination timetable for {CLASS_GRADE} has been finalized and uploaded to the student portal.

Student Name: {STUDENT_NAME}
Roll No: {ROLL_NO}
Class & Section: {CLASS_GRADE} - {SECTION}

Kindly review the attached syllabus and subject-wise timetable. Ensure your ward arrives in complete institutional uniform 15 minutes prior to the commencement bell.

Best of Luck to our Scholars,
Examination Control Cell
{SCHOOL_NAME}`
  },
  'Transport Notice': {
    title: 'Campus Transport Schedule & Fleet Alert',
    sms: 'Transport Alert: Bus Route {BUS_ROUTE} for {STUDENT_NAME} is operating smoothly. Drop-off expected at {BUS_STOP} on schedule. - {SCHOOL_NAME}',
    emailSubject: 'School Bus Transit Update - Route {BUS_ROUTE}',
    emailBody: `Dear {PARENT_NAME},

This is an automated operational notification regarding the school bus transport assigned to {STUDENT_NAME}.

Bus Route: {BUS_ROUTE}
Designated Stop: {BUS_STOP}
Live Fleet Tracking is active in the school ERP portal.

Warm Regards,
Transport Operations Division
{SCHOOL_NAME}`
  },
  'Custom Announcement': {
    title: 'Official School Circular & Notification',
    sms: 'Dear Parent, Please review the important administrative circular regarding {STUDENT_NAME} from {SCHOOL_NAME}.',
    emailSubject: 'Important Notification from {SCHOOL_NAME}',
    emailBody: `Dear {PARENT_NAME},

We are pleased to share the latest institutional updates regarding our scholars.

Student: {STUDENT_NAME} ({CLASS_GRADE}-{SECTION})

Please feel free to reach out to the administrative desk for any clarifications.

Warm Regards,
Administration Desk
{SCHOOL_NAME}`
  }
};

export const BulkParentCommunicationModal: React.FC<BulkParentCommunicationModalProps> = ({
  isOpen,
  onClose,
  store,
  onUpdateStore,
  initialTemplate = 'Fee Reminder',
  targetStudents
}) => {
  const [channel, setChannel] = useState<'SMS' | 'Email' | 'WhatsApp'>('SMS');
  const [selectedTemplate, setSelectedTemplate] = useState<keyof typeof TEMPLATES>(initialTemplate);
  const [filterClass, setFilterClass] = useState<string>('All');
  const [filterSection, setFilterSection] = useState<string>('All');
  const [filterCondition, setFilterCondition] = useState<'All' | 'Fee Defaulters' | 'Bus Commuters' | 'Hostelers'>('Fee Defaulters');

  // Message contents
  const [messageTitle, setMessageTitle] = useState(TEMPLATES[initialTemplate].title);
  const [smsContent, setSmsContent] = useState(TEMPLATES[initialTemplate].sms);
  const [emailSubject, setEmailSubject] = useState(TEMPLATES[initialTemplate].emailSubject);
  const [emailBody, setEmailBody] = useState(TEMPLATES[initialTemplate].emailBody);

  // Dispatch state
  const [isSending, setIsSending] = useState(false);
  const [dispatchSuccess, setDispatchSuccess] = useState<CommunicationLog | null>(null);

  // Sync initialTemplate if changed
  React.useEffect(() => {
    if (initialTemplate) {
      handleSelectTemplate(initialTemplate);
    }
  }, [initialTemplate]);

  // Load template
  const handleSelectTemplate = (tmplKey: keyof typeof TEMPLATES) => {
    setSelectedTemplate(tmplKey);
    setMessageTitle(TEMPLATES[tmplKey].title);
    setSmsContent(TEMPLATES[tmplKey].sms);
    setEmailSubject(TEMPLATES[tmplKey].emailSubject);
    setEmailBody(TEMPLATES[tmplKey].emailBody);
  };

  // Compute recipient list based on filters or direct selection
  const recipients = useMemo(() => {
    if (targetStudents && targetStudents.length > 0) {
      return targetStudents;
    }

    return store.students.filter(student => {
      const matchClass = filterClass === 'All' || student.classGrade === filterClass;
      const matchSection = filterSection === 'All' || student.section === filterSection;

      let matchCondition = true;
      if (filterCondition === 'Fee Defaulters') {
        const payment = store.payments.find(p => p.studentId === student.id);
        matchCondition = payment ? payment.dueAmount > 0 : true; // Default to due if not found
      } else if (filterCondition === 'Bus Commuters') {
        matchCondition = Boolean(student.transportOpted || student.commuteType === 'Day Scholar (Bus)');
      } else if (filterCondition === 'Hostelers') {
        matchCondition = student.commuteType === 'Hosteler';
      }

      return matchClass && matchSection && matchCondition;
    });
  }, [store.students, store.payments, filterClass, filterSection, filterCondition, targetStudents]);

  // Insert Variable into current editor
  const handleInsertVariable = (varTag: string) => {
    if (channel === 'SMS' || channel === 'WhatsApp') {
      setSmsContent(prev => prev + varTag);
    } else {
      setEmailBody(prev => prev + varTag);
    }
  };

  // Sample student for live preview interpolation
  const sampleStudent = recipients[0] || store.students[0] || {
    firstName: 'Aarav',
    lastName: 'Sharma',
    admissionNo: 'TV-2026-0101',
    rollNo: '10A-01',
    classGrade: 'Grade 10',
    section: 'A',
    fatherName: 'Rajesh Sharma',
    parentPhone: '+91 98765 43210',
    parentEmail: 'rajesh.sharma@example.com',
    busRoute: 'Route 04',
    busStop: 'HSR Layout'
  };

  const sampleDue = useMemo(() => {
    const p = store.payments.find(pay => pay.studentId === sampleStudent.id);
    return p ? p.dueAmount.toLocaleString('en-IN') : '14,500';
  }, [store.payments, sampleStudent]);

  // Interpolate message for preview
  const interpolate = (text: string) => {
    return text
      .replace(/{STUDENT_NAME}/g, `${sampleStudent.firstName} ${sampleStudent.lastName}`)
      .replace(/{FIRST_NAME}/g, sampleStudent.firstName)
      .replace(/{ADMISSION_NO}/g, sampleStudent.admissionNo || 'TV-2026-0101')
      .replace(/{ROLL_NO}/g, sampleStudent.rollNo || '10A-01')
      .replace(/{CLASS_GRADE}/g, sampleStudent.classGrade || 'Grade 10')
      .replace(/{SECTION}/g, sampleStudent.section || 'A')
      .replace(/{PARENT_NAME}/g, sampleStudent.fatherName || sampleStudent.motherName || 'Respected Parent')
      .replace(/{FEE_DUE}/g, sampleDue)
      .replace(/{SCHOOL_NAME}/g, store.profile.name)
      .replace(/{DATE}/g, 'October 25, 2026')
      .replace(/{BUS_ROUTE}/g, (sampleStudent as any).busRoute || 'Route 04')
      .replace(/{BUS_STOP}/g, (sampleStudent as any).busStop || 'Main Gate');
  };

  // Handle simulated dispatch
  const handleExecuteDispatch = () => {
    if (recipients.length === 0) {
      alert('No recipients match the current filter.');
      return;
    }

    setIsSending(true);

    setTimeout(() => {
      const newLog: CommunicationLog = {
        id: `comm-${Date.now()}`,
        channel,
        templateType: selectedTemplate as any,
        title: messageTitle,
        messageContent: channel === 'SMS' ? smsContent : emailBody,
        recipientCount: recipients.length,
        recipientGroup: `${filterClass} (${filterSection}) - ${filterCondition}`,
        sentAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        sentBy: store.profile?.principalName?.split(',')?.[0] || 'Administrator',
        status: 'Delivered'
      };

      onUpdateStore(prev => ({
        ...prev,
        communicationLogs: [newLog, ...(prev.communicationLogs || [])]
      }));

      setIsSending(false);
      setDispatchSuccess(newLog);
    }, 1200);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-xs overflow-y-auto animate-in fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-sky-50 via-indigo-50/30 to-purple-50/20 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/20">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  Bulk Parent Communication & Notification Dispatch
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                  Broadcast Hub
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dispatch personalized SMS fee reminders, PTM event invitations, and exam alerts to parents.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body: Two Column Composer & Preview */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {dispatchSuccess ? (
            /* Success confirmation screen */
            <div className="py-8 text-center space-y-4 max-w-md mx-auto">
              <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center shadow-lg shadow-emerald-500/20">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                Broadcast Successfully Dispatched!
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Dispatched <strong>{dispatchSuccess.recipientCount}</strong> {dispatchSuccess.channel} notifications to parents for <em>{dispatchSuccess.title}</em>.
              </p>
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-left text-xs space-y-1.5">
                <div className="flex justify-between text-slate-500">
                  <span>Channel Gateway:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{dispatchSuccess.channel} (Simulated Gateway)</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Target Audience:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{dispatchSuccess.recipientGroup}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Delivery Status:</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">100% Delivered</span>
                </div>
              </div>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  onClick={() => setDispatchSuccess(null)}
                  className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Send Another Message
                </button>
                <button
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-md shadow-sky-600/20 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Filter & Message Composer */}
              <div className="lg:col-span-7 space-y-4">
                {/* Channel Selector */}
                <div className="flex items-center gap-2 p-1.5 bg-slate-100 dark:bg-slate-950 rounded-2xl border border-slate-200 dark:border-slate-800">
                  <button
                    onClick={() => setChannel('SMS')}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      channel === 'SMS'
                        ? 'bg-white dark:bg-slate-800 text-sky-600 dark:text-sky-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>SMS Gateway</span>
                  </button>

                  <button
                    onClick={() => setChannel('Email')}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      channel === 'Email'
                        ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <Mail className="w-4 h-4" />
                    <span>Official Email</span>
                  </button>

                  <button
                    onClick={() => setChannel('WhatsApp')}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      channel === 'WhatsApp'
                        ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>WhatsApp</span>
                  </button>
                </div>

                {/* Recipient Filters */}
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <Filter className="w-3.5 h-3.5 text-sky-500" /> Filter Parent Audience
                    </span>
                    <span className="font-bold text-sky-600 dark:text-sky-400 bg-sky-500/10 px-2.5 py-0.5 rounded-full border border-sky-500/20">
                      {recipients.length} Parents Selected
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                        Class / Grade
                      </label>
                      <select
                        value={filterClass}
                        onChange={e => setFilterClass(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-hidden"
                      >
                        <option value="All">All Grades (1-10)</option>
                        {Array.from(new Set(store.students.map(s => s.classGrade))).filter(Boolean).map(cls => (
                          <option key={cls} value={cls}>{cls}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                        Section
                      </label>
                      <select
                        value={filterSection}
                        onChange={e => setFilterSection(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-hidden"
                      >
                        <option value="All">All Sections</option>
                        <option value="A">Section A</option>
                        <option value="B">Section B</option>
                        <option value="C">Section C</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                        Filter Criteria
                      </label>
                      <select
                        value={filterCondition}
                        onChange={e => setFilterCondition(e.target.value as any)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white outline-hidden font-medium"
                      >
                        <option value="Fee Defaulters">Pending Fee Dues</option>
                        <option value="All">All Enrolled</option>
                        <option value="Bus Commuters">Bus Commuters</option>
                        <option value="Hostelers">Hostelers Only</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Templates Selector */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Pre-Configured Template
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {Object.keys(TEMPLATES).map(key => (
                      <button
                        key={key}
                        onClick={() => handleSelectTemplate(key as any)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          selectedTemplate === key
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {key}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dynamic Variables Pill Bar */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>Click variable to insert into message body:</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[
                      '{STUDENT_NAME}',
                      '{FIRST_NAME}',
                      '{ADMISSION_NO}',
                      '{CLASS_GRADE}',
                      '{SECTION}',
                      '{PARENT_NAME}',
                      '{FEE_DUE}',
                      '{SCHOOL_NAME}',
                      '{DATE}'
                    ].map(tag => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleInsertVariable(tag)}
                        className="px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-[10.5px] font-mono font-bold hover:bg-sky-100 cursor-pointer"
                      >
                        + {tag}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Message Editor: SMS vs Email */}
                {channel === 'Email' ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Email Subject Line
                      </label>
                      <input
                        type="text"
                        value={emailSubject}
                        onChange={e => setEmailSubject(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs outline-hidden focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Email Body Content
                      </label>
                      <textarea
                        rows={7}
                        value={emailBody}
                        onChange={e => setEmailBody(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono outline-hidden focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-semibold text-slate-700 dark:text-slate-300">
                        {channel} Message Text
                      </label>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {smsContent.length} chars ({Math.ceil(smsContent.length / 160) || 1} SMS credits)
                      </span>
                    </div>
                    <textarea
                      rows={5}
                      value={smsContent}
                      onChange={e => setSmsContent(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono outline-hidden focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                )}
              </div>

              {/* Right Column: Live Smartphone / Email Client Preview */}
              <div className="lg:col-span-5 flex flex-col items-center justify-start space-y-3">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 self-start">
                  <Sparkles className="w-3.5 h-3.5 text-sky-500" />
                  Live Preview for Parent ({sampleStudent.fatherName || 'Rajesh Sharma'})
                </div>

                {channel === 'Email' ? (
                  /* Desktop Email Client Mockup */
                  <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 shadow-sm text-xs space-y-3">
                    <div className="border-b border-slate-200 dark:border-slate-800 pb-2 space-y-1">
                      <div className="text-slate-500 text-[11px]">
                        From: <span className="text-slate-800 dark:text-slate-200 font-semibold">{store.profile.name} &lt;notifications@teqverse.in&gt;</span>
                      </div>
                      <div className="text-slate-500 text-[11px]">
                        To: <span className="text-slate-800 dark:text-slate-200 font-semibold">{sampleStudent.parentEmail || 'rajesh.sharma@example.com'}</span>
                      </div>
                      <div className="text-slate-900 dark:text-white font-bold mt-1 text-xs">
                        {interpolate(emailSubject)}
                      </div>
                    </div>
                    <div className="whitespace-pre-line text-slate-700 dark:text-slate-300 text-[11px] leading-relaxed max-h-[300px] overflow-y-auto">
                      {interpolate(emailBody)}
                    </div>
                  </div>
                ) : (
                  /* Smartphone SMS Screen Mockup */
                  <div className="w-[280px] rounded-[36px] border-4 border-slate-800 bg-slate-950 p-3.5 shadow-2xl space-y-3 text-white">
                    {/* Phone speaker & notch */}
                    <div className="w-16 h-3.5 bg-slate-800 rounded-full mx-auto" />

                    {/* Sender bar */}
                    <div className="text-center border-b border-slate-800 pb-2">
                      <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                        VK-TEQSCH
                      </div>
                      <div className="text-[9px] text-slate-500">Official SMS Gateway</div>
                    </div>

                    {/* SMS Bubble */}
                    <div className="py-2 space-y-2">
                      <div className="p-3 rounded-2xl bg-sky-600 text-white text-[11px] leading-relaxed shadow-sm">
                        {interpolate(smsContent)}
                      </div>
                      <div className="text-[9px] text-slate-500 text-right pr-1">
                        Today 09:41 AM • SIM 1
                      </div>
                    </div>

                    {/* Bottom home indicator */}
                    <div className="w-20 h-1 bg-slate-700 rounded-full mx-auto mt-3" />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        {!dispatchSuccess && (
          <div className="p-4 px-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between">
            <div className="text-xs text-slate-500">
              Targeting <strong>{recipients.length}</strong> recipients in queue.
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-slate-500 hover:text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleExecuteDispatch}
                disabled={recipients.length === 0 || isSending}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-sky-600/20 flex items-center gap-2 cursor-pointer transition-all"
              >
                <Send className="w-4 h-4" />
                <span>
                  {isSending
                    ? 'Dispatching Notifications...'
                    : `Send ${channel} Broadcast (${recipients.length})`}
                </span>
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
