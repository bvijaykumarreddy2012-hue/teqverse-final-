import React, { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../services/apiClient';

interface Props {
  studentId: string;
  currentRole: string;
}

type BehaviourRecord = {
  id: string;
  incident_date: string;
  category: string;
  severity: string;
  description: string;
  action_taken: string;
  follow_up_date?: string | null;
  status: string;
};

type CounsellingRecord = {
  id: string;
  session_date: string;
  counsellor_name: string;
  reason: string;
  notes: string;
  outcome: string;
  next_review_date?: string | null;
  confidentiality_level: string;
};

const fieldClass = "w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100";
const labelClass = "block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1";

export const StudentBehaviourCounsellingSection: React.FC<Props> = ({ studentId, currentRole }) => {
  const canViewBehaviour = ['Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Teacher', 'Class Teacher'].includes(currentRole);
  const canViewCounselling = ['Super Admin', 'School Admin', 'Principal', 'Vice Principal', 'Counsellor', 'Counselor', 'School Counsellor'].includes(currentRole);
  const [behaviour, setBehaviour] = useState<BehaviourRecord[]>([]);
  const [counselling, setCounselling] = useState<CounsellingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingBehaviour, setEditingBehaviour] = useState<string | null>(null);
  const [editingCounselling, setEditingCounselling] = useState<string | null>(null);

  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState('GENERAL');
  const [severity, setSeverity] = useState('LOW');
  const [description, setDescription] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [behaviourStatus, setBehaviourStatus] = useState('OPEN');

  const [sessionDate, setSessionDate] = useState(new Date().toISOString().slice(0, 10));
  const [counsellorName, setCounsellorName] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [outcome, setOutcome] = useState('');
  const [nextReviewDate, setNextReviewDate] = useState('');
  const [confidentialityLevel, setConfidentialityLevel] = useState('RESTRICTED');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const behaviourResponse = await apiClient.get(`/api/v1/students/${encodeURIComponent(studentId)}/behaviour-records`);
      if (behaviourResponse.status !== 200 || !Array.isArray(behaviourResponse.data?.records)) {
        throw new Error(behaviourResponse.error || 'Unable to load behaviour records from the school server.');
      }
      setBehaviour(behaviourResponse.data.records);
      if (canViewCounselling) {
        const counsellingResponse = await apiClient.get(`/api/v1/students/${encodeURIComponent(studentId)}/counselling-records`);
        if (counsellingResponse.status !== 200 || !Array.isArray(counsellingResponse.data?.records)) {
          throw new Error(counsellingResponse.error || 'Unable to load confidential counselling records.');
        }
        setCounselling(counsellingResponse.data.records);
      } else {
        setCounselling([]);
      }
    } catch (e) {
      setBehaviour([]);
      setCounselling([]);
      setError(e instanceof Error ? e.message : 'Unable to load student records.');
    } finally {
      setLoading(false);
    }
  }, [studentId, canViewCounselling]);

  useEffect(() => { void refresh(); }, [refresh]);

  const saveBehaviour = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!description.trim() || !category.trim() || saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const payload = { incidentDate, category, severity, description, actionTaken, followUpDate, status: behaviourStatus };
      const response = editingBehaviour
        ? await apiClient.put(`/api/v1/students/${encodeURIComponent(studentId)}/behaviour-records/${encodeURIComponent(editingBehaviour)}`, payload)
        : await apiClient.post(`/api/v1/students/${encodeURIComponent(studentId)}/behaviour-records`, payload);
      if (![200, 201].includes(response.status) || !response.data?.success) throw new Error(response.error || 'Behaviour record was not saved.');
      setEditingBehaviour(null); setDescription(''); setActionTaken(''); setFollowUpDate(''); setBehaviourStatus('OPEN');
      setNotice('Behaviour record saved to the school server.');
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save behaviour record.'); }
    finally { setSaving(false); }
  };

  const editBehaviour = (item: BehaviourRecord) => {
    setEditingBehaviour(item.id); setIncidentDate(String(item.incident_date || '').slice(0, 10));
    setCategory(item.category); setSeverity(item.severity); setDescription(item.description);
    setActionTaken(item.action_taken || ''); setFollowUpDate(String(item.follow_up_date || '').slice(0, 10));
    setBehaviourStatus(item.status);
  };

  const archiveBehaviour = async (id: string) => {
    if (saving) return;
    setSaving(true); setError('');
    try {
      const response = await apiClient.delete(`/api/v1/students/${encodeURIComponent(studentId)}/behaviour-records/${encodeURIComponent(id)}`);
      if (response.status !== 200 || !response.data?.success) throw new Error(response.error || 'Unable to archive behaviour record.');
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to archive behaviour record.'); }
    finally { setSaving(false); }
  };

  const saveCounselling = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canViewCounselling || !reason.trim() || !notes.trim() || saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const payload = { sessionDate, counsellorName, reason, notes, outcome, nextReviewDate, confidentialityLevel };
      const response = editingCounselling
        ? await apiClient.put(`/api/v1/students/${encodeURIComponent(studentId)}/counselling-records/${encodeURIComponent(editingCounselling)}`, payload)
        : await apiClient.post(`/api/v1/students/${encodeURIComponent(studentId)}/counselling-records`, payload);
      if (![200, 201].includes(response.status) || !response.data?.success) throw new Error(response.error || 'Counselling record was not saved.');
      setEditingCounselling(null); setReason(''); setNotes(''); setOutcome(''); setNextReviewDate('');
      setNotice('Confidential counselling record saved to the school server.');
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save counselling record.'); }
    finally { setSaving(false); }
  };

  const editCounselling = (item: CounsellingRecord) => {
    setEditingCounselling(item.id); setSessionDate(String(item.session_date || '').slice(0, 10));
    setCounsellorName(item.counsellor_name || ''); setReason(item.reason); setNotes(item.notes);
    setOutcome(item.outcome || ''); setNextReviewDate(String(item.next_review_date || '').slice(0, 10));
    setConfidentialityLevel(item.confidentiality_level || 'RESTRICTED');
  };

  const archiveCounselling = async (id: string) => {
    if (saving) return;
    setSaving(true); setError('');
    try {
      const response = await apiClient.delete(`/api/v1/students/${encodeURIComponent(studentId)}/counselling-records/${encodeURIComponent(id)}`);
      if (response.status !== 200 || !response.data?.success) throw new Error(response.error || 'Unable to archive counselling record.');
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to archive counselling record.'); }
    finally { setSaving(false); }
  };

  if (!canViewBehaviour) return <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Behaviour and counselling records are restricted to authorized school staff. Contact your school administrator if access is required.</div>;

  if (loading) return <div className="py-12 text-center text-sm text-slate-500">Loading student behaviour and counselling records from PostgreSQL…</div>;

  return (
    <div className="space-y-6">
      {error && <div role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      <section className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
        <div className="flex items-center justify-between gap-3"><div><h3 className="font-bold text-slate-900 dark:text-white">Behaviour records</h3><p className="text-xs text-slate-500">Incident history, actions and follow-up status</p></div><span className="text-xs text-slate-500">{behaviour.length} records</span></div>
        <form onSubmit={saveBehaviour} className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label><span className={labelClass}>Incident date</span><input className={fieldClass} type="date" value={incidentDate} onChange={e => setIncidentDate(e.target.value)} required /></label>
          <label><span className={labelClass}>Category</span><input className={fieldClass} value={category} onChange={e => setCategory(e.target.value)} maxLength={64} required /></label>
          <label><span className={labelClass}>Severity</span><select className={fieldClass} value={severity} onChange={e => setSeverity(e.target.value)}><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option></select></label>
          <label><span className={labelClass}>Status</span><select className={fieldClass} value={behaviourStatus} onChange={e => setBehaviourStatus(e.target.value)}><option value="OPEN">Open</option><option value="FOLLOW_UP">Follow-up</option><option value="RESOLVED">Resolved</option></select></label>
          <label className="md:col-span-2"><span className={labelClass}>Incident description</span><textarea className={fieldClass} value={description} onChange={e => setDescription(e.target.value)} rows={3} maxLength={4000} required /></label>
          <label className="md:col-span-2"><span className={labelClass}>Action taken</span><textarea className={fieldClass} value={actionTaken} onChange={e => setActionTaken(e.target.value)} rows={2} maxLength={4000} /></label>
          <label><span className={labelClass}>Follow-up date</span><input className={fieldClass} type="date" value={followUpDate} onChange={e => setFollowUpDate(e.target.value)} /></label>
          <div className="flex items-end gap-2"><button disabled={saving} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : editingBehaviour ? 'Update record' : 'Save behaviour record'}</button>{editingBehaviour && <button type="button" onClick={() => setEditingBehaviour(null)} className="rounded-lg border px-3 py-2 text-sm">Cancel edit</button>}</div>
        </form>
        <div className="space-y-2">
          {behaviour.map(item => <article key={item.id} className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{item.category} · {item.severity}</strong><span className="text-xs text-slate-500">{String(item.incident_date).slice(0,10)} · {item.status}</span></div><p className="mt-2 whitespace-pre-wrap">{item.description}</p>{item.action_taken && <p className="mt-1 text-xs text-slate-500">Action: {item.action_taken}</p>}<div className="mt-2 flex gap-3 text-xs"><button type="button" onClick={() => editBehaviour(item)} className="text-sky-700">Edit</button><button type="button" onClick={() => void archiveBehaviour(item.id)} className="text-rose-700">Archive</button></div></article>)}
          {!behaviour.length && <p className="py-4 text-center text-xs text-slate-500">No behaviour records are stored for this student.</p>}
        </div>
      </section>

      {canViewCounselling ? (
        <section className="space-y-4 rounded-xl border border-amber-300 dark:border-amber-800 p-4">
          <div className="flex items-center justify-between gap-3"><div><h3 className="font-bold text-slate-900 dark:text-white">Confidential counselling records</h3><p className="text-xs text-slate-500">Restricted to authorized school leadership and counsellors</p></div><span className="text-xs text-slate-500">{counselling.length} sessions</span></div>
          <form onSubmit={saveCounselling} className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label><span className={labelClass}>Session date</span><input className={fieldClass} type="date" value={sessionDate} onChange={e => setSessionDate(e.target.value)} required /></label>
            <label><span className={labelClass}>Counsellor</span><input className={fieldClass} value={counsellorName} onChange={e => setCounsellorName(e.target.value)} maxLength={160} /></label>
            <label className="md:col-span-2"><span className={labelClass}>Reason for counselling</span><input className={fieldClass} value={reason} onChange={e => setReason(e.target.value)} maxLength={240} required /></label>
            <label className="md:col-span-2"><span className={labelClass}>Confidential session notes</span><textarea className={fieldClass} value={notes} onChange={e => setNotes(e.target.value)} rows={4} maxLength={8000} required /></label>
            <label className="md:col-span-2"><span className={labelClass}>Outcome / agreed support</span><textarea className={fieldClass} value={outcome} onChange={e => setOutcome(e.target.value)} rows={2} maxLength={4000} /></label>
            <label><span className={labelClass}>Next review date</span><input className={fieldClass} type="date" value={nextReviewDate} onChange={e => setNextReviewDate(e.target.value)} /></label>
            <label><span className={labelClass}>Confidentiality</span><select className={fieldClass} value={confidentialityLevel} onChange={e => setConfidentialityLevel(e.target.value)}><option value="RESTRICTED">Restricted</option><option value="HIGHLY_RESTRICTED">Highly restricted</option></select></label>
            <div className="md:col-span-2 flex gap-2"><button disabled={saving} className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : editingCounselling ? 'Update session' : 'Save confidential session'}</button>{editingCounselling && <button type="button" onClick={() => setEditingCounselling(null)} className="rounded-lg border px-3 py-2 text-sm">Cancel edit</button>}</div>
          </form>
          <div className="space-y-2">
            {counselling.map(item => <article key={item.id} className="rounded-lg bg-amber-50/70 dark:bg-amber-950/20 p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{item.reason}</strong><span className="text-xs text-slate-500">{String(item.session_date).slice(0,10)} · {item.confidentiality_level}</span></div><p className="mt-2 whitespace-pre-wrap">{item.notes}</p>{item.outcome && <p className="mt-1 text-xs text-slate-500">Outcome: {item.outcome}</p>}<div className="mt-2 flex gap-3 text-xs"><button type="button" onClick={() => editCounselling(item)} className="text-sky-700">Edit</button><button type="button" onClick={() => void archiveCounselling(item.id)} className="text-rose-700">Archive</button></div></article>)}
            {!counselling.length && <p className="py-4 text-center text-xs text-slate-500">No counselling records are stored for this student.</p>}
          </div>
        </section>
      ) : (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Counselling notes are confidential and are available only to authorized school leadership and counsellors.</div>
      )}
    </div>
  );
};
