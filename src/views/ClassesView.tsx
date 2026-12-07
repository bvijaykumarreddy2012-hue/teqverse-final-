import React, { useEffect, useState } from 'react';
import {
  GraduationCap,
  Plus,
  Users,
  Building,
  Edit2,
  Trash2,
  X,
  Phone,
  Search,
  Check,
  ChevronRight,
  ShieldCheck,
  UserCheck,
  CalendarDays,
  ClipboardList,
  Video,
  BookOpen,
  FileText
} from 'lucide-react';
import { ClassGrade, SchoolStoreData, Student } from '../types';
import { useTheme } from '../context/ThemeContext';
import { normalizeSectionNames, validateClassStructure } from '../utils/classStructure';
import { apiClient } from '../services/apiClient';

interface ClassesViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  onNavigate?: (tab: 'attendance' | 'timetable' | 'exams' | 'meetings' | 'learning-hub' | 'document-vault') => void;
}

export const ClassesView: React.FC<ClassesViewProps> = ({ store, onUpdateStore, onNavigate }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [searchTerm, setSearchTerm] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newSections, setNewSections] = useState('A, B');
  const [newRoomNo, setNewRoomNo] = useState('');
  const [newClassTeacher, setNewClassTeacher] = useState('');
  const [newCapacity, setNewCapacity] = useState(40);
  const [teacherAssignments, setTeacherAssignments] = useState<any[]>([]);
  const [teacherAccounts, setTeacherAccounts] = useState<any[]>([]);
  const [assignmentTeacherId, setAssignmentTeacherId] = useState('');
  const [assignmentClassId, setAssignmentClassId] = useState('');
  const [assignmentSection, setAssignmentSection] = useState('A');
  const [assignmentSubject, setAssignmentSubject] = useState('');
  const [assignmentBusy, setAssignmentBusy] = useState(false);
  const [assignmentError, setAssignmentError] = useState('');
  const [assignmentNotice, setAssignmentNotice] = useState('');

  const selectedAssignmentClass = (store.classes || []).find(item => item.id === assignmentClassId);

  const loadTeacherAssignments = async () => {
    const response = await apiClient.get('/api/v1/teacher-subject-assignments');
    if (response.status !== 200) {
      setAssignmentError(response.error || 'Could not load teacher assignments from the school server.');
      return;
    }
    setTeacherAssignments(response.data?.assignments || []);
    setAssignmentError('');
  };

  const loadTeacherAccounts = async () => {
    const response = await apiClient.get('/api/v1/academics/teachers');
    if (response.status === 200) setTeacherAccounts(response.data?.teachers || []);
    else setAssignmentError(response.error || 'Could not load teacher accounts from the school server.');
  };

  useEffect(() => { void loadTeacherAssignments(); void loadTeacherAccounts(); }, []);

  useEffect(() => {
    if (!assignmentClassId && store.classes?.[0]?.id) {
      setAssignmentClassId(store.classes[0].id);
      setAssignmentSection(store.classes[0].sections?.[0] || 'A');
    }
  }, [store.classes, assignmentClassId]);

  const saveTeacherAssignment = async () => {
    if (!assignmentTeacherId || !assignmentClassId || !assignmentSection || !assignmentSubject.trim()) {
      setAssignmentError('Select a teacher, class, section and subject.');
      return;
    }
    setAssignmentBusy(true);
    setAssignmentError('');
    setAssignmentNotice('');
    const response = await apiClient.post('/api/v1/teacher-subject-assignments', {
      teacherUserId: assignmentTeacherId, classId: assignmentClassId,
      section: assignmentSection, subjectName: assignmentSubject.trim()
    });
    setAssignmentBusy(false);
    if (response.status < 200 || response.status >= 300) {
      setAssignmentError(response.error || 'The server could not save this assignment.');
      return;
    }
    setAssignmentNotice('Teacher and subject assignment saved to the school backend.');
    setAssignmentSubject('');
    await loadTeacherAssignments();
  };

  const deactivateTeacherAssignment = async (id: string) => {
    if (!window.confirm('Deactivate this teacher-subject assignment?')) return;
    const response = await apiClient.del('/api/v1/teacher-subject-assignments/' + encodeURIComponent(id));
    if (response.status < 200 || response.status >= 300) {
      setAssignmentError(response.error || 'Could not deactivate this assignment.');
      return;
    }
    setAssignmentNotice('Assignment deactivated on the school backend.');
    await loadTeacherAssignments();
  };

  // Edit Class Modal state
  const [editingClass, setEditingClass] = useState<ClassGrade | null>(null);

  // Section Add / Delete Quick Action state
  const [sectionAddInput, setSectionAddInput] = useState<{ classId: string; sectionName: string } | null>(null);

  // Enrolled Students Drawer
  const [viewingRoster, setViewingRoster] = useState<{ className: string; section: string } | null>(null);

  const availableTeachers = store.staff.filter(s => s.status === 'Active');

  const qLower = (searchTerm || '').toLowerCase();
  const filteredClasses = (store.classes || []).filter(c =>
    (c.name || '').toLowerCase().includes(qLower) ||
    (c.sections || []).some(sec => (sec || '').toLowerCase().includes(qLower))
  );

  const handleCreateClass = (e: React.FormEvent) => {
    e.preventDefault();
    const className = newClassName.trim();
    if (!className) {
      alert('Enter a class or grade name.');
      return;
    }

    if ((store.classes || []).some(c => (c.name || '').trim().toLowerCase() === className.toLowerCase())) {
      alert(`Class "${className}" already exists. Choose a different name.`);
      return;
    }

    const parsedSections = normalizeSectionNames(newSections.split(','));
    const capacity = Number(newCapacity);
    const validationError = validateClassStructure({
      name: className,
      sections: parsedSections,
      capacity,
      activeStudentCount: 0,
      existingClassNames: (store.classes || []).map(c => c.name || ''),
      assignedTeacher: newClassTeacher,
      activeTeacherNames: availableTeachers.map(t => t.name)
    });
    if (validationError) {
      alert(validationError);
      return;
    }

    const newClass: ClassGrade = {
      id: `c-${Date.now()}`,
      name: className,
      sections: parsedSections,
      classTeacher: newClassTeacher || undefined,
      roomNumber: newRoomNo.trim() || undefined,
      maxStudents: capacity
    };

    onUpdateStore(prev => ({
      ...prev,
      classes: [...(prev.classes || []), newClass]
    }));

    setNewClassName('');
    setNewSections('A, B');
    setNewRoomNo('');
    setNewClassTeacher('');
    setNewCapacity(40);
    setIsAddOpen(false);
  };

  const handleSaveEditClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass || !editingClass.name.trim()) return;

    const currentClass = (store.classes || []).find(c => c.id === editingClass.id);
    if (!currentClass) {
      alert('This class no longer exists. Refresh the page and try again.');
      setEditingClass(null);
      return;
    }

    const newName = editingClass.name.trim();
    const normalizedSections = normalizeSectionNames(editingClass.sections || []);
    const activeStudentCount = (store.students || []).filter(
      s => s.classGrade === currentClass.name && s.status === 'Active' && !s.isDeleted
    ).length;
    const capacity = Number(editingClass.maxStudents || 40);
    const removedSections = (currentClass.sections || []).filter((section: string) => !normalizedSections.includes(section));
    const studentsInRemovedSections = (store.students || []).filter(
      s => s.classGrade === currentClass.name && removedSections.includes(s.section)
    );
    const validationError = validateClassStructure({
      name: newName,
      sections: normalizedSections,
      capacity,
      activeStudentCount,
      existingClassNames: (store.classes || []).filter(c => c.id !== editingClass.id).map(c => c.name || ''),
      currentClassName: currentClass.name,
      assignedTeacher: editingClass.classTeacher,
      activeTeacherNames: availableTeachers.map(t => t.name),
      removedSectionsWithStudents: studentsInRemovedSections.length > 0 ? removedSections : []
    });
    if (validationError) {
      alert(validationError);
      return;
    }

    const nextClass = {
      ...editingClass,
      name: newName,
      sections: normalizedSections,
      roomNumber: String(editingClass.roomNumber || '').trim() || undefined,
      maxStudents: capacity,
      classTeacher: editingClass.classTeacher || undefined
    };

    onUpdateStore(prev => {
      const updatedStudents = prev.students.map(s =>
        s.classGrade === currentClass.name ? { ...s, classGrade: newName } : s
      );
      return {
        ...prev,
        students: updatedStudents,
        classes: (prev.classes || []).map(c => (c.id === editingClass.id ? nextClass : c))
      };
    });

    setEditingClass(null);
  };

  const handleDeleteClass = (classId: string, className: string) => {
    const studentsInClass = (store.students || []).filter(s => s.classGrade === className && !s.isDeleted);
    if (studentsInClass.length > 0) {
      alert(`Cannot delete "${className}" because ${studentsInClass.length} student records are still assigned to it. Transfer or graduate those students first so academic history is not orphaned.`);
      return;
    }

    if (!window.confirm(`Delete empty class "${className}"? This action removes only the class structure.`)) return;

    onUpdateStore(prev => ({
      ...prev,
      classes: (prev.classes || []).filter(c => c.id !== classId)
    }));
  };

  // Add Section to specific class
  const handleAddSection = (classId: string) => {
    if (!sectionAddInput || !sectionAddInput.sectionName.trim()) return;
    const secName = sectionAddInput.sectionName.trim().toUpperCase();

    const targetClass = store.classes.find(c => c.id === classId);
    if (!targetClass) return;

    if (!secName) {
      alert('Enter a section name.');
      return;
    }

    if ((targetClass.sections || []).some((section: string) => section.trim().toUpperCase() === secName)) {
      alert(`Section "${secName}" already exists in ${targetClass.name}.`);
      return;
    }

    onUpdateStore(prev => ({
      ...prev,
      classes: prev.classes.map(c =>
        c.id === classId
          ? { ...c, sections: [...c.sections, secName].sort() }
          : c
      )
    }));

    setSectionAddInput(null);
  };

  // Delete Section from specific class
  const handleDeleteSection = (classId: string, className: string, sectionToDelete: string) => {
    const targetClass = store.classes.find(c => c.id === classId);
    if (!targetClass) return;

    if (targetClass.sections.length <= 1) {
      alert(`A class must have at least one section. You cannot delete all sections.`);
      return;
    }

    const studentsInSection = store.students.filter(
      s => s.classGrade === className && s.section === sectionToDelete
    );

    if (studentsInSection.length > 0) {
      const remainingSection = targetClass.sections.find(s => s !== sectionToDelete) || 'A';
      if (
        window.confirm(
          `Section "${sectionToDelete}" has ${studentsInSection.length} enrolled students.\n\nWould you like to move them to Section "${remainingSection}" and delete Section "${sectionToDelete}"?`
        )
      ) {
        onUpdateStore(prev => ({
          ...prev,
          students: prev.students.map(s =>
            s.classGrade === className && s.section === sectionToDelete
              ? { ...s, section: remainingSection }
              : s
          ),
          classes: prev.classes.map(c =>
            c.id === classId
              ? { ...c, sections: c.sections.filter(sec => sec !== sectionToDelete) }
              : c
          )
        }));
      }
    } else {
      if (window.confirm(`Delete Section "${sectionToDelete}" from ${className}?`)) {
        onUpdateStore(prev => ({
          ...prev,
          classes: prev.classes.map(c =>
            c.id === classId
              ? { ...c, sections: c.sections.filter(sec => sec !== sectionToDelete) }
              : c
          )
        }));
      }
    }
  };

  // Students in currently selected roster drawer
  const rosterStudents: Student[] = viewingRoster
    ? store.students.filter(
        s => s.classGrade === viewingRoster.className && s.section === viewingRoster.section
      )
    : [];

  return (
    <div className="tv-module-page tv-module-classes space-y-5">
      {/* Top Header */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border p-5 rounded-2xl transition-colors ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900 shadow-xs'
        }`}
      >
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-sky-500" />
            Classes & Sections
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Organise grades, sections, classrooms and student capacity in one place.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className={`w-3.5 h-3.5 absolute left-3 top-2.5 ${isDark ? 'text-slate-500' : 'text-slate-400'}`} />
            <input
              type="text"
              placeholder="Search classes or sections..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className={`pl-8 pr-3 py-1.5 rounded-xl border text-xs outline-none ${
                isDark
                  ? 'bg-slate-950 border-slate-800 text-white placeholder-slate-500 focus:border-sky-500'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400 focus:border-sky-600'
              }`}
            />
          </div>

          <button
            onClick={() => setIsAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs shadow-md shadow-sky-500/20 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            Add Class / Grade
          </button>
        </div>
      </div>


      <section className="rounded-2xl border p-5 space-y-4 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-sm font-bold">Subjects & Faculty</h2><p className="text-xs text-slate-500 mt-1">Assignments are saved through the authenticated, institution-scoped school backend.</p></div>
          <button onClick={() => void loadTeacherAssignments()} className="text-xs font-semibold px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Refresh assignments</button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
          <select value={assignmentTeacherId} onChange={e => setAssignmentTeacherId(e.target.value)} className="min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-2 text-xs">
            <option value="">Select teacher account</option>
            {teacherAccounts.map((teacher: any) => <option key={teacher.id} value={teacher.id}>{teacher.full_name || teacher.fullName || teacher.name || teacher.username || teacher.id}</option>)}
          </select>
          <select value={assignmentClassId} onChange={e => { const cls = store.classes?.find(item => item.id === e.target.value); setAssignmentClassId(e.target.value); setAssignmentSection(cls?.sections?.[0] || 'A'); }} className="min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-2 text-xs">
            <option value="">Select class</option>
            {(store.classes || []).map(cls => <option key={cls.id} value={cls.id}>{cls.name}</option>)}
          </select>
          <select value={assignmentSection} onChange={e => setAssignmentSection(e.target.value)} className="min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-2 text-xs">
            {(selectedAssignmentClass?.sections || []).map(section => <option key={section} value={section}>{section}</option>)}
          </select>
          <input value={assignmentSubject} onChange={e => setAssignmentSubject(e.target.value)} placeholder="Subject name" maxLength={128} className="min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-2 text-xs" />
          <button disabled={assignmentBusy || teacherAccounts.length === 0} onClick={() => void saveTeacherAssignment()} className="rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold px-3 py-2">{assignmentBusy ? 'Saving…' : 'Assign subject'}</button>
        </div>
        {teacherAccounts.length === 0 && <p className="text-xs text-amber-600">No active teacher login accounts are available in this school. Create or activate teacher accounts before assigning subjects.</p>}
        {assignmentError && <p role="alert" className="text-xs text-rose-500">{assignmentError}</p>}
        {assignmentNotice && <p className="text-xs text-emerald-600">{assignmentNotice}</p>}
        <div className="overflow-x-auto"><table className="w-full text-left text-xs">
          <thead><tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800"><th className="py-2 pr-3">Teacher</th><th className="py-2 pr-3">Class / Section</th><th className="py-2 pr-3">Subject</th><th className="py-2 pr-3">Status</th><th className="py-2 text-right">Action</th></tr></thead>
          <tbody>{teacherAssignments.map((assignment: any) => <tr key={assignment.id} className="border-b border-slate-100 dark:border-slate-800/70"><td className="py-2 pr-3">{assignment.teacher_name || assignment.teacherName || assignment.teacher_user_id || assignment.teacherUserId}</td><td className="py-2 pr-3">{assignment.class_name || assignment.className || assignment.class_id || assignment.classId} - {assignment.section}</td><td className="py-2 pr-3">{assignment.subject_name || assignment.subjectName}</td><td className="py-2 pr-3">{assignment.is_active === false ? 'Inactive' : 'Active'}</td><td className="py-2 text-right">{assignment.is_active !== false && <button onClick={() => void deactivateTeacherAssignment(assignment.id)} className="text-rose-500 hover:text-rose-400 font-semibold">Deactivate</button>}</td></tr>)}</tbody>
        </table>{teacherAssignments.length === 0 && <p className="text-xs text-slate-500 py-4 text-center">No teacher-subject assignments found for this school.</p>}</div>
      </section>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Classes', value: (store.classes || []).length, hint: 'Academic grades' },
          { label: 'Sections', value: (store.classes || []).reduce((total, item) => total + (item.sections || []).length, 0), hint: 'Across all classes' },
          { label: 'Active students', value: (store.students || []).filter(student => student.status === 'Active' && !student.isDeleted).length, hint: 'Currently enrolled' },
          { label: 'Class capacity', value: (store.classes || []).reduce((total, item) => total + Number(item.maxStudents || 0), 0), hint: 'Total available seats' }
        ].map(metric => (
          <div key={metric.label} className={`rounded-xl border px-4 py-3 ${isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200 shadow-xs'}`}>
            <div className={`text-[11px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{metric.label}</div>
            <div className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">{metric.value.toLocaleString()}</div>
            <div className={`mt-0.5 text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>{metric.hint}</div>
          </div>
        ))}
      </div>

      {/* Academic tools stay available without competing with class management. */}
      <details className={`rounded-2xl border p-3 ${isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-white border-slate-200'}`}>
        <summary className="cursor-pointer list-none flex items-center justify-between gap-3 text-xs font-bold text-slate-700 dark:text-slate-200"><span className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-sky-500" /> Academic tools</span><span className="text-[11px] font-medium text-slate-500">Attendance · Timetable · Exams · Meetings · Learning · Documents</span></summary>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2 mt-3">
        {([
          { label: 'Attendance', tab: 'attendance', icon: UserCheck },
          { label: 'Timetable & Subjects', tab: 'timetable', icon: CalendarDays },
          { label: 'Exams & Results', tab: 'exams', icon: ClipboardList },
          { label: 'Live Classes & Meetings', tab: 'meetings', icon: Video },
          { label: 'Learning Hub', tab: 'learning-hub', icon: BookOpen },
          { label: 'Document Vault', tab: 'document-vault', icon: FileText }
        ] as const).map(item => (
          <button
            key={item.tab}
            type="button"
            onClick={() => onNavigate?.(item.tab)}
            className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center text-[11px] font-bold transition-colors ${isDark ? 'border-slate-800 bg-slate-950/70 text-slate-200 hover:border-sky-500 hover:text-sky-300' : 'border-slate-100 bg-slate-50 text-slate-700 hover:border-sky-300 hover:text-sky-700'}`}
          >
            <item.icon className="h-4 w-4 text-sky-500" />
            <span>{item.label}</span>
          </button>
        ))}
        </div>
      </details>

      {/* Grid of classes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {filteredClasses.map(c => {
          const studentCount = store.students.filter(
            s => s.classGrade === c.name && s.status === 'Active'
          ).length;

          const isAddingSection = sectionAddInput?.classId === c.id;

          return (
            <div
              key={c.id}
              className={`border rounded-xl p-4 transition-all flex flex-col justify-between group ${
                isDark
                  ? 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                  : 'bg-white border-slate-200 hover:border-slate-300 shadow-xs'
              }`}
            >
              <div>
                {/* Header row with status & actions */}
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                    {c.roomNumber ? `Room ${c.roomNumber}` : 'Academic Grade'}
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setEditingClass(c)}
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                        isDark ? 'border-slate-800 hover:bg-slate-800 text-slate-300' : 'border-slate-200 hover:bg-slate-100 text-slate-600'
                      }`}
                      title="Edit Class Details"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteClass(c.id, c.name)}
                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer text-rose-500 ${
                        isDark ? 'border-slate-800 hover:bg-rose-950/30' : 'border-slate-200 hover:bg-rose-50'
                      }`}
                      title="Delete Class"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <h3 className={`text-lg font-bold font-['Outfit'] ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {c.name}
                </h3>

                {c.classTeacher && (
                  <div className="flex items-center gap-1.5 text-xs text-sky-600 dark:text-sky-400 mt-1">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span className="font-semibold">{c.classTeacher}</span>
                  </div>
                )}

                {/* Sections List with Add & Delete pills */}
                <div className="mt-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Sections ({c.sections.length}):
                    </span>
                    {!isAddingSection && (
                      <button
                        onClick={() => setSectionAddInput({ classId: c.id, sectionName: '' })}
                        className="text-[11px] font-bold text-sky-500 hover:text-sky-400 flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Add Section
                      </button>
                    )}
                  </div>

                  {/* Inline Add Section Input */}
                  {isAddingSection && (
                    <div className="flex items-center gap-1 mb-2 animate-in fade-in duration-100">
                      <input
                        type="text"
                        autoFocus
                        placeholder="e.g. C, D"
                        value={sectionAddInput.sectionName}
                        onChange={e => setSectionAddInput({ ...sectionAddInput, sectionName: e.target.value })}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleAddSection(c.id);
                          if (e.key === 'Escape') setSectionAddInput(null);
                        }}
                        className={`w-20 px-2 py-1 text-xs rounded-lg border outline-none font-mono font-bold uppercase ${
                          isDark ? 'bg-slate-950 border-sky-500 text-white' : 'bg-white border-sky-500 text-slate-900'
                        }`}
                      />
                      <button
                        onClick={() => handleAddSection(c.id)}
                        className="p-1 rounded-lg bg-sky-500 text-white hover:bg-sky-400 cursor-pointer"
                        title="Confirm Add Section"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setSectionAddInput(null)}
                        className="p-1 rounded-lg bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {c.sections.map(sec => {
                      const countInSec = store.students.filter(
                        s => s.classGrade === c.name && s.section === sec && s.status === 'Active'
                      ).length;

                      return (
                        <div
                          key={sec}
                          className={`group/sec inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold border transition-all ${
                            isDark
                              ? 'bg-slate-950 border-slate-800 text-slate-200 hover:border-sky-500/50'
                              : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-sky-400'
                          }`}
                        >
                          <button
                            onClick={() => setViewingRoster({ className: c.name, section: sec })}
                            className="cursor-pointer hover:text-sky-500 flex items-center gap-1"
                            title={`View scholars in Section ${sec}`}
                          >
                            <span>Section {sec}</span>
                            <span className="text-[10px] opacity-70 font-normal">({countInSec})</span>
                          </button>
                          <button
                            onClick={() => handleDeleteSection(c.id, c.name, sec)}
                            className="opacity-40 group-hover/sec:opacity-100 hover:text-rose-500 cursor-pointer ml-0.5"
                            title={`Delete Section ${sec}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Card Footer */}
              <div
                className={`mt-4 pt-3 border-t flex items-center justify-between text-xs ${
                  isDark ? 'border-slate-800/80' : 'border-slate-100'
                }`}
              >
                <span className={`flex items-center gap-1 font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  <Users className="w-3.5 h-3.5 text-sky-500" />
                  {studentCount} Enrolled Scholars
                </span>
                <span className="text-sky-600 dark:text-sky-400 font-bold">
                  Cap: {c.maxStudents || 40}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Class / Grade Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-md p-6 shadow-2xl ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <h3 className="text-base font-bold flex items-center gap-2">
                <GraduationCap className="w-5 h-5 text-sky-500" />
                Add Class / Grade Tier
              </h3>
              <button onClick={() => setIsAddOpen(false)} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateClass} className="space-y-3.5 text-xs">
              <div>
                <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Class / Grade Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Grade 11, Grade 6, Nursery"
                  value={newClassName}
                  onChange={e => setNewClassName(e.target.value)}
                  className={`w-full border rounded-xl px-3 py-2 outline-none font-medium ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Sections (Comma Separated) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. A, B, C"
                  value={newSections}
                  onChange={e => setNewSections(e.target.value)}
                  className={`w-full border rounded-xl px-3 py-2 outline-none font-medium font-mono ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Room Number
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 101, Lab-2"
                    value={newRoomNo}
                    onChange={e => setNewRoomNo(e.target.value)}
                    className={`w-full border rounded-xl px-3 py-2 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Max Capacity
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="150"
                    value={newCapacity}
                    onChange={e => setNewCapacity(Number(e.target.value))}
                    className={`w-full border rounded-xl px-3 py-2 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Assigned Class Teacher
                </label>
                <select
                  value={newClassTeacher}
                  onChange={e => setNewClassTeacher(e.target.value)}
                  className={`w-full border rounded-xl px-3 py-2 outline-none cursor-pointer ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="">-- Optional: Assign Class Mentor --</option>
                  {availableTeachers.map(t => (
                    <option key={t.id} value={t.name}>
                      {t.name} ({t.department})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold cursor-pointer shadow-md shadow-sky-500/20"
                >
                  Create Class
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Class Modal */}
      {editingClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-md p-6 shadow-2xl ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Edit2 className="w-4 h-4 text-sky-500" />
                Edit Class: {editingClass.name}
              </h3>
              <button onClick={() => setEditingClass(null)} className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditClass} className="space-y-3.5 text-xs">
              <div>
                <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Class / Grade Name *
                </label>
                <input
                  type="text"
                  required
                  value={editingClass.name}
                  onChange={e => setEditingClass({ ...editingClass, name: e.target.value })}
                  className={`w-full border rounded-xl px-3 py-2 outline-none font-medium ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Sections (Comma Separated) *
                </label>
                <input
                  type="text"
                  required
                  value={editingClass.sections.join(', ')}
                  onChange={e =>
                    setEditingClass({
                      ...editingClass,
                      sections: e.target.value
                        .split(',')
                        .map(s => s.trim().toUpperCase())
                        .filter(Boolean)
                    })
                  }
                  className={`w-full border rounded-xl px-3 py-2 outline-none font-medium font-mono ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Room Number
                  </label>
                  <input
                    type="text"
                    value={editingClass.roomNumber || ''}
                    onChange={e => setEditingClass({ ...editingClass, roomNumber: e.target.value })}
                    className={`w-full border rounded-xl px-3 py-2 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    Max Capacity
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="150"
                    value={editingClass.maxStudents || 40}
                    onChange={e => setEditingClass({ ...editingClass, maxStudents: Number(e.target.value) })}
                    className={`w-full border rounded-xl px-3 py-2 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Assigned Class Teacher
                </label>
                <select
                  value={editingClass.classTeacher || ''}
                  onChange={e => setEditingClass({ ...editingClass, classTeacher: e.target.value })}
                  className={`w-full border rounded-xl px-3 py-2 outline-none cursor-pointer ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="">-- No Class Teacher Assigned --</option>
                  {availableTeachers.map(t => (
                    <option key={t.id} value={t.name}>
                      {t.name} ({t.department})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingClass(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold cursor-pointer shadow-md shadow-sky-500/20"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enrolled Students & Parent Contact Details Synced Drawer / Modal */}
      {viewingRoster && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col shadow-2xl ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center font-bold">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">
                    {viewingRoster.className} — Section {viewingRoster.section} Scholars
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    {rosterStudents.length} Active Students with Synced Parent Contact Records
                  </span>
                </div>
              </div>
              <button
                onClick={() => setViewingRoster(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-4 space-y-2 flex-1 custom-scrollbar">
              {rosterStudents.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-xs">
                  No scholars currently allotted to Section {viewingRoster.section}.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 border rounded-xl overflow-hidden">
                  {rosterStudents.map(s => (
                    <div
                      key={s.id}
                      className={`p-3 flex items-center justify-between text-xs transition-colors ${
                        isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-sky-500 to-indigo-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
                          {s?.firstName?.[0] || s?.lastName?.[0] || 'S'}
                        </div>
                        <div>
                          <div className="font-bold flex items-center gap-2">
                            <span>{s.firstName || ''} {s.lastName || ''}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-sky-500/10 text-sky-400">
                              Roll: {s.rollNo || '—'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Adm: <strong className="font-mono">{s.admissionNo}</strong> • Father: {s.fatherName || 'Parent'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-right">
                        {s.parentPhone ? (
                          <a
                            href={`tel:${s.parentPhone}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-mono text-[11px] hover:bg-emerald-500/20"
                            title="Call Parent"
                          >
                            <Phone className="w-3 h-3" />
                            {s.parentPhone}
                          </a>
                        ) : (
                          <span className="text-slate-500 text-[10px]">No Phone</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex justify-end shrink-0">
              <button
                onClick={() => setViewingRoster(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
