import React, { useEffect, useState } from 'react';
import {
  Users,
  UserCheck,
  GraduationCap,
  ShieldAlert,
  Clock,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Copy,
  Check,
  FileCheck2,
  Shield
} from 'lucide-react';
import { identityService } from '../services/identityService';

type HubSubTab = 'students' | 'parents' | 'staff' | 'duplicates' | 'activations' | 'audit';

export const IdentityOnboardingHub: React.FC = () => {
  const [subTab, setSubTab] = useState<HubSubTab>('students');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [overview, setOverview] = useState<any>(null);
  const [auditReport, setAuditReport] = useState<any>(null);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [handoverModal, setHandoverModal] = useState<{
    username: string;
    role: string;
    activationToken: string;
    expiresAt: string;
    activationChannel: string;
  } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await identityService.getOnboardingOverview();
      if (res.data) {
        setOverview(res.data);
      } else {
        setError(res.error || 'Could not load identity onboarding overview.');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load onboarding overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleRetryProvisioning = async (entityType: 'student' | 'staff', entityId: string) => {
    setBusyId(entityId);
    setError(null);
    setNotice(null);
    try {
      const res = await identityService.retryProvisioning({ entityType, entityId });
      if (res.data?.success) {
        setNotice(
          `Provisioning complete: ${res.data.account.username} (${res.data.account.role}) — status: ${res.data.account.status}.`
        );
        await loadOverview();
      } else {
        setError(res.error || 'Failed to retry account provisioning.');
      }
    } catch (err: any) {
      setError(err?.message || 'Provisioning retry failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveDuplicate = async (
    reviewId: string,
    status: 'APPROVED_OVERRIDE' | 'REJECTED' | 'RESOLVED'
  ) => {
    setBusyId(reviewId);
    setError(null);
    setNotice(null);
    try {
      const res = await identityService.resolveDuplicateReview(reviewId, {
        status,
        resolutionNotes: `Reviewed via Admin Identity Hub (${status})`
      });
      if (res.data?.success) {
        setNotice(`Duplicate review ${reviewId} updated to ${status}.`);
        await loadOverview();
      } else {
        setError(res.error || 'Could not update duplicate review status.');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to resolve duplicate review.');
    } finally {
      setBusyId(null);
    }
  };

  const handleIssueHandover = async (userId: string) => {
    setBusyId(userId);
    setError(null);
    setNotice(null);
    try {
      const res = await identityService.issueHandoverActivation(userId);
      if (res.data?.success) {
        setHandoverModal({
          username: res.data.username,
          role: res.data.role,
          activationToken: res.data.activationToken,
          expiresAt: res.data.expiresAt,
          activationChannel: res.data.activationChannel
        });
        setCopiedToken(false);
      } else {
        setError(res.error || 'Failed to issue one-time activation handover token.');
      }
    } catch (err: any) {
      setError(err?.message || 'Handover activation issuance failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRunReadOnlyAudit = async () => {
    setLoadingAudit(true);
    setError(null);
    try {
      const res = await identityService.getOnboardingAudit();
      if (res.data?.report) {
        setAuditReport(res.data.report);
      } else {
        setError(res.error || 'Read-only onboarding audit could not be generated.');
      }
    } catch (err: any) {
      setError(err?.message || 'Audit request failed.');
    } finally {
      setLoadingAudit(false);
    }
  };

  const summary = overview?.summary || {
    totalStudents: 0,
    studentsProvisioned: 0,
    studentsMissingLogin: 0,
    totalParents: 0,
    totalStaff: 0,
    staffProvisioned: 0,
    staffMissingLogin: 0,
    pendingActivationsCount: 0,
    pendingDuplicateReviewsCount: 0,
    recoveryRequestsCount: 0
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 rounded-2xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-sky-500" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Identity, Onboarding &amp; Credential Governance Hub
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] uppercase tracking-wider">
              Masked PII • Zero Plaintext Passwords
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-3xl">
            Monitor student, parent, and staff onboarding status, retry missing login provisioning without creating duplicates, review Aadhaar/identity duplicate alerts, and issue one-time activation handovers.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="text-xs font-bold underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-bold underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Students Linked</div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1">
            {summary.studentsProvisioned}/{summary.totalStudents}
          </div>
          <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
            {summary.studentsMissingLogin} missing login
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Parent Accounts</div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1">{summary.totalParents}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Multi-child enabled</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Staff Linked</div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-1">
            {summary.staffProvisioned}/{summary.totalStaff}
          </div>
          <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
            {summary.staffMissingLogin} missing login
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Pending Activations</div>
          <div className="text-xl font-black text-sky-600 dark:text-sky-400 mt-1">{summary.pendingActivationsCount}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Awaiting user password</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Duplicate Alerts</div>
          <div className="text-xl font-black text-rose-600 dark:text-rose-400 mt-1">{summary.pendingDuplicateReviewsCount}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Pending admin review</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Recovery Requests</div>
          <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1">{summary.recoveryRequestsCount}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Locked / reset tickets</div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'students', label: `Students (${overview?.students?.length || 0})`, icon: GraduationCap },
          { key: 'parents', label: `Parents & Siblings (${overview?.parents?.length || 0})`, icon: Users },
          { key: 'staff', label: `Staff Onboarding (${overview?.staff?.length || 0})`, icon: UserCheck },
          { key: 'duplicates', label: `Duplicate Reviews (${overview?.duplicateReviews?.length || 0})`, icon: ShieldAlert },
          { key: 'activations', label: `Pending Activations (${overview?.pendingActivations?.length || 0})`, icon: Clock },
          { key: 'audit', label: `Read-Only School Audit`, icon: FileCheck2 }
        ].map(item => {
          const Icon = item.icon;
          const active = subTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setSubTab(item.key as HubSubTab);
                if (item.key === 'audit' && !auditReport) handleRunReadOnlyAudit();
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer border ${
                active
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: STUDENTS */}
      {subTab === 'students' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Student &amp; Public ID</th>
                  <th className="px-4 py-3">Class</th>
                  <th className="px-4 py-3">Masked Identity</th>
                  <th className="px-4 py-3">Student Login</th>
                  <th className="px-4 py-3">Activation</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(overview?.students || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No students enrolled yet in this institution.
                    </td>
                  </tr>
                ) : (
                  (overview?.students || []).map((stu: any) => (
                    <tr key={stu.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">{stu.name}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {stu.publicId || stu.admissionNo}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium">
                        {stu.classGrade} {stu.section ? `- ${stu.section}` : ''}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div>{stu.aadhaarMasked || (stu.altIdentityType ? `${stu.altIdentityType}: ${stu.altIdentityRef || 'Recorded'}` : 'Not Provided')}</div>
                        <div className="text-[10px] text-slate-400">{stu.aadhaarVerificationStatus}</div>
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {stu.username ? (
                          <span className="font-bold text-sky-600 dark:text-sky-400">{stu.username}</span>
                        ) : (
                          <span className="text-rose-500 font-semibold">Missing Login</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          stu.accountStatus === 'Active'
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : stu.accountStatus === 'Pending Activation'
                              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                              : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                        }`}>
                          {stu.accountStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!stu.accountUserId ? (
                          <button
                            type="button"
                            disabled={busyId === stu.id}
                            onClick={() => handleRetryProvisioning('student', stu.id)}
                            className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {busyId === stu.id ? 'Provisioning...' : 'Provision Login'}
                          </button>
                        ) : stu.accountStatus === 'Pending Activation' ? (
                          <button
                            type="button"
                            disabled={busyId === stu.accountUserId}
                            onClick={() => handleIssueHandover(stu.accountUserId)}
                            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Activation Handover
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-600 font-semibold">Ready</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: PARENTS & SIBLINGS */}
      {subTab === 'parents' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Parent / Guardian</th>
                  <th className="px-4 py-3">Username &amp; Public ID</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Linked Children</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Handover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(overview?.parents || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No parent/guardian accounts provisioned yet.
                    </td>
                  </tr>
                ) : (
                  (overview?.parents || []).map((par: any) => (
                    <tr key={par.userId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{par.fullName}</td>
                      <td className="px-4 py-3 font-mono">
                        <div className="text-sky-600 dark:text-sky-400 font-bold">{par.username}</div>
                        {par.publicId && <div className="text-[10px] text-slate-400">{par.publicId}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono">{par.phone || '—'}</div>
                        <div className="text-[10px] text-slate-400">{par.email || 'Mobile-Only Account'}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(par.linkedChildren || []).length === 0 ? (
                            <span className="text-amber-500 font-semibold">Unlinked</span>
                          ) : (
                            par.linkedChildren.map((child: any) => (
                              <span
                                key={child.id}
                                className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold"
                              >
                                {child.name} ({child.classGrade})
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800">
                          {par.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {par.status === 'Pending Activation' && (
                          <button
                            type="button"
                            disabled={busyId === par.userId}
                            onClick={() => handleIssueHandover(par.userId)}
                            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Issue Handover
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: STAFF */}
      {subTab === 'staff' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Staff &amp; Employee ID</th>
                  <th className="px-4 py-3">Role &amp; Dept</th>
                  <th className="px-4 py-3">Masked Identity</th>
                  <th className="px-4 py-3">Login Username</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(overview?.staff || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No staff members onboarded yet.
                    </td>
                  </tr>
                ) : (
                  (overview?.staff || []).map((st: any) => (
                    <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">{st.name}</div>
                        <div className="text-[10px] font-mono text-slate-400">{st.publicId || st.empId}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{st.role}</div>
                        <div className="text-[10px] text-slate-400">{st.department}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">
                        <div>{st.aadhaarMasked || (st.altIdentityType ? `${st.altIdentityType}: ${st.altIdentityRef || 'Recorded'}` : 'Not Provided')}</div>
                        <div className="text-[10px] text-slate-400">{st.aadhaarVerificationStatus}</div>
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {st.username ? (
                          <span className="font-bold text-sky-600 dark:text-sky-400">{st.username}</span>
                        ) : (
                          <span className="text-rose-500 font-semibold">Missing Login</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800">
                          {st.accountStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!st.accountUserId ? (
                          <button
                            type="button"
                            disabled={busyId === st.id}
                            onClick={() => handleRetryProvisioning('staff', st.id)}
                            className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {busyId === st.id ? 'Provisioning...' : 'Provision Login'}
                          </button>
                        ) : st.accountStatus === 'Pending Activation' ? (
                          <button
                            type="button"
                            disabled={busyId === st.accountUserId}
                            onClick={() => handleIssueHandover(st.accountUserId)}
                            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Activation Handover
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-600 font-semibold">Ready</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: DUPLICATE REVIEWS */}
      {subTab === 'duplicates' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          {(overview?.duplicateReviews || []).length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400">
              No duplicate identity warnings logged for this school.
            </div>
          ) : (
            (overview?.duplicateReviews || []).map((rev: any) => (
              <div
                key={rev.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold text-[10px] uppercase">
                      {rev.entity_type} • {rev.match_scope}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{rev.id}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-800">
                      {rev.status}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {rev.candidate_name} ({rev.match_reason})
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Matched records: {rev.matched_record_count} • Aadhaar Last4: {rev.aadhaar_last4 ? `XXXX-XXXX-${rev.aadhaar_last4}` : 'N/A'}
                  </div>
                </div>
                {rev.status === 'PENDING' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === rev.id}
                      onClick={() => handleResolveDuplicate(rev.id, 'APPROVED_OVERRIDE')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Approve Override
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rev.id}
                      onClick={() => handleResolveDuplicate(rev.id, 'REJECTED')}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Reject Duplicate
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* SUB-TAB 5: PENDING ACTIVATIONS */}
      {subTab === 'activations' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3 text-right">One-Time Handover</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(overview?.pendingActivations || []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      All provisioned accounts are activated.
                    </td>
                  </tr>
                ) : (
                  (overview?.pendingActivations || []).map((u: any) => (
                    <tr key={u.userId}>
                      <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{u.fullName}</td>
                      <td className="px-4 py-3 font-mono text-sky-600 dark:text-sky-400 font-bold">{u.username}</td>
                      <td className="px-4 py-3">{u.role}</td>
                      <td className="px-4 py-3 font-mono text-[11px]">{u.activationChannel}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={busyId === u.userId}
                          onClick={() => handleIssueHandover(u.userId)}
                          className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" />
                          Issue One-Time Activation Token
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 6: READ-ONLY SCHOOL AUDIT */}
      {subTab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Read-Only School Onboarding Integrity Audit
              </h4>
              <p className="text-[11px] text-slate-500">
                Inspects existing records without modifying any passwords, hashes, salts, usernames, or user accounts.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunReadOnlyAudit}
              disabled={loadingAudit}
              className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
            >
              {loadingAudit ? 'Auditing...' : 'Run Audit Report'}
            </button>
          </div>
          {auditReport && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Students Without Login</div>
                <div className="text-lg font-black mt-1">{auditReport.summary.studentsWithoutLogin}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Staff Without Login</div>
                <div className="text-lg font-black mt-1">{auditReport.summary.staffWithoutLogin}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Duplicate Usernames</div>
                <div className="text-lg font-black mt-1">{auditReport.summary.duplicateUsernames}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Unlinked Parents</div>
                <div className="text-lg font-black mt-1">{auditReport.summary.unlinkedParents}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Missing Public IDs</div>
                <div className="text-lg font-black mt-1">{auditReport.summary.missingPublicIds}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Missing Mandatory Fields</div>
                <div className="text-lg font-black mt-1">{auditReport.summary.missingMandatoryFields}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Pending Activations</div>
                <div className="text-lg font-black mt-1">{auditReport.summary.pendingActivations}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Scanned At</div>
                <div className="text-[11px] font-mono mt-1">{new Date(auditReport.generatedAt).toLocaleString()}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Handover Activation Modal (single-use activation token, never plaintext password) */}
      {handoverModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-amber-500" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  One-Time Activation Handover Ready
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setHandoverModal(null)}
                className="text-xs font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Share this single-use activation code privately with <strong>{handoverModal.username}</strong> ({handoverModal.role}). They will choose their own private password during first-time activation.
            </p>
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs break-all flex items-center justify-between gap-2">
              <span>{handoverModal.activationToken}</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(handoverModal.activationToken);
                  setCopiedToken(true);
                }}
                className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedToken ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedToken ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="text-[11px] text-slate-400">
              Channel: {handoverModal.activationChannel} • Expires: {new Date(handoverModal.expiresAt).toLocaleString()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
