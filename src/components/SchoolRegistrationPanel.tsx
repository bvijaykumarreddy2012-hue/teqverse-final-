import React, { useState } from 'react';
import { Building2, X, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';

interface Props { isDark: boolean; }

export const SchoolRegistrationPanel: React.FC<Props> = ({ isDark }) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<any>(null);
  const [form, setForm] = useState({
    schoolName: '', contactName: '', email: '', mobile: '',
    username: '', password: '',
    address: '', city: '', state: '', country: 'India'
  });
  const fieldClass = `w-full rounded-lg border px-3 py-2 text-xs outline-none focus:border-sky-500 ${isDark ? 'bg-slate-950 border-slate-700 text-white placeholder:text-slate-500' : 'bg-white border-slate-300 text-slate-900'}`;
  const update = (key: string, value: string) => setForm(old => ({ ...old, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const response = await fetch('/api/auth/register-school', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Registration failed. Please try again.');
      setResult(data);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to the registration service.');
    } finally {
      setLoading(false);
    }
  };

  return <>
    <div className="mt-3 text-center">
      <span className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>New school to TEQVERSE? </span>
      <button type="button" onClick={() => { setOpen(true); setResult(null); setError(''); }}
        className="text-xs font-bold text-sky-500 hover:text-sky-400 underline underline-offset-2">
        Create School Account · 7-Day Free Trial
      </button>
    </div>
    {open && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3">
      <div className={`w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border shadow-2xl ${isDark ? 'bg-slate-900 border-slate-700 text-white' : 'bg-white border-slate-200 text-slate-900'}`}>
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-700/30 p-4 bg-inherit">
          <div><h2 className="text-base font-bold flex items-center gap-2"><Building2 className="w-5 h-5 text-sky-500"/> Register Your School</h2>
            <p className="text-[11px] opacity-70 mt-1">Start your 7-day TEQVERSE School ERP trial</p></div>
          <button type="button" onClick={() => setOpen(false)} className="p-2 rounded-lg hover:bg-slate-500/10" aria-label="Close"><X className="w-4 h-4"/></button>
        </div>
        <div className="p-4">
          {result ? <div className="space-y-3">
            <div className="flex items-center gap-2 text-emerald-500 font-bold"><CheckCircle2 className="w-5 h-5"/> School registered successfully</div>
            <p className="text-xs opacity-80">{result.message}</p>
            <div className="rounded-xl border border-slate-500/20 p-3 space-y-2 text-xs">
              <div className="flex justify-between gap-3"><span className="opacity-60">School ID</span><strong className="font-mono">{result.schoolId}</strong></div>
              <div className="flex justify-between gap-3"><span className="opacity-60">Admin username</span><strong className="font-mono">{result.username}</strong></div>
              <div className="flex justify-between gap-3"><span className="opacity-60">Trial</span><strong>7 days</strong></div>
            </div>
            <p className="text-[11px] opacity-70">Check your registered email and open the verification link. Your chosen username and password will be ready to use after email verification. The link expires in 48 hours.</p>
            <button onClick={() => setOpen(false)} className="w-full rounded-lg bg-sky-600 py-2.5 text-xs font-bold text-white">Back to Login</button>
          </div> : <form onSubmit={submit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-[11px] font-semibold">School name *<input required maxLength={200} className={fieldClass} value={form.schoolName} onChange={e=>update('schoolName',e.target.value)} placeholder="School / Institution name"/></label>
              <label className="text-[11px] font-semibold">Contact person *<input required maxLength={160} className={fieldClass} value={form.contactName} onChange={e=>update('contactName',e.target.value)} placeholder="Principal / Administrator"/></label>
              <label className="text-[11px] font-semibold">Official email *<input required type="email" maxLength={254} className={fieldClass} value={form.email} onChange={e=>update('email',e.target.value)} placeholder="school@example.com"/></label>
              <label className="text-[11px] font-semibold">Mobile number *<input required type="tel" maxLength={32} className={fieldClass} value={form.mobile} onChange={e=>update('mobile',e.target.value)} placeholder="+91 9876543210"/></label>
              <label className="text-[11px] font-semibold">Choose admin username *<input required minLength={3} maxLength={32} pattern="[A-Za-z][A-Za-z0-9._-]{2,31}" autoComplete="username" className={fieldClass} value={form.username} onChange={e=>update('username',e.target.value)} placeholder="e.g. greenvalley.admin"/></label>
              <label className="text-[11px] font-semibold">Create password *<input required type="password" minLength={8} maxLength={128} autoComplete="new-password" className={fieldClass} value={form.password} onChange={e=>update('password',e.target.value)} placeholder="At least 8 characters, include a number"/></label>
              <label className="text-[11px] font-semibold sm:col-span-2">School address *<input required maxLength={500} className={fieldClass} value={form.address} onChange={e=>update('address',e.target.value)} placeholder="Building, street, area"/></label>
              <label className="text-[11px] font-semibold">City / District *<input required maxLength={100} className={fieldClass} value={form.city} onChange={e=>update('city',e.target.value)} placeholder="City"/></label>
              <label className="text-[11px] font-semibold">State *<input required maxLength={100} className={fieldClass} value={form.state} onChange={e=>update('state',e.target.value)} placeholder="State"/></label>
            </div>
            {error && <div className="flex gap-2 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-500"><AlertCircle className="w-4 h-4 shrink-0"/>{error}</div>}
            <p className="text-[10px] opacity-60">Choose a unique username and password. Your password is securely hashed and never emailed. Verify your email before signing in. One trial per registered school; school data remains preserved after the trial expires.</p>
            <button disabled={loading} className="w-full flex items-center justify-center gap-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 py-2.5 text-xs font-bold text-white">
              {loading ? <><Loader2 className="w-4 h-4 animate-spin"/> Registering…</> : 'Register School & Start 7-Day Trial'}
            </button>
          </form>}
        </div>
      </div>
    </div>}
  </>;
};
