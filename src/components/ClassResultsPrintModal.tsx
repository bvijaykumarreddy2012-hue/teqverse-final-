import React, { useRef, useState } from 'react';
import {
  X,
  Printer,
  Download,
  Loader2,
  FileSpreadsheet,
  Award,
  CheckCircle2,
  AlertTriangle,
  Building2,
  ShieldCheck,
  Calendar,
  Sparkles
} from 'lucide-react';
import { SchoolStoreData, Student } from '../types';
import { exportElementToPdf } from '../utils/pdfExport';
import { TeqverseLogo } from './TeqverseLogo';

export interface CalculatedStudentResultItem {
  student: Student;
  entries: Record<string, number>;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  gpa: number;
  overallGrade: string;
  rank: number;
  status: 'Complete' | 'Partial' | 'Pending';
  resultState: 'Distinction' | 'First Class' | 'Passed' | 'Needs Improvement' | 'Compartment / Fail' | 'Pending';
  completedCount: number;
  totalSubjects: number;
}

interface ClassResultsPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  examTitle: string;
  academicYear: string;
  classGrade: string;
  section: string;
  subjects: string[];
  paperMaxMarks: Record<string, number>;
  results: CalculatedStudentResultItem[];
  stats: {
    total: number;
    passPercentage: number;
    avgPercentage: number;
    distinctionCount: number;
    completeCount: number;
    partialCount: number;
    pendingCount: number;
    topScorer?: CalculatedStudentResultItem;
  };
}

export const ClassResultsPrintModal: React.FC<ClassResultsPrintModalProps> = ({
  isOpen,
  onClose,
  store,
  examTitle,
  academicYear,
  classGrade,
  section,
  subjects,
  paperMaxMarks,
  results,
  stats
}) => {
  const printableRef = useRef<HTMLDivElement>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [activeLayout, setActiveLayout] = useState<'gazette' | 'consolidated'>('gazette');

  if (!isOpen) return null;

  const school = store.profile;
  const primaryColor = school.primaryColor || '#0284c7';
  const customFont = school.fontFamily || 'Inter, sans-serif';
  const declarationDate = new Date().toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  const handleBrowserPrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    if (!printableRef.current) return;
    setIsExportingPdf(true);
    try {
      const fileName = `${school.name.replace(/\s+/g, '_')}_ClassResults_${classGrade}_${section}_${academicYear}.pdf`;
      await exportElementToPdf(printableRef.current, fileName, {
        orientation: 'landscape',
        format: 'a4',
        scale: 2,
        marginMm: 8
      });
    } catch (err) {
      console.error('Failed to export PDF gazette:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-7xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Top Action Bar (Screen Only) */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/80 print:hidden shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-md shadow-emerald-500/20">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Class Results Multi-Page Gazette & Tabulation Ledger</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                  {classGrade} {section !== 'All' ? `(${section})` : ''}
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Official institutional results ledger with Principal & Class Teacher verification signatures.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleBrowserPrint}
              className="px-4 py-2 rounded-2xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-all"
            >
              <Printer className="w-4 h-4" />
              <span>Print via Browser (Multi-Page)</span>
            </button>

            <button
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20 disabled:opacity-50 cursor-pointer transition-all"
            >
              {isExportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>{isExportingPdf ? 'Exporting PDF...' : 'Download PDF Ledger'}</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Printable Document Container */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 dark:bg-slate-950/60 custom-scrollbar">
          
          {/* Printable Element - Landscape A4 format */}
          <div
            ref={printableRef}
            id="printable-class-results-gazette"
            style={{ fontFamily: customFont }}
            className="w-full bg-white text-slate-900 p-8 sm:p-10 rounded-2xl shadow-lg border border-slate-200 print:border-none print:shadow-none print:p-0 print:m-0 mx-auto"
          >
            {/* Embedded Print CSS to force Landscape Multi-page cleanly */}
            <style dangerouslySetInnerHTML={{ __html: `
              @media print {
                @page {
                  size: landscape;
                  margin: 10mm 10mm 12mm 10mm;
                }
                body {
                  background: #ffffff !important;
                  color: #0f172a !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                .print\\:hidden {
                  display: none !important;
                }
                #printable-class-results-gazette {
                  box-shadow: none !important;
                  border: none !important;
                  padding: 0 !important;
                  margin: 0 !important;
                  width: 100% !important;
                }
                tr {
                  page-break-inside: avoid !important;
                }
                .page-break-before {
                  page-break-before: always !important;
                }
                .signature-block {
                  page-break-inside: avoid !important;
                }
              }
            `}} />

            {/* Institutional Header with Coat of Arms / Logo */}
            <div className="border-b-2 pb-5 mb-5" style={{ borderColor: primaryColor }}>
              <div className="flex items-center justify-between gap-6">
                <div className="flex items-center gap-4">
                  {school.logoUrl ? (
                    <img
                      src={school.logoUrl}
                      alt="Logo"
                      className="w-16 h-16 object-contain shrink-0"
                    />
                  ) : (
                    <div
                      className="w-16 h-16 rounded-2xl flex items-center justify-center text-white font-black text-2xl shrink-0 shadow-sm"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {school.name.charAt(0)}
                    </div>
                  )}
                  <div>
                    <h1 className="text-2xl font-black uppercase tracking-tight text-slate-900 leading-tight">
                      {school.name}
                    </h1>
                    <div className="text-xs text-slate-600 font-medium mt-0.5 flex items-center gap-3 flex-wrap">
                      <span>{school.address}</span>
                      {school.affiliationNo && (
                        <>
                          <span>•</span>
                          <span className="font-semibold text-slate-800">
                            Affiliation / Board Code: {school.affiliationNo}
                          </span>
                        </>
                      )}
                      {school.email && (
                        <>
                          <span>•</span>
                          <span>{school.email}</span>
                        </>
                      )}
                    </div>
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mt-1">
                      Department of Examinations & Academic Evaluation
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 border-l-2 pl-5 border-slate-200">
                  <div
                    className="inline-block px-3 py-1 rounded-lg text-white font-extrabold text-xs uppercase tracking-wider shadow-xs mb-1"
                    style={{ backgroundColor: primaryColor }}
                  >
                    Official Results Gazette
                  </div>
                  <div className="text-xs font-bold text-slate-800">
                    Session: {academicYear}
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium">
                    Declared On: {declarationDate}
                  </div>
                </div>
              </div>
            </div>

            {/* Examination & Class Metadata Strip */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 mb-5 flex items-center justify-between gap-4 flex-wrap text-xs">
              <div className="flex items-center gap-6 flex-wrap">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Examination Series</span>
                  <span className="font-extrabold text-slate-900">{examTitle}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Class & Section</span>
                  <span className="font-extrabold text-slate-900">{classGrade} {section !== 'All' ? `• Section ${section}` : '• All Sections'}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Scholars</span>
                  <span className="font-extrabold text-slate-900 font-mono">{results.length} Candidates</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Evaluated Subjects</span>
                  <span className="font-extrabold text-slate-900">{subjects.length} Papers</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Class Pass Rate</span>
                  <span className="font-extrabold text-emerald-600 font-mono text-sm">{stats.passPercentage}%</span>
                </div>
                <div className="h-7 w-px bg-slate-300" />
                <div className="text-right">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Class Average</span>
                  <span className="font-extrabold text-sky-600 font-mono text-sm">{stats.avgPercentage}%</span>
                </div>
              </div>
            </div>

            {/* Multi-Page Results Tabulation Table */}
            <div className="border border-slate-300 rounded-xl overflow-hidden mb-6">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead className="bg-slate-100 border-b-2 border-slate-300 text-slate-700 font-extrabold uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-2 border-r border-slate-200 text-center w-10">Rnk</th>
                    <th className="py-2.5 px-2.5 border-r border-slate-200">Roll No</th>
                    <th className="py-2.5 px-2.5 border-r border-slate-200">Admission No</th>
                    <th className="py-2.5 px-3 border-r border-slate-200 min-w-[140px]">Scholar Full Name</th>
                    
                    {/* Subject Columns */}
                    {subjects.map(subj => {
                      const max = paperMaxMarks[subj] || 100;
                      return (
                        <th key={subj} className="py-2 px-1.5 border-r border-slate-200 text-center min-w-[70px]">
                          <div className="truncate max-w-[85px] mx-auto text-[9.5px] leading-tight" title={subj}>
                            {subj.split(' ')[0]}
                          </div>
                          <div className="text-[8.5px] text-slate-500 font-mono font-normal">
                            Max:{max}
                          </div>
                        </th>
                      );
                    })}

                    <th className="py-2.5 px-2 border-r border-slate-200 text-center font-mono">Total</th>
                    <th className="py-2.5 px-2 border-r border-slate-200 text-center font-mono">%</th>
                    <th className="py-2.5 px-2 border-r border-slate-200 text-center">GPA</th>
                    <th className="py-2.5 px-2 border-r border-slate-200 text-center">Grade</th>
                    <th className="py-2.5 px-2.5 text-center font-bold">Division / Result</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200 text-slate-800">
                  {results.length === 0 ? (
                    <tr>
                      <td colSpan={9 + subjects.length} className="py-8 text-center text-slate-400">
                        No examination score entries found for this class.
                      </td>
                    </tr>
                  ) : (
                    results.map((res, idx) => {
                      const s = res.student;
                      const isEven = idx % 2 === 0;

                      return (
                        <tr
                          key={s.id}
                          className={`${isEven ? 'bg-white' : 'bg-slate-50/70'} hover:bg-sky-50/40 transition-colors`}
                        >
                          <td className="py-2 px-2 border-r border-slate-200 text-center font-mono font-bold text-slate-900">
                            #{res.rank}
                          </td>
                          <td className="py-2 px-2.5 border-r border-slate-200 font-mono font-bold text-slate-700">
                            {s.rollNo || '—'}
                          </td>
                          <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-[10px] text-slate-600">
                            {s.admissionNo}
                          </td>
                          <td className="py-2 px-3 border-r border-slate-200 font-bold text-slate-900">
                            {s.firstName} {s.lastName}
                          </td>

                          {/* Subject Scores */}
                          {subjects.map(subj => {
                            const max = paperMaxMarks[subj] || 100;
                            const passScore = Math.ceil(max * 0.33);
                            const scored = res.entries[subj];
                            const isPresent = typeof scored === 'number' && !isNaN(scored);
                            const isFailing = isPresent && scored < passScore;

                            return (
                              <td
                                key={subj}
                                className={`py-2 px-1.5 border-r border-slate-200 text-center font-mono text-[11px] ${
                                  !isPresent
                                    ? 'text-slate-300'
                                    : isFailing
                                    ? 'text-rose-600 font-bold bg-rose-50/60'
                                    : 'text-slate-900 font-medium'
                                }`}
                              >
                                {isPresent ? scored : '—'}
                              </td>
                            );
                          })}

                          {/* Aggregates */}
                          <td className="py-2 px-2 border-r border-slate-200 text-center font-mono font-bold text-slate-900">
                            {res.totalObtained}
                            <span className="text-[9px] text-slate-400 font-normal">/{res.totalMax}</span>
                          </td>

                          <td className="py-2 px-2 border-r border-slate-200 text-center font-mono font-black text-sky-700">
                            {res.status !== 'Pending' ? `${res.percentage}%` : '—'}
                          </td>

                          <td className="py-2 px-2 border-r border-slate-200 text-center font-mono font-bold text-slate-700">
                            {res.status !== 'Pending' ? res.gpa : '—'}
                          </td>

                          <td className="py-2 px-2 border-r border-slate-200 text-center font-black text-[11.5px]">
                            {res.status !== 'Pending' ? (
                              <span
                                className={`inline-block px-1.5 py-0.2 rounded font-black text-[10.5px] ${
                                  res.overallGrade.startsWith('A')
                                    ? 'text-emerald-700 bg-emerald-50'
                                    : res.overallGrade.startsWith('B')
                                    ? 'text-sky-700 bg-sky-50'
                                    : res.overallGrade.startsWith('C')
                                    ? 'text-amber-700 bg-amber-50'
                                    : 'text-rose-700 bg-rose-50'
                                }`}
                              >
                                {res.overallGrade}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>

                          <td className="py-2 px-2.5 text-center font-bold text-[10px]">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full ${
                                res.resultState === 'Distinction'
                                  ? 'bg-purple-100 text-purple-800'
                                  : res.resultState === 'First Class' || res.resultState === 'Passed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : res.resultState === 'Needs Improvement'
                                  ? 'bg-amber-100 text-amber-800'
                                  : res.resultState === 'Pending'
                                  ? 'bg-slate-100 text-slate-500'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {res.resultState}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Grading Scale Legend & Attestation Note */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8 text-[10px] text-slate-600 border border-slate-200 rounded-xl p-3 bg-slate-50">
              <div>
                <span className="font-extrabold text-slate-800 uppercase block mb-1">
                  Evaluation Scale & Grade Matrix:
                </span>
                <p className="leading-relaxed">
                  A1 (91-100% • Outstanding) • A2 (81-90% • Excellent) • B1 (71-80% • Very Good) • B2 (61-70% • Good) • C1 (51-60% • Fair) • C2 (41-50% • Average) • D (33-40% • Pass) • E (Below 33% • Needs Improvement / Compartment).
                </p>
              </div>

              <div>
                <span className="font-extrabold text-slate-800 uppercase block mb-1">
                  Statutory Certification:
                </span>
                <p className="leading-relaxed">
                  Certified that the above results have been verified against original examination answer scripts, tabulation sheets, and continuous comprehensive evaluation registers.
                </p>
              </div>
            </div>

            {/* Official Signature Block for Principal, Class Teacher, and Exam Controller */}
            <div className="signature-block pt-6 border-t-2 border-slate-300 grid grid-cols-3 gap-6 text-center text-xs">
              
              {/* Exam Controller Signature */}
              <div className="flex flex-col items-center justify-end">
                <div className="w-48 border-b border-slate-400 mb-1.5 h-12 flex items-end justify-center pb-1">
                  <span className="text-[10px] text-slate-400 italic">Signature & Date</span>
                </div>
                <div className="font-bold text-slate-900">Controller of Examinations</div>
                <div className="text-[10px] text-slate-500">Board Evaluation Cell</div>
              </div>

              {/* Class Teacher Signature */}
              <div className="flex flex-col items-center justify-end">
                <div className="w-48 border-b border-slate-400 mb-1.5 h-12 flex items-end justify-center pb-1">
                  <span className="text-[10px] text-slate-400 italic">Signature & Date</span>
                </div>
                <div className="font-bold text-slate-900">Class Teacher</div>
                <div className="text-[10px] text-slate-500">{classGrade} Department</div>
              </div>

              {/* Principal & Seal Block */}
              <div className="flex flex-col items-center justify-end relative">
                {/* Official Seal Watermark Box */}
                <div className="w-20 h-20 border-2 border-dashed border-slate-300 rounded-full flex items-center justify-center text-[9px] font-bold text-slate-400 uppercase text-center p-1 mb-1">
                  Institutional Seal
                </div>
                <div className="w-48 border-b border-slate-400 mb-1.5" />
                <div className="font-extrabold text-slate-900">
                  {school.principalName || 'Principal & Head of School'}
                </div>
                <div className="text-[10px] text-slate-500">Principal / Head of Institution</div>
              </div>

            </div>

            {/* Micro Institutional Watermark Footer */}
            <div className="mt-8 pt-3 border-t border-slate-200 flex items-center justify-between text-[9px] text-slate-400 font-mono">
              <div>
                Generated via Teqverse Institutional ERP • Document Security Code: ERP-RES-{Date.now().toString(36).toUpperCase()}
              </div>
              <div>
                Page 1 of Multi-Page Ledger • Official Copy
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
};
