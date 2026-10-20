import React, { useState, useMemo } from 'react';
import {
  GraduationCap,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Search,
  CheckSquare,
  Square,
  Sliders,
  Sparkles,
  X,
  History,
  FileCheck,
  Users,
  ShieldCheck,
  ChevronRight,
  Filter,
  Check
} from 'lucide-react';
import { PromotionHistoryRecord, SchoolStoreData, Student, StudentStatus } from '../types';

interface BulkPromotionModalProps {
  store: SchoolStoreData;
  onClose: () => void;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

type StudentPromotionAction = 'Promote' | 'Retain' | 'TC' | 'Graduate';

export const BulkPromotionModal: React.FC<BulkPromotionModalProps> = ({
  store,
  onClose,
  onUpdateStore
}) => {
  const [activeTab, setActiveTab] = useState<'promote' | 'history'>('promote');

  // Available classes in system
  const availableClasses = useMemo(() => {
    if (store.classes && store.classes.length > 0) {
      return store.classes.map(c => c.name);
    }
    return ['Nursery', 'LKG', 'UKG', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5'];
  }, [store.classes]);

  // Form selections
  const [sourceClass, setSourceClass] = useState<string>(availableClasses[0] || 'Nursery');
  const [sourceSection, setSourceSection] = useState<string>('All');
  
  // Compute default next class in progression
  const computeNextClass = (current: string): string => {
    const idx = availableClasses.indexOf(current);
    if (idx !== -1 && idx < availableClasses.length - 1) {
      return availableClasses[idx + 1];
    }
    if (current === 'Grade 5' || current === 'Class 5' || current === '5th Class') {
      return 'Graduated (Primary Completed)';
    }
    return 'Graduated (Alumni)';
  };

  const [targetClass, setTargetClass] = useState<string>(() => computeNextClass(availableClasses[0] || 'Nursery'));
  
  // Compute next academic year e.g. 2026-2027 -> 2027-2028
  const currentAcademicYear = store.profile.academicYear || '2026-2027';
  const computeNextYear = (yearStr: string) => {
    const parts = yearStr.split('-');
    if (parts.length === 2 && !isNaN(Number(parts[0])) && !isNaN(Number(parts[1]))) {
      return `${Number(parts[0]) + 1}-${Number(parts[1]) + 1}`;
    }
    return '2027-2028';
  };

  const [targetAcademicYear, setTargetAcademicYear] = useState<string>(() => computeNextYear(currentAcademicYear));
  const [targetSectionOption, setTargetSectionOption] = useState<'same' | 'A' | 'B' | 'C'>('same');
  const [autoReindexRollNos, setAutoReindexRollNos] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Per-student selection & action map
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [studentActionOverrides, setStudentActionOverrides] = useState<Record<string, StudentPromotionAction>>({});
  const [studentSectionOverrides, setStudentSectionOverrides] = useState<Record<string, string>>({});

  // Filter students matching source class and section
  const eligibleStudents = useMemo(() => {
    return store.students.filter(s => {
      const matchClass = s.classGrade === sourceClass;
      const matchSec = sourceSection === 'All' || s.section === sourceSection;
      const matchStatus = s.status === 'Active';
      return matchClass && matchSec && matchStatus;
    });
  }, [store.students, sourceClass, sourceSection]);

  // Initial selection when source class changes
  React.useEffect(() => {
    const allIds = new Set(eligibleStudents.map(s => s.id));
    setSelectedStudentIds(allIds);
    setTargetClass(computeNextClass(sourceClass));
    setStudentActionOverrides({});
    setStudentSectionOverrides({});
  }, [sourceClass, sourceSection, eligibleStudents.length]);

  // Filtered by search query for display
  const displayedStudents = useMemo(() => {
    if (!searchQuery.trim()) return eligibleStudents;
    const q = searchQuery.toLowerCase();
    return eligibleStudents.filter(s =>
      `${s.firstName} ${s.lastName} ${s.admissionNo} ${s.rollNo} ${s.section}`
        .toLowerCase()
        .includes(q)
    );
  }, [eligibleStudents, searchQuery]);

  // Toggle selection
  const toggleStudentSelection = (id: string) => {
    const next = new Set(selectedStudentIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedStudentIds(next);
  };

  const selectAll = () => {
    setSelectedStudentIds(new Set(eligibleStudents.map(s => s.id)));
  };

  const deselectAll = () => {
    setSelectedStudentIds(new Set());
  };

  // Bulk Action Helpers
  const setBulkActionForSelected = (action: StudentPromotionAction) => {
    const updated = { ...studentActionOverrides };
    selectedStudentIds.forEach(id => {
      updated[id] = action;
    });
    setStudentActionOverrides(updated);
  };

  // Summary counts
  const summary = useMemo(() => {
    let promoteCount = 0;
    let retainCount = 0;
    let tcCount = 0;
    let graduateCount = 0;

    selectedStudentIds.forEach(id => {
      const act = studentActionOverrides[id] || (targetClass.includes('Graduated') ? 'Graduate' : 'Promote');
      if (act === 'Promote') promoteCount++;
      else if (act === 'Retain') retainCount++;
      else if (act === 'TC') tcCount++;
      else if (act === 'Graduate') graduateCount++;
    });

    return {
      totalSelected: selectedStudentIds.size,
      promoteCount,
      retainCount,
      tcCount,
      graduateCount,
      unselected: eligibleStudents.length - selectedStudentIds.size
    };
  }, [selectedStudentIds, studentActionOverrides, targetClass, eligibleStudents.length]);

  // Execution Handler
  const handleExecutePromotion = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedStudentIds.size === 0) {
      alert('Please select at least one student to promote.');
      return;
    }

    const confirmMsg = `Are you sure you want to execute bulk promotion for ${selectedStudentIds.size} student(s) from ${sourceClass} to ${targetClass} for Academic Year ${targetAcademicYear}?`;
    if (!window.confirm(confirmMsg)) return;

    const promotionDate = new Date().toISOString().split('T')[0];
    const createdHistory: PromotionHistoryRecord[] = [];

    // Sort students alphabetically for sequential roll numbers if requested
    const selectedSortedList = eligibleStudents
      .filter(s => selectedStudentIds.has(s.id))
      .sort((a, b) => `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`));

    const rollNoMap: Record<string, string> = {};
    if (autoReindexRollNos) {
      selectedSortedList.forEach((s, idx) => {
        rollNoMap[s.id] = String(idx + 1).padStart(2, '0');
      });
    }

    onUpdateStore(prev => {
      const updatedStudents = prev.students.map(student => {
        if (!selectedStudentIds.has(student.id)) return student;

        const action = studentActionOverrides[student.id] || (targetClass.includes('Graduated') ? 'Graduate' : 'Promote');
        const assignedSection = studentSectionOverrides[student.id] || (targetSectionOption === 'same' ? student.section : targetSectionOption);
        const newRollNo = autoReindexRollNos ? (rollNoMap[student.id] || student.rollNo) : student.rollNo;

        let nextClass = student.classGrade;
        let nextStatus: StudentStatus = 'Active';

        if (action === 'Promote') {
          nextClass = targetClass.includes('Graduated') ? student.classGrade : targetClass;
          nextStatus = targetClass.includes('Graduated') ? 'Graduated' : 'Active';
        } else if (action === 'Retain') {
          nextClass = student.classGrade;
          nextStatus = 'Active';
        } else if (action === 'TC') {
          nextStatus = 'TC Issued';
        } else if (action === 'Graduate') {
          nextStatus = 'Graduated';
        }

        // Record history
        createdHistory.push({
          id: `prom-${Date.now()}-${student.id}`,
          studentId: student.id,
          studentName: `${student.firstName} ${student.lastName}`,
          admissionNo: student.admissionNo,
          fromClass: student.classGrade,
          fromSection: student.section,
          toClass: nextClass,
          toSection: assignedSection,
          fromAcademicYear: student.academicYear || currentAcademicYear,
          toAcademicYear: targetAcademicYear,
          action: action === 'Promote' ? 'Promoted' : action === 'Retain' ? 'Retained' : action === 'TC' ? 'TC Issued' : 'Graduated',
          promotedDate: promotionDate,
          promotedBy: 'Super Admin (Registrar)',
          remarks: `Bulk roll-forward to Academic Year ${targetAcademicYear}`
        });

        return {
          ...student,
          classGrade: nextClass,
          section: assignedSection,
          rollNo: newRollNo,
          academicYear: targetAcademicYear,
          status: nextStatus
        };
      });

      return {
        ...prev,
        students: updatedStudents,
        promotionHistory: [...createdHistory, ...(prev.promotionHistory || [])]
      };
    });

    alert(`Successfully processed academic promotion for ${selectedStudentIds.size} scholars!`);
    onClose();
  };

  const historyRecords = store.promotionHistory || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-5xl max-h-[94vh] overflow-hidden shadow-2xl flex flex-col">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-500">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-900 dark:text-white font-['Outfit']">
                  Bulk Student Promotion & Academic Roll-Forward
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold border border-emerald-500/30">
                  Year-End Automation
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Move selected students to the next grade level, update sections, assign roll numbers, and advance the academic year.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Tabs */}
            <div className="flex p-1 bg-slate-200 dark:bg-slate-800 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveTab('promote')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  activeTab === 'promote'
                    ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Promote Roster
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'history'
                    ? 'bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Promotion Log ({historyRecords.length})</span>
              </button>
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        {activeTab === 'promote' ? (
          <form onSubmit={handleExecutePromotion} className="flex-1 overflow-y-auto p-6 space-y-5 flex flex-col justify-between">
            {/* Promotion Rule Configuration Bar */}
            <div className="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/50 space-y-3.5">
              <div className="flex items-center gap-2 text-sky-900 dark:text-sky-200 text-xs font-bold">
                <Sliders className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Step 1: Configure Source & Destination Grade Pathway</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {/* 1. Source Class */}
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Source Class (Current) *
                  </label>
                  <select
                    value={sourceClass}
                    onChange={e => setSourceClass(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
                  >
                    {availableClasses.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 2. Source Section */}
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Source Section
                  </label>
                  <select
                    value={sourceSection}
                    onChange={e => setSourceSection(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-semibold text-slate-900 dark:text-white outline-none cursor-pointer"
                  >
                    <option value="All">All Sections</option>
                    <option value="A">Section A</option>
                    <option value="B">Section B</option>
                    <option value="C">Section C</option>
                  </select>
                </div>

                {/* 3. Destination Target Class */}
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Promoted Target Class *
                  </label>
                  <select
                    value={targetClass}
                    onChange={e => setTargetClass(e.target.value)}
                    className="w-full bg-white dark:bg-slate-900 border border-sky-400 dark:border-sky-600 rounded-xl px-3 py-2 font-black text-sky-700 dark:text-sky-300 outline-none cursor-pointer shadow-xs"
                  >
                    {availableClasses.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value="Graduated (Primary Completed)">Graduated (Primary Completed)</option>
                    <option value="Graduated (Alumni)">Graduated (Alumni)</option>
                  </select>
                </div>

                {/* 4. Target Academic Year */}
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Target Academic Year *
                  </label>
                  <input
                    type="text"
                    required
                    value={targetAcademicYear}
                    onChange={e => setTargetAcademicYear(e.target.value)}
                    placeholder="e.g. 2027-2028"
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 dark:text-white outline-none"
                  />
                </div>
              </div>

              {/* Advanced Options */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-sky-200/60 dark:border-sky-900/40 text-xs">
                <div className="flex items-center gap-4 flex-wrap">
                  <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={autoReindexRollNos}
                      onChange={e => setAutoReindexRollNos(e.target.checked)}
                      className="rounded border-slate-400 text-sky-600 w-4 h-4"
                    />
                    <span>Auto-Generate Sequential Roll Numbers (01, 02, 03...)</span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Section Allocation:</span>
                    <select
                      value={targetSectionOption}
                      onChange={e => setTargetSectionOption(e.target.value as any)}
                      className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 font-medium text-xs outline-none"
                    >
                      <option value="same">Keep Existing Section</option>
                      <option value="A">Assign to Section A</option>
                      <option value="B">Assign to Section B</option>
                      <option value="C">Assign to Section C</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <span>Pathway:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{sourceClass} ({currentAcademicYear})</span>
                  <ArrowRight className="w-3.5 h-3.5 text-sky-500" />
                  <span className="font-bold text-sky-600 dark:text-sky-400">{targetClass} ({targetAcademicYear})</span>
                </div>
              </div>
            </div>

            {/* Step 2: Student Selection & Action Controls */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-wider">
                    Step 2: Select Scholars & Review Individual Promotion Status
                  </h4>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10.5px] font-bold">
                    {eligibleStudents.length} Eligible
                  </span>
                </div>

                {/* Bulk Actions for Selected */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="relative w-48">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Filter student list..."
                      className="w-full pl-8 pr-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={selectAll}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={deselectAll}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    Deselect
                  </button>

                  <div className="h-4 w-px bg-slate-300 dark:bg-slate-700 mx-1" />

                  <button
                    type="button"
                    onClick={() => setBulkActionForSelected('Promote')}
                    className="px-2 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[10.5px] font-bold cursor-pointer hover:bg-emerald-200"
                    title="Mark selected as Promoted"
                  >
                    Promote All Selected
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkActionForSelected('Retain')}
                    className="px-2 py-1 rounded-lg bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10.5px] font-bold cursor-pointer hover:bg-amber-200"
                    title="Mark selected to Repeat Grade"
                  >
                    Retain Selected
                  </button>
                </div>
              </div>

              {/* Student Table */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs max-h-[320px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950/80 text-slate-600 dark:text-slate-400 font-bold uppercase text-[10px] sticky top-0 z-10 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="px-3 py-2.5 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={selectedStudentIds.size === eligibleStudents.length && eligibleStudents.length > 0}
                          onChange={() => (selectedStudentIds.size === eligibleStudents.length ? deselectAll() : selectAll())}
                          className="rounded border-slate-400 text-sky-600 w-4 h-4 cursor-pointer"
                        />
                      </th>
                      <th className="px-3 py-2.5">Admission No</th>
                      <th className="px-3 py-2.5">Student Name</th>
                      <th className="px-3 py-2.5">Current Grade & Sec</th>
                      <th className="px-3 py-2.5">Roll No</th>
                      <th className="px-3 py-2.5">Promoted Target</th>
                      <th className="px-3 py-2.5 text-right">Promotion Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {displayedStudents.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                          No eligible active students found in {sourceClass} {sourceSection !== 'All' ? `Section ${sourceSection}` : ''}.
                        </td>
                      </tr>
                    ) : (
                      displayedStudents.map(student => {
                        const isSelected = selectedStudentIds.has(student.id);
                        const currentAction = studentActionOverrides[student.id] || (targetClass.includes('Graduated') ? 'Graduate' : 'Promote');
                        const assignedSec = studentSectionOverrides[student.id] || (targetSectionOption === 'same' ? student.section : targetSectionOption);

                        return (
                          <tr
                            key={student.id}
                            className={`transition-colors ${
                              isSelected
                                ? 'bg-sky-50/50 dark:bg-sky-950/20 hover:bg-sky-50 dark:hover:bg-sky-950/40'
                                : 'opacity-60 hover:opacity-100 hover:bg-slate-50 dark:hover:bg-slate-800/30'
                            }`}
                          >
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleStudentSelection(student.id)}
                                className="rounded border-slate-400 text-sky-600 w-4 h-4 cursor-pointer"
                              />
                            </td>
                            <td className="px-3 py-2 font-mono font-bold text-slate-700 dark:text-slate-300">
                              {student.admissionNo}
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {student.firstName} {student.lastName}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                Parent: {student.fatherName || student.motherName || 'Guardian'}
                              </div>
                            </td>
                            <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">
                              {student.classGrade} - {student.section}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-500">
                              {student.rollNo || '-'}
                            </td>
                            <td className="px-3 py-2 font-bold text-sky-600 dark:text-sky-400">
                              {currentAction === 'Promote' ? `${targetClass} - Sec ${assignedSec}` : currentAction === 'Retain' ? `${student.classGrade} - Sec ${student.section} (Repeats)` : currentAction}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <select
                                value={currentAction}
                                onChange={e => {
                                  setStudentActionOverrides(prev => ({
                                    ...prev,
                                    [student.id]: e.target.value as StudentPromotionAction
                                  }));
                                }}
                                disabled={!isSelected}
                                className={`text-[11px] font-bold rounded-lg px-2 py-1 outline-none border cursor-pointer ${
                                  currentAction === 'Promote'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-300'
                                    : currentAction === 'Retain'
                                    ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950 dark:text-amber-300'
                                    : 'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-950 dark:text-rose-300'
                                }`}
                              >
                                <option value="Promote">Promote to Next Grade</option>
                                <option value="Retain">Retain in Same Grade</option>
                                <option value="TC">Issue TC / Left School</option>
                                <option value="Graduate">Mark as Graduated</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Promotion Summary Stats & Execution Footer */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-xs flex-wrap">
                <span className="font-bold text-slate-700 dark:text-slate-300">
                  Summary:
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold">
                  {summary.promoteCount} Promoted to {targetClass}
                </span>
                {summary.retainCount > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold">
                    {summary.retainCount} Retained
                  </span>
                )}
                {summary.tcCount > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 font-bold">
                    {summary.tcCount} TC Issued
                  </span>
                )}
                {summary.graduateCount > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300 font-bold">
                    {summary.graduateCount} Graduated
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={selectedStudentIds.size === 0}
                  className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black text-xs cursor-pointer shadow-lg shadow-emerald-600/30 transition-all flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Execute Bulk Promotion ({selectedStudentIds.size} Scholars)</span>
                </button>
              </div>
            </div>
          </form>
        ) : (
          /* TAB 2: PROMOTION AUDIT HISTORY */
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                Institutional Academic Promotion Records & Audit Trail
              </h4>
              <span className="text-xs text-slate-500">
                Total Executed Transitions: {historyRecords.length}
              </span>
            </div>

            {historyRecords.length === 0 ? (
              <div className="text-center py-12 bg-slate-50 dark:bg-slate-950/40 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 space-y-2">
                <div className="w-10 h-10 rounded-full bg-sky-500/10 text-sky-500 flex items-center justify-center mx-auto">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm">No Promotion Records Yet</h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Execute your first bulk promotion batch to advance scholars across academic years. All transitions are logged with timestamps and administrator credentials.
                </p>
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950/80 text-slate-500 font-bold uppercase text-[10px] border-b">
                    <tr>
                      <th className="px-3.5 py-2.5">Date & Admin</th>
                      <th className="px-3.5 py-2.5">Student Name</th>
                      <th className="px-3 py-2.5">Admission No</th>
                      <th className="px-3 py-2.5">From Grade</th>
                      <th className="px-3 py-2.5">Promoted To</th>
                      <th className="px-3 py-2.5">Academic Cycle</th>
                      <th className="px-3 py-2.5 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                    {historyRecords.map(rec => (
                      <tr key={rec.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                        <td className="px-3.5 py-2">
                          <div className="font-mono text-slate-700 dark:text-slate-300 font-bold">{rec.promotedDate}</div>
                          <div className="text-[10px] text-slate-400">{rec.promotedBy}</div>
                        </td>
                        <td className="px-3.5 py-2 font-bold text-slate-900 dark:text-white">
                          {rec.studentName}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-500">{rec.admissionNo}</td>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{rec.fromClass} (Sec {rec.fromSection})</td>
                        <td className="px-3 py-2 font-bold text-sky-600 dark:text-sky-400">
                          {rec.toClass} (Sec {rec.toSection})
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                          {rec.fromAcademicYear} → {rec.toAcademicYear}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              rec.action === 'Promoted'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                : rec.action === 'Retained'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                            }`}
                          >
                            {rec.action}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
