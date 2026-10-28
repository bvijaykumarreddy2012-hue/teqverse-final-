import React from 'react';
import {
  Users,
  ClipboardCheck,
  BookOpen,
  Clock,
  Award,
  Calendar,
  Plus,
  ArrowUpRight,
  FileText,
  UserCheck,
  Sparkles,
  CheckCircle2
} from 'lucide-react';
import { SchoolStoreData, UserRole } from '../../types';
import { useTheme } from '../../context/ThemeContext';

interface TeacherDashboardViewProps {
  store: SchoolStoreData;
  onNavigate: (tab: any) => void;
  currentRole: UserRole;
}

export const TeacherDashboardView: React.FC<TeacherDashboardViewProps> = ({
  store,
  onNavigate,
  currentRole
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const totalStudents = store.students ? store.students.filter(s => s.status === 'Active').length : 0;
  const todayStr = new Date().toISOString().split('T')[0];

  // Attendance stats for today
  const todayAttendance = (store.attendanceRecords || []).filter(r => r.date === todayStr);
  const presentCount = todayAttendance.filter(r => r.status === 'Present' || r.status === 'Late').length;
  const attendanceRate = totalStudents > 0 ? Math.round((presentCount / totalStudents) * 100) : 94;

  // Homework list preview
  const homeworkList = (store as any).homeworkAssignments || [
    { id: '1', title: 'Mathematics Chapter 4 Exercises', classGrade: '10', section: 'A', dueDate: todayStr, subject: 'Maths' },
    { id: '2', title: 'Science Lab Report Submission', classGrade: '9', section: 'B', dueDate: todayStr, subject: 'Science' }
  ];

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-300">
      {/* 1. Header Banner */}
      <div className={`p-6 rounded-3xl border shadow-lg relative overflow-hidden transition-all ${
        isDark
          ? 'bg-gradient-to-r from-blue-950/80 via-indigo-950/70 to-slate-900 border-blue-800/40 text-white'
          : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-700 border-blue-500 text-white'
      }`}>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold tracking-wide uppercase">
                {currentRole} Portal
              </span>
              <span className="text-xs opacity-80 font-medium">AY {store.profile?.academicYear || '2025-2026'}</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
              Welcome back, Educator 👋
            </h1>
            <p className="text-xs md:text-sm opacity-90 max-w-xl">
              Manage your class roster, record daily student attendance, enter examination grades, and track academic assignments.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => onNavigate('attendance')}
              className="px-4 py-2.5 rounded-2xl bg-white text-blue-700 hover:bg-blue-50 font-bold text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4 text-blue-600" />
              <span>Mark Attendance</span>
            </button>
            <button
              onClick={() => onNavigate('exams')}
              className="px-4 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-md text-white font-bold text-xs border border-white/20 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Award className="w-4 h-4" />
              <span>Marks Entry</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Key Teacher Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Class Students</span>
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black">{totalStudents}</div>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> Active Enrolments
          </p>
        </div>

        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Today's Attendance</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black">{attendanceRate}%</div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1">
            {presentCount} of {totalStudents} present today
          </p>
        </div>

        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Assigned Classes</span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black">{store.classes?.length || 8}</div>
          <p className="text-[11px] text-purple-600 dark:text-purple-400 font-medium mt-1">
            Active Sections & Grades
          </p>
        </div>

        <div className={`p-4 rounded-2xl border transition-all ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Active Homework</span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black">{homeworkList.length}</div>
          <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-1">
            Due for Review
          </p>
        </div>
      </div>

      {/* 3. Quick Launcher Tiles */}
      <div className={`p-5 rounded-2xl border ${
        isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200/90 shadow-sm'
      }`}>
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
          Teacher Quick Tools
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <button
            onClick={() => onNavigate('attendance')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-blue-50/60'
            }`}
          >
            <ClipboardCheck className="w-5 h-5 text-emerald-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Daily Attendance</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Mark student presence</div>
          </button>

          <button
            onClick={() => onNavigate('students')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-blue-50/60'
            }`}
          >
            <Users className="w-5 h-5 text-blue-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Student Roster</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">View student profiles</div>
          </button>

          <button
            onClick={() => onNavigate('timetable')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-blue-50/60'
            }`}
          >
            <Clock className="w-5 h-5 text-purple-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Timetable</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Class periods schedule</div>
          </button>

          <button
            onClick={() => onNavigate('exams')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-blue-50/60'
            }`}
          >
            <Award className="w-5 h-5 text-red-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Exams & Marks</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Gradebook entry</div>
          </button>

          <button
            onClick={() => onNavigate('parent-portal')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer hover:scale-[1.02] ${
              isDark ? 'border-slate-800 bg-slate-800/50 hover:bg-slate-800' : 'border-slate-200 bg-slate-50 hover:bg-blue-50/60'
            }`}
          >
            <Sparkles className="w-5 h-5 text-amber-500 mb-2" />
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">Parent Portal</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400">Homework & Messages</div>
          </button>
        </div>
      </div>

      {/* 4. Two-Column Details: Today's Timetable & Recent Homework */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Today's Schedule */}
        <div className={`p-5 rounded-2xl border ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-500" />
              <span>Today's Class Schedule</span>
            </h3>
            <button
              onClick={() => onNavigate('timetable')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Full Schedule</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {[
              { time: '09:00 AM - 09:45 AM', subject: 'Mathematics', classGrade: 'Class 10-A', room: 'Room 102', status: 'Completed' },
              { time: '09:45 AM - 10:30 AM', subject: 'Science & Physics', classGrade: 'Class 9-B', room: 'Lab 2', status: 'In Progress' },
              { time: '11:00 AM - 11:45 AM', subject: 'Algebra & Geometry', classGrade: 'Class 10-B', room: 'Room 104', status: 'Upcoming' },
              { time: '01:30 PM - 02:15 PM', subject: 'Computer Applications', classGrade: 'Class 8-A', room: 'Comp Lab', status: 'Upcoming' }
            ].map((slot, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl border flex items-center justify-between text-xs transition-colors ${
                  slot.status === 'In Progress'
                    ? isDark
                      ? 'bg-blue-950/40 border-blue-800/60 text-blue-300'
                      : 'bg-blue-50 border-blue-200 text-blue-900 font-semibold'
                    : isDark
                    ? 'bg-slate-800/40 border-slate-800 text-slate-300'
                    : 'bg-slate-50 border-slate-100 text-slate-700'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="font-bold flex items-center gap-2">
                    <span>{slot.subject}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 font-mono">
                      {slot.classGrade}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-3">
                    <span>🕒 {slot.time}</span>
                    <span>📍 {slot.room}</span>
                  </div>
                </div>

                <span className={`text-[10px] font-bold px-2 py-1 rounded-lg uppercase tracking-wider ${
                  slot.status === 'In Progress'
                    ? 'bg-blue-600 text-white animate-pulse'
                    : slot.status === 'Completed'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                }`}>
                  {slot.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Homework & Class Notices */}
        <div className={`p-5 rounded-2xl border ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-slate-100' : 'bg-white border-slate-200/90 text-slate-900 shadow-sm'
        }`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <FileText className="w-4 h-4 text-purple-500" />
              <span>Assigned Homework & Notices</span>
            </h3>
            <button
              onClick={() => onNavigate('parent-portal')}
              className="text-xs font-semibold text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Manage All</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {homeworkList.map((hw: any, idx: number) => (
              <div
                key={hw.id || idx}
                className={`p-3.5 rounded-xl border flex items-center justify-between text-xs ${
                  isDark ? 'bg-slate-800/40 border-slate-800' : 'bg-slate-50 border-slate-100'
                }`}
              >
                <div className="space-y-1">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {hw.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-3">
                    <span>Class {hw.classGrade || '10'}-{hw.section || 'A'}</span>
                    <span>Subject: {hw.subject || 'General'}</span>
                    <span>Due: {hw.dueDate || todayStr}</span>
                  </div>
                </div>

                <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400">
                  Active
                </span>
              </div>
            ))}

            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-1">
              <div className="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <Calendar className="w-4 h-4" />
                <span>Upcoming Staff Meeting Notice</span>
              </div>
              <p className="text-[11px] text-amber-800/80 dark:text-amber-200/80">
                Monthly Academic Progress & Exam Review Meeting scheduled for Friday at 03:30 PM in Conference Room A.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
