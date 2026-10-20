import React, { useState } from 'react';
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
  UserCheck
} from 'lucide-react';
import { ClassGrade, SchoolStoreData, Student } from '../types';
import { useTheme } from '../context/ThemeContext';

interface ClassesViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const ClassesView: React.FC<ClassesViewProps> = ({ store, onUpdateStore }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [searchTerm, setSearchTerm] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newSections, setNewSections] = useState('A, B');
  const [newRoomNo, setNewRoomNo] = useState('');
  const [newClassTeacher, setNewClassTeacher] = useState('');
  const [newCapacity, setNewCapacity] = useState(40);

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
    if (!newClassName.trim()) return;

    const parsedSections = newSections
      .split(',')
      .map(s => s.trim().toUpperCase())
      .filter(Boolean);

    const newClass: ClassGrade = {
      id: `c-${Date.now()}`,
      name: newClassName.trim(),
      sections: parsedSections.length > 0 ? parsedSections : ['A'],
      classTeacher: newClassTeacher || undefined,
      roomNumber: newRoomNo || undefined,
      maxStudents: Number(newCapacity) || 40
    };

    onUpdateStore(prev => ({
      ...prev,
      classes: [...prev.classes, newClass]
    }));

    setNewClassName('');
    setNewSections('A, B');
    setNewRoomNo('');
    setNewClassTeacher('');
    setIsAddOpen(false);
  };

  const handleSaveEditClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass || !editingClass.name.trim()) return;

    const oldName = store.classes.find(c => c.id === editingClass.id)?.name;
    const newName = editingClass.name.trim();

    onUpdateStore(prev => {
      let updatedStudents = prev.students;
      // Sync class name in students if renamed
      if (oldName && oldName !== newName) {
        updatedStudents = prev.students.map(s =>
          s.classGrade === oldName ? { ...s, classGrade: newName } : s
        );
      }

      return {
        ...prev,
        students: updatedStudents,
        classes: prev.classes.map(c => (c.id === editingClass.id ? editingClass : c))
      };
    });

    setEditingClass(null);
  };

  const handleDeleteClass = (classId: string, className: string) => {
    const studentsInClass = store.students.filter(s => s.classGrade === className);
    if (studentsInClass.length > 0) {
      if (
        !window.confirm(
          `Warning: ${studentsInClass.length} students are currently enrolled in "${className}". Deleting this class will keep their student records but they will lose this class assignment. Proceed?`
        )
      ) {
        return;
      }
    } else {
      if (!window.confirm(`Are you sure you want to delete class "${className}"?`)) {
        return;
      }
    }

    onUpdateStore(prev => ({
      ...prev,
      classes: prev.classes.filter(c => c.id !== classId)
    }));
  };

  // Add Section to specific class
  const handleAddSection = (classId: string) => {
    if (!sectionAddInput || !sectionAddInput.sectionName.trim()) return;
    const secName = sectionAddInput.sectionName.trim().toUpperCase();

    const targetClass = store.classes.find(c => c.id === classId);
    if (!targetClass) return;

    if (targetClass.sections.includes(secName)) {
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
    <div className="space-y-5">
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
            Classes, Sections & Academic Structure
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Manage educational tiers, dynamically add/delete sections, and sync scholar allotments & parent details.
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

      {/* Grid of classes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredClasses.map(c => {
          const studentCount = store.students.filter(
            s => s.classGrade === c.name && s.status === 'Active'
          ).length;

          const isAddingSection = sectionAddInput?.classId === c.id;

          return (
            <div
              key={c.id}
              className={`border rounded-2xl p-5 transition-all flex flex-col justify-between group ${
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
