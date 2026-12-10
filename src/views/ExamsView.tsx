import React, { useState, useRef, useMemo } from 'react';
import {
  FileText,
  Plus,
  Printer,
  Search,
  Award,
  Calendar,
  CheckCircle2,
  X,
  Sparkles,
  Download,
  Loader2,
  Edit3,
  Trash2,
  Filter,
  Check,
  AlertTriangle,
  Clock,
  TrendingUp,
  Users,
  Layers,
  GraduationCap,
  Save,
  RefreshCw,
  QrCode,
  ShieldCheck,
  Star,
  Eye,
  BookOpen,
  ArrowUpDown,
  FileSpreadsheet,
  CheckCheck,
  XCircle,
  BarChart3,
  Zap,
  Sliders
} from 'lucide-react';
import { Exam, ExamScheduleItem, MarkEntry, SchoolStoreData, Student, BoardQuestionPaper } from '../types';
import { exportElementToPdf } from '../utils/pdfExport';
import { generateClientReportCardPdf } from '../utils/clientPdfGenerator';
import { TeqverseLogo } from '../components/TeqverseLogo';
import { getFontFamilyCss } from '../utils/fontLoader';
import { BoardPaperEditorModal } from '../components/BoardPaperEditorModal';
import { BoardPaperPreviewModal } from '../components/BoardPaperPreviewModal';
import { BulkStudentPromotionModal, ExamResultSummary } from '../components/BulkStudentPromotionModal';
import { ClassResultsPrintModal } from '../components/ClassResultsPrintModal';
import { ModuleIcon } from '../components/common/ModuleIcon';
import { getActiveEvaluatedPlan, CanonicalPlan, hasFeature } from '../services/licenseService';
import { apiClient } from '../services/apiClient';

export type GradingScaleKey = 'cbse-9point' | 'icse-7point' | 'gpa-4point';

export interface GradingScaleRule {
  grade: string;
  minPercent: number;
  maxPercent: number;
  gpa: number;
  status: 'Distinction' | 'First Class' | 'Passed' | 'Needs Improvement' | 'Compartment / Fail';
  description: string;
}

export const DEFINED_GRADING_SCALES: Record<GradingScaleKey, { name: string; shortLabel: string; description: string; rules: GradingScaleRule[] }> = {
  'cbse-9point': {
    name: 'CBSE 9-Point Scale (A1 to E)',
    shortLabel: 'CBSE (A1-E)',
    description: 'National standard 9-point scale with 10.0 GPA points and 33% minimum passing criteria.',
    rules: [
      { grade: 'A1', minPercent: 91, maxPercent: 100, gpa: 10.0, status: 'Distinction', description: 'Top 1/8th of passed candidates (91-100%)' },
      { grade: 'A2', minPercent: 81, maxPercent: 90.9, gpa: 9.0, status: 'Distinction', description: 'Next 1/8th of passed candidates (81-90%)' },
      { grade: 'B1', minPercent: 71, maxPercent: 80.9, gpa: 8.0, status: 'First Class', description: 'Next 1/8th of passed candidates (71-80%)' },
      { grade: 'B2', minPercent: 61, maxPercent: 70.9, gpa: 7.0, status: 'First Class', description: 'Next 1/8th of passed candidates (61-70%)' },
      { grade: 'C1', minPercent: 51, maxPercent: 60.9, gpa: 6.0, status: 'Passed', description: 'Next 1/8th of passed candidates (51-60%)' },
      { grade: 'C2', minPercent: 41, maxPercent: 50.9, gpa: 5.0, status: 'Passed', description: 'Next 1/8th of passed candidates (41-50%)' },
      { grade: 'D', minPercent: 33, maxPercent: 40.9, gpa: 4.0, status: 'Needs Improvement', description: 'Qualifying cut-off band (33-40%)' },
      { grade: 'E', minPercent: 0, maxPercent: 32.9, gpa: 0.0, status: 'Compartment / Fail', description: 'Essential repeat / Compartment (<33%)' }
    ]
  },
  'icse-7point': {
    name: 'ICSE & State 7-Point Scale (A+ to F)',
    shortLabel: 'ICSE (A+-F)',
    description: 'Collegiate standard scale with 35% minimum passing cut-off.',
    rules: [
      { grade: 'A+', minPercent: 90, maxPercent: 100, gpa: 10.0, status: 'Distinction', description: 'Exceptional Distinction (90-100%)' },
      { grade: 'A', minPercent: 80, maxPercent: 89.9, gpa: 9.0, status: 'Distinction', description: 'First Class with Distinction (80-89%)' },
      { grade: 'B+', minPercent: 70, maxPercent: 79.9, gpa: 8.0, status: 'First Class', description: 'First Class with Merit (70-79%)' },
      { grade: 'B', minPercent: 60, maxPercent: 69.9, gpa: 7.0, status: 'First Class', description: 'First Class (60-69%)' },
      { grade: 'C', minPercent: 50, maxPercent: 59.9, gpa: 6.0, status: 'Passed', description: 'Second Class (50-59%)' },
      { grade: 'D', minPercent: 35, maxPercent: 49.9, gpa: 5.0, status: 'Passed', description: 'Pass Class (35-49%)' },
      { grade: 'F', minPercent: 0, maxPercent: 34.9, gpa: 0.0, status: 'Compartment / Fail', description: 'Failed / Remedial Needed (<35%)' }
    ]
  },
  'gpa-4point': {
    name: 'International 4.0 GPA Scale (A to F)',
    shortLabel: 'Intl (GPA 4.0)',
    description: 'Global 4.0 Grade Point Average scale standard.',
    rules: [
      { grade: 'A', minPercent: 90, maxPercent: 100, gpa: 4.0, status: 'Distinction', description: 'Excellent (4.0 GPA)' },
      { grade: 'B', minPercent: 80, maxPercent: 89.9, gpa: 3.0, status: 'First Class', description: 'Above Average (3.0 GPA)' },
      { grade: 'C', minPercent: 70, maxPercent: 79.9, gpa: 2.0, status: 'Passed', description: 'Average (2.0 GPA)' },
      { grade: 'D', minPercent: 60, maxPercent: 69.9, gpa: 1.0, status: 'Needs Improvement', description: 'Below Average (1.0 GPA)' },
      { grade: 'F', minPercent: 0, maxPercent: 59.9, gpa: 0.0, status: 'Compartment / Fail', description: 'Failing (0.0 GPA)' }
    ]
  }
};

interface ExamsViewProps {
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

interface CalculatedStudentResult {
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

export const ExamsView: React.FC<ExamsViewProps> = ({ store, onUpdateStore }) => {
  const [evaluatedPlan, setEvaluatedPlan] = useState<CanonicalPlan>(() => getActiveEvaluatedPlan());
  React.useEffect(() => {
    const handlePlanChange = () => setEvaluatedPlan(getActiveEvaluatedPlan());
    window.addEventListener('teqverse-preview-plan-changed', handlePlanChange);
    return () => window.removeEventListener('teqverse-preview-plan-changed', handlePlanChange);
  }, []);

  const canPro = hasFeature('examAdvanced', evaluatedPlan);

  // Navigation Sub-Tabs
  const [activeTab, setActiveTab] = useState<'prepare-papers' | 'schedule' | 'marks-entry' | 'results-generator' | 'report-cards'>('marks-entry');

  // Exam Selection
  const [selectedExamId, setSelectedExamId] = useState<string>(store.exams[0]?.id || 'ex-t1');
  const [selectedClass, setSelectedClass] = useState<string>('Grade 10');
  const [selectedSection, setSelectedSection] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'complete' | 'partial' | 'pending' | 'distinction'>('all');

  // Selected Student for Report Card Modal
  const [selectedStudentForReport, setSelectedStudentForReport] = useState<Student | null>(null);
  const [customRemarks, setCustomRemarks] = useState<Record<string, string>>({});
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const reportCardRef = useRef<HTMLDivElement>(null);
  const gazetteRef = useRef<HTMLDivElement>(null);

  // Board Question Papers State
  const questionPapers = useMemo<BoardQuestionPaper[]>(() => {
    return store.questionPapers || [];
  }, [store.questionPapers]);

  const [editingPaperModel, setEditingPaperModel] = useState<BoardQuestionPaper | null>(null);
  const [isAuthoringPaperOpen, setIsAuthoringPaperOpen] = useState(false);
  const [previewingPaper, setPreviewingPaper] = useState<BoardQuestionPaper | null>(null);

  // Modals for Exam, Schedule, Bulk Promotion, and Results Printing
  const [isAddExamModalOpen, setIsAddExamModalOpen] = useState<boolean>(false);
  const [isAddPaperScheduleModalOpen, setIsAddPaperScheduleModalOpen] = useState<boolean>(false);
  const [isBulkPromotionModalOpen, setIsBulkPromotionModalOpen] = useState<boolean>(false);
  const [isClassResultsPrintModalOpen, setIsClassResultsPrintModalOpen] = useState<boolean>(false);
  const [editingScheduleItem, setEditingScheduleItem] = useState<ExamScheduleItem | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isSavingMarks, setIsSavingMarks] = useState<boolean>(false);
  const [isSavingExam, setIsSavingExam] = useState<boolean>(false);
  const [confirmAction, setConfirmAction] = useState<{
    type: 'clear-marks' | 'delete-exam' | 'delete-schedule' | 'delete-paper';
    targetId?: string;
    message: string;
  } | null>(null);

  // Form States for Add/Edit Exam Series
  const [newExamForm, setNewExamForm] = useState<{
    name: string;
    academicYear: string;
    startDate: string;
    endDate: string;
    status: 'Upcoming' | 'Ongoing' | 'Completed' | 'Published';
    applicableClasses: string[];
  }>({
    name: '',
    academicYear: store.profile.academicYear || '2026-2027',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
    status: 'Upcoming',
    applicableClasses: ['Grade 10', 'Grade 9', 'Grade 8']
  });

  // Form State for Add/Edit Paper Schedule
  const [scheduleForm, setScheduleForm] = useState<{
    id?: string;
    classGrade: string;
    subject: string;
    date: string;
    startTime: string;
    endTime: string;
    roomNumber: string;
    invigilator: string;
    maxMarks: number;
    passingMarks: number;
  }>({
    classGrade: 'Grade 10',
    subject: 'Mathematics (Standard)',
    date: new Date().toISOString().split('T')[0],
    startTime: '09:30 AM',
    endTime: '12:30 PM',
    roomNumber: 'Hall 401',
    invigilator: store.staff[0]?.name || 'Mr. Arvind Swaminathan',
    maxMarks: 100,
    passingMarks: 35
  });

  // Gradebook starts from actual saved marks only. Demo scores are never presented as student results.
  const [localMarks, setLocalMarks] = useState<Record<string, Record<string, number>>>(() => {
    const map: Record<string, Record<string, number>> = {};
    (store.marks || []).forEach(mark => {
      if (!map[mark.studentId]) map[mark.studentId] = {};
      map[mark.studentId][mark.subject] = mark.marksObtained;
    });
    return map;
  });

  const activeExam = store.exams.find(e => e.id === selectedExamId) || store.exams[0] || {
    id: 'ex-t1',
    name: 'Mid-Term Board Examination 2026',
    academicYear: '2026-2027',
    startDate: '2026-10-12',
    endDate: '2026-10-24',
    status: 'Upcoming',
    applicableClasses: ['Grade 10', 'Grade 9']
  };

  // Keep the gradebook aligned with the selected exam when cloud data arrives or the exam changes.
  React.useEffect(() => {
    const nextMap: Record<string, Record<string, number>> = {};
    (store.marks || []).filter(mark => mark.examId === activeExam.id).forEach(mark => {
      if (!nextMap[mark.studentId]) nextMap[mark.studentId] = {};
      const subjKey = mark.subject || mark.subjectId || mark.subjectName;
      if (subjKey) {
        nextMap[mark.studentId][subjKey] = Number(mark.marksObtained ?? 0);
      }
    });
    setLocalMarks(nextMap);
  }, [store.marks, activeExam.id]);

  // Hydrate authoritative exams & marks from backend
  React.useEffect(() => {
    let cancelled = false;
    const hydrateExamsAndMarks = async () => {
      if (!apiClient.getToken() || !onUpdateStore) return;
      try {
        const [examsRes, marksRes] = await Promise.all([
          apiClient.get<{ exams?: any[] }>('/api/v1/exams'),
          apiClient.get<{ marks?: any[]; examMarks?: any[] }>('/api/v1/exam-marks')
        ]);
        if (cancelled) return;
        const rawExams = Array.isArray(examsRes.data?.exams) ? examsRes.data.exams : null;
        const rawMarks = Array.isArray(marksRes.data?.marks)
          ? marksRes.data.marks
          : Array.isArray(marksRes.data?.examMarks)
            ? marksRes.data.examMarks
            : null;
        if (!rawExams && !rawMarks) return;

        onUpdateStore(prev => ({
          ...prev,
          ...(rawExams
            ? {
                exams: rawExams.map((ex: any) => ({
                  ...ex,
                  id: String(ex.id),
                  name: ex.name || 'Examination',
                  academicYear: ex.academic_year || ex.academicYear || '2026-2027',
                  startDate: ex.start_date ? String(ex.start_date).slice(0, 10) : (ex.startDate || ''),
                  endDate: ex.end_date ? String(ex.end_date).slice(0, 10) : (ex.endDate || ''),
                  status: ex.status || 'Upcoming',
                  applicableClasses: ex.applicable_classes || ex.applicableClasses || []
                }))
              }
            : {}),
          ...(rawMarks
            ? {
                marks: rawMarks.map((m: any) => ({
                  ...m,
                  id: String(m.id),
                  examId: m.exam_id || m.examId,
                  studentId: m.student_id || m.studentId,
                  subject: m.subject_id || m.subjectId || m.subject || 'Subject',
                  subjectId: m.subject_id || m.subjectId || m.subject || 'Subject',
                  marksObtained: Number(m.marks_obtained ?? m.marksObtained ?? 0),
                  maxMarks: Number(m.max_marks ?? m.maxMarks ?? 100),
                  grade: m.grade || '',
                  teacherRemarks: m.teacher_remarks || m.teacherRemarks || ''
                }))
              }
            : {})
        }));
      } catch {
        // Keep local data when offline
      }
    };
    void hydrateExamsAndMarks();
    return () => {
      cancelled = true;
    };
  }, [onUpdateStore]);

  const availableClassOptions = useMemo(() => {
    const names = new Set<string>();
    (store.classes || []).forEach(c => {
      if (c?.name) names.add(String(c.name));
    });
    (store.students || []).forEach(s => {
      if (!s.isDeleted && s.classGrade) names.add(String(s.classGrade));
    });
    if (names.size === 0) {
      ['Grade 10', 'Grade 9', 'Grade 8'].forEach(g => names.add(g));
    }
    return Array.from(names);
  }, [store.classes, store.students]);

  React.useEffect(() => {
    if (selectedClass !== 'All' && availableClassOptions.length > 0 && !availableClassOptions.includes(selectedClass)) {
      setSelectedClass(availableClassOptions[0]);
    }
  }, [availableClassOptions, selectedClass]);

  // Scheduled papers for active exam and selected class
  const activePapers = useMemo(() => {
    return store.examSchedules.filter(
      s => s.examId === activeExam.id && (selectedClass === 'All' || s.classGrade === selectedClass || s.classGrade === 'All')
    );
  }, [store.examSchedules, activeExam.id, selectedClass]);

  // Unique list of subjects in active papers
  const paperSubjects = useMemo(() => {
    const subjects = Array.from(new Set(activePapers.map(p => p.subject)));
    if (subjects.length > 0) return subjects;
    return ['Mathematics (Standard)', 'Science (Physics & Chem)', 'English Literature', 'Social Studies & Civics', 'Computer Applications & AI'];
  }, [activePapers]);

  // Students in selected class & section
  const classStudents = useMemo(() => {
    return store.students.filter(s => {
      const matchClass = selectedClass === 'All' || s.classGrade === selectedClass;
      const matchSection = selectedSection === 'All' || s.section === selectedSection;
      const qLower = searchQuery.toLowerCase().trim();
      const matchSearch =
        qLower === '' ||
        `${s.firstName || ''} ${s.lastName || ''}`.toLowerCase().includes(qLower) ||
        Boolean(s.admissionNo && s.admissionNo.toLowerCase().includes(qLower)) ||
        Boolean(s.rollNo && s.rollNo.toLowerCase().includes(qLower));

      return matchClass && matchSection && matchSearch;
    });
  }, [store.students, selectedClass, selectedSection, searchQuery]);

  // Grade Computation Helper (CBSE / Standard International Scale)
  const computeGrade = (percentage: number): { grade: string; gpa: number; status: 'Distinction' | 'First Class' | 'Passed' | 'Needs Improvement' | 'Compartment / Fail' } => {
    if (percentage >= 91) return { grade: 'A1', gpa: 10.0, status: 'Distinction' };
    if (percentage >= 81) return { grade: 'A2', gpa: 9.0, status: 'Distinction' };
    if (percentage >= 71) return { grade: 'B1', gpa: 8.0, status: 'First Class' };
    if (percentage >= 61) return { grade: 'B2', gpa: 7.0, status: 'First Class' };
    if (percentage >= 51) return { grade: 'C1', gpa: 6.0, status: 'Passed' };
    if (percentage >= 41) return { grade: 'C2', gpa: 5.0, status: 'Passed' };
    if (percentage >= 33) return { grade: 'D', gpa: 4.0, status: 'Needs Improvement' };
    return { grade: 'E', gpa: 0.0, status: 'Compartment / Fail' };
  };

  // Compute calculated results for all students in class
  const calculatedResults: CalculatedStudentResult[] = useMemo(() => {
    const rawList = classStudents.map(student => {
      const studentEntries = localMarks[student.id] || {};
      let totalObtained = 0;
      let totalMax = 0;
      let completedCount = 0;

      paperSubjects.forEach(subj => {
        const paper = activePapers.find(p => p.subject === subj);
        const max = paper ? paper.maxMarks : 100;
        totalMax += max;

        if (typeof studentEntries[subj] === 'number' && !isNaN(studentEntries[subj])) {
          totalObtained += studentEntries[subj];
          completedCount++;
        }
      });

      const percentage = totalMax > 0 ? Math.round((totalObtained / totalMax) * 1000) / 10 : 0;
      const { grade, gpa, status: resultState } = computeGrade(percentage);

      let status: 'Complete' | 'Partial' | 'Pending' = 'Pending';
      if (completedCount === paperSubjects.length && paperSubjects.length > 0) {
        status = 'Complete';
      } else if (completedCount > 0) {
        status = 'Partial';
      }

      const resultStateVal: CalculatedStudentResult['resultState'] = status === 'Pending' ? 'Pending' : resultState;

      return {
        student,
        entries: studentEntries,
        totalObtained,
        totalMax,
        percentage,
        gpa,
        overallGrade: grade,
        rank: 0,
        status,
        resultState: resultStateVal,
        completedCount,
        totalSubjects: paperSubjects.length
      };
    });

    // Compute Class Ranks based on total obtained marks
    const sorted = [...rawList].sort((a, b) => b.totalObtained - a.totalObtained);
    sorted.forEach((item, index) => {
      item.rank = index + 1;
    });

    return rawList;
  }, [classStudents, localMarks, paperSubjects, activePapers]);

  // Filtered Results
  const filteredResults = useMemo(() => {
    return calculatedResults.filter(res => {
      if (statusFilter === 'complete') return res.status === 'Complete';
      if (statusFilter === 'partial') return res.status === 'Partial';
      if (statusFilter === 'pending') return res.status === 'Pending';
      if (statusFilter === 'distinction') return res.percentage >= 85 && res.status !== 'Pending';
      return true;
    });
  }, [calculatedResults, statusFilter]);

  // Statistics
  const stats = useMemo(() => {
    const total = calculatedResults.length;
    const completeCount = calculatedResults.filter(r => r.status === 'Complete').length;
    const partialCount = calculatedResults.filter(r => r.status === 'Partial').length;
    const pendingCount = calculatedResults.filter(r => r.status === 'Pending').length;
    const distinctionCount = calculatedResults.filter(r => r.percentage >= 85 && r.status !== 'Pending').length;
    const evaluatedList = calculatedResults.filter(r => r.status !== 'Pending');
    const passedCount = evaluatedList.filter(r => r.percentage >= 33).length;
    const passPercentage = evaluatedList.length > 0 ? Math.round((passedCount / evaluatedList.length) * 100) : 0;

    const totalPerc = evaluatedList.reduce((acc, curr) => acc + curr.percentage, 0);
    const avgPercentage = evaluatedList.length > 0 ? Math.round((totalPerc / evaluatedList.length) * 10) / 10 : 0;
    const topScorer = [...calculatedResults].sort((a, b) => b.percentage - a.percentage)[0];

    // Grade Distribution Counts
    const gradeCounts: Record<string, number> = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0, D: 0, E: 0 };
    evaluatedList.forEach(r => {
      if (gradeCounts[r.overallGrade] !== undefined) {
        gradeCounts[r.overallGrade]++;
      }
    });

    return {
      total,
      completeCount,
      partialCount,
      pendingCount,
      distinctionCount,
      passPercentage,
      avgPercentage,
      topScorer,
      gradeCounts
    };
  }, [calculatedResults]);

  const examResultsSummary: ExamResultSummary[] = useMemo(() => {
    return calculatedResults.map(r => ({
      studentId: r.student.id,
      percentage: r.percentage,
      grade: r.overallGrade,
      status: r.resultState,
      rank: r.rank
    }));
  }, [calculatedResults]);

  const paperMaxMarksMap: Record<string, number> = useMemo(() => {
    const map: Record<string, number> = {};
    paperSubjects.forEach(subj => {
      const paper = activePapers.find(p => p.subject === subj);
      map[subj] = paper?.maxMarks || 100;
    });
    return map;
  }, [paperSubjects, activePapers]);

  const showToast = (msg: string) => {
    setErrorBanner(null);
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Handle Mark Change in Spreadsheet Matrix
  const handleMarkChange = (studentId: string, subject: string, val: string, maxMarks: number) => {
    const num = val.trim() === '' ? NaN : Number(val);
    if (!isNaN(num) && (num < 0 || num > maxMarks)) {
      return;
    }

    setLocalMarks(prev => {
      const copy = { ...prev };
      if (!copy[studentId]) copy[studentId] = {};
      if (isNaN(num)) {
        delete copy[studentId][subject];
      } else {
        copy[studentId][subject] = num;
      }
      return copy;
    });
  };

  // Save All Marks to Store & Backend Bulk API
  const handleSaveAllMarks = async () => {
    const newMarkEntries: MarkEntry[] = [];
    Object.entries(localMarks).forEach(([studentId, subjects]) => {
      const student = store.students.find(s => s.id === studentId);
      if (!student) return;

      Object.entries(subjects).forEach(([subject, marksObtained]) => {
        const paper = activePapers.find(p => p.subject === subject);
        const maxMarks = paper ? paper.maxMarks : 100;
        const percentage = (marksObtained / maxMarks) * 100;
        const { grade } = computeGrade(percentage);

        newMarkEntries.push({
          id: `mrk-${activeExam.id}-${studentId}-${subject.replace(/\s+/g, '_')}`,
          examId: activeExam.id,
          studentId,
          studentName: `${student.firstName} ${student.lastName}`,
          rollNo: student.rollNo,
          classGrade: student.classGrade,
          section: student.section,
          subject,
          subjectId: subject,
          marksObtained,
          maxMarks,
          grade
        });
      });
    });

    if (newMarkEntries.length === 0) {
      setErrorBanner('Enter at least one student mark before saving.');
      return;
    }

    setErrorBanner(null);
    setIsSavingMarks(true);
    try {
      if (apiClient.getToken()) {
        const res = await apiClient.post<{ success?: boolean; count?: number }>('/api/v1/exam-marks/bulk', {
          examId: activeExam.id,
          records: newMarkEntries.map(m => ({
            id: m.id,
            studentId: m.studentId,
            subjectId: m.subject,
            marksObtained: m.marksObtained,
            maxMarks: m.maxMarks,
            grade: m.grade
          }))
        });
        if (res.status < 200 || res.status >= 300) {
          throw new Error(res.error || 'Failed to save marks to server.');
        }
      }

      if (onUpdateStore) {
        onUpdateStore(prev => {
          const existing = [...(prev.marks || [])];
          newMarkEntries.forEach(mark => {
            const index = existing.findIndex(item => item.id === mark.id);
            if (index >= 0) existing[index] = { ...existing[index], ...mark };
            else existing.push(mark);
          });
          return { ...prev, marks: existing };
        });
      }

      showToast(`Saved ${newMarkEntries.length} mark entries to server & synced across portal.`);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to persist exam marks.');
    } finally {
      setIsSavingMarks(false);
    }
  };

  // Clear Marks for Class (with inline confirm)
  const executeClearMarksForClass = () => {
    setLocalMarks(prev => {
      const copy = { ...prev };
      classStudents.forEach(s => {
        delete copy[s.id];
      });
      return copy;
    });
    showToast('Cleared marks for selected class scholars.');
  };

  const handleClearMarksForClass = () => {
    setConfirmAction({
      type: 'clear-marks',
      message: `Clear entered marks for scholars in ${selectedClass}?`
    });
  };

  // Handle Question Paper Save (Add or Modify)
  const handleSaveQuestionPaper = (savedPaper: BoardQuestionPaper) => {
    if (onUpdateStore) {
      onUpdateStore(prev => {
        const existing = prev.questionPapers || [];
        const isEdit = existing.some(p => p.id === savedPaper.id);
        const updated = isEdit
          ? existing.map(p => (p.id === savedPaper.id ? savedPaper : p))
          : [savedPaper, ...existing];
        return {
          ...prev,
          questionPapers: updated
        };
      });
    }
    setIsAuthoringPaperOpen(false);
    setEditingPaperModel(null);
    showToast(`Board Question Paper "${savedPaper.title}" saved successfully!`);
  };

  // Handle Delete Question Paper
  const executeDeleteQuestionPaper = (paperId: string) => {
    if (onUpdateStore) {
      onUpdateStore(prev => ({
        ...prev,
        questionPapers: (prev.questionPapers || []).filter(p => p.id !== paperId)
      }));
    }
    showToast('Question paper deleted.');
  };

  const handleDeleteQuestionPaper = (paperId: string) => {
    setConfirmAction({
      type: 'delete-paper',
      targetId: paperId,
      message: 'Delete this Board Examination Question Paper?'
    });
  };

  // Handle Create New Exam Series
  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExamForm.name.trim()) return;

    const draftExam: Exam = {
      id: `ex-${Date.now()}`,
      name: newExamForm.name.trim(),
      academicYear: newExamForm.academicYear,
      startDate: newExamForm.startDate,
      endDate: newExamForm.endDate,
      status: newExamForm.status,
      applicableClasses: newExamForm.applicableClasses
    };

    setErrorBanner(null);
    setIsSavingExam(true);
    try {
      let savedExam = draftExam;
      if (apiClient.getToken()) {
        const res = await apiClient.post<{ success?: boolean; exam?: any }>('/api/v1/exams', {
          id: draftExam.id,
          name: draftExam.name,
          academicYear: draftExam.academicYear,
          startDate: draftExam.startDate,
          endDate: draftExam.endDate,
          status: draftExam.status,
          applicableClasses: draftExam.applicableClasses
        });
        if (res.status < 200 || res.status >= 300) {
          throw new Error(res.error || 'Failed to create examination series.');
        }
        if (res.data?.exam) {
          const ex = res.data.exam;
          savedExam = {
            ...draftExam,
            id: String(ex.id || draftExam.id),
            name: ex.name || draftExam.name,
            academicYear: ex.academic_year || ex.academicYear || draftExam.academicYear,
            startDate: ex.start_date ? String(ex.start_date).slice(0, 10) : draftExam.startDate,
            endDate: ex.end_date ? String(ex.end_date).slice(0, 10) : draftExam.endDate,
            status: ex.status || draftExam.status,
            applicableClasses: ex.applicable_classes || ex.applicableClasses || draftExam.applicableClasses
          };
        }
      }

      if (onUpdateStore) {
        onUpdateStore(prev => ({
          ...prev,
          exams: [savedExam, ...(prev.exams || []).filter(ex => ex.id !== savedExam.id)]
        }));
      }

      setSelectedExamId(savedExam.id);
      setIsAddExamModalOpen(false);
      showToast(`Examination series "${savedExam.name}" saved to server!`);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to create examination series.');
    } finally {
      setIsSavingExam(false);
    }
  };

  // Handle Delete Exam Series
  const executeDeleteExam = async (examId: string) => {
    try {
      if (apiClient.getToken()) {
        const res = await apiClient.delete(`/api/v1/exams/${encodeURIComponent(examId)}`);
        if (res.status < 200 || res.status >= 300) {
          throw new Error(res.error || 'Failed to delete examination series.');
        }
      }
      if (onUpdateStore) {
        onUpdateStore(prev => ({
          ...prev,
          exams: prev.exams.filter(e => e.id !== examId),
          examSchedules: prev.examSchedules.filter(s => s.examId !== examId)
        }));
      }
      setSelectedExamId(store.exams.find(e => e.id !== examId)?.id || '');
      showToast('Examination series deleted.');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Unable to delete examination series.');
    }
  };

  const handleDeleteExam = (examId: string) => {
    if (store.exams.length <= 1) {
      setErrorBanner('Cannot delete the only remaining examination series.');
      return;
    }
    setConfirmAction({
      type: 'delete-exam',
      targetId: examId,
      message: 'Delete this examination series and its schedules?'
    });
  };

  // Handle Save Paper Schedule
  const handleSavePaperSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const paperId = editingScheduleItem ? editingScheduleItem.id : `sch-${Date.now()}`;

    const newScheduleItem: ExamScheduleItem = {
      id: paperId,
      examId: activeExam.id,
      classGrade: scheduleForm.classGrade,
      subject: scheduleForm.subject,
      date: scheduleForm.date,
      startTime: scheduleForm.startTime,
      endTime: scheduleForm.endTime,
      roomNumber: scheduleForm.roomNumber,
      invigilator: scheduleForm.invigilator,
      maxMarks: Number(scheduleForm.maxMarks) || 100,
      passingMarks: Number(scheduleForm.passingMarks) || 35
    };

    if (onUpdateStore) {
      onUpdateStore(prev => {
        let updatedSchedules: ExamScheduleItem[];
        if (editingScheduleItem) {
          updatedSchedules = prev.examSchedules.map(s => (s.id === editingScheduleItem.id ? newScheduleItem : s));
        } else {
          updatedSchedules = [...prev.examSchedules, newScheduleItem];
        }
        return {
          ...prev,
          examSchedules: updatedSchedules
        };
      });
    }

    setIsAddPaperScheduleModalOpen(false);
    setEditingScheduleItem(null);
    showToast(editingScheduleItem ? 'Schedule item modified.' : 'New paper schedule added successfully.');
  };

  // Handle Delete Paper Schedule
  const executeDeletePaperSchedule = (paperId: string) => {
    if (onUpdateStore) {
      onUpdateStore(prev => ({
        ...prev,
        examSchedules: prev.examSchedules.filter(s => s.id !== paperId)
      }));
    }
    showToast('Exam paper removed from schedule.');
  };

  const handleDeletePaperSchedule = (paperId: string) => {
    setConfirmAction({
      type: 'delete-schedule',
      targetId: paperId,
      message: 'Delete this scheduled exam paper?'
    });
  };

  const handleConfirmPendingAction = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);
    if (action.type === 'clear-marks') {
      executeClearMarksForClass();
    } else if (action.type === 'delete-exam' && action.targetId) {
      await executeDeleteExam(action.targetId);
    } else if (action.type === 'delete-schedule' && action.targetId) {
      executeDeletePaperSchedule(action.targetId);
    } else if (action.type === 'delete-paper' && action.targetId) {
      executeDeleteQuestionPaper(action.targetId);
    }
  };

  // Open Edit Paper Schedule Modal
  const openEditSchedule = (paper: ExamScheduleItem) => {
    setEditingScheduleItem(paper);
    setScheduleForm({
      id: paper.id,
      classGrade: paper.classGrade,
      subject: paper.subject,
      date: paper.date,
      startTime: paper.startTime,
      endTime: paper.endTime,
      roomNumber: paper.roomNumber,
      invigilator: paper.invigilator,
      maxMarks: paper.maxMarks,
      passingMarks: paper.passingMarks
    });
    setIsAddPaperScheduleModalOpen(true);
  };

  // PDF Export of Progress Report Card using client-side jsPDF
  const handleDownloadPdf = async (autoPrint = false) => {
    if (!selectedStudentForReport || !activeExam) return;
    setIsExportingPdf(true);
    try {
      const candidateName = `${selectedStudentForReport.firstName}_${selectedStudentForReport.lastName}`.replace(/\s+/g, '_');
      const subjects = paperSubjects.map(subj => {
        const scored = activeResultForSelectedStudent?.entries?.[subj];
        const paper = activePapers.find(p => p.subject === subj);
        return {
          name: subj,
          theoryMax: paper?.maxMarks || 100,
          theoryObtained: typeof scored === 'number' ? scored : 0,
          practicalMax: 0,
          practicalObtained: 0
        };
      });

      const doc = generateClientReportCardPdf(
        {
          student: selectedStudentForReport,
          exam: activeExam,
          subjects,
          classRank: activeResultForSelectedStudent?.rank,
          totalStudentsInClass: calculatedResults.length,
          resultStatus: (activeResultForSelectedStudent?.resultState || 'Passed') as any,
          classTeacherRemarks: customRemarks[selectedStudentForReport.id]
        },
        store.profile,
        { autoPrint }
      );

      if (!autoPrint) {
        doc.save(`Academic_Report_Card_${selectedStudentForReport.admissionNo}_${candidateName}.pdf`);
        showToast('Progress Report Card PDF generated.');
      }
    } catch (e) {
      console.error('Error generating report card PDF with jsPDF, falling back to canvas:', e);
      if (reportCardRef.current) {
        const candidateName = `${selectedStudentForReport.firstName}_${selectedStudentForReport.lastName}`.replace(/\s+/g, '_');
        await exportElementToPdf(
          reportCardRef.current,
          `Academic_Report_Card_${selectedStudentForReport.admissionNo}_${candidateName}`,
          {
            format: 'a4',
            orientation: 'portrait',
            scale: 2.5
          }
        );
        showToast('Progress Report Card PDF downloaded.');
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Export Results Sheet to CSV
  const handleExportCsv = () => {
    const headers = ['Roll No', 'Admission ID', 'Student Name', 'Class', 'Section', ...paperSubjects, 'Total Obtained', 'Max Marks', 'Percentage (%)', 'Grade', 'GPA', 'Class Rank', 'Result Status'];
    const rows = calculatedResults.map(r => {
      const s = r.student;
      const subjScores = paperSubjects.map(subj => r.entries[subj] ?? 'Pending');
      return [
        s.rollNo,
        s.admissionNo,
        `"${s.firstName} ${s.lastName}"`,
        s.classGrade,
        s.section,
        ...subjScores,
        r.totalObtained,
        r.totalMax,
        `${r.percentage}%`,
        r.overallGrade,
        r.gpa,
        `#${r.rank}`,
        r.resultState
      ];
    });

    const csvContent = [headers.join(','), ...rows.map(row => row.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Results_Gazette_${selectedClass.replace(/\s+/g, '_')}_${activeExam.name.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Results Gazette CSV exported.');
  };

  const activeResultForSelectedStudent = useMemo(() => {
    if (!selectedStudentForReport) return null;
    return calculatedResults.find(r => r.student.id === selectedStudentForReport.id) || null;
  }, [selectedStudentForReport, calculatedResults]);

  const activeFontFamilyCss = getFontFamilyCss(store.profile.fontFamily);

  return (
    <div className="tv-module-page tv-module-exams space-y-5 pb-10">
      {/* Top Header & Exam Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-3xl shadow-xs">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-slate-100 flex items-center gap-2.5 font-['Outfit']">
            <ModuleIcon name="exams" size="sm" />
            <span>Examinations & Academic Assessment Suite</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Author board question papers, manage examination timetables, enter marks with real-time status highlighting, generate class results, and auto-sync student progress report cards.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Active Exam Dropdown */}
          <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 rounded-2xl">
            <Calendar className="w-4 h-4 text-sky-500" />
            <select
              value={selectedExamId}
              onChange={e => setSelectedExamId(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
            >
              {store.exams.map(e => (
                <option key={e.id} value={e.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                  {e.name} ({e.status})
                </option>
              ))}
            </select>
          </div>

          {/* Add New Exam Series Button */}
          <button
            onClick={() => {
              setNewExamForm({
                name: '',
                academicYear: store.profile.academicYear || '2026-2027',
                startDate: new Date().toISOString().split('T')[0],
                endDate: new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0],
                status: 'Upcoming',
                applicableClasses: ['Grade 10', 'Grade 9', 'Grade 8']
              });
              setIsAddExamModalOpen(true);
            }}
            className="px-3.5 py-2 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Create Exam Series</span>
          </button>
        </div>
      </div>

      {toastMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-2 shadow-xs animate-in fade-in duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {errorBanner && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-300 dark:border-rose-500/30 text-rose-800 dark:text-rose-300 text-xs font-bold flex items-center justify-between gap-2 shadow-xs">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-500 hover:text-rose-700 text-xs font-bold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {confirmAction && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-bold flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <span>{confirmAction.message}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="px-3 py-1 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmPendingAction()}
              className="px-3 py-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {/* Main Feature Sub-Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        <button
          onClick={() => {
            if (!canPro) {
              window.dispatchEvent(
                new CustomEvent('open-feature-locked-modal', {
                  detail: {
                    featureKey: 'examAdvanced',
                    featureName: 'Board Question Papers Generator',
                    requiredPlan: 'PRO',
                    currentPlan: evaluatedPlan
                  }
                })
              );
              return;
            }
            setActiveTab('prepare-papers');
          }}
          className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
            activeTab === 'prepare-papers'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>1. Prepare Board Papers ({questionPapers.length})</span>
          {!canPro && (
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
              🔒 PRO
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('schedule')}
          className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
            activeTab === 'schedule'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>2. Timetable & Schedule ({activePapers.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('marks-entry')}
          className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
            activeTab === 'marks-entry'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Edit3 className="w-4 h-4" />
          <span>3. Enter Marks ({stats.completeCount}/{stats.total} Updated)</span>
        </button>

        <button
          onClick={() => {
            if (!canPro) {
              window.dispatchEvent(
                new CustomEvent('open-feature-locked-modal', {
                  detail: {
                    featureKey: 'examAdvanced',
                    featureName: 'Advanced Examination Results & Analytics',
                    requiredPlan: 'PRO',
                    currentPlan: evaluatedPlan
                  }
                })
              );
              return;
            }
            setActiveTab('results-generator');
          }}
          className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
            activeTab === 'results-generator'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>4. Results Generator & Analytics</span>
          {!canPro && (
            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
              🔒 PRO
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('report-cards')}
          className={`px-3.5 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
            activeTab === 'report-cards'
              ? 'bg-sky-600 text-white shadow-xs'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>5. Student Report Cards</span>
        </button>
      </div>

      {/* TAB 1: PREPARE BOARD EXAMINATION PAPERS */}
      {activeTab === 'prepare-papers' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-3xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-500" />
                Prepare Board Examinations Question Papers
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Author question blueprints with Section divisions (MCQ, Short Answer, Long Answer, Case Studies), set marking schemes, and generate official printable Board Question Papers.
              </p>
            </div>

            <button
              onClick={() => {
                setEditingPaperModel(null);
                setIsAuthoringPaperOpen(true);
              }}
              className="px-4 py-2 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all flex items-center gap-1.5 self-start md:self-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Author New Board Paper</span>
            </button>
          </div>

          {/* Grid of Board Question Papers */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {questionPapers.length === 0 ? (
              <div className="col-span-full p-8 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl text-slate-400 text-xs">
                No question papers authored yet. Click "Author New Board Paper" to create your first question paper blueprint.
              </div>
            ) : (
              questionPapers.map(qp => {
                const totalQ = qp.sections.reduce((acc, s) => acc + s.questions.length, 0);
                return (
                  <div
                    key={qp.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-xs flex flex-col justify-between hover:border-sky-500/50 transition-all group"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 font-bold text-[11px] border border-sky-200 dark:border-sky-800">
                          {qp.classGrade} • {qp.subjectCode}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-slate-500">
                          {qp.maxMarks} Marks
                        </span>
                      </div>

                      <div>
                        <h4 className="font-extrabold text-sm text-slate-900 dark:text-white leading-snug group-hover:text-sky-600 transition-colors">
                          {qp.title}
                        </h4>
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1">
                          {qp.subject}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-2xl border border-slate-100 dark:border-slate-800">
                        <div>Sections: <strong>{qp.sections.length}</strong></div>
                        <div>Questions: <strong>{totalQ} Items</strong></div>
                        <div>Duration: <strong>{qp.durationMinutes} Min</strong></div>
                        <div>Session: <strong>{qp.academicYear}</strong></div>
                      </div>
                    </div>

                    <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => setPreviewingPaper(qp)}
                          className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer transition-all flex items-center gap-1 shadow-xs"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview & Print</span>
                        </button>
                        <button
                          onClick={() => {
                            setEditingPaperModel(qp);
                            setIsAuthoringPaperOpen(true);
                          }}
                          className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Modify Question Paper"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        onClick={() => handleDeleteQuestionPaper(qp.id)}
                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                        title="Delete Question Paper"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: TIMETABLE & SCHEDULE */}
      {activeTab === 'schedule' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-sky-500" />
                  Examination Date Sheet & Schedule: {activeExam.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Scheduled assessment dates, time slots, exam halls, invigilators, and maximum passing criteria.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => {
                    setEditingScheduleItem(null);
                    setScheduleForm({
                      classGrade: selectedClass === 'All' ? 'Grade 10' : selectedClass,
                      subject: 'Mathematics (Standard)',
                      date: new Date().toISOString().split('T')[0],
                      startTime: '09:30 AM',
                      endTime: '12:30 PM',
                      roomNumber: 'Hall 401',
                      invigilator: store.staff[0]?.name || 'Mr. Arvind Swaminathan',
                      maxMarks: 100,
                      passingMarks: 35
                    });
                    setIsAddPaperScheduleModalOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-xs cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Subject Paper</span>
                </button>

                <button
                  onClick={() => handleDeleteExam(activeExam.id)}
                  className="px-3 py-1.5 rounded-2xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Exam Series</span>
                </button>
              </div>
            </div>

            {/* Schedule Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-y border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Class</th>
                    <th className="py-3 px-3">Subject Name</th>
                    <th className="py-3 px-3">Time Slot</th>
                    <th className="py-3 px-3">Hall / Room</th>
                    <th className="py-3 px-3">Invigilator</th>
                    <th className="py-3 px-3 text-center">Max Marks</th>
                    <th className="py-3 px-3 text-center">Passing</th>
                    <th className="py-3 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-800 dark:text-slate-200 font-medium">
                  {activePapers.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 text-xs">
                        No examination papers scheduled for this exam yet. Click "Add Subject Paper" to schedule.
                      </td>
                    </tr>
                  ) : (
                    activePapers.map(item => (
                      <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-3 font-semibold text-sky-600 dark:text-sky-400 font-mono">
                          {item.date}
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                          {item.classGrade}
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          <span>{item.subject}</span>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px]">
                          {item.startTime} - {item.endTime}
                        </td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium text-[11px]">
                            {item.roomNumber}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                          {item.invigilator}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400">
                          {item.maxMarks}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-semibold text-amber-600 dark:text-amber-400">
                          {item.passingMarks}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openEditSchedule(item)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/40 cursor-pointer transition-colors"
                              title="Modify Schedule"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeletePaperSchedule(item.id)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition-colors"
                              title="Delete Schedule"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ENTER MARKS & STATUS HIGHLIGHTER */}
      {activeTab === 'marks-entry' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          {/* Controls & Filter Strip */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-3xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              {/* Class Filter */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase">Class:</span>
                <select
                  value={selectedClass}
                  onChange={e => setSelectedClass(e.target.value)}
                  className="px-3 py-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
                >
                  {availableClassOptions.map(cls => (
                    <option key={cls} value={cls}>{cls}</option>
                  ))}
                  <option value="All">All Grades</option>
                </select>
              </div>

              {/* Section Filter */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase">Section:</span>
                <select
                  value={selectedSection}
                  onChange={e => setSelectedSection(e.target.value)}
                  className="px-3 py-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
                >
                  <option value="All">All Sections (A & B)</option>
                  <option value="A">Section A</option>
                  <option value="B">Section B</option>
                </select>
              </div>

              {/* Status Highlight Filter Badges */}
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl text-xs font-bold">
                <button
                  onClick={() => setStatusFilter('all')}
                  className={`px-3 py-1 rounded-xl transition-all cursor-pointer ${
                    statusFilter === 'all' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                  }`}
                >
                  All ({calculatedResults.length})
                </button>
                <button
                  onClick={() => setStatusFilter('complete')}
                  className={`px-3 py-1 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                    statusFilter === 'complete' ? 'bg-emerald-600 text-white shadow-xs' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>🟢 Marks Updated ({stats.completeCount})</span>
                </button>
                <button
                  onClick={() => setStatusFilter('partial')}
                  className={`px-3 py-1 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                    statusFilter === 'partial' ? 'bg-amber-600 text-white shadow-xs' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>🟡 Partially Updated ({stats.partialCount})</span>
                </button>
                <button
                  onClick={() => setStatusFilter('pending')}
                  className={`px-3 py-1 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                    statusFilter === 'pending' ? 'bg-rose-600 text-white shadow-xs' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>🔴 Not Updated ({stats.pendingCount})</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">

              <button
                type="button"
                onClick={handleClearMarksForClass}
                className="px-3 py-2 rounded-2xl border border-slate-300 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 text-xs font-bold cursor-pointer transition-all"
                title="Clear entered scores for current class"
              >
                Clear Marks
              </button>

              <button
                type="button"
                onClick={() => void handleSaveAllMarks()}
                disabled={isSavingMarks}
                className="px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-black text-xs shadow-md shadow-emerald-600/20 cursor-pointer transition-all flex items-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingMarks ? 'Saving...' : 'Save & Sync Marks'}</span>
              </button>
            </div>
          </div>

          {/* Interactive Marks Gradebook Table with Highlighting */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="py-3.5 px-3 sticky left-0 bg-slate-50 dark:bg-slate-950 z-10">Scholar Details</th>
                    <th className="py-3.5 px-2 text-center">Marks Status</th>
                    {paperSubjects.map(subj => {
                      const paper = activePapers.find(p => p.subject === subj);
                      return (
                        <th key={subj} className="py-3.5 px-2 text-center min-w-[110px]">
                          <div className="font-extrabold text-slate-900 dark:text-white truncate max-w-[130px] mx-auto">
                            {subj}
                          </div>
                          <div className="text-[9px] text-slate-400 font-mono">Max: {paper?.maxMarks || 100}</div>
                        </th>
                      );
                    })}
                    <th className="py-3.5 px-3 text-center">Total</th>
                    <th className="py-3.5 px-3 text-center">Percentage</th>
                    <th className="py-3.5 px-3 text-center">Grade</th>
                    <th className="py-3.5 px-3 text-center">Class Rank</th>
                    <th className="py-3.5 px-3 text-right">Report Card</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-800 dark:text-slate-200 font-medium">
                  {filteredResults.length === 0 ? (
                    <tr>
                      <td colSpan={6 + paperSubjects.length} className="py-8 text-center text-slate-400 text-xs">
                        No students match the selected class or status filters.
                      </td>
                    </tr>
                  ) : (
                    filteredResults.map(res => {
                      const s = res.student;
                      const isComplete = res.status === 'Complete';
                      const isPartial = res.status === 'Partial';
                      const isPending = res.status === 'Pending';

                      return (
                        <tr
                          key={s.id}
                          className={`hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors ${
                            isComplete
                              ? 'bg-emerald-500/8 border-l-4 border-l-emerald-500'
                              : isPartial
                              ? 'bg-amber-500/8 border-l-4 border-l-amber-500'
                              : 'bg-rose-500/5 border-l-4 border-l-rose-400'
                          }`}
                        >
                          {/* Scholar Info */}
                          <td className="py-3 px-3 sticky left-0 bg-white/95 dark:bg-slate-900/95 z-10">
                            <div className="font-extrabold text-slate-900 dark:text-white text-xs">
                              {s.firstName} {s.lastName}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              Adm: {s.admissionNo} • Roll: {s.rollNo} • {s.classGrade}-{s.section}
                            </div>
                          </td>

                          {/* Evaluation Status Highlight Badge */}
                          <td className="py-3 px-2 text-center">
                            {isComplete ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] border border-emerald-300 dark:border-emerald-800">
                                <CheckCheck className="w-3 h-3 text-emerald-600" />
                                Updated
                              </span>
                            ) : isPartial ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-bold text-[10px] border border-amber-300 dark:border-amber-800">
                                <Clock className="w-3 h-3 text-amber-600" />
                                {res.completedCount}/{res.totalSubjects}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 font-bold text-[10px] border border-rose-300 dark:border-rose-800">
                                <AlertTriangle className="w-3 h-3 text-rose-600" />
                                Not Updated
                              </span>
                            )}
                          </td>

                          {/* Subject Marks Input Columns */}
                          {paperSubjects.map(subj => {
                            const paper = activePapers.find(p => p.subject === subj);
                            const max = paper ? paper.maxMarks : 100;
                            const pass = paper ? paper.passingMarks : 35;
                            const scored = res.entries[subj];
                            const isPassing = typeof scored === 'number' && scored >= pass;
                            const isFailing = typeof scored === 'number' && scored < pass;

                            return (
                              <td key={subj} className="py-2 px-2 text-center">
                                <input
                                  type="number"
                                  min={0}
                                  max={max}
                                  value={typeof scored === 'number' ? scored : ''}
                                  onChange={e => handleMarkChange(s.id, subj, e.target.value, max)}
                                  placeholder="—"
                                  className={`w-16 text-center py-1.5 px-1 rounded-xl border text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-sky-500 transition-all ${
                                    isFailing
                                      ? 'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                      : isPassing
                                      ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 text-slate-400'
                                  }`}
                                />
                              </td>
                            );
                          })}

                          {/* Aggregate Score */}
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-900 dark:text-white">
                            {res.totalObtained} <span className="text-[10px] text-slate-400">/ {res.totalMax}</span>
                          </td>

                          {/* Percentage */}
                          <td className="py-3 px-3 text-center font-mono font-black text-sky-600 dark:text-sky-400">
                            {res.status !== 'Pending' ? `${res.percentage}%` : '—'}
                          </td>

                          {/* Letter Grade */}
                          <td className="py-3 px-3 text-center">
                            {res.status !== 'Pending' ? (
                              <span
                                className={`px-2 py-0.5 rounded font-black text-xs ${
                                  res.overallGrade.startsWith('A')
                                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                    : res.overallGrade.startsWith('B')
                                    ? 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300'
                                    : res.overallGrade.startsWith('C')
                                    ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                                    : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {res.overallGrade}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>

                          {/* Class Rank */}
                          <td className="py-3 px-3 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                            {res.status === 'Complete' ? (
                              <span className="flex items-center justify-center gap-1">
                                {res.rank === 1 && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />}
                                #{res.rank}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>

                          {/* Preview Action */}
                          <td className="py-3 px-3 text-right">
                            <button
                              onClick={() => setSelectedStudentForReport(s)}
                              className="px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-800 text-xs font-semibold cursor-pointer transition-colors"
                            >
                              View Card
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: RESULTS GENERATOR & ANALYTICS */}
      {activeTab === 'results-generator' && (
        <div className="space-y-5 animate-in fade-in duration-150">
          {/* Analytics Overview Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-3xl shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase block">Class Pass Rate</span>
              <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono mt-1 block">
                {stats.passPercentage}%
              </span>
              <span className="text-[11px] text-slate-500 mt-0.5 block">
                {stats.completeCount} of {stats.total} scholars fully graded
              </span>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-3xl shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase block">Average Aggregate %</span>
              <span className="text-2xl font-black text-sky-600 dark:text-sky-400 font-mono mt-1 block">
                {stats.avgPercentage}%
              </span>
              <span className="text-[11px] text-slate-500 mt-0.5 block">Across all assessed subjects</span>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-3xl shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase block">Distinctions (≥85%)</span>
              <span className="text-2xl font-black text-purple-600 dark:text-purple-400 font-mono mt-1 block">
                {stats.distinctionCount} Scholars
              </span>
              <span className="text-[11px] text-slate-500 mt-0.5 block">Honors & Academic Merit list</span>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-3xl shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase block">Class Topper Rank #1</span>
              <span className="text-lg font-black text-slate-900 dark:text-white truncate mt-1 block">
                {stats.topScorer ? `${stats.topScorer.student.firstName} ${stats.topScorer.student.lastName}` : '—'}
              </span>
              <span className="text-[11px] font-bold text-amber-500 font-mono block">
                {stats.topScorer && stats.topScorer.status !== 'Pending' ? `${stats.topScorer.percentage}% (${stats.topScorer.overallGrade})` : '—'}
              </span>
            </div>
          </div>

          {/* Export & Print Banner */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-3xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
                Comprehensive Class Results Gazette & Tabulation Register
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Full tabulation register containing percentages, GPA, grades, and division classification for {selectedClass}.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {onUpdateStore && (
                <button
                  type="button"
                  onClick={() => setIsBulkPromotionModalOpen(true)}
                  className="px-3.5 py-2 rounded-2xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white font-bold text-xs cursor-pointer transition-all flex items-center gap-1.5 shadow-sm shadow-sky-600/20"
                  title={`Promote students of ${selectedClass} to the next academic grade based on exam results`}
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>Bulk Promote Class ({selectedClass})</span>
                </button>
              )}

              <button
                onClick={handleExportCsv}
                className="px-3.5 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer transition-all flex items-center gap-1.5 shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV Gazette</span>
              </button>

              <button
                onClick={() => setIsClassResultsPrintModalOpen(true)}
                className="px-3.5 py-2 rounded-2xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs cursor-pointer transition-all flex items-center gap-1.5 shadow-sm"
                title="Open multi-page print preview with Principal and Class Teacher signature blocks"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Official Gazette (Multi-Page PDF)</span>
              </button>
            </div>
          </div>

          {/* Tabulated Results Gazette Table */}
          <div ref={gazetteRef} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="py-3 px-3">Rank</th>
                    <th className="py-3 px-3">Roll No</th>
                    <th className="py-3 px-3">Admission ID</th>
                    <th className="py-3 px-3">Scholar Full Name</th>
                    <th className="py-3 px-3">Class & Sec</th>
                    <th className="py-3 px-3 text-center">Total Scored</th>
                    <th className="py-3 px-3 text-center">Percentage</th>
                    <th className="py-3 px-3 text-center">GPA</th>
                    <th className="py-3 px-3 text-center">Grade</th>
                    <th className="py-3 px-3 text-center">Division Status</th>
                    <th className="py-3 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-800 dark:text-slate-200 font-medium">
                  {calculatedResults.map(res => {
                    const s = res.student;
                    return (
                      <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-3 font-mono font-extrabold text-slate-900 dark:text-white">
                          #{res.rank}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-slate-600 dark:text-slate-400">
                          {s.rollNo}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-500">
                          {s.admissionNo}
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                          {s.firstName} {s.lastName}
                        </td>
                        <td className="py-3 px-3">
                          {s.classGrade}-{s.section}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold">
                          {res.totalObtained} / {res.totalMax}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-black text-sky-600 dark:text-sky-400">
                          {res.status !== 'Pending' ? `${res.percentage}%` : '—'}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-bold text-slate-700 dark:text-slate-300">
                          {res.status !== 'Pending' ? res.gpa : '—'}
                        </td>
                        <td className="py-3 px-3 text-center">
                          {res.status !== 'Pending' ? (
                            <span className="px-2 py-0.5 rounded font-black text-xs bg-slate-100 dark:bg-slate-800">
                              {res.overallGrade}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${
                              res.resultState === 'Distinction'
                                ? 'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300'
                                : res.resultState === 'First Class' || res.resultState === 'Passed'
                                ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                : res.resultState === 'Needs Improvement'
                                ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                                : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {res.resultState}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            onClick={() => setSelectedStudentForReport(s)}
                            className="px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-800 text-xs font-semibold cursor-pointer"
                          >
                            Report Card
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: STUDENT ACADEMIC PROGRESS REPORT CARDS */}
      {activeTab === 'report-cards' && (
        <div className="space-y-4 animate-in fade-in duration-150">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-3xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-500" />
                Student Academic Report Cards Generator & Auto-Sync
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                All report cards automatically synchronize with latest gradebook entries, recalculating ranks, aggregate percentages, and official pass status.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => window.print()}
                className="px-3.5 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-bold text-xs border border-slate-300 dark:border-slate-700 cursor-pointer transition-all flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                <span>Print All Marksheets</span>
              </button>
            </div>
          </div>

          {/* Quick Filter Bar */}
          <div className="flex items-center justify-between gap-3 flex-wrap bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 rounded-3xl shadow-xs">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500">Filter By Status:</span>
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl text-xs font-bold">
                <button
                  onClick={() => setStatusFilter('all')}
                  className={`px-3 py-1 rounded-xl transition-all cursor-pointer ${
                    statusFilter === 'all' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs' : 'text-slate-500'
                  }`}
                >
                  All ({calculatedResults.length})
                </button>
                <button
                  onClick={() => setStatusFilter('complete')}
                  className={`px-3 py-1 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                    statusFilter === 'complete' ? 'bg-emerald-600 text-white shadow-xs' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Ready ({stats.completeCount})</span>
                </button>
                <button
                  onClick={() => setStatusFilter('pending')}
                  className={`px-3 py-1 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                    statusFilter === 'pending' ? 'bg-amber-600 text-white shadow-xs' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Pending ({stats.pendingCount + stats.partialCount})</span>
                </button>
                <button
                  onClick={() => setStatusFilter('distinction')}
                  className={`px-3 py-1 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                    statusFilter === 'distinction' ? 'bg-purple-600 text-white shadow-xs' : 'text-purple-600 dark:text-purple-400'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" />
                  <span>Distinction</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search scholar or admission no..."
                className="px-3 py-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {/* Student Report Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredResults.map(res => {
              const s = res.student;
              const isComplete = res.status === 'Complete';

              return (
                <div
                  key={s.id}
                  className={`bg-white dark:bg-slate-900 border rounded-3xl p-5 shadow-xs flex flex-col justify-between hover:border-sky-500/50 transition-all ${
                    isComplete
                      ? 'border-slate-200 dark:border-slate-800'
                      : 'border-amber-300/60 dark:border-amber-700/40 bg-amber-500/5'
                  }`}
                >
                  <div>
                    {/* Card Top Strip */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div>
                        <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">
                          {s.firstName} {s.lastName}
                        </h4>
                        <span className="text-[11px] text-slate-400 font-mono">
                          {s.admissionNo} • Roll: {s.rollNo}
                        </span>
                      </div>

                      {isComplete ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-black text-xs">
                          {res.percentage}% ({res.overallGrade})
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-bold text-[10px]">
                          Pending Grading
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div>Class: <strong>{s.classGrade} - {s.section}</strong></div>
                      <div className="text-right">Rank: <strong>#{res.rank}</strong></div>
                      <div>Total Scored: <strong>{res.totalObtained} / {res.totalMax}</strong></div>
                      <div className="text-right font-bold text-sky-600">GPA: {res.gpa} / 10</div>
                    </div>

                    {/* Progress Score Bar */}
                    <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden mt-3">
                      <div
                        className={`h-full transition-all duration-300 ${
                          res.percentage >= 85
                            ? 'bg-emerald-500'
                            : res.percentage >= 60
                            ? 'bg-sky-500'
                            : res.percentage >= 35
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                        }`}
                        style={{ width: `${Math.min(100, res.percentage)}%` }}
                      />
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-400 font-medium">
                      Status: <strong className="text-slate-700 dark:text-slate-200">{res.resultState}</strong>
                    </span>

                    <button
                      onClick={() => setSelectedStudentForReport(s)}
                      className="px-3.5 py-1.5 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-xs cursor-pointer transition-all flex items-center gap-1.5"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>Generate Report Card</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODAL: FULL PRINTABLE & PDF ACADEMIC PROGRESS REPORT CARD */}
      {selectedStudentForReport && activeResultForSelectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md print:static print:p-0 print:bg-white print:overflow-visible">
          <div
            ref={reportCardRef}
            id="printable-report-card"
            className="bg-white text-slate-900 rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl p-7 print:m-0 print:p-6 print:border-none print:shadow-none print:max-w-none print:w-full print:max-h-none border border-slate-200"
            style={{ fontFamily: activeFontFamilyCss }}
          >
            {/* Top School Header */}
            <div className="text-center border-b-2 pb-4 mb-4" style={{ borderColor: store.profile.primaryColor || '#0ea5e9' }}>
              <div className="flex items-center justify-center gap-3 mb-2">
                <div className="w-12 h-12 rounded-xl p-1 flex items-center justify-center overflow-hidden">
                  {store.profile.logoUrl ? (
                    <img src={store.profile.logoUrl} alt="Logo" className="w-full h-full object-contain" />
                  ) : (
                    <TeqverseLogo variant="normal" size="sm" showTagline={false} />
                  )}
                </div>
                <div className="text-left">
                  <h2 className="text-2xl font-black tracking-tight text-slate-950" style={{ color: store.profile.primaryColor || '#0ea5e9' }}>
                    {store.profile.name}
                  </h2>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {store.profile.address}, {store.profile.city} • Affiliation: {store.profile.affiliationNo} ({store.profile.board})
                  </p>
                </div>
              </div>

              <div
                className="inline-block px-5 py-1 text-white rounded-full font-black text-xs uppercase tracking-wider shadow-sm"
                style={{ backgroundColor: store.profile.primaryColor || '#0ea5e9' }}
              >
                Comprehensive Academic Progress Report • Session {store.profile.academicYear}
              </div>
            </div>

            {/* Student Bio Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs mb-4 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              <div>
                <span className="text-slate-500 text-[10px] uppercase font-bold block">Scholar Name</span>
                <span className="font-black text-sm text-slate-900">
                  {selectedStudentForReport.firstName} {selectedStudentForReport.lastName}
                </span>
              </div>
              <div>
                <span className="text-slate-500 text-[10px] uppercase font-bold block">Admission ID</span>
                <span className="font-mono font-bold text-slate-900">{selectedStudentForReport.admissionNo}</span>
              </div>
              <div>
                <span className="text-slate-500 text-[10px] uppercase font-bold block">Class & Section</span>
                <span className="font-bold text-slate-900">
                  {selectedStudentForReport.classGrade} - {selectedStudentForReport.section} (Roll #{selectedStudentForReport.rollNo})
                </span>
              </div>
              <div>
                <span className="text-slate-500 text-[10px] uppercase font-bold block">Class Rank</span>
                <span className="font-black text-sky-700 font-mono">#{activeResultForSelectedStudent.rank} of {classStudents.length}</span>
              </div>
            </div>

            {/* Marks & Subject Breakdown Table */}
            <table className="w-full text-xs text-left border border-slate-300 mb-4 rounded-xl overflow-hidden">
              <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                <tr className="border-b border-slate-300">
                  <th className="py-2.5 px-3">Subject Assessment</th>
                  <th className="py-2.5 px-3 text-center">Max</th>
                  <th className="py-2.5 px-3 text-center">Pass</th>
                  <th className="py-2.5 px-3 text-center">Scored</th>
                  <th className="py-2.5 px-3 text-center">Grade</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paperSubjects.map(subj => {
                  const paper = activePapers.find(p => p.subject === subj);
                  const max = paper ? paper.maxMarks : 100;
                  const pass = paper ? paper.passingMarks : 35;
                  const scored = activeResultForSelectedStudent.entries[subj] ?? 0;
                  const perc = (scored / max) * 100;
                  const { grade } = computeGrade(perc);
                  const isPass = scored >= pass;

                  return (
                    <tr key={subj} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-semibold text-slate-800">{subj}</td>
                      <td className="py-2 px-3 text-center font-mono text-slate-500">{max}</td>
                      <td className="py-2 px-3 text-center font-mono text-slate-500">{pass}</td>
                      <td className="py-2 px-3 text-center font-mono font-black text-slate-900">{scored}</td>
                      <td className="py-2 px-3 text-center font-bold text-sky-700">{grade}</td>
                      <td className="py-2 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${isPass ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                          {isPass ? 'PASSED' : 'COMPARTMENT'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-100 font-bold border-t-2 border-slate-300 text-slate-900">
                  <td className="py-2.5 px-3 uppercase text-xs">Grand Aggregate Total</td>
                  <td className="py-2.5 px-3 text-center font-mono">{activeResultForSelectedStudent.totalMax}</td>
                  <td className="py-2.5 px-3 text-center font-mono">—</td>
                  <td className="py-2.5 px-3 text-center font-mono font-black text-sm" style={{ color: store.profile.primaryColor || '#0ea5e9' }}>
                    {activeResultForSelectedStudent.totalObtained}
                  </td>
                  <td className="py-2.5 px-3 text-center font-black text-emerald-700">
                    {activeResultForSelectedStudent.overallGrade}
                  </td>
                  <td className="py-2.5 px-3 text-center font-black text-emerald-700">
                    {activeResultForSelectedStudent.percentage}% ({activeResultForSelectedStudent.resultState})
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Teacher Remarks Box */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl mb-5 text-xs text-slate-700">
              <span className="font-bold block mb-1 text-slate-900">Class Teacher Scholastic Evaluation & Mentorship Remarks:</span>
              <p className="italic text-slate-600">
                {customRemarks[selectedStudentForReport.id] ||
                  `"Exhibits exemplary dedication and conceptual mastery in ${paperSubjects[0] || 'academics'}. Highly recommended for academic honors and inter-school science Olympiad."`}
              </p>
            </div>

            {/* Official Signatures Strip */}
            <div className="flex items-center justify-between pt-6 text-xs text-slate-700">
              <div className="text-center">
                <div className="w-32 border-b border-slate-500 mb-1" />
                <span className="font-semibold text-[11px]">Class Teacher Signature</span>
              </div>
              <div className="text-center">
                <div className="w-32 border-b border-slate-500 mb-1" />
                <span className="font-semibold text-[11px]">Parent / Guardian Signature</span>
              </div>
              <div className="text-center">
                <div className="w-32 border-b border-slate-500 mb-1" />
                <span className="font-bold text-[11px] text-slate-900">Principal Office Seal</span>
              </div>
            </div>

            {/* Action Bar */}
            <div className="flex items-center justify-end gap-2 pt-6 mt-4 border-t border-slate-200 print:hidden">
              <button
                onClick={() => handleDownloadPdf(false)}
                disabled={isExportingPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer transition-all shadow-sm"
              >
                {isExportingPdf ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating PDF...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Download PDF (jsPDF)</span>
                  </>
                )}
              </button>
              <button
                onClick={() => handleDownloadPdf(true)}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Direct Print (jsPDF)</span>
              </button>
              <button
                onClick={() => setSelectedStudentForReport(null)}
                className="px-4 py-2 rounded-2xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD / CREATE EXAM SERIES MODAL */}
      {isAddExamModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <Calendar className="w-4 h-4 text-sky-500" />
                Create Examination Series / Term
              </h3>
              <button
                onClick={() => setIsAddExamModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateExam} className="space-y-3.5 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-slate-700 dark:text-slate-300">Exam Title / Assessment Name</label>
                <input
                  type="text"
                  required
                  value={newExamForm.name}
                  onChange={e => setNewExamForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. CBSE Annual Board Examination 2026"
                  className="w-full px-3.5 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Start Date</label>
                  <input
                    type="date"
                    required
                    value={newExamForm.startDate}
                    onChange={e => setNewExamForm(p => ({ ...p, startDate: e.target.value }))}
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">End Date</label>
                  <input
                    type="date"
                    required
                    value={newExamForm.endDate}
                    onChange={e => setNewExamForm(p => ({ ...p, endDate: e.target.value }))}
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Academic Session</label>
                  <input
                    type="text"
                    value={newExamForm.academicYear}
                    onChange={e => setNewExamForm(p => ({ ...p, academicYear: e.target.value }))}
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Status</label>
                  <select
                    value={newExamForm.status}
                    onChange={e => setNewExamForm(p => ({ ...p, status: e.target.value as any }))}
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
                  >
                    <option value="Upcoming">Upcoming</option>
                    <option value="Ongoing">Ongoing</option>
                    <option value="Completed">Completed</option>
                    <option value="Published">Published</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddExamModalOpen(false)}
                  className="px-4 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingExam}
                  className="px-5 py-2 rounded-2xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold cursor-pointer transition-all shadow-md shadow-sky-600/20"
                >
                  {isSavingExam ? 'Creating...' : 'Create Series'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT PAPER SCHEDULE MODAL */}
      {isAddPaperScheduleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-sky-500" />
                {editingScheduleItem ? 'Modify Paper Schedule' : 'Schedule New Exam Paper'}
              </h3>
              <button
                onClick={() => {
                  setIsAddPaperScheduleModalOpen(false);
                  setEditingScheduleItem(null);
                }}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePaperSchedule} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Target Class</label>
                  <select
                    value={scheduleForm.classGrade}
                    onChange={e => setScheduleForm(p => ({ ...p, classGrade: e.target.value }))}
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-bold focus:outline-none"
                  >
                    {availableClassOptions.map(cls => (
                      <option key={cls} value={cls}>{cls}</option>
                    ))}
                    <option value="All">All Grades</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Subject Name</label>
                  <input
                    type="text"
                    required
                    value={scheduleForm.subject}
                    onChange={e => setScheduleForm(p => ({ ...p, subject: e.target.value }))}
                    placeholder="e.g. Mathematics (Standard)"
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-semibold focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Exam Date</label>
                  <input
                    type="date"
                    required
                    value={scheduleForm.date}
                    onChange={e => setScheduleForm(p => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Start Time</label>
                  <input
                    type="text"
                    value={scheduleForm.startTime}
                    onChange={e => setScheduleForm(p => ({ ...p, startTime: e.target.value }))}
                    placeholder="09:30 AM"
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">End Time</label>
                  <input
                    type="text"
                    value={scheduleForm.endTime}
                    onChange={e => setScheduleForm(p => ({ ...p, endTime: e.target.value }))}
                    placeholder="12:30 PM"
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Hall / Room</label>
                  <input
                    type="text"
                    value={scheduleForm.roomNumber}
                    onChange={e => setScheduleForm(p => ({ ...p, roomNumber: e.target.value }))}
                    placeholder="Hall 401"
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Invigilator Staff</label>
                  <input
                    type="text"
                    value={scheduleForm.invigilator}
                    onChange={e => setScheduleForm(p => ({ ...p, invigilator: e.target.value }))}
                    placeholder="Mr. Arvind Swaminathan"
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Maximum Marks</label>
                  <input
                    type="number"
                    min={10}
                    max={500}
                    required
                    value={scheduleForm.maxMarks}
                    onChange={e => setScheduleForm(p => ({ ...p, maxMarks: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-700 dark:text-slate-300">Passing Marks</label>
                  <input
                    type="number"
                    min={1}
                    max={scheduleForm.maxMarks}
                    required
                    value={scheduleForm.passingMarks}
                    onChange={e => setScheduleForm(p => ({ ...p, passingMarks: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddPaperScheduleModalOpen(false);
                    setEditingScheduleItem(null);
                  }}
                  className="px-4 py-2 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer transition-all shadow-md shadow-sky-600/20"
                >
                  {editingScheduleItem ? 'Save Changes' : 'Add Paper to Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: AUTHOR / EDIT BOARD QUESTION PAPER */}
      {isAuthoringPaperOpen && (
        <BoardPaperEditorModal
          paper={editingPaperModel}
          onSave={handleSaveQuestionPaper}
          onClose={() => {
            setIsAuthoringPaperOpen(false);
            setEditingPaperModel(null);
          }}
          academicYear={store.profile.academicYear}
        />
      )}

      {/* MODAL: PREVIEW & PRINT BOARD QUESTION PAPER */}
      {previewingPaper && (
        <BoardPaperPreviewModal
          paper={previewingPaper}
          profile={store.profile}
          onClose={() => setPreviewingPaper(null)}
        />
      )}

      {/* MODAL: MULTI-PAGE CLASS RESULTS GAZETTE PRINT & EXPORT */}
      <ClassResultsPrintModal
        isOpen={isClassResultsPrintModalOpen}
        onClose={() => setIsClassResultsPrintModalOpen(false)}
        store={store}
        examTitle={activeExam.name}
        academicYear={activeExam.academicYear || store.profile.academicYear}
        classGrade={selectedClass}
        section={selectedSection}
        subjects={paperSubjects}
        paperMaxMarks={paperMaxMarksMap}
        results={calculatedResults}
        stats={stats}
      />

      {/* MODAL: BULK PROMOTE STUDENTS FROM EXAM RESULTS */}
      {onUpdateStore && isBulkPromotionModalOpen && (
        <BulkStudentPromotionModal
          isOpen={isBulkPromotionModalOpen}
          onClose={() => setIsBulkPromotionModalOpen(false)}
          store={store}
          onUpdateStore={onUpdateStore}
          initialSourceClass={selectedClass !== 'All' ? selectedClass : 'Grade 10'}
          initialSourceSection={selectedSection !== 'All' ? selectedSection : 'All'}
          examResults={examResultsSummary}
        />
      )}
    </div>
  );
};
