import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Users, ShieldCheck, Clock3, RefreshCw, LogOut, AlertTriangle, UserPlus, Code2, ClipboardCheck, CheckCircle2, XCircle, Search } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { TeqverseLogo } from '../../components/TeqverseLogo';

interface SchoolRow {
  id: string;
  code: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  created_at?: string | null;
  user_count: number;
  active_user_count: number;
  pending_user_count: number;
  license_status?: 'TRIAL' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED' | 'REVOKED' | 'NOT_INITIALIZED';
  license_plan?: string | null;
  license_expires_at?: string | null;
  is_evaluation?: boolean | null;
  license_days_remaining?: number | null;
}
interface OwnerOverview {
  generatedAt: string;
  summary: {
    total_schools?: number;
    approval_pending?: number;
    approved?: number;
    suspended_or_terminated?: number;
    total_users?: number;
    active_trials?: number;
    active_licenses?: number;
    expired_or_blocked_licenses?: number;
    licenses_expiring_7_days?: number;
    total_students?: number;
    total_staff?: number;
    total_parents?: number;
    total_classes?: number;
    total_attendance_records?: number;
    today_attendance_records?: number;
    total_fee_collected?: number;
    total_fee_pending?: number;
    total_exams?: number;
    unread_notifications?: number;
    pending_sync_conflicts?: number;
    active_sessions?: number;
    recent_audit_events_24h?: number;
  };
  platformHealth?: {
    apiStatus: string;
    dbEngine: string;
    webVersion: string;
    webVersionCode: number;
    apkVersion: string;
    apkVersionCode: number;
    checkedAt: string;
  };
  schools: SchoolRow[];
  duplicateAlerts: {
    emails: Array<{ email: string; occurrences: number; school_names: string[] }>;
    schoolNames: Array<{ normalized_name: string; occurrences: number; school_names: string[] }>;
  };
}
interface ClientRow { id: string; code: string; name: string; city?: string | null; state?: string | null; active_developer_grants: number; }
const DEVELOPER_PERMISSIONS = [
  {id:'client.licenses.manage',label:'Activate, suspend, revoke and renew licenses for assigned schools'},
  {id:'client.view',label:'View assigned client workspace'},
  {id:'client.students.view',label:'View student counts and data tools'},
  {id:'client.staff.view',label:'View staff counts and data tools'},
  {id:'client.data.export',label:'Export student/staff CSV datasets'},
  {id:'client.data.import',label:'Import student/staff CSV datasets'},
  {id:'client.roles.view',label:'View school roles and permissions'},
  {id:'client.roles.manage',label:'Manage school role permissions'},
  {id:'client.audit.view',label:'View school login security alerts and audit logs'},
  {id:'client.support',label:'Provide client support'},
  {id:'client.tasks',label:'Manage support tasks'},
  {id:'client.mail.read',label:'Read client mail'},
  {id:'client.mail.reply',label:'Reply to client mail'},
  {id:'client.mail.send',label:'Send client mail'},
  {id:'app.health.view',label:'View application health'},
  {id:'app.logs.view',label:'View application logs'},
  {id:'release.request',label:'Request a release'}
];
const DEVELOPER_ACCESS_PROFILES: Record<string,string[]> = {
  'Read-only auditor':['client.view','client.students.view','client.staff.view','app.health.view','app.logs.view'],
  'Data auditor':['client.view','client.students.view','client.staff.view','client.data.export','app.health.view','app.logs.view'],
  'Data operator':['client.view','client.students.view','client.staff.view','client.data.export','client.data.import'],
  'Support engineer':['client.view','client.support','client.tasks','app.health.view','app.logs.view','release.request'],
  'Role auditor':['client.view','client.roles.view'],
  'Security auditor':['client.view','client.audit.view'],
  'Role manager':['client.view','client.roles.view','client.roles.manage'],
  'License operator':['client.view','client.licenses.manage'],
  'Full client operations':['client.view','client.students.view','client.staff.view','client.data.export','client.data.import','client.roles.view','client.roles.manage','client.audit.view','client.support','client.tasks','app.health.view','app.logs.view','release.request']
};
interface DeveloperRow { id: string; user_id: string; full_name: string; email: string; username: string; status: string; expires_at?: string | null; active_client_grants: number; }
interface RegistrationRow {
  institution_id: string; school_code?: string | null; school_name: string;
  school_email?: string | null; phone?: string | null; address?: string | null;
  city?: string | null; state?: string | null; country?: string | null;
  registered_at?: string | null; admin_user_id: string; contact_name?: string | null;
  username?: string | null; admin_email?: string | null; approval_status?: string | null;
  is_active?: boolean; status_updated_at?: string | null;
}
interface Props { fullName?: string; email?: string; onLogout: () => void; }

export const PlatformOwnerDashboardView: React.FC<Props> = ({ fullName, email, onLogout }) => {
  const [data, setData] = useState<OwnerOverview | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [registrationLoading, setRegistrationLoading] = useState(false);
  const [registrationBusy, setRegistrationBusy] = useState('');
  const [registrationError, setRegistrationError] = useState('');
  const [registrationMessage, setRegistrationMessage] = useState('');
  const [registrationSearch, setRegistrationSearch] = useState('');
  const [registrationFilter, setRegistrationFilter] = useState<'ALL'|'PENDING'|'APPROVED'|'REJECTED'>('PENDING');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [developers, setDevelopers] = useState<DeveloperRow[]>([]);
  const [developerName, setDeveloperName] = useState('');
  const [developerEmail, setDeveloperEmail] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [developerMessage, setDeveloperMessage] = useState('');
  const [developerError, setDeveloperError] = useState('');
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [selectedDeveloper, setSelectedDeveloper] = useState('');
  const [selectedClient, setSelectedClient] = useState('');
  const [licenseSchoolId, setLicenseSchoolId] = useState('');
  const [licensePlan, setLicensePlan] = useState<'BASIC'|'PRO'|'PREMIUM'|'ENTERPRISE'>('PRO');
  const [licenseMonths, setLicenseMonths] = useState<3|6|12>(12);
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [licenseMessage, setLicenseMessage] = useState('');
  const [licenseError, setLicenseError] = useState('');
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>(['client.view']);
  const [grantBusy, setGrantBusy] = useState(false);
  const [bulkGrantBusy, setBulkGrantBusy] = useState(false);
  const [grantMessage, setGrantMessage] = useState('');
  const [securityAlerts, setSecurityAlerts] = useState<Array<{id:string;institution_id?:string|null;institution_name?:string|null;institution_code?:string|null;attempted_identifier:string;reason:string;request_path:string;ip_address?:string|null;created_at:string}>>([]);
  const [securityAlertsError, setSecurityAlertsError] = useState('');
  const [schoolTarget,setSchoolTarget]=useState('');
  const [targetSaving,setTargetSaving]=useState(false);
  const [targetMessage,setTargetMessage]=useState('');
  const [targetError,setTargetError]=useState('');
  const [monitorClientId, setMonitorClientId] = useState('');
  const [monitorData, setMonitorData] = useState<any>(null);
  const [monitorLoading, setMonitorLoading] = useState(false);
  const [monitorError, setMonitorError] = useState('');
  const [exportBusy, setExportBusy] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskPriority, setTaskPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'>('MEDIUM');
  const [taskDueAt, setTaskDueAt] = useState('');
  const [taskBusy, setTaskBusy] = useState(false);
  const [taskMessage, setTaskMessage] = useState('');
  const [taskError, setTaskError] = useState('');
  const [ownerTasks, setOwnerTasks] = useState<Array<{id:string;developer_id:string;institution_id:string;developer_name:string;client_name:string;title:string;description:string;priority:string;status:string;due_at?:string|null;created_at:string;updated_at:string}>>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [taskSearch, setTaskSearch] = useState('');
  const [taskStatusFilter, setTaskStatusFilter] = useState('ALL');
  const [taskPriorityFilter, setTaskPriorityFilter] = useState('ALL');


  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const response = await apiClient.get<OwnerOverview>('/api/developer-crm/owner/overview');
      if (response.status !== 200 || !response.data?.summary) {
        setError(response.error || 'Platform overview is unavailable. Confirm Owner access and database connectivity.');
        return;
      }
      setData(response.data);
    } catch (err: any) {
      setError(err?.message || 'Unable to load platform overview.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadRegistrations = useCallback(async () => {
    setRegistrationLoading(true);
    setRegistrationError('');
    try {
      const response = await apiClient.get<{success:boolean;registrations:RegistrationRow[];summary:{total:number;pending:number;approved:number;rejected:number}}>('/api/developer-crm/owner/registrations');
      if (response.status !== 200 || !response.data?.success) {
        setRegistrationError(response.error || 'New school registration requests could not be loaded.');
        setRegistrations([]);
        return;
      }
      setRegistrations(Array.isArray(response.data.registrations) ? response.data.registrations : []);
    } catch (err:any) {
      setRegistrationError(err?.message || 'Unable to connect to the registration review queue.');
      setRegistrations([]);
    } finally { setRegistrationLoading(false); }
  }, []);

  const reviewRegistration = async (registration: RegistrationRow, decision: 'approve'|'reject') => {
    let reason = '';
    if (decision === 'reject') {
      const supplied = window.prompt('Enter the reason for rejecting ' + registration.school_name + ' (minimum 5 characters):');
      if (supplied === null) return;
      reason = supplied.trim();
      if (reason.length < 5) { setRegistrationError('A rejection reason of at least 5 characters is required.'); return; }
    } else if (!window.confirm('Approve ' + registration.school_name + '? This activates the school admin login but does not grant Developer access.')) return;
    setRegistrationBusy(registration.institution_id);
    setRegistrationError('');
    setRegistrationMessage('');
    try {
      const response = await apiClient.post<{success:boolean;decision:string;registration:{status:string}}>('/api/developer-crm/owner/registrations/' + encodeURIComponent(registration.institution_id) + '/review', {decision, ...(reason ? {reason} : {})});
      if (response.status < 200 || response.status >= 300 || !response.data?.success) {
        setRegistrationError(response.error || 'Registration review could not be saved.');
        return;
      }
      setRegistrationMessage(registration.school_name + ' was ' + decision + 'd successfully. The decision was recorded in the audit log.');
      await Promise.all([loadRegistrations(), load()]);
    } catch (err:any) {
      setRegistrationError(err?.message || 'Registration review failed.');
    } finally { setRegistrationBusy(''); }
  };

  const visibleRegistrations = registrations.filter(item => {
    const status = String(item.approval_status || '').toLowerCase();
    const matchesStatus = registrationFilter === 'ALL' ||
      (registrationFilter === 'PENDING' && status === 'pending developer approval') ||
      (registrationFilter === 'APPROVED' && status === 'active' && item.is_active === true) ||
      (registrationFilter === 'REJECTED' && status === 'rejected');
    const term = registrationSearch.trim().toLowerCase();
    const matchesSearch = !term || [item.school_name,item.school_code,item.school_email,item.contact_name,item.admin_email,item.phone,item.city,item.state].some(value => String(value || '').toLowerCase().includes(term));
    return matchesStatus && matchesSearch;
  });

  const loadDevelopers = useCallback(async () => {
    setDeveloperError('');
    try {
      const response = await apiClient.get<{ success: boolean; developers: DeveloperRow[] }>('/api/developer-crm/owner/developers');
      if (response.status !== 200 || !response.data?.success) { setDeveloperError(response.error || 'Developer directory unavailable.'); setDevelopers([]); return; }
      setDevelopers(Array.isArray(response.data.developers) ? response.data.developers : []);
    } catch (err: any) { setDeveloperError(err?.message || 'Unable to load Developer accounts.'); setDevelopers([]); }
  }, []);

  const loadClients = useCallback(async () => {
    try { const response = await apiClient.get<{ success: boolean; clients: ClientRow[] }>('/api/developer-crm/owner/clients'); if (response.status === 200 && response.data?.success) setClients(Array.isArray(response.data.clients) ? response.data.clients : []); }
    catch { setDeveloperError('Client directory could not be loaded.'); }
  }, []);


  const loadSchoolTarget = useCallback(async () => {
    try {
      const response=await apiClient.get<{success:boolean;target:{target_value:number}|null}>('/api/developer-crm/owner/targets');
      if(response.status===200&&response.data?.success) setSchoolTarget(response.data.target ? String(response.data.target.target_value) : '');
    } catch { setTargetError('Monthly registration target could not be loaded.'); }
  }, []);
  const saveSchoolTarget = async () => {
    const value=Number(schoolTarget);
    if(!Number.isInteger(value)||value<0){setTargetError('Enter a whole-number target of zero or more.');return;}
    setTargetSaving(true);setTargetError('');setTargetMessage('');
    try{
      const response=await apiClient.put<{success:boolean;target:{target_value:number}}>('/api/developer-crm/owner/targets',{monthlySchoolRegistrations:value});
      if(response.status!==200||!response.data?.success){setTargetError(response.error||'Target could not be saved.');return;}
      setSchoolTarget(String(response.data.target.target_value));setTargetMessage('Monthly school registration target saved.');
    }catch(err:any){setTargetError(err?.message||'Target could not be saved.');}
    finally{setTargetSaving(false);}
  };

  const loadSecurityAlerts = useCallback(async () => {
    setSecurityAlertsError('');
    try {
      const response = await apiClient.get<{success:boolean;alerts:typeof securityAlerts}>('/api/developer-crm/owner/security-alerts');
      if (response.status !== 200 || !response.data?.success) { setSecurityAlertsError(response.error || 'Security alerts unavailable.'); return; }
      setSecurityAlerts(Array.isArray(response.data.alerts) ? response.data.alerts : []);
    } catch (err:any) { setSecurityAlertsError(err?.message || 'Unable to load login security alerts.'); }
  }, []);

  const loadOwnerTasks = useCallback(async () => {
    setTasksLoading(true);
    setTaskError('');
    try {
      const response = await apiClient.get<{ success: boolean; tasks: typeof ownerTasks }>('/api/developer-crm/owner/tasks');
      if (response.status !== 200 || !response.data?.success) {
        setTaskError(response.error || 'Assigned tasks could not be loaded.');
        return;
      }
      setOwnerTasks(Array.isArray(response.data.tasks) ? response.data.tasks : []);
    } catch (err: any) {
      setTaskError(err?.message || 'Assigned tasks could not be loaded.');
    } finally {
      setTasksLoading(false);
    }
  }, []);

  const assignDeveloperTask = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedDeveloper || !selectedClient || !taskTitle.trim()) return;
    setTaskBusy(true);
    setTaskError('');
    setTaskMessage('');
    try {
      const response = await apiClient.post<{ success: boolean; task: { id: string } }>(
        `/api/developer-crm/owner/developers/${encodeURIComponent(selectedDeveloper)}/tasks`,
        {
          institutionId: selectedClient,
          title: taskTitle.trim(),
          description: taskDescription.trim(),
          priority: taskPriority,
          ...(taskDueAt ? { dueAt: new Date(taskDueAt).toISOString() } : {})
        }
      );
      if (response.status < 200 || response.status >= 300 || !response.data?.success) {
        setTaskError(response.error || 'Task could not be assigned. Confirm the Developer has an active client.tasks permission.');
        return;
      }
      setTaskMessage('Task assigned successfully. It is now available in the Developer Tasks workspace.');
      setTaskTitle('');
      setTaskDescription('');
      setTaskPriority('MEDIUM');
      setTaskDueAt('');
      await loadOwnerTasks();
    } catch (err: any) {
      setTaskError(err?.message || 'Task assignment failed.');
    } finally {
      setTaskBusy(false);
    }
  };

  const loadClientMonitoring = useCallback(async (institutionId: string) => {
    if (!institutionId) { setMonitorData(null); return; }
    setMonitorLoading(true); setMonitorError('');
    try {
      const response = await apiClient.get<any>(`/api/developer-crm/owner/clients/${encodeURIComponent(institutionId)}/monitoring`);
      if (response.status !== 200 || !response.data?.success) {
        setMonitorData(null); setMonitorError(response.error || 'Client monitoring is unavailable.'); return;
      }
      setMonitorData(response.data);
    } catch (err: any) {
      setMonitorData(null); setMonitorError(err?.message || 'Unable to load client monitoring.');
    } finally { setMonitorLoading(false); }
  }, []);

  const downloadClientDataset = async (dataset: 'accounts' | 'students' | 'staff' | 'attendance' | 'fee_payments') => {
    if (!monitorClientId) return;
    setExportBusy(dataset); setMonitorError('');
    try {
      const response = await apiClient.get<any>(`/api/developer-crm/owner/clients/${encodeURIComponent(monitorClientId)}/export/${dataset}`);
      if (response.status !== 200 || !response.data?.success) {
        setMonitorError(response.error || `Could not export ${dataset}.`); return;
      }
      const blob = new Blob([String(response.data.csv || '')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = response.data.filename || `TEQVERSE_${dataset}.csv`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setMonitorError(err?.message || 'Client data download failed.');
    } finally { setExportBusy(''); }
  };

  useEffect(() => {
    if (!monitorClientId && data?.schools?.length) setMonitorClientId(data.schools[0].id);
  }, [data?.schools, monitorClientId]);

  useEffect(() => {
    if (!monitorClientId) return;
    void loadClientMonitoring(monitorClientId);
    const intervalId = window.setInterval(() => void loadClientMonitoring(monitorClientId), 30000);
    return () => window.clearInterval(intervalId);
  }, [monitorClientId, loadClientMonitoring]);


  useEffect(() => {
    if (!licenseSchoolId && data?.schools?.length) setLicenseSchoolId(data.schools[0].id);
  }, [data?.schools, licenseSchoolId]);

  const manageSchoolLicense = async (action: 'activate'|'suspend'|'revoke'|'reactivate') => {
    if (!licenseSchoolId) return;
    const school = data?.schools?.find(item => item.id === licenseSchoolId);
    const label = school?.name || 'selected school';
    if (action === 'revoke' && !window.confirm('Revoke the license for ' + label + '? This blocks school access but does not delete school data.')) return;
    if (action === 'suspend' && !window.confirm('Suspend the license for ' + label + '? School data will be preserved.')) return;
    setLicenseBusy(true); setLicenseError(''); setLicenseMessage('');
    try {
      const response = action === 'activate'
        ? await apiClient.post<any>('/api/developer-crm/owner/licenses/' + encodeURIComponent(licenseSchoolId) + '/activate', { plan: licensePlan, durationMonths: licenseMonths })
        : await apiClient.patch<any>('/api/developer-crm/owner/licenses/' + encodeURIComponent(licenseSchoolId) + '/' + action, {});
      if (response.status < 200 || response.status >= 300 || !response.data?.success) {
        setLicenseError(response.error || response.data?.error || 'License action could not be completed.');
        return;
      }
      setLicenseMessage(action === 'activate' ? licensePlan + ' license activated for ' + licenseMonths + ' months. Existing school data is preserved.' : 'License ' + action + ' completed. School data remains preserved.');
      await load(true);
    } catch (err: any) {
      setLicenseError(err?.message || 'License action failed.');
    } finally { setLicenseBusy(false); }
  };

  const updateDeveloperStatus = async (developer: DeveloperRow, status: 'ACTIVE' | 'SUSPENDED' | 'REVOKED') => {
    const response = await apiClient.patch<{ success: boolean }>(`/api/developer-crm/owner/developers/${developer.id}/status`, { status });
    if (response.status < 200 || response.status >= 300 || !response.data?.success) { setDeveloperError(response.error || 'Developer status could not be updated.'); return; }
    setDeveloperMessage(`${developer.full_name}: access ${status.toLowerCase()}.`); await loadDevelopers();
  };

  const saveClientGrant = async (event: React.FormEvent) => {
    event.preventDefault(); if (!selectedDeveloper || !selectedClient || !selectedPermissions.length) return;
    setGrantBusy(true); setDeveloperError(''); setGrantMessage('');
    try {
      const response = await apiClient.put<{ success: boolean }>(`/api/developer-crm/owner/developers/${encodeURIComponent(selectedDeveloper)}/clients/${encodeURIComponent(selectedClient)}`, { permissions: selectedPermissions });
      if (response.status < 200 || response.status >= 300 || !response.data?.success) { setDeveloperError(response.error || 'Client access could not be saved.'); return; }
      setGrantMessage('Client access saved with the selected permissions.'); await loadClients(); await loadDevelopers();
    } catch (err: any) { setDeveloperError(err?.message || 'Client access could not be saved.'); }
    finally { setGrantBusy(false); }
  };

  const applyBulkClientGrant = async () => {
    if (!selectedDeveloper || !selectedPermissions.length || !clients.length) return;
    const confirmed = window.confirm(`Apply the selected ${selectedPermissions.length} permissions to all ${clients.length} client institutions for this Developer? Existing grants will be replaced.`);
    if (!confirmed) return;
    setBulkGrantBusy(true); setDeveloperError(''); setGrantMessage('');
    try {
      const response = await apiClient.post<{ success: boolean; updated: number }>(`/api/developer-crm/owner/developers/${encodeURIComponent(selectedDeveloper)}/clients/bulk`, {
        institutionIds: clients.map(client => client.id),
        permissions: selectedPermissions
      });
      if (response.status < 200 || response.status >= 300 || !response.data?.success) {
        setDeveloperError(response.error || 'Bulk client access could not be saved.'); return;
      }
      setGrantMessage(`Updated ${response.data.updated} client institution grants.`);
      await loadClients(); await loadDevelopers();
    } catch (err: any) { setDeveloperError(err?.message || 'Bulk client access could not be saved.'); }
    finally { setBulkGrantBusy(false); }
  };

  const revokeClientGrant = async () => {
    if (!selectedDeveloper || !selectedClient) return; setGrantBusy(true); setDeveloperError(''); setGrantMessage('');
    try {
      const response = await apiClient.delete<{ success: boolean }>(`/api/developer-crm/owner/developers/${encodeURIComponent(selectedDeveloper)}/clients/${encodeURIComponent(selectedClient)}`);
      if (response.status < 200 || response.status >= 300 || !response.data?.success) { setDeveloperError(response.error || 'Client access could not be revoked.'); return; }
      setGrantMessage('Client access revoked.'); await loadClients(); await loadDevelopers();
    } catch (err: any) { setDeveloperError(err?.message || 'Client access could not be revoked.'); }
    finally { setGrantBusy(false); }
  };

  const inviteDeveloper = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!developerName.trim() || !developerEmail.trim()) return;
    setInviteBusy(true); setDeveloperError(''); setDeveloperMessage('');
    try {
      const response = await apiClient.post<{ success: boolean }>('/api/developer-crm/owner/developers/invite', { fullName: developerName.trim(), email: developerEmail.trim() });
      if (response.status < 200 || response.status >= 300 || !response.data?.success) { setDeveloperError(response.error || 'Invitation could not be sent.'); return; }
      setDeveloperMessage('Invitation sent. The Developer sets a private password using the one-time email link.');
      setDeveloperName(''); setDeveloperEmail(''); await loadDevelopers();
    } catch (err: any) { setDeveloperError(err?.message || 'Developer invitation failed.'); }
    finally { setInviteBusy(false); }
  };

  useEffect(() => { void load(); void loadDevelopers(); void loadClients(); void loadRegistrations(); }, [load, loadDevelopers, loadClients, loadRegistrations]);
  useEffect(() => { void loadOwnerTasks(); }, [loadOwnerTasks]);
  useEffect(() => { void loadSecurityAlerts(); const timer=window.setInterval(()=>void loadSecurityAlerts(),30000); return ()=>window.clearInterval(timer); }, [loadSecurityAlerts]);
  useEffect(() => { void loadSchoolTarget(); }, [loadSchoolTarget]);

  const visibleOwnerTasks = ownerTasks.filter(task => {
    const query = taskSearch.trim().toLowerCase();
    const matchesSearch = !query || [task.title, task.description, task.developer_name, task.client_name].some(value => String(value || '').toLowerCase().includes(query));
    const matchesStatus = taskStatusFilter === 'ALL' || task.status === taskStatusFilter;
    const matchesPriority = taskPriorityFilter === 'ALL' || task.priority === taskPriorityFilter;
    return matchesSearch && matchesStatus && matchesPriority;
  });
  const ownerTaskCounts = {
    total: ownerTasks.length,
    todo: ownerTasks.filter(task => task.status === 'TODO').length,
    inProgress: ownerTasks.filter(task => task.status === 'IN_PROGRESS').length,
    blocked: ownerTasks.filter(task => task.status === 'BLOCKED').length,
    done: ownerTasks.filter(task => task.status === 'DONE').length,
    overdue: ownerTasks.filter(task => task.status !== 'DONE' && task.due_at && new Date(task.due_at).getTime() < Date.now()).length
  };

  const summary = data?.summary || {};
  const schoolRows = data?.schools || [];
  const lifecycle = {
    registered: schoolRows.length,
    demo: schoolRows.filter(s => s.license_status === 'TRIAL' && (s.license_days_remaining ?? 0) > 0).length,
    followUp: schoolRows.filter(s => s.license_status === 'NOT_INITIALIZED' || s.license_status === 'EXPIRED' || s.license_status === 'REVOKED' || s.license_status === 'SUSPENDED' || (s.license_status === 'TRIAL' && (s.license_days_remaining ?? 999) <= 7)).length,
    purchased: schoolRows.filter(s => s.license_status === 'ACTIVE' && s.is_evaluation !== true).length,
    expiring: schoolRows.filter(s => ['TRIAL','ACTIVE'].includes(String(s.license_status)) && (s.license_days_remaining ?? 999) <= 7).length,
    expired: schoolRows.filter(s => s.license_status === 'EXPIRED' || (['TRIAL','ACTIVE'].includes(String(s.license_status)) && (s.license_days_remaining ?? 999) <= 0)).length
  };
  const lifecycleBars = [
    { label: 'Registered', value: lifecycle.registered, color: 'bg-sky-500' },
    { label: 'Demo active', value: lifecycle.demo, color: 'bg-indigo-500' },
    { label: 'Follow-up needed', value: lifecycle.followUp, color: 'bg-amber-500' },
    { label: 'Purchased', value: lifecycle.purchased, color: 'bg-emerald-500' },
    { label: 'Expiring soon', value: lifecycle.expiring, color: 'bg-orange-500' },
    { label: 'Expired', value: lifecycle.expired, color: 'bg-rose-500' }
  ];
  const maxLifecycle = Math.max(1, ...lifecycleBars.map(item => item.value));
  const metrics = [
    { label: 'Registered schools', value: summary.total_schools ?? '—', icon: Building2 },
    { label: 'Total users', value: summary.total_users ?? '—', icon: Users },
    { label: 'Active students (all schools)', value: summary.total_students ?? 0, icon: Users },
    { label: 'Staff members (all schools)', value: summary.total_staff ?? 0, icon: Users },
    { label: 'Approved schools', value: summary.approved ?? '—', icon: ShieldCheck },
    { label: 'Pending approvals', value: summary.approval_pending ?? '—', icon: Clock3 },
    { label: 'Active 7-day trials', value: summary.active_trials ?? '—', icon: Clock3 },
    { label: 'Active paid licenses', value: summary.active_licenses ?? '—', icon: ShieldCheck },
    { label: 'Expiring in 7 days', value: summary.licenses_expiring_7_days ?? '—', icon: AlertTriangle },
    { label: 'Fees collected (all schools)', value: `₹${Number(summary.total_fee_collected || 0).toLocaleString('en-IN')}`, icon: ShieldCheck },
    { label: 'Pending dues (all schools)', value: `₹${Number(summary.total_fee_pending || 0).toLocaleString('en-IN')}`, icon: AlertTriangle },
    { label: 'Pending sync conflicts', value: summary.pending_sync_conflicts ?? 0, icon: AlertTriangle },
    { label: 'Web / APK version', value: data?.platformHealth ? `v${data.platformHealth.webVersion} (${data.platformHealth.apkVersionCode})` : '—', icon: Code2 },
  ];

  return (
    <main className="tv-workspace min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4">
          <div>
            <TeqverseLogo variant="white" size="md" showTagline={false} />
            <p className="text-[11px] text-slate-400">Platform Owner & Developer Console</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold">{fullName || 'Platform Owner'}</p>
              <p className="text-[10px] text-slate-400">{email || ''}</p>
            </div>
            <button onClick={onLogout} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800">
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl space-y-6 px-5 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-300">Global administration</p>
            <h1 className="mt-1 text-2xl font-black">Platform overview</h1>
            <p className="mt-1 text-xs text-slate-400">Authoritative school and account counts from PostgreSQL</p>
          </div>
          <button onClick={() => void load(true)} disabled={loading || refreshing} className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {error && <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}

        {loading ? <div className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">Loading platform data…</div> : (
          <>
            <section className="overflow-hidden rounded-2xl border border-sky-500/20 bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950/40 shadow-xl shadow-slate-950/40">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl border border-sky-400/20 bg-sky-400/10 p-2.5 text-sky-300"><ClipboardCheck className="h-5 w-5"/></div>
                  <div><h2 className="text-sm font-bold text-white">New school registration approvals</h2><p className="mt-1 text-[11px] text-slate-400">Self-registered schools appear here after email verification. Only the Platform Owner can approve or reject.</p></div>
                </div>
                <button type="button" onClick={()=>void loadRegistrations()} disabled={registrationLoading} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-[11px] font-semibold text-slate-200 hover:border-sky-500/40 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${registrationLoading?'animate-spin':''}`}/>Refresh queue</button>
              </div>
              <div className="grid gap-3 border-b border-slate-800/80 p-4 sm:grid-cols-3">
                {[{label:'Total registrations',value:registrations.length,style:'text-white'},{label:'Awaiting approval',value:registrations.filter(x=>String(x.approval_status||'').toLowerCase()==='pending developer approval').length,style:'text-amber-300'},{label:'Approved schools',value:registrations.filter(x=>String(x.approval_status||'').toLowerCase()==='active'&&x.is_active===true).length,style:'text-emerald-300'}].map(item=><article key={item.label} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{item.label}</p><p className={`mt-1 text-2xl font-black tabular-nums ${item.style}`}>{item.value}</p></article>)}
              </div>
              <div className="grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_190px]">
                <label className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500"/><input aria-label="Search school registrations" value={registrationSearch} onChange={event=>setRegistrationSearch(event.target.value)} placeholder="Search school, code, email, contact or phone…" className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-sky-500"/></label>
                <select aria-label="Filter registration status" value={registrationFilter} onChange={event=>setRegistrationFilter(event.target.value as typeof registrationFilter)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"><option value="PENDING">Pending approval</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option><option value="ALL">All registrations</option></select>
              </div>
              {registrationError && <p role="alert" className="mx-4 mb-3 rounded-lg border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-200">{registrationError}</p>}
              {registrationMessage && <p role="status" className="mx-4 mb-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-200">{registrationMessage}</p>}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-xs">
                  <thead className="bg-slate-950/70 text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">School / location</th><th className="px-4 py-3">Applicant</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Registered</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Decision</th></tr></thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {visibleRegistrations.map(item=>{const pending=String(item.approval_status||'').toLowerCase()==='pending developer approval';const approved=String(item.approval_status||'').toLowerCase()==='active'&&item.is_active===true;return <tr key={item.institution_id} className="text-slate-300 hover:bg-slate-800/30">
                      <td className="px-4 py-3"><p className="font-semibold text-white">{item.school_name}</p><p className="mt-1 font-mono text-[10px] text-slate-500">{item.school_code||item.institution_id}</p><p className="mt-1 text-[10px] text-slate-500">{[item.city,item.state,item.country].filter(Boolean).join(', ')||item.address||'Location not supplied'}</p></td>
                      <td className="px-4 py-3"><p className="font-medium text-white">{item.contact_name||'Name not supplied'}</p><p className="mt-1 text-[10px] text-slate-500">{item.username||'No username'}</p></td>
                      <td className="px-4 py-3"><p>{item.admin_email||item.school_email||'No email'}</p><p className="mt-1 text-[10px] text-slate-500">{item.phone||'No phone'}</p></td>
                      <td className="px-4 py-3">{item.registered_at?new Date(item.registered_at).toLocaleString():'—'}</td>
                      <td className="px-4 py-3"><span className={`inline-flex rounded-full border px-2 py-1 text-[10px] font-bold ${approved?'border-emerald-500/30 bg-emerald-500/10 text-emerald-300':pending?'border-amber-500/30 bg-amber-500/10 text-amber-300':'border-slate-700 bg-slate-800 text-slate-300'}`}>{item.approval_status||'Unknown'}</span></td>
                      <td className="px-4 py-3 text-right">{pending?<div className="inline-flex gap-2"><button type="button" disabled={registrationBusy===item.institution_id} onClick={()=>void reviewRegistration(item,'approve')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50"><CheckCircle2 className="h-3.5 w-3.5"/>{registrationBusy===item.institution_id?'Saving…':'Approve'}</button><button type="button" disabled={registrationBusy===item.institution_id} onClick={()=>void reviewRegistration(item,'reject')} className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-3 py-2 text-[10px] font-bold text-rose-200 hover:bg-rose-500/10 disabled:opacity-50"><XCircle className="h-3.5 w-3.5"/>Reject</button></div>:<span className="text-[10px] text-slate-500">{approved?'Approved — school login enabled':String(item.approval_status||'').toLowerCase()==='rejected'?'Rejected':'No action available'}</span>}</td>
                    </tr>})}
                    {!registrationLoading&&!visibleRegistrations.length&&<tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{registrations.length?'No registrations match this filter.':'No self-registrations found.'}</td></tr>}
                    {registrationLoading&&!registrations.length&&<tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Loading registration queue…</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-slate-800/80 px-5 py-3 text-[10px] text-slate-500">Approval activates only the school administrator account. Developer client permissions remain a separate, explicit grant. Every decision is written to the Developer audit log.</p>
            </section>

            <section className="rounded-xl border border-rose-500/20 bg-slate-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-sm font-bold">Login security alerts</h2><p className="mt-1 text-[11px] text-slate-400">Wrong username/password attempts with the attempted school code, request path and source IP. Refreshes every 30 seconds.</p></div>
                <button onClick={()=>void loadSecurityAlerts()} className="rounded-lg border border-slate-700 px-3 py-2 text-[11px] hover:bg-slate-800">Refresh alerts</button>
              </div>
              {securityAlertsError && <p role="alert" className="mt-3 text-xs text-rose-300">{securityAlertsError}</p>}
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-[11px]">
                  <thead className="text-slate-500"><tr><th className="py-2 pr-3">School / path</th><th className="py-2 pr-3">Attempted username</th><th className="py-2 pr-3">Reason</th><th className="py-2 pr-3">IP</th><th className="py-2">Time</th></tr></thead>
                  <tbody className="divide-y divide-slate-800">
                    {securityAlerts.map(alert=><tr key={alert.id} className="text-slate-300"><td className="py-2 pr-3"><p className="font-semibold text-white">{alert.institution_name || 'School not identified'}</p><p className="mt-1 font-mono text-[10px] text-slate-500">{alert.institution_code || alert.institution_id || 'No school code'} · {alert.request_path}</p></td><td className="py-2 pr-3">{alert.attempted_identifier}</td><td className="py-2 pr-3"><span className="rounded bg-rose-500/10 px-2 py-1 text-rose-300">{alert.reason}</span></td><td className="py-2 pr-3">{alert.ip_address || '—'}</td><td className="py-2">{new Date(alert.created_at).toLocaleString()}</td></tr>)}
                    {!securityAlerts.length && <tr><td colSpan={5} className="py-6 text-center text-slate-500">No failed login attempts recorded.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
              <article className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                <div className="flex items-center justify-between gap-3">
                  <div><h2 className="text-sm font-bold">School lifecycle &amp; sales funnel</h2><p className="mt-1 text-[11px] text-slate-400">Calculated from registered institutions and their current PostgreSQL license records</p></div>
                  <span className="text-[10px] text-slate-500">Live database</span>
                </div>
                <div className="mt-5 space-y-3">
                  {lifecycleBars.map(item => <div key={item.label}>
                    <div className="mb-1 flex items-center justify-between text-xs"><span className="text-slate-300">{item.label}</span><strong className="tabular-nums text-white">{item.value}</strong></div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className={item.color + ' h-full rounded-full'} style={{width: (item.value / maxLifecycle * 100) + '%'}} /></div>
                  </div>)}
                </div>
              </article>
              <article className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                <h2 className="text-sm font-bold">Follow-up queue</h2>
                <p className="mt-1 text-[11px] text-slate-400">Schools requiring a human follow-up based on actual license status</p>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-slate-950 p-3"><p className="text-[10px] text-slate-500">Follow-up required</p><p className="mt-1 text-2xl font-black text-amber-300">{lifecycle.followUp}</p></div>
                  <div className="rounded-lg bg-slate-950 p-3"><p className="text-[10px] text-slate-500">Purchased schools</p><p className="mt-1 text-2xl font-black text-emerald-300">{lifecycle.purchased}</p></div>
                  <div className="rounded-lg bg-slate-950 p-3"><p className="text-[10px] text-slate-500">Expiring within 7 days</p><p className="mt-1 text-2xl font-black text-orange-300">{lifecycle.expiring}</p></div>
                  <div className="rounded-lg bg-slate-950 p-3"><p className="text-[10px] text-slate-500">Expired licenses</p><p className="mt-1 text-2xl font-black text-rose-300">{lifecycle.expired}</p></div>
                </div>
                <div className="mt-4 border-t border-slate-800 pt-4">
                  <label className="block text-[10px] font-semibold text-slate-400">Monthly school registration target</label>
                  <div className="mt-2 flex gap-2"><input type="number" min="0" max="1000000" step="1" value={schoolTarget} onChange={event=>setSchoolTarget(event.target.value)} placeholder="Set target" className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"/><button onClick={()=>void saveSchoolTarget()} disabled={targetSaving} className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{targetSaving?'Saving…':'Save target'}</button></div>
                  {targetError&&<p role="alert" className="mt-2 text-[10px] text-rose-300">{targetError}</p>}
                  {targetMessage&&<p role="status" className="mt-2 text-[10px] text-emerald-300">{targetMessage}</p>}
                  <p className="mt-2 text-[10px] text-slate-500">Current month registrations: {schoolRows.filter(s=>s.created_at && new Date(s.created_at).getFullYear()===new Date().getFullYear() && new Date(s.created_at).getMonth()===new Date().getMonth()).length} / {schoolTarget === '' ? 'Target not set' : schoolTarget}</p>
                  {Number(schoolTarget)>0&&<div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-sky-500" style={{width:Math.min(100,(schoolRows.filter(s=>s.created_at && new Date(s.created_at).getFullYear()===new Date().getFullYear() && new Date(s.created_at).getMonth()===new Date().getMonth()).length/Number(schoolTarget))*100)+'%'}}/></div>}
                </div>
              </article>
            </section>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {metrics.map(item => {
                const Icon = item.icon;
                return <article key={item.label} className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                  <div className="flex items-center justify-between text-slate-400"><span className="text-xs">{item.label}</span><Icon className="h-4 w-4" /></div>
                  <p className="mt-3 text-2xl font-black tabular-nums">{item.value}</p>
                </article>;
              })}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900">
              <div className="border-b border-slate-800 px-4 py-3"><h2 className="text-sm font-bold">Registered schools</h2></div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead className="bg-slate-950/70 text-slate-400"><tr>
                    <th className="px-4 py-3">School</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Created</th><th className="px-4 py-3">Users</th><th className="px-4 py-3">Active</th><th className="px-4 py-3">Pending</th><th className="px-4 py-3">License / Demo</th><th className="px-4 py-3">Expiry</th>
                  </tr></thead>
                  <tbody className="divide-y divide-slate-800">
                    {(data?.schools || []).map(school => <tr key={school.id} className="text-slate-300">
                      <td className="px-4 py-3"><p className="font-semibold text-white">{school.name}</p><p className="mt-1 text-[10px] text-slate-500">{school.code} · {school.city || '—'}{school.state ? `, ${school.state}` : ''}</p></td>
                      <td className="px-4 py-3">{school.email || '—'}<p className="mt-1 text-[10px] text-slate-500">{school.phone || ''}</p></td>
                      <td className="px-4 py-3">{school.created_at ? new Date(school.created_at).toLocaleDateString() : '—'}</td>
                      <td className="px-4 py-3 tabular-nums">{school.user_count}</td><td className="px-4 py-3 tabular-nums">{school.active_user_count}</td><td className="px-4 py-3 tabular-nums">{school.pending_user_count}</td>
                      <td className="px-4 py-3"><span className={`rounded-full border px-2 py-1 text-[10px] font-bold ${school.license_status === 'ACTIVE' ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : school.license_status === 'TRIAL' ? 'border-sky-500/30 bg-sky-500/10 text-sky-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-300'}`}>{school.license_status || 'NOT_INITIALIZED'}</span><p className="mt-1 text-[10px] text-slate-500">{school.license_plan || 'No plan'}{school.is_evaluation ? ' · Evaluation' : ''}</p></td>
                      <td className="px-4 py-3">{school.license_expires_at ? <><p>{new Date(school.license_expires_at).toLocaleDateString()}</p><p className="mt-1 text-[10px] text-slate-500">{school.license_status === 'EXPIRED' ? 'Expired' : `${school.license_days_remaining ?? '—'} days left`}</p></> : 'No expiry recorded'}</td>
                    </tr>)}
                    {!data?.schools?.length && <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No school records found.</td></tr>}
                  </tbody>
                </table>
              </div>

            </div>

            <section className="space-y-4 rounded-xl border border-sky-500/20 bg-slate-900 p-5">
              <div><h2 className="text-sm font-bold">Central license management</h2><p className="mt-1 text-xs text-slate-400">Only the configured TEQVERSE Platform Owner can issue, suspend, revoke or reactivate school licenses. These actions never delete institution records.</p></div>
              <div className="grid gap-3 md:grid-cols-4">
                <label className="space-y-1 text-[11px] text-slate-400 md:col-span-2">School institution
                  <select value={licenseSchoolId} onChange={event=>setLicenseSchoolId(event.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-white">
                    <option value="">Select school</option>{(data?.schools||[]).map(school=><option key={school.id} value={school.id}>{school.name} · {school.code}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-[11px] text-slate-400">Plan
                  <select value={licensePlan} onChange={event=>setLicensePlan(event.target.value as typeof licensePlan)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-white">
                    {(['BASIC','PRO','PREMIUM','ENTERPRISE'] as const).map(plan=><option key={plan} value={plan}>{plan}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-[11px] text-slate-400">Duration
                  <select value={licenseMonths} onChange={event=>setLicenseMonths(Number(event.target.value) as 3|6|12)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-white">
                    <option value={3}>3 months</option><option value={6}>6 months</option><option value={12}>12 months</option>
                  </select>
                </label>
              </div>
              {(() => { const school=data?.schools?.find(item=>item.id===licenseSchoolId); return school ? <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold text-white">{school.name}</p><p className="mt-1 font-mono text-[10px] text-slate-500">{school.id}</p></div><span className="rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-1 text-[10px] font-bold text-sky-200">{school.license_status || 'NOT_INITIALIZED'} · {school.license_plan || 'No plan'}</span></div><p className="mt-2 text-[10px] text-slate-400">Expiry: {school.license_expires_at ? new Date(school.license_expires_at).toLocaleString() : 'Not set'} · {school.license_days_remaining ?? '—'} days remaining</p></div> : null; })()}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={()=>void manageSchoolLicense('activate')} disabled={!licenseSchoolId||licenseBusy} className="rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{licenseBusy?'Saving…':'Activate ' + licenseMonths + ' months'}</button>
                <button type="button" onClick={()=>void manageSchoolLicense('suspend')} disabled={!licenseSchoolId||licenseBusy||data?.schools?.find(item=>item.id===licenseSchoolId)?.license_status!=='ACTIVE'} className="rounded-lg border border-amber-500/40 px-4 py-2.5 text-xs font-bold text-amber-200 disabled:opacity-40">Suspend</button>
                <button type="button" onClick={()=>void manageSchoolLicense('revoke')} disabled={!licenseSchoolId||licenseBusy||!['ACTIVE','TRIAL','SUSPENDED'].includes(String(data?.schools?.find(item=>item.id===licenseSchoolId)?.license_status||''))} className="rounded-lg border border-rose-500/40 px-4 py-2.5 text-xs font-bold text-rose-200 disabled:opacity-40">Revoke</button>
                <button type="button" onClick={()=>void manageSchoolLicense('reactivate')} disabled={!licenseSchoolId||licenseBusy||data?.schools?.find(item=>item.id===licenseSchoolId)?.license_status!=='SUSPENDED'} className="rounded-lg border border-sky-500/40 px-4 py-2.5 text-xs font-bold text-sky-200 disabled:opacity-40">Reactivate suspended license</button>
              </div>
              {licenseMessage&&<p role="status" className="text-xs text-emerald-300">{licenseMessage}</p>}
              {licenseError&&<p role="alert" className="text-xs text-rose-300">{licenseError}</p>}
            </section>

            <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-sm font-bold">Client operations & data vault</h2><p className="mt-1 text-xs text-slate-400">Central school-wise status, records, staff activity and controlled exports. Connectivity is based on recent successful sync.</p></div>
                <div className="flex items-center gap-2">
                  <select aria-label="Select client for monitoring" value={monitorClientId} onChange={event=>setMonitorClientId(event.target.value)} className="max-w-xs rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
                    <option value="">Select client institution</option>
                    {(data?.schools || []).map(school=><option key={school.id} value={school.id}>{school.name} · {school.code}</option>)}
                  </select>
                  <button type="button" onClick={()=>void loadClientMonitoring(monitorClientId)} disabled={!monitorClientId||monitorLoading} className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${monitorLoading?'animate-spin':''}`}/>Refresh</button>
                </div>
              </div>
              {monitorError && <p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{monitorError}</p>}
              {!monitorClientId ? <p className="rounded-lg border border-dashed border-slate-700 p-6 text-center text-xs text-slate-500">Select a registered client school to inspect its data and staff.</p> : monitorLoading && !monitorData ? <p className="p-6 text-center text-xs text-slate-400">Loading client monitoring…</p> : monitorData ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/70 p-4">
                    <div><p className="text-sm font-bold text-white">{monitorData.client?.name}</p><p className="mt-1 text-[10px] text-slate-400">{monitorData.client?.code} · Last successful sync: {monitorData.client?.last_sync_at ? new Date(monitorData.client.last_sync_at).toLocaleString() : 'Never synced'}</p></div>
                    <span className={`rounded-full border px-3 py-1.5 text-[11px] font-bold ${monitorData.client?.connectivity_status==='ONLINE'?'border-emerald-500/30 bg-emerald-500/10 text-emerald-300':monitorData.client?.connectivity_status==='OFFLINE'?'border-rose-500/30 bg-rose-500/10 text-rose-300':'border-amber-500/30 bg-amber-500/10 text-amber-300'}`}>{monitorData.client?.connectivity_status || 'UNKNOWN'}</span>
                  </div>
                  <div className="grid gap-2 grid-cols-2 md:grid-cols-4 xl:grid-cols-4">
                    {[
                      ['Students',monitorData.client?.student_count],['Staff',monitorData.client?.staff_count],['Classes',monitorData.client?.class_count],['Accounts',monitorData.client?.account_count],
                      ['Active accounts',monitorData.client?.active_account_count],['Attendance rows',monitorData.client?.attendance_records],['Fee receipts',monitorData.client?.fee_payment_records],['Collected fees',`₹${Number(monitorData.client?.collected_fees || 0).toLocaleString('en-IN')}`],['Documents',monitorData.client?.document_count],['Active sessions',monitorData.client?.active_sessions],['Pending conflicts',monitorData.client?.pending_sync_conflicts]
                    ].map(([label,value])=><div key={String(label)} className="rounded-lg border border-slate-800 bg-slate-950 p-3"><p className="text-[10px] text-slate-400">{label}</p><p className="mt-1 text-lg font-black tabular-nums text-white">{value ?? '—'}</p></div>)}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><h3 className="text-xs font-bold">Client data downloads</h3><p className="mt-1 text-[10px] text-slate-400">CSV exports are logged. Passwords, session tokens, Aadhaar numbers and biometric templates are excluded.</p></div>
                    <div className="flex flex-wrap gap-2">
                      {([['accounts','Accounts'],['students','Students'],['staff','Staff'],['attendance','Attendance'],['fee_payments','Fee payments']] as const).map(([dataset,label])=><button key={dataset} type="button" onClick={()=>void downloadClientDataset(dataset)} disabled={Boolean(exportBusy)} className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] font-semibold text-sky-200 disabled:opacity-50">{exportBusy===dataset?'Preparing…':`Download ${label}`}</button>)}
                    </div>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-800">
                    <div className="border-b border-slate-800 px-3 py-3"><h3 className="text-xs font-bold">Client staff activity</h3></div>
                    <table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-slate-950 text-slate-400"><tr><th className="px-3 py-2">Staff</th><th className="px-3 py-2">Role / Department</th><th className="px-3 py-2">Account</th><th className="px-3 py-2">Last sync</th><th className="px-3 py-2">Activity</th></tr></thead>
                      <tbody className="divide-y divide-slate-800">{(monitorData.staff || []).map((member:any)=><tr key={member.id} className="text-slate-300"><td className="px-3 py-3"><p className="font-semibold text-white">{member.name}</p><p className="text-[10px] text-slate-500">{member.emp_id} · {member.email}</p></td><td className="px-3 py-3">{member.designation || member.role}<p className="text-[10px] text-slate-500">{member.department}</p></td><td className="px-3 py-3">{member.account_id ? (member.account_is_active ? 'Active' : 'Disabled') : 'No linked login'}</td><td className="px-3 py-3">{member.last_sync_at ? new Date(member.last_sync_at).toLocaleString() : 'No sync recorded'}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${member.presence_status==='ONLINE'?'bg-emerald-500/10 text-emerald-300':member.presence_status==='ACCOUNT_ACTIVE'?'bg-amber-500/10 text-amber-300':'bg-slate-800 text-slate-400'}`}>{member.presence_status}</span></td></tr>)}
                        {!monitorData.staff?.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No staff records found for this client.</td></tr>}
                      </tbody>
                    </table>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-slate-800">
                    <div className="border-b border-slate-800 px-3 py-3"><h3 className="text-xs font-bold">All client accounts</h3><p className="mt-1 text-[10px] text-slate-400">School admin, teachers, staff, students and parent accounts. Credentials and secrets are never displayed.</p></div>
                    <table className="w-full min-w-[820px] text-left text-xs"><thead className="bg-slate-950 text-slate-400"><tr><th className="px-3 py-2">Account</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Last login</th><th className="px-3 py-2">Last sync</th></tr></thead>
                      <tbody className="divide-y divide-slate-800">{(monitorData.accounts || []).map((account:any)=><tr key={account.id} className="text-slate-300"><td className="px-3 py-3"><p className="font-semibold text-white">{account.full_name || account.username}</p><p className="text-[10px] text-slate-500">{account.username} · {account.email || 'No email'}</p></td><td className="px-3 py-3">{account.designation || account.role}</td><td className="px-3 py-3">{account.is_active && String(account.status).toLowerCase()==='active'?'Active':account.status || 'Inactive'}</td><td className="px-3 py-3">{account.last_login_at ? new Date(account.last_login_at).toLocaleString() : 'Never logged in'}</td><td className="px-3 py-3">{account.last_sync_at ? new Date(account.last_sync_at).toLocaleString() : 'No sync recorded'}</td></tr>)}
                        {!monitorData.accounts?.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No account records found for this client.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[10px] text-slate-500">Presence is an operational indicator, not a live device heartbeat. Online means successful sync within five minutes; account active only means the login is enabled.</p>
                </>
              ) : null}
            </section>

            <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-sm font-bold">Developer task assignment</h2><p className="mt-1 text-xs text-slate-400">Assign tracked work to a Developer for a client school. The Developer must already have an active client.tasks permission.</p></div>
                <button type="button" onClick={() => void loadOwnerTasks()} disabled={tasksLoading} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 disabled:opacity-50">{tasksLoading ? 'Refreshing…' : 'Refresh assignments'}</button>
              </div>
              <form onSubmit={assignDeveloperTask} className="grid gap-3 md:grid-cols-2">
                <label className="space-y-1 text-[11px] text-slate-400">Assigned Developer
                  <select required value={selectedDeveloper} onChange={event=>setSelectedDeveloper(event.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
                    <option value="">Select active Developer</option>
                    {developers.filter(item=>item.status==='ACTIVE').map(item=><option key={item.id} value={item.id}>{item.full_name} · {item.email}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-[11px] text-slate-400">Client school
                  <select required value={selectedClient} onChange={event=>setSelectedClient(event.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
                    <option value="">Select client school</option>
                    {clients.map(item=><option key={item.id} value={item.id}>{item.name} · {item.code}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-[11px] text-slate-400 md:col-span-2">Task title
                  <input required maxLength={200} value={taskTitle} onChange={event=>setTaskTitle(event.target.value)} placeholder="e.g. Fix student attendance sync issue" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                </label>
                <label className="space-y-1 text-[11px] text-slate-400 md:col-span-2">Description
                  <textarea maxLength={5000} rows={3} value={taskDescription} onChange={event=>setTaskDescription(event.target.value)} placeholder="Describe expected outcome, affected module and acceptance criteria…" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
                </label>
                <label className="space-y-1 text-[11px] text-slate-400">Priority
                  <select value={taskPriority} onChange={event=>setTaskPriority(event.target.value as typeof taskPriority)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
                    <option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="URGENT">Urgent</option>
                  </select>
                </label>
                <label className="space-y-1 text-[11px] text-slate-400">Due date (optional)
                  <input type="datetime-local" value={taskDueAt} onChange={event=>setTaskDueAt(event.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
                </label>
                <div className="flex items-center gap-2 md:col-span-2">
                  <button type="submit" disabled={taskBusy||!selectedDeveloper||!selectedClient||!taskTitle.trim()} className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{taskBusy?'Assigning…':'Assign task'}</button>
                  <span className="text-[10px] text-slate-500">Assignment is blocked by the API unless the active client.tasks grant exists.</span>
                </div>
              </form>
              {taskMessage && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-200">{taskMessage}</p>}
              {taskError && <p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-200">{taskError}</p>}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[{label:'Total',value:ownerTaskCounts.total},{label:'To do',value:ownerTaskCounts.todo},{label:'In progress',value:ownerTaskCounts.inProgress},{label:'Blocked',value:ownerTaskCounts.blocked},{label:'Done',value:ownerTaskCounts.done},{label:'Overdue',value:ownerTaskCounts.overdue}].map(item=><div key={item.label} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"><p className="text-[9px] font-semibold text-slate-500">{item.label}</p><p className="mt-1 text-lg font-black tabular-nums text-white">{item.value}</p></div>)}
              </div>
              <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_180px_180px]">
                <input aria-label="Search developer tasks" value={taskSearch} onChange={event=>setTaskSearch(event.target.value)} placeholder="Search task, developer or client…" className="min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white" />
                <select aria-label="Filter tasks by status" value={taskStatusFilter} onChange={event=>setTaskStatusFilter(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"><option value="ALL">All statuses</option><option value="TODO">To do</option><option value="IN_PROGRESS">In progress</option><option value="BLOCKED">Blocked</option><option value="DONE">Done</option></select>
                <select aria-label="Filter tasks by priority" value={taskPriorityFilter} onChange={event=>setTaskPriorityFilter(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"><option value="ALL">All priorities</option><option value="URGENT">Urgent</option><option value="HIGH">High</option><option value="MEDIUM">Medium</option><option value="LOW">Low</option></select>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400"><tr><th className="px-3 py-2">Task</th><th className="px-3 py-2">Developer</th><th className="px-3 py-2">Client</th><th className="px-3 py-2">Priority</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Due</th></tr></thead>
                  <tbody className="divide-y divide-slate-800">
                    {visibleOwnerTasks.map(task=><tr key={task.id} className="text-slate-300">
                      <td className="px-3 py-3"><p className="font-semibold text-white">{task.title}</p><p className="mt-1 max-w-sm whitespace-pre-wrap text-[10px] text-slate-500">{task.description || 'No description'}</p></td>
                      <td className="px-3 py-3">{task.developer_name}</td><td className="px-3 py-3">{task.client_name}</td>
                      <td className="px-3 py-3">{task.priority}</td><td className="px-3 py-3">{task.status.replace('_',' ')}</td>
                      <td className="px-3 py-3">{task.due_at ? <span className={task.status !== 'DONE' && new Date(task.due_at).getTime() < Date.now() ? 'font-semibold text-rose-300' : 'text-slate-300'}>{new Date(task.due_at).toLocaleString()}{task.status !== 'DONE' && new Date(task.due_at).getTime() < Date.now() ? ' · Overdue' : ''}</span> : 'No due date'}</td>
                    </tr>)}
                    {!tasksLoading && !visibleOwnerTasks.length && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">{ownerTasks.length ? 'No tasks match these filters.' : 'No Developer tasks assigned yet.'}</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
              <div className="flex items-center gap-2"><Code2 className="h-5 w-5 text-sky-300" /><div><h2 className="text-sm font-bold">Developer team management</h2><p className="mt-1 text-xs text-slate-400">Invite dedicated platform Developers. Existing school accounts cannot be promoted.</p></div></div>
              <form onSubmit={inviteDeveloper} className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                <input aria-label="Developer full name" required maxLength={256} value={developerName} onChange={event => setDeveloperName(event.target.value)} placeholder="Developer full name" className="min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                <input aria-label="Developer email" required type="email" value={developerEmail} onChange={event => setDeveloperEmail(event.target.value)} placeholder="developer@example.com" className="min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                <button type="submit" disabled={inviteBusy} className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><UserPlus className="h-4 w-4" />{inviteBusy ? 'Sending…' : 'Send invitation'}</button>
              </form>
              {developerMessage && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-xs text-emerald-200">{developerMessage}</p>}
              {developerError && <p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-200">{developerError}</p>}
              <div className="flex items-center justify-between"><h3 className="text-xs font-bold">Registered Developers ({developers.length})</h3><button type="button" onClick={() => void loadDevelopers()} className="text-xs font-semibold text-sky-300">Refresh list</button></div>
              <form onSubmit={saveClientGrant} className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                <h3 className="text-xs font-bold">Assign client school and permissions</h3>
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="space-y-1 text-[11px] text-slate-400">Developer<select required value={selectedDeveloper} onChange={event=>setSelectedDeveloper(event.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"><option value="">Select Developer</option>{developers.map(item=><option key={item.id} value={item.id}>{item.full_name} · {item.status}</option>)}</select></label>
                  <label className="space-y-1 text-[11px] text-slate-400">Client school<select required value={selectedClient} onChange={event=>setSelectedClient(event.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"><option value="">Select client school</option>{clients.map(item=><option key={item.id} value={item.id}>{item.name} · {item.code}</option>)}</select></label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Developer access profile</span>
                  {Object.entries(DEVELOPER_ACCESS_PROFILES).map(([name,permissions])=><button key={name} type="button" onClick={()=>setSelectedPermissions(permissions)} className="rounded-lg border border-sky-500/20 bg-sky-500/5 px-2.5 py-1.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/10">{name}</button>)}
                  <button type="button" onClick={()=>setSelectedPermissions(DEVELOPER_PERMISSIONS.map(item=>item.id))} className="rounded-lg border border-amber-500/20 px-2.5 py-1.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/10">Select all capabilities</button>
                </div>
                <p className="text-[10px] leading-4 text-slate-500">Profiles are starting presets only. Review each permission checkbox before saving. School-user role management requires the separate client.roles.view and client.roles.manage grants. Bulk assignment replaces existing grants for all listed institutions after confirmation.</p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{DEVELOPER_PERMISSIONS.map(permission=><label key={permission.id} className="flex items-center gap-2 rounded-lg border border-slate-800 px-3 py-2 text-[11px] text-slate-300"><input type="checkbox" checked={selectedPermissions.includes(permission.id)} onChange={event=>setSelectedPermissions(current=>event.target.checked?[...current,permission.id]:current.filter(value=>value!==permission.id))}/>{permission.label}</label>)}</div>
                <div className="flex flex-wrap gap-2"><button type="submit" disabled={grantBusy||bulkGrantBusy||!selectedDeveloper||!selectedClient||!selectedPermissions.length} className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{grantBusy?'Saving…':'Save client access'}</button><button type="button" onClick={()=>void applyBulkClientGrant()} disabled={grantBusy||bulkGrantBusy||!selectedDeveloper||!clients.length||!selectedPermissions.length} className="rounded-lg border border-violet-500/40 px-4 py-2 text-xs font-bold text-violet-200 disabled:opacity-50">{bulkGrantBusy?'Applying to schools…':`Apply to all ${clients.length} schools`}</button><button type="button" onClick={()=>void revokeClientGrant()} disabled={grantBusy||!selectedDeveloper||!selectedClient} className="rounded-lg border border-rose-500/40 px-4 py-2 text-xs font-bold text-rose-200 disabled:opacity-50">Revoke selected client</button></div>
                {grantMessage&&<p role="status" className="text-xs text-emerald-300">{grantMessage}</p>}
              </form>
              <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-xs"><thead className="text-slate-400"><tr><th className="px-3 py-2">Developer</th><th className="px-3 py-2">Username</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Client grants</th><th className="px-3 py-2">Expiry</th></tr></thead><tbody className="divide-y divide-slate-800">
                {developers.map(developer => <tr key={developer.id} className="text-slate-300"><td className="px-3 py-3"><p className="font-semibold text-white">{developer.full_name}</p><p className="text-[10px] text-slate-500">{developer.email}</p></td><td className="px-3 py-3 font-mono">{developer.username}</td><td className="px-3 py-3">{developer.status}</td><td className="px-3 py-3">{developer.active_client_grants}</td><td className="px-3 py-3">{developer.expires_at ? new Date(developer.expires_at).toLocaleDateString() : 'No expiry'}</td></tr>)}
                {!developers.length && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No Developer accounts found.</td></tr>}
              </tbody></table></div>
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
              <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <h2 className="text-sm font-bold">Duplicate email alerts</h2>
                {(data?.duplicateAlerts?.emails || []).length ? <ul className="mt-3 space-y-2 text-xs text-amber-200">{data!.duplicateAlerts.emails.map((item, i) => <li key={i} className="rounded-lg bg-amber-500/10 p-3">{item.email} · {item.occurrences} records<p className="mt-1 text-[10px] text-slate-400">{item.school_names.join(', ')}</p></li>)}</ul> : <p className="mt-3 text-xs text-slate-500">No duplicate school emails detected.</p>}
              </section>
              <section className="rounded-xl border border-slate-800 bg-slate-900 p-4">
                <h2 className="text-sm font-bold">Duplicate school-name alerts</h2>
                {(data?.duplicateAlerts?.schoolNames || []).length ? <ul className="mt-3 space-y-2 text-xs text-amber-200">{data!.duplicateAlerts.schoolNames.map((item, i) => <li key={i} className="rounded-lg bg-amber-500/10 p-3">{item.occurrences} matching records<p className="mt-1 text-[10px] text-slate-400">{item.school_names.join(', ')}</p></li>)}</ul> : <p className="mt-3 text-xs text-slate-500">No duplicate school names detected.</p>}
              </section>
            </div>
            <p className="text-[10px] text-slate-500">Last refreshed: {data?.generatedAt ? new Date(data.generatedAt).toLocaleString() : '—'}. License changes are owner-audited; school records are retained.</p>
          </>
        )}
      </section>
    </main>
  );
};
