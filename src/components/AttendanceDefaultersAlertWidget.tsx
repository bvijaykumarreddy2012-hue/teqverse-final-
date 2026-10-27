import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Users,
  ChevronDown,
  ChevronUp,
  Phone,
  MessageSquare,
  ExternalLink,
  RefreshCw,
  Printer,
  CheckCircle2,
  Calendar,
  AlertCircle
} from 'lucide-react';
import { SchoolStoreData, Student } from '../types';
import { useTheme } from '../context/ThemeContext';
import { apiClient } from '../services/apiClient';

interface DefaulterScholar {
  studentId: string;
  studentName: string;
  admissionNo: string;
  classGrade: string;
  section: string;
  totalDays: number;
  presentDays: number;
  absentDays: number;
  percentage: number;
  shortfallDays: number;
  parentName?: string;
  parentPhone?: string;
}

interface AttendanceDefaultersAlertWidgetProps {
  store: SchoolStoreData;
  onNavigate: (tab: any) => void;
}

export const AttendanceDefaultersAlertWidget: React.FC<AttendanceDefaultersAlertWidgetProps> = ({
  store,
  onNavigate
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [defaulters, setDefaulters] = useState<DefaulterScholar[]>([]);
  const [loading, setLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(true);
  const [reEvaluating, setReEvaluating] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const fetchDefaulters = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<{ success: boolean; defaulters: DefaulterScholar[] }>('/api/attendance/defaulters');
      if (res.data?.defaulters && Array.isArray(res.data.defaulters)) {
        setDefaulters(res.data.defaulters);
      } else {
        computeOfflineDefaulters();
      }
    } catch {
      computeOfflineDefaulters();
    } finally {
      setLoading(false);
    }
  };

  const computeOfflineDefaulters = () => {
    // Offline / fallback calculation using store
    const attendance = store.attendanceRecords || [];
    const students = store.students || [];
    const studentMap = new Map(students.map(s => [s.id, s]));

    const counts = new Map<string, { total: number; present: number; name: string; class: string; sec: string }>();

    for (const a of attendance) {
      const sid = a.studentId || (a as any).student_id;
      if (!sid) continue;

      if (!counts.has(sid)) {
        counts.set(sid, {
          total: 0,
          present: 0,
          name: a.studentName || (a as any).student_name || 'Scholar',
          class: a.classGrade || (a as any).class_grade || '',
          sec: a.section || 'A'
        });
      }

      const c = counts.get(sid)!;
      c.total += 1;
      const st = String(a.status || '').toUpperCase();
      if (st === 'PRESENT') c.present += 1;
      else if (st === 'LATE' || st === 'HALF_DAY') c.present += 0.5;
    }

    const list: DefaulterScholar[] = [];
    for (const [sid, c] of counts.entries()) {
      if (c.total >= 3) {
        const pct = Math.round((c.present / c.total) * 1000) / 10;
        if (pct < 75.0) {
          const st = studentMap.get(sid);
          const shortfall = Math.max(1, Math.ceil(3 * c.total - 4 * c.present));
          list.push({
            studentId: sid,
            studentName: st?.name || `${st?.firstName || ''} ${st?.lastName || ''}`.trim() || c.name,
            admissionNo: st?.admissionNo || '',
            classGrade: st?.classGrade || c.class,
            section: st?.section || c.sec,
            totalDays: c.total,
            presentDays: c.present,
            absentDays: c.total - c.present,
            percentage: pct,
            shortfallDays: shortfall,
            parentName: st?.parentName || st?.fatherName || 'Guardian',
            parentPhone: st?.parentPhone || st?.fatherPhone || st?.emergencyContact || ''
          });
        }
      }
    }

    setDefaulters(list);
  };

  useEffect(() => {
    fetchDefaulters();
  }, [store.attendanceRecords]);

  const handleManualReEvaluate = async () => {
    setReEvaluating(true);
    setActionNotice(null);
    try {
      const res = await apiClient.post<{ success: boolean; message: string; defaulters: DefaulterScholar[] }>(
        '/api/attendance/check-alerts',
        {}
      );
      if (res.data?.defaulters) {
        setDefaulters(res.data.defaulters);
      }
      setActionNotice(res.data?.message || 'Attendance deficit check completed.');
      setTimeout(() => setActionNotice(null), 5000);
    } catch (err: any) {
      setActionNotice('Evaluated offline data.');
      computeOfflineDefaulters();
    } finally {
      setReEvaluating(false);
    }
  };

  if (defaulters.length === 0 && !loading) {
    return null; // When 100% compliant, keep dashboard clean without clutter
  }

  return (
    <div
      className={`rounded-2xl border transition-all overflow-hidden ${
        isDark
          ? 'bg-gradient-to-r from-rose-950/40 via-slate-900 to-amber-950/30 border-rose-500/40 shadow-lg'
          : 'bg-gradient-to-r from-rose-50 via-white to-amber-50 border-rose-300 shadow-sm'
      }`}
    >
      {/* Banner Top Header */}
      <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="p-2.5 rounded-xl bg-rose-500/20 text-rose-500 border border-rose-500/30 shrink-0 animate-pulse">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-400 border border-rose-500/30">
                Statutory Defaulter Alert (&lt;75%)
              </span>
              <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
                CBSE/State Board Statutory Threshold
              </span>
            </div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white mt-1 flex items-center gap-2">
              <span>{defaulters.length} Scholars are currently below 75% Term Attendance</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white font-mono">
                Action Required
              </span>
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Automated notifications have been dispatched. Parents must be notified to prevent academic exam debarment.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleManualReEvaluate}
            disabled={reEvaluating}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-900/80 hover:bg-slate-800 text-slate-200 border-slate-700'
                : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300 shadow-xs'
            }`}
            title="Re-run background evaluation"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reEvaluating ? 'animate-spin' : ''}`} />
            <span>{reEvaluating ? 'Evaluating...' : 'Re-Check'}</span>
          </button>

          <button
            onClick={() => onNavigate('attendance')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Open Roll Call</span>
          </button>

          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white transition-colors cursor-pointer"
            title={isExpanded ? 'Collapse' : 'Expand'}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {actionNotice && (
        <div className="px-5 py-2 bg-emerald-500/10 text-emerald-400 border-t border-emerald-500/20 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{actionNotice}</span>
        </div>
      )}

      {/* Expanded Table */}
      {isExpanded && (
        <div className="border-t border-rose-500/20 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr
                className={`text-[10px] font-black uppercase tracking-wider ${
                  isDark
                    ? 'bg-slate-950/60 text-slate-400 border-b border-slate-800'
                    : 'bg-rose-50/70 text-slate-600 border-b border-rose-200'
                }`}
              >
                <th className="px-4 py-2.5">Scholar</th>
                <th className="px-4 py-2.5">Class & Section</th>
                <th className="px-4 py-2.5">Attendance %</th>
                <th className="px-4 py-2.5">Recorded Days</th>
                <th className="px-4 py-2.5">Recovery Days Needed</th>
                <th className="px-4 py-2.5">Parent Contact</th>
                <th className="px-4 py-2.5 text-right">Intervention</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/60">
              {defaulters.map(d => (
                <tr key={d.studentId} className="hover:bg-rose-500/5 transition-colors">
                  <td className="px-4 py-2.5">
                    <div className="font-bold text-slate-900 dark:text-white">{d.studentName}</div>
                    <div className="text-[10px] text-slate-400">Adm: {d.admissionNo || 'N/A'}</div>
                  </td>

                  <td className="px-4 py-2.5 font-medium">
                    {d.classGrade} - {d.section}
                  </td>

                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-rose-500 text-xs">{d.percentage}%</span>
                      <div className="w-16 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-rose-500 rounded-full"
                          style={{ width: `${Math.min(100, d.percentage)}%` }}
                        />
                      </div>
                    </div>
                  </td>

                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                    <span className="font-mono font-bold text-emerald-500">{d.presentDays}</span> / {d.totalDays} Days
                  </td>

                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500 font-mono font-bold text-[11px] border border-amber-500/30">
                      +{d.shortfallDays} Present Days
                    </span>
                  </td>

                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-800 dark:text-slate-200">{d.parentName || 'Parent'}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{d.parentPhone || 'Phone Not Found'}</div>
                  </td>

                  <td className="px-4 py-2.5 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {d.parentPhone && (
                        <a
                          href={`https://wa.me/${d.parentPhone.replace(/\D/g, '')}?text=${encodeURIComponent(
                            `Notice from ${store.profile.name}: Dear Parent, your ward ${d.studentName} (Class ${d.classGrade}-${d.section}) has an attendance of ${d.percentage}%, which is below the mandatory 75% requirement. Please ensure regular attendance to avoid exam debarment.`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 transition-all cursor-pointer"
                          title="Send WhatsApp Defaulter Notice"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        onClick={() => onNavigate('attendance')}
                        className="px-2.5 py-1 rounded-lg bg-sky-600/15 hover:bg-sky-600/25 text-sky-400 border border-sky-600/30 font-bold text-[10px] transition-all cursor-pointer"
                      >
                        Roll Call
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
