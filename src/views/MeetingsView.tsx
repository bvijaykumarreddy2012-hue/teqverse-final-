import React, { useState, useMemo } from 'react';
import {
  Users,
  Plus,
  Printer,
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  FileText,
  AlertCircle,
  X,
  Phone,
  Mail,
  User,
  GraduationCap,
  Trash2,
  Search,
  Filter
} from 'lucide-react';
import { Meeting, SchoolStoreData, Student } from '../types';
import { useTheme } from '../context/ThemeContext';

interface MeetingsViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const MeetingsView: React.FC<MeetingsViewProps> = ({ store, onUpdateStore }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeFilter, setActiveFilter] = useState<'All' | 'Class' | 'Individual' | 'General'>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null);

  // Form State
  const [meetingScope, setMeetingScope] = useState<'General' | 'Class' | 'Individual'>('Class');
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<any>('Parent-Teacher Meeting');
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);
  const [newTime, setNewTime] = useState('10:00 AM - 12:30 PM');
  const [newVenue, setNewVenue] = useState('Conference Hall B / Room 204');
  const [newAgenda, setNewAgenda] = useState('Review academic progression, attendance threshold, and term exam preparations.');

  // Class-wise state
  const [selectedClass, setSelectedClass] = useState(store.classes[0]?.name || 'Grade 10');
  const [selectedSection, setSelectedSection] = useState('A');

  // Individual student state
  const [selectedStudentId, setSelectedStudentId] = useState(store.students[0]?.id || '');

  // Dynamic sections for selected class
  const classSections = useMemo(() => {
    const cls = store.classes.find(c => c.name === selectedClass);
    return cls ? cls.sections : ['A', 'B'];
  }, [store.classes, selectedClass]);

  // Synced students in selected class/section
  const syncedClassStudents = useMemo(() => {
    return store.students.filter(
      s => s.classGrade === selectedClass && (selectedSection === 'All' || s.section === selectedSection)
    );
  }, [store.students, selectedClass, selectedSection]);

  const selectedStudentObj = useMemo(() => {
    return store.students.find(s => s.id === selectedStudentId);
  }, [store.students, selectedStudentId]);

  const handleCreateMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    let participantsStr = 'All Faculty & Members';
    let extraData: Partial<Meeting> = {};

    if (meetingScope === 'Class') {
      participantsStr = `Parents & Teachers of ${selectedClass} (Section ${selectedSection}) [${syncedClassStudents.length} Students Synced]`;
      extraData = {
        meetingScope: 'Class',
        classGrade: selectedClass,
        section: selectedSection
      };
    } else if (meetingScope === 'Individual' && selectedStudentObj) {
      participantsStr = `Parent of ${selectedStudentObj.firstName} ${selectedStudentObj.lastName} (Adm: ${selectedStudentObj.admissionNo}, Father: ${selectedStudentObj.fatherName || 'Parent'})`;
      extraData = {
        meetingScope: 'Individual',
        isIndividual: true,
        classGrade: selectedStudentObj.classGrade,
        section: selectedStudentObj.section,
        studentId: selectedStudentObj.id,
        studentName: `${selectedStudentObj.firstName} ${selectedStudentObj.lastName}`,
        parentName: selectedStudentObj.fatherName || selectedStudentObj.motherName || 'Parent',
        parentPhone: selectedStudentObj.parentPhone
      };
    } else {
      participantsStr = 'Faculty, Academic Council & Administration';
      extraData = {
        meetingScope: 'General'
      };
    }

    const created: Meeting = {
      id: `meet-${Date.now()}`,
      title: newTitle.trim(),
      type: newType,
      date: newDate,
      time: newTime,
      venue: newVenue,
      participants: participantsStr,
      agenda: newAgenda,
      status: 'Scheduled',
      organizedBy: 'Academic Council',
      ...extraData
    };

    onUpdateStore(prev => ({
      ...prev,
      meetings: [created, ...prev.meetings]
    }));

    setIsAddOpen(false);
    setNewTitle('');
  };

  const handleDeleteMeeting = (meetingId: string) => {
    if (window.confirm('Are you sure you want to remove this scheduled meeting?')) {
      onUpdateStore(prev => ({
        ...prev,
        meetings: prev.meetings.filter(m => m.id !== meetingId)
      }));
    }
  };

  // Filtered Meetings
  const filteredMeetings = useMemo(() => {
    return store.meetings.filter(m => {
      const q = searchTerm.toLowerCase();
      const matchesSearch =
        !q ||
        m.title.toLowerCase().includes(q) ||
        (m.participants && m.participants.toLowerCase().includes(q)) ||
        (m.venue && m.venue.toLowerCase().includes(q)) ||
        (m.classGrade && m.classGrade.toLowerCase().includes(q)) ||
        (m.studentName && m.studentName.toLowerCase().includes(q));

      const matchesScope =
        activeFilter === 'All' ||
        (activeFilter === 'Class' && m.meetingScope === 'Class') ||
        (activeFilter === 'Individual' && (m.meetingScope === 'Individual' || m.isIndividual)) ||
        (activeFilter === 'General' && (!m.meetingScope || m.meetingScope === 'General'));

      return matchesSearch && matchesScope;
    });
  }, [store.meetings, searchTerm, activeFilter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border p-5 rounded-2xl transition-colors ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900 shadow-xs'
        }`}
      >
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Users className="w-5 h-5 text-sky-500" />
            Class-Wise & Individual Parent-Teacher Conferences (PTM)
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Schedule institutional conferences, class-wise parent meetings, individual scholar consultations, and sync parent contact rosters.
          </p>
        </div>

        <button
          onClick={() => {
            setNewTitle('Term 1 Academic Progress & PTM Consultation');
            setIsAddOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
        >
          <Plus className="w-4 h-4" />
          Schedule Meeting
        </button>
      </div>

      {/* Scope Filter Tabs and Search Bar */}
      <div
        className={`border p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 ${
          isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
        }`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <Filter className="w-3.5 h-3.5 text-sky-500" />
            Meeting Category:
          </span>
          <div className="flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold">
            {(['All', 'Class', 'Individual', 'General'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveFilter(tab)}
                className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                  activeFilter === tab
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab === 'All' ? 'All Meetings' : tab === 'Class' ? 'Class-Wise PTM' : tab === 'Individual' ? 'Individual Scholar PTM' : 'General / Staff'}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search meetings, classes, scholars..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className={`w-full border rounded-xl pl-9 pr-3 py-1.5 text-xs outline-none ${
              isDark
                ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500'
                : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
            }`}
          />
        </div>
      </div>

      {/* Grid of Meetings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredMeetings.length === 0 ? (
          <div className="col-span-2 text-center py-12 text-slate-400 text-xs">
            No scheduled meetings match the current filter.
          </div>
        ) : (
          filteredMeetings.map(m => {
            const isClassWise = m.meetingScope === 'Class';
            const isInd = m.meetingScope === 'Individual' || m.isIndividual;

            return (
              <div
                key={m.id}
                className={`border rounded-2xl p-5 hover:border-sky-500/40 transition-all flex flex-col justify-between ${
                  isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                        {m.type}
                      </span>
                      {isClassWise && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center gap-1">
                          <GraduationCap className="w-3 h-3" />
                          {m.classGrade} {m.section && `• Sec ${m.section}`}
                        </span>
                      )}
                      {isInd && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center gap-1">
                          <User className="w-3 h-3" />
                          Individual: {m.studentName}
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        m.status === 'Scheduled'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {m.status}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900 dark:text-white font-['Outfit']">{m.title}</h3>

                  <div className="grid grid-cols-2 gap-2 mt-3 text-xs text-slate-700 dark:text-slate-300">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                      <span>{m.date}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                      <span>{m.time}</span>
                    </div>
                    <div className="col-span-2 flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span className="truncate">Venue: {m.venue}</span>
                    </div>
                  </div>

                  {/* Individual Parent Info if applicable */}
                  {isInd && (m.parentName || m.parentPhone) && (
                    <div className="mt-2.5 p-2 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-[11px] text-purple-900 dark:text-purple-300 flex items-center justify-between">
                      <div>
                        <span>Parent: <strong>{m.parentName || 'Guardian'}</strong></span>
                      </div>
                      {m.parentPhone && (
                        <a href={`tel:${m.parentPhone}`} className="flex items-center gap-1 font-mono text-sky-600 dark:text-sky-400 hover:underline">
                          <Phone className="w-3 h-3" />
                          {m.parentPhone}
                        </a>
                      )}
                    </div>
                  )}

                  <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">Agenda:</span>
                    {m.agenda}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400 truncate max-w-[220px]" title={m.participants}>
                    {m.participants}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSelectedMeeting(m)}
                      className="px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-700 dark:text-slate-200 font-semibold cursor-pointer border border-sky-200 dark:border-slate-700 transition-colors"
                    >
                      Notice & Roster
                    </button>
                    <button
                      onClick={() => handleDeleteMeeting(m.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition-colors"
                      title="Delete meeting"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Printable Notice / MoM & Parent Roster Modal */}
      {selectedMeeting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-7 shadow-2xl print:m-0 print:p-0">
            <div className="text-center border-b-2 border-slate-900 pb-4 mb-4">
              <h2 className="text-xl font-black font-['Outfit']">{store.profile.name}</h2>
              <p className="text-xs text-slate-600 font-medium">
                {store.profile.address}, {store.profile.city} • Affiliation: {store.profile.affiliationNo}
              </p>
              <div className="inline-block px-3 py-0.5 bg-slate-100 border border-slate-300 rounded font-bold text-xs uppercase tracking-wider mt-2">
                Official Meeting Notice & Conference Circular
              </div>
            </div>

            <div className="space-y-4 text-xs text-slate-800">
              <div>
                <span className="font-bold text-slate-500 block uppercase text-[10px]">Subject</span>
                <span className="font-extrabold text-base text-slate-950">{selectedMeeting.title}</span>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Date & Time</span>
                  <span className="font-semibold text-slate-900">{selectedMeeting.date} ({selectedMeeting.time})</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Venue</span>
                  <span className="font-semibold text-slate-900">{selectedMeeting.venue}</span>
                </div>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1">Detailed Agenda:</span>
                <p className="leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200">
                  {selectedMeeting.agenda}
                </p>
              </div>

              {/* Class-wise Synced Parents Directory Table */}
              {selectedMeeting.meetingScope === 'Class' && selectedMeeting.classGrade && (
                <div>
                  <span className="font-bold text-slate-900 block mb-1.5 uppercase text-[10px] tracking-wider">
                    Synced Scholars & Parent Contact Register ({selectedMeeting.classGrade} {selectedMeeting.section ? `- Sec ${selectedMeeting.section}` : ''}):
                  </span>
                  <div className="border border-slate-200 rounded-lg overflow-hidden max-h-48 overflow-y-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[9px]">
                        <tr>
                          <th className="p-2">Scholar Name</th>
                          <th className="p-2">Admission No</th>
                          <th className="p-2">Parent / Guardian</th>
                          <th className="p-2">Contact Phone</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {store.students
                          .filter(
                            s =>
                              s.classGrade === selectedMeeting.classGrade &&
                              (!selectedMeeting.section || selectedMeeting.section === 'All' || s.section === selectedMeeting.section)
                          )
                          .map(s => (
                            <tr key={s.id} className="hover:bg-slate-50">
                              <td className="p-2 font-bold">{s.firstName} {s.lastName}</td>
                              <td className="p-2 font-mono text-slate-600">{s.admissionNo}</td>
                              <td className="p-2">{s.fatherName || s.motherName || 'Parent'}</td>
                              <td className="p-2 font-mono">{s.parentPhone || 'N/A'}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Individual Scholar Synced Details */}
              {(selectedMeeting.meetingScope === 'Individual' || selectedMeeting.isIndividual) && selectedMeeting.studentName && (
                <div className="bg-purple-50 border border-purple-200 rounded-xl p-3.5 space-y-2">
                  <div className="font-bold text-purple-900 text-xs">
                    Individual Consultation with: {selectedMeeting.studentName}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-purple-800">
                    <div>Class / Section: <strong>{selectedMeeting.classGrade} - {selectedMeeting.section}</strong></div>
                    <div>Parent Name: <strong>{selectedMeeting.parentName || 'Guardian'}</strong></div>
                    <div>Parent Phone: <strong>{selectedMeeting.parentPhone || 'N/A'}</strong></div>
                  </div>
                </div>
              )}

              <div className="pt-4 flex items-center justify-between text-xs text-slate-600">
                <div>
                  <span className="text-[10px] text-slate-400">Published by {selectedMeeting.organizedBy}</span>
                </div>
                <div className="text-center">
                  <div className="w-32 border-b border-slate-600 mb-1" />
                  <span className="font-bold text-[11px] text-slate-900">Principal Office</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-6 mt-4 border-t border-slate-200 print:hidden">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print Circular & Roster
              </button>
              <button
                onClick={() => setSelectedMeeting(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Schedule Meeting Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-sky-500" />
                <h3 className="text-base font-bold">Schedule School Conference / Meeting</h3>
              </div>
              <button
                onClick={() => setIsAddOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateMeeting} className="space-y-3.5 text-xs">
              {/* Meeting Scope Mode Selection */}
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Meeting Scope / Type *
                </label>
                <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setMeetingScope('Class')}
                    className={`py-1.5 rounded-lg font-bold text-center cursor-pointer transition-all ${
                      meetingScope === 'Class'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Class-Wise
                  </button>
                  <button
                    type="button"
                    onClick={() => setMeetingScope('Individual')}
                    className={`py-1.5 rounded-lg font-bold text-center cursor-pointer transition-all ${
                      meetingScope === 'Individual'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Individual Scholar
                  </button>
                  <button
                    type="button"
                    onClick={() => setMeetingScope('General')}
                    className={`py-1.5 rounded-lg font-bold text-center cursor-pointer transition-all ${
                      meetingScope === 'General'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    General / Staff
                  </button>
                </div>
              </div>

              {/* Dynamic Scope Pickers */}
              {meetingScope === 'Class' && (
                <div className="p-3 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-xl space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Class / Grade *</label>
                      <select
                        value={selectedClass}
                        onChange={e => setSelectedClass(e.target.value)}
                        className={`w-full border rounded-lg px-2.5 py-1.5 outline-none cursor-pointer ${
                          isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      >
                        {store.classes.map(c => (
                          <option key={c.id} value={c.name}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Section *</label>
                      <select
                        value={selectedSection}
                        onChange={e => setSelectedSection(e.target.value)}
                        className={`w-full border rounded-lg px-2.5 py-1.5 outline-none cursor-pointer ${
                          isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      >
                        <option value="All">All Sections</option>
                        {classSections.map(sec => (
                          <option key={sec} value={sec}>Section {sec}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="text-[11px] text-sky-700 dark:text-sky-300 font-medium">
                    ✓ Synced with {syncedClassStudents.length} scholars & parent phone records for this class.
                  </div>
                </div>
              )}

              {meetingScope === 'Individual' && (
                <div className="p-3 bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 rounded-xl space-y-2">
                  <label className="block text-slate-700 dark:text-slate-300 font-bold">
                    Select Scholar (Synchronizes Parent & Details) *
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={e => setSelectedStudentId(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none cursor-pointer ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    {store.students.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.firstName} {s.lastName} ({s.admissionNo} • {s.classGrade}-{s.section})
                      </option>
                    ))}
                  </select>
                  {selectedStudentObj && (
                    <div className="text-[11px] text-purple-900 dark:text-purple-300">
                      Father/Mother: <strong>{selectedStudentObj.fatherName || 'Parent'}</strong> • Phone: <strong className="font-mono">{selectedStudentObj.parentPhone}</strong>
                    </div>
                  )}
                </div>
              )}

              {/* Title */}
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Meeting Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Mid-Term Academic Review & Career Counseling"
                  value={newTitle}
                  onChange={e => setNewTitle(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none font-medium ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              {/* Category */}
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Meeting Type</label>
                <select
                  value={newType}
                  onChange={e => setNewType(e.target.value as any)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none cursor-pointer ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="Parent-Teacher Meeting">Parent-Teacher Meeting (PTM)</option>
                  <option value="Staff Meeting">Staff & Faculty Meeting</option>
                  <option value="Principal Meeting">Principal Committee Meeting</option>
                  <option value="Management Meeting">Management & Trustee Assembly</option>
                  <option value="Academic Committee">Academic Committee</option>
                </select>
              </div>

              {/* Date & Time */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Date</label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={e => setNewDate(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none font-mono ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Time Range</label>
                  <input
                    type="text"
                    value={newTime}
                    onChange={e => setNewTime(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              {/* Venue */}
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Venue / Room</label>
                <input
                  type="text"
                  value={newVenue}
                  onChange={e => setNewVenue(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              {/* Agenda */}
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Agenda & Notes</label>
                <textarea
                  rows={3}
                  value={newAgenda}
                  onChange={e => setNewAgenda(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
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
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                >
                  Schedule Meeting
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
