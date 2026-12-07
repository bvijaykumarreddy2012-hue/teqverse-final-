import React from 'react';
import { BellRing, CalendarCheck, ShieldAlert } from 'lucide-react';
import { SchoolStoreData } from '../types';
import { AttendanceDefaultersAlertWidget } from '../components/AttendanceDefaultersAlertWidget';

interface AutomatedAlertsViewProps {
  store: SchoolStoreData;
  onNavigate: (tab: any) => void;
}

export const AutomatedAlertsView: React.FC<AutomatedAlertsViewProps> = ({ store, onNavigate }) => {
  const attendanceRows = Array.isArray(store.attendanceRecords) ? store.attendanceRecords : [];
  const studentCount = Array.isArray(store.students) ? store.students.filter(student => !student.isDeleted).length : 0;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-pink-600 dark:text-pink-400 text-xs font-bold uppercase tracking-wider">
              <BellRing className="w-4 h-4" /> Communication & AI
            </div>
            <h1 className="mt-2 text-xl font-black text-slate-900 dark:text-white">Automated Alerts</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Attendance threshold monitoring for this school's recorded attendance data.
            </p>
          </div>
          <button type="button" onClick={() => onNavigate('attendance')} className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white">
            <CalendarCheck className="w-4 h-4" /> Open Attendance
          </button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
            <div className="text-xs text-slate-500">Active student records</div>
            <div className="mt-1 text-xl font-black tabular-nums">{studentCount}</div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
            <div className="text-xs text-slate-500">Attendance records available</div>
            <div className="mt-1 text-xl font-black tabular-nums">{attendanceRows.length}</div>
          </div>
        </div>
      </section>
      <section className="rounded-2xl border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/20 p-4">
        <div className="flex items-start gap-2 text-amber-800 dark:text-amber-300">
          <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
          <p className="text-xs leading-relaxed">
            This screen currently monitors attendance below 75%. SMS, WhatsApp and other scheduled alert channels are not reported as active unless their integrations are separately configured and verified.
          </p>
        </div>
      </section>
      <AttendanceDefaultersAlertWidget store={store} onNavigate={onNavigate} />
    </div>
  );
};

export default AutomatedAlertsView;
