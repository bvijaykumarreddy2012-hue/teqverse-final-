import React, { useState, useMemo } from 'react';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  GraduationCap,
  Users,
  Search,
  Filter,
  Check,
  X,
  RotateCcw,
  ShieldCheck,
  HelpCircle,
  TrendingUp,
  Download,
  Printer,
  ChevronRight,
  Info,
  Calendar,
  Layers,
  ArrowUpRight,
  ChevronDown
} from 'lucide-react';
import {
  ClassGrade,
  PromotionHistoryRecord,
  SchoolProfile,
  SchoolStoreData,
  Student,
  StudentStatus
} from '../types';
import { apiClient } from '../services/apiClient';

export interface ExamResultSummary {
  studentId: string;
  percentage: number;
  grade: string;
  status: string;
  rank?: number;
}

interface BulkStudentPromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onRefreshStudents?: () => Promise<any> | void;
  initialSourceClass?: string;
  initialSourceSection?: string;
  examResults?: ExamResultSummary[];
}

interface StudentPromotionDraft {
  studentId: string;
  selected: boolean;
  student: Student;
  currentClass: string;
  currentSection: string;
  currentStatus: StudentStatus;
  targetClass: string;
  targetSection: string;
  targetAcademicYear: string;
  targetStatus: StudentStatus;
  action: 'Promoted' | 'Retained' | 'Graduated' | 'TC Issued';
  newRollNo?: string;
  remarks?: string;
  examScore?: {
    percentage: number;
    grade: string;
    status: string;
    rank?: number;
  };
}

// Standard educational progression ladder helper
export const CLASS_PROGRESSION_ORDER: string[] = [
  'Playgroup',
  'Nursery',
  'LKG',
  'UKG',
  'Grade 1',
  'Grade 2',
  'Grade 3',
  'Grade 4',
  'Grade 5',
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12'
];

export function getNextGrade(currentGrade: string): { nextGrade: string; isGraduated: boolean } {
  const normalized = currentGrade.trim();
  const idx = CLASS_PROGRESSION_ORDER.findIndex(
    g => g.toLowerCase() === normalized.toLowerCase()
  );

  if (idx === -1) {
    // Try regex match for "Grade X" or "Class X"
    const match = normalized.match(/(?:Grade|Class|Standard)\s*(\d+)/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num >= 10 && num < 12) {
        return { nextGrade: `Grade ${num + 1}`, isGraduated: false };
      } else if (num >= 12) {
        return { nextGrade: 'Graduated / Alumni', isGraduated: true };
      } else {
        return { nextGrade: `Grade ${num + 1}`, isGraduated: false };
      }
    }
    return { nextGrade: currentGrade, isGraduated: false };
  }

  if (idx === CLASS_PROGRESSION_ORDER.length - 1) {
    return { nextGrade: 'Graduated / Alumni', isGraduated: true };
  }

  return { nextGrade: CLASS_PROGRESSION_ORDER[idx + 1], isGraduated: false };
}

export function getNextAcademicYear(currentYear: string): string {
  const match = currentYear.match(/(\d{4})-(\d{4})/);
  if (match) {
    const y1 = parseInt(match[1], 10);
    const y2 = parseInt(match[2], 10);
    return `${y1 + 1}-${y2 + 1}`;
  }
  return `${new Date().getFullYear() + 1}-${new Date().getFullYear() + 2}`;
}

export const BulkStudentPromotionModal: React.FC<BulkStudentPromotionModalProps> = ({
  isOpen,
  onClose,
  store,
  onUpdateStore,
  onRefreshStudents,
  initialSourceClass,
  initialSourceSection,
  examResults
}) => {
  // Wizard Steps: 1: Source & Target Configuration, 2: Student Review & Customizations, 3: Final Confirmation & Summary
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3>(1);

  // Filters & Global Configurations
  const [selectedSourceClass, setSelectedSourceClass] = useState<string>(() => initialSourceClass || 'Grade 9');
  const [selectedSourceSection, setSelectedSourceSection] = useState<string>(() => initialSourceSection || 'All');
  const [targetAcademicYear, setTargetAcademicYear] = useState<string>(() =>
    getNextAcademicYear(store.profile.academicYear || '2026-2027')
  );
  const [globalDefaultAction, setGlobalDefaultAction] = useState<'Promote' | 'Retain' | 'Graduate'>('Promote');
  const [globalTargetSection, setGlobalTargetSection] = useState<string>('Keep Same Section');
  const [autoUpdateRollNumbers, setAutoUpdateRollNumbers] = useState<boolean>(true);

  // Search & Filter in Step 2 table
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('All');

  // Working drafts for selected students
  const [drafts, setDrafts] = useState<Record<string, StudentPromotionDraft>>({});
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [promotionError, setPromotionError] = useState<string | null>(null);
  const [executionResult, setExecutionResult] = useState<{
    promotedCount: number;
    graduatedCount: number;
    retainedCount: number;
    totalUpdated: number;
  } | null>(null);

  // Available classes in store
  const availableClasses = useMemo(() => {
    if (store.classes && store.classes.length > 0) {
      return store.classes.map(c => c.name);
    }
    return Array.from(new Set(store.students.filter(s => !s.isDeleted).map(s => s.classGrade))).filter(Boolean);
  }, [store.classes, store.students]);

  // When opening or changing source class, initialize the drafts
  const initializeDraftsForSource = (sourceClass: string, sourceSection: string) => {
    setPromotionError(null);
    const candidates = store.students.filter(s => {
      if (s.isDeleted) return false;
      const matchClass = sourceClass === 'All' || s.classGrade === sourceClass;
      const matchSection = sourceSection === 'All' || s.section === sourceSection;
      return matchClass && matchSection;
    });

    const nextAcademicYr = targetAcademicYear || getNextAcademicYear(store.profile.academicYear);
    const newDrafts: Record<string, StudentPromotionDraft> = {};

    // Build lookup for exam results if provided
    const examMap = new Map<string, ExamResultSummary>();
    if (examResults && examResults.length > 0) {
      examResults.forEach(r => examMap.set(r.studentId, r));
    }

    candidates.forEach(student => {
      const progression = getNextGrade(student.classGrade);
      const isGrad = progression.isGraduated || student.classGrade === 'Grade 12' || student.classGrade === 'Grade 10';
      
      const examRes = examMap.get(student.id);

      let initialAction: 'Promoted' | 'Retained' | 'Graduated' | 'TC Issued' = 'Promoted';
      let targetGrade = progression.nextGrade;
      let targetStatus: StudentStatus = 'Active';

      // If exam results are provided, determine recommendation based on pass criteria (<33% or Compartment / Fail)
      if (examRes) {
        const isFailing = examRes.status.includes('Fail') || examRes.status.includes('Compartment') || examRes.percentage < 33;
        if (isFailing) {
          initialAction = 'Retained';
          targetGrade = student.classGrade;
          targetStatus = 'Active';
        } else if (globalDefaultAction === 'Graduate' || (isGrad && progression.isGraduated)) {
          initialAction = 'Graduated';
          targetGrade = 'Alumni / Graduated';
          targetStatus = 'Alumni';
        } else {
          initialAction = 'Promoted';
          targetGrade = progression.nextGrade;
          targetStatus = 'Active';
        }
      } else if (globalDefaultAction === 'Graduate' || (isGrad && progression.isGraduated)) {
        initialAction = 'Graduated';
        targetGrade = 'Alumni / Graduated';
        targetStatus = 'Alumni';
      } else if (globalDefaultAction === 'Retain') {
        initialAction = 'Retained';
        targetGrade = student.classGrade;
        targetStatus = 'Active';
      }

      const targetSec =
        globalTargetSection === 'Keep Same Section' ? student.section : globalTargetSection;

      newDrafts[student.id] = {
        studentId: student.id,
        selected: student.status === 'Active' || student.status === 'Promoted',
        student,
        currentClass: student.classGrade,
        currentSection: student.section,
        currentStatus: student.status,
        targetClass: targetGrade,
        targetSection: targetSec,
        targetAcademicYear: nextAcademicYr,
        targetStatus,
        action: initialAction,
        newRollNo: student.rollNo,
        remarks: examRes ? `Promoted based on ${examRes.percentage}% (${examRes.grade}) exam results` : 'Annual academic progression batch',
        examScore: examRes ? {
          percentage: examRes.percentage,
          grade: examRes.grade,
          status: examRes.status,
          rank: examRes.rank
        } : undefined
      };
    });

    setDrafts(newDrafts);
  };

  // Sync drafts when Step 1 configuration or initial source changes
  React.useEffect(() => {
    if (isOpen) {
      if (initialSourceClass && initialSourceClass !== 'All') {
        setSelectedSourceClass(initialSourceClass);
      }
      if (initialSourceSection) {
        setSelectedSourceSection(initialSourceSection);
      }
      initializeDraftsForSource(initialSourceClass || selectedSourceClass, initialSourceSection || selectedSourceSection);
    }
  }, [isOpen, initialSourceClass, initialSourceSection]);

  const handleAutoAssignByExamResults = () => {
    setDrafts(prev => {
      const next = { ...prev };
      Object.keys(next).forEach(id => {
        const d = next[id];
        if (d.examScore) {
          const isFailing = d.examScore.status.includes('Fail') || d.examScore.status.includes('Compartment') || d.examScore.percentage < 33;
          if (isFailing) {
            next[id] = {
              ...d,
              action: 'Retained',
              targetClass: d.currentClass,
              targetStatus: 'Active',
              remarks: `Retained: Scored ${d.examScore.percentage}% (${d.examScore.grade}) in exams`
            };
          } else {
            const progression = getNextGrade(d.currentClass);
            next[id] = {
              ...d,
              action: 'Promoted',
              targetClass: progression.nextGrade,
              targetStatus: 'Active',
              remarks: `Promoted: Scored ${d.examScore.percentage}% (${d.examScore.grade}) in exams`
            };
          }
        }
      });
      return next;
    });
  };

  const candidateList = useMemo(() => {
    return Object.values(drafts);
  }, [drafts]);

  const filteredDrafts = useMemo(() => {
    const q = (searchFilter || '').toLowerCase().trim();
    return candidateList.filter(d => {
      const matchesSearch =
        !q ||
        (d.student?.firstName || '').toLowerCase().includes(q) ||
        (d.student?.lastName || '').toLowerCase().includes(q) ||
        (d.student?.admissionNo || '').toLowerCase().includes(q) ||
        (d.student?.rollNo !== undefined && d.student?.rollNo !== null
          ? String(d.student.rollNo).toLowerCase().includes(q)
          : false);

      const matchesStatus =
        statusFilter === 'All'
          ? true
          : statusFilter === 'Selected'
          ? d.selected
          : statusFilter === 'Unselected'
          ? !d.selected
          : d.action === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [candidateList, searchFilter, statusFilter]);

  const stats = useMemo(() => {
    const selected = candidateList.filter(d => d.selected);
    const willPromote = selected.filter(d => d.action === 'Promoted').length;
    const willGraduate = selected.filter(d => d.action === 'Graduated').length;
    const willRetain = selected.filter(d => d.action === 'Retained').length;
    return {
      totalCandidates: candidateList.length,
      selectedCount: selected.length,
      willPromote,
      willGraduate,
      willRetain
    };
  }, [candidateList]);

  const handleToggleSelectAll = (select: boolean) => {
    setDrafts(prev => {
      const next = { ...prev };
      Object.keys(next).forEach(id => {
        next[id] = { ...next[id], selected: select };
      });
      return next;
    });
  };

  const handleUpdateStudentDraft = (
    studentId: string,
    updates: Partial<StudentPromotionDraft>
  ) => {
    setDrafts(prev => ({
      ...prev,
      [studentId]: {
        ...prev[studentId],
        ...updates
      }
    }));
  };

  const handleBatchSetAction = (action: 'Promoted' | 'Retained' | 'Graduated') => {
    setDrafts(prev => {
      const next = { ...prev };
      Object.keys(next).forEach(id => {
        if (next[id].selected) {
          const s = next[id].student;
          if (action === 'Promoted') {
            const prog = getNextGrade(s.classGrade);
            next[id] = {
              ...next[id],
              action: 'Promoted',
              targetClass: prog.nextGrade,
              targetStatus: 'Active'
            };
          } else if (action === 'Retained') {
            next[id] = {
              ...next[id],
              action: 'Retained',
              targetClass: s.classGrade,
              targetStatus: 'Active'
            };
          } else if (action === 'Graduated') {
            next[id] = {
              ...next[id],
              action: 'Graduated',
              targetClass: 'Alumni / Graduated',
              targetStatus: 'Alumni'
            };
          }
        }
      });
      return next;
    });
  };

  const handleExecutePromotion = async () => {
    const selectedDrafts = Object.values(drafts).filter(d => d.selected);
    if (selectedDrafts.length === 0) {
      setPromotionError('Please select at least one student to promote.');
      return;
    }

    setIsProcessing(true);
    setPromotionError(null);

    const nowIso = new Date().toISOString().split('T')[0];
    const userAdminName = store.profile?.principalName?.split(',')?.[0] || 'Administrator';

    try {
      const results = await Promise.all(
        selectedDrafts.map(async d => {
          const s = d.student;
          let updatedRoll = d.newRollNo || s.rollNo;
          if (autoUpdateRollNumbers && d.action === 'Promoted' && s.rollNo) {
            const match = s.rollNo.match(/^(\d+)([A-Z])-(\d+)$/);
            if (match) {
              const nextClassNum = parseInt(match[1], 10) + 1;
              updatedRoll = `${nextClassNum}${d.targetSection || match[2]}-${match[3]}`;
            }
          }
          const nextClassGrade = d.targetClass === 'Alumni / Graduated' ? s.classGrade : d.targetClass;
          const res = await apiClient.updateStudent(d.studentId, {
            classGrade: nextClassGrade,
            section: d.targetSection,
            academicYear: d.targetAcademicYear,
            status: d.targetStatus,
            rollNo: updatedRoll
          });
          return {
            draft: d,
            ok: res.status === 200 && Boolean(res.data?.student),
            error: res.error,
            updatedStudent: res.data?.student
          };
        })
      );

      const succeeded = results.filter(r => r.ok);
      const failed = results.filter(r => !r.ok);

      if (succeeded.length === 0) {
        setPromotionError(failed[0]?.error || 'Failed to save promotion changes to the school server.');
        setIsProcessing(false);
        return;
      }

      const newHistoryRecords: PromotionHistoryRecord[] = succeeded.map(({ draft: d }) => ({
        id: `prom-${Date.now()}-${d.student.id}`,
        studentId: d.student.id,
        studentName: `${d.student.firstName} ${d.student.lastName}`,
        admissionNo: d.student.admissionNo,
        fromClass: d.currentClass,
        fromSection: d.currentSection,
        toClass: d.targetClass,
        toSection: d.targetSection,
        fromAcademicYear: d.student.academicYear || store.profile.academicYear,
        toAcademicYear: d.targetAcademicYear,
        action: d.action,
        promotedDate: nowIso,
        promotedBy: userAdminName,
        remarks: d.remarks || 'Annual promotion tool batch process'
      }));

      const updatedMap = new Map(succeeded.map(r => [r.draft.studentId, r.updatedStudent]));
      onUpdateStore(prev => ({
        ...prev,
        students: prev.students.map(s => updatedMap.get(s.id) || s),
        promotionHistory: [...(prev.promotionHistory || []), ...newHistoryRecords]
      }));

      if (onRefreshStudents) {
        await onRefreshStudents();
      }

      if (failed.length > 0) {
        setPromotionError(
          `Updated ${succeeded.length} students on the server, but ${failed.length} failed (${failed[0]?.error || 'server error'}).`
        );
      }

      setExecutionResult({
        promotedCount: succeeded.filter(r => r.draft.action === 'Promoted').length,
        graduatedCount: succeeded.filter(r => r.draft.action === 'Graduated').length,
        retainedCount: succeeded.filter(r => r.draft.action === 'Retained').length,
        totalUpdated: succeeded.length
      });
      setCurrentStep(3);
    } catch (err: any) {
      setPromotionError(err?.message || 'Failed to execute bulk promotion.');
    } finally {
      setIsProcessing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-gradient-to-r from-sky-50 via-indigo-50/30 to-purple-50/20 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-sky-500/20">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Bulk Student Promotion & Academic Progression
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                  New Session
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Automatically transition students to the next grade level, re-index roll numbers, and record session histories.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper Progress Bar */}
        <div className="px-6 py-3 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 sm:gap-6 flex-wrap">
            <div
              className={`flex items-center gap-2 cursor-pointer ${
                currentStep >= 1 ? 'text-sky-600 dark:text-sky-400 font-bold' : 'text-slate-400'
              }`}
              onClick={() => setCurrentStep(1)}
            >
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  currentStep >= 1
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                }`}
              >
                1
              </div>
              <span>1. Source & Target Setup</span>
            </div>

            <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-700" />

            <div
              className={`flex items-center gap-2 cursor-pointer ${
                currentStep >= 2 ? 'text-sky-600 dark:text-sky-400 font-bold' : 'text-slate-400'
              }`}
              onClick={() => {
                if (stats.totalCandidates > 0) setCurrentStep(2);
              }}
            >
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  currentStep >= 2
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                }`}
              >
                2
              </div>
              <span>2. Review Scholar Roster ({stats.selectedCount})</span>
            </div>

            <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-700" />

            <div
              className={`flex items-center gap-2 ${
                currentStep === 3 ? 'text-sky-600 dark:text-sky-400 font-bold' : 'text-slate-400'
              }`}
            >
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                  currentStep === 3
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                }`}
              >
                3
              </div>
              <span>3. Execution & Confirmation</span>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-slate-500 dark:text-slate-400 text-xs">
            <Calendar className="w-3.5 h-3.5" />
            <span>Target Session: <strong>{targetAcademicYear}</strong></span>
          </div>
        </div>

        {/* Modal Body: Step dependent */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {/* STEP 1: Configuration */}
          {currentStep === 1 && (
            <div className="space-y-6">
              <div className="bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/80 p-4 rounded-2xl flex items-start gap-3">
                <Info className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <div className="text-xs text-sky-900 dark:text-sky-200 leading-relaxed">
                  <strong>Academic Promotion Engine</strong>: Select the source class/grade to promote. The system will automatically map each student to the subsequent standard (e.g., <em>Grade 9 → Grade 10</em>, <em>Grade 10 → Grade 11 or Alumni</em>). You can fine-tune retention or graduation overrides in the next step.
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Source Selection Card */}
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Layers className="w-4 h-4 text-sky-500" />
                    Source Class & Section (Current)
                  </h3>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Source Class / Grade
                    </label>
                    <select
                      value={selectedSourceClass}
                      onChange={e => {
                        setSelectedSourceClass(e.target.value);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-sky-500 outline-hidden"
                    >
                      <option value="All">All Classes (Whole School Promotion)</option>
                      {availableClasses.map(cls => (
                        <option key={cls} value={cls}>
                          {cls} ({store.students.filter(s => s.classGrade === cls).length} students)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Source Section
                    </label>
                    <select
                      value={selectedSourceSection}
                      onChange={e => setSelectedSourceSection(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-sky-500 outline-hidden"
                    >
                      <option value="All">All Sections (A, B, C...)</option>
                      <option value="A">Section A</option>
                      <option value="B">Section B</option>
                      <option value="C">Section C</option>
                      <option value="D">Section D</option>
                    </select>
                  </div>

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                      <span>Total Eligible Scholars:</span>
                      <span className="font-bold text-sky-600 dark:text-sky-400 text-sm">
                        {stats.totalCandidates} scholars
                      </span>
                    </div>
                  </div>
                </div>

                {/* Target Session & Progression Setup */}
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-500" />
                    Target Academic Session & Settings
                  </h3>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      New Academic Session Year
                    </label>
                    <input
                      type="text"
                      value={targetAcademicYear}
                      onChange={e => setTargetAcademicYear(e.target.value)}
                      placeholder="e.g. 2027-2028"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-sky-500 outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Default Batch Action
                    </label>
                    <select
                      value={globalDefaultAction}
                      onChange={e =>
                        setGlobalDefaultAction(e.target.value as 'Promote' | 'Retain' | 'Graduate')
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-sky-500 outline-hidden"
                    >
                      <option value="Promote">Promote to Next Standard (Standard Progression)</option>
                      <option value="Graduate">Mark as Graduated / Pass Out Alumni</option>
                      <option value="Retain">Retain in Same Class (Repeat Academic Year)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Target Section Allotment
                    </label>
                    <select
                      value={globalTargetSection}
                      onChange={e => setGlobalTargetSection(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-sky-500 outline-hidden"
                    >
                      <option value="Keep Same Section">Keep Same Section (A stays in A, B stays in B)</option>
                      <option value="A">Force All to Section A</option>
                      <option value="B">Force All to Section B</option>
                      <option value="C">Force All to Section C</option>
                    </select>
                  </div>

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoUpdateRollNumbers}
                        onChange={e => setAutoUpdateRollNumbers(e.target.checked)}
                        className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 border-slate-300 dark:border-slate-700"
                      />
                      <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                        Automatically increment roll number grade prefix (e.g. 9A-05 → 10A-05)
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Sample Progression Preview banner */}
              <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <Sparkles className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  <div>
                    <div className="text-xs font-bold text-indigo-950 dark:text-indigo-200">
                      Standard Progression Detected
                    </div>
                    <div className="text-[11px] text-indigo-700 dark:text-indigo-300 mt-0.5">
                      {selectedSourceClass === 'All'
                        ? 'All classes will progress sequentially up the academic ladder.'
                        : `${selectedSourceClass} scholars will be promoted to ${
                            getNextGrade(selectedSourceClass).nextGrade
                          } for session ${targetAcademicYear}.`}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => {
                    initializeDraftsForSource(selectedSourceClass, selectedSourceSection);
                    setCurrentStep(2);
                  }}
                  disabled={stats.totalCandidates === 0}
                  className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-sky-600/20 flex items-center gap-2 cursor-pointer transition-all"
                >
                  <span>Review {stats.totalCandidates} Scholars</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Review & Customization Table */}
          {currentStep === 2 && (
            <div className="space-y-4">
              {/* Batch Action Toolbar & KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold uppercase">Total Scholars</div>
                  <div className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {stats.totalCandidates}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800">
                  <div className="text-[10px] text-sky-700 dark:text-sky-400 font-semibold uppercase">Selected for Action</div>
                  <div className="text-lg font-extrabold text-sky-600 dark:text-sky-400 mt-0.5">
                    {stats.selectedCount}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold uppercase">Promoting to Next Grade</div>
                  <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {stats.willPromote}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800">
                  <div className="text-[10px] text-purple-700 dark:text-purple-400 font-semibold uppercase">Alumni / Graduated</div>
                  <div className="text-lg font-extrabold text-purple-600 dark:text-purple-400 mt-0.5">
                    {stats.willGraduate}
                  </div>
                </div>
              </div>

              {/* Filters & Quick Batch Controls */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/50 p-3 rounded-2xl border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 flex-1">
                  <div className="relative flex-1 max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search student name, roll, admission no..."
                      value={searchFilter}
                      onChange={e => setSearchFilter(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-hidden focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <select
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-hidden"
                  >
                    <option value="All">All Actions ({stats.totalCandidates})</option>
                    <option value="Selected">Selected ({stats.selectedCount})</option>
                    <option value="Unselected">Unselected ({stats.totalCandidates - stats.selectedCount})</option>
                    <option value="Promoted">Promoted ({stats.willPromote})</option>
                    <option value="Retained">Retained ({stats.willRetain})</option>
                    <option value="Graduated">Graduated ({stats.willGraduate})</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {candidateList.some(c => c.examScore) && (
                    <button
                      onClick={handleAutoAssignByExamResults}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs"
                      title="Promote scholars with passing marks (≥33%) and Retain failing/compartment scholars based on exam data"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      <span>Auto-Assign via Exam Scores</span>
                    </button>
                  )}
                  <button
                    onClick={() => handleToggleSelectAll(true)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    onClick={() => handleToggleSelectAll(false)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Deselect All
                  </button>
                  <button
                    onClick={() => handleBatchSetAction('Promoted')}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:hover:bg-emerald-900 text-emerald-800 dark:text-emerald-300 text-xs font-semibold cursor-pointer"
                    title="Promote selected to next standard"
                  >
                    Set Promoted
                  </button>
                  <button
                    onClick={() => handleBatchSetAction('Retained')}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-300 text-xs font-semibold cursor-pointer"
                    title="Retain selected in same standard"
                  >
                    Set Retained
                  </button>
                  <button
                    onClick={() => handleBatchSetAction('Graduated')}
                    className="px-2.5 py-1.5 rounded-lg bg-purple-100 hover:bg-purple-200 dark:bg-purple-950/60 dark:hover:bg-purple-900 text-purple-800 dark:text-purple-300 text-xs font-semibold cursor-pointer"
                    title="Graduate selected as Alumni"
                  >
                    Set Graduated
                  </button>
                </div>
              </div>

              {/* Roster Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
                <div className="overflow-x-auto max-h-[380px]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 dark:bg-slate-950 text-slate-700 dark:text-slate-300 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="p-3 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={stats.selectedCount === stats.totalCandidates && stats.totalCandidates > 0}
                            onChange={e => handleToggleSelectAll(e.target.checked)}
                            className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 border-slate-300"
                          />
                        </th>
                        <th className="p-3 font-bold">Scholar Details</th>
                        <th className="p-3 font-bold">Current Class</th>
                        <th className="p-3 font-bold">Exam Results</th>
                        <th className="p-3 font-bold">Action</th>
                        <th className="p-3 font-bold">Target Class & Section</th>
                        <th className="p-3 font-bold">Target Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                      {filteredDrafts.map(d => (
                        <tr
                          key={d.studentId}
                          className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors ${
                            d.selected ? 'bg-sky-50/30 dark:bg-sky-950/20' : 'opacity-60'
                          }`}
                        >
                          <td className="p-3 text-center">
                            <input
                              type="checkbox"
                              checked={d.selected}
                              onChange={e =>
                                handleUpdateStudentDraft(d.studentId, { selected: e.target.checked })
                              }
                              className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500 border-slate-300 cursor-pointer"
                            />
                          </td>
                          <td className="p-3">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {d.student.firstName} {d.student.lastName}
                            </div>
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                              Adm: {d.student.admissionNo} | Roll: {d.student.rollNo || 'N/A'}
                            </div>
                          </td>
                          <td className="p-3">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {d.currentClass} - {d.currentSection}
                            </span>
                            <div className="text-[10px] text-slate-400">
                              {d.student.academicYear || store.profile.academicYear}
                            </div>
                          </td>
                          <td className="p-3">
                            {d.examScore ? (
                              <div>
                                <div className="flex items-center gap-1.5 font-mono font-bold">
                                  <span className={`text-xs ${d.examScore.percentage >= 33 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                    {d.examScore.percentage}%
                                  </span>
                                  <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                    {d.examScore.grade}
                                  </span>
                                </div>
                                <span className={`text-[10px] font-semibold ${
                                  d.examScore.status.includes('Distinction')
                                    ? 'text-purple-600 dark:text-purple-400'
                                    : d.examScore.status.includes('Fail') || d.examScore.status.includes('Compartment')
                                    ? 'text-rose-500'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}>
                                  {d.examScore.status}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">No score file</span>
                            )}
                          </td>
                          <td className="p-3">
                            <select
                              value={d.action}
                              onChange={e => {
                                const newAction = e.target.value as
                                  | 'Promoted'
                                  | 'Retained'
                                  | 'Graduated';
                                let targetClass = d.targetClass;
                                let targetStatus: StudentStatus = 'Active';

                                if (newAction === 'Promoted') {
                                  targetClass = getNextGrade(d.currentClass).nextGrade;
                                  targetStatus = 'Active';
                                } else if (newAction === 'Retained') {
                                  targetClass = d.currentClass;
                                  targetStatus = 'Active';
                                } else if (newAction === 'Graduated') {
                                  targetClass = 'Alumni / Graduated';
                                  targetStatus = 'Alumni';
                                }

                                handleUpdateStudentDraft(d.studentId, {
                                  action: newAction,
                                  targetClass,
                                  targetStatus
                                });
                              }}
                              className={`px-2.5 py-1 rounded-lg border text-xs font-bold outline-hidden ${
                                d.action === 'Promoted'
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-700 dark:text-emerald-300'
                                  : d.action === 'Retained'
                                  ? 'bg-amber-50 border-amber-300 text-amber-700 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-300'
                                  : 'bg-purple-50 border-purple-300 text-purple-700 dark:bg-purple-950/40 dark:border-purple-700 dark:text-purple-300'
                              }`}
                            >
                              <option value="Promoted">Promote</option>
                              <option value="Retained">Retain (Repeat)</option>
                              <option value="Graduated">Graduate (Alumni)</option>
                            </select>
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-1.5">
                              {d.action === 'Graduated' ? (
                                <span className="font-semibold text-purple-600 dark:text-purple-400">
                                  Graduated / Alumni
                                </span>
                              ) : (
                                <>
                                  <input
                                    type="text"
                                    value={d.targetClass}
                                    onChange={e =>
                                      handleUpdateStudentDraft(d.studentId, {
                                        targetClass: e.target.value
                                      })
                                    }
                                    className="w-24 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium"
                                  />
                                  <input
                                    type="text"
                                    value={d.targetSection}
                                    onChange={e =>
                                      handleUpdateStudentDraft(d.studentId, {
                                        targetSection: e.target.value
                                      })
                                    }
                                    className="w-12 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-center"
                                  />
                                </>
                              )}
                            </div>
                          </td>
                          <td className="p-3">
                            <select
                              value={d.targetStatus}
                              onChange={e =>
                                handleUpdateStudentDraft(d.studentId, {
                                  targetStatus: e.target.value as StudentStatus
                                })
                              }
                              className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
                            >
                              <option value="Active">Active</option>
                              <option value="Promoted">Promoted</option>
                              <option value="Alumni">Alumni</option>
                              <option value="Inactive">Inactive</option>
                            </select>
                          </td>
                        </tr>
                      ))}

                      {filteredDrafts.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-slate-400">
                            No students match the current filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Execution & Final Confirmation */}
          {currentStep === 3 && executionResult && (
            <div className="space-y-6 py-4">
              <div className="text-center space-y-3">
                <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center shadow-lg shadow-emerald-500/20">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                  Bulk Student Promotion Successfully Executed!
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto">
                  All selected scholar records have been promoted into academic year{' '}
                  <strong>{targetAcademicYear}</strong>. Roster tables and audit records have been updated in the school store.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-2xl mx-auto">
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center">
                  <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                    {executionResult.promotedCount}
                  </div>
                  <div className="text-xs font-bold text-emerald-900 dark:text-emerald-300 mt-1">
                    Scholars Promoted
                  </div>
                  <div className="text-[10px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
                    Moved to Next Grade
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-center">
                  <div className="text-2xl font-black text-purple-600 dark:text-purple-400">
                    {executionResult.graduatedCount}
                  </div>
                  <div className="text-xs font-bold text-purple-900 dark:text-purple-300 mt-1">
                    Graduated / Alumni
                  </div>
                  <div className="text-[10px] text-purple-700/80 dark:text-purple-400/80 mt-0.5">
                    Completed Final Standard
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-center">
                  <div className="text-2xl font-black text-amber-600 dark:text-amber-400">
                    {executionResult.retainedCount}
                  </div>
                  <div className="text-xs font-bold text-amber-900 dark:text-amber-300 mt-1">
                    Scholars Retained
                  </div>
                  <div className="text-[10px] text-amber-700/80 dark:text-amber-400/80 mt-0.5">
                    Repeating Same Standard
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3 max-w-2xl mx-auto">
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  <span>Audit trail logged: <strong>{executionResult.totalUpdated} events recorded</strong></span>
                </div>
                <button
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer"
                >
                  Return to Student Directory
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        {promotionError && (
          <div role="alert" className="mx-6 mb-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
            {promotionError}
          </div>
        )}
        <div className="p-4 px-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between">
          <div>
            {currentStep === 2 && (
              <button
                onClick={() => setCurrentStep(1)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Back to Settings
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 text-xs font-semibold cursor-pointer"
            >
              {currentStep === 3 ? 'Close' : 'Cancel'}
            </button>

            {currentStep === 1 && (
              <button
                onClick={() => {
                  initializeDraftsForSource(selectedSourceClass, selectedSourceSection);
                  setCurrentStep(2);
                }}
                disabled={stats.totalCandidates === 0}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-sky-600/20 flex items-center gap-2 cursor-pointer transition-all"
              >
                <span>Continue to Roster</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {currentStep === 2 && (
              <button
                onClick={handleExecutePromotion}
                disabled={stats.selectedCount === 0 || isProcessing}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-emerald-600/20 flex items-center gap-2 cursor-pointer transition-all"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isProcessing
                    ? 'Processing Promotion...'
                    : `Execute Promotion (${stats.selectedCount} Scholars)`}
                </span>
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
