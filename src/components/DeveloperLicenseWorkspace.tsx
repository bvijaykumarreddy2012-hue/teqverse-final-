import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck, AlertTriangle } from 'lucide-react';
import { apiClient } from '../services/apiClient';

interface LicenseRow {
  institution_id: string;
  institution_name?: string;
  license_id?: string;
  plan?: string;
  status?: string;
  issued_at?: string | null;
  expires_at?: string | null;
  is_evaluation?: boolean;
  updated_at?: string | null;
}
interface Props { institutionId: string; }

export const DeveloperLicenseWorkspace: React.FC<Props> = ({ institutionId }) => {
  const [license, setLicense] = useState<LicenseRow | null>(null);
  const [plan, setPlan] = useState<'BASIC'|'PRO'|'PREMIUM'|'ENTERPRISE'>('PRO');
  const [months, setMonths] = useState<3|6|12>(12);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const base = '/api/developer-crm/me/clients/' + encodeURIComponent(institutionId) + '/license';
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await apiClient.get<{success:boolean;license:LicenseRow|null}>(base);
      if (response.status !== 200 || !response.data?.success) {
        setError(response.error || 'License details are unavailable. Confirm client.licenses.manage permission.');
        setLicense(null);
      } else setLicense(response.data.license);
    } catch (err:any) { setError(err?.message || 'Unable to load license details.'); setLicense(null); }
    finally { setLoading(false); }
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  const runAction = async (action:'activate'|'suspend'|'revoke'|'reactivate') => {
    if (action === 'revoke' && !window.confirm('Revoke this school license? School data will remain preserved.')) return;
    if (action === 'suspend' && !window.confirm('Suspend this school license? School data will remain preserved.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = action === 'activate'
        ? await apiClient.post<any>(base + '/activate', {plan,durationMonths:months})
        : await apiClient.patch<any>(base + '/' + action, {});
      if (response.status < 200 || response.status >= 300 || !response.data?.success) {
        setError(response.error || response.data?.error || 'License action was rejected.');
        return;
      }
      setMessage(action === 'activate' ? plan + ' license activated for ' + months + ' months.' : 'License ' + action + ' completed.');
      await load();
    } catch (err:any) { setError(err?.message || 'License action failed.'); }
    finally { setBusy(false); }
  };

  return <div className="mt-6 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h3 className="text-sm font-bold">School license controls</h3><p className="mt-1 text-xs text-slate-400">Owner-granted capability required. Every change is audited; institution data is never deleted.</p></div>
      <button type="button" onClick={()=>void load()} disabled={loading||busy} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"><RefreshCw className="mr-2 inline h-3.5 w-3.5"/>Refresh</button>
    </div>
    {error && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
    {loading ? <p className="rounded-xl border border-slate-800 bg-slate-950/70 p-6 text-center text-xs text-slate-400">Loading license status…</p> :
      <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-[10px] text-slate-500">Institution</p><p className="mt-1 text-sm font-bold">{license?.institution_name || institutionId}</p><p className="mt-1 font-mono text-[10px] text-slate-500">{license?.license_id || 'No license ID'}</p></div>
          <span className="rounded-full border border-sky-500/20 bg-sky-500/10 px-3 py-1.5 text-[10px] font-bold text-sky-200">{license?.status || 'NOT INITIALIZED'} · {license?.plan || 'No plan'}</span>
        </div>
        <p className="text-[11px] text-slate-400">Issued: {license?.issued_at ? new Date(license.issued_at).toLocaleString() : '—'} · Expires: {license?.expires_at ? new Date(license.expires_at).toLocaleString() : 'Not set'}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-[11px] text-slate-400">Plan<select value={plan} onChange={event=>setPlan(event.target.value as typeof plan)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">{(['BASIC','PRO','PREMIUM','ENTERPRISE'] as const).map(value=><option key={value}>{value}</option>)}</select></label>
          <label className="space-y-1 text-[11px] text-slate-400">Duration<select value={months} onChange={event=>setMonths(Number(event.target.value) as 3|6|12)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"><option value={3}>3 months</option><option value={6}>6 months</option><option value={12}>12 months</option></select></label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={()=>void runAction('activate')} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{busy?'Saving…':'Activate / Renew'}</button>
          <button type="button" disabled={busy||license?.status!=='ACTIVE'} onClick={()=>void runAction('suspend')} className="rounded-lg border border-amber-500/40 px-3 py-2 text-xs font-bold text-amber-200 disabled:opacity-40">Suspend</button>
          <button type="button" disabled={busy||!['ACTIVE','TRIAL','SUSPENDED'].includes(String(license?.status||''))} onClick={()=>void runAction('revoke')} className="rounded-lg border border-rose-500/40 px-3 py-2 text-xs font-bold text-rose-200 disabled:opacity-40">Revoke</button>
          <button type="button" disabled={busy||license?.status!=='SUSPENDED'} onClick={()=>void runAction('reactivate')} className="rounded-lg border border-sky-500/40 px-3 py-2 text-xs font-bold text-sky-200 disabled:opacity-40">Reactivate</button>
        </div>
        {message && <p role="status" className="text-xs text-emerald-300"><ShieldCheck className="mr-1 inline h-3.5 w-3.5"/>{message}</p>}
        <p className="flex items-start gap-2 text-[10px] leading-4 text-slate-500"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0"/>Expired or revoked licenses require a new 3, 6, or 12 month activation. Reactivation only resumes a suspended, unexpired license.</p>
      </div>}
  </div>;
};
