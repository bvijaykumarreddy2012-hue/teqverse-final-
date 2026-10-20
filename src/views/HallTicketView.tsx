import React, { useState, useRef } from 'react';
import {
  FileCheck2,
  Printer,
  Sparkles,
  QrCode,
  CheckCircle2,
  Calendar,
  Clock,
  MapPin,
  Building,
  UserCheck,
  Download,
  Loader2,
  FileText
} from 'lucide-react';
import { ExamScheduleItem, SchoolStoreData, Student } from '../types';
import { renderBarcodeSvg, renderQrSvg } from '../utils/qrBarcode';
import { exportElementToPdf } from '../utils/pdfExport';

interface HallTicketViewProps {
  store: SchoolStoreData;
}

export const HallTicketView: React.FC<HallTicketViewProps> = ({ store }) => {
  const [selectedExamId, setSelectedExamId] = useState(store.exams[0]?.id || '');
  const [selectedClass, setSelectedClass] = useState('Grade 10');
  const [selectedSection, setSelectedSection] = useState('A');
  const [templateStyle, setTemplateStyle] = useState<'Standard' | 'Modern' | 'Premium' | 'Compact'>('Modern');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const hallTicketRef = useRef<HTMLDivElement>(null);

  const eligibleStudents = store.students.filter(
    s => s.classGrade === selectedClass && s.section === selectedSection && s.status === 'Active'
  );

  const [selectedStudentId, setSelectedStudentId] = useState(eligibleStudents[0]?.id || store.students[0]?.id);
  const activeStudent = store.students.find(s => s.id === selectedStudentId) || eligibleStudents[0] || store.students[0];
  const activeExam = store.exams.find(e => e.id === selectedExamId) || store.exams[0];

  // Verified QR string
  const qrString = `TEQVERSE-EXAM|${store.profile.name}|${activeExam?.name}|${activeStudent?.admissionNo}|${activeStudent?.rollNo}|${activeStudent?.firstName} ${activeStudent?.lastName}`;
  const qrSvg = renderQrSvg(qrString, 88);
  const barcodeSvg = renderBarcodeSvg(activeStudent?.admissionNo || 'TV-2026-0001', 140, 36);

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

        <div className="flex items-center gap-2">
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

      {/* Configuration Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-xs print:hidden">
        <div>
          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
            Target Examination
          </label>
          <select
            value={selectedExamId}
            onChange={e => setSelectedExamId(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
          >
            {store.exams.map(e => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
            Class & Section
          </label>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={selectedClass}
              onChange={e => setSelectedClass(e.target.value)}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
            >
              {store.classes.map(c => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={selectedSection}
              onChange={e => setSelectedSection(e.target.value)}
              className="bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-white outline-none cursor-pointer"
            >
              <option value="A">Sec A</option>
              <option value="B">Sec B</option>
              <option value="C">Sec C</option>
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
                  {s.firstName} {s.lastName} (Roll: {s.rollNo})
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
              <div className="w-12 h-12 rounded-xl bg-slate-950 text-white flex items-center justify-center font-black text-xl">
                TV
              </div>
              <div>
                <h2 className="text-xl font-black font-['Outfit'] tracking-tight text-slate-950 leading-tight">
                  {store.profile.name}
                </h2>
                <div className="text-[11px] text-slate-600 font-semibold">
                  {store.profile.address}, {store.profile.city} • {store.profile.affiliationNo}
                </div>
              </div>
            </div>

            <div
              className="w-20 h-20 shrink-0"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          </div>

          {/* Title Banner */}
          <div className="bg-slate-950 text-white text-center py-1.5 px-4 rounded font-bold text-xs uppercase tracking-wider mb-5">
            Official Examination Hall Ticket & Admit Card • {activeExam?.name}
          </div>

          {/* Student Biographical Strip */}
          <div className="flex items-center justify-between gap-5 bg-slate-50 border border-slate-300 p-4 rounded-xl mb-5">
            <div className="grid grid-cols-2 gap-y-2.5 gap-x-6 text-xs flex-1">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Candidate Name</span>
                <span className="font-extrabold text-sm text-slate-950">
                  {activeStudent?.firstName} {activeStudent?.lastName}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Roll / Desk No</span>
                <span className="font-mono font-bold text-sm text-sky-800">
                  {activeStudent?.rollNo} (Seat #402)
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Admission Number</span>
                <span className="font-mono font-bold text-slate-900">{activeStudent?.admissionNo}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Class & Section</span>
                <span className="font-bold text-slate-900">
                  {activeStudent?.classGrade} - {activeStudent?.section}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Parent / Guardian</span>
                <span className="font-semibold text-slate-800">{activeStudent?.fatherName}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Examination Center</span>
                <span className="font-semibold text-slate-800">TEQVERSE Examination Hall 4</span>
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
              Scheduled Papers & Invigilator Sign-Off:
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
                {store.examSchedules.map(sch => (
                  <tr key={sch.id}>
                    <td className="py-2 px-2.5 font-semibold font-mono">{sch.date}</td>
                    <td className="py-2 px-2.5 font-bold">{sch.subject}</td>
                    <td className="py-2 px-2.5">{sch.startTime} - {sch.endTime}</td>
                    <td className="py-2 px-2.5">{sch.roomNumber}</td>
                    <td className="py-2 px-2.5 text-center text-slate-400 font-mono text-[10px]">
                      [ &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ]
                    </td>
                  </tr>
                ))}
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
                {activeStudent?.admissionNo}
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
