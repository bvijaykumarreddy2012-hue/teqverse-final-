import React, { useRef, useState } from 'react';
import { X, Printer, Download, Loader2, BookOpen } from 'lucide-react';
import { BoardQuestionPaper, SchoolProfile } from '../types';
import { exportElementToPdf } from '../utils/pdfExport';
import { TeqverseLogo } from './TeqverseLogo';
import { getFontFamilyCss } from '../utils/fontLoader';

interface BoardPaperPreviewModalProps {
  paper: BoardQuestionPaper;
  profile: SchoolProfile;
  onClose: () => void;
}

export const BoardPaperPreviewModal: React.FC<BoardPaperPreviewModalProps> = ({
  paper,
  profile,
  onClose
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const paperRef = useRef<HTMLDivElement>(null);
  const activeFontFamilyCss = getFontFamilyCss(profile.fontFamily);

  const handleDownloadPdf = async () => {
    if (!paperRef.current) return;
    setIsExporting(true);
    try {
      const fileName = `Board_Question_Paper_${paper.classGrade.replace(/\s+/g, '_')}_${paper.subject.replace(/\s+/g, '_')}`;
      await exportElementToPdf(paperRef.current, fileName, {
        format: 'a4',
        orientation: 'portrait',
        scale: 2.2
      });
    } catch (e) {
      console.error('Failed to export question paper PDF', e);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto print:static print:p-0 print:bg-white">
      <div className="bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 rounded-3xl w-full max-w-4xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden print:border-none print:shadow-none print:max-w-none print:max-h-none print:rounded-none">
        {/* Modal Controls Bar */}
        <div className="p-4 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-sky-500" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Board Question Paper Preview: {paper.subject}
              </h3>
              <p className="text-[11px] text-slate-400">
                Official Examination Format • {paper.classGrade} • {paper.durationMinutes} Minutes • {paper.maxMarks} Marks
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadPdf}
              disabled={isExporting}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer transition-all flex items-center gap-1.5 shadow-sm"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Question Paper PDF</span>
                </>
              )}
            </button>

            <button
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer transition-all flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Question Paper</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Examination Document Container */}
        <div className="flex-1 overflow-y-auto p-4 md:p-8 bg-slate-200 dark:bg-slate-950/60 print:p-0 print:bg-white">
          <div
            ref={paperRef}
            className="bg-white text-slate-900 max-w-3xl mx-auto p-8 md:p-10 shadow-xl border border-slate-300 print:shadow-none print:border-none print:p-0 print:m-0"
            style={{ fontFamily: activeFontFamilyCss }}
          >
            {/* School Header */}
            <div className="text-center border-b-2 border-slate-900 pb-3 mb-4">
              <div className="flex items-center justify-between mb-2">
                <div className="w-14 h-14 flex items-center justify-center">
                  {profile.logoUrl ? (
                    <img src={profile.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                  ) : (
                    <TeqverseLogo variant="normal" size="sm" showTagline={false} />
                  )}
                </div>

                <div className="flex-1 px-4 text-center">
                  <h1 className="text-xl font-black uppercase tracking-wider text-slate-950 font-serif">
                    {profile.name}
                  </h1>
                  <p className="text-xs text-slate-600 font-medium">
                    {profile.address}, {profile.city} • Affiliation No: {profile.affiliationNo}
                  </p>
                  <div className="text-xs font-bold uppercase tracking-widest text-slate-800 mt-1 font-serif">
                    {paper.title} • Academic Session {paper.academicYear}
                  </div>
                </div>

                {/* Candidate Roll Number Box */}
                <div className="border border-slate-900 p-2 text-left w-36 text-[10px]">
                  <span className="font-bold block uppercase text-[9px]">Candidate Roll No:</span>
                  <div className="grid grid-cols-7 gap-1 mt-1">
                    {[...Array(7)].map((_, i) => (
                      <div key={i} className="h-5 border border-slate-400" />
                    ))}
                  </div>
                </div>
              </div>

              {/* Subject & Timing Meta Strip */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-300 text-xs font-bold uppercase tracking-wide">
                <div>Class: {paper.classGrade}</div>
                <div>Subject: {paper.subject} ({paper.subjectCode})</div>
                <div>Time Allowed: {Math.floor(paper.durationMinutes / 60)} Hours</div>
                <div>Max Marks: {paper.maxMarks}</div>
              </div>
            </div>

            {/* General Instructions */}
            <div className="border border-slate-300 bg-slate-50/50 p-3.5 rounded mb-6 text-xs text-slate-800">
              <h4 className="font-bold uppercase tracking-wider text-[11px] mb-1.5 border-b border-slate-300 pb-1">
                General Instructions:
              </h4>
              <ol className="list-decimal pl-5 space-y-0.5 text-[11px] leading-relaxed">
                {paper.generalInstructions.map((inst, idx) => (
                  <li key={idx}>{inst}</li>
                ))}
              </ol>
            </div>

            {/* Sections & Questions */}
            <div className="space-y-6 text-xs text-slate-900">
              {paper.sections.map((sec, sIdx) => (
                <div key={sec.id} className="space-y-3">
                  <div className="text-center border-y border-slate-400 py-1 font-bold uppercase tracking-widest text-xs bg-slate-100">
                    {sec.title}
                  </div>
                  {sec.instructions && (
                    <p className="text-[11px] italic text-slate-600 text-center">{sec.instructions}</p>
                  )}

                  <div className="space-y-3 pt-1">
                    {sec.questions.map((q, qIdx) => (
                      <div key={q.id} className="flex items-start justify-between gap-4 text-xs">
                        <div className="flex items-start gap-2 flex-1">
                          <span className="font-bold min-w-[24px]">Q.{q.questionNumber || qIdx + 1}</span>
                          <div className="flex-1 space-y-1.5">
                            <p className="leading-relaxed font-medium whitespace-pre-line">{q.questionText}</p>
                            {q.options && q.options.length > 0 && (
                              <div className="grid grid-cols-2 gap-2 pl-2 text-[11px] font-normal pt-1">
                                {q.options.map((opt, oIdx) => (
                                  <div key={oIdx}>{opt}</div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="font-mono font-bold text-slate-700 min-w-[28px] text-right">
                          [{q.marks}]
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* End of Paper Mark */}
            <div className="text-center pt-8 mt-8 border-t border-slate-300 text-[10px] uppercase font-bold tracking-widest text-slate-500">
              *** END OF EXAMINATION QUESTION PAPER ***
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
