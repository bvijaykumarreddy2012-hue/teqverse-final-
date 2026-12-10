import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  FileCheck2,
  Printer,
  CheckCircle2,
  Download,
  Loader2,
  Send,
  Users,
  AlertCircle,
  Trash2
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { renderBarcodeSvg, renderQrSvg } from '../utils/qrBarcode';
import { exportElementToPdf } from '../utils/pdfExport';
import { apiClient } from '../services/apiClient';

interface HallTicketViewProps {
  store: SchoolStoreData;
}

export const HallTicketView: React.FC<HallTicketViewProps> = ({ store }) => {
  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    (store.classes || []).forEach(c => {
      if (c?.name) set.add(String(c.name));
    });
    (store.students || []).forEach(s => {
      if (!s.isDeleted && s.classGrade) set.add(String(s.classGrade));
    });
    return Array.from(set);
  }, [store.classes, store.students]);

  const availableSections = useMemo(() => {
    const set = new Set<string>(['A', 'B', 'C']);
    (store.students || []).forEach(s => {
      if (!s.isDeleted && s.section) set.add(String(s.section));
    });
    return Array.from(set);
  }, [store.students]);

  const [selectedExamId, setSelectedExamId] = useState(store.exams[0]?.id || '');
  const [selectedClass, setSelectedClass] = useState(availableClasses[0] || '');
  const [selectedSection, setSelectedSection] = useState(availableSections[0] || 'A');
  const [templateStyle, setTemplateStyle] = useState<'Standard' | 'Modern' | 'Premium' | 'Compact'>('Modern');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const [ticketsByStudentId, setTicketsByStudentId] = useState<Record<string, any>>({});
  const [isIssuing, setIsIssuing] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [hallTicketNoInput, setHallTicketNoInput] = useState('');
  const [seatNumberInput, setSeatNumberInput] = useState('');
  const [examCenterInput, setExamCenterInput] = useState(
    store.profile.name ? `${store.profile.name} Examination Hall` : 'Campus Main Examination Hall'
  );

  const hallTicketRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedExamId && store.exams[0]?.id) {
      setSelectedExamId(store.exams[0].id);
    }
  }, [store.exams, selectedExamId]);

  useEffect(() => {
    if ((!selectedClass || !availableClasses.includes(selectedClass)) && availableClasses[0]) {
      setSelectedClass(availableClasses[0]);
    }
  }, [availableClasses, selectedClass]);

  const eligibleStudents = useMemo(
    () =>
      (store.students || []).filter(
        s =>
          !s.isDeleted &&
          (!selectedClass || s.classGrade === selectedClass) &&
          (!selectedSection || s.section === selectedSection) &&
          (s.status || 'Active') === 'Active'
      ),
    [store.students, selectedClass, selectedSection]
  );

  const [selectedStudentId, setSelectedStudentId] = useState(eligibleStudents[0]?.id || store.students[0]?.id || '');

  useEffect(() => {
    if (eligibleStudents.length > 0 && !eligibleStudents.some(s => s.id === selectedStudentId)) {
      setSelectedStudentId(eligibleStudents[0].id || '');
    }
  }, [eligibleStudents, selectedStudentId]);

  const activeStudent =
    store.students.find(s => s.id === selectedStudentId) || eligibleStudents[0] || store.students[0];
  const activeExam = store.exams.find(e => e.id === selectedExamId) || store.exams[0];

  const loadHallTickets = useCallback(async (examId: string) => {
    if (!apiClient.getToken() || !examId) return;
    try {
      const res = await apiClient.get<{ success?: boolean; tickets?: any[] }>(
        `/api/v1/hall-tickets?examId=${encodeURIComponent(examId)}`
      );
      if (res.status >= 200 && res.status < 300 && Array.isArray(res.data?.tickets)) {
        const nextMap: Record<string, any> = {};
        res.data.tickets.forEach(t => {
          if (t?.studentId) nextMap[String(t.studentId)] = t;
        });
        setTicketsByStudentId(nextMap);
      }
    } catch {
      // Keep existing local preview state if offline
    }
  }, []);

  useEffect(() => {
    if (activeExam?.id) {
      void loadHallTickets(activeExam.id);
    }
  }, [activeExam?.id, loadHallTickets]);

  const issuedTicket = activeStudent?.id ? ticketsByStudentId[String(activeStudent.id)] : undefined;

  useEffect(() => {
    if (issuedTicket) {
      setHallTicketNoInput(issuedTicket.hallTicketNo || '');
      setSeatNumberInput(issuedTicket.seatNumber || '');
      setExamCenterInput(
        issuedTicket.examCenter ||
          (store.profile.name ? `${store.profile.name} Examination Hall` : 'Campus Main Examination Hall')
      );
    } else if (activeStudent) {
      const admClean = String(activeStudent.admissionNo || activeStudent.id || 'ADM').replace(/[^A-Za-z0-9-]/g, '');
      const exSuffix = String(activeExam?.id || 'EX').slice(-4).toUpperCase();
      setHallTicketNoInput(`HT-${admClean}-${exSuffix}`);
      setSeatNumberInput(activeStudent.rollNo ? `Seat ${activeStudent.rollNo}` : '');
      setExamCenterInput(
        store.profile.name ? `${store.profile.name} Examination Hall` : 'Campus Main Examination Hall'
      );
    }
  }, [issuedTicket, activeStudent, activeExam?.id, store.profile.name]);

  const filteredSchedules = useMemo(
    () =>
      (store.examSchedules || []).filter(
        sch =>
          (!activeExam?.id || sch.examId === activeExam.id) &&
          (!sch.classGrade || sch.classGrade === 'All' || !activeStudent?.classGrade || sch.classGrade === activeStudent.classGrade)
      ),
    [store.examSchedules, activeExam?.id, activeStudent?.classGrade]
  );

  const resolvedTicketNo = issuedTicket?.hallTicketNo || hallTicketNoInput;
  const resolvedSeatNo = issuedTicket?.seatNumber || seatNumberInput;
  const resolvedCenter = issuedTicket?.examCenter || examCenterInput;

  // Verified QR string
  const qrString = `TEQVERSE-EXAM|${store.profile.name}|${activeExam?.name || ''}|${resolvedTicketNo}|${activeStudent?.admissionNo || ''}|${activeStudent?.rollNo || ''}|${activeStudent?.firstName || ''} ${activeStudent?.lastName || ''}`;
  const qrSvg = renderQrSvg(qrString, 88);
  const barcodeSvg = renderBarcodeSvg(resolvedTicketNo || activeStudent?.admissionNo || 'HT-PENDING', 140, 36);

  const handleIssueSingleTicket = async () => {
    if (!activeExam?.id || !activeStudent?.id) {
      setBanner({ type: 'error', msg: 'Select a valid examination and student before issuing an admit card.' });
      return;
    }
    setBanner(null);
    setIsIssuing(true);
    try {
      const res = await apiClient.post<{ success?: boolean; tickets?: any[] }>('/api/v1/hall-tickets', {
        examId: activeExam.id,
        studentId: activeStudent.id,
        hallTicketNo: hallTicketNoInput.trim() || undefined,
        seatNumber: seatNumberInput.trim() || undefined,
        examCenter: examCenterInput.trim() || undefined
      });
      if (res.status < 200 || res.status >= 300 || !Array.isArray(res.data?.tickets)) {
        throw new Error(res.error || 'Could not issue examination hall ticket.');
      }
      setTicketsByStudentId(prev => {
        const next = { ...prev };
        res.data!.tickets!.forEach(t => {
          if (t?.studentId) next[String(t.studentId)] = t;
        });
        return next;
      });
      setBanner({
        type: 'success',
        msg: `Hall Ticket ${res.data.tickets[0]?.hallTicketNo || ''} issued and synced for ${activeStudent.firstName} ${activeStudent.lastName}.`
      });
    } catch (err: any) {
      setBanner({ type: 'error', msg: err?.message || 'Unable to issue hall ticket.' });
    } finally {
      setIsIssuing(false);
    }
  };

  const handleIssueBatchTickets = async () => {
    if (!activeExam?.id || eligibleStudents.length === 0) {
      setBanner({ type: 'error', msg: 'No active students found in this class/section.' });
      return;
    }
    setBanner(null);
    setIsIssuing(true);
    try {
      const exSuffix = String(activeExam.id).slice(-4).toUpperCase();
      const res = await apiClient.post<{ success?: boolean; count?: number; tickets?: any[] }>('/api/v1/hall-tickets', {
        examId: activeExam.id,
        examCenter: examCenterInput.trim() || undefined,
        tickets: eligibleStudents.map((stu, idx) => ({
          studentId: stu.id,
          hallTicketNo: `HT-${String(stu.admissionNo || stu.id).replace(/[^A-Za-z0-9-]/g, '')}-${exSuffix}`,
          seatNumber: stu.rollNo ? `Seat ${stu.rollNo}` : `Seat ${idx + 1}`,
          examCenter: examCenterInput.trim() || undefined
        }))
      });
      if (res.status < 200 || res.status >= 300 || !Array.isArray(res.data?.tickets)) {
        throw new Error(res.error || 'Batch hall ticket issuance failed.');
      }
      setTicketsByStudentId(prev => {
        const next = { ...prev };
        res.data!.tickets!.forEach(t => {
          if (t?.studentId) next[String(t.studentId)] = t;
        });
        return next;
      });
      setBanner({
        type: 'success',
        msg: `Issued ${res.data.tickets.length} official hall tickets for ${selectedClass} - Section ${selectedSection}.`
      });
    } catch (err: any) {
      setBanner({ type: 'error', msg: err?.message || 'Unable to batch-issue hall tickets.' });
    } finally {
      setIsIssuing(false);
    }
  };

  const handleRevokeTicket = async (ticketId: string) => {
    if (confirmRevokeId !== ticketId) {
      setConfirmRevokeId(ticketId);
      return;
    }
    setConfirmRevokeId(null);
    try {
      const res = await apiClient.delete(`/api/v1/hall-tickets/${encodeURIComponent(ticketId)}`);
      if (res.status < 200 || res.status >= 300) {
        throw new Error(res.error || 'Failed to revoke hall ticket.');
      }
      if (activeStudent?.id) {
        setTicketsByStudentId(prev => {
          const next = { ...prev };
          delete next[String(activeStudent.id)];
          return next;
        });
      }
      setBanner({ type: 'success', msg: 'Hall ticket revoked.' });
    } catch (err: any) {
      setBanner({ type: 'error', msg: err?.message || 'Unable to revoke hall ticket.' });
    }
  };

  const handleDownloadPdf = async () => {
    if (!hallTicketRef.current) return;
    setIsDownloadingPdf(true);
    const candidateName = `${activeStudent?.firstName || 'Student'}_${activeStudent?.lastName || ''}`.trim().replace(/\s+/g, '_');
    const examCode = (activeExam?.name || 'Exam').replace(/\s+/g, '_');
    const filename = `HallTicket_${activeStudent?.admissionNo || 'ADM'}_${candidateName}_${examCode}.pdf`;

    await exportElementToPdf(hallTicketRef.current, filename, {
      orientation: 'portrait',
      format: 'a4',
      scale: 2.5
    });

    setIsDownloadingPdf(false);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs print:hidden">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            Official Examination Hall Ticket & Admit Card Generator
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Generate tamper-proof admit cards with scannable QR verification codes, barcodes, seat numbers, and instructions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleIssueSingleTicket()}
            disabled={isIssuing || !activeStudent?.id || !activeExam?.id}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-bold text-xs shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{issuedTicket ? 'Update Issued Card' : 'Issue & Save Admit Card'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleIssueBatchTickets()}
            disabled={isIssuing || eligibleStudents.length === 0 || !activeExam?.id}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-white font-bold text-xs transition-all cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Issue Section ({eligibleStudents.length})</span>
          </button>

          {/* Download as PDF Button */}
          <button
            onClick={handleDownloadPdf}
            disabled={isDownloadingPdf}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-60 text-white font-bold text-xs shadow-lg shadow-emerald-600/20 transition-all cursor-pointer"
            title="Download crisp vector PDF using jsPDF"
          >
            {isDownloadingPdf ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white" />
                <span>Generating PDF...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Download as PDF</span>
              </>
            )}
          </button>

          {/* Print Button */}
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold text-xs shadow-lg shadow-sky-500/25 transition-all cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Admit Card</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 print:hidden ${
            banner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-500/10 border-rose-300 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.msg}</span>
        </div>
      )}

      {/* Configuration Bar */}
      <div className="space-y-3 bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-xs print:hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
              Target Examination
            </label>
            <select
              value={selectedExamId}
              onChange={e => setSelectedExamId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
            >
              {store.exams.length === 0 ? (
                <option value="">No exams created yet</option>
              ) : (
                store.exams.map(e => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
              Class &amp; Section
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={selectedClass}
                onChange={e => setSelectedClass(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
              >
                {availableClasses.length === 0 ? (
                  <option value="">All Classes</option>
                ) : (
                  availableClasses.map(c => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))
                )}
              </select>
              <select
                value={selectedSection}
                onChange={e => setSelectedSection(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
              >
                {availableSections.map(sec => (
                  <option key={sec} value={sec}>
                    Sec {sec}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
              Scholar Selection
            </label>
            <select
              value={selectedStudentId}
              onChange={e => setSelectedStudentId(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
            >
              {eligibleStudents.length === 0 ? (
                <option value="">No scholars in this section</option>
              ) : (
                eligibleStudents.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} (Roll: {s.rollNo || '—'})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
              Layout Style Template
            </label>
            <select
              value={templateStyle}
              onChange={e => setTemplateStyle(e.target.value as any)}
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
            >
              <option value="Modern">Modern Executive</option>
              <option value="Standard">Standard Board</option>
              <option value="Premium">Premium Archival</option>
              <option value="Compact">Compact Admit Slip</option>
            </select>
          </div>
        </div>

        {/* Editable Hall Ticket Metadata & Issuance Status */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
              Hall Ticket Number
            </label>
            <input
              type="text"
              value={hallTicketNoInput}
              onChange={e => setHallTicketNoInput(e.target.value)}
              placeholder="e.g. HT-2026-001"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white outline-none"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
              Assigned Seat / Desk No
            </label>
            <input
              type="text"
              value={seatNumberInput}
              onChange={e => setSeatNumberInput(e.target.value)}
              placeholder="e.g. Seat 12"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                Examination Center
              </label>
              {issuedTicket && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                    Issued ({issuedTicket.status})
                  </span>
                  {confirmRevokeId === issuedTicket.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleRevokeTicket(issuedTicket.id)}
                        className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeId(null)}
                        className="text-[10px] font-semibold text-slate-500 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleRevokeTicket(issuedTicket.id)}
                      className="text-rose-500 hover:text-rose-600 cursor-pointer"
                      title="Revoke issued hall ticket"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
            <input
              type="text"
              value={examCenterInput}
              onChange={e => setExamCenterInput(e.target.value)}
              placeholder="Campus Main Examination Hall"
              className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none"
            />
          </div>
        </div>
      </div>

      {/* Hall Ticket Live Preview (Print-Ready & PDF Export Target) */}
      <div className="flex justify-center p-2 sm:p-4">
        <div
          ref={hallTicketRef}
          id="printable-hall-ticket-card"
          className="bg-white text-slate-950 rounded-2xl w-full max-w-2xl border-2 border-slate-900 p-8 shadow-2xl print:border-none print:shadow-none print:m-0 print:p-0 print-area"
        >
          {/* Institutional Top Bar */}
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4 mb-5">
            <div className="flex items-center gap-3.5">
              {store.profile.logoUrl ? (
                <img
                  src={store.profile.logoUrl}
                  alt={store.profile.name}
                  className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-slate-950 text-white flex items-center justify-center font-black text-base shrink-0">
                  {(store.profile.code || store.profile.name || 'SC').slice(0, 3).toUpperCase()}
                </div>
              )}
              <div>
                <h2 className="text-xl font-black font-['Outfit'] tracking-tight text-slate-950 leading-tight">
                  {store.profile.name}
                </h2>
                <div className="text-[11px] text-slate-600 font-semibold">
                  {[store.profile.address, store.profile.city].filter(Boolean).join(', ')}
                  {store.profile.affiliationNo ? ` • ${store.profile.affiliationNo}` : ''}
                </div>
              </div>
            </div>

            <div
              className="w-20 h-20 shrink-0"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          </div>

          {/* Title Banner */}
          <div className="bg-slate-950 text-white text-center py-1.5 px-4 rounded font-bold text-xs uppercase tracking-wider mb-5 flex items-center justify-center gap-2">
            <span>
              Official Examination Hall Ticket &amp; Admit Card • {activeExam?.name || 'Examination'}
            </span>
            {resolvedTicketNo && (
              <span className="font-mono text-sky-300">({resolvedTicketNo})</span>
            )}
          </div>

          {/* Student Biographical Strip */}
          <div className="flex items-center justify-between gap-5 bg-slate-50 border border-slate-300 p-4 rounded-xl mb-5">
            <div className="grid grid-cols-2 gap-y-2.5 gap-x-6 text-xs flex-1">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Candidate Name</span>
                <span className="font-extrabold text-sm text-slate-950">
                  {activeStudent ? `${activeStudent.firstName} ${activeStudent.lastName}` : '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Roll / Desk No</span>
                <span className="font-mono font-bold text-sm text-sky-800">
                  {activeStudent?.rollNo || '—'}{resolvedSeatNo ? ` (${resolvedSeatNo})` : ''}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Admission Number</span>
                <span className="font-mono font-bold text-slate-900">{activeStudent?.admissionNo || '—'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Class &amp; Section</span>
                <span className="font-bold text-slate-900">
                  {activeStudent?.classGrade || '—'} - {activeStudent?.section || 'A'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Parent / Guardian</span>
                <span className="font-semibold text-slate-800">
                  {activeStudent?.fatherName || activeStudent?.parentName || '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Examination Center</span>
                <span className="font-semibold text-slate-800">{resolvedCenter || 'Campus Main Examination Hall'}</span>
              </div>
            </div>

            {/* Candidate Photo Box */}
            <div className="w-24 h-28 border-2 border-slate-400 rounded-lg flex flex-col items-center justify-center bg-slate-200 overflow-hidden shrink-0 text-center">
              {activeStudent?.photoUrl ? (
                <img
                  src={activeStudent.photoUrl}
                  alt={activeStudent.firstName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="p-2 text-[10px] font-bold text-slate-600">
                  Candidate Photo
                </div>
              )}
            </div>
          </div>

          {/* Schedule Table */}
          <div className="mb-5">
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2">
              Scheduled Papers &amp; Invigilator Sign-Off:
            </h4>
            <table className="w-full text-xs text-left border border-slate-300">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                <tr className="border-b border-slate-300">
                  <th className="py-2 px-2.5">Date</th>
                  <th className="py-2 px-2.5">Paper / Subject</th>
                  <th className="py-2 px-2.5">Timings</th>
                  <th className="py-2 px-2.5">Room</th>
                  <th className="py-2 px-2.5 text-center">Invigilator Sign</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-800">
                {filteredSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 px-2.5 text-center text-slate-500">
                      No examination paper schedule published for this exam and class yet.
                    </td>
                  </tr>
                ) : (
                  filteredSchedules.map(sch => (
                    <tr key={sch.id}>
                      <td className="py-2 px-2.5 font-semibold font-mono">{sch.date}</td>
                      <td className="py-2 px-2.5 font-bold">{sch.subject}</td>
                      <td className="py-2 px-2.5">{sch.startTime} - {sch.endTime}</td>
                      <td className="py-2 px-2.5">{sch.roomNumber}</td>
                      <td className="py-2 px-2.5 text-center text-slate-400 font-mono text-[10px]">
                        [ &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ]
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Statutory Examination Instructions */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg mb-6 text-[10.5px] text-slate-600 leading-relaxed">
            <span className="font-bold text-slate-900 block mb-1">Candidate Guidelines:</span>
            <ul className="list-disc list-inside space-y-0.5">
              <li>Candidates must report 15 minutes prior to commencement in full school uniform with this Hall Ticket.</li>
              <li>Calculators, digital smart watches, and cellular devices are strictly prohibited inside the hall.</li>
              <li>Verification barcode must remain clean and unfolded throughout the examination series.</li>
            </ul>
          </div>

          {/* Barcode and Signatures */}
          <div className="flex items-end justify-between pt-2">
            <div>
              <div
                className="w-36 h-10 mb-1"
                dangerouslySetInnerHTML={{ __html: barcodeSvg }}
              />
              <span className="font-mono text-[10px] text-slate-500 font-bold">
                {resolvedTicketNo || activeStudent?.admissionNo || '—'}
              </span>
            </div>

            <div className="text-center">
              <div className="w-28 border-b border-slate-500 mb-1" />
              <span className="text-[10px] font-semibold text-slate-700">Candidate Signature</span>
            </div>

            <div className="text-center">
              <div className="w-32 border-b border-slate-800 mb-1" />
              <span className="text-[11px] font-bold text-slate-950">Controller of Examinations</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
