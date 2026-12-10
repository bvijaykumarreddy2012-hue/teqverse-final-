import React, { useState, useEffect, useCallback } from 'react';
import {
  Wrench,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  UserCheck,
  DollarSign,
  History,
  RefreshCw,
  X,
  FileText
} from 'lucide-react';
import { SchoolStoreData } from '../types';
import { apiClient } from '../services/apiClient';

interface MaintenanceRequestItem {
  id: string;
  ticketNo: string;
  assetOrFacility: string;
  category: string;
  description: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  reportedByName: string;
  assignedStaffId: string | null;
  assignedStaffName: string | null;
  status: string;
  dueDate: string | null;
  resolutionNotes: string;
  estimatedCost: number;
  approvedCost: number | null;
  costApprovedBy: string | null;
  auditHistory: Array<{
    id: string;
    action: string;
    actorName: string;
    actorRole: string;
    note: string;
    timestamp: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

interface MaintenanceWorkspacePanelProps {
  store: SchoolStoreData;
}

const CATEGORIES = ['Electrical', 'Plumbing', 'Civil', 'IT & Lab', 'Furniture', 'HVAC', 'Safety', 'Transport Yard', 'Other'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
const STATUSES = ['Open', 'Assigned', 'In Progress', 'Pending Approval', 'Resolved', 'Closed', 'Cancelled'];

export const MaintenanceWorkspacePanel: React.FC<MaintenanceWorkspacePanelProps> = ({ store }) => {
  const [requests, setRequests] = useState<MaintenanceRequestItem[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    open: 0,
    assigned: 0,
    inProgress: 0,
    pendingApproval: 0,
    resolved: 0,
    highCritical: 0,
    totalApprovedCost: 0
  });
  const [permissions, setPermissions] = useState({ canManage: false, canApproveCost: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createForm, setCreateForm] = useState({
    assetOrFacility: '',
    category: 'Electrical',
    priority: 'Medium' as 'Low' | 'Medium' | 'High' | 'Critical',
    description: '',
    dueDate: '',
    estimatedCost: '0',
    assignedStaffId: ''
  });
  const [selectedRequest, setSelectedRequest] = useState<MaintenanceRequestItem | null>(null);
  const [statusUpdateValue, setStatusUpdateValue] = useState('In Progress');
  const [resolutionNotesInput, setResolutionNotesInput] = useState('');
  const [assignStaffId, setAssignStaffId] = useState('');
  const [approveCostAmount, setApproveCostAmount] = useState('');
  const [approveCostNote, setApproveCostNote] = useState('');

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (priorityFilter !== 'All') params.set('priority', priorityFilter);
      if (categoryFilter !== 'All') params.set('category', categoryFilter);
      if (searchTerm.trim()) params.set('search', searchTerm.trim());
      const res = await apiClient.get<any>(`/api/v1/maintenance?${params.toString()}`);
      if (res.status >= 200 && res.status < 300 && res.data) {
        setRequests(res.data.requests || []);
        if (res.data.summary) setSummary(res.data.summary);
        if (res.data.permissions) setPermissions(res.data.permissions);
      } else {
        setError(res.error || 'Unable to load maintenance requests.');
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load campus maintenance data.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, categoryFilter, searchTerm]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const staffMember = (store.staff || []).find(s => s.id === createForm.assignedStaffId);
      const res = await apiClient.post<any>('/api/v1/maintenance', {
        assetOrFacility: createForm.assetOrFacility.trim(),
        category: createForm.category,
        priority: createForm.priority,
        description: createForm.description.trim(),
        dueDate: createForm.dueDate || undefined,
        estimatedCost: Number(createForm.estimatedCost || 0),
        assignedStaffId: staffMember?.id || undefined,
        assignedStaffName: staffMember?.name || undefined
      });
      if (res.status < 200 || res.status >= 300 || res.data?.success === false) throw new Error(res.error || 'Failed to create request.');
      setIsCreateOpen(false);
      setCreateForm({
        assetOrFacility: '',
        category: 'Electrical',
        priority: 'Medium',
        description: '',
        dueDate: '',
        estimatedCost: '0',
        assignedStaffId: ''
      });
      showToast(`Maintenance ticket ${res.data?.request?.ticketNo || ''} created.`);
      await loadRequests();
    } catch (err: any) {
      setError(err?.message || 'Could not create maintenance request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAssignStaff = async () => {
    if (!selectedRequest || !assignStaffId) return;
    const staffMember = (store.staff || []).find(s => s.id === assignStaffId);
    if (!staffMember) return;
    setIsSubmitting(true);
    try {
      const res = await apiClient.post<any>(`/api/v1/maintenance/${selectedRequest.id}/assign`, {
        assignedStaffId: staffMember.id,
        assignedStaffName: staffMember.name
      });
      if (res.status < 200 || res.status >= 300 || res.data?.success === false) throw new Error(res.error || 'Assignment failed.');
      setSelectedRequest(res.data.request);
      showToast(`Assigned ${staffMember.name} to ${selectedRequest.ticketNo}.`);
      await loadRequests();
    } catch (err: any) {
      setError(err?.message || 'Staff assignment failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateStatus = async () => {
    if (!selectedRequest) return;
    setIsSubmitting(true);
    try {
      const res = await apiClient.post<any>(`/api/v1/maintenance/${selectedRequest.id}/status`, {
        status: statusUpdateValue,
        resolutionNotes: resolutionNotesInput
      });
      if (res.status < 200 || res.status >= 300 || res.data?.success === false) throw new Error(res.error || 'Status update failed.');
      setSelectedRequest(res.data.request);
      showToast(`Ticket ${selectedRequest.ticketNo} updated to ${statusUpdateValue}.`);
      await loadRequests();
    } catch (err: any) {
      setError(err?.message || 'Status update failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApproveCost = async () => {
    if (!selectedRequest) return;
    const cost = Number(approveCostAmount);
    if (!Number.isFinite(cost) || cost < 0) return;
    setIsSubmitting(true);
    try {
      const res = await apiClient.post<any>(`/api/v1/maintenance/${selectedRequest.id}/approve-cost`, {
        approvedCost: cost,
        note: approveCostNote
      });
      if (res.status < 200 || res.status >= 300 || res.data?.success === false) throw new Error(res.error || 'Cost approval failed.');
      setSelectedRequest(res.data.request);
      setApproveCostNote('');
      showToast(`Approved ₹${cost.toLocaleString()} for ${selectedRequest.ticketNo}.`);
      await loadRequests();
    } catch (err: any) {
      setError(err?.message || 'Cost approval failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const priorityBadge = (p: string) => {
    if (p === 'Critical') return 'bg-rose-500/15 text-rose-500 border-rose-500/30';
    if (p === 'High') return 'bg-amber-500/15 text-amber-500 border-amber-500/30';
    if (p === 'Medium') return 'bg-sky-500/15 text-sky-500 border-sky-500/30';
    return 'bg-slate-500/15 text-slate-400 border-slate-500/30';
  };

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Wrench className="w-5 h-5 text-sky-500" />
            <span>Facilities &amp; Campus Maintenance</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Track repair tickets, facility assets, staff assignments, resolution notes, cost approvals and complete audit history.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadRequests}
            className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-sky-600/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Maintenance Request</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[10px] font-bold uppercase text-slate-400">Open Tickets</div>
          <div className="text-2xl font-black text-amber-500 mt-1">{summary.open + summary.assigned}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[10px] font-bold uppercase text-slate-400">In Progress</div>
          <div className="text-2xl font-black text-sky-500 mt-1">{summary.inProgress}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[10px] font-bold uppercase text-slate-400">High / Critical Active</div>
          <div className="text-2xl font-black text-rose-500 mt-1">{summary.highCritical}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[10px] font-bold uppercase text-slate-400">Resolved / Closed</div>
          <div className="text-2xl font-black text-emerald-500 mt-1">{summary.resolved}</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="text-[10px] font-bold uppercase text-slate-400">Approved Expenditure</div>
          <div className="text-2xl font-black font-mono text-slate-900 dark:text-white mt-1">
            ₹{Number(summary.totalApprovedCost || 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-wrap items-center gap-3 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Search ticket no, facility, asset, reporter..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 outline-none"
          />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2">
          <option value="All">All Statuses</option>
          {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2">
          <option value="All">All Priorities</option>
          {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2">
          <option value="All">All Categories</option>
          {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {/* Requests Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">Loading maintenance tickets...</div>
        ) : requests.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Wrench className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-bold text-slate-700 dark:text-slate-200">No maintenance requests found</div>
            <p className="text-xs text-slate-500">Log a campus repair or asset maintenance ticket using the button above.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Ticket</th>
                  <th className="px-4 py-3">Asset / Facility</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Assigned Staff</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3 text-right">Est. / Approved Cost</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {requests.map(req => (
                  <tr key={req.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-mono font-bold text-sky-600 dark:text-sky-400">{req.ticketNo}</td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900 dark:text-white">{req.assetOrFacility}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-xs">{req.description}</div>
                    </td>
                    <td className="px-4 py-3">{req.category}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${priorityBadge(req.priority)}`}>
                        {req.priority}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{req.assignedStaffName || 'Unassigned'}</td>
                    <td className="px-4 py-3 text-slate-500">{req.dueDate || '—'}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      <div>₹{req.estimatedCost.toLocaleString()}</div>
                      {req.approvedCost !== null && (
                        <div className="text-[10px] text-emerald-500 font-bold">Approved: ₹{req.approvedCost.toLocaleString()}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                        {req.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRequest(req);
                          setStatusUpdateValue(req.status);
                          setResolutionNotesInput(req.resolutionNotes || '');
                          setAssignStaffId(req.assignedStaffId || '');
                          setApproveCostAmount(String(req.approvedCost ?? req.estimatedCost ?? 0));
                        }}
                        className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Request Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">New Maintenance Request</h3>
              <button type="button" onClick={() => setIsCreateOpen(false)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Asset / Facility Location *</label>
                <input
                  type="text"
                  required
                  value={createForm.assetOrFacility}
                  onChange={e => setCreateForm(f => ({ ...f, assetOrFacility: e.target.value }))}
                  placeholder="e.g. Science Block - Lab 2 Projector / Room 204 AC"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Category *</label>
                  <select
                    value={createForm.category}
                    onChange={e => setCreateForm(f => ({ ...f, category: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  >
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Priority *</label>
                  <select
                    value={createForm.priority}
                    onChange={e => setCreateForm(f => ({ ...f, priority: e.target.value as any }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  >
                    {PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold mb-1">Issue Description *</label>
                <textarea
                  required
                  rows={3}
                  minLength={5}
                  value={createForm.description}
                  onChange={e => setCreateForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="Describe the repair requirement, safety impact, and location details..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Target Due Date</label>
                  <input
                    type="date"
                    value={createForm.dueDate}
                    onChange={e => setCreateForm(f => ({ ...f, dueDate: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Estimated Cost (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={createForm.estimatedCost}
                    onChange={e => setCreateForm(f => ({ ...f, estimatedCost: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none font-mono"
                  />
                </div>
              </div>
              {permissions.canManage && (store.staff || []).length > 0 && (
                <div>
                  <label className="block font-bold mb-1">Assign Staff (Optional)</label>
                  <select
                    value={createForm.assignedStaffId}
                    onChange={e => setCreateForm(f => ({ ...f, assignedStaffId: e.target.value }))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 outline-none"
                  >
                    <option value="">Unassigned</option>
                    {(store.staff || []).map(s => (
                      <option key={s.id} value={s.id}>{s.name} ({s.designation || s.department})</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setIsCreateOpen(false)} className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer disabled:opacity-60">
                  {isSubmitting ? 'Submitting...' : 'Create Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ticket Detail / Workflow / Audit History Modal */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="font-mono font-bold text-sky-500">{selectedRequest.ticketNo}</div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{selectedRequest.assetOrFacility}</h3>
              </div>
              <button type="button" onClick={() => setSelectedRequest(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <div><strong>Category:</strong> {selectedRequest.category} · <strong>Priority:</strong> {selectedRequest.priority} · <strong>Status:</strong> {selectedRequest.status}</div>
              <div><strong>Reported By:</strong> {selectedRequest.reportedByName} · <strong>Assigned:</strong> {selectedRequest.assignedStaffName || 'Unassigned'}</div>
              <div className="pt-1 text-slate-600 dark:text-slate-300">{selectedRequest.description}</div>
            </div>

            {permissions.canManage && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <div className="space-y-2">
                  <div className="font-bold flex items-center gap-1.5"><UserCheck className="w-3.5 h-3.5 text-sky-500" /> Assign Technician / Staff</div>
                  <div className="flex gap-2">
                    <select value={assignStaffId} onChange={e => setAssignStaffId(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5">
                      <option value="">Select staff...</option>
                      {(store.staff || []).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <button type="button" onClick={handleAssignStaff} disabled={!assignStaffId || isSubmitting} className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-bold cursor-pointer disabled:opacity-50">
                      Assign
                    </button>
                  </div>
                </div>

                {permissions.canApproveCost && (
                  <div className="space-y-2">
                    <div className="font-bold flex items-center gap-1.5"><DollarSign className="w-3.5 h-3.5 text-emerald-500" /> Cost Approval (₹)</div>
                    <div className="flex gap-2">
                      <input type="number" min="0" value={approveCostAmount} onChange={e => setApproveCostAmount(e.target.value)} className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 font-mono" />
                      <input type="text" placeholder="Approval note" value={approveCostNote} onChange={e => setApproveCostNote(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5" />
                      <button type="button" onClick={handleApproveCost} disabled={isSubmitting} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-50">
                        Approve
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="font-bold flex items-center gap-1.5"><FileText className="w-3.5 h-3.5 text-amber-500" /> Update Status &amp; Resolution Notes</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select value={statusUpdateValue} onChange={e => setStatusUpdateValue(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
                <input
                  type="text"
                  value={resolutionNotesInput}
                  onChange={e => setResolutionNotesInput(e.target.value)}
                  placeholder="Resolution / work-order notes..."
                  className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                />
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={handleUpdateStatus} disabled={isSubmitting} className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer disabled:opacity-50">
                  Save Status Update
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="font-bold flex items-center gap-1.5"><History className="w-3.5 h-3.5 text-slate-400" /> Audit Trail</div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {(selectedRequest.auditHistory || []).map(h => (
                  <div key={h.id} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-sky-500">{h.action}</span> · <span>{h.note}</span>
                      <div className="text-[10px] text-slate-500">{h.actorName} ({h.actorRole})</div>
                    </div>
                    <span className="text-[10px] text-slate-400 shrink-0">{new Date(h.timestamp).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
