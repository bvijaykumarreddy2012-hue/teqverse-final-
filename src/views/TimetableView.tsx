import React, { useEffect, useState } from 'react';
import {
  Clock,
  Printer,
  Edit3,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  X,
  FileText,
  RotateCcw
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { useTheme } from '../context/ThemeContext';
import { apiClient } from '../services/apiClient';

interface TimetableViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

interface PeriodSchedule {
  id: string;
  periodNumber: number;
  time: string;
  days: {
    [day: string]: {
      subject: string;
      teacher: string;
    };
  };
}

const DEFAULT_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export const TimetableView: React.FC<TimetableViewProps> = ({ store, onUpdateStore }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [selectedClass, setSelectedClass] = useState(store.classes?.[0]?.name || '');
  const [selectedSection, setSelectedSection] = useState(store.classes?.[0]?.sections?.[0] || 'A');
  const [isPrintPreviewOpen, setIsPrintPreviewOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [saveSuccessNotice, setSaveSuccessNotice] = useState(false);
  const [serverSyncError, setServerSyncError] = useState('');
  const [serverLoading, setServerLoading] = useState(false);

  // Timetables keyed by class + section
  const [timetables, setTimetables] = useState<Record<string, PeriodSchedule[]>>(() => {
    if (store.timetables && typeof store.timetables === 'object') return store.timetables;
    try {
      const stored = localStorage.getItem('school_timetables_v2');
      if (stored) return JSON.parse(stored);
    } catch {
      // Ignore an invalid legacy browser cache and start with an empty school timetable.
    }
    return {};
  });

  // The school store is the cross-device source of truth. localStorage is retained only
  // as a legacy migration/cache fallback; saved changes are written through the sync store.
  useEffect(() => {
    if (store.timetables && typeof store.timetables === 'object') {
      setTimetables(store.timetables);
    }
  }, [store.timetables]);

  const commitTimetables = async (next: Record<string, PeriodSchedule[]>) => {
    if (!activeClassObj) return false;
    setServerSyncError('');
    const response = await apiClient.put(
      '/api/v1/academics/timetables/' + encodeURIComponent(activeClassObj.id) + '/' + encodeURIComponent(selectedSection),
      { schedule: next[timetableKey] || [] }
    );
    if (response.status < 200 || response.status >= 300) {
      setServerSyncError(response.error || 'Timetable could not be saved to the school server.');
      return false;
    }
    setTimetables(next);
    try { localStorage.setItem('school_timetables_v2', JSON.stringify(next)); } catch {}
    onUpdateStore(prev => ({ ...prev, timetables: next }));
    return true;
  };

  // Selected class and section are always resolved from this school's own class directory.
  const activeClassObj = (store.classes || []).find(c => c.name === selectedClass);
  const classSections: string[] = activeClassObj?.sections || [];
  const timetableKey = `${selectedClass}-${selectedSection}`;
  const currentPeriods = activeClassObj ? (timetables[timetableKey] || []) : [];

  useEffect(() => {
    if (!activeClassObj) {
      const firstClass = store.classes?.[0];
      if (firstClass?.name) {
        setSelectedClass(firstClass.name);
        setSelectedSection(firstClass.sections?.[0] || 'A');
      }
      return;
    }
    if (classSections.length > 0 && !classSections.includes(selectedSection)) {
      setSelectedSection(classSections[0]);
    }
  }, [activeClassObj?.name, classSections.join('|'), selectedSection, store.classes]);

  useEffect(() => {
    if (!activeClassObj?.id || !selectedSection) return;
    let cancelled = false;
    setServerLoading(true);
    setServerSyncError('');
    apiClient.get('/api/v1/academics/timetables/' + encodeURIComponent(activeClassObj.id) + '/' + encodeURIComponent(selectedSection))
      .then(response => {
        if (cancelled) return;
        if (response.status !== 200) {
          setServerSyncError(response.error || 'Could not load timetable from the school server.');
          return;
        }
        const key = activeClassObj.name + '-' + selectedSection;
        const next = { ...timetables, [key]: Array.isArray(response.data?.schedule) ? response.data.schedule : [] };
        setTimetables(next);
        onUpdateStore(prev => ({ ...prev, timetables: { ...(prev.timetables || {}), [key]: next[key] } }));
      })
      .catch(() => { if (!cancelled) setServerSyncError('Could not connect to the timetable service.'); })
      .finally(() => { if (!cancelled) setServerLoading(false); });
    return () => { cancelled = true; };
  }, [activeClassObj?.id, selectedSection]);

  // Editing state for specific cell modal
  const [editingCell, setEditingCell] = useState<{
    periodId: string;
    day: string;
    subject: string;
    teacher: string;
  } | null>(null);

  const handleCellChange = (periodId: string, day: string, field: 'subject' | 'teacher', value: string) => {
    const updated = currentPeriods.map(p => {
      if (p.id === periodId) {
        return {
          ...p,
          days: {
            ...p.days,
            [day]: {
              ...(p.days[day] || { subject: '', teacher: '' }),
              [field]: value
            }
          }
        };
      }
      return p;
    });

    const newStore = { ...timetables, [timetableKey]: updated };
    commitTimetables(newStore);
  };

  const handleTimeChange = (periodId: string, newTime: string) => {
    const updated = currentPeriods.map(p => (p.id === periodId ? { ...p, time: newTime } : p));
    const newStore = { ...timetables, [timetableKey]: updated };
    commitTimetables(newStore);
  };

  const handleAddPeriod = () => {
    const nextPeriodNum = currentPeriods.length + 1;
    const newPeriod: PeriodSchedule = {
      id: `p-${Date.now()}`,
      periodNumber: nextPeriodNum,
      time: '02:45 - 03:30',
      days: {
        Monday: { subject: 'Self Study / Mentorship', teacher: 'Class Teacher' },
        Tuesday: { subject: 'Self Study / Mentorship', teacher: 'Class Teacher' },
        Wednesday: { subject: 'Self Study / Mentorship', teacher: 'Class Teacher' },
        Thursday: { subject: 'Self Study / Mentorship', teacher: 'Class Teacher' },
        Friday: { subject: 'Self Study / Mentorship', teacher: 'Class Teacher' }
      }
    };
    const updated = [...currentPeriods, newPeriod];
    const newStore = { ...timetables, [timetableKey]: updated };
    commitTimetables(newStore);
  };

  const handleRemovePeriod = (periodId: string) => {
    const updated = currentPeriods.filter(p => p.id !== periodId);
    const newStore = { ...timetables, [timetableKey]: updated };
    commitTimetables(newStore);
  };

  const handleResetToDefault = () => {
    if (confirm(`Clear the timetable for ${selectedClass} - Section ${selectedSection}? This does not affect other classes or sections.`)) {
      const newStore = { ...timetables, [timetableKey]: [] };
      commitTimetables(newStore);
    }
  };

  const handleSaveModalCell = () => {
    if (!editingCell) return;
    const updated = currentPeriods.map(period => period.id === editingCell.periodId
      ? {
          ...period,
          days: {
            ...period.days,
            [editingCell.day]: {
              ...(period.days[editingCell.day] || { subject: '', teacher: '' }),
              subject: editingCell.subject,
              teacher: editingCell.teacher
            }
          }
        }
      : period
    );
    commitTimetables({ ...timetables, [timetableKey]: updated });
    setEditingCell(null);
  };

  const handleSaveAll = async () => {
    const saved = await commitTimetables(timetables);
    if (!saved) return;
    setSaveSuccessNotice(true);
    setIsEditMode(false);
    setTimeout(() => setSaveSuccessNotice(false), 3000);
  };

  return (
    <div className="space-y-5">
      {serverSyncError && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 text-rose-700 px-4 py-3 text-xs">{serverSyncError}</div>}
      {serverLoading && <div className="text-xs text-sky-600">Loading authoritative timetable from school server…</div>}
      {/* Top Header */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border p-5 rounded-2xl transition-colors ${
          isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900 shadow-xs'
        }`}
      >
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Clock className="w-5 h-5 text-sky-500" />
            Class Timetable & Teacher Scheduling Matrix
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Editable weekly schedule matrix for academic sections. All periods, subjects, and assigned teachers are fully customizable.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setIsEditMode(!isEditMode)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              isEditMode
                ? 'bg-amber-500 text-white shadow-md shadow-amber-500/20'
                : isDark
                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            {isEditMode ? 'Exit Quick Edit' : 'Edit Timetable'}
          </button>

          {isEditMode && (
            <button
              onClick={handleSaveAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Schedule
            </button>
          )}

          <button
            onClick={() => setIsPrintPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow-md shadow-sky-600/20 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Preview
          </button>
        </div>
      </div>

      {/* Save Success Notice */}
      {saveSuccessNotice && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs text-emerald-600 dark:text-emerald-400 flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            Timetable modifications for {selectedClass} - Section {selectedSection} have been saved successfully!
          </div>
          <button onClick={() => setSaveSuccessNotice(false)} className="text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Control Bar: Class & Section Selectors */}
      <div
        className={`border p-4 rounded-2xl flex flex-wrap items-center justify-between gap-4 ${
          isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
        }`}
      >
        <div className="flex flex-wrap items-center gap-3">
          {/* Class Grade */}
          <div>
            <label className={`block text-[10px] uppercase font-bold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Class / Grade
            </label>
            <select
              value={selectedClass}
              onChange={e => setSelectedClass(e.target.value)}
              className={`border rounded-lg px-3 py-1.5 text-xs font-semibold outline-none cursor-pointer ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            >
              {(store.classes || []).map(c => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Section Selector */}
          <div>
            <label className={`block text-[10px] uppercase font-bold mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              Section
            </label>
            <select
              value={selectedSection}
              onChange={e => setSelectedSection(e.target.value)}
              className={`border rounded-lg px-3 py-1.5 text-xs font-semibold outline-none cursor-pointer ${
                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            >
              {classSections.map(sec => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
          </div>

          <div className="pt-4 flex items-center gap-2">
            <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
              Active Schedule: {selectedClass} - Section {selectedSection}
            </span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          {isEditMode && (
            <button
              onClick={handleAddPeriod}
              disabled={!activeClassObj}
              className="px-3 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 border border-sky-500/30 text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Period Slot
            </button>
          )}

          <button
            onClick={handleResetToDefault}
            disabled={!activeClassObj || currentPeriods.length === 0}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1 ${
              isDark ? 'border-slate-700 text-slate-400 hover:text-white' : 'border-slate-300 text-slate-600 hover:text-slate-900'
            }`}
          >
            <RotateCcw className="w-3 h-3" />
            Clear Timetable
          </button>
        </div>
      </div>

      {/* Timetable Table */}
      <div
        className={`border rounded-2xl overflow-hidden shadow-xs ${
          isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
        }`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead
              className={`border-b font-bold uppercase text-[10px] tracking-wider ${
                isDark ? 'bg-slate-950/80 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'
              }`}
            >
              <tr>
                <th className="px-4 py-3 w-40">Period & Timing</th>
                {DEFAULT_DAYS.map(day => (
                  <th key={day} className="px-4 py-3">
                    {day}
                  </th>
                ))}
                {isEditMode && <th className="px-4 py-3 text-right w-16">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {currentPeriods.map((p, idx) => (
                <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                  {/* Period & Time */}
                  <td className={`px-4 py-3 font-mono ${isDark ? 'bg-slate-950/30' : 'bg-slate-50/50'}`}>
                    <div className="font-bold text-sky-600 dark:text-sky-400">
                      Period {idx + 1}
                    </div>
                    {isEditMode ? (
                      <input
                        type="text"
                        value={p.time}
                        onChange={e => handleTimeChange(p.id, e.target.value)}
                        className={`mt-1 w-full border rounded px-1.5 py-0.5 text-[11px] font-mono outline-none ${
                          isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      />
                    ) : (
                      <div className="text-[10px] text-slate-400 mt-0.5">{p.time}</div>
                    )}
                  </td>

                  {/* Days */}
                  {DEFAULT_DAYS.map(day => {
                    const slot = p.days[day] || { subject: 'Free / Unassigned', teacher: '—' };
                    return (
                      <td
                        key={day}
                        onClick={() => {
                          if (!isEditMode) {
                            setEditingCell({
                              periodId: p.id,
                              day,
                              subject: slot.subject,
                              teacher: slot.teacher
                            });
                          }
                        }}
                        className={`px-4 py-3 transition-all ${
                          !isEditMode
                            ? 'cursor-pointer hover:bg-sky-500/5 group'
                            : ''
                        }`}
                      >
                        {isEditMode ? (
                          <div className="space-y-1">
                            <input
                              type="text"
                              value={slot.subject}
                              onChange={e => handleCellChange(p.id, day, 'subject', e.target.value)}
                              placeholder="Subject name"
                              className={`w-full border rounded px-2 py-1 text-xs font-bold outline-none ${
                                isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                              }`}
                            />
                            <input
                              type="text"
                              value={slot.teacher}
                              onChange={e => handleCellChange(p.id, day, 'teacher', e.target.value)}
                              placeholder="Teacher name"
                              className={`w-full border rounded px-2 py-0.5 text-[11px] outline-none ${
                                isDark ? 'bg-slate-950 border-slate-700 text-slate-300' : 'bg-white border-slate-300 text-slate-600'
                              }`}
                            />
                          </div>
                        ) : (
                          <div>
                            <div className="flex items-center justify-between">
                              <span className={`font-bold text-xs ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                {slot.subject}
                              </span>
                              <Edit3 className="w-3 h-3 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 font-medium">
                              {slot.teacher}
                            </div>
                          </div>
                        )}
                      </td>
                    );
                  })}

                  {/* Remove period in edit mode */}
                  {isEditMode && (
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleRemovePeriod(p.id)}
                        className="p-1 rounded text-rose-400 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title="Delete Period"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* SINGLE CELL QUICK-EDIT MODAL */}
      {editingCell && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-md p-6 shadow-2xl ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <h3 className="text-base font-bold flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-sky-500" />
                Edit Period Slot ({editingCell.day})
              </h3>
              <button onClick={() => setEditingCell(null)} className="p-1 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Subject
                </label>
                <input
                  type="text"
                  list="subjects-list"
                  value={editingCell.subject}
                  onChange={e => setEditingCell({ ...editingCell, subject: e.target.value })}
                  placeholder="e.g. Mathematics (Standard)"
                  className={`w-full border rounded-lg px-3 py-2 text-xs font-semibold outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
                <datalist id="subjects-list">
                  {store.subjects?.map(s => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className={`block font-bold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  Assigned Faculty / Teacher
                </label>
                <input
                  type="text"
                  list="teachers-list"
                  value={editingCell.teacher}
                  onChange={e => setEditingCell({ ...editingCell, teacher: e.target.value })}
                  placeholder="e.g. Mr. Arvind S."
                  className={`w-full border rounded-lg px-3 py-2 text-xs font-semibold outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
                <datalist id="teachers-list">
                  {store.staff?.map(s => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingCell(null)}
                  className={`px-4 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                    isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveModalCell}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                >
                  Apply Update
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WORKING PRINT PREVIEW MODAL */}
      {isPrintPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 border-b mb-4 print:hidden">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-700 flex items-center gap-1.5">
                <FileText className="w-4 h-4" />
                Class Timetable Print Preview
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Timetable
                </button>
                <button
                  onClick={() => setIsPrintPreviewOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Document Sheet */}
            <div className="border-2 border-slate-900 rounded-xl p-5 space-y-4 text-xs">
              <div className="text-center border-b pb-3">
                <h2 className="text-lg font-black uppercase text-slate-900 font-['Outfit']">
                  {store.profile.name}
                </h2>
                <p className="text-[11px] text-slate-600">
                  {store.profile.address}, {store.profile.city} • {store.profile.board}
                </p>
                <div className="mt-1 font-bold text-xs uppercase tracking-wider bg-slate-100 inline-block px-3 py-0.5 rounded border border-slate-300">
                  Official Weekly Class Timetable Schedule
                </div>
              </div>

              {/* Class & Section Details */}
              <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                <div>
                  <span className="text-slate-500 font-bold block text-[10px] uppercase">Class & Grade</span>
                  <span className="font-bold text-slate-900">{selectedClass}</span>
                </div>
                <div>
                  <span className="text-slate-500 font-bold block text-[10px] uppercase">Section</span>
                  <span className="font-bold text-sky-700">Section {selectedSection}</span>
                </div>
                <div>
                  <span className="text-slate-500 font-bold block text-[10px] uppercase">Academic Year</span>
                  <span className="font-mono text-slate-900">{store.profile.academicYear}</span>
                </div>
              </div>

              {/* Timetable Print Grid */}
              <table className="w-full border-collapse border border-slate-300 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-bold uppercase text-[10px]">
                    <th className="border border-slate-300 px-2 py-1.5 text-left w-28">Period & Time</th>
                    {DEFAULT_DAYS.map(d => (
                      <th key={d} className="border border-slate-300 px-2 py-1.5 text-left">
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {currentPeriods.map((p, idx) => (
                    <tr key={p.id} className="border-b border-slate-200">
                      <td className="border border-slate-300 px-2 py-1.5 font-mono bg-slate-50">
                        <div className="font-bold text-slate-900">Period {idx + 1}</div>
                        <div className="text-[9px] text-slate-500">{p.time}</div>
                      </td>
                      {DEFAULT_DAYS.map(d => {
                        const slot = p.days[d] || { subject: '—', teacher: '—' };
                        return (
                          <td key={d} className="border border-slate-300 px-2 py-1.5">
                            <div className="font-bold text-slate-900">{slot.subject}</div>
                            <div className="text-[10px] text-slate-500">{slot.teacher}</div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Signatures */}
              <div className="flex justify-between items-end pt-8 text-[11px] font-medium text-slate-600">
                <div className="text-center">
                  <div className="w-36 border-b border-slate-400 mb-1"></div>
                  <span>Class Teacher</span>
                </div>
                <div className="text-center">
                  <div className="w-36 border-b border-slate-400 mb-1"></div>
                  <span>Academic Coordinator</span>
                </div>
                <div className="text-center">
                  <div className="w-36 border-b border-slate-400 mb-1"></div>
                  <span>Principal / Head of Institution</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
