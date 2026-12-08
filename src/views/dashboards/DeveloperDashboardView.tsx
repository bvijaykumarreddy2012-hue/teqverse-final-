import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowLeft, ArrowRight, Bell, Building2, CheckCircle2, Download, Upload, Users, UserRound, Database,
  ChevronRight, Clock3, Code2, FileText, Headphones, LayoutDashboard,
  Mail, RefreshCw, Search, ShieldCheck, Workflow, Wallet, Receipt, HardDrive, CalendarClock, MapPin, WifiOff
} from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { TeqverseLogo } from '../../components/TeqverseLogo';
import { jsPDF } from 'jspdf';
import { DeveloperLicenseWorkspace } from '../../components/DeveloperLicenseWorkspace';
import { DeveloperSystemHealthWorkspace } from '../../components/DeveloperSystemHealthWorkspace';

type Permission =
  | 'client.view' | 'client.support' | 'client.tasks'
  | 'client.mail.read' | 'client.mail.reply' | 'client.mail.send'
  | 'app.health.view' | 'app.logs.view' | 'release.request'
  | 'client.students.view' | 'client.staff.view' | 'client.data.export' | 'client.data.import'
  | 'client.roles.view' | 'client.roles.manage' | 'client.profile.manage' | 'client.grants.manage' | 'client.licenses.manage' | 'client.finance.view' | 'client.quotations.manage' | 'client.payments.view' | 'client.backups.manage' | 'client.audit.view' | 'client.documents.manage';

interface DeveloperClient {
  id: string;
  code: string;
  name: string;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  permissions: string[] | string;
  grant_expires_at?: string | null;
  email?: string | null;
  phone?: string | null;
  is_active?: boolean;
  created_at?: string | null;
  subscription_expires_at?: string | null;
  subscription_status?: string | null;
  subscription_plan?: string | null;
}
interface WorkspaceDetails {
  success: boolean;
  client: { id: string; code: string; name: string; email?: string | null; phone?: string | null; city?: string | null; state?: string | null; country?: string | null };
  permissions: Permission[];
  grant_expires_at?: string | null;
}
interface RegistrationRow {
  institution_id: string; school_code?: string | null; school_name: string;
  school_email?: string | null; phone?: string | null; address?: string | null;
  city?: string | null; state?: string | null; country?: string | null;
  registered_at?: string | null; admin_user_id: string; contact_name?: string | null;
  username?: string | null; admin_email?: string | null; approval_status?: string | null;
  is_active?: boolean; status_updated_at?: string | null;
  developer_grant_active?: boolean; granted_capabilities?: number;
}
interface Props { fullName?: string; email?: string; onLogout: () => void; }
interface ApiHealth { status: 'healthy' | 'degraded'; environment?: string; database?: { status: 'healthy' | 'degraded' | 'offline'; engine: 'PostgreSQL' | 'LocalPersistence'; latencyMs?: number; error?: string }; }
interface CommandCenterClient extends DeveloperClient { is_active?:boolean; student_count:number; staff_count:number; account_count:number; recently_active_accounts:number; active_sessions:number; created_at?:string|null; last_sync_at?:string|null; connectivity_status:'ONLINE'|'OFFLINE'|'NEVER_SYNCED'; }
interface PresencePerson { user_id:string; full_name:string; username?:string|null; role?:string|null; institution_id:string; institution_name:string; client_type?:string|null; last_seen_at?:string|null; is_online:boolean; }
interface SyncTrendPoint { hour:string; operations:number; }
interface CommandCenterData { summary:{totalSchools:number;totalStudents:number;totalStaff:number;totalAccounts:number;recentlyActiveAccounts:number;activeSessions:number;syncEvents5m:number;onlinePeople:number;notCurrentlyOnlinePeople:number}; clients:CommandCenterClient[]; onlinePeople:PresencePerson[]; offlinePeople:PresencePerson[]; syncTrend:SyncTrendPoint[]; generatedAt:string; pagination:{page:number;limit:number;total:number;pages:number}; presenceDefinition:string; }
type Section = 'overview' | 'diagnostics' | 'licenses' | 'support' | 'tasks' | 'mail' | 'health' | 'monitoring' | 'logs' | 'releases' | 'access' | 'data' | 'roles' | 'finance' | 'backups' | 'administration' | 'security';

const PERMISSION_LABELS: Record<Permission, string> = {
  'client.view': 'View client workspace',
  'client.support': 'Client support',
  'client.tasks': 'Support task management',
  'client.mail.read': 'Read client mail',
  'client.mail.reply': 'Reply to client mail',
  'client.mail.send': 'Send client mail',
  'app.health.view': 'Application health',
  'app.logs.view': 'Application logs',
  'release.request': 'Request a release',
  'client.students.view': 'View student records and counts',
  'client.staff.view': 'View staff records and counts',
  'client.data.export': 'Export approved client datasets',
  'client.data.import': 'Import student and staff CSV data',
  'client.roles.view': 'View school roles and permissions',
  'client.roles.manage': 'Manage school role permissions',
  'client.profile.manage': 'Edit institution profile details',
  'client.grants.manage': 'Activate, deactivate and remove client access',
  'client.licenses.manage': 'Manage license for this assigned school',
  'client.finance.view': 'View client finance',
  'client.quotations.manage': 'Create and manage quotations',
  'client.payments.view': 'View and record payment details',
  'client.backups.manage': 'Create, schedule and restore backups',
  'client.audit.view': 'View client audit logs',
  'client.documents.manage': 'Manage client documents'
};
const NAV: Array<{ id: Section; label: string; description: string; permission?: Permission; icon: React.ElementType }> = [
  { id: 'overview', label: 'Overview', description: 'Client workspace summary', permission: 'client.view', icon: LayoutDashboard },
  { id: 'licenses', label: 'License management', description: 'Activate, renew, suspend and revoke this assigned school license', permission: 'client.licenses.manage', icon: ShieldCheck },
  { id: 'support', label: 'Support centre', description: 'Client support workspace', permission: 'client.support', icon: Headphones },
  { id: 'tasks', label: 'Tasks', description: 'Assigned support tasks', permission: 'client.tasks', icon: Workflow },
  { id: 'mail', label: 'Communication', description: 'Client email workspace', permission: 'client.mail.read', icon: Mail },
  { id: 'health', label: 'Application health', description: 'Service and sync health', permission: 'app.health.view', icon: Activity },
  { id: 'monitoring', label: 'Client & staff monitoring', description: 'Online activity, staff presence and account timelines', permission: 'app.health.view', icon: Activity },
  { id: 'logs', label: 'Application logs', description: 'Technical diagnostics', permission: 'app.logs.view', icon: FileText },
  { id: 'diagnostics', label: 'Diagnostics & client reports', description: 'Sync failures, conflict trends and school service requests', permission: 'app.logs.view', icon: Activity },
  { id: 'releases', label: 'Release requests', description: 'Request application releases', permission: 'release.request', icon: Bell },
  { id: 'data', label: 'Students, staff & data', description: 'Institution records, import and export', permission: 'client.students.view', icon: Database },
  { id: 'roles', label: 'School roles & permissions', description: 'Manage institution role permission matrix', permission: 'client.roles.view', icon: ShieldCheck },
  { id: 'finance', label: 'Quotations & payments', description: 'Client quotations, invoices and payment records', permission: 'client.finance.view', icon: Wallet },
  { id: 'backups', label: 'Backup & restore', description: 'Pre-change, scheduled backups and recovery', permission: 'client.backups.manage', icon: HardDrive },
  { id: 'administration', label: 'Institution administration', description: 'School profile, academics, attendance, fees, documents, transport, meetings, subscriptions and audit', permission: 'client.view', icon: Building2 },
  { id: 'security', label: 'Login security alerts', description: 'Failed login attempts for this assigned school', permission: 'client.audit.view', icon: Bell },
  { id: 'access', label: 'Access & permissions', description: 'Your current client grant', icon: ShieldCheck }
];
const normalizePermissions = (value: DeveloperClient['permissions']): Permission[] => {
  let parsed: unknown = value;
  if (typeof value === 'string') { try { parsed = JSON.parse(value); } catch { parsed = []; } }
  return Array.isArray(parsed) ? parsed.map(String).filter((item): item is Permission => item in PERMISSION_LABELS) : [];
};
const formatDate = (value?: string | null) => value ? new Date(value).toLocaleString() : 'No expiry';

// Client workspace navigation is intentionally driven by the live server grant response.
export const DeveloperDashboardView: React.FC<Props> = ({ fullName, email, onLogout }) => {
  const [clients, setClients] = useState<DeveloperClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [commandCenter,setCommandCenter]=useState<CommandCenterData|null>(null);
  const [commandCenterLoading,setCommandCenterLoading]=useState(false);
  const [commandCenterError,setCommandCenterError]=useState('');
  const [directoryPage,setDirectoryPage]=useState(1);
  const [connectivityFilter,setConnectivityFilter]=useState<'ALL'|'ONLINE'|'OFFLINE'|'NEVER_SYNCED'>('ALL');
  const [directorySort,setDirectorySort]=useState<'NAME'|'STUDENTS'|'STAFF'|'LAST_ACTIVITY'>('NAME');
  const [institutionView,setInstitutionView]=useState<'CARDS'|'TABLE'>('CARDS');
  const [expirySearch,setExpirySearch]=useState('');
  const [expiryFilter,setExpiryFilter]=useState('ALL');
  const [expirySort,setExpirySort]=useState('SOONEST');
  const [expandedClientId,setExpandedClientId]=useState<string|null>(null);
  const [clientEditId,setClientEditId]=useState<string|null>(null);
  const [clientEditForm,setClientEditForm]=useState({name:'',email:'',phone:'',city:'',state:'',country:''});
  const [clientActionBusy,setClientActionBusy]=useState<string|null>(null);
  const [clientActionMessage,setClientActionMessage]=useState('');
  const [activeClient, setActiveClient] = useState<WorkspaceDetails | null>(null);
  const activeClientRef = useRef<WorkspaceDetails | null>(null);
  useEffect(() => { activeClientRef.current = activeClient; }, [activeClient]);
  const [activeSection, setActiveSection] = useState<Section>('overview');
  const [adminInitialArea, setAdminInitialArea] = useState<AdminArea>('profile');
  const [portalModule, setPortalModule] = useState('portal-overview');
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [apiHealth, setApiHealth] = useState<ApiHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [registrationLoading, setRegistrationLoading] = useState(false);
  const [registrationBusy, setRegistrationBusy] = useState('');
  const [registrationError, setRegistrationError] = useState('');
  const [registrationMessage, setRegistrationMessage] = useState('');
  const [registrationFilter, setRegistrationFilter] = useState<'ALL'|'PENDING'|'APPROVED'|'REJECTED'>('PENDING');
  const [registrationSearch, setRegistrationSearch] = useState('');

  const loadClients = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const response = await apiClient.get<{ success: boolean; clients: DeveloperClient[] }>('/api/developer-crm/me/clients', 45000);
      if (response.status !== 200 || !response.data?.success) {
        setError(response.error || 'Developer workspace could not be loaded. Your access may be inactive.');
        setClients([]);
        setActiveClient(null);
        return;
      }
      const next = Array.isArray(response.data.clients) ? response.data.clients : [];
      setClients(next);
      if (activeClientRef.current && !next.some(client => client.id === activeClientRef.current!.client.id)) {
        setActiveClient(null);
        setActiveSection('overview');
        setWorkspaceError('Your access to this client is no longer active.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to the Developer workspace.');
      setClients([]);
    } finally { setLoading(false); setRefreshing(false); }
  }, []);

  useEffect(() => { void loadClients(); }, [loadClients]);

  useEffect(() => {
    let mounted = true;
    const loadApiHealth = async () => {
      setHealthLoading(true);
      try {
        const response = await apiClient.get<ApiHealth>('/api/health');
        if (mounted && response.status === 200 && response.data) setApiHealth(response.data);
        else if (mounted) setApiHealth(null);
      } catch { if (mounted) setApiHealth(null); }
      finally { if (mounted) setHealthLoading(false); }
    };
    void loadApiHealth();
    return () => { mounted = false; };
  }, []);

  const loadCommandCenter = useCallback(async (page:number, term:string, status:string) => {
    setCommandCenterLoading(true); setCommandCenterError('');
    try {
      const params=new URLSearchParams({page:String(page),limit:'25',search:term,status});
      const response=await apiClient.get<CommandCenterData & {success:boolean}>('/api/developer-crm/me/command-center?'+params.toString(),45000);
      if(response.status!==200||!response.data?.success) throw new Error(response.error||'Platform metrics could not be loaded.');
      setCommandCenter(response.data);
    } catch(err:any) { setCommandCenterError(err?.message||'Platform metrics could not be loaded.'); setCommandCenter(null); }
    finally { setCommandCenterLoading(false); }
  },[]);
  useEffect(()=>{ const timer=window.setTimeout(()=>void loadCommandCenter(directoryPage,search,connectivityFilter),350); return ()=>window.clearTimeout(timer); },[loadCommandCenter,directoryPage,search,connectivityFilter]);
  useEffect(()=>{const timer=window.setInterval(()=>void loadCommandCenter(directoryPage,search,connectivityFilter),30000);return()=>window.clearInterval(timer);},[loadCommandCenter,directoryPage,search,connectivityFilter]);
  const loadRegistrations = useCallback(async () => {
    setRegistrationLoading(true);
    setRegistrationError('');
    try {
      const response = await apiClient.get<{success:boolean;registrations:RegistrationRow[];summary:{total:number;pending:number;approved:number;rejected:number;assigned:number}}>('/api/developer-crm/me/registrations', 45000);
      if (response.status !== 200 || !response.data?.success) {
        setRegistrationError(response.error || 'Global school registration directory is unavailable.');
        setRegistrations([]);
        return;
      }
      setRegistrations(Array.isArray(response.data.registrations) ? response.data.registrations : []);
    } catch (err:any) {
      setRegistrationError(err?.message || 'Unable to load school registration directory.');
      setRegistrations([]);
    } finally { setRegistrationLoading(false); }
  }, []);

  const reviewSchoolRegistration = async (registration: RegistrationRow, decision: 'approve'|'reject') => {
    let reason = '';
    if (decision === 'reject') {
      const supplied = window.prompt('Enter a reason for rejecting ' + registration.school_name + ' (minimum 5 characters):');
      if (supplied === null) return;
      reason = supplied.trim();
      if (reason.length < 5) { setRegistrationError('A rejection reason of at least 5 characters is required.'); return; }
    } else if (!window.confirm('Approve ' + registration.school_name + ' and grant this Developer full client operations access?')) return;
    setRegistrationBusy(registration.institution_id);
    setRegistrationError('');
    setRegistrationMessage('');
    try {
      const response = await apiClient.post<{success:boolean;decision:string;developerGrantCreated:boolean}>('/api/developer-crm/me/registrations/' + encodeURIComponent(registration.institution_id) + '/review', {decision, ...(reason ? {reason} : {})});
      if (response.status < 200 || response.status >= 300 || !response.data?.success) {
        setRegistrationError(response.error || 'School registration decision could not be saved.');
        return;
      }
      setRegistrationMessage(registration.school_name + ' was ' + decision + 'd. ' + (decision === 'approve' ? 'Full Developer client access is now active.' : 'The school administrator login remains blocked.'));
      await Promise.all([loadRegistrations(), loadClients(true)]);
    } catch (err:any) {
      setRegistrationError(err?.message || 'School registration review failed.');
    } finally { setRegistrationBusy(''); }
  };

  const grantExistingSchoolAccess = async (registration: RegistrationRow) => {
    if (!window.confirm('Grant full Developer operations access to ' + registration.school_name + '?')) return;
    setRegistrationBusy(registration.institution_id);
    setRegistrationError('');
    setRegistrationMessage('');
    try {
      const response = await apiClient.post<{success:boolean}>('/api/developer-crm/me/registrations/' + encodeURIComponent(registration.institution_id) + '/grant-access', {});
      if (response.status < 200 || response.status >= 300 || !response.data?.success) {
        setRegistrationError(response.error || 'Developer access could not be granted.');
        return;
      }
      setRegistrationMessage('Full Developer access granted to ' + registration.school_name + '.');
      await Promise.all([loadRegistrations(), loadClients(true)]);
    } catch (err:any) {
      setRegistrationError(err?.message || 'Developer access could not be granted.');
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

  useEffect(() => { void loadRegistrations(); }, [loadRegistrations]);


  const expiryRows = useMemo(() => {
    const now=Date.now(), term=expirySearch.trim().toLowerCase();
    return clients.filter(client=>{const matches=!term||client.name.toLowerCase().includes(term)||client.code.toLowerCase().includes(term);const expiry=client.grant_expires_at?new Date(client.grant_expires_at).getTime():null;const days=expiry===null?null:Math.ceil((expiry-now)/86400000);const statusMatch=expiryFilter==='ALL'||(expiryFilter==='NO_EXPIRY'&&days===null)||(expiryFilter==='EXPIRED'&&days!==null&&days<0)||(expiryFilter==='7'&&days!==null&&days>=0&&days<=7)||(expiryFilter==='30'&&days!==null&&days>=0&&days<=30)||(expiryFilter==='90'&&days!==null&&days>=0&&days<=90);return matches&&statusMatch;}).sort((a,b)=>{if(expirySort==='NAME')return a.name.localeCompare(b.name);if(expirySort==='JOINED')return new Date(b.created_at||0).getTime()-new Date(a.created_at||0).getTime();return (a.grant_expires_at?new Date(a.grant_expires_at).getTime():Number.MAX_SAFE_INTEGER)-(b.grant_expires_at?new Date(b.grant_expires_at).getTime():Number.MAX_SAFE_INTEGER);});
  },[clients,expirySearch,expiryFilter,expirySort]);

  const beginClientEdit = (client:CommandCenterClient) => {
    setClientEditId(client.id);
    setClientEditForm({name:client.name||'',email:client.email||'',phone:client.phone||'',city:client.city||'',state:client.state||'',country:client.country||''});
    setClientActionMessage('');
    setExpandedClientId(client.id);
  };
  const saveClientEdit = async (clientId:string) => {
    setClientActionBusy(clientId);setClientActionMessage('');
    try {
      const response=await apiClient.put<{success:boolean}>(`/api/developer-crm/me/clients/${encodeURIComponent(clientId)}`,clientEditForm);
      if(response.status!==200||!response.data?.success) throw new Error(response.error||'Client details could not be updated.');
      setClientEditId(null);setClientActionMessage('Institution details updated successfully.');
      await loadClients(true);await loadCommandCenter(directoryPage,search,connectivityFilter);
    } catch(error:any){setClientActionMessage(error?.message||'Client details could not be updated.');}
    finally{setClientActionBusy(null);}
  };
  const setClientActive = async (clientId:string,isActive:boolean) => {
    setClientActionBusy(clientId);setClientActionMessage('');
    try {
      const response=await apiClient.patch<{success:boolean}>(`/api/developer-crm/me/clients/${encodeURIComponent(clientId)}/status`,{isActive});
      if(response.status!==200||!response.data?.success) throw new Error(response.error||'Client status could not be changed.');
      if(activeClientRef.current?.client.id===clientId&&!isActive){setActiveClient(null);setActiveSection('overview');}
      setClientActionMessage(isActive?'Client access activated.':'Client access deactivated.');
      await loadClients(true);await loadCommandCenter(directoryPage,search,connectivityFilter);
    } catch(error:any){setClientActionMessage(error?.message||'Client status could not be changed.');}
    finally{setClientActionBusy(null);}
  };
  const removeClientGrant = async (clientId:string) => {
    if(!window.confirm('Remove this institution from your Developer client list? School data and school accounts will be preserved.'))return;
    setClientActionBusy(clientId);setClientActionMessage('');
    try {
      const response=await apiClient.request<{success:boolean;institutionDataPreserved?:boolean}>(`/api/developer-crm/me/clients/${encodeURIComponent(clientId)}`,{method:'DELETE'});
      if(response.status!==200||!response.data?.success) throw new Error(response.error||'Client access could not be removed.');
      if(activeClientRef.current?.client.id===clientId){setActiveClient(null);setActiveSection('overview');}
      setExpandedClientId(null);setClientEditId(null);
      setClientActionMessage('Client access removed. Institution data was preserved.');
      await loadClients(true);await loadCommandCenter(directoryPage,search,connectivityFilter);
    } catch(error:any){setClientActionMessage(error?.message||'Client access could not be removed.');}
    finally{setClientActionBusy(null);}
  };

  const openWorkspace = async (client: DeveloperClient) => {
    setWorkspaceLoading(true);
    setWorkspaceError('');
    try {
      // The server revalidates developer status, grant status, expiry and client permission.
      const response = await apiClient.get<WorkspaceDetails>(`/api/developer-crm/me/clients/${encodeURIComponent(client.id)}/workspace`, 45000);
      if (response.status !== 200 || !response.data?.success) {
        setWorkspaceError(response.error || 'Access to this client workspace was denied.');
        return;
      }
      setActiveClient(response.data);
      setPortalModule('client-workspace');
      setActiveSection('overview');
    } catch (err: any) { setWorkspaceError(err?.message || 'Unable to open this client workspace.'); }
    finally { setWorkspaceLoading(false); }
  };

  // Command-center metrics are returned by the dedicated endpoint. The basic
  // assigned-clients endpoint does not include those fields, so provide explicit
  // neutral fallbacks until command-center data has loaded.
  const visibleClients: CommandCenterClient[] = commandCenter?.clients ?? clients.filter(client => {
    const term = search.trim().toLowerCase();
    return !term || [client.name,client.code,client.id,client.city,client.state].some(value => String(value || '').toLowerCase().includes(term));
  }).map(client => ({
    ...client,
    student_count: 0,
    staff_count: 0,
    account_count: 0,
    recently_active_accounts: 0,
    active_sessions: 0,
    last_sync_at: null,
    connectivity_status: 'NEVER_SYNCED' as const
  }));
  const directoryTotal = commandCenter?.pagination.total ?? clients.length;
  const directoryPages = commandCenter?.pagination.pages ?? 1;
  const directoryCurrentPage = commandCenter?.pagination.page ?? 1;
  const connectivitySummary = {
    online: visibleClients.filter(client=>client.connectivity_status==='ONLINE').length,
    offline: visibleClients.filter(client=>client.connectivity_status==='OFFLINE').length,
    neverSynced: visibleClients.filter(client=>client.connectivity_status==='NEVER_SYNCED').length
  };
  const topInstitutionCounts = [...visibleClients].sort((a,b)=>b.student_count-a.student_count).slice(0,5);
  const maxInstitutionStudents = Math.max(1,...topInstitutionCounts.map(client=>client.student_count));
  const sortedClients = [...visibleClients].sort((a,b) => {
    if (directorySort === 'STUDENTS') return b.student_count - a.student_count || a.name.localeCompare(b.name);
    if (directorySort === 'STAFF') return b.staff_count - a.staff_count || a.name.localeCompare(b.name);
    if (directorySort === 'LAST_ACTIVITY') return (b.last_sync_at ? new Date(b.last_sync_at).getTime() : 0) - (a.last_sync_at ? new Date(a.last_sync_at).getTime() : 0) || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name);
  });
  const displayDate = (value?:string|null) => value ? new Date(value).toLocaleString([], {dateStyle:'medium',timeStyle:'short'}) : 'Not recorded';


  const permissions = activeClient?.permissions || [];
  const allowedNav = NAV.filter(item => item.id === 'data' ? (permissions.includes('client.students.view') || permissions.includes('client.staff.view')) : item.id === 'roles' ? (permissions.includes('client.roles.view') || permissions.includes('client.roles.manage')) : (!item.permission || permissions.includes(item.permission)));
  const selectedNav = NAV.find(item => item.id === activeSection);
  const mailPermissions = permissions.filter(item => item.startsWith('client.mail.'));
  const sectionRequires = NAV.find(item => item.id === activeSection)?.permission;

  return (
    <main className="tv-workspace min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-400/20 bg-sky-400/10 text-sky-300"><Code2 className="h-5 w-5" /></div>
            <div className="flex flex-col items-start"><TeqverseLogo variant="white" size="md" showTagline={false} /><p className="text-[11px] text-slate-400">Developer Portal</p></div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block"><p className="text-xs font-semibold">{fullName || 'Developer'}</p><p className="text-[10px] text-slate-500">{email || 'Developer account'}</p></div>
            <span className="hidden rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[10px] font-semibold text-emerald-300 md:inline-flex"><ShieldCheck className="mr-1.5 h-3.5 w-3.5" /> Developer access</span>
            <button onClick={onLogout} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800">Sign out</button>
          </div>
        </div>
      </header>
      <div className="w-full max-w-none px-0 py-0">
        <div className="grid min-h-[calc(100vh-65px)] w-full gap-0 lg:grid-cols-[264px_minmax(0,1fr)]">
        <aside className="h-full min-w-0 border-b border-slate-800 bg-slate-900/95 p-4 shadow-xl lg:sticky lg:top-[65px] lg:h-[calc(100vh-65px)] lg:overflow-y-auto lg:border-b-0 lg:border-r lg:px-4 lg:py-6">
          <div className="mb-3 px-3 pt-2"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Developer modules</p><p className="mt-1 text-[10px] leading-4 text-slate-400">Choose a workspace area</p></div>
          <nav aria-label="Developer portal modules" className="grid grid-cols-2 gap-1 lg:grid-cols-1">
            {[{id:'portal-overview',label:'Overview',icon:LayoutDashboard,help:'Platform summary'},{id:'live-presence',label:'Live people',icon:Activity,help:'Online and offline users'},{id:'institutions',label:'Institutions',icon:Building2,help:'Manage client schools'},{id:'registrations',label:'Registrations',icon:FileText,help:'Review new schools'},{id:'expiry-renewals',label:'Expiry & renewals',icon:CalendarClock,help:'Upcoming and expired grants'},{id:'reports',label:'Reports & analytics',icon:FileText,help:'Trends and comparisons'},{id:'system-health',label:'System health',icon:HardDrive,help:'API and database'},{id:'pending-modules',label:'Pending modules',icon:Bell,help:'Integration status'}].map(item=>{const Icon=item.icon;return <button key={item.id} type="button" onClick={()=>setPortalModule(item.id)} aria-current={portalModule===item.id?"page":undefined} className={`flex min-w-0 items-center gap-2 rounded-xl px-3 py-3 text-left transition focus:outline-none focus:ring-2 focus:ring-sky-500 ${portalModule===item.id?"bg-sky-500/15 text-sky-100 ring-1 ring-sky-400/30":"text-slate-300 hover:bg-slate-800"}`}><Icon className="h-4 w-4 shrink-0 text-sky-300"/><span className="min-w-0"><span className="block truncate text-[11px] font-semibold text-slate-200">{item.label}</span><span className="hidden truncate text-[9px] text-slate-500 lg:block">{item.help}</span></span></button>})}
          </nav>
          <div className="mt-4 rounded-xl border border-sky-400/20 bg-sky-500/5 p-3">
            <button type="button" onClick={()=>{setPortalModule('client-workspace');if(!activeClient)setWorkspaceError('');}} className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs font-bold ${portalModule==='client-workspace'||activeClient?'bg-sky-500/15 text-sky-200':'text-slate-300 hover:bg-slate-800'}`}><Building2 className="h-4 w-4"/><span>Client workspace</span></button>
            <label className="mt-3 block text-[9px] font-semibold uppercase tracking-wider text-slate-500">Select institution</label>
            <select aria-label="Select client institution" value={activeClient?.client.id||''} onChange={event=>{const selected=clients.find(client=>client.id===event.target.value);if(selected)void openWorkspace(selected);}} disabled={workspaceLoading||clients.length===0} className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2.5 text-[11px] text-slate-200 outline-none focus:border-sky-400 disabled:opacity-50">
              <option value="">{clients.length?'Choose a school…':'No assigned schools'}</option>
              {clients.map(client=><option key={client.id} value={client.id} disabled={client.is_active===false||!!(client.grant_expires_at&&new Date(client.grant_expires_at).getTime()<=Date.now())}>{client.name} · {client.code}{client.is_active===false?' · INACTIVE':client.grant_expires_at&&new Date(client.grant_expires_at).getTime()<=Date.now()?' · EXPIRED':''}</option>)}
            </select>
            {workspaceLoading&&<p className="mt-2 text-[9px] text-sky-300">Verifying school access…</p>}
            {activeClient&&<p className="mt-2 truncate text-[9px] text-emerald-300">Selected: {activeClient.client.name}</p>}
            {workspaceError&&<p role="alert" className="mt-2 text-[9px] leading-4 text-rose-300">{workspaceError}</p>}
          </div>
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3"><p className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">Live refresh</p><p className="mt-1 text-xs font-bold text-emerald-300">Every 30 seconds</p><p className="mt-1 text-[9px] leading-4 text-slate-500">Heartbeat-based presence, not just signed-in sessions.</p></div>
        </aside>
        <div className="min-w-0 space-y-6 px-4 py-6 sm:px-6 xl:px-8 2xl:px-10">
        {activeClient ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <button onClick={() => { setActiveClient(null); setActiveSection('overview'); setPortalModule('client-workspace'); setWorkspaceError(''); }} className="mb-3 inline-flex items-center gap-2 text-xs font-semibold text-sky-300 hover:text-sky-200"><ArrowLeft className="h-4 w-4" /> All client institutions</button>
                <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300"><Building2 className="h-5 w-5" /></div><div><p className="text-xs text-slate-400">Client workspace · Client code {activeClient.client.code}</p><h1 className="text-xl font-black sm:text-2xl">{activeClient.client.name}</h1><p className="text-xs text-slate-400">{[activeClient.client.city, activeClient.client.state, activeClient.client.country].filter(Boolean).join(', ') || 'Institution workspace'}</p></div></div>
              </div>
              <div className="flex items-center gap-2"><span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[10px] font-semibold text-emerald-300">Grant verified</span><button onClick={() => void openWorkspace({ ...activeClient.client, permissions, grant_expires_at: activeClient.grant_expires_at })} disabled={workspaceLoading} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs hover:bg-slate-800"><RefreshCw className={`h-3.5 w-3.5 ${workspaceLoading ? 'animate-spin' : ''}`} /> Recheck access</button></div>
            </div>
            {workspaceError && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{workspaceError}</div>}
            <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
              <aside className="h-fit rounded-2xl border border-slate-800 bg-slate-900 p-3">
                <p className="px-3 pb-3 pt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Workspace navigation</p>
                <nav className="space-y-1">
                  {allowedNav.map(item => { const Icon = item.icon; return <button key={item.id} onClick={() => setActiveSection(item.id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-semibold transition ${activeSection === item.id ? 'bg-sky-500/15 text-sky-200 ring-1 ring-sky-500/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}><Icon className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1">{item.label}</span>{activeSection === item.id && <ChevronRight className="h-3.5 w-3.5" />}</button>; })}
                </nav>
                <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3"><p className="text-[10px] text-slate-500">Access expires</p><p className="mt-1 text-xs font-semibold text-slate-200">{formatDate(activeClient.grant_expires_at)}</p><p className="mt-2 text-[10px] text-slate-500">{permissions.length} permission(s) granted</p></div>
              </aside>
              <section className="min-w-0 space-y-4">                <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">                  <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-300">Client workspace</p><h2 className="mt-1 text-xl font-bold">{selectedNav?.label || 'Overview'}</h2><p className="mt-1 text-xs text-slate-400">{selectedNav?.description}</p></div><div className="rounded-xl bg-slate-800 p-2.5 text-sky-300">{selectedNav ? React.createElement(selectedNav.icon, { className: 'h-5 w-5' }) : <Building2 className="h-5 w-5" />}</div></div>
                  {activeSection === 'overview' && <div className="mt-6 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><p className="text-[10px] text-slate-500">Institution code</p><p className="mt-1 text-sm font-bold">{activeClient.client.code}</p></div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><p className="text-[10px] text-slate-500">Platform capabilities</p><p className="mt-1 text-sm font-bold">{permissions.length} enabled</p></div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><p className="text-[10px] text-slate-500">Client contact</p><p className="mt-1 text-sm font-semibold">{activeClient.client.email || 'Not provided'}</p><p className="mt-1 text-xs text-slate-400">{activeClient.client.phone || 'No phone number'}</p></div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><p className="text-[10px] text-slate-500">Grant validity</p><p className="mt-1 text-sm font-bold">{formatDate(activeClient.grant_expires_at)}</p></div>
                    <div className="sm:col-span-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4"><div className="flex items-center gap-2 text-emerald-300"><CheckCircle2 className="h-4 w-4" /><p className="text-xs font-bold">Workspace access verified</p></div><p className="mt-1 text-xs leading-5 text-slate-400">This workspace is available under the active school-specific permissions granted to your Developer account. Every permitted action is audited.</p></div>
                  </div>}
                  {activeSection === 'access' && <div className="mt-6 grid gap-2 sm:grid-cols-2">{permissions.map(permission => <div key={permission} className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /><div><p className="text-xs font-semibold">{PERMISSION_LABELS[permission]}</p><p className="mt-0.5 font-mono text-[10px] text-slate-500">{permission}</p></div></div>)}</div>}
                  {activeSection === 'licenses' && <DeveloperLicenseWorkspace institutionId={activeClient.client.id} />}
                  {activeSection === 'support' && <DeveloperSupportWorkspace institutionId={activeClient.client.id} permissions={permissions} />}
                  {activeSection === 'tasks' && <DeveloperTaskWorkspace institutionId={activeClient.client.id} />}
                  {activeSection === 'data' && <DeveloperClientDataWorkspace institutionId={activeClient.client.id} permissions={permissions} />}
                  {activeSection === 'roles' && <DeveloperSchoolRoleWorkspace institutionId={activeClient.client.id} permissions={permissions} />}
                  {activeSection === 'finance' && <DeveloperClientFinanceWorkspace institutionId={activeClient.client.id} />}
                  {activeSection === 'backups' && <DeveloperClientBackupWorkspace institutionId={activeClient.client.id} />}
                  {activeSection === 'administration' && <DeveloperClientAdministrationWorkspace institutionId={activeClient.client.id} initialArea={adminInitialArea} />}
                  {activeSection === 'security' && <DeveloperLoginSecurityWorkspace institutionId={activeClient.client.id} />}
                  {(activeSection === 'health' || activeSection === 'logs') && <DeveloperClientOperationalPanel institutionId={activeClient.client.id} section={activeSection} />}
                  {activeSection === 'monitoring' && <DeveloperClientMonitoringWorkspace institutionId={activeClient.client.id} />}
                  {activeSection === 'diagnostics' && <DeveloperClientDiagnosticsWorkspace institutionId={activeClient.client.id} />}
                  {activeSection !== 'overview' && activeSection !== 'licenses' && activeSection !== 'access' && activeSection !== 'support' && activeSection !== 'tasks' && activeSection !== 'health' && activeSection !== 'monitoring' && activeSection !== 'logs' && activeSection !== 'data' && activeSection !== 'roles' && activeSection !== 'finance' && activeSection !== 'backups' && activeSection !== 'administration' && activeSection !== 'security' && activeSection !== 'diagnostics' && <div className="mt-6 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4"><div className="flex items-center gap-2 text-amber-200"><Clock3 className="h-4 w-4" /><p className="text-xs font-bold">Permission available · workflow integration pending</p></div><p className="mt-2 text-xs leading-5 text-slate-400">Your current grant permits this area. The corresponding client-scoped operational API is not yet exposed in this release, so no school records or actions are loaded here. Access will be revalidated by the server when the workflow is connected.</p>{activeSection === 'mail' && <p className="mt-2 text-[11px] text-slate-500">Mail permissions: {mailPermissions.map(item => PERMISSION_LABELS[item]).join(', ') || 'Read access not granted'}</p>}</div>}
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-500"><span>Client data remains isolated by institution.</span><span>Server-verified grant · No cross-client access</span></div>
              </section>            </div>
          </div>
        ) : portalModule === 'client-workspace' ? (
          <section className="space-y-5">
            <div className="rounded-3xl border border-sky-400/20 bg-[radial-gradient(ellipse_at_top_right,_rgba(14,165,233,0.16),_transparent_45%),linear-gradient(125deg,#0f172a_0%,#111c32_55%,#0b1220_100%)] p-6 sm:p-8">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-sky-300">Developer · Client workspace</p>
              <h1 className="mt-2 text-2xl font-black text-white">Choose an institution</h1>
              <p className="mt-2 max-w-2xl text-xs leading-5 text-slate-400">Select one of your assigned schools. The server verifies your grant and permissions before opening its isolated workspace.</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                <select aria-label="Choose an institution to open" value="" onChange={event=>{const selected=clients.find(client=>client.id===event.target.value);if(selected)void openWorkspace(selected);}} disabled={workspaceLoading||clients.length===0} className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3 text-sm text-slate-100 outline-none focus:border-sky-400 disabled:opacity-50"><option value="">{clients.length?'Select a client institution…':'No assigned institutions available'}</option>{clients.map(client=><option key={client.id} value={client.id}>{client.name} · {client.code}</option>)}</select>
                <div className="flex items-center rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-[10px] text-slate-400"><Building2 className="mr-2 h-4 w-4 text-sky-300"/>{clients.length} assigned institution(s)</div>
              </div>
              {workspaceLoading&&<p className="mt-3 text-xs text-sky-300">Verifying access and loading selected workspace…</p>}
              {workspaceError&&<p role="alert" className="mt-3 rounded-lg border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-200">{workspaceError}</p>}
            </div>
            <div className="flex items-center justify-between"><div><h2 className="text-sm font-bold text-white">Your assigned institutions</h2><p className="mt-1 text-[10px] text-slate-400">Choose a school to enter its client-scoped tools.</p></div><span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-[10px] text-slate-300">{clients.length} assigned</span></div>
            {clients.length===0?<div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/60 p-10 text-center"><Building2 className="mx-auto h-8 w-8 text-slate-500"/><p className="mt-3 text-sm font-semibold text-slate-300">No client institutions assigned</p><p className="mt-1 text-xs text-slate-500">Ask the TEQVERSE Platform Owner to grant a client workspace.</p></div>:<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{clients.map(client=><article key={client.id} className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4"><div className="flex items-start gap-3"><div className="rounded-xl border border-sky-400/20 bg-sky-400/10 p-3 text-sky-200"><Building2 className="h-5 w-5"/></div><div className="min-w-0"><h3 className="truncate text-sm font-bold text-white">{client.name}</h3><p className="mt-1 font-mono text-[9px] text-slate-500">{client.code}</p></div></div><p className="mt-3 text-[10px] text-slate-400">{[client.city,client.state,client.country].filter(Boolean).join(', ')||'Location not provided'}</p><p className="mt-2 text-[10px] text-slate-500">Developer access · {formatDate(client.grant_expires_at)}</p><p className="mt-1 text-[10px] text-slate-500">School subscription · {formatDate(client.subscription_expires_at)}</p><span className={`mt-2 inline-flex rounded-full px-2 py-1 text-[9px] font-bold ${client.is_active===false?'bg-rose-500/10 text-rose-300':'bg-emerald-500/10 text-emerald-300'}`}>{client.is_active===false?'Grant inactive':client.grant_expires_at&&new Date(client.grant_expires_at).getTime()<=Date.now()?'Grant expired':'Grant active'}</span><button type="button" onClick={()=>void openWorkspace(client)} disabled={workspaceLoading||client.is_active===false||!!(client.grant_expires_at&&new Date(client.grant_expires_at).getTime()<=Date.now())} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-3 py-2.5 text-[11px] font-bold text-white hover:bg-sky-500 disabled:opacity-40">{workspaceLoading?'Verifying…':client.is_active===false?'Grant inactive':client.grant_expires_at&&new Date(client.grant_expires_at).getTime()<=Date.now()?'Grant expired':'Select this institution'}<ArrowRight className="h-3.5 w-3.5"/></button></article>)}</div>}
          </section>
        ) : (
          <div className="space-y-6">
            {portalModule === 'system-health' && <DeveloperSystemHealthWorkspace clients={clients} apiHealth={apiHealth} healthLoading={healthLoading} onRefresh={()=>void loadClients(true)} />}
{portalModule === 'portal-overview' && <>
<section id="portal-overview" className="scroll-mt-28 relative overflow-hidden rounded-3xl border border-sky-400/20 bg-[radial-gradient(ellipse_at_top_right,_rgba(14,165,233,0.18),_transparent_45%),linear-gradient(125deg,#0f172a_0%,#111c32_55%,#0b1220_100%)] p-6 shadow-2xl shadow-slate-950/40 sm:p-8">
              <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full border border-sky-300/10" />
              <div className="pointer-events-none absolute -right-4 -top-8 h-40 w-40 rounded-full border border-sky-300/10" />
              <div className="relative flex flex-wrap items-start justify-between gap-6">
                <div className="max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2"><span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300/20 bg-sky-300/10 px-3 py-1 text-[9px] font-bold uppercase tracking-[0.18em] text-sky-200"><Code2 className="h-3 w-3"/> Platform operations</span><span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[9px] font-semibold text-emerald-200"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400"/> Authenticated session</span></div>
                  <h1 className="mt-4 text-2xl font-black tracking-tight text-white sm:text-3xl">Good to see you, {fullName || 'Developer'}</h1>
                  <p className="mt-2 text-xs text-slate-300">{email || 'Authenticated Developer account'}</p>
                  <p className="mt-4 max-w-2xl text-xs leading-6 text-slate-400">Your operations workspace for the client institutions assigned by the TEQVERSE Platform Owner. Open a school to review its authorized data, support activity, application health and operational tools.</p>
                  <div className="mt-5 flex flex-wrap gap-2"><span className="rounded-lg border border-white/10 bg-slate-950/40 px-3 py-2 text-[10px] text-slate-300">Tenant-isolated access</span><span className="rounded-lg border border-white/10 bg-slate-950/40 px-3 py-2 text-[10px] text-slate-300">Server-verified permissions</span><span className="rounded-lg border border-white/10 bg-slate-950/40 px-3 py-2 text-[10px] text-slate-300">Audited operations</span></div>
                </div>
                <div id="system-health" className="scroll-mt-28 min-w-[210px] rounded-2xl border border-emerald-300/20 bg-slate-950/50 p-4 backdrop-blur">
                  <div className="flex items-center justify-between gap-3"><div className="rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-2.5 text-emerald-200"><ShieldCheck className="h-5 w-5"/></div><span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]"/></div>
                  <p className="mt-3 text-xs font-bold text-white">Verified Developer</p><p className="mt-1 text-[10px] leading-5 text-slate-400">Access is limited to owner-approved client grants.</p>
                  <div className="mt-3 border-t border-white/10 pt-3"><p className="text-[9px] uppercase tracking-wider text-slate-500">Database connectivity</p><p className={`mt-1 text-xs font-semibold ${healthLoading ? 'text-amber-200' : apiHealth?.database?.status === 'healthy' ? 'text-emerald-200' : 'text-rose-200'}`}>{healthLoading ? 'Checking connection' : apiHealth?.database?.status === 'healthy' ? 'Connected' : 'Needs attention'}</p></div>
                </div>
              </div>
            </section>
            
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                {label:'Total students',value:commandCenter?.summary.totalStudents??'—'},
                {label:'Total staff',value:commandCenter?.summary.totalStaff??'—'},
                {label:'Recently active accounts',value:commandCenter?.summary.recentlyActiveAccounts??'—'},
                {label:'Active sessions',value:commandCenter?.summary.activeSessions??'—'}
              ].map(item=><article key={item.label} className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{item.label}</p><p className="mt-3 text-2xl font-black tabular-nums text-white">{item.value}</p></article>)}
            </div>
            {commandCenterError&&<p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{commandCenterError}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3">
              <p className="text-[11px] leading-5 text-slate-400">{commandCenter?.presenceDefinition||'Online status is based on authenticated device heartbeats. A device is marked offline when its heartbeat expires.'}</p>
              <span className="shrink-0 text-[10px] font-semibold text-slate-500">{commandCenterLoading?'Updating metrics…':'Platform overview'}</span>
            </div>
<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <article className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg shadow-black/10"><div className="flex items-center justify-between"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Assigned schools</p><Building2 className="h-4 w-4 text-sky-300"/></div><p className="mt-3 text-3xl font-black tabular-nums text-white">{clients.length}</p><p className="mt-1 text-[10px] text-slate-500">Owner-granted client workspaces</p></article>
              <article className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg shadow-black/10"><div className="flex items-center justify-between"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Granted capabilities</p><ShieldCheck className="h-4 w-4 text-violet-300"/></div><p className="mt-3 text-3xl font-black tabular-nums text-white">{clients.reduce((sum, client) => sum + normalizePermissions(client.permissions).length, 0)}</p><p className="mt-1 text-[10px] text-slate-500">Across assigned institutions</p></article>
              <article className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg shadow-black/10"><div className="flex items-center justify-between"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Access model</p><ShieldCheck className="h-4 w-4 text-emerald-300"/></div><p className="mt-3 text-xl font-black text-white">Least privilege</p><p className="mt-1 text-[10px] text-slate-500">Permission checked per client</p></article>
              <article className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-lg shadow-black/10"><div className="flex items-center justify-between gap-2"><p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Backend database</p><span className={`h-2 w-2 rounded-full ${apiHealth?.database?.status === 'healthy' && apiHealth.database.engine === 'PostgreSQL' ? 'bg-emerald-400' : healthLoading ? 'bg-amber-400' : 'bg-rose-400'}`} /></div><p className="mt-3 text-xl font-black text-white">{healthLoading ? 'Checking…' : apiHealth?.database?.status === 'healthy' && apiHealth.database.engine === 'PostgreSQL' ? 'PostgreSQL' : apiHealth?.database?.engine || 'Unavailable'}</p><p className="mt-1 text-[10px] text-slate-500">{healthLoading ? 'Checking API connection' : apiHealth?.database?.status === 'healthy' ? `Connected · ${apiHealth.database.latencyMs ?? 0} ms` : apiHealth?.database?.error || 'Database connection not verified'}</p></article>
            </div>
            
</>}
{portalModule === 'registrations' && <>
<section id="registrations" className="scroll-mt-28 overflow-hidden rounded-2xl border border-violet-400/20 bg-gradient-to-br from-slate-900 via-slate-900 to-violet-950/20 shadow-xl shadow-black/10">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-5 py-4">
                <div className="flex items-center gap-3"><div className="rounded-xl border border-violet-300/20 bg-violet-300/10 p-2.5 text-violet-200"><Users className="h-5 w-5"/></div><div><h2 className="text-sm font-bold text-white">Global client registrations</h2><p className="mt-1 text-[10px] text-slate-400">All school self-registrations, including pending, approved and rejected accounts.</p></div></div>
                <button type="button" onClick={()=>void loadRegistrations()} disabled={registrationLoading} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-[10px] font-semibold text-slate-200 hover:border-violet-400/40 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${registrationLoading?'animate-spin':''}`}/>Refresh registrations</button>
              </div>
              <div className="grid gap-2 border-b border-slate-800/80 p-4 sm:grid-cols-4">
                {[{label:'All schools',value:registrations.length,style:'text-white'},{label:'Pending review',value:registrations.filter(x=>String(x.approval_status||'').toLowerCase()==='pending developer approval').length,style:'text-amber-200'},{label:'Approved',value:registrations.filter(x=>String(x.approval_status||'').toLowerCase()==='active'&&x.is_active===true).length,style:'text-emerald-200'},{label:'Rejected',value:registrations.filter(x=>String(x.approval_status||'').toLowerCase()==='rejected').length,style:'text-rose-200'}].map(item=><div key={item.label} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"><p className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">{item.label}</p><p className={`mt-1 text-xl font-black tabular-nums ${item.style}`}>{item.value}</p></div>)}
              </div>
              <div className="grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_180px]">
                <label className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500"/><input aria-label="Search all school registrations" value={registrationSearch} onChange={event=>setRegistrationSearch(event.target.value)} placeholder="Search school, client code, contact, email or phone…" className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pl-9 pr-3 text-xs text-white outline-none focus:border-violet-400"/></label>
                <select aria-label="Filter school registration status" value={registrationFilter} onChange={event=>setRegistrationFilter(event.target.value as typeof registrationFilter)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"><option value="PENDING">Pending review</option><option value="APPROVED">Approved schools</option><option value="REJECTED">Rejected schools</option><option value="ALL">All registrations</option></select>
              </div>
              {registrationError&&<p role="alert" className="mx-4 mb-3 rounded-lg border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-200">{registrationError}</p>}
              {registrationMessage&&<p role="status" className="mx-4 mb-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-3 text-xs text-emerald-200">{registrationMessage}</p>}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-xs">
                  <thead className="bg-slate-950/70 text-[9px] uppercase tracking-wider text-slate-500"><tr><th className="px-4 py-3">School / location</th><th className="px-4 py-3">Applicant</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">Joined</th><th className="px-4 py-3">Registration</th><th className="px-4 py-3 text-right">Developer access</th></tr></thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {visibleRegistrations.map(item=>{const status=String(item.approval_status||'').toLowerCase();const pending=status==='pending developer approval';const approved=status==='active'&&item.is_active===true;const rejected=status==='rejected';return <tr key={item.institution_id} className="text-slate-300 hover:bg-slate-800/30">
                      <td className="px-4 py-3"><p className="font-semibold text-white">{item.school_name}</p><p className="mt-1 font-mono text-[10px] text-sky-300">{item.school_code||item.institution_id}</p><p className="mt-1 text-[10px] text-slate-500">{[item.city,item.state,item.country].filter(Boolean).join(', ')||item.address||'Location not provided'}</p></td>
                      <td className="px-4 py-3"><p className="font-medium text-white">{item.contact_name||'Name not supplied'}</p><p className="mt-1 text-[10px] text-slate-500">{item.username||'No username'}</p></td>
                      <td className="px-4 py-3"><p>{item.admin_email||item.school_email||'No email'}</p><p className="mt-1 text-[10px] text-slate-500">{item.phone||'No phone'}</p></td>
                      <td className="px-4 py-3">{item.registered_at?new Date(item.registered_at).toLocaleString():'—'}</td>
                      <td className="px-4 py-3"><span className={`rounded-full border px-2 py-1 text-[9px] font-bold ${pending?'border-amber-400/20 bg-amber-400/10 text-amber-200':approved?'border-emerald-400/20 bg-emerald-400/10 text-emerald-200':rejected?'border-rose-400/20 bg-rose-400/10 text-rose-200':'border-slate-700 bg-slate-800 text-slate-300'}`}>{item.approval_status||'Unknown'}</span></td>
                      <td className="px-4 py-3 text-right">{pending?<div className="inline-flex gap-2"><button type="button" disabled={registrationBusy===item.institution_id} onClick={()=>void reviewSchoolRegistration(item,'approve')} className="rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-bold text-white hover:bg-emerald-500 disabled:opacity-50">{registrationBusy===item.institution_id?'Saving…':'Approve & grant'}</button><button type="button" disabled={registrationBusy===item.institution_id} onClick={()=>void reviewSchoolRegistration(item,'reject')} className="rounded-lg border border-rose-500/30 px-3 py-2 text-[10px] font-bold text-rose-200 disabled:opacity-50">Reject</button></div>:approved?item.developer_grant_active?<span className="text-[10px] font-semibold text-emerald-300">Full access active · {item.granted_capabilities||0} capabilities</span>:<button type="button" disabled={registrationBusy===item.institution_id} onClick={()=>void grantExistingSchoolAccess(item)} className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-[10px] font-bold text-sky-100 disabled:opacity-50">{registrationBusy===item.institution_id?'Granting…':'Grant full access'}</button>:<span className="text-[10px] text-slate-500">{rejected?'Rejected':'Not eligible for review'}</span>}</td>
                    </tr>})}
                    {!registrationLoading&&!visibleRegistrations.length&&<tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{registrations.length?'No registrations match this filter.':'No school registrations found.'}</td></tr>}
                    {registrationLoading&&!registrations.length&&<tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Loading global school directory…</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-slate-800/80 px-5 py-3 text-[10px] leading-5 text-slate-500">Only email-verified schools can be approved. Approval activates the school administrator and grants this active Developer account full client operations permissions. Every decision and access grant is audit logged.</p>
            </section>
            
</>}
<section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div><div className="flex items-center gap-2"><div className="rounded-lg border border-sky-400/20 bg-sky-400/10 p-2 text-sky-300"><Building2 className="h-4 w-4"/></div><div><h2 className="text-lg font-bold text-white">Client directory</h2><p className="mt-1 text-[11px] text-slate-400">Find an assigned institution and open its dedicated operations workspace.</p></div></div></div>
                <button onClick={() => void loadClients(true)} disabled={loading || refreshing} className="inline-flex items-center gap-2 rounded-xl border border-sky-400/20 bg-sky-500/10 px-4 py-2.5 text-xs font-bold text-sky-100 transition hover:bg-sky-500/20 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh access</button>
              </div>
              {error && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">{error}</div>}
              {workspaceError && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">{workspaceError}</div>}
              {portalModule === 'live-presence' && <>
<section id="live-presence" className="scroll-mt-28 overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/80">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
                  <div><div className="flex items-center gap-2"><span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60"/><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400"/></span><h3 className="text-sm font-bold text-white">Live people & device presence</h3></div><p className="mt-1 text-[10px] text-slate-500">Authenticated users with a valid session and a heartbeat in the last 2 minutes. Refreshes every 30 seconds.</p></div>
                  <div className="flex items-center gap-2"><span className="text-[10px] text-slate-500">Updated {commandCenter?.generatedAt?new Date(commandCenter.generatedAt).toLocaleTimeString(): '—'}</span><button type="button" onClick={()=>void loadCommandCenter(directoryPage,search,connectivityFilter)} disabled={commandCenterLoading} className="rounded-lg border border-slate-700 px-3 py-2 text-[10px] font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50"><RefreshCw className={`mr-1 inline h-3 w-3 ${commandCenterLoading?'animate-spin':''}`}/>Refresh now</button></div>
                </div>
                <div className="grid grid-cols-2 gap-px bg-slate-800 lg:grid-cols-4">
                  {[{label:'People online now',value:commandCenter?.summary.onlinePeople??0,color:'text-emerald-300',dot:'bg-emerald-400'},{label:'Not currently online',value:commandCenter?.summary.notCurrentlyOnlinePeople??0,color:'text-slate-200',dot:'bg-slate-500'},{label:'Active sessions',value:commandCenter?.summary.activeSessions??0,color:'text-sky-300',dot:'bg-sky-400'},{label:'Sync events · 5 min',value:commandCenter?.summary.syncEvents5m??0,color:'text-violet-300',dot:'bg-violet-400'}].map(item=><div key={item.label} className="bg-slate-900/80 p-4"><div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${item.dot}`}/><span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{item.label}</span></div><p className={`mt-2 text-2xl font-bold tabular-nums ${item.color}`}>{Number(item.value).toLocaleString()}</p></div>)}
                </div>
                <div className="grid gap-3 p-3 xl:grid-cols-[1.15fr_1fr]">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                    <div className="mb-3 flex items-center justify-between"><h4 className="text-xs font-bold text-white">People online</h4><span className="rounded-full bg-emerald-400/10 px-2 py-1 text-[9px] font-bold text-emerald-200">{commandCenter?.summary.onlinePeople??0} online</span></div>
                    <div className="max-h-64 space-y-1 overflow-y-auto">
                      {(commandCenter?.onlinePeople||[]).map(person=><div key={person.user_id+person.institution_id} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-slate-800/70"><div className="flex min-w-0 items-center gap-2"><span className="relative h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400"/><div className="min-w-0"><p className="truncate text-[11px] font-semibold text-slate-100">{person.full_name||person.username||'Unnamed account'}</p><p className="truncate text-[9px] text-slate-500">{person.institution_name} · {person.role||'User'} · {person.client_type||'device'}</p></div></div><span className="shrink-0 text-[9px] text-emerald-300">Online</span></div>)}
                      {!commandCenterLoading&&!(commandCenter?.onlinePeople||[]).length&&<p className="p-6 text-center text-[10px] text-slate-500">No authenticated users have sent a recent heartbeat.</p>}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                    <div className="mb-3 flex items-center justify-between"><h4 className="text-xs font-bold text-white">Not currently online</h4><span className="text-[9px] text-slate-500">Most recent known activity</span></div>
                    <div className="max-h-64 space-y-1 overflow-y-auto">
                      {(commandCenter?.offlinePeople||[]).map(person=><div key={person.user_id+person.institution_id} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-slate-800/70"><div className="flex min-w-0 items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-500"/><div className="min-w-0"><p className="truncate text-[11px] font-semibold text-slate-100">{person.full_name||person.username||'Unnamed account'}</p><p className="truncate text-[9px] text-slate-500">{person.institution_name} · {person.role||'User'}</p></div></div><span className="shrink-0 text-[9px] text-slate-500">{person.last_seen_at?new Date(person.last_seen_at).toLocaleString(): 'Never seen'}</span></div>)}
                      {!commandCenterLoading&&!(commandCenter?.offlinePeople||[]).length&&<p className="p-6 text-center text-[10px] text-slate-500">No other active accounts to display.</p>}
                    </div>
                  </div>
                </div>
              </section>
              
</>}
{portalModule === 'reports' && <>
<div id="reports" className="scroll-mt-28 grid gap-3 xl:grid-cols-2">
                <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-bold text-white">24-hour sync activity</h3><span className="text-[10px] text-slate-500">Successful/failed outcome not inferred · event volume only</span></div>
                  <div className="mt-4 flex h-36 items-end gap-1 border-b border-slate-700 pb-1">{(commandCenter?.syncTrend||[]).map(point=><div key={point.hour} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"><div title={`${point.operations} sync operations`} className="w-full rounded-t bg-sky-400/80 transition hover:bg-sky-300" style={{height:`${Math.max(3,point.operations/(Math.max(1,...(commandCenter?.syncTrend||[]).map(item=>item.operations)))*100)}%`}}/><span className="mt-1 text-center text-[8px] text-slate-600">{new Date(point.hour).getHours()%3===0?new Date(point.hour).getHours().toString().padStart(2,'0'):''}</span></div>)}</div>
                  <p className="mt-2 text-[9px] text-slate-500">Hourly sync operation volume across assigned institutions · last 24 hours</p>
                </section>
                <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                  <h3 className="text-xs font-bold text-white">People presence distribution</h3>
                  <div className="mt-4 flex h-5 overflow-hidden rounded-full bg-slate-800"><div className="bg-emerald-400" style={{width:`${commandCenter?.summary.totalAccounts?commandCenter.summary.onlinePeople/commandCenter.summary.totalAccounts*100:0}%`}}/><div className="bg-slate-600" style={{width:`${commandCenter?.summary.totalAccounts?commandCenter.summary.notCurrentlyOnlinePeople/commandCenter.summary.totalAccounts*100:0}%`}}/></div>
                  <div className="mt-4 grid grid-cols-2 gap-3"><div><p className="text-[9px] text-slate-500">Online</p><p className="mt-1 text-xl font-bold text-emerald-300">{(commandCenter?.summary.onlinePeople||0).toLocaleString()}</p></div><div><p className="text-[9px] text-slate-500">Not online now</p><p className="mt-1 text-xl font-bold text-slate-200">{(commandCenter?.summary.notCurrentlyOnlinePeople||0).toLocaleString()}</p></div></div>
                  <p className="mt-3 text-[9px] leading-4 text-slate-500">Presence is based on the last authenticated heartbeat. A user is not shown online merely because a login session exists.</p>
                </section>
              </div>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {[
                  {label:'Assigned schools',value:commandCenter?.summary.totalSchools??directoryTotal,icon:Building2},
                  {label:'Total students',value:commandCenter?.summary.totalStudents??null,icon:Users},
                  {label:'Total staff',value:commandCenter?.summary.totalStaff??null,icon:UserRound},
                  {label:'Recently active',value:commandCenter?.summary.recentlyActiveAccounts??null,icon:Activity}
                ].map(metric=>{const MetricIcon=metric.icon;return <div key={metric.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3"><div className="flex items-center justify-between gap-2"><span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{metric.label}</span><MetricIcon className="h-4 w-4 text-sky-300"/></div><p className="mt-2 text-xl font-bold tabular-nums text-white">{metric.value===null?'—':Number(metric.value).toLocaleString()}</p></div>;})}
              </div>
              <div className="grid gap-3 xl:grid-cols-2">
                <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="flex items-center justify-between"><h3 className="text-xs font-bold text-white">Institution connectivity</h3><span className="text-[10px] text-slate-500">Current result page</span></div>
                  <div className="mt-4 space-y-3">
                    {[{label:'Online',value:connectivitySummary.online,color:'bg-emerald-400'},{label:'Offline',value:connectivitySummary.offline,color:'bg-rose-400'},{label:'Never synced',value:connectivitySummary.neverSynced,color:'bg-slate-500'}].map(item=><div key={item.label}><div className="mb-1 flex justify-between text-[10px]"><span className="text-slate-400">{item.label}</span><span className="font-semibold tabular-nums text-slate-200">{item.value}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className={`h-full rounded-full ${item.color}`} style={{width:`${visibleClients.length?item.value/visibleClients.length*100:0}%`}}/></div></div>)}
                  </div>
                </section>
                <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                  <div className="flex items-center justify-between"><h3 className="text-xs font-bold text-white">Institution-wise student comparison</h3><span className="text-[10px] text-slate-500">Top 5 · current page</span></div>
                  <div className="mt-4 space-y-3">
                    {topInstitutionCounts.length?topInstitutionCounts.map(client=><div key={client.id}><div className="mb-1 flex justify-between gap-3 text-[10px]"><span className="truncate text-slate-400">{client.name}</span><span className="font-semibold tabular-nums text-slate-200">{client.student_count.toLocaleString()}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-sky-400" style={{width:`${client.student_count/maxInstitutionStudents*100}%`}}/></div></div>):<p className="text-[10px] text-slate-500">No institution data available for this page.</p>}
                  </div>
                </section>
              </div>
              
</>}
{portalModule === 'expiry-renewals' && <>
<section id="expiry-renewals" className="space-y-5">
<div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300">License lifecycle</p><h1 className="mt-1 text-xl font-black text-white sm:text-2xl">Expiry & renewals</h1><p className="mt-1 text-xs text-slate-400">Monitor Developer access grants, upcoming expiries and institution renewals.</p></div><button type="button" onClick={()=>{void loadClients(true);void loadCommandCenter(directoryPage,search,connectivityFilter);}} className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-[10px] font-semibold text-slate-200"><RefreshCw className="h-3.5 w-3.5"/>Refresh data</button></div>
<div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
<article className="rounded-2xl border border-slate-800 bg-slate-900 p-3"><p className="text-[9px] uppercase tracking-wider text-slate-500">Total clients</p><p className="mt-2 text-2xl font-black text-white">{clients.length}</p></article>
<article className="rounded-2xl border border-rose-400/20 bg-rose-500/5 p-3"><p className="text-[9px] uppercase tracking-wider text-rose-300">Expired</p><p className="mt-2 text-2xl font-black text-rose-200">{clients.filter(c=>c.grant_expires_at&&new Date(c.grant_expires_at).getTime()<=Date.now()).length}</p></article>
<article className="rounded-2xl border border-amber-400/20 bg-amber-500/5 p-3"><p className="text-[9px] uppercase tracking-wider text-amber-200">Due in 7 days</p><p className="mt-2 text-2xl font-black text-amber-100">{clients.filter(c=>c.grant_expires_at&&new Date(c.grant_expires_at).getTime()>Date.now()&&new Date(c.grant_expires_at).getTime()-Date.now()<=7*86400000).length}</p></article>
<article className="rounded-2xl border border-yellow-400/20 bg-yellow-500/5 p-3"><p className="text-[9px] uppercase tracking-wider text-yellow-200">Due in 30 days</p><p className="mt-2 text-2xl font-black text-yellow-100">{clients.filter(c=>c.grant_expires_at&&new Date(c.grant_expires_at).getTime()>Date.now()&&new Date(c.grant_expires_at).getTime()-Date.now()<=30*86400000).length}</p></article>
<article className="rounded-2xl border border-slate-700 bg-slate-900 p-3"><p className="text-[9px] uppercase tracking-wider text-slate-500">No expiry set</p><p className="mt-2 text-2xl font-black text-slate-200">{clients.filter(c=>!c.grant_expires_at).length}</p></article>
</div>
<div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4"><div className="flex items-center justify-between"><div><h2 className="text-xs font-bold text-white">Expiry distribution</h2><p className="mt-1 text-[10px] text-slate-500">All assigned grants grouped by remaining validity</p></div><CalendarClock className="h-4 w-4 text-sky-300"/></div>
{[{label:"Expired",count:clients.filter(c=>c.grant_expires_at&&new Date(c.grant_expires_at).getTime()<=Date.now()).length,color:"bg-rose-400"},{label:"0–7 days",count:clients.filter(c=>c.grant_expires_at&&new Date(c.grant_expires_at).getTime()>Date.now()&&new Date(c.grant_expires_at).getTime()-Date.now()<=7*86400000).length,color:"bg-orange-400"},{label:"8–30 days",count:clients.filter(c=>c.grant_expires_at&&new Date(c.grant_expires_at).getTime()-Date.now()>7*86400000&&new Date(c.grant_expires_at).getTime()-Date.now()<=30*86400000).length,color:"bg-amber-300"},{label:"31–90 days",count:clients.filter(c=>c.grant_expires_at&&new Date(c.grant_expires_at).getTime()-Date.now()>30*86400000&&new Date(c.grant_expires_at).getTime()-Date.now()<=90*86400000).length,color:"bg-sky-400"},{label:"90+ days",count:clients.filter(c=>c.grant_expires_at&&new Date(c.grant_expires_at).getTime()-Date.now()>90*86400000).length,color:"bg-emerald-400"},{label:"No expiry",count:clients.filter(c=>!c.grant_expires_at).length,color:"bg-slate-500"}].map(bucket=><div key={bucket.label} className="mt-3 grid grid-cols-[76px_minmax(0,1fr)_28px] items-center gap-2"><span className="text-[9px] text-slate-400">{bucket.label}</span><div className="h-2.5 overflow-hidden rounded-full bg-slate-800"><div className={bucket.color+" h-full rounded-full"} style={{width:(clients.length?bucket.count/clients.length*100:0)+"%"}}/></div><span className="text-right text-[10px] font-bold text-slate-200">{bucket.count}</span></div>)}
</div>
<section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80">
<div className="border-b border-slate-800 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-sm font-bold text-white">Institution expiry register</h2><p className="mt-1 text-[10px] text-slate-500">Complete table · sorted by expiry date</p></div><button type="button" onClick={()=>{const data=[["Institution","Code","Joined","Developer access expiry","Status"],...expiryRows.map(c=>[c.name,c.code,c.created_at||"",c.grant_expires_at||"",c.grant_expires_at?(new Date(c.grant_expires_at).getTime()<=Date.now()?"Expired":"Active"):"No expiry"])];const csv=data.map(row=>row.map(v=>"\""+String(v).replace(/"/g,"\"\"")+"\"").join(",")).join("\n");const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="teqverse-expiry-register.csv";a.click();URL.revokeObjectURL(url);}} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-[10px] font-semibold text-slate-200"><Download className="h-3.5 w-3.5"/>Export CSV</button></div>
<div className="mt-3 grid gap-2 sm:grid-cols-[minmax(180px,1fr)_180px_170px]"><input value={expirySearch} onChange={e=>setExpirySearch(e.target.value)} placeholder="Search institution or code…" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-[10px] text-white"/><select value={expiryFilter} onChange={e=>setExpiryFilter(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-[10px] text-slate-200"><option value="ALL">All expiry states</option><option value="EXPIRED">Expired</option><option value="7">Due in 7 days</option><option value="30">Due in 30 days</option><option value="90">Due in 90 days</option><option value="NO_EXPIRY">No expiry</option></select><select value={expirySort} onChange={e=>setExpirySort(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-[10px] text-slate-200"><option value="SOONEST">Expiry soonest</option><option value="NAME">School name</option><option value="JOINED">Recently joined</option></select></div></div>
<div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-left"><thead className="bg-slate-950/80 text-[9px] uppercase tracking-wider text-slate-500"><tr><th className="px-4 py-3">Institution</th><th className="px-4 py-3">Joined</th><th className="px-4 py-3">Developer access expiry</th><th className="px-4 py-3">School subscription expiry</th><th className="px-4 py-3">Remaining</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr></thead><tbody className="divide-y divide-slate-800">{expiryRows.map(c=>{const days=c.grant_expires_at?Math.ceil((new Date(c.grant_expires_at).getTime()-Date.now())/86400000):null;const status=days===null?"NO_EXPIRY":days<0?"EXPIRED":days<=30?"DUE_SOON":"ACTIVE";const canManage=normalizePermissions(c.permissions).includes("client.licenses.manage");return <tr key={c.id} className="hover:bg-slate-800/40"><td className="px-4 py-3"><p className="text-[11px] font-semibold text-white">{c.name}</p><p className="mt-1 font-mono text-[9px] text-sky-300">{c.code}</p></td><td className="px-4 py-3 text-[10px] text-slate-300">{displayDate(c.created_at)}</td><td className="px-4 py-3 text-[10px] text-slate-300">{c.grant_expires_at?displayDate(c.grant_expires_at):"No expiry set"}</td><td className="px-4 py-3 text-[10px] text-slate-300">{c.subscription_expires_at?displayDate(c.subscription_expires_at):"Not configured"}<span className="mt-1 block text-[9px] text-slate-500">{c.subscription_plan||'No plan'} · {c.subscription_status||'No license'}</span></td><td className="px-4 py-3 text-[10px] font-semibold text-slate-300">{days===null?"Unlimited":days<0?"Expired "+Math.abs(days)+"d ago":days===0?"Today":days+" days"}</td><td className="px-4 py-3"><span className={"rounded-full px-2 py-1 text-[9px] font-bold "+(status==="EXPIRED"?"bg-rose-500/10 text-rose-300":status==="DUE_SOON"?"bg-amber-400/10 text-amber-200":status==="NO_EXPIRY"?"bg-slate-700 text-slate-300":"bg-emerald-400/10 text-emerald-200")}>{status.replace("_"," ")}</span></td><td className="px-4 py-3 text-right"><button type="button" onClick={()=>{if(canManage)void openWorkspace(c).then(()=>{setAdminInitialArea('subscription');setActiveSection('administration');});}} disabled={workspaceLoading||!canManage||c.is_active===false||!!(c.grant_expires_at&&new Date(c.grant_expires_at).getTime()<=Date.now())} title={!canManage?"Your grant does not include license management":c.is_active===false?"Developer client grant is inactive":c.grant_expires_at&&new Date(c.grant_expires_at).getTime()<=Date.now()?"Developer client grant has expired":"Open school license management"} className="rounded-lg border border-sky-400/20 px-2.5 py-1.5 text-[9px] font-semibold text-sky-200 disabled:opacity-40">Edit subscription expiry</button></td></tr>})}</tbody></table>{expiryRows.length===0&&<p className="p-8 text-center text-xs text-slate-500">No institutions match these filters.</p>}</div>
<p className="border-t border-slate-800 px-4 py-3 text-[9px] leading-4 text-slate-500">Joined date is the institution registration timestamp. Developer grant expiry is controlled by the Platform Owner; Developers cannot extend their own access. School subscription expiry is editable in the school license workspace when your grant includes license-management permission.</p>
</section></section></>}{portalModule === 'institutions' && <>
<section className="space-y-4">
<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
<article className="rounded-2xl border border-slate-800 bg-gradient-to-br from-sky-500/15 to-slate-900 p-4"><div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Assigned institutions</span><Building2 className="h-4 w-4 text-sky-300"/></div><p className="mt-3 text-3xl font-black text-white tabular-nums">{directoryTotal.toLocaleString()}</p><p className="mt-1 text-[10px] text-slate-500">Schools in your approved workspace</p></article>
<article className="rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/10 to-slate-900 p-4"><div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Online now</span><Activity className="h-4 w-4 text-emerald-300"/></div><p className="mt-3 text-3xl font-black text-emerald-200 tabular-nums">{visibleClients.filter(c=>c.connectivity_status==='ONLINE').length.toLocaleString()}</p><p className="mt-1 text-[10px] text-slate-500">Authenticated recent heartbeats</p></article>
<article className="rounded-2xl border border-rose-400/20 bg-gradient-to-br from-rose-500/10 to-slate-900 p-4"><div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Offline</span><WifiOff className="h-4 w-4 text-rose-300"/></div><p className="mt-3 text-3xl font-black text-rose-200 tabular-nums">{visibleClients.filter(c=>c.connectivity_status==='OFFLINE').length.toLocaleString()}</p><p className="mt-1 text-[10px] text-slate-500">No recent device heartbeat</p></article>
<article className="rounded-2xl border border-amber-400/20 bg-gradient-to-br from-amber-500/10 to-slate-900 p-4"><div className="flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Never synced</span><Clock3 className="h-4 w-4 text-amber-300"/></div><p className="mt-3 text-3xl font-black text-amber-200 tabular-nums">{visibleClients.filter(c=>c.connectivity_status==='NEVER_SYNCED').length.toLocaleString()}</p><p className="mt-1 text-[10px] text-slate-500">Awaiting first device heartbeat</p></article>
</div>
<div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-sm font-bold text-white">Institution portfolio</h2><p className="mt-1 text-[10px] text-slate-400">Operational snapshot of schools assigned to your developer account.</p></div><div className="flex items-center gap-2"><button type="button" onClick={()=>setInstitutionView('CARDS')} aria-pressed={institutionView==='CARDS'} className={`rounded-lg px-3 py-2 text-[10px] font-semibold ${institutionView==='CARDS'?'bg-sky-500/20 text-sky-200':'border border-slate-700 text-slate-400'}`}>Card view</button><button type="button" onClick={()=>setInstitutionView('TABLE')} aria-pressed={institutionView==='TABLE'} className={`rounded-lg px-3 py-2 text-[10px] font-semibold ${institutionView==='TABLE'?'bg-sky-500/20 text-sky-200':'border border-slate-700 text-slate-400'}`}>Table view</button></div></div><div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-slate-800"><span className="bg-emerald-400 transition-all" style={{width:`${visibleClients.length?visibleClients.filter(c=>c.connectivity_status==='ONLINE').length/visibleClients.length*100:0}%`}}/><span className="bg-rose-400 transition-all" style={{width:`${visibleClients.length?visibleClients.filter(c=>c.connectivity_status==='OFFLINE').length/visibleClients.length*100:0}%`}}/><span className="bg-slate-500 transition-all" style={{width:`${visibleClients.length?visibleClients.filter(c=>c.connectivity_status==='NEVER_SYNCED').length/visibleClients.length*100:0}%`}}/></div><div className="mt-2 flex flex-wrap gap-4 text-[9px] text-slate-400"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-400"/>Online</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-rose-400"/>Offline</span><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-slate-500"/>Never synced</span><span className="ml-auto">Counts reflect the current result set</span></div></div>
</section><div id="institutions" className="scroll-mt-28 flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
                <div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><input aria-label="Search assigned client institutions" value={search} onChange={event => {setSearch(event.target.value);setDirectoryPage(1);setExpandedClientId(null);}} placeholder="Search institution, client code, city or state…" className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 text-xs text-white outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-500/10" /></div>
                <select aria-label="Filter institution connectivity" value={connectivityFilter} onChange={event=>{setConnectivityFilter(event.target.value as typeof connectivityFilter);setDirectoryPage(1);setExpandedClientId(null);}} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-white"><option value="ALL">All connectivity</option><option value="ONLINE">Online</option><option value="OFFLINE">Offline</option><option value="NEVER_SYNCED">Never synced</option></select>
                <select aria-label="Sort institutions" value={directorySort} onChange={event=>setDirectorySort(event.target.value as typeof directorySort)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-white"><option value="NAME">Sort: Institution name</option><option value="STUDENTS">Sort: Most students</option><option value="STAFF">Sort: Most staff</option><option value="LAST_ACTIVITY">Sort: Recent activity</option></select>
                <span className="text-[10px] font-medium text-slate-400">{sortedClients.length} shown · {directoryTotal} assigned</span>
              </div>
              {commandCenterError&&<div role="status" className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-200">Live metrics unavailable: {commandCenterError} The assigned client list remains available; live metrics are not fabricated.</div>}
              {loading ? <div className="rounded-xl border border-slate-800 bg-slate-900 p-10 text-center text-xs text-slate-400"><RefreshCw className="mx-auto mb-3 h-5 w-5 animate-spin text-sky-300"/>Loading assigned institutions…</div>
              : visibleClients.length === 0 ? <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/70 p-10 text-center"><Building2 className="mx-auto h-8 w-8 text-slate-500"/><h3 className="mt-3 text-sm font-bold text-white">No assigned institutions</h3><p className="mx-auto mt-2 max-w-lg text-xs leading-5 text-slate-400">Approved schools with active Developer access will appear here.</p></div>
              : sortedClients.length === 0 ? <div className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-xs text-slate-400">No institutions match these search and connectivity filters.</div>
              : institutionView==='CARDS' ? <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{sortedClients.map(client=>{const granted=normalizePermissions(client.permissions);const expired=Boolean(client.grant_expires_at&&new Date(client.grant_expires_at).getTime()<=Date.now());const expiring=Boolean(client.grant_expires_at&&!expired&&new Date(client.grant_expires_at).getTime()-Date.now()<=30*86400000);const status=client.connectivity_status;const loc=[client.city,client.state,client.country].filter(Boolean).join(', ')||'Location not provided';return <article key={client.id} className="group overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80 transition hover:-translate-y-0.5 hover:border-sky-400/30 hover:shadow-xl hover:shadow-slate-950/40"><div className="border-b border-slate-800 bg-gradient-to-r from-slate-800/70 to-slate-900/20 p-4"><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sky-400/20 bg-sky-400/10 text-sky-200"><Building2 className="h-5 w-5"/></div><div className="min-w-0"><h3 className="truncate text-sm font-bold text-white">{client.name}</h3><p className="mt-1 font-mono text-[9px] text-sky-300">{client.code}</p></div></div><span className={`shrink-0 rounded-full border px-2.5 py-1 text-[9px] font-bold ${status==='ONLINE'?'border-emerald-400/20 bg-emerald-400/10 text-emerald-200':status==='OFFLINE'?'border-rose-400/20 bg-rose-400/10 text-rose-200':'border-slate-700 bg-slate-800 text-slate-300'}`}>{status==='ONLINE'?'Online':status==='OFFLINE'?'Offline':'Never synced'}</span></div><p className="mt-3 flex items-center gap-1.5 text-[10px] text-slate-400"><MapPin className="h-3 w-3 shrink-0"/>{loc}</p></div><div className="grid grid-cols-3 divide-x divide-slate-800 border-b border-slate-800"><div className="p-3 text-center"><p className="text-xl font-black text-white tabular-nums">{client.student_count.toLocaleString()}</p><p className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">Students</p></div><div className="p-3 text-center"><p className="text-xl font-black text-white tabular-nums">{client.staff_count.toLocaleString()}</p><p className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">Staff</p></div><div className="p-3 text-center"><p className="text-xl font-black text-white tabular-nums">{client.account_count.toLocaleString()}</p><p className="mt-1 text-[9px] uppercase tracking-wider text-slate-500">Accounts</p></div></div><div className="space-y-2.5 p-4"><div className="flex items-center justify-between gap-2 text-[10px]"><span className="text-slate-500">Last device heartbeat</span><span className="text-right font-medium text-slate-300">{displayDate(client.last_sync_at)}</span></div><div className="flex items-center justify-between gap-2 text-[10px]"><span className="text-slate-500">Joined TEQVERSE</span><span className="font-medium text-slate-300">{displayDate(client.created_at)}</span></div><div className="flex items-center justify-between gap-2 text-[10px]"><span className="text-slate-500">Developer access</span><span className={`font-semibold ${client.is_active===false||expired?'text-rose-300':expiring?'text-amber-200':'text-emerald-200'}`}>{client.is_active===false?'Deactivated':expired?'Expired':expiring?'Expiring soon':'Active'}</span></div><div className="flex items-center justify-between gap-2 text-[10px]"><span className="text-slate-500">Access expiry</span><span className="font-medium text-slate-300">{displayDate(client.grant_expires_at)}</span></div><div className="flex items-center justify-between gap-2 text-[10px]"><span className="text-slate-500">Granted capabilities</span><span className="font-semibold text-slate-200">{granted.length}</span></div></div><div className="flex flex-wrap gap-2 border-t border-slate-800 p-3"><button type="button" onClick={()=>{setInstitutionView('TABLE');beginClientEdit(client);}} className="rounded-lg border border-slate-700 px-3 py-2 text-[10px] font-semibold text-slate-300 hover:bg-slate-800">Edit details</button><button type="button" onClick={()=>void setClientActive(client.id,client.is_active===false)} disabled={clientActionBusy===client.id} className={`rounded-lg border px-3 py-2 text-[10px] font-semibold disabled:opacity-40 ${client.is_active===false?'border-emerald-500/30 text-emerald-200':'border-amber-500/30 text-amber-200'}`}>{client.is_active===false?'Activate':'Deactivate'}</button><button type="button" onClick={()=>void openWorkspace(client)} disabled={workspaceLoading||!granted.includes('client.view')||expired} className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-[10px] font-bold text-white hover:bg-sky-500 disabled:opacity-40">{workspaceLoading?'Opening…':'Open workspace'}<ArrowRight className="h-3 w-3"/></button></div>{clientActionMessage&&expandedClientId===client.id&&<p role="status" className="px-4 pb-3 text-[10px] text-sky-200">{clientActionMessage}</p>}</article>})}</div>
              : <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3"><div><h3 className="text-xs font-bold text-white">Institution operations register</h3><p className="mt-1 text-[10px] text-slate-500">One institution per row. Use Edit, Activate/Deactivate and Remove in Actions; expand a row for contact details and lifecycle timeline.</p></div><span className="text-[10px] text-slate-500">Page {directoryCurrentPage} of {Math.max(1,directoryPages)}</span></div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1260px] text-left text-xs">
                      <thead className="bg-slate-950/80 text-[9px] uppercase tracking-wider text-slate-500"><tr><th className="px-4 py-3">Institution</th><th className="px-3 py-3">Location</th><th className="px-3 py-3 text-right">Students</th><th className="px-3 py-3 text-right">Staff</th><th className="px-3 py-3 text-right">Accounts</th><th className="px-3 py-3">Connectivity</th><th className="px-3 py-3">Institution timeline</th><th className="px-3 py-3">Developer access</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {sortedClients.map(client=>{
                          const granted=normalizePermissions(client.permissions);
                          const expiry=client.grant_expires_at?new Date(client.grant_expires_at):null;
                          const expired=Boolean(expiry&&expiry.getTime()<=Date.now());
                          const expiringSoon=Boolean(expiry&&!expired&&expiry.getTime()-Date.now()<=30*24*60*60*1000);
                          const connectivity=client.connectivity_status;
                          const connectivityLabel=connectivity==='ONLINE'?'Online':connectivity==='OFFLINE'?'Offline':'Never synced';
                          const connectivityClass=connectivity==='ONLINE'?'border-emerald-400/20 bg-emerald-400/10 text-emerald-200':connectivity==='OFFLINE'?'border-rose-400/20 bg-rose-400/10 text-rose-200':'border-slate-700 bg-slate-800 text-slate-300';
                          const canEditProfile=granted.includes('client.profile.manage');
                          const canManageGrant=granted.includes('client.grants.manage');
                          const expanded=expandedClientId===client.id;
                          const location=[client.city,client.state,client.country].filter(Boolean).join(', ')||'Location not provided';
                          return <React.Fragment key={client.id}>
                            <tr className={`text-slate-300 transition hover:bg-slate-800/40 ${expanded?'bg-slate-800/30':''}`}>
                              <td className="px-4 py-3"><div className="min-w-[210px]"><p className="font-semibold text-white">{client.name}</p><p className="mt-1 font-mono text-[10px] text-sky-300">{client.code}</p><p className="mt-1 text-[10px] text-slate-500">ID: {client.id}</p></div></td>
                              <td className="px-3 py-3 text-[10px] text-slate-300">{location}</td>
                              <td className="px-3 py-3 text-right font-semibold tabular-nums text-white">{client.student_count.toLocaleString()}</td>
                              <td className="px-3 py-3 text-right font-semibold tabular-nums text-white">{client.staff_count.toLocaleString()}</td>
                              <td className="px-3 py-3 text-right font-semibold tabular-nums text-white">{client.account_count.toLocaleString()}</td>
                              <td className="px-3 py-3"><span className={`inline-flex rounded-full border px-2 py-1 text-[9px] font-semibold ${connectivityClass}`}>{connectivityLabel}</span><p className="mt-1 whitespace-nowrap text-[10px] text-slate-500">{client.recently_active_accounts.toLocaleString()} active · {client.active_sessions.toLocaleString()} sessions</p></td>
                              <td className="px-3 py-3"><div className="relative space-y-2 border-l border-slate-700 pl-3 text-[10px]"><div className="relative"><span className="absolute -left-[16px] top-1 h-1.5 w-1.5 rounded-full bg-sky-400"/><p className="text-slate-500">Institution created</p><p className="font-medium text-slate-300">{displayDate(client.created_at)}</p></div><div className="relative"><span className={`absolute -left-[16px] top-1 h-1.5 w-1.5 rounded-full ${client.last_sync_at?'bg-emerald-400':'bg-slate-600'}`}/><p className="text-slate-500">Last device heartbeat</p><p className="font-medium text-slate-300">{displayDate(client.last_sync_at)}</p></div><div className="relative"><span className={`absolute -left-[16px] top-1 h-1.5 w-1.5 rounded-full ${expired?'bg-rose-400':expiringSoon?'bg-amber-400':'bg-violet-400'}`}/><p className="text-slate-500">Grant expiry</p><p className={`font-medium ${expired?'text-rose-300':expiringSoon?'text-amber-300':'text-slate-300'}`}>{expiry?displayDate(expiry.toISOString()):'No expiry set'}</p>{expiry&&<p className={`mt-0.5 font-semibold ${expired?'text-rose-300':expiringSoon?'text-amber-300':'text-slate-500'}`}>{expired?'Expired':Math.ceil((expiry.getTime()-Date.now())/86400000)===0?'Expires today':`${Math.ceil((expiry.getTime()-Date.now())/86400000)} days remaining`}</p>}</div></div></td>
                              <td className="px-3 py-3"><p className={`text-[10px] font-semibold ${client.is_active===false?'text-slate-400':expired?'text-rose-300':expiringSoon?'text-amber-300':'text-emerald-300'}`}>{client.is_active===false?'Deactivated':expired?'Expired':expiringSoon?'Expiring within 30 days':'Active grant'}</p><p className="mt-1 whitespace-nowrap text-[10px] text-slate-500">{granted.length} capabilities</p></td>
                              <td className="px-4 py-3"><div className="flex justify-end gap-2">{canEditProfile&&<button type="button" onClick={()=>beginClientEdit(client)} className="rounded-lg border border-slate-700 px-2.5 py-2 text-[10px] font-semibold text-slate-300 hover:bg-slate-800">Edit</button>}{canManageGrant&&<><button type="button" onClick={()=>void setClientActive(client.id,client.is_active===false)} disabled={clientActionBusy===client.id} className={`rounded-lg border px-2.5 py-2 text-[10px] font-semibold disabled:opacity-40 ${client.is_active===false?'border-emerald-500/30 text-emerald-200':'border-amber-500/30 text-amber-200'}`}>{client.is_active===false?'Activate':'Deactivate'}</button><button type="button" onClick={()=>void removeClientGrant(client.id)} disabled={clientActionBusy===client.id} className="rounded-lg border border-rose-500/30 px-2.5 py-2 text-[10px] font-semibold text-rose-200 hover:bg-rose-500/10 disabled:opacity-40">Remove</button></>}<button type="button" onClick={()=>setExpandedClientId(expanded?null:client.id)} className="rounded-lg border border-slate-700 px-2.5 py-2 text-[10px] font-semibold text-slate-300 hover:bg-slate-800">{expanded?'Hide details':'Details'}</button><button type="button" onClick={()=>void openWorkspace(client)} disabled={workspaceLoading||!granted.includes('client.view')||expired} className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-sky-600 px-3 py-2 text-[10px] font-bold text-white transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40">{workspaceLoading?'Opening…':'Open client workspace'}<ArrowRight className="h-3.5 w-3.5"/></button></div></td>
                            </tr>
                            {expanded&&<tr className="bg-slate-950/70"><td colSpan={9} className="px-5 py-4"><div className="mb-4 rounded-xl border border-slate-700 bg-slate-900 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold text-white">Institution administration</p><span className="text-[10px] text-slate-400">{client.is_active===false?'Access deactivated':'Access active'}</span></div>{!canEditProfile&&<p className="mt-2 text-[10px] text-amber-200">Profile editing is not included in this grant. Ask the Platform Owner to grant client.profile.manage.</p>}{clientEditId===client.id&&canEditProfile&&<><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{([{key:'name',label:'Institution name'},{key:'email',label:'Email'},{key:'phone',label:'Phone'},{key:'city',label:'City'},{key:'state',label:'State'},{key:'country',label:'Country'}] as const).map(field=><label key={field.key} className="text-[10px] text-slate-400">{field.label}<input value={clientEditForm[field.key]} onChange={event=>setClientEditForm(current=>({...current,[field.key]:event.target.value}))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"/></label>)}</div><div className="mt-3 flex gap-2"><button type="button" onClick={()=>void saveClientEdit(client.id)} disabled={clientActionBusy===client.id||!clientEditForm.name.trim()} className="rounded-lg bg-sky-600 px-3 py-2 text-[10px] font-bold text-white disabled:opacity-40">{clientActionBusy===client.id?'Saving…':'Save changes'}</button><button type="button" onClick={()=>setClientEditId(null)} className="rounded-lg border border-slate-700 px-3 py-2 text-[10px] text-slate-300">Cancel</button></div></>}</div>{clientActionMessage&&<p role="status" className="mb-3 text-[10px] text-sky-200">{clientActionMessage}</p>}<div className="grid gap-4 md:grid-cols-3">
                              <div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Institution profile</p><p className="mt-2 text-xs text-slate-200">{client.name}</p><p className="mt-1 text-[10px] text-slate-400">Client code: {client.code}</p><p className="mt-1 text-[10px] text-slate-400">Institution ID: {client.id}</p><p className="mt-1 text-[10px] text-slate-400">Location: {location}</p></div>
                              <div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Usage and activity</p><p className="mt-2 text-[10px] text-slate-300">{client.student_count} students · {client.staff_count} staff · {client.account_count} accounts</p><p className="mt-1 text-[10px] text-slate-400">{client.recently_active_accounts} recently active accounts · {client.active_sessions} active sessions</p><p className="mt-1 text-[10px] text-slate-400">Last authenticated heartbeat: {displayDate(client.last_sync_at)}</p></div>
                              <div><p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Granted capabilities</p><div className="mt-2 flex flex-wrap gap-1.5">{granted.map(permission=><span key={permission} className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[9px] text-slate-300">{PERMISSION_LABELS[permission]||permission}</span>)}</div></div>
                            </div></td></tr>}
                          </React.Fragment>;
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>}
              <div className="flex items-center justify-between gap-3 text-xs text-slate-400"><span>Page {directoryCurrentPage} of {Math.max(1,directoryPages)} · {directoryTotal} assigned institutions</span><div className="flex gap-2"><button disabled={directoryPage<=1||commandCenterLoading} onClick={()=>{setExpandedClientId(null);setDirectoryPage(value=>Math.max(1,value-1));}} className="rounded-lg border border-slate-700 px-3 py-2 disabled:opacity-40">Previous</button><button disabled={directoryPage>=directoryPages||commandCenterLoading} onClick={()=>{setExpandedClientId(null);setDirectoryPage(value=>value+1);}} className="rounded-lg border border-slate-700 px-3 py-2 disabled:opacity-40">Next</button></div></div>

</>}
{portalModule === 'pending-modules' && <>
<section id="pending-modules" className="scroll-mt-28 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
              <h2 className="text-sm font-bold text-white">Module implementation status</h2><p className="mt-1 text-[10px] text-slate-400">Transparent status of the current Developer client workspace.</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {[{name:'Client monitoring',status:'Available',detail:'Per-account presence, sessions and recent activity.'},{name:'Diagnostics & reports',status:'Available',detail:'Sync trends, conflicts and technical failures.'},{name:'License management',status:'Available',detail:'Client license workspace is connected.'},{name:'Communication / mail',status:'Pending integration',detail:'Navigation and permissions exist; end-to-end mail workflow is not connected in this view.'},{name:'Release requests',status:'Pending integration',detail:'Permission/navigation exists; release request workflow needs its API and UI connection.'},{name:'Mobile & Windows live presence',status:'Verification required',detail:'Confirm each client app sends authenticated heartbeat updates.'}].map(item=><article key={item.name} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"><div className="flex items-center justify-between gap-2"><p className="text-[11px] font-semibold text-slate-200">{item.name}</p><span className={`rounded-full px-2 py-1 text-[9px] font-bold ${item.status==='Available'?'bg-emerald-400/10 text-emerald-200':item.status==='Pending integration'?'bg-amber-400/10 text-amber-200':'bg-sky-400/10 text-sky-200'}`}>{item.status}</span></div><p className="mt-2 text-[10px] leading-4 text-slate-500">{item.detail}</p></article>)}
              </div>
            </section>
              
</>}
{portalModule === 'institutions' && <p className="text-[10px] leading-5 text-slate-500">Timeline dates come from institution creation, authenticated device heartbeat and Developer grant expiry. A heartbeat is not represented as a data-sync completion.</p>}
            </section>
          </div>
        )}
        </div>
        </div>
      </div>
    </main>
  );
};


const DeveloperLoginSecurityWorkspace: React.FC<{institutionId:string}> = ({institutionId}) => {
  const [alerts,setAlerts]=useState<Array<{id:string;attempted_identifier:string;reason:string;request_path:string;ip_address?:string|null;created_at:string}>>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{
      const response=await apiClient.get<{success:boolean;alerts:typeof alerts}>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/security-alerts`);
      if(response.status!==200||!response.data?.success){setError(response.error||'Security alerts unavailable.');setAlerts([]);}
      else setAlerts(Array.isArray(response.data.alerts)?response.data.alerts:[]);
    }catch(err:any){setError(err?.message||'Unable to load security alerts.');setAlerts([]);}
    finally{setLoading(false);}
  },[institutionId]);
  useEffect(()=>{void load();const timer=window.setInterval(()=>void load(),30000);return()=>window.clearInterval(timer);},[load]);
  return <div className="mt-6 space-y-4">
    <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-bold">School login security alerts</h3><p className="mt-1 text-xs text-slate-400">Only failed attempts for this assigned institution. Includes attempted username, source IP and login path.</p></div><button onClick={()=>void load()} disabled={loading} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">Refresh</button></div>
    {error&&<p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
    <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70"><table className="w-full min-w-[620px] text-left text-xs"><thead className="text-slate-500"><tr><th className="p-3">Attempted username</th><th className="p-3">Reason</th><th className="p-3">Request path</th><th className="p-3">IP address</th><th className="p-3">Time</th></tr></thead><tbody className="divide-y divide-slate-800">{alerts.map(alert=><tr key={alert.id} className="text-slate-300"><td className="p-3">{alert.attempted_identifier}</td><td className="p-3 text-rose-300">{alert.reason}</td><td className="p-3 font-mono text-[10px]">{alert.request_path}</td><td className="p-3">{alert.ip_address||'—'}</td><td className="p-3">{new Date(alert.created_at).toLocaleString()}</td></tr>)}{!loading&&!alerts.length&&<tr><td colSpan={5} className="p-6 text-center text-slate-500">No failed login attempts recorded for this school.</td></tr>}</tbody></table>{loading&&<p className="p-4 text-center text-xs text-slate-500">Loading login attempts…</p>}</div>
  </div>;
};

interface DeveloperSupportRequest {
  id: string; request_no: string; requester_name: string; requester_role: string;
  type: string; category: string; subject: string; description?: string;
  priority: string; status: string; assigned_department?: string; assigned_to_name?: string;
  resolution_remarks?: string; created_at: string; updated_at: string;
}
interface DeveloperSupportReply { id: string; author_name: string; author_role: string; message: string; status_transition?: string | null; created_at: string; }
const SUPPORT_STATUSES = ['Acknowledged', 'In Progress', 'Waiting for Parent/Student', 'Resolved', 'Closed'];

const DeveloperSupportWorkspace: React.FC<{ institutionId: string; permissions: Permission[] }> = ({ institutionId, permissions }) => {
  const [requests, setRequests] = useState<DeveloperSupportRequest[]>([]);
  const [selected, setSelected] = useState<DeveloperSupportRequest | null>(null);
  const [replies, setReplies] = useState<DeveloperSupportReply[]>([]);
  const [message, setMessage] = useState('');
  const [nextStatus, setNextStatus] = useState('In Progress');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canReply = permissions.includes('client.mail.reply');
  const canManageTasks = permissions.includes('client.tasks');
  const base = `/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/support/requests`;

  const loadRequests = async () => {
    setLoading(true); setError('');
    const response = await apiClient.get<{ success: boolean; requests: DeveloperSupportRequest[] }>(base);
    if (response.status !== 200 || !response.data?.success) {
      setError(response.error || 'Unable to load client support requests.');
      setRequests([]);
    } else setRequests(response.data.requests || []);
    setLoading(false);
  };
  useEffect(() => { void loadRequests(); }, [institutionId]);

  const openRequest = async (request: DeveloperSupportRequest) => {
    setError('');
    const response = await apiClient.get<{ success: boolean; request: DeveloperSupportRequest; replies: DeveloperSupportReply[] }>(`${base}/${encodeURIComponent(request.id)}`);
    if (response.status !== 200 || !response.data?.success) { setError(response.error || 'Unable to open support request.'); return; }
    setSelected(response.data.request);
    setReplies(response.data.replies || []);
    setNextStatus(response.data.request.status === 'Submitted' ? 'Acknowledged' : 'In Progress');
  };
  const sendReply = async () => {
    if (!selected || !message.trim() || !canReply) return;
    setSaving(true); setError('');
    const response = await apiClient.post(`${base}/${encodeURIComponent(selected.id)}/replies`, { message: message.trim() });
    if (response.status !== 201 || !response.data?.success) setError(response.error || 'Reply could not be saved.');
    else { setMessage(''); await openRequest(selected); }
    setSaving(false);
  };
  const updateStatus = async () => {
    if (!selected || !canManageTasks) return;
    setSaving(true); setError('');
    const response = await apiClient.put(`${base}/${encodeURIComponent(selected.id)}/status`, { status: nextStatus });
    if (response.status !== 200 || !response.data?.success) setError(response.error || 'Support status could not be updated.');
    else { await loadRequests(); await openRequest({ ...selected, status: nextStatus }); }
    setSaving(false);
  };

  return <div className="mt-6 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold">Client support requests</h3><p className="mt-1 text-xs text-slate-400">Live requests from this institution, restricted to its active support grant.</p></div><button onClick={() => void loadRequests()} disabled={loading} className="rounded-lg border border-slate-700 px-3 py-2 text-xs hover:bg-slate-800"><RefreshCw className={`mr-2 inline h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh</button></div>
    {error && <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}
    <div className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="max-h-[560px] space-y-2 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/60 p-2">
        {loading ? <p className="p-5 text-center text-xs text-slate-400">Loading support requests…</p> : requests.length === 0 ? <p className="p-5 text-center text-xs text-slate-500">No support requests found for this client.</p> : requests.map(request => <button key={request.id} onClick={() => void openRequest(request)} className={`w-full rounded-lg border p-3 text-left transition ${selected?.id === request.id ? 'border-sky-500/50 bg-sky-500/10' : 'border-slate-800 bg-slate-900 hover:border-slate-700'}`}><div className="flex items-start justify-between gap-2"><span className="text-[10px] font-mono text-slate-500">{request.request_no}</span><span className="rounded-full bg-slate-800 px-2 py-1 text-[9px] text-slate-300">{request.status}</span></div><p className="mt-2 text-xs font-semibold text-slate-100">{request.subject}</p><p className="mt-1 text-[10px] text-slate-500">{request.requester_name} · {request.category} · {request.priority}</p></button>)}
      </div>
      <div className="min-w-0 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
        {!selected ? <div className="flex min-h-48 flex-col items-center justify-center text-center"><Headphones className="h-7 w-7 text-slate-600" /><p className="mt-3 text-xs font-semibold text-slate-300">Select a support request</p><p className="mt-1 text-[10px] text-slate-500">Request details and its public conversation will appear here.</p></div> : <div className="space-y-4">
          <div><p className="text-[10px] font-mono text-slate-500">{selected.request_no}</p><h4 className="mt-1 text-sm font-bold">{selected.subject}</h4><p className="mt-1 text-[10px] text-slate-500">{selected.requester_name} · {selected.requester_role} · {selected.priority}</p></div>
          <p className="whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs leading-5 text-slate-300">{selected.description || 'No description provided.'}</p>
          <div className="max-h-64 space-y-2 overflow-y-auto">{replies.map(reply => <div key={reply.id} className="rounded-lg border border-slate-800 bg-slate-900 p-3"><div className="flex justify-between gap-2"><span className="text-[10px] font-semibold">{reply.author_name} · {reply.author_role}</span><span className="text-[9px] text-slate-500">{new Date(reply.created_at).toLocaleString()}</span></div><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-300">{reply.message}</p>{reply.status_transition && <p className="mt-1 text-[10px] text-sky-300">{reply.status_transition}</p>}</div>)}</div>
          {canManageTasks && <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-3"><select value={nextStatus} onChange={event => setNextStatus(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs">{SUPPORT_STATUSES.map(status => <option key={status}>{status}</option>)}</select><button onClick={() => void updateStatus()} disabled={saving} className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Update status</button></div>}
          {canReply && <div className="space-y-2 border-t border-slate-800 pt-3"><textarea value={message} onChange={event => setMessage(event.target.value)} rows={3} maxLength={10000} placeholder="Write a client-visible support reply…" className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-xs text-white outline-none focus:border-sky-500" /><button onClick={() => void sendReply()} disabled={saving || !message.trim()} className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Send reply'}</button></div>}
          {!canReply && <p className="text-[10px] text-slate-500">Your grant does not include client.mail.reply, so replies are disabled.</p>}
        </div>}
      </div>
    </div>
  </div>;
};

interface DeveloperTask { id: string; title: string; description: string; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'; status: 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE'; due_at?: string | null; created_at: string; updated_at: string; }
const TASK_STATUSES: DeveloperTask['status'][] = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE'];
const DeveloperTaskWorkspace: React.FC<{ institutionId: string }> = ({ institutionId }) => {
  const [tasks, setTasks] = useState<DeveloperTask[]>([]); const [loading, setLoading] = useState(true); const [savingId, setSavingId] = useState(''); const [error, setError] = useState('');
  const base = '/api/developer-crm/me/clients/' + encodeURIComponent(institutionId) + '/tasks';
  const loadTasks = async () => { setLoading(true); setError(''); try { const response = await apiClient.get<{ success: boolean; tasks: DeveloperTask[] }>(base, 45000); if (response.status !== 200 || !response.data?.success) { setTasks([]); setError(response.error || 'Tasks could not be loaded.'); } else setTasks(Array.isArray(response.data.tasks) ? response.data.tasks : []); } catch (err: any) { setTasks([]); setError(err?.message || 'Unable to load assigned tasks.'); } finally { setLoading(false); } };
  useEffect(() => { void loadTasks(); }, [institutionId]);
  const updateStatus = async (task: DeveloperTask, status: DeveloperTask['status']) => { setSavingId(task.id); setError(''); try { const response = await apiClient.patch<{ success: boolean; task: Partial<DeveloperTask> }>(base + '/' + encodeURIComponent(task.id) + '/status', { status }); if (response.status !== 200 || !response.data?.success) setError(response.error || 'Task status could not be saved.'); else setTasks(current => current.map(item => item.id === task.id ? { ...item, ...response.data!.task } : item)); } catch (err: any) { setError(err?.message || 'Task status could not be saved.'); } finally { setSavingId(''); } };
  const counts = TASK_STATUSES.reduce((result, status) => ({ ...result, [status]: tasks.filter(task => task.status === status).length }), {} as Record<DeveloperTask['status'], number>);
  return <div className="mt-6 space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold">Assigned development tasks</h3><p className="mt-1 text-xs text-slate-400">Tasks assigned by the TEQVERSE Platform Owner for this client.</p></div><button onClick={() => void loadTasks()} disabled={loading} className="rounded-lg border border-slate-700 px-3 py-2 text-xs hover:bg-slate-800"><RefreshCw className="mr-2 inline h-3.5 w-3.5" />Refresh</button></div>
    {error && <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{TASK_STATUSES.map(status => <div key={status} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"><p className="text-[9px] font-semibold text-slate-500">{status.replace('_', ' ')}</p><p className="mt-1 text-xl font-black tabular-nums">{counts[status] || 0}</p></div>)}</div>
    {loading ? <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-8 text-center text-xs text-slate-400">Loading assigned tasks…</p> : tasks.length === 0 ? <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/50 p-8 text-center"><Workflow className="mx-auto h-7 w-7 text-slate-600" /><p className="mt-3 text-xs font-semibold">No tasks assigned</p><p className="mt-1 text-[10px] text-slate-500">Tasks assigned to your account for this client will appear here.</p></div> : <div className="space-y-2">{tasks.map(task => <article key={task.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h4 className="text-xs font-bold">{task.title}</h4><span className="rounded-full bg-slate-800 px-2 py-1 text-[9px] font-bold text-slate-300">{task.priority}</span></div><p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-400">{task.description || 'No additional details.'}</p><p className="mt-2 text-[10px] text-slate-500">Due: {task.due_at ? new Date(task.due_at).toLocaleString() : 'Not specified'}</p></div><select aria-label={'Status for ' + task.title} value={task.status} disabled={savingId === task.id} onChange={event => void updateStatus(task, event.target.value as DeveloperTask['status'])} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-[10px] text-slate-200">{TASK_STATUSES.map(status => <option key={status} value={status}>{status.replace('_', ' ')}</option>)}</select></div></article>)}</div>}</div>;
};


interface DeveloperClientOperationalPanelProps { institutionId: string; section: 'health' | 'logs'; }
const DeveloperClientOperationalPanel: React.FC<DeveloperClientOperationalPanelProps> = ({ institutionId, section }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const endpoint = section === 'health' ? 'health' : 'logs';
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/${endpoint}`, 45000);
      if (response.status !== 200 || !response.data?.success) {
        setError(response.error || `Unable to load client ${endpoint}.`); setData(null);
      } else setData(section === 'health' ? response.data.health : response.data.logs || []);
    } catch (err: any) { setError(err?.message || `Unable to load client ${endpoint}.`); setData(null); }
    finally { setLoading(false); }
  }, [institutionId, endpoint, section]);
  useEffect(() => { void load(); }, [load]);
  if (loading) return <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-6 text-xs text-slate-400">Loading live client {endpoint} from TEQVERSE PostgreSQL…</div>;  if (error) return <div className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">{error}<button onClick={() => void load()} className="ml-3 underline">Retry</button></div>;
  if (section === 'health') {
    const health = data || {};
    const items = [
      ['Sync status', health.sync_status || 'Unknown'],
      ['Last sync operation', health.last_sync_at ? new Date(health.last_sync_at).toLocaleString() : 'Never recorded'],
      ['Sync operations · 24 hours', health.sync_operations_24h ?? 0],
      ['Pending sync conflicts', health.pending_conflicts ?? 0],
      ['Active accounts', health.active_accounts ?? 0],
      ['Active sessions', health.active_sessions ?? 0]
    ];
    return <div className="mt-6 grid gap-3 sm:grid-cols-2">{items.map(([label, value]) => <div key={String(label)} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><p className="text-[10px] text-slate-500">{label}</p><p className="mt-2 text-sm font-bold text-slate-100">{String(value)}</p></div>)}<p className="sm:col-span-2 text-[10px] text-slate-500">Institution-scoped PostgreSQL metrics. Recent sync activity does not guarantee every school device is online.</p></div>;
  }
  const logs = Array.isArray(data) ? data : [];
  return <div className="mt-6 space-y-3"><div className="flex items-center justify-between"><p className="text-xs text-slate-400">Latest {logs.length} sync operations for this institution</p><button onClick={() => void load()} className="rounded-lg border border-slate-700 px-3 py-2 text-xs hover:bg-slate-800">Refresh logs</button></div><div className="overflow-x-auto rounded-xl border border-slate-800"><table className="w-full min-w-[680px] text-left text-xs"><thead className="bg-slate-950 text-slate-400"><tr>{['Processed','Entity','Action','Actor','Status','Versions'].map(label => <th key={label} className="px-3 py-3 font-semibold">{label}</th>)}</tr></thead><tbody>{logs.length ? logs.map((log:any) => <tr key={log.operation_id} className="border-t border-slate-800"><td className="px-3 py-3 text-slate-400">{log.processed_at ? new Date(log.processed_at).toLocaleString() : '—'}</td><td className="px-3 py-3">{log.entity_type} / {log.record_id}</td><td className="px-3 py-3">{log.action}</td><td className="px-3 py-3 font-mono text-slate-400">{log.actor_id}</td><td className="px-3 py-3">{log.status}</td><td className="px-3 py-3">{log.client_version ?? '—'} → {log.server_version ?? '—'}</td></tr>) : <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">No sync operations recorded for this institution.</td></tr>}</tbody></table></div><p className="text-[10px] text-slate-500">Payloads and sensitive student information are intentionally excluded from this diagnostics view.</p></div>;
};


interface DeveloperClientDiagnosticsWorkspaceProps { institutionId: string; }
const localDateInput=(value:Date)=>{const d=new Date(value.getTime()-value.getTimezoneOffset()*60000);return d.toISOString().slice(0,16);};
const csvCell=(value:any)=>'"'+String(value??'').replace(/"/g,'""').replace(/[\\r\\n]+/g,' ')+'"';
const DeveloperClientDiagnosticsWorkspace: React.FC<DeveloperClientDiagnosticsWorkspaceProps> = ({ institutionId }) => {
  const [data,setData]=useState<any>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [updatedAt,setUpdatedAt]=useState('');
  const [applicationErrors,setApplicationErrors]=useState<any[]>([]);
  const [errorSummary,setErrorSummary]=useState<any>({});
  const [resolvingErrorId,setResolvingErrorId]=useState('');
  const [from,setFrom]=useState(()=>localDateInput(new Date(Date.now()-24*60*60*1000)));
  const [to,setTo]=useState(()=>localDateInput(new Date()));
  const [appliedRange,setAppliedRange]=useState(()=>({from:localDateInput(new Date(Date.now()-24*60*60*1000)),to:localDateInput(new Date())}));
  const load=useCallback(async(silent=false)=>{
    if(!silent)setLoading(true);
    setError('');
    try{
      const params=new URLSearchParams({from:new Date(appliedRange.from).toISOString(),to:new Date(appliedRange.to).toISOString()});
      const [response,errorResponse]=await Promise.all([
        apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/diagnostics?${params.toString()}`,45000),
        apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/application-errors?limit=50`,45000)
      ]);
      if(response.status!==200||!response.data?.success)throw new Error(response.error||'Client diagnostics could not be loaded.');
      setData(response.data);
      if(errorResponse.status===200&&errorResponse.data?.success){
        setApplicationErrors(Array.isArray(errorResponse.data.errors)?errorResponse.data.errors:[]);
        setErrorSummary(errorResponse.data.summary||{});
      }else{setApplicationErrors([]);setErrorSummary({});}
      setUpdatedAt(response.data.generatedAt||new Date().toISOString());
    }catch(err:any){setError(err?.message||'Client diagnostics could not be loaded.');}
    finally{if(!silent)setLoading(false);}
  },[institutionId,appliedRange]);
  const resolveApplicationError=async(item:any)=>{
    if(item.resolved_at)return;
    const supplied=window.prompt('Describe the fix or verification performed (minimum 5 characters):');
    if(supplied===null)return;
    const resolutionNote=supplied.trim();
    if(resolutionNote.length<5){setError('A resolution note of at least 5 characters is required.');return;}
    setResolvingErrorId(String(item.id));setError('');
    try{
      const response=await apiClient.patch<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/application-errors/${encodeURIComponent(item.id)}/resolve`,{resolutionNote});
      if(response.status!==200||!response.data?.success)throw new Error(response.error||response.data?.error||'Application error could not be resolved.');
      await load(true);
    }catch(err:any){setError(err?.message||'Application error could not be resolved.');}
    finally{setResolvingErrorId('');}
  };
  useEffect(()=>{void load();const timer=window.setInterval(()=>void load(true),60000);return()=>window.clearInterval(timer);},[load]);
  const summary=data?.summary||{};
  const trend=Array.isArray(data?.hourlyTrend)?data.hourlyTrend:[];
  const failures=Array.isArray(data?.failures)?data.failures:[];
  const conflicts=Array.isArray(data?.conflicts)?data.conflicts:[];
  const reports=Array.isArray(data?.reports)?data.reports:[];
  const maxTrendValue=Math.max(1,...trend.flatMap((item:any)=>['operations','successes','failures','conflicts'].map(key=>Number(item[key]||0))));
  const pointsFor=(key:string,max:number)=>trend.map((item:any,index:number)=>{const x=trend.length<=1?0:(index/(trend.length-1))*100;const y=100-(Number(item[key]||0)/max)*82;return `${x},${y}`;}).join(' ');
  const formatTime=(value:any)=>value?new Date(value).toLocaleString():'—';
  const exportReport=()=>{
    if(!data)return;
    const rows:string[][]=[['TEQVERSE Developer Sync Analytics'],['Institution ID',institutionId],['From',data.dateRange?.from||from],['To',data.dateRange?.to||to],[],['Summary','Value'],
      ['Operations',String(summary.operations_in_range??0)],['Recognized successes',String(summary.successes_in_range??0)],['Recorded failures',String(summary.failures_in_range??0)]];
    rows.push([],['Hourly trend'],['Bucket','Operations','Successes','Failures','Conflicts']);
    trend.forEach((item:any)=>rows.push([String(item.bucket||''),String(item.operations??0),String(item.successes??0),String(item.failures??0),String(item.conflicts??0)]));
    rows.push([],['Failed sync operations'],['Processed','Operation ID','Entity','Record','Action','Actor','Status']);
    failures.forEach((item:any)=>rows.push([String(item.processed_at||''),String(item.operation_id||''),String(item.entity_type||''),String(item.record_id||''),String(item.action||''),String(item.actor_id||''),String(item.status||'')]));
    rows.push([],['Sync conflicts'],['Created','Operation ID','Entity','Record','Reason','Resolution']);
    conflicts.forEach((item:any)=>rows.push([String(item.created_at||''),String(item.operation_id||''),String(item.entity_type||''),String(item.record_id||''),String(item.conflict_reason||''),String(item.resolution_status||'PENDING')]));
    const csv=rows.map(row=>row.map(csvCell).join(',')).join('\\r\\n');
    const url=URL.createObjectURL(new Blob(['\\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
    const anchor=document.createElement('a');anchor.href=url;anchor.download='teqverse-sync-analytics-'+institutionId+'-'+new Date().toISOString().slice(0,10)+'.csv';anchor.click();URL.revokeObjectURL(url);
  };
  const rangeValid=!!from&&!!to&&Number.isFinite(new Date(from).getTime())&&Number.isFinite(new Date(to).getTime())&&new Date(from).getTime()<new Date(to).getTime()&&(new Date(to).getTime()-new Date(from).getTime())<=90*86400000;
  if(loading&&!data)return <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-8 text-center text-xs text-slate-400">Loading client diagnostics, sync outcomes and service requests…</div>;
  return <div className="mt-6 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-white">Technical diagnostics & client reports</h3><p className="mt-1 text-[10px] text-slate-400">Tenant-scoped PostgreSQL records · Updated {updatedAt?new Date(updatedAt).toLocaleTimeString():'—'}</p></div><div className="flex gap-2"><button onClick={exportReport} disabled={!data} className="rounded-lg border border-emerald-500/30 px-3 py-2 text-[10px] font-semibold text-emerald-200 disabled:opacity-50"><Download className="mr-1 inline h-3.5 w-3.5"/>Export CSV</button><button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-[10px] font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${loading?'animate-spin':''}`}/>Refresh</button></div></div>
    <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><div className="flex flex-wrap items-end gap-3"><label className="text-[10px] text-slate-400">From<input type="datetime-local" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)} className="mt-1 block rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"/></label><label className="text-[10px] text-slate-400">To<input type="datetime-local" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)} className="mt-1 block rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"/></label><button onClick={()=>{if(!rangeValid)return;setAppliedRange({from,to});}} disabled={!rangeValid||loading} className="rounded-lg bg-sky-500/15 px-4 py-2 text-[10px] font-bold text-sky-200 disabled:opacity-40">Apply date range</button><span className="text-[9px] text-slate-500">Maximum 90 days · Hourly aggregation</span></div>{!rangeValid&&<p className="mt-2 text-[10px] text-rose-300">Choose a valid range no longer than 90 days.</p>}</section>
    {error&&<p role="alert" className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
      {label:'Operations in range',value:summary.operations_in_range??0,hint:'All recorded sync operations'},
      {label:'Recognized successes',value:summary.successes_in_range??0,hint:'Explicit successful statuses'},
      {label:'Recorded failures',value:summary.failures_in_range??0,hint:'Failed, error, rejected or dead-letter'},
      {label:'Sync conflicts',value:summary.total_conflicts??0,hint:(summary.pending_conflicts??0)+' pending across this school'}
    ].map(item=><div key={item.label} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><p className="text-[10px] text-slate-500">{item.label}</p><p className="mt-2 text-2xl font-black tabular-nums text-white">{String(item.value)}</p><p className="mt-1 text-[9px] text-slate-500">{item.hint}</p></div>)}</div>
    <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="text-xs font-bold text-white">Sync activity & failure trend · last 24 hours</h4><span className="ml-2 text-[10px] font-normal text-slate-500">Selected range outcomes & conflict trend</span><p className="mt-1 text-[10px] text-slate-500">Hourly counts for the selected date range</p></div><div className="flex flex-wrap gap-3 text-[9px] text-slate-400"><span className="text-sky-300">Operations</span><span className="text-emerald-300">Successes</span><span className="text-rose-300">Failures</span><span className="text-amber-300">Conflicts</span></div></div>
      {trend.length?<div className="mt-4"><svg viewBox="0 0 100 100" role="img" aria-label="Hourly sync operations, successful operations, failures and conflicts" className="h-48 w-full overflow-visible"><path d="M0 18H100 M0 50H100 M0 82H100" stroke="currentColor" opacity=".14" strokeDasharray="1 2" fill="none"/><polyline points={pointsFor('operations',maxTrendValue)} fill="none" stroke="#38bdf8" strokeWidth="1.8" vectorEffect="non-scaling-stroke"/><polyline points={pointsFor('successes',maxTrendValue)} fill="none" stroke="#34d399" strokeWidth="1.8" vectorEffect="non-scaling-stroke"/><polyline points={pointsFor('failures',maxTrendValue)} fill="none" stroke="#fb7185" strokeWidth="1.8" vectorEffect="non-scaling-stroke"/><polyline points={pointsFor('conflicts',maxTrendValue)} fill="none" stroke="#fbbf24" strokeWidth="1.8" vectorEffect="non-scaling-stroke"/></svg><div className="flex justify-between text-[9px] text-slate-500"><span>{formatTime(trend[0]?.bucket)}</span><span>{formatTime(trend[trend.length-1]?.bucket)}</span></div></div>:<p className="mt-5 rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">No sync activity or conflicts recorded in this date range.</p>}</section>
    <section className="overflow-hidden rounded-xl border border-rose-500/20 bg-slate-950/70"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3"><div><h4 className="text-xs font-bold text-white">Application errors · frontend & API</h4><p className="mt-1 text-[10px] text-slate-500">Authenticated browser crash reports, unhandled promise rejections and HTTP/network failures</p></div><div className="flex gap-3 text-[10px]"><span className="text-slate-400">Total: <b className="text-white">{errorSummary.total??0}</b></span><span className="text-rose-300">Unresolved: <b>{errorSummary.unresolved??0}</b></span><span className="text-amber-300">24h: <b>{errorSummary.last_24h??0}</b></span></div></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-xs"><thead className="bg-slate-900 text-[9px] uppercase tracking-wider text-slate-500"><tr>{['Time','Severity','Source','Error','Route','HTTP','Resolution'].map(label=><th key={label} className="px-3 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-800">{applicationErrors.map((item:any)=><tr key={item.id} className="text-slate-300"><td className="px-3 py-3 text-slate-400">{formatTime(item.created_at)}</td><td className="px-3 py-3"><span className={item.severity==='fatal'?'text-rose-300':item.severity==='warning'?'text-amber-300':'text-orange-300'}>{String(item.severity||'error').toUpperCase()}</span></td><td className="px-3 py-3">{item.source}</td><td className="max-w-sm px-3 py-3"><p className="font-semibold text-slate-200">{item.error_code||'APPLICATION_ERROR'}</p><p className="mt-1 whitespace-normal text-[10px] text-slate-400">{item.message}</p></td><td className="max-w-xs truncate px-3 py-3 font-mono text-[10px] text-slate-400">{item.method||''} {item.route||'—'}</td><td className="px-3 py-3">{item.status_code??'—'}</td><td className="px-3 py-3">{item.resolved_at?<div><span className="text-emerald-300">Resolved</span><p className="mt-1 max-w-[220px] whitespace-normal text-[10px] text-slate-500">{item.resolution_note||'No note'}</p><p className="mt-1 text-[9px] text-slate-600">{formatTime(item.resolved_at)}</p></div>:<button type="button" disabled={resolvingErrorId===String(item.id)} onClick={()=>void resolveApplicationError(item)} className="rounded-md border border-emerald-500/30 px-2 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-50">{resolvingErrorId===String(item.id)?'Saving…':'Mark resolved'}</button>}</td></tr>)}</tbody></table>{!applicationErrors.length&&<p className="px-3 py-8 text-center text-slate-500">No frontend or API errors have been reported for this school.</p>}</div><p className="border-t border-slate-800 px-4 py-3 text-[10px] text-slate-500">Only authenticated, tenant-scoped, sanitized diagnostics are shown. Error reports do not include request payloads or student records.</p>
    </section>
    <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70"><div className="border-b border-slate-800 px-4 py-3"><h4 className="text-xs font-bold text-white">Recent technical failures</h4><p className="mt-1 text-[10px] text-slate-500">Latest recorded sync failures; raw request payloads are never displayed</p></div><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="bg-slate-900 text-[9px] uppercase tracking-wider text-slate-500"><tr>{['Time','Entity','Action','Actor','Status','Operation'].map(label=><th key={label} className="px-3 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-800">{failures.map((item:any)=><tr key={item.operation_id} className="text-slate-300"><td className="px-3 py-3 text-slate-400">{formatTime(item.processed_at)}</td><td className="px-3 py-3">{item.entity_type} / {item.record_id}</td><td className="px-3 py-3">{item.action}</td><td className="px-3 py-3 font-mono text-[10px]">{item.actor_id}</td><td className="px-3 py-3 text-rose-300">{item.status}</td><td className="px-3 py-3 font-mono text-[10px] text-slate-500">{item.operation_id}</td></tr>)}</tbody></table>{!failures.length&&<p className="px-3 py-8 text-center text-slate-500">No failed sync operations are recorded for this client.</p>}</div></section>
    <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70"><div className="border-b border-slate-800 px-4 py-3"><h4 className="text-xs font-bold text-white">Sync conflict register</h4><p className="mt-1 text-[10px] text-slate-500">Conflict records within the selected date range</p></div><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-xs"><thead className="bg-slate-900 text-[9px] uppercase tracking-wider text-slate-500"><tr>{['Created','Entity','Record','Reason','Resolution'].map(label=><th key={label} className="px-3 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-800">{conflicts.map((item:any)=><tr key={item.id} className="text-slate-300"><td className="px-3 py-3 text-slate-400">{formatTime(item.created_at)}</td><td className="px-3 py-3">{item.entity_type}</td><td className="px-3 py-3 font-mono text-[10px]">{item.record_id}</td><td className="max-w-sm px-3 py-3 text-slate-400">{item.conflict_reason}</td><td className="px-3 py-3">{item.resolution_status||'PENDING'}</td></tr>)}{!conflicts.length&&<tr><td colSpan={5} className="px-3 py-8 text-center text-slate-500">No sync conflicts have been recorded.</td></tr>}</tbody></table></div></section>
    <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70"><div className="border-b border-slate-800 px-4 py-3"><h4 className="text-xs font-bold text-white">School service requests & client reports</h4><p className="mt-1 text-[10px] text-slate-500">Client-submitted requests, complaints and inquiries · descriptions and attachments are hidden in this diagnostics view</p></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-slate-900 text-[9px] uppercase tracking-wider text-slate-500"><tr>{['Request','Subject','Requester','Category','Priority','Status','Updated'].map(label=><th key={label} className="px-3 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-800">{reports.map((item:any)=><tr key={item.id} className="text-slate-300"><td className="px-3 py-3 font-mono text-[10px]">{item.request_no}</td><td className="px-3 py-3 font-semibold text-white">{item.subject}</td><td className="px-3 py-3">{item.requester_name}<p className="text-[9px] text-slate-500">{item.requester_role}</p></td><td className="px-3 py-3">{item.type} · {item.category}</td><td className="px-3 py-3">{item.priority}</td><td className="px-3 py-3">{item.status}</td><td className="px-3 py-3 text-slate-400">{formatTime(item.updated_at||item.created_at)}</td></tr>)}{!reports.length&&<tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No client reports have been submitted.</td></tr>}</tbody></table></div></section>
    <p className="text-[10px] text-slate-500">Diagnostics are read-only. Unknown sync statuses are not classified as success or failure. Failure and conflict detail feeds are limited to the latest 50 records each. All returned data is scoped to the selected school and access is revalidated by the server.</p>
  </div>;
};

interface DeveloperClientMonitoringWorkspaceProps { institutionId: string; }
const DeveloperClientMonitoringWorkspace: React.FC<DeveloperClientMonitoringWorkspaceProps> = ({ institutionId }) => {
  const [data,setData]=useState<any>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [updatedAt,setUpdatedAt]=useState('');
  const load=useCallback(async(silent=false)=>{
    if(!silent)setLoading(true);
    setError('');
    try{
      const response=await apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/monitoring`,45000);
      if(response.status!==200||!response.data?.success)throw new Error(response.error||'Client monitoring could not be loaded.');
      setData(response.data);
      setUpdatedAt(response.data.generatedAt||new Date().toISOString());
    }catch(err:any){setError(err?.message||'Client monitoring could not be loaded.');}
    finally{if(!silent)setLoading(false);}
  },[institutionId]);
  useEffect(()=>{void load();const timer=window.setInterval(()=>void load(true),30000);return()=>window.clearInterval(timer);},[load]);
  const staff=Array.isArray(data?.staff)?data.staff:[];
  const accounts=Array.isArray(data?.accounts)?data.accounts:[];
  const activity=Array.isArray(data?.activity)?data.activity:[];
  const sync=Array.isArray(data?.syncOperations)?data.syncOperations:[];
  const summary=data?.summary||{};
  const chart=Array.from({length:12},(_,index)=>{
    const start=Date.now()-(12-index)*2*60*60*1000;
    const end=start+2*60*60*1000;
    const count=sync.filter((item:any)=>{const time=item.processed_at?new Date(item.processed_at).getTime():0;return time>=start&&time<end;}).length;
    return {label:new Date(start).toLocaleTimeString([], {hour:'numeric'}),count};
  });
  const maxCount=Math.max(1,...chart.map(item=>item.count));
  const presence=(value:string)=>value==='ONLINE'?'border-emerald-400/20 bg-emerald-400/10 text-emerald-200':value==='ACCOUNT_ACTIVE'?'border-amber-400/20 bg-amber-400/10 text-amber-200':'border-slate-700 bg-slate-800 text-slate-400';
  if(loading&&!data)return <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-8 text-center text-xs text-slate-400">Loading client and staff activity from PostgreSQL…</div>;
  return <div className="mt-6 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-white">Live client operations</h3><p className="mt-1 text-[10px] text-slate-400">Refreshes every 30 seconds · Last updated {updatedAt?new Date(updatedAt).toLocaleTimeString():'—'}</p></div><button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-[10px] font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"><RefreshCw className={`h-3.5 w-3.5 ${loading?'animate-spin':''}`}/>Refresh now</button></div>
    {error&&<p role="alert" className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[{label:'Client connectivity',value:data?.client?.connectivity_status||'UNKNOWN',hint:data?.client?.last_sync_at?new Date(data.client.last_sync_at).toLocaleString():'No successful sync yet',tone:data?.client?.connectivity_status==='ONLINE'?'text-emerald-200':'text-amber-200'},
        {label:'Staff online',value:summary.onlineStaff??0,hint:`of ${summary.totalStaff??staff.length} staff records`,tone:'text-emerald-200'},
        {label:'Staff accounts active',value:summary.activeStaffAccounts??0,hint:'Enabled account; no recent sync confirmation',tone:'text-amber-200'},
        {label:'Offline staff',value:summary.offlineStaff??0,hint:'Inactive or no recent sync',tone:'text-slate-200'},
        {label:'Active login sessions',value:summary.activeSessions??0,hint:'Non-revoked, unexpired sessions',tone:'text-sky-200'},
        {label:'Accounts online',value:summary.onlineAccounts??0,hint:`of ${summary.totalAccounts??accounts.length} accounts`,tone:'text-emerald-200'},
        {label:'Sync operations · 24h',value:summary.syncOperations24h??0,hint:'Successfully processed operations',tone:'text-violet-200'}].map(item=><article key={item.label} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><p className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">{item.label}</p><p className={`mt-2 text-2xl font-black tabular-nums ${item.tone}`}>{item.value}</p><p className="mt-1 truncate text-[10px] text-slate-500">{item.hint}</p></article>)}
    </div>
    <section className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-xs font-bold text-white">Sync activity · last 24 hours</h4><p className="mt-1 text-[10px] text-slate-500">Two-hour buckets from the latest 100 recorded sync operations</p></div><span className="text-[10px] text-slate-400">{sync.length} recent operations loaded</span></div>
      <div className="mt-5 grid h-36 grid-cols-12 items-end gap-2 border-b border-l border-slate-800 px-2 pb-2 pt-3">
        {chart.map((item,index)=><div key={index} className="flex h-full min-w-0 flex-col items-center justify-end gap-1"><span className="text-[9px] tabular-nums text-slate-500">{item.count||''}</span><div title={`${item.count} operations`} className="w-full rounded-t bg-sky-500/80" style={{height:`${Math.max(item.count?5:1,item.count/maxCount*82)}%`}}/><span className="mt-1 text-[8px] text-slate-500">{item.label}</span></div>)}
      </div>
    </section>
    <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70">
      <div className="border-b border-slate-800 px-4 py-3"><h4 className="text-xs font-bold text-white">Staff directory · live activity</h4><p className="mt-1 text-[10px] text-slate-500">Presence is based on each linked staff account's latest successful sync.</p></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-xs"><thead className="bg-slate-900 text-[9px] uppercase tracking-wider text-slate-500"><tr>{['Staff member','Role / department','Account','Presence','Last login','Last activity','Sessions'].map(label=><th key={label} className="px-3 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-800">{staff.map((member:any)=><tr key={member.id} className="text-slate-300"><td className="px-3 py-3"><p className="font-semibold text-white">{member.name}</p><p className="mt-1 text-[10px] text-slate-500">{member.emp_id||member.id}</p></td><td className="px-3 py-3">{member.designation||member.role||'—'}<p className="mt-1 text-[10px] text-slate-500">{member.department||'—'}</p></td><td className="px-3 py-3">{member.username||'No linked login'}<p className="mt-1 text-[10px] text-slate-500">{member.account_status||'No account'}</p></td><td className="px-3 py-3"><span className={`rounded-full border px-2 py-1 text-[9px] font-bold ${presence(member.presence_status)}`}>{member.presence_status==='ACCOUNT_ACTIVE'?'ACTIVE ACCOUNT':member.presence_status||'OFFLINE'}</span></td><td className="px-3 py-3 text-[10px] text-slate-400">{member.last_login_at?new Date(member.last_login_at).toLocaleString():'Never'}</td><td className="px-3 py-3 text-[10px] text-slate-400">{member.last_activity_at?new Date(member.last_activity_at).toLocaleString():'No sync'}</td><td className="px-3 py-3 tabular-nums">{member.active_sessions??0}</td></tr>)}{!staff.length&&<tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No staff records found for this client.</td></tr>}</tbody></table></div>
    </section>
    <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70">
      <div className="border-b border-slate-800 px-4 py-3"><h4 className="text-xs font-bold text-white">All school accounts</h4><p className="mt-1 text-[10px] text-slate-500">Principal, school admin, teachers and other provisioned accounts with login and activity details.</p></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="bg-slate-900 text-[9px] uppercase tracking-wider text-slate-500"><tr>{['User','Role','Account status','Presence','Last login','Last activity','Sessions'].map(label=><th key={label} className="px-3 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-800">{accounts.map((account:any)=><tr key={account.id} className="text-slate-300"><td className="px-3 py-3"><p className="font-semibold text-white">{account.full_name||account.username||account.id}</p><p className="mt-1 text-[10px] text-slate-500">{account.email||account.username||'—'}</p></td><td className="px-3 py-3">{account.role||'—'}<p className="mt-1 text-[10px] text-slate-500">{account.designation||''}</p></td><td className="px-3 py-3">{account.status||'Unknown'}{account.is_active===false?<span className="ml-2 text-rose-300">Disabled</span>:''}</td><td className="px-3 py-3"><span className={`rounded-full border px-2 py-1 text-[9px] font-bold ${presence(account.presence_status)}`}>{account.presence_status==='ACCOUNT_ACTIVE'?'ACTIVE ACCOUNT':account.presence_status||'OFFLINE'}</span></td><td className="px-3 py-3 text-[10px] text-slate-400">{account.last_login_at?new Date(account.last_login_at).toLocaleString():'Never'}</td><td className="px-3 py-3 text-[10px] text-slate-400">{account.last_activity_at?new Date(account.last_activity_at).toLocaleString():'No sync'}</td><td className="px-3 py-3 tabular-nums">{account.active_sessions??0}</td></tr>)}{!accounts.length&&<tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No user accounts found for this client.</td></tr>}</tbody></table></div>
    </section>
    <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70">
      <div className="border-b border-slate-800 px-4 py-3"><h4 className="text-xs font-bold text-white">Recent user activity timeline</h4><p className="mt-1 text-[10px] text-slate-500">Latest login and account audit events for this institution.</p></div>
      <div className="divide-y divide-slate-800">{activity.slice(0,40).map((event:any)=><article key={event.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"><div className="min-w-0"><p className="text-xs font-semibold text-slate-200">{event.actor_name||event.user_id||'User'} <span className="font-normal text-slate-500">· {event.event_type}</span></p><p className="mt-1 text-[10px] text-slate-500">{event.actor_role||'Role unavailable'}{event.details?.platform?' · '+event.details.platform:''}</p></div><time className="shrink-0 text-[10px] text-slate-500">{event.timestamp?new Date(event.timestamp).toLocaleString():'—'}</time></article>)}{!activity.length&&<p className="px-4 py-8 text-center text-xs text-slate-500">No audit activity has been recorded yet.</p>}</div>
    </section>
    <p className="text-[10px] leading-5 text-slate-500">Online means a successful sync by that account within five minutes. Active account and active session counts are shown separately and are not represented as proof of live presence. Sensitive tokens, passwords, student payloads and biometric data are never displayed.</p>
  </div>;
};


interface DeveloperClientDataWorkspaceProps { institutionId: string; permissions: Permission[]; }
const parseCsvRows = (input: string): Record<string,string>[] => {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i=0;i<input.length;i++) {
    const ch=input[i];
    if (ch === '"' && quoted && input[i+1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) { row.push(cell); cell=''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && input[i+1] === '\n') i++;
      row.push(cell); if (row.some(value=>value.trim())) rows.push(row); row=[]; cell='';
    } else cell += ch;
  }
  row.push(cell); if (row.some(value=>value.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const headers=rows[0].map(value=>value.trim().toLowerCase());
  return rows.slice(1).map(values=>Object.fromEntries(headers.map((header,index)=>[header,(values[index]||'').trim()])));
};
const downloadTextFile = (filename: string, content: string, mime='text/csv;charset=utf-8') => {
  const blob=new Blob([content],{type:mime});
  const url=URL.createObjectURL(blob);  const anchor=document.createElement('a'); anchor.href=url; anchor.download=filename; anchor.click();
  URL.revokeObjectURL(url);};
const DeveloperClientDataWorkspace: React.FC<DeveloperClientDataWorkspaceProps> = ({ institutionId, permissions }) => {
  const [summary,setSummary]=useState<any>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState('');
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [dataset,setDataset]=useState<'students'|'staff'>('students');
  const canStudents=permissions.includes('client.students.view');
  const canStaff=permissions.includes('client.staff.view');
  const canExport=permissions.includes('client.data.export');
  const canImport=permissions.includes('client.data.import');
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try {
      const response=await apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/data-summary`,45000);
      if(response.status!==200||!response.data?.success) throw new Error(response.error||'Data summary unavailable.');
      setSummary(response.data.summary||{});
    } catch(err:any){setError(err?.message||'Data summary unavailable.');setSummary(null);}
    finally{setLoading(false);}
  },[institutionId]);
  useEffect(()=>{void load();},[load]);
  const exportData=async(kind:'students'|'staff')=>{
    setBusy('export-'+kind);setError('');setMessage('');
    try{
      const response=await apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/data-export/${kind}`,60000);
      if(response.status!==200||!response.data?.success) throw new Error(response.error||'Export failed.');
      downloadTextFile(response.data.filename,response.data.csv);
      setMessage(`Exported ${response.data.rowCount} ${kind} records.`);
    }catch(err:any){setError(err?.message||'Export failed.');}
    finally{setBusy('');}
  };
  const importFile=async(file?:File)=>{
    if(!file)return;
    setBusy('import');setError('');setMessage('');
    try{
      const text=await file.text();
      const records=parseCsvRows(text);
      if(!records.length) throw new Error('CSV is empty or has no header/data rows.');
      const response=await apiClient.post<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/data-import/${dataset}`,{records});
      if(response.status!==200||!response.data?.success) throw new Error(response.error||'Import failed.');
      setMessage(`Import complete: ${response.data.imported} added, ${response.data.skipped} duplicates skipped.`);      await load();
    }catch(err:any){setError(err?.message||'Import failed.');}
    finally{setBusy('');}
  };
  const template=dataset==='students'
    ? 'admission_no,roll_no,first_name,last_name,class_grade,section,gender,dob,blood_group,parent_name,parent_phone,parent_email,father_name,father_phone,mother_name,mother_phone,emergency_contact,address,commute_type,status'
    : 'emp_id,name,role,designation,department,phone,email,qualification,joining_date,status';
  return <div className="mt-6 space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-bold">Institution data centre</h3><p className="mt-1 text-[11px] text-slate-400">Full tenant table inventory, live counts and controlled student/staff CSV operations for this school.</p></div><button onClick={()=>void load()} className="rounded-lg border border-slate-700 px-3 py-2 text-[11px] hover:bg-slate-800">Refresh counts</button></div>
    {loading?<p className="text-xs text-slate-400">Loading institution counts…</p>:error&&!summary?<p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>:<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {canStudents&&<div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><div className="flex items-center gap-2 text-sky-300"><Users className="h-4 w-4"/><span className="text-xs font-semibold">Students</span></div><p className="mt-3 text-2xl font-black">{summary?.students??'—'}</p><p className="text-[10px] text-slate-500">{summary?.active_students??'—'} active</p></div>}
      {canStaff&&<div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><div className="flex items-center gap-2 text-violet-300"><UserRound className="h-4 w-4"/><span className="text-xs font-semibold">Staff</span></div><p className="mt-3 text-2xl font-black">{summary?.staff??'—'}</p><p className="text-[10px] text-slate-500">{summary?.active_staff??'—'} active</p></div>}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><div className="flex items-center gap-2 text-emerald-300"><Database className="h-4 w-4"/><span className="text-xs font-semibold">Classes / accounts</span></div><p className="mt-3 text-2xl font-black">{summary?.classes??'—'} / {summary?.accounts??'—'}</p></div>
    </div>}
    {summary?.tableCounts?.length>0&&<div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><div className="mb-3 flex items-center justify-between"><div><h4 className="text-xs font-bold">Complete client data inventory</h4><p className="mt-1 text-[10px] text-slate-500">Live counts for every tenant-scoped database table. Sensitive field values are not exposed in this inventory.</p></div><span className="text-[10px] text-slate-500">{summary.tableCounts.length} tables</span></div><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{summary.tableCounts.map((item:any)=><div key={item.table} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 px-3 py-2"><span className="truncate font-mono text-[10px] text-slate-400">{item.table}</span><span className="text-xs font-bold tabular-nums">{Number(item.count).toLocaleString('en-IN')}</span></div>)}</div></div>}
    {canExport&&<div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><h4 className="text-xs font-bold">Export data</h4><p className="mt-1 text-[10px] text-slate-500">CSV export is audited and restricted to the selected institution. Sensitive credentials and biometric templates are excluded.</p><div className="mt-3 flex flex-wrap gap-2">{canStudents&&<button disabled={!!busy} onClick={()=>void exportData('students')} className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-[11px] font-bold disabled:opacity-50"><Download className="h-3.5 w-3.5"/>{busy==='export-students'?'Exporting…':'Export students CSV'}</button>}{canStaff&&<button disabled={!!busy} onClick={()=>void exportData('staff')} className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-3 py-2 text-[11px] font-bold disabled:opacity-50"><Download className="h-3.5 w-3.5"/>{busy==='export-staff'?'Exporting…':'Export staff CSV'}</button>}</div></div>}
    {canImport&&<div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><h4 className="text-xs font-bold">Import data</h4><p className="mt-1 text-[10px] text-slate-500">Only student and staff CSV templates are supported. Imports are limited to 500 rows per batch; duplicate admission/employee IDs are skipped, not overwritten.</p><div className="mt-3 flex flex-wrap items-center gap-2"><select value={dataset} onChange={event=>setDataset(event.target.value as 'students'|'staff')} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-[11px]"><option value="students">Students</option><option value="staff">Staff</option></select><button onClick={()=>downloadTextFile(`TEQVERSE_${dataset}_import_template.csv`,template)} className="rounded-lg border border-slate-700 px-3 py-2 text-[11px]">Download template</button><label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-[11px] font-bold"><Upload className="h-3.5 w-3.5"/> {busy==='import'?'Importing…':'Choose CSV'}<input type="file" accept=".csv,text/csv" className="hidden" disabled={!!busy} onChange={event=>{void importFile(event.target.files?.[0]);event.currentTarget.value='';}}/></label></div></div>}
    {message&&<p role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-300">{message}</p>}
    {error&&summary&&<p role="alert" className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-3 text-xs text-rose-200">{error}</p>}
    {!canExport&&!canImport&&<p className="text-[11px] text-slate-500">Your current grant allows counts only. Ask the Platform Owner to grant import/export access if required.</p>}
  </div>;
};



interface DeveloperSchoolRoleWorkspaceProps { institutionId: string; permissions: Permission[]; }
interface SchoolRoleRecord { id: string; name: string; description?: string | null; is_system: boolean; is_active: boolean; permissions: any[] | string; }
interface SchoolUserRecord { id: string; username: string; full_name: string; role: string; role_id?: string | null; status?: string; is_active?: boolean; has_direct_permission_overrides: boolean; assigned_role_name?: string | null; }
const ERP_ACTIONS = ['view','create','edit','delete','approve','export','print'] as const;
const DeveloperSchoolRoleWorkspace: React.FC<DeveloperSchoolRoleWorkspaceProps> = ({ institutionId, permissions }) => {
  const [roles,setRoles]=useState<SchoolRoleRecord[]>([]);
  const [schoolUsers,setSchoolUsers]=useState<SchoolUserRecord[]>([]);
  const [userRoleDrafts,setUserRoleDrafts]=useState<Record<string,string>>({});
  const [inheritOverrides,setInheritOverrides]=useState<Record<string,boolean>>({});
  const [userSaveBusy,setUserSaveBusy]=useState<string>('');
  const [modules,setModules]=useState<string[]>([]);
  const [actions,setActions]=useState<string[]>([...ERP_ACTIONS]);
  const [selectedId,setSelectedId]=useState('');
  const [matrix,setMatrix]=useState<Record<string,Record<string,boolean>>>({});
  const [newRoleName,setNewRoleName]=useState('');
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const canManage=permissions.includes('client.roles.manage');
  const selectedRole=roles.find(role=>role.id===selectedId);
  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try{
      const response=await apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/roles`,45000);
      if(response.status!==200||!response.data?.success)throw new Error(response.error||'Role list unavailable.');
      const nextRoles=Array.isArray(response.data.roles)?response.data.roles:[];
      setRoles(nextRoles);
      setModules(Array.isArray(response.data.permissionCatalog?.modules)?response.data.permissionCatalog.modules:[]);
      setActions(Array.isArray(response.data.permissionCatalog?.actions)?response.data.permissionCatalog.actions:[...ERP_ACTIONS]);
      setSelectedId(current=>nextRoles.some((role:SchoolRoleRecord)=>role.id===current)?current:(nextRoles[0]?.id||''));
    }catch(err:any){setError(err?.message||'Role list unavailable.');}
    finally{setLoading(false);}
  },[institutionId]);
  useEffect(()=>{void load();},[load]);
  const loadUsers=useCallback(async()=>{
    try{
      const response=await apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/users`,45000);
      if(response.status!==200||!response.data?.success)throw new Error(response.error||'User assignments unavailable.');
      const nextUsers=Array.isArray(response.data.users)?response.data.users:[];
      setSchoolUsers(nextUsers);
      setUserRoleDrafts(current=>Object.fromEntries(nextUsers.map((user:SchoolUserRecord)=>[user.id,current[user.id]||user.role_id||''])));
      setInheritOverrides(current=>Object.fromEntries(nextUsers.map((user:SchoolUserRecord)=>[user.id,current[user.id]??false])));
    }catch(err:any){setError(err?.message||'User assignments unavailable.');}
  },[institutionId]);
  useEffect(()=>{void loadUsers();},[loadUsers]);
  useEffect(()=>{
    const role=roles.find(item=>item.id===selectedId);
    if(!role)return;
    let entries:any=role.permissions;
    if(typeof entries==='string'){try{entries=JSON.parse(entries);}catch{entries=[];}}
    const next:Record<string,Record<string,boolean>>={};
    for(const entry of Array.isArray(entries)?entries:[]){
      if(typeof entry==='string'){next[entry]={view:true};continue;}
      if(entry&&typeof entry==='object'&&entry.module){
        next[String(entry.module)]={};
        for(const action of actions)next[String(entry.module)][action]=entry[action]===true;
      }
    }
    setMatrix(next);
  },[selectedId,roles,actions]);
  const saveUserRole=async(user:SchoolUserRecord)=>{
    const roleId=userRoleDrafts[user.id]||'';
    if(!canManage||!roleId)return;
    setUserSaveBusy(user.id);setError('');setMessage('');
    try{
      const response=await apiClient.put<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/users/${encodeURIComponent(user.id)}/role`,{
        roleId,inheritRolePermissions:inheritOverrides[user.id]===true
      });
      if(response.status!==200||!response.data?.success)throw new Error(response.error||'User role assignment failed.');
      setMessage(`Assigned ${user.full_name} to ${response.data.user?.role||'selected role'}.`);      await loadUsers();
    }catch(err:any){setError(err?.message||'User role assignment failed.');}
    finally{setUserSaveBusy('');}
  };
  const toggle=(module:string,action:string,value:boolean)=>{
    setMatrix(current=>({...current,[module]:{...(current[module]||{}),[action]:value}}));
  };
  const serialize=()=>modules.map(module=>({module,...Object.fromEntries(actions.map(action=>[action,matrix[module]?.[action]===true]))})).filter(entry=>actions.some(action=>entry[action]===true));
  const save=async()=>{
    if(!canManage||!selectedRole)return;
    setSaving(true);setError('');setMessage('');
    try{
      const response=await apiClient.put<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/roles/${encodeURIComponent(selectedRole.id)}`,{permissions:serialize()});
      if(response.status!==200||!response.data?.success)throw new Error(response.error||'Role permission update failed.');
      setMessage(`Permissions saved for ${selectedRole.name}. Existing users will use the updated role permissions on their next authorized request.`);
      await load();
    }catch(err:any){setError(err?.message||'Role permission update failed.');}
    finally{setSaving(false);}
  };
  const create=async()=>{
    const name=newRoleName.trim();if(!name||!canManage)return;
    setSaving(true);setError('');setMessage('');
    try{
      const response=await apiClient.post<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/roles`,{name,description:'Custom role managed through TEQVERSE Developer Portal',permissions:[]});
      if(response.status!==201||!response.data?.success)throw new Error(response.error||'Role creation failed.');
      setNewRoleName('');setMessage(`Created custom role ${name}. Select it and configure permissions.`);
      await load();
      if(response.data.role?.id)setSelectedId(response.data.role.id);
    }catch(err:any){setError(err?.message||'Role creation failed.');}
    finally{setSaving(false);}
  };
  return <div className="mt-6 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-bold">School role permission matrix</h3><p className="mt-1 text-[11px] text-slate-400">Institution-scoped roles and module-level actions. Every change is checked against your active client grant and recorded in the Developer audit log.</p></div><button onClick={()=>void load()} disabled={loading} className="rounded-lg border border-slate-700 px-3 py-2 text-[11px]"><RefreshCw className="mr-1 inline h-3 w-3"/>Refresh roles</button></div>
    {loading?<p className="text-xs text-slate-400">Loading school roles…</p>:error&&!roles.length?<p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>:<>
      {canManage&&<div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3"><input value={newRoleName} onChange={event=>setNewRoleName(event.target.value)} placeholder="New custom role name" maxLength={128} className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"/><button onClick={()=>void create()} disabled={saving||!newRoleName.trim()} className="rounded-lg bg-violet-600 px-3 py-2 text-[11px] font-bold disabled:opacity-50">Create custom role</button></div>}
      <div className="flex flex-wrap items-center gap-2"><label className="text-[11px] text-slate-400">Select role</label><select value={selectedId} onChange={event=>setSelectedId(event.target.value)} className="min-w-[220px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs">{roles.map(role=><option key={role.id} value={role.id}>{role.name}{role.is_system?' · System':''}</option>)}</select>{selectedRole&&<span className="text-[10px] text-slate-500">{selectedRole.is_system?'System role · name protected':'Custom role'}</span>}</div>
      {selectedRole&&<div className="overflow-x-auto rounded-xl border border-slate-800"><table className="w-full min-w-[760px] text-left text-[11px]"><thead className="bg-slate-950 text-slate-400"><tr><th className="px-3 py-3">Module</th>{actions.map(action=><th key={action} className="px-2 py-3 text-center capitalize">{action}</th>)}</tr></thead><tbody className="divide-y divide-slate-800">{modules.map(module=><tr key={module} className="hover:bg-slate-800/30"><td className="px-3 py-2 font-semibold text-slate-200">{module}</td>{actions.map(action=><td key={action} className="px-2 py-2 text-center"><input type="checkbox" aria-label={module+' '+action} checked={matrix[module]?.[action]===true} disabled={!canManage||saving} onChange={event=>toggle(module,action,event.target.checked)}/></td>)}</tr>)}</tbody></table></div>}
      {!canManage&&<p className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-[11px] text-amber-200">Read-only role access. Ask the Platform Owner for client.roles.manage to edit this matrix.</p>}
      {canManage&&selectedRole&&<button onClick={()=>void save()} disabled={saving} className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold disabled:opacity-50">{saving?'Saving…':'Save role permissions'}</button>}
      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-xs font-bold">Assign school users to roles</h4><p className="mt-1 text-[10px] text-slate-400">User accounts and roles are restricted to this school. Choose whether the user should inherit the selected role's permission matrix.</p></div><button onClick={()=>void loadUsers()} className="rounded-lg border border-slate-700 px-3 py-2 text-[10px]">Refresh users</button></div>
        {!schoolUsers.length?<p className="text-[11px] text-slate-500">No school user accounts returned.</p>:<div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-[11px]"><thead className="text-slate-400"><tr><th className="px-2 py-2">User</th><th className="px-2 py-2">Current role</th><th className="px-2 py-2">Assign role</th><th className="px-2 py-2">Permission source</th><th className="px-2 py-2">Action</th></tr></thead><tbody className="divide-y divide-slate-800">{schoolUsers.map(user=><tr key={user.id}><td className="px-2 py-3"><p className="font-semibold text-slate-200">{user.full_name}</p><p className="text-[10px] text-slate-500">{user.username} · {user.status||'Unknown status'}</p></td><td className="px-2 py-3 text-slate-300">{user.assigned_role_name||user.role||'Unassigned'}</td><td className="px-2 py-3"><select value={userRoleDrafts[user.id]||''} disabled={!canManage||userSaveBusy===user.id} onChange={event=>setUserRoleDrafts(current=>({...current,[user.id]:event.target.value}))} className="min-w-[170px] rounded-lg border border-slate-700 bg-slate-900 px-2 py-2"><option value="">Select role…</option>{roles.map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</select></td><td className="px-2 py-3"><label className="flex items-center gap-2 text-[10px] text-slate-300"><input type="checkbox" checked={inheritOverrides[user.id]===true} disabled={!canManage||userSaveBusy===user.id} onChange={event=>setInheritOverrides(current=>({...current,[user.id]:event.target.checked}))}/>Clear direct overrides and use role permissions{user.has_direct_permission_overrides&&!inheritOverrides[user.id]&&<span className="text-amber-300">· Overrides preserved</span>}</label></td><td className="px-2 py-3"><button onClick={()=>void saveUserRole(user)} disabled={!canManage||!userRoleDrafts[user.id]||userSaveBusy===user.id} className="rounded-lg bg-sky-600 px-3 py-2 text-[10px] font-bold disabled:opacity-40">{userSaveBusy===user.id?'Saving…':'Save assignment'}</button></td></tr>)}</tbody></table></div>}
        {!canManage&&<p className="text-[10px] text-amber-200">Read-only: request client.roles.manage to change user assignments.</p>}
      </div>
      {!roles.length&&!loading&&<p className="text-xs text-slate-500">No roles found for this institution.</p>}
    </>}
    {message&&<p role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs text-emerald-300">{message}</p>}
    {error&&roles.length>0&&<p role="alert" className="rounded-lg bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
    <p className="text-[10px] leading-4 text-slate-500">Security: changes apply only to this institution. This console cannot grant Platform Owner or Developer identities school-level privileges. User assignments can explicitly clear direct permission overrides so the account inherits the selected institution role matrix.</p>
  </div>;
};


/* Developer finance workspace: quotations and payment records are auditable. */
const DeveloperClientFinanceWorkspace: React.FC<{ institutionId: string }> = ({ institutionId }) => {
  const [data,setData] = useState<any>({ quotations: [], payments: [] });
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [title,setTitle] = useState('TEQVERSE School ERP Subscription');
  const [amount,setAmount] = useState('0');  const [tax,setTax] = useState('0');
  const [discount,setDiscount] = useState('0');
  const [reference,setReference] = useState('');  const [paymentAmount,setPaymentAmount] = useState('');
  const base = `/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}`;
  const load = async () => {
    setLoading(true); setError('');
    try { const r=await apiClient.get<any>(`${base}/finance`,45000); if(r.status!==200 || !r.data?.success) throw new Error(r.error||'Finance data unavailable'); setData(r.data); }
    catch(e:any){setError(e?.message||'Finance data unavailable');} finally{setLoading(false);}
  };
  useEffect(()=>{void load();},[institutionId]);
  const createQuote = async () => {
    const sub=Number(amount), taxValue=Number(tax), discountValue=Number(discount), total=sub+taxValue-discountValue;
    if(!title.trim() || !Number.isFinite(total) || sub<=0 || taxValue<0 || discountValue<0 || total<0){setError('Enter a valid quotation amount, tax and discount.');return;}
    setSaving(true);setError('');
    try { const r=await apiClient.post<any>(`${base}/quotations`,{title,items:[{description:title,quantity:1,unitPrice:sub,amount:sub}],subtotal:sub,taxAmount:taxValue,discountAmount:discountValue,totalAmount:total,status:'DRAFT'}); if(r.status!==201||!r.data?.success) throw new Error(r.error||'Quotation could not be created'); setAmount('0'); await load(); }
    catch(e:any){setError(e?.message||'Quotation could not be created');} finally{setSaving(false);}
  };
  const downloadQuotation = (q:any) => {
    const pdf = new jsPDF();
    pdf.setFontSize(18); pdf.text('TEQVERSE Technologies',14,20);
    pdf.setFontSize(12); pdf.text('Client Quotation',14,30);
    pdf.setFontSize(10); pdf.text(`Quotation: ${q.quotation_no}`,14,40);
    pdf.text(`Title: ${q.title}`,14,47);
    pdf.text(`Date: ${new Date(q.created_at).toLocaleDateString()}`,14,54);
    pdf.text(`Status: ${q.status}`,14,61);
    pdf.text(`Subtotal: INR ${Number(q.subtotal).toFixed(2)}`,14,76);
    pdf.text(`Tax: INR ${Number(q.tax_amount).toFixed(2)}`,14,83);
    pdf.text(`Discount: INR ${Number(q.discount_amount).toFixed(2)}`,14,90);
    pdf.setFontSize(13); pdf.text(`Total: INR ${Number(q.total_amount).toFixed(2)}`,14,102);
    if(q.notes) { pdf.setFontSize(9); pdf.text(String(q.notes).slice(0,800),14,114,{maxWidth:180}); }
    pdf.save(`${q.quotation_no}.pdf`);
  };
  const markQuotationSent = async (q:any) => {
    setSaving(true);setError('');
    try { const r=await apiClient.put<any>(`${base}/quotations/${encodeURIComponent(q.id)}/status`,{status:'SENT'}); if(r.status!==200||!r.data?.success)throw new Error(r.error||'Could not update quotation status'); await load(); }
    catch(e:any){setError(e?.message||'Could not update quotation status');} finally{setSaving(false);}
  };
  const addPayment = async () => {
    const value=Number(paymentAmount);
    if(!reference.trim()||!Number.isFinite(value)||value<=0){setError('Enter a valid payment amount and transaction reference.');return;}
    setSaving(true);setError('');
    try { const r=await apiClient.post<any>(`${base}/payments`,{amount:value,transactionReference:reference.trim(),status:'PENDING',provider:'MANUAL_VERIFICATION',paymentMethod:'Manual verification'}); if(r.status!==201||!r.data?.success) throw new Error(r.error||'Payment record could not be saved'); setReference('');setPaymentAmount('');await load(); }
    catch(e:any){setError(e?.message||'Payment record could not be saved');} finally{setSaving(false);}
  };
  return <div className="mt-6 space-y-5">
    {error&&<div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
        <div className="flex items-center gap-2"><Receipt className="h-4 w-4 text-sky-300"/><h3 className="text-sm font-bold">Create client quotation</h3></div>
        <input value={title} onChange={e=>setTitle(e.target.value)} placeholder="Quotation title" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"/>
        <div className="grid grid-cols-3 gap-2"><label className="text-[10px] text-slate-400">Subtotal<input type="number" min="0" value={amount} onChange={e=>setAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs"/></label><label className="text-[10px] text-slate-400">Tax<input type="number" min="0" value={tax} onChange={e=>setTax(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs"/></label><label className="text-[10px] text-slate-400">Discount<input type="number" min="0" value={discount} onChange={e=>setDiscount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs"/></label></div>
        <button onClick={()=>void createQuote()} disabled={saving} className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold disabled:opacity-50">{saving?'Saving…':'Create quotation'}</button>
      </div>
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
        <div className="flex items-center gap-2"><Wallet className="h-4 w-4 text-emerald-300"/><h3 className="text-sm font-bold">Record payment for verification</h3></div>
        <input value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} type="number" min="0" placeholder="Amount (INR)" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"/>
        <input value={reference} onChange={e=>setReference(e.target.value)} placeholder="UPI / bank / gateway transaction reference" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"/>
        <button onClick={()=>void addPayment()} disabled={saving} className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-bold text-emerald-200 disabled:opacity-50">Save as pending verification</button>
        <p className="text-[10px] leading-4 text-slate-500">Payments are not marked received automatically. Verify against the actual provider or bank record.</p>
      </div>
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold">Quotation history</h3><button onClick={()=>void load()} className="text-[10px] text-sky-300">Refresh</button></div>{loading?'Loading…':(data.quotations||[]).length===0?<p className="text-xs text-slate-500">No quotations recorded.</p>:<div className="space-y-2">{data.quotations.map((q:any)=><div key={q.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 p-3"><div><p className="text-xs font-semibold">{q.quotation_no} · {q.title}</p><p className="mt-1 text-[10px] text-slate-500">{q.status} · {new Date(q.created_at).toLocaleDateString()}</p><p className="mt-1 text-xs font-bold">₹{Number(q.total_amount).toLocaleString('en-IN')}</p></div><div className="flex gap-2"><button onClick={()=>downloadQuotation(q)} className="rounded-md border border-slate-700 px-2 py-1.5 text-[10px]">Download PDF</button>{q.status==='DRAFT'&&<button disabled={saving} onClick={()=>void markQuotationSent(q)} className="rounded-md border border-sky-500/30 px-2 py-1.5 text-[10px] text-sky-200">Mark sent</button>}</div></div>)}</div>}</div>
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><h3 className="mb-3 text-sm font-bold">Payment history</h3>{loading?'Loading…':(data.payments||[]).length===0?<p className="text-xs text-slate-500">No payment records.</p>:<div className="space-y-2">{data.payments.map((p:any)=><div key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 p-3"><div className="min-w-0"><p className="truncate text-xs font-semibold">{p.transaction_reference}</p><p className="mt-1 text-[10px] text-slate-500">{p.status} · {p.provider||'Manual'} </p></div><p className="text-xs font-bold">₹{Number(p.amount).toLocaleString('en-IN')}</p></div>)}</div>}</div>
    </div>  </div>;
};

/* Backup panel: full and incremental runs, pre-change snapshot and verified restore. */
const DeveloperClientBackupWorkspace: React.FC<{ institutionId: string }> = ({ institutionId }) => {
  const [data,setData] = useState<any>({backups:[],schedule:{enabled:true,full_interval_hours:24,incremental_interval_minutes:60,retention_days:30}});
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const base=`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/backups`;
  const load=async()=>{setLoading(true);setError('');try{const r=await apiClient.get<any>(base,45000);if(r.status!==200||!r.data?.success)throw new Error(r.error||'Backup history unavailable');setData(r.data);}catch(e:any){setError(e?.message||'Backup history unavailable');}finally{setLoading(false);}};
  useEffect(()=>{void load();},[institutionId]);
  const run=async(backupType:string)=>{setBusy(true);setError('');try{const r=await apiClient.post<any>(`${base}/run`,{backupType});if(r.status!==201||!r.data?.success)throw new Error(r.error||r.data?.error||'Backup failed');await load();}catch(e:any){setError(e?.message||'Backup failed');}finally{setBusy(false);}};
  const saveSchedule=async()=>{setBusy(true);setError('');try{const r=await apiClient.put<any>(`${base}/schedule`,{enabled:data.schedule.enabled,fullIntervalHours:Number(data.schedule.full_interval_hours),incrementalIntervalMinutes:Number(data.schedule.incremental_interval_minutes),retentionDays:Number(data.schedule.retention_days)});if(r.status!==200||!r.data?.success)throw new Error(r.error||'Schedule save failed');await load();}catch(e:any){setError(e?.message||'Schedule save failed');}finally{setBusy(false);}};
  const restore=async(snapshotId:string)=>{if(!window.confirm('Restore missing records from this snapshot? A pre-restore snapshot will be created first. Existing records will not be overwritten.'))return;setBusy(true);setError('');try{const r=await apiClient.post<any>(`${base}/${encodeURIComponent(snapshotId)}/restore`,{confirm:true});if(r.status!==200||!r.data?.success)throw new Error(r.error||r.data?.error||'Restore failed');window.alert(`Restore completed. Missing rows restored: ${r.data.restoredRows}. Pre-restore snapshot: ${r.data.preRestoreSnapshot}`);await load();}catch(e:any){setError(e?.message||'Restore failed');}finally{setBusy(false);}};
  return <div className="mt-6 space-y-5">
    {error&&<div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><div className="flex items-center gap-2"><HardDrive className="h-4 w-4 text-sky-300"/><h3 className="text-sm font-bold">Backup operations</h3></div><p className="mt-2 text-xs text-slate-400">Encrypted tenant snapshots stored in Cloudflare R2. A pre-change snapshot is required before Developer-mediated school data mutations.</p><div className="mt-4 flex flex-wrap gap-2"><button disabled={busy} onClick={()=>void run('PRE_CHANGE')} className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-200 disabled:opacity-50">Pre-change snapshot</button><button disabled={busy} onClick={()=>void run('FULL')} className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-bold disabled:opacity-50">Run full backup</button><button disabled={busy} onClick={()=>void run('INCREMENTAL')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold disabled:opacity-50">Run incremental</button><button disabled={busy} onClick={()=>void load()} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">Refresh</button></div></div>
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><div className="mb-3 flex items-center gap-2"><CalendarClock className="h-4 w-4 text-sky-300"/><h3 className="text-sm font-bold">Automatic backup schedule</h3></div><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={Boolean(data.schedule.enabled)} onChange={e=>setData((old:any)=>({...old,schedule:{...old.schedule,enabled:e.target.checked}}))}/> Enable automatic backups</label><div className="mt-3 grid gap-3 sm:grid-cols-3"><label className="text-[10px] text-slate-400">Full backup interval (hours)<input type="number" min="1" max="168" value={data.schedule.full_interval_hours} onChange={e=>setData((old:any)=>({...old,schedule:{...old.schedule,full_interval_hours:e.target.value}}))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs"/></label><label className="text-[10px] text-slate-400">Incremental interval (minutes)<input type="number" min="15" max="1440" value={data.schedule.incremental_interval_minutes} onChange={e=>setData((old:any)=>({...old,schedule:{...old.schedule,incremental_interval_minutes:e.target.value}}))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs"/></label><label className="text-[10px] text-slate-400">Retention (days)<input type="number" min="7" max="365" value={data.schedule.retention_days} onChange={e=>setData((old:any)=>({...old,schedule:{...old.schedule,retention_days:e.target.value}}))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-xs"/></label></div><button disabled={busy} onClick={()=>void saveSchedule()} className="mt-3 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-bold text-sky-200 disabled:opacity-50">Save schedule</button></div>
    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"><h3 className="mb-3 text-sm font-bold">Backup history & recovery</h3>{loading?'Loading backup history…':(data.backups||[]).length===0?<p className="text-xs text-slate-500">No backups yet. Configure Cloudflare R2 and encryption key before the first run.</p>:<div className="space-y-2">{data.backups.map((b:any)=><div key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 p-3"><div className="min-w-0"><p className="text-xs font-semibold">{b.backup_type} · {b.snapshot_id}</p><p className="mt-1 text-[10px] text-slate-500">{new Date(b.created_at).toLocaleString()} · {b.table_count} tables · {b.record_count} records · {(Number(b.size_bytes)/1024/1024).toFixed(2)} MB</p><p className="mt-1 break-all font-mono text-[9px] text-slate-600">SHA-256 {b.sha256}</p></div><button disabled={busy||b.status!=='COMPLETED'||String(b.backup_type).toUpperCase()==='INCREMENTAL'} title={String(b.backup_type).toUpperCase()==='INCREMENTAL'?'Incremental snapshots require their full base snapshot and cannot be restored alone':'Restore missing rows from this snapshot'} onClick={()=>void restore(b.snapshot_id)} className="rounded-lg border border-amber-500/30 px-3 py-2 text-[10px] font-bold text-amber-200 disabled:opacity-40">{String(b.backup_type).toUpperCase()==='INCREMENTAL'?'Incremental · restore full':'Restore missing rows'}</button></div>)}</div>}</div>
  </div>;
};

type AdminArea = 'profile' | 'academics' | 'attendance' | 'fees' | 'documents' | 'meetings' | 'transport' | 'subscription' | 'audit';
const ADMIN_AREAS: Array<{id:AdminArea;label:string}> = [
  {id:'profile',label:'School profile'},{id:'academics',label:'Classes & academics'},
  {id:'attendance',label:'Attendance'},{id:'fees',label:'Fees & collections'},
  {id:'documents',label:'Documents'},{id:'meetings',label:'Meetings'},
  {id:'transport',label:'Transport'},{id:'subscription',label:'Subscription'},
  {id:'audit',label:'Audit logs'}
];
const DeveloperClientAdministrationWorkspace: React.FC<{institutionId:string;initialArea?:AdminArea}> = ({institutionId,initialArea='profile'}) => {
  const [area,setArea]=useState<AdminArea>(initialArea);
  const [profile,setProfile]=useState<Record<string,any>>({});
  const [rows,setRows]=useState<Record<string,any>[]>([]);
  const [tables,setTables]=useState<string[]>([]);
  const [summary,setSummary]=useState<Record<string,any>|null>(null);
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [subPlan,setSubPlan]=useState('ENTERPRISE');
  const [subStatus,setSubStatus]=useState('TRIAL');
  const [subExpires,setSubExpires]=useState('');
  const [newClassName,setNewClassName]=useState('');
  const [newClassGrade,setNewClassGrade]=useState('1');
  const [newClassRoom,setNewClassRoom]=useState('');
  const load=useCallback(async(next:AdminArea=area)=>{
    setLoading(true);setError('');setNotice('');
    try{
      if(next==='profile'){
        const r=await apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/profile`,45000);
        if(r.status!==200||!r.data?.success)throw new Error(r.error||'School profile unavailable');
        setProfile(r.data.profile||{});setRows([]);setTables([]);setSummary(null);
      }else if(next==='subscription'){
        const r=await apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/subscription`,45000);
        if(r.status!==200||!r.data?.success)throw new Error(r.error||'Subscription unavailable');
        setRows(r.data.subscription?[r.data.subscription]:[]);setTables(['teqverse_institution_licenses']);setSummary(null);if(r.data.subscription){setSubPlan(r.data.subscription.plan||'ENTERPRISE');setSubStatus(r.data.subscription.status||'TRIAL');setSubExpires(r.data.subscription.expires_at?String(r.data.subscription.expires_at).slice(0,10):'');}
      }else{
        const r=await apiClient.get<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/operations/${next}`,45000);
        if(r.status!==200||!r.data?.success)throw new Error(r.error||'Client records unavailable');
        setRows(Array.isArray(r.data.rows)?r.data.rows:[]);setTables(Array.isArray(r.data.tables)?r.data.tables:[]);setSummary(r.data.summary||null);
      }
    }catch(e:any){setError(e?.message||'Unable to load client administration data');setRows([]);setTables([]);}
    finally{setLoading(false);}
  },[institutionId,area]);
  useEffect(()=>{void load(area);},[area,institutionId]);
  const saveProfile=async()=>{
    setSaving(true);setError('');setNotice('');
    try{
      const fields=['name','affiliation_no','board','academic_year','email','phone','address','city','state','country','primary_color'];
      const payload:Record<string,string>=Object.fromEntries(fields.map(key=>[key,String(profile[key]??'')]));
      const r=await apiClient.patch<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/profile`,payload);
      if(r.status!==200||!r.data?.success)throw new Error(r.error||'School profile update failed');
      setProfile(r.data.profile||profile);setNotice('School profile saved. A pre-change backup was created and the update was audited.');
    }catch(e:any){setError(e?.message||'Profile update failed');}
    finally{setSaving(false);}
  };
  const saveSubscription=async()=>{
    setSaving(true);setError('');setNotice('');
    try{
      const r=await apiClient.patch<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/subscription`,{plan:subPlan,status:subStatus,expiresAt:subExpires?new Date(subExpires+'T23:59:59').toISOString():null});
      if(r.status!==200||!r.data?.success)throw new Error(r.error||'Subscription update failed');
      setNotice('Subscription updated. A pre-change backup was created and the action was audited.');
      await load('subscription');
    }catch(e:any){setError(e?.message||'Subscription update failed');}
    finally{setSaving(false);}
  };
  const createClass=async()=>{
    if(!newClassName.trim()){setError('Enter a class name');return;}
    setSaving(true);setError('');setNotice('');
    try{
      const r=await apiClient.post<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/classes`,{name:newClassName.trim(),gradeLevel:Number(newClassGrade),roomNumber:newClassRoom,sections:['A']});
      if(r.status!==201||!r.data?.success)throw new Error(r.error||'Class creation failed');
      setNewClassName('');setNewClassRoom('');setNotice('Class created. Pre-change snapshot and audit record were saved.');
      await load('academics');
    }catch(e:any){setError(e?.message||'Class creation failed');}
    finally{setSaving(false);}
  };
  const markAttendance=async(row:Record<string,any>,status:string)=>{
    setSaving(true);setError('');setNotice('');
    try{
      const r=await apiClient.patch<any>(`/api/developer-crm/me/clients/${encodeURIComponent(institutionId)}/attendance/${encodeURIComponent(String(row.id))}`,{status,remarks:String(row.remarks||'')});
      if(r.status!==200||!r.data?.success)throw new Error(r.error||'Attendance update failed');
      setNotice('Attendance updated with a pre-change backup and audit record.');
      await load('attendance');
    }catch(e:any){setError(e?.message||'Attendance update failed');}
    finally{setSaving(false);}
  };
  const visibleRows=rows.slice(0,200);
  return <div className="mt-6 space-y-4">
    <div className="flex flex-wrap gap-2">{ADMIN_AREAS.map(item=><button key={item.id} onClick={()=>setArea(item.id)} className={`rounded-lg border px-3 py-2 text-[11px] font-semibold ${area===item.id?'border-sky-500/40 bg-sky-500/10 text-sky-200':'border-slate-700 text-slate-400 hover:bg-slate-800'}`}>{item.label}</button>)}<button onClick={()=>void load(area)} className="rounded-lg border border-slate-700 px-3 py-2 text-[11px] text-slate-300">Refresh</button></div>
    {error&&<div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</div>}
    {notice&&<div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">{notice}</div>}
    {loading?<div className="rounded-xl border border-slate-800 bg-slate-950/70 p-8 text-center text-xs text-slate-400">Loading {area}…</div>:area==='profile'?<div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
      <div className="mb-4"><h3 className="text-sm font-bold">Institution profile & configuration</h3><p className="mt-1 text-[11px] text-slate-500">Only approved public institution fields are editable here. Credentials, secrets and authentication configuration are not exposed.</p></div>
      <div className="grid gap-3 sm:grid-cols-2">{[['name','School name'],['affiliation_no','Affiliation number'],['board','Board'],['academic_year','Academic year'],['email','Contact email'],['phone','Contact phone'],['address','Address'],['city','City'],['state','State'],['country','Country'],['primary_color','Brand primary color']].map(([key,label])=><label key={key} className="text-[10px] text-slate-400">{label}<input value={String(profile[key]??'')} onChange={e=>setProfile(old=>({...old,[key]:e.target.value}))} maxLength={key==='address'?4000:256} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-sky-500"/></label>)}</div>
      <button disabled={saving} onClick={()=>void saveProfile()} className="mt-4 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">{saving?'Saving…':'Save institution profile'}</button>
    </div>:<div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold">{ADMIN_AREAS.find(item=>item.id===area)?.label}</h3><p className="mt-1 text-[10px] text-slate-500">{area==='subscription'?'Edit the school subscription expiry date. This does not change your own Developer access grant.':'Tenant-scoped records · maximum 200 rows per table · sensitive fields excluded'}</p></div><span className="rounded-full border border-slate-700 px-2 py-1 text-[10px] text-slate-400">{tables.length} table(s) · {rows.length} row(s)</span></div>
      {summary&&<div className="mt-3 grid gap-2 sm:grid-cols-2"><div className="rounded-lg border border-slate-800 p-3"><p className="text-[10px] text-slate-500">Payment records</p><p className="mt-1 text-lg font-bold">{summary.payment_records??0}</p></div><div className="rounded-lg border border-slate-800 p-3"><p className="text-[10px] text-slate-500">Collected amount</p><p className="mt-1 text-lg font-bold">₹{Number(summary.collected_amount||0).toLocaleString('en-IN')}</p></div></div>}
      {area==='subscription'&&visibleRows.length>0&&<div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-[10px] text-slate-400">Plan<select value={subPlan} onChange={e=>setSubPlan(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"><option>BASIC</option><option>PRO</option><option>PREMIUM</option><option>ENTERPRISE</option></select></label>
        <label className="text-[10px] text-slate-400">Status<select value={subStatus} onChange={e=>setSubStatus(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"><option>TRIAL</option><option>ACTIVE</option><option>EXPIRED</option><option>SUSPENDED</option><option>REVOKED</option></select></label>
        <label className="text-[10px] text-slate-400">Expiry date<input type="date" value={subExpires} onChange={e=>setSubExpires(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"/></label>
        <div className="sm:col-span-3"><button disabled={saving} onClick={()=>void saveSubscription()} className="rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-bold disabled:opacity-50">{saving?'Saving…':'Save subscription & renewal'}</button><p className="mt-2 text-[10px] text-amber-300">Subscription changes are audited. Payment status is separate and cannot be marked received from this screen.</p></div>
      </div>}
      {area==='academics'&&<div className="mt-4 grid gap-2 rounded-lg border border-slate-800 p-3 sm:grid-cols-[2fr_1fr_1fr_auto]"><label className="text-[10px] text-slate-400">New class<input value={newClassName} onChange={e=>setNewClassName(e.target.value)} placeholder="Class 10 - A" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"/></label><label className="text-[10px] text-slate-400">Grade level<input type="number" min="0" max="20" value={newClassGrade} onChange={e=>setNewClassGrade(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"/></label><label className="text-[10px] text-slate-400">Room<input value={newClassRoom} onChange={e=>setNewClassRoom(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"/></label><button disabled={saving} onClick={()=>void createClass()} className="self-end rounded-lg bg-sky-600 px-3 py-2 text-xs font-bold disabled:opacity-50">Add class</button></div>}
            {tables.length>0&&<p className="mt-3 text-[10px] text-slate-500">Available data sources: {tables.join(', ')}</p>}
      {visibleRows.length===0&&area!=='subscription'?<p className="mt-4 text-xs text-slate-500">No records found in the available tables for this institution.</p>:<div className="mt-3 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-[10px]"><thead><tr className="border-b border-slate-800 text-slate-500"><th className="p-2">Source</th><th className="p-2">Record</th><th className="p-2">Details</th></tr></thead><tbody>{visibleRows.map((row,index)=>{const entries=Object.entries(row).filter(([key])=>key!=='_table');const identity=String(row.name||row.title||row.id||row.request_no||row.admission_no||row.transaction_reference||`Record ${index+1}`);return <tr key={String(row.id||index)} className="border-b border-slate-800/70 align-top"><td className="p-2 font-mono text-slate-500">{row._table||tables[0]||area}</td><td className="p-2 font-semibold text-slate-200">{identity}</td><td className="max-w-[520px] p-2 text-slate-400"><div className="flex flex-wrap gap-1">{entries.filter(([key])=>!['id','institution_id'].includes(key)).slice(0,8).map(([key,value])=><span key={key} className="rounded bg-slate-800 px-2 py-1">{key}: {typeof value==='object'?JSON.stringify(value):String(value??'—').slice(0,120)}</span>)}</div></td><td className="p-2">{area==='attendance'&&row.id&&<button disabled={saving} onClick={()=>void markAttendance(row,String(row.status||'').toUpperCase()==='PRESENT'?'ABSENT':'PRESENT')} className="rounded-md border border-sky-500/30 px-2 py-1 text-[9px] text-sky-200 disabled:opacity-40">{String(row.status||'').toUpperCase()==='PRESENT'?'Mark absent':'Mark present'}</button>}</td></tr>})}</tbody></table></div>}
      {area==='attendance'&&<p className="mt-3 text-[10px] text-amber-300">Attendance changes are tenant-scoped, backed up before mutation and audited. Use the action beside a record to toggle Present/Absent.</p>}
      {area==='documents'&&<p className="mt-3 text-[10px] text-amber-300">Document metadata is shown only. File contents, private storage paths and signed download credentials are not exposed in this dashboard.</p>}
      {area==='audit'&&<p className="mt-3 text-[10px] text-slate-500">Audit history is read-only and access is recorded.</p>}
    </div>}
  </div>;
};