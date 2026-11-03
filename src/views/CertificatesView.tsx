import React, { useState, useEffect, useMemo } from 'react';
import {
  Award,
  Shield,
  FileCheck2,
  Lock,
  Search,
  Plus,
  Printer,
  FileText,
  Clock,
  CheckCircle2,
  AlertCircle,
  Archive,
  ArrowRight,
  Filter,
  User,
  KeyRound,
  FileDown,
  Building,
  Calendar,
  X,
  ExternalLink,
  ChevronRight,
  RefreshCw
} from 'lucide-react';
import { SchoolStoreData, LicenseInfo, UserRole, Student } from '../types';
import { useTheme } from '../context/ThemeContext';
import { printCertificateCustodyPdf, generateCertificateCustodyReceiptPdf } from '../utils/clientPdfGenerator';
import { apiClient } from '../services/apiClient';

interface CertificatesViewProps {
  store: SchoolStoreData;
  license?: LicenseInfo;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  currentRole?: UserRole;
}

export interface CustodyRecord {
  id: string;
  custody_receipt_no: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  class_grade: string;
  section: string;
  certificate_type: string;
  certificate_serial_no: string;
  issuing_authority: string;
  received_date: string;
  document_condition: string;
  locker_rack_no: string;
  deposited_by: string;
  depositor_relation: string;
  depositor_phone: string;
  receiving_staff_name: string;
  custody_status: 'In Safe Custody' | 'Return Requested' | 'Approved for Return' | 'Returned';
  return_requested_at?: string;
  return_reason?: string;
  return_approved_by?: string;
  return_approved_at?: string;
  returned_at?: string;
  returned_to_name?: string;
  recipient_id_type?: string;
  recipient_id_proof?: string;
  handover_staff_name?: string;
  notes?: string;
}

const CERTIFICATE_TYPES = [
  '10th SSC Original Marks Memo',
  '12th Intermediate Marks Memo',
  'Original Birth Certificate',
  'Transfer Certificate (TC) from Previous School',
  'Migration Certificate',
  'Caste & Community Certificate',
  'State/National Sports Merit Certificate',
  'Medical Fitness & Immunization Record',
  'Special Category / Disability Certificate',
  'Other Statutory Document'
];

const VAULT_LOCKERS = [
  'VAULT-RACK-01 (Fireproof Safe A)',
  'VAULT-RACK-02 (Fireproof Safe B)',
  'VAULT-RACK-03 (Senior Archives)',
  'LOCKER-04 (Executive Custody)',
  'LOCKER-05 (General Vault Shelf C)'
];

const DOCUMENT_CONDITIONS = [
  'Good / Original Pristine Condition',
  'Laminated / Protected',
  'Folded / Mild Normal Wear',
  'Fragile / Aged Paper'
];

export const CertificatesView: React.FC<CertificatesViewProps> = ({
  store,
  license,
  onUpdateStore,
  currentRole = 'School Admin'
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<'custody_vault' | 'digital_certificates'>('custody_vault');
  const [custodyRecords, setCustodyRecords] = useState<CustodyRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
  const [isReturnRequestModalOpen, setIsReturnRequestModalOpen] = useState(false);
  const [isHandoverModalOpen, setIsHandoverModalOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<CustodyRecord | null>(null);

  // Deposit Form State
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [customStudentName, setCustomStudentName] = useState('');
  const [customAdmissionNo, setCustomAdmissionNo] = useState('');
  const [customClassGrade, setCustomClassGrade] = useState('Class 10');
  const [customSection, setCustomSection] = useState('A');
  const [certType, setCertType] = useState(CERTIFICATE_TYPES[0]);
  const [certSerialNo, setCertSerialNo] = useState('');
  const [issuingAuthority, setIssuingAuthority] = useState('Board of Secondary Education');
  const [docCondition, setDocCondition] = useState(DOCUMENT_CONDITIONS[0]);
  const [lockerRack, setLockerRack] = useState(VAULT_LOCKERS[0]);
  const [depositedBy, setDepositedBy] = useState('');
  const [depositorRelation, setDepositorRelation] = useState('Father');
  const [depositorPhone, setDepositorPhone] = useState('');
  const [receivingStaff, setReceivingStaff] = useState('Registrar Officer');
  const [archivalNotes, setArchivalNotes] = useState('');

  // Return Request Form State
  const [returnReason, setReturnReason] = useState('');

  // Handover Form State
  const [recipientName, setRecipientName] = useState('');
  const [recipientIdType, setRecipientIdType] = useState('Aadhaar Card');
  const [recipientIdNumber, setRecipientIdNumber] = useState('');
  const [handoverStaff, setHandoverStaff] = useState('Registrar Officer');
  const [handoverRemarks, setHandoverRemarks] = useState('');

  // Digital Certificate Generator state
  const [digitalCertStudentId, setDigitalCertStudentId] = useState('');
  const [digitalCertType, setDigitalCertType] = useState('Transfer Certificate (TC)');
  const [digitalCertPurpose, setDigitalCertPurpose] = useState('Higher Education Admission');
  const [digitalCertConducted, setDigitalCertConducted] = useState('Exemplary');
  const [isIssuingStudentCertificate, setIsIssuingStudentCertificate] = useState(false);
  const [issuedCertificateRef, setIssuedCertificateRef] = useState('');

  // Load custody records from server API or local state
  const fetchCustodyRecords = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<{ success: boolean; records: CustodyRecord[] }>('/api/certificates/custody');
      if (res.data?.records && Array.isArray(res.data.records)) {
        setCustodyRecords(res.data.records);
      } else if (store.certificate_custody) {
        setCustodyRecords(store.certificate_custody);
      }
    } catch {
      if (store.certificate_custody) {
        setCustodyRecords(store.certificate_custody);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustodyRecords();
  }, []);

  const students = store.students || [];

  // Filter students for student picker in deposit modal
  const filteredStudents = useMemo(() => {
    if (!studentSearchQuery.trim()) return students.slice(0, 10);
    const q = studentSearchQuery.toLowerCase();
    return students.filter(
      s =>
        (s.name || `${s.firstName || ''} ${s.lastName || ''}`).toLowerCase().includes(q) ||
        (s.admissionNo || '').toLowerCase().includes(q) ||
        (s.classGrade || '').toLowerCase().includes(q)
    ).slice(0, 15);
  }, [students, studentSearchQuery]);

  const handleSelectStudent = (st: Student) => {
    setSelectedStudentId(st.id);
    const fullName = st.name || `${st.firstName || ''} ${st.lastName || ''}`.trim() || 'Scholar';
    setCustomStudentName(fullName);
    setCustomAdmissionNo(st.admissionNo || '');
    setCustomClassGrade(st.classGrade || 'Class 10');
    setCustomSection(st.section || 'A');
    setDepositedBy(st.parentName || st.fatherName || 'Parent');
    setDepositorPhone(st.parentPhone || st.fatherPhone || st.emergencyContact || '');
    setStudentSearchQuery(fullName);
  };

  // Submit Deposit
  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customStudentName.trim() || !certSerialNo.trim()) {
      setFeedbackMsg({ type: 'error', text: 'Please fill in Scholar Name and Certificate Serial Number.' });
      return;
    }

    try {
      const payload = {
        studentId: selectedStudentId || `stu-${Date.now().toString().slice(-4)}`,
        studentName: customStudentName,
        admissionNo: customAdmissionNo,
        classGrade: customClassGrade,
        section: customSection,
        certificateType: certType,
        certificateSerialNo: certSerialNo.trim(),
        issuingAuthority,
        documentCondition: docCondition,
        lockerRackNo: lockerRack,
        depositedBy: depositedBy || 'Parent',
        depositorRelation,
        depositorPhone,
        receivingStaffName: receivingStaff,
        notes: archivalNotes
      };

      const res = await apiClient.post<{ success: boolean; record: CustodyRecord }>('/api/certificates/custody', payload);

      if (res.data?.record) {
        const newRec = res.data.record;
        setCustodyRecords(prev => [newRec, ...prev]);
        onUpdateStore(prev => ({
          ...prev,
          certificate_custody: [newRec, ...(prev.certificate_custody || [])]
        }));

        setFeedbackMsg({
          type: 'success',
          text: `Physical Certificate deposited successfully! Safe Custody Receipt: ${newRec.custody_receipt_no}`
        });

        // Auto prompt receipt print
        printCertificateCustodyPdf(newRec, store.profile);
      }

      setIsDepositModalOpen(false);
      resetDepositForm();
    } catch (err: any) {
      setFeedbackMsg({
        type: 'error',
        text: err?.response?.data?.error || err.message || 'Failed to deposit certificate.'
      });
    }
  };

  const resetDepositForm = () => {
    setSelectedStudentId('');
    setStudentSearchQuery('');
    setCustomStudentName('');
    setCustomAdmissionNo('');
    setCertSerialNo('');
    setArchivalNotes('');
  };

  // Submit Return Request
  const handleRequestReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord) return;

    try {
      const res = await apiClient.put<{ success: boolean; record: CustodyRecord }>(
        `/api/certificates/custody/${selectedRecord.id}/request-return`,
        { reason: returnReason }
      );

      if (res.data?.record) {
        updateRecordInState(res.data.record);
        setFeedbackMsg({
          type: 'success',
          text: `Return request recorded for receipt ${selectedRecord.custody_receipt_no}. Awaiting Admin Approval.`
        });
      }
      setIsReturnRequestModalOpen(false);
      setReturnReason('');
    } catch (err: any) {
      setFeedbackMsg({ type: 'error', text: err.message || 'Failed to request return.' });
    }
  };

  // Approve Return
  const handleApproveReturn = async (record: CustodyRecord) => {
    try {
      const res = await apiClient.put<{ success: boolean; record: CustodyRecord }>(
        `/api/certificates/custody/${record.id}/approve-return`,
        {}
      );
      if (res.data?.record) {
        updateRecordInState(res.data.record);
        setFeedbackMsg({
          type: 'success',
          text: `Return approved for receipt ${record.custody_receipt_no}. Physical handover can now proceed.`
        });
      }
    } catch (err: any) {
      setFeedbackMsg({ type: 'error', text: err.message || 'Approval failed.' });
    }
  };

  // Submit Physical Handover
  const handleHandoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecord || !recipientName.trim() || !recipientIdNumber.trim()) {
      setFeedbackMsg({ type: 'error', text: 'Recipient Name and ID Document Number are mandatory.' });
      return;
    }

    try {
      const payload = {
        returnedToName: recipientName.trim(),
        recipientIdType,
        recipientIdProof: recipientIdNumber.trim(),
        handoverStaffName: handoverStaff,
        notes: handoverRemarks
      };

      const res = await apiClient.post<{ success: boolean; record: CustodyRecord }>(
        `/api/certificates/custody/${selectedRecord.id}/handover`,
        payload
      );

      if (res.data?.record) {
        updateRecordInState(res.data.record);
        setFeedbackMsg({
          type: 'success',
          text: `Original certificate handed over to ${recipientName}. Handover voucher generated.`
        });
        printCertificateCustodyPdf(res.data.record, store.profile);
      }

      setIsHandoverModalOpen(false);
      setRecipientName('');
      setRecipientIdNumber('');
      setHandoverRemarks('');
    } catch (err: any) {
      setFeedbackMsg({ type: 'error', text: err.message || 'Failed to execute handover.' });
    }
  };

  const updateRecordInState = (updated: CustodyRecord) => {
    setCustodyRecords(prev => prev.map(r => (r.id === updated.id ? updated : r)));
    onUpdateStore(prev => ({
      ...prev,
      certificate_custody: (prev.certificate_custody || []).map(r => (r.id === updated.id ? updated : r))
    }));
  };

  // Computed Metrics
  const totalInCustody = custodyRecords.filter(r => r.custody_status === 'In Safe Custody').length;
  const totalReturnRequested = custodyRecords.filter(r => r.custody_status === 'Return Requested').length;
  const totalApproved = custodyRecords.filter(r => r.custody_status === 'Approved for Return').length;
  const totalReturned = custodyRecords.filter(r => r.custody_status === 'Returned').length;

  const filteredRecords = useMemo(() => {
    return custodyRecords.filter(r => {
      const matchesStatus = statusFilter === 'ALL' || r.custody_status === statusFilter;
      const s = searchTerm.toLowerCase();
      const matchesSearch =
        !s ||
        (r.student_name || '').toLowerCase().includes(s) ||
        (r.admission_no || '').toLowerCase().includes(s) ||
        (r.custody_receipt_no || '').toLowerCase().includes(s) ||
        (r.certificate_serial_no || '').toLowerCase().includes(s) ||
        (r.certificate_type || '').toLowerCase().includes(s);
      return matchesStatus && matchesSearch;
    });
  }, [custodyRecords, statusFilter, searchTerm]);

  return (
    <div className="space-y-6">
      {/* Top Header Banner */}
      <div
        className={`p-6 rounded-2xl border transition-all ${
          isDark
            ? 'bg-gradient-to-r from-[#03152d] via-[#041d3d] to-[#05244c] border-sky-900/60 shadow-xl'
            : 'bg-gradient-to-r from-sky-50 via-blue-50 to-indigo-50 border-sky-200 shadow-sm'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                <Shield className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/30">
                Phase 4 • Document Security Subsystem
              </span>
            </div>
            <h1 className="text-xl lg:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              Physical Original Certificate Custody Vault & Testimonials
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
              Full physical custody lifecycle: secure deposit, locker rack tracking, anti-duplicate verification,
              statutory acknowledgements with vector PDF print, return approval workflow, and verified handover.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setIsDepositModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/25 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              Deposit Original Certificate
            </button>
            <button
              onClick={fetchCustodyRecords}
              className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                isDark
                  ? 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300 shadow-xs'
              }`}
              title="Refresh Records"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 mt-6 pt-5 border-t border-slate-200/40 dark:border-slate-800/60">
          <button
            onClick={() => setActiveTab('custody_vault')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'custody_vault'
                ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            Physical Custody Vault ({custodyRecords.length})
          </button>
          <button
            onClick={() => setActiveTab('digital_certificates')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'digital_certificates'
                ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Digital School Certificates (TC, Study, Conduct)
          </button>
        </div>
      </div>

      {/* User Feedback Alert */}
      {feedbackMsg && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between gap-3 text-xs font-medium border ${
            feedbackMsg.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
              : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{feedbackMsg.text}</span>
          </div>
          <button onClick={() => setFeedbackMsg(null)} className="p-1 hover:opacity-80 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {activeTab === 'custody_vault' ? (
        <>
          {/* Key Custody Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div
              className={`p-4 rounded-2xl border ${
                isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  In Safe Custody
                </span>
                <span className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-500">
                  <Lock className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">{totalInCustody}</span>
                <span className="text-[10px] text-emerald-500 font-bold">Locked in Vault</span>
              </div>
            </div>

            <div
              className={`p-4 rounded-2xl border ${
                isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Return Requested
                </span>
                <span className="p-1.5 rounded-lg bg-amber-500/15 text-amber-500">
                  <Clock className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">
                  {totalReturnRequested}
                </span>
                <span className="text-[10px] text-amber-500 font-bold">Pending Approval</span>
              </div>
            </div>

            <div
              className={`p-4 rounded-2xl border ${
                isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Approved For Return
                </span>
                <span className="p-1.5 rounded-lg bg-sky-500/15 text-sky-500">
                  <FileCheck2 className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">{totalApproved}</span>
                <span className="text-[10px] text-sky-400 font-bold">Ready for Handover</span>
              </div>
            </div>

            <div
              className={`p-4 rounded-2xl border ${
                isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Returned to Owners
                </span>
                <span className="p-1.5 rounded-lg bg-slate-500/15 text-slate-400">
                  <Archive className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">{totalReturned}</span>
                <span className="text-[10px] text-slate-400 font-bold">Audit Completed</span>
              </div>
            </div>
          </div>

          {/* Search & Status Filters */}
          <div
            className={`p-4 rounded-2xl border flex flex-col md:flex-row items-center justify-between gap-3 ${
              isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="relative w-full md:w-96">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by Scholar, Admission No, Receipt No, Serial..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className={`w-full pl-9 pr-3 py-2 text-xs rounded-xl border focus:outline-hidden focus:ring-1 focus:ring-sky-500 ${
                  isDark
                    ? 'bg-slate-900/80 border-slate-700 text-white placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>

            <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1 shrink-0">
                <Filter className="w-3.5 h-3.5" /> Filter:
              </span>
              {(['ALL', 'In Safe Custody', 'Return Requested', 'Approved for Return', 'Returned'] as const).map(st => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer shrink-0 ${
                    statusFilter === st
                      ? 'bg-sky-600 text-white shadow-xs'
                      : isDark
                      ? 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200'
                  }`}
                >
                  {st === 'ALL' ? 'All Records' : st}
                </button>
              ))}
            </div>
          </div>

          {/* Custody Records Table */}
          <div
            className={`rounded-2xl border overflow-hidden ${
              isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr
                    className={`border-b text-[11px] font-black uppercase tracking-wider ${
                      isDark
                        ? 'bg-slate-900/60 border-slate-800 text-slate-400'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <th className="px-4 py-3.5">Custody Receipt</th>
                    <th className="px-4 py-3.5">Scholar & Class</th>
                    <th className="px-4 py-3.5">Document Specifications</th>
                    <th className="px-4 py-3.5">Locker & Condition</th>
                    <th className="px-4 py-3.5">Deposited By</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                        <Lock className="w-8 h-8 mx-auto text-slate-500 mb-2 opacity-50" />
                        <p className="font-bold">No Physical Original Certificates match your criteria.</p>
                        <p className="text-[11px] mt-1 text-slate-500">
                          Click "Deposit Original Certificate" above to record physical certificates in safe custody.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map(r => {
                      const isReturned = r.custody_status === 'Returned';
                      const isRequested = r.custody_status === 'Return Requested';
                      const isApproved = r.custody_status === 'Approved for Return';

                      return (
                        <tr
                          key={r.id}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors ${
                            isRequested ? 'bg-amber-500/5' : ''
                          }`}
                        >
                          <td className="px-4 py-3.5">
                            <div className="font-mono font-bold text-sky-500 flex items-center gap-1.5">
                              <span>{r.custody_receipt_no}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {r.received_date ? new Date(r.received_date).toLocaleDateString('en-IN') : 'Recent'}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="font-bold text-slate-900 dark:text-white">{r.student_name}</div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Adm: {r.admission_no || 'N/A'} • {r.class_grade}-{r.section}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 max-w-xs">
                            <div className="font-semibold text-slate-800 dark:text-slate-200 line-clamp-1">
                              {r.certificate_type}
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                              SN: {r.certificate_serial_no} • {r.issuing_authority}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                              <KeyRound className="w-2.5 h-2.5 text-amber-500" />
                              {r.locker_rack_no}
                            </span>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                              {r.document_condition}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="font-medium text-slate-800 dark:text-slate-300">
                              {r.deposited_by} ({r.depositor_relation})
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Ph: {r.depositor_phone || 'On Record'}
                            </div>
                          </td>

                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                                r.custody_status === 'In Safe Custody'
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                  : r.custody_status === 'Return Requested'
                                  ? 'bg-amber-500/15 text-amber-400 border-amber-500/30 animate-pulse'
                                  : r.custody_status === 'Approved for Return'
                                  ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                                  : 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                              }`}
                            >
                              {r.custody_status === 'In Safe Custody' && <Lock className="w-2.5 h-2.5" />}
                              {r.custody_status === 'Return Requested' && <Clock className="w-2.5 h-2.5" />}
                              {r.custody_status === 'Approved for Return' && <CheckCircle2 className="w-2.5 h-2.5" />}
                              {r.custody_status === 'Returned' && <Archive className="w-2.5 h-2.5" />}
                              {r.custody_status}
                            </span>
                          </td>

                          <td className="px-4 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* Print Button */}
                              <button
                                onClick={() => printCertificateCustodyPdf(r, store.profile)}
                                className="p-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 transition-all cursor-pointer"
                                title="Print Vector Custody Receipt"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>

                              {/* Lifecycle Action Buttons */}
                              {r.custody_status === 'In Safe Custody' && (
                                <button
                                  onClick={() => {
                                    setSelectedRecord(r);
                                    setIsReturnRequestModalOpen(true);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-500/30 text-[11px] font-bold transition-all cursor-pointer"
                                >
                                  Request Return
                                </button>
                              )}

                              {isRequested && (
                                <button
                                  onClick={() => handleApproveReturn(r)}
                                  className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold shadow-xs transition-all cursor-pointer"
                                >
                                  Approve Return
                                </button>
                              )}

                              {isApproved && (
                                <button
                                  onClick={() => {
                                    setSelectedRecord(r);
                                    setRecipientName(r.deposited_by || r.student_name);
                                    setIsHandoverModalOpen(true);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold shadow-xs transition-all cursor-pointer"
                                >
                                  Handover to Owner
                                </button>
                              )}

                              {isReturned && (
                                <span className="text-[10px] text-slate-500 font-medium">
                                  Handed to: {r.returned_to_name || 'Owner'}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Digital School Certificate Generator Tab */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div
            className={`p-6 rounded-2xl border space-y-4 lg:col-span-1 ${
              isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" />
              <h2 className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-white">
                Issue Digital Certificate
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generate officially numbered digital school certificates with school seal, QR verification code, and instant print.
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">Select Scholar</label>
                <select
                  value={digitalCertStudentId}
                  onChange={e => setDigitalCertStudentId(e.target.value)}
                  className={`w-full mt-1 px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="">-- Choose Student --</option>
                  {students.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name || `${s.firstName || ''} ${s.lastName || ''}`} (Adm: {s.admissionNo || 'N/A'}, Class {s.classGrade}-{s.section})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">Certificate Type</label>
                <select
                  value={digitalCertType}
                  onChange={e => setDigitalCertType(e.target.value)}
                  className={`w-full mt-1 px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="Transfer Certificate (TC)">Transfer Certificate (TC)</option>
                  <option value="Study & Bonafide Certificate">Study & Bonafide Certificate</option>
                  <option value="Conduct & Character Certificate">Conduct & Character Certificate</option>
                  <option value="Merit & Academic Excellence Award">Merit & Academic Excellence Award</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">Purpose / Remarks</label>
                <input
                  type="text"
                  value={digitalCertPurpose}
                  onChange={e => setDigitalCertPurpose(e.target.value)}
                  className={`w-full mt-1 px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">Conduct & Character Rating</label>
                <select
                  value={digitalCertConducted}
                  onChange={e => setDigitalCertConducted(e.target.value)}
                  className={`w-full mt-1 px-3 py-2 text-xs rounded-xl border focus:outline-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="Exemplary">Exemplary</option>
                  <option value="Very Good">Very Good</option>
                  <option value="Good">Good</option>
                  <option value="Satisfactory">Satisfactory</option>
                </select>
              </div>

              <button
                disabled={isIssuingStudentCertificate}
                onClick={async () => {
                  const st = students.find(s => s.id === digitalCertStudentId);
                  if (!st) {
                    alert('Please select a scholar first.');
                    return;
                  }
                  setIsIssuingStudentCertificate(true);
                  try {
                    const response = await apiClient.post(
                      `/api/v1/students/${encodeURIComponent(st.id)}/certificates`,
                      {
                        certificateType: digitalCertType,
                        purpose: digitalCertPurpose,
                        conductGrade: digitalCertConducted,
                        academicYear: (store.profile as any).academicYear || (store.profile as any).academic_year || ''
                      }
                    );
                    if (response.status !== 201 || !response.data?.record) {
                      setFeedbackMsg({ type: 'error', text: response.error || 'Certificate was not issued. Please retry.' });
                      return;
                    }
                    setIssuedCertificateRef(response.data.record.certificate_no || '');
                    setFeedbackMsg({ type: 'success', text: `Certificate issued and saved: ${response.data.record.certificate_no}` });
                    window.print();
                  } catch (error: any) {
                    setFeedbackMsg({ type: 'error', text: error?.message || 'Certificate issuance failed. No certificate was saved.' });
                  } finally {
                    setIsIssuingStudentCertificate(false);
                  }
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-sky-600/30 transition-all disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                {isIssuingStudentCertificate ? 'Saving Certificate…' : 'Issue, Save & Print Certificate'}
              </button>
              {issuedCertificateRef && (
                <p className="mt-2 text-[11px] text-emerald-600 font-semibold">Saved certificate reference: {issuedCertificateRef}</p>
              )}
            </div>
          </div>

          {/* Certificate Live Preview Box */}
          <div
            className={`p-8 rounded-2xl border lg:col-span-2 relative ${
              isDark ? 'bg-[#031124] border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            {/* Border frame */}
            <div className="border-4 border-double border-amber-600/40 p-6 rounded-xl space-y-6 text-center">
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-widest text-amber-500">Official Certificate</span>
                <h3 className="text-xl font-black text-slate-900 dark:text-white uppercase tracking-wider">
                  {store.profile.name}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {store.profile.address} • Affiliated to {store.profile.board} (Affiliation No: {store.profile.affiliationNo})
                </p>
              </div>

              <div className="py-2">
                <span className="inline-block px-5 py-1.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30 font-serif font-black text-sm tracking-wider uppercase">
                  {digitalCertType}
                </span>
              </div>

              {digitalCertStudentId ? (
                (() => {
                  const st = students.find(s => s.id === digitalCertStudentId);
                  const name = st?.name || `${st?.firstName || ''} ${st?.lastName || ''}`.trim() || 'Scholar';
                  return (
                    <div className="text-xs text-slate-700 dark:text-slate-300 leading-loose max-w-lg mx-auto text-justify space-y-3">
                      <p>
                        This is to certify that <strong>{name}</strong>, Son/Daughter of{' '}
                        <strong>{st?.parentName || st?.fatherName || 'Not recorded'}</strong>, bearing Admission No.{' '}
                        <strong>{st?.admissionNo || 'N/A'}</strong>, is a bonafide scholar of this institution studying in{' '}
                        <strong>Class {st?.classGrade || 'Not recorded'} - Section {st?.section || 'Not recorded'}</strong> during the academic session{' '}
                        <strong>{(store.profile as any).academicYear || (store.profile as any).academic_year || 'Current academic year'}</strong>.
                      </p>
                      <p>
                        During the tenure of their study, their general conduct and moral character have been found to be{' '}
                        <strong>{digitalCertConducted}</strong>. This certificate is issued on request for the purpose of{' '}
                        <strong>{digitalCertPurpose}</strong>.
                      </p>
                    </div>
                  );
                })()
              ) : (
                <div className="py-12 text-slate-400 text-xs italic">
                  Select a student from the left menu to preview the live institutional testimonial.
                </div>
              )}

              <div className="pt-8 flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-400">
                <div className="text-left">
                  <div>Date: {new Date().toLocaleDateString('en-IN')}</div>
                  <div className="text-[9px] font-mono text-slate-400">Cert Ref: {issuedCertificateRef || 'Not issued yet'}</div>
                </div>
                <div className="text-center">
                  <div className="w-16 h-16 mx-auto rounded-full border-2 border-dashed border-amber-500/40 flex items-center justify-center text-[9px] text-amber-500 uppercase font-black">
                    Official Seal
                  </div>
                </div>
                <div className="text-right">
                  <div className="border-t border-slate-400 pt-1 w-28 text-center">Principal Signature</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: Deposit Original Certificate */}
      {isDepositModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div
            className={`w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden max-h-[90vh] flex flex-col ${
              isDark ? 'bg-[#031124] border-slate-700' : 'bg-white border-slate-200'
            }`}
          >
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Deposit Original Certificate into Physical Safe Vault
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Creates an audit-ready safe custody record and prints a statutory receipt voucher.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsDepositModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDepositSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Scholar Selection */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Select Scholar (Directory Search)
                </label>
                <div className="relative mt-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search student by name or admission no..."
                    value={studentSearchQuery}
                    onChange={e => setStudentSearchQuery(e.target.value)}
                    className={`w-full pl-8 pr-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                {filteredStudents.length > 0 && !selectedStudentId && studentSearchQuery && (
                  <div
                    className={`mt-1 max-h-32 overflow-y-auto rounded-xl border p-1 divide-y ${
                      isDark ? 'bg-slate-900 border-slate-700 divide-slate-800' : 'bg-white border-slate-200 divide-slate-100'
                    }`}
                  >
                    {filteredStudents.map(st => (
                      <button
                        type="button"
                        key={st.id}
                        onClick={() => handleSelectStudent(st)}
                        className="w-full text-left px-3 py-1.5 rounded-lg text-xs hover:bg-sky-600/15 flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-bold">{st.name || `${st.firstName || ''} ${st.lastName || ''}`}</span>
                        <span className="text-[10px] text-slate-400">
                          Adm: {st.admissionNo || 'N/A'} • {st.classGrade}-{st.section}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Scholar manual inputs */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div className="md:col-span-2">
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Scholar Name *</label>
                  <input
                    type="text"
                    required
                    value={customStudentName}
                    onChange={e => setCustomStudentName(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Admission No</label>
                  <input
                    type="text"
                    value={customAdmissionNo}
                    onChange={e => setCustomAdmissionNo(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Class & Sec</label>
                  <input
                    type="text"
                    value={`${customClassGrade} - ${customSection}`}
                    onChange={e => {
                      const parts = e.target.value.split('-');
                      setCustomClassGrade(parts[0]?.trim() || 'Class 10');
                      setCustomSection(parts[1]?.trim() || 'A');
                    }}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              {/* Certificate Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Certificate Type *</label>
                  <select
                    value={certType}
                    onChange={e => setCertType(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    {CERTIFICATE_TYPES.map(t => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                    Original Serial / Reference No *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. CBSE-2024-984321"
                    value={certSerialNo}
                    onChange={e => setCertSerialNo(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden font-mono ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Issuing Authority</label>
                  <input
                    type="text"
                    value={issuingAuthority}
                    onChange={e => setIssuingAuthority(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Document Condition</label>
                  <select
                    value={docCondition}
                    onChange={e => setDocCondition(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    {DOCUMENT_CONDITIONS.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Vault Locker / Rack</label>
                  <select
                    value={lockerRack}
                    onChange={e => setLockerRack(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    {VAULT_LOCKERS.map(l => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Depositor Info */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Deposited By (Name)</label>
                  <input
                    type="text"
                    placeholder="Parent or Guardian"
                    value={depositedBy}
                    onChange={e => setDepositedBy(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Relationship</label>
                  <select
                    value={depositorRelation}
                    onChange={e => setDepositorRelation(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="Father">Father</option>
                    <option value="Mother">Mother</option>
                    <option value="Legal Guardian">Legal Guardian</option>
                    <option value="Self / Scholar">Self / Scholar</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">Contact Phone</label>
                  <input
                    type="tel"
                    placeholder="+91 98765 43210"
                    value={depositorPhone}
                    onChange={e => setDepositorPhone(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                  Receiving Registrar Officer
                </label>
                <input
                  type="text"
                  value={receivingStaff}
                  onChange={e => setReceivingStaff(e.target.value)}
                  className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                  Special Archival Notes / Remarks
                </label>
                <textarea
                  rows={2}
                  value={archivalNotes}
                  onChange={e => setArchivalNotes(e.target.value)}
                  placeholder="e.g. Deposited during Class 11 admission. Verified against original board hologram."
                  className={`w-full mt-1 px-3 py-2 rounded-xl border text-xs focus:outline-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsDepositModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-2 cursor-pointer shadow-md shadow-amber-500/25"
                >
                  <Lock className="w-4 h-4" />
                  Deposit & Print Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Request Return */}
      {isReturnRequestModalOpen && selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div
            className={`w-full max-w-lg rounded-2xl border shadow-2xl p-5 space-y-4 ${
              isDark ? 'bg-[#031124] border-slate-700' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-3 border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-500" />
                Request Return of Original Certificate
              </h3>
              <button
                onClick={() => setIsReturnRequestModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-900 text-xs space-y-1">
              <div>
                Receipt: <span className="font-mono font-bold text-sky-500">{selectedRecord.custody_receipt_no}</span>
              </div>
              <div>
                Scholar: <span className="font-bold">{selectedRecord.student_name}</span>
              </div>
              <div>
                Document: <span className="font-semibold">{selectedRecord.certificate_type}</span> (SN:{' '}
                {selectedRecord.certificate_serial_no})
              </div>
            </div>

            <form onSubmit={handleRequestReturn} className="space-y-4 text-xs">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">Reason for Return *</label>
                <textarea
                  required
                  rows={3}
                  value={returnReason}
                  onChange={e => setReturnReason(e.target.value)}
                  placeholder="e.g. Required for passport verification, college admission counselling, or transfer."
                  className={`w-full mt-1 px-3 py-2 rounded-xl border focus:outline-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsReturnRequestModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer"
                >
                  Submit Return Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Handover to Owner */}
      {isHandoverModalOpen && selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div
            className={`w-full max-w-lg rounded-2xl border shadow-2xl p-5 space-y-4 ${
              isDark ? 'bg-[#031124] border-slate-700' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between border-b pb-3 border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                Physical Certificate Handover & Discharge
              </h3>
              <button
                onClick={() => setIsHandoverModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-900 text-xs space-y-1">
              <div>
                Receipt: <span className="font-mono font-bold text-sky-500">{selectedRecord.custody_receipt_no}</span>
              </div>
              <div>
                Scholar: <span className="font-bold">{selectedRecord.student_name}</span>
              </div>
              <div>
                Document: <span className="font-semibold">{selectedRecord.certificate_type}</span>
              </div>
            </div>

            <form onSubmit={handleHandoverSubmit} className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">Recipient Full Name *</label>
                <input
                  type="text"
                  required
                  value={recipientName}
                  onChange={e => setRecipientName(e.target.value)}
                  className={`w-full mt-1 px-3 py-2 rounded-xl border focus:outline-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase">ID Proof Type *</label>
                  <select
                    value={recipientIdType}
                    onChange={e => setRecipientIdType(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border focus:outline-hidden ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  >
                    <option value="Aadhaar Card">Aadhaar Card</option>
                    <option value="Voter ID">Voter ID</option>
                    <option value="Driving License">Driving License</option>
                    <option value="Passport">Passport</option>
                    <option value="PAN Card">PAN Card</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase">ID Document Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. XXXX-XXXX-5432"
                    value={recipientIdNumber}
                    onChange={e => setRecipientIdNumber(e.target.value)}
                    className={`w-full mt-1 px-3 py-2 rounded-xl border focus:outline-hidden font-mono ${
                      isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">Handover Staff Officer</label>
                <input
                  type="text"
                  value={handoverStaff}
                  onChange={e => setHandoverStaff(e.target.value)}
                  className={`w-full mt-1 px-3 py-2 rounded-xl border focus:outline-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">Handover Remarks</label>
                <textarea
                  rows={2}
                  value={handoverRemarks}
                  onChange={e => setHandoverRemarks(e.target.value)}
                  placeholder="Original document inspected by recipient and handed over in pristine condition."
                  className={`w-full mt-1 px-3 py-2 rounded-xl border focus:outline-hidden ${
                    isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsHandoverModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer shadow-md shadow-emerald-600/30"
                >
                  Complete Handover & Print
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
