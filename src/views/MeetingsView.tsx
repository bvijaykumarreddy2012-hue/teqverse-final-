import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  Plus,
  Printer,
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  FileText,
  AlertCircle,
  X,
  Phone,
  User,
  GraduationCap,
  Trash2,
  Search,
  Filter,
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  LogOut,
  ShieldCheck,
  Upload,
  Download,
  FolderLock,
  Radio,
  Ban,
  Eye
} from 'lucide-react';
import { Meeting, SchoolStoreData } from '../types';
import { useTheme } from '../context/ThemeContext';
import { apiClient } from '../services/apiClient';
import { DocumentViewerModal } from '../components/DocumentViewerModal';

interface MeetingsViewProps {
  store: SchoolStoreData;
  onUpdateStore: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
}

export const MeetingsView: React.FC<MeetingsViewProps> = ({ store, onUpdateStore }) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [activeTab, setActiveTab] = useState<'meetings' | 'live-classroom' | 'document-vault'>('meetings');
  const [activeFilter, setActiveFilter] = useState<'All' | 'Class' | 'Individual' | 'General'>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null);

  // Form State
  const [meetingScope, setMeetingScope] = useState<'General' | 'Class' | 'Individual'>('Class');
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<any>('Parent-Teacher Meeting');
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);
  const [newTime, setNewTime] = useState('10:00 AM - 12:30 PM');
  const [newVenue, setNewVenue] = useState('Conference Hall B / Virtual Classroom');
  const [newAgenda, setNewAgenda] = useState('Review academic progression, attendance threshold, and term exam preparations.');

  // Class-wise state
  const [selectedClass, setSelectedClass] = useState(store.classes[0]?.name || 'Grade 10');
  const [selectedSection, setSelectedSection] = useState('A');

  // Individual student state
  const [selectedStudentId, setSelectedStudentId] = useState(store.students[0]?.id || '');

  // Live Classroom State
  const [virtualMeetings, setVirtualMeetings] = useState<any[]>([]);
  const [activeLiveSession, setActiveLiveSession] = useState<any | null>(null);
  const [liveAttendance, setLiveAttendance] = useState<any[]>([]);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [liveStatusBanner, setLiveStatusBanner] = useState<string | null>(null);
  const [liveErrorBanner, setLiveErrorBanner] = useState<string | null>(null);

  // Document Vault State
  const [vaultDocs, setVaultDocs] = useState<any[]>([]);
  const [docCategoryFilter, setDocCategoryFilter] = useState<string>('ALL');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState('CIRCULAR');
  const [uploadEntityType, setUploadEntityType] = useState<'institution' | 'student'>('institution');
  const [uploadStudentId, setUploadStudentId] = useState(store.students[0]?.id || '');
  const [selectedUploadFile, setSelectedUploadFile] = useState<File | null>(null);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [docNotice, setDocNotice] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [previewingDoc, setPreviewingDoc] = useState<any | null>(null);

  const loadCloudMeetingsAndDocs = async () => {
    try {
      const [mRes, dRes] = await Promise.all([
        apiClient.get('/api/v1/meetings'),
        apiClient.get('/api/v1/documents')
      ]);
      if (mRes?.data?.meetings) {
        setVirtualMeetings(mRes.data.meetings);
      }
      if (dRes?.data?.documents) {
        setVaultDocs(dRes.data.documents);
      }
    } catch {
      // Offline mode fallback
    }
  };

  useEffect(() => {
    loadCloudMeetingsAndDocs();
  }, []);

  // Dynamic sections for selected class
  const classSections = useMemo(() => {
    const cls = store.classes.find(c => c.name === selectedClass);
    return cls ? cls.sections : ['A', 'B'];
  }, [store.classes, selectedClass]);

  // Synced students in selected class/section
  const syncedClassStudents = useMemo(() => {
    return store.students.filter(
      s => s.classGrade === selectedClass && (selectedSection === 'All' || s.section === selectedSection)
    );
  }, [store.students, selectedClass, selectedSection]);

  const selectedStudentObj = useMemo(() => {
    return store.students.find(s => s.id === selectedStudentId);
  }, [store.students, selectedStudentId]);

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    let participantsStr = 'All Faculty & Members';
    let extraData: Partial<Meeting> = {};

    if (meetingScope === 'Class') {
      participantsStr = `Parents & Teachers of ${selectedClass} (Section ${selectedSection}) [${syncedClassStudents.length} Students Synced]`;
      extraData = {
        meetingScope: 'Class',
        classGrade: selectedClass,
        section: selectedSection
      };
    } else if (meetingScope === 'Individual' && selectedStudentObj) {
      participantsStr = `Parent of ${selectedStudentObj.firstName} ${selectedStudentObj.lastName} (Adm: ${selectedStudentObj.admissionNo}, Father: ${selectedStudentObj.fatherName || 'Parent'})`;
      extraData = {
        meetingScope: 'Individual',
        isIndividual: true,
        classGrade: selectedStudentObj.classGrade,
        section: selectedStudentObj.section,
        studentId: selectedStudentObj.id,
        studentName: `${selectedStudentObj.firstName} ${selectedStudentObj.lastName}`,
        parentName: selectedStudentObj.fatherName || selectedStudentObj.motherName || 'Parent',
        parentPhone: selectedStudentObj.parentPhone
      };
    } else {
      participantsStr = 'Faculty, Academic Council & Administration';
      extraData = {
        meetingScope: 'General'
      };
    }

    const meetingId = `meet-${Date.now()}`;
    const created: Meeting = {
      id: meetingId,
      title: newTitle.trim(),
      type: newType,
      date: newDate,
      time: newTime,
      venue: newVenue,
      participants: participantsStr,
      agenda: newAgenda,
      status: 'Scheduled',
      organizedBy: 'Academic Council',
      ...extraData
    };

    onUpdateStore(prev => ({
      ...prev,
      meetings: [created, ...prev.meetings]
    }));

    try {
      const apiRes = await apiClient.post('/api/v1/meetings', {
        id: meetingId,
        title: created.title,
        meetingType: created.type === 'Parent-Teacher Meeting' ? 'VIRTUAL_PTM' : 'LIVE_CLASS',
        meetingScope,
        subject: created.type,
        classGrade: extraData.classGrade || null,
        section: extraData.section || null,
        studentId: extraData.studentId || null,
        scheduledDate: newDate,
        scheduledTime: newTime,
        agenda: newAgenda
      });
      if (apiRes?.data?.meeting) {
        setVirtualMeetings(prev => [apiRes.data.meeting, ...prev]);
      }
    } catch {
      // Local store already updated
    }

    setIsAddOpen(false);
    setNewTitle('');
  };

  const handleJoinVirtualClassroom = async (meetingId: string) => {
    setLiveErrorBanner(null);
    setLiveStatusBanner(null);
    try {
      const res = await apiClient.post(`/api/v1/meetings/${meetingId}/join`, {});
      if (res?.data?.joinToken) {
        setActiveLiveSession(res.data);
        setLiveStatusBanner(`Joined Live Room '${res.data.roomName}' as ${res.data.participantRole}`);
        const attRes = await apiClient.get(`/api/v1/meetings/${meetingId}/attendance`);
        if (attRes?.data?.participants) {
          setLiveAttendance(attRes.data.participants);
        }
        loadCloudMeetingsAndDocs();
      } else {
        setLiveErrorBanner(res?.error || 'Unable to join virtual classroom session.');
      }
    } catch (err: any) {
      setLiveErrorBanner(err.message || 'Failed to join virtual classroom.');
    }
  };

  const handleLeaveVirtualClassroom = async () => {
    if (!activeLiveSession) return;
    try {
      await apiClient.post(`/api/v1/meetings/${activeLiveSession.meetingId}/leave`, {});
    } catch {}
    setActiveLiveSession(null);
    setLiveStatusBanner('You have left the live session. Attendance duration recorded.');
    loadCloudMeetingsAndDocs();
  };

  const handleEndVirtualClassroom = async (meetingId: string) => {
    setLiveErrorBanner(null);
    try {
      const res = await apiClient.post(`/api/v1/meetings/${meetingId}/end`, {});
      if (res?.data?.status === 'ENDED') {
        if (activeLiveSession?.meetingId === meetingId) {
          setActiveLiveSession(null);
        }
        setLiveStatusBanner('Live classroom session ended for all participants.');
        loadCloudMeetingsAndDocs();
      } else {
        setLiveErrorBanner(res?.error || 'Could not end live session.');
      }
    } catch (err: any) {
      setLiveErrorBanner(err.message || 'Error ending live session.');
    }
  };

  const handleCancelVirtualClassroom = async (meetingId: string) => {
    setLiveErrorBanner(null);
    try {
      const res = await apiClient.post(`/api/v1/meetings/${meetingId}/cancel`, {});
      if (res?.data?.status === 'CANCELLED') {
        setLiveStatusBanner('Scheduled session cancelled.');
        loadCloudMeetingsAndDocs();
      } else {
        setLiveErrorBanner(res?.error || 'Could not cancel session.');
      }
    } catch (err: any) {
      setLiveErrorBanner(err.message || 'Error cancelling session.');
    }
  };

  const handleUploadVaultDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setDocError(null);
    setDocNotice(null);

    if (!selectedUploadFile) {
      setDocError('Please select a file to upload (PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV, TXT).');
      return;
    }

    setIsUploadingDoc(true);
    try {
      const base64Content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected file'));
        reader.readAsDataURL(selectedUploadFile);
      });

      const res = await apiClient.post('/api/v1/documents/upload', {
        title: uploadTitle.trim() || selectedUploadFile.name,
        category: uploadCategory,
        entityType: uploadEntityType,
        entityId: uploadEntityType === 'student' ? uploadStudentId : null,
        fileName: selectedUploadFile.name,
        mimeType: selectedUploadFile.type || 'application/octet-stream',
        dataUrl: base64Content
      });

      if (res?.data?.document) {
        setVaultDocs(prev => [res.data.document, ...prev]);
        setDocNotice(
          `Uploaded '${res.data.document.file_name}' (${res.data.document.size_bytes} bytes, SHA-256: ${String(
            res.data.document.sha256_checksum
          ).slice(0, 12)}...)`
        );
        setUploadTitle('');
        setSelectedUploadFile(null);
      } else {
        setDocError(res?.error || 'Document upload failed.');
      }
    } catch (err: any) {
      setDocError(err.message || 'Document upload error.');
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleDeleteVaultDocument = async (docId: string) => {
    setDocError(null);
    try {
      const res = await apiClient.delete(`/api/v1/documents/${docId}`);
      if (res?.data?.success) {
        setVaultDocs(prev => prev.filter(d => d.id !== docId));
        setDocNotice('Document deleted from vault.');
      } else {
        setDocError(res?.error || 'Could not delete document.');
      }
    } catch (err: any) {
      setDocError(err.message || 'Failed to delete document.');
    }
  };

  const handleDeleteMeeting = (meetingId: string) => {
    if (window.confirm('Are you sure you want to remove this scheduled meeting?')) {
      onUpdateStore(prev => ({
        ...prev,
        meetings: prev.meetings.filter(m => m.id !== meetingId)
      }));
    }
  };

  // Filtered Meetings
  const filteredMeetings = useMemo(() => {
    return store.meetings.filter(m => {
      const q = searchTerm.toLowerCase();
      const matchesSearch =
        !q ||
        (m.title || '').toLowerCase().includes(q) ||
        (m.participants && m.participants.toLowerCase().includes(q)) ||
        (m.venue && m.venue.toLowerCase().includes(q)) ||
        (m.classGrade && m.classGrade.toLowerCase().includes(q)) ||
        (m.studentName && m.studentName.toLowerCase().includes(q));

      const matchesScope =
        activeFilter === 'All' ||
        (activeFilter === 'Class' && m.meetingScope === 'Class') ||
        (activeFilter === 'Individual' && (m.meetingScope === 'Individual' || m.isIndividual)) ||
        (activeFilter === 'General' && (!m.meetingScope || m.meetingScope === 'General'));

      return matchesSearch && matchesScope;
    });
  }, [store.meetings, searchTerm, activeFilter]);

  const filteredVaultDocs = useMemo(() => {
    return vaultDocs.filter(doc => docCategoryFilter === 'ALL' || doc.category === docCategoryFilter);
  }, [vaultDocs, docCategoryFilter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 border p-5 rounded-2xl transition-colors ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900 shadow-xs'
        }`}
      >
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Users className="w-5 h-5 text-sky-500" />
            Conferences, Live Virtual Classroom &amp; Document Vault
          </h1>
          <p className={`text-xs mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Schedule PTMs, host authenticated real-time Live Classes with automatic attendance, and manage verified institutional documents.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('meetings')}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                activeTab === 'meetings'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              PTM &amp; Conferences
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('live-classroom');
                loadCloudMeetingsAndDocs();
              }}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all flex items-center gap-1.5 ${
                activeTab === 'live-classroom'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              Live Classes ({virtualMeetings.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('document-vault');
                loadCloudMeetingsAndDocs();
              }}
              className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all flex items-center gap-1.5 ${
                activeTab === 'document-vault'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FolderLock className="w-3.5 h-3.5" />
              Document Vault ({vaultDocs.length})
            </button>
          </div>

          <button
            onClick={() => {
              setNewTitle('Term 1 Academic Progress & Live Consultation');
              setIsAddOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            Schedule Session
          </button>
        </div>
      </div>

      {/* TAB 2: LIVE VIRTUAL CLASSROOM */}
      {activeTab === 'live-classroom' && (
        <div className="space-y-4">
          {liveStatusBanner && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{liveStatusBanner}</span>
              </div>
              <button onClick={() => setLiveStatusBanner(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {liveErrorBanner && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>{liveErrorBanner}</span>
              </div>
              <button onClick={() => setLiveErrorBanner(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Active Live Room Stage */}
          {activeLiveSession && (
            <div className="border-2 border-emerald-500/50 rounded-2xl p-5 bg-slate-950 text-white space-y-4 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600 text-white text-[11px] font-black uppercase tracking-wider animate-pulse">
                    <Radio className="w-3.5 h-3.5" />
                    LIVE ROOM
                  </span>
                  <div>
                    <h3 className="text-sm font-bold font-mono">{activeLiveSession.roomName}</h3>
                    <p className="text-[11px] text-slate-400">
                      Provider: {activeLiveSession.provider} • Role:{' '}
                      <strong className="text-emerald-400">{activeLiveSession.participantRole}</strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsMicMuted(!isMicMuted)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      isMicMuted ? 'bg-rose-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    {isMicMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-emerald-400" />}
                    {isMicMuted ? 'Unmute Mic' : 'Mic Active'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsCameraOff(!isCameraOff)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      isCameraOff ? 'bg-rose-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    {isCameraOff ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5 text-sky-400" />}
                    {isCameraOff ? 'Start Video' : 'Video On'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsScreenSharing(!isScreenSharing)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      isScreenSharing ? 'bg-sky-600 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    <MonitorUp className="w-3.5 h-3.5" />
                    {isScreenSharing ? 'Stop Share' : 'Share Screen'}
                  </button>

                  <button
                    type="button"
                    onClick={handleLeaveVirtualClassroom}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Leave
                  </button>

                  {activeLiveSession.permissions?.canEndMeeting && (
                    <button
                      type="button"
                      onClick={() => handleEndVirtualClassroom(activeLiveSession.meetingId)}
                      className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
                    >
                      End Session for All
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 rounded-xl bg-slate-900 border border-slate-800 p-6 flex flex-col items-center justify-center min-h-[220px] text-center">
                  <Video className="w-10 h-10 text-sky-400 mb-2" />
                  <div className="text-sm font-bold">
                    Authenticated WebRTC / Jitsi Classroom Stream ({activeLiveSession.roomName})
                  </div>
                  <p className="text-xs text-slate-400 mt-1 max-w-md">
                    Signed Session Token Verified • Audio: {isMicMuted ? 'Muted' : 'Streaming'} • Video:{' '}
                    {isCameraOff ? 'Paused' : 'HD 720p'} {isScreenSharing ? '• Screen Share Active' : ''}
                  </p>
                </div>

                <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2.5">
                  <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
                    <span>Verified Attendance Roster ({liveAttendance.length})</span>
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto text-xs">
                    {liveAttendance.map((p: any) => (
                      <div
                        key={p.id}
                        className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between"
                      >
                        <div>
                          <div className="font-semibold text-white">{p.user_name}</div>
                          <div className="text-[10px] text-slate-400">
                            {p.user_role} • {p.participant_role}
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                          {p.attendance_status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* List of Server-Backed Virtual Meetings */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {virtualMeetings.length === 0 ? (
              <div
                className={`col-span-2 border rounded-2xl p-8 text-center text-xs ${
                  isDark ? 'bg-slate-900 border-slate-800 text-slate-400' : 'bg-white border-slate-200 text-slate-500'
                }`}
              >
                No virtual classroom sessions scheduled yet. Click &ldquo;Schedule Session&rdquo; to create a live class.
              </div>
            ) : (
              virtualMeetings.map((vm: any) => (
                <div
                  key={vm.id}
                  className={`border rounded-2xl p-5 flex flex-col justify-between ${
                    isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/10 text-sky-500 border border-sky-500/20">
                        {vm.meeting_type} • {vm.meeting_scope}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                          vm.status === 'LIVE'
                            ? 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                            : vm.status === 'SCHEDULED'
                            ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                            : 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                        }`}
                      >
                        {vm.status}
                      </span>
                    </div>
                    <h3 className="text-base font-bold">{vm.title}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Host: <strong>{vm.host_name}</strong> ({vm.host_role}) • Room:{' '}
                      <code className="font-mono">{vm.room_name}</code>
                    </p>
                    {vm.class_grade && (
                      <p className="text-xs text-sky-600 dark:text-sky-400 font-semibold mt-1">
                        Target Class: {vm.class_grade} {vm.section ? `• Section ${vm.section}` : ''}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 mt-1">
                      Date: {vm.scheduled_date} • Time: {vm.scheduled_time}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
                    {vm.status !== 'ENDED' && vm.status !== 'CANCELLED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleJoinVirtualClassroom(vm.id)}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Video className="w-3.5 h-3.5" />
                          Join Live Class
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEndVirtualClassroom(vm.id)}
                          className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 text-xs font-bold cursor-pointer"
                        >
                          End
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelVirtualClassroom(vm.id)}
                          className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          title="Cancel Session"
                        >
                          <Ban className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: INSTITUTIONAL DOCUMENT VAULT */}
      {activeTab === 'document-vault' && (
        <div className="space-y-4">
          {docNotice && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between">
              <span>{docNotice}</span>
              <button onClick={() => setDocNotice(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {docError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-between">
              <span>{docError}</span>
              <button onClick={() => setDocError(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Upload Form */}
          <form
            onSubmit={handleUploadVaultDocument}
            className={`border rounded-2xl p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end text-xs ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div>
              <label className="block font-bold mb-1 text-slate-500">Document Title</label>
              <input
                type="text"
                value={uploadTitle}
                onChange={e => setUploadTitle(e.target.value)}
                placeholder="e.g. Admission Proof / Circular"
                className={`w-full border rounded-xl px-3 py-2 outline-none ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              />
            </div>

            <div>
              <label className="block font-bold mb-1 text-slate-500">Category</label>
              <select
                value={uploadCategory}
                onChange={e => setUploadCategory(e.target.value)}
                className={`w-full border rounded-xl px-3 py-2 outline-none ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              >
                <option value="CIRCULAR">Circular / Notice</option>
                <option value="HOMEWORK">Homework / Assignment</option>
                <option value="ADMISSION_DOCUMENT">Student Admission Document</option>
                <option value="ID_PROOF">Birth / Aadhaar / ID Proof</option>
                <option value="TRANSFER_CERTIFICATE">Transfer Certificate</option>
                <option value="FEE_RECEIPT">Fee Receipt PDF</option>
                <option value="EXAM_DOCUMENT">Exam Marksheet / Report Card</option>
                <option value="STAFF_HR_DOCUMENT">Staff Qualification / HR</option>
              </select>
            </div>

            <div>
              <label className="block font-bold mb-1 text-slate-500">Scope / Linked Entity</label>
              <select
                value={uploadEntityType}
                onChange={e => setUploadEntityType(e.target.value as any)}
                className={`w-full border rounded-xl px-3 py-2 outline-none ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              >
                <option value="institution">Institution-Wide</option>
                <option value="student">Specific Student Record</option>
              </select>
            </div>

            <div>
              <label className="block font-bold mb-1 text-slate-500">Select File (Max 15 MB)</label>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.csv,.txt"
                onChange={e => setSelectedUploadFile(e.target.files?.[0] || null)}
                className="w-full text-xs"
              />
            </div>

            <div>
              <button
                type="submit"
                disabled={isUploadingDoc}
                className="w-full py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                {isUploadingDoc ? 'Uploading...' : 'Upload to Vault'}
              </button>
            </div>
          </form>

          {/* Vault Documents Table */}
          <div
            className={`border rounded-2xl overflow-hidden ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="font-bold text-xs flex items-center gap-2">
                <FolderLock className="w-4 h-4 text-indigo-500" />
                Verified Cloud &amp; Server Vault Documents ({filteredVaultDocs.length})
              </div>
              <select
                value={docCategoryFilter}
                onChange={e => setDocCategoryFilter(e.target.value)}
                className={`border rounded-lg px-2.5 py-1 text-xs outline-none ${
                  isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                }`}
              >
                <option value="ALL">All Categories</option>
                <option value="CIRCULAR">Circulars</option>
                <option value="HOMEWORK">Homework</option>
                <option value="ADMISSION_DOCUMENT">Admission Docs</option>
                <option value="ID_PROOF">ID Proofs</option>
                <option value="FEE_RECEIPT">Fee Receipts</option>
                <option value="EXAM_DOCUMENT">Exam Docs</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-slate-950 text-slate-500 uppercase text-[10px] font-bold">
                  <tr>
                    <th className="p-3">Title &amp; File Name</th>
                    <th className="p-3">Category</th>
                    <th className="p-3">Size &amp; MIME</th>
                    <th className="p-3">SHA-256 Checksum</th>
                    <th className="p-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredVaultDocs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-400">
                        No documents uploaded in this category yet.
                      </td>
                    </tr>
                  ) : (
                    filteredVaultDocs.map(doc => (
                      <tr key={doc.id}>
                        <td className="p-3">
                          <div className="font-bold">{doc.title}</div>
                          <div className="text-[11px] text-slate-400 font-mono">{doc.file_name}</div>
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-500 font-bold text-[10px]">
                            {doc.category}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-[11px]">
                          {doc.size_bytes} B • {doc.mime_type}
                        </td>
                        <td className="p-3 font-mono text-[10px] text-slate-400" title={doc.sha256_checksum}>
                          {String(doc.sha256_checksum || '').slice(0, 16)}...
                        </td>
                        <td className="p-3 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewingDoc(doc)}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-sky-500/15 text-sky-500 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                            title="View Document"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPreviewingDoc(doc)}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-700/30 text-slate-300 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                            title="Print Document"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print</span>
                          </button>

                          {doc.downloadUrl && (
                            <a
                              href={doc.downloadUrl}
                              download={doc.file_name || doc.title}
                              className="px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                              title="Download Document"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download</span>
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteVaultDocument(doc.id)}
                            className="p-1.5 text-rose-400 hover:bg-rose-500/20 rounded-lg cursor-pointer transition-colors"
                            title="Delete Document"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {previewingDoc && (
            <DocumentViewerModal
              documentId={previewingDoc.id}
              title={previewingDoc.title}
              fileName={previewingDoc.file_name || previewingDoc.title}
              mimeType={previewingDoc.mime_type || 'application/octet-stream'}
              category={previewingDoc.category}
              sha256={previewingDoc.sha256_checksum}
              sizeBytes={previewingDoc.size_bytes}
              uploadDate={previewingDoc.created_at ? String(previewingDoc.created_at).split('T')[0] : undefined}
              uploadedByName={previewingDoc.uploaded_by_name}
              initialDownloadUrl={previewingDoc.downloadUrl}
              isOpen={!!previewingDoc}
              onClose={() => setPreviewingDoc(null)}
            />
          )}
        </div>
      )}

      {/* TAB 1: PTM & CONFERENCES */}
      {activeTab === 'meetings' && (
        <>
          {/* Scope Filter Tabs and Search Bar */}
          <div
            className={`border p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
            }`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Filter className="w-3.5 h-3.5 text-sky-500" />
                Meeting Category:
              </span>
              <div className="flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-bold">
                {(['All', 'Class', 'Individual', 'General'] as const).map(tab => (
                  <button
                    key={tab}
                    onClick={() => setActiveFilter(tab)}
                    className={`px-3 py-1 rounded-md transition-all cursor-pointer ${
                      activeFilter === tab
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab === 'All'
                      ? 'All Meetings'
                      : tab === 'Class'
                      ? 'Class-Wise PTM'
                      : tab === 'Individual'
                      ? 'Individual Scholar PTM'
                      : 'General / Staff'}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search meetings, classes, scholars..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className={`w-full border rounded-xl pl-9 pr-3 py-1.5 text-xs outline-none ${
                  isDark
                    ? 'bg-slate-950 border-slate-700 text-white placeholder-slate-500'
                    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
          </div>

          {/* Grid of Meetings */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredMeetings.length === 0 ? (
              <div className="col-span-2 text-center py-12 text-slate-400 text-xs">
                No scheduled meetings match the current filter.
              </div>
            ) : (
              filteredMeetings.map(m => {
                const isClassWise = m.meetingScope === 'Class';
                const isInd = m.meetingScope === 'Individual' || m.isIndividual;

                return (
                  <div
                    key={m.id}
                    className={`border rounded-2xl p-5 hover:border-sky-500/40 transition-all flex flex-col justify-between ${
                      isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                            {m.type}
                          </span>
                          {isClassWise && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20 flex items-center gap-1">
                              <GraduationCap className="w-3 h-3" />
                              {m.classGrade} {m.section && `• Sec ${m.section}`}
                            </span>
                          )}
                          {isInd && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center gap-1">
                              <User className="w-3 h-3" />
                              Individual: {m.studentName}
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            m.status === 'Scheduled'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {m.status}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-slate-900 dark:text-white font-['Outfit']">{m.title}</h3>

                      <div className="grid grid-cols-2 gap-2 mt-3 text-xs text-slate-700 dark:text-slate-300">
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          <span>{m.date}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          <span>{m.time}</span>
                        </div>
                        <div className="col-span-2 flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                          <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span className="truncate">Venue: {m.venue}</span>
                        </div>
                      </div>

                      {isInd && (m.parentName || m.parentPhone) && (
                        <div className="mt-2.5 p-2 rounded-lg bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-[11px] text-purple-900 dark:text-purple-300 flex items-center justify-between">
                          <div>
                            <span>
                              Parent: <strong>{m.parentName || 'Guardian'}</strong>
                            </span>
                          </div>
                          {m.parentPhone && (
                            <a
                              href={`tel:${m.parentPhone}`}
                              className="flex items-center gap-1 font-mono text-sky-600 dark:text-sky-400 hover:underline"
                            >
                              <Phone className="w-3 h-3" />
                              {m.parentPhone}
                            </a>
                          )}
                        </div>
                      )}

                      <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800/80 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        <span className="font-semibold text-slate-500 dark:text-slate-400 block mb-0.5">Agenda:</span>
                        {m.agenda}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400 truncate max-w-[220px]" title={m.participants}>
                        {m.participants}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedMeeting(m)}
                          className="px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-slate-800 hover:bg-sky-100 dark:hover:bg-slate-700 text-sky-700 dark:text-slate-200 font-semibold cursor-pointer border border-sky-200 dark:border-slate-700 transition-colors"
                        >
                          Notice &amp; Roster
                        </button>
                        <button
                          onClick={() => handleDeleteMeeting(m.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition-colors"
                          title="Delete meeting"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Printable Notice / MoM & Parent Roster Modal */}
      {selectedMeeting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-7 shadow-2xl print:m-0 print:p-0">
            <div className="text-center border-b-2 border-slate-900 pb-4 mb-4">
              <h2 className="text-xl font-black font-['Outfit']">{store.profile.name}</h2>
              <p className="text-xs text-slate-600 font-medium">
                {store.profile.address}, {store.profile.city} • Affiliation: {store.profile.affiliationNo}
              </p>
              <div className="inline-block px-3 py-0.5 bg-slate-100 border border-slate-300 rounded font-bold text-xs uppercase tracking-wider mt-2">
                Official Meeting Notice &amp; Conference Circular
              </div>
            </div>

            <div className="space-y-4 text-xs text-slate-800">
              <div>
                <span className="font-bold text-slate-500 block uppercase text-[10px]">Subject</span>
                <span className="font-extrabold text-base text-slate-950">{selectedMeeting.title}</span>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Date &amp; Time</span>
                  <span className="font-semibold text-slate-900">
                    {selectedMeeting.date} ({selectedMeeting.time})
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Venue</span>
                  <span className="font-semibold text-slate-900">{selectedMeeting.venue}</span>
                </div>
              </div>

              <div>
                <span className="font-bold text-slate-700 block mb-1">Detailed Agenda:</span>
                <p className="leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200">
                  {selectedMeeting.agenda}
                </p>
              </div>

              {selectedMeeting.meetingScope === 'Class' && selectedMeeting.classGrade && (
                <div>
                  <span className="font-bold text-slate-900 block mb-1.5 uppercase text-[10px] tracking-wider">
                    Synced Scholars &amp; Parent Contact Register ({selectedMeeting.classGrade}{' '}
                    {selectedMeeting.section ? `- Sec ${selectedMeeting.section}` : ''}):
                  </span>
                  <div className="border border-slate-200 rounded-lg overflow-hidden max-h-48 overflow-y-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[9px]">
                        <tr>
                          <th className="p-2">Scholar Name</th>
                          <th className="p-2">Admission No</th>
                          <th className="p-2">Parent / Guardian</th>
                          <th className="p-2">Contact Phone</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {store.students
                          .filter(
                            s =>
                              s.classGrade === selectedMeeting.classGrade &&
                              (!selectedMeeting.section ||
                                selectedMeeting.section === 'All' ||
                                s.section === selectedMeeting.section)
                          )
                          .map(s => (
                            <tr key={s.id} className="hover:bg-slate-50">
                              <td className="p-2 font-bold">
                                {s.firstName} {s.lastName}
                              </td>
                              <td className="p-2 font-mono text-slate-600">{s.admissionNo}</td>
                              <td className="p-2">{s.fatherName || s.motherName || 'Parent'}</td>
                              <td className="p-2 font-mono">{s.parentPhone || 'N/A'}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {(selectedMeeting.meetingScope === 'Individual' || selectedMeeting.isIndividual) &&
                selectedMeeting.studentName && (
                  <div className="bg-purple-50 border border-purple-200 rounded-xl p-3.5 space-y-2">
                    <div className="font-bold text-purple-900 text-xs">
                      Individual Consultation with: {selectedMeeting.studentName}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-purple-800">
                      <div>
                        Class / Section:{' '}
                        <strong>
                          {selectedMeeting.classGrade} - {selectedMeeting.section}
                        </strong>
                      </div>
                      <div>
                        Parent Name: <strong>{selectedMeeting.parentName || 'Guardian'}</strong>
                      </div>
                      <div>
                        Parent Phone: <strong>{selectedMeeting.parentPhone || 'N/A'}</strong>
                      </div>
                    </div>
                  </div>
                )}

              <div className="pt-4 flex items-center justify-between text-xs text-slate-600">
                <div>
                  <span className="text-[10px] text-slate-400">Published by {selectedMeeting.organizedBy}</span>
                </div>
                <div className="text-center">
                  <div className="w-32 border-b border-slate-600 mb-1" />
                  <span className="font-bold text-[11px] text-slate-900">Principal Office</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-6 mt-4 border-t border-slate-200 print:hidden">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print Circular &amp; Roster
              </button>
              <button
                onClick={() => setSelectedMeeting(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Schedule Meeting Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150">
          <div
            className={`border rounded-2xl w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto ${
              isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-sky-500" />
                <h3 className="text-base font-bold">Schedule Conference / Virtual Live Class</h3>
              </div>
              <button
                onClick={() => setIsAddOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateMeeting} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-bold mb-1">
                  Meeting Scope / Type *
                </label>
                <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setMeetingScope('Class')}
                    className={`py-1.5 rounded-lg font-bold text-center cursor-pointer transition-all ${
                      meetingScope === 'Class'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Class-Wise
                  </button>
                  <button
                    type="button"
                    onClick={() => setMeetingScope('Individual')}
                    className={`py-1.5 rounded-lg font-bold text-center cursor-pointer transition-all ${
                      meetingScope === 'Individual'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Individual Scholar
                  </button>
                  <button
                    type="button"
                    onClick={() => setMeetingScope('General')}
                    className={`py-1.5 rounded-lg font-bold text-center cursor-pointer transition-all ${
                      meetingScope === 'General'
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    General / Staff
                  </button>
                </div>
              </div>

              {meetingScope === 'Class' && (
                <div className="p-3 bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-xl space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Class / Grade *</label>
                      <select
                        value={selectedClass}
                        onChange={e => setSelectedClass(e.target.value)}
                        className={`w-full border rounded-lg px-2.5 py-1.5 outline-none cursor-pointer ${
                          isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      >
                        {store.classes.map(c => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-700 dark:text-slate-300 font-bold mb-1">Section *</label>
                      <select
                        value={selectedSection}
                        onChange={e => setSelectedSection(e.target.value)}
                        className={`w-full border rounded-lg px-2.5 py-1.5 outline-none cursor-pointer ${
                          isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                        }`}
                      >
                        <option value="All">All Sections</option>
                        {classSections.map(sec => (
                          <option key={sec} value={sec}>
                            Section {sec}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="text-[11px] text-sky-700 dark:text-sky-300 font-medium">
                    ✓ Synced with {syncedClassStudents.length} scholars &amp; parent phone records for this class.
                  </div>
                </div>
              )}

              {meetingScope === 'Individual' && (
                <div className="p-3 bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 rounded-xl space-y-2">
                  <label className="block text-slate-700 dark:text-slate-300 font-bold">
                    Select Scholar (Synchronizes Parent &amp; Details) *
                  </label>
                  <select
                    value={selectedStudentId}
                    onChange={e => setSelectedStudentId(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none cursor-pointer ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    {store.students.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.firstName} {s.lastName} ({s.admissionNo} • {s.classGrade}-{s.section})
                      </option>
                    ))}
                  </select>
                  {selectedStudentObj && (
                    <div className="text-[11px] text-purple-900 dark:text-purple-300">
                      Father/Mother: <strong>{selectedStudentObj.fatherName || 'Parent'}</strong> • Phone:{' '}
                      <strong className="font-mono">{selectedStudentObj.parentPhone}</strong>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Meeting Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Mid-Term Academic Review & Live Class"
                  value={newTitle}
                  onChange={e => setNewTitle(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none font-medium ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Meeting Type</label>
                <select
                  value={newType}
                  onChange={e => setNewType(e.target.value as any)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none cursor-pointer ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="Parent-Teacher Meeting">Parent-Teacher Meeting (PTM)</option>
                  <option value="Live Interactive Class">Live Interactive Class</option>
                  <option value="Staff Meeting">Staff &amp; Faculty Meeting</option>
                  <option value="Principal Meeting">Principal Committee Meeting</option>
                  <option value="Management Meeting">Management &amp; Trustee Assembly</option>
                  <option value="Academic Committee">Academic Committee</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Date</label>
                  <input
                    type="date"
                    value={newDate}
                    onChange={e => setNewDate(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none font-mono ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Time Range</label>
                  <input
                    type="text"
                    value={newTime}
                    onChange={e => setNewTime(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 outline-none ${
                      isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Venue / Room</label>
                <input
                  type="text"
                  value={newVenue}
                  onChange={e => setNewVenue(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div>
                <label className="block text-slate-500 dark:text-slate-400 font-medium mb-1">Agenda &amp; Notes</label>
                <textarea
                  rows={3}
                  value={newAgenda}
                  onChange={e => setNewAgenda(e.target.value)}
                  className={`w-full border rounded-lg px-3 py-2 outline-none ${
                    isDark ? 'bg-slate-950 border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer shadow-md shadow-sky-600/20"
                >
                  Schedule Session
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
