import React, { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient';
import { UserRole } from '../types';
import { Search, RefreshCw, ChevronLeft, ChevronRight, ShieldCheck, AlertCircle } from 'lucide-react';

type AuditLog = {
  id: string;
  action: string;
  category: string;
  actor_id: string;
  actor_name: string;
  actor_role: string;
  details: string;
  ip_address?: string | null;
  timestamp: string;
};
type Props = { currentRole: UserRole };

export const AuditHistoryView: React.FC<Props> = ({ currentRole }) => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ page: String(page), limit: '50' });
    if (search.trim()) params.set('search', search.trim());
    if (category) params.set('category', category);
    if (action) params.set('action', action);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const response = await apiClient.get<{ logs: AuditLog[]; pagination?: { total: number; totalPages: number } }>(`/api/v1/audit-logs?${params.toString()}`);
    if (response.status !== 200 || !response.data) {
      setError(response.error || 'Audit history could not be loaded from the server.');
      setLogs([]);
      setTotal(0);
      setTotalPages(0);
    } else {
      setLogs(Array.isArray(response.data.logs) ? response.data.logs : []);
      setTotal(Number(response.data.pagination?.total || 0));
      setTotalPages(Number(response.data.pagination?.totalPages || 0));
    }
    setLoading(false);
  }, [page, search, category, action, from, to]);

  useEffect(() => { void load(); }, [load]);

  const formatDate = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Unknown time' : date.toLocaleString();
  };
  const exportCsv = () => {
    const header = ['Timestamp', 'Actor', 'Role', 'Action', 'Category', 'Details', 'IP Address'];
    const rows = logs.map(log => [log.timestamp, log.actor_name, log.actor_role, log.action, log.category, log.details, log.ip_address || '']);
    const csv = [header, ...rows].map(row => row.map(value => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'teqverse-audit-history-page-' + page + '.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xl font-bold text-slate-900 dark:text-white"><ShieldCheck className="w-5 h-5 text-cyan-600" /> Audit History</div>
          <p className="text-xs text-slate-500 mt-1">Server-backed activity records for this institution. Access is restricted to authorized administrators.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">{total.toLocaleString()} records</span>
          <button onClick={exportCsv} disabled={!logs.length} className="px-3 py-2 rounded-lg border text-xs font-semibold disabled:opacity-40">Export current page</button>
          <button onClick={() => void load()} disabled={loading} className="p-2 rounded-lg border" aria-label="Refresh audit history"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
        <div className="relative xl:col-span-2"><Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" /><input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} placeholder="Search actor, action or details" className="w-full rounded-lg border px-3 py-2 pl-9 text-xs bg-transparent" /></div>
        <select value={category} onChange={e => { setCategory(e.target.value); setPage(1); }} className="rounded-lg border px-3 py-2 text-xs bg-transparent"><option value="">All categories</option><option value="student">Student</option><option value="staff">Staff</option><option value="fees">Fees</option><option value="attendance">Attendance</option><option value="security">Security</option><option value="system">System</option></select>
        <select value={action} onChange={e => { setAction(e.target.value); setPage(1); }} className="rounded-lg border px-3 py-2 text-xs bg-transparent"><option value="">All actions</option><option value="CREATE">Create</option><option value="UPDATE">Update</option><option value="DELETE">Delete</option><option value="LOGIN">Login</option><option value="EXPORT">Export</option></select>
        <div className="flex gap-1"><input aria-label="From date" type="date" value={from} onChange={e => { setFrom(e.target.value); setPage(1); }} className="min-w-0 w-1/2 rounded-lg border px-2 py-2 text-xs bg-transparent" /><input aria-label="To date" type="date" value={to} onChange={e => { setTo(e.target.value); setPage(1); }} className="min-w-0 w-1/2 rounded-lg border px-2 py-2 text-xs bg-transparent" /></div>
      </div>

      {error && <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200"><AlertCircle className="w-4 h-4 shrink-0" />{error}</div>}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500"><tr><th className="p-3">Date & Time</th><th className="p-3">User</th><th className="p-3">Role</th><th className="p-3">Action</th><th className="p-3">Category</th><th className="p-3 min-w-64">Details</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={6} className="p-8 text-center text-slate-500">Loading authoritative audit records…</td></tr>
              : logs.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-slate-500">{error ? 'Audit records are unavailable.' : 'No audit records match these filters.'}</td></tr>
              : logs.map(log => <tr key={log.id} className="border-t border-slate-100 dark:border-slate-800 align-top"><td className="p-3 whitespace-nowrap">{formatDate(log.timestamp)}</td><td className="p-3 font-semibold">{log.actor_name || 'Unknown user'}</td><td className="p-3">{log.actor_role || '—'}</td><td className="p-3"><span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-1 font-semibold">{log.action}</span></td><td className="p-3">{log.category}</td><td className="p-3 max-w-xl whitespace-pre-wrap break-words">{log.details}</td></tr>)}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-xs text-slate-500"><span>Page {page} of {Math.max(1,totalPages)}</span><div className="flex items-center gap-2"><button disabled={page <= 1 || loading} onClick={() => setPage(p => Math.max(1,p-1))} className="p-2 rounded-lg border disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button><button disabled={page >= totalPages || loading} onClick={() => setPage(p => p+1)} className="p-2 rounded-lg border disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button></div></div>
      <p className="text-[11px] text-slate-400">Current signed-in role: {currentRole}. This view does not use browser-local audit data as a substitute for server records.</p>
    </div>
  );
};
