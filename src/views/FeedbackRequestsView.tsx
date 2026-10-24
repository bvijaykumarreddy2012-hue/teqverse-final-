import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageSquare,
  FileText,
  Bell,
  Send,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Plus,
  Eye,
  X,
  Check,
  ShieldCheck,
  RefreshCw,
  Reply,
  Lock
} from 'lucide-react';
import { SchoolStoreData, UserRole } from '../types';
import { apiClient } from '../services/apiClient';
import { useTheme } from '../context/ThemeContext';
import {
  UnifiedFilterToolbar,
  getCurrentMonthDateRange
} from '../components/common/UnifiedFilterToolbar';

interface FeedbackRequestsViewProps {
  store: SchoolStoreData;
  currentRole: UserRole;
  onBack?: () => void;
}

export const FeedbackRequestsView: React.FC<FeedbackRequestsViewProps> = ({
  store,
  currentRole
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const isParentOrStudent = currentRole === 'Parent' || currentRole === 'Student';
  const canBroadcast = !isParentOrStudent;

  const [activeTab, setActiveTab] = useState<'requests' | 'doc-requests' | 'notifications'>('requests');

  // Unified Filter State (defaults to current calendar month)
  const defaultDates = getCurrentMonthDateRange();
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState(defaultDates.startDate);
  const [endDate, setEndDate] = useState(defaultDates.endDate);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Requests State
  const [requests, setRequests] = useState<any[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<any | null>(null);
  const [requestTimeline, setRequestTimeline] = useState<any[]>([]);
  const [isNewRequestOpen, setIsNewRequestOpen] = useState(false);

  // New Request Form
  const [reqType, setReqType] = useState('COMPLAINT');
  const [reqCategory, setReqCategory] = useState('ACADEMIC');
  const [reqPriority, setReqPriority] = useState('MEDIUM');
  const [reqSubject, setReqSubject] = useState('');
  const [reqDescription, setReqDescription] = useState('');
  const [reqStudentId, setReqStudentId] = useState(store.students[0]?.id || '');

  // Reply / Status Update Form
  const [replyMessage, setReplyMessage] = useState('');
  const [isInternalRemark, setIsInternalRemark] = useState(false);
  const [nextStatus, setNextStatus] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');

  // Document Requests State
  const [docRequests, setDocRequests] = useState<any[]>([]);
  const [isNewDocReqOpen, setIsNewDocReqOpen] = useState(false);
  const [docTargetStudentId, setDocTargetStudentId] = useState(store.students[0]?.id || '');
  const [docCategory, setDocCategory] = useState('Identity');
  const [docTitle, setDocTitle] = useState('');
  const [docInstructions, setDocInstructions] = useState('');
  const [docDeadline, setDocDeadline] = useState(defaultDates.endDate);
  const [uploadingDocReqId, setUploadingDocReqId] = useState<string | null>(null);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);

  // Notification Composer State
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifCategory, setNotifCategory] = useState('ANNOUNCEMENT');
  const [notifScope, setNotifScope] = useState('CLASS_SECTION');
  const [notifClassGrade, setNotifClassGrade] = useState('Grade 10');
  const [notifSection, setNotifSection] = useState('A');
  const [notifDispatchResult, setNotifDispatchResult] = useState<string | null>(null);

  const fetchRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (categoryFilter !== 'ALL') qs.set('category', categoryFilter);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);
      if (search.trim()) qs.set('search', search.trim());

      const res = await apiClient.get<{ requests: any[] }>(`/api/v1/requests?${qs.toString()}`);
      setRequests(res.data?.requests || (res as any).requests || []);
    } catch {
      setRequests([]);
    } finally {
      setLoadingRequests(false);
    }
  }, [statusFilter, categoryFilter, startDate, endDate, search]);

  const fetchDocRequests = useCallback(async () => {
    try {
      const res = await apiClient.get<{ documentRequests: any[] }>('/api/v1/document-requests');
      setDocRequests(res.data?.documentRequests || (res as any).documentRequests || []);
    } catch {
      setDocRequests([]);
    }
  }, []);

  useEffect(() => {
    fetchRequests();
    fetchDocRequests();
  }, [fetchRequests, fetchDocRequests]);

  const handleOpenRequestDetails = async (reqItem: any) => {
    setSelectedRequest(reqItem);
    setNextStatus(reqItem.status || 'Submitted');
    try {
      const res = await apiClient.get<{ request: any; timeline: any[] }>(`/api/v1/requests/${reqItem.id}`);
      const rObj = res.data?.request || (res as any).request;
      const tArr = res.data?.timeline || (res as any).timeline;
      if (rObj) setSelectedRequest(rObj);
      setRequestTimeline(tArr || []);
    } catch {
      setRequestTimeline([]);
    }
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqSubject.trim() || !reqDescription.trim()) return;
    try {
      await apiClient.post('/api/v1/requests', {
        type: reqType,
        category: reqCategory,
        priority: reqPriority,
        subject: reqSubject.trim(),
        description: reqDescription.trim(),
        studentId: reqStudentId || undefined
      });
      setReqSubject('');
      setReqDescription('');
      setIsNewRequestOpen(false);
      fetchRequests();
    } catch (err: any) {
      console.error('Failed to submit request:', err);
    }
  };

  const handlePostReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest || !replyMessage.trim()) return;
    try {
      await apiClient.post(`/api/v1/requests/${selectedRequest.id}/replies`, {
        message: replyMessage.trim(),
        isInternalRemark,
        nextStatus: nextStatus !== selectedRequest.status ? nextStatus : undefined
      });
      setReplyMessage('');
      handleOpenRequestDetails(selectedRequest);
      fetchRequests();
    } catch (err: any) {
      console.error('Failed to post reply:', err);
    }
  };

  const handleUpdateStatus = async (statusToSet: string) => {
    if (!selectedRequest) return;
    try {
      await apiClient.put(`/api/v1/requests/${selectedRequest.id}/status`, {
        status: statusToSet,
        rejectionReason: statusToSet === 'Rejected' ? rejectionReason : undefined,
        remarks: replyMessage.trim() || undefined
      });
      handleOpenRequestDetails(selectedRequest);
      fetchRequests();
    } catch (err: any) {
      console.error('Failed to update status:', err);
    }
  };

  const handleCreateDocRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docTitle.trim() || !docInstructions.trim() || !docTargetStudentId) return;
    try {
      await apiClient.post('/api/v1/document-requests', {
        targetStudentId: docTargetStudentId,
        documentCategory: docCategory,
        title: docTitle.trim(),
        instructions: docInstructions.trim(),
        deadline: docDeadline
      });
      setDocTitle('');
      setDocInstructions('');
      setIsNewDocReqOpen(false);
      fetchDocRequests();
    } catch (err: any) {
      console.error('Failed to create document request:', err);
    }
  };

  const handleFileUploadForRequest = async (docReqId: string, file: File) => {
    setUploadingDocReqId(docReqId);
    setUploadStatusMsg('Uploading binary bytes to persistent Document Vault...');
    try {
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const resStr = String(reader.result || '');
          const base64 = resStr.includes(',') ? resStr.split(',')[1] : resStr;
          resolve(base64);
        };
        reader.onerror = reject;
      });
      reader.readAsDataURL(file);
      const fileBase64 = await base64Promise;

      // 1. Upload to authoritative /api/v1/documents vault
      const vaultRes = await apiClient.post<{ document: { id: string } }>('/api/v1/documents', {
        title: file.name,
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        category: 'Academic',
        entityType: 'Student',
        fileBase64
      });

      const docId = vaultRes.data?.document?.id || (vaultRes as any).document?.id;
      if (!docId) throw new Error('Vault did not return document ID');

      // 2. Associate uploaded vault document with document request
      await apiClient.post(`/api/v1/document-requests/${docReqId}/upload`, {
        documentId: docId
      });

      setUploadStatusMsg('Document uploaded and linked successfully!');
      fetchDocRequests();
    } catch (err: any) {
      setUploadStatusMsg(`Upload failed: ${err.message || 'Invalid file format'}`);
    } finally {
      setUploadingDocReqId(null);
    }
  };

  const handleReviewDocRequest = async (docReqId: string, status: 'ACCEPTED' | 'REJECTED_RESUBMIT_REQUIRED') => {
    const feedback = status === 'REJECTED_RESUBMIT_REQUIRED' ? 'Document illegible or incomplete; please upload a clear copy.' : 'Verified and accepted.';
    try {
      await apiClient.put(`/api/v1/document-requests/${docReqId}/review`, {
        status,
        feedback
      });
      fetchDocRequests();
    } catch (err: any) {
      console.error('Failed to review document request:', err);
    }
  };

  const handleSendTargetedNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifBody.trim()) return;
    try {
      const res = await apiClient.post<{ dispatchedCount: number; message: string }>(
        '/api/v1/notifications/send-targeted',
        {
          title: notifTitle.trim(),
          body: notifBody.trim(),
          category: notifCategory,
          targetScope: notifScope,
          classGrade: notifScope === 'CLASS_SECTION' ? notifClassGrade : undefined,
          section: notifScope === 'CLASS_SECTION' ? notifSection : undefined
        }
      );
      const msg = res.data?.message || (res as any).message || 'Dispatched';
      const cnt = res.data?.dispatchedCount ?? (res as any).dispatchedCount ?? 0;
      setNotifDispatchResult(`${msg} (${cnt} recipients notified)`);
      setNotifTitle('');
      setNotifBody('');
    } catch (err: any) {
      setNotifDispatchResult(`Error: ${err.message || 'Broadcast failed'}`);
    }
  };

  const handleResetFilters = () => {
    const def = getCurrentMonthDateRange();
    setSearch('');
    setStartDate(def.startDate);
    setEndDate(def.endDate);
    setStatusFilter('ALL');
    setCategoryFilter('ALL');
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div
        className={`rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
          isDark ? 'bg-slate-900/90 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900 shadow-sm'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-black tracking-tight">
              {isParentOrStudent
                ? 'Feedback, Service Requests & Document Submissions'
                : 'Institutional Helpdesk, Document Requests & Targeted Broadcasts'}
            </h1>
            <p className="text-xs text-slate-400">
              {isParentOrStudent
                ? 'Submit feedback, raise complaints, request certificates, and upload requested documents securely'
                : 'Manage parent/student complaints, request official documents, and send targeted push notifications'}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
              activeTab === 'requests'
                ? 'bg-sky-600 text-white shadow-sm'
                : isDark
                ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Feedback & Complaints</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('doc-requests')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
              activeTab === 'doc-requests'
                ? 'bg-sky-600 text-white shadow-sm'
                : isDark
                ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Document Requests</span>
          </button>

          {canBroadcast && (
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                activeTab === 'notifications'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : isDark
                  ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>Push Notification Composer</span>
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: FEEDBACK, REQUESTS & COMPLAINTS */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <UnifiedFilterToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search by Request #, Subject, or Student..."
            showDateRange={true}
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
            onResetCurrentMonth={() => {
              const def = getCurrentMonthDateRange();
              setStartDate(def.startDate);
              setEndDate(def.endDate);
            }}
            statusValue={statusFilter}
            onStatusChange={setStatusFilter}
            statusOptions={[
              { label: 'All Statuses', value: 'ALL' },
              { label: 'Submitted', value: 'Submitted' },
              { label: 'Acknowledged', value: 'Acknowledged' },
              { label: 'Assigned', value: 'Assigned' },
              { label: 'In Progress', value: 'In Progress' },
              { label: 'Waiting for Parent/Student', value: 'Waiting for Parent/Student' },
              { label: 'Resolved', value: 'Resolved' },
              { label: 'Rejected', value: 'Rejected' },
              { label: 'Closed', value: 'Closed' }
            ]}
            categoryValue={categoryFilter}
            onCategoryChange={setCategoryFilter}
            categoryOptions={[
              { label: 'All Categories', value: 'ALL' },
              { label: 'Academic', value: 'ACADEMIC' },
              { label: 'Financial / Fees', value: 'FINANCIAL' },
              { label: 'Transport', value: 'TRANSPORT' },
              { label: 'Hostel', value: 'HOSTEL' },
              { label: 'Facilities', value: 'FACILITIES' },
              { label: 'Administrative', value: 'ADMINISTRATIVE' }
            ]}
            sortBy={sortBy}
            onSortByChange={setSortBy}
            sortOrder={sortOrder}
            onSortOrderChange={setSortOrder}
            sortOptions={[
              { label: 'Submission Date', value: 'created_at' },
              { label: 'Priority', value: 'priority' },
              { label: 'Status', value: 'status' }
            ]}
            onApply={fetchRequests}
            onReset={handleResetFilters}
            totalCount={requests.length}
          />

          <div className="flex justify-between items-center">
            <span className="text-xs font-bold text-slate-400">
              Showing {requests.length} service requests ({startDate} to {endDate})
            </span>
            <button
              type="button"
              onClick={() => setIsNewRequestOpen(true)}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Submit New Feedback / Request / Complaint</span>
            </button>
          </div>

          {/* Requests Table */}
          <div
            className={`rounded-xl border overflow-hidden ${
              isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            {loadingRequests ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading requests...</div>
            ) : requests.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No service requests or complaints found for the selected filter criteria.
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className={`border-b text-[11px] uppercase ${isDark ? 'border-slate-800 text-slate-400 bg-slate-950/40' : 'border-slate-200 text-slate-500 bg-slate-50'}`}>
                    <th className="py-3 px-4">Req #</th>
                    <th className="py-3 px-4">Type & Category</th>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Requester / Student</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/40 text-xs">
                  {requests.map(reqItem => (
                    <tr key={reqItem.id} className={isDark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}>
                      <td className="py-3 px-4 font-mono font-bold text-sky-400">{reqItem.request_no}</td>
                      <td className="py-3 px-4">
                        <span className="font-semibold">{reqItem.type}</span>
                        <span className="block text-[10px] text-slate-400">{reqItem.category}</span>
                      </td>
                      <td className="py-3 px-4 font-semibold">{reqItem.subject}</td>
                      <td className="py-3 px-4">
                        <div>{reqItem.requester_name} ({reqItem.requester_role})</div>
                        {reqItem.student_name && (
                          <div className="text-[10px] text-slate-400">
                            Ward: {reqItem.student_name} ({reqItem.class_grade}-{reqItem.section})
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                          {reqItem.priority}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          {reqItem.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenRequestDetails(reqItem)}
                          className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 font-bold inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View & Reply</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: DOCUMENT REQUESTS & UPLOAD RESPONSE */}
      {activeTab === 'doc-requests' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-sm font-bold">
              {isParentOrStudent
                ? 'Required Documents Requested by School Management'
                : 'Issued Student / Parent Document Requests'}
            </h2>
            {!isParentOrStudent && (
              <button
                type="button"
                onClick={() => setIsNewDocReqOpen(true)}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Request Document from Parent / Student</span>
              </button>
            )}
          </div>

          {uploadStatusMsg && (
            <div className="p-3 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-medium flex items-center justify-between">
              <span>{uploadStatusMsg}</span>
              <button type="button" onClick={() => setUploadStatusMsg(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {docRequests.length === 0 ? (
              <div className="col-span-2 p-8 text-center text-xs text-slate-400 border rounded-xl border-slate-800">
                No pending document requests found.
              </div>
            ) : (
              docRequests.map(dReq => (
                <div
                  key={dReq.id}
                  className={`p-4 rounded-xl border space-y-3 ${
                    isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="text-[10px] font-mono font-bold text-sky-400">{dReq.request_no}</span>
                      <h3 className="text-sm font-bold">{dReq.title}</h3>
                      <p className="text-xs text-slate-400">
                        Student: <strong>{dReq.target_student_name}</strong> | Category: {dReq.document_category}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                      {dReq.status}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300">{dReq.instructions}</p>

                  {dReq.review_feedback && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
                      <strong>Review Feedback:</strong> {dReq.review_feedback}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                    <span className="text-slate-400">
                      Deadline: {dReq.deadline ? String(dReq.deadline).split('T')[0] : 'Immediate'}
                    </span>

                    {/* Upload Document Control for Parent / Student */}
                    {(dReq.status === 'PENDING' || dReq.status === 'REJECTED_RESUBMIT_REQUIRED') && (
                      <label className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingDocReqId === dReq.id ? 'Uploading...' : 'Upload Document'}</span>
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg"
                          className="hidden"
                          onChange={e => {
                            const f = e.target.files?.[0];
                            if (f) handleFileUploadForRequest(dReq.id, f);
                          }}
                        />
                      </label>
                    )}

                    {/* Staff Review Controls */}
                    {!isParentOrStudent && dReq.status === 'SUBMITTED' && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleReviewDocRequest(dReq.id, 'ACCEPTED')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewDocRequest(dReq.id, 'REJECTED_RESUBMIT_REQUIRED')}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold"
                        >
                          Request Correction
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: TARGETED PUSH NOTIFICATION COMPOSER */}
      {activeTab === 'notifications' && canBroadcast && (
        <form
          onSubmit={handleSendTargetedNotification}
          className={`p-6 rounded-2xl border space-y-4 max-w-2xl ${
            isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <h2 className="text-base font-bold flex items-center gap-2">
            <Bell className="w-5 h-5 text-sky-400" />
            <span>Targeted Push & In-App Notification Composer</span>
          </h2>

          {notifDispatchResult && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
              {notifDispatchResult}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold mb-1">Target Audience Scope</label>
              <select
                value={notifScope}
                onChange={e => setNotifScope(e.target.value)}
                className={`w-full px-3 py-2 text-xs rounded-lg border ${
                  isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                }`}
              >
                <option value="CLASS_SECTION">Selected Class & Section (Students + Parents)</option>
                <option value="ALL_STUDENTS">All Students in Institution</option>
                <option value="ALL_PARENTS">All Parents / Guardians in Institution</option>
                <option value="ALL_TEACHERS">All Teachers in Institution</option>
                <option value="ALL_STAFF">All Staff Members</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Notification Category</label>
              <select
                value={notifCategory}
                onChange={e => setNotifCategory(e.target.value)}
                className={`w-full px-3 py-2 text-xs rounded-lg border ${
                  isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                }`}
              >
                <option value="ANNOUNCEMENT">Official Announcement</option>
                <option value="ACADEMIC">Academic & Examination</option>
                <option value="FEES">Fee & Treasury Notice</option>
                <option value="ATTENDANCE">Attendance Alert</option>
              </select>
            </div>
          </div>

          {notifScope === 'CLASS_SECTION' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">Class Grade</label>
                <input
                  type="text"
                  value={notifClassGrade}
                  onChange={e => setNotifClassGrade(e.target.value)}
                  className={`w-full px-3 py-2 text-xs rounded-lg border ${
                    isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Section</label>
                <input
                  type="text"
                  value={notifSection}
                  onChange={e => setNotifSection(e.target.value)}
                  className={`w-full px-3 py-2 text-xs rounded-lg border ${
                    isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold mb-1">Notification Title</label>
            <input
              type="text"
              required
              value={notifTitle}
              onChange={e => setNotifTitle(e.target.value)}
              placeholder="e.g., Special PTM Scheduled for Grade 10-A"
              className={`w-full px-3 py-2 text-xs rounded-lg border ${
                isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1">Message Content</label>
            <textarea
              rows={3}
              required
              value={notifBody}
              onChange={e => setNotifBody(e.target.value)}
              placeholder="Enter official notification message..."
              className={`w-full px-3 py-2 text-xs rounded-lg border ${
                isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
              }`}
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-2"
          >
            <Send className="w-4 h-4" />
            <span>Confirm and Send Notification</span>
          </button>
        </form>
      )}

      {/* Modal: Submit New Request */}
      {isNewRequestOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateRequest}
            className={`w-full max-w-lg rounded-2xl border p-6 space-y-4 ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Submit Feedback, Request or Complaint</h3>
              <button type="button" onClick={() => setIsNewRequestOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">Submission Type</label>
                <select
                  value={reqType}
                  onChange={e => setReqType(e.target.value)}
                  className={`w-full px-3 py-2 text-xs rounded-lg border ${
                    isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                  }`}
                >
                  <option value="FEEDBACK">Feedback</option>
                  <option value="COMPLAINT">Complaint</option>
                  <option value="INFO_REQUEST">Information Request</option>
                  <option value="DOCUMENT_REQUEST">Student Document Request</option>
                  <option value="CERTIFICATE_REQUEST">Certificate Request</option>
                  <option value="MEETING_REQUEST">Meeting / Callback Request</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Category</label>
                <select
                  value={reqCategory}
                  onChange={e => setReqCategory(e.target.value)}
                  className={`w-full px-3 py-2 text-xs rounded-lg border ${
                    isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                  }`}
                >
                  <option value="ACADEMIC">Academic</option>
                  <option value="FINANCIAL">Financial / Fees</option>
                  <option value="TRANSPORT">Transport</option>
                  <option value="HOSTEL">Hostel</option>
                  <option value="FACILITIES">Facilities</option>
                  <option value="ADMINISTRATIVE">Administrative</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Subject</label>
              <input
                type="text"
                required
                value={reqSubject}
                onChange={e => setReqSubject(e.target.value)}
                placeholder="Brief summary of your request or complaint"
                className={`w-full px-3 py-2 text-xs rounded-lg border ${
                  isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Detailed Description</label>
              <textarea
                rows={4}
                required
                value={reqDescription}
                onChange={e => setReqDescription(e.target.value)}
                placeholder="Provide full details..."
                className={`w-full px-3 py-2 text-xs rounded-lg border ${
                  isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                }`}
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsNewRequestOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-bold border border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-bold"
              >
                Submit Request
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Request Details & Reply Timeline */}
      {selectedRequest && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div
            className={`w-full max-w-2xl rounded-2xl border p-6 space-y-4 max-h-[90vh] overflow-y-auto ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="text-xs font-mono font-bold text-sky-400">{selectedRequest.request_no}</span>
                <h3 className="text-base font-bold">{selectedRequest.subject}</h3>
                <p className="text-xs text-slate-400">
                  Status: <strong>{selectedRequest.status}</strong> | Category: {selectedRequest.category}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedRequest(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-800/50 border border-slate-700 text-xs">
              {selectedRequest.description}
            </div>

            {/* Timeline */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase text-slate-400">Reply & Status History</h4>
              {requestTimeline.map(item => (
                <div key={item.id} className="p-3 rounded-lg border border-slate-800 text-xs space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>
                      <strong>{item.author_name}</strong> ({item.author_role})
                      {item.is_internal_remark && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-bold">
                          INTERNAL REMARK
                        </span>
                      )}
                    </span>
                    <span>{item.status_transition || ''}</span>
                  </div>
                  <div>{item.message}</div>
                </div>
              ))}
            </div>

            {/* Reply Form */}
            <form onSubmit={handlePostReply} className="space-y-3 pt-3 border-t border-slate-800">
              <textarea
                rows={2}
                value={replyMessage}
                onChange={e => setReplyMessage(e.target.value)}
                placeholder="Write a reply or follow-up message..."
                className={`w-full px-3 py-2 text-xs rounded-lg border ${
                  isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                }`}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                {!isParentOrStudent && (
                  <label className="flex items-center gap-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={isInternalRemark}
                      onChange={e => setIsInternalRemark(e.target.checked)}
                    />
                    <span>Internal Staff Remark (Hidden from Parent/Student)</span>
                  </label>
                )}
                <div className="flex items-center gap-2 ml-auto">
                  {!isParentOrStudent && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus('Acknowledged')}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-xs font-bold"
                      >
                        Acknowledge
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus('Resolved')}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                      >
                        Mark Resolved
                      </button>
                    </>
                  )}
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-bold"
                  >
                    Send Reply
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: New Document Request (Staff -> Parent/Student) */}
      {isNewDocReqOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateDocRequest}
            className={`w-full max-w-lg rounded-2xl border p-6 space-y-4 ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Request Document from Parent / Student</h3>
              <button type="button" onClick={() => setIsNewDocReqOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Target Student</label>
              <select
                value={docTargetStudentId}
                onChange={e => setDocTargetStudentId(e.target.value)}
                className={`w-full px-3 py-2 text-xs rounded-lg border ${
                  isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                }`}
              >
                {store.students.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.firstName} {s.lastName} ({s.classGrade}-{s.section})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Required Document Title</label>
              <input
                type="text"
                required
                value={docTitle}
                onChange={e => setDocTitle(e.target.value)}
                placeholder="e.g., Original Transfer Certificate / Aadhaar Copy"
                className={`w-full px-3 py-2 text-xs rounded-lg border ${
                  isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Submission Instructions</label>
              <textarea
                rows={3}
                required
                value={docInstructions}
                onChange={e => setDocInstructions(e.target.value)}
                placeholder="Specify document requirements, format, and attestation rules..."
                className={`w-full px-3 py-2 text-xs rounded-lg border ${
                  isDark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-slate-50 border-slate-300'
                }`}
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsNewDocReqOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-bold border border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-bold"
              >
                Send Document Request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
